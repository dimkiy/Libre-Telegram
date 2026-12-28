// Libre для ПК — основной процесс Electron.
// Держит клиент TDLib, применяет функции приватности Libre (невидимка, антиудаление,
// история правок, «всегда в сети») и передаёт события в окно.

const { Readable } = require('stream');
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, net, nativeImage, screen, session } = require('electron');
const { pathToFileURL, fileURLToPath } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const tdl = require('tdl');
const { getTdjson } = require('prebuilt-tdlib');
const { Store } = require('./store');
const { LibreCloud } = require('./cloud');
const phoneImport = require('./phone-import');

const APP_VERSION = '1.0.0';
// Установленная и переносная версии хранят всё в одной папке (%APPDATA%\libre-desktop),
// чтобы фон, подарки и настройки не терялись при переходе с одной на другую.
// Старая переносная хранила данные рядом с .exe (Libre-data) — их переносим при первом запуске.
const DATA = process.env.LIBRE_DATA || app.getPath('userData');
const LEGACY_DIRS = process.env.LIBRE_DATA ? [] : [process.env.PORTABLE_EXECUTABLE_DIR, path.dirname(process.execPath)]
  .filter(Boolean).map((d) => path.join(d, 'Libre-data'));
if (process.env.LIBRE_LEGACY) LEGACY_DIRS.push(process.env.LIBRE_LEGACY); // для проверки переноса

// Настройки Libre — те же переключатели, что в PrizmaConfig.java.
const DEFAULT_SETTINGS = {
  hideOnline: false,      // не показывать «в сети»
  alwaysOnline: false,    // «всегда в сети»
  invisibleRead: false,   // читать без галочек «прочитано»
  hideTyping: false,      // не показывать «печатает…»
  antiDelete: true,       // оставлять удалённые собеседником сообщения
  keepHistory: true,      // хранить историю правок сообщений
  tgSync: true,           // хранить данные Libre в облаке Telegram (файл в «Избранном»)
  stripExif: true,        // удалять геоданные из фото
  archiveLock: false,     // PIN на архив
  archiveHideNames: false, // скрывать названия чатов в архиве
  hideAds: true,          // скрывать рекламу в каналах
  anonForward: false,     // пересылать без автора
  screenBlur: false,      // размывать окно, когда оно не в фокусе
  musicStatus: false,     // трек в «О себе», пока играет музыка
  lyricsOnline: true,     // искать тексты песен в сети
  theme: 'night',
  // уведомления (NotificationsController + PrizmaSounds)
  notify: true,           // всплывающие уведомления
  notifyPreview: true,    // показывать текст сообщения
  notifySound: true,      // звук
  notifyGroups: true,     // из групп
  notifyChannels: false,  // из каналов
  notifyFlash: true,      // мигать значком на панели задач
  stories: true,          // истории над списком чатов
  storiesMuted: false,
  mediaStrip: true,       // полоса медиа под шапкой чата (PrizmaMiniPlayer)
  animatedEmoji: true,    // анимированные эмодзи Telegram
  gpu: true,              // аппаратное ускорение (выкл. — меньше памяти)
  appIcon: 'classic',     // PrizmaAppIcon: цвет иконки в панели задач
  notifyStyle: 'libre',   // 'libre' — окошки как в Telegram Desktop, 'system' — уведомления Windows
  chatSounds: true,       // звуки при отправке и в открытом чате
  soundVolume: 80,
  // оформление
  snow: true,             // снег на фоне чата
  textSize: 16,           // размер текста сообщений
  // функции Libre
  inputCalc: true,        // PrizmaInputCalc: подсказка-калькулятор в поле ввода
  cleanLinks: true,       // PrizmaLinks: убирать метки слежения из ссылок
  streamer: false,        // PrizmaStreamer: скрывать номера и текст уведомлений
  freeTranslate: true,    // PrizmaTranslate: перевод без Premium
  translateEngine: 'google', // google | yandex
  translateTo: 'ru',
  // PrizmaWallpaper: default | live | color | gradient | image | video
  wallpaper: { type: 'default', palette: 0, color: '#1f2a36', color2: '#3b2a4f', path: '', dim: 0, blur: 0, motion: true },
  cloudSync: true,        // сохранять настройки в Libre Cloud
  // свой интерфейс
  look: { accent: '', outBubble: '', radius: 17, density: 'normal', avatars: 'round', font: 'Roboto', listWidth: 360, bubbleTails: true, animations: true },
  glass: true,            // «Стекло»: обои на всё окно, полупрозрачные панели (вид по умолчанию)
  // null — включается вместе со «Стеклом»; true/false — выбор человека
  sideRail: null, island: null, chatLyrics: null, ambient: null, rowBanners: null,
  userTheme: '',          // своя тема из файла (ui.themes)
  quickTabs: false,       // вкладки быстрых чатов под перепиской
  timeSeconds: false,     // секунды во времени сообщений
  boldText: false,        // жирный текст сообщений
  // оптимизация
  perf: 'balance',        // ultra | balance | weak | turbo
  ramLimit: false, ramLimitMb: 768, ramHard: false,
  // сеть
  wsProxy: false,         // локальный WebSocket-прокси прямо к серверам Telegram
  autoMtproto: false,     // искать публичные MTProto-прокси, когда связи нет
  fastDownload: 0,        // 0 | 1 | 2 — загружать медиа открытого чата заранее
  fastUpload: false,      // начинать отправку файла, пока вы пишете подпись
};

const store = new Store(path.join(DATA, 'libre.json'), {
  telegram: { apiId: 0, apiHash: '' },
  settings: DEFAULT_SETTINGS,
  cloud: { enabled: true, host: '', bot: '', tokens: {} },
  music: { playlists: [], eq: { enabled: false, preset: 'flat', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: 0, volume: 1 }, recent: [] },
  kept: {},      // антиудаление: "chatId:msgId" -> сообщение
  history: {},   // история правок: "chatId:msgId" -> [{date, content}]
  pin: null,     // PIN архива: { salt, hash }
  bioBackup: null,
});

// «Стекло» стало видом по умолчанию. Прежняя версия записывала в файл и значения по умолчанию, поэтому «выключено»
// там не всегда выбор человека: включаем один раз, а окно предложит вернуть прежний вид. Своя тема важнее — её не трогаем.
if (!store.get('ui.glassDefault')) {
  let old = null;
  try { old = JSON.parse(fs.readFileSync(path.join(DATA, 'libre.json'), 'utf8')).settings; } catch { /* первый запуск */ }
  if (old && !old.glass) {
    store.set('settings.glass', !old.userTheme);
    if (!old.userTheme) store.set('ui.wasClassic', true);
  }
  store.set('ui.glassDefault', true);
}

let win = null;
let client = null;
let me = null;
let onlineTimer = null;
const cloud = new LibreCloud(store, () => client);

const setting = (k) => store.get('settings.' + k);

// ---------- перенос данных старой переносной версии ----------
function copyWallFile(p, fromDir) {
  if (typeof p !== 'string' || !p) return p;
  const src = fs.existsSync(p) ? p : path.join(fromDir, 'wallpapers', path.basename(p));
  if (!fs.existsSync(src)) return '';
  const dir = path.join(DATA, 'wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  const dst = path.join(dir, path.basename(src));
  if (path.resolve(src).toLowerCase() !== path.resolve(dst).toLowerCase()) fs.copyFileSync(src, dst);
  return dst;
}
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Переносит настройки из другого libre.json: что уже настроено здесь, не трогаем.
function mergeFrom(file) {
  const other = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fromDir = path.dirname(file);
  const done = [];
  for (const [k, v] of Object.entries(other.settings || {})) {
    const cur = store.get('settings.' + k);
    if (!(k in DEFAULT_SETTINGS) || sameJSON(v, cur) || !sameJSON(cur, DEFAULT_SETTINGS[k])) continue;
    store.set('settings.' + k, k === 'wallpaper' ? { ...v, path: copyWallFile(v.path, fromDir) } : v);
    done.push(k);
  }
  for (const [k, v] of Object.entries(other.ui || {})) {
    if (k === 'cloudConnected') { if (v) store.set('ui.cloudConnected', true); continue; }
    const cur = store.get('ui.' + k);
    if (k === 'chatWallpapers' && v && typeof v === 'object') {
      const out = { ...(cur || {}) };
      for (const [cid, w] of Object.entries(v)) if (!out[cid]) out[cid] = { ...w, path: copyWallFile(w.path, fromDir) };
      store.set('ui.chatWallpapers', out);
    } else if (cur && typeof cur === 'object' && v && typeof v === 'object' && !Array.isArray(v)) {
      store.set('ui.' + k, { ...v, ...cur });
    } else if (cur === undefined) store.set('ui.' + k, v);
    done.push('ui.' + k);
  }
  const pls = other.music?.playlists || [];
  const mine = store.get('music.playlists') || [];
  const add = pls.filter((p) => !mine.some((x) => x.id === p.id));
  if (add.length) { store.set('music.playlists', [...mine, ...add]); done.push('playlists'); }
  store.flush();
  return done;
}

function migrateLegacy() {
  for (const dir of LEGACY_DIRS) {
    const file = path.join(dir, 'libre.json');
    if (!fs.existsSync(file) || fs.existsSync(path.join(dir, 'MIGRATED.txt'))) continue;
    try {
      // вход в Telegram тоже переносим, если здесь его ещё нет
      const td = path.join(dir, 'tdlib');
      if (fs.existsSync(td) && !fs.existsSync(path.join(DATA, 'tdlib'))) {
        fs.cpSync(td, path.join(DATA, 'tdlib'), { recursive: true });
        const other = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (other.telegram?.apiId && !store.get('telegram.apiId')) store.set('telegram', other.telegram);
      }
      mergeFrom(file);
      fs.writeFileSync(path.join(dir, 'MIGRATED.txt'), 'Данные перенесены в ' + DATA + '\r\nЭту папку можно удалить.\r\n');
    } catch (e) {
      console.error('перенос данных', dir, e);
    }
  }
}
migrateLegacy();

// ---------- настройки ПК-версии в Libre Cloud ----------
// Одна копия на аккаунт (/v1/backup) общая с телефоном: телефонную часть (files) не трогаем,
// свою кладём рядом в поле desktop — Android-версия его не читает и не стирает свои настройки.
const zlib = require('node:zlib');
const SKIP_UI = new Set(['split', 'giftCards', 'giftsRx', 'cloudConnected', 'tips', 'glassDefault', 'glassNotice', 'wasClassic', 'plugins']);
async function cloudRoot() {
  try {
    return JSON.parse(zlib.gunzipSync(await cloud.raw('/v1/backup')).toString('utf8'));
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}
function wallFiles() {
  const list = [store.get('settings.wallpaper')?.path, store.get('ui.walletCard')?.image, ...Object.values(store.get('ui.chatWallpapers') || {}).map((w) => w?.path)];
  const out = {};
  let total = 0;
  for (const p of list) {
    if (!p || out[path.basename(p)] || !fs.existsSync(p)) continue;
    const sz = fs.statSync(p).size;
    if (total + sz > 7 * 1024 * 1024) continue; // большие видео-фоны в копию не кладём
    out[path.basename(p)] = fs.readFileSync(p).toString('base64');
    total += sz;
  }
  return out;
}
function desktopPayload(extra = {}) {
  const ui = Object.fromEntries(Object.entries(store.get('ui') || {}).filter(([k]) => !SKIP_UI.has(k)));
  return { v: 1, made: Math.floor(Date.now() / 1000), app: APP_VERSION, settings: store.get('settings'), ui, music: { playlists: store.get('music.playlists'), eq: store.get('music.eq') }, walls: wallFiles(), ...extra };
}
async function cloudSave() {
  if (!client || !me) throw new Error('Сначала войдите в Telegram');
  const root = (await cloudRoot()) || { v: 1, files: {} };
  if (typeof root.files !== 'object' || !root.files) root.files = {};
  root.desktop = desktopPayload();
  root.made = root.made || root.desktop.made;
  const buf = zlib.gzipSync(Buffer.from(JSON.stringify(root), 'utf8'));
  if (buf.length > 11.5 * 1024 * 1024) throw new Error('Копия получилась слишком большой');
  await cloud.call('PUT', '/v1/backup', buf);
  store.set('ui.cloudSavedAt', root.desktop.made);
  return { date: root.desktop.made, size: buf.length };
}
// автосохранение: через минуту после последнего изменения, если Libre Cloud подключён
let syncTimer = null;
function syncSoon() {
  if (!setting('cloudSync') || !store.get('ui.cloudConnected') || process.env.LIBRE_MOCK) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncTimer = null; cloudSave().catch((e) => console.error('автосохранение в Libre Cloud', e.message)); }, 60 * 1000);
}
async function flushSync() {
  // данные в Telegram — отправляем при выходе, если были изменения
  if (sync.timer) { clearTimeout(sync.timer); sync.timer = null; await Promise.race([tgSave().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]); }
  if (!syncTimer) return;
  clearTimeout(syncTimer);
  syncTimer = null;
  await Promise.race([cloudSave().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
}

async function cloudRestore() {
  const root = await cloudRoot();
  const d = root?.desktop;
  if (!d) throw new Error('В Libre Cloud нет сохранённых настроек ПК-версии');
  return applyDesktop(d);
}

function applyDesktop(d) {
  const dir = path.join(DATA, 'wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  const fix = (p) => {
    if (!p) return '';
    const name = path.basename(p);
    const dst = path.join(dir, name);
    if (d.walls?.[name] && !fs.existsSync(dst)) fs.writeFileSync(dst, Buffer.from(d.walls[name], 'base64'));
    return fs.existsSync(dst) ? dst : '';
  };
  for (const [k, v] of Object.entries(d.settings || {})) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    store.set('settings.' + k, k === 'wallpaper' ? { ...v, path: fix(v.path), type: v.path && !fix(v.path) ? 'default' : v.type } : v);
  }
  for (const [k, v] of Object.entries(d.ui || {})) {
    if (SKIP_UI.has(k)) continue;
    if (k === 'chatWallpapers' && v) store.set('ui.chatWallpapers', Object.fromEntries(Object.entries(v).map(([c, w]) => [c, { ...w, path: fix(w.path) }]).filter(([, w]) => !w.path && w.type !== 'image' && w.type !== 'video' ? true : !!w.path)));
    else if (k === 'walletCard' && v) store.set('ui.walletCard', { ...v, image: fix(v.image) });
    else store.set('ui.' + k, v);
  }
  if (d.music?.playlists) {
    const mine = store.get('music.playlists') || [];
    store.set('music.playlists', [...mine.filter((p) => !d.music.playlists.some((x) => x.id === p.id)), ...d.music.playlists]);
  }
  if (d.music?.eq) store.set('music.eq', d.music.eq);
  // сохранённые удалённые сообщения и история правок — объединяем с тем, что уже есть на этом ПК
  if (d.kept && typeof d.kept === 'object') store.set('kept', { ...d.kept, ...(store.get('kept') || {}) });
  if (d.history && typeof d.history === 'object') store.set('history', { ...d.history, ...(store.get('history') || {}) });
  store.set('ui.cloudSavedAt', d.made);
  store.flush();
  applyOnline();
  return { date: d.made };
}

// ---------- данные Libre в облаке Telegram ----------
// Всё, что есть только в Libre (оформление, фоны, метки, плейлисты, кошелёк, удалённые сообщения…), лежит
// одним файлом в «Избранном» Telegram. Libre сам обновляет его после изменений и подтягивает на других ПК.
// Libre Cloud для этого не нужен: данные хранятся в вашем собственном облаке Telegram.
const TG_TAG = '#libre_sync';
const sync = { busy: false, timer: null, check: null };
const capJson = (obj, max) => {
  // самое новое оставляем, пока не влезет в max байт
  const entries = Object.entries(obj || {});
  let out = Object.fromEntries(entries);
  while (entries.length && Buffer.byteLength(JSON.stringify(out)) > max) { entries.splice(0, Math.ceil(entries.length / 4)); out = Object.fromEntries(entries); }
  return out;
};
async function tgFind() {
  if (!client || !me) return null;
  const id = store.get('sync.tgMsg');
  if (id) {
    const m = await client.invoke({ _: 'getMessage', chat_id: me.id, message_id: id }).catch(() => null);
    if (m?.content?._ === 'messageDocument' && m.content.caption?.text?.startsWith(TG_TAG)) return m;
  }
  const r = await client.invoke({ _: 'searchChatMessages', chat_id: me.id, topic_id: null, query: TG_TAG, sender_id: null, from_message_id: 0, offset: 0, limit: 10, filter: { _: 'searchMessagesFilterDocument' } }).catch(() => null);
  const found = (r?.messages || []).filter((m) => m.content?.caption?.text?.startsWith(TG_TAG));
  if (!found.length) return null;
  // лишние старые копии убираем, чтобы в «Избранном» был один файл
  if (found.length > 1) client.invoke({ _: 'deleteMessages', chat_id: me.id, message_ids: found.slice(1).map((m) => m.id), revoke: true }).catch(() => {});
  store.set('sync.tgMsg', found[0].id);
  return found[0];
}
const remoteTime = (m) => m ? (m.edit_date || m.date) : 0;

async function tgSave() {
  if (!client || !me) throw new Error('Сначала войдите в Telegram');
  if (sync.busy) return { busy: true };
  sync.busy = true;
  try {
    const payload = desktopPayload({ kept: capJson(store.get('kept'), 3e6), history: capJson(store.get('history'), 1e6) });
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    if (buf.length > 40 * 1024 * 1024) throw new Error('Данные Libre получились слишком большими');
    const dir = path.join(DATA, 'sync');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'libre-sync.json.gz');
    fs.writeFileSync(file, buf);
    const when = new Date().toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const content = { _: 'inputMessageDocument', document: { _: 'inputDocument', document: { _: 'inputFileLocal', path: file }, thumbnail: null, disable_content_type_detection: true },
      caption: { _: 'formattedText', text: `${TG_TAG} Данные Libre для ПК (обновлено ${when}). Не удаляйте этот файл: из него Libre переносит оформление, фоны, метки, плейлисты и остальное на другие компьютеры.`, entities: [] } };
    await client.invoke({ _: 'createPrivateChat', user_id: me.id, force: false }).catch(() => {});
    const old = await tgFind();
    if (old) await client.invoke({ _: 'editMessageMedia', chat_id: me.id, message_id: old.id, reply_markup: null, input_message_content: content });
    else {
      const m = await client.invoke({ _: 'sendMessage', chat_id: me.id, topic_id: null, reply_to: null, options: { _: 'messageSendOptions', disable_notification: true }, reply_markup: null, input_message_content: content });
      sync.pending = m.id;
    }
    store.set('sync.tgAt', Math.floor(Date.now() / 1000) + 2);
    store.set('sync.dirty', false);
    // часы ПК и Telegram могут расходиться: запоминаем время правки по данным сервера, когда файл загрузится
    setTimeout(async () => { const m = await tgFind().catch(() => null); if (m && !store.get('sync.dirty')) store.set('sync.tgAt', remoteTime(m)); }, 30000);
    return { date: payload.made, size: buf.length };
  } finally { sync.busy = false; }
}

