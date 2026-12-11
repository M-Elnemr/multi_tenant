package com.platform.resume;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;

/** Reads a generated PDF back: the text a parser would see, and page pictures for the on-screen preview. */
public final class PdfTools {
    private PdfTools() {}

    public static String text(byte[] pdf) {
        try (PDDocument d = Loader.loadPDF(pdf)) {
            PDFTextStripper s = new PDFTextStripper();
            s.setSortByPosition(false);   // content order, the order most parsers read
            return s.getText(d);
        } catch (Exception e) {
            throw new IllegalStateException("Could not read the PDF text", e);
        }
    }

    public static int pages(byte[] pdf) {
        try (PDDocument d = Loader.loadPDF(pdf)) { return d.getNumberOfPages(); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    public static boolean fontsEmbedded(byte[] pdf) {
        try (PDDocument d = Loader.loadPDF(pdf)) {
            for (var page : d.getPages()) {
                var res = page.getResources();
                if (res == null) continue;
                for (var name : res.getFontNames()) {
                    var f = res.getFont(name);
                    if (f != null && !f.isEmbedded()) return false;
                }
            }
            return true;
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    public static byte[] png(byte[] pdf, int page, float dpi) {
        try (PDDocument d = Loader.loadPDF(pdf)) {
            int idx = Math.max(0, Math.min(page - 1, d.getNumberOfPages() - 1));
            BufferedImage img = new PDFRenderer(d).renderImageWithDPI(idx, dpi);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(img, "png", out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Could not draw the PDF page", e);
        }
    }
}
