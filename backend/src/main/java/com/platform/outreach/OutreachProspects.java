package com.platform.outreach;

import com.platform.legal.EgyptPlaces;
import com.platform.shared.PhoneNormalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Searching and filtering prospects (also used for group members). A prospect is "messaged" when its phone is in the suppression list. */
@Service
public class OutreachProspects {
    private final JdbcClient jdbc;

    public OutreachProspects(JdbcClient jdbc) { this.jdbc = jdbc; }

    /** Filters shared by the prospect list, a group's members and "add everything that matches". All optional. */
    public record Filter(String q, String type, String governorate, String status, Boolean hasPhone, Boolean messaged, Integer minQuality, Long inGroup, Long notInGroup) {
        public static Filter of(Map<String, ?> m) {
            if (m == null) return new Filter(null, null, null, null, null, null, null, null, null);
            return new Filter(s(m.get("q")), s(m.get("type")), s(m.get("governorate")), s(m.get("status")), b(m.get("hasPhone")), b(m.get("messaged")), i(m.get("minQuality")), l(m.get("inGroup")), l(m.get("notInGroup")));
        }
        private static String s(Object o) { return o == null || o.toString().isBlank() ? null : o.toString().trim(); }
        private static Boolean b(Object o) { return o == null || o.toString().isBlank() ? null : Boolean.valueOf(o.toString()); }
        private static Integer i(Object o) { try { return o == null || o.toString().isBlank() ? null : Integer.valueOf(o.toString()); } catch (NumberFormatException e) { return null; } }
        private static Long l(Object o) { try { return o == null || o.toString().isBlank() ? null : Long.valueOf(o.toString()); } catch (NumberFormatException e) { return null; } }
    }

    /** Where clause (without WHERE) over table alias p, filling params. */
    static String where(Filter f, Map<String, Object> params) {
        List<String> w = new ArrayList<>();
        if (f.q() != null) {
            String digits = PhoneNormalizer.latinDigits(f.q()).replaceAll("[^0-9]", "");
            params.put("q", "%" + EgyptPlaces.norm(f.q()) + "%");
            if (digits.length() >= 4) { params.put("qd", "%" + digits.replaceFirst("^0", "") + "%"); w.add("(p.name_norm LIKE :q OR p.phone_norm LIKE :qd OR p.category ILIKE :q)"); }
            else w.add("(p.name_norm LIKE :q OR p.category ILIKE :q OR p.city ILIKE :q)");
        }
        if (f.type() != null) { params.put("type", f.type().toUpperCase()); w.add("p.type = :type"); }
        if (f.governorate() != null) { params.put("gov", f.governorate()); w.add("(p.governorate = :gov OR p.district = :gov)"); }
        if (f.status() != null) { params.put("status", f.status().toUpperCase()); w.add("p.status = :status"); }
        if (f.hasPhone() != null) w.add(f.hasPhone() ? "p.phone_norm IS NOT NULL" : "p.phone_norm IS NULL");
        if (f.messaged() != null) w.add((f.messaged() ? "" : "NOT ") + "EXISTS (SELECT 1 FROM outreach.suppression s WHERE s.phone_norm = p.phone_norm)");
        if (f.minQuality() != null) { params.put("minq", f.minQuality()); w.add("p.quality >= :minq"); }
        if (f.inGroup() != null) { params.put("ing", f.inGroup()); w.add("EXISTS (SELECT 1 FROM outreach.group_members m WHERE m.prospect_id = p.id AND m.group_id = :ing)"); }
        if (f.notInGroup() != null) { params.put("nig", f.notInGroup()); w.add("NOT EXISTS (SELECT 1 FROM outreach.group_members m WHERE m.prospect_id = p.id AND m.group_id = :nig)"); }
        return w.isEmpty() ? "TRUE" : String.join(" AND ", w);
    }

    private static final String COLS = "p.id, p.name, p.type, p.category, p.governorate, p.district, p.city, p.address, p.phone_norm AS phone, array_to_string(p.phones, ',') AS phones, p.website, p.facebook, p.instagram, " +
            "p.email, p.rating, p.quality, p.status, p.notes, " +
            "(s.phone_norm IS NOT NULL) AS messaged, s.first_sent_at AS messaged_at, s.reason AS messaged_reason";
    private static final String FROM = " FROM outreach.prospects p LEFT JOIN outreach.suppression s ON s.phone_norm = p.phone_norm";

