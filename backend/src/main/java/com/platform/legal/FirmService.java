package com.platform.legal;

import com.platform.audit.AuditService;
import com.platform.core.rbac.RbacService;
import com.platform.core.user.StaffService;
import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The lawyers of an office: the owner adds them (name + WhatsApp number, they activate with a one-time code) and chooses whether each sees money. */
@Service
public class FirmService {
    private final JdbcClient jdbc;
    private final StaffService staff;
    private final RbacService rbac;
    private final AuditService audit;
    private final LegalWhatsApp whatsapp;

    public FirmService(JdbcClient jdbc, StaffService staff, RbacService rbac, AuditService audit, LegalWhatsApp whatsapp) {
        this.jdbc = jdbc; this.staff = staff; this.rbac = rbac; this.audit = audit; this.whatsapp = whatsapp;
    }

    /** What an office lawyer can open: their cases, clients, appointments and calendar. Money is the owner's choice per lawyer. */
    static Map<String, String> accessFor(String money) {
        Map<String, String> a = new LinkedHashMap<>();
        a.put("cases", "WRITE"); a.put("clients", "WRITE"); a.put("bookings", "READ"); a.put("schedule", "WRITE");
        if ("READ".equals(money) || "WRITE".equals(money)) a.put("money", money);
        return a;
    }

    private static String level(String money) {
        if (money == null || money.isBlank() || "HIDDEN".equals(money)) return "HIDDEN";
        if (!"READ".equals(money) && !"WRITE".equals(money)) throw BusinessException.badRequest("BAD_ACCESS_LEVEL", "Money access must be HIDDEN, READ or WRITE");
        return money;
    }

