import json
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PAGES = {
    "/robots.txt": "User-agent: *\nDisallow: /private/\n",
    "/dir": """<html><head><title>Dir</title></head><body>
        <div class="card"><h3>عيادة النور</h3><a href="tel:01012345678">call</a> <a href="https://www.facebook.com/nourclinic">fb</a></div>
        <div class="card"><h3>عيادة الشفاء</h3><span>٠١١١٢٣٤٥٦٧٨</span><a href="tel:+20 111 234 5678">call</a></div>
        <a href="/dir?page=2">التالي</a><a href="/private/secret">secret</a></body></html>""",
    "/dir?page=2": """<html><head><title>Dir 2</title>
        <script type="application/ld+json">{"@type":"Dentist","name":"عيادة الأمل","telephone":"01234567890","address":{"streetAddress":"ش النصر","addressLocality":"المنصورة"}}</script>
        </head><body><a href="/dir?page=3">next</a></body></html>""",
    "/private/secret": "<html><body><h1>no</h1><a href='tel:01099999999'>x</a></body></html>",
}


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        body = PAGES.get(self.path)
        if body is None:
            self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8" if self.path != "/robots.txt" else "text/plain"); self.end_headers()
        self.wfile.write(body.encode("utf-8"))

    def log_message(self, *a):
        pass


def test_scrapy_follows_pages_reads_cards_and_json_ld_and_obeys_robots(tmp_path):
    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = tmp_path / "out.jsonl"
    try:
        r = subprocess.run([sys.executable, str(Path(__file__).with_name("scrapy_run.py")), str(out), "5", f"http://127.0.0.1:{srv.server_port}/dir"],
                           capture_output=True, text=True, timeout=120)
    finally:
        srv.shutdown()
    assert r.returncode == 0, r.stderr[-500:]
    rows = [json.loads(l) for l in out.read_text(encoding="utf-8").splitlines()]
    names = {x["name"] for x in rows}
    assert {"عيادة النور", "عيادة الشفاء", "عيادة الأمل"} <= names
    nour = next(x for x in rows if x["name"] == "عيادة النور")
    assert nour["phones"] == ["+201012345678"] and nour["facebook"] == "https://www.facebook.com/nourclinic"
    shifa = next(x for x in rows if x["name"] == "عيادة الشفاء")
    assert shifa["phones"] == ["+201112345678"]   # the number in the text and the tel: link are the same one
    amal = next(x for x in rows if x["name"] == "عيادة الأمل")
    assert amal["phones"] == ["+201234567890"] and amal["city"] == "المنصورة"
    assert not any("+201099999999" in x["phones"] for x in rows)   # robots.txt disallowed /private/
