// node test/smoke.mjs <path to the installed app's executable>
// Opens a file in the real app, edits it, saves it and exports it.
import { _electron } from 'playwright-core';
import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foolscap-'));
const file = path.join(dir, 'note.md');
fs.writeFileSync(file, '# Smoke test\n\n- [ ] box\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
const app = await _electron.launch({ executablePath: process.argv[2], args: [...process.argv.slice(3), `--user-data-dir=${path.join(dir, 'data')}`, file], timeout: 90000 });
const win = await app.firstWindow();
const until = async (what, fn) => { for (let i = 0; i < 100; i++) { if (await fn()) return console.log('ok', what); await new Promise(r => setTimeout(r, 200)); } assert.fail(what); };
const send = c => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows()[0].webContents.send('cmd', c), c);

await until('opens a file', async () => (await win.locator('#page h1').allInnerTexts()).includes('Smoke test'));
await until('draws diagrams', async () => await win.locator('.mermaid svg').count() === 1);
await win.locator('li.task input').click();
await send('save');
await until('saves', () => fs.readFileSync(file, 'utf8').includes('- [x] box'));
await app.evaluate(({ dialog }, dir) => { dialog.showSaveDialog = async (_w, o) => ({ filePath: `${dir}/out.${o.filters[0].extensions[0]}` }); }, dir);
for (const [cmd, ext] of [['word', 'docx'], ['pdf', 'pdf'], ['html', 'html']]) {
  await send(cmd);
  await until(`exports ${ext}`, () => fs.existsSync(path.join(dir, 'out.' + ext)) && fs.statSync(path.join(dir, 'out.' + ext)).size > 4000);
}
await app.close();
