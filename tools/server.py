"""Local web server for the game. Python's default server drops connections when a page loads many files at once."""
import functools, gzip, http.server, pathlib, sys

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128

packed = {}  # path -> (modified time, compressed bytes)

class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        file = pathlib.Path(self.translate_path(self.path))
        if file.is_dir():
            file = file / "index.html"
        if file.suffix not in (".html", ".js", ".json", ".css", ".svg") or not file.is_file() or "gzip" not in self.headers.get("Accept-Encoding", ""):
            return super().do_GET()
        info = file.stat()
        tag = f'"{info.st_mtime_ns:x}-{info.st_size:x}"'
        if self.headers.get("If-None-Match") == tag:
            self.send_response(304)
            self.send_header("ETag", tag)
            return self.end_headers()
        if packed.get(file, (0,))[0] != info.st_mtime_ns:
            packed[file] = (info.st_mtime_ns, gzip.compress(file.read_bytes(), 9))
        body = packed[file][1]
        self.send_response(200)
        for name, value in (("Content-Type", self.guess_type(str(file))), ("Content-Encoding", "gzip"), ("Content-Length", len(body)), ("ETag", tag), ("X-Full-Size", info.st_size)):
            self.send_header(name, str(value))
        self.end_headers()
        self.wfile.write(body)
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *args):
        pass

def start(port, folder=None):
    return Server(("127.0.0.1", port), functools.partial(Handler, directory=str(folder or SITE)))

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = start(port)
    print(f"The game runs at http://localhost:{port}  (close this window to stop)", flush=True)
    server.serve_forever()
