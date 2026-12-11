package com.platform.commerce.loyaltycard;

import com.platform.audit.AuditService;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.Rows;
import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A waiting line without paper tickets (cafés, salons, barbers, service centres): the customer scans the shop's QR, takes a number and follows their place on the
 * phone; staff call the next number from the dashboard and the customer's page shows "your turn" (with sound and vibration). Numbers start again every day.
 */
@Service
public class QueueService {
    static final Set<String> STATUSES = Set.of("WAITING", "CALLED", "SERVED", "NO_SHOW", "CANCELLED");

    private final JdbcClient jdbc;
    private final LoyaltyCardService cards;
    private final AuditService audit;

    public QueueService(JdbcClient jdbc, LoyaltyCardService cards, AuditService audit) {
        this.jdbc = jdbc;
        this.cards = cards;
        this.audit = audit;
    }

    private Map<String, Object> settings(UUID t) {
        return jdbc.sql("""
                SELECT coalesce(q.enabled, false) AS enabled, coalesce(q.is_open, true) AS is_open, coalesce(q.avg_minutes, 10) AS avg_minutes, coalesce(q.note, '') AS note,
                       coalesce(t.timezone, 'Africa/Cairo') AS timezone
                FROM core.tenants t LEFT JOIN commerce.queue_settings q ON q.tenant_id = t.id WHERE t.id = :t
                """).param("t", t).query().singleRow();
    }

    private static LocalDate today(Map<String, Object> s) {
        try { return LocalDate.now(ZoneId.of((String) s.get("timezone"))); } catch (RuntimeException e) { return LocalDate.now(ZoneId.of("Africa/Cairo")); }
    }

    // ---- the customer ---------------------------------------------------------------------------------------------------

    /** What the QR page shows before taking a number. */
    public Map<String, Object> status(UUID t) {
        var s = settings(t);
        var shop = cards.settingsRow(t);
        LocalDate day = today(s);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", s.get("enabled"));
        m.put("open", s.get("is_open"));
        m.put("note", s.get("note"));
        m.put("shopName", shop.get("shop_name"));
        m.put("color", cards.color(shop));
        m.put("logoUrl", cards.logoUrl(t));
        long waiting = jdbc.sql("SELECT count(*) FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status = 'WAITING'").param("t", t).param("d", Date.valueOf(day)).query(Long.class).single();
        m.put("waiting", waiting);
        m.put("estimateMinutes", waiting * ((Number) s.get("avg_minutes")).intValue());
        m.put("nowServing", nowServing(t, day));
        return m;
    }

    private Integer nowServing(UUID t, LocalDate day) {
        return jdbc.sql("SELECT number FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status IN ('CALLED', 'SERVED') ORDER BY called_at DESC NULLS LAST LIMIT 1")
                .param("t", t).param("d", Date.valueOf(day)).query(Integer.class).optional().orElse(null);
    }

    public record TakeReq(String name, String phone, Integer partySize, String note) {}

