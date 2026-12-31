// AI notes: the paste box, and showing a note with the AI's words and the
// person's own words clearly apart.
import { $, $$, S, api, tagUrl, dialog, sure, esc, guard, ownWords, paperUrl, refresh, setMain, short, slug, toast, today, trash, md, wireMd, byline } from './ui.js';
import { tagRows } from './md.js';
import { activeId } from './trail.js';
import { addFollowUp } from './qbox.js';

const KIND = { paper: 'Paper note', concept: 'Topic note', detour: 'Detour note' };
export const targetUrl = on => { const [k, i] = [on.split(':')[0], on.slice(on.indexOf(':') + 1)]; return k === 'paper' ? paperUrl(i, 0, 0, 'ai') : k === 'question' ? '#/question/' + i : '#/tag/' + i; };
export const targetName = on => { const i = on.slice(on.indexOf(':') + 1); return on.startsWith('paper') ? S.paper.get(i)?.meta.title : on.startsWith('question') ? S.question.get(i)?.title : S.tag.get(i)?.title; };

/** Turn each #tag in a note's text into a label. Not in code, links or quotes, and not #1 or a colour like #1c6b48. */
function hashTags(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) if (w.currentNode.data.includes('#') && !w.currentNode.parentElement.closest('a,button,code,pre,blockquote,.katex,.nhead')) l.push(w.currentNode);
  for (const n of l) n.replaceWith(...n.data.split(/(?<![^\s([,;])(#[\p{L}\d][\p{L}\d_-]*)/u).map((s, i) => {
    const t = s.slice(1).replace(/[-_]+$/, ''); if (!(i % 2) || !/[a-z]/i.test(t) || /^(?=.*\d)([\da-f]{3}|[\da-f]{6})$/i.test(t)) return s;
    const x = document.createElement('span'); x.dataset.tag = t.replace(/_/g, ' '); x.dataset.hash = ''; x.textContent = s; return x;
  }));
}
/**
 * Let the tags a note names be put on its paper: a button for each one the paper lacks, and one for all in a header.
 * el holds one or more tagRows(), and may have #tags in its text.
 */
export function addTags(el, key) {
  $$('.md', el).forEach(hashTags); const groups = [...new Set($$('[data-tags]', el).map(r => r.parentElement))];
  const draw = () => {
    const m = S.paper.get(key)?.meta; if (!m) return; const on = { tag: new Set(m.tags.map(slug)), first: new Set(m.prereqs.map(slug)) };
    const label = (x, kind, add) => {
      const t = x.dataset.tag, as = kind === 'first' ? 'prerequisite' : 'tag', have = on[kind].has(slug(t)), n = document.createElement(have ? 'a' : 'button'); n.className = `pill ${have ? 'has' : 'add'}`; Object.assign(n.dataset, x.dataset); n.textContent = x.textContent;
      if (have) { n.href = tagUrl(t); n.title = `Already a ${as} of this paper`; } else { n.type = 'button'; n.title = `Add as a ${as}`; n.setAttribute('aria-label', `Add ${t} as a ${as}`); n.addEventListener('click', add); }
      x.replaceWith(n); return have;
    };
    $$('[data-hash]', el).forEach((x, i) => label(x, 'tag', () => put([[x.dataset.tag, false]], () => $$('[data-hash]', el)[i])));
    for (const g of groups) {
      const left = [], next = () => $('.pill.add', g) || $('.pill.has', g);
      for (const r of $$('[data-tags]', g)) for (const x of $$('[data-tag]', r)) {
        const one = [x.dataset.tag, r.dataset.tags === 'first']; if (!/[a-z0-9]/i.test(one[0])) continue;  // the app can't use it as a tag
        if (!label(x, r.dataset.tags, () => put([one], next))) left.push(one);
      }
      $('[data-all]', g)?.remove();
      if (left.length > 1) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.dataset.all = ''; b.textContent = `Add all ${left.length} to this paper`; b.addEventListener('click', () => put(left, next)); $$('[data-tags]', g).pop().after(b); }
    }
  };
  let busy = false;
  const put = guard(async (l, next) => {
    if (busy) return; busy = true;
    try { for (const [name, first] of l) await api('tag/papers', { name, keys: [key], first }); } finally { busy = false; await refresh(); if (el.isConnected) { draw(); next()?.focus({ preventScroll: true }); } }
    toast(l.length > 1 ? `Added ${l.length} tags` : `Added “${l[0][0]}”`);
  });
  draw();
}

