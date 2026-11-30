package com.platform;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.platform.outreach.CsvImportService;
import com.platform.outreach.TableReader;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;

class TableReaderTest {
    @Test
    void csvWithBomQuotesAndSemicolons() {
        String csv = "﻿الاسم;الموبايل;المدينة\n\"عيادة \"\"النور\"\"\";01012345678;الزقازيق\n;;\nمكتب س;٠١١١٢٣٤٥٦٧٨;القاهرة\n";
        var rows = TableReader.read("a.csv", csv.getBytes(StandardCharsets.UTF_8));
        assertEquals(3, rows.size());
        assertEquals("عيادة \"النور\"", rows.get(1).get(0));
        assertEquals(List.of("name", "phone", "city"), CsvImportService.guessMapping(rows.get(0)));
    }

    @Test
    void xlsxFirstSheetWithSharedStringsAndGaps() throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(bo)) {
            z.putNextEntry(new ZipEntry("xl/sharedStrings.xml"));
            z.write("<sst><si><t>Name</t></si><si><t>Phone</t></si><si><t>عيادة الأمل</t></si></sst>".getBytes(StandardCharsets.UTF_8)); z.closeEntry();
            z.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            z.write(("<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"C1\" t=\"s\"><v>1</v></c></row>"
                    + "<row r=\"2\"><c r=\"A2\" t=\"s\"><v>2</v></c><c r=\"C2\"><v>1012345678.0</v></c></row></sheetData></worksheet>").getBytes(StandardCharsets.UTF_8)); z.closeEntry();
        }
        var rows = TableReader.read("a.xlsx", bo.toByteArray());
        assertEquals(List.of("Name", "", "Phone"), rows.get(0));
        assertEquals(List.of("عيادة الأمل", "", "1012345678"), rows.get(1));
        assertEquals(java.util.Arrays.asList("name", null, "phone"), CsvImportService.guessMapping(rows.get(0)));
    }
}
