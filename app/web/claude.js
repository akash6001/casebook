// The Claude skills menu: messages to copy into a Claude chat, filled in with
// the chosen papers. Those that ask for a note end with the
// research-note skill, so they work in any chat, whether or not the skill is saved there.
import { $, $$, S, ICON, authors, copy, dialog, esc, guard, menu, plural, setMain } from './ui.js';

const NOTE = 'Follow the note format below.';
let guide;
/** The research-note skill's instructions, without the header that only Claude's own skill list needs. */
export const noteFormat = () => guide ||= fetch('skills/research-note/SKILL.md').then(r => { if (!r.ok) throw new Error('The note format is missing. Run git pull to get it back.'); return r.text(); }).then(t => t.replace(/^---\n[\s\S]*?\n---\n/, '').trim()).catch(e => { guide = null; throw e; });
export const withFormat = (text, format) => `${text.trim()}\n\n---\n\n${format}`;
const CHAT = 'Turn what we just discussed into one research note. Follow the note format below.';
const RULE = 'Give the page or section for every claim from the paper. If you can\'t find something in it, say so and don\'t guess.';
const cite = p => `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + authors(p.meta.authors) : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}${p.meta.arxiv ? ', arXiv:' + p.meta.arxiv : p.meta.doi ? ', doi:' + p.meta.doi : ''}`;

export const SKILLS = [
  { id: 'summary', icon: 'papers', title: 'Summarise a paper', when: 'What it says, how it was tested, and what you need to know before reading it.', min: 1, max: 1,
    text: ([p]) => { const have = S.papers.filter(x => x.id !== p.id).slice(0, 80); return `Summarise this paper for me: ${cite(p)}.\n\nCover the main idea, how it works with its key equation, how it was tested with the main numbers, and the limits the authors state. Leave your own criticism out. ${RULE}\n\nPut what I need to know first in prereqs, at most five topics, most basic first. End Key points with one line for each: what it is, and where the paper relies on it.${have.length ? ` If one of the papers in my library explains it, name that paper.\n\nMy library:\n${have.map(x => `- ${x.meta.title}${x.meta.year ? ' (' + x.meta.year + ')' : ''}`).join('\n')}` : ''}\n\nWrite it as a research note (note: paper). ${NOTE}`; } },
  { id: 'compare', icon: 'compare', title: 'Compare papers', when: 'Two or more on the same problem, side by side in one table.', min: 2, max: 8,
    text: ps => `Compare these ${ps.length} papers:\n\n${ps.map((p, i) => `${i + 1}. ${cite(p)}`).join('\n')}\n\nUnder Key points, make one table with a row for each paper and columns for the problem, method, hardware or data used, main result with its numbers, and main limit. Below it, say where they agree, where they disagree, and which results can't be compared directly and why. ${RULE}\n\nWrite it as a research note (note: detour, title: How do these papers compare?). ${NOTE}` },
  { id: 'check', icon: 'check', title: 'Review a paper', when: 'Whether its claims hold up, before you rely on it or review it for others.', min: 1, max: 1,
    text: ([p]) => `Review this paper critically: ${cite(p)}.\n\nI don't need a summary. Check its assumptions, whether the experiments support each main claim, missing baselines or ablations, and what I'd need to reproduce the main result. Keep limits the authors state apart from ones you infer. Say what is solid too. ${RULE}\n\nWrite it as a research note (note: paper). ${NOTE}` },
  { id: 'script', icon: 'code', title: 'Write a script', when: 'Python that reproduces one of a paper\'s results, and says where its data came from.', min: 1, max: 1, script: true,
    text: ([p], result) => `Write a Python script that reproduces ${result ? `this result: ${result}. It is from` : 'one result from'} ${cite(p)}.${result ? '' : ' Pick the main result that can honestly be reproduced, and tell me in one line why you chose it.'}

Use the first of these data sources that the paper allows:
1. The authors' own code or data, if I attached it or you can open it from the address in the paper.
2. Numbers printed in the paper's tables or text. Copy them exactly, with a comment giving the page and table.
3. A simulation: run the paper's method with the settings it states and make the data that way. Fix the random seed.

Don't estimate values from the paper's graphs, and never make up data or results. If none of the three is possible, say what is missing and don't write a script.

Rules for the script:
- Put every setting at the top, each with the page it comes from. If the paper doesn't state one, choose a sensible value and mark the line GUESS.
- Print the script's main numbers beside the paper's, and say in a comment which numbers from the paper you used to compare.
- Label each plot with where its data came from. A simulation's plot says "simulated, not the paper's data".
- Save each figure as a file beside the script, named after the script. Don't rely on a window opening.
- Use only Python, NumPy and Matplotlib unless the method truly needs more. Make it finish in about a minute, and don't download anything without asking me.

Start the script with exactly these lines, filled in, and leave What came out empty because I fill it in after running it:

"""Result, such as Fig. 5, coverage over time
Paper: ${p.meta.title.replace(/["\\\\]+/g, "'")}
Paper key: ${p.id}
Page: the page number in the PDF
Data from: authors, tables or simulation, with the page or address
Guesses: each setting you had to guess, or none
What should come out: what the paper reports
What came out:
"""

Give me the whole script in one code block. After it, list in a few lines what it can't reproduce and which guesses matter most.` },
];
const skill = id => SKILLS.find(s => s.id === id);

