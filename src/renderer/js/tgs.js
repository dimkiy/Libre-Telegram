// Проигрыватель Lottie/TGS, экономный к процессору (как rlottie-кэш в Telegram):
// кадр считается один раз и кладётся в общий атлас, все копии эмодзи берут готовую картинку.
// 30 кадров в секунду, один таймер на всё окно; за тик считаем новые кадры не дольше BUDGET мс, чтобы интерфейс не дёргался.
import { isActive, onActive } from './active.js';
import { on as onEvent } from './state.js';
import { perf } from './features.js';

const FPS = 30;
const BUDGET = 5;
const ATLAS_MAX = 1.5 * 1024 * 1024;   // крупные стикеры в атлас не кладём — рисуем на лету
const KEEP = 60;                       // сколько неиспользуемых анимаций держим готовыми
const clips = new Map();
const live = new Set();
let timer = 0;

const clipKey = (key, w, h, color) => key + '|' + w + 'x' + h + '|' + (color || '');
const surface = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };

// key, data — анимация; holder — элемент, куда встаёт canvas. loadData вызывается, только если анимации ещё нет в кэше.
export function playClip(holder, key, loadData, { loop = true, autoplay = true, tint = false, at = 0, onfirst } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(8, Math.min(512, Math.round((holder.clientWidth || 100) * dpr)));
  const hh = Math.max(8, Math.min(512, Math.round((holder.clientHeight || holder.clientWidth || 100) * dpr)));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = hh;
  const p = { holder, key, loadData, w, h: hh, loop, tint, ctx: canvas.getContext('2d', { willReadFrequently: true }), t0: 0, shown: -1, dead: false, playing: autoplay, start: at, onfirst, clip: null };
  holder.replaceChildren(canvas);
  bind(p);
  live.add(p);
  wake();
  return {
    get isPaused() { return !p.playing; },
    get currentFrame() { return Math.max(0, p.shown); },
    get totalFrames() { return p.clip?.n || 1; },
    goToAndPlay() { p.t0 = performance.now(); p.start = 0; p.playing = true; wake(); },
    play() { if (!p.playing) { p.playing = true; p.t0 = 0; } wake(); },
    pause() { p.playing = false; },
    recolor() { if (p.tint) { unbind(p); bind(p); p.shown = -1; wake(); } },
    destroy() { p.dead = true; live.delete(p); unbind(p); canvas.remove(); },
  };
}

function bind(p) {
  const color = p.tint ? getComputedStyle(p.holder).color : '';
  // непоследовательные (разовые) крупные анимации не делят кадр с другими
  const k = clipKey(p.key, p.w, p.h, color);
  let c = clips.get(k);
  if (!c) { c = { k, w: p.w, h: p.h, color, refs: 0, n: 0, state: 'new', src: null, have: null, last: -1 }; clips.set(k, c); }
  clips.delete(k); clips.set(k, c); // свежие — в конец
  c.refs++;
  p.clip = c;
  if (c.state === 'new') {
    c.state = 'wait';
    Promise.resolve(p.loadData()).then((d) => { c.data = d; c.state = 'data'; wake(); }).catch(() => { c.state = 'bad'; clips.delete(k); });
  }
}

function unbind(p) {
  const c = p.clip;
  if (!c) return;
  p.clip = null;
  c.refs--;
  trim(KEEP);
}

export function trim(keep = 0) {
  const idle = [...clips.values()].filter((c) => !c.refs);
  for (const c of idle.slice(0, Math.max(0, idle.length - keep))) { try { c.anim?.destroy(); } catch {} c.anim = null; c.atlas = null; clips.delete(c.k); }
}

