"""Local preview server that behaves like the live site's .htaccess:
clean addresses (/creators serves creators.html, /creators.html redirects to /creators),
the same security headers (read from .htaccess so local testing uses the real policy),
and the same allowlist: only the root pages, assets/, robots.txt, sitemap.xml and
favicon.ico are served. Everything else (supabase/seed with creators' contact details,
.git, tools, docs ...) answers 404, and the server only listens on this computer.

    python -I tools/dev_server.py [port]      (default 5510; .claude/launch.json uses it)
    python -I tools/dev_server.py 5511 --offline
        adds a policy that lets pages talk only to this server, so a preview of /join or /admin
        sends nothing to Supabase (no events, no lookups, no sign-ups). For looking at layouts.
    python -I tools/dev_server.py 5512 --offline --lan
        also listens on the Wi-Fi network, so a phone on the same Wi-Fi can open it (keyboard tests).
        Only with --offline: a page served this way never talks to Supabase.
"""
import http.server, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADERS = re.findall(r'^\s*Header always set ([\w-]+) "(.*?)"\s*(?:"expr=.*")?$', (ROOT / ".htaccess").read_text(encoding="utf-8"), re.M)
SKIP = {"Strict-Transport-Security"}  # localhost is plain http
OFFLINE = "--offline" in sys.argv[1:]
LAN = "--lan" in sys.argv[1:] and OFFLINE   # the Wi-Fi network sees it only when nothing can reach Supabase
# same rule as the allowlist in .htaccess; hidden files (.DS_Store ...) are refused too
PUBLIC = re.compile(r"^/(?:|[A-Za-z0-9_-]+\.html|robots\.txt|sitemap\.xml|favicon\.ico|assets/(?:[^/.][^/]*/)*[^/.][^/]*)$")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".webp": "image/webp", ".svg": "image/svg+xml", ".js": "text/javascript"}
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def end_headers(self):
        for name, value in HEADERS:
            if name not in SKIP:
                self.send_header(name, value.replace("upgrade-insecure-requests", "").rstrip("; "))
        if OFFLINE:  # a second policy only narrows the first: fetch, beacons and form posts stay on this computer
            self.send_header("Content-Security-Policy", "connect-src 'self'; form-action 'self'")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _redirect(self, to):
        self.send_response(301); self.send_header("Location", to); self.end_headers()

    def _route(self):
        """Clean URLs + allowlist. Returns False when the response was already sent."""
        path, _, query = self.path.partition("?")
        path = path.split("#", 1)[0]
        q = "?" + query if query else ""
        m = re.fullmatch(r"/([A-Za-z0-9_-]+)\.html/?", path)
        if m:
            self._redirect(("/" if m.group(1) == "index" else "/" + m.group(1)) + q); return False
        m = re.fullmatch(r"/([A-Za-z0-9_-]+)/?", path)
        if m and (ROOT / f"{m.group(1)}.html").is_file():
            if path.endswith("/") or m.group(1) == "index":
                self._redirect(("/" if m.group(1) == "index" else "/" + m.group(1)) + q); return False
            path = f"/{m.group(1)}.html"
            self.path = path + q
        if "%" in path or ".." in path or not PUBLIC.match(path):
            self.send_error(404); return False
        return True

    def do_GET(self):
        if self._route():
            super().do_GET()

    def do_HEAD(self):
        if self._route():
            super().do_HEAD()

    def list_directory(self, path):  # never list folders (like "Options -Indexes")
        self.send_error(404)
        return None

    def send_error(self, code, message=None, explain=None):
        if code == 404 and (ROOT / "404.html").is_file():
            body = (ROOT / "404.html").read_bytes()
            self.send_response(404); self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body))); self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)


if __name__ == "__main__":
    nums = [a for a in sys.argv[1:] if a.isdigit()]
    port = int(nums[0]) if nums else 5510
    print(f"Serving {ROOT} on http://localhost:{port} ({'this Wi-Fi network too' if LAN else 'this computer only'}; clean URLs + .htaccess headers"
          + ("; offline: nothing reaches Supabase)" if OFFLINE else ")"))
    http.server.ThreadingHTTPServer(("0.0.0.0" if LAN else "127.0.0.1", port), Handler).serve_forever()
