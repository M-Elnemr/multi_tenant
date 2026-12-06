package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Lawyers phase 3 (no AI): the menu assistant books into the real schedule step by step (numbers or tapped titles), stays off until turned on,
 * starts on a personal WhatsApp only when asked about the office, hands over to the lawyer and goes quiet; comments get a fixed reply only;
 * the shared post library schedules one post a day per office with the office's own signature.
 */
class LawyerBotAndLibraryIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.legal.LegalBot bot;
    @Autowired com.platform.marketing.PostLibraryService library;

    UUID tenantId(Tenant t) { return jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single(); }

    String say(UUID t, String channel, String user, String text) {
        return bot.handle(t, channel, user, null, text).map(com.platform.legal.LegalBot.Reply::text).orElse(null);
    }

    @Test
    void theAssistantBooksStepByStepOnMessenger() throws Exception {
        Tenant law = onboard("LAWYER");
        UUID t = tenantId(law);
        String user = "psid-" + UUID.randomUUID();
        assertThat(say(t, "FACEBOOK", user, "السلام عليكم")).isNull();   // off by default

        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botMeta\":true,\"botWelcome\":\"نرحب بكم\"}").andExpect(status().isOk()).andExpect(jsonPath("$.botMeta").value(true));
        onHost(law.host(), null, "GET", "/api/v1/lawyer/public/profile", null).andExpect(jsonPath("$.botMeta").doesNotExist());
        var first = bot.handle(t, "FACEBOOK", user, null, "السلام عليكم").orElseThrow();
        assertThat(first.text()).contains("المساعد الآلي").contains("نرحب بكم").contains("1) حجز استشارة").contains("التحدث مع المحامي");
        assertThat(first.buttons()).extracting(b -> b.value()).contains("حجز استشارة");

        // a tapped button sends its title; a typed number works the same. The assistant first collects who the person is and what they need
        String r = say(t, "FACEBOOK", user, "حجز استشارة");
        if (r.contains("نوع قضيتك")) r = say(t, "FACEBOOK", user, "1");
        assertThat(r).contains("اكتب اسمك");
        assertThat(say(t, "FACEBOOK", user, "99")).contains("حرفين على الأقل");
        assertThat(say(t, "FACEBOOK", user, "منى أحمد")).contains("رقم الواتساب");
        assertThat(say(t, "FACEBOOK", user, "123")).contains("الرقم غير صحيح");
        String phone = nextPhone();
        assertThat(say(t, "FACEBOOK", user, phone)).contains("تفاصيل مشكلتك");
        assertThat(say(t, "FACEBOOK", user, "قص")).contains("اكتب باختصار تفاصيل مشكلتك");
        assertThat(say(t, "FACEBOOK", user, "نزاع على إيجار شقة منذ سنة")).contains("كيف تفضّل");
        assertThat(say(t, "FACEBOOK", user, "99")).contains("اختر رقمًا من القائمة");
        assertThat(say(t, "FACEBOOK", user, "حجز موعد استشارة")).contains("اختر اليوم");
        assertThat(say(t, "FACEBOOK", user, "99")).contains("اختر رقمًا من القائمة");
        assertThat(say(t, "FACEBOOK", user, "١")).contains("اختر الساعة");
        assertThat(say(t, "FACEBOOK", user, "1")).contains("راجع بيانات الحجز").contains("منى أحمد").contains("نزاع على إيجار");
        String done = say(t, "FACEBOOK", user, "تأكيد الحجز");
        assertThat(done).containsAnyOf("تم إرسال طلب الحجز", "تم تأكيد موعدك").contains("رقم الحجز");
        var b = jdbc.sql("SELECT guest_name, source, topic FROM legal.bookings WHERE tenant_id = :t").param("t", t).query().singleRow();
        assertThat(b.get("guest_name")).isEqualTo("منى أحمد");
        assertThat(b.get("source")).isEqualTo("FACEBOOK");
        assertThat(b.get("topic")).isEqualTo("نزاع على إيجار شقة منذ سنة");

        // «0» goes back to the menu; the lawyer: the office is told and the assistant goes quiet until resumed
        assertThat(say(t, "FACEBOOK", user, "0")).contains("اختر رقم الخدمة");
        assertThat(say(t, "FACEBOOK", user, "التحدث مع المحامي")).contains("اكتب باختصار سبب طلبك");   // name and number are already known
        assertThat(say(t, "FACEBOOK", user, "أحتاج مكالمة عاجلة")).contains("تم إبلاغ");
        assertThat(say(t, "FACEBOOK", user, "؟")).isNull();
        onHost(law.host(), law.access(), "GET", "/api/v1/lawyer/bot/handoffs", null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
        onHost(law.host(), law.access(), "POST", "/api/v1/lawyer/bot/handoffs/resume", "{\"channel\":\"FACEBOOK\",\"userKey\":\"%s\"}".formatted(user)).andExpect(status().isOk());
        assertThat(say(t, "FACEBOOK", user, "3")).contains(law.slug().isEmpty() ? "" : "🏛️");
    }

    @Test
    void onTheOfficialWhatsAppItAnswersEveryChatAndShowsTheClientsDates() throws Exception {
        Tenant law = onboard("LAWYER");
        UUID t = tenantId(law);
        String phone = nextPhone(), wa = phone.replaceAll("\\D", "");
        assertThat(say(t, "WHATSAPP", wa, "السلام عليكم")).isNull();   // off until the lawyer turns it on
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botWhatsapp\":true}").andExpect(status().isOk());
        assertThat(say(t, "WHATSAPP", wa, "السلام عليكم")).contains("حجز استشارة");   // a business number: every chat gets the menu
        String c = com.jayway.jsonpath.JsonPath.read(onHost(law.host(), law.access(), "POST", "/api/v1/lawyer/clients", "{\"name\":\"عميل واتساب\",\"phone\":\"%s\"}".formatted(phone)).andReturn().getResponse().getContentAsString(), "$.id");
        String k = com.jayway.jsonpath.JsonPath.read(onHost(law.host(), law.access(), "POST", "/api/v1/lawyer/cases", "{\"title\":\"قضية إيجار\",\"clientIds\":[\"%s\"]}".formatted(c)).andReturn().getResponse().getContentAsString(), "$.id");
        onHost(law.host(), law.access(), "POST", "/api/v1/lawyer/cases/" + k + "/steps", "{\"kind\":\"HEARING\",\"description\":\"جلسة\",\"startsAt\":\"%s\"}".formatted(java.time.Instant.now().plusSeconds(3 * 86400))).andExpect(status().isOk());
        assertThat(say(t, "WHATSAPP", wa, "متابعة حجز أو قضية")).contains("قضية «قضية إيجار»");
    }

    @Test
    void commentsAreNeverAiForLawyersAndTheLibraryPostsOncePerDay() throws Exception {
        Tenant law = onboard("LAWYER");
        UUID t = tenantId(law);
        onHost(law.host(), law.access(), "PUT", "/api/v1/lawyer/social/comments/settings", "{\"publicReply\":\"AI\",\"dmEnabled\":true}").andExpect(status().isOk()).andExpect(jsonPath("$.publicReply").value("OFF"));
        onHost(law.host(), law.access(), "PUT", "/api/v1/lawyer/social/comments/settings", "{\"publicReply\":\"STAMP\",\"stampText\":\"تم التواصل معك على الخاص\",\"dmEnabled\":true}")
                .andExpect(jsonPath("$.publicReply").value("STAMP"));
        onHost(law.host(), law.access(), "GET", "/api/v1/lawyer/social/channels", null).andExpect(status().isOk()).andExpect(jsonPath("$.channels").isArray());

        // the library: nothing without a connected page; with one, today's post with the office's own signature, once
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"postLibrary\":true,\"phone\":\"01011112222\",\"officeCity\":\"المعادي\"}").andExpect(status().isOk());
        ZonedDateTime noon = ZonedDateTime.now(ZoneId.of("Africa/Cairo")).withHour(12).withMinute(0);
        library.runDue(noon);
        assertThat(jdbc.sql("SELECT count(*) FROM marketing.posts WHERE tenant_id = :t").param("t", t).query(Long.class).single()).isZero();
        jdbc.sql("INSERT INTO chat.channels (tenant_id, platform, external_id, name, token_enc) VALUES (:t, 'FACEBOOK', :e, 'Page', 'x')").param("t", t).param("e", "page-" + UUID.randomUUID()).update();
        library.runDue(noon);
        library.runDue(noon.plusHours(1));
        var posts = jdbc.sql("SELECT kind, caption, image_url, status, video_url FROM marketing.posts WHERE tenant_id = :t AND video_url IS NULL").param("t", t).query().listOfRows();
        assertThat(posts).hasSize(1);
        assertThat(posts.get(0).get("kind")).isEqualTo("LIBRARY");
        assertThat(posts.get(0).get("status")).isEqualTo("SCHEDULED");
        assertThat((String) posts.get(0).get("caption")).contains("01011112222").contains("#محامي_المعادي").contains("/book");
        assertThat((String) posts.get(0).get("image_url")).startsWith("https://").contains("/library/lawyer/post-");
        onHost(law.host(), law.access(), "GET", "/api/v1/lawyer/social/library", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true)).andExpect(jsonPath("$.items.length()").value(8)).andExpect(jsonPath("$.posts.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
    }
}
