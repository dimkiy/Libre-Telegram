// Ссылки Telegram открываются прямо в Libre, как в Telegram Desktop:
// @username, t.me/…, tg://…, приглашения в чаты, ссылки на сообщения, боты с /start, прокси, истории.
import { td, state, emit } from './state.js';
import { toast, modal } from './util.js';

const TG_RE = /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/|^tg:\/\//i;
export const isTgLink = (url) => TG_RE.test(String(url || ''));

async function openChat(chat, draft = '') {
  if (!chat) return;
  if (!state.chats.has(chat.id)) state.chats.set(chat.id, chat);
  emit('view', 'chats');
  emit('open-chat', chat.id);
  if (draft) setTimeout(() => { const i = document.getElementById('composer-input'); if (i && !i.value) { i.value = draft; i.dispatchEvent(new Event('input')); } }, 400);
}

export async function openUsername(username, { draft = '', start = null } = {}) {
  const name = String(username).replace(/^@/, '');
  const chat = await td({ _: 'searchPublicChat', username: name }).catch(() => null);
  if (!chat) { toast(`@${name} не найден`, 'bad'); return; }
  await openChat(chat, draft);
  if (start !== null) startBot(chat, start);
}

export function isBotChat(chat) {
  const uid = chat?.type?._ === 'chatTypePrivate' ? chat.type.user_id : 0;
  return uid && state.users.get(uid)?.type?._ === 'userTypeBot' ? uid : 0;
}

// /start с параметром (как кнопка «Запустить» в Telegram)
export async function startBot(chat, param = '') {
  const uid = isBotChat(chat);
  if (!uid) return;
  try {
    if (param) await td({ _: 'sendBotStartMessage', bot_user_id: uid, chat_id: chat.id, parameter: String(param).slice(0, 64) });
    else await td({ _: 'sendMessage', chat_id: chat.id, topic_id: null, reply_to: null, options: null, reply_markup: null, input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text: '/start', entities: [] }, link_preview_options: null, clear_draft: false } });
  } catch (e) { toast('Не удалось запустить бота: ' + e.message, 'bad'); }
}

export async function openTgLink(url) {
  const link = /^[a-z]+:/i.test(url) ? url : 'https://' + url;
  const t = await td({ _: 'getInternalLinkType', link }).catch(() => null);
  if (!t) { if (/^https?:/i.test(link)) window.libre.openLink(link); return; }
  switch (t._) {
    case 'internalLinkTypePublicChat': return openUsername(t.chat_username, { draft: t.draft_text });
    case 'internalLinkTypeBotStart': return openUsername(t.bot_username, { start: t.start_parameter || '' });
    case 'internalLinkTypeUserPhoneNumber': {
      const u = await td({ _: 'searchUserByPhoneNumber', phone_number: t.phone_number, only_local: false }).catch(() => null);
      if (!u) { toast('Пользователь не найден', 'bad'); return; }
      return openChat(await td({ _: 'createPrivateChat', user_id: u.id, force: false }), t.draft_text);
    }
    case 'internalLinkTypeMessage': {
      const info = await td({ _: 'getMessageLinkInfo', url: t.url }).catch(() => null);
      if (!info?.chat_id) { toast('Сообщение недоступно', 'bad'); return; }
      if (!state.chats.has(info.chat_id)) { const c = await td({ _: 'getChat', chat_id: info.chat_id }).catch(() => null); if (c) state.chats.set(c.id, c); }
      emit('view', 'chats');
      emit('open-chat', info.chat_id);
      if (info.message) setTimeout(() => emit('jump-to-message', { chat_id: info.chat_id, id: info.message.id }), 400);
      return;
    }
    case 'internalLinkTypeChatInvite': {
      const info = await td({ _: 'checkChatInviteLink', invite_link: t.invite_link }).catch((e) => { toast(e.message, 'bad'); return null; });
      if (!info) return;
      // уже состоите (или чат можно открыть без вступления) — просто открываем
      if (info.chat_id) { const c = state.chats.get(info.chat_id) || await td({ _: 'getChat', chat_id: info.chat_id }).catch(() => null); if (c) return openChat(c); }
      const ok = await modal({ title: info.title, text: `${info.member_count ? info.member_count + ' участников. ' : ''}${info.description || ''}\nВступить?`, ok: 'Вступить' });
      if (!ok) return;
      try { const r = await td({ _: 'joinChatByInviteLink', invite_link: t.invite_link }); if (r?.chat_id) openChat(await td({ _: 'getChat', chat_id: r.chat_id })); else toast('Заявка отправлена'); } catch (e) { toast(e.message, 'bad'); }
      return;
    }
    case 'internalLinkTypeStory': {
      const chat = await td({ _: 'searchPublicChat', username: t.story_poster_username }).catch(() => null);
      if (chat) { state.chats.set(chat.id, state.chats.get(chat.id) || chat); (await import('./stories.js')).openStoryOf(chat.id, t.story_id); }
      return;
    }
    case 'internalLinkTypeProxy': {
      const p = t.proxy;
      if (!(await modal({ title: 'Добавить прокси?', text: `${p.server}:${p.port}`, ok: 'Добавить и включить' }))) return;
      try { await td({ _: 'addProxy', proxy: p, enable: true, comment: '' }); toast('Прокси включён'); } catch (e) { toast(e.message, 'bad'); }
      return;
    }
    default:
      // мини-приложения, наборы стикеров и прочее — в браузере
      if (/^https?:/i.test(link)) window.libre.openLink(link);
      else toast('Эта ссылка открывается в официальном Telegram');
  }
}

// единая точка для всех ссылок в тексте
export function openAnyLink(url) {
  if (isTgLink(url)) return openTgLink(url);
  if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) return window.libre.openLink(url);
}
