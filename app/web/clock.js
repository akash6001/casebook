// The reading clock.  It runs only while this tab is showing AND you did
// something (moved, scrolled, typed, touched) within the idle limit.
// Running totals go to the server every 20 seconds and when you leave the page.
import { today } from './ui.js';
const IDLE = 'pd.idle';
export const idleLimit = () => Math.max(2, +localStorage.getItem(IDLE) || 120);
export const setIdle = s => localStorage.setItem(IDLE, s);

let cur = null, lastInput = 0, lastTick = 0, listeners = new Set();
const now = () => performance.now();
const active = () => !!cur && !document.hidden && now() - lastInput < idleLimit() * 1000;

function fresh(what) { return { what, sid: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), day: today(), t0: Date.now(), secs: 0, pages: {}, page: 0, y: 0, of: 0, sent: '' }; }

/** Start counting for a page of the app, e.g. {paper, question}. null stops. */
export function watch(what) {
  if (cur && what && JSON.stringify(cur.what) === JSON.stringify(what)) return;
  send(true);
  cur = what ? fresh(what) : null;
  lastInput = lastTick = now();
  tell();
}
export function at(page, y, of) { if (cur) Object.assign(cur, { page, y, of }); }
export function onTick(f) { listeners.add(f); return () => listeners.delete(f); }
const tell = () => listeners.forEach(f => f(active(), cur ? cur.secs : 0));

function tick() {
  const t = now(), dt = (t - lastTick) / 1000; lastTick = t;
  if (active()) {
    if (cur.day !== today()) { const { what, page, y, of } = cur; send(true); cur = Object.assign(fresh(what), { page, y, of }); }
    const d = Math.min(dt, 2);  // a sleeping laptop leaves one long gap: don't count it
    cur.secs += d; if (cur.page) cur.pages[cur.page] = (cur.pages[cur.page] || 0) + d;
  }
  tell();
}
function send(leaving) {
  if (!cur || (cur.secs < 1 && !cur.page)) return;
  const b = JSON.stringify({ sid: cur.sid, day: cur.day, t0: cur.t0, secs: Math.round(cur.secs), pages: Object.fromEntries(Object.entries(cur.pages).map(([k, v]) => [k, Math.round(v)])), page: cur.page, y: cur.y, of: cur.of, ...cur.what });
  if (b === cur.sent) return; cur.sent = b;
  if (leaving && navigator.sendBeacon) navigator.sendBeacon('/api/beat', b);
  else fetch('/api/beat', { method: 'POST', body: b, keepalive: true }).catch(() => { if (cur) cur.sent = ''; });
}
export function startClock() {
  const poke = () => { lastInput = now(); };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, poke, { passive: true, capture: true });
  setInterval(tick, 1000); setInterval(() => send(false), 20000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) send(true); else poke(); });
  addEventListener('pagehide', () => send(true));
}
