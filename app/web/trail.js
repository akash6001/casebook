// Detours: the question you are following, the way you got there, and the way back.
import { $, $$, S, ICON, api, esc, guard, paperUrl, refresh, short, toast, today, dialog } from './ui.js';

const KEY = 'pd.detour';
// The questions being followed, outermost first. A question can have a parent that was never followed itself.
const stack = () => { const v = localStorage.getItem(KEY) || ''; let l; try { l = v[0] === '[' ? JSON.parse(v) : v ? chain(v).map(q => q.id) : []; } catch { l = []; } return l.filter(i => S.question?.has(i)); };
const keep = l => { l.length ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY); drawTrail(); };
export const activeId = () => stack().pop() || '';
/** Questions from the outermost to this one. */
export function chain(id) { const out = []; for (let q = S.question.get(id); q && !out.includes(q); q = S.question.get(q.parent)) out.unshift(q); return out; }
export const spotUrl = q => q.paper && S.paper.has(q.paper) ? paperUrl(q.paper, q.page, q.y) : q.parent && S.question.has(q.parent) ? '#/question/' + q.parent : '#/questions';
export const place = q => { const p = S.paper.get(q.paper); return p ? `${short(p.meta.title, 44)}${q.page ? ', p. ' + q.page : q.place ? ', ' + q.place : ''}` : q.paper ? 'a paper you removed' : ''; };

export function follow(id) { const up = chain(id).map(q => q.id); keep([...stack().filter(i => i !== id && up.includes(i)), id]); location.hash = '#/question/' + id; }
/** Leave a detour: close it or keep it open, step out one level, go to the exact spot. */
export const goBack = guard(async (id, status) => {
  if (typeof S.dirty === 'function' && S.dirty() && !confirm('You have unsaved words on this page. Leave anyway?')) return;
  S.dirty = false;
  const q = S.question.get(id);
  if (status && status !== q.status) { await api('question', { id, status, date: today() }, 'PUT'); await refresh(); }
  keep(stack().filter(i => i !== id));
  const u = spotUrl(q);
  if (location.hash === u) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = u;
  toast(status === 'answered' ? 'Answered. Back where you left off.' : 'Left open. Back where you left off.');
});

export function drawTrail() {
  const el = $('#trail'), id = activeId();
  document.body.classList.toggle('trailing', !!id);
  el.hidden = !id;
  if (!id) return;
  const qs = chain(id), parts = [];
  for (const q of qs) {
    if (q.paper && S.paper.has(q.paper)) parts.push(`<a href="${spotUrl(q)}" title="${esc(place(q))}">${esc(short(S.paper.get(q.paper).meta.title, 50))}${q.page ? ', p. ' + q.page : ''}</a>`);
    parts.push(`<a href="#/question/${q.id}" title="${esc(q.title)}"${q.id === id ? ' style="color:var(--acc)"' : ''}>${esc(short(q.title, 90))}</a>`);
  }
  if (parts.length > 2) parts.splice(0, parts.length - 2, `<a href="${spotUrl(qs[0])}" title="${esc(qs.map(q => q.title).join(' › '))}">${esc(short(S.paper.get(qs[0].paper)?.meta.title || qs[0].title, 34))}</a>`, ...(parts.length > 3 ? ['…'] : []));
  el.innerHTML = `<span class="lab">Detour${qs.length > 1 ? ' ' + qs.length + ' deep' : ''}</span><span class="path">${parts.join('<i>›</i>')}</span>
    <button class="btn acc" data-b="answered">${ICON.back} Answered, go back</button><button class="btn" data-b="">Leave open, go back</button>`;
  $$('[data-b]', el).forEach(b => b.addEventListener('click', () => goBack(id, b.dataset.b)));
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
    if (now) follow(r.id); else { drawTrail(); toast('Question saved'); }
  });
  $('[data-k]', d).addEventListener('click', () => go(false)); $('[data-f]', d).addEventListener('click', () => go(true));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) go(false); });
}
