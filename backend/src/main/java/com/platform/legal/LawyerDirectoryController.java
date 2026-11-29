package com.platform.legal;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import com.platform.shared.Page;
import com.platform.shared.Rows;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public lawyer directory (elmanassa.shop/mohami/{place}/{area}): every live law office that has not turned the listing off, with only what it
 * already publishes on its own website. A place filter matches the office's place or its governorate; "egypt" (or none) means everywhere.
 * No ratings: the platform has no verified client reviews yet, and invented ones would break Google's rules.
 */
@RestController
@RequestMapping("/api/v1/tenant/lawyers")
public class LawyerDirectoryController {
    static final String ALL = "egypt";
    private static final Set<String> AREA_KEYS = new LinkedHashSet<>();
    static { for (String[] a : LawyerProvisioner.AREAS) AREA_KEYS.add(a[0]); }

    private final JdbcClient jdbc;
    /** The whole list for one minute: directory pages and the sitemap read it often; offices change rarely. */
    private final LoadingCache<String, List<Map<String, Object>>> cache;

    public LawyerDirectoryController(JdbcClient jdbc) {
        this.jdbc = jdbc;
        this.cache = Caffeine.newBuilder().maximumSize(1).expireAfterWrite(Duration.ofSeconds(60)).build(k -> load());
    }

