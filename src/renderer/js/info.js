// Информация о чате или пользователе — боковая панель как в Telegram:
// аватар, статус, телефон, имя пользователя, описание, уведомления, участники,
// общие медиа (фото и видео, файлы, музыка, ссылки, голосовые) и действия.
import { h, clear, toast, modal, fileUrl, minithumb, duration, size, formatted } from './util.js';
import { td, state, on, emit, download, privateUserId, lastSeen, isChannel, userName, senderName, preview } from './state.js';
import { avatar, badges } from './chats.js';
import { isMuted } from './notify.js';
import { icon, setIcon } from './icons.js';
import { plural } from './chat.js';
import { giftsSection, hex, sendGiftTo, profileGiftStickers } from './gifts.js';
import { stickerView } from './sticker.js';
import { libreCard, libreProfile, forgetProfile } from './libreprofile.js';
import { wallBlock, editStatus, STATUS, clanColor } from './social.js';
import { coverColors } from './profcolors.js';
import { isNight } from './look.js';
import { player, trackFromMessage } from './player.js';
import { voice } from './voice.js';
import { slideIn, watchTabs } from './motion.js';
import { walletCard, loadCard, cardSettings, openCardEditor } from './wallet.js';

let panel = null;
let current = null; // { chatId, userId }

export function initInfo() {
  on('wear-changed', () => { if (panel) refreshHead(); });
  on('libre-status-changed', () => { if (panel && current?.userId) { forgetProfile(current.userId); show(current); } });
  on('wallet-changed', () => { const b = panel?.querySelector('.info-wallet'); if (b) clear(b).append(walletCard(cardSettings(), { onclick: openCardEditor })); });
  on('chat-info', (chatId) => show({ chatId }));
  on('user-info', async (userId) => {
    const c = await td({ _: 'createPrivateChat', user_id: userId, force: false }).catch(() => null);
    show({ chatId: c?.id, userId });
  });
  on('chat-clear', clearHistory);
  on('chat-leave', (id) => { const c = state.chats.get(id); if (c) leave(c); });
  on('chat', (c) => { if (panel && current?.chatId === c.id) refreshHead(); });
  on('user', (u) => { if (panel && current?.userId === u.id) refreshHead(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !document.querySelector('.modal-back, .viewer, .ctx')) close(); });
  on('open-chat', (id) => { if (panel && current?.chatId !== id) close(); });
}

function close() {
  panel?.remove();
  panel = null;
  current = null;
  document.body.classList.remove('info-open');
}

let headBox = null;

async function show({ chatId, userId }) {
  close();
  const chat = chatId ? (state.chats.get(chatId) || await td({ _: 'getChat', chat_id: chatId }).catch(() => null)) : null;
  userId = userId || (chat ? privateUserId(chat) : 0);
  current = { chatId: chat?.id, userId };
  headBox = h('div', { class: 'info-head' });
  const body = h('div', { class: 'info-body' });
  panel = h('aside', { class: 'info-panel', 'data-user': userId || '', role: 'dialog', 'aria-label': 'Информация' },
    h('header', { class: 'actionbar info-bar' },
      h('button', { class: 'icon-btn', title: 'Закрыть (Esc)', onclick: close }, icon('close')),
      h('div', { class: 'ab-title' }, userId ? 'Информация' : isChannel(chat) ? 'О канале' : 'О группе')),
    h('div', { class: 'info-scroll' }, headBox, body));
  document.getElementById('pane').append(panel);
  document.body.classList.add('info-open');
  refreshHead();
  await fillBody(body, chat, userId);
}

