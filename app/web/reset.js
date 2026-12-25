// Starting papers over. Whatever is cleared is kept in the .trash folder.
import { $, $$, S, api, dialog, dur, esc, guard, plural, refresh, short, sure, toast } from './ui.js';
import { restart } from './clock.js';

const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
const unsaved = () => typeof S.dirty === 'function' && S.dirty() && (toast('Save or cancel what you\'re writing first.'), true);
async function run(body, said) { await api('reset', body); restart(); await refresh(); toast(said); reload(); }

export const resetAllTime = guard(async () => {
  if (await sure('Reset all reading time?', 'Every paper goes back to zero, and none counts as started. Papers you marked Read stay Read, and your notes, highlights and questions stay too. The old times are kept in the .trash folder.', 'Reset')) await run({ all: true, what: ['time'] }, 'Reading time reset');
});
export const resetTime = guard(async key => {
  if (unsaved()) return;
  const p = S.paper.get(key); if (!p.secs && !p.place) return toast('This paper has no reading time yet.');
  if (await sure('Reset the reading time?', `“${esc(short(p.meta.title, 120))}” goes from ${dur(p.secs)} back to zero and no longer counts as started. The old time is kept in the .trash folder.`, 'Reset')) await run({ keys: [key], what: ['time'] }, 'Reading time reset');
});
export const resetAllPapers = () => S.papers.length ? resetPapers(S.papers.map(p => p.id)) : toast('There are no papers yet.');
/** Choose what to clear, for one paper or several. */
export const resetPapers = guard(async keys => {
  if (unsaved()) return;
  const has = new Set(keys), qs = S.questions.filter(q => has.has(q.paper)), qid = new Set(qs.map(q => 'question:' + q.id)), notes = S.notes.filter(n => has.has(n.on.replace(/^paper:/, '')) || qid.has(n.on)), secs = S.papers.reduce((n, p) => n + (has.has(p.id) ? p.secs : 0), 0);
  const one = keys.length === 1, d1 = one ? await api('paper?key=' + encodeURIComponent(keys[0])) : null, marks = d1?.annotations.items?.length;
  const L = [['progress', 'Reading progress', `${secs ? dur(secs) + ' of reading time, ' : ''}the page you're on, and the status`], ['highlights', 'Highlights', one ? (marks ? plural(marks, 'highlight') + ', with their notes' : 'none') : 'with their notes'],
    ['questions', 'Questions', qs.length ? plural(qs.length, 'question') + ', with what you learned' : 'none'], ['notes', 'My notes', one ? 'what you wrote on the Notes tab' : 'what you wrote on their Notes tabs'], ['claude', "Claude's notes", notes.length ? `${plural(notes.length, 'note')}, on the ${one ? 'paper' : 'papers'} and the questions` : 'none']];
  const d = dialog(one ? `Reset this ${S.paper.get(keys[0]).book ? 'book' : 'paper'}?` : `Reset ${keys.length} papers?`, `<p style="margin:0 0 12px">${one ? `“${esc(short(S.paper.get(keys[0]).meta.title, 120))}”. ` : ''}Choose what to clear. The PDF, details, tags and code stay.</p>
    ${L.map(([k, t, s]) => `<label class="pickrow"><input type="checkbox" value="${k}"${s === 'none' ? ' disabled' : ' checked'}><span><b>${t}</b><span class="sub">${s}</span></span></label>`).join('')}
    <p class="sub" style="margin:12px 0 0">What you clear is kept in the .trash folder.</p>`, '<button class="btn" data-no>Cancel</button><button class="btn danger" data-ok>Reset</button>');
  const picked = () => $$('input:checked', d).map(i => i.value); d.addEventListener('change', () => { $('[data-ok]', d).disabled = !picked().length; });
  $('[data-no]', d).addEventListener('click', () => d.close());
  $('[data-ok]', d).addEventListener('click', guard(async e => { const what = picked(); e.target.disabled = true; d.close(); await run({ keys, what }, one ? (S.paper.get(keys[0]).book ? 'Book reset' : 'Paper reset') : `Reset ${plural(keys.length, 'paper')}`); }));
});