/** A button that opens the list of skills for one paper. */
export const claudeMenu = () => menu('Ask Claude', SKILLS.map(s => `<button data-skill="${s.id}">${esc(s.title)}</button>`).join(''));
export const wireClaude = (el, keys) => $$('[data-skill]', el).forEach(b => b.addEventListener('click', () => askClaude(b.dataset.skill, keys)));

export const askClaude = guard(async (id, keys = []) => {
  const s = skill(id), format = s.script ? '' : await noteFormat(), many = s.max > 1; let on = keys.filter(k => S.paper.has(k)).slice(0, s.max), mine = '';
  const d = dialog(s.title, `<label class="f" for="cf" style="margin-top:0">${many ? `Papers to compare, ${s.min} to ${s.max}` : 'Paper'}</label><div id="con"></div>
    <input class="inp" id="cf" type="search" placeholder="Find a paper" style="width:100%" autocomplete="off"><div id="cl" style="max-height:190px;overflow:auto"></div>
    ${s.script ? '<label class="f" for="cr">Result to reproduce, if you have one in mind</label><input class="inp" id="cr" placeholder="Fig. 5, coverage over time, p. 7" style="width:100%" autocomplete="off">' : ''}
    <label class="f" for="ct">Message</label><textarea class="big" id="ct" style="min-height:190px"></textarea>${format ? `<details class="fmt"><summary>The research-note format is added when you copy</summary><pre>${esc(format)}</pre></details>` : ''}<div id="cp"></div>`,
  `<a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Open Claude</a><button class="btn pri" id="cc">Copy message</button>`);
  const papers = () => on.map(k => S.paper.get(k)), full = () => on.length >= s.max;
  const list = () => {
    const w = $('#cf', d).value.toLowerCase().split(/\s+/).filter(Boolean), l = S.papers.filter(p => !on.includes(p.id) && w.every(x => `${p.meta.title} ${(p.meta.authors || []).join(' ')} ${p.meta.tags.join(' ')} ${p.meta.year}`.toLowerCase().includes(x)));
    $('#cf', d).hidden = $('#cl', d).hidden = full();
    $('#cl', d).innerHTML = l.slice(0, 40).map(p => `<button class="pick" data-k="${p.id}"><b>${esc(p.meta.title)}</b><small>${esc([authors(p.meta.authors), p.meta.year].filter(Boolean).join(' '))}</small></button>`).join('') || '<p class="sub">No matches.</p>';
    $$('[data-k]', d).forEach(b => b.addEventListener('click', () => { on.push(b.dataset.k); $('#cf', d).value = ''; draw(); full() ? $('#cc', d).focus() : $('#cf', d).focus(); }));
  };
  const draw = () => {
    const ok = on.length >= s.min, ta = $('#ct', d), pdfs = papers().filter(p => p.hasPdf);
    $('#con', d).innerHTML = papers().map(p => `<div class="row"><span class="grow">${esc(p.meta.title)}</span><button class="btn sm" data-off="${p.id}" aria-label="${many ? 'Remove' : 'Change'} ${esc(p.meta.title)}">${many ? 'Remove' : 'Change'}</button></div>`).join('');
    $$('[data-off]', d).forEach(b => b.addEventListener('click', () => { on = on.filter(k => k !== b.dataset.off); draw(); $('#cf', d).focus(); }));
    // words the person changed by hand stay
    if (!ta.value || ta.value === mine) ta.value = mine = ok ? s.text(papers(), $('#cr', d)?.value.trim()) : '';
    ta.placeholder = many ? `Choose at least ${s.min} papers and the message appears here.` : 'Choose a paper and the message appears here.'; $('#cc', d).disabled = !ok;
    $('#cp', d).innerHTML = ok ? `<p class="sub" style="margin:10px 0 0">${pdfs.length ? `Attach ${pdfs.length > 1 ? 'these PDFs' : 'the PDF'} in the chat, so Claude reads the paper itself:` : 'You have no PDF for this, so Claude may only find the abstract.'}</p>${pdfs.map(p => `<div class="row" style="font-size:14px"><span class="grow">${esc(p.meta.title)}</span><a class="btn sm" href="/pdf/${encodeURIComponent(p.id)}" download="${p.id}.pdf">Download</a></div>`).join('')}${pdfs.length && pdfs.length < on.length ? `<p class="sub">${plural(on.length - pdfs.length, 'paper')} here ${on.length - pdfs.length > 1 ? 'have' : 'has'} no PDF yet.</p>` : ''}${s.script ? '<p class="sub" style="margin:8px 0 0">If you have the authors\' code or data, attach that too. Then choose New script in the paper\'s Code tab and paste what Claude writes.</p>' : ''}` : '';
    list();
  };
  $('#cf', d).addEventListener('input', list); $('#cr', d)?.addEventListener('input', draw);
  $('#cc', d).addEventListener('click', () => s.script ? copy($('#ct', d).value.trim(), 'Copied. Paste it into a Claude chat, then save the script in the paper\'s Code tab.') : copy(withFormat($('#ct', d).value, format), 'Copied. Paste it into a Claude chat, then bring the note back with v.'));
  draw(); (on.length >= s.min ? $('#cc', d) : $('#cf', d)).focus();
});

