// Scripts, animations and simulations that go with a paper.  Nothing is ever
// run from here: it shows files, and gives you the command to copy.
import { $, $$, S, ICON, menu, api, copy, dialog, esc, guard, paperUrl, plural, refresh, setMain, toast } from './ui.js';

const STATE = { '': 'Not checked yet', matches: 'Matches the paper', partly: 'Partly matches', differs: 'Doesn\'t match' };
const url = (key, f) => `/code/${key}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
const size = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1000 ? Math.round(n / 1000) + ' KB' : n + ' B';
const editor = p => 'vscode://file' + (p.startsWith('/') ? '' : '/') + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/%3A/gi, ':');
const RUN = { py: f => `python3 ${q(f)}`, ipynb: f => `jupyter notebook ${q(f)}`, m: f => `matlab -batch "run('${f}')"`, jl: f => `julia ${q(f)}`, sh: f => `bash ${q(f)}`, js: f => `node ${q(f)}` };
const q = s => /^[\w./\-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
export const command = (dir, f) => { const i = f.path.lastIndexOf('/'), name = f.path.slice(i + 1), ext = name.split('.').pop().toLowerCase(); const run = f.run || RUN[ext]?.(name); return run ? `cd ${q(dir + '/' + f.path.slice(0, i))} && ${run}` : ''; };

/** What the lines at the top of a pasted script say about it. */
export const scriptHead = t => {
  const m = /^\s*(?:(?:`{3,}|~{3,})\w*\s*\n)?(?:#[^\n]*\n)*\s*(?:"""|''')([\s\S]*?)(?:"""|''')/.exec(t); if (!m) return {};
  const line = n => (new RegExp('^' + n + ':[ \\t]*(.+)$', 'mi').exec(m[1]) || [])[1]?.trim() || '', key = line('Paper key'); if (!key) return {};
  return { result: m[1].trim().split('\n')[0].trim().slice(0, 120), key: key.split(/[\s,]/)[0], page: +(/\d+/.exec(line('Page')) || [0])[0], source: line('Data from').slice(0, 200), guesses: line('Guesses').replace(/^none\.?$/i, '').slice(0, 400) };
};

