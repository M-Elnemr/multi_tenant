package com.platform;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Per connected screen auto-reply choices: AI (paid, not for law offices) or the chatbot (free, law offices only), never both; comments only where they exist. */
class ChannelAutomationIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient db;

    private UUID channel(Tenant t, String platform) {
        return db.sql("INSERT INTO chat.channels (tenant_id, platform, external_id, name, token_enc) SELECT id, :p, :e, 'page', 'x' FROM core.tenants WHERE slug = :s RETURNING id").param("s", t.slug()).param("p", platform)
                .param("e", "9" + System.nanoTime()).query(UUID.class).single();
    }

    private String body(String reply, String comment, String dm, String stamp) {
        return "{\"replyMode\":\"" + reply + "\",\"commentMode\":\"" + comment + "\",\"dmMode\":\"" + dm + "\",\"stampText\":\"" + stamp + "\"}";
    }

    @Test
    void shopCanUseAiAndFixedTextButNotTheChatbot() throws Exception {
        Tenant t = onboard("STORE");
        UUID fb = channel(t, "FACEBOOK"), wa = channel(t, "WHATSAPP");
        String url = "/api/v1/tenant/channels/" + fb + "/automation";
        onHost(t.host(), t.access(), "PUT", url, body("AI", "STAMP", "AI", "شكراً لتعليقك")).andExpect(status().isOk());
        onHost(t.host(), t.access(), "GET", "/api/v1/tenant/channels", null).andExpect(jsonPath("$.lawyer").value(false)).andExpect(jsonPath("$.channels[?(@.platform=='FACEBOOK')].replyMode").value("AI"))
                .andExpect(jsonPath("$.channels[?(@.platform=='FACEBOOK')].commentMode").value("STAMP"));
        onHost(t.host(), t.access(), "PUT", url, body("BOT", "OFF", "OFF", "")).andExpect(status().isBadRequest());                 // the chatbot is for law offices
        onHost(t.host(), t.access(), "PUT", url, body("AI", "STAMP", "OFF", "")).andExpect(status().isBadRequest());                // a fixed reply needs its text
        onHost(t.host(), t.access(), "PUT", url, body("SPAM", "OFF", "OFF", "")).andExpect(status().isBadRequest());
        onHost(t.host(), t.access(), "PUT", "/api/v1/tenant/channels/" + wa + "/automation", body("AI", "AI", "OFF", "")).andExpect(status().isBadRequest());   // WhatsApp has no comments
        onHost(t.host(), t.access(), "PUT", "/api/v1/tenant/channels/" + wa + "/automation", body("AI", "OFF", "OFF", "")).andExpect(status().isOk());
    }

    @Test
    void lawOfficeGetsTheFreeChatbotNeverAiAndCannotMixEngines() throws Exception {
        Tenant t = onboard("LAWYER");
        String url = "/api/v1/tenant/channels/" + channel(t, "INSTAGRAM") + "/automation";
        onHost(t.host(), t.access(), "PUT", url, body("BOT", "STAMP", "BOT", "أهلاً بك")).andExpect(status().isOk());
        onHost(t.host(), t.access(), "PUT", url, body("AI", "OFF", "OFF", "")).andExpect(status().isBadRequest());
        onHost(t.host(), t.access(), "PUT", url, body("BOT", "OFF", "AI", "")).andExpect(status().isBadRequest());
    }

    @Test
    void anotherBusinessCannotChangeMyScreen() throws Exception {
        Tenant a = onboard("STORE"), b = onboard("STORE");
        UUID mine = channel(a, "FACEBOOK");
        onHost(b.host(), b.access(), "PUT", "/api/v1/tenant/channels/" + mine + "/automation", body("AI", "OFF", "OFF", "")).andExpect(status().isNotFound());
    }
}
