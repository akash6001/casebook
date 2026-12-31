// Papers often have two columns. This finds the gap between them, so that jumps and lists follow a page the way it is read.
const KEY = 'casebook.columns';
let known;  // paper -> { page: where the gap is, from 0 to 1, or 0 for one column }. It fills in as papers are opened
const all = () => { if (!known) try { known = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { known = {}; } return known; };
const gapOf = (paper, page) => all()[paper]?.[page] || 0;
/** Remember it. True if that changes anything. */
export function setGap(paper, page, gap) {
  if (gapOf(paper, page) === gap) return false;
  (all()[paper] ||= {})[page] = gap; localStorage.setItem(KEY, JSON.stringify(known)); return true;
}
/** Where the gap is on a page with these pieces of text, each [x, y, width, height] as parts of the page. Most lines must have words on both sides of it. */
export function findGap(boxes) {
  const lines = [...new Map(boxes.map(b => [Math.round((b[1] + b[3] / 2) * 200), b[1] + b[3] / 2])).values()].map(y => boxes.filter(b => b[1] <= y && b[1] + b[3] >= y)), good = [];
  for (let x = .4; x <= .6; x += .005) {
    let both = 0, over = 0;
    for (const l of lines) if (l.some(b => b[0] < x - .003 && b[0] + b[2] > x + .003)) over++; else if (l.some(b => b[0] + b[2] <= x + .003) && l.some(b => b[0] >= x - .003)) both++;
    if (both >= 8 && both > 1.5 * over) good.push(x);
  }
  return good.length ? +good[good.length >> 1].toFixed(3) : 0;
}
const right = (r, gap) => gap && r[0] > gap - .03 ? 1 : 0;
/** A passage's boxes in reading order: the left column first. */
export const inColumns = (paper, page, rects) => { const g = gapOf(paper, page); return [...rects].sort((a, b) => right(a, g) - right(b, g) || a[1] - b[1] || a[0] - b[0]); };
/** Compares two things on a page by where they start: { paper, page, rects }, or y without rects. */
export function byPlace(a, b) {
  const at = q => { const r = q.rects?.length && inColumns(q.paper, q.page, q.rects)[0]; return r ? [right(r, gapOf(q.paper, q.page)), r[1]] : [0, q.y || 0]; }, [c, y] = at(a), [d, z] = at(b);
  return a.page - b.page || c - d || y - z;
}
