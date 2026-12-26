// Раздел «Музыка»: библиотека, поиск, плейлисты, очередь, эквалайзер, тексты песен
// и мини-плеер. Порт PrizmaLibrary / PrizmaPlaylist / PrizmaEqualizerSheet / PrizmaLyrics.
import { h, clear, loader, duration, toast, modal, contextMenu, minithumb, fileUrl, debounce } from './util.js';
import { td, state, on, emit, download } from './state.js';
import { player, trackFromMessage, EQ_FREQS, EQ_PRESETS } from './player.js';
import { icon, setIcon } from './icons.js';
import { together, startHosting, stopHosting, stopFollowing } from './together.js';
import { avatar } from './chats.js';

const $ = (id) => document.getElementById(id);
let tab = 'library';
let chatFilter = 0;
let libraryNext = '';
let libraryTracks = [];
let searchQuery = '';
let lyrics = null; // { lines: [{t, text}], plain }
let lyricsFor = null;

const AUDIO = { _: 'searchMessagesFilterAudio' };

export function initMusic() {
  $('music-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) showTab(b.dataset.tab);
  });
  on('music-chat', (chatId) => {
    chatFilter = chatId;
    libraryTracks = [];
    libraryNext = '';
    emit('view', 'music');
    showTab('library');
  });
  initBar();
  player.addEventListener('track', () => {
    lyrics = null;
    if (tab === 'lyrics' || tab === 'queue') renderTab();
    renderLibraryMarks();
  });
  player.addEventListener('state', renderLibraryMarks);
  player.addEventListener('time', syncLyrics);
}

export function showTab(t) {
  tab = t;
  $('music-tabs').querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  renderTab();
}

function renderTab() {
  const box = clear($('music-body'));
  switch (tab) {
    case 'library': return renderLibrary(box);
    case 'playlists': return renderPlaylists(box);
    case 'queue': return renderQueue(box);
    case 'eq': return renderEq(box);
    case 'lyrics': return renderLyrics(box);
    default: return null;
  }
}

// ---------- библиотека и поиск ----------

function renderLibrary(box) {
  const input = h('input', { class: 'search', placeholder: chatFilter ? 'Поиск в этом чате…' : 'Поиск музыки по всему Telegram…', value: searchQuery });
  const find = debounce(() => loadLibrary(listBox, true), 350);
  input.addEventListener('input', () => {
    // песни по прежнему запросу убираем сразу, не дожидаясь ответа
    searchQuery = input.value.trim();
    libraryTracks = [];
    libraryNext = '';
    clear(listBox).append(loader('Поиск…'));
    find();
  });
  const chatName = chatFilter ? state.chats.get(chatFilter)?.title : '';
  const listBox = h('div', { class: 'tracks' });
  box.append(
    h('div', { class: 'music-head' }, input,
      chatFilter ? h('button', { class: 'chip on', onclick: () => { chatFilter = 0; libraryTracks = []; libraryNext = ''; renderTab(); } }, chatName + ' ✕') : null,
      h('button', { class: 'btn small', onclick: () => libraryTracks.length && player.play(libraryTracks, 0) }, '▶ Слушать всё'),
      h('button', { class: 'btn small ghost', onclick: () => { if (libraryTracks.length) { player.shuffle = true; player.play(libraryTracks, Math.floor(Math.random() * libraryTracks.length)); emitState(); } } }, '⤮ Вперемешку')),
    listBox);
  listBox.addEventListener('scroll', () => {
    if (listBox.scrollTop + listBox.clientHeight > listBox.scrollHeight - 300) loadLibrary(listBox);
  });
  if (libraryTracks.length) drawTracks(listBox, libraryTracks, { owner: 'library' });
  else loadLibrary(listBox, true);
}

function emitState() {
  player.dispatchEvent(new Event('state'));
}

