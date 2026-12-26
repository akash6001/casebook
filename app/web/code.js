// Code: scripts, animations, simulations and GitHub links worth keeping, in
// categories.  Nothing is ever run from here: it shows files, and gives you
// the command to copy.
import { $, S, api, copy, dialog, esc, guard, md, plural, refresh, setMain, short, toast, wireMd, suggest } from './ui.js';
import { categories, shelf, shelfFields } from './shelf.js';

export const codeUrl = id => '#/code?code=' + encodeURIComponent(id);
const url = c => '/code/' + c.file.split('/').map(encodeURIComponent).join('/'), name = c => c.file.split('/').pop(), ext = c => name(c).split('.').pop().toLowerCase();
const size = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1000 ? Math.round(n / 1000) + ' KB' : n + ' B';
const disk = c => `${S.root}/code${c ? '/' + c.file : ''}`;
const editor = p => 'vscode://file' + (p.startsWith('/') ? '' : '/') + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/%3A/gi, ':');
const q = s => /^[\w.:/\-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
const RUN = { py: f => `python3 ${q(f)}`, ipynb: f => `jupyter notebook ${q(f)}`, m: f => `matlab -batch "run('${f}')"`, jl: f => `julia ${q(f)}`, sh: f => `bash ${q(f)}`, js: f => `node ${q(f)}` };
const command = c => { if (!c.file || c.missing || c.kind === 'folder') return ''; const run = c.run || RUN[ext(c)]?.(name(c)); return run ? `cd ${q(disk(c).slice(0, -name(c).length - 1))} && ${run}` : ''; };
/** What a link is called: owner/repository on GitHub, or the last part of the address. */
const linkName = l => { try { const u = new URL(/^https?:/i.test(l) ? l : 'https://' + l), p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent); return /^(www\.)?github\.com$/i.test(u.hostname) && p[1] ? p.length > 4 && /^(blob|tree)$/.test(p[2]) ? p.at(-1) : `${p[0]}/${p[1].replace(/\.git$/, '')}` : p.at(-1) || u.hostname; } catch { return ''; } };

/** What the lines at the top of a script from the script prompt say about it. */
const scriptHead = t => {
  const m = /^\s*(?:(?:`{3,}|~{3,})\w*\s*\n)?(?:#[^\n]*\n)*\s*(?:"""|''')([\s\S]*?)(?:"""|''')/.exec(t); if (!m) return {};
  const line = n => (new RegExp('^' + n + ':[ \\t]*(.+)$', 'mi').exec(m[1]) || [])[1]?.trim() || '', paper = line('Paper'), from = line('Data from'); if (!paper || !from) return {};
  const page = (/\d+/.exec(line('Page')) || [])[0], guess = line('Guesses').replace(/^none\.?$/i, ''), head = paper.split(':')[0].trim();
  return { title: m[1].trim().split('\n')[0].trim().slice(0, 200), category: paper.length <= 60 ? paper : head.length <= 60 ? head : short(paper, 59), text: [page && `From p. ${page} of the paper.`, `Data from: ${from}`, guess && `Guessed: ${guess}`].filter(Boolean).join('\n').slice(0, 900) };
};
const about = async f => /\.py$/i.test(f.name) && f.size < 2e6 ? scriptHead(await f.text()) : {};
const upload = async f => { let data; try { data = await f.arrayBuffer(); } catch { throw new Error(`${f.name} can't be read. For a folder, add its GitHub link instead.`); } return (await api('code/file?name=' + encodeURIComponent(f.name), data)).file; };

/** Add one entry, or change one. */
function codeBox({ code = null, category = '', done } = {}) {
  const d = dialog(code ? 'Edit code' : 'Add code', `${code?.file ? `<p class="sub" style="margin:0;overflow-wrap:anywhere">${esc(name(code))}</p>` : `<label class="f" for="xl" style="margin-top:0">GitHub link</label><input class="inp" id="xl" style="width:100%" placeholder="https://github.com/owner/repository" autocomplete="off" spellcheck="false">`}
    ${code ? '' : '<p class="sub" style="margin:8px 0 0">or <label class="btn sm" id="xf" tabindex="0" style="cursor:pointer">Choose a file<input type="file" hidden></label> <span id="xs" role="status"></span></p>'}
    <label class="f" for="xt">Title</label><input class="inp" id="xt" style="width:100%" maxlength="200" autocomplete="off">
    ${shelfFields('Path planning', 'What it does, or how you ran it')}`, '<button class="btn pri" data-ok>Save</button>');
  const link = $('#xl', d), title = $('#xt', d), cat = $('#xc', d), note = $('#xn', d), ok = $('[data-ok]', d); suggest(cat, () => categories(S.codes)); let file = null, filled = '';
  if (code) { if (link) link.value = code.link; title.value = code.title; cat.value = code.category; note.value = code.text; } else cat.value = category;
  const ready = () => { ok.disabled = !title.value.trim() || !(code?.file || file || link.value.trim()); };
  const call = t => { if (t && (!title.value.trim() || title.value === filled)) title.value = filled = t; ready(); };
  title.addEventListener('input', ready);
  link?.addEventListener('input', () => { if (link.value.trim() && file) { file = null; $('#xs', d).textContent = ''; } call(linkName(link.value.trim())); });
  $('#xf', d)?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#xf input', d).click(); } });
  $('#xf input', d)?.addEventListener('change', guard(async e => {
    const f = e.target.files[0]; if (!f) return; file = f; link.value = ''; $('#xs', d).textContent = f.name;
    const h = await about(f); call(h.title || f.name); if (h.title && !cat.value.trim()) cat.value = h.category; if (h.title && !note.value.trim()) note.value = h.text;
  }));
  ready();
  const save = guard(async () => {
    if (ok.disabled) return; ok.disabled = true;
    try {
      const b = { title: title.value, category: cat.value, text: note.value, ...(link?.value.trim() ? { link: link.value } : {}), ...(file ? { file: await upload(file) } : {}) };
      const r = await api('code', code ? { ...b, id: code.id } : b, code ? 'PUT' : 'POST'); await refresh(); d.close(); toast(code ? 'Saved' : 'Code added'); done?.(r.id);
    } catch (e) { ready(); throw e; }
  });
  ok.addEventListener('click', save);
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.target !== note || e.ctrlKey || e.metaKey) && e.target.matches('input:not([type=file]),textarea')) { e.preventDefault(); save(); } });
  (link || title).focus();
}
const shown = id => { if (location.hash.startsWith('#/code')) viewCode(new URLSearchParams({ code: id })); else location.hash = codeUrl(id); };
/** Add from anywhere, then show it on the Code page. */
export const addCode = (category = '') => codeBox({ category, done: shown });
/** One file, straight in as its own entry. Its id. */
export const saveFile = async (f, category = '') => { const file = await upload(f), h = await about(f); return (await api('code', { file, title: h.title || f.name, category: category || h.category || '', text: h.text || '' })).id; };
/** One link, called what the address says. Its id. */
export const saveLink = async link => (await api('code', { link, title: linkName(link) || link, category: '', text: '' })).id;
/** Files dropped on the page go straight in. */
export const dropCode = guard(async (files, category = '') => {
  let id = '', n = 0;
  try { for (const f of files) { id = await saveFile(f, category); n++; } }
  finally { if (id) { await refresh(); shown(id); } }
  toast(plural(n, 'file') + ' added');
});

