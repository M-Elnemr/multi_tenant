package com.platform.legal;

import com.platform.chat.ChatDelivery;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.Rows;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One inbox for a law office: the own WhatsApp number, Messenger, Instagram and the website chat all land in {@code chat.conversations}/{@code chat.messages}
 * (what the person wrote, what the assistant answered, what the lawyer typed), and the customers' inquiries (callback requests and «talk to a person»
 * requests) are kept in {@code legal.inquiries}. Who may see and answer is the screen permission {@code inbox} (legal.inbox.read / legal.inbox.manage).
 */
@Service
public class LegalInbox {
    static final String UNREAD = "(c.last_customer_at IS NOT NULL AND c.last_customer_at > coalesce(c.owner_read_at, '-infinity'::timestamptz))";

    private final JdbcClient jdbc;
    private final ChatDelivery delivery;
    private final LegalReminders reminders;

    public LegalInbox(JdbcClient jdbc, @Lazy ChatDelivery delivery, @Lazy LegalReminders reminders) {
        this.jdbc = jdbc;
        this.delivery = delivery;
        this.reminders = reminders;
    }

    // ---- recording what happens on the channels --------------------------------------------------------------------------------------

    /** The conversation of this person on this channel, created on the first message. */
    public UUID conversation(UUID tenantId, String channel, String externalId, String name, String phone) {
        String n = name == null || name.isBlank() ? null : clip(name.trim(), 40);
        String p = phone == null || phone.isBlank() ? null : clip(phone.trim(), 30);
        return jdbc.sql("""
                INSERT INTO chat.conversations (tenant_id, channel, external_id, display_name, contact_phone) VALUES (:t, :c, :e, :n, :p)
                ON CONFLICT (tenant_id, channel, external_id) DO UPDATE SET updated_at = now(), display_name = coalesce(:n, chat.conversations.display_name), contact_phone = coalesce(:p, chat.conversations.contact_phone)
                RETURNING id
                """).param("t", tenantId).param("c", channel).param("e", externalId).param("n", n).param("p", p).query(UUID.class).single();
    }

    /** What the person wrote. Returns the conversation. */
    public UUID in(UUID tenantId, String channel, String externalId, String name, String phone, String text) {
        UUID id = conversation(tenantId, channel, externalId, name, "WHATSAPP".equals(channel) && phone == null ? "+" + externalId.replaceAll("\\D", "") : phone);
        if (text != null && !text.isBlank()) jdbc.sql("INSERT INTO chat.messages (conversation_id, role, content) VALUES (:c, 'user', :x)").param("c", id).param("x", clip(text, 4000)).update();
        jdbc.sql("UPDATE chat.conversations SET updated_at = now() WHERE id = :c").param("c", id).update();
        return id;
    }

    /** What the assistant (byOwner = false) or the lawyer (true) answered. */
    public void out(UUID conversationId, String text, boolean byOwner) {
        if (conversationId == null || text == null || text.isBlank()) return;
        jdbc.sql("INSERT INTO chat.messages (conversation_id, role, content, by_owner) VALUES (:c, 'assistant', :x, :o)").param("c", conversationId).param("x", clip(text, 4000)).param("o", byOwner).update();
        jdbc.sql("UPDATE chat.conversations SET updated_at = now() WHERE id = :c").param("c", conversationId).update();
    }

    /** The assistant learned who this is (name, number): the inbox shows it. */
    public void identify(UUID tenantId, String channel, String externalId, String name, String phone) {
        jdbc.sql("UPDATE chat.conversations SET display_name = coalesce(:n, display_name), contact_phone = coalesce(:p, contact_phone) WHERE tenant_id = :t AND channel = :c AND external_id = :e")
                .param("n", name == null || name.isBlank() ? null : clip(name.trim(), 40)).param("p", phone == null || phone.isBlank() ? null : clip(phone.trim(), 30)).param("t", tenantId).param("c", channel).param("e", externalId).update();
    }

    /** A message arrived and nobody (no assistant) answered it: the people who handle chats are told, at most once every 10 minutes per chat. */
    public void needsPerson(UUID tenantId, UUID conversationId, String channel, String who, String text) {
        jdbc.sql("UPDATE chat.conversations SET needs_human = TRUE, needs_human_at = coalesce(needs_human_at, now()) WHERE id = :c").param("c", conversationId).update();
        boolean recent = jdbc.sql("SELECT count(*) FROM chat.conversation_events WHERE conversation_id = :c AND kind = 'LEGAL_NOTIFIED' AND created_at > now() - interval '10 minutes'").param("c", conversationId).query(Long.class).single() > 0;
        if (recent) return;
        jdbc.sql("INSERT INTO chat.conversation_events (tenant_id, conversation_id, kind) VALUES (:t, :c, 'LEGAL_NOTIFIED')").param("t", tenantId).param("c", conversationId).update();
        reminders.chatWaiting(tenantId, channel, who, text);
    }

