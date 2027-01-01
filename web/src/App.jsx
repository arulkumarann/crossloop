import { useEffect, useState } from "react";
import Crossword from "./Crossword.jsx";
import Generate from "./Generate.jsx";
import { Infinity, Wordmark } from "./Logo.jsx";
import Replay from "./Replay.jsx";
import { Comparison, Rounds } from "./Results.jsx";
import { niceDate } from "./puzzle.js";

// Decorative only, so the front page never gives away a real puzzle.
const HERO = ["T#####W##", "R#####I##", "ALBUM#C##", "I#U#E#K#M", "L#D#D#E#E", "E#G#ACTOR", "R#E#L###G", "##T#####E", "###SINGER"].join("");

function HeroBoard() {
  let n = 0;
  return (
    <div className="heroboard" aria-hidden="true">
      <div className="slab">
        {[...HERO].map((letter, i) => (letter === "#" ? <span key={i} className="well" />
          : <span key={i} className={`block b${(i * 7) % 4}`} style={{ "--n": n++ }}><b>{letter}</b></span>))}
      </div>
    </div>
  );
}

const STEPS = [
  ["Read", "Takes one day of Guardian news: sport, entertainment and current affairs."],
  ["Create", "Picks 8 words that really appear in the stories, fits them into a 9×9 grid and writes the clues."],
  ["Play", "Three AI fans try it from memory. Each has read different stories, and none sees the answers."],
  ["Learn", "Studies who solved what, then changes its word choice, difficulty and clue rules by itself."],
];

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [made, setMade] = useState([]);
  const [pick, setPick] = useState(0);

  const load = () => {
    setFailed(false);
    fetch("/data/site.json").then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  };
  useEffect(load, []);

  if (!data) return <main className="loading"><Wordmark />{failed && <p>The puzzles did not load. <button className="link" onClick={load}>Try again</button></p>}</main>;

  const puzzles = [...made, ...data.puzzles];
  const puzzle = puzzles[Math.min(pick, puzzles.length - 1)];
  const label = (p) => (p.puzzle_id.startsWith("final") ? `Final ${p.puzzle_id.slice(-1)}` : p.puzzle_id.startsWith("round") ? `Round ${p.puzzle_id.slice(-1)}` : "New");
  const show = (fresh) => {
    setMade((list) => [fresh, ...list.filter((p) => p.news_date !== fresh.news_date)]);
    setPick(0);
    document.getElementById("play")?.scrollIntoView();
  };

  return (
    <>
      <header className="nav">
        <a href="#top" className="home"><Wordmark /></a>
        <nav aria-label="Sections">
          <a href="#play">Play</a><a href="#watch">Watch</a><a href="#learning">Learning</a><a href="#make">Make one</a>
        </nav>
        <a className="btn small navbtn" href="#play">Play now</a>
      </header>
      <main id="top">
        <section className="hero">
          <div>
            <h1><Wordmark /></h1>
            <p className="tag">The news crossword that learns from every miss.</p>
            <p className="lead">One AI agent turns a day's news into a 9×9 puzzle. Three AI fans play it. The creator studies where they got stuck, then makes the next one better.</p>
            <div className="ctas">
              <a className="btn big" href="#play">Play a puzzle</a>
              <a className="btn big pale" href="#watch">Watch the agents</a>
            </div>
          </div>
          <HeroBoard />
        </section>

        <section id="play" className="green">
          <div className="head">
            <h2>Play it yourself</h2>
            <div className="picker" role="group" aria-label="Choose a puzzle">
              {puzzles.map((p, i) => (
                <button key={p.puzzle_id + p.news_date} className={p === puzzle ? "on" : ""} aria-pressed={p === puzzle} onClick={() => setPick(i)}>
                  {niceDate(p.news_date)}<small>{label(p)}</small>
                </button>
              ))}
            </div>
          </div>
          <Crossword key={puzzle.puzzle_id + puzzle.news_date} puzzle={puzzle} />
        </section>

        <section id="watch">
          <div className="head"><h2>Watch the agents play it</h2><p>A replay of how each fan really played the {niceDate(puzzle.news_date)} puzzle. It shows answers, so play first.</p></div>
          <Replay key={puzzle.puzzle_id + puzzle.news_date} puzzle={puzzle} />
        </section>

        <section id="learning" className="cream">
          <div className="head"><h2>How it learns</h2><p>A good puzzle is one where every fan solves 5 or 6 of the 8 words.</p></div>
          <ol className="loop">{STEPS.map(([name, text]) => <li key={name}><h3>{name}</h3><p>{text}</p></li>)}</ol>
          <p className="again"><Infinity /> Then it starts again with the next day's news. Nobody steps in between rounds.</p>
          <h3 className="sub">Five rounds, five days of news</h3>
          <Rounds log={data.log} />
          {data.comparison && <><h3 className="sub">Did it really improve?</h3><Comparison data={data.comparison} /></>}
        </section>

        <section id="make" className="orange">
          <div className="head"><h2>Make a new one</h2><p>Pick a recent day and the trained creator will build a puzzle from its news while you watch.</p></div>
          <Generate onPuzzle={show} />
        </section>
      </main>
      <footer>
        <Wordmark />
        <p>News from <a href="https://open-platform.theguardian.com/" target="_blank" rel="noreferrer">The Guardian Open Platform</a>. Clues are written by AI and can contain mistakes.</p>
        <p><a href="https://github.com/arulkumarann/crossloop" target="_blank" rel="noreferrer">Code on GitHub</a></p>
      </footer>
    </>
  );
}
