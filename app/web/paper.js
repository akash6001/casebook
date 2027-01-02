// One paper: its tags, notes, questions and related papers,
// beside the PDF.
import { toBooks, toPapers } from './books.js';
import { relatedPanel } from './related.js';
import { resetPapers } from './reset.js';
import { $, $$, S, api, authors, byline, when, copy, dialog, dur, esc, guard, STATUS, ICON, menu, ownWords, paperUrl, plural, refresh, setMain, toast, today, trash, md, wireMd, short, slug, mayLeave } from './ui.js';
import { COLORS, inOrder, openReader, readerHtml } from './reader.js';
import { ask } from './trail.js';
import { questionBox, questionList } from './qbox.js';
import { addTags, noteCard, pasteNote } from './notes.js';
import { paperTags } from './tags.js';
import { promptMenu, wirePrompts } from './prompts.js';

export const statusSelect = (p, cls = '') => `<select class="inp ${cls}" data-status="${p.id}" aria-label="Reading status">${['to-read', 'reading', 'read'].map(x => `<option value="${x}"${p.meta.status === x ? ' selected' : ''}>${STATUS[x]}</option>`).join('')}</select>`;
export function wireStatus(el, then) { $$('[data-status]', el).forEach(s => s.addEventListener('change', guard(async () => { await api('paper', { key: s.dataset.status, meta: { status: s.value }, date: today() }, 'PUT'); await refresh(); toast('Marked as ' + STATUS[s.value].toLowerCase()); then?.(); }))); }
export async function viewPaper(key, params) {
  const d = await api('paper?key=' + encodeURIComponent(key)), m = d.meta;
  const before = S.paper.get(key)?.opened || '';  // the visit before this one
  api('opened?key=' + encodeURIComponent(key), {}, 'PUT').then(r => { const p = S.paper.get(key); if (p) p.opened = r.opened; }).catch(() => {});
  let reader = null, to = { first: 'tags', claude: 'ai' }[params.get('tab')] || params.get('tab') || '', tab = to === 'questions' || to === 'related' && !d.book ? to : 'about';
  const hidden = !to && localStorage.getItem('casebook.noside');  // a link to one of the tabs shows the notes, for this visit
  const ext = [m.doi && `<a href="https://doi.org/${esc(m.doi)}" target="_blank" rel="noopener noreferrer">DOI</a>`, m.arxiv && `<a href="https://arxiv.org/abs/${esc(m.arxiv)}" target="_blank" rel="noopener noreferrer">arXiv</a>`].filter(Boolean).join(' · ');
  const el = setMain(`<div class="paper${!d.hasPdf ? ' nopdf' : hidden ? ' noside' : ''}" id="pp"><div class="side1">
     <div class="ptop"><h1>${esc(m.title)}</h1>${menu(ICON.more, `<button id="ed">Edit details</button><button id="bib">Copy BibTeX</button><button id="cite">Copy citation link</button><button id="shelf">${d.book ? 'Move to Papers' : 'Move to Books'}</button><button id="rsp" class="danger">Reset ${d.book ? 'book' : 'paper'}</button><button id="del" class="danger">Delete ${d.book ? 'book' : 'paper'}</button>`, 'right')}</div><p class="sub" style="margin:0 0 10px" title="${esc((m.authors || []).join('; '))}">${esc([authors(m.authors), m.year, m.venue].filter(Boolean).join(' · '))}${ext ? ' · ' + ext : ''}</p>
     <div class="chips ptags">${d.book ? `<button class="btn" id="fold" title="Change folder">${ICON.folder}${esc(d.folder || 'No folder')}</button>` : statusSelect(d)}<span id="ptags"></span></div>
     <div class="tabs" role="tablist" id="tabs"></div><div id="panel" role="tabpanel"></div></div>
     ${d.hasPdf ? readerHtml : `<label class="drop" id="drop" style="cursor:pointer;padding:40px"><b style="color:var(--ink)">This paper has no PDF yet</b><br>Drop it here or choose the file<br><br><span class="btn pri">Choose the PDF</span><input type="file" accept="application/pdf" hidden id="file"></label>`}</div>`, true);
  wireStatus(el);
  const panel = $('#panel'), me = () => S.paper.get(key);
  const tags = paperTags($('#ptags'), key), opened = new Set();  // the AI notes that are open
  const notes = () => S.notes.filter(n => n.on === 'paper:' + key).sort((a, b) => b.id.startsWith('hub-') - a.id.startsWith('hub-') ? a.id.startsWith('hub-') - b.id.startsWith('hub-') : b.id.localeCompare(a.id)), qs = () => S.questions.filter(q => q.paper === key);
  const drawTabs = () => {
    const open = qs().filter(q => q.status === 'open').length;
    $('#tabs').innerHTML = [['about', 'Notes', ''], ['questions', 'Questions', qs().length ? (open || '✓') : ''], ...(d.book ? [] : [['related', 'Related', '']])]
      .map(([k, t, n]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${t}${n ? `<span class="n">${n}</span>` : ''}</button>`).join('');
    $$('#tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.t)));
  };
  const show = async t => { if (!await mayLeave()) return; S.dirty = false; tab = t; drawTabs(); draw(); };
  const draw = () => ({ about, questions, related: () => relatedPanel(panel, key) })[tab]();

  const toNotes = async q => {
    if (typeof S.dirty === 'function' && S.dirty()) return toast('Save or cancel what you\'re writing first.');
    const body = d.body.trimEnd() + (/^## My notes/m.test(d.body) ? '' : '\n\n## My notes') + '\n\n' + q + '\n', r = await api('paper', { key, body, base: d.body }, 'PUT'); d.body = r.body; if (tab === 'about') draw(); toast('Added to your notes');
  };
  // every highlight with its note, under the person's own notes. A click shows it in the PDF
  const highlights = () => {
    const box = $('#hls'), l = inOrder(d.annotations.items, key); if (!box) return;
    box.innerHTML = l.length ? `<h3 class="tgh">Highlights <span class="sub">${l.length}</span></h3><div class="hls">${l.map((a, i) => { const y = a.rects?.[0]?.[1] || 0; return `<div data-i="${i}" style="--hc:${COLORS[a.color] || COLORS.yellow}"><a class="${a.note ? 'noted' : ''}" href="${paperUrl(key, a.page, y && y.toFixed(4), '', 'h:' + a.id)}"><q>${esc(short(a.text.replace(/\s+/g, ' ').trim(), 300))}</q>${a.note ? `<span class="hn">${esc(a.note)}</span>` : ''}<small>p. ${esc(a.page)}</small></a>${reader ? menu(ICON.more, `<button data-hn>${a.note ? 'Edit note' : 'Add a note'}</button><button data-hc>Copy to My notes</button><button data-hd class="danger">Delete</button>`, 'right') : ''}</div>`; }).join('')}</div>` : '';
    $$('.hls>div', box).forEach(r => {
      const a = l[r.dataset.i], on = (s, f) => $(s, r)?.addEventListener('click', f); $('summary', r)?.setAttribute('aria-label', 'More for ' + short(a.text, 50));
      on('a', e => { if (!reader || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); reader.go(a.page, a.rects?.[0]?.[1] || 0, 'h:' + a.id); });
      on('[data-hn]', () => reader.note(a, r.getBoundingClientRect())); on('[data-hd]', () => reader.remove(a));
      on('[data-hc]', guard(() => toNotes(`> ${a.text.replace(/\s+/g, ' ').trim()} [@${key}, p. ${a.page}]${a.note ? '\n\n' + a.note : ''}`)));
    });
  };
  const annotated = () => d.annotations.changed || (d.annotations.items || []).map(a => a.created || '').sort().pop() || '';
  function about() {
    const p = me(), done = Object.values(p.pages).filter(s => s >= 20).length;
    const ab = /^## Abstract\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(d.body), rest = d.body.replace(ab?.[0] || '', '').trim();
    panel.innerHTML = `<div id="own"></div><section id="ai" aria-label="AI notes"></section><div id="hls"></div>${ab ? `<details class="card" style="margin-bottom:12px;padding:11px 14px"><summary style="cursor:pointer;font-weight:600">Abstract</summary><div class="md">${md(ab[1])}</div></details>` : ''}
      <label class="f">Reading time</label><p style="margin:0;font-size:14.5px">${p.secs ? dur(p.secs) : 'Not started'}${p.place?.of && p.secs ? `, ${done} of ${plural(p.place.of, 'page')} read` : ''}</p><div id="pgs"></div>
      <label class="f">Dates</label><dl class="facts">${[['Added', p.meta.added], ['Last opened', before, 'First time now'], ['Last annotated', annotated(), 'Not yet'], ...(p.meta.finished ? [['Finished', p.meta.finished]] : [])].map(([k, v, none]) => `<dt>${k}</dt><dd title="${esc(String(v || '').replace('T', ' ').slice(0, 16))}">${esc(when(v) || none || 'Unknown')}</dd>`).join('')}</dl>`;
    ownWords($('#own'), { at: 'paper:' + key, title: 'My notes', shown: el => addTags(el, key), text: rest.replace(/^## My notes[ \t]*\n?/, '').trim(), hint: 'Your notes on this paper', ready: true, save: async v => { const r = await api('paper', { key, body: (ab ? ab[0].trim() + '\n\n' : '') + '## My notes\n\n' + v, base: d.body }, 'PUT'); d.body = r.body; } });
    ai(); highlights();
    // one bar for the whole paper, filled where they've read, and the pages that took longest
    const slow = Object.entries(p.pages).filter(([, s]) => s >= 60).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (p.place?.of && done) $('#pgs').innerHTML = `<div class="pgs" role="img" aria-label="${done} of ${plural(p.place.of, 'page')} read">${Array.from({ length: p.place.of }, (_, i) => `<i${(p.pages[i + 1] || 0) >= 20 ? ' class="on"' : ''}></i>`).join('')}</div>${slow.length ? `<p class="sub" style="margin:6px 0 0">Longest on ${slow.map(([n, s]) => `<a href="${paperUrl(key, n)}">page ${n}</a> (${dur(s)})`).join(', ')}</p>` : ''}`;
  }
  let qlist = null;
  // keep the list right when a question changes on the page
  const sync = () => { if (!panel.isConnected) return removeEventListener('casebook-state', sync); if (!me()) return; drawTabs(); tags.draw(); if (tab === 'questions' && qlist && !qlist.busy() && !panel.contains(document.activeElement)) qlist.draw(); };
  addEventListener('casebook-state', sync);
  function questions() {
    qlist = questionList(panel, { key, ask: () => { const s = reader?.pos(); return { paper: key, page: s?.page || 0, y: s?.y || 0 }; }, show: q => q.page && reader ? reader.showQuestion(q) : questionBox(q.id, panel.getBoundingClientRect()), empty: d.hasPdf ? 'Or select a passage in the paper and choose “Ask about this”.' : '' });
  }
  /** The AI notes, between the person's own notes and their highlights, folded up so that the two never run together. */
  let drawn = Promise.resolve(), turn = 0;
  const ai = () => drawn = (async () => {
    const el = $('#ai'), l = notes(), my = ++turn; if (!el) return;
    const head = () => {
      el.innerHTML = `<div class="aihead"><h3 class="tgh">AI notes${l.length ? ` <span class="sub">${l.length}</span>` : ''}</h3>${promptMenu()}<button class="btn sm" id="paste">Paste an AI note</button></div>${l.length ? '' : '<p class="sub">Copy a message for the AI, then paste the note it writes here. It stays apart from your own words.</p>'}`;
      wirePrompts(el, [key]); $('#paste').addEventListener('click', paste);
    };
    if (!el.firstChild) head();
    const cards = await Promise.all(l.map(async n => {
      const c = document.createElement('div'); c.dataset.n = n.id; await noteCard(c, n.id, { open: opened.has(n.id), changed: ai });
      $('details', c).addEventListener('toggle', e => e.target.open ? opened.add(n.id) : opened.delete(n.id)); return c;
    }));
    if (my !== turn || !el.isConnected) return;
    if (l.length) { head(); el.append(...cards); }
  })().catch(e => toast(e.message));

  $('#bib').addEventListener('click', guard(async () => copy(await api('bibtex?keys=' + key), 'BibTeX copied')));
  $('#cite').addEventListener('click', () => copy(`[@${key}]`, `Copied [@${key}]. Paste it into any note to link here.`));
  $('#ed').addEventListener('click', () => editDetails(key, m, () => viewPaper(key, params)));
  const reopen = () => dispatchEvent(new HashChangeEvent('hashchange')), clean = () => !(typeof S.dirty === 'function' && S.dirty()) || (toast('Save or cancel what you\'re writing first.'), false);
  $('#fold')?.addEventListener('click', guard(async () => { if (clean() && await toBooks([key])) reopen(); }));
  $('#shelf').addEventListener('click', guard(async () => { if (clean() && await (d.book ? toPapers([key]) : toBooks([key]))) reopen(); }));
  $('#rsp').addEventListener('click', () => resetPapers([key]));
  $('#del').addEventListener('click', guard(() => trash('paper', key, `“${m.title}”, with its PDF and highlights`, d.book ? '#/books' : '#/papers')));
  const paste = () => pasteNote({ paper: key, done: async r => { if (r.on !== 'paper:' + key) return drawTabs(); opened.add(r.id); if (tab === 'about') await ai(); else await show('about'); $(`#ai [data-n="${CSS.escape(r.id)}"]`)?.scrollIntoView({ block: 'nearest' }); } });
  const askHere = () => { if (reader) return reader.askPage(); const s = reader?.pos(); ask({ paper: key, page: s?.page || 0, y: s?.y || 0 }); };
  if (to === 'ai' && notes().length === 1) opened.add(notes()[0].id);
  drawTabs(); draw();
  if (to === 'tags') tags.look(); else if (to === 'ai') drawn.then(() => $('#ai')?.scrollIntoView({ block: 'nearest' }));
  if (params.get('fix')) editDetails(key, m, () => { history.replaceState(null, '', paperUrl(key)); viewPaper(key, new URLSearchParams()); });
  if (d.hasPdf) reader = await openReader(d, params, {
    tab: show, marked: highlights, asked: () => { if (!(typeof S.dirty === 'function' && S.dirty())) show('questions'); }
  });
  if (reader) highlights();  // now that they can be changed
  if (!d.hasPdf) {
    const take = guard(async f => { if (!f) return; const u = await api('upload', await f.arrayBuffer()); await api('attach', { key, upload: u.upload }); await refresh(); viewPaper(key, params); });
    const z = $('#drop'); z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); }); z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files[0]); }); $('#file').addEventListener('change', e => take(e.target.files[0]));
  }
  return { ask: askHere, spot: () => { const s = reader?.pos(); return { paper: key, page: s?.page || 0, y: s?.y || 0 }; } };
}
const DETAILS = [['title', 'Title'], ['authors', 'Authors (Last, First; …)'], ['year', 'Year'], ['venue', 'Journal or conference'], ['volume', 'Volume'], ['number', 'Issue'], ['pages', 'Pages'], ['doi', 'DOI'], ['arxiv', 'arXiv id'], ['url', 'Web address'], ['kind', 'Kind'], ['bibtype', 'BibTeX type']];
function editDetails(key, m, done) {
  const v = (x, k) => k === 'authors' ? (x.authors || []).join('; ') : x[k] ?? '';
  const d = dialog('Paper details', `<div class="form">${DETAILS.map(([k, l]) => `<label for="e_${k}">${l}</label><input id="e_${k}" value="${esc(v(m, k))}">`).join('')}</div><div class="toolbar" style="margin-top:12px"><button class="btn" id="fill">Fill in from the DOI or arXiv id</button><span id="fm" class="sub"></span></div>`, '<button class="btn pri" id="es">Save</button>');
  $('#fill', d).addEventListener('click', guard(async () => {
    const ax = $('#e_arxiv', d).value.trim(), doi = $('#e_doi', d).value.trim(); if (!ax && !doi) { $('#fm', d).textContent = 'Type a DOI or an arXiv id first.'; return; }
    $('#fm', d).textContent = 'Looking…'; const r = await api('lookup', { text: doi || 'arXiv:' + ax });
    if (r.error) { $('#fm', d).textContent = r.error; return; }
    for (const [k] of DETAILS) if (v(r.meta, k)) $('#e_' + k, d).value = v(r.meta, k); $('#fm', d).textContent = 'Filled in. Check it, then save.';
  }));
  $('#es', d).addEventListener('click', guard(async () => {
    const meta = Object.fromEntries(DETAILS.map(([k]) => [k, $('#e_' + k, d).value.trim()])); if (!meta.title) return toast('The paper needs a title.');
    meta.authors = meta.authors.split(';').map(s => s.trim()).filter(Boolean); if (/^\d{4}$/.test(meta.year)) meta.year = +meta.year;
    await api('paper', { key, meta }, 'PUT'); await refresh(); d.close(); toast('Saved'); done();
  }));
}
