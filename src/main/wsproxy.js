// Локальный MTProto-прокси поверх WebSocket (как tg-ws-proxy): TDLib подключается к 127.0.0.1,
// а дальше трафик идёт по wss прямо на серверы Telegram (kwsN.web.telegram.org — их же использует Telegram Web).
// Посредников нет: ключи шифрования MTProto остаются у TDLib, здесь снимается только внешняя «обёртка».
const net = require('node:net');
const crypto = require('node:crypto');

const MAX_PACKET = 16 * 1024 * 1024;
const TAGS = new Set([0xeeeeeeee, 0xdddddddd]);
const ctr = (key, iv) => crypto.createCipheriv('aes-256-ctr', key, iv);
const sha256 = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();

// разбор первых 64 байт от TDLib; null — это не наш клиент
function readInit(init, secret) {
  const rev = Buffer.from(init.subarray(8, 56)).reverse();
  const dec = ctr(sha256(init.subarray(8, 40), secret), init.subarray(40, 56));
  const enc = ctr(sha256(rev.subarray(0, 32), secret), rev.subarray(32, 48));
  const plain = dec.update(init);
  const tag = plain.readUInt32LE(56);
  if (!TAGS.has(tag)) return null;
  return { dec, enc, tag, dc: plain.readInt16LE(60) };
}

// своя «обёртка» для сервера Telegram
function makeInit(tag, dc) {
  let b;
  do b = crypto.randomBytes(64);
  while (b[0] === 0xef || [0x44414548, 0x54534f50, 0x20544547, 0x4954504f, 0xeeeeeeee, 0xdddddddd, 0x02010316].includes(b.readUInt32LE(0)) || b.readUInt32LE(4) === 0);
  b.writeUInt32LE(tag, 56);
  b.writeInt16LE(dc, 60);
  const rev = Buffer.from(b.subarray(8, 56)).reverse();
  const enc = ctr(b.subarray(8, 40), b.subarray(40, 56));
  const dec = ctr(rev.subarray(0, 32), rev.subarray(32, 48));
  const sealed = enc.update(b);
  return { enc, dec, head: Buffer.concat([b.subarray(0, 56), sealed.subarray(56, 64)]) };
}

function wsHost(dc) {
  let n = Math.abs(dc) % 10000;
  if (n < 1 || n > 5) n = 2; // CDN-узлы (203) отвечают через второй дата-центр
  return `wss://kws${n}${dc < 0 ? '-1' : ''}.web.telegram.org/apiws`;
}

function createWsProxy({ port = 0, secret = '', WebSocketImpl = globalThis.WebSocket } = {}) {
  const key = /^[0-9a-f]{32}$/.test(secret) ? Buffer.from(secret, 'hex') : crypto.randomBytes(16);
  const socks = new Set();
  const stats = { active: 0, total: 0, up: 0, down: 0, errors: 0, lastError: '' };

  function serve(sock) {
    socks.add(sock);
    sock.setNoDelay(true);
    let ws = null, up = null, down = null, buf = Buffer.alloc(0), dead = false;
    const waiting = [];
    const end = (why) => {
      if (dead) return;
      dead = true;
      if (why) { stats.errors++; stats.lastError = why; }
      if (ws) stats.active--;
      socks.delete(sock);
      sock.destroy();
      try { ws?.close(); } catch { /* уже закрыт */ }
    };
    const push = (b) => {
      if (ws.readyState === 1) ws.send(b); else waiting.push(b);
      stats.up += b.length;
      if (ws.bufferedAmount > 2 * 1024 * 1024 && !sock.isPaused()) {
        sock.pause();
        const t = setInterval(() => { if (dead || ws.bufferedAmount < 512 * 1024) { clearInterval(t); if (!dead) sock.resume(); } }, 20);
      }
    };
    sock.setTimeout(20_000, () => { if (!ws) end(); });
    sock.on('error', () => end());
    sock.on('close', () => end());
    sock.on('data', (d) => {
      if (dead) return;
      if (!down) {
        buf = Buffer.concat([buf, d]);
        if (buf.length < 64) return;
        down = readInit(buf.subarray(0, 64), key);
        if (!down) { end(); return; }
        d = buf.subarray(64);
        buf = Buffer.alloc(0);
        sock.setTimeout(0);
        up = makeInit(down.tag, down.dc);
        stats.total++; stats.active++;
        ws = new WebSocketImpl(wsHost(down.dc), ['binary']);
        ws.binaryType = 'arraybuffer';
        const slow = setTimeout(() => { if (ws.readyState === 0) end('таймаут WebSocket'); }, 12_000);
        ws.onopen = () => { clearTimeout(slow); if (dead) { ws.close(); return; } ws.send(up.head); for (const b of waiting.splice(0)) ws.send(b); };
        ws.onmessage = (e) => { if (dead) return; const b = Buffer.from(e.data); stats.down += b.length; sock.write(down.enc.update(up.dec.update(b))); };
        ws.onerror = (e) => { clearTimeout(slow); end(e.message || e.error?.message || 'ошибка WebSocket'); };
        ws.onclose = () => { clearTimeout(slow); end(); };
        if (!d.length) return;
      }
      // сервер ждёт по одному пакету MTProto в кадре WebSocket — режем поток по длинам
      const plain = down.dec.update(d);
      buf = buf.length ? Buffer.concat([buf, plain]) : plain;
      let pos = 0;
      while (buf.length - pos >= 4) {
        const len = (buf.readUInt32LE(pos) & 0x7fffffff) + 4;
        if (len > MAX_PACKET) { end('неверный пакет'); return; }
        if (buf.length - pos < len) break;
        push(up.enc.update(buf.subarray(pos, pos + len)));
        pos += len;
      }
      buf = pos ? Buffer.from(buf.subarray(pos)) : buf;
    });
  }

  const server = net.createServer(serve);
  return {
    stats,
    secret: key.toString('hex'),
    get port() { return server.address()?.port || 0; },
    async start() {
      const listen = (p) => new Promise((ok, no) => {
        server.once('error', no);
        server.listen(p, '127.0.0.1', () => { server.removeListener('error', no); server.on('error', () => {}); ok(); });
      });
      // тот же порт, что в прошлый раз, если он свободен: тогда TDLib подключается сразу после запуска
      try { await listen(port); } catch { await listen(0); }
      return this.port;
    },
    stop() { for (const s of [...socks]) s.destroy(); server.close(); },
  };
}

module.exports = { createWsProxy, readInit, makeInit, wsHost };
