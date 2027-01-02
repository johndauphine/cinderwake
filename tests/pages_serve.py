"""Serves a folder the way GitHub Pages does: exact letter case, no dot folders, 404 otherwise. Logs bad requests and total bytes."""
import sys, os, json, urllib.parse, threading
sys.path.insert(0, sys.argv[3])
import importlib.util
spec = importlib.util.spec_from_file_location('serve', os.path.join(sys.argv[2], 'tools', 'serve.py')); serve = importlib.util.module_from_spec(spec); spec.loader.exec_module(serve)
ROOT = sys.argv[2]; names = {os.path.relpath(os.path.join(d, f), ROOT).replace('\\', '/') for d, _, fs in os.walk(ROOT) for f in fs}
log = {'bytes': 0, 'files': 0, 'bad': []}; lock = threading.Lock()
class H(serve.Handler):
    def do_GET(self):
        p = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).lstrip('/')
        if p == '__log': b = json.dumps(log).encode(); self.send_response(200); self.send_header('Content-Length', str(len(b))); serve.SimpleHTTPRequestHandler.end_headers(self); self.wfile.write(b); return
        q = p + 'index.html' if p.endswith('/') or not p else p
        with lock:
            if q not in names: log['bad'].append(p); ok = False
            else: ok = True; log['files'] += 1; log['bytes'] += os.path.getsize(os.path.join(ROOT, q))
        if not ok: self.send_error(404); return
        super().do_GET()
serve.Server(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
