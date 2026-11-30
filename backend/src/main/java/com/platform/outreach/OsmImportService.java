package com.platform.outreach;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.legal.EgyptPlaces;
import com.platform.shared.BusinessException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Pulls businesses with a phone number from OpenStreetMap (open data, ODbL) through the free Overpass API for one type and one place.
 * One request at a time and a hard limit per run: it is a shared public service.
 */
@Service
public class OsmImportService {
    private static final String ENDPOINT = "https://overpass-api.de/api/interpreter";
    private static final Map<String, List<String>> FILTERS = Map.of(
            "LAWYER", List.of("[\"office\"~\"^(lawyer|notary)$\"]"),
            "CLINIC", List.of("[\"amenity\"~\"^(clinic|doctors|dentist|hospital|pharmacy)$\"]", "[\"healthcare\"]"),
            "SERVICE", List.of("[\"shop\"~\"^(hairdresser|beauty|massage|laundry|dry_cleaning|car_repair|copyshop)$\"]", "[\"leisure\"=\"fitness_centre\"]", "[\"craft\"]"),
            "STORE", List.of("[\"shop\"]"));

    private final ProspectImportService imports;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(10)).build();
    private final java.util.concurrent.Semaphore one = new java.util.concurrent.Semaphore(1);

    public OsmImportService(ProspectImportService imports) { this.imports = imports; }

    public Map<String, Object> run(String type, String placeKey, int max) {
        List<String> filters = FILTERS.get(type == null ? "" : type.toUpperCase());
        if (filters == null) throw BusinessException.badRequest("BAD_TYPE", "type must be STORE, CLINIC, LAWYER or SERVICE");
        var place = EgyptPlaces.get(placeKey).orElseThrow(() -> BusinessException.badRequest("BAD_PLACE", "Unknown place"));
        int limit = Math.max(1, Math.min(max <= 0 ? 500 : max, 1000));
        if (!one.tryAcquire()) throw new BusinessException(org.springframework.http.HttpStatus.CONFLICT, "OSM_BUSY", "An OpenStreetMap import is already running");
        try {
            StringBuilder q = new StringBuilder("[out:json][timeout:60];area[\"boundary\"=\"administrative\"][\"name:ar\"=\"")
                    .append(place.nameAr().replace("\"", "")).append("\"]->.a;(");
            for (String f : filters) q.append("nwr").append(f).append("[~\"^(phone|contact:phone|mobile|contact:mobile)$\"~\".\"](area.a);");
            q.append(");out center tags ").append(limit).append(";");
            String body;
            try {
                HttpResponse<String> res = http.send(HttpRequest.newBuilder(URI.create(ENDPOINT)).timeout(Duration.ofSeconds(90))
                        .header("Content-Type", "application/x-www-form-urlencoded").header("User-Agent", "platform-outreach/1.0")
                        .POST(HttpRequest.BodyPublishers.ofString("data=" + URLEncoder.encode(q.toString(), StandardCharsets.UTF_8))).build(), HttpResponse.BodyHandlers.ofString());
                if (res.statusCode() != 200) throw new BusinessException(org.springframework.http.HttpStatus.BAD_GATEWAY, "OSM_FAILED", "OpenStreetMap answered " + res.statusCode() + "; try again in a minute");
                body = res.body();
            } catch (java.io.IOException | InterruptedException e) {
                if (e instanceof InterruptedException) Thread.currentThread().interrupt();
                throw new BusinessException(org.springframework.http.HttpStatus.BAD_GATEWAY, "OSM_FAILED", "Could not reach OpenStreetMap; try again in a minute");
            }
            List<ImportRow> rows = parse(body, place.nameAr());
            Map<String, Object> out = new java.util.LinkedHashMap<>(rows.isEmpty() ? Map.of("created", 0, "merged", 0, "rejected", 0) : imports.importBatch(
                    new ImportBatch("OVERPASS", "OSM", "osm-" + type + "-" + placeKey + "-" + System.currentTimeMillis(), type, "open data (ODbL), openstreetmap.org", rows)));
            out.put("found", rows.size());
            return out;
        } finally { one.release(); }
    }

    List<ImportRow> parse(String body, String placeNameAr) {
        List<ImportRow> rows = new ArrayList<>();
        try {
            for (JsonNode el : json.readTree(body).path("elements")) {
                JsonNode t = el.path("tags");
                String name = first(t, "name:ar", "name", "name:en");
                if (name == null) continue;
                List<String> phones = new ArrayList<>();
                for (String k : List.of("phone", "contact:phone", "mobile", "contact:mobile")) if (t.hasNonNull(k)) for (String p : t.get(k).asText().split("[;,/]")) if (!p.isBlank()) phones.add(p.trim());
                String street = first(t, "addr:street:ar", "addr:street"), no = first(t, "addr:housenumber");
                String address = street == null ? first(t, "addr:full") : (no == null ? street : street + " " + no);
                String city = first(t, "addr:city:ar", "addr:city", "addr:suburb");
                JsonNode c = el.has("center") ? el.get("center") : el;
                rows.add(new ImportRow("osm:" + el.path("type").asText() + "/" + el.path("id").asText(), name,
                        first(t, "healthcare:speciality", "amenity", "shop", "office", "craft", "leisure"), phones, address, city == null ? placeNameAr : city, placeNameAr,
                        first(t, "website", "contact:website"), first(t, "contact:facebook", "facebook"), first(t, "contact:instagram", "instagram"), first(t, "email", "contact:email"),
                        c.has("lat") ? c.get("lat").asDouble() : null, c.has("lon") ? c.get("lon").asDouble() : null, null, null));
            }
        } catch (java.io.IOException e) { throw new BusinessException(org.springframework.http.HttpStatus.BAD_GATEWAY, "OSM_FAILED", "OpenStreetMap sent an unreadable answer"); }
        return rows;
    }

    private static String first(JsonNode t, String... keys) {
        for (String k : keys) if (t.hasNonNull(k) && !t.get(k).asText().isBlank()) return t.get(k).asText().trim();
        return null;
    }
}
