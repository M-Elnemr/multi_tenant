package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/**
 * Lawyers phase 4: the client portal shows only what the lawyer shared (updates, documents), lets the client send documents and messages,
 * the office answers, and nobody else (another client, another office, no token) can read any of it.
 */
class LawyerClientPortalIntegrationTest extends IntegrationTestBase {
    static final byte[] PDF = pdf();

    static byte[] pdf() { byte[] b = Arrays.copyOf("%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII), 64); Arrays.fill(b, 9, 64, (byte) ' '); return b; }

    String ok(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    String upload(Tenant t, String token) throws Exception {
        String res = ok(onHost(t.host(), token, "POST", "/api/v1/files/presign", "{\"filename\":\"contract.pdf\",\"contentType\":\"application/pdf\",\"size\":%d,\"category\":\"LEGAL_DOCUMENT\"}".formatted(PDF.length)).andExpect(status().isOk()));
        mvc.perform(put((String) JsonPath.read(res, "$.uploadUrl")).header("Host", t.host()).contentType(MediaType.APPLICATION_PDF).content(PDF)).andExpect(status().isOk());
        return JsonPath.read(res, "$.fileId");
    }

    String clientToken(Tenant t, String clientId, String phone) throws Exception {
        String access = ok(onHost(t.host(), t.access(), "POST", "/api/v1/lawyer/clients/" + clientId + "/app-access", "{\"action\":\"ENABLE\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.whatsappQueued").value(false)));   // no linked WhatsApp in tests: the lawyer sends the text himself
        assertThat((String) JsonPath.read(access, "$.message")).contains("/portal");
        String temp = JsonPath.read(access, "$.password");
        String tok = JsonPath.read(ok(onHost(t.host(), null, "POST", "/api/v1/lawyer/portal/login", "{\"phone\":\"%s\",\"password\":\"%s\"}".formatted(phone, temp)).andExpect(status().isOk())), "$.accessToken");
        return JsonPath.read(ok(onHost(t.host(), tok, "POST", "/api/v1/lawyer/portal/change-password", "{\"currentPassword\":\"%s\",\"newPassword\":\"client-pass-1\"}".formatted(temp)).andExpect(status().isOk())), "$.accessToken");
    }

    @Test
    void theClientSeesOnlyWhatIsSharedSendsDocumentsAndMessages() throws Exception {
        Tenant law = onboard("LAWYER");
        String h = law.host(), a = law.access();
        String phone = nextPhone(), phone2 = nextPhone();
        String c = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"موكل البوابة\",\"phone\":\"%s\"}".formatted(phone))), "$.id");
        String c2 = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/clients", "{\"name\":\"موكل آخر\",\"phone\":\"%s\"}".formatted(phone2))), "$.id");
        String k = JsonPath.read(ok(onHost(h, a, "POST", "/api/v1/lawyer/cases", "{\"title\":\"دعوى البوابة\",\"clientIds\":[\"%s\"]}".formatted(c))), "$.id");
        String detail = ok(onHost(h, a, "POST", "/api/v1/lawyer/cases/" + k + "/actions", "{\"title\":\"تم قيد الدعوى\",\"notes\":\"رقم القيد 123\"}"));
        String actionId = JsonPath.read(detail, "$.actions[0].id");
        onHost(h, a, "POST", "/api/v1/lawyer/cases/" + k + "/actions", "{\"title\":\"ملاحظة داخلية\",\"notes\":\"سري\"}").andExpect(status().isOk());
        String officeFile = upload(law, a);
        detail = ok(onHost(h, a, "POST", "/api/v1/lawyer/cases/" + k + "/documents", "{\"fileId\":\"%s\",\"name\":\"صحيفة الدعوى\"}".formatted(officeFile)).andExpect(status().isOk()));
        String docId = JsonPath.read(detail, "$.documents[0].id");

        String tok = clientToken(law, c, phone);
        // nothing shared yet: no updates, no documents, and the office's file cannot be opened
        String kase = ok(onHost(h, tok, "GET", "/api/v1/lawyer/portal/cases/" + k, null).andExpect(status().isOk()).andExpect(jsonPath("$.updates.length()").value(0)).andExpect(jsonPath("$.documents.length()").value(0)));
        assertThat(kase).doesNotContain("سري");
        mvc.perform(get("/api/v1/files/" + officeFile + "/content").header("Host", h).header("Authorization", "Bearer " + tok)).andExpect(status().isNotFound());

        // the lawyer shares one update and the document
        onHost(h, a, "PUT", "/api/v1/lawyer/cases/" + k + "/actions/" + actionId + "/share", "{\"shared\":true}").andExpect(status().isOk());
        onHost(h, a, "PUT", "/api/v1/lawyer/cases/" + k + "/documents/" + docId + "/share", "{\"shared\":true}").andExpect(status().isOk()).andExpect(jsonPath("$.documents[0].sharedWithClient").value(true));
        kase = ok(onHost(h, tok, "GET", "/api/v1/lawyer/portal/cases/" + k, null).andExpect(jsonPath("$.updates.length()").value(1)).andExpect(jsonPath("$.updates[0].title").value("تم قيد الدعوى"))
                .andExpect(jsonPath("$.documents.length()").value(1)));
        assertThat(kase).doesNotContain("ملاحظة داخلية");
        mvc.perform(get("/api/v1/files/" + officeFile + "/content").header("Host", h).header("Authorization", "Bearer " + tok)).andExpect(status().isOk());

        // the client sends a document and a message; the office sees both and answers
        String clientFile = upload(law, tok);
        onHost(h, tok, "POST", "/api/v1/lawyer/portal/cases/" + k + "/documents", "{\"fileId\":\"%s\",\"name\":\"عقد الإيجار\"}".formatted(clientFile)).andExpect(status().isOk())
                .andExpect(jsonPath("$.documents.length()").value(2));
        onHost(h, a, "GET", "/api/v1/lawyer/cases/" + k, null).andExpect(jsonPath("$.documents[0].uploadedByClientName").value("موكل البوابة"));
        mvc.perform(get("/api/v1/files/" + clientFile + "/content").header("Host", h).header("Authorization", "Bearer " + a)).andExpect(status().isOk());
        onHost(h, tok, "POST", "/api/v1/lawyer/portal/messages", "{\"body\":\"\"}").andExpect(status().isBadRequest());
        onHost(h, tok, "POST", "/api/v1/lawyer/portal/messages", "{\"caseId\":\"%s\",\"body\":\"متى الجلسة القادمة؟\"}".formatted(k)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
        onHost(h, a, "GET", "/api/v1/lawyer/messages", null).andExpect(jsonPath("$.unread").value(1)).andExpect(jsonPath("$.items[0].name").value("موكل البوابة"));
        onHost(h, a, "GET", "/api/v1/lawyer/clients/" + c + "/messages", null).andExpect(jsonPath("$[0].body").value("متى الجلسة القادمة؟"));
        onHost(h, a, "GET", "/api/v1/lawyer/messages", null).andExpect(jsonPath("$.unread").value(0));
        onHost(h, a, "POST", "/api/v1/lawyer/clients/" + c + "/messages", "{\"body\":\"الجلسة يوم الأحد\"}").andExpect(status().isOk());
        onHost(h, tok, "GET", "/api/v1/lawyer/portal/messages", null).andExpect(jsonPath("$.length()").value(2)).andExpect(jsonPath("$[1].sender").value("OFFICE"));

        // another client of the office, another office, and a client token on the staff side see nothing
        String tok2 = clientToken(law, c2, phone2);
        onHost(h, tok2, "GET", "/api/v1/lawyer/portal/cases/" + k, null).andExpect(status().isNotFound());
        onHost(h, tok2, "POST", "/api/v1/lawyer/portal/cases/" + k + "/documents", "{\"fileId\":\"%s\"}".formatted(clientFile)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/files/" + officeFile + "/content").header("Host", h).header("Authorization", "Bearer " + tok2)).andExpect(status().isNotFound());
        onHost(h, tok2, "GET", "/api/v1/lawyer/portal/messages", null).andExpect(jsonPath("$.length()").value(0));
        onHost(h, tok, "GET", "/api/v1/lawyer/messages", null).andExpect(status().isForbidden());
        Tenant other = onboard("LAWYER");
        onHost(other.host(), other.access(), "GET", "/api/v1/lawyer/clients/" + c + "/messages", null).andExpect(status().isNotFound());
        // access turned off: the client is out of the portal at once
        onHost(h, a, "POST", "/api/v1/lawyer/clients/" + c + "/app-access", "{\"action\":\"DISABLE\"}").andExpect(status().isOk());
        onHost(h, tok, "GET", "/api/v1/lawyer/portal/messages", null).andExpect(status().isForbidden());
    }
}
