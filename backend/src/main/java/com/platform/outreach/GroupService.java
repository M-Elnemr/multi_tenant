package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Groups the admin builds by hand («lawyers in Egypt», «clinics in Zagazig»): a group is only a list of prospects; sending is a separate, manual step. */
@Service
public class GroupService {
    private static final int ADD_ALL_CAP = 20_000;
    private final JdbcClient jdbc;
    private final OutreachProspects prospects;

    public GroupService(JdbcClient jdbc, OutreachProspects prospects) { this.jdbc = jdbc; this.prospects = prospects; }

    public Map<String, Object> list(String q, String type, boolean archived, int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 30 : size);
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase() + "%";
        String where = "g.archived = :arch AND (CAST(:like AS text) IS NULL OR lower(g.name) LIKE CAST(:like AS text) OR lower(coalesce(g.note,'')) LIKE CAST(:like AS text))" +
                (type == null || type.isBlank() ? "" : " AND EXISTS (SELECT 1 FROM outreach.group_members m JOIN outreach.prospects p ON p.id = m.prospect_id WHERE m.group_id = g.id AND p.type = :type)");
        var qy = jdbc.sql("SELECT g.id, g.name, g.note, g.created_at, " +
                "(SELECT count(*) FROM outreach.group_members m WHERE m.group_id = g.id) AS members, " +
                "(SELECT count(*) FROM outreach.group_members m JOIN outreach.prospects p ON p.id = m.prospect_id WHERE m.group_id = g.id AND p.phone_norm IS NOT NULL) AS with_phone, " +
                "(SELECT count(*) FROM outreach.group_members m JOIN outreach.prospects p ON p.id = m.prospect_id JOIN outreach.suppression s ON s.phone_norm = p.phone_norm WHERE m.group_id = g.id) AS messaged " +
                "FROM outreach.groups g WHERE " + where + " ORDER BY g.id DESC LIMIT :lim OFFSET :off").param("arch", archived).param("like", like).param("lim", pg.pageSize()).param("off", pg.offset());
        var cy = jdbc.sql("SELECT count(*) FROM outreach.groups g WHERE " + where).param("arch", archived).param("like", like);
        if (type != null && !type.isBlank()) { qy = qy.param("type", type.toUpperCase()); cy = cy.param("type", type.toUpperCase()); }
        return pg.wrap(qy.query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList(), cy.query(Long.class).single());
    }

    public Map<String, Object> create(String name, String note, UUID by) {
        String n = clean(name, 120);
        if (n == null) throw BusinessException.badRequest("NAME_REQUIRED", "Give the group a name");
        long id = jdbc.sql("INSERT INTO outreach.groups (name, note, created_by) VALUES (:n, :t, :b) RETURNING id").param("n", n).param("t", clean(note, 300)).param("b", by).query(Long.class).single();
        return Map.of("id", id);
    }

    public void update(long id, String name, String note, Boolean archived) {
        requireExists(id);
        jdbc.sql("UPDATE outreach.groups SET name = COALESCE(:n, name), note = COALESCE(:t, note), archived = COALESCE(:a, archived) WHERE id = :id")
                .param("n", clean(name, 120)).param("t", clean(note, 300)).param("a", archived).param("id", id).update();
    }

    /** Deletes the group only; the businesses stay in the prospect list. */
    public void delete(long id) { jdbc.sql("DELETE FROM outreach.groups WHERE id = :id").param("id", id).update(); }

    public Map<String, Object> get(long id) {
        return jdbc.sql("SELECT g.id, g.name, g.note, g.archived, g.created_at, (SELECT count(*) FROM outreach.group_members m WHERE m.group_id = g.id) AS members FROM outreach.groups g WHERE g.id = :id")
                .param("id", id).query().listOfRows().stream().findFirst().map(com.platform.shared.Rows::camel).orElseThrow(() -> BusinessException.notFound("GROUP_NOT_FOUND", "Group not found"));
    }

    public Map<String, Object> members(long id, OutreachProspects.Filter f, int page, int size, String sort) {
        requireExists(id);
        return prospects.list(new OutreachProspects.Filter(f.q(), f.type(), f.governorate(), f.status(), f.hasPhone(), f.messaged(), f.minQuality(), id, null), page, size, sort);
    }

    /** Adds prospects by id, or everything matching a filter (capped), or both. Returns how many were new to the group. */
    @Transactional
    public Map<String, Object> addMembers(long id, List<Long> ids, Map<String, Object> filter) {
        requireExists(id);
        int added = 0;
        if (ids != null && !ids.isEmpty()) added += add(id, ids);
        if (filter != null) {
            var f = OutreachProspects.Filter.of(filter);
            added += add(id, prospects.ids(new OutreachProspects.Filter(f.q(), f.type(), f.governorate(), f.status(), f.hasPhone(), f.messaged(), f.minQuality(), f.inGroup(), id), ADD_ALL_CAP));
        }
        return Map.of("added", added);
    }

    private int add(long groupId, List<Long> ids) {
        int n = 0;
        for (int i = 0; i < ids.size(); i += 500) {
            List<Long> chunk = ids.subList(i, Math.min(ids.size(), i + 500));
            n += jdbc.sql("INSERT INTO outreach.group_members (group_id, prospect_id) SELECT :g, p.id FROM outreach.prospects p WHERE p.id IN (:ids) ON CONFLICT DO NOTHING")
                    .param("g", groupId).param("ids", chunk).update();
        }
        return n;
    }

    /** Removes by id, or everything in the group matching a filter. The businesses themselves stay in the prospect list. */
    public Map<String, Object> removeMembers(long id, List<Long> ids, Map<String, Object> filter) {
        requireExists(id);
        List<Long> all = new java.util.ArrayList<>(ids == null ? List.of() : ids);
        if (filter != null) {
            var f = OutreachProspects.Filter.of(filter);
            all.addAll(prospects.ids(new OutreachProspects.Filter(f.q(), f.type(), f.governorate(), f.status(), f.hasPhone(), f.messaged(), f.minQuality(), id, null), ADD_ALL_CAP));
        }
        int removed = 0;
        for (int i = 0; i < all.size(); i += 500)
            removed += jdbc.sql("DELETE FROM outreach.group_members WHERE group_id = :g AND prospect_id IN (:ids)").param("g", id).param("ids", all.subList(i, Math.min(all.size(), i + 500))).update();
        return Map.of("removed", removed);
    }

    /** Folds the source groups into the target (a business in several of them stays once); the sources are archived, or deleted when asked. */
    @Transactional
    public Map<String, Object> merge(long targetId, List<Long> sourceIds, boolean deleteSources) {
        requireExists(targetId);
        if (sourceIds == null || sourceIds.isEmpty()) throw BusinessException.badRequest("NO_SOURCES", "Pick the groups to merge");
        int moved = 0;
        for (long s : sourceIds) {
            if (s == targetId) continue;
            requireExists(s);
            moved += jdbc.sql("INSERT INTO outreach.group_members (group_id, prospect_id) SELECT :t, prospect_id FROM outreach.group_members WHERE group_id = :s ON CONFLICT DO NOTHING")
                    .param("t", targetId).param("s", s).update();
            if (deleteSources) jdbc.sql("DELETE FROM outreach.groups WHERE id = :s").param("s", s).update();
            else jdbc.sql("UPDATE outreach.groups SET archived = TRUE WHERE id = :s").param("s", s).update();
        }
        return Map.of("added", moved, "members", jdbc.sql("SELECT count(*) FROM outreach.group_members WHERE group_id = :t").param("t", targetId).query(Long.class).single());
    }

    private void requireExists(long id) {
        if (jdbc.sql("SELECT count(*) FROM outreach.groups WHERE id = :id").param("id", id).query(Long.class).single() == 0) throw BusinessException.notFound("GROUP_NOT_FOUND", "Group not found");
    }

    private static String clean(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t.length() > max ? t.substring(0, max) : t;
    }
}
