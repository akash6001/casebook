"""Local web server: a small JSON API over the files, plus the page itself."""
from __future__ import annotations

import base64
import hashlib
import json
import mimetypes
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import TCPServer

from . import biblio, related
from .notes import parse_note
from .backup import Backups
from .store import Casebook, as_list, paper_key

WEB = Path(__file__).resolve().parent / "web"
# said here, because on Windows other programs can change what these are
for t, e in (("text/javascript", ".mjs"), ("text/javascript", ".js"), ("text/css", ".css"), ("text/html", ".html"), ("image/svg+xml", ".svg"), ("application/pdf", ".pdf"), ("font/woff2", ".woff2"), ("video/mp4", ".mp4"),
             ("video/webm", ".webm"), ("application/wasm", ".wasm")):
    mimetypes.add_type(t, e)
MAX_UPLOAD = 300 * 1024 * 1024
TEXTY = re.compile(r"\.(py|m|jl|r|js|mjs|ts|c|cc|cpp|h|hpp|rs|sh|java|lua|xml|urdf|sdf|mjcf|launch|csv|json|yaml|yml|txt|md|ipynb|html?|toml|cfg|ini|cmake|tex|bib)$", re.I)


# how to start this app again, shown when a page loses it
PASS = secrets.token_urlsafe(16)


def start_command(args, folder=Path(__file__).resolve().parent.parent, windows=os.name == "nt") -> str:
    args = [a for a in args if a != "--no-browser"]
    if windows:  # one command that both PowerShell and the older prompt understand
        return subprocess.list2cmdline(["py" if shutil.which("py") else "python", f"{folder}\\casebook.py", *args])
    return f"cd {shlex.quote(str(folder))} && python3 casebook.py" + "".join(" " + shlex.quote(a) for a in args)


START = start_command(sys.argv[1:])


class Tabs:
    """The pages that are open in a browser, so with the icon Casebook can quit after the last one.

    Each page keeps a line open to the app, which drops when the page is gone, also when the browser quits or crashes.  A
    line that drops from a page nobody was looking at doesn't end anything: browsers put such pages to sleep to save memory."""
    WAIT = 10  # seconds: a reload closes the page and opens it again

    def __init__(self):
        self.lines, self.seen, self.lock, self.busy, self.last, self.closed = {}, {}, threading.Lock(), 0, 0.0, False

    def join(self, tab, n):
        with self.lock:
            left = self.lines.get(tab, 0) + n
            if left > 0:
                self.lines[tab] = left
                if n > 0:
                    self.seen.pop(tab, None)
                return
            self.lines.pop(tab, None)
            self.closed, self.last = self.seen.pop(tab, "hidden") != "hidden", time.monotonic()

    def tell(self, tab, state):
        """A page says that it's looked at, hidden or closing."""
        with self.lock:
            if tab in self.lines:
                if self.seen.get(tab) != "closing":
                    self.seen[tab] = state
            elif state == "closing":  # its line dropped first
                self.closed, self.last = True, time.monotonic()

    def work(self, n):
        with self.lock:
            self.busy += n
            self.last = time.monotonic()

    def over(self) -> bool:
        with self.lock:
            return self.closed and not self.lines and not self.busy and time.monotonic() - self.last > self.WAIT

    def watch(self, stop):
        while not self.over():
            time.sleep(.5)
        stop()


def no_answer() -> str:
    return "Semantic Scholar didn't answer. It may be busy, or you may be offline. Try again in a minute" + ("." if related.KEY else ", or add a free key of your own in Settings.")


