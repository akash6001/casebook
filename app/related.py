"""What a paper cites, what cites it, papers like it, and papers on a question, from Semantic Scholar.  Standard library only.

It needs no key.  But people without one share a limit, so a request is often turned away for a moment: it is tried
again for about 15 seconds, and what was found is kept in .cache/ so that opening the list again asks nothing.

How a paper is cited comes with the lists themselves.  The one-line summaries take one request more, which is
made after the lists are shown and kept, so that they never wait for it.

With a key of their own, from Settings, a person has a limit to themselves: one request a second."""
from __future__ import annotations

import itertools
import json
import random
import re
import threading
import time
import unicodedata
import urllib.error
import urllib.parse

from . import biblio

SITE = "https://api.semanticscholar.org"
FIELDS = "title,year,venue,authors,externalIds,citationCount"
HOW = "contexts,intents,contextsWithIntent,isInfluential,"  # only the lists of citations and references have these
MOST = 1000  # the most it gives in one answer
BATCH = 500  # the most papers it takes in one question
VERSION = 2  # of a saved answer: 1 had no word on how a paper is cited
WHY = {"background": "background", "methodology": "method", "method": "method", "result": "results", "results": "results"}
WAITS = (1, 2, 4, 8)
LISTS = ("cites", "citedBy", "similar")
_one = threading.Lock()  # one paper at a time, to be polite
_turn, _last = threading.Lock(), [0.0]
KEY = ""  # the person's own, or none
PACE = 1.1  # seconds between requests with a key


class Busy(Exception):
    pass


class BadKey(ValueError):
    def __init__(self):
        super().__init__("Semantic Scholar didn't accept your key. Check it in Settings, or remove it there to go on without one.")


def _wait_turn():
    with _turn:
        time.sleep(max(0.0, _last[0] + PACE - time.monotonic()))
        _last[0] = time.monotonic()


def check_key(key: str):
    """Raises BadKey when it isn't one.  A busy answer says nothing against it."""
    try:
        biblio._get(f"{SITE}/graph/v1/paper/ARXIV:1706.03762?fields=title", key=key)
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise BadKey()
        if e.code != 429:
            raise


def ask(path: str, body=None, **q):
    """The answer, or None when Semantic Scholar has no such paper."""
    url = f"{SITE}/{path}" + ("?" + urllib.parse.urlencode(q) if q else "")
    for wait in (*WAITS, None):
        key = KEY
        if key:
            _wait_turn()
        try:
            return json.loads(biblio._get(url, **({"data": json.dumps(body).encode()} if body else {}), **({"key": key} if key else {})))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if key and e.code in (401, 403):
                raise BadKey()
            busy = e.code == 429 or e.code >= 500
            if not busy or wait is None:
                raise Busy() if busy else e
            time.sleep(wait * random.uniform(1, 1.3))  # so that several requests don't all come back at once


def tidy(p) -> dict | None:
    """One of its papers, in the words the app uses."""
    title = re.sub(r"\s+", " ", str((p or {}).get("title") or "")).strip()
    if not title:
        return None
    ids, names = p.get("externalIds") or {}, []
    for a in p.get("authors") or []:
        n = str(a.get("name") or "").split()
        if n:
            names.append(f"{n[-1]}, {' '.join(n[:-1])}" if len(n) > 1 else n[0])
    doi = str(ids.get("DOI") or "")
    return {"id": str(p.get("paperId") or ""), "title": title, "authors": names[:30], "year": p.get("year") or "", "venue": str(p.get("venue") or ""),
            "doi": "" if doi.lower().startswith("10.48550/arxiv") else doi, "arxiv": str(ids.get("ArXiv") or ""), "count": int(p.get("citationCount") or 0)}


def _why(intents) -> list:
    return list(dict.fromkeys(WHY[i] for i in map(lambda x: str(x).lower(), intents or []) if i in WHY))


