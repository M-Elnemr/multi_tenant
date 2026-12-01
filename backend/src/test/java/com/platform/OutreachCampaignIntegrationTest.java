package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.outreach.CampaignRunner;
import com.platform.outreach.ImportTokenService;
import java.time.Clock;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

class OutreachCampaignIntegrationTest extends IntegrationTestBase {
    static final String SECRET = "evolution-test-secret-0123456789";
    static final String API = "/api/v1/platform/outreach";
    @Autowired JdbcClient jdbc;
    @Autowired ImportTokenService tokens;
    @Autowired CampaignRunner runner;

    @BeforeEach void reset() { FakeEvolutionApi.reset(); jdbc.sql("DELETE FROM outreach.settings").update(); noon(); }
    @AfterEach void done() { runner.setClock(Clock.systemUTC()); FakeEvolutionApi.reset(); jdbc.sql("DELETE FROM outreach.settings").update(); }

    /** 12:00 in Cairo: outside the quiet hours whatever the machine's own time is. */
    void noon() { runner.setClock(cairo(12, 0)); }

    /** Today's date at this time in Cairo (the daily counters use the real date, so the pinned clock must be on the same day). */
    static Clock cairo(int hour, int minute) {
        ZoneId z = ZoneId.of("Africa/Cairo");
        return Clock.fixed(java.time.LocalDate.now(z).atTime(hour, minute).atZone(z).toInstant(), z);
    }

