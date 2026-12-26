// Questions: all of them as trees, and one question's page.
import { $, $$, S, ICON, api, askText, chipEditor, tagUrl, menu, dur, esc, guard, ownWords, paperUrl, plural, refresh, setMain, short, toast, today, trash, copy } from './ui.js';
import { activeId, ask, chain, drawTrail, follow, goBack, place, spotUrl } from './trail.js';
import { noteCard, pasteNote, targetName } from './notes.js';
import { termUrl } from './glossary.js';
import { noteFormat, withFormat } from './prompts.js';
import { videoUrl } from './videos.js';
import { codeUrl } from './code.js';
import { passage } from './reader.js';
import { addFollowUp, family, inOrder, numbers, numbersFor, questionList } from './qbox.js';

const QS = { open: 'Open', answered: 'Answered', dropped: 'Not needed' };
const mark = { open: '?', answered: '✓', dropped: '–' };
/** Questions as an indented tree. A question whose parent isn't in the list starts its own branch. */
export function questionTree(list, withPlace = false, num = null) {
  const ids = new Set(list.map(q => q.id)), kids = new Map();
  for (const q of list) { const k = ids.has(q.parent) && !loops(q) ? q.parent : ''; kids.set(k, [...(kids.get(k) || []), q]); }
  const draw = (k, seen) => `<ul class="tree">${(kids.get(k) || []).sort(inOrder).map(q => `<li><div class="qrow ${q.status}"><span class="mk" title="${q.status}">${mark[q.status]}</span>${num ? `<span class="qn">${num.get(q.id) || ''}</span>` : ''}<div><a class="t" href="#/question/${q.id}">${esc(q.title)}</a>
    <span class="sub">${q.page ? `<a href="${spotUrl(q)}">p. ${q.page}</a>` : ''}${withPlace && place(q) && !q.page ? esc(place(q)) : ''}${S.notes.some(n => n.on === 'question:' + q.id) ? ' · AI note' : ''}${q.answer ? ' · what I learned' : ''}</span></div></div>${kids.has(q.id) ? draw(q.id) : ''}</li>`).join('')}</ul>`;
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
  const el = setMain(`<div class="pagehead"><h1>Questions</h1><button class="btn pri" id="new">Ask a question</button></div><p class="lede">Questions you ask while reading. Follow-ups sit under the question they came from.</p>
    <div class="toolbar"><span class="seg">${[['open', `Open ${n('open')}`], ['answered', `Answered ${n('answered')}`], ['dropped', `Not needed ${n('dropped')}`], ['all', 'All']].map(([k, t]) => `<button data-s="${k}" aria-pressed="${k === st}">${t}</button>`).join('')}</span></div>
    ${[...by].map(([k, l]) => `<div class="card" style="margin-bottom:12px"><h3>${S.paper.has(k) ? `<a href="${paperUrl(k)}" style="text-decoration:none">${esc(S.paper.get(k).meta.title)}</a>` : k ? 'From a paper you removed' : 'Not from a paper'}</h3>${questionTree(l, true, numbers(family(k)))}</div>`).join('') || `<div class="card"><h3>${{ open: 'No open questions', answered: 'No answered questions yet', dropped: 'Nothing here', all: 'No questions yet' }[st] || 'Nothing here'}</h3><p class="sub" style="margin:0">When a passage stops you, select it and ask.</p></div>`}`);
  $$('[data-s]', el).forEach(b => b.addEventListener('click', () => location.hash = '#/questions?show=' + b.dataset.s));
  $('#new').addEventListener('click', () => ask());
}

