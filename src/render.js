import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';
import katex from 'katex';
import * as yaml from 'js-yaml';

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });
md.use(footnote);
const esc = md.utils.escapeHtml;

md.inline.ruler.after('escape', 'math', (s, silent) => {
  if (s.src[s.pos] !== '$') return false;
  const dbl = s.src[s.pos + 1] === '$', open = s.pos + (dbl ? 2 : 1);
  if (!dbl && /\s/.test(s.src[open] || ' ')) return false;
  let end = open;
  while ((end = s.src.indexOf(dbl ? '$$' : '$', end)) !== -1 && s.src[end - 1] === '\\') end++;
  if (end === -1 || end === open || end >= s.posMax) return false;
  // "$5 and $10" is money, not maths
  if (!dbl && (/\s/.test(s.src[end - 1]) || /\d/.test(s.src[end + 1] || ''))) return false;
  if (!silent) { const t = s.push('math', '', 0); t.content = s.src.slice(open, end); t.meta = { block: dbl }; }
  s.pos = end + (dbl ? 2 : 1);
  return true;
});
md.block.ruler.before('fence', 'mathblock', (s, start, end, silent) => {
  const line = n => s.src.slice(s.bMarks[n] + s.tShift[n], s.eMarks[n]);
  if (line(start).trim() !== '$$') return false;
  let n = start + 1;
  while (n < end && line(n).trim() !== '$$') n++;
  if (n >= end) return false;
  if (silent) return true;
  const t = s.push('math', '', 0);
  t.block = true; t.meta = { block: true }; t.map = [start, n + 1];
  t.content = s.getLines(start + 1, n, s.blkIndent, false);
  s.line = n + 1;
  return true;
}, { alt: ['paragraph', 'blockquote', 'list'] });
md.renderer.rules.math = (t, i) => `<${t[i].meta.block ? 'div' : 'span'} class="math"${t[i].map ? ` data-line="${t[i].map[0]}"` : ''} data-tex="${encodeURIComponent(t[i].content)}"></${t[i].meta.block ? 'div' : 'span'}>`;

md.core.ruler.push('lines', s => {
  s.tokens.forEach((t, i) => {
    if (t.map && t.nesting >= 0 && t.type !== 'inline') t.attrSet('data-line', String(t.map[0]));
    if (t.type === 'inline' && s.tokens[i - 1]?.type === 'paragraph_open' && s.tokens[i - 2]?.type === 'list_item_open') {
      const m = /^\[([ xX])\]\s/.exec(t.content), c = t.children[0];
      if (m && c?.type === 'text') {
        c.content = c.content.replace(/^\[[ xX]\]\s?/, '');
        s.tokens[i - 2].attrJoin('class', 'task');
        s.tokens[i - 2].attrSet('data-done', m[1] === ' ' ? '0' : '1');
      }
    }
  });
});
md.renderer.rules.fence = (toks, i) => {
  const t = toks[i], lang = (t.info.trim().split(/\s+/)[0] || '').toLowerCase(), line = `data-line="${t.map[0]}"`;
  if (lang === 'mermaid') return `<div class="mermaid" ${line} data-src="${encodeURIComponent(t.content)}"></div>`;
  let body = esc(t.content);
  if (hljs.getLanguage(lang)) try { body = hljs.highlight(t.content, { language: lang }).value; } catch {}
  return `<pre ${line} data-lang="${esc(lang)}"><code>${body}</code></pre>`;
};

DOMPurify.addHook('uponSanitizeAttribute', (_n, d) => {
  if (d.attrName === 'style') { const m = /text-align:\s*(left|right|center)/.exec(d.attrValue); if (m) d.attrValue = m[0]; else d.keepAttr = false; }
});
const PURE = { FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'dialog'], ADD_ATTR: ['align'], RETURN_DOM_FRAGMENT: true };

export function splitFront(src) {
  const m = /^---\n([\s\S]*?)\n(?:---|\.\.\.)(?:\n|$)/.exec(src);
  if (!m) return { front: null, body: src };
  let front = null;
  try { front = yaml.load(m[1], { schema: yaml.JSON_SCHEMA }); } catch {}
  if (!front || typeof front !== 'object' || Array.isArray(front)) return { front: null, body: src };
  return { front, body: m[0].replace(/[^\n]/g, '') + src.slice(m[0].length) };
}

const slug = s => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section';
const show = v => Array.isArray(v) ? v.map(show).join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

let mermaid, mermaidKey = '';
const drawn = new Map(); let seq = 0;

