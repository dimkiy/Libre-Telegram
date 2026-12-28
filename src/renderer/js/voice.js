// Голосовые: один проигрыватель на весь Libre — запись не обрывается при переходе в другой чат,
// следующее непрослушанное включается само, скорость 1–2×, музыка на это время ставится на паузу.
import { h, clear, fileUrl, duration, toast } from './util.js';
import { td, state, on, download, senderName } from './state.js';
import { icon, setIcon } from './icons.js';
import { player } from './player.js';

export const SPEEDS = [1, 1.5, 2];
export const keyOf = (m) => m.chat_id + ':' + m.id;
const opened = new Set();  // у каких голосовых раскрыта расшифровка

class Voice extends EventTarget {
  constructor() {
    super();
    this.cur = null;
    this.loading = false;
    this.speed = 1;
    this.seq = 0;
    this.music = false; // музыка играла до голосового — вернём её
    this.audio = new Audio();
    this.audio.preload = 'auto';
    for (const t of ['play', 'pause']) this.audio.addEventListener(t, () => this.fire('state'));
    this.audio.addEventListener('timeupdate', () => this.fire('time'));
    this.audio.addEventListener('ended', () => this.next());
    this.audio.addEventListener('error', () => { if (this.cur && this.audio.getAttribute('src')) { toast('Не удалось воспроизвести голосовое', 'bad'); this.stop(); } });
    window.libre.get('ui.voiceSpeed').then((v) => { if (SPEEDS.includes(v)) this.speed = v; }).catch(() => {});
    // включили музыку сами — голосовое уступает
    player.addEventListener('state', () => { if (player.playing && this.playing) { this.music = false; this.audio.pause(); } });
  }
  fire(t) { this.dispatchEvent(new Event(t)); }
  is(m) { return !!this.cur && this.cur.chat_id === m.chat_id && this.cur.id === m.id; }
  get playing() { return !!this.cur && !this.loading && !this.audio.paused; }
  get length() { return Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : this.cur?.content.voice_note.duration || 0; }
  get at() { return this.length ? Math.min(1, this.audio.currentTime / this.length) : 0; }

  async play(m, from = 0) {
    const seq = ++this.seq;
    if (!this.cur) this.music = player.playing;
    this.cur = null; // события прежней записи больше не наши
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.cur = m;
    this.loading = true;
    if (player.playing) player.toggle();
    this.fire('track');
    this.fire('state');
    const p = await Promise.resolve(download(m.content.voice_note.voice, 32)).catch(() => null);
    if (seq !== this.seq) return;
    this.loading = false;
    if (!p) { toast('Голосовое не скачалось. Проверьте интернет и нажмите ещё раз', 'bad'); this.stop(); return; }
    this.audio.src = fileUrl(p);
    this.audio.defaultPlaybackRate = this.speed;
    this.audio.playbackRate = this.speed;
    if (from) this.audio.addEventListener('loadedmetadata', () => { if (seq === this.seq) this.seek(from); }, { once: true });
    try { await this.audio.play(); } catch (e) { if (e.name !== 'AbortError' && seq === this.seq) { this.stop(); toast('Не удалось воспроизвести голосовое', 'bad'); return; } }
    if (seq === this.seq) this.heard(m);
  }
  toggle(m = this.cur) {
    if (!m) return;
    if (!this.is(m)) { this.play(m); return; }
    if (this.loading) { this.stop(); return; }
    if (this.audio.paused) { if (player.playing) player.toggle(); this.audio.play().catch(() => {}); } else this.audio.pause();
  }
  seek(k) { if (this.cur && !this.loading) { this.audio.currentTime = Math.max(0, Math.min(0.999, k)) * this.length; this.fire('time'); } }
  setSpeed(v) {
    this.speed = v;
    this.audio.defaultPlaybackRate = v;
    this.audio.playbackRate = v;
    window.libre.set('ui.voiceSpeed', v);
    this.fire('state');
  }
  // собеседник увидит, что вы прослушали, — кроме «Невидимого чтения»
  heard(m) {
    if (m.content.is_listened) return;
    m.content.is_listened = true;
    document.querySelectorAll(`[data-voice="${keyOf(m)}"] .v-dot`).forEach((x) => x.remove());
    if (!m.is_outgoing && !state.settings.invisibleRead) td({ _: 'openMessageContent', chat_id: m.chat_id, message_id: m.id }).catch(() => {});
  }
  async next() {
    const m = this.cur, seq = this.seq;
    if (!m) return;
    const r = m.is_outgoing ? null : await td({ _: 'searchChatMessages', chat_id: m.chat_id, topic_id: m.topic_id || null, query: '', sender_id: null, from_message_id: m.id, offset: -5, limit: 6, filter: { _: 'searchMessagesFilterVoiceNote' } }).catch(() => null);
    if (seq !== this.seq) return;
    const n = (r?.messages || []).filter((x) => x.id > m.id && !x.is_outgoing && x.content._ === 'messageVoiceNote' && !x.content.is_listened).sort((a, b) => a.id - b.id)[0];
    if (n) this.play(n); else this.stop(true);
  }
  stop(ended = false) {
    this.seq++;
    const back = this.music && ended;
    this.cur = null;
    this.loading = false;
    this.music = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.fire('track');
    this.fire('state');
    if (back && player.current && !player.playing) player.toggle();
  }
}
export const voice = new Voice();