    public List<Map<String, Object>> lawyers(UUID tenantId) {
        var rows = jdbc.sql("""
                SELECT u.id AS user_id, u.first_name, u.last_name, u.phone, u.status AS user_status, m.id AS membership_id, m.created_at,
                       EXISTS (SELECT 1 FROM core.membership_roles mr JOIN core.roles r ON r.id = mr.role_id WHERE mr.membership_id = m.id AND r.code = 'LAWYER_OWNER') AS owner,
                       (SELECT count(*) FROM legal.case_lawyers cl WHERE cl.user_id = u.id AND cl.tenant_id = :t) AS case_count,
                       (SELECT count(*) FROM legal.client_lawyers cl WHERE cl.user_id = u.id AND cl.tenant_id = :t) AS client_count
                FROM core.user_tenant_memberships m JOIN core.users u ON u.id = m.user_id
                WHERE m.tenant_id = :t AND m.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM core.membership_roles mr JOIN core.roles r ON r.id = mr.role_id
                      WHERE mr.membership_id = m.id AND r.code IN ('LAWYER_OWNER','LAWYER_FIRM'))
                ORDER BY owner DESC, m.created_at
                """).param("t", tenantId).query().listOfRows();
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : rows) {
            Map<String, Object> m = Rows.camel(r);
            UUID membership = (UUID) r.get("membership_id");
            m.remove("membershipId");
            m.put("money", Boolean.TRUE.equals(r.get("owner")) ? "WRITE" : rbac.screenAccess(membership).getOrDefault("money", "HIDDEN"));
            out.add(m);
        }
        return out;
    }

    /** How many lawyers the office has, what its plan allows, and whether adding one needs the office plan. */
    public Map<String, Object> status(UUID tenantId) {
        long count = lawyerCount(tenantId);
        Long limit = limit(tenantId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("lawyers", count);
        out.put("limit", limit);
        out.put("needsFirmPlan", limit != null && count >= limit);
        out.put("planCode", jdbc.sql("SELECT p.code FROM billing.tenant_subscriptions s JOIN billing.subscription_plans p ON p.id = s.plan_id WHERE s.tenant_id = :t AND s.status IN ('TRIALING','ACTIVE','PAST_DUE')")
                .param("t", tenantId).query(String.class).optional().orElse(null));
        return out;
    }

    /** The owner plus the office lawyers. */
    public long lawyerCount(UUID tenantId) {
        return 1 + jdbc.sql("""
                SELECT count(DISTINCT m.id) FROM core.user_tenant_memberships m JOIN core.membership_roles mr ON mr.membership_id = m.id JOIN core.roles r ON r.id = mr.role_id
                WHERE m.tenant_id = :t AND m.status = 'ACTIVE' AND r.code = 'LAWYER_FIRM'
                """).param("t", tenantId).query(Long.class).single();
    }

    /** How many lawyers the plan allows; null = no limit. A single-lawyer plan allows one. */
    private Long limit(UUID tenantId) {
        return jdbc.sql("""
                SELECT f.limit_value FROM billing.tenant_subscriptions s JOIN billing.subscription_plan_features f ON f.plan_id = s.plan_id
                WHERE s.tenant_id = :t AND s.status IN ('TRIALING','ACTIVE','PAST_DUE') AND f.feature_key = 'max_lawyers'
                """).param("t", tenantId).query((rs, i) -> rs.getObject(1) == null ? null : rs.getLong(1)).optional().orElse(null);
    }

    @Transactional
    public StaffService.Invited add(UUID tenantId, UUID actor, String firstName, String lastName, String phone, String money) {
        if (firstName == null || firstName.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write the lawyer's name").field("firstName");
        if (phone == null || phone.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write the WhatsApp number").field("phone");
        Long limit = limit(tenantId);
        if (limit != null && lawyerCount(tenantId) >= limit)
            throw new BusinessException(HttpStatus.CONFLICT, "FIRM_PLAN_REQUIRED", "To add a second lawyer, upgrade to the office plan (500 EGP a month)");
        StaffService.Invited inv = staff.invite(actor, firstName.trim(), lastName == null ? "" : lastName.trim(), phone, null, null, accessFor(level(money)), true);
        audit.record(actor, tenantId, "FIRM_LAWYER_ADDED", "user", inv.userId(), "{\"money\":\"" + level(money) + "\"}");
        return inv;
    }

    @Transactional
    public Map<String, String> setMoney(UUID tenantId, UUID actor, UUID userId, String money) {
        UUID membership = firmMembership(tenantId, userId);
        Map<String, String> access = accessFor(level(money));
        rbac.setScreenAccess(membership, access);
        audit.record(actor, tenantId, "FIRM_LAWYER_MONEY", "user", userId, "{\"money\":\"" + level(money) + "\"}");
        return access;
    }

    /** Removes the lawyer from the office. Their cases and clients stay with the office (the owner sees them and can hand them to someone else). Returns how many were left without a lawyer. */
    @Transactional
    public Map<String, Object> remove(UUID tenantId, UUID actor, UUID userId) {
        firmMembership(tenantId, userId);
        long cases = jdbc.sql("""
                SELECT count(*) FROM legal.case_lawyers cl WHERE cl.tenant_id = :t AND cl.user_id = :u
                  AND NOT EXISTS (SELECT 1 FROM legal.case_lawyers o WHERE o.case_id = cl.case_id AND o.user_id <> :u)
                """).param("t", tenantId).param("u", userId).query(Long.class).single();
        staff.remove(actor, userId);
        jdbc.sql("DELETE FROM legal.case_lawyers WHERE tenant_id = :t AND user_id = :u").param("t", tenantId).param("u", userId).update();
        jdbc.sql("DELETE FROM legal.client_lawyers WHERE tenant_id = :t AND user_id = :u").param("t", tenantId).param("u", userId).update();
        jdbc.sql("UPDATE legal.bookings SET assigned_to = NULL WHERE tenant_id = :t AND assigned_to = :u").param("t", tenantId).param("u", userId).update();
        jdbc.sql("UPDATE legal.cases SET assigned_to = (SELECT cl.user_id FROM legal.case_lawyers cl WHERE cl.case_id = legal.cases.id ORDER BY cl.added_at LIMIT 1) WHERE tenant_id = :t AND assigned_to = :u")
                .param("t", tenantId).param("u", userId).update();
        return Map.of("casesWithoutLawyer", cases);
    }

    @Transactional
    public String newPin(UUID tenantId, UUID actor, UUID userId) {
        firmMembership(tenantId, userId);
        return staff.reissuePin(actor, userId);
    }

    /** Sends the activation code to the lawyer on the office's own linked WhatsApp, when it is linked. Returns whether it was sent. */
    public boolean sendPin(UUID tenantId, String phone, String firstName, String pin, String officeName) {
        if (pin == null || !whatsapp.linked(tenantId)) return false;
        String text = "أهلاً " + firstName + "، تمت إضافتك محاميًا في " + officeName + ".\nكود التفعيل: " + pin + "\nادخل لوحة التحكم من رابط المكتب (صفحة /dashboard/login) برقم موبايلك والكود، وبعدها اختر كلمة مرورك.";
        try { return whatsapp.sendNow(tenantId, phone, text); } catch (RuntimeException e) { return false; }
    }

    private UUID firmMembership(UUID tenantId, UUID userId) {
        return jdbc.sql("""
                SELECT m.id FROM core.user_tenant_memberships m JOIN core.membership_roles mr ON mr.membership_id = m.id JOIN core.roles r ON r.id = mr.role_id
                WHERE m.tenant_id = :t AND m.user_id = :u AND m.status = 'ACTIVE' AND r.code = 'LAWYER_FIRM'
                """).param("t", tenantId).param("u", userId).query(UUID.class).optional()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Lawyer not found"));
    }
}
