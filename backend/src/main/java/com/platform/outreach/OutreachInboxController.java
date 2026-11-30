package com.platform.outreach;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The admin inbox, its tags, and what the assistant may say (documents and prices). */
@RestController
@RequestMapping("/api/v1/platform/outreach")
@PreAuthorize("hasAuthority('platform.outreach.manage')")
public class OutreachInboxController {
    private final OutreachInbox inbox;
    private final OutreachKnowledge knowledge;
    private final OutreachAssistant assistant;
    private final OutreachMetaService meta;

    public OutreachInboxController(OutreachInbox inbox, OutreachKnowledge knowledge, OutreachAssistant assistant, OutreachMetaService meta) { this.meta = meta; this.inbox = inbox; this.knowledge = knowledge; this.assistant = assistant; }

    @GetMapping("/inbox")
    public Map<String, Object> list(@RequestParam Map<String, String> q) { return inbox.list(q, num(q.get("page")), num(q.get("size"))); }

    @GetMapping("/inbox/counts")
    public Map<String, Object> counts() { return inbox.counts(); }

    @GetMapping("/inbox/{id}")
    public Map<String, Object> thread(@PathVariable long id) { return inbox.thread(id, true); }

    @PostMapping("/inbox/{id}/reply")
    public Map<String, Object> reply(@PathVariable long id, @RequestBody Map<String, String> body) { return inbox.reply(id, body.get("text")); }

    @PostMapping("/inbox/{id}/takeover")
    public Map<String, Object> takeOver(@PathVariable long id) { return inbox.takeOver(id); }

    @PostMapping("/inbox/{id}/handback")
    public Map<String, Object> handBack(@PathVariable long id) { return inbox.handBack(id); }

    @PostMapping("/inbox/{id}/close")
    public Map<String, Object> close(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body) { return inbox.setStatus(id, body == null || !Boolean.FALSE.equals(body.get("closed"))); }

    @PutMapping("/inbox/{id}/tags")
    @SuppressWarnings("unchecked")
    public Map<String, Object> setTags(@PathVariable long id, @RequestBody Map<String, Object> body) {
        inbox.setTags(id, ((List<Object>) body.getOrDefault("tagIds", List.of())).stream().map(x -> Long.valueOf(x.toString())).toList());
        return inbox.thread(id, false);
    }

    @GetMapping("/tags")
    public List<Map<String, Object>> tags() { return inbox.tags(); }

    @PostMapping("/tags")
    public Map<String, Object> createTag(@RequestBody Map<String, String> body) { return inbox.createTag(body.get("name"), body.get("color")); }

    @DeleteMapping("/tags/{id}")
    public void deleteTag(@PathVariable long id) { inbox.deleteTag(id); }

    // ---- Facebook pages and Instagram accounts
    /** Body: { kind: FACEBOOK|INSTAGRAM, name?, externalId, token, types: [...], commentMode?, replyMode? }. */
    @PostMapping("/channels/meta")
    @SuppressWarnings("unchecked")
    public Map<String, Object> connectMeta(@RequestBody Map<String, Object> b) {
        return meta.connect((String) b.get("kind"), (String) b.get("name"), b.get("externalId") == null ? null : b.get("externalId").toString(), (String) b.get("token"), (List<String>) b.get("types"), (String) b.get("commentMode"), (String) b.get("replyMode"));
    }

    @GetMapping("/comments")
    public Map<String, Object> comments(@RequestParam(required = false) Long channel, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "30") int size) { return meta.comments(channel, page, size); }

    // ---- what the assistant may say
    @GetMapping("/knowledge")
    public Map<String, Object> knowledge() { return knowledge.all(); }

    @PostMapping("/knowledge/docs")
    public Map<String, Object> saveDoc(@RequestBody Map<String, Object> b) {
        return Map.of("id", knowledge.saveDoc(b.get("id") == null ? null : Long.valueOf(b.get("id").toString()), (String) b.get("type"), (String) b.get("title"), (String) b.get("body"), b.get("sort") == null ? null : Integer.valueOf(b.get("sort").toString()), b.get("active") == null ? null : Boolean.valueOf(b.get("active").toString())));
    }

    @DeleteMapping("/knowledge/docs/{id}")
    public void deleteDoc(@PathVariable long id) { knowledge.deleteDoc(id); }

    @PostMapping("/knowledge/prices")
    public Map<String, Object> savePrice(@RequestBody Map<String, Object> b) {
        return Map.of("id", knowledge.savePrice(b.get("id") == null ? null : Long.valueOf(b.get("id").toString()), (String) b.get("type"), (String) b.get("label"),
                b.get("amount") == null || b.get("amount").toString().isBlank() ? null : new BigDecimal(b.get("amount").toString()), (String) b.get("unit"), (String) b.get("note"),
                b.get("sort") == null ? null : Integer.valueOf(b.get("sort").toString()), b.get("active") == null ? null : Boolean.valueOf(b.get("active").toString())));
    }

    @DeleteMapping("/knowledge/prices/{id}")
    public void deletePrice(@PathVariable long id) { knowledge.deletePrice(id); }

    /** Try the assistant without sending anything. Body: { types: [...], text, bot }. Shows the guarded answer and whether it would hand over to a person. */
    @PostMapping("/assistant/test")
    @SuppressWarnings("unchecked")
    public Map<String, Object> test(@RequestBody Map<String, Object> b) { return assistant.test((List<String>) b.get("types"), (String) b.get("text"), Boolean.TRUE.equals(b.get("bot"))); }

    private static int num(String s) { try { return s == null ? 0 : Integer.parseInt(s); } catch (NumberFormatException e) { return 0; } }
}
