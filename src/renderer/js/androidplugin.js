// Плагины из Libre для Android на компьютере: окно инструмента, обработка черновика, цвета. Код (API 1) выполняет песочница.
import { h, clear, toast, modal } from './util.js';
import { icon, setIcon } from './icons.js';
import { player } from './player.js';
import { emit } from './state.js';

// как LibreLocal.run
export function runLocal(l, a) {
  if (a.event === 'draft') {
    const t = a.input;
    const v = l.transform === 'upper' ? t.toUpperCase() : l.transform === 'lower' ? t.toLowerCase() : l.transform === 'clean' ? t.trim().replace(/[ \t]+/g, ' ') : t.trim();
    return { text: v };
  }
  let n = Math.trunc(Number(a.state.n)) || 0;
  if (a.event === 'action') { const op = l.actions[a.action]; n = op === 'reset' ? 0 : Math.max(-999999999, Math.min(999999999, n + (op === 'inc' ? 1 : -1))); }
  return { text: (l.text || 'Плагин работает: его цвета применяются сразу после установки.').replaceAll('{n}', String(n)), buttons: l.buttons, state: { n } };
}
// ответ функции run: те же границы, что в LibrePlugin
export function checkReply(raw) {
  if (typeof raw !== 'string' || raw.length > 32768) throw new Error('функция run вернула слишком много или ничего');
  const o = JSON.parse(raw);
  const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!plain(o)) throw new Error('функция run должна вернуть объект');
  if (o.text !== undefined && (typeof o.text !== 'string' || o.text.length > 8192)) throw new Error('text — строка до 8192 символов');
  if (o.state !== undefined && (!plain(o.state) || JSON.stringify(o.state).length > 4096)) throw new Error('state — объект до 4096 символов');
  if (o.buttons !== undefined && (!Array.isArray(o.buttons) || o.buttons.length > 8 || !o.buttons.every((b) => typeof b === 'string' && b && b.length <= 48))) throw new Error('buttons — до восьми подписей');
  if (o.text === undefined && o.buttons === undefined && o.state === undefined) throw new Error('пустой результат');
  return o;
}

const css = (p) => {
  const { accent, chat } = p.rules;
  let s = '';
  if (accent) s += `:root, body { ${['--libre', '--blue-text', '--counter', '--send', '--switch', '--fab', '--online', '--link-in', '--reply-in', '--tab-sel', '--folder-on', '--folder-line'].map((k) => `${k}: ${accent} !important;`).join(' ')} }\n`;
  if (chat) {
    const r = chat.radius + 'px';
    s += `.msg:not(.out) .bubble:not(.bare):not(.media-only) { background: color-mix(in srgb, var(--in) 78%, ${chat.incoming}) !important; }\n.msg.out .bubble:not(.bare):not(.media-only) { background: color-mix(in srgb, var(--out) 62%, ${chat.outgoing}) !important; }\n:root { --radius: ${r} !important; }\n`;
    if (chat.noTail) s += `.msg .bubble, .msg.out .bubble { border-radius: ${r} !important; }\n`;
  }
  return s;
};
export function applyRules(p) {
  const t = css(p);
  return t ? document.head.appendChild(h('style', { 'data-plugin': p.id }, t)) : null;
}

const SCRIPT = { set: (n, a) => a, add: (n, a) => n + a, mul: (n, a) => n * a, div: (n, a) => Math.trunc(n / a) };

