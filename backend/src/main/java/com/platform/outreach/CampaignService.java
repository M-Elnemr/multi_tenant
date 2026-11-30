package com.platform.outreach;

import com.platform.audit.AuditService;
import com.platform.shared.BusinessException;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manual ad campaigns. The admin picks businesses (a selection, or everything matching a filter in a group), a WhatsApp number and a text, looks at the preview
 * (who will be skipped and why, three sample messages) and starts it. A campaign never starts by itself, and a phone number is never sent a second ad: those
 * recipients are skipped (shown dimmed in the groups).
 */
@Service
public class CampaignService {
    private final JdbcClient jdbc;
    private final OutreachProspects prospects;
    private final OutreachChannels channels;
    private final AuditService audit;

    public CampaignService(JdbcClient jdbc, OutreachProspects prospects, OutreachChannels channels, AuditService audit) { this.jdbc = jdbc; this.prospects = prospects; this.channels = channels; this.audit = audit; }

    private record P(long id, String name, String type, String category, String city, String governorate, String phone) {}

    /** Who is picked: explicit ids, and/or everything matching {@code filter} (inside {@code groupId} when given). */
    private List<Long> pick(List<Long> ids, Long groupId, Map<String, Object> filter) {
        java.util.LinkedHashSet<Long> out = new java.util.LinkedHashSet<>(ids == null ? List.of() : ids);
        if (filter != null || groupId != null) {
            var f = OutreachProspects.Filter.of(filter == null ? Map.of() : filter);
            out.addAll(prospects.ids(new OutreachProspects.Filter(f.q(), f.type(), f.governorate(), f.status(), f.hasPhone(), f.messaged(), f.minQuality(), groupId != null ? groupId : f.inGroup(), f.notInGroup()), 20_000));
        }
        if (out.isEmpty()) throw BusinessException.badRequest("NOTHING_SELECTED", "Pick the businesses to message");
        return new ArrayList<>(out);
    }

    private List<P> load(List<Long> ids) {
        List<P> out = new ArrayList<>();
        for (int i = 0; i < ids.size(); i += 500) {
            jdbc.sql("SELECT id, name, type, category, city, governorate, phone_norm FROM outreach.prospects WHERE id IN (:ids) ORDER BY id").param("ids", ids.subList(i, Math.min(ids.size(), i + 500))).query().listOfRows()
                    .forEach(r -> out.add(new P(((Number) r.get("id")).longValue(), (String) r.get("name"), (String) r.get("type"), (String) r.get("category"), (String) r.get("city"), (String) r.get("governorate"), (String) r.get("phone_norm"))));
        }
        return out;
    }

    private Set<String> existing(String sql, List<String> phones) {
        java.util.HashSet<String> out = new java.util.HashSet<>();
        for (int i = 0; i < phones.size(); i += 500) out.addAll(jdbc.sql(sql).param("p", phones.subList(i, Math.min(phones.size(), i + 500))).query(String.class).list());
        return out;
    }

    /** Result of sorting the picked businesses: who can receive the ad, and why the others cannot. */
    record Sorted(List<P> eligible, Map<String, Integer> skipped, Map<Long, String> reasons) {}

    Sorted sort(List<P> all, List<String> channelTypes) {
        List<String> phones = all.stream().map(P::phone).filter(java.util.Objects::nonNull).distinct().toList();
        Set<String> sent = existing("SELECT phone_norm FROM outreach.suppression WHERE reason <> 'OPT_OUT' AND phone_norm IN (:p)", phones);
        Set<String> out = existing("SELECT phone_norm FROM outreach.suppression WHERE reason = 'OPT_OUT' AND phone_norm IN (:p)", phones);
        Set<String> queued = existing("SELECT phone_norm FROM outreach.campaign_recipients WHERE status IN ('PENDING','SENDING') AND phone_norm IN (:p)", phones);
        List<P> eligible = new ArrayList<>();
        Map<String, Integer> skipped = new LinkedHashMap<>();
        Map<Long, String> reasons = new LinkedHashMap<>();
        Set<String> seen = new java.util.HashSet<>();
        for (P p : all) {
            String why = p.phone() == null ? "NO_MOBILE" : out.contains(p.phone()) ? "OPTED_OUT" : sent.contains(p.phone()) ? "ALREADY_MESSAGED" : queued.contains(p.phone()) ? "ALREADY_QUEUED"
                    : !channelTypes.contains(p.type()) ? "TYPE_MISMATCH" : !seen.add(p.phone()) ? "DUPLICATE_NUMBER" : null;
            if (why == null) eligible.add(p); else { skipped.merge(why, 1, Integer::sum); reasons.put(p.id(), why); }
        }
        return new Sorted(eligible, skipped, reasons);
    }

