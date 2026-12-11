package com.platform.resume;

import com.lowagie.text.Chunk;
import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.FontSelector;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfGState;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPCellEvent;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfWriter;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Draws a CV as a real A4 document with embedded fonts, selectable text and clickable links. Five genuinely different designs share one layout kit:
 * executive (serif, single column, rules), modern (coloured sidebar), ats (plain single column, no decoration), technical (monospace accents, side panel,
 * projects first), creative (full-width colour header, cards). Arabic is shaped and laid out right-to-left with a mirrored layout; Latin and Arabic
 * fonts are picked per character so mixed text renders correctly.
 */
public final class CvPdf {
    public record Result(byte[] pdf, int pages, boolean clipped) {}

    // ---- fonts --------------------------------------------------------------------------------------------------------
    private record Fam(BaseFont lat, BaseFont latB, BaseFont ar, BaseFont arB) {}
    private record St(Fam fam, float size, boolean bold, Color color) {}

    static boolean DEBUG = false;
    private static volatile Fam SANS, SERIF, MONO;

    private static BaseFont load(String file) {
        try (InputStream in = CvPdf.class.getResourceAsStream("/fonts/resume/" + file)) {
            byte[] ttf = in.readAllBytes();
            return BaseFont.createFont(file, BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, ttf, null);
        } catch (Exception e) {
            throw new IllegalStateException("Missing font " + file, e);
        }
    }

    private static synchronized void fonts() {
        if (SANS != null) return;
        BaseFont arR = load("NotoSansArabic-Regular.ttf"), arB = load("NotoSansArabic-Bold.ttf");
        SANS = new Fam(load("NotoSans-Regular.ttf"), load("NotoSans-Bold.ttf"), arR, arB);
        SERIF = new Fam(load("NotoSerif-Regular.ttf"), load("NotoSerif-Bold.ttf"), load("NotoNaskhArabic-Regular.ttf"), load("NotoNaskhArabic-Bold.ttf"));
        BaseFont mono = load("NotoSansMono-Regular.ttf");
        MONO = new Fam(mono, mono, arR, arB);
    }

    /** True when the text can be drawn with the bundled fonts (used by the ATS check for characters that would print as blanks). */
    public static boolean printable(char c) {
        fonts();
        if (c == '\n' || c == ' ') return true;
        return SANS.lat.charExists(c) || SANS.ar.charExists(c);
    }

