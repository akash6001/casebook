// Walks through the whole app in a real browser, on real papers.
//   python3 desk.py --data /tmp/empty-folder --no-browser &
//   HUB=/path/to/robotics-hub CHROME=/path/to/chrome PW=/path/to/playwright-core/index.mjs node tests/browser.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PW || 'playwright-core');
const BASE = process.env.BASE || 'http://127.0.0.1:8770', HUB = process.env.HUB, SHOTS = process.env.SHOTS || '/tmp/shots';
mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu'], headless: true });
const cx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await cx.newPage();
p.setDefaultTimeout(9000); const errors = []; p.on('pageerror', e => errors.push('page: ' + e.message)); p.on('console', m => m.type() === 'error' && errors.push('console: ' + m.text()));
p.on('dialog', d => d.accept('margin note'));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const state = () => p.evaluate(() => fetch('/api/state').then(r => r.json())), shot = n => p.screenshot({ path: `${SHOTS}/${n}.png` });
const go = async (h, sel, state = 'visible') => { await p.goto(BASE + '/' + h); await p.waitForSelector(sel, { state }); await p.waitForTimeout(250); };
const step = async (n, f) => { try { await f(); } catch (e) { fail++; console.log('FAIL', n, e.message.split('\n').slice(0, 4).join(' | ')); await shot('fail-' + n.replace(/\W/g, '_')); } };
const A = 'tan2026oabug', B = 'mcguire2018comparative', lib = k => `${HUB}/hubs/robotics/library/${k}/${k}.pdf`;

