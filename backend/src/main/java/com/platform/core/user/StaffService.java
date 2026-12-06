package com.platform.core.user;

import com.platform.audit.AuditService;
import com.platform.core.auth.ActivationService;
import com.platform.core.rbac.RbacService;
import com.platform.core.rbac.ScreenCatalog;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.TenantContext;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Adds a doctor / receptionist / store staff member in one step. The person is created INVITED and
 * receives a one-time activation PIN to set their own password; no SMS or email service is needed.
 */
@Service
public class StaffService {
    private static final Map<String, Set<String>> ASSIGNABLE = Map.of(
            "STORE", Set.of("STORE_ADMIN", "STORE_MANAGER", "INVENTORY_MANAGER", "ORDER_MANAGER", "CUSTOMER_SUPPORT", "REPORT_VIEWER"),
            "CLINIC", Set.of("DOCTOR", "CLINIC_ADMIN", "RECEPTIONIST", "NURSE", "LAB_COORDINATOR", "ACCOUNTANT", "REPORT_VIEWER"),
            "LAWYER", Set.of("ASSOCIATE", "LEGAL_SECRETARY", "ACCOUNTANT", "REPORT_VIEWER"),
            "SERVICE", Set.of("STORE_ADMIN", "STORE_MANAGER", "INVENTORY_MANAGER", "ORDER_MANAGER", "CUSTOMER_SUPPORT", "REPORT_VIEWER"));

    public record Invited(UUID userId, UUID membershipId, String activationPin, boolean needsActivation) {}

    private final UserRepository users;
    private final MembershipRepository memberships;
    private final RbacService rbac;
    private final ActivationService activation;
    private final AuditService audit;
    private final com.platform.billing.EntitlementService entitlements;
    private final org.springframework.context.ApplicationEventPublisher events;
    private final org.springframework.jdbc.core.simple.JdbcClient jdbc;

    public StaffService(UserRepository users, MembershipRepository memberships, RbacService rbac,
                        ActivationService activation, AuditService audit,
                        com.platform.billing.EntitlementService entitlements, org.springframework.jdbc.core.simple.JdbcClient jdbc,
                        org.springframework.context.ApplicationEventPublisher events) {
        this.events = events;
        this.entitlements = entitlements;
        this.jdbc = jdbc;
        this.users = users;
        this.memberships = memberships;
        this.rbac = rbac;
        this.activation = activation;
        this.audit = audit;
    }

    /** The base role of an employee whose screens the owner chose: one per kind of business, so a lawyer is never a clinic employee. */
    static String customStaffRole(String tenantType) {
        if (com.platform.core.tenant.TenantType.isShopLike(tenantType)) return "STORE_STAFF";
        return "LAWYER".equals(tenantType) ? "LAWYER_STAFF" : "CLINIC_STAFF";
    }

    @Transactional
    public Invited invite(UUID actor, String firstName, String lastName, String phoneRaw, String email, String role, Map<String, String> access) {
        return invite(actor, firstName, lastName, phoneRaw, email, role, access, false);
    }

    /** {@code firmLawyer}: a lawyer of a law office. They keep their own fixed role (so the data they see is limited to theirs) and do not count against the staff limit (the office plan counts lawyers instead). */
    @Transactional
    public Invited invite(UUID actor, String firstName, String lastName, String phoneRaw, String email, String role, Map<String, String> access, boolean firmLawyer) {
        TenantContext.Current t = TenantContext.require();
        boolean custom = access != null && !access.isEmpty();
        if (firmLawyer) {
            access = validAccess(t.type(), access == null ? Map.of() : access);
            role = "LAWYER_FIRM";
            custom = true;
        } else if (custom) {
            access = validAccess(t.type(), access);
            role = customStaffRole(t.type());
        } else if (role == null || !ASSIGNABLE.getOrDefault(t.type(), Set.of()).contains(role)) {
            throw BusinessException.badRequest("ROLE_NOT_ASSIGNABLE", "Choose a role or the screens this employee can open");
        }
        String phone = PhoneNormalizer.normalize(phoneRaw);
        long staffCount = jdbc.sql("""
                SELECT count(DISTINCT m.id) FROM core.user_tenant_memberships m
                JOIN core.membership_roles mr ON mr.membership_id = m.id JOIN core.roles r ON r.id = mr.role_id
                WHERE m.tenant_id = :t AND m.status = 'ACTIVE' AND r.code NOT IN ('CUSTOMER','PATIENT','GUARDIAN','LAWYER_FIRM')
                """).param("t", t.id()).query(Long.class).single();
        if (!firmLawyer) entitlements.requireCapacity(t.id(), "max_staff", staffCount);
        User u = users.findByPhone(phone).orElse(null);
        boolean needsActivation = false;
        if (u == null) {
            u = new User();
            u.setPhone(phone);
            u.setEmail(com.platform.shared.PhoneNormalizer.cleanEmail(email));
            u.setFirstName(firstName);
            u.setLastName(lastName == null ? "" : lastName);
            u.setStatus(User.Status.INVITED);
            u = users.saveAndFlush(u);
            needsActivation = true;
        } else if (u.getStatus() == User.Status.INVITED) {
            needsActivation = true;
        }
        if (needsActivation && memberships.findByUserId(u.getId()).stream()
                .anyMatch(x -> !x.getTenantId().equals(t.id()) && x.getStatus() == Membership.Status.ACTIVE)) {
            // An un-activated account created by another tenant: handing this tenant a PIN would let it take that account over.
            throw BusinessException.conflict("PHONE_PENDING_ELSEWHERE", "This phone number has a pending account elsewhere");
        }
        Membership m = memberships.findByUserIdAndTenantId(u.getId(), t.id()).orElseGet(Membership::new);
        return finish(actor, t, u, m, role, custom ? access : null, needsActivation);
    }

