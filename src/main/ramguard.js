// «Оптимизация»: нагрузка всех процессов Libre и ограничитель оперативной памяти.
function createRamGuard({ app, setting, clean, restart, isHidden }) {
  let timer = null, last = null, cleans = 0, freed = 0, over = 0, nextAt = 0;

  function stats() {
    // два вопроса подряд дали бы нулевой процессор: Chromium считает его с прошлого вызова
    if (last && Date.now() - last.t < 900) return last;
    const list = app.getAppMetrics();
    let mem = 0, cpu = 0;
    for (const p of list) { mem += p.memory?.privateBytes || p.memory?.workingSetSize || 0; cpu += p.cpu?.percentCPUUsage || 0; }
    last = { t: Date.now(), mem: mem * 1024, cpu: Math.min(100, cpu), processes: list.length };
    return last;
  }

  const limitBytes = () => Math.max(256, Math.min(4096, Number(setting('ramLimitMb')) || 768)) * 1048576;

  async function check() {
    if (!setting('ramLimit')) return;
    const s = stats();
    const limit = limitBytes();
    if (s.mem <= limit) { over = 0; return; }
    if (Date.now() < nextAt) return;
    const hard = !!setting('ramHard');
    nextAt = Date.now() + (hard ? 20_000 : 60_000);
    over++;
    cleans++;
    await clean();
    setTimeout(() => {
      const after = stats();
      if (after.mem < s.mem) freed += s.mem - after.mem;
      // жёсткий предел: чистки не помогают, а окно свёрнуто — перезагружаем страницу, это возвращает память полностью
      if (hard && over >= 3 && after.mem > limit && isHidden()) { over = 0; restart(); }
    }, 2500).unref?.();
  }

  function sync() {
    clearInterval(timer);
    timer = null;
    over = 0;
    if (setting('ramLimit')) { timer = setInterval(() => check().catch(() => {}), 10_000); timer.unref?.(); }
  }
  return { stats: () => ({ ...stats(), limit: limitBytes(), cleans, freed }), sync, check, stop: () => clearInterval(timer) };
}
module.exports = { createRamGuard };
