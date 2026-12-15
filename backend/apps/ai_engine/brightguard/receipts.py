# Copied from bright-guard (brightguard/receipts.py). Update by copying the newer file, not by editing here.
"""Receipts: a record of every action a product takes, kept so that it can't be quietly changed.

Each receipt holds:
  product, action, actor (a pseudonym, never a name), what was decided, the rule set in force,
  a digest of the inputs (never the raw inputs: health details, money amounts stay in the product),
  the time, the previous receipt's hash, its own hash, and a keyed seal (HMAC) made with the product's
  receipt key.

Anyone holding the chain can check it hasn't been reordered, edited or cut in the middle (verify()).
Holding the key additionally proves the receipts were made by the product, not written in afterwards.
Each day's last hash ("the head") can be published or sent to the owner; after that, even someone with full
database access can't rewrite earlier days without the change showing against the published head.

Storage: SQLite, append-only by convention and by trigger (UPDATE and DELETE are refused).
"""
import hashlib
import hmac
import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS receipt (
  seq INTEGER PRIMARY KEY,
  at REAL NOT NULL,
  product TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT,
  outcome TEXT NOT NULL,       -- JSON: what was decided
  ruleset TEXT,
  inputs TEXT,                 -- digest of the inputs, never the inputs
  prev TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  seal TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS receipt_no_update BEFORE UPDATE ON receipt
BEGIN SELECT RAISE(ABORT, 'receipts are append-only'); END;
CREATE TRIGGER IF NOT EXISTS receipt_no_delete BEFORE DELETE ON receipt
BEGIN SELECT RAISE(ABORT, 'receipts are append-only'); END;
"""
GENESIS = "0" * 64


def _body(r):
    return json.dumps([r["seq"], r["at"], r["product"], r["action"], r["actor"], r["outcome"], r["ruleset"],
                       r["inputs"], r["prev"]], separators=(",", ":"))


class Receipts:
    def __init__(self, path, key):
        if not key or len(key) < 16:
            raise ValueError("a receipt key of 16+ characters is required")
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=30, isolation_level=None, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript(SCHEMA)
        self.key = key.encode()
        self.lock = threading.Lock()

    def record(self, product, action, outcome, *, actor=None, ruleset=None, inputs_digest=None):
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try:
                last = self.db.execute("SELECT seq, hash FROM receipt ORDER BY seq DESC LIMIT 1").fetchone()
                r = {"seq": (last["seq"] + 1) if last else 1, "at": round(time.time(), 3), "product": product,
                     "action": action, "actor": actor, "outcome": json.dumps(outcome, sort_keys=True, default=str),
                     "ruleset": ruleset, "inputs": inputs_digest, "prev": last["hash"] if last else GENESIS}
                body = _body(r)
                r["hash"] = hashlib.sha256(body.encode()).hexdigest()
                r["seal"] = hmac.new(self.key, body.encode(), hashlib.sha256).hexdigest()
                self.db.execute("INSERT INTO receipt (seq, at, product, action, actor, outcome, ruleset, inputs, prev,"
                                " hash, seal) VALUES (:seq,:at,:product,:action,:actor,:outcome,:ruleset,:inputs,:prev,"
                                ":hash,:seal)", r)
                self.db.execute("COMMIT")
            except Exception:
                self.db.execute("ROLLBACK")
                raise
        return r

    def head(self):
        row = self.db.execute("SELECT seq, hash FROM receipt ORDER BY seq DESC LIMIT 1").fetchone()
        return {"seq": row["seq"], "hash": row["hash"]} if row else {"seq": 0, "hash": GENESIS}

    def verify(self, published_heads=()):
        """(ok, problem). Checks every link and seal, and that each published head is still in the chain."""
        prev, seq = GENESIS, 0
        hashes = {}
        for r in self.db.execute("SELECT * FROM receipt ORDER BY seq"):
            seq += 1
            if r["seq"] != seq:
                return False, f"receipt {seq} is missing"
            if r["prev"] != prev:
                return False, f"receipt {r['seq']} does not follow the one before"
            body = _body(r)
            if hashlib.sha256(body.encode()).hexdigest() != r["hash"]:
                return False, f"receipt {r['seq']} was changed after it was written"
            if not hmac.compare_digest(hmac.new(self.key, body.encode(), hashlib.sha256).hexdigest(), r["seal"]):
                return False, f"receipt {r['seq']} was not sealed with this product's key"
            prev = r["hash"]
            hashes[r["seq"]] = r["hash"]
        for h in published_heads:
            if hashes.get(h["seq"]) != h["hash"]:
                return False, f"published head at receipt {h['seq']} no longer matches: history was rewritten"
        return True, None

    def find(self, **where):
        cols = {"product", "action", "actor", "ruleset", "inputs"}
        keys = [k for k in where if k in cols]
        q = "SELECT * FROM receipt" + (" WHERE " + " AND ".join(f"{k}=?" for k in keys) if keys else "") + " ORDER BY seq"
        return [dict(r) for r in self.db.execute(q, [where[k] for k in keys])]
