// Questions while reading: a small box over the page to ask one, a pop-up that
// shows one with its answer and follow-ups, and the short list beside the paper.
import { $, $$, S, api, esc, guard, md, plural, refresh, short, sure, toast, today, wireMd } from './ui.js';
import { activeId, follow, spotUrl } from './trail.js';
import { byPlace } from './columns.js';

let box = null, dirty = () => false;
export const closeBox = () => { box?.remove(); box = null; dirty = () => false; };
document.addEventListener('mousedown', e => { if (box && !box.contains(e.target) && !e.target.closest('dialog,.toast') && !dirty()) closeBox(); });
addEventListener('hashchange', closeBox);
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !box || $('dialog[open]')) return; const { back } = box; closeBox(); if (back?.isConnected) back.focus(); });

/** Put the box beside a spot on the screen, inside the window. A spot with a middle gets the box centred on it. */
function open(at, label) {
  const back = document.activeElement; closeBox();
  box = document.createElement('div'); box.className = 'notebox qbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', label); document.body.append(box);
  box.at = at; box.back = back;
  return box;
}
function settle() {
  const { at } = box, w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(innerWidth - w - 8, at.mid ? at.mid - w / 2 : at.left)) + 'px';
  box.style.top = Math.max(8, at.bottom + 8 + h > innerHeight - 8 ? Math.min(at.top - h - 8, innerHeight - h - 8) : at.bottom + 8) + 'px';
}
const onEnter = (input, f) => input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f(e.ctrlKey || e.metaKey); } });
const add = async (title, spot) => { const r = await api('question', { title, ...spot, date: today() }); await refresh(); return r.id; };
/** A follow-up belongs to the same spot as the question it came from. */
const under = q => ({ paper: S.paper.has(q.paper) ? q.paper : '', page: q.page, y: q.y, parent: q.id });
export const addFollowUp = (q, title) => add(title, under(q));
export const samePlace = q => { const p = S.question.get(q.parent); return !!p && p.paper === q.paper && p.page === q.page && Math.abs(p.y - q.y) < .001; };
/** The question whose passage this one is about: itself, or the one it follows up at the same place. */
export const anchor = q => { const seen = new Set(); while (samePlace(q) && !seen.has(q.id)) { seen.add(q.id); q = S.question.get(q.parent); } return q; };
const kidsOf = id => S.questions.filter(q => q.parent === id && q.id !== id).sort(inOrder);
export const setStatus = async (q, status) => { await api('question', { id: q.id, status, date: today() }, 'PUT'); await refresh(); };

/** Type a question right where the passage is. Enter saves it and you keep reading. */
export function askBox(at, spot, { saved, closed } = {}) {
  const up = S.question.get(activeId()), el = open(at, 'Ask a question');
  el.innerHTML = `<input class="inp" id="aq" placeholder="What's your question?" aria-label="Your question" autocomplete="off">
    ${up ? `<label class="chk" id="apl"><input type="checkbox" id="ap" checked><span>Follow-up to “${esc(short(up.title, 50))}”</span></label>` : ''}
    <div class="f2"><span class="sub">Enter to save</span><span style="flex:1"></span><button class="btn sm" data-f>Look into it now</button><button class="btn sm pri" data-k>Save</button></div>`;
  settle(); const input = $('#aq', el); input.focus(); dirty = () => !!input.value.trim();
  const mo = new MutationObserver(() => { if (!el.isConnected) { mo.disconnect(); closed?.(); } }); mo.observe(document.body, { childList: true });
  const go = guard(async now => {
    if (!input.value.trim()) return input.focus();
    const id = await add(input.value, { ...spot, parent: up && $('#ap', el).checked ? up.id : '' }); closeBox();
    if (now) return follow(id); saved?.(id); toast('Question saved');
  });
  onEnter(input, go); $('[data-k]', el).addEventListener('click', () => go(false)); $('[data-f]', el).addEventListener('click', () => go(true));
}

