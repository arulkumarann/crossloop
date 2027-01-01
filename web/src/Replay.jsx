import { useEffect, useMemo, useState } from "react";
import { PERSONAS, cellsOf, layout, replayAt } from "./puzzle.js";

export default function Replay({ puzzle }) {
  const cells = useMemo(() => layout(puzzle), [puzzle]);
  const [who, setWho] = useState("sports_fan");
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const play = puzzle.plays.find((p) => p.persona === who);
  const total = play.attempts.length;
  const now = replayAt(puzzle, play, step);
  const persona = PERSONAS[who];
  const byId = Object.fromEntries(puzzle.words.map((w) => [w.id, w]));
  const focus = now.last ? cellsOf(byId[now.last.word]) : [];

  useEffect(() => {
    if (!running) return undefined;
    if (step >= total) { setRunning(false); return undefined; }
    const timer = setTimeout(() => setStep((s) => s + 1), step === 0 ? 300 : 1100);
    return () => clearTimeout(timer);
  }, [running, step, total]);

  const choose = (id) => { setWho(id); setStep(0); setRunning(true); };
  const start = () => { if (step >= total) setStep(0); setRunning((r) => !r); };

  return (
    <div className="replay">
      <div className="fans" role="group" aria-label="Choose a player">
        {Object.entries(PERSONAS).map(([id, p]) => (
          <button key={id} className={`fan ${p.tone} ${id === who ? "on" : ""}`} aria-pressed={id === who} onClick={() => choose(id)}>
            <b>{p.name}</b>
            <span>Reads full stories on {p.reads}. Quits after {p.limit} misses in a row.</span>
          </button>
        ))}
      </div>
      <div className={`stage ${persona.tone}`}>
        <div className="mini" aria-label={`${persona.name}'s grid`}>
          {Array.from({ length: 81 }, (_, i) => {
            const key = `${Math.floor(i / 9)},${i % 9}`;
            if (!cells[key]) return <span key={key} className="gap" />;
            const tone = focus.includes(key) ? (now.last.right ? "hit" : "miss") : "";
            return <span key={key} className={`tile ${now.letters[key] ? "full" : ""} ${tone}`}>{now.letters[key]}</span>;
          })}
        </div>
        <div className="feed">
          <div className="feedtop">
            <button className="btn small" onClick={start}>{running ? "Pause" : step >= total ? "Watch again" : "Watch it play"}</button>
            <button className="btn small pale" disabled={step >= total} onClick={() => { setRunning(false); setStep((s) => s + 1); }}>Next guess</button>
            <span className="score"><strong>{now.solved}</strong>/8</span>
          </div>
          <ol>
            {now.done.map((a) => (
              <li key={a.word} className={a.right ? "hit" : "miss"}>
                <span>{byId[a.word].clue}</span>
                <b>{a.guess || "No idea"}</b>
              </li>
            ))}
          </ol>
          {step === 0 && <p className="fine">The player sees only the clues, the word lengths and the letters it has solved. It never sees the answers.</p>}
          {step >= total && <p className="verdict">{play.gave_up ? `Gave up after ${persona.limit} misses in a row.` : "Tried every word."} Solved {play.words_solved} of 8.</p>}
        </div>
      </div>
    </div>
  );
}
