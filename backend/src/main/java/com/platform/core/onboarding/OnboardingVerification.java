package com.platform.core.onboarding;

import com.platform.core.auth.OtpMessage;
import com.platform.core.auth.PhoneOtpService;
import com.platform.notifications.NotificationService;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Proves that a new business owns the WhatsApp number it signs up with: a four-digit code sent from the platform's own WhatsApp number (linked by the admin).
 * Never a reason to lose a customer: when the platform number is not connected or a send fails, sign-up simply goes on without the code (the owner stays «not verified»)
 * and every platform operator is told, at most once every six hours.
 */
@Service
public class OnboardingVerification {
    private static final Logger log = LoggerFactory.getLogger(OnboardingVerification.class);
    public static final int LENGTH = 4, RESEND_SECONDS = 45;

    public record SendResult(String verification, int length, int resendAfter) {}

    private final PhoneOtpService otp;
    private final com.platform.core.auth.LoginThrottle throttle;
    private final JdbcClient jdbc;
    private final NotificationService notifications;

    public OnboardingVerification(PhoneOtpService otp, com.platform.core.auth.LoginThrottle throttle, JdbcClient jdbc, NotificationService notifications) {
        this.otp = otp; this.throttle = throttle; this.jdbc = jdbc; this.notifications = notifications;
    }

    /** True while the platform WhatsApp number is linked: sign-up then asks for the code. Checked live, so reconnecting the number turns it on at once. */
    public boolean enabled() { return otp.available(); }

    /** Sends the code. {@code UNAVAILABLE} means "skip the code step" (the platform number is down), {@code SENT} means the owner now has a code. */
    public SendResult send(String rawPhone, String ip) { return send(rawPhone, ip, false); }

    /** {@code lawyers}: the request came from the lawyers' site, so the message is signed «المستشار». */
    public SendResult send(String rawPhone, String ip, boolean lawyers) {
        String phone = PhoneNormalizer.normalize(rawPhone);
        throttle.check("onboard-otp-ip|" + ip, 8, Duration.ofHours(1));
        // a number that already has an account gets no code: the owner signs in, or adds another business with the account's password (which proves it is theirs)
        if (phoneExists(phone)) return new SendResult("EXISTS", LENGTH, 0);
        if (!otp.available()) { platformDown("not connected"); return new SendResult("UNAVAILABLE", LENGTH, 0); }
        try {
            otp.request(phone, PhoneOtpService.ONBOARD, null, ip, lawyers ? OtpMessage.Brand.LAWYERS : OtpMessage.Brand.PLATFORM);
        } catch (BusinessException e) {
            if ("OTP_NOT_AVAILABLE".equals(e.getCode())) { platformDown("the code could not be sent"); return new SendResult("UNAVAILABLE", LENGTH, 0); }
            throw e;
        }
        return new SendResult("SENT", LENGTH, RESEND_SECONDS);
    }

    /** True when an account with this (normalized) number exists. */
    public boolean phoneExists(String phone) {
        return jdbc.sql("SELECT count(*) FROM core.users WHERE phone = :p").param("p", phone).query(Long.class).single() > 0;
    }

    /** Checks the code the owner typed. Returns the code's id (give it back with {@link #release} if the registration then fails). */
    public UUID verify(String rawPhone, String code) {
        if (code == null || code.isBlank()) throw BusinessException.badRequest("CODE_REQUIRED", "Enter the code we sent on WhatsApp");
        return otp.check(PhoneNormalizer.normalize(rawPhone), PhoneOtpService.ONBOARD, code).id();
    }

    public void release(UUID id) { otp.release(id); }

    /** Tells the platform operators (in-app + phone push), once per six hours, that new businesses are signing up without a code. */
    void platformDown(String why) {
        try {
            if (jdbc.sql("SELECT count(*) FROM notifications.notifications WHERE notification_type = 'PLATFORM_WHATSAPP_DOWN' AND created_at > now() - interval '6 hours'").query(Long.class).single() > 0) return;
            String title = "واتساب المنصة غير متصل", body = "التسجيل شغال من غير كود التحقق. اربط رقم المنصة من صفحة واتساب في لوحة الإدارة.";
            List<UUID> admins = jdbc.sql("""
                    SELECT DISTINCT pr.user_id FROM core.user_platform_roles pr JOIN core.role_permissions rp ON rp.role_id = pr.role_id
                    JOIN core.permissions p ON p.id = rp.permission_id JOIN core.users u ON u.id = pr.user_id
                    WHERE p.code = 'platform.tenant.manage' AND u.status = 'ACTIVE'
                    """).query(UUID.class).list();
            String payload = "{\"type\":\"PLATFORM_WHATSAPP_DOWN\",\"why\":\"" + why + "\"}";
            for (UUID u : admins) { notifications.notify(u, null, "PLATFORM_WHATSAPP_DOWN", title, body, payload, false); notifications.push(u, null, title, body, payload); }
            if (!admins.isEmpty()) notifications.dispatchSoon();
        } catch (RuntimeException e) { log.warn("could not tell the operators that the platform WhatsApp is down: {}", e.toString()); }
    }
}