    private Invited finish(UUID actor, TenantContext.Current t, User u, Membership m, String role, Map<String, String> access, boolean needsActivation) {
        m.setUserId(u.getId());
        m.setTenantId(t.id());
        m.setStatus(Membership.Status.ACTIVE);
        m = memberships.saveAndFlush(m);
        rbac.assignTenantRole(m.getId(), role);
        if (access != null) rbac.setScreenAccess(m.getId(), access);
        events.publishEvent(new StaffInvitedEvent(t.id(), u.getId(), role));
        String pin = needsActivation ? activation.issue(u.getId(), t.id(), actor) : null;
        audit.record(actor, t.id(), "STAFF_INVITED", "user", u.getId(), "{\"role\":\"" + role + "\"" + (access == null ? "" : ",\"access\":" + json(access)) + "}");
        return new Invited(u.getId(), m.getId(), pin, needsActivation);
    }

    /** Screen keys and levels are validated against the catalogue, so plain quoting is safe. */
    private static String json(Map<String, String> m) {
        return m.entrySet().stream().map(e -> "\"" + e.getKey() + "\":\"" + e.getValue() + "\"").collect(java.util.stream.Collectors.joining(",", "{", "}"));
    }

    /** Only known screens and READ/WRITE levels; a hidden screen is simply left out. */
    private Map<String, String> validAccess(String tenantType, Map<String, String> access) {
        Map<String, String> out = new LinkedHashMap<>();
        access.forEach((screen, level) -> {
            if ("HIDDEN".equals(level) || level == null) return;
            if (!ScreenCatalog.isScreen(tenantType, screen)) throw BusinessException.badRequest("UNKNOWN_SCREEN", "Unknown screen " + screen);
            if (!"READ".equals(level) && !"WRITE".equals(level)) throw BusinessException.badRequest("BAD_ACCESS_LEVEL", "Access must be READ or WRITE");
            out.put(screen, level);
        });
        return out;
    }

    /** Changes which screens an employee can open. Owners and yourself cannot be edited, and role-based employees are moved to hand-picked access. */
    @Transactional
    public Map<String, String> setAccess(UUID actor, UUID userId, Map<String, String> access) {
        TenantContext.Current t = TenantContext.require();
        if (actor.equals(userId)) throw BusinessException.badRequest("CANNOT_EDIT_SELF", "You cannot change your own access");
        Membership m = memberships.findByUserIdAndTenantId(userId, t.id()).filter(x -> x.getStatus() != Membership.Status.REMOVED)
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Member not found"));
        java.util.List<String> roles = rbac.roleCodes(m.getId());
        if (roles.contains("LAWYER_FIRM")) throw BusinessException.badRequest("USE_OFFICE_LAWYERS", "Manage office lawyers from the office lawyers page");
        if (roles.stream().anyMatch(r -> r.endsWith("_OWNER"))) throw BusinessException.forbidden("CANNOT_EDIT_OWNER", "The owner always has full access");
        Map<String, String> clean = validAccess(t.type(), access == null ? Map.of() : access);
        // move off the fixed roles so the chosen screens are exactly what the employee gets
        jdbc.sql("DELETE FROM core.membership_roles WHERE membership_id = :m AND role_id IN (SELECT id FROM core.roles WHERE code NOT IN ('CUSTOMER','PATIENT','GUARDIAN') AND tenant_id IS NULL)").param("m", m.getId()).update();
        rbac.assignTenantRole(m.getId(), customStaffRole(t.type()));
        rbac.setScreenAccess(m.getId(), clean);
        audit.record(actor, t.id(), "STAFF_ACCESS_CHANGED", "user", userId, "{\"access\":" + json(clean) + "}");
        return clean;
    }

