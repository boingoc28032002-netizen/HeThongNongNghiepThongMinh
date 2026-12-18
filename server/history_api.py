"""Read-only history queries. Existing ingestion and record payloads stay intact."""
import json
import math
import sqlite3
from urllib.parse import parse_qs
import sync_store


def query(kind, raw):
    if kind not in sync_store.TABLES:
        raise ValueError('Invalid kind')
    args = parse_qs(raw, keep_blank_values=True, max_num_fields=12)
    allowed = {'device','run','zone','from_ts','to_ts','limit','offset'}
    if kind == 'events':
        allowed.add('event_type')
    if set(args)-allowed or any(len(v)!=1 or not v[0] for v in args.values()):
        raise ValueError('Invalid query parameters')
    args = {k:v[0] for k,v in args.items()}
    def integer(key, default, lo, hi):
        v = int(args.get(key, default))
        if not lo <= v <= hi: raise ValueError('Invalid '+key)
        return v
    limit = integer('limit',50,1,200)
    offset = integer('offset',0,0,2147483647)
    where, vals = ['kind=?'], [kind]
    def add(expr,v):
        where.append(expr); vals.append(v)
    if 'device' in args:
        if len(args['device'])>100: raise ValueError('Invalid device')
        add('device=?',args['device'])
    if 'run' in args: add("json_extract(payload,'$.run')=?",integer('run',0,1,2147483647))
    if 'zone' in args:
        field = 'zone' if kind=='readings' else 'zone_id'
        add("json_extract(payload,'$."+field+"')=?",integer('zone',0,0,2))
    if 'event_type' in args:
        if len(args['event_type'])>100: raise ValueError('Invalid event_type')
        add("json_extract(payload,'$.event_type')=?",args['event_type'])
    times = {}
    for key, op in [('from_ts','>='),('to_ts','<=')]:
        if key in args:
            v=float(args[key])
            if not math.isfinite(v) or v<0: raise ValueError('Invalid '+key)
            times[key]=v; add(("COALESCE(json_extract(payload,'$.ts'),received_at)" if key=='to_ts' and 'run' in args and 'from_ts' not in args else "json_extract(payload,'$.ts')")+op+'?',v)
    if times.get('from_ts',0)>times.get('to_ts',float('inf')): raise ValueError('Invalid time range')
    result={'ok':True,'kind':kind,'limit':limit,'offset':offset,'has_more':False,'items':[]}
    if not sync_store.DB_PATH.exists(): return result
    db=sqlite3.connect(sync_store.DB_PATH.resolve().as_uri()+'?mode=ro',uri=True,timeout=2)
    try:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='history'").fetchone(): return result
        order = "json_extract(payload,'$.ts') DESC, device, record_key"
        if 'run' in args or ('device' in args and 'run' not in args):
            order = "json_extract(payload,'$.run') DESC, json_extract(payload,'$.id') DESC, device, record_key"
        rows=db.execute('SELECT device,record_key,payload,received_at FROM history WHERE '+' AND '.join(where)+" ORDER BY "+order+" LIMIT ? OFFSET ?",vals+[limit+1,offset]).fetchall()
        result['has_more']=len(rows)>limit
        result['items']=[{'device':d,'record_key':k,'payload':json.loads(p),'received_at':t} for d,k,p,t in rows[:limit]]
        return result
    finally: db.close()
