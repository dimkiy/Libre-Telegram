// Уведомления о новых сообщениях — как NotificationsController в Telegram:
// учитывают «без звука» у чата и общие настройки для личных чатов, групп и каналов.
import { td, state, on, emit, senderName, preview, isChannel, privateUserId, download } from './state.js';
import { fileUrl, initials, gradientFor, toast } from './util.js';
import { isNight } from './look.js';

// звуки Telegram: входящее сообщение и отправка (res/raw/sound_in.wav и sound_out.wav)
const sounds = {};
let lastSound = 0;
export function playSound(kind = 'in') {
  const now = Date.now();
  if (kind === 'in' && now - lastSound < 700) return; // пачка сообщений — один звук
  if (kind === 'in') lastSound = now;
  try {
    const a = sounds[kind] || (sounds[kind] = new Audio(kind === 'out' ? 'sounds/outgoing.wav' : 'sounds/incoming.wav'));
    a.volume = Math.max(0, Math.min(1, (state.settings.soundVolume ?? 80) / 100));
    a.currentTime = 0;
    a.play().catch(() => {});
  } catch { /* без звука */ }
}

const scopes = { private: null, group: null, channel: null };
const shown = new Map(); // chatId -> [Notification]
let unreadTotal = -1;

export function initNotifications() {
  loadScopes();
  on('updateAuthorizationState', (u) => { if (u.authorization_state?._ === 'authorizationStateReady') loadScopes(); });
  on('updateScopeNotificationSettings', (u) => {
    const k = { notificationSettingsScopePrivateChats: 'private', notificationSettingsScopeGroupChats: 'group', notificationSettingsScopeChannelChats: 'channel' }[u.scope?._];
    if (k) scopes[k] = u.notification_settings;
  });
  on('updateNewMessage', ({ message }) => onMessage(message));
  // прочитали чат на другом устройстве или здесь — убираем его уведомления
  on('updateChatReadInbox', (u) => { if (!u.unread_count) closeFor(u.chat_id); });
  // как на иконке Telegram: считаются только сообщения из чатов со звуком
  on('updateUnreadMessageCount', (u) => { if (u.chat_list?._ === 'chatListMain' && u.unread_unmuted_count !== unreadTotal) setBadge(u.unread_unmuted_count); });
  window.libre.onFocus((f) => { if (f) window.libre.win.flash(false); });
  window.libre.onToast(onToastAction);
  // звук входящего в открытом чате и при отправке — как «Звуки в чате» в Telegram
  on('updateMessageSendSucceeded', () => { if (state.settings.chatSounds !== false && state.settings.notifySound) playSound('out'); });
}

async function onToastAction({ act, chatId, msgId, text }) {
  const chatIdNum = Number(chatId);
  if (!state.chats.has(chatIdNum)) return;
  if (act === 'open') emit('open-chat', chatIdNum);
  else if (act === 'read') {
    await td({ _: 'viewMessages', chat_id: chatIdNum, message_ids: [msgId].filter(Boolean), source: { _: 'messageSourceNotification' }, force_read: true, libre_force: true }).catch(() => {});
    closeFor(chatIdNum);
  } else if (act === 'reply' && text) {
    try {
      await td({ _: 'sendMessage', chat_id: chatIdNum, topic_id: null, reply_to: msgId ? { _: 'inputMessageReplyToMessage', message_id: msgId } : null, options: null, reply_markup: null,
        input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text, entities: [] }, link_preview_options: null, clear_draft: false } });
      if (!state.settings.invisibleRead) await td({ _: 'viewMessages', chat_id: chatIdNum, message_ids: [msgId].filter(Boolean), source: { _: 'messageSourceNotification' }, force_read: true }).catch(() => {});
    } catch (e) { toast('Не удалось ответить: ' + e.message, 'bad'); }
  }
}

