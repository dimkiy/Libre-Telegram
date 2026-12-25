# Переносит оформление Libre для Android в ПК-версию: темы .attheme, иконки drawable и анимации вкладок.
# Запуск: python scripts/android-design.py <папка TMessagesProj/src/main> — пишет src/renderer/design/*
import base64, json, math, os, re, sys
import xml.etree.ElementTree as ET

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'renderer', 'design')
A = '{http://schemas.android.com/apk/res/android}'
os.makedirs(OUT, exist_ok=True)
read = lambda *p: open(os.path.join(SRC, *p), encoding='utf-8').read()
BAR = 'java/org/telegram/ui/ActionBar'

# ---------- темы ----------
defaults, fallback = {}, {}
colors_src = read(BAR, 'ThemeColors.java')
const = {'TELEGRAM_COLOR': 0xFF229AF0}
for m in re.finditer(r'int (\w+) = (0x[0-9a-fA-F]+)', colors_src): const[m[1]] = int(m[2], 16)
for m in re.finditer(r'defaultColors\[key_(\w+)\] = ([^;]+);', colors_src):
    v = m[2].strip()
    if re.fullmatch(r'0x[0-9a-fA-F]+', v): defaults[m[1]] = int(v, 16)
    elif v in const: defaults[m[1]] = const[v]
for m in re.finditer(r'fallbackKeys\.put\(key_(\w+), key_(\w+)\)', read(BAR, 'Theme.java')): fallback[m[1]] = m[2]

def theme(name):
    out = {}
    raw = open(os.path.join(SRC, 'assets', name + '.attheme'), 'rb').read().split(b'WPS')[0].decode('utf-8', 'ignore')
    for line in raw.splitlines():
        k, _, v = line.partition('=')
        if re.fullmatch(r'-?\d+', v.strip()): out[k.strip()] = int(v) & 0xffffffff
    return out

VARS = {
    'window': 'windowBackgroundWhite', 'window-gray': 'windowBackgroundGray', 'actionbar': 'windowBackgroundWhite',
    'ab-title': 'windowBackgroundWhiteBlackText', 'ab-icon': 'windowBackgroundWhiteBlackText', 'ab-sub': 'windowBackgroundWhiteGrayText',
    'name': 'chats_name', 'message': 'chats_message', 'name-message': 'chats_nameMessage', 'date': 'chats_date',
    'counter': 'chats_unreadCounter', 'counter-muted': 'chats_unreadCounterMuted', 'online': 'chats_onlineCircle', 'read-check': 'chats_sentReadCheck',
    'draft': 'chats_draft', 'pinned': 'chats_pinnedOverlay', 'selected': 'chats_tabletSelectedOverlay', 'selector': 'listSelectorSDK21', 'divider': 'divider',
    'wallpaper': 'chat_wallpaper', 'in': 'chat_inBubble', 'out': 'chat_outBubble', 'text-in': 'chat_messageTextIn', 'text-out': 'chat_messageTextOut',
    'time-in': 'chat_inTimeText', 'time-out': 'chat_outTimeText', 'check-out': 'chat_outSentCheckRead',
    'reply-in': 'chat_inReplyNameText', 'reply-out': 'chat_outReplyNameText', 'link-in': 'chat_messageLinkIn', 'fwd-in': 'chat_inForwardedNameText', 'fwd-out': 'chat_outForwardedNameText',
    'panel': 'chat_messagePanelBackground', 'panel-hint': 'chat_messagePanelHint', 'panel-icons': 'chat_messagePanelIcons', 'send': 'chat_messagePanelSend',
    'top-panel': 'chat_topPanelBackground', 'blue-text': 'windowBackgroundWhiteBlueText', 'gray-text': 'windowBackgroundWhiteGrayText', 'dialog': 'dialogBackground',
    'fab': 'chats_actionBackground', 'libre': 'featuredStickers_addButton', 'libre-bg': 'windowBackgroundGray', 'cardsolid': 'windowBackgroundWhite',
    'menu-bg': 'actionBarDefaultSubmenuBackground', 'menu-text': 'actionBarDefaultSubmenuItem', 'menu-icon': 'actionBarDefaultSubmenuItemIcon',
    'glass-tabs': 'glass_targetMainTabs', 'glass-top': 'glass_targetMainTopPanel', 'search-bg': 'glass_targetMainTopPanel', 'tab-sel': 'glass_tabSelected',
    'folder-on': 'actionBarTabActiveText', 'folder-off': 'actionBarTabUnactiveText', 'folder-line': 'actionBarTabLine',
}
# старые классы ПК-версии выражаем через те же цвета
DARK = {'glass': 'rgba(14, 14, 20, .42)', 'glass-solid': 'rgba(26, 27, 34, .94)', 'glass-edge': 'rgba(255, 255, 255, .10)', 'g-text': 'var(--ab-title)', 'g-text2': 'var(--gray-text)',
        'g-text3': 'rgba(255, 255, 255, .36)', 'card': 'var(--cardsolid)', 'card2': 'rgba(255, 255, 255, .08)', 'line': 'rgba(255, 255, 255, .07)', 'service': 'rgba(55, 55, 55, .59)', 'service-text': '#fff',
        'file-in': 'rgba(255, 255, 255, .08)', 'file-out': 'rgba(255, 255, 255, .12)', 'tab-off': 'rgba(255, 255, 255, .92)', 'rim-top': 'rgba(255, 255, 255, .024)', 'rim-bottom': 'rgba(255, 255, 255, .067)',
        'pill-top': 'rgba(255, 255, 255, .157)', 'pill-bottom': 'rgba(255, 255, 255, .078)', 'pill-shadow': 'transparent', 'sw-track': 'rgba(255, 255, 255, .15)', 'sw-edge': 'rgba(255, 255, 255, .45)', 'sw-thumb': 'rgba(255, 255, 255, .55)',
        'shadow': '0 10px 34px rgba(0, 0, 0, .42)', 'icon-border': 'linear-gradient(rgba(255, 255, 255, .3), transparent 50%, rgba(255, 255, 255, .1))'}
