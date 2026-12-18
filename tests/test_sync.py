import os, sys, tempfile, sqlite3, threading, unittest
from pathlib import Path
from http.server import ThreadingHTTPServer
from unittest.mock import patch
root=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(root/'server'),str(root/'firmware')]
import server, sync_store, sync_worker

class SyncTest(unittest.TestCase):
    def test_recovery(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'IRRIGATION_SYNC_TOKEN':'test-token'}), patch.object(sync_store,'DB_PATH',Path(tmp)/'history.db'):
            source=Path(tmp)/'local.db'; db=sqlite3.connect(source)
            for table in sync_worker.TABLES:
                db.execute(f'CREATE TABLE {table}(id INTEGER PRIMARY KEY, record_key TEXT, text TEXT)')
                db.execute(f'INSERT INTO {table} VALUES (1,NULL,"legacy"),(2,?,"new")',(table+'2',))
            db.commit(); db.close()
            state_path=Path(tmp)/'state.db'; state=sqlite3.connect(state_path)
            state.execute('CREATE TABLE cursor(device TEXT, endpoint TEXT, kind TEXT,last_id INTEGER,PRIMARY KEY(device,endpoint,kind))'); state.commit()
            srv=ThreadingHTTPServer(('127.0.0.1',0),server.Handler); url=f'http://127.0.0.1:{srv.server_port}/api/sync'
            thread=threading.Thread(target=srv.serve_forever,daemon=True); thread.start()
            try:
                with self.assertRaises(Exception): sync_worker.cycle(source,state,url,'wrong','dev')
                self.assertEqual(state.execute('SELECT count(*) FROM cursor').fetchone()[0],0)
                self.assertEqual(sync_worker.cycle(source,state,url,'test-token','dev'),3)
                state.close(); state=sqlite3.connect(state_path)
                self.assertEqual(sync_worker.cycle(source,state,url,'test-token','dev'),0)
                state.execute('DELETE FROM cursor'); state.commit()
                self.assertEqual(sync_worker.cycle(source,state,url,'test-token','dev'),3)
                with sqlite3.connect(sync_store.DB_PATH) as history:
                    self.assertEqual(history.execute('SELECT count(*) FROM history').fetchone()[0],3)
                db=sqlite3.connect(source); db.execute('INSERT INTO events VALUES (3,"events3","offline")'); db.commit(); db.close()
                with patch.object(sync_worker,'urlopen',side_effect=OSError('offline')):
                    with self.assertRaises(OSError): sync_worker.cycle(source,state,url,'test-token','dev')
                self.assertEqual(sync_worker.cycle(source,state,url,'test-token','dev'),1)
            finally:
                state.close(); srv.shutdown(); srv.server_close(); thread.join()

if __name__=='__main__': unittest.main()
