// Statistics from the reading clock, your questions and your tags.
import { S, api, dur, esc, paperUrl, plural, setMain, today, tagUrl } from './ui.js';
import { waiting } from './tags.js';

const shift = (day, n) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
/** Pure numbers, so they can be tested. A session on a question, or on a paper opened from one, is detour time. */
export function summarize(sessions, day) {
  const days = {}, q = {}; let paper = 0, detour = 0, other = 0;
  for (const s of sessions) {
    const k = s.question ? 'detour' : s.paper ? 'paper' : 'other', d = days[s.day] ||= { paper: 0, detour: 0, other: 0 };
    d[k] += s.secs; if (k === 'detour') { detour += s.secs; q[s.question] = (q[s.question] || 0) + s.secs; } else if (k === 'paper') paper += s.secs; else other += s.secs;
  }
  const sum = d => (days[d]?.paper || 0) + (days[d]?.detour || 0) + (days[d]?.other || 0);
  let week = 0, prev = 0; for (let i = 0; i < 7; i++) { week += sum(shift(day, -i)); prev += sum(shift(day, -7 - i)); }
  return { days, questions: q, paper, detour, other, total: paper + detour + other, today: sum(day), week, prev };
}
/** Whole weeks from Monday, the last one holding today, and how dark each day is: 0 to 4 for none, under 15, 30 and 60 minutes, and more. */
export function heat(days, day, weeks = 26) {
  const back = (new Date(day + 'T12:00Z').getUTCDay() + 6) % 7, from = shift(day, -back - 7 * (weeks - 1)), out = [];
  for (let i = 0, d = from; d <= day; d = shift(from, ++i)) { const x = days[d], secs = x ? x.paper + x.detour + x.other : 0; out.push({ d, secs, level: !secs ? 0 : secs < 900 ? 1 : secs < 1800 ? 2 : secs < 3600 ? 3 : 4 }); }
  return out;
}
function heatmap(days, t, nice) {
  const cells = heat(days, t), months = []; let last = '';
  for (let w = 0; w * 7 < cells.length; w++) { const m = cells[w * 7].d.slice(0, 7); if (m !== last && (last || cells[w * 7].d.slice(8) <= '07')) months.push(`<span style="grid-column:${w + 2}">${new Date(m + '-15T12:00').toLocaleDateString(undefined, { month: 'short' })}</span>`); last = m; }
  const on = cells.filter(c => c.secs), names = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  return `<div class="card"><h3>Reading days</h3><div class="heat" role="img" aria-label="Reading time per day over the last 26 weeks: you read on ${plural(on.length, 'day')}">${months.join('')}${names.map((n, i) => n && `<b style="grid-row:${i + 2}">${n}</b>`).join('')}${cells.map((c, i) => `<i data-l="${c.level}" style="grid-area:${i % 7 + 2}/${(i / 7 | 0) + 2}" title="${nice(c.d)}: ${c.secs ? dur(c.secs) : 'no reading'}"></i>`).join('')}</div>
    <div class="xl"><span>last 26 weeks</span><span class="key heatkey">less${[0, 1, 2, 3, 4].map((l, i) => `<i data-l="${l}" title="${['none', 'under 15 min', '15 to 30 min', '30 to 60 min', 'an hour or more'][i]}"></i>`).join('')}more</span></div></div>`;
}
export async function viewStats() {
  const { sessions } = await api('stats'), t = today(), s = summarize(sessions, t);
  const range = Array.from({ length: 30 }, (_, i) => shift(t, i - 29)), of = d => s.days[d] || { paper: 0, detour: 0, other: 0 }, max = Math.max(600, ...range.map(d => of(d).paper + of(d).detour + of(d).other));
  const read = S.papers.filter(p => !p.book && p.meta.status === 'read'), month = read.filter(p => String(p.meta.finished || '').startsWith(t.slice(0, 7))).length;
  const answered = S.questions.filter(q => q.status === 'answered'), open = S.questions.filter(q => q.status === 'open').sort((a, b) => a.created.localeCompare(b.created));
  const waits = answered.filter(q => q.closed && q.created).map(q => (Date.parse(q.closed) - Date.parse(q.created)) / 864e5).sort((a, b) => a - b), med = waits.length ? waits[waits.length >> 1] : null;
  const pages = S.papers.reduce((n, p) => n + Object.values(p.pages).filter(x => x >= 20).length, 0);
  const top = S.papers.filter(p => p.secs).sort((a, b) => b.secs - a.secs).slice(0, 8), gaps = S.tags.filter(t => waiting(t).length).sort((a, b) => waiting(b).length - waiting(a).length).slice(0, 6);
  const num = (b, l) => `<div class="card"><b>${b}</b><span>${l}</span></div>`, nice = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const slow = S.papers.flatMap(p => Object.entries(p.pages).map(([n, x]) => ({ p, n: +n, x }))).filter(x => x.x >= 120).sort((a, b) => b.x - a.x).slice(0, 6);
  setMain(`<h1>Statistics</h1><p class="lede">${s.total ? 'Only reading counts: a quick look at a paper isn\'t recorded, and the clock pauses when you stop.' : 'Nothing to count yet. Open a paper and this fills itself in.'}</p>
    <div class="nums">${num(dur(s.today), 'today')}${num(dur(s.week), `last 7 days (${dur(s.prev)} the week before)`)}${num(read.length, `paper${read.length === 1 ? '' : 's'} finished${month ? `, ${month} this month` : ''}`)}${num(pages, 'pages read (20 seconds or more each)')}${num(`${answered.length} of ${S.questions.length}`, `questions answered${med !== null ? `, usually ${med < 1 ? 'the same day' : 'in ' + plural(Math.round(med), 'day')}` : ''}`)}</div>
    <div class="two charts">${heatmap(s.days, t, nice)}<div class="card"><h3>The last 30 days</h3><div class="bars" role="img" aria-label="Active reading time per day; ${dur(range.reduce((n, d) => n + of(d).paper + of(d).detour + of(d).other, 0))} in total">${range.map(d => { const x = of(d), tot = x.paper + x.detour + x.other; return `<div class="b" title="${nice(d)}: ${dur(x.paper + x.other)} reading, ${dur(x.detour)} on detours"><i class="d" style="height:${x.detour / max * 100}%"></i><i style="height:${(x.paper + x.other) / max * 100}%"></i></div>`; }).join('')}</div>
      <div class="xl"><span>${nice(range[0])}</span><span class="key"><i style="background:var(--teal)"></i>reading<i style="background:var(--gold)"></i>detours</span><span>today · top of chart ${dur(max)}</span></div>
      ${s.total ? `<p class="sub" style="margin:10px 0 0">Detours take ${Math.round(s.detour / s.total * 100)}% of your time.</p>` : ''}</div></div>
    <div class="two even" style="margin-top:14px"><div class="card"><h3>Time per paper</h3>${top.map(p => `<div class="row"><div class="grow"><a class="t" href="${paperUrl(p.id)}">${esc(p.meta.title)}</a><div class="pbar" style="margin-top:5px"><i style="width:${p.secs / top[0].secs * 100}%"></i></div></div><span class="sub">${dur(p.secs)}</span></div>`).join('') || '<p class="sub">Open a paper and this fills itself in.</p>'}</div>
    <div><div class="card"><h3>Most common prerequisites</h3>${gaps.map(c => `<div class="row"><div class="grow"><a class="t" href="${tagUrl(c.title)}">${esc(c.title)}</a></div><span class="sub">${plural(waiting(c).length, 'unfinished paper')}</span></div>`).join('') || '<p class="sub">None right now.</p>'}</div>
      <div class="card" style="margin-top:12px"><h3>Pages that took the longest</h3>${slow.map(x => `<div class="row"><div class="grow"><a class="t" href="${paperUrl(x.p.id, x.n)}">${esc(x.p.meta.title)}, p. ${x.n}</a></div><span class="sub">${dur(x.x)}</span></div>`).join('') || '<p class="sub">Pages over 2 minutes show up here.</p>'}</div>
      <div class="card" style="margin-top:12px"><h3>Questions open the longest</h3>${open.slice(0, 5).map(q => `<div class="row"><div class="grow"><a class="t" href="#/question/${q.id}">${esc(q.title)}</a></div><span class="sub">since ${nice(q.created)}</span></div>`).join('') || '<p class="sub">No open questions.</p>'}</div></div></div>
    <p class="sub" style="margin-top:16px">When the timer starts and pauses is in <a href="#/settings">Settings</a>.</p>`);
}
