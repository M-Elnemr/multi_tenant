package com.platform.commerce.loyaltycard;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.geom.Ellipse2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;

/** The pictures a wallet card needs, made from the shop's logo (or a plain badge in the shop's colour when it has none). */
final class CardImages {
    private CardImages() {}

    /** The shop's logo fitted inside w x h on a transparent background. */
    static byte[] fit(byte[] logo, int w, int h, String color) {
        BufferedImage src = read(logo);
        var out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        var g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        if (src != null) {
            double s = Math.min((double) w / src.getWidth(), (double) h / src.getHeight());
            int dw = (int) Math.round(src.getWidth() * s), dh = (int) Math.round(src.getHeight() * s);
            g.drawImage(src, 0, (h - dh) / 2, dw, dh, null);   // left-aligned like Apple's own logos
        } else {
            badge(g, Math.min(w, h), parse(color, new Color(0x0F766E)));
        }
        g.dispose();
        return png(out);
    }

    /** A square picture (icon / Google program logo): the logo centred on white, or the badge. */
    static byte[] square(byte[] logo, int size, String color) {
        BufferedImage src = read(logo);
        var out = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        var g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        if (src != null) {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, size, size);
            int pad = size / 10;
            double s = Math.min((double) (size - 2 * pad) / src.getWidth(), (double) (size - 2 * pad) / src.getHeight());
            int dw = (int) Math.round(src.getWidth() * s), dh = (int) Math.round(src.getHeight() * s);
            g.drawImage(src, (size - dw) / 2, (size - dh) / 2, dw, dh, null);
        } else {
            badge(g, size, parse(color, new Color(0x0F766E)));
        }
        g.dispose();
        return png(out);
    }

    /** A round badge with a star cut out: a neutral mark that needs no font. */
    private static void badge(java.awt.Graphics2D g, int size, Color c) {
        g.setColor(c);
        g.fill(new Ellipse2D.Double(1, 1, size - 2, size - 2));
        g.setColor(Color.WHITE);
        g.setStroke(new BasicStroke(Math.max(1f, size / 18f)));
        int n = 5;
        double cx = size / 2.0, cy = size / 2.0, ro = size * 0.30, ri = ro * 0.45;
        var p = new java.awt.geom.Path2D.Double();
        for (int i = 0; i < n * 2; i++) {
            double r = i % 2 == 0 ? ro : ri, a = -Math.PI / 2 + i * Math.PI / n;
            if (i == 0) p.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else p.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
        p.closePath();
        g.fill(p);
    }

    static Color parse(String hex, Color fallback) {
        if (hex == null || !hex.matches("#[0-9a-fA-F]{6}")) return fallback;
        return new Color(Integer.parseInt(hex.substring(1), 16));
    }

    private static BufferedImage read(byte[] data) {
        if (data == null || data.length == 0) return null;
        try { return ImageIO.read(new ByteArrayInputStream(data)); } catch (Exception e) { return null; }
    }

    private static byte[] png(BufferedImage img) {
        try { var out = new ByteArrayOutputStream(); ImageIO.write(img, "png", out); return out.toByteArray(); } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
