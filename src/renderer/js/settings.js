// Настройки как в Telegram: профиль сверху, меню разделов, внутри — подстраницы.
// Разделы Telegram (аккаунт, уведомления, конфиденциальность, устройства, данные, оформление, папки)
// и разделы Libre (порт PrizmaSettingsActivity: приватность Libre, архив, функции, музыка, история, облако).
import { h, clear, toast, modal, size, fileUrl } from './util.js';
import { td, state, setSetting, userName, loadSettings, on, emit, download, senderName, preview } from './state.js';
import { lockArchive, avatar, badges } from './chats.js';
import { icon } from './icons.js';
import { scopeSettings, showNotice, playSound } from './notify.js';
import { openWallpaperPicker, globalWall, PALETTE_NAMES, rangeRow } from './wallpaper.js';
import { openStore, myGifts, myWear, takeOffWear, reloadGifts } from './gifts.js';
import { LANGS } from './translate.js';
import { pageFolders } from './folders.js';
import { walletPage, starsText } from './wallet.js';
import { pagePlugins } from './plugins.js';
import { pageOptimize } from './optimize.js';
import { feat, glassOn } from './features.js';
import { slideIn } from './motion.js';
import { pageHelp } from './hints.js';
import { STYLES } from './livewall.js';
import { THEMES, ACCENTS, BUBBLES, FONTS, look, setLook, setTheme, DEFAULT_LOOK, APP_ICONS, applyAppIcon } from './look.js';

const $ = (id) => document.getElementById(id);
const stack = [];   // путь по подстраницам: [{title, render}]

// Разделы экрана «Libre» — те же, что в PrizmaSettingsActivity: [id, название, подпись, иконка, настройки]
const LIBRE_SECTIONS = [
  ['ghost', 'Режим призрака', 'Что о вас видят другие', 'lGhost', [
    ['hideOnline', 'Скрыть «в сети»', 'Другие не увидят, что вы онлайн, даже когда вы пишете'],
    ['alwaysOnline', 'Всегда в сети', 'Аккаунт показывается онлайн, пока открыт Libre'],
    ['invisibleRead', 'Невидимое чтение', 'Собеседник не увидит галочки, пока вы не нажмёте «Прочитать»'],
    ['anonForward', 'Пересылка без автора', 'По умолчанию пересылать копией, без «Переслано от»'],
    ['hideTyping', 'Скрыть «печатает…»', 'Не отправлять статус набора текста'],
  ]],
  ['guard', 'Защита', 'Архив, ссылки и экран', 'lShield', [
    ['archiveLock', 'PIN на архив', 'Чтобы открыть архив, нужно ввести PIN'],
    ['archiveHideNames', 'Скрывать названия в архиве', 'Вместо названий чатов — «Скрытый чат»'],
    ['cleanLinks', 'Чистые ссылки', 'Перед отправкой из ссылок убираются метки слежения (utm, fbclid, si…)'],
    ['streamer', 'Режим стримера', 'Скрывает номера телефонов и текст уведомлений — удобно при показе экрана'],
    ['screenBlur', 'Размытие от посторонних глаз', 'Окно размывается, когда вы переключаетесь на другое приложение'],
  ]],
  ['look', 'Оформление', 'Иконка, подарки и фон чатов', 'lLook', []],
  ['social', 'Профиль Libre', 'Сервер, стена, клан, копия', 'lPerson', []],
  ['music', 'Музыка', 'Плеер, плейлисты, эфир', 'lMusic', [
    ['lyricsOnline', 'Тексты песен из сети', 'Искать тексты на сервере Libre и lrclib.net'],
    ['musicStatus', 'Трек в «О себе»', 'Пока играет музыка, в описании профиля виден текущий трек'],
  ]],
  ['other', 'Прочее', 'Реклама, перевод и прокси', 'lMore', [
    ['hideAds', 'Скрыть рекламу в каналах', 'Спонсорские сообщения не загружаются'],
    ['inputCalc', 'Калькулятор в поле ввода', 'Наберите пример, например 1200*3+15% — над полем появится ответ'],
  ]],
  ['device', 'Данные на устройстве', 'Удалённые, история и метаданные', 'lDevice', [
    ['antiDelete', 'Антиудаление', 'Сообщения, которые удалил собеседник, остаются у вас с пометкой «удалено»'],
    ['keepHistory', 'История правок', 'Хранить прежние версии изменённых сообщений'],
    ['stripExif', 'Удалять геоданные из фото', 'Перед отправкой фото очищается от EXIF и геометок'],
  ]],
];
const LIBRE_HINTS = {
  ghost: 'Скрываете «онлайн» — вы тоже не видите, когда другие в сети. Так работает Telegram.',
  social: 'С сервером Libre другие пользователи Libre видят ваш баннер, стену, клан, NFT и открытый плейлист. Переписка на сервер не попадает.',
  music: 'Музыкальный статус выдаёт, что вы сейчас в сети, даже при скрытом «онлайн».',
};

export function initSettings() {
  on('user', (u) => { if (u.id === state.me?.id && !$('view-settings').hidden && !stack.length) renderSettings(); });
  on('settings-open', (page) => {
    const pages = { help: ['Помощь и проверка', pageHelp], plugins: ['Плагины', pagePlugins], optimize: ['Оптимизация', pageOptimize], account: ['Мой аккаунт', pageAccount], gifts: ['Подарки и NFT', pageGifts], premium: ['Возможности Premium', pagePremium], translate: ['Перевод', pageTranslate], wallet: ['Кошелёк', walletPage], look: ['Интерфейс', pageLook], cloud: ['Libre Cloud', pageCloud], proxy: ['Сеть и прокси', pageProxy] };
    const pg = pages[page];
    if (!pg) return;
    if (page !== keepStack) stack.length = 0;
    keepStack = '';
    open(pg[0], pg[1]);
  });
}
// перейти на страницу с возможностью вернуться «назад»
let keepStack = '';
export function openPage(page) { keepStack = page; emit('settings-open', page); }

// ---------- каркас страниц ----------

function setHead(title) {
  const head = document.querySelector('#view-settings .page-head');
  clear(head).append(...[
    stack.length ? h('button', { class: 'icon-btn', title: 'Назад', onclick: back }, icon('back'))
      : h('button', { class: 'icon-btn page-back', title: 'К чатам', onclick: () => { document.body.classList.remove('has-chat'); emit('view', 'chats'); } }, icon('back')),
    h('h1', {}, title)].filter(Boolean));
}

function open(title, render) {
  stack.push({ title, render });
  draw();
  slideIn($('settings-body').firstElementChild, 1);
}

function back() {
  stack.pop();
  draw();
  slideIn($('settings-body').firstElementChild, -1);
}

let drawSeq = 0;
async function draw() {
  drawSeq++;
  const top = stack.at(-1);
  const outer = clear($('settings-body'));
  outer.scrollTop = 0;
  // у каждой страницы свой контейнер: запоздавшая отрисовка прошлой страницы не попадёт в новую
  const box = h('div', { class: 'set-page' });
  outer.classList.toggle('wide', top?.render === pagePlugins);
  outer.append(box);
  if (!top) { setHead('Настройки'); return renderMain(box); }
  setHead(top.title);
  try {
    await top.render(box);
  } catch (e) {
    box.append(h('p', { class: 'muted' }, 'Не удалось загрузить: ' + e.message));
  }
}

export function renderSettings() {
  stack.length = 0;
  draw();
}

