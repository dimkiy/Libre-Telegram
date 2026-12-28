// Сторонние плагины: разбор файла, хранение копий, запросы в интернет только на разрешённые адреса.
// Сам код здесь не выполняется — он работает в песочнице (src/plugin-host), без доступа к аккаунту, файлам и сети.
const fs = require('fs');
const path = require('path');
const { parseAndroid, looksLike } = require('./android-plugin');

const MAX = 512 * 1024;
const PERMS = ['composer', 'send', 'messages', 'menu', 'css'];
const HOST = /^(?=.{4,120}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z]$/;
const LOCAL = /(^|\.)(local|localhost|internal|lan|home|arpa|test|invalid|onion)$/;

function parse(text) {
  if (typeof text !== 'string' || text.length > MAX) throw new Error('Файл плагина слишком большой: можно до 512 КБ');
  const code = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const head = /\/\/\s*==LibrePlugin==\s*\n([\s\S]*?)\/\/\s*==\/LibrePlugin==/.exec(code);
  if (!head && looksLike(code)) return parseAndroid(code);
  if (!head) throw new Error('Это не плагин Libre: в начале файла нет ни блока ==LibrePlugin==, ни заголовка плагина для Android');
  const f = {}, allow = [];
  for (const l of head[1].split('\n')) {
    const m = /^\s*\/\/\s*@(\w+)\s+(.+?)\s*$/.exec(l);
    if (!m) continue;
    if (m[1] === 'allow') allow.push(...m[2].split(/[\s,]+/).filter(Boolean)); else f[m[1]] ??= m[2];
  }
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(f.id || '')) throw new Error('В блоке ==LibrePlugin== нужен @id: латинские буквы, цифры и дефис, от 2 до 40 знаков');
  if (!f.name) throw new Error('В блоке ==LibrePlugin== нет @name — названия плагина');
  const list = [...new Set(allow.map((a) => a.toLowerCase()))];
  for (const a of list) {
    const host = a.startsWith('net:') ? a.slice(4) : null;
    if (host !== null ? !HOST.test(host) || LOCAL.test(host) : !PERMS.includes(a)) throw new Error(`Неизвестное разрешение «${a}». Бывают: ${PERMS.join(', ')}, net:адрес-сайта`);
  }
  const cut = (s, n) => String(s || '').slice(0, n);
  return { id: f.id, name: cut(f.name, 60), author: cut(f.author, 60), version: cut(f.version || '1.0', 20), about: cut(f.description, 200), icon: cut(f.icon, 8), allow: list, code };
}

function createPlugins(dir, fetch) {
  const file = (id) => { if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) throw new Error('неверный плагин'); return path.join(dir, id + '.plugin.js'); };
  const read = (id) => parse(fs.readFileSync(file(id), 'utf8'));
  const last = new Map();
  return {
    parse,
    list() {
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.plugin.js')); } catch { return []; }
      return names.map((n) => { try { const p = read(n.slice(0, -10)); return p.id + '.plugin.js' === n ? p : null; } catch { return null; } }).filter(Boolean);
    },
    install(text) {
      const p = parse(text);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file(p.id), p.code);
      return p;
    },
    remove(id) { fs.rmSync(file(id), { force: true }); return true; },
    path: file,
    // только https и только на сайты из @allow; без cookie, без переходов на другие адреса
    async fetch(id, url, opt = {}) {
      const u = new URL(String(url));
      const host = u.hostname.toLowerCase();
      if (u.protocol !== 'https:' || u.port || u.username || u.password) throw new Error('Можно только адреса https:// без порта');
      if (!read(id).allow.includes('net:' + host)) throw new Error(`Плагину не разрешён сайт ${host}: добавьте @allow net:${host}`);
      const now = Date.now(), seen = (last.get(id) || []).filter((t) => now - t < 60000);
      if (seen.length >= 60) throw new Error('Слишком часто: не больше 60 запросов в минуту');
      last.set(id, [...seen, now]);
      const method = String(opt.method || 'GET').toUpperCase();
      if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].includes(method)) throw new Error('Неверный метод запроса');
      const headers = {};
      for (const [k, v] of Object.entries(opt.headers || {})) if (/^[\w-]{1,60}$/.test(k) && !/^(cookie|host|origin|referer|proxy-|sec-)/i.test(k)) headers[k] = String(v).slice(0, 4096);
      const body = opt.body === undefined || opt.body === null || method === 'GET' || method === 'HEAD' ? undefined : String(opt.body).slice(0, 1024 * 1024);
      const r = await fetch(u.href, { method, headers, body, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15000) });
      const parts = [];
      let size = 0;
      if (r.body) for await (const c of r.body) { size += c.length; if (size > 2 * 1024 * 1024) throw new Error('Ответ больше 2 МБ'); parts.push(Buffer.from(c)); }
      return { ok: r.ok, status: r.status, text: Buffer.concat(parts).toString('utf8') };
    },
  };
}

module.exports = { createPlugins, parse };