LIGHT = {'glass': 'rgba(255, 255, 255, .55)', 'glass-solid': 'rgba(255, 255, 255, .96)', 'glass-edge': 'rgba(0, 0, 0, .08)', 'g-text': 'var(--ab-title)', 'g-text2': 'var(--gray-text)',
         'g-text3': 'rgba(0, 0, 0, .38)', 'card': 'var(--cardsolid)', 'card2': 'rgba(0, 0, 0, .05)', 'line': 'rgba(0, 0, 0, .08)', 'service': 'rgba(0, 0, 0, .28)', 'service-text': '#fff',
         'file-in': 'rgba(0, 0, 0, .05)', 'file-out': 'rgba(0, 0, 0, .08)', 'tab-off': '#1a1d21', 'rim-top': 'rgba(0, 0, 0, .067)', 'rim-bottom': 'rgba(0, 0, 0, .125)',
         'pill-top': '#fff', 'pill-bottom': '#fff', 'pill-shadow': 'rgba(0, 0, 0, .125)', 'sw-track': 'rgba(0, 0, 0, .12)', 'sw-edge': 'rgba(0, 0, 0, .32)', 'sw-thumb': 'rgba(0, 0, 0, .28)',
         'shadow': '0 10px 30px rgba(0, 0, 0, .14)', 'icon-border': 'none'}

def css(c):
    a, r, g, b = c >> 24, c >> 16 & 255, c >> 8 & 255, c & 255
    return '#%02x%02x%02x' % (r, g, b) if a == 255 else 'rgba(%d, %d, %d, %s)' % (r, g, b, ('%.3f' % (a / 255)).rstrip('0').rstrip('.'))

lum = lambda c: (0.299 * (c >> 16 & 255) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255)) / 255
def spring(k, d, n=28):
    # PrizmaSpring: масса 1, жёсткость k, затухание d -> кривая linear() и длительность
    z = d / (2 * math.sqrt(k)); w = math.sqrt(k); T = round(6.5 / (z * w), 2)
    def x(t):
        if z >= 1: return 1 - math.exp(-w * t) * (1 + w * t)
        wd = w * math.sqrt(1 - z * z)
        return 1 - math.exp(-z * w * t) * (math.cos(wd * t) + z * w / wd * math.sin(wd * t))
    return T, 'linear(' + ', '.join('%.4g' % (1 if i == n else x(T * i / n)) for i in range(n + 1)) + ')'

