package com.platform.outreach;

import com.platform.chat.EvolutionApi;
import com.platform.shared.BusinessException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * The admin's own WhatsApp numbers (unofficial, linked by QR like a shop's number, one Evolution instance per number: outreach-&lt;id&gt;), each tied to one or more
 * business types. A channel only ever talks to, and knows about, its own types. The platform's one-time-code number (platform-main) is separate and untouched.
 */
@Service
public class OutreachChannels {
    private static final Logger log = LoggerFactory.getLogger(OutreachChannels.class);
    public static final List<String> TYPES = List.of("STORE", "CLINIC", "LAWYER", "SERVICE");
    static final ZoneId CAIRO = ZoneId.of("Africa/Cairo");
    private static final List<String> EVENTS = List.of("QRCODE_UPDATED", "CONNECTION_UPDATE", "MESSAGES_UPSERT");

    private final JdbcClient jdbc;
    private final EvolutionApi api;
    private final String baseUrl, secret, backendUrl;

    public OutreachChannels(JdbcClient jdbc, EvolutionApi api, @Value("${app.evolution.base-url:}") String baseUrl, @Value("${app.evolution.webhook-secret:}") String secret,
                            @Value("${app.evolution.backend-url:http://backend:8080}") String backendUrl) {
        this.jdbc = jdbc; this.api = api; this.baseUrl = baseUrl == null ? "" : baseUrl.trim(); this.secret = secret == null ? "" : secret; this.backendUrl = backendUrl;
    }

    public boolean available() { return !baseUrl.isBlank() && secret.length() >= 16; }

    public static List<String> cleanTypes(List<String> types) {
        List<String> t = types == null ? List.of() : types.stream().map(s -> s == null ? "" : s.trim().toUpperCase()).filter(s -> !s.isEmpty()).distinct().toList();
        if (t.isEmpty()) throw BusinessException.badRequest("TYPES_REQUIRED", "Pick at least one business type for this number");
        for (String s : t) if (!TYPES.contains(s)) throw BusinessException.badRequest("BAD_TYPE", "Unknown type " + s);
        return t;
    }

    private static final String COLS = "id, kind, name, types, instance, external_id, status, phone, disposable, daily_cap, connected_at, reply_mode, comment_mode, kill_switch, created_at";

    public List<Map<String, Object>> list() {
        return jdbc.sql("SELECT " + COLS + " FROM outreach.channels ORDER BY id").query().listOfRows().stream().map(this::shape).toList();
    }

    public Map<String, Object> get(long id) {
        return jdbc.sql("SELECT " + COLS + " FROM outreach.channels WHERE id = :id").param("id", id).query().listOfRows().stream().findFirst().map(this::shape)
                .orElseThrow(() -> BusinessException.notFound("CHANNEL_NOT_FOUND", "Channel not found"));
    }

    private Map<String, Object> shape(Map<String, Object> r) {
        Map<String, Object> m = com.platform.shared.Rows.camel(r);
        Object t = r.get("types");
        try { m.put("types", t instanceof java.sql.Array a ? List.of((String[]) a.getArray()) : List.of()); } catch (java.sql.SQLException e) { m.put("types", List.of()); }
        long id = ((Number) r.get("id")).longValue();
        m.put("sentToday", sentToday(id));
        m.put("dailyLimit", dailyLimit(r));
        return m;
    }

    /** Messages this number may send today: its fixed cap, 0 = no cap, or the warm-up ramp counted from the day it was linked. */
    int dailyLimit(Map<String, Object> r) {
        Object cap = r.get("daily_cap");
        if (cap != null) return ((Number) cap).intValue();
        Object since = r.get("connected_at");
        LocalDate start = since instanceof java.sql.Date d ? d.toLocalDate() : since instanceof LocalDate l ? l : null;
        return OutreachPolicy.policy().dailyCap(com.platform.chat.unofficial.HumanPolicy.warmupDay(start, LocalDate.now(CAIRO)));
    }

    public long sentToday(long channelId) {
        return jdbc.sql("SELECT coalesce(sum(sent), 0) FROM outreach.channel_daily_counts WHERE channel_id = :c AND day = :d").param("c", channelId).param("d", LocalDate.now(CAIRO)).query(Long.class).single();
    }

