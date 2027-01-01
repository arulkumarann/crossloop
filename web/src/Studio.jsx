import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, Infinity } from "./Bits.jsx";
import { LIVE } from "./live.js";
import { PERSONAS, cellsOf, niceDate } from "./puzzle.js";
import { STAGES, at, hold, isFan, narrate, stageStarts } from "./run.js";

const NAMES = Object.fromEntries(Object.entries(PERSONAS).map(([id, p]) => [id, p.name]));
const TOPICS = [["sports", "Sport"], ["entertainment", "Entertainment"], ["current_affairs", "Current affairs"]];
const LEVELS = { 1: "direct", 2: "balanced", 3: "tricky" };
const pct = (x) => `${Math.round(x * 100)}%`;

// Steps through the events. Live runs never pause and hurry when they fall behind the agents.
function usePlayback(events, live, autoplay) {
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!(playing || live) || count >= events.length) return undefined;
    const behind = live ? Math.max(1, (events.length - count) / 6) : 1;
    const wait = count === 0 ? 200 : hold(events[count - 1]) / speed / behind;
    const timer = setTimeout(() => setCount((n) => n + 1), wait);
    return () => clearTimeout(timer);
  }, [count, events, events.length, live, playing, speed]);
  const ended = count >= events.length;
  return { count, setCount, playing: playing && !ended, setPlaying, speed, setSpeed, ended };
}

// Keeps the newest line in view without moving the page itself.
function useFollow(mark) {
  const ref = useRef();
  useEffect(() => {
    const box = ref.current, line = box?.querySelector("[data-now]");
    if (!line) return;
    const top = line.offsetTop - Math.max(8, (box.clientHeight - line.clientHeight) / 2); // tall sections start at their top
    box.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [mark]);
  return ref;
}

function Thinking({ live, mark }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [mark]);
  return <p className="thinking"><i /><i /><i /><span>Waiting for Gemini{live && seconds > 2 ? `, ${seconds}s` : ""}</span></p>;
}

function Board({ s }) {
  const fan = isFan(s.stage) ? s.fans[s.fan] : null;
  const guess = fan && s.last.kind === "guess" && s.last.persona === s.fan ? s.last : null;
  const target = guess && s.words.find((w) => w.id === guess.word);
  const path = target ? cellsOf(target) : [];
  const busy = s.stage === "clues" && ["clue", "verdict"].includes(s.last.kind) ? s.words.find((w) => w.answer === s.last.answer) : null;
  const lit = busy ? cellsOf(busy) : [];
  const numbers = Object.fromEntries(s.words.map((w) => [cellsOf(w)[0], parseInt(w.id, 10)]));
  return (
    <div className={`stageboard ${s.stage === "grid" && !s.words.length ? "trial" : ""}`} role="img"
      aria-label={fan ? `${NAMES[s.fan]}'s grid, ${fan.solved} of 8 solved` : "The crossword grid"}>
      {Array.from({ length: 81 }, (_, i) => {
        const key = `${Math.floor(i / 9)},${i % 9}`;
        const letter = s.rows?.[Math.floor(i / 9)][i % 9];
        if (!letter || letter === "#") return <span key={key} className="off" />;
        const n = path.indexOf(key);
        const shown = fan ? (n >= 0 && guess.guess ? guess.guess[n] : fan.letters[key]) : letter;
        const tone = n >= 0 ? (guess.right ? "hit" : "miss") : lit.includes(key) ? "lit" : "";
        return (
          <span key={key} className={`on ${tone}`} style={{ "--n": Math.max(n, 0) }}>
            {numbers[key] && <small>{numbers[key]}</small>}
            <b key={`${shown}${n >= 0 ? guess.word : ""}${fan ? s.fan : ""}`}>{shown}</b>
          </span>
        );
      })}
    </div>
  );
}