export function codePanel(el, key, code, hooks) {
  const linked = code.files.filter(f => f.result || f.page || f.state), rest = code.files.filter(f => !linked.includes(f));
  const mineRest = rest.filter(f => f.by === 'mine'), auRest = rest.filter(f => f.by === 'authors');
  el.innerHTML = `${code.files.length ? '' : '<p class="sub">Keep the scripts, animations and simulations for this paper here, and link each one to the result it reproduces.</p>'}
    <div class="toolbar"><button class="btn${code.files.length ? '' : ' pri'}" id="ns">New script</button>${code.exists ? `<a class="btn" href="${esc(editor(code.dir))}">Open in VS Code</a>${menu(ICON.more, '<button id="cp">Copy folder path</button><button id="re">Check for new files</button><button id="cl">Copy a git clone command</button>', 'right')}` : ''}</div>
    <div class="two" style="grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px">${[['mine', 'Add my files'], ['authors', 'Add the authors\' files']].map(([k, t]) => `<label class="drop" data-by="${k}" tabindex="0" style="cursor:pointer;padding:12px 8px;font-size:14px"><b style="color:var(--ink)">${t}</b><br>drop or choose<input type="file" multiple hidden></label>`).join('')}</div>
    <div id="fl"></div>${code.more ? '<p class="sub">There are more files than fit here. All of them are in the folder.</p>' : ''}`;
  const change = async (c) => { await refresh(); hooks.changed(c); codePanel(el, key, c, hooks); };
  const reload = async () => change(await api('code?key=' + key));
  const fl = $('#fl', el);
  const group = (t, l, open) => { if (!l.length) return; const d = document.createElement('details'); d.open = open; d.innerHTML = `<summary class="sub" style="cursor:pointer;margin:8px 0;font-weight:600">${t} (${l.length})</summary>`; l.forEach(f => d.append(card(f))); fl.append(d); };
  group('Linked to a result', linked, true); group('Mine, not linked yet', mineRest, true); group('The authors\', not linked yet', auRest, auRest.length < 8);
  function card(f) {
    const c = document.createElement('div'); c.className = 'file ' + f.by; const cmd = f.missing ? '' : command(code.dir, f);
    c.innerHTML = `<div class="chips"><b style="overflow-wrap:anywhere">${esc(f.result || f.path.split('/').pop())}</b><span class="pill">${f.by === 'mine' ? 'mine' : 'authors\''}</span><span class="pill">${f.kind}</span>${f.state ? `<span class="pill ${f.state}">${STATE[f.state]}</span>` : ''}${f.page ? `<a class="pill" href="${paperUrl(key, f.page)}" data-go>p. ${esc(f.page)}</a>` : ''}</div>
      <div class="sub" style="overflow-wrap:anywhere">${esc(f.path)}${f.size ? ' · ' + size(f.size) : ''}${f.source ? ' · from ' + esc(f.source) : ''}</div>${f.missing ? '<p class="err" style="margin:4px 0">This file was moved or deleted.</p>' : ''}${f.note ? `<p style="margin:6px 0;font-size:14.5px">${esc(f.note)}</p>` : ''}
      <div class="toolbar" style="margin:8px 0 0">${f.missing ? '' : `<button class="btn sm" data-v>${f.kind === 'page' ? 'Open the page' : 'View'}</button>${f.kind === 'page' ? '<button class="btn sm" data-s>Source</button>' : ''}`}<button class="btn sm" data-l>${f.result || f.page ? 'Edit' : 'Link to a result'}</button>${cmd ? '<button class="btn sm" data-r>Copy run command</button>' : ''}</div><div class="prev"></div>`;
    $('[data-go]', c)?.addEventListener('click', e => { e.preventDefault(); hooks.goPage(+f.page); });
    const prev = $('.prev', c), u = url(key, f);
    const source = guard(async () => { if (prev.innerHTML) { prev.innerHTML = ''; return; } const t = await (async () => { const r = await fetch(u + '?source=1'); if (!r.ok) throw new Error((await r.json()).error); return r.text(); })(); prev.innerHTML = `<pre>${esc(t.slice(0, 60000))}</pre>`; });
    $('[data-v]', c)?.addEventListener('click', () => {
      if (f.kind === 'page') return void open(u, '_blank', 'noopener');
      if (/^(animation|picture)$/.test(f.kind)) { prev.innerHTML = prev.innerHTML ? '' : /\.(mp4|webm|mov)$/i.test(f.path) ? `<video src="${u}" controls loop></video>` : `<img src="${u}" alt="${esc(f.result || f.path)}">`; return; }
      source();
    });
    $('[data-s]', c)?.addEventListener('click', source);
    $('[data-r]', c)?.addEventListener('click', () => copy(cmd, 'Command copied. Read the script before you run it.'));
    $('[data-l]', c).addEventListener('click', () => tie(f));
    return c;
  }
  function tie(f) {
    const d = dialog('Which result does it reproduce?', `<p class="sub">${esc(f.path)}</p><div class="form"><label for="lr">Result</label><input id="lr" value="${esc(f.result || '')}" placeholder="Fig. 5, coverage over time"><label for="lp">Page</label><input id="lp" type="number" min="1" value="${esc(f.page || hooks.page() || '')}">
      <label for="ls">Does it match?</label><select id="ls">${Object.entries(STATE).map(([k, t]) => `<option value="${k}"${k === (f.state || '') ? ' selected' : ''}>${t}</option>`).join('')}</select><label for="lc">Run command</label><input id="lc" value="${esc(f.run || '')}" placeholder="${esc(command('', f).split(' && ')[1] || 'optional')}"><label for="lo">Came from</label><input id="lo" value="${esc(f.source || '')}" placeholder="repository, supplement, optional"><label for="ln">Notes</label><textarea id="ln" placeholder="Settings you used, what differs">${esc(f.note || '')}</textarea></div>`, `${f.result || f.page ? '<button class="btn" id="lx">Remove the link</button>' : ''}<button class="btn pri" id="lk">Save</button>`);
    const put = b => guard(async () => { const c = await api('code/link', { key, path: f.path, ...b() }, 'PUT'); d.close(); await change(c); })();
    $('#lk', d).addEventListener('click', () => put(() => ({ result: $('#lr', d).value.trim(), page: +$('#lp', d).value || 0, state: $('#ls', d).value, run: $('#lc', d).value.trim(), source: $('#lo', d).value.trim(), note: $('#ln', d).value.trim() })));
    $('#lx', d)?.addEventListener('click', () => put(() => ({})));
  }
  $('#cp', el)?.addEventListener('click', () => copy(code.dir, 'Folder path copied'));
  $('#cl', el)?.addEventListener('click', () => copy(`git clone --depth 1 ADDRESS ${q(code.dir + '/authors/repo')}`, 'Copied. Replace ADDRESS with the repository\'s address and run it in a terminal.'));
  $('#re', el)?.addEventListener('click', guard(reload));
  $('#ns', el)?.addEventListener('click', () => {
    const d = dialog('New script', `<div class="form"><label for="sn">File name</label><input id="sn" placeholder="coverage_vs_time"><label for="sr">Result it reproduces</label><input id="sr" placeholder="Fig. 5, coverage over time"><label for="sp">Page</label><input id="sp" type="number" min="1" value="${hooks.page() || ''}"><label for="st">Script</label><textarea id="st" class="mono" style="min-height:130px" placeholder="Paste a script here, or leave this empty to start a blank one" spellcheck="false"></textarea></div><p class="sub" id="sw">Saved as a Python file in mine/. A blank one starts with the paper and result at the top.</p>`, '<button class="btn pri" id="sg">Make it</button>');
    // a script from the Claude skill says at its top what it is, so the rest of the form fills itself in
    const page0 = $('#sp', d).value; let head = {};
    $('#st', d).addEventListener('input', () => {
      head = scriptHead($('#st', d).value); const other = head.key && head.key !== key;
      if (head.result && !$('#sr', d).value) $('#sr', d).value = head.result; if (head.page && $('#sp', d).value === page0) $('#sp', d).value = head.page;
      if (head.result && !$('#sn', d).value) $('#sn', d).value = head.result.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
      $('#sw', d).className = other ? 'err' : 'sub'; $('#sw', d).textContent = other ? `This script says it is for another paper${S.paper.get(head.key) ? ': ' + S.paper.get(head.key).meta.title : ''}. Check before you save it here.` : 'Saved as a Python file in mine/. Read it before you run it.';
    });
    $('#sg', d).addEventListener('click', guard(async () => { const r = await api('code/script', { key, name: $('#sn', d).value, result: $('#sr', d).value.trim(), page: +$('#sp', d).value || 0, text: $('#st', d).value, source: head.source || '', note: head.guesses ? 'Guessed: ' + head.guesses : '' }); d.close(); toast('Made ' + r.path); await reload(); }));
  });
  $$('[data-by]', el).forEach(z => {
    z.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('input', z).click(); } });
    const take = guard(async files => { for (const f of files) await api(`code/file?key=${key}&by=${z.dataset.by}&name=${encodeURIComponent(f.name)}`, await f.arrayBuffer()); if (files.length) { toast(plural(files.length, 'file') + ' added'); await reload(); } });
    z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); }); z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', e => { e.preventDefault(); take([...e.dataTransfer.files]); }); $('input', z).addEventListener('change', e => take([...e.target.files]));
  });
}

