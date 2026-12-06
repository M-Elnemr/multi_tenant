package com.platform.legal;

import java.util.Map;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** The lawyers' inbox: every chat of the office on one screen, and the customers' inquiries. Allowed per person (screen «inbox»). */
@RestController
@RequestMapping("/api/v1/lawyer/inbox")
public class LegalInboxController {
    private final LegalInbox inbox;

    public LegalInboxController(LegalInbox inbox) { this.inbox = inbox; }

    private static UUID t() { return LegalContext.tenantId(); }
    private static UUID me(Authentication a) { return (UUID) a.getPrincipal(); }

    public record ReplyReq(String message) {}
    public record StatusReq(Boolean closed) {}
    public record InquiryReq(String status, String note) {}

    @GetMapping("/conversations")
    @PreAuthorize("hasAnyAuthority('legal.inbox.read','legal.inbox.manage')")
    public Map<String, Object> list(@RequestParam(required = false) String channel, @RequestParam(required = false) String filter, @RequestParam(required = false) String q, @RequestParam(defaultValue = "false") boolean closed) {
        return inbox.list(t(), channel, filter, q, closed);
    }

    @GetMapping("/counts")
    @PreAuthorize("hasAnyAuthority('legal.inbox.read','legal.inbox.manage')")
    public Map<String, Object> counts() { return inbox.counts(t()); }

    @GetMapping("/conversations/{id}")
    @PreAuthorize("hasAnyAuthority('legal.inbox.read','legal.inbox.manage')")
    public Map<String, Object> get(@PathVariable UUID id, @RequestParam(defaultValue = "true") boolean read) { return inbox.get(t(), id, read); }

    @PostMapping("/conversations/{id}/reply")
    @PreAuthorize("hasAuthority('legal.inbox.manage')")
    public Map<String, Object> reply(@PathVariable UUID id, @RequestBody ReplyReq r, Authentication a) { return inbox.reply(t(), me(a), id, r.message()); }

    @PostMapping("/conversations/{id}/status")
    @PreAuthorize("hasAuthority('legal.inbox.manage')")
    public Map<String, Object> status(@PathVariable UUID id, @RequestBody StatusReq r) { inbox.setStatus(t(), id, Boolean.TRUE.equals(r.closed())); return Map.of("ok", true); }

    @PostMapping("/conversations/{id}/assistant")
    @PreAuthorize("hasAuthority('legal.inbox.manage')")
    public Map<String, Object> resume(@PathVariable UUID id) { inbox.resumeBot(t(), id); return Map.of("ok", true); }

    @GetMapping("/inquiries")
    @PreAuthorize("hasAnyAuthority('legal.inbox.read','legal.inbox.manage')")
    public Map<String, Object> inquiries(@RequestParam(required = false) String status) { return inbox.inquiries(t(), status); }

    @PutMapping("/inquiries/{id}")
    @PreAuthorize("hasAuthority('legal.inbox.manage')")
    public Map<String, Object> updateInquiry(@PathVariable UUID id, @RequestBody InquiryReq r, Authentication a) { inbox.updateInquiry(t(), me(a), id, r.status(), r.note()); return Map.of("ok", true); }
}
