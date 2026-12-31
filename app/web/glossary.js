// The glossary: terms and abbreviations met while reading, what they mean, and where they came from.
import { $, $$, S, ICON, api, dialog, esc, guard, md, menu, paperUrl, plural, refresh, setMain, sharedHead, short, sure, toast, today, wireMd } from './ui.js';

const same = s => String(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase() || String(s).trim().toLowerCase();
const one = s => same(s).replace(/s$/, '');
/** Every meaning of this: the terms called it, or that have it as their other name. "RSSIs" finds "RSSI". Those met in this paper come first. */
export const findTerms = (s, paper = '') => {
  const k = same(s); if (!k) return []; let l = S.terms.filter(t => same(t.title) === k || same(t.aka) === k); if (!l.length && one(s).length > 1) l = S.terms.filter(t => same(t.title) === one(s));
  const mine = t => !!paper && t.paper === paper; return l.sort((a, b) => mine(b) - mine(a));
};
/** What another meaning of this is called: "RSSI", also when "RSSIs" was selected. */
export const termName = s => (S.terms.find(t => same(t.title) === same(s)) || S.terms.find(t => same(t.title) === one(s)))?.title || s;
export const termUrl = id => '#/glossary?term=' + encodeURIComponent(id);
const from = t => { const p = S.paper.get(t.paper); return p ? `<a href="${paperUrl(p.id, t.page, t.y, '', 't:' + t.id)}">${esc(short(p.meta.title, 60))}${t.page ? ', p. ' + t.page : ''}</a>` : ''; };

/** Add a term or change one. spot says where it was met: {paper, page, y}. */
export function termBox({ term = null, title = '', spot = {}, done } = {}) {
  title = title.replace(/\s+/g, ' ').replace(/^[\s.,;:()[\]"“”]+|[\s.,;:[\]"“”]+$/g, '');
  const both = /^(.{4,100}?)\s*\(([A-Z][\w-]{1,11})\)?$/.exec(title), aka = both ? both[1] : ''; if (both) title = both[2]; else if (!title.includes('(')) title = title.replace(/\)$/, '');
  const p = S.paper.get(term ? term.paper : spot.paper), d = dialog(term ? 'Edit term' : 'Add to glossary', `<label class="f" for="gt" style="margin-top:0">Term</label><input class="inp" id="gt" style="width:100%" autocomplete="off"><div id="gh"></div>
    <label class="f" for="ga">Stands for, or also called <span class="sub">(optional)</span></label><input class="inp" id="ga" style="width:100%" autocomplete="off">
    <label class="f" for="gm">What it means</label><textarea class="big" id="gm" style="min-height:110px" placeholder="In your own words"></textarea>
    ${p ? `<p class="sub" style="margin:10px 0 0">From ${esc(short(p.meta.title, 80))}${(term || spot).page ? ', p. ' + (term || spot).page : ''}</p>` : ''}`, '<button class="btn pri" data-ok>Save</button>');
  const gt = $('#gt', d), ga = $('#ga', d), gm = $('#gm', d), ok = $('[data-ok]', d); gt.value = term ? term.title : title; ga.value = term ? term.aka : aka; gm.value = term ? term.text : '';
  // the same term again is another meaning, once it says what it stands for
  const check = () => {
    const l = S.terms.filter(t => t.id !== term?.id && same(t.title) === same(gt.value)), twin = l.find(t => same(t.aka) === same(ga.value)) || (!term && !ga.value.trim() && l[0]);
    ok.disabled = !gt.value.trim() || !!twin; const names = l.map(t => `<a href="${termUrl(t.id)}">${esc(t.aka || t.title)}</a>`).join(', ');
    $('#gh', d).innerHTML = twin ? `<p class="sub" style="margin:6px 0 0">Already in your glossary: ${names}. For another meaning, fill in what it stands for.</p>` : l.length ? `<p class="sub" style="margin:6px 0 0">Another meaning, beside ${names}.</p>` : '';
  };
  gt.addEventListener('input', check); ga.addEventListener('input', check); check(); (gt.value ? gm : gt).focus();
  if (!term && spot.paper && gt.value && !ga.value) api(`stands-for?key=${encodeURIComponent(spot.paper)}&term=${encodeURIComponent(gt.value)}`).then(r => { if (r.text && !ga.value && ga.isConnected) { ga.value = r.text; check(); } }).catch(() => {});
  const save = guard(async () => {
    if (ok.disabled) return;
    const b = { title: gt.value, aka: ga.value, text: gm.value }, r = await (term ? api('term', { ...b, id: term.id, base: term.text }, 'PUT') : api('term', { ...b, ...spot, date: today() }));
    await refresh(); d.close(); toast(term ? 'Saved' : 'Added to your glossary'); done?.(r.id);
  });
  ok.addEventListener('click', save);
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.target !== gm || e.ctrlKey || e.metaKey) && e.target.matches('input,textarea')) { e.preventDefault(); save(); } });
}

