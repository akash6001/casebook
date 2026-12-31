"""Citations: arXiv / DOI lookup, BibTeX import and export.  Standard library only."""
from __future__ import annotations

import json
import re
import ssl
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

UA = "casebook/1.0 (personal reading tool)"


def _ctx():
    return ssl.create_default_context()


def _get(url, accept=None, timeout=30, data=None, key=""):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **({"Accept": accept} if accept else {}), **({"Content-Type": "application/json"} if data else {})})
    if key:
        req.add_unredirected_header("x-api-key", key)  # never passed on to another address
    with urllib.request.urlopen(req, timeout=timeout, context=_ctx()) as r:
        return r.read()


ARXIV_RE = re.compile(r"(?:arxiv\.org/(?:abs|pdf)/|arxiv:\s*)?(\d{4}\.\d{4,5})(v\d+)?", re.I)
ARXIV_OLD_RE = re.compile(r"(?:arxiv\.org/(?:abs|pdf)/|arxiv:\s*)([a-z\-]+(?:\.[A-Z]{2})?/\d{7})(v\d+)?", re.I)
DOI_RE = re.compile(r"(10\.\d{4,9}/[^\s\"<>]+)", re.I)


def detect_identifier(s: str):
    """Return ('arxiv', id) or ('doi', doi) or (None, None) for a pasted link or id."""
    s = s.strip()
    m = DOI_RE.search(s)
    if m and "arxiv" not in s.lower():
        return "doi", m.group(1).rstrip(".,;)")
    m = ARXIV_RE.search(s) or ARXIV_OLD_RE.search(s)
    if m:
        return "arxiv", m.group(1) + (m.group(2) or "")
    if m := DOI_RE.search(s):
        return "doi", m.group(1).rstrip(".,;)")
    return None, None


ATOM = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom"}


def arxiv_lookup(aid: str):
    base = re.sub(r"v\d+$", "", aid)
    e = ET.fromstring(_get("https://export.arxiv.org/api/query?id_list=" + urllib.parse.quote(aid))).find("a:entry", ATOM)
    if e is None or e.find("a:title", ATOM) is None:
        raise ValueError(f"arXiv has no entry for {aid}")
    return _arxiv_entry(e, base, aid)


def arxiv_author(last: str, initial: str) -> list:
    """The papers there by people with this last name and initial, the newest first."""
    who = "_".join(re.findall(r"[a-z0-9]+", f"{last} {initial}".lower()))
    q = urllib.parse.urlencode({"search_query": "au:" + who, "max_results": 200, "sortBy": "submittedDate", "sortOrder": "descending"})
    out = []
    for e in ET.fromstring(_get("https://export.arxiv.org/api/query?" + q)).findall("a:entry", ATOM):
        if m := re.search(r"/abs/(.+?)(v\d+)?$", e.findtext("a:id", "", ATOM).strip()):
            out.append(_arxiv_entry(e, m.group(1), m.group(1)))
    return out


def _arxiv_entry(e, base: str, aid: str) -> dict:
    ns = ATOM
    title = re.sub(r"\s+", " ", e.findtext("a:title", "", ns)).strip()
    if title.lower() == "error":
        raise ValueError(f"arXiv has no entry for {aid}")
    authors = []
    for a in e.findall("a:author", ns):
        name = a.findtext("a:name", "", ns).strip()
        parts = name.split()
        authors.append(f"{parts[-1]}, {' '.join(parts[:-1])}" if len(parts) > 1 else name)
    published = e.findtext("a:published", "", ns)
    doi = e.findtext("x:doi", "", ns) or ""
    venue = e.findtext("x:journal_ref", "", ns) or ""
    abstract = re.sub(r"\s+", " ", e.findtext("a:summary", "", ns)).strip()
    return {
        "bibtype": "article" if venue else "misc",
        "kind": "paper",
        "title": title,
        "authors": authors,
        "year": int(published[:4]) if published[:4].isdigit() else "",
        "venue": venue or "arXiv preprint",
        "doi": doi,
        "arxiv": base,
        "url": f"https://arxiv.org/abs/{base}",
        "abstract": abstract,
        "_pdf_url": f"https://arxiv.org/pdf/{aid}",
    }