    String admin() throws Exception {
        Tenant seed = onboard("STORE");
        UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    long channel(String admin, String types) throws Exception {
        long id = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/channels", "{\"name\":\"n-%s\",\"types\":%s}".formatted(uniq(), types)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        FakeEvolutionApi.STATE = "open";
        onHost("platform.test", admin, "GET", API + "/channels/" + id, null).andExpect(jsonPath("$.status").value("CONNECTED"));
        return id;
    }

    static int PH = 0;
    String phone() { return "010" + String.format("%08d", (System.nanoTime() / 11 + (++PH) * 7919L) % 100_000_000L); }

    /** Imports businesses (name, category, phone) and returns their ids in order. */
    List<Long> prospects(String tag, String... rows) throws Exception {
        String key = (String) tokens.create("t").get("token");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < rows.length; i += 3) sb.append(i > 0 ? "," : "").append("{\"externalRef\":\"%s-%d\",\"name\":\"%s %s\",\"category\":\"%s\",\"phones\":[%s],\"city\":\"الزقازيق\"}".formatted(tag, i, rows[i], tag, rows[i + 1], rows[i + 2] == null ? "" : "\"" + rows[i + 2] + "\""));
        mvc.perform(post(API + "/import/batch").header("X-Outreach-Token", key).contentType(MediaType.APPLICATION_JSON).content("{\"tool\":\"CSV\",\"sourceKind\":\"T\",\"runId\":\"c-" + tag + "\",\"rows\":[" + sb + "]}")).andExpect(status().isOk());
        return jdbc.sql("SELECT id FROM outreach.prospects WHERE name LIKE :n ORDER BY id").param("n", "% " + tag).query(Long.class).list();
    }

    long start(String admin, long channel, List<Long> ids, String template) throws Exception {
        return ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/campaigns", "{\"channelId\":%d,\"ids\":%s,\"template\":\"%s\"}".formatted(channel, ids, template)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
    }

    void drain(long campaign) { for (int i = 0; i < 30; i++) runner.step(campaign); }

    long sends() { return FakeEvolutionApi.CALLS.stream().filter(c -> c.path().startsWith("/message/sendText/outreach-")).count(); }

    @Test
    void channelNeedsTypesAndOnlyAdminsUseIt() throws Exception {
        String admin = admin();
        onHost("platform.test", admin, "POST", API + "/channels", "{\"name\":\"x\",\"types\":[]}").andExpect(status().isBadRequest());
        onHost("platform.test", admin, "POST", API + "/channels", "{\"name\":\"x\",\"types\":[\"BOGUS\"]}").andExpect(status().isBadRequest());
        onHost("platform.test", onboard("STORE").access(), "GET", API + "/channels", null).andExpect(status().isForbidden());
        long id = channel(admin, "[\"LAWYER\",\"CLINIC\"]");
        onHost("platform.test", admin, "PATCH", API + "/channels/" + id, "{\"types\":[\"LAWYER\"]}").andExpect(jsonPath("$.types[0]").value("LAWYER")).andExpect(jsonPath("$.types.length()").value(1));
        onHost("platform.test", admin, "PATCH", API + "/channels/" + id, "{\"types\":[]}").andExpect(status().isBadRequest());
    }

    @Test
    void previewSkipsWhoCannotBeMessagedAndSendsOneAdPerNumberEver() throws Exception {
        String admin = admin(), tag = uniq();
        long ch = channel(admin, "[\"CLINIC\"]");
        String a = phone(), b = phone(), c = phone(), d = phone();
        List<Long> ids = prospects(tag, "عيادة أ", "clinic", a, "عيادة ب", "clinic", b, "عيادة بلا رقم", "clinic", null, "مكتب محاماة", "محامي", c, "عيادة سبق", "clinic", d);
        jdbc.sql("INSERT INTO outreach.suppression (phone_norm, reason) VALUES (:p, 'SENT')").param("p", "+2" + d).update();   // already messaged before
        String tpl = "أهلاً {name|يا دكتور} في {city}: جرّب منصتنا مجاناً https://elmanassa.shop/register?type=CLINIC";

        onHost("platform.test", admin, "POST", API + "/campaigns/preview", "{\"channelId\":%d,\"ids\":%s,\"template\":\"%s\"}".formatted(ch, ids, tpl))
                .andExpect(jsonPath("$.selected").value(5)).andExpect(jsonPath("$.eligible").value(2)).andExpect(jsonPath("$.skipped.NO_MOBILE").value(1)).andExpect(jsonPath("$.skipped.TYPE_MISMATCH").value(1))
                .andExpect(jsonPath("$.skipped.ALREADY_MESSAGED").value(1)).andExpect(jsonPath("$.samples.length()").value(2));
        assertThat(sends()).isZero();   // a preview sends nothing
        onHost("platform.test", admin, "POST", API + "/campaigns/preview", "{\"channelId\":%d,\"ids\":%s,\"template\":\"أهلاً {nope}\"}".formatted(ch, ids)).andExpect(status().isBadRequest());

        long camp = start(admin, ch, ids, tpl);
        assertThat(sends()).isZero();   // starting only queues: the runner sends at its own human pace
        drain(camp);
        assertThat(sends()).isEqualTo(2);
        var sent = FakeEvolutionApi.CALLS.stream().filter(x -> x.path().contains("sendText/outreach-")).toList();
        assertThat(sent.get(0).body().get("text").toString()).contains(MessageTemplate_OPT_OUT).contains("الزقازيق");
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.suppression WHERE phone_norm IN (:a, :b) AND reason = 'SENT'").param("a", "+2" + a).param("b", "+2" + b).query(Long.class).single()).isEqualTo(2);
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.status").value("COMPLETED")).andExpect(jsonPath("$.sent").value(2));
        // the sends opened conversations for the replies
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.conversations WHERE channel_id = :c").param("c", ch).query(Long.class).single()).isEqualTo(2);

        // a second campaign to the same businesses: nobody is eligible, nothing is sent
        long before = sends();
        onHost("platform.test", admin, "POST", API + "/campaigns", "{\"channelId\":%d,\"ids\":%s,\"template\":\"%s\"}".formatted(ch, ids, tpl)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NO_ELIGIBLE"));
        assertThat(sends()).isEqualTo(before);
        // and the groups show them as messaged
        onHost("platform.test", admin, "GET", API + "/prospects?q=" + tag + "&messaged=true", null).andExpect(jsonPath("$.meta.total").value(3));
    }

    static final String MessageTemplate_OPT_OUT = com.platform.outreach.MessageTemplate.OPT_OUT;

    @Test
    void twoWorkersRacingForTheLastRecipientSendOnce() throws Exception {
        String admin = admin(), tag = uniq();
        long ch = channel(admin, "[\"CLINIC\"]");
        List<Long> ids = prospects(tag, "عيادة وحيدة", "clinic", phone());
        long camp = start(admin, ch, ids, "أهلاً {name}");
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger errors = new AtomicInteger();
        Runnable r = () -> { try { go.await(); runner.step(camp); } catch (Exception e) { errors.incrementAndGet(); } };
        Thread t1 = new Thread(r), t2 = new Thread(r);
        t1.start(); t2.start(); go.countDown(); t1.join(); t2.join();
        assertThat(sends()).isEqualTo(1);
        assertThat(errors.get()).isZero();
    }

    @Test
    void threeFailuresInARowPauseAndAFailedNumberIsReleased() throws Exception {
        String admin = admin(), tag = uniq();
        long ch = channel(admin, "[\"CLINIC\"]");
        String p1 = phone();
        List<Long> ids = prospects(tag, "عيادة 1", "clinic", p1, "عيادة 2", "clinic", phone(), "عيادة 3", "clinic", phone(), "عيادة 4", "clinic", phone());
        long camp = start(admin, ch, ids, "أهلاً {name}");
        FakeEvolutionApi.FAIL_SEND = true;
        drain(camp);
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.status").value("PAUSED")).andExpect(jsonPath("$.failed").value(3));
        // a failed send was not delivered, so the number is NOT counted as messaged
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.suppression WHERE phone_norm = :p").param("p", "+2" + p1).query(Long.class).single()).isZero();
        // resume once the problem is gone: the rest goes out
        FakeEvolutionApi.FAIL_SEND = false;
        onHost("platform.test", admin, "POST", API + "/campaigns/" + camp + "/resume", null).andExpect(jsonPath("$.status").value("RUNNING"));
        drain(camp);
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.status").value("COMPLETED")).andExpect(jsonPath("$.sent").value(1));
    }

    @Test
    void quietHoursDailyLimitKillSwitchAndCancel() throws Exception {
        String admin = admin(), tag = uniq();
        long ch = channel(admin, "[\"CLINIC\"]");
        List<Long> ids = prospects(tag, "عيادة 1", "clinic", phone(), "عيادة 2", "clinic", phone(), "عيادة 3", "clinic", phone());
        long camp = start(admin, ch, ids, "أهلاً {name}");

        runner.setClock(cairo(23, 30));
        runner.step(camp);
        assertThat(sends()).isZero();
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Quiet hours")));

        noon();
        onHost("platform.test", admin, "PATCH", API + "/channels/" + ch, "{\"dailyCap\":1}").andExpect(status().isOk());
        runner.step(camp); runner.step(camp);
        assertThat(sends()).isEqualTo(1);   // the second waits for tomorrow
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Daily limit")));

        onHost("platform.test", admin, "POST", API + "/kill-switch", "{\"on\":true}").andExpect(jsonPath("$.on").value(true));
        onHost("platform.test", admin, "GET", API + "/campaigns/" + camp, null).andExpect(jsonPath("$.status").value("PAUSED"));
        onHost("platform.test", admin, "POST", API + "/campaigns/" + camp + "/resume", null).andExpect(status().isConflict());
        onHost("platform.test", admin, "POST", API + "/kill-switch", "{\"on\":false}").andExpect(jsonPath("$.on").value(false));

        // cancel releases the waiting numbers: they are not marked as messaged
        onHost("platform.test", admin, "POST", API + "/campaigns/" + camp + "/cancel", null).andExpect(jsonPath("$.status").value("CANCELLED"));
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.suppression s JOIN outreach.prospects p ON p.phone_norm = s.phone_norm WHERE p.name LIKE :n").param("n", "% " + tag).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void repliesLandInTheInboxAndStopBlocksTheNumberForever() throws Exception {
        String admin = admin(), tag = uniq();
        long ch = channel(admin, "[\"CLINIC\"]");
        String p1 = phone(), p2 = phone(), p3 = phone();
        List<Long> ids = prospects(tag, "عيادة 1", "clinic", p1, "عيادة 2", "clinic", p2, "عيادة 3", "clinic", p3);
        long camp = start(admin, ch, ids.subList(0, 2), "أهلاً {name}");
        runner.step(camp);   // one is sent, one still waits
        String inst = "outreach-" + ch;

        webhook(inst, "+2" + p1, "A1", "ازاي أسجل؟");
        assertThat(jdbc.sql("SELECT unread FROM outreach.conversations WHERE channel_id = :c AND external_id = :e").param("c", ch).param("e", "2" + p1).query(Integer.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("SELECT status FROM outreach.prospects WHERE phone_norm = :p").param("p", "+2" + p1).query(String.class).single()).isEqualTo("REPLIED");
        webhook(inst, "+2" + p1, "A1", "ازاي أسجل؟");   // delivered twice: stored once
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.messages m JOIN outreach.conversations c ON c.id = m.conversation_id WHERE c.channel_id = :c AND m.direction = 'IN'").param("c", ch).query(Long.class).single()).isEqualTo(1);

        // the second business, still waiting, says stop: never messaged, now or in any later campaign
        webhook(inst, "+2" + p2, "B1", "إيقاف");
        assertThat(jdbc.sql("SELECT reason FROM outreach.suppression WHERE phone_norm = :p").param("p", "+2" + p2).query(String.class).single()).isEqualTo("OPT_OUT");
        long before = sends();
        runner.step(camp);
        runner.step(camp);
        assertThat(jdbc.sql("SELECT status || ':' || skip_reason FROM outreach.campaign_recipients WHERE campaign_id = :c AND phone_norm = :p").param("c", camp).param("p", "+2" + p2).query(String.class).single()).isEqualTo("SKIPPED:OPTED_OUT");
        assertThat(sends() - before).isZero();   // the runner sent that number nothing (the stop confirmation went out with the webhook)
        assertThat(FakeEvolutionApi.CALLS.get(FakeEvolutionApi.CALLS.size() - 1).body().get("text").toString()).contains("تم إيقاف");
        onHost("platform.test", admin, "POST", API + "/campaigns/preview", "{\"channelId\":%d,\"ids\":[%d],\"template\":\"أهلاً\"}".formatted(ch, ids.get(1))).andExpect(jsonPath("$.skipped.OPTED_OUT").value(1));

        // a sentence that merely contains the word is a normal message, not a stop
        webhook(inst, "+2" + p3, "C1", "ممكن توقف شوية وتقولي السعر؟");
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.suppression WHERE phone_norm = :p").param("p", "+2" + p3).query(Long.class).single()).isZero();
    }

    void webhook(String instance, String phone, String id, String text) throws Exception {
        String raw = "{\"event\":\"messages.upsert\",\"instance\":\"%s\",\"data\":{\"key\":{\"remoteJid\":\"%s@s.whatsapp.net\",\"fromMe\":false,\"id\":\"%s\"},\"pushName\":\"Dr\",\"message\":{\"conversation\":\"%s\"}}}".formatted(instance, phone.replace("+", ""), id, text);
        mvc.perform(post("/api/v1/chat/evolution/webhook/" + SECRET).header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content(raw)).andExpect(status().isOk());
    }
}
