// Shared helpers and the app's state.
import { makeRenderer, esc } from './md.js';
export { esc };
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const S = { papers: [], questions: [], tags: [], notes: [], terms: [], videos: [], codes: [], skills: [], folders: [], root: '' };

export async function api(path, body, method) {
  const raw = body instanceof Blob || body instanceof ArrayBuffer;
  let r;
  try { r = await fetch('/api/' + path, body === undefined && !method ? {} : { method: method || 'POST', body: raw ? body : JSON.stringify(body ?? {}) }); }
  catch { stopped(); throw Object.assign(new Error('The app has stopped, so that didn\'t work. Start it again and retry.'), { stopped: true }); }
  const d = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
}
/** The page can't reach the app: say how to start it, and carry on by itself once it's back. */
export function stopped() {
  if ($('#stopped')) return;
  const b = document.createElement('div'); b.id = 'stopped'; b.setAttribute('role', 'alert'); const cmd = S.start || 'python3 casebook.py', how = S.icon ? 'click its icon' : 'open Terminal and run this';
  b.innerHTML = `<b>Casebook has stopped</b><span>Your papers and notes are safe. To start it again, ${how}. The page carries on by itself.</span>${S.icon ? '' : `<span class="cmd"><code>${esc(cmd)}</code><button class="btn sm">Copy</button></span>`}`;
  document.body.append(b); $('button', b)?.addEventListener('click', () => copy(cmd));
  const t = setInterval(async () => { try { if (!(await fetch('/api/ping')).ok) return; } catch { return; } clearInterval(t); b.remove(); toast('Connected again'); dispatchEvent(new Event('casebook-back')); }, 2000);
}
export async function refresh() {
  Object.assign(S, await api('state'));
  S.paper = new Map(S.papers.map(p => [p.id, p]));
  S.question = new Map(S.questions.map(q => [q.id, q]));
  S.term = new Map(S.terms.map(t => [t.id, t]));
  S.tag = new Map(S.tags.map(t => [t.id, t]));
  dispatchEvent(new Event('casebook-state'));
}
export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'untitled';
/** at: what is there, as "q:id" for a question, "h:id" for a highlight, "t:id" for a term, or "w:words" to look for. */
export const paperUrl = (key, page, y, tab, at) => { const q = new URLSearchParams(); if (page) q.set('page', page); if (y) q.set('y', y); if (tab) q.set('tab', tab); if (at) q.set('at', at); const s = q.toString(); return `#/paper/${key}${s ? '?' + s : ''}`; };
export const md = makeRenderer({ paper: k => S.paper?.get(k) || S.paper?.get(String(k).toLowerCase()) || null, href: (k, loc) => paperUrl(k, (/p(?:p|age)?\.?\s*(\d+)/i.exec(loc || '') || [])[1]), tag: n => S.tag?.has(slug(n)) ? tagUrl(n) : '' });
export function wireMd(el) { $$('pre .copy', el).forEach(b => b.addEventListener('click', () => copy(b.previousElementSibling.textContent))); }
export async function copy(t, msg = 'Copied') { try { await navigator.clipboard.writeText(t); toast(msg); } catch { const d = dialog('Copy this', '<textarea class="big" readonly aria-label="Copy this"></textarea>'), a = $('textarea', d); a.value = t; a.select(); } }
export function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}
export const guard = f => async (...a) => { try { return await f(...a); } catch (e) { console.warn(e); toast(e.message); } };
export function setMain(html, wide) { const m = $('main'); m.className = wide ? 'wide' : ''; m.innerHTML = html; scrollTo(0, 0); return m; }
export function dialog(title, body, foot = '') {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="dh">${esc(title)}<button class="btn sm" data-x>Close</button></div><div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}`;
  document.body.append(d); d.showModal();
  d.addEventListener('close', () => d.remove());
  $('[data-x]', d).addEventListener('click', () => d.close());
  addEventListener('hashchange', () => d.open && d.close(), { once: true });
  return d;
}
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export function dur(s) { s = Math.round(s); if (s < 60) return s ? `${s} s` : '0 min'; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim(); }
/** A short date for lists: the time if it was today, the year if it wasn't this year. */
export const when = s => { if (!s) return ''; const d = new Date(String(s).length > 10 ? s : s + 'T12:00'), n = new Date(); return isNaN(d) ? String(s) : String(s).length > 10 && d.toDateString() === n.toDateString() ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }); };
export const authors = a => { a = a || []; const s = x => String(x).split(',')[0]; return a.length > 2 ? s(a[0]) + ' et al.' : a.map(s).join(' & '); };
export const byline = p => [authors(p.meta.authors), p.meta.year].filter(Boolean).join(' ');
export const short = (t, n = 60) => { t = String(t); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const STATUS = { 'to-read': 'To read', reading: 'Reading', read: 'Finished' };
export const tagUrl = name => '#/tag/' + slug(name);
export const tagPill = name => `<a class="pill" href="${tagUrl(name)}">${esc(name)}</a>`;
const I = d => `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  home: I('<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>'), papers: I('<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>'),
  questions: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.6c-.8.4-1.1.9-1.1 1.7M12 17h.01"/>'), tags: I('<path d="M3 12V4h8l10 10-8 7z"/><path d="M7.5 8.5h.01"/>'),
  books: I('<path d="M4 4h5v16H4zM9 4h5v16H9zM14.500 5l4.500-1 3 15.500-4.500 1z"/>'), folder: I('<path d="M3 6a1 1 0 0 1 1-1h5l2 2.500h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
  videos: I('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.500 9.200v5.600l4.600-2.800z"/>'),
  glossary: I('<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h12M9.500 12l2.500-5 2.500 5M10.300 10.500h3.400"/>'),
  code: I('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>'), stats: I('<path d="M5 21V11M12 21V4M19 21v-7"/>'), search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'), plus: I('<path d="M12 5v14M5 12h14"/>'),
  chat: I('<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8.500 9h7M8.500 12h4"/>'), compare: I('<path d="M4 4h7v16H4zM13 4h7v16h-7z"/><path d="M6.500 8h2M15.500 8h2M6.500 12h2M15.500 12h2"/>'), check: I('<path d="M12 3l8 3v6c0 4.500-3.300 7.700-8 9-4.700-1.300-8-4.500-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>'),
  panel: I('<rect x="3" y="4" width="18" height="16" rx="2.500"/><path d="M9.500 4v16"/>'),
  gear: I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  moon: I('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'), sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.500 17.5L5 19"/>'), book: I('<path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.500v14"/>'), people: I('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.3-4 2.800-6.500 6.500-6.500s6.200 2.500 6.500 6.500M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.200c2.100.900 3.300 2.900 3.500 5.800"/>'), star: I('<path d="M12 3.500l2.600 5.500 6 .800-4.400 4.200 1.100 6L12 17.100 6.700 20l1.100-6-4.400-4.200 6-.800z"/>'), more: I('<path d="M5 12h.01M12 12h.01M19 12h.01"/>'), back: I('<path d="M9 7l-5 5 5 5M4 12h16"/>')
};
export const menu = (label, items, cls = '') => `<details class="menu ${cls}"><summary class="btn" aria-label="${label === ICON.more ? 'More' : ''}">${label}</summary><div class="pop">${items}</div></details>`;
addEventListener('click', e => $$('details.menu[open]').forEach(m => { if (!m.contains(e.target) || (e.target.closest('.pop') && !m.classList.contains('stay'))) m.open = false; }));
addEventListener('keydown', e => { if (e.key === 'Escape') $$('details.menu[open]').forEach(m => { m.open = false; $('summary', m).focus(); }); });

