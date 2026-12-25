// Окно на виду и в фокусе? Как в Telegram Desktop, анимации идут только в активном окне.
let active = document.hasFocus() && !document.hidden;
const activeSubs = new Set();
export const isActive = () => active;
export function onActive(fn) { activeSubs.add(fn); }
function syncActive() {
  const v = document.hasFocus() && !document.hidden;
  document.body?.classList.toggle('idle', !v);
  if (v === active && !document.hidden) return;
  active = v;
  for (const f of activeSubs) f(v);
}
window.addEventListener('focus', syncActive);
window.addEventListener('blur', syncActive);
document.addEventListener('visibilitychange', syncActive);
syncActive();
