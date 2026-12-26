// Casebook: navigation, the desk page, and keyboard shortcuts.
import { $, $$, S, api, byline, dur, esc, guard, paperUrl, plural, refresh, setMain, copy, dialog, menu, stopped, sure, toast, ICON } from './ui.js';
import { activeId, ask, drawTrail } from './trail.js';
import { flush, startClock, watch } from './clock.js';
import { viewPaper } from './paper.js';
import { addPapers, viewPapers } from './papers.js';
import { boxUnsaved } from './qbox.js';
import { hit, questionTree, viewQuestion, viewQuestions } from './questions.js';
import { viewTag, viewTags } from './tags.js';
import { pasteNote, viewNote } from './notes.js';
import { addCode, dropCode, viewCode } from './code.js';
import { viewBooks } from './books.js';
import { addTerm, viewGlossary } from './glossary.js';
import { viewStats } from './stats.js';
import { viewSettings } from './settings.js';
import { flipTheme, isDark } from './theme.js';
import { viewPrompts } from './prompts.js';
import { addVideo, viewVideos } from './videos.js';

addEventListener('desk-theme', () => { if (!document.body.dataset.ready) return; const back = document.activeElement?.id === 'theme'; nav(); if (back) $('#theme').focus(); });

function nav() {
  const open = S.questions.filter(q => q.status === 'open').length, cur = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'desk';
  const L = [['desk', 'Home', '', 'home'], ['papers', 'Papers', S.papers.filter(p => !p.book).length || '', 'papers'], ['books', 'Books', S.papers.filter(p => p.book).length || '', 'books'], ['videos', 'Videos', S.videos.length || '', 'videos'], ['code', 'Code', S.codes.length || '', 'code'], ['questions', 'Questions', open ? `<span class="hot n">${open} open</span>` : '', 'questions'], ['tags', 'Tags', '', 'tags'], ['glossary', 'Glossary', '', 'glossary'], ['prompts', 'AI prompts', '', 'chat'], ['stats', 'Statistics', '', 'stats']], on = { paper: S.paper.get(seg()[1])?.book ? 'books' : 'papers', question: 'questions', tag: 'tags', claude: 'prompts' }[cur] || cur;
  document.body.classList.toggle('reading', cur === 'paper');
  const typed = $('#q')?.value || '', focus = document.activeElement === $('#q');
  $('#nav').innerHTML = `<a class="brand" href="#/desk" aria-label="Casebook, home"><svg width="26" height="26" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M13 28H9a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h13a3 3 0 0 1 3 3v5"/><path d="M11 10h9"/><circle cx="18.500" cy="19.500" r="5.500"/><path d="M22.600 23.600L27.500 28.500"/></svg><span><b>Casebook</b></span></a>
    ${menu(ICON.plus + '<span>Add</span>', '<button data-m="papers">Papers</button><button data-m="note">An AI note <kbd>v</kbd></button><button data-m="ask">A question <kbd>q</kbd></button><button data-m="term">A term <kbd>t</kbd></button><button data-m="video">A video</button><button data-m="code">Code</button>').replace('class="menu ', 'id="addm" class="menu ').replace('class="btn"', 'class="btn pri" style="width:100%"')}
    <input id="q" type="search" placeholder="Search" title="Search everything ( / )" autocomplete="off" aria-label="Search everything" style="margin:10px 0">
    <a class="navlink searchlink" href="#/search">${ICON.search}Search</a>
    ${L.map(([r, t, n, i]) => `<a class="navlink" href="#/${r}"${r === on ? ' aria-current="page"' : ''}>${ICON[i]}${t}${String(n).startsWith('<') ? n : `<span class="n">${n}</span>`}</a>`).join('')}
    <div class="rail-foot"><a class="navlink" href="#/settings"${cur === 'settings' ? ' aria-current="page"' : ''}>${ICON.gear}Settings</a><button class="navlink" id="help">${ICON.help}Help</button><button class="navlink" id="theme" aria-label="Switch to ${isDark() ? 'light' : 'dark'} theme">${isDark() ? ICON.sun + 'Light' : ICON.moon + 'Dark'}</button><button class="navlink" id="off">${ICON.power}Shut down</button></div>`;
  $$('[data-m]').forEach(b => b.addEventListener('click', () => ({ papers: () => addPapers(route, shelfHere()), note: () => pasteNote(here()), ask: askHere, term: termHere, video: () => addVideo(), code: () => addCode() })[b.dataset.m]()));
  $('#help').addEventListener('click', help); $('#theme').addEventListener('click', flipTheme); $('#off').addEventListener('click', guard(shutDown));
  const q = $('#q'); q.value = cur === 'search' && !typed ? new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '' : typed; if (focus) { q.focus(); q.setSelectionRange(99, 99); } let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (q.value.trim().length > 1) location.hash = '#/search?q=' + encodeURIComponent(q.value.trim()); }, 350); });
}
/** Stop the app itself, as Ctrl+C in Terminal does. */
async function shutDown() {
  if ((typeof S.dirty === 'function' && S.dirty()) || boxUnsaved() || $('.notebox')) return toast('Save or cancel what you\'re writing first.');
  if (!await sure('Shut down Casebook?', 'Everything is saved. To use it again, you start it from Terminal.', 'Shut down')) return;
  await flush(); await api('shutdown', {}); stopped(true);
}
function help() {
  const d = dialog('How Casebook works', `<ol class="steps"><li><b>Add papers</b><span class="sub">Drop PDFs anywhere in this window, or paste links and reference lists.</span></li><li><b>Select what you don't understand</b><span class="sub">Highlight it, or ask a question about it. Save the question for later or follow it now.</span></li><li><b>Follow the question</b><span class="sub">Look through your papers, or copy a message for the AI. The bar at the bottom takes you back to the line you left.</span></li><li><b>Keep books apart</b><span class="sub">Books holds textbooks and manuals, in a folder for each subject.</span></li><li><b>Save videos</b><span class="sub">Videos keeps YouTube links, by category.</span></li><li><b>Keep code</b><span class="sub">Code holds scripts, simulations and GitHub links, by category.</span></li><li><b>Keep a glossary</b><span class="sub">Select a word or abbreviation and add what it means. Select it again in any paper to see it.</span></li><li><b>Tag papers</b><span class="sub">Find them again by topic, and mark what a paper expects you to know.</span></li><li><b>Ask AI</b><span class="sub">AI prompts has ready messages to summarise, compare and check papers.</span></li><li><b>Keep what you find</b><span class="sub">Paste the AI's note, or write what you learned. Purple is the AI's words, green is yours.</span></li></ol>
    <h2 class="sec">Keys</h2><p style="margin:0;line-height:2"><kbd>/</kbd> search &nbsp; <kbd>q</kbd> ask a question &nbsp; <kbd>t</kbd> add a term &nbsp; <kbd>v</kbd> paste an AI note &nbsp; <kbd>?</kbd> this help</p>
    <h2 class="sec">Your files</h2><p style="margin:0"><code style="overflow-wrap:anywhere">${esc(S.root)}</code> <button class="btn sm" data-c>Copy</button></p><p class="sub"><a href="#/settings">Settings</a> has a backup button. Anything you delete goes to .trash inside it.</p>`);
  $('[data-c]', d).addEventListener('click', () => copy(S.root));
}
const seg = () => location.hash.slice(2).split('?')[0].split('/');
const here = () => { const [k, i] = seg(); return k === 'paper' ? { paper: i } : k === 'question' ? { question: i, paper: S.question.get(i)?.paper } : k === 'tag' ? { tag: S.tag.get(i)?.title } : {}; };
let page = null;
const termHere = () => { const s = page?.spot?.(); addTerm(s || {}); };
const askHere = () => page?.ask ? page.ask() : ask();

