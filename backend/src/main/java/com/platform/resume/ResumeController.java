package com.platform.resume;

import com.platform.shared.BusinessException;
import com.platform.shared.ClientInfo;
import com.platform.shared.Rows;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Elmanassa Resume API. Everything under /me needs the person's own session token (X-Resume-Token, sent by the web app's server); every query is scoped to that
 * account in the service layer, so another person's ids simply do not exist for the caller. Only /public/** is open, and it serves nothing that is not published.
 */
@RestController
@RequestMapping("/api/v1/resume")
public class ResumeController {
    private final ResumeAccounts accounts;
    private final ResumeProfiles profiles;
    private final ResumeSections sections;
    private final ResumeFiles files;
    private final CvService cvs;
    private final AtsService ats;
    private final CoverLetterService letters;
    private final JdbcClient jdbc;
    private final ResumeBilling billing;
    private final com.platform.shared.RateLimitStore limiter;

    public ResumeController(ResumeAccounts accounts, ResumeProfiles profiles, ResumeSections sections, ResumeFiles files, CvService cvs, AtsService ats, CoverLetterService letters, JdbcClient jdbc, ResumeBilling billing, com.platform.shared.RateLimitStore limiter) {
        this.limiter = limiter;
        this.accounts = accounts;
        this.profiles = profiles;
        this.sections = sections;
        this.files = files;
        this.cvs = cvs;
        this.ats = ats;
        this.letters = letters;
        this.jdbc = jdbc;
        this.billing = billing;
    }

    /**
     * The signed-in account. When its trial / paid period is over the account is read-only: reading still works (so people can see and keep
     * their data) but every change, and the CV PDF, needs a subscription. Billing, password, account and delete stay open.
     */
    private UUID me(String token) {
        UUID id = accounts.require(token);
        var attrs = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        if (attrs instanceof org.springframework.web.context.request.ServletRequestAttributes sra) {
            String method = sra.getRequest().getMethod(), path = sra.getRequest().getRequestURI();
            boolean open = path.contains("/me/billing") || path.endsWith("/me/password") || path.endsWith("/me/delete") || path.endsWith("/me/account") || path.endsWith("/me/resend-verification");
            boolean read = "GET".equals(method) && !path.endsWith("/pdf");
            if (!open && !read) billing.requireActive(id);
        }
        return id;
    }

