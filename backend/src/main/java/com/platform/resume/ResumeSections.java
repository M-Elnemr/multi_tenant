package com.platform.resume;

import com.platform.shared.BusinessException;
import java.sql.Array;
import java.sql.Date;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The repeating parts of a profile (experience, education, skills, certificates, projects, languages, extras) share one table-driven implementation:
 * each section lists its columns once, with their type and limits, and create/update/delete/reorder are generated from that list. Only listed columns can
 * ever be written, every query is scoped to the signed-in account, and a row id from another account behaves like a missing row.
 */
@Service
public class ResumeSections {
    /** s=short text, x=long text, u=url, d=date, b=boolean, i=small int, a=list of lines, f=file id, e=one of a fixed set */
    private record Col(String key, String column, char type, int max, boolean required, Set<String> options, int min) {
        static Col s(String k, String c, int max, boolean req) { return new Col(k, c, 's', max, req, null, 0); }
        static Col x(String k, String c, int max) { return new Col(k, c, 'x', max, false, null, 0); }
        static Col of(String k, String c, char t) { return new Col(k, c, t, 0, false, null, 0); }
        static Col i(String k, String c, int min, int max, boolean req) { return new Col(k, c, 'i', max, req, null, min); }
        static Col e(String k, String c, boolean req, String... opts) { return new Col(k, c, 'e', 0, req, Set.of(opts), 0); }
    }

    private record Def(String table, int maxRows, List<Col> cols) {}

    static final Map<String, Def> DEFS = Map.of(
            "experience", new Def("resume.experiences", 40, List.of(Col.s("company", "company", 150, true), Col.s("position", "position", 150, true),
                    Col.e("employmentType", "employment_type", false, "", "full-time", "part-time", "contract", "freelance", "internship", "self-employed", "volunteer"),
                    Col.s("location", "location", 150, false), Col.of("startDate", "start_date", 'd'), Col.of("endDate", "end_date", 'd'), Col.of("current", "is_current", 'b'),
                    Col.x("description", "description", 3000), Col.of("responsibilities", "responsibilities", 'a'), Col.of("achievements", "achievements", 'a'), Col.of("technologies", "technologies", 'a'), Col.x("results", "results", 1000))),
            "education", new Def("resume.educations", 20, List.of(Col.s("institution", "institution", 200, true), Col.s("degree", "degree", 150, false), Col.s("fieldOfStudy", "field_of_study", 150, false),
                    Col.s("grade", "grade", 40, false), Col.of("startDate", "start_date", 'd'), Col.of("endDate", "end_date", 'd'), Col.x("description", "description", 2000), Col.of("achievements", "achievements", 'a'))),
            "skills", new Def("resume.skills", 80, List.of(Col.s("name", "name", 80, true), Col.s("category", "category", 60, false), Col.i("level", "level", 1, 5, false), Col.i("years", "years", 0, 60, false), Col.of("primary", "is_primary", 'b'))),
            "certificates", new Def("resume.certificates", 40, List.of(Col.s("name", "name", 200, true), Col.s("issuer", "issuer", 150, false), Col.of("issueDate", "issue_date", 'd'), Col.of("expiryDate", "expiry_date", 'd'),
                    Col.s("credentialId", "credential_id", 120, false), Col.of("credentialUrl", "credential_url", 'u'), Col.of("fileId", "file_id", 'f'))),
            "projects", new Def("resume.projects", 40, List.of(Col.s("name", "name", 160, true), Col.x("description", "description", 4000), Col.s("role", "role", 150, false), Col.of("technologies", "technologies", 'a'),
                    Col.of("startDate", "start_date", 'd'), Col.of("endDate", "end_date", 'd'), Col.s("client", "client", 150, false), Col.of("demoUrl", "demo_url", 'u'), Col.of("repoUrl", "repo_url", 'u'),
                    Col.of("achievements", "achievements", 'a'), Col.of("featured", "featured", 'b'))),
            "languages", new Def("resume.languages", 12, List.of(Col.s("name", "name", 60, true), Col.e("level", "level", false, "native", "fluent", "professional", "intermediate", "basic"))),
            "extras", new Def("resume.extras", 60, List.of(Col.e("kind", "kind", true, "award", "publication", "volunteering", "conference", "membership", "reference", "testimonial"),
                    Col.s("title", "title", 200, true), Col.s("organization", "organization", 150, false), Col.of("eventDate", "event_date", 'd'), Col.x("description", "description", 2000), Col.of("url", "url", 'u'))));

