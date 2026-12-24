// The Claude skills menu: messages to copy into a Claude chat, filled in with
// the chosen papers. Each one ends with the
// research-note skill, so it works in any chat, whether or not the skill is saved there.
import { $, $$, S, ICON, authors, copy, dialog, esc, guard, menu, plural, setMain } from './ui.js';

const NOTE = 'Follow the note format below.';
let guide;
/** The research-note skill's instructions, without the header that only Claude's own skill list needs. */
export const noteFormat = () => guide ||= fetch('skills/research-note/SKILL.md').then(r => { if (!r.ok) throw new Error('The note format is missing. Run git pull to get it back.'); return r.text(); }).then(t => t.replace(/^---\n[\s\S]*?\n---\n/, '').trim()).catch(e => { guide = null; throw e; });
export const withFormat = (text, format) => `${text.trim()}\n\n---\n\n${format}`;
const CHAT = 'Turn what we just discussed into one research note. Follow the note format below.';
const RULE = 'Give the page or section for every claim from the paper. If you can\'t find something in it, say so and don\'t guess.';
const cite = p => `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + authors(p.meta.authors) : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}${p.meta.arxiv ? ', arXiv:' + p.meta.arxiv : p.meta.doi ? ', doi:' + p.meta.doi : ''}`;
const known = () => S.tags.filter(t => t.known).map(t => t.title);

export const SKILLS = [
  { id: 'summary', icon: 'papers', title: 'Summarise a paper', when: 'You want the main idea, method, evidence and limits in one note.', min: 1, max: 1,
    text: ([p]) => `Summarise this paper for me: ${cite(p)}.\n\nCover the main idea, how it works with its key equation, how it was tested with the main numbers, and its limits. ${RULE}\n\nWrite it as a research note (note: paper). ${NOTE}` },
  { id: 'compare', icon: 'compare', title: 'Compare papers', when: 'Several papers tackle the same problem and you want them side by side.', min: 2, max: 8,
    text: ps => `Compare these ${ps.length} papers:\n\n${ps.map((p, i) => `${i + 1}. ${cite(p)}`).join('\n')}\n\nUnder Key points, make one table with a row for each paper and columns for the problem, method, hardware or data used, main result with its numbers, and main limit. Below it, say where they agree, where they disagree, and which results can't be compared directly and why. ${RULE}\n\nWrite it as a research note (note: detour, title: How do these papers compare?). ${NOTE}` },
  { id: 'first', icon: 'tags', title: 'Find what to know first', when: 'A paper assumes background you may not have.', min: 1, max: 1,
    text: ([p]) => { const k = known(), have = S.papers.filter(x => x.id !== p.id).slice(0, 80); return `What do I need to know before I read ${cite(p)}?\n\nUnder Key points, list at most five topics, most basic first. For each, say in one or two sentences what it is and where the paper relies on it.${k.length ? ` I already know: ${k.join(', ')}.` : ''} ${RULE}\n${have.length ? `\nThese papers are already in my library. If one of them explains a topic, name it:\n${have.map(x => `- ${x.meta.title}${x.meta.year ? ' (' + x.meta.year + ')' : ''}`).join('\n')}\n` : ''}\nWrite it as a research note (note: paper) and put the topics in prereqs. ${NOTE}`; } },
  { id: 'check', icon: 'check', title: 'Check a paper\'s weak points', when: 'You\'re reviewing a paper, or deciding whether to build on it.', min: 1, max: 1,
    text: ([p]) => `Review this paper critically: ${cite(p)}.\n\nCheck its assumptions, whether the experiments support each main claim, missing baselines or ablations, and what I'd need to reproduce the main result. Keep limits the authors state apart from ones you infer. Say what is solid too. ${RULE}\n\nWrite it as a research note (note: paper). ${NOTE}` },
];
const skill = id => SKILLS.find(s => s.id === id);

