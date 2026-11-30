import json
import os
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["SCRAPER_SECRET"] = "test-secret"
import app as scraper  # noqa: E402

H = {"X-Scraper-Secret": "test-secret"}


@pytest.fixture(autouse=True)
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(scraper, "DATA", tmp_path)
    monkeypatch.setattr(scraper, "SECRET", "test-secret")
    monkeypatch.setattr(scraper, "free_mb", lambda: 2000)
    scraper.JOBS.clear()
    while not scraper.QUEUE.empty():
        scraper.QUEUE.get()
    (tmp_path / "jobs").mkdir()
    yield


def client():
    return TestClient(scraper.app)


def wait_done(c, job_id, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        v = c.get(f"/jobs/{job_id}", headers=H).json()
        if v["status"] not in ("QUEUED", "RUNNING"):
            return v
        time.sleep(0.2)
    raise AssertionError("job did not finish")


def fake_tool(monkeypatch, lines, sleep=0.0, exit_code=0):
    """Replace the real tool command with a tiny python program that writes the given JSON lines to the job's output file."""
    def command(job):
        code = "import sys,time,json\nout=sys.argv[1]\nfor l in json.loads(sys.argv[2]):\n    open(out,'a').write(json.dumps(l)+'\\n')\ntime.sleep(float(sys.argv[3]))\nsys.exit(int(sys.argv[4]))"
        return [sys.executable, "-c", code, str(job.out), json.dumps(lines), str(sleep), str(exit_code)]
    monkeypatch.setattr(scraper, "command", command)


def test_secret_is_required_and_health_is_open():
    c = client()
    assert c.get("/health").status_code == 200
    assert c.post("/jobs", json={"tool": "gmaps", "query": "محامي في الزقازيق"}).status_code == 401
    assert c.post("/jobs", json={"tool": "gmaps", "query": "محامي في الزقازيق"}, headers={"X-Scraper-Secret": "wrong"}).status_code == 401


def test_validation():
    c = client()
    assert c.post("/jobs", json={"tool": "nope"}, headers=H).status_code == 400
    assert c.post("/jobs", json={"tool": "gmaps", "query": "x"}, headers=H).status_code == 400
    assert c.post("/jobs", json={"tool": "scrapy", "urls": ["file:///etc/passwd"]}, headers=H).status_code == 400
    assert c.post("/jobs", json={"tool": "crawlee", "urls": []}, headers=H).status_code == 400


def test_browser_job_is_refused_when_memory_is_low_but_scrapy_is_allowed(monkeypatch):
    monkeypatch.setattr(scraper, "free_mb", lambda: 300)
    c = client()
    r = c.post("/jobs", json={"tool": "gmaps", "query": "محامي في الزقازيق"}, headers=H)
    assert r.status_code == 503 and "SERVER_BUSY" in r.text
    assert c.post("/jobs", json={"tool": "crawlee", "urls": ["https://example.com/a"]}, headers=H).status_code == 503
    fake_tool(monkeypatch, [])
    assert c.post("/jobs", json={"tool": "scrapy", "urls": ["https://example.com/a"]}, headers=H).status_code == 200
    monkeypatch.setattr(scraper, "free_mb", lambda: 100)
    assert c.post("/jobs", json={"tool": "scrapy", "urls": ["https://example.com/a"]}, headers=H).status_code == 503


def test_gmaps_job_runs_and_rows_come_back_converted(monkeypatch):
    fake_tool(monkeypatch, [{"title": "مكتب أ", "category": "Lawyer", "phone": "01012345678", "place_id": "p1", "complete_address": {"city": "الزقازيق"}},
                            {"title": "مكتب ب", "phone": "0552345678", "place_id": "p2"}, {"title": ""}])
    c = client()
    j = c.post("/jobs", json={"tool": "gmaps", "query": "محامي في الزقازيق", "max": 50}, headers=H).json()
    done = wait_done(c, j["id"])
    assert done["status"] == "DONE" and done["found"] == 2
    rows = c.get(f"/jobs/{j['id']}/rows", headers=H).json()
    assert rows["total"] == 2 and rows["rows"][0]["phones"] == ["+201012345678"] and rows["rows"][1]["phones"] == []
    assert c.get(f"/jobs/{j['id']}/rows?offset=1&limit=1", headers=H).json()["rows"][0]["name"] == "مكتب ب"


def test_result_cap_and_failure_message(monkeypatch):
    fake_tool(monkeypatch, [{"title": f"B{i}", "place_id": str(i), "phone": f"0101234{i:04d}"} for i in range(30)])
    c = client()
    j = c.post("/jobs", json={"tool": "gmaps", "query": "عيادات في القاهرة", "max": 5}, headers=H).json()
    wait_done(c, j["id"])
    assert c.get(f"/jobs/{j['id']}/rows", headers=H).json()["total"] == 5   # never more than asked for
    fake_tool(monkeypatch, [], exit_code=3)
    j2 = c.post("/jobs", json={"tool": "gmaps", "query": "عيادات في القاهرة"}, headers=H).json()
    v = wait_done(c, j2["id"])
    assert v["status"] == "FAILED" and "code 3" in v["message"]


def test_cancel_kills_the_running_tool(monkeypatch):
    fake_tool(monkeypatch, [{"title": "A", "place_id": "1"}], sleep=30)
    c = client()
    j = c.post("/jobs", json={"tool": "gmaps", "query": "محامي في المنصورة"}, headers=H).json()
    time.sleep(1.5)
    c.post(f"/jobs/{j['id']}/cancel", headers=H)
    v = wait_done(c, j["id"], seconds=15)
    assert v["status"] == "CANCELLED"


def test_only_a_few_jobs_at_once(monkeypatch):
    fake_tool(monkeypatch, [], sleep=30)
    c = client()
    ids = [c.post("/jobs", json={"tool": "gmaps", "query": f"محامي في المنصورة {i}"}, headers=H) for i in range(4)]
    assert [r.status_code for r in ids] == [200, 200, 200, 429]
    for r in ids[:3]:
        c.post(f"/jobs/{r.json()['id']}/cancel", headers=H)