export function resolveLocal(href, docPath) {
  if (!href || /^(https?|data|mailto|foolscap):/i.test(href) || href.startsWith('#')) return null;
  let h = href.replace(/[?#].*$/, '');
  try { h = decodeURIComponent(h); } catch {}
  h = h.replace(/^file:\/\/\/?(?=[A-Za-z]:)/, '').replace(/^file:\/\//, '').replace(/\\/g, '/');
  if (/^([A-Za-z]:)?\//.test(h)) return h;
  if (!docPath) return null;
  const parts = docPath.replace(/\\/g, '/').split('/').slice(0, -1);
  for (const p of h.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
}

export function render(src, target, { docPath, colors, onToggle }) {
  const { front, body } = splitFront(src);
  const frag = DOMPurify.sanitize(md.render(body), PURE);

  // Prefix ids so a heading called "Edit" can't collide with the app's own elements.
  frag.querySelectorAll('[id]').forEach(e => { e.id = 'd-' + e.id; });
  const used = new Map(), heads = [];
  frag.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => {
    let id = slug(h.textContent); const n = used.get(id) || 0; used.set(id, n + 1); if (n) id += '-' + n;
    h.id = 'd-' + id; heads.push({ id: 'd-' + id, level: +h.tagName[1], text: h.textContent, el: h });
  });
  frag.querySelectorAll('li.task').forEach(li => {
    const c = el('input'); c.type = 'checkbox'; c.checked = li.dataset.done === '1';
    c.setAttribute('aria-label', li.textContent.trim().slice(0, 80));
    if (c.checked) c.setAttribute('checked', '');
    c.onchange = () => onToggle?.(+li.dataset.line);
    const p = li.firstElementChild?.tagName === 'P' ? li.firstElementChild : li;
    p.prepend(c);
  });
  frag.querySelectorAll('blockquote').forEach(q => {
    const p = q.querySelector(':scope > p'), t = p?.firstChild;
    const m = t?.nodeType === 3 && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?/i.exec(t.data);
    if (!m) return;
    t.data = t.data.slice(m[0].length);
    if (p.firstChild === t && !t.data && p.childNodes[1]?.tagName === 'BR') p.childNodes[1].remove();
    const k = m[1].toLowerCase(), d = el('div', 'callout ' + k);
    d.dataset.line = q.dataset.line;
    d.append(el('p', 'callout-title', k[0].toUpperCase() + k.slice(1)), ...q.childNodes);
    if (!p.textContent.trim() && !p.children.length) p.remove();
    q.replaceWith(d);
  });
  frag.querySelectorAll('table').forEach(t => { const w = el('div', 'table'); w.dataset.line = t.dataset.line; t.replaceWith(w); w.append(t); });
  frag.querySelectorAll('pre').forEach(p => {
    const w = el('div', 'code'); if (p.dataset.line) w.dataset.line = p.dataset.line; delete p.dataset.line;
    p.replaceWith(w);
    const bar = el('div', 'code-bar'); bar.append(el('span', '', p.dataset.lang || ''));
    const b = el('button', 'copy', 'Copy'); b.type = 'button';
    b.onclick = async () => { await navigator.clipboard.writeText(p.textContent); b.textContent = 'Copied'; setTimeout(() => b.textContent = 'Copy', 1200); };
    bar.append(b); w.append(bar, p);
  });
  const old = new Map([...target.querySelectorAll('img')].map(i => [i.src, i]));
  frag.querySelectorAll('img').forEach(i => {
    const raw = i.getAttribute('src'), local = resolveLocal(raw, docPath);
    if (local) i.src = 'foolscap://local/?p=' + encodeURIComponent(local);
    const o = old.get(i.src);
    if (o && o.complete && o.naturalWidth) { for (const a of ['alt', 'title', 'width', 'height']) i.hasAttribute(a) ? o.setAttribute(a, i.getAttribute(a)) : o.removeAttribute(a); old.delete(i.src); i.replaceWith(o); return; }
    i.onerror = () => { const n = el('span', 'missing', `Image not found: ${decodeURIComponentSafe(raw)}`); i.replaceWith(n); };
  });
  // Sources travel URI-encoded because the sanitizer drops attributes that contain "-->".
  frag.querySelectorAll('.math').forEach(m => { const tex = decodeURIComponentSafe(m.dataset.tex || ''); try { katex.render(tex, m, { displayMode: m.tagName === 'DIV', throwOnError: false, trust: false }); } catch { m.textContent = tex; } });
  frag.querySelectorAll('.mermaid').forEach(m => { m.dataset.src = decodeURIComponentSafe(m.dataset.src || ''); });

  if (front && Object.keys(front).length) {
    const d = el('dl', 'front');
    for (const [k, v] of Object.entries(front)) { const row = el('div'); row.append(el('dt', '', k), el('dd', '', show(v))); d.append(row); }
    frag.prepend(d);
  }
  const maps = [...frag.querySelectorAll('.mermaid')];
  const key = JSON.stringify(colors);
  for (const m of maps) { const hit = drawn.get(key + m.dataset.src); if (hit) m.innerHTML = hit; }
  target.replaceChildren(frag);
  const done = maps.length ? drawMaps(maps.filter(m => !m.firstChild), colors, key) : Promise.resolve();
  return { heads, done };
}
const decodeURIComponentSafe = s => { try { return decodeURIComponent(s); } catch { return s; } };

async function drawMaps(list, c, key) {
  if (!list.length) return;
  mermaid ||= (await import('mermaid')).default;
  if (mermaidKey !== key) {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: 'Schibsted Grotesk, system-ui, sans-serif',
      themeVariables: { darkMode: c.dark, background: c.paper, primaryColor: c.desk, primaryTextColor: c.ink, primaryBorderColor: c.accent, lineColor: c.ink, secondaryColor: c.desk, tertiaryColor: c.paper, textColor: c.ink, noteBkgColor: c.desk, noteTextColor: c.ink, edgeLabelBackground: c.paper } });
    mermaidKey = key;
  }
  for (const m of list) {
    const id = 'mm' + ++seq;
    try { const { svg } = await mermaid.render(id, m.dataset.src); drawn.set(key + m.dataset.src, svg); m.innerHTML = svg; }
    catch (e) {  document.getElementById('d' + id)?.remove(); m.classList.add('bad'); m.textContent = 'This diagram has a mistake in it. ' + String(e.message || e).split('\n')[0]; }
  }
}
