package com.platform.core.tenant;

import com.fasterxml.jackson.databind.JsonNode;
import com.platform.integrations.HttpGateway;
import com.platform.integrations.UrlGuard;
import com.platform.shared.PlatformProperties;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.UnaryOperator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * One-click DNS for a shop's own domain through the open Domain Connect protocol (GoDaddy, Cloudflare, IONOS ... support it).
 * We never hold the owner's registrar login: the owner is sent to their DNS host with a pre-filled "apply this template" link
 * (synchronous flow), approves once, and the host writes the TXT proof, the root A record and the www CNAME. The existing
 * {@link DomainService#verifyPending()} job then verifies the domain and Caddy issues the certificate.
 *
 * <p>Steps: find the DNS host ({@code _domainconnect} TXT on the root domain) -> read its settings -> check it knows our template
 * -> build the apply URL -> sign it with our private key (the public key is published in DNS under our own domain, see infra/domain-connect).
 * Any DNS host that does not support it, or any failure, just means "not supported": the page keeps the manual records.
 */
@Service
public class DomainConnectService {
    private static final Logger log = LoggerFactory.getLogger(DomainConnectService.class);
    private static final Duration CACHE = Duration.ofMinutes(10);

    /** What the page needs: whether one click works, who the DNS host is, and a link to its DNS screen as a fallback. */
    public record Link(boolean supported, String providerName, String applyUrl, String controlPanelUrl, int width, int height) {
        public static final Link NONE = new Link(false, null, null, null, 750, 750);
    }

    private record Settings(String providerId, String providerName, String urlSyncUX, String urlApi, String urlControlPanel, int width, int height, Instant at) {}

    private final DnsVerifier dns;
    private final HttpGateway http;
    private final PlatformProperties props;
    private final String edgeIp;
    private final boolean enabled;
    private final String providerId, serviceId, keyHost, keyFile;
    private final UnaryOperator<String> guard;
    private final Map<String, Optional<Settings>> cache = new ConcurrentHashMap<>();
    private volatile PrivateKey privateKey;

    @Autowired
    public DomainConnectService(DnsVerifier dns, HttpGateway http, PlatformProperties props,
                                @Value("${app.platform.edge-ip:}") String edgeIp,
                                @Value("${app.domainconnect.enabled:false}") boolean enabled,
                                @Value("${app.domainconnect.provider-id:}") String providerId,
                                @Value("${app.domainconnect.service-id:custom-domain}") String serviceId,
                                @Value("${app.domainconnect.key-host:_dck1}") String keyHost,
                                @Value("${app.domainconnect.private-key-file:}") String keyFile) {
        this(dns, http, props, edgeIp, enabled, providerId, serviceId, keyHost, keyFile, UrlGuard::requirePublicHttps);
    }

    /** Tests replace the public-address guard (the settings host of a fake DNS provider does not resolve). */
    DomainConnectService(DnsVerifier dns, HttpGateway http, PlatformProperties props, String edgeIp, boolean enabled, String providerId,
                         String serviceId, String keyHost, String keyFile, UnaryOperator<String> guard) {
        this.dns = dns; this.http = http; this.props = props;
        this.edgeIp = edgeIp == null ? "" : edgeIp.trim();
        this.enabled = enabled; this.providerId = providerId == null ? "" : providerId.trim();
        this.serviceId = serviceId; this.keyHost = keyHost; this.keyFile = keyFile == null ? "" : keyFile.trim();
        this.guard = guard;
    }

    /** True when this server may offer one-click setup at all (template known + signing key present). */
    public boolean configured() { return enabled && !providerId.isEmpty() && !keyFile.isEmpty(); }

    /** Never throws: any problem means "no one-click for this domain". */
    public Link link(TenantDomain d, String redirectUri) {
        try {
            if (d.getKind() != TenantDomain.Kind.CUSTOM || d.isVerified()) return Link.NONE;
            String host = d.getHost();
            String root = DomainService.registrable(host);
            Optional<Settings> found = settings(root);
            if (found.isEmpty()) return Link.NONE;
            Settings s = found.get();
            String panel = controlPanel(s, root);
            // The template writes the root A record and the www CNAME, so it only fits a root domain (or its www); a root domain needs the server IP.
            boolean fits = (host.equals(root) || host.equals("www." + root)) && !edgeIp.isEmpty();
            if (!configured() || !fits || s.urlSyncUX() == null || !templateKnown(s)) return new Link(false, s.providerName(), null, panel, s.width(), s.height());
            return new Link(true, s.providerName(), applyUrl(s, d, root, redirectUri), panel, s.width(), s.height());
        } catch (RuntimeException e) {
            log.info("Domain Connect not available for {}: {}", d.getHost(), e.getMessage());
            return Link.NONE;
        }
    }

    // ---- discovery -------------------------------------------------------------------------------------------------------------------

    private Optional<Settings> settings(String root) {
        Optional<Settings> hit = cache.get(root);
        if (hit != null && hit.map(s -> s.at().isAfter(Instant.now().minus(CACHE))).orElse(true)) return hit;
        Optional<Settings> fresh = discover(root);
        if (cache.size() > 2000) cache.clear();
        cache.put(root, fresh);
        return fresh;
    }

    private Optional<Settings> discover(String root) {
        List<String> txt = dns.txtRecords("_domainconnect." + root);
        if (txt.isEmpty()) return Optional.empty();
        String prefix = txt.get(0).trim();
        if (!prefix.matches("[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~/-]*)?")) return Optional.empty();   // a host (and path) only: it comes from the owner's DNS
        String base = guard.apply("https://" + prefix);
        HttpGateway.Res r = http.send(HttpGateway.Req.get(base + "/v2/" + root + "/settings", Map.of("Accept", "application/json"), "domainconnect"));
        if (!r.ok()) return Optional.empty();
        JsonNode j = r.json();
        String id = j.path("providerId").asText(""), name = j.path("providerName").asText("");
        if (id.isBlank()) return Optional.empty();
        String sync = j.path("urlSyncUX").asText(null);
        String api = j.path("urlAPI").asText(null);
        String panel = j.path("urlControlPanel").asText(null);
        return Optional.of(new Settings(id, name.isBlank() ? id : name, sync == null || sync.isBlank() ? null : sync.replaceAll("/+$", ""),
                api == null || api.isBlank() ? null : api.replaceAll("/+$", ""), panel, j.path("width").asInt(750), j.path("height").asInt(750), Instant.now()));
    }

    /** The DNS host knows our template (2xx on the service lookup) - before approval of the template this is a 404. */
    private boolean templateKnown(Settings s) {
        if (s.urlApi() == null) return false;
        String url = guard.apply(s.urlApi()) + "/v2/domainTemplates/providers/" + providerId + "/services/" + serviceId;
        return http.send(HttpGateway.Req.get(url, Map.of("Accept", "application/json"), "domainconnect")).ok();
    }

    private static String controlPanel(Settings s, String root) {
        if (s.urlControlPanel() != null && s.urlControlPanel().startsWith("https://")) return s.urlControlPanel().replace("%domain%", root);
        if (s.providerName() != null && s.providerName().toLowerCase(Locale.ROOT).contains("godaddy")) return "https://dcc.godaddy.com/control/dnsmanagement?domainName=" + root;
        return null;
    }

    // ---- apply link ------------------------------------------------------------------------------------------------------------------

    String applyUrl(Settings s, TenantDomain d, String root, String redirectUri) {
        String host = d.getHost();
        String txtName = DomainService.TXT_PREFIX.substring(0, DomainService.TXT_PREFIX.length() - 1);   // "_platform-verify"
        String txtHost = host.equals(root) ? txtName : txtName + "." + host.substring(0, host.length() - root.length() - 1);
        Map<String, String> q = new LinkedHashMap<>();
        q.put("domain", root);
        q.put("TXTNAME", txtHost);
        q.put("TOKEN", d.getVerificationToken());
        q.put("IP", edgeIp);
        q.put("EDGE", props.edgeHost());
        if (redirectUri != null && !redirectUri.isBlank()) q.put("redirect_uri", redirectUri);
        q.put("state", String.valueOf(d.getId()));
        String query = encode(q);
        String sig = sign(query);
        String url = s.urlSyncUX() + "/v2/domainTemplates/providers/" + enc(providerId) + "/services/" + enc(serviceId) + "/apply?" + query;
        return url + "&sig=" + enc(sig) + "&key=" + enc(keyHost);
    }

    private static String encode(Map<String, String> q) {
        List<String> parts = new ArrayList<>();
        q.forEach((k, v) -> parts.add(enc(k) + "=" + enc(v)));
        return String.join("&", parts);
    }

    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20"); }

    /** RSA-SHA256 over the query string exactly as sent (everything after the ?, without sig and key), base64. */
    String sign(String query) {
        try {
            Signature sg = Signature.getInstance("SHA256withRSA");
            sg.initSign(key());
            sg.update(query.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(sg.sign());
        } catch (Exception e) {
            throw new IllegalStateException("Domain Connect signing failed", e);
        }
    }

    private PrivateKey key() throws Exception {
        PrivateKey k = privateKey;
        if (k == null) {
            String pem = Files.readString(Path.of(keyFile)).replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
            k = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(pem)));
            privateKey = k;
        }
        return k;
    }

    /** The DNS TXT records that publish our public key ({@code _dck1.<domain>}): one per chunk, "p=N,a=RS256,d=..." (see infra/domain-connect/README.md). */
    public static List<String> publicKeyTxtRecords(byte[] x509PublicKey) {
        String b64 = Base64.getEncoder().encodeToString(x509PublicKey);
        List<String> out = new ArrayList<>();
        int i = 0, n = 1;
        while (i < b64.length()) {
            int end = Math.min(b64.length(), i + 200);   // a TXT string holds at most 255 characters
            out.add("p=" + n++ + ",a=RS256,d=" + b64.substring(i, end));
            i = end;
        }
        return out;
    }
}