/** One question over the page: its answer, its follow-ups, and a line to add another. */
export function questionBox(id, at) {
  const el = open(at, 'Question');
  const draw = (id, focus) => {
    const q = S.question.get(id); if (!q) return closeBox();
    const up = S.question.get(q.parent), kids = kidsOf(id), notes = S.notes.filter(n => n.on === 'question:' + id).length, num = numbersFor(q);
    el.innerHTML = `${up ? `<button class="qup" data-q="${esc(up.id)}">‹ ${num.get(up.id) || ''} ${esc(short(up.title, 46))}</button>` : ''}
      <div class="qh"><span class="qn">${num.get(q.id) || ''}</span><b>${esc(q.title)}</b><button class="qx" aria-label="Close">×</button></div>
      <div id="qa">${q.answer ? `<div class="md">${md(q.answer)}</div><button class="link" data-w>Edit</button>` : '<button class="link" data-w>Add what you learned</button>'}${notes ? ` · <a class="link" href="#/question/${q.id}">${notes} AI note${notes > 1 ? 's' : ''}</a>` : ''}</div>
      ${kids.length ? `<ul class="qk">${kids.map(k => `<li class="qi ${k.status}">${circle(k)}<span class="qn">${num.get(k.id) || ''}</span><button class="qkt" data-q="${esc(k.id)}">${esc(k.title)}</button></li>`).join('')}</ul>` : ''}
      <input class="inp" id="qf" placeholder="Add a follow-up" aria-label="Add a follow-up" autocomplete="off">
      <div class="f2"><button class="btn sm" data-s>${q.status === 'open' ? 'Mark as answered' : 'Open it again'}</button><button class="btn sm danger" data-del>Delete</button><span style="flex:1"></span>${q.status === 'open' ? '<button class="btn sm" data-f>Look into it now</button>' : `<a class="btn sm" href="#/question/${q.id}">Full page</a>`}</div>`;
    wireMd(el); const fu = $('#qf', el); dirty = () => !!fu.value.trim() || !!$('#qa textarea', el); settle();
    $$('.qk [data-done]', el).forEach(b => b.addEventListener('click', guard(async () => { const k = S.question.get(b.dataset.done); await setStatus(k, k.status === 'open' ? 'answered' : 'open'); draw(id); })));
    $$('[data-q]', el).forEach(b => b.addEventListener('click', () => draw(b.dataset.q)));
    $('.qx', el).addEventListener('click', closeBox); $('[data-f]', el)?.addEventListener('click', () => { closeBox(); follow(id); });
    $('[data-s]', el).addEventListener('click', guard(async () => { await setStatus(q, q.status === 'open' ? 'answered' : 'open'); draw(id); }));
    $('[data-del]', el).addEventListener('click', guard(async () => {
      const also = [q.answer && 'What you learned from it goes too.', kids.length && `Its ${plural(kids.length, 'follow-up')} will stay.`].filter(Boolean).join(' ');
      if (!await sure('Delete this question?', `“${short(q.title, 120)}” ${also ? also + ' ' : ''}You can still get it back from the .trash folder.`, 'Delete')) return;
      await api('item?kind=question&id=' + encodeURIComponent(id), undefined, 'DELETE'); await refresh(); toast('Deleted'); up && S.question.has(up.id) ? draw(up.id) : closeBox();
    }));
    onEnter(fu, guard(async () => { if (!fu.value.trim()) return; await addFollowUp(q, fu.value); draw(id, true); }));
    $('[data-w]', el).addEventListener('click', () => {
      $('#qa', el).innerHTML = '<textarea class="big" aria-label="What you learned"></textarea><div class="f2"><button class="btn sm pri" data-ok>Save</button><button class="btn sm" data-no>Cancel</button></div>'; settle();
      const t = $('textarea', el); t.value = q.answer; t.focus(); $('[data-no]', el).addEventListener('click', () => draw(id));
      const ok = guard(async () => { await api('question', { id, answer: t.value.trim(), base: q.answer }, 'PUT'); await refresh(); draw(id); toast('Saved'); });
      $('[data-ok]', el).addEventListener('click', ok); t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok(); });
    });
    if (focus) fu.focus(); else $('.qx', el).focus({ preventScroll: true });
  };
  draw(id);
}

