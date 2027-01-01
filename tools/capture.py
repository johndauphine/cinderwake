"""Drive the game in headless Edge on the real GPU and save screenshots.

Usage:
  python tools/capture.py --url "/index.html?x=1" --out shots/a.png
  python tools/capture.py --url "/lab.html" --steps steps.json

steps.json is a list run in order; every key is optional:
  [{"js": "expression (may be async)", "wait": 500, "until": "expr", "out": "shots/b.png"}]

The page is ready when window.__READY is truthy (override with --ready).
Prints JSON: js results, console errors, page exceptions, files written.
Exit code 1 if the page raised errors or never became ready.
Captures queue up and run two at a time, so many agents can call this at once. Use --solo for anything timed.
Standard library only.
"""
import argparse
import base64
import ctypes
import json
import msvcrt
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCK = os.path.join(tempfile.gettempdir(), "cinderwake_capture.lock")
QUEUE = os.path.join(tempfile.gettempdir(), "cinderwake_capture_queue")
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def free_gb():
    """Physical memory available now, in GB."""
    buf = (ctypes.c_uint64 * 8)()
    ctypes.cast(buf, ctypes.POINTER(ctypes.c_uint32))[0] = 64
    return buf[2] / 2**30 if ctypes.windll.kernel32.GlobalMemoryStatusEx(buf) else 99


class Lock:
    """Two capture slots, first come first served. A solo run takes both, so nothing else loads the GPU.
    With less than 7 GB of memory free, captures run one at a time.

    Slots are byte locks, which the OS releases if this process dies. Each waiting run keeps a ticket file fresh, and
    only the oldest fresh ticket may take a slot. --priority tickets sort first.
    """
    SLOTS = (0, 1)
    PATIENCE = 2400

    def __init__(self, priority=False, solo=False):
        self.solo, self.held = solo, []
        os.makedirs(QUEUE, exist_ok=True)
        self.ticket = os.path.join(QUEUE, f"{0 if priority else 1}_{time.time():.3f}_{os.getpid()}")

    def _first(self):
        with open(self.ticket, "w"):
            pass
        for name in sorted(os.listdir(QUEUE)):
            path = os.path.join(QUEUE, name)
            if path == self.ticket:
                return True
            try:
                if time.time() - os.path.getmtime(path) < 10:
                    return False
                os.remove(path)
            except OSError:
                pass
        return True

    def _lock(self, slot, mode):
        self.f.seek(slot)
        msvcrt.locking(self.f.fileno(), mode, 1)

    def _take(self):
        # One game in a browser needs about 2.6 GB, and one that has just started has not taken it yet: leave room for two.
        short = free_gb() < 7
        for slot in self.SLOTS:
            try:
                self._lock(slot, msvcrt.LK_NBLCK)
                self.held.append(slot)
            except OSError:
                continue
            if not self.solo and not short:
                return True
        if len(self.held) == len(self.SLOTS):
            if not self.solo:   # short of memory: start only when no other capture runs, then let the spare slot go
                self._lock(self.held.pop(), msvcrt.LK_UNLCK)
            return True
        self._release()
        return False

    def _release(self):
        for slot in self.held:
            self._lock(slot, msvcrt.LK_UNLCK)
        self.held = []

    def __enter__(self):
        self.f = open(LOCK, "a+")
        end = time.time() + self.PATIENCE
        try:
            while not (self._first() and self._take()):
                if time.time() > end:
                    raise TimeoutError("no capture slot within 40 minutes")
                time.sleep(0.4)
        finally:
            if os.path.exists(self.ticket):
                os.remove(self.ticket)
        return self

    def __exit__(self, *exc):
        self._release()
        self.f.close()