def how(x: dict) -> dict:
    """How one paper cites the other: the sentences, what for, and whether it is a key citation.  Often only some of it is known."""
    said = {}
    for c in [*(x.get("contextsWithIntent") or []), *({"context": t} for t in x.get("contexts") or [])]:
        if t := re.sub(r"\s+", " ", str(c.get("context") or "")).strip():
            said.setdefault(t[:700], _why(c.get("intents")))
    why = list(dict.fromkeys([*_why(x.get("intents")), *(w for l in said.values() for w in l)]))
    return {"key": x.get("isInfluential") is True, "why": why, "said": [{"text": t, "why": w} for t, w in sorted(said.items(), key=lambda s: not s[1])][:6]}


def citations(path: str, side: str) -> list:
    try:
        got = ask(path, fields=HOW + FIELDS, limit=MOST)
    except urllib.error.HTTPError as e:
        if e.code != 400:
            raise
        got = ask(path, fields=FIELDS, limit=MOST)  # it won't give the details, so take the list without them
    return [{**t, **how(x)} for x in (got or {}).get("data") or [] if (t := tidy(x.get(side)))]


def summaries(r: dict) -> dict:
    """Semantic Scholar's one-line summaries, by paper id.  One request, so in long lists only the first papers get one."""
    ids = [[x["id"] for x in r[n] if x["id"]] for n in LISTS]
    turns = [i for row in itertools.zip_longest(*ids) for i in row if i]
    ids = list(dict.fromkeys(turns))[:BATCH]
    if not ids:
        return {}
    with _one:
        got = ask("graph/v1/paper/batch", {"ids": ids}, fields="tldr")
    out = {}
    for i, p in zip(ids, got or []):  # in the order asked, with null for one it doesn't know
        if t := re.sub(r"\s+", " ", str(((p or {}).get("tldr") or {}).get("text") or "")).strip():
            out[i] = t
    return out


def find(meta: dict, more="") -> dict | None:
    """The paper itself on Semantic Scholar: by its arXiv id or DOI, or else by its exact title."""
    q = "title,citationCount,referenceCount" + more
    arxiv, doi = re.sub(r"v\d+$", "", str(meta.get("arxiv") or "").strip()), str(meta.get("doi") or "").strip()
    if m := re.match(r"10\.48550/arxiv\.(.+)", doi, re.I):
        arxiv, doi = arxiv or m.group(1), ""
    for i in (arxiv and "ARXIV:" + arxiv, doi and "DOI:" + doi):
        if i and (p := ask("graph/v1/paper/" + urllib.parse.quote(i, safe=":/"), fields=q)) and p.get("paperId"):
            return p
    title = biblio.norm_title(meta.get("title"))
    if len(title) < 9:
        return None
    for p in (ask("graph/v1/paper/search/match", query=str(meta["title"])[:300], fields=q) or {}).get("data") or []:
        if p.get("paperId") and biblio.norm_title(p.get("title")) == title:
            return p
    return None


def search(words: list) -> dict:
    """Papers that match a few words, the closest first.  Only these words are sent.  When nothing has them all, the last ones are left out."""
    with _one:
        for n in dict.fromkeys((len(words), min(3, len(words)), min(2, len(words)))):
            q = {"query": " ".join(words[:n]), "limit": 20}
            try:
                got = ask("graph/v1/paper/search", **q, fields=FIELDS + ",tldr")
            except urllib.error.HTTPError as e:
                if e.code != 400:
                    raise
                got = ask("graph/v1/paper/search", **q, fields=FIELDS)  # it won't give the summaries, so take the papers without them
            l = [{**t, "short": re.sub(r"\s+", " ", str((p.get("tldr") or {}).get("text") or "")).strip()} for p in (got or {}).get("data") or [] if (t := tidy(p))]
            if l:
                break
    return {"words": " ".join(words), "used": " ".join(words[:n]), "at": time.strftime("%Y-%m-%dT%H:%M"), "list": l}