    @GetMapping
    public Map<String, Object> list(@RequestParam(required = false) String place, @RequestParam(required = false) String area,
                                    @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "24") int pageSize) {
        Page pg = new Page(Math.max(1, page), Math.min(Math.max(1, pageSize), 60));
        List<Map<String, Object>> rows = filtered(place, area);
        int from = Math.min(pg.offset(), rows.size());
        return pg.wrap(rows.subList(from, Math.min(from + pg.pageSize(), rows.size())), rows.size());
    }

    /** Counts per place, per area and per place x area: the web only builds pages that have at least one office (no empty pages for Google). */
    @GetMapping("/filters")
    public Map<String, Object> filters() {
        List<Map<String, Object>> all = cache.get("all");
        Map<String, Integer> places = new LinkedHashMap<>();
        Map<String, Integer> areas = new LinkedHashMap<>();
        Map<String, Integer> combos = new LinkedHashMap<>();
        for (var r : all) {
            @SuppressWarnings("unchecked") List<String> keys = (List<String>) r.get("placeKeys");
            @SuppressWarnings("unchecked") List<Map<String, Object>> as = (List<Map<String, Object>>) r.get("areas");
            for (String p : keys) places.merge(p, 1, Integer::sum);
            for (var a : as) {
                String ak = (String) a.get("key");
                areas.merge(ak, 1, Integer::sum);
                combos.merge(ALL + "|" + ak, 1, Integer::sum);
                for (String p : keys) combos.merge(p + "|" + ak, 1, Integer::sum);
            }
        }
        List<Map<String, Object>> placeOut = new ArrayList<>();
        for (var p : EgyptPlaces.all()) if (places.containsKey(p.key()))
            placeOut.add(mapOf("key", p.key(), "nameAr", p.nameAr(), "nameEn", p.nameEn(), "parent", p.parent(), "n", places.get(p.key())));
        List<Map<String, Object>> areaOut = new ArrayList<>();
        for (String[] a : LawyerProvisioner.AREAS) if (areas.containsKey(a[0]))
            areaOut.add(mapOf("key", a[0], "nameAr", a[1], "nameEn", a[2], "icon", a[3], "n", areas.get(a[0])));
        List<Map<String, Object>> comboOut = new ArrayList<>();
        combos.forEach((k, n) -> { String[] pa = k.split("\\|", 2); comboOut.add(mapOf("place", pa[0], "area", pa[1], "n", n)); });
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", all.size());
        out.put("places", placeOut);
        out.put("areas", areaOut);
        out.put("combos", comboOut);
        out.put("updatedAt", all.stream().map(r -> String.valueOf(r.get("updatedAt"))).max(Comparator.naturalOrder()).orElse(null));
        return out;
    }

    /** One listed office by its slug (the directory's profile page: name, photo, areas, place, contact, link to its own site). */
    @GetMapping("/{slug}")
    public Map<String, Object> one(@org.springframework.web.bind.annotation.PathVariable String slug) {
        var r = cache.get("all").stream().filter(x -> slug.equals(x.get("slug"))).findFirst()
                .orElseThrow(() -> com.platform.shared.BusinessException.notFound("RESOURCE_NOT_FOUND", "Lawyer not found"));
        Map<String, Object> out = new LinkedHashMap<>(r);
        // the office's address, map and working hours (what its own website publishes), for the profile page and its structured data
        var p = jdbc.sql("SELECT p.tenant_id, p.office_address, p.map_url FROM legal.profiles p JOIN core.tenants t ON t.id = p.tenant_id WHERE t.slug = :s")
                .param("s", slug).query().listOfRows().stream().findFirst().orElse(null);
        if (p != null) {
            out.put("address", p.get("office_address"));
            out.put("mapUrl", p.get("map_url"));
            out.put("hours", Rows.camel(jdbc.sql("SELECT weekday, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS \"end\" FROM legal.working_hours WHERE tenant_id = :t ORDER BY weekday, start_time")
                    .param("t", p.get("tenant_id")).query().listOfRows()));
        }
        return out;
    }

    /** All places and areas the directory knows (names for headings and the owner's city picker), listed or not. */
    @GetMapping("/catalog")
    public Map<String, Object> catalog() { return Map.of("places", EgyptPlaces.catalog(), "areas", LegalProfileService.areaCatalog()); }

    /** Drops the one-minute copy (tests; an admin could call it after a bulk change). */
    public void refresh() { cache.invalidateAll(); }

    List<Map<String, Object>> filtered(String place, String area) {
        String p = place == null || place.isBlank() || ALL.equals(place) ? null : place.trim();
        String a = area == null || area.isBlank() ? null : area.trim();
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : cache.get("all")) {
            if (p != null && !((List<?>) r.get("placeKeys")).contains(p)) continue;
            if (a != null && ((List<?>) r.get("areas")).stream().noneMatch(x -> a.equals(((Map<?, ?>) x).get("key")))) continue;
            out.add(r);
        }
        return out;
    }

    private List<Map<String, Object>> load() {
        var rows = Rows.camel(jdbc.sql("""
                SELECT t.slug, p.display_name, p.title, p.headline, p.bio, p.photo_url, p.bar_level, p.bar_number, p.years_experience, p.office_city, p.office_address,
                       p.phone, p.whatsapp, p.booking_enabled, p.governorate, p.practice_areas::text AS areas, p.updated_at,
                       (SELECT d.host FROM core.tenant_domains d WHERE d.tenant_id = t.id AND d.is_verified ORDER BY d.is_primary DESC, (d.kind = 'CUSTOM') DESC, d.created_at LIMIT 1) AS host
                FROM legal.profiles p JOIN core.tenants t ON t.id = p.tenant_id
                WHERE t.tenant_type = 'LAWYER' AND t.status IN ('TRIAL','ACTIVE','PAST_DUE') AND p.listed_in_directory AND p.display_name <> ''
                  AND EXISTS (SELECT 1 FROM core.tenant_domains d WHERE d.tenant_id = t.id AND d.is_verified)
                LIMIT 5000
                """).query().listOfRows());
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : rows) {
            String host = (String) r.get("host");
            var place = LegalProfileService.placeOf((String) r.get("governorate"), (String) r.get("officeCity"), (String) r.get("officeAddress")).orElse(null);
            List<String> placeKeys = new ArrayList<>();
            if (place != null) { placeKeys.add(place.key()); if (place.parent() != null) placeKeys.add(place.parent()); }
            List<Map<String, Object>> areas = new ArrayList<>();
            Set<String> seen = new LinkedHashSet<>();
            for (Object o : Rows.jsonList(r.get("areas")))
                if (o instanceof Map<?, ?> m && m.get("key") instanceof String k && AREA_KEYS.contains(k) && seen.add(k))
                    areas.add(mapOf("key", k, "title", m.get("title") instanceof String s && !s.isBlank() ? s : catalogName(k)));
            String photo = (String) r.get("photoUrl");
            if (photo != null && photo.startsWith("/")) photo = "https://" + host + photo;
            String title = (String) r.get("title");
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("slug", r.get("slug"));
            m.put("name", (title == null || title.isBlank() ? "" : title + " ") + r.get("displayName"));
            m.put("displayName", r.get("displayName"));
            m.put("title", title == null ? "" : title);
            m.put("headline", r.get("headline"));
            m.put("bio", shorten((String) r.get("bio"), 220));
            m.put("bioFull", r.get("bio") == null ? "" : r.get("bio"));
            m.put("photoUrl", photo == null || photo.isBlank() ? null : photo);
            m.put("barLevel", r.get("barLevel"));
            m.put("barListed", r.get("barNumber") instanceof String b && !b.isBlank());
            m.put("yearsExperience", r.get("yearsExperience"));
            m.put("city", r.get("officeCity"));
            m.put("place", place == null ? null : mapOf("key", place.key(), "nameAr", place.nameAr(), "nameEn", place.nameEn()));
            m.put("placeKeys", placeKeys);
            m.put("areas", areas);
            m.put("phone", r.get("phone"));
            m.put("whatsapp", r.get("whatsapp"));
            m.put("bookingEnabled", Boolean.TRUE.equals(r.get("bookingEnabled")));
            m.put("baseUrl", "https://" + host);
            m.put("updatedAt", r.get("updatedAt") == null ? null : r.get("updatedAt").toString());
            m.put("score", completeness(m));
            out.add(m);
        }
        // complete profiles first (photo, areas, bio, place), then experience: fair, and it nudges offices to finish their page
        out.sort(Comparator.comparingInt((Map<String, Object> m) -> (Integer) m.get("score")).reversed()
                .thenComparing(m -> m.get("yearsExperience") instanceof Number n ? -n.intValue() : 0)
                .thenComparing(m -> String.valueOf(m.get("name"))));
        return out;
    }

    private static int completeness(Map<String, Object> m) {
        int s = 0;
        if (m.get("photoUrl") != null) s += 3;
        if (!((List<?>) m.get("areas")).isEmpty()) s += 2;
        if (m.get("place") != null) s += 2;
        if (m.get("bio") instanceof String b && b.length() > 80) s += 2;
        if (Boolean.TRUE.equals(m.get("barListed"))) s += 1;
        return s;
    }

    private static String catalogName(String key) {
        for (String[] a : LawyerProvisioner.AREAS) if (a[0].equals(key)) return a[1];
        return key;
    }

    private static String shorten(String s, int max) {
        if (s == null) return "";
        String t = s.replaceAll("\\s+", " ").trim();
        return t.length() <= max ? t : t.substring(0, max).replaceAll("\\s+\\S*$", "") + "…";
    }

    private static Map<String, Object> mapOf(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
