// All papers in one table, and every way of adding them.
import { $, $$, S, STATUS, api, authors, byline, slug, tagPill, dialog, dur, esc, guard, paperUrl, plural, refresh, setMain, tagUrl, toast, when } from './ui.js';
import { toBooks } from './books.js';
import { resetPapers } from './reset.js';
import { statusSelect, wireStatus } from './paper.js';
import { tagNames } from './tags.js';
import { pdfjs } from './reader.js';
import { askAI } from './prompts.js';
import { guessTitle, joined } from './pdftext.js';

const tagOptions = () => '<option value="">Any tag</option>' + tagNames().map(t => `<option>${esc(t)}</option>`).join('');
// what the list can be sorted by, and whether the first pick runs upwards
const SORTS = { added: ['Date added', -1, 'Added'], opened: ['Last opened', -1, 'Opened'], annotated: ['Last annotated', -1, 'Annotated'], title: ['Title', 1], status: ['Status', 1], open: ['Open questions', -1], secs: ['Reading time', -1] };
const papersOnly = () => S.papers.filter(p => !p.book);
export function viewPapers(params) {
  const st = JSON.parse(sessionStorage.getItem('pd.filter') || '{}'); if (params.get('tag')) st.tag = params.get('tag');
  const el = setMain(`<div class="pagehead"><h1>Papers</h1><a class="btn link" id="bib">Export BibTeX</a><button class="btn pri" id="add">Add papers</button></div>
    <div class="libbar"><input id="fq" type="search" placeholder="Find by title, author or tag" aria-label="Find papers" value="${esc(st.q || '')}">
      <details class="menu stay" id="fm"><summary class="btn">Filter</summary><div class="pop"><div class="form"><label for="fs">Status</label><select id="fs"><option value="">Any status</option>${Object.entries(STATUS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
      <label for="ft">Tag</label><select id="ft">${tagOptions()}</select>
      <label for="fr">Show</label><select id="fr"><option value="">Everything</option><option value="open">Has open questions</option><option value="nopdf">No PDF yet</option><option value="fix">Needs a look</option></select></div></div></details><select id="fo" aria-label="Sort by">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}">Sort: ${t.toLowerCase()}</option>`).join('')}</select><span class="chips" id="fa"></span><span class="sub" id="fc"></span></div>
    <div class="bulkbar" id="bb" hidden><b id="bn"></b><input class="inp" id="bt" list="btl" placeholder="Tag to add" aria-label="Tag to add"><datalist id="btl">${tagNames().map(t => `<option value="${esc(t)}">`).join('')}</datalist><label class="chk"><input type="checkbox" id="bf"> prerequisite</label><button class="btn pri" id="ba">Add tag</button><button class="btn" id="bc">Compare with AI</button><button class="btn" id="bs">Move to Books</button><button class="btn danger" id="br">Reset</button><button class="btn" id="bx">Untick all</button></div>
    <table class="ltable"><thead><tr><th style="width:30px"><input type="checkbox" id="all" aria-label="Tick every paper in the list"></th><th data-s="title"><button>Title</button></th><th data-s="status"><button>Status</button></th><th data-s="open"><button>Questions</button></th><th data-s="secs"><button>Time</button></th><th data-s="added" id="lastd"><button>Added</button></th></tr></thead><tbody id="tb"></tbody></table>`, true);
  $('#fs').value = st.status || ''; $('#ft').value = st.tag || ''; $('#fr').value = st.show || '';
  let sort = SORTS[st.sort] ? st.sort : 'added', dir = st.dir || -1, last = SORTS[sort][2] ? sort : 'added';
  // the last column shows the date that was sorted by most recently
  const heads = () => { if (SORTS[sort][2]) last = sort; const h = $('#lastd'); h.dataset.s = last; $('button', h).textContent = SORTS[last][2]; $('#fo').value = sort; $$('th[data-s]', el).forEach(x => x.setAttribute('aria-sort', x.dataset.s !== sort ? 'none' : dir > 0 ? 'ascending' : 'descending')); };
  const val = p => ({ title: p.meta.title.toLowerCase(), status: { reading: 0, 'to-read': 1, read: 2 }[p.meta.status], open: p.open, secs: p.secs, opened: p.opened || '', annotated: p.annotated || '', added: String(p.meta.added || '') + p.id })[sort];
  const day = p => last === 'added' ? p.meta.added : p[last], ticked = new Set();
  const bar = () => { $('#bb').hidden = !ticked.size; $('#bn').textContent = plural(ticked.size, 'paper'); $('#all').checked = !!ticked.size && $$('[data-k]', el).every(c => c.checked); };
  const rows = () => {
    const f = { q: $('#fq').value.toLowerCase(), status: $('#fs').value, tag: $('#ft').value, show: $('#fr').value, sort, dir }; sessionStorage.setItem('pd.filter', JSON.stringify(f));
    const l = papersOnly().filter(p => { const m = p.meta; return (!f.status || m.status === f.status) && (!f.tag || m.tags.some(t => slug(t) === slug(f.tag))) && (!f.show || (f.show === 'open' ? p.open : f.show === 'fix' ? p.trouble.length : !p.hasPdf)) && f.q.split(/\s+/).every(w => `${m.title} ${(m.authors || []).join(' ')} ${m.tags.join(' ')} ${m.year} ${p.id}`.toLowerCase().includes(w)); })
      .sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir);
    // what is filtered shows beside the button, and one click takes it off
    const set = ['fs', 'ft', 'fr'].map(i => $('#' + i)).filter(x => x.value), label = x => x.selectedOptions[0].textContent;
    $('#fa').innerHTML = set.map(x => `<button class="pill" data-off="${x.id}" aria-label="Remove the filter ${esc(label(x))}">${esc(label(x))} ×</button>`).join('');
    $$('[data-off]', el).forEach(b => b.addEventListener('click', () => { const x = $('#' + b.dataset.off); x.value = ''; x.dispatchEvent(new Event('input')); $('#fm summary').focus(); }));
    $('#fc').textContent = `${l.length} of ${papersOnly().length}`;
    $('#bib').href = '/api/bibtex?download=1&keys=' + l.map(p => p.id).join(',');
    $('#tb').innerHTML = l.map(p => { const done = Object.values(p.pages).filter(s => s >= 20).length; return `<tr class="st-${esc(p.meta.status)}"><td><input type="checkbox" data-k="${p.id}" aria-label="Tick ${esc(p.meta.title)}"${ticked.has(p.id) ? ' checked' : ''}></td><td><a href="${paperUrl(p.id)}">${esc(p.meta.title)}</a><small>${[esc(byline(p)), !p.hasPdf && 'no PDF', ...p.trouble.map(x => `<a class="fix${x === 'details' ? '' : ' bad'}" href="${paperUrl(p.id)}${x === 'details' ? '?fix=1' : ''}">${{ damaged: 'PDF is damaged, fix it', locked: 'PDF needs a password', details: 'details missing, fill in' }[x]}</a>`)].filter(Boolean).join(' · ')}</small>${p.meta.tags.length || p.first.length ? `<div class="tps" style="margin-top:4px">${p.meta.tags.filter(t => !p.first.includes(t)).slice(0, 3).map(t => tagPill(t)).join('')}${p.first.slice(0, 2).map(t => `<a class="pill weak" href="${tagUrl(t)}">${esc(t)} · prerequisite</a>`).join('')}${p.first.length > 2 ? `<span class="sub">+${plural(p.first.length - 2, 'more prerequisite')}</span>` : ''}</div>` : ''}</td>
      <td>${statusSelect(p)}</td><td>${p.open ? `<a class="pill open" href="${paperUrl(p.id, 0, 0, 'questions')}">${p.open} open</a>` : S.questions.some(q => q.paper === p.id) ? '<span class="pill answered">all answered</span>' : ''}</td>
      <td style="white-space:nowrap">${p.secs ? dur(p.secs) : ''}${p.place?.of ? `<div class="pbar" title="${done} of ${p.place.of} pages read"><i style="width:${Math.min(100, done / p.place.of * 100)}%"></i></div>` : ''}</td><td class="sub" style="white-space:nowrap" title="${esc(String(day(p) || '').replace('T', ' ').slice(0, 16))}">${esc(when(day(p)))}</td></tr>`; }).join('') || `<tr><td colspan="7" class="empty">${papersOnly().length ? 'No matches.' : 'No papers yet. “Add papers” takes a whole folder of PDFs at once.'}</td></tr>`;
    wireStatus($('#tb'), rows); bar();
    $$('[data-k]', el).forEach(c => c.addEventListener('change', () => { c.checked ? ticked.add(c.dataset.k) : ticked.delete(c.dataset.k); bar(); }));
  };
  ['#fq', '#fs', '#ft', '#fr'].forEach(s => $(s).addEventListener('input', rows));
  const sortBy = (k, d) => { sort = k; dir = d; heads(); rows(); };
  $('#fo').addEventListener('input', e => sortBy(e.target.value, SORTS[e.target.value][1]));
  $$('th[data-s]', el).forEach(h => h.addEventListener('click', () => sortBy(h.dataset.s, sort === h.dataset.s ? -dir : SORTS[h.dataset.s][1])));
  $('#all').addEventListener('change', e => { $$('[data-k]', el).forEach(c => e.target.checked ? ticked.add(c.dataset.k) : ticked.delete(c.dataset.k)); rows(); });
  $('#bc').addEventListener('click', () => ticked.size > 8 ? toast('Tick 8 papers or fewer to compare them.') : askAI('compare', [...ticked]));
  $('#bs').addEventListener('click', guard(async () => { if (await toBooks([...ticked])) { ticked.clear(); rows(); } }));
  $('#br').addEventListener('click', () => resetPapers([...ticked]));
  $('#bx').addEventListener('click', () => { ticked.clear(); rows(); });
  const tagAll = guard(async () => { const n = $('#bt').value.trim(); if (!n) return $('#bt').focus(); for (const t of n.split(',').map(s => s.trim()).filter(Boolean)) await api('tag/papers', { name: t, keys: [...ticked], first: $('#bf').checked }); await refresh(); const f = $('#ft').value; $('#ft').innerHTML = tagOptions(); $('#ft').value = f; toast(`Tagged ${plural(ticked.size, 'paper')}`); $('#bt').value = ''; rows(); });
  $('#ba').addEventListener('click', tagAll); $('#bt').addEventListener('keydown', e => e.key === 'Enter' && tagAll());
  $('#add').addEventListener('click', () => addPapers(rows)); heads(); rows();
  if (params.get('add')) addPapers(rows);
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let lastArxiv = 0;
export async function lookup(text) {  // arXiv asks programs to leave 3 seconds between requests
  if (/arxiv|\b\d{4}\.\d{4,5}\b/i.test(text)) { await wait(Math.max(0, lastArxiv + 3100 - Date.now())); lastArxiv = Date.now(); }
  return api('lookup', { text });
}
async function identify(file) {
  const buf = await file.arrayBuffer(), { upload } = await api('upload', buf.slice(0));
  let pages = 0, meta = { title: file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ') }, bad = '', note = 'Open it to check the details: no arXiv id or DOI was found in it.';
  try {
    const doc = await (await pdfjs()).getDocument({ data: new Uint8Array(buf) }).promise, info = (pages = doc.numPages, await doc.getMetadata()).info || {};
    if (info.Title && info.Title.length > 12 && !/\.(docx?|tex|dvi|pdf)$|^microsoft word|untitled/i.test(info.Title)) meta.title = info.Title;
    if (info.Author) meta.authors = info.Author.split(/;| and /).map(s => s.trim()).filter(Boolean);
    const items = (await (await doc.getPage(1)).getTextContent()).items, t = joined(items); doc.destroy();
    if (!meta.title || meta.title === file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ')) meta.title = guessTitle(items) || meta.title;
    const ax = /arXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)/i.exec(t), doi = /\b(10\.\d{4,9}\/[^\s"<>]+)/.exec(t), id = ax ? 'arXiv:' + ax[1] : doi && doi[1].replace(/[.,;)]+$/, '');
    if (id) { const r = await lookup(id); if (r.offline) { note = `${id} was found in it, but looking it up didn't work. Open it to fix the title.`; if (ax) meta.arxiv = ax[1].replace(/v\d+$/, ''); else meta.doi = id; const y = /\b(20[0-4]\d|19[89]\d)\b/.exec(t); if (y && !meta.year) meta.year = +y[1]; } else { meta = r.meta; note = ''; } }
  } catch (e) { bad = e.name === 'PasswordException' ? 'locked' : e.name === 'InvalidPDFException' ? 'damaged' : ''; note = bad === 'locked' ? 'This PDF needs a password. Save a copy without one and add that instead.' : bad ? 'This PDF is damaged or only partly downloaded. Download it again, then open the paper here to replace it.' : 'Its text could not be read. Open it to fix the title.'; }
  delete meta._pdf_url; return { meta, upload, note, bad, pages };
}

