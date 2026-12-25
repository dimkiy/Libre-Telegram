// Вход как в Telegram: страна и номер → код → облачный пароль (с восстановлением) → регистрация.
// Дополнительно — быстрый вход по QR-коду с телефона.
import { h, clear, toast } from './util.js';
import { td, on } from './state.js';
import { openProxyWindow } from './settings.js';

const root = () => document.getElementById('auth');
const regionName = (() => {
  try {
    const dn = new Intl.DisplayNames(['ru'], { type: 'region' });
    return (c) => { try { return dn.of(c.country_code) || c.name; } catch { return c.name; } };
  } catch {
    return (c) => c.name;
  }
})();

let mode = 'phone';          // 'phone' | 'qr'
let editingPhone = false;    // «Изменить номер» на экране кода
let lastPhone = '';          // номер, на который отправлен код (для повторного ввода)
let countries = [];          // [{ country_code, calling_codes, title }]
let homeCountry = 'RU';
let codeTimer = null;
let lastState = null;

// ---------- связь с Telegram ----------
// Без связи TDLib держит запрос бесконечно и не возвращает ошибку. Поэтому на экране входа видно,
// есть ли связь, и прокси можно настроить ещё до входа.
const NET_WAIT = 6000;       // столько молча ждём подключения
const SLOW_WAIT = 8000;      // столько ждём ответа на кнопку, прежде чем объяснить задержку
let conn = 'connectionStateConnecting';
let offlineSince = Date.now();
let netTimer = 0;
const netBar = h('div', { class: 'auth-net', role: 'status' });
const online = () => conn === 'connectionStateReady' || conn === 'connectionStateUpdating';

export function authConnection(st) {
  const was = online();
  conn = st?._ || conn;
  if (was && !online()) offlineSince = Date.now();
  if (online()) {
    clearTimeout(wakeTimer);
    wakeTimer = 0;
    wakeCount = 0;
    if (!root().hidden) loadCountries();
  } else scheduleWake();
  drawNet();
}

// TDLib после неудачных попыток сам не переподключается, поэтому на шаге номера перезапускаем движок:
// сразу при смене прокси и время от времени, пока связи нет (вдруг человек включил VPN).
const WAKE = [20000, 40000, 60000];
let wakeTimer = 0;
let wakeCount = 0;
let reconnecting = false;
let reconnectAgain = false;  // прокси сменили, пока движок перезапускался
let resumed = [];            // запросы, которые повторим после перезапуска
const phoneStep = () => lastState?._ === 'authorizationStateWaitPhoneNumber' && !root().hidden;

function scheduleWake() {
  if (wakeTimer || online() || !phoneStep()) return;
  wakeTimer = setTimeout(() => { wakeTimer = 0; if (!online()) reconnect(); }, WAKE[Math.min(wakeCount++, WAKE.length - 1)]);
}

function endReconnect() {
  reconnecting = false;
  if (reconnectAgain) {
    reconnectAgain = false;
    if (phoneStep()) { reconnect(); return; }
  }
  resumed.splice(0).forEach((f) => f());
  scheduleWake();
}

async function reconnect() {
  if (reconnecting) { reconnectAgain = true; return; }
  if (!phoneStep()) return;
  clearTimeout(wakeTimer);
  wakeTimer = 0;
  reconnecting = true;
  const started = await window.libre.restart().catch(() => false);
  if (!started) endReconnect();
}

on('proxy-changed', reconnect);

// запрос на шаге номера: переживает перезапуск движка
async function tdResume(req) {
  for (;;) {
    try { return await td(req); } catch (e) {
      if (!reconnecting) throw e;
      await new Promise((r) => resumed.push(r));
    }
  }
}

