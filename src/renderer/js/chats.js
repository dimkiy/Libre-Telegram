// Список чатов: папки из аккаунта, «Все чаты» и «Архив» (с PIN, как PrizmaArchiveLock), поиск, статусы Libre.
import { loopVideo, loader } from './util.js';
import { h, clear, fileUrl, minithumb, initials, gradientFor, shortDate, debounce, modal, toast, contextMenu } from './util.js';
import { icon } from './icons.js';
import { isMuted } from './notify.js';
import { td, state, on, emit, download, chatOrder, chatPinned, preview, privateUserId, isOnline, senderName, userName } from './state.js';
import { wearIcon, myWearSync } from './gifts.js';
import { emojiTgs } from './sticker.js';
import { feat } from './features.js';
import { inTabs, toggleTab } from './split.js';
import { coverColors, bannerOf, noteBanner } from './profcolors.js';
import { openWallpaperPicker } from './wallpaper.js';
import { libreProfile } from './libreprofile.js';

const MAIN = { _: 'chatListMain' };
const ARCHIVE = { _: 'chatListArchive' };

let list = MAIN;
let folders = [];               // папки из аккаунта (updateChatFolders)
let mainPos = 0;                // где стоит «Все чаты» среди папок
const folderUnread = new Map(); // ключ списка -> непрочитанные чаты
const listKey = (l) => (l._ === 'chatListFolder' ? 'f' + l.chat_folder_id : l._);
let query = '';
let searchResults = null;
let searching = false; // ответ сервера ещё не пришёл
let archiveUnlocked = false;
let selectedId = 0;
const loaded = {};
export const libreStatus = new Map(); // userId -> {status, wear} с сервера Libre

export function avatar(obj, size = 46) {
  const photo = obj?.photo?.small ? obj.photo : obj?.profile_photo;
  const name = obj?.title ?? userName(obj);
  const el = h('div', { class: 'avatar', style: { width: size + 'px', height: size + 'px', backgroundImage: gradientFor(obj?.id), fontSize: Math.round(size * 0.38) + 'px' } }, initials(name));
  if (photo?.small) {
    const mini = minithumb(photo.minithumbnail);
    if (mini) el.style.backgroundImage = `url(${mini})`;
    download(photo.small, 8).then((p) => {
      if (p) {
        el.style.backgroundImage = `url("${fileUrl(p)}")`;
        el.textContent = '';
      }
    });
    if (mini) el.textContent = '';
  }
  return el;
}

