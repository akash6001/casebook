// Questions: all of them as trees, and one question's page.
import { $, $$, S, ICON, api, askText, chipEditor, tagUrl, menu, dur, esc, guard, ownWords, paperUrl, plural, refresh, setMain, short, toast, today, trash, copy } from './ui.js';
import { activeId, ask, chain, drawTrail, follow, goBack, listPaper, place, spotUrl } from './trail.js';
import { noteCard, pasteNote, targetName } from './notes.js';
import { termUrl } from './glossary.js';
import { noteFormat, STRAIGHT, withFormat } from './prompts.js';
import { videoUrl } from './videos.js';
import { codeUrl } from './code.js';
import { passage } from './reader.js';
import { addPaper, aiLine, moreOrLess, paperRow } from './related.js';
import { addFollowUp, anchor, family, inOrder, numbers, numbersFor, questionList } from './qbox.js';

const QS = { open: 'Open', answered: 'Answered', dropped: 'Not needed' };
const mark = { open: '?', answered: '✓', dropped: '–' };
/** Questions as an indented tree. A question whose parent isn't in the list starts its own branch.
 *  withPlace: name the paper of each one, unless it's `under`, or the one its parent is about. */
export function questionTree(list, withPlace = false, num = null, under = '') {
  const ids = new Set(list.map(q => q.id)), kids = new Map();
  for (const q of list) { const k = ids.has(q.parent) && !loops(q) ? q.parent : ''; kids.set(k, [...(kids.get(k) || []), q]); }
  const from = q => { const k = ids.has(q.parent) && !loops(q) ? S.question.get(q.parent).paper : under; return withPlace && q.paper !== k && place(q); };
  const draw = k => `<ul class="tree">${(kids.get(k) || []).sort(inOrder).map(q => `<li><div class="qrow ${q.status}"><span class="mk" title="${q.status}">${mark[q.status]}</span>${num ? `<span class="qn">${num.get(q.id) || ''}</span>` : ''}<div><a class="t" href="#/question/${q.id}">${esc(q.title)}</a>
    <span class="sub">${q.page && S.paper.has(q.paper) ? `<a href="${spotUrl(q)}">${from(q) ? esc(place(q)) : 'p. ' + q.page}</a>` : from(q) ? esc(place(q)) : ''}${S.notes.some(n => n.on === 'question:' + q.id) ? ' · AI note' : ''}${q.answer ? ' · what I learned' : ''}</span></div></div>${kids.has(q.id) ? draw(q.id) : ''}</li>`).join('')}</ul>`;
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
    ${[...by].map(([k, l]) => `<div class="card" style="margin-bottom:12px"><h3>${S.paper.has(k) ? `<a href="${paperUrl(k)}" style="text-decoration:none">${esc(S.paper.get(k).meta.title)}</a>` : k ? 'From a paper you removed' : 'Not from a paper'}</h3>${questionTree(l, true, numbers(family(k)), k)}</div>`).join('') || `<div class="card"><h3>${{ open: 'No open questions', answered: 'No answered questions yet', dropped: 'Nothing here', all: 'No questions yet' }[st] || 'Nothing here'}</h3><p class="sub" style="margin:0">When a passage stops you, select it and ask.</p></div>`}`);
  $$('[data-s]', el).forEach(b => b.addEventListener('click', () => location.hash = '#/questions?show=' + b.dataset.s));
  $('#new').addEventListener('click', () => ask());
}

const cut = (s, n) => { s = s.trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + ' …' : s; };
/** What is known about a question so far: the person's own words, or else the first line of its latest AI note. */
const learned = (q, n = 600) => { if (q.answer.trim()) return cut(q.answer, n); const l = S.notes.filter(x => x.on === 'question:' + q.id && x.summary); return l.length ? cut(l.at(-1).summary, n) : ''; };
/** The message for an AI: the question, the ones it came from with what was learned, and the follow-ups asked already. */
function askMessage(q) {
  const cite = p => `“${p.meta.title}”${p.meta.authors?.length ? ' by ' + p.meta.authors.join('; ') : ''}${p.meta.year ? ' (' + p.meta.year + ')' : ''}`, p = S.paper.get(q.paper), up = chain(q.id).slice(0, -1), kids = S.questions.filter(x => x.parent === q.id && x.id !== q.id), known = learned(q, 1500);
  const quote = q.quote || [...up].reverse().find(x => x.quote && x.paper === q.paper && x.page === q.page)?.quote, deep = s => s.replace(/\n/g, '\n   ');
  const parts = [`I'm reading ${p ? cite(p) + (q.page ? ', page ' + q.page : '') : 'about this'} and I'm stuck on this question:\n\n${q.title}`];
  if (quote) parts.push(`The passage that raised it:\n“${quote}”`);
  if (up.length) parts.push(`It's a follow-up. These came before it, the first one first:\n${up.map((x, i) => { const a = learned(x), o = S.paper.get(x.paper); return `${i + 1}. ${x.title}${o && x.paper !== q.paper ? ` (from ${cite(o)})` : ''}\n   ${a ? 'What I have so far: ' + deep(a) : 'Not worked out yet.'}`; }).join('\n')}`);
  if (known) parts.push(`What I have so far on this question:\n${known}`);
  if (kids.length) parts.push(`Follow-ups I've already written down:\n${kids.map(x => { const a = learned(x, 300); return `- ${x.title}${a ? '\n   What I have so far: ' + deep(a) : ''}`; }).join('\n')}`);
  parts.push(`Help me work it out step by step.${up.length || known || kids.length ? ' Build on what I have so far, and tell me if any of it is wrong.' : ''} ${STRAIGHT} When I say I'm done, write a research note (a detour note with this question as its title${up.length ? ` and “${up.at(-1).title}” as its parent` : ''}), following the note format below. Cover what I asked later in the chat too, and put what we didn't finish under Open questions.`);
  return parts.join('\n\n');
}

