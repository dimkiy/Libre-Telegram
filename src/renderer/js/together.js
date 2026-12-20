// «Слушать вместе» (PrizmaTogether) — совместим с Android-версией Libre.
// Ведущий отправляет трек в чат; в подписи спрятано состояние «LT1;sid;позиция;время;флаг» невидимыми символами
// и подпись обновляется при паузе, перемотке и смене трека. Друг в Libre включает этот трек — и слышит ту же секунду.
import { td, state, on } from './state.js';
import { toast } from './util.js';
import { player, trackFromMessage } from './player.js';

const HEAD_LIVE = '🎧 Слушаем вместе в Libre';
const HEAD_OVER = '🎧 Слушали вместе в Libre';
const PROTO = 'LT1;';
const BIT0 = '‌', BIT1 = '‍';
const F_PAUSED = 0, F_PLAYING = 1, F_ENDED = 2, F_NEXT = 3;
const EDIT_SPACING = 1200, RESYNC = 1500;
const api = (method, path, body) => window.libre.cloud.call(method, path, body);

let skew = 0; // серверное время Telegram минус наше
const host = { on: false, chatId: 0, sid: 0, msgId: 0, pendingId: 0, fileId: 0, prev: 0, editT: 0, lastEdit: 0, presence: 0, listeners: 0 };
const guest = { on: false, chatId: 0, msgId: 0, sid: 0, hostId: 0, selfUntil: 0, presence: 0 };
const subs = new Set();

export const together = { host, guest, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); } };
const changed = () => subs.forEach((f) => { try { f(); } catch {} });
const serverNow = () => Date.now() + skew;

function hide(text) {
  let out = '';
  for (const b of new TextEncoder().encode(text)) for (let i = 7; i >= 0; i--) out += (b >> i) & 1 ? BIT1 : BIT0;
  return out;
}

export function reveal(caption) {
  if (!caption || !caption.includes(BIT0)) return null;
  let best = -1, len = 0;
  for (let i = 0; i < caption.length;) {
    if (caption[i] === BIT0 || caption[i] === BIT1) {
      const s = i;
      while (i < caption.length && (caption[i] === BIT0 || caption[i] === BIT1)) i++;
      if (i - s > len) { len = i - s; best = s; }
    } else i++;
  }
  if (len < PROTO.length * 8 || len % 8) return null;
  const bytes = new Uint8Array(len / 8);
  for (let b = 0; b < bytes.length; b++) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | (caption[best + b * 8 + k] === BIT1 ? 1 : 0);
    bytes[b] = v;
  }
  const s = new TextDecoder().decode(bytes);
  return s.startsWith(PROTO) ? s : null;
}

export function stateOf(m) {
  if (m?.content?._ !== 'messageAudio') return null;
  const t = reveal(m.content.caption?.text);
  if (!t) return null;
  const p = t.slice(PROTO.length).split(';');
  if (p.length < 4) return null;
  const s = { sid: Number(p[0]), pos: Number(p[1]), at: Number(p[2]), flag: Number(p[3]) };
  return Number.isFinite(s.sid) && Number.isFinite(s.pos) && Number.isFinite(s.at) ? s : null;
}

function isLive(m, s) {
  if (!s || (s.flag !== F_PLAYING && s.flag !== F_PAUSED)) return false;
  if (s.flag === F_PLAYING) {
    const dur = (m.content.audio.duration || 0) * 1000;
    return dur <= 0 || s.pos + (serverNow() - s.at) < dur + 20000;
  }
  return serverNow() - s.at < 30 * 60000;
}

function hostPos(m, s) {
  let pos = s.pos + (s.flag === F_PLAYING ? Math.max(0, serverNow() - s.at) : 0);
  const dur = (m.content.audio.duration || 0) * 1000;
  return dur > 0 ? Math.min(pos, dur) : pos;
}

function stateString(flag) {
  const pos = flag === F_PLAYING || flag === F_PAUSED ? Math.round(player.audio.currentTime * 1000) : 0;
  return `${PROTO}${host.sid};${pos};${Math.round(serverNow())};${flag}`;
}

function caption(flag) {
  const hidden = hide(stateString(flag));
  const tail = { [F_PLAYING]: ' · ▶ в эфире', [F_PAUSED]: ' · ⏸ пауза', [F_NEXT]: ' · следующий трек ниже ↓' }[flag] || ' · эфир завершён';
  return (flag === F_PLAYING || flag === F_PAUSED ? HEAD_LIVE : HEAD_OVER) + hidden + tail;
}

