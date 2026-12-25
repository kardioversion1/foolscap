const { contextBridge, ipcRenderer, webUtils } = require('electron');
const names = ['init', 'openDialog', 'folderDialog', 'read', 'save', 'saveAs', 'forget', 'list', 'walk', 'settings', 'session', 'ask', 'pdf', 'print', 'exportHtml', 'exportWord', 'saveImage', 'copy', 'reveal', 'external', 'closeOk', 'closeCancel', 'dark'];
const api = Object.fromEntries(names.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)]));
api.on = (ch, fn) => { if (['open', 'changed', 'gone', 'cmd', 'close-request'].includes(ch)) ipcRenderer.on(ch, (_e, v) => fn(v)); };
api.pathOf = f => webUtils.getPathForFile(f);
contextBridge.exposeInMainWorld('desk', api);