    private final JdbcClient jdbc;
    private final ResumeFiles files;

    public ResumeSections(JdbcClient jdbc, ResumeFiles files) {
        this.jdbc = jdbc;
        this.files = files;
    }

    private void touch(UUID account) { jdbc.sql("UPDATE resume.profiles SET updated_at = now() WHERE account_id = :a").param("a", account).update(); }

    private Def def(String section) {
        Def d = DEFS.get(section);
        if (d == null) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Unknown section");
        return d;
    }

    private static String selectList(Def d) {
        StringBuilder b = new StringBuilder("id, lang, sort");
        for (Col c : d.cols) b.append(", ").append(c.column);
        return b.toString();
    }

    private static Object outValue(Col c, Object v) {
        if (v == null) return c.type == 'a' ? List.of() : c.type == 'b' ? Boolean.FALSE : c.type == 's' || c.type == 'x' || c.type == 'u' ? "" : null;
        if (v instanceof Date d) return d.toLocalDate().toString();
        if (v instanceof Array a) {
            try { Object[] arr = (Object[]) a.getArray(); List<String> out = new ArrayList<>(); for (Object o : arr) out.add(String.valueOf(o)); return out; } catch (SQLException e) { return List.of(); }
        }
        return v;
    }

    private static Map<String, Object> shape(Def d, Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", row.get("id"));
        out.put("lang", row.get("lang"));
        out.put("sort", row.get("sort"));
        for (Col c : d.cols) out.put(c.key, outValue(c, row.get(c.column)));
        return out;
    }

    public List<Map<String, Object>> list(UUID account, String section, String lang) {
        Def d = def(section);
        String l = RV.lang(lang, "lang");
        List<Map<String, Object>> out = new ArrayList<>();
        for (var r : jdbc.sql("SELECT " + selectList(d) + " FROM " + d.table + " WHERE account_id = :a AND lang = :l ORDER BY sort, id").param("a", account).param("l", l).query().listOfRows()) out.add(shape(d, r));
        if (section.equals("projects")) attachImages(account, out);
        return out;
    }

    private void attachImages(UUID account, List<Map<String, Object>> projects) {
        if (projects.isEmpty()) return;
        Map<Object, List<Map<String, Object>>> byProject = new LinkedHashMap<>();
        for (var r : jdbc.sql("""
                SELECT pi.project_id, pi.file_id, pi.caption FROM resume.project_images pi JOIN resume.projects p ON p.id = pi.project_id
                WHERE p.account_id = :a ORDER BY pi.sort, pi.file_id
                """).param("a", account).query().listOfRows())
            byProject.computeIfAbsent(r.get("project_id"), k -> new ArrayList<>()).add(Map.of("id", r.get("file_id"), "caption", r.get("caption")));
        for (var p : projects) p.put("images", byProject.getOrDefault(p.get("id"), List.of()));
    }

