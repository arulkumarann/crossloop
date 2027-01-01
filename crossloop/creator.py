"""Creator agent: news in, crossword out. It never sees the player's prompts or what the player reads."""
import random
import re

from . import grid, policy as pol
from .config import CREATOR_MODEL, PERSONAS, TOPICS, WORDS
from .events import quiet
from .llm import ask
from .news import GRIM

GRID_TRIES = 1500
LEVELS = (1, 2, 3)
DULL = set("THE AND FOR WITH THAT THIS FROM HAVE WILL SAYS SAID OVER AFTER MORE INTO YEAR YEARS WEEK NEWS LIVE "
           "GUARDIAN PEOPLE THING THINGS REVIEW".split())

WORD_SCHEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["article", "answer"], "properties": {
    "article": {"type": "INTEGER"}, "answer": {"type": "STRING"}}}}
CLUE_SCHEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["answer", "clue"], "properties": {
    "answer": {"type": "STRING"}, "clue": {"type": "STRING"}}}}
CRITIC_SCHEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["answer", "ok", "problem"], "properties": {
    "answer": {"type": "STRING"}, "ok": {"type": "BOOLEAN"}, "problem": {"type": "STRING"}}}}
LESSON_SCHEMA = {"type": "OBJECT", "required": ["diagnosis", "rules", "direct", "balanced", "tricky"],
                 "properties": {"diagnosis": {"type": "STRING"}, "rules": {"type": "ARRAY", "items": {"type": "STRING"}},
                                "direct": {"type": "STRING"}, "balanced": {"type": "STRING"},
                                "tricky": {"type": "STRING"}}}


def appears(answer: str, text: str) -> bool:
    return re.search(rf"(?<![A-Za-z]){answer}(?![A-Za-z])", text, re.I) is not None


def is_name(answer: str, text: str) -> bool:
    """True if the word is always capitalised, including in the middle of sentences."""
    if re.search(rf"(?<![A-Za-z]){answer.lower()}(?![A-Za-z])", text):
        return False
    return re.search(rf"[a-z,] {answer.capitalize()}(?![A-Za-z])", text) is not None


def _related(a: str, b: str) -> bool:
    """Same word family, such as WIN and WINNER."""
    short, long = sorted((a, b), key=len)
    return long.startswith(short[:max(4, len(short) - 2)]) if len(short) >= 4 else long.startswith(short)


def _why_dropped(answer, article, topic, kept) -> str:
    """The reason a suggested answer cannot be used, or an empty string."""
    if not article or article.topic != topic:
        return "no matching story"
    if not re.fullmatch(r"[A-Z]{3,9}", answer):
        return "not one word of 3 to 9 letters"
    if answer in DULL:
        return "too dull"
    if answer in kept:
        return "already chosen"
    if not appears(answer, article.title + " " + article.body):
        return "not in the story"
    return ""


def propose(articles: list, salt: str, emit=quiet) -> list:
    """Ask for candidate answers, then keep only those that really are in the article."""
    kept, by_id = {}, {a.id: a for a in articles}
    for topic in TOPICS:
        emit("asking", agent="creator", task="words", topic=topic)
        text = "\n\n".join(f"[{a.id}] {a.title}\n{a.body}" for a in articles if a.topic == topic)
        reply = ask(CREATOR_MODEL, f"""You choose answers for a friendly daily news crossword.
For every article below give 6 possible answers: 3 words that appear in its headline and 3 that appear only in its text.
Each answer must be one word of 3 to 9 letters, copied exactly as it appears, with no spaces, digits or hyphens.
Pick words that are central to the story and fun to solve. Mix well-known names and places with ordinary words.
Avoid filler words, obscure surnames, abbreviations, and anything about violence, illness or tragedy.

{text}""", WORD_SCHEMA, 0.7, salt)
        ideas = []
        for item in reply:
            article, answer = by_id.get(item["article"]), item["answer"].strip().upper()
            dropped = _why_dropped(answer, article, topic, kept)
            if not dropped:
                depth = "headline" if appears(answer, article.title) else "body"
                kept[answer] = {"answer": answer, "article": article.id, "topic": topic, "depth": depth,
                                "name": is_name(answer, article.title + " " + article.body)}
            ideas.append({"answer": answer[:24], "article": item["article"], "dropped": dropped})
        emit("words", topic=topic, ideas=ideas)
    return list(kept.values())


