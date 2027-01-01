import { useEffect, useRef, useState } from "react";
import { niceDate } from "./puzzle.js";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const STAGES = [
  ["news", "Reading the day's news"],
  ["words", "Picking answers from the stories"],
  ["grid", "Fitting 8 words into the grid"],
  ["clues", "Writing and checking clues"],
  ["sports_fan", "Sports fan is playing"],
  ["entertainment_fan", "Entertainment fan is playing"],
  ["current_affairs_fan", "Current affairs fan is playing"],
];

async function call(path, options) {
  const response = await fetch(API + path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.");
  return body;
}

const ask = (day) => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: day }) });

const RESCUE_TRIES = 36; // every 5 seconds, so 3 minutes

export default function Generate({ onPuzzle }) {
  const [info, setInfo] = useState(null);
  const [date, setDate] = useState("");
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [waking, setWaking] = useState(false);
  const [lost, setLost] = useState(false);
  const timer = useRef();

  const connect = async () => {
    setError("");
    const slow = setTimeout(() => setWaking(true), 2500);
    try {
      const found = await call("/api/days");
      setInfo(found);
      setDate((d) => d || found.days[0]?.date || "");
    } catch {
      setError("The live generator is not reachable right now. The saved puzzles above still work.");
    } finally {
      clearTimeout(slow);
      setWaking(false);
    }
  };
  useEffect(() => { if (API) connect(); return () => clearTimeout(timer.current); }, []);

  // A server restart forgets the job, but the puzzle may still be finished and saved. Wait for it before giving up.
  const rescue = (day, message, tries = 0) => {
    timer.current = setTimeout(async () => {
      try {
        const found = await call("/api/days");
        setInfo(found);
        if (found.days.some((d) => d.date === day && d.ready)) {
          const made = await call("/api/puzzles", ask(day));
          setLost(false);
          setJob(made);
          if (made.status === "done") onPuzzle(made.puzzle);
          else follow(made.id, day);
          return;
        }
      } catch { /* still restarting */ }
      if (tries < RESCUE_TRIES) rescue(day, message, tries + 1);
      else { setLost(false); setJob(null); setError(message); }
    }, 5000);
  };

  const follow = (id, day, misses = 0) => {
    timer.current = setTimeout(async () => {
      try {
        const next = await call(`/api/jobs/${id}`);
        setJob(next);
        if (next.status === "done") { onPuzzle(next.puzzle); connect(); }
        else if (next.status === "failed") { await connect(); setError(next.message); }
        else follow(id, day);
      } catch (e) {
        if (misses < 4) follow(id, day, misses + 1);
        else { setLost(true); rescue(day, e.message); }
      }
    }, 1500);
  };

  const start = async () => {
    setError("");
    try {
      const made = await call("/api/puzzles", ask(date));
      setJob(made);
      if (made.status === "done") onPuzzle(made.puzzle);
      else follow(made.id, date);
    } catch (e) { setError(e.message); }
  };

  if (!API) return <p className="notice">Live generation is switched off on this copy of the site. The saved puzzles above all work.</p>;
  const busy = job && (job.status === "queued" || job.status === "running");
  const at = STAGES.findIndex(([id]) => id === job?.stage);
  const chosen = info?.days.find((d) => d.date === date);
  return (
    <div className="maker">
      <div className="makerform">
        <label htmlFor="day">News day</label>
        <select id="day" value={date} disabled={!info || busy} onChange={(e) => { setDate(e.target.value); setJob(null); setError(""); }}>
          {info ? info.days.map((d) => (
            <option key={d.date} value={d.date}>{niceDate(d.date, { weekday: "short", day: "numeric", month: "short" })}{d.ready ? " (ready to play)" : ""}</option>
          )) : <option>Connecting…</option>}
        </select>
        <button className="btn" disabled={!info || busy} onClick={start}>{busy ? "Working on it…" : chosen?.ready ? "Open this puzzle" : "Make a puzzle"}</button>
        {info && <p className="fine">{info.left_for_you} new {info.left_for_you === 1 ? "puzzle" : "puzzles"} left for you today, {info.left_today} for everyone.</p>}
        {waking && <p className="fine" role="status">Waking the server up. This can take a minute.</p>}
        {lost && <p className="fine" role="status">Lost touch with the server. Checking whether your puzzle was finished.</p>}
        {error && <p className="error" role="alert">{error} {!info && <button className="link" onClick={connect}>Try again</button>}</p>}
      </div>
      <ol className="steps" aria-live="polite">
        {STAGES.map(([id, label], i) => (
          <li key={id} className={job?.status === "done" || (busy && i < at) ? "done" : busy && i === at ? "on" : ""}>{label}</li>
        ))}
        {job?.status === "queued" && <li className="wait">Waiting for {job.ahead} other {job.ahead === 1 ? "puzzle" : "puzzles"} to finish</li>}
      </ol>
    </div>
  );
}