    private static UUID id(String s) {
        try { return UUID.fromString(s); } catch (IllegalArgumentException e) { throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found"); }
    }

    // ---- accounts ------------------------------------------------------------------------------------------------------------------------

    @PostMapping("/auth/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, Object> body, HttpServletRequest req) { return ResponseEntity.status(201).body(accounts.register(body, ClientInfo.ip(req))); }

    @PostMapping("/auth/login")
    public Map<String, Object> login(@RequestBody Map<String, Object> body, HttpServletRequest req) { return accounts.login(body, ClientInfo.ip(req)); }

    @PostMapping("/auth/logout")
    public Map<String, Object> logout(@RequestHeader(value = "X-Resume-Token", required = false) String t) { accounts.logout(t); return Map.of("ok", true); }

    @PostMapping("/auth/forgot")
    public Map<String, Object> forgot(@RequestBody Map<String, Object> body, HttpServletRequest req) { accounts.forgot(body, ClientInfo.ip(req)); return Map.of("ok", true); }

    @PostMapping("/auth/reset")
    public Map<String, Object> reset(@RequestBody Map<String, Object> body, HttpServletRequest req) { accounts.reset(body, ClientInfo.ip(req)); return Map.of("ok", true); }

    @PostMapping("/auth/verify")
    public Map<String, Object> verify(@RequestBody Map<String, Object> body) { accounts.verify(body.get("token") instanceof String s ? s : ""); return Map.of("ok", true); }

    @PostMapping("/me/resend-verification")
    public Map<String, Object> resend(@RequestHeader(value = "X-Resume-Token", required = false) String t) { accounts.resendVerification(me(t)); return Map.of("ok", true); }

    @GetMapping("/config")
    public Map<String, Object> config() { return Map.of("mailEnabled", accounts.mailEnabled(), "aiAvailable", letters.aiAvailable(), "templates", CvService.TEMPLATES); }

    @GetMapping("/me")
    public Map<String, Object> account(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return accounts.account(me(t)); }

    @PutMapping("/me/account")
    public Map<String, Object> updateAccount(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return accounts.updateAccount(me(t), body); }

    @PostMapping("/me/password")
    public Map<String, Object> password(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { accounts.changePassword(me(t), t, body); return Map.of("ok", true); }

    @PostMapping("/me/delete")
    public Map<String, Object> deleteAccount(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { accounts.delete(me(t), body); return Map.of("ok", true); }

    @GetMapping("/me/billing")
    public Map<String, Object> billingStatus(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return billing.status(me(t)); }

    @PostMapping("/me/billing/request")
    public Map<String, Object> billingRequest(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return billing.request(me(t), body); }

    @GetMapping("/me/overview")
    public Map<String, Object> overview(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return profiles.overview(me(t)); }

    // ---- profile ---------------------------------------------------------------------------------------------------------------------------

    @GetMapping("/me/profile")
    public Map<String, Object> profile(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return profiles.settings(me(t)); }

    @PutMapping("/me/profile")
    public Map<String, Object> saveProfile(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return profiles.updateSettings(me(t), body); }

    @GetMapping("/me/profile/texts/{lang}")
    public Map<String, Object> texts(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String lang) { return profiles.texts(me(t), lang); }

    @PutMapping("/me/profile/texts/{lang}")
    public Map<String, Object> saveTexts(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String lang, @RequestBody Map<String, Object> body) { return profiles.saveTexts(me(t), lang, body); }

    @GetMapping("/me/profile/username-check")
    public Map<String, Object> usernameCheck(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestParam String u) { return profiles.usernameAvailable(me(t), u); }

    @PostMapping("/me/profile/username")
    public Map<String, Object> username(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return profiles.changeUsername(me(t), body); }

    @PostMapping("/me/profile/publish")
    public Map<String, Object> publish(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return profiles.publish(me(t), body); }

    @GetMapping("/me/completion")
    public Map<String, Object> completion(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return profiles.completion(me(t)); }

    // ---- sections ----------------------------------------------------------------------------------------------------------------------------

    @GetMapping("/me/all")
    public Map<String, Object> all(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestParam String lang) { return sections.all(me(t), RV.lang(lang, "lang")); }

    @GetMapping("/me/sections/{section}")
    public List<Map<String, Object>> list(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String section, @RequestParam String lang) { return sections.list(me(t), section, lang); }

    @PostMapping("/me/sections/{section}")
    public ResponseEntity<Map<String, Object>> create(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String section, @RequestBody Map<String, Object> body) { return ResponseEntity.status(201).body(sections.create(me(t), section, body)); }

    @PutMapping("/me/sections/{section}/{id}")
    public Map<String, Object> update(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String section, @PathVariable String id, @RequestBody Map<String, Object> body) { return sections.update(me(t), section, id(id), body); }

    @DeleteMapping("/me/sections/{section}/{id}")
    public Map<String, Object> remove(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String section, @PathVariable String id) { sections.delete(me(t), section, id(id)); return Map.of("ok", true); }

    @PostMapping("/me/sections/{section}/reorder")
    public Map<String, Object> reorder(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String section, @RequestBody Map<String, Object> body) { sections.reorder(me(t), section, body); return Map.of("ok", true); }

    @PostMapping("/me/projects/{id}/images")
    public Map<String, Object> addImage(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestParam("file") MultipartFile file) throws IOException {
        return sections.addProjectImage(me(t), id(id), file.getOriginalFilename(), file.getBytes());
    }

    @PatchMapping("/me/projects/{id}/images/{fileId}")
    public Map<String, Object> captionImage(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @PathVariable String fileId, @RequestBody Map<String, Object> body) { return sections.updateProjectImage(me(t), id(id), id(fileId), body); }

    @DeleteMapping("/me/projects/{id}/images/{fileId}")
    public Map<String, Object> removeImage(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @PathVariable String fileId) { return sections.removeProjectImage(me(t), id(id), id(fileId)); }

    @PostMapping("/me/projects/{id}/images/reorder")
    public Map<String, Object> reorderImages(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody Map<String, Object> body) { return sections.reorderProjectImages(me(t), id(id), body); }

    // ---- files -------------------------------------------------------------------------------------------------------------------------------

    @PostMapping("/me/files")
    public ResponseEntity<Map<String, Object>> upload(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestParam("file") MultipartFile file, @RequestParam String kind,
                                                      @RequestParam(required = false) String title, @RequestParam(required = false) String replaces) throws IOException {
        UUID who = me(t);
        return ResponseEntity.status(201).body(files.upload(who, kind, file.getOriginalFilename(), file.getBytes(), title == null ? "" : title, replaces == null || replaces.isBlank() ? null : id(replaces)));
    }

    @GetMapping("/me/files")
    public Map<String, Object> library(@RequestHeader(value = "X-Resume-Token", required = false) String t) { UUID who = me(t); return Map.of("files", files.library(who), "usage", files.usage(who)); }

    @PatchMapping("/me/files/{id}")
    public Map<String, Object> renameFile(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody Map<String, Object> body) {
        UUID who = me(t);
        files.setTitle(who, id(id), body.get("title") instanceof String s ? s : "");
        return files.file(who, id(id));
    }

    @GetMapping("/me/files/{id}/content")
    public ResponseEntity<byte[]> ownerFile(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestParam(defaultValue = "original") String v) {
        ResumeFiles.Content c = files.ownerContent(me(t), id(id), v);
        return stream(c, false);
    }

    @DeleteMapping("/me/files/{id}")
    public Map<String, Object> deleteFile(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { files.delete(me(t), id(id)); return Map.of("ok", true); }

    private static ResponseEntity<byte[]> stream(ResumeFiles.Content c, boolean isPublic) {
        var b = ResponseEntity.ok().contentType(MediaType.parseMediaType(c.contentType())).header("X-Content-Type-Options", "nosniff").header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        if (isPublic) b.cacheControl(CacheControl.maxAge(java.time.Duration.ofHours(6)).cachePublic());
        else b.cacheControl(CacheControl.noStore().cachePrivate());
        if (!c.image()) b.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + URLEncoder.encode(c.filename(), StandardCharsets.UTF_8).replace("+", "%20"));
        return b.body(c.data());
    }

    // ---- CVs ---------------------------------------------------------------------------------------------------------------------------------

    @GetMapping("/me/cvs")
    public List<Map<String, Object>> cvList(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return cvs.list(me(t)); }

    @PostMapping("/me/cvs")
    public ResponseEntity<Map<String, Object>> cvCreate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return ResponseEntity.status(201).body(cvs.create(me(t), body)); }

    @GetMapping("/me/cvs/{id}")
    public Map<String, Object> cvGet(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { return cvs.get(me(t), id(id)); }

    @PutMapping("/me/cvs/{id}")
    public Map<String, Object> cvUpdate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody Map<String, Object> body) { return cvs.update(me(t), id(id), body); }

    @PostMapping("/me/cvs/{id}/duplicate")
    public ResponseEntity<Map<String, Object>> cvDuplicate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { return ResponseEntity.status(201).body(cvs.duplicate(me(t), id(id))); }

    @DeleteMapping("/me/cvs/{id}")
    public Map<String, Object> cvDelete(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { cvs.delete(me(t), id(id)); return Map.of("ok", true); }

    @PostMapping("/me/cvs/{id}/skills")
    public Map<String, Object> cvAddSkill(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody Map<String, Object> body) { return cvs.addSkillToCv(me(t), id(id), body); }

    /** The CV as a PDF file. */
    @GetMapping("/me/cvs/{id}/pdf")
    public ResponseEntity<byte[]> cvPdf(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) {
        UUID who = me(t);
        CvModel m = cvs.model(who, id(id));
        CvPdf.Result r = CvPdf.render(m);
        String name = ((String) cvs.get(who, id(id)).get("name")).replaceAll("[^\\p{L}\\p{N} _-]", "").trim();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore().cachePrivate()).header("X-Content-Type-Options", "nosniff").header("X-Pages", String.valueOf(r.pages()))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + URLEncoder.encode((name.isEmpty() ? "cv" : name) + ".pdf", StandardCharsets.UTF_8).replace("+", "%20")).body(r.pdf());
    }

    /** A page of the CV drawn as a picture: what the PDF will look like. */
    @GetMapping("/me/cvs/{id}/preview")
    public ResponseEntity<byte[]> cvPreview(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "100") int dpi) {
        CvModel m = cvs.model(me(t), id(id));
        CvPdf.Result r = CvPdf.render(m);
        byte[] png = PdfTools.png(r.pdf(), page, Math.max(50, Math.min(dpi, 160)));
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore().cachePrivate()).header("X-Content-Type-Options", "nosniff").header("X-Pages", String.valueOf(r.pages())).body(png);
    }

