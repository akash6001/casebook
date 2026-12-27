// Markdown rendering: marked + KaTeX + highlight.js, plus
//   [@key, p. 4]      a link to a paper here, at that page
//   > [!type] Title   callouts ("-" after the type folds it)
//   $inline$, $$display$$ maths, also as \(inline\) and \[display\], which some AI chats write
//   a research note's header, shown as one line and its tags
// HTML inside notes is shown as text and never runs, since notes are pasted in.
import { Marked } from './vendor/marked.esm.js';
import katex from './vendor/katex/katex.mjs';
import hljs from './vendor/hljs/highlight.min.js';
import cmake from './vendor/hljs/cmake.min.js';
import matlab from './vendor/hljs/matlab.min.js';

for (const [n, l] of [['cmake', cmake], ['matlab', matlab]]) if (!hljs.getLanguage(n)) hljs.registerLanguage(n, l);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CALLOUT_ICONS = {
  note: 'ℹ', tip: '✦', warning: '!', danger: '!', convention: '⇄', unverified: '?', verified: '✓', example: '▸', quote: '❝'
};

function tex(src, display) {
  try { return katex.renderToString(src, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, output: 'html' }).replace('<span class="katex"', () => `<span class="katex" data-tex="${esc(src.trim())}"`); }
  catch (e) { return `<code class="err">${esc(src)}</code>`; }
}

