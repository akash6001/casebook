// A short walk through the app in a real browser. It starts the app itself, on a throwaway folder, and makes its own PDF.
//   npm install --no-save playwright-core && node tests/quick.mjs      (uses the Chrome on this computer, or CHROME=/path/to/chrome)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PW || 'playwright-core');
const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); }), BASE = 'http://127.0.0.1:' + port;
const files = join(mkdtempSync(join(tmpdir(), 'casebook-')), 'files'), start = () => spawn(process.env.PYTHON || 'python3', [fileURLToPath(new URL('../casebook.py', import.meta.url)), '--data', files, '--port', port, '--no-browser'], { stdio: 'inherit', env: { ...process.env, CASEBOOK_ICON: '1' } });
const up = async () => { for (let i = 0; i < 100; i++) { try { return await get('ping'); } catch { await wait(200); } } }, end = a => new Promise(r => a.on('exit', r));
let app = start(); const ended = end(app), wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'ok  ' : 'FAIL', m); };
const get = async k => (await fetch(BASE + '/api/' + k)).json();
await up();
const b = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : { channel: 'chrome' }) });
try {
  const cx = await b.newContext({ viewport: { width: 1300, height: 850 } }), p = await cx.newPage(); p.setDefaultTimeout(15000);
  p.on('pageerror', e => ok(false, 'error on the page: ' + e.message)); p.on('dialog', d => { ok(false, 'the browser\'s own box: ' + d.message()); d.accept(); });
  const q = await b.newPage(), refs = ['Sample, A. Finding the way home. 2001.', 'Example, B. Small robots, big rooms. 2010.', 'Third, C. Walls and how to follow them. 2015.'];
  await q.setContent(`<h1 style="font-size:30px">Following Walls Home</h1><p>Robots drift, as shown before [1, 2]. Walls help [3].</p><p>Monte Carlo localization (MCL) finds the robot.</p><div style="break-before:page"><p>A zeppelin was used once.</p><h2>References</h2>${refs.map((r, i) => `<p>[${i + 1}] ${r}</p>`).join('')}</div>`); const pdf = await q.pdf(); await q.close();

  // settings from before the new names, and the old address of Home
  await p.goto(BASE); await p.evaluate(() => { localStorage.setItem('pd.mode', 'dark'); }); await p.goto(BASE + '/#/desk'); await p.reload(); await p.waitForSelector('main h1');
  ok(p.url().endsWith('#/home') && await p.evaluate(() => document.documentElement.dataset.mode === 'dark' && !localStorage.getItem('pd.mode')), 'old settings and addresses carry over');

  await p.click('#addm'); await p.setInputFiles('dialog input[type=file]', { name: 'walls.pdf', mimeType: 'application/pdf', buffer: pdf }); await p.waitForSelector('#res .ok'); await p.keyboard.press('Escape');
  for (let i = 0; i < 60 && (await get('unread')).length; i++) await wait(500);
  const [x] = (await get('state')).papers, [hit] = await get('search?q=zeppelin'); ok(x && !x.opened && hit?.id === x.id && hit.page === 2, 'an added PDF is read by itself and found by search');

  await p.goto(`${BASE}/#/paper/${x.id}`); await p.waitForSelector('.pg[data-n="1"] .lk', { state: 'attached' }); ok(await p.locator('.pg[data-n="1"] .lk').count() === 3, 'citations are found without links');
  const r = await p.locator('.pg[data-n="1"] .lk').nth(2).boundingBox(); await p.mouse.move(r.x - 30, r.y + 40); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.waitForSelector('.refbox'); ok(/^\[3\] Third, C\./.test(await p.innerText('.refbox')), 'and hovering shows the reference');

  await p.fill('#own textarea', 'half a thought'); await p.reload(); await p.waitForSelector('#own textarea'); ok(await p.inputValue('#own textarea') === 'half a thought', 'unsaved words survive a reload'); await p.click('#own [data-s]'); await p.waitForSelector('#own .md');
  await p.reload(); await p.waitForSelector('#own .md'); ok(/half a thought/.test(await p.innerText('#own .md')), 'and can be saved');

  await p.goto(BASE + '/#/papers'); await p.locator('#tb tr').first().click({ button: 'right' }); await p.waitForSelector('.menu[open] .pop'); await p.locator('h1').click({ button: 'right' }); await wait(200); ok(!await p.locator('.menu[open]').count(), 'one menu at a time'); await p.keyboard.press('Escape');

  // what is saved shows on the page that is open, without leaving it
  const at = async h => { await p.goto('about:blank'); await p.goto(BASE + '/' + h); await p.waitForSelector('body[data-ready]'); }, saved = async () => { await p.click('dialog .btn.pri'); await p.waitForSelector('dialog', { state: 'detached' }); };
  const ask = async t => { await p.keyboard.press('q'); await p.fill('#aq', t); await saved(); }, has = (sel, t, m) => p.waitForFunction(([s, t]) => document.querySelector(s)?.innerText.includes(t), [sel, t], { timeout: 4000 }).then(() => ok(true, m), () => ok(false, m));
  await at('#/questions'); await p.click('#new'); await p.fill('#aq', 'Why not tied to a paper?'); await saved(); await has('main .tree', 'Why not tied to a paper?', 'a question without a paper is listed once it is saved'); await has('[data-s=open]', 'Open 1', 'and counted'); ok(await p.evaluate(() => document.activeElement.id) === 'new', 'with the focus back on the button');
  await at('#/questions?show=answered'); await ask('Counted from another filter?'); await has('[data-s=open]', 'Open 2', 'and counted while another filter is on');
  await at('#/questions'); await p.click('#addm'); await p.fill('#ax', 'From the Add box?'); await p.click('[data-w=ask]'); await saved(); await has('main .tree', 'From the Add box?', 'so is one from the Add box');
  await at('#/home'); await ask('Asked on Home?'); await has('main .tree', 'Asked on Home?', 'and Home lists one too'); await at('#/stats'); await ask('Asked on Statistics?'); await has('main', '0 of 5', 'Statistics counts it'); await at('#/search?q=quokka'); await ask('What is a quokka?'); await has('main', 'What is a quokka?', 'and a search finds it');
  const { id } = (await get('state')).questions.find(x => x.title === 'Asked on Home?'), note = '---\nnote: detour\ntitle: Asked on Home?\n---\n\n## In one line\nPasted just now.\n';
  await at('#/question/' + id); await p.click('[data-a=follow]'); await p.waitForSelector('#trail [data-b]'); await p.fill('#own textarea', 'half an answer'); await p.locator('h1').click(); await ask('And then?'); await has('#fu', 'And then?', 'a follow-up shows on its question'); ok(await p.inputValue('#own textarea') === 'half an answer', 'and words being written stay');
  await p.keyboard.press('v'); await p.fill('#nt', note); await p.waitForSelector('#nw'); await saved(); await has('#notes', 'Pasted just now.', 'a pasted note shows on the page it is for'); await p.click('#trail [data-end]');
  await at('#/code'); await p.click('#addm'); await p.fill('#ax', 'https://github.com/example/walls'); await p.click('#ag'); await p.click('#res td a'); await has('main .here', 'example/walls', 'what was just added opens from the Add box');
  const bare = await (await fetch(BASE + '/api/paper', { method: 'POST', body: JSON.stringify({ meta: { title: 'Walls Without a Map', authors: ['Sample, A.'], year: 2001 } }) })).json(), t2 = await b.newPage(); await t2.setContent('<h1 style="font-size:30px">Walls Without a Map</h1><p>The medial collateral ligament (MCL) is in the knee.</p>'); const pdf2 = await t2.pdf(); await t2.close();
  await at('#/paper/' + bare.key); await p.click('#addm'); await p.setInputFiles('#af', { name: 'map.pdf', mimeType: 'application/pdf', buffer: pdf2 }); await p.waitForSelector('#res .ok'); await p.click('dialog [data-x]'); ok(await p.waitForSelector('.pg canvas', { timeout: 8000 }).catch(() => null), 'a missing PDF from the Add box shows on its paper');

  // people come from the papers' authors
  const names = await p.evaluate(async () => { const P = (id, ...authors) => ({ id, meta: { title: id, year: 2000, authors } }); return (await import('/people.js')).authorsOf([P('a', 'McGuire, Kimberly Nancy', 'Zhou, Boyu', 'Li, Ming'), P('b', 'McGuire, K. N.', 'Zhou, B.', 'Zhou, Bin', 'Åström, Karl'), P('c', 'Mcguire, Kimberly', 'Astrom, K.', 'IEEE')]).map(x => x.name + ' ' + x.papers.map(p => p.id).join('')); });
  ok(names.join() === 'Karl Åström bc,IEEE c,Ming Li a,Kimberly Nancy McGuire abc,B. Zhou b,Bin Zhou b,Boyu Zhou a', 'initials join the name they fit, and stay apart when they fit two: ' + names);
  const more = Array.from({ length: 7 }, (_, i) => ({ id: 'w' + i, title: 'Walls, part ' + i, authors: ['Sample, A.'], year: 2010 + i, venue: '', doi: '', arxiv: '', count: 90 - i, have: '' })); let sent;
  await p.route('**/api/person', r => { sent = r.request().postDataJSON(); return r.fulfill({ json: { found: true, id: '7', list: [{ ...more[0], id: 'own', title: 'Walls Without a Map', have: bare.key }, ...more] } }); });
  await at('#/people'); const row = p.locator('.person', { hasText: 'A. Sample' }); ok(await p.innerText('.tabs [aria-current]') === 'People' && /Walls Without a Map/.test(await row.innerText()), 'an author has their papers under their name'); await row.locator('.rest button').click(); await row.locator('.rel .row').first().waitFor();
  ok(sent.last === 'Sample' && sent.keys[0] === bare.key && await row.locator('.rel .row').count() === 5 && /7 other papers/.test(await row.innerText()), 'and the others are one click away, without the ones listed already'); await row.locator('[data-more]').click(); ok(await row.locator('.rel .row').count() === 7, 'all of them on request'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/people.png' });
  await row.locator('[data-add]').first().click(); await p.waitForFunction(() => /2 papers here/.test(document.querySelector('.person')?.parentElement.parentElement.innerText)); ok(/Walls, part 0/.test(await row.locator('.pubs').innerText()) && /6 other papers/.test(await row.innerText()), 'one that is added moves up to their papers here');
  // the detective on Home
  await at('#/home'); const eyes = () => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.robot .pupil')).transform); return [m.e, m.f]; }); await p.mouse.move(300, 800); await wait(400); const [ax, ay] = await eyes(); await p.mouse.move(1290, 5); await wait(400); const [bx, by] = await eyes();
  ok(ax < -1 && ay > 1 && bx > 1 && by < -1, `its eyes follow the pointer: ${[ax, ay, bx, by].map(n => n.toFixed(1))}`); const line = async () => { await p.click('.robot'); return p.innerText('.says'); }, one1 = await line(); ok(/open case/.test(one1) && await line() !== one1, 'and it says something else each time: ' + one1);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/robot.png' });
  // one acronym, two meanings
  const pick = async () => { await p.waitForSelector('.pg .textLayer span'); await wait(600); await p.evaluate(() => { const s = [...document.querySelectorAll('.pg .textLayer span')].find(s => s.firstChild?.data?.includes('MCL')), n = s.firstChild, i = n.data.indexOf('MCL'), g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 3); getSelection().removeAllRanges(); getSelection().addRange(g); document.querySelector('#pages').dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); }); await p.waitForSelector('.selpop'); };
  for (let i = 0; i < 60 && (await get('unread')).length; i++) await wait(500);
  const defs = () => p.locator('.selpop .def').allInnerTexts(), stands = t => p.waitForFunction(t => document.querySelector('#ga')?.value.toLowerCase() === t, t).then(() => true, () => false);
  await at('#/paper/' + x.id); await pick(); await p.click('.selpop [data-term]'); ok(await stands('monte carlo localization'), 'an acronym says what it stands for'); await p.fill('#gm', 'Guesses where the robot is.'); await saved();
  await at('#/paper/' + bare.key); await pick(); ok(/Guesses where/.test((await defs())[0]), 'its meaning shows in another paper'); await p.click('.selpop [data-term=""]'); ok(await p.inputValue('#gt') === 'MCL' && await stands('medial collateral ligament') && await p.isEnabled('dialog .btn.pri'), 'which can add its own meaning');
  await p.fill('#ga', ''); ok(await p.isDisabled('dialog .btn.pri'), 'but not without saying what it stands for'); await p.fill('#ga', 'monte carlo Localization'); ok(await p.isDisabled('dialog .btn.pri'), 'and not the same one twice'); await p.fill('#ga', 'Medial collateral ligament'); await p.fill('#gm', 'Holds the knee together.'); await saved();
  await pick(); { const d = await defs(); ok(d.length === 3 && /Medial[\s\S]*This paper[\s\S]*knee/.test(d[0]) && /Guesses/.test(d[1]), 'then both show, this paper\'s first'); } if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/meanings.png' });
  await p.locator('.selpop [data-term]').nth(1).click(); ok(/monte carlo/i.test(await p.inputValue('#ga')), 'each with its own Edit'); await p.keyboard.press('Escape');
  await at('#/paper/' + x.id); await pick(); ok(/Guesses/.test((await defs())[0]), 'and the other way round in the first paper'); await at('#/glossary'); ok(await p.locator('.gterm').count() === 2, 'the glossary lists both'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/glossary.png' });

  await fetch(BASE + '/api/shutdown', { method: 'POST', body: '{}' }); ok(await Promise.race([ended, wait(10000).then(() => 'still running')]) === 0, 'quitting from the Dock or taskbar stops the app');

  await p.close(); app = start(); const again = end(app); await up();
  const one = await cx.newPage(), two = await cx.newPage(); for (const t of [one, two]) { await t.goto(BASE); await t.waitForSelector('main h1'); }
  const shut = t => t.close({ runBeforeUnload: true });  // as a person closes it
  await shut(one); await two.reload(); await two.waitForSelector('main h1'); ok(await Promise.race([again, wait(13000).then(() => 'still running')]) === 'still running', 'it stays while a tab is open');
  await shut(two); const t0 = Date.now(); ok(await Promise.race([again, wait(20000).then(() => 'still running')]) === 0 && Date.now() - t0 > 8000, 'and quits after the last one');
} catch (e) { ok(false, e.message.split('\n').slice(0, 4).join(' | ')); }
console.log(`${pass} passed, ${fail} failed`); await b.close(); app.kill(); process.exit(fail ? 1 : 0);
