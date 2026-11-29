#!/usr/bin/env python3
"""
Renders the shared lawyer post library (lawyer_posts.json) into images and a reel, written to web/public/library/lawyer/:
  post-01.png ... (1080x1350, Instagram portrait) and reel-01.mp4 (1080x1920, ~15 s, silent slideshow).
Headless Chrome draws the Arabic (correct shaping, Google fonts); ffmpeg builds the reel.
Usage:  python3 infra/scripts/library/make_lawyer_library.py [--reels-only]
The images carry no office name: every office's caption adds its own name, phone and website.
"""
import html
import json
import pathlib
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from scenes import SCENES  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[3]
DATA = json.loads((pathlib.Path(__file__).parent / "lawyer_posts.json").read_text(encoding="utf-8"))
OUT = ROOT / "web" / "public" / "library" / "lawyer"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

FONTS = '<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&family=Amiri:wght@700&display=swap" rel="stylesheet">'
BASE_CSS = """
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:%(w)dpx;height:%(h)dpx;overflow:hidden}
body{font-family:'Cairo',sans-serif;direction:rtl;background:#14213d;color:#f5efe0;position:relative}
.lines{position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(217,185,127,.05) 0 2px,transparent 2px 28px)}
.frame{position:absolute;inset:44px;border:2px solid rgba(217,185,127,.55);border-radius:28px}
.scale{position:absolute;left:70px;bottom:60px;width:300px;height:300px;opacity:.08}
.wrap{position:absolute;inset:110px 100px;display:flex;flex-direction:column}
.eyebrow{color:#d9b97f;font-weight:700;font-size:34px;letter-spacing:.5px}
h1{font-family:'Amiri',serif;font-weight:700;line-height:1.35;color:#fff}
.rule{width:140px;height:6px;background:#d9b97f;border-radius:3px}
ul{list-style:none}
li{display:flex;gap:22px;align-items:flex-start;font-weight:700;color:#f5efe0}
li b{flex:none;display:grid;place-items:center;border-radius:50%%;background:#d9b97f;color:#14213d;font-weight:800}
.foot{margin-top:auto;font-size:26px;color:rgba(245,239,224,.62);font-weight:500}
"""
SCALE_SVG = '<svg class="scale" viewBox="0 0 200 200" fill="none" stroke="#d9b97f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M100 22v150M62 172h76M38 52h124M38 52 18 108a22 14 0 0 0 40 0L38 52Zm124 0-20 56a22 14 0 0 0 40 0l-20-56M100 40l-62 12m62-12 62 12"/></svg>'
AR_DIGITS = "٠١٢٣٤٥٦٧٨٩"


def ar(n: int) -> str:
    return "".join(AR_DIGITS[int(d)] for d in str(n))


def shot(markup: str, w: int, h: int, out: pathlib.Path, scale: int = 1) -> None:
    """Tall pages hang headless Chrome at full size, so they are drawn at 1/scale size with scale x pixel density (same output pixels)."""
    with tempfile.TemporaryDirectory() as d:
        page = pathlib.Path(d) / "p.html"
        page.write_text(markup, encoding="utf-8")
        profile = pathlib.Path(d) / "profile"   # its own profile: never the Chrome window that may be open
        if out.exists():
            out.unlink()
        # Chrome writes the screenshot and then may keep running (background services): wait for the file, then close it ourselves
        proc = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--disable-background-networking",
                                 f"--user-data-dir={profile}", f"--window-size={w // scale},{h // scale}", f"--force-device-scale-factor={scale}",
                                 "--virtual-time-budget=6000", f"--screenshot={out}", page.as_uri()], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            last = -1
            for _ in range(240):
                time.sleep(0.5)
                if out.exists() and out.stat().st_size > 0:
                    size = out.stat().st_size
                    if size == last:
                        return
                    last = size
                elif proc.poll() is not None and not out.exists():
                    break
            raise SystemExit(f"could not render {out}")
        finally:
            proc.kill()