let libLoading = false;
let libSeq = 0, libAgain = null;
async function loadLibrary(listBox, reset = false) {
  // запрос уже идёт, а текст поиска поменяли — повторим, когда он закончится (раньше новый ввод терялся)
  if (libLoading) { if (reset) libAgain = listBox; return; }
  if (!reset && libraryNext === null) return;
  libLoading = true;
  const seq = ++libSeq;
  const query = searchQuery;
  const filter = chatFilter;
  const stale = () => seq !== libSeq || query !== searchQuery || filter !== chatFilter;
  if (reset) { libraryTracks = []; clear(listBox).append(loader(query ? 'Поиск…' : 'Загрузка…')); }
  try {
    let msgs = [];
    if (chatFilter) {
      const from = reset ? 0 : (libraryTracks.at(-1)?.msgId || 0);
      const r = await td({ _: 'searchChatMessages', chat_id: chatFilter, query: searchQuery, sender_id: null, from_message_id: from, offset: 0, limit: 50, filter: AUDIO, topic_id: null });
      if (stale()) return;
      msgs = r.messages;
      libraryNext = msgs.length ? '' : null;
    } else {
      const r = await td({ _: 'searchMessages', chat_list: null, query: searchQuery, offset: reset ? '' : libraryNext, limit: 50, filter: AUDIO, chat_type_filter: null, min_date: 0, max_date: 0 });
      if (stale()) return;
      msgs = r.messages;
      libraryNext = r.next_offset || null;
    }
    const seen = new Set(libraryTracks.map((t) => t.chatId + ':' + t.msgId));
    for (const m of msgs) {
      const t = trackFromMessage(m);
      if (t && !seen.has(t.chatId + ':' + t.msgId)) libraryTracks.push(t);
    }
    if (tab === 'library') drawTracks(listBox, libraryTracks, { owner: 'library' });
  } catch (e) {
    if (!stale()) { toast(e.message, 'bad'); if (tab === 'library') drawTracks(listBox, libraryTracks, { owner: 'library' }); }
  } finally {
    libLoading = false;
    if (libAgain) { const b = libAgain; libAgain = null; libraryTracks = []; libraryNext = ''; loadLibrary(b, true); }
  }
}

function drawTracks(box, tracks, { owner, playlist } = {}) {
  clear(box);
  if (!tracks.length) {
    box.append(h('div', { class: 'empty' }, owner === 'library' ? (searchQuery ? 'Ничего не найдено' : 'Здесь появятся песни из ваших чатов и каналов') : 'Пусто'));
    return;
  }
  tracks.forEach((t, i) => box.append(trackRow(t, i, tracks, playlist)));
  renderLibraryMarks();
}

function trackRow(t, i, tracks, playlist) {
  const row = h('div', { class: 'track', 'data-key': t.chatId + ':' + t.msgId },
    h('div', { class: 'cover' }, coverEl(t)),
    h('div', { class: 'track-mid' }, h('div', { class: 'a-title' }, t.title), h('div', { class: 'muted' }, t.performer || '—')),
    h('div', { class: 'muted' }, duration(t.duration)),
    h('button', { class: 'icon-btn', title: 'Ещё', onclick: (e) => { e.stopPropagation(); trackMenu(e, t, i, tracks, playlist); } }, icon('more', 20)));
  row.addEventListener('click', () => playList(tracks, i));
  row.addEventListener('contextmenu', (e) => { e.preventDefault(); trackMenu(e, t, i, tracks, playlist); });
  return row;
}

function coverEl(t) {
  const el = h('div', { class: 'cover-img' }, '♪');
  const mini = minithumb(t.mini);
  if (mini) { el.style.backgroundImage = `url(${mini})`; el.textContent = ''; }
  if (t.cover) download(t.cover, 1).then((p) => { if (p) { el.style.backgroundImage = `url("${fileUrl(p)}")`; el.textContent = ''; } });
  return el;
}

async function playList(tracks, i) {
  const full = await Promise.all(tracks.map(resolveTrack));
  const ok = full.filter(Boolean);
  const idx = ok.findIndex((x) => x.msgId === tracks[i].msgId && x.chatId === tracks[i].chatId);
  if (idx < 0) return toast('Трек больше недоступен', 'bad');
  player.play(ok, idx);
}