// append без «null» и с вложенными массивами
const appendAll = (box, ...items) => box.append(...items.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
const group = (...rows) => h('div', { class: 'set-group' }, rows.flat().filter(Boolean));
const title = (t) => h('h3', {}, t);
const hint = (t) => h('p', { class: 'muted small set-hint' }, t);

function menuRow(ic, label, value, onclick, cls = '') {
  return h('button', { class: 'set-row menu-row ' + cls, onclick },
    ic ? h('span', { class: 'menu-ic' }, icon(ic, 24)) : null,
    h('span', { class: 'menu-label' }, label),
    value !== undefined && value !== null ? h('span', { class: 'menu-value' }, value) : null,
    h('span', { class: 'menu-chev' }, icon('arrow', 20)));
}

// Строка главного экрана настроек (SettingsActivity.SettingCell): цветной значок 28×28, подпись, значение справа.
const TINT = { blue: ['#1ca5ed', '#1488e1'], deep: ['#4f85f6', '#3568e8'], alt: ['#1ca5ed', '#1387e1'], orange: ['#f09f1b', '#e18a11'], orangeDeep: ['#f28b31', '#e26314'], green: ['#55ca47', '#27b434'],
  red: ['#f45255', '#df3955'], cyan: ['#32c0ce', '#1d9cc6'], purple: ['#c46ef4', '#9f55df'], gray: ['#8699aa', '#6e8397'], premium: ['#b659ff', '#617cff'], stars: ['#efa612', '#e77512'] };
function cell(ic, tint, label, sub, value, onclick) {
  const [a, b] = TINT[tint];
  return h('button', { class: 'set-row menu-row cell' + (sub ? ' two' : ''), onclick },
    h('span', { class: 'cell-ic', style: { '--a': a, '--b': b } }, icon(ic, 24)),
    h('span', { class: 'cell-text' }, h('span', { class: 'menu-label' }, label), sub ? h('span', { class: 'cell-sub' }, sub) : null),
    value ? h('span', { class: 'cell-value' }, value) : null);
}

// Плитка экрана «Libre» (PrizmaSettingsActivity.navigation)
function tile(ic, label, sub, onclick) {
  return h('button', { class: 'libre-tile', onclick }, icon(ic, 30),
    h('span', { class: 'cell-text' }, h('span', { class: 'menu-label' }, label), h('span', { class: 'cell-sub' }, sub)), h('span', { class: 'tile-chev' }, '›'));
}

function toggleRow(label, sub, checked, onchange) {
  const cb = h('input', { type: 'checkbox', checked: !!checked });
  cb.addEventListener('change', () => onchange(cb.checked, cb));
  return h('label', { class: 'set-row' }, h('div', {}, h('div', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), h('span', { class: 'switch' }, cb, h('span')));
}

function settingToggle(k, label, sub, after) {
  return toggleRow(label, sub, state.settings[k], async (v) => { await setSetting(k, v); after?.(v); });
}

function selectRow(label, value, options, onchange) {
  const sel = h('select', {}, options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
  sel.addEventListener('change', () => onchange(sel.value));
  return h('label', { class: 'set-row' }, h('div', {}, label), sel);
}

let volT = 0;
const phone = (p) => (state.settings.streamer ? 'скрыт (режим стримера)' : p ? '+' + p : '');

// ---------- главная ----------

async function renderMain(box) {
  const me = state.me ? (state.users.get(state.me.id) || state.me) : null;
  const uname = me?.usernames?.active_usernames?.[0];
  box.append(
    h('div', { class: 'me-card tg-me', title: 'Мой профиль', onclick: () => emit('user-info', state.me.id) },
      avatar(me, 72),
      h('div', { class: 'me-mid' },
        h('h2', {}, userName(me), badges(me, null)),
        h('div', { class: 'muted' }, phone(me?.phone_number)),
        uname ? h('div', { class: 'muted' }, '@' + uname) : null),
      h('span', { class: 'menu-chev' }, icon('edit', 22))),
    group(
      cell('sAccount', 'blue', 'Мой аккаунт', 'Имя, о себе, имя пользователя', null, () => open('Мой аккаунт', pageAccount)),
      cell('sPrivacy', 'purple', 'Настройки Libre', 'Плеер, приватность, темы', null, () => open('Libre', pageLibre)),
      cell('sFeatures', 'deep', 'Плагины', 'Каталог функций, свои плагины и темы', null, () => open('Плагины', pagePlugins)),
      cell('sMusic', 'red', 'Моя музыка', null, null, () => emit('view', 'music'))),
    group(
      cell('sChat', 'orange', 'Оформление', 'Тема, фон, размер текста', null, () => open('Оформление', pageAppearance)),
      cell('brush', 'purple', 'Интерфейс', 'Акцент, шрифт, форма сообщений', null, () => open('Интерфейс', pageLook)),
      cell('sPrivacy', 'green', 'Конфиденциальность', 'Кто что видит, чёрный список', null, () => open('Конфиденциальность', pagePrivacy)),
      cell('sSounds', 'red', 'Уведомления и звуки', 'Звуки, вид и исключения', null, () => open('Уведомления и звуки', pageNotifications)),
      cell('sData', 'deep', 'Данные и память', 'Кэш, загрузка, оперативная память', null, () => open('Данные и память', pageStorage)),
      cell('sPower', 'green', 'Оптимизация', 'Нагрузка, профили, предел памяти', null, () => open('Оптимизация', pageOptimize)),
      cell('sFolders', 'alt', 'Папки с чатами', 'Чаты по темам', null, () => open('Папки с чатами', pageFolders)),
      cell('sDevices', 'cyan', 'Устройства', 'Активные сеансы', null, () => open('Устройства', pageSessions)),
      cell('sLanguage', 'purple', 'Перевод', 'Переводчик и язык', null, () => open('Перевод', pageTranslate))),
    group(
      cell('sPremium', 'premium', 'Возможности Premium', null, 'без Premium', () => open('Возможности Premium', pagePremium)),
      cell('sStars', 'stars', 'Кошелёк', null, '⭐ ' + starsText(), () => open('Кошелёк', walletPage)),
      cell('sGift', 'orangeDeep', 'Подарки и NFT', null, null, () => open('Подарки и NFT', pageGifts))),
    group(
      cell('sHistory', 'gray', 'История: удалённые и изменённые', null, null, () => open('История', pageHistory)),
      cell('link', 'blue', 'Синхронизация: Telegram и Libre Cloud', null, null, () => open('Синхронизация', pageCloud)),
      cell('download', 'green', 'Перенос с телефона', null, null, () => importFromPhone()),
      cell('sProxy', 'cyan', 'Сеть и прокси', null, null, () => open('Сеть и прокси', pageProxy))),
    group(
      cell('info', 'blue', 'Помощь и проверка', 'Что-то не так? Libre найдёт причину и исправит', null, () => open('Помощь и проверка', pageHelp)),
      cell('logout', 'red', 'Выйти', null, null, logout)));
  const seq = drawSeq;
  const info = await window.libre.info();
  if (seq !== drawSeq) return; // пока ждали, открыли другую страницу
  box.append(h('p', { class: 'muted small about' }, `Libre для ПК ${info.version} · TDLib · GPL v2. Неофициальный клиент Telegram.`));
}

async function logout() {
  if (!(await modal({ title: 'Выйти из аккаунта?', text: 'Libre на ПК забудет вход. Локальные плейлисты и настройки останутся.', ok: 'Выйти', danger: true }))) return;
  td({ _: 'logOut' }).catch((e) => toast(e.message, 'bad'));
}

// ---------- аккаунт ----------

async function pageAccount(box) {
  const me = state.users.get(state.me.id) || state.me;
  const full = await td({ _: 'getUserFullInfo', user_id: me.id }).catch(() => null);
  const uname = me.usernames?.editable_username || me.usernames?.active_usernames?.[0] || '';
  const av = avatar(me, 96);
  box.append(
    h('div', { class: 'acc-photo' }, av,
      h('button', { class: 'btn small', onclick: async () => {
        const files = await window.libre.pickFiles({ multi: false, images: true });
        if (!files?.[0]) return;
        try {
          await td({ _: 'setProfilePhoto', photo: { _: 'inputChatPhotoStatic', photo: { _: 'inputFileLocal', path: files[0] } }, is_public: false });
          toast('Фото обновлено — появится через пару секунд');
        } catch (e) { toast(e.message, 'bad'); }
      } }, 'Выбрать фото')),
    title('Профиль'),
    group(
      editRow('Имя', userName(me), async () => {
        const r = await modal({ title: 'Имя', fields: [{ name: 'f', label: 'Имя', value: me.first_name, max: 64 }, { name: 'l', label: 'Фамилия', value: me.last_name, max: 64 }], ok: 'Сохранить' });
        if (!r) return;
        if (!r.f.trim()) return toast('Имя не может быть пустым', 'bad');
        await save({ _: 'setName', first_name: r.f.trim(), last_name: r.l.trim() });
      }),
      editRow('Имя пользователя', uname ? '@' + uname : 'не задано', async () => {
        const r = await modal({ title: 'Имя пользователя', text: 'По нему вас можно найти в поиске. Латиница, цифры и _, от 5 символов. Пусто — убрать.', fields: [{ name: 'u', label: '@', value: uname, max: 32 }], ok: 'Сохранить' });
        if (!r) return;
        await save({ _: 'setUsername', username: r.u.trim().replace(/^@/, '') });
      }),
      editRow('О себе', full?.bio?.text || 'не заполнено', async () => {
        const max = state.options.bio_length_max || 70;
        const r = await modal({ title: 'О себе', text: `До ${max} символов. Видно всем, кому разрешено в «Конфиденциальности».`, fields: [{ name: 'b', label: 'О себе', type: 'textarea', value: full?.bio?.text || '' }], ok: 'Сохранить' });
        if (!r) return;
        if (r.b.length > max) return toast(`Слишком длинно: ${r.b.length} из ${max}`, 'bad');
        await save({ _: 'setBio', bio: r.b });
      }),
      h('div', { class: 'set-row' }, h('div', {}, 'Телефон'), h('div', { class: 'muted' }, phone(me.phone_number)))),
    hint('Номер телефона меняется в приложении на телефоне.'));
  async function save(req) {
    try {
      await td(req);
      toast('Сохранено');
      state.me = await td({ _: 'getMe' });
      state.users.set(state.me.id, state.me);
      draw();
    } catch (e) {
      toast(humanTdError(e.message), 'bad');
    }
  }
}

function editRow(label, value, onclick) {
  return h('button', { class: 'set-row menu-row', onclick }, h('span', { class: 'menu-label' }, label), h('span', { class: 'menu-value' }, value), h('span', { class: 'menu-chev' }, icon('chevR', 20)));
}

function humanTdError(m) {
  if (/USERNAME_OCCUPIED/.test(m)) return 'Это имя уже занято';
  if (/USERNAME_INVALID/.test(m)) return 'Недопустимое имя пользователя';
  if (/USERNAME_NOT_MODIFIED/.test(m)) return 'Имя не изменилось';
  if (/FLOOD_WAIT_(\d+)/.test(m)) return `Слишком часто. Подождите ${m.match(/FLOOD_WAIT_(\d+)/)[1]} с`;
  if (/ABOUT_TOO_LONG/.test(m)) return 'Слишком длинное описание';
  return m;
}

// ---------- уведомления ----------

const SCOPES = [['private', 'notificationSettingsScopePrivateChats', 'Личные чаты'], ['group', 'notificationSettingsScopeGroupChats', 'Группы'], ['channel', 'notificationSettingsScopeChannelChats', 'Каналы']];

async function pageNotifications(box) {
  const sc = scopeSettings();
  box.append(
    title('На этом компьютере'),
    group(
      settingToggle('notify', 'Показывать уведомления', 'Всплывающие окошки о новых сообщениях', () => draw()),
      state.settings.notify ? [
        selectRow('Вид уведомлений', state.settings.notifyStyle || 'libre', [['libre', 'Как в Telegram (справа внизу, с ответом)'], ['system', 'Системные уведомления Windows']], (v) => setSetting('notifyStyle', v)),
        settingToggle('notifyPreview', 'Текст сообщения', 'Показывать имя и текст в уведомлении'),
        settingToggle('notifySound', 'Звук', 'Звук нового сообщения из Telegram', () => draw()),
        state.settings.notifySound ? [
          settingToggle('chatSounds', 'Звуки в чате', 'Тихий звук при отправке и при новом сообщении в открытом чате'),
          rangeRow('Громкость', state.settings.soundVolume ?? 80, 0, 100, (v) => { state.settings.soundVolume = v; clearTimeout(volT); volT = setTimeout(() => { setSetting('soundVolume', v); playSound('out'); }, 250); }),
        ] : null,
        settingToggle('notifyFlash', 'Мигать кнопкой в панели задач', 'Когда окно Libre не в фокусе'),
        settingToggle('notifyGroups', 'Из групп', 'Уведомлять о сообщениях в группах'),
        settingToggle('notifyChannels', 'Из каналов', 'Уведомлять о новых постах в каналах'),
      ] : null,
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Проверить'), h('div', { class: 'muted small' }, 'Если уведомление не появилось — включите их для Libre в параметрах Windows')),
        h('button', { class: 'btn small', onclick: () => showNotice({ chat: null, title: 'Libre', body: 'Так выглядит уведомление о новом сообщении' }).catch((e) => toast(e.message, 'bad')) }, 'Показать'))),
    title('Для всего аккаунта (синхронизируется с телефоном)'),
    group(SCOPES.map(([k, scope, label]) => {
      const s = sc[k];
      if (!s) return h('div', { class: 'set-row' }, h('div', {}, label), h('span', { class: 'muted' }, '…'));
      return [
        toggleRow(label, s.mute_for > 0 ? 'Без звука' : 'Включены', s.mute_for === 0, async (v) => {
          try {
            await td({ _: 'setScopeNotificationSettings', scope: { _: scope }, notification_settings: { ...s, mute_for: v ? 0 : 2147483647 } });
            sc[k] = { ...s, mute_for: v ? 0 : 2147483647 };
            draw();
          } catch (e) { toast(e.message, 'bad'); }
        }),
      ];
    })),
    hint('Отдельный чат можно заглушить правой кнопкой по нему в списке чатов или в «Информации».'));
}

// ---------- конфиденциальность ----------

const PRIVACY = [
  ['userPrivacySettingShowPhoneNumber', 'Номер телефона'],
  ['userPrivacySettingShowStatus', 'Время захода'],
  ['userPrivacySettingShowProfilePhoto', 'Фотографии профиля'],
  ['userPrivacySettingShowBio', 'О себе'],
  ['userPrivacySettingShowBirthdate', 'Дата рождения'],
  ['userPrivacySettingShowLinkInForwardedMessages', 'Пересылка сообщений'],
  ['userPrivacySettingAllowCalls', 'Звонки'],
  ['userPrivacySettingAllowChatInvites', 'Приглашения в группы'],
  ['userPrivacySettingAllowPrivateVoiceAndVideoNoteMessages', 'Голосовые сообщения'],
];

function ruleLevel(rules) {
  const t = rules.map((r) => r._);
  if (t.includes('userPrivacySettingRuleAllowAll')) return 'all';
  if (t.includes('userPrivacySettingRuleAllowContacts')) return 'contacts';
  return 'nobody';
}
const LEVELS = [['all', 'Все'], ['contacts', 'Мои контакты'], ['nobody', 'Никто']];

async function pagePrivacy(box) {
  const rows = await Promise.all(PRIVACY.map(async ([setting, label]) => {
    const r = await td({ _: 'getUserPrivacySettingRules', setting: { _: setting } }).catch(() => null);
    if (!r) return null;
    const level = ruleLevel(r.rules);
    const exceptions = r.rules.filter((x) => /Users|ChatMembers/.test(x._));
    return selectRow(h('div', {}, label, exceptions.length ? h('div', { class: 'muted small' }, 'есть исключения — сохранятся') : null), level, LEVELS, async (v) => {
      const base = v === 'all' ? [{ _: 'userPrivacySettingRuleAllowAll' }] : v === 'contacts' ? [{ _: 'userPrivacySettingRuleAllowContacts' }, { _: 'userPrivacySettingRuleRestrictAll' }] : [{ _: 'userPrivacySettingRuleRestrictAll' }];
      // исключения (конкретные люди и чаты) идут перед общим правилом — иначе не сработают
      const rules = [...exceptions, ...base];
      try {
        await td({ _: 'setUserPrivacySettingRules', setting: { _: setting }, rules: { _: 'userPrivacySettingRules', rules } });
        toast('Сохранено');
      } catch (e) { toast(/PREMIUM/i.test(e.message) ? 'Эта настройка доступна только с Telegram Premium' : e.message, 'bad'); draw(); }
    });
  }));
  const blocked = await td({ _: 'getBlockedMessageSenders', block_list: { _: 'blockListMain' }, offset: 0, limit: 1 }).catch(() => ({ total_count: 0 }));
  const ttl = await td({ _: 'getAccountTtl' }).catch(() => null);
  appendAll(box,
    group(
      menuRow('close', 'Заблокированные', blocked.total_count ? String(blocked.total_count) : 'нет', () => open('Заблокированные', pageBlocked)),
      menuRow('devices', 'Устройства', null, () => open('Устройства', pageSessions))),
    title('Кто видит'),
    group(rows),
    hint('В Libre есть и свои настройки приватности — «Скрыть в сети», «Невидимое чтение» и другие: Настройки → Настройки Libre.'),
    ttl ? [title('Удаление аккаунта'), group(selectRow('Если я не захожу', ttl.days, ttlOptions(ttl.days), async (v) => {
      try { await td({ _: 'setAccountTtl', ttl: { _: 'accountTtl', days: Number(v) } }); toast('Сохранено'); } catch (e) { toast(e.message, 'bad'); }
    }))] : null);
}

async function pageBlocked(box) {
  const r = await td({ _: 'getBlockedMessageSenders', block_list: { _: 'blockListMain' }, offset: 0, limit: 100 });
  if (!r.senders.length) { box.append(hint('Список пуст. Заблокировать можно в «Информации» о чате.')); return; }
  const rows = await Promise.all(r.senders.map(async (s) => {
    const obj = s._ === 'messageSenderUser' ? (state.users.get(s.user_id) || await td({ _: 'getUser', user_id: s.user_id }).catch(() => null)) : state.chats.get(s.chat_id);
    return h('div', { class: 'set-row person-row' }, avatar(obj || { id: 1, first_name: '?' }, 40), h('div', { class: 'grow' }, senderName(s) || obj?.title || 'Удалённый аккаунт'),
      h('button', { class: 'btn small ghost', onclick: async () => {
        try { await td({ _: 'setMessageSenderBlockList', sender_id: s, block_list: null }); toast('Разблокирован'); draw(); } catch (e) { toast(e.message, 'bad'); }
      } }, 'Разблокировать'));
  }));
  box.append(group(rows));
}

function ttlOptions(cur) {
  const base = [[30, '1 месяц'], [90, '3 месяца'], [180, '6 месяцев'], [365, '1 год'], [548, '18 месяцев'], [730, '2 года']];
  if (!base.some(([d]) => d === cur)) base.push([cur, cur + ' дн.']);
  return base.sort((a, b) => a[0] - b[0]);
}

// ---------- устройства ----------

async function pageSessions(box) {
  const r = await td({ _: 'getActiveSessions' });
  const cur = r.sessions.find((s) => s.is_current);
  const others = r.sessions.filter((s) => !s.is_current);
  const row = (s) => h('div', { class: 'set-row session-row' },
    h('div', { class: 'sess-ic' }, icon('devices', 22)),
    h('div', { class: 'grow' },
      h('div', {}, h('b', {}, s.application_name + ' ' + s.application_version), s.is_official_application ? null : h('span', { class: 'muted small' }, ' · неофициальное')),
      h('div', { class: 'muted small' }, [s.device_model, s.platform, s.system_version].filter(Boolean).join(', ')),
      h('div', { class: 'muted small' }, (state.settings.streamer ? '' : [s.ip_address, s.location].filter(Boolean).join(' · ') + ' · ') + (s.is_current ? 'это устройство' : 'был ' + new Date(s.last_active_date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })))),
    s.is_current ? null : h('button', { class: 'btn small ghost', onclick: async () => {
      if (!(await modal({ title: 'Завершить сеанс?', text: `${s.application_name} на ${s.device_model} выйдет из аккаунта.`, ok: 'Завершить', danger: true }))) return;
      try { await td({ _: 'terminateSession', session_id: s.id }); toast('Сеанс завершён'); draw(); } catch (e) { toast(/FRESH_RESET/.test(e.message) ? 'Telegram разрешает завершать сеансы только через сутки после входа на новом устройстве' : e.message, 'bad'); }
    } }, 'Завершить'));
  box.append(title('Это устройство'), group(cur ? row(cur) : null));
  if (others.length) {
    box.append(group(h('button', { class: 'set-row menu-row danger', onclick: async () => {
      if (!(await modal({ title: 'Завершить все другие сеансы?', text: 'Все устройства, кроме этого, выйдут из аккаунта.', ok: 'Завершить', danger: true }))) return;
      try { await td({ _: 'terminateAllOtherSessions' }); toast('Готово'); draw(); } catch (e) { toast(/FRESH_RESET/.test(e.message) ? 'Telegram разрешает это только через сутки после входа на новом устройстве' : e.message, 'bad'); }
    } }, h('span', { class: 'menu-ic' }, icon('close', 22)), h('span', { class: 'menu-label' }, 'Завершить все другие сеансы'))));
    box.append(title('Активные сеансы'), group(others.map(row)));
  }
  if (r.inactive_session_ttl_days) box.append(hint(`Сеансы, неактивные ${r.inactive_session_ttl_days} дн., завершаются автоматически.`));
}

// ---------- данные и память ----------

async function pageStorage(box) {
  const st = await td({ _: 'getStorageStatisticsFast' }).catch(() => null);
  box.append(
    title('Использование памяти'),
    group(
      (() => {
        const v = h('b', {}, '…');
        window.libre.memory().then((m) => { v.textContent = `${size(m.total)} · процессов: ${m.processes}`; }).catch(() => { v.textContent = '—'; });
        return h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Оперативная память'), h('div', { class: 'muted small' }, 'Сколько сейчас занимает Libre вместе с TDLib. Свернёте окно на минуту — Libre освободит кэш картинок и анимаций.')), v);
      })(),
      toggleRow('Аппаратное ускорение', 'Выключите, чтобы Libre занимал меньше памяти (≈ на 80 МБ): анимации будут рисоваться процессором. Нужен перезапуск.', state.settings.gpu !== false, async (v) => {
        await setSetting('gpu', v);
        if (await modal({ title: 'Перезапустить Libre?', text: 'Изменение вступит в силу после перезапуска.', ok: 'Перезапустить' })) window.libre.relaunch();
      }),
      h('div', { class: 'set-row' }, h('div', {}, 'Загруженные файлы'), h('b', {}, st ? `${size(st.files_size)} · ${st.file_count} шт.` : '—')),
      h('div', { class: 'set-row' }, h('div', {}, 'База сообщений'), h('b', {}, st ? size(st.database_size) : '—')),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Очистить кэш'), h('div', { class: 'muted small' }, 'Фото, видео и файлы удалятся с компьютера, но останутся в Telegram — загрузятся снова при открытии')),
        h('button', { class: 'btn small danger', onclick: async () => {
          if (!(await modal({ title: 'Очистить кэш?', text: 'Файлы останутся в облаке Telegram.', ok: 'Очистить', danger: true }))) return;
          try {
            const r = await td({ _: 'optimizeStorage', size: 0, ttl: 0, count: 0, immunity_delay: 0, file_types: [], chat_ids: [], exclude_chat_ids: [], return_deleted_file_statistics: false, chat_limit: 0 });
            toast('Кэш очищен' + (r?.size !== undefined ? ` — осталось ${size(r.size)}` : ''));
            draw();
          } catch (e) { toast(e.message, 'bad'); }
        } }, 'Очистить'))),
    title('Libre'),
    group(h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Стереть следы'), h('div', { class: 'muted small' }, 'Удалить копии удалённых сообщений и историю правок, которые сохранил Libre')),
      h('button', { class: 'btn small danger', onclick: clearTraces }, 'Стереть'))),
    hint('Данные Libre хранятся только на этом компьютере и никуда не отправляются.'));
}

