// Чтобы ничего не приходилось угадывать: ошибки по-русски с советом, что нажать, короткие подсказки
// при первой встрече с функцией и страница «Помощь», которая сама проверяет Libre и предлагает исправить.
import { h, clear, toast, modal } from './util.js';
import { state, on, emit, setSetting } from './state.js';
import { icon } from './icons.js';
import { glassOn, perf, feat } from './features.js';

// ---------- подсказки: каждая показывается один раз ----------
// [id, где, текст, кнопка, что она делает, условие]
const go = (page) => { document.body.classList.add('has-chat'); emit('view', 'settings'); if (page) emit('settings-open', page); };
const TIPS = [
  ['glass', '#siderail [data-id="settings"], #dock [data-tab="settings"]', 'Libre открывается в режиме «Стекло»: живые обои под всем окном. Обычный вид Telegram включается одной кнопкой в «Интерфейсе».', 'Открыть «Интерфейс»', () => go('look'), glassOn],
  ['read', '#read-btn', 'Включена «Невидимка»: собеседник не видит, что вы прочитали. Нажмите «Прочитать», когда захотите отметить.', '', null, () => state.settings.invisibleRead],
  ['island', '.island', 'Здесь играющий трек. Нажмите — откроются перемотка, громкость и очередь.', '', null, () => feat('island')],
  ['tabs', '#quick-tabs .qt-add', 'Быстрые чаты: нажмите «+» или перетащите сюда чат из списка.', '', null, () => state.settings.quickTabs],
];
let shown = null, box = null, watch = 0;
const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; };

function closeTip(id) {
  clearInterval(watch);
  box?.remove();
  box = null;
  if (id && !shown.includes(id)) { shown.push(id); window.libre.set('ui.tips', shown); }
}
function nextTip() {
  if (!shown || document.hidden || document.querySelector('.modal-back, .viewer, .story-viewer, .ctx, #split-zone') || document.getElementById('app').hidden) return;
  if (box) return;
  for (const [id, sel, text, label, act, when] of TIPS) {
    if (shown.includes(id) || !when()) continue;
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (!el) continue;
    box = h('div', { class: 'tip', role: 'status', 'data-tip': id }, h('div', {}, text), h('div', { class: 'tip-act' },
      label ? h('button', { class: 'btn small', onclick: () => { closeTip(id); act(); } }, label) : null,
      h('button', { class: 'btn small ghost', onclick: () => closeTip(id) }, 'Понятно')));
    box.__at = el;
    document.body.append(box);
    const r = el.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight;
    const below = r.bottom + hh + 14 < innerHeight, x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    box.style.left = x + 'px';
    box.style.top = Math.max(36, below ? r.bottom + 10 : r.top - hh - 10) + 'px';
    box.style.setProperty('--ax', Math.max(14, Math.min(w - 14, r.left + r.width / 2 - x)) + 'px');
    box.classList.toggle('up', !below);
    // то, на что показывали, пропало или его закрыло окно — убираем и вернёмся к подсказке позже
    watch = setInterval(() => { if (!el.isConnected || !visible(el) || document.querySelector('.modal-back, .viewer')) closeTip(); }, 400);
    return;
  }
}
export async function initHints() {
  shown = (await window.libre.get('ui.tips')) || [];
  let t = 0;
  const soon = () => { clearTimeout(t); t = setTimeout(nextTip, 1500); };
  for (const ev of ['view', 'chat-opened', 'head-drawn', 'settings', 'ready']) on(ev, soon);
  addEventListener('resize', () => { closeTip(); soon(); });
}

