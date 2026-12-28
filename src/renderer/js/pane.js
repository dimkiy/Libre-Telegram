// Страница-чат: вторая половина экрана или отдельное окно. Разделы и музыка остаются в главном окне.
import { on, emit } from './state.js';
import { player } from './player.js';
import { closeCurrentChat } from './chat.js';
import { PANE, EMBEDDED } from './features.js';

export function initPane() {
  document.body.classList.add('pane', EMBEDDED ? 'pane-in' : 'pane-win');
  // музыка играет в одном месте — в главном окне
  player.play = async (queue, index = 0) => { window.libre.relay('play', { queue, index }); };
  player.enqueue = (track, next = false) => { window.libre.relay('enqueue', { track, next }); };
  on('view', (v) => { if (v !== 'chats') window.libre.relay('view', v); });
  on('settings-open', (p) => window.libre.relay('settings-open', p));
  on('music-chat', (id) => window.libre.relay('music-chat', id));
  on('chat-opened', (id) => {
    if (id) { if (EMBEDDED) parent.postMessage({ libre: 'chat', id }, '*'); return; }
    if (EMBEDDED) parent.postMessage({ libre: 'closed' }, '*'); else window.close();
  });
  addEventListener('message', (e) => { if (EMBEDDED && e.source === parent && e.data?.libre === 'close') closeCurrentChat(); });
}
export const openPaneChat = () => emit('open-chat', PANE);
