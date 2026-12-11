package com.platform.resume;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * ATS readiness: a transparent rule check of one CV and of the PDF actually generated from it (the PDF is read back with a parser, like an ATS would).
 * The score is the share of weighted rules passed; any failed critical rule caps it below "good". It measures how safely software can read the document and how well
 * it matches a pasted job description. It is NOT a promise that any company's system will accept the CV: products differ and companies decide for themselves.
 */
@Service
public class AtsService {
    public static final String CRITICAL = "critical", IMPORTANT = "important", OPTIONAL = "optional";

    private static final class Check {
        final String id, category, severity;
        final int max;
        int earned;
        String status = "pass";
        final Map<String, Object> params = new LinkedHashMap<>();
        Check(String id, String category, String severity, int max) { this.id = id; this.category = category; this.severity = severity; this.max = max; this.earned = max; }
        Check fail(Object... kv) { status = "fail"; earned = 0; put(kv); return this; }
        Check warn(int earned, Object... kv) { status = "warn"; this.earned = earned; put(kv); return this; }
        Check note(Object... kv) { put(kv); return this; }
        private void put(Object[] kv) { for (int i = 0; i + 1 < kv.length; i += 2) params.put(String.valueOf(kv[i]), kv[i + 1]); }
        Map<String, Object> view() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id); m.put("category", category); m.put("severity", severity); m.put("status", status); m.put("points", earned); m.put("max", max); m.put("params", params);
            return m;
        }
    }

    public Map<String, Object> analyze(CvModel m, CvPdf.Result pdf, String jobText) {
        String raw = PdfTools.text(pdf.pdf());
        String text = norm(raw);
        List<Check> checks = new ArrayList<>();
        Set<String> main = new LinkedHashSet<>(m.order());

        // 17/10/15. the PDF is real, selectable text that a parser can read back
        Check sel = new Check("pdf_selectable", "extraction", CRITICAL, 8);
        if (text.replaceAll("\\s+", "").length() < 150) sel.fail("chars", text.length());
        checks.add(sel);
        Check emb = new Check("fonts_embedded", "format", IMPORTANT, 4);
        boolean embedded = PdfTools.fontsEmbedded(pdf.pdf());
        if (!embedded) emb.fail();
        checks.add(emb);

        List<String> expected = new ArrayList<>(), found = new ArrayList<>(), lost = new ArrayList<>();
        expect(expected, m.name());
        expect(expected, m.email());
        for (CvModel.Exp e : m.experience()) { expect(expected, e.position()); expect(expected, e.company()); for (String b : e.bullets()) expect(expected, head(b, 28)); }
        for (CvModel.Edu e : m.education()) { expect(expected, e.institution()); expect(expected, e.degree()); }
        for (CvModel.Skill s : m.skills()) expect(expected, s.name());
        for (CvModel.Proj p : m.projects()) expect(expected, p.name());
        for (String s : expected) (present(text, s) ? found : lost).add(s);
        double coverage = expected.isEmpty() ? 1 : found.size() / (double) expected.size();
        Check ex = new Check("text_extraction", "extraction", CRITICAL, 12);
        if (coverage < 0.75) ex.fail("coverage", pct(coverage), "lost", lost.stream().limit(8).toList());
        else if (coverage < 0.95) ex.warn(6, "coverage", pct(coverage), "lost", lost.stream().limit(8).toList());
        else ex.note("coverage", pct(coverage));
        checks.add(ex);

        // 2. contact readability
        Check contact = new Check("contact_info", "content", CRITICAL, 8);
        List<String> missingContact = new ArrayList<>();
        if (m.email().isBlank()) missingContact.add("email"); else if (!RV.EMAIL.matcher(m.email()).matches()) missingContact.add("email_invalid"); else if (!present(text, m.email())) missingContact.add("email_unreadable");
        if (m.phone().isBlank()) missingContact.add("phone");
        if (m.location().isBlank()) missingContact.add("location");
        if (!present(text, m.name())) missingContact.add("name_unreadable");
        if (missingContact.contains("email") || missingContact.contains("email_invalid") || missingContact.contains("email_unreadable") || missingContact.contains("name_unreadable")) contact.fail("missing", missingContact);
        else if (!missingContact.isEmpty()) contact.warn(5, "missing", missingContact);
        checks.add(contact);

        // 1. standard headings (present in the generated text)
        Check heads = new Check("standard_headings", "structure", IMPORTANT, 6);
        List<String> noHead = new ArrayList<>();
        for (String key : main) {
            String title = CvPdf.sectionTitle(m.lang(), key, true);
            if (!present(text, title)) noHead.add(key);
        }
        if (!noHead.isEmpty()) heads.warn(2, "sections", noHead);
        checks.add(heads);

        // missing standard sections
        List<String> missingSections = new ArrayList<>();
        if (m.summary().isBlank() || !main.contains("summary")) missingSections.add("summary");
        if (m.experience().isEmpty() || !main.contains("experience")) missingSections.add("experience");
        if (m.education().isEmpty() || !main.contains("education")) missingSections.add("education");
        if (m.skills().isEmpty() || !main.contains("skills")) missingSections.add("skills");
        Check required = new Check("required_sections", "structure", IMPORTANT, 8);
        if (missingSections.contains("experience") && missingSections.contains("education")) required.fail("missing", missingSections);
        else if (!missingSections.isEmpty()) required.warn(missingSections.size() >= 3 ? 2 : 5, "missing", missingSections);
        checks.add(required);

        // 3. work experience structure
        Check expc = new Check("experience_structure", "content", CRITICAL, 8);
        if (!m.experience().isEmpty()) {
            int broken = 0, noBullets = 0;
            for (CvModel.Exp e : m.experience()) {
                if (e.position().isBlank() || e.company().isBlank() || e.start() == null) broken++;
                if (e.bullets().isEmpty() && e.description().length() < 60) noBullets++;
            }
            if (broken > 0) expc.fail("entries", broken);
            else if (noBullets > 0) expc.warn(5, "thin", noBullets);
        }
        checks.add(expc);

        // 4. education structure
        Check edu = new Check("education_structure", "content", IMPORTANT, 5);
        int eduBroken = 0;
        for (CvModel.Edu e : m.education()) if (e.institution().isBlank() || (e.degree().isBlank() && e.field().isBlank()) || (e.start() == null && e.end() == null)) eduBroken++;
        if (eduBroken > 0) edu.warn(2, "entries", eduBroken);
        checks.add(edu);

        // 5. skills
        Check skills = new Check("skills_section", "content", IMPORTANT, 6);
        int ns = m.skills().size();
        if (ns == 0) skills.fail(); else if (ns < 5) skills.warn(3, "count", ns); else if (ns > 40) skills.warn(4, "count", ns);
        checks.add(skills);

        // 6/7. dates, order, gaps
        Check dates = new Check("date_consistency", "content", IMPORTANT, 6);
        int futureStart = 0, noDates = 0, endBeforeStart = 0;
        LocalDate now = LocalDate.now();
        for (CvModel.Exp e : m.experience()) {
            if (e.start() == null) noDates++;
            else if (e.start().isAfter(now.plusMonths(1))) futureStart++;
            if (e.start() != null && e.end() != null && e.end().isBefore(e.start())) endBeforeStart++;
            if (e.end() == null && !e.current() && e.start() != null) noDates++;
        }
        if (futureStart > 0 || endBeforeStart > 0) dates.fail("future", futureStart, "reversed", endBeforeStart);
        else if (noDates > 0) dates.warn(2, "missing", noDates);
        checks.add(dates);
        Check order = new Check("chronological_order", "content", IMPORTANT, 4);
        List<CvModel.Exp> dated = m.experience().stream().filter(e -> e.start() != null).toList();
        boolean ordered = true;
        for (int i = 1; i < dated.size(); i++) if (dated.get(i).start().isAfter(dated.get(i - 1).start())) ordered = false;
        if (!ordered) order.warn(1);
        checks.add(order);
        Check gaps = new Check("employment_gaps", "content", OPTIONAL, 3);
        int gapMonths = longestGapMonths(dated);
        if (gapMonths > 12) gaps.warn(1, "months", gapMonths);
        checks.add(gaps);

        // 8. suspicious content
        Check sus = new Check("suspicious_content", "content", OPTIONAL, 4);
        List<String> problems = new ArrayList<>();
        Set<String> seenJobs = new LinkedHashSet<>();
        for (CvModel.Exp e : m.experience()) if (!seenJobs.add((e.position() + "|" + e.company() + "|" + e.start()).toLowerCase(Locale.ROOT))) problems.add("duplicate_entry");
        Pattern placeholder = Pattern.compile("(?i)\\b(lorem ipsum|xxx+|n/a|tbd|todo|test test|asdf)\\b");
        Pattern shout = Pattern.compile("^[^a-z\\u0600-\\u06ff]*[A-Z]{4}[^a-z]{20,}$");
        for (String s : allText(m)) {
            if (placeholder.matcher(s).find()) { problems.add("placeholder_text"); break; }
        }
        for (CvModel.Exp e : m.experience()) for (String b : e.bullets()) { if (b.length() > 320) { problems.add("very_long_bullet"); break; } if (shout.matcher(b).matches()) { problems.add("all_caps"); break; } }
        if (!problems.isEmpty()) sus.warn(1, "problems", problems.stream().distinct().toList());
        checks.add(sus);

        // 9/16. layout
        boolean sidebar = m.template().equals("modern") || m.template().equals("technical");
        Check layout = new Check("layout_columns", "format", IMPORTANT, 6);
        if (sidebar) layout.warn(3, "template", m.template());
        checks.add(layout);
        Check order2 = new Check("reading_order", "extraction", IMPORTANT, 4);
        int last = -1;
        boolean inOrder = true;
        for (String key : main) {
            if (sidebar && Set.of("skills", "languages", "certificates").contains(key)) continue;
            int at = indexOf(text, CvPdf.sectionTitle(m.lang(), key, true));
            if (at < 0) continue;
            if (at < last) inOrder = false;
            last = at;
        }
        if (!inOrder) order2.fail();
        checks.add(order2);
        Check deco = new Check("decorative_elements", "format", OPTIONAL, 3);
        if (m.template().equals("creative") || m.template().equals("modern") || m.template().equals("technical")) deco.warn(2, "template", m.template());
        checks.add(deco);

        // 12. special characters
        Check chars = new Check("special_characters", "format", IMPORTANT, 4);
        Set<String> odd = new LinkedHashSet<>();
        for (String s : allText(m)) for (int i = 0; i < s.length(); i++) { char c = s.charAt(i); if (c != '\n' && !CvPdf.printable(c) && !Character.isSurrogate(c) && !isIgnorable(c)) odd.add(String.valueOf(c)); else if (Character.isSurrogate(c)) odd.add("emoji"); }
        if (!odd.isEmpty()) chars.warn(1, "characters", odd.stream().limit(10).toList());
        checks.add(chars);

        // 13. header / footer, 14. icons, 15. photo
        Check hf = new Check("headers_footers", "format", OPTIONAL, 3);
        if (!m.template().equals("ats") && pdf.pages() > 1) hf.warn(2);
        checks.add(hf);
        Check photo = new Check("photo_included", "format", OPTIONAL, 3);
        if (m.photo() != null) photo.warn(1);
        checks.add(photo);
        Check clip = new Check("content_clipped", "format", CRITICAL, 6);
        if (pdf.clipped()) clip.fail();
        checks.add(clip);

        // 18. pages
        Check pages = new Check("page_count", "format", IMPORTANT, 4);
        int words = text.split("\\s+").length;
        if (pdf.pages() > 3) pages.fail("pages", pdf.pages());
        else if (pdf.pages() == 3) pages.warn(2, "pages", pdf.pages());
        else if (words < 120) pages.warn(2, "words", words);
        checks.add(pages);

        // 19. content quality
        Check quant = new Check("quantified_results", "content", OPTIONAL, 4);
        int bullets = 0, withNumber = 0;
        for (CvModel.Exp e : m.experience()) for (String b : e.bullets()) { bullets++; if (b.matches(".*[0-9٠-٩].*")) withNumber++; }
        if (bullets > 0 && withNumber * 100 / bullets < 25) quant.warn(1, "share", withNumber * 100 / bullets);
        else if (bullets == 0 && !m.experience().isEmpty()) quant.warn(1);
        checks.add(quant);
        Check summ = new Check("summary_length", "content", OPTIONAL, 3);
        int sl = m.summary().length();
        if (m.summary().isBlank()) summ.warn(0); else if (sl < 120 || sl > 900) summ.warn(1, "length", sl);
        checks.add(summ);

        // 20. job alignment
        Map<String, Object> keywords = null;
        if (jobText != null && !jobText.isBlank()) {
            keywords = JobMatcher.match(m, text, jobText);
            Check job = new Check("job_alignment", "match", IMPORTANT, 14);
            int pctv = (Integer) keywords.get("percent");
            if (pctv < 35) job.fail("percent", pctv);
            else if (pctv < 70) job.warn(Math.round(14 * pctv / 100f), "percent", pctv);
            else job.note("percent", pctv);
            checks.add(job);
        }

        int max = 0, earned = 0;
        for (Check c : checks) { max += c.max; earned += c.earned; }
        int score = max == 0 ? 0 : Math.round(earned * 100f / max);
        boolean anyCritical = checks.stream().anyMatch(c -> c.severity.equals(CRITICAL) && c.status.equals("fail"));
        if (anyCritical) score = Math.min(score, 59);
        else if (checks.stream().anyMatch(c -> c.severity.equals(IMPORTANT) && c.status.equals("fail"))) score = Math.min(score, 84);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("score", score);
        out.put("level", score >= 85 ? "good" : score >= 60 ? "needs_work" : "poor");
        out.put("pages", pdf.pages());
        out.put("template", m.template());
        out.put("checks", checks.stream().map(Check::view).toList());
        out.put("critical", checks.stream().filter(c -> c.status.equals("fail") && c.severity.equals(CRITICAL)).map(c -> c.id).toList());
        out.put("warnings", checks.stream().filter(c -> !c.status.equals("pass") && !c.severity.equals(OPTIONAL) && !(c.status.equals("fail") && c.severity.equals(CRITICAL))).map(c -> c.id).toList());
        out.put("suggestions", checks.stream().filter(c -> !c.status.equals("pass") && c.severity.equals(OPTIONAL)).map(c -> c.id).toList());
        out.put("missingSections", missingSections);
        out.put("formatIssues", checks.stream().filter(c -> c.category.equals("format") && !c.status.equals("pass")).map(c -> c.id).toList());
        Map<String, Object> extraction = new LinkedHashMap<>();
        extraction.put("chars", raw.length());
        extraction.put("coverage", pct(coverage));
        extraction.put("fontsEmbedded", embedded);
        extraction.put("selectable", !sel.status.equals("fail"));
        extraction.put("readingOrderOk", inOrder);
        extraction.put("sample", raw.replaceAll("\\s+", " ").trim().substring(0, Math.min(320, raw.replaceAll("\\s+", " ").trim().length())));
        out.put("extraction", extraction);
        out.put("keywords", keywords);
        out.put("disclaimer", true);
        return out;
    }

    // ---- helpers -------------------------------------------------------------------------------------------------------------------------

    static boolean isIgnorable(char c) { return c == '​' || c == '‍' || c == '﻿' || c == '‎' || c == '‏' || c == ' ' || c == '\t' || c == ' ' || c == ' '; }

    private static int pct(double v) { return (int) Math.round(v * 100); }

    private static void expect(List<String> l, String s) { if (s != null && s.trim().length() >= 3) l.add(s.trim()); }

    private static String head(String s, int n) { return s.length() <= n ? s : s.substring(0, n); }

    static List<String> allText(CvModel m) {
        List<String> l = new ArrayList<>(List.of(m.name(), m.headline(), m.summary(), m.location()));
        for (CvModel.Exp e : m.experience()) { l.add(e.position()); l.add(e.company()); l.add(e.description()); l.addAll(e.bullets()); l.addAll(e.tech()); }
        for (CvModel.Edu e : m.education()) { l.add(e.institution()); l.add(e.degree()); l.add(e.field()); l.add(e.description()); l.addAll(e.bullets()); }
        for (CvModel.Skill s : m.skills()) { l.add(s.name()); l.add(s.category()); }
        for (CvModel.Proj p : m.projects()) { l.add(p.name()); l.add(p.description()); l.addAll(p.bullets()); l.addAll(p.tech()); }
        for (CvModel.Cert c : m.certificates()) { l.add(c.name()); l.add(c.issuer()); }
        return l;
    }

    /** Lower-case, no diacritics, one kind of letters, single spaces: so "Résumé" and "resume", or Arabic with or without vowel marks, compare equal. */
    static String norm(String s) {
        String t = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        t = t.replaceAll("[\\u064b-\\u065f\\u0670\\u0640]", "").replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه');
        t = Normalizer.normalize(t, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return t.replaceAll("[\\s\\u200b-\\u200f\\u202a-\\u202e]+", " ").trim();
    }

    /** Whether a piece of CV text can be found in what the parser read (also when the parser returns an Arabic run in reverse). */
    static boolean present(String normalizedPdfText, String needle) {
        String n = norm(needle);
        if (n.isEmpty()) return true;
        if (normalizedPdfText.contains(n)) return true;
        String compact = normalizedPdfText.replace(" ", ""), c = n.replace(" ", "");
        if (compact.contains(c)) return true;
        return compact.contains(new StringBuilder(c).reverse().toString());
    }

    private static int indexOf(String text, String needle) {
        String n = norm(needle);
        int i = text.indexOf(n);
        if (i >= 0) return i;
        i = text.replace(" ", "").indexOf(n.replace(" ", ""));
        return i;
    }

    private static int longestGapMonths(List<CvModel.Exp> dated) {
        List<CvModel.Exp> byStart = new ArrayList<>(dated);
        byStart.sort(Comparator.comparing(CvModel.Exp::start));
        int worst = 0;
        LocalDate coveredUntil = null;
        for (CvModel.Exp e : byStart) {
            LocalDate end = e.current() || e.end() == null ? LocalDate.now() : e.end();
            if (coveredUntil != null && e.start().isAfter(coveredUntil)) worst = Math.max(worst, (int) Period.between(coveredUntil, e.start()).toTotalMonths());
            if (coveredUntil == null || end.isAfter(coveredUntil)) coveredUntil = end;
        }
        return worst;
    }

    /** Whole years of experience across the CV's jobs (overlaps counted once). */
    static double experienceYears(CvModel m) {
        List<CvModel.Exp> byStart = m.experience().stream().filter(e -> e.start() != null).sorted(Comparator.comparing(CvModel.Exp::start)).toList();
        long months = 0;
        LocalDate coveredUntil = null;
        for (CvModel.Exp e : byStart) {
            LocalDate end = e.current() || e.end() == null ? LocalDate.now() : e.end();
            LocalDate from = coveredUntil != null && coveredUntil.isAfter(e.start()) ? coveredUntil : e.start();
            if (end.isAfter(from)) months += Period.between(from, end).toTotalMonths();
            if (coveredUntil == null || end.isAfter(coveredUntil)) coveredUntil = end;
        }
        return months / 12.0;
    }

    // ---- job description matching -----------------------------------------------------------------------------------------------------------

    /** Compares a pasted job description with the CV. It only reports; it never writes anything into the CV. */
    static final class JobMatcher {
        private static final Set<String> STOP = new java.util.HashSet<>(java.util.Arrays.asList(
                "the", "and", "for", "with", "you", "your", "our", "are", "will", "have", "has", "that", "this", "from", "not", "but", "all", "any", "can", "who", "what", "when", "where", "how", "their", "they", "them", "its", "into", "out", "per", "such", "also", "more", "most", "other",
                "able", "ability", "about", "across", "after", "along", "etc", "using", "use", "used", "new", "good", "great", "strong", "excellent", "work", "working", "works", "team", "teams", "role", "job", "company", "years", "year", "experience", "experienced", "skills", "skill",
                "knowledge", "required", "requirements", "preferred", "responsibilities", "responsible", "including", "include", "plus", "must", "should", "would", "could", "looking", "join", "help", "make", "build", "building", "within", "between", "over", "least", "well", "need", "needs", "being", "been",
                "candidate", "candidates", "position", "opportunity", "environment", "ensure", "support", "provide", "develop", "development", "business", "understanding", "high", "level", "related", "relevant", "demonstrated", "proven", "minimum", "degree", "bachelor", "qualifications", "benefits",
                "في", "من", "على", "الى", "إلى", "عن", "مع", "هذا", "هذه", "ذلك", "التي", "الذي", "او", "أو", "و", "ان", "أن", "كما", "لدى", "ذو", "ذات", "يجب", "يفضل", "خبره", "خبرة", "سنوات", "سنه", "سنة", "مهارات", "مهاره", "قدره", "القدره", "القدرة", "فريق", "شركه", "شركة", "وظيفه", "وظيفة", "مطلوب", "متطلبات", "مسؤوليات", "المسؤوليات", "معرفه", "معرفة", "جيده", "جيدة", "للعمل", "العمل", "الى"));
        private static final Pattern PREFERRED_LINE = Pattern.compile("(?i)(preferred|nice to have|a plus|bonus|desirable|advantage|يفضل|ميزة|مفضل|افضلية)");
        private static final Pattern REQUIRED_LINE = Pattern.compile("(?i)(required|requirements|must|qualifications|minimum|essential|you have|you will need|متطلبات|يجب|مطلوب|مؤهلات|اساسي)");
        private static final Pattern YEARS = Pattern.compile("(?i)(\\d{1,2})\\s*\\+?\\s*(?:-\\s*\\d{1,2}\\s*)?(?:years|yrs|year|سنوات|سنه|سنة)");

        static Map<String, Object> match(CvModel m, String cvText, String job) {
            Map<String, Integer> score = new LinkedHashMap<>();
            Map<String, Boolean> preferred = new LinkedHashMap<>();
            boolean inPreferred = false;
            for (String line : job.split("\\n")) {
                if (PREFERRED_LINE.matcher(line).find() && line.length() < 80) inPreferred = true;
                else if (REQUIRED_LINE.matcher(line).find() && line.length() < 80) inPreferred = false;
                boolean linePreferred = inPreferred || PREFERRED_LINE.matcher(line).find();
                boolean linePrio = REQUIRED_LINE.matcher(line).find();
                List<String> toks = tokens(line);
                for (int i = 0; i < toks.size(); i++) {
                    String t = toks.get(i);
                    if (!stop(t)) add(score, preferred, t, linePrio ? 3 : 2, linePreferred, techLike(line, t));
                    if (i + 1 < toks.size() && !stop(t) && !stop(toks.get(i + 1))) add(score, preferred, t + " " + toks.get(i + 1), 2, linePreferred, false);
                }
            }
            // keep the strongest terms; a bigram replaces its words when it occurs as often
            List<Map.Entry<String, Integer>> ranked = new ArrayList<>(score.entrySet());
            ranked.removeIf(e -> e.getKey().length() < 3 && !e.getKey().matches(".*[+#].*"));
            ranked.sort((a, b) -> b.getValue() - a.getValue());
            List<String> top = new ArrayList<>();
            for (var e : ranked) {
                if (top.size() >= 30) break;
                String k = e.getKey();
                if (!k.contains(" ") && top.stream().anyMatch(t -> t.contains(" ") && t.contains(k) && score.get(t) >= e.getValue())) continue;
                if (e.getValue() < 2) continue;
                top.add(k);
            }
            List<Map<String, Object>> matched = new ArrayList<>(), missing = new ArrayList<>();
            for (String k : top) {
                boolean has = AtsService.present(cvText, k) || cvText.contains(k);
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("keyword", k);
                item.put("preferred", preferred.getOrDefault(k, false));
                (has ? matched : missing).add(item);
            }
            int percent = top.isEmpty() ? 0 : (int) Math.round(matched.size() * 100.0 / top.size());
            // skills the CV already lists that the job also mentions
            String jobNorm = AtsService.norm(job);
            List<String> relevant = new ArrayList<>();
            for (CvModel.Skill s : m.skills()) if (!s.name().isBlank() && jobNorm.contains(AtsService.norm(s.name()))) relevant.add(s.name());
            // experience requirement
            Matcher ym = YEARS.matcher(job);
            int asked = 0;
            while (ym.find()) asked = Math.max(asked, Integer.parseInt(ym.group(1)));
            double have = AtsService.experienceYears(m);
            Map<String, Object> gap = new LinkedHashMap<>();
            gap.put("requiredYears", asked == 0 ? null : asked);
            gap.put("cvYears", Math.round(have * 10) / 10.0);
            gap.put("gap", asked > 0 && have + 0.5 < asked);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("percent", percent);
            out.put("matched", matched);
            out.put("missing", missing);
            out.put("relevantSkills", relevant);
            out.put("experience", gap);
            out.put("total", top.size());
            return out;
        }

        private static void add(Map<String, Integer> score, Map<String, Boolean> pref, String term, int w, boolean preferred, boolean tech) {
            score.merge(term, tech ? w + 1 : w, Integer::sum);
            pref.merge(term, preferred, (a, b) -> a && b);
        }

        private static boolean techLike(String line, String t) {
            return t.matches(".*[+#.].*") || (t.length() <= 5 && line.contains(t.toUpperCase(Locale.ROOT)) && !line.contains(" " + t + " "));
        }

        private static boolean stop(String t) { return t.length() < 2 || STOP.contains(t) || t.matches("[0-9]+"); }

        private static List<String> tokens(String line) {
            String n = AtsService.norm(line).replaceAll("[^\\p{L}\\p{N}+#. ]", " ").replaceAll("(?<![\\p{L}\\p{N}])\\.|\\.(?![\\p{L}\\p{N}])", " ");
            List<String> out = new ArrayList<>();
            for (String t : n.split("\\s+")) { String c = t.replaceAll("^[+#.]+|[.]+$", ""); if (!c.isEmpty()) out.add(c); }
            return out;
        }
    }
}
