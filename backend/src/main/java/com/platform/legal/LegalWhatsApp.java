package com.platform.legal;

import com.platform.chat.EvolutionService;
import com.platform.shared.BusinessException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * WhatsApp messages from a law office to its clients — fixed texts, never AI. They go ONLY from the office's own linked number through the free
 * (unofficial, Evolution) WhatsApp link, and they are FREE for law offices (owner decision 2026-11-29: no AI and no paid API means no cost to pass on).
 * Every message is queued once per (kind, ref)
 * in legal.wa_messages and sent by a scheduler, so a lawyer's click never waits for WhatsApp and nothing is ever sent twice. A message that could
 * not go out within a day is dropped (an old reminder is worse than none).
 */
@Component
public class LegalWhatsApp {
    private static final Logger log = LoggerFactory.getLogger(LegalWhatsApp.class);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("h:mm a");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEEE d/M", new java.util.Locale("ar"));
    private static final int MAX_ATTEMPTS = 3;

    private final JdbcClient jdbc;
    private final EvolutionService evolution;
    private final com.platform.chat.PlatformWhatsApp platform;

    public LegalWhatsApp(JdbcClient jdbc, @Lazy EvolutionService evolution, @Lazy com.platform.chat.PlatformWhatsApp platform) {
        this.jdbc = jdbc;
        this.evolution = evolution;
        this.platform = platform;
    }

    /** The office's switches and the facts its messages need. */
    record Office(String name, String phone, String address, String mapUrl, String site, String reviewUrl, ZoneId tz,
                  boolean booking, boolean hearing, boolean review) {}

    Office office(UUID tenantId) {
        var r = jdbc.sql("""
                SELECT p.title, p.display_name, p.phone, p.office_address, p.office_city, p.map_url, p.google_review_url, p.wa_booking_messages, p.wa_hearing_reminders, p.wa_review_requests,
                       t.timezone, (SELECT d.host FROM core.tenant_domains d WHERE d.tenant_id = t.id AND d.is_verified ORDER BY d.is_primary DESC, (d.kind = 'CUSTOM') DESC, d.created_at LIMIT 1) AS host
                FROM legal.profiles p JOIN core.tenants t ON t.id = p.tenant_id WHERE p.tenant_id = :t
                """).param("t", tenantId).query().singleRow();
        String title = (String) r.get("title");
        String name = (title == null || title.isBlank() ? "" : title + " ") + r.get("display_name");
        String address = String.join("، ", java.util.stream.Stream.of((String) r.get("office_address"), (String) r.get("office_city")).filter(s -> s != null && !s.isBlank()).toList());
        ZoneId tz;
        try { tz = ZoneId.of((String) r.get("timezone")); } catch (RuntimeException e) { tz = ZoneId.of("Africa/Cairo"); }
        return new Office(name, (String) r.get("phone"), address, (String) r.get("map_url"), r.get("host") == null ? null : "https://" + r.get("host"),
                (String) r.get("google_review_url"), tz, Boolean.TRUE.equals(r.get("wa_booking_messages")), Boolean.TRUE.equals(r.get("wa_hearing_reminders")), Boolean.TRUE.equals(r.get("wa_review_requests")));
    }

    // ---- queue -----------------------------------------------------------------------------------------------------------------------

    /** Queues one message; false when the same (kind, ref) was already queued or the phone is empty. */
    public boolean enqueue(UUID tenantId, String kind, String refKey, String phone, String body) {
        if (phone == null || phone.replaceAll("\\D", "").length() < 8 || body == null || body.isBlank()) return false;
        return jdbc.sql("INSERT INTO legal.wa_messages (tenant_id, kind, ref_key, phone, body) VALUES (:t, :k, :r, :p, :b) ON CONFLICT (tenant_id, kind, ref_key) DO NOTHING")
                .param("t", tenantId).param("k", kind).param("r", refKey).param("p", phone).param("b", body).update() > 0;
    }

    /** Every minute: send what is queued, oldest first, from each office's own number. */
    @Scheduled(fixedDelayString = "${app.legal.wa-interval:PT1M}", initialDelayString = "PT1M")
    public void flush() {
        jdbc.sql("UPDATE legal.wa_messages SET status = 'SKIPPED' WHERE status = 'PENDING' AND created_at < now() - interval '24 hours'").update();
        var rows = jdbc.sql("""
                UPDATE legal.wa_messages SET attempts = attempts + 1 WHERE id IN (
                  SELECT id FROM legal.wa_messages WHERE status = 'PENDING' AND attempts < :max ORDER BY created_at LIMIT 40 FOR UPDATE SKIP LOCKED)
                RETURNING id, tenant_id, kind, phone, body, attempts
                """).param("max", MAX_ATTEMPTS).query().listOfRows();
        for (var r : rows) {
            try { sendOne(r); } catch (RuntimeException e) { log.warn("Legal WhatsApp message failed: {}", e.getMessage()); }
        }
    }