export function slug(s) { return String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

/** The tags and prerequisites a note names, in two rows. to(name) gives a tag's address, if it is in use. */
export function tagRows(tags, prereqs, to) {
  const has = new Set(prereqs.map(slug)), once = l => [...new Map(l.map(x => [slug(x), x])).values()];
  const pill = x => { const u = to?.(x); return u ? `<a class="pill" data-tag="${esc(x)}" href="${esc(u)}">${esc(x)}</a>` : `<span class="pill" data-tag="${esc(x)}">${esc(x)}</span>`; };
  const row = (label, l, kind) => l.length ? `<div class="ntrow" data-tags="${kind}"><span class="sub">${label}</span><div class="chips">${l.map(pill).join('')}</div></div>` : '';
  return row('Tags', once(tags.filter(x => !has.has(slug(x)))), 'tag') + row('Prerequisites', once(prereqs), 'first');
}

export function makeRenderer(ctx) {
  // ctx: { paper(key) -> {id, meta} | null, href(key, place), tag(name) -> address | '' }
  const m = new Marked({ gfm: true, breaks: false });

  m.use({
    extensions: [
      {
        name: 'noteHead', level: 'block',
        start(src) { const i = src.search(/^(?:(?:~{3,}|`{3,})\w*[ \t]*\n)?---[ \t]*\n(?:note|title):/m); return i < 0 ? undefined : i; },
        tokenizer(src) {
          // the whole note may still be in the fence it was copied with
          const f = /^(~{3,}|`{3,})\w*[ \t]*\n(---[ \t]*\n(?:note|title):[\s\S]*?)\n\1[ \t]*(?:\n+|$)/.exec(src), r = /^---[ \t]*\n((?:note|title):[\s\S]*?)\n---[ \t]*(?:\n+|$)/.exec(f ? f[2] + '\n' : src);
          if (!r) return;
          const head = Object.fromEntries(r[1].split('\n').map(l => /^\s*(\w+)\s*:\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(x => [x[1].toLowerCase(), x[2].replace(/^(["'])(.*)\1$/, '$2')]));
          const tok = { type: 'noteHead', raw: (f || r)[0], head, tokens: [] };
          if (f) this.lexer.blockTokens((f[2] + '\n').slice(r[0].length), tok.tokens);
          return tok;
        },
        renderer(t) {
          const h = t.head, list = v => String(v || '').replace(/^\[|\]$/g, '').split(',').map(x => x.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
          const pre = list(h.prereqs), kind = { paper: 'Paper note', concept: 'Topic note', detour: 'Detour note' }[h.note] || 'Research note';
          return `<div class="nhead"><p class="sub">${[kind, h.read && 'read: ' + h.read, h.place, h.date].filter(Boolean).map(esc).join(' · ')}</p>${tagRows(list(h.tags), pre, ctx.tag)}</div>\n${this.parser.parse(t.tokens)}`;
        }
      },
      {
        name: 'blockMath', level: 'block',
        start(src) { const i = src.search(/\$\$|^ {0,3}\\\[/m); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const r = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src) || /^ {0,3}\\\[((?:(?!\n[ \t]*\n)[\s\S])+?)\\\][ \t]*(?:\n+|$)/.exec(src);
          if (r) return { type: 'blockMath', raw: r[0], text: r[1].trim() };
        },
        renderer(t) { return `<div class="mathblock">${tex(t.text, true)}</div>\n`; }
      },
      {
        name: 'inlineMath', level: 'inline',
        start(src) { const i = src.search(/\$|\\\(/); return i < 0 ? undefined : i; },
        tokenizer(src) {
          let r = /^\$\$([^$]+?)\$\$/.exec(src);
          if (r) return { type: 'inlineMath', raw: r[0], text: r[1], display: true };
          r = /^\\\(([^\n]+?)\\\)/.exec(src);
          if (r) return { type: 'inlineMath', raw: r[0], text: r[1].trim(), display: false };
          r = /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?![0-9])/.exec(src);
          if (r) return { type: 'inlineMath', raw: r[0], text: r[1], display: false };
        },
        renderer(t) { return tex(t.text, t.display); }
      },
      {
        name: 'wikilink', level: 'inline',
        start(src) { const i = src.indexOf('[['); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const r = /^\[\[([^\]\|#\\]+)(#[^\]\|\\]*)?(?:\\?\|([^\]]+))?\]\]/.exec(src);
          if (r) return { type: 'wikilink', raw: r[0], target: r[1].trim(), anchor: r[2] || '', label: r[3] };
        },
        renderer(t) {
          const d = ctx.paper(t.target), label = esc(t.label || (d ? d.meta.title : t.target));
          return d ? `<a class="cite" href="${ctx.href(d.id, '')}">${label}</a>` : label;
        }
      },
      {
        name: 'citation', level: 'inline',
        start(src) { const i = src.indexOf('[@'); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const r = /^\[(@[^\]\n]+)\]/.exec(src);
          if (r) return { type: 'citation', raw: r[0], body: r[1] };
        },
        renderer(t) {
          const parts = t.body.split(/;\s*/).map(p => {
            const r = /^@([A-Za-z0-9_:\-]+)\s*,?\s*(.*)$/.exec(p.trim());
            if (!r) return esc(p);
            const key = r[1].split(':').pop(), loc = r[2], d = ctx.paper(key);
            const tail = loc ? ', ' + esc(loc) : '';
            if (!d) return esc(key) + tail;
            const au = d.meta.authors || [], sur = String(au[0] || d.meta.title).split(',')[0];
            const who = sur + (au.length > 2 ? ' et al.' : au.length === 2 ? ' & ' + String(au[1]).split(',')[0] : '');
            return `<a class="cite" href="${ctx.href(d.id, loc)}" title="${esc(d.meta.title)}">${esc(who)} ${esc(d.meta.year || '')}${tail}</a>`;
          });
          return `<span class="cites">(${parts.join('; ')})</span>`;
        }
      },
      {
        name: 'callout', level: 'block',
        start(src) { const i = src.search(/^ {0,3}> ?\[!/m); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const r = /^ {0,3}> ?\[!([a-zA-Z\-]+)\]([+-]?)[ \t]*(.*)\n?((?: {0,3}>.*(?:\n|$))*)/.exec(src);
          if (!r) return;
          const inner = r[4].split('\n').map(l => l.replace(/^ {0,3}> ?/, '')).join('\n');
          let title = r[3].trim(), body = inner;
          if (title.length > 90) { body = title + '\n' + inner; title = ''; }
          const tok = { type: 'callout', raw: r[0], kind: r[1].toLowerCase(), fold: r[2], title, tokens: [] };
          this.lexer.blockTokens(body, tok.tokens);
          tok.titleTokens = this.lexer.inlineTokens(tok.title || '');
          return tok;
        },
        renderer(t) {
          const k = t.kind, icon = CALLOUT_ICONS[k] || '•';
          const defaultTitle = { unverified: 'Unverified', convention: 'Convention differs between sources' }[k] || (k[0].toUpperCase() + k.slice(1));
          const title = t.title ? this.parser.parseInline(t.titleTokens) : defaultTitle;
          const body = this.parser.parse(t.tokens);
          if (t.fold) {
            return `<details class="callout ${esc(k)}"${t.fold === '+' ? ' open' : ''}><summary class="ct"><span class="ci">${icon}</span><span class="tt">${title}</span></summary><div class="cb">${body}</div></details>\n`;
          }
          return `<div class="callout ${esc(k)}"><div class="ct"><span class="ci">${icon}</span><span class="tt">${title}</span></div><div class="cb">${body}</div></div>\n`;
        }
      }
    ],
    renderer: {
      code(t) {
        const lang = (t.lang || '').trim().split(/\s+/)[0];
        let html;
        try {
          html = lang && hljs.getLanguage(lang) ? hljs.highlight(t.text, { language: lang }).value : esc(t.text);
        } catch (e) { html = esc(t.text); }
        return `<pre><code class="hljs language-${esc(lang)}">${html}</code><button class="btn sm copy" type="button">Copy</button></pre>\n`;
      },
      heading(t) {
        const text = this.parser.parseInline(t.tokens);
        const id = slug(t.text);
        return `<h${t.depth} id="${id}">${text}</h${t.depth}>\n`;
      },
      html(t) { return esc(t.text); },
      link(t) {
        const text = this.parser.parseInline(t.tokens);
        return /^(https?:|mailto:)/i.test(t.href) ? `<a href="${esc(t.href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
      },
      // pictures from the web are not loaded by themselves: a pasted note could use one to call home
      image(t) { return /^https?:/i.test(t.href) ? `<a href="${esc(t.href)}" target="_blank" rel="noopener noreferrer">[picture: ${esc(t.text || t.href)}]</a>` : `[picture: ${esc(t.text)}]`; }
    }
  });

  return function render(md) {
    return m.parse(md || '');
  };
}

