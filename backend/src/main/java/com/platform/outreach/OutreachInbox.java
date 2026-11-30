package com.platform.outreach;

import com.platform.shared.BusinessException;
import com.platform.shared.Page;
import com.platform.shared.Rows;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** The admin's one inbox for every number and page: filters by platform, business type, tag, unread and who is answering; the admin can take over any conversation. */
@Service
public class OutreachInbox {
    private final JdbcClient jdbc;
    private final OutreachSender sender;

    public OutreachInbox(JdbcClient jdbc, OutreachSender sender) { this.jdbc = jdbc; this.sender = sender; }

    private static final String SELECT = "SELECT c.id, c.channel_id, ch.name AS channel_name, c.platform, c.external_id, coalesce(p.name, c.display_name) AS name, p.id AS prospect_id, " +
            "coalesce(p.type, (SELECT t FROM unnest(ch.types) t LIMIT 1)) AS type, c.last_text, c.last_at, c.unread, c.handler, c.needs_human, c.status, " +
            "(SELECT coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'color', t.color) ORDER BY t.id), '[]') FROM outreach.conversation_tags ct JOIN outreach.tags t ON t.id = ct.tag_id WHERE ct.conversation_id = c.id)::text AS tags " +
            "FROM outreach.conversations c JOIN outreach.channels ch ON ch.id = c.channel_id LEFT JOIN outreach.prospects p ON p.id = c.prospect_id ";

    private Map<String, Object> shape(Map<String, Object> r) {
        Map<String, Object> m = Rows.camel(r);
        m.put("tags", Rows.jsonList(r.get("tags")));
        return m;
    }

    /** Filters: platform (WHATSAPP/FACEBOOK/INSTAGRAM), type, status (OPEN/CLOSED), unread=true, needsHuman=true, handler, tag (id), channel (id), q (name, phone, last text). */
    public Map<String, Object> list(Map<String, String> f, int page, int size) {
        Page pg = Page.of(page, size <= 0 ? 30 : size);
        StringBuilder w = new StringBuilder(" WHERE TRUE");
        Map<String, Object> p = new LinkedHashMap<>();
        if (has(f, "platform")) { w.append(" AND c.platform = :platform"); p.put("platform", f.get("platform").toUpperCase()); }
        if (has(f, "type")) { w.append(" AND (p.type = :type OR (p.id IS NULL AND :type = ANY(ch.types)))"); p.put("type", f.get("type").toUpperCase()); }
        w.append(" AND c.status = :status"); p.put("status", has(f, "status") ? f.get("status").toUpperCase() : "OPEN");
        if ("true".equals(f.get("unread"))) w.append(" AND c.unread > 0");
        if ("true".equals(f.get("needsHuman"))) w.append(" AND c.needs_human");
        if (has(f, "handler")) { w.append(" AND c.handler = :handler"); p.put("handler", f.get("handler").toUpperCase()); }
        if (has(f, "channel")) { w.append(" AND c.channel_id = :channel"); p.put("channel", Long.valueOf(f.get("channel"))); }
        if (has(f, "tag")) { w.append(" AND EXISTS (SELECT 1 FROM outreach.conversation_tags x WHERE x.conversation_id = c.id AND x.tag_id = :tag)"); p.put("tag", Long.valueOf(f.get("tag"))); }
        if (has(f, "q")) { w.append(" AND (lower(coalesce(p.name, c.display_name, '')) LIKE :q OR c.external_id LIKE :qd OR lower(coalesce(c.last_text, '')) LIKE :q)"); p.put("q", "%" + f.get("q").trim().toLowerCase() + "%"); p.put("qd", "%" + f.get("q").replaceAll("\\D", "").replaceFirst("^0", "") + "%"); }
        var q = jdbc.sql(SELECT + w + " ORDER BY c.needs_human DESC, c.unread > 0 DESC, c.last_at DESC LIMIT :lim OFFSET :off");
        var c = jdbc.sql("SELECT count(*) FROM outreach.conversations c JOIN outreach.channels ch ON ch.id = c.channel_id LEFT JOIN outreach.prospects p ON p.id = c.prospect_id" + w);
        for (var e : p.entrySet()) { q = q.param(e.getKey(), e.getValue()); c = c.param(e.getKey(), e.getValue()); }
        return pg.wrap(q.param("lim", pg.pageSize()).param("off", pg.offset()).query().listOfRows().stream().map(this::shape).toList(), c.query(Long.class).single());
    }

