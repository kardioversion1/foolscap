// paper: page, desk: surrounding chrome, ink: text, accent: links and controls, margin: the ruled line
export const THEMES = {
  foolscap:  { name: 'Foolscap',    paper: '#FDFEFF', desk: '#E4EBF3', ink: '#1C2B45', accent: '#2B5FA8', margin: '#D9596F' },
  legal:     { name: 'Legal pad',   paper: '#FCF5BF', desk: '#EADF94', ink: '#232B4A', accent: '#2E4A9E', margin: '#CF4A5C' },
  plain:     { name: 'Plain',       paper: '#FFFFFF', desk: '#EFEFEF', ink: '#1A1A1A', accent: '#0B57D0', margin: '#C9C9C9' },
  meadow:    { name: 'Field book',  paper: '#EFF4E6', desk: '#DBE5CB', ink: '#24331F', accent: '#3F6B22', margin: '#B5652F' },
  night:     { name: 'Night shift', paper: '#18222F', desk: '#111923', ink: '#D3DDE8', accent: '#8FBCEB', margin: '#D9788A', dark: true },
  blueprint: { name: 'Blueprint',   paper: '#123A63', desk: '#0D2E50', ink: '#E4EFFA', accent: '#FFD479', margin: '#7FB4E6', dark: true },
  darkroom:  { name: 'Darkroom',    paper: '#1D1414', desk: '#140D0D', ink: '#E6D3CE', accent: '#F0917F', margin: '#A33A33', dark: true },
  black:     { name: 'Black',       paper: '#000000', desk: '#161616', ink: '#E8E8E8', accent: '#9CC2FF', margin: '#4A4A4A', dark: true }
};
export const isDark = hex => { const n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) < 128; };

const V = (pkg, stem, w = 'opsz') => ['normal', 'italic'].map(s => ({ url: `fonts/${stem}-latin-${w}-${s}.woff2`, pkg: `@fontsource-variable/${pkg}`, style: s, weight: '200 900' }));
export const FONTS = {
  literata:  { name: 'Literata', stack: '"Literata", Georgia, serif', files: V('literata', 'literata') },
  source:    { name: 'Source Serif', stack: '"Source Serif", Georgia, serif', files: V('source-serif-4', 'source-serif-4') },
  newsreader:{ name: 'Newsreader', stack: '"Newsreader", Georgia, serif', files: V('newsreader', 'newsreader') },
  schibsted: { name: 'Schibsted Grotesk', stack: '"Schibsted Grotesk", system-ui, sans-serif', files: V('schibsted-grotesk', 'schibsted-grotesk', 'wght') },
  atkinson:  { name: 'Atkinson Hyperlegible', stack: '"Atkinson Hyperlegible", system-ui, sans-serif', files: [400, 700].flatMap(w => ['normal', 'italic'].map(s => ({ url: `fonts/atkinson-hyperlegible-latin-${w}-${s}.woff2`, pkg: '@fontsource/atkinson-hyperlegible', style: s, weight: String(w) }))) },
  mono:      { name: 'JetBrains Mono', stack: '"JetBrains Mono", ui-monospace, monospace', files: V('jetbrains-mono', 'jetbrains-mono', 'wght') },
  system:    { name: 'System font', stack: 'system-ui, sans-serif', files: [] }
};
export const fontFace = keys => [...new Set(keys)].flatMap(k => (FONTS[k]?.files || []).map(f =>
  `@font-face{font-family:"${FONTS[k].name}";font-style:${f.style};font-weight:${f.weight};font-display:swap;src:url(${f.url}) format("woff2")}`)).join('\n');

export const DEFAULTS = {
  theme: 'foolscap', auto: false, darkTheme: 'night', custom: {}, body: 'literata', head: 'schibsted', ownFont: '',
  size: 18, width: 68, leading: 1.6, marginLine: true, marks: true, justify: false, css: '', autosave: false, sidebar: true, pane: 'files', folder: null, recent: [], paper: 'Letter'
};
