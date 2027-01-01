// Follows one live run on the server. Events arrive as the agents produce them.
import { useCallback, useEffect, useRef, useState } from "react";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const LIVE = Boolean(API);
const POLL = 800;
const RESCUE_TRIES = 36; // every 5 seconds, so 3 minutes

async function call(path, options) {
  const response = await fetch(API + path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.");
  return body;
}
const KEY = "crossloop:live"; // lets a refreshed page pick up the run it was watching
const remember = (job) => { try { if (job) sessionStorage.setItem(KEY, JSON.stringify(job)); else sessionStorage.removeItem(KEY); } catch { /* private mode */ } };
const remembered = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
const ask = (date) => call("/api/puzzles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date }) });

export function useLive(onDone) {
  const [info, setInfo] = useState(null);
  const [run, setRun] = useState(null); // { date, events, status, ahead, lost }
  const [error, setError] = useState("");
  const [waking, setWaking] = useState(false);
  const timer = useRef();
  const done = useRef(onDone);
  done.current = onDone;

  const connect = useCallback(async () => {
    const slow = setTimeout(() => setWaking(true), 2500);
    try { setInfo(await call("/api/days")); setError(""); } catch {
      setError("The live server isn't reachable right now. The recorded runs still work.");
    } finally { clearTimeout(slow); setWaking(false); }
  }, []);

  const finish = (date, puzzle, events, watched) => {
    remember(null);
    setRun((r) => ({ ...r, date, events, status: "done", lost: false }));
    done.current({ puzzle, events, watched });
    connect();
  };
  const fail = (message) => { remember(null); setRun(null); connect().then(() => setError(message)); };

  // A server restart forgets the job, but the run may still be finished and saved. Wait for it before giving up.
  const rescue = (date, message, tries = 0) => {
    timer.current = setTimeout(async () => {
      try {
        const found = await call("/api/days");
        if (found.days.some((d) => d.date === date && d.ready)) {
          const saved = await ask(date);
          finish(date, saved.puzzle, saved.events || [], true);
          return;
        }
      } catch { /* still restarting */ }
      if (tries < RESCUE_TRIES) rescue(date, message, tries + 1);
      else fail(message);
    }, 5000);
  };

  const follow = (id, date, events, misses = 0) => {
    timer.current = setTimeout(async () => {
      let next;
      try { next = await call(`/api/jobs/${id}?after=${events.length}`); } catch (e) {
        if (misses < 4) follow(id, date, events, misses + 1);
        else { setRun((r) => ({ ...r, lost: true })); rescue(date, e.message); }
        return;
      }
      const all = next.events.length ? [...events, ...next.events] : events;
      if (next.status === "done") finish(date, next.puzzle, all, true);
      else if (next.status === "failed") fail(next.message);
      else { setRun({ date, events: all, status: next.status, ahead: next.ahead, lost: false }); follow(id, date, all); }
    }, POLL);
  };

  const begin = async (date) => {
    setError("");
    clearTimeout(timer.current);
    try {
      const made = await ask(date);
      if (made.status === "done") { done.current({ puzzle: made.puzzle, events: made.events || [], watched: false }); return; }
      setRun({ date, events: made.events, status: made.status, ahead: made.ahead, lost: false });
      remember({ id: made.id, date });
      follow(made.id, date, made.events);
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!LIVE) return undefined;
    connect();
    const job = remembered();
    if (job) {
      call(`/api/jobs/${job.id}`).then((now) => {
        setRun({ date: job.date, events: now.events, status: now.status, ahead: now.ahead, lost: false });
        follow(job.id, job.date, now.events);
      }).catch(() => remember(null));
    }
    return () => clearTimeout(timer.current);
  }, []);

  return { info, run, error, waking, connect, begin, busy: Boolean(run) && run.status !== "done" };
}
