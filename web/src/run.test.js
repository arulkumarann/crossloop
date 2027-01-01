import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PERSONAS, layout } from "./puzzle.js";
import { STAGES, at, hold, narrate, stageStarts } from "./run.js";

const data = (path) => JSON.parse(readFileSync(new URL(`../public/data/${path}`, import.meta.url)));
const site = data("site.json");
const names = Object.fromEntries(Object.entries(PERSONAS).map(([id, p]) => [id, p.name]));

test("every saved puzzle has a recording of how it was made", () => {
  assert.deepEqual(readdirSync(new URL("../public/data/runs", import.meta.url)).sort(), site.puzzles.map((p) => `${p.puzzle_id}.json`).sort());
});

for (const puzzle of site.puzzles) {
  test(`the ${puzzle.puzzle_id} recording ends with exactly the submitted puzzle and plays`, () => {
    const events = data(`runs/${puzzle.puzzle_id}.json`);
    const end = at(events, events.length);
    const cells = layout(puzzle);
    assert.equal(end.date, puzzle.news_date);
    assert.deepEqual(end.rows, puzzle.grid);
    for (const word of puzzle.words) {
      const final = end.clues[word.answer].at(-1);
      assert.equal(final.clue, word.clue);
      assert.notEqual(final.state, "rejected");
    }
    for (const play of puzzle.plays) {
      const fan = end.fans[play.persona];
      assert.deepEqual(fan.guesses.map(({ word, guess }) => ({ word, guess })), play.attempts);
      assert.deepEqual([fan.solved, fan.gaveUp], [play.words_solved, play.gave_up]);
      for (const [key, letter] of Object.entries(fan.letters)) assert.equal(cells[key].answer, letter);
    }
    for (let i = 0; i <= events.length; i++) {
      const line = narrate(at(events, i), names);
      assert.ok(line && !/undefined|NaN|null/.test(line), `${i}: ${line}`);
    }
    assert.ok(events.every((e) => hold(e) > 0));
    const stages = stageStarts(events).map(([s]) => s);
    assert.deepEqual(stages, STAGES.map(([id]) => id).slice(0, stages.length));
  });
}
