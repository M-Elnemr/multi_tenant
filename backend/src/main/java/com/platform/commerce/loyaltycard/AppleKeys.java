package com.platform.commerce.loyaltycard;

import com.platform.audit.AuditService;
import com.platform.chat.TokenCrypto;
import com.platform.shared.BusinessException;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.sql.Timestamp;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.bouncycastle.asn1.x500.style.BCStyle;
import org.bouncycastle.cert.jcajce.JcaX509CertificateHolder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Apple Wallet with the shop's own Apple developer account: the shop uploads its Pass Type ID certificate (.p12 exported from Keychain, with its password)
 * and, if the platform has none, Apple's public WWDR certificate. The pass type and team come from the certificate itself. Stored encrypted; cached in memory.
 */
@Service
public class AppleKeys {
    private static final Logger log = LoggerFactory.getLogger(AppleKeys.class);
    private static final Optional<WalletConfig.Apple> NONE = Optional.empty();

    private final JdbcClient jdbc;
    private final TokenCrypto crypto;
    private final AuditService audit;
    private final X509Certificate platformWwdr;
    private final String apnsUrl;
    private final Map<UUID, Optional<WalletConfig.Apple>> cache = new ConcurrentHashMap<>();

    public AppleKeys(JdbcClient jdbc, TokenCrypto crypto, AuditService audit, @Value("${app.wallet.apple.wwdr-file:}") String wwdrFile,
                     @Value("${app.wallet.apple.apns-url:https://api.push.apple.com}") String apnsUrl) {
        this.jdbc = jdbc;
        this.crypto = crypto;
        this.audit = audit;
        this.apnsUrl = apnsUrl;
        X509Certificate w = null;
        if (wwdrFile != null && !wwdrFile.isBlank()) {
            try { w = readCert(Files.readAllBytes(Path.of(wwdrFile))); } catch (Exception e) { log.warn("The platform's Apple WWDR certificate could not be read: {}", e.toString()); }
        }
        this.platformWwdr = w;
    }

    public boolean platformHasWwdr() { return platformWwdr != null; }

    /** The shop's signing identity, or empty when it has not set Apple Wallet up. */
    public Optional<WalletConfig.Apple> forTenant(UUID t) {
        return cache.computeIfAbsent(t, this::load);
    }

    public boolean ready(UUID t) { return forTenant(t).isPresent(); }

    private Optional<WalletConfig.Apple> load(UUID t) {
        var row = jdbc.sql("SELECT p12_enc, password_enc, wwdr_pem FROM commerce.wallet_apple_keys WHERE tenant_id = :t").param("t", t).query().listOfRows().stream().findFirst().orElse(null);
        if (row == null) return NONE;
        try {
            byte[] p12 = Base64.getDecoder().decode(crypto.decrypt((String) row.get("p12_enc")));
            String pw = crypto.decrypt((String) row.get("password_enc"));
            X509Certificate wwdr = row.get("wwdr_pem") != null ? readCert(((String) row.get("wwdr_pem")).getBytes(StandardCharsets.US_ASCII)) : platformWwdr;
            if (wwdr == null) return NONE;
            return Optional.of(parse(p12, pw, wwdr).apple());
        } catch (Exception e) {
            log.warn("Apple Wallet keys of shop {} could not be read: {}", t, e.toString());
            return NONE;
        }
    }

    record Parsed(WalletConfig.Apple apple, String passTypeId, String teamId, java.util.Date expires) {}

