// Сторонние плагины: запуск в песочнице и ответы на их просьбы. Плагин получает только то, что вы ему разрешили:
// у него нет доступа к входу в Telegram, к списку чатов, к файлам и к самой странице Libre.
import { h, toast, modal } from './util.js';
import { td, state, on, emit, senderName, preview } from './state.js';
import { PANE } from './features.js';
import { icon } from './icons.js';
import { runLocal, checkReply, applyRules, openTool, runDraft } from './androidplugin.js';

const ALLOW = {
  composer: ['Поле ввода', 'Видит и меняет текст, который вы пишете, и добавляет свои кнопки'],
  send: ['Отправка сообщений', 'Может сам писать в чаты от вашего имени'],
  messages: ['Новые сообщения', 'Читает текст входящих и отправленных сообщений'],
  menu: ['Меню сообщения', 'Видит сообщение, для которого вы выбрали его пункт в меню'],
  css: ['Оформление', 'Меняет внешний вид Libre'],
  draft: ['Черновик', 'Обрабатывает набранный текст, только когда вы нажмёте его кнопку'],
  theme: ['Цвет Libre', 'Меняет основной цвет'],
  chat: ['Сообщения', 'Меняет цвет и скругление сообщений'],
  music: ['Плеер', 'Показывает текущий трек и кнопки управления музыкой'],
};
export const allowText = (a) => (a.startsWith('net:') ? ['Сайт ' + a.slice(4), 'Отправляет и получает данные только с этого сайта'] : ALLOW[a] || [a, '']);
const RISKY = (a) => a === 'send' || a === 'messages';

let list = [], conf = {};
const live = new Map(); // id -> { p, frame, ready, timers… }
export const plugins = () => list;
export const pluginState = (id) => ({ on: !!conf[id]?.on, error: live.get(id)?.error || conf[id]?.error || '', running: !!live.get(id)?.ready });
const save = () => window.libre.set('ui.plugins', conf);
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export async function initPlugins() {
  if (PANE) return; // плагины работают в главном окне — иначе каждый запустился бы дважды
  conf = (await window.libre.get('ui.plugins')) || {};
  addEventListener('message', receive);
  on('updateNewMessage', ({ message: m }) => incoming(m));
  list = await window.libre.plugins.list().catch(() => []);
  for (const p of list) if (conf[p.id]?.on) { if (same(conf[p.id].allow || [], p.allow)) start(p); else { conf[p.id].on = false; conf[p.id].error = 'Файл плагина изменился и просит другие разрешения. Включите его заново'; } }
  setInterval(watch, 5000);
}

// ---------- установка ----------
const consent = (p, title, ok) => modal({
  title, ok, cancel: 'Отмена',
  text: [p.about, p.author ? 'Автор: ' + p.author : ''].filter(Boolean).join(' · ') || null,
  body: h('div', { class: 'pl-allow' },
    p.allow.length ? h('b', {}, 'Плагин просит:') : h('b', {}, 'Особых разрешений не просит'),
    p.allow.map((a) => h('div', { class: 'pl-perm' + (RISKY(a) ? ' risky' : '') }, icon(RISKY(a) ? 'info' : 'check', 20), h('span', {}, h('b', {}, allowText(a)[0]), h('i', {}, allowText(a)[1])))),
    p.allow.some((a) => a === 'messages' || a === 'menu' || a === 'composer') && p.allow.some((a) => a.startsWith('net:'))
      ? h('p', { class: 'pl-warn' }, 'Он видит ваш текст и умеет отправлять данные на сайт. Ставьте, только если доверяете автору.') : null,
    p.rules?.skip.length ? h('p', { class: 'muted small' }, 'Плагин сделан для телефона. На компьютере не работает: ' + p.rules.skip.join(', ') + '.') : null,
    h('p', { class: 'muted small' }, 'К входу в аккаунт, списку чатов и файлам у плагинов доступа нет. Выключить или удалить можно в любой момент.')),
});
export async function installPlugin(text) {
  const p = await window.libre.plugins.parse(text);
  const old = list.find((x) => x.id === p.id);
  if (!(await consent(p, old ? `Обновить «${p.name}» ${old.version} → ${p.version}?` : `Установить «${p.name}»?`, old ? 'Обновить' : 'Установить'))) return null;
  stop(p.id);
  await window.libre.plugins.install(text);
  list = await window.libre.plugins.list();
  conf[p.id] = { ...conf[p.id], on: true, allow: p.allow, error: '' };
  await save();
  start(p);
  emit('plugins-changed');
  return p;
}
// файл из чата или с диска: сам понимает, плагин это или тема
export async function installFile(f) {
  if (f.theme) { const t = await (await import('./usertheme.js')).installTheme(f.text); if (t) { toast(`Тема «${t.name}» установлена. Включить её можно в «Плагины → Темы»`, '', { label: 'Открыть', run: () => { emit('view', 'settings'); emit('settings-open', 'plugins'); } }); } return; }
  const p = await installPlugin(f.text);
  if (p) toast(`Плагин «${p.name}» работает`);
}
export async function togglePlugin(p, on2) {
  if (on2 && !same(conf[p.id]?.allow || [], p.allow)) { if (!(await consent(p, `Включить «${p.name}»?`, 'Включить'))) { emit('plugins-changed'); return; } }
  conf[p.id] = { ...conf[p.id], on: on2, allow: p.allow, error: '' };
  if (on2) start(p); else stop(p.id);
  await save();
  emit('plugins-changed');
}
export async function removePlugin(p) {
  stop(p.id);
  delete conf[p.id];
  await save();
  await window.libre.plugins.remove(p.id);
  list = list.filter((x) => x.id !== p.id);
  emit('plugins-changed');
}

