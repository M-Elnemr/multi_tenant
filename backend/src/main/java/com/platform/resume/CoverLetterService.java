package com.platform.resume;

import com.platform.chat.AiProvider;
import com.platform.shared.BusinessException;
import com.platform.shared.RateLimitStore;
import com.platform.shared.Rows;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tailored cover letters. The platform's existing text model (the same {@link AiProvider} the shop features use, with its keys and failover; nothing new is paid for or
 * configured) writes a draft from the person's real CV data, and a guard then checks the draft against that data: numbers that appear nowhere in the facts are flagged,
 * and a draft with such claims or stock phrases is regenerated once with that feedback. Whatever is saved stays editable; a failed generation leaves the inputs and the
 * last saved text untouched.
 */
@Service
public class CoverLetterService {
    private static final Logger log = LoggerFactory.getLogger(CoverLetterService.class);
    private static final Set<String> TONES = Set.of("professional", "warm", "confident", "concise", "formal");
    private static final int MAX_LETTERS = 100;
    private static final List<String> CLICHES = List.of("i am writing to express my interest", "i am writing to apply", "passionate", "dynamic", "team player", "go-getter", "think outside the box", "results-driven", "hard-working and", "perfect fit",
            "أكتب إليكم للتعبير عن اهتمامي", "شغوف", "لاعب فريق", "الشخص المناسب تماما");

    private final JdbcClient jdbc;
    private final AiProvider ai;
    private final CvService cvs;
    private final ResumeProfiles profiles;
    private final ResumeAccounts accounts;
    private final RateLimitStore limiter;

    public CoverLetterService(JdbcClient jdbc, AiProvider ai, CvService cvs, ResumeProfiles profiles, ResumeAccounts accounts, RateLimitStore limiter) {
        this.jdbc = jdbc;
        this.ai = ai;
        this.cvs = cvs;
        this.profiles = profiles;
        this.accounts = accounts;
        this.limiter = limiter;
    }

    public boolean aiAvailable() { return ai.available(); }

    private static final String COLS = "id, cv_id, name, company, job_title, job_description, hiring_manager, company_info, why, highlights, tone, lang, instructions, body, source, created_at, updated_at";

    public List<Map<String, Object>> list(UUID account) {
        return Rows.camel(jdbc.sql("SELECT " + COLS + " FROM resume.cover_letters WHERE account_id = :a ORDER BY updated_at DESC LIMIT 200").param("a", account).query().listOfRows()).stream().peek(m -> { m.remove("jobDescription"); m.remove("body"); }).toList();
    }

