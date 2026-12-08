// Characters, yokai, calendar, titles. All original content.

export const CHARS = {
  hero: { name: '湊', full: '森田 湊', yomi: 'もりた みなと', img: 'hero', color: '#7fb2ff' },
  hiyori: { name: 'ひより', full: '春日 ひより', yomi: 'かすが ひより', img: 'hiyori', color: '#ff9cb8' },
  midori: { name: 'ミドリ', full: 'ミドリ（河童）', yomi: 'みどり', img: 'midori', color: '#8fe3a0' },
  grandma: { name: 'ばあちゃん', full: '森田 ふみ', yomi: 'もりた ふみ', color: '#e8c38a' },
  tourist: { name: '観光客', full: '観光客', color: '#c9c9d2' },
  rickshaw: { name: '車夫', full: '人力車の車夫', color: '#e0a070' },
  teacher: { name: '先生', full: '担任の大川先生', color: '#a0b4c8' },
  kitsune: { name: '稲荷狐', full: '被官稲荷の狐', img: 'kitsune', color: '#ffb070' },
  narr: { name: '', full: '' },
};

// Each yokai is tied to a 考点 (tag in the question bank) and has original fallback questions.
export const YOKAI = [
  {
    id: 'kappa', no: 1, name: '河童', yomi: 'かっぱ', img: 'midori', rar: 3, where: 'かっぱ寺', tag: '浊音・半浊音',
    ja: '{頭|あたま}のお{皿|さら}に{水|みず}がないと、{元気|げんき}がなくなります。きゅうりが{大好|だいす}き。',
    zh: '头顶的盘子没水就会蔫掉。最爱黄瓜，寿司「かっぱ巻き」就是由它得名。盘子里那两滴水，就是浊音符号「゛」——か加两点就变成了が。',
    qs: [
      { q: '「大学」の{読|よ}み{方|かた}は？', o: ['だいがく', 'たいかく', 'だいかく', 'たいがく'], a: 1 },
      { q: '「三杯」の{読|よ}み{方|かた}は？', o: ['さんばい', 'さんはい', 'さんぱい', 'さんまい'], a: 1 },
      { q: '「一本」の{読|よ}み{方|かた}は？', o: ['いっぽん', 'いっほん', 'いちほん', 'いちぼん'], a: 1 },
    ],
  },
  {
    id: 'karakasa', no: 2, name: '唐傘お化け', yomi: 'からかさおばけ', img: 'karakasa', rar: 2, where: '仲見世（雨の日）', tag: '训读',
    ja: '{百年|ひゃくねん}{使|つか}われた{傘|かさ}に{心|こころ}が{生|う}まれました。{一本足|いっぽんあし}でぴょんぴょん{跳|と}びます。',
    zh: '被用了一百年的伞生出了灵魂，是「付丧神」的一种。单脚一蹦一跳。它最爱捉弄人：「傘」单独念かさ，变成「日傘」就念がさ——这叫连浊。',
    qs: [
      { q: '「雨」の{読|よ}み{方|かた}は？', o: ['あめ', 'う', 'あま', 'さめ'], a: 1 },
      { q: '「{日傘|ひがさ}」の「傘」の{読|よ}み{方|かた}は？', o: ['がさ', 'かさ', 'さん', 'ざん'], a: 1 },
      { q: '「山」の{読|よ}み{方|かた}は？', o: ['やま', 'さん', 'ざん', 'せん'], a: 1 },
    ],
  },
  {
    id: 'kitsune', no: 3, name: '稲荷狐', yomi: 'いなりぎつね', img: 'kitsune', rar: 3, where: '浅草神社（三社祭）', tag: '特殊读法',
    ja: 'お{稲荷|いなり}さんのお{使|つか}いです。{人|ひと}に{化|ば}けるのが{上手|じょうず}です。',
    zh: '稻荷神的使者，擅长变成人的样子。汉字也会「变身」：「今日」不念いまにち而念きょう，「大人」念おとな——这些特殊读法就是狐狸的把戏。',
    qs: [
      { q: '「今日」の{読|よ}み{方|かた}は？', o: ['きょう', 'こんにち', 'いまひ', 'きんじつ'], a: 1 },
      { q: '「大人」の{読|よ}み{方|かた}は？', o: ['おとな', 'だいじん', 'たいじん', 'おおひと'], a: 1 },
      { q: '「一人」の{読|よ}み{方|かた}は？', o: ['ひとり', 'いちにん', 'いちじん', 'ひとにん'], a: 1 },
    ],
  },
  {
    id: 'nekomata', no: 4, name: '猫又', yomi: 'ねこまた', img: 'nekomata', rar: 2, where: '今戸神社', tag: '拗音',
    ja: '{長|なが}く{生|い}きた{猫|ねこ}は、しっぽが{二本|にほん}になります。「にゃ」「にゅ」「にょ」と{話|はな}します。',
    zh: '活了很久的猫，尾巴会分成两条。说话总带着「にゃ・にゅ・にょ」——这些带小字的音就是拗音。きゃく和きやく，差一个小字意思就完全不同。',
    qs: [
      { q: '「旅行」の{読|よ}み{方|かた}は？', o: ['りょこう', 'りよこう', 'りょうこう', 'りょこ'], a: 1 },
      { q: '「病院」の{読|よ}み{方|かた}は？', o: ['びょういん', 'びよういん', 'びょいん', 'びょうい'], a: 1 },
      { q: '「お茶」の{読|よ}み{方|かた}は？', o: ['おちゃ', 'おちや', 'おさ', 'おしゃ'], a: 1 },
    ],
  },
  {
    id: 'rokurokubi', no: 5, name: 'ろくろ首', yomi: 'ろくろくび', img: null, rar: 3, where: '明治の六区', tag: '长音',
    ja: '{夜|よる}になると、{首|くび}がながーくのびます。{明治|めいじ}の{見世物小屋|みせものごや}で{人気|にんき}でした。',
    zh: '一到夜里脖子就会伸得长——长的。明治时代浅草六区的杂耍小屋里，「辘轳首」可是招牌节目（当然是用机关做的假象）。她最爱把音拉长：おばさん和おばあさん，差一个长音就差了一辈。',
    qs: [
      { q: '「先生」の{読|よ}み{方|かた}は？', o: ['せんせい', 'せんせ', 'せいせい', 'せんしょう'], a: 1 },
      { q: '「空港」の{読|よ}み{方|かた}は？', o: ['くうこう', 'くこう', 'くうこ', 'こうくう'], a: 1 },
      { q: '「おばあさん」は どの{人|ひと}？', o: ['{祖母|そぼ}', '{叔母|おば}', '{姉|あね}', '{母|はは}'], a: 1 },
    ],
  },
];