SPRINGS = {'settle': (280, 22), 'pop': (520, 16), 'fade': (420, 32), 'knob': (320, 18), 'menu': (300, 23), 'row': (300, 24), 'release': (300, 14)}
out = ['/* Файл создан scripts/android-design.py из тем Libre для Android. Руками не править. */']
out.append(':root {\n' + '\n'.join('  --sp-%s: %ss %s;' % ((n,) + spring(*v)) for n, v in SPRINGS.items()) + '\n}')  # PrizmaMotion
for tid, asset in [('night', 'night'), ('darkblue', 'darkblue'), ('blue', 'bluebubbles'), ('day', 'day'), ('arctic', 'arctic')]:
    t = theme(asset)
    def get(k, seen=()):
        if k in t: return t[k]
        if k in fallback and k not in seen: return get(fallback[k], seen + (k,))
        return defaults[k]
    dark = lum(get('windowBackgroundWhite')) < .5
    v = {n: css(get(k)) for n, k in VARS.items()}
    v['on-libre'] = '#111114' if lum(get('featuredStickers_addButton')) > .62 else '#fff'
    v['on-tab'] = '#111114' if lum(get('glass_tabSelected')) > .62 else '#fff'
    v.update(DARK if dark else LIGHT)
    v['switch'] = 'var(--libre)'
    out.append('[data-theme="%s"] {\n  color-scheme: %s;\n%s\n}' % (tid, 'dark' if dark else 'light', '\n'.join('  --%s: %s;' % kv for kv in v.items())))
