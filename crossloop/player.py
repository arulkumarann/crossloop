"""Player agent: three personas with fixed prompts and no memory between puzzles.

It is kept honest by construction. `view` strips the answers out of a puzzle, the player only ever gets
that view, and a `Referee` holds the answers and says just "right" or "wrong", like a crossword app.
Like a person, each persona reads the news first and then plays from what it remembers.
"""
from .config import PERSONAS, PLAYER_MODEL
from .events import quiet
from .grid import Placement, crossing_map
from .llm import ask

SURE = 60  # below this confidence, a player looks at the grid again if new letters have appeared

NOTES_SCHEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["article", "memory"], "properties": {
    "article": {"type": "INTEGER"}, "memory": {"type": "STRING"}}}}
GUESS_SCHEMA = {"type": "ARRAY", "items": {
    "type": "OBJECT", "required": ["word", "guess", "confidence"], "properties": {
        "word": {"type": "STRING"}, "guess": {"type": "STRING"}, "confidence": {"type": "INTEGER"}}}}


def view(puzzle: dict) -> dict:
    """What a player may see: clues, lengths and where words cross. No answers, topics or sources."""
    placed = {w["id"]: Placement(w["answer"], w["row"] - 1, w["col"] - 1, w["direction"] == "down")
              for w in puzzle["words"]}
    links = crossing_map(placed)
    return {w["id"]: {"clue": w["clue"], "length": len(w["answer"]), "crossings": links[w["id"]]}
            for w in puzzle["words"]}


class Referee:
    def __init__(self, puzzle: dict):
        self._answers = {w["id"]: w["answer"] for w in puzzle["words"]}

    def check(self, word: str, guess: str) -> bool:
        return guess == self._answers[word]


def read_news(persona: str, articles: list, emit=quiet) -> str:
    """Headlines of everything, plus a reader's memory of the full articles on the persona's topic."""
    info = PERSONAS[persona]
    full = [a for a in articles if a.topic == info["topic"]]
    emit("asking", agent="player", task="read", persona=persona, full=len(full), headlines=len(articles))
    notes = ask(PLAYER_MODEL, f"""You are an ordinary reader who loves {info['about']}. You read these articles this morning.
For each one, write what you would still remember in the evening: the gist and the two or three most striking
details, names or words. At most 45 words each. You are not preparing for any test.

""" + "\n\n".join(f"[{a.id}] {a.title}\n{a.body}" for a in full), NOTES_SCHEMA, 0.3)
    memory = {n["article"]: " ".join(n["memory"].split()[:60]) for n in notes}
    emit("memory", persona=persona, notes=[{"title": a.title, "memory": memory[a.id]} for a in full if a.id in memory])
    headlines = "\n".join(f"- {a.title}" for a in articles)
    return f"Headlines you saw today:\n{headlines}\n\nWhat you remember from the articles you read in full:\n" + \
        "\n".join(f"- {memory[a.id]}" for a in full if a.id in memory)


def _think(persona: str, memory: str, words: dict, known: dict, waiting: list, salt: str) -> dict:
    lines = [f"{k} ({words[k]['length']} letters) [{' '.join(known[k])}] {words[k]['clue']}" for k in waiting]
    reply = ask(PLAYER_MODEL, f"""You are an ordinary person who loves {PERSONAS[persona]['about']}, playing today's news crossword.
You cannot look anything up. Use only the memory below and everyday knowledge.

{memory}

Words still to solve. Square brackets show the letters so far, with _ for unknown:
{chr(10).join(lines)}

For each word give your best guess in capital letters, matching the length and the known letters, and your
confidence from 0 to 100. If nothing comes to mind, leave the guess empty with confidence 0.""",
                GUESS_SCHEMA, 0.5, salt)
    guesses = {}
    for item in reply:
        key = item["word"].split()[0].upper() if item["word"].strip() else ""
        if key in waiting:
            guesses[key] = (item["guess"].strip().upper(), max(0, min(100, item["confidence"])))
    return guesses


def fits(guess: str, pattern: list) -> bool:
    return (len(guess) == len(pattern) and guess.isascii() and guess.isalpha()
            and all(p in ("_", g) for g, p in zip(guess, pattern)))


def play(persona: str, words: dict, memory: str, referee: Referee, salt: str, emit=quiet) -> dict:
    """Try each word once, surest first, until done or fed up."""
    limit = PERSONAS[persona]["limit"]
    known = {k: ["_"] * w["length"] for k, w in words.items()}
    waiting, attempts, streak, solved = list(words), [], 0, 0
    guesses, new_letters = None, False
    while waiting and streak < limit:
        if guesses is None:
            emit("asking", agent="player", task="think", persona=persona, words=list(waiting),
                 known={k: "".join(known[k]) for k in waiting})
            guesses, new_letters = _think(persona, memory, words, known, waiting, salt), False
            emit("ideas", persona=persona, ideas=[
                {"word": k, "guess": guesses.get(k, ("", 0))[0][:24], "confidence": guesses.get(k, ("", 0))[1],
                 "fits": fits(guesses.get(k, ("", 0))[0], known[k])} for k in waiting])

        def sure(key):
            guess, confidence = guesses.get(key, ("", 0))
            return confidence if fits(guess, known[key]) else -1
        word = max(waiting, key=sure)
        if new_letters and sure(word) < SURE:
            guesses = None
            continue
        guess = guesses[word][0] if sure(word) >= 0 else ""
        waiting.remove(word)
        attempts.append({"word": word, "guess": guess})
        right = bool(guess) and referee.check(word, guess)
        emit("guess", persona=persona, word=word, guess=guess, confidence=max(0, sure(word)) if guess else 0,
             right=right, streak=0 if right else streak + 1, solved=solved + right)
        if right:
            streak, solved = 0, solved + 1
            for i, (other, j) in words[word]["crossings"].items():
                if other in waiting and known[other][j] == "_":
                    known[other][j] = guess[i]
                    new_letters = True
            known[word] = list(guess)
        else:
            streak += 1
    emit("finished", persona=persona, solved=solved, gave_up=streak >= limit)
    return {"persona": persona, "attempts": attempts, "gave_up": streak >= limit, "words_solved": solved}


def play_all(puzzle: dict, articles: list, salt: str, emit=quiet) -> list:
    words, referee, plays = view(puzzle), Referee(puzzle), []
    for persona in PERSONAS:
        emit("stage", stage=persona)
        plays.append(play(persona, words, read_news(persona, articles, emit), referee, salt, emit))
    return plays