const LONG = 150;  // pages: hardly any paper is this long
/** A table with a row for each name, at the end of el. The function it gives back fills in how one went, and returns that cell. */
export function addTable(el, names) {
  el.insertAdjacentHTML('beforeend', `<table class="bulk"><tbody>${names.map((n, i) => `<tr data-i="${i}"><td>${esc(n)}</td><td class="sub" style="width:46%">waiting</td></tr>`).join('')}</tbody></table>`);
  const cells = $$('td:last-child', el.lastElementChild); return (i, html) => { cells[i].innerHTML = html; return cells[i]; };
}
/**
 * What adds papers from files or text and says how it went. table(names) draws a row for each and gives back say(i, html); tell(html) shows one line.
 * undo(key) is the html that offers to take a new one back. book: they go to the Books page instead, in this folder.
 */
export function paperAdder({ table, tell, undo = () => '', book = false, folder = '' }) {
  const put = b => api('paper', book ? { ...b, meta: { ...b.meta, shelf: 'book', folder } } : b);
  const added = (r, extra) => r.duplicate ? (r.attached ? `<span class="ok">Already here, so its PDF was added.</span>` : 'Already here') : `<span class="ok">Added to ${book ? 'Books' : 'Papers'}</span> <a href="${paperUrl(r.key)}">open</a>${undo(r.key)}${extra || r.note ? `<br>${esc(extra || r.note)}` : ''}`;
  const pdfs = async files => {
    const say = table(files.map(f => f.name));
    for (let i = 0; i < files.length; i++) { say(i, 'reading…'); try { const x = await identify(files[i]); const r = await put({ meta: x.meta, upload: x.upload }); if (x.bad && !r.duplicate) await api('pdf-trouble?key=' + r.key, { why: x.bad }, 'PUT'); const c = say(i, `${esc(x.meta.title)}<br>${added(r, x.note)}`);
      if (book && r.duplicate && c) { await refresh(); if (!S.paper.get(r.key)?.book) { c.insertAdjacentHTML('beforeend', '<div class="isbook">It\'s in Papers now. <button class="btn sm">Move to Books</button></div>'); $('.isbook button', c).addEventListener('click', guard(async () => { await api('shelf', { keys: [r.key], shelf: 'book', folder }, 'PUT'); await refresh(); $('.isbook', c).textContent = 'Moved to Books.'; })); } }
      if (!book && !r.duplicate && x.pages >= LONG && c) { c.insertAdjacentHTML('beforeend', `<div class="isbook">It has ${x.pages} pages. Is it a book? <button class="btn sm">Move to Books</button></div>`); $('.isbook button', c).addEventListener('click', guard(async () => { await refresh(); if (await toBooks([r.key])) $('.isbook', c).textContent = 'Moved to Books.'; })); } } catch (e) { say(i, `<span class="err">${esc(e.message)}</span>`); } }
  };
  /** One link or reference, looked up. say(html) shows how it goes. */
  const one = async (text, say) => {
    say('looking…');
    try {
      const r = await lookup(text);
      if (r.sure && r.meta.have) return say('Already here');
      if (r.sure) return say(`${esc(r.meta.title)}<br>${added(await put({ meta: r.meta }))}`);
      // not certain: the person decides
      const c = say(`${esc(r.error || 'Not sure this is the one:')}<br><b>${esc(r.meta.title)}</b> ${esc(authors(r.meta.authors))} ${esc(r.meta.year || '')}<br><button class="btn sm">Add it</button>`);
      $('button', c)?.addEventListener('click', guard(async () => { say(added(await put({ meta: r.meta }))); }));
    } catch (e) { say(`<span class="err">${esc(e.message)}</span>`); }
  };
  const refs = async text => {
    if (isBib(text)) { const { added: a } = await api('bibtex', { text }), fresh = a.filter(x => !x.duplicate).map(x => x.key); if (book && fresh.length) await api('shelf', { keys: fresh, shelf: 'book', folder }, 'PUT'); const n = fresh.length; tell(`<p class="ok">Added ${plural(n, book ? 'book' : 'paper')}${a.length > n ? `. ${a.length - n} were already here` : ''}.</p>`); return true; }
    const { items } = await api('split', { text }); if (!items.length) return false;
    const say = table(items); for (let i = 0; i < items.length; i++) await one(items[i], html => say(i, html));
    return true;
  };
  return { pdfs, refs, one };
}
export const isBib = t => /^\s*@\w+\s*\{/m.test(t);
export const isPdf = f => /pdf$/i.test(f.type || f.name);

/** book: add to the Books page instead, in this folder. */
export function addPapers(done, { tab, files, book = false, folder = '' } = {}) {
  const d = dialog(!book ? 'Add papers' : folder ? `Add books to ${folder}` : 'Add books', `<div class="tabs" role="tablist">${[['pdf', 'PDF files'], ['ref', 'Links or references'], ['hub', 'Robotics hub']].map((t, i) => `<button role="tab" data-t="${t[0]}" aria-selected="${!i}">${t[1]}</button>`).join('')}</div>
    <div data-p="pdf"><div class="drop" id="dz" style="padding:34px">Drop as many PDFs as you like, or <label style="color:var(--acc);cursor:pointer;font-weight:600">choose files<input type="file" multiple accept="application/pdf" hidden id="df"></label></div></div>
    <div data-p="ref" hidden><textarea class="big" id="rt" placeholder="arXiv links or ids, DOIs, BibTeX, or a whole reference list copied from a paper"></textarea><div class="toolbar"><button class="btn pri" id="rg">Find and add</button></div></div>
    <div data-p="hub" hidden><div class="toolbar"><input class="inp" id="hf" style="flex:1" placeholder="Folder of your robotics hub"><button class="btn" id="hg">Look</button></div><div id="hl"></div></div>
    <div id="res"></div>`);
  const from = location.hash; d.addEventListener('close', () => refresh().then(() => location.hash === from && done()));
  const res = $('#res', d);
  $$('.tabs button', d).forEach(b => b.addEventListener('click', () => { $$('.tabs button', d).forEach(x => x.setAttribute('aria-selected', String(x === b))); $$('[data-p]', d).forEach(p => p.hidden = p.dataset.p !== b.dataset.t); res.innerHTML = ''; if (b.dataset.t === 'hub' && !$('#hl', d).innerHTML) hub(); }));
  const adder = paperAdder({ book, folder, tell: html => { res.innerHTML = html; }, table: names => { res.innerHTML = ''; return addTable(res, names); } });
  const pdfs = async files => {
    $('#dz', d).style.padding = '14px';
    files = files.filter(isPdf); if (!files.length) return toast('Those are not PDFs.');
    await adder.pdfs(files); toast('Done');
  };
  const z = $('#dz', d); z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); }); z.addEventListener('dragleave', () => z.classList.remove('over'));
  z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); pdfs([...e.dataTransfer.files]); }); $('#df', d).addEventListener('change', e => pdfs([...e.target.files]));

  $('#rg', d).addEventListener('click', guard(async () => { const t = $('#rt', d).value; if (!await adder.refs(t)) return toast('Paste at least one link or reference.'); if (!isBib(t)) toast('Done'); }));
  const hub = guard(async folder => {
    const h = await api('hub' + (folder ? '?folder=' + encodeURIComponent(folder) : '')), hl = $('#hl', d); $('#hf', d).value = h.folder;
    if (!h.papers.length) { hl.innerHTML = `<p class="sub">${h.folder ? 'No papers were found in that folder.' : 'Type the folder where you keep robotics-hub, then Look.'}</p>`; return; }
    hl.innerHTML = `<p class="sub">This copies entries with their PDFs, highlights and notes. Your hub isn't changed.</p><div class="toolbar"><button class="btn sm" data-all="1">Tick all</button><button class="btn sm" data-all="">Untick all</button></div><div style="max-height:300px;overflow:auto">${h.papers.map(p => `<label class="row" style="font-size:14px"><input type="checkbox" value="${esc(p.key)}"${p.have ? ' disabled' : !/^(book|solutions|notes)$/.test(p.kind) ? ' checked' : ''}><span class="grow">${esc(p.title)} <span class="sub">${esc(p.year)} · ${esc(p.kind)} · ${(p.size / 1e6).toFixed(1)} MB${p.have ? ' · already here' : ''}</span></span></label>`).join('')}</div><div class="toolbar"><button class="btn pri" id="hc">Copy the ticked ones</button></div>`;
    $$('[data-all]', hl).forEach(b => b.addEventListener('click', () => $$('input:not([disabled])', hl).forEach(c => c.checked = !!b.dataset.all)));
    $('#hc', hl).addEventListener('click', guard(async e => { const keys = $$('input:checked', hl).map(c => c.value); e.target.disabled = true; e.target.textContent = 'Copying…'; const r = await api('hub', { folder: h.folder, keys }); toast(`Copied ${plural(r.copied.length, 'entry').replace('entrys', 'entries')}`); hub(h.folder); }));
  });
  $('#hg', d).addEventListener('click', () => hub($('#hf', d).value.trim()));
  if (tab) $(`.tabs [data-t=${tab}]`, d).click(); if (files) pdfs(files);
}
