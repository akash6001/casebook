// Questions: all of them as trees, and one question's page.
import { $, $$, S, ICON, api, askText, chipEditor, tagUrl, menu, dur, esc, guard, ownWords, paperUrl, plural, refresh, setMain, short, toast, today, trash, copy } from './ui.js';
import { activeId, ask, chain, drawTrail, follow, goBack, place, setActive, spotUrl } from './trail.js';
import { noteCard, pasteNote, targetName } from './notes.js';
import { passage } from './reader.js';

const QS = { open: 'Open', answered: 'Answered', dropped: 'Not needed' };
const mark = { open: '?', answered: '✓', dropped: '–' };
/** Questions as an indented tree. A question whose parent isn't in the list starts its own branch. */
export function questionTree(list, withPlace = false) {
  const ids = new Set(list.map(q => q.id)), kids = new Map();
  for (const q of list) { const k = ids.has(q.parent) && !loops(q) ? q.parent : ''; kids.set(k, [...(kids.get(k) || []), q]); }
  const draw = (k, seen) => `<ul class="tree">${(kids.get(k) || []).sort((a, b) => a.page - b.page || a.y - b.y || a.created.localeCompare(b.created)).map(q => `<li><div class="qrow ${q.status}"><span class="mk" title="${q.status}">${mark[q.status]}</span><div><a class="t" href="#/question/${q.id}">${esc(q.title)}</a>
    <span class="sub">${q.page ? `<a href="${spotUrl(q)}">p. ${q.page}</a>` : ''}${withPlace && place(q) && !q.page ? esc(place(q)) : ''}${S.notes.some(n => n.on === 'question:' + q.id) ? ' · Claude note' : ''}${q.answer ? ' · my answer' : ''}</span></div></div>${kids.has(q.id) ? draw(q.id) : ''}</li>`).join('')}</ul>`;
  return kids.has('') ? draw('') : '';
}
const loops = q => { const seen = new Set(); for (let x = q; x; x = S.question.get(x.parent)) { if (seen.has(x.id)) return true; seen.add(x.id); } return false; };

export function viewQuestions(params) {
  const st = params.get('show') || 'open';
  const all = S.questions, n = s => all.filter(q => q.status === s).length;
  // keep answered parents of open questions, so a branch stays readable
  const keep = new Set(); if (st === 'open') for (const q of all.filter(q => q.status === 'open')) chain(q.id).forEach(x => keep.add(x.id));
  const list = st === 'all' ? all : st === 'open' ? all.filter(q => keep.has(q.id)) : all.filter(q => q.status === st);
  const rootOf = q => chain(q.id).find(x => list.includes(x)) || q;
  const by = new Map(); for (const q of list) { const k = rootOf(q).paper || ''; by.set(k, [...(by.get(k) || []), q]); }
  const el = setMain(`<div class="pagehead"><h1>Questions</h1><button class="btn" id="new">Ask a question</button></div><p class="lede">Everything you stopped to ask. An indented question came up while you were looking into the one above it.</p>
    <div class="toolbar"><span class="seg">${[['open', `Open ${n('open')}`], ['answered', `Answered ${n('answered')}`], ['dropped', `Not needed ${n('dropped')}`], ['all', 'All']].map(([k, t]) => `<button data-s="${k}" aria-pressed="${k === st}">${t}</button>`).join('')}</span></div>
    ${[...by].map(([k, l]) => `<div class="card" style="margin-bottom:12px"><h3>${S.paper.has(k) ? `<a href="${paperUrl(k)}" style="text-decoration:none">${esc(S.paper.get(k).meta.title)}</a>` : k ? 'From a paper you removed' : 'Not from a paper'}</h3>${questionTree(l, true)}</div>`).join('') || `<p class="empty">${st === 'open' ? 'No open questions. When a passage stops you, select it and ask.' : 'Nothing here yet.'}</p>`}`);
  $$('[data-s]', el).forEach(b => b.addEventListener('click', () => location.hash = '#/questions?show=' + b.dataset.s));
  $('#new').addEventListener('click', () => ask());
}

