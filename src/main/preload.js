// Мост между окном и основным процессом. Окно не получает доступ к Node напрямую.
const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) {
    const e = new Error(r.error);
    e.status = r.status;
    throw e;
  }
  return r.value;
}

function on(channel, fn) {
  const h = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
}

// в чужую страницу мост не попадает
if (location.protocol === 'file:' && /\/renderer\/index\.html$/.test(location.pathname)) contextBridge.exposeInMainWorld('libre', {
  td: (req) => call('td:invoke', req),
  start: () => call('td:start'),
  restart: () => call('td:restart'),
  checkSystemProxy: () => call('proxy:system'),
  onProxyChanged: (fn) => on('libre:proxyChanged', fn),
  info: () => call('app:info'),
  qrSvg: (text) => call('qr:svg', text),
  keptAll: () => call('libre:keptAll'),
  historyAll: () => call('libre:historyAll'),
  clearTraces: () => call('libre:clearTraces'),
  win: {
    show: () => call('win:show'),
    badge: (count, png) => call('win:badge', count, png),
    flash: (on) => call('win:flash', on),
    toast: (n) => call('toast:show', n),
    icon: (png) => call('win:icon', png),
    titlebar: (color, symbol) => call('win:titlebar', color, symbol),
    toastRemove: (ids) => call('toast:remove', ids),
  },
  saveAs: (p, name) => call('file:saveAs', p, name),
  openFile: (p) => call('file:open', p),
  openPdf: (p, title) => call('pdf:open', p, title),
  saveSetup: (v) => call('setup:save', v),
  get: (k) => call('store:get', k),
  set: (k, v) => call('store:set', k, v),
  kept: (chatId) => call('libre:kept', chatId),
  history: (chatId, msgId) => call('libre:history', chatId, msgId),
  forgetKept: (chatId, msgId) => call('libre:forgetKept', chatId, msgId),
  pin: {
    has: () => call('pin:has'),
    set: (p) => call('pin:set', p),
    check: (p) => call('pin:check', p),
  },
  cloud: {
    call: (method, path, body) => call('cloud:call', method, path, body),
    upload: (method, path, file) => call('cloud:upload', method, path, file),
    server: () => call('cloud:server'),
    setServer: (v) => call('cloud:setServer', v),
    settingsInfo: () => call('settings:cloudInfo'),
    settingsSave: () => call('settings:cloudSave'),
    settingsRestore: () => call('settings:cloudRestore'),
    tgSave: () => call('settings:tgSave'),
    tgRestore: () => call('settings:tgRestore'),
    tgStatus: () => call('settings:tgStatus'),
  },
  lyrics: (q) => call('music:lyrics', q),
  phone: {
    info: () => call('phone:info'),
    import: (what) => call('phone:import', what),
    onProgress: (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on('libre:phone', f); return () => ipcRenderer.removeListener('libre:phone', f); },
  },
  pickFiles: (o) => call('file:pick', o),
  tempFile: (bytes, ext) => call('file:temp', bytes, ext),
  showFile: (p) => call('file:show', p),
  previewFiles: (paths) => call('file:preview', paths),
  stripExif: (p) => call('file:stripExif', p),
  wallImport: (p) => call('wall:import', p),
  wallRemove: (p) => call('wall:remove', p),
  importFolder: () => call('settings:importFolder'),
  translate: (text, to, engine) => call('translate', text, to, engine),
  filePath: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  openLink: (u) => call('link:open', u),
  onUpdate: (fn) => on('td:update', fn),
  onKept: (fn) => on('libre:kept', fn),
  onFocus: (fn) => on('libre:focus', fn),
  onToast: (fn) => on('libre:toast', fn),
  onTrim: (fn) => on('libre:trim', fn),
  clearWebCache: () => webFrame.clearCache(),
  memory: () => call('app:memory'),
  relaunch: () => call('app:relaunch'),
  perf: { stats: () => call('perf:stats'), clean: () => call('perf:clean') },
  net: { status: () => call('net:status'), force: (kind) => call('net:force', kind) },
  plugins: {
    list: () => call('plugins:list'), parse: (t) => call('plugins:parse', t), install: (t) => call('plugins:install', t), remove: (id) => call('plugins:remove', id),
    show: (id) => call('plugins:show', id), pick: () => call('plugins:pick'), read: (p) => call('plugins:read', p), example: () => call('plugins:example'), fetch: (id, u, o) => call('plugins:fetch', id, u, o),
  },
  theme: { load: () => call('theme:load'), save: (name, text) => call('theme:save', name, text) },
  openPaneWindow: (id) => call('pane:window', id),
  relay: (type, detail) => call('relay', type, detail),
  onRelay: (fn) => on('libre:relay', fn),
  onStored: (fn) => on('libre:stored', fn),
  onError: (fn) => on('libre:error', fn),
});
