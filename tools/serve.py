"""Static dev server for CINDERWAKE. Usage: python tools/serve.py [port]"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Server(ThreadingHTTPServer):
    # The default of 5 refuses connections while the game loads its textures.
    request_queue_size = 256

    def handle_error(self, request, client_address):
        # A browser that closes its connections is normal; anything else still prints.
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


class Handler(SimpleHTTPRequestHandler):
    # Keep connections open, so a page load reuses a few instead of opening hundreds.
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    timeout = 60

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".glsl": "text/plain",
        ".wasm": "application/wasm",
    }

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Only failures are interesting.
        if len(args) > 1 and str(args[1])[:1] in "45":
            sys.stderr.write("%s\n" % (fmt % args))


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    print(f"CINDERWAKE on http://localhost:{port}/", flush=True)
    Server(("127.0.0.1", port), Handler).serve_forever()
