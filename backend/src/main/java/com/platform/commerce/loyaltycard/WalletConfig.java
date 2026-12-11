package com.platform.commerce.loyaltycard;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Google Wallet is the platform's (free): one issuer account and service account for every shop. Apple Wallet is each shop's own Apple developer account
 * (see {@link AppleKeys}); {@link Apple} is that signing identity. Each wallet's "add" button appears only once its keys exist; the web card always works.
 */
@Component
public class WalletConfig {
    private static final Logger log = LoggerFactory.getLogger(WalletConfig.class);

    /** A shop's Apple pass signing identity: its Pass Type ID certificate with the key, and Apple's WWDR intermediate. */
    public record Apple(String passTypeId, String teamId, PrivateKey key, X509Certificate cert, X509Certificate wwdr, KeyStore keyStore, char[] password, String apnsUrl) {}

    /** Google's issuer and the service account that signs save links and calls the API. */
    public record Google(String issuerId, String clientEmail, PrivateKey key, String apiUrl) {}

    private final Google google;
    private final long pushPriceMinor;

    @org.springframework.beans.factory.annotation.Autowired
    public WalletConfig(@Value("${app.wallet.google.issuer-id:}") String issuerId, @Value("${app.wallet.google.service-account-file:}") String saFile,
                        @Value("${app.wallet.google.api-url:https://walletobjects.googleapis.com/walletobjects/v1}") String googleApi,
                        @Value("${app.wallet.push-price-minor:10}") long pushPriceMinor) {
        this.google = loadGoogle(issuerId, saFile, googleApi);
        this.pushPriceMinor = pushPriceMinor;
    }

    /** For tests: the Google wallet set directly. */
    public WalletConfig(Google google, long pushPriceMinor) {
        this.google = google;
        this.pushPriceMinor = pushPriceMinor;
    }

    public Google google() { return google; }
    public boolean googleReady() { return google != null; }
    /** What the shop pays per card notified (the wallets themselves cost the platform nothing). */
    public long pushPriceMinor() { return pushPriceMinor; }

    static Google loadGoogle(String issuerId, String saFile, String apiUrl) {
        if (blank(issuerId) || blank(saFile)) return null;
        try {
            var json = new com.fasterxml.jackson.databind.ObjectMapper().readTree(Files.readString(Path.of(saFile)));
            return new Google(issuerId.trim(), json.get("client_email").asText(), Pem.privateKey(json.get("private_key").asText()), apiUrl);
        } catch (Exception e) {
            log.error("Google Wallet stays off: the service account key could not be read ({})", e.toString());
            return null;
        }
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }
}
