package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The law office's assistant, tested hard: the website chat, collecting name / WhatsApp number / the problem, an appointment or a callback, «talk to the lawyer», the inquiries screen,
 * the one inbox for every channel, who may see and answer it, and who is notified.
 */
class LawyerChatbotIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.legal.LegalBot bot;

    String body(ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }
    UUID tid(Tenant t) { return jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single(); }
    String sid() { return "s" + UUID.randomUUID().toString().replace("-", ""); }

    Tenant law() throws Exception {
        String slug = "law" + uniq();
        String phone = nextPhone();
        String b = withPhoneCode("{\"type\":\"LAWYER\",\"name\":\"Office %s\",\"slug\":\"%s\",\"ownerFirstName\":\"Owner\",\"phone\":\"%s\",\"password\":\"s3cretPass!\",\"categories\":[\"civil\"]}".formatted(slug, slug, phone), phone);
        String res = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/onboarding/tenants").header("Host", "platform.test").contentType(org.springframework.http.MediaType.APPLICATION_JSON).content(b))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Tenant(slug, JsonPath.read(res, "$.host"), phone, JsonPath.read(res, "$.tokens.accessToken"), JsonPath.read(res, "$.tokens.refreshToken"));
    }

    /** One visitor message on the website chat; the assistant's answer (null = no answer). */
    String web(Tenant t, String sid, String text) throws Exception {
        String r = body(onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"sid\":\"%s\",\"message\":\"%s\"}".formatted(sid, text.replace("\"", "\\\"").replace("\n", " "))).andExpect(status().isOk()));
        return JsonPath.read(r, "$.reply");
    }

    @Test
    void theWebsiteChatIsOnByDefaultAndTheOwnerCanSwitchItAndItsAssistantOff() throws Exception {
        Tenant t = law();
        onHost(t.host(), null, "GET", "/api/v1/lawyer/public/chat/config", null).andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(true));
        assertThat(web(t, sid(), "")).contains("المساعد الآلي").contains("1) حجز استشارة").contains("التحدث مع المحامي");   // the greeting and the menu, nothing to switch on first

        // the assistant off: the visitor gets no automatic answer, the office is told
        onHost(t.host(), t.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botWeb\":false}").andExpect(status().isOk());
        String s2 = sid();
        String r = body(onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"sid\":\"%s\",\"message\":\"عندي سؤال\"}".formatted(s2)).andExpect(status().isOk()));
        assertThat((Boolean) JsonPath.read(r, "$.waiting")).isTrue();
        assertThat(jdbc.sql("SELECT count(*) FROM notifications.notifications n WHERE n.tenant_id = :t AND n.notification_type = 'LEGAL_CHAT'").param("t", tid(t)).query(Long.class).single()).isEqualTo(1L);
        onHost(t.host(), t.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botWeb\":true}").andExpect(status().isOk());

        // the chat off: the button disappears and sending is refused
        onHost(t.host(), t.access(), "PATCH", "/api/v1/lawyer/profile", "{\"webChat\":false}").andExpect(status().isOk());
        onHost(t.host(), null, "GET", "/api/v1/lawyer/public/chat/config", null).andExpect(jsonPath("$.enabled").value(false));
        onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"sid\":\"%s\",\"message\":\"مرحبا\"}".formatted(sid())).andExpect(status().isServiceUnavailable());
        // the public profile never shows the assistant switches
        assertThat(body(onHost(t.host(), null, "GET", "/api/v1/lawyer/public/profile", null))).doesNotContain("botWeb");
    }

    @Test
    void itCollectsNameNumberAndTheProblemThenTakesACallbackRequest() throws Exception {
        Tenant t = law();
        String s = sid();
        web(t, s, "");
        assertThat(web(t, s, "3")).isNotNull();   // an info answer does not start anything
        assertThat(web(t, s, "0")).contains("اختر رقم الخدمة");
        String r = web(t, s, "حجز استشارة");
        if (r.contains("نوع قضيتك")) r = web(t, s, "1");
        assertThat(r).contains("اكتب اسمك");
        assertThat(web(t, s, "12345")).contains("حرفين على الأقل");           // digits are not a name
        assertThat(web(t, s, "أ")).contains("حرفين على الأقل");               // too short
        assertThat(web(t, s, "أحمد علي")).contains("رقم الواتساب");
        assertThat(web(t, s, "٠١٠١٢٣")).contains("الرقم غير صحيح");           // Arabic digits, too short
        assertThat(web(t, s, "abc")).contains("الرقم غير صحيح");
        assertThat(web(t, s, "٠١٠١٢٣٤٥٦٧٨")).contains("تفاصيل مشكلتك");     // Arabic-Indic digits are understood
        assertThat(web(t, s, "تخطي")).contains("اكتب باختصار تفاصيل مشكلتك"); // the problem cannot be skipped in a consultation
        assertThat(web(t, s, "ما")).contains("اكتب باختصار تفاصيل مشكلتك");     // too short to be useful
        assertThat(web(t, s, "مستأجر لا يدفع الإيجار منذ ستة أشهر وأريد رفع دعوى")).contains("كيف تفضّل").contains("1) حجز موعد استشارة").contains("2) اتصال من المحامي بي");
        String done = web(t, s, "اتصال من المحامي بي");
        assertThat(done).contains("تم تسجيل طلبك").contains("أحمد علي").contains("+201012345678".substring(0, 4));

        var q = jdbc.sql("SELECT kind, name, phone, topic, channel, status FROM legal.inquiries WHERE tenant_id = :t").param("t", tid(t)).query().singleRow();
        assertThat(q.get("kind")).isEqualTo("CALLBACK");
        assertThat(q.get("name")).isEqualTo("أحمد علي");
        assertThat((String) q.get("phone")).endsWith("1012345678");
        assertThat((String) q.get("topic")).contains("مستأجر لا يدفع");
        assertThat(q.get("channel")).isEqualTo("WEB");
        assertThat(q.get("status")).isEqualTo("NEW");

        // the owner sees it in «استعلامات العملاء», is notified, and marks it handled
        String list = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/inquiries", null).andExpect(status().isOk()));
        assertThat((Integer) JsonPath.read(list, "$.counts.newCount")).isEqualTo(1);
        String id = JsonPath.read(list, "$.data[0].id");
        assertThat(jdbc.sql("SELECT count(*) FROM notifications.notifications n WHERE n.tenant_id = :t AND n.notification_type = 'LEGAL_INQUIRY'").param("t", tid(t)).query(Long.class).single()).isEqualTo(1L);
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/inbox/inquiries/" + id, "{\"status\":\"CONTACTED\",\"note\":\"اتصلت وحددنا موعدًا\"}").andExpect(status().isOk());
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/inquiries?status=NEW", null).andExpect(jsonPath("$.data.length()").value(0));
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/inquiries?status=CONTACTED", null).andExpect(jsonPath("$.data[0].note").value("اتصلت وحددنا موعدًا"));
        onHost(t.host(), t.access(), "PUT", "/api/v1/lawyer/inbox/inquiries/" + id, "{\"status\":\"WHATEVER\"}").andExpect(status().isBadRequest());

        // the whole conversation is in the inbox: what the visitor typed and what the assistant answered
        String convs = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations", null).andExpect(status().isOk()));
        assertThat((String) JsonPath.read(convs, "$.data[0].channel")).isEqualTo("WEB");
        assertThat((String) JsonPath.read(convs, "$.data[0].title")).isEqualTo("أحمد علي");
        String cid = JsonPath.read(convs, "$.data[0].id");
        String thread = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations/" + cid, null).andExpect(status().isOk()));
        assertThat(thread).contains("مستأجر لا يدفع").contains("تم تسجيل طلبك");
    }

    @Test
    void anAppointmentAfterTheIntakeAndTalkToTheLawyerHandsTheChatOver() throws Exception {
        Tenant t = law();
        String s = sid();
        web(t, s, "");
        String r = web(t, s, "حجز استشارة");
        if (r.contains("نوع قضيتك")) web(t, s, "1");
        web(t, s, "سارة محمود");
        web(t, s, "01098765432");
        assertThat(web(t, s, "أريد توثيق عقد شراكة تجارية مع شريكي")).contains("كيف تفضّل");
        String days = web(t, s, "حجز موعد استشارة");
        if (days.contains("اختر اليوم")) {
            assertThat(web(t, s, "1")).contains("اختر الساعة");
            assertThat(web(t, s, "1")).contains("راجع بيانات الحجز").contains("سارة محمود").contains("توثيق عقد");
            assertThat(web(t, s, "تأكيد الحجز")).containsAnyOf("تم إرسال طلب الحجز", "تم تأكيد موعدك");
            assertThat(jdbc.sql("SELECT count(*) FROM legal.bookings WHERE tenant_id = :t AND source = 'WEB' AND guest_name = 'سارة محمود' AND topic LIKE '%عقد شراكة%'").param("t", tid(t)).query(Long.class).single()).isEqualTo(1L);
        } else {
            assertThat(days).contains("تواصل مع المكتب");   // the office has no free times yet: it says so and offers the phone
        }

        // talk to a person: name and number are known, so only the reason is asked; then the lawyer is told and the assistant goes quiet
        assertThat(web(t, s, "0")).contains("اختر رقم الخدمة");
        assertThat(web(t, s, "التحدث مع المحامي")).contains("اكتب باختصار سبب طلبك");
        assertThat(web(t, s, "تخطي")).contains("تم إبلاغ").contains("01098765432".substring(0, 4));
        String after = body(onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"sid\":\"%s\",\"message\":\"هل من رد؟\"}".formatted(s)).andExpect(status().isOk()));
        assertThat((Boolean) JsonPath.read(after, "$.waiting")).isTrue();
        assertThat(jdbc.sql("SELECT kind FROM legal.inquiries WHERE tenant_id = :t").param("t", tid(t)).query(String.class).list()).containsExactly("HUMAN");

        // the lawyer answers from the inbox; the visitor's chat shows the answer
        String convs = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations?filter=needs", null).andExpect(status().isOk()));
        String cid = JsonPath.read(convs, "$.data[0].id");
        onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/inbox/conversations/" + cid + "/reply", "{\"message\":\"أهلًا سارة، سأتصل بك الآن\"}").andExpect(status().isOk());
        String hist = body(onHost(t.host(), null, "GET", "/api/v1/lawyer/public/chat/history?sid=" + s, null).andExpect(status().isOk()));
        assertThat(hist).contains("سأتصل بك الآن");
        assertThat((Boolean) JsonPath.read(hist, "$[-1].byOwner")).isTrue();
        // and may hand the chat back to the assistant
        onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/inbox/conversations/" + cid + "/assistant", "{}").andExpect(status().isOk());
        assertThat(web(t, s, "3")).isNotNull();
    }

    @Test
    void onWhatsAppTheNumberIsKnownSoOnlyTheNameAndTheProblemAreAsked() throws Exception {
        Tenant t = law();
        UUID id = tid(t);
        onHost(t.host(), t.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botWhatsapp\":true}").andExpect(status().isOk());
        String wa = nextPhone().replaceAll("\\D", "");
        assertThat(bot.handle(id, "WHATSAPP", wa, "", "مرحبا").orElseThrow().text()).contains("حجز استشارة");
        String r = bot.handle(id, "WHATSAPP", wa, "", "حجز استشارة").orElseThrow().text();
        if (r.contains("نوع قضيتك")) r = bot.handle(id, "WHATSAPP", wa, "", "1").orElseThrow().text();
        assertThat(r).contains("اكتب اسمك");
        assertThat(bot.handle(id, "WHATSAPP", wa, "", "منال حسن").orElseThrow().text()).contains("تفاصيل مشكلتك");   // no number asked: it writes from it
        assertThat(bot.handle(id, "WHATSAPP", wa, "", "خلاف على ميراث مع إخوتي حول قطعة أرض").orElseThrow().text()).contains("كيف تفضّل");
        assertThat(bot.handle(id, "WHATSAPP", wa, "", "اتصال من المحامي بي").orElseThrow().text()).contains("تم تسجيل طلبك").contains("+" + wa);
        var q = jdbc.sql("SELECT phone, channel, kind FROM legal.inquiries WHERE tenant_id = :t").param("t", id).query().singleRow();
        assertThat(q.get("phone")).isEqualTo("+" + wa);
        assertThat(q.get("channel")).isEqualTo("WHATSAPP");
        // the inbox shows the chat under the person's name, with their number
        String convs = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations?channel=WHATSAPP", null));
        assertThat((String) JsonPath.read(convs, "$.data[0].title")).isEqualTo("منال حسن");
        assertThat((String) JsonPath.read(convs, "$.data[0].contactPhone")).isEqualTo("+" + wa);
        // a quick way to start over at any step
        String again = bot.handle(id, "WHATSAPP", wa, "", "حجز استشارة").orElseThrow().text();
        if (again.contains("نوع قضيتك")) again = bot.handle(id, "WHATSAPP", wa, "", "1").orElseThrow().text();
        assertThat(again).contains("هل نتواصل معك باسم «منال حسن»");
        assertThat(bot.handle(id, "WHATSAPP", wa, "", "القائمة").orElseThrow().text()).contains("اختر رقم الخدمة");
    }

    @Test
    void everyChannelIsOneInboxAndPermissionDecidesWhoSeesRepliesAndIsNotified() throws Exception {
        Tenant t = law();
        UUID id = tid(t);
        onHost(t.host(), t.access(), "PATCH", "/api/v1/lawyer/profile", "{\"botMeta\":true,\"botWhatsapp\":true}").andExpect(status().isOk());
        bot.handle(id, "FACEBOOK", "fb-user-1", "علاء", "السلام عليكم");
        bot.handle(id, "INSTAGRAM", "ig-user-1", "ليلى", "أريد استشارة");
        bot.handle(id, "WHATSAPP", nextPhone().replaceAll("\\D", ""), "", "مرحبا");
        web(t, sid(), "");
        String convs = body(onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations", null).andExpect(status().isOk()));
        List<String> channels = JsonPath.read(convs, "$.data[*].channel");
        assertThat(channels).contains("FACEBOOK", "INSTAGRAM", "WHATSAPP", "WEB");
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/conversations?channel=INSTAGRAM", null).andExpect(jsonPath("$.data.length()").value(1));
        onHost(t.host(), t.access(), "GET", "/api/v1/lawyer/inbox/counts", null).andExpect(status().isOk());

        // three employees: no inbox, read-only inbox, full inbox
        String none = member(t, "Noor", "{\"clients\":\"READ\"}");
        String reader = member(t, "Reem", "{\"inbox\":\"READ\"}");
        String writer = member(t, "Rana", "{\"inbox\":\"WRITE\"}");
        onHost(t.host(), none, "GET", "/api/v1/lawyer/inbox/conversations", null).andExpect(status().isForbidden());
        onHost(t.host(), none, "GET", "/api/v1/lawyer/inbox/inquiries", null).andExpect(status().isForbidden());
        onHost(t.host(), reader, "GET", "/api/v1/lawyer/inbox/conversations", null).andExpect(status().isOk());
        String cid = JsonPath.read(convs, "$.data[0].id");
        onHost(t.host(), reader, "POST", "/api/v1/lawyer/inbox/conversations/" + cid + "/reply", "{\"message\":\"x\"}").andExpect(status().isForbidden());
        onHost(t.host(), writer, "POST", "/api/v1/lawyer/inbox/conversations/" + cid + "/reply", "{\"message\":\"أهلًا بك\"}").andExpect(status().isOk());
        onHost(t.host(), writer, "POST", "/api/v1/lawyer/inbox/conversations/" + cid + "/status", "{\"closed\":true}").andExpect(status().isOk());

        // an inquiry notifies those who may see the inbox (owner, reader, writer), not the employee without it
        String s = sid();
        web(t, s, ""); web(t, s, "التحدث مع المحامي"); web(t, s, "منى"); web(t, s, "01011223344"); web(t, s, "تخطي");
        List<String> who = jdbc.sql("SELECT u.first_name FROM notifications.notifications n JOIN core.users u ON u.id = n.user_id WHERE n.tenant_id = :t AND n.notification_type = 'LEGAL_INQUIRY'").param("t", id).query(String.class).list();
        assertThat(who).contains("Owner", "Reem", "Rana").doesNotContain("Noor");
    }

    String member(Tenant t, String name, String access) throws Exception {
        String phone = nextPhone();
        String inv = body(onHost(t.host(), t.access(), "POST", "/api/v1/tenant/members", "{\"firstName\":\"%s\",\"phone\":\"%s\",\"access\":%s}".formatted(name, phone, access)).andExpect(status().isCreated()));
        assertThat((Boolean) JsonPath.read(inv, "$.sentOnWhatsApp")).isFalse();   // the office has not linked its WhatsApp: the owner passes the code on by hand
        return JsonPath.read(body(onHost(t.host(), null, "POST", "/api/v1/auth/activate", "{\"identifier\":\"%s\",\"pin\":\"%s\",\"newPassword\":\"MemberPass1\"}".formatted(phone, JsonPath.<String>read(inv, "$.activationPin"))).andExpect(status().isOk())), "$.accessToken");
    }

    @Test
    void badInputNeverBreaksTheChat() throws Exception {
        Tenant t = law();
        onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"sid\":\"x\",\"message\":\"hi\"}").andExpect(status().isBadRequest());
        onHost(t.host(), null, "POST", "/api/v1/lawyer/public/chat", "{\"message\":\"hi\"}").andExpect(status().isBadRequest());
        onHost(t.host(), null, "GET", "/api/v1/lawyer/public/chat/history?sid=bad", null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        String s = sid();
        web(t, s, "");
        for (String junk : List.of("😀😀😀", "؟؟؟", "<script>alert(1)</script>", "' OR 1=1 --", "99999999999", "0", " ", "\\u0000x")) assertThat(web(t, s, junk)).isNotNull();
        String longText = "ا".repeat(5000);
        assertThat(web(t, s, longText)).isNotNull();
        // a visitor cannot read another visitor's chat
        String other = sid();
        web(t, other, "");
        String hist = body(onHost(t.host(), null, "GET", "/api/v1/lawyer/public/chat/history?sid=" + other, null).andExpect(status().isOk()));
        assertThat(hist).doesNotContain("script");
        // another office never sees this office's inbox
        Tenant t2 = law();
        assertThat(body(onHost(t2.host(), t2.access(), "GET", "/api/v1/lawyer/inbox/conversations", null).andExpect(status().isOk()))).doesNotContain(s);
    }

    @Test
    void itUnderstandsPeopleWhoWriteInTheirOwnWordsEvenAsTheFirstMessage() throws Exception {
        Tenant t = law();
        // the very first message already says what they want: greeted and taken there at once
        String a = web(t, sid(), "عايز أحجز استشارة لو سمحت");
        assertThat(a).contains("المساعد الآلي").containsAnyOf("اكتب اسمك", "نوع قضيتك");
        assertThat(web(t, sid(), "السلام عليكم")).contains("1) حجز استشارة");                      // a greeting alone gets the menu
        assertThat(web(t, sid(), "فين مكتبكم؟")).contains("🏛️");                                      // address and hours
        assertThat(web(t, sid(), "بكام الاستشارة")).contains("المساعد الآلي لا يقدّم استشارات قانونية");   // fees and areas, with the honest note
        assertThat(web(t, sid(), "كلموني على الرقم ده من فضلكم")).containsAnyOf("اكتب اسمك", "نوع قضيتك");   // a callback request
        assertThat(web(t, sid(), "أريد أن أتحدث مع المحامي")).contains("اكتب اسمك الكريم");                // a person, name first
        String u = sid();
        web(t, u, "");
        assertThat(web(t, u, "ماذا عن الطقس اليوم")).contains("لم أفهم رسالتك").contains("1) حجز استشارة");   // not understood: the menu again, never a made-up answer
        // an explicit callback request skips the question «appointment or call?»
        String s = sid();
        String r = web(t, s, "اتصلوا بي");
        if (r.contains("نوع قضيتك")) web(t, s, "1");
        web(t, s, "خالد سمير");
        web(t, s, "01055556666");
        assertThat(web(t, s, "أريد معرفة موقفي القانوني في نزاع عمالي")).contains("تم تسجيل طلبك");
        assertThat(jdbc.sql("SELECT kind FROM legal.inquiries WHERE tenant_id = :t").param("t", tid(t)).query(String.class).list()).containsExactly("CALLBACK");
    }
}