    public Map<String, Object> create(String name, List<String> types, boolean disposable) {
        List<String> t = cleanTypes(types);
        if (name == null || name.isBlank()) throw BusinessException.badRequest("NAME_REQUIRED", "Give the number a name");
        if (!available()) throw BusinessException.conflict("EVOLUTION_NOT_AVAILABLE", "WhatsApp linking is not available on this server");
        long id = jdbc.sql("INSERT INTO outreach.channels (name, types, status, disposable) VALUES (:n, CAST(:t AS text[]), 'CONNECTING', :d) RETURNING id")
                .param("n", name.trim()).param("t", ProspectImportService.pgArray(t)).param("d", disposable).query(Long.class).single();
        String instance = "outreach-" + id;
        jdbc.sql("UPDATE outreach.channels SET instance = :i WHERE id = :id").param("i", instance).param("id", id).update();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("instanceName", instance); body.put("integration", "WHATSAPP-BAILEYS"); body.put("qrcode", true); body.put("rejectCall", false); body.put("groupsIgnore", true);
        body.put("alwaysOnline", false); body.put("readMessages", false); body.put("syncFullHistory", false);
        body.put("webhook", Map.of("url", backendUrl + "/api/v1/chat/evolution/webhook/" + secret, "byEvents", false, "base64", false, "events", EVENTS));
        try { api.call("POST", "/instance/create", body); }
        catch (EvolutionApi.EvolutionException e) {
            if (e.status() != 403 && e.status() != 409) { jdbc.sql("DELETE FROM outreach.channels WHERE id = :id").param("id", id).update(); throw BusinessException.conflict("EVOLUTION_UNREACHABLE", "The WhatsApp link service did not answer: " + e.getMessage()); }
        }
        return Map.of("id", id);
    }

    /** The QR code (or pairing code) to scan from WhatsApp > Linked devices; when already linked, just the state. */
    public Map<String, Object> qr(long id) {
        if (!"WHATSAPP".equals(kind(id))) return get(id);
        Map<String, Object> out = new LinkedHashMap<>(refresh(id));
        if ("CONNECTED".equals(out.get("status"))) return out;
        try {
            Map<String, Object> c = api.call("GET", "/instance/connect/" + instance(id), null);
            out.put("qr", c.get("base64")); out.put("pairingCode", c.get("pairingCode"));
        } catch (EvolutionApi.EvolutionException e) { throw BusinessException.conflict("EVOLUTION_UNREACHABLE", "The WhatsApp link service did not answer: " + e.getMessage()); }
        return out;
    }

    private String kind(long id) { return jdbc.sql("SELECT kind FROM outreach.channels WHERE id = :id").param("id", id).query(String.class).optional().orElseThrow(() -> BusinessException.notFound("CHANNEL_NOT_FOUND", "Channel not found")); }

    public Map<String, Object> refresh(long id) {
        if (!"WHATSAPP".equals(kind(id))) return get(id);
        String inst = instance(id);
        try {
            Map<String, Object> s = api.call("GET", "/instance/connectionState/" + inst, null);
            Object i = s.get("instance");
            applyState(inst, i instanceof Map<?, ?> m ? String.valueOf(m.get("state")) : String.valueOf(s.get("state")));
        } catch (EvolutionApi.EvolutionException e) { log.debug("outreach state check failed: {}", e.getMessage()); }
        return get(id);
    }

    /** A connection.update from Evolution (or a state check). A banned or logged-out number pauses every campaign on it. */
    public void applyState(String instance, String state) {
        String st = "open".equalsIgnoreCase(state) ? "CONNECTED" : "connecting".equalsIgnoreCase(state) ? "CONNECTING" : "DISCONNECTED";
        var row = jdbc.sql("SELECT id, status, connected_at FROM outreach.channels WHERE instance = :i").param("i", instance).query().listOfRows().stream().findFirst().orElse(null);
        if (row == null) return;
        long id = ((Number) row.get("id")).longValue();
        jdbc.sql("UPDATE outreach.channels SET status = :s, updated_at = now(), connected_at = CASE WHEN :s = 'CONNECTED' AND connected_at IS NULL THEN :d ELSE connected_at END WHERE id = :id AND status <> 'BANNED'")
                .param("s", st).param("d", LocalDate.now(CAIRO)).param("id", id).update();
        if ("CONNECTED".equals(st)) {
            try {
                Map<String, Object> list = api.call("GET", "/instance/fetchInstances?instanceName=" + instance, null);
                Object data = list.get("data");
                Object first = data instanceof List<?> l && !l.isEmpty() ? l.get(0) : list;
                String jid = first instanceof Map<?, ?> m ? String.valueOf(m.get("ownerJid") != null ? m.get("ownerJid") : m.get("number")) : null;
                if (jid != null && !"null".equals(jid)) jdbc.sql("UPDATE outreach.channels SET phone = :p WHERE id = :id").param("p", jid.replaceAll("\\D", "")).param("id", id).update();
            } catch (RuntimeException ignored) { /* shown to the admin only */ }
        } else if (st.equals("DISCONNECTED")) {
            jdbc.sql("UPDATE outreach.campaigns SET status = 'PAUSED', message = 'The number was disconnected' WHERE channel_id = :c AND status = 'RUNNING'").param("c", id).update();
        }
    }

