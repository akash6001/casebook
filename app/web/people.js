// People: whose work you follow, with what they wrote. You add them, and their papers here are found by their name.
import { $, $$, S, ICON, api, dialog, esc, guard, menu, paperUrl, plural, refresh, setMain, sharedHead, short, toast } from './ui.js';
import { addPaper, moreOrLess, paperRow } from './related.js';

const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), firsts = s => plain(s).split(/[\s.\-‐]+/).filter(Boolean);
/** Whether two first names can be one person's: "K. N." and "Kimberly", but not "Joshua" and "John". */
const fits = (a, b) => a.every((x, i) => i >= b.length || x === b[i] || ((x.length === 1 || b[i].length === 1) && x[0] === b[i][0]));

/** The authors of these papers: { name, last, papers }. Initials join the full name they fit, unless they fit several. */
export function authorsOf(papers) {
  const forms = new Map();
  for (const p of papers) for (const a of new Set(p.meta.authors || [])) {
    const [last, ...rest] = String(a).split(',').map(s => s.trim()), first = rest.join(' ').trim(); if (!last) continue;
    const k = plain(last) + '|' + firsts(first).join(' '); if (!forms.has(k)) forms.set(k, { last, first, papers: new Set() }); forms.get(k).papers.add(p);
  }
  const by = new Map(), size = f => firsts(f.first).join('').length;
  for (const f of [...forms.values()].sort((a, b) => size(b) - size(a))) {
    const k = plain(f.last), l = by.get(k) || by.set(k, []).get(k), same = l.filter(x => x.all.every(n => fits(firsts(f.first), n)));
    if (same.length === 1) { same[0].all.push(firsts(f.first)); f.papers.forEach(p => same[0].papers.add(p)); } else l.push({ ...f, all: [firsts(f.first)] });
  }
  return [...by.values()].flat().map(x => ({ last: x.last, first: x.first, name: [x.first, x.last].filter(Boolean).join(' '), papers: [...x.papers].sort((a, b) => (b.meta.year || 0) - (a.meta.year || 0) || a.meta.title.localeCompare(b.meta.title)) }))
    .sort((a, b) => plain(a.last).localeCompare(plain(b.last)) || plain(a.first).localeCompare(plain(b.first)));
}

/** The author among these that a saved person is: the one with the same name, or else the only one it fits. */
export function authorOf(person, authors) {
  const l = authors.filter(a => plain(a.last) === plain(person.last)), f = firsts(person.first), same = l.filter(a => firsts(a.first).join(' ') === f.join(' ')), fit = same.length ? same : l.filter(a => fits(f, firsts(a.first)));
  return fit.length === 1 ? fit[0] : null;
}
const full = x => [x.first, x.last].filter(Boolean).join(' ');
/** "Ada B. Sample" or "Sample, Ada B." as { last, first }. "van", "de" and the like stay with the last name. */
export function nameOf(text) {
  const t = text.replace(/\s+/g, ' ').trim(); if (t.includes(',')) { const [last, ...r] = t.split(','); return { last: last.trim(), first: r.join(' ').trim() }; }
  const w = t.split(' '); let i = w.length - 1; while (i > 1 && /^\p{Ll}/u.test(w[i - 1])) i--;
  return { last: w.slice(i).join(' '), first: w.slice(0, i).join(' ') };
}
const many = l => { const b = l.filter(p => p.book).length, n = l.length - b; return [n && plural(n, 'paper'), b && plural(b, 'book')].filter(Boolean).join(', '); };