async function clearTraces() {
  if (!(await modal({ title: 'Стереть следы?', text: 'Сохранённые копии удалённых сообщений и история правок будут удалены с этого компьютера. Это нельзя отменить.', ok: 'Стереть', danger: true }))) return;
  await window.libre.clearTraces();
  toast('Следы стёрты');
  emit('traces-cleared');
}

// ---------- оформление ----------

function pageAppearance(box) {
  const preview2 = h('div', { class: 'theme-preview' },
    h('div', { class: 'tp-msg in' }, 'Привет! Как дела? ❄️'),
    h('div', { class: 'tp-msg out' }, 'Отлично, смотри — снег идёт 🎄'));
  box.append(
    preview2,
    title('Тема'),
    group(
      selectRow('Цветовая тема', state.settings.theme || 'night', THEMES, (v) => setTheme(v)),
      menuRow('brush', 'Свой интерфейс', null, () => open('Интерфейс', pageLook)),
      settingToggle('snow', 'Снег', 'Снежинки поверх фона переписки'),
      menuRow('image', 'Фон чатов', wallLabel(), () => openWallpaperPicker(0))),
    title('Текст'),
    group(textSizeRow()));
}

function textSizeRow() {
  const val = h('b', {}, (state.settings.textSize || 16) + ' px');
  const range = h('input', { type: 'range', min: '12', max: '22', step: '1', value: String(state.settings.textSize || 16) });
  range.addEventListener('input', () => { val.textContent = range.value + ' px'; document.documentElement.style.setProperty('--msg-size', range.value + 'px'); });
  range.addEventListener('change', () => setSetting('textSize', Number(range.value)));
  return h('div', { class: 'set-row' }, h('div', {}, 'Размер текста сообщений'), h('div', { class: 'range-row' }, range, val));
}