class WS:
    def __init__(self, url):
        host, path = url[5:].split("/", 1)
        name, port = host.split(":")
        self.s = socket.create_connection((name, int(port)), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((
            f"GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n").encode())
        head = b""
        while b"\r\n\r\n" not in head:
            head += self.s.recv(1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise RuntimeError(head.decode(errors="replace"))

    def send(self, text):
        data = text.encode()
        n = len(data)
        head = b"\x81"
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += b"\xfe" + struct.pack(">H", n)
        else:
            head += b"\xff" + struct.pack(">Q", n)
        # A zero mask is valid and keeps the payload as is.
        self.s.sendall(head + b"\0\0\0\0" + data)

    def _read(self, n):
        out = bytearray()
        while len(out) < n:
            part = self.s.recv(min(1 << 20, n - len(out)))
            if not part:
                raise ConnectionError("browser closed the connection")
            out += part
        return bytes(out)

    def recv(self, timeout):
        self.s.settimeout(timeout)
        first = self._read(2)
        self.s.settimeout(60)
        buf = b""
        while True:
            fin, op, n = first[0] & 0x80, first[0] & 15, first[1] & 127
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            body = self._read(n)
            if op in (0, 1, 2):
                buf += body
                if fin:
                    return buf.decode()
            elif op == 8:
                raise ConnectionError("browser closed the connection")
            first = self._read(2)


class Page:
    def __init__(self, ws):
        self.ws, self.id = ws, 0
        self.errors, self.logs = [], []

    def _event(self, m):
        p = m.get("params", {})
        if m.get("method") == "Runtime.exceptionThrown":
            d = p["exceptionDetails"]
            self.errors.append(d.get("exception", {}).get("description") or d.get("text"))
        elif m.get("method") == "Runtime.consoleAPICalled":
            text = " ".join(str(a.get("value", a.get("description", ""))) for a in p["args"])
            (self.errors if p["type"] == "error" else self.logs).append(f"{p['type']}: {text}"[:3000])
        elif m.get("method") == "Log.entryAdded" and p["entry"]["level"] == "error":
            e = p["entry"]
            if "favicon" not in e.get("url", ""):
                self.errors.append(f"{e['text']} {e.get('url', '')}")

    def call(self, method, timeout=120, **params):
        self.id += 1
        me = self.id
        self.ws.send(json.dumps({"id": me, "method": method, "params": params}))
        end = time.time() + timeout
        while True:
            m = json.loads(self.ws.recv(max(0.1, end - time.time())))
            if m.get("id") == me:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m["result"]
            self._event(m)

    def js(self, expr, timeout=120):
        r = self.call("Runtime.evaluate", timeout, expression=expr, awaitPromise=True,
                      returnByValue=True, userGesture=True, replMode=True)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            text = d.get("exception", {}).get("description") or d["text"]
            self.errors.append("step: " + text)
            return {"error": text}
        return r["result"].get("value")

    def until(self, expr, timeout):
        end = time.time() + timeout
        while time.time() < end:
            v = self.js(f"!!({expr})")
            if v is True:
                return True
            if isinstance(v, dict):
                return False
            time.sleep(0.15)
        return False

    def shot(self, path):
        path = path if os.path.isabs(path) else os.path.join(ROOT, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        fmt = "jpeg" if path.lower().endswith((".jpg", ".jpeg")) else "png"
        extra = {"quality": 92} if fmt == "jpeg" else {}
        data = self.call("Page.captureScreenshot", format=fmt, **extra)["data"]
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))
        return path


def gpu_flags(choice):
    if choice == "fast":
        return ["--force-high-performance-gpu"]
    if choice == "default":
        return []
    # Pin the adapter by its LUID, which Windows assigns anew at each boot.
    import winreg
    root = r"SOFTWARE\Microsoft\DirectX"
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, root) as k:
        for i in range(winreg.QueryInfoKey(k)[0]):
            with winreg.OpenKey(k, winreg.EnumKey(k, i)) as s:
                try:
                    name = winreg.QueryValueEx(s, "Description")[0]
                    luid = winreg.QueryValueEx(s, "AdapterLuid")[0]
                except OSError:
                    continue
                if "Intel" in name:
                    return ["--force-low-power-gpu", f"--use-adapter-luid={luid >> 32},{luid & 0xFFFFFFFF}"]
    sys.exit("no Intel adapter found")


