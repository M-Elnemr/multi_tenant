package com.platform.resume;

import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.sql.Array;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The person's website settings and texts, the completion checklist, publication, and the public view of a published profile. */
@Service
public class ResumeProfiles {
    static final Set<String> FIELDS = Set.of("general", "tech", "design", "business", "marketing", "creative", "engineering", "health", "education");
    static final Set<String> LINK_KINDS = Set.of("linkedin", "github", "behance", "dribbble", "x", "instagram", "facebook", "youtube", "medium", "website", "other");
    /** Website sections in their default order (the person can reorder and hide them). */
    static final List<String> SITE_SECTIONS = List.of("experience", "projects", "skills", "education", "certificates", "languages", "awards", "publications", "volunteering", "conferences", "memberships", "testimonials", "references");

    private final JdbcClient jdbc;
    private final ResumeAccounts accounts;
    private final ResumeSections sections;
    private final ResumeFiles files;
    private final ResumeBilling billing;
    private final com.platform.shared.RateLimitStore limiter;

    public ResumeProfiles(JdbcClient jdbc, ResumeAccounts accounts, ResumeSections sections, ResumeFiles files, ResumeBilling billing, com.platform.shared.RateLimitStore limiter) {
        this.jdbc = jdbc;
        this.billing = billing;
        this.accounts = accounts;
        this.sections = sections;
        this.files = files;
        this.limiter = limiter;
    }

    private static List<String> arr(Object v) {
        if (v instanceof Array a) { try { List<String> out = new ArrayList<>(); for (Object o : (Object[]) a.getArray()) out.add(String.valueOf(o)); return out; } catch (SQLException e) { return List.of(); } }
        return List.of();
    }

    // ---- settings ---------------------------------------------------------------------------------------------------------------------------

    public Map<String, Object> settings(UUID account) {
        var r = jdbc.sql("""
                SELECT username, primary_lang, langs, field, accent, published, visibility, published_at, contact_email, phone, whatsapp, show_email, show_phone, show_whatsapp, website,
                       links::text AS links, avatar_file_id, cover_file_id, og_file_id, section_order::text AS section_order, hidden_sections::text AS hidden_sections, onboarded, public_cv_id, updated_at
                FROM resume.profiles WHERE account_id = :a
                """).param("a", account).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Profile not found"));
        Map<String, Object> out = new LinkedHashMap<>(Rows.camel(r));
        out.put("langs", List.of(String.valueOf(r.get("langs")).split(",")));
        out.put("links", Rows.jsonList(r.get("links")));
        out.put("sectionOrder", orderOf(Rows.jsonList(r.get("section_order"))));
        out.put("hiddenSections", Rows.jsonList(r.get("hidden_sections")));
        out.remove("sectionOrder_");
        out.put("siteSections", SITE_SECTIONS);
        return out;
    }

    private static List<String> orderOf(List<Object> saved) {
        List<String> out = new ArrayList<>();
        for (Object o : saved) if (SITE_SECTIONS.contains(String.valueOf(o)) && !out.contains(String.valueOf(o))) out.add(String.valueOf(o));
        for (String s : SITE_SECTIONS) if (!out.contains(s)) out.add(s);
        return out;
    }

    private void touch(UUID account) { jdbc.sql("UPDATE resume.profiles SET updated_at = now() WHERE account_id = :a").param("a", account).update(); }

