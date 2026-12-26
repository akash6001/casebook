// Videos: YouTube links worth coming back to, in categories that open and close.
import { $, S, api, dialog, esc, guard, refresh, setMain, toast, suggest } from './ui.js';
import { categories, shelf, shelfFields } from './shelf.js';

export const videoUrl = id => '#/videos?video=' + encodeURIComponent(id);
const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`; };
const watch = v => v.link + (v.start ? `&t=${v.start}s` : '');

/** Add a video, or change one. */
export function videoBox({ video = null, category = '', done } = {}) {
  const d = dialog(video ? 'Edit video' : 'Add a video', `<label class="f" for="vl" style="margin-top:0">YouTube link</label><input class="inp" id="vl" style="width:100%" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" spellcheck="false"><p class="sub" id="vs" role="status" style="margin:6px 0 0" hidden></p>
    <label class="f" for="vt">Title</label><input class="inp" id="vt" style="width:100%" maxlength="200" autocomplete="off">
    ${shelfFields('Control theory', 'What it helped with')}`, '<button class="btn pri" data-ok>Save</button>');
  const link = $('#vl', d), title = $('#vt', d), cat = $('#xc', d), note = $('#xn', d), ok = $('[data-ok]', d); suggest(cat, () => categories(S.videos));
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
  const el = setMain(`<div class="pagehead"><h1>Videos</h1><button class="btn pri" id="vadd">Add a video</button></div><p class="lede">YouTube videos worth coming back to, by category. They open on YouTube.</p>
    ${S.videos.length ? '<div id="vs1"></div>' : '<div class="card"><h3>No videos yet</h3><p class="sub" style="margin:0">Choose “Add a video” and paste a YouTube link. If the link starts at a certain moment, Casebook keeps that too.</p></div>'}`);
  $('#vadd', el).addEventListener('click', () => addVideo()); if (!S.videos.length) return;
  shelf($('#vs1', el), params.get('video') || '', {
    kind: 'video', noun: 'a video', nouns: 'video', items: () => S.videos, words: v => v.channel, add: addVideo, edit: (video, done) => videoBox({ video, done }), empty: () => viewVideos(new URLSearchParams()),
    row: v => `<a class="t" href="${esc(watch(v))}" target="_blank" rel="noopener noreferrer">${esc(v.title)}</a><small>${[v.channel && esc(v.channel), v.playlist && 'playlist', v.start && 'starts at ' + clock(v.start)].filter(Boolean).join(' · ')}</small>`,
  });
}