// шапка профиля: цвет профиля Telegram, а если в Libre задан баннер — баннер (PrizmaBanner)
function paintCover(user, chat) {
  headBox.classList.remove('has-cover', 'has-banner');
  headBox.style.removeProperty('--cover');
  headBox.querySelector('.info-banner')?.remove();
  const bg = coverColors(user || chat, !isNight());
  if (bg) {
    headBox.classList.add('has-cover');
    headBox.style.setProperty('--cover', `linear-gradient(180deg, ${bg[0]}, ${bg[1]})`);
  }
  if (!user || user.type?._ === 'userTypeBot') return;
  const want = current?.userId;
  libreProfile(user.id).then((p) => {
    if (!p?.banner?.url || current?.userId !== want || !headBox) return;
    const url = p.banner.url + '?v=' + p.banner.ver;
    const ban = p.banner.video
      ? h('video', { class: 'info-banner', src: url, autoplay: true, loop: true, muted: true, playsinline: true })
      : h('div', { class: 'info-banner', style: { backgroundImage: `url("${url}")` } });
    headBox.prepend(ban);
    headBox.classList.add('has-cover', 'has-banner');
  });
}

function refreshHead() {
  if (!headBox || !current) return;
  const chat = current.chatId ? state.chats.get(current.chatId) : null;
  const user = current.userId ? state.users.get(current.userId) : null;
  const isMe = current.userId && current.userId === state.me?.id;
  let sub = '';
  if (user) sub = isMe ? 'это вы' : user.type?._ === 'userTypeBot' ? 'бот' : lastSeen(user);
  else if (chat?.type._ === 'chatTypeSupergroup') {
    const sg = state.supergroups.get(chat.type.supergroup_id);
    const n = sg?.member_count || 0;
    sub = n ? `${n.toLocaleString('ru-RU')} ${isChannel(chat) ? plural(n, 'подписчик', 'подписчика', 'подписчиков') : plural(n, 'участник', 'участника', 'участников')}` : isChannel(chat) ? 'канал' : 'группа';
  } else if (chat?.type._ === 'chatTypeBasicGroup') {
    const n = state.basicGroups.get(chat.type.basic_group_id)?.member_count || 0;
    sub = `${n} ${plural(n, 'участник', 'участника', 'участников')}`;
  }
  const big = avatar(user || chat, 110);
  big.classList.add('info-avatar');
  const photoObj = (user?.profile_photo) || chat?.photo;
  if (photoObj?.big) big.addEventListener('click', async () => {
    const p = await download(photoObj.big, 16);
    if (!p) return;
    const back = h('div', { class: 'viewer', onclick: () => back.remove() }, h('div', { class: 'viewer-stage' }, h('img', { class: 'viewer-media', src: fileUrl(p) })));
    document.body.append(back);
  });
  const libreLine = h('div', { class: 'info-libre' });
  clear(headBox).append(big,
    h('div', { class: 'info-name' }, h('span', {}, user ? userName(user) : chat?.title || ''), badges(user, chat)),
    h('div', { class: 'info-sub' }, sub), libreLine);
  paintCover(user, chat);
  if (user && user.type?._ === 'userTypeRegular') {
    const want = current.userId;
    // подарки вокруг аватарки
    profileGiftStickers(user.id).then((list) => {
      if (current?.userId !== want || !list.length || !headBox?.isConnected) return;
      headBox.classList.add('has-cover');
      const orbit = h('div', { class: 'cover-gifts' }, list.map((st, i) => h('div', { class: 'cg cg' + i }, stickerView(st, { cls: 'cg-st', loop: true }))));
      headBox.querySelector('.cover-gifts')?.remove();
      headBox.prepend(orbit);
    }).catch(() => {});
    libreProfile(user.id).then((p) => {
      if (!p || current?.userId !== want) return;
      const st = p.status;
      libreLine.append(
        st && st.s !== 3 ? h('span', { class: 'libre-st libre-s' + st.s }, '● ' + STATUS[st.s][0] + (st.text ? ' · ' + st.text : '')) : st?.text ? h('span', { class: 'libre-st' }, st.text) : null,
        p.clan ? h('span', { class: 'clan-tag', style: { background: clanColor(p.clan.color) } }, p.clan.tag) : null);
    });
  }
}

