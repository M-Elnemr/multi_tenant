package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.PlatformWhatsApp;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/** A new business proves its WhatsApp number with a four-digit code from the platform number; without that number linked, sign-up goes on unverified and the operators are told. */
class OnboardingPhoneCodeIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired PlatformWhatsApp platform;

    @BeforeEach void clean() { FakeEvolutionApi.reset(); platform.disable(); }
    @AfterEach void after() { platform.disable(); FakeEvolutionApi.reset(); }

    void link() { platform.enable(); FakeEvolutionApi.STATE = "open"; platform.refresh(); }

    String code() {
        var calls = FakeEvolutionApi.CALLS.stream().filter(c -> c.path().equals("/message/sendText/platform-main")).toList();
        Matcher m = Pattern.compile("(\\d{4})(?!\\d)").matcher(calls.get(calls.size() - 1).body().get("text").toString().split("\n")[0]);
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    String wrongCode(String right) { return right.equals("0000") ? "1111" : "0000"; }

    ResultActions send(String phone) throws Exception {
        return mvc.perform(post("/api/v1/onboarding/phone/send").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}"));
    }

    ResultActions create(String phone, String slug, String code, String key) throws Exception {
        String body = "{\"type\":\"LAWYER\",\"name\":\"Test %s\",\"slug\":\"%s\",\"ownerFirstName\":\"Owner\",\"phone\":\"%s\",\"password\":\"s3cretPass!\",\"categories\":[]%s}".formatted(slug, slug, phone, code == null ? "" : ",\"code\":\"" + code + "\"");
        var b = post("/api/v1/onboarding/tenants").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content(body);
        if (key != null) b.header("Idempotency-Key", key);
        return mvc.perform(b);
    }

    String verifiedAt(String phone) {
        return jdbc.sql("SELECT coalesce(phone_verified_at::text, 'no') FROM core.users WHERE phone = :p").param("p", com.platform.shared.PhoneNormalizer.normalize(phone)).query(String.class).single();
    }

    @Test
    void theCodeComesAsAProfessionalWhatsAppMessageFollowedByTheDigitsAlone() throws Exception {
        link();
        int before = FakeEvolutionApi.CALLS.size();
        send(nextPhone()).andExpect(jsonPath("$.verification").value("SENT"));
        var texts = FakeEvolutionApi.CALLS.subList(before, FakeEvolutionApi.CALLS.size()).stream().filter(c -> c.path().equals("/message/sendText/platform-main")).map(c -> c.body().get("text").toString()).toList();
        assertThat(texts).hasSize(2);
        String code = texts.get(1);
        assertThat(code).matches("\\d{4}");                                        // second message: only the digits, so a long-press copies exactly the code
        assertThat(texts.get(0)).contains("```" + code + "```").contains("رمز التحقق").contains("Verification code").contains("10").contains("المنصة");
        assertThat(texts.get(0)).doesNotContain("المستشار");
    }

    @Test
    void aNumberThatAlreadyHasAnAccountGetsNoCodeAndAddsABusinessWithItsPassword() throws Exception {
        link();
        Tenant first = onboard("STORE");   // makes an account with a known password (s3cretPass!)
        int before = FakeEvolutionApi.CALLS.size();
        send(first.phone()).andExpect(status().isOk()).andExpect(jsonPath("$.verification").value("EXISTS"));
        assertThat(FakeEvolutionApi.CALLS.size()).isEqualTo(before);   // no WhatsApp message went out
        // the same person adds a second business: the password proves the number, no code is asked
        create(first.phone(), "lw" + uniq(), null, null).andExpect(status().isCreated());   // the helper signs up with s3cretPass!, the password onboard() used
        // someone else's number with a wrong password is refused
        String slug = "lw" + uniq();
        mvc.perform(post("/api/v1/onboarding/tenants").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"LAWYER\",\"name\":\"Test x\",\"slug\":\"%s\",\"ownerFirstName\":\"Owner\",\"phone\":\"%s\",\"password\":\"wrong-password-1\",\"categories\":[]}".formatted(slug, first.phone())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_EXISTS"));
    }

    @Test
    void forgotPasswordSendsACodeOnWhatsAppAndTheNewPasswordWorksAfterIt() throws Exception {
        link();
        Tenant t = onboard("STORE");
        int before = FakeEvolutionApi.CALLS.size();
        // unknown account: same answer, nothing sent
        mvc.perform(post("/api/v1/auth/forgot-password").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"+201999999991\"}")).andExpect(status().isOk());
        assertThat(FakeEvolutionApi.CALLS.size()).isEqualTo(before);
        mvc.perform(post("/api/v1/auth/forgot-password").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"" + t.phone() + "\"}")).andExpect(status().isOk());
        var texts = FakeEvolutionApi.CALLS.subList(before, FakeEvolutionApi.CALLS.size()).stream().filter(c -> c.path().equals("/message/sendText/platform-main")).map(c -> c.body().get("text").toString()).toList();
        assertThat(texts).hasSize(2);
        String code = texts.get(1);
        mvc.perform(post("/api/v1/auth/forgot-password/reset").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"" + t.phone() + "\",\"code\":\"" + wrongCode(code) + "\",\"newPassword\":\"brandNewPass1\"}")).andExpect(status().is4xxClientError());
        mvc.perform(post("/api/v1/auth/forgot-password/reset").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"" + t.phone() + "\",\"code\":\"" + code + "\",\"newPassword\":\"brandNewPass1\"}")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/login").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"" + t.phone() + "\",\"password\":\"brandNewPass1\"}")).andExpect(status().isOk());
    }

    @Test
    void aSaudiNumberOpensTheBusinessInSaudiRiyals() throws Exception {
        String phone = "+9665" + (10000000 + (int) (Math.random() * 89999999));
        String slug = "sa" + uniq();
        create(phone, slug, null, null).andExpect(status().isCreated());
        assertThat(jdbc.sql("SELECT default_currency || '/' || timezone FROM core.tenants WHERE slug = :s").param("s", slug).query(String.class).single()).isEqualTo("SAR/Asia/Riyadh");
    }

    @Test
    void withoutThePlatformNumberTheCodeStepIsSkippedAndTheAccountIsUnverified() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/onboarding/config").header("Host", "platform.test")).andExpect(jsonPath("$.phoneVerifyEnabled").value(false)).andExpect(jsonPath("$.codeLength").value(4));
        String phone = nextPhone();
        send(phone).andExpect(status().isOk()).andExpect(jsonPath("$.verification").value("UNAVAILABLE"));
        assertThat(FakeEvolutionApi.CALLS.stream().filter(c -> c.path().contains("sendText")).count()).isZero();
        String slug = "lw" + uniq();
        create(phone, slug, null, null).andExpect(status().isCreated());
        assertThat(verifiedAt(phone)).isEqualTo("no");
    }

    @Test
    void operatorsAreToldOnceWhenSignUpRunsWithoutTheCode() throws Exception {
        Tenant seed = onboard("STORE");
        UUID admin = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", admin).update();
        jdbc.sql("DELETE FROM notifications.notifications WHERE notification_type = 'PLATFORM_WHATSAPP_DOWN'").update();
        send(nextPhone()).andExpect(jsonPath("$.verification").value("UNAVAILABLE"));
        send(nextPhone()).andExpect(jsonPath("$.verification").value("UNAVAILABLE"));
        assertThat(jdbc.sql("SELECT count(*) FROM notifications.notifications WHERE notification_type = 'PLATFORM_WHATSAPP_DOWN' AND user_id = :u").param("u", admin).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void aFailedSendAlsoLetsThemIn() throws Exception {
        link();
        FakeEvolutionApi.FAIL_SEND = true;
        String phone = nextPhone();
        send(phone).andExpect(status().isOk()).andExpect(jsonPath("$.verification").value("UNAVAILABLE"));
        // the dead session is retried once after a reconnect request, and from then on sign-up no longer asks for a code it cannot send
        assertThat(FakeEvolutionApi.CALLS.stream().filter(c -> c.path().equals("/instance/restart/platform-main")).count()).isEqualTo(1);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/onboarding/config").header("Host", "platform.test")).andExpect(jsonPath("$.phoneVerifyEnabled").value(false));
        create(phone, "lw" + uniq(), null, null).andExpect(status().isCreated());
        assertThat(verifiedAt(phone)).isEqualTo("no");
    }

    @Test
    void theRightFourDigitCodeCreatesTheAccountAndMarksTheNumberVerified() throws Exception {
        link();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/onboarding/config").header("Host", "platform.test")).andExpect(jsonPath("$.phoneVerifyEnabled").value(true));
        String phone = nextPhone(), slug = "lw" + uniq();
        send(phone).andExpect(jsonPath("$.verification").value("SENT")).andExpect(jsonPath("$.length").value(4)).andExpect(jsonPath("$.resendAfter").value(45));
        String code = code();
        create(phone, slug, null, null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CODE_REQUIRED"));
        create(phone, slug, wrongCode(code), null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_CODE"));
        create(phone, slug, code, null).andExpect(status().isCreated());
        assertThat(verifiedAt(phone)).isNotEqualTo("no");
        // the code works once: it is spent (the number now has an account, so a new business on it needs the password instead)
        assertThat(jdbc.sql("SELECT count(*) FROM core.phone_otps WHERE phone = :p AND purpose = 'ONBOARD' AND used_at IS NOT NULL").param("p", com.platform.shared.PhoneNormalizer.normalize(phone)).query(Long.class).single()).isEqualTo(1L);
    }

    @Test
    void aTakenAddressGivesTheCodeBackAndADoubleTapNeedsNoSecondCode() throws Exception {
        link();
        Tenant existing = onboard("STORE");
        String phone = nextPhone();
        send(phone).andExpect(status().isOk());
        String code = code();
        create(phone, existing.slug(), code, null).andExpect(status().isConflict());   // address taken: the code is not spent
        String slug = "lw" + uniq(), key = UUID.randomUUID().toString();
        create(phone, slug, code, key).andExpect(status().isCreated());
        create(phone, slug, "0000", key).andExpect(status().isCreated()).andExpect(jsonPath("$.replay").value(true));   // same Idempotency-Key: nothing new, no code needed
    }

    @Test
    void fourDigitsAreGuarded() throws Exception {
        link();
        String phone = nextPhone();
        send(phone).andExpect(status().isOk());
        send(phone).andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("RESEND_TOO_SOON"));   // 45 s between codes
        String code = code(), bad = wrongCode(code);
        String slug = "lw" + uniq();
        for (int i = 0; i < 3; i++) create(phone, slug, bad, null).andExpect(status().isBadRequest());
        create(phone, slug, code, null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_CODE"));   // three wrong tries lock that code, even for the right digits
        // ten wrong tries across codes in a day lock the number: no new code and no verification until tomorrow
        String locked = nextPhone(), norm = com.platform.shared.PhoneNormalizer.normalize(locked);
        for (int i = 0; i < 4; i++) jdbc.sql("INSERT INTO core.phone_otps (phone, purpose, code_hash, attempts, expires_at) VALUES (:p, 'ONBOARD', 'x', 3, now() + interval '5 minutes')").param("p", norm).update();
        send(locked).andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("TOO_MANY_ATTEMPTS"));
        create(locked, "lw" + uniq(), "1234", null).andExpect(status().isTooManyRequests());
    }
}
