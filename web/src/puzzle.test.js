import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cellsOf, layout, month, nextMonth, sortWords, wordState } from "./puzzle.js";

const sample = JSON.parse(readFileSync(new URL("../../sample_puzzle.json", import.meta.url)));

test("the drawn cells match the puzzle grid exactly", () => {
  const cells = layout(sample);
  sample.grid.forEach((row, r) => [...row].forEach((letter, c) =>
    assert.equal(cells[`${r},${c}`]?.answer ?? "#", letter)));
});

test("words are marked open, right or wrong", () => {
  const word = sample.words.find((w) => w.id === "3A");
  const fill = (text) => Object.fromEntries(cellsOf(word).map((k, i) => [k, text[i]]));
  assert.equal(wordState(word, {}), "open");
  assert.equal(wordState(word, fill("ALBUM")), "right");
  assert.equal(wordState(word, fill("ALBUS")), "wrong");
});

test("clues are listed in number order", () => {
  assert.deepEqual(sortWords(sample.words).map((w) => w.id), ["1D", "2D", "3A", "4D", "5D", "6D", "7A", "8A"]);
});

test("calendar months start on the right weekday and cross years", () => {
  const december = month("2026-12"); // 1 December 2026 is a Tuesday
  assert.deepEqual(december.slice(0, 2), [null, "2026-12-01"]);
  assert.equal(december.at(-1), "2026-12-31");
  assert.equal(month("2028-02").at(-1), "2028-02-29");
  assert.equal(nextMonth("2026-12", 1), "2027-01");
  assert.equal(nextMonth("2027-01", -1), "2026-12");
});
