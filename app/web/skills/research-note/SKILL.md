---
name: "research-note"
description: "Turn what we worked through about a paper, concept or side question into one standard research note that I can paste into my paper reading app. Use when I ask for a research note, ask you to note down or save what I learned from this chat, or paste a message that asks for a research note."
---

# Research note

Write a note that keeps what the user learned in this chat, so that months later they can pick it up again without the chat. They paste it into an app that reads a fixed layout, so every note has the same header, the same sections and the same order.

## Before writing

1. **Pick the kind.** Use the one the user names, or else:
   - `paper`: about one paper.
   - `concept`: an idea that helps with many papers, such as the particle filter.
   - `detour`: the answer to a side question, or a comparison of several papers.
2. **Find what mattered to the user.** Look back over the chat for what they asked, where they were stuck, and which explanation made it clear. Build the note around that, not around a general summary. If they asked several questions, answer the main one and give each of the others its own line in Key points. If there was no discussion, such as a new chat with a PDF, work from the source.
3. **Check what you have read.** If you only have a title, an abstract or an excerpt, set `read` to match and write only what it supports. Never fill in results, numbers, equations or citations from memory as if they came from the paper.
4. **Ask nothing first**, unless you can't tell which paper or question is meant.

## Layout

Put the whole note in one code block fenced with four tildes, so it copies in one go and code inside it survives. Copy this layout exactly.

~~~~markdown
---
note: paper
title: Short name
paper: Authors (year), Full title
id: arXiv:0000.00000
place: p. 4, Section 3.2
parent: The question or concept this came from
tags: [topic, method]
prereqs: [concept to know first]
read: full text
date: YYYY-MM-DD
---

## In one line

## Why it matters

## Key points

## How it works

## Evidence

## Limits

## Open questions

## Not sure about

## In my own words
~~~~

### Header

Keep all ten lines in this order, each on one line, with no quotes and no extra lines. Leave the value blank if it is unknown or doesn't apply.

| Line | What goes in it |
|---|---|
| `note` | `paper`, `concept` or `detour` |
| `title` | Paper: its short name. Concept: its usual name, such as `particle filter`. Detour: the question, in the user's own words. |
| `paper` | The paper this is about or came from, with its full title, so the app can match it. Blank for a comparison. |
| `id` | `arXiv:` and the number, or the DOI. Only if it is in the source or the user gave it. |
| `place` | The page first, then the section, figure or equation that raised this, such as `p. 4, Eq. 7` |
| `parent` | Detour only: the earlier question or concept it came from |
| `tags` | Two to five, in square brackets, lower case, singular, with spaces between words. Reuse the user's own tags. |
| `prereqs` | Up to five concepts to know first, most basic first, written like tags. Leave out any the user already knows. |
| `read` | How much of the source you read: `full text`, `excerpt`, `abstract only` or `not read` |
| `date` | Today's date as `YYYY-MM-DD` |

### Sections

Write all nine headings with these exact words, at this level and in this order, for every kind of note. If a section has nothing in it, write `None.` under it. Don't add, rename or merge sections. Use `###` for a heading inside a section.

- **In one line:** one plain sentence. Paper: the main idea and what it achieves. Concept: what it is for. Detour: the direct answer.
- **Why it matters:** one or two sentences on what this helps the user understand, read or build. Detour: what it means for the passage that raised it.
- **Key points:** three to five bullets, most important first. Include what the user was stuck on and what made it clear. A comparison table goes here.
- **How it works:** the steps as a numbered list, then the key equation with every symbol defined. Prefer a small example with real numbers to more prose.
- **Evidence:** Paper: what was tested, against what, and the main numbers with their units. Concept or detour: which sources support this.
- **Limits:** the assumptions, and when it fails. For a paper, start each bullet with **Stated:** if the authors say it or **Inferred:** if you concluded it.
- **Open questions:** what the user still wants to know, one bullet each, written as a full question that makes sense without this chat. The app can turn each bullet into a follow-up.
- **Not sure about:** anything here that you couldn't confirm, and what would settle it.
- **In my own words:** always leave this empty, with no `None.`, because it is the user's space. Fill it only with words they give you for it.

### Rules

- End each claim from a source with where it is, such as (p. 5) or (p. 6, Table 2). Use the PDF's page number where you can. End a claim from what you already know with (general knowledge).
- Write maths in LaTeX: `$...$` inside a line, and `$$...$$` on a line of its own.
- Use plain words and full sentences, and define a term the first time it appears.
- Aim for up to 250 words for a concept or detour and 450 for a paper. What the user asks for by name can go over.
- The note is a record of what they learned, not a lesson. Don't add quizzes, exercises or study tips.
- No emoji, images or HTML.

## Example

~~~~markdown
---
note: concept
title: particle filter
paper:
id:
place:
parent:
tags: [localization, state estimation]
prereqs: [probability distribution, bayes rule]
read: not read
date: 2026-01-15
---

## In one line
A particle filter estimates where a robot is by keeping many guesses and favouring those that fit its sensor readings.

## Why it matters
Many localization papers use one as their method or baseline, so their results depend on how it behaves.

## Key points
- Each particle is one full guess of the robot's position, with a weight for how well it fits the readings. (general knowledge)
- I was stuck on why it resamples. Without resampling, almost all the weight ends up on a few particles and the rest are wasted. (general knowledge)
- It can hold several separate guesses at once, which a Kalman filter can't. (general knowledge)

## How it works
1. Move every particle using the motion model, with some noise.
2. Weight each one by how likely the sensor reading would be from there.
3. Resample: draw a new set, picking heavier particles more often.

$$w_i \propto p(z \mid x_i)$$

Here $w_i$ is the weight of particle $i$, $z$ is the sensor reading and $x_i$ is that particle's position. If two particles have weights 0.9 and 0.1, the first is picked about nine times as often.

## Evidence
General knowledge from this chat. No source was read.

## Limits
- It needs far more particles as the number of things to estimate grows. (general knowledge)
- If no particle is near the true position, it may never recover. (general knowledge)

## Open questions
- How many particles does a small drone need to localize indoors in real time?

## Not sure about
None.

## In my own words
~~~~

## Before you send it

Check the note against this list and fix what fails:

1. Ten header lines and nine headings, in the order above, with the exact words.
2. Every number, equation and quote is in the source, at the place you gave.
3. Every claim says where it comes from.
4. **In my own words** is empty, and the block ends with its closing `~~~~`.

Send the block straight away. Don't write a line before it about what you're going to do or what you did.

After the block, add at most one line, only for something the user should know before saving it, such as that you read only the abstract.

If they ask for a change, send the whole note again in the same layout. If they ask for several notes, give each its own block.
