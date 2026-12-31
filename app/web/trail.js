// Detours: the question you are following, the way you got there, and the way back.
import { $, $$, S, ICON, api, esc, guard, paperUrl, refresh, short, toast, today, dialog, mayLeave } from './ui.js';

// A detour that nothing has happened in for an hour is paused, in case it was forgotten: until the person carries on,
// papers and time stop counting for it, and new questions aren't follow-ups.  The question itself never changes.
const KEY = 'casebook.detour', AT = 'casebook.detour.at', OFF = 'casebook.detour.off', HOUR = 60 * 60e3;
// The questions being followed, outermost first. A question can have a parent that was never followed itself.
const stack = () => { const v = localStorage.getItem(KEY) || ''; let l; try { l = v[0] === '[' ? JSON.parse(v) : v ? chain(v).map(q => q.id) : []; } catch { l = []; } return l.filter(i => S.question?.has(i)); };
const keep = l => {
  if (l.length) { localStorage.setItem(KEY, JSON.stringify(l)); localStorage.setItem(AT, Date.now()); } else for (const k of [KEY, AT, OFF]) localStorage.removeItem(k);
  drawTrail(); dispatchEvent(new Event('casebook-detour'));
};
const late = () => Date.now() - (+localStorage.getItem(AT) || 0) > HOUR;
export const activeId = () => late() ? '' : stack().pop() || '';
/** Something was done for the detour, so it isn't forgotten. */
export const touch = () => { if (activeId()) localStorage.setItem(AT, Date.now()); };
// papers the person said have nothing to do with the question, as "question paper", while its detour lasts
const offs = () => { try { return JSON.parse(localStorage.getItem(OFF)) || []; } catch { return []; } };
/** The question that reading this paper counts for, or ''. */
export const readFor = key => { const id = activeId(); return id && S.question.get(id).paper !== key && !offs().includes(id + ' ' + key) ? id : ''; };
/** Take a paper off a question's list, with its time, or put it back. */
export async function listPaper(id, key, on) {
  const rest = offs().filter(x => x !== id + ' ' + key); localStorage.setItem(OFF, JSON.stringify(on ? rest : [...rest, id + ' ' + key]));
  dispatchEvent(new Event('casebook-detour'));
  await api('question', on ? { id, visit: key, undo: true } : { id, unvisit: key }, 'PUT'); await refresh();
}
/** Stop following, and stay on this page. */
const end = () => { const open = stack().some(i => S.question.get(i).status === 'open'); keep([]); toast(open ? 'Detour ended. The question is still open.' : 'Detour ended.'); };
let was = null;
const check = () => { const now = late(); if (was !== null && now !== was && stack().length) { drawTrail(); dispatchEvent(new Event('casebook-detour')); } was = now; };
setInterval(check, 5000); addEventListener('focus', check); document.addEventListener('visibilitychange', check);
/** Questions from the outermost to this one. */
export function chain(id) { const out = []; for (let q = S.question.get(id); q && !out.includes(q); q = S.question.get(q.parent)) out.unshift(q); return out; }
export const spotUrl = q => q.paper && S.paper.has(q.paper) ? paperUrl(q.paper, q.page, q.y, '', 'q:' + q.id) : q.parent && S.question.has(q.parent) ? '#/question/' + q.parent : '#/questions';
export const place = q => { const p = S.paper.get(q.paper); return p ? `${short(p.meta.title, 44)}${q.page ? ', p. ' + q.page : q.place ? ', ' + q.place : ''}` : q.paper ? 'a paper you removed' : ''; };

export function follow(id) { const up = chain(id).map(q => q.id); keep([...stack().filter(i => i !== id && up.includes(i)), id]); location.hash = '#/question/' + id; }
/** Leave a detour: close it or keep it open, step out one level, go to the exact spot. */
export const goBack = guard(async (id, status) => {
  if (!await mayLeave()) return;
  S.dirty = false;
  const q = S.question.get(id);
  if (status && status !== q.status) { await api('question', { id, status, date: today() }, 'PUT'); await refresh(); }
  keep(stack().filter(i => i !== id));
  const u = spotUrl(q);
  if (location.hash === u) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = u;
  toast(status === 'answered' ? 'Answered. Back where you left off.' : 'Left open. Back where you left off.');
});