// уведомление в стиле Telegram Desktop (своё окошко справа внизу) или системное — по настройке
export async function showNotice({ chat, title, body, msgId = 0, fromUser = null, canReply = false }) {
  const s = state.settings;
  if (s.notifyStyle === 'system') {
    const n = new Notification(title, { body, silent: !s.notifySound, tag: 'chat' + (chat?.id || 0) + ':' + msgId });
    n.onclick = () => { window.libre.win.show(); if (chat) emit('open-chat', chat.id); n.close(); };
    return n;
  }
  const who = s.streamer ? null : (fromUser && chat?.type?._ !== 'chatTypePrivate' ? chat : (fromUser || chat));
  let photo = '';
  const ph = who?.photo?.small || who?.profile_photo?.small;
  if (ph) { const p = await Promise.race([download(ph, 8), new Promise((r) => setTimeout(() => r(null), 1500))]); if (p) photo = fileUrl(p); }
  const id = 'n' + (chat?.id || 0) + '_' + (msgId || Date.now());
  await window.libre.win.toast({ id, chatId: chat?.id || 0, msgId, title, text: body, photo, initials: initials(who?.title ?? (who ? [who.first_name, who.last_name].filter(Boolean).join(' ') : 'Libre')),
    color: (gradientFor(who?.id || 0).match(/#[0-9a-f]{6}/i) || ['#5288c1'])[0], canReply: canReply && !s.streamer, light: !isNight() }).catch(() => {});
  if (s.notifySound) playSound('in');
  return { id, close: () => window.libre.win.toastRemove([id]).catch(() => {}) };
}

async function loadScopes() {
  for (const [k, scope] of [['private', 'notificationSettingsScopePrivateChats'], ['group', 'notificationSettingsScopeGroupChats'], ['channel', 'notificationSettingsScopeChannelChats']]) {
    try { scopes[k] = await td({ _: 'getScopeNotificationSettings', scope: { _: scope } }); } catch { /* до входа */ }
  }
}

export function scopeOf(chat) {
  if (!chat) return 'private';
  if (isChannel(chat)) return 'channel';
  return chat.type._ === 'chatTypePrivate' || chat.type._ === 'chatTypeSecret' ? 'private' : 'group';
}

export function scopeSettings() {
  return scopes;
}

export function isMuted(chat) {
  const ns = chat?.notification_settings;
  if (!ns) return false;
  const muteFor = ns.use_default_mute_for ? (scopes[scopeOf(chat)]?.mute_for || 0) : ns.mute_for;
  return muteFor > 0;
}

function onMessage(m) {
  const s = state.settings;
  if (!s.notify || m.is_outgoing || !state.me) return;
  if (Date.now() / 1000 - m.date > 120) return; // старые сообщения, догруженные после переподключения
  const chat = state.chats.get(m.chat_id);
  if (!chat) return;
  const scope = scopeOf(chat);
  if (scope === 'group' && !s.notifyGroups) return;
  if (scope === 'channel' && !s.notifyChannels) return;
  // упоминания и ответы на ваши сообщения приходят даже из заглушённых групп — как в Telegram
  const mentioned = m.contains_unread_mention;
  if (isMuted(chat) && !mentioned) return;
  const open = document.hasFocus() && window.__libreOpenChat === m.chat_id;
  if (open) { if (s.notifySound && s.chatSounds !== false) playSound('in'); return; }

  const isMe = privateUserId(chat) === state.me.id;
  const title = isMe ? 'Избранное' : chat.title;
  const who = scope === 'group' ? senderName(m.sender_id).split(' ')[0] + ': ' : '';
  const ns = chat.notification_settings;
  const previewOn = ns?.use_default_show_preview ? (scopes[scope]?.show_preview ?? true) : (ns?.show_preview ?? true);
  const body = s.streamer || !s.notifyPreview || !previewOn ? 'Новое сообщение' : (who + preview(m)).slice(0, 200);
  const fromUser = m.sender_id?._ === 'messageSenderUser' ? state.users.get(m.sender_id.user_id) : null;
  const canReply = !isChannel(chat) && chat.permissions?.can_send_basic_messages !== false;
  showNotice({ chat, title: s.streamer ? 'Libre' : title, body, msgId: m.id, fromUser, canReply }).then((n) => {
    if (!n) return;
    const list = shown.get(m.chat_id) || [];
    list.push(n);
    shown.set(m.chat_id, list.slice(-5));
  }).catch(() => { /* уведомления запрещены системой */ });
  if (s.notifyFlash) window.libre.win.flash(true);
}

function closeFor(chatId) {
  for (const n of shown.get(chatId) || []) n.close();
  shown.delete(chatId);
}

// Число непрочитанных на значке в панели задач (как счётчик на иконке в Android).
function setBadge(count) {
  unreadTotal = count;
  document.title = count ? `Libre (${count})` : 'Libre';
  const tb = document.querySelector('#titlebar span');
  if (tb) tb.textContent = document.title;
  if (!count) { window.libre.win.badge(0, null); return; }
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#FF4D6D';
  g.beginPath();
  g.arc(16, 16, 16, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `bold ${count > 99 ? 13 : count > 9 ? 17 : 20}px Roboto, Segoe UI, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(count > 99 ? '99+' : String(count), 16, 17);
  window.libre.win.badge(count, c.toDataURL('image/png'));
}