    @PostMapping("/me/cvs/{id}/ats")
    @Transactional
    public Map<String, Object> cvAts(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        UUID who = me(t);
        UUID cvId = id(id);
        Map<String, Object> b = body == null ? Map.of() : body;
        String jobText = null;
        UUID jobId = null;
        if (b.get("jobId") != null && !b.get("jobId").toString().isBlank()) {
            jobId = id(b.get("jobId").toString());
            jobText = jdbc.sql("SELECT body FROM resume.job_descriptions WHERE id = :i AND account_id = :a").param("i", jobId).param("a", who).query(String.class).optional()
                    .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Job description not found"));
        } else if (b.get("jobText") != null && !b.get("jobText").toString().isBlank()) {
            jobText = RV.text(b.get("jobText"), "jobText", 20000, false, true);
            if (jobText.length() < 40) throw RV.bad("jobText", "too_short");
            if (RV.bool(b.get("saveJob"))) jobId = saveJob(who, RV.str(b.get("jobTitle"), "jobTitle", 160, false), RV.str(b.get("jobCompany"), "jobCompany", 160, false), jobText);
        }
        CvModel m = cvs.model(who, cvId);
        CvPdf.Result pdf = CvPdf.render(m);
        Map<String, Object> report = ats.analyze(m, pdf, jobText);
        UUID rid = UUID.randomUUID();
        try {
            String json = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(report);
            jdbc.sql("INSERT INTO resume.ats_reports (id, account_id, cv_id, job_id, score, report) VALUES (:i, :a, :c, :j, :s, CAST(:r AS jsonb))").param("i", rid).param("a", who).param("c", cvId).param("j", jobId).param("s", report.get("score")).param("r", json).update();
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) { throw new IllegalStateException(e); }
        jdbc.sql("DELETE FROM resume.ats_reports WHERE cv_id = :c AND id NOT IN (SELECT id FROM resume.ats_reports WHERE cv_id = :c ORDER BY created_at DESC LIMIT 20)").param("c", cvId).update();
        Map<String, Object> out = new LinkedHashMap<>(report);
        out.put("id", rid);
        out.put("jobId", jobId);
        return out;
    }