    @Transactional
    public Map<String, Object> updateSettings(UUID account, Map<String, Object> body) {
        var cur = settings(account);
        String primary = body.containsKey("primaryLang") ? RV.lang(body.get("primaryLang"), "primaryLang") : (String) cur.get("primaryLang");
        List<String> langs = new ArrayList<>();
        if (body.containsKey("langs")) {
            if (!(body.get("langs") instanceof List<?> l)) throw RV.bad("langs", "invalid");
            for (Object o : l) { String v = RV.lang(o, "langs"); if (!langs.contains(v)) langs.add(v); }
        } else langs.addAll((List<String>) cur.get("langs"));
        if (!langs.contains(primary)) langs.add(0, primary);
        if (langs.isEmpty()) throw RV.bad("langs", "required");
        langs.sort(String::compareTo);
        String field = body.containsKey("field") ? String.valueOf(body.get("field")) : (String) cur.get("field");
        if (!FIELDS.contains(field)) throw RV.bad("field", "invalid");
        String accent = body.containsKey("accent") ? RV.hexColor(body.get("accent"), "accent") : (String) cur.get("accent");
        String visibility = body.containsKey("visibility") ? String.valueOf(body.get("visibility")) : (String) cur.get("visibility");
        if (!visibility.equals("PUBLIC") && !visibility.equals("PRIVATE")) throw RV.bad("visibility", "invalid");
        String email = body.containsKey("contactEmail") ? RV.str(body.get("contactEmail"), "contactEmail", 200, false) : (String) cur.get("contactEmail");
        if (!email.isEmpty() && !RV.EMAIL.matcher(email).matches()) throw RV.bad("contactEmail", "invalid_email");
        String phone = body.containsKey("phone") ? phone(body.get("phone"), "phone") : (String) cur.get("phone");
        String whatsapp = body.containsKey("whatsapp") ? phone(body.get("whatsapp"), "whatsapp") : (String) cur.get("whatsapp");
        boolean showEmail = body.containsKey("showEmail") ? RV.bool(body.get("showEmail")) : (Boolean) cur.get("showEmail");
        boolean showPhone = body.containsKey("showPhone") ? RV.bool(body.get("showPhone")) : (Boolean) cur.get("showPhone");
        boolean showWa = body.containsKey("showWhatsapp") ? RV.bool(body.get("showWhatsapp")) : (Boolean) cur.get("showWhatsapp");
        String website = body.containsKey("website") ? RV.url(body.get("website"), "website") : (String) cur.get("website");
        String linksJson = body.containsKey("links") ? linksJson(body.get("links")) : toJson((List<?>) cur.get("links"), true);
        String orderJson = body.containsKey("sectionOrder") ? toJson(strList(body.get("sectionOrder"), "sectionOrder"), false) : toJson((List<?>) cur.get("sectionOrder"), false);
        String hiddenJson = body.containsKey("hiddenSections") ? toJson(strList(body.get("hiddenSections"), "hiddenSections"), false) : toJson((List<?>) cur.get("hiddenSections"), false);
        UUID avatar = pic(account, body, "avatarFileId", cur.get("avatarFileId"), Set.of("AVATAR"));
        UUID cover = pic(account, body, "coverFileId", cur.get("coverFileId"), Set.of("COVER"));
        UUID og = pic(account, body, "ogFileId", cur.get("ogFileId"), Set.of("OG"));
        boolean onboarded = body.containsKey("onboarded") ? RV.bool(body.get("onboarded")) : (Boolean) cur.get("onboarded");
        UUID publicCv = cur.get("publicCvId") == null ? null : (UUID) cur.get("publicCvId");
        if (body.containsKey("publicCvId")) {
            Object v = body.get("publicCvId");
            if (v == null || v.toString().isBlank()) publicCv = null;
            else {
                try { publicCv = UUID.fromString(v.toString()); } catch (IllegalArgumentException e) { throw RV.bad("publicCvId", "invalid"); }
                if (jdbc.sql("SELECT count(*) FROM resume.cvs WHERE id = :i AND account_id = :a").param("i", publicCv).param("a", account).query(Long.class).single() == 0) throw RV.bad("publicCvId", "invalid");
            }
        }
        jdbc.sql("""
                UPDATE resume.profiles SET primary_lang = :pl, langs = :ls, field = :f, accent = :ac, visibility = :v, contact_email = :ce, phone = :ph, whatsapp = :wa, show_email = :se, show_phone = :sp, show_whatsapp = :sw,
                       website = :ws, links = CAST(:li AS jsonb), section_order = CAST(:so AS jsonb), hidden_sections = CAST(:hs AS jsonb), avatar_file_id = :av, cover_file_id = :cv, og_file_id = :og, onboarded = :ob, public_cv_id = :pc, updated_at = now()
                WHERE account_id = :a
                """).param("pl", primary).param("ls", String.join(",", langs)).param("f", field).param("ac", accent).param("v", visibility).param("ce", email).param("ph", phone).param("wa", whatsapp)
                .param("se", showEmail).param("sp", showPhone).param("sw", showWa).param("ws", website).param("li", linksJson).param("so", orderJson).param("hs", hiddenJson)
                .param("av", avatar).param("cv", cover).param("og", og).param("ob", onboarded).param("pc", publicCv).param("a", account).update();
        return settings(account);
    }

