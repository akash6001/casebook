// Books and other reference material: kept apart from the papers you read through, in one folder per subject.
import { $, $$, S, ICON, menuAt, ours, api, askText, openAdd, byline, dialog, sharedHead, esc, guard, menu, paperUrl, plural, refresh, setMain, sure, tagPill, toast, when } from './ui.js';

const books = () => S.papers.filter(p => p.book), url = f => '#/books?folder=' + encodeURIComponent(f);
/** Ask for a folder. Gives its name, '' for no folder, or null if they close the box. */
export const pickFolder = (title, now = null) => new Promise(done => {
  let r = null; const d = dialog(title, `${S.folders.map((f, i) => `<button class="pick fpick" data-i="${i}"${f === now ? ' aria-current="true"' : ''}>${ICON.folder}<b>${esc(f)}</b></button>`).join('')}<button class="pick fpick" data-none${now === '' ? ' aria-current="true"' : ''}><b>No folder</b></button>
    <label class="f" for="nf">New folder</label><div class="toolbar" style="margin:0"><input class="inp" id="nf" style="flex:1" placeholder="e.g. Control theory" autocomplete="off" maxlength="60"><button class="btn" data-new>Use it</button></div>`);
  const pick = v => { r = v; d.close(); }, make = () => { const v = $('#nf', d).value.trim(); v ? pick(v) : $('#nf', d).focus(); };
  $$('[data-i]', d).forEach(b => b.addEventListener('click', () => pick(S.folders[b.dataset.i]))); $('[data-none]', d).addEventListener('click', () => pick(''));
  $('[data-new]', d).addEventListener('click', make); $('#nf', d).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) make(); });
  if (!S.folders.length) $('#nf', d).focus(); d.addEventListener('close', () => done(r));
});
const put = async (keys, shelf, folder, said) => { await api('shelf', { keys, shelf, folder }, 'PUT'); await refresh(); toast(said); return true; };
/** Put these on the Books page, or change their folder. False if they changed their mind. */
export async function toBooks(keys) {
  const one = S.paper.get(keys[0]), moving = keys.every(k => S.paper.get(k)?.book), f = await pickFolder(moving ? 'Move to which folder?' : 'Which folder should it go in?'.replace('it', keys.length > 1 ? 'they' : 'it'), moving && keys.length === 1 ? one.folder : null);
  return f === null ? false : put(keys, 'book', f, f ? `Moved to ${f}` : moving ? 'Taken out of its folder' : 'Moved to Books');
}
export const toPapers = keys => put(keys, 'paper', '', 'Moved to Papers');

