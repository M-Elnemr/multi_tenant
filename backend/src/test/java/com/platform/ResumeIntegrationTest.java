package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.platform.chat.AiProvider.Turn;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.ResultActions;

/** Elmanassa Resume end to end through the HTTP API: accounts, profile and sections, publishing, files, CVs and PDFs, ATS, cover letters, and what one person can never reach of another's. */
class ResumeIntegrationTest extends IntegrationTestBase {
    @Autowired JdbcClient jdbc;
    @Autowired com.platform.shared.RateLimitStore limiter;

    record User(String email, String token, String username) {}

    @BeforeEach
    void clean() { limiter.clearAll(); FakeAiProvider.reset(); }

    String json(ResultActions r) throws Exception { return r.andReturn().getResponse().getContentAsString(); }

    ResultActions call(String token, String method, String path, String body) throws Exception {
        MockHttpServletRequestBuilder b = switch (method) { case "POST" -> post(path); case "PUT" -> put(path); case "DELETE" -> delete(path); default -> get(path); };
        b.header("Host", "platform.test");
        if (token != null) b.header("X-Resume-Token", token);
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }

    User register(String name, String lang) throws Exception {
        String email = "u" + uniq() + "@example.com";
        String r = json(call(null, "POST", "/api/v1/resume/auth/register", "{\"fullName\":\"%s\",\"email\":\"%s\",\"password\":\"Passw0rd!x\",\"lang\":\"%s\",\"headline\":\"Android Engineer\"}".formatted(name, email, lang)).andExpect(status().isCreated()));
        String token = JsonPath.read(r, "$.token");
        String username = JsonPath.read(json(call(token, "GET", "/api/v1/resume/me/profile", null)), "$.username");
        return new User(email, token, username);
    }

    String exp(User u, String company, String lang) throws Exception {
        return JsonPath.read(json(call(u.token(), "POST", "/api/v1/resume/me/sections/experience",
                "{\"lang\":\"%s\",\"company\":\"%s\",\"position\":\"Senior Engineer\",\"startDate\":\"2019-03\",\"current\":true,\"description\":\"Led a team of five.\",\"achievements\":[\"Cut load time by 38%%\",\"Shipped 12 releases\"],\"technologies\":[\"Kotlin\",\"Compose\"]}".formatted(lang, company)).andExpect(status().isCreated())), "$.id");
    }

    static String firstOf(Object arr) { return ((List<?>) arr).get(0).toString(); }

    static byte[] png() throws Exception {
        BufferedImage img = new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        ImageIO.write(img, "png", o);
        return o.toByteArray();
    }

    ResultActions upload(String token, String kind, String name, byte[] data, String path) throws Exception {
        var req = multipart(path).file(new MockMultipartFile("file", name, "application/octet-stream", data)).header("Host", "platform.test");
        if (kind != null) req.param("kind", kind);
        if (token != null) req.header("X-Resume-Token", token);
        return mvc.perform(req);
    }

    // ---------------------------------------------------------------------------------------------------------------------------------------

    @Test
    void accountsRegisterSignInAndAreIsolated() throws Exception {
        String same = "Mahmoud " + uniq().replaceAll("[0-9]", "q");
        User a = register(same, "en");
        assertThat(a.username()).isEqualTo(same.toLowerCase().replace(' ', '-'));
        // duplicate email, weak password, bad email
        call(null, "POST", "/api/v1/resume/auth/register", "{\"fullName\":\"X Y\",\"email\":\"%s\",\"password\":\"Passw0rd!x\"}".formatted(a.email().toUpperCase())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
        call(null, "POST", "/api/v1/resume/auth/register", "{\"fullName\":\"X Y\",\"email\":\"n%s@example.com\",\"password\":\"short\"}".formatted(uniq())).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.password").value("weak_password"));
        call(null, "POST", "/api/v1/resume/auth/register", "{\"fullName\":\"X Y\",\"email\":\"not-an-email\",\"password\":\"Passw0rd!x\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.email").value("invalid_email"));
        // a second person with the same name gets a different address
        assertThat(register(same, "en").username()).isEqualTo(a.username() + "-2");
        // sign in: wrong password is refused, right one works, the shop/clinic login does not know this account
        call(null, "POST", "/api/v1/resume/auth/login", "{\"email\":\"%s\",\"password\":\"wrong-pass1\"}".formatted(a.email())).andExpect(status().isUnauthorized());
        String login = json(call(null, "POST", "/api/v1/resume/auth/login", "{\"email\":\"%s\",\"password\":\"Passw0rd!x\"}".formatted(a.email())).andExpect(status().isOk()));
        String t2 = JsonPath.read(login, "$.token");
        call(t2, "GET", "/api/v1/resume/me", null).andExpect(status().isOk()).andExpect(jsonPath("$.accountType").value("EMPLOYEE")).andExpect(jsonPath("$.email").value(a.email().toLowerCase()));
        mvc.perform(post("/api/v1/auth/login").header("Host", "platform.test").contentType(MediaType.APPLICATION_JSON).content("{\"identifier\":\"%s\",\"password\":\"Passw0rd!x\"}".formatted(a.email()))).andExpect(status().is4xxClientError());
        // no token / garbage token
        call(null, "GET", "/api/v1/resume/me", null).andExpect(status().isUnauthorized());
        call("nonsense", "GET", "/api/v1/resume/me/cvs", null).andExpect(status().isUnauthorized());
        // logout kills the token; the tenant API never accepts it
        call(t2, "POST", "/api/v1/resume/auth/logout", null).andExpect(status().isOk());
        call(t2, "GET", "/api/v1/resume/me", null).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/me").header("Host", "platform.test").header("X-Resume-Token", a.token()).header("Authorization", "Bearer " + a.token())).andExpect(status().isUnauthorized());
        // login is throttled per email
        for (int i = 0; i < 8; i++) call(null, "POST", "/api/v1/resume/auth/login", "{\"email\":\"%s\",\"password\":\"wrong-pass1\"}".formatted(a.email()));
        call(null, "POST", "/api/v1/resume/auth/login", "{\"email\":\"%s\",\"password\":\"Passw0rd!x\"}".formatted(a.email())).andExpect(status().isTooManyRequests());
    }