// Треки из плейлиста хранятся без файла — достаём сообщение заново.
async function resolveTrack(t) {
  if (t.file) return t;
  try {
    const m = await td({ _: 'getMessage', chat_id: t.chatId, message_id: t.msgId });
    return trackFromMessage(m);
  } catch {
    return null;
  }
}

function renderLibraryMarks() {
  const cur = player.current;
  document.querySelectorAll('.track').forEach((r) => {
    const on = cur && r.dataset.key === cur.chatId + ':' + cur.msgId;
    r.classList.toggle('playing', !!on);
    r.classList.toggle('paused', !!on && !player.playing);
  });
}

function trackMenu(e, t, i, tracks, playlist) {
  contextMenu(e.clientX, e.clientY, [
    { label: 'Играть следующим', action: async () => { const r = await resolveTrack(t); if (r) player.enqueue(r, true); } },
    { label: 'В конец очереди', action: async () => { const r = await resolveTrack(t); if (r) player.enqueue(r); } },
    { label: 'Добавить в плейлист', action: () => addToPlaylist(t) },
    { label: 'Открыть в чате', action: () => emit('open-chat', t.chatId) },
    { label: 'Текст песни', action: async () => { await playList(tracks, i); showTab('lyrics'); } },
    playlist ? { label: 'Выше', action: () => movePl(playlist, i, -1) } : null,
    playlist ? { label: 'Ниже', action: () => movePl(playlist, i, 1) } : null,
    playlist ? { label: 'Убрать из плейлиста', danger: true, action: () => removeFromPl(playlist, i) } : null,
  ]);
}

// ---------- плейлисты ----------

async function playlists() {
  return (await window.libre.get('music.playlists')) || [];
}

async function savePlaylists(list) {
  await window.libre.set('music.playlists', list);
}

export async function addToPlaylist(t) {
  const list = await playlists();
  const r = await modal({
    title: 'Добавить в плейлист',
    text: `${t.performer ? t.performer + ' — ' : ''}${t.title}`,
    fields: [
      { name: 'pl', label: 'Плейлист', type: 'select', value: list[0]?.id || 'new', options: [...list.map((p) => [p.id, p.name]), ['new', '＋ Новый плейлист']] },
      { name: 'name', label: 'Название нового', placeholder: 'Мой плейлист', max: 64 },
    ],
    ok: 'Добавить',
  });
  if (!r) return;
  let pl = list.find((p) => p.id === r.pl);
  if (!pl) {
    pl = { id: 'p' + Date.now().toString(36), name: r.name.trim() || 'Плейлист ' + (list.length + 1), tracks: [] };
    list.push(pl);
  }
  if (pl.tracks.some((x) => x.chatId === t.chatId && x.msgId === t.msgId)) return toast('Уже в плейлисте');
  pl.tracks.push({ chatId: t.chatId, msgId: t.msgId, title: t.title, performer: t.performer, duration: t.duration });
  await savePlaylists(list);
  toast(`Добавлено в «${pl.name}»`);
  if (tab === 'playlists') renderTab();
}

let openPl = null;

async function renderPlaylists(box) {
  const list = await playlists();
  if (openPl === '__recent') {
    const recent = (await window.libre.get('music.recent')) || [];
    return renderPlaylist(box, { id: '__recent', name: 'Недавние', tracks: recent }, true);
  }
  if (openPl) {
    const pl = list.find((p) => p.id === openPl);
    if (pl) return renderPlaylist(box, pl);
    openPl = null;
  }
  box.append(h('div', { class: 'music-head' },
    h('h3', {}, 'Плейлисты'),
    h('button', { class: 'btn small', onclick: async () => {
      const r = await modal({ title: 'Новый плейлист', fields: [{ name: 'name', label: 'Название', max: 64 }], ok: 'Создать' });
      if (!r?.name?.trim()) return;
      list.push({ id: 'p' + Date.now().toString(36), name: r.name.trim(), tracks: [] });
      await savePlaylists(list);
      renderTab();
    } }, '＋ Создать')));
  const recent = (await window.libre.get('music.recent')) || [];
  const grid = h('div', { class: 'pl-grid' },
    recent.length ? h('div', { class: 'pl-card', onclick: () => { openPl = '__recent'; renderTab(); } }, h('div', { class: 'pl-art recent' }, '↺'), h('b', {}, 'Недавние'), h('div', { class: 'muted' }, recent.length + ' треков')) : null,
    list.map((pl) => h('div', { class: 'pl-card', onclick: () => { openPl = pl.id; renderTab(); } },
      h('div', { class: 'pl-art' }, pl.name.slice(0, 1).toUpperCase()), h('b', {}, pl.name), h('div', { class: 'muted' }, pl.tracks.length + ' треков'))));
  box.append(grid);
  if (!list.length && !recent.length) box.append(h('div', { class: 'empty' }, 'Плейлистов пока нет. Нажмите «⋯» у трека → «Добавить в плейлист».'));
}

