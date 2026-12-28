// Поддельный TDLib для проверки интерфейса без аккаунта: LIBRE_MOCK=1 npm start.
const ME = 1;
const now = Math.floor(Date.now() / 1000);
const ft = (text, entities = []) => ({ _: 'formattedText', text, entities });
const file = (id, size = 1000) => ({ _: 'file', id, size, local: { path: '', is_downloading_completed: false }, remote: {} });

const users = [
  { _: 'user', id: ME, first_name: 'Тест', last_name: 'Libre', phone_number: '79000000000', status: { _: 'userStatusOnline', expires: now + 60 }, type: { _: 'userTypeRegular' }, usernames: { active_usernames: ['libre_test'] } },
  { _: 'user', id: 2, first_name: 'Аня', last_name: '', profile_accent_color_id: 5, status: { _: 'userStatusOnline', expires: now + 60 }, type: { _: 'userTypeRegular' }, is_mutual_contact: true },
  { _: 'user', id: 3, first_name: 'Борис', last_name: 'К.', status: { _: 'userStatusOffline', was_online: now - 3600 }, type: { _: 'userTypeRegular' } },
  { _: 'user', id: 4, first_name: 'Libre News', last_name: '', status: { _: 'userStatusRecently' }, type: { _: 'userTypeRegular' }, is_premium: true, verification_status: { _: 'verificationStatus', is_verified: true, is_scam: false, is_fake: false, bot_verification_icon_custom_emoji_id: '0' }, emoji_status: { _: 'emojiStatus', type: { _: 'emojiStatusTypeCustomEmoji', custom_emoji_id: '5368324170671202286' }, expiration_date: 0 } },
];

const pos = (order, list = 'chatListMain', pinned = false, folders = []) => [{ _: 'chatPosition', list: { _: list }, order: String(order), is_pinned: pinned }, ...folders.map((f) => ({ _: 'chatPosition', list: { _: 'chatListFolder', chat_folder_id: f }, order: String(order), is_pinned: false }))];
const chats = [
  { _: 'chat', id: 2, type: { _: 'chatTypePrivate', user_id: 2 }, title: 'Аня', positions: pos(900, 'chatListMain', true, [1]), unread_count: 2, last_read_outbox_message_id: 5, notification_settings: { mute_for: 0 }, permissions: { can_send_basic_messages: true } },
  { _: 'chat', id: ME, type: { _: 'chatTypePrivate', user_id: ME }, title: 'Тест Libre', positions: pos(800), unread_count: 0, notification_settings: { mute_for: 0 } },
  { _: 'chat', id: -1001, type: { _: 'chatTypeSupergroup', supergroup_id: 1001, is_channel: true }, title: 'Музыкальный канал', positions: pos(700), unread_count: 14, notification_settings: { mute_for: 2147483647 } },
  { _: 'chat', id: -1002, type: { _: 'chatTypeSupergroup', supergroup_id: 1002, is_channel: false }, title: 'Друзья', positions: pos(600, 'chatListMain', false, [1, 2]), unread_count: 0, notification_settings: { mute_for: 0 }, permissions: { can_send_basic_messages: true } },
  { _: 'chat', id: 4, type: { _: 'chatTypePrivate', user_id: 4 }, title: 'Libre News', positions: pos(650, 'chatListMain', false, [2]), unread_count: 0, notification_settings: { use_default_mute_for: true, mute_for: 0 }, permissions: { can_send_basic_messages: true } },
  { _: 'chat', id: -1005, type: { _: 'chatTypeSupergroup', supergroup_id: 1005, is_channel: false }, title: 'Libre Форум', positions: pos(150), unread_count: 3, last_read_inbox_message_id: 0, notification_settings: { mute_for: 0 }, permissions: { can_send_basic_messages: true } },
  { _: 'chat', id: -1003, type: { _: 'chatTypeSupergroup', supergroup_id: 1003, is_channel: false }, title: 'Обсуждение канала', positions: pos(100, 'chatListArchive'), unread_count: 0, notification_settings: { mute_for: 0 }, permissions: { can_send_basic_messages: true } },
  { _: 'chat', id: -1007, type: { _: 'chatTypeSupergroup', supergroup_id: 1007, is_channel: true }, title: 'Премиум-канал', positions: pos(120), unread_count: 0, notification_settings: { mute_for: 0 }, emoji_status: { _: 'emojiStatus', type: { _: 'emojiStatusTypeCustomEmoji', custom_emoji_id: '5001' }, expiration_date: 0 } },
  { _: 'chat', id: 3, type: { _: 'chatTypePrivate', user_id: 3 }, title: 'Борис К.', positions: pos(500, 'chatListArchive'), unread_count: 1, notification_settings: { mute_for: 0 } },
];

const msg = (chat_id, id, content, extra = {}) => ({
  _: 'message', id, chat_id, sender_id: { _: 'messageSenderUser', user_id: extra.out ? ME : (chat_id > 0 ? chat_id : 2) },
  is_outgoing: !!extra.out, date: now - (100 - id) * 300, edit_date: extra.edit || 0, content, ...extra.more,
});
const audio = (id, title, performer, dur) => ({ _: 'messageAudio', audio: { _: 'audio', title, performer, duration: dur, file_name: title + '.mp3', audio: file(500 + id, 4_500_000) }, caption: ft('') });

