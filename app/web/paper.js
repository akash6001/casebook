// One paper: overview, what to know first, questions, Claude's notes and code,
// beside the PDF.
import { $, $$, S, api, authors, byline, copy, dialog, dur, esc, tagPill, guard, STATUS, ICON, menu, ownWords, paperUrl, plural, refresh, setMain, toast, today, trash, md, wireMd, slug } from './ui.js';
import { openReader, readerHtml } from './reader.js';
import { ask } from './trail.js';
import { questionTree } from './questions.js';
import { noteCard, pasteNote } from './notes.js';
import { codePanel } from './code.js';
import { paperTags } from './tags.js';
import { claudeMenu, wireClaude } from './claude.js';

export const statusSelect = (p, cls = '') => `<select class="inp ${cls}" data-status="${p.id}" aria-label="Reading status">${['to-read', 'reading', 'read'].map(x => `<option value="${x}"${p.meta.status === x ? ' selected' : ''}>${STATUS[x]}</option>`).join('')}</select>`;
export function wireStatus(el, then) { $$('[data-status]', el).forEach(s => s.addEventListener('change', guard(async () => { await api('paper', { key: s.dataset.status, meta: { status: s.value }, date: today() }, 'PUT'); await refresh(); toast('Marked as ' + STATUS[s.value].toLowerCase()); then?.(); }))); }
export async function viewPaper(key, params) {
  const d = await api('paper?key=' + encodeURIComponent(key)), m = d.meta;
  let code = d.code, reader = null, tab = { first: 'tags' }[params.get('tab')] || params.get('tab') || 'about', fresh = '';
  const ext = [m.doi && `<a href="https://doi.org/${esc(m.doi)}" target="_blank" rel="noopener noreferrer">DOI</a>`, m.arxiv && `<a href="https://arxiv.org/abs/${esc(m.arxiv)}" target="_blank" rel="noopener noreferrer">arXiv</a>`].filter(Boolean).join(' · ');
  const el = setMain(`<div class="paper${!d.hasPdf ? ' nopdf' : localStorage.getItem('pd.noside') ? ' noside' : ''}" id="pp"><div class="side1">
     <h1>${esc(m.title)}</h1><p class="sub" style="margin:0 0 10px" title="${esc((m.authors || []).join('; '))}">${esc([authors(m.authors), m.year, m.venue].filter(Boolean).join(' · '))}${ext ? ' · ' + ext : ''}</p>
     <div class="toolbar" style="margin:0 0 8px">${statusSelect(d)}${d.hasPdf ? '' : '<button class="btn pri" id="askb">Ask a question</button>'}<span style="flex:1"></span>${menu(ICON.more, '<button id="ed">Edit details</button><button id="bib">Copy BibTeX</button><button id="cite">Copy citation link</button><button id="del" class="danger">Delete paper</button>', 'right')}</div>
     <div class="tabs" role="tablist" id="tabs"></div><div id="panel" role="tabpanel"></div></div>
     ${d.hasPdf ? readerHtml : `<label class="drop" id="drop" style="cursor:pointer;padding:40px;max-width:640px"><b style="color:var(--ink)">This paper has no PDF yet</b><br>Drop it here or choose the file<br><br><span class="btn pri">Choose the PDF</span><input type="file" accept="application/pdf" hidden id="file"></label>`}</div>`, true);
  wireStatus(el);
  const panel = $('#panel'), me = () => S.paper.get(key);
  const notes = () => S.notes.filter(n => n.on === 'paper:' + key).sort((a, b) => b.id.startsWith('hub-') - a.id.startsWith('hub-') ? a.id.startsWith('hub-') - b.id.startsWith('hub-') : b.id.localeCompare(a.id)), qs = () => S.questions.filter(q => q.paper === key);
  const drawTabs = () => {
    const weak = me().first.length, open = qs().filter(q => q.status === 'open').length;
    $('#tabs').innerHTML = [['about', 'Notes', ''], ['tags', 'Tags', weak ? weak + ' to know' : ''], ['questions', 'Questions', qs().length ? (open || '✓') : ''], ['claude', 'Claude', notes().length || ''], ['code', 'Code', code.files.length || '']]
      .map(([k, t, n]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${t}${n ? `<span class="n">${n}</span>` : ''}</button>`).join('');
    $$('#tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.t)));
  };
  const show = t => { if (typeof S.dirty === 'function' && S.dirty() && !confirm('You have unsaved words here. Leave them?')) return; S.dirty = false; tab = t; drawTabs(); draw(); };
  const draw = () => ({ about, first: tags, tags, questions, claude, code: codeTab }[tab] || about)();

  function about() {
    const p = me(), done = Object.values(p.pages).filter(s => s >= 20).length;
    const ab = /^## Abstract\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(d.body), rest = d.body.replace(ab?.[0] || '', '').trim();
    panel.innerHTML = `<div id="own"></div>${ab ? `<details class="card" style="margin-bottom:12px;padding:11px 14px"><summary style="cursor:pointer;font-weight:600">Abstract</summary><div class="md">${md(ab[1])}</div></details>` : ''}
      ${p.meta.tags.length ? `<div class="chips">${p.meta.tags.map(tagPill).join('')}</div>` : ''}
      <label class="f">Reading time</label><p style="margin:0;font-size:14.5px">${p.secs ? dur(p.secs) : 'Not started'}${p.place?.of && p.secs ? `, ${done} of ${plural(p.place.of, 'page')} read` : ''}</p><div id="heat"></div>`;
    ownWords($('#own'), { title: 'My notes', text: rest.replace(/^## My notes[ \t]*\n?/, '').trim(), hint: 'Your notes on this paper', ready: true, save: async v => { const r = await api('paper', { key, body: (ab ? ab[0].trim() + '\n\n' : '') + '## My notes\n\n' + v, base: d.body }, 'PUT'); d.body = r.body; } });
    const max = Math.max(...Object.values(p.pages), 1);
    if (p.place?.of && p.place.of <= 60) $('#heat').innerHTML = `<p class="sub" style="margin:10px 0 6px">Time on each page: darker means longer.</p><div class="heat">${Array.from({ length: p.place.of }, (_, i) => { const s = p.pages[i + 1] || 0; return `<a href="${paperUrl(key, i + 1)}" title="p. ${i + 1}: ${dur(s)}" style="background:color-mix(in srgb,var(--teal) ${Math.round(s / max * 42)}%,var(--panel))">${i + 1}</a>`; }).join('')}</div>`;
  }
  function tags() { paperTags(panel, key, () => { drawTabs(); if (tab === 'tags') tags(); }); }
  function questions() {
    panel.innerHTML = qs().length ? questionTree(qs()) : '<p class="sub">No questions yet. Select a passage in the paper and choose “Ask about this”.</p>';
  }
  async function claude() {
    panel.innerHTML = `${notes().length ? '' : '<p class="sub">Copy a message for Claude, then paste the note it writes here. It stays apart from your own words.</p>'}<div class="toolbar" style="margin:0 0 12px">${claudeMenu()}<button class="btn" id="paste">Paste a Claude note</button></div>`; wireClaude(panel, [key]); $('#paste').addEventListener('click', paste);
    for (const n of notes()) { const box = document.createElement('div'); panel.append(box); await noteCard(box, n.id, { open: fresh ? n.id === fresh : notes().length === 1, changed: () => show('claude') }); }
  }
  function codeTab() { codePanel(panel, key, code, { page: () => reader?.pos().page || 0, goPage: n => reader?.go(n), changed: c => { code = c; drawTabs(); reader?.redraw(); } }); }

  $('#bib').addEventListener('click', guard(async () => copy(await api('bibtex?keys=' + key), 'BibTeX copied')));
  $('#cite').addEventListener('click', () => copy(`[@${key}]`, `Copied [@${key}]. Paste it into any note to link here.`));
  $('#ed').addEventListener('click', () => editDetails(key, m, () => viewPaper(key, params)));
  $('#del').addEventListener('click', guard(() => trash('paper', key, `“${m.title}”, with its PDF and highlights`, '#/papers')));
  const paste = () => pasteNote({ paper: key, done: r => { if (r.on === 'paper:' + key) { fresh = r.id; show('claude'); } else drawTabs(); } });
  const askHere = () => { const s = reader?.pos(); ask({ paper: key, page: s?.page || 0, y: s?.y || 0 }); };
  $('#askb')?.addEventListener('click', askHere);
  drawTabs(); draw();
  if (d.hasPdf) reader = await openReader(d, params, {
    code: () => code.files, tab: show,
    toNotes: async q => { const body = d.body.trimEnd() + (/^## My notes/m.test(d.body) ? '' : '\n\n## My notes') + '\n\n' + q + '\n'; const r = await api('paper', { key, body, base: d.body }, 'PUT'); d.body = r.body; if (tab === 'about') draw(); toast('Added to your notes'); }
  });
  else {
    const take = guard(async f => { if (!f) return; const u = await api('upload', await f.arrayBuffer()); await api('attach', { key, upload: u.upload }); await refresh(); viewPaper(key, params); });
    const z = $('#drop'); z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); }); z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files[0]); }); $('#file').addEventListener('change', e => take(e.target.files[0]));
  }
  return { ask: askHere };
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