function drawNet() {
  clearTimeout(netTimer);
  const left = offlineSince + NET_WAIT - Date.now();
  const bad = !online() && left <= 0;
  if (!online() && left > 0) netTimer = setTimeout(drawNet, left + 50);
  netBar.classList.toggle('bad', bad);
  clear(netBar).append(...[
    online() ? null : h('span', {}, bad
      ? 'Нет связи с Telegram. Проверьте интернет. Если Telegram недоступен в вашей сети, включите VPN или настройте прокси. Если VPN уже включён, переключите его в режим TUN (весь трафик).'
      : 'Подключение к Telegram…'),
    link('Настроить прокси', () => openProxyWindow()),
  ].filter(Boolean));
}

export function showStartError(message) {
  screen('Не удалось запустить Libre', 'Движок Telegram не загрузился. Скачайте Libre заново со страницы релизов. Если не поможет, пришлите разработчику текст ошибки:',
    h('p', { class: 'muted small' }, String(message || 'неизвестная ошибка')));
  netBar.remove();
}

// ---------- общие элементы ----------

function screen(title, sub, ...body) {
  clearInterval(codeTimer);
  clear(root()).append(h('div', { class: 'auth-card' },
    h('div', { class: 'logo' }, 'Libre'),
    h('h2', {}, title),
    sub ? (typeof sub === 'string' ? h('p', { class: 'muted' }, sub) : sub) : null,
    ...body,
    netBar));
  drawNet();
  root().hidden = false;
  root().querySelector('input:not([type=hidden])')?.focus();
}

function busyForm(onSubmit, ...children) {
  const err = h('div', { class: 'error' });
  const wait = h('div', { class: 'auth-wait muted small', role: 'status' });
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    if (btn?.disabled) return;
    err.textContent = '';
    const label = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = 'Подождите…'; }
    const slow = setTimeout(() => {
      wait.textContent = online() ? 'Telegram отвечает дольше обычного…' : (phoneStep() ? 'Запрос отправится сам, как только появится связь с Telegram.' : 'Ждём связи с Telegram. Если это надолго, перезапустите Libre.');
    }, SLOW_WAIT);
    try {
      await onSubmit(Object.fromEntries(new FormData(form)), form);
    } catch (ex) {
      err.textContent = humanError(ex.message);
      form.querySelector('input')?.select?.();
    } finally {
      clearTimeout(slow);
      wait.textContent = '';
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  } }, ...children, err, wait);
  return form;
}

const submit = (text) => h('button', { class: 'btn primary wide', type: 'submit' }, text);
const link = (text, onclick) => h('button', { type: 'button', class: 'auth-link', onclick }, text);
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

function humanError(m) {
  m = String(m || '');
  const wait = m.match(/(?:FLOOD_WAIT_|retry after )(\d+)/i);
  if (wait) {
    const s = Number(wait[1]);
    return 'Слишком много попыток. Повторите через ' + (s >= 3600 ? Math.ceil(s / 3600) + ' ч' : s >= 60 ? Math.ceil(s / 60) + ' мин' : s + ' с') + '.';
  }
  const map = {
    PHONE_NUMBER_INVALID: 'Неверный номер телефона. Проверьте код страны.',
    PHONE_NUMBER_BANNED: 'Этот номер заблокирован в Telegram.',
    PHONE_NUMBER_FLOOD: 'Слишком много попыток входа с этим номером. Попробуйте позже.',
    PHONE_CODE_INVALID: 'Неверный код.',
    PHONE_CODE_EMPTY: 'Введите код.',
    PHONE_CODE_EXPIRED: 'Код устарел. Запросите новый.',
    PASSWORD_HASH_INVALID: 'Неверный пароль.',
    PHONE_PASSWORD_FLOOD: 'Слишком много попыток ввода пароля. Попробуйте позже.',
    CODE_INVALID: 'Неверный код.',
    FIRSTNAME_INVALID: 'Введите имя.',
    API_ID_PUBLISHED_FLOOD: 'Telegram заблокировал ключи API этой сборки, потому что они опубликованы в открытом доступе. Сборке нужны собственные ключи с my.telegram.org.',
    API_ID_INVALID: 'Неверные ключи API в этой сборке.',
    AUTH_RESTART: 'Telegram попросил начать вход заново.',
  };
  for (const [k, v] of Object.entries(map)) if (m.includes(k)) return v;
  return m;
}

