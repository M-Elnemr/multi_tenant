package com.platform.outreach;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends the running campaigns, one message at a time per campaign, the way a person would: random 5-15 s gaps, a longer break every 40-80 messages, a daily
 * limit that grows with the number's age, no ads at night.
 *
 * The one-message-per-number rule is enforced HERE by the database: a recipient is claimed in a transaction that first inserts the phone into
 * outreach.suppression (primary key). If that insert finds the phone already there, nothing is sent. A crash between claiming and sending never causes a
 * second message: a recipient left in SENDING is treated as sent.
 */
@Service
public class CampaignRunner {
    private static final Logger log = LoggerFactory.getLogger(CampaignRunner.class);
    private static final int STUCK_MINUTES = 5;

    private final JdbcClient jdbc;
    private final OutreachChannels channels;
    private final TransactionTemplate tx;
    private final Random random = new Random();
    private volatile Clock clock = Clock.systemUTC();

    public CampaignRunner(JdbcClient jdbc, OutreachChannels channels, PlatformTransactionManager tm) { this.jdbc = jdbc; this.channels = channels; this.tx = new TransactionTemplate(tm); }

    /** For tests: the time the runner believes it is. */
    public void setClock(Clock c) { this.clock = c; }

    @Scheduled(fixedDelay = 3_000, initialDelay = 50_000)
    public synchronized void tick() {
        try {
            sweepStuck();
            List<Long> due = jdbc.sql("SELECT DISTINCT ON (channel_id) id FROM outreach.campaigns WHERE status = 'RUNNING' AND next_send_at <= :n ORDER BY channel_id, id").param("n", Timestamp.from(clock.instant())).query(Long.class).list();
            for (long id : due) { try { step(id); } catch (RuntimeException e) { log.warn("outreach campaign {} step failed: {}", id, e.toString()); } }
        } catch (RuntimeException e) { log.debug("outreach tick: {}", e.toString()); }
    }

    /** A recipient stuck in SENDING (the server stopped mid-send) counts as sent: a possible silent miss is better than a possible double ad. */
    void sweepStuck() {
        Timestamp before = Timestamp.from(clock.instant().minus(Duration.ofMinutes(STUCK_MINUTES)));
        List<Long> campaigns = jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SENT', sent_at = now(), error = 'treated as sent after a restart' WHERE status = 'SENDING' AND claimed_at < :b RETURNING campaign_id").param("b", before).query(Long.class).list();
        for (long c : campaigns) jdbc.sql("UPDATE outreach.campaigns SET sent = sent + 1 WHERE id = :c").param("c", c).update();
    }

    private void later(long campaignId, Instant at, String message) {
        jdbc.sql("UPDATE outreach.campaigns SET next_send_at = :n, message = :m WHERE id = :id").param("n", Timestamp.from(at)).param("m", message).param("id", campaignId).update();
    }