export async function viewQuestion(id) {
  const q = S.question.get(id); if (!q) throw new Error('That question isn\'t here any more.');
  drawTrail();
  const p = S.paper.get(q.paper), notes = S.notes.filter(n => n.on === 'question:' + id), on = activeId() === id, up = chain(id).slice(0, -1);
  const el = setMain(`<div class="crumb"><a href="#/questions">Questions</a>${up.map(x => ` / <a href="#/question/${x.id}">${esc(x.title)}</a>`).join('')}</div>
    <div class="pagehead" style="margin-bottom:14px"><h1><span class="qn">${numbersFor(q).get(id) || ''}</span> ${esc(q.title)}</h1><span class="pill ${q.status}">${QS[q.status]}</span>${q.status !== 'open' ? '<button class="btn" data-a="open">Open it again</button>' : on ? '' : '<button class="btn" data-a="answered">Mark as answered</button><button class="btn pri" data-a="follow">Look into it now</button>'}
      ${menu(ICON.more, `<button id="re">Reword it</button>${q.status === 'open' ? '<button data-a="dropped">Not needed after all</button>' : ''}<button id="del" class="danger">Delete</button>`, 'right')}</div>
    <div class="two"><div>
      ${p ? `<div class="card" style="margin-bottom:14px"><h3>What raised it</h3>${q.quote ? `<div class="origin">${esc(q.quote)}</div>` : ''}${p.hasPdf && q.page ? `<a class="crop" id="crop" href="${spotUrl(q)}" aria-label="Open the paper at this passage"></a>` : ''}<p style="margin:10px 0 0;font-size:14.5px"><a href="${spotUrl(q)}">${esc(p.meta.title)}${q.page ? ', page ' + q.page : ''}</a></p></div>` : ''}
      <div id="own"></div><div id="notes"></div><label class="f">Tags</label><div id="qt"></div></div>
    <div><div class="card answer"><h3>Look it up</h3>
        <label class="f" for="fq">In your papers and notes</label><input class="inp" type="search" id="fq" style="width:100%"><div id="fr"></div>
        <span class="f">With AI</span><div class="toolbar" style="margin:0"><button class="btn" id="prompt">Copy a message</button><button class="btn" id="paste">Paste the AI's note</button></div></div>
      <div class="card" style="margin-top:12px"><h3>Follow-ups</h3><div id="fu"></div><input class="inp" id="fun" style="width:100%;margin-top:8px" placeholder="Add a follow-up, then Enter" aria-label="Add a follow-up" autocomplete="off"></div>
      ${q.visited.length ? `<div class="card" style="margin-top:12px"><h3>Papers you opened on the way</h3>${q.visited.map(k => S.paper.get(k)).filter(Boolean).map(x => `<div class="row"><a class="t" href="${paperUrl(x.id)}">${esc(x.meta.title)}</a></div>`).join('')}</div>` : ''}</div></div>`);
  ownWords($('#own'), { title: 'What I learned', text: q.answer, ready: true, save: (v, base) => api('question', { id, answer: v, base }, 'PUT') });
  chipEditor($('#qt'), q.tags, { draw: (t, x) => `<span class="pill"><a href="${tagUrl(t)}" style="text-decoration:none">${esc(t)}</a>${x}</span>`, options: S.tags.map(t => t.title), placeholder: 'Add a tag', save: tags => api('question', { id, tags }, 'PUT') });
  if ($('#crop')) passage($('#crop'), q.paper, q.page, q.y).catch(() => $('#crop')?.remove());
  $$('[data-a]', el).forEach(b => b.addEventListener('click', guard(async () => {
    const a = b.dataset.a; if (a === 'follow') { follow(id); return viewQuestion(id); }
    if (a !== 'open' && on) return goBack(id, a);
    await api('question', { id, status: a, date: today() }, 'PUT'); await refresh(); viewQuestion(id);
  })));
  const again = () => viewQuestion(id);
  $('#paste').addEventListener('click', () => pasteNote({ question: id, paper: q.paper, done: again }));
  const below = () => { const out = new Set([id]); for (let n = 0; n !== out.size;) { n = out.size; for (const x of S.questions) if (out.has(x.parent)) out.add(x.id); } out.delete(id); return S.questions.filter(x => out.has(x.id)); };
  const fl = questionList($('#fu'), { list: below, num: () => numbersFor(S.question.get(id)) });
  $('#fun').addEventListener('keydown', guard(async e => { const v = e.target.value.trim(); if (e.key !== 'Enter' || e.isComposing || !v) return; e.target.value = ''; await addFollowUp(q, v); fl.draw(); }));
  $('#re').addEventListener('click', guard(async () => { const t = await askText('Reword the question', q.title); if (t) { await api('question', { id, title: t.replace(/\s+/g, ' ') }, 'PUT'); await refresh(); again(); } }));
  noteFormat().catch(() => {});
  $('#prompt').addEventListener('click', guard(async () => copy(withFormat(`I'm reading ${p ? `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + p.meta.authors.join('; ') : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}${q.page ? ', page ' + q.page : ''}` : 'about this'} and I'm stuck on this question:\n\n${q.title}\n${q.quote ? `\nThe passage that raised it:\n“${q.quote}”\n` : ''}\nHelp me work it out step by step. When I say I'm done, write a research note (a detour note with this question as its title), following the note format below.`, await noteFormat()), 'Copied. Paste it into any AI chat.')));
  $('#del').addEventListener('click', guard(() => trash('question', id, `“${short(q.title)}”`, '#/questions')));
  // look for the question's own words, and a short quoted passage's, in everything already here
  const stop = new Set('what why how does do did is are was were the a an of in on for to and or this that it with by from here there matter mean means work works use used when which who can could should would they their be about any between same different difference better best more most than then into like exactly actually called need needs happen happens one two using paper system'.split(' '));
  const content = s => [...new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !stop.has(w)))];
  const look = async s => (await api('search?q=' + encodeURIComponent(s))).filter(x => !(x.kind === 'question' && x.id === id));
  const fq = $('#fq'); let all = false; $('#fr').innerHTML = '<p class="sub">Looking…</p>';
  const find = guard(async () => {
    const v = fq.value, r = v.trim() ? await look(v) : [], el = $('#fr'); if (fq.value !== v || !el) return;
    el.innerHTML = r.slice(0, all ? 12 : 3).map(h => hitLine(h, v)).join('') + (r.length > 3 && !all ? `<button class="btn sm" id="fmore">Show ${Math.min(r.length, 12) - 3} more</button>` : '') || (v.trim() ? '<p class="sub">Nothing found. Try fewer words.</p>' : '<p class="sub">Type a word or two to look for.</p>');
    $('#fmore')?.addEventListener('click', () => { all = true; find(); });
  });
  let t; fq.addEventListener('input', () => { clearTimeout(t); all = false; t = setTimeout(find, 300); });
  (async () => {
    const w = await keyWords(content(q.title), q.quote ? content(q.quote) : [], !!q.quote && q.quote.split(/\s+/).length <= 4, async l => (await look(l.join(' '))).length);
    if (fq.isConnected && document.activeElement !== fq && !fq.value) { fq.value = w.join(' '); find(); }
  })().catch(() => {});
  for (const n of notes) { const b = document.createElement('div'); $('#notes').append(b); await noteCard(b, n.id, { open: true, changed: again }); }
}
// too common in papers to be worth looking up on their own
const PLAIN = new Set('only also our has have been were was not but its may can such each per all both many much very over under after before between within without through during while where whose these those they them we you your his her new two three first second high low higher lower large small good show shows shown given based propose proposed present presented approach method methods result results section figure table equation however therefore thus since due able achieve achieves achieved several respectively example including include includes provide provides obtained different'.split(' '));
/** The words to look for first: the question's own, then up to two from the passage that still find something.
 *  count(words) says how many results have all of them. */
