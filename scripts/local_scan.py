import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path


class Local(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        name = super().translate_path(path)
        rel = Path(name).relative_to(Path.cwd())
        if not rel.parts:
            rel = Path("index.html")
        return str(
            (
                Path("app")
                if rel.name
                in (
                    "index.html",
                    "audit.js",
                    "field.css",
                    "interactions.js",
                    "gallery.js",
                    "workspace.css",
                )
                else Path("runs/release")
            )
            / rel
        )

    def log_message(self, *a):
        pass


def start():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Local)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
