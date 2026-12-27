#!/usr/bin/env python3
"""Start Casebook:   python3 casebook.py

Your papers and notes live in ~/CasebookFiles, apart from this program, so you can
replace the program without touching them.

  --data FOLDER     keep them somewhere else
  --port 8770       use another port
  --no-browser      don't open a browser tab
Needs Python 3.9 or newer and nothing else.
"""
import argparse
import sys
import threading
import webbrowser
from pathlib import Path

if sys.version_info < (3, 9):
    sys.exit("Python 3.9 or newer is needed.")
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.server import serve  # noqa: E402
from app.store import data_folder  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description="Casebook")
    ap.add_argument("--data")
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    try:
        casebook, httpd = serve(a.data or data_folder, a.port)
    except ValueError as e:
        sys.exit(str(e))
    except OSError as e:
        sys.exit(f"Could not start on port {a.port} ({e.strerror}). Casebook may already be running; "
                 f"otherwise try: python3 casebook.py --port {a.port + 1}")
    url = f"http://127.0.0.1:{a.port}/"
    print(f"Casebook is running at {url}\nYour files are in {casebook.root}\nTo stop it, choose Shut down in the app or press Ctrl+C here.")
    if not a.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    casebook.backups.watch()
    try:
        httpd.serve_forever()
        print("Shut down from the app.")
    except KeyboardInterrupt:
        print("\nStopped.")
    httpd.server_close()
    for lock in (casebook.backups.lock, casebook.lock):  # let a backup or a save that has begun finish
        lock.acquire(timeout=20)


if __name__ == "__main__":
    main()
