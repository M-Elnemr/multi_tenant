package com.platform.outreach;

import com.platform.shared.BusinessException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/** Reads an uploaded list into rows of text: CSV (UTF-8, comma/semicolon/tab, quotes) or XLSX (first sheet), with no extra library. */
public final class TableReader {
    private TableReader() {}

    public static final int MAX_BYTES = 8 * 1024 * 1024;
    public static final int MAX_ROWS = 20_000;

    public static List<List<String>> read(String filename, byte[] data) {
        if (data == null || data.length == 0) throw BusinessException.badRequest("EMPTY_FILE", "The file is empty");
        if (data.length > MAX_BYTES) throw BusinessException.badRequest("FILE_TOO_BIG", "The file is larger than 8 MB");
        boolean zip = data.length > 3 && data[0] == 'P' && data[1] == 'K';
        List<List<String>> rows = zip ? xlsx(data) : csv(new String(data, StandardCharsets.UTF_8));
        if (rows.size() > MAX_ROWS) rows = rows.subList(0, MAX_ROWS);
        return rows;
    }

    static List<List<String>> csv(String text) {
        if (!text.isEmpty() && text.charAt(0) == '﻿') text = text.substring(1);
        String firstLine = text.lines().findFirst().orElse("");
        char sep = count(firstLine, ';') > count(firstLine, ',') ? ';' : count(firstLine, '\t') > count(firstLine, ',') ? '\t' : ',';
        List<List<String>> out = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"') { if (i + 1 < text.length() && text.charAt(i + 1) == '"') { cell.append('"'); i++; } else quoted = false; }
                else cell.append(c);
            } else if (c == '"') quoted = true;
            else if (c == sep) { row.add(cell.toString().trim()); cell.setLength(0); }
            else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') i++;
                row.add(cell.toString().trim()); cell.setLength(0);
                if (row.stream().anyMatch(s -> !s.isEmpty())) out.add(row);
                row = new ArrayList<>();
            } else cell.append(c);
        }
        row.add(cell.toString().trim());
        if (row.stream().anyMatch(s -> !s.isEmpty())) out.add(row);
        return out;
    }

    private static int count(String s, char c) { int n = 0; for (char x : s.toCharArray()) if (x == c) n++; return n; }

    static List<List<String>> xlsx(byte[] data) {
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(data))) {
            List<String> shared = new ArrayList<>();
            byte[] sheet = null;
            ZipEntry e;
            long budget = 40L * 1024 * 1024;   // a zip bomb cannot make us read more than this
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName();
                boolean wantShared = n.equals("xl/sharedStrings.xml"), wantSheet = n.equals("xl/worksheets/sheet1.xml");
                if (!wantShared && !wantSheet) continue;
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int r;
                while ((r = z.read(buf)) > 0) { budget -= r; if (budget < 0) throw BusinessException.badRequest("FILE_TOO_BIG", "The spreadsheet is too large"); bo.write(buf, 0, r); }
                if (wantShared) shared = sharedStrings(bo.toByteArray()); else sheet = bo.toByteArray();
            }
            if (sheet == null) throw BusinessException.badRequest("BAD_XLSX", "No worksheet found in the Excel file");
            return sheetRows(sheet, shared);
        } catch (IOException | javax.xml.parsers.ParserConfigurationException | org.xml.sax.SAXException ex) {
            throw BusinessException.badRequest("BAD_XLSX", "Could not read the Excel file; save it as .xlsx or CSV");
        }
    }

    private static Document parse(byte[] xml) throws IOException, javax.xml.parsers.ParserConfigurationException, org.xml.sax.SAXException {
        DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
        f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return f.newDocumentBuilder().parse(new ByteArrayInputStream(xml));
    }

    private static List<String> sharedStrings(byte[] xml) throws IOException, javax.xml.parsers.ParserConfigurationException, org.xml.sax.SAXException {
        List<String> out = new ArrayList<>();
        NodeList si = parse(xml).getElementsByTagName("si");
        for (int i = 0; i < si.getLength(); i++) out.add(si.item(i).getTextContent());
        return out;
    }

    private static List<List<String>> sheetRows(byte[] xml, List<String> shared) throws IOException, javax.xml.parsers.ParserConfigurationException, org.xml.sax.SAXException {
        List<List<String>> out = new ArrayList<>();
        NodeList rows = parse(xml).getElementsByTagName("row");
        for (int i = 0; i < rows.getLength() && out.size() < MAX_ROWS; i++) {
            Map<Integer, String> cells = new HashMap<>();
            int max = -1;
            NodeList cs = ((Element) rows.item(i)).getElementsByTagName("c");
            for (int j = 0; j < cs.getLength(); j++) {
                Element c = (Element) cs.item(j);
                int col = column(c.getAttribute("r"));
                if (col < 0 || col > 200) continue;
                NodeList vs = c.getElementsByTagName("v");
                String v = vs.getLength() > 0 ? vs.item(0).getTextContent() : c.getTextContent();
                String type = c.getAttribute("t");
                if ("s".equals(type)) { try { v = shared.get(Integer.parseInt(v.trim())); } catch (RuntimeException ex) { v = ""; } }
                else if (v != null && v.matches("-?\\d+\\.0+")) v = v.substring(0, v.indexOf('.'));   // 1012345678.0 -> 1012345678
                cells.put(col, v == null ? "" : v.trim());
                max = Math.max(max, col);
            }
            List<String> row = new ArrayList<>();
            for (int k = 0; k <= max; k++) row.add(cells.getOrDefault(k, ""));
            if (row.stream().anyMatch(s -> !s.isEmpty())) out.add(row);
        }
        return out;
    }

    /** "C12" -> 2 (zero based). */
    private static int column(String ref) {
        int n = 0, i = 0;
        while (i < ref.length() && Character.isLetter(ref.charAt(i))) { n = n * 26 + (Character.toUpperCase(ref.charAt(i)) - 'A' + 1); i++; }
        return i == 0 ? -1 : n - 1;
    }
}