const history = {
  2: [
    msg(2, 1, { _: 'messageText', text: ft('Привет! Это **проверка** Libre для ПК', [{ _: 'textEntity', offset: 12, length: 13, type: { _: 'textEntityTypeBold' } }]) }),
    msg(2, 2, { _: 'messageText', text: ft('Смотри ссылку https://github.com/dimkiy/Libre-Telegram') }, { out: true }),
    msg(2, 3, { _: 'messageText', text: ft('Это сообщение сейчас будет удалено собеседником') }),
    msg(2, 4, { _: 'messageText', text: ft('Отредактированное сообщение') }, { edit: now - 100 }),
    msg(2, 5, audio(5, 'Ночной город', 'Libre Band', 214), { out: true }),
    msg(2, 6, { _: 'messageVoiceNote', voice_note: { duration: 12, waveform: 'AAAAEEIhMUJTZHWGl6i5ytvs/f4AAAAA', voice: file(600) }, caption: ft('') }),
    msg(2, 7, { _: 'messageDocument', document: { file_name: 'отчёт.pdf', document: file(601, 230_000) }, caption: ft('Документ') }),
    msg(2, 8, { _: 'messagePoll', poll: { question: ft('Пицца или суши?'), total_voter_count: 7, is_anonymous: true, options: [{ text: ft('Пицца'), vote_percentage: 71, is_chosen: true }, { text: ft('Суши'), vote_percentage: 29 }] } }),
    msg(2, 9, { _: 'messageText', text: ft('Ответ на первое') }, { out: true, more: { reply_to: { _: 'messageReplyToMessage', chat_id: 2, message_id: 1 } } }),
    msg(2, 10, { _: 'messageText', text: ft('Последнее сообщение') }, { more: { is_pinned: true, interaction_info: { _: 'messageInteractionInfo', view_count: 0, forward_count: 0, reactions: { _: 'messageReactions', are_tags: false, paid_reactors: [], can_get_added_reactions: true, reactions: [{ _: 'messageReaction', type: { _: 'reactionTypeEmoji', emoji: '❤' }, total_count: 2, is_chosen: true, recent_sender_ids: [] }, { _: 'messageReaction', type: { _: 'reactionTypeEmoji', emoji: '🔥' }, total_count: 1, is_chosen: false, recent_sender_ids: [] }] } } } }),
    msg(2, 11, { _: 'messageText', text: ft('🎄❄️') }),
    msg(2, 12, { _: 'messagePhoto', photo: { sizes: [{ _: 'photoSize', type: 'x', width: 800, height: 600, photo: file(700) }] }, caption: ft('') }, { more: { media_album_id: '77' } }),
    msg(2, 13, { _: 'messagePhoto', photo: { sizes: [{ _: 'photoSize', type: 'x', width: 600, height: 800, photo: file(701) }] }, caption: ft('Альбом из двух фото') }, { more: { media_album_id: '77' } }),
    msg(2, 14, { _: 'messageText', text: ft('Код: npm run dist и блок\nconst a = 1;', [{ _: 'textEntity', offset: 5, length: 12, type: { _: 'textEntityTypeCode' } }, { _: 'textEntity', offset: 25, length: 12, type: { _: 'textEntityTypePreCode', language: 'js' } }]) }, { out: true }),
    msg(2, 15, { _: 'messageText', text: ft('Посчитать 2+2*2 или открыть сайт?') }, { more: { reply_markup: { _: 'replyMarkupInlineKeyboard', rows: [[{ _: 'inlineKeyboardButton', text: 'Посчитать', type: { _: 'inlineKeyboardButtonTypeCallback', data: 'Y2FsYw==' } }, { _: 'inlineKeyboardButton', text: 'Сайт', type: { _: 'inlineKeyboardButtonTypeUrl', url: 'https://github.com/dimkiy/Libre-Telegram' } }]] } } }),
  ],
  4: [msg(4, 1, { _: 'messageText', text: ft('Подтверждённый канал Libre ✅ со статусом') })],
  [-1001]: [10, 11, 12, 13].map((i) => msg(-1001, i, audio(i, ['Утро', 'Дорога', 'Гроза', 'Финал'][i - 10], 'Канал', 180 + i))),
};
// «богатый» пост и пост с @упоминаниями и ссылкой t.me (0.6.1)
history[-1001].unshift(
  msg(-1001, 8, { _: 'messageRichMessage', message: { _: 'richMessage', is_rtl: false, is_full: true, blocks: [
    { _: 'pageBlockTitle', title: { _: 'richTextPlain', text: 'Большое обновление' } },
    { _: 'pageBlockParagraph', text: { _: 'richTexts', texts: [{ _: 'richTextPlain', text: 'Теперь есть ' }, { _: 'richTextBold', text: { _: 'richTextPlain', text: 'истории' } }, { _: 'richTextPlain', text: ' и лента.' }] } },
    { _: 'pageBlockList', items: [{ _: 'pageBlockListItem', label: '•', blocks: [{ _: 'pageBlockParagraph', text: { _: 'richTextPlain', text: 'Пункт один' } }], has_checkbox: false, is_checked: false, value: 0, type: '' }] },
  ] } }, { more: { is_channel_post: true } }),
  msg(-1001, 9, { _: 'messageText', text: ft('@libre_forums – официальный форум. Бот: https://t.me/LibreGram_bot?start=hello', [
    { _: 'textEntity', offset: 0, length: 13, type: { _: 'textEntityTypeMention' } },
    { _: 'textEntity', offset: 41, length: 37, type: { _: 'textEntityTypeUrl' } }]) }, { more: { is_channel_post: true } }),
);
// премиум-эмодзи: .tgs, .webm, перекрашиваемый; пост с текстом и пост только из эмодзи (крупно)
const ceText = (text, list) => ({ _: 'formattedText', text, entities: list.map(([e, id]) => ({ _: 'textEntity', offset: text.indexOf(e), length: e.length, type: { _: 'textEntityTypeCustomEmoji', custom_emoji_id: id } })) });
history[-1007] = [
  msg(-1007, 1, { _: 'messageText', text: ceText('Новый набор 🔥 уже здесь 😎 и ⭐', [['🔥', '5001'], ['😎', '5002'], ['⭐', '5003']]) }, { more: { is_channel_post: true } }),
  msg(-1007, 2, { _: 'messageText', text: ceText('🔥😎', [['🔥', '5001'], ['😎', '5002']]) }, { more: { is_channel_post: true } }),
];
// пост канала с комментариями (обсуждение в группе -1003, ветка 50)
history[-1001].push(msg(-1001, 14, { _: 'messageText', text: ft('Новый альбом уже на канале! Пишите в комментариях, какой трек лучший 🎶') }, { more: {
  is_channel_post: true, interaction_info: { _: 'messageInteractionInfo', view_count: 2400, forward_count: 3,
    reply_info: { _: 'messageReplyInfo', reply_count: 2, recent_replier_ids: [{ _: 'messageSenderUser', user_id: 2 }, { _: 'messageSenderUser', user_id: 3 }], last_read_inbox_message_id: 0, last_read_outbox_message_id: 0, last_message_id: 52 } } } }));