    private void sendOne(Map<String, Object> r) {
        UUID id = (UUID) r.get("id"), t = (UUID) r.get("tenant_id");
        if (!evolution.connected(t)) { status(id, "NO_OWN_NUMBER"); return; }
        if (evolution.sendFreeMid(t, (String) r.get("phone"), (String) r.get("body")) != null) {   // free for law offices: nothing is charged
            jdbc.sql("UPDATE legal.wa_messages SET status = 'SENT', sent_at = now() WHERE id = :i").param("i", id).update();
            return;
        }
        if (((Number) r.get("attempts")).intValue() >= MAX_ATTEMPTS) status(id, "FAILED");   // else it stays PENDING for the next pass
    }

    private void status(UUID id, String s) { jdbc.sql("UPDATE legal.wa_messages SET status = :s WHERE id = :i").param("s", s).param("i", id).update(); }

    // ---- bookings ----------------------------------------------------------------------------------------------------------------------

    /** A website request: «received» (waiting for the office) or «confirmed» (the office takes requests without review). */
    public void bookingRequested(UUID tenantId, UUID bookingId, boolean confirmed) {
        Office o = office(tenantId);
        if (!o.booking()) return;
        var b = booking(bookingId);
        if ("WHATSAPP".equals(b.get("source"))) return;   // booked through the assistant on WhatsApp: it already answered in the same chat
        String text = confirmed ? confirmedText(o, b, false) : "مرحبًا " + b.get("guest_name") + "،\nاستلم مكتب " + o.name() + " طلب موعدك " + when(o.tz(), ts(b.get("starts_at")))
                + ".\nسنرسل لك التأكيد قريبًا.\nرقم الحجز: " + b.get("code") + track(o, b);
        enqueue(tenantId, confirmed ? "BOOKING_CONFIRMED" : "BOOKING_RECEIVED", bookingId + ":" + epoch(b), (String) b.get("guest_phone"), text);
    }

    /** The office approved, moved, refused or cancelled a booking. */
    public void bookingDecided(UUID tenantId, UUID bookingId, String status, boolean moved, String note) { bookingDecided(tenantId, bookingId, status, moved, note, null); }

    /** notify = the lawyer's tick on this action (true sends even when the booking-messages switch is off, false stays silent); null follows the switch. */
    public void bookingDecided(UUID tenantId, UUID bookingId, String status, boolean moved, String note, Boolean notify) {
        Office o = office(tenantId);
        if (notify == null ? !o.booking() : !notify) return;
        var b = booking(bookingId);
        String when = when(o.tz(), ts(b.get("starts_at")));
        String text = switch (status) {
            case "APPROVED" -> confirmedText(o, b, moved);
            case "DENIED" -> "نعتذر " + b.get("guest_name") + "، تعذّر تأكيد موعدك " + when + " مع " + o.name() + "." + (blank(note) ? "" : "\n" + note.trim())
                    + (blank(o.phone()) ? "" : "\nللتواصل: " + o.phone());
            case "CANCELLED" -> "تم إلغاء موعدك " + when + " مع " + o.name() + "." + (blank(note) ? "" : "\n" + note.trim()) + (blank(o.phone()) ? "" : "\nللتواصل: " + o.phone());
            default -> null;
        };
        if (text != null) enqueue(tenantId, "BOOKING_" + status, bookingId + ":" + epoch(b), (String) b.get("guest_phone"), text);
    }

    private String confirmedText(Office o, Map<String, Object> b, boolean moved) {
        return "مرحبًا " + b.get("guest_name") + "،\n" + (moved ? "تم تغيير موعدك مع " + o.name() + " إلى " : "تم تأكيد موعدك مع " + o.name() + " ") + when(o.tz(), ts(b.get("starts_at"))) + "."
                + (blank(o.address()) ? "" : "\n📍 " + o.address()) + (blank(o.mapUrl()) ? "" : "\n" + o.mapUrl())
                + "\nرقم الحجز: " + b.get("code") + track(o, b);
    }

    /** About a day before an approved session (scheduler). */
    void bookingReminders() {
        for (var b : jdbc.sql("""
                UPDATE legal.bookings b SET wa_reminder_sent_at = now() FROM legal.profiles p
                WHERE p.tenant_id = b.tenant_id AND p.wa_booking_messages AND b.status = 'APPROVED' AND b.wa_reminder_sent_at IS NULL AND b.guest_phone <> ''
                  AND b.starts_at > now() + interval '1 hour' AND b.starts_at <= now() + interval '24 hours' AND b.updated_at < now() - interval '2 hours'
                RETURNING b.id, b.tenant_id, b.guest_name, b.guest_phone, b.starts_at, b.code
                """).query().listOfRows()) {
            UUID t = (UUID) b.get("tenant_id");
            Office o = office(t);
            String text = "تذكير: موعدك مع " + o.name() + " " + when(o.tz(), ts(b.get("starts_at"))) + "." + (blank(o.address()) ? "" : "\n📍 " + o.address())
                    + (blank(o.mapUrl()) ? "" : "\n" + o.mapUrl()) + "\nللإلغاء: " + (o.site() == null ? "رقم الحجز " + b.get("code") : o.site() + "/booking?code=" + b.get("code"));
            enqueue(t, "BOOKING_REMINDER", b.get("id") + ":" + epoch(b), (String) b.get("guest_phone"), text);
        }
    }