/** A paper's questions with everything that came out of them, even in other papers. */
export function family(key) {
  const out = new Set(S.questions.filter(q => q.paper === key));
  for (let n = -1; n !== out.size;) { n = out.size; for (const q of S.questions) if (q.parent && [...out].some(x => x.id === q.parent)) out.add(q); }
  return [...out];
}
/** The order questions are listed in: where they sit in the paper, column by column, then when they were asked. */
export const inOrder = (a, b) => byPlace(a, b) || (a.created + a.asked).localeCompare(b.created + b.asked);
/** Each question's number: 1, 2, 3, with follow-ups as 1.1, 1.2. */
export function numbers(list) {
  const ids = new Set(list.map(q => q.id)), out = new Map();
  const go = (parent, pre) => list.filter(q => (ids.has(q.parent) ? q.parent : '') === parent).sort(inOrder).forEach((q, i) => { if (out.has(q.id)) return; out.set(q.id, pre + (i + 1)); go(q.id, pre + (i + 1) + '.'); });
  go('', ''); return out;
}
/** The numbers to show with a question: those of the open paper if it's in there, or else of the paper where it all began. */
export function numbersFor(q) {
  const open = (/^#\/paper\/([^?/]+)/.exec(location.hash) || [])[1], num = open ? numbers(family(decodeURIComponent(open))) : null;
  if (num?.has(q.id)) return num;
  let top = q; const seen = new Set();
  while (S.question.has(top.parent) && !seen.has(top.id)) { seen.add(top.id); top = S.question.get(top.parent); }
  return numbers(family(top.paper));
}
const circle = q => `<button class="qs" data-done="${esc(q.id)}" aria-label="${q.status === 'open' ? 'Mark as answered' : 'Open it again'}: ${esc(q.title)}" title="${q.status === 'open' ? 'Mark as answered' : 'Open it again'}">${q.status === 'answered' ? '✓' : q.status === 'dropped' ? '–' : ''}</button>`;
/** Questions as a short numbered list, follow-ups indented. show(q) opens one; ask, if given, adds a new one. */
export function questionList(el, { key, num: given, list = () => family(key), show, ask, empty = '' }) {
  let adding = '';
  const draw = focus => {
    const all = list(), ids = new Set(all.map(q => q.id)), seen = new Set(), num = given?.() || numbers(all);
    const level = parent => { const l = all.filter(q => (ids.has(q.parent) ? q.parent : '') === parent && !seen.has(q.id)).sort(inOrder); l.forEach(q => seen.add(q.id)); return l.length ? `<ul class="ql">${l.map(row).join('')}</ul>` : ''; };
    const row = q => `<li><div class="qi ${q.status}">${circle(q)}
      <span class="qn">${num.get(q.id) || ''}</span><a class="qt" data-show="${esc(q.id)}" href="${esc(q.paper === key && key ? spotUrl(q) : '#/question/' + q.id)}">${esc(q.title)}${q.page && !samePlace(q) ? ` <small>${key && q.paper !== key && S.paper.has(q.paper) ? esc(short(S.paper.get(q.paper).meta.title, 24)) + ', ' : ''}p. ${q.page}</small>` : ''}</a>
      <button class="qp" data-add="${esc(q.id)}" aria-label="Add a follow-up to ${esc(q.title)}" title="Add a follow-up">+</button></div>${adding === q.id ? `<input class="inp qin" placeholder="Your follow-up, then Enter" aria-label="Follow-up to ${esc(q.title)}" autocomplete="off">` : ''}${level(q.id)}</li>`;
    el.innerHTML = `${ask ? '<div class="qask"><input class="inp" id="qnew" placeholder="Ask about this page, then Enter" aria-label="Ask about this page" aria-keyshortcuts="q" autocomplete="off"><span class="sub" aria-hidden="true">or press <kbd>q</kbd></span></div>' : ''}${level('') || (empty ? `<p class="sub">${empty}</p>` : '')}`;
    if (ask) onEnter($('#qnew', el), guard(async () => { const v = $('#qnew', el).value; if (!v.trim()) return; await add(v, ask()); draw('#qnew'); }));
    $$('[data-done]', el).forEach(b => b.addEventListener('click', guard(async () => { const q = S.question.get(b.dataset.done); await setStatus(q, q.status === 'open' ? 'answered' : 'open'); draw(`[data-done="${q.id}"]`); })));
    $$('[data-show]', el).forEach(a => a.addEventListener('click', e => { const q = S.question.get(a.dataset.show); if (!show || e.metaKey || e.ctrlKey || e.shiftKey || (key && q.paper !== key)) return; e.preventDefault(); show(q); }));
    $$('[data-add]', el).forEach(b => b.addEventListener('click', () => { adding = adding === b.dataset.add ? '' : b.dataset.add; draw(adding ? '.qin' : `[data-add="${b.dataset.add}"]`); }));
    const f = $('.qin', el); if (f) { f.addEventListener('keydown', e => { if (e.key === 'Escape') { const a = adding; adding = ''; draw(`[data-add="${a}"]`); } }); onEnter(f, guard(async () => { if (!f.value.trim()) return; const a = adding; adding = ''; await addFollowUp(S.question.get(a), f.value); draw(`[data-add="${a}"]`); })); }
    if (focus) $(focus, el)?.focus();
  };
  draw();
  return { draw, busy: () => $$('input', el).some(i => i.value.trim()) || !!$('.qin', el) };
}
