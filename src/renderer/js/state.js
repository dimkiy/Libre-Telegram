// Общее состояние окна: пользователи, чаты, файлы и настройки Libre.

export const td = (req) => window.libre.td(req);

export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
// возвращает функцию отписки
export const on = (type, fn) => {
  const l = (e) => fn(e.detail);
  bus.addEventListener(type, l);
  return () => bus.removeEventListener(type, l);
};

export const state = {
  me: null,
  users: new Map(),
  chats: new Map(),
  files: new Map(),
  basicGroups: new Map(),
  supergroups: new Map(),
  options: {},
  settings: {},
  auth: null,
};

export async function loadSettings() {
  state.settings = (await window.libre.get('settings')) || {};
  document.documentElement.dataset.theme = state.settings.glass ? 'night' : state.settings.theme || 'night';
}

export async function setSetting(k, v) {
  state.settings[k] = v;
  await window.libre.set('settings.' + k, v);
  emit('settings', { k, v });
}

export function userName(u) {
  if (!u) return 'Удалённый аккаунт';
  return [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Удалённый аккаунт';
}

export function senderName(sender) {
  if (!sender) return '';
  if (sender._ === 'messageSenderUser') return userName(state.users.get(sender.user_id));
  return state.chats.get(sender.chat_id)?.title || '';
}

export function senderId(sender) {
  return sender?._ === 'messageSenderUser' ? sender.user_id : sender?.chat_id;
}

export async function getUser(id) {
  if (!state.users.has(id)) {
    try { state.users.set(id, await td({ _: 'getUser', user_id: id })); } catch { /* скрытый пользователь */ }
  }
  return state.users.get(id);
}

// Файлы: ожидающие загрузки получают ответ через updateFile.
const waiters = new Map();

export function putFile(f) {
  state.files.set(f.id, f);
  if (f.local?.is_downloading_completed) {
    for (const r of waiters.get(f.id) || []) r(f.local.path);
    waiters.delete(f.id);
  }
  emit('file', f);
}

export async function download(file, priority = 16) {
  if (!file) return null;
  const known = state.files.get(file.id) || file;
  if (known.local?.is_downloading_completed && known.local.path) return known.local.path;
  const p = new Promise((res) => {
    const list = waiters.get(file.id) || [];
    list.push(res);
    waiters.set(file.id, list);
  });
  td({ _: 'downloadFile', file_id: file.id, priority, offset: 0, limit: 0, synchronous: false })
    .then((f) => f && putFile(f))
    .catch(() => {});
  return p;
}

export function isOnline(u) {
  return u?.status?._ === 'userStatusOnline';
}

export function lastSeen(u) {
  const s = u?.status?._;
  if (!s) return '';
  if (u.type?._ === 'userTypeBot') return 'бот';
  if (s === 'userStatusOnline') return 'в сети';
  if (s === 'userStatusOffline') {
    const d = new Date(u.status.was_online * 1000);
    const today = new Date().toDateString() === d.toDateString();
    return 'был(а) ' + (today ? 'в ' : '') + d.toLocaleString('ru-RU', today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  if (s === 'userStatusRecently') return 'был(а) недавно';
  if (s === 'userStatusLastWeek') return 'был(а) на этой неделе';
  if (s === 'userStatusLastMonth') return 'был(а) в этом месяце';
  return 'был(а) давно';
}

export function handleUpdate(u) {
  switch (u._) {
    case 'updateUser': state.users.set(u.user.id, u.user); emit('user', u.user); break;
    case 'updateUserStatus': {
      const usr = state.users.get(u.user_id);
      if (usr) { usr.status = u.status; emit('user', usr); }
      break;
    }
    case 'updateBasicGroup': state.basicGroups.set(u.basic_group.id, u.basic_group); break;
    case 'updateSupergroup': state.supergroups.set(u.supergroup.id, u.supergroup); break;
    case 'updateFile': putFile(u.file); break;
    case 'updateOption': state.options[u.name] = u.value?.value; break;
    case 'updateNewChat': state.chats.set(u.chat.id, u.chat); emit('chat', u.chat); break;
    default: {
      if (u.chat_id !== undefined && u._.startsWith('updateChat')) {
        const chat = state.chats.get(u.chat_id);
        if (chat) {
          patchChat(chat, u);
          emit('chat', chat);
        }
      }
    }
  }
  emit(u._, u);
}

function patchChat(c, u) {
  switch (u._) {
    case 'updateChatTitle': c.title = u.title; break;
    case 'updateChatPhoto': c.photo = u.photo; break;
    case 'updateChatLastMessage': c.last_message = u.last_message; setPositions(c, u.positions); break;
    case 'updateChatPosition': setPositions(c, [u.position]); break;
    case 'updateChatReadInbox': c.last_read_inbox_message_id = u.last_read_inbox_message_id; c.unread_count = u.unread_count; break;
    case 'updateChatReadOutbox': c.last_read_outbox_message_id = u.last_read_outbox_message_id; break;
    case 'updateChatUnreadMentionCount': c.unread_mention_count = u.unread_mention_count; break;
    case 'updateChatNotificationSettings': c.notification_settings = u.notification_settings; break;
    case 'updateChatDraftMessage': c.draft_message = u.draft_message; setPositions(c, u.positions); break;
    case 'updateChatIsMarkedAsUnread': c.is_marked_as_unread = u.is_marked_as_unread; break;
    case 'updateChatAvailableReactions': c.available_reactions = u.available_reactions; break;
    case 'updateChatPermissions': c.permissions = u.permissions; break;
    case 'updateChatUnreadReactionCount': c.unread_reaction_count = u.unread_reaction_count; break;
    case 'updateChatEmojiStatus': c.emoji_status = u.emoji_status; break;
    case 'updateChatAction': break;
    default: break;
  }
}

function setPositions(c, positions) {
  if (!positions) return;
  c.positions = c.positions || [];
  for (const p of positions) {
    const i = c.positions.findIndex((x) => sameList(x.list, p.list));
    if (i >= 0) c.positions.splice(i, 1);
    if (p.order !== '0' && p.order !== 0) c.positions.push(p);
  }
}

export function sameList(a, b) {
  return a?._ === b?._ && (a?.chat_folder_id ?? 0) === (b?.chat_folder_id ?? 0);
}

export function chatOrder(chat, list) {
  const p = chat.positions?.find((x) => sameList(x.list, list));
  return p ? BigInt(p.order) : 0n;
}

export function chatPinned(chat, list) {
  return !!chat.positions?.find((x) => sameList(x.list, list))?.is_pinned;
}

export function privateUserId(chat) {
  return chat?.type?._ === 'chatTypePrivate' ? chat.type.user_id : 0;
}

export function isChannel(chat) {
  return chat?.type?._ === 'chatTypeSupergroup' && chat.type.is_channel;
}

// Короткое описание сообщения — для списка чатов и ответов.
function richPreviewText(rm) {
  const flat = (t) => !t ? '' : t._ === 'richTextPlain' ? t.text : t._ === 'richTexts' ? t.texts.map(flat).join('') : t.text ? flat(t.text) : t.alternative_text || '';
  for (const b of rm?.blocks || []) {
    const s = flat(b.text || b.title || b.header || b.subtitle).trim();
    if (s) return s;
    if (b._ === 'pageBlockPhoto') return '🖼 Фото';
    if (b._ === 'pageBlockVideo') return '🎬 Видео';
  }
  return 'Пост';
}

export function preview(msg) {
  if (!msg) return '';
  const c = msg.content;
  const cap = c.caption?.text ? ' ' + c.caption.text : '';
  switch (c._) {
    case 'messageText': return c.text.text;
    case 'messagePhoto': return '🖼 Фото' + cap;
    case 'messageVideo': return '🎬 Видео' + cap;
    case 'messageAnimation': return 'GIF' + cap;
    case 'messageAudio': return '🎵 ' + [c.audio.performer, c.audio.title].filter(Boolean).join(' — ') || c.audio.file_name;
    case 'messageVoiceNote': return '🎤 Голосовое' + cap;
    case 'messageVideoNote': return '⏺ Видеосообщение';
    case 'messageDocument': return '📄 ' + (c.document.file_name || 'Файл') + cap;
    case 'messageSticker': return (c.sticker.emoji || '') + ' Стикер';
    case 'messageContact': return '👤 Контакт';
    case 'messageLocation': return '📍 Геопозиция';
    case 'messagePoll': return '📊 ' + (c.poll.question?.text ?? c.poll.question);
    case 'messageCall': return '📞 Звонок';
    case 'messageChatAddMembers': return 'добавил(а) участников';
    case 'messageChatJoinByLink': return 'вступил(а) по ссылке';
    case 'messageChatDeleteMember': return 'покинул(а) чат';
    case 'messagePinMessage': return 'закрепил(а) сообщение';
    case 'messageChatChangeTitle': return 'изменил(а) название';
    case 'messageChatChangePhoto': return 'изменил(а) фото';
    case 'messageContactRegistered': return 'теперь в Telegram';
    case 'messageStory': return 'История';
    case 'messageRichMessage': return richPreviewText(c.message);
    case 'messagePaidMedia': return '⭐ Платный пост' + cap;
    case 'messageChecklist': return '☑ ' + (c.list.title?.text || 'Список задач');
    case 'messageGiveaway': return '🎉 Розыгрыш';
    case 'messageGiveawayWinners': return '🏆 Итоги розыгрыша';
    case 'messageGiftedStars': return '⭐ Звёзды в подарок';
    case 'messageGiftedPremium': return '💎 Premium в подарок';
    case 'messageInvoice': return '🧾 ' + (c.product_info?.title || 'Счёт');
    case 'messageGame': return '🎮 ' + (c.game?.title || 'Игра');
    case 'messageLiveLocation': return '📍 Трансляция геопозиции';
    case 'messageVenue': return '📍 ' + (c.venue?.title || 'Место');
    case 'messageDice': return c.emoji;
    case 'messageGift':
    case 'messageUpgradedGift': return '🎁 Подарок';
    default: return 'Сообщение';
  }
}