// ---------- страны ----------

// Флаг из кода страны (региональные индикаторы) — рисуется цветным набором эмодзи.
const flagOf = (c) => (c?.country_code?.length === 2 ? String.fromCodePoint(...[...c.country_code.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '🌐');

// Пока Telegram не прислал полный список (медленная сеть, первое подключение), работаем с базовым —
// экран входа появляется сразу и не ждёт сети.
const FALLBACK = [
  ['RU', '7', 'Russia'], ['KZ', '7', 'Kazakhstan'], ['UA', '380', 'Ukraine'], ['BY', '375', 'Belarus'], ['UZ', '998', 'Uzbekistan'],
  ['KG', '996', 'Kyrgyzstan'], ['TJ', '992', 'Tajikistan'], ['AM', '374', 'Armenia'], ['AZ', '994', 'Azerbaijan'], ['GE', '995', 'Georgia'],
  ['MD', '373', 'Moldova'], ['TR', '90', 'Turkey'], ['DE', '49', 'Germany'], ['PL', '48', 'Poland'], ['US', '1', 'USA'], ['GB', '44', 'United Kingdom'],
  ['IL', '972', 'Israel'], ['AE', '971', 'United Arab Emirates'], ['CN', '86', 'China'], ['IN', '91', 'India'],
].map(([cc, code, en]) => ({ country_code: cc, calling_codes: [code], name: en, english_name: en, is_hidden: false }));
countries = FALLBACK.map((c) => ({ ...c, title: regionName(c) })).sort((a, b) => a.title.localeCompare(b.title, 'ru'));
let countriesFull = false;
let countriesLoading = null;
let onCountries = null;      // обновить открытый экран, когда придёт полный список

function loadCountries() {
  if (countriesFull) return Promise.resolve();
  if (!countriesLoading) {
    countriesLoading = (async () => {
      try {
        const [list, home] = await Promise.all([
          td({ _: 'getCountries' }),
          td({ _: 'getCountryCode' }).catch(() => null),
        ]);
        const full = list.countries
          .filter((c) => !c.is_hidden && c.calling_codes?.length)
          .map((c) => ({ ...c, title: regionName(c) }))
          .sort((a, b) => a.title.localeCompare(b.title, 'ru'));
        if (full.length) { countries = full; countriesFull = true; }
        if (home?.text) homeCountry = home.text;
        onCountries?.();
      } catch { /* остаёмся с базовым списком */ }
      countriesLoading = null;
    })();
  }
  return countriesLoading;
}

function countryForCode(code, preferred) {
  if (!code) return null;
  const matches = countries.filter((c) => c.calling_codes.includes(code));
  return matches.find((c) => c.country_code === preferred) || matches.find((c) => c.country_code === homeCountry) || matches[0] || null;
}

// ---------- номер телефона ----------

let phoneSeq = 0;
async function phoneScreen() {
  mode = 'phone';
  const seq = ++phoneSeq;
  const state0 = lastState;
  // ждём список стран не дольше 2,5 с — дальше экран показывается с базовым списком
  await Promise.race([loadCountries(), new Promise((r) => setTimeout(r, 2500))]);
  // пока ждали, экран открыли ещё раз или вход ушёл дальше — не затираем его
  if (seq !== phoneSeq || lastState !== state0) return;
  const home = countries.find((c) => c.country_code === homeCountry) || countryForCode('7');
  let country = home || null;
  let picker = null;
  let codeTouched = false;

  const flag = h('span', { class: 'cp-flag' });
  const cname = h('span', { class: 'cp-name' });
  const countryBtn = h('button', { type: 'button', class: 'country-btn', onclick: () => togglePicker() }, flag, cname, h('span', { class: 'cp-arrow' }, '▾'));
  const codeIn = h('input', { class: 'code-in', value: '+' + (country?.calling_codes[0] || ''), inputmode: 'tel', autocomplete: 'off', 'aria-label': 'Код страны' });
  const numIn = h('input', { class: 'num-in', name: 'number', inputmode: 'tel', autocomplete: 'tel-national', placeholder: '000 000 00 00', 'aria-label': 'Номер телефона' });

  const showCountry = () => {
    flag.textContent = flagOf(country);
    cname.textContent = country?.title || 'Выберите страну';
    cname.classList.toggle('muted', !country);
  };
  showCountry();

  let fmtSeq = 0;
  async function reformat() {
    const code = codeIn.value.replace(/\D/g, '');
    const digits = numIn.value.replace(/\D/g, '');
    const atEnd = numIn.selectionStart === numIn.value.length;
    if (!code || !digits || !atEnd) return;
    const seq = ++fmtSeq;
    try {
      const info = await td({ _: 'getPhoneNumberInfo', phone_number_prefix: code + digits });
      if (seq !== fmtSeq || info.country_calling_code !== code) return;
      const f = info.formatted_phone_number.replace(/-/g, ' ').trim();
      if (f && f.replace(/\D/g, '') === digits) numIn.value = f;
    } catch { /* формат необязателен */ }
  }

  onCountries = () => {
    if (!document.body.contains(codeIn)) { onCountries = null; return; }
    const code = codeIn.value.replace(/\D/g, '');
    if (!codeTouched && !numIn.value) {
      // пользователь ещё ничего не ввёл — ставим страну, определённую по IP
      country = countries.find((c) => c.country_code === homeCountry) || countryForCode(code);
      if (country) codeIn.value = '+' + country.calling_codes[0];
    } else {
      country = countryForCode(code, country?.country_code);
    }
    showCountry();
  };
  codeIn.addEventListener('input', () => {
    codeTouched = true;
    let code = codeIn.value.replace(/\D/g, '').slice(0, 4);
    codeIn.value = '+' + code;
    country = countryForCode(code, country?.country_code);
    showCountry();
    // код набран полностью (нет более длинных кодов с таким началом) — переходим к номеру
    const longer = countries.some((c) => c.calling_codes.some((cc) => cc.length > code.length && cc.startsWith(code)));
    if (country && !longer) numIn.focus();
    reformat();
  });
  codeIn.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && codeIn.value === '+') e.preventDefault();
  });

  numIn.addEventListener('input', async () => {
    const v = numIn.value;
    if (v.trim().startsWith('+')) {
      // вставили номер целиком: +79001234567
      const all = v.replace(/\D/g, '');
      try {
        const info = await td({ _: 'getPhoneNumberInfo', phone_number_prefix: all });
        if (info.country_calling_code) {
          codeTouched = true;
          codeIn.value = '+' + info.country_calling_code;
          country = info.country ? (countries.find((c) => c.country_code === info.country.country_code) || country) : countryForCode(info.country_calling_code);
          showCountry();
          numIn.value = all.slice(info.country_calling_code.length);
        }
      } catch { /* оставляем как есть */ }
    } else {
      numIn.value = v.replace(/[^\d\s-]/g, '');
    }
    reformat();
  });
  numIn.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && numIn.selectionStart === 0 && numIn.selectionEnd === 0) codeIn.focus();
  });

  function togglePicker() {
    if (picker) { picker.remove(); picker = null; return; }
    const search = h('input', { class: 'cp-search', placeholder: 'Поиск страны', autocomplete: 'off' });
    const list = h('div', { class: 'cp-list' });
    const fill = () => {
      const q = search.value.trim().toLowerCase().replace(/^\+/, '');
      clear(list);
      const found = countries.filter((c) => !q || c.title.toLowerCase().includes(q) || c.english_name.toLowerCase().includes(q) || c.calling_codes.some((cc) => cc.startsWith(q)));
      for (const c of found.slice(0, 300)) {
        list.append(h('button', { type: 'button', class: 'cp-item' + (c === country ? ' on' : ''), onclick: () => {
          country = c;
          codeTouched = true;
          codeIn.value = '+' + c.calling_codes[0];
          showCountry();
          togglePicker();
          numIn.focus();
          reformat();
        } }, h('span', { class: 'cp-flag' }, flagOf(c)), h('span', { class: 'cp-name' }, c.title), h('span', { class: 'cp-code' }, '+' + c.calling_codes[0])));
      }
      if (!found.length) list.append(h('div', { class: 'empty small' }, 'Ничего не найдено'));
    };
    search.addEventListener('input', fill);
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') togglePicker();
      if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.cp-item')?.click(); }
    });
    picker = h('div', { class: 'country-picker' }, search, list);
    countryBtn.after(picker);
    fill();
    search.focus();
    list.querySelector('.cp-item.on')?.scrollIntoView({ block: 'center' });
  }

  const form = busyForm(async () => {
    const code = codeIn.value.replace(/\D/g, '');
    const digits = numIn.value.replace(/\D/g, '');
    if (!code) throw new Error('Укажите код страны.');
    if (digits.length < 4) throw new Error('Введите номер телефона.');
    lastPhone = '+' + code + digits;
    editingPhone = false;
    await tdResume({ _: 'setAuthenticationPhoneNumber', phone_number: lastPhone, settings: null });
  },
  countryBtn,
  h('div', { class: 'phone-row' }, codeIn, numIn),
  submit('Продолжить'));

  screen('Ваш номер телефона', 'Проверьте код страны и введите свой номер телефона.',
    form,
    h('div', { class: 'auth-links' }, link('Быстрый вход по QR-коду', () => startQr())));

  if (lastPhone && lastPhone.startsWith(codeIn.value)) numIn.value = lastPhone.slice(codeIn.value.length);
  numIn.focus();
  reformat();
}