// ---------- запуск ----------
function start(p) {
  stop(p.id);
  if (p.kind === 'android') { startAndroid(p); return; }
  const frame = h('iframe', { sandbox: 'allow-scripts', src: 'libreplugin://host/index.html', 'aria-hidden': 'true', tabindex: '-1', title: p.name });
  frame.style.display = 'none';
  live.set(p.id, { p, frame, ready: false, error: '', wait: new Map(), n: 0, buttons: [], menu: [], onSend: [], onMsg: [], sent: [], toasts: [], pong: Date.now() });
  document.body.append(frame);
}
function stop(id, error = '') {
  const l = live.get(id);
  if (!l) return;
  live.delete(id);
  l.frame?.remove();
  l.style?.remove();
  l.buttons.forEach((b) => b.remove());
  for (const [, bad] of l.wait.values()) bad(new Error('плагин остановлен'));
  if (error) { conf[id] = { ...conf[id], on: false, error }; save(); toast(`Плагин «${l.p.name}» выключен: ${error}`, 'bad', { label: 'Плагины', run: () => { emit('view', 'settings'); emit('settings-open', 'plugins'); } }); emit('plugins-changed'); }
}
// не отвечает 15 секунд — завис
function watch() {
  for (const [id, l] of [...live]) {
    if (!l.frame) continue;
    if (document.hidden) { l.pong = Date.now(); continue; }
    if (Date.now() - l.pong > 15000) { stop(id, 'перестал отвечать'); continue; }
    post(l, { ping: 1 });
  }
}
const post = (l, m) => l.frame?.contentWindow?.postMessage(m, '*');
function run(l, fn, args, ms) {
  return new Promise((ok, bad) => {
    const i = ++l.n;
    const t = ms ? setTimeout(() => { l.wait.delete(i); bad(new Error('слишком долго думал')); }, ms) : 0;
    l.wait.set(i, [(v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); bad(e); }]);
    post(l, { fn, i, a: args });
  });
}
const failed = (l, e) => { l.error = String(e?.message || e).slice(0, 300); toast(`Плагин «${l.p.name}»: ${l.error}`, 'bad'); emit('plugins-changed'); };

async function receive(e) {
  const l = [...live.values()].find((x) => x.frame && x.frame.contentWindow === e.source);
  const d = e.data;
  if (!l || !d || typeof d !== 'object') return;
  if (d.up) { post(l, { start: l.p.kind === 'android' ? androidCode(l.p) : l.p.code }); return; }
  if (d.pong) { l.pong = Date.now(); return; }
  if (d.ready) { l.ready = true; emit('plugins-changed'); return; }
  if (d.fail) { l.upBad?.(new Error(String(d.fail))); failed(l, d.fail); return; }
  if (d.r) { const w = l.wait.get(d.r); l.wait.delete(d.r); if (w) { if (d.e) w[1](new Error(d.e)); else w[0](d.v); } return; }
  if (!d.i || typeof d.m !== 'string' || !Array.isArray(d.a)) return;
  let v, err;
  try {
    if (!Object.hasOwn(CALLS, d.m)) throw new Error('нет такой функции');
    v = await CALLS[d.m](l, ...d.a);
  } catch (x) { err = String(x?.message || x); }
  if (live.get(l.p.id) === l) post(l, { i: d.i, v, e: err });
}

