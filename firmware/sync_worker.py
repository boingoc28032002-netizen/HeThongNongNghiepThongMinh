"""Read committed local history; advance durable cursor only after server ACK."""
import argparse
import json
import os
import sqlite3
import time
from pathlib import Path
from urllib.request import Request, urlopen

TABLES = ('readings', 'events', 'controls')
from pathlib import Path

DEFAULT_DB = str(
    Path(__file__).resolve().parents[2]
    / "Protus"
    / "irrigation_data"
    / "irrigation.db"
)


def cycle(source, state, url, token, device, recovery_run=None):
    sent = 0
    for table in TABLES:
        cursor = state.execute('SELECT last_id FROM cursor WHERE device=? AND endpoint=? AND kind=?', (device,url,table)).fetchone()
        with_source = sqlite3.connect(Path(source).resolve().as_uri() + '?mode=ro', uri=True, timeout=0)
        try:
            with_source.row_factory = sqlite3.Row
            rows = [dict(r) for r in with_source.execute('SELECT * FROM '+table+' WHERE id>? AND record_key IS NOT NULL ORDER BY id LIMIT 20', (cursor[0] if cursor else 0,))]
        finally:
            with_source.close()
        if not rows:
            continue
        while True:
            body = json.dumps({'device':device,'table':table,'rows':rows}, ensure_ascii=False, allow_nan=False).encode()
            if len(body) <= 16384 or len(rows)==1:
                break
            rows = rows[:len(rows)//2]
        if len(body)>16384:
            raise ValueError('Record exceeds server body limit')
        req = Request(url, data=body, headers={'Content-Type':'application/json','Authorization':'Bearer '+token}, method='POST')
        with urlopen(req, timeout=5) as response:
            ack = json.loads(response.read(65536))
        if ack.get('ok') is not True or ack.get('keys') != [r['record_key'] for r in rows]:
            raise ValueError('Invalid ACK')
        with state:
            state.execute('INSERT OR REPLACE INTO cursor VALUES (?,?,?,?)', (device,url,table,rows[-1]['id']))
        sent += len(rows)
    if recovery_run is not None:
        sent += recover_missing(source, state, url, token, device, recovery_run)
    return sent


def recover_missing(source, state, url, token, device, first_run):
    """Recover legacy writer rows without mutating the source or normal cursor."""
    sent = 0
    for table, prefix in [('readings','reading'),('events','event'),('controls','control')]:
        kind = 'recovery:'+str(first_run)+':'+table
        cursor = state.execute('SELECT last_id FROM cursor WHERE device=? AND endpoint=? AND kind=?',(device,url,kind)).fetchone()
        db = sqlite3.connect(Path(source).resolve().as_uri()+'?mode=ro',uri=True,timeout=2)
        try:
            db.row_factory = sqlite3.Row
            rows = [dict(r) for r in db.execute('SELECT * FROM '+table+' WHERE id>? AND run>=? AND record_key IS NULL ORDER BY id LIMIT 20',(cursor[0] if cursor else 0,first_run))]
        finally:
            db.close()
        if not rows: continue
        for r in rows:
            r['record_key'] = '%s_%d_%d' % (prefix,r['run'],r['id'])
        while True:
            body = json.dumps({'device':device,'table':table,'rows':rows},ensure_ascii=False,allow_nan=False).encode()
            if len(body)<=16384: break
            if len(rows)==1: raise ValueError('Record exceeds server body limit')
            rows=rows[:len(rows)//2]
        req=Request(url,data=body,headers={'Content-Type':'application/json','Authorization':'Bearer '+token},method='POST')
        with urlopen(req,timeout=5) as response: ack=json.loads(response.read(65536))
        if ack.get('ok') is not True or ack.get('keys') != [r['record_key'] for r in rows]: raise ValueError('Invalid recovery ACK')
        with state: state.execute('INSERT OR REPLACE INTO cursor VALUES (?,?,?,?)',(device,url,kind,rows[-1]['id']))
        sent+=len(rows)
    return sent


def pending_counts(source, state, url, device, recovery_run=None):
    db = sqlite3.connect(Path(source).resolve().as_uri()+'?mode=ro', uri=True, timeout=0)
    try:
        db.execute('BEGIN')
        counts = {}
        for table in TABLES:
            cursor = state.execute('SELECT last_id FROM cursor WHERE device=? AND endpoint=? AND kind=?', (device,url,table)).fetchone()
            counts[table] = db.execute('SELECT COUNT(*) FROM '+table+' WHERE id>? AND record_key IS NOT NULL', (cursor[0] if cursor else 0,)).fetchone()[0]
            if recovery_run is not None:
                rc = state.execute("SELECT last_id FROM cursor WHERE device=? AND endpoint=? AND kind=?",(device,url,"recovery:"+str(recovery_run)+":"+table)).fetchone()
                counts[table] += db.execute("SELECT COUNT(*) FROM "+table+" WHERE id>? AND run>=? AND record_key IS NULL",(rc[0] if rc else 0,recovery_run)).fetchone()[0]
        return counts
    finally:
        db.close()


def heartbeat(source, state, url, token, device, recovery_run=None):
    pending = pending_counts(source,state,url,device,recovery_run)
    body = json.dumps({'device':device, 'pending':pending}).encode()
    req = Request(url.rstrip('/')+'/heartbeat', data=body, headers={'Content-Type':'application/json','Authorization':'Bearer '+token}, method='POST')
    with urlopen(req, timeout=2) as response:
        if json.loads(response.read(4096)).get('ok') is not True:
            raise ValueError('Invalid heartbeat ACK')
    return pending


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db', default=DEFAULT_DB)
    p.add_argument('--url', default='http://127.0.0.1:8080/api/sync')
    p.add_argument('--device', default='smart-irrigation-rpi')
    p.add_argument('--state')
    p.add_argument('--recovery-run', type=int, default=146, help='First run with missing keys in this project; 0 disables recovery')
    a = p.parse_args()
    token = os.environ.get('IRRIGATION_SYNC_TOKEN')
    if not token:
        p.error('Set IRRIGATION_SYNC_TOKEN first')
    state_path = Path(a.state or (a.db+'.sync-state.sqlite'))
    if state_path.resolve() == Path(a.db).resolve():
        p.error('State must be separate from source database')
    state = sqlite3.connect(str(state_path))
    state.execute('CREATE TABLE IF NOT EXISTS cursor(device TEXT, endpoint TEXT, kind TEXT, last_id INTEGER, PRIMARY KEY(device,endpoint,kind))')
    state.commit()
    print('SYNC START: DB='+str(Path(a.db).resolve()),flush=True)
    print('SYNC ENDPOINT: '+a.url,flush=True)
    print('SYNC STATE: '+str(state_path.resolve()),flush=True)
    last_heartbeat = float("-inf")
    try:
        while True:
            try:
                n = cycle(a.db,state,a.url,token,a.device,a.recovery_run or None)
                if n: print('SYNC ACK:',n,flush=True)
                if time.monotonic()-last_heartbeat >= 5:
                    last_heartbeat = time.monotonic()
                    try:
                        pending = heartbeat(a.db,state,a.url,token,a.device,a.recovery_run or None)
                        from contextlib import closing
                        with closing(sqlite3.connect(Path(a.db).resolve().as_uri()+'?mode=ro',uri=True,timeout=2)) as local:
                            latest = local.execute('SELECT run,sim_t,id FROM readings ORDER BY id DESC LIMIT 1').fetchone()
                        print(time.strftime('%H:%M:%S')+' HTTP OK | pending='+str(pending)+' | latest local (run,t,id)='+str(latest),flush=True)
                    except Exception as e:
                        print('STATUS RETRY:',repr(e),flush=True)
                time.sleep(1 if n else 3)
            except Exception as e:
                print('SYNC RETRY:',repr(e),flush=True)
                time.sleep(5)
    except KeyboardInterrupt:
        pass
    finally:
        state.close()

if __name__ == '__main__':
    main()