// ---------- QR-код ----------

async function startQr() {
  mode = 'qr';
  screen('Быстрый вход по QR-коду', '', h('div', { class: 'qr-wait' }, 'Готовим QR-код…'));
  try {
    await tdResume({ _: 'requestQrCodeAuthentication', other_user_ids: [] });
  } catch (e) {
    mode = 'phone';
    await phoneScreen();
    toast(humanError(e.message), 'bad');
  }
}

async function qrScreen(link_) {
  let svg = '';
  try { svg = await window.libre.qrSvg(link_); } catch { /* покажем ссылку */ }
  if (lastState?._ !== 'authorizationStateWaitOtherDeviceConfirmation') return; // пока рисовали, состояние сменилось
  const box = h('div', { class: 'qr-box' });
  if (svg) {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    if (doc?.tagName?.toLowerCase() === 'svg') box.append(document.importNode(doc, true));
  }
  box.append(h('div', { class: 'qr-logo' }, 'L'));
  screen('Быстрый вход по QR-коду', '',
    box,
    h('ol', { class: 'qr-steps' },
      h('li', {}, 'Откройте Telegram или Libre на телефоне'),
      h('li', {}, 'Перейдите в ', h('b', {}, 'Настройки → Устройства → Подключить устройство')),
      h('li', {}, 'Наведите камеру телефона на этот экран')),
    h('div', { class: 'auth-links' }, link('Войти по номеру телефона', async () => {
      mode = 'phone';
      screen('Вход по номеру', '', h('div', { class: 'qr-wait' }, 'Подождите…'));
      // из режима QR TDLib возвращается к номеру только через сброс неавторизованной сессии
      try { await td({ _: 'logOut' }); } catch { phoneScreen(); }
    })));
}