    @Test
    void passwordResetAndChange() throws Exception {
        User a = register("Sara Ali", "en");
        // mail is off in tests: the reset request says so instead of pretending
        call(null, "POST", "/api/v1/resume/auth/forgot", "{\"email\":\"%s\"}".formatted(a.email())).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MAIL_DISABLED"));
        // a reset token (stored hashed) works once, and signs every device out
        String raw = "reset-token-" + uniq();
        jdbc.sql("INSERT INTO resume.reset_tokens (token_hash, account_id, purpose, expires_at) SELECT :h, id, 'RESET', now() + interval '1 hour' FROM resume.accounts WHERE email = :e")
                .param("h", com.platform.resume.ResumeAccounts.hash(raw)).param("e", a.email()).update();
        call(null, "POST", "/api/v1/resume/auth/reset", "{\"token\":\"%s\",\"password\":\"NewPassw0rd9\"}".formatted(raw)).andExpect(status().isOk());
        call(null, "POST", "/api/v1/resume/auth/reset", "{\"token\":\"%s\",\"password\":\"AnotherPass1\"}".formatted(raw)).andExpect(status().isBadRequest());
        call(a.token(), "GET", "/api/v1/resume/me", null).andExpect(status().isUnauthorized());
        String t = JsonPath.read(json(call(null, "POST", "/api/v1/resume/auth/login", "{\"email\":\"%s\",\"password\":\"NewPassw0rd9\"}".formatted(a.email())).andExpect(status().isOk())), "$.token");
        call(t, "POST", "/api/v1/resume/me/password", "{\"currentPassword\":\"nope\",\"newPassword\":\"Changed1234\"}").andExpect(status().isUnauthorized());
        call(t, "POST", "/api/v1/resume/me/password", "{\"currentPassword\":\"NewPassw0rd9\",\"newPassword\":\"Changed1234\"}").andExpect(status().isOk());
    }

