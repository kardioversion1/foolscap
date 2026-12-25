import * as D from 'docx';

const NS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const x = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* KaTeX's MathML to Word's own equation format, so equations stay editable */
function omml(n) {
  // A sum or integral takes everything after it in the row as its operand; an empty operand shows as a dotted box.
  const seq = a => { let o = ''; for (let i = 0; i < a.length; i++) { const s = omml(a[i]); if (s.startsWith('<m:nary>')) return o + s.replace(/<m:e\/><\/m:nary>$/, `<m:e>${seq(a.slice(i + 1))}</m:e></m:nary>`); o += s; } return o; };
  const kids = e => { const a = [...e.children], f = a[0], l = a.at(-1), fence = q => q.localName === 'mo' && q.getAttribute('fence') === 'true'; return a.length > 2 && fence(f) && fence(l) ? `<m:d><m:dPr><m:begChr m:val="${x(f.textContent)}"/><m:endChr m:val="${x(l.textContent)}"/></m:dPr><m:e>${seq(a.slice(1, -1))}</m:e></m:d>` : seq(a); }, k = [...(n.children || [])], arg = (t, e) => `<m:${t}>${e ? omml(e) : ''}</m:${t}>`;
  const run = (t, plain) => t ? `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${x(t)}</m:t></m:r>` : '';
  const big = e => e?.localName === 'mo' && /^[∑∏∐∫∬∭∮⋃⋂⋁⋀⨁⨂]$/.test(e.textContent);
  const nary = (op, lo, hi, loc) => `<m:nary><m:naryPr><m:chr m:val="${op.textContent}"/><m:limLoc m:val="${loc}"/>${lo ? '' : '<m:subHide m:val="1"/>'}${hi ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${arg('sub', lo)}${arg('sup', hi)}<m:e/></m:nary>`;
  switch (n.localName) {
    case 'annotation': case 'mspace': case 'mphantom': return '';
    case 'mi': return run(n.textContent, n.textContent.length > 1 || n.getAttribute('mathvariant') === 'normal');
    case 'mn': case 'mo': case 'mtext': return run(n.textContent.replace(/[\u2061-\u2064]/g, ''), true);
    case 'mfrac': return `<m:f>${n.getAttribute('linethickness') === '0px' ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${arg('num', k[0])}${arg('den', k[1])}</m:f>`;
    case 'msup': return big(k[0]) ? nary(k[0], null, k[1], 'subSup') : `<m:sSup>${arg('e', k[0])}${arg('sup', k[1])}</m:sSup>`;
    case 'msub': return big(k[0]) ? nary(k[0], k[1], null, 'subSup') : `<m:sSub>${arg('e', k[0])}${arg('sub', k[1])}</m:sSub>`;
    case 'msubsup': return big(k[0]) ? nary(k[0], k[1], k[2], 'subSup') : `<m:sSubSup>${arg('e', k[0])}${arg('sub', k[1])}${arg('sup', k[2])}</m:sSubSup>`;
    case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${kids(n)}</m:e></m:rad>`;
    case 'mroot': return `<m:rad>${arg('deg', k[1])}${arg('e', k[0])}</m:rad>`;
    case 'munderover': return big(k[0]) ? nary(k[0], k[1], k[2], 'undOvr') : `<m:limUpp><m:e><m:limLow>${arg('e', k[0])}${arg('lim', k[1])}</m:limLow></m:e>${arg('lim', k[2])}</m:limUpp>`;
    case 'munder': return big(k[0]) ? nary(k[0], k[1], null, 'undOvr') : `<m:limLow>${arg('e', k[0])}${arg('lim', k[1])}</m:limLow>`;
    case 'mover': {
      const c = { 'ˉ': '\u0305', '‾': '\u0305', '¯': '\u0305', '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', '⃗': '\u20D7', '→': '\u20D7', '˙': '\u0307', '¨': '\u0308' }[k[1].textContent];
      return c ? `<m:acc><m:accPr><m:chr m:val="${c}"/></m:accPr>${arg('e', k[0])}</m:acc>` : `<m:limUpp>${arg('e', k[0])}${arg('lim', k[1])}</m:limUpp>`;
    }
    case 'mtable': return `<m:m>${k.map(r => `<m:mr>${[...r.children].map(c => `<m:e>${kids(c)}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`;
    default: return kids(n);
  }
}
const equation = (el, block) => {
  const m = el.querySelector('.katex-mathml semantics > :first-child');
  if (!m) return new D.TextRun(el.textContent);
  const o = `<m:oMath ${NS}>${omml(m)}</m:oMath>`;
  return D.ImportedXmlComponent.fromXmlString(block ? `<m:oMathPara ${NS}>${o}</m:oMathPara>` : o);
};

async function picture(src, w, h, svg) {
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = src; await img.decode();
  w ||= img.naturalWidth; h ||= img.naturalHeight;
  const fit = Math.min(1, 610 / w, 780 / h), k = svg ? 3 : Math.min(1, 2400 / img.naturalWidth);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round((svg ? w : img.naturalWidth) * k)); c.height = Math.max(1, Math.round((svg ? h : img.naturalHeight) * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return { data: new Uint8Array(await b.arrayBuffer()), type: 'png', transformation: { width: Math.round(w * fit), height: Math.round(h * fit) } };
}

export async function toWord(page, { colors, bodyFont, headFont, title, paper, lineSpacing, justify }) {
  const hex = c => c.replace('#', '').toUpperCase(), ink = colors.dark ? '1C2B45' : hex(colors.ink), accent = colors.dark ? '2B5FA8' : hex(colors.accent);
  const MONO = 'Consolas', SOFT = '5B6472', footnotes = {}, numbering = []; let nNum = 0;
  const tone = { note: accent, tip: '2E7044', important: '6B46A8', warning: '96590A', caution: 'B3323F' }, bookmarks = new Set([...page.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h => h.id));
  const mark = id => 'h_' + [...id].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7).toString(36);
  const FULL = { size: 100, type: D.WidthType.PERCENTAGE }, none = { style: D.BorderStyle.NONE, size: 0, color: 'auto' };

  async function runs(node, f = {}) {
    const out = [];
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = n.data.replace(/\s+/g, ' '); if (t) out.push(new D.TextRun({ ...f, text: t })); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (n.classList.contains('math')) out.push(equation(n));
      else if (n.classList.contains('footnote-ref')) { const id = +(/fn(\d+)/.exec(n.querySelector('a')?.getAttribute('href') || '')?.[1] || 0); if (footnotes[id]) out.push(new D.FootnoteReferenceRun(id)); }
      else if (n.classList.contains('footnote-backref') || tag === 'BUTTON') continue;
      else if (tag === 'INPUT') out.push(new D.TextRun({ ...f, text: (n.checked ? '☑' : '☐') + ' ', font: 'Segoe UI Symbol' }));
      else if (tag === 'BR') out.push(new D.TextRun({ break: 1 }));
      else if (tag === 'IMG') { try { out.push(new D.ImageRun({ ...await picture(n.src, n.width || 0, n.height || 0), altText: { name: 'Picture', title: n.alt || '', description: n.alt || '' } })); } catch { out.push(new D.TextRun({ ...f, text: `[Picture: ${n.alt || 'unavailable'}]`, italics: true })); } }
      else if (tag === 'A') {
        const h = n.getAttribute('href') || '', kids = await runs(n, { ...f, color: accent, underline: { type: 'single' } });
        if (/^(https?|mailto):/i.test(h)) out.push(new D.ExternalHyperlink({ link: h, children: kids }));
        else if (h.startsWith('#') && bookmarks.has('d-' + decodeURIComponent(h.slice(1)))) out.push(new D.InternalHyperlink({ anchor: mark('d-' + decodeURIComponent(h.slice(1))), children: kids }));
        else out.push(...await runs(n, f));
      } else {
        const g = { ...f };
        if (/^(STRONG|B)$/.test(tag)) g.bold = true; if (/^(EM|I|CITE)$/.test(tag)) g.italics = true; if (/^(S|DEL)$/.test(tag)) g.strike = true; if (/^(U|INS)$/.test(tag)) g.underline = {};
        if (/^(CODE|KBD|SAMP)$/.test(tag)) { g.font = MONO; g.size = 19; g.shading = { type: 'clear', fill: 'EEF2F6', color: 'auto' }; }
        if (tag === 'MARK') g.shading = { type: 'clear', fill: 'FFE9A8', color: 'auto' }; if (tag === 'SUP') g.superScript = true; if (tag === 'SUB') g.subScript = true;
        out.push(...await runs(n, g));
      }
    }
    return out;
  }
  const isBlock = n => n.nodeType === 1 && /^(P|DIV|UL|OL|BLOCKQUOTE|TABLE|PRE|H[1-6]|HR|DL|SECTION|DETAILS|SUMMARY|FIGURE|ARTICLE)$/.test(n.tagName) || n.nodeType === 1 && n.classList.contains('mermaid');

  function code(pre) {
    // carry the on-screen syntax colors across, line by line
    const lines = [[]], w = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const c = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(n.parentElement).color), color = c && !colors.dark ? c.slice(1).map(v => (+v).toString(16).padStart(2, '0')).join('') : ink;
      n.data.split('\n').forEach((t, i) => { if (i) lines.push([]); if (t) lines.at(-1).push(new D.TextRun({ text: t.replace(/\t/g, '    '), font: MONO, size: 19, color })); });
    }
    while (lines.length > 1 && !lines.at(-1).length) lines.pop();
    return box(lines.map(l => new D.Paragraph({ children: l, spacing: { before: 0, after: 0, line: 264, lineRule: 'auto' }, alignment: 'left' })), 'F1F4F8');
  }
  const box = (children, fill, bar) => [new D.Table({ width: FULL, borders: { top: none, bottom: none, right: none, left: bar ? { style: D.BorderStyle.SINGLE, size: 18, color: bar } : none, insideHorizontal: none, insideVertical: none }, rows: [new D.TableRow({ children: [new D.TableCell({ children, shading: { type: 'clear', fill, color: 'auto' }, margins: { top: 110, bottom: 110, left: 180, right: 180 } })] })] }), gap()];
  const gap = () => new D.Paragraph({ children: [], spacing: { before: 0, after: 0, line: 160, lineRule: 'exact' } });

  async function blocks(parent, c = {}) {
    const out = []; let loose = [];
    const p = { indent: c.indent ? { left: c.indent } : undefined, border: c.quote ? { left: { style: D.BorderStyle.SINGLE, size: 12, color: 'C3CBD6', space: 12 } } : undefined };
    const f = c.quote ? { color: SOFT } : {};
    const flushLoose = async () => { if (loose.some(n => n.nodeType === 1 || n.data?.trim())) { const h = document.createElement('p'); h.append(...loose.map(n => n.cloneNode(true))); [...h.querySelectorAll('input')].forEach((i, j) => i.checked = [...loose].flatMap(n => n.nodeType === 1 ? [n, ...n.querySelectorAll('input')] : []).filter(n => n.tagName === 'INPUT')[j]?.checked); out.push(new D.Paragraph({ ...p, ...(c.first?.() || {}), children: await runs(h, f) })); } loose = []; };
    for (const n of parent.childNodes) {
      if (!isBlock(n)) { if (n.nodeType === 1 || n.nodeType === 3) loose.push(n); continue; }
      await flushLoose(); const t = n.tagName;
      if (/^footnotes/.test(n.className)) continue;
      if (/^H[1-6]$/.test(t)) out.push(new D.Paragraph({ ...p, heading: D.HeadingLevel['HEADING_' + t[1]], children: [new D.Bookmark({ id: mark(n.id), children: await runs(n) })] }));
      else if (t === 'P' || t === 'SUMMARY') out.push(new D.Paragraph({ ...p, ...(c.first?.() || {}), children: await runs(n, t === 'SUMMARY' ? { bold: true } : f) }));
      else if (t === 'HR') out.push(new D.Paragraph({ children: [], border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: 'C3CBD6', space: 1 } } }));
      else if (n.classList.contains('math')) out.push(new D.Paragraph({ children: [equation(n, true)], alignment: 'center' }));
      else if (n.classList.contains('mermaid')) {
        const svg = n.querySelector('svg'); if (!svg) { out.push(new D.Paragraph(n.textContent)); continue; }
        const vb = svg.viewBox.baseVal, w = vb.width || svg.clientWidth, h = vb.height || svg.clientHeight, s = svg.cloneNode(true); s.setAttribute('width', w); s.setAttribute('height', h); s.style.maxWidth = 'none';
        try { out.push(new D.Paragraph({ alignment: 'center', children: [new D.ImageRun({ ...await picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s)), w, h, true), altText: { name: 'Diagram', title: 'Diagram', description: svg.textContent.replace(/\s+/g, ' ').slice(0, 200) } })] })); }
        catch { out.push(new D.Paragraph({ children: [new D.TextRun({ text: '[This diagram could not be converted]', italics: true })] })); }
      }
      else if (n.classList.contains('code')) out.push(...code(n.querySelector('pre')));
      else if (t === 'PRE') out.push(...code(n));
      else if (n.classList.contains('callout')) { const k = [...n.classList].find(k => tone[k]) || 'note', inner = n.cloneNode(true), head = inner.querySelector('.callout-title'); head.remove(); out.push(...box([new D.Paragraph({ spacing: { before: 0, after: 60 }, children: [new D.TextRun({ text: head.textContent, bold: true, color: tone[k], font: headFont })] }), ...await blocks(inner)], 'F3F6F9', tone[k])); }
      else if (t === 'BLOCKQUOTE') out.push(...await blocks(n, { indent: (c.indent || 0) + 360, quote: true }));
      else if (t === 'UL' || t === 'OL') out.push(...await list(n, c.level || 0, c));
      else if (t === 'TABLE') out.push(...await table(n));
      else if (t === 'DL') out.push(...(await Promise.all([...n.children].map(async r => new D.Paragraph({ spacing: { after: 40 }, children: [new D.TextRun({ text: (r.querySelector('dt')?.textContent || '') + ': ', color: SOFT }), new D.TextRun(r.querySelector('dd')?.textContent || r.textContent)] })))), gap());
      else out.push(...await blocks(n, c));
    }
    await flushLoose(); return out;
  }
  async function list(l, level, c) {
    const out = [], lv = Math.min(level, 8); let ref;
    if (l.tagName === 'OL') { ref = 'n' + ++nNum; numbering.push({ reference: ref, levels: Array.from({ length: 9 }, (_, i) => ({ level: i, format: ['decimal', 'lowerLetter', 'lowerRoman'][i % 3], text: `%${i + 1}.`, start: i === lv ? l.start || 1 : 1, alignment: 'left', style: { paragraph: { indent: { left: 460 * (i + 1), hanging: 360 } } } })) }); }
    for (const li of l.children) {
      let used = false; const task = li.classList.contains('task'), left = 460 * (lv + 1);
      const first = () => { if (used) return { indent: { left }, spacing: { after: 80 } }; used = true; return { spacing: { before: 0, after: 80 }, border: undefined, ...(task ? { indent: { left, hanging: 360 } } : ref ? { numbering: { reference: ref, level: lv }, indent: undefined } : { numbering: { reference: 'dots', level: lv }, indent: undefined }) }; };
      out.push(...await blocks(li, { level: level + 1, indent: left, first, quote: false }));
    }
    return out;
  }
  async function table(t) {
    const line = (s, c) => ({ style: D.BorderStyle.SINGLE, size: s, color: c }), rows = [];
    for (const r of t.rows) { const head = r.parentElement.tagName === 'THEAD'; rows.push(new D.TableRow({ tableHeader: head, cantSplit: true, children: await Promise.all([...r.cells].map(async cell => new D.TableCell({ columnSpan: cell.colSpan, rowSpan: cell.rowSpan, margins: { top: 70, bottom: 70, left: 60, right: 140 }, borders: { top: none, left: none, right: none, bottom: head ? line(12, ink) : line(4, 'D5DAE1') }, children: [new D.Paragraph({ spacing: { before: 0, after: 0 }, alignment: /center|right/.exec(cell.style.textAlign)?.[0] || 'left', children: await runs(cell, cell.tagName === 'TH' ? { bold: true, font: headFont, size: 20 } : { size: 21 }) })] }))) })); }
    return [new D.Table({ rows, width: FULL }), gap()];
  }

  for (const li of page.querySelectorAll('.footnotes li')) { const id = +(/fn(\d+)/.exec(li.id)?.[1] || 0); if (id) { footnotes[id] = { children: [] }; footnotes[id].children = await blocks(li); } }
  const children = await blocks(page);
  const size = { Letter: [12240, 15840], Legal: [12240, 20160], A4: [11906, 16838], A5: [8391, 11906] }[paper] || [12240, 15840];
  const H = (sz, before, color = ink) => ({ run: { font: headFont, bold: true, size: sz, color }, paragraph: { spacing: { before, after: 120, line: 252, lineRule: 'auto' }, keepNext: true } });
  const doc = new D.Document({
    title, creator: '', numbering: { config: [{ reference: 'dots', levels: Array.from({ length: 9 }, (_, i) => ({ level: i, format: 'bullet', text: ['•', '–'][i % 2], alignment: 'left', style: { paragraph: { indent: { left: 460 * (i + 1), hanging: 360 } } } })) }, ...numbering] }, footnotes,
    styles: { default: { document: { run: { font: bodyFont, size: 22, color: ink }, paragraph: { spacing: { after: 160, line: Math.round(240 * Math.min(1.5, lineSpacing * .78)), lineRule: 'auto' }, alignment: justify ? 'both' : 'left' } }, heading1: H(40, 360), heading2: H(29, 320), heading3: H(24, 260), heading4: H(22, 220), heading5: H(20, 200, SOFT), heading6: H(20, 200, SOFT) } },
    sections: [{ properties: { page: { size: { width: size[0], height: size[1] }, margin: { top: 1300, bottom: 1300, left: 1360, right: 1360 } } }, children }]
  });
  return new Uint8Array(await (await D.Packer.toBlob(doc)).arrayBuffer());
}
