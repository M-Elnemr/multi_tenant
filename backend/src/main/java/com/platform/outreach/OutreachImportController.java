package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The scraper's door: no login, but a live X-Outreach-Token is required. Everything else about outreach needs the admin permission. */
@RestController
@RequestMapping("/api/v1/platform/outreach/import")
public class OutreachImportController {
    private final ImportTokenService tokens;
    private final ProspectImportService imports;

    public OutreachImportController(ImportTokenService tokens, ProspectImportService imports) { this.tokens = tokens; this.imports = imports; }

    @PostMapping("/batch")
    public Map<String, Object> batch(@RequestHeader(value = "X-Outreach-Token", required = false) String token, @RequestBody ImportBatch batch) {
        if (!tokens.valid(token)) throw new BusinessException(HttpStatus.FORBIDDEN, "BAD_IMPORT_TOKEN", "Invalid import token");
        return imports.importBatch(batch);
    }
}