/** Open a menu where the pointer is. on: what was clicked, marked while the menu is open. href: a page it can open in a new tab. */
function openAt(m, e, on, href) {
  $$('details.menu[open]').forEach(x => { x.open = false; }); if (!picked) getSelection().removeAllRanges();
  const keys = e.pointerType !== 'mouse' && !e.clientX && !e.clientY, r = keys && on.getBoundingClientRect(), x = r ? r.left + 20 : e.clientX, y = r ? r.top + 20 : e.clientY;
  const tab = href && document.createElement('a'); if (tab) { Object.assign(tab, { href, target: '_blank', rel: 'noopener', textContent: 'Open in a new tab' }); $('.pop', m).prepend(tab); }
  m.at = { left: x, right: x, top: y, bottom: y - 4 }; m.open = true; on.classList.add('ctx'); place(m); if (keys) $('.pop > *', m)?.focus();
  const shut = () => { if (m.open) return; m.removeEventListener('toggle', shut); m.at = null; tab?.remove(); on.classList.remove('ctx'); if (m.dataset.float) m.remove(); };
  m.addEventListener('toggle', shut);
}
/** A menu for something that has no … button: [label, what it does, whether it takes something away]. */
export function menuAt(e, on, items, href) {
  document.body.insertAdjacentHTML('beforeend', menu('', items.map(([t, , bad], i) => `<button data-i="${i}"${bad ? ' class="danger"' : ''}>${esc(t)}</button>`).join('')));
  const m = document.body.lastElementChild; m.dataset.float = '1'; $$('[data-i]', m).forEach(b => b.addEventListener('click', () => items[b.dataset.i][1]())); openAt(m, e, on, href);
}
/** Is this right click ours? Text boxes, selected text, pictures and links to other sites keep the browser's own menu. */
export const ours = e => !e.defaultPrevented && !e.shiftKey && !e.target.closest('input:not([type=checkbox]),textarea,img,video,dialog,a[target=_blank]') && !picked;
// Was the text under the pointer selected before the click? A Mac selects the word you right click, and that one doesn't count.
let picked = false;
addEventListener('pointerdown', e => { const s = getSelection(); picked = !!s.toString().trim() && s.containsNode(e.target, true); }, true);
// Only one menu at a time: a right click anywhere else closes the one that is open, also where the browser shows its own.
addEventListener('contextmenu', e => $$('details.menu[open]').forEach(m => { if (!m.contains(e.target)) m.open = false; }), true);
// A right click in a list opens the same menu as the … button there.
document.addEventListener('contextmenu', e => {
  if (e.target.closest?.('details.menu .pop')) return e.preventDefault();
  if (!e.target.closest || !ours(e)) return;
  const on = e.target.closest('.row,.gterm,.hls>div,.skills .card') || e.target.closest('.vcat>details>summary');
  const m = on?.matches('summary') ? on.parentElement.nextElementSibling : on && $('details.menu', on); if (!m) return;
  e.preventDefault(); openAt(m, e, on, $('a.t[href^="#/"]', on)?.getAttribute('href'));
});