function NewsView({ s }) {
  return (
    <div className="scroller news">
      {TOPICS.map(([id, name]) => (
        <section key={id}><h4>{name}</h4>
          <ul>{s.articles.filter((a) => a.topic === id).map((a, i) => <li key={a.id} style={{ "--n": i }}>{a.title}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

function WordsView({ s }) {
  const chosen = new Set(s.words.map((w) => w.answer));
  const box = useFollow(s.ideas.length);
  const latest = s.ideas.at(-1)?.topic;
  return (
    <div className="scroller" ref={box}>
      {TOPICS.filter(([id]) => s.ideas.some((i) => i.topic === id)).map(([id, name]) => {
        const ideas = s.ideas.filter((i) => i.topic === id);
        const out = ideas.filter((i) => i.dropped);
        return (
          <section key={id} data-now={id === latest ? "" : undefined}><h4>{name}</h4>
            <ul className="chips">{ideas.filter((i) => !i.dropped).map((i, n) => (
              <li key={i.answer} className={chosen.has(i.answer) ? "chosen" : chosen.size ? "passed" : ""} style={{ "--n": n }}>{i.answer}</li>))}</ul>
            {out.length > 0 && <ul className="dropped">{out.map((i, n) => <li key={n}><s>{i.answer}</s> {i.dropped}</li>)}</ul>}
          </section>
        );
      })}
    </div>
  );
}

function GridView({ s }) {
  if (!s.words.length) {
    const { tried = 0, tries = 1500, valid = 0 } = s.search || {};
    return (
      <div className="search">
        <p className="big">{tried.toLocaleString("en-GB")}</p><p>of {tries.toLocaleString("en-GB")} grids tried</p>
        <span className="rail"><i style={{ width: pct(tried / tries) }} /></span>
        <p className="soft">{valid} use 8 connected words with enough of each topic. The board shows the best so far, judged by how likely all three fans are to solve 5 or 6.</p>
      </div>
    );
  }
  return (
    <div className="scroller">
      <h4>How likely each fan is to solve it</h4>
      <table className="odds">
        <thead><tr><th scope="col">Answer</th>{Object.entries(PERSONAS).map(([id, p]) => <th scope="col" key={id}><Icon name={id} /><span className="sr">{p.name}</span></th>)}</tr></thead>
        <tbody>{s.words.map((w) => (
          <tr key={w.id}><th scope="row">{w.answer}<small>{w.depth === "headline" ? "headline" : w.name ? "name in a story" : "inside a story"}, {LEVELS[w.level]} clue</small></th>
            {Object.keys(PERSONAS).map((id) => <td key={id}><span style={{ "--v": w.chances[id] }}>{pct(w.chances[id])}</span></td>)}</tr>))}</tbody>
        <tfoot><tr><th scope="row">Expected score</th>{Object.keys(PERSONAS).map((id) => <td key={id}>{s.forecast[id]}</td>)}</tr></tfoot>
      </table>
    </div>
  );
}

function CluesView({ s }) {
  const now = s.last.answer;
  const box = useFollow(`${now}${s.clues[now]?.length}`);
  return (
    <ul className="scroller drafts" ref={box}>
      {s.words.map((w) => {
        const drafts = s.clues[w.answer] || [];
        return (
          <li key={w.id} data-now={w.answer === now ? "" : undefined} className={w.answer === now ? "now" : ""}>
            <b>{w.answer}</b>
            {drafts.map((d, i) => (
              <p key={i} className={d.state}>
                <span>{d.clue}</span>
                {d.state === "rejected" && <em>{d.by === "code" ? "Broke a rule" : "Failed the fact check"}: {d.problem}</em>}
              </p>
            ))}
            {!drafts.length && <p className="soft">…</p>}
            {drafts.at(-1)?.state === "ok" && <Icon name="check" />}
          </li>
        );
      })}
    </ul>
  );
}

export function Shifts({ list }) {
  return (
    <ul className="shifts">
      {list.map((x) => (
        <li key={x.persona + x.topic + x.kind}>
          <span>{NAMES[x.persona]} on {x.topic === "sports" ? "sport" : x.topic.replace("_", " ")}: {x.kind}</span>
          <span className="shift" style={{ "--a": Math.min(x.before, x.after), "--b": Math.max(x.before, x.after), "--to": x.after }}><i /><u /></span>
          <b>{pct(x.before)} to {pct(x.after)}</b>
        </li>
      ))}
    </ul>
  );
}

function LessonView({ s, kept }) {
  const l = s.lesson;
  if (!l) return null;
  const fresh = l.rules_after.filter((r) => !l.rules_before.includes(r));
  return (
    <div className="scroller lessonview">
      <p className="quote">{l.diagnosis}</p>
      <h4>Changed its mind about who solves what</h4>
      <Shifts list={l.shifts} />
      <h4>{fresh.length ? "New clue rules it wrote for itself" : "Clue rules"}</h4>
      {fresh.length ? <ul className="rules">{fresh.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="soft">It kept the rules it had.</p>}
      <p className="soft">{kept ? "The next round started from these changes." : "Shown for interest. The trained creator stays as submitted, so visitors can't change it."}</p>
    </div>
  );
}

function FanView({ s, id }) {
  const fan = s.fans[id];
  const thinking = s.asking?.task === "think" && s.asking.persona === id;
  const [tab, setTab] = useState("ideas");
  const hasIdeas = fan?.ideas.length > 0;
  const showing = hasIdeas || thinking ? tab : "notes";
  const lastWord = s.last.kind === "guess" && s.last.persona === id ? s.last.word : null;
  const box = useFollow(`${id}${showing}${lastWord}`);
  if (!fan) return <div className="empty"><Icon name={id} /><p>{PERSONAS[id].name}</p><p className="soft">Reads full stories on {PERSONAS[id].reads}. Only headlines for the rest. Gives up after {PERSONAS[id].limit} misses in a row.</p></div>;
  const clues = Object.fromEntries(s.words.map((w) => [w.id, s.clues[w.answer]?.at(-1)?.clue]));
  return (
    <>
      <div className="patience" aria-label={`${fan.streak} of ${PERSONAS[id].limit} misses in a row`}>
        <span>Patience</span>{Array.from({ length: PERSONAS[id].limit }, (_, i) => <i key={i} className={i < fan.streak ? "gone" : ""} />)}
        {(hasIdeas || thinking) && (
          <span className="tabs">
            <button aria-pressed={tab === "ideas"} onClick={() => setTab("ideas")}>Guesses</button>
            <button aria-pressed={tab === "notes"} onClick={() => setTab("notes")}>Memory</button>
          </span>
        )}
      </div>
      {showing === "notes" ? (
        <ul className="scroller notes" ref={box}>{fan.notes.map((n, i) => <li key={n.title} style={{ "--n": i }}>{n.memory}</li>)}</ul>
      ) : (
        <ul className="scroller ideas" ref={box}>
          {s.words.map((w) => {
            const idea = fan.ideas.find((i) => i.word === w.id);
            const done = fan.guesses.find((g) => g.word === w.id);
            const state = done ? (done.right ? "right" : "wrong") : "";
            return (
              <li key={w.id} className={`${state} ${lastWord === w.id ? "now" : ""}`} data-now={lastWord === w.id ? "" : undefined}>
                <span className="id">{w.id}</span>
                <span className="clueline">{clues[w.id]}</span>
                <b>{done ? done.guess || "No idea" : idea ? idea.guess || "No idea" : (fan.known[w.id] || "_".repeat(w.answer.length)).replaceAll("_", "·")}</b>
                {idea && <span className="sure" style={{ "--v": (done ? done.confidence : idea.confidence) / 100 }}><i /></span>}
                <span className="say">{done ? <Icon name={done.right ? "check" : "cross"} /> : idea ? `${idea.confidence}%` : ""}</span>
                {!done && idea?.was && <em>Changed its mind, was {idea.was}</em>}
                {!done && idea?.guess && !idea.fits && <em>Doesn't fit the squares</em>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const CREATOR_TABS = [["news", "News"], ["words", "Words"], ["grid", "Grid"], ["clues", "Clues"], ["learn", "Lesson"]];

function Agents({ s, live, kept }) {
  const [creatorTab, setCreatorTab] = useState(null);
  const [fanTab, setFanTab] = useState(null);
  useEffect(() => { setCreatorTab(null); setFanTab(null); }, [s.stage]);
  const playing = isFan(s.stage);
  const ready = { news: s.articles.length, words: s.ideas.length, grid: s.search, clues: Object.keys(s.clues).length, learn: s.lesson };
  const natural = playing ? "clues" : s.stage || "news";
  const view = creatorTab || natural;
  const who = fanTab || s.fan || "sports_fan";
  return (
    <div className="agents">
      <section className={`agent creator ${s.stage && !playing ? "active" : ""}`} aria-label="Creator agent">
        <header><h3>Creator</h3>
          <div className="tabs">{CREATOR_TABS.map(([id, name]) => <button key={id} disabled={!ready[id]} aria-pressed={view === id} onClick={() => setCreatorTab(id)}>{name}</button>)}</div>
        </header>
        {s.asking?.agent === "creator" && <Thinking live={live} mark={s.asking} />}
        {view === "news" && <NewsView s={s} />}
        {view === "words" && <WordsView s={s} />}
        {view === "grid" && <GridView s={s} />}
        {view === "clues" && <CluesView s={s} />}
        {view === "learn" && <LessonView s={s} kept={kept} />}
      </section>

      <div className="centre">
        <div className={`link ${!s.stage ? "" : playing ? "right" : "left"}`} aria-hidden="true"><Infinity /></div>
        <Board s={s} />
        <p className="narration" aria-live="polite">{narrate(s, NAMES)}</p>
      </div>

      <section className={`agent player ${playing ? "active" : ""}`} aria-label="Player agent">
        <header><h3>Player</h3>
          <div className="tabs fans">{Object.entries(PERSONAS).map(([id, p]) => (
            <button key={id} aria-pressed={who === id} aria-label={`${p.name}${s.fans[id] ? `, ${s.fans[id].solved} of 8` : ""}`} title={p.name} onClick={() => setFanTab(id)}>
              <Icon name={id} /><b className={s.fans[id]?.done && [5, 6].includes(s.fans[id].solved) ? "target" : ""}>{s.fans[id] ? s.fans[id].solved : "–"}</b>
            </button>))}</div>
        </header>
        {s.fans[who] && <p className="fanname">{PERSONAS[who].name}</p>}
        {s.asking?.agent === "player" && s.asking.persona === who && <Thinking live={live} mark={s.asking} />}
        <FanView s={s} id={who} />
      </section>
    </div>
  );
}

function NewRun({ live, onLive }) {
  const { info, error, busy, waking, connect } = live;
  const [date, setDate] = useState("");
  const picked = date || info?.days.find((d) => !d.ready)?.date || info?.days[0]?.date || "";
  const ready = info?.days.find((d) => d.date === picked)?.ready;
  if (!LIVE) return <p className="soft">Live runs are switched off on this copy of the site.</p>;
  return (
    <div className="newrun">
      <label htmlFor="day">News day</label>
      <select id="day" value={picked} disabled={!info || busy} onChange={(e) => setDate(e.target.value)}>
        {info ? info.days.map((d) => <option key={d.date} value={d.date}>{niceDate(d.date, { weekday: "short", day: "numeric", month: "short" })}{d.ready ? ", already made" : ""}</option>) : <option>Connecting…</option>}
      </select>
      <button className="btn" disabled={!info || busy || (!ready && !info.left_for_you)} onClick={() => onLive(picked)}>{busy ? "Agents at work" : ready ? "Open this run" : "Start the agents"}</button>
      {error ? <p className="error" role="alert">{error} {!info && <button className="text" onClick={connect}>Try again</button>}</p>
        : waking ? <p className="soft" role="status">Waking the server up. This can take a minute.</p>
          : info && <p className="soft">{info.left_for_you} new {info.left_for_you === 1 ? "run" : "runs"} left for you today</p>}
    </div>
  );
}

const label = (id) => (id.startsWith("final") ? `Final ${id.slice(-1)}` : id.startsWith("round") ? `Round ${id.slice(-1)}` : "Live run");

export default function Studio({ puzzles, chosen, recordings, live, liveOn, onPick, onLive, loadError }) {
  const puzzle = puzzles.find((p) => p.puzzle_id === chosen) || puzzles[0];
  const events = liveOn ? live.run.events : recordings[puzzle.puzzle_id];
  const id = liveOn ? `live-${live.run.date}` : puzzle.puzzle_id;
  const date = liveOn ? live.run.date : puzzle.news_date;
  return (
    <div className="studio">
      <div className="runbar">
        <div><h1>{niceDate(date, { weekday: "long", day: "numeric", month: "long" })}</h1>
          <p className="mode">{liveOn ? <><i className="beat" />{live.run.status === "done" ? "Live run, just finished" : "Live, as it happens"}</> : "Recorded run, every step as it really happened"}</p></div>
        <NewRun live={live} onLive={onLive} />
      </div>
      <nav className="runs" aria-label="Runs">
        {live.run && <button aria-pressed={liveOn || puzzle.news_date === live.run.date} onClick={() => onPick("live")}><i className="beat" />Live<small>{niceDate(live.run.date)}</small></button>}
        {puzzles.filter((p) => p.news_date !== live.run?.date).map((p) => <button key={p.puzzle_id} aria-pressed={!liveOn && p === puzzle} onClick={() => onPick(p.puzzle_id)}>{label(p.puzzle_id)}<small>{niceDate(p.news_date)}</small></button>)}
      </nav>
      {liveOn && live.run.lost && <p className="banner" role="status">Lost touch with the server. Checking whether this run was finished.</p>}
      {liveOn && live.run.status === "queued" && <p className="banner" role="status">Waiting for {live.run.ahead} other {live.run.ahead === 1 ? "run" : "runs"} to finish.</p>}
      {events ? (events.length || liveOn ? <Show key={id} id={id} events={events} live={liveOn && live.run.status !== "done"} wasLive={liveOn} kept={id.startsWith("round")} />
        : <p className="banner">This puzzle was made before runs were recorded. <a href={`#/play/${id}`}>You can still play it.</a></p>)
        : <p className="banner">{loadError ? "This recording did not load. Please pick it again." : "Loading the recording…"}</p>}
    </div>
  );
}

function Show({ id, events, live, wasLive, kept }) {
  const p = usePlayback(events, live, true);
  const s = useMemo(() => at(events, p.count), [events, p.count]);
  const starts = stageStarts(events);
  const jump = (n) => { p.setCount(n); p.setPlaying(true); };
  const catching = wasLive && !live && !p.ended;
  return (
    <>
      <Agents s={s} live={live} kept={kept} />
      <div className="transport">
        {!live && <button className="round" aria-label={p.playing ? "Pause" : p.ended ? "Watch again" : "Play"} onClick={() => (p.ended ? jump(0) : p.setPlaying((x) => !x))}><Icon name={p.playing ? "pause" : p.ended ? "again" : "play"} /></button>}
        <div className="steps" role="group" aria-label="Jump to a step">
          {STAGES.map(([stage, name], i) => {
            const from = starts.find(([x]) => x === stage)?.[1];
            const to = starts.find(([x]) => x === STAGES[i + 1]?.[0])?.[1] ?? events.length + 1;
            const fill = !from || p.count < from ? 0 : Math.min(1, (p.count - from + 1) / Math.max(1, to - from));
            if (!from && !live) return null;
            return <button key={stage} disabled={!from || live} className={s.stage === stage ? "now" : ""} onClick={() => jump(from)}><span className="rail"><i style={{ width: pct(fill) }} /></span>{name}</button>;
          })}
        </div>
        {!live && <button className="round text" aria-label={`Speed ${p.speed} times`} onClick={() => p.setSpeed(p.speed === 4 ? 1 : p.speed * 2)}>{p.speed}×</button>}
        {!live && !catching && p.ended && <a className="btn" href={`#/play/${id}`}>Play this puzzle</a>}
      </div>
    </>
  );
}
