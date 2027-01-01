"""Runs rounds end to end: create, play, learn, log."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor

from check_puzzle import check

from . import creator, llm, player
from .config import LEARNING_DAYS, PERSONAS, ROOT, RUNS, TARGET
from .events import Recorder, quiet
from .news import load_day
from .policy import Policy, level_effect, shifts

NAMES = {"sports_fan": "Sports fan", "entertainment_fan": "Entertainment fan",
         "current_affairs_fan": "Current affairs fan"}


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = data if isinstance(data, str) else json.dumps(data, indent=2, ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8", newline="\n")


def scores(plays: list) -> dict:
    return {p["persona"]: p["words_solved"] for p in plays}


def on_target(result: dict) -> int:
    return sum(TARGET[0] <= n <= TARGET[1] for n in result.values())


def make_and_play(date: str, policy: Policy, puzzle_id: str, salt: str, learning: bool = False,
                  emit=quiet):
    emit("stage", stage="news")
    articles = load_day(date)
    emit("news", date=date, articles=[{"id": a.id, "topic": a.topic, "title": a.title} for a in articles])
    puzzle, plan = creator.create(articles, policy, puzzle_id, date, salt, learning, emit)
    puzzle["plays"] = player.play_all(puzzle, articles, salt, emit)
    problems = check(puzzle)
    if problems:
        raise RuntimeError(f"{puzzle_id} fails check_puzzle.py: {problems}")
    return puzzle, plan


def mix(words: list) -> dict:
    return {"headline_words": sum(w["depth"] == "headline" for w in words),
            "ordinary_article_words": sum(w["depth"] == "body" and not w["name"] for w in words),
            "article_names": sum(w["depth"] == "body" and w["name"] for w in words),
            "clue_levels": [w["level"] for w in words]}


def changes(before: Policy, after: Policy, top: int = 5) -> list:
    """The biggest shifts in what the creator believes, in plain words."""
    lines = [f"{NAMES[s['persona']]}, {s['topic'].replace('_', ' ')}, {s['kind']}: "
             f"{s['before']:.0%} -> {s['after']:.0%} chance of solving"
             for s in shifts(before.weights, after.weights, top)]
    a, b = level_effect(before.weights), level_effect(after.weights)
    lines.append(f"Tricky clues instead of direct ones change the chance from {b[0]:.0%} to {b[2]:.0%} "
                 f"(before: {a[0]:.0%} to {a[2]:.0%})")
    return lines


def write_log(folder, entries: list):
    save(folder / "improvement_log.json", entries)
    out = ["# Improvement log", "", "Written by the code after each round. Target: every persona solves 5 or 6 of 8 words.",
           "", "| Round | News day | Sports | Entertainment | Current affairs | On target |", "|---|---|---|---|---|---|"]
    for e in entries:
        s = e["words_solved"]
        out.append(f"| {e['round']} | {e['news_date']} | {s['sports_fan']} | {s['entertainment_fan']} | "
                   f"{s['current_affairs_fan']} | {e['personas_on_target']}/3 |")
    for e in entries:
        m = e["puzzle_mix"]
        out += ["", f"## Round {e['round']}: {e['news_date']}", "",
                f"**Puzzle:** {m['headline_words']} headline words, "
                f"{m['ordinary_article_words']} ordinary article words, {m['article_names']} article names, "
                f"clue levels {m['clue_levels']}", "",
                "**Solved:** " + ", ".join(f"{NAMES[p]} {n}/8 (creator expected {e['creator_expected'][p]})"
                                           for p, n in e["words_solved"].items()), "",
                f"**What went wrong or right, in the creator's words:** {e['diagnosis']}", "",
                "**What the creator changed about word choice and difficulty:**", ""]
        out += [f"- {c}" for c in e["belief_changes"]]
        out += ["", "**Clue rules for the next puzzle:**", ""] + [f"- {r}" for r in e["rules_after"]]
        changed = [f"- {v}" for k, v in e["guides_after"].items() if v != e["guides_before"][k]]
        out += ["", "**Difficulty guides it rewrote:**", ""] + (changed or ["- None"])
    save(folder / "improvement_log.md", "\n".join(out))


def learn(days=None, folder=RUNS / "learning", salt="learn"):
    """All rounds in one go. Each round starts from the policy the previous round produced."""
    policy, entries = Policy(), []
    save(folder / "policy_round_0.json", policy.dump())
    for n, date in enumerate(days or LEARNING_DAYS, 1):
        puzzle, plan = make_and_play(date, policy, f"round-{n}", salt, learning=True)
        result = scores(puzzle["plays"])
        after, diagnosis = creator.learn(policy, puzzle, plan, puzzle["plays"], salt)
        entries.append({
            "round": n, "news_date": date, "words_solved": result, "personas_on_target": on_target(result),
            "puzzle_mix": mix(plan["words"]), "creator_expected": plan["forecast"], "diagnosis": diagnosis,
            "belief_changes": changes(policy, after), "rules_before": policy.rules, "rules_after": after.rules,
            "guides_before": policy.guides, "guides_after": after.guides})
        save(folder / f"puzzle_round_{n}.json", puzzle)
        save(folder / f"policy_round_{n}.json", after.dump())
        write_log(folder, entries)
        print(f"Round {n} {date}: {result}  expected {plan['forecast']}", flush=True)
        policy = after
    return policy


def final_policy() -> Policy:
    path = RUNS / "learning" / f"policy_round_{len(LEARNING_DAYS)}.json"
    if not path.exists():
        raise SystemExit("Run `python -m crossloop learn` first.")
    return Policy.parse(path.read_text(encoding="utf-8"))


def compare(days: list, plays: int = 3, folder=RUNS / "comparison"):
    """Original creator against learned creator on days neither has seen, each puzzle played several times."""
    creators = {"original": Policy(), "learned": final_policy()}
    if set(days) & set(LEARNING_DAYS):
        raise SystemExit("Comparison days must not be learning days.")

    def one(job):
        date, name = job
        articles = load_day(date)
        puzzle, plan = creator.create(articles, creators[name], f"{name}-{date}", date, f"compare/{name}")
        runs = [scores(player.play_all(puzzle, articles, f"compare/{name}/{i}")) for i in range(plays)]
        return {"news_date": date, "creator": name, "puzzle_mix": mix(plan["words"]), "runs": runs, "puzzle": puzzle}
    with ThreadPoolExecutor(4) as pool:
        rows = list(pool.map(one, [(d, c) for d in days for c in creators]))
    summary = {}
    for name in creators:
        mine = [n for r in rows if r["creator"] == name for run in r["runs"] for n in run.values()]
        puzzles = [run for r in rows if r["creator"] == name for run in r["runs"]]
        summary[name] = {
            "persona_plays": len(mine), "on_target": round(sum(TARGET[0] <= n <= TARGET[1] for n in mine) / len(mine), 3),
            "all_three_on_target": round(sum(on_target(run) == 3 for run in puzzles) / len(puzzles), 3),
            "average_distance_from_target": round(
                sum(max(TARGET[0] - n, 0, n - TARGET[1]) for n in mine) / len(mine), 3),
            "average_solved": {p: round(sum(run[p] for run in puzzles) / len(puzzles), 2) for p in PERSONAS}}
    save(folder / "comparison.json", {"days": days, "plays_per_puzzle": plays, "summary": summary, "results": rows})
    print(json.dumps(summary, indent=2))
    return summary


def final(days: list, folder=RUNS / "final"):
    """The puzzles to send. One attempt per day: no re-rolling until the scores look good."""
    policy = final_policy()
    used = set(LEARNING_DAYS)
    if len(days) != 3 or used & set(days):
        raise SystemExit("Give exactly 3 days that were not used for learning.")
    for n, date in enumerate(sorted(days), 1):
        puzzle, _ = make_and_play(date, policy, f"final-{n}", "final")
        save(folder / f"final-{n}.json", puzzle)
        print(f"final-{n} {date}: {scores(puzzle['plays'])}", flush=True)


def export(out=ROOT / "web" / "public" / "data" / "site.json"):
    """Collect everything the website shows into one file."""
    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))
    finals = [read(p) for p in sorted((RUNS / "final").glob("final-*.json"), reverse=True)]
    rounds = [read(p) for p in sorted((RUNS / "learning").glob("puzzle_round_*.json"), reverse=True)]
    comparison = RUNS / "comparison" / "comparison.json"
    data = {"puzzles": finals + rounds, "log": read(RUNS / "learning" / "improvement_log.json"), "comparison": None}
    if comparison.exists():
        data["comparison"] = {k: v for k, v in read(comparison).items() if k != "results"}
    save(out, json.dumps(data, ensure_ascii=False))
    print(f"Wrote {len(data['puzzles'])} puzzles to {out.relative_to(ROOT)}")


def record(out=ROOT / "web" / "public" / "data" / "runs"):
    """Write down how the saved puzzles were made, by running the same steps again on the saved Gemini replies.
    Stops if anything differs from the puzzles in `runs`, so the recordings are always the real thing."""
    def same(puzzle, path):
        if puzzle != json.loads(path.read_text(encoding="utf-8")):
            raise SystemExit(f"{path.name} came out differently. Nothing was changed.")
    policy, recordings = Policy(), {}
    for n, date in enumerate(LEARNING_DAYS, 1):
        emit = Recorder()
        puzzle, plan = make_and_play(date, policy, f"round-{n}", "learn", learning=True, emit=emit)
        same(puzzle, RUNS / "learning" / f"puzzle_round_{n}.json")
        emit("stage", stage="learn")
        policy, _ = creator.learn(policy, puzzle, plan, puzzle["plays"], "learn", emit)
        recordings[f"round-{n}"] = emit.events
    for path in sorted((RUNS / "final").glob("final-*.json")):
        emit = Recorder()
        date = json.loads(path.read_text(encoding="utf-8"))["news_date"]
        same(make_and_play(date, final_policy(), path.stem, "final", emit=emit)[0], path)
        recordings[path.stem] = emit.events
    for name, events in recordings.items():
        save(out / f"{name}.json", json.dumps(events, ensure_ascii=False))
        print(f"{name}: {len(events)} events")


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    command, rest = (args[0], args[1:]) if args else ("help", [])
    try:
        if command == "learn":
            learn()
        elif command == "compare" and rest:
            compare(rest)
        elif command == "final" and rest:
            final(rest)
        elif command == "export":
            export()
        elif command == "record":
            record()
        else:
            raise SystemExit("Usage:\n  python -m crossloop learn\n  python -m crossloop compare DATE [DATE ...]\n"
                             "  python -m crossloop final DATE DATE DATE\n"
                             "  python -m crossloop export\n  python -m crossloop record")
    except llm.QuotaExhausted as e:
        raise SystemExit(str(e))
    print("Gemini calls:", llm.calls)