// ---------- плагины из Android ----------
// Каждый вызов run — заново, как изолят на телефоне: между вызовами живёт только state.
const androidCode = (p) => `libre.__run((args) => { const libre = undefined; return (() => { ${p.code}\n;return JSON.stringify(run(args)); })(); });`;
function startAndroid(p) {
  const l = { p, frame: null, ready: true, error: '', wait: new Map(), n: 0, buttons: [], menu: [], onSend: [], onMsg: [], sent: [], toasts: [], pong: Date.now(), style: applyRules(p) };
  live.set(p.id, l);
  if (!p.local && !p.script) { l.ready = false; box(l); }
  if (p.draft) button(l, { title: p.name, icon: p.icon }, () => runDraft(p, (ev, i, input) => callAndroid(p, ev, i, input), field, setField));
}
function box(l) {
  l.runFn = 0;
  l.frame = h('iframe', { sandbox: 'allow-scripts', src: 'libreplugin://host/index.html', 'aria-hidden': 'true', tabindex: '-1', title: l.p.name });
  l.frame.style.display = 'none';
  l.up = new Promise((ok, bad) => { l.upOk = ok; l.upBad = bad; });
  l.up.catch(() => {});
  document.body.append(l.frame);
}
async function callAndroid(p, event, action = -1, input = '') {
  const l = live.get(p.id);
  if (!l) throw new Error('Плагин выключен');
  if (input.length > 8192) throw new Error('Текст длиннее 8192 символов');
  const c = (conf[p.id] ??= {});
  const args = { event, action, input, settings: p.options.map((_, i) => c.opt?.[i] !== false), state: event === 'draft' ? {} : c.state || {} };
  if (p.local) return runLocal(p.local, args);
  await l.up;
  try { return checkReply(await run(l, l.runFn, [args], 2000)); } catch (e) {
    // завис — поток пересоздаётся, чтобы следующий вызов снова работал
    if (/слишком долго/.test(e.message) && live.get(p.id) === l) { l.frame.remove(); box(l); }
    throw e;
  }
}
export const openAndroid = (p) => openTool(p, { call: (ev, i) => callAndroid(p, ev, i), conf: (conf[p.id] ??= {}), save });

// ---------- что умеет плагин ----------
const need = (l, a) => { if (!l.p.allow.includes(a)) throw new Error(`нет разрешения: добавьте в начало файла строку // @allow ${a}`); };
const often = (arr, n, ms) => { const now = Date.now(); while (arr.length && now - arr[0] > ms) arr.shift(); if (arr.length >= n) return true; arr.push(now); return false; };
const field = () => document.getElementById('composer-input');
const setField = (t) => { const i = field(); i.value = String(t).slice(0, 8192); i.dispatchEvent(new Event('input', { bubbles: true })); };
function button(l, o, act) {
  const b = h('button', { class: 'icon-btn pl-btn', type: 'button', title: `${String(o.title || l.p.name).slice(0, 60)} — плагин «${l.p.name}»`, onclick: () => Promise.resolve(act()).then(() => field().focus(), (e) => failed(l, e)) }, String(o.icon || l.p.icon || '🧩').slice(0, 8));
  l.buttons.push(b);
  document.getElementById('attach-btn').before(b);
}
const plain = (m) => ({ id: m.id, chatId: m.chat_id, chat: state.chats.get(m.chat_id)?.title || '', author: senderName(m.sender_id), outgoing: !!m.is_outgoing, date: m.date, type: m.content._.replace(/^message/, '').toLowerCase(), text: m.content.text?.text ?? m.content.caption?.text ?? '', about: preview(m) });

