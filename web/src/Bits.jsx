const LOOP = "M50 26C41 13 34 8 25 8a18 18 0 0 0 0 36c9 0 16-5 25-18S66 8 75 8a18 18 0 0 1 0 36c-9 0-16-5-25-18z";

export function Infinity({ className = "" }) {
  return (
    <svg className={`infinity ${className}`} viewBox="0 0 100 52" aria-hidden="true">
      <path className="inf-base" d={LOOP} /><path className="inf-run" pathLength="100" d={LOOP} />
    </svg>
  );
}

export function Wordmark() {
  return <span className="wordmark" role="img" aria-label="crossloop"><span aria-hidden="true">crossl</span><Infinity /><span aria-hidden="true">p</span></span>;
}

const PATHS = {
  sports_fan: <><circle cx="12" cy="12" r="8.5" /><path d="M6.2 5.8c3 3.4 3 9 0 12.4M17.8 5.8c-3 3.4-3 9 0 12.4" /></>,
  entertainment_fan: <><rect x="3.5" y="9" width="17" height="11" rx="1.5" /><path d="M3.5 9 19 4.6l.9 3.2M8 7.7l2.4 2.1M13 6.3l2.4 2.2" /></>,
  current_affairs_fan: <><path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2h-1" /><path d="M7.5 9h6M7.5 12.5h6M7.5 16h3.5" /></>,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  pause: <path d="M8.5 6v12M15.5 6v12" />,
  again: <path d="M5.5 12a6.5 6.5 0 1 0 2-4.7M5 4.5v4h4" />,
  check: <path d="m5.5 12.5 4 4 9-9.5" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  left: <path d="m14 6.5-5.5 5.5 5.5 5.5" />,
  right: <path d="m10 6.5 5.5 5.5-5.5 5.5" />,
  github: <path fill="currentColor" stroke="none" d="M12 2.5a9.7 9.7 0 0 0-3.07 18.9c.49.09.67-.21.67-.47v-1.65c-2.73.6-3.3-1.31-3.3-1.31-.45-1.13-1.1-1.43-1.1-1.43-.89-.61.07-.6.07-.6.99.07 1.51 1.01 1.51 1.01.88 1.5 2.3 1.07 2.86.82.09-.64.34-1.07.62-1.32-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.95 1.01-2.64-.1-.25-.44-1.25.1-2.6 0 0 .82-.26 2.69 1.01a9.4 9.4 0 0 1 4.9 0c1.87-1.27 2.69-1.01 2.69-1.01.54 1.35.2 2.35.1 2.6.63.69 1.01 1.57 1.01 2.64 0 3.77-2.3 4.6-4.49 4.84.35.31.67.9.67 1.82v2.7c0 .26.18.57.68.47A9.7 9.7 0 0 0 12 2.5z" />,
  cross: <path d="m7 7 10 10M17 7 7 17" />,
};
export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>;
