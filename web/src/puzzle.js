// Pure puzzle helpers, shared by the playable board and the replay.
export const PERSONAS = {
  sports_fan: { name: "Sports fan", reads: "cricket, football and other sports", limit: 3, tone: "green" },
  entertainment_fan: { name: "Entertainment fan", reads: "films, music and celebrities", limit: 4, tone: "orange" },
  current_affairs_fan: { name: "Current affairs fan", reads: "politics, business and tech", limit: 6, tone: "blue" },
};

export const keyOf = (r, c) => `${r},${c}`;

export function cellsOf(word) {
  const down = word.direction === "down";
  return Array.from({ length: word.answer.length }, (_, i) =>
    keyOf(word.row - 1 + (down ? i : 0), word.col - 1 + (down ? 0 : i)));
}

export function layout(puzzle) {
  const cells = {};
  for (const word of puzzle.words) {
    cellsOf(word).forEach((key, i) => {
      cells[key] ??= { answer: word.answer[i], words: {} };
      cells[key].words[word.direction] = word.id;
      if (i === 0) cells[key].number = parseInt(word.id, 10);
    });
  }
  return cells;
}

export const sortWords = (words) =>
  [...words].sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10) || a.id.localeCompare(b.id));

export function wordState(word, letters) {
  const typed = cellsOf(word).map((k) => letters[k] || "");
  if (typed.some((l) => !l)) return "open";
  return typed.join("") === word.answer ? "right" : "wrong";
}

// Everything a viewer sees after `step` attempts of one persona's play.
export function replayAt(puzzle, play, step) {
  const byId = Object.fromEntries(puzzle.words.map((w) => [w.id, w]));
  const letters = {};
  let solved = 0;
  let streak = 0;
  const done = play.attempts.slice(0, step).map((a) => {
    const word = byId[a.word];
    const right = a.guess === word.answer;
    if (right) {
      solved += 1;
      streak = 0;
      cellsOf(word).forEach((k, i) => { letters[k] = word.answer[i]; });
    } else streak += 1;
    return { ...a, right };
  });
  return { letters, solved, streak, done, last: done.at(-1) };
}

export const niceDate = (iso, options = { day: "numeric", month: "short" }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
