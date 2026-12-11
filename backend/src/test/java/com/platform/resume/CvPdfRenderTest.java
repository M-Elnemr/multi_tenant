package com.platform.resume;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/** Draws every template in both languages and writes the pages as pictures to build/cv-samples so they can be looked at. */
class CvPdfRenderTest {
    @Test
    void everyTemplateDrawsInBothLanguages() throws Exception {
        Path dir = Path.of(System.getProperty("cv.out", "build/cv-samples"));
        Files.createDirectories(dir);
        for (String tpl : new String[] {"executive", "modern", "ats", "technical", "creative"}) {
            for (String lang : new String[] {"en", "ar"}) {
                for (int jobs : new int[] {1, 5}) {
                    CvModel m = lang.equals("en") ? CvSamples.english(tpl, jobs, true) : CvSamples.arabic(tpl, jobs);
                    CvPdf.Result r = CvPdf.render(m);
                    String base = tpl + "-" + lang + "-" + jobs + "j";
                    Files.write(dir.resolve(base + ".pdf"), r.pdf());
                    for (int p = 1; p <= r.pages(); p++) Files.write(dir.resolve(base + "-p" + p + ".png"), PdfTools.png(r.pdf(), p, 70));
                    assertThat(r.pages()).isBetween(1, 6);
                    assertThat(PdfTools.fontsEmbedded(r.pdf())).as(base + " fonts embedded").isTrue();
                    assertThat(PdfTools.text(r.pdf())).as(base + " has text").isNotBlank();
                    String norm = AtsService.norm(PdfTools.text(r.pdf()));
                    assertThat(AtsService.present(norm, m.email())).as(base + " email readable").isTrue();
                    assertThat(AtsService.present(norm, m.name())).as(base + " name readable").isTrue();
                }
            }
        }
    }
}