    @Transactional
    public Map<String, Object> take(UUID t, TakeReq r) {
        var s = settings(t);
        if (!Boolean.TRUE.equals(s.get("enabled"))) throw BusinessException.badRequest("QUEUE_OFF", "This shop has no waiting line");
        if (!Boolean.TRUE.equals(s.get("is_open"))) throw BusinessException.badRequest("QUEUE_CLOSED", "The waiting line is closed right now");
        String name = r.name() == null ? "" : LoyaltyCardService.limit(r.name().trim(), 80);
        if (name.isEmpty()) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter your name");
        String phone = r.phone() == null || r.phone().isBlank() ? null : PhoneNormalizer.normalize(r.phone().replace(" ", ""));
        int party = r.partySize() == null ? 1 : r.partySize();
        if (party < 1 || party > 50) throw BusinessException.badRequest("VALIDATION_ERROR", "Number of people is not valid");
        LocalDate day = today(s);
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtext(:k))").param("k", "queue|" + t + "|" + day).query().listOfRows();
        if (phone != null) {
            var open = jdbc.sql("SELECT id, token FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND phone = :p AND status IN ('WAITING', 'CALLED')").param("t", t).param("d", Date.valueOf(day)).param("p", phone)
                    .query().listOfRows().stream().findFirst();
            if (open.isPresent()) return ticket(t, (UUID) open.get().get("id"), (String) open.get().get("token"));   // the same person does not take two numbers
        }
        int number = jdbc.sql("SELECT coalesce(max(number), 0) + 1 FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d").param("t", t).param("d", Date.valueOf(day)).query(Integer.class).single();
        UUID id = UUID.randomUUID();
        String token = LoyaltyCardService.newToken();
        jdbc.sql("INSERT INTO commerce.queue_tickets (id, tenant_id, day, number, token, name, phone, party_size, note) VALUES (:i, :t, :d, :n, :k, :nm, :p, :ps, :no)")
                .param("i", id).param("t", t).param("d", Date.valueOf(day)).param("n", number).param("k", token).param("nm", name).param("p", phone).param("ps", party)
                .param("no", r.note() == null ? "" : LoyaltyCardService.limit(r.note().trim(), 200)).update();
        return ticket(t, id, token);
    }

    private Map<String, Object> row(UUID t, UUID id) {
        return jdbc.sql("SELECT * FROM commerce.queue_tickets WHERE id = :i AND tenant_id = :t").param("i", id).param("t", t).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("TICKET_NOT_FOUND", "This ticket does not exist"));
    }

    /** The customer's page (polled every few seconds). */
    public Map<String, Object> ticket(UUID t, UUID id, String token) {
        var r = row(t, id);
        if (!LoyaltyCardService.sameToken(token, (String) r.get("token"))) throw BusinessException.notFound("TICKET_NOT_FOUND", "This ticket does not exist");
        var s = settings(t);
        LocalDate day = ((Date) r.get("day")).toLocalDate();
        long ahead = "WAITING".equals(r.get("status"))
                ? jdbc.sql("SELECT count(*) FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status = 'WAITING' AND number < :n").param("t", t).param("d", Date.valueOf(day)).param("n", r.get("number")).query(Long.class).single()
                : 0;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("token", token);
        m.put("number", r.get("number"));
        m.put("name", r.get("name"));
        m.put("status", r.get("status"));
        m.put("ahead", ahead);
        m.put("estimateMinutes", ahead * ((Number) s.get("avg_minutes")).intValue());
        m.put("nowServing", nowServing(t, day));
        m.put("calledAt", r.get("called_at"));
        m.put("today", day.equals(today(s)));
        return m;
    }

    @Transactional
    public Map<String, Object> cancel(UUID t, UUID id, String token) {
        ticket(t, id, token);
        jdbc.sql("UPDATE commerce.queue_tickets SET status = 'CANCELLED', done_at = now() WHERE id = :i AND status IN ('WAITING', 'CALLED')").param("i", id).update();
        return ticket(t, id, token);
    }

    // ---- staff ----------------------------------------------------------------------------------------------------------

    public Map<String, Object> board(UUID t) {
        var s = settings(t);
        LocalDate day = today(s);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("settings", Map.of("enabled", s.get("enabled"), "open", s.get("is_open"), "avgMinutes", s.get("avg_minutes"), "note", s.get("note")));
        m.put("tickets", Rows.camel(jdbc.sql("SELECT id, number, name, phone, party_size, note, status, created_at, called_at FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status IN ('WAITING', 'CALLED') ORDER BY number")
                .param("t", t).param("d", Date.valueOf(day)).query().listOfRows()));
        m.put("served", jdbc.sql("SELECT count(*) FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status = 'SERVED'").param("t", t).param("d", Date.valueOf(day)).query(Long.class).single());
        m.put("nowServing", nowServing(t, day));
        m.put("joinUrl", cards.shopBase(t) + "/queue");
        return m;
    }

    public record SettingsReq(Boolean enabled, Boolean open, Integer avgMinutes, String note) {}

    @Transactional
    public Map<String, Object> saveSettings(UUID t, UUID actor, SettingsReq r) {
        var cur = settings(t);
        int avg = r.avgMinutes() != null ? r.avgMinutes() : ((Number) cur.get("avg_minutes")).intValue();
        if (avg < 1 || avg > 240) throw BusinessException.badRequest("VALIDATION_ERROR", "Minutes per customer must be between 1 and 240");
        jdbc.sql("""
                INSERT INTO commerce.queue_settings (tenant_id, enabled, is_open, avg_minutes, note) VALUES (:t, :e, :o, :a, :n)
                ON CONFLICT (tenant_id) DO UPDATE SET enabled = :e, is_open = :o, avg_minutes = :a, note = :n, updated_at = now()
                """).param("t", t).param("e", r.enabled() != null ? r.enabled() : (Boolean) cur.get("enabled")).param("o", r.open() != null ? r.open() : (Boolean) cur.get("is_open"))
                .param("a", avg).param("n", r.note() != null ? LoyaltyCardService.limit(r.note().trim(), 300) : (String) cur.get("note")).update();
        audit.record(actor, t, "SETTINGS_CHANGED", "queue", null, null);
        return board(t);
    }

    /** Calls the first waiting number (the one already called stays on screen until it is marked served or no-show). */
    @Transactional
    public Map<String, Object> callNext(UUID t) {
        LocalDate day = today(settings(t));
        var next = jdbc.sql("SELECT id FROM commerce.queue_tickets WHERE tenant_id = :t AND day = :d AND status = 'WAITING' ORDER BY number LIMIT 1 FOR UPDATE SKIP LOCKED").param("t", t).param("d", Date.valueOf(day)).query(UUID.class).optional();
        if (next.isEmpty()) throw BusinessException.badRequest("QUEUE_EMPTY", "Nobody is waiting");
        jdbc.sql("UPDATE commerce.queue_tickets SET status = 'CALLED', called_at = now() WHERE id = :i").param("i", next.get()).update();
        return board(t);
    }

    @Transactional
    public Map<String, Object> setStatus(UUID t, UUID id, String status) {
        String st = status == null ? "" : status.toUpperCase();
        if (!STATUSES.contains(st)) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown status");
        row(t, id);
        jdbc.sql("""
                UPDATE commerce.queue_tickets SET status = :s, called_at = CASE WHEN :s = 'CALLED' THEN now() ELSE called_at END,
                    done_at = CASE WHEN :s IN ('SERVED', 'NO_SHOW', 'CANCELLED') THEN now() ELSE NULL END WHERE id = :i AND tenant_id = :t
                """).param("s", st).param("i", id).param("t", t).update();
        return board(t);
    }

    /** Numbers taken by staff for someone at the door (no phone). */
    public Map<String, Object> addWalkIn(UUID t, TakeReq r) {
        var s = settings(t);
        if (!Boolean.TRUE.equals(s.get("enabled"))) throw BusinessException.badRequest("QUEUE_OFF", "Switch the waiting line on first");
        take(t, new TakeReq(r.name() == null || r.name().isBlank() ? "—" : r.name(), r.phone(), r.partySize(), r.note()));
        return board(t);
    }

    public List<String> statuses() { return List.copyOf(STATUSES); }
}
