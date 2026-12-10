package com.platform.core.user;

import com.platform.chat.PlatformWhatsApp;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Sends a new member's one-time activation code from the platform's WhatsApp number (every code in the app comes from there, never from the business's own number); when it is not linked the owner still gets the code to pass on. */
@Component
public class StaffInvites {
    private final PlatformWhatsApp platform;
    private final JdbcClient jdbc;

    public StaffInvites(@Lazy PlatformWhatsApp platform, JdbcClient jdbc) { this.platform = platform; this.jdbc = jdbc; }

    public boolean sendOnWhatsApp(UUID tenantId, UUID userId, String pin) {
        var u = jdbc.sql("SELECT first_name, phone FROM core.users WHERE id = :u").param("u", userId).query().listOfRows().stream().findFirst();
        return u.isPresent() && sendOnWhatsApp(tenantId, (String) u.get().get("phone"), (String) u.get().get("first_name"), pin);
    }

    /** True when the message went out. Never throws, never sends without a code. */
    public boolean sendOnWhatsApp(UUID tenantId, String phone, String firstName, String pin) {
        if (pin == null || pin.isBlank() || phone == null || phone.isBlank()) return false;
        try {
            if (!platform.connected()) return false;
            String name = jdbc.sql("SELECT name FROM core.tenants WHERE id = :t").param("t", tenantId).query(String.class).optional().orElse("");
            String host = jdbc.sql("SELECT host FROM core.tenant_domains WHERE tenant_id = :t AND is_verified ORDER BY is_primary DESC, (kind = 'CUSTOM') DESC, created_at LIMIT 1").param("t", tenantId).query(String.class).optional().orElse(null);
            String text = "أهلًا " + (firstName == null ? "" : firstName) + " 👋\nتمت إضافتك إلى فريق " + name + ".\nكود التفعيل: " + pin + "\n"
                    + (host == null ? "ادخل لوحة التحكم من رابط المكتب" : "ادخل من هنا: https://" + host + "/dashboard/login") + "\nاكتب رقم موبايلك والكود، ثم اختر كلمة مرورك. الكود يعمل مرة واحدة.";
            return platform.send(phone, text);
        } catch (RuntimeException e) {
            return false;
        }
    }
}
