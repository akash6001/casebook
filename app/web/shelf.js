// What Videos and Code share: entries in categories that open and close.
import { $, $$, S, ICON, api, askText, esc, guard, menu, plural, refresh, short, sure, toast } from './ui.js';

export const categories = items => [...new Set(items.map(x => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
/** The category and note fields of the box for one entry. */
export const shelfFields = (items, eg, note) => `<label class="f" for="xc">Category <span class="sub">(optional)</span></label><input class="inp" id="xc" style="width:100%" list="xcl" maxlength="60" placeholder="e.g. ${eg}" autocomplete="off"><datalist id="xcl">${categories(items).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <label class="f" for="xn">Note <span class="sub">(optional)</span></label><textarea class="big" id="xn" style="min-height:76px" placeholder="${note}"></textarea>`;

/**
 * Draw the entries. `o` has: kind (its name in the app's files), noun and nouns (its name on screen), items(), words(item) to search,
 * row(item) and wired(row element, item), extra(item) for its menu, add(category), edit(item, done), empty() when the last one is deleted.
 */
export function shelf(el, show, o) {
  const id = x => `${o.kind}-${x.id}`, key = `pd.${o.kind === 'video' ? 'videos' : o.kind}.shut`;
  const shut = () => { try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); } };  // remembered on this computer
  el.innerHTML = `<div class="libbar"><input id="vq" type="search" placeholder="Find ${o.noun}" aria-label="Find ${o.noun}"><span class="sub" id="vk"></span></div><div id="vg"></div>`;
  const row = x => `<div class="row" id="${esc(id(x))}" data-id="${esc(x.id)}"><div class="grow">${o.row(x)}${x.text ? `<p class="vnote">${esc(x.text)}</p>` : ''}</div>${menu(ICON.more, `${o.extra?.(x) || ''}<button data-ed="${esc(x.id)}">Edit</button><button data-rm="${esc(x.id)}" class="danger">Delete</button>`, 'right')}</div>`;
  const draw = () => {
    const all = o.items(), names = categories(all), words = $('#vq').value.toLowerCase().split(/\s+/).filter(Boolean), l = all.filter(x => words.every(w => `${x.title} ${x.category} ${x.text} ${o.words(x)}`.toLowerCase().includes(w))), closed = shut(), target = all.find(x => x.id === show);
    $('#vk').textContent = words.length ? `${l.length} of ${all.length}` : plural(l.length, o.nouns);
    $('#vg').innerHTML = [...names, ''].map((c, i) => { const mine = l.filter(x => x.category === c); if (!mine.length) return '';
      const open = words.length || target?.category === c || !closed.has(c);
      return `<section class="vcat"><details data-c="${esc(c)}"${open ? ' open' : ''}><summary><b>${c ? esc(c) : 'No category'}</b><span class="sub">${mine.length}</span></summary><div class="card">${mine.map(row).join('')}</div></details>${c ? menu(ICON.more, `<button data-cadd="${i}">Add ${o.noun} here</button><button data-crn="${i}">Rename</button><button data-crm="${i}" class="danger">Remove category</button>`, 'right') : ''}</section>`; }).join('') || `<p class="sub">Nothing matches.</p>`;
    const on = (k, f) => $$(`[data-${k}]`, el).forEach(b => b.addEventListener('click', guard(() => f(b.dataset[k])))), get = i => o.items().find(x => x.id === i);
    $$('.row[data-id]', el).forEach(r => { $('details.menu summary', r).setAttribute('aria-label', 'More for ' + get(r.dataset.id).title); o.wired?.(r, get(r.dataset.id)); });
    $$('.vcat > details.menu summary', el).forEach(s => s.setAttribute('aria-label', 'More for ' + $('summary b', s.closest('.vcat')).textContent));
    $$('.vcat > details[data-c]', el).forEach(x => $('summary', x).addEventListener('click', () => { if ($('#vq').value.trim()) return; const s = shut(); x.open ? s.add(x.dataset.c) : s.delete(x.dataset.c); localStorage.setItem(key, JSON.stringify([...s])); }));
    on('ed', i => o.edit(get(i), draw));
    on('rm', async i => { const x = get(i); if (!await sure(`Delete “${short(x.title, 60)}”?`, 'You can still get it back from the .trash folder.', 'Delete')) return; await api(`item?kind=${o.kind}&id=${encodeURIComponent(i)}`, undefined, 'DELETE'); await refresh(); toast('Deleted'); o.items().length ? draw() : o.empty(); });
    on('cadd', i => o.add(names[i]));
    on('crn', async i => {
      const from = names[i], to = (await askText(`Rename “${from}”`, from, 'Rename'))?.replace(/\s+/g, ' '); if (!to || to === from) return;
      const other = names.find(c => c !== from && c.toLowerCase() === to.toLowerCase()); if (other && !await sure(`Merge into “${other}”?`, `Everything in “${from}” moves to it.`, 'Merge')) return;
      await api(o.kind + '/category', { from, to }); await refresh(); draw();
    });
    on('crm', async i => { const from = names[i], n = all.filter(x => x.category === from).length; if (!await sure(`Remove “${from}”?`, `${plural(n, o.nouns)} in it will stay, without a category.`, 'Remove')) return; await api(o.kind + '/category', { from, to: '' }); await refresh(); toast('Category removed'); draw(); });
    const at = show && document.getElementById(`${o.kind}-${show}`); show = ''; if (at) { at.classList.add('here'); at.scrollIntoView({ block: 'center' }); }
  };
  $('#vq').addEventListener('input', draw); draw();
  return { draw };
}
