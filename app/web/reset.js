// Starting papers over. Whatever is cleared is kept in the .trash folder.
import { $, $$, S, api, dialog, dur, esc, guard, plural, refresh, short, toast } from './ui.js';
import { restart } from './clock.js';

const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
const unsaved = () => typeof S.dirty === 'function' && S.dirty() && (toast('Save or cancel what you\'re writing first.'), true);
async function run(body, said) { await api('reset', body); restart(); await refresh(); toast(said); reload(); }

/** "20 papers and 9 books": exactly what is meant, since books are kept as papers inside the app. */
export const counted = keys => { const b = keys.filter(k => S.paper.get(k)?.book).length, p = keys.length - b; return [p && plural(p, 'paper'), b && plural(b, 'book')].filter(Boolean).join(' and '); };
export const resetAll = () => S.papers.length ? resetPapers(S.papers.map(p => p.id), true) : toast('There is nothing to reset yet.');
/** Choose what to clear, for one paper or several. */
export const resetPapers = guard(async (keys, all) => {
  if (unsaved()) return;
  const said = counted(keys), has = new Set(keys), qs = S.questions.filter(q => has.has(q.paper)), qid = new Set(qs.map(q => 'question:' + q.id)), notes = S.notes.filter(n => has.has(n.on.replace(/^paper:/, '')) || qid.has(n.on)), secs = S.papers.reduce((n, p) => n + (has.has(p.id) ? p.secs : 0), 0);
  const one = keys.length === 1, d1 = one ? await api('paper?key=' + encodeURIComponent(keys[0])) : null, marks = d1?.annotations.items?.length;
  const L = [['time', 'Reading time', `${secs ? dur(secs) + ', and ' : ''}the page you're on`], ['status', 'Status', 'back to To read'], ['highlights', 'Highlights', one ? (marks ? plural(marks, 'highlight') + ', with their notes' : 'none') : 'with their notes'],
    ['questions', 'Questions', qs.length ? plural(qs.length, 'question') + ', with what you learned' : 'none'], ['notes', 'My notes', one ? 'what you wrote on the Notes tab' : 'what you wrote on their Notes tabs'], ['claude', 'AI notes', notes.length ? `${plural(notes.length, 'note')}, on ${one ? 'it' : 'them'} and the questions` : 'none']];
  const d = dialog(one ? `Reset this ${S.paper.get(keys[0]).book ? 'book' : 'paper'}?` : `Reset ${counted(keys)}?`, `<p style="margin:0 0 12px">${one ? `“${esc(short(S.paper.get(keys[0]).meta.title, 120))}”. ` : ''}Tick what to clear. ${one ? 'The PDF' : 'PDFs'}, details and tags stay.</p>
    ${L.map(([k, t, s]) => `<label class="pickrow"><input type="checkbox" value="${k}"${s === 'none' ? ' disabled' : ''}><span><b>${t}</b><span class="sub">${s}</span></span></label>`).join('')}
    <p class="sub" style="margin:12px 0 0">What you clear is kept in the .trash folder.</p>`, '<button class="btn" data-no>Cancel</button><button class="btn danger" data-ok disabled>Reset</button>');
  const picked = () => $$('input:checked', d).map(i => i.value); d.addEventListener('change', () => { $('[data-ok]', d).disabled = !picked().length; });
  $('[data-no]', d).addEventListener('click', () => d.close());
  $('[data-ok]', d).addEventListener('click', guard(async e => { const what = picked(); e.target.disabled = true; d.close(); if (all && what.includes('time')) await api('reset', { all: true, what: ['time'] }); await run({ keys, what }, one ? (S.paper.get(keys[0]).book ? 'Book reset' : 'Paper reset') : `Reset ${said}`); }));
});