def youtube_link(text: str):
    """(tidy link, seconds it starts at) for a YouTube video or playlist."""
    text = str(text or "").strip()
    try:
        u = urllib.parse.urlsplit(text if "://" in text else "https://" + text)
        host = (u.hostname or "").lower()
    except ValueError:
        u, host = None, ""
    q = dict(urllib.parse.parse_qsl(u.query)) if u else {}
    part = [x for x in u.path.split("/") if x] if u else []
    vid = ""
    if host == "youtu.be":
        vid = part[0] if part else ""
    elif host in ("youtube.com", "youtube-nocookie.com") or host.endswith((".youtube.com", ".youtube-nocookie.com")):
        if part[:1] == ["watch"]:
            vid = q.get("v", "")
        elif len(part) > 1 and part[0] in ("shorts", "live", "embed", "v"):
            vid = part[1]
        elif part[:1] == ["playlist"] and re.fullmatch(r"[\w-]{10,60}", q.get("list", ""), re.A):
            return "https://www.youtube.com/playlist?list=" + q["list"], 0
    if not re.fullmatch(r"[\w-]{11}", vid, re.A):
        raise ValueError("That isn't a link to a YouTube video.")
    t = q.get("t") or q.get("start") or (u.fragment[2:] if u.fragment.startswith("t=") else "")
    m = re.fullmatch(r"(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s?)?", t)
    start = sum(int(x or 0) * k for x, k in zip(m.groups(), (3600, 60, 1))) if m else 0
    return "https://www.youtube.com/watch?v=" + vid, start


