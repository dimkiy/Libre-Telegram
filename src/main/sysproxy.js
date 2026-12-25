// Системный прокси Windows для TDLib.
// Многие VPN работают в режиме «Прокси»: не забирают весь трафик, а только прописывают прокси в настройках Windows.
// Браузеры его читают, а TDLib — нет, и Telegram шёл мимо VPN. Здесь мы находим этот прокси и отдаём его TDLib.
const TAG = 'Системный прокси Windows';
const OK_STATES = new Set(['connectionStateReady', 'connectionStateUpdating']);

// ответ Chromium: "PROXY 127.0.0.1:10809; SOCKS5 127.0.0.1:10808; DIRECT"
function parseRules(rules) {
  const out = [];
  const add = (server, port, type) => {
    if (!out.some((p) => p.server === server && p.port === port && p.type._ === type._)) out.push({ _: 'proxy', server, port, type });
  };
  for (const part of String(rules || '').split(';')) {
    const m = /^\s*(PROXY|SOCKS5?)\s+(.+):(\d+)\s*$/i.exec(part);
    if (!m) continue;
    const server = m[2].replace(/^\[|\]$/g, ''), port = Number(m[3]);
    const socks = { _: 'proxyTypeSocks5', username: '', password: '' };
    // порт у VPN-клиентов часто смешанный (HTTP и SOCKS5 сразу), поэтому второй вариант — запасной
    if (m[1].toUpperCase() === 'PROXY') add(server, port, { _: 'proxyTypeHttp', username: '', password: '', http_only: false });
    add(server, port, socks);
  }
  return out;
}

const same = (a, b) => a.server === b.server && a.port === b.port && a.type._ === b.type._;

function createSysProxy({ getClient, getAuth, getConn, enabled, resolve, onChange, pingTimeout = 8000 }) {
  let busy = false, again = false, fails = 0, timer = null, stopped = false;

  const online = () => OK_STATES.has(getConn()?._);
  const usable = () => {
    const a = getAuth()?._;
    return !!getClient() && !!a && !/(WaitTdlibParameters|LoggingOut|Closing|Closed)$/.test(a);
  };

  async function find() {
    for (const url of ['https://telegram.org/', 'https://149.154.167.51/']) {
      const list = parseRules(await resolve(url).catch(() => ''));
      if (list.length) return list;
    }
    return [];
  }

  // прокси включаем, только если Telegram через него действительно отвечает
  async function ping(client, proxy) {
    let t;
    try {
      await Promise.race([
        client.invoke({ _: 'pingProxy', proxy }),
        new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), pingTimeout); }),
      ]);
      return true;
    } catch { return false; } finally { clearTimeout(t); }
  }

  async function check() {
    const client = getClient();
    const list = (await client.invoke({ _: 'getProxies' })).proxies || [];
    const mine = list.filter((p) => p.comment === TAG);
    const active = list.find((p) => p.is_enabled);
    if (active && active.comment !== TAG) return; // человек сам выбрал прокси или Tor
    const want = enabled() ? await find() : [];
    const drop = async (except) => {
      for (const p of mine) if (p.id !== except) await client.invoke({ _: 'removeProxy', proxy_id: p.id });
    };

    if (active && want.some((w) => same(w, active.proxy))) {
      if (online() || await ping(client, active.proxy)) { fails = 0; return; }
      if (++fails < 2) return;
    }
    fails = 0;
    for (const proxy of want) {
      if (active && same(proxy, active.proxy)) continue; // только что не ответил
      if (!(await ping(client, proxy))) continue;
      if (getClient() !== client) return;
      const added = await client.invoke({ _: 'addProxy', proxy, enable: true, comment: TAG });
      await drop(added.id);
      onChange();
      return;
    }
    // системного прокси больше нет (или он мёртв) — возвращаемся к прямому подключению
    await drop();
    if (active) onChange();
  }

  async function tick() {
    if (stopped) return;
    if (busy) { again = true; return; }
    clearTimeout(timer);
    busy = true;
    try { if (usable()) await check(); } catch { /* движок перезапускается — проверим в следующий раз */ }
    busy = false;
    if (again) { again = false; setTimeout(tick, 200); return; }
    timer = setTimeout(tick, online() ? 10000 : 3000);
    timer.unref?.();
  }

  return { tick, stop() { stopped = true; clearTimeout(timer); } };
}

module.exports = { createSysProxy, parseRules, TAG };
