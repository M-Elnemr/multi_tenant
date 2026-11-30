package com.platform.outreach;

import com.platform.legal.EgyptPlaces;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/** Turns an uploaded CSV/Excel list into an import batch: guesses which column is the name, phone, city... (the admin can correct the guess). */
@Service
public class CsvImportService {
    public static final List<String> FIELDS = List.of("name", "category", "phone", "phone2", "address", "city", "governorate", "website", "facebook", "instagram", "email", "type");

    private static final Map<String, List<String>> SYNONYMS = Map.ofEntries(
            Map.entry("name", List.of("name", "اسم", "الاسم", "business", "title", "الجهه", "المكتب", "العياده", "المحل", "company", "shop")),
            Map.entry("category", List.of("category", "تخصص", "التخصص", "النشاط", "نوع النشاط", "specialty", "activity", "تصنيف")),
            Map.entry("phone", List.of("phone", "mobile", "tel", "whatsapp", "موبايل", "الموبايل", "تليفون", "التليفون", "هاتف", "الهاتف", "رقم", "واتساب", "جوال", "محمول")),
            Map.entry("phone2", List.of("phone2", "mobile2", "موبايل 2", "تليفون 2", "هاتف 2", "رقم 2", "phone 2")),
            Map.entry("address", List.of("address", "عنوان", "العنوان")),
            Map.entry("city", List.of("city", "town", "district", "مدينه", "المدينه", "منطقه", "المنطقه", "حي")),
            Map.entry("governorate", List.of("governorate", "state", "province", "محافظه", "المحافظه")),
            Map.entry("website", List.of("website", "site", "web", "url", "موقع", "الموقع")),
            Map.entry("facebook", List.of("facebook", "fb", "فيسبوك", "فيس بوك", "صفحه فيسبوك")),
            Map.entry("instagram", List.of("instagram", "insta", "ig", "انستجرام", "انستغرام")),
            Map.entry("email", List.of("email", "e mail", "mail", "ايميل", "البريد", "بريد")),
            Map.entry("type", List.of("type", "kind", "نوع", "النوع")));

    private final ProspectImportService imports;

    public CsvImportService(ProspectImportService imports) { this.imports = imports; }

    /** Header cell -> field name for every column we recognise (position in the list = column index; null = unknown). */
    public static List<String> guessMapping(List<String> header) {
        List<String> out = new ArrayList<>();
        List<String> used = new ArrayList<>();
        for (String h : header) {
            String n = EgyptPlaces.norm(h);
            String pick = null;
            for (String f : FIELDS) {
                if (used.contains(f)) continue;
                for (String syn : SYNONYMS.get(f)) { String s = EgyptPlaces.norm(syn); if (n.equals(s) || (n.length() > 2 && n.contains(s) && !f.equals("phone2"))) { pick = f; break; } }
                if (pick != null) break;
            }
            if (pick != null) used.add(pick);
            out.add(pick);
        }
        return out;
    }

    public Map<String, Object> preview(List<List<String>> rows) {
        List<String> header = rows.isEmpty() ? List.of() : rows.get(0);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columns", header);
        out.put("mapping", guessMapping(header));
        out.put("fields", FIELDS);
        out.put("sample", rows.subList(Math.min(1, rows.size()), Math.min(6, rows.size())));
        out.put("rowCount", Math.max(0, rows.size() - 1));
        return out;
    }

    /** @param mapping field per column index (null = ignore); falls back to the guess when absent */
    public Map<String, Object> importRows(List<List<String>> rows, List<String> mapping, String typeHint, String filename) {
        if (rows.size() < 2) throw com.platform.shared.BusinessException.badRequest("EMPTY_FILE", "The file has no data rows");
        List<String> map = mapping == null || mapping.isEmpty() ? guessMapping(rows.get(0)) : mapping;
        if (!map.contains("name")) throw com.platform.shared.BusinessException.badRequest("NO_NAME_COLUMN", "Pick which column holds the business name");
        String run = "csv-" + System.currentTimeMillis();
        int created = 0, merged = 0, rejected = 0;
        for (int from = 1; from < rows.size(); from += 1000) {
            List<ImportRow> chunk = new ArrayList<>();
            for (int i = from; i < Math.min(rows.size(), from + 1000); i++) chunk.add(toRow(rows.get(i), map, run, i));
            Map<String, Object> r = imports.importBatch(new ImportBatch("CSV", "FILE", run, typeHint, filename == null ? null : "file: " + filename, chunk));
            created += (int) r.get("created"); merged += (int) r.get("merged"); rejected += (int) r.get("rejected");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("created", created); out.put("merged", merged); out.put("rejected", rejected);
        return out;
    }

    private static ImportRow toRow(List<String> cells, List<String> map, String run, int line) {
        Map<String, String> v = new LinkedHashMap<>();
        for (int c = 0; c < map.size() && c < cells.size(); c++) if (map.get(c) != null && !cells.get(c).isBlank()) v.putIfAbsent(map.get(c), cells.get(c));
        List<String> phones = new ArrayList<>();
        for (String k : List.of("phone", "phone2")) if (v.get(k) != null) for (String p : v.get(k).split("[/,;|\\n]")) if (!p.isBlank()) phones.add(p.trim());
        return new ImportRow(run + ":" + line, v.get("name"), v.get("category"), phones, v.get("address"), v.get("city"), v.get("governorate"),
                v.get("website"), v.get("facebook"), v.get("instagram"), v.get("email"), null, null, null, v.get("type"));
    }
}
