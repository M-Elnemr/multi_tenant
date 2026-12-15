package com.platform.core.tenant;

import com.platform.shared.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Tenant self-service domains: add -> set DNS records -> verify -> make primary. The tenant comes from the Host. */
@RestController
@RequestMapping("/api/v1/tenant/domains")
public class DomainController {
    private final DomainService service;

    private final DomainConnectService connect;

    public DomainController(DomainService service, DomainConnectService connect) { this.service = service; this.connect = connect; }

    public record AddDomainRequest(@NotBlank String host) {}

    @GetMapping
    @PreAuthorize("hasAuthority('domain.manage') or hasAuthority('domain.read')")
    public List<Map<String, Object>> list() {
        return service.list(TenantContext.require().id()).stream().map(this::view).toList();
    }

    @PostMapping
    @PreAuthorize("hasAuthority('domain.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> add(@Valid @RequestBody AddDomainRequest r, Authentication a) {
        return view(service.addCustomDomain(TenantContext.require().id(), (UUID) a.getPrincipal(), r.host()));
    }

    @PostMapping("/{id}/verify")
    @PreAuthorize("hasAuthority('domain.manage')")
    public Map<String, Object> verify(@PathVariable UUID id) {
        return view(service.verify(TenantContext.require().id(), id));
    }

    @GetMapping("/{id}/check")
    @PreAuthorize("hasAuthority('domain.manage') or hasAuthority('domain.read')")
    public Map<String, Object> check(@PathVariable UUID id) {
        return service.check(TenantContext.require().id(), id);
    }

    /** One-click DNS setup: whether this domain's DNS host supports Domain Connect, the signed apply link, and a link to its DNS screen as a fallback. */
    @GetMapping("/{id}/auto-connect")
    @PreAuthorize("hasAuthority('domain.manage')")
    public Map<String, Object> autoConnect(@PathVariable UUID id) {
        UUID tenant = TenantContext.require().id();
        TenantDomain d = service.get(tenant, id).orElseThrow(() -> com.platform.shared.BusinessException.notFound("RESOURCE_NOT_FOUND", "Domain not found"));
        String back = service.list(tenant).stream().filter(x -> x.getKind() == TenantDomain.Kind.SUBDOMAIN && x.isVerified()).findFirst()
                .map(x -> "https://" + x.getHost() + "/dashboard/domains").orElse(null);
        DomainConnectService.Link l = connect.link(d, back);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("supported", l.supported());
        m.put("provider", l.providerName());
        m.put("applyUrl", l.applyUrl());
        m.put("controlPanelUrl", l.controlPanelUrl());
        m.put("width", l.width());
        m.put("height", l.height());
        return m;
    }

    @PostMapping("/{id}/primary")
    @PreAuthorize("hasAuthority('domain.manage')")
    public Map<String, Object> primary(@PathVariable UUID id) {
        return view(service.makePrimary(TenantContext.require().id(), id));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('domain.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID id, Authentication a) {
        service.remove(TenantContext.require().id(), (UUID) a.getPrincipal(), id);
    }

    private Map<String, Object> view(TenantDomain d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", d.getId());
        m.put("host", d.getHost());
        m.put("kind", d.getKind());
        m.put("primary", d.isPrimary());
        m.put("verified", d.isVerified());
        m.put("stopped", service.isStopped(d));   // the plan no longer includes custom domains
        m.put("sslStatus", d.getSslStatus());
        m.put("alias", service.aliasOf(d));
        m.put("dnsInstructions", service.instructions(d));
        m.put("source", d.getSource());
        m.put("domainOrderId", d.getDomainOrderId());
        return m;
    }
}