function wallLabel() {
  const w = globalWall();
  return { default: 'стандартный', style: STYLES[w.style | 0], live: 'живой · ' + (PALETTE_NAMES[w.palette | 0] || ''), color: 'цвет', gradient: 'градиент', image: 'картинка', video: 'видео' }[w.type] || '';
}

// ---------- подарки, перевод, Premium ----------

async function pageGifts(box) {
  const g = await myGifts();
  const nft = g.list.filter((x) => x.up).length;
  const wear = await myWear();
  appendAll(box,
    group(
      menuRow('gift', 'Витрина подарков', `${g.list.length} шт.`, openStore),
      menuRow('person', 'Мой профиль с подарками', null, () => emit('user-info', state.me.id)),
      wear ? menuRow('close', 'Снять подарок у имени', wear.title + (wear.num ? ' #' + wear.num : ''), async () => { await takeOffWear(); draw(); toast('Подарок снят'); }) : null),
    hint(`NFT на витрине: ${nft}. Подарок из витрины можно улучшить в Libre-NFT (номер, фон коллекции), закрепить, надеть у имени, передать другу с Libre или скрафтить. Это подарки Libre: их видят пользователи Libre на телефоне и ПК, в обычном Telegram их нет. Настоящие подарки Telegram тоже показываются в профиле.`));
}

async function pageTranslate(box) {
  appendAll(box,
    group(
      settingToggle('freeTranslate', 'Перевод без Premium', 'Переводить через Google или Яндекс, как Libre на телефоне. С Premium используется переводчик Telegram'),
      selectRow('Переводчик', state.settings.translateEngine || 'google', [['google', 'Google'], ['yandex', 'Яндекс']], (v) => setSetting('translateEngine', v)),
      selectRow('Переводить на', state.settings.translateTo || 'ru', LANGS, (v) => setSetting('translateTo', v))),
    hint('Перевести сообщение — правая кнопка → «Перевести». Весь чат — меню ⋮ в шапке чата → «Перевести чат». Текст сообщения уходит выбранному переводчику.'));
}

function pagePremium(box) {
  const me = state.users.get(state.me?.id) || state.me;
  const items = [
    ['translate', 'Перевод сообщений и целых чатов', 'Google или Яндекс, без подписки', () => open('Перевод', pageTranslate)],
    ['image', 'Свои фоны чатов', 'Картинка, видео, цвет, градиент, живые фоны; свой фон для каждого чата', () => openWallpaperPicker(0)],
    ['gift', 'Подарки и коллекционные NFT', 'Витрина, улучшение, номера, крафт и передача — в Libre', () => open('Подарки и NFT', pageGifts)],
    ['emoji', 'Премиум-эмодзи и статусы', 'Видны в сообщениях, именах и реакциях у всех', null],
    ['eye', 'Невидимое чтение и скрытый онлайн', 'Настройки Libre → Режим призрака', () => open('Настройки Libre', pageLibre)],
    ['history', 'Удалённые и изменённые сообщения', 'Антиудаление и история правок', () => open('История', pageHistory)],
    ['folder', 'Папки и архив с PIN', 'Папки из аккаунта, замок на архив', null],
  ];
  appendAll(box,
    me?.is_premium ? hint('У вас Telegram Premium — всё ниже тоже работает.') : null,
    title('Уже работает без Premium'),
    group(items.map(([ic, label, sub, fn]) => h('button', { class: 'set-row menu-row', onclick: fn || null, disabled: !fn },
      h('span', { class: 'menu-ic' }, icon(ic, 22)), h('span', { class: 'menu-label' }, h('div', {}, label), h('div', { class: 'muted small' }, sub)), fn ? h('span', { class: 'menu-chev' }, icon('chevR', 20)) : null))),
    title('Только с настоящим Premium'),
    hint('Это проверяет сервер Telegram, и обойти это из приложения нельзя: отправка премиум-эмодзи и стикеров, свой эмодзи-статус и цвет профиля в Telegram, файлы до 4 ГБ, быстрая загрузка файлов, больше папок и закрепов, голосовые в текст, отметка «Premium». Любой клиент, который обещает это бесплатно, просто рисует картинку только у вас.'));
}

// ---------- папки ----------

// ---------- Libre ----------