    Parsed parse(byte[] p12, String password, X509Certificate wwdr) {
        char[] pw = password == null ? new char[0] : password.toCharArray();
        try {
            KeyStore ks = KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(p12), pw);
            String alias = Collections.list(ks.aliases()).stream().filter(a -> { try { return ks.isKeyEntry(a); } catch (Exception e) { return false; } }).findFirst()
                    .orElseThrow(() -> BusinessException.badRequest("APPLE_NO_KEY", "The file has the certificate but not its private key. Export it from Keychain with the key (Personal Information Exchange .p12)"));
            X509Certificate cert = (X509Certificate) ks.getCertificate(alias);
            var subject = new JcaX509CertificateHolder(cert).getSubject();
            String passType = first(subject, BCStyle.UID);
            String team = first(subject, BCStyle.OU);
            if (passType == null || !passType.startsWith("pass.")) throw BusinessException.badRequest("APPLE_NOT_PASS_CERT", "This is not a Pass Type ID certificate (its name must start with pass.)");
            if (team == null || team.isBlank()) throw BusinessException.badRequest("APPLE_NOT_PASS_CERT", "The certificate has no Apple team");
            var apple = new WalletConfig.Apple(passType, team, (PrivateKey) ks.getKey(alias, pw), cert, wwdr, ks, pw, apnsUrl);
            return new Parsed(apple, passType, team, cert.getNotAfter());
        } catch (BusinessException e) {
            throw e;
        } catch (java.io.IOException e) {
            throw BusinessException.badRequest("APPLE_BAD_FILE", "The .p12 file could not be opened: check the password");
        } catch (Exception e) {
            throw BusinessException.badRequest("APPLE_BAD_FILE", "The .p12 file could not be read");
        }
    }

    private static String first(org.bouncycastle.asn1.x500.X500Name name, org.bouncycastle.asn1.ASN1ObjectIdentifier oid) {
        var rdns = name.getRDNs(oid);
        return rdns.length == 0 ? null : rdns[0].getFirst().getValue().toString().trim();
    }

    static X509Certificate readCert(byte[] data) {
        try { return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(data)); }   // DER (.cer) or PEM
        catch (Exception e) { throw BusinessException.badRequest("APPLE_BAD_WWDR", "The Apple WWDR certificate could not be read"); }
    }

    private static String pem(X509Certificate c) {
        try { return "-----BEGIN CERTIFICATE-----\n" + Base64.getMimeEncoder(64, "\n".getBytes()).encodeToString(c.getEncoded()) + "\n-----END CERTIFICATE-----\n"; }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    /** Saves the shop's certificate after checking it opens and is a Pass Type ID certificate. */
    public Map<String, Object> save(UUID t, UUID actor, byte[] p12, String password, byte[] wwdrFile) {
        if (p12 == null || p12.length == 0 || p12.length > 200_000) throw BusinessException.badRequest("APPLE_BAD_FILE", "Choose the .p12 file");
        X509Certificate wwdr = wwdrFile != null && wwdrFile.length > 0 ? readCert(wwdrFile) : null;
        if (wwdr == null && platformWwdr == null) throw BusinessException.badRequest("APPLE_WWDR_REQUIRED", "Also upload Apple's WWDR certificate (G4)");
        var parsed = parse(p12, password, wwdr != null ? wwdr : platformWwdr);
        if (parsed.expires().before(new java.util.Date())) throw BusinessException.badRequest("APPLE_EXPIRED", "This certificate has expired: create a new one in your Apple account");
        jdbc.sql("""
                INSERT INTO commerce.wallet_apple_keys (tenant_id, pass_type_id, team_id, p12_enc, password_enc, wwdr_pem, expires_at, updated_by)
                VALUES (:t, :p, :team, :k, :pw, :w, :e, :u)
                ON CONFLICT (tenant_id) DO UPDATE SET pass_type_id = :p, team_id = :team, p12_enc = :k, password_enc = :pw, wwdr_pem = coalesce(:w, commerce.wallet_apple_keys.wwdr_pem),
                    expires_at = :e, updated_by = :u, updated_at = now()
                """).param("t", t).param("p", parsed.passTypeId()).param("team", parsed.teamId()).param("k", crypto.encrypt(Base64.getEncoder().encodeToString(p12)))
                .param("pw", crypto.encrypt(password == null ? "" : password)).param("w", wwdr == null ? null : pem(wwdr)).param("e", new Timestamp(parsed.expires().getTime())).param("u", actor).update();
        cache.remove(t);
        audit.record(actor, t, "SETTINGS_CHANGED", "wallet_apple_keys", null, "{\"passTypeId\":\"" + parsed.passTypeId() + "\"}");
        return status(t);
    }

    public Map<String, Object> remove(UUID t, UUID actor) {
        jdbc.sql("DELETE FROM commerce.wallet_apple_keys WHERE tenant_id = :t").param("t", t).update();
        cache.remove(t);
        audit.record(actor, t, "SETTINGS_CHANGED", "wallet_apple_keys", null, "{\"removed\":true}");
        return status(t);
    }

    public Map<String, Object> status(UUID t) {
        var row = jdbc.sql("SELECT pass_type_id, team_id, expires_at, updated_at FROM commerce.wallet_apple_keys WHERE tenant_id = :t").param("t", t).query().listOfRows().stream().findFirst().orElse(null);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("connected", row != null && ready(t));
        m.put("passTypeId", row == null ? null : row.get("pass_type_id"));
        m.put("teamId", row == null ? null : row.get("team_id"));
        m.put("expiresAt", row == null ? null : row.get("expires_at"));
        m.put("wwdrNeeded", platformWwdr == null);
        return m;
    }

    /** The shop whose certificate has this pass type (Apple's web-service calls name it). */
    public boolean matches(UUID t, String passTypeId) {
        return forTenant(t).map(a -> a.passTypeId().equals(passTypeId)).orElse(false);
    }

    /** Tests: forget the cached keys. */
    public void evict(UUID t) { cache.remove(t); }
}