// ---------- вид ----------
// Волна Telegram: 5 бит на столбик. Приводим к нужному числу столбиков, чтобы короткие и длинные записи смотрелись ровно.
export function peaks(b64, n) {
  let src = [];
  try {
    const b = Uint8Array.from(atob(b64 || ''), (c) => c.charCodeAt(0));
    for (let i = 0; i < Math.floor((b.length * 8) / 5); i++) src.push(((b[(i * 5) >> 3] | ((b[((i * 5) >> 3) + 1] || 0) << 8)) >> ((i * 5) & 7)) & 31);
  } catch { src = []; }
  if (!src.length) return new Array(n).fill(0);
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i * src.length) / n), z = Math.max(a + 1, Math.floor(((i + 1) * src.length) / n));
    return Math.max(...src.slice(a, z)) / 31;
  });
}
const NS = 'http://www.w3.org/2000/svg';
// размеры SeekBarWaveform: шаг 4,6, толщина 2,6, высота до 16,6
const STEP = 4.6;
const waveW = (n) => +(n * STEP - 2).toFixed(1);
function wave(list, cls, H = 26) {
  const W = waveW(list.length), s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  s.setAttribute('class', cls);
  p.setAttribute('d', list.map((v, i) => { const y = 7 * v; return `M${(i * STEP + 1.3).toFixed(1)} ${(H / 2 - y).toFixed(1)}V${(H / 2 + y + 0.1).toFixed(1)}`; }).join(''));
  s.append(p);
  return s;
}

export function voiceView(m) {
  const v = m.content.voice_note, key = keyOf(m);
  const n = Math.round(Math.max(32, Math.min(54, 28 + (v.duration || 0) * 0.8)));
  const list = peaks(v.waveform, n);
  const btn = h('button', { class: 'round-btn v-play', title: 'Слушать', onclick: (e) => { e.stopPropagation(); voice.toggle(m); } }, icon('play'));
  const bars = h('div', { class: 'v-wave', style: { width: waveW(n) + 'px' }, title: 'Перемотать' }, wave(list, 'w0'), wave(list, 'w1'));
  const time = h('span', { class: 'v-time' }, duration(v.duration));
  const rate = h('button', { class: 'v-rate', title: 'Скорость', hidden: true, onclick: (e) => { e.stopPropagation(); voice.setSpeed(SPEEDS[(SPEEDS.indexOf(voice.speed) + 1) % SPEEDS.length]); } });
  const text = h('div', { class: 'v-text', hidden: true });
  const box = h('div', { class: 'voice', 'data-voice': key },
    h('div', { class: 'v-row' }, btn,
      h('div', { class: 'v-mid' }, bars, h('div', { class: 'v-sub' }, time, m.content.is_listened ? null : h('i', { class: 'v-dot', title: m.is_outgoing ? 'Ещё не прослушали' : 'Не прослушано' }), rate)),
      h('button', { class: 'v-stt', title: 'Показать текстом', onclick: (e) => { e.stopPropagation(); transcribe(m, box); } }, 'Аа')), text);
  // перемотка: щёлкнуть или вести мышью
  let drag = false;
  const pos = (e) => { const r = bars.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  bars.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); drag = true; try { bars.setPointerCapture(e.pointerId); } catch { /* палец уже убрали */ } box.classList.add('drag'); bars.style.setProperty('--p', pos(e) * 100 + '%'); });
  bars.addEventListener('pointermove', (e) => { if (drag) bars.style.setProperty('--p', pos(e) * 100 + '%'); });
  bars.addEventListener('pointerup', (e) => { if (!drag) return; drag = false; box.classList.remove('drag'); if (voice.is(m)) { voice.seek(pos(e)); if (!voice.playing) voice.toggle(m); } else voice.play(m, pos(e)); });
  bars.addEventListener('pointercancel', () => { drag = false; box.classList.remove('drag'); sync(box); });
  bars.addEventListener('click', (e) => e.stopPropagation());
  box.__msg = m;
  sync(box);
  drawText(m, box);
  return box;
}

