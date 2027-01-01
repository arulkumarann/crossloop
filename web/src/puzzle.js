// Pure puzzle helpers, shared by every page.
export const PERSONAS = {
  sports_fan: { name: "Sports fan", reads: "cricket, football and other sports", limit: 3 },
  entertainment_fan: { name: "Entertainment fan", reads: "films, music and celebrities", limit: 4 },
  current_affairs_fan: { name: "Current affairs fan", reads: "politics, business and tech", limit: 6 },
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

export const niceDate = (iso, options = { day: "numeric", month: "short" }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

const pad = (n) => String(n).padStart(2, "0");
export const nextMonth = (ym, by) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
// The month's dates, with nulls in front so the first one lands on its weekday (Monday first).
export const month = (ym) => {
  const [year, m] = ym.split("-").map(Number);
  const blanks = (new Date(Date.UTC(year, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return [...Array(blanks).fill(null), ...Array.from({ length: count }, (_, i) => `${ym}-${pad(i + 1)}`)];
};