/** A button that opens the list of skills for one paper. */
export const claudeMenu = () => menu('Ask Claude', SKILLS.map(s => `<button data-skill="${s.id}">${esc(s.title)}</button>`).join(''));
export const wireClaude = (el, keys) => $$('[data-skill]', el).forEach(b => b.addEventListener('click', () => askClaude(b.dataset.skill, keys)));

export const askClaude = guard(async (id, keys = []) => {
  const format = await noteFormat();
  const s = skill(id), many = s.max > 1; let on = keys.filter(k => S.paper.has(k)).slice(0, s.max), mine = '';
  const d = dialog(s.title, `<label class="f" for="cf" style="margin-top:0">${many ? `Papers to compare, ${s.min} to ${s.max}` : 'Paper'}</label><div id="con"></div>
    <input class="inp" id="cf" type="search" placeholder="Find a paper" style="width:100%" autocomplete="off"><div id="cl" style="max-height:190px;overflow:auto"></div>
    <label class="f" for="ct">Message</label><textarea class="big" id="ct" style="min-height:190px"></textarea><details class="fmt"><summary>The research-note format is added when you copy</summary><pre>${esc(format)}</pre></details><div id="cp"></div>`,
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
    if (!ta.value || ta.value === mine) ta.value = mine = ok ? s.text(papers()) : '';
    ta.placeholder = many ? `Choose at least ${s.min} papers and the message appears here.` : 'Choose a paper and the message appears here.'; $('#cc', d).disabled = !ok;
    $('#cp', d).innerHTML = ok ? `<p class="sub" style="margin:10px 0 0">${pdfs.length ? `Attach ${pdfs.length > 1 ? 'these PDFs' : 'the PDF'} in the chat, so Claude reads the paper itself:` : 'You have no PDF for this, so Claude may only find the abstract.'}</p>${pdfs.map(p => `<div class="row" style="font-size:14px"><span class="grow">${esc(p.meta.title)}</span><a class="btn sm" href="/pdf/${encodeURIComponent(p.id)}" download="${p.id}.pdf">Download</a></div>`).join('')}${pdfs.length && pdfs.length < on.length ? `<p class="sub">${plural(on.length - pdfs.length, 'paper')} here ${on.length - pdfs.length > 1 ? 'have' : 'has'} no PDF yet.</p>` : ''}` : '';
    list();
  };
  $('#cf', d).addEventListener('input', list);
  $('#cc', d).addEventListener('click', () => copy(withFormat($('#ct', d).value, format), 'Copied. Paste it into a Claude chat, then bring the note back with v.'));
  draw(); (on.length >= s.min ? $('#cc', d) : $('#cf', d)).focus();
});

export function viewClaude() {
  const el = setMain(`<h1>Claude skills</h1><p class="lede">Pick what you need and copy a message that already names your papers. Paste it into any Claude chat, then bring the note back here.</p>
    <div class="skills">${SKILLS.map(s => `<div class="card"><h2>${ICON[s.icon]}${esc(s.title)}</h2><p class="sub">${esc(s.when)}</p><button class="btn" data-skill="${s.id}" aria-label="${esc(s.title)}: ${s.max > 1 ? 'choose papers' : 'choose a paper'}">${s.max > 1 ? 'Choose papers' : 'Choose a paper'}</button></div>`).join('')}
      <div class="card"><h2>${ICON.claude}Write a research note</h2><p class="sub">You talked something through with Claude and want to keep it. Paste this at the end of that chat.</p><button class="btn" id="rn">Copy message</button></div></div>
    <p class="sub" style="max-width:72ch">Stuck on one passage? Select it in the paper and ask. The question's page has its own message, with the passage in it.<br>Every message includes the research-note format, so it works in any Claude chat.</p>`);
  wireClaude(el, []);
  noteFormat().catch(() => {});  // ready before the click, so copying works in every browser
  $('#rn').addEventListener('click', guard(async () => copy(withFormat(CHAT, await noteFormat()), 'Copied. Paste it at the end of your Claude chat, then bring the note back with v.')));
}
