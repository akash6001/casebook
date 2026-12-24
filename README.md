# Research Reading Assistant

A small app for reading research papers without losing your place. It runs on your own computer, keeps everything as plain files, and needs no account or subscription.

## Why I built this

I struggled with reading literature at the start of my undergraduate research on drone swarms. Four things kept getting in the way:

1. **Detours.** I ask a lot of questions about things I don't understand, and each one sends me somewhere else. It got messy to keep track of what I had read and what I hadn't.
2. **AI answers with no home.** I use AI to understand concepts better, but had no standard way to add what it told me to my notes.
3. **Missing background.** Some papers are much easier with the right knowledge first, so I needed to keep track of what that was.
4. **No single place for papers.** I wanted to drop them all in one place and find them again.

I'd rather build a tool for this than pay for another subscription, so I did.

## What it does, and why

| What I wanted | How the app does it |
|---|---|
| To follow a question without losing my place | Select a passage and ask about it. The question remembers its exact spot, questions can lead to more questions, and a bar at the bottom takes you back to the line you left. |
| A standard way to keep what AI explains | One research-note format. Paste a note and the app files it under the right paper, question or tag. Claude's words are purple and yours are green, so they never get mixed up. |
| Claude's help ready to use inside the app | **Claude skills** has ready messages to summarise a paper, compare several, find what to know first and check weak points, filled in with the papers you pick. |
| To know what to learn before a paper | Tags label papers by topic. Mark a tag **know first** on a paper, and **I know this** once you do. The Papers page can then show what you're ready to read. |
| All my papers in one place | Drop in PDFs, or paste arXiv links, DOIs, BibTeX or a whole reference list. Search covers papers, highlights, questions and notes together. |
| Scripts, animations and simulations of a paper's results, kept with the paper | Every paper gets a code folder, split into mine and the authors'. A file can be linked to the figure it reproduces, and all of them sit in one working directory. |
| To see how long I spend reading | Statistics show time per day, per paper and on detours. The clock ignores a quick look at a paper and starts once you're actually reading. |

**What I left out on purpose:** quizzes. The point is to make research easier, not to test myself.

## Start it

You need Python 3.9 or newer and nothing else.

```bash
git clone https://github.com/akash6001/research-reading-assistant.git
cd research-reading-assistant
python3 desk.py
```

It opens <http://127.0.0.1:8770> in your browser. Press Ctrl+C in the terminal to stop it.

Your papers and notes are plain files in `~/PaperDesk`, apart from this program and never in this repo. To keep them somewhere else: `python3 desk.py --data ~/somewhere/else`. To back them up, copy that folder.

Optional: with `pdftotext` installed (`brew install poppler` on a Mac), search covers every PDF from the start. Without it, a PDF becomes searchable once you've opened it.

## Update it

Stop the app, then:

```bash
git pull
python3 desk.py
```

The app used to be called Paper Desk, which is why your files are in `~/PaperDesk`.

## How to use it

- **Annotate.** Select text to highlight it, write a note beside it, or ask about it. Click a highlight to change its note or colour.
- **Tag several papers at once.** Tick them on the Papers page. Renaming or merging a tag on the Tags page changes it everywhere.
- **Ask Claude.** Pick a message in Claude skills, copy it, and paste it into any Claude chat with the PDFs attached. The message says how to lay out the note, so it works without any set-up.
- **Bring the note back.** Copy Claude's note, press `v` and paste.
- **Work on code.** Open `~/PaperDesk/code` in your editor to have every paper's folder in one place.

Keys: `/` search, `q` ask a question, `v` paste a Claude note, `?` help.

## Good to know

- **The theme** follows your computer's light or dark setting until you switch it in the menu.
- **The reading clock** ignores a quick look. It starts once you've stayed on one page for 30 seconds, or as soon as you select text, write or ask, and then counts that page from the start. Flicking through pages doesn't count. It pauses when the tab is hidden or you've been still for 2 minutes. Click the clock to start or pause it yourself, and change both limits at the bottom of Statistics.
- **Nothing in a code folder is ever run by Research Reading Assistant.** It gives you the command to copy. A web page from the authors opens walled off, so it can't read your files here.
- **"Robotics hub"** in the Add papers box copies papers from another app of mine. You can ignore it.
- **It works only on the computer it runs on**, not from your phone.
- **It needs the internet only to look up citations** (arXiv and Crossref, both free) and to download arXiv PDFs. No account, key or subscription.
- **Deleting** moves things to `~/PaperDesk/.trash`. Deleting a highlight or removing a tag can't be undone.

## The files

```
~/PaperDesk/
  papers/<key>/        paper.md (details, tags, your notes), the PDF, annotations.json
  questions/           one file per question, with its spot, its parent and your answer
  tags/                your notes on tags, and which ones you know
  claude-notes/        one file per pasted note
  code/<key>/          mine/  authors/  links.json
  reading/             reading time by month, your place in each paper, and when you last opened it
```

## Tests

```bash
python3 tests/test_desk.py     # files, notes, questions, tags, clock, code, web server
node tests/browser.mjs         # a full walk-through in a real browser (see the top of the file)
node tests/looks.mjs           # every page in both themes: contrast, overflow, keyboard
```

## Licence and credits

MIT, see [LICENSE](LICENSE).

Built with [Claude Code](https://claude.com/claude-code). PDF.js, KaTeX, marked, highlight.js and the Geist fonts are included under their own licences, in `app/web/vendor`.
