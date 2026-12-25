# Casebook

A small app for reading research papers without losing your place. It runs on your own computer, keeps everything as plain files, and needs no account or subscription.

![A paper open in Casebook, with a highlighted passage and two numbered questions beside it](docs/reading.png)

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
| To follow a question without losing my place | Select a passage and ask about it. The question remembers its exact spot, follow-ups are numbered under it (1, 1.1, 1.2), and a bar at the bottom takes you back to the line you left. Write down what you learned right there on the page. |
| A standard way to keep what AI explains | One research-note format, with the same sections in the same order every time. Paste a note and the app files it under the right paper, question or tag. Claude's words are purple and yours are green, so they never get mixed up. |
| Claude's help ready to use inside the app | **Claude skills** has five ready messages: summarise a paper and what to know before it, compare papers, review one critically, write a script for one of its results, or save a chat as a note. They are filled in with the papers you pick and carry their own instructions, so they work in any Claude chat. You can add your own skills, and edit or hide any of them. |
| To remember what terms and abbreviations mean | Select one in a paper and add it to the glossary with its meaning. Select it again in any paper to see what it means. |
| To know what to learn before a paper | Tags label papers by topic. Mark a tag as a **prerequisite** on a paper, and the Tags page lists what comes up as prerequisite knowledge, starting with what the most papers need. |
| All my papers in one place | Drop in PDFs, or paste arXiv links, DOIs, BibTeX or a whole reference list. Search covers papers, highlights, questions, terms, videos and notes together. |
| Textbooks and manuals kept apart from papers | **Books** holds them in a folder for each subject. A paper can move to Books and back with its highlights, questions and notes, and Casebook asks about very long PDFs when you add them. Files dropped on the Books page, or on one of its folders, go there. |
| Videos that explained something well | **Videos** keeps YouTube links in categories that open and close. The title fills itself in, a link that starts at a certain moment keeps it, and each one can have a note. |
| Scripts, animations and simulations of a paper's results, kept with the paper | Every paper gets a code folder, split into mine and the authors'. A file can be linked to the figure it reproduces, and all of them sit in one working directory. Scripts written with the Claude skill use the authors' data, the paper's tables or a simulation, say which at the top, and mark every guess. |
| To see how long I spend reading | Statistics show time per day, per paper and on detours. The clock ignores a quick look at a paper and starts once you're actually reading. |

## A look around

**One question, start to finish:** the passage that raised it, places to look it up, what you learned, and its follow-ups.

![A question's page in Casebook](docs/question.png)

**All your papers in one list,** tinted by status: blue while you're reading, green when you've finished.

![The Papers page in Casebook](docs/papers.png)

**Ready messages for Claude,** which you can edit, hide or add to.

![The Claude skills page in Casebook](docs/skills.png)

The open paper in these pictures is made up for them. There's a light theme too.

## Other apps, and what this one does differently

These are good at things Casebook doesn't try to do. What they do is taken from their own sites, in December 2026.

| App | Choose it when you want to |
|---|---|
| [Zotero](https://www.zotero.org/support/quick_start_guide) | Save references from the browser, cite them in Word, LibreOffice or Google Docs, and share a library with a group. It's free, and has a PDF reader with highlights and notes. |
| [Gemini Notebook](https://support.google.com/notebooklm/answer/16269187?hl=en) (NotebookLM) | Ask an AI questions inside the app and get answers from the sources you uploaded. |
| [LiquidText](https://www.liquidtext.net/features) | Pull excerpts into a workspace beside the document, each a tap away from where it came from. |
| [Readwise Reader](https://readwise.io/read) | Read articles, newsletters, PDFs, EPUBs and videos in one paid app, on any device. |

Casebook is built around the questions a paper raises, more than the library or the AI:

- **A question is something you follow and finish.** It has a place in the paper, numbered follow-ups, a way back to the line you left, and a spot for what you learned.
- **Time spent on detours is counted** apart from time spent reading.
- **Your words and Claude's stay apart**, and Claude's notes all come in one format. Claude itself isn't built in: you copy a message into a chat and paste the note back.
- **Scripts sit with the paper**, linked to the figure they reproduce.
- **It's small and local.** There's no account, and everything is a plain file on your computer.

It doesn't sync between devices, share a library or insert citations into Word. It can work beside Zotero, since it reads and exports BibTeX.

## Get started

You need Python 3.9 or newer and nothing else.

```bash
git clone https://github.com/akash6001/casebook.git
cd casebook
python3 desk.py
```

It opens at <http://127.0.0.1:8770>. Drop in some PDFs to begin. To update later, run `git pull`.

**Keys:** `/` search, `q` ask a question, `t` add a term, `v` paste a Claude note, `?` help.

## Good to know

- Your papers and notes stay on your computer, as plain files in `~/CasebookFiles`. Pick another folder with `python3 desk.py --data <folder>`.
- It backs that folder up once a day while it runs, if anything changed, and keeps the last 7 in `~/CasebookBackups`. **Settings** lets you pick another place, such as iCloud Drive, and restore a backup.
- It goes online only to look up citations on arXiv and Crossref, to download arXiv PDFs, and to get a video's title from YouTube when you add one.
- It never runs the files in a paper's code folder.
- Search covers a PDF once you've opened it. Install `pdftotext` (part of Poppler) to search all of them from the start.

## Licence and credits

MIT, see [LICENSE](LICENSE). Built with [Claude Code](https://claude.com/claude-code), using PDF.js, KaTeX, marked, highlight.js and the Geist fonts under their own licences.
