package com.platform.outreach;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.legal.EgyptPlaces;
import com.platform.shared.BusinessException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Scrape jobs started from the admin screen. The work is done by the scraper container (infra/scraper); this service starts a job there, polls it every few
 * seconds and, when it finishes, imports its rows through the normal import path (so dedupe and cleaning are identical to every other source). Nothing is ever sent.
 */
@Service
public class ScrapeJobService {
    private static final Logger log = LoggerFactory.getLogger(ScrapeJobService.class);
    private static final Map<String, String> TOOL_SOURCE = Map.of("GMAPS", "MAPS", "SCRAPY", "DIRECTORY", "CRAWLEE", "BROWSER");
    private static final Map<String, String> TOS = Map.of("GMAPS", "Google Maps: against its terms, low volume", "SCRAPY", "public pages, robots.txt obeyed",
            "CRAWLEE", "public pages without login (may be against the site's terms)");
    private final JdbcClient jdbc;
    private final ProspectImportService imports;
    private final ObjectMapper json = new ObjectMapper();
    // plain HTTP/1.1: the default client offers an HTTP/2 upgrade on a POST, and the scraper's server then ignores the body and answers 422
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build();
    private volatile String base;
    private volatile String secret;

    public ScrapeJobService(JdbcClient jdbc, ProspectImportService imports, @Value("${app.outreach.scraper.url:}") String base, @Value("${app.outreach.scraper.secret:}") String secret) {
        this.jdbc = jdbc; this.imports = imports; this.base = base; this.secret = secret;
    }

    /** Points the service at a scraper (used by tests). */
    public void configure(String base, String secret) { this.base = base; this.secret = secret; }

    public boolean configured() { return base != null && !base.isBlank() && secret != null && !secret.isBlank(); }

