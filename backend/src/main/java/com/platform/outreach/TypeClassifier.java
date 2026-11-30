package com.platform.outreach;

import com.platform.legal.EgyptPlaces;
import java.util.List;
import java.util.Locale;

/** Decides which kind of business a row is (STORE, CLINIC, LAWYER, SERVICE) from its category and name; the admin's hint wins when the text says nothing. */
public final class TypeClassifier {
    private TypeClassifier() {}

    private static final List<String> LAWYER = List.of("محام", "مستشار قانون", "قانوني", "لوير", "lawyer", "attorney", "law firm", "law office", "legal", "notary", "توثيق");
    private static final List<String> CLINIC = List.of("عياد", "طبيب", "دكتور", "مستشفى", "مركز طبي", "اسنان", "صيدلي", "معمل", "مختبر", "اشعه", "clinic", "doctor", "dentist", "dental", "hospital", "medical", "pharmacy", "physician", "laborator", "radiology");
    private static final List<String> SERVICE = List.of("صالون", "كوافير", "حلاق", "ورشة", "صيانة", "سباك", "كهربائي", "نجار", "تنظيف", "مدرس", "سنتر", "دروس", "تدريب", "جيم", "salon", "barber", "repair", "plumber", "electrician", "cleaning", "tutor", "gym", "studio", "spa", "workshop", "beauty");

    /** @param hint STORE|CLINIC|LAWYER|SERVICE or null/blank */
    public static String classify(String category, String name, String hint) {
        String text = (category == null ? "" : category) + " " + (name == null ? "" : name);
        String h = EgyptPlaces.norm(text);
        String low = text.toLowerCase(Locale.ROOT);
        if (any(h, low, LAWYER)) return "LAWYER";
        if (any(h, low, CLINIC)) return "CLINIC";
        if (any(h, low, SERVICE)) return "SERVICE";
        String x = hint == null ? "" : hint.trim().toUpperCase(Locale.ROOT);
        return switch (x) { case "STORE", "CLINIC", "LAWYER", "SERVICE" -> x; default -> "STORE"; };
    }

    private static boolean any(String normalized, String lower, List<String> keys) {
        for (String k : keys) if (normalized.contains(EgyptPlaces.norm(k)) || lower.contains(k)) return true;
        return false;
    }
}
