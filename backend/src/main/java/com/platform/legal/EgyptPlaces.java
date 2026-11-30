package com.platform.legal;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * The fixed list of places the public lawyer directory knows: the 27 governorates and the big cities / districts people search by
 * («محامي في المعادي», «محامي في المنصورة»). Keys are URL slugs (/mohami/{key}/{area}). {@link #match} reads an office's free-text city and
 * address and finds the most specific place (a district wins over its governorate: «القاهرة الجديدة» is New Cairo, not just Cairo).
 */
public final class EgyptPlaces {
    /** parent = the governorate key of a district; null for a governorate. */
    public record Place(String key, String nameAr, String nameEn, String parent, List<String> aliases) {}

    private static final Map<String, Place> BY_KEY = new LinkedHashMap<>();
    private static final List<Map.Entry<String, Place>> ALIASES = new ArrayList<>();

    private static void gov(String key, String ar, String en, String... aliases) { add(new Place(key, ar, en, null, List.of(aliases)), ar, en); }
    private static void dis(String key, String parent, String ar, String en, String... aliases) { add(new Place(key, ar, en, parent, List.of(aliases)), ar, en); }

    private static void add(Place p, String ar, String en) {
        BY_KEY.put(p.key(), p);
        List<String> all = new ArrayList<>(p.aliases());
        all.add(ar);
        all.add(en);
        for (String a : all) { String n = norm(a); if (n.length() >= 3) ALIASES.add(Map.entry(n, p)); }
    }

    static {
        gov("cairo", "القاهرة", "Cairo");
        gov("giza", "الجيزة", "Giza");
        gov("alexandria", "الإسكندرية", "Alexandria", "اسكندرية", "alex");
        gov("qalyubia", "القليوبية", "Qalyubia", "qalyubiya");
        gov("sharqia", "الشرقية", "Sharqia", "sharkia");
        gov("dakahlia", "الدقهلية", "Dakahlia");
        gov("gharbia", "الغربية", "Gharbia");
        gov("monufia", "المنوفية", "Monufia", "menoufia");
        gov("beheira", "البحيرة", "Beheira");
        gov("kafr-el-sheikh", "كفر الشيخ", "Kafr El Sheikh");
        gov("damietta", "دمياط", "Damietta");
        gov("port-said", "بورسعيد", "Port Said", "بور سعيد");
        gov("ismailia", "الإسماعيلية", "Ismailia", "اسماعيلية");
        gov("suez", "السويس", "Suez");
        gov("faiyum", "الفيوم", "Faiyum", "fayoum");
        gov("beni-suef", "بني سويف", "Beni Suef");
        gov("minya", "المنيا", "Minya");
        gov("asyut", "أسيوط", "Asyut", "assiut");
        gov("sohag", "سوهاج", "Sohag");
        gov("qena", "قنا", "Qena");
        gov("luxor", "الأقصر", "Luxor");
        gov("aswan", "أسوان", "Aswan");
        gov("red-sea", "البحر الأحمر", "Red Sea");
        gov("new-valley", "الوادي الجديد", "New Valley");
        gov("matrouh", "مطروح", "Matrouh", "مرسى مطروح");
        gov("north-sinai", "شمال سيناء", "North Sinai", "العريش", "arish");
        gov("south-sinai", "جنوب سيناء", "South Sinai");

        dis("new-cairo", "cairo", "القاهرة الجديدة", "New Cairo", "التجمع الخامس", "التجمع", "التجمع الاول", "5th settlement", "fifth settlement", "rehab", "الرحاب");
        dis("nasr-city", "cairo", "مدينة نصر", "Nasr City");
        dis("heliopolis", "cairo", "مصر الجديدة", "Heliopolis", "روكسي", "النزهة", "شيراتون");
        dis("maadi", "cairo", "المعادي", "Maadi", "zahraa el maadi", "زهراء المعادي");
        dis("downtown-cairo", "cairo", "وسط البلد", "Downtown Cairo", "downtown", "عابدين", "باب اللوق", "التحرير");
        dis("shubra", "cairo", "شبرا", "Shubra", "روض الفرج");
        dis("zamalek", "cairo", "الزمالك", "Zamalek");
        dis("mokattam", "cairo", "المقطم", "Mokattam");
        dis("ain-shams", "cairo", "عين شمس", "Ain Shams");
        dis("helwan", "cairo", "حلوان", "Helwan");
        dis("shorouk", "cairo", "الشروق", "El Shorouk", "shorouk");
        dis("obour", "qalyubia", "العبور", "El Obour", "obour");
        dis("shubra-el-kheima", "qalyubia", "شبرا الخيمة", "Shubra El Kheima");
        dis("banha", "qalyubia", "بنها", "Banha", "benha");
        dis("dokki", "giza", "الدقي", "Dokki");
        dis("mohandessin", "giza", "المهندسين", "Mohandessin");
        dis("haram", "giza", "الهرم", "Haram", "فيصل", "faisal");
        dis("6th-of-october", "giza", "السادس من أكتوبر", "6th of October", "6 اكتوبر", "٦ اكتوبر", "اكتوبر", "october", "حدائق اكتوبر");
        dis("sheikh-zayed", "giza", "الشيخ زايد", "Sheikh Zayed", "زايد", "zayed");
        dis("smouha", "alexandria", "سموحة", "Smouha");
        dis("sidi-gaber", "alexandria", "سيدي جابر", "Sidi Gaber");
        dis("mansoura", "dakahlia", "المنصورة", "Mansoura");
        dis("tanta", "gharbia", "طنطا", "Tanta");
        dis("mahalla", "gharbia", "المحلة الكبرى", "El Mahalla", "المحلة", "mahalla");
        dis("zagazig", "sharqia", "الزقازيق", "Zagazig");
        dis("10th-of-ramadan", "sharqia", "العاشر من رمضان", "10th of Ramadan", "العاشر");
        dis("shebin-el-kom", "monufia", "شبين الكوم", "Shebin El Kom");
        dis("damanhour", "beheira", "دمنهور", "Damanhour");
        dis("hurghada", "red-sea", "الغردقة", "Hurghada");
        dis("sharm-el-sheikh", "south-sinai", "شرم الشيخ", "Sharm El Sheikh", "شرم");
        // longest alias first, so «القاهرة الجديدة» is tried before «القاهرة» and «شبرا الخيمة» before «شبرا»
        ALIASES.sort(Comparator.comparingInt((Map.Entry<String, Place> e) -> e.getKey().length()).reversed());
    }

    private EgyptPlaces() {}

    public static Optional<Place> get(String key) { return Optional.ofNullable(key == null ? null : BY_KEY.get(key)); }

    public static boolean isKey(String key) { return key != null && BY_KEY.containsKey(key); }

    public static List<Place> all() { return List.copyOf(BY_KEY.values()); }

    /** The most specific place named in the text (a district before its governorate), or empty when nothing matches. */
    public static Optional<Place> match(String... texts) {
        StringBuilder sb = new StringBuilder();
        for (String t : texts) if (t != null) sb.append(' ').append(t);
        String hay = " " + norm(sb.toString()) + " ";
        Place gov = null;
        for (var e : ALIASES) if (containsWord(hay, e.getKey())) {
            if (e.getValue().parent() != null) return Optional.of(e.getValue());   // a district always wins («Mansoura, Dakahlia» is Mansoura)
            if (gov == null) gov = e.getValue();
        }
        return Optional.ofNullable(gov);
    }

    /** The governorate key of a place (itself for a governorate). */
    public static String governorateOf(Place p) { return p.parent() == null ? p.key() : p.parent(); }

    private static boolean containsWord(String hay, String needle) {
        int i = hay.indexOf(needle);
        while (i >= 0) {
            boolean startOk = i == 0 || !Character.isLetterOrDigit(hay.charAt(i - 1));
            int end = i + needle.length();
            boolean endOk = end >= hay.length() || !Character.isLetterOrDigit(hay.charAt(end));
            if (startOk && endOk) return true;
            i = hay.indexOf(needle, i + 1);
        }
        return false;
    }

    /** Lower case, no Arabic diacritics/tatweel, one form of alef/yaa/taa marbuta, Arabic digits as Latin, single spaces. */
    public static String norm(String s) {
        if (s == null) return "";
        String n = Normalizer.normalize(s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        StringBuilder b = new StringBuilder(n.length());
        for (char c : n.toCharArray()) {
            if (c >= 'ً' && c <= 'ٟ' || c == 'ـ' || c == 'ٰ') continue;   // harakat, tatweel, dagger alef
            switch (c) {
                case 'أ', 'إ', 'آ', 'ٱ' -> b.append('ا');
                case 'ى' -> b.append('ي');
                case 'ة' -> b.append('ه');
                case '-', '_', '،', ',', '.', '/', '(', ')' -> b.append(' ');
                default -> b.append(c >= '٠' && c <= '٩' ? (char) ('0' + (c - '٠')) : c);
            }
        }
        return b.toString().replaceAll("\\s+", " ").trim();
    }

    /** For the web: key, names, parent governorate. */
    public static List<Map<String, Object>> catalog() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Place p : BY_KEY.values()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", p.key()); m.put("nameAr", p.nameAr()); m.put("nameEn", p.nameEn()); m.put("parent", p.parent());
            out.add(m);
        }
        return out;
    }
}