export function viewCode(params = new URLSearchParams()) {
  const el = setMain(`<div class="pagehead"><h1>Code</h1><button class="btn pri" id="cadd">Add code</button></div><p class="lede">Scripts, simulations and GitHub links worth keeping, by category. Casebook never runs them.</p>
    ${S.codes.length ? '<div id="cs"></div>' : '<div class="card"><h3>No code yet</h3><p class="sub" style="margin:0">Drop files anywhere on this page, or choose “Add code” and paste a GitHub link.</p></div>'}`);
  $('#cadd', el).addEventListener('click', () => addCode()); if (!S.codes.length) return;
  const where = c => c.link ? c.link.replace(/^https?:\/\/(www\.)?/i, '') : name(c);
  shelf($('#cs', el), params.get('code') || '', {
    kind: 'code', noun: 'code', nouns: 'item', items: () => S.codes, words: c => where(c) + ' ' + c.kind, add: addCode, edit: (code, done) => codeBox({ code, done }), empty: () => viewCode(),
    row: c => `${c.missing ? `<b>${esc(c.title)}</b>` : `<a class="t" href="${esc(c.link || (c.kind === 'folder' ? editor(disk(c)) : url(c)))}"${c.link ? ' target="_blank" rel="noopener noreferrer"' : ' data-v'}>${esc(c.title)}</a>`}<small>${[c.kind === 'page' ? 'web page' : c.kind === 'link' ? '' : c.kind, where(c) !== c.title && esc(where(c)), c.size && size(c.size)].filter(Boolean).join(' · ')}</small>${c.missing ? '<p class="err" style="margin:4px 0">This file was moved or deleted.</p>' : ''}<div class="prev"></div>`,
    extra: c => c.link ? /^https:\/\/(www\.)?github\.com\/[^/]+\/[^/]+$/i.test(c.link) ? '<button data-clone>Copy git clone command</button>' : '' : c.missing ? '' : `${c.kind === 'page' ? '<button data-src>Show its source</button>' : ''}${command(c) ? '<button data-run>Copy run command</button>' : ''}<button data-code>Open in VS Code</button><button data-path>Copy its path</button>`,
    wired: (r, c) => {
      const prev = $('.prev', r), on = (k, f) => $(`[data-${k}]`, r)?.addEventListener('click', f);
      const source = guard(async () => {
        if (prev.innerHTML) { prev.innerHTML = ''; return; }
        const x = await fetch(url(c) + '?source=1'); if (!x.ok) throw new Error((await x.json()).error);
        const t = (await x.text()).slice(0, 60000), fence = '~'.repeat(Math.max(3, ...(t.match(/~+/g) || []).map(s => s.length + 1))), lang = { m: 'matlab', h: 'cpp', hpp: 'cpp', jl: 'julia', ipynb: 'json', htm: 'html' };
        prev.innerHTML = `<div class="md">${md(`${fence}${lang[ext(c)] || ext(c)}\n${t}\n${fence}`)}</div>`; wireMd(prev);
      });
      on('v', e => {
        if (e.metaKey || e.ctrlKey || c.kind === 'folder') return; e.preventDefault();
        if (c.kind === 'page') return void open(url(c), '_blank', 'noopener');
        if (!/^(animation|picture)$/.test(c.kind)) return void source();
        prev.innerHTML = prev.innerHTML ? '' : /\.(mp4|webm|mov)$/i.test(c.file) ? `<video src="${esc(url(c))}" controls loop></video>` : `<img src="${esc(url(c))}" alt="${esc(c.title)}">`;
      });
      on('src', source); on('run', () => copy(command(c), 'Command copied. Read the script before you run it.')); on('path', () => copy(disk(c), 'Path copied'));
      on('code', () => { location.href = editor(disk(c)); }); on('clone', () => copy(`git clone ${q(c.link)}`, 'Command copied'));
    },
  });
}
