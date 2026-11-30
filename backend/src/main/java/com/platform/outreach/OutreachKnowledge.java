package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** The admin-editable facts the assistant may use: documents and prices per business type. A channel only ever loads the rows of its own types. */
@Service
public class OutreachKnowledge {
    private final JdbcClient jdbc;

    public OutreachKnowledge(JdbcClient jdbc) { this.jdbc = jdbc; }

    private static String t(String type) {
        String x = type == null ? "" : type.trim().toUpperCase();
        if (!OutreachChannels.TYPES.contains(x)) throw BusinessException.badRequest("BAD_TYPE", "Unknown type");
        return x;
    }

    public List<Map<String, Object>> docs(List<String> types, boolean onlyActive) {
        return jdbc.sql("SELECT id, type, title, body, sort, active FROM outreach.knowledge_docs WHERE type IN (:t) AND (NOT :a OR active) ORDER BY type, sort, id").param("t", types).param("a", onlyActive).query().listOfRows();
    }

    public List<Map<String, Object>> prices(List<String> types, boolean onlyActive) {
        return jdbc.sql("SELECT id, type, label_ar, amount, unit_ar, note_ar, sort, active FROM outreach.price_facts WHERE type IN (:t) AND (NOT :a OR active) ORDER BY type, sort, id").param("t", types).param("a", onlyActive).query().listOfRows();
    }

    public Map<String, Object> all() {
        List<String> all = OutreachChannels.TYPES;
        return Map.of("docs", docs(all, false).stream().map(com.platform.shared.Rows::camel).toList(), "prices", prices(all, false).stream().map(com.platform.shared.Rows::camel).toList());
    }

    /** Every number the answers of a channel with these types may contain: the numbers inside its active price rows. */
    public Set<String> allowedNumbers(List<String> types) {
        Set<String> out = new LinkedHashSet<>();
        for (var p : prices(types, true)) out.addAll(OutreachGuards.numbers((p.get("label_ar") + " " + (p.get("amount") == null ? "" : p.get("amount")) + " " + p.get("unit_ar") + " " + p.get("note_ar")).replace("null", "")));
        return out;
    }

    public long saveDoc(Long id, String type, String title, String body, Integer sort, Boolean active) {
        if (title == null || title.isBlank() || body == null || body.isBlank()) throw BusinessException.badRequest("TEXT_REQUIRED", "Write a title and the text");
        if (body.length() > 4000) throw BusinessException.badRequest("TOO_LONG", "Keep each document under 4000 characters");
        if (id == null) return jdbc.sql("INSERT INTO outreach.knowledge_docs (type, title, body, sort, active) VALUES (:t, :ti, :b, :s, :a) RETURNING id").param("t", t(type)).param("ti", title.trim()).param("b", body.trim()).param("s", sort == null ? 0 : sort).param("a", active == null || active).query(Long.class).single();
        jdbc.sql("UPDATE outreach.knowledge_docs SET type = :t, title = :ti, body = :b, sort = COALESCE(:s, sort), active = COALESCE(:a, active), updated_at = now() WHERE id = :id").param("t", t(type)).param("ti", title.trim()).param("b", body.trim()).param("s", sort).param("a", active).param("id", id).update();
        return id;
    }

    public void deleteDoc(long id) { jdbc.sql("DELETE FROM outreach.knowledge_docs WHERE id = :id").param("id", id).update(); }

    public long savePrice(Long id, String type, String label, java.math.BigDecimal amount, String unit, String note, Integer sort, Boolean active) {
        if (label == null || label.isBlank()) throw BusinessException.badRequest("TEXT_REQUIRED", "Write what the price is for");
        if (amount != null && amount.signum() < 0) throw BusinessException.badRequest("BAD_AMOUNT", "A price cannot be negative");
        if (id == null) return jdbc.sql("INSERT INTO outreach.price_facts (type, label_ar, amount, unit_ar, note_ar, sort, active) VALUES (:t, :l, :a, :u, :n, :s, :ac) RETURNING id").param("t", t(type)).param("l", label.trim()).param("a", amount).param("u", blank(unit)).param("n", blank(note)).param("s", sort == null ? 0 : sort).param("ac", active == null || active).query(Long.class).single();
        jdbc.sql("UPDATE outreach.price_facts SET type = :t, label_ar = :l, amount = :a, unit_ar = :u, note_ar = :n, sort = COALESCE(:s, sort), active = COALESCE(:ac, active), updated_at = now() WHERE id = :id").param("t", t(type)).param("l", label.trim()).param("a", amount).param("u", blank(unit)).param("n", blank(note)).param("s", sort).param("ac", active).param("id", id).update();
        return id;
    }

    public void deletePrice(long id) { jdbc.sql("DELETE FROM outreach.price_facts WHERE id = :id").param("id", id).update(); }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    /** «السعر: 250 جنيه، في الشهر» for one price row. */
    public static String line(Map<String, Object> p) {
        StringBuilder b = new StringBuilder("• ").append(p.get("label_ar"));
        if (p.get("amount") != null) b.append(": ").append(new java.math.BigDecimal(p.get("amount").toString()).stripTrailingZeros().toPlainString()).append(p.get("unit_ar") == null ? "" : " " + p.get("unit_ar"));
        if (p.get("note_ar") != null) b.append(p.get("amount") == null ? ": " : " — ").append(p.get("note_ar"));
        return b.toString();
    }
}