    // ---- the inbox screen ------------------------------------------------------------------------------------------------------------

    public Map<String, Object> list(UUID tenantId, String channels, String filter, String q, boolean closed) {
        List<String> ch = csv(channels);
        String like = q == null || q.isBlank() ? null : "%" + q.trim() + "%";
        var rows = jdbc.sql("""
                SELECT c.id, c.channel, c.external_id, coalesce(c.display_name, c.contact_phone, c.external_id) AS title, c.contact_phone, c.status, c.needs_human, c.last_customer_at, c.updated_at,
                       """ + UNREAD + """
                 AS unread,
                       (SELECT m.content FROM chat.messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_text,
                       (SELECT m.role FROM chat.messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_role
                FROM chat.conversations c
                WHERE c.tenant_id = :t AND c.channel <> 'TEST' AND (:closed OR c.status = 'OPEN') AND (:cn = 0 OR c.channel = ANY(string_to_array(:cs, ',')))
                  AND (CAST(:q AS varchar) IS NULL OR c.display_name ILIKE CAST(:q AS varchar) OR c.contact_phone ILIKE CAST(:q AS varchar) OR c.external_id ILIKE CAST(:q AS varchar))
                  AND (:f = 'all' OR (:f = 'unread' AND """ + UNREAD + """
                ) OR (:f = 'needs' AND (c.needs_human OR """ + UNREAD + """
                )))
                ORDER BY c.updated_at DESC LIMIT 150
                """).param("t", tenantId).param("closed", closed).param("cn", ch.size()).param("cs", String.join(",", ch)).param("q", like).param("f", filter == null ? "all" : filter).query().listOfRows();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("data", Rows.camel(rows));
        out.put("counts", counts(tenantId));
        return out;
    }

    public Map<String, Object> counts(UUID tenantId) {
        var r = jdbc.sql("SELECT count(*) FILTER (WHERE " + UNREAD + ") AS unread, count(*) FILTER (WHERE c.needs_human AND c.status = 'OPEN') AS needs_person FROM chat.conversations c WHERE c.tenant_id = :t AND c.channel <> 'TEST'")
                .param("t", tenantId).query().singleRow();
        Map<String, Object> out = new LinkedHashMap<>(Rows.camel(r));
        out.put("newInquiries", jdbc.sql("SELECT count(*) FROM legal.inquiries WHERE tenant_id = :t AND status = 'NEW'").param("t", tenantId).query(Long.class).single());
        return out;
    }

    public Map<String, Object> get(UUID tenantId, UUID id, boolean markRead) {
        var c = jdbc.sql("""
                SELECT c.id, c.channel, c.external_id, coalesce(c.display_name, c.contact_phone, c.external_id) AS title, c.contact_phone, c.status, c.needs_human, c.last_customer_at, c.updated_at
                FROM chat.conversations c WHERE c.id = :i AND c.tenant_id = :t
                """).param("i", id).param("t", tenantId).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Chat not found"));
        if (markRead) jdbc.sql("UPDATE chat.conversations SET owner_read_at = now() WHERE id = :i").param("i", id).update();
        Map<String, Object> out = new LinkedHashMap<>(Rows.camel(c));
        out.put("messages", Rows.camel(jdbc.sql("SELECT id, role, content, created_at, by_owner FROM (SELECT * FROM chat.messages WHERE conversation_id = :i ORDER BY id DESC LIMIT 300) x ORDER BY id").param("i", id).query().listOfRows()));
        out.put("inquiries", Rows.camel(jdbc.sql("SELECT id, kind, status, created_at FROM legal.inquiries WHERE conversation_id = :i ORDER BY created_at DESC").param("i", id).query().listOfRows()));
        return out;
    }