async function tgRestore(m) {
  m = m || await tgFind();
  if (!m) throw new Error('В Избранном Telegram ещё нет данных Libre');
  const f = await client.invoke({ _: 'downloadFile', file_id: m.content.document.document.id, priority: 32, offset: 0, limit: 0, synchronous: true });
  if (!f?.local?.path) throw new Error('Не удалось скачать файл с данными');
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f.local.path)).toString('utf8'));
  const r = applyDesktop(d);
  store.set('sync.tgAt', remoteTime(m));
  store.set('sync.dirty', false);
  return r;
}

// сверка: на другом ПК данные новее — берём их; здесь были изменения — отправляем свои
async function tgCheck(startup = false) {
  if (!client || !me || setting('tgSync') === false || process.env.LIBRE_MOCK || sync.busy) return;
  try {
    const m = await tgFind();
    const dirty = !!store.get('sync.dirty');
    const at = store.get('sync.tgAt') || 0;
    if (m && remoteTime(m) > at + 5 && !dirty) {
      // окно в работе — не перезагружаем его под рукой, подождём следующей сверки
      if (!startup && win?.isFocused()) return;
      await tgRestore(m);
      win?.webContents.reload();
    } else if (!m || dirty) await tgSave();
  } catch (e) { console.error('синхронизация с Telegram', e.message); }
}
function tgSoon() {
  if (setting('tgSync') === false || process.env.LIBRE_MOCK) return;
  store.set('sync.dirty', true);
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => { sync.timer = null; tgSave().catch((e) => console.error('сохранение в Telegram', e.message)); }, 45 * 1000);
}

// ---------- учётные данные Telegram ----------

function readDotEnv() {
  const out = {};
  for (const file of [path.join(app.getAppPath(), '.env'), path.join(DATA, '.env')]) {
    try {
      for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
        if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    } catch { /* нет файла */ }
  }
  return out;
}

// Ключи, вшитые при сборке (scripts/embed-keys.js) — как BuildConfig.TG_APP_ID в Android-версии.
function embeddedKeys() {
  try {
    const k = JSON.parse(fs.readFileSync(path.join(__dirname, 'keys.json'), 'utf8'));
    return k.apiId && /^[0-9a-f]{32}$/i.test(k.apiHash) ? k : null;
  } catch {
    return null;
  }
}

function credentials() {
  // Порядок: ключи, введённые вручную (запасной путь) → вшитые в сборку → .env / окружение (разработка).
  if (store.get('telegram.apiId') && store.get('telegram.apiHash')) {
    return { apiId: Number(store.get('telegram.apiId')), apiHash: String(store.get('telegram.apiHash')) };
  }
  const built = embeddedKeys();
  if (built) return built;
  const env = { ...readDotEnv(), ...process.env };
  const apiId = Number(env.TELEGRAM_APP_ID || 0);
  const apiHash = String(env.TELEGRAM_APP_HASH || '');
  return apiId && apiHash ? { apiId, apiHash } : null;
}

// ---------- TDLib ----------

