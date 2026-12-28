// Снег поверх фона переписки — фон остаётся телеграмовским, снежинки летят за сообщениями.
// Рисуется на одном canvas, останавливается, когда окно свёрнуто или снег выключен.
import { state, on } from './state.js';
import { isActive, onActive } from './active.js';
import { isNight } from './look.js';
import { perf } from './features.js';

const FRAME = 1000 / 30; // 30 кадров в секунду: для снега хватает, а рисования вдвое меньше

let canvas = null;
let ctx = null;
let flakes = [];
let raf = 0;
let last = 0;
let w = 0;
let hgt = 0;
let dpr = 1;

export function initSnow() {
  canvas = document.getElementById('snow');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  new ResizeObserver(resize).observe(canvas);
  on('settings', ({ k }) => { if (k === 'snow' || k === 'theme' || k === 'perf') apply(); });
  onActive(apply); // окно не активно — снег замирает
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', apply);
  apply();
}

function enabled() {
  return state.settings.snow !== false && perf().snow && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function apply() {
  if (!canvas) return;
  const on2 = enabled();
  canvas.hidden = !on2;
  const run = on2 && isActive() && !document.hidden;
  if (on2 && !raf) { resize(); last = performance.now(); draw(0); }
  if (run && !raf) raf = setInterval(tick, FRAME);
  if (!run && raf) { clearInterval(raf); raf = 0; }
}

function resize() {
  const r = canvas.getBoundingClientRect();
  dpr = 1; // снежинки и так размытые точки
  w = Math.max(1, r.width);
  hgt = Math.max(1, r.height);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(hgt * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // плотность — как в Telegram зимой: около 1 снежинки на 9000 px²
  const want = Math.min(160, Math.round((w * hgt) / 9000));
  while (flakes.length < want) flakes.push(flake(true));
  flakes.length = want;
  if (!raf) draw(0);
}

function flake(anywhere) {
  const r = 0.8 + Math.random() * 2.2;
  return {
    x: Math.random() * w,
    y: anywhere ? Math.random() * hgt : -5,
    r,
    vy: 18 + r * 14 + Math.random() * 10,   // пикселей в секунду: крупные падают быстрее
    sway: 8 + Math.random() * 18,
    phase: Math.random() * Math.PI * 2,
    speed: 0.4 + Math.random() * 0.8,
    a: 0.35 + Math.random() * 0.5,
  };
}

function tick() {
  if (!canvas.offsetParent) return; // чат закрыт
  const now = performance.now();
  const dt = Math.min(0.08, (now - last) / 1000);
  last = now;
  draw(dt);
}

function draw(dt) {
  ctx.clearRect(0, 0, w, hgt);
  const light = !isNight();
  ctx.fillStyle = '#ffffff';
  // на светлом фоне белым снежинкам нужна лёгкая тень, иначе их не видно
  ctx.shadowColor = light ? 'rgba(40, 80, 120, .45)' : 'transparent';
  ctx.shadowBlur = light ? 3 : 0;
  for (const f of flakes) {
    f.y += f.vy * dt;
    f.phase += f.speed * dt;
    const x = f.x + Math.sin(f.phase) * f.sway;
    if (f.y - f.r > hgt) Object.assign(f, flake(false), { x: Math.random() * w });
    ctx.globalAlpha = light ? Math.min(1, f.a + 0.35) : f.a;
    ctx.beginPath();
    ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
