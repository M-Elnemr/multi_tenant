"""
scraper: a small HTTP sidecar that runs the free scraping tools on the server for the admin's "Scrape jobs" screen, one job at a time.

Tools:  gmaps   gosom/google-maps-scraper (Google Maps listings with phones)
        scrapy  Scrapy over public directory pages you give it (static HTML, robots.txt obeyed)
        crawlee Crawlee + Playwright/Chromium for JavaScript pages and public Facebook page "About" tabs (no login)

Safety for a small server: ONE job at a time, a hard timeout per job, a result cap, and browser jobs are refused while free memory is low, so the
database and the backend are never starved. The container itself has a memory limit and is the first thing the kernel kills.

Security: every endpoint except /health needs the shared secret header X-Scraper-Secret. No port is published; only the backend reaches it.
The backend pulls finished rows from /jobs/{id}/rows and imports them itself; this service never talks to the platform.

NOT VERIFIED LIVE: the extractors are tested with fixtures. Real Google Maps / Facebook output changes over time and those sites forbid scraping in their terms.
"""
import hmac
import json
import logging
import os
import queue
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

import extract

log = logging.getLogger("scraper")
logging.basicConfig(level=os.environ.get("SCRAPER_LOG", "INFO"))

DATA = Path(os.environ.get("SCRAPER_DATA", "/data"))
SECRET = os.environ.get("SCRAPER_SECRET", "")
GMAPS_BIN = os.environ.get("GMAPS_BIN", "/usr/local/bin/google-maps-scraper")
MIN_FREE_MB_BROWSER = int(os.environ.get("SCRAPER_MIN_FREE_MB", "450"))
MIN_FREE_MB_LIGHT = int(os.environ.get("SCRAPER_MIN_FREE_MB_LIGHT", "150"))
MAX_RESULTS = 500
TIMEOUTS = {"gmaps": 15 * 60, "scrapy": 10 * 60, "crawlee": 20 * 60}
TOOLS = ("gmaps", "scrapy", "crawlee")
URL_RE = re.compile(r"^https?://[^\s]+$")

app = FastAPI(title="scraper")


def free_mb() -> int:
    """Memory the host can still give out (MemAvailable). Tests replace this."""
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) // 1024
    except OSError:
        pass
    return 10_000   # unknown (e.g. macOS in development): do not block


class Job:
    def __init__(self, tool: str, params: dict):
        self.id = uuid.uuid4().hex[:16]
        self.tool = tool
        self.params = params
        self.status = "QUEUED"
        self.message = ""
        self.found = 0
        self.created = time.time()
        self.started: Optional[float] = None
        self.finished: Optional[float] = None
        self.cancel = threading.Event()
        self.proc: Optional[subprocess.Popen] = None

    @property
    def out(self) -> Path:
        return DATA / "jobs" / f"{self.id}.jsonl"

    def view(self) -> dict:
        return {"id": self.id, "tool": self.tool, "status": self.status, "message": self.message, "found": self.found,
                "startedAt": self.started, "finishedAt": self.finished}


JOBS: dict = {}
QUEUE: "queue.Queue[Job]" = queue.Queue()
LOCK = threading.Lock()
_worker: Optional[threading.Thread] = None


def auth(x_scraper_secret: Optional[str] = Header(default=None)):
    if not SECRET or not x_scraper_secret or not hmac.compare_digest(x_scraper_secret, SECRET):
        raise HTTPException(status_code=401, detail="UNAUTHORIZED")


class JobRequest(BaseModel):
    tool: str
    query: Optional[str] = None      # gmaps: «محامي في الزقازيق»
    urls: Optional[list] = None      # scrapy / crawlee: pages to read
    max: int = 100                   # results (gmaps) or pages (scrapy, crawlee)
    lang: str = "ar"
    email: bool = False              # gmaps: also read emails from each business's own website (slower)


@app.get("/health")
def health():
    running = [j.id for j in JOBS.values() if j.status == "RUNNING"]
    return {"ok": True, "freeMb": free_mb(), "running": running, "queued": QUEUE.qsize(), "minFreeMbBrowser": MIN_FREE_MB_BROWSER}


@app.post("/jobs", dependencies=[Depends(auth)])
def create_job(req: JobRequest):
    tool = req.tool.lower()
    if tool not in TOOLS:
        raise HTTPException(400, "BAD_TOOL")
    params = {"max": max(1, min(req.max, MAX_RESULTS)), "lang": req.lang if re.fullmatch(r"[a-z]{2}", req.lang or "") else "ar", "email": bool(req.email)}
    if tool == "gmaps":
        q = (req.query or "").strip()
        if len(q) < 3 or len(q) > 200 or "\n" in q:
            raise HTTPException(400, "BAD_QUERY")
        params["query"] = q
    else:
        urls = [u.strip() for u in (req.urls or []) if isinstance(u, str)]
        if not urls or len(urls) > 10 or not all(URL_RE.match(u) and len(u) < 500 for u in urls):
            raise HTTPException(400, "BAD_URLS")
        params["urls"] = urls
        params["max"] = min(params["max"], 100)
    need = MIN_FREE_MB_LIGHT if tool == "scrapy" else MIN_FREE_MB_BROWSER
    if free_mb() < need:
        raise HTTPException(503, f"SERVER_BUSY: only {free_mb()} MB free, {need} MB needed")
    with LOCK:
        if sum(1 for j in JOBS.values() if j.status in ("QUEUED", "RUNNING")) >= 3:
            raise HTTPException(429, "TOO_MANY_JOBS")
        job = Job(tool, params)
        JOBS[job.id] = job
        QUEUE.put(job)
    ensure_worker()
    return job.view()


