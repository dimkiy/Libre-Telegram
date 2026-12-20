// Стикеры любого формата: WEBP, WEBM и анимированные TGS (Lottie), как в Telegram.
// TGS — это JSON анимации, сжатый gzip; распаковываем средствами Chromium и рисуем lottie-web.
import { h, fileUrl, loopVideo } from './util.js';
import { download, td } from './state.js';

const tgsCache = new Map(); // путь -> Promise<данные анимации>
let observer = null;
const tracked = new Set();

// Анимация живёт, только пока стикер на экране: вне экрана Lottie уничтожается целиком (SVG-узлы и кадры),
// при возврате создаётся заново из кэша. Одновременно — не больше MAX_LIVE анимаций.
// У премиум-эмодзи свой лимит: в посте канала их бывает по 20–40, и они не должны «съедать» место стикеров.
const LIMIT = { sticker: 30, emoji: 80 };
const liveBy = { sticker: 0, emoji: 0 };
const poolOf = (el) => (el.__pool === 'emoji' ? 'emoji' : 'sticker');
const full = (el) => liveBy[poolOf(el)] >= LIMIT[poolOf(el)];
const seen = new Set(); // стикеры, которые сейчас на экране
function visibility() {
  if (observer) return observer;
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const el = e.target;
      if (e.isIntersecting) seen.add(el); else seen.delete(el);
      if (e.isIntersecting && !document.hidden) start(el); else stop(el);
    }
  }, { rootMargin: '100px' });
  return observer;
}

function start(holder) {
  if (holder.__anim || !holder.__path || full(holder)) return;
  tgsData(holder.__path).then((data) => {
    // пока грузились данные, стикер мог уйти с экрана или окно свернули
    if (holder.__anim || !holder.isConnected || !seen.has(holder) || document.hidden || full(holder)) return;
    liveBy[poolOf(holder)]++;
    holder.__anim = window.lottie.loadAnimation({ container: holder, renderer: 'svg', loop: holder.__loop, autoplay: holder.__autoplay !== false, animationData: data, rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true } });
    holder.parentElement?.classList.add('has-tgs');
    holder.parentElement?.querySelector('.st-thumb')?.remove();
    holder.__onstart?.();
  }).catch(() => {});
}

function stop(holder) {
  if (!holder.__anim) return;
  try { holder.__anim.destroy(); } catch {}
  holder.__anim = null;
  holder.textContent = '';
  liveBy[poolOf(holder)] = Math.max(0, liveBy[poolOf(holder)] - 1);
  holder.__onstop?.();
  // освободилось место — запускаем ждущие видимые
  for (const el of seen) { if (!el.isConnected) { seen.delete(el); continue; } if (!el.__anim && !full(el)) start(el); }
}

async function tgsData(path) {
  if (!tgsCache.has(path)) {
    tgsCache.set(path, (async () => {
      const res = await fetch(fileUrl(path));
      const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(stream).text());
    })().catch((e) => { tgsCache.delete(path); throw e; }));
    // разобранные анимации занимают память — держим только последние, как кэш стикеров в Telegram
    while (tgsCache.size > 48) tgsCache.delete(tgsCache.keys().next().value);
  }
  return tgsCache.get(path);
}

function playTgs(box, path, { loop = true, pool = 'sticker', autoplay = true } = {}) {
  if (!window.lottie) return Promise.resolve(false);
  const holder = h('div', { class: 'tgs' });
  holder.__path = path;
  holder.__loop = loop;
  holder.__pool = pool;
  holder.__autoplay = autoplay;
  box.append(holder);
  visibility().observe(holder);
  tracked.add(holder);
  return Promise.resolve(true);
}

// s — объект sticker из TDLib. Возвращает элемент; содержимое догружается само.
export function stickerView(s, { cls = 'sticker', animate = true, loop = true } = {}) {
  const box = h('div', { class: cls, title: s?.emoji || '' });
  if (!s) return box;
  const fmt = s.format?._;
  const thumb = s.thumbnail;
  const showThumb = () => {
    if (thumb?.file && thumb.format?._ !== 'thumbnailFormatTgs') {
      download(thumb.file, 4).then((p) => {
        if (!p || box.classList.contains('has-tgs') || box.querySelector('img:not(.st-thumb), video')) return;
        const isVid = thumb.format?._ === 'thumbnailFormatWebm' || thumb.format?._ === 'thumbnailFormatMpeg4';
        box.prepend(isVid ? loopVideo(fileUrl(p), { class: 'st-thumb' }) : h('img', { class: 'st-thumb', src: fileUrl(p), draggable: 'false' }));
      });
    } else if (!box.firstChild) box.append(h('div', { class: 'st-emoji' }, s.emoji || '🎁'));
  };
  if (fmt === 'stickerFormatWebp' && s.sticker) {
    download(s.sticker, 2).then((p) => { if (p) box.append(h('img', { src: fileUrl(p), draggable: 'false' })); else showThumb(); });
  } else if (fmt === 'stickerFormatWebm' && s.sticker) {
    download(s.sticker, 2).then((p) => { if (p) box.append(loop ? loopVideo(fileUrl(p)) : h('video', { src: fileUrl(p), autoplay: true, muted: true, playsinline: true })); else showThumb(); });
  } else if (fmt === 'stickerFormatTgs' && s.sticker) {
    showThumb();
    if (animate) download(s.sticker, 2).then((p) => { if (p) playTgs(box, p, { loop }); });
  } else showThumb();
  return box;
}