export async function viewQuestion(id) {
  const q = S.question.get(id); if (!q) throw new Error('That question isn\'t here any more.');
  drawTrail();
  const p = S.paper.get(q.paper), notes = S.notes.filter(n => n.on === 'question:' + id), on = activeId() === id, up = chain(id).slice(0, -1), pic = p?.hasPdf && q.page;
  const el = setMain(`<div class="crumb"><a href="#/questions">Questions</a>${up.map(x => ` / <a href="#/question/${x.id}">${esc(x.title)}</a>`).join('')}</div>
    <div class="pagehead"><h1><span class="qn">${numbersFor(q).get(id) || ''}</span> ${esc(q.title)}</h1><span class="pill ${q.status}">${QS[q.status]}</span>${q.status !== 'open' ? '<button class="btn" data-a="open">Open it again</button>' : on ? '' : '<button class="btn" data-a="answered">Mark as answered</button><button class="btn pri" data-a="follow">Look into it now</button>'}
      ${menu(ICON.more, `<button id="re">Reword it</button>${q.tags.length ? '' : '<button id="tg">Add a tag</button>'}${q.status === 'open' ? '<button data-a="dropped">Not needed after all</button>' : ''}<button id="del" class="danger">Delete</button>`, 'right')}</div>
    <div id="qt"${q.tags.length ? '' : ' hidden'}></div>
    <div class="two" style="margin-top:14px"><div>
      ${p ? `<div class="raised">${pic ? `<a class="crop" id="crop" href="${spotUrl(q)}" aria-label="Open the paper at this passage"></a>` : ''}${q.quote ? `<div class="origin" id="oq"${pic ? ' hidden' : ''}>${esc(q.quote)}</div>` : ''}<p class="sub">Asked in <a href="${spotUrl(q)}">${esc(p.meta.title)}${q.page ? ', page ' + q.page : ''}</a></p></div>` : ''}
      <div id="own"></div><div id="notes"></div>
      <div class="card"><h3>Follow-ups</h3><div id="fu"></div><input class="inp" id="fun" style="width:100%;margin-top:8px" placeholder="Add a follow-up, then Enter" aria-label="Add a follow-up" autocomplete="off"></div></div>
    <div><div class="card answer"><h3>What could help</h3>
        <input class="inp" type="search" id="fq" style="width:100%" aria-label="Words to look for" placeholder="Words to look for"><div id="fh" hidden></div><div id="fr" role="status"></div>
        <div class="part" id="fs"></div>
        <div class="part toolbar"><button class="btn" id="prompt">Copy a message for an AI</button><button class="btn" id="paste">Paste its note</button></div></div>
      <details class="card read" id="read" hidden></details></div></div>`);
  ownWords($('#own'), { at: 'question:' + id, title: 'What I learned', text: q.answer, ready: true, save: (v, base) => api('question', { id, answer: v, base }, 'PUT') });
  chipEditor($('#qt'), q.tags, { draw: (t, x) => `<span class="pill"><a href="${tagUrl(t)}" style="text-decoration:none">${esc(t)}</a>${x}</span>`, options: S.tags.map(t => t.title), placeholder: 'Add a tag', save: tags => api('question', { id, tags }, 'PUT') });
  $('#tg')?.addEventListener('click', () => { $('#qt').hidden = false; $('#qt input').focus(); });
  if (pic) passage($('#crop'), q.paper, q.page, q.y, anchor(q).rects).catch(() => { $('#crop')?.remove(); if ($('#oq')) $('#oq').hidden = false; });
  $$('[data-a]', el).forEach(b => b.addEventListener('click', guard(async () => {
    const a = b.dataset.a; if (a === 'follow') { follow(id); return viewQuestion(id); }
    if (a !== 'open' && on) return goBack(id, a);
    await api('question', { id, status: a, date: today() }, 'PUT'); await refresh(); viewQuestion(id);
  })));
  const again = () => viewQuestion(id);
  $('#paste').addEventListener('click', () => pasteNote({ question: id, paper: q.paper, done: again }));
  const below = () => { const out = new Set([id]); for (let n = 0; n !== out.size;) { n = out.size; for (const x of S.questions) if (out.has(x.parent)) out.add(x.id); } out.delete(id); return S.questions.filter(x => out.has(x.id)); };
  const fl = questionList($('#fu'), { list: below, num: () => numbersFor(S.question.get(id)) });
  // a follow-up saved from a box over the page shows here too
  const fu = $('#fu'), sync = () => { if (!fu.isConnected) return removeEventListener('casebook-state', sync); if (S.question.has(id) && !fl.busy() && !fu.contains(document.activeElement)) fl.draw(); };
  addEventListener('casebook-state', sync);
  $('#fun').addEventListener('keydown', guard(async e => { const v = e.target.value.trim(); if (e.key !== 'Enter' || e.isComposing || !v) return; e.target.value = ''; await addFollowUp(q, v); fl.draw(); }));
  $('#re').addEventListener('click', guard(async () => { const t = await askText('Reword the question', q.title); if (t) { await api('question', { id, title: t.replace(/\s+/g, ' ') }, 'PUT'); await refresh(); again(); } }));
  noteFormat().catch(() => {});
  $('#prompt').addEventListener('click', guard(async () => copy(withFormat(askMessage(S.question.get(id) || q), await noteFormat()), 'Copied. Paste it into any AI chat.')));
  $('#del').addEventListener('click', guard(() => trash('question', id, `“${short(q.title)}”`, '#/questions')));
  readList($('#read'), id);
  for (const n of notes) { const b = document.createElement('div'); $('#notes').append(b); noteCard(b, n.id, { open: true, changed: again, asked: () => fl.draw() }).catch(() => {}); }

  // what is here already
  const fq = $('#fq'), fr = $('#fr'), KEEP = 'casebook.fq.' + id; let t, hints = [];
  const find = guard(async () => {
    const v = fq.value.trim(); sessionStorage.setItem(KEEP, v); online.words(); drawHints();
    if (!v) { fr.innerHTML = ''; return; }
    if (!fr.innerHTML) fr.innerHTML = '<p class="sub">Looking…</p>';  // the first time, every PDF is read
    const r = await api(`helpful?id=${encodeURIComponent(id)}&words=${encodeURIComponent(v)}`); if (fr.isConnected && fq.value.trim() === v) drawHits(fr, r.found, v, id);
  });
  // words worth trying: a click puts one in the box
  const drawHints = () => {
    const h = $('#fh'); if (!h) return;
    const has = fq.value.toLowerCase().split(/\s+/), l = hints.filter(w => !w.toLowerCase().split(/\s+/).every(x => has.includes(x)));
    h.hidden = !l.length; h.innerHTML = l.map(w => `<button class="pill add" data-w="${esc(w)}" aria-label="Look for ${esc(w)}">${esc(w)}</button>`).join('');
    $$('button', h).forEach(b => b.addEventListener('click', () => { fq.value = (fq.value.trim() + ' ' + b.dataset.w).trim(); clearTimeout(t); find(); fq.focus(); }));
  };
  fq.addEventListener('input', () => { clearTimeout(t); if (fq.value.trim()) t = setTimeout(find, 300); else find(); });
  const online = elsewhere($('#fs'), id, () => fq.value.trim()); fq.value = sessionStorage.getItem(KEEP) || ''; find();
  api('helpful?id=' + encodeURIComponent(id)).then(r => { if (fq.isConnected) { hints = r.hints; drawHints(); } }).catch(() => {});
}
/** The papers read while following a question. One that has nothing to do with it can be taken off, with its time. */
function readList(el, id) {
  const gone = new Set();
  const draw = () => {
    const q = S.question.get(id), l = [...new Set([...q.visited, ...gone])].map(k => S.paper.get(k)).filter(Boolean); el.hidden = !l.length;
    el.innerHTML = `<summary><b>Read for this question</b><span class="sub">${l.filter(x => !gone.has(x.id)).length}</span></summary><p class="sub">A paper joins this list when you read it during the detour. Opening one for a moment doesn't count.</p>
      ${l.map(x => gone.has(x.id) ? `<div class="row"><span class="grow sub">Taken off: ${esc(short(x.meta.title, 60))}</span><button class="link" data-put="${esc(x.id)}">Undo</button></div>` : `<div class="row"><div class="grow"><a class="t" href="${paperUrl(x.id)}">${esc(x.meta.title)}</a>${q.spent[x.id] ? `<small>${dur(q.spent[x.id])}</small>` : ''}</div><button class="qx" data-off="${esc(x.id)}" aria-label="Take off the list: ${esc(x.meta.title)}" title="Take off the list">×</button></div>`).join('')}`;
    $$('[data-off]', el).forEach(b => b.addEventListener('click', guard(async () => { gone.add(b.dataset.off); await listPaper(id, b.dataset.off, false); draw(); $(`[data-put="${b.dataset.off}"]`, el)?.focus(); })));
    $$('[data-put]', el).forEach(b => b.addEventListener('click', guard(async () => { gone.delete(b.dataset.put); await listPaper(id, b.dataset.put, true); draw(); })));
  };
  draw(); refresh().then(() => el.isConnected && !gone.size && draw()).catch(() => {});  // with the time from the page before this one
}
const GROUPS = { paper: 'Papers', book: 'Books', video: 'Videos', code: 'Code', mine: 'Notes and answers' }, FEW = 4;
const groupOf = h => h.kind === 'paper' ? S.paper.get(h.id)?.book ? 'book' : 'paper' : GROUPS[h.kind] ? h.kind : 'mine';
/** The best few: the top one of each kind, then whatever is best, in the order they were ranked. */
export function fewest(found, of, n = FEW) {
  const first = found.filter((h, i) => found.findIndex(x => of(x) === of(h)) === i).slice(0, n), pick = new Set(first);
  for (const h of found) if (pick.size < n) pick.add(h);
  return found.filter(h => pick.has(h));
}
function drawHits(el, found, words, id, all = false) {
  // a note about a paper that is here too would only say its title twice
  const has = new Set(found.map(h => h.kind + ':' + h.id)), some = fewest(found.filter(h => h.kind !== 'note' || !has.has(S.notes.find(n => n.id === h.id)?.on)), groupOf), line = h => hitLine(h, words, S.question.get(id)?.paper);
  el.innerHTML = !found.length ? `<p class="sub">Nothing here has these words. Try others.</p>`
    : all ? Object.entries(GROUPS).map(([k, t]) => { const l = found.filter(h => groupOf(h) === k).slice(0, FEW + 1); return l.length ? `<span class="f">${t}</span>${l.map(line).join('')}` : ''; }).join('')
    : some.map(line).join('');
  if (found.length > some.length) moreOrLess(el, all, 'Show more', () => drawHits(el, found, words, id, !all));
}
/** Papers from Semantic Scholar, only when asked for, and searches for the rest. words() is what the person would send. */
function elsewhere(el, id, words) {
  const FIRST = 3; let r = { list: null }, most = FIRST;
  const draw = () => {
    const l = r.list && r.list.filter(x => !x.was), few = r.list && r.used !== r.words;
    el.innerHTML = `${l ? `${l.length ? `<p class="sub">Papers on “${esc(r.used)}”${few ? ', since nothing has all the words' : ''}, from Semantic Scholar.${l.some(x => x.short) ? ' <b class="ai">AI</b> marks its own one-line summary, which can be wrong.' : ''}</p><div class="rel flat">${l.slice(0, most).map((x, i) => paperRow(x, i, { below: aiLine(x.short) })).join('')}</div><div class="tail"></div>` : `<p class="sub">Semantic Scholar found nothing new for “${esc(r.words)}”. Try fewer or other words.</p>`}` : ''}
      <div class="ways"><div class="toolbar"><button class="btn" data-find>${l ? 'Look again' : 'Find new papers'}</button><span class="sub">or search <a data-u="https://www.youtube.com/results?search_query=" target="_blank" rel="noopener noreferrer">YouTube</a> or <a data-u="https://www.google.com/search?tbm=bks&q=" target="_blank" rel="noopener noreferrer">Google Books</a></span></div>
      <p class="sub">Only the words in the box are sent, and only when you click.</p></div>`;
    links();
    if (l?.length > FIRST) moreOrLess($('.tail', el), most > FIRST, `Show ${l.length - FIRST} more`, () => { most = most > FIRST ? FIRST : 20; draw(); return el; });
    $('[data-find]', el).addEventListener('click', guard(async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Looking…';
      try { r = mark(await api('suggested', { id, words: words() })); most = FIRST; } finally { if (el.isConnected) draw(); }
    }));
    $$('[data-add]', el).forEach(b => b.addEventListener('click', guard(async () => {
      const x = l[+b.closest('.row').dataset.i]; b.disabled = true; b.textContent = 'Adding…';
      try { x.have = await addPaper(x); } finally { if (el.isConnected) draw(); }
    })));
  };
  const mark = r => { for (const x of r.list || []) x.was = !!x.have; return r; };  // what they have is in the list above already
  // with an empty box there is nothing to send, so only the papers found before are left
  const links = () => { const v = words(); $$('[data-u]', el).forEach(a => { a.href = a.dataset.u + encodeURIComponent(v); }); $('.ways', el).hidden = !v; el.hidden = !v && !r.list; };
  draw(); api('suggested?id=' + encodeURIComponent(id)).then(x => { if (x.list && el.isConnected && !r.list) { r = mark(x); draw(); } }).catch(() => {});
  return { words: links };
}
const bookOr = h => S.paper.get(h.id)?.book ? 'Book' : 'Paper';
export const hitUrl = (h, words) => h.kind === 'paper' ? paperUrl(h.id, h.page, 0, '', h.page && words ? 'w:' + words : '') : h.kind === 'question' ? '#/question/' + h.id : h.kind === 'tag' ? '#/tag/' + h.id : h.kind === 'term' ? termUrl(h.id) : h.kind === 'video' ? videoUrl(h.id) : h.kind === 'code' ? codeUrl(h.id) : '#/note/' + h.id;
/** A search result in two short lines, with the words found in bold. */
const hitLine = (h, words, here) => {
  const n = h.kind === 'note' && S.notes.find(n => n.id === h.id), title = n && n.id.startsWith('hub-') ? targetName(n.on) || h.title : h.title;
  const ws = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2).map(w => w.replace(/i[sz](e[ds]?|ing|ations?)$/, 'i').replace(/(?<=.{4})(ations?|ments?|ings?|e[sd]?|s)$/, '')), s = (h.snippet || '').replace(/^…\s*/, '');
  const at = Math.min(...ws.map(w => s.toLowerCase().indexOf(w)).filter(i => i >= 0), s.length), from = at > 24 && at < s.length ? s.indexOf(' ', at - 24) + 1 : 0;
  const line = s.slice(from).split(/(\s+)/).map(x => ws.some(w => x.toLowerCase().includes(w)) ? `<b>${esc(x)}</b>` : esc(x)).join('');
  return `<a class="hitline" href="${hitUrl(h, words)}" title="${esc(title)}"><span>${esc(title)}</span><small>${h.kind === 'paper' ? (h.id === here ? 'This paper' : bookOr(h)) + (h.page ? `, p. ${h.page}` : '') : { note: 'AI note', question: 'Question', tag: 'Tag', term: 'Term', video: 'Video', code: 'Code' }[h.kind]}${line ? ' · ' + (from ? '…' : '') + line : ''}</small></a>`;
};
export const hit = (h, words) => {
  const kind = { paper: bookOr(h) + (h.page ? `, page ${h.page}` : ''), note: 'AI note', question: 'Question', tag: 'Tag', term: 'Term', video: 'Video', code: 'Code' }[h.kind], n = h.kind === 'note' && S.notes.find(n => n.id === h.id), title = n && n.id.startsWith('hub-') ? targetName(n.on) || h.title : h.title;
  return `<div class="row"><div class="grow"><a class="t" href="${hitUrl(h, words)}">${esc(title)}</a><small>${kind}${h.snippet ? ' · ' + esc(h.snippet) : ''}</small></div></div>`;
};
