// The detective on the homepage: a plain icon of a hat, two eyes and a collar, sitting on the first card. The eyes follow the pointer, and it says something when clicked.
import { $, S, plural } from './ui.js';

const ART = `<svg viewBox="5 9 54 49" width="76" height="69" aria-hidden="true" fill="currentColor">
  <g class="hat"><path d="M19 25c.5-7 2.500-13.500 6-14.500 2.500-.7 4.500 1.500 7 1.500s4.500-2.200 7-1.500c3.500 1 5.500 7.500 6 14.500z"/><path d="M6 29.500c7-3 16-4.500 26-4.500s19 1.500 26 4.500c-6 2.800-15 4-26 4S12 32.300 6 29.500z"/><path class="seam" d="M19.500 23.500c8-1.700 17-1.700 25 0"/></g>
  <g class="pupil"><circle class="eye" cx="25.500" cy="40" r="2.700"/><circle class="eye" cx="38.500" cy="40" r="2.700"/></g>
  <path d="M13 58l2.500-15L32 58zM51 58l-2.500-15L32 58z"/></svg>`;

/** What it says, one line per click: what is open here first, then small talk. */
function lines() {
  const open = S.questions.filter(q => q.status === 'open').length, left = S.papers.filter(p => !p.book && p.meta.status === 'to-read').length, done = S.questions.filter(q => q.status === 'answered').length;
  return [open && `${plural(open, 'open case')}. Shall we?`, done && `${plural(done, 'case')} closed.`, left && `${plural(left, 'paper')} we haven't questioned yet.`,
    'The clue is usually in the appendix.', 'I suspect Figure 2.', 'Someone left the limitations out. Interesting.'].filter(Boolean);
}
let turn = 0;
/** Put it in el. It stops listening by itself once the page is gone. */
export function robot(el) {
  el.innerHTML = `<span class="says" role="status" hidden></span><button class="robot" aria-label="Say hello to the detective">${ART}</button>`;
  const b = $('.robot', el), says = $('.says', el), eyes = $('.pupil', b); let next = 0, quiet, nap;
  const wake = () => { b.classList.remove('nap'); clearTimeout(nap); nap = setTimeout(() => b.classList.add('nap'), 45000); };
  const look = e => {
    if (!b.isConnected) { document.removeEventListener('pointermove', look); document.removeEventListener('pointerdown', look); clearTimeout(nap); return; }
    wake(); cancelAnimationFrame(next); next = requestAnimationFrame(() => {
      const r = b.getBoundingClientRect(), x = e.clientX - (r.left + r.width * .5), y = e.clientY - (r.top + r.height * .63), d = Math.hypot(x, y) || 1, far = Math.min(1, d / 70);
      eyes.style.transform = `translate(${(x / d * far * 3).toFixed(2)}px,${(y / d * far * 2.4).toFixed(2)}px)`;
    });
  };
  document.addEventListener('pointermove', look, { passive: true }); document.addEventListener('pointerdown', look, { passive: true }); wake();
  b.addEventListener('click', () => {
    const l = lines(); says.textContent = l[turn++ % l.length]; says.hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { says.hidden = true; }, 5000); wake();
    b.classList.remove('tip'); void b.offsetWidth; b.classList.add('tip');  // again from the start
  });
}