/** Pick from the authors of the papers here, or type any name. */
function addPeople(done) {
  const all = authorsOf(S.papers), mine = new Set(S.people.map(x => authorOf(x, all)).filter(Boolean)), l = all.filter(a => !mine.has(a)).sort((a, b) => b.papers.length - a.papers.length), on = new Set();
  const d = dialog('Add people', `<input class="inp" id="nf" type="search" style="width:100%" placeholder="Find an author, or type any name" aria-label="Find an author, or type any name" autocomplete="off"><div class="names" id="nl"></div>`, '<button class="btn pri" data-ok disabled>Add</button>');
  const nf = $('#nf', d), nl = $('#nl', d), ok = $('[data-ok]', d); let typed = null;
  const draw = () => {
    const words = plain(nf.value).split(/\s+/).filter(Boolean), shown = l.map((a, i) => [a, i]).filter(([a]) => words.every(w => plain(a.name + ' ' + a.last).includes(w)));
    const n = nameOf(nf.value), known = [...all, ...S.people].some(a => plain(full(a)) === plain(full(n))); typed = n.last && !known ? n : null;
    nl.innerHTML = shown.map(([a, i]) => `<label class="pickrow"><input type="checkbox" value="${i}"${on.has(i) ? ' checked' : ''}><span><b>${esc(a.name)}</b><span class="sub">${many(a.papers)}: ${esc(short(a.papers[0].meta.title, 70))}</span></span></label>`).join('')
      + (typed ? `<p class="sub" style="margin:12px 0 0">${shown.length ? 'Someone else?' : 'Nobody in your papers has this name.'} <button class="lnk" data-typed>Add ${esc(full(typed))}</button></p>` : shown.length ? '' : `<p class="sub">${known ? 'Already in your list.' : 'Everyone from your papers is in your list. Type a name to add someone else.'}</p>`);
  };
  const count = () => { ok.disabled = !on.size; ok.textContent = on.size > 1 ? `Add ${on.size} people` : 'Add'; };
  const save = guard(async list => { await api('people', { people: list.map(a => ({ last: a.last, first: a.first })) }); await refresh(); d.close(); toast(list.length > 1 ? `Added ${list.length} people` : 'Added ' + full(list[0])); done(); });
  nl.addEventListener('change', e => { const i = +e.target.value; if (e.target.checked) on.add(i); else on.delete(i); count(); });
  nl.addEventListener('click', e => { if (e.target.closest('[data-typed]')) save([typed, ...[...on].map(i => l[i])]); });
  nf.addEventListener('input', draw); ok.addEventListener('click', () => save([...on].map(i => l[i]))); draw(); nf.focus();
}

