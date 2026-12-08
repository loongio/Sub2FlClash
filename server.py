"""Sub2FlClash stateless static HTTP server listening on http://0.0.0.0:5283.

All proxy link parsing, chain-proxy configuration, and subscription generation
are executed 100% locally in the user's browser. This server serves static
assets only and never receives, processes, or stores any node link data.
"""

from __future__ import annotations

import json
import os
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

_STATIC_ROUTES: dict[str, tuple[str, str]] = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/converter.js": ("converter.js", "application/javascript; charset=utf-8"),
}


class Sub2FlClashHandler(BaseHTTPRequestHandler):
    server_version = "Sub2FlClash/2.0"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, status: int, data: dict[str, Any]) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8")

    def do_GET(self) -> None:
        path = urlparse(self.path).path

        if path == "/health":
            self._send_json(HTTPStatus.OK, {"status": "ok", "mode": "client-only"})
            return

        route = _STATIC_ROUTES.get(path)
        if route is not None:
            filename, content_type = route
            file_path = STATIC_DIR / filename
            if not file_path.exists():
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"{filename} not found"})
                return
            self._send_bytes(HTTPStatus.OK, file_path.read_bytes(), content_type)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_POST(self) -> None:
        self._send_json(
            HTTPStatus.METHOD_NOT_ALLOWED,
            {"error": "Method not allowed; all data is processed locally in the browser"},
        )


def run_server() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5283"))
    server = ThreadingHTTPServer((host, port), Sub2FlClashHandler)
    print(f"Sub2FlClash (client-only static server) listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