function renderPlaylist(box, pl, readonly = false) {
  const listBox = h('div', { class: 'tracks' });
  box.append(h('div', { class: 'music-head' },
    h('button', { class: 'icon-btn', onclick: () => { openPl = null; renderTab(); } }, icon('back')),
    h('h3', {}, pl.name),
    h('span', { class: 'muted' }, pl.tracks.length + ' треков · ' + duration(pl.tracks.reduce((s, t) => s + (t.duration || 0), 0))),
    h('button', { class: 'btn small', onclick: () => pl.tracks.length && playList(pl.tracks, 0) }, '▶ Слушать'),
    readonly ? null : h('button', { class: 'btn small ghost', onclick: async () => {
      const r = await modal({ title: 'Переименовать', fields: [{ name: 'name', label: 'Название', value: pl.name, max: 64 }] });
      if (!r?.name?.trim()) return;
      const list = await playlists();
      list.find((p) => p.id === pl.id).name = r.name.trim();
      await savePlaylists(list);
      renderTab();
    } }, 'Переименовать'),
    readonly ? null : h('button', { class: 'btn small danger', onclick: async () => {
      if (!(await modal({ title: `Удалить «${pl.name}»?`, text: 'Сами песни в чатах останутся.', ok: 'Удалить', danger: true }))) return;
      await savePlaylists((await playlists()).filter((p) => p.id !== pl.id));
      openPl = null;
      renderTab();
    } }, 'Удалить')), listBox);
  drawTracks(listBox, pl.tracks, { playlist: readonly ? null : pl.id });
}

async function movePl(id, i, d) {
  const list = await playlists();
  const pl = list.find((p) => p.id === id);
  const j = i + d;
  if (!pl || j < 0 || j >= pl.tracks.length) return;
  [pl.tracks[i], pl.tracks[j]] = [pl.tracks[j], pl.tracks[i]];
  await savePlaylists(list);
  renderTab();
}

async function removeFromPl(id, i) {
  const list = await playlists();
  const pl = list.find((p) => p.id === id);
  pl?.tracks.splice(i, 1);
  await savePlaylists(list);
  renderTab();
}

// ---------- очередь ----------

function renderQueue(box) {
  box.append(h('div', { class: 'music-head' }, h('h3', {}, 'Очередь'),
    player.queue.length ? h('button', { class: 'btn small ghost', onclick: () => { player.stop(); renderTab(); } }, 'Очистить') : null));
  const listBox = h('div', { class: 'tracks' });
  player.queue.forEach((t, i) => {
    const row = h('div', { class: 'track' + (i === player.index ? ' playing' : ''), 'data-key': t.chatId + ':' + t.msgId },
      h('div', { class: 'cover' }, coverEl(t)),
      h('div', { class: 'track-mid' }, h('div', { class: 'a-title' }, t.title), h('div', { class: 'muted' }, t.performer || '—')),
      h('div', { class: 'muted' }, duration(t.duration)),
      i !== player.index ? h('button', { class: 'icon-btn', title: 'Убрать', onclick: (e) => {
        e.stopPropagation();
        player.queue.splice(i, 1);
        if (i < player.index) player.index--;
        renderTab();
      } }, '✕') : h('span'));
    row.addEventListener('click', () => { player.index = i; player.load(); });
    listBox.append(row);
  });
  if (!player.queue.length) listBox.append(h('div', { class: 'empty' }, 'Очередь пуста'));
  box.append(listBox);
}

