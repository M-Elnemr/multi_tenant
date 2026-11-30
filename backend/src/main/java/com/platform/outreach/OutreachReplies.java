package com.platform.outreach;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Where an incoming message from a business goes next: the channel's reply mode decides (OFF = it waits in the inbox for a person, BOT = free menu, AI = guarded model).
 * Nothing is answered while a person has taken over the conversation, after the business asked to stop, or past 12 automatic answers in an hour.
 */
@Service
public class OutreachReplies {
    private static final Logger log = LoggerFactory.getLogger(OutreachReplies.class);
    private static final int MAX_PER_HOUR = 12;
    private final JdbcClient jdbc;
    private final OutreachAssistant assistant;
    private final OutreachSender sender;

    public OutreachReplies(JdbcClient jdbc, OutreachAssistant assistant, OutreachSender sender) { this.jdbc = jdbc; this.assistant = assistant; this.sender = sender; }

    /** @param text the message text, null for a photo / voice note */
    public void onMessage(long channelId, long conversationId, String text) {
        try {
            var ch = jdbc.sql("SELECT reply_mode, status FROM outreach.channels WHERE id = :id").param("id", channelId).query().listOfRows().stream().findFirst().orElse(null);
            var conv = jdbc.sql("SELECT handler, status FROM outreach.conversations WHERE id = :id").param("id", conversationId).query().listOfRows().stream().findFirst().orElse(null);
            if (ch == null || conv == null) return;
            String mode = (String) ch.get("reply_mode");
            if ("OFF".equals(mode) || !"OPEN".equals(conv.get("status")) || "HUMAN".equals(conv.get("handler"))) return;
            if (jdbc.sql("SELECT count(*) FROM outreach.messages WHERE conversation_id = :c AND direction = 'OUT' AND sender IN ('AI','BOT') AND created_at > now() - interval '1 hour'").param("c", conversationId).query(Long.class).single() >= MAX_PER_HOUR) return;
            var types = assistant.types(channelId);
            String t = text == null || text.isBlank() ? null : text;
            OutreachAssistant.Answer a;
            String who;
            if (t == null) { a = new OutreachAssistant.Answer("استلمنا رسالتك 🌷 ممكن تكتبلنا سؤالك كتابة؟", false, null); who = "BOT"; }   // a photo or voice note is not read here
            else if ("AI".equals(mode) && assistant.aiAvailable()) { a = assistant.answerAi(types, conversationId, t); who = "AI"; }
            else { a = assistant.answerBot(types, t); who = "BOT"; }
            sender.send(conversationId, a.text(), who);
            if (a.human()) handOver(conversationId);
        } catch (RuntimeException e) { log.warn("outreach auto-reply failed: {}", e.toString()); }
    }

    /** The assistant cannot or should not go on: a person takes over, the conversation is flagged and tagged. */
    void handOver(long conversationId) {
        jdbc.sql("UPDATE outreach.conversations SET handler = 'HUMAN', needs_human = TRUE WHERE id = :id").param("id", conversationId).update();
        jdbc.sql("INSERT INTO outreach.conversation_tags (conversation_id, tag_id) SELECT :c, id FROM outreach.tags WHERE name = 'يحتاج رد بشري' ON CONFLICT DO NOTHING").param("c", conversationId).update();
    }
}
