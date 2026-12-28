// Режимы интерфейса: «Стекло», профиль производительности и функции, которые включаются вместе со «Стеклом».
import { state } from './state.js';

const q = new URLSearchParams(location.search);
// страница показывает один чат: в отдельном окне (win) или во второй половине экрана (рамка внутри главного окна)
export const PANE = Number(q.get('pane')) || 0;
export const PANE_WIN = PANE && q.get('win') === '1';
export const EMBEDDED = !!PANE && !PANE_WIN;

export const glassOn = () => !!state.settings.glass;
// null — как «Стекло», true/false — выбор человека
export const feat = (k) => state.settings[k] ?? glassOn();

// fps и scale — для живых обоев; scale — доля от размера окна (растягивает видеокарта)
export const PERF = {
  ultra: { name: 'Ультра', sub: 'Обои 60 кадров/с в полном качестве', fps: 60, scale: 1, snow: true, clips: true, anim: true },
  balance: { name: 'Баланс', sub: 'Обои 30 кадров/с, все эффекты', fps: 30, scale: 0.6, snow: true, clips: true, anim: true },
  weak: { name: 'Слабый ПК', sub: 'Обои 15 кадров/с, без снега, эмодзи не двигаются', fps: 15, scale: 0.4, snow: false, clips: false, anim: true },
  turbo: { name: 'Турбо', sub: 'Всё движение выключено, обои — картинка', fps: 0, scale: 0.6, snow: false, clips: false, anim: false },
};
export const perf = () => PERF[state.settings.perf] || PERF.balance;