// строки-переходы разделов «Libre» — то, что на телефоне открывается отдельными экранами
function libreLinks(id) {
  const go = (t, page) => () => open(t, page);
  return {
    guard: [['Стереть следы', 'Копии удалённых сообщений и история правок на этом компьютере', clearTraces]],
    look: [
      ['Интерфейс', 'Акцент, шрифт, скругление пузырей и аватаров, иконка приложения', go('Интерфейс', pageLook)],
      ['Тема и текст', 'Цветовая тема, снег и размер текста', go('Оформление', pageAppearance)],
      ['Фон чатов', wallLabel(), () => openWallpaperPicker(0)],
      ['Витрина подарков', 'Добавить любые подарки на свой профиль', openStore]],
    social: [
      ['Моя стена и клан', 'Записи, комментарии, достижения', () => emit('view', 'social')],
      ['Облачная копия Libre', 'Настройки, темы и плейлисты вернутся на новом устройстве', go('Синхронизация', pageCloud)]],
    music: [['Моя музыка', 'Плейлисты и любимые треки', () => emit('view', 'music')]],
    other: [
      ['Перевод без Premium', 'Перевод чатов через Google или Яндекс', go('Перевод', pageTranslate)],
      ['Плагины', 'Каталог функций, свои плагины и темы', go('Плагины', pagePlugins)],
      ['Оптимизация', 'Нагрузка, профили производительности, предел памяти', go('Оптимизация', pageOptimize)],
      ['Сеть и прокси', 'WebSocket, MTProto, VPN, Tor и ускорение загрузки', go('Сеть и прокси', pageProxy)]],
    device: [
      ['История', 'Удалённые и изменённые сообщения', go('История', pageHistory)],
      ['Перенос с телефона', 'Настройки и плейлисты из Libre для Android', () => importFromPhone()]],
  }[id] || [];
}

const linkRow = ([label, sub, fn]) => h('button', { class: 'set-row menu-row', onclick: fn },
  h('span', { class: 'cell-text' }, h('span', { class: 'menu-label' }, label), sub ? h('span', { class: 'cell-sub' }, sub) : null), h('span', { class: 'menu-chev' }, icon('arrow', 20)));

function libreToggle([k, label, sub], section) {
  return toggleRow(label, section ? section + ' · ' + sub : sub, state.settings[k], (v, cb) => switchLibre(k, v, cb));
}

// включить или выключить функцию Libre со всеми её зависимостями (PIN, «онлайн», статус музыки)
export async function switchLibre(k, v, cb = {}) {
  {
    if (k === 'archiveLock' && v && !(await window.libre.pin.has())) {
      if (!(await setPin())) { cb.checked = false; return; }
    }
    if (k === 'archiveLock' && !v && (await window.libre.pin.has())) {
      const r = await modal({ title: 'Снять замок с архива', fields: [{ name: 'pin', label: 'PIN', type: 'password' }], ok: 'Снять' });
      if (!r || !(await window.libre.pin.check(r.pin))) { if (r) toast('Неверный PIN', 'bad'); cb.checked = true; return; }
    }
    if (k === 'hideOnline' && v && state.settings.alwaysOnline) await setSetting('alwaysOnline', false);
    if (k === 'alwaysOnline' && v && state.settings.hideOnline) await setSetting('hideOnline', false);
    await setSetting(k, v);
    if (k === 'archiveLock') lockArchive();
    if (k === 'musicStatus' && !v) import('./player.js').then(({ player }) => player.restoreStatus());
    syncToggles();
  }
}

// зависимые переключатели («онлайн», «Невидимка») обновляются на месте, чтобы анимация не обрывалась
function syncToggles() {
  document.querySelectorAll('#settings-body [data-k] input').forEach((cb) => { cb.checked = !!state.settings[cb.closest('[data-k]').dataset.k]; });
  const g = document.querySelector('#settings-body .ghost-card input');
  if (g) g.checked = ghostOn();
}
const keyed = (it, section) => { const r = libreToggle(it, section); r.dataset.k = it[0]; return r; };

// «Невидимка» одним нажатием (PrizmaSettingsActivity.ghostCard)
const GHOST_KEYS = ['hideOnline', 'hideTyping', 'invisibleRead'];
const ghostOn = () => GHOST_KEYS.every((k) => state.settings[k]);
function ghostCard() {
  const cb = h('input', { type: 'checkbox', checked: ghostOn() });
  cb.addEventListener('change', async () => {
    const v = cb.checked;
    for (const k of GHOST_KEYS) await setSetting(k, v);
    if (v && state.settings.alwaysOnline) await setSetting('alwaysOnline', false);
    syncToggles();
  });
  return h('label', { class: 'ghost-card' },
    h('span', { class: 'cell-text' }, h('b', {}, 'Невидимка'), h('span', {}, 'Одним нажатием: без онлайна, «печатает» и прочтений')),
    h('span', { class: 'switch' }, cb, h('span')));
}

// Главный экран «Libre»: поиск по настройкам и плитки разделов
async function pageLibre(box) {
  const field = h('input', { type: 'text', placeholder: 'Найти настройку', spellcheck: 'false', autocomplete: 'off' });
  const home = h('div', { class: 'libre-home' });
  const results = h('div', { class: 'libre-results', hidden: true });
  const at = (id) => { const s = LIBRE_SECTIONS.find((x) => x[0] === id); return tile(s[3], s[1], s[2], () => open(s[1], (b) => libreSection(b, id))); };
  home.append(
    title('Приватность'), at('device'), at('ghost'), at('guard'),
    title('Персонализация'), at('look'), at('social'), at('music'),
    title('Дополнительно'), at('other'));
  field.addEventListener('input', () => {
    const q = field.value.trim().toLowerCase();
    home.hidden = !!q;
    results.hidden = !q;
    clear(results);
    if (!q) return;
    const hit = (a, b) => a.toLowerCase().includes(q) || (b || '').toLowerCase().includes(q);
    const rows = LIBRE_SECTIONS.flatMap(([id, name, , , items]) => [
      ...items.filter((i) => hit(i[1], i[2])).map((i) => keyed(i, name)),
      ...libreLinks(id).filter((l) => hit(l[0], l[1])).map((l) => linkRow([l[0], name + (l[1] ? ' · ' + l[1] : ''), l[2]]))]);
    results.append(rows.length ? group(rows) : h('p', { class: 'libre-none' }, 'Такой настройки нет. Попробуйте другое слово.'));
  });
  const seq = drawSeq;
  box.append(h('label', { class: 'libre-search' }, icon('sSearch', 24), field), home, results);
  const info = await window.libre.info();
  if (seq === drawSeq) home.append(h('p', { class: 'libre-ver' }, 'Libre ' + info.version));
}

function libreSection(box, id) {
  const [, , , , items] = LIBRE_SECTIONS.find((x) => x[0] === id);
  if (id === 'ghost') box.append(ghostCard());
  const rows = [...items.map((i) => keyed(i)), ...libreLinks(id).map(linkRow)];
  if (id === 'guard') {
    rows.push(h('div', { class: 'set-row' }, h('div', {}, 'PIN архива'), h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: setPin }, 'Задать PIN'),
      h('button', { class: 'btn small ghost', onclick: async () => {
        if (!(await window.libre.pin.has())) return toast('PIN не задан');
        const r = await modal({ title: 'Убрать PIN', fields: [{ name: 'pin', label: 'Текущий PIN', type: 'password' }], ok: 'Убрать', danger: true });
        if (!r) return;
        if (!(await window.libre.pin.check(r.pin))) return toast('Неверный PIN', 'bad');
        await window.libre.pin.set(null);
        await setSetting('archiveLock', false);
        draw();
        toast('PIN убран');
      } }, 'Убрать'))));
  }
  box.append(group(rows));
  if (LIBRE_HINTS[id]) box.append(hint(LIBRE_HINTS[id]));
  if (id === 'look') box.append(hint('Цветные метки чатов: правая кнопка по чату → «Цветная метка». Видны только вам.'));
}

