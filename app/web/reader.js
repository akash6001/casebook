// The PDF reader: highlights, margin notes, question pins, links.
import { $, $$, S, api, sure, esc, guard, paperUrl, refresh, short, stopped, toast, today } from './ui.js';
import { guessTitle, oldGuess } from './pdftext.js';
import { byPlace, findGap, inColumns, setGap } from './columns.js';
import { light, lineAt, merge, wordsOn } from './spots.js';
import { anchor, askBox, closeBox, family, numbers, questionBox, samePlace } from './qbox.js';
import { findTerms, termBox, termName } from './glossary.js';
import { at, engaged, onTick, toggleClock } from './clock.js';
import { citations } from './cites.js';
export const COLORS = { yellow: '#ffd84a', green: '#7be08a', blue: '#7fb8ff', pink: '#ff8fc8', orange: '#ffa24a' };
/** Highlights from the first page to the last. */
export const inOrder = (items, paper) => (items || []).map(a => [a, { ...a, paper }]).sort((a, b) => byPlace(a[1], b[1])).map(x => x[0]);
export async function pdfjs() { const m = await import('./vendor/pdfjs/pdf.min.mjs'); m.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs'; return m; }

export const readerHtml = `<div class="reader" id="reader"><div class="rbar"><button class="btn sm" id="wide" aria-pressed="false">Hide notes</button>
  <span class="grp2"><input id="pgn" aria-label="Page number"><span id="pgc" class="sub"></span></span>
  <span class="grp2"><button class="btn sm" id="zo" title="Zoom out" aria-label="Zoom out">−</button><button class="btn sm" id="zi" title="Zoom in" aria-label="Zoom in">+</button><button class="btn sm" id="fw" title="Fit the page to the window">Fit</button></span><span style="flex:1"></span>
  <button class="clock off" id="clock">just looking</button><button class="btn sm pri" id="askp" title="Ask about this page (q)">Ask about this page</button></div>
  <div class="tip" id="tip" hidden><span style="flex:1"><b>Stuck on something?</b> Select the text to highlight it or ask about it.</span><button class="btn sm" id="tipx">Got it</button></div>
  <div class="rbody" id="rbody"><div class="pages" id="pages" tabindex="0" aria-label="The paper"><p class="sub" style="padding:20px">Loading the PDF…</p></div></div></div>`;

/** A picture of the passage around a spot, for the question's page. */
export async function passage(el, key, page, y, rects = []) {
  const lib = await pdfjs(), doc = await lib.getDocument({ url: '/pdf/' + key, cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/' }).promise;
  try {
    const p = await doc.getPage(page), w = el.clientWidth || 600, r = devicePixelRatio || 1, vp = p.getViewport({ scale: w * r / p.getViewport({ scale: 1 }).width }), cv = document.createElement('canvas');
    cv.width = vp.width | 0; cv.height = vp.height | 0; await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    const top = Math.max(0, Math.min(vp.height / r - 230, y * vp.height / r - 80)); cv.style.top = -top + 'px'; el.append(cv);
    const wide = vp.width / r, high = vp.height / r;
    for (const b of rects) { const m = document.createElement('i'); Object.assign(m.style, { left: b[0] * wide + 'px', top: b[1] * high - top + 'px', width: b[2] * wide + 'px', height: b[3] * high + 'px' }); el.append(m); }
  } finally { doc.destroy().catch(() => {}); }
}

export async function openReader(d, params, hooks) {
  let resized = () => {};  // hiding the notes works while the PDF is still loading
  const side = hide => { $('#pp').classList.toggle('noside', hide); $('#wide').textContent = hide ? 'Show notes' : 'Hide notes'; $('#wide').setAttribute('aria-pressed', hide); };
  $('#wide').addEventListener('click', () => { const hide = !$('#pp').classList.contains('noside'); hide ? localStorage.setItem('casebook.noside', 1) : localStorage.removeItem('casebook.noside'); side(hide); setTimeout(() => resized(), 40); });
  const pagesEl = $('#pages'), lib = await pdfjs();
  let doc;
  try { doc = await lib.getDocument({ url: '/pdf/' + d.id, cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/' }).promise; }
  catch (e) {
    if (e.name === 'UnexpectedResponseException' && !e.status || /failed to fetch|load failed|networkerror/i.test(e.message)) { stopped(); addEventListener('casebook-back', () => location.reload(), { once: true }); return null; }
    const locked = e.name === 'PasswordException'; await api('pdf-trouble?key=' + d.id, { why: locked ? 'locked' : 'damaged' }, 'PUT').catch(() => {}); refresh();
    pagesEl.innerHTML = `<div class="trouble"><h2>${locked ? 'This PDF needs a password' : 'This PDF can\'t be opened'}</h2><p>${locked ? 'Save a copy without the password, then add it here.' : 'The file is damaged, or it was only partly downloaded. Download the paper again, check that it opens in another app, then add it here.'}</p><label class="btn pri">Choose another copy<input type="file" accept="application/pdf" hidden></label><p class="sub">Your notes, tags and questions stay. The old file moves to .trash.</p></div>`;
    $('input', pagesEl).addEventListener('change', guard(async ev => { const f = ev.target.files[0]; if (!f) return; const u = await api('upload', await f.arrayBuffer()); await api('attach', { key: d.id, upload: u.upload, replace: true }); await refresh(); toast('PDF replaced'); dispatchEvent(new HashChangeEvent('hashchange')); }));
    return null;
  }
  if (S.paper.get(d.id)?.trouble?.some(x => x !== 'details')) api('pdf-trouble?key=' + d.id, { why: '' }, 'PUT').then(refresh).catch(() => {});
  if (!pagesEl.isConnected) return null;
  const ann = d.annotations; ann.items ||= [];
  const zk = 'casebook.zoom2.' + d.id, sizes = [], divs = [], done = new Set();
  for (let i = 1; i <= doc.numPages; i++) { if (i > 40) { sizes.push(sizes[1] || sizes[0]); continue; } const v = (await doc.getPage(i)).getViewport({ scale: 1 }); sizes.push([v.width, v.height]); }
  const fit = () => Math.max(.3, (pagesEl.clientWidth - 30) / sizes[0][0]);
  let scale = +localStorage.getItem(zk) || fit(), gen = 0;
  $('#pgc').textContent = `/ ${doc.numPages}`;
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && draw(+e.target.dataset.n)), { root: pagesEl, rootMargin: '700px 0px' });

  let pop = null; const kill = () => { pop?.remove(); pop = null; };

  function layout() {
    gen++; pagesEl.innerHTML = ''; done.clear(); divs.length = 0; io.disconnect();
    sizes.forEach(([w, h], i) => { const v = document.createElement('div'); v.className = 'pg'; v.dataset.n = i + 1; v.style.width = w * scale + 'px'; v.style.height = h * scale + 'px'; pagesEl.append(v); divs.push(v); io.observe(v); });
  }
  async function draw(n) {
    if (done.has(n)) return; done.add(n);
    const g = gen, div = divs[n - 1], page = await doc.getPage(n).catch(() => null); if (!page) return; const vp = page.getViewport({ scale });
    if (g !== gen) return;
    div.style.width = vp.width + 'px'; div.style.height = vp.height + 'px';
    const r = devicePixelRatio || 1, cv = document.createElement('canvas');
    cv.width = vp.width * r | 0; cv.height = vp.height * r | 0; cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px'; div.append(cv);
    try { await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: r !== 1 ? [r, 0, 0, r, 0, 0] : null }).promise; }
    catch (e) { if (e.name === 'RenderingCancelledException' || g !== gen || !div.isConnected) return; throw e; }
    if (g !== gen) return;
    const tl = document.createElement('div'); tl.className = 'textLayer'; tl.style.setProperty('--scale-factor', scale); div.append(tl);
    try { await new lib.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp }).render(); } catch (e) { console.warn(e); }
    await columns(n).catch(() => {}); if (g !== gen) return; tl.dataset.ready = 1;
    marks(n); show(); cites.draw(page, n, div).catch(e => console.warn('links not read', e));
  }
  /** Find out whether a page has two columns. True if that wasn't known. */
  const asked = new Map(), columns = n => { if (!asked.has(n)) asked.set(n, look(n)); return asked.get(n); };
  async function look(n) {
    const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
    return setGap(d.id, n, findGap(items.filter(t => t.str?.trim()).map(t => { const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]), h = Math.abs(t.transform[3]) || t.height; return [x / vp.width, (y - h) / vp.height, t.width / vp.width, h / vp.height]; })));
  }
  function marks(n) {
    const div = divs[n - 1]; if (!div || !done.has(n)) return;
    $$('.hl,.ql1,.qpin', div).forEach(x => x.remove());
    const put = (tag, cls, css, text = '') => { const e = document.createElement(tag); e.className = cls; Object.assign(e.style, css); e.textContent = text; div.append(e); return e; };
    for (const a of ann.items.filter(a => a.page === n)) {
      const bg = COLORS[a.color] || COLORS.yellow;
      const g = put('div', a.note ? 'hl noted' : 'hl', {}); // one see-through layer with solid pieces, so pieces that overlap don't show darker
      for (const r of a.rects) { const e = document.createElement('i'); Object.assign(e.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%', background: bg }); g.append(e); }
    }
    let lastY = -1; const num = numbers(family(d.id));
    for (const q of S.questions.filter(q => q.paper === d.id && q.page === n && !samePlace(q)).sort((a, b) => a.y - b.y)) {
      if (q.rects.length) { const g = put('div', 'ql1 ' + q.status, {}); for (const r of q.rects) { const e = document.createElement('i'); Object.assign(e.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' }); g.append(e); } }
      const y = Math.max(q.y, lastY < 0 ? 0 : lastY + 26 / div.clientHeight); lastY = y;
      const p = put('a', 'qpin ' + q.status, { top: y * 100 + '%' }, num.get(q.id) + (q.status === 'answered' ? ' ✓' : ''));
      p.href = '#/question/' + q.id; p.dataset.q = q.id; p.title = q.title; p.setAttribute('aria-label', `Question ${num.get(q.id)}: ${q.title}`); p.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); questionBox(q.id, p.getBoundingClientRect()); });
    }
  }
  const list = () => hooks.marked?.();
  /** Take a highlight off. It asks first when there's a note to lose. */
  const remove = async a => {
    if (a.note && !await sure('Delete this highlight?', 'Its note goes too, and you can\'t get this one back.', 'Delete')) return false;
    ann.items = ann.items.filter(x => x !== a); await save(); marks(a.page); list(); toast('Deleted'); return true;
  };
  // write or change the note right beside the passage
  let nb = null; const closeNote = () => { nb?.remove(); nb = null; };
  function noteBox(a, at) {
    closeNote(); kill(); const isNew = !ann.items.includes(a), back = document.activeElement;
    nb = document.createElement('div'); nb.className = 'notebox'; nb.setAttribute('role', 'dialog'); nb.setAttribute('aria-label', 'Note on this passage');
    nb.innerHTML = `<textarea class="big" placeholder="Your note on this passage" aria-label="Your note on this passage"></textarea><div class="f2">${Object.entries(COLORS).map(([k, v]) => `<button class="c" data-c="${k}" aria-label="${k}" aria-pressed="${k === a.color}" style="background:${v}"></button>`).join('')}<span style="flex:1"></span>${isNew ? '' : '<button class="btn sm danger" data-d>Delete</button>'}<button class="btn sm pri" data-ok>Save</button></div>`;
    document.body.append(nb); const t = $('textarea', nb); t.value = a.note || '';
    nb.style.left = Math.max(8, Math.min(innerWidth - 322, at.left)) + 'px'; const h = nb.offsetHeight; nb.style.top = Math.max(8, at.bottom + 8 + h > innerHeight ? at.top - h - 8 : at.bottom + 8) + 'px'; t.focus();
    let color = a.color; const done = () => { closeNote(); marks(a.page); list(); if (back?.isConnected) back.focus(); };
    $$('[data-c]', nb).forEach(b => b.addEventListener('click', () => { color = b.dataset.c; $$('[data-c]', nb).forEach(x => x.setAttribute('aria-pressed', x === b)); }));
    const ok = guard(async () => { a.note = t.value.trim(); a.color = color; if (isNew) ann.items.push(a); await save(); done(); toast('Saved'); });
    $('[data-ok]', nb).addEventListener('click', ok); $('[data-d]', nb)?.addEventListener('click', guard(async () => { if (await remove(a)) done(); }));
    const start = t.value; nb.dirty = () => t.value !== start;
    nb.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok(); });
  }
  // a plain click on a highlight opens it
  pagesEl.addEventListener('click', e => {
    const pg = e.target.closest('.pg'); if (!pg || !getSelection().isCollapsed || e.target.closest('a') || cites.click(e)) return;
    const b = pg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    const inside = rs => rs.some(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]), q = S.questions.find(q => q.paper === d.id && q.page === +pg.dataset.n && !samePlace(q) && inside(q.rects));
    if (q) return questionBox(q.id, { left: e.clientX, top: e.clientY - 10, bottom: e.clientY + 10 });
    const a = ann.items.find(a => a.page === +pg.dataset.n && a.rects.some(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3])); if (a) noteBox(a, { left: e.clientX, top: e.clientY - 8, bottom: e.clientY + 8 });
  });
  const save = () => api('annotations?key=' + d.id, ann, 'PUT');
  /** Go to a spot. at: what is there (see paperUrl), a point { x } or { words }, or false to light nothing up. */
  let due = null;
  function go(n, y = 0, at = '') {
    n = Math.max(1, Math.min(doc.numPages, n | 0)); const div = divs[n - 1];
    pagesEl.scrollTop = div.offsetTop + y * div.clientHeight - (y ? 90 : 8); here();
    due = at === false ? null : { n, y, at }; show();
  }
  /** Light up what the last jump was for, once its page has its words. */
  function show() {
    if (!due) return; const { n, y, at } = due, div = divs[n - 1]; if (!div || !$('.textLayer[data-ready]', div)) return; due = null;
    const [kind, id] = typeof at === 'string' ? [at.slice(0, 2), at.slice(2)] : ['', ''], near = l => l.filter(b => Math.abs(b[0][1] - y) < .03).sort((a, b) => Math.abs(a[0][1] - y) - Math.abs(b[0][1] - y))[0];
    if (kind === 'w:') {
      let l = wordsOn(div, id); if (!l.length) l = id.split(/\s+/).filter(w => w.length > 2).flatMap(w => wordsOn(div, w)); if (!l.length) return;
      light(div, l.flat()); const top = Math.min(...l.map(b => inColumns(d.id, n, b)[0][1])); pagesEl.scrollTop = div.offsetTop + top * div.clientHeight - 90; return here();
    }
    if (kind === 'q:' && S.question.has(id)) {
      const q = anchor(S.question.get(id)); if (q.rects.length) return light(div, q.rects);
      const pin = $(`.qpin[data-q="${CSS.escape(q.id)}"]`, div); pin?.classList.add('look'); return void setTimeout(() => pin?.classList.remove('look'), 3000);  // it is about the whole page
    }
    const a = kind === 'h:' && ann.items.find(a => a.id === id), t = kind === 't:' && S.term.get(id); if (a?.rects?.length) return light(div, a.rects);
    const words = t ? near([t.title, t.aka].flatMap(w => wordsOn(div, w))) : at.words && near(wordsOn(div, at.words));
    if (words) light(div, words); else if (y) light(div, lineAt(div, y, at.x));
  }
  // where the reader is: the page under a line a third of the way down
  let pos = { page: 1, y: 0 };
  function here() {
    const line = pagesEl.scrollTop + pagesEl.clientHeight / 3; let c = 1;
    for (const v of divs) { if (v.offsetTop <= line) c = +v.dataset.n; else break; }
    const v = divs[c - 1]; pos = { page: c, y: Math.max(0, Math.min(1, (pagesEl.scrollTop + 90 - v.offsetTop) / v.clientHeight)) };
    if (document.activeElement !== $('#pgn')) $('#pgn').value = c;
    at(c, pos.y, doc.numPages);
  }
  pagesEl.style.position = 'relative';
  pagesEl.addEventListener('scroll', here, { passive: true });
  $('#pgn').addEventListener('change', e => { go(+e.target.value); e.target.blur(); });
  const zoom = s => { const p = { ...pos }; scale = Math.min(5, Math.max(.3, s)); Math.abs(scale - fit()) < .01 ? localStorage.removeItem(zk) : localStorage.setItem(zk, scale); layout(); go(p.page, p.y, false); };
  $('#zi').addEventListener('click', () => zoom(scale * 1.15)); $('#zo').addEventListener('click', () => zoom(scale / 1.15)); $('#fw').addEventListener('click', () => zoom(fit()));
  resized = () => zoom(fit());
  hooks.side = () => { if ($('#pp').classList.contains('noside')) $('#wide').click(); };
  if (!localStorage.getItem('casebook.tip')) { $('#tip').hidden = false; $('#tipx').addEventListener('click', () => { localStorage.setItem('casebook.tip', 1); $('#tip').hidden = true; }); }
  const askPage = () => askBox($('#askp').getBoundingClientRect(), { paper: d.id, page: pos.page, y: pos.y }, { saved: hooks.asked });
  $('#askp').addEventListener('click', askPage);
  const off = onTick((st, s, held) => { const c = $('#clock'); if (!c) return off(); const time = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; c.className = 'clock ' + (st === 'on' ? 'on' : 'off'); c.textContent = st === 'on' ? time : st === 'paused' ? 'paused ' + time : 'just looking'; const tip = st === 'looking' ? 'Not counting yet. It starts once you stay on a page, or select, write or ask something. Click to start it now.' : held ? 'Paused by you. Click to go on.' : st === 'paused' ? 'Paused because you stopped. It goes on when you do. Click to keep it paused.' : 'Reading time on this visit. Click to pause.'; if (c.title !== tip) { c.title = tip; c.setAttribute('aria-label', `Reading clock, ${c.textContent}. ${tip}`); } });
  $('#clock').addEventListener('click', toggleClock);

  // select text -> highlight, note, or question
  pagesEl.addEventListener('mouseup', () => setTimeout(() => {
    const sel = getSelection(); kill(); if (!sel || sel.isCollapsed) return;
    const range = sel.getRangeAt(0), pg = range.startContainer.parentElement?.closest('.pg'), text = sel.toString().trim();
    if (!pg || !text) return;
    engaged();
    const pr = pg.getBoundingClientRect(), rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1 && r.top >= pr.top - 2 && r.bottom <= pr.bottom + 2).map(r => [(r.left - pr.left) / pr.width, (r.top - pr.top) / pr.height, r.width / pr.width, r.height / pr.height]);
    if (!rects.length) return;
    const last = range.getBoundingClientRect();
    pop = document.createElement('div'); pop.className = 'selpop';
    pop.innerHTML = '<button class="btn sm acc" data-ask="1">Ask about this</button><button class="btn sm" data-c="yellow" data-note="1">Add a note</button>' + Object.entries(COLORS).map(([k, v]) => `<button class="c" data-c="${k}" title="Highlight in ${k}" aria-label="Highlight in ${k}" style="background:${v}"></button>`).join('');
    const known = text.length < 120 ? findTerms(text, d.id) : [], many = known.length > 1;  // a word they've met before shows its meanings straight away
    if (known.length) pop.insertAdjacentHTML('beforeend', `${known.map(t => `<div class="def"><b>${esc(t.title)}</b>${t.aka ? ` <span class="sub">${esc(t.aka)}</span>` : ''}${many && t.paper === d.id ? ' <span class="pill">This paper</span>' : ''}<p>${esc(short(t.text.replace(/[#*_`>]+/g, ''), many ? 160 : 260)) || 'No meaning written yet.'}</p><button class="link" data-term="${esc(t.id)}" aria-label="Edit ${esc(t.aka || t.title)}">Edit</button></div>`).join('')}<div class="def"><button class="link" data-term="">Add another meaning</button></div>`);
    else if (text.length < 120) $('[data-note]', pop).insertAdjacentHTML('afterend', '<button class="btn sm" data-term="">Add to glossary</button>');
    pop.style.left = Math.max(8, Math.min(innerWidth - 550, last.left)) + 'px'; document.body.append(pop); pop.style.top = (last.top - pop.offsetHeight - 8 > 8 ? last.top - pop.offsetHeight - 8 : last.bottom + 8) + 'px';
    $$('button', pop).forEach(b => b.addEventListener('mousedown', guard(async e => {
      e.preventDefault(); e.stopPropagation(); const page = +pg.dataset.n, merged = inColumns(d.id, page, merge(rects)); kill();
      if (b.dataset.term !== undefined) { sel.removeAllRanges(); const t = S.term.get(b.dataset.term); return termBox(t ? { term: t } : { title: known.length ? termName(text) : text, spot: { paper: d.id, page, y: merged[0][1] } }); }
      if (b.dataset.ask) { sel.removeAllRanges(); const g = document.createElement('div'); g.className = 'ql1 open'; g.innerHTML = merged.map(r => `<i style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%"></i>`).join(''); pg.append(g); return askBox(last, { paper: d.id, page, y: merged[0][1], quote: text, rects: merged }, { saved: hooks.asked, closed: () => g.remove() }); }
      const a = { id: Math.random().toString(36).slice(2, 10), page, rects: merged, text, note: '', color: b.dataset.c, created: today() };
      if (b.dataset.note) { sel.removeAllRanges(); return noteBox(a, last); }
      ann.items.push(a); sel.removeAllRanges(); await save(); marks(page); list(); toast('Highlight saved');
    })));
  }, 10));
  const away = e => { if (e.target.closest?.('dialog')) return; if (pop && !pop.contains(e.target)) kill(); if (nb && !nb.contains(e.target) && !nb.dirty()) closeNote(); };
  document.addEventListener('mousedown', away);
  const redraw = () => divs.forEach((_, i) => marks(i + 1));
  addEventListener('casebook-state', redraw);
  addEventListener('hashchange', () => { closeBox(); kill(); closeNote(); cites.close(); document.removeEventListener('mousedown', away); removeEventListener('casebook-state', redraw); io.disconnect(); doc.destroy().catch(() => {}); }, { once: true });

  const cites = citations(doc, pagesEl, { go, pos: () => pos });
  layout(); list();
  const pl = S.paper.get(d.id)?.place;
  if (+params.get('page')) go(+params.get('page'), +params.get('y') || 0, params.get('at') || ''); else if (pl) go(pl.page, pl.y, false); else here();
  fixTitle(doc, d);
  // lists and numbers follow the columns, so the pages with something on them are looked at first
  Promise.all([...new Set([...ann.items, ...S.questions.filter(q => q.paper === d.id && q.page)].map(a => a.page))].filter(n => n >= 1 && n <= doc.numPages).map(n => columns(n).catch(() => false))).then(l => { if (l.some(Boolean) && pagesEl.isConnected) { list(); dispatchEvent(new Event('casebook-state')); } });
  /** Scroll to a question and open it there. */
  const showQuestion = q => { go(q.page, q.y, 'q:' + q.id); const top = samePlace(q) ? S.question.get(q.parent) : q; setTimeout(() => { const p = $(`.qpin[data-q="${CSS.escape(top.id)}"]`, pagesEl); questionBox(q.id, p ? p.getBoundingClientRect() : { left: 200, top: 120, bottom: 140 }); }, 350); };
  return { go, pos: () => pos, redraw, askPage, showQuestion, note: noteBox, remove: guard(remove) };
}
// Earlier versions put spaces inside words when a PDF splits them. A title nobody has edited since is put right.
async function fixTitle(doc, d) {
  try {
    const items = (await (await doc.getPage(1)).getTextContent()).items, good = guessTitle(items);
    if (!good || good === d.meta.title || oldGuess(items) !== d.meta.title || good.replace(/\s/g, '') !== d.meta.title.replace(/\s/g, '')) return;
    await api('paper', { key: d.id, meta: { title: good } }, 'PUT'); d.meta.title = good; await refresh(); const h = $('.paper h1'); if (h) h.textContent = good;
  } catch (e) { console.warn('title not checked', e); }
}
