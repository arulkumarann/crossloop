import json
from pathlib import Path

import pytest

from check_puzzle import check
from crossloop import player
from crossloop.config import PERSONAS
from crossloop.events import Recorder
from crossloop.news import Article

SAMPLE = json.loads((Path(__file__).parent.parent / "sample_puzzle.json").read_text(encoding="utf-8"))
ANSWERS = {w["id"]: w["answer"] for w in SAMPLE["words"]}
NEWS = [Article(i, t, f"Title {i}", f"Secret body {t}", "http://x", "2026-12-30")
        for i, t in enumerate(("sports", "entertainment", "current_affairs"), 1)]


def scripted(monkeypatch, brain):
    """Replace Gemini with `brain(word) -> (guess, confidence)` and record every prompt."""
    prompts = []

    def fake(model, prompt, schema, temperature=0, salt=""):
        prompts.append(prompt)
        if schema is player.NOTES_SCHEMA:
            return [{"article": a.id, "memory": "something"} for a in NEWS]
        return [dict(zip(("word", "guess", "confidence"), (k, *brain(k)))) for k in ANSWERS if f"\n{k} (" in prompt]
    monkeypatch.setattr(player, "ask", fake)
    return prompts


def test_view_hides_the_answers():
    text = json.dumps(player.view(SAMPLE))
    assert not any(a in text for a in ANSWERS.values()) and "example.com" not in text


def test_perfect_player_solves_everything(monkeypatch):
    scripted(monkeypatch, lambda k: (ANSWERS[k], 90))
    plays = player.play_all(SAMPLE, NEWS, "t")
    assert [p["words_solved"] for p in plays] == [8, 8, 8]
    assert check({**SAMPLE, "plays": plays}) == []


def test_players_give_up_at_their_own_limit(monkeypatch):
    scripted(monkeypatch, lambda k: ("", 0))
    plays = player.play_all(SAMPLE, NEWS, "t")
    assert [len(p["attempts"]) for p in plays] == [3, 4, 6]
    assert all(p["gave_up"] for p in plays) and check({**SAMPLE, "plays": plays}) == []


def test_answers_never_reach_a_prompt_before_being_solved(monkeypatch):
    prompts = scripted(monkeypatch, lambda k: ("", 0))
    player.play_all(SAMPLE, NEWS, "t")
    assert not any(a in p for a in ANSWERS.values() for p in prompts)


def test_watching_never_changes_the_play_or_shows_an_unsolved_answer(monkeypatch):
    scripted(monkeypatch, lambda k: (ANSWERS[k], 90) if k in ("1D", "3A") else ("", 0))
    watch = Recorder()
    assert player.play_all(SAMPLE, NEWS, "t", watch) == player.play_all(SAMPLE, NEWS, "t")
    assert {"memory", "ideas", "guess", "finished"} <= {e["kind"] for e in watch.events}
    text = json.dumps(watch.events)
    assert not any(a in text for k, a in ANSWERS.items() if k not in ("1D", "3A"))


def test_each_persona_reads_full_text_only_on_its_topic(monkeypatch):
    prompts = scripted(monkeypatch, lambda k: ("", 0))
    for who, info in PERSONAS.items():
        prompts.clear()
        player.read_news(who, NEWS)
        assert [t for t in PERSONAS.values() if f"Secret body {t['topic']}" in prompts[0]] == [info]


def test_solved_letters_help_with_crossing_words(monkeypatch):
    prompts = scripted(monkeypatch, lambda k: (ANSWERS[k], 90) if k == "1D" else ("", 0))
    player.play("sports_fan", player.view(SAMPLE), "", player.Referee(SAMPLE), "t")
    assert "3A (5 letters) [A _ _ _ _]" in prompts[1]


@pytest.mark.parametrize("guess,ok", [("ALBUM", True), ("ALBUMS", False), ("BLOOM", False), ("AL-UM", False)])
def test_guesses_must_fit_the_grid(guess, ok):
    assert player.fits(guess, ["A", "_", "_", "_", "_"]) is ok