await step('empty desk', async () => { await go('', 'h1'); ok(await p.getByText('Drop PDFs here').isVisible(), 'empty desk says how to start'); });
await step('copy from hub', async () => {
  await go('#/papers?add=1', 'dialog'); await p.click('[data-t=hub]'); await p.fill('#hf', HUB); await p.click('#hg'); await p.waitForSelector('#hc');
  await shot('01-hub-import'); await p.click('#hc'); await p.waitForFunction(() => /Copied \d+/.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 60000 });
  const s = await state(); ok(s.papers.length > 20, 'papers copied: ' + s.papers.length); ok(!s.papers.some(x => x.meta.kind === 'book'), 'books are not ticked at first');
});
await step('bulk PDFs', async () => {
  await p.click('dialog [data-x]'); await p.waitForTimeout(300); const before = (await state()).papers.length;
  await p.click('#add'); await p.setInputFiles('#df', ['lynch2017solutions', 'mcguire2019indoor'].map(lib)); await p.waitForFunction(() => document.querySelector('.toast')?.textContent === 'Done', null, { timeout: 90000 });
  await shot('02-bulk'); const t = await p.innerText('#res'); console.log('  bulk:', t.replace(/\s+/g, ' ').slice(0, 420));
  const n = (await state()).papers.length; ok(n >= before + 2, `bulk add: ${before} -> ${n}`); await p.click('dialog [data-x]');
});
await step('reference list offline', async () => {
  await p.click('#add'); await p.click('[data-t=ref]');
  await p.fill('#rt', '[1] W. Burgard, M. Moors, C. Stachniss, and F. Schneider, “Coordinated Multi-Robot\nExploration,” IEEE Trans. Robot., vol. 21, no. 3, pp. 376–386, 2005.\n[2] B. Zhou, H. Xu, and S. Shen, “RACER: Rapid Collaborative Exploration With a\nDecentralized Multi-UAV System,” IEEE Trans. Robot., vol. 39, no. 3, pp. 1816–1835,\n2023.');
  await p.click('#rg'); await p.waitForFunction(() => document.querySelectorAll('#res .btn').length === 2, null, { timeout: 60000 }); await shot('03-references');
  await p.click('#res tr[data-i="0"] .btn'); await p.waitForSelector('#res tr[data-i="0"] .ok'); await p.click('dialog [data-x]'); await p.waitForTimeout(400);
  const x = (await state()).papers.find(x => x.id === 'burgard2005coordinated'); ok(x && x.meta.authors.length === 4, 'reference became a paper with 4 authors');
});
let spot;
await step('fix the details', async () => {
  await go('#/paper/anon2019mcguire2019indoor', '#ed', 'attached'); await p.click('.side1 .menu summary'); await p.click('#ed'); await p.fill('#e_title', 'Indoor swarm exploration with Pocket Drones'); await p.fill('#e_authors', 'McGuire, K.'); await p.click('#es'); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('Indoor swarm'));
  ok((await state()).papers.find(x => x.id === 'anon2019mcguire2019indoor').meta.authors[0] === 'McGuire, K.', 'details saved');
});
await step('ask from a passage', async () => {
  await go(`#/paper/${A}?page=2`, '.pg[data-n="2"] .textLayer span'); await p.waitForTimeout(800);
  // drag over a real line of text
  const box = await p.evaluate(() => { const v = document.querySelector('#pages').getBoundingClientRect(); const s = [...document.querySelectorAll('.pg[data-n="2"] .textLayer span')].filter(e => e.textContent.trim().length > 35).map(e => e.getBoundingClientRect()).find(r => r.top > v.top + 220 && r.bottom < v.bottom - 100); return { x: s.left, y: s.top + s.height / 2, w: s.width }; });
  await p.mouse.move(box.x + 3, box.y); await p.mouse.down(); await p.mouse.move(box.x + box.w - 3, box.y, { steps: 8 }); await p.mouse.up();
  await p.waitForSelector('.selpop'); await shot('04-selection'); await p.click('.selpop [data-ask]'); await p.waitForSelector('#aq');
  await p.fill('#aq', 'What is a bug algorithm?'); await p.click('[data-f]'); await p.waitForSelector('#trail:not([hidden])'); await p.waitForSelector('#fr .hitline'); ok(await p.locator('#fr .hitline').count() <= 3 && (await p.locator('#prompt').boundingBox()).y < 620, 'three short results, with Claude in view');
  const q = (await state()).questions[0]; spot = q; ok(q.page === 2 && q.y > 0 && q.quote.length > 10, 'spot saved: p.' + q.page + ' y ' + q.y); await shot('05-question');
});
await step('nested detour and the way back', async () => {
  const link = p.locator(`#fr a[href^="#/paper/${B}"]`).first(); ok(await link.count(), 'the comparative study of bug algorithms is suggested'); await link.click();
  await p.waitForSelector('.pg .textLayer span'); await p.waitForTimeout(700);
  await p.keyboard.press('q'); await p.waitForSelector('#aq'); await p.fill('#aq', 'How does odometry drift break them?'); await p.click('[data-f]'); await p.waitForFunction(() => document.querySelector('h1')?.textContent.includes('odometry'));
  let s = await state(); const q2 = s.questions.find(q => q.title.includes('odometry')), q1 = s.questions.find(q => q.title.includes('bug algorithm'));
  ok(q2.parent === q1.id && q2.paper === B, 'nested under the first'); ok(q1.visited.includes(B), 'opened paper recorded'); ok(/2 deep/i.test(await p.innerText('#trail')), 'trail says 2 deep'); await shot('06-nested');
  await p.fill('#own textarea', 'Drift makes the robot **miss** its hit point.'); await p.click('#own [data-s]'); await p.waitForSelector('#own .md strong');
  await p.click('#trail [data-b=answered]'); await p.waitForSelector('.qpin.answered'); ok(p.url().includes(B), 'back in the second paper'); ok((await p.innerText('#trail')).includes('bug algorithm'), 'still following the first');
  await p.click('#trail [data-b=answered]'); await p.waitForSelector(`.pg[data-n="${spot.page}"] .qpin`); await p.waitForTimeout(500);
  ok(p.url().includes(A) && await p.locator('#trail').isHidden(), 'back in the first paper, trail gone');
  const off = await p.evaluate(({ y, n }) => { const v = document.querySelector('#pages').getBoundingClientRect(), g = document.querySelector(`.pg[data-n="${n}"]`).getBoundingClientRect(); return g.top + y * g.height - v.top; }, { y: spot.y, n: spot.page });
  ok(off > 40 && off < 200, 'the exact line is near the top: ' + Math.round(off) + ' px'); await shot('07-back'); s = await state(); ok(s.questions.every(q => q.status === 'answered'), 'both answered');
});
await step('quick questions beside the paper', async () => {
  const qs = async () => (await state()).questions;
  await go('#/desk', 'h1'); await go(`#/paper/${A}?page=3`, '.pg[data-n="3"] .textLayer span'); await p.waitForTimeout(900);
  const s = await p.evaluate(() => { const v = document.querySelector('#pages').getBoundingClientRect(); const r = [...document.querySelectorAll('.pg[data-n="3"] .textLayer span')].filter(e => e.textContent.trim().length > 30).map(e => e.getBoundingClientRect()).find(r => r.top > v.top + 200 && r.bottom < v.bottom - 320); return [r.left, r.top + r.height / 2, r.width]; });
  await p.mouse.move(s[0] + 2, s[1]); await p.mouse.down(); await p.mouse.move(s[0] + s[2] - 2, s[1], { steps: 6 }); await p.mouse.up(); await p.click('.selpop [data-ask]'); await p.waitForSelector('.qbox #aq'); ok(await p.locator('.pg[data-n="3"] .ql1').count() === 1, 'the passage stays marked while typing'); await p.keyboard.type('Why this sensor range?'); await shot('30-ask'); const url = p.url(); await p.keyboard.press('Enter');
  await p.waitForSelector('.ql .qt'); ok(p.url() === url && !await p.$('.qbox') && await p.locator('#trail').isHidden(), 'Enter saves and leaves you reading'); const q = (await qs()).find(q => q.title === 'Why this sensor range?'); ok(q.rects.length >= 1 && q.page === 3, 'the passage is kept');
  await p.click(`[data-add="${q.id}"]`); await p.keyboard.type('Does noise change it?'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('.ql .ql .qt').length === 1); ok((await qs()).find(x => x.title === 'Does noise change it?').parent === q.id, 'follow-up in one line');
  await p.fill('#qnew', 'What is the baseline?'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('.ql').textContent.includes('baseline')); ok(await p.evaluate(() => document.activeElement.id === 'qnew'), 'ready for the next one');
  await p.mouse.click(s[0] + s[2] / 2, s[1]); await p.waitForSelector('.qbox #qf'); ok((await p.innerText('.qbox')).includes('Does noise change it?'), 'clicking the passage opens it with its follow-ups'); await p.fill('#qf', 'And in rain?'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('.qk li').length === 2); await shot('31-popup');
  await p.click('.qbox [data-w]'); await p.fill('.qbox textarea', 'It **limits** speed.'); await p.click('.qbox [data-ok]'); await p.waitForSelector('.qbox #qa strong'); await p.click('.qk button >> nth=0'); await p.waitForSelector('.qup'); await p.click('.qup'); await p.click('.qbox [data-s]'); await p.waitForSelector('.ql1.answered'); ok((await qs()).find(x => x.id === q.id).status === 'answered', 'answered without leaving the page');
  await p.keyboard.press('Escape'); ok(!await p.$('.qbox'), 'Escape closes it'); ok(await p.locator(`.qpin[data-q]`).count() >= 1 && await p.locator('.pg[data-n="3"] .qpin').count() <= 2, 'follow-ups add no extra pins'); await shot('32-list');
  ok((await p.$$eval('.ql .ql .qt', e => e.map(x => x.textContent))).slice(-2).join() === 'Does noise change it?,And in rain?', 'follow-ups stay in the order asked'); await p.click('.qt:text("Does noise change it?")'); await p.waitForSelector('.qbox'); ok((await p.innerText('.qbox')).includes('Does noise change it?'), 'the list opens a question on its spot'); await p.click('.qbox [data-f]'); await p.waitForSelector('#fun'); ok(await p.locator('#trail').isVisible(), 'a follow-up can be followed'); await p.click('#trail [data-b=answered]'); await p.waitForSelector('#pages'); ok(await p.locator('#trail').isHidden() && p.url().includes(A), 'and it leads straight back to the paper');
  await p.waitForSelector('.pg canvas'); await p.click('[data-t=questions]'); await p.waitForTimeout(300); { const ns = await p.locator('.ql .qn').allInnerTexts(); ok(ns[0] === '1' && ns.includes('1.1') && ns.includes('2'), 'questions are numbered: ' + ns); const pin = p.locator('.qpin.open').first(), id = await pin.getAttribute('data-q'); ok((await pin.innerText()) === await p.locator(`.qi:has([data-done="${id}"]) .qn`).innerText(), 'a pin has the number from the list'); await shot('36-numbers'); } await p.click('.qt:has-text("What is the baseline?")'); await p.waitForSelector('.qbox [data-del]'); const n0 = (await qs()).length; await p.click('.qbox [data-del]'); await p.waitForSelector('dialog [data-ok]'); await shot('37-delete'); await p.click('dialog [data-no]'); ok((await qs()).length === n0 && await p.locator('.qbox').isVisible(), 'delete asks first, and Cancel keeps it');
  await p.click('.qbox [data-del]'); await p.click('dialog [data-ok]'); await p.waitForFunction(() => !document.querySelector('.qbox') && !document.querySelector('.ql').textContent.includes('baseline')); ok((await qs()).length === n0 - 1, 'and Delete removes it from the page and the list');
  await go('#/question/' + q.id, '#fun'); await p.fill('#fun', 'Third one'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('#fu').textContent.includes('Third one')); await shot('33-question'); for (const x of (await qs()).filter(x => x.status === 'open')) await p.evaluate(id => fetch('/api/item?kind=question&id=' + id, { method: 'DELETE' }), x.id); for (const x of (await qs()).filter(x => /sensor range|noise change/.test(x.title))) await p.evaluate(id => fetch('/api/item?kind=question&id=' + id, { method: 'DELETE' }), x.id); await go('#/desk', 'h1'); await p.reload(); await go(`#/paper/${A}?page=2`, '.pg[data-n="2"] .textLayer span'); await p.waitForTimeout(700);
});
await step('highlight and note', async () => {
  const s = await p.evaluate(() => { const v = document.querySelector('#pages').getBoundingClientRect(); const r = [...document.querySelectorAll('.textLayer span')].filter(e => e.textContent.trim().length > 30).map(e => e.getBoundingClientRect()).find(r => r.top > v.top + 330 && r.bottom < v.bottom - 90); return [r.left, r.top + r.height / 2, r.width]; });
  await p.mouse.move(s[0] + 2, s[1]); await p.mouse.down(); await p.mouse.move(s[0] + s[2] - 2, s[1], { steps: 6 }); await p.mouse.up(); await p.waitForSelector('.selpop'); await p.click('.selpop [data-note]'); await p.fill('.notebox textarea', 'margin note'); await shot('08a-notebox'); await p.click('.notebox [data-ok]'); await p.waitForSelector('.hl.noted i'); ok(await p.locator('.hl').count() >= 1, 'highlight drawn');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.pg .textLayer')).mixBlendMode === 'multiply' && [...document.querySelectorAll('.pg .hl i')].every(e => getComputedStyle(e).opacity === '1')), 'overlapping pieces of text cannot show darker');
  await p.click('#annb'); await p.click('.ann [data-act=copy]'); await p.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Added')); const d = await p.evaluate(k => fetch('/api/paper?key=' + k).then(r => r.json()), A); ok(d.annotations.items[0].note === 'margin note' && d.body.includes(`[@${A}, p. `) && d.body.includes('margin note'), 'copied to my notes'); await shot('08-highlight'); { const b = await p.locator('.hl.noted i').first().boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }; await p.waitForSelector('.notebox [data-d]'); await p.fill('.notebox textarea', 'better note'); await p.click('.notebox [data-c=blue]'); await p.click('.notebox [data-ok]'); await p.waitForTimeout(300); const d2 = await p.evaluate(k => fetch('/api/paper?key=' + k).then(r => r.json()), A); ok(d2.annotations.items[0].note === 'better note' && d2.annotations.items[0].color === 'blue', 'note edited in place');
});
const NOTE = `~~~~markdown\n---\nnote: paper\ntitle: Swarm gradient bug algorithm\npaper: Tan et al. (2026), OA-Bug: An Olfactory-Auditory Augmented Bug Algorithm for Swarm Robots in a Denied Environment\nid:\nplace:\nparent:\ntags: [swarm, bug algorithm]\nprereqs: [wall following, received signal strength]\nread: excerpt\ndate: 2026-12-24\n---\n\n## In one line\nTiny drones explore and come home by following walls.\n\n## How it works\nSignal falls with distance: $P = P_0 - 10\\gamma\\log_{10} d$ (general knowledge).\n\n<img src=x onerror="window.PWNED=1"><script>window.PWNED=1</script> [bad](javascript:window.PWNED=1)\n\n## Open questions\nNone\n\n## In my own words\n~~~~`;
await step('paste a note', async () => {
  await go(`#/paper/${A}?tab=claude`, '#paste'); await p.click('#paste'); await p.fill('#nt', NOTE); await p.waitForSelector('#nw'); await shot('09-paste');
  await p.click('#ns'); await p.waitForSelector('.claude[open] .katex'); ok(await p.evaluate(() => !window.PWNED && !document.querySelector('.claude .md img, .claude script, .claude a[href^="javascript"]')), 'pasted HTML never runs');
  const box = p.locator('#panel > div', { hasText: 'Swarm gradient' }); await box.locator('[data-own] [data-e]').click(); await p.fill('.mine textarea', 'They hug walls and head for the strongest beacon.'); await p.click('.mine [data-s]'); await box.locator('.mine .md').waitFor(); await shot('10-note');
  const s = await state(); ok(s.papers.find(x => x.id === A).meta.prereqs.length === 2, 'its prerequisites were added'); ok(s.notes.find(n => n.title.startsWith('Swarm gradient')).own.startsWith('They hug'), 'own words saved apart');
});
await step('broken paste', async () => {
  await p.keyboard.press('v'); await p.waitForSelector('#nt'); await p.fill('#nt', '—\nType: concept\nPrerequisites: probability\n\n## In one line\nWall following keeps a set distance to a wall.'); await p.waitForSelector('dialog .warnbox'); await shot('11-broken-paste');
  await p.selectOption('#nw', { index: await p.$$eval('#nw option', o => o.findIndex(x => x.value.startsWith('tag:'))) }); await p.click('#ns'); await p.waitForTimeout(600); ok((await state()).notes.filter(n => !n.id.startsWith('hub-')).length === 2, 'a damaged note can still be filed');
});
await step('claude skills', async () => {
  await go('#/claude', '.skills'); ok(await p.locator('.skills .card').count() === 5, 'five cards'); await shot('23-skills'); await p.click('#rn'); await p.waitForTimeout(300); ok(/^Turn what we just discussed[\s\S]*## In one line/.test(await p.evaluate(() => navigator.clipboard.readText())), 'the note message is copied');
  await p.click('.skills [data-skill=compare]'); await p.waitForSelector('.pick'); ok(await p.isDisabled('#cc'), 'nothing to copy before papers are chosen'); await p.fill('#cf', 'bug'); await p.click('.pick >> nth=0'); await p.click('.pick >> nth=0');
  const t = await p.inputValue('#ct'), names = await p.$$eval('#con .grow', e => e.map(x => x.textContent)); ok(names.length === 2 && names.every(n => t.includes(n)), 'both papers are in the message'); await shot('24-compare');
  await p.fill('#ct', t + '\nMine.'); await p.click('.pick >> nth=0'); ok((await p.inputValue('#ct')).endsWith('Mine.'), 'words typed by hand stay'); await p.keyboard.press('Escape');
  await go(`#/paper/${A}?tab=claude`, '#paste'); await p.click('#panel .menu summary'); await shot('25-ask-claude'); await p.click('#panel [data-skill=first]'); await p.waitForSelector('#ct'); const f = await p.inputValue('#ct'); ok(/OA-Bug/.test(f) && /already in my library/.test(f), 'filled in from the open paper'); ok(await p.locator('#cp a[download]').count() === 1, 'its PDF is one click away');
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await p.click('#cc'); await p.waitForTimeout(200); ok(await p.evaluate(() => navigator.clipboard.readText()).then(c => c.startsWith(f.trim()) && c.includes('## Not sure about') && !c.includes('description:')), 'copied whole, with the note format'); await p.keyboard.press('Escape');
});
await step('titles', async () => {
  const K = 'yogesh2025position', bad = 'Position e stimation b ased on UWB s warm optimization and comparison against traditional trilateration', title = async () => (await state()).papers.find(x => x.id === K).meta.title;
  const put = t => p.evaluate(([key, title]) => fetch('/api/paper', { method: 'PUT', body: JSON.stringify({ key, meta: { title } }) }), [K, t]);
  await put(bad); await go('#/desk', 'h1'); await go(`#/paper/${K}`, '.pg canvas'); await p.waitForTimeout(700); ok(await title() === bad.replace('e stim', 'estim').replace('b ased', 'based').replace('s warm', 'swarm') && await p.innerText('.paper h1') === await title(), 'spaces inside words are put right: ' + await title());
  await put('My own title'); await go('#/desk', 'h1'); await go(`#/paper/${K}`, '.pg canvas'); await p.waitForTimeout(700); ok(await title() === 'My own title', 'an edited title is left alone');
});
await step('trouble is explained', async () => {
  const bad = Buffer.from('%PDF-1.7\nnot really a pdf'); await go('#/papers?add=1', 'dialog #dz'); await p.setInputFiles('dialog #df', { name: 'Broken Download.pdf', mimeType: 'application/pdf', buffer: bad }); await p.waitForFunction(() => /partly downloaded/.test(document.querySelector('#res')?.textContent || '')); ok(true, 'adding a damaged PDF says so'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.selectOption('#fr', 'fix'); await p.waitForTimeout(150); ok(/Broken Download/.test(await p.innerText('#tb')) && /PDF is damaged/.test(await p.innerText('#tb')), 'the list points it out'); await shot('34-needs-a-look');
  await p.click('a.fix.bad'); await p.waitForSelector('.trouble'); await shot('35-damaged'); await p.setInputFiles('.trouble input', lib('yogesh2025position')); await p.waitForSelector('.pg canvas'); await p.waitForTimeout(500); const b = (await state()).papers.find(x => x.meta.title.startsWith('Broken')) || (await state()).papers.find(x => !x.meta.authors.length && x.trouble.includes('details')); ok(!b.trouble.includes('damaged'), 'another copy fixes it'); await go('#/papers', '#tb tr'); await p.selectOption('#fr', ''); await p.evaluate(id => fetch('/api/item?kind=paper&id=' + id, { method: 'DELETE' }), b.id); await p.reload(); await p.waitForTimeout(400);
  const n = errors.length; await p.route('**/api/**', r => r.abort()); await p.evaluate(k => { location.hash = '#/paper/' + k; }, A); await p.waitForSelector('#stopped'); ok(/desk\.py/.test(await p.innerText('#stopped code')), 'a stopped app says how to start it'); await shot('36-stopped'); await p.unroute('**/api/**'); await p.waitForSelector('.pg canvas', { timeout: 9000 }); ok(!await p.$('#stopped'), 'and the page carries on by itself'); errors.splice(n);  // the failed calls were the point
});
await step('tags', async () => {
  await go(`#/paper/${A}?tab=tags`, '.tagrow'); await p.fill('#tadd input', 'odometry, Lévy walk'); await p.press('#tadd input', 'Enter'); await p.waitForFunction(() => [...document.querySelectorAll('.tagrow')].some(r => r.textContent.includes('lévy walk')));
  await p.locator('.tagrow', { hasText: 'odometry' }).locator('[data-first]').check(); await p.waitForFunction(() => document.querySelectorAll('.tagrow [data-known]').length === 3); await shot('12-tags');
  for (const n of ['wall following', 'received signal strength', 'odometry']) { await p.click(`.tagrow [data-known="${n}"]`); await p.waitForTimeout(350); }
  ok(await p.getByText('You know everything marked').isVisible(), 'ready once all are known'); ok((await state()).papers.find(x => x.id === A).first.length === 0, 'nothing left to know first');
  await go('#/papers', '#tb tr'); await p.check(`[data-k="${A}"]`); await p.check(`[data-k="${B}"]`); await p.fill('#bt', 'my review'); await shot('13-bulk-tag'); await p.click('#ba'); await p.waitForTimeout(500); ok((await state()).tags.find(t => t.title === 'my review').papers.length === 2, 'two papers tagged at once');
  ok(!(await p.innerText('.ltable thead')).includes('Know first') && await p.locator('.ltable th').count() === 6, 'the table keeps its columns, without know first');
  await p.selectOption('#fd', 'opened:1'); await p.waitForTimeout(100); const op = await p.$$eval('#tb [data-k]', e => e.map(x => x.dataset.k)); ok(op.includes(A) && op.includes(B) && op.length < 10, 'filter by last opened: ' + op); await p.selectOption('#fd', 'annotated:-'); await p.waitForTimeout(100); ok(!(await p.$$eval('#tb [data-k]', e => e.map(x => x.dataset.k))).includes(A), 'filter by not annotated'); await p.selectOption('#fd', '');
  await p.selectOption('#ft', 'my review'); await p.waitForTimeout(200); ok(await p.locator('#tb tr').count() === 2, 'filter by tag'); await p.selectOption('#ft', '');
  await go('#/tag/my-review', '#rn', 'attached'); await shot('14-tag'); await p.click('.pagehead .menu summary'); await p.click('#rn'); await p.fill('dialog textarea', 'bug algorithm'); await p.click('dialog [data-ok]'); await p.click('dialog [data-ok].danger'); await p.waitForFunction(() => location.hash === '#/tag/bug-algorithm'); await p.waitForTimeout(300);
  const t = (await state()).tags; ok(!t.some(x => x.title === 'my review') && t.find(x => x.id === 'bug-algorithm').papers.length === 2, 'merged everywhere'); await go('#/tags', '#tl .row'); await shot('14-tags');
});
await step('code', async () => {
  await go(`#/paper/${A}?tab=code`, '#ns'); await p.click('#ns'); await p.fill('#sn', 'coverage'); await p.fill('#sr', 'Fig. 2, state machine'); await p.fill('#sp', '3'); await p.click('#sg'); await p.waitForSelector('.file.mine');
  writeFileSync('/tmp/anim.html', '<body><p id=o>start</p><script>try{o.textContent="parent:"+(window.opener?1:0)+" store:"+localStorage.length}catch(e){o.textContent="walled off"}fetch("/api/state").then(r=>r.json()).then(()=>document.title="LEAK").catch(()=>document.title="refused")</script>');
  await p.setInputFiles('[data-by=authors] input', ['/tmp/anim.html', `${SHOTS}/07-back.png`]); await p.waitForFunction(() => document.querySelectorAll('.file.authors').length === 2);
  await p.locator('.file.authors', { hasText: '07-back' }).locator('[data-v]').click(); await p.waitForSelector('.prev img'); await p.waitForSelector('.cpin', { state: 'attached' }).catch(() => ok(false, 'code pin on the page'));
  await p.locator('.file.mine [data-r]').click(); const c = await p.evaluate(() => navigator.clipboard.readText()); ok(/^cd .*mine && python3 coverage\.py$/.test(c), 'run command: ' + c); await shot('15-code');
  const [pop] = await Promise.all([cx.waitForEvent('page'), p.locator('.file.authors', { hasText: 'anim.html' }).locator('[data-v]').click()]); await pop.waitForTimeout(700); ok(await pop.innerText('#o') === 'walled off' && await pop.title() === 'refused', "authors' page is walled off: " + await pop.innerText('#o') + ' / ' + await pop.title()); await pop.close();
  await go('#/code', '.card'); await shot('16-code-all');
});
await step('a quick look is not counted', async () => {
  const secs = async () => (await state()).papers.find(x => x.id === B).secs, clock = () => p.innerText('#clock'), move = async (n, x = 900) => { for (let i = 0; i < n; i++) { await p.mouse.move(x + i * 5, 400); await p.waitForTimeout(1000); } };
  await go('#/desk', 'h1'); await p.waitForTimeout(300); await p.evaluate(() => localStorage.setItem('pd.settle', 5)); const t0 = await secs(), place = JSON.stringify((await state()).papers.find(x => x.id === B).place);
  await go(`#/paper/${B}`, '#clock'); await p.waitForSelector('.pg canvas'); await move(3); ok(await clock() === 'just looking', 'opening a paper does not start the clock'); await go('#/desk', 'h1'); await p.waitForTimeout(400);
  ok(await secs() === t0 && JSON.stringify((await state()).papers.find(x => x.id === B).place) === place, 'a quick look leaves no time and no new place');
  await go(`#/paper/${B}`, '#clock'); await p.waitForSelector('.pg canvas'); await move(7, 200); ok(await clock() === 'just looking', 'tidying up beside the paper does not start it'); await move(6); ok(/^0:0[4-9]$/.test(await clock()), 'staying on a page does, from its beginning: ' + await clock());
  await p.click('#clock'); const c = await clock(); await move(2); ok(c.startsWith('paused') && await clock() === c, 'a click pauses it'); await p.click('#clock'); await move(1); ok(!(await clock()).startsWith('paused'), 'and starts it again');
  for (let i = 0; i < 9; i++) { await p.evaluate(i => document.querySelectorAll('.pg')[i].scrollIntoView(), i); await p.waitForTimeout(600); } ok(await clock() === 'just looking', 'flicking through pages stops it: ' + await clock());
  await go('#/desk', 'h1'); await p.evaluate(() => localStorage.setItem('pd.settle', 1)); await p.waitForTimeout(300);
});
await step('clock stops when idle', async () => {
  await go('#/desk', 'h1'); await p.evaluate(() => localStorage.setItem('pd.idle', 4)); const t0 = (await state()).papers.find(x => x.id === B).secs;
  await go(`#/paper/${B}`, '#clock'); await p.waitForSelector('.pg canvas'); for (let i = 0; i < 6; i++) { await p.mouse.move(900 + i * 5, 400); await p.waitForTimeout(1000); }
  ok((await p.getAttribute('#clock', 'class')).includes('on'), 'running while active'); await p.waitForTimeout(6500); const c1 = await p.innerText('#clock'); await p.waitForTimeout(4000); const c2 = await p.innerText('#clock'); ok(c1.startsWith('paused') && c1 === c2, `stopped when idle: ${c1} -> ${c2}`);
  await p.mouse.move(950, 420); await p.waitForTimeout(1500); ok(!(await p.innerText('#clock')).startsWith('paused'), 'starts again'); await go('#/desk', 'h1'); await p.waitForTimeout(400);
  const got = (await state()).papers.find(x => x.id === B).secs - t0; ok(got >= 8 && got <= 15, `saved ${got} s of about 24 s on the page`); await p.evaluate(() => { localStorage.removeItem('pd.idle'); localStorage.removeItem('pd.settle'); });
});
await step('stats and overview', async () => {
  await go('#/stats', '.bars'); ok((await p.innerText('main')).includes('2 of 2'), 'questions counted'); await shot('17-stats'); await go('#/questions?show=all', '.tree .tree'); ok((await p.locator('.qrow .qn').allInnerTexts()).includes('1.1'), 'numbered on the Questions page'); await shot('18-questions'); await go('#/desk', '.two'); await shot('19-desk'); await go('#/papers', '#tb tr'); await shot('20-papers');
  await go('#/search?q=bug+algorithm+odometry', '.card .row'); ok(await p.locator('.row').count() > 1, 'search reads the PDFs'); await go(`#/paper/${A}`, '.facts'); { const f = await p.innerText('.facts'); ok(/Added/.test(f) && /Last opened\s+\S/.test(f) && /Last annotated\s+\S/.test(f) && !/Not yet|First time/.test(f), 'dates on the Notes tab: ' + f.replace(/\s+/g, ' ')); } ok(+(await p.inputValue('#pgn')) >= 1, 'reopens'); await shot('21-about');
});
await step('unsaved words are protected', async () => {
  await go(`#/paper/burgard2005coordinated`, '#own textarea'); ok(await p.locator('#drop').isVisible(), 'a paper without PDF asks for one'); await p.fill('#own textarea', 'half a thought'); p.removeAllListeners('dialog'); p.once('dialog', d => d.dismiss()); await p.click('a[href="#/stats"]'); await p.waitForTimeout(500);
  ok(await p.inputValue('#own textarea') === 'half a thought' && p.url().includes('burgard'), 'staying keeps the text'); p.on('dialog', d => d.accept());
});
await step('settings and resets', async () => {
  const paper = async k => (await state()).papers.find(x => x.id === k);
  await go('#/settings', '.set'); await shot('40-settings'); await p.click('.seg label:has-text("Dark")'); ok(await p.evaluate(() => document.documentElement.dataset.mode) === 'dark', 'dark from settings'); await shot('41-settings-dark'); await p.click('.seg label:has-text("Automatic")'); ok(await p.evaluate(() => !localStorage.getItem('pd.mode')), 'automatic again');
  await p.selectOption('#settle', '60'); await p.selectOption('#idle', '300'); await go('#/desk', 'h1'); await go('#/settings', '.set'); ok(await p.inputValue('#settle') === '60' && await p.inputValue('#idle') === '300', 'timer settings stay'); await p.evaluate(() => { localStorage.setItem('pd.settle', 2); localStorage.removeItem('pd.idle'); });
  { const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bk')]); ok(/^research-reading-assistant-.*\.zip$/.test(dl.suggestedFilename()), 'backup downloads'); }
  const q0 = (await state()).questions.length; await go(`#/paper/${B}`, '#clock'); await p.waitForSelector('.pg canvas'); for (let i = 0; i < 5; i++) { await p.mouse.move(900 + i * 5, 400); await p.waitForTimeout(1000); }
  ok((await paper(B)).secs > 0, 'there is time to reset'); await p.click('.side1 .menu summary, main .menu summary'); await shot('42-menu'); await p.click('#rst'); await p.waitForSelector('dialog [data-ok]'); await p.click('dialog [data-no]'); ok((await paper(B)).secs > 0, 'Cancel keeps the time');
  await p.click('main .menu summary'); await p.click('#rst'); await p.click('dialog [data-ok]'); await p.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('time reset')); await p.waitForTimeout(500); ok((await paper(B)).secs === 0 && (await paper(B)).meta.status !== 'reading', 'reading time is zero, and it is not started'); await go('#/desk', 'h1'); await p.waitForTimeout(400); ok((await paper(B)).secs <= 3, 'the open page does not bring the old time back: ' + (await paper(B)).secs);
  await go(`#/paper/${A}`, '#clock'); await p.waitForSelector('.pg canvas'); await p.click('main .menu summary'); await p.click('#rsp'); await p.waitForSelector('.pickrow'); await shot('43-reset'); await p.uncheck('.pickrow [value=claude]'); await p.click('dialog [data-ok]'); await p.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Paper reset')); await p.waitForTimeout(700); await shot('44-after');
  const a = await paper(A), s = await state(); ok(!a.annotated && a.meta.status === 'to-read' && !s.questions.some(q => q.paper === A) && s.questions.length < q0, 'the paper starts over'); ok(s.notes.some(n => n.on === 'paper:' + A), "Claude's notes were left out, so they stay"); ok(await p.locator('.hl').count() === 0 && await p.locator('.ql1').count() === 0, 'and its marks are off the page');
  await go('#/papers', '#tb tr'); await p.check('#all'); await p.click('#br'); await p.waitForSelector('.pickrow'); await shot('45-bulk'); await p.click('dialog [data-no]');
  await go('#/settings', '.set'); await p.click('#rt'); await p.click('dialog [data-ok]'); await p.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('time reset')); ok((await state()).papers.every(x => !x.secs && !x.place && x.meta.status !== 'reading'), 'all reading time is reset'); await go('#/desk', 'h1'); await p.waitForTimeout(300); ok(!/Pick up where|Also started/.test(await p.innerText('main')), 'and Home shows nothing as started');
  await go('#/settings', '.set'); await p.click('#rp'); await p.waitForSelector('.pickrow'); ok(/^Reset \d+ papers/.test(await p.innerText('dialog .dh')), 'all papers from settings'); await p.click('dialog [data-no]');
});
for (const e of [...new Set(errors)]) { fail++; console.log('ERROR', e.slice(0, 300)); }
console.log(`${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