// The in-game calendar: a fixed sequence of days, independent of real time.
// Every day is played in order, so every event is always reached.
export const DAYS = [
  { id: 'start', date: [4, 7], wd: '月', name: '始業式', ja: '{今日|きょう}から{高校|こうこう}{二年生|にねんせい}。', zh: '今天起升入高二。', story: 'prologue' },
  { id: 'free1', date: [4, 19], wd: '土', name: '土曜日', ja: '{休|やす}みの{日|ひ}。{浅草|あさくさ}を{歩|ある}こう。', zh: '休息日，去浅草走走吧。' },
  { id: 'sanja', date: [5, 18], wd: '日', name: '三社祭', ja: 'わっしょい！ {町|まち}じゅうがお{祭|まつ}り。', zh: '嘿哟！整条街都是祭典。', story: 'sanja' },
  { id: 'tsuyu', date: [6, 21], wd: '土', name: '梅雨', ja: '{朝|あさ}から{雨|あめ}。{傘|かさ}を{持|も}って{出|で}かけよう。', zh: '从早上就在下雨，带上伞出门吧。', weather: 'rain' },
  { id: 'hozuki', date: [7, 9], wd: '水', name: 'ほおずき市', ja: '{四万六千日|しまんろくせんにち}。{一回|いっかい}のお{参|まい}りで46,000{日|にち}ぶん！', zh: '四万六千日：参拜一次抵46000天！' },
  { id: 'hanabi', date: [7, 26], wd: '土', name: '隅田川花火大会', ja: '{夜|よる}、{春日|かすが}さんと{花火|はなび}を{見|み}る{約束|やくそく}。', zh: '晚上和春日约好了去看烟花。', story: 'hanabi' },
  { id: 'bunkasai', date: [11, 3], wd: '月', name: '文化祭', ja: '{言問高校|こととい こうこう}の{文化祭|ぶんかさい}！ うちのクラスは{妖怪屋敷|ようかいやしき}。', zh: '言问高中文化祭！我们班办妖怪屋。', story: 'bunkasai' },
  { id: 'hagoita', date: [12, 17], wd: '水', name: '羽子板市', ja: '{年|とし}の{瀬|せ}。{浅草寺|せんそうじ}に{羽子板|はごいた}の{店|みせ}が{並|なら}ぶ。', zh: '年关将近，浅草寺摆满了羽子板摊位。', story: 'hagoita' },
  { id: 'hatsumode', date: [1, 1], wd: '木', name: '初詣', ja: 'あけましておめでとう！ {一年|いちねん}の{終|お}わりと{始|はじ}まり。', zh: '新年快乐！一年的结束与开始。', story: 'hatsumode' },
];