async function fillBody(body, chat, userId) {
  const extras = [];
  const rows = [];
  const actions = [];
  const streamer = !!state.settings.streamer;
  if (userId) {
    const user = state.users.get(userId) || await td({ _: 'getUser', user_id: userId }).catch(() => null);
    const full = await td({ _: 'getUserFullInfo', user_id: userId }).catch(() => null);
    if (user?.phone_number) rows.push(infoRow('Телефон', streamer ? 'скрыт' : '+' + user.phone_number, streamer ? null : () => copy('+' + user.phone_number)));
    const un = user?.usernames?.active_usernames || [];
    if (un.length) rows.push(infoRow('Имя пользователя', un.map((x) => '@' + x).join(', '), () => copy('https://t.me/' + un[0])));
    if (full?.bio?.text) rows.push(infoRow(user?.type?._ === 'userTypeBot' ? 'Описание' : 'О себе', formatted(full.bio)));
    if (full?.birthdate) rows.push(infoRow('День рождения', new Date(2000, full.birthdate.month - 1, full.birthdate.day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + (full.birthdate.year ? ' ' + full.birthdate.year : '') + birthdayIn(full.birthdate)));
    if (full?.first_profile_audio) rows.push(audioRow(full.first_profile_audio));
    if (full?.personal_chat_id) rows.push(await channelRow(full.personal_chat_id));
    rows.push(infoRow('ID' + (dcOf(user) ? ' и дата-центр' : ''), String(userId) + (dcOf(user) ? ` · DC${dcOf(user)}` : ''), () => copy(String(userId))));
    if (full?.group_in_common_count) rows.push(infoRow('Общие группы', String(full.group_in_common_count)));
    if (chat && userId !== state.me?.id) actions.push(['chat', 'Написать', () => emit('open-chat', chat.id)]);
    if (userId === state.me?.id) {
      actions.push(['edit', 'Изменить', () => { document.body.classList.add('has-chat'); emit('view', 'settings'); emit('settings-open', 'account'); }]);
      actions.push(['image', 'Баннер', () => editBanner(userId)]);
      actions.push(['sparkle', 'Статус', () => editStatus()]);
      actions.push(['brush', 'Фон чатов', () => import('./wallpaper.js').then((w) => w.openWallpaperPicker(0))]);
    } else if (user?.type?._ === 'userTypeRegular') {
      actions.push(['gift', 'Подарить', () => sendGiftTo(userId, userName(user))]);
    }
    if (user && user.type?._ === 'userTypeRegular') extras.push(user);
    if (userId !== state.me?.id && user?.type?._ !== 'userTypeDeleted') {
      const blocked = full?.block_list?._ === 'blockListMain';
      actions.push(['close', blocked ? 'Разблокировать' : 'Заблокировать', async () => {
        if (!blocked && !(await modal({ title: 'Заблокировать?', text: `${userName(user)} не сможет писать вам и звонить.`, ok: 'Заблокировать', danger: true }))) return;
        try {
          await td({ _: 'setMessageSenderBlockList', sender_id: { _: 'messageSenderUser', user_id: userId }, block_list: blocked ? null : { _: 'blockListMain' } });
          toast(blocked ? 'Разблокирован' : 'Заблокирован');
          show({ chatId: chat?.id, userId });
        } catch (e) { toast(e.message, 'bad'); }
      }, !blocked]);
    }
  } else if (chat) {
    let full = null;
    if (chat.type._ === 'chatTypeSupergroup') full = await td({ _: 'getSupergroupFullInfo', supergroup_id: chat.type.supergroup_id }).catch(() => null);
    if (chat.type._ === 'chatTypeBasicGroup') full = await td({ _: 'getBasicGroupFullInfo', basic_group_id: chat.type.basic_group_id }).catch(() => null);
    const sg = chat.type._ === 'chatTypeSupergroup' ? state.supergroups.get(chat.type.supergroup_id) : null;
    const un = sg?.usernames?.active_usernames || [];
    if (full?.description) rows.push(infoRow('Описание', full.description));
    if (un.length) rows.push(infoRow('Ссылка', 't.me/' + un[0], () => copy('https://t.me/' + un[0])));
    else if (full?.invite_link?.invite_link) rows.push(infoRow('Пригласительная ссылка', full.invite_link.invite_link, () => copy(full.invite_link.invite_link)));
    const st = sg?.status?._ || state.basicGroups.get(chat.type.basic_group_id)?.status?._;
    const admin = st === 'chatMemberStatusCreator' || st === 'chatMemberStatusAdministrator';
    if (admin) actions.push(['edit', 'Изменить', () => editChat(chat, full)]);
    actions.push(['logout', isChannel(chat) ? 'Покинуть канал' : 'Покинуть группу', () => leave(chat), true]);
  }
  if (chat) {
    actions.unshift(['search', 'Поиск', () => { emit('open-chat', chat.id); setTimeout(() => import('./chat.js').then((m) => m.openSearchInChat()), 300); }]);
    if (!userId || userId !== state.me?.id) rows.push(muteRow(chat));
    actions.push(['delete', 'Очистить историю', () => clearHistory(chat.id), true]);
    if (chat.type._ === 'chatTypePrivate' && userId !== state.me?.id) actions.push(['delete', 'Удалить чат', () => deleteChat(chat), true]);
  }
  body.append(...[
    actions.length ? h('div', { class: 'info-actions' }, actions.filter(([, , , danger]) => !danger).map(([ic, label, fn]) => h('button', { class: 'info-act', onclick: fn }, icon(ic, 22), h('span', {}, label)))) : null,
    rows.length ? h('div', { class: 'info-group' }, rows) : null].filter(Boolean));
  // один профиль: Telegram + Libre (карта, Libre-факты и достижения, подарки, стена)
  for (const user of extras) {
    const isMe = user.id === state.me?.id;
    if (isMe) {
      await loadCard();
      if (cardSettings().inProfile !== false) body.append(h('div', { class: 'info-sec' }, 'Кошелёк'), h('div', { class: 'info-wallet' }, walletCard(cardSettings(), { onclick: openCardEditor })));
    }
    const lp = await libreProfile(user.id);
    if (!panel) return;
    const card = libreCard(user, lp);
    if (card) body.append(card);
    body.append(giftsSection(user.id));
    if (lp) {
      if (!isMe) window.libre.cloud.call('POST', '/v1/view/' + user.id).catch(() => {});
      const wall = h('div', { class: 'info-group info-wall' }, h('div', { class: 'info-sec-head' }, h('span', {}, 'Стена')));
      body.append(wall);
      wallBlock(user.id, isMe).then((w) => { if (panel) wall.append(w); }).catch(() => {});
    }
  }
  if (chat && !userId) body.append(await membersBlock(chat));
  if (chat) body.append(sharedMedia(chat));
  const dangers = actions.filter(([, , , danger]) => danger);
  if (dangers.length) body.append(h('div', { class: 'info-group' }, dangers.map(([ic, label, fn]) => h('button', { class: 'info-row click danger', onclick: fn }, icon(ic, 22), h('span', {}, label)))));
}

// номер дата-центра Telegram записан в идентификаторе аватарки (file_id): тип и DC — первые два числа
function dcOf(user) {
  const id = user?.profile_photo?.small?.remote?.id;
  if (!id) return 0;
  try {
    const raw = atob(id.replace(/-/g, '+').replace(/_/g, '/'));
    const b = [];
    for (let i = 0; i < raw.length && b.length < 8; i++) {
      const c = raw.charCodeAt(i);
      if (c) b.push(c); else { const n = raw.charCodeAt(++i); for (let k = 0; k < n; k++) b.push(0); }
    }
    const dc = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
    return dc >= 1 && dc <= 5 ? dc : 0;
  } catch { return 0; }
}
function birthdayIn({ day, month }) {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), month - 1, day);
  if (next < today) next = new Date(now.getFullYear() + 1, month - 1, day);
  const n = Math.round((next - today) / 86400000);
  return n === 0 ? ' · сегодня 🎂' : n <= 30 ? ` · через ${n} ${plural(n, 'день', 'дня', 'дней')}` : '';
}
// трек из профиля Telegram
function audioRow(a) {
  const name = [a.performer, a.title].filter(Boolean).join(' — ') || a.file_name || 'Трек';
  return h('button', { class: 'info-row click', onclick: () => player.play([{ chatId: 0, msgId: a.audio.id, file: a.audio, title: a.title || a.file_name || 'Трек', performer: a.performer || '', duration: a.duration, cover: a.album_cover_thumbnail?.file || null, mini: a.album_cover_minithumbnail || null }], 0) },
    icon('music', 22), h('div', {}, h('div', {}, name), h('div', { class: 'muted small' }, 'Музыка в профиле')));
}
async function channelRow(id) {
  const c = state.chats.get(id) || await td({ _: 'getChat', chat_id: id }).catch(() => null);
  if (!c) return null;
  return h('button', { class: 'info-row click', onclick: () => emit('open-chat', c.id) }, avatar(c, 36), h('div', {}, h('div', {}, c.title), h('div', { class: 'muted small' }, 'Личный канал')));
}

