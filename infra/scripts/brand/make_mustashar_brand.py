#!/usr/bin/env python3
"""Builds every Elmustashar (المستشار) brand image from the one source logo (web/public/brand/mustashar/source.jpg, 1024x1024, gold judge and gavel on navy).

  python3 infra/scripts/brand/make_mustashar_brand.py

Pillow makes the square marks, icons and favicon. Text images (share image, profile and cover banners) are drawn as HTML and photographed by headless Chrome, because
Pillow here has no Arabic shaping. Needs Google Chrome at the usual macOS path and network access for the Cairo font (a system Arabic font is the fallback).
"""
import base64
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "web/public/brand/mustashar"
SRC = OUT / "source.jpg"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
NAVY = (2, 12, 22)
NAME_AR, TAGLINE_AR = "المستشار", "نظام متكامل للمحامين والمكاتب القانونية"


def rounded(im: Image.Image, size: int, radius_ratio: float = 0.17) -> Image.Image:
    """Square mark with transparent rounded corners (the logo's own border sits inside the cut)."""
    im = im.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * radius_ratio), fill=255)
    im.putalpha(mask.resize((size, size), Image.LANCZOS))
    return im


def marks(src: Image.Image):
    for s in (64, 192, 512):
        src.resize((s, s), Image.LANCZOS).save(OUT / f"mark-{s}.png")                       # square, solid navy (nav bars, OG fallbacks)
    rounded(src, 512).save(OUT / "mark-transparent.png")
    src.resize((800, 800), Image.LANCZOS).save(OUT / "logo-full.png")
    rounded(src, 192).save(OUT / "icon-192.png")
    rounded(src, 512).save(OUT / "icon-512.png")
    pad = Image.new("RGB", (512, 512), NAVY)                                                  # maskable: Android crops to a circle, so keep the art inside the safe zone
    art = src.resize((400, 400), Image.LANCZOS)
    pad.paste(art, (56, 56))
    pad.save(OUT / "icon-maskable-512.png")
    src.resize((180, 180), Image.LANCZOS).save(OUT / "apple-icon.png")                       # iOS rounds it itself: full-bleed, no alpha
    tight = src.crop((120, 100, 904, 884))                                                    # a tighter crop reads better at 16-48 px
    tight.resize((256, 256), Image.LANCZOS).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    (OUT / "social").mkdir(exist_ok=True)
    src.resize((800, 800), Image.LANCZOS).save(OUT / "social/profile-emblem-800.png")


def page(w: int, h: int, logo_b64: str, wide: bool) -> str:
    """Navy canvas, the mark and the name. Tall canvases stack, shallow banners put the mark beside the text."""
    logo_h = int(h * (0.66 if wide else 0.5))
    name_px, tag_px = (int(h * (0.27 if wide else 0.15)), int(h * (0.085 if wide else 0.052)))
    direction = "row" if wide else "column"
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;800&display=block" rel="stylesheet">
<style>
html,body{{margin:0;width:{w}px;height:{h}px;background:rgb({NAVY[0]},{NAVY[1]},{NAVY[2]});overflow:hidden}}
body{{display:flex;align-items:center;justify-content:center;flex-direction:{direction};gap:{int(h*(0.07 if wide else 0.04))}px;font-family:'Cairo','SF Arabic','Geeza Pro',sans-serif;text-align:center}}
img{{height:{logo_h}px;width:{logo_h}px;border-radius:{int(logo_h*0.17)}px}}
.t{{display:flex;flex-direction:column;align-items:{'flex-start' if wide else 'center'};gap:{int(h*0.02)}px}}
.n{{color:#fff;font-weight:800;font-size:{name_px}px;line-height:1.1}}
.g{{color:#c9a24a;font-weight:700;font-size:{tag_px}px}}
</style></head><body><img src="data:image/jpeg;base64,{logo_b64}"><div class="t"><div class="n">{NAME_AR}</div><div class="g">{TAGLINE_AR}</div></div></body></html>"""


def shot(html: str, dest: Path, w: int, h: int):
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "p.html"
        f.write_text(html, encoding="utf-8")
        tmp = Path(d) / "out.png"
        p = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", f"--window-size={w},{h}", f"--screenshot={tmp}",
                              "--virtual-time-budget=15000", f"file://{f}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        end = time.time() + 60
        while time.time() < end and not (tmp.exists() and tmp.stat().st_size > 5000):
            time.sleep(0.5)
        time.sleep(1)
        p.terminate()
        try: p.wait(5)
        except subprocess.TimeoutExpired: p.kill()
        if not tmp.exists():
            sys.exit(f"Chrome made no screenshot for {dest.name}")
        im = Image.open(tmp).convert("RGB")
        if im.size != (w, h):                                  # headless sometimes adds a toolbar row: keep the top-left canvas
            im = im.crop((0, 0, w, h))
        im.save(dest)
        print("wrote", dest.relative_to(ROOT), im.size)


def main():
    src = Image.open(SRC).convert("RGB")
    marks(src)
    b64 = base64.b64encode((OUT / "social/profile-emblem-800.png").read_bytes()).decode()   # png copy: the crisp lossless 800 px mark
    b64 = base64.b64encode(SRC.read_bytes()).decode()
    jobs = [("og.png", 1200, 630, False), ("social/profile-full-800.png", 800, 800, False), ("social/facebook-cover-1640x624.png", 1640, 624, True),
            ("social/linkedin-banner-1584x396.png", 1584, 396, True), ("social/x-header-1500x500.png", 1500, 500, True), ("social/youtube-banner-2560x1440.png", 2560, 1440, False)]
    for name, w, h, wide in jobs:
        shot(page(w, h, b64, wide), OUT / name, w, h)


if __name__ == "__main__":
    main()
