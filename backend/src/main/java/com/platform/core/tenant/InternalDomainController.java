package com.platform.core.tenant;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Called by the edge proxy (Caddy on-demand TLS "ask") before it requests a certificate for a host.
 * Never exposed through the public proxy; only verified tenant domains are approved, which stops
 * anyone pointing random DNS names at the server to burn certificate quota.
 */
@RestController
@RequestMapping("/internal/domains")
public class InternalDomainController {
    private final DomainService domains;
    private final com.platform.shared.PlatformProperties props;

    public InternalDomainController(DomainService domains, com.platform.shared.PlatformProperties props) { this.domains = domains; this.props = props; }

    @GetMapping("/allowed")
    public ResponseEntity<Void> allowed(@RequestParam String domain) {
        // verified tenant domains, and the lawyers' own site (elmustashar.net + www) when it is configured
        return domains.isAllowedForTls(domain) || props.isLawyerHost(domain) ? ResponseEntity.ok().build() : ResponseEntity.notFound().build();
    }
}
