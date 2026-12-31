// The detective on the homepage: a plain icon of a hat, two eyes and a cigar. The eyes follow the pointer, and it says something when clicked.
import { $, S, plural } from './ui.js';

const ART = `<svg viewBox="4 5 56 52" width="70" height="65" aria-hidden="true" fill="currentColor">
  <g class="hat"><path d="M17 28C17 17 23 10.500 32 10.500S47 17 47 28c4.800.800 9 3.500 11.500 7.800C50 36 45 32.500 32 32.500S14 36 5.500 35.800C8 31.500 12.200 28.800 17 28z"/><circle cx="32" cy="9" r="2"/>
    <path class="seam" d="M17 28c4.500-1.300 9.500-2 15-2s10.500.700 15 2M22.500 26.800C23 19.500 26.500 14 32 10.500c5.500 3.500 9 9 9.500 16.300"/></g>
  <g class="pupil"><circle class="eye" cx="25.500" cy="42" r="2.700"/><circle class="eye" cx="38.500" cy="42" r="2.700"/></g>
  <path class="cigar" d="M31 52h12"/><circle class="ember" cx="46" cy="52" r="1.300"/><path class="smoke" d="M50.500 48c3-2-1.500-4.300 1.200-7.600"/></svg>`;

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
      const r = b.getBoundingClientRect(), x = e.clientX - (r.left + r.width * .5), y = e.clientY - (r.top + r.height * .71), d = Math.hypot(x, y) || 1, far = Math.min(1, d / 70);
      eyes.style.transform = `translate(${(x / d * far * 3).toFixed(2)}px,${(y / d * far * 2.4).toFixed(2)}px)`;
    });
  };
  document.addEventListener('pointermove', look, { passive: true }); document.addEventListener('pointerdown', look, { passive: true }); wake();
  b.addEventListener('click', () => {
    const l = lines(); says.textContent = l[turn++ % l.length]; says.hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { says.hidden = true; }, 5000); wake();
    b.classList.remove('tip'); void b.offsetWidth; b.classList.add('tip');  // again from the start
  });
}