// Премиум-эмодзи (.tgs) внутри текста: та же анимация, но в своём лимите и с первым кадром, пока ждёт очереди.
// autoplay=false — «Анимированные эмодзи» выключены: показываем неподвижный первый кадр.
export function emojiTgs(box, path, { autoplay = true } = {}) {
  return playTgs(box, path, { loop: true, pool: 'emoji', autoplay });
}

// возобновить или остановить все анимации при сворачивании окна
document.addEventListener('visibilitychange', () => {
  document.querySelectorAll('.tgs').forEach((el) => { if (el.__anim && el.__autoplay !== false) document.hidden ? el.__anim.pause() : el.__anim.play(); });
  if (!document.hidden) for (const el of seen) { if (el.isConnected && !el.__anim) start(el); }
});
// перешли на другой чат — анимации старого освобождаем сразу
export function sweepStickers() {
  for (const el of tracked) if (!el.isConnected) { seen.delete(el); stop(el); observer?.unobserve(el); tracked.delete(el); }
}

// анимации удалённых из документа стикеров освобождаем, чтобы не копилась память
setInterval(() => {
  if (!observer) return;
  for (const el of tracked) {
    if (!el.isConnected) { seen.delete(el); stop(el); observer.unobserve(el); tracked.delete(el); }
  }
}, 5000);

// Анимированные эмодзи Telegram (getAnimatedEmoji): кэш по символу, чтобы не спрашивать TDLib повторно
const animCache = new Map(); // emoji -> Promise<sticker|null>
export function animatedEmoji(emoji) {
  if (!emoji) return Promise.resolve(null);
  if (!animCache.has(emoji)) {
    animCache.set(emoji, td({ _: 'getAnimatedEmoji', emoji }).then((r) => r?.sticker || null).catch(() => null));
    if (animCache.size > 400) animCache.delete(animCache.keys().next().value);
  }
  return animCache.get(emoji);
}

// эмодзи, который сам превращается в анимацию, если она есть у Telegram; пока грузится — обычный символ
export function animatedEmojiView(emoji, { cls = 'anim-emoji', loop = false } = {}) {
  const box = h('span', { class: cls }, h('span', { class: 'ae-static' }, emoji));
  animatedEmoji(emoji).then((st) => {
    if (!st) return;
    const v = stickerView(st, { cls: 'ae-anim', loop });
    box.classList.add('has-anim');
    box.append(v);
    // повтор анимации по наведению, как в Telegram
    box.addEventListener('mouseenter', () => { const a = v.querySelector('.tgs')?.__anim; if (a && !loop && (a.isPaused || a.currentFrame >= a.totalFrames - 2)) { try { a.goToAndPlay(0, true); } catch {} } });
  });
  return box;
}

// Реакция как в Telegram: статичная картинка, по наведению — анимация (getEmojiReaction).
const reactCache = new Map();
function emojiReaction(emoji) {
  if (!reactCache.has(emoji)) reactCache.set(emoji, td({ _: 'getEmojiReaction', emoji }).catch(() => null));
  return reactCache.get(emoji);
}
export function reactionIcon(emoji, size = 18) {
  const box = h('span', { class: 'r-emoji r-anim', style: { width: size + 'px', height: size + 'px' } }, emoji);
  emojiReaction(emoji).then((r) => {
    if (!r?.static_icon) return;
    box.textContent = '';
    box.append(stickerView(r.static_icon, { cls: 'r-static', animate: false }));
    let busy = false;
    box.addEventListener('mouseenter', () => {
      if (busy || !r.center_animation) return;
      busy = true;
      const a = stickerView(r.center_animation, { cls: 'r-play', loop: false });
      box.append(a);
      setTimeout(() => { a.remove(); busy = false; }, 2200);
    });
  });
  return box;
}

// окно свёрнуто — освобождаем анимации и разобранные TGS; при возврате всё догрузится заново
export function trimStickers() {
  tgsCache.clear();
  animCache.clear();
  for (const el of tracked) {
    if (!el.isConnected) { stop(el); observer?.unobserve(el); tracked.delete(el); }
  }
}
