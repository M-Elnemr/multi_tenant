package com.platform.shared;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app.platform")
public record PlatformProperties(
        String rootDomain,
        List<String> extraHosts,
        boolean trustForwardedHost,
        String edgeHost,
        int trialDays,
        String lawyerDomain) {   // the lawyers' own site (elmustashar.net): the lawyers landing page and the public lawyer directory

    /** True for the lawyers' site and its www name (served like the platform site, but showing the lawyers pages). */
    public boolean isLawyerHost(String host) {
        if (host == null || lawyerDomain == null || lawyerDomain.isBlank()) return false;
        String h = host.toLowerCase(), d = lawyerDomain.trim().toLowerCase();
        return h.equals(d) || h.equals("www." + d);
    }

    public boolean isPlatformHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        return h.equals(rootDomain) || h.equals("www." + rootDomain) || h.equals("app." + rootDomain) || isLawyerHost(h)
                || (extraHosts != null && extraHosts.stream().anyMatch(e -> e.trim().equalsIgnoreCase(h)));
    }

    /** The marketplace (Open Store) lives at open.<root-domain>; it is not a tenant, so it gets no tenant context. */
    public boolean isOpenHost(String host) {
        return host != null && host.equalsIgnoreCase("open." + rootDomain);
    }

    public String subdomainHost(String slug) {
        return slug + "." + rootDomain;
    }

    /** True when law offices get their address under the lawyers' own domain (slug.elmustashar.net). */
    public boolean hasLawyerDomain() { return lawyerDomain != null && !lawyerDomain.isBlank(); }

    /** A business's own address: law offices under the lawyers' domain when it is set (name.elmustashar.net), everyone else under the root domain. */
    public String subdomainHost(String slug, String tenantType) {
        return "LAWYER".equals(tenantType) && hasLawyerDomain() ? slug + "." + lawyerDomain.trim().toLowerCase() : subdomainHost(slug);
    }
}
