package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.outreach.ImportTokenService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

class OutreachGroupsIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired ImportTokenService tokens;

    String platformToken() throws Exception {
        Tenant seed = onboard("STORE");
        UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    private static String phone(int n) { return "010" + String.format("%08d", (System.nanoTime() / 7 + n * 13L) % 100_000_000L); }

    @Test
    void groupsMergeDimMessagedAndAddByFilter() throws Exception {
        String admin = platformToken();
        String tag = uniq();
        String p1 = phone(1), p2 = phone(2), p3 = phone(3);
        String key = (String) tokens.create("t").get("token");
        String body = """
                {"tool":"CSV","sourceKind":"FILE","runId":"g-%s","typeHint":"CLINIC","rows":[
                 {"externalRef":"a-%s","name":"عيادة %s ألف","category":"clinic","phones":["%s"],"city":"الزقازيق"},
                 {"externalRef":"b-%s","name":"عيادة %s باء","category":"clinic","phones":["%s"],"city":"الزقازيق"},
                 {"externalRef":"c-%s","name":"عيادة %s جيم","category":"clinic","phones":["%s"],"city":"القاهرة"}]}
                """.formatted(tag, tag, tag, p1, tag, tag, p2, tag, tag, p3);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/platform/outreach/import/batch").header("X-Outreach-Token", key)
                .contentType("application/json").content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.created").value(3));

        // permission: a tenant owner cannot use the module
        Tenant shop = onboard("STORE");
        onHost("platform.test", shop.access(), "GET", "/api/v1/platform/outreach/groups", null).andExpect(status().isForbidden());

        // search the prospects, then build "clinics in Zagazig" by filter
        String found = onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/prospects?q=" + java.net.URLEncoder.encode(tag, java.nio.charset.StandardCharsets.UTF_8), null).andExpect(status().isOk()).andExpect(jsonPath("$.meta.total").value(3)).andReturn().getResponse().getContentAsString();
        assertThat(found).contains("\"messaged\":false");
        long zag = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups", "{\"name\":\"clinics in Zagazig %s\"}".formatted(tag)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups/" + zag + "/members", "{\"filter\":{\"q\":\"%s\",\"governorate\":\"sharqia\",\"type\":\"CLINIC\"}}".formatted(tag)).andExpect(jsonPath("$.added").value(2));
        onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups/" + zag + "/members", "{\"filter\":{\"q\":\"%s\",\"governorate\":\"sharqia\"}}".formatted(tag)).andExpect(jsonPath("$.added").value(0));   // no duplicates

        // the Zagazig clinics get messaged (the sender, a later phase, writes the suppression row): they must show dimmed in any other group
        jdbc.sql("INSERT INTO outreach.suppression (phone_norm, reason) VALUES (:a, 'SENT'), (:b, 'SENT')").param("a", "+2" + p1).param("b", "+2" + p2).update();
        long egypt = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups", "{\"name\":\"clinics in Egypt %s\"}".formatted(tag)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups/" + egypt + "/members", "{\"filter\":{\"q\":\"%s\"}}".formatted(tag)).andExpect(jsonPath("$.added").value(3));
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups/" + egypt + "/members?messaged=true", null).andExpect(jsonPath("$.meta.total").value(2));
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups/" + egypt + "/members?messaged=false", null).andExpect(jsonPath("$.meta.total").value(1));
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups?q=egypt " + tag, null).andExpect(jsonPath("$.data[0].members").value(3)).andExpect(jsonPath("$.data[0].messaged").value(2));

        // merge Zagazig into a third group: members are unioned once, the source is archived and drops out of the default list
        long all = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups", "{\"name\":\"all %s\"}".formatted(tag)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups/" + all + "/merge", "{\"sourceIds\":[%d,%d]}".formatted(zag, egypt)).andExpect(jsonPath("$.members").value(3));
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups?q=zagazig " + tag, null).andExpect(jsonPath("$.meta.total").value(0));
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups?archived=true&q=zagazig " + tag, null).andExpect(jsonPath("$.meta.total").value(1));

        // removing a member, then deleting a group keeps the business itself
        String first = JsonPath.read(onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/groups/" + all + "/members?size=1", null).andReturn().getResponse().getContentAsString(), "$.data[0].id").toString();
        onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/groups/" + all + "/members/remove", "{\"ids\":[%s]}".formatted(first)).andExpect(jsonPath("$.removed").value(1));
        onHost("platform.test", admin, "DELETE", "/api/v1/platform/outreach/groups/" + all, null).andExpect(status().isOk());
        onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/prospects?q=" + java.net.URLEncoder.encode(tag, java.nio.charset.StandardCharsets.UTF_8), null).andExpect(jsonPath("$.meta.total").value(3));
    }
}
