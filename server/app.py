"""Live puzzle generation for the website, with hard usage limits.

One worker thread builds one puzzle at a time using the trained creator. Visitors cannot change what it learned.
"""
import hashlib
import json
import logging
import os
import queue
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from crossloop import loop
from crossloop.config import LEARNING_DAYS, RUNS
from crossloop.llm import QuotaExhausted

from .store import Store

log = logging.getLogger("crossloop")
PER_VISITOR = int(os.environ.get("PER_VISITOR", 2))
PER_DAY = int(os.environ.get("PER_DAY", 10))
DAYS_BACK = 14
MAX_JOBS_KEPT = 200


def today() -> date:
    return datetime.now(timezone.utc).date()


def generate(day: str, progress) -> dict:
    puzzle, _ = loop.make_and_play(day, loop.final_policy(), f"live-{day}", "live", progress=progress)
    return puzzle


class Maker:
    """Queue, limits and saved puzzles. `build` is swappable so tests never call Gemini."""

    def __init__(self, store: Store, build=generate):
        self.store, self.build = store, build
        self.jobs, self.lock, self.line = {}, threading.Lock(), queue.Queue()
        for path in sorted((RUNS / "final").glob("final-*.json")):
            puzzle = json.loads(path.read_text(encoding="utf-8"))
            self.store.save(puzzle["news_date"], puzzle)
        threading.Thread(target=self._work, daemon=True).start()

    def days(self) -> list:
        ready = self.store.dates()
        options = [(today() - timedelta(days=n)).isoformat() for n in range(1, DAYS_BACK + 1)]
        return [{"date": d, "ready": d in ready} for d in options if d not in LEARNING_DAYS]

    def left(self, who: str) -> dict:
        day = today().isoformat()
        for_all = max(0, PER_DAY - self.store.used(day, "all"))
        return {"left_today": for_all, "left_for_you": min(for_all, max(0, PER_VISITOR - self.store.used(day, who)))}

    def request(self, day: str, who: str) -> dict:
        with self.lock:
            if day not in {d["date"] for d in self.days()}:
                raise HTTPException(422, "That day is not available. Please pick one from the list.")
            saved = self.store.load(day)
            if saved:
                return {"id": None, "status": "done", "puzzle": saved}
            running = next((j for j in self.jobs.values() if j["day"] == day and j["status"] in ("queued", "running")), None)
            if running:
                return self._public(running)
            left = self.left(who)
            if not left["left_today"]:
                raise HTTPException(429, "Today's puzzles are all used up. Please come back tomorrow.")
            if not left["left_for_you"]:
                raise HTTPException(429, f"You have made {PER_VISITOR} puzzles today. Please come back tomorrow.")
            spent = today().isoformat()
            self.store.add(spent, "all", 1)
            self.store.add(spent, who, 1)
            job = {"id": uuid.uuid4().hex, "day": day, "who": who, "spent": spent, "status": "queued", "stage": "",
                   "message": "", "puzzle": None, "made": time.time()}
            finished = [k for k, j in self.jobs.items() if j["status"] in ("done", "failed")]
            for key in finished[:max(0, len(self.jobs) - MAX_JOBS_KEPT)]:
                del self.jobs[key]
            self.jobs[job["id"]] = job
            self.line.put(job["id"])
            return self._public(job)

    def status(self, job_id: str) -> dict:
        with self.lock:
            if job_id not in self.jobs:
                raise HTTPException(404, "That puzzle was interrupted. Please try again.")
            return self._public(self.jobs[job_id])

    def _public(self, job: dict) -> dict:
        ahead = sum(j["status"] in ("queued", "running") and j["made"] < job["made"] for j in self.jobs.values())
        return {k: job[k] for k in ("id", "status", "stage", "message", "puzzle")} | {"ahead": ahead}

    def _work(self):
        while True:
            job = self.jobs[self.line.get()]
            job["status"] = "running"
            try:
                puzzle = self.build(job["day"], lambda stage: job.update(stage=stage))
                self.store.save(job["day"], puzzle)
                job.update(status="done", puzzle=puzzle)
            except BaseException as error:  # the worker must survive anything, including SystemExit
                log.exception("Puzzle for %s failed", job["day"])
                try:
                    self.store.add(job["spent"], job["who"], -1)  # the visitor gets this one back
                except Exception:
                    log.exception("Could not refund a failed puzzle")
                job.update(status="failed", message=(
                    "Today's AI quota is used up. Please come back tomorrow." if isinstance(error, QuotaExhausted)
                    else "This puzzle could not be made. It does not count towards your limit, so please try another day."))


def visitor(request: Request) -> str:
    """A daily-changing hash, so no visitor address is ever stored."""
    address = request.client.host if request.client else "unknown"
    if os.environ.get("RENDER"):  # only behind Render's proxy can this header be trusted
        address = request.headers.get("cf-connecting-ip") or request.headers.get("true-client-ip") or address
    return hashlib.sha256(f"{today()}|{os.environ.get('VISITOR_SALT', 'local')}|{address}".encode()).hexdigest()[:24]


class Wanted(BaseModel):
    date: date


def make_app(build=generate, store: Store = None) -> FastAPI:
    @asynccontextmanager
    async def life(app):
        app.state.maker = Maker(store or Store(os.environ.get("DATABASE_URL", "")), build)
        yield

    app = FastAPI(title="crossloop", lifespan=life, docs_url=None, redoc_url=None, openapi_url=None)
    origins = os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:4173")
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip().rstrip("/") for o in origins.split(",") if o.strip()],
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.get("/api/days")
    def days(request: Request):
        maker = app.state.maker
        return {"days": maker.days(), **maker.left(visitor(request))}

    @app.post("/api/puzzles")
    def make(wanted: Wanted, request: Request):
        return app.state.maker.request(wanted.date.isoformat(), visitor(request))

    @app.get("/api/jobs/{job_id}")
    def job(job_id: str):
        return app.state.maker.status(job_id)

    return app


app = make_app()