function firstRun() {
  const el = setMain(`<h1>Welcome to Casebook</h1><p class="lede">Read papers without losing your place. Start by adding a few.</p>
    <div class="start"><label class="drop" id="fd" style="cursor:pointer"><span><b style="color:var(--ink);font-size:17px">Drop PDFs here</b><br>as many as you like</span><span class="btn pri">Choose files</span><input type="file" multiple accept="application/pdf" hidden></label>
      <div class="card"><h3 style="margin:0">Paste links or references</h3><p class="sub">arXiv links, DOIs, BibTeX, or a reference list copied from a paper.</p><button class="btn" data-t="ref">Paste them</button></div>
      <div class="card"><h3 style="margin:0">Copy from your robotics hub</h3><p class="sub">Brings PDFs, highlights and notes. The hub isn't changed.</p><button class="btn" data-t="hub">Choose papers</button></div></div>
    <h2 class="sec">Then</h2><ol class="steps" style="max-width:640px"><li><b>Select a passage that stops you</b><span class="sub">Highlight it, or ask a question about it.</span></li><li><b>Follow the question wherever it goes</b><span class="sub">Into other papers, or a chat with an AI.</span></li><li><b>Go back with one click</b><span class="sub">You return to the exact line you left.</span></li></ol>`);
  $$('[data-t]', el).forEach(b => b.addEventListener('click', () => addPapers(route, { tab: b.dataset.t })));
  $('#fd input').addEventListener('change', e => addPapers(route, { files: [...e.target.files] }));
}
function viewDesk() {
  if (!S.papers.length) return firstRun();
  const going = S.papers.filter(p => !p.book && (p.meta.status === 'reading' || (p.place && p.meta.status !== 'read'))).sort((a, b) => String(b.place?.at || '').localeCompare(a.place?.at || '')).slice(0, 5);
  const open = S.questions.filter(q => q.status === 'open'), next = S.papers.filter(p => !p.book && p.meta.status === 'to-read' && !p.place).sort((a, b) => String(b.meta.added || '').localeCompare(a.meta.added || ''));
  const up = next.slice(0, 5);
  const where = p => [p.place && `Page ${p.place.page}${p.place.of ? ' of ' + p.place.of : ''}`, p.secs >= 60 && dur(p.secs) + ' so far', p.open && plural(p.open, 'open question')].filter(Boolean).join(' · ');
  const [now, ...others] = going;
  const asked = open.length ? `<div class="card"><h3>Open questions</h3>${questionTree(open.slice(0, 10), true)}${open.length > 10 ? `<p style="margin:8px 0 0"><a href="#/questions">See all ${open.length}</a></p>` : ''}</div>` : '';
  const begun = others.length ? `<div class="card" style="margin-bottom:12px"><h3>Also started</h3>${others.map(p => `<div class="row"><div class="grow"><a class="t" href="${paperUrl(p.id)}">${esc(p.meta.title)}</a><small>${where(p)}</small></div></div>`).join('')}</div>` : '';
  const later = up.length ? `<div class="card"><h3>Read next</h3>${up.map(p => `<div class="row"><div class="grow"><a class="t" href="${paperUrl(p.id)}">${esc(p.meta.title)}</a><small>${esc(byline(p))}</small></div>${p.first.length ? `<a class="pill weak" href="${paperUrl(p.id, 0, 0, 'first')}">${plural(p.first.length, 'prerequisite')}</a>` : ''}</div>`).join('')}</div>` : '';
  const [left, right] = asked ? [asked, begun + later] : [later, begun];  // no empty column when there are no questions
  setMain(`<h1>Home</h1>${now ? `<div class="card" style="margin-bottom:14px;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div style="flex:1 1 320px"><span class="sub">Pick up where you left off</span><h2 style="margin:2px 0 4px;font-size:20px;line-height:1.3">${esc(now.meta.title)}</h2><span class="sub">${where(now)}</span></div><a class="btn pri" href="${paperUrl(now.id)}">Continue reading</a></div>` : ''}
    ${left && right ? `<div class="two"><div>${left}</div><div>${right}</div></div>` : left || right}`);
}
const viewSearch = async p => { const q = p.get('q') || ''; if (!q) { setMain('<h1>Search</h1><p class="lede">Type in the search box to look through papers, PDFs, highlights, questions, terms, videos, code and notes.</p>'); setTimeout(() => $('#q')?.focus(), 50); return; } const r = await api('search?q=' + encodeURIComponent(q)); if (seg()[0] !== 'search') return; setMain(`<h1>Results for “${esc(q)}”</h1><p class="lede">${plural(r.length, 'result')} in your papers, highlights, questions, tags, terms, videos, code and notes.</p><div class="card">${r.map(hit).join('') || '<p class="empty">Nothing found.</p>'}</div>`); };

let shown = location.hash, turn = 0, again = false;
addEventListener('desk-back', async () => { await refresh().catch(() => {}); if (again) { again = false; route(); } });
async function route() {
  if (typeof S.dirty === 'function' && S.dirty() && location.hash !== shown) { if (!confirm('You have unsaved words on this page. Leave anyway?')) { history.replaceState(null, '', shown || '#/desk'); return; } }
  S.dirty = false; shown = location.hash; page = null; const my = ++turn;
  const [path, qs] = (location.hash || '#/desk').slice(2).split('?'), params = new URLSearchParams(qs || ''), [k, id] = path.split('/').map(decodeURIComponent);
  $('#nav').classList.remove('open'); document.body.classList.toggle('reading', k === 'paper');  // before the paper measures its space
  // what the reading clock counts
  const det = activeId(), dq = det && S.question.get(det);
  if (k === 'paper' && S.paper.has(id)) {
    const away = dq && dq.paper !== id; watch({ paper: id, ...(away ? { question: det } : {}) });
    if (away && !dq.visited.includes(id)) api('question', { id: det, visit: id }, 'PUT').then(refresh).catch(() => {});
  } else if (k === 'question' && S.question.has(id)) watch({ question: id });
  else if (k === 'tag' || k === 'note') watch({ tag: k === 'tag' ? id : 'claude-notes', ...(det ? { question: det } : {}) });
  else watch(null);
  try {
    if (k === 'paper') { const v = await viewPaper(id, params); if (my === turn) page = v; }
    else if (k === 'papers') viewPapers(params); else if (k === 'books') viewBooks(params); else if (k === 'videos') viewVideos(params); else if (k === 'questions') viewQuestions(params); else if (k === 'question') await viewQuestion(id);
    else if (k === 'tags') viewTags(); else if (k === 'glossary') viewGlossary(params); else if (k === 'tag') await viewTag(id); else if (k === 'note') await viewNote(id);
    else if (k === 'code') viewCode(params); else if (k === 'prompts' || k === 'claude') viewPrompts(); else if (k === 'stats') { await refresh(); await viewStats(); } else if (k === 'settings') viewSettings(); else if (k === 'search') await viewSearch(params); else viewDesk();
  } catch (e) { console.error(e); if (my === turn && e.stopped) { setMain('<h1>Waiting for the app</h1><p class="lede">This page opens as soon as the app is running again.</p>'); again = true; } else if (my === turn) setMain(`<h1>That didn't open</h1><p>${esc(e.message)}</p><p><a class="btn" href="#/desk">Go home</a></p>`); }
  nav(); drawTrail();
}
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); if (document.body.classList.contains('reading')) location.hash = '#/search'; else $('#q')?.focus(); } else if (e.key === '?') { e.preventDefault(); help(); } else if (e.key === 'q') { e.preventDefault(); askHere(); } else if (e.key === 't') { e.preventDefault(); termHere(); } else if (e.key === 'v') { e.preventDefault(); pasteNote(here()); }
});
addEventListener('beforeunload', e => { if (typeof S.dirty === 'function' && S.dirty()) e.preventDefault(); });
addEventListener('desk-state', () => { if (document.body.dataset.ready) { nav(); drawTrail(); } });
// PDFs dropped anywhere are added, and a missed drop never replaces the app with a file
addEventListener('dragover', e => e.preventDefault());
/** What is added while the Books page is open is a book, in the folder that is open or that it was dropped on. */
const shelfHere = on => { const [path, q] = location.hash.slice(2).split('?'), over = on?.closest?.('a.folder')?.getAttribute('href').split('?')[1]; return path === 'books' ? { book: true, folder: new URLSearchParams(over || q || '').get('folder') || '' } : {}; };
addEventListener('drop', e => { if (e.defaultPrevented) return; e.preventDefault(); if ($('dialog[open]')) return; const all = [...e.dataTransfer.files], pdf = f => /pdf$/i.test(f.type || f.name), f = all.filter(pdf);
  if (seg()[0] === 'code' && f.length < all.length) return void dropCode(all, e.target.closest?.('.vcat')?.querySelector('details[data-c]').dataset.c);
  if (f.length) addPapers(route, { files: f, ...shelfHere(e.target) }); });
$('#menu').addEventListener('click', () => $('#nav').classList.toggle('open'));
try { await refresh(); startClock(); addEventListener('hashchange', route); await route(); document.body.dataset.ready = '1'; }
catch (e) { if (e.stopped) addEventListener('desk-back', () => location.reload()); setMain(`<h1>${e.stopped ? 'Waiting for the app' : 'Casebook couldn\'t start'}</h1><p>${esc(e.message)}</p>`); }