    /** Plain text safe for the fonts: control characters out, odd spaces normalised, characters no font has dropped. */
    static String clean(String s) {
        if (s == null) return "";
        fonts();
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == ' ' || c == '\t' || c == ' ' || c == ' ') c = ' ';
            if (c == '​' || c == '‍' || c == '﻿' || c == '‎' || c == '‏') continue;
            if (c < 32 && c != '\n') continue;
            if (Character.isSurrogate(c)) continue;
            if (c != '\n' && !printable(c)) continue;
            b.append(c);
        }
        return b.toString();
    }

    private static Phrase ph(String s, St st) {
        FontSelector sel = new FontSelector();
        sel.addFont(new Font(st.bold ? st.fam.latB : st.fam.lat, st.size, Font.NORMAL, st.color));
        sel.addFont(new Font(st.bold ? st.fam.arB : st.fam.ar, st.size, Font.NORMAL, st.color));
        return sel.process(clean(s));
    }

    private static Phrase link(String s, St st, String url) {
        Phrase p = ph(s, st);
        for (Object o : p.getChunks()) ((Chunk) o).setAnchor(url);
        return p;
    }

    // ---- small helpers ------------------------------------------------------------------------------------------------
    private static Color hex(String h, Color fallback) {
        try { return h != null && h.matches("#[0-9a-fA-F]{6}") ? Color.decode(h) : fallback; } catch (RuntimeException e) { return fallback; }
    }
    private static Color mix(Color a, Color b, float t) {
        return new Color(Math.round(a.getRed() * (1 - t) + b.getRed() * t), Math.round(a.getGreen() * (1 - t) + b.getGreen() * t), Math.round(a.getBlue() * (1 - t) + b.getBlue() * t));
    }
    private static Color dark(Color c, float t) { return mix(c, Color.BLACK, t); }
    private static Color tint(Color c, float t) { return mix(c, Color.WHITE, t); }

    private static final String[][] MONTHS = {
            {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"},
            {"يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"}};

    static String month(String lang, LocalDate d) {
        if (d == null) return "";
        return MONTHS["ar".equals(lang) ? 1 : 0][d.getMonthValue() - 1] + " " + d.getYear();
    }

    static String range(String lang, LocalDate s, LocalDate e, boolean current) {
        String present = "ar".equals(lang) ? "حتى الآن" : "Present";
        String a = month(lang, s), b = current ? present : month(lang, e);
        if (a.isEmpty() && b.isEmpty()) return "";
        if (a.isEmpty()) return b;
        if (b.isEmpty()) return a;
        return a + " – " + b;
    }

    private static String shortUrl(String u) {
        return u == null ? "" : u.replaceFirst("^https?://(www\\.)?", "").replaceAll("/$", "");
    }

    static String sectionTitle(String lang, String key, boolean ats) {
        boolean ar = "ar".equals(lang);
        return switch (key) {
            case "summary" -> ar ? "الملخص المهني" : "Professional Summary";
            case "experience" -> ar ? "الخبرة العملية" : "Work Experience";
            case "education" -> ar ? "التعليم" : "Education";
            case "skills" -> ar ? "المهارات" : "Skills";
            case "projects" -> ar ? "المشاريع" : "Projects";
            case "certificates" -> ar ? "الشهادات والدورات" : "Certifications";
            case "languages" -> ar ? "اللغات" : "Languages";
            case "awards" -> ar ? "الجوائز" : "Awards";
            case "publications" -> ar ? "المنشورات" : "Publications";
            case "volunteering" -> ar ? "العمل التطوعي" : "Volunteering";
            case "conferences" -> ar ? "المؤتمرات" : "Conferences";
            case "memberships" -> ar ? "العضويات المهنية" : "Professional Memberships";
            case "references" -> ar ? "المراجع" : "References";
            case "contact" -> ar ? "التواصل" : "Contact";
            default -> key;
        };
    }

    private static String levelText(String lang, String level) {
        boolean ar = "ar".equals(lang);
        return switch (level == null ? "" : level) {
            case "native" -> ar ? "اللغة الأم" : "Native";
            case "fluent" -> ar ? "إتقان" : "Fluent";
            case "professional" -> ar ? "مستوى مهني" : "Professional";
            case "intermediate" -> ar ? "متوسط" : "Intermediate";
            case "basic" -> ar ? "أساسي" : "Basic";
            default -> level == null ? "" : level;
        };
    }

    // ---- the drawing context ---------------------------------------------------------------------------------------------
    private static final class Ctx {
        final CvModel m;
        final boolean rtl;
        final int dir;
        final int start, end;
        final String tpl;
        final Fam head, body;
        final Color ink, muted, accent, accent2, rule, panel;
        final float size;
        final float sideW;
        final boolean sidebar;   // a coloured/tinted column beside the main flow
        final boolean panelRight;   // which physical side it sits on (modern: the start side, technical: the end side)
        boolean clipped;
        Document doc;
        PdfWriter writer;

        Ctx(CvModel m) {
            this.m = m;
            this.rtl = m.rtl();
            this.dir = rtl ? PdfWriter.RUN_DIRECTION_RTL : PdfWriter.RUN_DIRECTION_LTR;
            // in a right-to-left cell OpenPDF reads LEFT/RIGHT as start/end, so the same constants serve both languages
            this.start = Element.ALIGN_LEFT;
            this.end = Element.ALIGN_RIGHT;
            this.tpl = m.template();
            this.panelRight = "technical".equals(tpl) ? !rtl : rtl;
            switch (tpl) {
                case "executive" -> {
                    head = SERIF; body = SANS; ink = new Color(0x1b2438); muted = new Color(0x5b6475);
                    accent = hex(m.accent(), new Color(0x1b2438)); accent2 = new Color(0xa8864a); rule = new Color(0xcfd4dd); panel = Color.WHITE; size = 9.6f; sideW = 0; sidebar = false;
                }
                case "modern" -> {
                    head = SANS; body = SANS; ink = new Color(0x1f2937); muted = new Color(0x6b7280);
                    accent = hex(m.accent(), new Color(0x0f766e)); accent2 = tint(accent, 0.55f); rule = new Color(0xe5e7eb); panel = dark(accent, 0.5f); size = 9.4f; sideW = 190; sidebar = true;
                }
                case "technical" -> {
                    head = SANS; body = SANS; ink = new Color(0x0f172a); muted = new Color(0x64748b);
                    accent = hex(m.accent(), new Color(0x0369a1)); accent2 = new Color(0x16a34a); rule = new Color(0xe2e8f0); panel = new Color(0xf1f5f9); size = 9.2f; sideW = 176; sidebar = true;
                }
                case "creative" -> {
                    head = SANS; body = SANS; ink = new Color(0x1e1b4b); muted = new Color(0x6b6a85);
                    accent = hex(m.accent(), new Color(0x4338ca)); accent2 = new Color(0xf97316); rule = new Color(0xe0e0f0); panel = Color.WHITE; size = 9.6f; sideW = 0; sidebar = false;
                }
                default -> {   // ats
                    head = SANS; body = SANS; ink = Color.BLACK; muted = new Color(0x333333);
                    accent = Color.BLACK; accent2 = Color.BLACK; rule = new Color(0x888888); panel = Color.WHITE; size = 10f; sideW = 0; sidebar = false;
                }
            }
        }

        St body(float delta) { return new St(body, size + delta, false, ink); }
        St bodyB(float delta) { return new St(body, size + delta, true, ink); }
        St muted(float delta) { return new St(body, size + delta, false, muted); }
        St headSt(float size, boolean bold, Color c) { return new St(head, size, bold, c); }

        PdfPCell cell(Phrase p, int align) {
            PdfPCell c = new PdfPCell(p);
            c.setBorder(DEBUG ? Rectangle.BOX : Rectangle.NO_BORDER);
            if (DEBUG) c.setBorderColor(Color.RED);
            c.setPadding(0);
            c.setRunDirection(dir);
            c.setHorizontalAlignment(align);
            c.setLeading(0, 1.38f);
            return c;
        }

        PdfPTable table(float... widths) {
            PdfPTable t = new PdfPTable(widths.length);
            t.setWidthPercentage(100);
            try {
                float[] w = widths.clone();
                if (rtl) for (int a = 0, b = w.length - 1; a < b; a++, b--) { float x = w[a]; w[a] = w[b]; w[b] = x; }
                t.setWidths(w);
            } catch (Exception e) { throw new IllegalStateException(e); }
            return t;
        }

        /** Adds one row given in reading order; for Arabic the cells are placed right to left (tables stay left-to-right, only the text is bidirectional). */
        void row(PdfPTable t, PdfPCell... cells) {
            if (rtl) for (int i = cells.length - 1; i >= 0; i--) t.addCell(cells[i]);
            else for (PdfPCell c : cells) t.addCell(c);
        }

        PdfPTable para(Phrase p, int align, float before, float after) {
            PdfPTable t = table(1);
            t.addCell(cell(p, align));
            t.setSpacingBefore(before);
            t.setSpacingAfter(after);
            return t;
        }

        PdfPTable para(String s, St st, float before, float after) { return para(ph(s, st), start, before, after); }

        PdfPTable bullets(List<String> items, St st, String mark, float after) {
            PdfPTable t = table(2.4f, 100);
            for (String it : items) {
                if (it == null || it.isBlank()) continue;
                row(t, cell(ph(mark, new St(st.fam, st.size, true, accent)), start), cell(ph(it, st), start));
                PdfPCell gap = cell(new Phrase(""), start); gap.setColspan(2); gap.setFixedHeight(2.4f); t.addCell(gap);
            }
            t.setSpacingAfter(after);
            return t;
        }
    }

    // ---- entry point -------------------------------------------------------------------------------------------------------
    public static Result render(CvModel m) {
        fonts();
        Ctx x = new Ctx(m);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        float top = 44, bottom = 50, side = 40;
        float left = side, right = side;
        if (x.sidebar) { if (x.panelRight) right = x.sideW + 24; else left = x.sideW + 24; }
        if ("creative".equals(x.tpl)) { top = 40; }
        if (x.sidebar) { if (x.panelRight) left = 36; else right = 34; }
        if ("executive".equals(x.tpl)) { left = 54; right = 54; top = 50; }
        if ("ats".equals(x.tpl)) { left = 50; right = 50; top = 46; bottom = 46; }
        Document doc = new Document(PageSize.A4, left, right, top, bottom);
        doc.addTitle(m.name() + (m.headline().isBlank() ? "" : " - " + m.headline()));
        doc.addAuthor(m.name());
        doc.addCreator("Elmanassa Resume");
        doc.addSubject("CV");
        int[] pages = {0};
        try {
            PdfWriter w = PdfWriter.getInstance(doc, out);
            x.doc = doc;
            x.writer = w;
            w.setViewerPreferences(PdfWriter.DisplayDocTitle);
            ColumnText[] sideCt = new ColumnText[1];
            w.setPageEvent(new PdfPageEventHelper() {
                @Override public void onStartPage(PdfWriter wr, Document d) {
                    pages[0]++;
                    background(x, wr, pages[0]);
                }
                @Override public void onEndPage(PdfWriter wr, Document d) {
                    if (x.sidebar && pages[0] == 1) {
                        ColumnText ct = new ColumnText(wr.getDirectContent());
                        ct.setRunDirection(x.dir);
                        float pw = PageSize.A4.getWidth();
                        float llx = x.panelRight ? pw - x.sideW + 16 : 18, urx = x.panelRight ? pw - 18 : x.sideW - 16;
                        ct.setSimpleColumn(llx, 40, urx, PageSize.A4.getHeight() - 40);
                        for (PdfPTable t : sidebarBlocks(x)) ct.addElement(t);
                        try {
                            int st = ct.go();
                            if (ColumnText.hasMoreText(st)) x.clipped = true;
                        } catch (Exception e) { throw new IllegalStateException(e); }
                        sideCt[0] = ct;
                    }
                    if (!"ats".equals(x.tpl) && pages[0] > 1) {
                        ColumnText.showTextAligned(wr.getDirectContent(), Element.ALIGN_CENTER, ph(x.m.name() + "  ·  " + pages[0], new St(SANS, 7.5f, false, new Color(0x94a3b8))),
                                PageSize.A4.getWidth() / 2 + (x.sidebar ? (x.panelRight ? -x.sideW / 2 : x.sideW / 2) : 0), 26, 0, x.dir, 0);
                    }
                }
            });
            doc.open();
            mainFlow(x);
            doc.close();
        } catch (Exception e) {
            throw new IllegalStateException("Could not generate the CV PDF", e);
        }
        byte[] bytes = out.toByteArray();
        return new Result(bytes, PdfTools.pages(bytes), x.clipped);
    }

    // ---- page backgrounds -------------------------------------------------------------------------------------------------------
    private static void background(Ctx x, PdfWriter w, int page) {
        PdfContentByte u = w.getDirectContentUnder();
        float pw = PageSize.A4.getWidth(), ph = PageSize.A4.getHeight();
        switch (x.tpl) {
            case "modern" -> {
                u.setColorFill(x.panel);
                u.rectangle(x.panelRight ? pw - x.sideW : 0, 0, x.sideW, ph);
                u.fill();
                u.setColorFill(x.accent);
                u.rectangle(x.panelRight ? pw - x.sideW - 5 : x.sideW, 0, 5, ph);
                u.fill();
            }
            case "technical" -> {
                u.setColorFill(x.accent);
                u.rectangle(0, ph - 8, pw, 8);
                u.fill();
                u.setColorFill(x.panel);
                u.rectangle(x.panelRight ? pw - x.sideW : 0, 0, x.sideW, ph - 8);
                u.fill();
                u.setColorFill(x.accent);
                u.rectangle(x.panelRight ? pw - x.sideW - 1.2f : x.sideW, 0, 1.2f, ph - 8);
                u.fill();
            }
            case "creative" -> {
                if (page == 1) {
                    float h = 168;
                    u.setColorFill(x.accent);
                    u.rectangle(0, ph - h, pw, h);
                    u.fill();
                    PdfGState g = new PdfGState();
                    g.setFillOpacity(0.16f);
                    u.saveState();
                    u.setGState(g);
                    u.setColorFill(Color.WHITE);
                    float cx = x.rtl ? 70 : pw - 70;
                    u.circle(cx, ph - 30, 120);
                    u.fill();
                    u.circle(x.rtl ? pw - 40 : 40, ph - h + 8, 52);
                    u.fill();
                    u.restoreState();
                    u.setColorFill(x.accent2);
                    u.rectangle(0, ph - h - 5, pw, 5);
                    u.fill();
                    header(x, w);
                } else {
                    u.setColorFill(x.accent);
                    u.rectangle(0, ph - 10, pw, 10);
                    u.fill();
                }
            }
            case "executive" -> {
                if (page == 1) {
                    u.setColorFill(x.accent2);
                    u.rectangle(54, ph - 26, 46, 3);
                    u.fill();
                }
            }
            default -> {}
        }
    }

    /** Creative's page-1 header text sits on the colour band; drawn after the band so it is above it. */
    private static void header(Ctx x, PdfWriter w) {
        PdfContentByte cb = w.getDirectContent();
        float pw = PageSize.A4.getWidth(), ph = PageSize.A4.getHeight();
        float pad = 40;
        float photoR = 46;
        boolean photo = x.m.photo() != null;
        float cx = x.rtl ? pad + photoR : pw - pad - photoR, cy = ph - 84;
        float textL = pad, textR = pw - pad;
        if (photo) { if (x.rtl) textL = pad + photoR * 2 + 20; else textR = pw - pad - photoR * 2 - 20; }
        if (photo) {
            try {
                com.lowagie.text.Image img = com.lowagie.text.Image.getInstance(x.m.photo());
                cb.saveState();
                cb.circle(cx, cy, photoR);
                cb.clip();
                cb.newPath();
                img.scaleAbsolute(photoR * 2, photoR * 2);
                img.setAbsolutePosition(cx - photoR, cy - photoR);
                cb.addImage(img);
                cb.restoreState();
                cb.setColorStroke(Color.WHITE);
                cb.setLineWidth(2.2f);
                cb.circle(cx, cy, photoR);
                cb.stroke();
            } catch (Exception ignored) { /* a broken photo is simply left out */ }
        }
        ColumnText ct = new ColumnText(cb);
        ct.setRunDirection(x.dir);
        ct.setSimpleColumn(textL, ph - 168 + 12, textR, ph - 30);
        ct.setLeading(0, 1.15f);
        Color white = Color.WHITE;
        ct.addElement(x.para(ph(x.m.name(), new St(SANS, 30, true, white)), x.start, 0, 3));
        if (!x.m.headline().isBlank()) ct.addElement(x.para(ph(x.m.headline(), new St(SANS, 12.5f, false, tint(x.accent2, 0.35f))), x.start, 0, 8));
        for (PdfPTable t : contactTables(x, new St(SANS, 9, false, white), true)) ct.addElement(t);
        try { ct.go(); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static List<PdfPTable> contactTables(Ctx x, St st, boolean inline) {
        List<Phrase> items = new ArrayList<>();
        CvModel m = x.m;
        if (!m.email().isBlank()) items.add(link(m.email(), st, "mailto:" + m.email()));
        if (!m.phone().isBlank()) items.add(ph(m.phone(), st));
        if (!m.location().isBlank()) items.add(ph(m.location(), st));
        for (CvModel.Link l : m.links()) items.add(link(shortUrl(l.url()), st, l.url()));
        List<PdfPTable> out = new ArrayList<>();
        if (items.isEmpty()) return out;
        if (inline) {
            Phrase all = new Phrase();
            for (int i = 0; i < items.size(); i++) {
                if (i > 0) all.add(ph("   |   ", st));
                all.addAll(items.get(i));
            }
            out.add(x.para(all, x.start, 0, 0));
        } else {
            for (Phrase p : items) out.add(x.para(p, x.start, 0, 3.5f));
        }
        return out;
    }

    // ---- the main flow -------------------------------------------------------------------------------------------------------------
    private static void mainFlow(Ctx x) throws Exception {
        Document doc = x.doc;
        CvModel m = x.m;
        switch (x.tpl) {
            case "creative" -> doc.add(spacer(168 - 40 + 14));
            case "executive" -> {
                doc.add(x.para(ph(m.name(), new St(SERIF, 27, true, x.ink)), x.start, 6, 2));
                if (!m.headline().isBlank()) doc.add(x.para(ph(m.headline(), new St(SANS, 11.5f, false, x.accent2)), x.start, 0, 6));
                for (PdfPTable t : contactTables(x, x.muted(-0.8f), true)) doc.add(t);
                doc.add(rule(x, 1.1f, x.ink, 9, 4));
            }
            case "ats" -> {
                doc.add(x.para(ph(m.name(), new St(SANS, 20, true, Color.BLACK)), x.start, 0, 2));
                if (!m.headline().isBlank()) doc.add(x.para(ph(m.headline(), new St(SANS, 11, false, Color.BLACK)), x.start, 0, 3));
                for (PdfPTable t : contactTables(x, new St(SANS, 9.5f, false, Color.BLACK), true)) doc.add(t);
                doc.add(rule(x, 0.6f, Color.BLACK, 6, 2));
            }
            case "modern" -> {
                doc.add(x.para(ph(m.name(), new St(SANS, 27, true, x.accent)), x.start, 4, 1));
                if (!m.headline().isBlank()) doc.add(x.para(ph(m.headline(), new St(SANS, 12, false, x.muted)), x.start, 0, 10));
            }
            case "technical" -> {
                doc.add(x.para(ph(m.name(), new St(SANS, 25, true, x.ink)), x.start, 4, 1));
                if (!m.headline().isBlank()) doc.add(x.para(ph((x.rtl ? "" : "> ") + m.headline(), new St(MONO, 11, false, x.accent)), x.start, 0, 10));
            }
            default -> {}
        }
        for (String key : m.order()) {
            if (sideKey(x, key)) continue;
            switch (key) {
                case "summary" -> summary(x);
                case "experience" -> experience(x);
                case "education" -> education(x);
                case "skills" -> skillsMain(x);
                case "projects" -> projects(x);
                case "certificates" -> certificates(x);
                case "languages" -> languagesMain(x);
                default -> extras(x, key);
            }
        }
    }

    /** Sections that live in the side column instead of the main flow. */
    private static boolean sideKey(Ctx x, String key) {
        if (!x.sidebar) return false;
        return switch (x.tpl) {
            case "modern" -> key.equals("skills") || key.equals("languages") || key.equals("certificates");
            case "technical" -> key.equals("skills") || key.equals("languages") || key.equals("certificates");
            default -> false;
        };
    }

    private static PdfPTable spacer(float h) {
        PdfPTable t = new PdfPTable(1);
        t.setWidthPercentage(100);
        PdfPCell c = new PdfPCell(new Phrase(""));
        c.setBorder(Rectangle.NO_BORDER);
        c.setFixedHeight(h);
        t.addCell(c);
        return t;
    }

    private static PdfPTable rule(Ctx x, float weight, Color c, float before, float after) {
        PdfPTable t = new PdfPTable(1);
        t.setWidthPercentage(100);
        PdfPCell cell = new PdfPCell(new Phrase(""));
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColor(c);
        cell.setBorderWidth(weight);
        cell.setFixedHeight(1);
        t.addCell(cell);
        t.setSpacingBefore(before);
        t.setSpacingAfter(after);
        return t;
    }

    private static void need(Ctx x, float pts) {
        if (x.writer.getVerticalPosition(true) - x.doc.bottomMargin() < pts) x.doc.newPage();
    }

    private static void title(Ctx x, String key) throws Exception {
        need(x, 110);
        String text = sectionTitle(x.m.lang(), key, "ats".equals(x.tpl));
        switch (x.tpl) {
            case "executive" -> {
                String t = x.rtl ? text : text.toUpperCase(Locale.ROOT);
                x.doc.add(x.para(ph(t, new St(SERIF, 11, true, x.accent)), x.start, 11, 1));
                x.doc.add(rule(x, 0.6f, x.accent2, 1, 6));
            }
            case "ats" -> {
                String t = x.rtl ? text : text.toUpperCase(Locale.ROOT);
                x.doc.add(x.para(ph(t, new St(SANS, 10.5f, true, Color.BLACK)), x.start, 9, 1));
                x.doc.add(rule(x, 0.5f, Color.BLACK, 0, 4));
            }
            case "modern" -> {
                PdfPTable t = x.table(8, 100);
                PdfPCell sq = x.cell(new Phrase(""), Element.ALIGN_LEFT);
                sq.setBackgroundColor(x.accent);
                sq.setFixedHeight(11);
                PdfPCell tx = x.cell(ph(text, new St(SANS, 12, true, x.accent)), x.start);
                tx.setPaddingLeft(x.rtl ? 0 : 5); tx.setPaddingRight(x.rtl ? 5 : 0);
                x.row(t, sq, tx);
                t.setSpacingBefore(12);
                t.setSpacingAfter(5);
                x.doc.add(t);
            }
            case "technical" -> {
                String lead = x.rtl ? "" : "// ";
                x.doc.add(x.para(ph(lead + (x.rtl ? text : text.toLowerCase(Locale.ROOT)), new St(MONO, 11, true, x.accent)), x.start, 12, 1));
                x.doc.add(rule(x, 0.6f, x.rule, 1, 5));
            }
            case "creative" -> {
                PdfPTable t = x.table(5, 100);
                PdfPCell bar = x.cell(new Phrase(""), Element.ALIGN_LEFT);
                bar.setBackgroundColor(x.accent2);
                bar.setFixedHeight(18);
                PdfPCell tx = x.cell(ph(text, new St(SANS, 15, true, x.accent)), x.start);
                tx.setPaddingLeft(x.rtl ? 0 : 8); tx.setPaddingRight(x.rtl ? 8 : 0);
                tx.setVerticalAlignment(Element.ALIGN_MIDDLE);
                x.row(t, bar, tx);
                t.setSpacingBefore(14);
                t.setSpacingAfter(6);
                x.doc.add(t);
            }
            default -> {}
        }
    }

    private static void head(Ctx x, PdfPTable t, Phrase left, Phrase right) {
        x.row(t, x.cell(left, x.start), x.cell(right == null ? new Phrase("") : right, x.end));
    }

    private static void full(PdfPTable t, PdfPCell c) { c.setColspan(2); t.addCell(c); }

    private static void keep(PdfPTable t, int chars) { t.setKeepTogether(chars < 900); }

    // ---- sections -----------------------------------------------------------------------------------------------------------------
    private static void summary(Ctx x) throws Exception {
        if (x.m.summary().isBlank()) return;
        title(x, "summary");
        PdfPTable p = x.para(x.m.summary(), x.body(0.2f), 0, 3);
        x.doc.add(p);
    }

    private static String bullet(Ctx x) { return switch (x.tpl) { case "ats" -> "-"; case "technical" -> "›"; default -> "•"; }; }

    private static void experience(Ctx x) throws Exception {
        if (x.m.experience().isEmpty()) return;
        title(x, "experience");
        for (CvModel.Exp e : x.m.experience()) {
            PdfPTable t = x.table(100, 38);
            String dates = range(x.m.lang(), e.start(), e.end(), e.current());
            switch (x.tpl) {
                case "ats" -> {
                    // dates stay on the same line as the title (no table columns) so a parser reads one entry per line
                    String line = e.position() + (e.company().isBlank() ? "" : " | " + e.company()) + (e.location().isBlank() ? "" : " | " + e.location()) + (dates.isEmpty() ? "" : " | " + dates);
                    full(t, x.cell(ph(line, x.bodyB(0)), x.start));
                }
                case "executive" -> {
                    head(x, t, ph(e.position(), new St(SERIF, 10.8f, true, x.ink)), dates.isEmpty() ? null : ph(dates, x.muted(-0.4f)));
                    String sub = e.company() + (e.location().isBlank() ? "" : "  ·  " + e.location()) + (e.type().isBlank() ? "" : "  ·  " + e.type());
                    full(t, x.cell(ph(sub, new St(SANS, x.size, false, x.accent2)), x.start));
                }
                case "technical" -> {
                    head(x, t, ph(e.position(), x.bodyB(1.2f)), dates.isEmpty() ? null : ph(dates, new St(MONO, x.size - 1, false, x.muted)));
                    full(t, x.cell(ph(e.company() + (e.location().isBlank() ? "" : " · " + e.location()), new St(SANS, x.size, false, x.accent)), x.start));
                }
                case "creative" -> {
                    head(x, t, ph(e.position(), new St(SANS, 11.4f, true, x.ink)), dates.isEmpty() ? null : ph(dates, new St(SANS, x.size - 0.6f, true, x.accent2)));
                    full(t, x.cell(ph(e.company() + (e.location().isBlank() ? "" : " · " + e.location()), new St(SANS, x.size, true, x.accent)), x.start));
                }
                default -> {   // modern
                    head(x, t, ph(e.position(), x.bodyB(1.2f)), dates.isEmpty() ? null : ph(dates, x.muted(-0.6f)));
                    full(t, x.cell(ph(e.company() + (e.location().isBlank() ? "" : " · " + e.location()) + (e.type().isBlank() ? "" : " · " + e.type()), new St(SANS, x.size, true, x.accent)), x.start));
                }
            }
            int chars = e.description().length() + e.bullets().stream().mapToInt(String::length).sum();
            if (!e.description().isBlank()) {
                PdfPCell d = x.cell(ph(e.description(), x.body(0)), x.start);
                d.setPaddingTop(2.5f);
                full(t, d);
            }
            if (!e.bullets().isEmpty()) {
                PdfPTable b = x.bullets(e.bullets(), x.body(0), bullet(x), 0);
                PdfPCell bc = new PdfPCell(b); bc.setBorder(Rectangle.NO_BORDER); bc.setPadding(0); bc.setPaddingTop(3); full(t, bc);
            }
            if (!e.tech().isEmpty()) {
                String label = x.rtl ? "التقنيات: " : "Tools: ";
                PdfPCell tc = x.cell(ph(label + String.join(", ", e.tech()), "technical".equals(x.tpl) ? new St(MONO, x.size - 1, false, x.accent) : x.muted(-0.4f)), x.start);
                tc.setPaddingTop(3);
                full(t, tc);
            }
            keep(t, chars);
            t.setSpacingAfter("ats".equals(x.tpl) ? 6 : 8);
            x.doc.add(t);
        }
    }

    private static void education(Ctx x) throws Exception {
        if (x.m.education().isEmpty()) return;
        title(x, "education");
        for (CvModel.Edu e : x.m.education()) {
            PdfPTable t = x.table(100, 38);
            String dates = range(x.m.lang(), e.start(), e.end(), false);
            String degree = e.degree() + (e.field().isBlank() ? "" : (e.degree().isBlank() ? "" : " - ") + e.field());
            if ("ats".equals(x.tpl)) {
                String line = (degree.isBlank() ? "" : degree + " | ") + e.institution() + (dates.isEmpty() ? "" : " | " + dates) + (e.grade().isBlank() ? "" : " | " + e.grade());
                full(t, x.cell(ph(line, x.bodyB(0)), x.start));
            } else {
                Color degreeColor = "creative".equals(x.tpl) ? x.ink : x.ink;
                head(x, t, ph(degree.isBlank() ? e.institution() : degree, "executive".equals(x.tpl) ? new St(SERIF, 10.6f, true, degreeColor) : x.bodyB(1f)),
                        dates.isEmpty() ? null : ph(dates, "technical".equals(x.tpl) ? new St(MONO, x.size - 1, false, x.muted) : x.muted(-0.5f)));
                if (!degree.isBlank()) full(t, x.cell(ph(e.institution() + (e.grade().isBlank() ? "" : "  ·  " + e.grade()), new St(SANS, x.size, "creative".equals(x.tpl) || "modern".equals(x.tpl), "executive".equals(x.tpl) ? x.accent2 : x.accent)), x.start));
            }
            if (!e.description().isBlank()) { PdfPCell d = x.cell(ph(e.description(), x.body(0)), x.start); d.setPaddingTop(2); full(t, d); }
            if (!e.bullets().isEmpty()) {
                PdfPCell bc = new PdfPCell(x.bullets(e.bullets(), x.body(0), bullet(x), 0)); bc.setBorder(Rectangle.NO_BORDER); bc.setPadding(0); bc.setPaddingTop(2); full(t, bc);
            }
            t.setKeepTogether(true);
            t.setSpacingAfter(6);
            x.doc.add(t);
        }
    }

    private static List<String> categoriesOf(List<CvModel.Skill> skills) {
        List<String> cats = new ArrayList<>();
        for (CvModel.Skill s : skills) if (!cats.contains(s.category())) cats.add(s.category());
        return cats;
    }

    private static void skillsMain(Ctx x) throws Exception {
        if (x.m.skills().isEmpty()) return;
        title(x, "skills");
        if ("creative".equals(x.tpl)) {
            PdfPTable g = x.table(1, 1, 1);
            List<CvModel.Skill> ss = x.m.skills();
            for (int i = 0; i < ss.size(); i += 3) {
                PdfPCell[] row = new PdfPCell[3];
                for (int k = 0; k < 3; k++) {
                    CvModel.Skill s = i + k < ss.size() ? ss.get(i + k) : null;
                    PdfPCell c = x.cell(s == null ? new Phrase("") : ph(s.name(), new St(SANS, x.size, s.primary(), s.primary() ? x.accent : x.ink)), x.start);
                    c.setPaddingBottom(4);
                    row[k] = c;
                }
                x.row(g, row);
            }
            g.setKeepTogether(true);
            g.setSpacingAfter(4);
            x.doc.add(g);
            return;
        }
        for (String cat : categoriesOf(x.m.skills())) {
            List<String> names = x.m.skills().stream().filter(s -> s.category().equals(cat)).map(CvModel.Skill::name).toList();
            Phrase p = new Phrase();
            String label = cat.isBlank() ? (x.rtl ? "المهارات" : "Skills") : cat;
            p.addAll(ph(label + ": ", new St("technical".equals(x.tpl) ? MONO : SANS, x.size, true, "ats".equals(x.tpl) ? Color.BLACK : x.accent)));
            p.addAll(ph(String.join(x.rtl ? "، " : ", ", names), x.body(0)));
            PdfPTable t = x.para(p, x.start, 0, 3);
            t.setKeepTogether(true);
            x.doc.add(t);
        }
    }

    private static void projects(Ctx x) throws Exception {
        if (x.m.projects().isEmpty()) return;
        title(x, "projects");
        for (CvModel.Proj p : x.m.projects()) {
            PdfPTable t = x.table(100, 38);
            String dates = range(x.m.lang(), p.start(), p.end(), false);
            St nameSt = switch (x.tpl) { case "executive" -> new St(SERIF, 10.6f, true, x.ink); case "technical" -> new St(SANS, x.size + 1.6f, true, x.accent); case "creative" -> new St(SANS, 11.6f, true, x.accent); default -> x.bodyB(1f); };
            head(x, t, ph(p.name(), nameSt), dates.isEmpty() ? null : ph(dates, "technical".equals(x.tpl) ? new St(MONO, x.size - 1, false, x.muted) : x.muted(-0.5f)));
            String sub = p.role() + (p.client().isBlank() ? "" : (p.role().isBlank() ? "" : "  ·  ") + p.client());
            if (!sub.isBlank()) full(t, x.cell(ph(sub, new St(SANS, x.size, "creative".equals(x.tpl), "ats".equals(x.tpl) ? Color.BLACK : "executive".equals(x.tpl) ? x.accent2 : x.muted)), x.start));
            if (!p.description().isBlank()) { PdfPCell d = x.cell(ph(p.description(), x.body(0)), x.start); d.setPaddingTop(2); full(t, d); }
            if (!p.bullets().isEmpty()) { PdfPCell bc = new PdfPCell(x.bullets(p.bullets(), x.body(0), bullet(x), 0)); bc.setBorder(Rectangle.NO_BORDER); bc.setPadding(0); bc.setPaddingTop(3); full(t, bc); }
            if (!p.tech().isEmpty()) {
                String label = x.rtl ? "التقنيات: " : ("technical".equals(x.tpl) ? "stack: " : "Technologies: ");
                PdfPCell tc = x.cell(ph(label + String.join(" · ", p.tech()), "technical".equals(x.tpl) ? new St(MONO, x.size - 0.8f, false, x.accent2) : "creative".equals(x.tpl) ? new St(SANS, x.size - 0.4f, true, x.accent2) : x.muted(-0.4f)), x.start);
                tc.setPaddingTop(3);
                full(t, tc);
            }
            if (!p.demo().isBlank() || !p.repo().isBlank()) {
                Phrase ln = new Phrase();
                St ls = new St(SANS, x.size - 0.6f, false, "ats".equals(x.tpl) ? Color.BLACK : x.accent);
                if (!p.demo().isBlank()) ln.addAll(link(shortUrl(p.demo()), ls, p.demo()));
                if (!p.demo().isBlank() && !p.repo().isBlank()) ln.addAll(ph("   |   ", ls));
                if (!p.repo().isBlank()) ln.addAll(link(shortUrl(p.repo()), ls, p.repo()));
                PdfPCell lc = x.cell(ln, x.start);
                lc.setPaddingTop(2);
                full(t, lc);
            }
            if ("creative".equals(x.tpl)) {
                PdfPTable card = x.table(100);
                PdfPCell inner = new PdfPCell(t);
                inner.setPadding(9);
                inner.setBorderColor(x.rule);
                inner.setBorderWidth(0.8f);
                inner.setBorderWidthTop(3f);
                inner.setBorderColorTop(x.accent2);
                inner.setBackgroundColor(tint(x.accent, 0.96f));
                card.addCell(inner);
                card.setKeepTogether(true);
                card.setSpacingAfter(8);
                x.doc.add(card);
            } else {
                keep(t, p.description().length() + p.bullets().stream().mapToInt(String::length).sum());
                t.setSpacingAfter("ats".equals(x.tpl) ? 6 : 8);
                x.doc.add(t);
            }
        }
    }

    private static void certificates(Ctx x) throws Exception {
        if (x.m.certificates().isEmpty()) return;
        title(x, "certificates");
        for (CvModel.Cert c : x.m.certificates()) {
            PdfPTable t = x.table(100, 22);
            String line = c.name() + (c.issuer().isBlank() ? "" : " - " + c.issuer());
            Phrase left = c.url().isBlank() || "ats".equals(x.tpl) ? ph(line, x.bodyB(0)) : link(line, x.bodyB(0), c.url());
            x.row(t, x.cell(left, x.start), x.cell(ph(c.date() == null ? "" : String.valueOf(c.date().getYear()), x.muted(-0.4f)), x.end));
            t.setKeepTogether(true);
            t.setSpacingAfter(3);
            x.doc.add(t);
        }
    }

    private static void languagesMain(Ctx x) throws Exception {
        if (x.m.languages().isEmpty()) return;
        title(x, "languages");
        Phrase p = new Phrase();
        List<CvModel.Lng> ls = x.m.languages();
        for (int i = 0; i < ls.size(); i++) {
            p.addAll(ph(ls.get(i).name(), x.bodyB(0)));
            String lv = levelText(x.m.lang(), ls.get(i).level());
            if (!lv.isBlank()) p.addAll(ph(" (" + lv + ")", x.muted(0)));
            if (i < ls.size() - 1) p.addAll(ph(x.rtl ? "   •   " : "   •   ", x.muted(0)));
        }
        x.doc.add(x.para(p, x.start, 0, 3));
    }

    private static void extras(Ctx x, String key) throws Exception {
        List<CvModel.Extra> list = x.m.extras().get(key);
        if (list == null || list.isEmpty()) return;
        title(x, key);
        for (CvModel.Extra e : list) {
            PdfPTable t = x.table(100, 22);
            String line = e.title() + (e.organization().isBlank() ? "" : " - " + e.organization());
            x.row(t, x.cell(ph(line, x.bodyB(0)), x.start), x.cell(ph(e.date() == null ? "" : String.valueOf(e.date().getYear()), x.muted(-0.4f)), x.end));
            if (!e.description().isBlank()) {
                PdfPCell d = x.cell(ph(e.description(), x.body(0)), x.start);
                d.setColspan(2);
                d.setPaddingTop(1.5f);
                t.addCell(d);
            }
            t.setKeepTogether(true);
            t.setSpacingAfter(4);
            x.doc.add(t);
        }
    }

    // ---- the side column (modern, technical) ------------------------------------------------------------------------------------------
    private static List<PdfPTable> sidebarBlocks(Ctx x) {
        List<PdfPTable> out = new ArrayList<>();
        boolean modern = "modern".equals(x.tpl);
        Color text = modern ? Color.WHITE : x.ink;
        Color sub = modern ? tint(x.accent, 0.7f) : x.muted;
        St head = modern ? new St(SANS, 10.5f, true, tint(x.accent, 0.62f)) : new St(MONO, 9.6f, true, x.accent);
        CvModel m = x.m;
        if (modern && m.photo() != null) {
            try {
                com.lowagie.text.Image img = com.lowagie.text.Image.getInstance(m.photo());
                img.scaleAbsolute(86, 86);
                img.setAlignment(Element.ALIGN_CENTER);
                PdfPTable t = new PdfPTable(1);
                t.setWidthPercentage(100);
                PdfPCell c = new PdfPCell(img, false);
                c.setBorder(Rectangle.NO_BORDER);
                c.setHorizontalAlignment(Element.ALIGN_CENTER);
                c.setPaddingBottom(10);
                t.addCell(c);
                out.add(t);
            } catch (Exception ignored) { /* left out */ }
        } else if (modern) {
            out.add(spacer(8));
        }
        // contact
        out.add(x.para(ph(label(x, "contact", modern), head), x.start, 0, 5));
        St cs = new St(SANS, 8.8f, false, text);
        if (!m.email().isBlank()) out.add(x.para(link(m.email(), cs, "mailto:" + m.email()), x.start, 0, 3.5f));
        if (!m.phone().isBlank()) out.add(x.para(ph(m.phone(), cs), x.start, 0, 3.5f));
        if (!m.location().isBlank()) out.add(x.para(ph(m.location(), cs), x.start, 0, 3.5f));
        for (CvModel.Link l : m.links()) out.add(x.para(link(shortUrl(l.url()), cs, l.url()), x.start, 0, 3.5f));
        // skills
        if (m.order().contains("skills") && !m.skills().isEmpty()) {
            out.add(x.para(ph(label(x, "skills", modern), head), x.start, 14, 5));
            if (modern) {
                PdfPTable t = x.table(100, 46);
                int n = 0;
                for (CvModel.Skill s : m.skills()) {
                    if (n++ >= 14) break;
                    PdfPCell name = x.cell(ph(s.name(), new St(SANS, 8.8f, s.primary(), text)), x.start);
                    name.setPaddingBottom(5);
                    PdfPCell dots = x.cell(new Phrase(""), x.end);
                    dots.setCellEvent(dots(s.level(), tint(x.accent, 0.55f), mix(x.panel, Color.WHITE, 0.2f), x.rtl));
                    x.row(t, name, dots);
                }
                out.add(t);
            } else {
                for (String cat : categoriesOf(m.skills())) {
                    if (!cat.isBlank()) out.add(x.para(ph(cat, new St(MONO, 8f, true, x.muted)), x.start, 4, 2));
                    String names = String.join(" · ", m.skills().stream().filter(s -> s.category().equals(cat)).map(CvModel.Skill::name).toList());
                    out.add(x.para(ph(names, new St(MONO, 8.4f, false, x.ink)), x.start, 0, 3));
                }
            }
        }
        if (m.order().contains("languages") && !m.languages().isEmpty()) {
            out.add(x.para(ph(label(x, "languages", modern), head), x.start, 14, 5));
            for (CvModel.Lng l : m.languages()) {
                Phrase p = new Phrase();
                p.addAll(ph(l.name(), new St(SANS, 8.8f, true, text)));
                String lv = levelText(m.lang(), l.level());
                if (!lv.isBlank()) p.addAll(ph("  " + lv, new St(SANS, 8.2f, false, sub)));
                out.add(x.para(p, x.start, 0, 3));
            }
        }
        if (m.order().contains("certificates") && !m.certificates().isEmpty()) {
            out.add(x.para(ph(label(x, "certificates", modern), head), x.start, 14, 5));
            int n = 0;
            for (CvModel.Cert c : m.certificates()) {
                if (n++ >= 6) break;
                out.add(x.para(ph(c.name(), new St(SANS, 8.6f, true, text)), x.start, 0, 0));
                String sb = c.issuer() + (c.date() == null ? "" : (c.issuer().isBlank() ? "" : " · ") + c.date().getYear());
                if (!sb.isBlank()) out.add(x.para(ph(sb, new St(SANS, 8f, false, sub)), x.start, 0, 4));
            }
        }
        return out;
    }

    private static String label(Ctx x, String key, boolean modern) {
        String t = sectionTitle(x.m.lang(), key, false);
        if (modern) return x.rtl ? t : t.toUpperCase(Locale.ROOT);
        return (x.rtl ? "" : "// ") + (x.rtl ? t : t.toLowerCase(Locale.ROOT));
    }

    private static PdfPCellEvent dots(int level, Color on, Color off, boolean rtl) {
        return (PdfPCell cell, Rectangle pos, PdfContentByte[] canvases) -> {
            PdfContentByte cb = canvases[PdfPTable.BACKGROUNDCANVAS];
            float r = 2.2f, gap = 6.6f;
            float y = pos.getTop() - 5.2f;
            for (int i = 0; i < 5; i++) {
                float cx = rtl ? pos.getLeft() + 3 + i * gap : pos.getRight() - 3 - (4 - i) * gap;
                cb.setColorFill(i < level ? on : off);
                cb.circle(cx, y, r);
                cb.fill();
            }
        };
    }

    // ---- cover letter ---------------------------------------------------------------------------------------------------------------------------
    /** A one-page (or longer) business letter: sender block, date, recipient, subject, body paragraphs. {@code body} holds greeting, paragraphs and sign-off separated by blank lines. */
    public static byte[] letter(String lang, String name, String headline, List<String> contact, String date, List<String> recipient, String subject, String body) {
        fonts();
        CvModel stub = new CvModel(lang, "executive", null, name, headline, "", "", "", List.of(), "", List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), java.util.Map.of(), List.of(), null);
        Ctx x = new Ctx(stub);
        Color accent = new Color(0x1b2438), muted = new Color(0x5b6475);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A4, 66, 66, 62, 62);
        doc.addTitle((subject == null || subject.isBlank() ? "Cover letter" : subject) + " - " + name);
        doc.addAuthor(name);
        doc.addCreator("Elmanassa Resume");
        try {
            PdfWriter w = PdfWriter.getInstance(doc, out);
            x.doc = doc;
            x.writer = w;
            w.setPageEvent(new PdfPageEventHelper() {
                @Override public void onStartPage(PdfWriter wr, Document d) {
                    PdfContentByte u = wr.getDirectContentUnder();
                    u.setColorFill(new Color(0xa8864a));
                    u.rectangle(66, PageSize.A4.getHeight() - 30, 40, 3);
                    u.fill();
                }
            });
            doc.open();
            doc.add(x.para(ph(name, new St(SERIF, 21, true, accent)), x.start, 0, 2));
            if (headline != null && !headline.isBlank()) doc.add(x.para(ph(headline, new St(SANS, 10.5f, false, new Color(0xa8864a))), x.start, 0, 4));
            if (!contact.isEmpty()) doc.add(x.para(ph(String.join("   |   ", contact), new St(SANS, 9, false, muted)), x.start, 0, 0));
            doc.add(rule(x, 0.8f, accent, 8, 14));
            if (date != null && !date.isBlank()) doc.add(x.para(ph(date, new St(SANS, 10, false, muted)), x.start, 0, 12));
            if (!recipient.isEmpty()) {
                for (String r : recipient) doc.add(x.para(ph(r, new St(SANS, 10.5f, true, Color.BLACK)), x.start, 0, 0));
                doc.add(spacer(10));
            }
            if (subject != null && !subject.isBlank()) doc.add(x.para(ph(subject, new St(SANS, 11, true, accent)), x.start, 0, 10));
            for (String block : body.replace("\r", "").split("\n\\s*\n")) {
                String t = block.strip();
                if (t.isEmpty()) continue;
                PdfPTable p = x.table(1);
                PdfPCell c = x.cell(ph(t, new St(SANS, 10.6f, false, Color.BLACK)), x.start);
                c.setLeading(0, 1.55f);
                p.addCell(c);
                p.setSpacingAfter(9);
                doc.add(p);
            }
            doc.close();
        } catch (Exception e) {
            throw new IllegalStateException("Could not generate the letter PDF", e);
        }
        return out.toByteArray();
    }
}