    /** Every section of one language in one answer (the dashboard and the CV builder read this). */
    public Map<String, Object> all(UUID account, String lang) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String s : List.of("experience", "education", "skills", "certificates", "projects", "languages", "extras")) out.put(s, list(account, s, lang));
        return out;
    }

    private Object coerce(UUID account, Col c, Map<String, Object> body, boolean present) {
        Object raw = body.get(c.key);
        return switch (c.type) {
            case 's' -> RV.str(raw, c.key, c.max, c.required);
            case 'x' -> RV.text(raw, c.key, c.max, c.required, true);
            case 'u' -> RV.url(raw, c.key);
            case 'd' -> RV.date(raw, c.key);
            case 'b' -> RV.bool(raw);
            case 'i' -> RV.integer(raw, c.key, c.min, c.max, c.required);
            case 'a' -> RV.lines(raw, c.key, 25, 400);
            case 'e' -> {
                String v = raw == null ? "" : String.valueOf(raw);
                if (v.isEmpty() && c.required) throw RV.bad(c.key, "required");
                if (!c.options.contains(v)) throw RV.bad(c.key, "invalid");
                yield v;
            }
            case 'f' -> {
                if (raw == null || raw.toString().isBlank()) yield null;
                UUID f;
                try { f = UUID.fromString(raw.toString()); } catch (IllegalArgumentException e) { throw RV.bad(c.key, "invalid"); }
                if (!files.owns(account, f, ResumeFiles.DOC_KINDS)) throw RV.bad(c.key, "invalid");
                yield f;
            }
            default -> throw new IllegalStateException();
        };
    }

    @SuppressWarnings("unchecked")
    private static List<String> toStrings(Object v) { return (List<String>) v; }

    private void checkRange(Map<String, Object> vals) {
        Object s = vals.get("start_date"), e = vals.get("end_date");
        if (s instanceof java.time.LocalDate a && e instanceof java.time.LocalDate b && b.isBefore(a)) throw RV.bad("endDate", "end_before_start");
    }

    private void bind(JdbcClient.StatementSpec spec, Def d, Map<String, Object> vals) {
        for (Col c : d.cols) {
            if (!vals.containsKey(c.column)) continue;
            Object v = vals.get(c.column);
            if (c.type == 'a') spec.param(c.column, String.join("\u0001", toStrings(v)));
            else if (c.type == 'd') spec.param(c.column, v == null ? null : Date.valueOf((java.time.LocalDate) v));
            else spec.param(c.column, v);
        }
    }

    private static String valueExpr(Col c) { return c.type == 'a' ? "string_to_array(:" + c.column + ", chr(1))" : ":" + c.column; }

    @Transactional
    public Map<String, Object> create(UUID account, String section, Map<String, Object> body) {
        Def d = def(section);
        String lang = RV.lang(body.get("lang"), "lang");
        enabledLang(account, lang);
        if (jdbc.sql("SELECT count(*) FROM " + d.table + " WHERE account_id = :a AND lang = :l").param("a", account).param("l", lang).query(Long.class).single() >= d.maxRows)
            throw BusinessException.conflict("LIMIT_REACHED", "This section is full").with("max", d.maxRows);
        Map<String, Object> vals = new LinkedHashMap<>();
        for (Col c : d.cols) vals.put(c.column, coerce(account, c, body, true));
        if (Boolean.TRUE.equals(vals.get("is_current"))) vals.put("end_date", null);
        checkRange(vals);
        UUID id = UUID.randomUUID();
        StringBuilder cols = new StringBuilder("id, account_id, lang, sort"), vs = new StringBuilder(":id, :a, :l, (SELECT coalesce(max(sort), -1) + 1 FROM " + d.table + " WHERE account_id = :a AND lang = :l)");
        for (Col c : d.cols) { cols.append(", ").append(c.column); vs.append(", ").append(valueExpr(c)); }
        var spec = jdbc.sql("INSERT INTO " + d.table + " (" + cols + ") VALUES (" + vs + ")").param("id", id).param("a", account).param("l", lang);
        bind(spec, d, vals);
        spec.update();
        touch(account);
        return get(account, section, id);
    }

    @Transactional
    public Map<String, Object> update(UUID account, String section, UUID id, Map<String, Object> body) {
        Def d = def(section);
        var existing = get(account, section, id);
        Map<String, Object> merged = new LinkedHashMap<>(existing);
        for (Col c : d.cols) if (body.containsKey(c.key)) merged.put(c.key, body.get(c.key));
        Map<String, Object> vals = new LinkedHashMap<>();
        for (Col c : d.cols) vals.put(c.column, coerce(account, c, merged, true));
        if (Boolean.TRUE.equals(vals.get("is_current"))) vals.put("end_date", null);
        checkRange(vals);
        StringBuilder set = new StringBuilder();
        for (Col c : d.cols) { if (set.length() > 0) set.append(", "); set.append(c.column).append(" = ").append(valueExpr(c)); }
        var spec = jdbc.sql("UPDATE " + d.table + " SET " + set + " WHERE id = :id AND account_id = :a").param("id", id).param("a", account);
        bind(spec, d, vals);
        spec.update();
        touch(account);
        return get(account, section, id);
    }

    public Map<String, Object> get(UUID account, String section, UUID id) {
        Def d = def(section);
        var r = jdbc.sql("SELECT " + selectList(d) + " FROM " + d.table + " WHERE id = :i AND account_id = :a").param("i", id).param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found"));
        Map<String, Object> out = shape(d, r);
        if (section.equals("projects")) { List<Map<String, Object>> one = new ArrayList<>(List.of(out)); attachImages(account, one); }
        return out;
    }

    @Transactional
    public void delete(UUID account, String section, UUID id) {
        Def d = def(section);
        if (section.equals("projects")) {
            // the project's pictures go with it (rows by cascade, stored files here)
            for (UUID f : jdbc.sql("SELECT pi.file_id FROM resume.project_images pi JOIN resume.projects p ON p.id = pi.project_id WHERE p.id = :i AND p.account_id = :a").param("i", id).param("a", account).query(UUID.class).list())
                files.delete(account, f);
        }
        int n = jdbc.sql("DELETE FROM " + d.table + " WHERE id = :i AND account_id = :a").param("i", id).param("a", account).update();
        if (n == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        touch(account);
    }

    @Transactional
    public void reorder(UUID account, String section, Map<String, Object> body) {
        Def d = def(section);
        if (!(body.get("ids") instanceof List<?> ids) || ids.size() > 200) throw RV.bad("ids", "invalid");
        int i = 0;
        for (Object o : ids) {
            UUID id;
            try { id = UUID.fromString(String.valueOf(o)); } catch (IllegalArgumentException e) { throw RV.bad("ids", "invalid"); }
            jdbc.sql("UPDATE " + d.table + " SET sort = :s WHERE id = :i AND account_id = :a").param("s", i++).param("i", id).param("a", account).update();
        }
        touch(account);
    }

    private void enabledLang(UUID account, String lang) {
        String langs = jdbc.sql("SELECT langs FROM resume.profiles WHERE account_id = :a").param("a", account).query(String.class).single();
        if (!List.of(langs.split(",")).contains(lang)) throw BusinessException.badRequest("LANG_NOT_ENABLED", "Turn this language on in the website settings first").field("lang");
    }

    // ---- project pictures ----------------------------------------------------------------------------------------------------------------------

    @Transactional
    public Map<String, Object> addProjectImage(UUID account, UUID projectId, String fileName, byte[] raw) {
        get(account, "projects", projectId);
        long n = jdbc.sql("SELECT count(*) FROM resume.project_images WHERE project_id = :p").param("p", projectId).query(Long.class).single();
        if (n >= 12) throw BusinessException.conflict("LIMIT_REACHED", "A project can have up to 12 pictures").with("max", 12);
        var f = files.upload(account, "PROJECT_IMAGE", fileName, raw, "", null);
        jdbc.sql("INSERT INTO resume.project_images (project_id, file_id, sort) VALUES (:p, :f, :s)").param("p", projectId).param("f", f.get("id")).param("s", (int) n).update();
        return get(account, "projects", projectId);
    }

    @Transactional
    public Map<String, Object> updateProjectImage(UUID account, UUID projectId, UUID fileId, Map<String, Object> body) {
        get(account, "projects", projectId);
        String caption = RV.str(body.get("caption"), "caption", 200, false);
        jdbc.sql("UPDATE resume.project_images SET caption = :c WHERE project_id = :p AND file_id = :f").param("c", caption).param("p", projectId).param("f", fileId).update();
        return get(account, "projects", projectId);
    }

    @Transactional
    public Map<String, Object> removeProjectImage(UUID account, UUID projectId, UUID fileId) {
        get(account, "projects", projectId);
        if (jdbc.sql("SELECT count(*) FROM resume.project_images WHERE project_id = :p AND file_id = :f").param("p", projectId).param("f", fileId).query(Long.class).single() == 0)
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        files.delete(account, fileId);
        return get(account, "projects", projectId);
    }

    @Transactional
    public Map<String, Object> reorderProjectImages(UUID account, UUID projectId, Map<String, Object> body) {
        get(account, "projects", projectId);
        if (!(body.get("ids") instanceof List<?> ids) || ids.size() > 24) throw RV.bad("ids", "invalid");
        int i = 0;
        for (Object o : ids) {
            try { jdbc.sql("UPDATE resume.project_images SET sort = :s WHERE project_id = :p AND file_id = :f").param("s", i++).param("p", projectId).param("f", UUID.fromString(String.valueOf(o))).update(); }
            catch (IllegalArgumentException e) { throw RV.bad("ids", "invalid"); }
        }
        return get(account, "projects", projectId);
    }
}
