#!/usr/bin/env python3
"""Build the app's dictionary data from Wiktionary extracts (wiktextract format).

Usage: python3 build_data.py <ja-extract.jsonl.gz> <zh-extract.jsonl.gz> <out_dir>

Output:
  out_dir/heads.txt    one line per record: word \t readings(、-joined) \t score \t kinds (v=verb, a=i-adjective)
  out_dir/index.txt    sorted lines: normalized key \t id,id,...
  out_dir/e/<n>.json   shards of 512 records: [record, ...]
"""
import gzip, json, os, re, sys, unicodedata
from collections import defaultdict

try:
    import opencc  # pip install opencc-python-reimplemented
    _t2s = opencc.OpenCC('t2s').convert
except ImportError:
    _t2s = lambda x: x

SHARD = 512
KANA_RE = re.compile(r'^[ぁ-ゟ゠-ヿー・゛゜]+$')
ACCENT = {'Heiban': '平板型', 'Atamadaka': '頭高型', 'Nakadaka': '中高型', 'Odaka': '尾高型'}


def kata2hira(s):
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


def norm(s):
    return kata2hira(unicodedata.normalize('NFKC', s).lower()).strip()


def is_kana(s):
    return bool(KANA_RE.match(s))


def iter_ja(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            if '"lang_code": "ja"' not in line[:400]:
                continue
            d = json.loads(line)
            if d.get('lang_code') == 'ja':
                yield d


def words(lst, cap=20):
    out = []
    for x in lst or []:
        w = x.get('word') if isinstance(x, dict) else None
        if w and w not in out:
            out.append(w)
    return out[:cap]


def conv_sense(s, zh):
    g = [x for x in s.get('glosses', []) if x]
    if not g:
        return None
    T = _t2s if zh else (lambda x: x)
    o = {'g': T('；'.join(g)) if zh else ''.join(g)}
    tags = [T(t) for t in s.get('raw_tags', []) if t]
    if tags:
        o['t'] = tags
    ex = []
    for e in (s.get('examples') or [])[:4]:
        t = e.get('text')
        if not t:
            continue
        item = [t]
        extra = e.get('translation') or e.get('ref') or ''
        if extra:
            item.append(T(extra))
        ex.append(item)
    if ex:
        o['x'] = ex
    fo = words(s.get('form_of'))
    if fo:
        o['f'] = fo
    return o


def conv_block(d, zh):
    senses = [c for c in (conv_sense(s, zh) for s in d.get('senses', [])) if c]
    if not senses:
        return None, []
    T = _t2s if zh else (lambda x: x)
    b = {'p': T(d.get('pos_title') or d.get('pos') or ''), 's': senses}
    ety = [T(e.strip()) for e in d.get('etymology_texts', []) if e.strip()]
    if ety:
        b['e'] = ety
    for key, short in (('synonyms', 'sy'), ('antonyms', 'an'), ('related', 're')):
        w = words(d.get(key))
        if w:
            b[short] = w
    acc = []
    for s in d.get('sounds', []):
        for t in s.get('tags', []):
            if t in ACCENT:
                acc.append(ACCENT[t] + (' ' + s['other'] if s.get('other') else ''))
    if acc:
        b['a'] = list(dict.fromkeys(acc))
    return b, senses


def ruby_reading(word, ruby):
    out, i = '', 0
    for base, rd in ruby:
        j = word.find(base, i)
        if j < 0:
            return None
        out += word[i:j] + rd
        i = j + len(base)
    out += word[i:]
    return out if is_kana(out) else None


def main(ja_path, zh_path, out):
    recs = defaultdict(lambda: {'j': [], 'z': [], 'r': [], 'see': [], 'k': set()})

    def kind(pos_title):
        if pos_title in ('動詞', '动词'):
            return 'v'
        if pos_title in ('形容詞', '形容词'):
            return 'a'
        return None
    alias = defaultdict(set)  # word -> other words that should also find it

    def add_reading(w, r):
        r = kata2hira(r)
        if r and r != w and is_kana(r) and r not in recs[w]['r']:
            recs[w]['r'].append(r)

    for d in iter_ja(ja_path):
        w = d['word']
        b, senses = conv_block(d, False)
        if not b:
            continue
        rec = recs[w]
        if all('f' in s for s in senses) and len(b) == 2:
            # pure "xの漢字表記" page: point at the target instead of duplicating
            for s in senses:
                for t in s['f']:
                    if t not in rec['see']:
                        rec['see'].append(t)
                    if is_kana(t):
                        add_reading(w, t)
            continue
        rec['j'].append(b)
        if kind(b['p']):
            rec['k'].add(kind(b['p']))
        for fm in d.get('forms', []):
            tg = fm.get('tags', [])
            if 'transliteration' in tg:
                add_reading(w, fm['form'])
            elif tg == ['kanji'] and is_kana(w):
                alias[fm['form']].add(w)
        m = re.match(r'^（([^）]+)）', senses[0]['g'])
        if m:
            for part in re.split('[、，,]', m.group(1)):
                if is_kana(part.strip()):
                    add_reading(w, part.strip())
    print('ja done', len(recs), file=sys.stderr)

    for d in iter_ja(zh_path):
        w = d['word']
        if d.get('pos') == 'soft-redirect':
            for t in d.get('redirects', []):
                if t not in recs[w]['see']:
                    recs[w]['see'].append(t)
            continue
        if re.fullmatch(r"[A-Za-zāīūēōĀĪŪĒŌ' -]+", w):
            continue  # romanization pages
        b, senses = conv_block(d, True)
        if not b:
            continue
        rec = recs[w]
        rec['z'].append(b)
        if kind(b['p']):
            rec['k'].add(kind(b['p']))
        for fm in d.get('forms', []):
            if 'canonical' in fm.get('tags', []) and fm.get('ruby'):
                r = ruby_reading(fm['form'], fm['ruby'])
                if r and fm['form'] == w:
                    add_reading(w, r)
    print('zh done', len(recs), file=sys.stderr)

    # a kana page's kanji spellings carry its reading
    for k, kws in alias.items():
        if k in recs:
            for kw in kws:
                add_reading(k, kw)

    # drop records that have nothing at all
    items = sorted((w, r) for w, r in recs.items() if r['j'] or r['z'] or r['see'])
    ids = {w: i for i, (w, _) in enumerate(items)}

    index = defaultdict(set)
    for w, r in items:
        i = ids[w]
        index[norm(w)].add(i)
        for rd in r['r']:
            index[norm(rd)].add(i)

    os.makedirs(os.path.join(out, 'e'), exist_ok=True)
    with open(os.path.join(out, 'heads.txt'), 'w', encoding='utf-8') as f:
        for w, r in items:
            # rough usefulness score for ordering search results
            sc = (sum(len(b['s']) for b in r['j']) * 2 + sum(len(b['s']) for b in r['z'])
                  + (5 if r['j'] and r['z'] else 0))
            f.write(f"{w}\t{'、'.join(r['r'])}\t{sc}\t{''.join(sorted(r['k']))}\n")
    with open(os.path.join(out, 'index.txt'), 'w', encoding='utf-8') as f:
        for k in sorted(index):
            if k and '\t' not in k and '\n' not in k:
                f.write(k + '\t' + ','.join(map(str, sorted(index[k]))) + '\n')
    for n in range(0, len(items), SHARD):
        shard = []
        for w, r in items[n:n + SHARD]:
            o = {'w': w}
            for k in ('r', 'j', 'z', 'see'):
                if r[k]:
                    o[k] = r[k]
            shard.append(o)
        with open(os.path.join(out, 'e', f'{n // SHARD}.json'), 'w', encoding='utf-8') as f:
            json.dump(shard, f, ensure_ascii=False, separators=(',', ':'))
    meta = {'records': len(items), 'shard': SHARD, 'shards': (len(items) + SHARD - 1) // SHARD}
    with open(os.path.join(out, 'meta.json'), 'w') as f:
        json.dump(meta, f)
    print(meta, file=sys.stderr)


if __name__ == '__main__':
    main(*sys.argv[1:4])
