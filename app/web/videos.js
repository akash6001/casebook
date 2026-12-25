// Videos: YouTube links worth coming back to, in categories that open and close.
import { $, $$, S, ICON, api, askText, dialog, esc, guard, menu, plural, refresh, setMain, short, sure, toast } from './ui.js';

const NONE = '';
export const videoUrl = id => '#/videos?video=' + encodeURIComponent(id);
const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`; };
const watch = v => v.link + (v.start ? `&t=${v.start}s` : '');
const categories = () => [...new Set(S.videos.map(v => v.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
// which categories the person closed, remembered on this computer
const shut = () => { try { return new Set(JSON.parse(localStorage.getItem('pd.videos.shut') || '[]')); } catch { return new Set(); } };

/** Add a video, or change one. */
export function videoBox({ video = null, category = '', done } = {}) {
  const d = dialog(video ? 'Edit video' : 'Add a video', `<label class="f" for="vl" style="margin-top:0">YouTube link</label><input class="inp" id="vl" style="width:100%" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" spellcheck="false"><p class="sub" id="vs" role="status" style="margin:6px 0 0" hidden></p>
    <label class="f" for="vt">Title</label><input class="inp" id="vt" style="width:100%" maxlength="200" autocomplete="off">
    <label class="f" for="vc">Category <span class="sub">(optional)</span></label><input class="inp" id="vc" style="width:100%" list="vcl" maxlength="60" placeholder="e.g. Control theory" autocomplete="off"><datalist id="vcl">${categories().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <label class="f" for="vn">Note <span class="sub">(optional)</span></label><textarea class="big" id="vn" style="min-height:76px" placeholder="What it helped with"></textarea>`, '<button class="btn pri" data-ok>Save</button>');
  const link = $('#vl', d), title = $('#vt', d), cat = $('#vc', d), note = $('#vn', d), ok = $('[data-ok]', d);
  let found = null, filled = '', turn = 0, timer;
  if (video) { link.value = watch(video); title.value = video.title; cat.value = video.category; note.value = video.text; found = { channel: video.channel }; } else cat.value = category;
  const say = (html, bad) => { const s = $('#vs', d); s.hidden = !html; s.className = bad ? 'err' : 'sub'; s.innerHTML = html; };
  const ready = () => { ok.disabled = !link.value.trim() || !title.value.trim() || !found; };
  const look = async () => {
    const my = ++turn, t = link.value.trim(); found = null; ready(); if (!t) return say('');
    say('Looking it up…');
    let r; try { r = await api('video-check?link=' + encodeURIComponent(t)); } catch (e) { if (my === turn) say(esc(e.message), true); return; }
    if (my !== turn || !d.isConnected) return;
    const have = S.videos.find(v => v.id === r.have && v.id !== video?.id);
    if (have) return say(`You already have this one${have.category ? ' in ' + esc(have.category) : ''}. <a href="${videoUrl(have.id)}">Show it</a>`);
    found = r; if (r.title && (!title.value.trim() || title.value === filled)) title.value = filled = r.title;
    say(r.title ? esc([r.channel && 'By ' + r.channel, r.start && 'starts at ' + clock(r.start)].filter(Boolean).join(', ')) : 'YouTube didn\'t give a title, so type one.'); ready();
  };
  link.addEventListener('input', () => { found = null; ready(); clearTimeout(timer); timer = setTimeout(look, 350); }); title.addEventListener('input', ready); ready();
  const save = guard(async () => {
    if (ok.disabled) return; ok.disabled = true;
    const b = { link: link.value, title: title.value, channel: found.channel || '', category: cat.value, text: note.value };
    let r; try { r = await api('video', video ? { ...b, id: video.id } : b, video ? 'PUT' : 'POST'); } catch (e) { ready(); throw e; }
    await refresh(); d.close(); toast(video ? 'Saved' : 'Video added'); done?.(r.id);
  });
  ok.addEventListener('click', save);
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.target !== note || e.ctrlKey || e.metaKey) && e.target.matches('input,textarea')) { e.preventDefault(); save(); } });
  (video ? title : link).focus();
}
/** Add from anywhere, then show it on the Videos page. */
export const addVideo = (category = '') => videoBox({ category, done: id => { if (location.hash.startsWith('#/videos')) viewVideos(new URLSearchParams({ video: id })); else location.hash = videoUrl(id); } });

export function viewVideos(params) {
  let show = params.get('video') || '';
  const again = () => viewVideos(new URLSearchParams());
  const el = setMain(`<div class="pagehead"><h1>Videos</h1><button class="btn pri" id="vadd">Add a video</button></div><p class="lede">YouTube videos worth coming back to, by category. They open on YouTube.</p>
    ${S.videos.length ? '<div class="libbar"><input id="vq" type="search" placeholder="Find a video" aria-label="Find a video"><span class="sub" id="vk"></span></div><div id="vg"></div>'
    : '<div class="card"><h3>No videos yet</h3><p class="sub" style="margin:0">Choose “Add a video” and paste a YouTube link. If the link starts at a certain moment, Casebook keeps that too.</p></div>'}`);
  $('#vadd').addEventListener('click', () => addVideo()); if (!S.videos.length) return;
  const row = v => `<div class="row" id="video-${esc(v.id)}"><div class="grow"><a class="t" href="${esc(watch(v))}" target="_blank" rel="noopener noreferrer">${esc(v.title)}</a><small>${[v.channel && esc(v.channel), v.playlist && 'playlist', v.start && 'starts at ' + clock(v.start)].filter(Boolean).join(' · ')}</small>${v.text ? `<p class="vnote">${esc(v.text)}</p>` : ''}</div>${menu(ICON.more, `<button data-ed="${esc(v.id)}">Edit</button><button data-rm="${esc(v.id)}" class="danger">Delete</button>`, 'right')}</div>`;
  const draw = () => {
    const words = $('#vq').value.toLowerCase().split(/\s+/).filter(Boolean), l = S.videos.filter(v => words.every(w => `${v.title} ${v.channel} ${v.category} ${v.text}`.toLowerCase().includes(w))), closed = shut(), target = S.videos.find(v => v.id === show);
    $('#vk').textContent = words.length ? `${l.length} of ${S.videos.length}` : plural(l.length, 'video');
    $('#vg').innerHTML = [...categories(), NONE].map((c, i) => { const mine = l.filter(v => v.category === c); if (!mine.length) return '';
      const open = words.length || target?.category === c || !closed.has(c);
      return `<section class="vcat"><details data-c="${esc(c)}"${open ? ' open' : ''}><summary><b>${c ? esc(c) : 'No category'}</b><span class="sub">${mine.length}</span></summary><div class="card">${mine.map(row).join('')}</div></details>${c ? menu(ICON.more, `<button data-cadd="${i}">Add a video here</button><button data-crn="${i}">Rename</button><button data-crm="${i}" class="danger">Remove category</button>`, 'right') : ''}</section>`; }).join('') || '<p class="sub">No video matches.</p>';
    const names = categories(), on = (k, f) => $$(`[data-${k}]`, el).forEach(b => b.addEventListener('click', guard(() => f(b.dataset[k]))));
    $$('.vcat > details.menu summary', el).forEach(s => s.setAttribute('aria-label', 'More for ' + $('summary b', s.closest('.vcat')).textContent)); $$('.row details.menu summary', el).forEach(s => s.setAttribute('aria-label', 'More for ' + $('.t', s.closest('.row')).textContent));
    $$('.vcat > details[data-c]', el).forEach(x => $('summary', x).addEventListener('click', () => { if ($('#vq').value.trim()) return; const s = shut(); x.open ? s.add(x.dataset.c) : s.delete(x.dataset.c); localStorage.setItem('pd.videos.shut', JSON.stringify([...s])); }));
    on('ed', id => videoBox({ video: S.videos.find(v => v.id === id), done: draw }));
    on('rm', async id => { const v = S.videos.find(x => x.id === id); if (!await sure(`Delete “${short(v.title, 60)}”?`, 'You can still get it back from the .trash folder.', 'Delete')) return; await api('item?kind=video&id=' + encodeURIComponent(id), undefined, 'DELETE'); await refresh(); toast('Video deleted'); S.videos.length ? draw() : again(); });
    on('cadd', i => addVideo(names[i]));
    on('crn', async i => {
      const from = names[i], to = (await askText(`Rename “${from}”`, from, 'Rename'))?.replace(/\s+/g, ' '); if (!to || to === from) return;
      const other = names.find(c => c !== from && c.toLowerCase() === to.toLowerCase()); if (other && !await sure(`Merge into “${other}”?`, `The videos in “${from}” move to it.`, 'Merge')) return;
      await api('video/category', { from, to }); await refresh(); draw();
    });
    on('crm', async i => { const from = names[i], n = S.videos.filter(v => v.category === from).length; if (!await sure(`Remove “${from}”?`, `${plural(n, 'video')} in it will stay, without a category.`, 'Remove')) return; await api('video/category', { from, to: '' }); await refresh(); toast('Category removed'); draw(); });
    const at = show && document.getElementById('video-' + show); show = ''; if (at) { at.classList.add('here'); at.scrollIntoView({ block: 'center' }); }
  };
  $('#vq').addEventListener('input', draw); draw();
}
