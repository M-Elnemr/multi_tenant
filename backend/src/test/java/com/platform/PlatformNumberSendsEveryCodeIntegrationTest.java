package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.PlatformWhatsApp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/** Owner rule (2026-12-10): every code and every set of sign-in details leaves from the PLATFORM's WhatsApp number, never from the office's, clinic's or shop's own number. */
class PlatformNumberSendsEveryCodeIntegrationTest extends IntegrationTestBase {
    @Autowired PlatformWhatsApp platform;

    @BeforeEach
    void clean() { FakeAiProvider.reset(); FakeEvolutionApi.reset(); platform.disable(); }

    @AfterEach
    void unlink() { platform.disable(); }   // other tests expect no platform number

    String ok(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    Tenant lawyer() throws Exception {
        String slug = "law" + uniq(), phone = nextPhone();
        String res = mvc.perform(post("/api/v1/onboarding/tenants").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("""
                        {"type":"LAWYER","name":"Ahmed Law","slug":"%s","ownerFirstName":"Ahmed","phone":"%s","password":"s3cretPass!","categories":["criminal","family"]}
                        """.formatted(slug, phone)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Tenant(slug, JsonPath.read(res, "$.host"), phone, JsonPath.read(res, "$.tokens.accessToken"), JsonPath.read(res, "$.tokens.refreshToken"));
    }

    String freeSlot(Tenant t) throws Exception {
        for (int i = 1; i < 10; i++) {
            String d = LocalDate.now(ZoneId.of("Africa/Cairo")).plusDays(i).toString();
            List<String> s = JsonPath.read(ok(onHost(t.host(), null, "GET", "/api/v1/lawyer/public/slots?date=" + d, null).andExpect(status().isOk())), "$");
            if (!s.isEmpty()) return s.get(0);
        }
        throw new AssertionError("no free slot");
    }

    /** What the platform number sent to this number (digits only). */
    String platformTextTo(String digits) {
        return String.join("\n---\n", FakeEvolutionApi.CALLS.stream().filter(c -> c.path().equals("/message/sendText/platform-main") && digits.equals(c.body().get("number"))).map(c -> c.body().get("text").toString()).toList());
    }

    /** Anything sent to this number from a number that is not the platform's. */
    long othersTo(String digits) {
        return FakeEvolutionApi.CALLS.stream().filter(c -> c.path().startsWith("/message/") && !c.path().endsWith("/platform-main") && c.body() != null && digits.equals(String.valueOf(c.body().get("number")))).count();
    }

    @Test
    void bookingCodeNeverGoesToTheOfficesOwnNumberAndWrongTriesCountAcrossFailedBookings() throws Exception {
        Tenant t = lawyer();
        String h = t.host(), a = t.access();
        platform.enable(); FakeEvolutionApi.STATE = "open"; platform.refresh();
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"requireBookingOtp\":true,\"whatsapp\":\"01155554444\"}").andExpect(status().isOk());
        // the office's own numbers (the owner's sign-in phone and the profile WhatsApp) are refused and nothing is sent to them
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings/request-otp", "{\"phone\":\"%s\"}".formatted(t.phone())).andExpect(status().is4xxClientError());
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings/request-otp", "{\"phone\":\"01155554444\"}").andExpect(status().is4xxClientError());
        assertThat(platformTextTo(t.phone().replaceAll("\\D", ""))).isEmpty();
        assertThat(platformTextTo("201155554444")).isEmpty();
        // a client's own number still gets its code
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings/request-otp", "{\"phone\":\"01066668888\"}").andExpect(status().is2xxSuccessful());
        assertThat(platformTextTo("201066668888")).isNotEmpty();
        // wrong codes are counted even though each failed booking rolls back: after 5 the right code no longer works
        String svc = JsonPath.read(ok(onHost(h, null, "GET", "/api/v1/lawyer/public/profile", null)), "$.services[0].id");
        String slot = freeSlot(t);
        Matcher m = Pattern.compile("(\\d{4,6})").matcher(platformTextTo("201066668888"));
        assertThat(m.find()).isTrue();
        String right = m.group(1), wrong = right.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 5; i++)
            onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"serviceId\":\"%s\",\"startsAt\":\"%s\",\"name\":\"سعاد حسن\",\"phone\":\"01066668888\",\"otp\":\"%s\"}".formatted(svc, slot, wrong)).andExpect(status().is4xxClientError());
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"serviceId\":\"%s\",\"startsAt\":\"%s\",\"name\":\"سعاد حسن\",\"phone\":\"01066668888\",\"otp\":\"%s\"}".formatted(svc, slot, right)).andExpect(status().is4xxClientError());
    }

    @Test
    void bookingCodesInviteCodesAndClientSignInDetailsLeaveFromThePlatformNumber() throws Exception {
        Tenant t = lawyer();
        String h = t.host(), a = t.access();
        platform.enable(); FakeEvolutionApi.STATE = "open"; platform.refresh();   // the admin linked the platform number; the office linked nothing

        // a booking code on the office website: sent although the office's own WhatsApp is not linked, and it works
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"requireBookingOtp\":true}").andExpect(status().isOk());
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings/request-otp", "{\"phone\":\"01066667777\"}").andExpect(status().is2xxSuccessful());
        String sent = platformTextTo("201066667777");
        Matcher m = Pattern.compile("(\\d{4,6})").matcher(sent);
        assertThat(m.find()).isTrue();
        String svc = JsonPath.read(ok(onHost(h, null, "GET", "/api/v1/lawyer/public/profile", null)), "$.services[0].id");
        String slot = freeSlot(t);
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"serviceId\":\"%s\",\"startsAt\":\"%s\",\"name\":\"سعاد حسن\",\"phone\":\"01066667777\"}".formatted(svc, slot)).andExpect(status().is4xxClientError());   // no code, no booking
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"serviceId\":\"%s\",\"startsAt\":\"%s\",\"name\":\"سعاد حسن\",\"phone\":\"01066667777\",\"otp\":\"%s\"}".formatted(svc, slot, m.group(1))).andExpect(status().isCreated());
        assertThat(othersTo("201066667777")).isZero();

        // a new team member's activation code
        String member = nextPhone(), memberDigits = member.replaceAll("\\D", "");
        String inv = ok(onHost(h, a, "POST", "/api/v1/tenant/members", "{\"firstName\":\"Reem\",\"phone\":\"%s\",\"access\":{\"clients\":\"READ\"}}".formatted(member)).andExpect(status().isCreated()));
        assertThat((Boolean) JsonPath.read(inv, "$.sentOnWhatsApp")).isTrue();
        assertThat(platformTextTo(memberDigits)).contains((String) JsonPath.read(inv, "$.activationPin"));
        assertThat(othersTo(memberDigits)).isZero();

        // a client's sign-in details for the portal and the app
        String client = nextPhone(), clientDigits = client.replaceAll("\\D", "");
        String c = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"موكل البوابة\",\"phone\":\"%s\"}".formatted(client))), "$.id");
        String access = ok(onHost(h, a, "POST", "/api/v1/lawyer/clients/" + c + "/app-access", "{\"action\":\"ENABLE\"}").andExpect(status().isOk()));
        assertThat((Boolean) JsonPath.read(access, "$.whatsappQueued")).isTrue();
        assertThat(platformTextTo(clientDigits)).contains("كلمة المرور المؤقتة: " + JsonPath.read(access, "$.password"));
        assertThat(othersTo(clientDigits)).isZero();
    }
}
