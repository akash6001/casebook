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
| To check a citation without scrolling away | Hover over one, like [12], to read its reference. Click it to go there, or to a figure, table or equation, then press **Back to page 4** to return to the same line. This works in PDFs that have these links. |
| To find the papers around this one | A paper's **Related** tab lists what it cites, what has cited it since, and similar papers, with the sentence that cites each one and a one-line summary. The ones you have come first and open in one click, and the rest have an **Add** button. |
| A standard way to keep what AI explains | One research-note format, with the same sections in the same order every time. Paste a note and the app files it under the right paper, question or tag. The AI's words are pink and yours are green, so they never get mixed up. |
| AI help ready to use inside the app | **AI prompts** has five ready messages: summarise a paper and what to know before it, compare papers, review one critically, write a script for one of its results, or save a chat as a note. They are filled in with the papers you pick and carry their own instructions, so they work in any AI chat, such as Claude, ChatGPT or Gemini. You can add your own prompts, and edit or hide any of them. |
| To remember what terms and abbreviations mean | Select one in a paper and add it to the glossary with its meaning. Select it again in any paper to see what it means. |
| To know what to learn before a paper | Tags label papers by topic. Mark a tag as a **prerequisite** on a paper, and the Tags page lists what comes up as prerequisite knowledge, starting with what the most papers need. When a note names its tags, or has a #tag in its text, a click puts them on the paper. |
| To see what I wrote on a paper in one place | A paper's **Notes** tab shows your own notes, then every highlight with its note, in page order. Click one to go to that passage. |
| To add something without choosing where it goes | **Add** is one box for everything. Drop files or paste text, and it sorts them: papers, videos, code, or an AI note. For plain words, it asks whether they are a question, a glossary term or a paper to find. |
| All my papers in one place | Drop in PDFs, or paste arXiv links, DOIs, BibTeX or a whole reference list. Search covers papers, highlights, questions, terms, videos, code and notes together. |
| Textbooks and manuals kept apart from papers | **Books** holds them in a folder for each subject. A paper can move to Books and back with its highlights, questions and notes, and Casebook asks about very long PDFs when you add them. Files dropped on the Books page, or on one of its folders, go there. |
| Videos that explained something well | **Videos** keeps YouTube links in categories that open and close. The title fills itself in, a link that starts at a certain moment keeps it, and each one can have a note. |
| Scripts and simulations worth keeping | **Code** keeps files and GitHub links in categories too, each with a note. Drop a file on the page to add it, then read it there or copy the command that runs it. A script written with that prompt fills in its own title, category and note. |
| To see how long I spend reading | Statistics show time per day, per paper and on detours, with a square for each day of the last 26 weeks that gets darker the longer you read. The clock ignores a quick look at a paper and starts once you're actually reading. |

## A look around

**One question, start to finish:** the passage that raised it, places to look it up, what you learned, and its follow-ups.

