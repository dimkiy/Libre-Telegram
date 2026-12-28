// «Сеть»: локальный WebSocket-прокси и автоматический поиск публичных MTProto-прокси.
const { createWsProxy } = require('./wsproxy');

const TAG_WS = 'Libre: WebSocket';
const TAG_MT = 'Libre: авто-MTProto';
const LIST_URL = 'https://raw.githubusercontent.com/SoliSpirit/mtproto/master/all_proxies.txt';
const OK_STATES = new Set(['connectionStateReady', 'connectionStateUpdating']);

function parseList(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text || '').split(/\s+/)) {
    const m = /^(?:https?:\/\/t\.me\/|tg:\/\/)proxy\?(.+)$/i.exec(line.trim());
    if (!m) continue;
    const q = new URLSearchParams(m[1].replace(/&amp;/g, '&'));
    const server = (q.get('server') || '').trim(), port = Number(q.get('port')), secret = (q.get('secret') || '').replace(/ /g, '+');
    if (!/^[a-z0-9.-]{3,253}$/i.test(server) || !(port > 0 && port < 65536) || !/^[\w+/=-]{16,512}$/.test(secret)) continue;
    // список чужой: адреса внутри вашей сети не трогаем
    if (/^(localhost$|127\.|10\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(server)) continue;
    const k = server + ':' + port;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ _: 'proxy', server, port, type: { _: 'proxyTypeMtproto', secret } });
  }
  return out;
}

function createNetBoost({ getClient, getAuth, getConn, setting, load, save, onChange, fetchList, pingTimeout = 6000 }) {
  let ws = null, busy = false, timer = null, offlineSince = 0, searching = false, note = '', cooldown = 0, stopped = false;

  const online = () => OK_STATES.has(getConn()?._);
  const usable = () => {
    const a = getAuth()?._;
    return !!getClient() && !!a && !/(WaitTdlibParameters|LoggingOut|Closing|Closed)$/.test(a);
  };
  const proxies = async (c) => (await c.invoke({ _: 'getProxies' })).proxies || [];

  // сервер поднимаем до запуска TDLib, чтобы уже сохранённый прокси сразу отвечал
  async function startServer() {
    if (ws) return ws;
    const saved = load() || {};
    const w = createWsProxy({ port: saved.port || 0, secret: saved.secret || '' });
    ws = w;
    const port = await w.start();
    if (port !== saved.port || w.secret !== saved.secret) save({ port, secret: w.secret });
    return w;
  }

  async function ping(client, proxy) {
    let t;
    try {
      const r = await Promise.race([client.invoke({ _: 'pingProxy', proxy }), new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), pingTimeout); })]);
      return r.seconds;
    } catch { return 0; } finally { clearTimeout(t); }
  }

  async function dropTag(client, tag, except = 0) {
    for (const p of await proxies(client)) if (p.comment === tag && p.id !== except) await client.invoke({ _: 'removeProxy', proxy_id: p.id });
  }

  const wsProxy = () => ({ _: 'proxy', server: '127.0.0.1', port: ws.port, type: { _: 'proxyTypeMtproto', secret: 'dd' + ws.secret } });

  async function ensureWs(client) {
    await startServer();
    const list = await proxies(client);
    const want = wsProxy();
    const cur = list.find((p) => p.comment === TAG_WS && p.proxy.port === want.port);
    if (cur?.is_enabled) return;
    const added = cur ? (await client.invoke({ _: 'enableProxy', proxy_id: cur.id }), cur) : await client.invoke({ _: 'addProxy', proxy: want, enable: true, comment: TAG_WS });
    await dropTag(client, TAG_WS, added.id);
    onChange();
  }

  // ищем рабочий публичный прокси: проверяем по 12 сразу, берём самый быстрый из первых трёх ответивших
  async function search() {
    const client = getClient();
    if (searching || !client || !usable()) return false;
    searching = true;
    note = 'Загружаем список прокси…';
    onChange();
    try {
      const list = parseList(await fetchList(LIST_URL));
      if (!list.length) { note = 'Список прокси недоступен'; return false; }
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      const found = [];
      let next = 0, done = 0;
      const total = Math.min(list.length, 120);
      await Promise.all(Array.from({ length: 12 }, async () => {
        while (next < total && found.length < 3 && getClient() === client && setting('autoMtproto')) {
          const p = list[next++];
          const s = await ping(client, p);
          note = `Проверено ${++done} из ${total}, найдено ${found.length + (s ? 1 : 0)}`;
          if (s) found.push([s, p]);
        }
      }));
      if (getClient() !== client || !setting('autoMtproto')) return false;
      if (!found.length) { note = 'Рабочих прокси не нашлось — попробуем позже'; return false; }
      found.sort((a, b) => a[0] - b[0]);
      const best = found[0][1];
      const added = await client.invoke({ _: 'addProxy', proxy: best, enable: true, comment: TAG_MT });
      await dropTag(client, TAG_MT, added.id);
      offlineSince = 0;
      note = `Подключено: ${best.server} · ${Math.round(found[0][0] * 1000)} мс`;
      return true;
    } catch (e) {
      note = 'Не получилось: ' + e.message;
      return false;
    } finally {
      searching = false;
      cooldown = Date.now() + 60_000;
      onChange();
    }
  }

  async function check() {
    const client = getClient();
    const list = await proxies(client);
    const active = list.find((p) => p.is_enabled);
    const ours = !active || active.comment === TAG_WS || active.comment === TAG_MT;
    const useWs = !!setting('wsProxy'), useMt = !!setting('autoMtproto');
    if (!useWs && list.some((p) => p.comment === TAG_WS)) { await dropTag(client, TAG_WS); onChange(); }
    if (!useMt && list.some((p) => p.comment === TAG_MT)) { await dropTag(client, TAG_MT); onChange(); }
    if (!useWs && ws) { ws.stop(); ws = null; }
    if (online()) offlineSince = 0; else if (!offlineSince) offlineSince = Date.now();
    if (!ours) return; // человек сам выбрал прокси, Tor или работает системный
    if (useWs && (!active || active.comment === TAG_WS)) await ensureWs(client);
    if (useMt && !searching && offlineSince && Date.now() - offlineSince > 20_000 && Date.now() > cooldown) await search();
  }

  async function tick() {
    if (stopped || busy) return;
    clearTimeout(timer);
    busy = true;
    try { if (usable()) await check(); } catch (e) { note = e.message; }
    busy = false;
    // выключено — ничего не опрашиваем
    if (!stopped && (setting('wsProxy') || setting('autoMtproto'))) { timer = setTimeout(tick, 10_000); timer.unref?.(); }
  }

  return {
    tick, search,
    // включили в настройках: переключаемся сразу, даже если был другой прокси
    async force(kind) {
      const client = getClient();
      if (!client || !usable()) throw new Error('Telegram ещё не запущен');
      if (kind === 'ws') {
        await startServer();
        const s = await ping(client, wsProxy());
        if (!s) throw new Error('Серверы Telegram не ответили по WebSocket' + (ws?.stats.lastError ? ': ' + ws.stats.lastError : ''));
        await ensureWs(client);
        tick();
        return s;
      }
      return search();
    },
    prepare: () => (setting('wsProxy') ? startServer().catch(() => {}) : null),
    status: () => ({ ws: ws ? { ...ws.stats, port: ws.port } : null, searching, note, online: online() }),
    stop() { stopped = true; clearTimeout(timer); ws?.stop(); },
  };
}

module.exports = { createNetBoost, parseList, TAG_WS, TAG_MT };
