// ==LibrePlugin==
// @id          my-first
// @name        Мой первый плагин
// @author      Ваше имя
// @version     1.0
// @description Кнопка с кубиком и пункт «Посчитать слова» в меню сообщения
// @icon        🎲
// @allow       composer, menu
// ==/LibrePlugin==
//
// Как этим пользоваться
// 1. Откройте файл в Блокноте, поменяйте @id, @name и код. В @id — латинские буквы, цифры и дефис.
// 2. В Libre: Настройки → Плагины → «Добавить» → «Установить из файла».
// 3. Поправили файл — установите его ещё раз, Libre обновит плагин.
//
// Разрешения (@allow) — просите только нужные, Libre покажет их перед установкой:
//   composer      поле ввода и кнопки рядом с ним
//   menu          пункт в меню сообщения
//   messages      текст новых сообщений
//   send          отправка сообщений от имени человека
//   css           оформление
//   net:сайт.ru   запросы на один сайт, например net:api.example.com
//
// Что можно вызвать:
//   libre.toast('текст')                                   — сообщение внизу окна
//   libre.log(что угодно)                                  — запись в консоль (Ctrl + Shift + I)
//   await libre.dialog({ title, text, ok, fields: [{ name, label, type, value, options }] })
//                                                          — окно с полями; вернёт { имя: значение } или null
//                                                            type: text, textarea, number, checkbox, select
//   await libre.storage.get('ключ', поУмолчанию)           — своё хранилище, до 256 КБ
//   await libre.storage.set('ключ', значение)
//   libre.composer.button({ icon: '🎲', title: 'Кубик' }, fn)   — кнопка; fn({ chatId, text }), вернёте строку — она встанет в поле
//   libre.composer.onSend((text, { chatId }) => ...)       — перед отправкой: верните новый текст или false, чтобы не отправлять
//   await libre.composer.get() / libre.composer.set('текст')
//   libre.messages.on((m) => ...)                          — новое сообщение: { id, chatId, chat, author, outgoing, date, type, text }
//   libre.messages.menu('Название', (m) => ...)            — пункт в меню сообщения
//   await libre.send(chatId, 'текст')                      — отправить, не чаще 20 раз в минуту
//   libre.css('body { ... }')                              — стили, без url() и @import
//   await libre.fetch('https://api.example.com/x', { method, headers, body })   — вернёт { ok, status, text }
//
// Код работает в песочнице: document, window и обычный fetch здесь недоступны.

libre.composer.button({ icon: '🎲', title: 'Бросить кубик' }, ({ text }) => {
  const n = 1 + Math.floor(Math.random() * 6);
  return (text ? text + ' ' : '') + `🎲 Выпало ${n}`;
});

libre.messages.menu('Посчитать слова', (m) => {
  const n = m.text.split(/\s+/).filter(Boolean).length;
  libre.toast(`Слов: ${n}, знаков: ${m.text.length}`);
});