![A question's page in Casebook](docs/question.png)

**All your papers in one list,** tinted by status: blue while you're reading, green when you've finished.

![The Papers page in Casebook](docs/papers.png)

**One box to add anything:** paste links or drop files, and each goes to the right page.

![The Add box in Casebook, with a GitHub link, a video and an arXiv paper](docs/add.png)

**Ready messages for any AI chat,** which you can edit, hide or add to.

![The AI prompts page in Casebook](docs/prompts.png)

The open paper in these pictures is made up for them. There's a light theme too.

## Finding related papers

Open a paper's **Related** tab to see the papers around it, in three lists from [Semantic Scholar](https://www.semanticscholar.org):

- **Cites:** the papers in its reference list.
- **Cited by:** the papers that have cited it since.
- **Similar:** up to 20 computer science papers that Semantic Scholar suggests.

![The Related tab beside an open paper, showing for each paper the sentence that cites it and a one-line AI summary, with key citations marked](docs/related.png)

**Why a paper is there:** under each paper in **Cites** and **Cited by** is the sentence that cites it, and whether that was for background, method or results. Click the line to read it in full, with any other sentences that cite the same paper. Semantic Scholar can only show this when it has the full text, so some papers have none.

**What it's about:** a line marked **AI** is a one-line summary written by Semantic Scholar's AI. It helps you decide what to open, but it can be wrong, and not every paper has one. In very long lists, only the papers near the top get one.

**What comes first:** papers you already have are at the top of every list, and a click opens them. In **Cites** and **Cited by**, the ones marked **Key citation** come next. Those are the citations Semantic Scholar thinks shaped the citing paper most. The rest go from the most cited to the least, among the first 1,000 papers Semantic Scholar sends. **Similar** keeps Semantic Scholar's own order.

**Saved lists:** once all three lists have loaded, Casebook keeps them, so the tab opens straight away next time, even offline. Choose **Look again** to get newer ones.

**If it doesn't load:** you don't need a key, but everyone without one shares the same limit, so Semantic Scholar is sometimes too busy to answer. Casebook tries twice more by itself. If you still see **Try again**, wait a minute and press it. It can take a few tries. The summaries load after the lists, so the lists show even when the summaries don't.

It finds the paper by its arXiv ID or DOI, or else by its exact title. If it can't, add the ID or DOI under **Edit details**. The papers, sentences and summaries in this picture are made up too.

## How Casebook compares

Zotero and Gemini Notebook are here because they are the well-known choices, one for managing papers and one for asking AI about them. The other three are open-source projects like this one, and the closest I found to what Casebook does.

| | Casebook | [Zotero](https://www.zotero.org/support/quick_start_guide) | [Gemini Notebook](https://support.google.com/notebooklm/answer/16269187?hl=en) | [PaperLab](https://github.com/khannoussi-malek/PaperLab) | [Paper Reading Tracker](https://github.com/meitaohuang/paper-reading-tracker) | [Research Tree](https://github.com/thduynguyen/research-tree) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| Highlight and note PDFs | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) |
| Track open questions | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) |
| Return after a question | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) |
| Hover to read a citation | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) |
| AI answers in the app | ![No](docs/icons/no.svg) | ![Partly](docs/icons/partly.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) |
| See your reading time | ![Yes](docs/icons/yes.svg) | ![Partly](docs/icons/partly.svg) | ![No](docs/icons/no.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) |
| Use several devices | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![Partly](docs/icons/partly.svg) |
| No account needed | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![No](docs/icons/no.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) | ![Yes](docs/icons/yes.svg) |

![Yes](docs/icons/yes.svg) yes &nbsp; ![Partly](docs/icons/partly.svg) partly &nbsp; ![No](docs/icons/no.svg) no (December 2026)

**Partly:** Zotero needs a plugin for AI and reading time, and Research Tree's sync is untested.

## Get started

You need Python 3.9 or newer and nothing else.

```bash
git clone https://github.com/akash6001/casebook.git
cd casebook
python3 desk.py
```

It opens at <http://127.0.0.1:8770>. Drop in some PDFs to begin. To stop it, choose **Shut down** at the bottom of the menu, or press Ctrl+C in Terminal. To update later, run `git pull`.

**Keys:** `/` search, `q` ask a question, `t` add a term, `v` paste an AI note, `?` help.

## Good to know

- Your papers and notes stay on your computer, as plain files in `~/CasebookFiles`. Pick another folder with `python3 desk.py --data <folder>`.
- It backs that folder up once a day while it runs, if anything changed, and keeps the last 7 in `~/CasebookBackups`. **Settings** lets you pick another place, such as iCloud Drive, and restore a backup.
- It goes online only to look up citations on arXiv and Crossref, to download arXiv PDFs, to ask Semantic Scholar for related papers when you open that tab, and to get a video's title from YouTube when you add one.
- It never runs the files on the Code page.
- Search covers a PDF once you've opened it. Install `pdftotext` (part of Poppler) to search all of them from the start.

## Licence and credits

MIT, see [LICENSE](LICENSE). Built with [Claude Code](https://claude.com/claude-code), using PDF.js, KaTeX, marked, highlight.js and the Geist fonts under their own licences. The colours come from [Vitesse](https://github.com/antfu/vscode-theme-vitesse) for VS Code.
