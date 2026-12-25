import { EditorState, Compartment, EditorSelection, Transaction } from '@codemirror/state';
import { EditorView, keymap, drawSelection, highlightActiveLine, placeholder } from '@codemirror/view';
import { history, historyKeymap, defaultKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { search, searchKeymap, openSearchPanel } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';

const look = HighlightStyle.define([
  { tag: t.heading1, class: 'cm-h1' }, { tag: t.heading2, class: 'cm-h2' }, { tag: [t.heading3, t.heading4, t.heading5, t.heading6], class: 'cm-h3' },
  { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.processingInstruction, t.contentSeparator, t.labelName], class: 'cm-mark' },
  { tag: [t.link, t.url], class: 'cm-url' }, { tag: t.monospace, class: 'cm-mono' }, { tag: t.quote, class: 'cm-q' },
  { tag: [t.keyword, t.tagName, t.typeName], class: 'hljs-keyword' }, { tag: [t.string, t.attributeValue], class: 'hljs-string' },
  { tag: [t.number, t.bool, t.atom], class: 'hljs-number' }, { tag: t.comment, class: 'hljs-comment' }, { tag: [t.function(t.variableName), t.attributeName], class: 'hljs-title' }
]);

export function makeState(text, onChange, onScroll) {
  return EditorState.create({ doc: text, extensions: [
    history(), drawSelection(), highlightActiveLine(), EditorView.lineWrapping, search({ top: true }),
    EditorState.allowMultipleSelections.of(true),
    markdown({ base: markdownLanguage, codeLanguages: languages }), syntaxHighlighting(look),
    placeholder('Start writing'),
    keymap.of([...markdownKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
    EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Markdown editor' }),
    EditorView.updateListener.of(u => { if (u.docChanged) onChange(u.state.doc.toString()); }),
    EditorView.domEventHandlers({ paste: (e, v) => onScroll.files(e.clipboardData, v, e), drop: (e, v) => onScroll.files(e.dataTransfer, v, e) })
  ] });
}

// Replace the whole text but touch only what differs, so the cursor and undo history survive.
export function setText(target, text) {
  const cur = (target.state || target).doc.toString();
  if (cur === text) return null;
  let a = 0; while (a < cur.length && a < text.length && cur[a] === text[a]) a++;
  let b = 0; while (b < cur.length - a && b < text.length - a && cur[cur.length - 1 - b] === text[text.length - 1 - b]) b++;
  return { changes: { from: a, to: cur.length - b, insert: text.slice(a, text.length - b) } };
}

function wrap(view, mark, word) {
  const n = mark.length;
  view.dispatch(view.state.changeByRange(r => {
    const d = view.state.doc, txt = d.sliceString(r.from, r.to);
    if (d.sliceString(r.from - n, r.from) === mark && d.sliceString(r.to, r.to + n) === mark && (n > 1 || d.sliceString(r.from - 2, r.from) !== '**' || d.sliceString(r.from - 3, r.from) === '***'))
      return { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], range: EditorSelection.range(r.from - n, r.to - n) };
    const ins = txt || word;
    return { changes: { from: r.from, to: r.to, insert: mark + ins + mark }, range: EditorSelection.range(r.from + n, r.from + n + ins.length) };
  }));
}
function lines(view, fn) {
  const { state } = view, { from, to } = state.selection.main, a = state.doc.lineAt(from).number, b = state.doc.lineAt(to).number;
  const all = []; for (let n = a; n <= b; n++) all.push(state.doc.line(n));
  const changes = fn(all).map((s, i) => ({ from: all[i].from, to: all[i].to, insert: s }));
  view.dispatch({ changes });
}
const LEAD = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] )?/;
function list(view, make, has) {
  lines(view, ls => { const on = ls.every(l => has.test(l.text)); return ls.map((l, i) => l.text.replace(LEAD, (_m, sp) => sp + (on ? '' : make(i)))); });
}
function insertBlock(view, text, sel) {
  const { state } = view, line = state.doc.lineAt(state.selection.main.head);
  const pre = line.text.trim() ? '\n\n' : '', at = line.text.trim() ? line.to : line.from;
  view.dispatch({ changes: { from: at, insert: pre + text + '\n' }, selection: { anchor: at + pre.length + sel[0], head: at + pre.length + sel[1] }, scrollIntoView: true });
}
export const format = {
  bold: v => wrap(v, '**', 'bold'), italic: v => wrap(v, '*', 'italic'), strike: v => wrap(v, '~~', 'text'), code: v => wrap(v, '`', 'code'),
  link: v => {
    const r = v.state.selection.main, txt = v.state.sliceDoc(r.from, r.to) || 'link text', url = /^https?:\/\/\S+$/.test(txt);
    const ins = url ? `[link text](${txt})` : `[${txt}](https://)`;
    v.dispatch({ changes: { from: r.from, to: r.to, insert: ins }, selection: url ? { anchor: r.from + 1, head: r.from + 10 } : { anchor: r.from + ins.length - 1 } });
  },
  h: n => v => lines(v, ls => ls.map(l => { const m = /^(#{1,6})\s+/.exec(l.text), bare = l.text.replace(/^#{1,6}\s+/, ''); return m && m[1].length === n ? bare : '#'.repeat(n) + ' ' + bare; })),
  ul: v => list(v, () => '- ', /^\s*[-*+] (?!\[[ xX]\] )/), ol: v => list(v, i => `${i + 1}. `, /^\s*\d+[.)] /), task: v => list(v, () => '- [ ] ', /^\s*[-*+] \[[ xX]\] /),
  quote: v => lines(v, ls => { const on = ls.every(l => /^>/.test(l.text)); return ls.map(l => on ? l.text.replace(/^> ?/, '') : '> ' + l.text); }),
  table: v => insertBlock(v, '| Column | Column |\n| --- | --- |\n| Cell | Cell |', [2, 8]),
  block: v => { const t = v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to); if (t) { const r = v.state.selection.main; v.dispatch({ changes: { from: r.from, to: r.to, insert: '```\n' + t + '\n```' } }); } else insertBlock(v, '```\n\n```', [4, 4]); }
};
format.h1 = format.h(1); format.h2 = format.h(2); format.h3 = format.h(3);
export { EditorView, undo, redo, openSearchPanel, Transaction };
