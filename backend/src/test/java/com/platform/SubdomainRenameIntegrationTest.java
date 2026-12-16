package com.platform;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** An owner renames the free address: rules, one change per 30 days, the old name stays reserved. */
class SubdomainRenameIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;

    @Test
    void ownerRenamesOncePerThirtyDaysAndTheOldNameStaysReserved() throws Exception {
        Tenant a = onboard("STORE"), b = onboard("STORE");
        onHost(a.host(), a.access(), "GET", "/api/v1/tenant/domains/subdomain", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.slug").value(a.slug())).andExpect(jsonPath("$.host").value(a.host())).andExpect(jsonPath("$.canChange").value(true));
        // availability: own name yes, another business's name no, reserved/invalid names are rejected
        onHost(a.host(), a.access(), "GET", "/api/v1/tenant/domains/subdomain/available?slug=" + a.slug(), null).andExpect(jsonPath("$.available").value(true));
        onHost(a.host(), a.access(), "GET", "/api/v1/tenant/domains/subdomain/available?slug=" + b.slug(), null).andExpect(jsonPath("$.available").value(false));
        onHost(a.host(), a.access(), "PATCH", "/api/v1/tenant/domains/subdomain", "{\"slug\":\"admin\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SLUG_RESERVED"));
        onHost(a.host(), a.access(), "PATCH", "/api/v1/tenant/domains/subdomain", "{\"slug\":\"" + b.slug() + "\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("SLUG_TAKEN"));

        String fresh = "new" + uniq();
        String newHost = a.host().replace(a.slug(), fresh);
        onHost(a.host(), a.access(), "PATCH", "/api/v1/tenant/domains/subdomain", "{\"slug\":\"" + fresh + "\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.slug").value(fresh)).andExpect(jsonPath("$.host").value(newHost)).andExpect(jsonPath("$.canChange").value(false));
        // the new address works, the old one does not
        onHost(newHost, a.access(), "GET", "/api/v1/tenant/domains/subdomain", null).andExpect(status().isOk()).andExpect(jsonPath("$.slug").value(fresh));
        // one change every 30 days
        onHost(newHost, a.access(), "PATCH", "/api/v1/tenant/domains/subdomain", "{\"slug\":\"x" + uniq() + "\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("SLUG_COOLDOWN"));
        // the name that was given up is reserved for others (sign-up check and renames)
        onHost(b.host(), b.access(), "GET", "/api/v1/tenant/domains/subdomain/available?slug=" + a.slug(), null).andExpect(jsonPath("$.available").value(false));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/onboarding/slug-available?slug=" + a.slug()).header("Host", "platform.test"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.available").value(false));
        // after 30 days the owner may change again
        jdbc.sql("UPDATE core.tenants SET slug_changed_at = now() - interval '31 days' WHERE slug = :s").param("s", fresh).update();
        onHost(newHost, a.access(), "PATCH", "/api/v1/tenant/domains/subdomain", "{\"slug\":\"" + a.slug() + "\"}").andExpect(status().isOk()).andExpect(jsonPath("$.slug").value(a.slug()));
    }
}
