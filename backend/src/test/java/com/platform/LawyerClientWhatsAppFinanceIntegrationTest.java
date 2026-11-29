package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Lawyers phase 2 (no AI): WhatsApp messages to clients are queued only when their switch is on, once per event, and never sent without the
 * office's own linked number (nothing is charged then); the review request goes to every client of a closed case; expenses, profit, receipt numbers,
 * the case-type choice on the booking form.
 */
class LawyerClientWhatsAppFinanceIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.legal.LegalReminders reminders;
    @Autowired com.platform.legal.LegalWhatsApp whatsapp;

    String ok(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    UUID tenantId(Tenant t) { return jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single(); }

    long queued(UUID tenant, String kind) {
        return jdbc.sql("SELECT count(*) FROM legal.wa_messages WHERE tenant_id = :t AND kind = :k").param("t", tenant).param("k", kind).query(Long.class).single();
    }

    String freeSlot(Tenant t) throws Exception {
        for (int i = 1; i < 10; i++) {
            String d = LocalDate.now(ZoneId.of("Africa/Cairo")).plusDays(i).toString();
            List<String> s = JsonPath.read(ok(onHost(t.host(), null, "GET", "/api/v1/lawyer/public/slots?date=" + d, null).andExpect(status().isOk())), "$");
            if (!s.isEmpty()) return s.get(0);
        }
        throw new AssertionError("no free slot");
    }

    @Test
    void bookingMessagesAreQueuedOnlyWhenOnAndNeverSentWithoutTheOwnNumber() throws Exception {
        Tenant t = onboard("LAWYER");
        String h = t.host(), a = t.access();
        UUID tenant = tenantId(t);

        // switch off (the default): a website booking queues nothing
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"startsAt\":\"%s\",\"name\":\"زائر أول\",\"phone\":\"%s\",\"caseType\":\"family\"}".formatted(freeSlot(t), nextPhone())).andExpect(status().isCreated());
        assertThat(queued(tenant, "BOOKING_RECEIVED")).isZero();
        assertThat(jdbc.sql("SELECT case_type FROM legal.bookings WHERE tenant_id = :t").param("t", tenant).query(String.class).single()).isEqualTo("family");
        onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"startsAt\":\"%s\",\"name\":\"زائر\",\"phone\":\"%s\",\"caseType\":\"DROP TABLE\"}".formatted(freeSlot(t), nextPhone()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.caseType").exists());

        // switch on: received, then approved (a guest who is not a client yet still hears it), each exactly once
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"waBookingMessages\":true}").andExpect(status().isOk()).andExpect(jsonPath("$.waBookingMessages").value(true));
        onHost(h, null, "GET", "/api/v1/lawyer/public/profile", null).andExpect(jsonPath("$.waBookingMessages").doesNotExist());
        String guest = nextPhone();
        ok(onHost(h, null, "POST", "/api/v1/lawyer/public/bookings", "{\"startsAt\":\"%s\",\"name\":\"سارة\",\"phone\":\"%s\"}".formatted(freeSlot(t), guest)).andExpect(status().isCreated()));
        assertThat(queued(tenant, "BOOKING_RECEIVED")).isEqualTo(1);
        String body = jdbc.sql("SELECT body FROM legal.wa_messages WHERE tenant_id = :t AND kind = 'BOOKING_RECEIVED'").param("t", tenant).query(String.class).single();
        assertThat(body).contains("سارة").contains("رقم الحجز").contains("/booking?code=");
        UUID booking = jdbc.sql("SELECT id FROM legal.bookings WHERE tenant_id = :t AND guest_name = 'سارة'").param("t", tenant).query(UUID.class).single();
        onHost(h, a, "PUT", "/api/v1/lawyer/bookings/" + booking, "{\"status\":\"APPROVED\"}").andExpect(status().isOk());
        onHost(h, a, "PUT", "/api/v1/lawyer/bookings/" + booking, "{\"status\":\"APPROVED\"}").andExpect(status().isOk());   // no change: no second message
        assertThat(queued(tenant, "BOOKING_APPROVED")).isEqualTo(1);

        // the phone is not linked in tests: the scheduler marks them and charges nothing
        long before = jdbc.sql("SELECT count(*) FROM billing.wallet_entries WHERE tenant_id = :t").param("t", tenant).query(Long.class).optional().orElse(0L);
        whatsapp.flush();
        assertThat(jdbc.sql("SELECT count(*) FROM legal.wa_messages WHERE tenant_id = :t AND status = 'NO_OWN_NUMBER'").param("t", tenant).query(Long.class).single()).isEqualTo(2);
        assertThat(jdbc.sql("SELECT count(*) FROM billing.wallet_entries WHERE tenant_id = :t").param("t", tenant).query(Long.class).optional().orElse(0L)).isEqualTo(before);
        onHost(h, a, "GET", "/api/v1/lawyer/whatsapp/messages", null).andExpect(jsonPath("$.linked").value(false)).andExpect(jsonPath("$.items.length()").value(2));
    }

    @Test
    void hearingReminderReviewRequestAndDueReminder() throws Exception {
        Tenant t = onboard("LAWYER");
        String h = t.host(), a = t.access();
        UUID tenant = tenantId(t);
        String c1 = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"منى\",\"phone\":\"%s\"}".formatted(nextPhone()))), "$.id");
        String c2 = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"بلا هاتف\"}")), "$.id");
        String kase = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/cases", "{\"title\":\"دعوى تعويض\",\"agreedFeeMinor\":300000,\"clientIds\":[\"%s\",\"%s\"]}".formatted(c1, c2))), "$.id");
        onHost(h, a, "POST", "/api/v1/lawyer/cases/" + kase + "/steps", "{\"kind\":\"HEARING\",\"description\":\"جلسة\",\"startsAt\":\"%s\"}".formatted(Instant.now().plus(20, ChronoUnit.HOURS))).andExpect(status().isOk());

        // hearing reminders: off -> nothing; on -> the client with a phone, once
        reminders.remind();
        assertThat(queued(tenant, "HEARING_REMINDER")).isZero();
        jdbc.sql("UPDATE legal.case_steps SET wa_reminder_sent_at = NULL WHERE tenant_id = :t").param("t", tenant).update();
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"waHearingReminders\":true}").andExpect(status().isOk());
        reminders.remind();
        reminders.remind();
        assertThat(queued(tenant, "HEARING_REMINDER")).isEqualTo(1);

        // review requests: need the Google link; only cases closed after the switch; every outcome gets one, «congratulations» only when won
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"waReviewRequests\":true}").andExpect(status().isOk());
        onHost(h, a, "PUT", "/api/v1/lawyer/cases/" + kase + "/status", "{\"status\":\"CLOSED\",\"outcome\":\"WON\"}").andExpect(status().isOk());
        jdbc.sql("UPDATE legal.cases SET updated_at = now() - interval '1 hour' WHERE id = CAST(:k AS uuid)").param("k", kase).update();
        reminders.remind();
        assertThat(queued(tenant, "REVIEW_REQUEST")).isZero();   // no Google review link yet
        onHost(h, a, "PATCH", "/api/v1/lawyer/profile", "{\"googleReviewUrl\":\"https://g.page/r/test/review\"}").andExpect(status().isOk());
        jdbc.sql("UPDATE legal.cases SET review_requested_at = NULL WHERE id = CAST(:k AS uuid)").param("k", kase).update();
        reminders.remind();
        assertThat(queued(tenant, "REVIEW_REQUEST")).isEqualTo(1);
        assertThat(jdbc.sql("SELECT body FROM legal.wa_messages WHERE tenant_id = :t AND kind = 'REVIEW_REQUEST'").param("t", tenant).query(String.class).single())
                .contains("مبروك").contains("https://g.page/r/test/review");

        // only won cases: a lost case gets no request, automatic or by hand
        String lost = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/cases", "{\"title\":\"قضية خاسرة\",\"clientIds\":[\"%s\"]}".formatted(c1))), "$.id");
        onHost(h, a, "PUT", "/api/v1/lawyer/cases/" + lost + "/status", "{\"status\":\"CLOSED\",\"outcome\":\"LOST\"}").andExpect(status().isOk());
        jdbc.sql("UPDATE legal.cases SET updated_at = now() - interval '1 hour' WHERE id = CAST(:k AS uuid)").param("k", lost).update();
        reminders.remind();
        assertThat(queued(tenant, "REVIEW_REQUEST")).isEqualTo(1);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> whatsapp.requestReview(tenant, UUID.fromString(lost))).hasMessageContaining("won case");

        // the lawyer's buttons need the own WhatsApp linked
        onHost(h, a, "POST", "/api/v1/lawyer/cases/" + kase + "/remind-due", null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("EVOLUTION_OFF"));
        onHost(h, a, "POST", "/api/v1/lawyer/cases/" + kase + "/review-request", null).andExpect(status().isConflict());
        // the due reminder itself: what is left, once a day
        // once a day per case and client (the key holds the office's date: a run across midnight may count a new day, so compare the dates too)
        java.time.LocalDate day = java.time.LocalDate.now(ZoneId.of("Africa/Cairo"));
        assertThat(whatsapp.remindDue(tenant, UUID.fromString(kase), 300000, "دعوى تعويض")).isEqualTo(1);
        int again = whatsapp.remindDue(tenant, UUID.fromString(kase), 300000, "دعوى تعويض");
        if (day.equals(java.time.LocalDate.now(ZoneId.of("Africa/Cairo")))) assertThat(again).isZero();
        assertThat(jdbc.sql("SELECT body FROM legal.wa_messages WHERE tenant_id = :t AND kind = 'DUE_REMINDER'").param("t", tenant).query(String.class).list().get(0)).contains("3,000 ج.م");
    }

    @Test
    void expensesProfitAndReceipts() throws Exception {
        Tenant t = onboard("LAWYER");
        String h = t.host(), a = t.access();
        String c = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"عميل\",\"phone\":\"%s\"}".formatted(nextPhone()))), "$.id");
        String kase = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/cases", "{\"title\":\"قضية\",\"agreedFeeMinor\":500000,\"clientIds\":[\"%s\"]}".formatted(c))), "$.id");
        onHost(h, a, "POST", "/api/v1/lawyer/cases/" + kase + "/payments", "{\"amountMinor\":200000,\"clientId\":\"%s\"}".formatted(c)).andExpect(status().isOk());
        String detail = ok(onHost(h, a, "POST", "/api/v1/lawyer/cases/" + kase + "/payments", "{\"amountMinor\":100000}").andExpect(status().isOk()));
        List<Integer> receipts = JsonPath.read(detail, "$.payments[*].receiptNo");
        assertThat(receipts).containsExactlyInAnyOrder(1, 2);
        List<String> ids = JsonPath.read(detail, "$.payments[?(@.receiptNo == 2)].id");
        String paymentId = ids.get(0);
        onHost(h, a, "GET", "/api/v1/lawyer/payments/" + paymentId + "/receipt", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.receiptNo").value(2)).andExpect(jsonPath("$.dueAfterMinor").value(200000)).andExpect(jsonPath("$.office.displayName").exists());

        // expenses: validation, add, edit, list with sum, profit in the finance page
        onHost(h, a, "POST", "/api/v1/lawyer/expenses", "{\"amountMinor\":0,\"category\":\"NOPE\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields.amountMinor").exists()).andExpect(jsonPath("$.fields.category").exists());
        String e1 = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/expenses", "{\"amountMinor\":50000,\"category\":\"RENT\",\"note\":\"إيجار المكتب\"}").andExpect(status().isCreated())), "$.id");
        onHost(h, a, "POST", "/api/v1/lawyer/expenses", "{\"amountMinor\":20000,\"category\":\"COURT_FEES\",\"caseId\":\"%s\"}".formatted(kase)).andExpect(status().isCreated());
        onHost(h, a, "PUT", "/api/v1/lawyer/expenses/" + e1, "{\"amountMinor\":60000,\"category\":\"RENT\"}").andExpect(status().isOk()).andExpect(jsonPath("$.amountMinor").value(60000));
        onHost(h, a, "GET", "/api/v1/lawyer/expenses", null).andExpect(jsonPath("$.sumMinor").value(80000)).andExpect(jsonPath("$.data.length()").value(2));
        onHost(h, a, "GET", "/api/v1/lawyer/finance", null).andExpect(jsonPath("$.expensesInRangeMinor").value(80000)).andExpect(jsonPath("$.profitInRangeMinor").value(220000))
                .andExpect(jsonPath("$.expensesByCategory[0].category").value("RENT"));
        onHost(h, a, "DELETE", "/api/v1/lawyer/expenses/" + e1, null).andExpect(status().isNoContent());
        onHost(h, a, "DELETE", "/api/v1/lawyer/expenses/" + e1, null).andExpect(status().isNotFound());
        // another office cannot see this receipt
        Tenant other = onboard("LAWYER");
        onHost(other.host(), other.access(), "GET", "/api/v1/lawyer/payments/" + paymentId + "/receipt", null).andExpect(status().isNotFound());
    }
}