// XP ranks: Japanese literature. Achievement titles: literature / anime-flavoured jokes.
export const RANKS = [
  [0, '吾輩は初心者である', '夏目漱石《我是猫》开头「吾輩は猫である」'],
  [150, '坊っちゃん', '夏目漱石《少爷》：横冲直撞的新人'],
  [400, '浅草紅団', '川端康成笔下在浅草游荡的少年少女'],
  [800, '伊豆の踊子', '川端康成：旅途中的青春'],
  [1300, '潮騒', '三岛由纪夫：海浪声里长大的少年'],
  [2000, 'ノルウェイの森', '村上春树：已经走得很深了'],
  [3000, '雪国', '川端康成：穿过长长的隧道，就是雪国'],
];

// Titles. r: rarity N/R/SR/SSR. b: attribute bonus while it is the current title
//   xp 知 (XP +%) · combo 勢 (extra XP per answer while on a 3+ streak) · luck 運 (chance of a ×3 "critical")
//   hint 慧 (uses per practice round of "remove one wrong option") · shield 護 (missed days the streak survives, per week)
// goal: [stat, target] shows a progress bar; set: the hidden title for collecting the whole set.
export const ATTRS = { xp: ['知', (v) => `XP +${Math.round(v * 100)}%`], combo: ['勢', (v) => `连对时每题 +${v} XP`], luck: ['運', (v) => `${Math.round(v * 100)}% 会心 ×3`], hint: ['慧', (v) => `每组 ${v} 次消去错项`], shield: ['護', (v) => `每周断签保护 ${v} 天`] };
export const TITLES = {
  // ---- 旅 (story / exploration)
  first_step: { n: '吾輩は旅人である', d: '第一次踏上浅草', r: 'N', b: { xp: 0.03 }, hint: '一切从踏上浅草开始' },
  kappa_friend: { n: 'ゼロから始める妖怪使い', d: '和第一只妖怪成为朋友', r: 'R', b: { luck: 0.04 }, hint: '序章里有个盘子干了的家伙' },
  kyo: { n: '凶を結ぶ者', d: '在浅草寺抽到「凶」并把它绑好', r: 'R', b: { shield: 1 }, hint: '坏运气也可以留在寺里' },
  daikichi: { n: '大吉の人', d: '在浅草寺抽到大吉（17%）', r: 'SR', b: { luck: 0.1 }, hint: '浅草寺的签，100 支里只有 17 支' },
  ura_all: { n: '浅草紅団', d: '解锁浅草全部地点的「里」', r: 'SR', b: { xp: 0.1 }, goal: ['ura', 11], hint: '每个地点都藏着「里」' },
  oku_3: { n: '下町の奥の細道', d: '解锁3个「奥」', r: 'R', b: { hint: 1 }, goal: ['oku', 3], hint: '比「里」更深的地方' },
  time_travel: { n: '十二階の幻を見た者', d: '穿越回明治的浅草', r: 'SR', b: { combo: 2 }, hint: '年末的市集上，时间有点不对劲' },
  hozuki: { n: '四万六千日', d: '在酸浆市那天参拜', r: 'SR', b: { luck: 0.08 }, hint: '七月某天参拜一次，抵四万六千天' },
  bunkasai: { n: '文化祭実行委員共', d: '完成文化祭的一天', r: 'R', b: { combo: 1 }, hint: '十一月，学校里有妖怪屋' },
  hanabi: { n: 'たまや〜', d: '和她一起看了隅田川的烟花', r: 'SSR', b: { luck: 0.15 }, hint: '夏夜的约定' },
  zukan5: { n: '妖怪図鑑の編纂者', d: '收集5只妖怪', r: 'SR', b: { hint: 2 }, goal: ['yokai', 5], hint: '和妖怪们交朋友' },
  perfect10: { n: '一発合格', d: '在旅途中连续答对10题', r: 'R', b: { combo: 2 }, goal: ['gbest', 10], hint: '一口气，不许错' },
  // ---- 修行 (practice)
  daily1: { n: 'はじめの一歩', d: '完成第一次每日一练', r: 'N', b: { xp: 0.05 }, goal: ['daily', 1], hint: '练习页最上面那张卡片' },
  streak4: { n: '三日坊主を超えた者', d: '连续打卡 4 天', r: 'R', b: { xp: 0.08 }, goal: ['streak', 4], hint: '三天打鱼……第四天呢？' },
  streak7: { n: '七日目の朝', d: '连续打卡 7 天', r: 'R', b: { shield: 1 }, goal: ['streak', 7], hint: '坚持一整周' },
  streak30: { n: '継続は力なり', d: '连续打卡 30 天', r: 'SSR', b: { xp: 0.2 }, goal: ['streak', 30], hint: '坚持就是力量' },
  streak100: { n: '百日紅', d: '连续打卡 100 天（さるすべり：能开一百天的花）', r: 'SSR', b: { luck: 0.12, combo: 2 }, goal: ['streak', 100], hint: '一种能开一百天的花' },
  night: { n: '夜の図書館', d: '在深夜 0–4 点答了 30 题', r: 'R', b: { hint: 1 }, goal: ['night', 30], hint: '夜深人静的时候……' },
  c100: { n: '百問斬り', d: '在练习里累计答对 100 题', r: 'R', b: { combo: 1 }, goal: ['correct', 100], hint: '一题一题砍过去' },
  c500: { n: '五百羅漢', d: '在练习里累计答对 500 题', r: 'SR', b: { xp: 0.12 }, goal: ['correct', 500], hint: '五百' },
  c1000: { n: '千本鳥居', d: '在练习里累计答对 1000 题', r: 'SSR', b: { xp: 0.15, luck: 0.05 }, goal: ['correct', 1000], hint: '穿过一千座鸟居' },
  combo20: { n: '怒涛の二十連撃', d: '练习中连续答对 20 题', r: 'SR', b: { combo: 3 }, goal: ['combo', 20], hint: '一口气二十题' },
  moji: { n: '漢字の鬼', d: '「文字」答过 100 题且正确率 90%', r: 'SR', b: { hint: 1, xp: 0.05 }, goal: ['acc:文字', 100], hint: '读音和书写都不在话下' },
  goi: { n: '言葉の錬金術師', d: '「語彙」答过 100 题且正确率 90%', r: 'SR', b: { luck: 0.08 }, goal: ['acc:語彙', 100], hint: '词汇的魔法' },
  bunpo: { n: 'てにをはの番人', d: '「文法」答过 100 题且正确率 90%', r: 'SR', b: { combo: 2 }, goal: ['acc:文法', 100], hint: '助词的守门人' },
  korobi: { n: '七転び八起き', d: '把 20 道错题练到掌握', r: 'R', b: { shield: 1 }, goal: ['mastered', 20], hint: '跌倒了就再站起来' },
  wrong3: { n: '同じ川に三度落ちる', d: '同一题错了 3 次（河童也常落水）', r: 'N', b: { luck: 0.05 }, goal: ['wrong3', 1], hint: '失败也是一种收集' },
  N5: { n: 'N5 卒業証書', d: 'N5 题库掌握 95%', r: 'SSR', b: { xp: 0.1 }, goal: ['lv:N5', 95], hint: '桜の徽章，满开之时' },
  N4: { n: 'N4 卒業証書', d: 'N4 题库掌握 95%', r: 'SSR', b: { xp: 0.12 }, goal: ['lv:N4', 95], hint: '若葉の徽章，满开之时' },
  N3: { n: 'N3 卒業証書', d: 'N3 题库掌握 95%', r: 'SSR', b: { xp: 0.14 }, goal: ['lv:N3', 95], hint: '藤の徽章，满开之时' },
  N2: { n: 'N2 卒業証書', d: 'N2 题库掌握 95%', r: 'SSR', b: { xp: 0.16 }, goal: ['lv:N2', 95], hint: '海の徽章，满开之时' },
  N1: { n: 'N1 卒業証書', d: 'N1 题库掌握 95%', r: 'SSR', b: { xp: 0.2 }, goal: ['lv:N1', 95], hint: '金の徽章，满开之时' },
  hexagon: { n: '六角形の戦士', d: '六边形战士：某个等级的六项能力都练够了（20 题，题少的项练到八成）且全部 85 分以上', r: 'SSR', b: { xp: 0.12, combo: 2, luck: 0.06 }, goal: ['hex', 1], hint: '没有短板的人' },
  // ---- sets: collect every title listed to get the hidden one
  set_tabi: { n: '浅草の主', d: '集齐「旅」系列：踏上浅草、浅草紅団、奥の細道、十二階、四万六千日、たまや', r: 'SSR', b: { xp: 0.15, luck: 0.1 }, set: ['first_step', 'ura_all', 'oku_3', 'time_travel', 'hozuki', 'hanabi'], hint: '集齐「旅」系列' },
  set_luck: { n: '人間万事塞翁が馬', d: '集齐「运」系列：凶、大吉、三度落水', r: 'SSR', b: { luck: 0.2 }, set: ['kyo', 'daikichi', 'wrong3'], hint: '好运坏运，集齐了就是一回事' },
  set_gaku: { n: '学問の神様', d: '集齐「学」系列：漢字の鬼、錬金術師、てにをは、継続は力なり', r: 'SSR', b: { xp: 0.2, combo: 2, hint: 1 }, set: ['moji', 'goi', 'bunpo', 'streak30'], hint: '集齐「学」系列' },
};
// Level badges: each level has its own colour and motif; effects grow with mastery.
export const LEVELS = {
  N5: { c: '#ff8fb3', c2: '#ffd1e0', m: '🌸', name: '桜' },
  N4: { c: '#5fd38a', c2: '#c8f5d6', m: '🍃', name: '若葉' },
  N3: { c: '#a98bff', c2: '#e0d5ff', m: '💜', name: '藤' },
  N2: { c: '#4cc3ff', c2: '#c9efff', m: '🌊', name: '海' },
  N1: { c: '#ffc53d', c2: '#fff0c2', m: '✨', name: '金' },
};
export const TIERS = [0, 10, 25, 50, 75, 95]; // mastery % for tier 1..5