// ---------- код ----------

function codeText(type, phone) {
  switch (type?._) {
    case 'authenticationCodeTypeTelegramMessage': return 'Мы отправили код в приложение Telegram на другом вашем устройстве.';
    case 'authenticationCodeTypeSms': return 'Мы отправили SMS с кодом на номер ' + phone + '.';
    case 'authenticationCodeTypeSmsWord': return 'Мы отправили SMS со словом-кодом. Оно начинается на «' + type.first_letter + '».';
    case 'authenticationCodeTypeSmsPhrase': return 'Мы отправили SMS с фразой-кодом' + (type.first_word ? ', первое слово — «' + type.first_word + '»' : '') + '.';
    case 'authenticationCodeTypeCall': return 'Мы звоним на ваш номер и продиктуем код.';
    case 'authenticationCodeTypeFlashCall':
    case 'authenticationCodeTypeMissedCall': return 'Мы позвоним на ваш номер. Код — последние цифры номера, с которого поступит звонок.';
    case 'authenticationCodeTypeFragment': return 'Код отправлен на анонимный номер в Fragment.';
    default: return 'Мы отправили код подтверждения.';
  }
}

function nextText(type) {
  switch (type?._) {
    case 'authenticationCodeTypeSms':
    case 'authenticationCodeTypeSmsWord':
    case 'authenticationCodeTypeSmsPhrase': return ['Отправим код по SMS через', 'Отправить код по SMS'];
    case 'authenticationCodeTypeCall': return ['Позвоним вам через', 'Позвонить с кодом'];
    case 'authenticationCodeTypeFlashCall':
    case 'authenticationCodeTypeMissedCall': return ['Позвоним вам через', 'Получить код звонком'];
    case 'authenticationCodeTypeFragment': return ['Код в Fragment через', 'Получить код в Fragment'];
    default: return ['Новый код через', 'Отправить код ещё раз'];
  }
}