    @Test
    void profileAndSectionsCrudWithValidation() throws Exception {
        User u = register("Layla Hassan", "ar");
        String t = u.token();
        call(t, "PUT", "/api/v1/resume/me/profile/texts/ar", "{\"fullName\":\"ليلى حسن\",\"headline\":\"مصممة منتجات\",\"summary\":\"مصممة بخبرة سبع سنوات في تصميم تطبيقات الجوال.\",\"location\":\"القاهرة\",\"specialties\":[\"UX\",\"UI\"]}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.headline").value("مصممة منتجات")).andExpect(jsonPath("$.specialties[1]").value("UI"));
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"links\":[{\"kind\":\"linkedin\",\"url\":\"https://linkedin.com/in/layla\"}],\"phone\":\"+201001234567\",\"field\":\"design\"}").andExpect(status().isOk()).andExpect(jsonPath("$.links[0].kind").value("linkedin"));
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"links\":[{\"kind\":\"linkedin\",\"url\":\"javascript:alert(1)\"}]}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.links").value("invalid_url"));
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"phone\":\"call me\"}").andExpect(status().isBadRequest());
        // experience: validation, create, update, reorder, delete
        call(t, "POST", "/api/v1/resume/me/sections/experience", "{\"lang\":\"ar\",\"company\":\"\",\"position\":\"X\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.company").value("required"));
        call(t, "POST", "/api/v1/resume/me/sections/experience", "{\"lang\":\"ar\",\"company\":\"A\",\"position\":\"B\",\"startDate\":\"2020-05\",\"endDate\":\"2019-01\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.endDate").value("end_before_start"));
        call(t, "POST", "/api/v1/resume/me/sections/experience", "{\"lang\":\"en\",\"company\":\"A\",\"position\":\"B\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("LANG_NOT_ENABLED"));
        String e1 = exp(u, "شركة النيل", "ar"), e2 = exp(u, "Acme", "ar");
        String upd = json(call(t, "PUT", "/api/v1/resume/me/sections/experience/" + e1, "{\"position\":\"مدير تصميم\",\"endDate\":\"2023-02\",\"current\":false}").andExpect(status().isOk()));
        assertThat(JsonPath.<String>read(upd, "$.position")).isEqualTo("مدير تصميم");
        assertThat(JsonPath.<String>read(upd, "$.endDate")).isEqualTo("2023-02-01");
        assertThat(JsonPath.<List<String>>read(upd, "$.achievements")).containsExactly("Cut load time by 38%", "Shipped 12 releases");
        call(t, "POST", "/api/v1/resume/me/sections/experience/reorder", "{\"ids\":[\"%s\",\"%s\"]}".formatted(e2, e1)).andExpect(status().isOk());
        assertThat(JsonPath.<List<String>>read(json(call(t, "GET", "/api/v1/resume/me/sections/experience?lang=ar", null)), "$[*].id")).containsExactly(e2, e1);
        call(t, "DELETE", "/api/v1/resume/me/sections/experience/" + e2, null).andExpect(status().isOk());
        call(t, "GET", "/api/v1/resume/me/sections/experience?lang=ar", null).andExpect(jsonPath("$.length()").value(1));
        // every other section can be created
        call(t, "POST", "/api/v1/resume/me/sections/education", "{\"lang\":\"ar\",\"institution\":\"جامعة القاهرة\",\"degree\":\"بكالوريوس\",\"fieldOfStudy\":\"فنون تطبيقية\",\"startDate\":\"2010-09\",\"endDate\":\"2014-06\"}").andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/skills", "{\"lang\":\"ar\",\"name\":\"Figma\",\"category\":\"أدوات\",\"level\":5,\"years\":6,\"primary\":true}").andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/skills", "{\"lang\":\"ar\",\"name\":\"Figma\",\"level\":9}").andExpect(status().isBadRequest());
        call(t, "POST", "/api/v1/resume/me/sections/languages", "{\"lang\":\"ar\",\"name\":\"العربية\",\"level\":\"native\"}").andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/languages", "{\"lang\":\"ar\",\"name\":\"X\",\"level\":\"godlike\"}").andExpect(status().isBadRequest());
        call(t, "POST", "/api/v1/resume/me/sections/certificates", "{\"lang\":\"ar\",\"name\":\"Google UX\",\"issuer\":\"Google\",\"issueDate\":\"2021-05\",\"credentialUrl\":\"https://example.com/c\"}").andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/extras", "{\"lang\":\"ar\",\"kind\":\"award\",\"title\":\"جائزة التصميم\",\"organization\":\"نقابة\",\"eventDate\":\"2022-12\"}").andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/extras", "{\"lang\":\"ar\",\"kind\":\"nonsense\",\"title\":\"x\"}").andExpect(status().isBadRequest());
        call(t, "POST", "/api/v1/resume/me/sections/projects", "{\"lang\":\"ar\",\"name\":\"تطبيق مصر\",\"description\":\"تصميم كامل\",\"technologies\":[\"Figma\"],\"demoUrl\":\"https://example.com/demo\",\"repoUrl\":\"ftp://nope\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.repoUrl").value("invalid_url"));
        call(t, "POST", "/api/v1/resume/me/sections/nope", "{\"lang\":\"ar\"}").andExpect(status().isNotFound());
        // script-looking text is stored as plain text (it is escaped when rendered), control characters are dropped
        String xss = json(call(t, "POST", "/api/v1/resume/me/sections/projects", "{\"lang\":\"ar\",\"name\":\"<img src=x onerror=alert(1)>\\u0007\",\"description\":\"ok\"}").andExpect(status().isCreated()));
        assertThat(JsonPath.<String>read(xss, "$.name")).isEqualTo("<img src=x onerror=alert(1)>");
        // completion goes up with real data and lists what is missing
        String comp = json(call(t, "GET", "/api/v1/resume/me/completion", null));
        assertThat(JsonPath.<Integer>read(comp, "$.percent")).isBetween(50, 100);
        assertThat(JsonPath.<List<Boolean>>read(comp, "$.items[?(@.key=='photo')].done")).containsExactly(false);
    }

    @Test
    void publishingControlsWhatTheWorldSeesAndUsernamesRedirect() throws Exception {
        User u = register("Omar Khaled", "en");
        String t = u.token();
        String nu = "omar-" + uniq();
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"contactEmail\":\"omar@example.com\",\"phone\":\"+201002223334\",\"showEmail\":false,\"showPhone\":true}").andExpect(status().isOk());
        call(t, "PUT", "/api/v1/resume/me/profile/texts/en", "{\"fullName\":\"Omar Khaled\",\"headline\":\"Backend Engineer\",\"summary\":\"Backend engineer.\"}").andExpect(status().isOk());
        exp(u, "Acme", "en");
        call(t, "POST", "/api/v1/resume/me/sections/extras", "{\"lang\":\"en\",\"kind\":\"reference\",\"title\":\"Boss Name\",\"description\":\"call him\"}").andExpect(status().isCreated());
        // a draft is not public
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(status().isNotFound());
        assertThat(json(call(null, "GET", "/api/v1/resume/public/sitemap", null))).doesNotContain(u.username());
        // publishing needs a name and a headline
        User bare = register("Bare Bones", "en");
        call(bare.token(), "PUT", "/api/v1/resume/me/profile/texts/en", "{\"fullName\":\"Bare Bones\",\"headline\":\"\"}").andExpect(status().isOk());
        call(bare.token(), "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PROFILE_INCOMPLETE"));
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk()).andExpect(jsonPath("$.published").value(true));
        String pub = json(call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(status().isOk()));
        assertThat(JsonPath.<String>read(pub, "$.fullName")).isEqualTo("Omar Khaled");
        // contact: only what the person chose to show
        assertThat(JsonPath.<Map<String, Object>>read(pub, "$.contact")).containsKey("phone").doesNotContainKey("email");
        assertThat(pub).doesNotContain("omar@example.com").doesNotContain(u.email());
        // references are hidden by default, even though the person typed one
        assertThat(JsonPath.<List<String>>read(pub, "$.order")).contains("experience").doesNotContain("references");
        assertThat(JsonPath.<Integer>read(pub, "$.sections.references.length()")).isEqualTo(1);
        // the other language is not enabled: not found
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username() + "?lang=ar", null).andExpect(status().isNotFound());
        assertThat(json(call(null, "GET", "/api/v1/resume/public/sitemap", null))).contains(u.username());
        // private visibility hides it again; so does unpublishing
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"visibility\":\"PRIVATE\"}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(status().isNotFound());
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"visibility\":\"PUBLIC\"}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(status().isOk());
        // username change: validation, collision, then the old address redirects
        call(t, "POST", "/api/v1/resume/me/profile/username", "{\"username\":\"Bad Name!\"}").andExpect(status().isBadRequest());
        call(t, "POST", "/api/v1/resume/me/profile/username", "{\"username\":\"dashboard\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.fields.username").value("reserved"));
        call(t, "POST", "/api/v1/resume/me/profile/username", "{\"username\":\"%s\"}".formatted(bare.username())).andExpect(status().isConflict());
        call(t, "GET", "/api/v1/resume/me/profile/username-check?u=" + bare.username(), null).andExpect(jsonPath("$.available").value(false));
        call(t, "POST", "/api/v1/resume/me/profile/username", "{\"username\":\"" + nu + "\"}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + nu, null).andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(status().isOk()).andExpect(jsonPath("$.redirectTo").value(nu));
        // the freed old address cannot be taken by someone else (it must keep redirecting)
        call(bare.token(), "POST", "/api/v1/resume/me/profile/username", "{\"username\":\"%s\"}".formatted(u.username())).andExpect(status().isConflict());
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":false}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + nu, null).andExpect(status().isNotFound());
        // visits are counted for published profiles only, once per visitor and half hour
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk());
        call(null, "POST", "/api/v1/resume/public/profiles/" + nu + "/view", null).andExpect(status().isOk());
        call(null, "POST", "/api/v1/resume/public/profiles/" + nu + "/view", null).andExpect(status().isOk());
        call(t, "GET", "/api/v1/resume/me/overview", null).andExpect(jsonPath("$.views.total30").value(1)).andExpect(jsonPath("$.path").value("/employee/" + nu));
    }

    @Test
    void cvsPdfsAndAtsAreReal() throws Exception {
        User u = register("Nour Salem", "en");
        String t = u.token();
        call(t, "PUT", "/api/v1/resume/me/profile/texts/en", "{\"fullName\":\"Nour Salem\",\"headline\":\"Senior Android Engineer\",\"summary\":\"Android engineer with nine years of experience shipping consumer apps at scale, strong in Kotlin and Compose, comfortable owning a feature from design to release.\",\"location\":\"Cairo, Egypt\"}").andExpect(status().isOk());
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"phone\":\"+201001112223\"}").andExpect(status().isOk());
        exp(u, "Acme", "en");
        for (String s : List.of("Kotlin", "Compose", "Coroutines", "Room", "Retrofit", "Kafka"))
            call(t, "POST", "/api/v1/resume/me/sections/skills", "{\"lang\":\"en\",\"name\":\"%s\",\"category\":\"Tech\",\"level\":4}".formatted(s)).andExpect(status().isCreated());
        call(t, "POST", "/api/v1/resume/me/sections/education", "{\"lang\":\"en\",\"institution\":\"Cairo University\",\"degree\":\"B.Sc.\",\"fieldOfStudy\":\"Computer Engineering\",\"startDate\":\"2010-09\",\"endDate\":\"2014-06\"}").andExpect(status().isCreated());

        for (String tpl : List.of("executive", "modern", "ats", "technical", "creative")) {
            String cv = json(call(t, "POST", "/api/v1/resume/me/cvs", "{\"name\":\"My %s CV\",\"template\":\"%s\",\"lang\":\"en\"}".formatted(tpl, tpl)).andExpect(status().isCreated()));
            String id = JsonPath.read(cv, "$.id");
            var pdf = call(t, "GET", "/api/v1/resume/me/cvs/" + id + "/pdf", null).andExpect(status().isOk()).andReturn().getResponse();
            assertThat(pdf.getContentType()).isEqualTo("application/pdf");
            byte[] bytes = pdf.getContentAsByteArray();
            assertThat(new String(bytes, 0, 5)).isEqualTo("%PDF-");
            String text = com.platform.resume.PdfTools.text(bytes);
            assertThat(text).contains("Nour Salem").contains("Acme").contains("Kotlin").contains("Cairo University");
            var png = call(t, "GET", "/api/v1/resume/me/cvs/" + id + "/preview?page=1", null).andExpect(status().isOk()).andReturn().getResponse();
            assertThat(png.getContentType()).isEqualTo("image/png");
            assertThat(png.getContentAsByteArray().length).isGreaterThan(5000);
        }
        // ATS on the plain template: real score, rules, extraction coverage; honest disclaimer flag
        String ats = firstOf(JsonPath.<Object>read(json(call(t, "GET", "/api/v1/resume/me/cvs", null)), "$[?(@.template=='ats')].id"));
        String rep = json(call(t, "POST", "/api/v1/resume/me/cvs/" + ats + "/ats", "{}").andExpect(status().isOk()));
        assertThat(JsonPath.<Integer>read(rep, "$.score")).isBetween(70, 100);
        assertThat(JsonPath.<Boolean>read(rep, "$.disclaimer")).isTrue();
        assertThat(JsonPath.<Boolean>read(rep, "$.extraction.selectable")).isTrue();
        assertThat(JsonPath.<Boolean>read(rep, "$.extraction.fontsEmbedded")).isTrue();
        assertThat(JsonPath.<List<String>>read(rep, "$.critical")).isEmpty();
        // the same data in the multi-column template gets a layout warning, so a lower or equal score
        String modern = firstOf(JsonPath.<Object>read(json(call(t, "GET", "/api/v1/resume/me/cvs", null)), "$[?(@.template=='modern')].id"));
        String repM = json(call(t, "POST", "/api/v1/resume/me/cvs/" + modern + "/ats", "{}").andExpect(status().isOk()));
        assertThat(JsonPath.<Integer>read(repM, "$.score")).isLessThanOrEqualTo(JsonPath.<Integer>read(rep, "$.score"));
        assertThat(JsonPath.<List<String>>read(repM, "$.warnings")).contains("layout_columns");
        // a CV with its contact removed gets a critical error and a capped score
        call(t, "PUT", "/api/v1/resume/me/cvs/" + ats, "{\"overrides\":{\"contact\":{\"email\":false,\"phone\":false,\"location\":false,\"links\":false}}}").andExpect(status().isOk());
        String bad = json(call(t, "POST", "/api/v1/resume/me/cvs/" + ats + "/ats", "{}").andExpect(status().isOk()));
        assertThat(JsonPath.<List<String>>read(bad, "$.critical")).contains("contact_info");
        assertThat(JsonPath.<Integer>read(bad, "$.score")).isLessThanOrEqualTo(59);
        call(t, "PUT", "/api/v1/resume/me/cvs/" + ats, "{\"overrides\":{}}").andExpect(status().isOk());

        // job description matching: matched / missing keywords, never edits the CV
        String jd = "We need a Senior Android Engineer. Requirements: 5+ years of experience with Kotlin and Jetpack Compose. Experience with GraphQL and Kubernetes is required. Preferred: Kafka. Strong Kotlin skills.";
        String match = json(call(t, "POST", "/api/v1/resume/me/cvs/" + ats + "/ats", "{\"jobText\":\"%s\",\"saveJob\":true,\"jobTitle\":\"Android\",\"jobCompany\":\"Acme\"}".formatted(jd)).andExpect(status().isOk()));
        assertThat(JsonPath.<List<String>>read(match, "$.keywords.matched[*].keyword")).contains("kotlin");
        assertThat(JsonPath.<List<String>>read(match, "$.keywords.missing[*].keyword")).contains("graphql", "kubernetes");
        assertThat(JsonPath.<List<String>>read(match, "$.keywords.relevantSkills")).contains("Kotlin", "Compose");
        assertThat(JsonPath.<Integer>read(match, "$.keywords.percent")).isBetween(1, 99);
        assertThat(JsonPath.<Boolean>read(match, "$.keywords.experience.gap")).isFalse();
        assertThat(JsonPath.<Integer>read(json(call(t, "GET", "/api/v1/resume/me/jobs", null)), "$.length()")).isEqualTo(1);
        // accepting a suggestion adds the skill to this CV only, and only when the person confirms they have it
        call(t, "POST", "/api/v1/resume/me/cvs/" + ats + "/skills", "{\"name\":\"GraphQL\"}").andExpect(status().isBadRequest());
        call(t, "POST", "/api/v1/resume/me/cvs/" + ats + "/skills", "{\"name\":\"GraphQL\",\"confirm\":true}").andExpect(status().isOk());
        assertThat(com.platform.resume.PdfTools.text(call(t, "GET", "/api/v1/resume/me/cvs/" + ats + "/pdf", null).andReturn().getResponse().getContentAsByteArray())).contains("GraphQL");
        assertThat(JsonPath.<List<String>>read(json(call(t, "GET", "/api/v1/resume/me/sections/skills?lang=en", null)), "$[*].name")).doesNotContain("GraphQL");
        // per-CV edits never touch the master profile
        String expId = JsonPath.read(json(call(t, "GET", "/api/v1/resume/me/sections/experience?lang=en", null)), "$[0].id");
        call(t, "PUT", "/api/v1/resume/me/cvs/" + modern, "{\"overrides\":{\"summary\":\"A shorter summary only for this CV.\",\"edits\":{\"experience\":{\"%s\":{\"description\":\"Edited for this job\"}}}}}".formatted(expId)).andExpect(status().isOk());
        assertThat(com.platform.resume.PdfTools.text(call(t, "GET", "/api/v1/resume/me/cvs/" + modern + "/pdf", null).andReturn().getResponse().getContentAsByteArray())).contains("A shorter summary only").contains("Edited for this job");
        call(t, "GET", "/api/v1/resume/me/sections/experience?lang=en", null).andExpect(jsonPath("$[0].description").value("Led a team of five."));
        call(t, "GET", "/api/v1/resume/me/completion", null).andExpect(status().isOk());
        // duplicate, rename, delete
        String dup = json(call(t, "POST", "/api/v1/resume/me/cvs/" + modern + "/duplicate", null).andExpect(status().isCreated()));
        assertThat(JsonPath.<String>read(dup, "$.name")).endsWith("(copy)");
        call(t, "DELETE", "/api/v1/resume/me/cvs/" + JsonPath.<String>read(dup, "$.id"), null).andExpect(status().isOk());
        call(t, "POST", "/api/v1/resume/me/cvs", "{\"template\":\"nonsense\"}").andExpect(status().isBadRequest());
        // history of reports is kept
        assertThat(JsonPath.<Integer>read(json(call(t, "GET", "/api/v1/resume/me/cvs/" + ats + "/ats", null)), "$.length()")).isGreaterThanOrEqualTo(3);
    }

    @Test
    void coverLettersAreWrittenFromRealFactsAndGuarded() throws Exception {
        User u = register("Hala Younis", "en");
        String t = u.token();
        call(t, "PUT", "/api/v1/resume/me/profile/texts/en", "{\"fullName\":\"Hala Younis\",\"headline\":\"Product Designer\",\"summary\":\"Designer.\"}").andExpect(status().isOk());
        exp(u, "Acme", "en");
        String letter = json(call(t, "POST", "/api/v1/resume/me/letters", "{\"company\":\"Globex\",\"jobTitle\":\"Lead Designer\",\"jobDescription\":\"Lead our design team.\",\"tone\":\"warm\",\"lang\":\"en\",\"hiringManager\":\"Dana Cole\"}").andExpect(status().isCreated()));
        String id = JsonPath.read(letter, "$.id");
        // the model first invents a number and a stock phrase; the guard asks again; the second draft is clean
        FakeAiProvider.SCRIPT.add(turns -> Turn.model("{\"greeting\":\"Dear Dana,\",\"paragraphs\":[\"I am passionate about design and led 400 designers.\",\"At Acme I cut load time by 38%.\"],\"closing\":\"Sincerely,\"}"));
        FakeAiProvider.SCRIPT.add(turns -> Turn.model("{\"greeting\":\"Dear Dana,\",\"paragraphs\":[\"Globex's Lead Designer role matches my work leading a team of five at Acme.\",\"At Acme I cut load time by 38% and shipped 12 releases.\"],\"closing\":\"Sincerely,\"}"));
        String g = json(call(t, "POST", "/api/v1/resume/me/letters/" + id + "/generate", null).andExpect(status().isOk()));
        assertThat(JsonPath.<String>read(g, "$.letter.body")).contains("Dear Dana,").contains("leading a team of five").contains("38%").doesNotContain("400").doesNotContain("passionate").endsWith("Hala Younis");
        assertThat(JsonPath.<List<Object>>read(g, "$.warnings")).isEmpty();
        assertThat(FakeAiProvider.lastRawSystem).contains("Never invent").contains("warm");
        // when the model keeps inventing, the letter is still saved but flagged for the person to fix
        FakeAiProvider.SCRIPT.add(turns -> Turn.model("{\"greeting\":\"Hello,\",\"paragraphs\":[\"I increased revenue by 900%.\"],\"closing\":\"Best,\"}"));
        FakeAiProvider.SCRIPT.add(turns -> Turn.model("{\"greeting\":\"Hello,\",\"paragraphs\":[\"I increased revenue by 900%.\"],\"closing\":\"Best,\"}"));
        String g2 = json(call(t, "POST", "/api/v1/resume/me/letters/" + id + "/generate", "{\"tone\":\"concise\"}").andExpect(status().isOk()));
        assertThat(JsonPath.<List<String>>read(g2, "$.warnings[*].value")).contains("900");
        assertThat(JsonPath.<String>read(g2, "$.letter.tone")).isEqualTo("concise");
        // an unusable answer keeps the saved letter and the inputs
        FakeAiProvider.SCRIPT.add(turns -> Turn.model("not json at all"));
        call(t, "POST", "/api/v1/resume/me/letters/" + id + "/generate", null).andExpect(status().isBadGateway()).andExpect(jsonPath("$.code").value("AI_BAD_ANSWER"));
        assertThat(JsonPath.<String>read(json(call(t, "GET", "/api/v1/resume/me/letters/" + id, null)), "$.body")).contains("900%");
        call(t, "GET", "/api/v1/resume/me/letters/" + id, null).andExpect(jsonPath("$.company").value("Globex"));
        // manual edit, rename, duplicate, pdf, delete
        call(t, "PUT", "/api/v1/resume/me/letters/" + id, "{\"name\":\"Globex letter\",\"body\":\"Dear Dana,\\n\\nMy own words about Globex.\\n\\nSincerely,\\nHala Younis\"}").andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Globex letter"));
        var pdf = call(t, "GET", "/api/v1/resume/me/letters/" + id + "/pdf", null).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(com.platform.resume.PdfTools.text(pdf.getContentAsByteArray())).contains("My own words about Globex").contains("Hala Younis").contains("Globex");
        String dup = json(call(t, "POST", "/api/v1/resume/me/letters/" + id + "/duplicate", null).andExpect(status().isCreated()));
        assertThat(JsonPath.<String>read(dup, "$.name")).endsWith("(copy)");
        call(t, "DELETE", "/api/v1/resume/me/letters/" + JsonPath.<String>read(dup, "$.id"), null).andExpect(status().isOk());
        call(t, "POST", "/api/v1/resume/me/letters", "{\"tone\":\"sarcastic\"}").andExpect(status().isBadRequest());
        // AI generation is limited per person
        limiter.clearAll();
        for (int i = 0; i < 15; i++) { FakeAiProvider.SCRIPT.add(turns -> Turn.model("{\"greeting\":\"Hi,\",\"paragraphs\":[\"Short note.\"],\"closing\":\"Thanks,\"}")); call(t, "POST", "/api/v1/resume/me/letters/" + id + "/generate", null).andExpect(status().isOk()); }
        call(t, "POST", "/api/v1/resume/me/letters/" + id + "/generate", null).andExpect(status().isTooManyRequests());
    }

    @Test
    void filesAreValidatedAndPrivateByDefault() throws Exception {
        User a = register("File Owner", "en"), b = register("Someone Else", "en");
        // a PNG becomes an avatar; text pretending to be an image is refused; documents must be PDF/JPG/PNG
        String av = json(upload(a.token(), "AVATAR", "me.png", png(), "/api/v1/resume/me/files").andExpect(status().isCreated()));
        String avId = JsonPath.read(av, "$.id");
        upload(a.token(), "AVATAR", "evil.png", "<html><script>alert(1)</script></html>".getBytes(), "/api/v1/resume/me/files").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("FILE_TYPE_NOT_ALLOWED"));
        upload(a.token(), "DOCUMENT", "notes.txt", "hello".getBytes(), "/api/v1/resume/me/files").andExpect(status().isBadRequest());
        upload(a.token(), "AVATAR", "big.png", new byte[7 * 1024 * 1024], "/api/v1/resume/me/files").andExpect(status().is4xxClientError());
        upload(null, "AVATAR", "me.png", png(), "/api/v1/resume/me/files").andExpect(status().isUnauthorized());
        byte[] pdfBytes = com.platform.resume.CvPdf.render(com.platform.resume.CvSamplesHook.english()).pdf();
        String doc = json(upload(a.token(), "DOCUMENT", "diploma.pdf", pdfBytes, "/api/v1/resume/me/files").andExpect(status().isCreated()));
        String docId = JsonPath.read(doc, "$.id");
        assertThat(JsonPath.<String>read(doc, "$.visibility")).isEqualTo("PRIVATE");
        // while not published nothing is public: not the picture, not the document
        call(null, "GET", "/api/v1/resume/public/media/" + avId, null).andExpect(status().isNotFound());
        call(null, "GET", "/api/v1/resume/public/media/" + docId, null).andExpect(status().isNotFound());
        call(null, "GET", "/api/v1/resume/me/files/" + docId + "/content", null).andExpect(status().isUnauthorized());
        // the owner can read both; another account gets "not found" for both
        call(a.token(), "GET", "/api/v1/resume/me/files/" + docId + "/content", null).andExpect(status().isOk());
        call(b.token(), "GET", "/api/v1/resume/me/files/" + docId + "/content", null).andExpect(status().isNotFound());
        call(b.token(), "GET", "/api/v1/resume/me/files/" + avId + "/content", null).andExpect(status().isNotFound());
        call(b.token(), "DELETE", "/api/v1/resume/me/files/" + avId, null).andExpect(status().isNotFound());
        // the avatar is attached, the site published: the picture becomes public, the private document still does not
        call(b.token(), "PUT", "/api/v1/resume/me/profile", "{\"avatarFileId\":\"%s\"}".formatted(avId)).andExpect(status().isBadRequest());   // not b's file
        call(a.token(), "PUT", "/api/v1/resume/me/profile", "{\"avatarFileId\":\"%s\"}".formatted(avId)).andExpect(status().isOk());
        call(a.token(), "PUT", "/api/v1/resume/me/profile", "{\"avatarFileId\":\"%s\"}".formatted(docId)).andExpect(status().isBadRequest());   // a document is not a picture
        call(a.token(), "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk());
        var pub = call(null, "GET", "/api/v1/resume/public/media/" + avId, null).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(pub.getContentType()).startsWith("image/");
        call(null, "GET", "/api/v1/resume/public/media/" + docId, null).andExpect(status().isNotFound());
        // a replaced document keeps its history; the previous version can still be read by the owner
        String v2 = json(upload(a.token(), "DOCUMENT", "diploma-v2.pdf", pdfBytes, "/api/v1/resume/me/files?replaces=" + docId).andExpect(status().isCreated()));
        assertThat(JsonPath.<Integer>read(v2, "$.version")).isEqualTo(2);
        assertThat(JsonPath.<List<Boolean>>read(json(call(a.token(), "GET", "/api/v1/resume/me/files", null)), "$.files[?(@.id=='%s')].superseded".formatted(docId))).containsExactly(true);
        call(a.token(), "GET", "/api/v1/resume/me/files/" + docId + "/content", null).andExpect(status().isOk());
        // project pictures
        String proj = JsonPath.read(json(call(a.token(), "POST", "/api/v1/resume/me/sections/projects", "{\"lang\":\"en\",\"name\":\"App\"}").andExpect(status().isCreated())), "$.id");
        String withImg = json(upload(a.token(), null, "shot.png", png(), "/api/v1/resume/me/projects/" + proj + "/images").andExpect(status().isOk()));
        assertThat(JsonPath.<Integer>read(withImg, "$.images.length()")).isEqualTo(1);
        upload(b.token(), null, "shot.png", png(), "/api/v1/resume/me/projects/" + proj + "/images").andExpect(status().isNotFound());
        // deleting the account removes it all, files included
        call(a.token(), "POST", "/api/v1/resume/me/delete", "{\"password\":\"wrong\"}").andExpect(status().isUnauthorized());
        call(a.token(), "POST", "/api/v1/resume/me/delete", "{\"password\":\"Passw0rd!x\"}").andExpect(status().isOk());
        call(a.token(), "GET", "/api/v1/resume/me", null).andExpect(status().isUnauthorized());
        call(null, "GET", "/api/v1/resume/public/media/" + avId, null).andExpect(status().isNotFound());
        assertThat(jdbc.sql("SELECT count(*) FROM resume.files WHERE id = :i").param("i", java.util.UUID.fromString(avId)).query(Long.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM resume.accounts WHERE lower(email) = :e").param("e", a.email().toLowerCase()).query(Long.class).single()).isZero();
        call(b.token(), "GET", "/api/v1/resume/me", null).andExpect(status().isOk());   // the other person is untouched
    }

    @Test
    void onePersonCanNeverReachAnothersData() throws Exception {
        User a = register("Alice Owner", "en"), b = register("Bob Intruder", "en");
        String e = exp(a, "Secret Corp", "en");
        String cv = JsonPath.read(json(call(a.token(), "POST", "/api/v1/resume/me/cvs", "{\"name\":\"Private CV\",\"template\":\"ats\",\"lang\":\"en\"}").andExpect(status().isCreated())), "$.id");
        String letter = JsonPath.read(json(call(a.token(), "POST", "/api/v1/resume/me/letters", "{\"company\":\"X\",\"jobTitle\":\"Y\"}").andExpect(status().isCreated())), "$.id");
        String job = JsonPath.read(json(call(a.token(), "POST", "/api/v1/resume/me/jobs", "{\"title\":\"T\",\"body\":\"%s\"}".formatted("A job description that is long enough to be accepted by the check.")).andExpect(status().isCreated())), "$.id");
        String bt = b.token();
        // sections
        call(bt, "PUT", "/api/v1/resume/me/sections/experience/" + e, "{\"company\":\"Hacked\"}").andExpect(status().isNotFound());
        call(bt, "DELETE", "/api/v1/resume/me/sections/experience/" + e, null).andExpect(status().isNotFound());
        call(bt, "POST", "/api/v1/resume/me/sections/experience/reorder", "{\"ids\":[\"%s\"]}".formatted(e)).andExpect(status().isOk());
        assertThat(JsonPath.<String>read(json(call(a.token(), "GET", "/api/v1/resume/me/sections/experience?lang=en", null)), "$[0].company")).isEqualTo("Secret Corp");
        // CVs: read, change, render, preview, ATS, duplicate, delete, add skill
        for (String[] r : new String[][] {{"GET", "/api/v1/resume/me/cvs/" + cv}, {"GET", "/api/v1/resume/me/cvs/" + cv + "/pdf"}, {"GET", "/api/v1/resume/me/cvs/" + cv + "/preview"}, {"GET", "/api/v1/resume/me/cvs/" + cv + "/ats"},
                {"DELETE", "/api/v1/resume/me/cvs/" + cv}, {"GET", "/api/v1/resume/me/letters/" + letter}, {"GET", "/api/v1/resume/me/letters/" + letter + "/pdf"}, {"DELETE", "/api/v1/resume/me/letters/" + letter}, {"GET", "/api/v1/resume/me/jobs/" + job}, {"DELETE", "/api/v1/resume/me/jobs/" + job}})
            call(bt, r[0], r[1], null).andExpect(status().isNotFound());
        call(bt, "PUT", "/api/v1/resume/me/cvs/" + cv, "{\"name\":\"stolen\"}").andExpect(status().isNotFound());
        call(bt, "POST", "/api/v1/resume/me/cvs/" + cv + "/ats", "{}").andExpect(status().isNotFound());
        call(bt, "POST", "/api/v1/resume/me/cvs/" + cv + "/duplicate", null).andExpect(status().isNotFound());
        call(bt, "POST", "/api/v1/resume/me/cvs/" + cv + "/skills", "{\"name\":\"X\",\"confirm\":true}").andExpect(status().isNotFound());
        call(bt, "PUT", "/api/v1/resume/me/letters/" + letter, "{\"body\":\"stolen\"}").andExpect(status().isNotFound());
        call(bt, "POST", "/api/v1/resume/me/letters/" + letter + "/generate", null).andExpect(status().isNotFound());
        // B cannot point their own letter at A's CV, nor use A's job description for an ATS run on their own CV
        call(bt, "POST", "/api/v1/resume/me/letters", "{\"company\":\"X\",\"jobTitle\":\"Y\",\"cvId\":\"%s\"}".formatted(cv)).andExpect(status().isNotFound());
        String bcv = JsonPath.read(json(call(bt, "POST", "/api/v1/resume/me/cvs", "{\"template\":\"ats\",\"lang\":\"en\"}").andExpect(status().isCreated())), "$.id");
        call(bt, "POST", "/api/v1/resume/me/cvs/" + bcv + "/ats", "{\"jobId\":\"%s\"}".formatted(job)).andExpect(status().isNotFound());
        // B's lists are empty, A's data never appears
        assertThat(json(call(bt, "GET", "/api/v1/resume/me/cvs", null))).doesNotContain("Private CV");
        assertThat(json(call(bt, "GET", "/api/v1/resume/me/overview", null))).doesNotContain("Secret Corp").doesNotContain("Alice");
        // A's data is intact
        call(a.token(), "GET", "/api/v1/resume/me/cvs/" + cv, null).andExpect(jsonPath("$.name").value("Private CV"));
        // an invalid id is "not found", not an error page
        call(bt, "GET", "/api/v1/resume/me/cvs/not-a-uuid", null).andExpect(status().isNotFound());
    }

    @Test
    void onlyTheChosenCvIsEverDownloadableByVisitors() throws Exception {
        User u = register("Public Cv " + uniq().replaceAll("[0-9]", "k"), "en");
        String t = u.token();
        call(t, "PUT", "/api/v1/resume/me/profile/texts/en", "{\"fullName\":\"Public Cv\",\"headline\":\"Engineer\"}").andExpect(status().isOk());
        String cv = JsonPath.read(json(call(t, "POST", "/api/v1/resume/me/cvs", "{\"template\":\"ats\",\"lang\":\"en\"}").andExpect(status().isCreated())), "$.id");
        String other = JsonPath.read(json(call(t, "POST", "/api/v1/resume/me/cvs", "{\"template\":\"modern\",\"lang\":\"en\"}").andExpect(status().isCreated())), "$.id");
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk());
        // nothing is chosen: not downloadable
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username() + "/cv", null).andExpect(status().isNotFound());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(jsonPath("$.hasCv").value(false));
        // another person's CV cannot be chosen
        User b = register("Other Person " + uniq().replaceAll("[0-9]", "k"), "en");
        call(b.token(), "PUT", "/api/v1/resume/me/profile", "{\"publicCvId\":\"%s\"}".formatted(cv)).andExpect(status().isBadRequest());
        call(t, "PUT", "/api/v1/resume/me/profile", "{\"publicCvId\":\"%s\"}".formatted(cv)).andExpect(status().isOk());
        var pdf = call(null, "GET", "/api/v1/resume/public/profiles/" + u.username() + "/cv", null).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(pdf.getContentType()).isEqualTo("application/pdf");
        assertThat(com.platform.resume.PdfTools.text(pdf.getContentAsByteArray())).contains("Public Cv");
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username(), null).andExpect(jsonPath("$.hasCv").value(true));
        // an unpublished site stops serving it; deleting the chosen CV removes the button
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":false}").andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username() + "/cv", null).andExpect(status().isNotFound());
        call(t, "POST", "/api/v1/resume/me/profile/publish", "{\"published\":true}").andExpect(status().isOk());
        call(t, "DELETE", "/api/v1/resume/me/cvs/" + cv, null).andExpect(status().isOk());
        call(null, "GET", "/api/v1/resume/public/profiles/" + u.username() + "/cv", null).andExpect(status().isNotFound());
        assertThat(other).isNotBlank();
    }
}