def make_handler(casebook: Casebook, tabs: Tabs):
    backups = casebook.backups

    class H(BaseHTTPRequestHandler):
        server_version = "Casebook/1.0"
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            if os.environ.get("CASEBOOK_VERBOSE"):
                super().log_message(fmt, *args)

        def reply(self, data: bytes, ctype, code=200, headers=None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def ok(self, obj=None, code=200):
            self.reply(json.dumps({"ok": True} if obj is None else obj, default=str).encode(), "application/json; charset=utf-8", code)

        def file(self, p: Path, headers=None, ctype=None):
            if not p.is_file():
                return self.ok({"error": "not found"}, 404)
            size = p.stat().st_size
            ctype = ctype or mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            start, end, code = 0, size - 1, 200
            m = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
            if m and size and (m.group(1) or m.group(2)):
                start = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2)))
                end = min(int(m.group(2)), size - 1) if m.group(1) and m.group(2) else size - 1
                if start > end:
                    return self.reply(b"", ctype, 416, {"Content-Range": f"bytes */{size}"})
                code = 206
            self.send_response(code)
            if code == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-cache")
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            with open(p, "rb") as f:
                f.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = f.read(min(1 << 16, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)

        def raw_body(self):
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_UPLOAD:
                self.close_connection = True
                raise ValueError("That file is larger than 300 MB. Copy it into the folder yourself instead.")
            return self.rfile.read(n) if n else b""

        def allowed(self, write):
            """Only pages served from this machine may talk to the app: it can
            write files, so other websites are refused (also by a renamed host)."""
            host = self.headers.get("Host", "")
            if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost"):
                return False
            origin = self.headers.get("Origin")
            # A page from the code folder runs walled off, so its own scripts and pictures count as cross-site.
            # Its address holds a password for this run, which other websites can't guess.
            if self.path.startswith(f"/code/~{PASS}/") and not write:
                return True
            if self.headers.get("Sec-Fetch-Site") == "cross-site" and (write or self.headers.get("Sec-Fetch-Mode") != "navigate"):
                return False
            return not write or not origin or urllib.parse.urlparse(origin).netloc == host

        def do_GET(self):
            self.route("GET")

        def do_POST(self):
            self.route("POST")

        def do_PUT(self):
            self.route("PUT")

        def do_DELETE(self):
            self.route("DELETE")

        def route(self, method):
            if self.path == "/api/ping":  # only asks if the app is there
                return self.answer(method)
            if self.path.startswith("/api/line?") and method == "GET":
                return self.line(self.path.partition("?")[2][:80])
            tabs.work(1)
            try:
                self.answer(method)
            finally:
                tabs.work(-1)

        def line(self, tab):
            """A WebSocket that stays quiet: all that counts is that it's there, until the page goes."""
            self.close_connection = True
            key = self.headers.get("Sec-WebSocket-Key")
            if not key or not self.allowed(True):
                return self.ok({"error": "request refused"}, 403)
            self.send_response(101)
            self.send_header("Upgrade", "websocket")
            self.send_header("Connection", "Upgrade")
            self.send_header("Sec-WebSocket-Accept", base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode())
            self.end_headers()
            tabs.join(tab, 1)
            try:
                while True:
                    got = self.connection.recv(1024)
                    if not got or got[0] & 15 == 8:  # gone, or says goodbye
                        return
            except OSError:
                pass
            finally:
                tabs.join(tab, -1)

        def answer(self, method):
            u = urllib.parse.urlparse(self.path)
            path, q = u.path, {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
            try:
                # read the body first, or a refused request would upset the next one on this connection
                data = self.raw_body() if method != "GET" else b""
                if not self.allowed(method != "GET"):
                    return self.ok({"error": "request from another site refused"}, 403)
                if path.startswith("/api/"):
                    return self.api(method, path[5:], q, data)
                if path.startswith("/pdf/"):
                    p = casebook.pdf(casebook.check_id(path[5:]))
                    return self.file(p, ctype="application/pdf") if p else self.ok({"error": "no PDF"}, 404)
                if path.startswith("/code/"):
                    rel = path[6:].removeprefix(f"~{PASS}/")
                    p = casebook.code_path(urllib.parse.unquote(rel))
                    if q.get("source"):
                        if not TEXTY.search(p.name) or p.stat().st_size > 2_000_000:
                            raise ValueError("This file can't be shown as text here. Open it in your editor.")
                        return self.file(p, ctype="text/plain; charset=utf-8")
                    if rel == path[6:] and p.is_file() and re.search(r"\.html?$", p.name, re.I):
                        return self.reply(b"", "text/plain", 302, {"Location": f"/code/~{PASS}/{rel}"})
                    # A page runs walled off, because it may be someone else's: it can't read or change anything here.
                    return self.file(p, {"Content-Security-Policy": "sandbox allow-scripts allow-pointer-lock"})
                rel = urllib.parse.unquote(path.lstrip("/")) or "index.html"
                p = (WEB / rel).resolve()
                if WEB not in p.parents:
                    raise ValueError("bad path")
                return self.file(p)
            except (BrokenPipeError, ConnectionResetError):
                return
            except KeyError as e:
                self.ok({"error": str(e.args[0]) if e.args else "not found"}, 404)
            except (ValueError, TypeError) as e:
                self.ok({"error": str(e)}, 400)
            except Exception as e:  # pragma: no cover
                traceback.print_exc()
                self.ok({"error": f"{type(e).__name__}: {e}"}, 500)

        # ------------------------------------------------------------ API
        def api(self, method, ep, q, data):
            fn = getattr(self, f"{method.lower()}_{ep.replace('/', '_').replace('-', '_')}", None)
            if not fn:
                return self.ok({"error": f"no such call: {method} {ep}"}, 404)
            if method == "GET" or ep in ("upload", "code/file"):
                return fn(q, data) if method != "GET" else fn(q)
            b = json.loads(data) if data else {}
            if not isinstance(b, dict):
                raise ValueError("bad request")
            return fn(b, q)

        def get_state(self, q):
            self.ok({**casebook.state(), "start": START, "icon": bool(os.environ.get("CASEBOOK_ICON"))})

        def get_paper(self, q):
            p = casebook.paper(q["key"])
            ann = casebook.json(casebook.path("paper", q["key"]).parent / "annotations.json", {"items": []})
            self.ok({**p, "annotations": ann})

        def put_paper(self, b, q):
            m = {k: v for k, v in (b.get("meta") or {}).items() if re.fullmatch(r"[a-z]+", k) and k not in ("key", "pdf")}
            for k in ("tags", "prereqs"):
                if k in m:
                    m[k] = list(dict.fromkeys(x.lower() for x in as_list(m[k])))
            if "status" in m and m["status"] not in ("to-read", "reading", "read"):
                raise ValueError("unknown status")
            if m.get("status") == "read":
                m["finished"] = str(b.get("date") or time.strftime("%Y-%m-%d"))
            casebook.edit("paper", b["key"], m, b.get("body"), b.get("base"))
            self.ok(casebook.paper(b["key"]))

        def put_annotations(self, b, q):
            if not isinstance(b.get("items"), list):
                raise ValueError("bad highlights")
            b["changed"] = casebook.now()
            casebook.dump(casebook.need("paper", q["key"]).parent / "annotations.json", b)
            self.ok()

        def get_unread(self, q):
            self.ok(casebook.unread())

        def post_text(self, b, q):
            casebook.set_text(b["key"], str(b.get("text", "")), str(b.get("pdf", "")))
            self.ok()

        def post_upload(self, q, data):
            if not data[:1024].lstrip().startswith(b"%PDF-"):
                raise ValueError("That file is not a PDF.")
            d = casebook.root / ".cache" / "uploads"
            d.mkdir(exist_ok=True)
            name = f"{time.time_ns()}.pdf"
            (d / name).write_bytes(data)
            self.ok({"upload": name})

        def upload_path(self, name):
            if not name:
                return None
            if not re.fullmatch(r"\d+\.pdf", str(name)):
                raise ValueError("bad upload")
            p = casebook.root / ".cache" / "uploads" / name
            if not p.exists():
                raise ValueError("The uploaded file is gone. Drop it again.")
            return p

        def post_lookup(self, b, q):
            """An arXiv id, a DOI, a link, or the text of a reference."""
            text = str(b.get("text") or "").strip()
            kind, ident = biblio.detect_identifier(text)
            try:
                if kind:
                    meta, sure = (biblio.arxiv_lookup if kind == "arxiv" else biblio.doi_lookup)(ident), True
                else:
                    meta, sure = biblio.reference_lookup(text)
            except Exception as e:
                return self.ok({"meta": {**biblio.guess_reference(text), **({kind: ident} if kind else {})}, "sure": False, "offline": True,
                                "error": f"The lookup didn't work ({type(e).__name__})."})
            if not meta:
                return self.ok({"meta": biblio.guess_reference(text), "sure": False, "error": "Nothing was found for this."})
            meta["have"] = casebook.find_paper(meta.get("doi", ""), meta.get("arxiv", ""), meta.get("title", "")) or ""
            self.ok({"meta": meta, "sure": sure})

        def get_related(self, q):
            try:
                self.ok(casebook.related(q["key"], bool(q.get("again"))))
            except (related.Busy, OSError, json.JSONDecodeError):
                raise ValueError(no_answer())

        def get_related_summaries(self, q):
            try:
                self.ok({"short": casebook.summaries(q["key"])})
            except (related.Busy, OSError, json.JSONDecodeError):
                raise ValueError("Semantic Scholar didn't send the one-line summaries.")

        def get_helpful(self, q):
            self.ok(casebook.helpful(q["id"], q.get("words", "")))

        def get_suggested(self, q):
            self.ok(casebook.suggested(q["id"]))

        def post_suggested(self, b, q):
            """Asks Semantic Scholar, so it is only called when the person presses the button."""
            try:
                self.ok(casebook.suggested(b["id"], str(b.get("words") or "")))
            except (related.Busy, OSError, json.JSONDecodeError):
                raise ValueError(no_answer())

        def post_people(self, b, q):
            self.ok({"ids": casebook.add_people(b.get("people") or [])})

        def put_person(self, b, q):
            casebook.edit("person", casebook.check_id(b.get("id")), {"star": "yes" if b.get("star") else ""})
            self.ok()

        def post_written(self, b, q):
            """Asks Semantic Scholar, so it is only called when the person presses the button."""
            try:
                self.ok(casebook.written(str(b.get("last") or ""), str(b.get("first") or ""), [str(k) for k in b.get("keys") or []]))
            except (related.Busy, OSError, json.JSONDecodeError):
                raise ValueError(no_answer())

        def post_split(self, b, q):
            self.ok({"items": biblio.split_references(str(b.get("text") or ""))[:300]})

        def post_paper(self, b, q):
            meta = dict(b.get("meta") or {})
            if not str(meta.get("title") or "").strip():
                raise ValueError("The paper needs a title.")
            if isinstance(meta.get("authors"), str):
                meta["authors"] = [x.strip() for x in re.split(r";|\n", meta["authors"]) if x.strip()]
            if re.fullmatch(r"\d{4}", str(meta.get("year") or "")):
                meta["year"] = int(meta["year"])
            url = meta.get("_pdf_url")
            if url and not re.match(r"https://(export\.)?arxiv\.org/pdf/", str(url)):
                url = None
            if meta.get("folder"):
                meta["folder"] = casebook.add_folder(meta["folder"])
            self.ok(casebook.add_paper(meta, self.upload_path(b.get("upload")), url))

        def put_shelf(self, b, q):
            casebook.set_shelf(as_list(b.get("keys")), b.get("shelf"), b.get("folder") or "")
            self.ok()

        def post_folder(self, b, q):
            self.ok({"name": casebook.add_folder(b.get("name"))})

        def post_folder_rename(self, b, q):
            self.ok({"name": casebook.rename_folder(b.get("from"), b.get("to"))})

        def post_attach(self, b, q):
            casebook.attach_pdf(b["key"], self.upload_path(b["upload"]), bool(b.get("replace")))
            self.ok()

        def post_bibtex(self, b, q):
            entries = [e for e in biblio.parse_bibtex(str(b.get("text") or "")) if e.get("title")]
            if not entries:
                raise ValueError("No BibTeX entries were found in that text.")
            self.ok({"added": [casebook.add_paper(e) for e in entries]})

        def get_bibtex(self, q):
            keys = [k for k in q.get("keys", "").split(",") if k] or casebook.ids("paper")
            out = "\n\n".join(biblio.to_bibtex({**casebook.paper(k)["meta"], "key": k}) for k in keys) + "\n"
            self.reply(out.encode(), "text/plain; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="papers.bib"'} if q.get("download") else None)

        def delete_item(self, b, q):
            if q.get("kind") not in ("paper", "question", "note", "term", "skill", "video", "code", "person"):
                raise ValueError("unknown kind")
            self.ok({"trash": str(casebook.trash(q["kind"], q["id"]))})

        def post_question(self, b, q):
            self.ok({"id": casebook.add_question(b)})

        def put_question(self, b, q):
            casebook.edit_question(b["id"], b)
            self.ok()

        def get_video_check(self, q):
            link, start = biblio.youtube_link(q.get("link"))
            have = casebook.have_video(link, start)
            self.ok({"link": link, "start": start, "have": have, **({} if have else biblio.youtube_lookup(link))})

        def post_video(self, b, q):
            self.ok({"id": casebook.save_video({**b, "id": ""})})

        def put_video(self, b, q):
            self.ok({"id": casebook.save_video({**b, "id": casebook.check_id(b.get("id"))})})

        def post_video_category(self, b, q):
            casebook.rename_category(str(b.get("from") or ""), b.get("to"))
            self.ok()

        def put_skill(self, b, q):
            self.ok({"id": casebook.save_skill(b)})

        def put_skill_hide(self, b, q):
            casebook.hide_skill(b.get("id"), b.get("hidden"))
            self.ok()

        def post_term(self, b, q):
            self.ok({"id": casebook.save_term({**b, "id": ""})})

        def put_term(self, b, q):
            self.ok({"id": casebook.save_term({**b, "id": casebook.check_id(b.get("id"))})})

        def get_stands_for(self, q):
            casebook.need("paper", q["key"])
            self.ok({"text": casebook.stands_for(q.get("term", ""), q["key"])})

        def put_tag(self, b, q):
            self.ok({"id": casebook.edit_tag(b)})

        def post_tag_rename(self, b, q):
            casebook.rename_tag(b["from"], b.get("to") or "")
            self.ok()

        def post_tag_papers(self, b, q):
            casebook.tag_papers(b["name"], as_list(b["keys"]), bool(b.get("first")))
            self.ok()

        def post_note_check(self, b, q):
            p = parse_note(str(b.get("text") or ""))
            self.ok({**p, "match": casebook.match_note(p, str(b.get("question") or ""), str(b.get("paper") or ""))})

        def post_note(self, b, q):
            self.ok(casebook.save_note(b))

        def get_note(self, q):
            self.ok(casebook.note(q["id"]))

        def put_note(self, b, q):
            casebook.edit_note(b["id"], str(b.get("own") or ""), b.get("base"))
            self.ok()

        def post_code_file(self, q, data):
            self.ok({"file": casebook.add_code(q.get("name", "file"), data)})

        def post_code(self, b, q):
            self.ok({"id": casebook.save_code({**b, "id": ""})})

        def put_code(self, b, q):
            self.ok({"id": casebook.save_code({**b, "id": casebook.check_id(b.get("id"))})})

        def post_code_category(self, b, q):
            casebook.rename_category(str(b.get("from") or ""), b.get("to"), "code")
            self.ok()

        def get_ping(self, q):
            self.ok()

        def put_pdf_trouble(self, b, q):
            why = b.get("why") or ""
            if why not in ("", "damaged", "locked"):
                raise ValueError("unknown problem")
            casebook.pdf_trouble(q["key"], why)
            self.ok()

        def put_opened(self, b, q):
            self.ok({"opened": casebook.mark_opened(q["key"])})

        def post_beat(self, b, q):
            casebook.beat(b)
            self.ok()

        def post_reset(self, b, q):
            keys = None if b.get("all") is True else as_list(b.get("keys"))
            if keys == []:
                raise ValueError("no papers chosen")
            self.ok({"trash": casebook.reset(keys, as_list(b.get("what")))})

        def get_scholar_key(self, q):
            self.ok({"set": bool(related.KEY)})  # the key itself never goes back to the page

        def put_scholar_key(self, b, q):
            casebook.set_scholar_key(b.get("key"))
            self.ok({"set": bool(related.KEY)})

        def get_backup(self, q):
            p = casebook.root / ".cache" / f"backup-{time.time_ns()}.zip"
            try:
                backups.zip_to(p)
                self.file(p, {"Content-Disposition": f'attachment; filename="casebook-{time.strftime("%Y-%m-%d")}.zip"'}, "application/zip")
            finally:
                p.unlink(missing_ok=True)

        def get_backups(self, q):
            self.ok(backups.info())

        def put_backups(self, b, q):
            if "folder" in b:
                backups.set_folder(str(b["folder"] or ""))
            if "auto" in b:
                backups.save(auto=bool(b["auto"]))
            self.ok(backups.info())

        def post_backups(self, b, q):
            self.ok({"name": backups.run()})

        def post_restore(self, b, q):
            self.ok({"trash": backups.restore(str(b.get("name") or ""))})

        def get_stats(self, q):
            self.ok({"sessions": casebook.sessions()})

        def get_search(self, q):
            self.ok(casebook.search(q.get("q", "")))

        def get_hub(self, q):
            folder = q.get("folder") or next((str(p) for p in (WEB.parents[2] / "robotics-hub", Path.home() / "code/robotics-hub",
                                                              Path.home() / "robotics-hub", Path.home() / "Documents/robotics-hub")
                                              if (p / "hubs").is_dir()), "")
            self.ok({"folder": folder, "papers": casebook.hub_papers(folder) if folder else []})

        def post_hub(self, b, q):
            self.ok(casebook.import_hub(b["folder"], b.get("keys")))

        def post_tab(self, b, q):
            tabs.tell(str(b["id"])[:80], b.get("state"))
            self.ok()

        def post_shutdown(self, b, q):
            """Answer first, then stop: the page needs to hear that it worked."""
            self.close_connection = True
            self.ok()
            threading.Thread(target=self.server.shutdown, daemon=True).start()

    return H


class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"  # on Windows that would let two copies share a port

    def server_bind(self):
        """The usual way also looks up this computer's name, which nothing here uses and which can take half a minute on a Mac."""
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        """A browser that closes a connection early is normal, so only print real problems."""
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def serve(root, port=8770):
    # take the port first: if the app is already running, its folder must not be touched
    httpd = Server(("127.0.0.1", port), BaseHTTPRequestHandler)
    try:
        folder = Path(root() if callable(root) else root).expanduser()
        if (folder / "casebook.py").exists():
            raise ValueError(f"{folder} holds the app itself. Pick another folder for your files, so they can't end up on GitHub.")
        casebook = Casebook(folder)
        casebook.backups = Backups(casebook)
    except BaseException:
        httpd.server_close()
        raise
    httpd.tabs = Tabs()
    httpd.RequestHandlerClass = make_handler(casebook, httpd.tabs)
    httpd.daemon_threads = True
    return casebook, httpd
