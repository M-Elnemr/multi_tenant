package com.platform.resume;

import com.platform.audit.AuditService;
import com.platform.shared.BusinessException;
import com.platform.shared.Page;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.Rows;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * ELMANASSA RESUME pricing: no free plan. 14 days of trial from sign-up, then 100 EGP a month (no VAT line: it is a personal product).
 * Paying extends {@code paid_until} by whole months. When both periods are over the account is read-only and its public website is hidden
 * (nothing is deleted); paying brings everything back.
 */
@Service
public class ResumeBilling {
    public static final long MONTH_MINOR = 10_000;   // 100 EGP
    public static final int TRIAL_DAYS = 14;
    private static final Set<Integer> MONTHS = Set.of(1, 3, 6, 12);
    private final JdbcClient jdbc;
    private final AuditService audit;

    public ResumeBilling(JdbcClient jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    /** TRIAL, ACTIVE (paid) or EXPIRED, with the days left of whichever is running. */
    public Map<String, Object> status(UUID account) {
        var row = jdbc.sql("SELECT trial_ends_at, paid_until FROM resume.accounts WHERE id = :a").param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found"));
        Instant now = Instant.now();
        Instant trial = row.get("trial_ends_at") == null ? null : ((java.sql.Timestamp) row.get("trial_ends_at")).toInstant();
        Instant paid = row.get("paid_until") == null ? null : ((java.sql.Timestamp) row.get("paid_until")).toInstant();
        String state = paid != null && paid.isAfter(now) ? "ACTIVE" : trial != null && trial.isAfter(now) ? "TRIAL" : "EXPIRED";
        Instant end = "ACTIVE".equals(state) ? paid : trial;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("state", state);
        out.put("trialEndsAt", trial == null ? null : trial.toString());
        out.put("paidUntil", paid == null ? null : paid.toString());
        out.put("daysLeft", "EXPIRED".equals(state) || end == null ? 0 : (long) Math.ceil(Duration.between(now, end).toMillis() / 86_400_000.0));
        out.put("monthMinor", MONTH_MINOR);
        out.put("trialDays", TRIAL_DAYS);
        out.put("currency", "EGP");
        out.put("openRequest", openRequest(account));
        return out;
    }

    public boolean active(UUID account) { return !"EXPIRED".equals(status(account).get("state")); }

    /** Writes are refused once the trial / paid period is over. */
    public void requireActive(UUID account) {
        if (!active(account)) throw new BusinessException(HttpStatus.PAYMENT_REQUIRED, "SUBSCRIPTION_REQUIRED", "Your trial ended. Subscribe (100 EGP a month) to keep editing and publishing.");
    }

    private Map<String, Object> openRequest(UUID account) {
        return jdbc.sql("SELECT id, months, amount_minor, currency, phone, status, created_at FROM resume.pay_requests WHERE account_id = :a AND status IN ('NEW','CONTACTED')")
                .param("a", account).query().listOfRows().stream().findFirst().map(Rows::camel).orElse(null);
    }

    /** One open request per account: asking again with other months or a new number updates it. */
    @Transactional
    public Map<String, Object> request(UUID account, Map<String, Object> body) {
        int months = body.get("months") instanceof Number n ? n.intValue() : 1;
        if (!MONTHS.contains(months)) throw RV.bad("months", "invalid");
        String phone = PhoneNormalizer.normalize(body.get("phone") instanceof String s ? s : null);
        if (phone == null) throw BusinessException.badRequest("PHONE_REQUIRED", "A mobile number is required so customer service can contact you").field("phone");
        long amount = MONTH_MINOR * months;
        var open = openRequest(account);
        if (open != null) {
            jdbc.sql("UPDATE resume.pay_requests SET months = :m, amount_minor = :a, phone = :p WHERE id = :i").param("m", months).param("a", amount).param("p", phone).param("i", open.get("id")).update();
        } else {
            jdbc.sql("INSERT INTO resume.pay_requests (account_id, months, amount_minor, phone) VALUES (:a, :m, :amt, :p)").param("a", account).param("m", months).param("amt", amount).param("p", phone).update();
        }
        return status(account);
    }

    // ---- platform side --------------------------------------------------------------------------------------------------------

    public Map<String, Object> adminList(String status, Page page) {
        String where = " WHERE (CAST(:s AS varchar) IS NULL OR r.status = CAST(:s AS varchar))";
        long total = jdbc.sql("SELECT count(*) FROM resume.pay_requests r" + where).param("s", status).query(Long.class).single();
        var rows = jdbc.sql("""
                SELECT r.id, r.account_id, r.months, r.amount_minor, r.currency, r.phone, r.status, r.admin_note, r.created_at, r.handled_at,
                       a.full_name, a.email, a.trial_ends_at, a.paid_until
                FROM resume.pay_requests r JOIN resume.accounts a ON a.id = r.account_id
                """ + where + " ORDER BY (r.status IN ('NEW','CONTACTED')) DESC, r.created_at DESC LIMIT :lim OFFSET :off")
                .param("s", status).param("lim", page.pageSize()).param("off", page.offset()).query().listOfRows();
        return page.wrap(Rows.camel(rows), total);
    }

    /** PAID adds the months to the end of the running paid period (or to today when it is over). */
    @Transactional
    public Map<String, Object> handle(UUID actor, UUID id, String status, String note) {
        if (!Set.of("CONTACTED", "PAID", "REJECTED").contains(status)) throw BusinessException.badRequest("VALIDATION_ERROR", "Status must be CONTACTED, PAID or REJECTED");
        var r = jdbc.sql("SELECT account_id, months, status FROM resume.pay_requests WHERE id = :i FOR UPDATE").param("i", id).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Request not found"));
        if ("PAID".equals(r.get("status"))) throw BusinessException.conflict("ALREADY_PAID", "This request is already marked paid");
        UUID account = (UUID) r.get("account_id");
        if ("PAID".equals(status)) {
            jdbc.sql("UPDATE resume.accounts SET paid_until = greatest(coalesce(paid_until, now()), now()) + (:m * interval '1 month'), updated_at = now() WHERE id = :a")
                    .param("m", ((Number) r.get("months")).intValue()).param("a", account).update();
        }
        jdbc.sql("UPDATE resume.pay_requests SET status = :s, admin_note = coalesce(:n, admin_note), handled_by = :h, handled_at = now() WHERE id = :i")
                .param("s", status).param("n", note).param("h", actor).param("i", id).update();
        audit.record(actor, null, "RESUME_PAY_REQUEST_" + status, "resume_pay_request", id, null);
        return Rows.camel(jdbc.sql("SELECT id, account_id, months, amount_minor, status, admin_note FROM resume.pay_requests WHERE id = :i").param("i", id).query().listOfRows().get(0));
    }
}