    @GetMapping("/me/cvs/{id}/ats")
    public List<Map<String, Object>> cvAtsHistory(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) {
        UUID who = me(t);
        cvs.get(who, id(id));
        return Rows.camel(jdbc.sql("SELECT id, job_id, score, created_at FROM resume.ats_reports WHERE cv_id = :c AND account_id = :a ORDER BY created_at DESC LIMIT 20").param("c", id(id)).param("a", who).query().listOfRows());
    }

    @GetMapping("/me/cvs/{id}/ats/{reportId}")
    public Map<String, Object> cvAtsReport(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @PathVariable String reportId) {
        UUID who = me(t);
        var r = jdbc.sql("SELECT id, job_id, report::text AS report, created_at FROM resume.ats_reports WHERE id = :i AND cv_id = :c AND account_id = :a").param("i", id(reportId)).param("c", id(id)).param("a", who).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Report not found"));
        Map<String, Object> out = new LinkedHashMap<>(Rows.json(r.get("report")));
        out.put("id", r.get("id"));
        out.put("jobId", r.get("job_id"));
        out.put("createdAt", ((java.sql.Timestamp) r.get("created_at")).toInstant());
        return out;
    }

    // ---- job descriptions -----------------------------------------------------------------------------------------------------------------------

    private UUID saveJob(UUID who, String title, String company, String body) {
        if (jdbc.sql("SELECT count(*) FROM resume.job_descriptions WHERE account_id = :a").param("a", who).query(Long.class).single() >= 100) throw BusinessException.conflict("LIMIT_REACHED", "You reached the limit of saved jobs").with("max", 100);
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO resume.job_descriptions (id, account_id, title, company, body) VALUES (:i, :a, :t, :c, :b)").param("i", id).param("a", who).param("t", title).param("c", company).param("b", body).update();
        return id;
    }

    @GetMapping("/me/jobs")
    public List<Map<String, Object>> jobs(@RequestHeader(value = "X-Resume-Token", required = false) String t) {
        return Rows.camel(jdbc.sql("SELECT id, title, company, left(body, 200) AS preview, created_at FROM resume.job_descriptions WHERE account_id = :a ORDER BY created_at DESC LIMIT 100").param("a", me(t)).query().listOfRows());
    }

    @GetMapping("/me/jobs/{id}")
    public Map<String, Object> job(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) {
        return Rows.camel(jdbc.sql("SELECT id, title, company, body, created_at FROM resume.job_descriptions WHERE id = :i AND account_id = :a").param("i", id(id)).param("a", me(t)).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found")));
    }

    @PostMapping("/me/jobs")
    public ResponseEntity<Map<String, Object>> jobCreate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) {
        UUID who = me(t);
        String text = RV.text(body.get("body"), "body", 20000, true, true);
        if (text.length() < 40) throw RV.bad("body", "too_short");
        UUID id = saveJob(who, RV.str(body.get("title"), "title", 160, false), RV.str(body.get("company"), "company", 160, false), text);
        return ResponseEntity.status(201).body(job(t, id.toString()));
    }