    public Map<String, Object> get(UUID account, UUID id) {
        return Rows.camel(jdbc.sql("SELECT " + COLS + " FROM resume.cover_letters WHERE id = :i AND account_id = :a").param("i", id).param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "Letter not found")));
    }

    private Map<String, Object> clean(UUID account, Map<String, Object> body, Map<String, Object> cur) {
        Map<String, Object> m = new LinkedHashMap<>(cur);
        for (String k : List.of("name", "company", "jobTitle", "jobDescription", "hiringManager", "companyInfo", "why", "highlights", "tone", "lang", "instructions", "body", "cvId")) if (body.containsKey(k)) m.put(k, body.get(k));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("company", RV.str(m.get("company"), "company", 160, false));
        out.put("job_title", RV.str(m.get("jobTitle"), "jobTitle", 160, false));
        out.put("job_description", RV.text(m.get("jobDescription"), "jobDescription", 20000, false, true));
        out.put("hiring_manager", RV.str(m.get("hiringManager"), "hiringManager", 120, false));
        out.put("company_info", RV.text(m.get("companyInfo"), "companyInfo", 2000, false, true));
        out.put("why", RV.text(m.get("why"), "why", 2000, false, true));
        out.put("highlights", RV.text(m.get("highlights"), "highlights", 2000, false, true));
        String tone = m.get("tone") == null ? "professional" : String.valueOf(m.get("tone"));
        if (!TONES.contains(tone)) throw RV.bad("tone", "invalid");
        out.put("tone", tone);
        out.put("lang", RV.lang(m.get("lang") == null ? "en" : m.get("lang"), "lang"));
        out.put("instructions", RV.text(m.get("instructions"), "instructions", 1500, false, true));
        out.put("body", RV.text(m.get("body"), "body", 8000, false, true));
        String name = RV.str(m.get("name"), "name", 160, false);
        if (name.isEmpty()) name = (out.get("company").toString() + " " + out.get("job_title")).trim();
        if (name.isEmpty()) name = "ar".equals(out.get("lang")) ? "خطاب تقديم" : "Cover letter";
        out.put("name", name);
        Object cv = m.get("cvId");
        UUID cvId = null;
        if (cv != null && !cv.toString().isBlank()) {
            try { cvId = UUID.fromString(cv.toString()); } catch (IllegalArgumentException e) { throw RV.bad("cvId", "invalid"); }
            cvs.get(account, cvId);   // must be the person's own CV
        }
        out.put("cv_id", cvId);
        return out;
    }

    @Transactional
    public Map<String, Object> create(UUID account, Map<String, Object> body) {
        if (jdbc.sql("SELECT count(*) FROM resume.cover_letters WHERE account_id = :a").param("a", account).query(Long.class).single() >= MAX_LETTERS) throw BusinessException.conflict("LIMIT_REACHED", "You reached the limit of letters").with("max", MAX_LETTERS);
        Map<String, Object> v = clean(account, body, Map.of());
        UUID id = UUID.randomUUID();
        insert(id, account, v, body.get("source") instanceof String s && s.equals("AI") ? "AI" : "MANUAL");
        return get(account, id);
    }

    private void insert(UUID id, UUID account, Map<String, Object> v, String source) {
        jdbc.sql("""
                INSERT INTO resume.cover_letters (id, account_id, cv_id, name, company, job_title, job_description, hiring_manager, company_info, why, highlights, tone, lang, instructions, body, source)
                VALUES (:i, :a, :cv, :n, :c, :jt, :jd, :hm, :ci, :w, :h, :t, :l, :ins, :b, :s)
                """).param("i", id).param("a", account).param("cv", v.get("cv_id")).param("n", v.get("name")).param("c", v.get("company")).param("jt", v.get("job_title")).param("jd", v.get("job_description"))
                .param("hm", v.get("hiring_manager")).param("ci", v.get("company_info")).param("w", v.get("why")).param("h", v.get("highlights")).param("t", v.get("tone")).param("l", v.get("lang"))
                .param("ins", v.get("instructions")).param("b", v.get("body")).param("s", source).update();
    }

    @Transactional
    public Map<String, Object> update(UUID account, UUID id, Map<String, Object> body) {
        Map<String, Object> cur = get(account, id);
        Map<String, Object> v = clean(account, body, cur);
        jdbc.sql("""
                UPDATE resume.cover_letters SET cv_id = :cv, name = :n, company = :c, job_title = :jt, job_description = :jd, hiring_manager = :hm, company_info = :ci, why = :w, highlights = :h, tone = :t, lang = :l,
                       instructions = :ins, body = :b, updated_at = now() WHERE id = :i AND account_id = :a
                """).param("cv", v.get("cv_id")).param("n", v.get("name")).param("c", v.get("company")).param("jt", v.get("job_title")).param("jd", v.get("job_description")).param("hm", v.get("hiring_manager"))
                .param("ci", v.get("company_info")).param("w", v.get("why")).param("h", v.get("highlights")).param("t", v.get("tone")).param("l", v.get("lang")).param("ins", v.get("instructions")).param("b", v.get("body"))
                .param("i", id).param("a", account).update();
        return get(account, id);
    }

    @Transactional
    public Map<String, Object> duplicate(UUID account, UUID id) {
        if (jdbc.sql("SELECT count(*) FROM resume.cover_letters WHERE account_id = :a").param("a", account).query(Long.class).single() >= MAX_LETTERS) throw BusinessException.conflict("LIMIT_REACHED", "You reached the limit of letters").with("max", MAX_LETTERS);
        Map<String, Object> cur = get(account, id);
        UUID n = UUID.randomUUID();
        String name = String.valueOf(cur.get("name"));
        String copy = "ar".equals(cur.get("lang")) ? " (نسخة)" : " (copy)";
        if (name.length() + copy.length() > 160) name = name.substring(0, 160 - copy.length());
        jdbc.sql("""
                INSERT INTO resume.cover_letters (id, account_id, cv_id, name, company, job_title, job_description, hiring_manager, company_info, why, highlights, tone, lang, instructions, body, source)
                SELECT :n, account_id, cv_id, :nm, company, job_title, job_description, hiring_manager, company_info, why, highlights, tone, lang, instructions, body, source FROM resume.cover_letters WHERE id = :i AND account_id = :a
                """).param("n", n).param("nm", name + copy).param("i", id).param("a", account).update();
        return get(account, n);
    }

    @Transactional
    public void delete(UUID account, UUID id) {
        if (jdbc.sql("DELETE FROM resume.cover_letters WHERE id = :i AND account_id = :a").param("i", id).param("a", account).update() == 0) throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Letter not found");
    }

    // ---- generation ---------------------------------------------------------------------------------------------------------------------------

    public record Generated(Map<String, Object> letter, List<Map<String, Object>> warnings) {}

    /** Writes (or rewrites) the body of a saved letter from its inputs. The letter row is never touched unless a draft was produced. */
    public Generated generate(UUID account, UUID id, Map<String, Object> overrides) {
        if (!ai.available()) throw new BusinessException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "AI_UNAVAILABLE", "Letter writing is not available right now");
        if (!limiter.tryAcquire("rs-ai|" + account, 15, Duration.ofHours(1)) || !limiter.tryAcquire("rs-ai-day|" + account, 60, Duration.ofDays(1)))
            throw new BusinessException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS", "You reached the limit of letters you can write with AI for now. Try again later.");
        // inputs given with the request are saved first, so a failure never loses them
        Map<String, Object> cur = overrides == null || overrides.isEmpty() ? get(account, id) : update(account, id, overrides);
        String company = str(cur.get("company")), title = str(cur.get("jobTitle"));
        if (company.isBlank() && title.isBlank()) throw RV.bad("company", "required");
        UUID cvId = cur.get("cvId") == null ? null : (UUID) cur.get("cvId");
        if (cvId == null) cvId = latestOrNewCv(account, str(cur.get("lang")));
        CvModel facts = cvs.model(account, cvId);
        String lang = str(cur.get("lang"));
        String factsText = factsJson(facts);
        String system = system(lang, str(cur.get("tone")));
        String userMsg = userMessage(cur, facts, factsText);
        Set<String> allowedNumbers = numbers(factsText + "\n" + str(cur.get("jobDescription")) + "\n" + str(cur.get("companyInfo")) + "\n" + str(cur.get("why")) + "\n" + str(cur.get("highlights")) + "\n" + str(cur.get("instructions")) + "\n" + company + title);
        String text = draft(system, userMsg, facts.name());
        List<Map<String, Object>> warnings = guard(text, allowedNumbers);
        if (!warnings.isEmpty()) {
            String feedback = "Your draft has problems: " + warnings.stream().map(w -> w.get("type") + " " + w.get("value")).toList()
                    + ". Rewrite the whole letter: remove every number, claim or phrase listed here unless it appears in the candidate facts or the job text, and avoid stock phrases. Output the same JSON format.";
            try {
                String second = draft(system, userMsg + "\n\n" + feedback, facts.name());
                List<Map<String, Object>> w2 = guard(second, allowedNumbers);
                if (w2.size() <= warnings.size()) { text = second; warnings = w2; }
            } catch (RuntimeException e) { log.info("Letter retry skipped: {}", e.getMessage()); }
        }
        jdbc.sql("UPDATE resume.cover_letters SET body = :b, source = 'AI', cv_id = coalesce(cv_id, :cv), updated_at = now() WHERE id = :i AND account_id = :a").param("b", text).param("cv", cvId).param("i", id).param("a", account).update();
        return new Generated(get(account, id), warnings);
    }

    private UUID latestOrNewCv(UUID account, String lang) {
        var existing = jdbc.sql("SELECT id FROM resume.cvs WHERE account_id = :a ORDER BY updated_at DESC LIMIT 1").param("a", account).query(UUID.class).optional();
        if (existing.isPresent()) return existing.get();
        return (UUID) cvs.create(account, Map.of("template", "ats", "lang", lang.isBlank() ? "en" : lang)).get("id");
    }

    private static String str(Object o) { return o == null ? "" : o.toString(); }

    private String system(String lang, String tone) {
        String language = "ar".equals(lang) ? "Modern Standard Arabic (natural business Arabic, not a literal translation)" : "English";
        return """
                You write cover letters for job applicants. Follow these rules exactly.
                FACTS: use ONLY what is in the candidate facts. Never invent employers, job titles, dates, degrees, certificates, numbers, tools or achievements. If the job asks for something the candidate facts do not show, simply do not claim it.
                COMPANY: use company facts only if the user supplied them; otherwise say nothing about the company beyond its name and the role.
                CONTENT: 170 to 300 words in 3 or 4 short paragraphs. Open with the role, the company and one concrete reason the candidate fits (not 'I am writing to...'). Then 2 or 3 real achievements or experiences from the facts that matter for THIS job, each with its real number if the facts have one. End with a brief, polite call to action.
                STYLE: tone is %s. Plain, specific, human sentences. No stock phrases (passionate, dynamic, team player, results-driven, perfect fit). No exaggeration.
                LANGUAGE: write in %s.
                FORMAT: no placeholders like [Company] and no address block or date. If a hiring manager name is given, greet them by name, otherwise use a neutral greeting. Reply with ONLY a JSON object:
                {"greeting": string, "paragraphs": [string, ...], "closing": string (the sign-off word or phrase only, for example "Sincerely,")}
                """.formatted(tone, language);
    }

    private String userMessage(Map<String, Object> l, CvModel facts, String factsText) {
        StringBuilder b = new StringBuilder();
        b.append("COMPANY: ").append(str(l.get("company"))).append('\n');
        b.append("JOB TITLE: ").append(str(l.get("jobTitle"))).append('\n');
        if (!str(l.get("hiringManager")).isBlank()) b.append("HIRING MANAGER: ").append(str(l.get("hiringManager"))).append('\n');
        if (!str(l.get("companyInfo")).isBlank()) b.append("COMPANY INFORMATION (from the candidate): ").append(str(l.get("companyInfo"))).append('\n');
        if (!str(l.get("why")).isBlank()) b.append("WHY THE CANDIDATE WANTS THIS JOB: ").append(str(l.get("why"))).append('\n');
        if (!str(l.get("highlights")).isBlank()) b.append("EXPERIENCE THE CANDIDATE WANTS TO HIGHLIGHT: ").append(str(l.get("highlights"))).append('\n');
        if (!str(l.get("instructions")).isBlank()) b.append("EXTRA INSTRUCTIONS: ").append(str(l.get("instructions"))).append('\n');
        if (!str(l.get("jobDescription")).isBlank()) b.append("JOB DESCRIPTION:\n").append(str(l.get("jobDescription"))).append('\n');
        b.append("CANDIDATE NAME: ").append(facts.name()).append('\n');
        b.append("CANDIDATE FACTS (JSON):\n").append(factsText);
        return b.toString();
    }

    /** Only data that is on the person's CV, shortened. This is the whole truth the model may use. */
    private static String factsJson(CvModel m) {
        StringBuilder b = new StringBuilder("{");
        b.append("\"headline\":").append(q(m.headline())).append(",\"summary\":").append(q(m.summary())).append(",\"location\":").append(q(m.location())).append(",\"experience\":[");
        int n = 0;
        for (CvModel.Exp e : m.experience()) {
            if (n++ >= 5) break;
            if (n > 1) b.append(',');
            b.append("{\"position\":").append(q(e.position())).append(",\"company\":").append(q(e.company())).append(",\"from\":").append(q(String.valueOf(e.start() == null ? "" : e.start().getYear())))
                    .append(",\"to\":").append(q(e.current() ? "present" : String.valueOf(e.end() == null ? "" : e.end().getYear()))).append(",\"description\":").append(q(cut(e.description(), 400))).append(",\"highlights\":[");
            int k = 0;
            for (String s : e.bullets()) { if (k++ >= 5) break; if (k > 1) b.append(','); b.append(q(cut(s, 260))); }
            b.append("]}");
        }
        b.append("],\"skills\":[");
        n = 0;
        for (CvModel.Skill s : m.skills()) { if (n++ >= 30) break; if (n > 1) b.append(','); b.append(q(s.name())); }
        b.append("],\"education\":[");
        n = 0;
        for (CvModel.Edu e : m.education()) { if (n++ >= 3) break; if (n > 1) b.append(','); b.append(q(e.degree() + " " + e.field() + ", " + e.institution())); }
        b.append("],\"projects\":[");
        n = 0;
        for (CvModel.Proj p : m.projects()) { if (n++ >= 4) break; if (n > 1) b.append(','); b.append("{\"name\":").append(q(p.name())).append(",\"description\":").append(q(cut(p.description(), 260))).append(",\"technologies\":").append(q(String.join(", ", p.tech()))).append('}'); }
        b.append("],\"certificates\":[");
        n = 0;
        for (CvModel.Cert c : m.certificates()) { if (n++ >= 6) break; if (n > 1) b.append(','); b.append(q(c.name() + (c.issuer().isBlank() ? "" : ", " + c.issuer()))); }
        return b.append("]}").toString();
    }

    private static String q(String s) { return "\"" + (s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ")) + "\""; }

    private static String cut(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    @SuppressWarnings("unchecked")
    private String draft(String system, String user, String senderName) {
        AiProvider.Turn turn;
        try {
            turn = ai.next(system, List.of(AiProvider.Turn.user(user)), List.of());
        } catch (AiProvider.AiUnavailableException e) {
            log.warn("Cover letter generation failed: {}", e.describe());
            throw new BusinessException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "AI_UNAVAILABLE", "The writing service did not answer. Your details are saved, try again.");
        }
        Map<String, Object> j;
        try { j = com.platform.marketing.AiTextHelper.json(turn.text()); } catch (RuntimeException e) { j = Map.of(); }
        String greeting = j.get("greeting") instanceof String s ? RV.clean(s, false) : "";
        String closing = j.get("closing") instanceof String s ? RV.clean(s, false) : "";
        List<String> paragraphs = new ArrayList<>();
        if (j.get("paragraphs") instanceof List<?> l) for (Object o : l) if (o instanceof String s && !RV.clean(s, true).isBlank()) paragraphs.add(RV.clean(s, true));
        if (paragraphs.isEmpty()) throw new BusinessException(org.springframework.http.HttpStatus.BAD_GATEWAY, "AI_BAD_ANSWER", "The writing service sent an unusable answer. Your details are saved, try again.");
        StringBuilder out = new StringBuilder();
        if (!greeting.isBlank()) out.append(greeting).append("\n\n");
        out.append(String.join("\n\n", paragraphs));
        if (!closing.isBlank()) out.append("\n\n").append(closing).append("\n").append(senderName);
        String text = out.toString();
        return text.length() > 7900 ? text.substring(0, 7900) : text;
    }

    // ---- the guard ----------------------------------------------------------------------------------------------------------------------------

    private static final Pattern NUM = Pattern.compile("[0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?");

    static Set<String> numbers(String text) {
        Set<String> out = new LinkedHashSet<>();
        Matcher m = NUM.matcher(text == null ? "" : text);
        while (m.find()) out.add(digits(m.group()));
        return out;
    }

    private static String digits(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) b.append(c >= '٠' && c <= '٩' ? (char) ('0' + (c - '٠')) : c == '٫' || c == ',' ? '.' : c);
        return b.toString();
    }

    static List<Map<String, Object>> guard(String text, Set<String> allowedNumbers) {
        List<Map<String, Object>> w = new ArrayList<>();
        for (String n : numbers(text)) if (!allowedNumbers.contains(n)) w.add(Map.of("type", "unverified_number", "value", n));
        String low = text.toLowerCase(Locale.ROOT);
        for (String c : CLICHES) if (low.contains(c)) w.add(Map.of("type", "stock_phrase", "value", c));
        return w;
    }

    // ---- PDF -----------------------------------------------------------------------------------------------------------------------------------

    public byte[] pdf(UUID account, UUID id) {
        Map<String, Object> l = get(account, id);
        String lang = str(l.get("lang"));
        var s = profiles.settings(account);
        var t = profiles.texts(account, lang);
        var acc = accounts.account(account);
        String name = str(t.get("fullName")).isBlank() ? str(acc.get("fullName")) : str(t.get("fullName"));
        List<String> contact = new ArrayList<>();
        String email = str(s.get("contactEmail")).isBlank() ? str(acc.get("email")) : str(s.get("contactEmail"));
        if (!email.isBlank()) contact.add(email);
        if (!str(s.get("phone")).isBlank()) contact.add(str(s.get("phone")));
        if (!str(t.get("location")).isBlank()) contact.add(str(t.get("location")));
        List<String> recipient = new ArrayList<>();
        if (!str(l.get("hiringManager")).isBlank()) recipient.add(str(l.get("hiringManager")));
        if (!str(l.get("company")).isBlank()) recipient.add(str(l.get("company")));
        String subject = str(l.get("jobTitle")).isBlank() ? "" : ("ar".equals(lang) ? "الموضوع: التقديم على وظيفة " : "Re: Application for ") + str(l.get("jobTitle"));
        String date = date(lang);
        String body = str(l.get("body"));
        if (body.isBlank()) throw BusinessException.conflict("LETTER_EMPTY", "Write or generate the letter first");
        return CvPdf.letter(lang, name, str(t.get("headline")), contact, date, recipient, subject, body);
    }

    private static String date(String lang) {
        LocalDate d = LocalDate.now();
        return "ar".equals(lang) ? d.getDayOfMonth() + " " + new String[] {"يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"}[d.getMonthValue() - 1] + " " + d.getYear()
                : d.getDayOfMonth() + " " + new String[] {"January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"}[d.getMonthValue() - 1] + " " + d.getYear();
    }
}