export function viewClaude() {
  const el = setMain(`<h1>Claude skills</h1><p class="lede">Pick what you need and copy a message that already names your papers. Paste it into any Claude chat, then bring what it writes back here.</p>
    <div class="skills">${SKILLS.map(s => `<div class="card"><h2>${ICON[s.icon]}${esc(s.title)}</h2><p class="sub">${esc(s.when)}</p><button class="btn" data-skill="${s.id}" aria-label="${esc(s.title)}: ${s.max > 1 ? 'choose papers' : 'choose a paper'}">${s.max > 1 ? 'Choose papers' : 'Choose a paper'}</button></div>`).join('')}
      <div class="card"><h2>${ICON.claude}Save a chat as a note</h2><p class="sub">Keeps what you worked out with Claude. Paste it at the end of that chat.</p><button class="btn" id="rn">Copy message</button></div></div>
    <p class="sub" style="max-width:72ch">Stuck on one passage? Select it in the paper and ask. The question's page has its own message, with the passage in it.<br>Each message carries its own instructions, so it works in any Claude chat.</p>`);
  wireClaude(el, []);
  noteFormat().catch(() => {});  // ready before the click, so copying works in every browser
  $('#rn').addEventListener('click', guard(async () => copy(withFormat(CHAT, await noteFormat()), 'Copied. Paste it at the end of your Claude chat, then bring the note back with v.')));
}
