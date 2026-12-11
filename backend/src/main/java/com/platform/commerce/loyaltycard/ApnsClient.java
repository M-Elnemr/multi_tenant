package com.platform.commerce.loyaltycard;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Tells an iPhone that a pass changed: an empty push to Apple (HTTP/2, authenticated with the shop's own pass certificate, topic = its Pass Type ID). The phone
 * then asks our web service which passes changed and downloads them; a field with a changeMessage shows on the lock screen. Apple charges nothing for this.
 */
@Component
public class ApnsClient {
    private static final Logger log = LoggerFactory.getLogger(ApnsClient.class);

    public enum Result { SENT, GONE, FAILED }

    private final Map<String, HttpClient> clients = new ConcurrentHashMap<>();   // one TLS client per shop certificate

    private HttpClient http(WalletConfig.Apple apple) {
        return clients.computeIfAbsent(apple.passTypeId() + "|" + apple.cert().getSerialNumber(), k -> {
            try {
                var kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
                kmf.init(apple.keyStore(), apple.password());
                var ssl = SSLContext.getInstance("TLS");
                ssl.init(kmf.getKeyManagers(), null, null);
                return HttpClient.newBuilder().version(HttpClient.Version.HTTP_2).sslContext(ssl).connectTimeout(Duration.ofSeconds(10)).build();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    public Result push(WalletConfig.Apple apple, String pushToken) {
        if (apple == null) return Result.FAILED;
        try {
            var req = HttpRequest.newBuilder(URI.create(apple.apnsUrl() + "/3/device/" + pushToken)).timeout(Duration.ofSeconds(15))
                    .header("apns-topic", apple.passTypeId()).header("apns-push-type", "background")
                    .POST(HttpRequest.BodyPublishers.ofString("{}")).build();
            var res = http(apple).send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 200) return Result.SENT;
            if (res.statusCode() == 410 || res.body().contains("BadDeviceToken") || res.body().contains("Unregistered")) return Result.GONE;   // the card was removed: forget the device
            log.warn("Apple Wallet push refused ({}): {}", res.statusCode(), res.body());
            return Result.FAILED;
        } catch (Exception e) {
            log.warn("Apple Wallet push failed: {}", e.toString());
            return Result.FAILED;
        }
    }
}
