import json
import sqlite3
from pathlib import Path


class Store:
    def __init__(self, path: str | Path):
        self.path = str(path)
        with self.connect() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY, opened_at TEXT, closed_at TEXT, side TEXT, entry REAL, exit REAL, quantity REAL, pnl REAL, reason TEXT);
            CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY, timestamp TEXT, action TEXT, payload TEXT);
            CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1), balance REAL, position TEXT);
            CREATE TABLE IF NOT EXISTS processed(timestamp TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS daily_state(day TEXT PRIMARY KEY, starting_equity REAL);
            """)

    def connect(self): return sqlite3.connect(self.path)
    def save_state(self, balance, position):
        payload = json.dumps(position.__dict__) if position else None
        with self.connect() as db: db.execute("INSERT INTO state VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET balance=excluded.balance, position=excluded.position", (balance, payload))
    def load_state(self, initial_balance):
        with self.connect() as db: row = db.execute("SELECT balance, position FROM state WHERE id=1").fetchone()
        return (initial_balance, None) if not row else (row[0], json.loads(row[1]) if row[1] else None)
    def save_decision(self, timestamp, action, payload):
        with self.connect() as db: db.execute("INSERT INTO decisions(timestamp,action,payload) VALUES(?,?,?)", (str(timestamp), action, json.dumps(payload, default=str)))
    def save_trade(self, values):
        with self.connect() as db: db.execute("INSERT INTO trades(opened_at,closed_at,side,entry,exit,quantity,pnl,reason) VALUES(?,?,?,?,?,?,?,?)", values)
    def claim_candle(self, timestamp):
        with self.connect() as db:
            cur = db.execute("INSERT OR IGNORE INTO processed(timestamp) VALUES(?)", (str(timestamp),))
            return cur.rowcount == 1
    def candle_processed(self, timestamp):
        with self.connect() as db:
            return db.execute("SELECT 1 FROM processed WHERE timestamp=?", (str(timestamp),)).fetchone() is not None
    def commit_cycle(self, timestamp, action, payload, balance, position, trade=None):
        """Grava decisão, trade, estado e chave de idempotência numa única transação."""
        state = json.dumps(position.__dict__) if position else None
        with self.connect() as db:
            if db.execute("SELECT 1 FROM processed WHERE timestamp=?", (str(timestamp),)).fetchone():
                return False
            db.execute("INSERT INTO decisions(timestamp,action,payload) VALUES(?,?,?)", (str(timestamp), action, json.dumps(payload, default=str)))
            if trade is not None:
                db.execute("INSERT INTO trades(opened_at,closed_at,side,entry,exit,quantity,pnl,reason) VALUES(?,?,?,?,?,?,?,?)", trade)
            db.execute("INSERT INTO state VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET balance=excluded.balance, position=excluded.position", (balance, state))
            db.execute("INSERT INTO processed(timestamp) VALUES(?)", (str(timestamp),))
        return True
    def daily_realized(self, day):
        with self.connect() as db:
            row = db.execute("SELECT COALESCE(SUM(pnl),0) FROM trades WHERE substr(closed_at,1,10)=?", (day,)).fetchone()
        return float(row[0])
    def daily_start(self, day, equity):
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO daily_state(day,starting_equity) VALUES(?,?)", (day, equity))
            return float(db.execute("SELECT starting_equity FROM daily_state WHERE day=?", (day,)).fetchone()[0])
    def trades(self):
        with self.connect() as db: return db.execute("SELECT opened_at,closed_at,side,entry,exit,quantity,pnl,reason FROM trades ORDER BY id").fetchall()