const curFlag = () => (player.current && player.playing ? F_PLAYING : F_PAUSED);

// ---------- ведущий ----------

export async function startHosting(chatId) {
  const t = player.current;
  if (!t?.file?.remote?.id) { toast('Сначала включите трек из Telegram', 'bad'); return false; }
  if (host.on) await stopHosting(true);
  stopFollowing(false);
  Object.assign(host, { on: true, chatId, sid: 1 + Math.floor(Math.random() * 2147483646), msgId: 0, pendingId: 0, fileId: 0, prev: 0, listeners: 0 });
  await sendTrack(t);
  presenceLoop();
  toast('Эфир начался — друзья в Libre услышат трек с той же секунды');
  changed();
  return true;
}

export async function stopHosting(quiet = false) {
  if (!host.on) return;
  clearTimeout(host.editT);
  clearInterval(host.presence);
  const ids = [host.msgId, host.prev].filter(Boolean);
  host.on = false;
  for (const id of ids) await edit(id, F_ENDED).catch(() => {});
  host.msgId = host.prev = 0;
  if (!quiet) toast('Эфир завершён');
  changed();
}

async function sendTrack(t) {
  clearTimeout(host.editT);
  host.fileId = t.file.id;
  host.msgId = 0;
  const msg = await td({ _: 'sendMessage', chat_id: host.chatId, topic_id: null, reply_to: null, options: null, reply_markup: null,
    input_message_content: { _: 'inputMessageAudio', audio: { _: 'inputAudio', audio: { _: 'inputFileRemote', id: t.file.remote.id }, album_cover_thumbnail: null, duration: t.duration || 0, title: t.title || '', performer: t.performer || '' },
      caption: { _: 'formattedText', text: caption(curFlag()), entities: [] } } }).catch((e) => { toast('Не удалось отправить трек: ' + e.message, 'bad'); return null; });
  if (!msg) { host.on = false; changed(); return; }
  host.pendingId = msg.id;
  if (!msg.sending_state) onSent(msg.id);
}

function onSent(id) {
  host.msgId = id;
  host.pendingId = 0;
  host.lastEdit = Date.now();
  if (host.prev && host.prev !== id) { const p = host.prev; host.prev = 0; setTimeout(() => edit(p, F_NEXT).catch(() => {}), 1500); }
  scheduleEdit();
  changed();
}

function scheduleEdit() {
  if (!host.on || !host.msgId) return;
  clearTimeout(host.editT);
  host.editT = setTimeout(() => { host.lastEdit = Date.now(); edit(host.msgId, curFlag()).catch(() => {}); }, Math.max(150, host.lastEdit + EDIT_SPACING - Date.now()));
}

function edit(id, flag) {
  return td({ _: 'editMessageCaption', chat_id: host.chatId, message_id: id, reply_markup: null, caption: { _: 'formattedText', text: caption(flag), entities: [] }, show_caption_above_media: false });
}

function presenceLoop() {
  clearInterval(host.presence);
  const tick = async () => {
    if (!host.on || !state.me) return;
    const r = await api('GET', `/v1/together/${state.me.id}/${host.sid}`).catch(() => null);
    const n = r?.listeners?.length || 0;
    if (n !== host.listeners) { host.listeners = n; changed(); }
  };
  host.presence = setInterval(tick, 15000);
  setTimeout(tick, 4000);
}

// ---------- слушатель ----------

async function follow(m, s) {
  if (host.on) return;
  Object.assign(guest, { on: true, chatId: m.chat_id, msgId: m.id, sid: s.sid, hostId: m.sender_id?.user_id || 0 });
  guestPresence();
  apply(m, s, true);
  toast('Вы в эфире — трек играет синхронно с другом');
  changed();
}

export function stopFollowing(tell = true) {
  if (!guest.on) return;
  clearInterval(guest.presence);
  if (guest.hostId && guest.sid) api('DELETE', `/v1/together/${guest.hostId}/${guest.sid}/here`).catch(() => {});
  guest.on = false;
  if (tell) toast('Вы вышли из эфира');
  changed();
}

function guestPresence() {
  clearInterval(guest.presence);
  const tick = () => { if (guest.on && guest.hostId) api('POST', `/v1/together/${guest.hostId}/${guest.sid}/here`).catch(() => {}); };
  tick();
  guest.presence = setInterval(tick, 20000);
}