const FEW = 5, found = new Map();  // what was looked up since the page was loaded, by person
export function viewPeople() {
  const el = setMain(`${sharedHead('people', '<button class="btn pri" id="na1">Add people</button>', 'People whose work you follow, and what they wrote.')}
    ${S.people.length ? '<div class="libbar"><input id="pf" type="search" placeholder="Find a person" aria-label="Find a person"><select id="pk" aria-label="What they wrote"><option value="">Papers and books</option><option value="paper">Wrote papers</option><option value="book">Wrote books</option></select><select id="po" aria-label="Order"><option value="">A to Z</option><option value="most">Most papers first</option></select><span class="sub" id="pc"></span></div><div id="pl"></div>'
    : '<div class="card"><h3>Nobody here yet</h3><p class="sub" style="margin:0">Choose “Add people” to pick from the authors of your papers and books, or type any name.</p></div>'}`);
  $('#na1', el).addEventListener('click', () => addPeople(viewPeople)); if (!S.people.length) return;
  let shown = [];
  const draw = () => {
    const authors = authorsOf(S.papers), l = S.people.map(x => ({ ...x, name: full(x), papers: authorOf(x, authors)?.papers || [] })), words = plain($('#pf').value).split(/\s+/).filter(Boolean), kind = $('#pk').value, most = $('#po').value === 'most'; let last = null;
    shown = l.filter(x => words.every(w => plain(x.name).includes(w)) && (!kind || x.papers.some(p => !!p.book === (kind === 'book')))); if (most) shown.sort((a, b) => b.papers.length - a.papers.length); shown.sort((a, b) => b.star - a.star);
    $('#pc').textContent = shown.length === l.length ? (l.length === 1 ? '1 person' : l.length + ' people') : `${shown.length} of ${l.length}`;
    const letter = x => { const c = plain(x.last)[0]?.toUpperCase() || '#'; return /\p{L}/u.test(c) ? c : '#'; };
    $('#pl').innerHTML = shown.map((x, i) => { const c = x.star ? 'Starred' : most ? 'Everyone else' : letter(x), head = c !== last ? `${last ? '</div>' : ''}${most && !shown[0].star ? '' : `<h2 class="sec gletter">${c}</h2>`}<div class="card gls">` : ''; last = c;
      return `${head}<div class="gterm person" data-i="${i}"><div class="gname"><b>${esc(x.name)}</b><span class="sub">${x.papers.length ? many(x.papers) + ' here' : 'Nothing by them here yet'}</span></div><div class="gmean">${x.papers.length ? `<ul class="pubs">${x.papers.map(p => `<li><a href="${paperUrl(p.id)}">${esc(p.meta.title)}</a>${p.meta.year ? ` <span class="sub">${esc(p.meta.year)}</span>` : ''}${p.book ? ' <span class="pill">Book</span>' : ''}</li>`).join('')}</ul>` : ''}<div class="rest"></div></div><div class="tools"><button class="btn star" aria-pressed="${x.star}" aria-label="Star ${esc(x.name)}" title="${x.star ? 'Take the star off' : 'Star'}">${ICON.star}</button>${menu(ICON.more, '<button data-rm>Remove</button>', 'right')}</div></div>`; }).join('') + (shown.length ? '</div>' : '') || '<p class="sub">Nobody matches.</p>';
    $$('.person', el).forEach(r => {
      const x = shown[r.dataset.i]; rest($('.rest', r), x); $('.menu summary', r).setAttribute('aria-label', 'More for ' + x.name);
      $('.star', r).addEventListener('click', guard(async () => { await api('person', { id: x.id, star: !x.star }, 'PUT'); await refresh(); again(); $(`.person[data-i="${shown.findIndex(y => y.id === x.id)}"] .star`, el)?.focus({ preventScroll: true }); }));
      $('[data-rm]', r).addEventListener('click', guard(async () => { await api('item?kind=person&id=' + encodeURIComponent(x.id), undefined, 'DELETE'); await refresh(); toast(`${x.name} is off your list`); if (S.people.length) { again(); $('.tabs .n', el) && ($('.tabs [aria-current] .n', el).textContent = S.people.length); } else viewPeople(); }));
    });
  };
  const again = () => { const y = scrollY; draw(); scrollTo(0, y); };
  /** Under their papers here: a button that looks up the others, or what it found. */
  const rest = (box, x, most = FEW) => {
    const r = found.get(x.id), here = new Set(x.papers.map(p => p.id));
    const look = async b => {
      b.disabled = true; b.textContent = 'Looking…'; const t = setTimeout(() => { b.textContent = 'Semantic Scholar is busy, trying again…'; }, 5000);
      try { found.set(x.id, await api('written', { last: x.last, first: x.first, keys: x.papers.map(p => p.id) })); } finally { clearTimeout(t); const now = $(`.person[data-i="${shown.findIndex(y => y.id === x.id)}"] .rest`, el); if (now?.isConnected) rest(now, x); }
    };
    if (!r) {
      box.innerHTML = `<button class="link" aria-label="Find ${x.papers.length ? 'other ' : ''}papers by ${esc(x.name)}">Find their ${x.papers.length ? 'other ' : ''}papers</button>`;
      return $('button', box).addEventListener('click', guard(e => look(e.currentTarget)));
    }
    if (!r.found) { box.innerHTML = '<p class="sub">Semantic Scholar couldn\'t be sure who this is, so nothing is listed.</p>'; return; }
    const l = r.list.filter(p => !here.has(p.have)), other = plural(l.length, x.papers.length ? 'other paper' : 'paper');
    box.innerHTML = (l.length ? `<p class="sub">${r.from ? `${other} on arXiv under this name, newest first, since Semantic Scholar was busy. Some can be by someone else with the same name.` : `${other}, most cited first, from <a href="https://www.semanticscholar.org/author/${encodeURIComponent(r.id)}" target="_blank" rel="noopener noreferrer">Semantic Scholar</a>. It sorts papers by author itself, so one can be missing or someone else's.`}</p><div class="rel flat">${l.slice(0, most).map((p, i) => paperRow(p, i)).join('')}</div><div class="tail"></div>` : `<p class="sub">${r.from ? 'arXiv' : 'Semantic Scholar'} lists nothing else by them.</p>`) + (r.from ? '<button class="link" data-retry>Ask Semantic Scholar again</button>' : '');
    $('[data-retry]', box)?.addEventListener('click', guard(e => look(e.currentTarget)));
    if (l.length > FEW) moreOrLess($('.tail', box), most > FEW, `Show ${l.length - FEW} more`, () => { rest(box, x, most > FEW ? FEW : l.length); return $('.tail', box); });
    $$('[data-add]', box).forEach(b => b.addEventListener('click', guard(async () => {
      const p = l[+b.closest('.row').dataset.i]; b.disabled = true; b.textContent = 'Adding…';
      try { const key = await addPaper(p); for (const o of found.values()) for (const y of o.list || []) if (y.id === p.id) y.have = key; } catch (e) { b.disabled = false; b.textContent = 'Add'; throw e; }
      if (box.isConnected) again();  // it is among their papers here now
    })));
  };
  $('#pf').addEventListener('input', draw); $('#pk').addEventListener('change', draw); $('#po').addEventListener('change', draw); draw();
}
