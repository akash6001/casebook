"""Run:  python3 tests/test_casebook.py      (standard library only, uses throwaway folders)"""
import json
import os
import plistlib
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app import biblio, related, shortcut  # noqa: E402
from app.notes import KEYS, SECTIONS, parse_note  # noqa: E402
from app.server import Tabs, serve, start_command  # noqa: E402
from app.store import Casebook, data_folder, dump_md, parse_md, set_meta  # noqa: E402

GOOD = """~~~~markdown
---
note: paper
title: NanoSLAM
paper: Niculescu et al. (2024), NanoSLAM: Enabling Fully Onboard SLAM for Tiny Robots
id: 2309.09000
place:
parent:
tags: [slam, nano drone]
prereqs: [pose graph, scan matching]
read: excerpt
date: 2026-12-24
---

## In one line
SLAM on a very small drone: it runs onboard.

## How it works
$$x_{t+1} = f(x_t)$$

```python
# In my own words
print("~~~")
```

## Evidence
1. Mapping error (§5).

## In my own words
~~~~
Here is one more thing.
"""


class Notes(unittest.TestCase):
    def test_good(self):
        n = parse_note(GOOD)
        self.assertEqual(n["meta"]["note"], "paper")
        self.assertEqual(n["meta"]["id"], "2309.09000")
        self.assertEqual(n["meta"]["prereqs"], ["pose graph", "scan matching"])
        self.assertTrue(n["body"].startswith("## In one line"))
        self.assertIn('print("~~~")', n["body"])
        self.assertIn("Mapping error", n["body"])
        self.assertEqual(n["own"], "")
        self.assertEqual(n["warnings"], ["Text outside the note was left out."])

    def test_without_fence_is_the_same(self):
        inner = GOOD.split("markdown\n", 1)[1].split("\n~~~~", 1)[0]
        a, b = parse_note(GOOD), parse_note(inner)
        self.assertEqual((a["meta"], a["body"]), (b["meta"], b["body"]))
        self.assertEqual(b["warnings"], [])

    def test_backtick_fence_with_code_inside(self):
        t = GOOD.replace("~~~~markdown", "```markdown").replace("\n~~~~\nHere is one more thing.\n", "\n```\n")
        self.assertIn("Mapping error", parse_note(t)["body"])

    def test_phone_dashes_and_missing_fence_end(self):
        t = GOOD.replace("---", "—").replace("\n~~~~\nHere is one more thing.\n", "\n")
        n = parse_note(t)
        self.assertEqual(n["meta"]["title"], "NanoSLAM")
        self.assertTrue(any("closing fence" in w for w in n["warnings"]))

    def test_header_keys_missing_extra_and_renamed(self):
        n = parse_note("---\nType: Detour\nPrerequisites:\n  - Bayes rule\n  - \"Particle filter\"\nmood: tired\n---\n## In one line\nResampling picks likely particles.\n")
        self.assertEqual(n["meta"]["note"], "detour")
        self.assertEqual(n["meta"]["prereqs"], ["bayes rule", "particle filter"])
        self.assertEqual(n["extra"], {"mood": "tired"})
        self.assertEqual(n["meta"]["title"], "Resampling picks likely particles.")

    def test_header_never_closed(self):
        n = parse_note("---\nnote: concept\ntitle: Particle filter\n\n## Key points\n- a\n")
        self.assertEqual(n["meta"]["title"], "Particle filter")
        self.assertEqual(n["body"], "## Key points\n- a")

    def test_no_header_at_all(self):
        n = parse_note("The particle filter keeps many guesses.\n\nNote: this is text.")
        self.assertEqual(n["meta"]["note"], "concept")
        self.assertIn("Note: this is text.", n["body"])
        self.assertTrue(n["warnings"])

    def test_the_skill_and_the_app_agree_on_the_layout(self):
        text = (ROOT / "app/web/skills/research-note/SKILL.md").read_text(encoding="utf-8")
        blocks = re.findall(r"(?ms)^~~~~markdown\n.*?^~~~~$", text)
        self.assertEqual(len(blocks), 2)  # the empty layout and the example
        for b in blocks:
            n = parse_note(b)
            self.assertEqual((n["warnings"], n["missing"], n["own"], n["extra"]), ([], [], "", {}))
            self.assertEqual(re.findall(r"(?m)^## (.+)$", n["body"]), SECTIONS)
            self.assertEqual(re.findall(r"(?m)^([a-z]+):", b), KEYS)

    def test_sections_are_put_in_the_standard_order(self):
        n = parse_note("---\nnote: detour\ntitle: Why?\n---\nHello.\n\n### Limits:\nL\n\n### **Key Points**\n- k\n#### Limits\ndeeper\n### My extra\nx\n```\n### Evidence\n```\n### in one line\nOne.\n\n## In my own words\nmine\n")
        self.assertEqual(n["body"], "Hello.\n\n## In one line\nOne.\n\n## Key points\n- k\n#### Limits\ndeeper\n### My extra\nx\n```\n### Evidence\n```\n\n## Limits\nL")
        self.assertEqual((n["own"], n["missing"]), ("mine", ["Why it matters", "How it works", "Evidence", "Open questions", "Not sure about"]))
        self.assertEqual(parse_note(GOOD)["missing"][0], "Why it matters")  # notes from the first version still paste

    def test_empty(self):
        with self.assertRaises(ValueError):
            parse_note("  \n ")

    def test_template_kind_line_left_in(self):
        n = parse_note("---\nnote: paper | concept | detour\ntitle: X\nparent: Why?\n---\nhi")
        self.assertEqual(n["meta"]["note"], "detour")

    def test_windows_line_ends(self):
        self.assertEqual(parse_note(GOOD.replace("\n", "\r\n"))["body"], parse_note(GOOD)["body"])


class Files(unittest.TestCase):
    def test_header_roundtrip_and_small_edits(self):
        meta = {"title": 'A "b": c, [d]', "authors": ["Lu, X.", "O'Neil, Y"], "year": 2024, "arxiv": "2401.10", "tags": []}
        self.assertEqual(parse_md(dump_md(meta, "\nbody\n"))[0], meta)
        raw = "---\ntitle: X   # keep me\ntags:\n  - a\n  - b\nodd: [1, 2]\n---\n\n# Body  \ntags: no\n"
        out = set_meta(raw, {"tags": ["c"], "status": "read"})
        self.assertEqual(out, '---\ntitle: X   # keep me\ntags: ["c"]\nodd: [1, 2]\nstatus: "read"\n---\n\n# Body  \ntags: no\n')

    def test_unquoted_arxiv_id_keeps_its_zero(self):
        self.assertEqual(parse_md("---\narxiv: 2309.09000\n---\n")[0]["arxiv"], "2309.09000")

    def test_reference_list(self):
        refs = biblio.split_references("REFERENCES\n[1] A. B. Cee, “One\ntwo,” 2020.\n[2] F. Amigoni, J. Banfi, “Multirobot Exploration of Communication-\nRestricted Environments: A Survey,” IEEE Intell. Syst., vol. 32, no. 6, pp. 48–\n57, 2017.\n")
        self.assertEqual(refs, ["A. B. Cee, “One two,” 2020.", "F. Amigoni, J. Banfi, “Multirobot Exploration of Communication-Restricted Environments: A Survey,” IEEE Intell. Syst., vol. 32, no. 6, pp. 48–57, 2017."])
        g = biblio.guess_reference(refs[1])
        self.assertEqual((g["title"], g["year"], g["authors"]), ("Multirobot Exploration of Communication-Restricted Environments: A Survey", 2017, ["Amigoni, F.", "Banfi, J."]))


class Folder(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp())
        self.new, self.old = self.home / "CasebookFiles", self.home / "PaperDesk"

    def tearDown(self):
        shutil.rmtree(self.home)

    def test_the_old_folder_is_renamed_with_everything_in_it(self):
        Casebook(self.old)
        (self.old / "code" / "mine.py").write_text("x = 1")
        self.assertEqual(data_folder(self.home), self.new)
        self.assertEqual(((self.new / "code" / "mine.py").read_text(), self.old.exists()), ("x = 1", False))
        self.assertEqual(data_folder(self.home), self.new)

    def test_either_earlier_name_is_found(self):
        Casebook(self.home / "ResearchReadingAssistant")
        (self.home / "ResearchReadingAssistant" / "code" / "mine.py").write_text("x = 2")
        Casebook(self.old)  # left behind by an older copy: not touched
        self.assertEqual(data_folder(self.home), self.new)
        self.assertEqual(((self.new / "code" / "mine.py").read_text(), self.old.exists()), ("x = 2", True))

    def test_papers_never_go_into_a_copy_of_the_app(self):
        self.assertNotEqual(self.new.name.lower(), "casebook")  # a clone could be called that, and a Mac ignores case
        self.new.mkdir()
        (self.new / "casebook.py").write_text("")
        with self.assertRaises(ValueError):
            serve(self.new, 0)
        self.assertEqual([p.name for p in self.new.iterdir()], ["casebook.py"])

    def test_nothing_is_merged_or_replaced(self):
        self.assertEqual(data_folder(self.home), self.new)  # nothing there yet
        Casebook(self.old)
        self.new.mkdir()
        self.assertEqual(data_folder(self.home), self.old)  # the name is taken by something else
        Casebook(self.new)
        self.assertEqual(data_folder(self.home), self.new)
        self.assertTrue(self.old.exists())

    def test_a_running_app_keeps_its_folder(self):
        d, httpd = serve(self.old, 0)
        try:
            with self.assertRaises(OSError):
                serve(lambda: data_folder(self.home), httpd.server_address[1])
            self.assertTrue(self.old.exists() and not self.new.exists())
        finally:
            httpd.server_close()


class AppCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.d, self.httpd = serve(self.tmp / "files", 0)
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        shutil.rmtree(self.tmp)

    def call(self, path, body=None, method=None, headers=None, raw=None, full=False):
        data = raw if raw is not None else None if body is None else json.dumps(body).encode()
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path if path[0] == '/' else '/api/' + path}", data=data,
                                   method=method or ("POST" if data is not None else "GET"), headers=headers or {})
        with urllib.request.urlopen(r) as f:
            b = f.read()
            if full:
                return f, b
            return json.loads(b) if "json" in f.headers["Content-Type"] else b

    def fails(self, code, *a, **k):
        with self.assertRaises(urllib.error.HTTPError) as c:
            self.call(*a, **k)
        self.assertEqual(c.exception.code, code)
        return json.loads(c.exception.read())["error"]

    def paper(self, title="NanoSLAM: Enabling Fully Onboard SLAM for Tiny Robots", **m):
        return self.call("paper", {"meta": {"title": title, "authors": "Niculescu, V.; Benini, L.", "year": "2024", **m}})["key"]


class OtherSystems(AppCase):
    def test_names_windows_keeps_for_itself(self):
        i = self.call("question", {"title": "Con?"})["id"]
        self.assertEqual(i, "con-1")
        self.assertEqual(self.d.path("question", i).read_bytes().count(b"\r"), 0)

    def test_how_to_start_it_again(self):
        self.assertEqual(start_command(["--port", "9", "--no-browser"], "/a b/casebook", False), "cd '/a b/casebook' && python3 casebook.py --port 9")
        self.assertRegex(start_command(["--data", "C:\\my files"], "C:\\a b", True), r'^(py|python) "C:\\a b\\casebook\.py" --data "C:\\my files"$')


class Icon(unittest.TestCase):
    """The files behind the icon.  tests/icon.py makes a real one and clicks it, on GitHub."""
    def setUp(self):
        self.home = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home)
        for k in ("XDG_DATA_HOME", "XDG_STATE_HOME"):
            old = os.environ.pop(k, None)
            if old is not None:
                self.addCleanup(os.environ.__setitem__, k, old)

    @unittest.skipUnless(sys.platform == "darwin", "needs the tools of a Mac")
    def test_mac(self):
        app = self.home / "Applications" / "Casebook.app"
        start = app / "Contents" / "Resources" / "start.sh"
        (app / "Contents" / "MacOS").mkdir(parents=True)
        (app / "Contents" / "MacOS" / "Casebook").write_text(f"# {shortcut.MARK}")  # made by the first version: replaced
        self.assertIn("To remove it", shortcut.make(["--port", "9"], self.home, "mac", "/opt/my python/bin/python3", "/Users/a/it's here/casebook"))
        info = plistlib.loads((app / "Contents" / "Info.plist").read_bytes())
        self.assertFalse((app / "Contents" / "MacOS" / "Casebook").exists() or info.get("LSUIElement"))
        self.assertTrue((app / "Contents" / "Resources" / (info["CFBundleIconFile"] + ".icns")).is_file())
        subprocess.run(["codesign", "--verify", "--strict", str(app)], check=True)
        shortcut.make([], self.home, "mac", "/other/python3", "/x")  # made again: its own is replaced
        self.assertIn("/other/python3", start.read_text())
        self.assertEqual([p.name for p in app.parent.iterdir()], ["Casebook.app"])
        start.write_text("someone else's")
        with self.assertRaisesRegex(ValueError, "Nothing was changed"):
            shortcut.make([], self.home, "mac", "/other/python3", "/x")
        self.assertEqual(start.read_text(), "someone else's")

    @unittest.skipIf(os.name == "nt", "needs a Unix shell")
    def test_it_says_what_is_wrong(self):
        for on in ("mac", "linux"):
            for python, folder, want in ((sys.executable, self.home / "it's gone", "any more"), (self.home / "no python", Path(__file__).resolve().parents[1], "is gone")):
                f, log = self.home / "start", self.home / "log" / "x.log"
                with mock.patch.multiple(shortcut, MAC_SAY=":", LINUX_SAY=":"):  # no message on the screen of whoever runs the tests
                    f.write_text(shortcut.script(on, python, folder, [], log))
                r = subprocess.run(["/bin/sh", str(f)], capture_output=True, text=True, timeout=20)
                self.assertEqual(r.returncode, 1, r.stderr)
                self.assertIn(want, log.read_text())

    @unittest.skipIf(os.name == "nt", "Windows writes these paths its own way")
    def test_linux(self):
        shortcut.make([], self.home, "linux", "/usr/bin/python3", "/a b/casebook")
        entry = self.home / ".local" / "share" / "applications" / "casebook.desktop"
        self.assertIn("Terminal=false", entry.read_text())
        entry.write_text("[Desktop Entry]")
        self.assertRaises(ValueError, shortcut.make, [], self.home, "linux", "/usr/bin/python3", "/a b/casebook")

    def test_windows_start_file(self):
        text = shortcut.WINDOWS_START.format(mark=shortcut.MARK, folder="C:\\it's\\casebook", gone="gone", args=["--port", "9"], log="C:\\log")
        compile(text, "start.pyw", "exec")
        self.assertIn("--from-icon", text)


class LastTab(unittest.TestCase):
    def test_when_it_is_over(self):
        t = Tabs()
        t.WAIT = -1
        self.assertFalse(t.over())  # nothing has opened yet
        for tab in "ab":
            t.join(tab, 1)
            t.tell(tab, "seen")
        t.tell("a", "closing")
        t.join("a", -1)
        self.assertFalse(t.over())
        t.join("b", -1)  # the browser quit without a word
        t.work(1)
        self.assertFalse(t.over())  # still busy with something
        t.work(-1)
        self.assertTrue(t.over())
        t.join("c", 1)  # opened again in time
        self.assertFalse(t.over())
        t.join("c", -1)
        t.WAIT = 60
        self.assertFalse(t.over())

    def test_a_sleeping_page_ends_nothing(self):
        t = Tabs()
        t.WAIT = -1
        for tab in "ab":
            t.join(tab, 1)
            t.tell(tab, "seen")
        t.tell("a", "hidden")
        t.tell("b", "closing")
        t.tell("b", "hidden")
        t.join("b", -1)
        t.join("a", -1)
        self.assertFalse(t.over())
        t.tell("a", "closing")  # its goodbye came after all
        self.assertTrue(t.over())


