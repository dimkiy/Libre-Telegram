// Окно на виду и в фокусе? Как в Telegram Desktop, анимации идут только в активном окне.
// вторая половина экрана — рамка внутри окна: фокус у неё и у главной части общий, о нём сообщает основной процесс
const framed = window !== window.top;
let topFocus = true;
if (framed) window.libre?.onFocus((f) => { topFocus = f; syncActive(); });
export const hasFocus = () => (framed ? topFocus : document.hasFocus());
let active = hasFocus() && !document.hidden;
const activeSubs = new Set();
export const isActive = () => active;
export function onActive(fn) { activeSubs.add(fn); }
function syncActive() {
  const v = hasFocus() && !document.hidden;
  document.body?.classList.toggle('idle', !v);
  if (v === active && !document.hidden) return;
  active = v;
  for (const f of activeSubs) f(v);
}
window.addEventListener('focus', syncActive);
window.addEventListener('blur', syncActive);
document.addEventListener('visibilitychange', syncActive);
syncActive();
