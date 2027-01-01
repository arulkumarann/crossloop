"""Saved puzzles and usage counts: Postgres when DATABASE_URL is set, a local SQLite file otherwise."""
import json
import sqlite3
from contextlib import contextmanager

from crossloop.config import CACHE


class Store:
    def __init__(self, url: str = "", path=None):
        self.url = url
        self.path = path or CACHE / "server.db"
        self.mark = "%s" if url else "?"
        if not url:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._open() as db:
            db.execute("CREATE TABLE IF NOT EXISTS puzzles (day TEXT PRIMARY KEY, data TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS recordings (day TEXT PRIMARY KEY, data TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS usage (day TEXT, who TEXT, count INTEGER NOT NULL, "
                       "PRIMARY KEY (day, who))")

    @contextmanager
    def _open(self):
        # A fresh connection each time: a sleeping free database drops idle ones.
        if self.url:
            import psycopg
            db = psycopg.connect(self.url, connect_timeout=20)
        else:
            db = sqlite3.connect(self.path, timeout=20)
        try:
            yield db
            db.commit()
        finally:
            db.close()

    def _run(self, sql: str, values=(), fetch=False):
        with self._open() as db:
            result = db.execute(sql.replace("?", self.mark), values)
            return result.fetchall() if fetch else None

    def dates(self) -> set:
        return {row[0] for row in self._run("SELECT day FROM puzzles", fetch=True)}

    def load(self, day: str):
        rows = self._run("SELECT data FROM puzzles WHERE day = ?", (day,), fetch=True)
        return json.loads(rows[0][0]) if rows else None

    def load_events(self, day: str) -> list:
        """How the puzzle was made, step by step. Empty for puzzles saved before this was recorded."""
        rows = self._run("SELECT data FROM recordings WHERE day = ?", (day,), fetch=True)
        return json.loads(rows[0][0]) if rows else []

    def save(self, day: str, puzzle: dict, events=()):
        for table, data in (("recordings", list(events)), ("puzzles", puzzle)):
            self._run(f"INSERT INTO {table} (day, data) VALUES (?, ?) "
                      "ON CONFLICT (day) DO UPDATE SET data = excluded.data",
                      (day, json.dumps(data, ensure_ascii=False)))

    def used(self, day: str, who: str) -> int:
        rows = self._run("SELECT count FROM usage WHERE day = ? AND who = ?", (day, who), fetch=True)
        return rows[0][0] if rows else 0

    def add(self, day: str, who: str, amount: int):
        self._run("INSERT INTO usage (day, who, count) VALUES (?, ?, ?) "
                  "ON CONFLICT (day, who) DO UPDATE SET count = usage.count + excluded.count", (day, who, amount))
