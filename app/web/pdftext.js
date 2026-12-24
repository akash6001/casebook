// Words out of a PDF. A PDF may split one word into several pieces, and says
// itself where the spaces are, so pieces are joined as they come.
export const joined = items => items.map(x => x.str + (x.hasEOL ? '\n' : '')).join('');
const tidy = s => s.replace(/\s+/g, ' ').trim(), size = x => Math.hypot(x.transform[2], x.transform[3]);
const fits = s => s.length > 12 && s.length < 260;
/** The biggest text on page one is nearly always the title. Skips arXiv's sideways stamp and mastheads. */
export function guessTitle(items) {
  const flat = items.filter(x => Math.abs(x.transform[1]) < .01);
  const sizes = [...new Set(flat.filter(x => x.str.trim().length > 3).map(x => Math.round(size(x) * 2) / 2))].sort((a, b) => b - a);
  for (const h of sizes.slice(0, 4)) {
    const s = tidy(joined(flat.filter(x => Math.abs(size(x) - h) < .6)));
    if (fits(s) && !/^arxiv:/i.test(s)) return s;
  }
  return '';
}
/** What earlier versions guessed, spaces inside words included, so that such a title can be put right. */
export function oldGuess(items) {
  const big = Math.max(...items.filter(x => x.str.trim().length > 3).map(size));
  const s = tidy(items.filter(x => Math.abs(size(x) - big) < .6).map(x => x.str).join(' '));
  return fits(s) ? s : '';
}