// ---------- «Помощь»: проверка и исправление ----------
// каждая проверка возвращает [всё ли хорошо, что происходит, подпись кнопки, действие]
async function checks() {
  const { whyStill } = await import('./livewall.js');
  const { globalWall, openWallpaperPicker } = await import('./wallpaper.js');
  const s = state.settings;
  const set = (k, v) => async () => { await setSetting(k, v); };
  const net = await window.libre.net.status().catch(() => ({ online: true }));
  let w = globalWall();
  if (glassOn() && w.type === 'default') w = { ...w, type: 'style' };
  const still = whyStill(w), moves = ['style', 'live', 'video'].includes(w.type) || /\.gif$/i.test(w.path || '');
  const wall = still === 'perf' ? [false, 'Обои стоят на месте: выбран профиль «Турбо», он выключает всё движение.', 'Включить «Баланс»', set('perf', 'balance')]
    : still === 'motion' ? [false, 'Обои стоят на месте: выключено «Движение».', 'Включить движение', () => import('./wallpaper.js').then((m) => m.setGlobalWall({ ...globalWall(), motion: true }))]
      : still === 'gpu' || still === 'nogl' ? (s.gpu === false ? [false, 'Обои стоят на месте: выключено «Аппаратное ускорение».', 'Включить и перезапустить', async () => { await setSetting('gpu', true); window.libre.relaunch(); }]
          : [false, 'Windows не отдаёт Libre видеокарту, поэтому обои стоят. Обновите драйвер видеокарты и перезапустите компьютер.', 'Поставить картинку', () => openWallpaperPicker(0)])
          : moves ? [true, 'Обои движутся. Когда вы в другой программе, они замирают, чтобы не нагружать компьютер.'] : [true, 'Выбран неподвижный фон.', 'Выбрать живой', () => openWallpaperPicker(0)];
  const ghost = [s.invisibleRead && 'собеседники не видят прочтение', s.hideOnline && 'вас не видно в сети', s.hideTyping && 'не видно «печатает…»'].filter(Boolean);
  return [
    ['proxy', 'Связь с Telegram', net.online ? [true, 'Libre на связи.'] : [false, 'Нет связи с Telegram. Проверьте интернет; если он есть, включите обход блокировки.', 'Обойти блокировку', async () => { await setSetting('wsProxy', true); toast('Подключаюсь через WebSocket…'); await window.libre.net.force('ws'); }]],
    ['image', 'Живые обои', wall],
    ['eye', 'Невидимка', ghost.length ? [null, 'Включена: ' + ghost.join(', ') + '.', 'Выключить', async () => { for (const k of ['invisibleRead', 'hideOnline', 'hideTyping']) await setSetting(k, false); }] : [true, 'Выключена, всё как в обычном Telegram.']],
    ['bell', 'Уведомления', s.notify === false ? [false, 'Выключены в Libre.', 'Включить', set('notify', true)] : [true, 'Включены. Не видите их? Проверьте «Не беспокоить» в Windows.', 'Показать пробное', async () => { const n = await import('./notify.js'); await n.showNotice({ chat: null, title: 'Libre', body: 'Уведомления работают' }); }]],
    ['volume', 'Звук сообщений', s.notifySound === false || s.soundVolume === 0 ? [false, 'Выключен.', 'Включить', async () => { await setSetting('notifySound', true); if (!s.soundVolume) await setSetting('soundVolume', 80); }] : [true, 'Включён.', 'Проверить', () => import('./notify.js').then((n) => n.playSound('in'))]],
    ['music', 'Тексты песен', s.lyricsOnline === false ? [false, 'Поиск в сети выключен, поэтому слов за перепиской нет.', 'Включить', set('lyricsOnline', true)] : [true, 'Ищутся сами. Если слов нет, значит, для этого трека их не нашлось. На паузе слова скрываются.']],
    ['devices', 'Скорость', s.gpu === false ? [false, 'Окно рисует процессор, возможны рывки.', 'Включить видеокарту', async () => { await setSetting('gpu', true); window.libre.relaunch(); }] : [true, `Профиль «${perf().name}». Компьютер шумит или Libre тормозит? Выберите «Слабый ПК».`, 'Профили', () => go('optimize')]],
  ];
}