    public Map<String, Object> list(Filter f, int page, int size, String sort) {
        Map<String, Object> params = new LinkedHashMap<>();
        String where = where(f, params);
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 30 : size);
        String order = switch (sort == null ? "" : sort) { case "name" -> "p.name_norm, p.id"; case "quality" -> "p.quality DESC, p.id DESC"; default -> "p.id DESC"; };
        var q = jdbc.sql("SELECT " + COLS + FROM + " WHERE " + where + " ORDER BY " + order + " LIMIT :lim OFFSET :off");
        for (var e : params.entrySet()) q = q.param(e.getKey(), e.getValue());
        List<Map<String, Object>> rows = q.param("lim", pg.pageSize()).param("off", pg.offset()).query().listOfRows().stream().map(OutreachProspects::shape).toList();
        var c = jdbc.sql("SELECT count(*) FROM outreach.prospects p WHERE " + where);
        for (var e : params.entrySet()) c = c.param(e.getKey(), e.getValue());
        return pg.wrap(rows, c.query(Long.class).single());
    }

    /** camelCase keys, and phones as a list (the column is selected as comma-joined text). */
    private static Map<String, Object> shape(Map<String, Object> row) {
        Map<String, Object> m = com.platform.shared.Rows.camel(row);
        Object ph = m.get("phones");
        m.put("phones", ph == null || ph.toString().isEmpty() ? List.of() : List.of(ph.toString().split(",")));
        return m;
    }

    /** Ids of everything matching a filter (capped), for "select all that match". */
    public List<Long> ids(Filter f, int cap) {
        Map<String, Object> params = new LinkedHashMap<>();
        var q = jdbc.sql("SELECT p.id FROM outreach.prospects p WHERE " + where(f, params) + " ORDER BY p.id LIMIT :cap");
        for (var e : params.entrySet()) q = q.param(e.getKey(), e.getValue());
        return q.param("cap", Math.max(1, cap)).query(Long.class).list();
    }

    public Map<String, Object> get(long id) {
        return jdbc.sql("SELECT " + COLS + ", p.lat, p.lng, p.created_at" + FROM + " WHERE p.id = :id").param("id", id).query().listOfRows().stream().findFirst().map(OutreachProspects::shape)
                .orElseThrow(() -> com.platform.shared.BusinessException.notFound("PROSPECT_NOT_FOUND", "Prospect not found"));
    }

    public void update(long id, Map<String, Object> body) {
        String status = body.get("status") == null ? null : body.get("status").toString().toUpperCase();
        if (status != null && !List.of("NEW", "CONTACTED", "REPLIED", "JOINED", "EXCLUDED").contains(status)) throw com.platform.shared.BusinessException.badRequest("BAD_STATUS", "Unknown status");
        jdbc.sql("UPDATE outreach.prospects SET status = COALESCE(:s, status), notes = COALESCE(:n, notes), updated_at = now() WHERE id = :id")
                .param("s", status).param("n", body.get("notes") == null ? null : body.get("notes").toString()).param("id", id).update();
    }

    /** Counts for the dashboard. */
    public Map<String, Object> stats() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("prospects", jdbc.sql("SELECT count(*) FROM outreach.prospects").query(Long.class).single());
        out.put("withPhone", jdbc.sql("SELECT count(*) FROM outreach.prospects WHERE phone_norm IS NOT NULL").query(Long.class).single());
        out.put("messaged", jdbc.sql("SELECT count(*) FROM outreach.suppression WHERE reason = 'SENT'").query(Long.class).single());
        out.put("optedOut", jdbc.sql("SELECT count(*) FROM outreach.suppression WHERE reason = 'OPT_OUT'").query(Long.class).single());
        out.put("groups", jdbc.sql("SELECT count(*) FROM outreach.groups WHERE NOT archived").query(Long.class).single());
        out.put("byType", jdbc.sql("SELECT type, count(*) AS n FROM outreach.prospects GROUP BY type ORDER BY n DESC").query().listOfRows());
        return out;
    }
}
