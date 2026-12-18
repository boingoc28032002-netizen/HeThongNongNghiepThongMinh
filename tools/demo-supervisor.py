import os, sys, signal, subprocess, time, socket, threading, urllib.request, webbrowser, msvcrt
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
os.chdir(ROOT)
mode = sys.argv[1]
name = {'broker':'MQTT Broker','server':'HTTP Server','worker':'Sync Worker'}[mode]
port = int(os.environ['DEMO_PORT'])
url = os.environ['DEMO_URL']
db = os.environ['DEMO_DB']
interrupted = False

def on_interrupt(*args):
    global interrupted
    interrupted = True
signal.signal(signal.SIGINT, on_interrupt)

def choose():
    print('\n[Y] Restart service\n[N] Stop and close window\nYour choice (Y/N): ', end='', flush=True)
    while True:
        k = msvcrt.getwch().lower()
        if k in ('y','n'):
            print(k.upper()); return k == 'y'
        if k in ('\x00','\xe0'): msvcrt.getwch()

def occupied(p):
    for host in ('127.0.0.1','::1'):
        try:
            with socket.create_connection((host,p),timeout=.3): return True
        except OSError: pass
    return False

def command():
    if mode == 'broker':
        exe = os.environ['MOSQ']; conf = ROOT/'tools'/'mosquitto.conf'
        if not Path(exe).is_file() or not conf.is_file(): raise RuntimeError('Mosquitto executable or config missing')
        status = subprocess.run(['sc','query','mosquitto'],capture_output=True,text=True).stdout
        import re
        if re.search(r'STATE\s*:\s*4\b',status):
            print('Windows Mosquitto service is running. Stop it for demo? (Y/N): ',end='',flush=True)
            while True:
                k=msvcrt.getwch().lower()
                if k in ('y','n'): break
            print(k.upper())
            if k=='n': raise RuntimeError('Service left unchanged')
            if subprocess.call(['net','stop','mosquitto']): raise RuntimeError('Run BAT as administrator')
        if any(occupied(p) for p in (1883,9001)): raise RuntimeError('MQTT port occupied; check status')
        return [exe,'-c',str(conf),'-v']
    if mode == 'server':
        if occupied(port): raise RuntimeError('HTTP port occupied; check status')
        return [sys.executable,'-u','server/server.py','--host','127.0.0.1','--port',str(port)]
    if not Path(db).is_file(): raise RuntimeError('Database not found: '+db)
    return [sys.executable,'-u','firmware/sync_worker.py','--db',db,'--url',url+'/api/sync']

def browser_when_ready(child):
    for _ in range(30):
        if child.poll() is not None or interrupted: return
        try:
            with urllib.request.urlopen(url+'/',timeout=1): pass
            if child.poll() is None and not interrupted: webbrowser.open(url+'/')
            return
        except Exception: time.sleep(1)

opened = False
while True:
    interrupted = False
    child = None
    try:
        print('\n[START] '+name,flush=True)
        args = command()
        if not interrupted:
            # Same console: Ctrl+C reaches both supervisor and child.
            child = subprocess.Popen(args)
            if mode=='server' and not opened:
                threading.Thread(target=browser_when_ready,args=(child,),daemon=True).start()
                opened=True
            while child.poll() is None and not interrupted: time.sleep(.15)
            if interrupted and child.poll() is None:
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    print('Grace period expired; stopping this child only.')
                    child.terminate(); child.wait(timeout=5)
            print('[EXIT CODE]',child.returncode)
    except Exception as exc:
        print('[ERROR]',exc)
        if child is not None and child.poll() is None:
            child.terminate(); child.wait()
    print('[STOPPED] '+name)
    if not choose(): break
