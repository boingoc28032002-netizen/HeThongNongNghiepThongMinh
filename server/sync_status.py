"""Worker telemetry, separate from durable history and control paths."""
import threading
import time
import sqlite3
import sync_store

_lock = threading.Lock()
_reports = {}
DEVICE = 'smart-irrigation-rpi'


def report(data):
    device = data.get('device')
    pending = data.get('pending')
    if not isinstance(device, str) or not 1 <= len(device) <= 100:
        raise ValueError('Invalid device')
    if not isinstance(pending, dict) or set(pending) != set(sync_store.TABLES) or any(type(v) is not int or v < 0 for v in pending.values()):
        raise ValueError('Invalid pending counts')
    with _lock:
        _reports[device] = (time.time(), dict(pending))


def query(device=DEVICE):
    now = time.time()
    with _lock:
        stamp, pending = _reports.get(device, (None, None))
    fresh = stamp is not None and 0 <= now-stamp <= 30
    counts = dict.fromkeys(sync_store.TABLES, 0)
    last = None
    if sync_store.DB_PATH.exists():
        db = sqlite3.connect(sync_store.DB_PATH.resolve().as_uri()+'?mode=ro', uri=True, timeout=1)
        try:
            if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='history'").fetchone():
                for kind, count, ts in db.execute('SELECT kind, COUNT(*), MAX(received_at) FROM history WHERE device=? GROUP BY kind', (device,)):
                    if kind in counts:
                        counts[kind] = count
                        if ts is not None: last = max(last or ts, ts)
        finally:
            db.close()
    return dict(ok=True, device=device, worker_fresh=fresh, heartbeat_at=stamp,
                pending=pending if fresh else None, synced=counts, last_received_at=last)
