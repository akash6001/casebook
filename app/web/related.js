// The Related tab of a paper: what it cites, what cites it, and papers like it.
// Semantic Scholar is asked when the tab is opened, and the answer is kept.  The one-line summaries are asked for
// once the lists are on the page, and slip in under each paper when they come.
import { $, $$, api, authors, esc, guard, paperUrl, refresh, toast, when } from './ui.js';
import { lookup } from './papers.js';

const LISTS = [['cites', 'Cites'], ['citedBy', 'Cited by'], ['similar', 'Similar']], STEP = 10;
const why = l => { const t = (l || []).join(', ') || 'cited'; return t[0].toUpperCase() + t.slice(1); };
const KEY = { cites: 'Semantic Scholar counts this among the works that shaped this paper most', citedBy: 'Semantic Scholar thinks this paper shaped that one' };
// Why it is there: the sentence that cites it on one line, and all of them when opened.
const said = x => !x.said?.length ? x.why?.length ? `<p class="how"><b>${why(x.why)}</b></p>` : '' : `<details class="how"><summary><b>${why(x.why)}</b> <span>“${esc(x.said[0].text)}”</span></summary>${x.said.map(s => `<p>${s.why.length && x.said.length > 1 ? `<b>${why(s.why)}</b> ` : ''}“${esc(s.text)}”</p>`).join('')}</details>`;
const num = n => n.toLocaleString('en-US');
const link = x => x.arxiv ? 'https://arxiv.org/abs/' + x.arxiv : x.doi ? 'https://doi.org/' + x.doi : 'https://www.semanticscholar.org/paper/' + encodeURIComponent(x.id);

/** The one button at the end of a list: it opens the list, and once open it closes it again. draw() draws the list the
 *  other way, and gives back where, if that isn't `el`. An open list keeps the button in sight, however long it is. */
export function moreOrLess(el, open, more, draw) {
  el.insertAdjacentHTML('beforeend', `<button class="btn sm${open ? ' less' : ''}" data-more aria-expanded="${open}">${open ? 'Show less' : more}</button>`);
  $(':scope > [data-more]', el).addEventListener('click', () => { const b = $('[data-more]', draw() || el); b?.focus({ preventScroll: true }); if (open) b?.scrollIntoView({ block: 'nearest' }); });
}
/** Add one of its papers to Papers. Gives back its key here. */
export async function addPaper(x) {
  let meta = { title: x.title, authors: x.authors, year: x.year, venue: x.venue, doi: x.doi, arxiv: x.arxiv, bibtype: 'misc', kind: 'paper' };
  if (x.arxiv || x.doi) { const f = await lookup(x.arxiv ? 'arXiv:' + x.arxiv : x.doi).catch(() => ({})); if (f.sure && f.meta) meta = f.meta; else if (x.arxiv) meta._pdf_url = 'https://arxiv.org/pdf/' + x.arxiv; }
  const a = await api('paper', { meta }); await refresh(); toast(a.note || (a.duplicate ? 'You already have it' : 'Added to Papers'));
  return a.key;
}
/** One of its papers as a row, with Add when it isn't here yet. */
export const paperRow = (x, i, { key = '', below = '' } = {}) => `<div class="row" data-i="${i}"><div class="grow"><a class="t" href="${esc(x.have ? paperUrl(x.have) : link(x))}"${x.have ? '' : ' target="_blank" rel="noopener noreferrer"'}>${esc(x.title)}</a><small>${[key, esc([authors(x.authors), x.year].filter(Boolean).join(' ')), x.count && `cited ${num(x.count)} ${x.count === 1 ? 'time' : 'times'}`].filter(Boolean).join(' · ')}</small>${below}</div>${x.have ? '<span class="pill">You have it</span>' : `<button class="btn sm" data-add aria-label="Add ${esc(x.title)}">Add</button>`}</div>`;
export const aiLine = t => t ? `<p class="tldr"><b class="ai">AI</b> ${esc(t)}</p>` : '';

