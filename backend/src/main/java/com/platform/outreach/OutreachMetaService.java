package com.platform.outreach;

import com.fasterxml.jackson.databind.JsonNode;
import com.platform.chat.MetaGraph;
import com.platform.chat.TokenCrypto;
import com.platform.shared.BusinessException;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Facebook pages and Instagram accounts of the platform itself (not a shop's): connected with a page access token and the business types they speak to.
 * Messages to them go through the same assistant as WhatsApp. Comments on their posts get a public reply that ALWAYS states the price (from the price table) and a private
 * message with the details. No cold messages: a page only ever answers someone who wrote or commented.
 *
 * NOT VERIFIED LIVE: written against the same Graph calls the shops' channels use. It needs the Meta app's webhook to deliver this page's events (App Review pending).
 */
@Service
public class OutreachMetaService implements OutreachMeta {
    private static final Logger log = LoggerFactory.getLogger(OutreachMetaService.class);
    private static final int MAX_COMMENT_REPLIES_PER_DAY = 150;

    private final JdbcClient jdbc;
    private final MetaGraph graph;
    private final TokenCrypto crypto;
    private final OutreachReplies replies;
    private final OutreachAssistant assistant;
    private final OutreachKnowledge knowledge;

    public OutreachMetaService(JdbcClient jdbc, MetaGraph graph, TokenCrypto crypto, @Lazy OutreachReplies replies, OutreachAssistant assistant, OutreachKnowledge knowledge) {
        this.jdbc = jdbc; this.graph = graph; this.crypto = crypto; this.replies = replies; this.assistant = assistant; this.knowledge = knowledge;
    }

    /** Connects a page (FACEBOOK, token of the page) or an Instagram business account (INSTAGRAM, the id and a token that can reach it). */
    public Map<String, Object> connect(String kind, String name, String externalId, String token, List<String> types, String commentMode, String replyMode) {
        String k = kind == null ? "" : kind.toUpperCase();
        if (!k.equals("FACEBOOK") && !k.equals("INSTAGRAM")) throw BusinessException.badRequest("BAD_KIND", "kind is FACEBOOK or INSTAGRAM");
        List<String> t = OutreachChannels.cleanTypes(types);
        if (externalId == null || !externalId.matches("\\d{5,25}")) throw BusinessException.badRequest("BAD_ID", "The page / account id is a number");
        if (token == null || token.length() < 20) throw BusinessException.badRequest("TOKEN_REQUIRED", "Paste the page access token");
        String cm = commentMode == null ? "BOT" : commentMode.toUpperCase(), rm = replyMode == null ? "BOT" : replyMode.toUpperCase();
        if (!List.of("OFF", "STAMP", "AI", "BOT").contains(cm) || !List.of("OFF", "AI", "BOT").contains(rm)) throw BusinessException.badRequest("BAD_MODE", "Unknown reply or comment mode");
        String shown = name;
        try {
            Map<String, Object> info = graph.get(externalId + "?fields=id,name,username", token);
            if (!externalId.equals(String.valueOf(info.get("id")))) throw BusinessException.badRequest("ID_MISMATCH", "The token does not belong to that page / account");
            if (shown == null || shown.isBlank()) shown = String.valueOf(info.get("name") != null ? info.get("name") : info.get("username"));
        } catch (MetaGraph.MetaException e) { throw BusinessException.badRequest("META_REJECTED", "Meta did not accept this token: " + e.getMessage()); }
        long id;
        try {
            id = jdbc.sql("INSERT INTO outreach.channels (kind, name, types, external_id, token_enc, status, reply_mode, comment_mode, connected_at) VALUES (:k, :n, CAST(:t AS text[]), :e, :tok, 'CONNECTED', :rm, :cm, current_date) RETURNING id")
                    .param("k", k).param("n", shown.trim()).param("t", ProspectImportService.pgArray(t)).param("e", externalId).param("tok", crypto.encrypt(token)).param("rm", rm).param("cm", cm).query(Long.class).single();
        } catch (org.springframework.dao.DuplicateKeyException e) { throw BusinessException.conflict("ALREADY_CONNECTED", "This page / account is already connected"); }
        if (k.equals("FACEBOOK")) { try { graph.post(externalId + "/subscribed_apps", token, Map.of("subscribed_fields", "messages,feed")); } catch (MetaGraph.MetaException e) { log.warn("could not subscribe the page to webhooks: {}", e.getMessage()); } }
        return Map.of("id", id);
    }

    public boolean owns(String platform, String accountId) {
        return jdbc.sql("SELECT count(*) FROM outreach.channels WHERE kind = :k AND external_id = :e AND status = 'CONNECTED'").param("k", platform).param("e", accountId).query(Long.class).single() > 0;
    }

    private Map<String, Object> channel(String platform, String accountId) {
        return jdbc.sql("SELECT id, token_enc, comment_mode, reply_mode FROM outreach.channels WHERE kind = :k AND external_id = :e AND status = 'CONNECTED'").param("k", platform).param("e", accountId).query().listOfRows().stream().findFirst().orElse(null);
    }

    private String token(long channelId) { return crypto.decrypt(jdbc.sql("SELECT token_enc FROM outreach.channels WHERE id = :id").param("id", channelId).query(String.class).single()); }

    @Override
    public String sendMessage(long channelId, String recipientId, String text) {
        try {
            Map<String, Object> r = graph.post("me/messages", token(channelId), Map.of("recipient", Map.of("id", recipientId), "messaging_type", "RESPONSE", "message", Map.of("text", text)));
            return r == null || r.get("message_id") == null ? "" : String.valueOf(r.get("message_id"));
        } catch (MetaGraph.MetaException e) { throw BusinessException.conflict("META_REJECTED", "Meta did not accept the message: " + e.getMessage()); }
    }

    // ---- webhook ----------------------------------------------------------------------------------------------------------------------

    /** One webhook entry of a connected page / account: direct messages and comments. */
    public void onEntry(String platform, String accountId, JsonNode entry) {
        var ch = channel(platform, accountId);
        if (ch == null) return;
        long channelId = ((Number) ch.get("id")).longValue();
        for (JsonNode change : entry.path("changes")) { try { onComment(channelId, platform, accountId, (String) ch.get("comment_mode"), change); } catch (RuntimeException e) { log.warn("outreach comment failed: {}", e.toString()); } }
        for (JsonNode ev : entry.path("messaging")) {
            JsonNode msg = ev.path("message");
            String sender = ev.path("sender").path("id").asText("");
            if (msg.isMissingNode() || msg.path("is_echo").asBoolean(false) || sender.equals(accountId) || sender.isEmpty()) continue;
            String mid = msg.path("mid").asText("");
            String text = msg.hasNonNull("text") ? msg.path("text").asText("") : null;
            String shown = text != null && !text.isBlank() ? text : msg.has("attachments") ? "[مرفق]" : null;
            if (shown == null || mid.isEmpty()) continue;
            long conv = jdbc.sql("INSERT INTO outreach.conversations (channel_id, platform, external_id, last_text, last_at, unread) VALUES (:c, :p, :e, :t, now(), 1) ON CONFLICT (channel_id, external_id) DO UPDATE SET last_text = EXCLUDED.last_text, last_at = now(), unread = outreach.conversations.unread + 1, status = 'OPEN' RETURNING id")
                    .param("c", channelId).param("p", platform).param("e", sender).param("t", shown.length() > 190 ? shown.substring(0, 190) : shown).query(Long.class).single();
            if (jdbc.sql("INSERT INTO outreach.messages (conversation_id, direction, sender, text, external_id) VALUES (:c, 'IN', 'PROSPECT', :t, :e) ON CONFLICT DO NOTHING").param("c", conv).param("t", shown).param("e", mid).update() == 0) {
                jdbc.sql("UPDATE outreach.conversations SET unread = GREATEST(0, unread - 1) WHERE id = :c").param("c", conv).update();
                continue;
            }
            if (text != null && OutreachInbound.isStop(text)) {
                jdbc.sql("UPDATE outreach.conversations SET status = 'CLOSED', handler = 'HUMAN', unread = 0 WHERE id = :c").param("c", conv).update();
                try { sendMessage(channelId, sender, "تم إيقاف الرسائل ولن نراسلك مرة أخرى. شكراً لك 🌷"); } catch (RuntimeException e) { log.debug("stop confirmation not sent: {}", e.getMessage()); }
                continue;
            }
            replies.onMessage(channelId, conv, text);
        }
    }

    /** The price sentence every public comment reply carries: the first rows of the price table of the channel's types. */
    String priceLine(List<String> types) {
        List<String> parts = new java.util.ArrayList<>();
        for (String ty : types) {
            var rows = knowledge.prices(List.of(ty), true);
            for (int i = 0; i < Math.min(2, rows.size()); i++) parts.add(OutreachKnowledge.line(rows.get(i)).replaceFirst("^• ", ""));
        }
        return String.join(" — ", parts);
    }

    void onComment(long channelId, String platform, String accountId, String mode, JsonNode change) {
        if (mode == null || "OFF".equals(mode)) return;
        String field = change.path("field").asText(""); JsonNode v = change.path("value");
        String commentId, text, authorId, authorName, postId;
        if ("FACEBOOK".equals(platform)) {
            if (!"feed".equals(field) || !"comment".equals(v.path("item").asText()) || !"add".equals(v.path("verb").asText())) return;
            commentId = v.path("comment_id").asText(""); text = v.path("message").asText(""); authorId = v.path("from").path("id").asText(""); authorName = v.path("from").path("name").asText(null); postId = v.path("post_id").asText(null);
            String parent = v.path("parent_id").asText(null);
            if (parent != null && !parent.equals(postId)) return;   // a reply inside a thread is not answered
        } else {
            if (!"comments".equals(field)) return;
            commentId = v.path("id").asText(""); text = v.path("text").asText(""); authorId = v.path("from").path("id").asText(""); authorName = v.path("from").path("username").asText(null); postId = v.path("media").path("id").asText(null);
            if (v.hasNonNull("parent_id")) return;
        }
        if (commentId.isEmpty() || text.isBlank() || authorId.equals(accountId)) return;
        if (jdbc.sql("INSERT INTO outreach.comment_events (channel_id, comment_id, post_id, author_id, author_name, text, mode) VALUES (:c, :i, :p, :a, :n, :t, :m) ON CONFLICT (channel_id, comment_id) DO NOTHING")
                .param("c", channelId).param("i", commentId).param("p", postId).param("a", authorId).param("n", authorName).param("t", text.length() > 1000 ? text.substring(0, 1000) : text).param("m", mode).update() == 0) return;   // already handled
        if (jdbc.sql("SELECT count(*) FROM outreach.comment_events WHERE channel_id = :c AND created_at > now() - interval '1 day'").param("c", channelId).query(Long.class).single() > MAX_COMMENT_REPLIES_PER_DAY) return;
        List<String> types = assistant.types(channelId);
        String line = priceLine(types);
        String stamp = "شكراً لتعليقك 🌷" + (line.isBlank() ? "" : " " + line + ".") + " بعتنالك التفاصيل في رسالة خاصة.";
        String pub = stamp, priv = null;
        if ("AI".equals(mode) && assistant.aiAvailable()) {
            var a = assistant.answerAi(types, 0, "تعليق على منشور: " + text + "\n(اكتب ردًا عامًا قصيرًا على التعليق يذكر السعر المكتوب، وانهِه بأنك بعت التفاصيل في رسالة خاصة)");
            if (a.problem() == null && !a.human() && !a.text().isBlank() && !line.isBlank() && a.text().contains(firstNumber(line))) pub = a.text();
            var d = assistant.answerAi(types, 0, "سؤال من تعليق: " + text);
            priv = d.problem() == null ? d.text() : assistant.answerBot(types, "1").text();
        } else if (!"STAMP".equals(mode)) priv = assistant.answerBot(types, "1").text();
        else priv = assistant.answerBot(types, "1").text();
        String tok = token(channelId);
        String path = "FACEBOOK".equals(platform) ? commentId + "/comments" : commentId + "/replies";
        String err = null;
        try { graph.post(path, tok, Map.of("message", pub)); } catch (MetaGraph.MetaException e) { err = "public: " + e.getMessage(); }
        try { graph.post("me/messages", tok, Map.of("recipient", Map.of("comment_id", commentId), "message", Map.of("text", priv))); } catch (MetaGraph.MetaException e) { err = (err == null ? "" : err + "; ") + "private: " + e.getMessage(); }
        jdbc.sql("UPDATE outreach.comment_events SET public_reply = :p, private_reply = :v WHERE channel_id = :c AND comment_id = :i").param("p", err == null ? pub : (err.length() > 200 ? err.substring(0, 200) : err) + " | " + pub).param("v", priv).param("c", channelId).param("i", commentId).update();
    }

    /** The first digit run of the price line (the AI's public reply must contain a number from the table, not just friendly words). */
    private static String firstNumber(String line) {
        var m = java.util.regex.Pattern.compile("\\d+").matcher(com.platform.shared.PhoneNormalizer.latinDigits(line));
        return m.find() ? m.group() : "\u0000";
    }

    public Map<String, Object> comments(Long channelId, int page, int size) {
        com.platform.shared.Page pg = com.platform.shared.Page.of(page, size <= 0 ? 30 : size);
        var rows = jdbc.sql("SELECT e.id, e.channel_id, ch.name AS channel_name, ch.kind AS platform, e.author_name, e.text, e.public_reply, e.private_reply, e.mode, e.created_at FROM outreach.comment_events e JOIN outreach.channels ch ON ch.id = e.channel_id WHERE (CAST(:c AS bigint) IS NULL OR e.channel_id = CAST(:c AS bigint)) ORDER BY e.id DESC LIMIT :l OFFSET :o")
                .param("c", channelId).param("l", pg.pageSize()).param("o", pg.offset()).query().listOfRows().stream().map(com.platform.shared.Rows::camel).toList();
        return pg.wrap(rows, jdbc.sql("SELECT count(*) FROM outreach.comment_events WHERE (CAST(:c AS bigint) IS NULL OR channel_id = CAST(:c AS bigint))").param("c", channelId).query(Long.class).single());
    }
}
