// The AI prompts menu: messages to copy into an AI chat, filled in with
// the chosen papers. Those that ask for a note end with the
// research-note skill, so they work in any chat, whether or not the prompt is saved there.
import { $, $$, S, ICON, api, authors, copy, dialog, esc, guard, menu, plural, refresh, setMain, sharedHead, sure, toast, discard } from './ui.js';

const NOTE = 'Follow the note format below.';
/** AI chats like to say what they are about to do, which has no place in what gets saved. */
export const STRAIGHT = 'Show your reasoning where it helps, but leave out lines about what you\'re going to do, such as “I\'ll find the passage first”, or about what you did.';
let guide;
/** The research-note skill's instructions, without the header that only an AI app's own list of skills needs. */
export const noteFormat = () => guide ||= fetch('skills/research-note/SKILL.md').then(r => { if (!r.ok) throw new Error('The note format is missing. Run git pull to get it back.'); return r.text(); }).then(t => t.replace(/^---\n[\s\S]*?\n---\n/, '').trim()).catch(e => { guide = null; throw e; });
export const withFormat = (text, format) => `${text.trim()}\n\n---\n\n${format}`;
const RULE = 'Give the page or section for every claim from the paper. If you can\'t find something in it, say so and don\'t guess.';
const cite = p => `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + authors(p.meta.authors) : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}${p.meta.arxiv ? ', arXiv:' + p.meta.arxiv : p.meta.doi ? ', doi:' + p.meta.doi : ''}`;

