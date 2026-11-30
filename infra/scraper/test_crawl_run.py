import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

pytest.importorskip("crawlee")

PAGE = """<html><head><title>مكتب الحق للمحاماة | الشرقية</title></head><body>
<h1>مكتب الحق</h1><p>للتواصل: 01012345678 أو ٠١١١٢٣٤٥٦٧٨</p>
<script>document.body.insertAdjacentHTML('beforeend','<a href="https://www.facebook.com/alhaqlaw">fb</a><p>واتساب 0122 233 4455</p>')</script>
</body></html>"""


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
        self.wfile.write(PAGE.encode("utf-8"))

    def log_message(self, *a):
        pass


def test_crawlee_reads_what_javascript_adds(tmp_path, monkeypatch):
    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = tmp_path / "out.jsonl"
    env = dict(os.environ, CRAWL_PAUSE_MIN="0", CRAWL_PAUSE_MAX="0")
    try:
        r = subprocess.run([sys.executable, str(Path(__file__).with_name("crawl_run.py")), str(out), "1", f"http://127.0.0.1:{srv.server_port}/"],
                           capture_output=True, text=True, timeout=180, env=env)
    finally:
        srv.shutdown()
    assert r.returncode == 0, r.stderr[-800:]
    rows = [json.loads(l) for l in out.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    assert rows[0]["name"] == "مكتب الحق للمحاماة"
    assert rows[0]["phones"] == ["+201012345678", "+201112345678", "+201222334455"]   # the last one only exists after the page's JavaScript ran
    assert rows[0]["facebook"] == "https://www.facebook.com/alhaqlaw"
