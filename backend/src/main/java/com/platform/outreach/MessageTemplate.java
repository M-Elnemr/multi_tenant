package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The ad text. Two kinds of braces: {@code {name}} is a placeholder filled per business ({name} {city} {governorate} {type} {category}), and
 * {@code {hello|hi|hey}} is a wording group: each recipient gets one option, rotating, so no two neighbours read the same message. The opt-out line is added
 * to every message automatically.
 */
public final class MessageTemplate {
    private MessageTemplate() {}

    public static final Set<String> PLACEHOLDERS = Set.of("name", "city", "governorate", "type", "category");
    public static final String OPT_OUT = "لإيقاف الرسائل اكتب: إيقاف";
    public static final int MAX_TEMPLATE = 900;
    private static final Pattern GROUP = Pattern.compile("\\{([^{}]+)}");

    /** Throws a 400 when the text cannot be sent as an ad; otherwise returns normally. */
    public static void validate(String template) {
        if (template == null || template.isBlank()) throw BusinessException.badRequest("TEMPLATE_EMPTY", "Write the message first");
        if (template.length() > MAX_TEMPLATE) throw BusinessException.badRequest("TEMPLATE_TOO_LONG", "The message is longer than " + MAX_TEMPLATE + " characters");
        Matcher m = GROUP.matcher(template);
        while (m.find()) {
            String g = m.group(1);
            if (g.contains("|")) {
                long options = java.util.Arrays.stream(g.split("\\|", -1)).filter(s -> !s.isBlank()).count();
                if (options < 2 || options > 5) throw BusinessException.badRequest("BAD_WORDING_GROUP", "A wording group needs 2 to 5 options: {hello|hi}");
            } else if (!PLACEHOLDERS.contains(g.trim())) {
                throw BusinessException.badRequest("UNKNOWN_PLACEHOLDER", "Unknown {" + g + "}. Use {name} {city} {governorate} {type} {category}");
            }
        }
    }

    /**
     * One recipient's text. {@code seq} (the recipient's position) picks the option of every wording group, so the choice is deterministic and rotates.
     * A placeholder with no value for this business gets a neutral fallback instead of a hole.
     */
    public static String render(String template, Map<String, String> values, int seq) {
        Matcher m = GROUP.matcher(template);
        StringBuilder out = new StringBuilder();
        int groupNo = 0;
        while (m.find()) {
            String g = m.group(1);
            String rep;
            if (g.contains("|")) {
                List<String> opts = new ArrayList<>();
                for (String s : g.split("\\|", -1)) if (!s.isBlank()) opts.add(s.trim());
                rep = opts.get(Math.floorMod(seq + groupNo, opts.size()));
                groupNo++;
            } else {
                String v = values.get(g.trim());
                rep = v == null || v.isBlank() ? fallback(g.trim()) : v.trim();
            }
            m.appendReplacement(out, Matcher.quoteReplacement(rep));
        }
        m.appendTail(out);
        String text = out.toString().replaceAll("[ \\t]{2,}", " ").replaceAll(" +([،,.!؟?])", "$1").trim();
        return withOptOut(text);
    }

    public static String withOptOut(String text) {
        return text.contains("إيقاف") || text.contains("ايقاف") ? text : text + "\n\n" + OPT_OUT;
    }

    private static String fallback(String key) {
        return switch (key) { case "name" -> "حضرتك"; case "type" -> "نشاطك"; default -> ""; };
    }

    /** Placeholders the template uses (to tell the admin which fields recipients may lack). */
    public static Set<String> used(String template) {
        Set<String> s = new LinkedHashSet<>();
        Matcher m = GROUP.matcher(template == null ? "" : template);
        while (m.find()) if (PLACEHOLDERS.contains(m.group(1).trim())) s.add(m.group(1).trim());
        return s;
    }
}
