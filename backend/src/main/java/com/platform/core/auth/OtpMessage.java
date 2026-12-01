package com.platform.core.auth;

/**
 * The WhatsApp texts of a verification code. Sent from the platform's free linked number (plain text only: no buttons, no templates), so the formatting is WhatsApp's own: *bold* and
 * monospace. Two messages: the full message, then the digits alone, so one long-press on the second selects exactly the code to copy.
 */
public final class OtpMessage {
    private OtpMessage() {}

    public enum Brand {
        PLATFORM("المنصة", "Elmanassa"), LAWYERS("المستشار", "Elmustashar");
        final String ar, en;
        Brand(String ar, String en) { this.ar = ar; this.en = en; }
    }

    /** The full message, Arabic first then English. */
    public static String full(String code, int minutes, Brand brand) {
        return "🔐 *رمز التحقق | Verification code*\n"
                + "━━━━━━━━━━━━━━\n"
                + "```" + code + "```\n"
                + "━━━━━━━━━━━━━━\n"
                + "⏱ صالح لمدة " + minutes + " دقائق\n"
                + "🚫 لا تشاركه مع أحد، فريقنا لن يطلبه منك أبدًا.\n"
                + "👇 الكود في الرسالة التالية، اضغط عليه مطولًا للنسخ.\n\n"
                + "⏱ Valid for " + minutes + " minutes\n"
                + "🚫 Never share it with anyone, our team will never ask for it.\n"
                + "👇 The code is in the next message: long-press it to copy.\n\n"
                + "— *" + brand.ar + " | " + brand.en + "*";
    }

    /** The digits alone. */
    public static String codeOnly(String code) { return code; }
}