open(os.path.join(OUT, 'themes.css'), 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')

# ---------- иконки ----------
ICONS = {
    'search': 'outline_header_search', 'more': 'ic_ab_other', 'back': 'ic_ab_back', 'close': 'ic_ab_close', 'attach': 'input_attach', 'emoji': 'input_smile', 'send': 'attach_send', 'arrow': 'msg_arrowright', 'sSearch': 'msg_search', 'mic': 'input_mic',
    'reply': 'menu_reply', 'forward': 'msg_forward', 'copy': 'msg_copy', 'edit': 'msg_edit', 'delete': 'msg_delete', 'pin': 'msg_pin', 'select': 'msg_select', 'download': 'msg_download', 'image': 'msg_photos',
    'translate': 'msg_translate', 'link': 'msg_link', 'info': 'msg_info', 'bookmark': 'msg_saved', 'archive': 'msg_archive', 'lock': 'msg_secret', 'comment': 'msg_discussion', 'history': 'msg_recent',
    'gift': 'msg_gift_premium', 'folder': 'msg_folders', 'devices': 'msg2_devices', 'storage': 'msg2_data', 'bell': 'msg_notifications', 'person': 'msg_openprofile', 'logout': 'msg_leave', 'group': 'msg_groups', 'eye': 'msg_views',
    'settings': 'msg_settings_old', 'sticker': 'msg_sticker', 'palette': 'msg_theme', 'chat': 'msg_discuss', 'moon': 'menu_night_mode_24', 'upload': 'msg_shareout', 'file': 'msg_sendfile', 'zoomIn': 'msg_zoomin', 'add': 'msg_add',
    'music': 'prizma_ic_music', 'next': 'prizma_ic_next', 'prev': 'prizma_ic_prev', 'queue': 'prizma_ic_queue', 'shield': 'prizma_ic_shield', 'brush': 'prizma_ic_brush', 'lyrics': 'prizma_ic_lyrics', 'ghost': 'prizma_ic_ghost',
    # экран «Настройки» (SettingsActivity) и «Libre» (PrizmaSettingsActivity)
    'sAccount': 'settings_account', 'sChat': 'settings_chat', 'sPrivacy': 'settings_privacy', 'sSounds': 'settings_sounds', 'sData': 'settings_data', 'sFolders': 'settings_folders', 'sDevices': 'settings_devices',
    'sPremium': 'settings_premium', 'sStars': 'settings_stars', 'sGift': 'settings_gift', 'sLanguage': 'settings_language', 'sFeatures': 'settings_features', 'sPower': 'settings_power',
    'lGhost': 'libre_pref_ghost', 'lShield': 'libre_pref_shield', 'lLook': 'libre_pref_look', 'lPerson': 'libre_pref_person', 'lMusic': 'libre_pref_music', 'lMore': 'libre_pref_more', 'lDevice': 'libre_pref_device', 'lCommunity': 'libre_pref_community',
    'muted': 'list_mute', 'pinList': 'list_pin', 'sMusic': 'msg_filled_data_music', 'sWall': 'msg_photos', 'sProxy': 'msg_language', 'sHistory': 'msg_log',
}
DIRS = ['drawable', 'drawable-xxhdpi', 'drawable-xxxhdpi', 'drawable-xhdpi']

def find(name):
    for d in DIRS:
        for ext in ('.xml', '.webp', '.png'):
            p = os.path.join(SRC, 'res', d, name + ext)
            if os.path.exists(p): return p
    return None

def paint(c):
    c = (c or '').lstrip('#')
    if not re.fullmatch(r'[0-9a-fA-F]{3,8}', c): return 1
    if len(c) == 8: return round(int(c[:2], 16) / 255, 3)
    return 1

def vector(p):
    root = ET.parse(p).getroot()
    if not root.tag.endswith('vector'): return None
    paths = []
    def walk(el, tr):
        for ch in el:
            tag = ch.tag.split('}')[-1]
            g = lambda k, d=None: ch.get(A + k, d)
            if tag == 'group':
                px, py = float(g('pivotX', 0)), float(g('pivotY', 0))
                m = 'translate(%s %s) rotate(%s) scale(%s %s) translate(%s %s)' % (float(g('translateX', 0)) + px, float(g('translateY', 0)) + py, g('rotation', 0), g('scaleX', 1), g('scaleY', 1), -px, -py)
                walk(ch, (tr + ' ' + m).strip())
            elif tag == 'path':
                q = {'d': re.sub(r'\s+', ' ', g('pathData', '')).strip()}
                fill, stroke = g('fillColor'), g('strokeColor')
                if fill and paint(fill): q['f'] = paint(fill) * float(g('fillAlpha', 1))
                if stroke: q.update(s=paint(stroke) * float(g('strokeAlpha', 1)), w=float(g('strokeWidth', 1)), c=g('strokeLineCap', 'butt'), j=g('strokeLineJoin', 'miter'))
                if g('fillType') == 'evenOdd': q['e'] = 1
                if tr: q['t'] = tr
                if 'f' in q or 's' in q: paths.append(q)
    walk(root, '')
    return {'v': '0 0 %s %s' % (root.get(A + 'viewportWidth'), root.get(A + 'viewportHeight')), 'p': paths}

icons, missing = {}, []
for name, res in ICONS.items():
    p = find(res)
    if p and p.endswith('.xml'):
        v = vector(p)
        if v and v['p']: icons[name] = v; continue
        p = None
    if not p: missing.append(name + '=' + res); continue
    # картинку-маску из file:// Chromium не загружает (CORS), поэтому кладём её прямо в код
    icons[name] = {'i': 'data:image/%s;base64,%s' % (p.rsplit('.', 1)[1], base64.b64encode(open(p, 'rb').read()).decode())}

# ---------- анимации вкладок ----------
tabs = {t: json.loads(read('res', 'raw', 'tab_%s.json' % t)) for t in ('chats', 'news', 'music', 'settings')}
open(os.path.join(OUT, 'android.js'), 'w', encoding='utf-8', newline='\n').write(
    '// Файл создан scripts/android-design.py из ресурсов Libre для Android. Руками не править.\n'
    'export const ICONS = ' + json.dumps(icons, ensure_ascii=False, separators=(',', ':')) + ';\n'
    'export const TABS = ' + json.dumps(tabs, separators=(',', ':')) + ';\n')
print('иконок', len(icons), 'не найдено', missing)