@app.get("/jobs/{job_id}", dependencies=[Depends(auth)])
def get_job(job_id: str):
    return _job(job_id).view()


@app.get("/jobs/{job_id}/rows", dependencies=[Depends(auth)])
def get_rows(job_id: str, offset: int = 0, limit: int = 200):
    job = _job(job_id)
    rows = read_rows(job)
    return {"total": len(rows), "rows": rows[max(0, offset): max(0, offset) + max(1, min(limit, 500))]}


@app.post("/jobs/{job_id}/cancel", dependencies=[Depends(auth)])
def cancel(job_id: str):
    job = _job(job_id)
    job.cancel.set()
    if job.status == "QUEUED":
        job.status, job.message, job.finished = "CANCELLED", "cancelled before it started", time.time()
    kill(job)
    return job.view()


def _job(job_id: str) -> Job:
    job = JOBS.get(job_id)
    if job is None:
        raise HTTPException(404, "NOT_FOUND")
    return job


def read_rows(job: Job) -> list:
    """Rows in the shape the backend imports. Google Maps output is converted here; the other tools already write that shape."""
    rows = []
    if job.out.exists():
        for line in job.out.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            row = extract.from_gmaps(rec) if job.tool == "gmaps" else rec
            if row and row.get("name"):
                rows.append(row)
    rows = extract.merge_rows(rows) if job.tool != "gmaps" else rows
    return rows[: job.params["max"]] if job.tool == "gmaps" else rows


# ---- running ----------------------------------------------------------------------------------------------------------------------------------

def ensure_worker():
    global _worker
    with LOCK:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=work, name="scraper-worker", daemon=True)
            _worker.start()


def work():
    while True:
        try:
            job = QUEUE.get(timeout=30)
        except queue.Empty:
            return   # idle: the thread ends, the next job starts a new one
        if job.cancel.is_set():
            continue
        run_job(job)


def kill(job: Job):
    p = job.proc
    if p and p.poll() is None:
        try:
            os.killpg(os.getpgid(p.pid), signal.SIGTERM)
            time.sleep(2)
            if p.poll() is None:
                os.killpg(os.getpgid(p.pid), signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            pass


def command(job: Job) -> list:
    out = str(job.out)
    if job.tool == "gmaps":
        qfile = DATA / "jobs" / f"{job.id}.txt"
        qfile.write_text(job.params["query"] + "\n", encoding="utf-8")
        depth = max(1, min(25, job.params["max"] // 10 + 1))
        cmd = [GMAPS_BIN, "-input", str(qfile), "-results", out, "-json", "-depth", str(depth), "-c", "1", "-lang", job.params["lang"], "-exit-on-inactivity", "2m"]
        return cmd + (["-email"] if job.params["email"] else [])
    script = "scrapy_run.py" if job.tool == "scrapy" else "crawl_run.py"
    return [sys.executable, str(Path(__file__).with_name(script)), out, str(job.params["max"])] + job.params["urls"]


def run_job(job: Job):
    (DATA / "jobs").mkdir(parents=True, exist_ok=True)
    job.status, job.started = "RUNNING", time.time()
    env = dict(os.environ, HOME=str(DATA), PLAYWRIGHT_BROWSERS_PATH=os.environ.get("PLAYWRIGHT_BROWSERS_PATH", str(DATA / "browsers")),
               PLAYWRIGHT_DRIVER_PATH=os.environ.get("PLAYWRIGHT_DRIVER_PATH", str(DATA / "pwgo")))
    if job.tool == "crawlee":
        env["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("CRAWLEE_BROWSERS_PATH", "/opt/pw")
    deadline = time.time() + TIMEOUTS[job.tool]
    try:
        job.proc = subprocess.Popen(command(job), env=env, cwd=str(DATA), stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, start_new_session=True)
        while job.proc.poll() is None:
            time.sleep(2)
            job.found = len(read_rows(job))
            if job.cancel.is_set():
                kill(job)
                job.status, job.message = "CANCELLED", "stopped by the admin"
                break
            if job.found >= job.params["max"] and job.tool == "gmaps":
                kill(job)   # enough results: stop the browser
                break
            if free_mb() < 120:
                kill(job)
                job.status, job.message = "FAILED", "stopped: the server ran low on memory"
                break
            if time.time() > deadline:
                kill(job)
                job.status, job.message = "FAILED", "stopped: it took too long"
                break
        job.found = len(read_rows(job))
        if job.status == "RUNNING":
            err = (job.proc.stderr.read().decode("utf-8", "replace")[-300:] if job.proc.stderr else "").strip()
            ok = job.proc.returncode in (0, None, -signal.SIGTERM) or job.found > 0
            job.status = "DONE" if ok else "FAILED"
            job.message = f"{job.found} businesses found" if ok else (err or f"the tool exited with code {job.proc.returncode}")
    except FileNotFoundError:
        job.status, job.message = "FAILED", f"{job.tool} is not installed in this container"
    except Exception as e:   # noqa: BLE001 - never let one job kill the worker
        log.exception("job %s failed", job.id)
        job.status, job.message = "FAILED", str(e)[:300]
    finally:
        job.finished = time.time()
        job.proc = None


def cleanup_old(days: int = 3):
    d = DATA / "jobs"
    if d.exists():
        for f in d.iterdir():
            if time.time() - f.stat().st_mtime > days * 86400:
                try:
                    f.unlink()
                except OSError:
                    pass


@app.on_event("startup")
def startup():
    (DATA / "jobs").mkdir(parents=True, exist_ok=True)
    cleanup_old()
    shutil.rmtree(DATA / "tmp", ignore_errors=True)