const CALLS = {
  toast: (l, t) => { if (!often(l.toasts, 5, 10000)) toast(`${l.p.name}: ${String(t).slice(0, 300)}`); },
  log: (l, t) => { console.info(`[плагин ${l.p.id}]`, String(t).slice(0, 2000)); },
  error: (l, t) => failed(l, t),
  async dialog(l, o = {}) {
    if (l.dialog) throw new Error('окно уже открыто');
    l.dialog = true;
    try {
      const fields = (Array.isArray(o.fields) ? o.fields : []).slice(0, 12).map((f) => ({
        name: String(f.name), label: String(f.label || f.name).slice(0, 100), type: ['text', 'textarea', 'checkbox', 'select', 'number'].includes(f.type) ? f.type : 'text', value: typeof f.value === 'boolean' ? f.value : String(f.value ?? '').slice(0, 4000), placeholder: String(f.placeholder || '').slice(0, 100),
        options: Array.isArray(f.options) ? f.options.slice(0, 100).map((x) => (Array.isArray(x) ? [String(x[0]), String(x[1])] : [String(x), String(x)])) : [],
      }));
      return await modal({ title: `Плагин «${l.p.name}»: ${String(o.title || '').slice(0, 100)}`, text: o.text ? String(o.text).slice(0, 2000) : null, fields, ok: String(o.ok || 'Готово').slice(0, 30) });
    } finally { l.dialog = false; }
  },
  get: (l, k) => conf[l.p.id]?.data?.[k],
  async set(l, k, v) {
    const data = { ...conf[l.p.id]?.data, [k]: v };
    if (JSON.stringify(data).length > 256 * 1024) throw new Error('хранилище плагина заполнено: можно до 256 КБ');
    conf[l.p.id] = { ...conf[l.p.id], data };
    clearTimeout(l.saveT);
    l.saveT = setTimeout(save, 400);
  },
  'composer.get': (l) => { need(l, 'composer'); return field().value; },
  'composer.set': (l, t) => { need(l, 'composer'); setField(t); },
  __run: (l, fn) => { if (l.p.kind !== 'android') throw new Error('нет такой функции'); l.runFn = fn; l.upOk(); },
  'composer.button': (l, fn, o = {}) => {
    need(l, 'composer');
    if (l.buttons.length >= 3) throw new Error('не больше трёх кнопок');
    button(l, o, () => run(l, fn, [{ chatId: window.__libreOpenChat || 0, text: field().value }]).then((v) => { if (typeof v === 'string') setField(v); }));
  },
  'composer.onSend': (l, fn) => { need(l, 'composer'); l.onSend.push(fn); },
  'messages.on': (l, fn) => { need(l, 'messages'); l.onMsg.push(fn); },
  'messages.menu': (l, fn, title) => { need(l, 'menu'); if (l.menu.length >= 3) throw new Error('не больше трёх пунктов меню'); l.menu.push([title.slice(0, 40), fn]); },
  async send(l, chatId, text) {
    need(l, 'send');
    if (!text.trim() || text.length > 4096) throw new Error('пустой или слишком длинный текст');
    if (!state.chats.has(Number(chatId))) throw new Error('нет такого чата');
    if (often(l.sent, 20, 60000)) throw new Error('слишком часто: не больше 20 сообщений в минуту');
    await td({ _: 'sendMessage', chat_id: Number(chatId), input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text, entities: [] }, clear_draft: false } });
  },
  css: (l, t) => {
    need(l, 'css');
    // стили не должны ничего загружать: иначе через них можно было бы передать данные наружу
    if (t.length > 100000 || /url\s*\(|image-set|image\s*\(|src\s*\(|@import|@font-face|\\/i.test(t)) throw new Error('в стилях нельзя url(), @import, @font-face и обратную косую черту');
    l.style ??= document.head.appendChild(h('style', { 'data-plugin': l.p.id }));
    l.style.textContent = t;
  },
  fetch: (l, u, o) => window.libre.plugins.fetch(l.p.id, u, o),
};

function incoming(m) {
  if (m.sending_state) return;
  let msg = null;
  for (const l of live.values()) for (const fn of l.onMsg) run(l, fn, [(msg ??= plain(m))]).catch((e) => failed(l, e));
}

// ---------- для окна переписки ----------
export const hasSendHooks = () => [...live.values()].some((l) => l.onSend.length);
// текст проходит через плагины; строка — заменить, false — не отправлять. Сломанный плагин отправке не мешает
export async function beforeSend(text, chatId) {
  for (const l of [...live.values()]) for (const fn of l.onSend) {
    try {
      const v = await run(l, fn, [text, { chatId }], 3000);
      if (v === false) return null;
      if (typeof v === 'string') text = v.slice(0, 8192);
    } catch (e) { failed(l, e); }
  }
  return text;
}
export const menuItems = (m) => [...live.values()].flatMap((l) => l.menu.map(([label, fn]) => ({ label, hint: l.p.name, icon: 'sparkle', action: () => run(l, fn, [plain(m)]).catch((e) => failed(l, e)) })));