    /** The scraper's state (free memory, running job) or a reason why it is not available. */
    public Map<String, Object> health() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("configured", configured());
        if (!configured()) { out.put("ok", false); return out; }
        try { JsonNode n = call("GET", "/health", null); out.put("ok", true); out.put("freeMb", n.path("freeMb").asInt()); out.put("running", n.path("running").size()); out.put("queued", n.path("queued").asInt()); }
        catch (BusinessException e) { out.put("ok", false); out.put("error", e.getMessage()); }
        return out;
    }

    public Map<String, Object> start(String tool, String query, List<String> urls, String typeHint, String area, int max, UUID by) {
        String t = tool == null ? "" : tool.trim().toUpperCase();
        if (!TOOL_SOURCE.containsKey(t)) throw BusinessException.badRequest("BAD_TOOL", "Pick Google Maps, Scrapy or Crawlee");
        if (area != null && !area.isBlank() && !EgyptPlaces.isKey(area)) throw BusinessException.badRequest("BAD_PLACE", "Unknown place");
        String hint = typeHint == null || typeHint.isBlank() ? null : typeHint.trim().toUpperCase();
        if (hint != null && !List.of("STORE", "CLINIC", "LAWYER", "SERVICE").contains(hint)) throw BusinessException.badRequest("BAD_TYPE", "Unknown type");
        int cap = Math.max(1, Math.min(max <= 0 ? 100 : max, t.equals("GMAPS") ? 500 : 100));
        List<String> u = urls == null ? List.of() : urls.stream().map(String::trim).filter(x -> !x.isEmpty()).toList();
        if (t.equals("GMAPS") ? (query == null || query.trim().length() < 3) : u.isEmpty()) throw BusinessException.badRequest("MISSING_INPUT", t.equals("GMAPS") ? "Write what to search for, like «محامي في الزقازيق»" : "Give at least one page address");
        if (!configured()) throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "SCRAPER_NOT_CONFIGURED", "The scraper is not set up on this server");
        long id = jdbc.sql("INSERT INTO outreach.scrape_jobs (tool, query, type_hint, area, max_results, urls, created_by) VALUES (:t, :q, :h, :a, :m, CAST(:u AS text[]), :b) RETURNING id")
                .param("t", t).param("q", query == null ? String.join(" ", u) : query.trim()).param("h", hint).param("a", area == null || area.isBlank() ? null : area).param("m", cap)
                .param("u", ProspectImportService.pgArray(u)).param("b", by).query(Long.class).single();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("tool", t.toLowerCase()); body.put("max", cap);
        if (t.equals("GMAPS")) body.put("query", query.trim()); else body.put("urls", u);
        try {
            JsonNode r = call("POST", "/jobs", body);
            jdbc.sql("UPDATE outreach.scrape_jobs SET remote_id = :r, status = 'RUNNING', started_at = now() WHERE id = :id").param("r", r.path("id").asText()).param("id", id).update();
        } catch (BusinessException e) {
            jdbc.sql("UPDATE outreach.scrape_jobs SET status = 'FAILED', message = :m, finished_at = now() WHERE id = :id").param("m", clip(e.getMessage())).param("id", id).update();
            throw e;
        }
        return Map.of("id", id);
    }

    public Map<String, Object> list(int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 20 : size);
        var rows = jdbc.sql("SELECT id, tool, query, type_hint, area, max_results, status, found, created, merged, message, created_at, started_at, finished_at FROM outreach.scrape_jobs ORDER BY id DESC LIMIT :l OFFSET :o")
                .param("l", pg.pageSize()).param("o", pg.offset()).query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList();
        return pg.wrap(rows, jdbc.sql("SELECT count(*) FROM outreach.scrape_jobs").query(Long.class).single());
    }

    public Map<String, Object> get(long id) {
        return jdbc.sql("SELECT id, tool, query, type_hint, area, max_results, status, found, created, merged, message, created_at, started_at, finished_at FROM outreach.scrape_jobs WHERE id = :id")
                .param("id", id).query().listOfRows().stream().findFirst().map(com.platform.shared.Rows::camel).orElseThrow(() -> BusinessException.notFound("JOB_NOT_FOUND", "Job not found"));
    }

    public Map<String, Object> cancel(long id) {
        Map<String, Object> j = get(id);
        String remote = jdbc.sql("SELECT remote_id FROM outreach.scrape_jobs WHERE id = :id").param("id", id).query(String.class).optional().orElse(null);
        if (remote != null && List.of("RUNNING", "QUEUED").contains(j.get("status"))) {
            try { call("POST", "/jobs/" + remote + "/cancel", null); } catch (BusinessException ignored) { /* the poll below settles it */ }
        }
        jdbc.sql("UPDATE outreach.scrape_jobs SET status = 'CANCELLED', message = 'stopped by the admin', finished_at = now() WHERE id = :id AND status IN ('QUEUED','RUNNING')").param("id", id).update();
        return get(id);
    }

    /** Looks at every active job: updates its progress and imports its rows once when the scraper says it is done. */
    @Scheduled(fixedDelay = 5_000, initialDelay = 45_000)
    public void poll() {
        if (!configured()) return;
        List<Map<String, Object>> active;
        try { active = jdbc.sql("SELECT id, remote_id, tool, type_hint, area FROM outreach.scrape_jobs WHERE status = 'RUNNING' AND remote_id IS NOT NULL").query().listOfRows(); }
        catch (RuntimeException e) { return; }
        for (Map<String, Object> j : active) {
            long id = ((Number) j.get("id")).longValue();
            try { pollOne(id, (String) j.get("remote_id"), (String) j.get("tool"), (String) j.get("type_hint"), (String) j.get("area")); }
            catch (BusinessException e) {
                if ("NOT_FOUND".equals(e.getCode())) fail(id, "the scraper restarted and lost this job");
                else log.debug("scrape job {} poll: {}", id, e.getMessage());
            } catch (RuntimeException e) { log.warn("scrape job {} poll failed", id, e); }
        }
    }

    void pollOne(long id, String remote, String tool, String typeHint, String area) {
        JsonNode r = call("GET", "/jobs/" + remote, null);
        String status = r.path("status").asText();
        jdbc.sql("UPDATE outreach.scrape_jobs SET found = :f WHERE id = :id").param("f", r.path("found").asInt()).param("id", id).update();
        if (status.equals("RUNNING") || status.equals("QUEUED")) return;
        if (!status.equals("DONE") && r.path("found").asInt() == 0) {
            jdbc.sql("UPDATE outreach.scrape_jobs SET status = :s, message = :m, finished_at = now() WHERE id = :id AND status = 'RUNNING'").param("s", status.equals("CANCELLED") ? "CANCELLED" : "FAILED").param("m", clip(r.path("message").asText())).param("id", id).update();
            return;
        }
        // claim the import: only one poll may import a job
        if (jdbc.sql("UPDATE outreach.scrape_jobs SET status = 'IMPORTING' WHERE id = :id AND status = 'RUNNING'").param("id", id).update() == 0) return;
        try {
            String placeAr = area == null ? null : EgyptPlaces.get(area).map(EgyptPlaces.Place::nameAr).orElse(null);
            int created = 0, merged = 0, offset = 0;
            while (true) {
                JsonNode page = call("GET", "/jobs/" + remote + "/rows?offset=" + offset + "&limit=200", null);
                JsonNode rows = page.path("rows");
                if (rows.isEmpty()) break;
                List<ImportRow> batch = new ArrayList<>();
                for (JsonNode n : rows) batch.add(toRow(n, placeAr));
                Map<String, Object> res = imports.importBatch(new ImportBatch(tool, TOOL_SOURCE.get(tool), "job-" + id + "-" + offset, typeHint, TOS.get(tool), batch));
                created += (int) res.get("created"); merged += (int) res.get("merged");
                offset += rows.size();
                if (offset >= page.path("total").asInt()) break;
            }
            jdbc.sql("UPDATE outreach.scrape_jobs SET status = 'DONE', created = :c, merged = :m, found = :f, message = :msg, finished_at = now() WHERE id = :id")
                    .param("c", created).param("m", merged).param("f", offset).param("msg", offset + " found, " + created + " new, " + merged + " already known").param("id", id).update();
        } catch (RuntimeException e) {
            log.warn("importing scrape job {} failed", id, e);
            fail(id, "the rows could not be saved: " + e.getMessage());
        }
    }

    private static ImportRow toRow(JsonNode n, String placeAr) {
        List<String> phones = new ArrayList<>();
        for (JsonNode p : n.path("phones")) phones.add(p.asText());
        String gov = text(n, "governorate"), city = text(n, "city"), address = text(n, "address");
        if (placeAr != null && gov == null && city == null && address == null) gov = placeAr;   // the admin searched inside this place, so a row with no place of its own belongs to it
        return new ImportRow(text(n, "externalRef"), text(n, "name"), text(n, "category"), phones, address, city, gov, text(n, "website"), text(n, "facebook"), text(n, "instagram"),
                text(n, "email"), num(n, "lat"), num(n, "lng"), num(n, "rating"), null);
    }

    private static String text(JsonNode n, String k) { return n.hasNonNull(k) && !n.get(k).asText().isBlank() ? n.get(k).asText() : null; }
    private static Double num(JsonNode n, String k) { return n.hasNonNull(k) && n.get(k).isNumber() ? n.get(k).asDouble() : null; }

    private void fail(long id, String msg) {
        jdbc.sql("UPDATE outreach.scrape_jobs SET status = 'FAILED', message = :m, finished_at = now() WHERE id = :id AND status IN ('RUNNING','IMPORTING')").param("m", clip(msg)).param("id", id).update();
    }

    private static String clip(String s) { return s == null ? null : s.length() > 380 ? s.substring(0, 380) : s; }

    private JsonNode call(String method, String path, Object body) {
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(base.replaceAll("/+$", "") + path)).timeout(Duration.ofSeconds(20)).header("X-Scraper-Secret", secret == null ? "" : secret).header("Content-Type", "application/json");
            b = method.equals("POST") ? b.POST(body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))) : b.GET();
            HttpResponse<String> res = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 404) throw new BusinessException(HttpStatus.NOT_FOUND, "NOT_FOUND", "not found");
            if (res.statusCode() == 503) throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "SCRAPER_BUSY", "The server is busy right now (low memory). Try again in a few minutes.");
            if (res.statusCode() == 429) throw new BusinessException(HttpStatus.TOO_MANY_REQUESTS, "SCRAPER_QUEUE_FULL", "Three jobs are already waiting; wait for one to finish.");
            if (res.statusCode() == 400) throw BusinessException.badRequest("SCRAPER_REJECTED", "The scraper refused that input: " + clip(res.body()));
            if (res.statusCode() / 100 != 2) throw new BusinessException(HttpStatus.BAD_GATEWAY, "SCRAPER_ERROR", "The scraper answered " + res.statusCode());
            return json.readTree(res.body());
        } catch (java.io.IOException e) {
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "SCRAPER_DOWN", "The scraper is not reachable");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "SCRAPER_DOWN", "The scraper is not reachable");
        }
    }
}
