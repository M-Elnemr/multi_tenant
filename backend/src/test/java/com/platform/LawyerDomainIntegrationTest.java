package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.platform.shared.PlatformProperties;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Law offices under the lawyers' own domain: new offices are created at name.<lawyer-domain>; existing offices get that address too and it
 * becomes their main one, while the older address keeps serving the same site (owner decision: an office lives at both). Shops never move.
 */
class LawyerDomainIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired PlatformProperties props;
    @Autowired TransactionTemplate tx;

    PlatformProperties withLawyerDomain(String d) {
        return new PlatformProperties(props.rootDomain(), props.extraHosts(), props.trustForwardedHost(), props.edgeHost(), props.trialDays(), d);
    }

    @Test
    void addressesUnderTheLawyersDomain() throws Exception {
        PlatformProperties p = withLawyerDomain("lawyers.test");
        assertThat(p.subdomainHost("ahmed", "LAWYER")).isEqualTo("ahmed.lawyers.test");
        assertThat(p.subdomainHost("shop1", "STORE")).isEqualTo("shop1." + props.rootDomain());
        assertThat(props.subdomainHost("ahmed", "LAWYER")).isEqualTo("ahmed." + props.rootDomain());   // not set: unchanged

        Tenant law = onboard("LAWYER");
        Tenant shop = onboard("STORE");
        UUID id = jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", law.slug()).query(UUID.class).single();
        var migrator = new com.platform.legal.LawyerDomainMigrator(jdbc, p, tx);
        assertThat(migrator.migrate()).isGreaterThanOrEqualTo(1);
        assertThat(migrator.migrate()).isZero();   // idempotent

        String newHost = law.slug() + ".lawyers.test";
        var rows = jdbc.sql("SELECT host, is_primary, is_verified FROM core.tenant_domains WHERE tenant_id = :t ORDER BY is_primary DESC").param("t", id).query().listOfRows();
        assertThat(rows.get(0).get("host")).isEqualTo(newHost);
        assertThat(rows).anySatisfy(r -> { assertThat(r.get("host")).isEqualTo(law.host()); assertThat(r.get("is_primary")).isEqualTo(false); assertThat(r.get("is_verified")).isEqualTo(true); });
        assertThat(jdbc.sql("SELECT count(*) FROM core.tenant_domains d JOIN core.tenants t ON t.id = d.tenant_id WHERE t.slug = :s AND d.host LIKE '%.lawyers.test'")
                .param("s", shop.slug()).query(Long.class).single()).isZero();

        // both addresses open the same office; search engines are told the new one is the main address
        onHost(newHost, null, "GET", "/api/v1/lawyer/public/profile", null).andExpect(status().isOk()).andExpect(jsonPath("$.canonicalHost").value(newHost));
        onHost(law.host(), null, "GET", "/api/v1/lawyer/public/profile", null).andExpect(status().isOk()).andExpect(jsonPath("$.canonicalHost").value(newHost));
    }
}