export function initChats() {
  const box = document.getElementById('chatlist');
  const tabs = document.getElementById('chat-tabs');
  const search = document.getElementById('chat-search');

  tabs.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-list]');
    if (!t) return;
    const v = t.dataset.list;
    const want = v === 'archive' ? ARCHIVE : v === 'main' ? MAIN : { _: 'chatListFolder', chat_folder_id: Number(v) };
    if (want === ARCHIVE && !(await unlockArchive())) return;
    list = want;
    box.scrollTop = 0;
    renderTabs();
    loadList(list);
    render();
    tabs.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  });
  tabs.addEventListener('wheel', (e) => { if (e.deltaY) { tabs.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  on('updateChatFolders', (u) => {
    folders = u.chat_folders || [];
    window.__libreFolders = folders;
    mainPos = u.main_chat_list_position || 0;
    if (list._ === 'chatListFolder' && !folders.some((f) => f.id === list.chat_folder_id)) list = MAIN;
    renderTabs();
    render();
  });
  on('updateUnreadChatCount', (u) => {
    folderUnread.set(listKey(u.chat_list), u.unread_unmuted_count || 0);
    renderTabs();
  });
  renderTabs();

  let searchSeq = 0;
  const setSearching = (v) => { searching = v; search.parentElement.classList.toggle('searching', v); };
  search.addEventListener('input', () => {
    // прежние результаты убираем сразу: пока сервер ищет, показываем совпадения среди загруженных чатов
    query = search.value.trim();
    const seq = ++searchSeq;
    box.scrollTop = 0;
    if (!query) { setSearching(false); searchResults = null; render(); return; }
    const q = query.toLowerCase();
    searchResults = [...state.chats.values()].filter((c) => c.positions?.length && c.title?.toLowerCase().includes(q)).map((c) => c.id).slice(0, 30);
    setSearching(true);
    render();
    find(seq);
  });
  const find = debounce(async (seq) => {
    if (seq !== searchSeq) return;
    try {
      const [local, remote] = await Promise.all([
        td({ _: 'searchChats', query, limit: 30 }),
        td({ _: 'searchPublicChats', query }).catch(() => ({ chat_ids: [] })),
      ]);
      const ids = [...new Set([...local.chat_ids, ...remote.chat_ids])];
      await Promise.all(ids.filter((id) => !state.chats.has(id)).map((id) => td({ _: 'getChat', chat_id: id }).then((c) => state.chats.set(id, c)).catch(() => {})));
      // пока шёл запрос, текст поиска могли изменить или стереть — старый ответ не показываем
      if (seq !== searchSeq) return;
      searchResults = ids;
      setSearching(false);
      render();
    } catch (e) {
      if (seq === searchSeq) { setSearching(false); render(); toast(e.message, 'bad'); }
    }
  }, 250);

  const rerender = schedule(render, 160);
  redrawList = rerender;
  const repaint = schedule(() => paint(box, true));
  box.addEventListener('scroll', repaint, { passive: true });
  new ResizeObserver(repaint).observe(box);
  on('chat', rerender);
  on('user', (u) => { if (state.chats.has(u.id)) rerender(); });
  on('libre-status', rerender);
  on('open-chat', (id) => { selectedId = id; rerender(); });
  on('chat-opened', (id) => { if (!id) { selectedId = 0; rerender(); } });
  window.libre.get('ui.keepUnread').then((v) => { keepUnread = v || {}; }).catch(() => {});
  on('settings', ({ k }) => { if (k === 'rowBanners' || k === 'glass') rerender(); if (k === 'archiveLock') { archiveUnlocked = false; rerender(); } if (k === 'streamer') rerender(); });
  on('dialog-colors', rerender);

  box.addEventListener('click', (e) => {
    const row = e.target.closest('[data-chat]');
    if (row) emit('open-chat', Number(row.dataset.chat));
  });
  box.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('[data-chat]');
    if (!row) return;
    e.preventDefault();
    const chat = state.chats.get(Number(row.dataset.chat));
    if (!chat) return;
    const inArchive = chat.positions?.some((p) => p.list._ === 'chatListArchive');
    const mine = chat.type._ === 'chatTypePrivate' && chat.type.user_id === state.me?.id;
    contextMenu(e.clientX, e.clientY, [
      { label: 'Открыть рядом', action: () => emit('open-split', chat.id) },
      { label: 'Открыть в отдельном окне', action: () => window.libre.openPaneWindow(chat.id).catch((er) => toast(er.message, 'bad')) },
      state.settings.quickTabs ? { label: inTabs(chat.id) ? 'Убрать из быстрых вкладок' : 'В быстрые вкладки', action: () => toggleTab(chat.id) } : null,
      { label: chat.unread_count ? 'Отметить прочитанным' : 'Отметить непрочитанным', action: () => chat.unread_count
        ? td({ _: 'viewMessages', chat_id: chat.id, message_ids: [chat.last_message?.id].filter(Boolean), force_read: true, libre_force: true })
        : td({ _: 'toggleChatIsMarkedAsUnread', chat_id: chat.id, is_marked_as_unread: true }) },
      { label: chatPinned(chat, list) ? 'Открепить' : 'Закрепить', action: () => td({ _: 'toggleChatIsPinned', chat_list: list, chat_id: chat.id, is_pinned: !chatPinned(chat, list) }).catch((er) => toast(er.message, 'bad')) },
      { label: inArchive ? 'Вернуть из архива' : 'В архив', action: () => td({ _: 'addChatToList', chat_id: chat.id, chat_list: inArchive ? MAIN : ARCHIVE }) },
      { label: chatMuted(chat) ? 'Включить уведомления' : 'Без звука', action: () => td({ _: 'setChatNotificationSettings', chat_id: chat.id, notification_settings: { ...chat.notification_settings, use_default_mute_for: false, mute_for: chatMuted(chat) ? 0 : 2147483647 } }) },
      mine ? null : { label: keepUnread[chat.id] ? 'Нечитайка: снова отмечать прочитанным' : 'Нечитайка: оставлять непрочитанным', action: async () => {
        if (keepUnread[chat.id]) delete keepUnread[chat.id]; else keepUnread[chat.id] = true;
        await window.libre.set('ui.keepUnread', keepUnread);
        toast(keepUnread[chat.id] ? 'Чат останется непрочитанным, пока не отметите его сами' : 'Чат снова отмечается прочитанным');
      } },
      { label: 'Обои чата…', action: () => openWallpaperPicker(chat.id) },
      { label: 'Цветная метка…', action: () => pickDialogColor(chat) },
      // папки из аккаунта Telegram: добавить/убрать чат (сохраняется и на телефоне)
      ...folders.map((f) => {
        const inF = chat.positions?.some((p) => p.list._ === 'chatListFolder' && p.list.chat_folder_id === f.id);
        return { label: (inF ? '✓ Убрать из папки «' : 'В папку «') + folderTitle(f) + '»', action: () => import('./folders.js').then((m) => m.toggleChatInFolder(chat.id, f.id, inF)) };
      }),
      { label: 'Информация', action: () => emit('chat-info', chat.id) },
      { label: 'Очистить историю', danger: true, action: () => emit('chat-clear', chat.id) },
      ['chatTypeSupergroup', 'chatTypeBasicGroup'].includes(chat.type._) ? { label: chat.type.is_channel ? 'Покинуть канал' : 'Покинуть группу', danger: true, action: () => emit('chat-leave', chat.id) } : null,
    ]);
  });

  setInterval(refreshLibreStatus, 120_000);
}

