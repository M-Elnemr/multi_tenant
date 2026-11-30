package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The admin's outreach module: prospects, groups, imports, import keys. Everything needs platform.outreach.manage. */
@RestController
@RequestMapping("/api/v1/platform/outreach")
@PreAuthorize("hasAuthority('platform.outreach.manage')")
public class OutreachAdminController {
    private final ImportTokenService tokens;
    private final OutreachProspects prospects;
    private final GroupService groups;
    private final CsvImportService csv;
    private final OsmImportService osm;
    private final ScrapeJobService scrapes;

    public OutreachAdminController(ImportTokenService tokens, OutreachProspects prospects, GroupService groups, CsvImportService csv, OsmImportService osm, ScrapeJobService scrapes) {
        this.tokens = tokens; this.prospects = prospects; this.groups = groups; this.csv = csv; this.osm = osm; this.scrapes = scrapes;
    }

    /** The places the filters and the scrape form offer (governorates and big districts). */
    @GetMapping("/places")
    public Object places() { return com.platform.legal.EgyptPlaces.catalog(); }

    // ---- overview
    @GetMapping("/stats")
    public Map<String, Object> stats() { return prospects.stats(); }

    // ---- prospects
    @GetMapping("/prospects")
    public Map<String, Object> prospects(@RequestParam Map<String, String> q) {
        return prospects.list(OutreachProspects.Filter.of(q), num(q.get("page")), num(q.get("size")), q.get("sort"));
    }

    @GetMapping("/prospects/{id}")
    public Map<String, Object> prospect(@PathVariable long id) { return prospects.get(id); }

    @PatchMapping("/prospects/{id}")
    public void updateProspect(@PathVariable long id, @RequestBody Map<String, Object> body) { prospects.update(id, body); }