// баннер профиля Libre (PrizmaBanner): картинка или видео mp4 до 16 МБ, виден пользователям Libre
async function editBanner(uid) {
  if (!(await window.libre.get('ui.cloudConnected'))) { toast('Сначала подключите Libre Cloud (Настройки → Libre Cloud)', 'bad'); return; }
  const p = await libreProfile(uid);
  const r = await modal({ title: 'Баннер профиля', text: 'Картинка или видео mp4 до 16 МБ над вашим профилем. Его видят пользователи Libre на телефоне и ПК.', ok: 'Выбрать файл', fields: p?.banner?.url ? [{ name: 'del', label: 'Убрать текущий баннер', type: 'checkbox', value: false }] : [] });
  if (!r) return;
  try {
    if (r.del) {
      await window.libre.cloud.call('DELETE', '/v1/banner');
      toast('Баннер убран');
    } else {
      const files = await window.libre.pickFiles({ wallpaper: true });
      if (!files?.length) return;
      if (/\.(webm|mov)$/i.test(files[0])) { toast('Видео нужно в формате mp4', 'bad'); return; }
      toast('Загружаю баннер…');
      await window.libre.cloud.upload('PUT', '/v1/banner', files[0]);
      toast('Баннер обновлён');
    }
    forgetProfile(uid);
    show({ chatId: current?.chatId, userId: uid });
  } catch (e) {
    toast(e.status === 413 ? 'Файл больше 16 МБ' : e.status === 415 ? 'Нужна картинка или видео mp4' : 'Не удалось: ' + e.message, 'bad');
  }
}

