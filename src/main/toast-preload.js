// Мост для окошка уведомлений: только показ и нажатия, без доступа к TDLib.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('toastApi', {
  onShow: (cb) => ipcRenderer.on('toast:show', (_e, n) => cb(n)),
  onRemove: (cb) => ipcRenderer.on('toast:remove', (_e, ids) => cb(ids)),
  click: (id, act, text) => ipcRenderer.send('toast:click', id, act, text),
  size: (height) => ipcRenderer.send('toast:size', height),
});
