package com.platform.legal;

import com.platform.shared.PlatformProperties;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * On start-up, when the lawyers' domain is set (LAWYER_DOMAIN=elmustashar.net): every law office gets its address there too
 * (name.elmustashar.net, verified, no DNS work: a wildcard record points the whole domain at the server). Its older address
 * (name.<root>) keeps working exactly as before (owner decision: an office lives at both); the new address becomes the main one
 * (canonical for search engines, links in messages and the directory) unless the office chose its own custom domain as main.
 * Idempotent: offices that already have it are skipped.
 */
@Component
public class LawyerDomainMigrator implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(LawyerDomainMigrator.class);
    private final JdbcClient jdbc;
    private final PlatformProperties props;
    private final TransactionTemplate tx;

    public LawyerDomainMigrator(JdbcClient jdbc, PlatformProperties props, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.props = props;
        this.tx = tx;
    }

    @Override
    public void run(ApplicationArguments args) { migrate(); }

    /** Returns how many offices got their address under the lawyers' domain. */
    public int migrate() {
        if (!props.hasLawyerDomain()) return 0;
        String domain = props.lawyerDomain().trim().toLowerCase();
        int done = 0;
        for (var t : jdbc.sql("""
                SELECT t.id, t.slug FROM core.tenants t WHERE t.tenant_type = 'LAWYER'
                  AND NOT EXISTS (SELECT 1 FROM core.tenant_domains d WHERE d.tenant_id = t.id AND d.host = t.slug || '.' || :d)
                """).param("d", domain).query().listOfRows()) {
            UUID id = (UUID) t.get("id");
            String host = t.get("slug") + "." + domain;
            try {
                Boolean ok = tx.execute(s -> {
                    if (jdbc.sql("SELECT count(*) FROM core.tenant_domains WHERE host = :h").param("h", host).query(Long.class).single() > 0) return false;   // taken (never expected)
                    // the main address moves only when the current main one is the platform sub-domain (a custom domain stays main)
                    boolean move = jdbc.sql("SELECT count(*) FROM core.tenant_domains WHERE tenant_id = :t AND is_primary AND kind = 'SUBDOMAIN'").param("t", id).query(Long.class).single() > 0
                            || jdbc.sql("SELECT count(*) FROM core.tenant_domains WHERE tenant_id = :t AND is_primary").param("t", id).query(Long.class).single() == 0;
                    if (move) jdbc.sql("UPDATE core.tenant_domains SET is_primary = FALSE WHERE tenant_id = :t AND is_primary").param("t", id).update();
                    jdbc.sql("""
                            INSERT INTO core.tenant_domains (tenant_id, host, kind, is_primary, is_verified, verified_at, ssl_status)
                            VALUES (:t, :h, 'SUBDOMAIN', :p, TRUE, now(), 'WILDCARD')
                            """).param("t", id).param("h", host).param("p", move).update();
                    return true;
                });
                if (Boolean.TRUE.equals(ok)) { done++; log.info("Law office {} now also at {}", t.get("slug"), host); }
            } catch (RuntimeException e) {
                log.warn("Could not give {} its {} address: {}", t.get("slug"), domain, e.getMessage());
            }
        }
        return done;
    }
}