    // ---- cases -----------------------------------------------------------------------------------------------------------------------

    /** The day before a hearing or meeting: every client of the case who has a phone (scheduler). */
    void hearingReminders() {
        for (var s : jdbc.sql("""
                UPDATE legal.case_steps st SET wa_reminder_sent_at = now() FROM legal.cases k, legal.profiles p
                WHERE k.id = st.case_id AND p.tenant_id = st.tenant_id AND p.wa_hearing_reminders AND st.kind IN ('HEARING','MEETING') AND NOT st.done AND st.wa_reminder_sent_at IS NULL
                  AND st.starts_at > now() + interval '2 hours' AND st.starts_at <= now() + interval '26 hours'
                RETURNING st.id, st.tenant_id, st.case_id, st.kind, st.location, st.starts_at, k.title, k.court
                """).query().listOfRows()) {
            UUID t = (UUID) s.get("tenant_id");
            Office o = office(t);
            String place = blank(s.get("location")) ? (blank(s.get("court")) ? "" : " — " + s.get("court")) : " — " + s.get("location");
            for (var c : clients((UUID) s.get("case_id"))) {
                String text = "مرحبًا " + c.get("name") + "،\nتذكير من مكتب " + o.name() + ": " + LegalReminders.kindAr((String) s.get("kind")) + " قضيتك (" + s.get("title") + ") "
                        + when(o.tz(), ts(s.get("starts_at"))) + place + "." + (blank(o.phone()) ? "" : "\nللاستفسار: " + o.phone());
                enqueue(t, "HEARING_REMINDER", s.get("id") + ":" + c.get("id"), (String) c.get("phone"), text);
            }
        }
    }

    /** Cases WON and closed after the switch was turned on: congratulations + the office's Google review link, once per case (scheduler). */
    void reviewRequests() {
        for (var k : jdbc.sql("""
                UPDATE legal.cases k SET review_requested_at = now() FROM legal.profiles p
                WHERE p.tenant_id = k.tenant_id AND p.wa_review_requests AND p.google_review_url <> '' AND k.status = 'CLOSED' AND k.outcome = 'WON' AND k.review_requested_at IS NULL
                  AND k.closed_on >= CAST(p.review_requests_since AS date) AND k.updated_at < now() - interval '10 minutes'
                RETURNING k.id, k.tenant_id
                """).query().listOfRows())
            requestReview((UUID) k.get("tenant_id"), (UUID) k.get("id"));
    }

    /** Asks every client of a WON case for a Google review (owner decision: only successful cases). Returns how many messages were queued. */
    public int requestReview(UUID tenantId, UUID caseId) {
        Office o = office(tenantId);
        if (blank(o.reviewUrl())) throw BusinessException.conflict("NO_REVIEW_LINK", "Add your Google review link on the website screen first");
        var k = jdbc.sql("SELECT title, outcome FROM legal.cases WHERE id = :k AND tenant_id = :t").param("k", caseId).param("t", tenantId).query().singleRow();
        if (!"WON".equals(k.get("outcome"))) throw BusinessException.conflict("CASE_NOT_WON", "A review is asked only for a won case");
        int n = 0;
        for (var c : clients(caseId)) {
            String text = "مبروك " + c.get("name") + " 🎉 صدر الحكم لصالحك في قضية «" + k.get("title") + "».\n"
                    + "شكرًا لثقتك في " + o.name() + ".\nيسعدنا تقييم تجربتك معنا على جوجل:\n" + o.reviewUrl();
            if (enqueue(tenantId, "REVIEW_REQUEST", caseId + ":" + c.get("id"), (String) c.get("phone"), text)) n++;
        }
        return n;
    }

