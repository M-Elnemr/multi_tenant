package com.platform.outreach;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Puts scraped rows into the prospect list. The server is the only judge of duplicates: same phone, else same name in the same governorate and type,
 * else a new prospect. An existing prospect only gets its EMPTY fields filled (a scrape never overwrites what the admin or an earlier source set).
 * The same batch posted twice (same tool + external refs) changes nothing.
 */
@Service
public class ProspectImportService {
    private static final int MAX_ROWS = 2000;
    private final JdbcClient jdbc;

    public ProspectImportService(JdbcClient jdbc) { this.jdbc = jdbc; }

    @Transactional
    public Map<String, Object> importBatch(ImportBatch b) {
        if (b == null || b.rows() == null) throw com.platform.shared.BusinessException.badRequest("EMPTY_BATCH", "No rows");
        if (b.rows().size() > MAX_ROWS) throw com.platform.shared.BusinessException.badRequest("BATCH_TOO_BIG", "At most " + MAX_ROWS + " rows per batch");
        String tool = b.tool() == null || b.tool().isBlank() ? "CSV" : b.tool().trim().toUpperCase();
        String runId = b.runId() == null || b.runId().isBlank() ? tool + "-" + System.currentTimeMillis() : b.runId().trim();
        long batchId = jdbc.sql("INSERT INTO outreach.import_batches (run_id, tool, source_kind, type_hint, tos_note) VALUES (:r, :t, :k, :h, :n) " +
                        "ON CONFLICT (run_id, tool) DO UPDATE SET source_kind = EXCLUDED.source_kind RETURNING id")
                .param("r", runId).param("t", tool).param("k", b.sourceKind() == null ? "UNKNOWN" : b.sourceKind()).param("h", blank(b.typeHint())).param("n", blank(b.tosNote()))
                .query(Long.class).single();
        int created = 0, merged = 0, rejected = 0;
        for (ImportRow r : b.rows()) {
            ProspectNormalizer.Clean c = r == null ? null : ProspectNormalizer.clean(r, b.typeHint());
            if (c == null) { rejected++; continue; }
            String ref = r.externalRef() != null && !r.externalRef().isBlank() ? r.externalRef().trim() : tool + ":" + c.nameNorm() + ":" + (c.phoneNorm() == null ? "" : c.phoneNorm());
            if (ref.length() > 300) ref = ref.substring(0, 300);
            Optional<Long> seen = jdbc.sql("SELECT prospect_id FROM outreach.prospect_sources WHERE tool = :t AND external_ref = :r").param("t", tool).param("r", ref).query(Long.class).optional();
            if (seen.isPresent()) { merged++; continue; }   // the same row again (a retry or a second run): nothing to do
            Optional<Long> existing = find(c);
            long id;
            if (existing.isPresent()) { id = existing.get(); fillEmpty(id, c); merged++; }
            else { id = insert(c); created++; }
            jdbc.sql("INSERT INTO outreach.prospect_sources (prospect_id, batch_id, tool, external_ref) VALUES (:p, :b, :t, :r) ON CONFLICT DO NOTHING")
                    .param("p", id).param("b", batchId).param("t", tool).param("r", ref).update();
        }
        jdbc.sql("UPDATE outreach.import_batches SET received = received + :n, created = created + :c, merged = merged + :m, rejected = rejected + :x WHERE id = :id")
                .param("n", b.rows().size()).param("c", created).param("m", merged).param("x", rejected).param("id", batchId).update();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("created", created); out.put("merged", merged); out.put("rejected", rejected);
        return out;
    }

    private Optional<Long> find(ProspectNormalizer.Clean c) {
        if (c.phoneNorm() != null) {
            Optional<Long> byPhone = jdbc.sql("SELECT id FROM outreach.prospects WHERE phone_norm = :p").param("p", c.phoneNorm()).query(Long.class).optional();
            if (byPhone.isPresent()) return byPhone;
        }
        if (c.governorate() == null) return Optional.empty();   // a name alone is too weak without a place
        List<Long> byName = jdbc.sql("SELECT id FROM outreach.prospects WHERE name_norm = :n AND governorate = :g AND type = :t ORDER BY id LIMIT 1")
                .param("n", c.nameNorm()).param("g", c.governorate()).param("t", c.type()).query(Long.class).list();
        return byName.stream().findFirst();
    }

    private long insert(ProspectNormalizer.Clean c) {
        return jdbc.sql("INSERT INTO outreach.prospects (name, name_norm, type, category, governorate, district, city, address, phone_norm, phones, website, facebook, instagram, email, lat, lng, rating, quality) " +
                        "VALUES (:name, :nn, :type, :cat, :gov, :dis, :city, :addr, :ph, CAST(:phs AS text[]), :web, :fb, :ig, :em, :lat, :lng, :rating, :q) RETURNING id")
                .param("name", c.name()).param("nn", c.nameNorm()).param("type", c.type()).param("cat", c.category()).param("gov", c.governorate()).param("dis", c.district())
                .param("city", c.city()).param("addr", c.address()).param("ph", c.phoneNorm()).param("phs", pgArray(c.phones())).param("web", c.website()).param("fb", c.facebook())
                .param("ig", c.instagram()).param("em", c.email()).param("lat", c.lat()).param("lng", c.lng()).param("rating", c.rating()).param("q", c.quality())
                .query(Long.class).single();
    }

    private void fillEmpty(long id, ProspectNormalizer.Clean c) {
        // a phone is only adopted when no other prospect owns it (the phone column is unique)
        String phone = c.phoneNorm() != null && jdbc.sql("SELECT count(*) FROM outreach.prospects WHERE phone_norm = :p").param("p", c.phoneNorm()).query(Long.class).single() == 0 ? c.phoneNorm() : null;
        jdbc.sql("UPDATE outreach.prospects SET category = COALESCE(category, :cat), governorate = COALESCE(governorate, :gov), district = COALESCE(district, :dis), city = COALESCE(city, :city), " +
                        "address = COALESCE(address, :addr), phone_norm = COALESCE(phone_norm, :ph), " +
                        "phones = (SELECT COALESCE(array_agg(DISTINCT p), '{}') FROM unnest(phones || CAST(:phs AS text[])) p), website = COALESCE(website, :web), facebook = COALESCE(facebook, :fb), " +
                        "instagram = COALESCE(instagram, :ig), email = COALESCE(email, :em), lat = COALESCE(lat, :lat), lng = COALESCE(lng, :lng), rating = COALESCE(rating, :rating), " +
                        "quality = GREATEST(quality, :q), updated_at = now() WHERE id = :id")
                .param("cat", c.category()).param("gov", c.governorate()).param("dis", c.district()).param("city", c.city()).param("addr", c.address()).param("ph", phone)
                .param("phs", pgArray(c.phones())).param("web", c.website()).param("fb", c.facebook()).param("ig", c.instagram()).param("em", c.email())
                .param("lat", c.lat()).param("lng", c.lng()).param("rating", c.rating()).param("q", c.quality()).param("id", id).update();
    }

    static String pgArray(List<String> l) {
        StringBuilder sb = new StringBuilder("{");
        for (int i = 0; i < l.size(); i++) { if (i > 0) sb.append(','); sb.append('"').append(l.get(i).replace("\\", "\\\\").replace("\"", "\\\"")).append('"'); }
        return sb.append('}').toString();
    }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }
}
