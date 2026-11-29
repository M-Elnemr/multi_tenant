package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** The public lawyer directory: live offices by place (district or its governorate) and practice area; an office can leave it; SEO fields on the public profile. */
class LawyerDirectoryIntegrationTest extends IntegrationTestBase {
    @Autowired com.platform.legal.LawyerDirectoryController directory;

    String body(org.springframework.test.web.servlet.ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    @Test
    void officesAreListedByPlaceAndAreaAndCanLeave() throws Exception {
        Tenant law = onboard("LAWYER");
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", """
                {"displayName":"Directory %s","officeCity":"المعادي","practiceAreas":[{"key":"criminal","title":"جنائي","description":"","icon":""},{"key":"family","title":"","description":"","icon":""}]}
                """.formatted(law.slug())).andExpect(status().isOk());
        directory.refresh();

        // district, its governorate and "everywhere" all find it; another governorate and another area do not
        for (String q : new String[]{"place=maadi", "place=cairo", "place=egypt", "place=maadi&area=criminal", ""})
            assertThat(body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers?pageSize=60&" + q, null).andExpect(status().isOk()))).contains(law.slug());
        assertThat(body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers?pageSize=60&place=giza", null))).doesNotContain(law.slug());
        assertThat(body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers?pageSize=60&place=maadi&area=tax", null))).doesNotContain(law.slug());

        String filters = body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers/filters", null).andExpect(status().isOk()));
        List<Map<String, Object>> combos = JsonPath.read(filters, "$.combos[?(@.place == 'maadi' && @.area == 'criminal')]");
        assertThat(combos).isNotEmpty();
        onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers/catalog", null).andExpect(status().isOk()).andExpect(jsonPath("$.places.length()").value(org.hamcrest.Matchers.greaterThan(27)));

        // the public profile carries the canonical host and the place for the website's SEO
        onHost(law.host(), null, "GET", "/api/v1/lawyer/public/profile", null).andExpect(jsonPath("$.place.key").value("maadi")).andExpect(jsonPath("$.canonicalHost").isString());

        // a picked place wins; a wrong key is refused; turning the listing off removes the office
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"governorate\":\"nowhere\"}").andExpect(status().isBadRequest());
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"governorate\":\"tanta\",\"googleReviewUrl\":\"http://x\"}").andExpect(status().isBadRequest());
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"governorate\":\"tanta\",\"listedInDirectory\":false}").andExpect(status().isOk());
        directory.refresh();
        assertThat(body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers?pageSize=60", null))).doesNotContain(law.slug());
        onHost(law.host(), law.access(), "PATCH", "/api/v1/lawyer/profile", "{\"listedInDirectory\":true}").andExpect(status().isOk());
        directory.refresh();
        assertThat(body(onHost("platform.test", null, "GET", "/api/v1/tenant/lawyers?pageSize=60&place=gharbia", null))).contains(law.slug());
    }
}
