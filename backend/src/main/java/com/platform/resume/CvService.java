package com.platform.resume;

import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A person can keep many CVs. Each one picks a template and a language, chooses and orders its sections, and may carry its own edits (overrides): the master
 * profile is only read, so editing a CV for one job never changes the profile or another CV. {@link #model} merges the two into what the PDF prints.
 */
@Service
public class CvService {
    static final Set<String> TEMPLATES = Set.of("executive", "modern", "ats", "technical", "creative");
    static final List<String> SECTIONS = List.of("summary", "experience", "education", "skills", "projects", "certificates", "languages", "awards", "publications", "volunteering", "conferences", "memberships", "references");
    private static final Map<String, List<String>> DEFAULT_ORDER = Map.of(
            "executive", List.of("summary", "experience", "education", "skills", "certificates", "languages", "projects"),
            "modern", List.of("summary", "experience", "education", "projects", "skills", "languages", "certificates"),
            "ats", List.of("summary", "experience", "education", "skills", "projects", "certificates", "languages"),
            "technical", List.of("summary", "skills", "experience", "projects", "education", "certificates", "languages"),
            "creative", List.of("summary", "projects", "experience", "skills", "education", "certificates", "languages"));
    private static final int MAX_CVS = 25;

    private final JdbcClient jdbc;
    private final ResumeProfiles profiles;
    private final ResumeSections sections;
    private final ResumeFiles files;
    private final ResumeAccounts accounts;

    public CvService(JdbcClient jdbc, ResumeProfiles profiles, ResumeSections sections, ResumeFiles files, ResumeAccounts accounts) {
        this.jdbc = jdbc;
        this.profiles = profiles;
        this.sections = sections;
        this.files = files;
        this.accounts = accounts;
    }

    // ---- CRUD --------------------------------------------------------------------------------------------------------------------------

    static String defaultSections(String template) {
        List<String> order = new ArrayList<>(DEFAULT_ORDER.getOrDefault(template, DEFAULT_ORDER.get("modern")));
        for (String s : SECTIONS) if (!order.contains(s)) order.add(s);
        StringBuilder b = new StringBuilder("[");
        for (int i = 0; i < order.size(); i++) {
            if (i > 0) b.append(',');
            boolean visible = DEFAULT_ORDER.get(template == null ? "modern" : template).contains(order.get(i));
            b.append("{\"key\":\"").append(order.get(i)).append("\",\"visible\":").append(visible).append('}');
        }
        return b.append(']').toString();
    }

    private Map<String, Object> shape(Map<String, Object> r) {
        Map<String, Object> out = new LinkedHashMap<>(Rows.camel(Map.of("id", r.get("id"), "name", r.get("name"), "lang", r.get("lang"), "template", r.get("template"), "created_at", r.get("created_at"), "updated_at", r.get("updated_at"))));
        out.put("accent", r.get("accent"));
        out.put("sections", Rows.jsonList(r.get("sections")));
        out.put("overrides", Rows.json(r.get("overrides")));
        return out;
    }

    public List<Map<String, Object>> list(UUID account) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : jdbc.sql("SELECT id, name, lang, template, accent, sections::text AS sections, overrides::text AS overrides, created_at, updated_at FROM resume.cvs WHERE account_id = :a ORDER BY updated_at DESC LIMIT 100").param("a", account).query().listOfRows()) {
            Map<String, Object> m = shape(r);
            m.remove("sections");
            m.remove("overrides");
            out.add(m);
        }
        return out;
    }

    private Map<String, Object> row(UUID account, UUID id) {
        return jdbc.sql("SELECT id, name, lang, template, accent, sections::text AS sections, overrides::text AS overrides, created_at, updated_at FROM resume.cvs WHERE id = :i AND account_id = :a").param("i", id).param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "CV not found"));
    }

    public Map<String, Object> get(UUID account, UUID id) { return shape(row(account, id)); }

    @Transactional
    public Map<String, Object> create(UUID account, Map<String, Object> body) {
        if (jdbc.sql("SELECT count(*) FROM resume.cvs WHERE account_id = :a").param("a", account).query(Long.class).single() >= MAX_CVS) throw BusinessException.conflict("LIMIT_REACHED", "You reached the limit of CVs").with("max", MAX_CVS);
        String template = String.valueOf(body.getOrDefault("template", "modern"));
        if (!TEMPLATES.contains(template)) throw RV.bad("template", "invalid");
        var s = profiles.settings(account);
        String lang = body.get("lang") == null ? (String) s.get("primaryLang") : RV.lang(body.get("lang"), "lang");
        String name = RV.str(body.get("name"), "name", 120, false);
        if (name.isEmpty()) name = ("ar".equals(lang) ? "سيرتي الذاتية" : "My CV");
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO resume.cvs (id, account_id, name, lang, template, sections, overrides) VALUES (:i, :a, :n, :l, :t, CAST(:s AS jsonb), '{}'::jsonb)")
                .param("i", id).param("a", account).param("n", name).param("l", lang).param("t", template).param("s", defaultSections(template)).update();
        return get(account, id);
    }

    @Transactional
    public Map<String, Object> update(UUID account, UUID id, Map<String, Object> body) {
        var cur = get(account, id);
        String name = body.containsKey("name") ? RV.str(body.get("name"), "name", 120, true) : (String) cur.get("name");
        String lang = body.containsKey("lang") ? RV.lang(body.get("lang"), "lang") : (String) cur.get("lang");
        String template = body.containsKey("template") ? String.valueOf(body.get("template")) : (String) cur.get("template");
        if (!TEMPLATES.contains(template)) throw RV.bad("template", "invalid");
        String accent = body.containsKey("accent") ? RV.hexColor(body.get("accent"), "accent") : (String) cur.get("accent");
        String secJson = body.containsKey("sections") ? sectionsJson(body.get("sections")) : null;
        String ovJson = body.containsKey("overrides") ? overridesJson(body.get("overrides")) : null;
        jdbc.sql("""
                UPDATE resume.cvs SET name = :n, lang = :l, template = :t, accent = :ac, sections = coalesce(CAST(:s AS jsonb), sections), overrides = coalesce(CAST(:o AS jsonb), overrides), updated_at = now()
                WHERE id = :i AND account_id = :a
                """).param("n", name).param("l", lang).param("t", template).param("ac", accent).param("s", secJson).param("o", ovJson).param("i", id).param("a", account).update();
        return get(account, id);
    }

    @Transactional
    public Map<String, Object> duplicate(UUID account, UUID id) {
        if (jdbc.sql("SELECT count(*) FROM resume.cvs WHERE account_id = :a").param("a", account).query(Long.class).single() >= MAX_CVS) throw BusinessException.conflict("LIMIT_REACHED", "You reached the limit of CVs").with("max", MAX_CVS);
        var cur = get(account, id);
        UUID n = UUID.randomUUID();
        String name = (String) cur.get("name");
        String copy = "ar".equals(cur.get("lang")) ? " (نسخة)" : " (copy)";
        if (name.length() + copy.length() > 120) name = name.substring(0, 120 - copy.length());
        jdbc.sql("INSERT INTO resume.cvs (id, account_id, name, lang, template, accent, sections, overrides) SELECT :n, account_id, :nm, lang, template, accent, sections, overrides FROM resume.cvs WHERE id = :i AND account_id = :a")
                .param("n", n).param("nm", name + copy).param("i", id).param("a", account).update();
        return get(account, n);
    }

    @Transactional
    public void delete(UUID account, UUID id) {
        if (jdbc.sql("DELETE FROM resume.cvs WHERE id = :i AND account_id = :a").param("i", id).param("a", account).update() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "CV not found");
    }

    // ---- validation of the free-form parts ---------------------------------------------------------------------------------------------------

    private static String sectionsJson(Object o) {
        if (!(o instanceof List<?> l) || l.size() > 30) throw RV.bad("sections", "invalid");
        List<String> seen = new ArrayList<>();
        StringBuilder b = new StringBuilder("[");
        for (Object x : l) {
            if (!(x instanceof Map<?, ?> m)) throw RV.bad("sections", "invalid");
            String key = String.valueOf(m.get("key"));
            if (!SECTIONS.contains(key) || seen.contains(key)) throw RV.bad("sections", "invalid");
            seen.add(key);
            if (b.length() > 1) b.append(',');
            b.append("{\"key\":\"").append(key).append("\",\"visible\":").append(RV.bool(m.get("visible"))).append('}');
        }
        for (String s : SECTIONS) if (!seen.contains(s)) { if (b.length() > 1) b.append(','); b.append("{\"key\":\"").append(s).append("\",\"visible\":false}"); }
        return b.append(']').toString();
    }

    private static String q(String s) { return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "").replace("\t", " ") + "\""; }

    private static String arr(List<String> l) { StringBuilder b = new StringBuilder("["); for (int i = 0; i < l.size(); i++) { if (i > 0) b.append(','); b.append(q(l.get(i))); } return b.append(']').toString(); }

    private static final Map<String, List<String>> EDITABLE = Map.of("experience", List.of("position", "company", "description", "bullets", "technologies"), "projects", List.of("name", "description", "bullets", "technologies"), "education", List.of("description"));

    @SuppressWarnings("unchecked")
    static String overridesJson(Object o) {
        if (!(o instanceof Map<?, ?> m0)) throw RV.bad("overrides", "invalid");
        Map<String, Object> m = (Map<String, Object>) m0;
        List<String> parts = new ArrayList<>();
        if (m.get("headline") instanceof String s && !s.isBlank()) parts.add("\"headline\":" + q(RV.str(s, "headline", 160, false)));
        if (m.get("summary") instanceof String s && !s.isBlank()) parts.add("\"summary\":" + q(RV.text(s, "summary", 4000, false, true)));
        parts.add("\"photo\":" + RV.bool(m.get("photo")));
        if (m.get("contact") instanceof Map<?, ?> c) {
            StringBuilder b = new StringBuilder("{");
            for (String k : List.of("email", "phone", "location", "links")) { if (b.length() > 1) b.append(','); b.append('"').append(k).append("\":").append(!c.containsKey(k) || RV.bool(c.get(k))); }
            parts.add("\"contact\":" + b.append('}'));
        }
        if (m.get("hidden") instanceof Map<?, ?> h) {
            StringBuilder b = new StringBuilder("{");
            for (var e : h.entrySet()) {
                String sec = String.valueOf(e.getKey());
                if (!EDITABLE.containsKey(sec) && !sec.equals("skills") && !sec.equals("certificates") && !sec.equals("languages") && !sec.equals("extras")) continue;
                if (!(e.getValue() instanceof List<?> ids) || ids.size() > 200) throw RV.bad("overrides", "invalid");
                List<String> ok = new ArrayList<>();
                for (Object id : ids) { try { ok.add(UUID.fromString(String.valueOf(id)).toString()); } catch (IllegalArgumentException ex) { throw RV.bad("overrides", "invalid"); } }
                if (b.length() > 1) b.append(',');
                b.append(q(sec)).append(':').append(arr(ok));
            }
            parts.add("\"hidden\":" + b.append('}'));
        }
        if (m.get("edits") instanceof Map<?, ?> ed) {
            StringBuilder b = new StringBuilder("{");
            for (var e : ed.entrySet()) {
                String sec = String.valueOf(e.getKey());
                List<String> allowed = EDITABLE.get(sec);
                if (allowed == null || !(e.getValue() instanceof Map<?, ?> byId) || byId.size() > 100) continue;
                StringBuilder sb = new StringBuilder("{");
                for (var ie : byId.entrySet()) {
                    String id;
                    try { id = UUID.fromString(String.valueOf(ie.getKey())).toString(); } catch (IllegalArgumentException ex) { throw RV.bad("overrides", "invalid"); }
                    if (!(ie.getValue() instanceof Map<?, ?> fields)) continue;
                    StringBuilder fb = new StringBuilder("{");
                    for (String f : allowed) {
                        if (!fields.containsKey(f) || fields.get(f) == null) continue;
                        if (fb.length() > 1) fb.append(',');
                        if (f.equals("bullets") || f.equals("technologies")) fb.append(q(f)).append(':').append(arr(RV.lines(fields.get(f), "overrides", 30, 400)));
                        else fb.append(q(f)).append(':').append(q(RV.text(fields.get(f), "overrides", f.equals("description") ? 3000 : 150, false, true)));
                    }
                    if (fb.length() > 1) { if (sb.length() > 1) sb.append(','); sb.append(q(id)).append(':').append(fb).append('}'); }
                }
                if (sb.length() > 1) { if (b.length() > 1) b.append(','); b.append(q(sec)).append(':').append(sb).append('}'); }
            }
            parts.add("\"edits\":" + b.append('}'));
        }
        if (m.get("extraSkills") instanceof List<?> es) {
            StringBuilder b = new StringBuilder("[");
            int n = 0;
            for (Object x : es) {
                if (!(x instanceof Map<?, ?> sk) || n >= 30) continue;
                String name = RV.str(sk.get("name"), "overrides", 80, false);
                if (name.isEmpty()) continue;
                if (n++ > 0) b.append(',');
                b.append("{\"name\":").append(q(name)).append(",\"category\":").append(q(RV.str(sk.get("category"), "overrides", 60, false))).append('}');
            }
            parts.add("\"extraSkills\":" + b.append(']'));
        }
        return "{" + String.join(",", parts) + "}";
    }

    // ---- the printable model --------------------------------------------------------------------------------------------------------------------

    @SuppressWarnings("unchecked")
    public CvModel model(UUID account, UUID cvId) {
        var cv = get(account, cvId);
        String lang = (String) cv.get("lang");
        String template = (String) cv.get("template");
        Map<String, Object> ov = (Map<String, Object>) cv.get("overrides");
        Map<String, Object> contactOv = ov.get("contact") instanceof Map<?, ?> c ? (Map<String, Object>) c : Map.of();
        var s = profiles.settings(account);
        var t = profiles.texts(account, lang);
        var all = sections.all(account, lang);
        Map<String, Object> hidden = ov.get("hidden") instanceof Map<?, ?> h ? (Map<String, Object>) h : Map.of();
        Map<String, Object> edits = ov.get("edits") instanceof Map<?, ?> e ? (Map<String, Object>) e : Map.of();

        String name = str(t.get("fullName"));
        if (name.isBlank()) name = (String) accounts.account(account).get("fullName");
        String headline = ov.get("headline") instanceof String h ? h : str(t.get("headline"));
        String summary = ov.get("summary") instanceof String h ? h : str(t.get("summary"));
        boolean showEmail = !contactOv.containsKey("email") || Boolean.TRUE.equals(contactOv.get("email"));
        boolean showPhone = !contactOv.containsKey("phone") || Boolean.TRUE.equals(contactOv.get("phone"));
        boolean showLoc = !contactOv.containsKey("location") || Boolean.TRUE.equals(contactOv.get("location"));
        boolean showLinks = !contactOv.containsKey("links") || Boolean.TRUE.equals(contactOv.get("links"));
        String email = str(s.get("contactEmail"));
        if (email.isBlank()) email = (String) accounts.account(account).get("email");
        List<CvModel.Link> links = new ArrayList<>();
        if (showLinks) {
            for (Object o : (List<?>) s.get("links")) { Map<String, Object> l = (Map<String, Object>) o; links.add(new CvModel.Link(str(l.get("kind")), str(l.get("url")))); }
            if (!str(s.get("website")).isBlank()) links.add(new CvModel.Link("website", str(s.get("website"))));
        }

        List<CvModel.Exp> exp = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("experience")) {
            String id = String.valueOf(e.get("id"));
            if (isHidden(hidden, "experience", id)) continue;
            Map<String, Object> ed = edit(edits, "experience", id);
            List<String> bullets = ed.get("bullets") instanceof List<?> l ? (List<String>) l : combine((List<String>) e.get("responsibilities"), (List<String>) e.get("achievements"), str(e.get("results")));
            exp.add(new CvModel.Exp(pick(ed, "position", e.get("position")), pick(ed, "company", e.get("company")), str(e.get("location")), typeLabel(str(e.get("employmentType")), lang), date(e.get("startDate")), date(e.get("endDate")), Boolean.TRUE.equals(e.get("current")),
                    pick(ed, "description", e.get("description")), bullets, ed.get("technologies") instanceof List<?> l ? (List<String>) l : (List<String>) e.get("technologies")));
        }
        List<CvModel.Edu> edu = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("education")) {
            String id = String.valueOf(e.get("id"));
            if (isHidden(hidden, "education", id)) continue;
            Map<String, Object> ed = edit(edits, "education", id);
            edu.add(new CvModel.Edu(str(e.get("institution")), str(e.get("degree")), str(e.get("fieldOfStudy")), str(e.get("grade")), date(e.get("startDate")), date(e.get("endDate")), pick(ed, "description", e.get("description")), (List<String>) e.get("achievements")));
        }
        List<CvModel.Skill> skills = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("skills")) {
            if (isHidden(hidden, "skills", String.valueOf(e.get("id")))) continue;
            skills.add(new CvModel.Skill(str(e.get("name")), str(e.get("category")), e.get("level") instanceof Number n ? n.intValue() : 3, Boolean.TRUE.equals(e.get("primary"))));
        }
        if (ov.get("extraSkills") instanceof List<?> es) for (Object o : es) { Map<String, Object> sk = (Map<String, Object>) o; skills.add(new CvModel.Skill(str(sk.get("name")), str(sk.get("category")), 3, false)); }
        skills.sort((a, b) -> Boolean.compare(b.primary(), a.primary()));
        List<CvModel.Proj> projs = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("projects")) {
            String id = String.valueOf(e.get("id"));
            if (isHidden(hidden, "projects", id)) continue;
            Map<String, Object> ed = edit(edits, "projects", id);
            projs.add(new CvModel.Proj(pick(ed, "name", e.get("name")), str(e.get("role")), str(e.get("client")), pick(ed, "description", e.get("description")), ed.get("bullets") instanceof List<?> l ? (List<String>) l : (List<String>) e.get("achievements"),
                    ed.get("technologies") instanceof List<?> l ? (List<String>) l : (List<String>) e.get("technologies"), date(e.get("startDate")), date(e.get("endDate")), str(e.get("demoUrl")), str(e.get("repoUrl"))));
        }
        List<CvModel.Cert> certs = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("certificates")) if (!isHidden(hidden, "certificates", String.valueOf(e.get("id")))) certs.add(new CvModel.Cert(str(e.get("name")), str(e.get("issuer")), date(e.get("issueDate")), str(e.get("credentialUrl"))));
        List<CvModel.Lng> langs = new ArrayList<>();
        for (var e : (List<Map<String, Object>>) all.get("languages")) if (!isHidden(hidden, "languages", String.valueOf(e.get("id")))) langs.add(new CvModel.Lng(str(e.get("name")), str(e.get("level"))));
        Map<String, List<CvModel.Extra>> extras = new LinkedHashMap<>();
        Map<String, String> kindKey = Map.of("award", "awards", "publication", "publications", "volunteering", "volunteering", "conference", "conferences", "membership", "memberships", "reference", "references");
        for (var e : (List<Map<String, Object>>) all.get("extras")) {
            String key = kindKey.get(str(e.get("kind")));
            if (key == null || isHidden(hidden, "extras", String.valueOf(e.get("id")))) continue;
            extras.computeIfAbsent(key, k -> new ArrayList<>()).add(new CvModel.Extra(str(e.get("title")), str(e.get("organization")), date(e.get("eventDate")), str(e.get("description")), str(e.get("url"))));
        }

        List<String> order = new ArrayList<>();
        for (Object o : (List<?>) cv.get("sections")) {
            Map<String, Object> sec = (Map<String, Object>) o;
            if (!Boolean.TRUE.equals(sec.get("visible"))) continue;
            String key = (String) sec.get("key");
            boolean has = switch (key) {
                case "summary" -> !summary.isBlank();
                case "experience" -> !exp.isEmpty();
                case "education" -> !edu.isEmpty();
                case "skills" -> !skills.isEmpty();
                case "projects" -> !projs.isEmpty();
                case "certificates" -> !certs.isEmpty();
                case "languages" -> !langs.isEmpty();
                default -> extras.containsKey(key);
            };
            if (has) order.add(key);
        }
        byte[] photo = null;
        if (Boolean.TRUE.equals(ov.get("photo")) && !"ats".equals(template) && s.get("avatarFileId") != null) {
            try { photo = files.ownerContent(account, (UUID) s.get("avatarFileId"), "medium").data(); } catch (RuntimeException e) { photo = null; }
        }
        String accent = (String) cv.get("accent");
        return new CvModel(lang, template, accent, name, headline, showEmail ? email : "", showPhone ? str(s.get("phone")) : "", showLoc ? str(t.get("location")) : "", links, summary, exp, edu, skills, projs, certs, langs, extras, order, photo);
    }

    private static String str(Object o) { return o == null ? "" : o.toString(); }

    private static LocalDate date(Object o) { return o == null || o.toString().isBlank() ? null : LocalDate.parse(o.toString()); }

    private static boolean isHidden(Map<String, Object> hidden, String section, String id) { return hidden.get(section) instanceof List<?> l && l.contains(id); }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> edit(Map<String, Object> edits, String section, String id) {
        return edits.get(section) instanceof Map<?, ?> m && m.get(id) instanceof Map<?, ?> f ? (Map<String, Object>) f : Map.of();
    }

    private static String pick(Map<String, Object> ed, String key, Object fallback) { return ed.get(key) instanceof String s ? s : str(fallback); }

    private static List<String> combine(List<String> a, List<String> b, String results) {
        List<String> out = new ArrayList<>(a);
        out.addAll(b);
        if (!results.isBlank()) out.add(results);
        return out;
    }

    private static String typeLabel(String t, String lang) {
        if (t.isBlank()) return "";
        boolean ar = "ar".equals(lang);
        return switch (t) {
            case "full-time" -> ar ? "دوام كامل" : "Full-time";
            case "part-time" -> ar ? "دوام جزئي" : "Part-time";
            case "contract" -> ar ? "عقد" : "Contract";
            case "freelance" -> ar ? "عمل حر" : "Freelance";
            case "internship" -> ar ? "تدريب" : "Internship";
            case "self-employed" -> ar ? "عمل لحسابي" : "Self-employed";
            case "volunteer" -> ar ? "تطوع" : "Volunteer";
            default -> t;
        };
    }

    /** JSON of a CV's overrides read by tests and the ATS "accept suggestion" action. */
    @SuppressWarnings("unchecked")
    Map<String, Object> overridesOf(UUID account, UUID id) { return (Map<String, Object>) get(account, id).get("overrides"); }

    /** Adds a skill the person confirms they really have to one CV only (never to the master profile). */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> addSkillToCv(UUID account, UUID id, Map<String, Object> body) {
        String name = RV.str(body.get("name"), "name", 80, true);
        if (!RV.bool(body.get("confirm"))) throw RV.bad("confirm", "required");
        Map<String, Object> ov = new LinkedHashMap<>(overridesOf(account, id));
        List<Map<String, Object>> extra = new ArrayList<>(ov.get("extraSkills") instanceof List<?> l ? (List<Map<String, Object>>) l : List.of());
        if (extra.stream().noneMatch(x -> name.equalsIgnoreCase(str(x.get("name"))))) extra.add(Map.of("name", name, "category", RV.str(body.get("category"), "category", 60, false)));
        ov.put("extraSkills", extra);
        return update(account, id, Map.of("overrides", ov));
    }

    static Map<String, Object> parseJson(String s) { return JsonParserFactory.getJsonParser().parseMap(s); }
}
