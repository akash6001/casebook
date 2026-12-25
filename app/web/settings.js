// Settings: how it looks, when the reading clock runs, where the files are, and resets.
import { $, $$, S, api, askText, copy, dialog, esc, guard, plural, refresh, setMain, sure, toast, when } from './ui.js';
import { idleLimit, setIdle, setSettle, settleTime } from './clock.js';
import { picked, setTheme } from './theme.js';
import { resetAllPapers, resetAllTime } from './reset.js';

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
      toast('Restoring…'); await api('restore', { name }); await refresh(); toast('Restored'); location.hash = '#/desk';
    }));
  });
});
export function viewSettings() {
  const el = setMain(`<h1>Settings</h1>
    <section class="card set"><h3>Appearance</h3>${row('Theme', 'Automatic follows your computer.', `<div class="seg" role="radiogroup" aria-label="Theme">${[['', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<label><input type="radio" name="mode" value="${k}"${k === picked() ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`)}</section>
    <section class="card set"><h3>Reading timer</h3>${row('<label for="settle">Start after</label>', 'Time on one page. Selecting text, writing or asking starts it right away.', `<select class="inp" id="settle">${opts([15, 30, 60, 120], settleTime(), span)}</select>`)}
      ${row('<label for="idle">Pause after</label>', 'Time without scrolling, typing or moving the mouse.', `<select class="inp" id="idle">${opts([60, 120, 180, 300, 600], idleLimit(), span)}</select>`)}</section>
    <section class="card set"><h3>Your files</h3>${row('Folder', `<code>${esc(S.root)}</code>`, '<button class="btn" id="cp">Copy path</button>')}</section>
    <section class="card set"><h3>Backups</h3><div id="baks"><p class="sub">Looking…</p></div></section>
    <section class="card set"><h3>Reset</h3>${row('Reading time', 'Every paper and book goes back to zero and no longer counts as started. Papers marked Read stay Read.', '<button class="btn danger" id="rt">Reset all reading time</button>')}
      ${row('Papers', 'Choose what to clear from all of them. To reset one, open it and use its … menu.', '<button class="btn danger" id="rp">Reset all papers</button>')}</section>`);
  $$('[name=mode]', el).forEach(r => r.addEventListener('change', () => setTheme(r.value)));
  $('#settle').addEventListener('change', e => setSettle(e.target.value)); $('#idle').addEventListener('change', e => setIdle(e.target.value));
  $('#cp').addEventListener('click', () => copy(S.root)); $('#rt').addEventListener('click', resetAllTime); $('#rp').addEventListener('click', resetAllPapers);
  drawBackups();
}