    private static Map<String, String> values(P p) {
        Map<String, String> v = new LinkedHashMap<>();
        v.put("name", p.name()); v.put("city", p.city()); v.put("category", p.category());
        v.put("governorate", p.governorate() == null ? null : com.platform.legal.EgyptPlaces.get(p.governorate()).map(com.platform.legal.EgyptPlaces.Place::nameAr).orElse(null));
        v.put("type", switch (p.type()) { case "LAWYER" -> "المحاماة"; case "CLINIC" -> "العيادة"; case "SERVICE" -> "الخدمة"; default -> "المتجر"; });
        return v;
    }

    @SuppressWarnings("unchecked")
    private List<String> channelTypes(long channelId) { return (List<String>) channels.get(channelId).get("types"); }

    public Map<String, Object> preview(long channelId, List<Long> ids, Long groupId, Map<String, Object> filter, String template) {
        MessageTemplate.validate(template);
        List<P> all = load(pick(ids, groupId, filter));
        Sorted s = sort(all, channelTypes(channelId));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("selected", all.size());
        out.put("eligible", s.eligible().size());
        out.put("skipped", s.skipped());
        List<String> samples = new ArrayList<>();
        for (int i = 0; i < Math.min(3, s.eligible().size()); i++) samples.add(MessageTemplate.render(template, values(s.eligible().get(i)), i));
        out.put("samples", samples);
        String problem = samples.isEmpty() ? null : OutreachPolicy.policy().contentProblem(samples.get(0));
        out.put("problem", problem);
        int n = s.eligible().size();
        double avgGap = 10, breaks = n / 60.0 * 2 * 60;   // 10 s average gap, about two minutes of break per 60 messages
        out.put("estimatedMinutes", Math.round((n * avgGap + breaks) / 60));
        out.put("quietHours", "22:00-08:00");
        return out;
    }

    @Transactional
    public Map<String, Object> start(String name, long channelId, List<Long> ids, Long groupId, Map<String, Object> filter, String template, UUID by) {
        MessageTemplate.validate(template);
        var ch = channels.get(channelId);
        if (channels.globalKill() || Boolean.TRUE.equals(ch.get("killSwitch"))) throw BusinessException.conflict("KILL_SWITCH_ON", "Sending is stopped by the kill switch");
        if (!"CONNECTED".equals(ch.get("status"))) throw BusinessException.conflict("CHANNEL_NOT_CONNECTED", "Connect this WhatsApp number first");
        List<P> all = load(pick(ids, groupId, filter));
        @SuppressWarnings("unchecked") List<String> types = (List<String>) ch.get("types");
        Sorted s = sort(all, types);
        if (s.eligible().isEmpty()) throw BusinessException.badRequest("NO_ELIGIBLE", "Nobody can be messaged: " + s.skipped());
        String problem = OutreachPolicy.policy().contentProblem(MessageTemplate.render(template, values(s.eligible().get(0)), 0));
        if (problem != null) throw BusinessException.badRequest("TEMPLATE_" + problem, "The text is not allowed (" + problem + "): at most one link, no shouting, no repeated emoji");
        String title = name == null || name.isBlank() ? "Campaign " + java.time.LocalDate.now() : name.trim();
        long id = jdbc.sql("INSERT INTO outreach.campaigns (name, channel_id, group_id, template, status, total, skipped, next_send_at, break_after, created_by) VALUES (:n, :c, :g, :t, 'RUNNING', 0, :sk, :ns, :ba, :b) RETURNING id")
                .param("n", title).param("c", channelId).param("g", groupId).param("t", template).param("sk", all.size() - s.eligible().size())
                .param("ns", java.sql.Timestamp.from(OutreachPolicy.nextAllowed(ZonedDateTime.now()).toInstant())).param("ba", OutreachPolicy.policy().nextBreakAfter(new Random())).param("b", by).query(Long.class).single();
        int seq = 0, queued = 0;
        for (P p : s.eligible()) {
            int n = jdbc.sql("INSERT INTO outreach.campaign_recipients (campaign_id, prospect_id, phone_norm, seq) VALUES (:c, :p, :ph, :s) ON CONFLICT DO NOTHING").param("c", id).param("p", p.id()).param("ph", p.phone()).param("s", seq++).update();
            queued += n;
        }
        for (var e : s.reasons().entrySet()) {
            P p = all.stream().filter(x -> x.id() == e.getKey()).findFirst().orElse(null);
            if (p != null) jdbc.sql("INSERT INTO outreach.campaign_recipients (campaign_id, prospect_id, phone_norm, seq, status, skip_reason) VALUES (:c, :p, :ph, 0, 'SKIPPED', :r)").param("c", id).param("p", p.id()).param("ph", p.phone() == null ? "-" : p.phone()).param("r", e.getValue()).update();
        }
        jdbc.sql("UPDATE outreach.campaigns SET total = :t, skipped = skipped + :x WHERE id = :id").param("t", queued).param("x", s.eligible().size() - queued).param("id", id).update();
        audit.record(by, null, "OUTREACH_CAMPAIGN_STARTED", "outreach_campaign", null, "{\"campaignId\":" + id + ",\"channelId\":" + channelId + ",\"recipients\":" + queued + "}");
        return Map.of("id", id, "recipients", queued, "skipped", all.size() - queued);
    }

