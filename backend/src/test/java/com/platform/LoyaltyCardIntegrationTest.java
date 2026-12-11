package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.PlatformWhatsApp;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/** The shop's loyalty card: joining from the QR page, the staff scanner (stamps, points, rewards), the shop's notifications and Apple Wallet's web service. */
class LoyaltyCardIntegrationTest extends IntegrationTestBase {
    @Autowired PlatformWhatsApp platform;

    @BeforeEach void clean() { FakeEvolutionApi.reset(); platform.disable(); }
    @AfterEach void after() { platform.disable(); FakeEvolutionApi.reset(); }

    String body(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    @Test
    void aStampCardFillsUpByScanningAndGivesItsReward() throws Exception {
        Tenant t = onboard("STORE");
        // the program is off until the owner switches it on
        onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Mona\",\"phone\":\"" + nextPhone() + "\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("LOYALTY_OFF"));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"STAMPS\",\"stampsNeeded\":3}").andExpect(status().isBadRequest());   // a stamp card needs its reward
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"STAMPS\",\"stampsNeeded\":3,\"rewardText\":\"قهوة مجانية\",\"cardColor\":\"#112233\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.type").value("STAMPS")).andExpect(jsonPath("$.color").value("#112233")).andExpect(jsonPath("$.joinUrl").exists());
        onHost(t.host(), null, "GET", "/api/v1/shop/loyalty/program", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.rewardText").value("قهوة مجانية")).andExpect(jsonPath("$.codeRequired").value(false)).andExpect(jsonPath("$.apple").value(false));

        String phone = nextPhone();
        String card = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Mona\",\"phone\":\"" + phone + "\",\"marketing\":true}").andExpect(status().isOk()));
        String serial = JsonPath.read(card, "$.serial"), token = JsonPath.read(card, "$.token");
        assertThat((Integer) JsonPath.read(card, "$.stamps")).isZero();
        assertThat((String) JsonPath.read(card, "$.cardUrl")).contains("/loyalty/card?s=" + serial);
        // joining again gives the same card
        String again = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"\",\"phone\":\"" + phone + "\"}"));
        assertThat((String) JsonPath.read(again, "$.serial")).isEqualTo(serial);
        assertThat((String) JsonPath.read(again, "$.name")).isEqualTo("Mona");

        // the card link only works with its secret
        mvc.perform(get("/api/v1/wallet/cards/" + serial).param("t", "wrong")).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/wallet/cards/" + serial).param("t", token)).andExpect(status().isOk()).andExpect(jsonPath("$.stampsNeeded").value(3));

        // staff scan the QR (the serial): the reward is refused until the card is full
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"REWARD\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NOT_ENOUGH_STAMPS"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"STAMP\",\"count\":2}").andExpect(status().isOk()).andExpect(jsonPath("$.stamps").value(2)).andExpect(jsonPath("$.rewardReady").value(false));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + phone + "\",\"action\":\"STAMP\"}").andExpect(status().isOk()).andExpect(jsonPath("$.stamps").value(3)).andExpect(jsonPath("$.rewardReady").value(true));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"REWARD\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.stamps").value(0)).andExpect(jsonPath("$.rewardsEarned").value(1)).andExpect(jsonPath("$.history[0].reason").value("REWARD"));

        // another shop cannot scan this card
        Tenant other = onboard("STORE");
        onHost(other.host(), other.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true}").andExpect(status().isOk());
        onHost(other.host(), other.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"STAMP\"}").andExpect(status().isNotFound());

        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/members", null).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].name").value("Mona"));
    }

    @Test
    void joiningNeedsTheWhatsAppCodeWhenThePlatformNumberIsLinkedAndPointsAreEarnedAtTheCounter() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"POINTS\",\"earnPercent\":5,\"minRedeem\":20,\"welcomePoints\":15}").andExpect(status().isOk());
        platform.enable(); FakeEvolutionApi.STATE = "open"; platform.refresh();
        String phone = nextPhone();
        int before = FakeEvolutionApi.CALLS.size();
        onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join/code", "{\"phone\":\"" + phone + "\"}").andExpect(status().isOk()).andExpect(jsonPath("$.codeSent").value(true));
        var texts = FakeEvolutionApi.CALLS.subList(before, FakeEvolutionApi.CALLS.size()).stream().filter(c -> c.path().equals("/message/sendText/platform-main")).map(c -> c.body().get("text").toString()).toList();
        assertThat(texts).hasSize(1);   // one message, from the platform number
        var m = Pattern.compile("```(\\d{6})```").matcher(texts.get(0));
        assertThat(m.find()).isTrue();
        String code = m.group(1);
        onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Ali\",\"phone\":\"" + phone + "\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CODE_REQUIRED"));
        onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Ali\",\"phone\":\"" + phone + "\",\"code\":\"" + (code.equals("000000") ? "111111" : "000000") + "\"}").andExpect(status().isBadRequest());
        String card = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Ali\",\"phone\":\"" + phone + "\",\"code\":\"" + code + "\"}").andExpect(status().isOk()));
        assertThat((Integer) JsonPath.read(card, "$.points")).isEqualTo(15);   // welcome points, once
        String serial = JsonPath.read(card, "$.serial");

        // 200 EGP at 5% = 10 points; spending needs the minimum
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"EARN\",\"amount\":200}").andExpect(status().isOk()).andExpect(jsonPath("$.points").value(25));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"REDEEM\",\"points\":5}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BELOW_MINIMUM"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"REDEEM\",\"points\":20}").andExpect(status().isOk()).andExpect(jsonPath("$.points").value(5));
    }

    @Test
    void theShopsNotificationReachesTheCardsOfMembersWhoAgreedAndIsChargedOnlyForCardsReached() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true}").andExpect(status().isOk());
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/campaigns", "{\"message\":\"خصم 20% اليوم\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NO_MEMBERS"));
        String yes = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Yes\",\"phone\":\"" + nextPhone() + "\",\"marketing\":true}"));
        String no = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"No\",\"phone\":\"" + nextPhone() + "\",\"marketing\":false}"));
        long balance = ((Number) JsonPath.read(body(onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null)), "$.balanceMinor")).longValue();
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/campaigns", "{\"message\":\"خصم 20% اليوم\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.audience").value(1)).andExpect(jsonPath("$.chargedMinor").value(0));   // no wallet card yet: nothing reached, nothing charged
        assertThat(((Number) JsonPath.read(body(onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null)), "$.balanceMinor")).longValue()).isEqualTo(balance);
        mvc.perform(get("/api/v1/wallet/cards/" + JsonPath.read(yes, "$.serial")).param("t", (String) JsonPath.read(yes, "$.token"))).andExpect(jsonPath("$.message").value("خصم 20% اليوم"));
        mvc.perform(get("/api/v1/wallet/cards/" + JsonPath.read(no, "$.serial")).param("t", (String) JsonPath.read(no, "$.token"))).andExpect(jsonPath("$.message").value(""));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/campaigns", null).andExpect(jsonPath("$[0].audience").value(1));
        // the member can stop the notifications from the card
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/wallet/cards/" + JsonPath.read(yes, "$.serial") + "/marketing").param("t", (String) JsonPath.read(yes, "$.token"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"ok\":false}")).andExpect(status().isOk()).andExpect(jsonPath("$.marketing").value(false));
    }

    @Test
    void appleWalletWebServiceRegistersDevicesOnlyWithTheCardsTokenAndListsChangedCards() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"STAMPS\",\"rewardText\":\"gift\"}").andExpect(status().isOk());
        String card = body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"Sara\",\"phone\":\"" + nextPhone() + "\",\"marketing\":true}"));
        String serial = JsonPath.read(card, "$.serial"), token = JsonPath.read(card, "$.token");
        String reg = "/api/v1/wallet/apple/v1/devices/dev-1/registrations/pass.test/" + serial;
        mvc.perform(post(reg).header("Authorization", "ApplePass wrong").contentType(MediaType.APPLICATION_JSON).content("{\"pushToken\":\"abc\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post(reg).header("Authorization", "ApplePass " + token).contentType(MediaType.APPLICATION_JSON).content("{\"pushToken\":\"abc\"}")).andExpect(status().isCreated());
        mvc.perform(post(reg).header("Authorization", "ApplePass " + token).contentType(MediaType.APPLICATION_JSON).content("{\"pushToken\":\"abc\"}")).andExpect(status().isOk());
        String list = body(mvc.perform(get("/api/v1/wallet/apple/v1/devices/dev-1/registrations/pass.test")).andExpect(status().isOk()));
        assertThat((java.util.List<String>) JsonPath.read(list, "$.serialNumbers")).containsExactly(serial);
        String tag = JsonPath.read(list, "$.lastUpdated");
        mvc.perform(get("/api/v1/wallet/apple/v1/devices/dev-1/registrations/pass.test").param("passesUpdatedSince", tag)).andExpect(status().isNoContent());
        // a scan changes the card: it is listed again
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serial + "\",\"action\":\"STAMP\"}").andExpect(status().isOk());
        Thread.sleep(300);
        mvc.perform(get("/api/v1/wallet/apple/v1/devices/dev-1/registrations/pass.test").param("passesUpdatedSince", tag)).andExpect(status().isOk()).andExpect(jsonPath("$.serialNumbers[0]").value(serial));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null).andExpect(jsonPath("$.appleCards").value(1));
        // the pass itself is not served while Apple Wallet is not configured
        mvc.perform(get("/api/v1/wallet/cards/" + serial + "/apple").param("t", token)).andExpect(status().isNotFound());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(reg).header("Authorization", "ApplePass " + token)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/wallet/apple/v1/devices/dev-1/registrations/pass.test")).andExpect(status().isNoContent());
    }

    @Test
    void theCardLogoIsAPictureEvenWithoutAShopLogo() throws Exception {
        Tenant t = onboard("STORE");
        String id = JsonPath.read(body(onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null)), "$.logoUrl");
        String path = id.substring(id.indexOf("/api/v1/wallet/logos/"));
        byte[] png = mvc.perform(get(path)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertThat(javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(png)).getWidth()).isEqualTo(660);
    }
}
