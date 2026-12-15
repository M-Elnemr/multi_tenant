package com.platform.core.tenant;

import static org.assertj.core.api.Assertions.assertThat;

import com.platform.integrations.HttpGateway;
import com.platform.shared.PlatformProperties;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The Domain Connect link: discovery, the template check, the exact signed query string and the published public key. No network. */
class DomainConnectServiceTest {
    @TempDir Path tmp;
    KeyPair kp;
    Path keyFile;
    final Map<String, List<String>> txt = new LinkedHashMap<>();
    final List<String> calls = new ArrayList<>();
    boolean templateKnown = true;
    String settingsJson = "{\"providerId\":\"godaddy.com\",\"providerName\":\"GoDaddy\",\"urlSyncUX\":\"https://dcc.godaddy.example/sync\",\"urlAPI\":\"https://api.godaddy.example\",\"width\":600,\"height\":700}";

    @BeforeEach
    void keys() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        kp = g.generateKeyPair();
        keyFile = tmp.resolve("dc.pem");
        Files.writeString(keyFile, "-----BEGIN PRIVATE KEY-----\n" + Base64.getMimeEncoder(64, "\n".getBytes()).encodeToString(kp.getPrivate().getEncoded()) + "\n-----END PRIVATE KEY-----\n");
        txt.put("_domainconnect.example.com", List.of("domainconnect.godaddy.example"));
    }

    DomainConnectService service(boolean enabled, String ip) {
        DnsVerifier dns = name -> txt.getOrDefault(name, List.of());
        HttpGateway http = req -> {
            calls.add(req.url());
            if (req.url().endsWith("/v2/example.com/settings")) return new HttpGateway.Res(200, settingsJson, Map.of());
            if (req.url().contains("/domainTemplates/providers/elmanassa.shop/services/custom-domain")) return new HttpGateway.Res(templateKnown ? 200 : 404, "", Map.of());
            return new HttpGateway.Res(404, "", Map.of());
        };
        PlatformProperties props = new PlatformProperties("elmanassa.shop", List.of(), true, "edge.elmanassa.shop", 14, "");
        return new DomainConnectService(dns, http, props, ip, enabled, "elmanassa.shop", "custom-domain", "_dck1", keyFile.toString(), u -> u);
    }

    TenantDomain domain(String host) {
        TenantDomain d = new TenantDomain();
        d.setHost(host);
        d.setKind(TenantDomain.Kind.CUSTOM);
        d.setVerificationToken("tok123");
        return d;
    }

    @Test
    void offersOneClickWithASignedLinkThatVerifiesAgainstThePublishedKey() throws Exception {
        var link = service(true, "203.0.113.7").link(domain("example.com"), "https://shop.elmanassa.shop/dashboard/domains");
        assertThat(link.supported()).isTrue();
        assertThat(link.providerName()).isEqualTo("GoDaddy");
        assertThat(link.width()).isEqualTo(600);
        assertThat(link.controlPanelUrl()).isEqualTo("https://dcc.godaddy.com/control/dnsmanagement?domainName=example.com");
        URI u = URI.create(link.applyUrl());
        assertThat(u.getPath()).isEqualTo("/sync/v2/domainTemplates/providers/elmanassa.shop/services/custom-domain/apply");
        String raw = u.getRawQuery();
        int cut = raw.lastIndexOf("&sig=");
        String signed = raw.substring(0, cut);
        String sig = URLDecoder.decode(raw.substring(cut + 5, raw.lastIndexOf("&key=")), StandardCharsets.UTF_8);
        assertThat(raw).endsWith("&key=_dck1");
        assertThat(signed).startsWith("domain=example.com&TOKEN=tok123&IP=203.0.113.7&EDGE=edge.elmanassa.shop&redirect_uri=https%3A%2F%2Fshop.elmanassa.shop%2Fdashboard%2Fdomains");
        Signature v = Signature.getInstance("SHA256withRSA");
        v.initVerify(kp.getPublic());
        v.update(signed.getBytes(StandardCharsets.UTF_8));
        assertThat(v.verify(Base64.getDecoder().decode(sig))).isTrue();
    }

    @Test
    void noRedirectParameterWhenNoneIsGiven() {
        assertThat(service(true, "203.0.113.7").link(domain("example.com"), null).applyUrl()).doesNotContain("redirect_uri").contains("TOKEN=tok123");
    }

    @Test
    void withoutApprovedTemplateOrConfigOnlyTheDnsScreenLinkIsOffered() {
        templateKnown = false;
        var l = service(true, "203.0.113.7").link(domain("example.com"), null);
        assertThat(l.supported()).isFalse();
        assertThat(l.applyUrl()).isNull();
        assertThat(l.controlPanelUrl()).contains("dcc.godaddy.com");
        templateKnown = true;
        assertThat(service(false, "203.0.113.7").link(domain("example.com"), null).supported()).isFalse();
        assertThat(service(true, "").link(domain("example.com"), null).supported()).isFalse();   // a root domain needs the server address
        assertThat(service(true, "203.0.113.7").link(domain("shop.example.com"), null).supported()).isFalse();   // the template fits root domains only
        assertThat(service(true, "203.0.113.7").link(domain("www.example.com"), null).supported()).isFalse();
    }

    @Test
    void unsupportedDnsHostAndUnsafeValuesNeverBreakTheLookup() {
        txt.clear();
        assertThat(service(true, "203.0.113.7").link(domain("example.com"), null).providerName()).isNull();
        txt.put("_domainconnect.example.com", List.of("http://169.254.169.254/x"));
        assertThat(service(true, "203.0.113.7").link(domain("example.com"), null).supported()).isFalse();
        assertThat(calls).noneMatch(c -> c.contains("169.254"));
    }

    @Test
    void publishedKeyRecordsRebuildThePublicKey() {
        List<String> recs = DomainConnectService.publicKeyTxtRecords(kp.getPublic().getEncoded());
        assertThat(recs).allMatch(r -> r.length() < 255).first().asString().startsWith("p=1,a=RS256,d=");
        StringBuilder b = new StringBuilder();
        for (String r : recs) b.append(r.substring(r.indexOf("d=") + 2));
        assertThat(Base64.getDecoder().decode(b.toString())).isEqualTo(kp.getPublic().getEncoded());
    }
}
