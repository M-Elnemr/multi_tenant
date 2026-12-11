package com.platform.resume;

import com.platform.shared.BusinessException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Input checks for the resume API. Every failure names its field with a short code the web app turns into a sentence in the user's language. */
final class RV {
    private RV() {}

    static final Pattern EMAIL = Pattern.compile("^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,190}\\.[A-Za-z]{2,24}$");
    static final Pattern USERNAME = Pattern.compile("^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$");
    static final Set<String> RESERVED = Set.of("dashboard", "login", "register", "signup", "forgot", "reset", "verify", "api", "admin", "app", "en", "ar", "p", "www", "static", "assets",
            "images", "media", "help", "support", "about", "terms", "privacy", "settings", "account", "templates", "pricing", "employee", "resume", "cv", "new", "edit", "me", "null", "undefined",
            "welcome", "logout", "elmanassa", "sitemap", "robots", "feed", "blog", "contact", "home", "index", "u", "user", "users", "profile", "profiles");

    static BusinessException bad(String field, String code) {
        return BusinessException.badRequest("VALIDATION_ERROR", field + ": " + code).fields(Map.of(field, code));
    }

    /** Removes control characters (newline and tab kept when multi-line text is allowed) and trims. */
    static String clean(String s, boolean multiline) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\r') continue;
            if (c == '\n' || c == '\t') { b.append(multiline ? c : ' '); continue; }
            if (c < 32 || c == 127 || c == ' ' || c == ' ' || c == '‮' || c == '‭') continue;   // bidi override characters can hide text
            b.append(c);
        }
        return b.toString().trim();
    }

    static String str(Object o, String field, int max, boolean required) { return text(o, field, max, required, false); }

    static String text(Object o, String field, int max, boolean required, boolean multiline) {
        if (o != null && !(o instanceof String)) throw bad(field, "invalid");
        String s = clean((String) o, multiline);
        if (s.isEmpty()) { if (required) throw bad(field, "required"); return ""; }
        if (s.length() > max) throw bad(field, "too_long");
        return s;
    }

    static String url(Object o, String field) {
        String s = str(o, field, 500, false);
        if (s.isEmpty()) return "";
        if (!s.matches("(?i)^https?://[^\\s<>\"']{3,490}$")) throw bad(field, "invalid_url");
        try {
            java.net.URI u = java.net.URI.create(s);
            if (u.getHost() == null || !u.getHost().contains(".")) throw bad(field, "invalid_url");
        } catch (IllegalArgumentException e) { throw bad(field, "invalid_url"); }
        return s;
    }

    static LocalDate date(Object o, String field) {
        if (o == null) return null;
        if (!(o instanceof String s) || s.isBlank()) return null;
        try {
            String t = s.trim();
            if (t.matches("\\d{4}-\\d{2}")) t = t + "-01";
            LocalDate d = LocalDate.parse(t);
            if (d.getYear() < 1940 || d.getYear() > LocalDate.now().getYear() + 10) throw bad(field, "invalid_date");
            return d;
        } catch (DateTimeParseException e) { throw bad(field, "invalid_date"); }
    }

    static boolean bool(Object o) { return o instanceof Boolean b ? b : o instanceof String s && s.equalsIgnoreCase("true"); }

    static Integer integer(Object o, String field, int min, int max, boolean required) {
        if (o == null || (o instanceof String s && s.isBlank())) { if (required) throw bad(field, "required"); return null; }
        int v;
        try { v = o instanceof Number n ? n.intValue() : Integer.parseInt(o.toString().trim()); } catch (NumberFormatException e) { throw bad(field, "invalid"); }
        if (v < min || v > max) throw bad(field, "invalid");
        return v;
    }

    /** A list of short lines; also accepts one text with line breaks. Empty lines are dropped. */
    static List<String> lines(Object o, String field, int maxItems, int maxLen) {
        List<String> out = new ArrayList<>();
        if (o == null) return out;
        List<?> raw = o instanceof List<?> l ? l : o instanceof String s ? List.of(s.split("\n")) : null;
        if (raw == null) throw bad(field, "invalid");
        for (Object it : raw) {
            if (!(it instanceof String s)) throw bad(field, "invalid");
            String c = clean(s, false);
            if (c.isEmpty()) continue;
            if (c.length() > maxLen) throw bad(field, "too_long");
            out.add(c);
        }
        if (out.size() > maxItems) throw bad(field, "too_many");
        return out;
    }

    static String lang(Object o, String field) {
        if (!(o instanceof String s) || !(s.equals("ar") || s.equals("en"))) throw bad(field, "invalid");
        return s;
    }

    static String email(Object o) {
        String s = str(o, "email", 200, true).toLowerCase(java.util.Locale.ROOT);
        if (!EMAIL.matcher(s).matches()) throw bad("email", "invalid_email");
        return s;
    }

    static String password(Object o, String field) {
        if (!(o instanceof String s) || s.isEmpty()) throw bad(field, "required");
        if (s.length() < 8) throw bad(field, "weak_password");
        if (s.length() > 128) throw bad(field, "too_long");
        boolean letter = s.chars().anyMatch(Character::isLetter), digit = s.chars().anyMatch(Character::isDigit);
        if (!letter || !digit) throw bad(field, "weak_password");
        return s;
    }

    static String username(Object o) {
        String s = str(o, "username", 40, true).toLowerCase(java.util.Locale.ROOT);
        if (!USERNAME.matcher(s).matches() || s.contains("--")) throw bad("username", "invalid_username");
        if (RESERVED.contains(s)) throw bad("username", "reserved");
        return s;
    }

    static String hexColor(Object o, String field) {
        if (o == null || (o instanceof String s && s.isBlank())) return null;
        if (!(o instanceof String s) || !s.matches("#[0-9a-fA-F]{6}")) throw bad(field, "invalid");
        return s.toLowerCase(java.util.Locale.ROOT);
    }
}