export async function viewCode() {
  const ps = S.papers.filter(p => p.hasCode), root = S.root + '/code';
  const el = setMain(`<h1>Code</h1><p class="lede">Every paper's scripts, animations and simulations in one folder. Casebook never runs any of them.</p>
    <div class="toolbar"><a class="btn pri" href="${esc(editor(root))}">Open the folder in VS Code</a><button class="btn" id="cp">Copy folder path</button></div><p class="sub"><code>${esc(root)}</code></p><div id="cl"></div>`);
  $('#cp', el).addEventListener('click', () => copy(root, 'Folder path copied'));
  const box = $('#cl', el); if (!ps.length) box.innerHTML = '<p class="sub">Nothing here yet. Open a paper and choose its Code tab to add a script or animation.</p>';
  for (const p of ps) { const c = await api('code?key=' + p.id), n = b => c.files.filter(f => f.by === b).length, r = c.files.filter(f => f.result); if (!box.isConnected) return;
    box.insertAdjacentHTML('beforeend', `<div class="card" style="margin-bottom:12px"><h3><a href="${paperUrl(p.id, 0, 0, 'code')}" style="text-decoration:none">${esc(p.meta.title)}</a></h3><p class="sub" style="margin:0 0 6px">${n('mine')} yours, ${n('authors')}${c.more ? '+' : ''} the authors'</p>${r.map(f => `<div class="row"><div class="grow"><b>${esc(f.result)}</b><small>${esc(f.path)}</small></div>${f.state ? `<span class="pill ${f.state}">${STATE[f.state]}</span>` : ''}${f.page ? `<a class="pill" href="${paperUrl(p.id, f.page)}">p. ${esc(f.page)}</a>` : ''}</div>`).join('')}</div>`); }
}
