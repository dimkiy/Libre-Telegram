// Полоса медиа (PrizmaMiniPlayer из Android): музыка и голосовые под шапкой чата. Цвет — от обложки, перемотка по нижней кромке,
// тянуть вбок — следующий или прошлый трек, щелчок — большой плеер или само голосовое, правая кнопка — меню.
import { h, clear, duration, minithumb, gradientFor, contextMenu } from './util.js';
import { state, on, emit } from './state.js';
import { icon, setIcon } from './icons.js';
import { player } from './player.js';
import { avatar } from './chats.js';
import { voice, SPEEDS, voiceAuthor } from './voice.js';
import { moving } from './motion.js';
import { together, stopHosting, stopFollowing } from './together.js';
import { isActive, onActive } from './active.js';
import { coverRgb, togglePlayer } from './island.js';

let bar = null, ui = null, key = '', dragging = false, view = 'chats';
export const stripOn = () => state.settings.mediaStrip !== false;
const src = () => (voice.cur ? 'voice' : player.current && stripOn() ? 'music' : '');

export function initMediaBar() {
  const btn = (ic, title, fn, cls = 'mb-btn') => h('button', { class: cls, title, onclick: (e) => { e.stopPropagation(); fn(e); } }, ic ? icon(ic, 22) : null);
  ui = {
    cover: h('span', { class: 'mb-cover' }), title: h('b', {}), sub: h('span', {}),
    play: btn('pause', 'Пауза', () => (src() === 'voice' ? voice.toggle() : player.toggle()), 'mb-play'),
    rate: btn('', 'Скорость', () => voice.setSpeed(SPEEDS[(SPEEDS.indexOf(voice.speed) + 1) % SPEEDS.length]), 'mb-rate'),
    prev: btn('prev', 'Прошлый трек', () => player.prev()), next: btn('next', 'Следующий трек', () => player.next()),
    live: h('button', { class: 'mb-live', hidden: true, onclick: (e) => { e.stopPropagation(); if (together.host.on) stopHosting(); else stopFollowing(); } }),
    pulse: h('canvas', { class: 'mb-pulse' }),
    seek: h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'mb-seek', 'aria-label': 'Перемотка' }),
  };
  ui.body = h('div', { class: 'mb-body' }, ui.cover, h('span', { class: 'mb-text' }, ui.title, ui.sub), ui.prev, ui.play, ui.live, ui.next, ui.rate, btn('close', 'Закрыть', () => (src() === 'voice' ? voice.stop() : player.stop())));
  bar = h('div', { id: 'media-bar', hidden: true, role: 'region', 'aria-label': 'Сейчас играет' }, ui.body, ui.pulse, ui.seek);
  ui.seek.addEventListener('input', () => { dragging = true; pulse(); });
  ui.seek.addEventListener('change', () => { dragging = false; const k = ui.seek.value / 1000; if (src() === 'voice') voice.seek(k); else player.seek(k); });
  swipe();
  bar.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    contextMenu(e.clientX, e.clientY, src() === 'voice'
      ? [{ label: 'Показать в чате', action: jump }, { label: 'Закрыть', danger: true, action: () => voice.stop() }]
      : [{ label: 'Моя музыка', action: () => emit('view', 'music') }, { label: 'Текст песни', action: () => emit('music-tab', 'lyrics') }, { label: 'Закрыть плеер', danger: true, action: () => player.stop() }]);
  });
  for (const o of [voice, player]) { o.addEventListener('track', draw); o.addEventListener('state', draw); o.addEventListener('time', time); }
  together.subscribe(draw);
  onActive(beat);
  new ResizeObserver(pulse).observe(bar);
  on('settings', ({ k }) => { if (k === 'mediaStrip') draw(); });
  on('view', (v) => { view = v; draw(); });
  draw();
}

function jump() { const m = voice.cur; if (m) emit('jump-to-message', { chat_id: m.chat_id, id: m.id }); }

// в чатах — под шапкой; в остальных разделах музыку показывает нижний плеер, а голосовое — эта же полоса внизу
function place(kind) {
  const chats = view === 'chats' && !document.getElementById('chat').hidden;
  bar.classList.toggle('float', !chats);
  const home = chats ? document.getElementById('chat') : document.getElementById('view-chats').parentElement;
  if (bar.parentElement !== home) { if (chats) document.getElementById('select-bar').after(bar); else home.append(bar); }
  return chats || kind === 'voice';
}