// An open menu floats over the page, so the box it sits in can't cut it off. It opens upwards when there's no room below.
const place = m => {
  const s = m.at || $('summary', m).getBoundingClientRect(), pop = $('.pop', m); Object.assign(pop.style, { position: 'fixed', left: 0, top: 0, right: 'auto', maxHeight: innerHeight - 16 + 'px', overflow: 'auto' });
  const zero = pop.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, below = s.bottom + 5;  // zero: where 0,0 lands, which isn't the corner of the window inside a moved box
  const left = Math.max(8, Math.min(innerWidth - w - 8, m.classList.contains('right') && !m.at ? s.right - w : s.left)), top = below + h <= innerHeight - 8 ? below : Math.max(8, s.top - h - 5);
  Object.assign(pop.style, { left: left - zero.left + 'px', top: top - zero.top + 'px' });
};
document.addEventListener('toggle', e => { if (e.target.matches?.('details.menu') && e.target.open) place(e.target); }, true);
document.addEventListener('scroll', e => $$('details.menu[open]').forEach(m => { if (m.classList.contains('stay')) place(m); else if (!m.contains(e.target) || e.target === document) m.open = false; }), true);
addEventListener('resize', () => $$('details.menu[open]').forEach(place));

export const KEYS = `<dl class="keys">${[['/', 'Search'], ['q', 'Ask a question'], ['t', 'Add a term to the glossary'], ['v', 'Paste an AI note']].map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join('')}</dl>`;
/** A short text from the person, or null if they close the box. */
export const askText = (title, value = '', ok = 'Save') => new Promise(done => {
  const d = dialog(title, `<textarea class="big" style="min-height:64px" aria-label="${esc(title)}"></textarea>`, `<button class="btn pri" data-ok>${ok}</button>`), t = $('textarea', d); t.value = value; t.focus();
  let r = null; const go = () => { r = t.value.trim(); d.close(); };
  $('[data-ok]', d).addEventListener('click', go); t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } }); d.addEventListener('close', () => done(r));
});
export const sure = (title, text, ok, no = 'Cancel') => new Promise(done => {
  const d = dialog(title, `<p style="margin:0">${esc(text)}</p>`, `<button class="btn" data-no>${esc(no)}</button><button class="btn danger" data-ok>${esc(ok)}</button>`); let r = false;
  $('[data-no]', d).addEventListener('click', () => d.close()); $('[data-ok]', d).addEventListener('click', () => { r = true; d.close(); }); $('[data-no]', d).focus(); d.addEventListener('close', () => done(r));
});
/** Before words that aren't saved are lost: true if there are none, or if the person lets them go. */
export const discard = () => sure('Discard what you wrote?', 'It hasn\'t been saved.', 'Discard', 'Keep writing');
export const unsaved = () => typeof S.dirty === 'function' && S.dirty();
export const mayLeave = async () => !unsaved() || await discard() && (S.forget?.(), true);
/** Words being written are kept in this browser until they are saved or discarded, so a closed tab doesn't lose them.
 *  was: the saved words they started from. */
