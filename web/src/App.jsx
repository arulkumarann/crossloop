import { useCallback, useEffect, useState } from "react";
import { Icon, Wordmark } from "./Bits.jsx";
import Crossword from "./Crossword.jsx";
import Learning from "./Learning.jsx";
import Orbit from "./Orbit.jsx";
import Studio from "./Studio.jsx";
import { useLive } from "./live.js";
import { niceDate } from "./puzzle.js";

const route = () => { const [, page = "", id = ""] = location.hash.split("/"); return { page: ["agents", "play", "learning"].includes(page) ? page : "home", id }; };
const label = (id) => (id.startsWith("final") ? `Final ${id.slice(-1)}` : id.startsWith("round") ? `Round ${id.slice(-1)}` : "Live run");

function Home({ summary }) {
  return (
    <>
      <section className="hero">
        <Orbit />
        <div>
          <h1>A news crossword that learns how hard to be</h1>
          <p>One AI agent makes the puzzle. Another plays it as three different fans. Every miss changes the next one.</p>
          <div className="ctas"><a className="btn" href="#/agents">Watch the agents</a><a className="btn quiet" href="#/play">Play a puzzle</a></div>
        </div>
      </section>
      <section className="pair">
        <div><h2>The creator</h2><p>Reads a day of Guardian news, picks words, tries 1,500 grids and writes the clues. It fact-checks itself and rewrites what fails.</p></div>
        <div><h2>The player</h2><p>Plays as a sports fan, an entertainment fan and a current affairs fan. Each remembers different stories, and none ever sees the answers.</p></div>
        <div><h2>The loop</h2><p>The creator studies every guess and changes how it works. Scores on target went from {Math.round(summary.original.on_target * 100)}% to {Math.round(summary.learned.on_target * 100)}% on days it had never seen. <a href="#/learning">See what it learned</a></p></div>
      </section>
    </>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [made, setMade] = useState([]);
  const [recordings, setRecordings] = useState({});
  const [loadError, setLoadError] = useState(false);
  const [at, setAt] = useState(route);

  const load = useCallback(() => {
    setFailed(false);
    fetch("/data/site.json").then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const change = () => { setAt(route()); scrollTo(0, 0); };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);

  const live = useLive(({ puzzle, events, watched }) => {
    setRecordings((r) => ({ ...r, [puzzle.puzzle_id]: events }));
    setMade((list) => [puzzle, ...list.filter((p) => p.puzzle_id !== puzzle.puzzle_id)]);
    if (!watched) location.hash = `#/agents/${puzzle.puzzle_id}`;
  });

  const puzzles = data ? [...made.filter((m) => !data.puzzles.some((p) => p.puzzle_id === m.puzzle_id)), ...data.puzzles] : [];
  const liveOn = at.id === "live" && Boolean(live.run);
  const current = puzzles.find((p) => p.puzzle_id === at.id) || puzzles.find((p) => p.puzzle_id.startsWith("final")) || puzzles[0];
  const need = at.page === "agents" && !liveOn && current && !recordings[current.puzzle_id] ? current.puzzle_id : "";
  useEffect(() => {
    if (!need) return;
    setLoadError(false);
    fetch(`/data/runs/${need}.json`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((events) => setRecordings((r) => ({ ...r, [need]: events }))).catch(() => setLoadError(true));
  }, [need]);

  if (!data) return <main className="loading"><Wordmark />{failed && <p>The puzzles did not load. <button className="text" onClick={load}>Try again</button></p>}</main>;
  const startLive = (date) => {
    const saved = puzzles.find((p) => p.news_date === date);
    if (saved) { location.hash = `#/agents/${saved.puzzle_id}`; return; }
    live.begin(date); if (!live.info.days.find((d) => d.date === date)?.ready) location.hash = "#/agents/live";
  };

  return (
    <>
      <header className="nav">
        <a href="#/" className="home"><Wordmark /></a>
        <nav aria-label="Main">{[["agents", "Agents"], ["play", "Play"], ["learning", "Learning"]].map(([id, name]) => <a key={id} href={`#/${id}`} aria-current={at.page === id ? "page" : undefined}>{name}{id === "agents" && live.busy && <i className="beat" />}</a>)}
          <a className="github" href="https://github.com/arulkumarann/crossloop" target="_blank" rel="noreferrer" aria-label="Code on GitHub" title="Code on GitHub"><Icon name="github" /></a></nav>
      </header>
      <main key={at.page} className={`page on-${at.page}`}>
        {at.page === "home" && <Home summary={data.comparison.summary} />}
        {at.page === "agents" && <Studio puzzles={puzzles} chosen={current.puzzle_id} recordings={recordings} live={live} liveOn={liveOn} loadError={loadError}
          onPick={(id) => { location.hash = `#/agents/${id}`; }} onLive={startLive} />}
        {at.page === "play" && (
          <>
            <div className="runbar"><h1>{niceDate(current.news_date, { weekday: "long", day: "numeric", month: "long" })}</h1></div>
            <nav className="runs" aria-label="Puzzles">{puzzles.map((p) => <button key={p.puzzle_id} aria-pressed={p === current} onClick={() => { location.hash = `#/play/${p.puzzle_id}`; }}>{label(p.puzzle_id)}<small>{niceDate(p.news_date)}</small></button>)}</nav>
            <Crossword key={current.puzzle_id} puzzle={current} />
          </>
        )}
        {at.page === "learning" && <Learning log={data.log} comparison={data.comparison} />}
      </main>
      <footer>
        <p>News from <a href="https://open-platform.theguardian.com/" target="_blank" rel="noreferrer">The Guardian Open Platform</a></p>
        <a className="by" href="https://arulkumaran.me" target="_blank" rel="noreferrer">Built by Arul</a>
      </footer>
    </>
  );
}
