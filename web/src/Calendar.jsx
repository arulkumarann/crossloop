import { useEffect, useRef, useState } from "react";
import { Icon } from "./Bits.jsx";
import { month, niceDate, nextMonth } from "./puzzle.js";

const LONG = { weekday: "long", day: "numeric", month: "long" };

// `days` maps each date that can be picked to true when its puzzle already exists.
export function Calendar({ days, value, onPick, disabled }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(value.slice(0, 7));
  const box = useRef();
  const trigger = useRef();
  const dates = Object.keys(days).sort();
  const first = dates[0]?.slice(0, 7), last = dates.at(-1)?.slice(0, 7);
  const close = () => { setOpen(false); trigger.current.focus(); };

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    (box.current.querySelector("[aria-pressed=true]") || box.current.querySelector(".dates button:not(:disabled)"))?.focus({ preventScroll: true });
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const keys = (e) => {
    if (e.key === "Escape" && open) { close(); return; }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by || !e.target.dataset.date) return;
    e.preventDefault();
    const all = [...box.current.querySelectorAll("[data-date]")];
    const to = all[all.indexOf(e.target) + by];
    if (to && !to.disabled) to.focus();
  };

  return (
    <div className="calendar" ref={box} onKeyDown={keys}>
      <button ref={trigger} className="picked" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={`News day: ${niceDate(value, LONG)}`}
        onClick={() => { setShown(value.slice(0, 7)); setOpen(!open); }}>
        <Icon name="calendar" />{niceDate(value, { weekday: "short", day: "numeric", month: "short" })}
      </button>
      {open && (
        <div className="month" role="dialog" aria-label="Pick a news day">
          <header>
            <button aria-label="Previous month" disabled={shown <= first} onClick={() => setShown(nextMonth(shown, -1))}><Icon name="left" /></button>
            <h3 aria-live="polite">{niceDate(`${shown}-01`, { month: "long", year: "numeric" })}</h3>
            <button aria-label="Next month" disabled={shown >= last} onClick={() => setShown(nextMonth(shown, 1))}><Icon name="right" /></button>
          </header>
          <div className="week" aria-hidden="true">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
          <div className="dates" key={shown}>
            {month(shown).map((date, i) => (date ? (
              <button key={date} data-date={date} disabled={!(date in days)} aria-pressed={date === value} className={days[date] ? "made" : ""}
                aria-label={`${niceDate(date, LONG)}${days[date] ? ", already made" : ""}`} onClick={() => { onPick(date); close(); }}>{Number(date.slice(8))}</button>
            ) : <span key={i} />))}
          </div>
          <p className="soft"><i />Already made, opens straight away</p>
        </div>
      )}
    </div>
  );
}
