"""What could help answer a question, from everything already here.  Nothing goes online.

The question's own words count most, then the words of the passage that raised it.  A word that few things have says
more than one that is everywhere.  A long PDF is judged by its best single page, so a book can't win by its size."""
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
includes provide provides obtained existing particular ranked ranking rank today look looks next every across often currently available""".split())
OWN, PASSAGE = 1.0, 0.5  # how much a word counts
MOST = 5  # words to look for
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


def choose(docs: list, title: list, passage: list, extra: list, forms) -> list:
    """The words to look for: the question's own, then the most telling of the passage's that other things have too."""
    out, seen = [], set()

    def take(w):
        if stem(w) not in seen and len(out) < MOST:
            seen.add(stem(w))
            out.append(w)
    for w in [w for w in title if w not in PLAIN] or title:
        take(w)
    if len(out) < 3:
        own, rest = [forms(w) for w in out], []
        for n, w in enumerate(x for x in passage if x not in PLAIN):
            s = forms(w)
            have = [d for d in docs if d.has(s)]
            # a word that few things have, on a page together with the question's words in as many of them as can be
            near = sum(any(set(d.look(s)) & set(d.look(o)) for o in own) for d in have) if own else len(have)
            if len(have) > 1:
                rest.append((-(near + .1) * math.log(len(docs) / len(have) + .01), n, w))
        for _, _, w in sorted(sorted(rest)[:4 - len(out)], key=lambda x: x[1]):  # in the order they were written
            take(w)
    if len(out) < 3:  # a short question needs to know its field
        for w in extra:
            take(w)
    return out


def rank(docs: list, words: dict, forms, skip=()) -> list:
    """(score, doc, page) for each thing that has enough of the words, the best first.  words: how much each one counts.
    skip: a (document id, page) that is where the question came from."""
    known = {}
    for w, much in words.items():
        n = sum(d.has(forms(w)) for d in docs)
        if n:
            known[forms(w)] = (much, much * math.log(1 + len(docs) / n))
    if not known:
        return []
    total, own, out = sum(v for _, v in known.values()), {s for s, (m, _) in known.items() if m == OWN}, []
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
            if own and not got & own:
                continue
            share = sum(known[s][1] for s in got) / total
            if share < (PAGE if d.long else NOTE) or (len(got) < 2 and share < ALONE):
                continue
            often = sum(known[s][1] * n / (n + 2) for s, n in has.items()) / total
            best = max(best, (share + often + sum(known[s][1] for s in heads) / total, p), key=lambda x: (x[0], -x[1]))
        if best[0]:
            out.append((best[0], d, best[1]))
    return sorted(out, key=lambda x: -x[0])


def passage(text: str, words: list, forms, fold) -> str:
    """The sentence of a page that says most about the words."""
    text = re.sub(r"\s+", " ", re.sub(r"(?<=[a-z])-\s*\n\s*(?=[a-z])", "", re.sub(r"(?m)^[ \t]*(?:#{1,6}|>|[-*])[ \t]+|\*\*|\[@[^\]]*\]", "", text))).strip()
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
