const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, net, nativeTheme, clipboard, ClipboardItem } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { pathToFileURL } = require('url');

const MAC = process.platform === 'darwin';
const MD = /\.(md|markdown|mdown|mkdn?|mdx|txt)$/i;
const IMG = /\.(png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i;
const DIST = path.join(__dirname, '..', 'app');

protocol.registerSchemesAsPrivileged([
  { scheme: 'foolscap', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);
if (process.platform === 'win32') app.setAppUserModelId('io.github.kardioversion1.foolscap');

let win = null, ready = false, closing = false, quitting = false;
let pending = [];
const writable = new Set();   // files the person opened or chose; only these can be written
const known = new Map();      // path -> raw text last read or written
const watched = new Map();

const store = name => path.join(app.getPath('userData'), name);
const loadJSON = (name, d) => { try { return JSON.parse(fs.readFileSync(store(name), 'utf8')); } catch { return d; } };
function saveJSON(name, v) {
  const f = store(name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(v));
  fs.renameSync(f + '.tmp', f);
}

function argFiles(argv, cwd) {
  return argv.slice(1).filter(a => !a.startsWith('-') && MD.test(a)).map(a => path.resolve(cwd, a)).filter(f => fs.existsSync(f));
}
function openExternally(files) {
  if (!files.length) return;
  if (win && ready) { files.forEach(f => win.webContents.send('open', f)); if (win.isMinimized()) win.restore(); win.focus(); }
  else { pending.push(...files); if (app.isReady() && !win) createWindow(); }
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv, cwd) => {
  const f = argFiles(argv, cwd);
  if (f.length) openExternally(f);
  else if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.on('open-file', (e, f) => { e.preventDefault(); openExternally([f]); });
pending.push(...argFiles(process.argv, process.cwd()));

function watch(p) {
  if (watched.has(p)) return;
  const cb = async (cur, prev) => {
    if (cur.mtimeMs === prev.mtimeMs) return;
    try {
      const { raw, text } = await readText(p);
      if (raw === known.get(p)) return;
      known.set(p, raw);
      win?.webContents.send('changed', { path: p, text });
    } catch { if (!cur.mtimeMs) win?.webContents.send('gone', p); }
  };
  fs.watchFile(p, { interval: 1500 }, cb);
  watched.set(p, cb);
}
async function readText(p) {
  const buf = await fsp.readFile(p);
  if (buf.length > 20e6) throw new Error('This file is over 20 MB, which is too large to open here.');
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf); }
  catch { throw new Error('This file is not saved as UTF-8 text, so opening it could damage it. Re-save it as UTF-8 first.'); }
  return { raw, text: raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') };
}
// Keep the file's own line endings and byte-order mark.
function encode(text, before) {
  let out = text;
  if (before && /\r\n/.test(before)) out = out.replace(/\n/g, '\r\n');
  if (before && before.startsWith('\uFEFF')) out = '\uFEFF' + out;
  return out;
}

const handlers = {
  init() {
    ready = true;
    const files = pending; pending = [];
    return { platform: process.platform, version: app.getVersion(), settings: loadJSON('settings.json', {}), session: loadJSON('session.json', null), files };
  },
  async openDialog() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'mdx', 'txt'] }] });
    return r.filePaths;
  },
  async folderDialog() {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.filePaths[0] || null;
  },
  async read(p) {
    if (!MD.test(p)) return { error: 'Foolscap opens Markdown and plain text files.' };
    p = path.resolve(p);
    try {
      const { raw, text } = await readText(p);
      writable.add(p); known.set(p, raw); watch(p); app.addRecentDocument(p);
      return { path: p, text };
    } catch (e) { return { path: p, error: e.code === 'ENOENT' ? 'This file has been moved or deleted.' : e.message }; }
  },
  async save(p, text, force) {
    if (!writable.has(p)) return { error: 'Choose Save As to pick where this file goes.' };
    try {
      let disk = null;
      try { disk = (await readText(p)).raw; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (!force && disk !== null && known.has(p) && disk !== known.get(p)) return { conflict: true };
      const out = encode(text, disk ?? known.get(p));
      await fsp.writeFile(p, out, 'utf8');
      known.set(p, out);
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  },
  async saveAs(text, suggested) {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggested, filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }] });
    if (r.canceled || !r.filePath) return null;
    const p = MD.test(r.filePath) ? r.filePath : r.filePath + '.md';
    try { await fsp.writeFile(p, text, 'utf8'); } catch (e) { return { error: e.message }; }
    writable.add(p); known.set(p, text); watch(p); app.addRecentDocument(p);
    return { path: p };
  },
  forget(p) { const cb = watched.get(p); if (cb) { fs.unwatchFile(p, cb); watched.delete(p); } },
  async list(dir) {
    try {
      const ents = await fsp.readdir(dir, { withFileTypes: true });
      const cmp = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
      const keep = ents.filter(e => !e.name.startsWith('.') && e.name !== 'node_modules');
      return {
        dirs: keep.filter(e => e.isDirectory()).sort(cmp).map(e => ({ name: e.name, path: path.join(dir, e.name) })),
        files: keep.filter(e => !e.isDirectory() && MD.test(e.name)).sort(cmp).map(e => ({ name: e.name, path: path.join(dir, e.name) }))
      };
    } catch (e) { return { error: e.message, dirs: [], files: [] }; }
  },
  async walk(dir) {
    const out = [], queue = [dir]; let seen = 0;
    while (queue.length && out.length < 4000 && seen++ < 3000) {
      const r = await handlers.list(queue.shift());
      out.push(...r.files); queue.push(...r.dirs.map(d => d.path));
    }
    return out;
  },
  settings(v) { saveJSON('settings.json', v); },
  session(v) { saveJSON('session.json', v); },
  async ask({ message, detail, buttons }) {
    const r = await dialog.showMessageBox(win, { type: 'question', message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, noLink: true });
    return r.response;
  },
  async pdf(suggested, size) {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggested, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled) return null;
    try {
      const buf = await win.webContents.printToPDF({ pageSize: size, printBackground: true, margins: { top: .8, bottom: .8, left: .85, right: .85 }, generateDocumentOutline: true, generateTaggedPDF: true });
      await fsp.writeFile(r.filePath, buf);
      return { path: r.filePath };
    } catch (e) { return { error: e.message }; }
  },
  print() { return new Promise(res => win.webContents.print({ printBackground: true }, ok => res(ok))); },
  async exportHtml(html, suggested) {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggested, filters: [{ name: 'Web page', extensions: ['html'] }] });
    if (r.canceled) return null;
    try { await fsp.writeFile(r.filePath, html, 'utf8'); return { path: r.filePath }; } catch (e) { return { error: e.message }; }
  },
  async exportWord(bytes, suggested) {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggested, filters: [{ name: 'Word document', extensions: ['docx'] }] });
    if (r.canceled) return null;
    try { await fsp.writeFile(r.filePath, Buffer.from(bytes)); return { path: r.filePath }; }
    catch (e) { return { error: /EBUSY|EPERM/.test(e.code) ? 'That file is open in another program. Close it and try again.' : e.message }; }
  },
  async saveImage(doc, bytes, ext, stem) {
    if (!writable.has(doc) || !IMG.test('.' + ext)) return { error: 'Save the document first, then add the image.' };
    try {
      const dir = path.join(path.dirname(doc), 'assets');
      await fsp.mkdir(dir, { recursive: true });
      const base = (stem || 'image').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'image';
      for (let n = 0; ; n++) {
        const name = `${base}${n ? '-' + n : ''}.${ext}`;
        try { await fsp.writeFile(path.join(dir, name), Buffer.from(bytes), { flag: 'wx' }); return { rel: 'assets/' + name }; }
        catch (e) { if (e.code !== 'EEXIST') throw e; }
      }
    } catch (e) { return { error: e.message }; }
  },
  copy(html, text) { return clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': text })]); },
  reveal(p) { shell.showItemInFolder(p); },
  external(url) { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); },
  closeOk() { closing = true; win?.close(); if (quitting) app.quit(); },
  closeCancel() { quitting = false; },
  dark(v) { nativeTheme.themeSource = v; }
};
for (const [k, fn] of Object.entries(handlers)) {
  ipcMain.handle(k, (e, ...a) => {
    if (e.senderFrame !== win?.webContents.mainFrame) throw new Error('blocked');
    return fn(...a);
  });
}