    /** The lawyer's own words about a change in a case, sent on his number to each client of it (only when he chooses «save and send»). Returns how many messages were queued. */
    public int caseUpdate(UUID tenantId, UUID caseId, String message) {
        if (message == null || message.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write the message").field("message");
        Office o = office(tenantId);
        String title = jdbc.sql("SELECT title FROM legal.cases WHERE id = :k AND tenant_id = :t").param("k", caseId).param("t", tenantId).query(String.class).optional()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Case not found"));
        int n = 0;
        for (var c : clients(caseId)) {
            String text = "مرحبًا " + c.get("name") + "،\nتحديث في قضية «" + title + "»:\n" + message.trim() + "\n— " + o.name();
            if (enqueue(tenantId, "CASE_UPDATE", caseId + ":" + c.get("id") + ":" + System.currentTimeMillis(), (String) c.get("phone"), text)) n++;
        }
        return n;
    }

    /** The client's sign-in details for the portal and the app, the moment the lawyer turns access on: sent from the platform's WhatsApp number, like every code and password in the app (never from the office's own number). */
    public boolean portalAccess(UUID tenantId, UUID clientId, String phone, String text) {
        if (phone == null || phone.replaceAll("\\D", "").length() < 8 || text == null || text.isBlank()) return false;
        if (!platform.send(phone, text)) return false;   // not sent: the lawyer sees the text and sends it himself
        jdbc.sql("INSERT INTO legal.wa_messages (tenant_id, kind, ref_key, phone, body, status, sent_at) VALUES (:t, 'PORTAL_ACCESS', :r, :p, :b, 'SENT', now()) ON CONFLICT (tenant_id, kind, ref_key) DO NOTHING")
                .param("t", tenantId).param("r", clientId + ":" + System.currentTimeMillis()).param("p", phone).param("b", "(sign-in details sent)").update();   // the sign-in details are not kept in the log
        return true;   // delivered at once
    }

    /** A friendly reminder of what is still due on a case (the lawyer's button; once a day per case and client). */
    public int remindDue(UUID tenantId, UUID caseId, long dueMinor, String caseTitle) {
        if (dueMinor <= 0) throw BusinessException.conflict("NOTHING_DUE", "Nothing is due on this case");
        Office o = office(tenantId);
        int n = 0;
        for (var c : clients(caseId)) {
            String text = "مرحبًا " + c.get("name") + "،\nتذكير ودي من مكتب " + o.name() + ": المتبقي من أتعاب قضية «" + caseTitle + "» هو " + money(dueMinor) + "."
                    + (blank(o.phone()) ? "" : "\nللاستفسار: " + o.phone());
            if (enqueue(tenantId, "DUE_REMINDER", caseId + ":" + c.get("id") + ":" + LocalDate.now(o.tz()), (String) c.get("phone"), text)) n++;
        }
        return n;
    }

    /** True when the office's own WhatsApp is linked (the screens explain why nothing would go out otherwise). */
    public boolean linked(UUID tenantId) { return evolution.connected(tenantId); }

    /** Sends right now from the office's own number (free), for one-time codes that cannot wait for the queue. */
    public boolean sendNow(UUID tenantId, String phone, String text) { return evolution.sendFreeMid(tenantId, phone, text) != null; }

    /** The latest messages and their state, for the settings screen. */
    public List<Map<String, Object>> recent(UUID tenantId) {
        return com.platform.shared.Rows.camel(jdbc.sql("SELECT kind, phone, status, created_at, sent_at FROM legal.wa_messages WHERE tenant_id = :t ORDER BY created_at DESC LIMIT 30")
                .param("t", tenantId).query().listOfRows());
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------------------------

    private List<Map<String, Object>> clients(UUID caseId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (var c : jdbc.sql("SELECT c.id, c.name, c.phone FROM legal.case_clients cc JOIN legal.clients c ON c.id = cc.client_id WHERE cc.case_id = :k AND c.phone <> ''")
                .param("k", caseId).query().listOfRows()) out.add(c);
        return out;
    }

    private Map<String, Object> booking(UUID id) {
        return jdbc.sql("SELECT id, code, guest_name, guest_phone, starts_at, source FROM legal.bookings WHERE id = :i").param("i", id).query().singleRow();
    }

    private static String track(Office o, Map<String, Object> b) { return o.site() == null ? "" : "\nمتابعة الحجز: " + o.site() + "/booking?code=" + b.get("code"); }

    private static long epoch(Map<String, Object> b) { return ts(b.get("starts_at")).getEpochSecond(); }

    static String when(ZoneId tz, Instant at) {
        ZonedDateTime z = at.atZone(tz);
        LocalDate today = LocalDate.now(tz);
        String day = z.toLocalDate().equals(today) ? "اليوم" : z.toLocalDate().equals(today.plusDays(1)) ? "غدًا" : DAY.format(z);
        return day + " الساعة " + TIME.format(z).replace("AM", "ص").replace("PM", "م");
    }

    private static String money(long minor) { return String.format(java.util.Locale.US, "%,d", minor / 100) + " ج.م"; }

    private static Instant ts(Object o) { return o instanceof java.sql.Timestamp t ? t.toInstant() : (Instant) o; }

    private static boolean blank(Object o) { return o == null || o.toString().isBlank(); }
}
