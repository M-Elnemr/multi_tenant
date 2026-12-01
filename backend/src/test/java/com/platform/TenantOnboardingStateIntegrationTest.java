package com.platform;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

/** «ابدأ موقعك» remembers per business what the owner decided: dismissed, finished, skipped steps, and which fields still hold example text. */
class TenantOnboardingStateIntegrationTest extends IntegrationTestBase {
    static final String URL = "/api/v1/tenant/onboarding";

    @Test
    void startsActiveAndRemembersStepsDemoTextDismissAndCompletionForEveryBusinessType() throws Exception {
        for (String type : new String[] {"STORE", "CLINIC", "LAWYER"}) {
            Tenant t = onboard(type);
            onHost(t.host(), t.access(), "GET", URL, null).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true)).andExpect(jsonPath("$.dismissed").value(false)).andExpect(jsonPath("$.steps").isEmpty());

            // a skipped step, and two fields that now hold example text
            onHost(t.host(), t.access(), "PATCH", URL, "{\"steps\":{\"identity\":{\"state\":\"skipped\",\"demoAdd\":[\"bio\",\"headline\"]}}}").andExpect(status().isOk())
                    .andExpect(jsonPath("$.steps.identity.state").value("skipped")).andExpect(jsonPath("$.steps.identity.demo.length()").value(2));
            // another step does not disturb the first; editing a text removes it from the demo list
            onHost(t.host(), t.access(), "PATCH", URL, "{\"steps\":{\"contact\":{\"state\":\"done\"},\"identity\":{\"demoRemove\":[\"bio\"]}}}").andExpect(status().isOk())
                    .andExpect(jsonPath("$.steps.contact.state").value("done")).andExpect(jsonPath("$.steps.identity.state").value("skipped")).andExpect(jsonPath("$.steps.identity.demo[0]").value("headline"))
                    .andExpect(jsonPath("$.steps.identity.demo.length()").value(1));
            // clearing a step's state and its last demo field removes the step altogether
            onHost(t.host(), t.access(), "PATCH", URL, "{\"steps\":{\"identity\":{\"state\":\"\",\"demoRemove\":[\"headline\"]}}}").andExpect(jsonPath("$.steps.identity").doesNotExist());

            onHost(t.host(), t.access(), "PATCH", URL, "{\"dismissed\":true}").andExpect(jsonPath("$.active").value(false)).andExpect(jsonPath("$.dismissed").value(true));
            onHost(t.host(), t.access(), "PATCH", URL, "{\"dismissed\":false,\"completed\":true}").andExpect(jsonPath("$.active").value(false)).andExpect(jsonPath("$.completedAt").isNotEmpty());
            onHost(t.host(), t.access(), "PATCH", URL, "{\"completed\":false}").andExpect(jsonPath("$.active").value(true));
            onHost(t.host(), t.access(), "GET", URL, null).andExpect(jsonPath("$.steps.contact.state").value("done"));   // it was saved
        }
    }

    @Test
    void validatesInputAndKeepsBusinessesApart() throws Exception {
        Tenant a = onboard("LAWYER"), b = onboard("LAWYER");
        onHost(a.host(), a.access(), "PATCH", URL, "{\"steps\":{\"Bad Key!\":{\"state\":\"done\"}}}").andExpect(status().isBadRequest());
        onHost(a.host(), a.access(), "PATCH", URL, "{\"steps\":{\"x\":{\"state\":\"finished\"}}}").andExpect(status().isBadRequest());
        onHost(a.host(), a.access(), "PATCH", URL, "{\"steps\":{\"x\":{\"demoAdd\":[\"bad key with spaces\"]}}}").andExpect(status().isBadRequest());
        onHost(a.host(), a.access(), "PATCH", URL, "{\"steps\":{\"x\":{\"state\":\"done\"}},\"dismissed\":true}").andExpect(status().isOk());
        onHost(b.host(), b.access(), "GET", URL, null).andExpect(jsonPath("$.dismissed").value(false)).andExpect(jsonPath("$.steps").isEmpty());
        onHost(a.host(), null, "GET", URL, null).andExpect(status().isUnauthorized());
        onHost(a.host(), b.access(), "GET", URL, null).andExpect(status().isForbidden());   // another business's owner has no access here
    }
}
