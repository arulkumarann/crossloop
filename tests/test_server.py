"""The live backend, with puzzle building replaced so no test calls Gemini."""
import threading
import time
from datetime import timedelta

import pytest

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient

from crossloop.llm import QuotaExhausted
from server import app as server
from server.store import Store


def days(count):
    options = [(server.today() - timedelta(days=n)).isoformat() for n in range(1, 15)]
    return [d for d in options if d not in server.LEARNING_DAYS][:count]


def quick(day, emit):
    emit("stage", stage="news")
    emit("news", date=day, articles=[])
    return {"puzzle_id": f"live-{day}", "news_date": day}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "RUNS", tmp_path)
    opened = []

    def start(build=quick):
        c = TestClient(server.make_app(build, Store(path=tmp_path / "t.db")))
        c.__enter__()
        opened.append(c)
        return c
    yield start
    for c in opened:
        c.__exit__(None, None, None)


def finish(c, job):
    for _ in range(200):
        state = c.get(f"/api/jobs/{job['id']}").json()
        if state["status"] in ("done", "failed"):
            return state
        time.sleep(0.02)
    raise AssertionError("job never finished")


def ask(c, day):
    return c.post("/api/puzzles", json={"date": day})


def test_makes_saves_and_reuses_a_puzzle(client):
    c, day = client(), days(1)[0]
    assert finish(c, ask(c, day).json())["puzzle"]["news_date"] == day
    again = ask(c, day).json()
    assert again["status"] == "done" and again["id"] is None
    info = c.get("/api/days").json()
    assert info["left_for_you"] == server.PER_VISITOR - 1
    assert {"date": day, "ready": True} in info["days"]


def test_agent_events_can_be_followed_live_and_are_kept(client):
    gate = threading.Event()

    def slow(day, emit):
        puzzle = quick(day, emit)
        gate.wait(5)
        emit("stage", stage="learn")
        return puzzle
    c, day = client(slow), days(1)[0]
    job = ask(c, day).json()
    for _ in range(200):
        early = c.get(f"/api/jobs/{job['id']}").json()
        if len(early["events"]) == 2:
            break
        time.sleep(0.02)
    assert early["status"] == "running" and [e["kind"] for e in early["events"]] == ["stage", "news"]
    gate.set()
    finish(c, job)
    rest = c.get(f"/api/jobs/{job['id']}?after=2").json()
    assert rest["events"] == [{"kind": "stage", "stage": "learn"}]
    assert ask(c, day).json()["events"] == early["events"] + rest["events"]


def test_a_live_run_shows_a_lesson_but_never_keeps_it(monkeypatch):
    policy, seen = server.loop.Policy(), []
    monkeypatch.setattr(server.loop, "final_policy", lambda: policy)
    monkeypatch.setattr(server.loop, "make_and_play", lambda *a, **k: ({"plays": []}, {}))
    monkeypatch.setattr(server.creator, "learn", lambda *a: seen.append(a))
    before = policy.dump()
    assert server.generate("2026-12-31", lambda kind, **d: None) == {"plays": []}
    assert seen and policy.dump() == before


def test_visitor_limit(client):
    c = client()
    picked = days(server.PER_VISITOR + 1)
    for day in picked[:-1]:
        finish(c, ask(c, day).json())
    refused = ask(c, picked[-1])
    assert refused.status_code == 429 and "tomorrow" in refused.json()["detail"]


def test_site_wide_limit_stops_everyone(client, monkeypatch):
    monkeypatch.setattr(server, "PER_DAY", 1)
    c = client()
    first, second = days(2)
    finish(c, ask(c, first).json())
    monkeypatch.setattr(server, "visitor", lambda request: "someone-else")
    assert ask(c, second).status_code == 429


def test_same_day_requested_twice_is_built_once(client):
    gate, built = threading.Event(), []

    def slow(day, emit):
        built.append(day)
        gate.wait(5)
        return quick(day, emit)
    c, day = client(slow), days(1)[0]
    first, second = ask(c, day).json(), ask(c, day).json()
    gate.set()
    finish(c, first)
    assert first["id"] == second["id"] and built == [day]


@pytest.mark.parametrize("error", [RuntimeError("secret detail"), QuotaExhausted("x"), SystemExit("x")])
def test_failures_are_refunded_and_explained_without_details(client, error):
    def broken(day, emit):
        raise error
    c, day = client(broken), days(1)[0]
    state = finish(c, ask(c, day).json())
    assert state["status"] == "failed" and state["message"] and "secret" not in state["message"]
    assert c.get("/api/days").json()["left_for_you"] == server.PER_VISITOR
    assert finish(c, ask(c, day).json())["status"] == "failed"  # the worker is still alive


@pytest.mark.parametrize("day", ["2020-01-01", "not-a-date", "2026-12-26"])
def test_only_listed_days_are_accepted(client, day):
    assert ask(client(), day).status_code == 422


def test_days_reach_back_exactly_as_far_as_promised(client):
    c, day = client(), lambda n: (server.today() - timedelta(days=n)).isoformat()
    assert finish(c, ask(c, day(server.DAYS_BACK)).json())["status"] == "done"
    assert ask(c, day(server.DAYS_BACK + 1)).status_code == ask(c, day(0)).status_code == 422


def test_unknown_job(client):
    assert client().get("/api/jobs/nope").status_code == 404
