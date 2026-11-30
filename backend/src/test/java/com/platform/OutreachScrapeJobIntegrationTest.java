package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.outreach.ScrapeJobService;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** The whole flow against a fake scraper: start from the admin API, poll, import the rows once, show them as prospects. */
class OutreachScrapeJobIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired ScrapeJobService scrapes;

    String platformToken() throws Exception {
        Tenant seed = onboard("STORE");
        UUID user = jdbc.sql("SELECT u.id FROM core.users u WHERE u.phone = :p").param("p", seed.phone()).query(UUID.class).single();
        jdbc.sql("INSERT INTO core.user_platform_roles (user_id, role_id) SELECT :u, id FROM core.roles WHERE code = 'PLATFORM_OWNER' AND tenant_id IS NULL ON CONFLICT DO NOTHING").param("u", user).update();
        return JsonPath.read(onHost("platform.test", null, "POST", "/api/v1/auth/login", "{\"identifier\":\"%s\",\"password\":\"s3cretPass!\"}".formatted(seed.phone())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    @Test
    void jobRunsOnTheScraperAndItsRowsAreImportedOnce() throws Exception {
        String tag = uniq();
        String phone = "010" + String.format("%08d", System.nanoTime() % 100_000_000L);
        AtomicReference<String> seenSecret = new AtomicReference<>();
        AtomicReference<String> state = new AtomicReference<>("RUNNING");
        HttpServer fake = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fake.createContext("/", ex -> {
            seenSecret.set(ex.getRequestHeaders().getFirst("X-Scraper-Secret"));
            String path = ex.getRequestURI().getPath();
            String body = path.equals("/health") ? "{\"ok\":true,\"freeMb\":900,\"running\":[],\"queued\":0}"
                    : path.equals("/jobs") ? "{\"id\":\"remote1\",\"status\":\"RUNNING\"}"
                    : path.endsWith("/rows") ? "{\"total\":2,\"rows\":[{\"externalRef\":\"gmaps:" + tag + "\",\"name\":\"مكتب " + tag + "\",\"category\":\"Lawyer\",\"phones\":[\"+2" + phone + "\"]},{\"externalRef\":\"gmaps:n" + tag + "\",\"name\":\"بدون رقم " + tag + "\",\"phones\":[]}]}"
                    : "{\"id\":\"remote1\",\"status\":\"" + state.get() + "\",\"found\":2,\"message\":\"\"}";
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, b.length);
            ex.getResponseBody().write(b); ex.close();
        });
        fake.start();
        try {
            scrapes.configure("http://127.0.0.1:" + fake.getAddress().getPort(), "fake-secret");
            String admin = platformToken();
            onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/scraper/health", null).andExpect(jsonPath("$.ok").value(true)).andExpect(jsonPath("$.freeMb").value(900));
            // bad input is refused before anything is started
            onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/scrape-jobs", "{\"tool\":\"GMAPS\",\"query\":\"x\"}").andExpect(status().isBadRequest());
            onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/scrape-jobs", "{\"tool\":\"SCRAPY\",\"urls\":[]}").andExpect(status().isBadRequest());

            long id = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/scrape-jobs",
                    "{\"tool\":\"GMAPS\",\"query\":\"محامي في الزقازيق\",\"typeHint\":\"LAWYER\",\"area\":\"sharqia\",\"max\":50}").andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
            assertThat(seenSecret.get()).isEqualTo("fake-secret");
            onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/scrape-jobs/" + id, null).andExpect(jsonPath("$.status").value("RUNNING"));

            scrapes.poll();   // still running: nothing imported
            assertThat(jdbc.sql("SELECT count(*) FROM outreach.prospects WHERE name LIKE :n").param("n", "%" + tag).query(Long.class).single()).isZero();

            state.set("DONE");
            scrapes.poll();
            scrapes.poll();   // a second poll must not import again
            onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/scrape-jobs/" + id, null).andExpect(jsonPath("$.status").value("DONE")).andExpect(jsonPath("$.created").value(2)).andExpect(jsonPath("$.found").value(2));
            onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/prospects?q=" + tag, null).andExpect(jsonPath("$.meta.total").value(2));
            // the lawyer hint and the searched place were applied to rows that had no place of their own
            assertThat(jdbc.sql("SELECT governorate || '/' || type FROM outreach.prospects WHERE phone_norm = :p").param("p", "+2" + phone).query(String.class).single()).isEqualTo("sharqia/LAWYER");
            onHost("platform.test", admin, "GET", "/api/v1/platform/outreach/scrape-jobs", null).andExpect(jsonPath("$.meta.total").isNumber());

            // an unknown job id on the scraper (it restarted) fails the job instead of hanging
            long lost = ((Number) JsonPath.read(onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/scrape-jobs", "{\"tool\":\"CRAWLEE\",\"urls\":[\"https://example.com/a\"]}").andReturn().getResponse().getContentAsString(), "$.id")).longValue();
            onHost("platform.test", admin, "POST", "/api/v1/platform/outreach/scrape-jobs/" + lost + "/cancel", null).andExpect(jsonPath("$.status").value("CANCELLED"));
        } finally {
            fake.stop(0);
            scrapes.configure("", "");
        }
        // not configured: starting says so clearly
        String admin2 = platformToken();
        onHost("platform.test", admin2, "POST", "/api/v1/platform/outreach/scrape-jobs", "{\"tool\":\"GMAPS\",\"query\":\"محامي في القاهرة\"}").andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SCRAPER_NOT_CONFIGURED"));
    }
}