function infoRow(label, value, onclick = null) {
  return h('div', { class: 'info-row' + (onclick ? ' click' : ''), onclick, title: onclick ? 'Щёлкните, чтобы скопировать' : null },
    h('div', { class: 'info-val' }, value), h('div', { class: 'info-label' }, label));
}

function copy(text) {
  navigator.clipboard.writeText(text).then(() => toast('Скопировано'));
}

function muteRow(chat) {
  const cb = h('input', { type: 'checkbox', checked: !isMuted(chat) });
  cb.addEventListener('change', async () => {
    try {
      await td({ _: 'setChatNotificationSettings', chat_id: chat.id, notification_settings: { ...chat.notification_settings, use_default_mute_for: false, mute_for: cb.checked ? 0 : 2147483647 } });
    } catch (e) { toast(e.message, 'bad'); cb.checked = !cb.checked; }
  });
  return h('label', { class: 'info-row switch-row' }, icon('bell', 22), h('div', { class: 'grow' }, 'Уведомления'), h('span', { class: 'switch' }, cb, h('span')));
}

async function membersBlock(chat) {
  const box = h('div', { class: 'info-group' });
  let members = [];
  let total = 0;
  try {
    if (chat.type._ === 'chatTypeBasicGroup') {
      const full = await td({ _: 'getBasicGroupFullInfo', basic_group_id: chat.type.basic_group_id });
      members = full.members;
      total = members.length;
    } else if (chat.type._ === 'chatTypeSupergroup' && !isChannel(chat)) {
      const r = await td({ _: 'getSupergroupMembers', supergroup_id: chat.type.supergroup_id, filter: null, offset: 0, limit: 50 });
      members = r.members;
      total = r.total_count;
    }
  } catch { /* участники скрыты админами */ }
  if (!members.length) return h('div');
  box.append(h('div', { class: 'info-sec' }, `${total} ${plural(total, 'участник', 'участника', 'участников')}`));
  const users = await Promise.all(members.map(async (m) => {
    if (m.member_id._ !== 'messageSenderUser') return null;
    const id = m.member_id.user_id;
    return state.users.get(id) || await td({ _: 'getUser', user_id: id }).catch(() => null);
  }));
  members.forEach((m, i) => {
    const u = users[i];
    if (!u) return;
    const role = m.status._ === 'chatMemberStatusCreator' ? 'владелец' : m.status._ === 'chatMemberStatusAdministrator' ? (m.status.custom_title || 'админ') : '';
    box.append(h('div', { class: 'info-row click member', onclick: () => emit('user-info', u.id) },
      avatar(u, 40), h('div', { class: 'grow' }, h('div', { class: 'm-name' }, userName(u), badges(u, null)), h('div', { class: 'muted small' }, lastSeen(u))),
      role ? h('span', { class: 'm-role' }, role) : null));
  });
  if (total > members.length) box.append(h('div', { class: 'muted small info-more' }, `и ещё ${total - members.length}`));
  return box;
}