// ---------- эквалайзер ----------

function renderEq(box) {
  const eq = player.eq;
  const sliders = h('div', { class: 'eq-bands' });
  const draw = () => {
    clear(sliders);
    EQ_FREQS.forEach((f, i) => {
      const s = h('input', { type: 'range', min: -12, max: 12, step: 0.5, value: player.eq.bands[i], orient: 'vertical', class: 'vrange' });
      s.addEventListener('input', () => {
        const bands = player.eq.bands.slice();
        bands[i] = Number(s.value);
        player.setEq({ bands, preset: 'custom' });
        presetSel.value = 'custom';
      });
      sliders.append(h('label', { class: 'eq-band' }, h('span', { class: 'muted small' }, (player.eq.bands[i] > 0 ? '+' : '') + player.eq.bands[i]), s, h('span', { class: 'small' }, f >= 1000 ? f / 1000 + 'k' : f)));
    });
  };
  const presetSel = h('select', {}, [...Object.entries(EQ_PRESETS).map(([k, [n]]) => h('option', { value: k, selected: eq.preset === k }, n)), h('option', { value: 'custom', selected: eq.preset === 'custom' }, 'Свой')]);
  presetSel.addEventListener('change', () => {
    const p = EQ_PRESETS[presetSel.value];
    if (p) player.setEq({ preset: presetSel.value, bands: p[1].slice() }).then(draw);
  });
  const enabled = h('input', { type: 'checkbox', checked: eq.enabled });
  enabled.addEventListener('change', () => player.setEq({ enabled: enabled.checked }));
  const bass = h('input', { type: 'range', min: 0, max: 15, step: 0.5, value: eq.bass || 0 });
  bass.addEventListener('input', () => player.setEq({ bass: Number(bass.value) }));
  const canvas = h('canvas', { class: 'viz', width: 640, height: 120 });
  box.append(h('div', { class: 'music-head' }, h('h3', {}, 'Эквалайзер'),
    h('label', { class: 'switch' }, enabled, h('span'), ' Включён'), presetSel),
  sliders,
  h('label', { class: 'field inline' }, h('span', {}, 'Усиление баса'), bass),
  canvas);
  draw();
  vizLoop(canvas);
}

function vizLoop(canvas) {
  const ctx = canvas.getContext('2d');
  const frame = () => {
    if (!canvas.isConnected) return;
    const lv = player.levels();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (lv) {
      const n = 64;
      const w = canvas.width / n;
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#8b7cf6';
      ctx.fillStyle = accent;
      for (let i = 0; i < n; i++) {
        const v = lv[Math.floor((i / n) * lv.length * 0.8)] / 255;
        const bh = Math.max(2, v * canvas.height);
        ctx.globalAlpha = 0.35 + v * 0.65;
        ctx.fillRect(i * w + 1, canvas.height - bh, w - 2, bh);
      }
    }
    requestAnimationFrame(frame);
  };
  frame();
}

// ---------- тексты песен ----------

