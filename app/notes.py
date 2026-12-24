"""Reading a pasted Claude note.

The research-note skill writes a fixed format, but what arrives here may have
lost its fence, had its dashes "corrected" by a phone keyboard, or miss half of
its header.  parse_note() takes anything with words in it and says, in plain
sentences, what it had to guess."""
from __future__ import annotations

import re
import time

KINDS = ("paper", "concept", "detour")
KEYS = ["note", "title", "paper", "id", "place", "parent", "tags", "prereqs", "read", "date"]
ALIASES = {"type": "note", "kind": "note", "doi": "id", "arxiv": "id", "arxiv id": "id", "prerequisites": "prereqs",
           "prerequisite": "prereqs", "prereq": "prereqs", "know first": "prereqs", "tag": "tags", "section": "place",
           "page": "place", "where": "place", "name": "title", "source": "paper"}
OWN_RE = re.compile(r"^#{1,4}\s*in my own words\b.*$", re.I | re.M)
KV_RE = re.compile(r"^\s{0,3}[*_]{0,2}([A-Za-z][A-Za-z _\-]{0,18}?)[*_]{0,2}\s*[:：][*_]{0,2}\s*(.*)$")


def _unquote(v: str) -> str:
    v = v.strip().strip("\u200b")
    if len(v) >= 2 and v[0] in "\"'“‘" and v[-1] in "\"'”’":
        v = v[1:-1]
    return v.strip()


def _list(v: str) -> list:
    v = v.strip()
    if v.startswith("["):
        v = v[1:]
    if v.endswith("]"):
        v = v[:-1]
    out = []
    for x in re.split(r"[,;]", v):
        x = re.sub(r"\s+", " ", _unquote(x).lstrip("#")).strip().lower()
        if x and x not in out and x not in ("none", "n/a"):
            out.append(x)
    return out


def outside_code(body: str) -> str:
    """The same text with fenced code blanked out (same length), so headings and
    comments inside code are never mistaken for the note's own."""
    return re.sub(r"(?ms)^(`{3,}|~{3,}).*?(?:^\1[ \t]*$|\Z)", lambda m: re.sub(r"[^\n]", " ", m.group(0)), body)


def split_own(body: str):
    """(Claude's part, the user's "In my own words" part)."""
    ms = list(OWN_RE.finditer(outside_code(body)))
    if not ms:
        return body.strip(), ""
    m = ms[-1]
    return body[:m.start()].strip(), body[m.end():].strip()


def join_own(claude: str, own: str) -> str:
    return f"\n{claude.strip()}\n\n## In my own words\n\n{own.strip()}\n"


SECTIONS = ["In one line", "Why it matters", "Key points", "How it works", "Evidence", "Limits", "Open questions", "Not sure about"]


def standard(body: str):
    """The text with the skill's sections named, levelled and ordered the standard way, and the ones it
    doesn't have.  Anything else stays with the section it was written under; no words are dropped."""
    names = {s.lower(): i for i, s in enumerate(SECTIONS)}
    known = [(m, names[m.group(2).lower()]) for m in re.finditer(r"(?m)^(#{1,4})[ \t]*[*_]{0,2}([A-Za-z ]+?)[*_]{0,2}[ \t]*:?[ \t]*[*_]{0,2}[ \t]*$", outside_code(body))
             if m.group(2).lower() in names]
    if not known:
        return body, []
    level = known[0][0].group(1)
    known = [k for k in known if k[0].group(1) == level]
    parts = []
    for n, (m, i) in enumerate(known):
        end = known[n + 1][0].start() if n + 1 < len(known) else len(body)
        parts.append((i, f"## {SECTIONS[i]}{body[m.end():end].rstrip()}"))
    parts.sort(key=lambda p: p[0])  # keeps two parts of the same name in the order they came
    out = "\n\n".join([x for x in [body[:known[0][0].start()].strip()] if x] + [p[1] for p in parts])
    return out, [s for i, s in enumerate(SECTIONS) if i not in {p[0] for p in parts}]