const MEDIA_TABS = [
  ['searchMessagesFilterPhotoAndVideo', 'Медиа'],
  ['searchMessagesFilterDocument', 'Файлы'],
  ['searchMessagesFilterAudio', 'Музыка'],
  ['searchMessagesFilterUrl', 'Ссылки'],
  ['searchMessagesFilterVoiceNote', 'Голосовые'],
];

function sharedMedia(chat) {
  const tabs = h('div', { class: 'info-tabs' });
  const grid = h('div', { class: 'info-media' });
  let cur = MEDIA_TABS[0][0], dir = 0;
  const load = async () => {
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.f === cur));
    clear(grid).append(h('div', { class: 'muted small info-more' }, 'Загрузка…'));
    const f = cur;
    const r = await td({ _: 'searchChatMessages', chat_id: chat.id, topic_id: null, query: '', sender_id: null, from_message_id: 0, offset: 0, limit: 60, filter: { _: f } }).catch(() => null);
    if (f !== cur || !panel) return;
    clear(grid);
    grid.className = 'info-media ' + (f === 'searchMessagesFilterPhotoAndVideo' ? 'tiles' : 'list');
    const msgs = r?.messages || [];
    if (!msgs.length) { grid.append(h('div', { class: 'muted small info-more' }, 'Пока ничего нет')); return; }
    for (const m of msgs) grid.append(mediaItem(m, f, msgs));
    slideIn(grid, dir);
    dir = 0;
    more(f, msgs, r.next_from_message_id);
  };
  // остальное подгружается, когда докрутили до конца
  const more = (f, msgs, next) => {
    if (!next) return;
    const end = h('div', { class: 'info-end' });
    grid.append(end);
    new IntersectionObserver(async (es, io) => {
      if (!es.some((x) => x.isIntersecting)) return;
      io.disconnect();
      const r = await td({ _: 'searchChatMessages', chat_id: chat.id, topic_id: null, query: '', sender_id: null, from_message_id: next, offset: 0, limit: 60, filter: { _: f } }).catch(() => null);
      if (f !== cur || !end.isConnected) return;
      const fresh = (r?.messages || []).filter((m) => !msgs.some((x) => x.id === m.id));
      msgs.push(...fresh);
      end.replaceWith(...fresh.map((m) => mediaItem(m, f, msgs)));
      if (fresh.length) more(f, msgs, r.next_from_message_id);
    }, { rootMargin: '300px' }).observe(end);
  };
  tabs.append(...MEDIA_TABS.map(([f, label]) => h('button', { 'data-f': f, onclick: () => { if (cur === f) return; dir = MEDIA_TABS.findIndex((x) => x[0] === f) > MEDIA_TABS.findIndex((x) => x[0] === cur) ? 1 : -1; cur = f; load(); } }, label)));
  watchTabs(tabs, null, '::after');
  load();
  return h('div', { class: 'info-group' }, tabs, grid);
}

