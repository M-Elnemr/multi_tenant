package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Elmanassa Resume pricing: no free plan, 14 days of trial, then 100 EGP a month; an ended account is read-only and its website is hidden. */
class ResumeBillingIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.shared.RateLimitStore limiter;

    @BeforeEach
    void clean() { limiter.clearAll(); }

    ResultActions call(String token, String method, String path, String body) throws Exception {
        MockHttpServletRequestBuilder b = switch (method) { case "POST" -> post(path); case "PUT" -> put(path); default -> get(path); };
        b.header("Host", "platform.test");
        if (token != null) b.header("X-Resume-Token", token);
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }

    String platformToken(String role) throws Exception {
        Tenant seed = onboard("STORE");
        java.util.UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(java.util.UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = :r AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).param("r", role).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    String s(ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    @Test
    void fourteenDayTrialThenHundredAMonthAndAnEndedAccountIsReadOnlyWithAHiddenWebsite() throws Exception {
        String email = "r" + uniq() + "@example.com";
        String reg = s(call(null, "POST", "/api/v1/resume/auth/register", "{\"fullName\":\"Mona Ali\",\"email\":\"%s\",\"password\":\"Passw0rd!x\",\"lang\":\"en\",\"headline\":\"Designer\"}".formatted(email)));
        String token = JsonPath.read(reg, "$.token");
        String username = JsonPath.read(s(call(token, "GET", "/api/v1/resume/me/profile", null)), "$.username");

        // a new account: trial, about 14 days, 100 EGP a month
        String st = s(call(token, "GET", "/api/v1/resume/me/billing", null));
        assertThat((String) JsonPath.read(st, "$.state")).isEqualTo("TRIAL");
        assertThat(((Number) JsonPath.read(st, "$.daysLeft")).intValue()).isBetween(13, 14);
        assertThat(((Number) JsonPath.read(st, "$.monthMinor")).longValue()).isEqualTo(10000L);
        call(token, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + username, null).andExpect(status().isOk());

        // trial over: reading works, changes are refused (402), the public website is hidden
        jdbc.sql("UPDATE resume.accounts SET trial_ends_at = now() - interval '1 day' WHERE lower(email) = :e").param("e", email).update();
        assertThat((String) JsonPath.read(s(call(token, "GET", "/api/v1/resume/me/billing", null)), "$.state")).isEqualTo("EXPIRED");
        call(token, "GET", "/api/v1/resume/me/profile", null).andExpect(status().isOk());
        call(token, "PUT", "/api/v1/resume/me/profile", "{\"field\":\"design\"}").andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("SUBSCRIPTION_REQUIRED"));
        call(null, "GET", "/api/v1/resume/public/profiles/" + username, null).andExpect(status().isNotFound());

        // asking to pay: 3 months = 300 EGP; asking again updates the one open request
        call(token, "POST", "/api/v1/resume/me/billing/request", "{\"months\":2,\"phone\":\"01012345678\"}").andExpect(status().isBadRequest());
        call(token, "POST", "/api/v1/resume/me/billing/request", "{\"months\":3}").andExpect(status().isBadRequest());
        call(token, "POST", "/api/v1/resume/me/billing/request", "{\"months\":1,\"phone\":\"01012345678\"}").andExpect(status().isOk());
        String after = s(call(token, "POST", "/api/v1/resume/me/billing/request", "{\"months\":3,\"phone\":\"01012345678\"}"));
        assertThat(((Number) JsonPath.read(after, "$.openRequest.amountMinor")).longValue()).isEqualTo(30000L);
        assertThat(jdbc.sql("SELECT count(*) FROM resume.pay_requests r JOIN resume.accounts a ON a.id = r.account_id WHERE lower(a.email) = :e").param("e", email).query(Long.class).single()).isEqualTo(1L);

        // the platform team marks it paid: three months from today, everything works again
        String admin = platformToken("PLATFORM_OWNER");
        String id = JsonPath.read(s(onHost("platform.test", admin, "GET", "/api/v1/platform/resume-pay-requests?status=NEW", null)), "$.data[0].id");
        onHost("platform.test", admin, "POST", "/api/v1/platform/resume-pay-requests/" + id, "{\"status\":\"PAID\",\"adminNote\":\"cash\"}").andExpect(status().isOk());
        String paid = s(call(token, "GET", "/api/v1/resume/me/billing", null));
        assertThat((String) JsonPath.read(paid, "$.state")).isEqualTo("ACTIVE");
        assertThat(((Number) JsonPath.read(paid, "$.daysLeft")).intValue()).isBetween(88, 93);
        call(token, "PUT", "/api/v1/resume/me/profile", "{\"field\":\"design\"}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + username, null).andExpect(status().isOk());
        // marking the same request paid twice does not add the months twice
        onHost("platform.test", admin, "POST", "/api/v1/platform/resume-pay-requests/" + id, "{\"status\":\"PAID\"}").andExpect(status().isConflict());
        // paying early extends from the end of the running period, not from today
        call(token, "POST", "/api/v1/resume/me/billing/request", "{\"months\":1,\"phone\":\"01012345678\"}").andExpect(status().isOk());
        String id2 = JsonPath.read(s(onHost("platform.test", admin, "GET", "/api/v1/platform/resume-pay-requests?status=NEW", null)), "$.data[0].id");
        onHost("platform.test", admin, "POST", "/api/v1/platform/resume-pay-requests/" + id2, "{\"status\":\"PAID\"}").andExpect(status().isOk());
        assertThat(((Number) JsonPath.read(s(call(token, "GET", "/api/v1/resume/me/billing", null)), "$.daysLeft")).intValue()).isBetween(118, 124);
    }
}
