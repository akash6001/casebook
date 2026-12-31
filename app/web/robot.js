// The detective on the homepage: a small robot whose eyes follow the pointer, and who says something when clicked.
import { $, S, plural } from './ui.js';

const ART = `<svg viewBox="0 0 132 128" width="112" height="109" aria-hidden="true">
  <ellipse cx="62" cy="124" rx="34" ry="3" fill="#000" opacity=".22"/>
  <g class="all">
    <rect x="44" y="112" width="14" height="11" rx="4" fill="#3d3a33"/><rect x="66" y="112" width="14" height="11" rx="4" fill="#3d3a33"/>
    <path d="M40 88h44l7 24a4 4 0 0 1-4 5H37a4 4 0 0 1-4-5z" fill="#a8834f"/><path d="M62 90v27M50 88l12 12 12-12" fill="none" stroke="#7a5c33" stroke-width="2.4" stroke-linejoin="round"/><circle cx="68" cy="106" r="1.900" fill="#5b431f"/>
    <path d="M36 95q-10 5-9 13" fill="none" stroke="#a8834f" stroke-width="8" stroke-linecap="round"/><circle cx="27" cy="109" r="4.600" fill="#4d9375"/>
    <g class="lens"><path d="M88 95q9 1 12 6" fill="none" stroke="#a8834f" stroke-width="8" stroke-linecap="round"/><path d="M101 101l6-8" stroke="#5b431f" stroke-width="4.500" stroke-linecap="round"/><circle cx="113" cy="85" r="10" fill="#bfe3f2" fill-opacity=".35" stroke="#d2a653" stroke-width="3.400"/><path d="M107 83a7 7 0 0 1 5-4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/><circle cx="101" cy="102" r="4.600" fill="#4d9375"/></g>
    <g class="head">
      <rect x="27" y="40" width="70" height="48" rx="17" fill="#4d9375"/><rect x="34" y="49" width="56" height="32" rx="12" fill="#14211b"/>
      <g class="eyes"><g class="eye"><circle cx="50" cy="62" r="8" fill="#f1f7f3"/><circle class="pupil" cx="50" cy="62" r="3.900" fill="#14211b"/></g><g class="eye"><circle cx="74" cy="62" r="8" fill="#f1f7f3"/><circle class="pupil" cx="74" cy="62" r="3.900" fill="#14211b"/></g></g>
      <path class="smile" d="M55 74.500q6 4 12 0" fill="none" stroke="#f1f7f3" stroke-width="2.200" stroke-linecap="round"/>
      <g class="cigar"><path d="M67 75l17 5" stroke="#8a5a33" stroke-width="5.400" stroke-linecap="round"/><path d="M71.500 76.300l2 .6" stroke="#d2a653" stroke-width="5.400"/><circle cx="85.500" cy="80.400" r="2.900" fill="#ff8a3d"/></g>
      <path d="M26 45C27 20 44 12 62 12s35 8 36 33z" fill="#b08d57"/><path d="M38 21l-7 24M50 14l-5 31M62 12v33M74 14l5 31M86 21l7 24M31 31q31-9 62 0" fill="none" stroke="#7a5c33" stroke-width="1.600" opacity=".75"/>
      <path d="M33 26q-14 4-16 18 9 5 17-1zM91 26q14 4 16 18-9 5-17-1z" fill="#96743f"/><path d="M55 12q7-9 14 0l-7 3z" fill="#7a5c33"/><circle cx="62" cy="11.500" r="3" fill="#5b431f"/>
      <path d="M22 44q40-14 80 0-7 10-20 6-20-6-40 0-13 4-20-6z" fill="#96743f" stroke="#7a5c33" stroke-width="1.400"/>
    </g>
    <g class="smoke" fill="var(--mut)"><circle cx="91" cy="74" r="3"/><circle cx="96" cy="66" r="4.200"/><circle cx="93" cy="55" r="5.400"/></g>
  </g></svg>`;

/** What it says, one line per click: what is open here first, then small talk. */
function lines() {
  const open = S.questions.filter(q => q.status === 'open').length, left = S.papers.filter(p => !p.book && p.meta.status === 'to-read').length, done = S.questions.filter(q => q.status === 'answered').length;
  return [open && `${plural(open, 'open case')}. Pick one and I'll hold the lens.`, done && `${plural(done, 'case')} closed. Nicely done.`, left && `${plural(left, 'paper')} we haven't questioned yet.`,
    'The clue is usually in the appendix.', 'I suspect Figure 2.', 'Don\'t worry, it isn\'t lit. Robots can\'t inhale.', 'Someone left the limitations out. Interesting.'].filter(Boolean);
}
let turn = 0;
/** Put it in el. It stops listening by itself once the page is gone. */
export function robot(el) {
  el.innerHTML = `<span class="says" role="status" hidden></span><button class="robot" aria-label="Say hello to the detective">${ART}</button>`;
  const b = $('.robot', el), says = $('.says', el), pupils = [...b.querySelectorAll('.pupil')], head = $('.head', b); let next = 0, quiet, nap;
  const wake = () => { b.classList.remove('nap'); clearTimeout(nap); nap = setTimeout(() => b.classList.add('nap'), 45000); };
  const look = e => {
    if (!b.isConnected) { document.removeEventListener('pointermove', look); document.removeEventListener('pointerdown', look); clearTimeout(nap); return; }
    wake(); cancelAnimationFrame(next); next = requestAnimationFrame(() => {
      const r = b.getBoundingClientRect(), x = e.clientX - (r.left + r.width * .47), y = e.clientY - (r.top + r.height * .48), d = Math.hypot(x, y) || 1, far = Math.min(1, d / 70);
      for (const p of pupils) p.style.transform = `translate(${(x / d * far * 4).toFixed(2)}px,${(y / d * far * 4).toFixed(2)}px)`;
      head.style.setProperty('--tilt', (Math.max(-1, Math.min(1, x / 500)) * 6).toFixed(2) + 'deg');
    });
  };
  document.addEventListener('pointermove', look, { passive: true }); document.addEventListener('pointerdown', look, { passive: true }); wake();
  b.addEventListener('click', () => {
    const l = lines(); says.textContent = l[turn++ % l.length]; says.hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { says.hidden = true; }, 5000); wake();
    b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop');  // again from the start
  });
}
