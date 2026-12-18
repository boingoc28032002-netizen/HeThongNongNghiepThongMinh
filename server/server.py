#!/usr/bin/env python3
"""May chu dashboard: phuc vu giao dien (dashboard/) va API tai khoan.

Chay:  python server/server.py            (mac dinh http://localhost:8080/)
       python server/server.py --port 9000 --host 127.0.0.1 --no-register

Chi dung thu vien chuan cua Python 3, khong can cai them gi.
Tai khoan luu trong data/accounts.db tren may chu, dung chung cho moi trinh duyet / thiet bi.
"""
import argparse
import json
import os
import re
import sys
import tempfile
import threading
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import accounts  # noqa: E402
import sync_store
import history_api
import sync_status
import hmac
import sqlite3

DASH_DIR = Path(__file__).resolve().parent.parent / "dashboard"
COOKIE = "irrigation_sid"
MAX_BODY = 16384
CFG = {"allow_register": True, "secure_cookie": False}

# ---------- Bang loai cay (Buoc 2): luu trong data/plants.json, dung chung moi trinh duyet ----------
PLANTS_MAX = 30
MAX_RUN_MIN = 120        # tran an toan thoi gian tuoi cua 1 loai cay (phut); phai khop zone_run_cap_s / 60 trong firmware/main.py
PLANTS_LOCK = threading.Lock()
PLANTS_DEFAULT = {"plants": [{"id": "bap", "name": "Bắp", "start": 35, "stop": 50, "min": 5}],
                  "zones": [None, None, None]}


def plants_path():
    return accounts.DB_PATH.parent / "plants.json"


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v


