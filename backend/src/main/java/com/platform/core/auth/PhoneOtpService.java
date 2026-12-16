package com.platform.core.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.chat.PlatformWhatsApp;
import com.platform.shared.BusinessException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * One-time codes sent on WhatsApp (free) from the platform's own number, so a phone number can only be registered or reset by the person who has it.
 * A code is six digits (four for business sign-up), lasts ten minutes, works once, and is locked after five wrong tries (three for four digits). Three codes an hour per number, and a limit per address.
 */
@Service
public class PhoneOtpService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ObjectMapper JSON = new ObjectMapper();
    static final int MINUTES = 10, MAX_TRIES = 5, PER_HOUR = 3;

    /** Business sign-up codes are four digits (easy to type), so they are guarded harder: 3 tries a code, a 45 s wait between codes, and a lock after 10 wrong tries in a day. */
    public static final String ONBOARD = "ONBOARD";
    record Policy(int digits, int maxTries, int cooldownSeconds, int dailyAttempts) {}
    static Policy policy(String purpose) { return ONBOARD.equals(purpose) ? new Policy(4, 3, 45, 10) : new Policy(6, MAX_TRIES, 0, 0); }

    private final JdbcClient jdbc;
    private final PlatformWhatsApp whatsapp;
    private final LoginThrottle throttle;

    public PhoneOtpService(JdbcClient jdbc, PlatformWhatsApp whatsapp, LoginThrottle throttle) {
        this.jdbc = jdbc;
        this.whatsapp = whatsapp;
        this.throttle = throttle;
    }

    private static String hash(String phone, String code) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((phone + ":" + code).getBytes(StandardCharsets.UTF_8))); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    public boolean available() { return whatsapp.connected(); }

    /** Sends a new code for {@code phone} (E.164, already normalized). {@code payload} is kept with the code and handed back when it is verified. */
    public void request(String phone, String purpose, Map<String, Object> payload, String ip) { request(phone, purpose, payload, ip, OtpMessage.Brand.PLATFORM); }

    /** Same, with the brand shown in the message (the lawyers' site sends it as «المستشار»). */
    public void request(String phone, String purpose, Map<String, Object> payload, String ip, OtpMessage.Brand brand) {
        if (!whatsapp.connected()) throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "OTP_NOT_AVAILABLE", "Phone verification is not available right now");
        requestWith(phone, purpose, payload, ip, brand, whatsapp::send);
    }

    /** Same code flow, but the message leaves through {@code send} (phone, text), for example a lawyer's OWN linked WhatsApp instead of the platform number. */
    public void requestWith(String phone, String purpose, Map<String, Object> payload, String ip, OtpMessage.Brand brand, java.util.function.BiPredicate<String, String> send) {
        throttle.check("otp-ip|" + ip, 10, Duration.ofMinutes(10));
        Policy pol = policy(purpose);
        if (jdbc.sql("SELECT count(*) FROM core.phone_otps WHERE phone = :p AND created_at > now() - interval '1 hour'").param("p", phone).query(Long.class).single() >= PER_HOUR)
            throw new BusinessException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Too many codes were requested for this number, try again later");
        if (pol.cooldownSeconds() > 0 && jdbc.sql("SELECT count(*) FROM core.phone_otps WHERE phone = :p AND purpose = :pu AND created_at > now() - make_interval(secs => :s)").param("p", phone).param("pu", purpose).param("s", pol.cooldownSeconds()).query(Long.class).single() > 0)
            throw new BusinessException(HttpStatus.TOO_MANY_REQUESTS, "RESEND_TOO_SOON", "Wait a moment before asking for another code");
        if (lockedToday(phone, purpose, pol)) throw new BusinessException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Too many wrong codes for this number, try again tomorrow");
        int digits = pol.digits();
        String code = String.format("%0" + digits + "d", RANDOM.nextInt((int) Math.pow(10, digits)));
        String json;
        try { json = payload == null ? null : JSON.writeValueAsString(payload); } catch (Exception e) { throw new IllegalStateException(e); }
        UUID id = jdbc.sql("INSERT INTO core.phone_otps (phone, purpose, code_hash, payload, expires_at) VALUES (:p, :pu, :h, CAST(:pl AS jsonb), now() + make_interval(mins => :m)) RETURNING id")
                .param("p", phone).param("pu", purpose).param("h", hash(phone, code)).param("pl", json).param("m", MINUTES).query(UUID.class).single();
        String text = OtpMessage.full(code, MINUTES, brand == null ? OtpMessage.Brand.PLATFORM : brand);
        if (!send.test(phone, text)) {
            jdbc.sql("DELETE FROM core.phone_otps WHERE id = :i").param("i", id).update();
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "OTP_NOT_AVAILABLE", "The code could not be sent on WhatsApp, try again in a moment");
        }
    }

    private boolean lockedToday(String phone, String purpose, Policy pol) {
        return pol.dailyAttempts() > 0 && jdbc.sql("SELECT coalesce(sum(attempts), 0) FROM core.phone_otps WHERE phone = :p AND purpose = :pu AND created_at > now() - interval '1 day'")
                .param("p", phone).param("pu", purpose).query(Long.class).single() >= pol.dailyAttempts();
    }

    /** A checked code: its row id (so a failed registration can give it back) and the payload stored with it. */
    public record Checked(UUID id, Map<String, Object> payload) {}

    /** Checks the latest unused code of this purpose. Returns the payload stored with it. Wrong, expired, used or locked codes are all "invalid code". */
    @org.springframework.transaction.annotation.Transactional(noRollbackFor = BusinessException.class)
    public Map<String, Object> verify(String phone, String purpose, String code) { return check(phone, purpose, code).payload(); }

    /** Like {@link #verify} but in its own transaction: a wrong try is stored even when the caller's transaction rolls back because the request then fails, so a code cannot be guessed by repeating the request. */
    @org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW, noRollbackFor = BusinessException.class)
    public Map<String, Object> verifyCounted(String phone, String purpose, String code) { return check(phone, purpose, code).payload(); }

    /** Like {@link #verify} but also returns the code's id, for flows that may have to {@link #release} it when the next step fails. */
    @org.springframework.transaction.annotation.Transactional(noRollbackFor = BusinessException.class)
    public Checked check(String phone, String purpose, String code) {
        Policy pol = policy(purpose);
        if (lockedToday(phone, purpose, pol)) throw new BusinessException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Too many wrong codes for this number, try again tomorrow");
        var row = jdbc.sql("SELECT id, code_hash, attempts, payload::text AS payload FROM core.phone_otps WHERE phone = :p AND purpose = :pu AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE")
                .param("p", phone).param("pu", purpose).query().listOfRows().stream().findFirst().orElse(null);
        if (row == null) throw BusinessException.badRequest("INVALID_CODE", "The code is wrong or expired");
        UUID id = (UUID) row.get("id");
        if (((Number) row.get("attempts")).intValue() >= pol.maxTries()) throw BusinessException.badRequest("INVALID_CODE", "The code is wrong or expired");
        String given = code == null ? "" : com.platform.shared.PhoneNormalizer.latinDigits(code).replaceAll("\\D", "");
        if (!MessageDigest.isEqual(row.get("code_hash").toString().getBytes(StandardCharsets.UTF_8), hash(phone, given).getBytes(StandardCharsets.UTF_8))) {
            jdbc.sql("UPDATE core.phone_otps SET attempts = attempts + 1 WHERE id = :i").param("i", id).update();
            throw BusinessException.badRequest("INVALID_CODE", "The code is wrong or expired");
        }
        jdbc.sql("UPDATE core.phone_otps SET used_at = now() WHERE id = :i").param("i", id).update();
        Map<String, Object> payload;
        try { payload = row.get("payload") == null ? Map.of() : JSON.readValue(row.get("payload").toString(), new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {}); } catch (Exception e) { payload = Map.of(); }
        return new Checked(id, payload);
    }

    /** Gives a code back (the registration it was for failed, for example the address was taken): it works once more until it expires. */
    public void release(UUID id) { jdbc.sql("UPDATE core.phone_otps SET used_at = NULL WHERE id = :i AND expires_at > now()").param("i", id).update(); }

    @org.springframework.scheduling.annotation.Scheduled(cron = "0 20 3 * * *")
    public void purge() { jdbc.sql("DELETE FROM core.phone_otps WHERE created_at < now() - interval '2 days'").update(); }
}