function draw() {
  const kind = src(), chats = place(kind);
  const show = !!kind && chats;
  document.body.classList.toggle('has-strip', !!kind && stripOn());
  if (bar.hidden === show) {
    bar.hidden = !show;
    if (show && moving()) bar.animate([{ transform: 'translateY(-14px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.22, .9, .3, 1)' });
  }
  if (!kind) { key = ''; return; }
  const m = voice.cur, t = player.current;
  const k = kind === 'voice' ? `v${m.chat_id}:${m.id}` : `m${t.chatId}:${t.msgId}`;
  if (k !== key) {
    const again = !!key;
    key = k;
    dragging = false;
    bar.className = kind + (bar.classList.contains('float') ? ' float' : '');
    clear(ui.cover);
    ui.cover.style.backgroundImage = '';
    if (kind === 'voice') {
      ui.title.textContent = voiceAuthor(m);
      const id = m.sender_id;
      const who = id?._ === 'messageSenderChat' ? state.chats.get(id.chat_id) : state.users.get(id?.user_id);
      if (who) ui.cover.append(avatar(who, 38)); else ui.cover.append(icon('mic', 22));
      paint(null);
    } else {
      ui.title.textContent = t.title;
      ui.cover.style.backgroundImage = t.mini?.data ? `url("${minithumb(t.mini)}")` : gradientFor(t.msgId);
      coverRgb(t).then((c) => { if (key === k) paint(c); });
    }
    if (again && moving()) ui.body.querySelector('.mb-text').animate([{ transform: 'translateY(12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.22, 1.2, .36, 1)' });
  }
  const playing = kind === 'voice' ? voice.playing || voice.loading : player.playing;
  setIcon(ui.play, playing ? 'pause' : 'play', 22);
  ui.play.title = playing ? 'Пауза' : 'Играть';
  bar.classList.toggle('paused', !playing);
  const live = kind === 'music' && (together.host.on || together.guest.on);
  bar.classList.toggle('live', live);
  ui.live.hidden = !live;
  ui.live.textContent = together.host.on ? 'Стоп' : 'Выйти';
  beat();
  bar.classList.toggle('loading', kind === 'voice' ? voice.loading : player.loading);
  ui.rate.textContent = String(voice.speed).replace('.', ',') + '×';
  time();
}

// как PrizmaPalette: тёмный фон с оттенком обложки, чтобы белый текст читался на любой
function paint(c) {
  const [r, g, b] = c || [120, 126, 150];
  const m = Math.max(r, g, b, 1);
  bar.style.setProperty('--mb', `rgb(${[r, g, b].map((x) => Math.round(20 + (x / m) * 38)).join(',')})`);
}

let shown = '';
function time() {
  const kind = src();
  if (!kind || bar.hidden || document.hidden) return;
  const a = kind === 'voice' ? voice : player, d = a.length, c = a.audio.currentTime;
  const n = together.host.listeners;
  const text = kind === 'music' && together.host.on ? (n ? `Эфир · слушают: ${n}` : 'Эфир · пока никто не слушает') : kind === 'music' && together.guest.on ? 'Слушаете вместе' : (kind === 'voice' ? 'Голосовое сообщение' : player.current.performer || 'Без исполнителя') + ` · ${duration(c)} / ${duration(d)}`;
  if (text !== shown || ui.sub.textContent !== text) ui.sub.textContent = shown = text;
  if (!dragging) { ui.seek.value = d ? Math.round((c / d) * 1000) : 0; } 
  pulse();
}

// PulseLine: прогресс из столбиков 2 px, которые подпрыгивают под музыку. 20 кадров в секунду и только в активном окне.
let beatT = 0, lv = [];
function pulse() {
  const c = ui.pulse, w = c.clientWidth, H = 9, k = devicePixelRatio || 1;
  if (!w || bar.hidden) return;
  if (c.width !== Math.round(w * k)) { c.width = Math.round(w * k); c.height = Math.round(H * k); }
  const g = c.getContext('2d'), p = ui.seek.value / 1000, n = Math.floor(w / 4.4);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, H);
  for (const part of [true, false]) {
    g.fillStyle = part ? '#f2f1ee' : 'rgba(242, 241, 238, .22)';
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x = i * 4.4;
      if (x / w <= p !== part) continue;
      const bh = 2 + (lv[i % 16] || 0) * (H - 2);
      g.roundRect(x, H - bh, 2, bh, 1);
    }
    g.fill();
  }
}
function beat() {
  clearInterval(beatT);
  beatT = 0;
  if (src() !== 'music' || bar.hidden || !player.playing || !isActive() || !moving()) { if (lv.length) { lv = []; pulse(); } return; }
  beatT = setInterval(() => {
    const a = player.levels();
    if (!a) return;
    lv = Array.from({ length: 16 }, (_, i) => { const v = Math.max(0, a[1 + i * 3] / 255 - 0.35) / 0.65; return (lv[i] || 0) + (v - (lv[i] || 0)) * (v > (lv[i] || 0) ? 0.7 : 0.3); });
    pulse();
  }, 50);
}

function swipe() {
  let x = null, dx = 0, moved = false;
  const body = ui.body;
  body.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button')) return; x = e.clientX; dx = 0; moved = false; });
  body.addEventListener('pointermove', (e) => {
    if (x === null || src() !== 'music') return;
    dx = e.clientX - x;
    if (!moved && Math.abs(dx) > 12) { moved = true; try { body.setPointerCapture(e.pointerId); } catch { /* уже отпустили */ } }
    if (moved) { body.style.transform = `translateX(${dx * 0.6}px)`; body.style.opacity = 1 - Math.min(0.7, Math.abs(dx * 0.6) / (body.offsetWidth * 0.6)); }
  });
  const end = (e) => {
    if (x === null) return;
    const go = moved && e.type === 'pointerup' && Math.abs(dx) > Math.min(180, body.offsetWidth * 0.28);
    const from = body.style.transform;
    body.style.transform = '';
    body.style.opacity = '';
    if (moved && moving()) body.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22, 1.25, .36, 1)' });
    x = null;
    if (go) { if (dx < 0) player.next(); else player.prev(); }
  };
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', end);
  body.addEventListener('click', (e) => { if (moved) { moved = false; return; } if (e.target.closest('button')) return; if (src() === 'voice') jump(); else togglePlayer(bar); });
}