def arrange(candidates: list, policy: pol.Policy, seed: str, tries: int = GRID_TRIES, learning: bool = False,
            emit=quiet):
    """Build many valid grids and keep the best. While learning, trying new kinds of word also counts."""
    rng, info = random.Random(seed), {c["answer"]: c for c in candidates}
    explore = pol.CURIOSITY / (1 + policy.rounds) if learning else 0.0

    def conflicts(word, placed):
        mine = info[word]
        return (any(info[w]["article"] == mine["article"] or _related(w, word) for w in placed)
                or sum(info[w]["topic"] == mine["topic"] for w in placed) >= 4)

    def value(words):
        return (pol.score(policy.weights, words) + explore * pol.curiosity(policy.seen, words)
                + 0.002 * sum(w["crossings"] for w in words))

    options, top = [], None
    for tried in range(1, tries + 1):
        if tried % 250 == 0:
            emit("searching", tried=tried, tries=tries, valid=len(options))
        placed = grid.build(list(info), rng, conflicts)
        if not placed:
            continue
        numbered = grid.number(placed)
        links = grid.crossing_map(numbered)
        words = [{**info[p.word], "id": k, "crossings": len(links[k]), "level": rng.choice(LEVELS)}
                 for k, p in numbered.items()]
        if all(sum(w["topic"] == t for w in words) >= 2 for t in TOPICS):
            options.append((value(words), len(options), placed, words))
            if top is None or options[-1][0] > top:
                top = options[-1][0]
                emit("grid", tried=tried, tries=tries, valid=len(options), rows=grid.rows(placed))
    if not options:
        raise RuntimeError("No valid grid found. Try another day or more candidates.")

    best = None
    for total, _, placed, words in sorted(options, key=lambda o: -o[0])[:60]:
        improved = policy.rounds > 0  # an untrained creator has no reason to prefer any difficulty
        while improved:
            improved = False
            for w in words:
                for level in LEVELS:
                    old, w["level"] = w["level"], level
                    new = value(words)
                    if new > total + 1e-5:
                        total, improved = new, True
                    else:
                        w["level"] = old
        if best is None or total > best[0]:
            best = (total, placed, words)
    return best[1], best[2], len(options)


def clue_problem(answer: str, clue: str) -> str:
    """Hard rules, checked by code. Returns an empty string when the clue is fine."""
    letters = re.sub(r"[^a-z]", "", clue.lower())
    if answer.lower() in letters:
        return "it contains the answer"
    if any(len(w) >= 4 and _related(answer, w.upper()) for w in re.findall(r"[A-Za-z]+", clue)):
        return "it contains a word from the same family as the answer"
    if not 12 <= len(clue) <= 110:
        return "it must be 12 to 110 characters long"
    if re.search(r"\b(article|headline|letters?|guardian|(this|the) (text|story|passage|piece)|(story|piece)'s title)\b", clue, re.I):
        return "it must not mention the article, the newspaper or letter counts"
    if re.search(r"[A-Za-z]\d+[a-z]{2}|\ufffd", clue):
        return "it contains garbled text"
    if GRIM.search(clue):
        return "it is about violence or tragedy, which does not suit a fun puzzle"
    return ""