def validate_plants(d):
    """Tra ve (du_lieu_sach, None) hoac (None, thong_bao_loi)."""
    plants, zones = d.get("plants"), d.get("zones")
    if not isinstance(plants, list) or not isinstance(zones, list) or len(zones) != 3:
        return None, "Dữ liệu bảng cây không hợp lệ"
    if len(plants) > PLANTS_MAX:
        return None, "Tối đa %d loại cây" % PLANTS_MAX
    out, ids, names = [], set(), set()
    for p in plants:
        if not isinstance(p, dict):
            return None, "Dữ liệu bảng cây không hợp lệ"
        pid, name = p.get("id"), p.get("name")
        if not isinstance(pid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", pid) or pid in ids:
            return None, "Mã loại cây không hợp lệ"
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 40:
            return None, "Tên loại cây phải có 1-40 ký tự"
        name = " ".join(name.split())
        if name.lower() in names:
            return None, "Tên loại cây bị trùng: " + name
        a, b, m = p.get("start"), p.get("stop"), p.get("min")
        if not (_num(a) and _num(b) and _num(m)):
            return None, "%s: ngưỡng và thời gian phải là số" % name
        if not (0 <= a < b <= 100 and b - a >= 10):
            return None, "%s: cần 0 ≤ bắt đầu < dừng ≤ 100 và cách nhau ít nhất 10" % name
        if not (0.5 <= m <= MAX_RUN_MIN):
            return None, "%s: thời gian tưới từ 0,5 đến %d phút" % (name, MAX_RUN_MIN)
        ids.add(pid)
        names.add(name.lower())
        out.append({"id": pid, "name": name, "start": a, "stop": b, "min": m})
    zs = []
    for z in zones:
        if z is not None and (not isinstance(z, str) or z not in ids):
            return None, "Vùng đang gán loại cây không tồn tại"
        zs.append(z)
    return {"plants": out, "zones": zs}, None


def load_plants():
    with PLANTS_LOCK:
        try:
            data = json.loads(plants_path().read_text(encoding="utf-8"))
            clean, err = validate_plants(data)
            if not err:
                return clean
        except (OSError, ValueError):
            pass
    return json.loads(json.dumps(PLANTS_DEFAULT))


def save_plants(data):
    path = plants_path()
    with PLANTS_LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix="plants-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=1)
            os.replace(tmp, path)
        except Exception:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                      ".svg": "image/svg+xml", ".json": "application/json", ".jpg": "image/jpeg",
                      ".png": "image/png", ".html": "text/html; charset=utf-8", "": "application/octet-stream"}
    server_version = "SmartIrrigation/1.0"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DASH_DIR), **kw)

    # ---------- tien ich ----------
    def log_message(self, fmt, *args):
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cache-Control", getattr(self, "_cc", "no-cache"))
        super().end_headers()

    def _token(self):
        c = SimpleCookie()
        try:
            c.load(self.headers.get("Cookie", ""))
        except Exception:
            return None
        m = c.get(COOKIE)
        return m.value if m else None

    def _user(self):
        return accounts.session_user(self._token())

    def _ip(self):
        return self.client_address[0]

    def _cookie_header(self, token, max_age=None):
        parts = [f"{COOKIE}={token}", "Path=/", "HttpOnly", "SameSite=Lax"]
        if max_age is not None:
            parts.append(f"Max-Age={max_age}")
        if CFG["secure_cookie"] or self.headers.get("X-Forwarded-Proto") == "https":
            parts.append("Secure")
        return "; ".join(parts)

    def _json(self, status, obj, cookie=None):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cc = "no-store"
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def _redirect(self, where):
        self.send_response(HTTPStatus.FOUND)
        self.send_header("Location", where)
        self._cc = "no-store"
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _read_json(self):
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/json":
            return None, "Yêu cầu không hợp lệ"
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return None, "Yêu cầu không hợp lệ"
        if n <= 0 or n > MAX_BODY:
            return None, "Yêu cầu không hợp lệ"
        try:
            data = json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return None, "Yêu cầu không hợp lệ"
        return (data, None) if isinstance(data, dict) else (None, "Yêu cầu không hợp lệ")

    def _same_origin(self):
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return urlparse(origin).netloc == self.headers.get("Host")

    # ---------- GET ----------
    def _is_protected(self):
        """True neu URL tro toi dashboard/index.html (ke ca '/', '//index.html', INDEX.HTML tren Windows...)."""
        fs = self.translate_path(self.path)
        if os.path.isdir(fs):
            fs = os.path.join(fs, "index.html")
        try:
            return os.path.samefile(fs, DASH_DIR / "index.html")
        except OSError:
            return False

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            return self.api_get(path)
        if self._is_protected():
            if not self._user():
                return self._redirect("/login.html")
            self._cc = "no-store"
        return super().do_GET()

    def do_HEAD(self):
        if self._is_protected():
            if not self._user():
                return self._redirect("/login.html")
            self._cc = "no-store"
        return super().do_HEAD()

    def list_directory(self, path):                  # khong liet ke thu muc
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def api_get(self, path):
        if path == "/api/sync/status":
            if not self._user():
                return self._json(401, {"ok": False, "error": "Chưa đăng nhập"})
            try:
                return self._json(200, sync_status.query())
            except (sqlite3.Error, OSError):
                return self._json(503, {"ok": False, "error": "History unavailable"})
        if path.startswith("/api/history/"):
            if not self._user():
                return self._json(401, {"ok": False, "error": "Chưa đăng nhập"})
            kind = path.removeprefix("/api/history/")
            if kind not in sync_store.TABLES:
                return self._json(404, {"ok": False, "error": "Không tìm thấy"})
            try:
                result = history_api.query(kind, urlparse(self.path).query)
            except ValueError as e:
                return self._json(400, {"ok": False, "error": str(e)})
            except (sqlite3.Error, OSError):
                return self._json(503, {"ok": False, "error": "History unavailable"})
            return self._json(200, result)
        if path == "/api/status":
            u = self._user()
            return self._json(200, {
                "ok": True, "user": u and {"name": u["name"], "role": u["role"]},
                "hasUsers": accounts.user_count() > 0, "allowRegister": CFG["allow_register"]})
        if path == "/api/me":
            u = self._user()
            if not u:
                return self._json(401, {"ok": False, "error": "Chưa đăng nhập"})
            return self._json(200, {"ok": True, "user": {"name": u["name"], "role": u["role"]}})
        if path == "/api/plants":
            if not self._user():
                return self._json(401, {"ok": False, "error": "Chưa đăng nhập"})
            return self._json(200, {"ok": True, **load_plants(), "maxRunMin": MAX_RUN_MIN})
        self._json(404, {"ok": False, "error": "Không tìm thấy"})

    # ---------- POST ----------
    def do_POST(self):
        path = urlparse(self.path).path
        if not path.startswith("/api/"):
            return self.send_error(HTTPStatus.NOT_FOUND)
        if path in ("/api/sync", "/api/sync/heartbeat"):
            token = os.environ.get("IRRIGATION_SYNC_TOKEN", "")
            supplied = self.headers.get("Authorization", "")
            if not token or not hmac.compare_digest(supplied.encode(), ("Bearer " + token).encode()):
                return self._json(401, {"ok": False, "error": "Sync unauthorized"})
            data, err = self._read_json()
            if err:
                return self._json(400, {"ok": False, "error": err})
            try:
                if path == "/api/sync/heartbeat":
                    sync_status.report(data)
                    return self._json(200, {"ok": True})
                keys = sync_store.ingest(data)
            except (ValueError, TypeError) as e:
                return self._json(400, {"ok": False, "error": str(e)})
            except (sqlite3.Error, OSError):
                return self._json(503, {"ok": False, "error": "History unavailable"})
            return self._json(200, {"ok": True, "keys": keys})
        if not self._same_origin():
            return self._json(403, {"ok": False, "error": "Yêu cầu bị từ chối"})
        if path == "/api/logout":
            accounts.end_session(self._token())
            return self._json(200, {"ok": True}, cookie=self._cookie_header("", 0))
        data, err = self._read_json()
        if err:
            return self._json(400, {"ok": False, "error": err})
        if path == "/api/plants":
            if not self._user():
                return self._json(401, {"ok": False, "error": "Chưa đăng nhập"})
            clean, err = validate_plants(data)
            if err:
                return self._json(400, {"ok": False, "error": err})
            try:
                save_plants(clean)
            except OSError:
                return self._json(500, {"ok": False, "error": "Máy chủ không ghi được data/plants.json"})
            return self._json(200, {"ok": True, **clean})
        if path == "/api/login":
            return self.api_login(data)
        if path == "/api/register":
            return self.api_register(data)
        self._json(404, {"ok": False, "error": "Không tìm thấy"})

    def _locked(self, secs):
        return self._json(429, {"ok": False, "retryAfter": secs,
                                "error": f"Thử quá nhiều lần. Vui lòng thử lại sau {secs} giây"})

    def api_login(self, d):
        username, password, remember = d.get("username"), d.get("password"), bool(d.get("remember"))
        if not isinstance(username, str) or not isinstance(password, str) or not username or not password \
                or len(username) > 64 or len(password) > accounts.MAX_PASS:
            return self._json(400, {"ok": False, "error": "Vui lòng nhập tên đăng nhập và mật khẩu"})
        k_user, k_ip = f"login|{self._ip()}|{username.lower()}", f"login|{self._ip()}|*"
        left = max(accounts.rate_locked(k_user), accounts.rate_locked(k_ip))
        if left:
            return self._locked(left)
        u = accounts.authenticate(username, password)
        if not u:
            left = max(accounts.rate_hit(k_user, accounts.LOGIN_USER_LIMIT),
                       accounts.rate_hit(k_ip, accounts.LOGIN_IP_LIMIT))
            if left:
                return self._locked(left)
            return self._json(401, {"ok": False, "error": "Sai tên đăng nhập hoặc mật khẩu"})
        accounts.rate_clear(k_user)
        token, ttl = accounts.create_session(u["id"], remember)
        self._json(200, {"ok": True, "user": {"name": u["name"], "role": u["role"]}},
                   cookie=self._cookie_header(token, ttl if remember else None))

    def api_register(self, d):
        if not CFG["allow_register"]:
            return self._json(403, {"ok": False, "error": "Máy chủ đang tắt chức năng đăng ký. Hãy liên hệ quản trị viên"})
        username, password = d.get("username"), d.get("password")
        err = accounts.validate_credentials(username, password)
        if err:
            return self._json(400, {"ok": False, "error": err})
        k = f"register|{self._ip()}"
        left = accounts.rate_locked(k)
        if left:
            return self._locked(left)
        u, err = accounts.create_user(username, password)
        if err:
            return self._json(409, {"ok": False, "error": err})
        accounts.rate_hit(k, accounts.REGISTER_IP_LIMIT)
        token, _ = accounts.create_session(u["id"], False)
        self._json(201, {"ok": True, "user": {"name": u["name"], "role": u["role"]}},
                   cookie=self._cookie_header(token))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="0.0.0.0", help="địa chỉ lắng nghe (mặc định 0.0.0.0: cho cả máy khác trong mạng LAN)")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--no-register", action="store_true", help="tắt đăng ký công khai (chỉ quản trị viên tạo tài khoản bằng manage.py)")
    ap.add_argument("--secure-cookie", action="store_true", help="đặt cờ Secure cho cookie (khi chạy sau HTTPS)")
    ap.add_argument("--db", help="đường dẫn file SQLite (mặc định data/accounts.db)")
    a = ap.parse_args()
    if a.db:
        accounts.DB_PATH = Path(a.db)
    CFG["allow_register"] = not a.no_register
    CFG["secure_cookie"] = a.secure_cookie
    accounts.init_db()
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    shown = "localhost" if a.host in ("0.0.0.0", "") else a.host
    print(f"Dashboard: http://{shown}:{a.port}/   (Ctrl+C để dừng)")
    print(f"Tài khoản lưu tại: {accounts.DB_PATH}")
    if not CFG["allow_register"]:
        print("Đăng ký công khai: TẮT")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng.")


if __name__ == "__main__":
    main()
