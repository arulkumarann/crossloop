import { useEffect, useRef } from "react";

// A strip of crossword twisted into the loop the two agents run. Decorative: it spells no real answers.
const LINES = ["NEWS#CLUE#GUESS#LEARN#", "#READ#WRITE##PLAY#MISS", "LOOP##ACROSS#DOWN#TRY#", "#THINK#SOLVE#AGAIN###A", "WORD#GRID##STORY#HINT#"];
const STEPS = 176;

export default function Orbit() {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame, width, height, ratio, seen = true;
    const size = () => {
      ratio = Math.min(devicePixelRatio || 1, 2);
      width = canvas.clientWidth; height = canvas.clientHeight;
      canvas.width = width * ratio; canvas.height = height * ratio;
      if (still) draw(5200);
    };
    const point = (t, a) => { const d = 1 + Math.sin(t) ** 2; return [a * Math.cos(t) / d, a * 1.08 * Math.sin(t) * Math.cos(t) / d]; };
    const order = Array.from({ length: STEPS }, (_, i) => i);
    function draw(now) {
      const wide = width > 760, a = wide ? Math.min(width * 0.4, height * 0.78) : width * 0.52;
      const middle = width * (wide ? 0.57 : 0.5), centre = height * (wide ? 0.4 : 0.36);
      const drift = now / 52000, light = (now / 7600 % 1) * Math.PI * 2;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, width, height);
      c.textAlign = "center"; c.textBaseline = "middle";
      const at = order.map((i) => ((i / STEPS + drift) % 1) * Math.PI * 2);
      const depth = (t) => -Math.sin(t); // the strip that reads left to right passes in front
      for (const i of [...order].sort((x, y) => depth(at[x]) - depth(at[y]))) {
        const t = at[i], near = (depth(t) + 1) / 2;
        const [x, y] = point(t, a), [x2, y2] = point(t + 0.01, a);
        const angle = Math.atan2(y2 - y, x2 - x), long = Math.hypot(x2 - x, y2 - y) / 0.01 * (Math.PI * 2 / STEPS);
        const turn = 0.62 + 0.38 * Math.cos(t * 2 + 0.5), cell = a * 0.052 * (0.72 + 0.42 * near);
        let gap = Math.abs(t - light); gap = Math.min(gap, Math.PI * 2 - gap);
        const glow = Math.exp(-gap * gap * 7);
        for (let lane = 0; lane < 5; lane++) {
          const letter = LINES[lane][i % 22], off = (lane - 2) * cell * turn;
          c.save();
          c.translate(middle + x - Math.sin(angle) * off, centre + y + Math.cos(angle) * off);
          c.rotate(angle);
          const w = long * 0.93, h = cell * turn * 0.91;
          if (letter === "#") {
            c.fillStyle = `rgba(${34 + 190 * glow},${27 + 20 * glow},${26 + 14 * glow},${0.55 + 0.4 * near})`;
            c.fillRect(-w / 2, -h / 2, w, h);
          } else {
            const shade = 0.2 + 0.62 * near * turn + 0.18 * glow;
            c.fillStyle = `rgb(${240 * shade + 20 * glow},${(232 - 150 * glow) * shade},${(223 - 160 * glow) * shade})`;
            c.fillRect(-w / 2, -h / 2, w, h);
            c.scale(1, turn);
            c.fillStyle = "#120d0c"; c.font = `600 ${cell * 0.62}px "Instrument Sans", sans-serif`;
            c.fillText(letter, 0, cell * 0.04);
          }
          c.restore();
        }
      }
    }
    const loop = (now) => { if (seen) draw(now); frame = requestAnimationFrame(loop); };
    const resize = new ResizeObserver(size); resize.observe(canvas);
    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); view.observe(canvas);
    size();
    if (!still) frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); view.disconnect(); };
  }, []);
  return <canvas ref={ref} className="orbit" aria-hidden="true" />;
}
