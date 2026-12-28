"""The small local server only answers the site, and only passes questions on to Solana. Run: python -m unittest discover tests"""
import http.client
import sys
import threading
import unittest
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import main  # noqa: E402


class Server(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer((main.HOST, 0), partial(main.Site, directory=str(main.FOLDER)))
        self.port = self.server.server_port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, method, path, body=None, **headers):
        connection = http.client.HTTPConnection(main.HOST, self.port, timeout=10)
        self.addCleanup(connection.close)
        connection.request(method, path, body, headers)
        response = connection.getresponse()
        return response.status, response.read()

    def test_gives_the_page(self):
        code, page = self.ask("GET", "/")
        self.assertEqual(code, 200)
        self.assertIn(b"Trinacre", page)

    def test_passes_questions_on_to_solana(self):
        with mock.patch.object(main, "download", return_value=b"[1]") as sent:
            self.assertEqual(self.ask("POST", "/solana", b"[]"), (200, b"[1]"))
        sent.assert_called_once_with(main.SOLANA, b"[]")

    def test_refuses_other_sites(self):
        with mock.patch.object(main, "download") as sent:
            for headers in ({"Origin": "https://pirate.example"}, {"Host": "pirate.example"}):
                self.assertEqual(self.ask("POST", "/solana", b"[]", **headers)[0], 403)
            self.assertEqual(self.ask("POST", "/elsewhere", b"[]")[0], 403)
        sent.assert_not_called()

    def test_uses_the_rates_of_the_folder_without_internet(self):
        main._rates.update(date=0, content=None)
        with mock.patch.object(main, "download", side_effect=OSError):
            code, rates = self.ask("GET", "/rates.json")
        self.assertEqual(code, 200)
        self.assertIn(b'"tokens"', rates)


if __name__ == "__main__":
    unittest.main()