def _unfence(t: str, warn: list) -> str:
    m = re.search(r"(?m)^[ \t]*(~{3,}|`{3,})[ \t]*(?:markdown|md|yaml|text)?[ \t]*$", t)
    if not m:
        return t
    before = t[:m.start()]
    # a fence after the note has begun belongs to code inside the note
    if re.search(r"(?m)^\s*(?:#{1,4}\s|note\s*:|-{3,}\s*$)", before, re.I):
        return t
    rest = t[m.end():].lstrip("\n")
    ends = list(re.finditer(r"(?m)^[ \t]*" + re.escape(m.group(1)) + r"[ \t]*$", rest))
    if ends:
        # tilde fences close at the first match; a backtick fence may hold code, so take the last
        e = ends[0] if m.group(1)[0] == "~" else ends[-1]
        after = rest[e.end():].strip()
        rest = rest[:e.start()]
    else:
        after = ""
        warn.append("The note's closing fence was missing, so check that the end wasn't cut off.")
    if before.strip() or after:
        warn.append("Text outside the note was left out.")
    return rest


def parse_note(text: str) -> dict:
    warn: list[str] = []
    t = (text or "").replace("\r\n", "\n").replace("\r", "\n").replace("\ufeff", "").replace("\u00a0", " ")
    if not t.strip():
        raise ValueError("There is nothing to read: the paste is empty.")
    t = re.sub(r"(?m)^[ \t]*[—–]+-?[ \t]*$", "---", t)  # phones turn --- into a long dash
    t = _unfence(t, warn).strip("\n")
    lines = t.split("\n")
    while lines and not lines[0].strip():
        lines.pop(0)
    head, i, fenced = {}, 0, False
    if lines and re.match(r"^\s*-{3,}\s*$", lines[0]):
        fenced, i = True, 1
    last, closed = None, False
    start = i
    while i < len(lines):
        ln = lines[i]
        if re.match(r"^\s*-{3,}\s*$", ln):
            i += 1
            closed = True
            break
        if re.match(r"^\s*#{1,6}\s", ln):
            break
        item = re.match(r"^\s*[-*]\s+(.*)$", ln)
        if item and last in ("tags", "prereqs"):
            head[last] = (head.get(last) + ", " if head.get(last) else "") + _unquote(item.group(1))
            i += 1
            continue
        kv = KV_RE.match(ln)
        key = kv and ALIASES.get(kv.group(1).strip().lower(), kv.group(1).strip().lower())
        if kv and (fenced or key in KEYS):
            last = key
            if head.get(key) and not kv.group(2).strip():
                pass
            else:
                head[key] = kv.group(2)
            i += 1
            continue
        if not ln.strip():
            i += 1
            continue
        if fenced or not head:
            break
        break
    if not head:
        i = start if fenced else 0
        warn.append("No header was found, so the kind and title are guesses.")
    elif fenced and not closed:
        warn.append("The header's closing line was missing.")
    body = "\n".join(lines[i:]).strip()

    meta = {k: "" for k in KEYS}
    meta["tags"], meta["prereqs"] = [], []
    extra = {}
    for k, v in head.items():
        if k in ("tags", "prereqs"):
            meta[k] = _list(v)
        elif k in KEYS:
            meta[k] = _unquote(v)
        elif _unquote(v):
            extra[re.sub(r"[^a-z0-9_]+", "_", k)] = _unquote(v)
    if extra:
        warn.append("Kept header lines I don't know: " + ", ".join(sorted(extra)) + ".")

    has = lambda h: bool(re.search(r"(?mi)^#{1,4}\s*" + h, body))
    raw_kind = meta["note"].lower()
    found = [k for k in KINDS if k in raw_kind]
    if len(found) == 1:
        meta["note"] = found[0]
    else:
        meta["note"] = "detour" if meta["parent"] else "paper" if meta["id"] or has("evidence") or has("limits") else "concept"
        if head:
            warn.append(f"The kind of note wasn't clear, so I took it as a {meta['note']} note.")
    if not meta["title"]:
        m = re.search(r"(?m)^#\s+(.+)$", outside_code(body))
        one = re.search(r"(?mi)^#{1,4}\s*in one line\s*\n+\s*(.+)$", body)
        first = next((re.sub(r"^[#>*\-\s]+", "", l) for l in body.split("\n") if l.strip()), "")
        meta["title"] = ((m and m.group(1)) or meta["paper"] or (one and one.group(1)) or first or "Untitled note").strip()[:110]
        warn.append("The title was missing, so check the one I picked.")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", meta["date"]):
        meta["date"] = time.strftime("%Y-%m-%d")
    claude, own = split_own(body)
    if not claude and not own:
        warn.append("The note has a header but no text.")
    if own:
        warn.append("The “In my own words” part already has text. Clear it if you didn't write it.")
    claude, missing = standard(claude)
    return {"meta": meta, "extra": extra, "body": claude, "own": own, "warnings": warn, "missing": missing}