function sync(box) {
  const m = box.__msg, on2 = voice.is(m), btn = box.querySelector('.v-play'), rate = box.querySelector('.v-rate');
  const name = on2 && (voice.playing || voice.loading) ? 'pause' : 'play';
  if (btn.dataset.ic !== name) { btn.dataset.ic = name; setIcon(btn, name); btn.title = name === 'pause' ? 'Пауза' : 'Слушать'; }
  box.classList.toggle('loading', on2 && voice.loading);
  rate.hidden = !on2;
  rate.textContent = String(voice.speed).replace('.', ',') + '×';
  tick(box);
}
function tick(box) {
  const m = box.__msg, on2 = voice.is(m), d = m.content.voice_note.duration;
  if (!box.classList.contains('drag')) box.querySelector('.v-wave').style.setProperty('--p', (on2 ? voice.at * 100 : 0).toFixed(2) + '%');
  const t = on2 && !voice.loading ? duration(voice.audio.currentTime) + ' / ' + duration(d) : duration(d);
  const el = box.querySelector('.v-time');
  if (el.textContent !== t) el.textContent = t;
}
let last = '';
const each = (fn) => { for (const k of new Set([last, voice.cur ? keyOf(voice.cur) : ''])) if (k) document.querySelectorAll(`[data-voice="${k}"]`).forEach((b) => b.__msg && fn(b)); last = voice.cur ? keyOf(voice.cur) : ''; };
voice.addEventListener('state', () => each(sync));
voice.addEventListener('time', () => { if (!document.hidden) each(tick); });
on('updateDeleteMessages', (u) => { if (u.is_permanent && voice.cur && u.chat_id === voice.cur.chat_id && u.message_ids.includes(voice.cur.id)) voice.stop(); });

// ---------- расшифровка (как «А→» в Telegram) ----------
async function transcribe(m, box) {
  const k = keyOf(m), r = m.content.voice_note.speech_recognition_result;
  if (opened.has(k)) { opened.delete(k); drawText(m, box); return; }
  opened.add(k);
  drawText(m, box);
  if (r && r._ !== 'speechRecognitionResultError') return;
  try { await td({ _: 'recognizeSpeech', chat_id: m.chat_id, message_id: m.id }); } catch (e) {
    opened.delete(k);
    document.querySelectorAll(`[data-voice="${k}"]`).forEach((b) => drawText(b.__msg, b));
    toast(/PREMIUM/i.test(e.message) ? 'Расшифровка голосовых доступна с Telegram Premium: бесплатные попытки на эту неделю закончились' : 'Не удалось расшифровать: ' + e.message, 'bad');
  }
}
function drawText(m, box) {
  const el = box.querySelector('.v-text'), r = m.content.voice_note.speech_recognition_result, show = opened.has(keyOf(m));
  el.hidden = !show;
  box.querySelector('.v-stt').classList.toggle('on', show);
  if (!show) return;
  const wait = !r || r._ === 'speechRecognitionResultPending';
  el.classList.toggle('wait', wait);
  clear(el).append(r?._ === 'speechRecognitionResultText' ? r.text || 'Слов не слышно' : r?._ === 'speechRecognitionResultError' ? 'Не получилось расшифровать' : (r?.partial_text || 'Распознаю') + '…');
}

export const voiceAuthor = (m) => (m.is_outgoing ? 'Вы' : senderName(m.sender_id));