    public java.util.List<java.util.Map<String, Object>> list(UUID tenantId) {
        String tenantType = TenantContext.require().type();
        java.util.List<java.util.Map<String, Object>> rows = com.platform.shared.Rows.camel(jdbc.sql("""
                SELECT u.id AS user_id, u.first_name, u.last_name, u.phone, u.email, u.status AS user_status, m.status AS membership_status, m.created_at,
                       (SELECT string_agg(r.code, ',' ORDER BY r.code) FROM core.membership_roles mr JOIN core.roles r ON r.id = mr.role_id WHERE mr.membership_id = m.id) AS roles
                FROM core.user_tenant_memberships m JOIN core.users u ON u.id = m.user_id
                WHERE m.tenant_id = :t AND m.status <> 'REMOVED' AND EXISTS (
                    SELECT 1 FROM core.membership_roles mr JOIN core.roles r ON r.id = mr.role_id WHERE mr.membership_id = m.id AND r.code NOT IN ('CUSTOMER','PATIENT','GUARDIAN','LAWYER_FIRM'))
                ORDER BY m.created_at
                """).param("t", tenantId).query().listOfRows());
        return rows.stream().map(r -> {
            Map<String, Object> o = new LinkedHashMap<>(r);
            UUID membershipId = jdbc.sql("SELECT id FROM core.user_tenant_memberships WHERE user_id = :u AND tenant_id = :t")
                    .param("u", r.get("userId")).param("t", tenantId).query(UUID.class).single();
            o.put("access", rbac.screenAccess(membershipId));   // chosen by hand (empty for role-based members)
            o.put("screens", ScreenCatalog.levels(tenantType, rbac.permissionCodes(membershipId)));   // what they can actually open
            return (java.util.Map<String, Object>) o;
        }).toList();
    }

    /** Removes someone from staff. Owners and yourself cannot be removed here; their other relationships (customer/patient) are untouched. */
    @Transactional
    public void remove(UUID actor, UUID userId) {
        TenantContext.Current t = TenantContext.require();
        if (actor.equals(userId)) throw BusinessException.badRequest("CANNOT_REMOVE_SELF", "You cannot remove yourself");
        Membership m = memberships.findByUserIdAndTenantId(userId, t.id()).orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Member not found"));
        if (rbac.roleCodes(m.getId()).stream().anyMatch(r -> r.endsWith("_OWNER"))) throw BusinessException.forbidden("CANNOT_REMOVE_OWNER", "The owner cannot be removed");
        jdbc.sql("DELETE FROM core.membership_roles WHERE membership_id = :m AND role_id IN (SELECT id FROM core.roles WHERE code NOT IN ('CUSTOMER','PATIENT','GUARDIAN') AND tenant_id IS NULL)").param("m", m.getId()).update();
        if (rbac.roleCodes(m.getId()).isEmpty()) { m.setStatus(Membership.Status.REMOVED); memberships.save(m); }
        audit.record(actor, t.id(), "STAFF_REMOVED", "user", userId, null);
    }

    /** Staff regenerates a PIN for someone who forgot their password. Works for any member of this tenant. */
    @Transactional
    public String reissuePin(UUID actor, UUID userId) {
        TenantContext.Current t = TenantContext.require();
        Membership m = memberships.findByUserIdAndTenantId(userId, t.id())
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Member not found"));
        // The password is a global identity: never let one tenant reset an account it shares with others, or an owner.
        boolean shared = memberships.findByUserId(userId).stream()
                .anyMatch(x -> !x.getTenantId().equals(t.id()) && x.getStatus() == Membership.Status.ACTIVE);
        boolean owner = rbac.roleCodes(m.getId()).stream().anyMatch(r -> r.endsWith("_OWNER"));
        if (shared || owner) throw BusinessException.forbidden("PIN_REISSUE_NOT_ALLOWED", "Ask platform support to recover this account");
        String pin = activation.issue(userId, t.id(), actor);
        audit.record(actor, t.id(), "ACTIVATION_PIN_REISSUED", "user", userId, null);
        return pin;
    }
}
