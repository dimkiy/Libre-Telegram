// Запись голосовых: микрофон → Opus → файл .ogg, такой же, как делает Telegram. Всё кодируется на вашем компьютере.
import { h, duration, toast, modal } from './util.js';
import { td, state, on } from './state.js';
import { icon } from './icons.js';
import { moving } from './motion.js';
import { voice } from './voice.js';
import { player } from './player.js';

let rec = null;
export const recording = () => !!rec;

// ---------- контейнер Ogg ----------
const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; return c >>> 0; });
export function oggOpus(packets, head, channels = 1, serial = (Math.random() * 2 ** 32) >>> 0) {
  const out = [];
  let seq = 0;
  const page = (list, granule, flags) => {
    const lace = [];
    for (const p of list) { let n = p.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); }
    const size = list.reduce((s, p) => s + p.length, 0), b = new Uint8Array(27 + lace.length + size), v = new DataView(b.buffer);
    b.set([79, 103, 103, 83, 0, flags]);
    v.setUint32(6, granule >>> 0, true);
    v.setUint32(10, Math.floor(granule / 2 ** 32), true);
    v.setUint32(14, serial, true);
    v.setUint32(18, seq++, true);
    b[26] = lace.length;
    b.set(lace, 27);
    let o = 27 + lace.length;
    for (const p of list) { b.set(p, o); o += p.length; }
    let c = 0;
    for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]) >>> 0;
    v.setUint32(22, c, true);
    out.push(b);
  };
  if (!head) { head = new Uint8Array(19); head.set([...'OpusHead'].map((c) => c.charCodeAt(0))); head[8] = 1; head[9] = channels; new DataView(head.buffer).setUint16(10, 312, true); new DataView(head.buffer).setUint32(12, 48000, true); }
  const tags = new Uint8Array(8 + 4 + 5 + 4);
  tags.set([...'OpusTags'].map((c) => c.charCodeAt(0)));
  tags[8] = 5;
  tags.set([...'Libre'].map((c) => c.charCodeAt(0)), 12);
  page([head], 0, 2);
  page([tags], 0, 0);
  let g = 0;
  for (let i = 0; i < packets.length; i += 50) {
    const part = packets.slice(i, i + 50);
    g += part.reduce((s, p) => s + p.samples, 0);
    page(part.map((p) => p.data), g, i + 50 >= packets.length ? 4 : 0);
  }
  return new Uint8Array(out.reduce((a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }, new Uint8Array(0)));
}
// 100 столбиков по 5 бит — в таком виде Telegram хранит волну
export function packWave(levels) {
  const n = 100, top = Math.max(0.05, ...levels), b = new Uint8Array(Math.ceil((n * 5) / 8) + 1);
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * levels.length) / n), z = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / n));
    const v = Math.min(31, Math.round((Math.max(0, ...levels.slice(a, z)) / top) * 31));
    const w = v << ((i * 5) & 7);
    b[(i * 5) >> 3] |= w & 255;
    b[((i * 5) >> 3) + 1] |= w >> 8;
  }
  return btoa(String.fromCharCode(...b.subarray(0, Math.ceil((n * 5) / 8))));
}

const micError = (e) => (e?.name === 'NotFoundError' ? 'Микрофон не найден. Подключите его и нажмите ещё раз'
  : e?.name === 'NotAllowedError' ? 'Windows не даёт доступ к микрофону. Откройте «Параметры → Конфиденциальность → Микрофон» и разрешите классическим приложениям'
    : e?.name === 'NotReadableError' ? 'Микрофон занят другой программой. Закройте её и нажмите ещё раз' : 'Не удалось начать запись: ' + (e?.message || e));

// send({ path, duration, waveform }) вызывается, когда человек нажал «Отправить»
export async function startRecord({ chatId, chatName, topicId, send }) {
  if (rec) return;
  const me = rec = { chatId, levels: [], packets: [], head: null, samples: 0, rate: 48000, stopped: false };
  if (voice.playing) voice.toggle();
  me.music = player.playing;
  if (me.music) player.toggle();
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) { toast(micError(e), 'bad'); if (me.music && !player.playing) player.toggle(); rec = null; return; }
  const track = me.stream.getAudioTracks()[0];
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  me.reader = reader;
  me.enc = new AudioEncoder({
    output: (c, meta) => {
      const d = new Uint8Array(c.byteLength);
      c.copyTo(d);
      const desc = meta?.decoderConfig?.description;
      if (desc && !me.head) { const u = ArrayBuffer.isView(desc) ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength) : new Uint8Array(desc); if (String.fromCharCode(...u.subarray(0, 8)) === 'OpusHead') me.head = u.slice(); }
      me.packets.push({ data: d, samples: 960 });
    },
    error: (e) => { me.error = e; finish(false); toast('Запись прервалась: ' + e.message, 'bad'); },
  });
  track.addEventListener('ended', () => { if (rec === me && !me.stopped) { me.stopped = true; toast('Микрофон отключился. Записанное можно отправить'); } });
  draw(me, send, chatName);
  const action = (a) => td({ _: 'sendChatAction', chat_id: chatId, topic_id: topicId, action: { _: a } }).catch(() => {});
  action('chatActionRecordingVoiceNote');
  me.act = setInterval(() => action('chatActionRecordingVoiceNote'), 4500);
  me.cancelAct = () => { clearInterval(me.act); action('chatActionCancel'); };
  me.loop = (async () => {
    let buf = null;
    while (rec === me && !me.stopped) {
      const { value: a, done } = await reader.read().catch(() => ({ done: true }));
      if (done || !a) break;
      if (rec !== me || me.stopped) { a.close(); break; }
      if (me.enc.state === 'unconfigured') { me.rate = a.sampleRate; me.ch = a.numberOfChannels; me.enc.configure({ codec: 'opus', sampleRate: a.sampleRate, numberOfChannels: a.numberOfChannels, bitrate: 32000 * a.numberOfChannels, opus: { frameDuration: 20000, format: 'opus' } }); }
      if (!buf || buf.length < a.numberOfFrames) buf = new Float32Array(a.numberOfFrames);
      const part = buf.subarray(0, a.numberOfFrames);
      a.copyTo(part, { planeIndex: 0, format: 'f32-planar' });
      let p = 0;
      for (let i = 0; i < part.length; i += 4) { const v = Math.abs(part[i]); if (v > p) p = v; }
      me.levels.push(p);
      me.samples += a.numberOfFrames;
      me.enc.encode(a);
      a.close();
      if (me.samples / me.rate > 3600) { me.stopped = true; toast('Записан час — дальше Libre не пишет. Отправьте или удалите'); }
    }
  })();
}