// строка с музыкой или голосовым: кнопка играет прямо отсюда, щелчок по строке открывает сообщение
function playRow(m, list, jump) {
  const music = m.content._ === 'messageAudio';
  const btn = h('span', { class: 'file-ic play-ic', role: 'button', title: 'Слушать' });
  const on2 = () => (music ? player.current?.chatId === m.chat_id && player.current?.msgId === m.id && player.playing : voice.is(m) && voice.playing);
  const draw = () => { if (btn.isConnected || !btn.firstChild) setIcon(btn, on2() ? 'pause' : 'play', 22); else { player.removeEventListener('state', draw); voice.removeEventListener('state', draw); } };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!music) { voice.toggle(m); return; }
    if (player.current?.chatId === m.chat_id && player.current?.msgId === m.id) { player.toggle(); return; }
    const q = list.filter((x) => x.content._ === 'messageAudio');
    player.play(q.map(trackFromMessage), q.indexOf(m));
  });
  draw();
  player.addEventListener('state', draw);
  voice.addEventListener('state', draw);
  const c = m.content, when = new Date(m.date * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  return h('button', { class: 'info-row click file-row', onclick: jump }, btn, h('div', { class: 'grow' },
    h('div', { class: 'f-title' }, music ? c.audio.title || c.audio.file_name || 'Без названия' : senderName(m.sender_id)),
    h('div', { class: 'muted small' }, (music ? [c.audio.performer, duration(c.audio.duration)] : [duration(c.voice_note.duration), when]).filter(Boolean).join(' · '))),
    !music && !c.is_listened ? h('i', { class: 'v-dot' }) : null);
}

