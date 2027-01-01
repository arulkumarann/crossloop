import { useState } from "react";
import { Icon } from "./Bits.jsx";
import { PERSONAS, niceDate } from "./puzzle.js";

const pct = (x) => `${Math.round(x * 100)}%`;
const hit = (n) => n === 5 || n === 6;

function Rounds({ log }) {
  const [open, setOpen] = useState(log.length - 1);
  const e = log[open];
  const fresh = e.rules_after.filter((r) => !e.rules_before.includes(r));
  const moves = e.belief_changes.flatMap((line) => {
    const m = line.match(/^(.*): (\d+)% -> (\d+)% chance/);
    return m ? [{ text: m[1], a: m[2] / 100, b: m[3] / 100 }] : [];
  });
  return (
    <div className="rounds">
      <div className="chart" role="group" aria-label="Words solved in each round. Choose a round for details.">
        <div className="band" aria-hidden="true" />
        {log.map((r, i) => (
          <button key={r.round} aria-pressed={i === open} onClick={() => setOpen(i)}>
            <span className="stems">{Object.entries(PERSONAS).map(([id, p]) => (
              <span key={id} className={hit(r.words_solved[id]) ? "hit" : ""} style={{ "--v": r.words_solved[id] / 8 }}>
                <i /><b aria-label={`${p.name}: ${r.words_solved[id]} of 8`}>{r.words_solved[id]}</b><Icon name={id} /></span>))}</span>
            <span className="name">Round {r.round}<small>{niceDate(r.news_date)}</small></span>
          </button>
        ))}
      </div>
      <p className="key">{Object.entries(PERSONAS).map(([id, p]) => <span key={id}><Icon name={id} />{p.name}</span>)}<span><i />On target, 5 or 6 words</span></p>
      <div className="lesson" key={open}>
        <div>
          <h3>After round {e.round}, the creator wrote</h3>
          <p className="quote">{e.diagnosis}</p>
          <a className="btn quiet" href={`#/agents/round-${e.round}`}>Watch this round</a>
        </div>
        <div>
          <h3>Then it changed its mind</h3>
          <ul className="shifts">{moves.map((m) => (
            <li key={m.text}><span>{m.text}</span><span className="shift" style={{ "--a": Math.min(m.a, m.b), "--b": Math.max(m.a, m.b), "--to": m.b }}><i /><u /></span><b>{pct(m.a)} to {pct(m.b)}</b></li>))}</ul>
          <p className="soft">How likely it thinks each fan is to solve that kind of word.</p>
          {fresh.length > 0 && <><h3>And wrote new clue rules</h3><ul className="rules">{fresh.map((r) => <li key={r}>{r}</li>)}</ul></>}
        </div>
      </div>
    </div>
  );
}

export default function Learning({ log, comparison }) {
  const { original, learned } = comparison.summary;
  return (
    <div className="learning">
      <header className="intro">
        <h1>It went from {pct(original.on_target)} to {pct(learned.on_target)} on target</h1>
        <p>A good puzzle is one where every fan solves 5 or 6 of its 8 words. This compares the creator before and after five rounds of learning, on {comparison.days.length} days it had never seen.</p>
      </header>
      <div className="versus">
        {[["Before learning", original], ["After five rounds", learned]].map(([name, d], i) => (
          <div key={name} className={i ? "after" : ""}>
            <p>{name}</p>
            <div className="dots" role="img" aria-label={`${Math.round(d.on_target * d.persona_plays)} of ${d.persona_plays} plays on target`}>
              {Array.from({ length: d.persona_plays }, (_, n) => <i key={n} style={{ "--n": n }} className={n < Math.round(d.on_target * d.persona_plays) ? "hit" : ""} />)}
            </div>
            <p><b>{Math.round(d.on_target * d.persona_plays)}</b> of {d.persona_plays} plays on target. Missed by {d.average_distance_from_target.toFixed(2)} words on average.</p>
          </div>
        ))}
      </div>
      <p className="soft caveat">A promising sign, not proof. It was better on three of the five days, level on one and worse on one, and repeat plays of one puzzle come out nearly the same.</p>
      <h2>Five rounds, five days of news</h2>
      <Rounds log={log} />
    </div>
  );
}
