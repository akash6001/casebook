// Claude notes: the paste box, and showing a note with Claude's words and the
// person's own words clearly apart.
import { $, $$, S, api, tagPill, dialog, sure, esc, guard, ownWords, paperUrl, refresh, setMain, short, slug, toast, trash, md, wireMd, byline } from './ui.js';
import { activeId } from './trail.js';

const KIND = { paper: 'Paper note', concept: 'Topic note', detour: 'Detour note' };
export const targetUrl = on => { const [k, i] = [on.split(':')[0], on.slice(on.indexOf(':') + 1)]; return k === 'paper' ? paperUrl(i, 0, 0, 'claude') : k === 'question' ? '#/question/' + i : '#/tag/' + i; };
export const targetName = on => { const i = on.slice(on.indexOf(':') + 1); return on.startsWith('paper') ? S.paper.get(i)?.meta.title : on.startsWith('question') ? S.question.get(i)?.title : S.tag.get(i)?.title; };

export async function noteCard(el, id, { open = false, changed } = {}) {
  const n = await api('note?id=' + encodeURIComponent(id));
  el.innerHTML = `<details class="claude"${open ? ' open' : ''}><summary class="who">Claude's words<span style="color:var(--ink)">${esc(n.title)}</span><span class="sp"></span><small>${esc([KIND[n.note], n.read && 'read: ' + n.read, n.place, n.date].filter(Boolean).join(' · ')) }</small></summary>
    <div class="in">${n.note === 'paper' && n.read && n.read !== 'full text' ? `<div class="warnbox">Claude marked this as “${esc(n.read)}”, so it didn't see the whole paper.</div>` : ''}<div class="md">${md(n.claude)}</div>
    <div class="chips">${[...new Set([...n.tags, ...n.prereqs])].map(tagPill).join('')}<span style="flex:1"></span><button class="btn sm danger" data-del>Delete note</button></div></div></details><div data-own></div>`;
  wireMd(el);
  ownWords($('[data-own]', el), { title: 'In my own words', text: n.own, hint: 'Your own note on this', small: 'Add my own note', save: (v, base) => api('note', { id, own: v, base }, 'PUT') });
  $('[data-del]', el).addEventListener('click', guard(async () => { if (!await sure(`Delete “${n.title}”?`, 'Your own words in it go too. It moves to the .trash folder, so you can still get it back.', 'Delete')) return; await api('item?kind=note&id=' + encodeURIComponent(id), undefined, 'DELETE'); await refresh(); changed?.(); }));
}

export async function viewNote(id) {
  const n = S.notes.find(x => x.id === id); if (!n) throw new Error('That note isn\'t here any more.');
  const name = targetName(n.on);
  setMain(`<div class="crumb">Claude note${name ? ` on <a href="${targetUrl(n.on)}">${esc(name)}</a>` : ''}</div><div id="n" style="max-width:860px;margin-top:12px"></div>`);
  await noteCard($('#n'), id, { open: true, changed: () => location.hash = name ? targetUrl(n.on) : '#/desk' });
}

export function pasteNote({ paper = '', question = '', tag = '', text = '', done } = {}) {
  const d = dialog('Paste a Claude note', `<p class="sub" style="margin-top:0">In any Claude chat, ask for a research note, copy it, and paste it here. Its sections are put in the standard order.</p><textarea class="big mono" id="nt" placeholder="Paste the whole note" aria-label="The note"></textarea><div id="np"></div>`, `<button class="btn pri" id="ns" disabled>Save note</button>`);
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
      ${lost ? `<div class="warnbox">This paper isn't on your desk yet${m.paper ? ': ' + esc(m.paper) : ''}. Pick where to save the note, or add the paper first.</div>` : ''}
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
    if (done) done(r); else location.hash = targetUrl(r.on);
  }));
}