/** The questions a note leaves open, each with a button that adds it: as a follow-up of the note's question, or on its paper. */
function openQuestions(el, on, asked) {
  const k = on.split(':')[0], id = on.slice(k.length + 1), has = k === 'question' ? S.question.has(id) : k === 'paper' && S.paper.has(id), h = has && $$('.md > :is(h1,h2,h3,h4)', el).find(x => /^open questions:?$/i.test(x.textContent.trim())); if (!h) return;
  const l = []; for (let n = h.nextElementSibling; n && !/^H[1-4]$/.test(n.tagName); n = n.nextElementSibling) l.push(...(/^[UO]L$/.test(n.tagName) ? n.children : n.tagName === 'P' ? [n] : []));
  const words = x => { const c = x.cloneNode(true); $$('ul,ol', c).forEach(y => y.replaceWith('')); $$('.katex', c).forEach(m => m.replaceWith(`$${m.dataset.tex || m.textContent}$`)); return c.textContent.replace(/\s+/g, ' ').replace(/\s*\(general knowledge\)\.?$/i, '').trim(); };
  const same = s => s.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim(), rows = l.map(x => ({ x, title: words(x) })).filter(r => same(r.title) && !/^(none|n a|nothing)( .{0,20})?$/.test(same(r.title)));
  const there = t => S.questions.find(q => same(q.title) === same(t) && (k === 'paper' ? q.paper === id : q.parent === id || q.id === id));
  const draw = () => {
    $$('[data-ask]', el).forEach(b => b.replaceWith(''));
    for (const r of rows) {
      const q = there(r.title), b = r.b = document.createElement(q ? 'a' : 'button'), sub = $('ul,ol', r.x); b.dataset.ask = 'one'; b.className = 'pill ' + (q ? 'has' : 'add');
      if (q) { b.href = '#/question/' + q.id; b.textContent = 'Added'; b.setAttribute('aria-label', 'Added. Open it: ' + r.title); }
      else { b.type = 'button'; b.textContent = k === 'paper' ? 'Add question' : 'Add follow-up'; b.setAttribute('aria-label', `${b.textContent}: ${r.title}`); b.addEventListener('click', () => put([r])); }
      if (sub) sub.before(b); else r.x.append(b);
    }
    const left = rows.filter(r => !there(r.title)); if (left.length < 2) return;
    const b = document.createElement('button'), last = rows.at(-1).x; b.type = 'button'; b.className = 'btn sm'; b.dataset.ask = 'all'; b.textContent = `Add all ${left.length}`; b.addEventListener('click', () => put(left)); (last.closest('ul,ol') || last).after(b);
  };
  let busy = false;
  const put = guard(async some => {
    if (busy) return; busy = true;
    try { for (const r of some) if (k === 'paper') await api('question', { title: r.title, paper: id, date: today() }); else await addFollowUp(S.question.get(id), r.title); }
    finally { busy = false; await refresh(); if (el.isConnected) { draw(); some[0].b.focus({ preventScroll: true }); } }
    asked?.(); toast(some.length > 1 ? `Added ${some.length} questions` : k === 'paper' ? 'Question added' : 'Follow-up added');
  });
  draw();
}

