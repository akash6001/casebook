"""Casebook's files.

Everything is a plain file in one folder (by default ~/CasebookFiles), so it can be
read, searched, backed up and edited without this app:

  papers/<key>/paper.md        citation, status, tags, prerequisites, your notes
  papers/<key>/<key>.pdf       the paper
  papers/<key>/annotations.json  highlights
  questions/<id>.md            a question (detour), where it came from, your answer
  tags/<id>.md                 your note on a tag, and whether you know it already
  terms/<id>.md                a word or abbreviation, what it means and where you met it
  people/<id>.md               someone you follow: their name, and whether they have a star
  claude-notes/<id>.md         a pasted AI note: its words, then your own words
  skills/<id>.md               an AI prompt you wrote, changed or hid
  videos/<id>.md               a YouTube link, its category and your note
  code/<id>.md                 a script or a GitHub link, its category and your note
  code/files/                  the scripts, animations and simulations themselves
  reading/log-YYYY-MM.json     active reading time
  .trash/                      whatever you deleted
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import threading
import time
import unicodedata
from pathlib import Path

from . import answers, biblio, related
from .notes import join_own, outside_code, parse_note, split_own

FM_RE = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|\Z)", re.S)
STATUS = ("to-read", "reading", "read")
QSTATUS = ("open", "answered", "dropped")


# ---------------------------------------------------------------- header format

def _scalar(v: str):
    v = v.strip()
    if v == "":
        return ""
    if v[0] == '"' and v[-1] == '"' and len(v) >= 2:
        try:
            return json.loads(v)
        except ValueError:
            return v[1:-1]
    if v[0] == "'" and v[-1] == "'" and len(v) >= 2:
        return v[1:-1].replace("''", "'")
    if v.startswith("["):
        return _inline_list(v)
    if re.fullmatch(r"-?\d{1,9}", v) and not (len(v) > 1 and v[0] == "0"):
        return int(v)
    return {"true": True, "false": False}.get(v, v)


def _inline_list(v: str):
    inner = v[1:-1] if v.endswith("]") else v[1:]
    items, cur, q, i = [], "", None, 0
    while i < len(inner):
        c = inner[i]
        if q:
            if c == "\\" and q == '"' and i + 1 < len(inner):
                cur += c + inner[i + 1]
                i += 2
                continue
            cur += c
            q = None if c == q else q
        elif c in "\"'" and not cur.strip():
            q = c
            cur += c
        elif c == ",":
            items.append(cur)
            cur = ""
        else:
            cur += c
        i += 1
    items.append(cur)
    return [_scalar(x) for x in items if x.strip()]


def parse_md(text: str):
    text = text.replace("\r\n", "\n")
    m = FM_RE.match(text)
    if not m:
        return {}, text
    meta, last = {}, None
    for line in m.group(1).split("\n"):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        item = re.match(r"^\s*-\s+(.*)$", line)
        if item and last:
            if not isinstance(meta[last], list):
                meta[last] = []
            meta[last].append(_scalar(item.group(1)))
            continue
        kv = re.match(r"^([A-Za-z0-9_\-]+)\s*:\s*(.*)$", line)
        if kv:
            last, raw = kv.group(1), kv.group(2)
            if raw.strip()[:1] in ('"', "'", "["):
                raw = re.sub(r'(["\'\]])\s+#\s.*$', r"\1", raw)
            else:
                raw = re.sub(r"\s+#\s.*$", "", raw)
            meta[last] = _scalar(raw)
    return meta, text[m.end():]


def _dump(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(_dump(x) for x in v) + "]"
    return json.dumps("" if v is None else str(v), ensure_ascii=False)


def dump_md(meta: dict, body: str) -> str:
    return "---\n" + "".join(f"{k}: {_dump(v)}\n" for k, v in meta.items()) + "---\n" + body.lstrip("\n")


def set_meta(text: str, changes: dict) -> str:
    """Change some header fields and leave every other character of the file alone."""
    text = text.replace("\r\n", "\n")
    m = FM_RE.match(text)
    if not m:
        return dump_md(changes, "\n" + text)
    lines, out, i, todo = m.group(1).split("\n"), [], 0, dict(changes)
    while i < len(lines):
        kv = re.match(r"^([A-Za-z0-9_\-]+)\s*:", lines[i])
        if kv and kv.group(1) in changes:
            k = kv.group(1)
            if k in todo:
                out.append(f"{k}: {_dump(todo.pop(k))}")
            i += 1
            while i < len(lines) and re.match(r"^\s*-\s+", lines[i]):
                i += 1
            continue
        out.append(lines[i])
        i += 1
    out += [f"{k}: {_dump(v)}" for k, v in todo.items()]
    return "---\n" + "\n".join(out) + "\n---\n" + text[m.end():]


def fold(s: str) -> str:
    """Lower case without accents, so "levy" finds "Lévy"."""
    s = s.lower()
    return s if s.isascii() else "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def spellings(w: str) -> tuple:
    """A word as typed and as spelled across the Atlantic: centralised, centralized."""
    end = r"(?=(e|ed|es|er|ers|ing|ation|ations)$)"
    return tuple(dict.fromkeys([w, re.sub(r"(?<=[a-z]{3})is" + end, "iz", w), re.sub(r"(?<=[a-z]{3})iz" + end, "is", w)]))


def slugify(s) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")[:70].strip("-") or "untitled"


def as_list(v) -> list:
    if isinstance(v, str):
        v = v.split(",")
    return [str(x).strip() for x in (v or []) if str(x).strip()]


def paper_key(meta) -> str:
    authors = as_list(meta.get("authors")) if isinstance(meta.get("authors"), list) else [str(meta.get("authors") or "")]
    first = authors[0] if authors else ""
    sur = first.split(",")[0] if "," in first else (first.split() or [""])[-1]
    sur = re.sub(r"[^a-z]", "", sur.lower()) or "anon"
    stop = {"a", "an", "the", "on", "of", "for", "and", "in", "to", "with", "towards", "toward", "using"}
    words = [w for w in re.findall(r"[a-z0-9]+", str(meta.get("title", "")).lower()) if w not in stop]
    return sur + str(meta.get("year") or "") + (words[0] if words else "")


PAPER_FIELDS = ["key", "bibtype", "kind", "title", "authors", "year", "edition", "venue", "volume", "number", "pages",
                "publisher", "doi", "arxiv", "isbn", "url", "pdf", "status", "tags", "prereqs", "added"]

CODE_SKIP = {".git", "node_modules", "__pycache__", ".venv", "venv", ".ipynb_checkpoints", ".DS_Store", ".idea", ".vscode"}
CODE_KINDS = {"animation": "gif mp4 webm mov apng".split(), "picture": "png jpg jpeg svg webp".split(),
              "script": "py m jl r js mjs ts c cc cpp h hpp rs sh java lua".split(), "notebook": ["ipynb"],
              "page": ["html", "htm"], "simulation": "xml urdf sdf mjcf slx world usd usda launch".split(),
              "data": "csv npz npy mat json yaml yml txt bag mcap pkl h5".split()}


def short_name(title: str) -> str:
    """A paper's title, short enough to name a category."""
    title = re.sub(r"\s+", " ", title).strip()
    if len(title) <= 60:
        return title
    head = title.split(":")[0].strip()
    return head if 3 <= len(head) <= 60 else title[:59].rsplit(" ", 1)[0].rstrip(" ,;:-") + "…"


def code_kind(name: str) -> str:
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    return next((k for k, v in CODE_KINDS.items() if ext in v), "file")


# ---------------------------------------------------------------- the person's files

def split_hub_body(body: str):
    """(summary, own notes and abstract) of a robotics-hub entry."""
    parts = re.split(r"(?m)^(?=## )", outside_code(body))
    summary, own, at = [], [], 0
    for x in parts:
        text = body[at:at + len(x)].strip()
        at += len(x)
        if re.match(r"## (my notes|abstract)\b", text, re.I):
            own.append(text)
        elif re.sub(r"(?m)^## .*$", "", text).strip():
            summary.append(text)
    return "\n\n".join(summary), "\n\n".join(own) or "## My notes"


def data_folder(home=None) -> Path:
    """The usual folder. The app had two names before this one, so a folder from then is renamed.
    It isn't called Casebook, because a copy of this program often is, and a Mac sees casebook as the same name."""
    home = Path(home) if home else Path.home()
    new = home / "CasebookFiles"
    old = next((p for p in (home / "ResearchReadingAssistant", home / "PaperDesk") if (p / "papers").is_dir()), None)
    if (new / "papers").is_dir() or not old:
        return new
    if new.exists():
        return old  # something else has that name: leave both alone
    try:
        old.rename(new)
    except OSError:
        return old
    print(f"Your files moved from {old} to {new}")
    return new


