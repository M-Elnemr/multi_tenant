package com.platform.chat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.audit.AuditService;
import com.platform.core.auth.LoginThrottle;
import com.platform.shared.BusinessException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Optional "use my own WhatsApp number" mode. The shop owner switches it on in Settings after reading the warning, scans a QR code with the phone, and from then on the AI seller
 * answers on that number, and order confirmations and cart reminders go out as normal free messages. It is unofficial (it behaves like WhatsApp Web), so WhatsApp may ban the number:
 * it is off for every shop until the owner turns it on, sends are rate limited with a typing delay, groups and broadcasts are ignored, and it is never used for anything else.
 */
@Service
public class EvolutionService {
    private static final Logger log = LoggerFactory.getLogger(EvolutionService.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<String> EVENTS = List.of("QRCODE_UPDATED", "CONNECTION_UPDATE", "MESSAGES_UPSERT");

    private final JdbcClient jdbc;
    private final EvolutionApi api;
    private final ProductShare share;
    private final com.platform.commerce.GenderService genders;
    private final ChatService chat;
    private final WhatsAppConfirmService waConfirm;
    private final LoginThrottle throttle;
    private final AuditService audit;
    private final String baseUrl, secret, backendUrl;
    private final int typingDelayMs;
    private final ExecutorService pool;
    private final java.util.concurrent.ScheduledExecutorService timers = Executors.newSingleThreadScheduledExecutor();
    private final InboundBurst burst;
    private final MediaReader media;
    private com.platform.legal.LegalBot lawyerBot;
    private com.platform.billing.OutboundBilling billing;

    /** The law office assistant (fixed menus, no AI) and the message price; set after construction to keep the chat and legal packages from needing each other at start-up. */
    @org.springframework.beans.factory.annotation.Autowired
    void lawyerBot(@Lazy com.platform.legal.LegalBot lawyerBot, @Lazy com.platform.billing.OutboundBilling billing) { this.lawyerBot = lawyerBot; this.billing = billing; }

    public EvolutionService(JdbcClient jdbc, EvolutionApi api, @Lazy ChatService chat, @Lazy WhatsAppConfirmService waConfirm, LoginThrottle throttle, AuditService audit, com.platform.commerce.GenderService genders, ProductShare share, MediaReader media,
                            @Value("${app.evolution.base-url:}") String baseUrl, @Value("${app.evolution.webhook-secret:}") String secret, @Value("${app.evolution.backend-url:http://backend:8080}") String backendUrl,
                            @Value("${app.evolution.typing-delay-ms:1500}") int typingDelayMs, @Value("${app.evolution.async:true}") boolean async, @Value("${app.chat.burst-ms:0}") long burstMs) {
        this.jdbc = jdbc;
        this.api = api;
        this.chat = chat;
        this.genders = genders;
        this.share = share;
        this.media = media;
        this.waConfirm = waConfirm;
        this.throttle = throttle;
        this.audit = audit;
        this.baseUrl = baseUrl == null ? "" : baseUrl.trim();
        this.secret = secret == null ? "" : secret.trim();
        this.backendUrl = backendUrl == null ? "" : backendUrl.trim().replaceAll("/+$", "");
        this.typingDelayMs = Math.max(0, typingDelayMs);
        this.pool = async ? Executors.newFixedThreadPool(2) : null;
        this.burst = pool == null ? new InboundBurst(timers, Runnable::run, 0, 0) : new InboundBurst(timers, pool, burstMs, 15_000);
        ReplyMetrics.pool("evolution", pool);   // measurement only: how busy the 2 workers are and how many replies wait for one
        ReplyMetrics.gauge("elmanassa.burst.pending", burst, InboundBurst::pendingBursts, "pool", "evolution");
    }

    /** True when this server runs an Evolution API; without one the switch in Settings is hidden. */
    public boolean available() { return !baseUrl.isBlank() && secret.length() >= 16; }

    private Map<String, Object> row(UUID tenantId) {
        return jdbc.sql("SELECT enabled, instance, status, phone, accepted_at FROM chat.evolution_settings WHERE tenant_id = :t").param("t", tenantId).query().listOfRows().stream().findFirst().orElse(null);
    }

    public Map<String, Object> info(UUID tenantId) {
        var r = row(tenantId);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("available", available());
        m.put("enabled", r != null && Boolean.TRUE.equals(r.get("enabled")));
        m.put("status", r == null ? "DISCONNECTED" : r.get("status"));
        m.put("phone", r == null ? null : r.get("phone"));
        m.put("acceptedAt", r == null ? null : r.get("accepted_at"));
        return m;
    }

    private boolean running(UUID tenantId) { return jdbc.sql("SELECT " + com.platform.shared.TenantState.running("CAST(:t AS uuid)")).param("t", tenantId).query(Boolean.class).single(); }

    /** The shop is being deleted: unlink its phone and remove its instance from the service (its rows go with the shop). Never throws. */
    public void purge(UUID tenantId) {
        try {
            var r = row(tenantId);
            if (r == null || !available()) return;
            String inst = r.get("instance").toString();
            for (String path : List.of("/instance/logout/" + inst, "/instance/delete/" + inst)) {
                try { api.call("DELETE", path, null); } catch (RuntimeException e) { log.debug("Evolution cleanup {}: {}", path, e.getMessage()); }
            }
        } catch (RuntimeException e) { log.warn("Could not remove the Evolution instance of a deleted shop: {}", e.getMessage()); }
    }

    /** True when the shop turned the mode on and its phone is linked right now. */
    public boolean connected(UUID tenantId) {
        if (!available()) return false;
        var r = row(tenantId);
        // a suspended, cancelled or archived shop sends nothing, whatever its phone status
        return r != null && Boolean.TRUE.equals(r.get("enabled")) && "CONNECTED".equals(r.get("status"))
                && jdbc.sql("SELECT " + com.platform.shared.TenantState.running("CAST(:t AS uuid)")).param("t", tenantId).query(Boolean.class).single();
    }

    // ---- shop side ----------------------------------------------------------------------------------------------------------------

    public Map<String, Object> enable(UUID tenantId, UUID actor, boolean acceptedRisk) {
        if (!acceptedRisk) throw BusinessException.badRequest("RISK_NOT_ACCEPTED", "You must accept the warning first");
        if (!available()) throw BusinessException.conflict("EVOLUTION_NOT_AVAILABLE", "This feature is not available on this server");
        String instance = "shop-" + tenantId.toString().replace("-", "").substring(0, 16);
        jdbc.sql("""
                INSERT INTO chat.evolution_settings (tenant_id, enabled, instance, status, accepted_at, accepted_by) VALUES (:t, TRUE, :i, 'CONNECTING', now(), :a)
                ON CONFLICT (tenant_id) DO UPDATE SET enabled = TRUE, status = 'CONNECTING', accepted_at = now(), accepted_by = :a, updated_at = now()
                """).param("t", tenantId).param("i", instance).param("a", actor).update();
        String inst = row(tenantId).get("instance").toString();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("instanceName", inst);
        body.put("integration", "WHATSAPP-BAILEYS");
        body.put("qrcode", true);
        body.put("rejectCall", false);
        body.put("groupsIgnore", true);
        body.put("alwaysOnline", false);
        body.put("readMessages", false);
        body.put("syncFullHistory", false);
        body.put("webhook", Map.of("url", backendUrl + "/api/v1/chat/evolution/webhook/" + secret, "byEvents", false, "base64", false, "events", EVENTS));
        try {
            api.call("POST", "/instance/create", body);
        } catch (EvolutionApi.EvolutionException e) {
            if (e.status() != 403 && e.status() != 409) throw unreachable(e);   // an existing instance of the shop is fine: we reconnect it below
        }
        audit.record(actor, tenantId, "EVOLUTION_ENABLED", "evolution", null, null);
        return qr(tenantId);
    }

    /** The QR code to scan from WhatsApp > Linked devices, and the current state of the link. */
    public Map<String, Object> qr(UUID tenantId) {
        var r = row(tenantId);
        if (r == null || !Boolean.TRUE.equals(r.get("enabled"))) throw BusinessException.conflict("EVOLUTION_OFF", "Turn the feature on first");
        String inst = r.get("instance").toString();
        Map<String, Object> out = new LinkedHashMap<>(refresh(tenantId));
        if ("CONNECTED".equals(out.get("status"))) return out;
        try {
            Map<String, Object> c = api.call("GET", "/instance/connect/" + inst, null);
            out.put("qr", c.get("base64"));
            out.put("pairingCode", c.get("pairingCode"));
        } catch (EvolutionApi.EvolutionException e) {
            throw unreachable(e);
        }
        return out;
    }

    /** Asks Evolution whether the phone is linked and stores the answer. */
    public Map<String, Object> refresh(UUID tenantId) {
        var r = row(tenantId);
        if (r == null) return info(tenantId);
        try {
            Map<String, Object> s = api.call("GET", "/instance/connectionState/" + r.get("instance"), null);
            Object inst = s.get("instance");
            String state = inst instanceof Map<?, ?> m ? String.valueOf(m.get("state")) : String.valueOf(s.get("state"));
            applyState(tenantId, state);
        } catch (EvolutionApi.EvolutionException e) {
            log.debug("Evolution state check failed: {}", e.getMessage());
        }
        return info(tenantId);
    }

    private void applyState(UUID tenantId, String state) {
        String st = "open".equalsIgnoreCase(state) ? "CONNECTED" : "connecting".equalsIgnoreCase(state) ? "CONNECTING" : "DISCONNECTED";
        jdbc.sql("UPDATE chat.evolution_settings SET status = :s, updated_at = now() WHERE tenant_id = :t AND enabled").param("s", st).param("t", tenantId).update();
        if ("CONNECTED".equals(st)) {
            try {
                Map<String, Object> list = api.call("GET", "/instance/fetchInstances?instanceName=" + row(tenantId).get("instance"), null);
                Object data = list.get("data");
                Object first = data instanceof List<?> l && !l.isEmpty() ? l.get(0) : list;
                String jid = first instanceof Map<?, ?> m ? String.valueOf(m.get("ownerJid") != null ? m.get("ownerJid") : m.get("number")) : null;
                if (jid != null && !"null".equals(jid)) jdbc.sql("UPDATE chat.evolution_settings SET phone = :p WHERE tenant_id = :t").param("p", jid.replaceAll("\\D", "")).param("t", tenantId).update();
            } catch (RuntimeException ignored) { /* the number is only shown to the owner */ }
        }
    }

    /** Turns the mode off: the phone is unlinked and the instance removed. Messages go back to the official channel only. */
    public Map<String, Object> disable(UUID tenantId, UUID actor) {
        var r = row(tenantId);
        if (r != null) {
            String inst = r.get("instance").toString();
            for (String path : List.of("/instance/logout/" + inst, "/instance/delete/" + inst)) {
                try { api.call("DELETE", path, null); } catch (RuntimeException e) { log.debug("Evolution cleanup {}: {}", path, e.getMessage()); }
            }
            jdbc.sql("UPDATE chat.evolution_settings SET enabled = FALSE, status = 'DISCONNECTED', phone = NULL, updated_at = now() WHERE tenant_id = :t").param("t", tenantId).update();
            audit.record(actor, tenantId, "EVOLUTION_DISABLED", "evolution", null, null);
        }
        return info(tenantId);
    }

    /** A test message from the shop's own number to a number the owner types. */
    public void test(UUID tenantId, String number, String text) {
        if (!connected(tenantId)) throw BusinessException.conflict("EVOLUTION_OFF", "Link your phone first");
        String n = number == null ? "" : number.replaceAll("\\D", "");
        if (n.length() < 8 || n.length() > 15) throw BusinessException.badRequest("VALIDATION_ERROR", "Type the number with its country code");
        if (!sendFree(tenantId, n, text == null || text.isBlank() ? "✅ رسالة تجريبية من متجرك / Test message from your shop" : text.trim())) throw BusinessException.conflict("EVOLUTION_SEND_FAILED", "The message could not be sent");
    }

    // ---- the daily report on the shop's own number (a message to itself) ------------------------------------------------------------

    public Map<String, Object> reportSettings(UUID tenantId) {
        var r = jdbc.sql("SELECT enabled, status, phone, report_mode, report_enabled, to_char(report_send_after, 'HH24:MI') AS send_after, report_language FROM chat.evolution_settings WHERE tenant_id = :t").param("t", tenantId).query().listOfRows().stream().findFirst().orElse(null);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("mode", r == null ? "PAID" : r.get("report_mode"));
        m.put("enabled", r != null && Boolean.TRUE.equals(r.get("report_enabled")));
        m.put("sendAfter", r == null ? "23:00" : r.get("send_after"));
        m.put("language", r == null ? "ar" : r.get("report_language"));
        m.put("linked", connected(tenantId));
        m.put("phone", r == null ? null : r.get("phone"));
        return m;
    }

    public Map<String, Object> saveReport(UUID tenantId, String mode, Boolean enabled, String sendAfter, String language) {
        if (mode != null && !List.of("PAID", "FREE").contains(mode)) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown way of sending");
        if (language != null && !List.of("ar", "en").contains(language)) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown language");
        java.time.LocalTime at = null;
        if (sendAfter != null) {
            try { at = java.time.LocalTime.parse(sendAfter); } catch (RuntimeException e) { throw BusinessException.badRequest("VALIDATION_ERROR", "Time must look like 23:59"); }
            if (at.isBefore(java.time.LocalTime.of(18, 0))) throw BusinessException.badRequest("VALIDATION_ERROR", "The report is an end-of-day report: choose a time from 18:00 to 23:59");
        }
        if ("FREE".equals(mode) && !connected(tenantId)) throw BusinessException.conflict("EVOLUTION_OFF", "Link your own WhatsApp number first");
        if (jdbc.sql("UPDATE chat.evolution_settings SET report_mode = coalesce(:m, report_mode), report_enabled = coalesce(:e, report_enabled), report_send_after = coalesce(CAST(:a AS time), report_send_after), report_language = coalesce(:l, report_language), updated_at = now() WHERE tenant_id = :t")
                .param("m", mode).param("e", enabled).param("a", at == null ? null : at.toString()).param("l", language).param("t", tenantId).update() == 0 && !"PAID".equals(mode) && mode != null)
            throw BusinessException.conflict("EVOLUTION_OFF", "Link your own WhatsApp number first");
        return reportSettings(tenantId);
    }

    /** The number the report goes to: the shop's own linked number (a message to itself). Null when the phone is not linked. */
    public String selfNumber(UUID tenantId) {
        if (!connected(tenantId)) return null;
        String p = jdbc.sql("SELECT phone FROM chat.evolution_settings WHERE tenant_id = :t").param("t", tenantId).query(String.class).optional().orElse(null);
        return p == null || p.isBlank() ? null : p;
    }

    // ---- sending --------------------------------------------------------------------------------------------------------------------

    /** Result of one paced send: SENT, FAILED, or DEFERRED (the shop is at its per-minute limit; try again on the next pass). */
    /** Shows «typing…» on the customer's WhatsApp for about 8 seconds (Evolution presence); sent again every 8 s while the reply is written. */
    private void typing(UUID tenantId, String number) {
        api.call("POST", "/chat/sendPresence/" + row(tenantId).get("instance"), Map.of("number", number.replaceAll("\\D", ""), "presence", "composing", "delay", 8_000));
    }

    public enum Delivery { SENT, FAILED, DEFERRED }

    /** One message from the shop's own number, text or a picture with the text as its caption. Used by broadcasts, which retry a deferred message later. */
    public Delivery deliver(UUID tenantId, String number, String text, String imageUrl) { return deliver(tenantId, number, text, imageUrl, null); }

    /** Same, and {@code midSink} receives the platform's id of the message that went out (when the gateway returns one). */
    public Delivery deliver(UUID tenantId, String number, String text, String imageUrl, java.util.function.Consumer<String> midSink) {
        try {
            if (!connected(tenantId)) return Delivery.FAILED;
            try { throttle.check("evo-out|" + tenantId, 20, Duration.ofMinutes(1)); } catch (BusinessException e) { return Delivery.DEFERRED; }
            String n = number.replaceAll("\\D", ""), inst = row(tenantId).get("instance").toString();
            Map<String, Object> res;
            if (imageUrl != null && !imageUrl.isBlank()) res = api.call("POST", "/message/sendMedia/" + inst, Map.of("number", n, "mediatype", "image", "media", imageUrl, "caption", text == null ? "" : text, "delay", typingDelayMs));
            else res = api.call("POST", "/message/sendText/" + inst, Map.of("number", n, "text", text, "delay", typingDelayMs));
            if (midSink != null) midSink.accept(keyId(res));
            return Delivery.SENT;
        } catch (RuntimeException e) {
            log.warn("Unofficial WhatsApp send failed: {}", e.getMessage());
            return Delivery.FAILED;
        }
    }

    /** Sends a normal text from the shop's own number. False when the mode is off, the phone is not linked, the shop is sending too fast, or the send failed. Never throws. */
    public boolean sendFree(UUID tenantId, String number, String text) { return sendFreeMid(tenantId, number, text) != null; }

    /** The id of a message the gateway sent ({@code key.id} of its answer), or null when it returned none. */
    static String keyId(Map<String, Object> res) {
        return res != null && res.get("key") instanceof Map<?, ?> k && k.get("id") != null ? String.valueOf(k.get("id")) : null;
    }

    /**
     * Sends a normal text from the shop's own number and returns the platform's id of it ("" when the gateway gave none; null when the mode is off, the phone is not linked, the shop is sending
     * too fast or the send failed). Never throws.
     */
    public String sendFreeMid(UUID tenantId, String number, String text) {
        try {
            if (!connected(tenantId) || text == null || text.isBlank()) return null;
            throttle.check("evo-out|" + tenantId, 20, Duration.ofMinutes(1));   // a person does not send faster; a ban is likelier when a number does
            String n = number.replaceAll("\\D", "");
            String id = keyId(api.call("POST", "/message/sendText/" + row(tenantId).get("instance"), Map.of("number", n, "text", text, "delay", typingDelayMs)));
            return id == null ? "" : id;   // "" = sent, the gateway gave no id (never stored as one)
        } catch (RuntimeException e) {
            log.warn("Unofficial WhatsApp send failed: {}", e.getMessage());
            return null;
        }
    }

    private volatile MessageReplies replies;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void replies(MessageReplies replies) { this.replies = replies; }

    // ---- Evolution calls us ----------------------------------------------------------------------------------------------------------

    public boolean validSecret(String given) {
        return available() && given != null && MessageDigest.isEqual(secret.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
    }

    public void handle(String raw) {
        if (pool != null) pool.execute(() -> handleNow(raw)); else handleNow(raw);
    }

    void handleNow(String raw) {
        try {
            JsonNode root = JSON.readTree(raw);
            String instance = root.path("instance").asText("");
            var tenant = jdbc.sql("SELECT tenant_id FROM chat.evolution_settings WHERE instance = :i AND enabled").param("i", instance).query(UUID.class).optional();
            if (tenant.isEmpty()) return;
            UUID tenantId = tenant.get();
            if (!running(tenantId)) return;   // a suspended, cancelled or archived shop does not answer customers
            boolean lawyer = "LAWYER".equals(jdbc.sql("SELECT tenant_type FROM core.tenants WHERE id = :t").param("t", tenantId).query(String.class).optional().orElse(""));
            String event = root.path("event").asText("").toLowerCase().replace('_', '.');
            JsonNode data = root.path("data");
            if (event.equals("connection.update")) { applyState(tenantId, data.path("state").asText("")); return; }
            if (!event.equals("messages.upsert")) return;
            // a law office: never the AI seller; only its free menu assistant, when the lawyer turned it on (its phone is often personal: see LegalBot)
            if (lawyer) { for (JsonNode m : data.isArray() ? data : List.of(data)) lawyerMessage(tenantId, m); return; }
            for (JsonNode m : data.isArray() ? data : List.of(data)) message(tenantId, m);
        } catch (Exception e) {
            log.warn("Could not handle an Evolution event: {}", e.toString());
        }
    }

    /** A message to a law office's linked number: the menu assistant answers (0.1 EGP per reply from the office's own number, given back when the send fails). */
    private void lawyerMessage(UUID tenantId, JsonNode m) {
        JsonNode key = m.path("key");
        if (key.path("fromMe").asBoolean(false) || lawyerBot == null) return;
        String jid = key.path("remoteJid").asText("");
        if (jid.endsWith("@lid")) jid = key.path("remoteJidAlt").asText(key.path("senderPn").asText(jid));
        if (!jid.endsWith("@s.whatsapp.net")) return;   // groups, broadcasts and status updates are never answered
        String sender = jid.replaceAll("\\D", ""), id = key.path("id").asText("");
        if (sender.length() < 8 || id.isEmpty()) return;
        if (jdbc.sql("INSERT INTO chat.meta_events (mid) VALUES (:m) ON CONFLICT DO NOTHING").param("m", "evo:" + id).update() == 0) return;
        JsonNode msg = m.path("message");
        if (msg.has("reactionMessage") || msg.has("protocolMessage") || msg.has("pollUpdateMessage")) return;
        String text = msg.hasNonNull("conversation") ? msg.path("conversation").asText() : msg.path("extendedTextMessage").hasNonNull("text") ? msg.path("extendedTextMessage").path("text").asText()
                : msg.path("buttonsResponseMessage").hasNonNull("selectedDisplayText") ? msg.path("buttonsResponseMessage").path("selectedDisplayText").asText()
                : msg.path("listResponseMessage").hasNonNull("title") ? msg.path("listResponseMessage").path("title").asText() : null;
        try { throttle.check("legal-bot|" + tenantId + "|" + sender, 40, Duration.ofMinutes(10)); } catch (BusinessException e) { return; }
        var reply = lawyerBot.handle(tenantId, "WHATSAPP", sender, m.path("pushName").asText(""), text);
        if (reply.isEmpty()) return;
        String ref = "legal-bot:" + id;
        if (!billing.charge(tenantId, ref, "WhatsApp assistant reply")) {
            billing.notifyNoCredit(tenantId, "LEGAL_BOT", "المساعد الآلي لم يرد", "رصيدك لا يكفي لردود المساعد الآلي على واتساب. اشحن الرصيد ليعود الرد.");
            return;
        }
        if (sendFreeMid(tenantId, sender, reply.get().text()) == null) billing.refund(tenantId, ref, "WhatsApp assistant reply not sent");
    }

    private void message(UUID tenantId, JsonNode m) {
        JsonNode key = m.path("key");
        if (key.path("fromMe").asBoolean(false)) return;
        String jid = key.path("remoteJid").asText("");
        if (jid.endsWith("@lid")) jid = key.path("remoteJidAlt").asText(key.path("senderPn").asText(jid));   // newer WhatsApp ids: the phone number is in the alternate field
        if (!jid.endsWith("@s.whatsapp.net")) return;   // groups, broadcasts and status updates are never answered
        String sender = jid.replaceAll("\\D", "");
        String id = key.path("id").asText("");
        if (sender.length() < 8 || id.isEmpty()) return;
        if (jdbc.sql("INSERT INTO chat.meta_events (mid) VALUES (:m) ON CONFLICT DO NOTHING").param("m", "evo:" + id).update() == 0) return;
        JsonNode msg = m.path("message");
        if (msg.has("reactionMessage") || msg.has("protocolMessage") || msg.has("pollUpdateMessage")) return;   // a reaction (❤️ on a message), an edit or a poll vote is not a message to answer
        String text = msg.hasNonNull("conversation") ? msg.path("conversation").asText() : msg.path("extendedTextMessage").hasNonNull("text") ? msg.path("extendedTextMessage").path("text").asText() : null;
        String name = m.path("pushName").asText(""), burstKey = tenantId + "|" + sender;
        ReplyRef quoted = replyOf(m, jid);
        if (quoted == null && m.toString().contains("contextInfo")) log.info("WhatsApp message with a contextInfo but no quote found; payload keys: {}", shape(m, "", 0, new java.util.ArrayList<>()));   // key names only
        var meta = new ChatService.InboundMeta(id, quoted);
        // a photo or voice note is read into text (a few seconds); what the customer sends meanwhile waits for it, so «بكام ده؟» is answered with the photo, in order
        MediaReader.Kind kind = msg.has("imageMessage") ? MediaReader.Kind.IMAGE : msg.has("audioMessage") ? MediaReader.Kind.AUDIO : null;
        if ((text == null || text.isBlank()) && kind != null && media.enabled() && chat.enabled(tenantId, "WHATSAPP") && chat.hasPoints(tenantId) && mediaAllowed(burstKey)) {
            JsonNode part = msg.path(kind == MediaReader.Kind.IMAGE ? "imageMessage" : "audioMessage");
            var ref = new MediaReader.Media(kind, () -> mediaBytes(tenantId, m, kind), part.path("mimetype").asText(null), part.path("caption").asText(null));
            if (burst.enabled()) {
                var release = burst.hold(burstKey, meta, (joined, metas) -> respond(tenantId, sender, joined, name, ChatService.input(metas)));
                String read = null;
                try { read = media.read(tenantId, "WHATSAPP", ref); } finally { release.accept(read); }
                return;
            }
            text = media.read(tenantId, "WHATSAPP", ref);
        }
        // a customer's quick lines are joined and answered once (see InboundBurst); empty messages go straight on
        if (burst.enabled() && text != null && !text.isBlank()) { burst.add(burstKey, text, meta, (joined, metas) -> respond(tenantId, sender, joined, name, ChatService.input(metas))); return; }
        respond(tenantId, sender, text, name, ChatService.input(List.of(meta)));
    }

    /**
     * The contextInfo that carries the quoted message's id, wherever the payload keeps it: on the message type itself (extendedTextMessage, an image or video with a caption), inside a wrapper
     * (ephemeralMessage, viewOnceMessage, documentWithCaptionMessage, editedMessage) or at the top of the event data. A contextInfo nested INSIDE a quotedMessage is that message's own quote, never ours.
     */
    static JsonNode findContext(JsonNode n, int depth) {
        if (n == null || !n.isObject() || depth > 6) return null;
        if (n.path("contextInfo").path("stanzaId").isTextual()) return n.path("contextInfo");
        for (var f : n.properties()) {
            if (f.getKey().equals("quotedMessage") || f.getKey().equals("contextInfo")) continue;
            JsonNode found = findContext(f.getValue(), depth + 1);
            if (found != null) return found;
        }
        return null;
    }

    /** Only the key names of a payload (never a value), to see where a quote sits when none was found. */
    static String shape(JsonNode n, String path, int depth, List<String> out) {
        if (n == null || !n.isObject() || depth > 5 || out.size() > 60) return "";
        for (var f : n.properties()) {
            String p = path.isEmpty() ? f.getKey() : path + "." + f.getKey();
            out.add(p);
            shape(f.getValue(), p, depth + 1, out);
        }
        return String.join(",", out);
    }

    /**
     * The message a customer quoted on their own number's WhatsApp: {@code contextInfo.stanzaId} is its id and {@code quotedMessage} carries its content, so unlike the Cloud API the text arrives
     * with the reply. Who wrote it: our own message (found by its id when the reply is resolved) or the customer's: {@code participant} is the quoted message's author.
     */
    static ReplyRef replyOf(JsonNode msg, String customerJid) {
        JsonNode ctx = findContext(msg, 0);
        if (ctx == null) return null;
        String stanza = ctx.path("stanzaId").asText("");
        JsonNode q = ctx.path("quotedMessage");
        String text = q.hasNonNull("conversation") ? q.path("conversation").asText() : q.path("extendedTextMessage").hasNonNull("text") ? q.path("extendedTextMessage").path("text").asText()
                : q.path("imageMessage").hasNonNull("caption") ? q.path("imageMessage").path("caption").asText() : q.path("videoMessage").hasNonNull("caption") ? q.path("videoMessage").path("caption").asText() : null;
        boolean media = q.has("imageMessage") || q.has("videoMessage") || q.has("documentMessage") || q.has("audioMessage");
        String author = ctx.path("participant").asText("");
        String sender = !author.isEmpty() && author.replaceAll("\\D", "").equals(customerJid.replaceAll("\\D", "")) ? "customer" : "shop";
        ReplyRef.Quote quote = q.isMissingNode() || q.isEmpty() ? null : new ReplyRef.Quote(sender, media && (text == null || text.isBlank()) ? "attachment" : media ? "image" : "text", text, media, null, "whatsapp");
        return ReplyRef.ofMid(stanza, quote);
    }

    /** At most 20 photos and voice notes read per customer in 10 minutes (each read costs a model call); past that they get the "please type" answer. */
    private boolean mediaAllowed(String key) {
        try { throttle.check("media|" + key, 20, Duration.ofMinutes(10)); return true; } catch (BusinessException e) { return false; }
    }

    /**
     * The media's bytes: in the webhook when Evolution is set to include them, else asked of Evolution with the whole message as the webhook gave it (its media key and link):
     * Evolution does not keep messages here (DATABASE_SAVE_DATA_NEW_MESSAGE=false), so asking by the message id alone answers «Message not found».
     */
    @SuppressWarnings("unchecked")
    private byte[] mediaBytes(UUID tenantId, JsonNode m, MediaReader.Kind kind) {
        String b64 = m.path("message").path("base64").asText("");
        if (b64.isEmpty()) {
            Map<String, Object> whole = JSON.convertValue(m, Map.class);
            var res = api.call("POST", "/chat/getBase64FromMediaMessage/" + row(tenantId).get("instance"), Map.of("message", whole, "convertToMp4", false));
            b64 = String.valueOf(res.getOrDefault("base64", ""));
        }
        byte[] bytes = java.util.Base64.getMimeDecoder().decode(b64.replaceFirst("^data:[^,]*,", ""));
        if (bytes.length > (kind == MediaReader.Kind.IMAGE ? QwenMediaReader.MAX_IMAGE : QwenMediaReader.MAX_AUDIO)) throw new IllegalStateException("too large: " + bytes.length + " bytes");
        return bytes;
    }

    /** Answers one customer message; the reply's trace is completed here once the outbound sends (or the decision to send nothing) are done. */
    private void respond(UUID tenantId, String sender, String text, String pushName, ChatService.ReplyInput in) {
        try { respondNow(tenantId, sender, text, pushName, in); } finally { ReplyTrace.completeDeferred(); }
    }

    private void respondNow(UUID tenantId, String sender, String text, String pushName, ChatService.ReplyInput in) {
        ChatService.Reply sentReply = null;
        boolean aiOn = chat.enabled(tenantId, "WHATSAPP");
        String answer;
        List<ProductShare.Card> cards = List.of();
        try {
            if (text == null || text.isBlank()) {
                if (!aiOn) return;
                answer = "أستطيع قراءة الرسائل النصية فقط، {اكتب|اكتبي} لي ما {تحتاجه|تحتاجيه} 🙏 / I can only read text messages, please type what you need.";
            } else {
                throttle.check("chat-evo|" + tenantId + "|" + sender, 40, Duration.ofMinutes(10));
                var special = waConfirm.handle(tenantId, sender, text);
                if (special.isPresent()) answer = special.get();
                else if (!aiOn) return;
                else {
                    ChatService.Reply reply;
                    try (var typing = Typing.start(() -> typing(tenantId, sender), 8_000)) {   // «typing…» on the customer's WhatsApp while a slow reply is written
                        reply = chat.reply(tenantId, "WHATSAPP", sender, null, text.length() > 1000 ? text.substring(0, 1000) : text, pushName, in);
                    }
                    if (reply.text() == null || reply.text().isBlank()) return;   // the shop team took this chat over: nothing goes out automatically
                    sentReply = reply;
                    answer = reply.text();
                    if (reply.order() != null && reply.order().get("accountNotice") instanceof String n && !n.isBlank()) answer += "\n\n" + n;   // confirmed on WhatsApp: the account message follows
                    cards = share.pick(tenantId, answer, reply.products());
                }
            }
        } catch (BusinessException e) {
            log.debug("Evolution message ignored: {}", e.getMessage());
            return;
        }
        // the customer's gender from our records, else from the name WhatsApp shows for them
        com.platform.shared.Gender g = genders.forPhone(tenantId, sender);
        if (g == com.platform.shared.Gender.UNKNOWN) g = com.platform.commerce.GenderService.forName(pushName);
        for (String message : ChatService.messages(g.apply(answer)))   // the assistant may answer two separate topics in two messages
            for (String part : MetaChannelService.chunks(message, 3000)) {
                String mid = ReplyTrace.outbound("WHATSAPP", "evolution", "text", () -> sendFreeMid(tenantId, sender, part));
                if (sentReply != null && replies != null) replies.recordMid(tenantId, sentReply.conversationId(), sentReply.messageId(), mid, part);   // so the customer's reply to THIS bubble is found
            }
        for (var card : cards) {   // the picture, price and link of each product the assistant suggested; a product without a picture goes as its link alone
            String[] cardMid = new String[1];
            Delivery d = ReplyTrace.outbound("WHATSAPP", "evolution", "card", () -> deliver(tenantId, sender, card.caption(), card.imageUrl(), m -> cardMid[0] = m), r -> r != Delivery.FAILED);
            if (d == Delivery.FAILED && card.imageUrl() != null) d = ReplyTrace.outbound("WHATSAPP", "evolution", "card", () -> deliver(tenantId, sender, card.caption(), null, m -> cardMid[0] = m), r -> r != Delivery.FAILED);
            if (sentReply != null && replies != null) replies.recordMid(tenantId, sentReply.conversationId(), sentReply.messageId(), cardMid[0], card.caption());
        }
    }

    private static BusinessException unreachable(EvolutionApi.EvolutionException e) {
        return BusinessException.conflict("EVOLUTION_UNREACHABLE", "The WhatsApp link service did not answer: " + e.getMessage());
    }
}
