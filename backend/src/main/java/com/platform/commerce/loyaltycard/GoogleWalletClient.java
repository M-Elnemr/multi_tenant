package com.platform.commerce.loyaltycard;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Google Wallet loyalty and gift cards (developers.google.com/wallet/retail/loyalty-cards, /gift-cards): the "Save to Google Wallet" link is a JWT signed by our service account that
 * carries the shop's class and the member's object, so nothing has to exist at Google before the customer taps it. Afterwards we update the object (balance,
 * message) and send notifications with addMessage (Google allows 3 a card a day).
 */
@Component
public class GoogleWalletClient {
    private static final Logger log = LoggerFactory.getLogger(GoogleWalletClient.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";

    private final WalletConfig config;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private volatile String token;
    private volatile Instant tokenUntil = Instant.EPOCH;

    public GoogleWalletClient(WalletConfig config) { this.config = config; }

    /** The link behind the "Save to Google Wallet" button; kind is "loyalty" or "giftCard". */
    public String saveUrl(String kind, Map<String, Object> cls, Map<String, Object> obj, List<String> origins) {
        var g = config.google();
        String jwt = Jwts.builder().issuer(g.clientEmail()).audience().single("google").claim("typ", "savetowallet").claim("origins", origins)
                .claim("payload", Map.of(kind + "Classes", List.of(cls), kind + "Objects", List.of(obj)))
                .issuedAt(new Date()).signWith(g.key(), Jwts.SIG.RS256).compact();
        return "https://pay.google.com/gp/v/save/" + jwt;
    }

    public String saveUrl(Map<String, Object> loyaltyClass, Map<String, Object> loyaltyObject, List<String> origins) { return saveUrl("loyalty", loyaltyClass, loyaltyObject, origins); }

    /** Creates or replaces the shop's card design. */
    public void upsertClass(String kind, String id, Map<String, Object> cls) {
        int s = call("PUT", "/" + kind + "Class/" + id, cls);
        if (s == 404) call("POST", "/" + kind + "Class", cls);
    }

    /** Updates a card; 404 means the customer never saved it to Google Wallet (nothing to do). */
    public int patchObject(String kind, String id, Map<String, Object> patch) { return call("PATCH", "/" + kind + "Object/" + id, patch); }

    /** A message on the card that also notifies the phone. */
    public boolean notify(String kind, String objectId, String messageId, String header, String body) {
        var msg = Map.of("message", Map.of("id", messageId, "header", header, "body", body, "messageType", "TEXT_AND_NOTIFY"));
        return call("POST", "/" + kind + "Object/" + objectId + "/addMessage", msg) == 200;
    }

    private int call(String method, String path, Object body) {
        try {
            var req = HttpRequest.newBuilder(URI.create(config.google().apiUrl() + path)).timeout(Duration.ofSeconds(20))
                    .header("Authorization", "Bearer " + accessToken()).header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))).build();
            var res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 300 && res.statusCode() != 404) log.warn("Google Wallet {} {} -> {}: {}", method, path, res.statusCode(), res.body().length() > 300 ? res.body().substring(0, 300) : res.body());
            return res.statusCode();
        } catch (Exception e) {
            log.warn("Google Wallet {} {} failed: {}", method, path, e.toString());
            return 0;
        }
    }

    private String accessToken() throws Exception {
        if (token != null && Instant.now().isBefore(tokenUntil)) return token;
        var g = config.google();
        Instant now = Instant.now();
        String assertion = Jwts.builder().issuer(g.clientEmail()).audience().single(TOKEN_URL).claim("scope", SCOPE)
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(3600))).signWith(g.key(), Jwts.SIG.RS256).compact();
        String form = "grant_type=" + URLEncoder.encode("urn:ietf:params:oauth:grant-type:jwt-bearer", StandardCharsets.UTF_8) + "&assertion=" + assertion;
        var res = http.send(HttpRequest.newBuilder(URI.create(TOKEN_URL)).timeout(Duration.ofSeconds(15)).header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) throw new IllegalStateException("Google token refused: " + res.statusCode());
        var json = JSON.readTree(res.body());
        token = json.get("access_token").asText();
        tokenUntil = now.plusSeconds(Math.max(60, json.path("expires_in").asLong(3600) - 120));
        return token;
    }
}