const thread = (id, uid, text, extra = {}) => ({ ...msg(-1003, id, { _: 'messageText', text: ft(text) }, { more: { sender_id: { _: 'messageSenderUser', user_id: uid }, topic_id: { _: 'messageTopicThread', message_thread_id: 50 }, ...extra } }) });
// форум с ветками
const fmsg = (id, tid, uid, text) => msg(-1005, id, { _: 'messageText', text: ft(text) }, { more: { sender_id: { _: 'messageSenderUser', user_id: uid }, topic_id: { _: 'messageTopicForum', forum_topic_id: tid } } });
history[-1005] = [fmsg(61, 1, 2, 'Добро пожаловать в форум Libre!'), fmsg(62, 2, 3, 'Нашёл баг: фон пропадает после перезапуска'), fmsg(63, 2, 2, 'Уже исправлено в 0.5'), fmsg(64, 3, 3, 'Идея: кошелёк с картой')];
const TOPICS = [[1, 'Общее', 0x6fb9f0, true], [2, 'Баги', 0xff93b2, false], [3, 'Идеи', 0xffd67e, false]];
const forumTopic = ([id, name, color, general]) => {
  const list = history[-1005].filter((m) => m.topic_id.forum_topic_id === id);
  return { _: 'forumTopic', info: { _: 'forumTopicInfo', chat_id: -1005, forum_topic_id: id, name, icon: { _: 'forumTopicIcon', color, custom_emoji_id: '0' }, creation_date: now - 9000, creator_id: { _: 'messageSenderUser', user_id: 2 }, is_general: general, is_outgoing: false, is_closed: false, is_hidden: false, is_name_implicit: false },
    last_message: list.at(-1) || null, order: String(100 - id), is_pinned: id === 2, unread_count: id === 2 ? 2 : id === 3 ? 1 : 0, last_read_inbox_message_id: id === 2 ? 61 : 0, last_read_outbox_message_id: 0, unread_mention_count: 0, unread_reaction_count: 0, unread_poll_vote_count: 0, notification_settings: { mute_for: 0 }, draft_message: null };
};
history[-1003] = [thread(51, 2, 'Третий трек — огонь 🔥'), thread(52, 3, 'Согласен, «Гроза» лучшая', { reply_to: { _: 'messageReplyToMessage', chat_id: -1003, message_id: 51 } })];
// подарок Telegram в переписке
history[4].push(msg(4, 2, { _: 'messageGift', gift: { _: 'gift', id: '5170145012310081615', star_count: 15, sticker: null, background: { _: 'giftBackground', center_color: 0x6A5BFF, edge_color: 0x3CC8FF, text_color: 0xFFFFFF } }, text: ft('С праздником!') }));
history[-1002] = [msg(-1002, 1, { _: 'messageChatAddMembers', member_user_ids: [3] }), msg(-1002, 2, { _: 'messageText', text: ft('Всем привет') }, { more: { sender_id: { _: 'messageSenderUser', user_id: 3 } } })];
// пересланный пост канала (щелчок по «Переслано от» открывает канал)
history[-1002].push(msg(-1002, 90, { _: 'messageText', text: ft('Смотрите, что вышло на канале') }, { more: { forward_info: { _: 'messageForwardInfo', origin: { _: 'messageOriginChannel', chat_id: -1001, message_id: 14, author_signature: '' }, date: now - 500, source: null, public_service_announcement_type: '' } } }));
for (const c of chats) c.last_message = (history[c.id] || []).at(-1);

const mockCe = (id) => ({ _: 'sticker', id: '8' + id, set_id: '88', width: 100, height: 100, emoji: { 5001: '🔥', 5002: '😎', 5003: '⭐' }[id] || '✨',
  format: { _: Number(id) % 3 === 1 ? 'stickerFormatTgs' : Number(id) % 3 === 2 ? 'stickerFormatWebm' : 'stickerFormatWebp' },
  full_type: { _: 'stickerFullTypeCustomEmoji', custom_emoji_id: String(id), needs_repainting: Number(id) % 3 === 0 }, thumbnail: null, sticker: { ...file(8000 + Number(id) % 1000), remote: { id: 'ce' + id } } });
const mockSticker = (i) => ({ _: 'sticker', id: String(9000 + i), set_id: '77', width: 512, height: 512, emoji: ['😺', '😸', '😹'][i - 1] || '😺', format: { _: 'stickerFormatWebp' }, full_type: { _: 'stickerFullTypeRegular', premium_animation: null }, thumbnail: null, sticker: { ...file(9000 + i), remote: { id: 'rs' + i } } });
const mockGif = (i) => ({ _: 'animation', duration: 3, width: 320, height: 180 + i * 10, file_name: 'g.mp4', mime_type: 'video/mp4', has_stickers: false, minithumbnail: null, thumbnail: null, animation: { ...file(9500 + i), remote: { id: 'rg' + i } } });
const mockState = { drafts: {}, folders: {}, folderList: [] };
global.__libreMockState = mockState;

// как настоящий TDLib: прокси переживают перезапуск, а связь появляется только после него
const mockProxies = [];
let mockStarts = 0;

