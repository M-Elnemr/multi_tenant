package com.platform.chat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.audit.AuditService;
import com.platform.core.auth.LoginThrottle;
import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Facebook Messenger, Instagram and WhatsApp for the AI seller. A shop connects its own page / account / number with an access token; Meta calls the
 * single webhook below for every connected shop, the message is matched to the shop by page id (or phone-number id), answered by {@link ChatService}
 * and sent back through the same channel. Works in Meta's development mode for the app owner's own accounts; the production flow (Facebook Login for
 * Business, Embedded Signup) only changes how the token is obtained.
 */
@Service
public class MetaChannelService {
    private static final Logger log = LoggerFactory.getLogger(MetaChannelService.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<String> PLATFORMS = List.of("FACEBOOK", "INSTAGRAM", "WHATSAPP");

    private final JdbcClient jdbc;
    private final MetaGraph graph;
    private final TokenCrypto crypto;
    private final ChatService chat;
    @org.springframework.beans.factory.annotation.Autowired @org.springframework.context.annotation.Lazy
    private CommentService comments;
    @org.springframework.beans.factory.annotation.Autowired @org.springframework.context.annotation.Lazy
    private SocialBridge social;
    private final LoginThrottle throttle;
    private final AuditService audit;
    private final WhatsAppConfirmService waConfirm;
    private final WaReportService waReport;
    private final com.platform.commerce.GenderService genders;
    private final ProductShare share;
    private final String appSecret;
    private final String verifyToken;
    private final ExecutorService pool;
    private final java.util.concurrent.ScheduledExecutorService holder = Executors.newSingleThreadScheduledExecutor();
    private final InboundBurst burst;
    private final MediaReader media;

    public MetaChannelService(JdbcClient jdbc, MetaGraph graph, TokenCrypto crypto, ChatService chat, LoginThrottle throttle, AuditService audit, WhatsAppConfirmService waConfirm, WaReportService waReport, ProductShare share, com.platform.commerce.GenderService genders, MediaReader media,
                              @Value("${app.meta.app-secret:}") String appSecret, @Value("${app.meta.verify-token:}") String verifyToken, @Value("${app.meta.async:true}") boolean async, @Value("${app.chat.burst-ms:0}") long burstMs) {
        this.jdbc = jdbc;
        this.graph = graph;
        this.crypto = crypto;
        this.chat = chat;
        this.throttle = throttle;
        this.audit = audit;
        this.waConfirm = waConfirm;
        this.waReport = waReport;
        this.share = share;
        this.genders = genders;
        this.media = media;
        this.appSecret = appSecret == null || appSecret.isBlank() ? null : appSecret.trim();
        this.verifyToken = verifyToken == null || verifyToken.isBlank() ? null : verifyToken.trim();
        this.pool = async ? Executors.newFixedThreadPool(4) : null;
        this.burst = pool == null ? new InboundBurst(holder, Runnable::run, 0, 0) : new InboundBurst(holder, pool, burstMs, 15_000);
        ReplyMetrics.pool("meta", pool);   // measurement only: how busy the 4 workers are and how many replies wait for one
        ReplyMetrics.gauge("elmanassa.burst.pending", burst, InboundBurst::pendingBursts, "pool", "meta");
    }

    public boolean configured() { return appSecret != null && verifyToken != null; }

    public String verifyToken() { return verifyToken; }

    // ---- shop side: connect / list / disconnect ---------------------------------------------------------------

    public List<Map<String, Object>> channels(UUID tenantId) {
        return Rows.camel(jdbc.sql("SELECT id, platform, external_id, name, status, created_at FROM chat.channels WHERE tenant_id = :t ORDER BY created_at").param("t", tenantId).query().listOfRows());
    }

    public Map<String, Object> connect(UUID tenantId, UUID actor, String platform, String externalId, String accessToken, String pageId) {
        String p = platform == null ? "" : platform.toUpperCase();
        if (!PLATFORMS.contains(p)) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown platform");
        String ext = externalId == null ? "" : externalId.trim();
        String token = accessToken == null ? "" : accessToken.trim();
        if (!ext.matches("\\d{5,40}")) throw BusinessException.badRequest("VALIDATION_ERROR", "The id must be the number from Meta");
        if (token.length() < 20 || token.length() > 1000) throw BusinessException.badRequest("VALIDATION_ERROR", "The access token looks wrong");
        String name;
        String phone = null;
        try {
            Map<String, Object> info;
            if ("FACEBOOK".equals(p)) {
                // A Page token reads its own page through /me, which needs no extra permission (reading the page node by id asks for pages_read_engagement).
                info = graph.get("me?fields=id,name", token);
                if (info.get("id") != null && !ext.equals(String.valueOf(info.get("id")))) throw BusinessException.badRequest("META_TOKEN_NOT_PAGE", "The token does not belong to this page");
            } else {
                info = graph.get(ext + ("WHATSAPP".equals(p) ? "?fields=verified_name,display_phone_number" : "?fields=id,name,username"), token);
            }
            name = String.valueOf(info.getOrDefault("verified_name", info.getOrDefault("name", info.getOrDefault("username", ext))));
            if ("WHATSAPP".equals(p) && info.get("display_phone_number") != null) { phone = String.valueOf(info.get("display_phone_number")); name += " " + phone; }
            String subscribeTo = "FACEBOOK".equals(p) ? ext : (pageId == null || pageId.isBlank() ? null : pageId.trim());   // Instagram: its linked page; WhatsApp: its business account
            if (subscribeTo != null) {
                try { graph.post(subscribeTo + "/subscribed_apps", token, "WHATSAPP".equals(p) ? Map.of() : Map.of("subscribed_fields", "messages,feed")); } catch (MetaGraph.MetaException e) { log.warn("Could not subscribe {} to webhooks: {}", subscribeTo, e.getMessage()); }
            }
        } catch (MetaGraph.MetaException e) {
            String m = e.getMessage() == null ? "" : e.getMessage();
            if (e.code() == 190) throw BusinessException.badRequest("META_TOKEN_EXPIRED", "The token is invalid or expired");
            if (m.contains("pages_read_engagement") || m.contains("Page Public") || m.contains("permission")) throw BusinessException.badRequest("META_MISSING_PERMISSION", "Meta needs a Page access token with the messaging permission: " + m);
            throw BusinessException.badRequest("META_REJECTED", "Meta did not accept these details: " + m);
        }
        var owner = jdbc.sql("SELECT tenant_id FROM chat.channels WHERE platform = :p AND external_id = :e").param("p", p).param("e", ext).query(UUID.class).optional();
        if (owner.isPresent() && !owner.get().equals(tenantId)) throw BusinessException.conflict("CHANNEL_TAKEN", "This account is already connected to another shop");
        UUID id = jdbc.sql("""
                INSERT INTO chat.channels (tenant_id, platform, external_id, name, token_enc, phone, waba_id, reply_mode, comment_mode, dm_mode) VALUES (:t, :p, :e, :n, :k, :ph, :w, :off, :off, :off)
                ON CONFLICT (platform, external_id) DO UPDATE SET name = :n, token_enc = :k, phone = coalesce(:ph, chat.channels.phone), waba_id = coalesce(:w, chat.channels.waba_id), status = 'ACTIVE' RETURNING id
                """).param("t", tenantId).param("p", p).param("e", ext).param("n", name).param("k", crypto.encrypt(token)).param("ph", phone)
                .param("w", "WHATSAPP".equals(p) && pageId != null && pageId.trim().matches("\\d{5,40}") ? pageId.trim() : null).param("off", newOff ? "OFF" : null).query(UUID.class).single();
        audit.record(actor, tenantId, "AI_CHANNEL_CONNECTED", "ai_channel", id, "{\"platform\":\"" + p + "\"}");
        return channels(tenantId).stream().filter(c -> id.equals(c.get("id"))).findFirst().orElseThrow();
    }

    /** A newly connected account answers nothing until the owner turns the auto-reply on (false only in the test setup that predates this rule). */
    @org.springframework.beans.factory.annotation.Value("${app.channels.new-off:true}") private boolean newOff;

    public void disconnect(UUID tenantId, UUID actor, UUID id) {
        if (jdbc.sql("DELETE FROM chat.channels WHERE id = :i AND tenant_id = :t").param("i", id).param("t", tenantId).update() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
        audit.record(actor, tenantId, "AI_CHANNEL_DISCONNECTED", "ai_channel", id, null);
    }

    // ---- webhook ---------------------------------------------------------------------------------------------

    /** True when the body was signed with our app secret (constant-time compare). */
    public boolean validSignature(String raw, String header) {
        if (appSecret == null || header == null || !header.startsWith("sha256=")) return false;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(appSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            StringBuilder hex = new StringBuilder();
            for (byte b : mac.doFinal(raw.getBytes(StandardCharsets.UTF_8))) hex.append(String.format("%02x", b));
            return MessageDigest.isEqual(hex.toString().getBytes(StandardCharsets.UTF_8), header.substring(7).toLowerCase().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return false;
        }
    }

    /** Called after the signature check. Answers Meta at once; the AI work runs in the background. */
    public void handle(String raw) {
        Runnable task = () -> {
            try { process(JSON.readTree(raw)); } catch (Exception e) { log.warn("Meta webhook processing failed", e); }
        };
        if (pool != null) pool.submit(task); else task.run();
    }

    private volatile com.platform.outreach.OutreachMetaService outreachMeta;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void outreachMeta(@org.springframework.context.annotation.Lazy com.platform.outreach.OutreachMetaService o) { this.outreachMeta = o; }

    private void process(JsonNode root) {
        String object = root.path("object").asText();
        for (JsonNode entry : root.path("entry")) {
            if ("whatsapp_business_account".equals(object)) {
                for (JsonNode change : entry.path("changes")) {
                    JsonNode v = change.path("value");
                    String pnid = v.path("metadata").path("phone_number_id").asText("");
                    if (waReport.isPlatformNumber(pnid)) {   // our own report number, not a shop's channel
                        for (JsonNode m : v.path("messages")) {
                            String mid = m.path("id").asText("");
                            if (!mid.isEmpty() && jdbc.sql("INSERT INTO chat.meta_events (mid) VALUES (:m) ON CONFLICT DO NOTHING").param("m", mid).update() > 0) {
                                try { waReport.inbound(m.path("from").asText(""), whatsappText(m)); } catch (RuntimeException e) { log.warn("Report number message failed: {}", e.getMessage()); }
                            }
                        }
                        continue;
                    }
                    for (JsonNode m : v.path("messages")) {
                        if ("reaction".equals(m.path("type").asText())) continue;   // a reaction (❤️ on a message) is not a message to answer
                        // a button works once: tapped again (WhatsApp keeps the buttons under the message), it is ignored
                        String tappedOn = "interactive".equals(m.path("type").asText()) && "button_reply".equals(m.path("interactive").path("type").asText()) ? m.path("context").path("id").asText("") : "";
                        if (!tappedOn.isEmpty() && jdbc.sql("INSERT INTO chat.meta_events (mid) VALUES (:m) ON CONFLICT DO NOTHING").param("m", "btn:" + tappedOn).update() == 0) continue;
                        String from = m.path("from").asText(""), name = null;
                        for (JsonNode c : v.path("contacts")) if (from.equals(c.path("wa_id").asText())) name = c.path("profile").path("name").asText(null);   // the customer's WhatsApp profile name
                        inbound("WHATSAPP", pnid, from, m.path("id").asText(""), whatsappText(m), name, whatsappMedia(m), false, whatsappReply(m));
                    }
                }
            } else if ("page".equals(object) || "instagram".equals(object)) {
                String platform = "page".equals(object) ? "FACEBOOK" : "INSTAGRAM";
                String accountId = entry.path("id").asText("");
                if (outreachMeta != null && outreachMeta.owns(platform, accountId)) { try { outreachMeta.onEntry(platform, accountId, entry); } catch (RuntimeException e) { log.warn("Outreach page event failed: {}", e.toString()); } continue; }   // the platform's own page, not a shop's
                for (JsonNode change : entry.path("changes")) {   // comments on the shop's posts and ads
                    try { comments.onChange(platform, accountId, change); } catch (RuntimeException e) { log.warn("Comment webhook failed: {}", e.getMessage()); }
                }
                for (JsonNode ev : entry.path("messaging")) {
                    JsonNode msg = ev.path("message");
                    String sender = ev.path("sender").path("id").asText("");
                    if (msg.isMissingNode() || msg.path("is_echo").asBoolean(false) || sender.equals(accountId)) continue;
                    boolean ad = hasReferral(msg) || hasReferral(ev) || hasReferral(ev.path("postback"));   // Click-to-Messenger / Instagram ad: Meta lets the shop write for 7 days
                    inbound(platform, accountId, sender, msg.path("mid").asText(""), msg.hasNonNull("text") ? msg.path("text").asText("") : null, null, messengerMedia(msg), ad, messengerReply(msg));
                }
            }
        }
    }

    /**
     * The message a WhatsApp Cloud customer swiped to reply to: {@code context.id} is that message's id (WhatsApp sends no text with it, so the text is found among the messages we stored).
     * A tap on a reply button also carries {@code context.id} (the message the buttons were under) but its text is the button's own value, so it is not a reply to quote.
     */
    static ReplyRef whatsappReply(JsonNode m) {
        if ("interactive".equals(m.path("type").asText())) return null;
        String id = m.path("context").path("id").asText("");
        return id.isBlank() ? null : ReplyRef.ofMid(id, null);
    }

    /**
     * Messenger and Instagram: {@code reply_to.mid} is the id of the quoted message (no text with it). An Instagram reply to a story carries {@code reply_to.story} instead: the story's own
     * content is not sent, so only the fact that it answers one of the shop's stories is kept (nothing is invented about what the story showed).
     */
    static ReplyRef messengerReply(JsonNode msg) {
        JsonNode r = msg.path("reply_to");
        if (!r.isObject()) return null;
        String mid = r.path("mid").asText("");
        if (!mid.isBlank()) return ReplyRef.ofMid(mid, null);
        if (r.path("story").isObject()) return ReplyRef.ofMid(null, new ReplyRef.Quote("shop", "story", null, false, null, "instagram"));
        return null;
    }

    /** True when the event carries an ad referral (ad_id, source ADS). */
    static boolean hasReferral(JsonNode n) { return n != null && n.path("referral").isObject() && !n.path("referral").isEmpty(); }

    /** A customer who came from a Click-to-Messenger / Instagram ad: the shop may write to them for 7 days (instead of 23 hours). */
    private void openAdWindow(UUID tenantId, String platform, String sender) {
        try {
            jdbc.sql("""
                    INSERT INTO chat.conversations (tenant_id, channel, external_id, window_until) VALUES (:t, :c, :e, now() + interval '7 days')
                    ON CONFLICT (tenant_id, channel, external_id) DO UPDATE SET window_until = now() + interval '7 days'
                    """).param("t", tenantId).param("c", platform).param("e", sender).update();
        } catch (RuntimeException e) { log.debug("Ad window not saved: {}", e.getMessage()); }
    }

    private static final java.util.Set<String> STOP_WORDS = java.util.Set.of("ايقاف", "stop", "unsubscribe", "الغاء الاشتراك", "الغاء");
    static final String STOP_REPLY = "تمام، مش هتوصلك عروض منّا تاني 🙏 / Done, you will not receive offers from us anymore.";

    /** True when the whole message is a stop word (case, hamza and punctuation ignored). */
    public static boolean isStopWord(String text) {
        if (text == null) return false;
        String t = text.trim().toLowerCase(java.util.Locale.ROOT).replace('إ', 'ا').replace('أ', 'ا').replaceAll("^[\\p{P}\\s]+|[\\p{P}\\s]+$", "").replaceAll("\\s+", " ");
        return STOP_WORDS.contains(t);
    }

    /** The customer asked to stop offers: the chat (and the customer record, when the phone is known) is marked, so no broadcast reaches them. */
    private void optOut(UUID tenantId, String platform, String sender) {
        UUID conv = jdbc.sql("""
                INSERT INTO chat.conversations (tenant_id, channel, external_id, broadcast_opt_out_at) VALUES (:t, :c, :e, now())
                ON CONFLICT (tenant_id, channel, external_id) DO UPDATE SET broadcast_opt_out_at = now() RETURNING id
                """).param("t", tenantId).param("c", platform).param("e", sender).query(UUID.class).single();
        jdbc.sql("""
                UPDATE commerce.customers cu SET broadcast_opt_out_at = now() FROM chat.conversations c
                WHERE c.id = :c AND cu.tenant_id = :t AND length(regexp_replace(coalesce(c.contact_phone, ''), '\\D', '', 'g')) >= 9
                  AND right(regexp_replace(coalesce(cu.phone, ''), '\\D', '', 'g'), 9) = right(regexp_replace(c.contact_phone, '\\D', '', 'g'), 9)
                """).param("c", conv).param("t", tenantId).update();
    }

    /** A photo or voice note the customer sent, not fetched yet: on WhatsApp by its media id (the link is asked of Meta with the shop's token), on Messenger and Instagram by its link. */
    record MediaRef(MediaReader.Kind kind, String waMediaId, String url, String mime, String caption) {}

    static MediaRef whatsappMedia(JsonNode m) {
        return switch (m.path("type").asText()) {
            case "image" -> new MediaRef(MediaReader.Kind.IMAGE, m.path("image").path("id").asText(""), null, m.path("image").path("mime_type").asText(null), m.path("image").path("caption").asText(null));
            case "audio" -> new MediaRef(MediaReader.Kind.AUDIO, m.path("audio").path("id").asText(""), null, m.path("audio").path("mime_type").asText(null), null);
            default -> null;
        };
    }

    static MediaRef messengerMedia(JsonNode msg) {
        for (JsonNode a : msg.path("attachments")) {
            String url = a.path("payload").path("url").asText("");
            if (url.isEmpty()) continue;
            if ("image".equals(a.path("type").asText())) return new MediaRef(MediaReader.Kind.IMAGE, null, url, null, null);
            if ("audio".equals(a.path("type").asText())) return new MediaRef(MediaReader.Kind.AUDIO, null, url, null, null);
        }
        return null;
    }

    /** The text of a WhatsApp message: typed text, or the payload of a tapped template button / interactive reply (that is how "Confirm" arrives). */
    private static String whatsappText(JsonNode m) {
        return switch (m.path("type").asText()) {
            case "text" -> m.path("text").path("body").asText("");
            case "button" -> m.path("button").path("payload").asText(m.path("button").path("text").asText(""));
            case "interactive" -> "list_reply".equals(m.path("interactive").path("type").asText())
                    ? m.path("interactive").path("list_reply").path("id").asText(m.path("interactive").path("list_reply").path("title").asText(""))   // a row tapped in a list
                    : m.path("interactive").path("button_reply").path("id").asText(m.path("interactive").path("button_reply").path("title").asText(""));
            default -> null;
        };
    }

    /** The shop's active WhatsApp channel with its decrypted token, or null. */
    public WaChannel whatsappChannel(UUID tenantId) {
        var r = jdbc.sql("SELECT external_id, token_enc, waba_id, phone FROM chat.channels WHERE tenant_id = :t AND platform = 'WHATSAPP' AND status = 'ACTIVE' ORDER BY created_at LIMIT 1").param("t", tenantId).query().listOfRows().stream().findFirst().orElse(null);
        return r == null ? null : new WaChannel((String) r.get("external_id"), crypto.decrypt((String) r.get("token_enc")), (String) r.get("waba_id"), (String) r.get("phone"));
    }

    /** Saves the WhatsApp Business Account id after checking with Meta that it owns the connected phone number. */
    public Map<String, Object> setWaba(UUID tenantId, UUID actor, String wabaId) {
        String id = wabaId == null ? "" : wabaId.trim();
        if (!id.matches("\\d{5,40}")) throw BusinessException.badRequest("VALIDATION_ERROR", "The id is a number of 15 digits or so");
        WaChannel ch = whatsappChannel(tenantId);
        if (ch == null) throw BusinessException.badRequest("NO_CHANNEL", "Connect WhatsApp first");
        try {
            Map<String, Object> phones = graph.get(id + "/phone_numbers?fields=id&limit=50", ch.token());
            boolean owns = phones.get("data") instanceof List<?> l && l.stream().anyMatch(x -> x instanceof Map<?, ?> m && ch.phoneId().equals(String.valueOf(m.get("id"))));
            if (!owns) throw BusinessException.badRequest("WABA_MISMATCH", "This account does not own the connected WhatsApp number");
        } catch (MetaGraph.MetaException e) {
            throw BusinessException.badRequest("META_REJECTED", "Meta did not accept these details: " + e.getMessage());
        }
        jdbc.sql("UPDATE chat.channels SET waba_id = :w WHERE tenant_id = :t AND platform = 'WHATSAPP' AND external_id = :e").param("w", id).param("t", tenantId).param("e", ch.phoneId()).update();
        audit.record(actor, tenantId, "AI_CHANNEL_WABA_SET", "ai_channel", null, null);
        return Map.of("wabaId", id);
    }

    /** Looks the account up from the connected number, so the owner does not have to find it in Meta's screens. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> detectWaba(UUID tenantId, UUID actor) {
        WaChannel ch = whatsappChannel(tenantId);
        if (ch == null) throw BusinessException.badRequest("NO_CHANNEL", "Connect WhatsApp first");
        try {
            Map<String, Object> biz = graph.get("me/businesses?fields=owned_whatsapp_business_accounts{id,phone_numbers{id}}&limit=25", ch.token());
            for (Object b : (List<Object>) biz.getOrDefault("data", List.of())) {
                if (!(((Map<String, Object>) b).get("owned_whatsapp_business_accounts") instanceof Map<?, ?> wm) || !(wm.get("data") instanceof List<?> wl)) continue;
                for (Object w : wl) {
                    Map<String, Object> waba = (Map<String, Object>) w;
                    if (waba.get("phone_numbers") instanceof Map<?, ?> pm && pm.get("data") instanceof List<?> pl && pl.stream().anyMatch(x -> x instanceof Map<?, ?> m && ch.phoneId().equals(String.valueOf(m.get("id")))))
                        return setWaba(tenantId, actor, String.valueOf(waba.get("id")));
                }
            }
        } catch (MetaGraph.MetaException e) {
            log.debug("WABA lookup failed: {}", e.getMessage());
        }
        throw BusinessException.notFound("WABA_NOT_FOUND", "We could not find the account automatically");
    }

    public record WaChannel(String phoneId, String token, String wabaId, String phone) {}

    private boolean running(UUID tenantId) { return jdbc.sql("SELECT " + com.platform.shared.TenantState.running("CAST(:t AS uuid)")).param("t", tenantId).query(Boolean.class).single(); }

    private void inbound(String platform, String accountId, String sender, String mid, String text, String name, MediaRef ref, boolean ad, ReplyRef reply) {
        if (accountId.isEmpty() || sender.isEmpty() || mid.isEmpty()) return;
        var ch = jdbc.sql("SELECT tenant_id, token_enc, status, reply_mode FROM chat.channels WHERE platform = :p AND external_id = :e").param("p", platform).param("e", accountId).query().listOfRows().stream().findFirst();
        if (ch.isEmpty() || !"ACTIVE".equals(ch.get().get("status"))) return;
        if (jdbc.sql("INSERT INTO chat.meta_events (mid) VALUES (:m) ON CONFLICT DO NOTHING").param("m", mid).update() == 0) return;   // already handled
        var row = ch.get();
        if (ad && !"WHATSAPP".equals(platform)) openAdWindow((UUID) row.get("tenant_id"), platform, sender);
        String key = platform + "|" + accountId + "|" + sender;
        // a photo or voice note is read into text (a few seconds); what the customer sends meanwhile waits for it, so «بكام ده؟» is answered with the photo, in order
        if ((text == null || text.isBlank()) && ref != null && media.enabled() && chat.enabled((UUID) row.get("tenant_id"), platform) && chat.hasPoints((UUID) row.get("tenant_id")) && mediaAllowed("media|" + key)) {
            if (burst.enabled()) {
                var release = burst.hold(key, new ChatService.InboundMeta(mid, reply), (joined, metas) -> respond(platform, accountId, sender, joined, row, name, ChatService.input(metas)));
                String read = null;
                try { read = readMedia(platform, row, ref); } finally { release.accept(read); }
                return;
            }
            text = readMedia(platform, row, ref);
        }
        // a customer's quick lines are joined and answered once (see InboundBurst); empty messages go straight on
        if (burst.enabled() && text != null && !text.isBlank()) { burst.add(key, text, new ChatService.InboundMeta(mid, reply), (joined, metas) -> respond(platform, accountId, sender, joined, row, name, ChatService.input(metas))); return; }
        respond(platform, accountId, sender, text, row, name, ChatService.input(List.of(new ChatService.InboundMeta(mid, reply))));
    }

    /** At most 20 photos and voice notes read per customer in 10 minutes (each read costs a model call); past that they get the "please type" answer. */
    private boolean mediaAllowed(String key) {
        try { throttle.check(key, 20, Duration.ofMinutes(10)); return true; } catch (BusinessException e) { return false; }
    }

    /** The photo or voice note as text for the chat, or null when it could not be fetched or read. */
    private String readMedia(String platform, Map<String, Object> row, MediaRef ref) {
        try {
            String token = crypto.decrypt((String) row.get("token_enc"));
            int max = ref.kind() == MediaReader.Kind.IMAGE ? QwenMediaReader.MAX_IMAGE : QwenMediaReader.MAX_AUDIO;
            java.util.function.Supplier<byte[]> bytes = "WHATSAPP".equals(platform)
                    ? () -> media.download(String.valueOf(graph.get(ref.waMediaId(), token).get("url")), token, max)   // WhatsApp: the id gives a short-lived link that needs the token
                    : () -> media.download(ref.url(), null, max);
            return media.read((UUID) row.get("tenant_id"), platform, new MediaReader.Media(ref.kind(), bytes, ref.mime(), ref.caption()));
        } catch (RuntimeException e) {
            log.warn("Could not read a {} from {}: {}", ref.kind(), platform, e.toString());
            return ref.caption();
        }
    }

    /** Answers one customer message; the reply's trace is completed here once the outbound sends (or the decision to send nothing) are done. */
    private void respond(String platform, String accountId, String sender, String text, Map<String, Object> chRow, String name, ChatService.ReplyInput in) {
        try { respondNow(platform, accountId, sender, text, chRow, name, in); } finally { ReplyTrace.completeDeferred(); }
    }

    private void respondNow(String platform, String accountId, String sender, String text, Map<String, Object> chRow, String name, ChatService.ReplyInput in) {
        UUID tenantId = (UUID) chRow.get("tenant_id");
        if (!running(tenantId)) return;   // a suspended, cancelled or archived shop does not answer customers
        String token = crypto.decrypt((String) chRow.get("token_enc"));
        String mode = (String) chRow.get("reply_mode");   // the owner's choice for this screen; null = follow the tenant-wide settings
        if (lawyerBot != null && lawyerBot.isLawyer(tenantId)) { if ("OFF".equals(mode)) { lawyerBot.record(tenantId, platform, sender, text); return; } lawyerRespond(tenantId, platform, accountId, sender, token, text); return; }
        if ("WHATSAPP".equals(platform)) jdbc.sql("INSERT INTO chat.wa_windows (tenant_id, number, last_inbound_at) VALUES (:t, :n, now()) ON CONFLICT (tenant_id, number) DO UPDATE SET last_inbound_at = now()")
                .param("t", tenantId).param("n", sender.replaceAll("\\D", "")).update();
        boolean aiOn = mode != null ? "AI".equals(mode) && chat.available() : chat.enabled(tenantId, platform);
        String answer;
        List<ProductShare.Card> cards = List.of();
        ChatService.Reply sentReply = null;
        if (text == null || text.isBlank()) {
            if (!aiOn) return;
            answer = "أستطيع قراءة الرسائل النصية فقط، {اكتب|اكتبي} لي ما {تحتاجه|تحتاجيه} 🙏 / I can only read text messages, please type what you need.";
        } else {
            try {
                throttle.check("chat-meta|" + platform + "|" + sender, 40, Duration.ofMinutes(10));
                boolean stop = !"WHATSAPP".equals(platform) && isStopWord(text);
                if (stop) optOut(tenantId, platform, sender);   // no AI call and no charge: a fixed polite answer
                var special = stop ? java.util.Optional.of(STOP_REPLY) : "WHATSAPP".equals(platform) ? waConfirm.handle(tenantId, sender, text) : java.util.Optional.<String>empty();
                if (special.isPresent()) {
                    answer = special.get();
                } else if (!aiOn) {
                    return;   // order confirmations above keep working when the assistant is off; free chat does not
                } else {
                    String lastMid = in.mids().isEmpty() ? null : in.mids().get(in.mids().size() - 1);
                    try (var typing = Typing.start(typingSignal(platform, accountId, sender, token, lastMid), "WHATSAPP".equals(platform) ? 20_000 : 15_000)) {
                        var reply = chat.reply(tenantId, platform, sender, null, text.length() > 1000 ? text.substring(0, 1000) : text, name, in);
                        if (reply.text() == null || reply.text().isBlank()) return;   // the shop team took this chat over: nothing goes out automatically
                        sentReply = reply;
                        answer = reply.text();
                        cards = share.pick(tenantId, answer, reply.products());
                        if (reply.order() != null && reply.order().get("accountNotice") instanceof String n && !n.isBlank()) answer += "\n\n" + n;
                        if (reply.order() != null && !Boolean.TRUE.equals(reply.order().get("test"))) answer += orderLinks(tenantId, reply.order());
                    }
                }
            } catch (BusinessException e) {
                log.debug("Meta message ignored: {}", e.getMessage());
                return;
            }
        }
        try {
            String gendered = "WHATSAPP".equals(platform) ? genders.forPhone(tenantId, sender).apply(answer) : com.platform.shared.Gender.MALE.apply(answer);
            List<String> messages = ChatService.messages(gendered);   // the assistant may answer two separate topics in two messages
            List<ReplyButtons.Button> buttons = answer != null && !answer.isBlank() ? ReplyButtons.pick(messages.isEmpty() ? "" : messages.get(messages.size() - 1)) : List.of();
            for (int mi = 0; mi < messages.size(); mi++) {
                List<String> parts = chunks(messages.get(mi), "INSTAGRAM".equals(platform) ? 900 : "WHATSAPP".equals(platform) ? 3500 : 1900);
                for (int pi = 0; pi < parts.size(); pi++) {
                    boolean lastPart = mi == messages.size() - 1 && pi == parts.size() - 1;
                    // a customer who used «reply» is in a threaded chat: the first text bubble of the answer quotes the message they just sent (WhatsApp Cloud's contextual reply)
                    String quote = mi == 0 && pi == 0 && !in.refs().isEmpty() && !in.mids().isEmpty() ? in.mids().get(in.mids().size() - 1) : null;
                    String partText = parts.get(pi);
                    String mid = lastPart && !buttons.isEmpty() ? ReplyTrace.outbound(platform, "graph", "buttons", () -> sendWithButtons(platform, accountId, sender, token, partText, buttons))
                            : ReplyTrace.outbound(platform, "graph", "text", () -> sendQuoting(platform, accountId, sender, token, partText, quote));
                    if (sentReply != null && replies != null) replies.recordMid(tenantId, sentReply.conversationId(), sentReply.messageId(), mid, parts.get(pi));   // so the customer's reply to THIS bubble is found
                }
            }
        } catch (MetaGraph.MetaException e) {
            log.warn("Could not send the {} reply: {}", platform, e.getMessage());
        }
        for (var card : cards) { String mid = ReplyTrace.outbound(platform, "graph", "card", () -> sendCard(platform, accountId, sender, token, card)); if (sentReply != null && replies != null) replies.recordMid(tenantId, sentReply.conversationId(), sentReply.messageId(), mid, card.caption()); }
    }

    /** A suggested product: its picture with name, price and link; when the picture cannot be sent, the link alone. */
    private String sendCard(String platform, String accountId, String to, String token, ProductShare.Card card) {
        try {
            if (card.imageUrl() != null) {
                if ("WHATSAPP".equals(platform)) return midOf(graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "to", to, "type", "image", "image", Map.of("link", card.imageUrl(), "caption", card.caption()))));
                graph.post("me/messages", token, Map.of("recipient", Map.of("id", to), "messaging_type", "RESPONSE", "message", Map.of("attachment", Map.of("type", "image", "payload", Map.of("url", card.imageUrl(), "is_reusable", false)))));
            }
            return send(platform, accountId, to, token, card.caption());
        } catch (MetaGraph.MetaException e) {
            try { return send(platform, accountId, to, token, card.caption()); } catch (MetaGraph.MetaException ignored) { log.warn("Could not send a product card: {}", e.getMessage()); return null; }
        }
    }

    /** The platform's id of a message we just sent: WhatsApp {@code messages[0].id}, Messenger / Instagram {@code message_id}; null when the answer has none (nothing is invented). */
    static String midOf(Map<String, Object> response) {
        if (response == null) return null;
        if (response.get("messages") instanceof List<?> l && !l.isEmpty() && l.get(0) instanceof Map<?, ?> m && m.get("id") != null) return String.valueOf(m.get("id"));
        return response.get("message_id") == null ? null : String.valueOf(response.get("message_id"));
    }

    private volatile MessageReplies replies;
    private volatile com.platform.legal.LegalBot lawyerBot;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void lawyerBot(@org.springframework.context.annotation.Lazy com.platform.legal.LegalBot lawyerBot) { this.lawyerBot = lawyerBot; }

    /** A law office's page or Instagram: never the AI seller, only its free menu assistant (when turned on), with tap buttons. Meta replies cost nothing. */
    private void lawyerRespond(UUID tenantId, String platform, String accountId, String sender, String token, String text) {
        try { throttle.check("legal-bot|" + platform + "|" + sender, 40, Duration.ofMinutes(10)); } catch (BusinessException e) { return; }
        var reply = lawyerBot.handle(tenantId, platform, sender, null, text);
        if (reply.isEmpty()) return;
        try {
            List<String> parts = chunks(reply.get().text(), "INSTAGRAM".equals(platform) ? 900 : 1900);
            for (int i = 0; i < parts.size(); i++) {
                boolean last = i == parts.size() - 1;
                String part = parts.get(i);
                var buttons = reply.get().buttons();
                if (last && "WHATSAPP".equals(platform) && buttons.size() > 3) sendList(accountId, sender, token, part, buttons);   // WhatsApp shows up to 3 buttons, a list up to 10
                else if (last && !buttons.isEmpty()) sendWithButtons(platform, accountId, sender, token, part, buttons);
                else send(platform, accountId, sender, token, part);
            }
        } catch (MetaGraph.MetaException e) {
            log.warn("Could not send the {} assistant reply: {}", platform, e.getMessage());
        }
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void replies(MessageReplies replies) { this.replies = replies; }

    /**
     * The reply with tap buttons: WhatsApp's reply buttons (up to 3, a title up to 20 characters, the id is what comes back as the customer's message) or Messenger / Instagram quick replies
     * (up to 13). A reply too long for the interactive body, or a platform that refuses it, goes out as plain text.
     */
    /** WhatsApp Cloud interactive list (up to 10 rows, a title up to 24 characters); the row id comes back as the customer's message. Falls back to text. */
    String sendList(String accountId, String to, String token, String text, List<ReplyButtons.Button> buttons) {
        try {
            if (text.length() > 1000) return send("WHATSAPP", accountId, to, token, text);
            List<Map<String, Object>> rows = new java.util.ArrayList<>();
            for (ReplyButtons.Button b : buttons.stream().limit(10).toList()) rows.add(Map.of("id", clip(b.value(), 200), "title", clip(b.label(), 24)));
            return midOf(graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "to", to, "type", "interactive",
                    "interactive", Map.of("type", "list", "body", Map.of("text", text), "action", Map.of("button", "اختر", "sections", List.of(Map.of("title", "الخدمات", "rows", rows)))))));
        } catch (MetaGraph.MetaException e) {
            log.debug("List refused ({}), sending the reply as text", e.getMessage());
            return send("WHATSAPP", accountId, to, token, text);
        }
    }

