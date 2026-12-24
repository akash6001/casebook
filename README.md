# Research Reading Assistant

A personal tool for reading and reviewing papers without losing your place.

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

**The app used to be called Paper Desk.** An older clone still updates with `git pull`, and your files stay in `~/PaperDesk`.

**If you unzipped the first version:** stop it, clone the repo as above and start it from there. It finds your papers and notes in `~/PaperDesk` by itself. Then you can delete the unzipped folder. The first version's concepts turn into tags the first time you start the new one, and the old files are kept in `~/PaperDesk/.trash`.

## What you can do

- **Add papers.** Drop PDFs anywhere in the window. Or paste arXiv links, DOIs, BibTeX or a whole reference list, or copy papers from your robotics hub, which isn't changed.
- **Annotate.** Select text in a paper to highlight it, write a note beside it, or ask about it. Click a highlight to change its note or colour.
- **Follow a question and come back.** Each question remembers its spot. The bar at the bottom shows where you came from, and one click returns you to that line. Questions can come out of questions.
- **Tag.** Tag one paper on its Tags tab, or tick several on the Papers page. Tick **know first** for what a paper expects you to know, and **I know this** once you do. Rename or merge a tag from the Tags page and it changes everywhere.
- **Ask Claude.** Claude skills in the menu has ready messages to summarise a paper, compare several in one table, find what to know first, and check a paper's weak points. Pick the papers, copy the message, and paste it into any Claude chat with the PDFs attached. They work best where your research-note skill is saved.
- **Paste Claude notes.** Ask any Claude chat for a research note, copy it, press `v` and paste. Purple is Claude's words, green is yours.
- **Keep the code with the paper.** The Code tab makes `~/PaperDesk/code/<paper>/` with `mine` and `authors` inside. Link a file to the figure it reproduces, and it shows on that page of the PDF. Open `~/PaperDesk/code` in your editor to work on all of it at once.

Keys: `/` search, `q` ask a question, `v` paste a Claude note, `?` help.

## Good to know

- **The theme** follows your computer's light or dark setting until you switch it in the menu.
- **The reading clock** ignores a quick look. It starts once you've stayed on one page for 30 seconds, or as soon as you select text, write or ask, and then counts that page from the start. Flicking through pages doesn't count. It pauses when the tab is hidden or you've been still for 2 minutes. Click the clock to start or pause it yourself, and change both limits at the bottom of Statistics.
- **Nothing in a code folder is ever run by Research Reading Assistant.** It gives you the command to copy. A web page from the authors opens walled off, so it can't read your files here.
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
  reading/             reading time by month, and your place in each paper
```

## Tests

```bash
python3 tests/test_desk.py     # files, notes, detours, tags, clock, code, web server
node tests/browser.mjs         # a full walk-through in a real browser (see the top of the file)
node tests/looks.mjs           # every page in both themes: contrast, overflow, keyboard
```

PDF.js, KaTeX, marked, highlight.js and the Geist fonts are included under their own licences, in `app/web/vendor`.