class Casebook:
    FOLDERS = ("papers", "questions", "tags", "terms", "people", "claude-notes", "skills", "videos", "code", "reading")

    def __init__(self, root: Path):
        self.root = Path(root).expanduser().resolve()
        self.lock = threading.RLock()
        self._cache: dict[str, tuple] = {}
        self.cleared: dict[str, float] = {}  # when a paper's reading time was reset ('*' for all)
        for f in self.FOLDERS:
            (self.root / f).mkdir(parents=True, exist_ok=True)
        (self.root / ".cache" / "words").mkdir(parents=True, exist_ok=True)
        self.convert_concepts()
        self.gather_code()
        related.KEY = self.scholar_key()

    # ----- the person's own Semantic Scholar key.  It isn't in FOLDERS, so no backup holds it -----
    def scholar_key(self) -> str:
        try:
            return (self.root / "semantic-scholar-key.txt").read_text(encoding="utf-8").strip()
        except (OSError, ValueError):
            return ""

    def set_scholar_key(self, key: str):
        """Keep a key once Semantic Scholar has accepted it, or remove it when it's empty."""
        key, f = str(key or "").strip(), self.root / "semantic-scholar-key.txt"
        if key:
            if not re.fullmatch(r"[\x21-\x7e]{8,200}", key):
                raise ValueError("That doesn't look like a key. Paste only the key itself.")
            try:
                related.check_key(key)
            except OSError:
                raise ValueError("Semantic Scholar couldn't be reached to check the key, so it wasn't saved. Try again in a minute.")
            self.write(f, key + "\n")
            try:
                f.chmod(0o600)  # nobody else on this computer needs it
            except OSError:
                pass
        else:
            f.unlink(missing_ok=True)
        related.KEY = key

    # ----- files -----
    def write(self, p: Path, text: str):
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(f".{p.name}.{threading.get_ident()}.tmp")
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:  # the same bytes on every system
            f.write(text)
        for left in range(20, -1, -1):
            try:
                return os.replace(tmp, p)
            except PermissionError:  # Windows, while something else has the file open for a moment
                if not left:
                    raise
                time.sleep(.05)

    def read(self, p: Path):
        """(meta, body, raw), cached until the file changes."""
        st = p.stat()
        sig = (st.st_mtime_ns, st.st_size)
        hit = self._cache.get(str(p))
        if hit and hit[0] == sig:
            return hit[1]
        raw = p.read_text(encoding="utf-8", errors="replace")
        meta, body = parse_md(raw)
        self._cache[str(p)] = (sig, (meta, body, raw))
        return meta, body, raw

    @staticmethod
    def check_id(i) -> str:
        i = str(i or "")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_\-]*", i):
            raise ValueError(f"not a valid id: {i!r}")
        return i

    def path(self, kind: str, i: str) -> Path:
        i = self.check_id(i)
        return {"paper": self.root / "papers" / i / "paper.md", "question": self.root / "questions" / f"{i}.md",
                "tag": self.root / "tags" / f"{i}.md", "note": self.root / "claude-notes" / f"{i}.md",
                "term": self.root / "terms" / f"{i}.md", "skill": self.root / "skills" / f"{i}.md",
                "video": self.root / "videos" / f"{i}.md", "code": self.root / "code" / f"{i}.md",
                "person": self.root / "people" / f"{i}.md"}[kind]

    def need(self, kind, i) -> Path:
        p = self.path(kind, i)
        if not p.exists():
            raise KeyError(f"No {kind} called {i}")
        return p

    def ids(self, kind):
        if kind == "paper":
            return sorted(p.parent.name for p in (self.root / "papers").glob("*/paper.md"))
        return sorted(p.stem for p in self.path(kind, "x").parent.glob("*.md") if not p.name.startswith(".") and (kind, p.stem) != ("code", "README"))

    def free_id(self, kind, base):
        if re.fullmatch(r"con|prn|aux|nul|(com|lpt)\d", base, re.I):  # Windows keeps these names for itself
            base += "-1"
        i, n = base, 2
        while self.path(kind, i).exists() or (kind == "paper" and self.path(kind, i).parent.exists()):
            i, n = f"{base}-{n}", n + 1
        return i

    def json(self, p: Path, default):
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return default
        except ValueError:
            # never overwrite a file we could not read
            bad = p.with_name(p.name + f".unreadable-{int(time.time())}")
            shutil.copy2(p, bad)
            return default

    def dump(self, p: Path, obj):
        self.write(p, json.dumps(obj, indent=1, ensure_ascii=False, sort_keys=True) + "\n")

    def trash(self, kind, i):
        p = self.need(kind, i)
        src = p.parent if kind == "paper" else p
        dst = self.root / ".trash" / f"{time.strftime('%Y%m%d-%H%M%S')}-{kind}-{src.name}"
        dst.parent.mkdir(exist_ok=True)
        with self.lock:
            code = self.code(i) if kind == "code" else {}
            if code.get("file") and not code["missing"] and not any(c["file"] == code["file"] and c["id"] != i for c in self.codes()):
                f = self.code_path(code["file"])
                shutil.move(str(f), str(dst.with_name(f"{dst.stem}-{f.name}")))
            shutil.move(str(src), str(dst))
            if kind == "paper":
                self.words_file(i).unlink(missing_ok=True)  # another paper can get this name
        return dst

    # ----- papers -----
    def pdf(self, key) -> Path | None:
        d = self.path("paper", key).parent
        meta = self.read(d / "paper.md")[0] if (d / "paper.md").exists() else {}
        name = str(meta.get("pdf") or "")
        if name and "/" not in name and (d / name).is_file():
            return d / name
        return next(iter(sorted(d.glob("*.pdf"))), None)

    def paper(self, key) -> dict:
        meta, body, raw = self.read(self.need("paper", key))
        m = dict(meta)
        m["prereqs"] = as_list(m.get("prereqs"))
        m["tags"] = list({slugify(t): t for t in reversed(as_list(m.get("tags")) + m["prereqs"])}.values())[::-1]
        a = m.get("authors")
        m["authors"] = [str(x) for x in a] if isinstance(a, list) else [x.strip() for x in str(a or "").split(";") if x.strip()]
        m["status"] = m.get("status") if m.get("status") in STATUS else "to-read"
        m["title"] = str(m.get("title") or key)
        shelf = str(m.get("shelf") or "")  # what the person chose wins over what the citation says
        book = shelf == "book" or (shelf != "paper" and "book" in (str(m.get("kind") or "").lower(), str(m.get("bibtype") or "").lower()))
        return {"id": key, "meta": m, "body": body, "hasPdf": bool(self.pdf(key)), "book": book, "folder": str(m.get("folder") or "") if book else ""}

    # ----- books, in one folder each -----
    def folder_file(self) -> Path:
        return self.root / "papers" / "book-folders.json"

    def folders(self, papers=None) -> list:
        """Folder names by the alphabet, the empty ones too."""
        saved = self.json(self.folder_file(), [])
        names = [x for x in saved if isinstance(x, str)] if isinstance(saved, list) else []
        names += [p["folder"] for p in papers or (self.paper(k) for k in self.ids("paper")) if p["folder"]]
        return sorted({n.lower(): n for n in reversed(names)}.values(), key=str.lower)

    def folder_name(self, name, new=True) -> str:
        """The folder as it's already written, or a tidy new name."""
        name = re.sub(r"\s+", " ", str(name or "")).strip()[:60].strip()
        have = {n.lower(): n for n in self.folders()}
        if name and not new and name.lower() not in have:
            raise ValueError("That folder isn't there any more.")
        return have.get(name.lower(), name)

    def add_folder(self, name) -> str:
        with self.lock:
            name = self.folder_name(name)
            if not name:
                raise ValueError("Write a name for the folder first.")
            self.dump(self.folder_file(), sorted({*self.folders(), name}, key=str.lower))
        return name

    def set_shelf(self, keys, shelf, folder=""):
        if shelf not in ("book", "paper"):
            raise ValueError("Say whether it's a book or a paper.")
        for k in keys:
            self.need("paper", k)
        with self.lock:
            folder = self.add_folder(folder) if shelf == "book" and str(folder or "").strip() else ""
            for k in keys:
                self.edit("paper", k, {"shelf": shelf, "folder": folder})

    def rename_folder(self, old, new) -> str:
        """Rename a folder, merge it into another, or remove it (new = ""). The books in it always stay."""
        with self.lock:
            old, was = self.folder_name(old, new=False), self.folders()
            if not old:
                raise ValueError("Which folder?")
            new = re.sub(r"\s+", " ", str(new or "")).strip()[:60].strip()
            new = next((n for n in was if n.lower() == new.lower() and n != old), new)
            for k in self.ids("paper"):
                if self.paper(k)["folder"].lower() == old.lower():
                    self.edit("paper", k, {"folder": new})
            self.dump(self.folder_file(), sorted({n for n in was if n != old} | ({new} if new else set()), key=str.lower))
        return new

    def find_paper(self, doi="", arxiv="", title=""):
        doi, arxiv, title = str(doi).lower().strip(), re.sub(r"v\d+$", "", str(arxiv).strip()), biblio.norm_title(title)
        for k in self.ids("paper"):
            m = self.read(self.path("paper", k))[0]
            if doi and str(m.get("doi", "")).lower() == doi:
                return k
            if arxiv and re.sub(r"v\d+$", "", str(m.get("arxiv", ""))) == arxiv:
                return k
            if len(title) > 8 and biblio.norm_title(m.get("title")) == title:
                return k
        return None

    def owned(self):
        """A function that says which paper here is the one Semantic Scholar names, or ''."""
        mine = {}
        for k in self.ids("paper"):
            m = self.read(self.path("paper", k))[0]
            t = biblio.norm_title(m.get("title"))
            for i in (str(m.get("doi") or "").lower(), re.sub(r"v\d+$", "", str(m.get("arxiv") or "")), t if len(t) > 8 else ""):
                if i:
                    mine.setdefault(i, k)
        return lambda x: mine.get(x["doi"].lower()) or mine.get(x["arxiv"]) or mine.get(biblio.norm_title(x["title"])) or ""

    def related(self, key, again=False) -> dict:
        """What it cites, what cites it and what is like it, with the ones that are here marked."""
        self.need("paper", key)
        meta, f = self.paper(key)["meta"], self.root / ".cache" / "related" / f"{self.check_id(key)}.json"
        of = [str(meta.get(k) or "") for k in ("doi", "arxiv", "title")]
        out = self.json(f, {})
        old = out if out.get("found") and out.get("of") == of and out.get("v", 1) < related.VERSION else None
        if again or old or out.get("of") != of or not out.get("found"):
            try:
                out = {**related.look_up(meta), "of": of}
            except (related.Busy, OSError, ValueError):
                if again or not old:
                    raise
                out = {"found": False}
            if old and not again and (not out["found"] or out["failed"]):
                out = {**old, "old": True}  # better than nothing until it answers
            elif out["found"] and not out["failed"]:
                self.dump(f, out)
        if out["found"]:
            have = self.owned()
            for name in related.LISTS:
                l = [{**x, "have": have(x)} for x in out[name]]
                out[name] = sorted((x for x in l if x["have"] != key), key=lambda x: not x["have"])
        return out

    def people(self) -> list:
        """The people that were added, by last name."""
        out = []
        for i in self.ids("person"):
            m = self.read(self.path("person", i))[0]
            out.append({"id": i, "last": str(m.get("last") or i), "first": str(m.get("first") or ""), "star": str(m.get("star") or "") == "yes"})
        return sorted(out, key=lambda x: (fold(x["last"]), fold(x["first"])))

    def add_people(self, names: list) -> list:
        """Add people by name.  One who is here already is left as they are."""
        line = lambda x, k: re.sub(r"\s+", " ", str(x.get(k) or "")).strip()[:120]
        ids, names = [], [(line(x, "last"), line(x, "first")) for x in names if isinstance(x, dict)]
        if not names or not all(last for last, _ in names):
            raise ValueError("Write a name first.")
        with self.lock:
            here = {(fold(x["last"]), fold(x["first"])): x["id"] for x in self.people()}
            for last, first in names:
                k = (fold(last), fold(first))
                if k not in here:
                    here[k] = self.free_id("person", slugify(fold(f"{last} {first}"))[:50].strip("-"))
                    self.write(self.path("person", here[k]), dump_md({"last": last, "first": first, "star": "", "created": time.strftime("%Y-%m-%d")}, "\n"))
                ids.append(here[k])
        return ids

    def written(self, last: str, first: str, keys: list) -> dict:
        """What one author wrote, from Semantic Scholar, with what is here marked.  Asked once, and kept.
        When it doesn't answer, arXiv is asked, and that isn't kept."""
        keys = [k for k in keys if self.path("paper", self.check_id(k)).exists()][:3]
        name = hashlib.sha256(fold(f"{last}|{first}").encode()).hexdigest()[:20]
        f = self.root / ".cache" / "people" / f"{name}.json"
        out = self.json(f, {})
        if not out.get("found") or (keys and not set(out.get("of") or []) & set(keys)):
            try:
                out = {**related.publications([self.paper(k)["meta"] for k in keys], last, first), "of": keys}
                if out["found"]:
                    self.dump(f, out)
            except related.BadKey:
                raise
            except (related.Busy, OSError, ValueError):
                try:
                    out = related.on_arxiv(last, first)
                except Exception:  # it doesn't answer either
                    out = {}
                if not out.get("found"):
                    raise
        have = self.owned()
        return {**out, "list": [{**x, "have": have(x)} for x in out.get("list") or []]}

    def summaries(self, key) -> dict:
        """One line on each related paper, looked up once and kept with its lists."""
        self.need("paper", key)
        f = self.root / ".cache" / "related" / f"{self.check_id(key)}.json"
        r = self.json(f, {})
        if r.get("v") != related.VERSION:
            return {}
        if "short" not in r:
            short = related.summaries(r)
            now = self.json(f, {})
            if now.get("at") == r["at"]:
                self.dump(f, {**now, "short": short})
            return short
        return r["short"]

    def add_paper(self, meta: dict, pdf: Path | None = None, pdf_url: str | None = None) -> dict:
        meta = {k: v for k, v in meta.items() if not k.startswith("_") and k != "bibkey"}
        note, pdf_bytes = "", None
        with self.lock:
            dup = self.find_paper(meta.get("doi", ""), meta.get("arxiv", ""), meta.get("title", ""))
            if dup:
                got = False
                if pdf and not self.pdf(dup):
                    self.attach_pdf(dup, pdf)
                    got = True
                return {"key": dup, "duplicate": True, "attached": got}
            key = self.free_id("paper", re.sub(r"[^a-z0-9]+", "", str(meta.get("key") or paper_key(meta)).lower()) or "paper")
            d = self.path("paper", key).parent
            m = {k: meta.get(k, [] if k in ("authors", "tags", "prereqs") else "") for k in PAPER_FIELDS}
            m.update({k: v for k, v in meta.items() if k not in m and k != "abstract"})
            m.update(key=key, status=meta.get("status") or "to-read", added=meta.get("added") or time.strftime("%Y-%m-%d"),
                     tags=as_list(m["tags"]), prereqs=as_list(m["prereqs"]))
            body = (f"\n## Abstract\n\n{meta['abstract']}\n" if meta.get("abstract") else "") + "\n## My notes\n\n"
            d.mkdir(parents=True)
            self.write(d / "paper.md", dump_md(m, body))
        if pdf:
            self.attach_pdf(key, pdf)
        elif pdf_url:
            tmp = self.root / ".cache" / f"{key}.pdf.part"
            try:
                biblio.download(pdf_url, tmp)
                self.attach_pdf(key, tmp)
            except Exception as e:
                tmp.unlink(missing_ok=True)
                note = f"The PDF could not be downloaded ({e}). You can drop it on the paper's page."
        return {"key": key, "duplicate": False, "note": note}

    def attach_pdf(self, key, pdf: Path, replace=False):
        d = self.need("paper", key).parent
        old = self.pdf(key)
        if old and not replace:
            raise ValueError("This paper already has a PDF.")
        if old:
            (self.root / ".trash").mkdir(exist_ok=True)
            shutil.move(str(old), str(self.root / ".trash" / f"{time.strftime('%Y%m%d-%H%M%S')}-{old.name}"))
            self.words_file(key).unlink(missing_ok=True)
        self.pdf_trouble(key, "")
        shutil.move(str(pdf), str(d / f"{key}.pdf"))
        self.edit("paper", key, {"pdf": f"{key}.pdf"})

    def pdf_trouble(self, key, why):
        """Remember that the reader could not open this PDF, or that now it can."""
        self.need("paper", key)
        with self.lock:
            p = self.root / "reading" / "pdf-trouble.json"
            d = self.json(p, {})
            if d.get(key, "") != why:
                d.pop(key, None) if not why else d.update({key: why})
                self.dump(p, d)

    def trouble(self, key, meta, seen) -> list:
        """What needs a look on this paper: "damaged", "locked", "details"."""
        out, pdf = [], self.pdf(key)
        if pdf:
            try:
                with open(pdf, "rb") as f:
                    good = b"%PDF-" in f.read(1024)
            except OSError:
                good = False
            if not good or seen.get(key):
                out.append("damaged" if not good else seen[key])
        if not meta.get("authors") or not meta.get("year"):
            out.append("details")
        return out

    # ----- generic edit -----
    def edit(self, kind, i, meta: dict | None = None, body: str | None = None, base: str | None = None):
        """Change header fields and/or the text.  `base` is the text the editor
        started from: if the file has changed since, refuse instead of overwriting."""
        with self.lock:
            p = self.need(kind, i)
            _, cur, raw = self.read(p)
            if meta:
                raw = set_meta(raw, meta)
            if body is not None:
                if base is not None and base.strip() != cur.strip():
                    raise ValueError("This text was changed somewhere else since you opened it. Copy your version, reload the page and try again.")
                m = FM_RE.match(raw)
                raw = (raw[:m.end()] if m else "") + "\n" + body.strip("\n") + "\n"
            self.write(p, raw)

    # ----- questions (detours) -----
    def question(self, i) -> dict:
        m, body, _ = self.read(self.need("question", i))
        st = m.get("status") if m.get("status") in QSTATUS else "open"
        try:
            y = max(0.0, min(1.0, float(m.get("y") or 0)))
        except (TypeError, ValueError):
            y = 0.0
        return {"id": i, "title": str(m.get("title") or i), "status": st, "paper": str(m.get("paper") or ""),
                "page": m.get("page") if isinstance(m.get("page"), int) else 0, "y": y, "rects": self.rects(m.get("rects")), "quote": str(m.get("quote") or ""),
                "place": str(m.get("place") or ""), "parent": str(m.get("parent") or ""), "visited": as_list(m.get("visited")), "tags": as_list(m.get("tags")),
                "created": str(m.get("created") or ""), "asked": str(m.get("asked") or ""), "closed": str(m.get("closed") or ""), "answer": body.strip()}

    @staticmethod
    def rects(v) -> list:
        """The passage's boxes on the page, kept as one line of text: x y w h; x y w h"""
        out = []
        for r in str(v or "").split(";") if not isinstance(v, list) else v:
            try:
                n = [round(float(x), 4) for x in (r.split() if isinstance(r, str) else r)]
            except (TypeError, ValueError):
                continue
            if len(n) == 4 and all(-0.1 <= x <= 1.1 for x in n):
                out.append(n)
        return out[:80]

    def add_question(self, b: dict) -> str:
        title = re.sub(r"\s+", " ", str(b.get("title") or "")).strip()
        if not title:
            raise ValueError("Write the question first.")
        if b.get("paper"):
            self.need("paper", b["paper"])
        if b.get("parent"):
            self.need("question", b["parent"])
        with self.lock:
            i = self.free_id("question", slugify(title)[:50].strip("-"))
            self.write(self.path("question", i), dump_md({
                "title": title, "status": "open", "paper": b.get("paper") or "", "page": int(b.get("page") or 0),
                "y": str(round(float(b.get("y") or 0), 4)), "rects": "; ".join(" ".join(map(str, r)) for r in self.rects(b.get("rects"))), "quote": re.sub(r"\s+", " ", str(b.get("quote") or "")).strip()[:600],
                "place": b.get("place") or "", "parent": b.get("parent") or "", "visited": [], "tags": [],
                "created": b.get("date") or time.strftime("%Y-%m-%d"), "asked": f"{time.time():.3f}", "closed": ""}, "\n" + str(b.get("answer") or "")))
            if b.get("parent") and b.get("paper"):  # asked in a paper while following another question, so that paper was read for it
                self.edit_question(b["parent"], {"visit": b["paper"]})
        return i

    def edit_question(self, i, b):
        ch = {k: b[k] for k in ("title", "place") if k in b}
        if "status" in b:
            if b["status"] not in QSTATUS:
                raise ValueError("unknown status")
            ch["status"] = b["status"]
            ch["closed"] = "" if b["status"] == "open" else (b.get("date") or time.strftime("%Y-%m-%d"))
        if "visit" in b:
            self.need("paper", b["visit"])
            q = self.question(i)
            if b["visit"] in q["visited"] or b["visit"] == q["paper"]:
                return
            ch["visited"] = q["visited"] + [b["visit"]]
            if b.get("undo"):
                self.credit(i, b["visit"], True)
        if "unvisit" in b:
            ch["visited"] = [k for k in self.question(i)["visited"] if k != b["unvisit"]]
            self.credit(i, b["unvisit"], False)
        if "tags" in b:
            ch["tags"] = list(dict.fromkeys(self.tag_name(t) for t in as_list(b["tags"])))
        self.edit("question", i, ch, b.get("answer"), b.get("base"))

    def credit(self, i, key, on: bool):
        """Count the time spent on a paper towards a question, or no longer.  The paper keeps its time either way."""
        old, new = ("off", "question") if on else ("question", "off")
        with self.lock:
            for p in self.logs():
                log, changed = self.json(p, {}), False
                for s in log.values():
                    if s.get("paper") == key and s.get(old) == i:
                        s[new], changed = s.pop(old), True
                if changed:
                    self.dump(p, log)

    # ----- finding what helps with a question -----
    def helpful(self, i, typed="") -> dict:
        """What is here that has the words the person typed for a question, the best first.  With no words, nothing is
        looked for, and some are suggested instead."""
        q, docs = self.question(i), []
        papers = {k: self.paper(k) for k in self.ids("paper")}
        for k, p in papers.items():
            m = p["meta"]
            docs.append(answers.Doc("paper", k, m["title"], self.folded_text(k) if p["hasPdf"] else fold(p["body"]), fold(m["title"]), p["hasPdf"]))
        short = [("question", x["id"], x["title"], x["answer"]) for x in map(self.question, self.ids("question")) if x["id"] != i and x["answer"]]
        short += [("note", x["id"], x["title"], x["claude"] + "\n" + x["own"]) for x in map(self.note, self.ids("note")) if x["on"] != f"question:{i}"]
        short += [("tag", x["id"], x["title"], x["text"]) for x in map(self.tag, self.ids("tag")) if x["text"]]
        short += [("term", x["id"], x["title"], x["aka"] + ". " + x["text"]) for x in map(self.term, self.ids("term"))]
        short += [("video", x["id"], x["title"], x["text"]) for x in self.videos()] + [("code", x["id"], x["title"], x["text"]) for x in self.codes()]
        docs += [answers.Doc(kind, x, t, fold(body), fold(t)) for kind, x, t, body in short]

        def forms(w):
            return tuple(dict.fromkeys(answers.stem(s) for s in spellings(w)))
        words = answers.words_in(fold(typed)) or re.findall(r"\w+", fold(typed))
        if not words:
            up, seen = q, set()  # a follow-up is about the passage its question came from
            while not up["quote"] and up["id"] not in seen and up["parent"] and self.path("question", up["parent"]).exists():
                seen.add(up["id"])
                up = self.question(up["parent"])
            here = next((d for d in docs if d.kind == "paper" and d.id == up["paper"]), None)
            page = self.text_of(up["paper"]).split("\f")[up["page"] - 1:up["page"]] if here and here.long and up["page"] else []
            near, mid = answers.around(page[0], up["quote"], fold) if page else ("", 0)
            names = [x["title"] for x in map(self.term, self.ids("term"))] + [t for p in papers.values() for t in p["meta"]["tags"]]
            return {"found": [], "hints": answers.suggest(docs, here, q["title"], near or up["quote"], mid if near else len(up["quote"]) // 2, list(dict.fromkeys(names)), forms, fold)}
        out, bodies = [], {(k, x): body for k, x, _, body in short}
        for _, d, page in answers.rank(docs, words, forms, (q["paper"], q["page"]))[:60]:
            text = bodies.get((d.kind, d.id)) if not d.long else (self.text_of(d.id).split("\f")[page - 1:page] or [""])[0]
            if text is None:
                text = papers[d.id]["body"]
            out.append({"kind": d.kind, "id": d.id, "title": d.title, "page": page if d.long else 0, "snippet": answers.passage(text, words, forms, fold)})
        return {"found": out}

    def suggested(self, i, words=None) -> dict:
        """Papers from Semantic Scholar for a question.  It is only asked when words are given; what it said is kept."""
        q, f = self.question(i), self.root / ".cache" / "answers" / f"{self.check_id(i)}.json"
        out = self.json(f, {})
        if words is not None:
            words = re.findall(r"[^\W_]+", words)[:12]
            if not words:
                raise ValueError("Type a word or two first.")
            out = {**related.search(words), "asked": q["asked"]}
            self.dump(f, out)
        if not out or out.get("asked") != q["asked"]:  # another question had this name before
            return {"list": None}
        have = self.owned()
        return {**out, "list": [{**x, "have": have(x)} for x in out["list"]]}

    # ----- tags -----
    # Papers, questions and notes carry their own tags.  A tag gets a file only once
    # there is something to say about it.
    def convert_concepts(self):
        """The first version kept "concepts".  They become tags; the old files are kept."""
        old = self.root / "concepts"
        if not old.is_dir():
            return
        for p in sorted(old.glob("*.md")):
            m, body, _ = self.read(p)
            title, text = str(m.get("title") or p.stem.replace("-", " ")), body.strip()
            for label, items in (("Builds on", as_list(m.get("prereqs"))), ("Read", [f"[@{k}]" for k in as_list(m.get("sources"))])):
                if items:
                    text += f"\n\n{label}: {', '.join(items)}"
            i = slugify(title)
            if self.path("tag", i).exists():
                have = self.tag(i)
                text = "\n\n".join(x for x in dict.fromkeys([have["text"], text.strip()]) if x)
            self.write(self.path("tag", i), dump_md({"title": title}, "\n" + text.strip() + "\n"))
        keep = self.root / ".trash" / f"{time.strftime('%Y%m%d-%H%M%S')}-concepts-from-first-version"
        keep.parent.mkdir(exist_ok=True)
        shutil.move(str(old), str(keep))

    def tag(self, i) -> dict:
        p = self.path("tag", i)
        if not p.exists():
            return {"id": i, "title": "", "text": ""}
        m, body, _ = self.read(p)
        return {"id": i, "title": str(m.get("title") or i.replace("-", " ")), "text": body.strip()}

    @staticmethod
    def tag_name(name) -> str:
        name = re.sub(r"\s+", " ", str(name)).strip(" #,").lower()
        if not name or not re.search(r"[a-z0-9]", name):
            raise ValueError("The tag needs a name.")
        return name

    def edit_tag(self, b) -> str:
        name = self.tag_name(b.get("name", ""))
        i = slugify(name)
        with self.lock:
            if not self.path("tag", i).exists():
                self.write(self.path("tag", i), dump_md({"title": name}, ""))
            self.edit("tag", i, {}, b.get("text"), b.get("base"))
        return i

    def as_used(self, name) -> str:
        """The tag as it is already written elsewhere: "Scan-Matching" is "scan matching" if that is in use."""
        i = slugify(name)
        if self.path("tag", i).exists():
            return self.tag(i)["title"]
        for kind, get in (("paper", lambda x: self.paper(x)["meta"]), ("question", self.question)):
            for x in self.ids(kind):
                m = get(x)
                for t in m["tags"] + m.get("prereqs", []):
                    if slugify(t) == i:
                        return t
        return name

    def tag_papers(self, name, keys, first=False):
        """Put one tag on many papers."""
        name = self.tag_name(name)
        with self.lock:
            name = self.as_used(name)
            for k in keys:
                m = self.paper(k)["meta"]
                ch = {f: m[f] + [name] for f in (("tags", "prereqs") if first else ("tags",)) if slugify(name) not in map(slugify, m[f])}
                if ch:
                    self.edit("paper", k, ch)

    def rename_tag(self, old, new):
        """Rename a tag everywhere.  If the new name is in use, the two become one.
        An empty new name takes the tag off everything."""
        a = slugify(old)
        name = self.tag_name(new) if new else ""

        def swap(items):
            out = {}
            for x in items:
                x = name if slugify(x) == a else x
                if x:
                    out.setdefault(slugify(x), x)
            return list(out.values())
        with self.lock:
            for kind, get in (("paper", lambda i: self.paper(i)["meta"]), ("question", self.question), ("note", self.note)):
                for i in self.ids(kind):
                    x = get(i)
                    ch = {f: swap(x[f]) for f in ("tags", "prereqs") if f in x and any(slugify(t) == a for t in x[f])}
                    if name and kind == "note" and x["on"] == f"tag:{a}":
                        ch["on"] = f"tag:{slugify(name)}"
                    if ch:
                        self.edit(kind, i, ch)
            src = self.path("tag", a)
            if not src.exists():
                return
            if not name:
                self.trash("tag", a)
            elif slugify(name) == a:
                self.edit("tag", a, {"title": name})
            else:
                x, y = self.tag(a), self.tag(slugify(name))
                text = "\n\n".join(t for t in (y["text"], x["text"]) if t)
                self.write(self.path("tag", slugify(name)), dump_md({"title": name}, "\n" + text + "\n"))
                self.trash("tag", a)

    def all_tags(self, papers, questions, notes) -> list:
        """Every tag in use, with where it is used."""
        out = {}

        def get(name):
            i = slugify(name)
            if i not in out:
                t = self.tag(i)
                out[i] = {**t, "title": t["title"] or name, "papers": [], "first": [], "questions": [], "notes": []}
            return out[i]
        for i in self.ids("tag"):
            get(self.tag(i)["title"])
        for field, items in (("papers", papers), ("questions", questions), ("notes", notes)):
            for x in items:
                m = x.get("meta", x)
                for t in m["tags"] + m.get("prereqs", []):
                    if x["id"] not in get(t)[field]:
                        get(t)[field].append(x["id"])
                for t in m.get("prereqs", []) if field == "papers" else []:
                    get(t)["first"].append(x["id"])
                if field == "notes" and x["on"].startswith("tag:"):
                    t = get(x["on"][4:]) if x["on"][4:] in out else get(x["title"] if slugify(x["title"]) == x["on"][4:] else x["on"][4:].replace("-", " "))
                    if x["id"] not in t["notes"]:
                        t["notes"].append(x["id"])
        return sorted(out.values(), key=lambda t: t["title"])

    # ----- AI notes -----
    def note(self, i) -> dict:
        m, body, _ = self.read(self.need("note", i))
        claude, own = split_own(body)
        return {"id": i, "title": str(m.get("title") or i), "note": str(m.get("note") or "concept"), "on": re.sub(r"^concept:", "tag:", str(m.get("on") or "")),
                "paper": str(m.get("paper") or ""), "ref": str(m.get("id") or ""), "place": str(m.get("place") or ""),
                "parent": str(m.get("parent") or ""), "tags": as_list(m.get("tags")), "prereqs": as_list(m.get("prereqs")),
                "read": str(m.get("read") or ""), "date": str(m.get("date") or ""), "claude": claude, "own": own}

    def match_note(self, parsed: dict, hint_question="", hint_paper="") -> dict:
        """Where a parsed note most likely belongs: {"paper": key, "question": id}."""
        m = parsed["meta"]
        kind, ident = biblio.detect_identifier(m["id"]) if m["id"] else (None, None)
        if not kind and m["paper"]:
            kind, ident = biblio.detect_identifier(m["paper"])
        paper = self.find_paper(**{kind: ident}) if kind else None
        if not paper:
            hay = " " + biblio.norm_title(m["paper"] + " " + (m["title"] if m["note"] == "paper" else "")) + " "
            best = 0
            for k in self.ids("paper"):
                pm = self.paper(k)["meta"]
                t = biblio.norm_title(pm["title"])
                short = biblio.norm_title(re.split(r"[:–—]", pm["title"])[0])
                sur = biblio.norm_title(pm["authors"][0].split(",")[0]) if pm["authors"] else ""
                score = (3 if len(t) > 8 and f" {t} " in hay else 2 if len(short) > 5 and f" {short} " in hay else
                         1 if sur and f" {sur} " in hay and pm.get("year") and f" {pm['year']} " in hay else 0)
                if score > best:
                    best, paper = score, k
        q = ""
        if m["note"] == "detour":
            want = [biblio.norm_title(m["title"]), biblio.norm_title(m["parent"])]
            for w in want:
                for i in self.ids("question"):
                    if w and biblio.norm_title(self.question(i)["title"]) == w:
                        q = q or i
            if not q and hint_question and self.path("question", hint_question).exists():
                q = hint_question
        if not paper and hint_paper and self.path("paper", hint_paper).exists():
            paper = hint_paper
        if not paper and q:
            paper = self.question(q)["paper"]
        return {"paper": paper or "", "question": q}

    def save_note(self, b: dict) -> dict:
        """File a pasted note on a paper, question or tag."""
        parsed = parse_note(b.get("text", ""))
        m = parsed["meta"]
        kind, target = b.get("target", ""), str(b.get("id") or "")
        with self.lock:
            if kind == "paper":
                self.need("paper", target)
                if b.get("addTags", True):
                    for t in m["tags"] + m["prereqs"]:
                        self.tag_papers(t, [target], first=t in m["prereqs"])
            elif kind == "question":
                if target:
                    self.need("question", target)
                else:
                    pg = re.search(r"\bp(?:p|age)?\.?\s*(\d+)", m["place"], re.I)
                    target = self.add_question({"title": m["title"], "paper": b.get("paper") or "", "place": m["place"],
                                                "page": pg.group(1) if pg else 0, "parent": b.get("parent") or "", "date": m["date"]})
                if b.get("addTags", True) and m["tags"]:
                    self.edit_question(target, {"tags": self.question(target)["tags"] + m["tags"]})
            elif kind == "tag":
                target = slugify(self.tag_name(target or m["title"]))
                if not self.tag(target)["title"]:
                    self.edit_tag({"name": b.get("id") or m["title"]})
            else:
                raise ValueError("Pick where the note belongs.")
            on = f"{kind}:{target}"
            for i in self.ids("note"):
                n = self.note(i)
                if n["on"] == on and n["claude"] == parsed["body"]:
                    return {"id": i, "on": on, "duplicate": True}
            i = self.free_id("note", f"{m['date']}-{slugify(m['title'])[:50].strip('-')}")
            self.write(self.path("note", i), dump_md({**parsed["extra"], **m, "on": on, "written_by": "ai"},
                                                     join_own(parsed["body"], parsed["own"])))
        return {"id": i, "on": on, "duplicate": False}

    def edit_note(self, i, own, base=None):
        with self.lock:
            p = self.need("note", i)
            _, body, raw = self.read(p)
            claude, cur = split_own(body)
            if base is not None and base.strip() != cur:
                raise ValueError("This text was changed somewhere else since you opened it. Copy your version, reload the page and try again.")
            m = FM_RE.match(raw)
            self.write(p, raw[:m.end()] + join_own(claude, own))

    # ----- code -----
    def code_path(self, rel) -> Path:
        base = (self.root / "code").resolve()
        try:
            p = (base / str(rel)).resolve()
        except OSError:  # a link that Windows can't follow
            raise ValueError("that path can't be read") from None
        if base not in p.parents:
            raise ValueError("that path is outside the code folder")
        return p

    def code(self, i) -> dict:
        m, body, _ = self.read(self.need("code", i))
        link, rel = str(m.get("link") or ""), str(m.get("file") or "")
        out = {"id": i, "title": str(m.get("title") or i), "link": link if re.match(r"https?://", link) else "", "file": rel, "run": str(m.get("run") or ""),
               "category": str(m.get("category") or ""), "added": str(m.get("added") or ""), "text": body.strip(), "kind": "link", "size": 0, "missing": False}
        if rel:
            try:
                p = self.code_path(rel)
                out.update(kind="folder" if p.is_dir() else code_kind(p.name), size=0 if p.is_dir() else p.stat().st_size)
            except (OSError, ValueError):
                out.update(kind=code_kind(rel), missing=True)
        return out

    def codes(self) -> list:
        return sorted((c for c in map(self.code, self.ids("code")) if c["link"] or c["file"]), key=lambda c: fold(c["title"]))

    @staticmethod
    def code_link(link) -> str:
        link = str(link or "").strip()
        if re.match(r"(www\.)?(gist\.)?github\.com/", link, re.I):
            link = "https://" + link
        if not re.fullmatch(r"https?://[^\s/]+\.[^\s/]+(/\S*)?", link):
            raise ValueError("Paste a link such as https://github.com/owner/repository.")
        return link.split("#")[0].rstrip("/").removesuffix(".git") if "github.com/" in link.lower() and "#" not in link else link

    def save_code(self, b) -> str:
        line = lambda k: re.sub(r"\s+", " ", str(b.get(k) or "")).strip()[:200]
        if not line("title"):
            raise ValueError("Give it a title first.")
        with self.lock:
            i = b.get("id") or ""
            old = self.code(i) if i else {}
            if old.get("file"):
                where = {"file": old["file"], **({"run": old["run"]} if old["run"] else {})}
            elif b.get("file") and not i:
                if not self.code_path(b["file"]).exists():
                    raise ValueError("The file is gone. Add it again.")
                where = {"file": str(b["file"])}
            else:
                where = {"link": self.code_link(b.get("link"))}
                if any(c["link"].lower() == where["link"].lower() and c["id"] != i for c in self.codes()):
                    raise ValueError("You already have this link.")
            meta = {"title": line("title"), **where, "category": self.category_name(b.get("category"), "code"), "added": old.get("added") or time.strftime("%Y-%m-%d")}
            i = i or self.free_id("code", slugify(meta["title"])[:50].strip("-"))
            self.write(self.path("code", i), dump_md(meta, "\n" + str(b.get("text") or "").strip() + "\n"))
        return i

    def add_code(self, name, data: bytes) -> str:
        name = re.sub(r"[^\w.\- ]", "_", Path(name.replace("\\", "/")).name).strip(". ") or "file"
        stem, dot, ext = name.rpartition(".") if "." in name else (name, "", "")
        n, rel = 2, f"files/{name}"
        with self.lock:
            while self.code_path(rel).exists():
                rel, n = f"files/{stem}-{n}{dot}{ext}", n + 1
            p = self.code_path(rel)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
        return rel

    def gather_code(self):
        """Earlier versions kept code with each paper, in code/<key>/mine and authors. The files stay where they are,
        so nothing that uses them breaks, and each one gets a place on the Code page."""
        (self.root / "code" / "files").mkdir(parents=True, exist_ok=True)
        rd = self.root / "code" / "README.md"
        if not rd.exists() or rd.read_text(encoding="utf-8", errors="replace").startswith("# Paper code"):
            rd.write_text("# Code\n\nYour scripts, animations and simulations are in `files/`. Each `.md` file here holds one entry of the Code page:\n"
                          "its title, category and note, with the file or link it is for. Folders named after a paper are from an earlier version.\n"
                          "Casebook never runs anything in here.\n", encoding="utf-8")
        have = None
        for d in sorted(p for p in (self.root / "code").iterdir() if p.is_dir() and not p.name.startswith(".") and any((p / s).is_dir() for s in ("mine", "authors"))):
            links = self.json(d / "links.json", {})
            found = [r for r in links if r.split("/")[0] in ("mine", "authors")]
            for side in ("mine", "authors"):
                found += [f"{side}/{p.name}" for p in (sorted((d / side).iterdir()) if (d / side).is_dir() else []) if p.name not in CODE_SKIP and not p.name.startswith(".")]
            have = {c["file"] for c in self.codes()} if have is None else have
            for rel in dict.fromkeys(found):
                full = f"{d.name}/{rel}"
                try:
                    p = self.code_path(full)
                    if full in have or not p.exists() or p.is_dir() and not any(p.iterdir()):
                        continue
                except (OSError, ValueError):
                    continue
                x = links.get(rel) if isinstance(links.get(rel), dict) else {}
                try:
                    paper = str(self.read(self.path("paper", d.name))[0].get("title") or d.name)
                except (OSError, ValueError):
                    paper = d.name
                said = [x.get("note"), x.get("page") and f"From p. {x['page']} of the paper.", {"matches": "Matches the paper.", "partly": "Partly matches the paper.", "differs": "Doesn't match the paper."}.get(x.get("state")),
                        x.get("source") and f"Data from: {x['source']}", rel.startswith("authors/") and "The authors' file."]
                name = short_name(paper)
                meta = {"title": str(x.get("result") or p.name)[:200], "file": full, **({"run": x["run"]} if x.get("run") else {}), "category": self.category_name(name, "code"), "added": time.strftime("%Y-%m-%d")}
                self.write(self.path("code", self.free_id("code", slugify(meta["title"])[:50].strip("-"))), dump_md(meta, "\n" + "\n".join(str(s) for s in said if s) + "\n"))
                have.add(full)

    # ----- glossary -----
    def term(self, i) -> dict:
        m, body, _ = self.read(self.need("term", i))
        try:
            y = max(0.0, min(1.0, float(m.get("y") or 0)))
        except (TypeError, ValueError):
            y = 0.0
        return {"id": i, "title": str(m.get("title") or i), "aka": str(m.get("aka") or ""), "text": body.strip(), "paper": str(m.get("paper") or ""),
                "page": m.get("page") if isinstance(m.get("page"), int) else 0, "y": y, "created": str(m.get("created") or "")}

    def save_term(self, b: dict) -> str:
        """Add a term, or change the one called b["id"]."""
        line = lambda k: re.sub(r"\s+", " ", str(b.get(k) or "")).strip()
        title, aka, i = line("title")[:120], line("aka")[:200], b.get("id")
        same = lambda s: re.sub(r"[\W_]+", " ", s).strip().lower() or s.strip().lower()
        with self.lock:
            if i:
                self.need("term", i)
            if not title:
                raise ValueError("Write the term first.")
            # an acronym can have several meanings, as long as each says what it stands for
            for o in (self.term(o) for o in self.ids("term") if o != i):
                if same(o["title"]) == same(title) and (same(o["aka"]) == same(aka) or not (i or aka)):
                    raise ValueError(f"“{o['title']}” is already in your glossary." + ("" if aka else " For another meaning, say what it stands for."))
            if i:
                self.edit("term", i, {"title": title, "aka": aka}, str(b.get("text") or "").strip(), b.get("base"))
                return i
            if b.get("paper"):
                self.need("paper", b["paper"])
            i = self.free_id("term", slugify(title)[:50].strip("-"))
            self.write(self.path("term", i), dump_md({"title": title, "aka": aka, "paper": b.get("paper") or "", "page": int(b.get("page") or 0),
                                                      "y": str(round(float(b.get("y") or 0), 4)), "created": b.get("date") or time.strftime("%Y-%m-%d")},
                                                     "\n" + str(b.get("text") or "").strip() + "\n"))
        return i

    def stands_for(self, short: str, key: str) -> str:
        """What an abbreviation is short for, if the paper writes it out: "received signal strength (RSS)"."""
        short = short.strip()
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9\-]{1,11}", short) or sum(c.isupper() for c in short) < 2:
            return ""
        letters = [c for c in short.lower().rstrip("s") if c.isalpha()] or [short[0].lower()]
        text = re.sub(r"\s+", " ", re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", self.text_of(key)))
        for m in re.finditer(r"\(\s*" + re.escape(short) + r"s?\s*\)", text):
            words = re.split(r"[.;:()]", text[max(0, m.start() - 160):m.start()])[-1].split()
            for n in range(1, min(len(words), len(letters) + 4) + 1):
                got = words[-n:]
                at, full = 0, " ".join(got).lower()
                for c in letters:  # its letters, in order
                    at = full.find(c, at) + 1
                    if not at:
                        break
                if at and got[0].lower().startswith(letters[0]) and sum(w[0].lower() in letters for w in got) * 2 >= min(len(letters), len(got) + 1):
                    if len(got) > 1 or len(full) > 7:
                        return " ".join(got).strip(" ,")
        return ""

    # ----- AI prompts -----
    # The ones that come with the app live in app/web/prompts.js.  A file here with the same id
    # is the person's version of it, or only says that it's hidden when it has no text.
    def skill(self, i) -> dict:
        m, body, _ = self.read(self.need("skill", i))
        return {"id": i, "title": str(m.get("title") or i.replace("-", " ")), "when": str(m.get("when") or ""), "note": m.get("note") is True,
                "papers": m.get("papers") if m.get("papers") in ("none", "one", "several") else "one", "hidden": m.get("hidden") is True, "text": body.strip()}

    def save_skill(self, b) -> str:
        line = lambda k, n: re.sub(r"\s+", " ", str(b.get(k) or "")).strip()[:n]
        title, text = line("title", 80), str(b.get("text") or "").strip()
        if not title:
            raise ValueError("Give the prompt a name first.")
        if not text:
            raise ValueError("Write the message for the AI first.")
        if b.get("papers") not in ("none", "one", "several"):
            raise ValueError("Say how many papers it takes.")
        with self.lock:
            i = b.get("id") or self.free_id("skill", "my-" + slugify(title)[:50].strip("-"))
            hidden = self.path("skill", i).exists() and self.skill(i)["hidden"]
            self.write(self.path("skill", i), dump_md({"title": title, "when": line("when", 200), "papers": b["papers"], "note": bool(b.get("note")), "hidden": hidden}, "\n" + text + "\n"))
        return i

    def hide_skill(self, i, hidden):
        with self.lock:
            if self.path("skill", i).exists():
                self.edit("skill", i, {"hidden": bool(hidden)})
            else:
                self.write(self.path("skill", i), dump_md({"hidden": bool(hidden)}, ""))

    # ----- videos -----
    def video(self, i) -> dict:
        m, body, _ = self.read(self.need("video", i))
        try:
            link, start = biblio.youtube_link(m.get("link"))
        except ValueError:  # the file was changed by hand
            link, start = "", 0
        return {"id": i, "title": str(m.get("title") or i), "link": link, "start": start, "playlist": "/playlist" in link, "channel": str(m.get("channel") or ""),
                "category": str(m.get("category") or ""), "added": str(m.get("added") or ""), "text": body.strip()}

    def videos(self) -> list:
        return sorted((v for v in map(self.video, self.ids("video")) if v["link"]), key=lambda v: fold(v["title"]))

    def have_video(self, link, start, but="") -> str:
        return next((v["id"] for v in self.videos() if (v["link"], v["start"]) == (link, start) and v["id"] != but), "")

    def category_name(self, name, kind="video") -> str:
        """The category as it's already written, or a tidy new name."""
        name = re.sub(r"\s+", " ", str(name or "")).strip()[:60].strip()
        return next((v["category"] for v in self.shelf(kind) if v["category"].lower() == name.lower()), name)

    def shelf(self, kind) -> list:
        return self.videos() if kind == "video" else self.codes()

    def save_video(self, b) -> str:
        link, start = biblio.youtube_link(b.get("link"))
        line = lambda k: re.sub(r"\s+", " ", str(b.get(k) or "")).strip()[:200]
        if not line("title"):
            raise ValueError("Give the video a title first.")
        with self.lock:
            i = b.get("id") or ""
            if i:
                self.need("video", i)
            if self.have_video(link, start, i):
                raise ValueError("You already have this video.")
            meta = {"title": line("title"), "link": link + (f"&t={start}s" if start else ""), "channel": line("channel"), "category": self.category_name(b.get("category")),
                    "added": self.video(i)["added"] if i else time.strftime("%Y-%m-%d")}
            i = i or self.free_id("video", slugify(meta["title"])[:50].strip("-"))
            self.write(self.path("video", i), dump_md(meta, "\n" + str(b.get("text") or "").strip() + "\n"))
        return i

    def rename_category(self, old, new, kind="video"):
        """Rename a category, merge it into another, or remove it (new = ""). What's in it always stays."""
        with self.lock:
            into = re.sub(r"\s+", " ", str(new or "")).strip()[:60].strip()
            into = next((v["category"] for v in self.shelf(kind) if v["category"].lower() == into.lower() and v["category"] != old), into)
            for v in self.shelf(kind):
                if old and v["category"] == old:
                    self.edit(kind, v["id"], {"category": into})

    # ----- when things were last touched -----
    @staticmethod
    def now() -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%S")

    def mark_opened(self, key) -> str:
        self.need("paper", key)
        with self.lock:
            p = self.root / "reading" / "opened.json"
            d = self.json(p, {})
            d[key] = self.now()
            self.dump(p, d)
        return d[key]

    def annotated(self, key) -> str:
        """When its highlights last changed. Files from before this was kept only say when each one was made."""
        a = self.json(self.path("paper", key).parent / "annotations.json", {})
        items = [i for i in a.get("items") or [] if isinstance(i, dict)]
        return str(a.get("changed") or max((str(i.get("created") or "") for i in items), default=""))

    # ----- reading time -----
    def beat(self, b: dict):
        """Record a reading session.  The browser sends running totals for its
        session, so a repeated or late message can't count time twice."""
        sid, day = str(b.get("sid", "")), str(b.get("day", ""))
        if not re.fullmatch(r"[a-z0-9]{6,24}", sid) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            raise ValueError("bad session")
        b = {k: v for k, v in b.items() if k != "off"}
        for k in ("paper", "question", "tag"):
            if b.get(k):
                self.check_id(b[k])
        secs = max(0, int(b.get("secs") or 0))
        t0 = float(b.get("t0") or 0) / 1000
        if t0:
            secs = min(secs, max(0, int(time.time() - t0) + 5))  # never more than the clock on the wall
        pages = {str(int(k)): max(0, int(v)) for k, v in (b.get("pages") or {}).items() if int(v) > 0}
        with self.lock:
            if t0 and t0 < max(self.cleared.get("*", 0), self.cleared.get(str(b.get("paper") or ""), 0)):
                return  # another window still sending the total from before a reset
            p = self.root / "reading" / f"log-{day[:7]}.json"
            log = self.json(p, {})
            old = log.get(sid, {})
            if old.get("off") and old["off"] == b.get("question"):  # taken off that question while it was still being read
                b = {**b, "question": "", "off": old["off"]}
            if secs > 0:
                log[sid] = {"day": day, "secs": max(secs, old.get("secs", 0)),
                            **{k: str(b[k]) for k in ("paper", "question", "tag", "off") if b.get(k)},
                            **({"pages": {k: max(v, old.get("pages", {}).get(k, 0)) for k, v in {**old.get("pages", {}), **pages}.items()}} if pages or old.get("pages") else {})}
                self.dump(p, log)
            if b.get("paper") and b.get("page"):
                pp = self.root / "reading" / "places.json"
                places = self.json(pp, {})
                places[str(b["paper"])] = {"page": int(b["page"]), "y": round(float(b.get("y") or 0), 3), "of": int(b.get("of") or 0),
                                           "at": time.strftime("%Y-%m-%dT%H:%M")}
                self.dump(pp, places)

    RESETS = {"time", "status", "progress", "highlights", "questions", "notes", "claude"}

    def reset(self, keys, what) -> str:
        """Start papers over. The PDF, details and tags stay, and what is cleared is kept in .trash.
        "time" is the reading time and the page you were on, so the paper no longer counts as started.
        "status" puts it back to To read. "progress" is both, and when it was opened. keys=None clears the time of everything."""
        what = set(what)
        if not what or what - self.RESETS or (keys is None and what != {"time"}):
            raise ValueError("nothing to reset")
        for k in keys or []:
            self.need("paper", k)
        with self.lock:
            base, n = self.root / ".trash" / f"{time.strftime('%Y%m%d-%H%M%S')}-reset", 2
            keep = base
            while keep.exists():
                keep, n = base.with_name(f"{base.name}-{n}"), n + 1

            def save(p, move=False):
                if p.exists():
                    dst = keep / p.relative_to(self.root)
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    (shutil.move if move else shutil.copy2)(str(p), str(dst))

            rd = self.root / "reading"
            if what & {"time", "progress"}:
                for p in self.logs():
                    if keys is None:
                        save(p, move=True)
                        continue
                    log = self.json(p, {})
                    left = {s: v for s, v in log.items() if v.get("paper") not in keys}
                    if len(left) < len(log):
                        save(p)
                        self.dump(p, left)
                for k in ["*"] if keys is None else keys:
                    self.cleared[k] = time.time()
                for name in ("places.json", "opened.json") if "progress" in what else ("places.json",):
                    d = self.json(rd / name, {})
                    gone = set(d) if keys is None else set(d) & set(keys)
                    if gone:
                        save(rd / name)
                        self.dump(rd / name, {k: v for k, v in d.items() if k not in gone})
                for k in self.ids("paper") if keys is None else keys:
                    if "progress" not in what and self.paper(k)["meta"]["status"] == "reading":
                        save(self.path("paper", k))
                        self.edit("paper", k, {"status": "to-read"})
            asked = [i for i in self.ids("question") if self.question(i)["paper"] in (keys or [])] if what & {"questions", "claude"} else []
            if "claude" in what:
                on = {f"paper:{k}" for k in keys} | {f"question:{i}" for i in asked}
                for i in self.ids("note"):
                    if self.note(i)["on"] in on:
                        save(self.path("note", i), move=True)
            if "questions" in what:
                for i in asked:
                    save(self.path("question", i), move=True)
            for k in keys or []:
                p = self.path("paper", k)
                if "highlights" in what:
                    save(p.with_name("annotations.json"), move=True)
                if what & {"notes", "status", "progress"}:
                    save(p)
                    m = {"status": "to-read", "finished": ""} if what & {"status", "progress"} else {}
                    body = None
                    if "notes" in what:
                        ab = re.search(r"(?ms)^## Abstract\s*\n.*?(?=^## |\Z)", self.paper(k)["body"])
                        body = (f"\n{ab.group(0).strip()}\n" if ab else "") + "\n## My notes\n\n"
                    self.edit("paper", k, m, body, None)
        return str(keep)

    def sessions(self) -> list:
        return [s for p in self.logs() for s in self.json(p, {}).values()]

    def logs(self) -> list:
        return [p for p in sorted((self.root / "reading").glob("log-*.json")) if re.fullmatch(r"log-\d{4}-\d{2}\.json", p.name)]

    # ----- everything at once, for the screens -----
    def state(self) -> dict:
        questions = [self.question(i) for i in self.ids("question")]
        notes = [self.note(i) for i in self.ids("note")]
        places = self.json(self.root / "reading" / "places.json", {})
        opened = self.json(self.root / "reading" / "opened.json", {})
        seen = self.json(self.root / "reading" / "pdf-trouble.json", {})
        secs, pages, spent = {}, {}, {}
        for s in self.sessions():
            k = s.get("paper")
            if k and s.get("question"):
                x = spent.setdefault(s["question"], {})
                x[k] = x.get(k, 0) + s["secs"]
            if k:
                secs[k] = secs.get(k, 0) + s["secs"]
                for n, v in s.get("pages", {}).items():
                    pages.setdefault(k, {})[n] = pages.get(k, {}).get(n, 0) + v
        for x in questions:
            x["spent"] = spent.get(x["id"], {})
        papers = []
        for k in self.ids("paper"):
            p = self.paper(k)
            p.pop("body")
            p.update(secs=secs.get(k, 0), pages=pages.get(k, {}), place=places.get(k), opened=opened.get(k) or (places.get(k) or {}).get("at", ""), annotated=self.annotated(k), trouble=self.trouble(k, p["meta"], seen), first=list(p["meta"]["prereqs"]),
                     open=sum(q["paper"] == k and q["status"] == "open" for q in questions))
            papers.append(p)
        slim = [{k: v for k, v in n.items() if k != "claude"} | {"summary": self.one_line(n["claude"])} for n in notes]
        return {"root": str(self.root), "papers": papers, "questions": questions, "tags": self.all_tags(papers, questions, slim), "notes": slim,
                "folders": self.folders(papers),
                "videos": self.videos(), "codes": self.codes(),
                "skills": [self.skill(i) for i in self.ids("skill")],
                "people": self.people(),
                "terms": sorted((self.term(i) for i in self.ids("term")), key=lambda t: (fold(t["title"]), fold(t["aka"])))}

    @staticmethod
    def one_line(t):
        m = re.search(r"(?mi)^#{1,4}\s*in one line\s*\n+\s*(.+)$", t)
        return (m.group(1) if m else re.sub(r"[#>*]+", "", t))[:240].strip()

    # ----- search -----
    def words_file(self, key) -> Path:
        return self.root / ".cache" / "words" / f"{key}.txt"

    def text_of(self, key) -> str:
        """The PDF's words, a page at a time.  The browser takes them out once and they are kept in .cache."""
        pdf, out = self.pdf(key), self.words_file(key)
        if not pdf:
            return ""
        old = self.root / ".cache" / "text" / f"{key}.txt"  # earlier versions, with spaces inside some words
        f = out if out.exists() else old
        return f.read_text(encoding="utf-8", errors="replace") if f.exists() else ""

    def unread(self) -> list:
        """The PDFs whose words haven't been taken out yet, and which file each one is."""
        out = []
        for k in self.ids("paper"):
            pdf, f = self.pdf(k), self.words_file(k)
            if pdf and not (f.exists() and f.stat().st_mtime >= pdf.stat().st_mtime):
                out.append((pdf.stat().st_size, {"key": k, "pdf": self.pdf_id(pdf)}))
        return [x for _, x in sorted(out, key=lambda x: x[0])]  # small ones first, so one big book doesn't hold up the rest

    @staticmethod
    def pdf_id(pdf: Path) -> str:
        s = pdf.stat()
        return f"{s.st_size}-{s.st_mtime_ns}"

    def folded_text(self, key) -> str:
        t = self.text_of(key)
        hit = self._cache.get("text:" + key)
        if not hit or hit[0] != t:
            hit = self._cache["text:" + key] = (t, fold(t))
        return hit[1]

    def set_text(self, key, text, pdf=""):
        """Keep a PDF's words.  pdf: the file they came from, so that a PDF replaced in the meantime is read again."""
        self.need("paper", key)
        now = self.pdf(key)
        if now and (not pdf or pdf == self.pdf_id(now)):
            self.write(self.words_file(key), text)

    def search(self, q: str, limit=40) -> list:
        words = [spellings(w) for w in re.findall(r"\w+", fold(q)) if len(w) > 1]
        if not words:
            return []
        flat = [f for w in words for f in w]
        hits = []

        def has(w, t):
            return any(f in t for f in w)

        def times(w, t):
            return sum(t.count(f) for f in w)

        def consider(kind, i, title, body, pdf="", extra=""):
            tl, bl, xl = fold(title), fold(body), fold(extra)
            known = all(has(w, tl) or has(w, bl) or has(w, xl) for w in words)
            score = 10 * sum(has(w, tl) for w in words) + min(5, sum(times(w, bl) for w in words)) + 3 if known else 0
            snip, page = "", 0
            if any(has(w, bl) for w in words) and all(has(w, tl) or has(w, bl) for w in words):
                snip = self._snip(body if len(bl) == len(body) else bl, bl, flat)
            elif pdf:
                # words must meet on one page, or long books would match everything
                best, text = 0, ""
                for n, pg in enumerate(pdf.split("\f"), 1):
                    c = all(has(w, tl) or has(w, pg) for w in words) and sum(times(w, pg) for w in words)
                    if c and c > best:
                        best, page, text = c, n, pg
                if best:
                    snip = self._snip(text, text, flat)
                    score = score or min(4, best / 2) + 5 * sum(has(w, tl) for w in words)
            if score:
                hits.append((score, kind, i, title, snip, page))
        for k in self.ids("paper"):
            p = self.paper(k)
            m = p["meta"]
            ann = self.json(self.path("paper", k).parent / "annotations.json", {}).get("items", [])
            consider("paper", k, m["title"], " ".join([p["body"], *(a.get("text", "") + " " + a.get("note", "") for a in ann)]), self.folded_text(k),
                     " ".join([*m["authors"], *m["tags"], *m["prereqs"], str(m.get("venue") or ""), str(m.get("year") or "")]))
        for i in self.ids("question"):
            x = self.question(i)
            consider("question", i, x["title"], x["answer"] + " " + x["quote"])
        for i in self.ids("tag"):
            x = self.tag(i)
            consider("tag", i, x["title"], x["text"])
        for i in self.ids("term"):
            x = self.term(i)
            consider("term", i, x["title"], x["aka"] + " " + x["text"])
        for x in self.videos():
            consider("video", x["id"], x["title"], x["text"], extra=x["channel"] + " " + x["category"])
        for x in self.codes():
            consider("code", x["id"], x["title"], x["text"], extra=" ".join([x["category"], x["file"].split("/")[-1], x["link"]]))
        for i in self.ids("note"):
            x = self.note(i)
            consider("note", i, x["title"], x["claude"] + " " + x["own"])
        hits.sort(key=lambda h: -h[0])
        return [{"kind": h[1], "id": h[2], "title": h[3], "snippet": h[4], "page": h[5]} for h in hits[:limit]]

    @staticmethod
    def _snip(t, tl, words):
        at = min((tl.find(w) for w in words if w in tl), default=0)
        s = max(0, at - 70)
        if s:  # start on a whole word
            s = max(s, t.find(" ", s, at) + 1)
        t = re.sub(r"(?m)^[ \t]*(?:#{1,6}|>|[-*])[ \t]+|\*\*|\[@[^\]]*\]", "", t[s:t.find(" ", at + 150)] if t.find(" ", at + 150) > 0 else t[s:])
        return ("… " if s else "") + re.sub(r"\s+", " ", t).strip()

    # ----- copying papers in from the robotics hub -----
    def hub_papers(self, folder) -> list:
        base = Path(str(folder)).expanduser()
        libs = sorted({*base.glob("hubs/*/library"), *([base / "library"] if (base / "library").is_dir() else [])})
        out = []
        for lib in libs:
            for p in sorted(lib.glob("*/paper.md")):
                m, _ = parse_md(p.read_text(encoding="utf-8", errors="replace"))
                size = sum(f.stat().st_size for f in p.parent.iterdir() if f.is_file())
                out.append({"key": p.parent.name, "title": str(m.get("title") or p.parent.name), "kind": str(m.get("kind") or "paper"),
                            "year": m.get("year") or "", "size": size, "folder": str(p.parent), "topics": as_list(m.get("topics")),
                            "have": bool(self.path("paper", p.parent.name).exists() or self.find_paper(m.get("doi", ""), m.get("arxiv", ""), m.get("title", "")))})
        return out

    def import_hub(self, folder, keys) -> dict:
        """Copy entries over.  The hub is only read, and nothing here is overwritten."""
        done, skipped = [], []
        for e in self.hub_papers(folder):
            if keys is not None and e["key"] not in keys:
                continue
            if e["have"] or self.path("paper", e["key"]).parent.exists():
                skipped.append(e["key"])
                continue
            dst = self.path("paper", e["key"]).parent
            tmp = self.root / ".cache" / f"import-{e['key']}"
            shutil.rmtree(tmp, ignore_errors=True)
            shutil.copytree(e["folder"], tmp)
            meta, body, raw = self.read(tmp / "paper.md")
            summary, own = split_hub_body(body)
            if summary:  # the hub's summaries were written by an AI, so they are filed as its words
                self.write(tmp / "paper.md", raw[:len(raw) - len(body)] + "\n" + own + "\n")
                self.write(self.path("note", self.free_id("note", f"hub-{slugify(e['key'])}")), dump_md({
                    "note": "paper", "title": "Summary from your robotics hub", "paper": e["title"], "id": "", "place": "", "parent": "",
                    "tags": [], "prereqs": [], "read": "", "date": str(meta.get("added") or ""), "on": f"paper:{e['key']}",
                    "written_by": "ai"}, join_own(summary, "")))
            os.replace(tmp, dst)
            done.append(e["key"])
        return {"copied": done, "skipped": skipped}
