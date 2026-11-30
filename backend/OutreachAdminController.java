package com.platform.outreach;

import java.util.Map;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin: import keys (more admin endpoints join this module in later phases). */
@RestController
@RequestMapping("/api/v1/platform/outreach")
@PreAuthorize("hasAuthority('platform.outreach.manage')")
public class OutreachAdminController {
    private final ImportTokenService tokens;

    public OutreachAdminController(ImportTokenService tokens) { this.tokens = tokens; }

    @GetMapping("/import-tokens")
    public Object listTokens() { return tokens.list(); }

    @PostMapping("/import-tokens")
    public Map<String, Object> createToken(@RequestBody(required = false) Map<String, String> body) { return tokens.create(body == null ? null : body.get("name")); }

    @DeleteMapping("/import-tokens/{id}")
    public void revokeToken(@PathVariable long id) { tokens.revoke(id); }
}