// Экран «История» (PrizmaHistoryActivity): удалённые собеседниками и изменённые сообщения.
async function pageHistory(box) {
  const tabs = h('div', { class: 'pill-tabs' });
  const list = h('div', { class: 'hist-list' });
  const [kept, edits] = await Promise.all([window.libre.keptAll(), window.libre.historyAll()]);
  let tab = 'deleted';
  const chatTitle = (id) => (state.chats.get(id)?.title || 'Чат ' + id);
  const fill = () => {
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    clear(list);
    const items = tab === 'deleted' ? kept : edits;
    if (!items.length) { list.append(hint(tab === 'deleted' ? 'Пока никто ничего не удалял. Когда собеседник удалит сообщение, его копия появится здесь (если включено «Антиудаление»).' : 'Изменённых сообщений пока нет.')); return; }
    for (const it of items.slice(0, 500)) {
      const chatId = it.chat_id;
      const card = tab === 'deleted'
        ? h('div', { class: 'hist-card' },
          h('div', { class: 'muted small' }, chatTitle(chatId), ' · ', senderName(it.sender_id), ' · удалено ', new Date(it.libre_deleted).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
          h('div', {}, preview(it)))
        : h('div', { class: 'hist-card' },
          h('div', { class: 'muted small' }, chatTitle(chatId), ' · правок: ', String(it.versions.length)),
          it.versions.slice(-3).map((v) => h('div', { class: 'hist-ver' }, h('span', { class: 'muted small' }, new Date(v.date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' '), v.content?.text?.text ?? v.content?.caption?.text ?? '(медиа)')));
      card.addEventListener('click', () => { emit('view', 'chats'); emit('jump-to-message', { chat_id: chatId, id: it.id }); });
      list.append(card);
    }
  };
  tabs.append(
    h('button', { 'data-t': 'deleted', onclick: () => { tab = 'deleted'; fill(); } }, `Удалённые (${kept.length})`),
    h('button', { 'data-t': 'edited', onclick: () => { tab = 'edited'; fill(); } }, `Изменённые (${edits.length})`));
  box.append(tabs, list, group(h('div', { class: 'set-row' }, h('div', {}, 'Стереть всё'), h('button', { class: 'btn small danger', onclick: async () => { await clearTraces(); draw(); } }, 'Стереть следы'))));
  fill();
}

// ---------- свой интерфейс ----------

function swatches(list, cur, onpick, allowNone = true) {
  const custom = h('input', { type: 'color', value: cur || list[0], title: 'Свой цвет', oninput: (e) => onpick(e.target.value) });
  return h('div', { class: 'swatches' },
    allowNone ? h('button', { class: 'sw none' + (!cur ? ' on' : ''), title: 'Как в теме', onclick: () => onpick('') }, '∅') : null,
    list.map((c) => h('button', { class: 'sw' + (cur === c ? ' on' : ''), style: { background: c }, title: c, onclick: () => onpick(c) })),
    h('label', { class: 'sw custom' + (cur && !list.includes(cur) ? ' on' : ''), title: 'Свой цвет' }, '+', custom));
}

function pageLook(box) {
  const L = look();
  const redraw = async (patch) => { await setLook(patch); clear(box); pageLook(box); };
  const slider = (label, k, min, max, unit) => {
    const val = h('b', {}, L[k] + unit);
    const r = h('input', { type: 'range', min, max, value: String(L[k]) });
    r.addEventListener('input', () => { val.textContent = r.value + unit; setLook({ [k]: Number(r.value) }); });
    return h('div', { class: 'set-row' }, h('div', {}, label), h('div', { class: 'range-row' }, r, val));
  };
  const preview2 = h('div', { class: 'theme-preview' },
    h('div', { class: 'tp-msg in' }, 'Привет! Как тебе новый интерфейс?'),
    h('div', { class: 'tp-msg out' }, 'Как в Telegram, только с Libre ✨'));
  const auto = (k, label, sub) => toggleRow(label, sub, feat(k), (v) => setSetting(k, v));
  appendAll(box, glassCard(() => { clear(box); pageLook(box); }), preview2,
    title('Тема'),
    group(selectRow('Цветовая тема', state.settings.theme || 'night', THEMES, async (v) => { await setTheme(v); })),
    glassOn() ? hint('Пока включено «Стекло», окно всегда тёмное. Выбранная тема вернётся, когда вы его выключите.') : null,
    title('Цвет акцента'),
    group(h('div', { class: 'set-row col' }, swatches(ACCENTS, L.accent, (v) => redraw({ accent: v })))),
    title('Цвет моих сообщений'),
    group(h('div', { class: 'set-row col' }, swatches(BUBBLES, L.outBubble, (v) => redraw({ outBubble: v })))),
    title('Сообщения'),
    group(slider('Скругление', 'radius', 2, 24, ' px'),
      toggleRow('Хвостики у сообщений', 'Как в Telegram: угол у последнего сообщения', L.bubbleTails !== false, (v) => redraw({ bubbleTails: v })),
      textSizeRow()),
    title('Список чатов'),
    group(slider('Ширина списка', 'listWidth', 260, 520, ' px'),
      selectRow('Плотность', L.density, [['normal', 'Обычная'], ['compact', 'Компактная']], (v) => redraw({ density: v })),
      selectRow('Аватарки', L.avatars, [['round', 'Круглые'], ['square', 'Скруглённые квадраты']], (v) => redraw({ avatars: v }))),
    title('Как в «Стекле»'),
    group(auto('sideRail', 'Боковая полоса', 'Значки разделов слева от списка чатов вместо нижней панели'),
      auto('rowBanners', 'Баннеры в списке чатов', 'Цвет профиля Telegram и баннер Libre на строке чата'),
      settingToggle('mediaStrip', 'Полоса медиа', 'Музыка под шапкой чата, как в Libre на телефоне. Выключите — трек будет в «острове»'),
      auto('island', 'Музыкальный остров', 'Трек и строка песни в шапке чата, когда полоса медиа выключена'),
      auto('chatLyrics', 'Текст песни на фоне', 'Слова позади сообщений, в такт музыке'),
      auto('ambient', 'Подсветка Ambient', 'Окно подсвечено цветом обложки трека'),
      settingToggle('quickTabs', 'Быстрые вкладки', 'Нужные чаты под перепиской. Чат можно перетащить из списка'),
      settingToggle('boldText', 'Жирный текст', 'Сообщения жирным шрифтом'),
      settingToggle('timeSeconds', 'Время с секундами', 'Точное время под каждым сообщением')),
    title('Иконка приложения'),
    group(h('div', { class: 'set-row col' }, h('div', { class: 'icon-picks' }, APP_ICONS.map(([id, name, filter]) => h('button', { class: 'icon-pick' + ((state.settings.appIcon || 'classic') === id ? ' on' : ''), title: name, onclick: async () => {
      await setSetting('appIcon', id);
      await applyAppIcon(id);
      clear(box); pageLook(box);
    } }, h('img', { src: 'icon.png', style: { filter } }), h('span', {}, name)))), h('div', { class: 'muted small' }, 'Меняет иконку окна и кнопки в панели задач.'))),
    title('Эмодзи и истории'),
    group(settingToggle('animatedEmoji', 'Анимированные эмодзи', 'Как в Telegram: эмодзи без текста и превью в панели оживают'),
      settingToggle('stories', 'Истории', 'Кружки историй над списком чатов', () => emit('settings', {})),
      settingToggle('storiesMuted', 'Истории без звука', 'Видео в историях начинается без звука')),
    title('Прочее'),
    group(selectRow('Шрифт', L.font, FONTS, (v) => redraw({ font: v })),
      toggleRow('Анимации', 'Плавные переходы и эффекты', L.animations !== false, (v) => redraw({ animations: v })),
      settingToggle('snow', 'Снег', 'Снежинки поверх фона переписки'),
      menuRow('image', 'Фон чатов', wallLabel(), () => openWallpaperPicker(0))),
    group(h('button', { class: 'set-row menu-row danger', onclick: () => redraw({ ...DEFAULT_LOOK }) }, h('span', { class: 'menu-ic' }, icon('history', 22)), h('span', { class: 'menu-label' }, 'Сбросить интерфейс'))),
    hint('Всё это сохраняется в Libre и, если подключён Libre Cloud, в облаке — на другом компьютере настройки вернутся.'));
}

// «Стекло» одной кнопкой: обои на всё окно и прозрачные панели. Выключили — вернулся обычный вид
function glassCard(redraw) {
  const cb = h('input', { type: 'checkbox', checked: glassOn(), 'data-k': 'glass' });
  cb.addEventListener('change', async () => { await setSetting('glass', cb.checked); redraw(); });
  return h('div', { class: 'glass-card' },
    h('label', { class: 'gc-main' }, h('span', { class: 'cell-text' }, h('b', {}, 'Стекло'), h('span', {}, 'Живые обои под всем окном, прозрачные панели, остров с музыкой')), h('span', { class: 'switch' }, cb, h('span'))),
    glassOn() ? h('button', { class: 'btn small', onclick: () => openWallpaperPicker(0) }, 'Обои: ' + (globalWall().type === 'default' ? STYLES[0] : wallLabel())) : null);
}

const when = (t) => new Date(t * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// ---------- прокси и Tor (PrizmaTor: SOCKS5 127.0.0.1:9050; на ПК ещё Tor Browser на 9150) ----------
const PROXY_KIND = { proxyTypeSocks5: 'SOCKS5', proxyTypeHttp: 'HTTP', proxyTypeMtproto: 'MTProto' };

async function pingTor() {
  for (const port of [9150, 9050]) {
    try {
      await td({ _: 'pingProxy', proxy: { _: 'proxy', server: '127.0.0.1', port, type: { _: 'proxyTypeSocks5', username: '', password: '' } } });
      return port;
    } catch { /* нет Tor на этом порту */ }
  }
  return 0;
}

// ссылка на прокси, как ими делятся в Telegram: t.me/proxy?…, t.me/socks?…, tg://proxy?…
export function parseProxyLink(text) {
  const m = /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(proxy|socks)\?(.+)$/i.exec(text.trim()) || /^tg:\/\/(proxy|socks)\?(.+)$/i.exec(text.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[2]);
  const server = (q.get('server') || '').trim(), port = parseInt(q.get('port'), 10);
  const mt = m[1].toLowerCase() === 'proxy';
  if (!server || !(port > 0 && port < 65536) || (mt && !q.get('secret'))) return null;
  return { _: 'proxy', server, port, type: mt ? { _: 'proxyTypeMtproto', secret: q.get('secret').replace(/ /g, '+') } : { _: 'proxyTypeSocks5', username: q.get('user') || '', password: q.get('pass') || '' } };
}

// окно прокси поверх экрана входа: до входа в аккаунт настройки ещё недоступны
export function openProxyWindow() {
  if (document.querySelector('.proxy-window')) return;
  const box = h('div', { class: 'proxy-body' });
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && document.body.lastElementChild === back) close(); };
  const back = h('div', { class: 'modal-back proxy-window', onmousedown: (e) => { if (e.target === back) close(); } },
    h('div', { class: 'modal' }, h('h3', {}, 'Прокси и Tor'), box,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn primary', onclick: close }, 'Готово'))));
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  pageProxy(box);
}

const SYS_PROXY = 'Системный прокси Windows'; // метка из main/sysproxy.js

// WebSocket, авто-MTProto и ускорение. В окне входа ускорение не нужно — там только связь
function netBoostRows(redraw) {
  const st = h('div', { class: 'muted small' }, '…');
  const show = async () => {
    const s = await window.libre.net.status().catch(() => null);
    if (!s) return;
    st.textContent = [s.ws ? `WebSocket: соединений ${s.ws.active}, принято ${size(s.ws.down) || '0 Б'}, отправлено ${size(s.ws.up) || '0 Б'}` + (s.ws.lastError ? ` · последняя ошибка: ${s.ws.lastError}` : '') : 'WebSocket выключен', s.note].filter(Boolean).join('\n');
  };
  show();
  const t = setInterval(() => { if (!st.isConnected) clearInterval(t); else show(); }, 1500);
  const names = ['Выкл.', 'Быстро', 'Максимум'];
  const val = h('b', {}, names[state.settings.fastDownload | 0]);
  const range = h('input', { type: 'range', min: 0, max: 2, step: 1, value: state.settings.fastDownload | 0, 'aria-label': 'Ускорение загрузки' });
  range.addEventListener('input', () => { val.textContent = names[range.value]; });
  range.addEventListener('change', () => setSetting('fastDownload', Number(range.value)));
  return [
    title('Связь без VPN'),
    group(
      toggleRow('WebSocket-прокси', 'Соединение идёт прямо на серверы Telegram тем же путём, что у Telegram Web. Посредников нет.', state.settings.wsProxy, async (v, cb) => {
        cb.disabled = true;
        try {
          await setSetting('wsProxy', v);
          if (v) { const s = await window.libre.net.force('ws'); toast(`Подключено по WebSocket · ${Math.round(s * 1000)} мс`); redraw(); }
          else setTimeout(redraw, 700);
        } catch (e) { cb.checked = false; await setSetting('wsProxy', false); toast(e.message, 'bad'); } finally { cb.disabled = false; }
      }),
      toggleRow('Авто-MTProto', 'Если связи нет больше 20 секунд, Libre найдёт рабочий публичный прокси. Его владелец увидит ваш IP-адрес, но не сообщения.', state.settings.autoMtproto, (v) => setSetting('autoMtproto', v)),
      h('div', { class: 'set-row' }, h('div', { class: 'net-status' }, st), h('button', { class: 'btn small', onclick: async (e) => {
        const b = e.currentTarget;
        if (!state.settings.autoMtproto) { toast('Сначала включите «Авто-MTProto»', 'bad'); return; }
        b.disabled = true;
        const ok = await window.libre.net.force('mt').catch((er) => { toast(er.message, 'bad'); return false; });
        b.disabled = false;
        if (ok) redraw();
      } }, 'Найти прокси'))),
    state.me ? title('Ускорение') : null,
    state.me ? group(
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Загрузка'), h('div', { class: 'muted small' }, 'Фото и видео открытого чата загружаются заранее: «Быстро» — до 10 МБ, «Максимум» — до 50 МБ каждое. Расходует больше трафика.')), h('div', { class: 'range-row' }, range, val)),
      settingToggle('fastUpload', 'Быстрая отправка', 'Файл начинает уходить в Telegram, как только вы его прикрепили. Отмените отправку — загрузка остановится.')) : null];
}

async function pageProxy(box) {
  const all = await td({ _: 'getProxies' }).then((r) => r.proxies || []).catch(() => []);
  const list = all.filter((p) => p.comment !== SYS_PROXY);
  const sys = all.find((p) => p.comment === SYS_PROXY && p.is_enabled);
  const on = list.find((p) => p.is_enabled);
  const torOn = on && on.proxy.server === '127.0.0.1' && (on.proxy.port === 9050 || on.proxy.port === 9150);
  const redraw = async () => { clear(box); await pageProxy(box); emit('proxy-changed'); };
  const status = h('div', { class: 'muted small' }, torOn ? `Подключено через Tor (порт ${on.proxy.port})` : 'Выключено');
  appendAll(box,
    ...netBoostRows(redraw),
    title('VPN и системный прокси'),
    group(toggleRow('Использовать прокси Windows', sys ? `Сейчас Telegram работает через ${sys.proxy.server}:${sys.proxy.port}` : 'Нужно, если VPN работает в режиме «Прокси». Libre сам найдёт его и включит.', state.settings.sysProxy !== false, async (v) => {
      await setSetting('sysProxy', v);
      await window.libre.checkSystemProxy();
    })),
    title('Tor'),
    group(
      toggleRow('Подключаться через Tor', 'Весь трафик Telegram пойдёт через сеть Tor. Нужен запущенный Tor Browser или служба Tor на этом компьютере.', torOn, async (v, cb) => {
        cb.disabled = true;
        try {
          if (!v) { await td({ _: 'disableProxy' }); toast('Tor выключен — прямое подключение'); return redraw(); }
          status.textContent = 'Ищем Tor на этом компьютере…';
          const port = await pingTor();
          if (!port) { cb.checked = false; status.textContent = 'Tor не найден'; toast('Tor не найден. Запустите Tor Browser (порт 9150) или службу Tor (9050) и попробуйте снова.', 'bad'); return; }
          const old = list.find((p) => p.proxy.server === '127.0.0.1' && p.proxy.port === port && p.proxy.type._ === 'proxyTypeSocks5');
          if (old) await td({ _: 'enableProxy', proxy_id: old.id });
          else await td({ _: 'addProxy', proxy: { _: 'proxy', server: '127.0.0.1', port, type: { _: 'proxyTypeSocks5', username: '', password: '' } }, enable: true, comment: 'Tor' });
          toast(`Подключено через Tor (порт ${port})`);
          redraw();
        } catch (e) { cb.checked = !v; toast(e.message, 'bad'); } finally { cb.disabled = false; }
      }),
      h('div', { class: 'set-row' }, status)),
    hint('Tor скрывает ваш IP-адрес от серверов Telegram, но работает медленнее. Скачать Tor Browser можно на torproject.org.'),
    title('Прокси'),
    group(
      list.length ? list.map((p) => h('div', { class: 'set-row' },
        h('div', {}, h('div', {}, `${p.proxy.server}:${p.proxy.port}`), h('div', { class: 'muted small' }, [PROXY_KIND[p.proxy.type._] || 'Прокси', p.comment, p.is_enabled ? 'включён' : ''].filter(Boolean).join(' · '))),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: async (e) => {
            e.target.disabled = true;
            const r = await td({ _: 'pingProxy', proxy: p.proxy }).catch((er) => ({ err: er.message }));
            e.target.textContent = r.err ? 'нет связи' : Math.round(r.seconds * 1000) + ' мс';
          } }, 'Проверить'),
          h('button', { class: 'btn small' + (p.is_enabled ? '' : ' primary'), onclick: async () => {
            try { await td(p.is_enabled ? { _: 'disableProxy' } : { _: 'enableProxy', proxy_id: p.id }); redraw(); } catch (e) { toast(e.message, 'bad'); }
          } }, p.is_enabled ? 'Выключить' : 'Включить'),
          h('button', { class: 'icon-btn', title: 'Удалить', onclick: async () => { await td({ _: 'removeProxy', proxy_id: p.id }).catch((e) => toast(e.message, 'bad')); redraw(); } }, icon('close', 18))))) : h('div', { class: 'set-row muted' }, 'Прокси не добавлены'),
      h('button', { class: 'set-row menu-row', onclick: async () => {
        const r = await modal({ title: 'Добавить прокси', text: 'Вставьте ссылку на прокси или заполните поля вручную.', fields: [
          { name: 'link', label: 'Ссылка', placeholder: 'https://t.me/proxy?server=…' },
          { name: 'kind', label: 'Тип', type: 'select', value: 'proxyTypeSocks5', options: [['proxyTypeSocks5', 'SOCKS5'], ['proxyTypeHttp', 'HTTP'], ['proxyTypeMtproto', 'MTProto']] },
          { name: 'server', label: 'Сервер', value: '' }, { name: 'port', label: 'Порт', value: '1080' },
          { name: 'user', label: 'Логин (необязательно)' }, { name: 'pass', label: 'Пароль (необязательно)' }, { name: 'secret', label: 'Секрет (для MTProto)' }], ok: 'Добавить' });
        if (!r) return;
        if (r.link.trim()) {
          const proxy = parseProxyLink(r.link);
          if (!proxy) { toast('Это не похоже на ссылку прокси Telegram', 'bad'); return; }
          try { await td({ _: 'addProxy', proxy, enable: true, comment: '' }); toast('Прокси добавлен и включён'); redraw(); } catch (e) { toast(e.message, 'bad'); }
          return;
        }
        const port = parseInt(r.port, 10);
        if (!r.server.trim() || !(port > 0 && port < 65536)) { toast('Укажите сервер и порт', 'bad'); return; }
        const type = r.kind === 'proxyTypeMtproto' ? { _: r.kind, secret: r.secret.trim() } : r.kind === 'proxyTypeHttp' ? { _: r.kind, username: r.user, password: r.pass, http_only: false } : { _: r.kind, username: r.user, password: r.pass };
        try { await td({ _: 'addProxy', proxy: { _: 'proxy', server: r.server.trim(), port, type }, enable: true, comment: '' }); toast('Прокси добавлен и включён'); redraw(); } catch (e) { toast(e.message, 'bad'); }
      } }, h('span', { class: 'menu-ic' }, icon('add', 22)), h('span', { class: 'menu-label' }, 'Добавить прокси'))));
}

