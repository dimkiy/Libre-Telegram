// Музыкальный остров в шапке чата, текст песни на фоне переписки и подсветка окна под обложку.
import { h, clear, duration, minithumb, gradientFor } from './util.js';
import { on, emit } from './state.js';
import { player } from './player.js';
import { icon, setIcon } from './icons.js';
import { loadLyrics, lyricsNow, lineAt, forgetLyrics } from './lyrics.js';
import { feat, PANE } from './features.js';
import { isActive, onActive } from './active.js';

let pill = null, text = null, cover = null, panel = null, words = null, line = -2, trackKey = '';

const artOf = (t) => (t?.mini?.data ? `url("${minithumb(t.mini)}")` : gradientFor(t?.msgId));

export function initIsland() {
  if (PANE) return; // музыка играет в главном окне
  text = h('span', { class: 'isl-text' });
  cover = h('span', { class: 'isl-cover' });
  pill = h('button', { class: 'island', title: 'Плеер', hidden: true, onclick: togglePanel }, cover, text, h('span', { class: 'isl-eq' }, h('i'), h('i'), h('i')));
  on('head-drawn', place);
  words = h('div', { id: 'chat-lyrics', hidden: true, 'aria-hidden': 'true' });
  document.querySelector('.messages-wrap').prepend(words);
  document.body.prepend(h('div', { id: 'ambient', 'aria-hidden': 'true' }));
  player.addEventListener('track', track);
  player.addEventListener('state', draw);
  player.addEventListener('queue', () => panel && drawQueue());
  player.addEventListener('time', tick);
  on('settings', ({ k }) => { if (k === 'lyricsOnline') { forgetLyrics(); trackKey = ''; } if (['island', 'chatLyrics', 'ambient', 'glass', 'lyricsOnline'].includes(k)) track(); });
  onActive((a) => { if (a) { line = -2; tick(); } });
}

function place() {
  const head = document.getElementById('chat-head');
  const before = head.querySelector(':scope > .icon-btn[title^="Поиск"]');
  if (before && pill) before.before(pill);
  draw();
}

function track() {
  const t = player.current;
  const k = t ? t.chatId + ':' + t.msgId : '';
  if (!feat('island') || !t) closePanel();
  cover.style.backgroundImage = t ? artOf(t) : '';
  paintAmbient(t);
  if (k !== trackKey) { trackKey = k; line = -2; clear(words); }
  draw();
  if (panel) drawPanel();
  if (t && (feat('island') || feat('chatLyrics'))) loadLyrics().then(() => { if (trackKey === k) { line = -2; tick(); } });
}

function draw() {
  if (!pill) return;
  const t = player.current;
  pill.hidden = !t || !feat('island');
  document.body.classList.toggle('has-island', !pill.hidden);
  pill.classList.toggle('playing', player.playing && !player.loading);
  if (panel) syncPanel();
  tick();
}

// раз в четверть секунды; страницу трогаем, только когда сменилась строка
function tick() {
  if (!pill || !isActive()) return;
  const t = player.current;
  if (panel) syncTime();
  const l = t ? lyricsNow() : null;
  const lines = l?.lines || [];
  const i = lines.length ? lineAt(lines) : -1;
  const show = !!t && feat('chatLyrics') && lines.length > 0;
  if (words.hidden === show) { words.hidden = !show; line = -2; }
  if (i === line && !(line === -1 && text.dataset.k !== trackKey)) return;
  line = i;
  text.dataset.k = trackKey;
  text.textContent = !t ? '' : lines[i]?.text || [t.performer, t.title].filter(Boolean).join(' — ');
  if (show) clear(words).append(...[-2, -1, 0, 1, 2, 3].map((d) => h('p', { class: d ? (d < 0 ? 'past' : '') : 'on' }, lines[i + d] ? lines[i + d].text || '♪' : '\u00a0')));
}