// {papers} becomes the chosen papers, {library} a list of the others, {result} what was typed for it, {title} the paper's own.
const LIMITS = { none: [0, 0], one: [1, 1], several: [2, 8] };
const BUILT_IN = [
  { id: 'summary', icon: 'papers', title: 'Summarise a paper', when: 'What it says, how it was tested, and what you need to know before reading it.', papers: 'one', note: true,
    text: `Summarise this paper for me: {papers}.\n\nCover the main idea, how it works with its key equation, how it was tested with the main numbers, and the limits the authors state. Leave your own criticism out. ${RULE} ${STRAIGHT}\n\nPut what I need to know first in prereqs, at most five topics, most basic first. End Key points with one line for each: what it is, and where the paper relies on it. If one of the papers in my library explains it, name that paper.\n\n{library}\n\nWrite it as a research note (note: paper). ${NOTE}` },
  { id: 'compare', icon: 'compare', title: 'Compare papers', when: 'Two or more on the same problem, side by side in one table.', papers: 'several', note: true,
    text: `Compare these papers:\n\n{papers}\n\nUnder Key points, make one table with a row for each paper and columns for the problem, method, hardware or data used, main result with its numbers, and main limit. Below it, say where they agree, where they disagree, and which results can't be compared directly and why. ${RULE} ${STRAIGHT}\n\nWrite it as a research note (note: detour, title: How do these papers compare?). ${NOTE}` },
  { id: 'check', icon: 'check', title: 'Review a paper', when: 'Whether its claims hold up, before you rely on it or review it for others.', papers: 'one', note: true,
    text: `Review this paper critically: {papers}.\n\nI don't need a summary. Check its assumptions, whether the experiments support each main claim, missing baselines or ablations, and what I'd need to reproduce the main result. Keep limits the authors state apart from ones you infer. Say what is solid too. ${RULE} ${STRAIGHT}\n\nWrite it as a research note (note: paper). ${NOTE}` },
  { id: 'script', icon: 'code', title: 'Write a script', when: 'Python that reproduces one of a paper\'s results, and says where its data came from.', papers: 'one', note: false,
    text: `Write a Python script that reproduces one result from {papers}.

The result: {result}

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
Paper: {title}
Page: the page number in the PDF
Data from: authors, tables or simulation, with the page or address
Guesses: each setting you had to guess, or none
What should come out: what the paper reports
What came out:
"""

Give me the script as one .py file to download, named after the result, such as fig_5_coverage.py. If you can't make files, give the whole script in one code block and tell me that name. After it, list in a few lines what it can't reproduce and which guesses matter most. ${STRAIGHT}` },
  { id: 'chat', icon: 'chat', title: 'Save a chat as a note', when: 'Keeps what you worked out with an AI. Paste it at the end of that chat.', papers: 'none', note: true,
    text: `Turn what we just discussed into one research note. ${NOTE} ${STRAIGHT}` },
];
/** Every skill as the person has it: ours with their changes on top, then their own. */
export const skills = () => {
  const saved = new Map(S.skills.map(x => [x.id, x])), ours = BUILT_IN.map(b => { const x = saved.get(b.id); saved.delete(b.id); return x ? { ...b, ...(x.text ? { title: x.title, when: x.when, papers: x.papers, note: x.note, text: x.text, edited: true } : {}), hidden: x.hidden } : b; });
  return [...ours, ...[...saved.values()].filter(x => x.text).map(x => ({ ...x, icon: 'chat', own: true }))].map(x => ({ ...x, min: LIMITS[x.papers][0], max: LIMITS[x.papers][1] }));
};
const skill = id => skills().find(s => s.id === id);
const fill = (s, ps, result) => {
  const others = S.papers.filter(p => !ps.includes(p)).slice(0, 80), list = ps.length > 1 ? ps.map((p, i) => `${i + 1}. ${cite(p)}`).join('\n') : ps[0] ? cite(ps[0]) : '';
  let t = s.text; if (list && !t.includes('{papers}')) t += `\n\n${ps.length > 1 ? 'The papers' : 'The paper'}:\n{papers}`; if (s.note && !/note format/i.test(t)) t += `\n\nWrite the answer as a research note. ${NOTE}`;
  const put = { papers: list, library: others.length ? `My library:\n${others.map(p => `- ${p.meta.title}${p.meta.year ? ' (' + p.meta.year + ')' : ''}`).join('\n')}` : '', title: String(ps[0]?.meta.title || '').replace(/["\\]+/g, "'"), key: ps[0]?.id || '',
    result: result || 'pick the main one that can honestly be reproduced, and tell me in one line why you chose it.' };
  return t.replace(/\{(papers|library|title|key|result)\}/g, (_, k) => put[k]).replace(/\n{3,}/g, '\n\n').trim();
};

/** A button that opens the list of skills for one paper. */
export const promptMenu = () => { const l = skills().filter(s => s.max && !s.hidden); return l.length ? menu('Ask AI', l.map(s => `<button data-skill="${s.id}">${esc(s.title)}</button>`).join('')) : ''; };
export const wirePrompts = (el, keys) => $$('[data-skill]', el).forEach(b => b.addEventListener('click', () => askAI(b.dataset.skill, keys)));

export const askAI = guard(async (id, keys = []) => {
  const s = skill(id), format = s.note ? await noteFormat() : '';
  if (!s.max) return copy(format ? withFormat(fill(s, []), format) : fill(s, []), format ? 'Copied. Paste it into your AI chat, then bring the note back with v.' : 'Copied. Paste it into an AI chat.');
  const script = s.id === 'script', result = s.text.includes('{result}'), many = s.max > 1; let on = keys.filter(k => S.paper.has(k)).slice(0, s.max), mine = '';
  const d = dialog(s.title, `<label class="f" for="cf" style="margin-top:0">${many ? `Papers, ${s.min} to ${s.max}` : 'Paper'}</label><div id="con"></div>
    <input class="inp" id="cf" type="search" placeholder="Find a paper" style="width:100%" autocomplete="off"><div id="cl" style="max-height:190px;overflow:auto"></div>
    ${result ? '<label class="f" for="cr">Result to reproduce, if you have one in mind</label><input class="inp" id="cr" placeholder="Fig. 5, coverage over time, p. 7" style="width:100%" autocomplete="off">' : ''}
    <label class="f" for="ct">Message</label><textarea class="big" id="ct" style="min-height:190px"></textarea>${format ? `<details class="fmt"><summary>The research-note format is added when you copy</summary><pre>${esc(format)}</pre></details>` : ''}<div id="cp"></div>`,
  `<button class="btn pri" id="cc">Copy message</button>`);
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
    if (!ta.value || ta.value === mine) ta.value = mine = ok ? fill(s, papers(), $('#cr', d)?.value.trim()) : '';
    ta.placeholder = many ? `Choose at least ${s.min} papers and the message appears here.` : 'Choose a paper and the message appears here.'; $('#cc', d).disabled = !ok;
    $('#cp', d).innerHTML = ok ? `<p class="sub" style="margin:10px 0 0">${pdfs.length ? `Attach ${pdfs.length > 1 ? 'these PDFs' : 'the PDF'} in the chat, so the AI reads the paper itself:` : 'You have no PDF for this, so the AI may only find the abstract.'}</p>${pdfs.map(p => `<div class="row" style="font-size:14px"><span class="grow">${esc(p.meta.title)}</span><a class="btn sm" href="/pdf/${encodeURIComponent(p.id)}" download="${p.id}.pdf">Download</a></div>`).join('')}${pdfs.length && pdfs.length < on.length ? `<p class="sub">${plural(on.length - pdfs.length, 'paper')} here ${on.length - pdfs.length > 1 ? 'have' : 'has'} no PDF yet.</p>` : ''}${script ? '<p class="sub" style="margin:8px 0 0">If you have the authors\' code or data, attach that too. Then save the script it writes as a .py file and drop it on the Code page.</p>' : ''}` : '';
    list();
  };
  $('#cf', d).addEventListener('input', list); $('#cr', d)?.addEventListener('input', draw);
  $('#cc', d).addEventListener('click', () => !format ? copy($('#ct', d).value.trim(), script ? 'Copied. Paste it into an AI chat, then add the script to Resources, under Code.' : 'Copied. Paste it into an AI chat.') : copy(withFormat($('#ct', d).value, format), 'Copied. Paste it into an AI chat, then bring the note back with v.'));
  draw(); (on.length >= s.min ? $('#cc', d) : $('#cf', d)).focus();
});

/** Write a new prompt, or change one. */
function editSkill(s) {
  const now = s || { title: '', when: '', papers: 'one', note: true, text: '' };
  const d = dialog(s ? 'Edit prompt' : 'New prompt', `<div class="form"><label for="kt">Name</label><input id="kt" maxlength="80" placeholder="Explain it simply" autocomplete="off"><label for="kw">When to use it</label><input id="kw" maxlength="200" placeholder="Optional" autocomplete="off">
    <label for="kp">Papers</label><select id="kp"><option value="one">One paper</option><option value="several">Several papers</option><option value="none">No paper</option></select></div>
    <label class="f" for="kx">Message for the AI</label><textarea class="big" id="kx" style="min-height:210px" placeholder="Explain {papers} to me as if I'm new to the field. Use one everyday example."></textarea>
    <p class="sub" style="margin:6px 0 12px"><code>{papers}</code> is where the papers you choose go. Without it, they're added at the end. <code>{library}</code> lists your other papers.</p>
    <label class="chk"><input type="checkbox" id="kn"> <span>Ask for a research note, so you can bring the answer back here</span></label>`, '<button class="btn pri" id="ks">Save</button>');
  const F = { title: $('#kt', d), when: $('#kw', d), papers: $('#kp', d), text: $('#kx', d) }; for (const k in F) F[k].value = now[k]; $('#kn', d).checked = now.note;
  const changed = () => Object.keys(F).some(k => F[k].value.trim() !== now[k].trim()) || $('#kn', d).checked !== now.note, leave = async () => { if (await discard()) d.close(); };
  d.addEventListener('cancel', e => { if (changed()) { e.preventDefault(); leave(); } }); $('[data-x]', d).addEventListener('click', e => { if (changed()) { e.stopImmediatePropagation(); leave(); } }, true);
  $('#ks', d).addEventListener('click', guard(async () => { for (const [k, t] of [['title', 'Give the prompt a name first.'], ['text', 'Write the message for the AI first.']]) if (!F[k].value.trim()) { F[k].focus(); return toast(t); }
    await api('skill', { id: s?.id || '', title: F.title.value, when: F.when.value, papers: F.papers.value, note: $('#kn', d).checked, text: F.text.value }, 'PUT'); d.close(); await again('Saved'); }));
  F[s ? 'text' : 'title'].focus();
}
const again = async said => { await refresh(); if (location.hash.startsWith('#/prompts')) viewPrompts(); toast(said); };

export function viewPrompts() {
  const all = skills(), shown = all.filter(s => !s.hidden), hidden = all.filter(s => s.hidden), say = { none: 'Copy message', one: 'Choose a paper', several: 'Choose papers' };
  const more = s => menu(ICON.more, `<button data-ed="${s.id}">Edit</button><button data-hide="${s.id}">Hide</button>${s.edited ? `<button data-back="${s.id}">Go back to the original</button>` : ''}${s.own ? `<button data-del="${s.id}" class="danger">Delete</button>` : ''}`, 'right');
  const el = setMain(`${sharedHead('prompts', '<button class="btn pri" id="knew">New prompt</button>', 'Pick what you need and copy a message that already names your papers. Paste it into any AI chat, then bring what it writes back here.')}
    <div class="skills">${shown.map(s => `<div class="card"><h2>${ICON[s.icon]}<span>${esc(s.title)}</span></h2>${more(s)}<p class="sub">${esc(s.when)}</p><button class="btn" data-skill="${s.id}" aria-label="${esc(s.title)}: ${say[s.papers].toLowerCase()}">${say[s.papers]}</button></div>`).join('')}</div>${shown.length ? '' : '<p class="sub">Every prompt is hidden.</p>'}
    ${hidden.length ? `<details class="hid"><summary>Hidden (${hidden.length})</summary><div class="card">${hidden.map(s => `<div class="row"><b class="grow">${esc(s.title)}</b><button class="btn sm" data-show="${s.id}" aria-label="Show ${esc(s.title)}">Show</button></div>`).join('')}</div></details>` : ''}
    <p class="sub" style="max-width:72ch">Stuck on one passage? Select it in the paper and ask. The question's page has its own message, with the passage in it.<br>Each message carries its own instructions, so it works in any AI chat.</p>`);
  wirePrompts(el, []); $$('.skills .menu summary', el).forEach(m => m.setAttribute('aria-label', 'More for ' + $('h2', m.closest('.card')).textContent));
  noteFormat().catch(() => {});  // ready before the click, so copying works in every browser
  const on = (k, f) => $$(`[data-${k}]`, el).forEach(b => b.addEventListener('click', guard(() => f(b.dataset[k])))), name = id => `“${skill(id).title}”`;
  $('#knew').addEventListener('click', () => editSkill()); on('ed', id => editSkill(skill(id)));
  on('hide', async id => { await api('skill/hide', { id, hidden: true }, 'PUT'); await again('Hidden. It\'s at the bottom of this page if you want it back.'); });
  on('show', async id => { await api('skill/hide', { id, hidden: false }, 'PUT'); await again('Shown again'); });
  on('back', async id => { if (await sure(`Go back to the original ${name(id)}?`, 'You can still get your version back from the .trash folder.', 'Go back')) { await api('item?kind=skill&id=' + id, undefined, 'DELETE'); await again('Back to the original'); } });
  on('del', async id => { if (await sure(`Delete ${name(id)}?`, 'You can still get it back from the .trash folder.', 'Delete')) { await api('item?kind=skill&id=' + id, undefined, 'DELETE'); await again('Deleted'); } });
}
