package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/** Law offices: lawyers under the owner see only their own cases, clients, appointments and expenses; money is the owner's choice; one lawyer 250, an office 500 plus 14% VAT. */
class LawyerFirmIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;

    record Member(String id, String token) {}

    String body(ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }
    UUID tid(Tenant t) { return jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single(); }

    Tenant law() throws Exception {
        String slug = "law" + uniq();
        String phone = nextPhone();
        String b = withPhoneCode("{\"type\":\"LAWYER\",\"name\":\"Office %s\",\"slug\":\"%s\",\"ownerFirstName\":\"Owner\",\"phone\":\"%s\",\"password\":\"s3cretPass!\",\"categories\":[\"civil\"]}".formatted(slug, slug, phone), phone);
        String res = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/onboarding/tenants").header("Host", "platform.test").contentType(org.springframework.http.MediaType.APPLICATION_JSON).content(b))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Tenant(slug, JsonPath.read(res, "$.host"), phone, JsonPath.read(res, "$.tokens.accessToken"), JsonPath.read(res, "$.tokens.refreshToken"));
    }

    Member addLawyer(Tenant t, String name, String money) throws Exception {
        String phone = nextPhone();
        String r = body(onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/firm/lawyers", "{\"firstName\":\"%s\",\"phone\":\"%s\",\"money\":\"%s\"}".formatted(name, phone, money)).andExpect(status().isCreated()));
        String token = JsonPath.read(body(onHost(t.host(), null, "POST", "/api/v1/auth/activate", "{\"identifier\":\"%s\",\"pin\":\"%s\",\"newPassword\":\"LawyerPass1\"}".formatted(phone, JsonPath.<String>read(r, "$.activationPin"))).andExpect(status().isOk())), "$.accessToken");
        return new Member(JsonPath.read(r, "$.userId"), token);
    }

    String client(Tenant t, String name) throws Exception { return JsonPath.read(body(onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/clients", "{\"name\":\"%s\",\"phone\":\"%s\"}".formatted(name, nextPhone())).andExpect(status().isCreated())), "$.id"); }
    String kase(Tenant t, String title, String clientId) throws Exception { return JsonPath.read(body(onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/cases", "{\"title\":\"%s\",\"caseType\":\"CIVIL\",\"agreedFeeMinor\":100000,\"clientIds\":[\"%s\"]}".formatted(title, clientId)).andExpect(status().isCreated())), "$.id"); }
    int count(Tenant t, String token, String path) throws Exception { return JsonPath.<List<?>>read(body(onHost(t.host(), token, "GET", path, null).andExpect(status().isOk())), "$.data").size(); }

    @Test
    void aLawyerSeesOnlyTheirOwnWorkAndMoneyIsTheOwnersChoice() throws Exception {
        Tenant t = law();
        String c1 = client(t, "Client One"), c2 = client(t, "Client Two");
        String k1 = kase(t, "Case one", c1), k2 = kase(t, "Case two", c2);
        Member ali = addLawyer(t, "Ali", "HIDDEN");

        // nothing is handed over yet: the lawyer sees nothing, the owner sees everything
        assertThat(count(t, ali.token(), "/api/v1/lawyer/cases")).isZero();
        assertThat(count(t, ali.token(), "/api/v1/lawyer/clients")).isZero();
        assertThat(count(t, t.access(), "/api/v1/lawyer/cases")).isEqualTo(2);

        // the owner hands case one to Ali: the case and its client appear, the other case and client stay hidden (not found)
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/cases/" + k1 + "/lawyers", "{\"userIds\":[\"%s\"]}".formatted(ali.id())).andExpect(status().isOk());
        assertThat(count(t, ali.token(), "/api/v1/lawyer/cases")).isEqualTo(1);
        assertThat(count(t, ali.token(), "/api/v1/lawyer/clients")).isEqualTo(1);
        onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/cases/" + k2, null).andExpect(status().isNotFound());
        onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/clients/" + c2, null).andExpect(status().isNotFound());
        onHost(t.host(), ali.token(), "PUT", "/api/v1/lawyer/cases/" + k2 + "/status", "{\"status\":\"CLOSED\"}").andExpect(status().isNotFound());
        onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/cases/" + k1, null).andExpect(status().isOk()).andExpect(jsonPath("$.agreedFeeMinor").doesNotExist());   // money hidden: the amount is null
        assertThat(body(onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/cases/" + k1, null))).contains("\"agreedFeeMinor\":null");

        // a lawyer cannot hand work over, and cannot see the office's other lawyers' tools
        onHost(t.host(), ali.token(), "PUT", "/api/v1/lawyer/cases/" + k1 + "/lawyers", "{\"userIds\":[]}").andExpect(status().isForbidden());
        onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/firm/lawyers", null).andExpect(status().isForbidden());

        // the owner lets him see money: the amount comes back
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/firm/lawyers/" + ali.id(), "{\"money\":\"READ\"}").andExpect(status().isOk());
        assertThat(body(onHost(t.host(), ali.token(), "GET", "/api/v1/lawyer/cases/" + k1, null))).contains("\"agreedFeeMinor\":100000");

        // a second lawyer; one case can have several lawyers
        Member sara = addLawyer(t, "Sara", "HIDDEN");
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/cases/" + k1 + "/lawyers", "{\"userIds\":[\"%s\",\"%s\"]}".formatted(ali.id(), sara.id())).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        assertThat(count(t, sara.token(), "/api/v1/lawyer/cases")).isEqualTo(1);
        // moving the client to Sara alone: Ali loses that client's case no more than the owner decides
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/cases/" + k1 + "/lawyers", "{\"userIds\":[\"%s\"]}".formatted(sara.id())).andExpect(status().isOk());
        assertThat(count(t, ali.token(), "/api/v1/lawyer/cases")).isZero();
        assertThat(count(t, sara.token(), "/api/v1/lawyer/cases")).isEqualTo(1);

        // a lawyer's own case: created by them, theirs only
        String own = JsonPath.read(body(onHost(t.host(), ali.token(), "POST", "/api/v1/lawyer/cases", "{\"title\":\"Ali's case\",\"caseType\":\"CIVIL\"}").andExpect(status().isCreated())), "$.id");
        assertThat(count(t, ali.token(), "/api/v1/lawyer/cases")).isEqualTo(1);
        assertThat(count(t, sara.token(), "/api/v1/lawyer/cases")).isEqualTo(1);
        assertThat(count(t, t.access(), "/api/v1/lawyer/cases")).isEqualTo(3);
        onHost(t.host(), sara.token(), "GET", "/api/v1/lawyer/cases/" + own, null).andExpect(status().isNotFound());

        // expenses: each lawyer records and sees only their own; the owner sees all
        onHost(t.host(), ali.token(), "POST", "/api/v1/lawyer/expenses", "{\"amountMinor\":5000,\"category\":\"TRANSPORT\"}").andExpect(status().isCreated());
        onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/expenses", "{\"amountMinor\":7000,\"category\":\"RENT\"}").andExpect(status().isCreated());
        assertThat(count(t, ali.token(), "/api/v1/lawyer/expenses")).isEqualTo(1);
        assertThat(count(t, t.access(), "/api/v1/lawyer/expenses")).isEqualTo(2);

        // an appointment goes to the lawyer the owner hands it to
        String bk = JsonPath.read(body(onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/bookings", "{\"startsAt\":\"%s\",\"name\":\"Guest\",\"phone\":\"%s\",\"topic\":\"x\"}".formatted(Instant.now().plus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS), nextPhone())).andExpect(status().isCreated())), "$.id");
        assertThat(count(t, ali.token(), "/api/v1/lawyer/bookings")).isZero();
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/bookings/" + bk + "/lawyer", "{\"userId\":\"%s\"}".formatted(ali.id())).andExpect(status().isOk());
        assertThat(count(t, ali.token(), "/api/v1/lawyer/bookings")).isEqualTo(1);

        // the staff page lists no office lawyers (they have their own page); the office page lists owner + 2
        assertThat(body(onHost(t.host(), t.access(), "GET", "/api/v1/tenant/members", null))).doesNotContain(ali.id());
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/firm/lawyers", null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void oneLawyerIs250AnOfficeIs500AndTheInvoiceAdds14PercentVat() throws Exception {
        Tenant t = law();
        UUID id = tid(t);
        // on the single-lawyer plan a second lawyer needs the office plan first
        jdbc.sql("UPDATE billing.tenant_subscriptions SET plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO'), status = 'ACTIVE', current_period_end = now() + interval '20 days', current_period_start = now() - interval '10 days' WHERE tenant_id = :t").param("t", id).update();
        onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/firm/lawyers", "{\"firstName\":\"Ali\",\"phone\":\"%s\"}".formatted(nextPhone())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FIRM_PLAN_REQUIRED"));
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/firm/status", null).andExpect(status().isOk()).andExpect(jsonPath("$.needsFirmPlan").value(true));

        // the office plan costs 500 and the request carries the 14% VAT on top: 570
        String r = body(onHost(t.host(), t.access(), "POST", "/api/v1/billing/pay-requests", "{\"planCode\":\"LAWYER_FIRM\",\"phone\":\"%s\",\"timing\":\"NEXT_PERIOD\"}".formatted(nextPhone())).andExpect(status().isOk()));
        assertThat(((Number) JsonPath.read(r, "$.amountMinor")).longValue()).isEqualTo(57000L);
        assertThat(((Number) JsonPath.read(r, "$.vatMinor")).longValue()).isEqualTo(7000L);

        // once the office is on the office plan, lawyers can be added; the single-lawyer plan can then no longer be bought
        jdbc.sql("UPDATE billing.tenant_subscriptions SET plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_FIRM') WHERE tenant_id = :t").param("t", id).update();
        jdbc.sql("UPDATE billing.pay_requests SET status = 'REJECTED' WHERE tenant_id = :t").param("t", id).update();
        addLawyer(t, "Ali", "HIDDEN");
        onHost(t.host(), t.access(), "POST", "/api/v1/billing/pay-requests", "{\"planCode\":\"LAWYER_PRO\",\"phone\":\"%s\"}".formatted(nextPhone())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FIRM_PLAN_REQUIRED"));
        // a single-lawyer plan quote: 250 + 14% = 285
        String q = body(onHost(t.host(), t.access(), "GET", "/api/v1/billing/upgrade-quote?planCode=LAWYER_PRO", null).andExpect(status().isOk()));
        assertThat(((Number) JsonPath.read(q, "$.fullVatMinor")).longValue()).isEqualTo(3500L);
        assertThat((Integer) JsonPath.read(q, "$.vatPercent")).isEqualTo(14);
    }

    @Test
    void theMoneyScreenAndTheNewScreensExistForHandPickedStaff() throws Exception {
        Tenant t = law();
        String screens = body(onHost(t.host(), t.access(), "GET", "/api/v1/tenant/members/screens", null).andExpect(status().isOk()));
        List<String> keys = JsonPath.read(screens, "$[*].key");
        assertThat(keys).contains("cases", "clients", "bookings", "schedule", "money", "start", "website", "services", "channels", "whatsapp", "settings").doesNotContain("finance");
        // a secretary without the money screen cannot open the finance numbers
        String phone = nextPhone();
        String inv = body(onHost(t.host(), t.access(), "POST", "/api/v1/tenant/members", "{\"firstName\":\"Rana\",\"phone\":\"%s\",\"access\":{\"cases\":\"READ\",\"clients\":\"WRITE\"}}".formatted(phone)).andExpect(status().isCreated()));
        String sec = JsonPath.read(body(onHost(t.host(), null, "POST", "/api/v1/auth/activate", "{\"identifier\":\"%s\",\"pin\":\"%s\",\"newPassword\":\"SecretaryPass1\"}".formatted(phone, JsonPath.<String>read(inv, "$.activationPin"))).andExpect(status().isOk())), "$.accessToken");
        onHost(t.host(), sec, "GET", "/api/v1/lawyer/finance", null).andExpect(status().isForbidden());
        String c = client(t, "Someone");
        String k = kase(t, "A case", c);
        assertThat(body(onHost(t.host(), sec, "GET", "/api/v1/lawyer/cases/" + k, null).andExpect(status().isOk()))).contains("\"agreedFeeMinor\":null");
        // giving her the money screen shows the amount
        String me = body(onHost(t.host(), t.access(), "GET", "/api/v1/tenant/members", null));
        String uid = JsonPath.<List<String>>read(me, "$[?(@.firstName=='Rana')].userId").get(0);
        onHost(t.host(), t.access(), "PUT", "/api/v1/tenant/members/" + uid + "/access", "{\"access\":{\"cases\":\"READ\",\"clients\":\"WRITE\",\"money\":\"READ\"}}").andExpect(status().isOk());
        assertThat(body(onHost(t.host(), sec, "GET", "/api/v1/lawyer/cases/" + k, null).andExpect(status().isOk()))).contains("\"agreedFeeMinor\":100000");
    }
}