// В собранном .exe библиотека лежит в app.asar.unpacked: загрузить DLL из архива asar нельзя.
tdl.configure({ tdjson: getTdjson().replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'), verbosityLevel: 1 });

const cache = new Map(); // "chatId:msgId" -> message, для антиудаления и истории правок
const CACHE_MAX = 30000;
const selfDeleted = new Map(); // то, что удалили мы сами, — его не сохраняем
const SELF_TTL = 60_000;

const key = (chatId, id) => `${chatId}:${id}`;

function remember(msg) {
  if (!msg || msg._ !== 'message') return;
  const k = key(msg.chat_id, msg.id);
  cache.delete(k);
  cache.set(k, msg);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

function rememberResult(res) {
  if (!res || typeof res !== 'object') return;
  if (res._ === 'message') remember(res);
  if (Array.isArray(res.messages)) res.messages.forEach(remember);
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// Отдельные окна чатов и вторая половина экрана — та же страница, клиент TDLib у всех один.
const paneWins = new Map(); // chatId -> BrowserWindow
function frames(all = true) {
  const out = [];
  for (const w of all ? [win, ...paneWins.values()] : [win]) {
    if (!w || w.isDestroyed()) continue;
    try { out.push(...w.webContents.mainFrame.framesInSubtree); } catch { /* страница перезагружается */ }
  }
  return out;
}
function broadcast(channel, payload, except = null) {
  for (const f of frames()) {
    if (f === except) continue;
    try { f.send(channel, payload); } catch { /* рамку уже закрыли */ }
  }
}

function startClient() {
  if (process.env.LIBRE_MOCK) {
    client = require('./mock').createMock(onUpdate); // проверка интерфейса без аккаунта
    return;
  }
  const creds = credentials();
  if (!creds) {
    send('libre:state', { _: 'needSetup' });
    return;
  }
  client = tdl.createClient({
    apiId: creds.apiId,
    apiHash: creds.apiHash,
    databaseDirectory: path.join(DATA, 'tdlib', 'db'),
    filesDirectory: path.join(DATA, 'tdlib', 'files'),
    tdlibParameters: {
      use_message_database: true,
      use_file_database: true,
      use_chat_info_database: true,
      use_secret_chats: false,
      system_language_code: app.getLocale() || 'ru',
      device_model: process.platform === 'win32' ? 'PC 64bit' : 'Desktop',
      system_version: process.platform === 'win32' ? 'Windows ' + require('node:os').release() : require('node:os').type(),
      application_version: 'Libre Desktop ' + APP_VERSION,
    },
  });
  client.on('error', (e) => send('libre:error', String(e?.message || e)));
  client.on('update', onUpdate);
}

let lastAuth = null;
let lastConn = null; // состояние связи с Telegram — для экрана входа

// VPN в режиме «Прокси»: TDLib сам системный прокси не видит
const sysProxy = require('./sysproxy').createSysProxy({
  getClient: () => client,
  getAuth: () => lastAuth,
  getConn: () => lastConn,
  enabled: () => setting('sysProxy') !== false,
  resolve: (url) => session.defaultSession.resolveProxy(url),
  // даём движку пару секунд соединиться самому; не вышло — экран входа перезапустит его
  onChange: () => setTimeout(() => {
    if (!/Ready|Updating/.test(lastConn?._ || '')) send('libre:proxyChanged');
  }, 3000),
});

const netBoost = require('./netboost').createNetBoost({
  getClient: () => client,
  getAuth: () => lastAuth,
  getConn: () => lastConn,
  setting: (k) => setting(k),
  load: () => store.get('net.ws'),
  save: (v) => store.set('net.ws', v),
  onChange: () => send('libre:proxyChanged', 'boost'),
  fetchList: async (url) => {
    if (process.env.LIBRE_MOCK) return ''; // тесты не ходят в сеть
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.text()).slice(0, 1_000_000);
  },
});

const ramGuard = require('./ramguard').createRamGuard({
  app,
  setting: (k) => setting(k),
  clean: () => freeMemory(),
  restart: () => win?.webContents.reload(),
  isHidden: () => !!win && !win.isDestroyed() && (win.isMinimized() || !win.isVisible()),
});
// освободить память: кэши картинок и анимаций в окнах, кэш сети, сборка мусора
async function freeMemory() {
  broadcast('libre:trim');
  if (!win || win.isDestroyed()) return;
  await win.webContents.session.clearCache().catch(() => {});
  const d = win.webContents.debugger;
  if (d.isAttached() || win.webContents.isDevToolsOpened()) return;
  try { d.attach('1.3'); await d.sendCommand('HeapProfiler.collectGarbage'); } catch { /* не вышло — кэши всё равно очищены */ } finally { try { d.detach(); } catch { /* не подключались */ } }
}

function onUpdate(u) {
  switch (u._) {
    case 'updateAuthorizationState':
      lastAuth = u.authorization_state;
      if (u.authorization_state._ === 'authorizationStateReady') onReady();
      if (!process.env.LIBRE_MOCK && /Wait(PhoneNumber)$|Ready$/.test(u.authorization_state._)) { sysProxy.tick(); netBoost.tick(); }
      if (u.authorization_state._ === 'authorizationStateClosed') {
        client = null;
        me = null;
        lastAuth = null;
        lastConn = null;
        setTimeout(startClient, 300);
      }
      break;
    case 'updateConnectionState':
      lastConn = u.state;
      break;
    case 'updateNewMessage':
      remember(u.message);
      break;
    case 'updateMessageContent':
      onEdited(u);
      break;
    case 'updateDeleteMessages':
      u = onDeleted(u);
      break;
    case 'updateUserStatus':
      // при «скрыть в сети» TDLib может сам выставить онлайн — возвращаем офлайн
      if (me && u.user_id === me.id && setting('hideOnline') && u.status._ === 'userStatusOnline') {
        client?.invoke({ _: 'setOption', name: 'online', value: { _: 'optionValueBoolean', value: false } }).catch(() => {});
      }
      break;
  }
  if (u) broadcast('td:update', u);
}

async function onReady() {
  try {
    me = await client.invoke({ _: 'getMe' });
    cloud.setUser(me.id);
    applyOnline();
    // данные Libre из облака Telegram: через 8 с после входа, затем каждые 5 минут
    setTimeout(() => tgCheck(true), 8000);
    clearInterval(sync.check);
    sync.check = setInterval(() => tgCheck(false), 5 * 60 * 1000);
  } catch (e) {
    send('libre:error', e.message);
  }
}

function applyOnline() {
  clearInterval(onlineTimer);
  if (!client || !me) return;
  const set = (v) => client.invoke({ _: 'setOption', name: 'online', value: { _: 'optionValueBoolean', value: v } }).catch(() => {});
  if (setting('alwaysOnline')) {
    set(true);
    onlineTimer = setInterval(() => set(true), 60_000);
  } else if (setting('hideOnline')) {
    set(false);
  } else {
    set(win?.isFocused() ?? true);
  }
}

// Антиудаление — порт PrizmaAntiDelete.java.
function onDeleted(u) {
  if (!u.is_permanent || u.from_cache || !setting('antiDelete')) return u;
  const now = Date.now();
  const gone = [];
  const kept = [];
  for (const id of u.message_ids) {
    const k = key(u.chat_id, id);
    const self = selfDeleted.get(k);
    const msg = cache.get(k);
    if ((self && now - self < SELF_TTL) || !msg) {
      gone.push(id);
    } else {
      store.set(`kept.${k}`, { ...msg, libre_deleted: now });
      kept.push(id);
    }
  }
  pruneKept();
  if (kept.length) { broadcast('libre:kept', { chat_id: u.chat_id, message_ids: kept }); store.set('sync.dirty', true); }
  return gone.length ? { ...u, message_ids: gone } : null;
}

function pruneKept() {
  const all = store.get('kept') || {};
  const keys = Object.keys(all);
  if (keys.length <= 5000) return;
  keys.sort((a, b) => all[a].libre_deleted - all[b].libre_deleted);
  for (const k of keys.slice(0, keys.length - 5000)) delete all[k];
  store.save();
}

// История правок — порт PrizmaHistory.java.
function onEdited(u) {
  const k = key(u.chat_id, u.message_id);
  const old = cache.get(k);
  if (old) {
    if (setting('keepHistory')) {
      const list = store.get(`history.${k}`) || [];
      list.push({ date: old.edit_date || old.date, content: old.content });
      store.set(`history.${k}`, list.slice(-20));
    }
    old.content = u.new_content;
  }
}

// Вызовы TDLib из окна проходят через фильтр приватности.
const openIn = new Map(); // рамка окна -> открытый в ней чат
async function invoke(req, from = '') {
  if (!client) throw new Error('Клиент Telegram не запущен');
  switch (req._) {
    case 'openChat': if (from) openIn.set(from, req.chat_id); break;
    case 'closeChat':
      if (from) openIn.delete(from);
      if ([...openIn.values()].includes(req.chat_id)) return { _: 'ok', libre_skipped: true }; // чат открыт в другом окне
      break;
    case 'viewMessages':
      // «Нечитайка»: этот чат остаётся непрочитанным, пока не отметите его сами
      if ((setting('invisibleRead') || store.get('ui.keepUnread')?.[req.chat_id]) && !req.libre_force) {
        return { _: 'ok', libre_skipped: true };
      }
      delete req.libre_force;
      break;
    case 'sendChatAction':
      if (setting('hideTyping')) return { _: 'ok', libre_skipped: true };
      break;
    case 'setOption':
      if (req.name === 'online' && req.value?.value === true && setting('hideOnline') && !setting('alwaysOnline')) {
        return { _: 'ok', libre_skipped: true };
      }
      break;
    case 'deleteMessages':
      for (const id of req.message_ids) selfDeleted.set(key(req.chat_id, id), Date.now());
      for (const [k, t] of selfDeleted) if (Date.now() - t > SELF_TTL) selfDeleted.delete(k);
      break;
    case 'getChatSponsoredMessages':
      if (setting('hideAds')) return { _: 'sponsoredMessages', messages: [], messages_between: 0 };
      break;
  }
  const res = await client.invoke(req);
  rememberResult(res);
  if ((req._ === 'sendMessage' || req._ === 'sendMessageAlbum') && setting('hideOnline') && !setting('alwaysOnline')) {
    // отправка сообщения делает аккаунт «в сети» — сразу возвращаем офлайн
    setTimeout(() => client?.invoke({ _: 'setOption', name: 'online', value: { _: 'optionValueBoolean', value: false } }).catch(() => {}), 1500);
  }
  return res;
}

// ---------- IPC ----------

const RENDERER_KEYS = /^(settings|music|ui)(\.|$)/;

// с нашими функциями говорит только наша страница
const plugins = require('./plugins').createPlugins(path.join(DATA, 'plugins'), (u, o) => net.fetch(u, o));
const pagePath = (u) => { try { return fileURLToPath(String(u).split(/[?#]/)[0]).toLowerCase(); } catch { return ''; } };
const INDEX_PATH = path.join(__dirname, '..', 'renderer', 'index.html').toLowerCase();
const ours = (e) => pagePath(e.senderFrame?.url) === INDEX_PATH;
const winOf = (e) => BrowserWindow.fromWebContents(e.sender) || win;
const frameKey = (e) => `${e.sender.id}:${e.senderFrame?.frameTreeNodeId ?? 0}`;
function handle(channel, fn, withEvent = false) {
  ipcMain.handle(channel, async (e, ...args) => {
    try {
      if (!ours(e) && !(toastWin && !toastWin.isDestroyed() && e.sender === toastWin.webContents)) throw new Error('нет доступа');
      return { ok: true, value: await (withEvent ? fn(e, ...args) : fn(...args)) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e), status: e?.status ?? e?.code };
    }
  });
}

handle('td:invoke', (e, req) => invoke(req, frameKey(e)), true);
handle('td:start', async () => {
  if (!client) { await netBoost.prepare(); startClient(); }
  return { started: !!client, auth: lastAuth, conn: lastConn };
});
// Перезапуск движка на шаге ввода номера. После неудачных попыток (мёртвый прокси, Telegram был заблокирован)
// TDLib сам не переподключается минутами, а с чистого старта соединяется за пару секунд. Прокси при этом сохраняются.
handle('td:restart', async () => {
  if (!client || lastAuth?._ !== 'authorizationStateWaitPhoneNumber') return false;
  await client.close(); // authorizationStateClosed → onUpdate запустит новый клиент
  return true;
});
handle('proxy:system', () => { if (!process.env.LIBRE_MOCK) sysProxy.tick(); return true; });
handle('setup:save', ({ apiId, apiHash }) => {
  if (!/^\d+$/.test(String(apiId)) || !/^[0-9a-f]{32}$/i.test(String(apiHash).trim())) {
    throw new Error('Проверьте api_id (число) и api_hash (32 символа)');
  }
  store.set('telegram.apiId', Number(apiId));
  store.set('telegram.apiHash', String(apiHash).trim());
  store.flush();
  if (!client) startClient();
  return true;
});
handle('app:info', () => ({ version: APP_VERSION, me, hasCreds: !!credentials(), platform: process.platform }));
// QR-код для входа с телефона (Настройки → Устройства → Подключить устройство).
handle('qr:svg', async (text) => {
  if (typeof text !== 'string' || !text.startsWith('tg://login?token=')) throw new Error('неверная ссылка');
  return require('qrcode').toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'H', color: { dark: '#000000', light: '#ffffff' } });
});

handle('store:get', (k) => {
  if (!RENDERER_KEYS.test(k)) throw new Error('нет доступа');
  return store.get(k);
});
handle('store:set', (e, k, v) => {
  if (!RENDERER_KEYS.test(k)) throw new Error('нет доступа');
  store.set(k, v);
  if (/^settings\.(hideOnline|alwaysOnline)$/.test(k)) applyOnline();
  if (/^settings\.(wsProxy|autoMtproto)$/.test(k)) netBoost.tick();
  if (/^settings\.ram/.test(k)) ramGuard.sync();
  if (frames().length > 1) broadcast('libre:stored', { k, v }, e.senderFrame);
  if (!/^(ui\.(giftCards|giftsRx|cloudSavedAt|cloudConnected|plugins)|music\.recent|music\.bioBackup)/.test(k)) { syncSoon(); tgSoon(); }
  return true;
}, true);

handle('libre:kept', (chatId) => {
  const all = store.get('kept') || {};
  return Object.entries(all).filter(([k]) => k.startsWith(chatId + ':')).map(([, m]) => m);
});
handle('libre:history', (chatId, msgId) => store.get(`history.${key(chatId, msgId)}`) || []);
// Экран «История» (PrizmaHistoryActivity): все удалённые и изменённые сообщения.
handle('libre:keptAll', () => Object.values(store.get('kept') || {}).sort((a, b) => b.libre_deleted - a.libre_deleted).slice(0, 2000));
handle('libre:historyAll', () => Object.entries(store.get('history') || {})
  .map(([k, list]) => ({ key: k, chat_id: Number(k.split(':')[0]), id: Number(k.split(':')[1]), versions: list }))
  .filter((x) => x.versions?.length)
  .sort((a, b) => (b.versions.at(-1).date || 0) - (a.versions.at(-1).date || 0)).slice(0, 2000));
// «Стереть следы» (PrizmaTraces): сохранённые Libre копии удалённых сообщений и правок.
handle('libre:clearTraces', () => {
  store.set('kept', {});
  store.set('history', {});
  cache.clear();
  store.flush();
  return true;
});
handle('libre:forgetKept', (chatId, msgId) => {
  const all = store.get('kept') || {};
  delete all[key(chatId, msgId)];
  store.save();
  return true;
});

// PIN архива — хранится только хэш (scrypt).
handle('pin:has', () => !!store.get('pin'));
handle('pin:set', (pin) => {
  if (pin === null) {
    store.set('pin', null);
    return true;
  }
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN — от 4 до 8 цифр');
  const salt = crypto.randomBytes(16).toString('hex');
  store.set('pin', { salt, hash: crypto.scryptSync(pin, salt, 32).toString('hex') });
  return true;
});
handle('pin:check', (pin) => {
  const p = store.get('pin');
  if (!p) return true;
  if (p.sha) {
    // PIN, перенесённый с телефона: sha256("prizma_arch_" + PIN), как в PrizmaArchiveLock
    const got = crypto.createHash('sha256').update('prizma_arch_' + String(pin)).digest();
    return crypto.timingSafeEqual(got, Buffer.from(p.sha, 'hex'));
  }
  const got = crypto.scryptSync(String(pin), p.salt, 32);
  return crypto.timingSafeEqual(got, Buffer.from(p.hash, 'hex'));
});

handle('cloud:call', (method, p, body) => cloud.call(method, p, body));
handle('settings:cloudInfo', async () => {
  const root = await cloudRoot();
  return { desktop: root?.desktop ? { date: root.desktop.made, app: root.desktop.app } : null, phone: !!root && Object.keys(root.files || {}).length > 0 };
});
handle('settings:cloudSave', () => cloudSave());
handle('settings:cloudRestore', () => cloudRestore());
handle('settings:tgSave', () => tgSave());
handle('settings:tgRestore', async () => { const r = await tgRestore(); return r; });
handle('settings:tgStatus', async () => { const m = await tgFind().catch(() => null); return { remote: remoteTime(m), local: store.get('sync.tgAt') || 0, dirty: !!store.get('sync.dirty') }; });
// Перенос из папки другой копии Libre (старой переносной версии)
handle('settings:importFolder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Файл libre.json из папки Libre-data', properties: ['openFile'], filters: [{ name: 'Настройки Libre', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  if (path.resolve(r.filePaths[0]).toLowerCase() === path.join(DATA, 'libre.json').toLowerCase()) throw new Error('Это файл этой же копии Libre');
  return mergeFrom(r.filePaths[0]);
});

// Перенос настроек, PIN архива, плейлистов и эквалайзера с телефона (облачная копия PrizmaBackup).
// открытый плейлист: телефон сам держит его на сервере Libre, даже когда облачной копии нет
const openPlaylist = async () => {
  const r = await cloud.call('GET', '/v1/playlist/' + me.id).catch(() => null);
  return Array.isArray(r?.tracks) ? { name: String(r.name || 'Плейлист').slice(0, 64), tracks: r.tracks.filter(Boolean).map((t) => ({ title: String(t.t || ''), performer: String(t.a || ''), duration: Number(t.d) || 0, src: typeof t.src === 'string' ? t.src : '' })) } : null;
};
handle('phone:info', async () => {
  const info = await cloud.call('GET', '/v1/backup?info=1').catch((e) => { if (e.status === 404) return null; throw e; });
  if (info) return info;
  const open = me ? await openPlaylist() : null;
  return open?.tracks.length ? { openOnly: true, name: open.name, count: open.tracks.length } : null;
});
handle('phone:import', async (what = {}) => {
  if (!client || !me) throw new Error('Сначала войдите в Telegram');
  let buf = null;
  const open = what.music === false ? null : await openPlaylist();
  try {
    buf = await cloud.raw('/v1/backup');
  } catch (e) {
    if (e.status === 404 && !open) throw new Error('На сервере нет копии. На телефоне: Настройки Libre → Облачная копия → Сделать копию сейчас.');
    if (e.status !== 404) throw e;
  }
  const data = buf ? phoneImport.convert(phoneImport.unpack(buf))
    : { settings: {}, pinSha: null, eq: null, gifts: null, dialogColors: [], playlists: [{ phoneId: 'open', name: open.name, tracks: open.tracks }] };
  const done = { settings: 0, playlists: 0, tracks: 0, lost: 0, found: 0, missing: [], pin: false, eq: false, gifts: 0, colors: 0 };
  if (what.settings !== false) {
    for (const [k, v] of Object.entries(data.settings)) { store.set('settings.' + k, v); done.settings++; }
    if (data.pinSha) { store.set('pin', { sha: data.pinSha }); done.pin = true; }
    applyOnline();
    // витрина подарков и NFT: ПК-копия заменяется копией с телефона (номера NFT закреплены за аккаунтом на сервере)
    if (what.gifts !== false && data.gifts && me?.id) { store.set('ui.gifts.' + me.id, data.gifts); done.gifts = data.gifts.list.length; }
    if (data.dialogColors.length) {
      const colors = await phoneImport.resolveDialogs(data.dialogColors, client);
      store.set('ui.dialogColors', { ...(store.get('ui.dialogColors') || {}), ...colors });
      done.colors = Object.keys(colors).length;
    }
  }
  if (what.music !== false) {
    let shown = 0;
    const { playlists, lost, missing, found } = await phoneImport.resolvePlaylists(data.playlists, client, {
      openTracks: open?.tracks || [],
      onProgress: (n, total) => { if (Date.now() - shown > 300 || n === total) { shown = Date.now(); broadcast('libre:phone', { n, total }); } },
    });
    // копия с телефона полнее открытого плейлиста: раньше перенесённый отдельно он больше не нужен
    const mine = (store.get('music.playlists') || []).filter((p) => !(buf && p.id === 'phoneopen'));
    store.set('music.playlists', phoneImport.mergePlaylists(mine, playlists));
    done.found = found;
    done.missing = missing.slice(0, 30);
    if (what.files) saveTracks(playlists.flatMap((p) => p.tracks));
    done.playlists = playlists.length;
    done.tracks = playlists.reduce((n, p) => n + p.tracks.length, 0);
    done.lost = lost;
    if (data.eq) { store.set('music.eq', { ...(store.get('music.eq') || {}), ...data.eq }); done.eq = true; }
  }
  store.flush();
  return done;
});
// песни из плейлистов на диск, чтобы слушать без интернета: по одной и с низким приоритетом, чат не тормозит
let saving = false;
async function saveTracks(tracks) {
  if (saving) return;
  saving = true;
  let ok = 0;
  const cl = client;
  for (const t of [...new Map(tracks.map((x) => [x.chatId + ':' + x.msgId, x])).values()]) {
    if (client !== cl) break;
    try {
      const m = await cl.invoke({ _: 'getMessage', chat_id: t.chatId, message_id: t.msgId });
      const f = await cl.invoke({ _: 'downloadFile', file_id: m.content.audio.audio.id, priority: 1, offset: 0, limit: 0, synchronous: true });
      if (f.local?.is_downloading_completed) ok++;
    } catch { /* этот трек скачается при воспроизведении */ }
  }
  saving = false;
  broadcast('libre:phone', { saved: ok, of: tracks.length });
}
handle('cloud:upload', async (method, p, filePath) => cloud.call(method, p, fs.readFileSync(filePath)));
handle('cloud:server', () => ({ host: cloud.host(), bot: cloud.bot(), enabled: cloud.enabled() }));
handle('cloud:setServer', ({ host, bot, enabled }) => {
  store.set('cloud.host', host || '');
  store.set('cloud.bot', bot || '');
  store.set('cloud.enabled', enabled !== false);
  store.set('cloud.tokens', {});
  return true;
});

// Тексты песен: сервер Libre, затем lrclib.net — как PrizmaLyrics.java.
handle('music:lyrics', async ({ artist, title, duration }) => {
  if (!setting('lyricsOnline')) return null;
  const params = { artist: artist || '', title: title || '', dur: String(duration || 0) };
  try {
    const r = await cloud.open('/v1/lyrics', params);
    if (r && (r.syncedLyrics || r.plainLyrics || r.instrumental)) return r;
  } catch { /* сервер недоступен — идём в lrclib */ }
  const qs = new URLSearchParams({ artist_name: artist || '', track_name: title || '' });
  if (duration) qs.set('duration', String(duration));
  const res = await fetch('https://lrclib.net/api/get?' + qs, { headers: { 'User-Agent': 'LibreDesktop/' + APP_VERSION } });
  if (!res.ok) return null;
  const j = await res.json();
  return { syncedLyrics: j.syncedLyrics, plainLyrics: j.plainLyrics, instrumental: !!j.instrumental };
});

handle('file:pick', async (e, opts = {}) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    properties: ['openFile', ...(opts.multi ? ['multiSelections'] : [])],
    filters: opts.wallpaper ? [{ name: 'Картинки и видео', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'mp4', 'webm', 'mov'] }]
      : opts.images ? [{ name: 'Изображения', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }] : [],
  });
  return r.canceled ? [] : r.filePaths;
}, true);

// темы оформления: обычный текст JSON, проверяет его окно (js/usertheme.js)
handle('theme:load', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), { title: 'Тема Libre', properties: ['openFile'], filters: [{ name: 'Темы Libre', extensions: ['json', 'libretheme'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 256 * 1024) throw new Error('Файл темы слишком большой');
  return fs.readFileSync(r.filePaths[0], 'utf8');
}, true);
handle('theme:save', async (e, name, text) => {
  if (typeof text !== 'string' || text.length > 256 * 1024) throw new Error('неверная тема');
  const r = await dialog.showSaveDialog(winOf(e), { defaultPath: path.join(app.getPath('documents'), String(name || 'Тема').replace(/[\\/:*?"<>|]/g, '_') + '.json'), filters: [{ name: 'Темы Libre', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, text);
  return r.filePath;
}, true);

// сторонние плагины
handle('plugins:list', () => plugins.list());
handle('plugins:parse', (text) => plugins.parse(text));
handle('plugins:install', (text) => plugins.install(text));
handle('plugins:remove', (id) => plugins.remove(id));
handle('plugins:show', (id) => shell.showItemInFolder(plugins.path(id)));
handle('plugins:fetch', (id, url, opt) => {
  if (!store.get('ui.plugins')?.[id]?.on) throw new Error('плагин выключен');
  return plugins.fetch(id, url, opt);
});
const { looksLike } = require('./android-plugin');
const pluginFile = (p) => { const text = fs.readFileSync(p, 'utf8'); return { theme: !/\.(js|txt)$/i.test(p) && !looksLike(text), text }; };
handle('plugins:pick', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), { title: 'Плагин или тема Libre', properties: ['openFile'], filters: [{ name: 'Плагины и темы Libre', extensions: ['js', 'json', 'txt', 'libretheme'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 512 * 1024) throw new Error('Файл слишком большой: можно до 512 КБ');
  return pluginFile(r.filePaths[0]);
}, true);
// плагин или тема, присланные в чат
handle('plugins:read', (p) => { if (!insideData(p) || fs.statSync(p).size > 512 * 1024) throw new Error('нет доступа'); return pluginFile(p); });
handle('plugins:example', async (e) => {
  const r = await dialog.showSaveDialog(winOf(e), { title: 'Куда сохранить заготовку плагина', defaultPath: path.join(app.getPath('documents'), 'мой.plugin.js'), filters: [{ name: 'Плагин Libre', extensions: ['js'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.copyFileSync(path.join(__dirname, '..', 'plugin-host', 'example.plugin.js'), r.filePath);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
}, true);

handle('perf:stats', () => ramGuard.stats());
handle('perf:clean', async () => { const a = ramGuard.stats().mem; await freeMemory(); return a; });
handle('net:status', () => netBoost.status());
handle('net:force', (kind) => netBoost.force(kind));

// чат в отдельном окне
handle('pane:window', (id) => {
  id = Number(id);
  if (!Number.isSafeInteger(id) || !id) throw new Error('неверный чат');
  const old = paneWins.get(id);
  if (old && !old.isDestroyed()) { if (old.isMinimized()) old.restore(); old.show(); old.focus(); return true; }
  const w = new BrowserWindow({
    width: 560, height: 760, minWidth: 380, minHeight: 420, backgroundColor: '#181819', title: 'Libre', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'renderer', 'icon.png'), titleBarStyle: 'hidden', titleBarOverlay: { color: '#181819', symbolColor: '#aab4be', height: 30 },
    webPreferences: pageOptions(),
  });
  paneWins.set(id, w);
  const wc = w.webContents.id;
  guardPage(w);
  w.on('focus', () => { broadcast('libre:focus', true); if (me && !setting('hideOnline')) applyOnline(); });
  w.on('blur', () => setTimeout(onBlur, 50));
  w.on('closed', () => {
    paneWins.delete(id);
    for (const [k, chatId] of [...openIn]) if (k.startsWith(wc + ':')) { openIn.delete(k); if (client && ![...openIn.values()].includes(chatId)) client.invoke({ _: 'closeChat', chat_id: chatId }).catch(() => {}); }
  });
  w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { pane: String(id), win: '1' } });
  return true;
});
// просьба из окна чата к главному окну: включить трек, открыть раздел
handle('relay', (type, detail) => {
  if (!['play', 'enqueue', 'view', 'settings-open', 'music-chat', 'open-main'].includes(type)) throw new Error('нет доступа');
  if (type !== 'play' && type !== 'enqueue' && win) { if (win.isMinimized()) win.restore(); win.focus(); }
  send('libre:relay', { type, detail });
  return true;
});
handle('file:temp', (bytes, ext) => {
  const dir = path.join(DATA, 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.randomBytes(8).toString('hex') + '.' + String(ext).replace(/\W/g, ''));
  fs.writeFileSync(file, Buffer.from(bytes));
  return file;
});
// Файлы, которые человек собрался отправить: окну разрешаем показать именно их — картинки и видео, больше ничего.
const previewed = new Set();
handle('file:preview', (paths) => paths.slice(0, 200).map((raw) => {
  const p = path.resolve(String(raw));
  let size = 0;
  try { const st = fs.statSync(p); if (!st.isFile()) return { path: raw, error: 'Это папка — её отправить нельзя' }; size = st.size; } catch { return { path: raw, error: 'Файл не найден' }; }
  const show = /\.(jpe?g|png|webp|gif|bmp|mp4|mov|webm|mkv)$/i.test(p);
  if (show) previewed.add(p);
  if (previewed.size > 500) previewed.delete(previewed.values().next().value);
  return { path: raw, size, show };
}));
handle('file:show', (p) => shell.showItemInFolder(p));
// Фон чатов (PrizmaChatWallpaper): копия картинки или видео в папке данных Libre.
const WALL_EXT = /\.(jpe?g|png|webp|gif|bmp|mp4|webm|mov)$/i;
handle('wall:import', (src) => {
  if (typeof src !== 'string' || !WALL_EXT.test(src) || !fs.existsSync(src)) throw new Error('Нужна картинка или видео');
  if (fs.statSync(src).size > 200 * 1024 * 1024) throw new Error('Файл больше 200 МБ');
  const dir = path.join(DATA, 'wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.randomBytes(8).toString('hex') + path.extname(src).toLowerCase());
  fs.copyFileSync(src, file);
  return { path: file, video: /\.(mp4|webm|mov)$/i.test(src) };
});
handle('wall:remove', (p) => {
  const dir = path.join(DATA, 'wallpapers');
  if (typeof p === 'string' && path.resolve(p).toLowerCase().startsWith(dir.toLowerCase() + path.sep) && fs.existsSync(p)) fs.unlinkSync(p);
  return true;
});
// Перевод без Premium (PrizmaTranslate): Google или Яндекс, как на телефоне.
let yandexId = null;
handle('translate', async (text, to, engine) => {
  text = String(text || '').slice(0, 5000);
  if (process.env.LIBRE_MOCK) return '[' + (engine || 'google') + ' → ' + to + '] ' + text; // тесты не ходят в сеть
  to = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(to) ? to : 'ru';
  if (!text.trim()) return '';
  if (engine === 'yandex') {
    try {
      yandexId ||= crypto.randomBytes(16).toString('hex');
      const r = await fetch(`https://translate.yandex.net/api/v1/tr.json/translate?srv=android&id=${yandexId}-0-0&lang=${encodeURIComponent(to)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'text=' + encodeURIComponent(text), signal: AbortSignal.timeout(12000),
      });
      const j = await r.json();
      if (r.ok && j.code === 200 && j.text?.[0]) return j.text[0];
    } catch { /* запасной вариант — Google */ }
  }
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&ie=UTF-8&oe=UTF-8&tl=' + encodeURIComponent(to) + '&q=' + encodeURIComponent(text);
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (r.status === 429) throw new Error('Слишком много переводов, подождите минуту');
  if (!r.ok) throw new Error('Переводчик не ответил (' + r.status + ')');
  const j = await r.json();
  return (j?.[0] || []).map((x) => x?.[0] || '').join('');
});
// PrizmaExif: перекодируем фото — EXIF и геометки не переносятся в новый файл.
handle('file:stripExif', (p) => {
  const img = nativeImage.createFromPath(p);
  if (img.isEmpty()) return p;
  const file = path.join(DATA, 'tmp', crypto.randomBytes(8).toString('hex') + '.jpg');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, img.toJPEG(92));
  return file;
});
// Окно: показать по клику на уведомление, значок с числом непрочитанных, мигание.
handle('win:show', () => {
  if (!win) return false;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return true;
});
handle('win:badge', (count, png) => {
  if (!win || process.platform !== 'win32') return false;
  if (!count || typeof png !== 'string' || !png.startsWith('data:image/png;base64,')) {
    win.setOverlayIcon(null, '');
  } else {
    win.setOverlayIcon(nativeImage.createFromDataURL(png), `Непрочитанных: ${count}`);
  }
  return true;
});
// ---------- уведомления Libre: своё окошко справа внизу, как в Telegram Desktop ----------
let toastWin = null;
let toastKill = null;
const toastMeta = new Map(); // id -> {chatId, msgId}
const TOAST_W = 380;

function toastWindow() {
  clearTimeout(toastKill);
  if (toastWin && !toastWin.isDestroyed()) return toastWin;
  toastWin = new BrowserWindow({
    width: TOAST_W, height: 120, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
    focusable: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'toast-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  toastWin.setAlwaysOnTop(true, 'screen-saver');
  toastWin.setMenu(null);
  toastWin.webContents.on('will-navigate', (e) => e.preventDefault());
  toastWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  toastWin.on('closed', () => { toastWin = null; toastMeta.clear(); });
  toastWin.ready = new Promise((r) => toastWin.webContents.once('did-finish-load', r));
  toastWin.loadFile(path.join(__dirname, '..', 'renderer', 'toast.html'));
  return toastWin;
}

function placeToast(height) {
  if (!toastWin || toastWin.isDestroyed()) return;
  const disp = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const a = disp.workArea;
  const h = Math.max(60, Math.min(a.height - 20, Math.round(height)));
  toastWin.setBounds({ x: a.x + a.width - TOAST_W - 6, y: a.y + a.height - h - 6, width: TOAST_W, height: h });
}

handle('toast:show', async (n) => {
  if (!n || typeof n !== 'object') return false;
  // чат уже открыт перед глазами в другом окне или рядом
  const shown = [win, ...paneWins.values()].find((w) => w && !w.isDestroyed() && w.isFocused());
  if (shown && [...openIn].some(([k, c]) => k.startsWith(shown.webContents.id + ':') && c === n.chatId)) return false;
  const id = String(n.id || Date.now());
  toastMeta.set(id, { chatId: n.chatId, msgId: n.msgId });
  if (toastMeta.size > 50) toastMeta.delete(toastMeta.keys().next().value);
  const w = toastWindow();
  await w.ready;
  if (w.isDestroyed()) return false;
  w.webContents.send('toast:show', {
    id, chatId: n.chatId, title: String(n.title || 'Libre').slice(0, 120), text: String(n.text || '').slice(0, 300),
    photo: typeof n.photo === 'string' && n.photo.startsWith('tgfile://') ? n.photo : '', initials: String(n.initials || '').slice(0, 2),
    color: /^#[0-9a-f]{3,8}$|^linear-gradient\([#0-9a-z, %.()-]+\)$/i.test(n.color || '') ? n.color : '#5288c1',
    canReply: !!n.canReply, light: !!n.light, timeout: Math.max(2000, Math.min(30000, Number(n.timeout) || 6000)),
  });
  if (!w.isVisible()) { placeToast(120); w.showInactive(); }
  return true;
});

handle('toast:remove', (ids) => {
  if (toastWin && !toastWin.isDestroyed() && Array.isArray(ids)) toastWin.webContents.send('toast:remove', ids.map(String));
  return true;
});

ipcMain.on('toast:size', (e, height) => {
  if (!toastWin || e.sender !== toastWin.webContents) return;
  placeToast(Number(height) || 0);
});

ipcMain.on('toast:click', (e, id, act, text) => {
  if (!toastWin || e.sender !== toastWin.webContents) return;
  if (act === 'empty') {
    toastWin.hide();
    // окно уведомлений не держим в памяти: закрываем через минуту тишины
    toastKill = setTimeout(() => { if (toastWin && !toastWin.isDestroyed() && !toastWin.isVisible()) toastWin.destroy(); }, 60_000);
    return;
  }
  if (act === 'focus') { toastWin.focus(); return; }
  const meta = toastMeta.get(String(id));
  if (!meta) return;
  if (act === 'open') {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  }
  win?.webContents.send('libre:toast', { act, chatId: meta.chatId, msgId: meta.msgId, text: typeof text === 'string' ? text.slice(0, 4096) : '' });
});

handle('app:relaunch', async () => {
  store.flush();
  await flushSync();
  app.relaunch();
  app.exit(0);
});

// сколько памяти занимает Libre: все процессы Electron + TDLib (он внутри основного процесса)
handle('app:memory', () => {
  const list = app.getAppMetrics();
  const kb = list.reduce((s, p) => s + (p.memory?.privateBytes || p.memory?.workingSetSize || 0), 0);
  return { total: kb * 1024, processes: list.length, main: (list.find((p) => p.type === 'Browser')?.memory?.privateBytes || 0) * 1024 };
});

// окно свёрнуто надолго — отдаём память системе
let trimTimer = null;
function scheduleTrim(hidden) {
  clearTimeout(trimTimer);
  if (!hidden) return;
  trimTimer = setTimeout(() => {
    if (!win || win.isDestroyed() || (win.isVisible() && !win.isMinimized())) return;
    win.webContents.send('libre:trim');
    win.webContents.session.clearCache().catch(() => {});
  }, 60_000);
}

handle('win:titlebar', (e, color, symbol) => {
  const win = winOf(e);
  if (e.senderFrame !== e.sender.mainFrame) return false;
  const ok = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  if (!win || !ok(color) || !ok(symbol) || typeof win.setTitleBarOverlay !== 'function') return false;
  win.setTitleBarOverlay({ color, symbolColor: symbol, height: 30 });
  return true;
}, true);

// иконка окна и панели задач (PrizmaAppIcon): картинку рисует окно, сюда приходит PNG
handle('win:icon', (png) => {
  if (!win) return false;
  if (typeof png !== 'string' || !png.startsWith('data:image/png;base64,') || png.length > 2_000_000) {
    win.setIcon(path.join(__dirname, '..', 'renderer', 'icon.png'));
    return true;
  }
  const img = nativeImage.createFromDataURL(png);
  if (img.isEmpty()) return false;
  win.setIcon(img);
  return true;
});

handle('win:flash', (on) => { if (win && (!on || !win.isFocused())) win.flashFrame(!!on); return true; });

const insideData = (p) => typeof p === 'string' && path.resolve(p).toLowerCase().startsWith(path.resolve(DATA).toLowerCase() + path.sep);

// «Сохранить как…» для фото, видео и файлов из чатов.
handle('file:saveAs', async (p, name) => {
  if (!insideData(p) || !fs.existsSync(p)) throw new Error('Файл ещё не загружен');
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), String(name || path.basename(p)).replace(/[\\/:*?"<>|]/g, '_')) });
  if (r.canceled || !r.filePath) return null;
  fs.copyFileSync(p, r.filePath);
  return r.filePath;
});
handle('file:open', (p) => {
  if (!insideData(p)) throw new Error('нет доступа');
  return shell.openPath(p);
});

// PrizmaPdfViewer: PDF открывается во встроенном просмотрщике Chromium.
handle('pdf:open', (p, title) => {
  if (!insideData(p) || !/\.pdf$/i.test(p)) throw new Error('нет доступа');
  const w = new BrowserWindow({
    width: 900, height: 1000, title: String(title || 'PDF'), autoHideMenuBar: true, backgroundColor: '#2b2b2b',
    icon: path.join(__dirname, '..', 'renderer', 'icon.png'),
    webPreferences: { plugins: true, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  w.setMenu(null);
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  w.loadURL(pathToFileURL(p).href);
  return true;
});

handle('link:open', (url) => {
  if (/^https?:\/\//i.test(url) || /^mailto:[^\s]+$/i.test(url)) shell.openExternal(url);
  return true;
});

// ---------- окно ----------

const pageOptions = () => ({
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInSubFrames: true, // мост нужен и второй половине экрана (та же страница в рамке)
  sandbox: true,
  spellcheck: true,
  // скрытое окно автотеста не должно засыпать: иначе таймеры (черновики, снег) срабатывают раз в минуту
  backgroundThrottling: !process.argv.some((a) => a.startsWith('--smoke-')),
});
function guardPage(w) {
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  // в рамке может открыться только наша страница
  w.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && e.url !== 'libreplugin://host/index.html' && !(pagePath(e.url) === INDEX_PATH && e.url.includes('?pane='))) e.preventDefault(); });
}
function onBlur() {
  if (BrowserWindow.getFocusedWindow() && BrowserWindow.getFocusedWindow() !== toastWin) return; // перешли в другое окно Libre
  broadcast('libre:focus', false);
  if (me && !setting('alwaysOnline') && !setting('hideOnline')) client?.invoke({ _: 'setOption', name: 'online', value: { _: 'optionValueBoolean', value: false } }).catch(() => {});
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#181819',
    title: 'Libre',
    icon: path.join(__dirname, '..', 'renderer', 'icon.png'),
    autoHideMenuBar: true,
    // без системной шапки Windows: тонкая полоса в цвете темы и кнопки окна поверх, как в Telegram Desktop
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#17212b', symbolColor: '#aab4be', height: 30 },
    webPreferences: pageOptions(),
  });
  Menu.setApplicationMenu(null);
  win.on('closed', () => { for (const w of [...paneWins.values()]) if (!w.isDestroyed()) w.destroy(); if (toastWin && !toastWin.isDestroyed()) toastWin.destroy(); });
  win.on('minimize', () => scheduleTrim(true));
  win.on('hide', () => scheduleTrim(true));
  win.on('restore', () => scheduleTrim(false));
  win.on('show', () => scheduleTrim(false));
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  guardPage(win);
  ramGuard.sync();
  win.on('focus', () => { broadcast('libre:focus', true); if (me && !setting('hideOnline')) applyOnline(); });
  win.on('blur', () => setTimeout(onBlur, 50));
  if (process.argv.includes('--devtools')) win.webContents.openDevTools({ mode: 'detach' });
  // --smoke=файл.png: проверка сборки — снимок окна и ошибки консоли, затем выход.
  const smoke = process.argv.find((a) => a.startsWith('--smoke='));
  const smokeUi = process.argv.find((a) => a.startsWith('--smoke-ui='));
  if (smokeUi) runSmokeUi(smokeUi.slice(11));
  const smokeDesign = process.argv.find((a) => a.startsWith('--smoke-design='));
  if (smokeDesign) runSmokeDesign(smokeDesign.slice(15));
  const smokeAuth = process.argv.find((a) => a.startsWith('--smoke-auth='));
  if (smokeAuth) runSmokeAuth(smokeAuth.slice(13));
  if (smoke) {
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.level, e.message));
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(smoke.slice(8), (await win.webContents.capturePage()).toPNG());
      console.log('[smoke] память (МБ, рабочий набор/частная):', app.getAppMetrics().map((p) => `${p.type}${p.serviceName ? ':' + p.serviceName : ''} ${Math.round(p.memory.workingSetSize / 1024)}/${Math.round((p.memory.privateBytes || 0) / 1024)}`).join(', '));
      app.quit();
    }, Number(process.env.LIBRE_SMOKE_WAIT) || 4000));
  }
}

// Файлы TDLib отдаются окну через tgfile:// — так работают эквалайзер (WebAudio) и перемотка видео.
// Экономия памяти (как у Telegram Desktop — одно окно, ничего лишнего):
// без запасного процесса-рендерера, V8 бережёт память, а не скорость старта.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,MediaRouter,DialMediaRouteProvider,AutofillServerCommunication,OptimizationHints');
app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
app.commandLine.appendSwitch('renderer-process-limit', '3');
// «Аппаратное ускорение» в настройках Libre: без него нет процесса GPU (≈100 МБ), но анимации нагружают процессор
try {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'libre.json'), 'utf8'));
  if (raw?.settings?.gpu === false || process.env.LIBRE_NO_GPU) app.disableHardwareAcceleration();
} catch { if (process.env.LIBRE_NO_GPU) app.disableHardwareAcceleration(); }

protocol.registerSchemesAsPrivileged([
  { scheme: 'libreplugin', privileges: { standard: true, secure: true } },
  { scheme: 'tgfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

function serveFiles() {
  // песочница плагинов: одна и та же пустая страница; из неё нельзя ничего загрузить или отправить
  protocol.handle('libreplugin', (req) => {
    const u = new URL(req.url), f = { '/index.html': 'text/html', '/host.js': 'text/javascript' }[u.pathname];
    if (u.host !== 'host' || !f) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(path.join(__dirname, '..', 'plugin-host', path.basename(u.pathname))), { headers: { 'Content-Type': f + '; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src libreplugin: blob:; worker-src blob:; sandbox allow-scripts", 'X-Content-Type-Options': 'nosniff' } });
  });
  const root = path.resolve(DATA) + path.sep;
  protocol.handle('tgfile', async (req) => {
    const p = path.resolve(decodeURIComponent(new URL(req.url).pathname.slice(1)));
    if (!p.startsWith(root) && !previewed.has(p)) return new Response('forbidden', { status: 403 });
    // просят часть файла (перемотка музыки, голосовых и видео) — отдаём именно её: без этого плеер всегда начинал сначала
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
    if (range && (range[1] || range[2])) {
      const st = await fs.promises.stat(p).catch(() => null);
      if (!st?.isFile()) return new Response('not found', { status: 404 });
      const from = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2])), to = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
      if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${st.size}`, 'Access-Control-Allow-Origin': '*' } });
      const type = { '.mp4': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav' }[path.extname(p).toLowerCase()];
      return new Response(Readable.toWeb(fs.createReadStream(p, { start: from, end: to })), { status: 206, headers: { 'Content-Range': `bytes ${from}-${to}/${st.size}`, 'Content-Length': String(to - from + 1), 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', ...(type ? { 'Content-Type': type } : {}) } });
    }
    const res = await net.fetch(pathToFileURL(p).toString(), { headers: req.headers });
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    return new Response(res.body, { status: res.status, headers });
  });
}

// Быстрый прогон оформления (темы Android, нижняя панель, экран «Libre», меню, плеер) на поддельном TDLib.
function runSmokeDesign(dir) {
  fs.mkdirSync(dir, { recursive: true });
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log('[renderer]', e.level, e.message); });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  const log = async (label, code) => console.log('[design]', label, JSON.stringify(await js(code)));
  const click = (sel) => js(`(e => e ? e.click() : console.error('нет элемента ' + ${JSON.stringify(sel)}))(document.querySelector(${JSON.stringify(sel)}))`);
  const text = (sel, t) => js(`(e => e ? e.click() : console.error('нет элемента ' + ${JSON.stringify(t)}))([...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.includes(${JSON.stringify(t)})))`);
  const theme = (t) => js(`document.documentElement.dataset.theme = ${JSON.stringify(t)}`);
  const tabs = `[...document.querySelectorAll('#dock button')].map((b) => b.dataset.tab + (b.classList.contains('on') ? '*' : '')).join(' ')`;
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(3500);
      await click('[data-chat="2"]'); await wait(1200); await log('тема', `document.documentElement.dataset.theme + ' | ' + ${tabs}`); await shot('1-chat');
      await click('#chat-head .icon-btn[title="Ещё"]'); await wait(900); await shot('2-menu');
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
      await js(`(() => { const m = [...document.querySelectorAll('#messages .msg .bubble')].at(-1); const r = m.getBoundingClientRect(); m.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 })); })()`); await wait(900); await shot('3-msg-menu');
      await log('меню помещается', `(() => { const m = document.querySelector('.ctx'); return m ? [m.scrollHeight <= m.clientHeight + 1, m.getBoundingClientRect().bottom <= innerHeight].join() : 'нет меню'; })()`);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
      await click('#dock [data-tab="feed"]'); await wait(2500); await log('лента', tabs); await shot('4-feed');
      await click('#dock [data-tab="settings"]'); await wait(800); await log('настройки', tabs + ` + ' | лента закрыта: ' + !document.querySelector('.feed-pane')`); await shot('5-settings');
      await click('#dock [data-tab="profile"]'); await wait(1500); await log('профиль', tabs); await shot('6-profile');
      await click('#dock [data-tab="chats"]'); await wait(500); await log('чаты', tabs + ` + ' | профиль закрыт: ' + !document.querySelector('.info-panel')`);
      await click('#dock [data-tab="settings"]'); await wait(500);
      await text('#settings-body .menu-row', 'Настройки Libre'); await wait(800); await shot('7-libre');
      await text('.libre-tile', 'Режим призрака'); await wait(500); await shot('8-ghost');
      const keys = `window.libre.get('settings').then((s) => [s.hideOnline, s.hideTyping, s.invisibleRead].join())`;
      await log('невидимка до', keys); await click('.ghost-card input'); await wait(1000); await log('невидимка после', keys + `.then((r) => r + ' | строки: ' + [...document.querySelectorAll('#settings-body [data-k] input')].map((i) => +i.checked).join(''))`); await shot('9-ghost-on');
      await click('#settings-body [data-k="alwaysOnline"] input'); await wait(700); await log('всегда в сети снимает «невидимку»', keys + `.then((r) => r + ' | карточка: ' + document.querySelector('.ghost-card input').checked)`);
      await click('#settings-body [data-k="alwaysOnline"] input'); await wait(300);
      await click('#view-settings .page-head .icon-btn'); await wait(400);
      for (const t of ['Данные на устройстве', 'Защита', 'Оформление', 'Профиль Libre', 'Музыка', 'Прочее']) {
        await text('.libre-tile', t); await wait(300);
        await log('раздел ' + t, `document.querySelector('#view-settings h1').textContent + ': ' + [...document.querySelectorAll('#settings-body .set-row')].map((r) => r.querySelector('.menu-label, div > div, div')?.textContent).join(' | ')`);
        await click('#view-settings .page-head .icon-btn'); await wait(250);
      }
      for (const q of ['прокси', 'ццц']) { await js(`(() => { const i = document.querySelector('.libre-search input'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input')); })()`); await wait(200); await log('поиск «' + q + '»', `document.querySelector('.libre-results').textContent`); }
      await js(`(() => { const b = document.getElementById('player-bar'); b.hidden = false; b.querySelector('.pb-title').textContent = 'Ночной город'; b.querySelector('.pb-artist').textContent = 'Libre Band'; b.querySelector('.pb-seek').style.setProperty('--p', '40%'); document.body.classList.add('has-player'); })()`);
      await click('#dock [data-tab="chats"]'); await wait(500);
      for (const t of ['day', 'blue', 'arctic', 'darkblue', 'amoled', 'tg', 'tg-light']) { await theme(t); await wait(300); await shot('t-' + t); }
      await click('#dock [data-tab="settings"]'); await wait(500); await theme('day'); await wait(300); await shot('t-day-settings');
      await text('#settings-body .menu-row', 'Настройки Libre'); await wait(600); await shot('t-day-libre');
      await click('#dock [data-tab="chats"]'); await click('#menu-btn'); await wait(500); await shot('t-day-drawer'); await click('#drawer-back');
      await theme('night'); win.setContentSize(480, 780); await wait(500);
      await js(`document.body.classList.remove('has-chat')`); await wait(400); await shot('n-list');
      await click('#dock [data-tab="settings"]'); await wait(600); await shot('n-settings');
      await click('#view-settings .page-back'); await wait(400); await log('узкое окно, назад', tabs + ` + ' | список виден: ' + (document.getElementById('sidebar').getBoundingClientRect().width > 0)`);
      await log('ошибки интерфейса', `window.__libreErrors`);
    } catch (e) { console.log('[design] ошибка', e); }
    app.quit();
  });
}

// Прогон экранов входа на поддельном TDLib (LIBRE_MOCK=1 LIBRE_MOCK_AUTH=1).
function runSmokeAuth(dir) {
  fs.mkdirSync(dir, { recursive: true });
  win.webContents.on('console-message', (e) => console.log('[renderer]', e.level, e.message));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  const log = async (label, code) => console.log('[smoke]', label, JSON.stringify(await js(code)));
  const clickText = (t) => js(`(b => b ? b.click() : console.error('нет кнопки ${t}'))([...document.querySelectorAll('#auth button')].find(b => b.textContent.trim() === ${JSON.stringify(t)}))`);
  const type = (sel, v) => js(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const title = `document.querySelector('#auth h2')?.textContent`;
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(2000); await shot('a1-phone');
      await log('экран:', title);
      await log('страна по умолчанию:', `document.querySelector('.cp-name').textContent + ' ' + document.querySelector('.code-in').value`);
      if (process.env.LIBRE_MOCK_OFFLINE) {
        // --- 0.6.5: Telegram недоступен ---
        await log('сразу:', `document.querySelector('.auth-net').textContent`);
        await type('.num-in', '+79001234567'); await wait(500);
        await clickText('Продолжить'); await wait(9000); await shot('b1-offline');
        await log('через 9 с кнопка:', `(b => b.textContent + ' | выключена: ' + b.disabled)(document.querySelector('#auth button[type=submit]'))`);
        await log('подсказка у кнопки:', `document.querySelector('.auth-wait').textContent`);
        await log('связь:', `document.querySelector('.auth-net').textContent`);
        await clickText('Настроить прокси'); await wait(500); await shot('b2-proxy');
        await log('окно прокси:', `document.querySelector('.proxy-window h3').textContent + ' | строк: ' + document.querySelectorAll('.proxy-window .set-row').length`);
        if (process.env.LIBRE_MOCK_OFFLINE === 'vpn') {
          // связь вернулась без прокси: через 20 с движок перезапускается сам
          await js(`document.querySelector('.proxy-window .modal-actions .btn').click()`);
          await wait(13500); await shot('b4-vpn');
          await log('связь вернулась, вход продолжился:', title + ` + ' — ' + document.querySelector('#auth p').textContent`);
          await log('ошибки интерфейса:', `window.__libreErrors`);
          app.quit();
          return;
        }
        const add = async (l) => { await js(`document.querySelector('.proxy-window .menu-row').click()`); await wait(300); await type('.modal input[name=link]', l); await js(`document.querySelector('.modal input[name=link]').form.requestSubmit()`); await wait(700); };
        await add('https://example.com/x');
        await log('неверная ссылка:', `document.body.innerText.includes('не похоже на ссылку') + ' | экран: ' + ${title}`);
        await add('https://t.me/proxy?server=proxy.example.org&port=443&secret=ee0123456789abcdef0123456789abcdef');
        await log('после прокси список:', `document.querySelector('.proxy-window .set-row .row-btns')?.parentElement.textContent`);
        await js(`document.querySelector('.proxy-window .modal-actions .btn').click()`); await wait(2000); await shot('b3-code');
        await log('вход продолжился сам:', title + ` + ' — ' + document.querySelector('#auth p').textContent + ' | сеть: ' + document.querySelector('.auth-net').textContent`);
        await log('ошибки интерфейса:', `window.__libreErrors`);
        app.quit();
        return;
      }
      await clickText('Быстрый вход по QR-коду'); await wait(1200); await shot('a2-qr');
      await log('QR нарисован:', `!!document.querySelector('.qr-box svg')`);
      await clickText('Войти по номеру телефона'); await wait(1200);
      await log('после QR:', title);
      await js(`document.querySelector('.country-btn').click()`); await wait(300);
      await type('.cp-search', 'бел'); await wait(300); await shot('a3-countries');
      await log('поиск «бел»:', `[...document.querySelectorAll('.cp-item')].map(b => b.textContent).join(' | ')`);
      await js(`document.querySelector('.cp-item').click()`); await wait(300);
      await log('выбрана:', `document.querySelector('.cp-name').textContent + ' ' + document.querySelector('.code-in').value`);
      await type('.code-in', '+7'); await wait(200);
      await type('.num-in', '+79001234567'); await wait(600);
      await log('вставка +79001234567:', `document.querySelector('.code-in').value + ' | ' + document.querySelector('.num-in').value`);
      await shot('a4-phone-filled');
      await clickText('Продолжить'); await wait(1200); await shot('a5-code');
      await log('экран кода:', title + ` + ' — ' + document.querySelector('#auth p').textContent + ' — ' + document.querySelector('.resend').textContent`);
      await type('.otp-in', '11111'); await wait(800);
      await log('неверный код:', `document.querySelector('#auth .error').textContent`);
      await wait(4500);
      await log('после таймера:', `document.querySelector('.resend').textContent`);
      await clickText('Изменить номер'); await wait(800);
      await log('изменить номер:', title + ` + ' ' + document.querySelector('.num-in').value`);
      await clickText('Продолжить'); await wait(1200);
      await type('.otp-in', '12345'); await wait(1200); await shot('a6-password');
      await log('после кода:', title + ` + ' — ' + document.querySelector('#auth label span').textContent`);
      await clickText('Забыли пароль?'); await wait(800); await shot('a7-recovery');
      await log('восстановление:', title + ` + ' — ' + document.querySelector('#auth p').textContent`);
      await clickText('Назад к паролю'); await wait(400);
      await type('input[name=password]', 'wrong'); await clickText('Войти'); await wait(800);
      await log('неверный пароль:', `document.querySelector('#auth .error').textContent`);
      await type('input[name=password]', 'pass'); await clickText('Войти'); await wait(2000);
      await log('вход выполнен, экран входа скрыт:', `document.getElementById('auth').hidden`);
      await shot('a8-ready');
    } catch (e) {
      console.log('[smoke] ошибка', e);
    }
    app.quit();
  });
}

// Прогон интерфейса на поддельном TDLib (LIBRE_MOCK=1): клики, снимки, ошибки консоли.
function runSmokeUi(dir) {
  fs.mkdirSync(dir, { recursive: true });
  win.webContents.on('console-message', (e) => console.log('[renderer]', e.level, e.message));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  const click = (sel) => js(`(document.querySelector(${JSON.stringify(sel)}) || {click(){console.error('нет элемента ${sel.replace(/'/g, '')}')}}).click()`);
  const log = async (label, code) => console.log('[smoke]', label, JSON.stringify(await js(code)));
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(2500); await shot('1-list');
      console.log('[smoke] память по процессам (МБ, рабочий набор/частная):', app.getAppMetrics().map((p) => `${p.type}${p.serviceName ? ':' + p.serviceName : ''} ${Math.round(p.memory.workingSetSize / 1024)}/${Math.round((p.memory.privateBytes || 0) / 1024)}`).join(', '));
      await click('[data-chat="2"]'); await wait(1500); await shot('2-chat');
      await js(`window.libre.td({_:'mockEdit', chat_id:2, message_id:1, text:'Привет! Текст изменён'})`);
      await js(`window.libre.td({_:'mockRemoteDelete', chat_id:2, message_ids:[3]})`);
      await wait(800);
      console.log('[smoke] удалено с пометкой:', await js(`document.querySelectorAll('.del-mark').length`));
      console.log('[smoke] сообщение 3 на месте:', await js(`!!document.querySelector('.msg[data-id="3"]')`));
      console.log('[smoke] история правок:', JSON.stringify(await js(`window.libre.history(2, 1)`)));
      await js(`(() => { const i = document.getElementById('composer-input'); i.value = 'Тестовое сообщение'; document.getElementById('send-btn').click(); })()`);
      await wait(800);
      console.log('[smoke] последнее сообщение:', await js(`[...document.querySelectorAll('.msg .text')].at(-1)?.textContent`));
      await js(`document.querySelector('.msg[data-id="2"]').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:600, clientY:300}))`);
      await wait(500); await shot('3-chat-after');
      console.log('[smoke] меню:', await js(`[...document.querySelectorAll('.ctx .ctx-item')].map(b => b.textContent).join(' | ')`));
      console.log('[smoke] реакций в меню:', await js(`document.querySelectorAll('.ctx .ctx-r').length`));
      await js(`document.querySelector('.ctx')?.remove()`);
      await log('вкладки папок', `[...document.querySelectorAll('#chat-tabs button')].map(b => b.textContent).join(' | ')`);
      await log('в чате: альбом, крупные эмодзи, реакции, кнопки, код, закреп', `({album: document.querySelectorAll('.album .media').length, big: document.querySelectorAll('.big-emoji').length, reactions: document.querySelectorAll('.reaction').length, kb: document.querySelectorAll('.kb-btn').length, code: document.querySelectorAll('.code-block').length, pinned: !document.getElementById('pinned-bar').hidden, groupedCont: document.querySelectorAll('.msg.cont').length})`);
      await shot('16-chat-features');
      await click('.kb-btn'); await wait(400);
      await log('ответ кнопки бота', `[...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')`);
      await js(`document.getElementById('messages').scrollTop = 0`); await wait(200);
      await click('.album .media'); await wait(600);
      await log('просмотрщик открыт', `!!document.querySelector('.viewer') && document.querySelector('.viewer-count').textContent`);
      await shot('17-viewer');
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))`); await wait(200);
      await log('просмотрщик закрыт', `!document.querySelector('.viewer')`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.value = '1200*3+15%'; i.dispatchEvent(new Event('input')); })()`); await wait(200);
      await log('калькулятор', `document.getElementById('calc-chip').hidden ? 'нет' : document.getElementById('calc-chip').textContent`);
      await shot('18-calc');
      await js(`(() => { const i = document.getElementById('composer-input'); i.value = 'Смотри https://youtu.be/abc?si=TRACK123&t=5 и https://ex.com/p?utm_source=tg&id=7'; document.getElementById('send-btn').click(); })()`);
      await wait(600);
      await log('чистые ссылки', `[...document.querySelectorAll('.msg .text')].at(-1)?.textContent`);
      await click('#composer [data-icon="emoji"]'); await wait(400);
      await log('панель эмодзи', `(() => { const p = document.querySelector('.emoji-panel'); if (!p) return 'нет'; const r = p.getBoundingClientRect(); return [Math.round(r.width), getComputedStyle(p).opacity, document.hidden, document.visibilityState, p.getAnimations().map(a => a.playState + ':' + a.currentTime).join(';'), document.timeline.currentTime]; })()`);
      await shot('19-emoji');
      await click('.emoji-btn'); await wait(100);
      await log('эмодзи вставлен', `document.getElementById('composer-input').value`);
      await js(`document.getElementById('composer-input').value = ''`);
      // скриншот из буфера (Ctrl+V): картинка уходит через inputPhoto
      await js(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30);
        const b = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([b], 'shot.png', { type: 'image/png' }));
        document.getElementById('composer-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
      await wait(800); await shot('19a-paste');
      await log('окно отправки скриншота', `document.querySelector('.modal h2, .modal h3')?.textContent || 'нет'`);
      await click('.modal-actions button[type="submit"], .modal-actions .primary'); await wait(900);
      await log('скриншот отправлен', `[...document.querySelectorAll('.msg .text')].at(-1)?.textContent + ' | ошибки: ' + [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ')`);
      await js(`document.querySelector('.emoji-panel')?.remove(); document.getElementById('composer-input').value = ''`);
      await js(`document.querySelector('.msg[data-id="1"]').dispatchEvent(new MouseEvent('click', {bubbles:true, ctrlKey:true}))`); await wait(200);
      await js(`document.querySelector('.msg[data-id="2"]').dispatchEvent(new MouseEvent('click', {bubbles:true, ctrlKey:true}))`); await wait(200);
      await log('выделение', `document.querySelector('#select-bar .ab-title')?.textContent`);
      await shot('20-select');
      await js(`document.querySelector('#select-bar .icon-btn').click()`); await wait(200);
      await click('#chat-head .head-click'); await wait(900); await shot('21-info');
      await log('мусор в тексте чата/панели', `/\\bnull\\b|\\[object|undefined|NaN/.test(document.body.innerText)`);
      await log('панель информации', `document.querySelector('.info-panel .info-name')?.textContent + ' | строк: ' + document.querySelectorAll('.info-panel .info-row').length + ' | медиа: ' + document.querySelectorAll('.info-panel .tile').length`);
      await js(`document.querySelector('.info-panel .icon-btn').click()`); await wait(200);
      await js(`window.libre.td({_:'mockIncoming', chat_id:4, text:'Новое сообщение для уведомления'})`); await wait(500);
      await log('заголовок окна (счётчик)', `document.title`);
      await click('#chat-tabs [data-list="1"]'); await wait(500);
      await log('папка «Личные»', `[...document.querySelectorAll('#chatlist .chat-name')].map(n => n.textContent).join(', ')`);
      await click('#chat-tabs [data-list="2"]'); await wait(500);
      await log('папка «Новости»', `[...document.querySelectorAll('#chatlist .chat-name')].map(n => n.textContent).join(', ')`);
      await log('галочка у Libre News', `!!document.querySelector('[data-chat="4"] .verified')`);
      await shot('22-folder');
      await click('[data-chat="4"]'); await wait(900); await shot('23-verified-chat');
      await log('снег', `(() => { const c = document.getElementById('snow'); return !c.hidden && c.width > 0; })()`);
      await click('#chat-tabs [data-list="main"]');
      await click('[data-chat="-1002"]'); await wait(1000); await shot('4-group');
      await click('#chat-tabs [data-list="archive"]'); await wait(700); await shot('5-archive');
      await click('#chat-tabs [data-list="main"]');
      // ---- новые функции 0.4 ----
      const clickByText = (sel, t) => js(`(b => b ? b.click() : console.error('нет «${t}»'))([...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.textContent.includes(${JSON.stringify(t)})))`);
      await click('#chat-tabs [data-list="main"]'); await wait(500);
      await click('[data-chat="-1001"]'); await wait(1200);
      await log('комментарии под постом', `document.querySelector('.comments-bar')?.textContent || 'нет'`);
      await click('.comments-bar'); await wait(900); await shot('24-comments');
      await log('панель комментариев', `[...document.querySelectorAll('.thread-panel .cm-text')].map(x => x.textContent).join(' | ') + ' | цитата: ' + (document.querySelector('.thread-panel .cm-quote')?.textContent || 'нет')`);
      await log('шапка комментариев и раскладка', `document.querySelector('.cm-root-name')?.textContent + ' | чат сужен: ' + getComputedStyle(document.getElementById('chat')).marginRight + ' | окно: ' + innerWidth + ' | загрузка висит: ' + !!document.querySelector('.cm-loading')`);
      await js(`(() => { const i = document.querySelector('.cm-input'); i.value = 'Мой комментарий'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`); await wait(700);
      await log('комментарий отправлен', `[...document.querySelectorAll('.thread-panel .cm-text')].at(-1)?.textContent`);
      // --- 0.6.3: стикеры и GIF в комментариях ---
      await js(`document.querySelector('.thread-panel .cm-emoji').click()`); await wait(500);
      await log('панель в комментариях', `!!document.querySelector('.thread-panel .emoji-panel') + ' | внутри панели: ' + (() => { const a = document.querySelector('.thread-panel').getBoundingClientRect(), b = document.querySelector('.thread-panel .emoji-panel')?.getBoundingClientRect(); return b ? b.left >= a.left - 1 && b.right <= a.right + 1 : 'нет'; })()`);
      await js(`document.querySelector('.thread-panel .mp-modes [data-m="gif"]').click()`); await wait(1000); await shot('50-cm-gif');
      await js(`document.querySelector('.thread-panel .mp-gif')?.click()`); await wait(900);
      await log('GIF в комментариях', `'панель закрыта: ' + !document.querySelector('.emoji-panel') + ' | GIF в ветке: ' + document.querySelectorAll('.thread-panel .cm-gif').length`);
      await js(`document.querySelector('.thread-panel .cm-emoji').click()`); await wait(400);
      await js(`document.querySelector('.thread-panel .mp-modes [data-m="stickers"]').click()`); await wait(1000);
      await js(`document.querySelector('.thread-panel .mp-st')?.click()`); await wait(900);
      await log('стикер в комментариях', `document.querySelectorAll('.thread-panel .cm .cm-sticker').length + ' | ошибки: ' + JSON.stringify(window.__libreErrors)`);
      await js(`document.querySelector('.thread-panel .icon-btn').click()`); await wait(300);
      // --- 0.6.3: кто смотрел мою историю ---
      await js(`import('./js/stories.js').then(m => m.openStoryOf(1, 5))`); await wait(1500);
      await log('своя история: просмотры', `document.querySelector('.sv-views')?.textContent + ' | лиц: ' + document.querySelectorAll('.sv-views .sv-faces > *').length + ' | поле ответа скрыто: ' + !document.querySelector('.sv-reply')?.isConnected`);
      await js(`document.querySelector('.sv-views')?.click()`); await wait(900); await shot('51-viewers');
      await log('зрители истории', `document.querySelector('.sv-viewers header span')?.textContent + ' | ' + [...document.querySelectorAll('.sv-vrow')].map(r => r.querySelector('b').textContent + ' ' + (r.querySelector('.sv-vreact')?.textContent || '')).join(', ')`);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(400);
      await click('[data-chat="2"]'); await wait(1000);
      // --- 0.6.4: премиум-эмодзи ---
      await log('премиум-эмодзи в списке чатов', `(() => { const r = document.querySelector('[data-chat="-1007"]'); return r ? 'эмодзи в превью: ' + r.querySelectorAll('.chat-prev .cemoji').length + ' | статус канала: ' + r.querySelectorAll('.chat-title .emoji-status').length : 'нет строки'; })()`);
      await click('[data-chat="-1007"]'); await wait(1500); await shot('52-premium');
      await log('премиум-эмодзи в посте', `'в тексте: ' + document.querySelectorAll('#messages .text .cemoji').length + ' | анимаций .tgs: ' + document.querySelectorAll('#messages .cemoji.ce-tgs').length + ' | перекрашиваемых: ' + document.querySelectorAll('#messages .cemoji.repaint').length + ' | крупных без пузыря: ' + document.querySelectorAll('#messages .big-emoji .cemoji').length + ' (' + Math.round(document.querySelector('#messages .big-emoji .cemoji')?.getBoundingClientRect().width || 0) + 'px) | статус в шапке: ' + document.querySelectorAll('#chat-head .emoji-status').length + ' | заглушки: ' + [...document.querySelectorAll('#messages .cemoji .ce-ph')].map(x => x.textContent).join('')`);
      await js(`(() => { const m = [...document.querySelectorAll('#messages .msg')].find(x => x.textContent.includes('Новый набор')); m?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 600, clientY: 300 })); })()`); await wait(300);
      await js(`document.querySelector('.ctx')?.remove()`);
      await js(`if (!document.querySelector('.emoji-panel')) document.querySelector('#composer button[title="Эмодзи, стикеры и GIF"]')?.click()`); await wait(400);
      await js(`document.querySelector('.mp-modes [data-m="premium"]')?.click()`); await wait(1200);
      await log('вкладка «Премиум»', `'режимов: ' + document.querySelectorAll('.mp-modes button').length + ' | наборы: ' + [...document.querySelectorAll('.mp-premium .mp-title')].map(x => x.textContent).join(', ') + ' | эмодзи: ' + document.querySelectorAll('.mp-premium .mp-ce').length + ' | подсказка без Premium: ' + !!document.querySelector('.mp-note')`);
      await js(`document.querySelector('.mp-modes [data-m="emoji"]')?.click(); document.querySelector('.emoji-panel')?.remove()`);
      // настоящая анимация .tgs: в тестовом режиме файлы не качаются, поэтому кладём свой маленький Lottie
      {
        const lottieJson = { v: '5.5.2', fr: 30, ip: 0, op: 30, w: 100, h: 100, layers: [{ ty: 4, ind: 1, ip: 0, op: 30, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [50, 50, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, shapes: [{ ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [60, 60] } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } }] }] };
        const tgsPath = path.join(DATA, 'smoke-emoji.tgs');
        fs.writeFileSync(tgsPath, zlib.gzipSync(JSON.stringify(lottieJson)));
        await js(`import('./js/sticker.js').then((m) => { const b = document.createElement('span'); b.className = 'cemoji repaint ce-tgs smoke-ce'; b.style.cssText = 'width:40px;height:40px;color:rgb(0, 200, 0);position:fixed;left:300px;top:300px;z-index:999'; document.body.append(b); m.emojiTgs(b, ${JSON.stringify(tgsPath)}); })`); await wait(1500);
        await log('анимация .tgs и перекраска', `(() => { const b = document.querySelector('.smoke-ce'); const p = b?.querySelector('.tgs canvas'); const r = [!!p, p ? [...p.getContext('2d').getImageData(p.width / 2, p.height / 2, 1, 1).data].join() : 'нет фигуры', !!b?.querySelector('.tgs')?.__anim]; b?.remove(); return r; })()`);
      }
      await log('ошибки после премиум-эмодзи', `JSON.stringify(window.__libreErrors)`);
      await click('[data-chat="2"]'); await wait(900);
      // --- 0.6.3: форматирование текста ---
      const key = (sel, code, shift = false) => js(`document.querySelector('${sel}').dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: 'x', ctrlKey: true, shiftKey: ${shift}, bubbles: true, cancelable: true }))`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = 'Привет мир и код'; i.setSelectionRange(7, 10); })()`);
      await key('#composer-input', 'KeyB'); await wait(100);
      await js(`(() => { const i = document.getElementById('composer-input'); const p = i.value.indexOf('код'); i.setSelectionRange(p, p + 3); })()`);
      await key('#composer-input', 'KeyM', true); await wait(100);
      await js(`(() => { const i = document.getElementById('composer-input'); i.setSelectionRange(0, 6); })()`);
      await key('#composer-input', 'KeyU'); await wait(300);
      await log('форматирование: разметка', `document.getElementById('composer-input').value + ' | предпросмотр: ' + !document.getElementById('fmt-preview').hidden + ' «' + [...document.getElementById('fmt-preview').childNodes].slice(1).map(n => n.outerHTML || n.textContent).join('').slice(0, 160) + '»'`);
      await key('#composer-input', 'KeyU'); await wait(100);
      await log('повторное Ctrl+U снимает', `document.getElementById('composer-input').value`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.setSelectionRange(0, 6); i.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); })()`); await wait(200);
      await log('панель форматирования над выделением', `document.querySelectorAll('#composer .fmt-bar button').length`);
      await js(`document.querySelector('#composer .fmt-bar button[title^="Курсив"]')?.click()`); await wait(200);
      await log('курсив кнопкой', `document.getElementById('composer-input').value`);
      await js(`document.getElementById('send-btn').click()`); await wait(800);
      await log('отправлено с форматированием', `(() => { const t = [...document.querySelectorAll('#messages .msg .text')].at(-1); return t ? t.innerHTML.replace(/<span class="meta.*$/s, '').slice(0, 160) : 'нет'; })() + ' | предпросмотр скрыт: ' + document.getElementById('fmt-preview').hidden`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = ''; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); })()`); await wait(600);
      await log('изменение сохраняет форматирование', `document.getElementById('composer-input').value`);
      await js(`document.getElementById('reply-close').click()`); await wait(200);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = 'строка'; i.setSelectionRange(0, 6); })()`);
      await key('#composer-input', 'Period', true); await wait(100);
      await log('цитата Ctrl+Shift+.', `JSON.stringify(document.getElementById('composer-input').value)`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(300);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = 'abc'; i.setSelectionRange(0, 3); i.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 500 })); })()`); await wait(300);
      await log('меню форматирования', `[...document.querySelectorAll('.ctx .ctx-item')].map(b => b.textContent).join(', ')`);
      await js(`document.querySelector('.ctx')?.remove(); document.getElementById('composer-input').value = ''`);
      await click('#chat-head .icon-btn[title="Ещё"]'); await wait(300);
      await clickByText('.ctx .ctx-item', 'Перевести чат'); await wait(1500); await shot('25-translate');
      await log('перевод чата', `document.querySelectorAll('.translation').length + ' | ' + (document.querySelector('.translation .tr-text')?.textContent || 'нет')`);
      await click('#chat-head .icon-btn[title="Ещё"]'); await wait(300);
      await clickByText('.ctx .ctx-item', 'Не переводить чат'); await wait(500);
      await log('перевод выключен', `document.querySelectorAll('.translation').length`);
      await click('#chat-head .icon-btn[title="Ещё"]'); await wait(300);
      await clickByText('.ctx .ctx-item', 'Фон этого чата'); await wait(500);
      await clickByText('.wp-tab', 'Градиент в движении'); await wait(300);
      await js(`document.querySelectorAll('.wp-pal')[3].click()`); await wait(200); await shot('26-wallpaper-picker');
      await clickByText('.wp-modal .btn.primary', 'Применить'); await wait(600); await shot('27-wallpaper-chat');
      await log('фон чата', `document.getElementById('wallpaper')?.className + ' | живой: ' + !!document.querySelector('#wallpaper .wp-live')`);
      await click('[data-chat="4"]'); await wait(900);
      await log('фон другого чата стандартный', `document.getElementById('wallpaper')?.className`);
      await log('подарок Telegram в чате', `document.querySelector('.gift-service')?.textContent || 'нет'`);
      await click('[data-chat="2"]'); await wait(900);
      await click('#chat-head .head-click'); await wait(1500); await shot('28-profile-anya');
      await log('профиль Ани', `'обложка: ' + document.querySelector('.info-head').classList.contains('has-cover') + ' | подарков: ' + document.querySelectorAll('.gifts-section .gift-tile').length + ' | libre: ' + (document.querySelector('.libre-card')?.innerText.replace(/\\s+/g, ' ').slice(0, 80) || 'нет')`);
      await js(`document.querySelector('.info-panel .icon-btn').click()`); await wait(300);
      await click('#rail [data-view="settings"]'); await wait(700);
      await clickByText('#settings-body .menu-row', 'Подарки и NFT'); await wait(500);
      await clickByText('#settings-body .menu-row', 'Витрина подарков'); await wait(900);
      await js(`document.querySelectorAll('.gift-grid.store .gift-tile')[0].click()`); await wait(400);
      await js(`document.querySelectorAll('.gift-grid.store .gift-tile')[1].click()`); await wait(400); await shot('29-store');
      await log('витрина', `document.querySelector('.gm-bar').textContent + ' | плиток: ' + document.querySelectorAll('.gift-grid.store .gift-tile').length`);
      await js(`document.querySelector('.gifts-modal .gm-head .icon-btn').click()`); await wait(300);
      await js(`window.libre.td({_:'getMe'})`);
      await clickByText('#settings-body .menu-row', 'Мой профиль с подарками'); await wait(1500);
      await log('мой профиль: подарки', `document.querySelectorAll('.gifts-section .gift-tile').length`);
      await js(`document.querySelector('.gifts-section .gift-tile.click').click()`); await wait(600);
      await clickByText('.gift-actions .btn', 'Улучшить в NFT'); await wait(600); await shot('30-nft');
      await log('NFT', `(document.querySelector('.gift-detail .gift-num')?.textContent || 'нет') + ' | ' + [...document.querySelectorAll('.gift-fact')].map(f => f.innerText.replace(/\\n/g, ': ')).join(' | ')`);
      await clickByText('.gift-actions .btn', 'Надеть у имени'); await wait(600);
      await js(`[...document.querySelectorAll('.gifts-modal .gm-head .icon-btn')].forEach(b => b.click())`); await wait(400); await shot('31-profile-me');
      await log('подарок у имени', `!!document.querySelector('.info-name .wear-badge')`);
      await js(`document.querySelector('.info-panel .icon-btn')?.click()`); await wait(300);
      await js(`document.querySelector('#view-settings .page-head .icon-btn')?.click()`); await wait(300);
      await clickByText('#settings-body .menu-row', 'Возможности Premium'); await wait(500); await shot('32-premium');
      await log('Premium-страница', `document.querySelectorAll('#settings-body .menu-row').length + ' пунктов'`);
      // ---- 0.5: меню, ветки, кошелёк, интерфейс ----
      await click('#rail [data-view="chats"]'); await wait(400);
      await click('#menu-btn'); await wait(500); await shot('33-drawer');
      await log('меню', `document.body.classList.contains('drawer-open') + ' | ' + document.querySelector('#drawer-head .dh-name')?.textContent + ' | ' + document.getElementById('drawer-stars').textContent`);
      await click('#drawer-back'); await wait(300);
      await click('[data-chat="-1005"]'); await wait(1200); await shot('34-forum');
      await log('ветки форума', `[...document.querySelectorAll('.topic-row b')].map(b => b.textContent).join(', ') + ' | поле ввода скрыто: ' + document.getElementById('composer').hidden`);
      await click('.topic-row[data-topic="2"]'); await wait(1200); await shot('35-topic');
      await log('ветка «Баги»', `document.querySelector('#chat-head .chat-name')?.textContent + ' | ' + [...document.querySelectorAll('#messages .msg .text')].map(t => t.textContent).join(' | ')`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.value = 'Сообщение в ветку'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`); await wait(800);
      await log('отправлено в ветку', `[...document.querySelectorAll('#messages .msg')].at(-1)?.textContent.slice(0, 40)`);
      await js(`document.querySelector('#chat-head .icon-btn').click()`); await wait(900);
      await log('назад к веткам', `document.querySelectorAll('.topic-row').length`);
      await click('#menu-btn'); await wait(300);
      await click('#rail [data-act="wallet"]'); await wait(1500); await shot('36-wallet');
      await log('кошелёк', `(document.querySelector('.wcard .wc-stars')?.textContent || 'нет') + ' | ' + (document.querySelector('.wcard .wc-ton')?.textContent || '') + ' | операций: ' + document.querySelectorAll('.tx-row').length`);
      await clickByText('.wallet-actions .btn', 'Оформить'); await wait(500);
      await js(`document.querySelectorAll('.card-pal .wp-pal')[2].click()`); await wait(200);
      await clickByText('.wp-tabs .wp-tab', 'Звёзды'); await wait(200); await shot('37-card-editor');
      await clickByText('.wp-modal .btn.primary', 'Сохранить'); await wait(500);
      await log('карта сохранена', `window.libre.get('ui.walletCard').then(JSON.stringify)`);
      await click('#menu-btn'); await wait(300);
      await click('#rail [data-act="look"]'); await wait(800);
      await js(`document.querySelectorAll('.swatches')[0].querySelectorAll('.sw')[3].click()`); await wait(500);
      await js(`document.querySelectorAll('.swatches')[1].querySelectorAll('.sw')[3].click()`); await wait(500); await shot('38-look');
      await log('интерфейс', `window.libre.get('settings.look').then((l) => JSON.stringify(l) + ' | акцент: ' + getComputedStyle(document.documentElement).getPropertyValue('--libre'))`);
      await click('#rail [data-act="profile"]'); await wait(1800); await shot('39-my-profile');
      await log('мой профиль', `'кошелёк: ' + !!document.querySelector('.info-wallet .wcard') + ' | действия: ' + [...document.querySelectorAll('.info-act span')].map(x => x.textContent).join(', ')`);
      await js(`document.querySelector('.info-panel .icon-btn')?.click()`); await wait(300);
      await click('#rail [data-view="chats"]'); await click('[data-chat="2"]'); await wait(900);
      await click('#chat-head .head-click'); await wait(1500);
      await log('профиль Ани: действия', `[...document.querySelectorAll('.info-act span')].map(x => x.textContent).join(', ')`);
      await js(`document.querySelector('.info-panel .icon-btn')?.click()`); await wait(300);
      await log('прочтение (видимые)', `window.__libreOpenChat`);
      // --- 0.6.2: стикеры, GIF, черновики, папки ---
      await click('[data-chat="-1002"]'); await wait(1200);
      await log('кнопка эмодзи', `!!document.querySelector('#composer button[title="Эмодзи, стикеры и GIF"]') + ' | composer hidden: ' + document.getElementById('composer').hidden + ' | открыт чат: ' + window.__libreOpenChat`);
      await log('эмодзи с первого щелчка после смены чата', `(() => { document.querySelector('#composer button[title="Эмодзи, стикеры и GIF"]').click(); return !!document.querySelector('.emoji-panel'); })()`);
      await js(`if (!document.querySelector('.emoji-panel')) document.querySelector('#composer button[title="Эмодзи, стикеры и GIF"]').click()`); await wait(400);
      await log('панель', `!!document.querySelector('.emoji-panel') + ' | режимы: ' + document.querySelectorAll('.mp-modes button').length + ' | ошибки: ' + JSON.stringify(window.__libreErrors)`);
      await js(`document.querySelector('.mp-modes [data-m="stickers"]').click()`); await wait(1200);
      await log('стикеры', `'наборов: ' + (document.querySelectorAll('.mp-set').length - 1) + ' | плиток: ' + document.querySelectorAll('.mp-st').length + ' | разделы: ' + [...document.querySelectorAll('.mp-title')].map(x => x.textContent).join(', ')`);
      await js(`document.querySelector('.mp-st')?.click()`); await wait(900);
      await log('стикер отправлен', `document.querySelector('#messages .msg:last-of-type, #messages > :last-child')?.querySelector('.sticker') ? 'да' : document.getElementById('messages').lastElementChild?.className`);
      await js(`if (!document.querySelector('.emoji-panel')) document.querySelector('#composer button[title="Эмодзи, стикеры и GIF"]').click()`); await wait(400);
      await js(`document.querySelector('.mp-modes [data-m="gif"]').click()`); await wait(1000); await shot('49-gifs');
      await log('GIF сохранённые', `document.querySelectorAll('.mp-gif').length + ' | ' + document.querySelector('.mp-title')?.textContent`);
      await js(`(() => { const s = document.querySelector('.mp-search'); s.value = 'кот'; s.dispatchEvent(new Event('input')); })()`); await wait(1200);
      await log('GIF поиск', `document.querySelectorAll('.mp-gif').length`);
      await js(`document.querySelector('.mp-gif')?.click()`); await wait(900);
      await log('GIF отправлен (панель закрыта)', `!document.querySelector('.emoji-panel') + ' | последнее: ' + (document.getElementById('messages').lastElementChild?.textContent || '').slice(0, 40)`);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = 'черновик теста'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(2000);
      console.log('[smoke] черновик в Telegram:', JSON.stringify(global.__libreMockState?.drafts?.[-1002]));
      await click('[data-chat="2"]'); await wait(900);
      await click('[data-chat="-1002"]'); await wait(1200);
      await log('черновик вернулся', `document.getElementById('composer-input').value`);
      await js(`document.getElementById('composer-input').value = ''; document.getElementById('composer-input').dispatchEvent(new Event('input', { bubbles: true }))`); await wait(1800);
      console.log('[smoke] черновик очищен:', JSON.stringify(global.__libreMockState?.drafts?.[-1002]));
      await js(`import('./js/folders.js').then(m => m.editFolder(0))`); await wait(700);
      await js(`(() => { const n = document.querySelector('.fe-name'); n.value = 'Работа'; [...document.querySelectorAll('.fe-check')].find(l => l.textContent === 'Группы').querySelector('input').checked = true; [...document.querySelectorAll('.folder-editor .btn.primary')].at(-1).click(); })()`); await wait(900);
      await log('папка создана', `[...document.querySelectorAll('#chat-tabs [data-list]')].map(b => b.textContent).join(' | ')`);
      // --- 0.6.1: богатые посты, ссылки, @, полоса окна, виртуальный список ---
      await js(`document.querySelector('#messages')?.lastElementChild?.scrollIntoView(); document.querySelector('.chat-row')?.scrollIntoView({ block: 'end' })`);
      await log('окно не уезжает под полосу', `document.documentElement.scrollTop + '/' + document.body.scrollTop + ' | высота страницы = окну: ' + (document.documentElement.scrollHeight <= innerHeight) + ' | шапка чатов сверху: ' + Math.round(document.querySelector('.side-head').getBoundingClientRect().top)`);
      await log('полоса окна', `!!document.getElementById('titlebar') + ' | отступ: ' + getComputedStyle(document.getElementById('app')).marginTop + ' | строк в списке: ' + document.querySelectorAll('.chat-row').length + ' | отступов: ' + document.querySelectorAll('#chatlist .vspace').length`);
      await click('[data-chat="-1001"]'); await wait(1500);
      await log('богатый пост', `document.querySelector('.rich .rich-title')?.textContent + ' | ' + document.querySelector('.rich .rich-p')?.textContent + ' | пунктов: ' + document.querySelectorAll('.rich li').length + ' | «Сообщение» вместо поста: ' + [...document.querySelectorAll('#messages .msg .muted')].some(x => x.textContent === 'Сообщение')`);
      await js(`[...document.querySelectorAll('#messages a.mention')].find(a => a.textContent === '@libre_forums')?.click()`); await wait(1500);
      await log('переход по @упоминанию', `window.__libreOpenChat`);
      await click('[data-chat="-1001"]'); await wait(1200);
      await js(`[...document.querySelectorAll('#messages a')].find(a => a.textContent.includes('t.me/LibreGram_bot'))?.click()`); await wait(1500);
      await log('переход по ссылке t.me', `window.__libreOpenChat`);
      await click('[data-chat="-1002"]'); await wait(1200);
      await js(`[...document.querySelectorAll('#messages .fwd.link')].at(-1)?.click()`); await wait(700);
      await log('переход по «Переслано от»', `window.__libreOpenChat + ' | пост подсвечен: ' + !!document.querySelector('#messages .highlight, #messages .flash, #messages [class*="hl"]')`);
      await click('[data-chat="-1002"]'); await wait(1200);
      await js(`(() => { const i = document.getElementById('composer-input'); i.focus(); i.value = 'Привет @'; i.setSelectionRange(8, 8); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(700); await shot('48-mention');
      await log('@ подсказки', `[...document.querySelectorAll('.mention-pop .mp-row .mp-name')].map(x => x.textContent).join(', ')`);
      await js(`document.getElementById('composer-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`); await wait(400);
      await log('@ вставлено', `document.getElementById('composer-input').value + ' | список закрыт: ' + !document.querySelector('.mention-pop')`);
      await js(`document.getElementById('composer-input').value = ''`);
      // --- 0.6: истории, Esc, метки, уведомления, лента, подарки, прокси, иконка ---
      await log('истории', `document.getElementById('stories').hidden + ' | кружков: ' + document.querySelectorAll('.story-item').length + ' | новые: ' + document.querySelectorAll('.story-item.new').length`);
      await click('.story-item'); await wait(1800); await shot('40-story');
      await log('просмотр истории', `!!document.querySelector('.story-viewer img.sv-media') + ' | полосок: ' + document.querySelectorAll('.sv-bar').length + ' | подпись: ' + document.querySelector('.sv-cap')?.textContent`);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`); await wait(1200);
      await log('вторая история', `document.querySelectorAll('.sv-bar.done').length`);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(400);
      await log('история закрыта по Esc, чат открыт', `!document.querySelector('.story-viewer') + ' | ' + window.__libreOpenChat`);
      await js(`document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(400);
      await log('Esc закрыл чат', `window.__libreOpenChat + ' | пусто: ' + !document.getElementById('chat-empty').hidden + ' | выделен: ' + document.querySelectorAll('.chat-row.on').length`);
      await js(`(() => { const r = document.querySelector('[data-chat="2"]'); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 })); })()`); await wait(300);
      await clickByText('.ctx .ctx-item', 'Цветная метка'); await wait(400); await shot('41-color');
      await log('метки: кружков', `document.querySelectorAll('.color-opt .color-dot').length`);
      await js(`document.querySelectorAll('.color-opt')[4].click()`); await wait(400);
      await log('метка сохранена', `window.libre.get('ui.dialogColors').then(JSON.stringify)`);
      await js(`window.libre.win.toast({ id: 't1', chatId: 2, msgId: 1, title: 'Аня', text: 'Проверка уведомления', initials: 'А', color: '#ff845e', canReply: true })`); await wait(900);
      console.log('[smoke] окошко уведомления:', toastWin && !toastWin.isDestroyed() ? JSON.stringify(await toastWin.webContents.executeJavaScript(`[document.querySelectorAll('.n').length, document.querySelector('.n .title')?.textContent, document.querySelectorAll('.n .acts button').length]`)) + ' | видно: ' + toastWin.isVisible() + ' | ' + JSON.stringify(toastWin.getBounds()) : 'нет окна');
      if (toastWin && !toastWin.isDestroyed()) { await toastWin.webContents.executeJavaScript(`document.querySelector('.n .acts button').click()`); await wait(500); console.log('[smoke] ответ из уведомления: поле', await toastWin.webContents.executeJavaScript(`!!document.querySelector('.n .reply input')`)); }
      await click('#menu-btn'); await wait(300);
      await click('#rail [data-act="feed"]'); await wait(1500); await shot('42-feed');
      await log('лента', `document.querySelectorAll('.feed-post').length + ' постов | ' + [...document.querySelectorAll('.feed-post .fp-who b')].slice(0, 3).map(b => b.textContent).join(', ')`);
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(300);
      await log('лента закрыта', `!document.querySelector('.feed-pane')`);
      await click('[data-chat="2"]'); await wait(900);
      await click('#chat-head .head-click'); await wait(1500);
      await log('шапка профиля: подарки вокруг', `document.querySelectorAll('.cover-gifts .cg').length`);
      await clickByText('.info-act', 'Подарить'); await wait(1500); await shot('43-gift-to');
      await log('подарить: вкладки', `[...document.querySelectorAll('.gift-mode .wp-tab')].map(b => b.textContent).join(' | ') + ' | аватар: ' + !!document.querySelector('.pick-gift .avatar')`);
      await clickByText('.gift-mode .wp-tab', 'Telegram'); await wait(400); await shot('44-gift-tg');
      await log('подарки за звёзды', `document.querySelectorAll('.gift-grid.store .gift-tile').length + ' | цена: ' + document.querySelector('.gift-grid.store .gift-price')?.textContent`);
      await js(`document.querySelectorAll('.modal-back').forEach(m => m.remove())`);
      await js(`document.querySelector('.info-panel .icon-btn')?.click()`); await wait(300);
      await js(`import('./js/gifts.js').then(g => g.celebrate([{ item: { giftId: '1', inst: 5, up: true, num: '17', style: 2, title: 'Тест' }, from: { id: 2, first_name: 'Аня' } }]))`); await wait(900); await shot('45-celebrate');
      await log('окно «Вам подарили»', `document.querySelector('.gift-celebrate h2')?.textContent + ' | ' + document.querySelector('.gc-from')?.textContent`);
      await js(`document.querySelectorAll('.modal-back').forEach(m => m.remove())`);

      await log('мусор в тексте (2)', `/\\bnull\\b|\\[object|undefined|NaN/.test(document.body.innerText)`);
      await click('#rail [data-view="music"]'); await wait(1500); await shot('6-music');
      await click('#music-tabs [data-tab="eq"]'); await wait(600); await shot('7-eq');
      await click('#music-tabs [data-tab="playlists"]'); await wait(600); await shot('8-playlists');
      await click('#rail [data-view="social"]'); await wait(800); await shot('9-social');
      await click('#rail [data-view="settings"]'); await wait(800); await shot('10-settings');
      await log('меню настроек', `[...document.querySelectorAll('#settings-body .menu-label')].map(n => n.textContent).join(' | ')`);
      const openMenu = (label) => js(`[...document.querySelectorAll('#settings-body .menu-row')].find(b => b.textContent.includes(${JSON.stringify(label)}))?.click()`);
      const backBtn = () => js(`document.querySelector('#view-settings .page-head .icon-btn')?.click()`);
      await openMenu('Сеть и прокси'); await wait(700); await shot('46-proxy');
      await log('прокси', `document.querySelector('#view-settings h1').textContent + ' | строк: ' + document.querySelectorAll('#settings-body .set-row').length`);
      const torRow = `[...document.querySelectorAll('#settings-body .set-row')].find((r) => r.textContent.includes('через Tor')).querySelector('input')`;
      await js(torRow + '.click()'); await wait(1200);
      await log('Tor без Tor Browser', torRow + '.checked');
      await backBtn(); await wait(300);
      await openMenu('Интерфейс'); await wait(700);
      await js(`document.querySelectorAll('.icon-pick')[2].click()`); await wait(600); await shot('47-icons');
      await log('иконка', `window.libre.get('settings.appIcon')`);
      await backBtn(); await wait(300);
      await openMenu('Уведомления'); await wait(700);
      await log('вид уведомлений', `[...document.querySelectorAll('#settings-body select')].map(s => s.value).join(',')`);
      await backBtn(); await wait(300);
      await openMenu('Данные и память'); await wait(1200);
      await log('оперативная память', `[...document.querySelectorAll('#settings-body .set-row')][0]?.textContent`);
      await backBtn(); await wait(300);
      for (const [label, name] of [['Конфиденциальность', '11a-privacy'], ['Устройства', '11b-sessions'], ['Уведомления', '11c-notify'], ['Данные и память', '11d-storage'], ['Оформление', '11e-appearance'], ['Мой аккаунт', '11f-account'], ['Настройки Libre', '11g-libre'], ['История', '11h-history']]) {
        await openMenu(label); await wait(700); await shot(name);
        await log('раздел ' + label, `document.querySelector('#view-settings h1').textContent + ' | строк: ' + document.querySelectorAll('#settings-body .set-row, #settings-body .hist-card').length + (/\\bnull\\b|\\[object|undefined|NaN/.test(document.getElementById('pane').innerText) ? ' | МУСОР В ТЕКСТЕ' : '')`);
        await backBtn(); await wait(300);
      }
      await click('#rail [data-view="chats"]'); await click('[data-chat="2"]');
      await js(`(() => { const b = document.getElementById('player-bar'); b.hidden = false; b.querySelector('.pb-title').textContent = 'Ночной город'; b.querySelector('.pb-artist').textContent = 'Libre Band'; document.body.classList.add('has-player'); })()`); await wait(1200); await shot('12-dark-player');
      await js(`document.documentElement.dataset.theme = 'day'`); await wait(400); await shot('13-light');
      await js(`document.documentElement.dataset.theme = 'night'`);
      win.setContentSize(480, 780); await wait(600);
      await click('#rail [data-view="music"]'); await wait(900); await shot('14-narrow-music');
      try {
        const r = await tgSave();
        const f = path.join(DATA, 'sync', 'libre-sync.json.gz');
        const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'));
        const before = JSON.stringify(store.get('ui.dialogColors'));
        applyDesktop(d);
        console.log('[smoke] данные Libre для Telegram:', JSON.stringify({ size: r.size, keys: Object.keys(d), settings: Object.keys(d.settings || {}).length, metki: JSON.stringify(store.get('ui.dialogColors')) === before }));
      } catch (e) { console.log('[smoke] данные Libre для Telegram: ОШИБКА', e.message); }
      console.log('[smoke] ошибки интерфейса:', await js(`JSON.stringify(window.__libreErrors || [])`));
      console.log('[smoke] узкое окно, кнопка «к чатам» видна:', await js(`(() => { const b = document.querySelector('#view-music .page-back'); return !!b && b.getBoundingClientRect().width > 0; })()`));
      await click('#rail [data-view="chats"]'); await wait(600); await shot('15-narrow-list');
    } catch (e) {
      console.log('[smoke] ошибка', e);
    }
    app.quit();
  });
}

