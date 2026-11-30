package com.platform.outreach;

import com.platform.legal.EgyptPlaces;
import com.platform.shared.PhoneNormalizer;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Safety checks on every automatic answer, in code (the model is never trusted to follow them):
 * a number that talks to lawyers never mentions clinics or shops (unless the admin ticked those types for it), every price or number in an answer must be
 * in the price table of the number's types, and only the registration links of its types may appear.
 */
public final class OutreachGuards {
    private OutreachGuards() {}

    /** Words that belong to one business type; seeing another type's word in an answer is a leak. */
    static final Map<String, List<String>> WORDS = Map.of(
            "LAWYER", List.of("محام", "محاما", "قضي", "قضا", "مستشار", "elmustashar"),
            "CLINIC", List.of("عياد", "طبيب", "اطباء", "دكتور", "مريض", "مرضي", "مرضى"),
            "STORE", List.of("متجر", "متاجر", "منتجات", "البائع الذكي", "مخزون"),
            "SERVICE", List.of("صالون", "سنتر", "ورش"));

    private static final Pattern URL = Pattern.compile("(?i)https?://[^\\s)\\]]+|\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:com|net|shop|org)(?:/[^\\s)\\]]*)?");
    private static final Pattern LONG_DIGITS = Pattern.compile("\\d{8,}");
    private static final Pattern NUMBER = Pattern.compile("\\d+(?:[.,]\\d+)?");
    private static final Pattern MONEY_AFTER = Pattern.compile("^\\s{0,2}(?:جنيه|جنية|ج\\.?م|egp|le\\b|%|بالمية|ريال|دولار)", Pattern.CASE_INSENSITIVE);

    /** The first word of a type that is NOT allowed here, or null. */
    public static String isolationProblem(String reply, List<String> channelTypes) {
        String n = EgyptPlaces.norm(reply).replace("ة", "ه");
        String low = reply.toLowerCase();
        for (var e : WORDS.entrySet()) {
            if (channelTypes.contains(e.getKey())) continue;
            for (String w : e.getValue()) {
                String nw = EgyptPlaces.norm(w).replace("ة", "ه");
                if (n.contains(nw) || low.contains(w)) return w;
            }
        }
        return null;
    }

    /** Numbers in a text as normalised strings (Arabic digits to Latin, «0.10» to «0.1»), links and phone numbers removed first. */
    public static Set<String> numbers(String text) {
        String t = PhoneNormalizer.latinDigits(text == null ? "" : text).replace('٫', '.');
        t = URL.matcher(t).replaceAll(" ");
        t = LONG_DIGITS.matcher(t).replaceAll(" ");
        Set<String> out = new LinkedHashSet<>();
        Matcher m = NUMBER.matcher(t);
        while (m.find()) out.add(norm(m.group()));
        return out;
    }

    static String norm(String num) {
        String s = num.replace(',', '.');
        if (s.contains(".")) s = s.replaceAll("0+$", "").replaceAll("\\.$", "");
        return s.replaceFirst("^0+(?=\\d)", "");
    }

    /** A number or price in the answer that is not in the price table, or null. Single digits (menu numbers, «1 or 2 steps») pass unless they sit next to a currency or %. */
    public static String priceProblem(String reply, Set<String> allowed) {
        String t = PhoneNormalizer.latinDigits(reply == null ? "" : reply).replace('٫', '.');
        t = URL.matcher(t).replaceAll(" ");
        t = LONG_DIGITS.matcher(t).replaceAll(" ");
        Matcher m = NUMBER.matcher(t);
        while (m.find()) {
            String v = norm(m.group());
            if (allowed.contains(v)) continue;
            boolean single = v.matches("[0-9]");
            boolean money = MONEY_AFTER.matcher(t.substring(m.end())).find();
            if (single && !money) continue;
            return m.group();
        }
        return null;
    }

    /** A link in the answer that is not one of the allowed registration links, or more than one link. */
    public static String linkProblem(String reply, Set<String> allowedLinks) {
        Matcher m = URL.matcher(reply);
        Set<String> seen = new HashSet<>();
        while (m.find()) {
            String l = m.group().replaceAll("[.,؟!]+$", "").replaceFirst("(?i)^https?://", "").replaceFirst("^www\\.", "").toLowerCase();
            seen.add(l);
            boolean ok = false;
            for (String a : allowedLinks) { String al = a.replaceFirst("(?i)^https?://", "").toLowerCase(); if (l.equals(al) || l.startsWith(al.split("\\?")[0]) || al.startsWith(l)) ok = true; }
            if (!ok) return m.group();
        }
        return seen.size() > 1 ? "more than one link" : null;
    }

    /** The first problem of any kind, or null when the answer may be sent. */
    public static String check(String reply, List<String> types, Set<String> allowedNumbers, Set<String> allowedLinks) {
        if (reply == null || reply.isBlank()) return "empty";
        if (reply.length() > 700) return "too long";
        String w = isolationProblem(reply, types);
        if (w != null) return "mentions another type: " + w;
        String p = priceProblem(reply, allowedNumbers);
        if (p != null) return "number not in the price list: " + p;
        return linkProblem(reply, allowedLinks);
    }
}
