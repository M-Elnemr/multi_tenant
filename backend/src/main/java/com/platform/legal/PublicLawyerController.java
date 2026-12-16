package com.platform.legal;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/** The lawyer's public website: profile, services, free times, guest booking (name + phone) and tracking by code. */
@RestController
@RequestMapping("/api/v1/lawyer/public")
public class PublicLawyerController {
    private final LegalProfileService profiles;
    private final LegalBookingService bookings;
    private final com.platform.core.auth.LoginThrottle throttle;
    private final LegalBot bot;
    private final org.springframework.jdbc.core.simple.JdbcClient jdbc;
    private static final java.util.regex.Pattern SID = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{16,64}");

    public PublicLawyerController(LegalProfileService profiles, LegalBookingService bookings, com.platform.core.auth.LoginThrottle throttle, LegalBot bot, org.springframework.jdbc.core.simple.JdbcClient jdbc) {
        this.bot = bot;
        this.jdbc = jdbc;
        this.profiles = profiles;
        this.bookings = bookings;
        this.throttle = throttle;
    }

    @GetMapping("/profile")
    public Map<String, Object> profile() { return profiles.publicProfile(LegalContext.tenantId()); }

    @GetMapping("/availability")
    public List<Map<String, Object>> availability(@RequestParam(required = false) UUID serviceId, @RequestParam(required = false) LocalDate from, @RequestParam(defaultValue = "21") int days) {
        return bookings.availability(LegalContext.tenantId(), serviceId, from, days);
    }

    @GetMapping("/slots")
    public List<java.time.Instant> slots(@RequestParam(required = false) UUID serviceId, @RequestParam LocalDate date) { return bookings.slots(LegalContext.tenantId(), serviceId, date, true); }

    @PostMapping("/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> book(@RequestBody LegalBookingService.BookingReq r, jakarta.servlet.http.HttpServletRequest req) {
        throttle.check("legal-book|" + com.platform.shared.ClientInfo.ip(req), 10, java.time.Duration.ofMinutes(30));
        return bookings.request(LegalContext.openTenantId(), r);
    }

    public record OtpReq(String phone) {}

    /** A code on WhatsApp, from the platform's number to the booker's phone, to prove the person booking owns the phone (when the office asks for it). */
    @PostMapping("/bookings/request-otp")
    public Map<String, Object> requestOtp(@RequestBody OtpReq r, jakarta.servlet.http.HttpServletRequest req) {
        throttle.check("legal-otp|" + com.platform.shared.ClientInfo.ip(req), 6, java.time.Duration.ofMinutes(30));
        bookings.requestOtp(LegalContext.openTenantId(), r.phone(), com.platform.shared.ClientInfo.ip(req));
        return Map.of("sent", true);
    }

    public record TrackReq(String code, String phone) {}

    @PostMapping("/bookings/track")
    public Map<String, Object> track(@RequestBody TrackReq r, jakarta.servlet.http.HttpServletRequest req) {
        throttle.check("legal-track|" + com.platform.shared.ClientInfo.ip(req), 30, java.time.Duration.ofMinutes(10));
        return bookings.track(LegalContext.tenantId(), r.code(), r.phone());
    }

    @PostMapping("/bookings/cancel")
    public Map<String, Object> cancel(@RequestBody TrackReq r, jakarta.servlet.http.HttpServletRequest req) {
        throttle.check("legal-track|" + com.platform.shared.ClientInfo.ip(req), 30, java.time.Duration.ofMinutes(10));
        return bookings.cancelByGuest(LegalContext.tenantId(), r.code(), r.phone());
    }

    // ---- the website chat ----------------------------------------------------------------------------------------------------------

    /** Whether the site shows the chat button (the office can turn it off). */
    @GetMapping("/chat/config")
    public Map<String, Object> chatConfig() {
        UUID t = LegalContext.tenantId();
        boolean on = !Boolean.FALSE.equals(jdbc.sql("SELECT web_chat FROM legal.profiles WHERE tenant_id = :t").param("t", t).query(Boolean.class).optional().orElse(true));
        return Map.of("enabled", on);
    }

    /** What this visitor and the office said so far (the lawyer's own answers show up here). {@code after} = only newer messages. */
    @GetMapping("/chat/history")
    public List<Map<String, Object>> chatHistory(@RequestParam String sid, @RequestParam(required = false) Long after) {
        if (!SID.matcher(sid).matches()) return List.of();
        return com.platform.shared.Rows.camel(jdbc.sql("""
                SELECT m.id, m.role, m.content, m.created_at, m.by_owner FROM chat.messages m JOIN chat.conversations c ON c.id = m.conversation_id
                WHERE c.tenant_id = :t AND c.channel = 'WEB' AND c.external_id = :s AND (CAST(:a AS bigint) IS NULL OR m.id > CAST(:a AS bigint)) ORDER BY m.id LIMIT 200
                """).param("t", LegalContext.tenantId()).param("s", sid).param("a", after).query().listOfRows());
    }

    public record ChatReq(String sid, String message, String name) {}

    /** One message from a visitor: the office's assistant answers (greeting + menu on an empty first message); with the assistant off or a person on the chat, the office is told and no answer comes back. */
    @PostMapping("/chat")
    public Map<String, Object> chat(@RequestBody ChatReq r, jakarta.servlet.http.HttpServletRequest req) {
        UUID t = LegalContext.openTenantId();
        if (r.sid() == null || !SID.matcher(r.sid()).matches()) throw com.platform.shared.BusinessException.badRequest("VALIDATION_ERROR", "Invalid chat");
        if (Boolean.FALSE.equals(jdbc.sql("SELECT web_chat FROM legal.profiles WHERE tenant_id = :t").param("t", t).query(Boolean.class).optional().orElse(true)))
            throw new com.platform.shared.BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "CHAT_DISABLED", "The chat is not available right now");
        throttle.check("legal-chat-ip|" + com.platform.shared.ClientInfo.ip(req), 120, java.time.Duration.ofMinutes(10));
        throttle.check("legal-chat|" + r.sid(), 60, java.time.Duration.ofMinutes(10));
        String text = r.message() == null ? "" : r.message().trim();
        if (text.length() > 1000) text = text.substring(0, 1000);
        var reply = bot.handle(t, "WEB", r.sid(), r.name(), text);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("waiting", reply.isEmpty());
        out.put("reply", reply.map(LegalBot.Reply::text).orElse(null));
        out.put("buttons", reply.map(x -> x.buttons().stream().map(b -> b.value()).toList()).orElse(List.of()));
        return out;
    }
}