function createMock(sendUpdate) {
  mockStarts++;
  mockState.supergroups = [];
  const onUpdate = (u) => { if (u._ === 'updateSupergroup') mockState.supergroups.push(u.supergroup); sendUpdate(u); };
  let nextId = 100;
  const emit = (u) => setTimeout(() => onUpdate(u), 0);
  setTimeout(() => {
    for (const u of users) onUpdate({ _: 'updateUser', user: u });
    onUpdate({ _: 'updateSupergroup', supergroup: { id: 1001, member_count: 1520, status: { _: 'chatMemberStatusMember' } } });
    onUpdate({ _: 'updateSupergroup', supergroup: { id: 1002, member_count: 4, status: { _: 'chatMemberStatusMember' } } });
    for (const c of chats) onUpdate({ _: 'updateNewChat', chat: c });
    onUpdate({ _: 'updateSupergroup', supergroup: { id: 1005, member_count: 120, is_forum: true, status: { _: 'chatMemberStatusMember' } } });
    onUpdate({ _: 'updateOwnedStarCount', star_amount: { _: 'starAmount', star_count: 1250, nanostar_count: 0 } });
    onUpdate({ _: 'updateChatActiveStories', active_stories: { _: 'chatActiveStories', chat_id: 2, list: { _: 'storyListMain' }, order: '100', can_be_archived: true, max_read_story_id: 0, stories: [{ _: 'storyInfo', story_id: 1, date: Math.floor(Date.now() / 1000) - 3600, is_for_close_friends: false, is_live: false }, { _: 'storyInfo', story_id: 2, date: Math.floor(Date.now() / 1000) - 600, is_for_close_friends: false, is_live: false }] } });
    onUpdate({ _: 'updateSupergroup', supergroup: { id: 1007, member_count: 900, status: { _: 'chatMemberStatusMember' } } });
    onUpdate({ _: 'updateSupergroup', supergroup: { id: 1003, member_count: 40, status: { _: 'chatMemberStatusMember' } } });
    onUpdate({ _: 'updateProfileAccentColors', colors: [{ _: 'profileAccentColor', id: 5, light_theme_colors: { palette_colors: [0x3d6fb5], background_colors: [0x6fa0e8, 0x8a5cff], story_colors: [] }, dark_theme_colors: { palette_colors: [0x3d6fb5], background_colors: [0x2f5aa8, 0x6a3fd0], story_colors: [] }, min_supergroup_chat_boost_level: 0, min_channel_chat_boost_level: 0 }], available_accent_color_ids: [5] });
    onUpdate({ _: 'updateChatFolders', chat_folders: mockState.folderList = [{ _: 'chatFolderInfo', id: 1, name: { _: 'chatFolderName', text: ft('Личные'), animate_custom_emoji: false }, icon: { _: 'chatFolderIcon', name: 'Private' }, color_id: -1 }, { _: 'chatFolderInfo', id: 2, name: { _: 'chatFolderName', text: ft('Новости'), animate_custom_emoji: false }, icon: { _: 'chatFolderIcon', name: 'Channels' }, color_id: -1 }], main_chat_list_position: 0, are_tags_enabled: false });
    onUpdate({ _: 'updateUnreadChatCount', chat_list: { _: 'chatListFolder', chat_folder_id: 1 }, total_count: 2, unread_count: 1, unread_unmuted_count: 1, marked_as_unread_count: 0, marked_as_unread_unmuted_count: 0 });
    onUpdate({ _: 'updateUnreadMessageCount', chat_list: { _: 'chatListMain' }, unread_count: 17, unread_unmuted_count: 3 });
    onUpdate({ _: 'updateAuthorizationState', authorization_state: authMock ? { _: 'authorizationStateWaitPhoneNumber' } : { _: 'authorizationStateReady' } });
  }, 300);
  // LIBRE_MOCK_AUTH=1 — пройти все шаги входа: номер → код 12345 → пароль «pass».
  const authMock = !!process.env.LIBRE_MOCK_AUTH;
  // LIBRE_MOCK_OFFLINE=1 — Telegram недоступен: запрос номера висит без ответа, пока не включат прокси
  // (LIBRE_MOCK_OFFLINE=vpn — связь появится сама ко второму запуску движка)
  const offline = !!process.env.LIBRE_MOCK_OFFLINE && !mockProxies.length && !(process.env.LIBRE_MOCK_OFFLINE === 'vpn' && mockStarts > 1);
  const proxies = mockProxies;
  const hanging = [];
  setTimeout(() => emit({ _: 'updateConnectionState', state: { _: offline ? 'connectionStateConnecting' : 'connectionStateReady' } }), 50);
  const auth = (st) => emit({ _: 'updateAuthorizationState', authorization_state: st });
  const fail = (m) => { throw Object.assign(new Error(m), { code: 400 }); };
  const COUNTRIES = [
    { _: 'countryInfo', country_code: 'RU', name: 'Russia', english_name: 'Russia', flag_emoji: '🇷🇺', is_hidden: false, calling_codes: ['7'] },
    { _: 'countryInfo', country_code: 'KZ', name: 'Kazakhstan', english_name: 'Kazakhstan', flag_emoji: '🇰🇿', is_hidden: false, calling_codes: ['7'] },
    { _: 'countryInfo', country_code: 'UA', name: 'Ukraine', english_name: 'Ukraine', flag_emoji: '🇺🇦', is_hidden: false, calling_codes: ['380'] },
    { _: 'countryInfo', country_code: 'BY', name: 'Belarus', english_name: 'Belarus', flag_emoji: '🇧🇾', is_hidden: false, calling_codes: ['375'] },
    { _: 'countryInfo', country_code: 'US', name: 'USA', english_name: 'USA', flag_emoji: '🇺🇸', is_hidden: false, calling_codes: ['1'] },
  ];
  const tl = process.env.LIBRE_TL ? require('./tlcheck').createChecker(process.env.LIBRE_TL) : null;
  return {
    async invoke(req) {
      if (tl) {
        const errs = tl(req);
        if (errs.length) {
          console.error('[tl] ' + errs.join('; '));
          throw new Error(errs[0]);
        }
      }
      switch (req._) {
        case 'getCountries': return { _: 'countries', countries: COUNTRIES };
        case 'getCountryCode': return { _: 'text', text: 'RU' };
        case 'getPhoneNumberInfo': {
          const d = req.phone_number_prefix.replace(/\D/g, '');
          const c = COUNTRIES.find((x) => d.startsWith(x.calling_codes[0]));
          if (!c) return { _: 'phoneNumberInfo', country: null, country_calling_code: '', formatted_phone_number: d, is_anonymous: false };
          const rest = d.slice(c.calling_codes[0].length);
          const f = c.calling_codes[0] === '7' ? [rest.slice(0, 3), rest.slice(3, 6), rest.slice(6, 8), rest.slice(8, 10)].filter(Boolean).join(' ') : rest;
          return { _: 'phoneNumberInfo', country: c, country_calling_code: c.calling_codes[0], formatted_phone_number: f, is_anonymous: false };
        }
        case 'setAuthenticationPhoneNumber':
          if (offline) await new Promise((_, no) => hanging.push(no));
          if (req.phone_number.replace(/\D/g, '').length < 10) fail('PHONE_NUMBER_INVALID');
          auth({ _: 'authorizationStateWaitCode', code_info: { _: 'authenticationCodeInfo', phone_number: req.phone_number, type: { _: 'authenticationCodeTypeTelegramMessage', length: 5 }, next_type: { _: 'authenticationCodeTypeSms', length: 5 }, timeout: 5 } });
          return { _: 'ok' };
        case 'resendAuthenticationCode':
          auth({ _: 'authorizationStateWaitCode', code_info: { _: 'authenticationCodeInfo', phone_number: '+7 900 000 00 00', type: { _: 'authenticationCodeTypeSms', length: 5 }, next_type: null, timeout: 0 } });
          return { _: 'ok' };
        case 'checkAuthenticationCode':
          if (req.code !== '12345') fail('PHONE_CODE_INVALID');
          auth({ _: 'authorizationStateWaitPassword', password_hint: 'кот', has_recovery_email_address: true, has_passport_data: false, recovery_email_address_pattern: 'm***@gmail.com' });
          return { _: 'ok' };
        case 'checkAuthenticationPassword':
          if (req.password !== 'pass') fail('PASSWORD_HASH_INVALID');
          auth({ _: 'authorizationStateReady' });
          return { _: 'ok' };
        case 'requestAuthenticationPasswordRecovery': return { _: 'ok' };
        case 'checkAuthenticationPasswordRecoveryCode':
          if (req.recovery_code !== '777777') fail('CODE_INVALID');
          return { _: 'ok' };
        case 'recoverAuthenticationPassword':
          if (req.recovery_code !== '777777') fail('CODE_INVALID');
          auth({ _: 'authorizationStateReady' });
          return { _: 'ok' };
        case 'logOut':
          auth({ _: 'authorizationStateWaitPhoneNumber' });
          return { _: 'ok' };
        case 'requestQrCodeAuthentication':
          auth({ _: 'authorizationStateWaitOtherDeviceConfirmation', link: 'tg://login?token=bW9ja190b2tlbl9mb3JfbGlicmVfZGVza3RvcA' });
          return { _: 'ok' };
        case 'getMe': return users[0];
        case 'getCurrentState': return { _: 'updates', updates: [...users.map((user) => ({ _: 'updateUser', user })), ...mockState.supergroups.map((supergroup) => ({ _: 'updateSupergroup', supergroup })), ...chats.map((chat) => ({ _: 'updateNewChat', chat }))] };
        case 'getUser': return users.find((u) => u.id === req.user_id);
        case 'getChat': return chats.find((c) => c.id === req.chat_id);
        case 'getChats': return { _: 'chats', chat_ids: chats.filter((c) => c.positions.some((p) => p.list._ === req.chat_list._ && (p.list.chat_folder_id || 0) === (req.chat_list.chat_folder_id || 0))).map((c) => c.id) };
        case 'loadChats': throw Object.assign(new Error('Not Found'), { code: 404 });
        case 'getChatHistory': {
          const all = (history[req.chat_id] || []).slice().reverse();
          const from = req.from_message_id;
          return { _: 'messages', messages: from ? all.filter((m) => m.id < from) : all };
        }
        case 'getRepliedMessage': {
          const m = history[req.chat_id]?.find((x) => x.id === req.message_id);
          return history[req.chat_id]?.find((x) => x.id === m?.reply_to?.message_id);
        }
        case 'getMessage': return history[req.chat_id]?.find((x) => x.id === req.message_id);
        case 'getMessageProperties': return { _: 'messageProperties', can_be_edited: true, can_be_deleted_for_all_users: true, can_be_deleted_only_for_self: true };
        case 'searchMessages': return { _: 'foundMessages', messages: history[-1001].concat(history[2][4]), next_offset: '' };
        case 'searchChatMessages': {
          const want = { searchMessagesFilterAudio: ['messageAudio'], searchMessagesFilterPhotoAndVideo: ['messagePhoto', 'messageVideo'], searchMessagesFilterDocument: ['messageDocument'], searchMessagesFilterVoiceNote: ['messageVoiceNote'], searchMessagesFilterUrl: ['messageText'] }[req.filter?._];
          const q = (req.query || '').toLowerCase();
          const list = (history[req.chat_id] || []).filter((m) => (want ? want.includes(m.content._) && (req.filter._ !== 'searchMessagesFilterUrl' || /https?:/.test(m.content.text.text)) : !q || (m.content.text?.text || '').toLowerCase().includes(q)));
          return { _: 'foundChatMessages', total_count: list.length, messages: list.slice().reverse() };
        }
        case 'searchChats': return { _: 'chats', chat_ids: chats.filter((c) => c.title.toLowerCase().includes(req.query.toLowerCase())).map((c) => c.id) };
        case 'searchPublicChats': return { _: 'chats', chat_ids: [] };
        case 'parseMarkdown': return req.text;
        case 'getForumTopics': return { _: 'forumTopics', total_count: TOPICS.length, topics: TOPICS.map(forumTopic), next_offset_date: 0, next_offset_message_id: 0, next_offset_forum_topic_id: 0 };
        case 'getForumTopic': return forumTopic(TOPICS.find((t) => t[0] === req.forum_topic_id) || fail('Topic not found'));
        case 'getForumTopicHistory': {
          const all = history[-1005].filter((m) => m.topic_id?.forum_topic_id === req.forum_topic_id && (!req.from_message_id || m.id < req.from_message_id || req.offset < 0)).reverse();
          return { _: 'messages', total_count: all.length, messages: all };
        }
        case 'getStarTransactions': return { _: 'starTransactions', star_amount: { _: 'starAmount', star_count: 1250, nanostar_count: 0 }, next_offset: '', transactions: [
          { _: 'starTransaction', id: 't1', star_amount: { _: 'starAmount', star_count: 1000, nanostar_count: 0 }, is_refund: false, date: now - 86400, type: { _: 'starTransactionTypeFragmentDeposit' } },
          { _: 'starTransaction', id: 't2', star_amount: { _: 'starAmount', star_count: -50, nanostar_count: 0 }, is_refund: false, date: now - 3600, type: { _: 'starTransactionTypeGiftPurchase' } }] };
        case 'getTonTransactions': return { _: 'tonTransactions', gram_amount: 2500000000, next_offset: '', transactions: [] };
        case 'getMessageThread': {
          const post = history[req.chat_id]?.find((x) => x.id === req.message_id);
          if (!post?.interaction_info?.reply_info) fail('Message has no thread');
          return { _: 'messageThreadInfo', chat_id: -1003, message_thread_id: 50, reply_info: post.interaction_info.reply_info, unread_message_count: 0, messages: [post] };
        }
        case 'getMessageThreadHistory': {
          const list = (history[-1003] || []).filter((x) => x.topic_id?.message_thread_id === 50 && (!req.from_message_id || x.id <= req.from_message_id));
          // как настоящий TDLib: первая порция — только одно сообщение (то, что уже на диске)
          const lim = req.from_message_id ? req.limit : 1;
          return { _: 'messages', total_count: list.length, messages: list.slice(-lim).reverse() };
        }
        case 'getAvailableGifts': return { _: 'availableGifts', gifts: [
          ['5170145012310081615', 'Мишка', 15, 0xFF9A5A, 0xB15BFF], ['6028601630662853006', 'Ракета', 50, 0x34E0A1, 0x3FB6F0], ['5168103777563050263', 'Роза', 25, 0xFF6FD8, 0x8A5CFF],
        ].map(([id, title, stars, c, e]) => ({ _: 'availableGift', gift: { _: 'gift', id, star_count: stars, sticker: { _: 'sticker', id: String(BigInt(id) + 1n), emoji: '🎁', format: { _: 'stickerFormatTgs' }, sticker: file(900) }, background: { _: 'giftBackground', center_color: c, edge_color: e, text_color: 0xFFFFFF }, overall_limits: null }, resale_count: 0, min_resale_star_count: 0, title })) };
        case 'getReceivedGifts': return { _: 'receivedGifts', total_count: req.owner_id.user_id === 2 ? 1 : 0, next_offset: '', gifts: req.owner_id.user_id === 2 ? [
          { _: 'receivedGift', received_gift_id: '1', gift: { _: 'sentGiftUpgraded', gift: { _: 'upgradedGift', id: '9', title: 'Пламя', number: 742, model: { _: 'upgradedGiftModel', name: 'Синее', sticker: null }, backdrop: { _: 'upgradedGiftBackdrop', id: 1, name: 'Океан', colors: { _: 'upgradedGiftBackdropColors', center_color: 0x2E6BFF, edge_color: 0x23D5C9, symbol_color: 0xffffff, text_color: 0xffffff } } } } },
        ] : [] };
        case 'getUserFullInfo': return { _: 'userFullInfo', bio: ft(req.user_id === ME ? 'Пишу с Libre для ПК' : 'Люблю музыку 🎧'), group_in_common_count: req.user_id === 2 ? 1 : 0 };
        case 'getScopeNotificationSettings': return { _: 'scopeNotificationSettings', mute_for: req.scope._ === 'notificationSettingsScopeChannelChats' ? 2147483647 : 0, show_preview: true, sound_id: '0' };
        case 'setScopeNotificationSettings': return { _: 'ok' };
        case 'getChatPinnedMessage': { const m = (history[req.chat_id] || []).filter((x) => x.is_pinned).at(-1); if (!m) fail('Not Found'); return m; }
        case 'getCustomEmojiStickers': return { _: 'stickers', stickers: req.custom_emoji_ids.map((id) => mockCe(id)) };
        case 'getCallbackQueryAnswer': return { _: 'callbackQueryAnswer', text: '2+2*2 = 6', show_alert: false, url: '' };
        case 'getActiveSessions': return { _: 'sessions', inactive_session_ttl_days: 180, sessions: [
          { _: 'session', id: '1', is_current: true, application_name: 'Libre Desktop', application_version: '0.2.0', is_official_application: false, device_model: 'PC 64bit', platform: 'Windows', system_version: 'Windows 11', ip_address: '1.2.3.4', location: 'Москва', last_active_date: now },
          { _: 'session', id: '2', is_current: false, application_name: 'Libre', application_version: '12.1', is_official_application: false, device_model: 'Pixel 8', platform: 'Android', system_version: 'Android 15', ip_address: '5.6.7.8', location: 'Москва', last_active_date: now - 7200 }] };
        case 'getUserPrivacySettingRules': return { _: 'userPrivacySettingRules', rules: req.setting._ === 'userPrivacySettingShowPhoneNumber' ? [{ _: 'userPrivacySettingRuleRestrictAll' }] : req.setting._ === 'userPrivacySettingShowStatus' ? [{ _: 'userPrivacySettingRuleAllowContacts' }, { _: 'userPrivacySettingRuleRestrictAll' }] : [{ _: 'userPrivacySettingRuleAllowAll' }] };
        case 'getBlockedMessageSenders': return { _: 'messageSenders', total_count: 0, senders: [] };
        case 'getAccountTtl': return { _: 'accountTtl', days: 365 };
        case 'getStorageStatisticsFast': return { _: 'storageStatisticsFast', files_size: 52_428_800, file_count: 312, database_size: 8_388_608, language_pack_database_size: 0, log_size: 0 };
        case 'getSupergroupFullInfo': return { _: 'supergroupFullInfo', description: req.supergroup_id === 1001 ? 'Музыка каждый день' : 'Чат друзей', member_count: 4 };
        case 'getSupergroupMembers': return { _: 'chatMembers', total_count: 3, members: [1, 2, 3].map((id) => ({ _: 'chatMember', member_id: { _: 'messageSenderUser', user_id: id }, status: { _: id === 2 ? 'chatMemberStatusCreator' : 'chatMemberStatusMember' } })) };
        // для проверки уведомлений: входящее сообщение от собеседника
        case 'mockIncoming': {
          const m = msg(req.chat_id, nextId++, { _: 'messageText', text: ft(req.text) });
          m.date = Math.floor(Date.now() / 1000);
          (history[req.chat_id] ||= []).push(m);
          emit({ _: 'updateNewMessage', message: m });
          return m;
        }
        case 'downloadFile': return file(req.file_id);
        case 'sendMessage': {
          const ic = req.input_message_content;
          const m = msg(req.chat_id, nextId++, ic._ === 'inputMessageVoiceNote' ? { _: 'messageVoiceNote', is_listened: false, caption: ft(''), voice_note: { _: 'voiceNote', duration: ic.voice_note.duration, waveform: ic.voice_note.waveform, mime_type: 'audio/ogg', speech_recognition_result: null, voice: { ...file(700 + nextId), local: { path: ic.voice_note.voice_note.path, is_downloading_completed: true } } } } : ic._ === 'inputMessageSticker' ? { _: 'messageSticker', sticker: mockSticker(1), is_premium: false } : ic._ === 'inputMessageAnimation' ? { _: 'messageAnimation', animation: mockGif(1), caption: ft(''), show_caption_above_media: false, has_spoiler: false, is_animated: true } : ic._ === 'inputMessageText' ? { _: 'messageText', text: ic.text } : { _: 'messageText', text: ft('[файл]') }, { out: true, more: req.topic_id ? { topic_id: req.topic_id } : {} });
          m.date = Math.floor(Date.now() / 1000); if (req.topic_id) m.topic_id = req.topic_id;
          (history[req.chat_id] ||= []).push(m);
          emit({ _: 'updateNewMessage', message: m });
          return m;
        }
        case 'mockPush': (history[req.message.chat_id] ||= []).push(req.message); emit({ _: 'updateNewMessage', message: req.message }); return { _: 'ok' };
        case 'openMessageContent': setTimeout(() => emit({ _: 'updateMessageContentOpened', chat_id: req.chat_id, message_id: req.message_id }), 60); return { _: 'ok' };
        case 'recognizeSpeech': {
          const m = (history[req.chat_id] || []).find((x) => x.id === req.message_id), say = (r) => { m.content = { ...m.content, voice_note: { ...m.content.voice_note, speech_recognition_result: r } }; emit({ _: 'updateMessageContent', chat_id: req.chat_id, message_id: req.message_id, new_content: m.content }); };
          setTimeout(() => say({ _: 'speechRecognitionResultPending', partial_text: 'Привет, это' }), 200);
          setTimeout(() => say({ _: 'speechRecognitionResultText', text: 'Привет, это проверка голосового сообщения' }), 900);
          return { _: 'ok' };
        }
        case 'viewMessages': {
          const c = chats.find((x) => x.id === req.chat_id);
          if (c && req.message_ids.includes((history[c.id] || []).at(-1)?.id)) { c.unread_count = 0; setTimeout(() => emit({ _: 'updateChatReadInbox', chat_id: c.id, last_read_inbox_message_id: req.message_ids.at(-1), unread_count: 0 }), 150); }
          return { _: 'ok' };
        }
        case 'deleteMessages':
          emit({ _: 'updateDeleteMessages', chat_id: req.chat_id, message_ids: req.message_ids, is_permanent: true, from_cache: false });
          return { _: 'ok' };
        // для проверки антиудаления: собеседник удаляет сообщение
        case 'mockRemoteDelete':
          emit({ _: 'updateDeleteMessages', chat_id: req.chat_id, message_ids: req.message_ids, is_permanent: true, from_cache: false });
          return { _: 'ok' };
        case 'mockEdit':
          emit({ _: 'updateMessageContent', chat_id: req.chat_id, message_id: req.message_id, new_content: { _: 'messageText', text: ft(req.text) } });
          emit({ _: 'updateMessageEdited', chat_id: req.chat_id, message_id: req.message_id, edit_date: Math.floor(Date.now() / 1000) });
          return { _: 'ok' };
        case 'getStoryInteractions': return { _: 'storyInteractions', total_count: 2, total_forward_count: 0, total_reaction_count: 1, next_offset: '', interactions: [
          { _: 'storyInteraction', actor_id: { _: 'messageSenderUser', user_id: 2 }, interaction_date: Math.floor(Date.now() / 1000) - 120, block_list: null, type: { _: 'storyInteractionTypeView', chosen_reaction_type: { _: 'reactionTypeEmoji', emoji: '🔥' } } },
          { _: 'storyInteraction', actor_id: { _: 'messageSenderUser', user_id: 3 }, interaction_date: Math.floor(Date.now() / 1000) - 4000, block_list: null, type: { _: 'storyInteractionTypeView', chosen_reaction_type: null } }] };
        case 'getStory': if (req.story_poster_chat_id === ME) return { _: 'story', id: req.story_id, poster_chat_id: ME, poster_id: { _: 'messageSenderUser', user_id: ME }, date: Math.floor(Date.now() / 1000) - 300, can_be_replied: false, can_get_interactions: true, has_expired_viewers: false, interaction_info: { _: 'storyInteractionInfo', view_count: 2, forward_count: 0, reaction_count: 1, recent_viewer_user_ids: [2, 3] }, caption: ft('Моя история'), content: { _: 'storyContentPhoto', photo: { sizes: [{ _: 'photoSize', type: 'x', width: 800, height: 600, photo: file(700) }] } } };
          return { _: 'story', id: req.story_id, poster_chat_id: req.story_poster_chat_id, poster_id: { _: 'messageSenderUser', user_id: 2 }, date: Math.floor(Date.now() / 1000) - 600, can_be_replied: true, caption: ft(req.story_id === 1 ? 'Утро в городе ☀️' : ''), content: { _: 'storyContentPhoto', photo: { sizes: [{ _: 'photoSize', type: 'x', width: 800, height: 600, photo: file(700 + (req.story_id % 2)) }] } } };
        case 'searchChatMembers': return { _: 'chatMembers', total_count: 2, members: users.filter((u) => u.id !== ME && u.id < 4 && (!req.query || u.first_name.toLowerCase().startsWith(req.query.toLowerCase()))).map((u) => ({ _: 'chatMember', member_id: { _: 'messageSenderUser', user_id: u.id }, status: { _: 'chatMemberStatusMember' } })) };
        case 'searchPublicChat': { const c = chats.find((x) => x.id === (req.username === 'libre_forums' ? -1005 : 4)); return c; }
        case 'getInternalLinkType': {
          const m = /t\.me\/([A-Za-z0-9_]+)(?:\?start=(\w+))?/.exec(req.link);
          if (!m) fail('Not Found');
          return m[2] ? { _: 'internalLinkTypeBotStart', bot_username: m[1], start_parameter: m[2], autostart: false } : { _: 'internalLinkTypePublicChat', chat_username: m[1], draft_text: '', open_profile: false };
        }
        case 'getProxies': return { _: 'addedProxies', proxies };
        case 'addProxy': {
          const p = { _: 'addedProxy', id: proxies.length + 1, last_used_date: 0, is_enabled: true, comment: req.comment, proxy: req.proxy };
          proxies.push(p);
          return p;
        }
        case 'pingProxy': throw Object.assign(new Error('Connection refused'), { code: 400 });
        // стикеры, GIF, папки, черновики (0.6.2)
        case 'getInstalledStickerSets': if (req.sticker_type?._ === 'stickerTypeCustomEmoji') return { _: 'stickerSets', total_count: 1, sets: [{ _: 'stickerSetInfo', id: '88', title: 'Огненные', name: 'fire', thumbnail: null, is_installed: true, is_archived: false, is_official: false, sticker_type: { _: 'stickerTypeCustomEmoji' }, size: 3, covers: [] }] };
          return { _: 'stickerSets', total_count: 1, sets: [{ _: 'stickerSetInfo', id: '77', title: 'Котики', name: 'cats', thumbnail: null, is_installed: true, is_archived: false, is_official: false, sticker_type: { _: 'stickerTypeRegular' }, size: 3, covers: [mockSticker(1)] }] };
        case 'getStickerSet': if (String(req.set_id).startsWith('88')) return { _: 'stickerSet', id: '88', title: 'Огненные', name: 'fire', thumbnail: null, is_installed: true, is_archived: false, is_official: false, sticker_type: { _: 'stickerTypeCustomEmoji' }, needs_repainting: false, is_allowed_as_chat_emoji_status: true, is_viewed: true, stickers: ['5001', '5002', '5003'].map(mockCe), emojis: [] };
          return { _: 'stickerSet', id: req.set_id, title: 'Котики', name: 'cats', thumbnail: null, is_installed: req.set_id === '77', is_archived: false, is_official: false, sticker_type: { _: 'stickerTypeRegular' }, stickers: [1, 2, 3].map(mockSticker), emojis: [] };
        case 'searchEmojis': return { _: 'emojiKeywords', emoji_keywords: /кот|cat/i.test(req.text) ? ['😺', '🐱', '👋'].map((emoji) => ({ _: 'emojiKeyword', emoji, keyword: req.text })) : [] };
        case 'getTrendingStickerSets': return { _: 'trendingStickerSets', total_count: 45, is_premium: true, sets: Array.from({ length: Math.min(req.limit, Math.max(0, 45 - req.offset)) }, (_x, i) => ({ _: 'stickerSetInfo', id: '88' + (100 + req.offset + i), title: 'Каталог ' + (req.offset + i + 1), name: 'c' + i, is_installed: false, is_archived: false, sticker_type: { _: 'stickerTypeCustomEmoji' }, size: 3, covers: [] })) };
        case 'searchStickerSets': return { _: 'stickerSets', total_count: 1, sets: [{ _: 'stickerSetInfo', id: '88', title: 'Огненные', name: 'fire', is_installed: true, is_archived: false, sticker_type: req.sticker_type, size: 3, covers: [] }] };
        case 'changeStickerSet': mockState.setChanged = [req.set_id, req.is_installed]; return { _: 'ok' };
        case 'getRecentStickers': return { _: 'stickers', stickers: [mockSticker(2)] };
        case 'getFavoriteStickers': return { _: 'stickers', stickers: [mockSticker(3)] };
        case 'searchStickers': if (req.sticker_type?._ === 'stickerTypeCustomEmoji') return { _: 'stickers', stickers: ['5001', '5003'].map(mockCe) };
          return { _: 'stickers', stickers: [mockSticker(1), mockSticker(2)] };
        case 'getSavedAnimations': return { _: 'animations', animations: [mockGif(1), mockGif(2)] };
        case 'getInlineQueryResults': return { _: 'inlineQueryResults', inline_query_id: '555', button: null, next_offset: '', results: [1, 2, 3].map((i) => ({ _: 'inlineQueryResultAnimation', id: 'g' + i, animation: mockGif(10 + i), title: '' })) };
        case 'sendInlineQueryResultMessage': { const m = msg(req.chat_id, 500 + Math.floor(Math.random() * 1000), { _: 'messageAnimation', animation: mockGif(11), caption: ft('') }, { out: true }); if (req.topic_id) m.topic_id = req.topic_id; history[req.chat_id]?.push(m); onUpdate({ _: 'updateNewMessage', message: m }); return m; }
        case 'setChatDraftMessage': { mockState.drafts[req.chat_id] = req.draft_message?.content?.text?.text || ''; const c = chats.find((x) => x.id === req.chat_id); if (c) { c.draft_message = req.draft_message; onUpdate({ _: 'updateChatDraftMessage', chat_id: c.id, draft_message: req.draft_message, positions: c.positions }); } return { _: 'ok' }; }
        case 'getChatFolder': return mockState.folders[req.chat_folder_id] || fail('Folder not found');
        case 'createChatFolder': { const id = 3 + Object.keys(mockState.folders).length; mockState.folders[id] = req.folder; mockState.folderList.push({ _: 'chatFolderInfo', id, name: req.folder.name, icon: req.folder.icon || { _: 'chatFolderIcon', name: 'Custom' }, color_id: -1, is_shareable: false, has_my_invite_links: false }); onUpdate({ _: 'updateChatFolders', chat_folders: mockState.folderList, main_chat_list_position: 0, are_tags_enabled: false }); return mockState.folderList.at(-1); }
        case 'editChatFolder': { mockState.folders[req.chat_folder_id] = req.folder; const fi = mockState.folderList.find((f) => f.id === req.chat_folder_id); if (fi) fi.name = req.folder.name; onUpdate({ _: 'updateChatFolders', chat_folders: mockState.folderList, main_chat_list_position: 0, are_tags_enabled: false }); return fi; }
        case 'deleteChatFolder': { mockState.folderList = mockState.folderList.filter((f) => f.id !== req.chat_folder_id); onUpdate({ _: 'updateChatFolders', chat_folders: mockState.folderList, main_chat_list_position: 0, are_tags_enabled: false }); return { _: 'ok' }; }
        case 'reorderChatFolders': { mockState.folderList.sort((a, b) => req.chat_folder_ids.indexOf(a.id) - req.chat_folder_ids.indexOf(b.id)); onUpdate({ _: 'updateChatFolders', chat_folders: mockState.folderList, main_chat_list_position: 0, are_tags_enabled: false }); return { _: 'ok' }; }
        case 'getOption': if (req.name === 'animation_search_bot_username') return { _: 'optionValueString', value: 'gif' }; return req.name === 'unix_time' ? { _: 'optionValueInteger', value: String(Math.floor(Date.now() / 1000)) } : { _: 'optionValueEmpty' };
        case 'canSendGift': return { _: 'canSendGiftResultOk' };
        case 'getAnimatedEmoji': case 'getEmojiReaction': throw Object.assign(new Error('Not Found'), { code: 404 });
        default: return { _: 'ok' };
      }
    },
    on() { return this; },
    async close() {
      hanging.splice(0).forEach((no) => no(new Error('Request aborted')));
      if (authMock) onUpdate({ _: 'updateAuthorizationState', authorization_state: { _: 'authorizationStateClosed' } });
    },
  };
}

module.exports = { createMock };