// ---------- подсветка под обложку ----------
let ambSeq = 0;
async function paintAmbient(t) {
  const el = document.getElementById('ambient');
  const seq = ++ambSeq;
  const on2 = !!t && feat('ambient');
  document.body.classList.toggle('has-ambient', on2);
  if (!on2) return;
  let rgb = [120, 128, 150];
  if (t.mini?.data) {
    const img = new Image();
    img.src = minithumb(t.mini);
    await img.decode().catch(() => null);
    if (seq !== ambSeq) return;
    if (img.naturalWidth) {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      // насыщенные точки важнее серых, иначе цвет получается грязным
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const w = 8 + Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; n += w; }
      rgb = [r / n, gg / n, b / n].map(Math.round);
    }
  } else {
    const m = /#([0-9a-f]{6})/i.exec(gradientFor(t.msgId));
    const n = parseInt(m?.[1] || '788096', 16);
    rgb = [n >> 16, (n >> 8) & 255, n & 255];
  }
  el.style.setProperty('--amb', rgb.join(','));
}

// ---------- развёрнутый плеер ----------
let ui = null;
function closePanel() {
  if (!panel) return;
  panel.remove();
  panel = null;
  ui = null;
  document.removeEventListener('mousedown', off, true);
  document.removeEventListener('keydown', esc, true);
}
const off = (e) => { if (!panel?.contains(e.target) && !pill.contains(e.target) && !e.target.closest?.('.ctx')) closePanel(); };
const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(); } };
function togglePanel() {
  if (panel) { closePanel(); return; }
  panel = h('div', { class: 'isl-panel', role: 'dialog', 'aria-label': 'Плеер' });
  document.body.append(panel);
  drawPanel();
  const r = pill.getBoundingClientRect();
  panel.style.top = r.bottom + 8 + 'px';
  panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, r.left + r.width / 2 - panel.offsetWidth / 2)) + 'px';
  document.addEventListener('mousedown', off, true);
  document.addEventListener('keydown', esc, true);
}
function drawPanel() {
  const t = player.current;
  if (!t) { closePanel(); return; }
  const btn = (ic, title, fn, cls = 'icon-btn') => h('button', { class: cls, title, onclick: fn }, icon(ic));
  ui = {
    play: btn('play', 'Пауза / играть', () => player.toggle(), 'round-btn big'),
    seek: h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'isl-seek', 'aria-label': 'Перемотка' }),
    cur: h('span', {}, '0:00'), total: h('span', {}, duration(player.length)),
    vol: h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: player.audio.volume, title: 'Громкость' }),
    queue: h('div', { class: 'isl-queue' }), drag: false,
  };
  ui.seek.addEventListener('input', () => { ui.drag = true; ui.cur.textContent = duration((ui.seek.value / 1000) * player.length); });
  ui.seek.addEventListener('change', () => { player.seek(ui.seek.value / 1000); ui.drag = false; });
  ui.vol.addEventListener('input', () => player.setVolume(Number(ui.vol.value)));
  clear(panel).append(
    h('div', { class: 'isl-top' }, h('span', { class: 'isl-art', style: { backgroundImage: artOf(t) } }),
      h('div', { class: 'isl-meta' }, h('b', {}, t.title), h('span', {}, t.performer || '—')),
      btn('mic', 'Текст песни', () => { closePanel(); emit('music-tab', 'lyrics'); }),
      btn('close', 'Остановить', () => { closePanel(); player.stop(); })),
    h('div', { class: 'isl-row' }, ui.cur, ui.seek, ui.total),
    h('div', { class: 'isl-btns' }, btn('prev', 'Назад', () => player.prev()), ui.play, btn('next', 'Дальше', () => player.next()), h('span', { class: 'isl-vol' }, icon('volume', 20), ui.vol)),
    ui.queue);
  drawQueue();
  syncPanel();
}
function drawQueue() {
  const from = player.index, list = player.queue.slice(from + 1, from + 6);
  clear(ui.queue).append(...(list.length ? [h('div', { class: 'isl-next' }, 'Дальше'), ...list.map((t, i) => h('button', { class: 'isl-q', onclick: () => { player.index = from + 1 + i; player.load(); } },
    h('span', { class: 'isl-cover', style: { backgroundImage: artOf(t) } }), h('span', { class: 'isl-qt' }, h('b', {}, t.title), t.performer ? h('i', {}, t.performer) : null), h('span', {}, duration(t.duration))))] : []));
}
function syncPanel() { if (!ui) return; setIcon(ui.play, player.playing ? 'pause' : 'play'); syncTime(); }
function syncTime() {
  if (!ui || ui.drag) return;
  const d = player.length;
  ui.cur.textContent = duration(player.audio.currentTime);
  ui.total.textContent = duration(d);
  ui.seek.value = d ? Math.round((player.audio.currentTime / d) * 1000) : 0;
}