def write_clues(words: list, articles: list, policy: pol.Policy, salt: str, emit=quiet) -> dict:
    """Write, check and, where needed, rewrite clues."""
    by_id, clues, todo = {a.id: a for a in articles}, {}, {w["answer"]: "" for w in words}
    info = {w["answer"]: w for w in words}
    for attempt in range(4):
        emit("asking", agent="creator", task="clues", answers=list(todo), attempt=attempt + 1)
        blocks = []
        for answer, problem in todo.items():
            w, a = info[answer], by_id[info[answer]["article"]]
            fix = f"\nYour last clue was rejected because {problem}. It was: {clues.get(answer, '')}" if problem else ""
            blocks.append(f"ANSWER: {answer}\nDIFFICULTY: {policy.guides[str(w['level'])]}{fix}\nSTORY: {a.title}\n{a.body[:2500]}")
        reply = ask(CREATOR_MODEL, f"""Write one crossword clue for each answer, based on its news story.
The clue must be true according to the story, lead to that exact answer, and match its grammar and number.
Never use the answer, or a word from the same family, in the clue. Use at most 14 words.
Do not mention an article, a headline or a newspaper. Make it enjoyable to solve.
House rules:
{chr(10).join('- ' + r for r in policy.rules)}

""" + "\n\n---\n".join(blocks), CLUE_SCHEMA, 0.8, f"{salt}/{attempt}")
        for item in reply:
            if item["answer"].upper() in todo:
                clues[item["answer"].upper()] = item["clue"].strip().rstrip(".")
        failed = {a: clue_problem(a, clues.get(a, "")) for a in todo}
        for a in todo:
            emit("clue", answer=a, clue=clues.get(a, ""), attempt=attempt + 1)
        for a in todo:
            if failed[a]:
                emit("verdict", answer=a, ok=False, problem=failed[a], by="code")
        fine = [a for a in todo if not failed[a]]
        if fine and attempt < 3:
            emit("asking", agent="creator", task="review", answers=fine)
            review = ask(CREATOR_MODEL, """You check crossword clues against their news stories.
Mark ok=false if the clue is factually wrong, garbled, does not fit the answer grammatically, or is so vague that
even someone who remembers the story well could not tell which word is wanted. Being tricky is not a problem. Give the problem in a few words, or an empty string.

""" + "\n\n---\n".join(
                f"ANSWER: {a}\nCLUE: {clues[a]}\nSTORY: {by_id[info[a]['article']].title}\n"
                f"{by_id[info[a]['article']].body[:2500]}" for a in fine), CRITIC_SCHEMA, 0.0, salt)
            failed.update({r["answer"].upper(): r["problem"] or "it is inaccurate"
                           for r in review if not r["ok"] and r["answer"].upper() in fine})
        for a in fine:
            emit("verdict", answer=a, ok=not failed[a], problem=failed[a], by="review")
        todo = {a: p for a, p in failed.items() if p}
        if not todo:
            return clues
    raise RuntimeError(f"Could not write valid clues for {todo}")


def create(articles: list, policy: pol.Policy, puzzle_id: str, date: str, salt: str, learning: bool = False,
           emit=quiet):
    """Returns (puzzle without plays, per-word notes the creator learns from)."""
    emit("stage", stage="words")
    candidates = propose(articles, salt, emit)
    emit("stage", stage="grid")
    placed, words, built = arrange(candidates, policy, f"{salt}/{date}", learning=learning, emit=emit)
    by_id, numbered = {a.id: a for a in articles}, grid.number(placed)
    emit("chosen", valid=built, rows=grid.rows(placed), forecast=pol.forecast(policy.weights, words), words=[{
        "id": w["id"], "answer": w["answer"], "topic": w["topic"], "depth": w["depth"], "name": w["name"],
        "level": w["level"], "direction": "down" if numbered[w["id"]].down else "across",
        "row": numbered[w["id"]].row + 1, "col": numbered[w["id"]].col + 1,
        "chances": {p: round(pol.chance(policy.weights, p, w), 2) for p in PERSONAS}} for w in words])
    emit("stage", stage="clues")
    clues = write_clues(words, articles, policy, salt, emit)
    puzzle = {"puzzle_id": puzzle_id, "news_date": date, "grid": grid.rows(placed), "words": [{
        "id": w["id"], "direction": "down" if numbered[w["id"]].down else "across",
        "row": numbered[w["id"]].row + 1, "col": numbered[w["id"]].col + 1,
        "answer": w["answer"], "clue": clues[w["answer"]], "topic": w["topic"],
        "source": {"title": by_id[w["article"]].title, "url": by_id[w["article"]].url, "published_date": date},
    } for w in words]}
    assert len(words) == WORDS
    plan = {"candidates": len(candidates), "grids_built": built, "words": words,
            "forecast": pol.forecast(policy.weights, words)}
    return puzzle, plan


