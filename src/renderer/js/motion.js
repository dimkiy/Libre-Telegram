// Движение интерфейса: подсветка вкладки переезжает к новой, разделы и страницы сдвигаются, кнопки отзываются на нажатие.
// Анимируются только transform и opacity — их считает видеокарта. «Анимации» выключены — всё переключается сразу.
const EASE = 'cubic-bezier(.22, .9, .3, 1)';
export const moving = () => document.body.dataset.anim !== 'off' && !document.hidden;

// dir: 1 — новое приходит справа, -1 — слева, 0 — снизу
export function slideIn(el, dir = 0, dist = 26) {
  if (!el || !moving()) return;
  for (const a of el.getAnimations()) if (a.id === 'slide') a.cancel();
  const from = dir ? `translateX(${dir * dist}px)` : `translateY(${Math.round(dist * 0.6)}px)`;
  el.animate([{ transform: from, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: EASE, id: 'slide' });
}

// Вкладки: фон выбранной — псевдоэлемент ::before, он «переезжает» с прежнего места
const seen = new WeakMap();
export function watchTabs(bar, onMove, pseudo = '::before') {
  const run = () => {
    const cur = bar.querySelector(':scope > .on');
    if (!cur) return;
    const list = [...bar.children].filter((x) => x.tagName === 'BUTTON');
    const keyOf = (b) => b.dataset.list || b.dataset.tab || b.dataset.f || b.dataset.id || b.querySelector('span')?.textContent || b.textContent;
    const key = keyOf(cur), was = seen.get(bar);
    seen.set(bar, key);
    if (!was || was === key || !cur.offsetWidth) return;
    const prev = list.find((b) => keyOf(b) === was);
    const at = (b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth || 1, h: b.offsetHeight || 1, i: list.indexOf(b) });
    const now = at(cur), old = at(prev || cur);
    if (moving()) {
      cur.animate([{ transform: `translate(${old.x - now.x}px, ${old.y - now.y}px) scale(${old.w / now.w}, ${old.h / now.h})` }, { transform: 'none' }], { duration: 260, easing: EASE, pseudoElement: pseudo });
      const { left, right } = bar.getBoundingClientRect(), r = cur.getBoundingClientRect();
      if (r.left < left || r.right > right) cur.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
    onMove?.(Math.sign(now.i - old.i));
  };
  new MutationObserver(run).observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  bar.classList.add('ink');
  run();
}

// круги от нажатия, как в Android
const RIPPLE = '.btn, .menu-row, .libre-tile, .pg-tab, .chat-row, .op-prof, .qt, .island, .wp-tab, .ctx-item, .pick-item, #dock button, #siderail button';
function ripple(e) {
  if (e.button !== 0 || !moving()) return;
  const el = e.target.closest?.(RIPPLE);
  if (!el || el.disabled) return;
  const r = el.getBoundingClientRect();
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const d = 2 * Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY));
  const box = document.createElement('span'), dot = document.createElement('i');
  box.className = 'rip';
  box.setAttribute('aria-hidden', 'true');
  dot.style.cssText = `left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px;width:${d}px;height:${d}px`;
  box.append(dot);
  el.append(box);
  dot.animate([{ transform: 'scale(.12)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 0 }], { duration: 480, easing: 'ease-out' }).onfinish = () => box.remove();
}

export function initMotion() {
  document.addEventListener('pointerdown', ripple, { passive: true });
  const $ = (id) => document.getElementById(id);
  const link = (bar, target) => { if ($(bar)) watchTabs($(bar), (dir) => slideIn($(target), dir)); };
  link('chat-tabs', 'chatlist');
  link('music-tabs', 'music-body');
  link('social-tabs', 'social-body');
}

// ---------- появление сообщений ----------
// своё сообщение вылетает из поля ввода, стикер подпрыгивает, фото и голосовое мягко вырастают, чужое выезжает сбоку;
// переписка над ним при этом поднимается плавно, а не прыжком
const SPRING = 'cubic-bezier(.22, 1.25, .36, 1)';
let burst = [];
function play(el, frames, opts) {
  const a = el.animate(frames, { ...opts, id: 'appear' });
  (el.__appear ??= []).push({ a, frames, opts });
  a.onfinish = () => { el.__appear = null; };
}
const part = (row) => row.querySelector('.bubble') || row;
export function appear(row, { out, kind, list, shift }) {
  if (!row || !moving()) return;
  const now = performance.now();
  burst = burst.filter((t) => now - t < 400);
  burst.push(now);
  if (burst.length > 4) return; // пришла пачка — без аттракциона
  const view = list.getBoundingClientRect(), el = part(row), r = el.getBoundingClientRect();
  if (shift > 0) {
    const d = Math.min(shift, view.height);
    for (let x = row.previousElementSibling, n = 0; x && n < 40; x = x.previousElementSibling, n++) {
      if (x.getBoundingClientRect().bottom < view.top - d) break;
      x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 300, easing: EASE });
    }
  }
  const kf = { easing: EASE, duration: 320, fill: 'backwards' };
  if (!out) { el.style.transformOrigin = '0 100%'; play(el, [{ transform: 'translate(-18px, 10px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ...kf, duration: 260 }); return; }
  el.style.transformOrigin = '100% 100%';
  if (kind === 'sticker') { play(el, [{ transform: 'translateY(70px) scale(.35) rotate(9deg)', opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { ...kf, duration: 460, easing: SPRING }); return; }
  if (kind === 'media') { play(el, [{ transform: 'translateY(46px) scale(.8)', opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { ...kf, duration: 380 }); return; }
  const from = document.getElementById('composer-input')?.getBoundingClientRect();
  const dx = from ? Math.max(-170, Math.min(0, from.left - r.left)) : -40, dy = from ? Math.max(24, Math.min(120, from.top - r.top)) : 50;
  play(el, [{ transform: `translate(${dx}px, ${dy}px) scale(.96)`, opacity: 0.35 }, { opacity: 1, offset: 0.45 }, { transform: 'none', opacity: 1 }], { ...kf, duration: 360 });
}
// сервер ответил, пока сообщение летит: элемент заменяют новым — он продолжает с того же места
export function carryOn(old, row) {
  const from = part(old), el = part(row);
  if (!from.__appear) return;
  el.style.transformOrigin = from.style.transformOrigin;
  for (const { a, frames, opts } of from.__appear) { play(el, frames, opts); el.__appear.at(-1).a.currentTime = a.currentTime; }
}
export function popIn(el) {
  if (el && moving()) el.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: SPRING });
}
export function flySend(btn) {
  const svg = btn?.querySelector('svg');
  if (!svg || !moving()) return;
  svg.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(20px, -7px) scale(.6)', opacity: 0, offset: 0.4 }, { transform: 'translate(-16px, 5px) scale(.6)', opacity: 0, offset: 0.41 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-in-out' });
}