async function prettyPhone(p) {
  try {
    const info = await td({ _: 'getPhoneNumberInfo', phone_number_prefix: p.replace(/\D/g, '') });
    if (info.country_calling_code) return '+' + info.country_calling_code + ' ' + info.formatted_phone_number.replace(/-/g, ' ');
  } catch { /* как есть */ }
  return p;
}

async function codeScreen(st) {
  const info = st.code_info || {};
  const type = info.type || {};
  const phone = await prettyPhone(info.phone_number || lastPhone);
  if (lastState !== st) return;
  const isWord = type._ === 'authenticationCodeTypeSmsWord' || type._ === 'authenticationCodeTypeSmsPhrase';
  const len = Number(type.length) || 0;
  const input = h('input', { name: 'code', class: isWord ? 'word-in' : 'otp-in', autocomplete: 'one-time-code', inputmode: isWord ? 'text' : 'numeric', placeholder: isWord ? 'Слово из SMS' : len ? '–'.repeat(len) : 'Код', maxlength: isWord ? 64 : (len || 12), 'aria-label': 'Код' });

  const form = busyForm(async ({ code }) => {
    const c = isWord ? code.trim() : code.replace(/\D/g, '');
    if (!c) throw new Error('PHONE_CODE_EMPTY');
    await td({ _: 'checkAuthenticationCode', code: c });
  }, field('Код', input), submit('Далее'));

  if (!isWord) {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
      if (len && input.value.length === len) form.requestSubmit();
    });
  }

  const resendBox = h('div', { class: 'resend' });
  if (info.next_type) {
    const [waitT, nowT] = nextText(info.next_type);
    let left = Number(info.timeout) || 0;
    const resend = link(nowT, async () => {
      resend.disabled = true;
      try { await td({ _: 'resendAuthenticationCode', reason: null }); toast('Код отправлен'); } catch (e) { toast(humanError(e.message), 'bad'); resend.disabled = false; }
    });
    const tick = () => {
      clear(resendBox);
      if (left > 0) resendBox.append(h('span', { class: 'muted' }, `${waitT} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`));
      else { resendBox.append(resend); clearInterval(codeTimer); }
      left--;
    };
    const timerStart = () => { tick(); if (left >= 0) codeTimer = setInterval(tick, 1000); };
    queueMicrotask(timerStart);
  }

  const fragment = type._ === 'authenticationCodeTypeFragment' && type.url
    ? link('Открыть Fragment', () => window.libre.openLink(type.url)) : null;

  screen(phone,
    h('p', { class: 'muted' }, codeText(type, phone)),
    form,
    resendBox,
    h('div', { class: 'auth-links' }, fragment, link('Изменить номер', () => { editingPhone = true; phoneScreen(); })));
}

