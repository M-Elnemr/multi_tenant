package com.platform.outreach;

import com.platform.shared.BusinessException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Sends a message into a conversation through the channel it belongs to (WhatsApp now; Facebook and Instagram through the Graph API) and stores it in the thread. */
@Service
public class OutreachSender {
    private final JdbcClient jdbc;
    private final OutreachChannels channels;
    private volatile OutreachMeta meta;

    public OutreachSender(JdbcClient jdbc, OutreachChannels channels) { this.jdbc = jdbc; this.channels = channels; }

    @Autowired(required = false)
    void meta(@org.springframework.context.annotation.Lazy OutreachMeta meta) { this.meta = meta; }

    /** @param sender AI, BOT or ADMIN. Throws when the platform refused the send (nothing is stored then). */
    public void send(long conversationId, String text, String sender) {
        var c = jdbc.sql("SELECT c.channel_id, c.platform, c.external_id, ch.kind FROM outreach.conversations c JOIN outreach.channels ch ON ch.id = c.channel_id WHERE c.id = :id").param("id", conversationId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("CONVERSATION_NOT_FOUND", "Conversation not found"));
        long channelId = ((Number) c.get("channel_id")).longValue();
        String mid;
        if ("WHATSAPP".equals(c.get("kind"))) mid = channels.sendText(channelId, "+" + c.get("external_id"), text);
        else if (meta != null) mid = meta.sendMessage(channelId, (String) c.get("external_id"), text);
        else throw BusinessException.conflict("CHANNEL_KIND_UNSUPPORTED", "This channel cannot send messages yet");
        jdbc.sql("INSERT INTO outreach.messages (conversation_id, direction, sender, text, external_id) VALUES (:c, 'OUT', :s, :t, :e) ON CONFLICT DO NOTHING").param("c", conversationId).param("s", sender).param("t", text).param("e", mid == null || mid.isBlank() ? null : mid).update();
        jdbc.sql("UPDATE outreach.conversations SET last_text = :t, last_at = now() WHERE id = :id").param("t", text.length() > 190 ? text.substring(0, 190) : text).param("id", conversationId).update();
    }
}
