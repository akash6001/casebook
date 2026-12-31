// Tags: label papers and questions, and mark the prerequisites of a paper.
import { $, $$, S, ICON, STATUS, api, askText, chipEditor, esc, guard, menu, ownWords, paperUrl, plural, refresh, setMain, slug, sure, tagPill, tagUrl, toast } from './ui.js';
import { hit, questionTree } from './questions.js';
import { noteCard, pasteNote } from './notes.js';

export const tagNames = () => S.tags.map(t => t.title);
/** Papers this tag still stands in front of. */
export const waiting = t => t.first.map(k => S.paper.get(k)).filter(p => p && p.meta.status !== 'read');

async function rename(t) {
  const to = await askText(`Rename “${t.title}”`, t.title, 'Rename'); if (!to || to === t.title) return null;
  const other = S.tag.get(slug(to));
  if (other && other.id !== t.id && !await sure(`Merge into “${other.title}”?`, `That tag is already in use. Everything tagged “${t.title}” moves to it.`, 'Merge')) return null;
  await api('tag/rename', { from: t.title, to }); await refresh(); toast(other && other.id !== t.id ? 'Merged' : 'Renamed'); return slug(to);
}
async function remove(t) {
  if (!await sure(`Remove “${t.title}” everywhere?`, `It comes off ${plural(t.papers.length, 'paper')}. The papers stay${t.text ? ', and your note on the tag moves to .trash' : ''}.`, 'Remove')) return false;
  await api('tag/rename', { from: t.title, to: '' }); await refresh(); toast('Tag removed'); return true;
}
export function viewTags() {
  const el = setMain(`<div class="pagehead"><h1>Tags</h1></div><p class="lede">Label papers to find them again, and mark the ones that are prerequisite knowledge for a paper.</p>
    ${S.tags.length ? '<div class="libbar"><input id="tf" type="search" placeholder="Find a tag" aria-label="Find a tag"><span class="sub" id="tc"></span></div><div id="tl"></div>' : '<div class="card"><h3>No tags yet</h3><p class="sub" style="margin:0">Open a paper and choose its Tags tab, or tick several papers on the Papers page to tag them together.</p></div>'}`);
  if (!S.tags.length) return;
  const draw = () => {
    const f = $('#tf').value.toLowerCase(), l = S.tags.filter(t => t.title.toLowerCase().includes(f)), todo = l.filter(t => waiting(t).length).sort((a, b) => waiting(b).length - waiting(a).length), rest = l.filter(t => !todo.includes(t)).sort((a, b) => b.papers.length - a.papers.length || a.title.localeCompare(b.title));
    $('#tc').textContent = l.length === S.tags.length ? plural(l.length, 'tag') : `${l.length} of ${S.tags.length}`;
    const row = t => `<div class="row"><div class="grow"><a class="t" href="${tagUrl(t.title)}">${esc(t.title)}</a><small>${[waiting(t).length && `prerequisite for ${plural(waiting(t).length, 'paper')}`, plural(t.papers.length, 'paper'), t.questions.length && plural(t.questions.length, 'question'), t.notes.length && plural(t.notes.length, 'AI note')].filter(Boolean).join(' · ')}</small></div>${menu(ICON.more, `<button data-rn="${t.id}">Rename or merge</button><button data-rm="${t.id}" class="danger">Remove everywhere</button>`, 'right')}</div>`;
    $('#tl').innerHTML = `${todo.length ? `<h2 class="sec" style="margin-top:8px">Prerequisite knowledge</h2><div class="card">${todo.map(row).join('')}</div>` : ''}${rest.length ? `<h2 class="sec">${todo.length ? 'All other tags' : 'All tags'}</h2><div class="card">${rest.map(row).join('')}</div>` : ''}${l.length ? '' : '<p class="sub">Nothing matches.</p>'}`;
    $$('[data-rn]', el).forEach(b => b.addEventListener('click', guard(async () => { if (await rename(S.tag.get(b.dataset.rn))) draw(); })));
    $$('[data-rm]', el).forEach(b => b.addEventListener('click', guard(async () => { if (await remove(S.tag.get(b.dataset.rm))) draw(); })));
  };
  $('#tf').addEventListener('input', draw); draw();
}
export async function viewTag(id) {
  const t = S.tag.get(id); if (!t) throw new Error('Nothing has that tag any more.');
  const papers = t.papers.map(k => S.paper.get(k)).filter(Boolean), qs = t.questions.map(k => S.question.get(k)), again = () => S.tag.has(id) ? viewTag(id) : (location.hash = '#/tags');
  const el = setMain(`<div class="crumb"><a href="#/tags">Tags</a></div><div class="pagehead"><h1>${esc(t.title)}</h1>${menu(ICON.more, '<button id="rn">Rename or merge</button><button id="pn">Paste an AI note</button><button id="rm" class="danger">Remove everywhere</button>', 'right')}</div>
    <div class="two"><div><div class="card"><h3>${plural(papers.length, 'paper')}</h3>${papers.sort((a, b) => t.first.includes(b.id) - t.first.includes(a.id)).map(p => `<div class="row"><div class="grow"><a class="t" href="${paperUrl(p.id)}">${esc(p.meta.title)}</a>${t.first.includes(p.id) ? '<small>needs this as prerequisite knowledge</small>' : ''}</div><span class="pill ${p.meta.status}">${STATUS[p.meta.status]}</span></div>`).join('') || '<p class="sub" style="margin:0">None yet.</p>'}</div>
      ${qs.length ? `<div class="card" style="margin-top:12px"><h3>${plural(qs.length, 'question')}</h3>${questionTree(qs, true)}</div>` : ''}<div id="notes" style="margin-top:14px"></div></div>
    <div><div id="own"></div><div class="card"><h3>Also mentioned in</h3><div id="fr"><p class="sub">Looking…</p></div></div></div></div>`);
  ownWords($('#own'), { at: 'tag:' + t.id, title: 'My note', text: t.text, hint: 'Anything worth keeping about this topic', ready: true, save: (text, base) => api('tag', { name: t.title, text, ...(t.text ? { base } : {}) }, 'PUT') });
  $('#rn').addEventListener('click', guard(async () => { const to = await rename(t); if (to) to === id ? again() : location.hash = '#/tag/' + to; }));
  $('#rm').addEventListener('click', guard(async () => { if (await remove(t)) location.hash = '#/tags'; }));
  $('#pn').addEventListener('click', () => pasteNote({ tag: t.title, done: again }));
  for (const n of t.notes) { const b = document.createElement('div'); $('#notes').append(b); await noteCard(b, n, { open: t.notes.length === 1, changed: again }); if (!$('#notes')) return; }
  const r = (await api('search?q=' + encodeURIComponent(t.title.replace(/-/g, ' ')))).filter(h => h.kind !== 'tag' && !(h.kind === 'note' && t.notes.includes(h.id)) && !(h.kind === 'paper' && t.papers.includes(h.id))).slice(0, 6);
  if ($('#fr')) $('#fr').innerHTML = r.map(h => hit(h, t.title.replace(/-/g, ' '))).join('') || '<p class="sub" style="margin:0">Nothing else.</p>';
}