function createWindow() {
  const b = loadJSON('window.json', { width: 1240, height: 820 });
  ready = false; closing = false;
  win = new BrowserWindow({
    ...b, minWidth: 560, minHeight: 400, show: false, title: 'Foolscap',
    titleBarStyle: MAC ? 'hiddenInset' : 'default', trafficLightPosition: { x: 16, y: 15 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('foolscap://app/index.html');
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { handlers.external(url); return { action: 'deny' }; });
  wc.on('will-navigate', e => e.preventDefault());
  wc.session.setPermissionRequestHandler((_w, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  wc.on('context-menu', (_e, p) => {
    const t = [];
    if (p.misspelledWord) {
      p.dictionarySuggestions.slice(0, 5).forEach(s => t.push({ label: s, click: () => wc.replaceMisspelling(s) }));
      t.push({ label: 'Add to dictionary', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
    }
    if (p.isEditable) t.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' });
    else if (p.selectionText) t.push({ role: 'copy' });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
  wc.on('render-process-gone', () => { closing = true; });
  win.on('close', e => {
    if (!win.isMaximized() && !win.isFullScreen()) saveJSON('window.json', win.getBounds());
    if (!closing && ready) { e.preventDefault(); wc.send('close-request'); }
  });
  win.on('closed', () => { win = null; ready = false; for (const [p, cb] of watched) fs.unwatchFile(p, cb); watched.clear(); });
}

function buildMenu() {
  const c = (label, cmd, accelerator) => ({ label, accelerator, click: () => win ? win.webContents.send('cmd', cmd) : createWindow() });
  const sep = { type: 'separator' };
  const T = [
    ...(MAC ? [{ label: 'Foolscap', submenu: [{ role: 'about' }, sep, c('Appearance…', 'appearance', 'Cmd+,'), sep, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, sep, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      c('New', 'new', 'CmdOrCtrl+N'), c('Open…', 'open', 'CmdOrCtrl+O'), c('Open Folder…', 'openFolder', 'CmdOrCtrl+Shift+O'), c('Go to File…', 'quick', 'CmdOrCtrl+Shift+P'), sep,
      c('Save', 'save', 'CmdOrCtrl+S'), c('Save As…', 'saveAs', 'CmdOrCtrl+Shift+S'), sep,
      c('Export as PDF…', 'pdf', 'CmdOrCtrl+Shift+E'), c('Export as Word…', 'word'), c('Export as Web Page…', 'html'), c('Print…', 'print', 'CmdOrCtrl+P'), sep,
      c('Show in Folder', 'reveal'), c('Close Tab', 'closeTab', 'CmdOrCtrl+W'), ...(MAC ? [] : [sep, { role: 'quit' }])] },
    { label: 'Edit', submenu: [
      c('Undo', 'undo', 'CmdOrCtrl+Z'), c('Redo', 'redo', MAC ? 'Cmd+Shift+Z' : 'Ctrl+Y'), sep, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, sep,
      c('Copy Formatted Document', 'copyRich', 'CmdOrCtrl+Shift+C'), c('Find…', 'find', 'CmdOrCtrl+F')] },
    { label: 'Format', submenu: [
      c('Bold', 'f:bold', 'CmdOrCtrl+B'), c('Italic', 'f:italic', 'CmdOrCtrl+I'), c('Strikethrough', 'f:strike'), c('Code', 'f:code'), c('Link', 'f:link', 'CmdOrCtrl+K'), sep,
      c('Heading 1', 'f:h1', 'CmdOrCtrl+Alt+1'), c('Heading 2', 'f:h2', 'CmdOrCtrl+Alt+2'), c('Heading 3', 'f:h3', 'CmdOrCtrl+Alt+3'), sep,
      c('Bulleted List', 'f:ul'), c('Numbered List', 'f:ol'), c('Checklist', 'f:task'), c('Quote', 'f:quote'), c('Table', 'f:table'), c('Code Block', 'f:block')] },
    { label: 'View', submenu: [
      c('Read', 'mode:read', 'CmdOrCtrl+1'), c('Edit', 'mode:edit', 'CmdOrCtrl+2'), c('Side by Side', 'mode:both', 'CmdOrCtrl+3'), sep,
      c('Sidebar', 'sidebar', 'CmdOrCtrl+\\'), ...(MAC ? [] : [c('Appearance…', 'appearance', 'Ctrl+,')]), c('Focus', 'focus', 'CmdOrCtrl+Shift+F'), sep,
      c('Larger Text', 'bigger', 'CmdOrCtrl+='), c('Smaller Text', 'smaller', 'CmdOrCtrl+-'), c('Default Text Size', 'normal', 'CmdOrCtrl+0'), sep, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [c('Next Tab', 'next', 'Ctrl+Tab'), c('Previous Tab', 'prev', 'Ctrl+Shift+Tab'), sep, { role: 'minimize' }, ...(MAC ? [{ role: 'zoom' }, sep, { role: 'front' }] : [])] },
    { label: 'Help', submenu: [c('Welcome and Markdown Guide', 'welcome')] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(T));
}

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (!MAC || quitting) app.quit(); });
app.on('activate', () => { if (!win) createWindow(); });
app.whenReady().then(() => {
  protocol.handle('foolscap', req => {
    const u = new URL(req.url);
    if (u.host === 'local') {
      const f = path.normalize(u.searchParams.get('p') || '');
      if (!path.isAbsolute(f) || !IMG.test(f)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(f).href)
        .then(r => new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': 'foolscap://app', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" } }))
        .catch(() => new Response('', { status: 404 }));
    }
    const f = path.join(DIST, path.normalize(decodeURIComponent(u.pathname)));
    if (u.host !== 'app' || !f.startsWith(DIST + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(f).href).catch(() => new Response('', { status: 404 }));
  });
  buildMenu();
  createWindow();
});
