package com.platform.chat;

import com.platform.shared.BusinessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * What each connected screen (WhatsApp, Facebook, Instagram...) does on its own: answer messages (OFF / AI / BOT), answer comments (OFF / fixed text / AI / BOT) and message the
 * people who commented (same four). One engine per screen: AI (paid, not for law offices) or the button chatbot (free, law offices only), never both. A screen without a choice
 * (all NULL) keeps following the older tenant-wide settings.
 */
@Service
public class ChannelAutomation {

    public record Modes(String reply, String comment, String dm, String stamp) {
        public boolean chosen() { return reply != null || comment != null || dm != null; }
    }

    private static final Set<String> MESSAGE = Set.of("OFF", "AI", "BOT");
    private static final Set<String> PUBLIC = Set.of("OFF", "STAMP", "AI", "BOT");

    private final JdbcClient jdbc;

    public ChannelAutomation(JdbcClient jdbc) { this.jdbc = jdbc; }

    /** The choice made for the active screen of this platform, empty when the owner made none. */
    public Optional<Modes> forPlatform(UUID tenantId, String platform) {
        return jdbc.sql("SELECT reply_mode, comment_mode, dm_mode, stamp_text FROM chat.channels WHERE tenant_id = :t AND platform = :p AND status = 'ACTIVE' ORDER BY created_at LIMIT 1")
                .param("t", tenantId).param("p", platform).query((rs, i) -> new Modes(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4))).optional().filter(Modes::chosen);
    }

    public List<Map<String, Object>> list(UUID tenantId) {
        return jdbc.sql("SELECT id, platform, name, reply_mode, comment_mode, dm_mode, stamp_text FROM chat.channels WHERE tenant_id = :t ORDER BY created_at").param("t", tenantId).query().listOfRows().stream()
                .map(r -> Map.<String, Object>of("id", r.get("id"), "platform", r.get("platform"), "name", r.get("name") == null ? "" : r.get("name"),
                        "replyMode", r.get("reply_mode") == null ? "" : r.get("reply_mode"), "commentMode", r.get("comment_mode") == null ? "" : r.get("comment_mode"),
                        "dmMode", r.get("dm_mode") == null ? "" : r.get("dm_mode"), "stampText", r.get("stamp_text") == null ? "" : r.get("stamp_text"))).toList();
    }

    public void save(UUID tenantId, UUID channelId, String reply, String comment, String dm, String stamp, boolean lawyer) {
        var platform = jdbc.sql("SELECT platform FROM chat.channels WHERE id = :i AND tenant_id = :t").param("i", channelId).param("t", tenantId).query(String.class).optional()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Channel not found"));
        if (!MESSAGE.contains(reply)) throw BusinessException.badRequest("INVALID_MODE", "Message reply must be OFF, AI or BOT");
        if (!PUBLIC.contains(comment) || !PUBLIC.contains(dm)) throw BusinessException.badRequest("INVALID_MODE", "Mode must be OFF, STAMP, AI or BOT");
        boolean commentsHere = "FACEBOOK".equals(platform) || "INSTAGRAM".equals(platform);
        if (!commentsHere && (!"OFF".equals(comment) || !"OFF".equals(dm))) throw BusinessException.badRequest("INVALID_MODE", "Comments exist only on Facebook and Instagram");
        var all = List.of(reply, comment, dm);
        if (lawyer && all.contains("AI")) throw BusinessException.badRequest("AI_NOT_FOR_LAWYERS", "Law offices use the free chatbot, not AI");
        if (!lawyer && all.contains("BOT")) throw BusinessException.badRequest("BOT_ONLY_FOR_LAWYERS", "The chatbot is for law offices only");
        if (all.contains("AI") && all.contains("BOT")) throw BusinessException.badRequest("ONE_ENGINE", "Choose AI or the chatbot for a screen, not both");
        String text = stamp == null ? null : stamp.trim();
        if (text != null && text.length() > 500) throw BusinessException.badRequest("STAMP_TOO_LONG", "The fixed reply is too long");
        if (("STAMP".equals(comment) || "STAMP".equals(dm)) && (text == null || text.isEmpty())) throw BusinessException.badRequest("STAMP_REQUIRED", "Write the fixed reply text");
        jdbc.sql("UPDATE chat.channels SET reply_mode = :r, comment_mode = :c, dm_mode = :d, stamp_text = :s WHERE id = :i AND tenant_id = :t")
                .param("r", reply).param("c", comment).param("d", dm).param("s", text == null || text.isEmpty() ? null : text).param("i", channelId).param("t", tenantId).update();
    }
}
