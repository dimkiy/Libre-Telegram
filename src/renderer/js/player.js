// Музыкальный плеер Libre: очередь, повтор, перемешивание, эквалайзер, таймер сна.
// Порт PrizmaEqualizer / PrizmaSleepTimer / PrizmaMusicStatus на WebAudio.
import { td, state, download, emit } from './state.js';
import { fileUrl, toast } from './util.js';

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_PRESETS = {
  flat: ['Ровно', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  bass: ['Бас', [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  rock: ['Рок', [4, 3, 2, 0, -1, -1, 0, 2, 3, 4]],
  pop: ['Поп', [-1, 0, 2, 3, 4, 3, 2, 0, -1, -1]],
  electro: ['Электроника', [5, 4, 1, 0, -2, 1, 0, 2, 4, 5]],
  vocal: ['Голос', [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1]],
  classic: ['Классика', [4, 3, 2, 1, -1, -1, 0, 2, 3, 4]],
  hiphop: ['Хип-хоп', [5, 4, 1, 3, -1, -1, 1, -1, 2, 3]],
  treble: ['Высокие', [0, 0, 0, 0, 0, 1, 3, 5, 6, 7]],
};

export function trackFromMessage(msg) {
  const c = msg?.content;
  if (c?._ !== 'messageAudio') return null;
  const a = c.audio;
  return {
    chatId: msg.chat_id,
    msgId: msg.id,
    file: a.audio,
    title: a.title || a.file_name?.replace(/\.[^.]+$/, '') || 'Без названия',
    performer: a.performer || '',
    duration: a.duration,
    cover: a.album_cover_thumbnail?.file || null,
    mini: a.album_cover_minithumbnail || null,
  };
}

class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';
    this.queue = [];
    this.index = -1;
    this.loading = false;      // трек ещё скачивается
    this.startPaused = false;  // пока он качался, нажали паузу
    this.loadSeq = 0;
    this.shuffle = false;
    this.repeat = 'off'; // off | all | one
    this.ctx = null;
    this.sleepAt = 0;
    this.sleepTimer = null;
    this.eq = { enabled: false, preset: 'flat', bands: EQ_PRESETS.flat[1].slice(), bass: 0, volume: 1 };
    this.statusSet = false;

    const fire = (t) => this.dispatchEvent(new Event(t));
    this.audio.addEventListener('timeupdate', () => fire('time'));
    this.audio.addEventListener('play', () => { fire('state'); this.updateStatus(); });
    this.audio.addEventListener('pause', () => { fire('state'); this.scheduleStatusRestore(); });
    this.audio.addEventListener('loadedmetadata', () => fire('time'));
    this.audio.addEventListener('ended', () => this.onEnded());
    this.audio.addEventListener('error', () => { if (this.current) toast('Не удалось воспроизвести трек', 'bad'); });

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => this.toggle());
      navigator.mediaSession.setActionHandler('pause', () => this.toggle());
      navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
      navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
    }
  }

  async init() {
    const saved = await window.libre.get('music.eq');
    if (saved) this.eq = { ...this.eq, ...saved };
    this.audio.volume = this.eq.volume ?? 1;
  }

  get current() {
    return this.queue[this.index] || null;
  }

  // длина трека в секундах; пока файл не разобран (или браузер её не знает) — из данных Telegram
  get length() {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : this.current?.duration || 0;
  }

  get playing() {
    return this.loading ? !this.startPaused : !this.audio.paused;
  }

  graph() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaElementSource(this.audio);
    this.bassNode = this.ctx.createBiquadFilter();
    this.bassNode.type = 'lowshelf';
    this.bassNode.frequency.value = 90;
    this.bands = EQ_FREQS.map((f, i) => {
      const b = this.ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1.1;
      return b;
    });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    let node = src.connect(this.bassNode);
    for (const b of this.bands) node = node.connect(b);
    node.connect(this.analyser).connect(this.ctx.destination);
    this.applyEq();
  }

  applyEq() {
    if (!this.ctx) return;
    const on = this.eq.enabled;
    this.bands.forEach((b, i) => { b.gain.value = on ? this.eq.bands[i] || 0 : 0; });
    this.bassNode.gain.value = on ? this.eq.bass || 0 : 0;
  }

  async setEq(patch) {
    this.eq = { ...this.eq, ...patch };
    this.applyEq();
    await window.libre.set('music.eq', this.eq);
    this.dispatchEvent(new Event('eq'));
  }

  setVolume(v) {
    this.audio.volume = Math.max(0, Math.min(1, v));
    this.eq.volume = this.audio.volume;
    window.libre.set('music.eq', this.eq);
  }

  async play(queue, index = 0) {
    this.queue = queue.filter(Boolean);
    this.index = Math.max(0, Math.min(index, this.queue.length - 1));
    await this.load();
  }

  async load() {
    const t = this.current;
    if (!t) return;
    const seq = ++this.loadSeq;
    // прежний трек убираем сразу: иначе он доигрывает под названием нового и показывает свою длительность
    this.loading = true;
    this.startPaused = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.dispatchEvent(new Event('track'));
    this.dispatchEvent(new Event('state'));
    const p = await Promise.resolve(download(t.file, 32)).catch(() => null);
    if (seq !== this.loadSeq) return; // успели переключить
    if (!p) {
      this.loading = false;
      this.dispatchEvent(new Event('state'));
      toast('Файл трека недоступен', 'bad');
      return;
    }
    this.graph();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    if (seq !== this.loadSeq) return;
    this.loading = false;
    this.audio.src = fileUrl(p);
    try {
      if (this.startPaused) this.dispatchEvent(new Event('state'));
      else await this.audio.play();
    } catch (e) {
      if (e.name !== 'AbortError') toast('Ошибка воспроизведения: ' + e.message, 'bad');
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.performer });
    }
    this.remember(t);
  }

  async remember(t) {
    const recent = ((await window.libre.get('music.recent')) || []).filter((x) => !(x.chatId === t.chatId && x.msgId === t.msgId));
    recent.unshift({ chatId: t.chatId, msgId: t.msgId, title: t.title, performer: t.performer, duration: t.duration });
    window.libre.set('music.recent', recent.slice(0, 100));
  }

  toggle() {
    if (!this.current) return;
    if (this.loading) {
      this.startPaused = !this.startPaused;
      this.dispatchEvent(new Event('state'));
      return;
    }
    if (!this.audio.getAttribute('src')) { this.load(); return; } // в прошлый раз не скачался — пробуем снова
    if (this.audio.paused) {
      this.ctx?.resume();
      this.audio.play();
    } else this.audio.pause();
  }

  stop() {
    this.loadSeq++;
    this.loading = false;
    this.audio.pause();
    this.queue = [];
    this.index = -1;
    this.audio.removeAttribute('src');
    this.dispatchEvent(new Event('track'));
    this.restoreStatus();
  }

  next(auto = false) {
    if (!this.queue.length) return;
    if (this.shuffle && this.queue.length > 1) {
      let i;
      do i = Math.floor(Math.random() * this.queue.length); while (i === this.index);
      this.index = i;
    } else if (this.index + 1 < this.queue.length) {
      this.index++;
    } else if (this.repeat === 'all' || !auto) {
      this.index = 0;
    } else {
      this.audio.pause();
      return;
    }
    this.load();
  }

  prev() {
    if (this.audio.currentTime > 4 || !this.queue.length) {
      this.audio.currentTime = 0;
      return;
    }
    this.index = (this.index - 1 + this.queue.length) % this.queue.length;
    this.load();
  }

  onEnded() {
    if (this.repeat === 'one') {
      this.audio.currentTime = 0;
      this.audio.play();
      return;
    }
    this.next(true);
  }

  seek(fraction) {
    if (this.audio.getAttribute('src') && this.length) this.audio.currentTime = fraction * this.length;
  }

  enqueue(track, playNext = false) {
    if (!this.current) return this.play([track], 0);
    this.queue.splice(playNext ? this.index + 1 : this.queue.length, 0, track);
    this.dispatchEvent(new Event('queue'));
    toast(playNext ? 'Будет следующим' : 'Добавлено в очередь');
  }

  // Таймер сна: минуты, 0 — выключить, -1 — до конца трека.
  sleep(minutes) {
    clearTimeout(this.sleepTimer);
    this.sleepAt = 0;
    if (minutes === -1) {
      const left = (this.length - this.audio.currentTime) * 1000;
      if (left > 0) minutes = left / 60000;
    }
    if (minutes > 0) {
      this.sleepAt = Date.now() + minutes * 60000;
      this.sleepTimer = setTimeout(() => { this.audio.pause(); this.sleepAt = 0; toast('Таймер сна: музыка остановлена'); this.dispatchEvent(new Event('state')); }, minutes * 60000);
    }
    this.dispatchEvent(new Event('state'));
  }

  levels() {
    if (!this.analyser) return null;
    const a = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(a);
    return a;
  }

  // Трек в «О себе», пока играет музыка (PrizmaMusicStatus).
  async updateStatus() {
    clearTimeout(this.restoreTimer);
    const t = this.current;
    if (!t || !state.settings.musicStatus || !state.me) return;
    try {
      if (!this.statusSet) {
        const full = await td({ _: 'getUserFullInfo', user_id: state.me.id });
        const backup = await window.libre.get('music.bioBackup');
        if (backup === undefined || backup === null) await window.libre.set('music.bioBackup', full.bio?.text || '');
      }
      const limit = state.options.bio_length_max || 70;
      const bio = ('🎵 ' + [t.performer, t.title].filter(Boolean).join(' — ')).slice(0, limit);
      await td({ _: 'setBio', bio });
      this.statusSet = true;
    } catch { /* не страшно */ }
  }

  scheduleStatusRestore() {
    clearTimeout(this.restoreTimer);
    this.restoreTimer = setTimeout(() => this.restoreStatus(), 30_000);
  }

  async restoreStatus() {
    if (!this.statusSet) return;
    const backup = await window.libre.get('music.bioBackup');
    try {
      await td({ _: 'setBio', bio: backup || '' });
      await window.libre.set('music.bioBackup', null);
      this.statusSet = false;
    } catch { /* повторим в следующий раз */ }
  }
}

export const player = new Player();
emit('player-ready', player);
