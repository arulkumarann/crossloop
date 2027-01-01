# crossloop

An AI agent that turns a day's news into a 9×9 crossword, watches three AI fans play it, and changes how it makes the next one. The goal: every fan solves 5 or 6 of the 8 words.

## Run it

You need Python 3.10 or newer. The agents use only the standard library.

1. Copy `.env.example` to `.env` and add a [Guardian key](https://open-platform.theguardian.com/access/) and a [Gemini key](https://aistudio.google.com/apikey).
2. Run all five learning rounds with one command:

```
python -m crossloop learn
```

Then, with the trained creator:

```
python -m crossloop compare 2026-12-21 2026-12-22 2026-12-23 2026-12-24 2026-12-25
python -m crossloop final 2026-12-17 2026-12-18 2026-12-31
python check_puzzle.py runs/final/final-1.json runs/final/final-2.json runs/final/final-3.json
```

Gemini replies are cached in `.cache`, so a run that stops halfway (for example at a daily quota) picks up where it left off. Delete `.cache/llm` for a completely fresh run.

## How it works

```
news ─> creator ─> puzzle ─> player (3 fans) ─> learn ─┐
           ^                                            │
           └────────── new word choice and clue rules ──┘
```

| Step | What happens | File |
|---|---|---|
| News | Picks 8 stories per topic from one day of the Guardian, and skips grim ones | `crossloop/news.py` |
| Words | Gemini suggests answers. Code drops any that are not in the story | `crossloop/creator.py` |
| Grid | Randomised backtracking builds hundreds of valid grids. No AI involved | `crossloop/grid.py` |
| Choice | A small model of who solves what picks the grid most likely to land on 5 or 6 | `crossloop/policy.py` |
| Clues | Gemini writes them, then code and a second Gemini check reject bad ones | `crossloop/creator.py` |
| Play | Each fan reads the news, then plays from memory | `crossloop/player.py` |
| Learn | The model is refitted and Gemini rewrites its own clue rules | `crossloop/creator.py` |

### What the creator can change

- **Word choice and difficulty.** A Bayesian logistic regression predicts each fan's chance of solving a word from its topic, whether it is in the headline or only in the article, whether it is a name, its clue difficulty and its crossings. Every weight starts at zero, so at first it has no opinions. While learning it also gets credit for trying kinds of word it knows little about. That is switched off for the comparison and final puzzles.
- **Clue writing.** After each round Gemini reads every guess and rewrites the clue rules and the meaning of "direct", "balanced" and "tricky".

### What keeps the player honest

- It receives only clues, lengths and crossings. A separate referee holds the answers and says just right or wrong.
- It reads the news before seeing the puzzle and plays from short notes, not from the articles.
- Its prompts never change, it has no memory between puzzles, and it runs on a different Gemini model from the creator.

## Results

On five days neither creator had seen, 38% of the trained creator's plays landed on 5 or 6 words, against 9% for the untrained one. The average miss fell from 1.47 words to 0.87. The [one-page write-up](docs/one_page.md) covers the choices, limits and lessons.

- [Final puzzles](runs/final), made in one attempt each
- [Improvement log](runs/learning/improvement_log.md), written by the code
- [Comparison with the untrained creator](runs/comparison/comparison.json) on five days neither had seen
- [First attempt](runs/first_attempt/improvement_log.md), kept because it did not improve. It always picked what looked best and never tested its beliefs. Fixing that led to the version here.

## Tests

```
pip install -r requirements-dev.txt
python -m pytest
cd web && npm test
```

## Website and live backend

`web/` is a React site with three parts:

- **Agents:** watch both agents work, step by step: words kept and thrown out, grids tried, clues rejected and rewritten, what each fan remembers, and every guess with its confidence.
- **Play:** solve the puzzles yourself.
- **Learning:** each round's scores, what the creator changed, and the before and after comparison.

`server/` is a FastAPI service that runs the trained creator and the player live, with limits per visitor and per day.

Nothing on the Agents page is scripted. The agents report each step through `crossloop/events.py`, and the page shows those events as they arrive. Quick steps are spaced out so they can be read. The saved runs come from `python -m crossloop record`, which repeats the original steps on the cached Gemini replies and stops if any puzzle differs from the one in `runs/`. It therefore needs the original `.cache`.

Run both locally:

```
pip install -r server/requirements.txt
python -m uvicorn server.app:app --port 8000
cd web && npm install && npm run dev
```

Set `VITE_API_URL=http://localhost:8000` in `web/.env.local` to connect them. After new runs, `python -m crossloop export` and then `python -m crossloop record` refresh the site's data.

### Deploy

1. **Neon:** create a free Postgres project and copy its connection string.
2. **Render:** New > Blueprint, and choose this repo (it reads `render.yaml`). Fill in `GUARDIAN_API_KEY`, `GEMINI_API_KEY`, `DATABASE_URL` (the Neon string) and `ALLOWED_ORIGINS` (your Vercel address; add it after step 3).
3. **Vercel:** import this repo, set the root directory to `web`, and set `VITE_API_URL` to your Render address.

The site works without the backend: the saved puzzles, replays and results are all static files.
