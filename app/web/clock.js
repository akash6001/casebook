// The reading clock.  Opening something isn't reading it: a visit starts as
// "looking", which is never saved.  It turns into reading once you've stayed on
// one page for the settle time, or select text, write or ask; that page's time
// is then counted from its beginning.  Flicking through pages turns it back.
// Once reading, it runs only while this tab is showing AND you did something
// (moved, scrolled, typed, touched) within the idle limit.
// Running totals go to the server every 20 seconds and when you leave the page.
import { today } from './ui.js';
const IDLE = 'casebook.idle';
export const idleLimit = () => Math.max(2, +localStorage.getItem(IDLE) || 120);
export const setIdle = s => localStorage.setItem(IDLE, s);
const SETTLE = 'casebook.settle';
export const settleTime = () => Math.max(1, +localStorage.getItem(SETTLE) || 30);
export const setSettle = s => localStorage.setItem(SETTLE, s);

let cur = null, lastInput = 0, lastTick = 0, beside = false, listeners = new Set();
const now = () => performance.now();
const active = () => !!cur && !cur.held && !document.hidden && now() - lastInput < idleLimit() * 1000;

function fresh(what) { return { what, sid: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), day: today(), t0: Date.now(), secs: 0, pages: {}, page: 0, y: 0, of: 0, sent: '', reading: false, held: false, look: {}, turns: [] }; }

/** Start counting for a page of the app, e.g. {paper, question}. null stops. */
export function watch(what) {
  if (cur && what && JSON.stringify(cur.what) === JSON.stringify(what)) return;
  send(true);
  cur = what ? fresh(what) : null;
  lastInput = lastTick = now(); beside = false;
  tell();
}
/** Count from zero again, without saving what was counted: for after a reset. */
export function restart() { if (cur) cur = Object.assign(fresh(cur.what), { page: cur.page, y: cur.y, of: cur.of }); tell(); }
export function at(page, y, of) {
  if (!cur) return;
  if (page !== cur.page && cur.reading) {  // five different pages in 20 seconds is flicking through
    const t = now(); cur.turns = [...cur.turns.filter(x => t - x[0] < 20000), [t, page]];
    if (new Set(cur.turns.map(x => x[1])).size >= 5) Object.assign(cur, { reading: false, look: {}, turns: [] });
  }
  Object.assign(cur, { page, y, of });
}
/** The person selected, wrote or asked something here, so this is reading. */
export function engaged() {
  if (!cur || cur.reading || cur.held) return;
  // pages they only passed on the way don't count
  const keep = Object.entries(cur.look).filter(([k, v]) => +k === cur.page || v >= settleTime() / 3);
  for (const [k, v] of keep) { cur.secs += v; if (+k) cur.pages[k] = (cur.pages[k] || 0) + v; }
  Object.assign(cur, { reading: true, look: {}, turns: [] }); tell();
}
/** A click on the clock: start now, pause until the next click, or go on. */
export function toggleClock() { if (!cur) return; if (cur.held) cur.held = false; else if (cur.reading) cur.held = true; if (!cur.reading) engaged(); tell(); }
/** What time is being counted for right now, or null while just looking. */
export const counting = () => cur?.reading && active() ? cur.what : null;
export function onTick(f) { listeners.add(f); return () => listeners.delete(f); }
const tell = () => listeners.forEach(f => f(!cur?.reading && !cur?.held ? 'looking' : active() ? 'on' : 'paused', cur ? cur.secs : 0, !!cur?.held));

function tick() {
  const t = now(), dt = (t - lastTick) / 1000; lastTick = t;
  if (active()) {
    if (cur.day !== today()) { const { what, page, y, of, reading, look } = cur; send(true); cur = Object.assign(fresh(what), { page, y, of, reading, look }); }
    const d = Math.min(dt, 2);  // a sleeping laptop leaves one long gap: don't count it
    if (cur.reading) { cur.secs += d; if (cur.page) cur.pages[cur.page] = (cur.pages[cur.page] || 0) + d; }
    else if (!beside) { cur.look[cur.page] = (cur.look[cur.page] || 0) + d; if (cur.look[cur.page] >= settleTime()) engaged(); }
  }
  tell();
}
/** Save the reading time now, and wait until it is saved. */
export const flush = () => send(false);
function send(leaving) {
  if (!cur || cur.secs < 1) return;
  const b = JSON.stringify({ sid: cur.sid, day: cur.day, t0: cur.t0, secs: Math.round(cur.secs), pages: Object.fromEntries(Object.entries(cur.pages).map(([k, v]) => [k, Math.round(v)])), page: cur.page, y: cur.y, of: cur.of, ...cur.what });
  if (b === cur.sent) return; cur.sent = b;
  if (leaving && navigator.sendBeacon) navigator.sendBeacon('/api/beat', b);
  else return fetch('/api/beat', { method: 'POST', body: b, keepalive: true }).catch(() => { if (cur) cur.sent = ''; });
}
export function startClock() {
  const poke = e => {
    lastInput = now(); const el = e?.target?.closest && e.target; if (!el) return;
    beside = !!document.getElementById('pages') && !el.closest('#pages');  // busy with the menu, tags or details, not the paper
    if (e.type === 'keydown' && el.matches('main textarea, .notebox textarea')) engaged();
  };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, poke, { passive: true, capture: true });
  setInterval(tick, 1000); setInterval(() => send(false), 20000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) send(true); else poke(); });
  addEventListener('pagehide', () => send(true));
}
