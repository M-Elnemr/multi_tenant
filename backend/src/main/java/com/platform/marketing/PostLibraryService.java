package com.platform.marketing;

import com.platform.shared.Rows;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * The shared post library (marketing.library_items): one ready post a day and one reel a week on each office's own Facebook page / Instagram,
 * without AI and without cost to the office. The library is made once by the platform and shared by every office, so it costs the same for ten
 * offices or a million. To keep each copy its own (and not look like the same post everywhere), every office starts at its own point in the list,
 * posts at its own time of the evening, on its own reel day, and its caption ends with its own name, phone, website and city tags.
 * Posts go through the normal scheduler (SocialService.publishDue), so they show in the office's list and use its connected pages.
 */
@Service
public class PostLibraryService {
    private static final Logger log = LoggerFactory.getLogger(PostLibraryService.class);

    private final JdbcClient jdbc;
    private final String rootDomain;

    public PostLibraryService(JdbcClient jdbc, @Value("${app.platform.root-domain}") String rootDomain) {
        this.jdbc = jdbc;
        this.rootDomain = rootDomain;
    }

    /** Every hour (from 9 am office time): tomorrow never, today once — the day's post and, on the office's reel day, its reel. */
    @Scheduled(cron = "0 15 * * * *")
    public void hourly() {
        try { runDue(ZonedDateTime.now()); } catch (RuntimeException e) { log.warn("Post library run failed: {}", e.getMessage()); }
    }

    /** Public for tests: plans for every office that turned the library on, as of {@code now}. Returns how many posts were scheduled. */
    public int runDue(ZonedDateTime now) {
        int made = 0;
        for (var o : jdbc.sql("""
                SELECT p.tenant_id, t.timezone, coalesce(p.post_library_since, CURRENT_DATE) AS since FROM legal.profiles p JOIN core.tenants t ON t.id = p.tenant_id
                WHERE p.post_library AND t.status NOT IN ('SUSPENDED','CANCELLED','ARCHIVED')
                  AND EXISTS (SELECT 1 FROM chat.channels c WHERE c.tenant_id = p.tenant_id AND c.status = 'ACTIVE' AND c.platform IN ('FACEBOOK','INSTAGRAM'))
                """).query().listOfRows()) {
            UUID tenant = (UUID) o.get("tenant_id");
            ZoneId tz;
            try { tz = ZoneId.of((String) o.get("timezone")); } catch (RuntimeException e) { tz = ZoneId.of("Africa/Cairo"); }
            ZonedDateTime local = now.withZoneSameInstant(tz);
            if (local.getHour() < 9 || local.getHour() >= 22) continue;
            LocalDate since = ((java.sql.Date) o.get("since")).toLocalDate();
            try {
                if (plan(tenant, "POST", "LAWYER", local, since)) made++;
                int reelDay = 1 + Math.floorMod(seed(tenant) / 7, 7);   // the office's own weekday for its reel
                if (local.getDayOfWeek() == DayOfWeek.of(reelDay) && plan(tenant, "REEL", "LAWYER", local, since)) made++;
            } catch (RuntimeException e) {
                log.warn("Post library for {} failed: {}", tenant, e.getMessage());
            }
        }
        return made;
    }