def _same_person(last: str, first: str, name: str) -> int:
    """How well the author a paper names fits one of its authors there: 0 not at all, 1 by initial, 2 by first name."""
    words = lambda s: re.findall(r"[^\W_]+", "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c)))
    l, f, n = words(last), words(first), words(name)
    if not l or n[-len(l):] != l:
        return 0
    n = n[:-len(l)]
    if not f or not n:
        return 1
    return 2 if f[0] == n[0] else int(f[0][0] == n[0][0] and 1 in (len(f[0]), len(n[0])))


def publications(metas: list, last: str, first: str) -> dict:
    """What a person wrote, the most cited first.  They are found through one of their papers, since many people share a name,
    and by the name alone only when it has none of those papers."""
    with _one:
        known, i = False, ""
        for meta in metas:
            who = (find(meta, ",authors") or {}).get("authors") or []
            known = known or bool(who)
            fit = [(s, a["authorId"]) for a in who if a.get("authorId") and (s := _same_person(last, first, str(a.get("name") or "")))]
            fit = [i for s, i in fit if s == max(fit)[0]]
            if len(fit) == 1:
                i = fit[0]
                break
        if not i and not known:
            i = _by_name(last, first)
        if not i:
            return {"found": False}
        got = ask(f"graph/v1/author/{urllib.parse.quote(i)}/papers", fields=FIELDS, limit=MOST)
    l = {biblio.norm_title(t["title"]): t for t in sorted(filter(None, map(tidy, (got or {}).get("data") or [])), key=lambda t: t["count"])}
    return {"found": True, "id": i, "at": time.strftime("%Y-%m-%dT%H:%M"), "list": sorted(l.values(), key=lambda t: -t["count"])}


def _full(first: str) -> bool:
    """More than an initial."""
    return len((re.findall(r"[^\W_]+", first) or [""])[0]) > 1


def _by_name(last: str, first: str) -> str:
    """The one person there with this full name, or the one who wrote nearly everything under it.  Otherwise ''."""
    if not _full(first):
        return ""
    got = (ask("graph/v1/author/search", query=f"{first} {last}".replace("-", " "), fields="name,paperCount", limit=100) or {}).get("data") or []
    n = sorted(((int(a.get("paperCount") or 0), str(a["authorId"])) for a in got if a.get("authorId") and _same_person(last, first, str(a.get("name") or "")) == 2), reverse=True)
    return n[0][1] if n and n[0][0] >= 5 * sum(c for c, _ in n[1:]) else ""


def on_arxiv(last: str, first: str) -> dict:
    """The same from arXiv, for when Semantic Scholar doesn't answer.  It knows names and not people, so it needs a full first name."""
    ascii_ = lambda s: "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
    if not _full(first):
        return {"found": False}
    l = []
    for x in biblio.arxiv_author(ascii_(last), ascii_(first)[:1]):
        names = [" ".join(reversed(a.split(", ", 1))) for a in x["authors"]]
        if any(_same_person(last, first, n) == 2 for n in names):
            l.append({"id": "arxiv:" + x["arxiv"], "title": x["title"], "authors": x["authors"][:30], "year": x["year"], "venue": x["venue"], "doi": x["doi"], "arxiv": x["arxiv"], "count": 0})
    return {"found": bool(l), "from": "arxiv", "at": time.strftime("%Y-%m-%dT%H:%M"), "list": l}


def look_up(meta: dict) -> dict:
    """The three lists, key citations first and then the most cited.  A list that couldn't be fetched is named in "failed"."""
    with _one:
        me = find(meta)
        if not me:
            return {"found": False}
        out = {"found": True, "v": VERSION, "id": me["paperId"], "at": time.strftime("%Y-%m-%dT%H:%M"), "failed": [],
               "total": {"cites": me.get("referenceCount") or 0, "citedBy": me.get("citationCount") or 0}}
        base = urllib.parse.quote(me["paperId"])
        for name, get in (("cites", lambda: citations(f"graph/v1/paper/{base}/references", "citedPaper")),
                          ("citedBy", lambda: citations(f"graph/v1/paper/{base}/citations", "citingPaper")),
                          ("similar", lambda: [t for t in map(tidy, (ask(f"recommendations/v1/papers/forpaper/{base}", fields=FIELDS, limit=20, **{"from": "all-cs"}) or {}).get("recommendedPapers") or []) if t])):
            try:
                got = get()
            except Exception:
                out["failed"].append(name)
                got = []
            out[name] = list({x["id"] or x["title"]: x for x in got}.values())
        for name in ("cites", "citedBy"):
            out[name].sort(key=lambda x: (not x["key"], -x["count"]))
        if len(out["failed"]) == len(LISTS):
            raise Busy()
        return out