export function viewBooks(params) {
  const want = params.get('folder'), folder = want && S.folders.find(f => f.toLowerCase() === want.toLowerCase()), ticked = new Set(), again = () => { const v = $('#bq')?.value; viewBooks(params); if (v && $('#bq')) { $('#bq').value = v; $('#bq').dispatchEvent(new Event('input')); } };
  if (want && !folder) return void (location.hash = '#/books');
  const el = setMain(`${folder ? `<div class="crumb"><a href="#/books">Books</a></div><div class="pagehead"><h1>${esc(folder)}</h1>${menu(ICON.more, '<button id="frn">Rename folder</button><button id="frm" class="danger">Remove folder</button>', 'right')}<button class="btn pri" id="badd">Add books</button></div>`
    : sharedHead('books', '<button class="btn" id="fnew">New folder</button><button class="btn pri" id="badd">Add books</button>', 'Textbooks, manuals and other things you look up, by subject. Everything works as it does in a paper.')}
    ${books().length ? `<div class="libbar"><input id="bq" type="search" placeholder="${folder ? 'Find in this folder' : 'Find a book'}" aria-label="Find a book"><label class="chk" id="bal"><input type="checkbox" id="ball"> Tick all</label><span class="sub" id="bc"></span></div>
    <div class="bulkbar" id="bb" hidden><b id="bn"></b><button class="btn pri" id="bmv">Move to a folder</button><button class="btn" id="bpp">Move to Papers</button><button class="btn danger" id="bdel">Delete</button><button class="btn" id="bx">Untick all</button></div>` : ''}<div id="bl"></div>`);
  const row = (p, where) => `<div class="row"><input type="checkbox" data-k="${p.id}" aria-label="Tick ${esc(p.meta.title)}"${ticked.has(p.id) ? ' checked' : ''}><div class="grow"><a class="t" href="${paperUrl(p.id)}">${esc(p.meta.title)}</a><small>${[esc(byline(p)), where && esc(p.folder || 'No folder'), p.place && `page ${p.place.page}${p.place.of ? ' of ' + p.place.of : ''}`, p.opened && 'opened ' + esc(when(p.opened)), p.open && plural(p.open, 'open question'), !p.hasPdf && 'no PDF'].filter(Boolean).join(' · ')}</small>${p.meta.tags.length ? `<div class="tps" style="margin-top:4px">${p.meta.tags.slice(0, 4).map(tagPill).join('')}</div>` : ''}</div>${menu(ICON.more, `<button data-nm="${p.id}">Rename</button><button data-mv="${p.id}">${p.folder ? 'Move to another folder' : 'Put in a folder'}</button><button data-pp="${p.id}">Move to Papers</button><button data-rm="${p.id}" class="danger">Delete</button>`, 'right')}</div>`;
  const list = (l, where) => `<div class="card">${l.sort((a, b) => a.meta.title.localeCompare(b.meta.title)).map(p => row(p, where)).join('')}</div>`;
  // the ticked ones keep their ticks while something else is looked for
  const boxes = () => $$('#bl [data-k]'), bar = () => {
    if (!$('#bb')) return; const l = boxes(); $('#bb').hidden = !ticked.size; $('#bn').textContent = plural(ticked.size, 'book');
    $('#bal').hidden = !l.length; $('#ball').checked = !!l.length && l.every(c => c.checked);
  };
  const tick = (c, on) => { c.checked = on; on ? ticked.add(c.dataset.k) : ticked.delete(c.dataset.k); };
  let from = '';  // the last one clicked, so that Shift ticks everything up to the next
  const move = guard(async () => { if (await toBooks([...ticked])) again(); }), out = guard(async () => { await toPapers([...ticked]); again(); });
  const remove = guard(async keys => {
    const one = keys.length === 1; if (!await sure(one ? `Delete “${S.paper.get(keys[0]).meta.title}”?` : `Delete ${plural(keys.length, 'book')}?`, `${one ? 'Its PDF and highlights go' : 'Their PDFs and highlights go'} too. You can still get ${one ? 'it' : 'them'} back from the .trash folder.`, 'Delete')) return;
    let n = 0; try { for (const k of keys) { await api('item?kind=paper&id=' + encodeURIComponent(k), undefined, 'DELETE'); n++; } } finally { await refresh(); again(); }
    toast(n === 1 ? 'Deleted' : `Deleted ${plural(n, 'book')}`);
  });
  const draw = () => {
    const words = ($('#bq')?.value || '').toLowerCase().split(/\s+/).filter(Boolean), all = books().filter(p => !folder || p.folder === folder);
    const l = all.filter(p => words.every(w => `${p.meta.title} ${(p.meta.authors || []).join(' ')} ${p.meta.tags.join(' ')} ${p.folder} ${p.meta.year}`.toLowerCase().includes(w))), loose = all.filter(p => !p.folder);
    if ($('#bc')) $('#bc').textContent = words.length ? `${l.length} of ${all.length}` : plural(all.length, 'book');
    $('#bl').innerHTML = words.length ? l.length ? list(l, !folder) : '<p class="sub">Nothing matches.</p>'
      : folder ? l.length ? list(l) : '<div class="card"><p class="sub" style="margin:0">This folder is empty. Add books here, or open a book and choose its folder.</p></div>'
      : `${S.folders.length ? `<div class="folders">${S.folders.map(f => `<a class="card folder" href="${url(f)}">${ICON.folder}<span><b>${esc(f)}</b><small>${plural(all.filter(p => p.folder === f).length, 'book')}</small></span></a>`).join('')}</div>` : ''}${loose.length ? `${S.folders.length ? '<h2 class="sec">Not in a folder</h2>' : ''}${list(loose)}` : ''}${S.folders.length || loose.length ? '' : '<div class="card"><h3>No books yet</h3><p class="sub" style="margin:0">Add PDFs here, or open a long one in Papers and choose “Move to Books” in its … menu. Its highlights, questions and notes come along.</p></div>'}`;
    $$('#bl details.menu summary').forEach(s => s.setAttribute('aria-label', 'More for ' + $('.t', s.closest('.row')).textContent));
    boxes().forEach(c => {
      c.addEventListener('click', e => {
        const l = boxes(), a = l.findIndex(x => x.dataset.k === from), b = l.indexOf(c); if (e.shiftKey && a >= 0) l.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => tick(x, c.checked)); else tick(c, c.checked);
        from = c.dataset.k; bar();
      });
      // a right click on one of several ticked books is about all of them
      c.closest('.row').addEventListener('contextmenu', e => {
        if (ticked.size < 2 || !c.checked || !ours(e) || e.target.closest('.pop')) return; const n = plural(ticked.size, 'book'); e.preventDefault();
        menuAt(e, c.closest('.row'), [[`Move ${n} to a folder`, move], [`Move ${n} to Papers`, out], [`Delete ${n}`, () => remove([...ticked]), true]]);
      });
    });
    $$('[data-rm]', el).forEach(b => b.addEventListener('click', () => remove([b.dataset.rm]))); bar();
    $$('[data-nm]', el).forEach(b => b.addEventListener('click', guard(async () => {
      const key = b.dataset.nm, was = S.paper.get(key).meta.title, title = (await askText('Rename book', was, 'Rename'))?.replace(/\s+/g, ' '); if (!title || title === was) return;
      await api('paper', { key, meta: { title } }, 'PUT'); await refresh(); toast('Renamed'); draw();
    })));
    $$('[data-mv]', el).forEach(b => b.addEventListener('click', guard(async () => { if (await toBooks([b.dataset.mv])) again(); })));
    $$('[data-pp]', el).forEach(b => b.addEventListener('click', guard(async () => { await toPapers([b.dataset.pp]); again(); })));
  };
  $('#ball')?.addEventListener('change', e => { boxes().forEach(c => tick(c, e.target.checked)); bar(); });
  $('#bmv')?.addEventListener('click', move); $('#bpp')?.addEventListener('click', out); $('#bdel')?.addEventListener('click', () => remove([...ticked]));
  $('#bx')?.addEventListener('click', () => { boxes().forEach(c => tick(c, false)); ticked.clear(); bar(); });
  $('#bq')?.addEventListener('input', draw); $('#badd').addEventListener('click', openAdd); draw();
  $('#fnew')?.addEventListener('click', guard(async () => { const n = await askText('New folder', '', 'Make folder'); if (!n) return; await api('folder', { name: n }); await refresh(); again(); }));
  $('#frn')?.addEventListener('click', guard(async () => {
    const n = await askText(`Rename “${folder}”`, folder, 'Rename'); if (!n || n === folder) return;
    const other = S.folders.find(f => f !== folder && f.toLowerCase() === n.toLowerCase()); if (other && !await sure(`Merge into “${other}”?`, `That folder is already there. The books in “${folder}” move to it.`, 'Merge')) return;
    const r = await api('folder/rename', { from: folder, to: n }); await refresh(); location.hash = url(r.name);
  }));
  $('#frm')?.addEventListener('click', guard(async () => {
    const n = books().filter(p => p.folder === folder).length; if (n && !await sure(`Remove “${folder}”?`, `${plural(n, 'book')} in it will stay in Books, without a folder.`, 'Remove')) return;
    await api('folder/rename', { from: folder, to: '' }); await refresh(); toast('Folder removed'); location.hash = '#/books';
  }));
}
