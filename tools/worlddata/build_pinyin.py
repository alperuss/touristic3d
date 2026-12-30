"""public/world/transit/pinyin.txt: how Chinese stop names are read, for the 200 000 stops of China and Taiwan that have no English name on the map.
    python3 build_pinyin.py DICTS NAMES OUT
DICTS: folder with pinyin_dict.json and phrases_dict.json of the package pypinyin (pip download pypinyin; MIT); NAMES: a text file with one name per line.
Only characters that occur in the names are kept, and only words that are read differently from their characters one by one. Read by src/core/pinyin.ts:
first line: "zuo左作坐..." per syllable, separated by blanks; second line: "银行yin'hang" per word."""
import json, re, sys, unicodedata
from collections import Counter, defaultdict

d, names, out = sys.argv[1:4]; one = {chr(int(k)): v for k, v in json.load(open(f"{d}/pinyin_dict.json")).items()}; many = json.load(open(f"{d}/phrases_dict.json"))
flat = lambda s: "".join(c for c in unicodedata.normalize("NFD", s.replace("ü", "v")) if "a" <= c <= "z")      # lü -> lv for now, so that it stays one vowel
flat2 = lambda s: flat(unicodedata.normalize("NFC", re.sub("[\u0300\u0301\u0304\u030c]", "", unicodedata.normalize("NFD", s)))).replace("v", "u")      # signs write Luyou for 旅游
HAN = re.compile(r"[\u3400-\u9fff]+"); runs = Counter(r for l in open(names) for r in HAN.findall(l)); chars = Counter(); [chars.update({c: n for c in r}) for r, n in runs.items()]
# the usual reading in names of places where the dictionary puts another one first
OWN = {"行": "hang", "重": "zhong", "长": "chang", "乐": "le", "都": "du", "会": "hui", "厦": "sha", "台": "tai", "堡": "bao", "圩": "xu", "埔": "pu", "蚌": "beng", "六": "liu", "石": "shi", "大": "da", "车": "che", "区": "qu", "广": "guang", "场": "chang", "干": "gan", "塔": "ta", "弄": "long", "藏": "zang", "朝": "chao", "解": "jie", "柏": "bai", "叶": "ye", "地": "di", "洞": "dong", "合": "he", "尺": "chi", "单": "dan", "家": "jia", "南": "nan", "番": "fan", "万": "wan", "沈": "shen", "薄": "bo", "落": "luo", "曲": "qu", "卡": "ka", "角": "jiao", "寺": "si", "桥": "qiao", "佛": "fo"}
READ = {c: OWN.get(c) or flat2(one[c].split(",")[0]) for c in chars if c in one}; by = defaultdict(str)
for c, _ in chars.most_common():
    if READ.get(c): by[READ[c]] += c
EXTRA = {"重庆": "chong qing", "厦门": "xia men", "长春": "chang chun", "银行": "yin hang", "西安": "xi an", "成都": "cheng du", "乐山": "le shan", "音乐": "yin yue", "番禺": "pan yu", "六安": "lu an", "蚌埠": "beng bu", "大厦": "da sha", "朝阳": "chao yang", "行政": "xing zheng", "人行": "ren xing", "支行": "zhi hang", "学校": "xue xiao", "会计": "kuai ji", "单县": "shan xian", "铅山": "yan shan", "东阿": "dong e", "台州": "tai zhou", "丽水": "li shui", "天台": "tian tai", "亳州": "bo zhou", "黄埔": "huang pu", "大埔": "da bu", "石家庄": "shi jia zhuang", "乐清": "yue qing", "行宫": "xing gong", "西藏": "xi zang", "十里堡": "shi li pu", "百度": "bai du", "地铁": "di tie", "调度": "diao du", "人大": "ren da", "马尾": "ma wei", "柏林": "bai lin", "杉木": "shan mu"}
near = Counter(); K = {}      # word -> readings
for w, r in many.items():
    if 2 <= len(w) <= 4 and all(c in READ for c in w): q = [flat2(x[0]) for x in r]; K[w] = q if len(q) == len(w) and all(q) else None
K.update({w: r.split() for w, r in EXTRA.items()})
for r, n in runs.items():      # words that occur, and matter
    for i in range(len(r)):
        for k in (4, 3, 2):
            w = r[i:i + k]
            if len(w) == k and K.get(w): near[w] += n; break
words = [w for w, n in near.most_common() if (n >= 3 or w in EXTRA) and K[w] != [READ[c] for c in w]]
open(out, "w").write(" ".join(k + v for k, v in sorted(by.items())) + "\n" + " ".join(w + "'".join(K[w]) for w in words) + "\n"); print(len(READ), "characters", len(by), "syllables", len(words), "words;", sum(c not in READ for c in chars), "unknown"); print(" ".join(w + "'".join(K[w]) for w in words[:150]))
