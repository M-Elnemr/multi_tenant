package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

class OutreachMetaIntegrationTest extends IntegrationTestBase {
    static final String API = "/api/v1/platform/outreach";
    @Autowired JdbcClient jdbc;

    @BeforeEach void reset() { FakeMetaGraph.reset(); FakeAiProvider.reset(); }

    String admin() throws Exception {
        Tenant seed = onboard("STORE");
        UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    void webhook(String raw) throws Exception {
        mvc.perform(post("/api/v1/chat/meta/webhook").header("Host", "platform.test").header("X-Hub-Signature-256", MetaChannelsIntegrationTest.sign(raw)).contentType(MediaType.APPLICATION_JSON).content(raw)).andExpect(status().isOk());
    }

    long connect(String admin, String kind, String pageId, String types, String comment, String reply) throws Exception {
        return ((Number) JsonPath.read(onHost("platform.test", admin, "POST", API + "/channels/meta", "{\"kind\":\"%s\",\"externalId\":\"%s\",\"token\":\"PAGE-TOKEN-0123456789012345\",\"types\":%s,\"commentMode\":\"%s\",\"replyMode\":\"%s\"}".formatted(kind, pageId, types, comment, reply))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
    }

    static String pageId() { return String.valueOf(100000000000L + (System.nanoTime() % 899999999999L)); }

    @Test
    void connectingNeedsTypesAndAValidToken() throws Exception {
        String admin = admin();
        onHost("platform.test", admin, "POST", API + "/channels/meta", "{\"kind\":\"FACEBOOK\",\"externalId\":\"123456789\",\"token\":\"PAGE-TOKEN-0123456789012345\",\"types\":[]}").andExpect(status().isBadRequest());
        onHost("platform.test", admin, "POST", API + "/channels/meta", "{\"kind\":\"FACEBOOK\",\"externalId\":\"123456789\",\"token\":\"BAD-TOKEN-0123456789012345\",\"types\":[\"LAWYER\"]}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("META_REJECTED"));
        onHost("platform.test", admin, "POST", API + "/channels/meta", "{\"kind\":\"TWITTER\",\"externalId\":\"123456789\",\"token\":\"PAGE-TOKEN-0123456789012345\",\"types\":[\"LAWYER\"]}").andExpect(status().isBadRequest());
        String id = pageId();
        connect(admin, "FACEBOOK", id, "[\"LAWYER\",\"CLINIC\"]", "BOT", "BOT");
        onHost("platform.test", admin, "POST", API + "/channels/meta", "{\"kind\":\"FACEBOOK\",\"externalId\":\"%s\",\"token\":\"PAGE-TOKEN-0123456789012345\",\"types\":[\"LAWYER\"]}".formatted(id)).andExpect(status().isConflict());
        onHost("platform.test", admin, "GET", API + "/channels", null).andExpect(jsonPath("$[?(@.externalId=='" + id + "')].types.length()").value(2));
    }

    @Test
    void aMessageToTheLawyersPageIsAnsweredByTheBotAndAppearsInTheInbox() throws Exception {
        String admin = admin(), page = pageId();
        long ch = connect(admin, "FACEBOOK", page, "[\"LAWYER\"]", "OFF", "BOT");
        webhook(MetaChannelsIntegrationTest.pageMessage(page, "u1", "mid-" + uniq(), "بكام؟"));
        var sent = FakeMetaGraph.SENT.stream().filter(s -> s.path().equals("me/messages")).toList();
        assertThat(sent).hasSize(1);
        assertThat(sent.get(0).body().toString()).contains("250").doesNotContain("متجر");
        onHost("platform.test", admin, "GET", API + "/inbox?platform=FACEBOOK&type=LAWYER&channel=" + ch, null).andExpect(jsonPath("$.meta.total").value(1)).andExpect(jsonPath("$.data[0].platform").value("FACEBOOK"));
    }

    @Test
    void commentsGetAPublicReplyThatStatesThePriceAndAPrivateMessageOnlyOnce() throws Exception {
        String admin = admin(), page = pageId(), cid = "c" + uniq();
        long ch = connect(admin, "FACEBOOK", page, "[\"CLINIC\"]", "BOT", "BOT");
        String raw = "{\"object\":\"page\",\"entry\":[{\"id\":\"%s\",\"changes\":[{\"field\":\"feed\",\"value\":{\"item\":\"comment\",\"verb\":\"add\",\"comment_id\":\"%s\",\"post_id\":\"%s_9\",\"message\":\"بكام الاشتراك؟\",\"from\":{\"id\":\"u9\",\"name\":\"Dr Ali\"}}}]}]}".formatted(page, cid, page);
        webhook(raw);
        webhook(raw);   // delivered twice: answered once
        var posts = FakeMetaGraph.SENT.stream().filter(s -> s.path().equals(cid + "/comments")).toList();
        assertThat(posts).hasSize(1);
        assertThat(posts.get(0).body().get("message").toString()).contains("250").contains("رسالة خاصة");   // the price is stated in public
        assertThat(FakeMetaGraph.SENT.stream().filter(s -> s.path().equals("me/messages") && s.body().toString().contains(cid)).count()).isEqualTo(1);
        // a reply inside a thread and the page's own comment are not answered
        String reply = raw.replace(cid, cid + "r").replace("\"post_id\"", "\"parent_id\":\"" + cid + "\",\"post_id\"");
        webhook(reply);
        assertThat(FakeMetaGraph.SENT.stream().filter(s -> s.path().equals(cid + "r/comments")).count()).isZero();
        onHost("platform.test", admin, "GET", API + "/comments?channel=" + ch, null).andExpect(jsonPath("$.meta.total").value(1)).andExpect(jsonPath("$.data[0].mode").value("BOT"));
        // comment mode OFF: nothing happens
        onHost("platform.test", admin, "PATCH", API + "/channels/" + ch, "{\"commentMode\":\"OFF\"}").andExpect(status().isOk());
        String off = raw.replace(cid, cid + "off");
        webhook(off);
        assertThat(FakeMetaGraph.SENT.stream().filter(s -> s.path().equals(cid + "off/comments")).count()).isZero();
    }
}