    public Map<String, Object> list(int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 20 : size);
        var rows = jdbc.sql("SELECT c.id, c.name, c.status, c.total, c.sent, c.failed, c.skipped, c.message, c.created_at, c.finished_at, c.channel_id, ch.name AS channel_name, c.group_id FROM outreach.campaigns c JOIN outreach.channels ch ON ch.id = c.channel_id ORDER BY c.id DESC LIMIT :l OFFSET :o")
                .param("l", pg.pageSize()).param("o", pg.offset()).query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList();
        return pg.wrap(rows, jdbc.sql("SELECT count(*) FROM outreach.campaigns").query(Long.class).single());
    }

    public Map<String, Object> get(long id) {
        Map<String, Object> c = jdbc.sql("SELECT c.id, c.name, c.status, c.total, c.sent, c.failed, c.skipped, c.message, c.template, c.created_at, c.finished_at, c.next_send_at, c.channel_id, ch.name AS channel_name, c.group_id FROM outreach.campaigns c JOIN outreach.channels ch ON ch.id = c.channel_id WHERE c.id = :id")
                .param("id", id).query().listOfRows().stream().findFirst().map(com.platform.shared.Rows::camel).orElseThrow(() -> BusinessException.notFound("CAMPAIGN_NOT_FOUND", "Campaign not found"));
        c.put("pending", jdbc.sql("SELECT count(*) FROM outreach.campaign_recipients WHERE campaign_id = :id AND status IN ('PENDING','SENDING')").param("id", id).query(Long.class).single());
        c.put("skipReasons", jdbc.sql("SELECT skip_reason AS reason, count(*) AS n FROM outreach.campaign_recipients WHERE campaign_id = :id AND status = 'SKIPPED' GROUP BY skip_reason").param("id", id).query().listOfRows());
        return c;
    }

    public Map<String, Object> recipients(long id, String status, int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 30 : size);
        String st = status == null || status.isBlank() ? null : status.toUpperCase();
        var q = jdbc.sql("SELECT r.id, r.status, r.skip_reason, r.error, r.sent_at, r.phone_norm AS phone, p.name FROM outreach.campaign_recipients r JOIN outreach.prospects p ON p.id = r.prospect_id WHERE r.campaign_id = :c AND (CAST(:s AS varchar) IS NULL OR r.status = CAST(:s AS varchar)) ORDER BY r.seq, r.id LIMIT :l OFFSET :o")
                .param("c", id).param("s", st).param("l", pg.pageSize()).param("o", pg.offset());
        long total = jdbc.sql("SELECT count(*) FROM outreach.campaign_recipients WHERE campaign_id = :c AND (CAST(:s AS varchar) IS NULL OR status = CAST(:s AS varchar))").param("c", id).param("s", st).query(Long.class).single();
        return pg.wrap(q.query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList(), total);
    }

    public Map<String, Object> pause(long id, UUID by) {
        jdbc.sql("UPDATE outreach.campaigns SET status = 'PAUSED', message = 'Paused by the admin' WHERE id = :id AND status = 'RUNNING'").param("id", id).update();
        audit.record(by, null, "OUTREACH_CAMPAIGN_PAUSED", "outreach_campaign", null, "{\"campaignId\":" + id + "}");
        return get(id);
    }

    public Map<String, Object> resume(long id, UUID by) {
        var c = get(id);
        var ch = channels.get(((Number) c.get("channelId")).longValue());
        if (channels.globalKill() || Boolean.TRUE.equals(ch.get("killSwitch"))) throw BusinessException.conflict("KILL_SWITCH_ON", "Sending is stopped by the kill switch");
        if (!"CONNECTED".equals(ch.get("status"))) throw BusinessException.conflict("CHANNEL_NOT_CONNECTED", "Connect this WhatsApp number first");
        jdbc.sql("UPDATE outreach.campaigns SET status = 'RUNNING', message = NULL, consecutive_failures = 0, next_send_at = :n WHERE id = :id AND status = 'PAUSED'")
                .param("n", java.sql.Timestamp.from(OutreachPolicy.nextAllowed(ZonedDateTime.now()).toInstant())).param("id", id).update();
        audit.record(by, null, "OUTREACH_CAMPAIGN_RESUMED", "outreach_campaign", null, "{\"campaignId\":" + id + "}");
        return get(id);
    }

    /** Stops for good: waiting recipients are released (their numbers are NOT marked as messaged, so a later campaign may use them). */
    @Transactional
    public Map<String, Object> cancel(long id, UUID by) {
        jdbc.sql("UPDATE outreach.campaigns SET status = 'CANCELLED', message = 'Cancelled by the admin', finished_at = now() WHERE id = :id AND status IN ('RUNNING','PAUSED')").param("id", id).update();
        jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SKIPPED', skip_reason = 'CANCELLED' WHERE campaign_id = :id AND status = 'PENDING'").param("id", id).update();
        audit.record(by, null, "OUTREACH_CAMPAIGN_CANCELLED", "outreach_campaign", null, "{\"campaignId\":" + id + "}");
        return get(id);
    }

    // ---- the suppression list the admin can see and edit ------------------------------------------------------------------------------

    public Map<String, Object> suppression(String q, String reason, int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 30 : size);
        String like = q == null || q.isBlank() ? null : "%" + q.replaceAll("\\D", "") + "%";
        String r = reason == null || reason.isBlank() ? null : reason.toUpperCase();
        var rows = jdbc.sql("SELECT s.phone_norm AS phone, s.reason, s.first_sent_at AS at, p.name FROM outreach.suppression s LEFT JOIN outreach.prospects p ON p.phone_norm = s.phone_norm WHERE (CAST(:q AS varchar) IS NULL OR s.phone_norm LIKE CAST(:q AS varchar)) AND (CAST(:r AS varchar) IS NULL OR s.reason = CAST(:r AS varchar)) ORDER BY s.first_sent_at DESC LIMIT :l OFFSET :o")
                .param("q", like).param("r", r).param("l", pg.pageSize()).param("o", pg.offset()).query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList();
        long total = jdbc.sql("SELECT count(*) FROM outreach.suppression s WHERE (CAST(:q AS varchar) IS NULL OR s.phone_norm LIKE CAST(:q AS varchar)) AND (CAST(:r AS varchar) IS NULL OR s.reason = CAST(:r AS varchar))").param("q", like).param("r", r).query(Long.class).single();
        return pg.wrap(rows, total);
    }

    /** Blocks a number from ever receiving an ad (e.g. someone asked by phone to stop). */
    public void block(String phone) {
        String p = com.platform.shared.PhoneNormalizer.normalize(phone);
        jdbc.sql("INSERT INTO outreach.suppression (phone_norm, reason) VALUES (:p, 'MANUAL') ON CONFLICT (phone_norm) DO NOTHING").param("p", p).update();
        jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SKIPPED', skip_reason = 'OPTED_OUT' WHERE phone_norm = :p AND status = 'PENDING'").param("p", p).update();
    }
}