function open(c) {
  c.src = surface(c.w, c.h);
  c.anim = window.lottie.loadAnimation({ renderer: 'canvas', loop: false, autoplay: false, animationData: structuredClone(c.data), rendererSettings: { context: c.src, clearCanvas: true, dpr: 1, preserveAspectRatio: 'xMidYMid meet' } });
  const fr = c.anim.frameRate || c.data.fr || 30;
  const total = Math.max(1, Math.floor(c.anim.totalFrames || c.data.op - c.data.ip || 1));
  c.step = Math.max(1, fr / FPS);
  c.rate = fr / c.step;
  c.n = Math.max(1, Math.floor(total / c.step));
  c.data = null;
  if (c.w * c.h * 4 * c.n <= ATLAS_MAX) {
    c.cols = Math.max(1, Math.min(c.n, Math.floor(4096 / c.w)));
    c.atlas = surface(c.cols * c.w, Math.ceil(c.n / c.cols) * c.h);
    c.have = new Uint8Array(c.n);
    c.left = c.n;
  }
  c.state = 'ok';
}

function compute(c, i) {
  c.anim.goToAndStop(i * c.step, true);
  c.last = i;
  if (c.color) {
    c.src.save(); c.src.setTransform(1, 0, 0, 1, 0, 0);
    c.src.globalCompositeOperation = 'source-in'; c.src.globalAlpha = 1; c.src.fillStyle = c.color; c.src.fillRect(0, 0, c.w, c.h);
    c.src.restore();
  }
  if (!c.atlas) return;
  c.atlas.drawImage(c.src.canvas, (i % c.cols) * c.w, Math.floor(i / c.cols) * c.h);
  c.have[i] = 1;
  if (!--c.left) { c.anim.destroy(); c.anim = null; c.src = null; } // все кадры готовы — разобранная анимация больше не нужна
}

function tick() {
  const now = performance.now();
  const run = isActive() && perf().clips;
  let busy = false;
  let first = true;
  for (const p of [...live]) {
    if (p.dead || !p.clip) continue;
    const c = p.clip;
    if (c.state === 'bad') { live.delete(p); continue; }
    if (c.state === 'wait') { continue; }                       // данные разбудят таймер сами
    const inTime = () => first || performance.now() - now < BUDGET;
    if (c.state === 'data') {
      if (!inTime()) { busy = true; continue; }
      first = false;
      try { open(c); } catch { c.state = 'bad'; continue; }
    }
    const move = p.playing && run && c.n > 1;
    let i;
    if (p.shown >= 0 && !move) continue;
    if (!move) i = Math.max(0, p.shown) || (p.start === 'end' ? c.n - 1 : 0);
    else if (p.loop) i = Math.floor(now / 1000 * c.rate) % c.n; // общий ритм: одинаковые эмодзи показывают один и тот же кадр
    else {
      if (!p.t0) p.t0 = now;
      i = Math.min(c.n - 1, Math.floor((now - p.t0) / 1000 * c.rate));
    }
    if (p.playing && run && c.n > 1) busy = true;
    if (i === p.shown) continue;
    if (c.atlas ? !c.have[i] : c.last !== i) {
      if (!inTime()) { busy = true; continue; }
      first = false;
      try { compute(c, i); } catch { c.state = 'bad'; continue; }
    }
    p.ctx.clearRect(0, 0, p.w, p.h);
    if (c.atlas) p.ctx.drawImage(c.atlas.canvas, (i % c.cols) * c.w, Math.floor(i / c.cols) * c.h, c.w, c.h, 0, 0, p.w, p.h);
    else p.ctx.drawImage(c.src.canvas, 0, 0);
    const was = p.shown;
    p.shown = i;
    if (move && !p.loop && i === c.n - 1) { p.playing = false; p.start = 'end'; }
    if (was < 0) { const f = p.onfirst; p.onfirst = null; f?.(); }
  }
  // очередь по кругу: кому не хватило времени в этот раз, тот первый в следующий
  if (live.size > 1) { const f = live.values().next().value; live.delete(f); live.add(f); }
  if (!busy) { clearInterval(timer); timer = 0; }
}

function wake() { if (!timer) timer = setInterval(tick, 1000 / FPS); }
onActive((on) => { if (on) wake(); });
onEvent('settings', ({ k }) => { if (k === 'perf') wake(); });

// сменилась тема или акцент — перекрашиваемые эмодзи берут новый цвет
new MutationObserver(() => { for (const p of [...live]) if (p.tint && p.clip && getComputedStyle(p.holder).color !== p.clip.color) { unbind(p); bind(p); p.shown = -1; wake(); } })
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
