// Клиент сервера Libre Cloud — порт PrizmaCloud.java.
// Вход как в Android-версии: открываем мини-приложение бота Libre, берём подписанные
// данные tgWebAppData и меняем их на токен через POST /v1/auth.

const DEFAULT_HOST = 'https://api.bestfork.online';
const DEFAULT_BOT = 'LibreGram_bot';

class LibreCloud {
  constructor(store, getClient) {
    this.store = store;
    this.getClient = getClient;
    this.authing = null;
    this.myId = 0;
  }

  host() {
    let h = (this.store.get('cloud.host') || DEFAULT_HOST).trim().replace(/\/+$/, '');
    if (!h.startsWith('http')) h = 'https://' + h;
    return h;
  }

  bot() {
    return (this.store.get('cloud.bot') || DEFAULT_BOT).replace(/^@/, '');
  }

  enabled() {
    return this.store.get('cloud.enabled') !== false;
  }

  tokenKey() {
    return `cloud.tokens.${this.myId}`;
  }

  setUser(id) {
    this.myId = id;
  }

  async initData() {
    const client = this.getClient();
    const chat = await client.invoke({ _: 'searchPublicChat', username: this.bot() });
    if (chat.type?._ !== 'chatTypePrivate') throw new Error('бот Libre не найден');
    const botId = chat.type.user_id;
    const parameters = { _: 'webAppOpenParameters', application_name: 'Libre', mode: { _: 'webAppOpenModeFullSize' } };
    let url = null;
    try {
      const app = await client.invoke({ _: 'getMainWebApp', chat_id: chat.id, bot_user_id: botId, start_parameter: '', parameters });
      url = typeof app.url === 'string' ? app.url : app.url?.url; // mainWebApp.url — объект webAppUrl
    } catch {
      // у бота нет основного мини-приложения — пробуем простое
    }
    let data = initDataOf(url);
    if (!data) {
      const res = await client.invoke({ _: 'getWebAppUrl', bot_user_id: botId, url: this.host() + '/app', parameters });
      data = initDataOf(typeof res.url === 'string' ? res.url : res.url?.url);
    }
    if (!data) throw new Error('бот Libre не выдал данные для входа');
    return data;
  }

  async token() {
    const saved = this.store.get(this.tokenKey());
    if (saved) return saved;
    if (!this.authing) {
      this.authing = (async () => {
        const init = await this.initData();
        const res = await fetch(this.host() + '/v1/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ init_data: init }),
        });
        const json = await res.json();
        if (!res.ok || !json.token) throw new Error(json.error || `ошибка входа ${res.status}`);
        this.store.set(this.tokenKey(), json.token);
        return json.token;
      })().finally(() => { this.authing = null; });
    }
    return this.authing;
  }

  // Вызов API. body: объект (JSON) или Buffer (загрузка файла).
  async call(method, path, body, retry = true) {
    if (!this.enabled()) throw new Error('Libre Cloud выключен в настройках');
    const token = await this.token();
    const headers = { Authorization: 'Bearer ' + token };
    let payload;
    if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
      payload = body;
      headers['Content-Type'] = 'application/octet-stream';
    } else if (body !== undefined && body !== null) {
      payload = bigStringify(body);
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(this.host() + path, { method, headers, body: payload });
    if (res.status === 401 && retry) {
      this.store.set(this.tokenKey(), null);
      return this.call(method, path, body, false);
    }
    let json = {};
    try { json = bigParse(await res.text()); } catch { /* пустой ответ */ }
    if (!res.ok) {
      const err = new Error(json.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  // Скачать двоичный ответ (облачная копия настроек с телефона).
  async raw(path, retry = true) {
    if (!this.enabled()) throw new Error('Libre Cloud выключен в настройках');
    const token = await this.token();
    const res = await fetch(this.host() + path, { headers: { Authorization: 'Bearer ' + token } });
    if (res.status === 401 && retry) {
      this.store.set(this.tokenKey(), null);
      return this.raw(path, false);
    }
    if (!res.ok) {
      const err = new Error(res.status === 404 ? 'none' : `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return Buffer.from(await res.arrayBuffer());
  }

  // Публичные запросы без токена (тексты песен, курсы).
  async open(path, params) {
    const qs = new URLSearchParams(params || {}).toString();
    const res = await fetch(this.host() + path + (qs ? '?' + qs : ''));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  logout() {
    this.store.set(this.tokenKey(), null);
  }
}

function initDataOf(url) {
  if (!url) return null;
  const hash = url.indexOf('#');
  const frag = hash >= 0 ? url.slice(hash + 1) : url;
  for (const part of frag.split('&')) {
    if (part.startsWith('tgWebAppData=')) {
      try {
        return decodeURIComponent(part.slice('tgWebAppData='.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

module.exports = { LibreCloud, DEFAULT_HOST, DEFAULT_BOT };

// Telegram-id подарков и документов — 64-битные; в JS-числах они теряют точность.
// Отправка: строка "#big:<цифры>" уходит в JSON как настоящее число (как у Android-версии).
function bigStringify(v) {
  return JSON.stringify(v).replace(/"#big:(-?\d{1,20})"/g, '$1');
}
// Приём: числа длиннее 15 цифр превращаем в строки до разбора, остальные — как есть.
function bigParse(text) {
  if (!text) return {};
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') { out += text[++i] ?? ''; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '-' || (c >= '0' && c <= '9')) {
      let j = i;
      while (j < text.length && /[-+0-9.eE]/.test(text[j])) j++;
      const num = text.slice(i, j);
      out += /^-?\d{16,}$/.test(num) ? '"' + num + '"' : num;
      i = j - 1;
      continue;
    }
    out += c;
  }
  return JSON.parse(out);
}

module.exports.bigParse = bigParse;
module.exports.bigStringify = bigStringify;