function parseLrc(text) {
  const out = [];
  for (const line of (text || '').split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const words = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: words });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function renderLyrics(box) {
  const t = player.current;
  if (!t) {
    box.append(h('div', { class: 'empty' }, 'Включите трек, чтобы увидеть текст'));
    return;
  }
  box.append(h('div', { class: 'music-head' }, h('h3', {}, t.title), h('span', { class: 'muted' }, t.performer)));
  const body = h('div', { class: 'lyrics' }, h('div', { class: 'muted' }, 'Ищем текст…'));
  box.append(body);
  const key = t.chatId + ':' + t.msgId;
  if (lyricsFor !== key || !lyrics) {
    lyricsFor = key;
    lyrics = null;
    try {
      const r = await window.libre.lyrics({ artist: t.performer, title: t.title, duration: t.duration });
      if (lyricsFor !== key) return;
      lyrics = r ? { lines: parseLrc(r.syncedLyrics), plain: r.plainLyrics, instrumental: r.instrumental } : { lines: [], plain: '' };
    } catch {
      lyrics = { lines: [], plain: '' };
    }
  }
  clear(body);
  if (lyrics.instrumental) body.append(h('div', { class: 'empty' }, '♪ Инструментальная композиция'));
  else if (lyrics.lines.length) {
    lyrics.lines.forEach((l, i) => body.append(h('div', { class: 'ly-line', 'data-i': i, onclick: () => { player.audio.currentTime = l.t; } }, l.text || '♪')));
    syncLyrics();
  } else if (lyrics.plain) body.append(h('pre', { class: 'ly-plain' }, lyrics.plain));
  else body.append(h('div', { class: 'empty' }, state.settings.lyricsOnline === false ? 'Поиск текстов в сети выключен в настройках' : 'Текст не найден'));
}

