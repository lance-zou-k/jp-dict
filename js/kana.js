// Kana helpers: normalization, romaji input, and a small deinflector.

export function kata2hira(s) {
  let o = '';
  for (const c of s) {
    const n = c.codePointAt(0);
    o += n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c;
  }
  return o;
}

export function norm(s) {
  return kata2hira(s.normalize('NFKC').toLowerCase()).trim();
}

const ROMA = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  sa: 'さ', si: 'し', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  ta: 'た', ti: 'ち', chi: 'ち', tu: 'つ', tsu: 'つ', te: 'て', to: 'と',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', fu: 'ふ', hu: 'ふ', he: 'へ', ho: 'ほ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yu: 'ゆ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  la: 'ら', li: 'り', lu: 'る', le: 'れ', lo: 'ろ',
  wa: 'わ', wi: 'うぃ', we: 'うぇ', wo: 'を', nn: 'ん', "n'": 'ん',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  za: 'ざ', zi: 'じ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ', sha: 'しゃ', shu: 'しゅ', she: 'しぇ', sho: 'しょ',
  sya: 'しゃ', syu: 'しゅ', syo: 'しょ', cha: 'ちゃ', chu: 'ちゅ', che: 'ちぇ', cho: 'ちょ',
  tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ', cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ',
  nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ', hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
  mya: 'みゃ', myu: 'みゅ', myo: 'みょ', rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
  gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ', ja: 'じゃ', ju: 'じゅ', je: 'じぇ', jo: 'じょ',
  jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
  bya: 'びゃ', byu: 'びゅ', byo: 'びょ', pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
  dya: 'ぢゃ', dyu: 'ぢゅ', dyo: 'ぢょ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', ti_: 'てぃ', thi: 'てぃ', dhi: 'でぃ', tsa: 'つぁ',
  va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ',
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ', xtu: 'っ', xtsu: 'っ', ltu: 'っ',
  xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', '-': 'ー',
};

export function isRomaji(s) {
  return /^[a-zA-Z'\- ]+$/.test(s) && /[a-zA-Z]/.test(s);
}

export function romaji2hira(src) {
  const s = src.toLowerCase().replace(/\s+/g, '');
  let o = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    // doubled consonant → っ
    if (c === s[i + 1] && /[bcdfghjklmpqrstvwxyz]/.test(c) && c !== 'n') { o += 'っ'; i++; continue; }
    if (c === 't' && s[i + 1] === 'c' && s[i + 2] === 'h') { o += 'っ'; i++; continue; }
    if (c === 'n' && s[i + 1] === 'n' && /[aiueoy]/.test(s[i + 2] || '')) { o += 'ん'; i++; continue; }
    let hit = false;
    for (let len = 4; len >= 1; len--) {
      const k = s.substr(i, len);
      if (ROMA[k] && k.length === len) { o += ROMA[k]; i += len; hit = true; break; }
    }
    if (hit) continue;
    if (c === 'n' && (i + 1 >= s.length || !/[aiueoy]/.test(s[i + 1]))) { o += 'ん'; i++; continue; }
    if (c === 'm' && /[bmp]/.test(s[i + 1] || '')) { o += 'ん'; i++; continue; }
    o += c; i++;
  }
  return o;
}

// ---- deinflection ----
// [inflected ending, dictionary ending, label]
const GODAN = [
  ['う', 'い', 'わ', 'え', 'お'], ['く', 'き', 'か', 'け', 'こ'], ['ぐ', 'ぎ', 'が', 'げ', 'ご'],
  ['す', 'し', 'さ', 'せ', 'そ'], ['つ', 'ち', 'た', 'て', 'と'], ['ぬ', 'に', 'な', 'ね', 'の'],
  ['ぶ', 'び', 'ば', 'べ', 'ぼ'], ['む', 'み', 'ま', 'め', 'も'], ['る', 'り', 'ら', 'れ', 'ろ'],
];
const RULES = [];
let ruleType = 'v';
const r = (from, to, label) => RULES.push([from, to, label, ruleType]);
// ichidan
for (const [f, l] of [['た', '过去'], ['て', 'て形'], ['ない', '否定'], ['なかった', '过去否定'], ['ます', '礼貌'],
  ['ました', '礼貌过去'], ['ません', '礼貌否定'], ['ませんでした', '礼貌过去否定'], ['たい', '愿望'], ['られる', '被动/可能'],
  ['させる', '使役'], ['よう', '意志'], ['ましょう', '意志'], ['れば', '假定'], ['ろ', '命令'], ['ず', '否定'], ['ながら', '同时'],
  ['ちゃう', 'てしまう'], ['ちゃった', 'てしまう'], ['てる', '持续'], ['ている', '持续'], ['ていた', '持续'], ['てた', '持续'], ['れる', '可能'],
  ['ません', '礼貌否定']]) r(f, 'る', l);
