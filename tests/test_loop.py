"""The whole five-round loop, with Gemini and the Guardian replaced by simple stand-ins."""
import json
import random
import re

import pytest

from check_puzzle import check
from crossloop import creator, loop, player
from crossloop.config import TOPICS
from crossloop.events import quiet
from crossloop.news import Article
from test_grid import WORDS


def fake_day(date):
    return [Article(i, TOPICS[i % 3], f"Report on {w.lower()}" if i % 2 else f"Report {i}", f"All about {w.lower()} today",
                    f"https://example.com/{i}", date) for i, w in enumerate(WORDS)]


def fake_ask(model, prompt, schema, temperature=0, salt=""):
    if schema is creator.WORD_SCHEMA:
        return [{"article": int(i), "answer": w} for i, w in re.findall(r"\[(\d+)\].*\nAll about (\w+) today", prompt)]
    if schema is creator.CLUE_SCHEMA:
        return [{"answer": a, "clue": "A perfectly fine clue"} for a in re.findall(r"ANSWER: (\w+)", prompt)]
    if schema is creator.CRITIC_SCHEMA:
        return [{"answer": a, "ok": True, "problem": ""} for a in re.findall(r"ANSWER: (\w+)", prompt)]
    if schema is creator.LESSON_SCHEMA:
        return {"diagnosis": "Too hard.", "rules": ["Be fair.", "Say ALBUM BUDGET."],
                "direct": "Plain.", "balanced": "Hint.", "tricky": "Oblique."}
    if schema is player.NOTES_SCHEMA:
        return []
    fit = []
    for key, size, pattern in re.findall(r"\n(\d+[AD]) \((\d+) letters\) \[([A-Z_ ]+)\]", prompt):
        options = [w for w in WORDS if player.fits(w, pattern.split())]
        fit.append({"word": key, "guess": random.Random(key + prompt[-80:]).choice(options), "confidence": 50})
    return fit


@pytest.fixture
def stand_ins(monkeypatch):
    monkeypatch.setattr(creator, "ask", fake_ask)
    monkeypatch.setattr(player, "ask", fake_ask)
    monkeypatch.setattr(loop, "load_day", fake_day)
    monkeypatch.setattr(creator.arrange, "__defaults__", (250, False, quiet))  # a smaller grid search keeps the test quick


def test_five_rounds_run_in_one_go_and_are_logged(stand_ins, tmp_path):
    policy = loop.learn(folder=tmp_path)
    log = json.loads((tmp_path / "improvement_log.json").read_text(encoding="utf-8"))
    assert [e["round"] for e in log] == [1, 2, 3, 4, 5]
    assert len({e["news_date"] for e in log}) == 5
    for earlier, later in zip(log, log[1:]):
        assert later["rules_before"] == earlier["rules_after"]
    for n, entry in enumerate(log, 1):
        puzzle = json.loads((tmp_path / f"puzzle_round_{n}.json").read_text(encoding="utf-8"))
        assert check(puzzle) == []
        assert entry["words_solved"] == {p["persona"]: p["words_solved"] for p in puzzle["plays"]}
    assert policy.rounds == 5 and len(policy.seen) == 5 * 8 * 3 and policy.weights
    assert "Round 5" in (tmp_path / "improvement_log.md").read_text(encoding="utf-8")


def test_learning_days_cannot_be_reused_for_proof(monkeypatch):
    monkeypatch.setattr(loop, "final_policy", loop.Policy)
    with pytest.raises(SystemExit):
        loop.compare(["2026-12-26"])
    with pytest.raises(SystemExit):
        loop.final(["2026-12-30", "2026-12-31", "2027-01-01"])
