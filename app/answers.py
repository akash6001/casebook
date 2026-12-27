"""What could help answer a question, from everything already here.  Nothing goes online.

The person chooses the words to look for; some are suggested from around the passage that raised the question.
A word that few things have says more than one that is everywhere.  A long PDF is judged by its best single page, so a
book can't win by its size."""
from __future__ import annotations

import bisect
import math
import re

STOP = set("""what why how does do did is are was were the a an of in on for to and or this that it with by from here there matter mean means work works
use used using when which who can could should would they them their be about any between same different difference better best more most than then into
like exactly actually called need needs happen happens one ones two make makes made cause causes worse paper system have has had been will not but its may also only""".split())
# too common in papers to be worth taking from a passage
PLAIN = set("""our such each per all both many much very over under after before within without through during while where whose these those we you your his
her new three first second high low higher lower large small good show shows shown given based propose proposed present presented approach method methods
result results section figure table equation however therefore thus since due able achieve achieves achieved several respectively example including include
includes provide provides obtained existing particular ranked ranking rank today look looks next every across often currently available true false right wrong called means mean understand part tutorial""".split())
MOST = 5  # words to suggest
AROUND = 350  # letters on each side of a passage that are about the same thing
COMMON = 0.6  # a word in more than this share of the PDFs says nothing
WORTH = 2.2  # what a word must score to be suggested
ABBR = r"\b(?=[A-Za-z0-9]{2,8}\b)[A-Za-z0-9]*[A-Z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*\b"  # UWB, NanoSLAM
PAGE, NOTE = 0.34, 0.25  # the share of the words, by weight, that a page and a short entry must have
ALONE = 0.5  # and the share that a single word needs to be enough


def words_in(text: str) -> list:
    return list(dict.fromkeys(w for w in re.findall(r"[^\W_]+", text) if len(w) > 2 and not w[0].isdigit() and w not in STOP))


def stem(w: str) -> str:
    """measure, measured, measurement and measuring are looked for as one word."""
    while (s := re.sub(r"(ations?|ments?|ings?|ers?|ed|es|e|s)$", "", w)) != w and len(s) > 3:
        w = s
    return w


class Doc:
    """One thing that could help: its title, and its text in pages."""
    def __init__(self, kind, id, title, text, title_words, pages=False):
        self.kind, self.id, self.title, self.text, self.head = kind, id, title, text, title_words
        self.starts = [0, *(m.end() for m in re.finditer("\f", text))] if pages else [0]
        self.long, self.found = pages, {}

    def look(self, s: tuple) -> dict:
        """How often a word is on each page.  It must start there: "art" isn't in "start"."""
        if s not in self.found:
            n = {}
            for form in s:
                at = self.text.find(form)
                while at >= 0:
                    if not at or not self.text[at - 1].isalnum():
                        p = bisect.bisect_right(self.starts, at)
                        n[p] = n.get(p, 0) + 1
                    at = self.text.find(form, at + len(form))
            self.found[s] = n
        return self.found[s]

    def titled(self, s: tuple) -> bool:
        return any(re.search(r"(?<![^\W_])" + re.escape(f), self.head) for f in s)

    def has(self, s: tuple) -> bool:
        return bool(self.look(s)) or self.titled(s)


def squash(text: str) -> str:
    """One line, with words that a PDF broke at the end of a line put together again."""
    return re.sub(r"\s+", " ", re.sub(r"(?<=[a-z])-\s*\n\s*(?=[a-z])", "", text)).strip()


def around(page: str, quote: str, fold) -> tuple:
    """The text around a passage, and where the passage is in it.  ('', 0) when the page doesn't have it."""
    text = squash(page)
    # letters and digits only: spaces, hyphens and joined letters come out differently from the page and from the PDF
    flat = [(c, n) for n, x in enumerate(text) for c in fold(x) if c.isalnum()]
    want = "".join(c for c in fold(quote) if c.isalnum())
    at = "".join(c for c, _ in flat).find(want) if want else -1
    if at < 0:
        return "", 0
    first, last = flat[at][1], flat[at + len(want) - 1][1]
    a = max(0, first - AROUND)
    return text[a:last + AROUND], (first + last) // 2 - a


