package com.platform.legal;

import com.platform.audit.AuditService;
import com.platform.core.auth.LoginThrottle;
import com.platform.files.FileService;
import com.platform.notifications.NotificationService;
import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the client portal adds on top of cases and bookings: case updates and documents the lawyer chose to share, documents the client sends,
 * and messages between the client and the office (both ways, with a push to the other side). Nothing internal is shown unless shared.
 */
@Service
public class LegalClientPortalExtras {
    private final JdbcClient jdbc;
    private final FileService files;
    private final NotificationService notifications;
    private final LoginThrottle throttle;
    private final AuditService audit;

    public LegalClientPortalExtras(JdbcClient jdbc, FileService files, NotificationService notifications, LoginThrottle throttle, AuditService audit) {
        this.jdbc = jdbc;
        this.files = files;
        this.notifications = notifications;
        this.throttle = throttle;
        this.audit = audit;
    }

    // ---- the client's side ---------------------------------------------------------------------------------------------------------

    private void requireOwnCase(UUID tenantId, UUID clientId, UUID caseId) {
        if (jdbc.sql("SELECT count(*) FROM legal.case_clients cc JOIN legal.cases k ON k.id = cc.case_id WHERE cc.client_id = :c AND cc.case_id = :k AND k.tenant_id = :t")
                .param("c", clientId).param("k", caseId).param("t", tenantId).query(Long.class).single() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Case not found");
    }

    private void requireActive(UUID tenantId, UUID clientId) {
        if (jdbc.sql("SELECT count(*) FROM legal.clients WHERE id = :c AND tenant_id = :t AND portal_enabled").param("c", clientId).param("t", tenantId).query(Long.class).single() == 0)
            throw BusinessException.unauthorized("UNAUTHENTICATED", "Your access was turned off by the office");
    }

    /** Shared updates and documents of one of the client's cases (the case itself comes from LegalPortalService.caseDetail). */
    public Map<String, Object> caseExtras(UUID tenantId, UUID clientId, UUID caseId) {
        requireOwnCase(tenantId, clientId, caseId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("updates", Rows.camel(jdbc.sql("SELECT id, action_date, title, notes FROM legal.case_actions WHERE case_id = :k AND shared_with_client ORDER BY action_date DESC, created_at DESC")
                .param("k", caseId).query().listOfRows()));
        out.put("documents", Rows.camel(jdbc.sql("""
                SELECT id, name, url, content_type, created_at, (uploaded_by_client = :c) AS mine FROM legal.case_documents
                WHERE case_id = :k AND (shared_with_client OR uploaded_by_client = :c) ORDER BY created_at DESC
                """).param("k", caseId).param("c", clientId).query().listOfRows()));
        return out;
    }

    /** The client sends a document for one of their cases (uploaded first with category LEGAL_DOCUMENT); the office is told. */
    @Transactional
    public Map<String, Object> uploadDocument(UUID tenantId, UUID clientId, UUID caseId, UUID fileId, String name) {
        requireActive(tenantId, clientId);
        requireOwnCase(tenantId, clientId, caseId);
        if (fileId == null) throw BusinessException.badRequest("VALIDATION_ERROR", "Upload the file first").field("fileId");
        throttle.check("lawclient-doc|" + clientId, 20, Duration.ofHours(1));
        files.requireReady(tenantId, fileId, Set.of("LEGAL_DOCUMENT"), clientId);
        String type = jdbc.sql("SELECT content_type FROM core.files WHERE id = :f").param("f", fileId).query(String.class).optional().orElse("");
        String n = name == null || name.isBlank() ? jdbc.sql("SELECT original_filename FROM core.files WHERE id = :f").param("f", fileId).query(String.class).optional().orElse("document") : name.trim();
        if (n.length() > 200) n = n.substring(0, 200);
        jdbc.sql("INSERT INTO legal.case_documents (tenant_id, case_id, file_id, url, name, content_type, uploaded_by_client) VALUES (:t, :k, :f, :u, :n, :ct, :c)")
                .param("t", tenantId).param("k", caseId).param("f", fileId).param("u", "/api/v1/files/" + fileId + "/content").param("n", n).param("ct", type).param("c", clientId).update();
        audit.record(null, tenantId, "LEGAL_CLIENT_DOCUMENT_ADDED", "legal_case", caseId, null);
        tellOffice(tenantId, clientId, "مستند جديد من موكل", n, caseId);
        return caseExtras(tenantId, clientId, caseId);
    }

    /** The client's conversation with the office (office messages are marked read when the client opens it). */
    public List<Map<String, Object>> clientMessages(UUID tenantId, UUID clientId) {
        requireActive(tenantId, clientId);
        jdbc.sql("UPDATE legal.portal_messages SET read_at = now() WHERE client_id = :c AND tenant_id = :t AND sender = 'OFFICE' AND read_at IS NULL").param("c", clientId).param("t", tenantId).update();
        return thread(tenantId, clientId);
    }

    @Transactional
    public List<Map<String, Object>> clientSend(UUID tenantId, UUID clientId, UUID caseId, String body) {
        requireActive(tenantId, clientId);
        String text = clean(body);
        if (caseId != null) requireOwnCase(tenantId, clientId, caseId);
        throttle.check("lawclient-msg|" + clientId, 30, Duration.ofMinutes(10));
        insert(tenantId, clientId, caseId, "CLIENT", null, text);
        tellOffice(tenantId, clientId, "رسالة من موكل", text.length() > 120 ? text.substring(0, 120) + "…" : text, caseId);
        return thread(tenantId, clientId);
    }

    // ---- the office's side ---------------------------------------------------------------------------------------------------------

    /** One line per client who wrote: the last message and how many are unread. */
    public List<Map<String, Object>> conversations(UUID tenantId) {
        return Rows.camel(jdbc.sql(FirmScope.sc("""
                SELECT c.id AS client_id, c.name, c.phone, m.body AS last_body, m.sender AS last_sender, m.created_at AS last_at,
                       (SELECT count(*) FROM legal.portal_messages u WHERE u.client_id = c.id AND u.sender = 'CLIENT' AND u.read_at IS NULL) AS unread
                FROM legal.clients c JOIN LATERAL (SELECT body, sender, created_at FROM legal.portal_messages x WHERE x.client_id = c.id ORDER BY created_at DESC LIMIT 1) m ON TRUE
                WHERE c.tenant_id = :t /*C:c.id*/ ORDER BY m.created_at DESC LIMIT 100
                """)).param("t", tenantId).query().listOfRows());
    }

    public long unread(UUID tenantId) {
        return jdbc.sql(FirmScope.sc("SELECT count(*) FROM legal.portal_messages WHERE tenant_id = :t AND sender = 'CLIENT' AND read_at IS NULL /*C:portal_messages.client_id*/")).param("t", tenantId).query(Long.class).single();
    }

    public List<Map<String, Object>> officeThread(UUID tenantId, UUID clientId) {
        requireClient(tenantId, clientId);
        jdbc.sql("UPDATE legal.portal_messages SET read_at = now() WHERE client_id = :c AND tenant_id = :t AND sender = 'CLIENT' AND read_at IS NULL").param("c", clientId).param("t", tenantId).update();
        return thread(tenantId, clientId);
    }

    @Transactional
    public List<Map<String, Object>> officeSend(UUID tenantId, UUID actor, UUID clientId, UUID caseId, String body) {
        requireClient(tenantId, clientId);
        String text = clean(body);
        if (caseId != null) requireOwnCase(tenantId, clientId, caseId);
        insert(tenantId, clientId, caseId, "OFFICE", actor, text);
        if (jdbc.sql("SELECT count(*) FROM legal.clients WHERE id = :c AND portal_enabled").param("c", clientId).query(Long.class).single() > 0)
            notifications.push(clientId, tenantId, "رسالة من المكتب", text.length() > 120 ? text.substring(0, 120) + "…" : text, "{\"type\":\"LEGAL_CLIENT_MESSAGE\"}");
        notifications.dispatchSoon();
        return thread(tenantId, clientId);
    }

    /** Share (or unshare) a case update or a document with the case's clients. */
    @Transactional
    public void share(UUID tenantId, UUID actor, UUID caseId, String what, UUID id, boolean shared) {
        String table = "action".equals(what) ? "legal.case_actions" : "document".equals(what) ? "legal.case_documents" : null;
        if (table == null) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown item");
        int n = jdbc.sql("UPDATE " + table + " SET shared_with_client = :s WHERE id = :i AND case_id = :k AND tenant_id = :t").param("s", shared).param("i", id).param("k", caseId).param("t", tenantId).update();
        if (n == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        audit.record(actor, tenantId, shared ? "LEGAL_SHARED_WITH_CLIENT" : "LEGAL_UNSHARED", "legal_case", caseId, "{\"what\":\"" + what + "\"}");
        if (shared) for (UUID c : jdbc.sql("SELECT cc.client_id FROM legal.case_clients cc JOIN legal.clients c ON c.id = cc.client_id WHERE cc.case_id = :k AND c.portal_enabled").param("k", caseId).query(UUID.class).list())
            notifications.push(c, tenantId, "document".equals(what) ? "مستند جديد في قضيتك" : "تحديث جديد في قضيتك", "افتح بوابة الموكل لتراه", "{\"type\":\"LEGAL_CLIENT_CASE\",\"caseId\":\"" + caseId + "\"}");
        notifications.dispatchSoon();
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------------------------

    private void requireClient(UUID tenantId, UUID clientId) {
        if (jdbc.sql("SELECT count(*) FROM legal.clients WHERE id = :c AND tenant_id = :t").param("c", clientId).param("t", tenantId).query(Long.class).single() == 0)
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Client not found");
    }

    private List<Map<String, Object>> thread(UUID tenantId, UUID clientId) {
        var rows = new java.util.ArrayList<>(Rows.camel(jdbc.sql("""
                SELECT m.id, m.sender, m.body, m.created_at, m.read_at, m.case_id, k.title AS case_title FROM legal.portal_messages m LEFT JOIN legal.cases k ON k.id = m.case_id
                WHERE m.client_id = :c AND m.tenant_id = :t ORDER BY m.created_at DESC LIMIT 200
                """).param("c", clientId).param("t", tenantId).query().listOfRows()));
        java.util.Collections.reverse(rows);   // oldest first, like a chat
        return rows;
    }

    private void insert(UUID tenantId, UUID clientId, UUID caseId, String sender, UUID actor, String text) {
        jdbc.sql("INSERT INTO legal.portal_messages (tenant_id, client_id, case_id, sender, sender_user, body) VALUES (:t, :c, :k, :s, :u, :b)")
                .param("t", tenantId).param("c", clientId).param("k", caseId).param("s", sender).param("u", actor).param("b", text).update();
    }

    private static String clean(String body) {
        String t = body == null ? "" : body.trim();
        if (t.isEmpty()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write your message").field("body");
        if (t.length() > 2000) throw BusinessException.badRequest("VALIDATION_ERROR", "Keep it under 2000 letters").field("body");
        return t;
    }

    private void tellOffice(UUID tenantId, UUID clientId, String title, String body, UUID caseId) {
        String who = jdbc.sql("SELECT name FROM legal.clients WHERE id = :c").param("c", clientId).query(String.class).optional().orElse("");
        for (UUID u : jdbc.sql("""
                SELECT DISTINCT m.user_id FROM core.user_tenant_memberships m JOIN core.membership_roles mr ON mr.membership_id = m.id
                JOIN core.role_permissions rp ON rp.role_id = mr.role_id JOIN core.permissions p ON p.id = rp.permission_id
                WHERE m.tenant_id = :t AND m.status = 'ACTIVE' AND p.code = 'legal.client.read'
                """).param("t", tenantId).query(UUID.class).list()) {
            String payload = "{\"type\":\"LEGAL_CLIENT_MESSAGE\",\"clientId\":\"" + clientId + "\"" + (caseId == null ? "" : ",\"caseId\":\"" + caseId + "\"") + "}";
            notifications.notify(u, tenantId, "LEGAL_CLIENT_MESSAGE", title + " — " + who, body, payload, false);
            notifications.push(u, tenantId, title + " — " + who, body, payload);
        }
        notifications.dispatchSoon();
    }
}
