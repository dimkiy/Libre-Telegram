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
    playlists = raw.map((p) => ({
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
async function resolvePlaylists(playlists, client) {
  const cache = new Map();
  const chatIdOf = async (did) => {
    if (cache.has(did)) return cache.get(did);
    let id = null;
    const candidates = did > 0 ? [did] : [-1000000000000 + did, did];
    for (const c of candidates) {
      try {
        await client.invoke({ _: 'getChat', chat_id: c });
        id = c;
        break;
      } catch { /* такого чата нет — пробуем следующий вариант */ }
    }
    cache.set(did, id);
    return id;
  };
  let lost = 0;
  const out = [];
  for (const p of playlists) {
    const tracks = [];
    for (const t of p.tracks) {
      const chatId = await chatIdOf(t.did);
      if (chatId === null) { lost++; continue; }
      const track = { chatId, msgId: t.mid * 1048576, title: t.title, performer: t.performer, duration: t.duration };
      try {
        const a = (await client.invoke({ _: 'getMessage', chat_id: chatId, message_id: track.msgId })).content?.audio;
        if (a) Object.assign(track, { title: a.title || track.title, performer: a.performer || track.performer, duration: a.duration });
      } catch { /* сообщение не загрузилось — трек всё равно оставляем, проверим при воспроизведении */ }
      tracks.push(track);
    }
    out.push({ id: 'phone' + p.phoneId, name: p.name, tracks });
  }
  return { playlists: out, lost };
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

module.exports = { unpack, convert, resolvePlaylists, resolveDialogs };
