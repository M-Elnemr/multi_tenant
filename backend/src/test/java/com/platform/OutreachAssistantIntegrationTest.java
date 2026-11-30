package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.AiProvider;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

class OutreachAssistantIntegrationTest extends IntegrationTestBase {
    static final String SECRET = "evolution-test-secret-0123456789", API = "/api/v1/platform/outreach";
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.outreach.OutreachAssistant assistant;

    @BeforeEach void reset() { FakeEvolutionApi.reset(); FakeAiProvider.reset(); }
    @AfterEach void done() { FakeEvolutionApi.reset(); FakeAiProvider.reset(); }

    String admin() throws Exception {
        Tenant seed = onboard("STORE");
        UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    long channel(String admin, String types, String mode) throws Exception {
        long id = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/channels", "{\"name\":\"n-%s\",\"types\":%s}".formatted(uniq(), types)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        FakeEvolutionApi.STATE = "open";
        onHost("platform.test", admin, "GET", API + "/channels/" + id, null).andExpect(jsonPath("$.status").value("CONNECTED"));
        onHost("platform.test", admin, "PATCH", API + "/channels/" + id, "{\"replyMode\":\"" + mode + "\"}").andExpect(status().isOk());
        return id;
    }

    void inbound(long ch, String phone, String id, String text) throws Exception {
        String raw = "{\"event\":\"messages.upsert\",\"instance\":\"outreach-%d\",\"data\":{\"key\":{\"remoteJid\":\"%s@s.whatsapp.net\",\"fromMe\":false,\"id\":\"%s\"},\"pushName\":\"Lawyer\",\"message\":{\"conversation\":\"%s\"}}}".formatted(ch, phone, id, text);
        mvc.perform(post("/api/v1/chat/evolution/webhook/" + SECRET).header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content(raw)).andExpect(status().isOk());
    }

    static int N = 0;
    String phone() { return "2010" + String.format("%08d", (System.nanoTime() / 13 + (++N) * 7907L) % 100_000_000L); }

    List<String> sentTo(String phone) {
        return FakeEvolutionApi.CALLS.stream().filter(c -> c.path().startsWith("/message/sendText/outreach-") && phone.equals(c.body().get("number"))).map(c -> c.body().get("text").toString()).toList();
    }

    long conv(long ch, String phone) { return jdbc.sql("SELECT id FROM outreach.conversations WHERE channel_id = :c AND external_id = :e").param("c", ch).param("e", phone).query(Long.class).single(); }

    @Test
    void lawyersNumberPromptHoldsOnlyLawyerKnowledgeAndGuardsRewriteThenHandOver() throws Exception {
        String admin = admin();
        long ch = channel(admin, "[\"LAWYER\"]", "AI");
        String ph = phone(), mark = "M" + uniq();
        // a good answer is sent as is
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark, t -> AiProvider.Turn.model("أهلاً بحضرتك 🌷 التسجيل مجاني: " + assistant.registerLink("LAWYER"))));
        inbound(ch, ph, "I1", "ممكن تفاصيل؟ " + mark);
        assertThat(sentTo(ph)).hasSize(1).first().asString().contains("/register?type=LAWYER");
        String system = FakeAiProvider.lastSystem;
        assertThat(system).contains("المستشار").contains("250").doesNotContain("العيادات").doesNotContain("البائع الذكي").doesNotContain("مخزون");   // no other type's knowledge reaches the model
        assertThat(jdbc.sql("SELECT handler FROM outreach.conversations WHERE id = :c").param("c", conv(ch, ph)).query(String.class).single()).isEqualTo("AI");

        // a wrong answer (mentions clinics) is rewritten once, and the rewrite is what is sent
        String mark2 = "M" + uniq();
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark2, t -> AiProvider.Turn.model("بنخدم المحامين والعيادات كمان")));
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark2, t -> AiProvider.Turn.model("بنخدم المحامين وبس، والاستضافة 250 جنيه في الشهر بعد أول شهر مجاني")));
        inbound(ch, ph, "I2", "بتخدموا مين؟ " + mark2);
        assertThat(sentTo(ph).get(1)).contains("250").doesNotContain("عيادات");

        // an invented price twice in a row: the fixed answer goes out, a person takes over and the chat is tagged
        String mark3 = "M" + uniq();
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark3, t -> AiProvider.Turn.model("الاشتراك 99 جنيه بس")));
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark3, t -> AiProvider.Turn.model("خصم خاص 120 جنيه")));
        inbound(ch, ph, "I3", "بكام؟ " + mark3);
        assertThat(sentTo(ph).get(2)).isEqualTo(com.platform.outreach.OutreachAssistant.FALLBACK);
        long c = conv(ch, ph);
        assertThat(jdbc.sql("SELECT handler || ':' || needs_human FROM outreach.conversations WHERE id = :c").param("c", c).query(String.class).single()).isEqualTo("HUMAN:true");
        assertThat(jdbc.sql("SELECT count(*) FROM outreach.conversation_tags ct JOIN outreach.tags t ON t.id = ct.tag_id WHERE ct.conversation_id = :c AND t.name = 'يحتاج رد بشري'").param("c", c).query(Long.class).single()).isEqualTo(1);

        // while a person is in charge the assistant stays silent
        inbound(ch, ph, "I4", "ألو؟");
        assertThat(sentTo(ph)).hasSize(3);

        // the admin replies from the inbox, then hands back
        onHost("platform.test", admin, "POST", API + "/inbox/" + c + "/reply", "{\"text\":\"أهلاً، معاك محمد من الفريق\"}").andExpect(status().isOk()).andExpect(jsonPath("$.handler").value("HUMAN")).andExpect(jsonPath("$.needsHuman").value(false));
        assertThat(sentTo(ph)).hasSize(4);
        onHost("platform.test", admin, "POST", API + "/inbox/" + c + "/handback", null).andExpect(jsonPath("$.handler").value("AI"));
    }

    @Test
    void freeBotAnswersFromThePriceTableAndLinksOnlyItsOwnTypes() throws Exception {
        String admin = admin();
        long ch = channel(admin, "[\"LAWYER\"]", "BOT");
        String ph = phone();
        inbound(ch, ph, "B1", "السلام عليكم");
        assertThat(sentTo(ph).get(0)).contains("اختار رقم");
        inbound(ch, ph, "B2", "2");
        assertThat(sentTo(ph).get(1)).contains("250").doesNotContain("متجر");
        inbound(ch, ph, "B3", "٣");   // Arabic digit
        assertThat(sentTo(ph).get(2)).contains("type=LAWYER").doesNotContain("CLINIC").doesNotContain("STORE");
        inbound(ch, ph, "B4", "4");
        assertThat(jdbc.sql("SELECT handler FROM outreach.conversations WHERE id = :c").param("c", conv(ch, ph)).query(String.class).single()).isEqualTo("HUMAN");
        // no AI call was made for any of it
        assertThat(FakeAiProvider.lastSystem).isEmpty();
    }

    @Test
    void editingThePriceTableChangesWhatIsAllowed() throws Exception {
        String admin = admin();
        long ch = channel(admin, "[\"CLINIC\"]", "AI");
        String ph = phone(), mark = "M" + uniq();
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark, t -> AiProvider.Turn.model("الاستضافة 199 جنيه في الشهر")));
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark, t -> AiProvider.Turn.model("الاستضافة 199 جنيه في الشهر")));
        inbound(ch, ph, "P1", "بكام؟ " + mark);
        assertThat(sentTo(ph).get(0)).isEqualTo(com.platform.outreach.OutreachAssistant.FALLBACK);   // 199 is not in the table
        long price = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/knowledge/prices", "{\"type\":\"CLINIC\",\"label\":\"عرض خاص للاستضافة\",\"amount\":199,\"unit\":\"جنيه\",\"note\":\"في الشهر\"}").andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        String ph2 = phone(), mark2 = "M" + uniq();
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only(mark2, t -> AiProvider.Turn.model("الاستضافة 199 جنيه في الشهر")));
        inbound(ch, ph2, "P2", "بكام؟ " + mark2);
        assertThat(sentTo(ph2).get(0)).contains("199");
        // the test box shows the same guarded answer without sending anything
        FakeAiProvider.SCRIPT.add(FakeAiProvider.only("TESTBOX", t -> AiProvider.Turn.model("تمام")));
        onHost("platform.test", admin, "POST", API + "/assistant/test", "{\"types\":[\"CLINIC\"],\"text\":\"TESTBOX\"}").andExpect(jsonPath("$.text").value("تمام"));
        onHost("platform.test", admin, "DELETE", API + "/knowledge/prices/" + price, null).andExpect(status().isOk());
    }

    @Test
    void inboxFiltersByPlatformTypeTagAndUnread() throws Exception {
        String admin = admin();
        long lawyers = channel(admin, "[\"LAWYER\"]", "OFF"), clinics = channel(admin, "[\"CLINIC\"]", "OFF");
        String p1 = phone(), p2 = phone();
        inbound(lawyers, p1, "F1", "مرحبا");
        inbound(clinics, p2, "F2", "أهلاً");
        long c1 = conv(lawyers, p1);
        onHost("platform.test", admin, "GET", API + "/inbox?channel=" + lawyers + "&type=LAWYER&platform=WHATSAPP&unread=true", null).andExpect(jsonPath("$.meta.total").value(1)).andExpect(jsonPath("$.data[0].unread").value(1));
        onHost("platform.test", admin, "GET", API + "/inbox?channel=" + lawyers + "&type=CLINIC", null).andExpect(jsonPath("$.meta.total").value(0));
        onHost("platform.test", admin, "GET", API + "/inbox?platform=FACEBOOK&channel=" + lawyers, null).andExpect(jsonPath("$.meta.total").value(0));
        long tag = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/tags", "{\"name\":\"t-" + uniq() + "\",\"color\":\"green\"}").andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        onHost("platform.test", admin, "PUT", API + "/inbox/" + c1 + "/tags", "{\"tagIds\":[" + tag + "]}").andExpect(jsonPath("$.tags[0].id").value(tag));
        onHost("platform.test", admin, "GET", API + "/inbox?tag=" + tag, null).andExpect(jsonPath("$.meta.total").value(1));
        onHost("platform.test", admin, "GET", API + "/inbox/" + c1, null).andExpect(jsonPath("$.messages[0].text").value("مرحبا"));
        onHost("platform.test", admin, "GET", API + "/inbox?channel=" + lawyers + "&unread=true", null).andExpect(jsonPath("$.meta.total").value(0));   // opening it marked it read
        onHost("platform.test", admin, "POST", API + "/inbox/" + c1 + "/close", "{}").andExpect(jsonPath("$.status").value("CLOSED"));
        onHost("platform.test", admin, "GET", API + "/inbox?channel=" + lawyers, null).andExpect(jsonPath("$.meta.total").value(0));
        onHost("platform.test", onboard("STORE").access(), "GET", API + "/inbox", null).andExpect(status().isForbidden());
    }
}
