// Перенос настроек Libre с телефона: разбирает облачную копию PrizmaBackup
// (gzip + JSON с файлами SharedPreferences) и переводит её в формат ПК-версии.
// Копию на сервере не меняем: её восстановление на телефоне стирает настройки,
// которых нет в файле, поэтому ПК только читает её.
const zlib = require('node:zlib');

// Ключ prizma_cfg -> настройка ПК-версии.
const SETTINGS = {
  hide_online: 'hideOnline',
  always_online: 'alwaysOnline',
  invisible_read: 'invisibleRead',
  hide_typing: 'hideTyping',
  anti_delete: 'antiDelete',
  keep_history: 'keepHistory',
  strip_exif: 'stripExif',
  archive_lock: 'archiveLock',
  archive_hide_names: 'archiveHideNames',
  hide_ads: 'hideAds',
  music_status: 'musicStatus',
  lyrics_online: 'lyricsOnline',
  anon_forward: 'anonForward',
  input_calc: 'inputCalc',
  clean_links: 'cleanLinks',
  streamer: 'streamer',
  free_translate: 'freeTranslate',
};
const DIALOG_HEX = ['', '#e8534b', '#f5a623', '#f7d038', '#4cc764', '#34c6d6', '#4e8cff', '#a66bff', '#ff6fb0'];
const csv = (v) => (typeof v === 'string' && v ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
const isId = (x) => /^-?\d{1,20}$/.test(x);

const EQ_BANDS = 10;

function unpack(buf) {
  const root = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
  if (!root || typeof root.files !== 'object') throw new Error('Непонятный формат копии');
  const files = {};
  for (const [name, entries] of Object.entries(root.files)) {
    files[name] = {};
    for (const [k, pair] of Object.entries(entries || {})) {
      if (Array.isArray(pair) && pair.length === 2) files[name][k] = pair[1];
    }
  }
  return { made: root.made || 0, files };
}

// Чистое преобразование без обращения к Telegram — удобно проверять.
function convert({ files }) {
  const cfg = files.prizma_cfg || {};
  const settings = {};
  for (const [k, v] of Object.entries(SETTINGS)) {
    if (typeof cfg[k] === 'boolean') settings[v] = cfg[k];
  }
  const pinSha = typeof cfg.archive_pin === 'string' && /^[0-9a-f]{64}$/.test(cfg.archive_pin) ? cfg.archive_pin : null;
  if (!pinSha) delete settings.archiveLock; // замок без PIN не переносим

  // Плейлисты: did/mid — номера диалога и сообщения в Telegram для Android.
  let playlists = [];
  try {
    const raw = JSON.parse(files.prizma_playlist?.playlists || '[]');
    playlists = raw.filter((p) => p && p.id).map((p) => ({
      phoneId: p.id,
      name: String(p.name || 'Плейлист').slice(0, 64),
      tracks: (p.tracks || []).filter((t) => t && t.did && t.mid).map((t) => ({
        did: Number(t.did), mid: Number(t.mid), title: t.t || 'Без названия', performer: t.a || '', duration: Number(t.d) || 0,
      })),
    }));
  } catch {
    playlists = [];
  }

  // Эквалайзер Android: band_N в миллибелах, полос обычно 5; бас 0..1000.
  const eqf = files.prizma_eq || {};
  let eq = null;
  const phoneBands = Object.keys(eqf).filter((k) => /^band_\d+$/.test(k)).sort((a, b) => a.slice(5) - b.slice(5)).map((k) => Number(eqf[k]) / 100);
  if (phoneBands.length || typeof eqf.enabled === 'boolean') {
    const bands = [];
    for (let i = 0; i < EQ_BANDS; i++) {
      if (!phoneBands.length) { bands.push(0); continue; }
      const x = (i / (EQ_BANDS - 1)) * (phoneBands.length - 1);
      const lo = Math.floor(x);
      const hi = Math.min(phoneBands.length - 1, lo + 1);
      const v = phoneBands[lo] + (phoneBands[hi] - phoneBands[lo]) * (x - lo);
      bands.push(Math.max(-12, Math.min(12, Math.round(v * 2) / 2)));
    }
    eq = { enabled: !!eqf.enabled, preset: 'custom', bands, bass: Math.round((Math.max(0, Math.min(1000, Number(eqf.bass) || 0)) / 1000) * 12 * 2) / 2 };
  }
  if (cfg.translate_engine === 1) settings.translateEngine = 'yandex';
  else if (cfg.translate_engine === 0) settings.translateEngine = 'google';
  if (typeof cfg.live_wallpaper === 'boolean' && cfg.live_wallpaper) {
    settings.wallpaper = { type: 'live', palette: Math.max(0, Math.min(4, Number(cfg.live_wallpaper_palette) || 0)), color: '#1f2a36', color2: '#3b2a4f', path: '', dim: 0, blur: 0, motion: true };
  }

  // подарки Libre (PrizmaGifts): «giftId:instId,…», NFT, номера, фоны, крафт, закрепы
  const upgraded = new Set(csv(cfg.pseudo_nft_ids));
  const styles = new Map(csv(cfg.nft_styles).map((p) => p.split(':')).filter((kv) => kv.length === 2 && isId(kv[0])).map(([k, v]) => [k, Number(v) | 0]));
  let next = Number(cfg.nft_next_inst) || -1;
  const list = [];
  for (const part of csv(cfg.showcase_gifts)) {
    const [g, i] = part.split(':');
    if (!isId(g)) continue;
    let inst = isId(i || '') ? i : String(next--);
    const up = upgraded.has(inst);
    list.push({
      giftId: g, inst: Number(inst), up,
      num: up && typeof cfg['nft_num_' + inst] === 'string' ? cfg['nft_num_' + inst] : '',
      style: styles.has(inst) ? styles.get(inst) : Math.abs(Number(inst)) % 10,
      crafted: cfg['nft_crafted_' + inst] === true,
      attr: up && typeof cfg['nft_attr_' + inst] === 'string' ? cfg['nft_attr_' + inst] : '',
    });
  }
  const pins = csv(cfg.showcase_pins).filter((p) => /^p-?\d+$/.test(p));
  const gifts = list.length ? { list: list.slice(0, 150), next: Math.min(next, ...list.map((x) => x.inst).filter((n) => n < 0), -1) - 1, pins } : null;

  // цветные метки чатов (PrizmaDialogColors): «androidDialogId:индекс»
  const dialogColors = [];
  for (const part of csv(cfg.dialog_colors)) {
    const [d, c] = part.split(':');
    const idx = Number(c);
    if (isId(d) && idx > 0 && idx < DIALOG_HEX.length) dialogColors.push({ did: Number(d), color: DIALOG_HEX[idx] });
  }
  return { settings, pinSha, playlists, eq, gifts, dialogColors };
}

// Номера Android -> TDLib: каналы и супергруппы на Android хранятся как -channel_id,
// в TDLib это -100…; номер сообщения в TDLib = серверный номер × 2^20.
const ID = 1048576;
const norm = (x) => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const songKey = (t) => norm(t.performer) + '|' + norm(t.title);
const sameSong = (want, a) => norm(a.title || a.file_name?.replace(/\.[^.]+$/, '')) === norm(want.title) && norm(want.title) !== ''
  && (!norm(want.performer) || !norm(a.performer) || norm(a.performer) === norm(want.performer));
const trackOf = (m, t) => {
  const a = m.content.audio;
  return { chatId: m.chat_id, msgId: m.id, title: a.title || t.title, performer: a.performer || t.performer, duration: a.duration || t.duration };
};

// openTracks — треки открытого плейлиста с сервера Libre: у них есть публичный источник «канал/номер поста».
// Порядок поиска песни: само сообщение → публичный пост → та же песня в других чатах аккаунта.
async function resolvePlaylists(playlists, client, { openTracks = [], onProgress = () => {} } = {}) {
  const chats = new Map();
  const chatIdOf = async (did) => {
    if (chats.has(did)) return chats.get(did);
    let id = null;
    for (const c of did > 0 ? [did] : [-1000000000000 + did, did]) {
      try { await client.invoke({ _: 'getChat', chat_id: c }); id = c; break; } catch { /* такого чата нет — пробуем следующий вариант */ }
    }
    // личный чат, которого ещё нет в списке этого компьютера
    if (id === null && did > 0) id = await client.invoke({ _: 'createPrivateChat', user_id: did, force: false }).then((c) => c.id).catch(() => null);
    chats.set(did, id);
    return id;
  };

  // сообщения берём пачками по чатам: сотни треков не превращаются в сотни запросов
  const direct = new Map(); // «did_mid» -> трек | null (сообщения нет) | undefined (не удалось спросить)
  const byDid = new Map();
  for (const p of playlists) for (const t of p.tracks) if (t.did) byDid.set(t.did, [...(byDid.get(t.did) || []), t]);
  for (const [did, list] of byDid) {
    const chatId = await chatIdOf(did);
    if (chatId === null) { for (const t of list) direct.set(did + '_' + t.mid, null); continue; }
    for (let i = 0; i < list.length; i += 100) {
      const part = list.slice(i, i + 100);
      const r = await client.invoke({ _: 'getMessages', chat_id: chatId, message_ids: part.map((t) => t.mid * ID) }).catch(() => null);
      part.forEach((t, k) => {
        const m = r?.messages?.[k];
        // ответа не было совсем (нет сети) — трек оставляем как есть: он найдётся при воспроизведении
        direct.set(did + '_' + t.mid, r ? (m?.content?._ === 'messageAudio' ? trackOf(m, t) : null) : { chatId, msgId: t.mid * ID, title: t.title, performer: t.performer, duration: t.duration });
      });
    }
  }

  const open = new Map(openTracks.filter((t) => /^[\w]{4,32}\/\d+$/.test(t.src || '')).map((t) => [songKey(t), t]));
  const publicPost = async (t) => {
    const src = t.src || open.get(songKey(t))?.src;
    if (!src) return null;
    const [name, post] = src.split('/');
    try {
      const chat = await client.invoke({ _: 'searchPublicChat', username: name });
      const m = await client.invoke({ _: 'getMessage', chat_id: chat.id, message_id: Number(post) * ID });
      return m.content?._ === 'messageAudio' ? trackOf(m, t) : null;
    } catch { return null; }
  };
  let stop = false; // Telegram попросил подождать — дальше не ищем, чтобы не получить ограничение
  const search = async (t) => {
    if (stop || !norm(t.title)) return null;
    try {
      const r = await client.invoke({ _: 'searchMessages', chat_list: null, query: [t.performer, t.title].filter(Boolean).join(' '), offset: '', limit: 30, filter: { _: 'searchMessagesFilterAudio' }, chat_type_filter: null, min_date: 0, max_date: 0 });
      const m = (r.messages || []).find((x) => x.content?._ === 'messageAudio' && sameSong(t, x.content.audio));
      return m ? trackOf(m, t) : null;
    } catch (e) { if (e.code === 429 || /FLOOD|Too Many/i.test(e.message)) stop = true; return null; }
  };

  const total = playlists.reduce((n, p) => n + p.tracks.length, 0);
  const again = new Map(); // одна песня может лежать в нескольких плейлистах
  const missing = [];
  const out = [];
  let done = 0, found = 0;
  for (const p of playlists) {
    const tracks = [];
    const seen = new Set();
    for (const t of p.tracks) {
      let track = t.did ? direct.get(t.did + '_' + t.mid) : null;
      if (!track) {
        const k = songKey(t);
        if (!again.has(k)) again.set(k, (await publicPost(t)) || (await search(t)));
        track = again.get(k);
        if (track) found++;
      }
      onProgress(++done, total);
      if (!track) { missing.push([t.performer, t.title].filter(Boolean).join(' — ')); continue; }
      const key = track.chatId + ':' + track.msgId;
      if (seen.has(key)) continue;
      seen.add(key);
      tracks.push({ ...track });
    }
    out.push({ id: 'phone' + p.phoneId, name: p.name, tracks });
  }
  return { playlists: out, lost: missing.length, missing: [...new Set(missing)], found };
}

// Повторный перенос не стирает сделанное на ПК: свои треки и новое имя плейлиста остаются.
// phoneKeys — что пришло с телефона в прошлый раз: убранное с тех пор на телефоне уберётся и здесь.
function mergePlaylists(mine, fresh) {
  const key = (t) => t.chatId + ':' + t.msgId;
  const next = fresh.map((p) => {
    const old = mine.find((x) => x.id === p.id);
    const phoneKeys = p.tracks.map(key);
    const base = { ...p, phoneName: p.name, phoneKeys };
    if (!old) return base;
    const have = new Set(phoneKeys), was = new Set(old.phoneKeys || []);
    // копии до 1.0.0 не помнили, что пришло с телефона, — тогда ничего не убираем
    return { ...base, name: old.phoneName && old.name !== old.phoneName ? old.name : p.name, tracks: [...p.tracks, ...old.tracks.filter((t) => !have.has(key(t)) && !was.has(key(t)))] };
  });
  return [...mine.map((p) => next.find((x) => x.id === p.id) || p), ...next.filter((p) => !mine.some((x) => x.id === p.id))];
}

// номера диалогов Android -> TDLib для цветных меток
async function resolveDialogs(items, client) {
  const out = {};
  for (const { did, color } of items) {
    const candidates = did > 0 ? [did] : [-1000000000000 + did, did];
    for (const c of candidates) {
      try { await client.invoke({ _: 'getChat', chat_id: c }); out[c] = color; break; } catch { /* нет такого чата */ }
    }
  }
  return out;
}

module.exports = { unpack, convert, resolvePlaylists, mergePlaylists, resolveDialogs };
