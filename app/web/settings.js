// Settings: how it looks, when the reading clock runs, where the files are, and resets.
import { $, $$, S, copy, esc, setMain } from './ui.js';
import { idleLimit, setIdle, setSettle, settleTime } from './clock.js';
import { picked, setTheme } from './theme.js';
import { resetAllPapers, resetAllTime } from './reset.js';

const opts = (l, now, name) => [...new Set([...l, now])].sort((a, b) => a - b).map(x => `<option value="${x}"${x === now ? ' selected' : ''}>${name(x)}</option>`).join('');
const span = x => x < 60 || x % 60 ? x + ' seconds' : x / 60 + (x === 60 ? ' minute' : ' minutes');
export function viewSettings() {
  const row = (label, sub, control) => `<div class="setrow"><div><b>${label}</b><span class="sub">${sub}</span></div>${control}</div>`;
  const el = setMain(`<h1>Settings</h1>
    <section class="card set"><h3>Appearance</h3>${row('Theme', 'Automatic follows your computer.', `<div class="seg" role="radiogroup" aria-label="Theme">${[['', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<label><input type="radio" name="mode" value="${k}"${k === picked() ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`)}</section>
    <section class="card set"><h3>Reading timer</h3>${row('<label for="settle">Start after</label>', 'Time on one page. Selecting text, writing or asking starts it right away.', `<select class="inp" id="settle">${opts([15, 30, 60, 120], settleTime(), span)}</select>`)}
      ${row('<label for="idle">Pause after</label>', 'Time without scrolling, typing or moving the mouse.', `<select class="inp" id="idle">${opts([60, 120, 180, 300, 600], idleLimit(), span)}</select>`)}</section>
    <section class="card set"><h3>Your files</h3>${row('Folder', `<code>${esc(S.root)}</code>`, '<button class="btn" id="cp">Copy path</button>')}
      ${row('Backup', 'One zip with your papers, notes, questions, code and reading time.', '<a class="btn" id="bk" href="/api/backup" download>Download backup</a>')}</section>
    <section class="card set"><h3>Reset</h3>${row('Reading time', 'Every paper goes back to zero and no longer counts as started. Papers marked Read stay Read.', '<button class="btn danger" id="rt">Reset all reading time</button>')}
      ${row('Papers', 'Choose what to clear from all of them. To reset one, open it and use its … menu.', '<button class="btn danger" id="rp">Reset all papers</button>')}</section>`);
  $$('[name=mode]', el).forEach(r => r.addEventListener('change', () => setTheme(r.value)));
  $('#settle').addEventListener('change', e => setSettle(e.target.value)); $('#idle').addEventListener('change', e => setIdle(e.target.value));
  $('#cp').addEventListener('click', () => copy(S.root)); $('#rt').addEventListener('click', resetAllTime); $('#rp').addEventListener('click', resetAllPapers);
}
