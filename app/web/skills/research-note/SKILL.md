---
name: "research-note"
description: "Turn what we just discussed about a paper, concept or side question into one standard research note to paste into my reading tool. Use when I ask for a research note or summary."
---

# Research note

Write one note, in a fixed format, that the user can copy from any chat and paste into their paper reading tool. The note records what was learned in this conversation, so they can find it again and see what is still unclear.

## Before writing

1. Pick the kind of note.
   - **paper**: a summary of one paper.
   - **concept**: an idea needed to follow papers, such as the particle filter.
   - **detour**: a side question that came up while reading something else.
   If the user names the kind, use it. If the chat covered several, write the one they asked about and name the others in one line after the note, so they can ask for them.
2. Check what you actually read. If you only have a title, an abstract or an excerpt, say so in `read` and summarise only that. Never fill in a paper's results, numbers or citations from memory.
3. Don't ask questions first unless you can't tell which paper or question is meant.

## Format

Put the whole note in one code block fenced with four tildes, so that it copies in one tap and any code inside it survives. Put nothing inside the block but the note.

~~~~markdown
---
note: paper
title: Short name of the paper, concept or question
paper: Authors (year), title
id: DOI or arXiv id
place: Section, page or equation that raised it
parent: The concept or question this detour came from
tags: [topic, method]
prereqs: [concept to know first]
read: full text
date: YYYY-MM-DD
---

## In one line

## Key points

## How it works

## Evidence

## Limits

## Open questions

## Not sure about

## In my own words
~~~~

### Header

- Keep every key, in this order. Leave a value blank when it is unknown or doesn't apply.
- `note` is `paper`, `concept` or `detour`.
- `id` only if it appears in the source or the user gave it. Never guess one.
- `tags` and `prereqs` are lower case and singular, with spaces between words, such as `particle filter`. Give two to five tags. Reuse tags the user has already used in this chat.
- `prereqs` lists only what a reader must know to follow this, most basic first, at most five.
- `read` is `full text`, `excerpt`, `abstract only` or `not read`.
- `date` is today's date. Leave it blank if you don't know it.

### Sections

- **In one line**: the main idea in one plain sentence.
- **Key points**: three to five bullets.
- **How it works**: the mechanism in short steps, with the key equation and each symbol defined. Prefer a small worked example to more prose.
- **Evidence** (paper notes only): how it was tested, on what, and the main numbers.
- **Limits** (paper notes only): the assumptions, and where it may fail. Keep limits the authors state apart from ones you infer.
- **Open questions**: what this conversation left unanswered. Write "None" if nothing is.
- **Not sure about**: anything here that you could not confirm from the source. Write "None" if nothing is.
- **In my own words**: leave this empty for the user's own comments, unless they ask you to fill it in.

Don't add quizzes, test questions or exercises anywhere in the note. It is a research record, not a lesson.

Leave Evidence and Limits out of concept and detour notes.

### Rules

- Mark where each claim from a paper comes from, such as (§3.2) or (Eq. 7). Mark claims from your general knowledge with (general knowledge).
- Write maths in LaTeX, inline as $...$ and on its own line as $$...$$.
- Keep a concept or detour note under about 250 words and a paper note under about 450.
- Use plain words, and define a term the first time it appears.

## After the note

Outside the block, add at most one line. Use it only for something the user should know before saving the note, such as that you read only the abstract.