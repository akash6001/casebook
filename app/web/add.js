// The Add box: drop or paste anything, and it goes where it belongs.
import { $, $$, api, dialog, esc, guard, plural, refresh, toast } from './ui.js';
import { addTable, isBib, isPdf, paperAdder } from './papers.js';
import { codeUrl, saveFile, saveLink } from './code.js';
import { videoUrl } from './videos.js';

const VIDEO = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i, CODE = /^(https?:\/\/)?(www\.|gist\.)?github\.com\/[^/\s]/i, WEB = /^(https?:\/\/|www\.)[^\s/]+\.\S+$/i;
const ID = /\b10\.\d{4,9}\/\S|\barxiv(\.org\/|:\s*)\w|^(\[\d+\]\s*)?\d{4}\.\d{4,5}(v\d+)?$/i;
const isNote = t => /^\s*(?:[^\n]*\n)?\s*(?:(?:~{3,}|`{3,})\w*[ \t]*\n\s*)?(?:-{3,}[ \t]*\n\s*)?note[ \t]*:[ \t]*["']?(paper|concept|detour)\b/i.test(t) || /^#{1,4}[ \t]*in one line[ \t]*$/im.test(t);
/** A line from a list of references: a DOI or arXiv number, or a year with authors or a title in quotes. */
const isRef = l => !/\s.*\?$/.test(l) && (ID.test(l) || (/\b(19|20)\d\d\b/.test(l) && (/^(\[\d+\]|\d+\.)\s/.test(l) || /[“"].{8,}[”"]|\bet al\b/.test(l) || (l.match(/,/g) || []).length > 2)));

/** What pasted text holds: { note } or { bib }, or else { videos, code, papers, links, words }. */
export function sortOut(text) {
  const t = text.trim(); if (!t) return {};
  if (isNote(t)) return { note: t };
  if (isBib(t)) return { bib: t };
  const r = { videos: [], code: [], papers: '', links: [], words: '' }, rest = [];
  for (const line of t.split(/\r?\n/)) {
    const tidy = w => w.replace(/^[<(]+|[>),.;]+$/g, ''), parts = line.trim().split(/\s+/), ref = parts.length > 1 && isRef(line);
    const left = ref ? parts : parts.filter(w => { const l = tidy(w), to = VIDEO.test(l) ? r.videos : CODE.test(l) ? r.code : WEB.test(l) && !ID.test(l) ? r.links : null; if (to && !to.includes(l)) to.push(l); return !to; });
    if (left.length === parts.length) rest.push(line.trim()); else if (left.length) rest.push(left.join(' '));
  }
  const lines = rest.filter(Boolean);
  // a reference often runs over several lines, so one of them makes the whole of it a list
  if (lines.some(isRef) || (lines.length > 1 && isRef(lines.join(' ')))) r.papers = lines.join('\n'); else r.words = lines.join(' ');
  return r;
}
const goes = x => [x.videos?.length && `${plural(x.videos.length, 'link')} for Videos`, x.code?.length && `${plural(x.code.length, 'link')} for Code`, (x.papers || x.bib) && 'references for Papers', x.links?.length && `${plural(x.links.length, 'other link')}`].filter(Boolean);

/**
 * Open the box. `at` has: ask(title), term(title) and note(text), which open their own boxes with what was typed,
 * book and folder when Books is open, and done(), called at the end if anything was added.
 */
export function addBox({ ask, term, note, done, book = false, folder = '', files, text = '' }) {
  const d = dialog(!book ? 'Add' : folder ? `Add books to ${folder}` : 'Add books', `<div class="addbox"><textarea class="big" id="ax" aria-label="Paste or type what to add" placeholder="Paste a link, references or an AI note, or type a question or a term"></textarea>
      <div class="drop">Drop PDFs, scripts or any other files here, or <label class="link" tabindex="0">choose files<input type="file" multiple hidden id="af"></label></div></div>
    <div class="addgo"><span class="sub" id="as" role="status"></span><span id="aw" hidden><button class="btn" data-w="ask">Ask it as a question</button><button class="btn" data-w="term">Add to glossary</button><button class="btn" data-w="find">Find this paper</button></span><button class="btn pri" id="ag" disabled>Add</button></div>
    <div id="res"></div>`);
  const ax = $('#ax', d), res = $('#res', d), from = location.hash; let any = false;
  d.addEventListener('close', () => { if (any) refresh().then(() => location.hash === from && done?.()); });

  const undoer = (kind, id) => `<button class="link" data-undo="${kind}:${esc(id)}">undo</button>`;
  // the page a link opens has to know what was just added
  res.addEventListener('click', guard(async e => { const a = e.target.closest('a[href^="#"]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); await refresh(); if (location.hash === a.hash) d.close(); else location.hash = a.hash; }));
  res.addEventListener('click', guard(async e => { const b = e.target.closest('[data-undo]'); if (!b) return; const [kind, id] = b.dataset.undo.split(/:(.*)/s); b.disabled = true; await api(`item?kind=${kind}&id=${encodeURIComponent(id)}`, undefined, 'DELETE'); b.closest('td').innerHTML = 'Taken back. It\'s in the .trash folder.'; }));
  const table = names => addTable(res, names);
  const adder = paperAdder({ table, tell: html => res.insertAdjacentHTML('beforeend', html), undo: key => ' ' + undoer('paper', key), book, folder });
  const work = guard(async f => { any = true; await f(); });
  const each = async (names, f) => { const say = table(names); for (let i = 0; i < names.length; i++) { say(i, 'adding…'); try { await f(i, html => say(i, html)); } catch (e) { say(i, `<span class="err">${esc(e.message)}</span>`); } } };
  const where = (page, href, kind, id) => `<span class="ok">Added to ${page}</span> <a href="${href}">open</a> ${undoer(kind, id)}`;

  const video = async (link, say) => {
    const r = await api('video-check?link=' + encodeURIComponent(link)); if (r.have) return say(`Already in Videos <a href="${videoUrl(r.have)}">open</a>`);
    const save = async title => { const v = await api('video', { link, title, channel: r.channel || '', category: '', text: '' }); say(`${esc(title)}<br>${where('Videos', videoUrl(v.id), 'video', v.id)}`); };
    if (r.title) return save(r.title);
    const c = say('YouTube didn\'t give a title, so type one.<form class="addname"><input class="inp" aria-label="Title" maxlength="200"><button class="btn sm">Save</button></form>');
    $('form', c).addEventListener('submit', guard(async e => { e.preventDefault(); const t = $('input', c).value.trim(); if (t) await save(t); else $('input', c).focus(); }));
  };
  const code = async (link, say) => { const id = await saveLink(link); say(where('Code', codeUrl(id), 'code', id)); };
  /** Any other address could be a paper's page or something to keep. */
  const other = async (link, say) => {
    const c = say('What is it? <button class="btn sm" data-p>A paper</button> <button class="btn sm" data-c>Something for Code</button>');
    $('[data-p]', c).addEventListener('click', () => adder.one(link, say)); $('[data-c]', c).addEventListener('click', guard(() => code(link, say)));
  };
  const take = files => work(async () => {
    const pdf = files.filter(isPdf), keep = [];
    for (const f of files.filter(f => !isPdf(f))) {
      const t = /\.(bib|md|txt)$/i.test(f.name) && f.size < 1e6 ? await f.text() : '';
      if (isNote(t)) { if (files.length === 1) { d.close(); return note(t); } keep.push(f); } else if (/\.bib$/i.test(f.name) && isBib(t)) await adder.refs(t); else keep.push(f);
    }
    if (keep.length) await each(keep.map(f => f.name), async (i, say) => { const id = await saveFile(keep[i]); say(where('Code', codeUrl(id), 'code', id)); });
    if (pdf.length) await adder.pdfs(pdf);
  });

  const look = () => {
    const x = sortOut(ax.value), l = goes(x), words = x.words && !l.length;
    $('#as', d).textContent = x.note ? 'An AI note. Next, you choose what it\'s about.' : words ? '' : l.join(', ') + (l.length && x.words ? '. The other words stay here.' : '');
    $('#aw', d).hidden = !words; $('#ag', d).hidden = !!words; $('#ag', d).disabled = !x.note && !l.length;
    return x;
  };
  const go = () => {
    const x = look(); if (x.note) { d.close(); return note(x.note); }
    if (!goes(x).length) return x.words && $('#aw button', d).focus();
    ax.value = x.words || ''; look();
    work(async () => {
      if (x.bib) return adder.refs(x.bib);
      if (x.videos.length) await each(x.videos, (i, say) => video(x.videos[i], say));
      if (x.code.length) await each(x.code, (i, say) => code(x.code[i], say));
      if (x.links.length) await each(x.links, (i, say) => other(x.links[i], say));
      if (x.papers) await adder.refs(x.papers);
    });
  };
  ax.addEventListener('input', look); $('#ag', d).addEventListener('click', go);
  ax.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  $$('[data-w]', d).forEach(b => b.addEventListener('click', () => {
    const t = ax.value.trim().replace(/\s+/g, ' '); if (b.dataset.w === 'find') { ax.value = ''; look(); return work(() => { const say = table([t]); return adder.one(t, html => say(0, html)); }); }
    d.close(); (b.dataset.w === 'ask' ? ask : term)(t);
  }));
  d.addEventListener('dragover', e => { e.preventDefault(); $('.drop', d).classList.add('over'); }); d.addEventListener('dragleave', e => { if (!d.contains(e.relatedTarget)) $('.drop', d).classList.remove('over'); });
  d.addEventListener('drop', e => { e.preventDefault(); $('.drop', d).classList.remove('over'); const f = [...e.dataTransfer.files], l = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (f.length) take(f); else if (l) { ax.value = `${ax.value.trim()}\n${l}`.trim(); look(); ax.focus(); } });
  $('label.link', d).addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#af', d).click(); } });
  $('#af', d).addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) take(f); });
  ax.value = text; look(); ax.focus(); if (files) take(files);
}