    /** Schedules today's item of one kind for one office (once per day). False when already done today or nothing fits. */
    boolean plan(UUID tenant, String kind, String type, ZonedDateTime local, LocalDate since) {
        LocalDate today = local.toLocalDate();
        if (jdbc.sql("SELECT count(*) FROM marketing.library_log WHERE tenant_id = :t AND day = :d AND kind = :k").param("t", tenant).param("d", today).param("k", kind).query(Long.class).single() > 0) return false;
        var items = jdbc.sql("SELECT id, caption, image_path, video_path FROM marketing.library_items WHERE tenant_type = :ty AND kind = :k AND active ORDER BY seq")
                .param("ty", type).param("k", kind).query().listOfRows();
        if (items.isEmpty()) return false;
        long step = "POST".equals(kind) ? ChronoUnit.DAYS.between(since, today) : ChronoUnit.WEEKS.between(since, today);
        var item = items.get((int) Math.floorMod(step + seed(tenant), items.size()));
        List<String> channels = new ArrayList<>();
        for (String c : jdbc.sql("SELECT DISTINCT platform FROM chat.channels WHERE tenant_id = :t AND status = 'ACTIVE' AND platform IN ('FACEBOOK','INSTAGRAM')").param("t", tenant).query(String.class).list())
            if (!"INSTAGRAM".equals(c) || item.get("image_path") != null || item.get("video_path") != null) channels.add(c);
        if (channels.isEmpty()) return false;
        // the office's own minute of the evening (18:30 to 21:00 for posts, 20:00 to 21:30 for reels); a late start the same day posts soon instead
        int minutes = "POST".equals(kind) ? 18 * 60 + 30 + Math.floorMod(seed(tenant), 150) : 20 * 60 + Math.floorMod(seed(tenant) / 3, 90);
        ZonedDateTime at = today.atTime(LocalTime.of(minutes / 60, minutes % 60)).atZone(local.getZone());
        if (at.isBefore(local.plusMinutes(5))) at = local.plusMinutes(10);
        String caption = item.get("caption") + signature(tenant);
        UUID post = jdbc.sql("""
                INSERT INTO marketing.posts (tenant_id, kind, channels, caption, image_url, video_url, status, scheduled_at, library_item_id)
                VALUES (:t, 'LIBRARY', CAST(:ch AS text[]), :c, :img, :vid, 'SCHEDULED', :at, :item) RETURNING id
                """).param("t", tenant).param("ch", "{" + String.join(",", channels) + "}").param("c", caption).param("img", abs((String) item.get("image_path")))
                .param("vid", abs((String) item.get("video_path"))).param("at", Timestamp.from(at.toInstant())).param("item", item.get("id")).query(UUID.class).single();
        jdbc.sql("INSERT INTO marketing.library_log (tenant_id, day, kind, item_id, post_id) VALUES (:t, :d, :k, :i, :p)")
                .param("t", tenant).param("d", today).param("k", kind).param("i", item.get("id")).param("p", post).update();
        return true;
    }

    /** The office's own lines under every library post: name, phone, booking link and city tags (also what makes each copy different). */
    String signature(UUID tenant) {
        var r = jdbc.sql("""
                SELECT p.title, p.display_name, p.phone, p.office_city, p.booking_enabled,
                       (SELECT d.host FROM core.tenant_domains d WHERE d.tenant_id = p.tenant_id AND d.is_verified ORDER BY d.is_primary DESC, (d.kind = 'CUSTOM') DESC, d.created_at LIMIT 1) AS host
                FROM legal.profiles p WHERE p.tenant_id = :t
                """).param("t", tenant).query().singleRow();
        String title = (String) r.get("title");
        StringBuilder b = new StringBuilder("\n\n— ").append(title == null || title.isBlank() ? "" : title + " ").append(r.get("display_name"));
        if (r.get("phone") instanceof String ph && !ph.isBlank()) b.append("\n📞 ").append(ph);
        if (r.get("host") != null) b.append(Boolean.TRUE.equals(r.get("booking_enabled")) ? "\n📅 احجز استشارتك: https://" + r.get("host") + "/book" : "\n🌐 https://" + r.get("host"));
        b.append("\n\n#محامي #استشارة_قانونية");
        if (r.get("office_city") instanceof String city && !city.isBlank()) b.append(" #محامي_").append(city.trim().replaceAll("\\s+", "_"));
        return b.toString();
    }

    /** The library as an office sees it (preview), and its own library posts (scheduled and done). */
    public Map<String, Object> overview(UUID tenant) {
        var items = Rows.camel(jdbc.sql("SELECT id, kind, seq, caption, image_path, video_path FROM marketing.library_items WHERE tenant_type = 'LAWYER' AND active ORDER BY kind, seq").query().listOfRows());
        var posts = Rows.camel(jdbc.sql("""
                SELECT p.id, p.status, p.scheduled_at, p.posted_at, to_json(p.channels)::text AS channels, p.results::text AS results, i.kind, i.seq, i.image_path FROM marketing.posts p
                LEFT JOIN marketing.library_items i ON i.id = p.library_item_id WHERE p.tenant_id = :t AND p.kind = 'LIBRARY' ORDER BY coalesce(p.scheduled_at, p.created_at) DESC LIMIT 30
                """).param("t", tenant).query().listOfRows());
        for (var p : posts) { p.put("results", Rows.jsonList(p.get("results"))); p.put("channels", Rows.jsonList(p.get("channels"))); }
        boolean connected = jdbc.sql("SELECT count(*) FROM chat.channels WHERE tenant_id = :t AND status = 'ACTIVE' AND platform IN ('FACEBOOK','INSTAGRAM')").param("t", tenant).query(Long.class).single() > 0;
        return Map.of("items", items, "posts", posts, "connected", connected, "signature", signature(tenant));
    }

    private String abs(String path) { return path == null || path.isBlank() ? null : path.startsWith("http") ? path : "https://" + rootDomain + path; }

    /** A stable number per office: where it starts in the list, its minute and its reel day. */
    static int seed(UUID tenant) { return Math.floorMod(tenant.hashCode(), 10_000); }
}