def youtube_lookup(link: str) -> dict:
    """The title and channel, or empty ones when YouTube doesn't say."""
    try:
        d = json.loads(_get("https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(link, safe=""), timeout=8))
        return {"title": str(d.get("title") or "").strip(), "channel": str(d.get("author_name") or "").strip()}
    except Exception:  # offline, private or gone: the person can type a title
        return {"title": "", "channel": ""}


def doi_lookup(doi: str):
    data = json.loads(_get("https://api.crossref.org/works/" + urllib.parse.quote(doi)))["message"]
    authors = []
    for a in data.get("author", []):
        if a.get("family"):
            authors.append(f"{a['family']}, {a.get('given', '')}".strip().rstrip(","))
        elif a.get("name"):
            authors.append(a["name"])
    year = ""
    for k in ("published-print", "published-online", "issued", "created"):
        dp = (data.get(k) or {}).get("date-parts")
        if dp and dp[0] and dp[0][0]:
            year = int(dp[0][0])
            break
    typ = data.get("type", "")
    bibtype = {"journal-article": "article", "proceedings-article": "inproceedings", "book": "book",
               "book-chapter": "incollection", "dissertation": "phdthesis", "report": "techreport"}.get(typ, "misc")
    abstract = re.sub(r"<[^>]+>", "", data.get("abstract", "") or "").strip()
    return {
        "bibtype": bibtype,
        "kind": "book" if bibtype == "book" else "paper",
        "title": " ".join(data.get("title") or [""]).strip(),
        "authors": authors,
        "year": year,
        "venue": " ".join(data.get("container-title") or []),
        "volume": data.get("volume", ""),
        "number": data.get("issue", ""),
        "pages": data.get("page", ""),
        "publisher": data.get("publisher", ""),
        "doi": data.get("DOI", doi),
        "url": data.get("URL", f"https://doi.org/{doi}"),
        "abstract": abstract,
    }


def download(url, dest, max_bytes=200 * 1024 * 1024):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120, context=_ctx()) as r, open(dest, "wb") as f:
        n = 0
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            n += len(chunk)
            if n > max_bytes:
                raise ValueError("download too large")
            f.write(chunk)
    with open(dest, "rb") as f:
        if f.read(5) != b"%PDF-":
            raise ValueError("the download is not a PDF")


# ---------------------------------------------------------------- BibTeX

def _latex_unescape(s):
    s = re.sub(r"\\[\"'`^~=.]\{?([A-Za-z])\}?", r"\1", s)
    for a, b in (("\\&", "&"), ("\\_", "_"), ("\\%", "%"), ("\\#", "#"), ("\\$", "$")):
        s = s.replace(a, b)
    s = s.replace("{", "").replace("}", "").replace("~", " ")
    return re.sub(r"\s+", " ", s).strip()


def parse_bibtex(text: str):
    """Parse BibTeX entries into metadata dicts (tolerant, no dependencies)."""
    out = []
    i = 0
    while True:
        m = re.compile(r"@(\w+)\s*\{\s*([^,\s]*)\s*,", re.S).search(text, i)
        if not m:
            break
        typ, key = m.group(1).lower(), m.group(2)
        j, depth = m.end(), 1
        while j < len(text) and depth:
            if text[j] == "{":
                depth += 1
            elif text[j] == "}":
                depth -= 1
            j += 1
        body = text[m.end():j - 1]
        i = j
        if typ in ("comment", "string", "preamble"):
            continue
        fields = {}
        k = 0
        while k < len(body):
            fm = re.compile(r"\s*(\w[\w\-]*)\s*=\s*", re.S).match(body, k)
            if not fm:
                break
            name = fm.group(1).lower()
            k = fm.end()
            if k < len(body) and body[k] == "{":
                d, s = 1, k + 1
                k += 1
                while k < len(body) and d:
                    if body[k] == "{":
                        d += 1
                    elif body[k] == "}":
                        d -= 1
                    k += 1
                val = body[s:k - 1]
            elif k < len(body) and body[k] == '"':
                s = k + 1
                k += 1
                while k < len(body) and not (body[k] == '"' and body[k - 1] != "\\"):
                    k += 1
                val = body[s:k]
                k += 1
            else:
                vm = re.compile(r"[^,]*").match(body, k)
                val = vm.group(0).strip()
                k = vm.end()
            fields[name] = _latex_unescape(val)
            cm = re.compile(r"\s*,?").match(body, k)
            k = cm.end()
        authors = [a.strip() for a in re.split(r"\s+and\s+", fields.get("author", "")) if a.strip()]
        authors = [a if "," in a else (f"{a.split()[-1]}, {' '.join(a.split()[:-1])}" if len(a.split()) > 1 else a) for a in authors]
        year = fields.get("year", "")
        out.append({
            "bibkey": key,
            "bibtype": typ,
            "kind": "book" if typ == "book" else ("thesis" if "thesis" in typ else "paper"),
            "title": fields.get("title", ""),
            "authors": authors,
            "year": int(year) if year.isdigit() else year,
            "venue": fields.get("journal") or fields.get("booktitle") or fields.get("school") or fields.get("institution") or "",
            "volume": fields.get("volume", ""),
            "number": fields.get("number", ""),
            "pages": fields.get("pages", "").replace("--", "-"),
            "publisher": fields.get("publisher", ""),
            "edition": fields.get("edition", ""),
            "doi": fields.get("doi", ""),
            "arxiv": fields.get("eprint", "") if "arxiv" in (fields.get("archiveprefix", "") + fields.get("journal", "")).lower() else "",
            "isbn": fields.get("isbn", ""),
            "url": fields.get("url", ""),
            "abstract": fields.get("abstract", ""),
        })
    return out


def _bib_escape(s):
    s = str(s)
    for a, b in (("&", r"\&"), ("%", r"\%"), ("#", r"\#"), ("_", r"\_")):
        s = s.replace(a, b)
    return s


def to_bibtex(meta: dict) -> str:
    typ = (meta.get("bibtype") or "misc").lower()
    key = meta.get("key") or "key"
    f = {}
    authors = meta.get("authors") or []
    if authors:
        f["author"] = " and ".join(str(a) for a in authors)
    f["title"] = "{" + str(meta.get("title", "")) + "}"
    venue = meta.get("venue") or ""
    if venue:
        f[{"article": "journal", "inproceedings": "booktitle", "incollection": "booktitle",
           "phdthesis": "school", "mastersthesis": "school", "techreport": "institution"}.get(typ, "howpublished")] = venue
    for k in ("year", "edition", "volume", "number", "pages", "publisher", "doi", "isbn", "url"):
        v = meta.get(k)
        if v not in (None, "", []):
            f[k] = str(v).replace("-", "--") if k == "pages" else v
    if meta.get("arxiv"):
        f["eprint"] = meta["arxiv"]
        f["archivePrefix"] = "arXiv"
    lines = [f"@{typ}{{{key},"]
    for k, v in f.items():
        val = str(v)
        if k not in ("url", "doi"):
            val = _bib_escape(val) if k != "title" else "{" + _bib_escape(val[1:-1]) + "}"
        lines.append(f"  {k} = {{{val}}},")
    lines.append("}")
    return "\n".join(lines)


# ---------------------------------------------------------------- reference lists

def norm_title(s) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(s or "").lower()).strip()