// закончить: вернуть файл или выбросить запись
async function finish(keep) {
  const me = rec;
  if (!me || me.done) return null;
  me.done = true;
  me.stopped = true;
  me.reader?.cancel().catch(() => {});
  me.stream?.getTracks().forEach((t) => t.stop());
  cancelAnimationFrame(me.raf);
  me.cancelAct?.();
  document.removeEventListener('keydown', me.keys, true);
  if (me.ui) { const u = me.ui; document.body.classList.remove('recording'); if (moving()) u.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (keep ? 24 : -24) + 'px)' }], { duration: 160 }).onfinish = () => u.remove(); else u.remove(); }
  await me.loop;
  let out = null;
  const sec = me.samples / me.rate;
  if (keep && me.enc.state === 'configured') {
    await me.enc.flush().catch(() => {});
    if (sec >= 0.5 && me.packets.length) out = { path: await window.libre.tempFile(oggOpus(me.packets, me.head, me.ch), 'ogg'), duration: Math.max(1, Math.round(sec)), waveform: packWave(me.levels) };
    else toast('Слишком коротко. Нажмите на микрофон, говорите и потом отправьте');
  }
  if (me.enc.state !== 'closed') me.enc.close();
  rec = null;
  if (me.music && player.current && !player.playing) player.toggle();
  return out;
}

function draw(me, send, chatName) {
  const time = h('span', { class: 'rec-time' }, '0:00'), cv = h('canvas', { class: 'rec-wave', 'aria-hidden': 'true' });
  const done = async () => { const r = await finish(true).catch((e) => { rec = null; toast('Не удалось сохранить запись: ' + e.message, 'bad'); return null; }); if (r) send(r); };
  me.ui = h('div', { class: 'rec', role: 'group', 'aria-label': 'Запись голосового' },
    h('button', { class: 'icon-btn rec-del', title: 'Удалить запись (Esc)', onclick: () => finish(false) }, icon('delete')),
    h('i', { class: 'rec-dot' }), time, cv, h('span', { class: 'rec-hint' }, 'Enter — отправить, Esc — удалить'),
    h('button', { class: 'round-btn rec-send', title: 'Отправить (Enter)', onclick: done }, icon('send')));
  document.getElementById('composer').append(me.ui);
  document.body.classList.add('recording');
  if (moving()) me.ui.animate([{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.22, .9, .3, 1)' });
  me.keys = (e) => {
    if (document.querySelector('.modal-back')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } else if (e.key === 'Enter' && !e.target.closest?.('button')) { e.preventDefault(); e.stopPropagation(); done(); }
  };
  document.addEventListener('keydown', me.keys, true);
  me.ui.querySelector('.rec-send').focus({ preventScroll: true });
  // волна растёт справа налево; 20 раз в секунду достаточно
  const g = cv.getContext('2d');
  let was = 0;
  const paint = (t) => {
    if (rec !== me || me.done) return;
    me.raf = requestAnimationFrame(paint);
    if (t - was < 50) return;
    was = t;
    time.textContent = duration(me.samples / me.rate);
    const W = cv.clientWidth, H = cv.clientHeight, k = devicePixelRatio;
    if (!W) return;
    if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = getComputedStyle(cv).color;
    const step = 5, n = Math.floor(W / 4);
    for (let i = 0; i < n; i++) {
      const end = me.levels.length - i * step;
      if (end <= 0) break;
      const v = Math.min(1, Math.max(...me.levels.slice(Math.max(0, end - step), end)) * 2.2), y = Math.max(2, v * (H - 4));
      g.fillRect(W - 4 * (i + 1), (H - y) / 2, 2, y);
    }
  };
  me.raf = requestAnimationFrame(paint);
  // ушли в другой чат — запись не пропадает: спрашиваем, что с ней делать
  me.off = on('chat-opened', async (id) => {
    if (rec !== me || id === me.chatId) return;
    me.off?.();
    me.stopped = true;
    const sec = duration(me.samples / me.rate);
    const ok = await modal({ title: 'Отправить голосовое?', text: `Вы открыли другой чат. Запись ${sec} — для «${chatName}».`, ok: 'Отправить', cancel: 'Удалить' });
    if (rec !== me) return;
    if (ok) done(); else finish(false);
  });
}
