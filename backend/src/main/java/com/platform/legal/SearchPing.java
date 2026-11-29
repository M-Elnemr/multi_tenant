package com.platform.legal;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Tells search engines that a law office's pages changed (IndexNow: Bing, Yandex, Seznam, Naver; Bing also feeds Copilot/ChatGPT search). Google has
 * no ping since 2023: it re-reads the sitemaps (each page lists all the office's pages) and the directory links. The key is served at
 * https://{host}/indexnow.txt by the web app. Off when no key is set; at most once per office every 10 minutes; never blocks a save.
 */
@Component
public class SearchPing {
    private static final Logger log = LoggerFactory.getLogger(SearchPing.class);
    private final JdbcClient jdbc;
    private final String key;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final Map<UUID, Long> last = new ConcurrentHashMap<>();

    public SearchPing(JdbcClient jdbc, @Value("${app.seo.indexnow-key:}") String key) {
        this.jdbc = jdbc;
        this.key = key == null ? "" : key.trim();
    }

    public boolean enabled() { return key.length() >= 8; }

    /** The office's public pages changed (profile, services, hours): ask search engines to re-read them. */
    public void officeChanged(UUID tenantId) {
        if (!enabled()) return;
        long now = System.currentTimeMillis();
        Long prev = last.get(tenantId);
        if (prev != null && now - prev < 10 * 60_000L) return;
        last.put(tenantId, now);
        try {
            var r = jdbc.sql("""
                    SELECT p.practice_areas::text AS areas, p.booking_enabled,
                           (SELECT d.host FROM core.tenant_domains d WHERE d.tenant_id = p.tenant_id AND d.is_verified ORDER BY d.is_primary DESC, (d.kind = 'CUSTOM') DESC, d.created_at LIMIT 1) AS host
                    FROM legal.profiles p WHERE p.tenant_id = :t
                    """).param("t", tenantId).query().listOfRows().stream().findFirst().orElse(null);
            if (r == null || r.get("host") == null) return;
            String host = (String) r.get("host"), base = "https://" + host;
            List<String> urls = new ArrayList<>(List.of(base + "/"));
            for (Object o : com.platform.shared.Rows.jsonList(r.get("areas")))
                if (o instanceof Map<?, ?> m && m.get("key") instanceof String k) urls.add(base + "/areas/" + java.net.URLEncoder.encode(k, java.nio.charset.StandardCharsets.UTF_8));
            if (Boolean.TRUE.equals(r.get("booking_enabled"))) urls.add(base + "/book");
            String body = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(Map.of("host", host, "key", key, "keyLocation", base + "/indexnow.txt", "urlList", urls));
            http.sendAsync(HttpRequest.newBuilder(URI.create("https://api.indexnow.org/indexnow")).timeout(Duration.ofSeconds(10))
                            .header("Content-Type", "application/json; charset=utf-8").POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.discarding())
                    .whenComplete((res, err) -> { if (err != null) log.debug("IndexNow ping failed: {}", err.getMessage()); else log.debug("IndexNow {} for {}", res.statusCode(), host); });
        } catch (Exception e) {
            log.debug("IndexNow ping skipped: {}", e.getMessage());
        }
    }
}