class ShutDown(unittest.TestCase):
    def test_from_the_app(self):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        p = subprocess.Popen([sys.executable, str(Path(__file__).resolve().parents[1] / "casebook.py"), "--data", str(tmp / "files"),
                              "--port", str(port), "--no-browser"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.addCleanup(p.stdout.close)
        self.addCleanup(p.kill)
        url = f"http://127.0.0.1:{port}/api/"
        for _ in range(100):
            try:
                urllib.request.urlopen(url + "ping").close()
                break
            except OSError:
                time.sleep(.1)
        # another website can't do it
        with self.assertRaises(urllib.error.HTTPError) as c:
            urllib.request.urlopen(urllib.request.Request(url + "shutdown", b"{}", {"Origin": "https://example.com"}))
        self.assertEqual(c.exception.code, 403)
        c.exception.close()
        self.assertIsNone(p.poll())
        with urllib.request.urlopen(urllib.request.Request(url + "shutdown", b"{}")) as f:
            self.assertEqual(json.loads(f.read()), {"ok": True})
        self.assertEqual(p.wait(10), 0)
        self.assertIn("Casebook has quit.", p.stdout.read())


class Detours(AppCase):
    def test_nested_question_remembers_both_spots(self):
        a, b = self.paper(), self.paper("Particle filters")
        q1 = self.call("question", {"title": "Why a pose graph?", "paper": a, "page": 4, "y": .37, "quote": "pose\ngraph"})["id"]
        self.call("question", {"id": q1, "visit": b}, "PUT")
        self.call("question", {"id": q1, "visit": a}, "PUT")  # its own paper isn't a detour
        q2 = self.call("question", {"title": "What is resampling?", "paper": b, "page": 9, "parent": q1})["id"]
        s = {q["id"]: q for q in self.call("state")["questions"]}
        self.assertEqual((s[q1]["page"], s[q1]["y"], s[q1]["quote"], s[q1]["visited"]), (4, .37, "pose graph", [b]))
        self.assertEqual((s[q2]["parent"], s[q2]["paper"], s[q2]["page"]), (q1, b, 9))
        self.call("question", {"id": q2, "status": "answered", "date": "2026-12-24"}, "PUT")
        st = self.call("state")
        self.assertEqual({p["id"]: p["open"] for p in st["papers"]}, {a: 1, b: 0})
        self.call("question", {"id": q2, "status": "open"}, "PUT")
        self.assertEqual(self.d.question(q2)["closed"], "")

    def test_bad_input(self):
        self.fails(400, "question", {"title": "  "})
        self.fails(404, "question", {"title": "x", "paper": "nope"})
        self.fails(400, "question", {"title": "x", "paper": "../../etc"})

    def test_two_editors_do_not_overwrite_each_other(self):
        q = self.call("question", {"title": "Q"})["id"]
        self.call("question", {"id": q, "answer": "first", "base": ""}, "PUT")
        self.fails(400, "question", {"id": q, "answer": "second", "base": ""}, "PUT")
        self.assertEqual(self.d.question(q)["answer"], "first")


class Tags(AppCase):
    def tags(self):
        return {t["id"]: t for t in self.call("state")["tags"]}

    def test_prerequisites(self):
        k = self.paper()
        self.call("paper", {"key": k, "meta": {"tags": ["slam"], "prereqs": ["Pose graph", "Kalman filter"]}}, "PUT")
        p = self.call("state")["papers"][0]
        self.assertEqual((p["meta"]["tags"], p["first"]), (["slam", "pose graph", "kalman filter"], ["pose graph", "kalman filter"]))
        (self.d.root / "tags/pose-graph.md").write_text('---\ntitle: "pose graph"\nknown: true\n---\n\nmine\n')  # from an older version
        self.assertEqual(len(self.call("state")["papers"][0]["first"]), 2)
        self.assertEqual(self.tags()["pose-graph"]["text"], "mine")

    def test_many_papers_at_once(self):
        a, b = self.paper(), self.paper("Particle filters")
        self.call("tag/papers", {"name": "#Swarm", "keys": [a, b]})
        self.call("tag/papers", {"name": "swarm", "keys": [a]})
        self.assertEqual(sorted(self.tags()["swarm"]["papers"]), sorted([a, b]))
        self.assertEqual(self.d.paper(a)["meta"]["tags"], ["swarm"])
        self.fails(400, "tag/papers", {"name": " # ", "keys": [a]})

    def test_rename_merge_remove(self):
        a, b = self.paper(tags=["bug-algorithms", "x"]), self.paper("Two", tags=["bug algorithm"])
        q = self.call("question", {"title": "Q"})["id"]
        self.call("question", {"id": q, "tags": ["bug-algorithms"]}, "PUT")
        n = self.call("note", {"text": "---\nnote: concept\ntitle: bug-algorithms\ntags: [bug-algorithms]\n---\nhi", "target": "tag", "id": ""})
        self.call("tag", {"name": "bug-algorithms", "text": "one"}, "PUT")
        self.call("tag", {"name": "bug algorithm", "text": "two"}, "PUT")
        self.call("tag/rename", {"from": "bug-algorithms", "to": "Bug algorithm"})
        t = self.tags()
        self.assertNotIn("bug-algorithms", t)
        t = t["bug-algorithm"]
        self.assertEqual((sorted(t["papers"]), t["questions"], t["notes"], t["text"]), (sorted([a, b]), [q], [n["id"]], "two\n\none"))
        self.assertEqual(self.d.paper(a)["meta"]["tags"], ["bug algorithm", "x"])
        self.call("tag/rename", {"from": "bug algorithm", "to": ""})
        self.assertEqual(list(k for k, t in self.tags().items() if t["papers"] or t["questions"]), ["x"])

    def test_concepts_from_the_first_version(self):
        c = self.d.root / "concepts"
        c.mkdir()
        raw = '---\ntitle: "Pose graph"\nlevel: "weak"\nprereqs: ["least squares"]\nsources: ["doe2020x"]\n---\n\nNodes and edges.\n'
        (c / "pose-graph.md").write_text(raw)
        (c / "odometry.md").write_text('---\ntitle: "odometry"\nlevel: "solid"\n---\n')
        (self.d.root / "claude-notes/n1.md").write_text('---\nnote: "concept"\ntitle: "Pose graph"\non: "concept:pose-graph"\n---\n\nhello\n')
        k = self.paper(prereqs=["Pose graph", "odometry"])
        self.d.__init__(self.d.root)
        t = self.tags()
        self.assertEqual(t["pose-graph"]["text"], "Nodes and edges.\n\nBuilds on: least squares\n\nRead: [@doe2020x]")
        self.assertEqual(t["pose-graph"]["notes"], ["n1"])
        self.assertEqual(self.call("state")["papers"][0]["first"], ["Pose graph", "odometry"])
        self.assertFalse(c.exists())
        self.assertEqual(next((self.d.root / ".trash").glob("*first-version/pose-graph.md")).read_text(), raw)
        self.assertTrue(k)


class ClaudeNotes(AppCase):
    def test_tags_are_written_as_they_are_already(self):
        self.paper(tags=["nano drone"], title="Another one", arxiv="", doi="")
        k = self.paper()
        self.call("tag/papers", {"name": "Nano-Drone", "keys": [k]})
        self.call("tag/papers", {"name": "Scan-Matching", "keys": [k], "first": True})
        m = self.d.paper(k)["meta"]
        self.assertEqual((m["tags"], m["prereqs"]), (["nano drone", "scan-matching"], ["scan-matching"]))

    def test_file_on_paper(self):
        k = self.paper()
        c = self.call("note-check", {"text": GOOD})
        self.assertEqual(c["match"]["paper"], k)
        r = self.call("note", {"text": GOOD, "target": "paper", "id": k})
        self.assertTrue(self.call("note", {"text": GOOD, "target": "paper", "id": k})["duplicate"])
        p = self.d.paper(k)["meta"]
        self.assertEqual((p["tags"], p["prereqs"]), (["slam", "nano drone", "pose graph", "scan matching"], ["pose graph", "scan matching"]))
        self.call("note", {"id": r["id"], "own": "I think **so**.", "base": ""}, "PUT")
        n = self.call("note?id=" + r["id"])
        self.assertEqual(n["own"], "I think **so**.")
        self.assertNotIn("I think", n["claude"])
        self.assertIn("# In my own words", n["claude"])  # the line inside Claude's code block stays Claude's

    def test_detour_note_goes_to_its_question(self):
        k = self.paper()
        q = self.call("question", {"title": "Why resample?", "paper": k, "page": 3})["id"]
        t = "---\nnote: detour\ntitle: Why resample?\nplace: p. 7\n---\nBecause."
        self.assertEqual(self.call("note-check", {"text": t})["match"], {"paper": k, "question": q})
        r = self.call("note", {"text": t.replace("Why resample?", "What is a weight?"), "target": "question", "id": "", "paper": k, "parent": q})
        new = self.d.question(r["on"].split(":")[1])
        self.assertEqual((new["title"], new["page"], new["parent"], new["paper"]), ("What is a weight?", 7, q, k))

    def test_concept_note_goes_under_its_tag(self):
        r = self.call("note", {"text": "---\nnote: concept\ntitle: Particle Filter\nprereqs: [bayes rule]\non: paper:evil\n---\nMany guesses.\n\n## Check yourself\n- Why?", "target": "tag", "id": ""})
        self.assertEqual(r["on"], "tag:particle-filter")
        self.assertEqual(self.d.note(r["id"])["on"], "tag:particle-filter")
        t = {t["id"]: t for t in self.call("state")["tags"]}["particle-filter"]
        self.assertEqual((t["title"], t["notes"]), ("particle filter", [r["id"]]))


class Clock(AppCase):
    def beat(self, secs, sid="abcdef12", ago=1000, **k):
        return self.call("beat", {"sid": sid, "day": "2026-12-24", "t0": (time.time() - ago) * 1000, "secs": secs, "page": 2, "of": 9, **k})

    def test_totals_not_double_counted(self):
        k = self.paper()
        for s in (20, 40, 40, 30):
            self.beat(s, paper=k, pages={"2": s})
        self.beat(15, sid="other123", paper=k, question="q1", pages={"3": 15})
        p = self.call("state")["papers"][0]
        self.assertEqual((p["secs"], p["pages"], p["place"]["page"]), (55, {"2": 40, "3": 15}, 2))

    def test_a_paper_is_taken_off_a_question(self):
        k, other = self.paper(), self.paper(title="Another one entirely")
        i = self.call("question", {"title": "Why?", "paper": other})["id"]
        q = lambda: next(x for x in self.call("state")["questions"] if x["id"] == i)
        secs = lambda: next(p["secs"] for p in self.call("state")["papers"] if p["id"] == k)
        self.call("question", {"id": i, "visit": k}, "PUT")
        self.beat(30, paper=k, question=i)
        self.assertEqual((q()["visited"], q()["spent"], secs()), ([k], {k: 30}, 30))
        self.call("question", {"id": i, "unvisit": k}, "PUT")
        self.assertEqual((q()["visited"], q()["spent"], secs()), ([], {}, 30))  # the paper keeps its own time
        self.beat(40, paper=k, question=i)  # a page that was still open sends its total
        self.assertEqual((q()["spent"], secs()), ({}, 40))
        self.call("question", {"id": i, "visit": k, "undo": True}, "PUT")
        self.assertEqual((q()["visited"], q()["spent"]), ([k], {k: 40}))
        self.call("question", {"id": i, "unvisit": k}, "PUT")
        self.call("question", {"id": i, "visit": k}, "PUT")  # read again later: only the new time counts
        self.beat(5, sid="later1234", paper=k, question=i)
        self.assertEqual((q()["visited"], q()["spent"], secs()), ([k], {k: 5}, 45))

    def test_asking_in_a_paper_puts_it_on_the_list(self):
        a, b = self.paper(), self.paper(title="Another one entirely")
        i = self.call("question", {"title": "Why?", "paper": a})["id"]
        self.call("question", {"title": "And why this?", "paper": b, "parent": i})
        self.call("question", {"title": "Here too?", "paper": a, "parent": i})
        self.assertEqual(self.d.question(i)["visited"], [b])

    def test_cannot_exceed_wall_clock(self):
        k = self.paper()
        self.beat(99999, ago=60, paper=k)
        self.assertLessEqual(self.call("state")["papers"][0]["secs"], 66)

    def test_reset_time_only_touches_that_paper(self):
        a, b = self.paper(), self.call("paper", {"meta": {"title": "Another one", "year": 2021}})["key"]
        self.beat(30, paper=a, pages={"2": 30})
        self.beat(20, sid="other123", paper=b, pages={"1": 20})
        me = lambda k: next(p for p in self.call("state")["papers"] if p["id"] == k)
        self.call("paper", {"key": a, "meta": {"status": "reading"}}, "PUT")
        self.call("paper", {"key": b, "meta": {"status": "read"}}, "PUT")
        self.call("reset", {"keys": [a], "what": ["time"]})
        self.assertEqual((me(a)["secs"], me(a)["pages"], me(a)["place"], me(a)["meta"]["status"], me(b)["secs"], me(b)["place"]["page"]), (0, {}, None, "to-read", 20, 2))
        self.beat(40, paper=a)  # another window still sending its old total
        self.assertEqual(me(a)["secs"], 0)
        self.beat(3, sid="later1234", ago=0, paper=a)
        self.assertEqual(me(a)["secs"], 3)
        self.call("reset", {"all": True, "what": ["time"]})
        self.assertEqual((self.call("stats")["sessions"], me(b)["place"], me(b)["meta"]["status"]), ([], None, "read"))
        self.assertEqual(len(list((self.d.root / ".trash").glob("*-reset*/reading/log-*.json"))), 2)
        for bad in ({"keys": [], "what": ["time"]}, {"keys": [a], "what": []}, {"keys": [a], "what": ["pdf"]}, {"all": True, "what": ["notes"]}, {"keys": ["../x"], "what": ["time"]}):
            with self.assertRaises(urllib.error.HTTPError):
                self.call("reset", bad)

    def test_reset_the_status_alone(self):
        k = self.paper(status="read")
        self.call("reset", {"keys": [k], "what": ["status"]})
        m = self.d.paper(k)["meta"]
        self.assertEqual((m["status"], m.get("finished", "")), ("to-read", ""))

    def test_reset_paper_keeps_the_paper_and_a_copy(self):
        k = self.call("paper", {"meta": {"title": "Start over", "year": 2020, "abstract": "What it says.", "tags": ["slam"]}})["key"]
        other = self.paper()
        base = self.call("paper?key=" + k)["body"]
        self.call("paper", {"key": k, "body": base + "my own words", "meta": {"status": "read"}}, "PUT")
        self.call("annotations?key=" + k, {"items": [{"id": "a"}]}, "PUT")
        q = self.call("question", {"title": "Why?", "paper": k, "page": 1})["id"]
        kept = self.call("question", {"title": "And there?", "paper": other, "page": 1, "parent": q})["id"]
        n = self.call("note", {"text": GOOD, "target": "paper", "id": k, "addTags": False})["id"]
        self.beat(30, paper=k)
        r = self.call("reset", {"keys": [k], "what": ["progress", "highlights", "questions", "notes", "claude"]})
        s, d = self.call("state"), self.call("paper?key=" + k)
        p = next(p for p in s["papers"] if p["id"] == k)
        self.assertEqual((p["secs"], p["place"], p["opened"], p["annotated"], p["meta"]["status"], p["meta"]["tags"]), (0, None, "", "", "to-read", ["slam"]))
        self.assertFalse(p["meta"].get("finished"))
        self.assertIn("What it says.", d["body"])
        self.assertNotIn("my own words", d["body"])
        self.assertEqual(([x["id"] for x in s["questions"]], s["notes"], d["annotations"]["items"]), ([kept], [], []))
        t = Path(r["trash"])
        self.assertIn("my own words", (t / "papers" / k / "paper.md").read_text())
        for f in (f"papers/{k}/annotations.json", f"questions/{q}.md", f"claude-notes/{n}.md"):
            self.assertTrue((t / f).is_file(), f)

    def test_backup_has_everything_but_the_trash(self):
        import io
        import zipfile
        k = self.paper()
        gone = self.call("question", {"title": "Gone", "paper": k})["id"]
        self.call(f"item?kind=question&id={gone}", method="DELETE")
        names = zipfile.ZipFile(io.BytesIO(self.call("backup"))).namelist()
        self.assertIn(f"papers/{k}/paper.md", names)
        self.assertFalse([n for n in names if n.startswith(".")])
        time.sleep(.2)
        self.assertEqual(list((self.d.root / ".cache").glob("backup-*")), [])

    def test_a_dropped_connection_prints_nothing(self):
        import contextlib
        import io
        import socket
        import struct
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            s = socket.create_connection(("127.0.0.1", self.port))
            s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))  # close with a reset
            time.sleep(.2)
            s.close()
            time.sleep(.3)
            quiet = err.getvalue()
            try:
                raise RuntimeError("real")
            except RuntimeError:
                self.httpd.handle_error(None, ("127.0.0.1", 1))
        self.assertEqual(quiet, "")
        self.assertIn("real", err.getvalue())

    def test_daily_backup_and_restore(self):
        import os
        import zipfile
        b, k = self.d.backups, self.paper()
        self.call("paper", {"key": k, "body": "## My notes\n\nbefore"}, "PUT")
        self.assertTrue(b.due())
        name = self.call("backups", {})["name"]
        self.assertFalse(b.due())  # one a day
        b.save(at="2020-01-01T00:00:00")
        self.assertFalse(b.due())  # nothing changed
        self.call("paper", {"key": k, "body": "## My notes\n\nafter"}, "PUT")
        self.call("question", {"title": "Later?", "paper": k})
        self.assertTrue(b.due())
        self.call("backups", {"auto": False}, "PUT")
        self.assertFalse(b.due())
        d = self.tmp / "CasebookBackups"
        (d / "mine.zip").write_bytes(b"hello")
        with zipfile.ZipFile(d / "evil.zip", "w") as z:
            z.writestr("papers/../../oops.txt", "x")
        for bad in ("mine.zip", "evil.zip", "../x.zip", "gone.zip", ""):
            self.fails(400, "restore", {"name": bad})
        self.assertIn("after", self.call("paper?key=" + k)["body"])
        kept = Path(self.call("restore", {"name": name})["trash"])
        self.assertIn("before", self.call("paper?key=" + k)["body"])
        self.assertEqual(self.call("state")["questions"], [])
        self.assertIn("after", (kept / "papers" / k / "paper.md").read_text())
        self.assertEqual(len(list((kept / "questions").glob("*.md"))), 1)
        self.assertFalse((self.tmp / "oops.txt").exists())
        for _ in range(9):
            b.run()
        left = {f["name"] for f in self.call("backups")["files"]}
        self.assertEqual((len(left), "mine.zip" in left, "evil.zip" in left), (9, True, True))  # ours: 7, theirs: untouched
        self.assertEqual([p for p in os.listdir(d) if p.startswith(".")], [])

    def test_youtube_links(self):
        v = "https://www.youtube.com/watch?v=abc-DEF_123"
        for text, want in (("https://youtu.be/abc-DEF_123?si=xyz&t=95", (v, 95)), ("youtube.com/watch?app=desktop&v=abc-DEF_123&list=PLabcdefghijk", (v, 0)), ("https://m.youtube.com/shorts/abc-DEF_123", (v, 0)),
                           ("https://www.youtube.com/live/abc-DEF_123?t=1h2m3s", (v, 3723)), (v + "#t=1m", (v, 60)), (v + "&t=soon", (v, 0)),
                           ("https://www.youtube.com/playlist?list=PLabcdefghijk", ("https://www.youtube.com/playlist?list=PLabcdefghijk", 0))):
            self.assertEqual(biblio.youtube_link(text), want, text)
        for bad in ("", "hello", "https://vimeo.com/123", "https://youtube.com.evil.example/watch?v=abc-DEF_123", "https://notyoutube.com/watch?v=abc-DEF_123", "javascript:alert(1)//youtu.be/abc-DEF_123",
                    "https://youtu.be/short", "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=\"><b>x</b>", "http://[bad"):
            with self.assertRaises(ValueError, msg=bad):
                biblio.youtube_link(bad)

    def test_videos(self):
        a = {"link": "https://youtu.be/aaaaaaaaaaa?t=65", "title": " PID  tuning ", "channel": "Some lab", "category": "Control", "text": "Good at 2:00"}
        i = self.call("video", a)["id"]
        get = lambda: {v["id"]: v for v in self.call("state")["videos"]}
        self.assertEqual({k: get()[i][k] for k in ("title", "link", "start", "category", "text")}, {"title": "PID tuning", "link": "https://www.youtube.com/watch?v=aaaaaaaaaaa", "start": 65, "category": "Control", "text": "Good at 2:00"})
        self.assertIn("already", self.fails(400, "video", {**a, "title": "again"}))
        self.assertEqual(self.call("video-check?link=https://youtu.be/aaaaaaaaaaa?t=65")["have"], i)
        j = self.call("video", {"link": "youtu.be/bbbbbbbbbbb", "title": "Kalman filter", "category": "control "})["id"]
        self.assertEqual(get()[j]["category"], "Control")  # one category, however it is typed
        self.call("video", {"id": i, **a, "category": "Tuning"}, "PUT")
        self.call("video/category", {"from": "Control", "to": "tuning"})
        self.assertEqual({v["category"] for v in get().values()}, {"Tuning"})
        self.call("video/category", {"from": "Tuning", "to": "TUNING"})
        self.assertEqual({v["category"] for v in get().values()}, {"TUNING"})
        self.assertEqual([h["id"] for h in self.call("search?q=kalman") if h["kind"] == "video"], [j])
        for bad in ({**a, "link": "https://example.com"}, {"link": "youtu.be/ccccccccccc", "title": " "}):
            self.fails(400, "video", bad)
        name = self.call("backups", {})["name"]
        self.call("video/category", {"from": "TUNING", "to": ""})
        self.call(f"item?kind=video&id={i}", method="DELETE")
        self.assertEqual([(v["id"], v["category"]) for v in get().values()], [(j, "")])
        self.call("restore", {"name": name})
        self.assertEqual(len(get()), 2)

    def test_skills_are_saved_hidden_and_backed_up(self):
        mine = {"title": " Explain  it ", "when": "", "papers": "one", "note": False, "text": "---\nExplain {papers}: $x$\n"}
        i = self.call("skill", mine, "PUT")["id"]
        self.assertEqual((i, self.call("skill", mine, "PUT")["id"]), ("my-explain-it", "my-explain-it-2"))
        get = lambda: {s["id"]: s for s in self.call("state")["skills"]}
        self.assertEqual({k: get()[i][k] for k in ("title", "papers", "note", "hidden", "text")}, {"title": "Explain it", "papers": "one", "note": False, "hidden": False, "text": mine["text"].strip()})
        self.call("skill/hide", {"id": "compare", "hidden": True}, "PUT")
        self.assertEqual((get()["compare"]["hidden"], get()["compare"]["text"]), (True, ""))
        self.call("skill", {**mine, "id": "compare", "note": True}, "PUT")
        self.assertEqual((get()["compare"]["hidden"], get()["compare"]["note"]), (True, True))  # editing doesn't show it again
        for bad in ({**mine, "title": " "}, {**mine, "text": ""}, {**mine, "papers": "9"}, {**mine, "id": "../x"}):
            self.fails(400, "skill", bad, "PUT")
        name = self.call("backups", {})["name"]
        self.call(f"item?kind=skill&id={i}", method="DELETE")
        self.assertNotIn(i, get())
        self.call("restore", {"name": name})
        self.assertEqual((get()[i]["text"], get()["compare"]["hidden"]), (mine["text"].strip(), True))

    def test_backup_folder_must_be_safe(self):
        self.paper()
        for bad in ("", "here", str(self.d.root / "code"), str(ROOT / "backups")):
            self.fails(400, "backups", {"folder": bad}, "PUT")
        there = self.tmp / "else where"
        self.assertEqual(self.call("backups", {"folder": str(there)}, "PUT")["folder"], str(there.resolve()))
        self.assertTrue((there / self.call("backups", {})["name"]).is_file())
        shutil.rmtree(there)
        there.write_text("in the way")
        self.assertIn("didn't work", self.fails(400, "backups", {}))
        self.assertIn("didn't work", self.call("backups")["error"])

    def test_books_and_folders(self):
        a, b = self.paper(), self.call("paper", {"meta": {"title": "Probabilistic Robotics", "year": 2005, "kind": "book"}})["key"]
        me = lambda k: next(p for p in self.call("state")["papers"] if p["id"] == k)
        self.assertEqual((me(a)["book"], me(b)["book"], me(b)["folder"]), (False, True, ""))  # the citation already says it's a book
        q = self.call("question", {"title": "Why?", "paper": a})["id"]
        self.assertEqual(self.call("folder", {"name": " Control  theory "})["name"], "Control theory")
        self.call("shelf", {"keys": [a, b], "shelf": "book", "folder": "control THEORY"}, "PUT")
        self.assertEqual((me(a)["folder"], me(b)["folder"], self.call("state")["folders"]), ("Control theory", "Control theory", ["Control theory"]))
        self.assertEqual(self.call("state")["questions"][0]["id"], q)
        self.call("shelf", {"keys": [b], "shelf": "book", "folder": "Probability"}, "PUT")
        self.call("folder/rename", {"from": "Control theory", "to": "Control"})
        self.assertEqual((me(a)["folder"], self.call("state")["folders"]), ("Control", ["Control", "Probability"]))
        self.call("folder/rename", {"from": "Control", "to": "control"})  # only the capitals
        self.assertEqual((me(a)["folder"], self.call("state")["folders"]), ("control", ["control", "Probability"]))
        self.call("folder/rename", {"from": "control", "to": "probability"})  # into the other one
        self.assertEqual((me(a)["folder"], self.call("state")["folders"]), ("Probability", ["Probability"]))
        self.call("folder/rename", {"from": "Probability", "to": ""})
        self.assertEqual((me(a)["folder"], me(a)["book"], self.call("state")["folders"]), ("", True, []))
        self.call("shelf", {"keys": [a, b], "shelf": "paper"}, "PUT")
        self.assertEqual((me(a)["book"], me(b)["book"]), (False, False))  # their choice wins over the citation
        c = self.call("paper", {"meta": {"title": "Handbook of something", "shelf": "book", "folder": "New one"}})["key"]
        self.assertEqual((me(c)["folder"], self.call("state")["folders"]), ("New one", ["New one"]))
        self.fails(400, "folder", {"name": "  "})
        self.fails(400, "folder/rename", {"from": "Gone", "to": "x"})
        self.fails(400, "shelf", {"keys": [a], "shelf": "bin"}, "PUT")
        self.fails(404, "shelf", {"keys": ["nope"], "shelf": "book"}, "PUT")

    def test_glossary(self):
        k = self.paper()
        i = self.call("term", {"title": " RSSI ", "aka": "Received signal strength", "text": "How strong it is, $P$.", "paper": k, "page": 3, "y": .25})["id"]
        t = self.call("state")["terms"][0]
        self.assertEqual((t["id"], t["title"], t["text"], t["paper"], t["page"], t["y"]), (i, "RSSI", "How strong it is, $P$.", k, 3, .25))
        self.assertIn("already", self.fails(400, "term", {"title": "rssi"}))
        self.assertIn("already", self.fails(400, "term", {"title": "rssi", "aka": "received  Signal strength"}))
        two = self.call("term", {"title": "RSSI", "aka": "Really small sensor interface"})["id"]  # another meaning
        self.assertEqual([x["aka"] for x in self.call("state")["terms"]], ["Really small sensor interface", "Received signal strength"])
        self.fails(400, "term", {"id": two, "title": "RSSI", "aka": "Received signal strength", "base": ""}, "PUT")
        self.call("term", {"id": two, "title": "RSSI", "aka": "", "text": "A plug.", "base": ""}, "PUT")
        self.call(f"item?kind=term&id={two}", method="DELETE")
        self.fails(400, "term", {"title": "  "})
        b = self.call("term", {"title": "β"})["id"]  # no letters a file name can use
        g = self.call("term", {"title": "γ"})["id"]
        self.assertEqual(len({i, b, g}), 3)
        self.call("term", {"id": i, "title": "RSSI", "aka": "", "text": "Power.", "base": t["text"]}, "PUT")
        self.fails(400, "term", {"id": i, "title": "RSSI", "text": "Mine", "base": "old"}, "PUT")
        self.fails(400, "term", {"id": i, "title": "β", "base": "Power."}, "PUT")
        t = next(x for x in self.call("state")["terms"] if x["id"] == i)
        self.assertEqual((t["text"], t["aka"], t["page"]), ("Power.", "", 3))
        self.assertEqual([(h["kind"], h["id"]) for h in self.call("search?q=power")], [("term", i)])
        self.call(f"item?kind=paper&id={k}", method="DELETE")  # the term outlives its paper
        self.call(f"item?kind=term&id={b}", method="DELETE")
        self.assertEqual({x["id"] for x in self.call("state")["terms"]}, {i, g})

    def test_what_an_abbreviation_stands_for(self):
        k = self.paper()
        text = ("We use the received signal strength indicator (RSSI) and ultra-\nwideband (UWB) radios.\nA Kalman filter (KF) is used; see particle swarm\n"
                "optimization (PSO). It was tested in 2020 (ROS). Robots use time of flight (ToF).")
        self.d.text_of = lambda key: text
        for s, full in {"RSSI": "received signal strength indicator", "KF": "Kalman filter", "PSO": "particle swarm optimization", "ToF": "time of flight",
                        "UWB": "ultrawideband", "ROS": "", "XYZ": "", "robots": "", "a(b": ""}.items():
            self.assertEqual(self.d.stands_for(s, k), full, s)

    def test_last_opened_and_annotated(self):
        k = self.call("paper", {"meta": {"title": "Dates", "year": 2020}})["key"]
        me = lambda: next(p for p in self.call("state")["papers"] if p["id"] == k)
        self.assertEqual((me()["opened"], me()["annotated"]), ("", ""))
        f = self.d.root / "papers" / k / "annotations.json"
        f.write_text('{"items": [{"id": "a", "created": "2026-01-02"}, {"id": "b", "created": "2026-03-04"}]}')
        self.assertEqual(me()["annotated"], "2026-03-04")  # made before the date was kept
        self.call("opened?key=" + k, {}, "PUT")
        self.call("annotations?key=" + k, {"items": []}, "PUT")
        self.assertRegex(me()["opened"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$")
        self.assertRegex(me()["annotated"], r"^\d{4}-\d\d-\d\dT")  # taking a highlight away is a change too

    def test_question_keeps_its_passage(self):
        k = self.paper()
        i = self.call("question", {"title": "Why?", "paper": k, "page": 2, "y": .3, "rects": [[.1, .2, .3, .04], ["x"], [9, 9, 9, 9]]})["id"]
        q = lambda: next(q for q in self.call("state")["questions"] if q["id"] == i)
        self.assertEqual(q()["rects"], [[.1, .2, .3, .04]])
        self.call("question", {"id": i, "status": "answered"}, "PUT")
        self.assertEqual(q()["rects"], [[.1, .2, .3, .04]])

    def test_papers_that_need_a_look(self):
        k = self.call("paper", {"meta": {"title": "Only a title here"}})["key"]
        me = lambda: next(p for p in self.call("state")["papers"] if p["id"] == k)
        self.assertEqual(me()["trouble"], ["details"])
        pdf = self.d.path("paper", k).parent / "x.pdf"
        pdf.write_bytes(b"<html>login page</html>")
        self.assertEqual(me()["trouble"], ["damaged", "details"])
        up = self.call("upload", raw=b"%PDF-1.4 fine", method="POST")["upload"]
        self.assertIn("already has", self.fails(400, "attach", {"key": k, "upload": up}))
        self.call("attach", {"key": k, "upload": up, "replace": True})
        self.assertEqual(me()["trouble"], ["details"])
        self.assertTrue(any(f.name.endswith("x.pdf") for f in (self.d.root / ".trash").iterdir()))
        self.call("pdf-trouble?key=" + k, {"why": "locked"}, "PUT")
        self.assertEqual(me()["trouble"], ["locked", "details"])

    def test_unreadable_log_is_kept(self):
        k = self.paper()
        p = self.d.root / "reading/log-2026-12.json"
        p.write_text("<<<<<<< broken")
        self.beat(20, paper=k)
        self.assertEqual(len(list(p.parent.glob("*.unreadable-*"))), 1)


class Code(AppCase):
    def codes(self):
        return {c["id"]: c for c in self.call("state")["codes"]}

    def add(self, name, title=None, raw=b"print(1)", **k):
        f = self.call(f"code/file?name={name}", raw=raw)["file"]
        return self.call("code", {"file": f, "title": title or name, **k})["id"]

    def test_files_and_links(self):
        a, b = self.add("plot.py", "Plot", category="Planning"), self.add("plot.py", "Plot again", b"print(2)", category="planning ")
        self.assertEqual([(self.codes()[i]["file"], self.codes()[i]["kind"], self.codes()[i]["category"]) for i in (a, b)], [("files/plot.py", "script", "Planning"), ("files/plot-2.py", "script", "Planning")])
        g = self.call("code", {"link": "github.com/some/robot.git/", "title": "Robot", "text": "A good planner"})["id"]
        self.assertEqual((self.codes()[g]["link"], self.codes()[g]["kind"]), ("https://github.com/some/robot", "link"))
        self.assertIn("already", self.fails(400, "code", {"link": "https://github.com/Some/robot", "title": "again"}))
        for bad in ({"link": "javascript:alert(1)", "title": "x"}, {"link": "", "title": "x"}, {"link": "https://github.com/a/b", "title": " "}, {"file": "../papers", "title": "x"}, {"file": "files/none.py", "title": "x"}):
            self.fails(400, "code", bad)
        self.call("code", {"id": a, "title": "Plot it", "category": "Drawing", "text": "Fast", "file": "files/plot-2.py"}, "PUT")
        c = self.codes()[a]
        self.assertEqual((c["title"], c["file"], c["category"], c["text"]), ("Plot it", "files/plot.py", "Drawing", "Fast"))  # an edit can't swap the file
        self.call("code/category", {"from": "Planning", "to": "drawing"})
        self.assertEqual({self.codes()[i]["category"] for i in (a, b)}, {"Drawing"})
        self.assertEqual([h["id"] for h in self.call("search?q=planner") if h["kind"] == "code"], [g])
        name = self.call("backups", {})["name"]
        self.call(f"item?kind=code&id={a}", method="DELETE")
        self.assertFalse((self.d.root / "code/files/plot.py").exists())
        self.assertEqual(next((self.d.root / ".trash").glob("*plot.py")).read_bytes(), b"print(1)")
        self.call("restore", {"name": name})
        self.assertEqual((len(self.codes()), self.call("/code/files/plot.py")), (3, b"print(1)"))
        (self.d.root / "code/files/plot.py").unlink()
        self.assertTrue(self.codes()[a]["missing"])

    def test_pages_are_walled_off(self):
        self.add("..%2F..%2Fdemo.html", raw=b"<script>1</script>")
        resp, _ = self.call("/code/files/demo.html", full=True)
        self.assertRegex(resp.url, r"/code/~[\w\-]{20,}/files/demo.html$")  # so that it can load what's beside it
        self.assertTrue(resp.headers["Content-Security-Policy"].startswith("sandbox"))
        self.assertNotIn("allow-same-origin", resp.headers["Content-Security-Policy"])

    def test_nothing_outside_the_folder(self):
        k = self.paper()
        self.fails(400, f"/code/..%2Fpapers%2F{k}%2Fpaper.md")
        (self.tmp / "outside").mkdir()
        (self.tmp / "outside" / "secret").write_text("x")
        (self.d.root / "code/files/link").symlink_to((self.tmp / "outside").resolve(), target_is_directory=True)
        self.fails(400, "/code/files/link/secret")
        self.fails(400, "code", {"file": "files/link", "title": "x"})

    def test_code_kept_with_papers_moves_over(self):
        """Earlier versions had code/<paper>/mine and authors, with links.json."""
        k, long = self.paper(title="Mapping: a study"), self.paper(title="Swarms in the dark: " + "how they find their way " * 4)
        old = self.d.root / "code" / k
        for f in (f"{k}/mine/plot.py", f"{k}/authors/repo/src/main.py", f"{k}/authors/.DS_Store", f"{long}/mine/a.py", "gone2020paper/mine/b.py"):
            p = self.d.root / "code" / f
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("print(3)")
        (old / "links.json").write_text(json.dumps({"mine/plot.py": {"result": "Fig. 5", "page": 6, "state": "matches", "run": "python3 plot.py --fast", "source": "Table 1", "note": "Mine"}, "authors/repo/src/main.py": {"result": "Fig. 6"}, "mine/lost.py": {"result": "Fig. 7"}}))
        for _ in range(2):  # opening it again changes nothing
            self.d.gather_code()
        c = {x["title"]: x for x in self.codes().values()}
        self.assertEqual(set(c), {"Fig. 5", "Fig. 6", "repo", "a.py", "b.py"})
        self.assertEqual({t: x["category"] for t, x in c.items()}, {"Fig. 5": "Mapping: a study", "Fig. 6": "Mapping: a study", "repo": "Mapping: a study", "a.py": "Swarms in the dark", "b.py": "gone2020paper"})
        self.assertEqual((c["Fig. 5"]["run"], c["Fig. 5"]["text"]), ("python3 plot.py --fast", "Mine\nFrom p. 6 of the paper.\nMatches the paper.\nData from: Table 1"))
        self.assertEqual((c["repo"]["kind"], c["repo"]["text"]), ("folder", "The authors' file."))
        self.assertEqual(self.call(f"/code/{k}/mine/plot.py"), b"print(3)")  # the files stay where they were
        self.call(f"item?kind=code&id={c['Fig. 5']['id']}", method="DELETE")
        self.d.gather_code()
        self.assertNotIn("Fig. 5", {x["title"] for x in self.codes().values()})  # deleted stays deleted


class Related(AppCase):
    """Semantic Scholar's answers here are made up, in the shape it gives them."""
    def setUp(self):
        super().setUp()
        self.was, self.asked, self.busy = (biblio._get, related.WAITS), [], 0
        related.WAITS = (0, 0)
        p = lambda i, title, n, **ids: {"paperId": i, "title": title, "year": 2020, "venue": "V", "authors": [{"name": "Ada B. Sample"}], "externalIds": ids, "citationCount": n}
        me = {"paperId": "me", "title": "Flying small robots", "citationCount": 5000, "referenceCount": 3}
        self.web = {"paper/ARXIV:2309.09000?": me, "search/match": {"data": [me]}, "me/references": {"data": [{"citedPaper": p("a", "Seldom cited paper", 2)}, {"citedPaper": None}, {"citedPaper": p("b", "Often cited paper", 90, DOI="10.1/B", ArXiv="2001.00001")}, {"citedPaper": p("c", "One that is here", 1)}]},
                    "me/citations": {"data": None}, "forpaper/me": {"recommendedPapers": [p("d", "A similar paper", 7, DOI="10.48550/arXiv.2002.00002", ArXiv="2002.00002")]}}

        def get(url, *a, **k):
            self.asked.append(url)
            self.sent = k.get("data")
            if self.busy:
                self.busy -= 1
                raise urllib.error.HTTPError(url, 429, "busy", {}, None)
            hit = next((v for k, v in self.web.items() if k in url), None)
            if hit is None:
                raise urllib.error.HTTPError(url, 404, "no", {}, None)
            return json.dumps(hit).encode()
        biblio._get = get

    def tearDown(self):
        biblio._get, related.WAITS = self.was
        super().tearDown()

    def test_lists(self):
        k, here = self.paper(title="Flying small robots", arxiv="2309.09000v2"), self.paper(title="One That Is Here")
        self.busy = 2
        r = self.call("related?key=" + k)
        self.assertEqual([(x["title"], x["have"]) for x in r["cites"]], [("One that is here", here), ("Often cited paper", ""), ("Seldom cited paper", "")])
        self.assertEqual((r["cites"][1]["authors"], r["cites"][1]["doi"], r["total"]), (["Sample, Ada B."], "10.1/B", {"cites": 3, "citedBy": 5000}))
        self.assertEqual((r["citedBy"], r["similar"][0]["doi"], r["similar"][0]["arxiv"], r["failed"]), ([], "", "2002.00002", []))
        n = len(self.asked)
        new = self.paper(title="A similar paper")
        self.assertEqual((self.call("related?key=" + k)["similar"][0]["have"], len(self.asked)), (new, n))  # kept, and marked afresh
        self.call(f"related?key={k}&again=1")
        self.assertGreater(len(self.asked), n)

    def test_people(self):
        k, here = self.paper(title="Flying small robots", arxiv="2309.09000", authors=["Peña Queralta, J.", "Li, Ming"]), self.paper(title="One That Is Here")
        work = lambda i, title, n: {"paperId": i, "title": title, "year": 2020, "authors": [{"name": "Jorge Peña Queralta"}], "externalIds": {}, "citationCount": n}
        self.web["paper/ARXIV:2309.09000?"]["authors"] = [{"authorId": "7", "name": "Jorge Pena Queralta"}, {"authorId": "8", "name": "Mei Li"}, {"authorId": "9", "name": "Ming Li"}, {"authorId": None, "name": "M. Li"}]
        self.web = {"author/7/papers": {"data": [work("a", "Seldom cited paper", 2), work("b", "Often cited paper", 90), work("b2", "Often Cited Paper", 1), work("c", "One that is here", 5), {"title": None}]}, "author/9/papers": {"data": []}, **self.web}
        ask = lambda last, first, keys=(k,): self.call("written", {"last": last, "first": first, "keys": list(keys)})
        r = ask("Peña Queralta", "J.")
        self.assertEqual((r["id"], [(x["title"], x["count"], x["have"]) for x in r["list"]]), ("7", [("Often cited paper", 90, ""), ("One that is here", 5, here), ("Seldom cited paper", 2, "")]))
        n = len(self.asked)
        self.assertEqual((ask("Peña Queralta", "J.")["list"], len(self.asked)), (r["list"], n))  # kept
        self.assertEqual((ask("Li", "Ming")["id"], ask("Li", "M.")["found"], ask("Li", "Bo")["found"]), ("9", False, False))  # two could be M. Li
        self.busy = 99
        self.assertIn("Try again", self.fails(400, "written", {"last": "Li", "first": "Bo", "keys": [k]}))

    def test_people_when_it_is_busy_or_has_none_of_their_papers(self):
        k = self.paper(title="Not on Semantic Scholar", authors=["Peña, Ada B."])
        work = lambda i, title: {"paperId": i, "title": title, "year": 2020, "authors": [], "externalIds": {}, "citationCount": 1}
        self.web = {"author/search": {"data": [{"authorId": "4", "name": "Ada Pena", "paperCount": 50}, {"authorId": "5", "name": "A. Pena", "paperCount": 900}, {"authorId": "6", "name": "Ada B. Pena", "paperCount": 2}]}, "author/4/papers": {"data": [work("a", "By her")]}}
        ask = lambda first="Ada B.", keys=(k,): self.call("written", {"last": "Peña", "first": first, "keys": list(keys)})
        self.assertEqual((ask()["id"], ask("Ada", ())["id"], ask("A.", ())["found"]), ("4", "4", False))
        entry = lambda i, title, *who: f"<entry><id>http://arxiv.org/abs/{i}</id><title>{title}</title><published>2024-01-01T00:00:00Z</published>" + "".join(f"<author><name>{w}</name></author>" for w in who) + "</entry>"
        plain = biblio._get
        def get(url, *a, **kw):
            if "export.arxiv.org" not in url:
                return plain(url, *a, **kw)
            self.url = url
            return ('<feed xmlns="http://www.w3.org/2005/Atom">' + entry("2401.00001v2", "Hers  too", "Ada Pe\u00f1a", "Bo Li") + entry("2401.00002v1", "By Anna", "Anna Pena") + "</feed>").encode()
        biblio._get = get
        self.busy = 99
        r = ask("Ada C.")
        self.assertEqual((r["from"], [(x["title"], x["arxiv"], x["authors"][0]) for x in r["list"]]), ("arxiv", [("Hers too", "2401.00001", "Pe\u00f1a, Ada")]))
        self.assertIn("au%3Apena_a&", self.url)
        self.assertIn("Try again", self.fails(400, "written", {"last": "Peña", "first": "A.", "keys": [k]}))  # an initial isn't enough there
        self.busy = 0
        self.assertEqual(ask("Ada C.")["id"], "4")  # what arXiv said wasn't kept

    def test_a_key_of_your_own(self):
        k, sent, plain, pace = self.paper(title="Flying small robots", arxiv="2309.09000"), [], biblio._get, related.PACE
        good = "s2k-made-up-for-tests"

        def get(url, *a, key="", **kw):
            sent.append(key)
            if key and key != good:
                raise urllib.error.HTTPError(url, 403, "no", {}, None)
            return b"{}" if "1706.03762" in url else plain(url, *a, **kw)
        biblio._get, related.PACE = get, 0
        try:
            f = self.d.root / "semantic-scholar-key.txt"
            self.assertIn("accept", self.fails(400, "scholar_key", {"key": "wrong-key"}, "PUT"))
            self.assertIn("only the key", self.fails(400, "scholar_key", {"key": "two words here"}, "PUT"))
            self.assertEqual((f.exists(), self.call("scholar_key")), (False, {"set": False}))
            self.assertEqual(self.call("scholar_key", {"key": f" {good} "}, "PUT"), {"set": True})
            if os.name != "nt":
                self.assertEqual(f.stat().st_mode & 0o777, 0o600)
            sent.clear()
            self.call("related?key=" + k)
            self.assertEqual(set(sent), {good})
            self.assertNotIn(good, json.dumps(self.call("state")) + json.dumps(self.call("scholar_key")))
            self.assertNotIn(f, list(self.d.backups.items()))
            f.write_text("expired-key\n")
            related.KEY = self.d.scholar_key()
            self.assertIn("Settings", self.fails(400, f"related?key={k}&again=1"))  # it says so, and doesn't call it busy
            self.assertIn("Settings", self.fails(400, "written", {"last": "Li", "first": "Bo", "keys": [k]}))
            self.assertEqual(self.call("scholar_key", {"key": ""}, "PUT"), {"set": False})
            self.assertFalse(f.exists())
        finally:
            related.KEY, related.PACE = "", pace

    def test_the_list_of_people(self):
        people = lambda: self.call("state")["people"]
        ids = self.call("people", {"people": [{"last": "Zhou", "first": "Bo"}, {"last": "Peña  Queralta", "first": "J."}]})["ids"]
        self.assertEqual([(x["last"], x["first"], x["star"]) for x in people()], [("Peña Queralta", "J.", False), ("Zhou", "Bo", False)])
        self.assertEqual(self.call("people", {"people": [{"last": "pena queralta", "first": "j."}]})["ids"], [ids[1]])  # not twice
        self.call("person", {"id": ids[0], "star": True}, "PUT")
        self.assertEqual([x["star"] for x in people()], [False, True])
        self.call("item?kind=person&id=" + ids[0], method="DELETE")
        self.assertEqual([x["id"] for x in people()], [ids[1]])
        self.assertIn("name", self.fails(400, "people", {"people": [{"last": " ", "first": "Bo"}]}))

    def test_when_it_does_not_answer(self):
        k = self.paper(title="Flying small robots")
        self.busy = 99
        self.assertIn("Try again", self.fails(400, "related?key=" + k))
        self.busy = 0
        del self.web["me/references"]
        self.web["me/citations"] = "nonsense"
        r = self.call("related?key=" + k)  # found by its title; one list is broken
        self.assertEqual((r["found"], r["cites"], r["failed"]), (True, [], ["citedBy"]))
        self.assertFalse(list((self.d.root / ".cache/related").glob("*")))  # so that opening it again retries
        other = self.paper(title="Something else entirely")
        self.assertEqual(self.call("related?key=" + other)["found"], False)  # a near match isn't it


    def test_how_a_paper_is_cited(self):
        k, x = self.paper(title="Flying small robots"), self.web["me/references"]["data"]
        x[0].update(isInfluential=True, intents=["methodology"], contexts=["We follow  [1].", "As in [1]."], contextsWithIntent=[{"context": "As in [1].", "intents": None}, {"context": "We follow [1].", "intents": ["methodology"]}])
        x[2].update(isInfluential=False, intents=None, contexts=None, contextsWithIntent=None)
        x[3].update(intents=["background", "result", "new kind"], contexts=["See [3]."])
        r = self.call("related?key=" + k)
        self.assertEqual([(c["title"], c["key"], c["why"]) for c in r["cites"]], [("Seldom cited paper", True, ["method"]), ("Often cited paper", False, []), ("One that is here", False, ["background", "results"])])
        self.assertEqual(r["cites"][0]["said"], [{"text": "We follow [1].", "why": ["method"]}, {"text": "As in [1].", "why": []}])  # once each, the clearest first
        self.assertEqual((r["cites"][1]["said"], r["cites"][2]["said"]), ([], [{"text": "See [3].", "why": []}]))
        self.assertEqual([("contexts" in u, "tldr" in u) for u in self.asked], [(False, False), (True, False), (True, False), (False, False)])  # nothing extra is asked for

    def test_lists_without_the_details(self):
        k, get = self.paper(title="Flying small robots"), biblio._get

        def refuse(url, *a, **q):
            if "contexts" in url:
                raise urllib.error.HTTPError(url, 400, "no such field", {}, None)
            return get(url, *a, **q)
        biblio._get = refuse
        r = self.call("related?key=" + k)
        self.assertEqual((len(r["cites"]), r["failed"], r["cites"][0]["said"]), (3, [], []))

    def test_summaries(self):
        k = self.paper(title="Flying small robots")
        self.assertEqual(self.call("related_summaries?key=" + k), {"short": {}})  # no lists yet: nothing is asked
        self.assertFalse(self.asked)
        self.assertNotIn("short", self.call("related?key=" + k))
        self.busy = 99
        self.assertIn("summaries", self.fails(400, "related_summaries?key=" + k))
        self.busy, self.web["paper/batch"] = 0, [{"paperId": "b", "tldr": {"model": "m", "text": " Says  it all. "}}, None, {"paperId": "a", "tldr": None}]
        self.assertEqual(self.call("related_summaries?key=" + k), {"short": {"b": "Says it all."}})
        self.assertEqual(json.loads(self.sent), {"ids": ["b", "d", "a", "c"]})  # the top of each list first
        n = len(self.asked)
        self.assertEqual((self.call("related_summaries?key=" + k)["short"], self.call("related?key=" + k)["short"], len(self.asked)), ({"b": "Says it all."}, {"b": "Says it all."}, n))  # kept
        self.assertEqual(len(related.summaries({"cites": [{"id": str(i)} for i in range(900)], "citedBy": [], "similar": []})) <= 3 and len(json.loads(self.sent)["ids"]), 500)

    def test_papers_for_a_question(self):
        here = self.paper(title="One that is here")
        i = self.call("question", {"title": "How is drift measured?"})["id"]
        self.assertEqual((self.call("suggested?id=" + i), self.asked), ({"list": None}, []))  # opening the page asks nothing
        self.web["paper/search?query=drift+wall+following+robots&"] = {"total": 0}
        self.web["paper/search?query=drift+wall+following&"] = {"total": 2, "data": [{"paperId": "z", "title": "Drift, measured", "tldr": {"text": " In short. "}}, {"paperId": "c", "title": "One that is here", "tldr": None}]}
        r = self.call("suggested", {"id": i, "words": "drift wall-following robots"})
        self.assertEqual((r["words"], r["used"]), ("drift wall following robots", "drift wall following"))  # it finds nothing for words joined by hyphens
        self.assertEqual([(x["title"], x["short"], x["have"]) for x in r["list"]], [("Drift, measured", "In short.", ""), ("One that is here", "", here)])
        self.assertTrue(all("limit=20" in u and "tldr" in u for u in self.asked) and len(self.asked) == 2)
        self.assertEqual((self.call("suggested?id=" + i)["list"], len(self.asked)), (r["list"], 2))  # kept
        self.busy = 99
        self.assertIn("Try again", self.fails(400, "suggested", {"id": i, "words": "other words"}))
        self.assertEqual(self.call("suggested?id=" + i)["used"], "drift wall following")  # what was found before stays
        self.assertIn("Type a word", self.fails(400, "suggested", {"id": i, "words": " - "}))
        self.call("item?kind=question&id=" + i, method="DELETE")
        self.assertEqual(self.call("question", {"title": "How is drift measured?"})["id"], i)
        self.assertEqual(self.call("suggested?id=" + i), {"list": None})  # a new question with the same words starts clean

    def test_papers_without_the_summaries(self):
        i, get = self.call("question", {"title": "Why?"})["id"], biblio._get
        self.web["paper/search?"] = {"data": [{"paperId": "z", "title": "Drift, measured"}]}

        def refuse(url, *a, **q):
            if "tldr" in url:
                raise urllib.error.HTTPError(url, 400, "no such field", {}, None)
            return get(url, *a, **q)
        biblio._get = refuse
        self.assertEqual([x["title"] for x in self.call("suggested", {"id": i, "words": "drift"})["list"]], ["Drift, measured"])

    def test_lists_saved_before_the_details(self):
        k = self.paper(title="Flying small robots")
        self.call("related?key=" + k)
        f = next((self.d.root / ".cache/related").glob("*.json"))
        old = json.loads(f.read_text())
        del old["v"]
        old["cites"] = [{a: b for a, b in x.items() if a not in ("key", "why", "said")} for x in old["cites"]]
        f.write_text(json.dumps(old))
        self.busy = 99
        r = self.call("related?key=" + k)
        self.assertEqual((r["old"], len(r["cites"])), (True, 3))  # busy: the saved ones are still shown
        self.assertIn("Try again", self.fails(400, f"related?key={k}&again=1"))
        self.busy = 0
        r = self.call("related?key=" + k)
        self.assertEqual(("old" in r, r["cites"][0]["said"], json.loads(f.read_text())["v"]), (False, [], related.VERSION))


class Papers(AppCase):
    def test_duplicates_and_pdf_attach(self):
        k = self.paper(arxiv="2309.09000")
        u = self.call("upload", raw=b"%PDF-1.4 x")["upload"]
        r = self.call("paper", {"meta": {"title": "other", "arxiv": "2309.09000v2"}, "upload": u})
        self.assertEqual((r["key"], r["duplicate"], r["attached"]), (k, True, True))
        self.assertEqual(self.call("/pdf/" + k), b"%PDF-1.4 x")
        self.fails(400, "upload", raw=b"<html>")
        f, b = self.call("/pdf/" + k, headers={"Range": "bytes=1-3"}, full=True)
        self.assertEqual((f.status, b), (206, b"PDF"))

    def test_delete_goes_to_trash(self):
        k = self.paper()
        self.call(f"item?kind=paper&id={k}", method="DELETE")
        self.assertEqual(self.call("state")["papers"], [])
        self.assertEqual(len(list((self.d.root / ".trash").glob("*/paper.md"))), 1)

    def test_other_sites_are_refused(self):
        self.fails(403, "question", {"title": "x"}, headers={"Origin": "http://evil.example"})
        self.fails(403, "state", headers={"Host": "evil.example"})
        self.fails(403, "state", headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "cors"})

    def test_search_finds_page(self):
        k = self.paper()
        self.d.set_text(k, "first page\fthe Lévy walk\flast")
        # no PDF: text is ignored; with one it is searched by page
        (self.d.path("paper", k).parent / "x.pdf").write_bytes(b"%PDF")
        self.d.set_text(k, "first page\fthe Lévy walk\flast")
        r = self.call("search?q=levy+walk")
        self.assertEqual((r[0]["id"], r[0]["page"]), (k, 2))
        self.assertEqual(self.call("search?q=first+last"), [])
        self.d.set_text(k, "a centralized planner\fprecise noise")
        for w in ("centralised", "centralized", "centrali", "precis", "noise"):
            self.assertEqual(len(self.call("search?q=" + w)), 1, w)  # either spelling, and half-typed words

    def test_each_pdf_is_read_once(self):
        k = self.paper()
        self.assertEqual(self.call("unread"), [])  # nothing to read without a PDF
        f = self.d.path("paper", k).parent / "x.pdf"
        f.write_bytes(b"%PDF one")
        [x] = self.call("unread")
        self.assertEqual(x["key"], k)
        self.call("text", {**x, "text": "zeppelin\fpage two"})
        self.assertEqual((self.call("unread"), self.call("search?q=zeppelin")[0]["page"]), ([], 1))
        f.write_bytes(b"%PDF another")  # changed on disk, a little later
        os.utime(f, (time.time() + 5, time.time() + 5))
        [y] = self.call("unread")
        self.assertNotEqual(x["pdf"], y["pdf"])
        self.call("text", {**x, "text": "the old one"})  # words of the file that was there before
        self.assertEqual(self.call("unread"), [y])
        os.utime(f, (time.time() - 5, time.time() - 5))
        [y] = self.call("unread") or [{**x, "pdf": ""}]
        self.call("text", {**y, "text": ""})  # locked, damaged or scanned: not tried again
        self.assertEqual((self.call("unread"), self.call("search?q=zeppelin")), ([], []))
        self.assertEqual((self.d.paper(k)["meta"]["status"], self.call("state")["papers"][0]["opened"], self.call("state")["papers"][0]["secs"]), ("to-read", "", 0))
        self.call("item?kind=paper&id=" + k, method="DELETE")
        self.assertFalse(self.d.words_file(k).exists())  # another paper can get this name

    def test_what_helps_with_a_question(self):
        def pdf(title, text, **k):
            key = self.paper(title=title, **k)
            (self.d.path("paper", key).parent / "x.pdf").write_bytes(b"%PDF")
            self.d.set_text(key, text)
            return key
        here = pdf("Small robots at home", "intro\fthey measured the power budget by hand\fThe power budget was measured with a shunt. More on that.")
        good = pdf("Lab methods for robots", "nothing\fA shunt resistor measures power. It fits a tight budget.\fart and start")
        book = pdf("A long handbook", "\f".join(["power"] * 40 + ["To measure a power budget, use a meter."] + ["measure"] * 40), shelf="book")
        pdf("Unrelated", "drift of odometry\fmeasurement of drift")
        self.call("video", {"link": "https://youtu.be/abcdefghijk", "title": "Measuring power on a drone"})
        self.call("video", {"link": "https://youtu.be/bbbbbbbbbbb", "title": "Cooking rice"})
        i = self.call("question", {"title": "How did they measure this?", "paper": here, "page": 2, "quote": "at a power budget of only 87.9 mW, which our xylophone allows"})["id"]
        r = self.call("helpful?id=" + i)
        self.assertEqual(r["found"], [])  # nothing is looked for until the person types
        self.assertEqual(r["hints"], [])  # "measure" is in every PDF here, and nothing else has "xylophone"
        r = self.call("helpful?id=" + i + "&words=measure+power+budget")
        got = {(x["kind"], x["title"]): x for x in r["found"]}
        self.assertEqual([got["paper", t]["page"] for t in ("Small robots at home", "Lab methods for robots", "A long handbook")], [3, 2, 41])  # not the page it was asked on
        self.assertIn(("video", "Measuring power on a drone"), got)
        self.assertFalse({"Unrelated", "Cooking rice"} & {t for _, t in got})
        self.assertEqual(got["paper", "Small robots at home"]["snippet"], "The power budget was measured with a shunt.")
        r = self.call("helpful?id=" + i + "&words=shunt")  # the person's own words
        self.assertEqual({x["id"] for x in r["found"]}, {here, good})
        self.assertEqual(self.call("helpful?id=" + i + "&words=art")["found"][0]["id"], good)
        self.assertEqual(self.call("helpful?id=" + i + "&words=zebra")["found"], [])
        alone = pdf("Shunt resistors", "A shunt resistor.")
        j = self.call("question", {"title": "What is a shunt?", "paper": alone, "page": 1})["id"]
        self.assertNotIn(alone, [x["id"] for x in self.call("helpful?id=" + j + "&words=shunt")["found"]])  # the page it came from is no news
        lone = self.call("question", {"title": "Why?"})["id"]
        self.assertEqual(self.call("helpful?id=" + lone), {"found": [], "hints": []})
        self.assertTrue(book)

    def test_words_suggested_for_a_question(self):
        def pdf(title, text):
            key = self.paper(title=title)
            (self.d.path("paper", key).parent / "x.pdf").write_bytes(b"%PDF")
            self.d.set_text(key, text)
            return key
        for n in range(5):
            pdf(f"Other {n}", "robots move in the performance of a system and robots")
        here = pdf("Pose estimation", "Ultra-wideband (UWB) is a rela-\ntively new and promising localization technology for robots.\fUWB again, UWB twice. "
                   "Localization by UWB. localization localization robots robots robots robots. A ONCE word.\fdrift drift drift drift drift")
        ask = lambda **k: self.call("helpful?id=" + self.call("question", {"title": "how new?", "paper": here, "page": 1, **k})["id"])["hints"]
        got = ask(quote="relatively new")  # found although the PDF breaks the word over two lines
        self.assertEqual(got[0], "UWB")
        self.assertIn("localization", got)
        self.assertFalse({"new", "relatively", "robots", "technology", "drift"} & set(got))  # generic, everywhere, rare here, or on another page
        self.assertEqual(ask(quote="words that are not in it", title="why?"), [])
        self.call("term", {"title": "Ultra-wideband", "text": "Short radio pulses."})
        self.assertEqual(ask(quote="relatively new")[0], "Ultra-wideband")
        up = self.call("question", {"title": "how new is it?", "paper": here, "page": 1, "quote": "relatively new"})["id"]
        self.assertIn("UWB", ask(title="and why?", paper="", page=0, parent=up))  # a follow-up looks where its question came from

    def test_hub_import_copies_and_leaves_the_hub_alone(self):
        lib = self.tmp / "hub/hubs/robotics/library/doe2020x"
        lib.mkdir(parents=True)
        raw = '---\nkey: doe2020x\ntitle: "X marks"\nauthors: ["Doe, J."]\nyear: 2020\ntopics: ["slam"]\nstatus: "read"\n---\n\n## In one line\nA cat sat.\n\n## Key ideas\n\n## My notes\nmine\n'
        (lib / "paper.md").write_text(raw)
        (lib / "annotations.json").write_text('{"items": [{"id": "a", "page": 1, "rects": [], "text": "hello"}]}')
        h = self.call("hub?folder=" + str(self.tmp / "hub"))
        self.assertEqual([p["key"] for p in h["papers"]], ["doe2020x"])
        self.assertEqual(self.call("hub", {"folder": h["folder"], "keys": ["doe2020x"]})["copied"], ["doe2020x"])
        self.assertEqual(self.call("hub", {"folder": h["folder"], "keys": ["doe2020x"]})["copied"], [])
        self.assertEqual(self.call("paper?key=doe2020x")["annotations"]["items"][0]["text"], "hello")
        self.assertEqual(self.d.paper("doe2020x")["meta"]["status"], "read")
        self.assertEqual((lib / "paper.md").read_text(), raw)
        self.assertEqual(self.d.paper("doe2020x")["body"].strip(), "## My notes\nmine")  # yours stay yours
        n = self.d.note("hub-doe2020x")  # and the hub's summary is marked as Claude's
        self.assertEqual((n["claude"], n["own"], n["on"]), ("## In one line\nA cat sat.", "", "paper:doe2020x"))


if __name__ == "__main__":
    unittest.main()
