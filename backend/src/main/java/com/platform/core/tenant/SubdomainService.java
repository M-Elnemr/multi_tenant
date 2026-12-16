package com.platform.core.tenant;

import com.platform.audit.AuditService;
import com.platform.core.onboarding.SlugPolicy;
import com.platform.shared.BusinessException;
import com.platform.shared.PlatformProperties;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An owner renames the free address of their own business (the part before .elmanassa.shop / .elmustashar.net).
 * Guards: the same name rules and reserved words as sign-up, no clash with another business's name or host, one change per 30 days,
 * and the old name is kept for 90 days so no one else can take it over (the old links stop working at once: there is no redirect).
 */
@Service
public class SubdomainService {
    public static final Duration COOLDOWN = Duration.ofDays(30);
    public static final Duration RESERVE = Duration.ofDays(90);

    private final JdbcClient jdbc;
    private final PlatformProperties props;
    private final TenantDirectory directory;
    private final AuditService audit;

    public SubdomainService(JdbcClient jdbc, PlatformProperties props, TenantDirectory directory, AuditService audit) {
        this.jdbc = jdbc; this.props = props; this.directory = directory; this.audit = audit;
    }

    /** What the screen shows: the current name, the full address and when the next change is allowed. */
    public Map<String, Object> current(UUID tenantId) {
        var t = tenant(tenantId);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("slug", t.slug());
        m.put("host", props.subdomainHost(t.slug(), t.type()));
        m.put("root", props.subdomainHost("x", t.type()).substring(2));
        Instant next = nextChange(t.changedAt());
        m.put("canChange", next == null || !next.isAfter(Instant.now()));
        m.put("nextChangeAt", next);
        return m;
    }

    /** True when this name can be used by this business (its own current name counts as available). */
    public boolean available(UUID tenantId, String slugRaw) {
        String slug = SlugPolicy.validate(slugRaw);
        var t = tenant(tenantId);
        if (slug.equals(t.slug())) return true;
        return !takenByOthers(tenantId, slug, t.type());
    }

    @Transactional
    public Map<String, Object> rename(UUID actor, UUID tenantId, String slugRaw) {
        String slug = SlugPolicy.validate(slugRaw);
        var t = tenant(tenantId);
        if (slug.equals(t.slug())) return current(tenantId);
        Instant next = nextChange(t.changedAt());
        if (next != null && next.isAfter(Instant.now()))
            throw new BusinessException(HttpStatus.CONFLICT, "SLUG_COOLDOWN", "The address can be changed once every 30 days. Next change: " + next);
        if (takenByOthers(tenantId, slug, t.type()))
            throw new BusinessException(HttpStatus.CONFLICT, "SLUG_TAKEN", "This address name is already taken");
        jdbc.sql("INSERT INTO core.slug_history (tenant_id, old_slug, changed_by) VALUES (:t, :o, :a)").param("t", tenantId).param("o", t.slug()).param("a", actor).update();
        jdbc.sql("UPDATE core.tenants SET slug = :s, slug_changed_at = now(), updated_at = now() WHERE id = :i").param("s", slug).param("i", tenantId).update();
        // each free address keeps its own root (a law office may hold name.elmustashar.net and the older name.<root>)
        String host = props.subdomainHost(slug, t.type()), rootHost = props.subdomainHost(slug);
        jdbc.sql("UPDATE core.tenant_domains SET host = CASE WHEN host LIKE :lawyerLike THEN :h ELSE :rh END WHERE tenant_id = :i AND kind = 'SUBDOMAIN'")
                .param("lawyerLike", props.hasLawyerDomain() ? "%." + props.lawyerDomain().trim().toLowerCase() : "-").param("h", host).param("rh", rootHost).param("i", tenantId).update();
        directory.invalidateAll();
        audit.record(actor, tenantId, "SUBDOMAIN_RENAMED", "tenant", tenantId, "{\"from\":\"" + t.slug() + "\",\"to\":\"" + slug + "\"}");
        return current(tenantId);
    }

    private boolean takenByOthers(UUID tenantId, String slug, String type) {
        String host = props.subdomainHost(slug, type), rootHost = props.subdomainHost(slug);
        long clash = jdbc.sql("SELECT count(*) FROM core.tenants WHERE slug = :s AND id <> :i").param("s", slug).param("i", tenantId).query(Long.class).single()
                + jdbc.sql("SELECT count(*) FROM core.tenant_domains WHERE host IN (:h, :r) AND tenant_id <> :i").param("h", host).param("r", rootHost).param("i", tenantId).query(Long.class).single()
                + jdbc.sql("SELECT count(*) FROM core.slug_history WHERE old_slug = :s AND tenant_id <> :i AND changed_at > :since").param("s", slug).param("i", tenantId)
                        .param("since", java.sql.Timestamp.from(Instant.now().minus(RESERVE))).query(Long.class).single();
        return clash > 0;
    }

    private static Instant nextChange(Instant changedAt) { return changedAt == null ? null : changedAt.plus(COOLDOWN); }

    private record T(String slug, String type, Instant changedAt) {}

    private T tenant(UUID tenantId) {
        var r = jdbc.sql("SELECT slug, tenant_type, slug_changed_at FROM core.tenants WHERE id = :i").param("i", tenantId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("TENANT_NOT_FOUND", "Business not found"));
        Object at = r.get("slug_changed_at");
        return new T((String) r.get("slug"), String.valueOf(r.get("tenant_type")), at instanceof java.sql.Timestamp ts ? ts.toInstant() : at instanceof java.time.OffsetDateTime o ? o.toInstant() : null);
    }
}
