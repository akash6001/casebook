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
| To follow a question without losing my place | Select a passage and ask about it. The question keeps its exact spot. One click takes you back and lights up those words, in the right column too. |
| To find what answers a question | The question's page searches your papers, books, videos and code for the words you choose, and can look for papers you don't have. |
| To check a citation without scrolling away | Hover over one, like [12], to read its reference, or click it to go there and back. This works in older PDFs without links too, if the references are numbered. |
| To find the papers around this one | **Related** lists what a paper cites, what cites it and similar papers, with why each one is there. |
| A standard way to keep what AI explains | Paste a note and it's filed under the right paper, question or tag. The AI's words are pink and yours are green. |
| AI help ready to use | **AI prompts** fills in messages with your papers, for any AI chat. You can edit them and add your own. |
| To know what an abbreviation means | Select a term in a paper to add it to your **Glossary**. Select it again in any paper to see its meaning. One abbreviation can have several. |
| To keep up with the people behind the papers | **People** lists the authors you choose, with what they wrote. |
| To know what to learn first | Tags sit under a paper's title. Mark one as a **prerequisite**, and **Tags** lists what comes up most. |
| Everything in one place | **Add** takes files, links and text, and sorts them. **Resources** holds books, videos, code, the glossary, people and AI prompts. One search covers all but the last two. |
| To see what I wrote on a paper | **Notes** shows your own notes, then the AI's notes folded up, then every highlight in page order. A #tag in a note goes on the paper with a click. |
| To see how long I spend reading | **Statistics**, which opens from Home, shows time spent reading by day, by paper and on detours. |

## Get started

You need Python 3.9 or newer and nothing else.

```bash
git clone https://github.com/akash6001/casebook.git
cd casebook
python3 casebook.py
```

On Windows, the last line is `py casebook.py`. It opens at <http://127.0.0.1:8770>. Drop in some PDFs to begin. To stop it, press Ctrl+C in Terminal. To update later, run `git pull`.

**To start it with a click,** run `python3 casebook.py --make-app` once. It adds a Casebook icon to your Applications folder on a Mac, the Start menu on Windows or the applications menu on Linux. Your dock or taskbar then shows when Casebook is running, and quitting it there shuts it down. It also quits by itself after you close its last tab.

## A look around

**One question, start to finish:** the passage that raised it, what you learned, its follow-ups, and what could help you answer it.