    @DeleteMapping("/me/jobs/{id}")
    public Map<String, Object> jobDelete(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) {
        if (jdbc.sql("DELETE FROM resume.job_descriptions WHERE id = :i AND account_id = :a").param("i", id(id)).param("a", me(t)).update() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        return Map.of("ok", true);
    }

    // ---- cover letters ----------------------------------------------------------------------------------------------------------------------------

    @GetMapping("/me/letters")
    public List<Map<String, Object>> letterList(@RequestHeader(value = "X-Resume-Token", required = false) String t) { return letters.list(me(t)); }

    @PostMapping("/me/letters")
    public ResponseEntity<Map<String, Object>> letterCreate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @RequestBody Map<String, Object> body) { return ResponseEntity.status(201).body(letters.create(me(t), body)); }

    @GetMapping("/me/letters/{id}")
    public Map<String, Object> letterGet(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { return letters.get(me(t), id(id)); }

    @PutMapping("/me/letters/{id}")
    public Map<String, Object> letterUpdate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody Map<String, Object> body) { return letters.update(me(t), id(id), body); }

    @PostMapping("/me/letters/{id}/duplicate")
    public ResponseEntity<Map<String, Object>> letterDuplicate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { return ResponseEntity.status(201).body(letters.duplicate(me(t), id(id))); }

    @DeleteMapping("/me/letters/{id}")
    public Map<String, Object> letterDelete(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) { letters.delete(me(t), id(id)); return Map.of("ok", true); }

    @PostMapping("/me/letters/{id}/generate")
    public Map<String, Object> letterGenerate(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        CoverLetterService.Generated g = letters.generate(me(t), id(id), body);
        return Map.of("letter", g.letter(), "warnings", g.warnings());
    }

    @GetMapping("/me/letters/{id}/pdf")
    public ResponseEntity<byte[]> letterPdf(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id) {
        UUID who = me(t);
        byte[] pdf = letters.pdf(who, id(id));
        String name = String.valueOf(letters.get(who, id(id)).get("name")).replaceAll("[^\\p{L}\\p{N} _-]", "").trim();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore().cachePrivate()).header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + URLEncoder.encode((name.isEmpty() ? "cover-letter" : name) + ".pdf", StandardCharsets.UTF_8).replace("+", "%20")).body(pdf);
    }

    @GetMapping("/me/letters/{id}/preview")
    public ResponseEntity<byte[]> letterPreview(@RequestHeader(value = "X-Resume-Token", required = false) String t, @PathVariable String id, @RequestParam(defaultValue = "1") int page) {
        byte[] pdf = letters.pdf(me(t), id(id));
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore().cachePrivate()).header("X-Content-Type-Options", "nosniff").header("X-Pages", String.valueOf(PdfTools.pages(pdf))).body(PdfTools.png(pdf, page, 100));
    }

    // ---- public (published websites only) ---------------------------------------------------------------------------------------------------------

    @GetMapping("/public/profiles/{username}")
    public Map<String, Object> publicProfile(@PathVariable String username, @RequestParam(required = false) String lang) { return profiles.publicProfile(username, lang); }

    @GetMapping("/public/profiles/{username}/lang")
    public Map<String, Object> publicLang(@PathVariable String username) { return Map.of("lang", profiles.publicLang(username)); }

    @GetMapping("/public/sitemap")
    public List<Map<String, Object>> sitemap() { return profiles.sitemap(); }

    @PostMapping("/public/profiles/{username}/view")
    public Map<String, Object> view(@PathVariable String username, HttpServletRequest req) { profiles.recordView(username, ClientInfo.ip(req)); return Map.of("ok", true); }

    /** The CV its owner chose to share on the website (nothing else is ever public). */
    @GetMapping("/public/profiles/{username}/cv")
    public ResponseEntity<byte[]> publicCv(@PathVariable String username, HttpServletRequest req) {
        if (!limiter.tryAcquire("rs-pubcv|" + ClientInfo.ip(req), 20, java.time.Duration.ofHours(1))) throw new BusinessException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS", "Too many downloads, try again later");
        UUID[] ids = profiles.publicCv(username);
        CvPdf.Result r = CvPdf.render(cvs.model(ids[0], ids[1]));
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.maxAge(java.time.Duration.ofMinutes(5)).cachePublic()).header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + URLEncoder.encode(username + "-cv.pdf", StandardCharsets.UTF_8)).body(r.pdf());
    }

    @GetMapping("/public/media/{id}")
    public ResponseEntity<byte[]> publicMedia(@PathVariable String id, @RequestParam(defaultValue = "medium") String v) { return stream(files.publicContent(id(id), v), true); }
}
