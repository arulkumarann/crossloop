import { useState } from "react";
import { PERSONAS, niceDate } from "./puzzle.js";


export function Rounds({ log }) {
  const [open, setOpen] = useState(log.length - 1);
  const entry = log[open];
  return (
    <div className="rounds">
      <div className="chart" role="group" aria-label="Words solved in each round">
        <div className="band" aria-hidden="true" />
        {log.map((e, i) => (
          <button key={e.round} className={`round ${i === open ? "on" : ""}`} aria-pressed={i === open} onClick={() => setOpen(i)}>
            <span className="bars">
              {Object.entries(PERSONAS).map(([id, p]) => (
                <span key={id} className={`bar ${p.tone}`} style={{ height: `${(e.words_solved[id] / 8) * 100}%` }}
                  title={`${p.name}: ${e.words_solved[id]} of 8`}><b>{e.words_solved[id]}</b></span>
              ))}
            </span>
            <span className="roundname">Round {e.round}<small>{niceDate(e.news_date)}</small></span>
          </button>
        ))}
      </div>
      <ul className="key">
        {Object.values(PERSONAS).map((p) => <li key={p.name}><i className={p.tone} />{p.name}</li>)}
        <li><i className="goal" />Target: 5 or 6 words</li>
      </ul>
      <div className="lesson" aria-live="polite">
        <div>
          <h4>What the creator noticed in round {entry.round}</h4>
          <p>{entry.diagnosis}</p>
          <p className="fine">{entry.personas_on_target} of 3 players on target. Answers by type: {entry.puzzle_mix.headline_words} from headlines, {entry.puzzle_mix.ordinary_article_words} ordinary words from inside articles, {entry.puzzle_mix.article_names} names from inside articles.</p>
        </div>
        <div>
          <h4>What it changed</h4>
          <ul>{entry.belief_changes.slice(0, 4).map((c) => <li key={c}>{c.replaceAll(" -> ", " to ")}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}

const pct = (x) => `${Math.round(x * 100)}%`;

export function Comparison({ data }) {
  const { original, learned } = data.summary;
  const rows = [
    ["Plays that landed on 5 or 6 words", original.on_target, learned.on_target, pct],
    ["Plays where all three landed on target", original.all_three_on_target, learned.all_three_on_target, pct],
  ];
  return (
    <div className="versus">
      {rows.map(([label, a, b, show]) => (
        <div className="duel" key={label}>
          <h4>{label}</h4>
          {[["Original creator", a, "before"], ["After 5 rounds", b, "after"]].map(([name, v, tone]) => (
            <div className="track" key={name}>
              <span>{name}</span>
              <span className="rail"><i className={tone} style={{ width: `${Math.max(v * 100, 1)}%` }} /></span>
              <b>{show(v)}</b>
            </div>
          ))}
        </div>
      ))}
      <p className="fine">Tested on {data.days.length} days neither creator had seen ({niceDate(data.days[0])} to {niceDate(data.days.at(-1))}). Each puzzle was played {data.plays_per_puzzle} times by all three players: {original.persona_plays} plays per creator. On average a play missed the target by {original.average_distance_from_target.toFixed(2)} words before, and {learned.average_distance_from_target.toFixed(2)} after.</p>
    </div>
  );
}

