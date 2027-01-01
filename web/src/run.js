// Turns the agents' real events into what the screen shows. Pure, so any moment of a run can be shown again.
import { cellsOf } from "./puzzle.js";

export const STAGES = [
  ["news", "News"], ["words", "Words"], ["grid", "Grid"], ["clues", "Clues"],
  ["sports_fan", "Sports fan"], ["entertainment_fan", "Entertainment fan"], ["current_affairs_fan", "Current affairs fan"],
  ["learn", "Lesson"],
];
export const isFan = (stage) => stage?.endsWith("_fan");

const freshFan = () => ({ notes: [], ideas: [], known: {}, letters: {}, guesses: [], solved: 0, streak: 0, looks: 0, done: false, gaveUp: false });

export const start = () => ({
  stage: "", asking: null, date: "", articles: [], ideas: [], search: null, rows: null, words: [], forecast: null,
  clues: {}, fan: null, fans: {}, lesson: null, last: { kind: "" },
});

export function step(state, event) {
  const s = { ...state, last: event, asking: event.kind === "asking" ? event : null };
  const fan = (change) => {
    const now = s.fans[event.persona] || freshFan();
    s.fans = { ...s.fans, [event.persona]: { ...now, ...change(now) } };
  };
  switch (event.kind) {
    case "stage":
      s.stage = event.stage;
      if (isFan(event.stage)) { s.fan = event.stage; s.fans = { ...s.fans, [event.stage]: freshFan() }; }
      break;
    case "news": s.articles = event.articles; s.date = event.date; break;
    case "words": s.ideas = [...s.ideas, ...event.ideas.map((i) => ({ ...i, topic: event.topic }))]; break;
    case "searching": s.search = { ...event }; break;
    case "grid": s.search = { ...event }; s.rows = event.rows; break;
    case "chosen": s.rows = event.rows; s.words = event.words; s.forecast = event.forecast; break;
    case "clue":
      s.clues = { ...s.clues, [event.answer]: [...(s.clues[event.answer] || []), { clue: event.clue, state: "checking", problem: "" }] };
      break;
    case "verdict": {
      const drafts = s.clues[event.answer] || [];
      s.clues = { ...s.clues, [event.answer]: drafts.map((d, i) => (i === drafts.length - 1
        ? { ...d, state: event.ok ? "ok" : "rejected", problem: event.problem, by: event.by } : d)) };
      break;
    }
    case "asking": if (event.task === "think") fan((f) => ({ known: event.known, looks: f.looks + 1 })); break;
    case "memory": fan(() => ({ notes: event.notes })); break;
    case "ideas":
      fan((f) => ({ ideas: [...f.ideas.filter((o) => !event.ideas.some((n) => n.word === o.word)), ...event.ideas.map((n) => {
        const old = f.ideas.find((o) => o.word === n.word);
        return { ...n, was: old && old.guess !== n.guess ? old.guess || "no idea" : "" };
      })] }));
      break;
    case "guess":
      fan((f) => {
        const word = s.words.find((w) => w.id === event.word);
        const letters = { ...f.letters };
        if (event.right && word) cellsOf(word).forEach((k, i) => { letters[k] = word.answer[i]; });
        return { letters, guesses: [...f.guesses, event], solved: event.solved, streak: event.streak };
      });
      break;
    case "finished": fan(() => ({ done: true, gaveUp: event.gave_up, solved: event.solved })); break;
    case "learned": s.lesson = event; break;
    default:
  }
  return s;
}

export const at = (events, count) => events.slice(0, count).reduce(step, start());

// How long each event stays on screen, in milliseconds. Order and content are always the real ones.
const HOLD = { stage: 350, news: 2600, asking: 900, words: 1500, searching: 260, grid: 380, chosen: 3000, clue: 420, verdict: 420, memory: 3200, ideas: 2400, guess: 1150, finished: 1500, learned: 400 };
export const hold = (event) => (event.kind === "verdict" && !event.ok ? 1900 : HOLD[event.kind] ?? 500);

export const stageStarts = (events) => events.flatMap((e, i) => (e.kind === "stage" ? [[e.stage, i + 1]] : []));

const TOPIC = { sports: "sport", entertainment: "entertainment", current_affairs: "current affairs" };
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const stories = (n) => `${n} ${n === 1 ? "story" : "stories"}`;

// One plain sentence on what is happening right now.
export function narrate(s, names) {
  const e = s.last;
  if (!e.kind) return "Ready when you are.";
  const who = names[e.persona] || "";
  switch (e.kind) {
    case "stage":
      return { news: "The creator opens the day's news.", words: "The creator looks for good answers.", grid: "Now to make the words fit together.",
        clues: "The grid is set. Time to write clues.", learn: "All three have played. The creator studies the results." }[e.stage] || `The ${names[e.stage].toLowerCase()} sits down to play.`;
    case "news": return `${stories(e.articles.length)} to work with.`;
    case "asking":
      if (e.task === "words") return `Reading the ${TOPIC[e.topic]} stories for words worth using.`;
      if (e.task === "clues") return e.attempt === 1 ? "Writing a clue for every answer." : `Rewriting ${many(e.answers.length, "rejected clue")}.`;
      if (e.task === "review") return `Checking ${many(e.answers.length, "clue")} against the real stories.`;
      if (e.task === "lesson") return "Working out what was too easy, too hard or unfair.";
      if (e.task === "read") return `The ${who.toLowerCase()} reads ${stories(e.full)} in full and skims ${e.headlines} headlines.`;
      return s.fans[e.persona]?.looks > 1 ? `New letters. The ${who.toLowerCase()} looks again at ${many(e.words.length, "word")}.` : `The ${who.toLowerCase()} reads all the clues.`;
    case "words": {
      const out = e.ideas.filter((i) => i.dropped).length;
      return `${many(e.ideas.length - out, "word")} kept from ${TOPIC[e.topic]}${out ? `, ${out} thrown out` : ""}.`;
    }
    case "searching": case "grid": return `${e.tried.toLocaleString("en-GB")} grids tried. ${e.valid} ${e.valid === 1 ? "works" : "work"} so far.`;
    case "chosen": return `Best of ${e.valid} working grids.`;
    case "clue": return `${e.answer}: “${e.clue}”`;
    case "verdict": return e.ok ? `The clue for ${e.answer} passes.` : `The clue for ${e.answer} is rejected.`;
    case "memory": return `This is all the ${who.toLowerCase()} will remember.`;
    case "ideas": return `${many(e.ideas.filter((i) => i.fits).length, "idea")} that could fit. Surest first.`;
    case "guess":
      if (!e.guess) return `${e.word}: no idea, so it's a miss.`;
      return `${e.word}: ${e.guess}, ${e.confidence}% sure. ${e.right ? "Right." : "Wrong."}`;
    case "finished": return e.gave_up ? `Too many misses in a row. The ${who.toLowerCase()} gives up with ${e.solved} of 8.` : `The ${who.toLowerCase()} finishes with ${e.solved} of 8.`;
    case "learned": return "Lesson learned.";
    default: return "";
  }
}