    /** One step of one campaign: gate checks, claim a recipient, send, schedule the next. Public for tests. */
    public synchronized void step(long campaignId) {   // one step at a time: the scheduler and a direct call (tests) never claim two recipients before the daily limit is counted
        Map<String, Object> c = jdbc.sql("SELECT c.id, c.channel_id, c.template, c.status, c.sent_since_break, c.break_after, c.consecutive_failures, c.last_hash FROM outreach.campaigns c WHERE c.id = :id").param("id", campaignId).query().listOfRows().stream().findFirst().orElse(null);
        if (c == null || !"RUNNING".equals(c.get("status"))) return;
        long channelId = ((Number) c.get("channel_id")).longValue();
        Map<String, Object> ch = jdbc.sql("SELECT id, status, kill_switch, types, daily_cap, connected_at FROM outreach.channels WHERE id = :id").param("id", channelId).query().listOfRows().stream().findFirst().orElse(null);
        Instant now = clock.instant();
        ZonedDateTime local = now.atZone(OutreachPolicy.CAIRO);
        if (ch == null || channels.globalKill() || Boolean.TRUE.equals(ch.get("kill_switch"))) { jdbc.sql("UPDATE outreach.campaigns SET status = 'PAUSED', message = 'Stopped by the kill switch' WHERE id = :id").param("id", campaignId).update(); return; }
        if (!"CONNECTED".equals(ch.get("status"))) { jdbc.sql("UPDATE outreach.campaigns SET status = 'PAUSED', message = 'The number is not connected' WHERE id = :id").param("id", campaignId).update(); return; }
        if (OutreachPolicy.quiet(local)) { later(campaignId, OutreachPolicy.nextAllowed(local).toInstant(), "Quiet hours: continues at 08:00"); return; }
        int limit = channels.dailyLimit(ch);
        if (limit > 0 && channels.sentToday(channelId) >= limit) { later(campaignId, OutreachPolicy.tomorrowMorning(local).toInstant(), "Daily limit reached (" + limit + "): continues tomorrow"); return; }

        Claim claim = tx.execute(s -> claim(campaignId, ch));
        if (claim == null) {   // nothing pending: the campaign is finished
            jdbc.sql("UPDATE outreach.campaigns SET status = 'COMPLETED', finished_at = now(), message = NULL WHERE id = :id AND status = 'RUNNING'").param("id", campaignId).update();
            return;
        }
        if (claim.skipped) { later(campaignId, now, null); return; }   // try the next one at once: nothing was sent

        String text = MessageTemplate.render((String) c.get("template"), claim.values, claim.seq);
        String problem = OutreachPolicy.policy().contentProblem(text);
        boolean ok = false; String error = null; String mid = null;
        if (problem != null) error = "text not allowed: " + problem;
        else {
            try { mid = channels.sendText(channelId, claim.phone, text); ok = true; }
            catch (RuntimeException e) { error = clip(e.getMessage()); }
        }
        if (ok) afterSent(campaignId, channelId, claim, text, mid, c);
        else afterFailed(campaignId, claim, error, c);
    }

    private static String clip(String s) { return s == null ? "send failed" : s.length() > 280 ? s.substring(0, 280) : s; }

    private void afterSent(long campaignId, long channelId, Claim claim, String text, String mid, Map<String, Object> c) {
        tx.executeWithoutResult(s -> {
            jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SENT', sent_at = now(), rendered = :r WHERE id = :id").param("r", text).param("id", claim.recipientId).update();
            jdbc.sql("INSERT INTO outreach.channel_daily_counts (channel_id, day, sent) VALUES (:c, :d, 1) ON CONFLICT (channel_id, day) DO UPDATE SET sent = outreach.channel_daily_counts.sent + 1")
                    .param("c", channelId).param("d", clock.instant().atZone(OutreachPolicy.CAIRO).toLocalDate()).update();
            jdbc.sql("UPDATE outreach.prospects SET status = 'CONTACTED', updated_at = now() WHERE id = :p AND status = 'NEW'").param("p", claim.prospectId).update();
            // the conversation the replies will land in
            long conv = jdbc.sql("INSERT INTO outreach.conversations (channel_id, external_id, prospect_id, display_name, last_text, last_at) VALUES (:c, :e, :p, :n, :t, now()) " +
                            "ON CONFLICT (channel_id, external_id) DO UPDATE SET last_text = EXCLUDED.last_text, last_at = now(), prospect_id = EXCLUDED.prospect_id RETURNING id")
                    .param("c", channelId).param("e", claim.phone.replaceAll("\\D", "")).param("p", claim.prospectId).param("n", claim.name).param("t", clip(text, 190)).query(Long.class).single();
            jdbc.sql("INSERT INTO outreach.messages (conversation_id, direction, sender, text, external_id) VALUES (:c, 'OUT', 'CAMPAIGN', :t, :e) ON CONFLICT DO NOTHING").param("c", conv).param("t", text).param("e", mid == null || mid.isBlank() ? null : mid).update();
            int since = ((Number) c.get("sent_since_break")).intValue() + 1, breakAfter = ((Number) c.get("break_after")).intValue();
            long wait;
            if (breakAfter > 0 && since >= breakAfter) { wait = OutreachPolicy.policy().breakMillis(random); since = 0; breakAfter = OutreachPolicy.policy().nextBreakAfter(random); }
            else wait = OutreachPolicy.policy().gapMillis(random);
            jdbc.sql("UPDATE outreach.campaigns SET sent = sent + 1, consecutive_failures = 0, sent_since_break = :s, break_after = :b, next_send_at = :n, message = NULL WHERE id = :id")
                    .param("s", since).param("b", breakAfter).param("n", Timestamp.from(clock.instant().plusMillis(wait))).param("id", campaignId).update();
        });
    }

    private static String clip(String s, int n) { return s == null ? null : s.length() > n ? s.substring(0, n) : s; }

