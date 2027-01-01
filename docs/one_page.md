# crossloop: one page

**Did it improve? Yes, on the days I tested.** I ran the creator from before and after learning on five days neither had seen (21 to 25 December). Each puzzle was played three times by all three fans.

| | Before learning | After 5 rounds |
|---|---|---|
| Plays that solved 5 or 6 words | 9% | 38% |
| Average distance from the target | 1.47 words | 0.87 words |

The trained creator did better on three days, the same on one and worse on one. Five days is a small test, so I would want more before calling it settled. The five rounds alone do not show it: round 1 scored 6/6/6 before any learning and round 5 scored 8/8/8.

**Final puzzles:** 6 of 9 scores on target, one attempt each. Sports, entertainment and current affairs fans solved 6/6/7 on 17 December, 5/6/4 on 18 December and 5/4/6 on 31 December.

## Key choices

- **Code builds the grid, AI handles the words.** Randomised backtracking checks every crossing exactly. Language models often get letter positions wrong.
- **A small statistical model sets the difficulty.** A Bayesian logistic regression predicts who will solve what, then picks the grid most likely to land on 5 or 6. It works with little data and I can read what it believes.
- **Gemini improves the clues.** After each round it reads the guesses and rewrites its own clue rules.
- **The player is kept honest.** It never receives the answers, plays from short notes, never changes, and uses a different model from the creator.
- **Tools:** Gemini 3.5 Flash-Lite creates and 3.1 Flash-Lite plays, because larger Flash models were slow or timed out on my free key. News comes from the Guardian API, for full articles by date.

## What I rejected

- **Letting AI draw the grid**, or just asking it to "make it harder". Neither is reliable or measurable.
- **My first version.** It always picked what looked best, so it got stuck on easy puzzles: 3 of 15 scores on target. I made it try kinds of word it knew little about, then restarted all five rounds from zero. That first run is in the repo.
- **Re-rolling puzzles until the scores look good.**

## What the creator learned

- Fans solved 95% of words from headlines, 60% of words found only inside an article, and 47% of names found there. It moved to about half headline words and half article words.
- Word choice matters more than tricky clues: it puts the chance of solving at 69% for direct clues and 60% for tricky ones.

## Where the player is unlike a real person

- **The three fans are too alike.** They share one model and agreed on 34 of the 40 words in the learning rounds. Reading their own topic in full barely helped.
- It remembers every headline, spells perfectly and never gets bored or distracted.

## Known weakness

Some clues are vague or wrong, even after a second AI check. In the 31 December puzzle, the SHAME clue says "Booker-longlisted debut", but it was the author's second novel that was longlisted. I left it in to respect the no-hand-edits rule.

**Next:** make the fans differ more, and test with real players.