function apply(m, s, first = false) {
  if (!guest.on || s.flag === F_NEXT) return;
  const t = player.current;
  if (!t || t.chatId !== guest.chatId || t.msgId !== guest.msgId) return;
  if (s.flag === F_ENDED) { stopFollowing(false); toast('Эфир завершён'); return; }
  const dur = (m.content.audio.duration || 0) * 1000;
  const target = hostPos(m, s);
  if (dur > 0 && target >= dur - 500) return;
  guest.selfUntil = Date.now() + 1500;
  const go = () => {
    if (Math.abs(player.audio.currentTime * 1000 - target - (first ? 0 : 0)) > RESYNC) player.audio.currentTime = target / 1000;
    if (s.flag === F_PLAYING && !player.playing) player.audio.play().catch(() => {});
    else if (s.flag === F_PAUSED && player.playing) player.audio.pause();
  };
  if (player.audio.readyState >= 1) go(); else player.audio.addEventListener('loadedmetadata', go, { once: true });
}

// ---------- события ----------

export function initTogether() {
  td({ _: 'getOption', name: 'unix_time' }).then((o) => { if (o?.value) skew = Number(o.value) * 1000 - Date.now(); }).catch(() => {});

  player.addEventListener('track', async () => {
    const t = player.current;
    if (!t) { if (host.on) stopHosting(); else if (guest.on) stopFollowing(); return; }
    if (host.on) {
      if (t.file.id !== host.fileId && t.chatId !== host.chatId) { if (host.msgId) host.prev = host.msgId; sendTrack(t); }
      return;
    }
    if (guest.on && (t.chatId !== guest.chatId || t.msgId !== guest.msgId)) {
      // трек эфира закончился — ждём следующий от ведущего; иначе это выход
      if (Date.now() > guest.selfUntil) stopFollowing();
    }
    const m = await td({ _: 'getMessage', chat_id: t.chatId, message_id: t.msgId }).catch(() => null);
    if (!m || m.is_outgoing) return;
    const s = stateOf(m);
    if (s && guest.on && s.sid === guest.sid) return; // следующий трек того же эфира
    if (s && isLive(m, s)) follow(m, s);
    else if (s && serverNow() - s.at < 6 * 3600000) toast(s.flag === F_NEXT ? 'Это прошлый трек эфира — играет как обычный' : 'Эфир уже закончился — трек играет как обычный');
  });
  const hostChanged = () => { if (host.on && player.current?.file.id === host.fileId) scheduleEdit(); };
  player.addEventListener('state', () => {
    hostChanged();
    if (guest.on && Date.now() > guest.selfUntil && !player.playing && player.audio.currentTime < player.audio.duration - 1) {
      stopFollowing(false);
      toast('Вы вышли из эфира — чтобы вернуться, снова включите трек в чате');
    }
  });
  player.audio.addEventListener('seeked', () => {
    hostChanged();
    if (guest.on && Date.now() > guest.selfUntil) { stopFollowing(false); toast('Вы перемотали и вышли из эфира'); }
  });
  on('updateMessageSendSucceeded', ({ message, old_message_id }) => { if (host.on && old_message_id === host.pendingId) onSent(message.id); });
  on('updateMessageSendFailed', ({ old_message_id, error }) => { if (host.on && old_message_id === host.pendingId) { toast('Трек не отправился: ' + (error?.message || ''), 'bad'); stopHosting(true); } });
  // ведущий изменил подпись — подстраиваемся
  on('updateMessageContent', async ({ chat_id, message_id }) => {
    if (!guest.on || chat_id !== guest.chatId || message_id !== guest.msgId) return;
    const m = await td({ _: 'getMessage', chat_id, message_id }).catch(() => null);
    const s = stateOf(m);
    if (s && s.sid === guest.sid) apply(m, s);
  });
  // ведущий включил следующий трек
  on('updateNewMessage', ({ message: m }) => {
    if (!guest.on || m.chat_id !== guest.chatId || m.is_outgoing) return;
    const s = stateOf(m);
    if (!s || s.sid !== guest.sid) return;
    const t = trackFromMessage(m);
    if (!t) return;
    guest.selfUntil = Date.now() + 3000;
    guest.msgId = m.id;
    player.play([t], 0).then(() => apply(m, s, true));
    changed();
  });
  window.addEventListener('beforeunload', () => { if (host.on) stopHosting(true); if (guest.on) stopFollowing(false); });
}