    private UUID pic(UUID account, Map<String, Object> body, String key, Object current, Set<String> kinds) {
        if (!body.containsKey(key)) return current == null ? null : (UUID) current;
        Object v = body.get(key);
        if (v == null || v.toString().isBlank()) return null;
        UUID id;
        try { id = UUID.fromString(v.toString()); } catch (IllegalArgumentException e) { throw RV.bad(key, "invalid"); }
        if (!files.owns(account, id, kinds)) throw RV.bad(key, "invalid");
        return id;
    }

    private static String phone(Object o, String field) {
        String s = RV.str(o, field, 40, false);
        if (s.isEmpty()) return "";
        if (!s.matches("^[+0-9][0-9 ()\\-]{5,30}$")) throw RV.bad(field, "invalid_phone");
        return s;
    }

    private static List<String> strList(Object o, String field) {
        if (!(o instanceof List<?> l) || l.size() > 40) throw RV.bad(field, "invalid");
        List<String> out = new ArrayList<>();
        for (Object x : l) { if (!(x instanceof String s) || !s.matches("[a-z]{2,20}")) throw RV.bad(field, "invalid"); out.add(s); }
        return out;
    }

    private static String esc(String s) { return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ").replace("\t", " "); }

    private static String toJson(List<?> l, boolean links) {
        StringBuilder b = new StringBuilder("[");
        for (int i = 0; i < l.size(); i++) {
            if (i > 0) b.append(',');
            if (links) { Map<?, ?> m = (Map<?, ?>) l.get(i); b.append("{\"kind\":\"").append(esc(String.valueOf(m.get("kind")))).append("\",\"url\":\"").append(esc(String.valueOf(m.get("url")))).append("\"}"); }
            else b.append('"').append(esc(String.valueOf(l.get(i)))).append('"');
        }
        return b.append(']').toString();
    }

    private static String linksJson(Object o) {
        if (!(o instanceof List<?> l) || l.size() > 12) throw RV.bad("links", "invalid");
        List<Map<String, String>> out = new ArrayList<>();
        for (Object x : l) {
            if (!(x instanceof Map<?, ?> m)) throw RV.bad("links", "invalid");
            String kind = String.valueOf(m.get("kind"));
            if (!LINK_KINDS.contains(kind)) throw RV.bad("links", "invalid");
            String url = RV.url(m.get("url"), "links");
            if (url.isEmpty()) continue;
            out.add(Map.of("kind", kind, "url", url));
        }
        return toJson(out, true);
    }

    // ---- texts -----------------------------------------------------------------------------------------------------------------------------

    public Map<String, Object> texts(UUID account, String lang) {
        String l = RV.lang(lang, "lang");
        var r = jdbc.sql("""
                SELECT lang, full_name, headline, intro, summary, objectives, preferred_titles, specialties, location, seo_title, seo_description FROM resume.profile_texts WHERE account_id = :a AND lang = :l
                """).param("a", account).param("l", l).query().listOfRows().stream().findFirst().orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("lang", l);
        out.put("fullName", r == null ? "" : r.get("full_name"));
        out.put("headline", r == null ? "" : r.get("headline"));
        out.put("intro", r == null ? "" : r.get("intro"));
        out.put("summary", r == null ? "" : r.get("summary"));
        out.put("objectives", r == null ? "" : r.get("objectives"));
        out.put("preferredTitles", r == null ? List.of() : arr(r.get("preferred_titles")));
        out.put("specialties", r == null ? List.of() : arr(r.get("specialties")));
        out.put("location", r == null ? "" : r.get("location"));
        out.put("seoTitle", r == null ? "" : r.get("seo_title"));
        out.put("seoDescription", r == null ? "" : r.get("seo_description"));
        return out;
    }

    @Transactional
    public Map<String, Object> saveTexts(UUID account, String lang, Map<String, Object> body) {
        String l = RV.lang(lang, "lang");
        var cur = texts(account, l);
        Map<String, Object> m = new LinkedHashMap<>(cur);
        m.putAll(body);
        String name = RV.str(m.get("fullName"), "fullName", 150, true);
        jdbc.sql("""
                INSERT INTO resume.profile_texts (account_id, lang, full_name, headline, intro, summary, objectives, preferred_titles, specialties, location, seo_title, seo_description)
                VALUES (:a, :l, :fn, :hl, :in, :su, :ob, string_to_array(:pt, chr(1)), string_to_array(:sp, chr(1)), :lo, :st, :sd)
                ON CONFLICT (account_id, lang) DO UPDATE SET full_name = :fn, headline = :hl, intro = :in, summary = :su, objectives = :ob, preferred_titles = string_to_array(:pt, chr(1)),
                       specialties = string_to_array(:sp, chr(1)), location = :lo, seo_title = :st, seo_description = :sd
                """).param("a", account).param("l", l).param("fn", name).param("hl", RV.str(m.get("headline"), "headline", 160, false)).param("in", RV.text(m.get("intro"), "intro", 400, false, true))
                .param("su", RV.text(m.get("summary"), "summary", 4000, false, true)).param("ob", RV.text(m.get("objectives"), "objectives", 1500, false, true))
                .param("pt", String.join("\u0001", RV.lines(m.get("preferredTitles"), "preferredTitles", 10, 80))).param("sp", String.join("\u0001", RV.lines(m.get("specialties"), "specialties", 15, 60)))
                .param("lo", RV.str(m.get("location"), "location", 150, false)).param("st", RV.str(m.get("seoTitle"), "seoTitle", 70, false)).param("sd", RV.str(m.get("seoDescription"), "seoDescription", 170, false)).update();
        touch(account);
        return texts(account, l);
    }

    // ---- username and publication ----------------------------------------------------------------------------------------------------------------------

    public Map<String, Object> usernameAvailable(UUID account, String u) {
        try {
            String name = RV.username(u);
            return Map.of("username", name, "available", accounts.usernameFree(name, account));
        } catch (BusinessException e) {
            return Map.of("username", u == null ? "" : u, "available", false, "reason", e.getFields().getOrDefault("username", "invalid"));
        }
    }

    @Transactional
    public Map<String, Object> changeUsername(UUID account, Map<String, Object> body) {
        String name = RV.username(body.get("username"));
        String old = jdbc.sql("SELECT username FROM resume.profiles WHERE account_id = :a").param("a", account).query(String.class).single();
        if (old.equals(name)) return settings(account);
        if (!accounts.usernameFree(name, account)) throw BusinessException.conflict("USERNAME_TAKEN", "This address is taken").field("username");
        // the previous address keeps redirecting to the new one (permanent redirect)
        jdbc.sql("DELETE FROM resume.username_history WHERE old_username = :u").param("u", name).update();
        jdbc.sql("INSERT INTO resume.username_history (old_username, account_id) VALUES (:o, :a) ON CONFLICT (old_username) DO UPDATE SET account_id = :a").param("o", old).param("a", account).update();
        jdbc.sql("UPDATE resume.profiles SET username = :u, updated_at = now() WHERE account_id = :a").param("u", name).param("a", account).update();
        return settings(account);
    }

    @Transactional
    public Map<String, Object> publish(UUID account, Map<String, Object> body) {
        boolean on = RV.bool(body.get("published"));
        if (on) {
            var s = settings(account);
            var t = texts(account, (String) s.get("primaryLang"));
            Map<String, String> missing = new LinkedHashMap<>();
            if (String.valueOf(t.get("fullName")).isBlank()) missing.put("fullName", "required");
            if (String.valueOf(t.get("headline")).isBlank()) missing.put("headline", "required");
            if (!missing.isEmpty()) throw BusinessException.conflict("PROFILE_INCOMPLETE", "Add your name and professional title before publishing").fields(missing);
        }
        jdbc.sql("UPDATE resume.profiles SET published = :p, published_at = CASE WHEN :p AND published_at IS NULL THEN now() ELSE published_at END, updated_at = now() WHERE account_id = :a").param("p", on).param("a", account).update();
        return settings(account);
    }

    // ---- completion ---------------------------------------------------------------------------------------------------------------------------------------

    public Map<String, Object> completion(UUID account) {
        var s = settings(account);
        String lang = (String) s.get("primaryLang");
        var t = texts(account, lang);
        long exp = count("resume.experiences", account, lang), edu = count("resume.educations", account, lang), skills = count("resume.skills", account, lang), proj = count("resume.projects", account, lang);
        boolean contact = !String.valueOf(s.get("contactEmail")).isBlank() || !String.valueOf(s.get("phone")).isBlank() || !String.valueOf(s.get("whatsapp")).isBlank();
        List<Map<String, Object>> items = new ArrayList<>();
        add(items, "name", String.valueOf(t.get("fullName")).length() >= 2);
        add(items, "headline", !String.valueOf(t.get("headline")).isBlank());
        add(items, "summary", String.valueOf(t.get("summary")).length() >= 60);
        add(items, "photo", s.get("avatarFileId") != null);
        add(items, "location", !String.valueOf(t.get("location")).isBlank());
        add(items, "contact", contact);
        add(items, "links", !((List<?>) s.get("links")).isEmpty());
        add(items, "experience", exp >= 1);
        add(items, "education", edu >= 1);
        add(items, "skills", skills >= 3);
        add(items, "projects", proj >= 1);
        long done = items.stream().filter(i -> Boolean.TRUE.equals(i.get("done"))).count();
        return Map.of("percent", (int) Math.round(done * 100.0 / items.size()), "items", items);
    }

    private static void add(List<Map<String, Object>> l, String key, boolean done) { l.add(Map.of("key", key, "done", done)); }

    private long count(String table, UUID account, String lang) {
        return jdbc.sql("SELECT count(*) FROM " + table + " WHERE account_id = :a AND lang = :l").param("a", account).param("l", lang).query(Long.class).single();
    }

    // ---- dashboard overview ---------------------------------------------------------------------------------------------------------------------------------------

    public Map<String, Object> overview(UUID account) {
        Map<String, Object> out = new LinkedHashMap<>();
        var s = settings(account);
        out.put("settings", s);
        out.put("completion", completion(account));
        out.put("path", "/employee/" + s.get("username"));
        out.put("cvCount", jdbc.sql("SELECT count(*) FROM resume.cvs WHERE account_id = :a").param("a", account).query(Long.class).single());
        out.put("letterCount", jdbc.sql("SELECT count(*) FROM resume.cover_letters WHERE account_id = :a").param("a", account).query(Long.class).single());
        out.put("recentCvs", Rows.camel(jdbc.sql("SELECT id, name, lang, template, updated_at FROM resume.cvs WHERE account_id = :a ORDER BY updated_at DESC LIMIT 4").param("a", account).query().listOfRows()));
        out.put("recentLetters", Rows.camel(jdbc.sql("SELECT id, name, company, job_title, lang, updated_at FROM resume.cover_letters WHERE account_id = :a ORDER BY updated_at DESC LIMIT 4").param("a", account).query().listOfRows()));
        var rows = jdbc.sql("SELECT day, views FROM resume.profile_views WHERE account_id = :a AND day >= current_date - 29 ORDER BY day").param("a", account).query().listOfRows();
        Map<String, Integer> byDay = new LinkedHashMap<>();
        for (var r : rows) byDay.put(((java.sql.Date) r.get("day")).toLocalDate().toString(), ((Number) r.get("views")).intValue());
        List<Map<String, Object>> series = new ArrayList<>();
        int total = 0;
        for (int i = 29; i >= 0; i--) { String d = LocalDate.now().minusDays(i).toString(); int v = byDay.getOrDefault(d, 0); total += v; series.add(Map.of("day", d, "views", v)); }
        out.put("views", Map.of("total30", total, "series", series));
        out.put("storage", files.usage(account));
        return out;
    }

    // ---- public ---------------------------------------------------------------------------------------------------------------------------------------------------------

    /** Everything a visitor may see about a published, public profile, or a redirect to its new address, or 404 (an unpublished or private profile is simply "not found"). */
    public Map<String, Object> publicProfile(String username, String langParam) {
        String u = username == null ? "" : username.toLowerCase(java.util.Locale.ROOT);
        if (!RV.USERNAME.matcher(u).matches()) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        var p = jdbc.sql("""
                SELECT account_id, username, primary_lang, langs, field, accent, published, visibility, contact_email, phone, whatsapp, show_email, show_phone, show_whatsapp, website, links::text AS links,
                       avatar_file_id, cover_file_id, og_file_id, section_order::text AS section_order, hidden_sections::text AS hidden_sections, published_at, updated_at, public_cv_id
                FROM resume.profiles WHERE lower(username) = :u
                """).param("u", u).query().listOfRows().stream().findFirst().orElse(null);
        if (p == null) {
            var moved = jdbc.sql("SELECT p.username FROM resume.username_history h JOIN resume.profiles p ON p.account_id = h.account_id WHERE h.old_username = :u AND p.published AND p.visibility = 'PUBLIC'").param("u", u).query(String.class).optional();
            if (moved.isPresent()) return Map.of("redirectTo", moved.get());
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        }
        if (!Boolean.TRUE.equals(p.get("published")) || !"PUBLIC".equals(p.get("visibility"))) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        UUID account = (UUID) p.get("account_id");
        if (!billing.active(account)) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");   // trial / subscription over: the website is hidden until it is renewed
        List<String> langs = List.of(String.valueOf(p.get("langs")).split(","));
        String primary = (String) p.get("primary_lang");
        String lang = langParam == null || langParam.isBlank() ? primary : langParam;
        if (!langs.contains(lang)) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        var t = texts(account, lang);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("username", p.get("username"));
        out.put("lang", lang);
        out.put("primaryLang", primary);
        out.put("langs", langs);
        out.put("field", p.get("field"));
        out.put("accent", p.get("accent"));
        out.putAll(t);
        out.put("avatar", p.get("avatar_file_id"));
        out.put("cover", p.get("cover_file_id"));
        out.put("og", p.get("og_file_id"));
        Map<String, Object> contact = new LinkedHashMap<>();
        if (Boolean.TRUE.equals(p.get("show_email")) && !String.valueOf(p.get("contact_email")).isBlank()) contact.put("email", p.get("contact_email"));
        if (Boolean.TRUE.equals(p.get("show_phone")) && !String.valueOf(p.get("phone")).isBlank()) contact.put("phone", p.get("phone"));
        if (Boolean.TRUE.equals(p.get("show_whatsapp")) && !String.valueOf(p.get("whatsapp")).isBlank()) contact.put("whatsapp", p.get("whatsapp"));
        if (!String.valueOf(p.get("website")).isBlank()) contact.put("website", p.get("website"));
        out.put("contact", contact);
        out.put("links", Rows.jsonList(p.get("links")));
        var all = sections.all(account, lang);
        @SuppressWarnings("unchecked") List<Map<String, Object>> extras = (List<Map<String, Object>>) all.get("extras");
        Map<String, Object> sec = new LinkedHashMap<>();
        sec.put("experience", all.get("experience"));
        sec.put("education", all.get("education"));
        sec.put("skills", all.get("skills"));
        sec.put("certificates", all.get("certificates"));
        sec.put("languages", all.get("languages"));
        // a certificate's uploaded file stays private: only its public details are shown
        for (var c : (List<Map<String, Object>>) sec.get("certificates")) c.remove("fileId");
        sec.put("projects", all.get("projects"));
        for (String kind : List.of("award", "publication", "volunteering", "conference", "membership", "reference", "testimonial"))
            sec.put(switch (kind) { case "award" -> "awards"; case "publication" -> "publications"; case "membership" -> "memberships"; case "conference" -> "conferences"; case "reference" -> "references"; case "testimonial" -> "testimonials"; default -> "volunteering"; },
                    extras.stream().filter(e -> kind.equals(e.get("kind"))).toList());
        List<Object> hidden = Rows.jsonList(p.get("hidden_sections"));
        List<String> order = new ArrayList<>();
        for (String k : orderOf(Rows.jsonList(p.get("section_order")))) {
            if (hidden.contains(k)) continue;
            Object v = sec.get(k);
            if (v instanceof List<?> l && !l.isEmpty()) order.add(k);
        }
        out.put("sections", sec);
        out.put("order", order);
        out.put("hasCv", p.get("public_cv_id") != null);
        out.put("publishedAt", p.get("published_at"));
        out.put("updatedAt", p.get("updated_at"));
        return out;
    }

    /** Published public profiles for the sitemap: address, enabled languages, last change. */
    public List<Map<String, Object>> sitemap() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : jdbc.sql("SELECT username, primary_lang, langs, updated_at FROM resume.profiles WHERE published AND visibility = 'PUBLIC' ORDER BY updated_at DESC LIMIT 5000").query().listOfRows()) {
            out.add(Map.of("username", r.get("username"), "primaryLang", r.get("primary_lang"), "langs", List.of(String.valueOf(r.get("langs")).split(",")), "updatedAt", ((java.sql.Timestamp) r.get("updated_at")).toInstant().toString()));
        }
        return out;
    }

    /** One real visit: counted once per visitor address and profile per half hour, only for public profiles. */
    @Transactional
    public void recordView(String username, String ip) {
        String u = username == null ? "" : username.toLowerCase(java.util.Locale.ROOT);
        if (!RV.USERNAME.matcher(u).matches()) return;
        if (!limiter.tryAcquire("rs-view|" + ip + "|" + u, 1, Duration.ofMinutes(30))) return;
        jdbc.sql("""
                INSERT INTO resume.profile_views (account_id, day, views) SELECT account_id, current_date, 1 FROM resume.profiles WHERE lower(username) = :u AND published AND visibility = 'PUBLIC'
                ON CONFLICT (account_id, day) DO UPDATE SET views = resume.profile_views.views + 1
                """).param("u", u).update();
    }

    /** The CV the owner chose to share, only while the website is published and public. Anything else is "not found". */
    public UUID[] publicCv(String username) {
        var r = jdbc.sql("SELECT account_id, public_cv_id FROM resume.profiles WHERE lower(username) = :u AND published AND visibility = 'PUBLIC' AND public_cv_id IS NOT NULL").param("u", username == null ? "" : username.toLowerCase(java.util.Locale.ROOT)).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found"));
        return new UUID[] {(UUID) r.get("account_id"), (UUID) r.get("public_cv_id")};
    }

    /** Main language of a published, public profile (the web app sets the page's lang and dir from it); anything else is "not found". */
    public String publicLang(String username) {
        return jdbc.sql("SELECT primary_lang FROM resume.profiles WHERE lower(username) = :u AND published AND visibility = 'PUBLIC'").param("u", username == null ? "" : username.toLowerCase(java.util.Locale.ROOT)).query(String.class).optional()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found"));
    }
}
