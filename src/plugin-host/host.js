// Песочница плагина. Страница открыта в изолированной рамке без адреса, доступа к Libre и сети (CSP: default-src 'none'),
// а код плагина работает ещё глубже — в отдельном потоке: зависший плагин не подвесит переписку.
'use strict';
const API = `'use strict';(() => {
  const wait = new Map(), fns = new Map(); let n = 0;
  const call = (m, ...a) => new Promise((ok, bad) => { const i = ++n; wait.set(i, [ok, bad]); try { postMessage({ i, m, a }); } catch (e) { wait.delete(i); bad(e); } });
  const reg = (m, fn, ...a) => { if (typeof fn !== 'function') throw new TypeError('нужна функция'); const id = ++n; fns.set(id, fn); call(m, id, ...a).catch((e) => call('error', String(e.message || e))); };
  addEventListener('message', async ({ data: d }) => {
    if (d.ping) { postMessage({ pong: 1 }); return; }
    if (d.fn) { let v, e; try { v = await fns.get(d.fn)(...d.a); } catch (x) { e = String(x && x.message || x); } try { postMessage({ r: d.i, v, e }); } catch (x) { postMessage({ r: d.i, e: String(x.message) }); } return; }
    const w = wait.get(d.i); if (!w) return; wait.delete(d.i); d.e ? w[1](new Error(d.e)) : w[0](d.v);
  });
  const on = (m) => (fn) => reg(m, fn);
  self.libre = Object.freeze({
    toast: (t) => call('toast', String(t)),
    log: (...a) => call('log', a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    dialog: (o) => call('dialog', o),
    storage: Object.freeze({ get: (k, d) => call('get', String(k)).then((v) => v === undefined || v === null ? d : v), set: (k, v) => call('set', String(k), v) }),
    composer: Object.freeze({ get: () => call('composer.get'), set: (t) => call('composer.set', String(t)), button: (o, fn) => reg('composer.button', fn, o), onSend: on('composer.onSend') }),
    messages: Object.freeze({ on: on('messages.on'), menu: (title, fn) => reg('messages.menu', fn, String(title)) }),
    send: (chatId, text) => call('send', chatId, String(text)),
    css: (t) => call('css', String(t)),
    __run: on('__run'),
    fetch: (u, o) => call('fetch', String(u), o),
  });
})();`;
let worker = null;
addEventListener('message', ({ source, data }) => {
  if (source !== parent) return;
  if (data.start !== undefined && !worker) {
    const src = `${API.replace(/\n/g, ' ')}(async () => { ${data.start}\n})().then(() => postMessage({ ready: 1 }), (e) => postMessage({ fail: String(e && e.message || e) }));\n//# sourceURL=plugin.js`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e) => parent.postMessage(e.data, '*');
    worker.onerror = (e) => { e.preventDefault(); parent.postMessage({ fail: (e.message || 'ошибка') + (e.lineno ? ` (строка ${e.lineno})` : '') }, '*'); };
  } else worker?.postMessage(data);
});
parent.postMessage({ up: 1 }, '*');
