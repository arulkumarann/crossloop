# crossloop: one page

**Did it improve?** Probably, but the evidence is small and it is not finished. I ran the original and the trained creator on five days neither had seen. Every puzzle was played three times by all three fans.

| | Original | After 5 rounds |
|---|---|---|
| Plays that landed on 5 or 6 words | 9% | 38% |
| Average distance from the target | 1.47 words | 0.87 words |
| Plays where all three fans were on target | 0% | 7% |

The trained creator was closer on three days, level on one and worse on one (22 December, where everyone solved all 8). That is only five puzzles per creator, and repeat plays of one puzzle come out nearly the same, so treat this as a good sign and not proof. The five learning rounds do not prove anything alone: round 1 scored 6/6/6 before any learning and round 5 scored 8/8/8.

**Final puzzles** (one attempt each, 6 of 9 scores on target):

| News day | Sports | Entertainment | Current affairs |
|---|---|---|---|
| 17 December | 6 | 6 | 7 |
| 18 December | 5 | 6 | 4 |
| 31 December | 5 | 4 | 6 |

## Key choices

- **Code builds the grid, AI handles the words.** Randomised backtracking checks every crossing exactly. Language models often get letter positions wrong.
- **A small statistical model makes the difficulty decisions.** A Bayesian logistic regression predicts who will solve what. It starts with no opinions, works with very little data, and I can read exactly what it believes. It picks, from hundreds of grids, the one most likely to land on 5 or 6.
- **Gemini improves the clue writing.** After each round it reads the guesses and rewrites its own clue rules and difficulty guides.
- **The player is kept honest.** It never receives the answers. It reads the news first, then plays from short notes. It uses a different Gemini model from the creator, and its prompts and playing rules were fixed before the first learning run.
- **Models:** Gemini 3.5 Flash-Lite creates and Gemini 3.1 Flash-Lite plays. The larger Flash models I tried were slow or timed out on my free key. **News:** the Guardian API, for dated full articles with sections.

## What I rejected

- **Letting AI draw the grid**, or only asking it to "make it harder". Neither is reliable or measurable.
- **My own first version.** It always picked what looked best, so it never tested its beliefs and got stuck on easy puzzles: 3 of 15 scores were on target. I added a reward for trying kinds of word it knew little about, and told it which answers are names. I then restarted all five rounds from zero on the same five days. That first run is in the repo.
- **Re-rolling puzzles until the scores look good.** Each final puzzle is the first one the creator made.

## What the creator learned

- Words from headlines are easy: fans solved 95% of them. Words found only inside an article were solved 60% of the time, and names there 47%.
- So it moved from a random mix to about half headline words and half article words.
- Tricky clues matter less than word choice. It puts the chance of solving at 69% for direct clues and 60% for tricky ones.

## Known weakness: clue accuracy

Code checks that each answer appears in its article, and a second Gemini call checks the clue, but mistakes still get through. In the 31 December puzzle, the SHAME clue says "Booker-longlisted debut". The article says the author's second novel was longlisted, not this one. I left it in, because editing it would break the no-hand-edits rule and the plays were made on that clue. A few other clues are vague.

## Where the player is unlike a real person

- **The three fans are too alike.** They share one model, and all three agreed on 34 of the 40 words in the learning rounds. Reading their own topic in full barely helped (62% against 60% of article words). Real fans would differ far more, and this is also why scores swing together.
- It remembers every headline perfectly, spells perfectly and has wide general knowledge.
- It always starts with its surest answer, and never gets bored, distracted or stubborn.

**Next, I would** make the fans differ more, for example with separate models or weaker memory outside their topic, and test with real players.