function mediaItem(m, f, list) {
  const jump = () => { emit('jump-to-message', { chat_id: m.chat_id, id: m.id }); };
  const c = m.content;
  if (f === 'searchMessagesFilterPhotoAndVideo') {
    const tile = h('button', { class: 'tile', onclick: jump });
    let mini = null;
    let file = null;
    if (c._ === 'messagePhoto') {
      mini = c.photo.minithumbnail;
      const s = c.photo.sizes.filter((x) => x.photo);
      file = (s.find((x) => x.width >= 200) || s.at(-1))?.photo;
    } else if (c._ === 'messageVideo') {
      mini = c.video.minithumbnail;
      if (c.video.thumbnail?.format?._ !== 'thumbnailFormatMpeg4') file = c.video.thumbnail?.file;
      tile.append(h('span', { class: 'tile-dur' }, duration(c.video.duration)));
    }
    const src = minithumb(mini);
    if (src) tile.style.backgroundImage = `url(${src})`;
    if (file) download(file, 1).then((p) => { if (p) tile.style.backgroundImage = `url("${fileUrl(p)}")`; });
    return tile;
  }
  if (c._ === 'messageAudio' || c._ === 'messageVoiceNote') return playRow(m, list, jump);
  let title2 = preview(m);
  let sub = senderName(m.sender_id) + ' · ' + new Date(m.date * 1000).toLocaleDateString('ru-RU');
  let ic = 'attach';
  if (c._ === 'messageDocument') { title2 = c.document.file_name || 'Файл'; sub = size(c.document.document.size) + ' · ' + sub; }
  if (f === 'searchMessagesFilterUrl') {
    ic = 'link';
    const ft = c.text || c.caption;
    const url = ft?.entities?.find((e) => e.type._ === 'textEntityTypeTextUrl')?.type.url
      || (ft?.text.match(/https?:\/\/\S+|\b[\w-]+\.[a-z]{2,}\/\S*/i) || [])[0];
    if (url) title2 = url;
  }
  return h('button', { class: 'info-row click file-row', onclick: jump }, h('span', { class: 'file-ic' }, icon(ic, 20)), h('div', { class: 'grow' }, h('div', { class: 'f-title' }, title2), h('div', { class: 'muted small' }, sub)));
}

// ---------- действия ----------

async function clearHistory(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat) return;
  const priv = chat.type._ === 'chatTypePrivate' && privateUserId(chat) !== state.me?.id;
  const r = await modal({
    title: 'Очистить историю?',
    text: `Все сообщения в «${privateUserId(chat) === state.me?.id ? 'Избранное' : chat.title}» будут удалены. Это нельзя отменить.`,
    fields: priv ? [{ name: 'all', label: 'Также удалить для собеседника', type: 'checkbox', value: false }] : [],
    ok: 'Очистить', danger: true,
  });
  if (!r) return;
  try {
    await td({ _: 'deleteChatHistory', chat_id: chatId, remove_from_chat_list: false, revoke: priv ? !!r.all : false });
    emit('chat-cleared', chatId);
    toast('История очищена');
  } catch (e) { toast(e.message, 'bad'); }
}

async function deleteChat(chat) {
  const r = await modal({ title: 'Удалить чат?', text: `Чат с «${chat.title}» пропадёт из списка, а история — с этого аккаунта.`, fields: [{ name: 'all', label: 'Также удалить для собеседника', type: 'checkbox', value: false }], ok: 'Удалить', danger: true });
  if (!r) return;
  try {
    await td({ _: 'deleteChatHistory', chat_id: chat.id, remove_from_chat_list: true, revoke: !!r.all });
    close();
    document.body.classList.remove('has-chat');
    toast('Чат удалён');
  } catch (e) { toast(e.message, 'bad'); }
}

async function leave(chat) {
  if (!(await modal({ title: isChannel(chat) ? 'Покинуть канал?' : 'Покинуть группу?', text: `Вы выйдете из «${chat.title}».`, ok: 'Покинуть', danger: true }))) return;
  try {
    await td({ _: 'leaveChat', chat_id: chat.id });
    close();
    toast('Вы вышли');
  } catch (e) { toast(e.message, 'bad'); }
}

async function editChat(chat, full) {
  const r = await modal({ title: isChannel(chat) ? 'Канал' : 'Группа', fields: [
    { name: 't', label: 'Название', value: chat.title, max: 128 },
    { name: 'd', label: 'Описание', type: 'textarea', value: full?.description || '' },
  ], ok: 'Сохранить' });
  if (!r) return;
  try {
    if (r.t.trim() && r.t.trim() !== chat.title) await td({ _: 'setChatTitle', chat_id: chat.id, title: r.t.trim() });
    if ((full?.description || '') !== r.d) await td({ _: 'setChatDescription', chat_id: chat.id, description: r.d });
    toast('Сохранено');
    show({ chatId: chat.id });
  } catch (e) { toast(e.message, 'bad'); }
}