r('', 'る', '连用形・名词'); // 食べ → 食べる (only tried on the word itself, see deinflect)
// godan
for (const [u, i, a, e, o] of GODAN) {
  for (const [s, l] of [['ます', '礼貌'], ['ました', '礼貌过去'], ['ません', '礼貌否定'], ['ませんでした', '礼貌过去否定'],
    ['たい', '愿望'], ['ながら', '同时'], ['ましょう', '意志'], ['なさい', '命令']]) r(i + s, u, l);
  for (const [s, l] of [['ない', '否定'], ['なかった', '过去否定'], ['れる', '被动'], ['せる', '使役'], ['ず', '否定'], ['ないで', '否定']]) r(a + s, u, l);
  r(e + 'る', u, '可能'); r(e + 'ば', u, '假定'); r(e, u, '命令'); r(o + 'う', u, '意志');
  r(i, u, '连用形・名词'); // 抜け出し → 抜け出す, 話し合い → 話し合う
}
for (const [s, us] of [['った', ['う', 'つ', 'る']], ['って', ['う', 'つ', 'る']], ['いた', ['く']], ['いて', ['く']],
  ['いだ', ['ぐ']], ['いで', ['ぐ']], ['した', ['す']], ['して', ['す']], ['んだ', ['ぬ', 'ぶ', 'む']], ['んで', ['ぬ', 'ぶ', 'む']]]) {
  for (const u of us) r(s, u, s.endsWith('た') || s.endsWith('だ') ? '过去' : 'て形');
}
r('行った', '行く', '过去'); r('行って', '行く', 'て形'); r('いった', 'いく', '过去'); r('いって', 'いく', 'て形');
// する / くる
for (const s of ['した', 'して', 'しない', 'しなかった', 'します', 'しました', 'しません', 'させる', 'される', 'しよう', 'すれば', 'しろ', 'せず', 'できる', 'できない', 'しています', 'している', 'してる', 'したい']) {
  r(s, 'する', 'する');
  ruleType = ''; r(s, '', 'する'); ruleType = 'v';
}
ruleType = ''; r('する', '', 'する'); ruleType = 'v';
for (const [a, b] of [['きた', 'くる'], ['きて', 'くる'], ['こない', 'くる'], ['きます', 'くる'], ['こられる', 'くる'], ['こよう', 'くる'],
  ['来た', '来る'], ['来て', '来る'], ['来ない', '来る'], ['来ます', '来る'], ['来れば', '来る']]) r(a, b, 'くる');
// i-adjectives
ruleType = 'a';
for (const [s, l] of [['かった', '过去'], ['くない', '否定'], ['くなかった', '过去否定'], ['くて', 'て形'], ['く', '连用'],
  ['ければ', '假定'], ['さ', '名词化'], ['そう', '样态'], ['すぎる', '过度'], ['くありません', '否定']]) r(s, 'い', l);
// na-adjective / noun copula
ruleType = '';
for (const s of ['だ', 'です', 'な', 'に', 'だった', 'でした', 'じゃない', 'ではない']) r(s, '', '');

// Returns Map(base -> {labels, type}); type is 'v' (must be a verb), 'a' (i-adjective) or '' (anything).
export function deinflect(word) {
  const out = new Map();
  let frontier = [[word, []]];
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const [w, labels] of frontier) {
      for (const [from, to, label, type] of RULES) {
        if (!from && (depth > 0 || w.length < 2)) continue;
        if (w.length >= from.length && w.endsWith(from)) {
          const base = w.slice(0, w.length - from.length) + to;
          if (!base || base === word || out.has(base)) continue;
          const ls = label ? [...labels, label] : labels;
          out.set(base, { labels: ls, type });
          next.push([base, ls]);
        }
      }
    }
    frontier = next;
  }
  return out;
}