def split_references(text: str):
    """Split a pasted reference list into entries.  Numbered lists ("[3] ..." or
    "3. ...") may wrap over several lines; otherwise it is one entry per line."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [l.strip() for l in text.split("\n")]
    num = re.compile(r"^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+")
    if sum(1 for l in lines if num.match(l)) >= 1:
        out, cur = [], None
        for l in lines:
            if num.match(l):
                if cur:
                    out.append(cur)
                cur = num.sub("", l)
            elif l and cur is not None:
                # a word broken over two lines ("Communication-" / "Restricted") keeps its hyphen;
                # so does a page range or DOI
                cur += l if cur.endswith(("-", "–", "/")) else " " + l
            elif l:
                out.append(l)
        if cur:
            out.append(cur)
    else:
        out = [l for l in lines if l]
    return [re.sub(r"\s+", " ", x).strip() for x in out if len(x.strip()) > 5
            and not re.fullmatch(r"\W*(references|bibliography|works cited|literature)\W*", x, re.I)]


def guess_reference(text: str) -> dict:
    """What can be read from the reference text alone, for when no lookup works."""
    m = re.search(r"[“\"]([^”\"]{8,}?)[,.]?[”\"]", text)
    title = m.group(1).strip() if m else re.sub(r"^\W+", "", text)[:160]
    years = re.findall(r"\b(19[5-9]\d|20[0-4]\d)\b", re.sub(r"arXiv:\S+", "", text))
    authors = []
    if m:
        head = re.sub(r"\bet al\.?", "", text[:m.start()])
        for a in re.split(r",\s*(?:and\s+)?|\s+and\s+", head):
            a = a.strip(" ,.")
            p = re.match(r"^((?:[A-Z]\.[\s-]?)+)\s*(.+)$", a + ("." if re.fullmatch(r"(?:[A-Z]\.\s?)+[A-Z]", a) else ""))
            if p and p.group(2):
                authors.append(f"{p.group(2).strip()}, {p.group(1).strip()}")
    return {"bibtype": "misc", "kind": "paper", "title": title, "authors": authors,
            "year": int(years[-1]) if years else ""}


def reference_lookup(text: str):
    """Find a free-text reference on Crossref.  Returns (meta, sure): sure is True
    only when the title that came back really appears in the pasted text."""
    q = urllib.parse.urlencode({"query.bibliographic": text[:400], "rows": 3, "select": "DOI,title"})
    items = json.loads(_get("https://api.crossref.org/works?" + q))["message"]["items"]
    hay = f" {norm_title(text)} "
    for it in items:
        t = norm_title(" ".join(it.get("title") or []))
        if len(t) > 12 and f" {t} " in hay:
            return doi_lookup(it["DOI"]), True
    return (doi_lookup(items[0]["DOI"]), False) if items else (None, False)
