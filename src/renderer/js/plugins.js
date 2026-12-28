// «Плагины»: все дополнительные функции Libre одним каталогом — поиск, отборы, закреплённые, темы из файла.
// Это встроенные функции: чужой код Libre не загружает и не запускает.
import { h, clear, toast, modal } from './util.js';
import { state, on, setSetting } from './state.js';
import { icon } from './icons.js';
import { feat, glassOn } from './features.js';
import { userThemes, installTheme, useTheme, removeTheme, exportTheme, loadThemes } from './usertheme.js';
import { setGlobalWall, openWallpaperPicker } from './wallpaper.js';
import { switchLibre, openPage } from './settings.js';

const CATS = [['look', 'Оформление'], ['chats', 'Чаты'], ['music', 'Музыка'], ['privacy', 'Приватность'], ['net', 'Сеть'], ['speed', 'Оптимизация']];
// [настройка, название, описание, раздел, иконка, страница с параметрами]
const LIST = [
  ['glass', 'Стекло', 'Обои под всем окном, прозрачные панели', 'look', 'sparkle', 'look'],
  ['sideRail', 'Боковая полоса', 'Значки разделов слева от списка чатов', 'look', 'menu'],
  ['rowBanners', 'Баннеры в списке', 'Цвет и баннер профиля на строке чата', 'look', 'card'],
  ['snow', 'Снег', 'Снежинки поверх фона переписки', 'look', 'snow'],
  ['animatedEmoji', 'Живые эмодзи', 'Эмодзи без текста двигаются', 'look', 'emoji'],
  ['boldText', 'Жирный текст', 'Сообщения жирным шрифтом', 'look', 'edit'],
  ['timeSeconds', 'Время с секундами', 'Точное время под каждым сообщением', 'look', 'history'],
  ['quickTabs', 'Быстрые вкладки', 'Нужные чаты под перепиской, порядок меняется мышью', 'chats', 'folder'],
  ['stories', 'Истории', 'Кружки историй над списком чатов', 'chats', 'play'],
  ['inputCalc', 'Калькулятор', 'Считает примеры прямо в поле ввода', 'chats', 'add'],
  ['freeTranslate', 'Перевод без Premium', 'Google или Яндекс', 'chats', 'translate', 'translate'],
  ['antiDelete', 'Антиудаление', 'Удалённые собеседником сообщения остаются у вас', 'chats', 'delete'],
  ['keepHistory', 'История правок', 'Прежние версии изменённых сообщений', 'chats', 'history'],
  ['hideAds', 'Без рекламы', 'Спонсорские сообщения не загружаются', 'chats', 'close'],
  ['chatSounds', 'Звуки чата', 'При отправке и в открытом чате', 'chats', 'bell'],
  ['island', 'Музыкальный остров', 'Трек и строка песни в шапке чата', 'music', 'music'],
  ['chatLyrics', 'Текст на фоне', 'Слова песни позади сообщений, в такт', 'music', 'mic'],
  ['ambient', 'Подсветка Ambient', 'Окно подсвечено цветом обложки', 'music', 'palette'],
  ['lyricsOnline', 'Тексты из сети', 'Сервер Libre и lrclib.net', 'music', 'download'],
  ['musicStatus', 'Трек в «О себе»', 'Текущий трек виден в вашем профиле', 'music', 'person'],
  ['hideOnline', 'Скрыть «в сети»', 'Другие не видят, что вы онлайн', 'privacy', 'eye'],
  ['alwaysOnline', 'Всегда в сети', 'Онлайн, пока открыт Libre', 'privacy', 'devices'],
  ['invisibleRead', 'Невидимое чтение', 'Без галочек, пока не нажмёте «Прочитать»', 'privacy', 'eye'],
  ['hideTyping', 'Скрыть «печатает…»', 'Статус набора не отправляется', 'privacy', 'chat'],
  ['anonForward', 'Пересылка без автора', 'Копией, без «Переслано от»', 'privacy', 'forward'],
  ['stripExif', 'Без геоданных', 'EXIF удаляется из фото перед отправкой', 'privacy', 'image'],
  ['cleanLinks', 'Чистые ссылки', 'Без меток слежения', 'privacy', 'link'],
  ['streamer', 'Режим стримера', 'Скрывает номера и текст уведомлений', 'privacy', 'shield'],
  ['screenBlur', 'Размытие окна', 'Когда вы в другой программе', 'privacy', 'lock'],
  ['archiveLock', 'PIN на архив', 'Архив открывается по PIN', 'privacy', 'archive'],
  ['wsProxy', 'WebSocket-прокси', 'Прямо к серверам Telegram, как в браузере', 'net', 'link', 'proxy'],
  ['autoMtproto', 'Авто-MTProto', 'Сам ищет публичный прокси, когда связи нет', 'net', 'search', 'proxy'],
  ['fastUpload', 'Быстрая отправка', 'Файл уходит, пока вы пишете подпись', 'net', 'upload', 'proxy'],
  ['ramLimit', 'Ограничитель памяти', 'Чистит кэш, когда память кончается', 'speed', 'storage', 'optimize'],
  ['gpu', 'Аппаратное ускорение', 'Рисует видеокарта. Нужен перезапуск', 'speed', 'devices'],
];
const isOn = (k) => (state.settings[k] === undefined || state.settings[k] === null ? !!feat(k) : !!state.settings[k]);

