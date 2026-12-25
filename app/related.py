"""What a paper cites, what cites it, and papers like it, from Semantic Scholar.  Standard library only.

It needs no key.  People without one share a limit, so a request can be turned away for a moment: it is tried
twice more, and what was found is kept in .cache/related/ so that opening the list again asks nothing."""
from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse

from . import biblio

SITE = "https://api.semanticscholar.org"
FIELDS = "title,year,venue,authors,externalIds,citationCount"
MOST = 1000  # the most it gives in one answer
WAITS = (2, 5)
LISTS = ("cites", "citedBy", "similar")
_one = threading.Lock()  # one paper at a time, to be polite


class Busy(Exception):
    pass


def ask(path: str, **q):
    """The answer, or None when Semantic Scholar has no such paper."""
    url = f"{SITE}/{path}" + ("?" + urllib.parse.urlencode(q) if q else "")
    for wait in (*WAITS, None):
        try:
            return json.loads(biblio._get(url))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code != 429 or wait is None:
                raise Busy() if e.code == 429 else e
            time.sleep(wait)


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


def find(meta: dict) -> dict | None:
    """The paper itself on Semantic Scholar: by its arXiv id or DOI, or else by its exact title."""
    q = "title,citationCount,referenceCount"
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


def look_up(meta: dict) -> dict:
    """The three lists, most cited first.  A list that couldn't be fetched is named in "failed"."""
    with _one:
        me = find(meta)
        if not me:
            return {"found": False}
        out = {"found": True, "id": me["paperId"], "at": time.strftime("%Y-%m-%dT%H:%M"), "failed": [],
               "total": {"cites": me.get("referenceCount") or 0, "citedBy": me.get("citationCount") or 0}}
        base = urllib.parse.quote(me["paperId"])
        for name, get in (("cites", lambda: [x.get("citedPaper") for x in (ask(f"graph/v1/paper/{base}/references", fields=FIELDS, limit=MOST) or {}).get("data") or []]),
                          ("citedBy", lambda: [x.get("citingPaper") for x in (ask(f"graph/v1/paper/{base}/citations", fields=FIELDS, limit=MOST) or {}).get("data") or []]),
                          ("similar", lambda: (ask(f"recommendations/v1/papers/forpaper/{base}", fields=FIELDS, limit=20, **{"from": "all-cs"}) or {}).get("recommendedPapers") or [])):
            try:
                got = [t for t in map(tidy, get()) if t]
            except Exception:
                out["failed"].append(name)
                got = []
            out[name] = list({x["id"] or x["title"]: x for x in got}.values())
        for name in ("cites", "citedBy"):
            out[name].sort(key=lambda x: -x["count"])
        if len(out["failed"]) == len(LISTS):
            raise Busy()
        return out