    private static boolean has(Map<String, String> f, String k) { return f.get(k) != null && !f.get(k).isBlank(); }

    public Map<String, Object> counts() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("unread", jdbc.sql("SELECT count(*) FROM outreach.conversations WHERE status = 'OPEN' AND unread > 0").query(Long.class).single());
        m.put("needsHuman", jdbc.sql("SELECT count(*) FROM outreach.conversations WHERE status = 'OPEN' AND needs_human").query(Long.class).single());
        return m;
    }

    public Map<String, Object> thread(long id, boolean markRead) {
        Map<String, Object> c = jdbc.sql(SELECT + " WHERE c.id = :id").param("id", id).query().listOfRows().stream().findFirst().map(this::shape).orElseThrow(() -> BusinessException.notFound("CONVERSATION_NOT_FOUND", "Conversation not found"));
        if (markRead) jdbc.sql("UPDATE outreach.conversations SET unread = 0 WHERE id = :id").param("id", id).update();
        List<Map<String, Object>> msgs = new java.util.ArrayList<>(jdbc.sql("SELECT id, direction, sender, text, created_at FROM outreach.messages WHERE conversation_id = :id ORDER BY id DESC LIMIT 200").param("id", id).query().listOfRows().stream().map(Rows::camel).toList());
        java.util.Collections.reverse(msgs);
        c.put("messages", msgs);
        return c;
    }

    /** The admin writes: the assistant stops for this conversation until it is handed back. */
    public Map<String, Object> reply(long id, String text) {
        if (text == null || text.isBlank()) throw BusinessException.badRequest("TEXT_REQUIRED", "Write a message");
        if (text.length() > 2000) throw BusinessException.badRequest("TOO_LONG", "The message is too long");
        thread(id, false);
        sender.send(id, text.trim(), "ADMIN");
        jdbc.sql("UPDATE outreach.conversations SET handler = 'HUMAN', needs_human = FALSE, unread = 0 WHERE id = :id").param("id", id).update();
        return thread(id, false);
    }

    public Map<String, Object> takeOver(long id) { thread(id, false); jdbc.sql("UPDATE outreach.conversations SET handler = 'HUMAN' WHERE id = :id").param("id", id).update(); return thread(id, false); }

    public Map<String, Object> handBack(long id) { thread(id, false); jdbc.sql("UPDATE outreach.conversations SET handler = 'AI', needs_human = FALSE WHERE id = :id").param("id", id).update(); return thread(id, false); }

    public Map<String, Object> setStatus(long id, boolean closed) { thread(id, false); jdbc.sql("UPDATE outreach.conversations SET status = :s WHERE id = :id").param("s", closed ? "CLOSED" : "OPEN").param("id", id).update(); return thread(id, false); }

    // ---- tags
    public List<Map<String, Object>> tags() { return jdbc.sql("SELECT t.id, t.name, t.color, (SELECT count(*) FROM outreach.conversation_tags x WHERE x.tag_id = t.id) AS uses FROM outreach.tags t ORDER BY t.id").query().listOfRows(); }

    public Map<String, Object> createTag(String name, String color) {
        if (name == null || name.isBlank() || name.length() > 40) throw BusinessException.badRequest("NAME_REQUIRED", "Give the tag a short name");
        String col = color != null && List.of("blue", "green", "amber", "red", "slate", "violet").contains(color) ? color : "slate";
        return Map.of("id", jdbc.sql("INSERT INTO outreach.tags (name, color) VALUES (:n, :c) ON CONFLICT (name) DO UPDATE SET color = EXCLUDED.color RETURNING id").param("n", name.trim()).param("c", col).query(Long.class).single());
    }

    public void deleteTag(long id) { jdbc.sql("DELETE FROM outreach.tags WHERE id = :id").param("id", id).update(); }

    public void setTags(long conversationId, List<Long> tagIds) {
        thread(conversationId, false);
        jdbc.sql("DELETE FROM outreach.conversation_tags WHERE conversation_id = :c").param("c", conversationId).update();
        for (long t : tagIds == null ? List.<Long>of() : tagIds) jdbc.sql("INSERT INTO outreach.conversation_tags (conversation_id, tag_id) SELECT :c, id FROM outreach.tags WHERE id = :t ON CONFLICT DO NOTHING").param("c", conversationId).param("t", t).update();
    }
}