// окно инструмента: call(event, action, state) → ответ, conf — сохранённые данные, save() — записать
export async function openTool(p, { call, conf, save }) {
  const body = h('div', { class: 'ap-tool' });
  const offs = [];
  const text = h('p', { class: 'ap-text' }), keys = h('div', { class: 'ap-keys' }), err = h('p', { class: 'pl-err', hidden: true });
  let busy = false;
  const show = (r) => {
    if (r.state) { conf.state = r.state; save(); }
    text.textContent = r.text || '';
    text.hidden = !r.text;
    clear(keys).append(...(r.buttons || []).map((b, i) => h('button', { type: 'button', class: 'btn', onclick: () => go('action', i) }, b)));
  };
  const go = async (event, i) => {
    if (busy) return;
    busy = true;
    err.hidden = true;
    try { show(await call(event, i)); } catch (e) { err.textContent = String(e.message || e); err.hidden = false; } finally { busy = false; }
  };
  const tool = () => { go('open', -1); return h('div', { class: 'ap-card' }, text, err, keys); };

  if (p.script) {
    let n = Number(conf.state?.n) || 0;
    const upd = [];
    const press = (op) => { n = Math.max(-999999, Math.min(999999, SCRIPT[op.kind](n, op.arg))); conf.state = { n }; save(); upd.forEach((f) => f()); };
    body.style.setProperty('--ap', p.script.color);
    for (const op of p.script.ops) {
      if (op.kind === 'text') { const e = h('p', { class: 'ap-text' }); upd.push(() => { e.textContent = op.label.replaceAll('{n}', String(n)); }); body.append(e); }
      else if (op.kind === 'clock') { const e = h('div', { class: 'ap-clock' }), t = () => { e.textContent = new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }); }; t(); const i = setInterval(t, 5000); offs.push(() => clearInterval(i)); body.append(e); }
      else if (op.kind === 'bar') { const e = h('i'); upd.push(() => { e.style.width = Math.max(0, Math.min(1, n / op.arg)) * 100 + '%'; }); body.append(h('div', { class: 'ap-bar' }, e)); }
      else body.append(h('button', { type: 'button', class: 'btn', onclick: () => press(op) }, op.label));
    }
    upd.forEach((f) => f());
  } else if (p.rules.screen) {
    const nav = (t, v) => h('button', { type: 'button', class: 'btn', onclick: () => { document.querySelector('.modal-back')?.remove(); v(); } }, t);
    let tooled = false;
    for (const b of p.rules.screen) {
      if (b.title && !['stats', 'events'].includes(b.type)) body.append(h('b', { class: 'ap-h' }, b.title));
      if (b.type === 'title') body.append(h('h4', {}, b.text || b.title));
      else if (b.type === 'text') body.append(h('div', { class: 'ap-card' }, b.text));
      else if (b.type === 'tool' && !tooled) { tooled = true; body.append(tool()); }
      else if (b.type === 'track') { const e = h('div', { class: 'ap-card' }), f = () => { const t = player.current; e.textContent = t ? `${t.title} — ${t.performer || 'Без исполнителя'}` : 'Музыка не играет'; }; f(); player.addEventListener('track', f); offs.push(() => player.removeEventListener('track', f)); body.append(e); }
      else if (b.type === 'seek') { const e = h('input', { type: 'range', min: 0, max: 1000, 'aria-label': 'Перемотка' }), f = () => { if (!e.matches(':active')) e.value = player.length ? (player.audio.currentTime / player.length) * 1000 : 0; }; f(); e.addEventListener('change', () => player.current && player.seek(e.value / 1000)); player.addEventListener('time', f); offs.push(() => player.removeEventListener('time', f)); body.append(e); }
      else if (b.type === 'controls') {
        const play = h('button', { type: 'button', class: 'icon-btn', title: 'Играть или пауза', onclick: () => player.current && player.toggle() }, icon('play', 24)), f = () => setIcon(play, player.playing ? 'pause' : 'play', 24);
        f(); player.addEventListener('state', f); offs.push(() => player.removeEventListener('state', f));
        body.append(h('div', { class: 'ap-keys mid' }, h('button', { type: 'button', class: 'icon-btn', title: 'Прошлый трек', onclick: () => player.prev() }, icon('prev', 24)), play, h('button', { type: 'button', class: 'icon-btn', title: 'Следующий трек', onclick: () => player.next() }, icon('next', 24))));
      } else if (b.type === 'settings') body.append(nav('Настройки Libre', () => { emit('view', 'settings'); emit('settings-open', 'libre'); }));
      else if (b.type === 'player') body.append(nav('Плеер', () => emit('view', 'music')));
      else if (b.type === 'feed') body.append(nav('Лента', () => emit('view', 'feed')));
    }
  } else body.append(tool());

  if (p.options.length) body.append(h('div', { class: 'ap-opts' }, p.options.map((o, i) => {
    const cb = h('input', { type: 'checkbox', checked: conf.opt?.[i] !== false });
    cb.addEventListener('change', () => { conf.opt = { ...conf.opt, [i]: cb.checked }; save(); if (!p.draft) go('open', -1); });
    return h('label', { class: 'ap-opt' }, h('span', {}, o), h('span', { class: 'switch' }, cb, h('span')));
  })));
  if (p.draft) body.append(h('p', { class: 'muted small' }, 'Наберите текст в чате и нажмите 🧩 возле скрепки: плагин покажет результат, и вы решите, заменить ли им текст.'));
  await modal({ title: p.name, ok: 'Закрыть', cancel: null, body });
  offs.forEach((f) => f());
}

// черновик: показать результат и заменить только с согласия
export async function runDraft(p, call, field, put) {
  const was = field().value;
  if (!was.trim()) { toast(`Сначала наберите текст — «${p.name}» его обработает`); return; }
  const r = await call('draft', -1, was);
  const out = r.text ?? '';
  if (out === was) { toast('Плагин ничего не изменил'); return; }
  if (await modal({ title: p.name, text: 'Заменить текст в поле ввода на такой?', body: h('div', { class: 'ap-card ap-draft' }, out || '(пусто)'), ok: 'Заменить' })) put(out);
}