export async function relatedPanel(el, key, again = false) {
  el.innerHTML = '<p class="sub" role="status">Looking up related papers…</p>';
  const here = $('p', el); let r;
  try { r = await api(`related?key=${encodeURIComponent(key)}${again ? '&again=1' : ''}`); }
  catch (e) { if (!here.isConnected) return; el.innerHTML = `<p class="sub">${esc(e.message)}</p><button class="btn" data-again>Try again</button>`; return $('[data-again]', el).addEventListener('click', () => relatedPanel(el, key, true)); }
  if (!here.isConnected) return;  // another tab is open by now
  if (!r.found) { el.innerHTML = '<p class="sub">Semantic Scholar doesn\'t have this paper. If its DOI or arXiv id is missing, add it under Edit details and try again.</p><button class="btn" data-again>Try again</button>'; return $('[data-again]', el).addEventListener('click', () => relatedPanel(el, key, true)); }
  el.innerHTML = `${LISTS.map(([k, t]) => `<details class="rel" data-l="${k}"${k === 'cites' ? ' open' : ''}><summary><b>${t}</b>${r.failed.includes(k) ? '' : `<span class="sub">${num(Math.max(r.total[k] || 0, r[k].length))}</span>`}</summary><div></div></details>`).join('')}
    ${r.old ? '<p class="sub" style="margin:14px 0 0">These lists were saved earlier and don\'t show how each paper is cited. Semantic Scholar didn\'t answer just now, so choose “Look again” in a minute.</p>' : ''}
    <p class="sub" id="relai" role="status" style="margin:14px 0 0" hidden></p>
    <p class="sub" style="margin:14px 0 0">From <a href="https://www.semanticscholar.org/paper/${encodeURIComponent(r.id)}" target="_blank" rel="noopener noreferrer">Semantic Scholar</a>, ${esc(when(r.at).toLowerCase())}. <button class="lnk" data-again>Look again</button>${r.old ? '' : '<br>Its key citations and reasons are worked out by software, so some can be wrong or missing.'}</p>`;
  $('[data-again]', el).addEventListener('click', () => relatedPanel(el, key, true));
  for (const [k] of LISTS) list($(`[data-l=${k}] > div`, el), k, STEP);
  if (!r.old && !r.failed.length) summaries();

  async function summaries() {
    const p = $('#relai', el), say = h => { p.hidden = !h; p.innerHTML = h; };
    if (!r.short) {
      say('Getting the one-line summaries…');
      try { r.short = (await api(`related_summaries?key=${encodeURIComponent(key)}`)).short; }
      catch { say('The one-line summaries didn\'t load. <button class="lnk">Get the summaries</button>'); return $('button', p).addEventListener('click', summaries); }
      if (!p.isConnected) return;
    }
    say(Object.keys(r.short).length ? '<b class="ai">AI</b> marks a one-line summary written by Semantic Scholar\'s AI. It can be wrong.' : '');
    $$('.rel .row', el).forEach(summary);
  }
  function summary(row) {
    const t = r.short?.[r[row.closest('.rel').dataset.l][+row.dataset.i].id];
    if (t && !$('.tldr', row)) $('.grow', row).insertAdjacentHTML('beforeend', aiLine(t));
  }

  function list(box, k, most) {
    const l = r[k], total = r.total[k] || 0;
    if (r.failed.includes(k)) { box.innerHTML = '<p class="sub">This list didn\'t load. Choose “Look again” in a minute.</p>'; return; }
    if (!l.length) { box.innerHTML = `<p class="sub">${total ? k === 'cites' ? 'The publisher doesn\'t share this list.' : 'Semantic Scholar didn\'t name any of them.' : 'None listed yet.'}</p>`; return; }
    box.innerHTML = `${total > l.length && l.length >= 1000 ? `<p class="sub" style="margin:4px 0">Key citations first, then the most cited, from the ${num(l.length)} it gave.</p>` : ''}${l.slice(0, most).map((x, i) => paperRow(x, i, { key: x.key ? `<b class="key" title="${KEY[k]}">Key citation</b>` : '', below: said(x) })).join('')}`;
    $$('.row', box).forEach(summary);
    if (l.length > STEP) moreOrLess(box, most > STEP, `Show ${num(l.length - STEP)} more`, () => list(box, k, most > STEP ? STEP : l.length));
    $$('[data-add]', box).forEach(b => b.addEventListener('click', guard(async () => {
      const x = l[+b.closest('.row').dataset.i]; b.disabled = true; b.textContent = 'Adding…';
      try {
        const a = await addPaper(x);
        for (const [n] of LISTS) for (const y of r[n]) if (y.id === x.id && y.title === x.title) y.have = a;
        if (box.isConnected) list(box, k, most);
      } catch (e) { b.disabled = false; b.textContent = 'Add'; throw e; }
    })));
  }
}