![A question's page in Casebook](docs/question.png)

**Home picks up where you left off,** and **Statistics** opens from here. The detective watches your mouse. Click him and he tells you how many questions are still open.

![The Home page in Casebook, with a small detective in a fedora sitting on the first card](docs/home.png)

**All your papers in one list,** tinted by status: blue while you're reading, green when you've finished.

![The Papers page in Casebook](docs/papers.png)

**One box to add anything:** paste links or drop files, and each goes to the right page.

![The Add box in Casebook, with a GitHub link, a video and an arXiv paper](docs/add.png)

**Ready messages for any AI chat,** which you can edit, hide or add to.

![The AI prompts page in Casebook](docs/prompts.png)

There's a light theme too. The open paper in these pictures is made up, and so are the related papers further down.

## Following a question

Choose **Look into it now** on a question to start a detour. A bar at the bottom shows where you came from until you go back.

- **What could help:** type a word or two to search everything you have. PDFs are judged page by page, so each result opens on the right page.
- **Words to click:** under the box are up to five specific words from around your question, like **UWB**. They come from counting words on your computer, not from AI, so some questions get none.
- **Find new papers:** this asks [Semantic Scholar](https://www.semanticscholar.org) for papers on the words in the box. You can also search YouTube and Google Books for them. Only those words are sent, and only when you click.
- **Read for this question:** a paper joins this list once its reading timer starts, not when you open it. Press × to take one off, and its time no longer counts for the question.
- **Asking an AI:** **Copy a message for an AI** includes the passage, the questions this one came from, and what you've learned so far. When you paste the note it writes, each question it leaves open can be added as a follow-up with a click.
- **If you forget to go back:** after an hour without reading for it, the detour pauses and adds nothing more. The question stays open with its place kept. Choose **Carry on** or **End it**.

## Finding related papers

Open a paper's **Related** tab to see the papers around it, from [Semantic Scholar](https://www.semanticscholar.org). **Cites** is its reference list, **Cited by** is the papers that have cited it since, and **Similar** is up to 20 computer science papers it suggests.

![The Related tab beside an open paper, showing for each paper the sentence that cites it and a one-line AI summary, with key citations marked](docs/related.png)

- **Why a paper is there:** the sentence that cites it, and whether that was for background, method or results. Click it to read all of them. Some papers have none, because Semantic Scholar needs the full text.
- **What it's about:** a line marked **AI** is a summary by Semantic Scholar's AI. It can be wrong, and not every paper has one.
- **What comes first:** papers you already have, then each **Key citation**, which Semantic Scholar thinks shaped the citing paper most, then the most cited. **Similar** puts yours first too and otherwise keeps Semantic Scholar's order.
- **Next time:** the lists are saved once all three have loaded, so they open straight away, even offline. Choose **Look again** for newer ones.

**If it doesn't load,** Semantic Scholar is probably busy, since everyone without a key shares one limit. Casebook keeps trying for about 15 seconds. After that, wait a minute and press **Try again**, or [add your own key](#using-your-own-semantic-scholar-key). **If it can't find the paper,** add its arXiv ID or DOI under **Edit details**.

## Following people

**Resources > People** starts empty. Choose **Add people** to tick authors from your papers and books, or type any name.

![The People page in Casebook, with one starred author and their papers](docs/people.png)

- **What they wrote:** their papers and books in Casebook are listed under their name, and books are marked.
- **Find their other papers:** this asks Semantic Scholar for everything they wrote, the most cited first. If it stays busy, you get what arXiv has under that name, which can include someone else with the same name.
- **Star or remove:** starred people come first. Removing someone leaves their papers alone.

## Using your own Semantic Scholar key

Lookups work without a key, but they often fail because everyone without one shares a limit. With your own, you get one request a second to yourself.

1. Ask for a key on [Semantic Scholar's site](https://www.semanticscholar.org/product/api#api-key). They email it to you.
2. In Casebook, open **Settings** and choose **Add a key**.
3. Paste it and press **Save**. Casebook checks that it works first.

The key stays on your computer, in `semantic-scholar-key.txt` in your files folder. It's sent only to Semantic Scholar, and it isn't in Casebook's backups. **Remove** in Settings deletes it.

## Shortcuts

- **Keys:** `/` search, `q` ask a question, `t` add a term, `v` paste an AI note, `?` these shortcuts.
- **The line under a paper** has the button that hides your notes, the page (type a number to go there), the reading time once it counts, and the zoom.
- **Right click** something in a list to open its menu.
- **Tick several** papers or books to change or delete them together. In Books, hold Shift to tick a whole run.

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

## Good to know

- Your papers and notes stay on your computer, as plain files in `~/CasebookFiles`. Pick another folder with `python3 casebook.py --data <folder>`.
- It backs that folder up once a day while it runs, if anything changed, and keeps the last 7 in `~/CasebookBackups`. **Settings** lets you pick another place, such as iCloud Drive, and restore a backup.
- It goes online only for these:
  - **arXiv and Crossref:** to look up citations and download arXiv PDFs.
  - **Semantic Scholar:** when you open **Related**, press **Find new papers** or **Find their other papers**, or save a key. arXiv is asked for a person's papers if it's busy.
  - **YouTube:** to get a video's title when you add one.
- It never runs the files you keep under Code.
- It reads each PDF in the background when you add it, so search covers all of them while the app is open. A scanned PDF has no text to search.

## Licence and credits

MIT, see [LICENSE](LICENSE). Built with [Claude Code](https://claude.com/claude-code), using PDF.js, KaTeX, marked, highlight.js and the Geist fonts under their own licences. The colours come from [Vitesse](https://github.com/antfu/vscode-theme-vitesse) for VS Code.

Paper details, citations, recommendations and one-line summaries come from [Semantic Scholar](https://www.semanticscholar.org), under its own terms.