let filter = 'all', cat = '', query = '', view = 'grid', pins = [], sort = 'cat';
let redraw = null;
on('settings', () => redraw?.());

export async function pagePlugins(box) {
  pins = (await window.libre.get('ui.pluginPins')) || [];
  await loadThemes();
  const side = h('nav', { class: 'pg-side', 'aria-label': 'Отборы' });
  const list = h('div', { class: 'pg-list' });
  const search = h('input', { type: 'text', placeholder: 'Найти плагин', value: query, spellcheck: 'false' });
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); draw(); });
  const order = h('select', { title: 'Порядок' }, [['cat', 'По разделам'], ['name', 'По имени'], ['on', 'Сначала включённые']].map(([v, l]) => h('option', { value: v, selected: sort === v }, l)));
  order.addEventListener('change', () => { sort = order.value; draw(); });
  const mode = h('button', { class: 'icon-btn', title: 'Сетка или список', onclick: () => { view = view === 'grid' ? 'list' : 'grid'; draw(); } }, icon('queue'));
  box.append(h('div', { class: 'pg' }, side, h('div', { class: 'pg-main' },
    h('div', { class: 'pg-top' }, h('label', { class: 'libre-search' }, icon('search', 20), search), order, mode, h('button', { class: 'btn primary', onclick: install }, 'Установить тему')), list)));

  async function install() {
    try {
      const t = await installTheme();
      if (!t) return;
      filter = 'themes';
      draw();
      if (await modal({ title: `Тема «${t.name}» установлена`, text: 'Включить её сейчас?' + (glassOn() ? ' «Стекло» выключится: у него свои цвета.' : ''), ok: 'Включить', cancel: 'Позже' })) apply(t);
    } catch (e) { toast(e.message, 'bad'); }
  }
  async function apply(t) {
    if (glassOn()) await setSetting('glass', false);
    if (t.wallpaper) await setGlobalWall({ blur: 0, motion: true, ...t.wallpaper });
    await useTheme(t);
    toast(`Тема «${t.name}» включена`);
  }
  const card = ([k, name, sub, c, ic, page]) => {
    const cb = h('input', { type: 'checkbox', checked: isOn(k), 'aria-label': name });
    cb.addEventListener('change', async () => {
      await switchLibre(k, cb.checked, cb);
      if (k === 'gpu' && await modal({ title: 'Перезапустить Libre?', text: 'Изменение вступит в силу после перезапуска.', ok: 'Перезапустить' })) window.libre.relaunch();
    });
    const pinned = pins.includes(k);
    return h('div', { class: 'pg-card' + (isOn(k) ? ' on' : ''), 'data-k': k },
      h('span', { class: 'pg-ic pg-' + c }, icon(ic, 22)),
      h('div', { class: 'pg-text' }, h('b', {}, name), h('span', {}, sub)),
      h('div', { class: 'pg-act' },
        page ? h('button', { class: 'icon-btn', title: 'Параметры', onclick: () => openPage(page) }, icon('settings', 18)) : null,
        h('button', { class: 'icon-btn' + (pinned ? ' on' : ''), title: pinned ? 'Открепить' : 'Закрепить', onclick: () => { pins = pinned ? pins.filter((x) => x !== k) : [...pins, k]; window.libre.set('ui.pluginPins', pins); draw(); } }, icon('pin', 18)),
        h('label', { class: 'switch' }, cb, h('span'))));
  };
  const themeCard = (t) => {
    const on2 = state.settings.userTheme === t.id && !glassOn();
    const dots = ['window', 'wallpaper', 'in', 'out', 'libre'].map((k) => t.colors[k]).filter(Boolean);
    return h('div', { class: 'pg-card' + (on2 ? ' on' : ''), 'data-theme-id': t.id },
      h('span', { class: 'pg-dots' }, dots.map((c) => h('i', { style: { background: c } }))),
      h('div', { class: 'pg-text' }, h('b', {}, t.name), h('span', {}, t.author ? 'Тема · ' + t.author : 'Тема из файла')),
      h('div', { class: 'pg-act' },
        h('button', { class: 'icon-btn', title: 'Удалить тему', onclick: async () => { if (await modal({ title: `Удалить тему «${t.name}»?`, text: 'Файл, из которого её установили, останется на месте.', ok: 'Удалить', danger: true })) { await removeTheme(t.id); draw(); } } }, icon('delete', 18)),
        h('button', { class: 'btn small' + (on2 ? '' : ' primary'), onclick: () => (on2 ? setSetting('userTheme', '') : apply(t)) }, on2 ? 'Выключить' : 'Включить')));
  };

  function draw() {
    if (!box.isConnected) { redraw = null; return; }
    const top = list.scrollTop;
    const nOn = LIST.filter(([k]) => isOn(k)).length;
    const item = (id, label, n, ic) => h('button', { class: 'pg-tab' + (filter === id ? ' on' : ''), onclick: () => { filter = id; cat = ''; draw(); } }, icon(ic, 20), h('span', {}, label), h('b', {}, String(n)));
    clear(side).append(h('div', { class: 'pg-h' }, 'Каталог'), item('all', 'Все', LIST.length, 'select'), item('on', 'Включённые', nOn, 'check'), item('off', 'Выключенные', LIST.length - nOn, 'close'), item('pin', 'Закреплённые', pins.length, 'pin'), item('themes', 'Темы', userThemes().length, 'palette'),
      h('div', { class: 'pg-h' }, 'Разделы'), ...CATS.map(([id, label]) => h('button', { class: 'pg-tab' + (cat === id ? ' on' : ''), onclick: () => { cat = cat === id ? '' : id; if (filter === 'themes') filter = 'all'; draw(); } }, h('span', {}, label), h('b', {}, String(LIST.filter((x) => x[3] === id).length)))));
    list.className = 'pg-list ' + view;
    if (filter === 'themes') {
      const t = userThemes().filter((x) => x.name.toLowerCase().includes(query));
      clear(list).append(...(t.length ? t.map(themeCard) : [h('div', { class: 'pg-none' }, 'Тем пока нет. Сохраните своё оформление в файл, поправьте цвета и установите — или возьмите готовую у друга.')]),
        h('div', { class: 'pg-foot' }, h('button', { class: 'btn', onclick: async () => {
          const r = await modal({ title: 'Сохранить оформление в файл', text: 'Цвета текущей темы, скругление и живые обои. Файл можно открыть в Блокноте.', fields: [{ name: 'name', label: 'Название', value: 'Моя тема', max: 60 }], ok: 'Сохранить' });
          if (r) try { if (await exportTheme(r.name.trim() || 'Моя тема')) toast('Тема сохранена'); } catch (e) { toast(e.message, 'bad'); }
        } }, 'Сохранить моё оформление в файл'), h('button', { class: 'btn', onclick: () => openWallpaperPicker(0) }, 'Обои')));
      return;
    }
    const items = LIST.filter(([k, name, sub, c]) => (filter === 'on' ? isOn(k) : filter === 'off' ? !isOn(k) : filter === 'pin' ? pins.includes(k) : true) && (!cat || c === cat) && (!query || (name + ' ' + sub).toLowerCase().includes(query)));
    if (sort === 'name') items.sort((a, b) => a[1].localeCompare(b[1], 'ru'));
    if (sort === 'on') items.sort((a, b) => isOn(b[0]) - isOn(a[0]));
    items.sort((a, b) => pins.includes(b[0]) - pins.includes(a[0]));
    clear(list).append(...(items.length ? items.map(card) : [h('div', { class: 'pg-none' }, filter === 'pin' && !query ? 'Закрепите нужное булавкой — оно будет первым в списке' : 'Ничего не нашлось')]));
    list.scrollTop = top;
  }
  redraw = draw;
  draw();
}
