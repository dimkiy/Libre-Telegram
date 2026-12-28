# Список эмодзи для панели из EmojiData.java (Libre для Android): python scripts/build-emoji-list.py путь/EmojiData.java
# Берутся только эмодзи, для которых есть картинка в src/renderer/emoji.
import json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'renderer')
NAMES = ['Смайлы и люди', 'Животные и природа', 'Еда и напитки', 'Активность', 'Путешествия', 'Предметы', 'Символы', 'Флаги']
TONE = re.compile('[\U0001F3FB-\U0001F3FF]')
PAIRS = {'🫱\u200d🫲': '🤝', '👩\u200d🤝\u200d👩': '👭', '👩\u200d🤝\u200d👨': '👫', '👨\u200d🤝\u200d👨': '👬',
         '🧑\u200d❤\u200d🧑': '💑', '🧑\u200d❤\u200d💋\u200d🧑': '💏'}

src = open(sys.argv[1], encoding='utf8').read()
block = src[src.index('String[][] data = {'):]
block = block[:block.index('};')]
cats = [re.findall(r'"([^"]*)"', m[1]) for m in re.finditer(r'new String\[\]\s*\{([^{}]*)\}', block)]
images = json.loads(re.search(r'export default (\{.*\})', open(os.path.join(ROOT, 'emoji', 'map.js'), encoding='utf8').read(), re.S)[1])
key = lambda e: e.replace('\ufe0f', '')
full = lambda k: ''.join(chr(int(c, 16)) for c in images[k].split('-'))
base = {key(e) for c in cats for e in c if key(e) in images and not TONE.search(e)}
out, tones = [], {}
for name, cat in zip(NAMES, cats):
    plain = []
    for k in dict.fromkeys(map(key, cat)):
        if k not in images: continue
        if not TONE.search(k): plain.append(full(k)); continue
        b = TONE.sub('', k)
        b = b if b in base else PAIRS.get(b)
        if b in base: tones.setdefault(full(b), []).append(full(k))
    out.append([name, ' '.join(plain)])
with open(os.path.join(ROOT, 'js', 'emojilist.js'), 'w', encoding='utf8', newline='\n') as f:
    f.write('// создано scripts/build-emoji-list.py: все эмодзи Telegram в порядке приложения\nexport const CATS = ' + json.dumps(out, ensure_ascii=False)
            + ';\n// оттенки кожи: основа → варианты\nexport const TONES = ' + json.dumps({k: ' '.join(v) for k, v in tones.items()}, ensure_ascii=False) + ';\n')
print(len(out), 'разделов,', sum(len(c[1].split()) for c in out), 'эмодзи,', sum(len(v) for v in tones.values()), 'оттенков')