export function viewGlossary(params) {
  let show = params.get('term') || '';
  const used = [...new Set(S.terms.map(t => t.paper))].map(k => S.paper.get(k)).filter(Boolean).sort((a, b) => a.meta.title.localeCompare(b.meta.title));
  const el = setMain(`${sharedHead('glossary', '<button class="btn pri" id="ga1">Add a term</button>', 'Terms and abbreviations from your papers, and what they mean.')}
    ${S.terms.length ? `<div class="libbar"><input id="gf" type="search" placeholder="Find a term" aria-label="Find a term"><select id="gp" aria-label="Paper"><option value="">All papers</option>${used.map(p => `<option value="${esc(p.id)}">${esc(short(p.meta.title, 70))}</option>`).join('')}</select><span class="sub" id="gc"></span></div><div id="gl"></div>`
    : '<div class="card"><h3>No terms yet</h3><p class="sub" style="margin:0">While reading, select a term or abbreviation and choose “Add to glossary”. It keeps the page you found it on. Next time you select it in any paper, its meaning shows up.</p></div>'}`);
  $('#ga1', el).addEventListener('click', () => addTerm()); if (!S.terms.length) return;
  const draw = () => {
    const f = $('#gf').value.trim().toLowerCase(), k = $('#gp').value, l = S.terms.filter(t => (!k || t.paper === k) && `${t.title} ${t.aka} ${t.text}`.toLowerCase().includes(f)); let last = '';
    const letter = t => { const c = t.title.normalize('NFD')[0].toUpperCase(); return /\p{L}/u.test(c) ? c : '#'; };
    $('#gc').textContent = l.length === S.terms.length ? plural(l.length, 'term') : `${l.length} of ${S.terms.length}`;
    $('#gl').innerHTML = l.map(t => { const c = letter(t), head = c !== last ? `${last ? '</div>' : ''}<h2 class="sec gletter">${c}</h2><div class="card gls">` : ''; last = c;
      return `${head}<div class="gterm" id="term-${esc(t.id)}"><div class="gname"><b>${esc(t.title)}</b>${t.aka ? `<span class="sub">${esc(t.aka)}</span>` : ''}</div><div class="gmean">${t.text ? `<div class="md">${md(t.text)}</div>` : `<button class="link" data-ed="${esc(t.id)}">Add what it means</button>`}${from(t) ? `<div class="sub">${from(t)}</div>` : ''}</div>${menu(ICON.more, `<button data-ed="${esc(t.id)}">Edit</button><button data-rm="${esc(t.id)}" class="danger">Delete</button>`, 'right')}</div>`; }).join('') + (l.length ? '</div>' : '<p class="sub">Nothing matches.</p>');
    wireMd($('#gl')); $$('.gterm details.menu summary', el).forEach(s => s.setAttribute('aria-label', 'More for ' + $$('.gname > *', s.closest('.gterm')).map(x => x.textContent).join(', ')));
    $$('[data-ed]', el).forEach(b => b.addEventListener('click', () => termBox({ term: S.term.get(b.dataset.ed), done: draw })));
    $$('[data-rm]', el).forEach(b => b.addEventListener('click', guard(async () => { const t = S.term.get(b.dataset.rm); if (!await sure(`Delete “${short(t.title + (t.aka ? `, ${t.aka}` : ''), 80)}”?`, 'You can still get it back from the .trash folder.', 'Delete')) return; await api('item?kind=term&id=' + encodeURIComponent(t.id), undefined, 'DELETE'); await refresh(); toast('Deleted'); S.terms.length ? draw() : viewGlossary(new URLSearchParams()); })));
    const at = show && document.getElementById('term-' + show); show = ''; if (at) { at.classList.add('here'); at.scrollIntoView({ block: 'center' }); }
  };
  $('#gf').addEventListener('input', draw); $('#gp').addEventListener('change', draw); draw();
}
/** Add from anywhere; the glossary, if it's open, shows the new term. */
export const addTerm = (spot = {}, title = '') => termBox({ title, spot, done: id => { if (location.hash.startsWith('#/glossary')) viewGlossary(new URLSearchParams({ term: id })); else dispatchEvent(new Event('casebook-added')); } });