// Запуск с отдельной папкой данных (LIBRE_DATA, тесты) — отдельный экземпляр,
// не конфликтующий с установленным Libre.
if (DATA !== app.getPath('userData')) app.setPath('userData', path.join(DATA, 'electron'));
// без этого Windows не показывает уведомления (тот же id, что у ярлыка установщика)
if (process.platform === 'win32') app.setAppUserModelId('online.bestfork.libre.desktop');
const single = app.requestSingleInstanceLock();
if (!single) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    // камера, микрофон и прочие разрешения — только нашей странице; из устройств ей нужен один микрофон
    const allow = (perm, url, media) => (pagePath(url) === INDEX_PATH ? perm !== 'media' || !media?.includes('video') : ['fullscreen', 'clipboard-sanitized-write', 'clipboard-read'].includes(perm) && /^file:/.test(url || ''));
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(allow(perm, d.requestingUrl, d.mediaTypes)));
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin, d) => allow(perm, d.requestingUrl || wc?.getURL(), d.mediaType ? [d.mediaType] : []));
    serveFiles();
    createWindow(); // клиент TDLib запускает окно через td:start
  });
  app.on('window-all-closed', async () => {
    store.flush();
    await flushSync();
    try { await client?.close(); } catch { /* уже закрыт */ }
    app.quit();
  });
}