    // ---- groups
    @GetMapping("/groups")
    public Map<String, Object> groups(@RequestParam(required = false) String q, @RequestParam(required = false) String type, @RequestParam(defaultValue = "false") boolean archived,
                                      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "30") int size) { return groups.list(q, type, archived, page, size); }

    @PostMapping("/groups")
    public Map<String, Object> createGroup(@RequestBody Map<String, String> body, Authentication a) { return groups.create(body.get("name"), body.get("note"), (UUID) a.getPrincipal()); }

    @GetMapping("/groups/{id}")
    public Map<String, Object> group(@PathVariable long id) { return groups.get(id); }

    @PatchMapping("/groups/{id}")
    public void updateGroup(@PathVariable long id, @RequestBody Map<String, Object> body) {
        groups.update(id, (String) body.get("name"), (String) body.get("note"), body.get("archived") == null ? null : Boolean.valueOf(body.get("archived").toString()));
    }

    @DeleteMapping("/groups/{id}")
    public void deleteGroup(@PathVariable long id) { groups.delete(id); }

    @GetMapping("/groups/{id}/members")
    public Map<String, Object> members(@PathVariable long id, @RequestParam Map<String, String> q) {
        return groups.members(id, OutreachProspects.Filter.of(q), num(q.get("page")), num(q.get("size")), q.get("sort"));
    }

    /** Body: { ids: [..] } and/or { filter: {q,type,governorate,status,hasPhone,messaged,minQuality} } to add everything that matches. */
    @PostMapping("/groups/{id}/members")
    @SuppressWarnings("unchecked")
    public Map<String, Object> addMembers(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return groups.addMembers(id, longs(body.get("ids")), body.get("filter") instanceof Map<?, ?> m ? (Map<String, Object>) m : null);
    }

    @PostMapping("/groups/{id}/members/remove")
    @SuppressWarnings("unchecked")
    public Map<String, Object> removeMembers(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return groups.removeMembers(id, longs(body.get("ids")), body.get("filter") instanceof Map<?, ?> m ? (Map<String, Object>) m : null);
    }

    /** Folds other groups into this one. Body: { sourceIds: [..], deleteSources: false }. */
    @PostMapping("/groups/{id}/merge")
    public Map<String, Object> merge(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return groups.merge(id, longs(body.get("sourceIds")), Boolean.TRUE.equals(body.get("deleteSources")));
    }

    // ---- imports
    @PostMapping("/imports/csv/preview")
    public Map<String, Object> csvPreview(@RequestParam("file") MultipartFile file) throws IOException { return csv.preview(TableReader.read(file.getOriginalFilename(), file.getBytes())); }

    /** Form: file, typeHint (optional), mapping (optional JSON array: the field for each column, null to skip). */
    @PostMapping("/imports/csv")
    public Map<String, Object> csvImport(@RequestParam("file") MultipartFile file, @RequestParam(required = false) String typeHint, @RequestParam(required = false) String mapping) throws IOException {
        List<String> map = null;
        if (mapping != null && !mapping.isBlank()) {
            try { map = new com.fasterxml.jackson.databind.ObjectMapper().readValue(mapping, new com.fasterxml.jackson.core.type.TypeReference<List<String>>() {}); }
            catch (IOException e) { throw BusinessException.badRequest("BAD_MAPPING", "The column mapping is not valid"); }
        }
        return csv.importRows(TableReader.read(file.getOriginalFilename(), file.getBytes()), map, typeHint, file.getOriginalFilename());
    }

    /** Pulls clinics / lawyers / shops / services with a phone from OpenStreetMap for one place. Body: { type, place, max }. */
    @PostMapping("/imports/osm")
    public Map<String, Object> osmImport(@RequestBody Map<String, Object> body) {
        return osm.run((String) body.get("type"), (String) body.get("place"), body.get("max") == null ? 500 : Integer.parseInt(body.get("max").toString()));
    }

    // ---- scrape jobs (run by the scraper container on the server)
    @GetMapping("/scraper/health")
    public Map<String, Object> scraperHealth() { return scrapes.health(); }

    @GetMapping("/scrape-jobs")
    public Map<String, Object> scrapeJobs(@RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int size) { return scrapes.list(page, size); }

    @GetMapping("/scrape-jobs/{id}")
    public Map<String, Object> scrapeJob(@PathVariable long id) { return scrapes.get(id); }

    /** Body: { tool: GMAPS|SCRAPY|CRAWLEE, query (GMAPS), urls[] (SCRAPY/CRAWLEE), typeHint, area (place key), max }. */
    @PostMapping("/scrape-jobs")
    public Map<String, Object> startScrape(@RequestBody Map<String, Object> body, Authentication a) {
        return scrapes.start((String) body.get("tool"), (String) body.get("query"), strings(body.get("urls")), (String) body.get("typeHint"), (String) body.get("area"),
                body.get("max") == null ? 0 : Integer.parseInt(body.get("max").toString()), (UUID) a.getPrincipal());
    }

    @PostMapping("/scrape-jobs/{id}/cancel")
    public Map<String, Object> cancelScrape(@PathVariable long id) { return scrapes.cancel(id); }

    // ---- import keys
    @GetMapping("/import-tokens")
    public Object listTokens() { return tokens.list(); }

    @PostMapping("/import-tokens")
    public Map<String, Object> createToken(@RequestBody(required = false) Map<String, String> body) { return tokens.create(body == null ? null : body.get("name")); }

    @DeleteMapping("/import-tokens/{id}")
    public void revokeToken(@PathVariable long id) { tokens.revoke(id); }

    private static int num(String s) { try { return s == null ? 0 : Integer.parseInt(s); } catch (NumberFormatException e) { return 0; } }

    private static List<String> strings(Object o) {
        if (!(o instanceof List<?> l)) return List.of();
        return l.stream().map(Object::toString).toList();
    }

    private static List<Long> longs(Object o) {
        if (!(o instanceof List<?> l)) return List.of();
        return l.stream().map(x -> Long.valueOf(x.toString())).toList();
    }
}