function schedule(fn, gap = 0) {
  // при синхронизации обновления сыплются сотнями: список перерисовываем не чаще 6 раз в секунду
  let q = false;
  let last = 0;
  return () => {
    if (q) return;
    q = true;
    const run = () => { q = false; last = performance.now(); fn(); };
    const wait = gap - (performance.now() - last);
    if (wait > 0) setTimeout(run, wait); else requestAnimationFrame(run);
  };
}

export async function loadList(l) {
  if (loaded[listKey(l)]) return;
  loaded[listKey(l)] = true;
  try {
    // если окно перезагрузили, а TDLib уже прислал чаты раньше, — забираем их заново
    const known = await td({ _: 'getChats', chat_list: l, limit: 150 });
    await Promise.all(known.chat_ids.filter((id) => !state.chats.has(id)).map((id) => td({ _: 'getChat', chat_id: id }).then((c) => { state.chats.set(id, c); emit('chat', c); })));
    // как Telegram Desktop: сначала первые ~100 чатов, остальные — когда список прокрутят вниз
    await td({ _: 'loadChats', chat_list: l, limit: 100 });
  } catch {
    // 404 — загружены все чаты
    complete.add(listKey(l));
  }
  refreshLibreStatus();
}

const complete = new Set();
let loadingMore = false;
async function loadMore(l) {
  const k = listKey(l);
  if (loadingMore || complete.has(k)) return;
  loadingMore = true;
  try { await td({ _: 'loadChats', chat_list: l, limit: 100 }); } catch { complete.add(k); } finally { loadingMore = false; }
}

function chatMuted(c) {
  return isMuted(c);
}

async function unlockArchive() {
  if (!state.settings.archiveLock || archiveUnlocked || !(await window.libre.pin.has())) return true;
  const r = await modal({ title: 'Архив закрыт', text: 'Введите PIN архива.', fields: [{ name: 'pin', label: 'PIN', type: 'password' }], ok: 'Открыть' });
  if (!r) return false;
  if (await window.libre.pin.check(r.pin)) {
    archiveUnlocked = true;
    return true;
  }
  toast('Неверный PIN', 'bad');
  return false;
}

export function lockArchive() {
  archiveUnlocked = false;
  if (list === ARCHIVE) document.querySelector('#chat-tabs [data-list="main"]')?.click();
}

