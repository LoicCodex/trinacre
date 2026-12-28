"""Opens Trinacre on your computer: python main.py

The site does all the work in the browser. This program only does two things: it hands out the
files, and it passes the site's questions on to Solana, whose public server refuses requests
coming from a web page. It needs no library.
"""
import argparse
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"  # the site stays invisible from other machines
FOLDER = Path(__file__).resolve().parent / "site"
SOLANA = "https://api.mainnet-beta.solana.com"
RATES = "https://loiccodex.github.io/trinacre/rates.json"  # measured again every morning
LARGEST_QUESTION = 200_000  # in bytes: far more than what the site sends
ONE_HOUR = 3600

_rates = {"date": 0, "content": None}


def download(url, data=None, timeout=60):
    request = urllib.request.Request(url, data, {"Content-Type": "application/json", "User-Agent": "trinacre"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def latest_rates():
    """The figures published this morning, or those of the folder if the Internet doesn't answer."""
    if time.time() - _rates["date"] > ONE_HOUR:
        try:
            _rates["content"] = download(RATES, timeout=5)
        except OSError:
            _rates["content"] = None
        _rates["date"] = time.time()
    return _rates["content"] or (FOLDER / "rates.json").read_bytes()


class Site(SimpleHTTPRequestHandler):
    # Some Windows computers announce .js files as plain text, and the browser refuses them
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".woff2": "font/woff2"}

    def comes_from_the_site(self):
        """True if the request comes from this site, and not from another page passing itself off as it."""
        port = self.server.server_port
        hosts = {f"{HOST}:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (not origin or origin.removeprefix("http://") in hosts)

    def do_GET(self):
        if not self.comes_from_the_site():
            self.send_error(403)
        elif self.path.split("?")[0] == "/rates.json":
            self.answer(200, latest_rates())
        else:
            super().do_GET()

    def do_POST(self):
        size = self.headers.get("Content-Length", "")
        if not self.comes_from_the_site() or self.path != "/solana" or not size.isdigit() or int(size) > LARGEST_QUESTION:
            self.send_error(403)
            return
        try:
            self.answer(200, download(SOLANA, self.rfile.read(int(size))))
        except urllib.error.HTTPError as error:
            self.answer(error.code, b"{}")  # 429: the site waits, then asks again
        except OSError:
            self.answer(502, b"{}")

    def answer(self, code, content):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # your changes show up right away
        super().end_headers()

    def log_message(self, *_):
        pass  # nothing to write down: neither pages visited, nor addresses


def main():
    parser = argparse.ArgumentParser(description="Trinacre: your SOL, TON and ETH staking, layer by layer")
    parser.add_argument("--port", type=int, default=8100)
    parser.add_argument("--no-browser", action="store_true", help="don't open the browser")
    options = parser.parse_args()

    ThreadingHTTPServer.allow_reuse_address = False  # otherwise Windows lets two programs share a port
    try:
        server = ThreadingHTTPServer((HOST, options.port), partial(Site, directory=str(FOLDER)))
    except OSError:
        raise SystemExit(f"Port {options.port} is already taken. If it is Trinacre, it is already running: "
                         f"http://{HOST}:{options.port}") from None
    url = f"http://{HOST}:{options.port}"
    print(f"Trinacre is open at {url}")
    print("Keep this window open: closing it stops the site (so does Ctrl+C).")
    if not options.no_browser:
        threading.Timer(.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
