"""Durable, idempotent history ingestion (separate from accounts)."""
import json
import sqlite3
import time
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / 'data' / 'history.db'
TABLES = ('readings', 'events', 'controls')


def ingest(data):
    device = data.get('device')
    table = data.get('table')
    rows = data.get('rows')
    if not isinstance(device, str) or not 1 <= len(device) <= 100 or table not in TABLES or not isinstance(rows, list) or not 1 <= len(rows) <= 50:
        raise ValueError('Invalid batch')
    values = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('record_key'), str) or not 1 <= len(row['record_key']) <= 200 or type(row.get('id')) is not int:
            raise ValueError('Invalid record')
        values.append((device, table, row['record_key'], json.dumps(row, sort_keys=True, ensure_ascii=False, allow_nan=False), time.time()))
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(str(DB_PATH), timeout=3)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS history (device TEXT, kind TEXT, record_key TEXT, payload TEXT NOT NULL, received_at REAL, PRIMARY KEY(device,kind,record_key))')
            for value in values:
                db.execute('INSERT OR IGNORE INTO history VALUES (?,?,?,?,?)', value)
                existing = db.execute('SELECT payload FROM history WHERE device=? AND kind=? AND record_key=?', value[:3]).fetchone()[0]
                if existing != value[3]:
                    raise ValueError('Record key collision')
        return [v[2] for v in values]
    finally:
        db.close()
