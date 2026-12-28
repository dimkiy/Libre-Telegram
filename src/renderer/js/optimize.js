// «Оптимизация»: сколько Libre берёт у компьютера прямо сейчас, профили производительности и предел памяти.
import { h, clear, size, toast } from './util.js';
import { state, setSetting } from './state.js';
import { PERF } from './features.js';
import { liveRate } from './livewall.js';
import { isActive } from './active.js';

export function pageOptimize(box) {
  const bar = h('i'), badge = h('b', { class: 'op-badge' }), cpu = h('b', {}, '…'), ram = h('b', {}, '…'), vid = h('b', {}, '…'), sub = h('span', { class: 'muted small' });
  const profiles = h('div', { class: 'op-profiles' });
  const guard = h('div', { class: 'set-group' });
  box.append(
    h('div', { class: 'op-load' }, h('div', { class: 'op-row' }, h('span', {}, 'Нагрузка'), badge), h('div', { class: 'op-bar' }, bar), sub),
    h('div', { class: 'op-tiles' }, h('div', {}, h('span', {}, 'Процессор'), cpu), h('div', {}, h('span', {}, 'Память'), ram), h('div', {}, h('span', {}, 'Видео и обои'), vid)),
    h('h3', {}, 'Профиль'), profiles, h('h3', {}, 'Предел памяти'), guard);

  const drawProfiles = () => clear(profiles).append(...Object.entries(PERF).map(([id, p]) => h('button', { class: 'op-prof' + ((state.settings.perf || 'balance') === id ? ' on' : ''), 'data-perf': id, onclick: async () => { await setSetting('perf', id); drawProfiles(); } }, h('b', {}, p.name), h('span', {}, p.sub))));
  drawProfiles();

  let limBar = null, limText = null;
  const sw = (k, label, text) => {
    const cb = h('input', { type: 'checkbox', checked: !!state.settings[k], 'data-k': k });
    cb.addEventListener('change', async () => { await setSetting(k, cb.checked); drawGuard(); });
    return h('label', { class: 'set-row' }, h('div', {}, h('div', {}, label), h('div', { class: 'muted small' }, text)), h('span', { class: 'switch' }, cb, h('span')));
  };
  const mb = (v) => (v >= 1024 ? (v / 1024).toFixed(v % 1024 ? 1 : 0).replace('.', ',') + ' ГБ' : v + ' МБ');
  function drawGuard() {
    clear(guard).append(sw('ramLimit', 'Ограничивать память', 'Когда Libre займёт больше предела, он освободит кэш картинок, анимаций и сети'));
    limBar = limText = null;
    if (!state.settings.ramLimit) return;
    const cur = Number(state.settings.ramLimitMb) || 768;
    const val = h('b', {}, mb(cur));
    const range = h('input', { type: 'range', min: 256, max: 2048, step: 64, value: cur, 'aria-label': 'Предел памяти' });
    range.addEventListener('input', () => { val.textContent = mb(Number(range.value)); });
    range.addEventListener('change', async () => { await setSetting('ramLimitMb', Number(range.value)); drawGuard(); tick(); });
    limBar = h('i');
    limText = h('div', { class: 'muted small' });
    guard.append(
      h('div', { class: 'set-row col' }, h('div', { class: 'op-chips' }, [256, 512, 768, 1024, 1536].map((v) => h('button', { class: 'op-chip' + (v === cur ? ' on' : ''), onclick: async () => { await setSetting('ramLimitMb', v); drawGuard(); tick(); } }, mb(v)))), h('div', { class: 'range-row' }, range, val)),
      sw('ramHard', 'Жёсткий предел', 'Чистит чаще. Если не помогает, а окно свёрнуто, перезагружает страницу: вход, черновики и чаты сохраняются, музыка остановится'),
      h('div', { class: 'set-row col' }, h('div', { class: 'op-bar' }, limBar), limText));
  }
  drawGuard();
  box.append(h('div', { class: 'set-group' }, h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Освободить память сейчас'), h('div', { class: 'muted small' }, 'Кэш загрузится снова, когда понадобится')),
    h('button', { class: 'btn small', onclick: async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const before = await window.libre.perf.clean();
        await new Promise((r) => setTimeout(r, 1500));
        const after = (await window.libre.perf.stats()).mem;
        toast(before > after ? `Освобождено ${size(before - after)}` : 'Лишнего в памяти не нашлось');
      } catch (er) { toast(er.message, 'bad'); }
      b.disabled = false;
      tick();
    } }, 'Освободить'))));

  async function tick() {
    const s = await window.libre.perf.stats().catch(() => null);
    if (!s || !box.isConnected) return;
    const videos = [...document.querySelectorAll('video')].filter((v) => !v.paused).length;
    cpu.textContent = s.cpu.toFixed(1).replace('.', ',') + ' %';
    ram.textContent = size(s.mem);
    vid.textContent = `${videos} · ${liveRate() ? liveRate() + ' к/с' : 'обои стоят'}`;
    // общая оценка: процессор важнее, память — до 1,5 ГБ
    const load = Math.round(Math.min(100, Math.max(s.cpu * 2.5, s.mem / 1.5 / 1073741824 * 100)));
    const lvl = load < 35 ? ['Низкая', 'ok'] : load < 65 ? ['Средняя', 'mid'] : ['Высокая', 'hot'];
    badge.textContent = `${lvl[0]} · ${load}%`;
    badge.className = 'op-badge ' + lvl[1];
    bar.style.width = load + '%';
    bar.className = lvl[1];
    sub.textContent = `Процессов: ${s.processes}, вместе с TDLib`;
    if (limBar) {
      const k = Math.min(100, s.mem / s.limit * 100);
      limBar.style.width = k + '%';
      limBar.className = k > 95 ? 'hot' : k > 75 ? 'mid' : 'ok';
      limText.textContent = `${size(s.mem)} из ${size(s.limit)} · ${s.mem > s.limit ? 'выше предела' : 'норма'} · очисток: ${s.cleans}` + (s.freed ? `, освобождено ${size(s.freed)}` : '');
    }
  }
  tick();
  const t = setInterval(() => { if (!box.isConnected) { clearInterval(t); return; } if (isActive()) tick(); }, 2000);
}
