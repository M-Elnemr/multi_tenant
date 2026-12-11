package com.platform.commerce.loyaltycard;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import java.io.ByteArrayInputStream;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.Date;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipInputStream;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.Test;

/** The .pkpass is a zip whose manifest lists every file's SHA-1 and whose detached signature verifies with the pass certificate; the Google save link is a JWT our key signed. */
class WalletPassSigningTest {
    static KeyPair keys() throws Exception {
        var g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        return g.generateKeyPair();
    }

    static X509Certificate cert(KeyPair kp, String cn) throws Exception {
        var b = new JcaX509v3CertificateBuilder(new X500Name("CN=" + cn), BigInteger.valueOf(System.nanoTime()), new Date(System.currentTimeMillis() - 60_000), new Date(System.currentTimeMillis() + 86_400_000L),
                new X500Name("CN=" + cn), kp.getPublic());
        return new JcaX509CertificateConverter().getCertificate(b.build(new JcaContentSignerBuilder("SHA256withRSA").build(kp.getPrivate())));
    }

    @Test
    void thePassIsZippedWithAManifestAndAValidDetachedSignature() throws Exception {
        KeyPair kp = keys();
        X509Certificate c = cert(kp, "Pass Type ID: pass.test"), wwdr = cert(keys(), "Apple WWDR (test)");
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(null, null);
        var apple = new WalletConfig.Apple("pass.test", "TEAM123", kp.getPrivate(), c, wwdr, ks, new char[0], "https://apns.invalid");
        Map<String, byte[]> files = new LinkedHashMap<>();
        files.put("pass.json", "{\"formatVersion\":1}".getBytes());
        files.put("icon.png", CardImages.square(null, 29, "#123456"));
        files.put("logo.png", CardImages.fit(null, 160, 50, "#123456"));
        byte[] pkpass = ApplePass.build(files, apple);

        Map<String, byte[]> entries = new HashMap<>();
        try (var zip = new ZipInputStream(new ByteArrayInputStream(pkpass))) {
            for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) entries.put(e.getName(), zip.readAllBytes());
        }
        assertThat(entries).containsKeys("pass.json", "icon.png", "logo.png", "manifest.json", "signature");
        @SuppressWarnings("unchecked") Map<String, String> manifest = new ObjectMapper().readValue(entries.get("manifest.json"), Map.class);
        for (var f : files.keySet()) assertThat(manifest.get(f)).isEqualTo(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(entries.get(f))));
        var signed = new CMSSignedData(new CMSProcessableByteArray(entries.get("manifest.json")), entries.get("signature"));
        var signer = signed.getSignerInfos().getSigners().iterator().next();
        assertThat(signer.verify(new JcaSimpleSignerInfoVerifierBuilder().build(c))).isTrue();
        assertThat(signed.getCertificates().getMatches(null)).hasSize(2);   // the pass certificate and the WWDR intermediate
    }

    @Test
    void theGoogleSaveLinkCarriesTheClassAndTheObjectSignedByTheServiceAccount() throws Exception {
        KeyPair kp = keys();
        var client = new GoogleWalletClient(new WalletConfig(new WalletConfig.Google("3388000000012345", "wallet@test.iam.gserviceaccount.com", kp.getPrivate(), "https://invalid"), 10));
        String url = client.saveUrl(Map.of("id", "3388000000012345.shop_a"), Map.of("id", "3388000000012345.card_b", "classId", "3388000000012345.shop_a"), List.of("https://shop.test"));
        assertThat(url).startsWith("https://pay.google.com/gp/v/save/");
        var claims = Jwts.parser().verifyWith(kp.getPublic()).build().parseSignedClaims(url.substring(url.lastIndexOf('/') + 1)).getPayload();
        assertThat(claims.getIssuer()).isEqualTo("wallet@test.iam.gserviceaccount.com");
        assertThat(claims.getAudience()).containsExactly("google");
        assertThat(claims.get("typ")).isEqualTo("savetowallet");
        @SuppressWarnings("unchecked") var payload = (Map<String, List<Map<String, Object>>>) claims.get("payload");
        assertThat(payload.get("loyaltyObjects").get(0).get("classId")).isEqualTo("3388000000012345.shop_a");
    }

    @Test
    void stampDotsAndMaskedPhones() {
        assertThat(LoyaltyCardService.dots(3, 5)).isEqualTo("●●●○○");
        assertThat(LoyaltyCardService.mask("+201012345678")).isEqualTo("+201•••678");
    }
}