def run(a, slot=0):
    steps = [{"out": a.out}] if a.out else []
    if a.steps:
        with open(a.steps, encoding="utf-8-sig") as f:
            steps = json.load(f) + steps
    w, h = (int(v) for v in a.size.split("x"))
    url = a.url if a.url.startswith("http") else f"http://localhost:{a.port}{a.url}"
    # A profile kept per slot saves compiled shaders, which are most of the loading time. Page storage is cleared below.
    profile = tempfile.mkdtemp(prefix="cw_edge_") if a.cold else os.path.join(QUEUE + "_profiles", f"cw_edge_{slot}")
    os.makedirs(profile, exist_ok=True)
    port_file = os.path.join(profile, "DevToolsActivePort")
    if os.path.exists(port_file):
        os.remove(port_file)
    proc = subprocess.Popen([
        EDGE, "--headless=new", f"--user-data-dir={profile}", "--remote-debugging-port=0",
        "--remote-allow-origins=*", "--no-first-run", "--no-default-browser-check",
        "--disable-extensions", "--disable-sync", "--mute-audio", "--hide-scrollbars",
        "--use-angle=d3d11", "--ignore-gpu-blocklist", *gpu_flags(a.gpu),
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
        "--autoplay-policy=no-user-gesture-required", "--force-device-scale-factor=1",
        "--gpu-disk-cache-size-kb=1048576", "--gpu-program-cache-size-kb=524288", "--hide-crash-restore-bubble",
        f"--window-size={w},{h}", "about:blank",
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    report = {"ready": False, "steps": [], "errors": [], "files": []}
    try:
        end = time.time() + 30
        while not (os.path.exists(port_file) and os.path.getsize(port_file)):
            if time.time() > end:
                raise TimeoutError("Edge did not start")
            time.sleep(0.1)
        with open(port_file) as f:
            port = f.readline().strip()
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=10) as r:
            target = next(t for t in json.load(r) if t["type"] == "page")
        page = Page(WS(target["webSocketDebuggerUrl"]))
        for domain in ("Runtime", "Page", "Log"):
            page.call(domain + ".enable")
        page.call("Emulation.setDeviceMetricsOverride", width=w, height=h,
                  deviceScaleFactor=1, mobile=False)
        page.call("Storage.clearDataForOrigin", origin="/".join(url.split("/")[:3]),
                  storageTypes="cookies,local_storage,indexeddb,cache_storage,service_workers")
        t0 = time.time()
        page.call("Page.navigate", url=url)
        time.sleep(0.3)
        report["ready"] = page.until(a.ready, a.timeout)
        report["load_s"] = round(time.time() - t0, 1)
        for s in steps:
            out = {}
            if "js" in s:
                out["js"] = page.js(s["js"])
            if "until" in s:
                out["until"] = page.until(s["until"], s.get("timeout", 60))
            if s.get("wait"):
                time.sleep(s["wait"] / 1000)
            if s.get("out"):
                report["files"].append(page.shot(s["out"]))
            report["steps"].append(out)
        page.js("1")
        report["errors"] = page.errors[:20]
        if a.logs:
            report["logs"] = page.logs[-60:]
        try:
            page.call("Browser.close", timeout=5)
        except Exception:
            pass
    finally:
        try:
            proc.wait(8)
        except subprocess.TimeoutExpired:
            proc.kill()
        time.sleep(0.3)
        if a.cold:
            shutil.rmtree(profile, ignore_errors=True)
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--url", required=True)
    p.add_argument("--out")
    p.add_argument("--steps")
    p.add_argument("--size", default="1920x1080")
    p.add_argument("--port", type=int, default=8123)
    p.add_argument("--ready", default="window.__READY")
    p.add_argument("--timeout", type=float, default=120)
    p.add_argument("--logs", action="store_true")
    p.add_argument("--gpu", choices=["fast", "default", "intel"], default="fast",
                   help="default: whatever Edge picks by itself; intel: also add &power=low-power to the URL")
    p.add_argument("--priority", action="store_true", help="go next in the queue; for the lead's measurements only")
    p.add_argument("--solo", action="store_true",
                   help="run with no other capture alongside, for any timing; automatic for &gpu, &stats, &bench and --gpu intel")
    p.add_argument("--cold", action="store_true",
                   help="start with no saved shaders, as on a first visit; for loading time and hitches from shader compiles")
    args = p.parse_args()
    solo = args.solo or args.gpu == "intel" or bool(re.search(r"[?&](gpu|stats|bench)\b", args.url))
    with Lock(args.priority, solo) as lock:
        result = run(args, lock.held[0])
    result["solo"] = solo
    print(json.dumps(result, indent=1))
    sys.exit(0 if result["ready"] and not result["errors"] else 1)
