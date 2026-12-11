package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.PlatformWhatsApp;
import com.platform.commerce.loyaltycard.LoyaltyCardService;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipInputStream;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;

/**
 * The growth tools around the loyalty card: Apple Wallet with the shop's own certificate, invite-a-friend rewards, notifications to a group of members,
 * birthday / win-back / review automations, gift cards, receipts that claim points and the QR waiting line.
 */
class LoyaltyGrowthIntegrationTest extends IntegrationTestBase {
    @Autowired PlatformWhatsApp platform;
    @Autowired LoyaltyCardService cards;
    @Autowired org.springframework.jdbc.core.simple.JdbcClient jdbc;

    @BeforeEach void clean() { FakeEvolutionApi.reset(); platform.disable(); }
    @AfterEach void after() { platform.disable(); FakeEvolutionApi.reset(); }

    String body(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }
    UUID id(Tenant t) { return jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single(); }

    String join(Tenant t, String name, String phone, String extra) throws Exception {
        return body(onHost(t.host(), null, "POST", "/api/v1/shop/loyalty/join", "{\"name\":\"" + name + "\",\"phone\":\"" + phone + "\",\"marketing\":true" + extra + "}").andExpect(status().isOk()));
    }

    // ---- Apple Wallet with the shop's own certificate ------------------------------------------------------------------

    static X509Certificate cert(KeyPair kp, String subject, KeyPair issuer) throws Exception {
        var b = new JcaX509v3CertificateBuilder(new X500Name("CN=Test Issuer"), BigInteger.valueOf(System.nanoTime()), new Date(System.currentTimeMillis() - 60_000),
                new Date(System.currentTimeMillis() + 86_400_000L * 300), new X500Name(subject), kp.getPublic());
        return new JcaX509CertificateConverter().getCertificate(b.build(new JcaContentSignerBuilder("SHA256withRSA").build(issuer.getPrivate())));
    }

    static byte[] p12(String subject, String password) throws Exception {
        var g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        KeyPair kp = g.generateKeyPair();
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(null, null);
        ks.setKeyEntry("pass", kp.getPrivate(), password.toCharArray(), new Certificate[]{cert(kp, subject, kp)});
        var out = new ByteArrayOutputStream();
        ks.store(out, password.toCharArray());
        return out.toByteArray();
    }

    static byte[] wwdr() throws Exception {
        var g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        KeyPair kp = g.generateKeyPair();
        return cert(kp, "CN=Apple Worldwide Developer Relations (test)", kp).getEncoded();
    }

    org.springframework.test.web.servlet.ResultActions uploadApple(Tenant t, byte[] p12, String password, byte[] wwdr) throws Exception {
        var req = multipart("/api/v1/store/loyalty/apple").file(new MockMultipartFile("p12", "pass.p12", "application/x-pkcs12", p12)).param("password", password);
        if (wwdr != null) req.file(new MockMultipartFile("wwdr", "AppleWWDRCAG4.cer", "application/pkix-cert", wwdr));
        req.header("Host", t.host()).header("Authorization", "Bearer " + t.access());
        return mvc.perform(req);
    }