// Вкладки папок — как в Telegram: «Все чаты» на своём месте среди папок, архив в конце.
function renderTabs() {
  const tabs = document.getElementById('chat-tabs');
  const cur = list._ === 'chatListFolder' ? String(list.chat_folder_id) : list._ === 'chatListArchive' ? 'archive' : 'main';
  const tab = (key, title, l) => {
    const n = folderUnread.get(listKey(l)) || 0;
    return h('button', { 'data-list': key, class: key === cur ? 'on' : '' }, title, n ? h('span', { class: 'badge' + (key === 'archive' ? ' grey' : '') }, n > 999 ? '999+' : String(n)) : null);
  };
  const items = folders.map((f) => tab(String(f.id), folderTitle(f), { _: 'chatListFolder', chat_folder_id: f.id }));
  items.splice(Math.min(mainPos, items.length), 0, tab('main', 'Все чаты', MAIN));
  items.push(tab('archive', 'Архив', ARCHIVE));
  clear(tabs).append(...items);
}

function folderTitle(f) {
  return (f.name?.text?.text ?? f.title ?? 'Папка').trim() || 'Папка';
}

// Цветные метки чатов (PrizmaDialogColors) — хранятся только у вас.
// палитра PrizmaDialogColors.COLORS — та же, что на телефоне
const DIALOG_COLORS = [['', 'Без метки'], ['#e8534b', 'Красный'], ['#f5a623', 'Оранжевый'], ['#f7d038', 'Жёлтый'], ['#4cc764', 'Зелёный'], ['#34c6d6', 'Голубой'], ['#4e8cff', 'Синий'], ['#a66bff', 'Фиолетовый'], ['#ff6fb0', 'Розовый']];
const OLD_COLORS = ['', '#e56555', '#f28c48', '#e8c547', '#76c84d', '#5fbed5', '#549cdd', '#8e85ee', '#f2749a'];
let dialogColors = {};
on('dialog-colors-reload', () => loadDialogColors());
loadDialogColors();
function loadDialogColors() {
  return window.libre.get('ui.dialogColors').then((v) => {
  dialogColors = v || {};
  // метки из версии 0.3.0 переводим на палитру Android
  let moved = false;
  for (const [k, c] of Object.entries(dialogColors)) {
    const i = OLD_COLORS.indexOf(c);
    if (i > 0) { dialogColors[k] = DIALOG_COLORS[i][0]; moved = true; }
  }
  if (moved) window.libre.set('ui.dialogColors', dialogColors);
    emit('dialog-colors');
  }).catch(() => {});
}

