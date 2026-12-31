// People: everyone who wrote your papers and books, with what they wrote. The list makes itself from the papers' details.
import { $, $$, S, api, esc, guard, paperUrl, plural, setMain, sharedHead } from './ui.js';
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

const FEW = 5, found = new Map();  // what was looked up since the page was loaded, by name
export function viewPeople() {
  const all = () => authorsOf(S.papers), any = all().length;
  const el = setMain(`${sharedHead('people', '', 'Everyone who wrote your papers and books, and what they wrote. The list fills itself in.')}
    ${any ? '<div class="libbar"><input id="pf" type="search" placeholder="Find a person" aria-label="Find a person"><select id="po" aria-label="Order"><option value="">A to Z</option><option value="most">Most papers first</option></select><span class="sub" id="pc"></span></div><div id="pl"></div>'
    : '<div class="card"><h3>Nobody here yet</h3><p class="sub" style="margin:0">Add a paper and its authors show up here.</p></div>'}`);
  if (!any) return;
  let shown = [];
  const draw = () => {
    const l = all(), words = plain($('#pf').value).split(/\s+/).filter(Boolean), most = $('#po').value === 'most'; let last = '';
    shown = l.filter(x => words.every(w => plain(x.name).includes(w))); if (most) shown = shown.sort((a, b) => b.papers.length - a.papers.length);
    $('#pc').textContent = shown.length === l.length ? (l.length === 1 ? '1 person' : l.length + ' people') : `${shown.length} of ${l.length}`;
    const letter = x => { const c = plain(x.last)[0]?.toUpperCase() || '#'; return /\p{L}/u.test(c) ? c : '#'; };
    $('#pl').innerHTML = (most ? '<div class="card gls">' : '') + shown.map((x, i) => { const c = letter(x), head = !most && c !== last ? `${last ? '</div>' : ''}<h2 class="sec gletter">${c}</h2><div class="card gls">` : ''; last = c;
      return `${head}<div class="gterm person" data-i="${i}"><div class="gname"><b>${esc(x.name)}</b><span class="sub">${plural(x.papers.length, 'paper')} here</span></div><div class="gmean"><ul class="pubs">${x.papers.map(p => `<li><a href="${paperUrl(p.id)}">${esc(p.meta.title)}</a>${p.meta.year ? ` <span class="sub">${esc(p.meta.year)}</span>` : ''}</li>`).join('')}</ul><div class="rest"></div></div></div>`; }).join('') + (shown.length ? '</div>' : '') || '<p class="sub">Nobody matches.</p>';
    $$('.person', el).forEach(r => rest($('.rest', r), shown[r.dataset.i]));
  };
  /** Under their papers here: a button that looks up the others, or what it found. */
  const rest = (box, x, most = FEW) => {
    const r = found.get(x.name), here = new Set(x.papers.map(p => p.id));
    if (!r) {
      box.innerHTML = `<button class="link" aria-label="Find other papers by ${esc(x.name)}">Find their other papers</button>`;
      return $('button', box).addEventListener('click', guard(async e => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Looking…';
        try { found.set(x.name, await api('person', { last: x.last, first: x.first, keys: x.papers.map(p => p.id) })); } finally { if (box.isConnected) rest(box, x); }
      }));
    }
    if (!r.found) { box.innerHTML = '<p class="sub">Semantic Scholar couldn\'t be sure who this is, so nothing is listed.</p>'; return; }
    const l = r.list.filter(p => !here.has(p.have));
    box.innerHTML = l.length ? `<p class="sub">${plural(l.length, 'other paper')}, most cited first, from <a href="https://www.semanticscholar.org/author/${encodeURIComponent(r.id)}" target="_blank" rel="noopener noreferrer">Semantic Scholar</a>. It sorts papers by author itself, so one can be missing or someone else's.</p><div class="rel flat">${l.slice(0, most).map((p, i) => paperRow(p, i)).join('')}</div><div class="tail"></div>` : '<p class="sub">Semantic Scholar lists nothing else by them.</p>';
    if (l.length > FEW) moreOrLess($('.tail', box), most > FEW, `Show ${l.length - FEW} more`, () => { rest(box, x, most > FEW ? FEW : l.length); return $('.tail', box); });
    $$('[data-add]', box).forEach(b => b.addEventListener('click', guard(async () => {
      const p = l[+b.closest('.row').dataset.i]; b.disabled = true; b.textContent = 'Adding…';
      try { const key = await addPaper(p); for (const o of found.values()) for (const y of o.list || []) if (y.id === p.id) y.have = key; } catch (e) { b.disabled = false; b.textContent = 'Add'; throw e; }
      if (box.isConnected) { const y = scrollY; draw(); scrollTo(0, y); }  // it is among their papers here now
    })));
  };
  $('#pf').addEventListener('input', draw); $('#po').addEventListener('change', draw); draw();
}