// ---------- облачный пароль ----------

function passwordScreen(st) {
  const pass = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', 'aria-label': 'Пароль' });
  const eye = h('button', { type: 'button', class: 'eye-btn', title: 'Показать пароль', onclick: () => { pass.type = pass.type === 'password' ? 'text' : 'password'; pass.focus(); } }, '👁');
  screen('Облачный пароль',
    h('p', { class: 'muted' }, 'На аккаунте включена двухэтапная аутентификация. Введите облачный пароль.'),
    busyForm(async ({ password }) => {
      if (!password) throw new Error('Введите пароль.');
      await td({ _: 'checkAuthenticationPassword', password });
    },
    h('label', { class: 'field' }, h('span', {}, st.password_hint ? 'Пароль (подсказка: ' + st.password_hint + ')' : 'Пароль'), h('div', { class: 'pass-wrap' }, pass, eye)),
    submit('Войти')),
    h('div', { class: 'auth-links' }, link('Забыли пароль?', () => forgotPassword(st)), link('Изменить номер', () => { editingPhone = true; phoneScreen(); })));
}

async function forgotPassword(st) {
  if (!st.has_recovery_email_address) {
    screen('Восстановление пароля',
      h('p', { class: 'muted' }, 'К аккаунту не привязана почта для восстановления. Вспомните пароль или войдите на устройстве, где вы уже авторизованы: там пароль можно сменить в настройках конфиденциальности.'),
      h('div', { class: 'auth-links' }, link('Назад к паролю', () => passwordScreen(st))));
    return;
  }
  try {
    await td({ _: 'requestAuthenticationPasswordRecovery' });
  } catch (e) {
    toast(humanError(e.message), 'bad');
    return;
  }
  const code = h('input', { name: 'code', class: 'otp-in', inputmode: 'numeric', autocomplete: 'one-time-code', 'aria-label': 'Код из письма' });
  screen('Код из письма',
    h('p', { class: 'muted' }, 'Мы отправили код на ' + (st.recovery_email_address_pattern || 'почту для восстановления') + '.'),
    busyForm(async ({ code: c }) => {
      c = c.trim();
      await td({ _: 'checkAuthenticationPasswordRecoveryCode', recovery_code: c });
      newPasswordScreen(st, c);
    }, field('Код', code), submit('Далее')),
    h('div', { class: 'auth-links' }, link('Назад к паролю', () => passwordScreen(st))));
}

function newPasswordScreen(st, code) {
  screen('Новый пароль',
    h('p', { class: 'muted' }, 'Придумайте новый облачный пароль. Оставьте поля пустыми, чтобы отключить пароль.'),
    busyForm(async ({ p1, p2, hint }) => {
      if (p1 !== p2) throw new Error('Пароли не совпадают.');
      await td({ _: 'recoverAuthenticationPassword', recovery_code: code, new_password: p1, new_hint: hint || '' });
    },
    field('Новый пароль', h('input', { name: 'p1', type: 'password', autocomplete: 'new-password' })),
    field('Повторите пароль', h('input', { name: 'p2', type: 'password', autocomplete: 'new-password' })),
    field('Подсказка (необязательно)', h('input', { name: 'hint' })),
    submit('Сохранить и войти')));
}

// ---------- регистрация ----------

function registrationScreen(st) {
  const tos = st.terms_of_service?.text?.text;
  screen('Ваше имя', 'Этот номер ещё не зарегистрирован в Telegram. Укажите имя, чтобы создать аккаунт.',
    busyForm(async ({ first, last }) => {
      if (!first.trim()) throw new Error('FIRSTNAME_INVALID');
      await td({ _: 'registerUser', first_name: first.trim(), last_name: (last || '').trim(), disable_notification: false });
    },
    field('Имя', h('input', { name: 'first', autocomplete: 'given-name' })),
    field('Фамилия (необязательно)', h('input', { name: 'last', autocomplete: 'family-name' })),
    submit('Зарегистрироваться')),
    tos ? h('p', { class: 'muted small' }, 'Регистрируясь, вы принимаете ', link('Условия использования', () => {
      screen('Условия использования', h('div', { class: 'tos' }, tos), h('div', { class: 'auth-links' }, link('Назад', () => registrationScreen(st))));
    }), ' Telegram.') : null,
    h('div', { class: 'auth-links' }, link('Изменить номер', () => { editingPhone = true; phoneScreen(); })));
}

