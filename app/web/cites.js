// Links inside a PDF: hover a citation to read its reference, click it (or a
// link to a figure, table, equation or section) to go there, then come back.
// Many older PDFs have no links, so there a [12] in the text is matched with the numbered list at the end.
import { $, esc, short } from './ui.js';
import { joined } from './pdftext.js';
const OTHER = /^(fig|tab|eq|sec|sub|chap|app|para|part|page|foot|hfoot|alg|line|lst|thm|theorem|toc|item)/i;
const cited = /^(.*\bcite\.).*/, kin = name => typeof name !== 'string' ? '' : cited.test(name) ? name.replace(cited, '$1') : name.replace(/\d+/g, '#');
const CITE = /\[(\d{1,3}(?:\s*[,;\u2013\u2014-]\s*\d{1,3})*)\]/g, STARTS = [/^\s*\[\s*(\d{1,3})\s*\]/, /^\s*(\d{1,3})\.(?!\d)/], LAST = 60;
const LABELS = [/^\s*\[(\d+)\]/, /^\s*(\d{1,3})\.(?=\s|$)/];

const plain = items => joined(items).replace(/(\p{Ll})-\n(?=\p{Ll})/gu, '$1').replace(/\s+/g, ' ').trim();
/** The numbered references at the end of a PDF: number -> its page, the point where it starts, and its words. */
export async function listed(doc) {
  const all = [];
  for (let n = Math.max(1, doc.numPages - LAST + 1); n <= doc.numPages; n++) for (const t of (await (await doc.getPage(n)).getTextContent()).items) if (t.str || t.hasEOL) all.push({ t, n, y: t.transform[5], h: Math.abs(t.transform[3]) || 9 });
  let p = null;  // the text before this one, to see whether a new line starts here
  const starts = all.map((x, i) => { if (!x.t.str.trim()) return ''; const fresh = !p || p.n !== x.n || Math.abs(p.y - x.y) > .5 * x.h; p = x; return fresh ? all.slice(i, i + 6).map(z => z.t.str).join('') : ''; });
  for (const mark of STARTS) {
    const at = starts.flatMap((s, i) => { const m = mark.exec(s); return m ? [[+m[1], i]] : []; });
    let best = [];  // the longest run of 1, 2, 3…, and the last one of those
    at.forEach(([num], j) => { if (num !== 1) return; const run = [at[j]]; for (const l of at.slice(j + 1)) if (l[0] === run.length + 1) run.push(l); if (run.length >= best.length) best = run; });
    if (best.length < 3) continue;
    const out = new Map(best.map(([num, i], k) => {
      const next = best[k + 1]?.[1] ?? all.length, mine = []; let last = null, size = 0;
      for (const x of all.slice(i, next)) {
        if (size > 900 || last && x.t.str.trim() && (last.y - x.y > 2 * x.h || !best[k + 1] && (x.n !== last.n || x.y - last.y > x.h))) break;  // a gap ends it, and the last one stays in its column
        if (x.t.str.trim()) last = x; mine.push(x.t); size += x.t.str.length;
      }
      const { t, n, y, h } = all[i]; return [num, { n, x: t.transform[4], y: y + h, text: plain(mine) }];
    }));
    if ([...out.values()].filter(r => /\b(1[89]|20)\d\d/.test(r.text)).length * 2 >= out.size) return out;  // not a list of sections
  }
  return new Map();
}