    public void update(long id, Map<String, Object> body) {
        get(id);
        if (body.containsKey("types")) {
            @SuppressWarnings("unchecked") List<String> t = cleanTypes((List<String>) body.get("types"));
            jdbc.sql("UPDATE outreach.channels SET types = CAST(:t AS text[]), updated_at = now() WHERE id = :id").param("t", ProspectImportService.pgArray(t)).param("id", id).update();
        }
        if (body.get("name") instanceof String n && !n.isBlank()) jdbc.sql("UPDATE outreach.channels SET name = :n, updated_at = now() WHERE id = :id").param("n", n.trim()).param("id", id).update();
        if (body.get("disposable") != null) jdbc.sql("UPDATE outreach.channels SET disposable = :d WHERE id = :id").param("d", Boolean.valueOf(body.get("disposable").toString())).param("id", id).update();
        if (body.containsKey("dailyCap")) {
            Object c = body.get("dailyCap");
            Integer cap = c == null || c.toString().isBlank() ? null : Integer.valueOf(c.toString());
            if (cap != null && (cap < 0 || cap > 1000)) throw BusinessException.badRequest("BAD_CAP", "The daily limit is 0 (none) to 1000");
            jdbc.sql("UPDATE outreach.channels SET daily_cap = :c WHERE id = :id").param("c", cap).param("id", id).update();
        }
        if (body.get("replyMode") instanceof String r) {
            if (!List.of("OFF", "AI", "BOT").contains(r)) throw BusinessException.badRequest("BAD_MODE", "Reply mode is OFF, AI or BOT");
            jdbc.sql("UPDATE outreach.channels SET reply_mode = :r WHERE id = :id").param("r", r).param("id", id).update();
        }
        if (body.get("commentMode") instanceof String cm) {
            if (!List.of("OFF", "STAMP", "AI", "BOT").contains(cm)) throw BusinessException.badRequest("BAD_MODE", "Comment mode is OFF, STAMP, AI or BOT");
            jdbc.sql("UPDATE outreach.channels SET comment_mode = :m WHERE id = :id").param("m", cm).param("id", id).update();
        }
        if (body.get("killSwitch") != null) jdbc.sql("UPDATE outreach.channels SET kill_switch = :k WHERE id = :id").param("k", Boolean.valueOf(body.get("killSwitch").toString())).param("id", id).update();
    }

    public void delete(long id) {
        String inst = jdbc.sql("SELECT instance FROM outreach.channels WHERE id = :id").param("id", id).query(String.class).optional().orElse(null);
        if (inst != null) for (String p : List.of("/instance/logout/" + inst, "/instance/delete/" + inst)) { try { api.call("DELETE", p, null); } catch (RuntimeException e) { log.debug("cleanup {}: {}", p, e.getMessage()); } }
        if (jdbc.sql("SELECT count(*) FROM outreach.campaigns WHERE channel_id = :id").param("id", id).query(Long.class).single() > 0)
            throw BusinessException.conflict("CHANNEL_HAS_CAMPAIGNS", "This number has campaigns. It is disconnected instead of deleted.");
        jdbc.sql("DELETE FROM outreach.channels WHERE id = :id").param("id", id).update();
    }

    /** Disconnect without deleting (used when a channel has history). */
    public void disconnect(long id) {
        if (!"WHATSAPP".equals(kind(id))) { jdbc.sql("UPDATE outreach.channels SET status = 'DISCONNECTED' WHERE id = :id").param("id", id).update(); return; }
        String inst = instance(id);
        try { api.call("DELETE", "/instance/logout/" + inst, null); } catch (RuntimeException e) { log.debug("logout {}: {}", inst, e.getMessage()); }
        jdbc.sql("UPDATE outreach.channels SET status = 'DISCONNECTED' WHERE id = :id").param("id", id).update();
    }

    private String instance(long id) {
        return jdbc.sql("SELECT instance FROM outreach.channels WHERE id = :id").param("id", id).query(String.class).optional().orElseThrow(() -> BusinessException.notFound("CHANNEL_NOT_FOUND", "Channel not found"));
    }

    // ---- global kill switch -----------------------------------------------------------------------------------------------------------

    public boolean globalKill() { return jdbc.sql("SELECT value FROM outreach.settings WHERE key = 'kill_switch'").query(String.class).optional().map("true"::equals).orElse(false); }

    public void setGlobalKill(boolean on) {
        jdbc.sql("INSERT INTO outreach.settings (key, value) VALUES ('kill_switch', :v) ON CONFLICT (key) DO UPDATE SET value = :v").param("v", String.valueOf(on)).update();
        if (on) jdbc.sql("UPDATE outreach.campaigns SET status = 'PAUSED', message = 'Stopped by the kill switch' WHERE status = 'RUNNING'").update();
    }

    // ---- sending ----------------------------------------------------------------------------------------------------------------------

    /** Sends one text from the channel's number. Returns the gateway's message id ("" when it gave none). Throws when the send failed. */
    public String sendText(long channelId, String number, String text) {
        var r = jdbc.sql("SELECT instance, status FROM outreach.channels WHERE id = :id").param("id", channelId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("CHANNEL_NOT_FOUND", "Channel not found"));
        if (!"CONNECTED".equals(r.get("status"))) throw BusinessException.conflict("CHANNEL_NOT_CONNECTED", "The number is not connected");
        int typing = Math.min(4000, 600 + text.length() * 25);
        Map<String, Object> res = api.call("POST", "/message/sendText/" + r.get("instance"), Map.of("number", number.replaceAll("\\D", ""), "text", text, "delay", typing));
        return res != null && res.get("key") instanceof Map<?, ?> k && k.get("id") != null ? String.valueOf(k.get("id")) : "";
    }
}
