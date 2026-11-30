package com.platform.outreach;

import com.fasterxml.jackson.databind.JsonNode;
import com.platform.legal.EgyptPlaces;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * What the admin's WhatsApp numbers receive (Evolution calls the same webhook as the shops, EvolutionService hands the events of instances named outreach-* here).
 * A connection change updates the number; a message is stored in the admin inbox. «إيقاف» (stop) blocks that number forever and ends the conversation politely.
 * The assistant's answers are a later step; here nothing is answered except the opt-out confirmation.
 */
@Service
public class OutreachInbound {
    private static final Logger log = LoggerFactory.getLogger(OutreachInbound.class);
    private static final List<String> STOP_WORDS = List.of("ايقاف", "توقف", "وقف", "الغاء", "الغاء الاشتراك", "stop", "unsubscribe", "cancel", "لا ترسل", "بلاش رسايل", "بلاش رسائل", "مش عايز رسايل", "مش عايز رسائل");

    private final JdbcClient jdbc;
    private final OutreachChannels channels;
    private final OutreachReplies replies;

    public OutreachInbound(JdbcClient jdbc, OutreachChannels channels, OutreachReplies replies) { this.jdbc = jdbc; this.channels = channels; this.replies = replies; }

    /** True when the instance is one of ours (so the shop code ignores it). */
    public static boolean ours(String instance) { return instance != null && instance.startsWith("outreach-"); }

    public void handle(JsonNode root) {
        try {
            String instance = root.path("instance").asText("");
            String event = root.path("event").asText("").toLowerCase().replace('_', '.');
            JsonNode data = root.path("data");
            if (event.equals("connection.update")) { channels.applyState(instance, data.path("state").asText("")); return; }
            if (!event.equals("messages.upsert")) return;
            for (JsonNode m : data.isArray() ? data : List.of(data)) message(instance, m);
        } catch (Exception e) { log.warn("Could not handle an outreach event: {}", e.toString()); }
    }

    private void message(String instance, JsonNode m) {
        var ch = jdbc.sql("SELECT id, reply_mode FROM outreach.channels WHERE instance = :i").param("i", instance).query().listOfRows().stream().findFirst().orElse(null);
        if (ch == null) return;
        long channelId = ((Number) ch.get("id")).longValue();
        JsonNode key = m.path("key");
        if (key.path("fromMe").asBoolean(false)) return;
        String jid = key.path("remoteJid").asText("");
        if (jid.endsWith("@lid")) jid = key.path("remoteJidAlt").asText(key.path("senderPn").asText(jid));
        if (!jid.endsWith("@s.whatsapp.net")) return;   // groups, broadcasts, status
        String digits = jid.replaceAll("\\D", ""), id = key.path("id").asText("");
        if (digits.length() < 8 || id.isEmpty()) return;
        JsonNode msg = m.path("message");
        if (msg.has("reactionMessage") || msg.has("protocolMessage") || msg.has("pollUpdateMessage")) return;
        String text = msg.hasNonNull("conversation") ? msg.path("conversation").asText() : msg.path("extendedTextMessage").hasNonNull("text") ? msg.path("extendedTextMessage").path("text").asText() : null;
        String kind = msg.has("imageMessage") ? "[صورة]" : msg.has("audioMessage") ? "[رسالة صوتية]" : msg.has("videoMessage") ? "[فيديو]" : msg.has("documentMessage") ? "[ملف]" : null;
        String shown = text != null && !text.isBlank() ? text : kind;
        if (shown == null) return;
        String phone = "+" + digits;
        Long prospect = jdbc.sql("SELECT id FROM outreach.prospects WHERE phone_norm = :p").param("p", phone).query(Long.class).optional().orElse(null);
        long conv = jdbc.sql("INSERT INTO outreach.conversations (channel_id, external_id, prospect_id, display_name, last_text, last_at, unread) VALUES (:c, :e, :p, :n, :t, now(), 1) " +
                        "ON CONFLICT (channel_id, external_id) DO UPDATE SET last_text = EXCLUDED.last_text, last_at = now(), unread = outreach.conversations.unread + 1, status = 'OPEN', " +
                        "prospect_id = COALESCE(outreach.conversations.prospect_id, EXCLUDED.prospect_id), display_name = COALESCE(outreach.conversations.display_name, EXCLUDED.display_name) RETURNING id")
                .param("c", channelId).param("e", digits).param("p", prospect).param("n", m.path("pushName").asText(null)).param("t", clip(shown, 190)).query(Long.class).single();
        if (jdbc.sql("INSERT INTO outreach.messages (conversation_id, direction, sender, text, external_id) VALUES (:c, 'IN', 'PROSPECT', :t, :e) ON CONFLICT DO NOTHING").param("c", conv).param("t", shown).param("e", id).update() == 0) {
            jdbc.sql("UPDATE outreach.conversations SET unread = GREATEST(0, unread - 1) WHERE id = :c").param("c", conv).update();   // the same message delivered twice
            return;
        }
        if (prospect != null) jdbc.sql("UPDATE outreach.prospects SET status = 'REPLIED', updated_at = now() WHERE id = :p AND status IN ('NEW','CONTACTED')").param("p", prospect).update();
        if (text != null && isStop(text)) { optOut(phone, channelId, conv); return; }
        replies.onMessage(channelId, conv, text);
    }

    /** A short message that is only a stop word (a longer sentence that happens to contain one is a normal message). */
    static boolean isStop(String text) {
        String t = EgyptPlaces.norm(text).replaceAll("[^\\p{L}\\p{N} ]", "").trim();
        if (t.length() > 40) return false;
        for (String w : STOP_WORDS) if (t.equals(EgyptPlaces.norm(w))) return true;
        return false;
    }

    void optOut(String phone, long channelId, long conv) {
        jdbc.sql("INSERT INTO outreach.suppression (phone_norm, reason) VALUES (:p, 'OPT_OUT') ON CONFLICT (phone_norm) DO UPDATE SET reason = 'OPT_OUT'").param("p", phone).update();
        jdbc.sql("UPDATE outreach.campaign_recipients SET status = 'SKIPPED', skip_reason = 'OPTED_OUT' WHERE phone_norm = :p AND status = 'PENDING'").param("p", phone).update();
        jdbc.sql("UPDATE outreach.prospects SET status = 'EXCLUDED', updated_at = now() WHERE phone_norm = :p").param("p", phone).update();
        jdbc.sql("UPDATE outreach.conversations SET status = 'CLOSED', handler = 'HUMAN', unread = 0 WHERE id = :c").param("c", conv).update();
        String reply = "تم إيقاف الرسائل ولن نراسلك مرة أخرى. شكراً لك 🌷";
        try {
            channels.sendText(channelId, phone, reply);
            jdbc.sql("INSERT INTO outreach.messages (conversation_id, direction, sender, text) VALUES (:c, 'OUT', 'BOT', :t)").param("c", conv).param("t", reply).update();
        } catch (RuntimeException e) { log.debug("opt-out confirmation not sent: {}", e.getMessage()); }
    }

    private static String clip(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }

    /** For tests and the inbox: all of a number's blocked state. */
    public Map<String, Object> state(String phone) {
        return jdbc.sql("SELECT reason, first_sent_at FROM outreach.suppression WHERE phone_norm = :p").param("p", phone).query().listOfRows().stream().findFirst().orElse(Map.of());
    }
}
