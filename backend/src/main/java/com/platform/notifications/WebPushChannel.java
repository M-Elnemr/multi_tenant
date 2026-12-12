package com.platform.notifications;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.security.Security;
import java.util.Map;
import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Notifications to a browser (Web Push with VAPID keys): the dashboard tab can be closed. Needs APP_WEBPUSH_PUBLIC_KEY / APP_WEBPUSH_PRIVATE_KEY;
 * without them the channel only logs and the page never offers the switch. A subscription the browser says is gone is removed.
 */
@Component
public class WebPushChannel implements NotificationChannel {
    private static final Logger log = LoggerFactory.getLogger(WebPushChannel.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient jdbc;
    private final String publicKey, privateKey, subject;
    private volatile PushService service;

    public WebPushChannel(JdbcClient jdbc, @Value("${app.webpush.public-key:}") String publicKey, @Value("${app.webpush.private-key:}") String privateKey,
                          @Value("${app.webpush.subject:mailto:support@elmanassa.shop}") String subject) {
        this.jdbc = jdbc;
        this.publicKey = publicKey == null ? "" : publicKey.trim();
        this.privateKey = privateKey == null ? "" : privateKey.trim();
        this.subject = subject;
    }

    @Override public String code() { return "WEBPUSH"; }

    public boolean configured() { return !publicKey.isEmpty() && !privateKey.isEmpty(); }

    public String publicKey() { return publicKey; }

    private PushService push() throws Exception {
        PushService s = service;
        if (s == null) {
            if (Security.getProvider("BC") == null) Security.addProvider(new org.bouncycastle.jce.provider.BouncyCastleProvider());
            s = new PushService(publicKey, privateKey, subject);
            service = s;
        }
        return s;
    }

    @Override
    public void send(String endpoint, String title, String body) throws Exception { send(endpoint, title, body, null); }

    @Override
    public void send(String endpoint, String title, String body, String payloadJson) throws Exception {
        if (!configured()) { log.info("Web push not configured; would send '{}' to a browser", title); return; }
        Map<String, Object> keys = jdbc.sql("SELECT p256dh, auth FROM notifications.device_tokens WHERE token = :t AND platform = 'WEB'").param("t", endpoint).query().listOfRows().stream().findFirst().orElse(null);
        if (keys == null || keys.get("p256dh") == null || keys.get("auth") == null) return;   // unsubscribed meanwhile
        ObjectNode msg = JSON.createObjectNode().put("title", title == null ? "" : title).put("body", body == null ? "" : body);
        if (payloadJson != null && !payloadJson.isBlank()) { try { JsonNode n = JSON.readTree(payloadJson); msg.set("data", n); } catch (Exception ignored) { /* no payload */ } }
        var res = push().send(new Notification(endpoint, (String) keys.get("p256dh"), (String) keys.get("auth"), JSON.writeValueAsBytes(msg)), Encoding.AES128GCM);   // the modern format: Google's push service refuses the library's older default (403)
        int status = res.getStatusLine().getStatusCode();
        if (status == 404 || status == 410) { jdbc.sql("DELETE FROM notifications.device_tokens WHERE token = :t").param("t", endpoint).update(); return; }
        if (status >= 300) throw new IllegalStateException("Web push answered " + status);
    }

    /** One message to a browser that is not a signed-in user (a loyalty-card member). Returns the push service's HTTP status: 201 sent, 404/410 the browser is gone, 0 not set up or failed. */
    public int sendTo(String endpoint, String p256dh, String auth, String title, String body, String url, String icon) {
        if (!configured()) return 0;
        try {
            ObjectNode msg = JSON.createObjectNode().put("title", title == null ? "" : title).put("body", body == null ? "" : body);
            ObjectNode data = msg.putObject("data").put("type", "LOYALTY");
            if (url != null) data.put("url", url);
            if (icon != null) data.put("icon", icon);
            int st = push().send(new Notification(endpoint, p256dh, auth, JSON.writeValueAsBytes(msg)), Encoding.AES128GCM).getStatusLine().getStatusCode();
            if (st >= 300 && st != 404 && st != 410) log.warn("A browser push to a card member was refused with status {}", st);
            return st;
        } catch (Exception e) {
            log.info("Web push to a card member failed: {}", e.toString());
            return 0;
        }
    }
}
