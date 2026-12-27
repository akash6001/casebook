// Reads the words of every PDF once, quietly and one at a time, so search covers a PDF from the day it is added.
// It only takes the words out: it doesn't open the paper, start the clock or mark anything as read.
import { api } from './ui.js';
import { joined } from './pdftext.js';
import { pdfjs } from './reader.js';

const TRY = 'casebook.words', given = new Set();  // given up on until the page is loaded again
let busy = false, more = false, timer = 0, left = 0;
/** How many PDFs are still to be read. */
export const unread = () => left;

/** Look for PDFs that haven't been read, in a moment. Called when the app opens and whenever something changes. */
export function readWords() { clearTimeout(timer); timer = setTimeout(go, 1200); }
async function go() {
  if (busy) { more = true; return; } busy = true;
  try { navigator.locks ? await navigator.locks.request('casebook-words', { ifAvailable: true }, lock => lock ? all() : setTimeout(readWords, 20000)) : await all(); }  // one tab does it
  catch (e) { console.warn('PDFs not read', e); }
  busy = false; if (more) { more = false; readWords(); }
}
async function all() {
  for (;;) {
    const l = (await api('unread')).filter(x => !given.has(x.key + x.pdf)); left = l.length; if (!left) return;
    const x = l.find(x => location.hash.startsWith(`#/paper/${x.key}?`) || location.hash === `#/paper/${x.key}`) || l[0];  // the open paper first
    await one(x);
  }
}
async function one({ key, pdf }) {
  // A PDF that takes the whole tab down is tried twice, not on every start. Closing the tab doesn't count.
  const id = key + pdf, was = JSON.parse(localStorage.getItem(TRY) || '{}'), n = was.id === id ? was.n : 0, note = n => localStorage.setItem(TRY, JSON.stringify({ id, n })), leave = () => note(n);
  if (n >= 2) { await api('text', { key, pdf, text: '' }); localStorage.removeItem(TRY); return; }
  note(n + 1); addEventListener('pagehide', leave);
  let task = null;
  try {
    task = (await pdfjs()).getDocument({ url: '/pdf/' + encodeURIComponent(key), cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/', disableAutoFetch: true, disableStream: true });
    const doc = await task.promise, text = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i).catch(() => null);
      text.push(page ? joined((await page.getTextContent().catch(() => ({ items: [] }))).items) : ''); page?.cleanup(); await rest();
    }
    await api('text', { key, pdf, text: text.join('\f') });
  } catch (e) {
    if (e.name === 'PasswordException' || e.name === 'InvalidPDFException') await api('text', { key, pdf, text: '' });  // locked or damaged: a new PDF is read again
    else { given.add(id); console.warn('PDF not read', key, e); if (e.stopped) throw e; }
  } finally { removeEventListener('pagehide', leave); localStorage.removeItem(TRY); task?.destroy().catch(() => {}); }
}
/** Let the page go first. A hidden page has nothing to wait for. */
const rest = () => document.hidden ? null : new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 15));
