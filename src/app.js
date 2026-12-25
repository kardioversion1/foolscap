import { THEMES, FONTS, DEFAULTS, isDark, fontFace } from './themes.mjs';
import { render, resolveLocal } from './render.js';
import { EditorView, makeState, setText, format, undo, redo, openSearchPanel } from './editor.js';
import WELCOME from './welcome.md';

const desk = window.desk, $ = s => document.querySelector(s), body = document.body, root = document.documentElement;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const base = p => p.split(/[\\/]/).pop();
const debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); return d; };
const UI = { tabs: $('#tabs'), read: $('#read'), page: $('#page'), edit: $('#edit'), files: $('#files'), outline: $('#outline'), look: $('#look'), notice: $('#notice'), empty: $('#empty'), find: $('#find'), quick: $('#quick'), toast: $('#toast'), words: $('#f-words'), state: $('#f-state'), path: $('#f-path') };

let S = structuredClone(DEFAULTS), docs = [], cur = null, mode = 'read', nextId = 1, heads = [], booted = false, printing = false;

/* ---------- settings and appearance ---------- */
const persist = debounce(() => desk.settings(S), 300);
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const allThemes = () => ({ ...THEMES, ...(S.mine || {}) });
const themeId = () => { const k = S.auto && sysDark.matches ? S.darkTheme : S.theme; return allThemes()[k] ? k : 'foolscap'; };
const themeNow = () => { const k = themeId(); return { ...allThemes()[k], ...(S.custom[k] || {}) }; };
function colors() {
  let t = themeNow();
  if (printing) t = { ...(isDark(t.paper) ? THEMES.foolscap : t), paper: '#FFFFFF', desk: '#F1F3F6' };
  return { paper: t.paper, desk: t.desk, ink: t.ink, accent: t.accent, margin: t.margin, dark: isDark(t.paper) };
}
function varsCss() {
  const c = colors(), own = S.ownFont.trim().replace(/["\\;{}<>]/g, '');
  const bodyStack = S.body === 'own' && own ? `"${own}", serif` : (FONTS[S.body] || FONTS.literata).stack;
  const headStack = S.head === 'same' ? bodyStack : (FONTS[S.head] || FONTS.schibsted).stack;
  const [ok, warn, bad, vio] = c.dark ? ['#8CCB9B', '#E8B45C', '#F28B82', '#C3A6F2'] : ['#2E7044', '#96590A', '#B3323F', '#6B46A8'];
  return `:root{--paper:${c.paper};--desk:${c.desk};--ink:${c.ink};--accent:${c.accent};--margin:${c.margin};--ok:${ok};--warn:${warn};--bad:${bad};--vio:${vio};--body:${bodyStack};--head:${headStack};--size:${S.size}px;--leading:${S.leading};--width:${(S.width * S.size * .47).toFixed(0)}px;color-scheme:${c.dark ? 'dark' : 'light'}}`;
}
let lastColors = '';
function applyLook() {
  $('#vars').textContent = varsCss();
  $('#own').textContent = S.css;
  body.classList.toggle('rule', S.marginLine); body.classList.toggle('marks', S.marks); body.classList.toggle('justify', S.justify);
  desk.dark(S.auto ? 'system' : isDark(themeNow().paper) ? 'dark' : 'light');
  const k = JSON.stringify(colors());
  if (k !== lastColors) { lastColors = k; if (booted && UI.page.querySelector('.mermaid')) draw.soon(); }
}
sysDark.addEventListener('change', () => { applyLook(); if (!UI.look.hidden) buildLook(); });
const set = (k, v) => { S[k] = v; applyLook(); persist(); };

function buildLook() {
  const L = UI.look, top = L.scrollTop; L.replaceChildren();
  const h = t => L.append(el('h2', '', t));
  const fld = (label, ...c) => { const f = el('label', 'fld'); f.append(el('span', '', label), ...c); L.append(f); return f; };
  const select = (opts, val, fn) => { const s = el('select'); for (const [v, n] of opts) { const o = el('option', '', n); o.value = v; s.append(o); } s.value = val; s.onchange = () => fn(s.value); return s; };
  const check = (label, k) => { const c = el('input'); c.type = 'checkbox'; c.checked = S[k]; c.onchange = () => { set(k, c.checked); if (k === 'auto') setTimeout(buildLook, 60); if (k === 'autosave' && c.checked) autosave(); }; fld(label, c); };
  const range = (label, k, min, max, step, f = v => v) => { const r = el('input'), o = el('output', '', f(S[k])); r.type = 'range'; Object.assign(r, { min, max, step }); r.value = S[k]; r.oninput = () => { set(k, +r.value); o.textContent = f(S[k]); }; fld(label, r, o); };

  h('Theme');
  const cards = el('div', 'cards'), on = themeId();
  for (const [k, t0] of Object.entries(allThemes())) {
    const t = { ...t0, ...(S.custom[k] || {}) }, b = btn('card', null, () => { if (S.auto && sysDark.matches) S.darkTheme = k; else S.theme = k; applyLook(); persist(); buildLook(); });
    b.style.cssText = `background:${t.paper};color:${t.ink};--m:${t.margin}`; b.setAttribute('aria-pressed', k === on);
    b.append(el('b', '', 'Aa'), el('span', '', t.name)); cards.append(b);
  }
  L.append(cards);
  check('Switch with the system’s dark mode', 'auto');
  if (S.auto) {
    const list = d => Object.entries(allThemes()).filter(([, t]) => isDark(t.paper) === d).map(([k, t]) => [k, t.name]);
    fld('By day', select(list(false), S.theme, v => { set('theme', v); buildLook(); })); fld('By night', select(list(true), S.darkTheme, v => { set('darkTheme', v); buildLook(); }));
  }
  h('Type');
  const names = Object.entries(FONTS).map(([k, f]) => [k, f.name]);
  fld('Text', select([...names, ['own', 'A font on this computer']], S.body, v => { set('body', v); buildLook(); }));
  if (S.body === 'own') { const i = el('input'); i.type = 'text'; i.placeholder = 'Font name, such as Avenir'; i.value = S.ownFont; i.oninput = () => set('ownFont', i.value); fld('Font name', i); }
  fld('Headings', select([['same', 'Same as text'], ...names], S.head, v => set('head', v)));
  range('Size', 'size', 13, 30, 1, v => v + ' px'); range('Line length', 'width', 45, 110, 1); range('Line spacing', 'leading', 1.25, 2.1, .05, v => v.toFixed(2));
  h('Page');
  check('Margin line', 'marginLine'); check('Heading marks in the margin', 'marks'); check('Justify text', 'justify');
  fld('PDF paper', select([['Letter', 'Letter'], ['Legal', 'Legal'], ['A4', 'A4'], ['A5', 'A5']], S.paper, v => set('paper', v)));
  h('Colors');
  const t = themeNow();
  for (const [k, n] of [['paper', 'Page'], ['ink', 'Text'], ['accent', 'Links and controls'], ['margin', 'Margin line'], ['desk', 'Window']]) {
    const i = el('input'); i.type = 'color'; i.value = t[k].toLowerCase(); i.oninput = () => { (S.custom[on] ||= {})[k] = i.value; applyLook(); persist(); }; i.onchange = buildLook; fld(n, i);
  }
  const acts = el('div', 'acts');
  if (S.custom[on]) acts.append(
    btn('btn', 'Save as new theme', () => {
      const f = el('form', 'fld'), i = el('input'); i.type = 'text'; i.placeholder = 'Theme name'; f.append(i, btn('btn', 'Save', () => f.requestSubmit()));
      f.onsubmit = e => { e.preventDefault(); const id = 'my-' + Date.now(); (S.mine ||= {})[id] = { ...themeNow(), name: i.value.trim() || 'My theme' }; delete S.custom[on]; if (S.auto && sysDark.matches) S.darkTheme = id; else S.theme = id; applyLook(); persist(); buildLook(); };
      acts.replaceWith(f); i.focus();
    }), btn('btn quiet', 'Reset colors', () => { delete S.custom[on]; applyLook(); persist(); buildLook(); }));
  else if (S.mine?.[on]) acts.append(btn('btn quiet', 'Delete this theme', () => { delete S.mine[on]; if (S.theme === on) S.theme = 'foolscap'; if (S.darkTheme === on) S.darkTheme = 'night'; applyLook(); persist(); buildLook(); }));
  if (acts.children.length) L.append(acts);
  h('Saving'); check('Save changes automatically', 'autosave');
  h('Your own CSS');
  L.append(el('p', '', 'Styles the page, exports included. Start rules with .md'));
  const ta = el('textarea'); ta.value = S.css; ta.spellcheck = false; ta.placeholder = '.md h1 { color: teal }'; ta.setAttribute('aria-label', 'Your own CSS'); ta.oninput = debounce(() => set('css', ta.value), 250); L.append(ta);
  const r = el('div', 'acts'); r.append(btn('btn quiet', 'Restore type and page defaults', () => { for (const k of ['body', 'head', 'size', 'width', 'leading', 'marginLine', 'marks', 'justify']) S[k] = DEFAULTS[k]; applyLook(); persist(); buildLook(); })); L.append(r);
  L.scrollTop = top;
}

/* ---------- documents ---------- */
const view = new EditorView({ parent: UI.edit });
const textOf = d => (d === cur ? view.state : d.state).doc.toString();
const nameOf = d => d.path ? base(d.path) : d.name;
const dirty = d => textOf(d) !== d.saved;

function hooks(d) {
  return makeState(d.start, () => {
    const was = d.dirty; d.dirty = dirty(d);
    if (was !== d.dirty) tabs();
    draw.soon(); status(); keep(); if (S.autosave) autosave();
  }, { files: takeImages });
}
function add({ path = null, name = 'Untitled', text = '', saved = text }) {
  const d = { id: nextId++, path, name, start: text, saved, top: 0 };
  d.state = hooks(d); delete d.start; d.dirty = text !== saved;
  docs.push(d); return d;
}
function show(d) {
  if (cur === d) return;
  if (cur) { cur.top = topLine(); cur.state = view.state; }
  cur = d; closeFind();
  body.classList.toggle('none', !d);
  if (d) { view.setState(d.state); draw(); requestAnimationFrame(() => goLine(d.top)); }
  else { heads = []; UI.page.replaceChildren(); buildEmpty(); outline(); }
  notice(); tabs(); status(); markFile(); keep();
}
async function open(path, opts = {}) {
  const same = docs.find(d => d.path === path);
  if (same) { show(same); return same; }
  const r = await desk.read(path);
  if (r.error) { toast(`${base(path)}: ${r.error}`); S.recent = S.recent.filter(x => x !== path); persist(); if (!cur) buildEmpty(); return null; }
  const again = docs.find(d => d.path === r.path); if (again) { show(again); return again; }
  const d = add({ path: r.path, text: opts.draft ?? r.text, saved: r.text }); d.top = opts.top || 0;
  S.recent = [r.path, ...S.recent.filter(x => x !== r.path)].slice(0, 12); persist();
  if (cur && cur.scratch && !dirty(cur) && !opts.quiet) drop(cur);
  if (!opts.quiet) show(d);
  return d;
}
function drop(d) {
  const i = docs.indexOf(d); docs.splice(i, 1); if (d.path) desk.forget(d.path);
  if (cur === d) { cur = null; const n = docs[i] || docs[i - 1]; if (n) show(n); else { cur = undefined; show(null); } }
  tabs(); keep();
}
async function close(d) {
  if (!d) return;
  if (dirty(d)) {
    const r = await desk.ask({ message: `Save changes to ${nameOf(d)}?`, detail: 'If you don’t save, these changes are lost.', buttons: ['Save', 'Don’t Save', 'Cancel'] });
    if (r === 2 || (r === 0 && !await save(d))) return;
  }
  drop(d);
}
async function save(d, as) {
  if (!d) return false;
  const text = textOf(d);
  if (!d.path || as) {
    const guess = d.path || (S.folder ? S.folder + '/' : '') + (heading(text) || d.name).replace(/\.md$/, '') + '.md';
    const r = await desk.saveAs(text, guess);
    if (!r) return false;
    if (r.error) { toast('Not saved. ' + r.error); return false; }
    const twin = docs.find(x => x !== d && x.path === r.path); if (twin) drop(twin);
    if (d.path && d.path !== r.path) desk.forget(d.path);
    d.path = r.path; d.scratch = false; S.recent = [r.path, ...S.recent.filter(x => x !== r.path)].slice(0, 12); persist(); files();
  } else {
    let r = await desk.save(d.path, text);
    if (r.conflict) {
      const a = await desk.ask({ message: `${nameOf(d)} was changed by another program.`, detail: 'Saving now replaces that newer version with yours.', buttons: ['Save Mine', 'Load the Other Version', 'Cancel'] });
      if (a === 1) { const n = await desk.read(d.path); if (!n.error) replace(d, n.text); return false; }
      if (a === 2) return false;
      r = await desk.save(d.path, text, true);
    }
    if (r.error) { toast('Not saved. ' + r.error); return false; }
  }
  d.saved = text; d.dirty = dirty(d); d.other = null; d.gone = false; notice(); tabs(); status(); keep();
  if (d === cur) draw();
  return true;
}
const autosave = debounce(() => { if (S.autosave) docs.filter(d => d.path && !d.other && !d.gone && dirty(d)).forEach(d => save(d)); }, 900);
const heading = t => (/^#\s+(.+)$/m.exec(t)?.[1] || '').replace(/[\\/:*?"<>|#`*_[\]]/g, '').trim().slice(0, 60);
function replace(d, text) {
  if (d === cur) { const top = topLine(), t = setText(view, text); d.saved = text; if (t) view.dispatch(t); goLine(top); }
  else { d.saved = text; const t = setText(d.state, text); if (t) d.state = d.state.update(t).state; }
  d.dirty = false; d.other = null; notice(); tabs(); status(); keep();
}
const keep = debounce(() => flush(), 700);
function flush() {
  if (!booted) return;
  return desk.session({ mode, cur: docs.indexOf(cur), docs: docs.map(d => ({ path: d.path, name: d.name, scratch: d.scratch, top: d === cur ? topLine() : d.top, draft: dirty(d) || (!d.path && !d.scratch) ? textOf(d) : null })) });
}

/* ---------- reading view ---------- */
function draw() {
  draw.soon.cancel();
  if (!cur) return Promise.resolve();
  const r = render(view.state.doc.toString(), UI.page, { docPath: cur.path, colors: colors(), onToggle: toggleTask });
  heads = r.heads; outline(); if (!UI.find.hidden) findIn(true);
  return r.done;
}
draw.soon = debounce(draw, 90);
function toggleTask(n) {
  const l = view.state.doc.line(n + 1), m = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/.exec(l.text);
  if (m) { const at = l.from + m[1].length; view.dispatch({ changes: { from: at, to: at + 1, insert: m[2] === ' ' ? 'x' : ' ' } }); }
  draw();
}
UI.page.addEventListener('click', async e => {
  const a = e.target.closest('a[href]'); if (!a) return; e.preventDefault();
  const h = a.getAttribute('href');
  if (h.startsWith('#')) { let id = h.slice(1); try { id = decodeURIComponent(id); } catch {} jump(document.getElementById('d-' + id) || document.getElementById('d-' + id.toLowerCase())); return; }
  if (/^(https?|mailto):/i.test(h)) return desk.external(h);
  const p = resolveLocal(h, cur.path); if (!p) return;
  if (/\.(md|markdown|mdown|mkdn?|mdx|txt)$/i.test(p)) { const d = await open(p), f = /#(.+)$/.exec(h); if (d && f) setTimeout(() => jump(document.getElementById('d-' + f[1])), 60); }
  else desk.reveal(p);
});
UI.page.addEventListener('auxclick', e => { if (e.target.closest('a')) e.preventDefault(); });
UI.page.addEventListener('dblclick', e => {
  if (mode !== 'read' || e.target.closest('a,button,input')) return;
  const b = e.target.closest('[data-line]'); if (!b) return;
  setMode('edit'); const l = view.state.doc.line(Math.min(+b.dataset.line + 1, view.state.doc.lines));
  view.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) }); view.focus(); getSelection().removeAllRanges(); 
});
const jump = t => t && UI.read.scrollTo({ top: t.getBoundingClientRect().top - UI.read.getBoundingClientRect().top + UI.read.scrollTop - 28, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

/* line <-> scroll position, used to keep both panes together */
const marks = () => { const y0 = UI.read.getBoundingClientRect().top - UI.read.scrollTop; let last = -1; return [...UI.page.querySelectorAll('[data-line]')].map(e => [+e.dataset.line, e.getBoundingClientRect().top - y0]).filter(([l]) => l > last && (last = l, true)); };
function readTop() {
  const m = marks(), y = UI.read.scrollTop + 30; if (!m.length || UI.read.scrollTop < 4) return 0;
  let i = 0; while (i < m.length - 1 && m[i + 1][1] <= y) i++;
  const a = m[i], b = m[i + 1]; return b && y > a[1] ? a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) : a[0];
}
function readTo(line) {
  const m = marks(); if (!m.length || line <= 0) { UI.read.scrollTop = 0; return; }
  let i = 0; while (i < m.length - 1 && m[i + 1][0] <= line) i++;
  const a = m[i], b = m[i + 1]; UI.read.scrollTop = (b && line > a[0] ? a[1] + (b[1] - a[1]) * (line - a[0]) / (b[0] - a[0]) : a[1]) - 30;
}
function editTop() {
  const y = view.scrollDOM.scrollTop; if (y < 4) return 0;
  const b = view.lineBlockAtHeight(y - 10); return view.state.doc.lineAt(b.from).number - 1 + Math.max(0, Math.min(1, (y - 10 - b.top) / (b.height || 1)));
}
function editTo(line) {
  const n = Math.min(Math.floor(line) + 1, view.state.doc.lines), b = view.lineBlockAt(view.state.doc.line(n).from);
  view.scrollDOM.scrollTop = line <= 0 ? 0 : b.top + b.height * (line % 1) + 10;
}
const topLine = () => !cur ? 0 : mode === 'edit' ? editTop() : readTop();
function goLine(l) { if (mode !== 'edit') readTo(l); if (mode !== 'read') { view.requestMeasure(); editTo(l); requestAnimationFrame(() => editTo(l)); } }
let lead = null;
UI.edit.addEventListener('pointerenter', () => lead = 'edit'); UI.read.addEventListener('pointerenter', () => lead = 'read');
UI.edit.addEventListener('keydown', () => lead = 'edit', true); UI.read.addEventListener('keydown', () => lead = 'read');
UI.edit.addEventListener('scroll', () => { if (mode === 'both' && lead === 'edit') readTo(editTop()); }, true);
UI.read.addEventListener('scroll', () => { if (mode === 'both' && lead === 'read') editTo(readTop()); activeHead(); }, { passive: true });

function setMode(m) {
  if (m === mode) return; const l = topLine(); closeFind();
  mode = m; body.classList.remove('m-read', 'm-edit', 'm-both'); body.classList.add('m-' + m);
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  if (cur) { draw(); goLine(l); (m === 'read' ? UI.read : view).focus(); } keep();
}

/* ---------- chrome ---------- */
function tabs() {
  UI.tabs.replaceChildren(...docs.map(d => {
    const t = el('div', 'tab' + (d === cur ? ' on' : '') + (dirty(d) ? ' dirty' : ''));
    const b = btn('', nameOf(d).replace(/\.(md|markdown)$/i, ''), () => show(d)); b.title = d.path || nameOf(d); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', d === cur);
    const x = btn('x', '', () => close(d)); x.setAttribute('aria-label', `Close ${nameOf(d)}`); t.append(b, x);
    t.onauxclick = e => { if (e.button === 1) close(d); }; return t;
  }));
  UI.tabs.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.title = cur ? nameOf(cur) + ' — Foolscap' : 'Foolscap';
}
function status() {
  if (!cur) return;
  const n = (view.state.doc.toString().replace(/```[\s\S]*?```/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  UI.words.textContent = `${n.toLocaleString()} word${n === 1 ? '' : 's'}, ${Math.max(1, Math.round(n / 230))} min read`;
  UI.state.textContent = cur.scratch && !dirty(cur) ? 'Scratch copy' : dirty(cur) ? 'Edited' : cur.path ? 'Saved' : 'Not saved yet';
  UI.path.textContent = cur.path || '';
}
function notice() {
  const N = UI.notice; N.hidden = !(cur?.other != null || cur?.gone); if (N.hidden) return;
  if (cur.gone) N.replaceChildren(el('span', '', 'This file was moved or deleted. Save to put it back.'), btn('', 'Save', () => save(cur)));
  else N.replaceChildren(el('span', '', 'Another program changed this file while you were editing.'), btn('', 'Load Their Version', () => replace(cur, cur.other)), btn('', 'Keep Mine', () => { cur.saved = cur.other; cur.other = null; cur.dirty = dirty(cur); notice(); tabs(); status(); }));
}
let toastT; function toast(m) { UI.toast.textContent = m; UI.toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => UI.toast.classList.remove('on'), 3600); }
function outline() {
  UI.outline.replaceChildren(); const min = Math.min(...heads.map(h => h.level));
  if (!heads.length) UI.outline.append(el('p', 'side-p', cur ? 'Headings in this document will be listed here.' : 'Open a document to see its outline.'));
  heads.forEach(h => { const b = btn('row', h.text, () => { if (mode === 'edit') { const l = +h.el.dataset.line; editTo(l); } else { lead = 'read'; jump(document.getElementById(h.id)); } }); b.style.paddingLeft = 8 + (h.level - min) * 14 + 'px'; b.title = h.text; h.row = b; UI.outline.append(b); });
  activeHead();
}
function activeHead() {
  if (S.pane !== 'outline' || mode === 'edit' || !heads.length) return;
  const y = UI.read.getBoundingClientRect().top + 60; let on = heads[0]; for (const h of heads) if (h.el.isConnected && h.el.getBoundingClientRect().top <= y) on = h;
  heads.forEach(h => h.row?.classList.toggle('on', h === on));
}
async function files() {
  if (!S.folder) { UI.files.replaceChildren(el('p', 'side-p', 'Open a folder to browse the Markdown files inside it.'), btn('btn', 'Open folder', () => cmd('openFolder'))); return; }
  const head = el('div', 'side-h'); head.append(el('span', '', base(S.folder)), btn('', 'Change', () => cmd('openFolder')));
  const box = el('div'); await fill(box, S.folder); UI.files.replaceChildren(head, box); markFile();
}
const opened = new Set();
async function fill(box, dir) {
  const r = await desk.list(dir); box.replaceChildren();
  for (const d of r.dirs) {
    const kids = el('div', 'kids'); kids.hidden = true;
    const b = btn('row dir', d.name, async () => { kids.hidden = !kids.hidden; b.setAttribute('aria-expanded', !kids.hidden); if (kids.hidden) opened.delete(d.path); else { opened.add(d.path); await fill(kids, d.path); markFile(); } });
    b.setAttribute('aria-expanded', false); box.append(b, kids);
    if (opened.has(d.path)) { kids.hidden = false; b.setAttribute('aria-expanded', true); await fill(kids, d.path); }
  }
  for (const f of r.files) { const b = btn('row', f.name.replace(/\.(md|markdown)$/i, ''), () => open(f.path)); b.dataset.path = f.path; b.title = f.name; box.append(b); }
  if (r.error) box.append(el('p', 'side-p', 'This folder can’t be read. It may have moved.'));
  else if (!box.children.length) box.append(el('p', 'side-p', 'No Markdown files in here.'));
}
const markFile = () => UI.files.querySelectorAll('[data-path]').forEach(b => b.classList.toggle('on', b.dataset.path === cur?.path));
window.addEventListener('focus', debounce(() => { if (S.folder && S.sidebar) files(); }, 200));
function setPane(p) { S.pane = p; persist(); UI.files.hidden = p !== 'files'; UI.outline.hidden = p !== 'outline'; document.querySelectorAll('.switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pane === p)); activeHead(); }
function side(v) { S.sidebar = v; persist(); body.classList.toggle('no-side', !v); $('#b-side').setAttribute('aria-pressed', v); }
function look(v) { UI.look.hidden = !v; $('#b-look').setAttribute('aria-pressed', v); if (v) buildLook(); }
function buildEmpty() {
  const s = el('div', 'start'), a = el('div', 'acts');
  a.append(btn('btn', 'Open a file', () => cmd('open')), btn('btn quiet', 'Open a folder', () => cmd('openFolder')), btn('btn quiet', 'New document', () => cmd('new')));
  s.append(el('h1', '', 'Nothing open'), el('p', '', 'Open a Markdown file, or drag one onto this window.'), a);
  if (S.recent.length) { s.append(el('h2', '', 'Recent')); S.recent.slice(0, 7).forEach(p => { const b = btn('row', null, () => open(p)); b.append(el('span', '', base(p)), el('small', '', p.slice(0, -base(p).length - 1))); s.append(b); }); }
  UI.empty.replaceChildren(s);
}

/* ---------- find in the reading view ---------- */
let hits = [], hitAt = 0; const fIn = UI.find.querySelector('input'), fOut = UI.find.querySelector('span');
function openFind() { if (!cur) return; if (mode !== 'read') return openSearchPanel(view); UI.find.hidden = false; fIn.focus(); fIn.select(); findIn(); }
function closeFind() { UI.find.hidden = true; CSS.highlights.clear(); hits = []; }
function findIn(stay) {
  const q = fIn.value.toLowerCase(); hits = []; if (!stay) hitAt = 0;
  if (q) {
    // Match across inline formatting by searching each block's joined text.
    const w = document.createTreeWalker(UI.page, NodeFilter.SHOW_TEXT, n => n.parentElement.closest('.katex-mathml,.copy,style') ? 2 : 1), groups = [];
    let n, key; while ((n = w.nextNode())) { const k = n.parentElement.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,pre,dt,dd,svg,div'); if (k !== key) { groups.push([]); key = k; } groups.at(-1).push(n); }
    for (const g of groups) {
      const all = g.map(x => x.data).join(''), low = all.toLowerCase(); if (low.length !== all.length) continue;
      const at = p => { for (const x of g) { if (p <= x.length) return [x, p]; p -= x.length; } };
      for (let i = low.indexOf(q); i !== -1; i = low.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(...at(i)); r.setEnd(...at(i + q.length)); hits.push(r); }
    }
  }
  hitAt = Math.min(hitAt, Math.max(0, hits.length - 1));
  CSS.highlights.set('hit', new Highlight(...hits)); step(0, stay);
}
function step(d, stay) {
  fOut.textContent = !fIn.value ? '' : hits.length ? '' : 'None'; CSS.highlights.delete('now'); if (!hits.length) return;
  hitAt = (hitAt + d + hits.length) % hits.length; fOut.textContent = `${hitAt + 1} of ${hits.length}`; const h = new Highlight(hits[hitAt]); h.priority = 1; CSS.highlights.set('now', h);
  if (stay) return; const r = hits[hitAt].getBoundingClientRect(), b = UI.read.getBoundingClientRect(); if (r.top < b.top + 70 || r.bottom > b.bottom - 40) UI.read.scrollTop += r.top - b.top - b.height / 3;
}
fIn.oninput = () => findIn(); fIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } };
UI.find.onclick = e => { const d = e.target.dataset.d; if (d === '0') { closeFind(); UI.read.focus(); } else if (d) step(+d); };

/* ---------- go to file ---------- */
async function quick() {
  const inp = UI.quick.querySelector('input'), list = UI.quick.querySelector('div'); inp.value = ''; UI.quick.showModal();
  let all = S.recent.map(p => ({ name: base(p), path: p })), at = 0, shown = [];
  const go = f => { UI.quick.close(); if (f) open(f.path); };
  const paint = () => {
    const q = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter(f => q.every(w => f.path.toLowerCase().includes(w))).sort((a, b) => q.length ? (b.name.toLowerCase().includes(q[0]) - a.name.toLowerCase().includes(q[0])) : 0).slice(0, 60); at = Math.max(0, Math.min(at, shown.length - 1));
    list.replaceChildren(...shown.map((f, i) => { const b = btn('row', null, () => go(f)); b.tabIndex = -1; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === at); b.append(el('span', '', f.name), el('small', '', (S.folder && f.path.startsWith(S.folder) ? f.path.slice(S.folder.length + 1) : f.path).slice(0, -f.name.length))); return b; }));
    if (!shown.length) list.append(el('p', 'side-p', all.length ? 'No file matches that.' : 'Open a folder first to search the files in it.')); list.children[at]?.scrollIntoView({ block: 'nearest' });
  };
  inp.oninput = () => { at = 0; paint(); };
  inp.onkeydown = e => { if (e.key === 'ArrowDown') at++; else if (e.key === 'ArrowUp') at--; else if (e.key === 'Enter') { e.preventDefault(); return go(shown[at]); } else return; e.preventDefault(); paint(); };
  paint(); if (S.folder) { const f = await desk.walk(S.folder), seen = new Set(all.map(x => x.path)); all = [...all, ...f.filter(x => !seen.has(x.path))]; if (UI.quick.open) paint(); }
}

/* ---------- images, export ---------- */
function takeImages(dt, v, e) {
  const list = [...(dt?.files || [])].filter(f => /^image\/(png|jpe?g|gif|webp|svg\+xml|avif)$/.test(f.type)); if (!list.length) return false;
  if (e.type === 'paste' && dt.types.includes('text/plain')) return false;
  e.preventDefault(); e.stopPropagation(); body.classList.remove('drop');
  if (!cur.path) { toast('Save this document first, so the picture has a folder to go in.'); return true; }
  const at = e.type === 'drop' ? v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head : v.state.selection.main.head, d = cur;
  (async () => { let out = ''; for (const f of list) { const stem = f.name.replace(/\.\w+$/, ''), r = await desk.saveImage(d.path, new Uint8Array(await f.arrayBuffer()), f.type.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg'), stem === 'image' ? 'image-' + new Date().toISOString().slice(0, 10) : stem); if (r.error) { toast(r.error); return; } out += `![${stem === 'image' ? '' : stem}](${r.rel})\n`; }
    if (cur === d) v.dispatch({ changes: { from: Math.min(at, v.state.doc.length), insert: out } }); })();
  return true;
}
async function dataUrl(u) { const b = await (await fetch(u)).blob(); return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }
async function inlineUrls(css, dir) { const us = [...new Set([...css.matchAll(/url\(([^)]+\.woff2)\)/g)].map(m => m[1]))]; for (const u of us) css = css.replaceAll(`url(${u})`, `url(${await dataUrl(dir + u)})`); return css; }
async function snapshot() {
  const c = UI.page.cloneNode(true); c.removeAttribute('id');
  c.querySelectorAll('.copy').forEach(b => b.remove()); c.querySelectorAll('.katex-mathml').forEach(b => b.remove());
  c.querySelectorAll('input').forEach(i => i.disabled = true);
  c.querySelectorAll('[data-line]').forEach(e => e.removeAttribute('data-line')); c.querySelectorAll('[data-tex]').forEach(e => e.removeAttribute('data-tex')); c.querySelectorAll('[data-src]').forEach(e => e.removeAttribute('data-src'));
  c.querySelectorAll('[id^="d-"]').forEach(e => e.id = e.id.slice(2));
  for (const i of c.querySelectorAll('img')) if (i.src.startsWith('foolscap:')) try { i.src = await dataUrl(i.src); } catch { i.replaceWith(el('span', 'missing', 'Image not found: ' + (i.alt || 'picture'))); }
  return c;
}
async function exportWord() {
  toast('Making the Word document…');
  const { toWord } = await import('./word.js'), t = themeNow(), own = S.ownFont.trim();
  // Word swaps out fonts a reader doesn't have, so use ones that come with it.
  const safe = k => k === 'own' && own ? own : /^(schibsted|atkinson|system)$/.test(k) ? 'Arial' : k === 'mono' ? 'Consolas' : 'Georgia';
  const bytes = await toWord(UI.page, { colors: { ...t, dark: isDark(t.paper) }, bodyFont: safe(S.body), headFont: safe(S.head === 'same' ? S.body : S.head), title: heading(view.state.doc.toString()) || plainName(), paper: S.paper, lineSpacing: S.leading, justify: S.justify });
  const r = await desk.exportWord(bytes, (cur.path ? cur.path.replace(/\.\w+$/, '') : plainName()) + '.docx');
  if (r) toast(r.error ? 'Not exported. ' + r.error : 'Exported ' + base(r.path)); else UI.toast.classList.remove('on');
}
const plainName = () => nameOf(cur).replace(/\.\w+$/, '');
async function exportHtml() {
  const c = await snapshot(), t = el('title', '', heading(view.state.doc.toString()) || plainName()).outerHTML;
  const css = await (await fetch('reader.css')).text(), faces = await inlineUrls(fontFace([S.body, S.head, ...(c.querySelector('code') ? ['mono'] : [])]), '');
  const math = c.querySelector('.katex') ? await inlineUrls(await (await fetch('katex/katex.min.css')).text(), 'katex/') : '';
  const own = S.css.replace(/<\/style/gi, '');
  const html = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n${t}\n<style>\n${faces}\n${math}\n${varsCss()}\nbody{margin:0;background:var(--paper)}main{max-width:var(--width);margin:0 auto;padding:64px 24px 96px}\n${css}\n${own}\n</style>\n</head>\n<body${S.justify ? ' class="justify"' : ''}>\n<main class="md">\n${c.innerHTML}\n</main>\n</body>\n</html>\n`;
  const r = await desk.exportHtml(html, (cur.path ? cur.path.replace(/\.\w+$/, '') : plainName()) + '.html'); if (r) toast(r.error ? 'Not exported. ' + r.error : 'Exported ' + base(r.path));
}
async function forPrint(fn) { const top = topLine(); printing = true; applyLook(); try { await draw(); await document.fonts.ready; return await fn(); } finally { printing = false; applyLook(); await draw(); goLine(top); } }
async function copyRich() {
  const c = await snapshot(); c.querySelectorAll('.code-bar,.front').forEach(e => e.remove());
  await desk.copy(c.innerHTML, UI.page.innerText); toast('Copied with formatting, ready to paste');
}

/* ---------- commands ---------- */
async function setFolder(p) { S.folder = p; opened.clear(); persist(); side(true); setPane('files'); await files(); }
async function cmd(c) {
  if (c.startsWith('mode:')) return cur && setMode(c.slice(5));
  if (c.startsWith('f:')) { if (!cur) return; if (mode === 'read') setMode('edit'); format[c.slice(2)](view); return view.focus(); }
  const inField = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
  const zoom = n => { S.size = Math.max(13, Math.min(30, n)); applyLook(); persist(); if (!UI.look.hidden) buildLook(); };
  switch (c) {
    case 'new': show(add({ text: '' })); setMode('edit'); return view.focus();
    case 'open': for (const p of await desk.openDialog()) await open(p); return;
    case 'openFolder': { const p = await desk.folderDialog(); if (p) await setFolder(p); return; }
    case 'quick': return UI.quick.open ? UI.quick.close() : quick();
    case 'save': return save(cur); case 'saveAs': return save(cur, true); case 'closeTab': return cur ? close(cur) : desk.closeOk();
    case 'undo': return inField ? document.execCommand('undo') : cur && undo(view); case 'redo': return inField ? document.execCommand('redo') : cur && redo(view);
    case 'find': return openFind(); case 'sidebar': return side(!S.sidebar); case 'appearance': return look(UI.look.hidden);
    case 'focus': return body.classList.toggle('focus');
    case 'bigger': return zoom(S.size + 1); case 'smaller': return zoom(S.size - 1); case 'normal': return zoom(DEFAULTS.size);
    case 'next': case 'prev': if (docs.length > 1) show(docs[(docs.indexOf(cur) + (c === 'next' ? 1 : docs.length - 1)) % docs.length]); return;
    case 'welcome': return welcome();
  }
  if (!cur) return toast('Open a document first.');
  switch (c) {
    case 'reveal': return cur.path ? desk.reveal(cur.path) : toast('Save this document first.');
    case 'html': await draw(); return exportHtml(); case 'copyRich': await draw(); return copyRich();
    case 'word': await draw(); try { return await exportWord(); } catch (e) { console.error(e.stack); return toast('Not exported. ' + e.message); }
    case 'pdf': { const r = await forPrint(() => desk.pdf((cur.path ? cur.path.replace(/\.\w+$/, '') : plainName()) + '.pdf', S.paper)); if (r) toast(r.error ? 'Not exported. ' + r.error : 'Exported ' + base(r.path)); return; }
    case 'print': return forPrint(() => desk.print());
  }
}
function welcome() { const d = docs.find(x => x.scratch) || add({ name: 'Welcome', text: WELCOME }); d.scratch = true; show(d); setMode('read'); }

document.querySelectorAll('#out button').forEach(b => b.onclick = () => { $('#out').hidePopover(); cmd(b.dataset.c); });
$('#b-side').onclick = () => cmd('sidebar'); $('#b-new').onclick = () => cmd('new'); $('#b-look').onclick = () => cmd('appearance');
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => cmd('mode:' + b.dataset.mode));
document.querySelectorAll('.switch button').forEach(b => b.onclick = () => setPane(b.dataset.pane));
document.querySelectorAll('#tools button').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => cmd('f:' + b.dataset.f); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || UI.quick.open) return; if (!UI.find.hidden) { closeFind(); UI.read.focus(); } else if (body.classList.contains('focus')) body.classList.remove('focus'); });
UI.quick.addEventListener('click', e => { if (e.target === UI.quick) UI.quick.close(); });
let dragN = 0; const isFile = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (isFile(e)) { dragN++; body.classList.add('drop'); } }); addEventListener('dragleave', e => { if (isFile(e) && --dragN <= 0) { dragN = 0; body.classList.remove('drop'); } });
addEventListener('dragover', e => { if (isFile(e)) e.preventDefault(); });
addEventListener('drop', async e => {
  dragN = 0; body.classList.remove('drop'); if (!isFile(e) || e.defaultPrevented) return; e.preventDefault();
  const items = [...e.dataTransfer.items].map(i => ({ dir: i.webkitGetAsEntry?.()?.isDirectory, path: i.getAsFile() && desk.pathOf(i.getAsFile()) }));
  for (const i of items) if (i.path) i.dir ? await setFolder(i.path) : await open(i.path);
});
desk.on('open', p => open(p)); desk.on('cmd', c => cmd(c));
desk.on('changed', ({ path, text }) => { const d = docs.find(x => x.path === path); if (!d) return; d.gone = false; if (text === textOf(d)) { d.saved = text; d.dirty = false; d.other = null; notice(); tabs(); status(); } else if (dirty(d)) { d.other = text; notice(); } else replace(d, text); });
desk.on('gone', p => { const d = docs.find(x => x.path === p); if (d) { d.gone = true; notice(); } });
desk.on('close-request', async () => {
  const ds = docs.filter(dirty).filter(d => !(d.scratch && !d.path));
  if (ds.length) {
    const r = await desk.ask({ message: ds.length === 1 ? `Save changes to ${nameOf(ds[0])}?` : `Save changes to ${ds.length} documents?`, detail: 'If you don’t save, these changes are lost.', buttons: [ds.length === 1 ? 'Save' : 'Save All', 'Don’t Save', 'Cancel'] });
    if (r === 2) return desk.closeCancel();
    if (r === 0) for (const d of ds) if (!await save(d)) return desk.closeCancel();
    if (r === 1) for (const d of ds) if (d.path) d.saved = textOf(d); else docs.splice(docs.indexOf(d), 1);
  }
  keep.cancel(); await flush(); await desk.settings(S); desk.closeOk();
});
addEventListener('resize', () => body.classList.toggle('full', innerHeight >= screen.height));

(async () => {
  const I = await desk.init(); S = { ...S, ...I.settings };
  if (I.platform === 'darwin') body.classList.add('mac');
  $('#faces').textContent = fontFace(Object.keys(FONTS));
  applyLook(); side(S.sidebar); setPane(S.pane); files();
  body.classList.add('m-read', 'none'); document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === 'read'));
  const ses = I.session; let target = null;
  if (ses) {
    const made = [];
    for (const d of ses.docs) made.push(d.path ? await open(d.path, { quiet: true, draft: d.draft ?? undefined, top: d.top }) : d.scratch ? Object.assign(add({ name: d.name, text: WELCOME }), { scratch: true, top: d.top }) : add({ name: d.name, text: d.draft || '', saved: '' }));
    target = made[ses.cur] || made.find(Boolean) || null;
  } else { target = add({ name: 'Welcome', text: WELCOME }); target.scratch = true; }
  cur = undefined; show(target); if (ses?.mode && target) setMode(ses.mode);
  booted = true;
  for (const f of I.files) await open(f);
  if (I.files.length) setMode('read');
})();
