"""Local dev server for Card Table.

Same as `python3 -m http.server`, but tells the browser not to cache files,
so you always see your latest changes when you refresh.

Usage:  python3 serve.py        then open http://localhost:8771
"""
import functools
import http.server
import os

PORT = 8771


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(NoCacheHandler, directory=here)
    print(f"Serving on http://localhost:{PORT}  (Ctrl+C to stop)")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