const draft = at => {
  const k = 'casebook.draft.' + at;
  return {
    get() { try { const d = JSON.parse(localStorage.getItem(k)); return d && typeof d.text === 'string' ? d : null; } catch { return null; } },
    keep(text, was) { try { localStorage.setItem(k, JSON.stringify({ text, was, at: new Date().toISOString() })); } catch { } },  // no room left in the browser
    drop() { localStorage.removeItem(k); }
  };
};

/**
 * The app's own list of suggestions under a text box. options() is asked each time it opens.
 * pick(text) is called with the chosen one; many: the box takes several with commas, and only the last is completed.
 * It opens on a click, on typing and on the down arrow, never just because the box has the focus.
 */
let sug = null;  // the open one
const placeSug = () => {
  if (!sug) return; const { input, ul } = sug; if (!input.isConnected) { sug = null; return; }
  const s = input.getBoundingClientRect(), wide = Math.min(Math.max(s.width, 200), innerWidth - 16) + 'px', all = input.matches('select');
  Object.assign(ul.style, { left: 0, top: 0, maxHeight: '' }, all ? { width: 'max-content', minWidth: wide, maxWidth: `min(420px, ${innerWidth - 16}px)` } : { width: wide });
  const zero = ul.getBoundingClientRect(), under = innerHeight - s.bottom - 12, over = s.top - 12, up = ul.offsetHeight > under && over > under;
  ul.style.maxHeight = Math.min(all ? 400 : 236, Math.max(60, up ? over : under)) + 'px';
  Object.assign(ul.style, { left: Math.max(8, Math.min(s.left, innerWidth - ul.offsetWidth - 8)) - zero.left + 'px', top: (up ? s.top - ul.offsetHeight - 5 : s.bottom + 5) - zero.top + 'px' });
};
document.addEventListener('scroll', e => { if (e.target !== sug?.ul) placeSug(); }, true);
addEventListener('resize', placeSug);
export function suggest(input, options, { pick, many } = {}) {
  const ul = document.createElement('ul'), id = 'sg' + Math.random().toString(36).slice(2, 8); let at = -1;
  ul.className = 'sug'; ul.id = id; ul.hidden = true; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', 'Suggestions'); input.after(ul);
  for (const [k, v] of Object.entries({ role: 'combobox', autocomplete: 'off', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id })) input.setAttribute(k, v);
  const head = () => many ? /^(?:.*,)?\s*/.exec(input.value)[0] : '', shut = () => { ul.hidden = true; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); if (sug?.ul === ul) sug = null; };
  const mark = i => { at = i; [...ul.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i))); const li = ul.children[i]; if (li) { li.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', li.id); } else input.removeAttribute('aria-activedescendant'); };
  const open = () => {
    const h = head(), q = input.value.slice(h.length).replace(/^#/, '').trim().toLowerCase(), typed = new Set(h.split(',').map(x => x.trim()).filter(Boolean).map(slug));
    const l = options().filter(o => o.toLowerCase().includes(q) && !(many && typed.has(slug(o)))).sort((a, b) => b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q));
    if (!l.length || (l.length === 1 && l[0].toLowerCase() === q)) return shut();
    ul.innerHTML = l.map((o, i) => `<li role="option" id="${id}-${i}" aria-selected="false">${esc(o)}</li>`).join(''); ul.hidden = false; ul.scrollTop = 0; input.setAttribute('aria-expanded', 'true'); sug = { input, ul }; mark(-1); placeSug();
  };
  const take = li => { input.value = head() + li.textContent; shut(); if (pick) pick(input.value); else { input.dispatchEvent(new Event('input', { bubbles: true })); shut(); } };
  input.addEventListener('input', open); input.addEventListener('click', () => ul.hidden && open()); input.addEventListener('blur', shut);
  input.addEventListener('keydown', e => {
    const n = ul.children.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (ul.hidden) { open(); if (ul.hidden) return; mark(e.key === 'ArrowDown' ? 0 : ul.children.length - 1); } else mark(e.key === 'ArrowDown' ? (at + 1) % n : (at <= 0 ? n : at) - 1); }
    else if (ul.hidden) return;
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); }  // only the list closes, not the box around it
    else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); e.stopImmediatePropagation(); take(ul.children[at]); }
  });
  ul.addEventListener('mousedown', e => e.preventDefault());  // the text box keeps the focus
  ul.addEventListener('click', e => { const li = e.target.closest('li'); if (li) take(li); });
}

