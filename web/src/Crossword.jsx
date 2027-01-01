import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Bits.jsx";
import { PERSONAS, cellsOf, layout, niceDate, sortWords, wordState } from "./puzzle.js";

const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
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
  const [seconds, setSeconds] = useState(0);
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

  useEffect(() => {
    if (complete) return undefined;
    const timer = setInterval(() => { if (!document.hidden) setSeconds((n) => n + 1); }, 1000);
    return () => clearInterval(timer);
  }, [complete]);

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
  const clear = () => { setLetters({}); setRevealed([]); setChecked(false); setSeconds(0); };

  const wrong = Object.keys(letters).filter((k) => cells[k] && letters[k] !== cells[k].answer).length;
  const clues = (direction) => (
    <section>
      <h2>{direction === "across" ? "Across" : "Down"}</h2>
      <ul className="clues">
        {words.filter((w) => w.direction === direction).map((w) => (
          <li key={w.id} className={states[w.id] === "right" ? "done" : ""}>
            <button aria-current={w.id === word.id || undefined} onClick={() => pick(w)}>
              <b>{parseInt(w.id, 10)}</b><span>{w.clue}</span><small>{states[w.id] === "right" ? <Icon name="check" /> : w.answer.length}</small>
            </button>
            {states[w.id] === "right" && <a href={w.source.url} target="_blank" rel="noreferrer">{w.source.title}</a>}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="play">
      <div className="boardwrap">
        <p className="nowclue" aria-live="polite"><b>{word.id}</b><span>{word.clue}</span></p>
        <div className={`board ${complete ? "won" : ""}`} role="group" aria-label="Crossword grid">
          {Array.from({ length: 81 }, (_, i) => {
            const key = `${Math.floor(i / 9)},${i % 9}`;
            const cell = cells[key];
            if (!cell) return <span key={key} className="off" />;
            const letter = letters[key] || "";
            const ids = Object.values(cell.words);
            const tone = ids.some((id) => states[id] === "right") ? "right" : checked && letter && letter !== cell.answer ? "wrong" : "";
            return (
              <label key={key} style={{ "--n": Math.floor(i / 9) + (i % 9) }} className={`cell ${path.includes(key) ? "lit" : ""} ${key === active.key ? "now" : ""} ${tone}`}>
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
          <button className="btn" onClick={() => setChecked(true)}>Check</button>
          <button className="btn quiet" onClick={reveal}>Reveal word</button>
          <button className="btn quiet" onClick={clear}>Start over</button>
          <span className="clock" aria-label="Time">{clock(seconds)}</span>
        </div>
      </div>
      <div className="side">
        <p className="tally" role="status"><strong>{right}</strong> of 8 solved{checked && !complete ? `. ${wrong ? `${wrong} ${wrong === 1 ? "letter is" : "letters are"} wrong.` : "No mistakes so far."}` : ""}</p>
        {complete && (
          <div className="finish" role="status">
            <h2>{own === 8 ? "All eight, all yours." : `Done, with ${own} on your own.`}</h2>
            <ul>{Object.entries(PERSONAS).map(([id, p]) => <li key={id}><Icon name={id} />{p.name}<b>{puzzle.plays.find((x) => x.persona === id)?.words_solved ?? 0}</b></li>)}</ul>
            <a className="btn" href={`#/agents/${puzzle.puzzle_id}`}>See how the agents did it</a>
          </div>
        )}
        {clues("across")}{clues("down")}
        <p className="soft">Every clue comes from news published on {niceDate(puzzle.news_date, { day: "numeric", month: "long", year: "numeric" })}. Clues are written by AI and can contain mistakes.</p>
      </div>
    </div>
  );
}
