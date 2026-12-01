package com.platform.chat;

import com.platform.shared.TenantContext;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Per connected screen auto-reply settings, used by «ابدأ موقعك» for every kind of business (shop, service, clinic, law office). Owner only. */
@RestController
@RequestMapping("/api/v1/tenant/channels")
public class ChannelAutomationController {
    private final ChannelAutomation automation;
    private final JdbcClient jdbc;

    public ChannelAutomationController(ChannelAutomation automation, JdbcClient jdbc) { this.automation = automation; this.jdbc = jdbc; }

    public record Body(String replyMode, String commentMode, String dmMode, String stampText) {}

    @GetMapping
    @PreAuthorize("hasAuthority('settings.manage')")
    public Map<String, Object> list() {
        UUID t = TenantContext.require().id();
        return Map.of("lawyer", lawyer(t), "channels", automation.list(t));
    }

    @PutMapping("/{id}/automation")
    @PreAuthorize("hasAuthority('settings.manage')")
    public List<Map<String, Object>> save(@PathVariable UUID id, @RequestBody Body b) {
        UUID t = TenantContext.require().id();
        automation.save(t, id, orOff(b.replyMode()), orOff(b.commentMode()), orOff(b.dmMode()), b.stampText(), lawyer(t));
        return automation.list(t);
    }

    private static String orOff(String m) { return m == null || m.isBlank() ? "OFF" : m.trim().toUpperCase(); }

    private boolean lawyer(UUID t) { return "LAWYER".equals(jdbc.sql("SELECT tenant_type FROM core.tenants WHERE id = :t").param("t", t).query(String.class).optional().orElse("")); }
}