    @Test
    void eachShopConnectsItsOwnAppleCertificateAndItsCardsAreSignedWithIt() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"POINTS\",\"referralReward\":10}").andExpect(status().isOk())
                .andExpect(jsonPath("$.apple").value(false)).andExpect(jsonPath("$.appleKeys.connected").value(false));
        String subject = "UID=pass.shop.test" + uniq() + ",CN=Pass Type ID,OU=TEAM12345,O=Test Shop,C=EG";
        byte[] good = p12(subject, "s3cret");
        uploadApple(t, good, "wrong", wwdr()).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("APPLE_BAD_FILE"));
        uploadApple(t, good, "s3cret", null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("APPLE_WWDR_REQUIRED"));
        uploadApple(t, p12("CN=Just a website,OU=TEAM1", "x"), "x", wwdr()).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("APPLE_NOT_PASS_CERT"));
        uploadApple(t, good, "s3cret", wwdr()).andExpect(status().isOk()).andExpect(jsonPath("$.connected").value(true)).andExpect(jsonPath("$.teamId").value("TEAM12345"));
        onHost(t.host(), null, "GET", "/api/v1/shop/loyalty/program", null).andExpect(jsonPath("$.apple").value(true));

        String card = join(t, "Mona", nextPhone(), "");
        String serial = JsonPath.read(card, "$.serial"), token = JsonPath.read(card, "$.token");
        assertThat((String) JsonPath.read(card, "$.appleUrl")).contains("/api/v1/wallet/cards/" + serial + "/apple");
        byte[] pkpass = mvc.perform(get("/api/v1/wallet/cards/" + serial + "/apple").param("t", token)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        Map<String, byte[]> files = new HashMap<>();
        try (var zip = new ZipInputStream(new ByteArrayInputStream(pkpass))) { for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) files.put(e.getName(), zip.readAllBytes()); }
        String passJson = new String(files.get("pass.json"), java.nio.charset.StandardCharsets.UTF_8);
        assertThat(passJson).contains(subject.substring(4, subject.indexOf(','))).contains("\"teamIdentifier\":\"TEAM12345\"").contains("/loyalty?ref=" + serial.substring(0, 8).toUpperCase());
        assertThat(files).containsKeys("signature", "manifest.json");

        // another shop without a certificate has no Apple button, and removing the certificate hides it again
        Tenant other = onboard("STORE");
        onHost(other.host(), other.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true}").andExpect(status().isOk());
        onHost(other.host(), null, "GET", "/api/v1/shop/loyalty/program", null).andExpect(jsonPath("$.apple").value(false));
        onHost(t.host(), t.access(), "DELETE", "/api/v1/store/loyalty/apple", null).andExpect(status().isOk()).andExpect(jsonPath("$.connected").value(false));
        mvc.perform(get("/api/v1/wallet/cards/" + serial + "/apple").param("t", token)).andExpect(status().isNotFound());
    }

    // ---- invite a friend ------------------------------------------------------------------------------------------------

    @Test
    void bothFriendsGetTheReferralRewardOnceWhenTheInvitedFriendFirstBuys() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"STAMPS\",\"stampsNeeded\":8,\"rewardText\":\"قهوة\",\"referralReward\":2}").andExpect(status().isOk());
        String a = join(t, "Ali", nextPhone(), "");
        String serialA = JsonPath.read(a, "$.serial");
        String ref = serialA.substring(0, 8).toUpperCase();
        assertThat((String) JsonPath.read(a, "$.inviteUrl")).endsWith("/loyalty?ref=" + ref);
        String b = join(t, "Badr", nextPhone(), ",\"ref\":\"" + ref + "\"");
        String serialB = JsonPath.read(b, "$.serial");
        assertThat((Integer) JsonPath.read(b, "$.stamps")).isZero();   // nothing for just signing up
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serialB + "\",\"action\":\"STAMP\"}").andExpect(status().isOk()).andExpect(jsonPath("$.stamps").value(3));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/lookup?code=" + serialA, null).andExpect(jsonPath("$.stamps").value(2)).andExpect(jsonPath("$.history[0].reason").value("REFERRAL"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + serialB + "\",\"action\":\"STAMP\"}").andExpect(status().isOk()).andExpect(jsonPath("$.stamps").value(4));   // once
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/lookup?code=" + serialA, null).andExpect(jsonPath("$.stamps").value(2));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null).andExpect(jsonPath("$.referrals").value(1));
        // a member already in the program cannot be "invited" afterwards
        String phoneC = nextPhone();
        join(t, "Carla", phoneC, "");
        join(t, "Carla", phoneC, ",\"ref\":\"" + ref + "\"");
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/card", null).andExpect(jsonPath("$.referrals").value(1));
    }

    // ---- notifications to a group ---------------------------------------------------------------------------------------

    @Test
    void theShopSendsANotificationToAGroupOfMembersLikeThoseWhoDidNotBuyLastMonth() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true}").andExpect(status().isOk());
        String old = join(t, "Old", nextPhone(), "");
        String fresh = join(t, "Fresh", nextPhone(), "");
        jdbc.sql("UPDATE commerce.loyalty_accounts SET joined_at = now() - interval '45 days' WHERE serial = :s").param("s", UUID.fromString(JsonPath.read(old, "$.serial"))).update();
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=ALL", null).andExpect(jsonPath("$.members").value(2));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=INACTIVE_30", null).andExpect(jsonPath("$.members").value(1)).andExpect(jsonPath("$.pushPriceMinor").value(10));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=NEW_30", null).andExpect(jsonPath("$.members").value(1));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=NOPE", null).andExpect(status().isBadRequest());
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/campaigns", "{\"message\":\"وحشتنا! خصم 15%\",\"target\":\"INACTIVE_30\"}").andExpect(status().isOk()).andExpect(jsonPath("$.audience").value(1));
        mvc.perform(get("/api/v1/wallet/cards/" + JsonPath.read(old, "$.serial")).param("t", (String) JsonPath.read(old, "$.token"))).andExpect(jsonPath("$.message").value("وحشتنا! خصم 15%"));
        mvc.perform(get("/api/v1/wallet/cards/" + JsonPath.read(fresh, "$.serial")).param("t", (String) JsonPath.read(fresh, "$.token"))).andExpect(jsonPath("$.message").value(""));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/campaigns", null).andExpect(jsonPath("$[0].target").value("INACTIVE_30")).andExpect(jsonPath("$[0].kind").value("MANUAL"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/campaigns", "{\"message\":\"VIP only\",\"target\":\"TAG:vip\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NO_MEMBERS"));
    }

    @Test
    void aMemberCanTurnOnBrowserNotificationsOnTheWebCardAndTheShopSeesHowManyCardsReachThatWay() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true}").andExpect(status().isOk());
        String a = join(t, "Web", nextPhone(), "");
        join(t, "Plain", nextPhone(), "");
        String serial = JsonPath.read(a, "$.serial"), token = JsonPath.read(a, "$.token");
        // browser notifications are not set up in tests: the key is not offered and a subscription is refused politely
        mvc.perform(get("/api/v1/wallet/web-push/key")).andExpect(status().isNotFound());
        String sub = "{\"endpoint\":\"https://push.example.com/abc\",\"p256dh\":\"k\",\"auth\":\"a\"}";
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/wallet/cards/" + serial + "/web-push").param("t", token).contentType("application/json").content(sub)).andExpect(status().isNotFound());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/wallet/cards/" + serial + "/web-push").param("t", "wrong").contentType("application/json").content(sub)).andExpect(status().isNotFound());
        // a saved browser counts as a card the shop can reach
        jdbc.sql("INSERT INTO commerce.loyalty_web_push (serial, endpoint, p256dh, auth) VALUES (:s, 'https://push.example.com/abc', 'k', 'a')").param("s", UUID.fromString(serial)).update();
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=ALL", null).andExpect(jsonPath("$.webCards").value(1)).andExpect(jsonPath("$.members").value(2));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/wallet/cards/" + serial + "/web-push").param("t", token).param("endpoint", "https://push.example.com/abc")).andExpect(status().isNoContent());
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/audience?target=ALL", null).andExpect(jsonPath("$.webCards").value(0));
    }

    // ---- automations ------------------------------------------------------------------------------------------------------

    @Test
    void birthdayGiftsWinBackOffersAndReviewRequestsRunByThemselvesOnce() throws Exception {
        Tenant t = onboard("STORE");
        UUID tid = id(t);
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of("Africa/Cairo"));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"reviewAsk\":true}").andExpect(status().isBadRequest());   // no review link yet
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", """
                {"enabled":true,"type":"POINTS","birthdayReward":25,"winbackDays":30,"winbackReward":7,"reviewUrl":"https://g.page/r/test/review","reviewAsk":true,"reviewText":"قيّمنا ⭐"}
                """).andExpect(status().isOk()).andExpect(jsonPath("$.winbackDays").value(30));

        String bday = join(t, "Birthday", nextPhone(), ",\"birthMonth\":" + now.getMonthValue() + ",\"birthDay\":" + now.getDayOfMonth());
        String away = join(t, "Away", nextPhone(), "");
        String buyer = join(t, "Buyer", nextPhone(), "");
        UUID awayS = UUID.fromString(JsonPath.read(away, "$.serial")), buyerS = UUID.fromString(JsonPath.read(buyer, "$.serial")), bdayS = UUID.fromString(JsonPath.read(bday, "$.serial"));
        jdbc.sql("UPDATE commerce.loyalty_accounts SET joined_at = now() - interval '40 days' WHERE serial = :s").param("s", awayS).update();
        onHost(t.host(), t.access(), "POST", "/api/v1/store/loyalty/scan", "{\"code\":\"" + buyerS + "\",\"action\":\"EARN\",\"amount\":100}").andExpect(status().isOk());
        jdbc.sql("UPDATE commerce.loyalty_ledger SET created_at = now() - interval '3 hours' WHERE tenant_id = :t AND reason = 'SCAN'").param("t", tid).update();

        var done = cards.runAutomations(true);
        assertThat(done.get("birthdays")).isEqualTo(1);
        assertThat(done.get("winbacks")).isEqualTo(1);
        assertThat(done.get("reviews")).isEqualTo(1);
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/lookup?code=" + bdayS, null).andExpect(jsonPath("$.points").value(25)).andExpect(jsonPath("$.history[0].reason").value("BIRTHDAY"));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/lookup?code=" + awayS, null).andExpect(jsonPath("$.points").value(7)).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("وحشتنا")));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/lookup?code=" + buyerS, null).andExpect(jsonPath("$.message").value("قيّمنا ⭐")).andExpect(jsonPath("$.reviewUrl").value("https://g.page/r/test/review"));

        var again = cards.runAutomations(true);   // nothing twice
        assertThat(again.get("birthdays") + again.get("winbacks") + again.get("reviews")).isZero();
        onHost(t.host(), t.access(), "GET", "/api/v1/store/loyalty/campaigns", null).andExpect(jsonPath("$.length()").value(3));
        // the member can add a birthday from the card once
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/wallet/cards/" + awayS + "/birthday").param("t", (String) JsonPath.read(away, "$.token"))
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"month\":2,\"day\":30}")).andExpect(status().isOk()).andExpect(jsonPath("$.hasBirthday").value(true));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/wallet/cards/" + awayS + "/birthday").param("t", (String) JsonPath.read(away, "$.token"))
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"month\":3,\"day\":1}")).andExpect(status().isBadRequest());
    }

    // ---- gift cards -------------------------------------------------------------------------------------------------------

    @Test
    void giftCardsAreSoldAtTheCounterOrRequestedOnlineAndSpentAtTheCounterOrAsACoupon() throws Exception {
        Tenant t = onboard("STORE");
        String sold = body(onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards", "{\"amount\":250,\"recipientName\":\"Nour\",\"message\":\"كل سنة وانتي طيبة\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.balanceMinor").value(25000)));
        String code = JsonPath.read(sold, "$.code"), cardUrl = JsonPath.read(sold, "$.cardUrl");
        onHost(t.host(), t.access(), "GET", "/api/v1/store/gift-cards/lookup?code=" + code.toLowerCase(), null).andExpect(jsonPath("$.recipientName").value("Nour"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards/spend", "{\"code\":\"" + code + "\",\"amount\":100}").andExpect(status().isOk()).andExpect(jsonPath("$.balanceMinor").value(15000));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards/spend", "{\"code\":\"" + code + "\",\"amount\":500}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NOT_ENOUGH_BALANCE"));
        String serial = cardUrl.replaceAll(".*s=([0-9a-f-]{36}).*", "$1"), token = cardUrl.replaceAll(".*t=([0-9a-f]+).*", "$1");
        mvc.perform(get("/api/v1/wallet/gifts/" + serial).param("t", "nope")).andExpect(status().isNotFound());
        String coupon = body(mvc.perform(post("/api/v1/wallet/gifts/" + serial + "/coupon").param("t", token).contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"amount\":50}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.balanceMinor").value(10000)));
        String couponCode = JsonPath.read(coupon, "$.couponCode");
        assertThat(jdbc.sql("SELECT value FROM commerce.coupons WHERE code = :c").param("c", couponCode).query(Long.class).single()).isEqualTo(5000L);

        // online: off until the shop allows it, then a request waits for the payment
        onHost(t.host(), null, "POST", "/api/v1/shop/gift-cards/request", "{\"amount\":500,\"buyerName\":\"Sara\",\"buyerPhone\":\"" + nextPhone() + "\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GIFT_OFF"));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"giftOnline\":true,\"giftAmounts\":\"200,500\",\"giftPayNote\":\"InstaPay 0100\"}").andExpect(status().isOk());
        onHost(t.host(), null, "GET", "/api/v1/shop/gift-cards/options", null).andExpect(jsonPath("$.amounts[1]").value(500));
        onHost(t.host(), null, "POST", "/api/v1/shop/gift-cards/request", "{\"amount\":300,\"buyerName\":\"Sara\",\"buyerPhone\":\"" + nextPhone() + "\"}").andExpect(status().isBadRequest());
        String req = body(onHost(t.host(), null, "POST", "/api/v1/shop/gift-cards/request", "{\"amount\":500,\"buyerName\":\"Sara\",\"buyerPhone\":\"" + nextPhone() + "\",\"recipientName\":\"Mai\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING")).andExpect(jsonPath("$.buyerPhone").doesNotExist()));
        String pendingCode = JsonPath.read(req, "$.code");
        String pendingSerial = JsonPath.read(req, "$.serial"), pendingToken = JsonPath.read(req, "$.token");
        mvc.perform(get("/api/v1/wallet/gifts/" + pendingSerial).param("t", pendingToken)).andExpect(jsonPath("$.payNote").value("InstaPay 0100")).andExpect(jsonPath("$.googleUrl").doesNotExist());
        onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards/spend", "{\"code\":\"" + pendingCode + "\",\"amount\":10}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GIFT_PENDING"));
        String list = body(onHost(t.host(), t.access(), "GET", "/api/v1/store/gift-cards?status=PENDING", null).andExpect(jsonPath("$.pending").value(1)));
        String pendingId = JsonPath.read(list, "$.items[0].id");
        onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards/" + pendingId + "/activate", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/gift-cards/" + pendingId + "/void", null).andExpect(status().isOk()).andExpect(jsonPath("$.balanceMinor").value(0));
        onHost(t.host(), t.access(), "GET", "/api/v1/store/gift-cards", null).andExpect(jsonPath("$.soldMinor").value(75000)).andExpect(jsonPath("$.outstandingMinor").value(10000));
        // another shop cannot see or spend them
        Tenant other = onboard("STORE");
        onHost(other.host(), other.access(), "GET", "/api/v1/store/gift-cards/lookup?code=" + code, null).andExpect(status().isNotFound());
    }

    // ---- receipts that claim the points -------------------------------------------------------------------------------------

    @Test
    void aWalkInCustomerScansTheReceiptJoinsAndGetsThePointsOfThatSaleOnce() throws Exception {
        Tenant t = onboard("STORE");
        String branch = JsonPath.read(body(onHost(t.host(), t.access(), "GET", "/api/v1/store/branches", null)), "$[0].id");
        String p = body(onHost(t.host(), t.access(), "POST", "/api/v1/store/products", """
                {"taxonomySlug":"shirts-tops","audience":"ALL","name":"Tee %s","brand":"Acme","description":"Soft cotton","variants":[{"sku":"R-%s","priceMinor":20000,"stock":[{"branchId":"%s","quantity":20}]}]}
                """.formatted(uniq(), uniq(), branch)).andExpect(status().isCreated()));
        String variant = JsonPath.read(p, "$.variants[0].id");
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/loyalty/card", "{\"enabled\":true,\"type\":\"POINTS\",\"earnPercent\":10}").andExpect(status().isOk());
        String sale = body(onHost(t.host(), t.access(), "POST", "/api/v1/store/pos/sales", "{\"items\":[{\"variantId\":\"%s\",\"quantity\":2}],\"paymentMethod\":\"CASH\"}".formatted(variant)).andExpect(status().isCreated()));
        String orderId = JsonPath.read(sale, "$.orderId");
        onHost(t.host(), null, "GET", "/api/v1/shop/receipts/" + orderId, null).andExpect(status().isOk()).andExpect(jsonPath("$.claimable").value(true))
                .andExpect(jsonPath("$.totalMinor").value(40000)).andExpect(jsonPath("$.lines[0].quantity").value(2));
        onHost(t.host(), null, "GET", "/api/v1/shop/receipts/" + UUID.randomUUID(), null).andExpect(status().isNotFound());
        String phone = nextPhone();
        onHost(t.host(), null, "POST", "/api/v1/shop/receipts/" + orderId + "/claim", "{\"name\":\"Walk In\",\"phone\":\"" + phone + "\",\"marketing\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.points").value(40));   // 400 EGP at 10%
        onHost(t.host(), null, "GET", "/api/v1/shop/receipts/" + orderId, null).andExpect(jsonPath("$.claimable").value(false)).andExpect(jsonPath("$.claimed").value(true));
        onHost(t.host(), null, "POST", "/api/v1/shop/receipts/" + orderId + "/claim", "{\"name\":\"Other\",\"phone\":\"" + nextPhone() + "\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("RECEIPT_CLAIMED"));
        // another shop's host cannot open it
        Tenant other = onboard("STORE");
        onHost(other.host(), null, "GET", "/api/v1/shop/receipts/" + orderId, null).andExpect(status().isNotFound());
    }

    // ---- the waiting line ----------------------------------------------------------------------------------------------------

    @Test
    void customersTakeANumberFromTheQrAndStaffCallThemInOrder() throws Exception {
        Tenant t = onboard("STORE");
        onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets", "{\"name\":\"A\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("QUEUE_OFF"));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/queue/settings", "{\"enabled\":true,\"avgMinutes\":15}").andExpect(status().isOk()).andExpect(jsonPath("$.joinUrl").exists());
        String phone = nextPhone();
        String first = body(onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets", "{\"name\":\"Amr\",\"phone\":\"" + phone + "\",\"partySize\":2}").andExpect(status().isOk()).andExpect(jsonPath("$.number").value(1)));
        // the same phone keeps its number
        onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets", "{\"name\":\"Amr\",\"phone\":\"" + phone + "\"}").andExpect(jsonPath("$.number").value(1));
        String second = body(onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets", "{\"name\":\"Hana\"}").andExpect(status().isOk()).andExpect(jsonPath("$.number").value(2))
                .andExpect(jsonPath("$.ahead").value(1)).andExpect(jsonPath("$.estimateMinutes").value(15)));
        onHost(t.host(), null, "GET", "/api/v1/shop/queue", null).andExpect(jsonPath("$.waiting").value(2));
        String id1 = JsonPath.read(first, "$.id"), tok1 = JsonPath.read(first, "$.token");
        String id2 = JsonPath.read(second, "$.id"), tok2 = JsonPath.read(second, "$.token");
        onHost(t.host(), null, "GET", "/api/v1/shop/queue/tickets/" + id1 + "?t=wrong", null).andExpect(status().isNotFound());
        onHost(t.host(), t.access(), "POST", "/api/v1/store/queue/next", null).andExpect(status().isOk()).andExpect(jsonPath("$.nowServing").value(1));
        onHost(t.host(), null, "GET", "/api/v1/shop/queue/tickets/" + id1 + "?t=" + tok1, null).andExpect(jsonPath("$.status").value("CALLED"));
        onHost(t.host(), null, "GET", "/api/v1/shop/queue/tickets/" + id2 + "?t=" + tok2, null).andExpect(jsonPath("$.ahead").value(0)).andExpect(jsonPath("$.nowServing").value(1));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/queue/tickets/" + id1, "{\"status\":\"SERVED\"}").andExpect(status().isOk()).andExpect(jsonPath("$.served").value(1));
        onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets/" + id2 + "/cancel?t=" + tok2, null).andExpect(jsonPath("$.status").value("CANCELLED"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/queue/next", null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("QUEUE_EMPTY"));
        onHost(t.host(), t.access(), "POST", "/api/v1/store/queue/walk-in", "{\"name\":\"Door\"}").andExpect(status().isOk()).andExpect(jsonPath("$.tickets[0].number").value(3));
        onHost(t.host(), t.access(), "PUT", "/api/v1/store/queue/settings", "{\"open\":false}").andExpect(status().isOk());
        onHost(t.host(), null, "POST", "/api/v1/shop/queue/tickets", "{\"name\":\"Late\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("QUEUE_CLOSED"));
    }
}
