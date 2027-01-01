import { useEffect, useMemo, useRef, useState } from "react";
import { PERSONAS, cellsOf, layout, niceDate, sortWords, wordState } from "./puzzle.js";

const read = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
};

export default function Crossword({ puzzle }) {
  const store = `crossloop:${puzzle.puzzle_id}:${puzzle.news_date}`;
  const cells = useMemo(() => layout(puzzle), [puzzle]);
  const words = useMemo(() => sortWords(puzzle.words), [puzzle]);
  const byId = useMemo(() => Object.fromEntries(words.map((w) => [w.id, w])), [words]);
  const [letters, setLetters] = useState(() => read(store));
  const [active, setActive] = useState({ word: words[0].id, key: cellsOf(words[0])[0] });
  const [checked, setChecked] = useState(false);
  const [revealed, setRevealed] = useState([]);
  const inputs = useRef({});
  const moving = useRef(false); // true while we move the focus ourselves, so the chosen word is kept

  useEffect(() => {
    try { localStorage.setItem(store, JSON.stringify(letters)); } catch { /* private mode: play without saving */ }
  }, [letters, store]);

  const word = byId[active.word];
  const path = cellsOf(word);
  const states = Object.fromEntries(words.map((w) => [w.id, wordState(w, letters)]));
  const right = words.filter((w) => states[w.id] === "right").length;
  const own = words.filter((w) => states[w.id] === "right" && !revealed.includes(w.id)).length;
  const complete = right === words.length;

  const go = (key, id) => {
    setActive({ word: id, key });
    moving.current = true;
    inputs.current[key]?.focus();
    moving.current = false;
  };
  const pick = (w) => go(cellsOf(w).find((k) => !letters[k]) || cellsOf(w)[0], w.id);

  const tap = (key) => {
    const options = Object.values(cells[key].words);
    if (key === active.key && options.length > 1) go(key, options.find((id) => id !== active.word));
    else go(key, options.includes(active.word) ? active.word : options[0]);
  };

  const type = (key, value) => {
    const letter = value.replace(/[^a-z]/gi, "").slice(-1).toUpperCase();
    if (!letter) return;
    setLetters((l) => ({ ...l, [key]: letter }));
    setChecked(false);
    const next = path[path.indexOf(key) + 1];
    if (next) go(next, active.word);
  };

  const press = (event, key) => {
    const [r, c] = key.split(",").map(Number);
    const moves = { ArrowUp: [-1, 0, "down"], ArrowDown: [1, 0, "down"], ArrowLeft: [0, -1, "across"], ArrowRight: [0, 1, "across"] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dr, dc, direction] = moves[event.key];
      const next = `${r + dr},${c + dc}`;
      if (cells[next]) go(next, cells[next].words[direction] || Object.values(cells[next].words)[0]);
    } else if (event.key === "Backspace") {
      event.preventDefault();
      setChecked(false);
      const before = path[path.indexOf(key) - 1];
      const target = letters[key] || !before ? key : before;
      setLetters(({ [target]: _, ...rest }) => rest);
      go(target, active.word);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      tap(key);
    }
  };

  const reveal = () => {
    setRevealed((list) => [...new Set([...list, word.id])]);
    setLetters((l) => ({ ...l, ...Object.fromEntries(path.map((k, i) => [k, word.answer[i]])) }));
  };
  const clear = () => { setLetters({}); setRevealed([]); setChecked(false); };

  const clues = (direction) => (
    <div>
      <h4>{direction === "across" ? "Across" : "Down"}</h4>
      <ul className="clues">
        {words.filter((w) => w.direction === direction).map((w) => (
          <li key={w.id}>
            <button className={`clue ${w.id === word.id ? "on" : ""} ${states[w.id] === "right" ? "done" : ""}`} onClick={() => pick(w)}>
              <b>{parseInt(w.id, 10)}</b>
              <span>{w.clue} <i>({w.answer.length})</i></span>
            </button>
            {states[w.id] === "right" && (
              <a className="source" href={w.source.url} target="_blank" rel="noreferrer">Read the story: {w.source.title}</a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="play">
      <div className="boardwrap">
        <div className="board" role="group" aria-label="Crossword grid">
          {Array.from({ length: 81 }, (_, i) => {
            const key = `${Math.floor(i / 9)},${i % 9}`;
            const cell = cells[key];
            if (!cell) return <span key={key} className="gap" />;
            const letter = letters[key] || "";
            const ids = Object.values(cell.words);
            const tone = ids.some((id) => states[id] === "right") ? "right" : checked && letter && letter !== cell.answer ? "wrong" : "";
            return (
              <label key={key} className={`cell ${path.includes(key) ? "lit" : ""} ${key === active.key ? "now" : ""} ${tone}`}>
                {cell.number && <small>{cell.number}</small>}
                <input
                  ref={(el) => { inputs.current[key] = el; }}
                  value={letter} inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck="false"
                  aria-label={`Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}, part of ${ids.join(" and ")}`}
                  onMouseDown={(e) => { e.preventDefault(); tap(key); }}
                  onFocus={() => { if (!moving.current && key !== active.key) setActive({ word: ids.includes(active.word) ? active.word : ids[0], key }); }}
                  onChange={(e) => type(key, e.target.value)} onKeyDown={(e) => press(e, key)}
                />
              </label>
            );
          })}
        </div>
        <div className="tools">
          <button className="btn small" onClick={() => setChecked(true)}>Check</button>
          <button className="btn small pale" onClick={reveal}>Reveal word</button>
          <button className="btn small pale" onClick={clear}>Start over</button>
        </div>
      </div>
      <div className="side">
        <p className="nowclue" aria-live="polite"><b>{word.id}</b> {word.clue}</p>
        <p className="tally"><strong>{right}</strong> of 8 solved{checked && !complete && ". Coral squares are wrong."}</p>
        {complete && (
          <div className="finish" role="status">
            <h4>{own === 8 ? "All 8 on your own!" : `Finished, with ${own} on your own.`}</h4>
            <p>{Object.entries(PERSONAS).map(([id, p]) =>
              `${p.name} got ${puzzle.plays.find((x) => x.persona === id)?.words_solved ?? 0}`).join(", ")}.</p>
          </div>
        )}
        <div className="cluecols">{clues("across")}{clues("down")}</div>
        <p className="fine">Every clue comes from news published on {niceDate(puzzle.news_date, { day: "numeric", month: "long", year: "numeric" })}.</p>
      </div>
    </div>
  );
}