    /** The lawyer (or whoever may answer) writes to the person on the channel they used. The assistant stays quiet on that chat afterwards. */
    @Transactional
    public Map<String, Object> reply(UUID tenantId, UUID actor, UUID id, String text) {
        String msg = text == null ? "" : text.trim();
        if (msg.isEmpty()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write the message").field("message");
        var c = jdbc.sql("SELECT channel, external_id FROM chat.conversations WHERE id = :i AND tenant_id = :t").param("i", id).param("t", tenantId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Chat not found"));
        String channel = (String) c.get("channel"), ext = (String) c.get("external_id");
        var res = delivery.send(tenantId, channel, ext, msg, List.of());
        out(id, msg, true);
        jdbc.sql("UPDATE chat.conversations SET needs_human = FALSE, owner_read_at = now(), takeover = TRUE, takeover_by = :u, takeover_at = now() WHERE id = :i").param("u", actor).param("i", id).update();
        jdbc.sql("UPDATE legal.bot_sessions SET handed_off_at = now(), state = 'MENU', updated_at = now() WHERE tenant_id = :t AND channel = :c AND user_key = :u").param("t", tenantId).param("c", channel).param("u", ext).update();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("delivery", res.delivery());
        out.put("note", res.note());
        return out;
    }

    public void setStatus(UUID tenantId, UUID id, boolean closed) {
        if (jdbc.sql("UPDATE chat.conversations SET status = :s, closed_at = CASE WHEN :s = 'CLOSED' THEN now() ELSE NULL END, needs_human = FALSE WHERE id = :i AND tenant_id = :t").param("s", closed ? "CLOSED" : "OPEN").param("i", id).param("t", tenantId).update() == 0)
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Chat not found");
    }

    /** The lawyer hands the chat back to the assistant. */
    public void resumeBot(UUID tenantId, UUID id) {
        var c = jdbc.sql("SELECT channel, external_id FROM chat.conversations WHERE id = :i AND tenant_id = :t").param("i", id).param("t", tenantId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Chat not found"));
        jdbc.sql("UPDATE chat.conversations SET takeover = FALSE, needs_human = FALSE WHERE id = :i").param("i", id).update();
        jdbc.sql("UPDATE legal.bot_sessions SET handed_off_at = NULL, state = 'MENU' WHERE tenant_id = :t AND channel = :c AND user_key = :u").param("t", tenantId).param("c", c.get("channel")).param("u", c.get("external_id")).update();
    }

    // ---- inquiries -------------------------------------------------------------------------------------------------------------------

    /** A callback or «talk to a person» request, from the assistant or the website. Tells the people who handle chats. */
    public UUID inquiry(UUID tenantId, String kind, String name, String phone, String topic, String area, String channel, UUID conversationId) {
        String p = phone == null || phone.isBlank() ? "" : java.util.Objects.requireNonNullElse(PhoneNormalizer.tryNormalize(phone), phone.trim());
        UUID id = jdbc.sql("""
                INSERT INTO legal.inquiries (tenant_id, kind, name, phone, topic, area, channel, conversation_id) VALUES (:t, :k, :n, :p, :x, :a, :c, :v) RETURNING id
                """).param("t", tenantId).param("k", kind).param("n", clip(name == null ? "" : name.trim(), 150)).param("p", clip(p, 30)).param("x", clip(topic == null ? "" : topic.trim(), 1000))
                .param("a", clip(area == null ? "" : area, 60)).param("c", clip(channel == null ? "WEB" : channel, 12)).param("v", conversationId).query(UUID.class).single();
        if (conversationId != null) jdbc.sql("UPDATE chat.conversations SET needs_human = TRUE, needs_human_at = coalesce(needs_human_at, now()) WHERE id = :c").param("c", conversationId).update();
        reminders.inquiry(tenantId, id, kind, name, p, topic, channel);
        return id;
    }

    public Map<String, Object> inquiries(UUID tenantId, String status) {
        var rows = jdbc.sql("""
                SELECT i.id, i.kind, i.name, i.phone, i.topic, i.area, i.channel, i.conversation_id, i.status, i.note, i.created_at, i.handled_at,
                       (SELECT u.first_name FROM core.users u WHERE u.id = i.handled_by) AS handled_by_name
                FROM legal.inquiries i WHERE i.tenant_id = :t AND (CAST(:s AS varchar) IS NULL OR i.status = CAST(:s AS varchar))
                ORDER BY (i.status = 'NEW') DESC, i.created_at DESC LIMIT 200
                """).param("t", tenantId).param("s", status == null || status.isBlank() || "ALL".equals(status) ? null : status).query().listOfRows();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("data", Rows.camel(rows));
        out.put("counts", Rows.camel(jdbc.sql("SELECT count(*) FILTER (WHERE status = 'NEW') AS new_count, count(*) FILTER (WHERE status = 'CONTACTED') AS contacted, count(*) FILTER (WHERE status = 'DONE') AS done FROM legal.inquiries WHERE tenant_id = :t")
                .param("t", tenantId).query().singleRow()));
        return out;
    }

    public void updateInquiry(UUID tenantId, UUID actor, UUID id, String status, String note) {
        if (status != null && !List.of("NEW", "CONTACTED", "DONE").contains(status)) throw BusinessException.badRequest("VALIDATION_ERROR", "Choose a status").field("status");
        if (note != null && note.length() > 500) throw BusinessException.badRequest("VALIDATION_ERROR", "Keep the note under 500 letters").field("note");
        if (jdbc.sql("UPDATE legal.inquiries SET status = coalesce(:s, status), note = coalesce(:n, note), handled_by = :u, handled_at = now() WHERE id = :i AND tenant_id = :t")
                .param("s", status).param("n", note).param("u", actor).param("i", id).param("t", tenantId).update() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Inquiry not found");
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------------------------

    private static List<String> csv(String s) {
        List<String> out = new ArrayList<>();
        if (s != null) for (String x : s.split(",")) if (!x.isBlank()) out.add(x.trim().toUpperCase());
        return out;
    }

    private static String clip(String s, int max) { return s.length() <= max ? s : s.substring(0, max); }
}