    /** A failed send releases the number (it was not delivered), so a later campaign can still reach it; three failures in a row pause the campaign. */
    private void afterFailed(long campaignId, Claim claim, String error, Map<String, Object> c) {
        tx.executeWithoutResult(s -> {
            jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'FAILED', error = :e WHERE id = :id").param("e", error).param("id", claim.recipientId).update();
            jdbc.sql("DELETE FROM outreach.suppression WHERE phone_norm = :p AND reason = 'SENT' AND first_campaign_id = :c").param("p", claim.phone).param("c", campaignId).update();
            int fails = ((Number) c.get("consecutive_failures")).intValue() + 1;
            boolean pause = fails >= 3;
            jdbc.sql("UPDATE outreach.campaigns SET failed = failed + 1, consecutive_failures = :f, status = CASE WHEN :p THEN 'PAUSED' ELSE status END, message = CASE WHEN :p THEN 'Paused: 3 failed sends in a row (' || :e || ')' ELSE message END, next_send_at = :n WHERE id = :id")
                    .param("f", fails).param("p", pause).param("e", error).param("n", Timestamp.from(clock.instant().plusMillis(OutreachPolicy.policy().gapMillis(random)))).param("id", campaignId).update();
        });
    }

    private record Claim(long recipientId, long prospectId, String phone, String name, int seq, boolean skipped, Map<String, String> values) {}

    /** Inside one transaction: take the next pending recipient and write its phone into the suppression list. null = nothing left. */
    @SuppressWarnings("unchecked")
    private Claim claim(long campaignId, Map<String, Object> ch) {
        Map<String, Object> r = jdbc.sql("SELECT r.id, r.prospect_id, r.phone_norm, r.seq, p.name, p.type, p.category, p.city, p.governorate FROM outreach.campaign_recipients r JOIN outreach.prospects p ON p.id = r.prospect_id " +
                        "WHERE r.campaign_id = :c AND r.status = 'PENDING' ORDER BY r.seq, r.id LIMIT 1 FOR UPDATE OF r SKIP LOCKED").param("c", campaignId).query().listOfRows().stream().findFirst().orElse(null);
        if (r == null) return null;
        long rid = ((Number) r.get("id")).longValue();
        String phone = (String) r.get("phone_norm");
        List<String> types = typesOf(ch.get("types"));
        if (!types.contains((String) r.get("type"))) { skip(rid, campaignId, "TYPE_MISMATCH"); return new Claim(rid, 0, phone, "", 0, true, Map.of()); }
        int inserted = jdbc.sql("INSERT INTO outreach.suppression (phone_norm, reason, first_campaign_id) VALUES (:p, 'SENT', :c) ON CONFLICT (phone_norm) DO NOTHING").param("p", phone).param("c", campaignId).update();
        if (inserted == 0) { skip(rid, campaignId, "ALREADY_MESSAGED"); return new Claim(rid, 0, phone, "", 0, true, Map.of()); }
        jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SENDING', claimed_at = now() WHERE id = :id").param("id", rid).update();
        Map<String, String> v = new LinkedHashMap<>();
        v.put("name", (String) r.get("name")); v.put("city", (String) r.get("city")); v.put("category", (String) r.get("category"));
        v.put("governorate", r.get("governorate") == null ? null : com.platform.legal.EgyptPlaces.get((String) r.get("governorate")).map(com.platform.legal.EgyptPlaces.Place::nameAr).orElse(null));
        v.put("type", switch ((String) r.get("type")) { case "LAWYER" -> "المحاماة"; case "CLINIC" -> "العيادة"; case "SERVICE" -> "الخدمة"; default -> "المتجر"; });
        return new Claim(rid, ((Number) r.get("prospect_id")).longValue(), phone, (String) r.get("name"), ((Number) r.get("seq")).intValue(), false, v);
    }

    private static List<String> typesOf(Object o) {
        try { return o instanceof java.sql.Array a ? List.of((String[]) a.getArray()) : List.of(); } catch (java.sql.SQLException e) { return List.of(); }
    }

    private void skip(long recipientId, long campaignId, String reason) {
        jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SKIPPED', skip_reason = :r WHERE id = :id").param("r", reason).param("id", recipientId).update();
        jdbc.sql("UPDATE outreach.campaigns SET skipped = skipped + 1, total = total - 1 WHERE id = :id").param("id", campaignId).update();
    }
}