def suggest(docs: list, here, question: str, near: str, mid: int, names: list, forms, fold) -> list:
    """Words worth looking for, for the person to pick from: specific ones only, so often there are few or none.
    The question's own, the person's terms and tags that are near the passage, abbreviations, and words the paper is about."""
    long, found = [d for d in docs if d.long] or docs, {}

    def rare(w):
        n = sum(d.has(forms(w)) for d in long)
        return 0 if not n or n > COMMON * len(long) and len(long) > 3 else math.log(1 + len(long) / n)

    def add(w, score):
        k = stem(fold(w))
        if k not in found or found[k][0] < score:
            found[k] = (score, w)
    for w in words_in(fold(question)):
        if w not in PLAIN and rare(w):
            add(w, 9)
    for w in re.findall(ABBR, question):
        add(w, 9)
    head, flat = fold(here.title) if here else "", fold(near)
    written = {fold(w): w for w in re.findall(ABBR, near)}
    for name in names:
        if len(name) > 2 and re.search(r"(?<![^\W_])" + re.escape(fold(name)) + r"(?![^\W_])", flat):
            add(written.get(fold(name), name), 6)
    often = (lambda w: sum(here.look(forms(w)).values())) if here else lambda w: 0
    spots = [(m.group(), m.start()) for m in re.finditer(r"[^\W_]+", near)]
    for w, at in spots:
        f, close = fold(w), 1 - .6 * min(1, abs(at - mid) / AROUND)
        titled = 1 if re.search(r"(?<![^\W_])" + re.escape(stem(f)), head) else 0
        if re.fullmatch(ABBR, w):
            if here and len(re.findall(r"\b" + re.escape(f) + r"\b", here.text)) > 2:
                add(w, 3 + close + titled)
        elif len(f) > 4 and not w[0].isdigit() and f not in STOP and f not in PLAIN and often(f) > 3 and rare(f):
            add(f, close * (min(often(f), 20) / 10 + rare(f)) + titled)
    good = sorted(found.values(), key=lambda x: -x[0])
    return [w for s, w in good if s >= WORTH][:MOST]


def rank(docs: list, words: list, forms, skip=()) -> list:
    """(score, doc, page) for each thing that has enough of the words, the best first.
    skip: a (document id, page) that is where the question came from."""
    known = {}
    for w in words:
        n = sum(d.has(forms(w)) for d in docs)
        if n:
            known[forms(w)] = math.log(1 + len(docs) / n)
    if not known:
        return []
    total, out = sum(known.values()), []
    for d in docs:
        heads, pages = {s for s in known if d.titled(s)}, {}
        for s in known:
            for p, n in d.look(s).items():
                pages.setdefault(p, {})[s] = n
        if skip and d.id == skip[0]:
            pages.pop(skip[1], None)
            if not pages:
                continue  # its title alone is no news on its own question
        best = (0, 0)
        for p, has in pages.items() or [(0, {})]:
            got = heads | set(has)
            share = sum(known[s] for s in got) / total
            if share < (PAGE if d.long else NOTE) or (len(got) < 2 and share < ALONE):
                continue
            often = sum(known[s] * n / (n + 2) for s, n in has.items()) / total
            best = max(best, (share + often + sum(known[s] for s in heads) / total, p), key=lambda x: (x[0], -x[1]))
        if best[0]:
            out.append((best[0], d, best[1]))
    return sorted(out, key=lambda x: -x[0])


def passage(text: str, words: list, forms, fold) -> str:
    """The sentence of a page that says most about the words."""
    text = squash(re.sub(r"(?m)^[ \t]*(?:#{1,6}|>|[-*])[ \t]+|\*\*|\[@[^\]]*\]", "", text))
    best = (0, "")
    for s in re.split(r"(?<=[.?!])\s+(?=[A-Z0-9“\"(])", text):
        f = fold(s)
        n = sum(any(re.search(r"(?<![^\W_])" + re.escape(x), f) for x in forms(w)) for w in words)
        if n > best[0]:
            best = (n, s)
    s = best[1]
    if len(s) > 240:
        f = fold(s)
        at = min((m.start() for w in words for x in forms(w) if (m := re.search(r"(?<![^\W_])" + re.escape(x), f))), default=0)
        a = s.rfind(" ", 0, max(0, at - 60)) + 1
        s = ("… " if a else "") + s[a:a + 240].rsplit(" ", 1)[0] + " …"
    return s