let lastLine = -1;
function syncLyrics() {
  if (tab !== 'lyrics' || !lyrics?.lines.length) return;
  const now = player.audio.currentTime + 0.25;
  let i = -1;
  for (let k = 0; k < lyrics.lines.length && lyrics.lines[k].t <= now; k++) i = k;
  if (i === lastLine) return;
  lastLine = i;
  document.querySelectorAll('.ly-line').forEach((el) => {
    const n = Number(el.dataset.i);
    el.classList.toggle('on', n === i);
    el.classList.toggle('past', n < i);
  });
  document.querySelector(`.ly-line[data-i="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---------- мини-плеер ----------

function initBar() {
  const bar = $('player-bar');
  const title = bar.querySelector('.pb-title');
  const artist = bar.querySelector('.pb-artist');
  const cover = bar.querySelector('.pb-cover');
  const play = bar.querySelector('[data-act="play"]');
  const seek = bar.querySelector('.pb-seek');
  const cur = bar.querySelector('.pb-cur');
  const total = bar.querySelector('.pb-total');
  const vol = bar.querySelector('.pb-vol');
  const shuffle = bar.querySelector('[data-act="shuffle"]');
  const repeat = bar.querySelector('[data-act="repeat"]');
  const sleep = bar.querySelector('[data-act="sleep"]');
  let dragging = false;

  bar.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    switch (a) {
      case 'play': player.toggle(); break;
      case 'next': player.next(); break;
      case 'prev': player.prev(); break;
      case 'shuffle': player.shuffle = !player.shuffle; sync(); break;
      case 'repeat': player.repeat = { off: 'all', all: 'one', one: 'off' }[player.repeat]; sync(); break;
      case 'lyrics': emit('view', 'music'); showTab('lyrics'); break;
      case 'queue': emit('view', 'music'); showTab('queue'); break;
      case 'eq': emit('view', 'music'); showTab('eq'); break;
      case 'together': togetherMenu(e); break;
      case 'close': player.stop(); break;
      case 'sleep': contextMenu(e.clientX, e.clientY - 200, [
        { label: '15 минут', action: () => player.sleep(15) },
        { label: '30 минут', action: () => player.sleep(30) },
        { label: '1 час', action: () => player.sleep(60) },
        { label: 'До конца трека', action: () => player.sleep(-1) },
        player.sleepAt ? { label: 'Выключить таймер', danger: true, action: () => player.sleep(0) } : null,
      ]); break;
      default: break;
    }
  });
  seek.addEventListener('input', () => { dragging = true; seek.style.setProperty('--p', seek.value / 10 + '%'); cur.textContent = duration((seek.value / 1000) * player.length); });
  seek.addEventListener('change', () => { player.seek(seek.value / 1000); dragging = false; });
  vol.value = player.audio.volume;
  vol.addEventListener('input', () => player.setVolume(Number(vol.value)));

  const sync = () => {
    const t = player.current;
    bar.hidden = !t;
    document.body.classList.toggle('has-player', !!t);
    if (!t) return;
    title.textContent = t.title;
    artist.textContent = t.performer || '—';
    setIcon(play, player.playing ? 'pause' : 'play');
    bar.classList.toggle('loading', player.loading);
    play.title = player.loading ? 'Трек загружается…' : 'Пауза / играть';
    shuffle.classList.toggle('on', player.shuffle);
    repeat.classList.toggle('on', player.repeat !== 'off');
    setIcon(repeat, player.repeat === 'one' ? 'repeatOne' : 'repeat', 20);
    sleep.classList.toggle('on', !!player.sleepAt);
    sleep.title = player.sleepAt ? 'Таймер сна: ' + new Date(player.sleepAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : 'Таймер сна';
  };
  const tg = bar.querySelector('[data-act="together"]');
  together.subscribe(() => {
    const live = together.host.on || together.guest.on;
    tg?.classList.toggle('on', live);
    if (tg) tg.title = together.host.on ? `Эфир идёт · слушают ${together.host.listeners}` : together.guest.on ? 'Вы в эфире друга' : 'Слушать вместе';
  });
  player.addEventListener('track', () => {
    sync();
    const t = player.current;
    clear(cover);
    if (t) cover.append(coverEl(t));
    dragging = false;
    showTime(); // длительность нового трека — сразу, не дожидаясь файла
  });
  player.addEventListener('state', sync);
  const showTime = () => {
    const d = player.length;
    total.textContent = duration(d);
    if (!dragging) {
      cur.textContent = duration(player.audio.currentTime);
      seek.value = d ? Math.round((player.audio.currentTime / d) * 1000) : 0;
      seek.style.setProperty('--p', seek.value / 10 + '%');
    }
  };
  player.addEventListener('time', showTime);
  player.init().then(() => { vol.value = player.audio.volume; });
  sync();
}

export function refreshMusic() {
  renderTab();
}

// «Слушать вместе»: начать эфир в чате или выйти из него
function togetherMenu(e) {
  const { host, guest } = together;
  if (host.on) {
    const chat = state.chats.get(host.chatId);
    return contextMenu(e.clientX, e.clientY - 120, [
      { label: `В эфире: ${chat?.title || 'чат'} · слушают ${host.listeners}`, action: () => emit('open-chat', host.chatId) },
      { label: 'Завершить эфир', danger: true, action: () => stopHosting() },
    ]);
  }
  if (guest.on) return contextMenu(e.clientX, e.clientY - 80, [{ label: 'Выйти из эфира', danger: true, action: () => stopFollowing() }]);
  if (!player.current) { toast('Сначала включите трек', 'bad'); return; }
  pickChatForTogether();
}

function pickChatForTogether() {
  const order = (c) => BigInt(c.positions?.find((p) => p.list._ === 'chatListMain')?.order || '0');
  const chats = [...state.chats.values()].filter((c) => order(c) > 0n && c.permissions?.can_send_audios !== false && !(c.type._ === 'chatTypeSupergroup' && c.type.is_channel))
    .sort((a, b) => (order(b) > order(a) ? 1 : -1));
  const search = h('input', { class: 'pick-search', placeholder: 'Поиск чата', autocomplete: 'off' });
  const list = h('div', { class: 'pick-list' });
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    clear(list).append(...chats.filter((c) => !q || c.title.toLowerCase().includes(q)).slice(0, 100).map((c) => h('button', { type: 'button', class: 'pick-item', onclick: async () => {
      document.querySelector('.modal-back')?.remove();
      await startHosting(c.id);
    } }, avatar(c, 40), h('span', { class: 'pick-name' }, c.title))));
  };
  search.addEventListener('input', fill);
  modal({ title: 'Слушать вместе', text: 'Трек уйдёт в чат, и друзья с Libre (на ПК или телефоне) услышат его с той же секунды. Пауза, перемотка и следующий трек — у всех сразу.', body: h('div', { class: 'picker' }, search, list), ok: 'Отмена', cancel: null });
  fill();
  setTimeout(() => search.focus(), 30);
}
