package com.platform;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.platform.outreach.ImportTokenService;
import com.platform.outreach.ProspectNormalizer;
import com.platform.outreach.ImportRow;
import com.platform.outreach.TypeClassifier;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

class OutreachImportIntegrationTest extends IntegrationTestBase {
    @Autowired ImportTokenService tokens;
    @Autowired JdbcClient jdbc;

    private static ImportRow row(String ref, String name, String category, String phone, String city) {
        return new ImportRow(ref, name, category, phone == null ? List.of() : List.of(phone), null, city, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void classifierAndNormalizer() {
        assertEquals("LAWYER", TypeClassifier.classify("مكتب محاماة", "الأستاذ أحمد", null));
        assertEquals("CLINIC", TypeClassifier.classify("Dental clinic", "Smile", null));
        assertEquals("SERVICE", TypeClassifier.classify("", "صالون ليلى", null));
        assertEquals("STORE", TypeClassifier.classify("", "Nile Mart", "STORE"));
        var c = ProspectNormalizer.clean(row("a", "  عيادة   النور ", "clinic", "٠١٠١٢٣٤٥٦٧٨", "الزقازيق"), null);
        assertEquals("+201012345678", c.phoneNorm());
        assertEquals("sharqia", c.governorate());
        assertNull(ProspectNormalizer.clean(row("b", "  ", null, null, null), null));
        assertNull(ProspectNormalizer.clean(row("c", "Landline Co", null, "0552345678", "الزقازيق"), null).phoneNorm());   // a landline is never the message number
    }

    @Test
    void tokenIsRequiredAndImportIsIdempotentAndMerges() throws Exception {
        String local = "010" + String.format("%08d", System.nanoTime() % 100_000_000L), e164 = "+2" + local;
        String run = uniq();
        String body = """
                {"tool":"CSV","sourceKind":"FILE","runId":"run-%s","typeHint":"CLINIC","rows":[
                 {"externalRef":"r1-%s","name":"عيادة الشفاء %s","category":"clinic","phones":["%s"],"city":"الزقازيق"},
                 {"externalRef":"r2-%s","name":"","phones":["01011113333"]}]}
                """.formatted(uniq(), run, run, local, run);
        mvc.perform(post("/api/v1/platform/outreach/import/batch").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/platform/outreach/import/batch").header("X-Outreach-Token", "ot_wrong_wrong_wrong_wrong").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());

        String token = (String) tokens.create("test").get("token");
        mvc.perform(post("/api/v1/platform/outreach/import/batch").header("X-Outreach-Token", token).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.created").value(1)).andExpect(jsonPath("$.rejected").value(1));
        // the same batch again changes nothing
        mvc.perform(post("/api/v1/platform/outreach/import/batch").header("X-Outreach-Token", token).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.created").value(0)).andExpect(jsonPath("$.merged").value(1));
        // another tool finds the same phone: merged into the same prospect, empty fields filled, no second row
        String other = """
                {"tool":"GMAPS","sourceKind":"MAPS","runId":"g-%s","rows":[{"externalRef":"x-%s","name":"Al Shifaa Clinic","phones":["%s"],"website":"shifaa.example.com","governorate":"Sharkia"}]}
                """.formatted(uniq(), run, e164);
        mvc.perform(post("/api/v1/platform/outreach/import/batch").header("X-Outreach-Token", token).contentType(MediaType.APPLICATION_JSON).content(other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.created").value(0)).andExpect(jsonPath("$.merged").value(1));
        assertEquals(1, jdbc.sql("SELECT count(*) FROM outreach.prospects WHERE phone_norm = '" + e164 + "'").query(Long.class).single());
        assertEquals("https://shifaa.example.com", jdbc.sql("SELECT website FROM outreach.prospects WHERE phone_norm = '"+e164+"'").query(String.class).single());
        assertEquals(2, jdbc.sql("SELECT count(*) FROM outreach.prospect_sources s JOIN outreach.prospects p ON p.id = s.prospect_id WHERE p.phone_norm = '"+e164+"'").query(Long.class).single());
    }
}
