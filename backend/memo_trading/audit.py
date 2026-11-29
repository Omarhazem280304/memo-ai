from __future__ import annotations
import hashlib, json, sqlite3, threading, time


class AuditLog:
    """Append-only, hash-chained SQLite log. Any edit or deletion of past rows breaks verify()."""

    def __init__(self, path: str = ":memory:"):
        self._db = sqlite3.connect(path, check_same_thread=False); self._lock = threading.Lock()
        self._db.execute("CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, kind TEXT, payload TEXT, prev TEXT, hash TEXT)")
        self._db.commit()

    def _last_hash(self) -> str:
        row = self._db.execute("SELECT hash FROM audit ORDER BY id DESC LIMIT 1").fetchone()
        return row[0] if row else "GENESIS"

    @staticmethod
    def _h(prev: str, ts: float, kind: str, payload: str) -> str:
        return hashlib.sha256(f"{prev}|{ts!r}|{kind}|{payload}".encode()).hexdigest()

    def append(self, kind: str, payload: dict) -> int:
        with self._lock:
            ts = time.time(); body = json.dumps(payload, sort_keys=True, default=str); prev = self._last_hash()
            cur = self._db.execute("INSERT INTO audit(ts,kind,payload,prev,hash) VALUES(?,?,?,?,?)", (ts, kind, body, prev, self._h(prev, ts, kind, body)))
            self._db.commit(); return int(cur.lastrowid)

    def entries(self, kind: str | None = None) -> list[dict]:
        q = "SELECT id,ts,kind,payload FROM audit" + (" WHERE kind=?" if kind else "") + " ORDER BY id"
        rows = self._db.execute(q, (kind,) if kind else ()).fetchall()
        return [{"id": r[0], "ts": r[1], "kind": r[2], "payload": json.loads(r[3])} for r in rows]

    def verify(self) -> bool:
        prev = "GENESIS"
        for _id, ts, kind, payload, p, h in self._db.execute("SELECT id,ts,kind,payload,prev,hash FROM audit ORDER BY id"):
            if p != prev or h != self._h(prev, ts, kind, payload): return False
            prev = h
        return True