async function pageCloud(box) {
  const srv = await window.libre.cloud.server();
  const connected = await window.libre.get('ui.cloudConnected');
  const savedAt = await window.libre.get('ui.cloudSavedAt');
  const status = h('div', { class: 'muted small' }, savedAt ? 'Последнее сохранение: ' + when(savedAt) : 'Ещё не сохранялись');
  const tgStatus = h('div', { class: 'muted small' }, 'Проверяем…');
  window.libre.cloud.tgStatus().then((st) => { tgStatus.textContent = st.remote ? 'Файл в Избранном обновлён: ' + when(st.remote) + (st.dirty ? ' · есть несохранённые изменения' : '') : 'В Избранном ещё нет данных Libre'; }).catch(() => { tgStatus.textContent = 'Нет связи с Telegram'; });
  appendAll(box,
    title('Облако Telegram'),
    hint('Libre хранит свои данные (оформление, фоны, метки, плейлисты, кошелёк, удалённые сообщения и историю правок) одним файлом в вашем «Избранном» Telegram и сам подтягивает их на других компьютерах. Чаты, папки, черновики, закрепы, архив, прочтения, стикеры и GIF и так живут в Telegram и синхронизируются с официальным приложением напрямую.'),
    group(
      settingToggle('tgSync', 'Синхронизировать через Telegram', 'Сохранять через минуту после изменения и проверять обновления с других ПК каждые 5 минут'),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Сохранить в Telegram сейчас'), tgStatus),
        h('button', { class: 'btn small primary', onclick: async (e) => {
          e.target.disabled = true;
          try { const r = await window.libre.cloud.tgSave(); if (!r.busy) { tgStatus.textContent = 'Файл в Избранном обновлён: ' + when(r.date); toast('Данные Libre сохранены в Избранное Telegram'); } } catch (er) { toast('Не удалось сохранить: ' + er.message, 'bad'); }
          e.target.disabled = false;
        } }, 'Сохранить')),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Загрузить из Telegram'), h('div', { class: 'muted small' }, 'Заменит настройки этого ПК данными из Избранного')),
        h('button', { class: 'btn small', onclick: async () => {
          if (!(await modal({ title: 'Загрузить данные из Telegram?', text: 'Настройки этого ПК заменятся сохранёнными в Избранном. Удалённые сообщения и история правок объединятся.', ok: 'Загрузить' }))) return;
          try { await window.libre.cloud.tgRestore(); toast('Данные загружены — перезапускаю окно'); setTimeout(() => location.reload(), 900); } catch (er) { toast(er.message, 'bad'); }
        } }, 'Загрузить'))),
    title('Сохранение настроек'),
    group(
      settingToggle('cloudSync', 'Сохранять настройки в Libre Cloud', 'Фон, интерфейс, подарки, карта, плейлисты, метки чатов — через минуту после изменения'),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Сохранить сейчас'), status),
        h('button', { class: 'btn small primary', onclick: async (e) => {
          e.target.disabled = true;
          try {
            if (!connected) await window.libre.set('ui.cloudConnected', true);
            const r = await window.libre.cloud.settingsSave();
            status.textContent = 'Последнее сохранение: ' + when(r.date);
            toast('Настройки сохранены в Libre Cloud');
          } catch (er) { toast('Не удалось сохранить: ' + er.message, 'bad'); }
          e.target.disabled = false;
        } }, 'Сохранить')),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Восстановить из Libre Cloud'), h('div', { class: 'muted small' }, 'Вернёт сохранённые настройки ПК-версии')),
        h('button', { class: 'btn small', onclick: async () => {
          try {
            const info = await window.libre.cloud.settingsInfo();
            if (!info.desktop) { toast('В Libre Cloud ещё нет настроек ПК-версии', 'bad'); return; }
            if (!(await modal({ title: 'Восстановить настройки?', text: `Копия от ${when(info.desktop.date)}. Текущие настройки ПК-версии заменятся.`, ok: 'Восстановить' }))) return;
            await window.libre.cloud.settingsRestore();
            toast('Настройки восстановлены — перезапускаю окно');
            setTimeout(() => location.reload(), 900);
          } catch (er) { toast(er.message, 'bad'); }
        } }, 'Восстановить')),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Перенести из другой папки Libre'), h('div', { class: 'muted small' }, 'Например, из старой переносной версии: файл libre.json в папке Libre-data')),
        h('button', { class: 'btn small', onclick: async () => {
          try {
            const r = await window.libre.importFolder();
            if (!r) return;
            toast(r.length ? 'Перенесено — перезапускаю окно' : 'Здесь уже всё настроено, переносить нечего');
            if (r.length) setTimeout(() => location.reload(), 900);
          } catch (er) { toast(er.message, 'bad'); }
        } }, 'Выбрать'))),
    hint('Копия общая с телефоном: настройки Android-версии в ней не меняются, ПК-версия хранит свои рядом. Переписка в копию не попадает.'),
    title('Сервер'));
  box.append(group(
    h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Сервер'), h('div', { class: 'muted small' }, srv.host + ' · @' + srv.bot + (srv.enabled ? '' : ' · выключен'))),
      h('button', { class: 'btn small ghost', onclick: async () => {
        const r = await modal({ title: 'Сервер Libre Cloud', text: 'Для своего сервера из папки server репозитория. Пусто — сервер по умолчанию.', fields: [
          { name: 'host', label: 'Адрес', value: srv.host },
          { name: 'bot', label: 'Бот', value: srv.bot },
          { name: 'enabled', label: 'Libre Cloud включён', type: 'checkbox', value: srv.enabled },
        ] });
        if (!r) return;
        await window.libre.cloud.setServer({ host: r.host, bot: r.bot, enabled: r.enabled });
        await window.libre.set('ui.cloudConnected', false);
        draw();
      } }, 'Изменить')),
    h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Удалить мои данные с сервера'), h('div', { class: 'muted small' }, 'Профиль, стена, клан и статус Libre будут стёрты')),
      h('button', { class: 'btn small danger', onclick: async () => {
        if (!(await modal({ title: 'Удалить данные Libre Cloud?', text: 'Это нельзя отменить. Аккаунт Telegram не пострадает.', ok: 'Удалить', danger: true }))) return;
        try {
          await window.libre.cloud.call('DELETE', '/v1/me');
          await window.libre.set('ui.cloudConnected', false);
          toast('Данные удалены');
        } catch (e) { toast(e.message, 'bad'); }
      } }, 'Удалить'))));
}