const HOWTO = [
  ['Вернуть обычный вид Telegram', 'Настройки → Интерфейс → выключите «Стекло».', 'Открыть', () => go('look')],
  ['Поставить другие обои', 'Живые, градиент, картинка или своё видео.', 'Выбрать', () => import('./wallpaper.js').then((m) => m.openWallpaperPicker(0))],
  ['Открыть два чата рядом', 'Перетащите чат из списка на правую половину окна или откройте меню чата (три точки) → «Открыть рядом».'],
  ['Отметить чат прочитанным в «Невидимке»', 'Кнопка «Прочитать» в шапке чата.'],
  ['Добавить свой плагин', 'Плагины → «Добавить». Подходят и плагины из Libre для Android. Там же — заготовка, чтобы сделать свой.', 'Открыть', () => go('plugins')],
  ['Перенести музыку с телефона', 'Музыка → Плейлисты → «С телефона».', 'Открыть', () => emit('view', 'music')],
  ['Найти чат или сообщение', 'Ctrl+K — поиск по чатам, Ctrl+F — в открытом чате.'],
];

export async function pageHelp(page) {
  const list = h('div', { class: 'help-list' }), top = h('div', { class: 'help-top' });
  const draw = async () => {
    const rows = await checks();
    if (!page.isConnected) return;
    const bad = rows.filter((r) => r[2][0] === false).length;
    clear(top).append(h('span', { class: 'help-ic ' + (bad ? 'bad' : 'ok') }, icon(bad ? 'info' : 'check', 26)), h('div', {}, h('b', {}, bad ? `Можно исправить: ${bad}` : 'Всё работает'), h('span', { class: 'muted small' }, bad ? 'Нажмите кнопку рядом — Libre сделает остальное сам.' : 'Libre проверил себя и проблем не нашёл.')),
      h('button', { class: 'btn small', onclick: draw }, 'Проверить ещё раз'));
    clear(list).append(...rows.map(([ic, name, [ok, text, label, act]]) => h('div', { class: 'help-row' + (ok === false ? ' bad' : ''), 'data-check': ic },
      h('span', { class: 'help-ic ' + (ok === false ? 'bad' : ok === null ? 'note' : 'ok') }, icon(ic === 'proxy' ? 'link' : ic, 22)),
      h('div', {}, h('b', {}, name), h('span', { class: 'muted small' }, text)),
      label ? h('button', { class: 'btn small' + (ok === false ? ' primary' : ''), onclick: async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try { await act(); } catch (er) { toast(er.message, 'bad'); }
        b.disabled = false;
        if (page.isConnected) draw();
      } }, label) : null)));
  };
  page.append(top, list, h('h3', {}, 'Как сделать'), h('div', { class: 'help-list' }, HOWTO.map(([q, a, label, act]) => h('div', { class: 'help-row' }, h('span', { class: 'help-ic' }, icon('info', 22)), h('div', {}, h('b', {}, q), h('span', { class: 'muted small' }, a)), label ? h('button', { class: 'btn small', onclick: act }, label) : null))));
  await draw();
  const off = on('settings', () => (page.isConnected ? draw() : off()));
}

// первый запуск после обновления: окно изменилось — объясняем и даём сразу вернуть прежнее
export async function glassNotice() {
  if (!glassOn() || (await window.libre.get('ui.glassNotice'))) return;
  await window.libre.set('ui.glassNotice', true);
  if (!(await window.libre.get('ui.wasClassic'))) return;
  const ok = await modal({ title: 'У Libre новый вид', text: 'Теперь по умолчанию включено «Стекло»: живые обои под всем окном и прозрачные панели. Прежний вид можно вернуть сейчас или позже в Настройках → Интерфейс.', ok: 'Оставить', cancel: 'Вернуть прежний' });
  if (!ok) await setSetting('glass', false);
}
