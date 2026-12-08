"""Serve the dashboard and its local archive on the loopback interface."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from trending import ROOT, encode

ASSETS = {
    "dashboard.html": "text/html; charset=utf-8",
    "project.html": "text/html; charset=utf-8",
    "assets/app.js": "text/javascript",
    "assets/style.css": "text/css",
    "assets/vendor/marked.umd.js": "text/javascript",
}


class DashboardHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path.removeprefix("/")
        folder = ROOT
        if path.startswith("examples/"):
            folder = ROOT / "examples"
            path = path.removeprefix("examples/")
        path = path or "dashboard.html"
        try:
            if path == "api/snapshots":
                days = {p.stem: json.loads(p.read_bytes())
                        for p in sorted((folder / "data/daily").glob("*.json"))}
                self.respond(encode(days), "application/json")
            elif path in ASSETS:
                self.respond((folder / path).read_bytes(), ASSETS[path])
            else:
                self.send_error(404)
        except FileNotFoundError:
            self.send_error(404)
        except (OSError, ValueError):
            self.send_error(500, "Cannot read archive")

    def respond(self, body, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), DashboardHandler) as server:
        print(f"看板地址 http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