/**
 * Every <select> opens the app's own list instead of the browser's, so all dropdowns look alike. The <select> itself stays:
 * it holds the value, has the focus and sends "input" and "change" as always.
 */
const choose = sel => {
  sug?.shut?.(); const ul = document.createElement('ul'), id = 'dd' + Math.random().toString(36).slice(2, 8), was = sel.selectedIndex; let at = -1, typed = '', timer;
  ul.className = 'sug dd'; ul.id = id; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', sel.getAttribute('aria-label') || sel.labels[0]?.textContent || 'Choices');
  ul.innerHTML = [...sel.options].map((o, i) => `<li role="option" id="${id}-${i}" aria-selected="${i === was}">${esc(o.textContent)}</li>`).join(''); sel.after(ul);
  const mark = (i, keys) => { ul.children[at]?.removeAttribute('data-at'); at = i; const li = ul.children[i]; if (!li) return; li.dataset.at = keys ? 'keys' : ''; li.scrollIntoView({ block: 'nearest' }); sel.setAttribute('aria-activedescendant', li.id); };
  const off = new AbortController(), on = (el, k, f) => el.addEventListener(k, f, { signal: off.signal });
  const shut = () => { off.abort(); clearTimeout(timer); ul.remove(); for (const a of ['aria-expanded', 'aria-controls', 'aria-activedescendant']) sel.removeAttribute(a); if (sug?.ul === ul) sug = null; };
  const take = i => { shut(); if (i < 0 || i === was) return; sel.selectedIndex = i; for (const k of ['input', 'change']) sel.dispatchEvent(new Event(k, { bubbles: true })); };
  sel.setAttribute('aria-expanded', 'true'); sel.setAttribute('aria-controls', id); sug = { input: sel, ul, shut }; placeSug(); mark(was);
  on(sel, 'blur', shut);
  on(sel, 'keydown', e => {
    const n = ul.children.length, to = { ArrowDown: Math.min(at + 1, n - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Tab') return shut(); if (e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();  // only the list closes, not the box around it
    if (to !== undefined) mark(to, true); else if (e.key === 'Escape') shut(); else if (e.key === 'Enter' || (e.key === ' ' && !typed)) take(at);
    else if (e.key.length === 1) {
      typed += e.key.toLowerCase(); clearTimeout(timer); timer = setTimeout(() => { typed = ''; }, 700);
      const i = [...sel.options].findIndex(o => o.textContent.trim().toLowerCase().startsWith(typed)); if (i >= 0) mark(i, true);
    }
  });
  on(ul, 'mousedown', e => e.preventDefault());
  on(ul, 'click', e => { e.stopPropagation(); const li = e.target.closest('li'); if (li) take([...ul.children].indexOf(li)); });
};
const picker = e => e.target.closest?.('select:not([multiple],:disabled)');
document.addEventListener('mousedown', e => { const s = e.button === 0 && picker(e); if (!s) return; e.preventDefault(); const mine = sug?.input === s; s.focus(); mine ? sug.shut() : choose(s); });
document.addEventListener('keydown', e => { const s = !e.defaultPrevented && !e.ctrlKey && !e.metaKey && /^(ArrowDown|ArrowUp|Enter| )$/.test(e.key) && picker(e); if (!s || sug?.input === s) return; e.preventDefault(); choose(s); });

/** Pages that share one entry in the side menu, each as a tab: [its address, its name, how many it holds]. */
const SHARED = {
  Resources: [['books', 'Books', () => S.papers.filter(p => p.book).length], ['videos', 'Videos', () => S.videos.length], ['code', 'Code', () => S.codes.length], ['glossary', 'Glossary', () => S.terms.length], ['people', 'People', () => S.people.length], ['prompts', 'AI prompts']],
};
/** The page of these that was open last, on this computer. */
export const lastTab = name => { const k = localStorage.getItem('casebook.tab.' + name); return (SHARED[name].find(([x]) => x === k) || SHARED[name][0])[0]; };
export const sharedBy = k => Object.keys(SHARED).find(n => SHARED[n].some(([x]) => x === k));
/** The top of such a page: the shared name, the buttons of the open tab, the tabs, and what this one is for. */
const TAB = { books: 'book', videos: 'videos', code: 'code', glossary: 'glossary', people: 'people', prompts: 'chat' };
export const sharedHead = (on, buttons, about) => {
  const name = sharedBy(on); localStorage.setItem('casebook.tab.' + name, on);
  return `<div class="pagehead"><h1>${name}</h1>${buttons}</div><nav class="tabs" aria-label="${name}">${SHARED[name].map(([k, t, n]) => `<a href="#/${k}"${k === on ? ' aria-current="page"' : ''}>${ICON[TAB[k]] || ''}${t}${n?.() ? ` <span class="n">${n()}</span>` : ''}</a>`).join('')}</nav><p class="lede">${about}</p>`;
};

/** An editable row of tags. save(list) is called after each change. */
export function chipEditor(el, list, { draw, options = [], placeholder, save }) {
  list = [...list];
  const paint = () => {
    el.className = 'chips';
    el.innerHTML = list.map((t, i) => draw(t, `<button data-i="${i}" aria-label="Remove ${esc(t)}">×</button>`)).join('') + `<input placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">`;
    suggest($('input', el), () => { const have = new Set(list.map(slug)); return options.filter(o => !have.has(slug(o))); }, { many: true, pick: v => add(v) });
    $$('button[data-i]', el).forEach(b => b.addEventListener('click', () => commit(list.filter((_, i) => i !== +b.dataset.i))));
    $('input', el).addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(e.target.value); } });
    $('input', el).addEventListener('change', e => add(e.target.value));
  };
  const add = v => { const n = v.split(',').map(s => s.replace(/^#/, '').trim().toLowerCase()).filter(s => s && !list.includes(s)); if (n.length) commit([...list, ...n], true); };
  const commit = guard(async (l, again) => { list = l; paint(); if (again) $('input', el).focus(); await save(list); await refresh(); paint(); if (again) $('input', el).focus(); });
  paint();
}

/** The boxes being written in, by where they are. A paper has one for its notes and one under each AI note. */
const writing = new Map(), written = () => [...writing.values()].filter(w => w.wrote());
const track = () => { S.dirty = () => !!written().length; S.forget = () => written().forEach(w => w.forget()); };

/** A box for the person's own words: shows text, edits in place, warns before losing it. */
/** ready: show an open box when empty. small: show only a button when empty. shown(el): called each time the text is drawn. */
export function ownWords(el, { at, title, text, hint = '', save, ready, small, shown }) {
  const kept = draft(at), same = (a, b) => a.trim() === b.trim();
  const show = () => {
    writing.delete(at); track();
    const d = kept.get(); if (d && (!d.text.trim() || same(d.text, text))) kept.drop();
    else if (d && same(d.was || '', text)) return edit(false, d);
    else if (d) setTimeout(() => older(d));
    if (small && !text) { el.innerHTML = `<div style="margin:-6px 0 14px"><button class="btn sm" data-e>${esc(small)}</button></div>`; $('[data-e]', el).addEventListener('click', edit); return; }
    if (ready && !text) return edit(true);
    el.innerHTML = `<div class="mine"><div class="who">${esc(title)}<span class="sp"></span>${text ? '<button class="btn sm" data-e>Edit</button>' : ''}</div><div class="in">${text ? `<div class="md">${md(text)}</div>` : `<button class="btn" data-e>Write it</button> <span class="sub">${esc(hint)}</span>`}</div></div>`;
    wireMd(el); shown?.(el); $('[data-e]', el).addEventListener('click', edit);
  };
  /** The saved words have changed since, so these stay apart from them. */
  const older = d => {
    if (!el.isConnected || $('.kept', el)) return;
    $('.mine .in', el)?.insertAdjacentHTML('afterbegin', `<details class="kept"><summary>You also wrote this and didn't save it, ${esc(when(d.at).toLowerCase())}</summary><p>${esc(d.text)}</p><button class="btn sm" data-kc>Copy</button> <button class="btn sm" data-kd>Discard</button></details>`);
    $('[data-kc]', el)?.addEventListener('click', () => copy(d.text)); $('[data-kd]', el)?.addEventListener('click', async () => { if (await discard()) { kept.drop(); $('.kept', el)?.remove(); } });
  };
  const edit = (blank, d) => {
    blank = blank === true;
    el.innerHTML = `<div class="mine"><div class="who">${esc(title)}<span class="sp"></span><small>Markdown and LaTeX</small></div><div class="in"><textarea class="big" aria-label="${esc(title)}" placeholder="${esc(hint)}"></textarea><div class="toolbar" style="margin-bottom:0"${blank ? ' hidden' : ''}><button class="btn pri" data-s>Save</button><button class="btn" data-c>Cancel</button></div></div></div>`;
    const ta = $('textarea', el); ta.value = d ? d.text : text; if (!blank && !d) ta.focus();
    if (d) $('.toolbar', el).insertAdjacentHTML('beforeend', '<span class="sub">Not saved yet. This is from before.</span>');
    ta.addEventListener('input', () => { $('.toolbar', el).hidden = false; wrote() ? kept.keep(ta.value, text) : kept.drop(); });
    const wrote = () => ta.value.trim() && ta.value.trim() !== text.trim();  // an empty box has nothing to lose
    writing.set(at, { wrote: () => ta.isConnected && !!wrote(), forget: () => kept.drop() }); track();
    const go = guard(async () => { const v = ta.value.trim(); await save(v, text); text = v; kept.drop(); show(); toast('Saved'); await refresh(); });
    $('[data-s]', el).addEventListener('click', go);
    ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); go(); } });
    $('[data-c]', el).addEventListener('click', async () => { if (wrote() && !await discard()) return ta.focus(); kept.drop(); show(); });
  };
  show();
}
export async function trash(kind, id, what, then) {
  if (!await sure(`Delete ${what}?`, 'You can still get it back from the .trash folder.', 'Delete')) return;
  await api(`item?kind=${kind}&id=${encodeURIComponent(id)}`, undefined, 'DELETE'); await refresh(); toast('Deleted'); location.hash = then;
}