/** The Tags tab of a paper: a label for each tag. A click moves it in or out of the prerequisites. */
export function paperTags(el, key, changed) {
  const p = S.paper.get(key), l = p.meta.tags, first = new Set(p.meta.prereqs.map(slug));
  const chip = (t, i) => { const on = first.has(slug(t)); return `<span class="pill tg"><button data-first="${i}" aria-pressed="${on}" title="${on ? 'Not a prerequisite' : 'Mark as a prerequisite'}">${esc(t)}</button><button data-x="${i}" aria-label="Remove ${esc(t)}">×</button></span>`; };
  const group = (title, on) => { const h = l.map((t, i) => first.has(slug(t)) === on ? chip(t, i) : '').join(''); return h && `<h3 class="tgh">${title}</h3><div class="chips">${h}</div>`; };
  el.innerHTML = `<div id="tadd"></div>${group('Prerequisite knowledge', true)}${group(first.size ? 'Other tags' : 'Tags', false)}${l.length && !first.size ? '<p class="sub" style="margin:9px 0 0">Click a tag if this paper expects you to know it already.</p>' : ''}`;
  const put = async (tags, prereqs) => { await api('paper', { key, meta: { tags, prereqs } }, 'PUT'); await refresh(); changed(); };
  chipEditor($('#tadd', el), [], { draw: () => '', options: tagNames().filter(t => !l.some(x => slug(x) === slug(t))), placeholder: 'Add tags, with commas between them', save: async n => { await put([...l, ...n], p.meta.prereqs); setTimeout(() => $('#tadd input')?.focus(), 0); } });
  $$('[data-first]', el).forEach(c => c.addEventListener('click', guard(async () => { const t = l[c.dataset.first]; await put(l, first.has(slug(t)) ? p.meta.prereqs.filter(x => slug(x) !== slug(t)) : [...p.meta.prereqs, t]); $$('.tg [data-first]').find(x => x.textContent === t)?.focus(); })));
  $$('[data-x]', el).forEach(b => b.addEventListener('click', guard(() => { const t = slug(l[b.dataset.x]); return put(l.filter(x => slug(x) !== t), p.meta.prereqs.filter(x => slug(x) !== t)); })));
}