export function citations(doc, pagesEl, { go, pos }) {
  const links = new Map(), texts = new Map(), back = [];
  let list = null, named = null, tip = null, timer = 0, over = null, closed = false;
  const pill = document.createElement('button'); pill.className = 'btn pri backto'; pill.hidden = true; pagesEl.parentElement.append(pill);

  /** Where a link goes: the page, and the point on it. */
  async function where(dest) {
    const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest; if (!Array.isArray(d)) return null;
    const n = (typeof d[0] === 'object' && d[0] ? await doc.getPageIndex(d[0]) : +d[0]) + 1, kind = d[1]?.name;
    const page = await doc.getPage(n), x = kind === 'XYZ' ? d[2] : null, y = kind === 'XYZ' ? d[3] : /^FitB?H$/.test(kind) ? d[2] : kind === 'FitR' ? d[5] : null;
    const vp = page.getViewport({ scale: 1 });
    return { n, page, x, y, top: y == null ? 0 : Math.max(0, Math.min(1, vp.convertToViewportPoint(x || 0, y)[1] / vp.height)) };
  }
  /** The first piece of text at a point: the closest line below it, from its left edge on.
   *  A line that ends right at the point is usually the one before. */
  function first(items, x, y) {
    const mark = LABELS.find(l => items.filter(t => l.test(t.str)).length > 2);  // in a numbered list, a reference starts at its number
    const near = nearest(mark ? items.map(t => mark.test(t.str) ? t : null) : items, x, y); return near < 0 && mark ? nearest(items, x, y) : near;
  }
  function nearest(items, x, y) {
    let best = -1, least = 45;
    items.forEach((t, i) => { if (!t) return; const dx = t.transform[4] - (x || 0), dy = y - t.transform[5]; if (!t.str.trim() || dy < -2 || (x && dx < -14)) return; const far = dy + Math.abs(x ? dx : 0) * .3 + (dy < .4 * Math.abs(t.transform[3]) ? 11 : 0); if (far < least) { least = far; best = i; } });
    return best;
  }
  /** The words of the reference a link points to, or '' when it points to something else. */
  async function reference(dest) {
    if (typeof dest === 'string' && OTHER.test(dest)) return '';
    const w = await where(dest); if (!w || w.y == null) return '';
    const { items } = await w.page.getTextContent(); named ||= doc.getDestinations().catch(() => ({}));
    const ref = (typeof dest === 'string' ? await doc.getDestination(dest) : dest)[0], own = kin(dest), all = Object.entries(typeof dest === 'string' ? await named : {}).filter(([k, d]) => kin(k) === own && d?.[0]?.num === ref?.num && d[1]?.name === 'XYZ').map(([, d]) => d);
    // Some PDFs point a little too high. Two references can't start at the same place, so the points move down until they stop doing so.
    let from = -1, next = [], most = 0;
    for (const down of [0, 3, 6, 9]) { const at = all.map(d => first(items, d[2], d[3] - down)), n = new Set(at.filter(i => i >= 0)).size; if (n > most || !down) { most = n; next = at; from = first(items, w.x, w.y - down); } }
    if (from < 0) return ''; next = next.filter(i => i > from);
    const end = Math.min(items.length, ...next), out = [], mark = LABELS.find(l => l.test(items[from].str)), num = mark && +mark.exec(items[from].str)[1]; let last = null, size = 0;
    for (let i = from; i < end && size < 900; i++) {
      const t = items[i], y = t.transform[5], h = Math.abs(t.transform[3]) || 9;
      if (t.str.trim()) {
        if (last != null && last - y > 1 && last - y > 2 * h) break;  // a gap ends it
        if (i > from && mark && +mark.exec(t.str)?.[1] === num + 1) break;  // and so does the next number
        last = y;
      }
      out.push(t); size += t.str.length;
    }
    const s = plain(out);
    return cited.test(own) || s.length > 30 && /\b(19|20)\d\d/.test(s) ? s : '';
  }
  const textOf = l => { if (l.text) return Promise.resolve(l.text); const k = JSON.stringify(l.dest); if (!texts.has(k)) texts.set(k, reference(l.dest).catch(() => '')); return texts.get(k); };

  const hide = () => { clearTimeout(timer); tip?.remove(); tip = null; };
  async function show(l, box) {
    const s = await textOf(l); if (closed || over !== l || !s) return;
    hide(); tip = document.createElement('div'); tip.className = 'refbox'; tip.id = 'refbox'; tip.setAttribute('role', 'tooltip'); tip.innerHTML = esc(short(s, 600)); document.body.append(tip);
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, box.left)) + 'px'; tip.style.top = (box.bottom + 6 + tip.offsetHeight < innerHeight ? box.bottom + 6 : box.top - tip.offsetHeight - 6) + 'px';
  }
  const label = () => { const b = back[back.length - 1]; pill.hidden = !b; if (b) pill.textContent = `Back to page ${b.page}`; };
  async function follow(l) {
    hide(); over = null; const from = { ...pos(), top: pagesEl.scrollTop, high: pagesEl.scrollHeight }, w = await where(l.dest).catch(() => null); if (!w || closed) return;
    const words = await textOf(l).catch(() => ''); if (closed) return;
    go(w.n, w.top, { words, x: w.x == null ? undefined : w.page.getViewport({ scale: 1 }).convertToViewportPoint(w.x, w.y || 0)[0] / w.page.getViewport({ scale: 1 }).width }); back.push(from); label(); pagesEl.focus({ preventScroll: true });
  }
  pill.addEventListener('click', () => { const b = back.pop(); label(); if (!b) return; if (b.high === pagesEl.scrollHeight) pagesEl.scrollTop = b.top; else go(b.page, b.y, false); pagesEl.focus({ preventScroll: true }); });

  // The words under a link can still be selected, so links are found by where the pointer is.
  const under = e => {
    const pg = e.target.closest?.('.pg'), ls = pg && links.get(+pg.dataset.n); if (!ls || e.target.closest('a:not(.lk),button')) return null;
    const b = pg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    return ls.find(l => x >= l.r[0] && x <= l.r[0] + l.r[2] && y >= l.r[1] && y <= l.r[1] + l.r[3]) || null;
  };
  const point = l => { if (l === over) return; over?.a.classList.remove('on'); over = l; hide(); pagesEl.classList.toggle('onlink', !!l); if (l) { l.a.classList.add('on'); timer = setTimeout(() => show(l, l.a.getBoundingClientRect()), 180); } };
  pagesEl.addEventListener('mousemove', e => point(e.buttons ? null : under(e)));
  pagesEl.addEventListener('mouseleave', () => point(null)); pagesEl.addEventListener('scroll', () => point(null), { passive: true });

  function add(div, dest, r, text) {
    const a = document.createElement('a'), l = { dest, r, a, text }; a.className = 'lk'; a.href = 'javascript:void 0'; a.setAttribute('aria-label', 'Go to what this points to');
    Object.assign(a.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' });
    a.addEventListener('focus', () => { if (!a.matches(':focus-visible')) return; over = l; textOf(l).then(s => s && a.setAttribute('aria-label', 'Go to reference: ' + short(s, 200))); show(l, a.getBoundingClientRect()); });
    a.addEventListener('blur', () => { if (over === l) { over = null; hide(); } });
    a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); follow(l); });
    div.append(a); return l;
  }
  /** Citations like [3] or [1, 2] on a page whose PDF doesn't link them. */
  async function unlinked(n, div, own) {
    const walk = document.createTreeWalker($('.textLayer', div), NodeFilter.SHOW_TEXT), nodes = []; let s = '';
    while (walk.nextNode()) { nodes.push([s.length, walk.currentNode]); s += walk.currentNode.data; }
    const hits = [...s.matchAll(CITE)]; if (!hits.length) return [];
    const spot = i => { const [from, node] = nodes.findLast(x => x[0] <= i); return [node, i - from]; };
    const box = (a, z) => { const g = document.createRange(), b = div.getBoundingClientRect(); g.setStart(...spot(a)); const [node, at] = spot(z - 1); g.setEnd(node, at + 1); const q = g.getBoundingClientRect(); return [(q.left - b.left) / b.width, (q.top - b.top) / b.height, q.width / b.width, q.height / b.height]; };
    const meet = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    if (hits.some(m => { const r = box(m.index, m.index + m[0].length); return own.some(l => meet(r, l.r)); })) return [];
    const refs = await (list ||= listed(doc)); if (!div.isConnected || closed || !refs.size) return [];
    const vp = (await doc.getPage(n)).getViewport({ scale: 1 }), out = []; if (!div.isConnected || closed) return [];
    for (const m of hits) {
      const nums = [...m[1].matchAll(/\d+/g)]; if (!nums.every(x => refs.has(+x[0]))) continue;
      nums.forEach((x, k) => {
        const from = m.index + 1 + x.index, r = box(k ? from : m.index, from + x[0].length + 1), ref = refs.get(+x[0]);
        const [X, Y] = vp.convertToViewportPoint(ref.x, ref.y); if (ref.n === n && Math.abs(X / vp.width - r[0]) < .02 && Math.abs(Y / vp.height - r[1]) < .012) return;  // its own number in the list
        out.push([[ref.n - 1, { name: 'XYZ' }, ref.x, ref.y, null], r, ref.text]);
      });
    }
    return out.map(x => add(div, ...x));
  }

  return {
    reference,
    /** Find the links on a page that has just been drawn. */
    async draw(page, n, div) {
      const vp = page.getViewport({ scale: 1 }), found = (await page.getAnnotations()).filter(a => a.subtype === 'Link' && a.dest && a.rect);
      if (!div.isConnected || closed) return;
      links.set(n, found.map(({ dest, rect }) => {
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle(rect), r = [Math.min(x1, x2) / vp.width, Math.min(y1, y2) / vp.height, Math.abs(x2 - x1) / vp.width, Math.abs(y2 - y1) / vp.height];
        return add(div, dest, r);
      }));
      const more = await unlinked(n, div, links.get(n)); if (more.length) links.get(n).push(...more);
    },
    /** A click on a link goes there. Says whether it did. */
    click(e) { const l = under(e); if (l) follow(l); return !!l; },
    close() { closed = true; hide(); },
  };
}
