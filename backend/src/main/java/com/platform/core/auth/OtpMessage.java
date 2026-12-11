package com.platform.core.auth;

/**
 * The WhatsApp text of a verification code. Sent from the platform's free linked number (plain text only: no buttons, no templates), so the formatting is WhatsApp's own: *bold* and
 * monospace. One message only: the code sits alone on its own monospace line, so a long-press on it copies just the digits.
 */
public final class OtpMessage {
    private OtpMessage() {}

    public enum Brand {
        PLATFORM("المنصة", "Elmanassa"), LAWYERS("المستشار", "Elmustashar");
        final String ar, en;
        Brand(String ar, String en) { this.ar = ar; this.en = en; }
    }

    /** The message, Arabic first then English. */
    public static String full(String code, int minutes, Brand brand) {
        return "🔐 *رمز التحقق | Verification code*\n"
                + "━━━━━━━━━━━━━━\n"
                + "```" + code + "```\n"
                + "━━━━━━━━━━━━━━\n"
                + "⏱ صالح لمدة " + minutes + " دقائق\n"
                + "🚫 لا تشاركه مع أحد، فريقنا لن يطلبه منك أبدًا.\n\n"
                + "⏱ Valid for " + minutes + " minutes\n"
                + "🚫 Never share it with anyone, our team will never ask for it.\n\n"
                + "— *" + brand.ar + " | " + brand.en + "*";
    }
}
