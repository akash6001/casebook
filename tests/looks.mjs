// Opens every page of a filled copy in both themes: contrast, overflow, keyboard, leftover settings.
//   BASE=http://127.0.0.1:8771 CHROME=… PW=… PAPER=<a paper key> node tests/looks.mjs
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PW || 'playwright-core');
const BASE = process.env.BASE, K = process.env.PAPER, SHOTS = process.env.SHOTS || '/tmp/looks'; mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'], headless: true }); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const audit = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const bgOf = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255, 255]; };
  const out = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const e = w.currentNode.parentElement; if (!w.currentNode.textContent.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.pg,.toast,script,style,.katex-mathml')) continue; const a = lum(rgb(getComputedStyle(e).color)), z = lum(bgOf(e)), r = (Math.max(a, z) + .05) / (Math.min(a, z) + .05); if (r < 4.5) out.add(`${r.toFixed(2)} ${e.tagName}.${e.className} “${w.currentNode.textContent.trim().slice(0, 30)}”`); }
  const wide = [...document.querySelectorAll('main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.pages,.md pre,.crop,.katex,.tabs'); }).slice(0, 3).map(e => e.tagName + '.' + e.className);
  const nameless = [...document.querySelectorAll('button,a[href],input:not([type=file]),select,textarea,summary')].filter(e => e.checkVisibility() && !e.closest('.pg') && !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length || e.title)).map(e => e.outerHTML.slice(0, 80));
  return { low: [...out], wide, nameless, scroll: document.documentElement.scrollWidth > innerWidth + 1 };
};
const st = await (await fetch(BASE + '/api/state')).json(), q = st.questions.find(q => q.parent) || st.questions[0], c = st.tags.find(t => t.notes.length) || st.tags[0];
for (const [title, aka, text] of [['RSSI', 'Received signal strength indicator', 'How strong a radio signal is when it arrives.'], ['Odometry', '', '']]) await fetch(BASE + '/api/term', { method: 'POST', body: JSON.stringify({ title, aka, text, paper: K, page: 2 }) });
for (const [n, title, category, text] of [['a', 'PID control in ten minutes', 'Control theory', 'The part on tuning the gains.'], ['b', 'State space, step by step', 'Control theory', ''], ['c', 'Kalman filter explained', 'Estimation', ''], ['d', 'Building a nano drone', '', '']]) await fetch(BASE + '/api/video', { method: 'POST', body: JSON.stringify({ link: 'https://youtu.be/' + n.repeat(11) + (n === 'a' ? '?t=95' : ''), title, category, text, channel: 'Example channel' }) });
for (const [link, title, category, text] of [['https://github.com/robot-lab/swarm-sim', 'robot-lab/swarm-sim', 'Simulators', 'Runs without a GPU.'], ['https://github.com/robot-lab/planner', 'robot-lab/planner', '', '']]) await fetch(BASE + '/api/code', { method: 'POST', body: JSON.stringify({ link, title, category, text }) });
await fetch(BASE + '/api/shelf', { method: 'PUT', body: JSON.stringify({ keys: st.papers.filter(x => x.id !== K).slice(0, 3).map(x => x.id), shelf: 'book', folder: 'Control theory' }) });
for (const [i, status] of ['reading', 'read'].entries()) await fetch(BASE + '/api/paper', { method: 'PUT', body: JSON.stringify({ key: st.papers.filter(x => x.id !== K).at(-1 - i).id, meta: { status } }) });
const pages = { books: '#/books', people: '#/people', folder: '#/books?folder=Control%20theory', videos: '#/videos', glossary: '#/glossary', settings: '#/settings', home: '#/home', papers: '#/papers', reading: `#/paper/${K}?page=2`, papertags: `#/paper/${K}?tab=tags`, ai: `#/paper/${K}?tab=ai`, related: `#/paper/${K}?tab=related`, asked: `#/paper/${K}?tab=questions`, questions: '#/questions?show=all', question: '#/question/' + q.id, tags: '#/tags', tag: '#/tag/' + c.id, code: '#/code', skills: '#/prompts', stats: '#/stats', search: '#/search?q=bug%20algorithm' };
await Promise.all(['light', 'dark'].map(async mode => {
  const cx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: mode }), p = await cx.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => ok(false, mode + ' error ' + e.message));
  await p.goto(BASE); await p.evaluate(() => { localStorage.setItem('pd.skin', 'blueprint'); localStorage.setItem('pd.mode', 'auto'); localStorage.setItem('pd.narrow', '1'); }); await p.reload(); await p.waitForSelector('body[data-ready]');
  ok(await p.evaluate(() => !Object.keys(localStorage).some(k => /^pd\.|\.(skin|mode|narrow)$/.test(k))), 'old theme settings are cleared'); const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(await bg() === (mode === 'light' ? 'rgb(247, 247, 247)' : 'rgb(0, 0, 0)'), mode + ' follows the computer: ' + await bg());
  const rel = (n, have = '') => ({ id: 'r' + n, title: 'A related paper with a rather long title, number ' + n, authors: ['Sample, Ada', 'Example, Bo'], year: 2020, doi: '', arxiv: '', count: 1200 - n, have, key: n < 4, why: ['background', 'method'], said: [{ text: 'A sentence that cites it and goes on for long enough that it cannot fit on a single line of the narrow panel beside the page.', why: ['method'] }, { text: 'Another one.', why: [] }] });
  await p.route('**/api/related?*', r => r.fulfill({ json: { found: true, id: 'me', at: '2026-12-25T10:00', failed: [], total: { cites: 12, citedBy: 5234 }, cites: [rel(1, K), ...Array.from({ length: 11 }, (_, i) => rel(i + 2))], citedBy: [rel(20)], similar: [] } }));
  await p.route('**/api/related_summaries?*', r => r.fulfill({ json: { short: { r1: 'One line on what the paper does, written by a machine.', r2: 'Another.' } } }));
  for (const [n, h] of Object.entries(pages)) {
    await p.goto(BASE + '/' + h); await p.waitForTimeout(/reading|question$|papertags|ai$|code$|asked/.test(n) ? 1100 : 450); const a = await p.evaluate(audit);
    ok(!await p.evaluate(() => /claude/i.test([...document.querySelectorAll('body *')].flatMap(e => [e.title, e.placeholder, e.ariaLabel]).join(' ') + document.querySelector('main').textContent + document.querySelector('#nav').textContent)), `${mode} ${n} names no one AI`); ok(!a.low.length, `${mode} ${n} contrast: ${a.low.slice(0, 6).join(' | ')}`); ok(!a.wide.length && !a.scroll, `${mode} ${n} overflow: ${a.wide}`); ok(!a.nameless.length, `${mode} ${n} unnamed: ${a.nameless}`); await p.screenshot({ path: `${SHOTS}/${mode}-${n}.png` });
  }
  await p.goto(BASE + '/#/home'); await p.setViewportSize({ width: 1280, height: 600 }); const tall = await p.evaluate(() => [document.querySelector('#q').offsetHeight, document.querySelector('#addm').offsetHeight].join()); ok(tall === '40,38', `${mode} the search box and Add keep their height in a short window: ${tall}`); for (const h of ['#/home', pages.reading]) { await p.goto(BASE + '/' + h); await p.waitForTimeout(500); for (const height of [1000, 930, 780, 720]) { await p.setViewportSize({ width: 1280, height }); const over = await p.evaluate(() => { const n = document.querySelector('#nav'); return n.scrollHeight - n.clientHeight; }); ok(over <= 0, `${mode} ${h} the side menu fits ${height}: ${over} over`); } }
  await p.goto(BASE + '/#/papers'); await p.waitForSelector('#tb tr'); for (const width of [340, 600, 701]) { await p.setViewportSize({ width, height: 800 }); await p.waitForTimeout(150); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${mode} the papers fit a window ${width} wide`); }
  await p.setViewportSize({ width: 1280, height: 800 });
  // the entry just added is a band across its card: no wider, no taller, and nothing else moves
  const now = await (await fetch(BASE + '/api/state')).json();
  for (const [h, x] of [...now.codes.map(x => ['code?code=', x]), ...now.videos.map(x => ['videos?video=', x]), ...now.terms.map(x => ['glossary?term=', x])]) {
    await p.goto('about:blank'); await p.goto(BASE + '/#/' + h + encodeURIComponent(x.id)); await p.waitForSelector('.here', { timeout: 4000 }).catch(() => {});
    const bad = await p.evaluate(() => { const e = document.querySelector('.here'); if (!e) return 'nothing marked'; const box = x => x.getBoundingClientRect(), r = box(e), c = box(e.parentElement), rest = [...e.parentElement.children], i = rest.indexOf(e), off = (a, b) => Math.abs(a - b) > .6, tall = c.height;
      const out = [getComputedStyle(e).boxShadow !== 'none' && 'shadow', off(r.left, c.left + 1) && 'left', off(r.right, c.right - 1) && 'right', off(r.top, i ? box(rest[i - 1]).bottom : c.top + 1) && 'top', off(r.bottom, rest[i + 1] ? box(rest[i + 1]).top : c.bottom - 1) && 'bottom'];
      e.classList.remove('here'); return [...out, off(box(rest[0].parentElement).height, tall) && 'moves the page'].filter(Boolean).join(); });
    ok(!bad, `${mode} ${h}${x.id} highlight: ${bad}`);
  }
  if (mode === 'light') {
    await p.goto(BASE + '/#/home'); await p.waitForTimeout(300); await p.click('#theme'); ok(await bg() === 'rgb(0, 0, 0)', 'switch to dark'); await p.reload(); await p.waitForTimeout(400); ok(await bg() === 'rgb(0, 0, 0)', 'dark is remembered'); await p.click('#theme'); ok(await p.evaluate(() => !localStorage.getItem('casebook.mode')), 'back to light');
    // keyboard only: open the Add menu, choose a question, type it, send it, come back out
    await p.focus('#addm'); await p.keyboard.press('Enter'); await p.waitForSelector('#ax'); await p.keyboard.type('Why do bugs follow walls?'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.waitForSelector('#aq'); await p.screenshot({ path: `${SHOTS}/light-ask.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(!await p.$('dialog'), 'Escape closes a dialog');
    await p.keyboard.press('?'); await p.waitForSelector('dialog .keys'); await p.screenshot({ path: `${SHOTS}/light-keys.png` }); ok(!(await p.evaluate(audit)).low.length, 'shortcuts contrast'); await p.keyboard.press('Escape');
    await p.click('#addm'); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/light-add.png` }); await p.keyboard.press('Escape');
    await p.goto(BASE + `/#/paper/${K}?page=2`); await p.waitForSelector('.pg canvas'); await p.waitForTimeout(500); await p.click('#wide'); await p.waitForSelector('.side1', { state: 'hidden' }).catch(() => {}); await p.waitForTimeout(300); ok(await p.isHidden('.side1'), 'notes hide'); await p.screenshot({ path: `${SHOTS}/light-focus.png` }); await p.click('#wide'); ok(await p.isVisible('.side1'), 'notes come back');
  }
  await cx.close();
}));
console.log(`looks: ${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