export async function noteCard(el, id, { open = false, changed, asked } = {}) {
  const n = await api('note?id=' + encodeURIComponent(id));
  el.innerHTML = `<details class="claude"${open ? ' open' : ''}><summary class="who">Written by AI<span style="color:var(--ink)">${esc(n.title)}</span><span class="sp"></span><small>${esc([KIND[n.note], n.read && 'read: ' + n.read, n.place, n.date].filter(Boolean).join(' · ')) }</small></summary>
    <div class="in">${n.note === 'paper' && n.read && n.read !== 'full text' ? `<div class="warnbox">The AI marked this as “${esc(n.read)}”, so it didn't see the whole paper.</div>` : ''}<div class="md">${md(n.claude)}</div>
    <div class="ntags">${tagRows(n.tags, n.prereqs, tagUrl)}</div><div class="chips"><span style="flex:1"></span><button class="btn sm danger" data-del>Delete note</button></div></div></details><div data-own></div>`;
  wireMd(el); openQuestions($('.in', el), n.on, asked); if (n.on.startsWith('paper:')) addTags($('.ntags', el), n.on.slice(6));
  ownWords($('[data-own]', el), { at: 'note:' + id, title: 'In my own words', text: n.own, hint: 'Your own note on this', small: 'Add my own note', save: (v, base) => api('note', { id, own: v, base }, 'PUT') });
  $('[data-del]', el).addEventListener('click', guard(async () => { if (!await sure(`Delete “${n.title}”?`, 'Your own words in it go too. You can still get it back from the .trash folder.', 'Delete')) return; await api('item?kind=note&id=' + encodeURIComponent(id), undefined, 'DELETE'); await refresh(); toast('Deleted'); changed?.(); }));
}

export async function viewNote(id) {
  const n = S.notes.find(x => x.id === id); if (!n) throw new Error('That note isn\'t here any more.');
  const name = targetName(n.on);
  setMain(`<div class="crumb">AI note${name ? ` on <a href="${targetUrl(n.on)}">${esc(name)}</a>` : ''}</div><div id="n" style="max-width:860px;margin-top:12px"></div>`);
  await noteCard($('#n'), id, { open: true, changed: () => location.hash = name ? targetUrl(n.on) : '#/home' });
}

export function pasteNote({ paper = '', question = '', tag = '', text = '', done } = {}) {
  const d = dialog('Paste an AI note', `<p class="sub" style="margin-top:0">In any AI chat, ask for a research note, copy it, and paste it here. Its sections are put in the standard order.</p><textarea class="big mono" id="nt" placeholder="Paste the whole note" aria-label="The note"></textarea><div id="np"></div>`, `<button class="btn pri" id="ns" disabled>Save note</button>`);
  const ta = $('#nt', d); ta.value = text; ta.focus();
  let parsed = null, seq = 0;
  const check = guard(async () => {
    const my = ++seq, box = $('#np', d); parsed = null; $('#ns', d).disabled = true;
    if (!ta.value.trim()) { box.innerHTML = ''; return; }
    let r; try { r = await api('note-check', { text: ta.value, question: question || activeId(), paper }); } catch (e) { if (my === seq) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    if (my !== seq || !box.isConnected) return; parsed = r;
    const m = r.meta, c = [];
    const add = (v, label) => { if (!c.some(x => x[0] === v)) c.push([v, label]); };
    const P = k => add('paper:' + k, `Paper: ${short(S.paper.get(k).meta.title, 80)}`), Q = i => add('question:' + i, `Question: ${short(S.question.get(i).title, 80)}`);
    const newQ = () => add('question:', `New question: ${short(m.title, 70)}${r.match.paper ? ', on ' + short(S.paper.get(r.match.paper).meta.title, 40) : ''}`);
    const T = n => add('tag:' + n, `Tag: ${S.tag.get(slug(n))?.title || n.toLowerCase() + ' (new)'}`);
    // best guess first: where the person is, then what the note says it is
    if (question) Q(question); if (tag) T(tag);
    if (m.note === 'paper') { if (r.match.paper) P(r.match.paper); } else if (m.note === 'detour') { if (r.match.question) Q(r.match.question); newQ(); } else T(m.title);
    if (paper) P(paper); if (r.match.paper) P(r.match.paper); newQ(); T(m.title);
    S.papers.forEach(p => P(p.id)); S.questions.filter(q => q.status === 'open').forEach(q => Q(q.id)); S.tags.forEach(x => { if (!c.some(y => y[0].startsWith('tag:') && slug(y[0].slice(4)) === x.id)) T(x.title); });
    const lost = m.note === 'paper' && !r.match.paper && !paper;
    box.innerHTML = `${r.warnings.length ? `<div class="warnbox"><ul>${r.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
      ${r.missing.length ? `<p class="sub" style="margin:12px 0 0">Not in this note: ${esc(r.missing.join(', '))}. You can save it as it is.</p>` : ''}
      ${lost ? `<div class="warnbox">This paper isn't in Casebook yet${m.paper ? ': ' + esc(m.paper) : ''}. Pick where to save the note, or add the paper first.</div>` : ''}
      <p style="margin:12px 0 0"><b>${esc(KIND[m.note])}:</b> ${esc(m.title)}</p>
      <label class="f" for="nw">Save it under</label><select class="inp" id="nw" style="width:100%">${lost ? '<option value="">Choose…</option>' : ''}${c.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>
      ${m.tags.length || m.prereqs.length ? `<label class="chk" style="margin-top:12px" id="nal"><input type="checkbox" id="na" checked> <span>Add its tags too: ${esc([...m.tags, ...m.prereqs.map(t => t + ' (prerequisite)')].join(', '))}</span></label>` : ''}
      <details style="margin-top:12px"><summary class="sub" style="cursor:pointer">Preview</summary><div class="md">${md(r.body || '(empty)')}</div></details>`;
    const sync = () => { const v = $('#nw', d).value; $('#ns', d).disabled = !v; if ($('#nal', d)) $('#nal', d).hidden = v.startsWith('tag'); };
    $('#nw', d).addEventListener('change', sync); sync();
  });
  let t; ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(check, 250); }); if (text) check();
  $('#ns', d).addEventListener('click', guard(async () => {
    const v = $('#nw', d).value, k = v.split(':')[0], id = v.slice(k.length + 1), inside = question || activeId();
    const r = await api('note', { text: ta.value, target: k, id, addTags: $('#na', d)?.checked ?? true, paper: parsed.match.paper || paper, parent: k === 'question' && !id ? inside : '' });
    await refresh(); d.close(); toast(r.duplicate ? 'You already saved this note there.' : 'Saved');
    const to = targetUrl(r.on); if (done) done(r); else if (location.hash === to) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = to;  // its page may be open already
  }));
}