    String sendWithButtons(String platform, String accountId, String to, String token, String text, List<ReplyButtons.Button> buttons) {
        try {
            if ("WHATSAPP".equals(platform)) {
                if (text.length() > 1000) return send(platform, accountId, to, token, text);
                List<Map<String, Object>> rows = new java.util.ArrayList<>();
                for (ReplyButtons.Button b : buttons.stream().limit(3).toList()) rows.add(Map.of("type", "reply", "reply", Map.of("id", b.value(), "title", clip(b.label(), 20))));
                return midOf(graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "to", to, "type", "interactive",
                        "interactive", Map.of("type", "button", "body", Map.of("text", text), "action", Map.of("buttons", rows)))));
            } else {
                List<Map<String, Object>> quick = new java.util.ArrayList<>();
                for (ReplyButtons.Button b : buttons.stream().limit(13).toList()) quick.add(Map.of("content_type", "text", "title", clip(b.label(), 20), "payload", b.value()));
                return midOf(graph.post("me/messages", token, Map.of("recipient", Map.of("id", to), "messaging_type", "RESPONSE", "message", Map.of("text", text, "quick_replies", quick))));
            }
        } catch (MetaGraph.MetaException e) {
            log.debug("Buttons refused ({}), sending the reply as text", e.getMessage());
            return send(platform, accountId, to, token, text);
        }
    }

    private static String clip(String s, int max) { return s.length() <= max ? s : s.substring(0, max); }

    /**
     * A text bubble as a CONTEXTUAL REPLY that quotes {@code quoteMid}: WhatsApp Cloud only, where Meta documents {@code context.message_id} on a send. If WhatsApp refuses it, the same text is
     * sent plainly (a reply is never lost for its quote). Messenger and Instagram: no equivalent parameter could be confirmed in Meta's documentation, so nothing is sent there.
     */
    String sendQuoting(String platform, String accountId, String to, String token, String text, String quoteMid) {
        if (!"WHATSAPP".equals(platform) || quoteMid == null || quoteMid.isBlank()) return send(platform, accountId, to, token, text);
        try {
            return midOf(graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "to", to, "context", Map.of("message_id", quoteMid), "type", "text", "text", Map.of("body", text))));
        } catch (MetaGraph.MetaException e) {
            log.debug("Quoted WhatsApp reply refused ({}), sending it plainly", e.getMessage());
            return send(platform, accountId, to, token, text);
        }
    }

    /**
     * «Typing…» for a reply that takes more than a few seconds ({@link Typing}). WhatsApp Cloud: the typing indicator Meta documents on the customer's message (it also marks that
     * message read, and clears itself after 25 s or with the reply); without the message's id there is nothing to send. Messenger and Instagram: the {@code typing_on} sender action.
     */
    Runnable typingSignal(String platform, String accountId, String to, String token, String customerMid) {
        if ("WHATSAPP".equals(platform)) {
            if (customerMid == null || customerMid.isBlank()) return null;
            return () -> graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "status", "read", "message_id", customerMid, "typing_indicator", Map.of("type", "text")));
        }
        return () -> graph.post("me/messages", token, Map.of("recipient", Map.of("id", to), "sender_action", "typing_on"));
    }

    String send(String platform, String accountId, String to, String token, String text) {
        if ("WHATSAPP".equals(platform)) return midOf(graph.post(accountId + "/messages", token, Map.of("messaging_product", "whatsapp", "to", to, "type", "text", "text", Map.of("body", text))));
        return midOf(graph.post("me/messages", token, Map.of("recipient", Map.of("id", to), "messaging_type", "RESPONSE", "message", Map.of("text", text))));
    }

    /** Links the customer needs outside the website: where to track the order, and where to pay when it is by card. */
    private String orderLinks(UUID tenantId, Map<String, Object> order) {
        String host = jdbc.sql("SELECT host FROM core.tenant_domains WHERE tenant_id = :t ORDER BY is_primary DESC, created_at LIMIT 1").param("t", tenantId).query(String.class).optional().orElse(null);
        if (host == null) return "";
        StringBuilder b = new StringBuilder();
        if (order.get("trackPath") != null) b.append("\n\n🔎 https://").append(host).append(order.get("trackPath"));
        if (order.get("paymentPath") != null) b.append("\n💳 https://").append(host).append(order.get("paymentPath"));
        return b.toString();
    }

    static List<String> chunks(String s, int max) {
        List<String> out = new ArrayList<>();
        String rest = s == null ? "" : s.trim();
        while (rest.length() > max) {
            int cut = rest.lastIndexOf('\n', max);
            if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
            if (cut < max / 2) cut = max;
            out.add(rest.substring(0, cut).trim());
            rest = rest.substring(cut).trim();
        }
        if (!rest.isEmpty()) out.add(rest);
        return out;
    }

    // ---- follow-ups and back-in-stock alerts the assistant promised ----------------------------------------------

    /** Sends due follow-ups and back-in-stock alerts, only while the channel's 24 h window with that customer is open; anything else is skipped, never sent as a paid message. */
    @Scheduled(fixedDelay = 300_000, initialDelay = 120_000)
    public void sendDue() {
        // a chat a person handles (taken over or paused) gets no automatic follow-up from the assistant
        jdbc.sql("UPDATE chat.follow_ups f SET status = 'SKIPPED' FROM chat.conversations c WHERE c.id = f.conversation_id AND f.status = 'PENDING' AND f.due_at <= now() AND (c.takeover OR c.frustration_paused OR coalesce(c.ai_paused_until > now(), FALSE) OR c.status = 'CLOSED')").update();
        for (var f : jdbc.sql("SELECT f.id, f.tenant_id, f.body, c.channel, c.external_id FROM chat.follow_ups f JOIN chat.conversations c ON c.id = f.conversation_id WHERE f.status = 'PENDING' AND f.due_at <= now() AND EXISTS (SELECT 1 FROM core.tenants tn WHERE tn.id = f.tenant_id AND tn.status NOT IN ('SUSPENDED','CANCELLED','ARCHIVED')) LIMIT 100").query().listOfRows()) {
            boolean ok = deliver((UUID) f.get("tenant_id"), (String) f.get("channel"), (String) f.get("external_id"), (String) f.get("body"));
            jdbc.sql("UPDATE chat.follow_ups SET status = :s WHERE id = :i").param("s", ok ? "SENT" : "SKIPPED").param("i", f.get("id")).update();
        }
        for (var a : jdbc.sql("""
                SELECT a.id, a.tenant_id, c.channel, c.external_id, p.name FROM chat.stock_alerts a JOIN chat.conversations c ON c.id = a.conversation_id
                JOIN commerce.product_variants v ON v.id = a.variant_id JOIN commerce.products p ON p.id = v.product_id
                WHERE a.status = 'WAITING' AND EXISTS (SELECT 1 FROM core.tenants tn WHERE tn.id = a.tenant_id AND tn.status NOT IN ('SUSPENDED','CANCELLED','ARCHIVED')) AND EXISTS (SELECT 1 FROM commerce.inventory_items i WHERE i.variant_id = a.variant_id AND i.quantity_on_hand - i.quantity_reserved > 0) LIMIT 100
                """).query().listOfRows()) {
            String name = String.valueOf(a.get("name"));
            boolean ok = deliver((UUID) a.get("tenant_id"), (String) a.get("channel"), (String) a.get("external_id"), "رجع متوفر: " + name + " 🎉 تحب أجهزلك أوردر؟ / Back in stock: " + name + ". Shall I set up an order?");
            jdbc.sql("UPDATE chat.stock_alerts SET status = :s WHERE id = :i").param("s", ok ? "SENT" : "SKIPPED").param("i", a.get("id")).update();
        }
    }

    boolean deliver(UUID tenantId, String platform, String to, String text) { return deliver(tenantId, platform, to, text, null); }

    /** Same, with a picture (the text goes as its caption; when the picture cannot be sent, the text alone). */
    boolean deliver(UUID tenantId, String platform, String to, String text, String imageUrl) { return deliver(tenantId, platform, to, text, imageUrl, null); }

    /** Same, and {@code midSink} receives the platform's id of the message that went out (only when the platform returned one: never made up), so a customer's native reply to it is understood. */
    boolean deliver(UUID tenantId, String platform, String to, String text, String imageUrl, java.util.function.Consumer<String> midSink) {
        if (social != null && social.handles(platform)) return social.deliver(tenantId, platform, to, text, imageUrl, midSink);   // Telegram, TikTok, X, Snapchat
        try {
            var ch = jdbc.sql("SELECT external_id, token_enc FROM chat.channels WHERE tenant_id = :t AND platform = :p AND status = 'ACTIVE' ORDER BY created_at LIMIT 1").param("t", tenantId).param("p", platform).query().listOfRows().stream().findFirst();
            if (ch.isEmpty()) return false;
            boolean open = "WHATSAPP".equals(platform)
                    ? jdbc.sql("SELECT EXISTS (SELECT 1 FROM chat.wa_windows WHERE tenant_id = :t AND number = :n AND last_inbound_at > now() - interval '23 hours')").param("t", tenantId).param("n", to.replaceAll("\\D", "")).query(Boolean.class).single()
                    : jdbc.sql("SELECT EXISTS (SELECT 1 FROM chat.conversations c JOIN chat.messages m ON m.conversation_id = c.id AND m.role = 'user' WHERE c.tenant_id = :t AND c.channel = :p AND c.external_id = :e AND m.created_at > now() - interval '23 hours') OR EXISTS (SELECT 1 FROM chat.conversations c WHERE c.tenant_id = :t AND c.channel = :p AND c.external_id = :e AND c.window_until > now())").param("t", tenantId).param("p", platform).param("e", to).query(Boolean.class).single();
            if (!open) return false;
            String account = (String) ch.get().get("external_id"), token = crypto.decrypt((String) ch.get().get("token_enc"));
            String mid = imageUrl != null && !imageUrl.isBlank() ? sendCard(platform, account, to, token, new ProductShare.Card(imageUrl, text == null ? "" : text, null)) : send(platform, account, to, token, text);
            if (midSink != null && mid != null && !mid.isBlank()) midSink.accept(mid);
            return true;
        } catch (RuntimeException e) {
            log.warn("Could not send the promised {} message: {}", platform, e.getMessage());
            return false;
        }
    }

    @Scheduled(cron = "0 15 3 * * *")
    public void purgeEvents() { jdbc.sql("DELETE FROM chat.meta_events WHERE created_at < now() - interval '3 days'").update(); }
}