export async function keyWords(title, quote, brief, count) {
  let w = [...new Set([...title, ...(brief ? quote : [])])].slice(0, 5);
  // nothing has them all? leave out words nobody uses, then the most common one, until something turns up
  if (w.length > 1 && !await count(w)) {
    const n = new Map(await Promise.all(w.map(async x => [x, await count([x])]))); w = w.filter(x => n.get(x));
    while (w.length > 1 && !await count(w)) { const top = w.reduce((a, b) => n.get(b) > n.get(a) ? b : a); w = w.filter(x => x !== top); }
  }
  const root = x => x.slice(0, 5); let more = brief ? [] : quote.filter(x => !PLAIN.has(x) && !/^\d/.test(x) && !w.some(y => root(y) === root(x))).slice(0, 10);
  for (let i = 0; i < 2 && more.length && w.length < 4; i++) {
    const n = await Promise.all(more.map(x => count([...w, x]))), ok = more.map((x, k) => [x, n[k]]).filter(x => x[1] >= 3).sort((a, b) => a[1] - b[1]);
    if (!ok.length) { if (!w.length && Math.max(...n) > 0) w = [more[n.indexOf(Math.max(...n))]]; break; }
    w.push(ok[0][0]); more = more.filter(x => x !== ok[0][0]);  // the most telling one that isn't a dead end
  }
  return w;
}
const bookOr = h => S.paper.get(h.id)?.book ? 'Book' : 'Paper';
export const hitUrl = h => h.kind === 'paper' ? paperUrl(h.id, h.page) : h.kind === 'question' ? '#/question/' + h.id : h.kind === 'tag' ? '#/tag/' + h.id : h.kind === 'term' ? termUrl(h.id) : h.kind === 'video' ? videoUrl(h.id) : h.kind === 'code' ? codeUrl(h.id) : '#/note/' + h.id;
/** A search result in two short lines, with the words found in bold. */
const hitLine = (h, words) => {
  const n = h.kind === 'note' && S.notes.find(n => n.id === h.id), title = n && n.id.startsWith('hub-') ? targetName(n.on) || h.title : h.title;
  const ws = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2).map(w => w.replace(/i[sz](e[ds]?|ing|ations?)$/, 'i')), s = (h.snippet || '').replace(/^…\s*/, '');
  const at = Math.min(...ws.map(w => s.toLowerCase().indexOf(w)).filter(i => i >= 0), s.length), from = at > 24 && at < s.length ? s.indexOf(' ', at - 24) + 1 : 0;
  const line = s.slice(from).split(/(\s+)/).map(x => ws.some(w => x.toLowerCase().includes(w)) ? `<b>${esc(x)}</b>` : esc(x)).join('');
  return `<a class="hitline" href="${hitUrl(h)}" title="${esc(title)}"><span>${esc(title)}</span><small>${h.kind === 'paper' ? h.page ? `p. ${h.page}` : bookOr(h) : { note: 'AI note', question: 'Question', tag: 'Tag', term: 'Term', video: 'Video', code: 'Code' }[h.kind]}${line ? ' · ' + (from ? '…' : '') + line : ''}</small></a>`;
};
export const hit = h => {
  const kind = { paper: bookOr(h) + (h.page ? `, page ${h.page}` : ''), note: 'AI note', question: 'Question', tag: 'Tag', term: 'Term', video: 'Video', code: 'Code' }[h.kind], n = h.kind === 'note' && S.notes.find(n => n.id === h.id), title = n && n.id.startsWith('hub-') ? targetName(n.on) || h.title : h.title;
  return `<div class="row"><div class="grow"><a class="t" href="${hitUrl(h)}">${esc(title)}</a><small>${kind}${h.snippet ? ' · ' + esc(h.snippet) : ''}</small></div></div>`;
};