def post_html(p: dict) -> str:
    """Portrait post: the topic illustration on top, the title and three tips below, a discreet awareness note. No office name (each caption adds it)."""
    art = SCENES[p.get("scene", "contract")]()
    items = "".join(f"<li style='font-size:38px;line-height:1.45;margin-top:22px'><b style='width:54px;height:54px;font-size:28px'>{ar(i + 1)}</b><span>{html.escape(t)}</span></li>"
                    for i, t in enumerate(p["points"]))
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">{FONTS}<style>{BASE_CSS % {'w': 1080, 'h': 1350}}
.art{{position:absolute;top:96px;left:90px;right:90px;height:600px;border-radius:36px;background:radial-gradient(120% 90% at 50% 20%,#24396a 0%,#14213d 70%);
     border:1px solid rgba(217,185,127,.35);overflow:hidden;display:flex;align-items:center;justify-content:center}}
.art svg{{width:96%;height:auto}}
.tag{{position:absolute;top:126px;right:126px;background:#d9b97f;color:#14213d;font-weight:800;font-size:26px;padding:8px 22px;border-radius:999px;z-index:2}}
.copy{{position:absolute;top:730px;left:100px;right:100px;bottom:90px;display:flex;flex-direction:column}}</style></head>
<body><div class="lines"></div><div class="frame"></div>
<div class="art">{art}</div><span class="tag">⚖️ معلومة قانونية</span>
<div class="copy"><h1 style="font-size:74px">{html.escape(p['title'])}</h1><div class="rule" style="margin-top:22px"></div>
<ul style="margin-top:6px">{items}</ul>
<p class="foot">معلومة عامة للتوعية — لا تُغني عن استشارة محامٍ في حالتك</p></div></body></html>"""


def slide_html(text: str, first: bool, last: bool, scale: int = 1) -> str:
    size = 104 if first else 92
    eyebrow = "⚖️ معلومة قانونية" if first else ("✅ نصيحة" if not last else "📞 احجز استشارة")
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">{FONTS}<style>{BASE_CSS % {'w': 1080, 'h': 1920}}
html{{zoom:{1 / scale}}}
.wrap{{justify-content:center;text-align:center;align-items:center}}</style></head>
<body><div class="lines"></div><div class="frame"></div>{SCALE_SVG}
<div class="wrap">{('<div style="width:860px;margin-bottom:40px">' + SCENES['contract']() + '</div>') if first else ''}<p class="eyebrow">{eyebrow}</p><h1 style="font-size:{size}px;margin-top:50px">{html.escape(text)}</h1><div class="rule" style="margin-top:56px"></div>
<p class="foot" style="position:absolute;bottom:0">معلومة عامة للتوعية — لا تُغني عن استشارة محامٍ</p></div></body></html>"""


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    reels_only = "--reels-only" in sys.argv
    for p in ([] if reels_only else DATA["posts"]):
        out = OUT / f"post-{p['seq']:02d}.png"
        shot(post_html(p), 1080, 1350, out)
        print("wrote", out.relative_to(ROOT))
    for r in DATA["reels"]:
        with tempfile.TemporaryDirectory() as d:
            frames = []
            for i, text in enumerate(r["slides"]):
                f = pathlib.Path(d) / f"s{i:02d}.png"
                shot(slide_html(text, i == 0, i == len(r["slides"]) - 1, scale=2), 1080, 1920, f, scale=2)
                frames.append(f)
            listing = pathlib.Path(d) / "list.txt"
            per = 3.0
            listing.write_text("".join(f"file '{f}'\nduration {per}\n" for f in frames) + f"file '{frames[-1]}'\n", encoding="utf-8")
            out = OUT / f"reel-{r['seq']:02d}.mp4"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listing),
                            "-f", "lavfi", "-t", str(per * len(frames)), "-i", "anullsrc=r=44100:cl=stereo",
                            "-vf", "scale=1080:1920,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "23",
                            "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart", str(out)], check=True)
            print("wrote", out.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