export function drawTrail() {
  const el = $('#trail'), id = stack().pop() || '', paused = late(); was = paused;
  document.body.classList.toggle('trailing', !!id);
  el.hidden = !id; el.classList.toggle('paused', paused);
  if (!id) return;
  const qs = chain(id), parts = [];
  for (const q of qs) {
    if (q.paper && S.paper.has(q.paper)) parts.push(`<a href="${spotUrl(q)}" title="${esc(place(q))}">${esc(short(S.paper.get(q.paper).meta.title, 50))}${q.page ? ', p. ' + q.page : ''}</a>`);
    parts.push(`<a href="#/question/${q.id}" title="${esc(q.title)}"${q.id === id ? ' style="color:var(--acc)"' : ''}>${esc(short(q.title, 90))}</a>`);
  }
  if (parts.length > 2) parts.splice(0, parts.length - 2, `<a href="${spotUrl(qs[0])}" title="${esc(qs.map(q => q.title).join(' › '))}">${esc(short(S.paper.get(qs[0].paper)?.meta.title || qs[0].title, 34))}</a>`, ...(parts.length > 3 ? ['…'] : []));
  const here = decodeURIComponent((/^#\/paper\/([^?/]+)/.exec(location.hash) || [])[1] || ''), listed = here && readFor(here) && S.question.get(id).visited.includes(here);
  el.innerHTML = `<span class="lab">Detour${paused ? ' paused' : qs.length > 1 ? ' ' + qs.length + ' deep' : ''}</span><span class="path">${parts.join('<i>›</i>')}</span>
    ${listed ? '<span class="listed">This paper is on the question\'s list. <button class="link" data-off>Take it off</button></span>' : ''}
    ${paused ? '<button class="btn" data-on>Carry on</button><button class="btn" data-end>End it</button>'
    : `<button class="btn acc" data-b="answered">${ICON.back} Answered, go back</button><button class="btn" data-b="">Leave open, go back</button><button class="qx" data-end aria-label="End the detour and stay here" title="End the detour and stay here">×</button>`}`;
  $$('[data-b]', el).forEach(b => b.addEventListener('click', () => goBack(id, b.dataset.b)));
  $('[data-end]', el).addEventListener('click', end); $('[data-on]', el)?.addEventListener('click', () => keep(stack()));
  $('[data-off]', el)?.addEventListener('click', guard(async () => { await listPaper(id, here, false); toast('Taken off. Its time doesn\'t count for the question.'); }));
}

/** Ask a question, from a spot in a paper or from anywhere. */
export function ask({ title = '', paper = '', page = 0, y = 0, quote = '' } = {}) {
  const parent = activeId(), pq = parent && S.question.get(parent);
  const d = dialog('Ask a question', `${quote ? `<div class="origin">${esc(short(quote, 260))}</div>` : ''}
    <label class="f" for="aq">Your question</label><input class="inp" id="aq" style="width:100%" placeholder="e.g. Why does the particle count matter here?">
    ${pq ? `<label class="chk" style="margin-top:12px;white-space:normal"><input type="checkbox" id="ap" checked><span>Follow-up to “${esc(short(pq.title, 60))}”</span></label>` : ''}
    <p class="sub">${paper ? `You can come back to p. ${page} of this paper at any time.` : 'It won\'t be tied to a spot in a paper.'}</p>`,
    `<button class="btn" data-f>Look into it now</button><button class="btn pri" data-k>Save</button>`);
  const input = $('#aq', d); input.value = title; input.focus();
  const go = guard(async now => {
    const r = await api('question', { title: input.value, paper, page, y, quote, parent: pq && $('#ap', d).checked ? parent : '', date: today() });
    await refresh(); d.close();
    if (now) follow(r.id); else { drawTrail(); toast('Question saved'); dispatchEvent(new Event('casebook-added')); }
  });
  $('[data-k]', d).addEventListener('click', () => go(false)); $('[data-f]', d).addEventListener('click', () => go(true));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) go(false); });
}
