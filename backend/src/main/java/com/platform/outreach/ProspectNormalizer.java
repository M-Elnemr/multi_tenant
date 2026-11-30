package com.platform.outreach;

import com.platform.legal.EgyptPlaces;
import com.platform.shared.PhoneNormalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Cleans one scraped row: name, valid phones (a mobile first, because WhatsApp needs one), place keys and a quality score. */
public final class ProspectNormalizer {
    private ProspectNormalizer() {}

    public record Clean(String name, String nameNorm, String type, String category, String governorate, String district, String city, String address,
                        String phoneNorm, List<String> phones, String website, String facebook, String instagram, String email,
                        Double lat, Double lng, Double rating, int quality) {}

    /** Egyptian mobile: +20 then 10/11/12/15 and eight digits. */
    public static boolean isEgyptMobile(String e164) { return e164 != null && e164.matches("\\+201[0125][0-9]{8}"); }

    /** @return null when the row is unusable (no name). */
    public static Clean clean(ImportRow r, String typeHint) {
        String name = trim(r.name(), 200);
        if (name == null) return null;
        Set<String> phones = new LinkedHashSet<>();
        if (r.phones() != null) for (String p : r.phones()) { String n = PhoneNormalizer.tryNormalize(p); if (n != null) phones.add(n); }
        List<String> list = new ArrayList<>(phones);
        String primary = list.stream().filter(ProspectNormalizer::isEgyptMobile).findFirst().orElse(null);   // landlines are kept as contacts but never messaged
        String type = r.type() != null && !r.type().isBlank() ? TypeClassifier.classify("", "", r.type()) : TypeClassifier.classify(r.category(), name, typeHint);
        var place = EgyptPlaces.match(r.governorate(), r.city(), r.address());
        String gov = place.map(EgyptPlaces::governorateOf).orElse(null);
        String district = place.filter(p -> p.parent() != null).map(EgyptPlaces.Place::key).orElse(null);
        String email = null;
        try { email = PhoneNormalizer.cleanEmail(r.email()); } catch (RuntimeException ignored) { }
        String web = url(r.website()), fb = url(r.facebook()), ig = url(r.instagram());
        int q = 10 + (primary != null ? 35 : 0) + (list.size() > 1 ? 5 : 0) + (gov != null ? 15 : 0) + (r.address() != null && !r.address().isBlank() ? 10 : 0)
                + (web != null ? 8 : 0) + (fb != null || ig != null ? 10 : 0) + (r.rating() != null ? 7 : 0);
        return new Clean(name, EgyptPlaces.norm(name), type, trim(r.category(), 120), gov, district, trim(r.city(), 120), trim(r.address(), 400), primary, list,
                web, fb, ig, email, r.lat(), r.lng(), r.rating() == null ? null : Math.max(0, Math.min(9.9, r.rating())), Math.min(100, q));
    }

    private static String trim(String s, int max) {
        if (s == null) return null;
        String t = s.replaceAll("\\s+", " ").trim();
        return t.isEmpty() ? null : t.length() > max ? t.substring(0, max) : t;
    }

    private static String url(String s) {
        String t = trim(s, 300);
        if (t == null) return null;
        return t.startsWith("http://") || t.startsWith("https://") ? t : t.contains(".") && !t.contains(" ") ? "https://" + t : null;
    }
}