def learn(policy: pol.Policy, puzzle: dict, plan: dict, plays: list, salt: str, emit=quiet):
    """Update the creator from one round of plays. Returns (new policy, its own explanation)."""
    latest = policy.rounds + 1
    solved = {p["persona"]: {a["word"] for a in p["attempts"]
                             if a["guess"] == next(w["answer"] for w in puzzle["words"] if w["id"] == a["word"])}
              for p in plays}
    seen = policy.seen + [
        {"round": latest, "persona": who, "topic": w["topic"], "depth": w["depth"], "name": w["name"],
         "level": w["level"],
         "crossings": w["crossings"], "solved": w["id"] in done}
        for who, done in solved.items() for w in plan["words"]]
    lines = []
    for w, notes in zip(puzzle["words"], plan["words"]):
        results = []
        for p in plays:
            guess = next((a["guess"] for a in p["attempts"] if a["word"] == w["id"]), None)
            result = "solved" if guess == w["answer"] else "gave up first" if guess is None else \
                f"guessed {guess}" if guess else "no idea"
            results.append(f"{p['persona']}: {result}")
        lines.append(f"{w['answer']} ({w['topic']}, {notes['depth']} word, difficulty {notes['level']} of 3) "
                     f"- {w['clue']}\n  {'; '.join(results)}")
    answers = [w["answer"] for w in puzzle["words"]]
    emit("asking", agent="creator", task="lesson")
    lesson = ask(CREATOR_MODEL, f"""You write news crosswords and improve by studying how three players did.
Goal: every player solves 5 or 6 of 8 words. Fewer is too hard, more is too easy.
Scores this round: {', '.join(f"{p['persona']} {p['words_solved']}/8" for p in plays)}

{chr(10).join(lines)}

Your current clue-writing rules, used for every clue:
{chr(10).join('- ' + r for r in policy.rules)}
Your current difficulty guides:
{chr(10).join(f"{k}. {v}" for k, v in policy.guides.items())}

Explain in at most two sentences what made clues too easy, too hard or misleading. Then give:
- rules: the full new list of 2 to 5 rules for good clues at any difficulty, each under 25 words. They are about
  fairness, accuracy and fun only. Never ask for harder or easier clues here.
- direct, balanced, tricky: the new guide for each difficulty, each under 30 words. Change a guide only if this
  round shows clues at that difficulty were solved too easily, missed by everyone, or unfair.
Everything must apply to any day's news: never mention this puzzle's answers or stories.
Which words are chosen is handled separately, so write only about how clues are worded.""", LESSON_SCHEMA, 0.4, salt)
    def usable(text):
        return 0 < len(text.split()) <= 35 and not any(appears(a, text) for a in answers)
    rules = [r.strip() for r in lesson["rules"] if usable(r)][:5]
    guides = {k: lesson[name].strip() if usable(lesson[name]) else policy.guides[k]
              for k, name in (("1", "direct"), ("2", "balanced"), ("3", "tricky"))}
    new = pol.Policy(rules or policy.rules, guides, pol.fit(seen, latest), seen, latest)
    emit("learned", diagnosis=lesson["diagnosis"], shifts=pol.shifts(policy.weights, new.weights),
         rules_before=policy.rules, rules_after=new.rules, guides_before=policy.guides, guides_after=new.guides)
    return new, lesson["diagnosis"]
