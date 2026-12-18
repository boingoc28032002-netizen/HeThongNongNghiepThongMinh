import json, sys, tempfile, threading, unittest
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
import server, sync_store, accounts

class HistoryTest(unittest.TestCase):
    def test_http(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(sync_store,'DB_PATH',Path(tmp)/'history.db'), patch.object(accounts,'DB_PATH',Path(tmp)/'accounts.db'):
            accounts.init_db()
            user,err=accounts.create_user('tester','TestPassword123')
            self.assertIsNone(err)
            token,_=accounts.create_session(user['id'],False)
            srv=ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
            t=threading.Thread(target=srv.serve_forever); t.start()
            def get(path,auth=True):
                req=Request(f'http://127.0.0.1:{srv.server_port}/api/history/'+path,headers={'Cookie':'irrigation_sid='+token} if auth else {})
                try:
                    with urlopen(req,timeout=3) as r: return r.status,json.load(r)
                except HTTPError as e:
                    with e: return e.code,json.load(e)
            try:
                self.assertEqual(get('events',False)[0],401)
                self.assertEqual(get('events')[1]['items'],[])
                self.assertFalse(sync_store.DB_PATH.exists())
                for kind in sync_store.TABLES:
                    sync_store.ingest({'device':'dev','table':kind,'rows':[{'id':i,'record_key':str(i),'run':142,'ts':100+i,'zone':i%2,'zone_id':i%2,'event_type':'test'} for i in range(1,5)]})
                    status,data=get(kind+'?limit=2&run=142&device=dev')
                    self.assertEqual(status,200); self.assertTrue(data['has_more']); self.assertEqual([r['record_key'] for r in data['items']],['4','3'])
                    self.assertEqual(len(get(kind+'?offset=2&limit=2')[1]['items']),2)
                    self.assertEqual(len(get(kind+'?zone=1&from_ts=102&to_ts=104')[1]['items']),1)
                self.assertEqual(len(get('events?event_type=test')[1]['items']),4)
                for path in ['events?limit=0','events?zone=3','events?run=1&run=2','events?from_ts=nan','events?from_ts=5&to_ts=1','events?device=%27%20OR%201=1','events?unknown=1']:
                    status,data=get(path)
                    if 'device=' in path: self.assertEqual(data['items'],[])
                    else: self.assertEqual(status,400)
                self.assertEqual(get('unknown')[0],404)
            finally:
                srv.shutdown(); srv.server_close(); t.join()
if __name__=='__main__': unittest.main()
