// Settings: when the reading clock runs, where the files are, and resets.
import { KEYS, $, S, api, askText, copy, dialog, esc, guard, plural, refresh, setMain, sure, toast, when } from './ui.js';
import { idleLimit, setIdle, setSettle, settleTime } from './clock.js';
import { hubBox } from './papers.js';
import { resetAll } from './reset.js';

const opts = (l, now, name) => [...new Set([...l, now])].sort((a, b) => a - b).map(x => `<option value="${x}"${x === now ? ' selected' : ''}>${name(x)}</option>`).join('');
const span = x => x < 60 || x % 60 ? x + ' seconds' : x / 60 + (x === 60 ? ' minute' : ' minutes');
const row = (label, sub, control) => `<div class="setrow"><div><b>${label}</b><span class="sub">${sub}</span></div>${control}</div>`;
const size = n => n < 1e6 ? '1 MB or less' : n < 1e9 ? Math.round(n / 1e6) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
const drawBackups = guard(async () => {
  const b = await api('backups'), el = $('#baks'); if (!el) return;
  el.innerHTML = `${b.error ? `<div class="warnbox">${esc(b.error)}</div>` : ''}
    ${row('<label for="ba">Automatic backups</label>', `Once a day while the app runs, if anything changed. The last ${b.keep} are kept.`, `<select class="inp" id="ba"><option value="1">On</option><option value=""${b.auto ? '' : ' selected'}>Off</option></select>`)}
    ${row('Backup folder', `<code>${esc(b.folder)}</code>`, `<span class="btns">${b.icloud && b.icloud !== b.folder ? '<button class="btn" id="bi">Use iCloud Drive</button>' : ''}<button class="btn" id="bf">Change</button></span>`)}
    ${row('Back up now', b.last ? `Last backup: ${esc(when(b.last))}.` : 'No backup yet.', '<span class="btns"><a class="btn" id="bk" href="/api/backup" download>Download</a><button class="btn pri" id="bn">Back up now</button></span>')}
    ${row('Restore', b.files.length ? `${plural(b.files.length, 'backup')} in the folder. To use one from somewhere else, put it in there first.` : 'Backups in the folder show up here. To use one from somewhere else, put it in there first.', `<button class="btn" id="br"${b.files.length ? '' : ' disabled'}>Restore a backup</button>`)}`;
  const move = guard(async folder => { await api('backups', { folder }, 'PUT'); await api('backups', {}); toast('Backed up to the new folder'); drawBackups(); });
  $('#ba').addEventListener('change', guard(async e => { await api('backups', { auto: !!e.target.value }, 'PUT'); }));
  $('#bi')?.addEventListener('click', () => move(b.icloud));
  $('#bf').addEventListener('click', guard(async () => { const f = await askText('Backup folder', b.folder); if (f && f !== b.folder) await move(f); }));
  $('#bn').addEventListener('click', guard(async e => { e.target.disabled = true; e.target.textContent = 'Backing up…'; try { await api('backups', {}); toast('Backed up'); } finally { drawBackups(); } }));
  $('#br').addEventListener('click', () => {
    const d = dialog('Restore a backup', `<p style="margin:0 0 8px">Choose the one to go back to.</p>${b.files.slice(0, 40).map((f, i) => `<label class="pickrow"><input type="radio" name="bz" value="${esc(f.name)}"${i ? '' : ' checked'}><span><b>${esc(new Date(f.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))}</b><span class="sub">${esc(f.name)} · ${size(f.size)}</span></span></label>`).join('')}`, '<button class="btn" data-no>Cancel</button><button class="btn danger" data-ok>Restore</button>');
    $('[data-no]', d).addEventListener('click', () => d.close());
    $('[data-ok]', d).addEventListener('click', guard(async () => {
      const name = $('input:checked', d).value; d.close();
      if (!await sure('Replace everything with this backup?', 'Anything you added since then goes to the .trash folder, so you can still get it back.', 'Restore')) return;
      toast('Restoring…'); await api('restore', { name }); await refresh(); toast('Restored'); location.hash = '#/home';
    }));
  });
});
const drawKey = guard(async () => {
  const { set } = await api('scholar_key'), el = $('#sk'); if (!el) return;
  const site = '<a href="https://www.semanticscholar.org/product/api#api-key" target="_blank" rel="noopener noreferrer">Ask for a free key</a>';
  el.innerHTML = set ? row('Your key', 'Semantic Scholar accepted it. Your lookups no longer share a limit with everyone else.', '<span class="btns"><button class="btn" data-new>Replace</button><button class="btn" data-off>Remove</button></span>')
    : row('Your own key', `Optional. Without one, everybody shares one limit and lookups often fail. ${site} on their site, then paste it here.`, '<button class="btn" data-new>Add a key</button>');
  $('[data-new]', el).addEventListener('click', () => {
    const d = dialog('Semantic Scholar key', '<label class="f" for="skv" style="margin-top:0">Your key</label><input class="inp" id="skv" type="password" style="width:100%" autocomplete="off" spellcheck="false"><p class="sub" style="margin:10px 0 0">It stays on this computer, is sent only to Semantic Scholar, and isn\'t in your backups.</p>', '<button class="btn pri" data-ok disabled>Save</button>');
    const f = $('#skv', d), ok = $('[data-ok]', d), check = () => { ok.disabled = !f.value.trim(); };
    const save = guard(async () => { if (ok.disabled) return; ok.disabled = true; ok.textContent = 'Checking…'; try { await api('scholar_key', { key: f.value }, 'PUT'); d.close(); toast('Key saved'); drawKey(); } finally { ok.textContent = 'Save'; check(); } });
    f.addEventListener('input', check); ok.addEventListener('click', save); f.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } }); f.focus();
  });
  $('[data-off]', el)?.addEventListener('click', guard(async () => { await api('scholar_key', { key: '' }, 'PUT'); toast('Key removed'); drawKey(); }));
});
export function viewSettings() {
  setMain(`<h1>Settings</h1>
    <section class="card set"><h3>Reading timer</h3>${row('<label for="settle">Start after</label>', 'Time on one page. Selecting text, writing or asking starts it right away.', `<select class="inp" id="settle">${opts([15, 30, 60, 120], settleTime(), span)}</select>`)}
      ${row('<label for="idle">Pause after</label>', 'Time without scrolling, typing or moving the mouse.', `<select class="inp" id="idle">${opts([60, 120, 180, 300, 600], idleLimit(), span)}</select>`)}</section>
    <section class="card set"><h3>Keyboard shortcuts</h3>${KEYS}</section>
    <section class="card set"><h3>Your files</h3>${row('Folder', `<code>${esc(S.root)}</code>`, '<button class="btn" id="cp">Copy path</button>')}
      ${row('Robotics hub', 'Copy papers from it, with their PDFs, highlights and notes.', '<button class="btn" id="hb">Choose papers</button>')}</section>
    <section class="card set"><h3>Semantic Scholar</h3><div id="sk"><p class="sub">Looking…</p></div></section>
    <section class="card set"><h3>Backups</h3><div id="baks"><p class="sub">Looking…</p></div></section>
    <section class="card set"><h3>Reset</h3>${row('All papers and books', 'You choose what to clear, such as reading time or highlights. To reset one, open it and use its … menu.', '<button class="btn danger" id="rp">Reset all</button>')}</section>`);
  $('#settle').addEventListener('change', e => setSettle(e.target.value)); $('#idle').addEventListener('change', e => setIdle(e.target.value));
  $('#cp').addEventListener('click', () => copy(S.root)); $('#hb').addEventListener('click', () => hubBox()); $('#rp').addEventListener('click', resetAll);
  drawBackups(); drawKey();
}
