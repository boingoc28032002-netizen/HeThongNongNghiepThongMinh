import sys, tempfile, unittest, sqlite3, threading, os
from pathlib import Path
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from urllib.request import urlopen, Request
from urllib.error import HTTPError
root=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(root/'server'),str(root/'firmware')]
import server, sync_store, sync_status, sync_worker

class StatusTest(unittest.TestCase):
    def test_heartbeat(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(sync_store,'DB_PATH',Path(tmp)/'history.db'), patch.dict(os.environ,{'IRRIGATION_SYNC_TOKEN':'test'}), patch.object(sync_status,'_reports',{}):
            source=Path(tmp)/'local.db'
            with sqlite3.connect(source) as db:
                for t in sync_worker.TABLES:
                    db.execute(f'CREATE TABLE {t}(id INTEGER PRIMARY KEY,record_key TEXT)')
                    db.execute(f'INSERT INTO {t} VALUES (1,NULL),(2,?)',(t+'2',))
            state=sqlite3.connect(':memory:'); state.execute('CREATE TABLE cursor(device TEXT,endpoint TEXT,kind TEXT,last_id INTEGER,PRIMARY KEY(device,endpoint,kind))')
            srv=ThreadingHTTPServer(('127.0.0.1',0),server.Handler); thread=threading.Thread(target=srv.serve_forever,daemon=True); thread.start()
            url=f'http://127.0.0.1:{srv.server_port}/api/sync'; dev=sync_status.DEVICE
            try:
                self.assertIsNone(sync_status.query()['pending'])
                with self.assertRaises(HTTPError) as err: sync_worker.heartbeat(source,state,url,'wrong',dev)
                self.assertEqual(err.exception.code,401)
                with self.assertRaises(HTTPError) as err: urlopen(url+'/status')
                self.assertEqual(err.exception.code,401)
                sync_worker.heartbeat(source,state,url,'test',dev)
                self.assertEqual(sum(sync_status.query()['pending'].values()),3)
                self.assertEqual(sync_worker.cycle(source,state,url,'test',dev),3)
                sync_worker.heartbeat(source,state,url,'test',dev)
                d=sync_status.query(); self.assertEqual(sum(d['pending'].values()),0); self.assertEqual(sum(d['synced'].values()),3); self.assertTrue(d['worker_fresh']); self.assertIsNotNone(d['last_received_at'])
                with patch.object(sync_status.time,'time',return_value=d['heartbeat_at']+31):
                    self.assertIsNone(sync_status.query()['pending']); self.assertFalse(sync_status.query()['worker_fresh'])
            finally:
                state.close(); srv.shutdown(); srv.server_close(); thread.join()
if __name__=='__main__': unittest.main()