// выбор метки — кружки цветов, как в Android-версии (PrizmaDialogColors)
function pickDialogColor(chat) {
  const cur = dialogColors[chat.id] || '';
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  const pick = async (c) => {
    if (c) dialogColors[chat.id] = c; else delete dialogColors[chat.id];
    await window.libre.set('ui.dialogColors', dialogColors);
    emit('dialog-colors');
    close();
  };
  back.append(h('div', { class: 'modal color-modal' },
    h('h2', {}, 'Цветная метка'),
    h('p', { class: 'muted small' }, `Для «${chat.title}». Видна только вам — полоской слева от чата в списке.`),
    h('div', { class: 'color-grid' }, DIALOG_COLORS.map(([c, name]) => h('button', { class: 'color-opt' + (c === cur ? ' on' : ''), onclick: () => pick(c) },
      h('span', { class: 'color-dot' + (c ? '' : ' none'), style: c ? { background: c } : {} }, c ? (c === cur ? '✓' : '') : '∅'),
      h('span', {}, name)))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn ghost', onclick: close }, 'Отмена'))));
  document.body.append(back);
}

function render() {
  const box = document.getElementById('chatlist');
  let chats;
  if (searchResults) {
    chats = searchResults.map((id) => state.chats.get(id)).filter(Boolean);
  } else {
    chats = [...state.chats.values()].filter((c) => chatOrder(c, list) > 0n);
    chats.sort((a, b) => {
      const x = chatOrder(a, list);
      const y = chatOrder(b, list);
      return x === y ? 0 : x > y ? -1 : 1;
    });
  }
  shown = chats;
  paint(box);
}

// Виртуальный список: в DOM только видимые строки (+запас), остальное — пустые отступы нужной высоты.
// Раньше каждое обновление пересоздавало до 400 строк с аватарками и эмодзи-статусами.
let shown = [];
let rowH = 70;
let painted = '';
function paint(box = document.getElementById('chatlist'), onlyIfMoved = false) {
  const chats = shown;
  const hideNames = list === ARCHIVE && state.settings.archiveHideNames;
  rowH = document.body.dataset.density === 'compact' ? 58 : 70;
  const top = box.scrollTop;
  const view = box.clientHeight || 900;
  const from = Math.max(0, Math.floor(top / rowH) - 6);
  const to = Math.min(chats.length, Math.ceil((top + view) / rowH) + 6);
  const key = from + ':' + to + ':' + chats.length + ':' + rowH;
  if (onlyIfMoved && key === painted) return;
  painted = key;
  const items = chats.slice(from, to).map((c) => row(c, hideNames));
  clear(box).append(h('div', { class: 'vspace', style: { height: from * rowH + 'px' } }), ...items, h('div', { class: 'vspace', style: { height: (chats.length - to) * rowH + 'px' } }));
  if (!chats.length) box.append(searching ? loader('Поиск…') : h('div', { class: 'empty' }, searchResults ? 'Ничего не найдено' : list._ === 'chatListFolder' ? 'В этой папке пока нет чатов' : 'Загрузка чатов…'));
  if (!searchResults && chats.length && to >= chats.length - 10) loadMore(list);
}

let keepUnread = {};
let redrawList = () => {};

// подложка строки: баннер Libre у выбранного чата, иначе цвета профиля Telegram
function rowCover(c, user) {
  if (!feat('rowBanners')) return null;
  const col = coverColors(user || c);
  const url = user && c.id === selectedId ? bannerOf(user.id) : '';
  if (user && c.id === selectedId && user.id !== state.me?.id) libreProfile(user.id).then((p) => { if (noteBanner(user.id, p)) redrawList(); });
  if (url) return `linear-gradient(90deg, rgba(10,10,12,.72), rgba(10,10,12,.35)), url("${url}") center / cover`;
  return col ? `linear-gradient(90deg, color-mix(in srgb, ${col[0]} 34%, transparent), color-mix(in srgb, ${col[1]} 10%, transparent))` : null;
}

function row(c, hideName) {
  const uid = privateUserId(c);
  const user = uid ? state.users.get(uid) : null;
  const lm = c.last_message;
  const isMe = uid && uid === state.me?.id;
  const ls = libreStatus.get(uid)?.status;
  const dot = isMe ? null : ls ? h('span', { class: 'dot libre-s' + ls.s, title: ls.text || '' }) : user && isOnline(user) ? h('span', { class: 'dot online' }) : null;
  let who = '';
  if (lm && c.type._ !== 'chatTypePrivate' && !(c.type._ === 'chatTypeSupergroup' && c.type.is_channel)) {
    who = lm.is_outgoing ? 'Вы' : senderName(lm.sender_id).split(' ')[0];
  } else if (lm?.is_outgoing && !isMe) who = 'Вы';
  const unread = c.unread_count || (c.is_marked_as_unread ? ' ' : 0);
  const draft = c.draft_message?.content?.text?.text;
  const av = isMe ? h('div', { class: 'avatar saved', style: { width: '52px', height: '52px' } }, icon('bookmarkFill', 26)) : avatar(c, 52);
  const label = dialogColors[c.id];
  const cover = hideName ? null : rowCover(c, user);
  return h('div', { class: 'chat-row' + (c.id === selectedId ? ' on' : '') + (cover ? ' covered' : ''), 'data-chat': c.id, draggable: 'true', style: { '--label': label || null, '--cover': cover } },
    label ? h('span', { class: 'dialog-label' }) : null,
    h('div', { class: 'av-wrap' }, av, dot),
    h('div', { class: 'chat-mid' },
      h('div', { class: 'chat-top' },
        h('span', { class: 'chat-title' }, h('span', { class: 'chat-name' }, hideName ? 'Скрытый чат' : isMe ? 'Избранное' : c.title),
          isMe || hideName ? null : badges(user, c),
          chatMuted(c) ? h('span', { class: 'muted-ic' }, icon('muted', 15)) : null),
        h('span', { class: 'chat-date' }, lm?.is_outgoing && !isMe ? h('span', { class: 'tick' }, icon(lm.id <= c.last_read_outbox_message_id ? 'checks' : 'check', 17)) : null, shortDate(lm?.date))),
      h('div', { class: 'chat-bottom' },
        h('span', { class: 'chat-prev' },
          draft ? [h('span', { class: 'draft' }, 'Черновик: '), draft] : [who ? h('span', { class: 'who' }, who + ': ') : null, hideName ? '…' : richPreview(lm)]),
        chatPinned(c, list) && !unread ? h('span', { class: 'pin' }, icon('pinList', 17)) : null,
        c.unread_mention_count ? h('span', { class: 'badge mention' }, '@') : null,
        unread ? h('span', { class: 'badge' + (chatMuted(c) ? ' grey' : '') }, String(unread).trim() || '') : null)));
}

// Превью последнего сообщения: премиум-эмодзи видны картинками, как в Telegram (остальное — обычным текстом).
function richPreview(m) {
  const ft = m?.content?._ === 'messageText' ? m.content.text : null;
  const ce = (ft?.entities || []).filter((e) => e.type._ === 'textEntityTypeCustomEmoji' && e.offset < 160);
  if (!ce.length || state.settings.streamer) return preview(m);
  const text = ft.text.slice(0, 160).replace(/\s+/g, ' ');
  const out = [];
  let pos = 0;
  for (const e of ce.sort((a, b) => a.offset - b.offset)) {
    if (e.offset < pos) continue;
    if (e.offset > pos) out.push(text.slice(pos, e.offset));
    out.push(customEmoji(e.type.custom_emoji_id, 17, 'cemoji', ft.text.substr(e.offset, e.length)));
    pos = e.offset + e.length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

// Значки у имени, как в Telegram: галочка верификации, эмодзи-статус, Premium, скам/фейк.
export const CREATOR_ID = 1433938238;
const TEAM = [5229866647, 5898279328];
export const isCreator = (id) => Number(id) === CREATOR_ID;
export const isTeam = (id) => TEAM.includes(Number(id));

export function badges(user, chat) {
  const out = [];
  const vs = user?.verification_status || verificationOfChat(chat);
  if (vs?.is_scam) out.push(h('span', { class: 'scam-badge' }, 'SCAM'));
  else if (vs?.is_fake) out.push(h('span', { class: 'scam-badge' }, 'FAKE'));
  if (vs?.is_verified) out.push(h('span', { class: 'verified', title: 'Подтверждённый аккаунт' }, icon('verified', 16)));
  // значки Libre (PrizmaSocial.isCreator / isTeam) — не путать с галочкой Telegram
  if (user && isCreator(user.id)) out.push(h('span', { class: 'libre-badge creator', title: 'Создатель Libre' }, icon('shieldCheck', 16)));
  else if (user && isTeam(user.id)) out.push(h('span', { class: 'libre-badge team', title: 'Команда Libre' }, icon('shieldCheck', 16)));
  // «надетый» Libre-подарок заменяет эмодзи-статус, как на телефоне (PrizmaPresence)
  const wear = user ? (user.id === state.me?.id ? myWearSync() : libreStatus.get(user.id)?.wear) : null;
  // эмодзи-статус есть и у каналов/групп (за бусты) — показываем, как в Telegram
  const es = user ? user.emoji_status : chat?.emoji_status;
  const emojiId = es?.type?.custom_emoji_id || es?.type?.model_custom_emoji_id;
  if (wear?.doc) out.push(wearIcon(wear, 18));
  else if (emojiId && emojiId !== '0' && (!es.expiration_date || es.expiration_date > Date.now() / 1000)) {
    out.push(customEmoji(emojiId, 20, 'emoji-status'));
  } else if (user?.is_premium) out.push(h('span', { class: 'star', title: 'Telegram Premium' }, icon('premium', 15)));
  return out;
}

function verificationOfChat(chat) {
  if (chat?.type?._ !== 'chatTypeSupergroup') return null;
  return state.supergroups.get(chat.type.supergroup_id)?.verification_status || null;
}

// Кастомные эмодзи (премиум-эмодзи) — показываются всем, как в Telegram; Premium для просмотра не нужен.
const emojiCache = new Map(); // id -> Promise<sticker|null>
const emojiResolvers = new Map();
let emojiQueue = new Set();
let emojiTimer = null;

function fetchEmoji(id) {
  const key = String(id);
  if (emojiCache.has(key)) return emojiCache.get(key);
  const p = new Promise((r) => emojiResolvers.set(key, r));
  emojiCache.set(key, p);
  emojiQueue.add(key);
  clearTimeout(emojiTimer);
  emojiTimer = setTimeout(async () => {
    const ids = [...emojiQueue];
    emojiQueue = new Set();
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100);
      try {
        const r = await td({ _: 'getCustomEmojiStickers', custom_emoji_ids: part });
        for (const st of r.stickers || []) {
          const k = String(st.full_type?.custom_emoji_id ?? '');
          emojiResolvers.get(k)?.(st);
          emojiResolvers.delete(k);
        }
      } catch { /* нет сети */ }
      for (const k of part) {
        if (emojiResolvers.has(k)) { emojiResolvers.get(k)(null); emojiResolvers.delete(k); emojiCache.delete(k); }
      }
    }
  }, 30);
  return p;
}

export function customEmoji(id, sizePx = 20, cls = 'cemoji', fallback = '') {
  // sizePx = 0 — размер задаёт CSS (крупные эмодзи без пузыря)
  const box = h('span', { class: cls, title: fallback || null, style: sizePx ? { width: sizePx + 'px', height: sizePx + 'px' } : null },
    fallback ? h('span', { class: 'ce-ph' }, fallback) : null);
  fetchEmoji(id).then((st) => { if (st) paintEmoji(box, st); });
  return box;
}

// Премиум-эмодзи, как в Telegram: .tgs — живая Lottie-анимация, .webm — видео по кругу, .webp — картинка.
// «Перекрашиваемые» эмодзи (needs_repainting) принимают цвет текста: в исходящих — свой, в статусе — цвет акцента.
// Пока анимация ждёт очереди или вне экрана — виден первый кадр-превью или сам символ.
async function paintEmoji(box, st) {
  const fmt = st.format?._;
  const anim = state.settings.animatedEmoji !== false;
  const repaint = !!st.full_type?.needs_repainting;
  if (repaint) box.classList.add('repaint');
  if (st.emoji) box.title = st.emoji;
  const ph = (node) => { box.querySelector('.ce-ph')?.remove(); node.classList.add('ce-ph'); box.prepend(node); };
  const still = (p) => repaint ? h('span', { class: 'ce-mask', style: { maskImage: `url("${fileUrl(p)}")`, webkitMaskImage: `url("${fileUrl(p)}")` } }) : h('img', { src: fileUrl(p), alt: st.emoji || '', draggable: 'false' });
  // превью, пока грузится основной файл (у .tgs оно бывает тоже .tgs — такое не годится для <img>)
  const th = st.thumbnail;
  if (th?.file && !/Tgs|Webm|Mpeg4/.test(th.format?._ || '')) download(th.file, 5).then((p) => { if (p && !box.querySelector('.tgs canvas, video, img:not(.ce-ph), .ce-mask:not(.ce-ph)')) ph(still(p)); });
  else if (!box.querySelector('.ce-ph') && st.emoji) ph(h('span', {}, st.emoji));
  const p = await download(st.sticker, 4);
  if (!p) return;
  if (fmt === 'stickerFormatTgs') {
    box.classList.add('ce-tgs');
    emojiTgs(box, p, { autoplay: anim });
    const holder = box.querySelector('.tgs');
    if (holder) { holder.__onstart = () => box.classList.add('ce-live'); holder.__onstop = () => box.classList.remove('ce-live'); }
  } else if (fmt === 'stickerFormatWebm') {
    box.querySelector('.ce-ph')?.remove();
    box.append(anim ? loopVideo(fileUrl(p)) : h('video', { src: fileUrl(p), muted: true, preload: 'auto', playsinline: true }));
  } else {
    box.querySelector('.ce-ph')?.remove();
    box.append(still(p));
  }
}

// Статусы Libre (не беспокоить / нет на месте) — порт PrizmaPresence.
async function refreshLibreStatus() {
  if (!(await window.libre.get('ui.cloudConnected'))) return;
  const ids = [...state.chats.values()]
    .filter((c) => chatOrder(c, MAIN) > 0n && privateUserId(c))
    .sort((a, b) => (chatOrder(b, MAIN) > chatOrder(a, MAIN) ? 1 : -1))
    .slice(0, 200)
    .map(privateUserId);
  if (!ids.length) return;
  try {
    const r = await window.libre.cloud.call('POST', '/v1/presence', { ids });
    libreStatus.clear();
    for (const [id, v] of Object.entries(r.users || {})) libreStatus.set(Number(id), v);
    emit('libre-status');
  } catch {
    // сервер недоступен — просто не показываем статусы
  }
}