export async function viewQuestion(id) {
  const q = S.question.get(id); if (!q) throw new Error('That question isn\'t here any more.');
  drawTrail();
  const p = S.paper.get(q.paper), notes = S.notes.filter(n => n.on === 'question:' + id), kids = S.questions.filter(x => x.parent === id), on = activeId() === id, up = chain(id).slice(0, -1);
  const el = setMain(`<div class="crumb"><a href="#/questions">Questions</a>${up.map(x => ` / <a href="#/question/${x.id}">${esc(x.title)}</a>`).join('')}</div>
    <div class="pagehead" style="margin-bottom:14px"><h1>${esc(q.title)}</h1><span class="pill ${q.status}">${QS[q.status]}</span>${q.status !== 'open' ? '<button class="btn" data-a="open">Open it again</button>' : on ? '' : '<button class="btn" data-a="answered">Mark as answered</button><button class="btn pri" data-a="follow">Look into it now</button>'}
      ${menu(ICON.more, `<button id="sub">Ask a follow-up</button><button id="re">Reword it</button>${q.status === 'open' ? '<button data-a="dropped">Not needed after all</button>' : ''}<button id="del" class="danger">Delete</button>`, 'right')}</div>
    <div class="two"><div>
      ${p ? `<div class="card" style="margin-bottom:14px"><h3>What raised it</h3>${q.quote ? `<div class="origin">${esc(q.quote)}</div>` : ''}${p.hasPdf && q.page ? `<a class="crop" id="crop" href="${spotUrl(q)}" aria-label="Open the paper at this passage"></a>` : ''}<p style="margin:10px 0 0;font-size:14.5px"><a href="${spotUrl(q)}">${esc(p.meta.title)}${q.page ? ', page ' + q.page : ''}</a></p></div>` : ''}
      <div id="own"></div><div id="notes"></div><label class="f">Tags</label><div id="qt"></div></div>
    <div><div class="card"><h3>Find the answer</h3><ol class="steps"><li><b>Look in your papers and notes</b><input class="inp" id="fq" style="width:100%;margin-top:7px" aria-label="Search your papers and notes"><div id="fr" style="margin-top:4px"></div></li>
        <li><b>Or work it out with Claude</b><span class="sub">The prompt includes the question and the passage.</span><div class="toolbar" style="margin:8px 0 0"><button class="btn" id="prompt">Copy a prompt</button><button class="btn" id="paste">Paste Claude's note</button></div></li></ol></div>
      ${kids.length ? `<div class="card" style="margin-top:12px"><h3>What this led to</h3>${questionTree(kids)}</div>` : ''}
      ${q.visited.length ? `<div class="card" style="margin-top:12px"><h3>Papers you opened on the way</h3>${q.visited.map(k => S.paper.get(k)).filter(Boolean).map(x => `<div class="row"><a class="t" href="${paperUrl(x.id)}">${esc(x.meta.title)}</a></div>`).join('')}</div>` : ''}</div></div>`);
  ownWords($('#own'), { title: 'My answer', text: q.answer, hint: 'What you found', ready: true, save: (v, base) => api('question', { id, answer: v, base }, 'PUT') });
  chipEditor($('#qt'), q.tags, { draw: (t, x) => `<span class="pill"><a href="${tagUrl(t)}" style="text-decoration:none">${esc(t)}</a>${x}</span>`, options: S.tags.map(t => t.title), placeholder: 'Add a tag', save: tags => api('question', { id, tags }, 'PUT') });
  if ($('#crop')) passage($('#crop'), q.paper, q.page, q.y).catch(() => $('#crop')?.remove());
  $$('[data-a]', el).forEach(b => b.addEventListener('click', guard(async () => {
    const a = b.dataset.a; if (a === 'follow') { follow(id); return viewQuestion(id); }
    if (a !== 'open' && on) return goBack(id, a);
    await api('question', { id, status: a, date: today() }, 'PUT'); await refresh(); viewQuestion(id);
  })));
  const again = () => viewQuestion(id);
  $('#paste').addEventListener('click', () => pasteNote({ question: id, paper: q.paper, done: again }));
  $('#sub').addEventListener('click', () => { setActive(id); ask({ }); });
  $('#re').addEventListener('click', guard(async () => { const t = await askText('Reword the question', q.title); if (t) { await api('question', { id, title: t.replace(/\s+/g, ' ') }, 'PUT'); await refresh(); again(); } }));
  $('#prompt').addEventListener('click', () => copy(`I'm reading ${p ? `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + p.meta.authors.join('; ') : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}${q.page ? ', page ' + q.page : ''}` : 'about this'} and I'm stuck on this question:\n\n${q.title}\n${q.quote ? `\nThe passage that raised it:\n“${q.quote}”\n` : ''}\nHelp me work it out step by step. When I say I'm done, write a research note (a detour note with this question as its title).`, 'Prompt copied. Paste it into any Claude chat.'));
  $('#del').addEventListener('click', guard(() => trash('question', id, `“${short(q.title)}”`, '#/questions')));
  // look for the question's own words in everything already here
  const stop = new Set('what why how does do did is are was were the a an of in on for to and or this that it with by from here there matter mean means work works use used when which who can could should would they their be'.split(' '));
  const fq = $('#fq'); fq.value = q.title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !stop.has(w)).slice(0, 3).join(' ');
  const find = guard(async () => { const v = fq.value; const r = v.trim() ? (await api('search?q=' + encodeURIComponent(v))).filter(x => !(x.kind === 'question' && x.id === id)).slice(0, 5) : []; if (fq.value === v && $('#fr')) $('#fr').innerHTML = r.map(hit).join('') || '<p class="sub">Nothing found. Try fewer words.</p>'; });
  let t; fq.addEventListener('input', () => { clearTimeout(t); t = setTimeout(find, 300); });
  // too narrow? leave out words from the end until something turns up
  (async () => { const w = fq.value.split(' '); while (w.length > 1 && !(await api('search?q=' + encodeURIComponent(w.join(' ')))).some(x => x.id !== id)) w.pop(); if (fq.isConnected && document.activeElement !== fq) { fq.value = w.join(' '); find(); } })().catch(() => {});
  for (const n of notes) { const b = document.createElement('div'); $('#notes').append(b); await noteCard(b, n.id, { open: true, changed: again }); }
}
export const hitUrl = h => h.kind === 'paper' ? paperUrl(h.id, h.page) : h.kind === 'question' ? '#/question/' + h.id : h.kind === 'tag' ? '#/tag/' + h.id : '#/note/' + h.id;
export const hit = h => {
  const kind = { paper: h.page ? `Paper, page ${h.page}` : 'Paper', note: 'Claude note', question: 'Question', tag: 'Tag' }[h.kind], n = h.kind === 'note' && S.notes.find(n => n.id === h.id), title = n && n.id.startsWith('hub-') ? targetName(n.on) || h.title : h.title;
  return `<div class="row"><div class="grow"><a class="t" href="${hitUrl(h)}">${esc(title)}</a><small>${kind}${h.snippet ? ' · ' + esc(h.snippet) : ''}</small></div></div>`;
};