async function setPin() {
  const r = await modal({ title: 'PIN архива', text: 'От 4 до 8 цифр. Если забудете — PIN можно убрать, только зная его, поэтому запишите.', fields: [
    { name: 'a', label: 'Новый PIN', type: 'password' },
    { name: 'b', label: 'Ещё раз', type: 'password' },
  ] });
  if (!r) return false;
  if (r.a !== r.b) { toast('PIN не совпадает', 'bad'); return false; }
  try {
    await window.libre.pin.set(r.a);
    toast('PIN задан');
    lockArchive();
    return true;
  } catch (e) {
    toast(e.message, 'bad');
    return false;
  }
}

export async function importFromPhone({ musicOnly = false } = {}) {
  try {
    const info = await window.libre.phone.info();
    if (!info) {
      await modal({ title: 'Копии пока нет', text: 'Откройте Libre на телефоне: Настройки Libre → Облачная копия → Сделать копию сейчас. Потом нажмите «Перенос с телефона» ещё раз.', ok: 'Понятно', cancel: null });
      return;
    }
    musicOnly ||= !!info.openOnly;
    const files = { name: 'files', label: 'Скачать песни на этот компьютер, чтобы слушать без интернета', type: 'checkbox', value: false };
    const r = musicOnly ? await modal({
      title: 'Перенести музыку с телефона?',
      text: info.openOnly ? `Облачной копии пока нет, но на сервере Libre есть ваш открытый плейлист «${info.name}» (${info.count}). Чтобы перенести все плейлисты, на телефоне нажмите: Настройки Libre → Облачная копия → Сделать копию сейчас.`
        : `Копия от ${new Date(info.date * 1000).toLocaleString('ru-RU')}. Перенесутся все плейлисты и эквалайзер. Плейлисты, созданные на ПК, останутся.`,
      fields: [files],
      ok: 'Перенести',
    }) : await modal({
      title: 'Перенести с телефона?',
      text: `Копия от ${new Date(info.date * 1000).toLocaleString('ru-RU')}. Совпадающие настройки на ПК заменятся, свои плейлисты ПК останутся.`,
      fields: [
        { name: 'settings', label: 'Приватность, архив и PIN архива', type: 'checkbox', value: true },
        { name: 'music', label: 'Плейлисты и эквалайзер', type: 'checkbox', value: true },
        files,
        { name: 'gifts', label: 'Подарки и NFT (заменят витрину на ПК)', type: 'checkbox', value: true },
      ],
      ok: 'Перенести',
    });
    if (!r) return;
    if (musicOnly) Object.assign(r, { settings: false, music: true, gifts: false });
    toast('Переносим…');
    let last = Date.now();
    const off = window.libre.phone.onProgress(({ n, total }) => { if (n && n < total && Date.now() - last > 2500) { last = Date.now(); toast(`Ищем песни: ${n} из ${total}`); } });
    const d = await window.libre.phone.import({ settings: r.settings, music: r.music, gifts: r.gifts, files: r.files }).finally(off);
    if (r.music && r.files && d.tracks) {
      const end = window.libre.phone.onProgress((x) => { if (x.saved === undefined) return; end(); toast(`Музыка скачана: ${x.saved} из ${x.of}`); });
    }
    await loadSettings();
    const parts = [];
    if (r.settings) parts.push(`настроек: ${d.settings}` + (d.pin ? ', PIN архива' : ''));
    if (r.music) parts.push(`плейлистов: ${d.playlists} (${d.tracks} треков)` + (d.eq ? ', эквалайзер' : ''));
    if (d.colors) parts.push(`цветных меток чатов: ${d.colors}`);
    if (r.gifts) parts.push(`подарков: ${d.gifts}`);
    if (d.found) parts.push(`найдено в других чатах: ${d.found}`);
    if (d.lost) parts.push(`не найдено: ${d.lost} (сообщения удалены или чат закрыт)\n` + d.missing.slice(0, 8).map((x) => '· ' + x).join('\n') + (d.lost > 8 ? '\n· …' : ''));
    emit('playlists-changed');
    await modal({ title: 'Готово', text: parts.join('\n') || 'Нечего переносить', ok: 'Хорошо', cancel: null });
    if (r.music) import('./player.js').then(({ player }) => player.init());
    if (r.gifts) reloadGifts();
    emit('dialog-colors-reload');
    emit('settings', { k: 'wallpaper' });
    draw();
  } catch (e) {
    toast(e.message, 'bad');
  }
}

