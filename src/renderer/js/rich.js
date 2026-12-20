// «Богатые» посты Telegram (messageRichMessage): заголовки, абзацы, цитаты, списки, фото и видео.
// Раньше Libre показывал вместо них просто «Сообщение».
import { h, fileUrl, minithumb } from './util.js';
import { td, download } from './state.js';
import { customEmoji } from './chats.js';

export function richText(t) {
  if (!t) return '';
  switch (t._) {
    case 'richTextPlain': return t.text;
    case 'richTexts': return h('span', {}, t.texts.map(richText));
    case 'richTextBold': return h('b', {}, richText(t.text));
    case 'richTextItalic': return h('i', {}, richText(t.text));
    case 'richTextUnderline': return h('u', {}, richText(t.text));
    case 'richTextStrikethrough': return h('s', {}, richText(t.text));
    case 'richTextSpoiler': return h('span', { class: 'spoiler', onclick: (e) => { e.stopPropagation(); e.currentTarget.classList.add('shown'); } }, richText(t.text));
    case 'richTextSubscript': return h('sub', {}, richText(t.text));
    case 'richTextSuperscript': return h('sup', {}, richText(t.text));
    case 'richTextMarked': return h('mark', {}, richText(t.text));
    case 'richTextFixed': return h('code', {}, richText(t.text));
    case 'richTextUrl': case 'richTextReferenceLink': case 'richTextAnchorLink':
      return h('a', { href: '#', onclick: (e) => { e.preventDefault(); e.stopPropagation(); import('./links.js').then((l) => l.openAnyLink(t.url)); } }, richText(t.text));
    case 'richTextEmailAddress': return h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.libre.openLink('mailto:' + t.email_address); } }, richText(t.text));
    case 'richTextCustomEmoji': return t.custom_emoji_id && t.custom_emoji_id !== '0' ? customEmoji(t.custom_emoji_id, 20, 'cemoji', t.alternative_text || '') : (t.alternative_text || '');
    case 'richTextMathematicalExpression': return h('code', {}, t.expression);
    case 'richTextButton': return h('span', { class: 'rich-btn' }, t.button?.text || '');
    case 'richTextAnchor': return '';
    case 'richTextIcon': return '';
    case 'richTextDiff': return richText(t.text);
    default: return t.text ? richText(t.text) : '';
  }
}

function media(file, mini, isVideo) {
  const box = h('div', { class: 'rich-media' });
  if (mini) box.style.backgroundImage = `url(${minithumb(mini)})`;
  if (file) download(file, 8).then((p) => {
    if (!p) return;
    box.append(isVideo ? h('video', { src: fileUrl(p), controls: true, preload: 'metadata', playsinline: true }) : h('img', { src: fileUrl(p), loading: 'lazy' }));
  });
  return box;
}

function cap(c) {
  return c?.text && (c.text._ !== 'richTextPlain' || c.text.text) ? h('div', { class: 'rich-cap muted small' }, richText(c.text)) : null;
}

export function pageBlock(b) {
  switch (b._) {
    case 'pageBlockTitle': return h('h2', { class: 'rich-title' }, richText(b.title));
    case 'pageBlockSubtitle': return h('h3', { class: 'rich-sub' }, richText(b.subtitle));
    case 'pageBlockHeader': case 'pageBlockSectionHeading': return h('h3', { class: 'rich-h' }, richText(b.header || b.text));
    case 'pageBlockSubheader': return h('h4', { class: 'rich-h' }, richText(b.subheader));
    case 'pageBlockKicker': return h('div', { class: 'rich-kicker' }, richText(b.kicker));
    case 'pageBlockParagraph': return h('p', { class: 'rich-p' }, richText(b.text));
    case 'pageBlockThinking': return h('p', { class: 'rich-p muted' }, richText(b.text));
    case 'pageBlockPreformatted': return h('pre', { class: 'rich-pre' }, h('code', {}, richText(b.text)));
    case 'pageBlockFooter': return h('div', { class: 'rich-cap muted small' }, richText(b.footer));
    case 'pageBlockDivider': return h('hr', { class: 'rich-hr' });
    case 'pageBlockMathematicalExpression': return h('pre', { class: 'rich-pre' }, b.expression);
    case 'pageBlockAuthorDate': return h('div', { class: 'muted small' }, richText(b.author));
    case 'pageBlockList': return h('ul', { class: 'rich-list' }, b.items.map((it) => h('li', { 'data-label': it.has_checkbox ? (it.is_checked ? '☑' : '☐') : it.label }, it.blocks.map(pageBlock).filter(Boolean))));
    case 'pageBlockBlockQuote': case 'pageBlockExpandableBlockQuote':
      return h('blockquote', { class: 'rich-quote' }, b.blocks.map(pageBlock).filter(Boolean), cap({ text: b.credit }));
    case 'pageBlockPullQuote': return h('blockquote', { class: 'rich-quote' }, richText(b.text), cap({ text: b.credit }));
    case 'pageBlockPhoto': {
      const s = b.photo?.sizes || [];
      const pick = s.find((x) => x.type === 'x') || s[s.length - 1];
      return h('figure', { class: 'rich-fig' }, media(pick?.photo, b.photo?.minithumbnail, false), cap(b.caption));
    }
    case 'pageBlockVideo': return h('figure', { class: 'rich-fig' }, media(b.video?.video, b.video?.minithumbnail, true), cap(b.caption));
    case 'pageBlockAnimation': return h('figure', { class: 'rich-fig' }, media(b.animation?.animation, b.animation?.minithumbnail, true), cap(b.caption));
    case 'pageBlockCover': return pageBlock(b.cover);
    case 'pageBlockCollage': case 'pageBlockSlideshow': return h('div', { class: 'rich-collage' }, b.blocks.map(pageBlock).filter(Boolean), cap(b.caption));
    case 'pageBlockDetails': return h('details', { open: b.is_open }, h('summary', {}, richText(b.header)), b.blocks.map(pageBlock).filter(Boolean));
    case 'pageBlockTable': return h('table', { class: 'rich-table' }, b.cells.map((row) => h('tr', {}, row.map((c) => h(c.is_header ? 'th' : 'td', {}, richText(c.text))))));
    case 'pageBlockEmbeddedPost': return h('blockquote', { class: 'rich-quote' }, h('b', {}, b.author), b.blocks.map(pageBlock).filter(Boolean));
    case 'pageBlockChatLink': return h('div', { class: 'rich-p' }, '@' + b.username + ' — ' + b.title);
    case 'pageBlockAnchor': return null;
    default: return null;
  }
}

export function richMessage(m) {
  const rm = m.content.message;
  const box = h('div', { class: 'rich text' }, (rm.blocks || []).map(pageBlock).filter(Boolean));
  if (!rm.is_full) {
    const more = h('button', { class: 'btn small ghost rich-more', onclick: async (e) => {
      e.stopPropagation();
      more.disabled = true;
      const full = await td({ _: 'getFullRichMessage', chat_id: m.chat_id, message_id: m.id }).catch(() => null);
      if (!full) { more.disabled = false; return; }
      box.replaceChildren(...(full.blocks || []).map(pageBlock).filter(Boolean));
    } }, 'Показать полностью');
    box.append(more);
  }
  return box;
}

