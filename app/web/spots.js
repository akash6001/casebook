// Shows where a jump landed: lights up the exact words, and nothing in the other column.
import { $, $$ } from './ui.js';

const skip = /[\s\u00ad\-‐]/, letter = /[\p{L}\p{N}]/u, flat = s => [...String(s).toLowerCase()].filter(c => !skip.test(c)).join('');
/** Every place on a page where these words are, each as boxes [x, y, width, height]. Spaces and hyphens don't matter, since lines break anywhere. */
export function wordsOn(div, words) {
  const tl = $('.textLayer', div), want = flat(words); if (!tl || !want) return [];
  const at = []; let text = ''; const w = document.createTreeWalker(tl, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const d = w.currentNode.data; for (let i = 0; i < d.length; i++) if (!skip.test(d[i])) { text += d[i].toLowerCase()[0]; at.push([w.currentNode, i]); } }
  const out = [], b = div.getBoundingClientRect(), whole = (a, z) => { const [n, i] = at[a], [m, j] = at[z]; return !(i && letter.test(n.data[i - 1]) && letter.test(n.data[i])) && !(letter.test(m.data[j]) && letter.test((m.data[j + 1] || '').replace(/s/i, ''))); };
  for (let i = text.indexOf(want); i >= 0 && out.length < 60; i = text.indexOf(want, i + 1)) {
    const z = i + want.length - 1; if (!whole(i, z)) continue;
    const g = document.createRange(); g.setStart(...at[i]); g.setEnd(at[z][0], at[z][1] + 1);
    const l = merge([...g.getClientRects()].filter(r => r.width > 1 && r.height > 1).map(r => [(r.left - b.left) / b.width, (r.top - b.top) / b.height, r.width / b.width, r.height / b.height])); if (l.length) out.push(l);
  }
  return out;
}
/** The line of text at a point. Without x, that line in every column. */
export function lineAt(div, y, x) {
  const b = div.getBoundingClientRect(), l = merge($$('.textLayer span', div).filter(s => s.textContent.trim()).map(s => s.getBoundingClientRect()).filter(r => r.width > 1).map(r => [(r.left - b.left) / b.width, (r.top - b.top) / b.height, r.width / b.width, r.height / b.height]))
    .filter(r => r[1] + r[3] * .6 > y && (x == null || (r[0] < x + .06 && r[0] + r[2] > x)));
  const top = l[0]?.[1]; return l.filter(r => r[1] < top + r[3] * .5 && r[1] < y + .06);
}
/** Light these boxes up for a moment. */
export function light(div, boxes) {
  $$('.spot', div).forEach(s => s.remove()); if (!boxes.length) return;
  const s = document.createElement('div'); s.className = 'spot';
  for (const r of boxes) { const i = document.createElement('i'); Object.assign(i.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' }); s.append(i); }
  div.append(s); setTimeout(() => s.remove(), 7000);
}
export function merge(rs) {  // the browser gives one box per piece of text: join them into one box per line and column
  const out = [];
  for (const r of rs.map(r => [...r]).sort((a, b) => a[0] - b[0])) {
    const l = out.find(l => Math.min(l[1] + l[3], r[1] + r[3]) - Math.max(l[1], r[1]) > .6 * Math.min(l[3], r[3]) && r[0] <= l[0] + l[2] + .01);
    if (!l) { out.push(r); continue; }
    const y = Math.min(l[1], r[1]), h = Math.max(l[1] + l[3], r[1] + r[3]) - y; l[2] = Math.max(l[0] + l[2], r[0] + r[2]) - l[0]; l[1] = y; l[3] = h;
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(r => r.map(v => +v.toFixed(5)));
}
