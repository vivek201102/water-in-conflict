# Local preview server for the viz/ folder, for development only.
# Same as "python -m http.server", but tells the browser not to cache, so a
# normal refresh always loads the latest CSS and JS together.
# Usage (from the project folder): python tools/serve.py   ->  http://127.0.0.1:8765
import functools
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "viz"
PORT = 8765


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = functools.partial(NoCacheHandler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler) as httpd:
        print(f"Serving {ROOT} at http://127.0.0.1:{PORT}")
        httpd.serve_forever()
