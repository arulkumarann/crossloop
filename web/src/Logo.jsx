export function Infinity({ className = "" }) {
  return (
    <svg className={`infinity ${className}`} viewBox="0 0 100 52" aria-hidden="true">
      <path className="inf-base" d="M50 26C41 13 34 8 25 8a18 18 0 0 0 0 36c9 0 16-5 25-18S66 8 75 8a18 18 0 0 1 0 36c-9 0-16-5-25-18z" />
      <path className="inf-run" pathLength="100" d="M50 26C41 13 34 8 25 8a18 18 0 0 0 0 36c9 0 16-5 25-18S66 8 75 8a18 18 0 0 1 0 36c-9 0-16-5-25-18z" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark" role="img" aria-label="crossloop">
      <span aria-hidden="true">crossl</span><Infinity /><span aria-hidden="true">p</span>
    </span>
  );
}