// ---------- запасной путь: сборка без ключей ----------

export function showSetup() {
  screen('Ключи Telegram API', 'В эту сборку не вшиты ключи приложения. Обычно их вшивают при сборке (npm run dist), и этот экран не появляется. Ключи берутся на my.telegram.org → API development tools.',
    busyForm(async (v) => {
      await window.libre.saveSetup(v);
      root().hidden = true;
    },
    field('api_id', h('input', { name: 'apiId', inputmode: 'numeric', placeholder: '1234567', autocomplete: 'off' })),
    field('api_hash', h('input', { name: 'apiHash', placeholder: '0123456789abcdef0123456789abcdef', autocomplete: 'off' })),
    submit('Сохранить')),
    h('div', { class: 'auth-links' }, link('Открыть my.telegram.org', () => window.libre.openLink('https://my.telegram.org/apps'))));
}

// ---------- переключение состояний ----------

export function renderAuth(st) {
  if (reconnecting) {
    // перезапуск движка человеку не показываем: экран и введённый номер остаются на месте
    if (/(LoggingOut|Closing|Closed|WaitTdlibParameters)$/.test(st._)) return;
    lastState = st;
    endReconnect();
    if (st._ === 'authorizationStateWaitPhoneNumber' && (mode === 'qr' || root().querySelector('.num-in'))) return;
  }
  lastState = st;
  if (st._ !== 'authorizationStateWaitCode' && st._ !== 'authorizationStateWaitPassword' && st._ !== 'authorizationStateWaitRegistration') editingPhone = false;
  if (editingPhone) return; // пользователь меняет номер — не перебиваем экран
  switch (st._) {
    case 'authorizationStateWaitPhoneNumber':
      if (mode === 'qr') startQr();
      else phoneScreen().then(scheduleWake);
      break;
    case 'authorizationStateWaitOtherDeviceConfirmation':
      qrScreen(st.link);
      break;
    case 'authorizationStateWaitCode':
      codeScreen(st);
      break;
    case 'authorizationStateWaitPassword':
      passwordScreen(st);
      break;
    case 'authorizationStateWaitRegistration':
      registrationScreen(st);
      break;
    case 'authorizationStateWaitEmailAddress':
      screen('Почта для входа', 'Telegram просит привязать почту: на неё будут приходить коды входа.',
        busyForm(async ({ email }) => {
          await td({ _: 'setAuthenticationEmailAddress', email_address: email.trim() });
        }, field('Почта', h('input', { name: 'email', type: 'email', autocomplete: 'email' })), submit('Далее')));
      break;
    case 'authorizationStateWaitEmailCode':
      screen('Код из письма', 'Код отправлен на ' + (st.code_info?.email_address_pattern || 'вашу почту') + '.',
        busyForm(async ({ code }) => {
          await td({ _: 'checkAuthenticationEmailCode', code: { _: 'emailAddressAuthenticationCode', code: code.trim() } });
        }, field('Код', h('input', { name: 'code', class: 'otp-in', inputmode: 'numeric', autocomplete: 'one-time-code' })), submit('Далее')));
      break;
    case 'authorizationStateReady':
      clearInterval(codeTimer);
      mode = 'phone';
      root().hidden = true;
      break;
    case 'authorizationStateLoggingOut':
    case 'authorizationStateClosing':
    case 'authorizationStateClosed':
      if (!root().hidden && root().querySelector('.qr-wait')) break; // переход QR → номер
      screen('Подождите…', '', h('div', { class: 'qr-wait' }, ''));
      break;
    default:
      break;
  }
}
