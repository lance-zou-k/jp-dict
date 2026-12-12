// Practice (练习): question banks stored on this device (OPFS), progress in localStorage.
const BANKS_KEY = 'jpdict.quizbanks';
const PROG_KEY = 'jpdict.quizprog';
const UI_KEY = 'jpdict.quizui';
const META_KEY = 'jpdict.meta';
import { onAnswer, onDaily, afterPractice, bonus, badgeHtml, sfx, LV_ORDER } from './game.js';
import { TIERS } from '../game/data/world.js';
const TIER_FX = ['未点亮', '点亮', '渐变光晕', '彩虹光环', '飘落的花', '满开・王冠与流光'];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const getJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const setJSON = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const loadBankMetas = () => getJSON(BANKS_KEY, []);

async function dir() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle('quiz', { create: true });
}

/** Import a question bank (parsed JSON or text). Replaces a bank with the same id. */
export async function importBank(data, extra = {}) {
  const bank = typeof data === 'string' ? JSON.parse(data) : data;
  if (bank.format !== 'jpdict-quiz-1' || !Array.isArray(bank.questions)) throw new Error('不是题库文件');
  const d = await dir();
  const fh = await d.getFileHandle(bank.id + '.json', { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(bank));
  await w.close();
  const metas = loadBankMetas().filter((m) => m.id !== bank.id);
  metas.push({ id: bank.id, title: bank.title, count: bank.questions.length, ...extra });
  setJSON(BANKS_KEY, metas);
  cache = null;
  return bank;
}

export async function deleteBank(id) {
  try { await (await dir()).removeEntry(id + '.json'); } catch { /* gone */ }
  setJSON(BANKS_KEY, loadBankMetas().filter((m) => m.id !== id));
  cache = null;
}

let cache = null;
export async function allQuestions() {
  if (cache) return cache;
  const d = await dir();
  const qs = [];
  for (const m of loadBankMetas()) {
    try {
      const bank = JSON.parse(await (await (await d.getFileHandle(m.id + '.json')).getFile()).text());
      for (const q of bank.questions) qs.push({ ...q, uid: bank.id + ':' + q.id });
    } catch (e) { console.warn('bank missing', m.id, e); }
  }
  cache = qs;
  return qs;
}

// ---- study day: starts at 4:00, so practice after midnight still counts for the evening before
export function dayNum(t = Date.now()) {
  const d = new Date(t - 4 * 3600e3);
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60e3) / 86400e3);
}
// ---- progress: uid -> [attempts, correct, lastResult(1/0), lastTime, box, dueDay]
// Spaced review: a miss puts the question in box 0 (back tomorrow); each later hit moves it up a box
// and pushes it further out (3, 7, 14, 30 days). Box 2 = mastered (leaves the 错题本); box 5 = done.
const INTERVAL = [1, 3, 7, 14, 30];
const prog = () => getJSON(PROG_KEY, {});
const inSrs = (r) => r && r[4] != null;
export function record(uid, ok) {
  const p = prog();
  const r = p[uid] || [0, 0, 0, 0];
  if (!inSrs(r) && r[0] > 0 && r[2] === 0) r[4] = 0; // missed before spaced review existed
  r[0]++; if (ok) r[1]++; r[2] = ok ? 1 : 0; r[3] = Date.now();
  const today = dayNum();
  if (!ok) { r[4] = 0; r[5] = today + 1; } else if (inSrs(r)) { r[4] = Math.min(5, r[4] + 1); r[5] = r[4] < 5 ? today + INTERVAL[r[4]] : null; }
  p[uid] = r;
  setJSON(PROG_KEY, p);
}
export const progRec = (uid) => prog()[uid];
const isWrong = (p, uid) => { const r = p[uid]; return !!r && (inSrs(r) ? r[4] < 2 : r[2] === 0); };
const isDue = (r, today) => !!r && (inSrs(r) ? r[4] < 5 && r[5] != null && r[5] <= today : r[2] === 0);
const isKnown = (r) => !!r && r[2] === 1 && !(inSrs(r) && r[4] < 2);
export function levelMastery(qs, p = prog()) {
  const m = {};
  for (const q of qs) { const x = (m[q.lv] ||= [0, 0]); x[1]++; if (isKnown(p[q.uid])) x[0]++; }
  for (const k in m) m[k] = Math.floor((m[k][0] / m[k][1]) * 100);
  return m;
}

// ---- meta: daily round, streak, counters (kept apart from the game save so a game reset keeps them)
export function meta() {
  const M = Object.assign({ streak: { n: 0, best: 0, last: null }, shieldUsed: [], daily: null, dailyCount: 0, correct: 0, night: 0, combo: 0, tickets: 1 }, getJSON(META_KEY, {}));
  return M;
}
const saveMeta = (M) => setJSON(META_KEY, M);
function shieldLeft(M, today) {
  return Math.max(0, (bonus().shield || 0) - M.shieldUsed.filter((d) => d > today - 7).length);
}
/** Current streak as shown today (0 if it has already lapsed). */
export function streakNow(M = meta()) {
  const { n, last } = M.streak;
  if (last == null) return 0;
  const gap = dayNum() - last;
  return gap <= 1 || gap - 1 <= shieldLeft(M, dayNum()) ? n : 0;
}
export const tickets = () => meta().tickets;
export function useTicket() { const M = meta(); if (M.tickets <= 0) return false; M.tickets--; saveMeta(M); return true; }
export function dailyDoneToday(M = meta()) { return M.streak.last === dayNum(); }
function finishDaily() {
  const M = meta();
  const today = dayNum();
  if (M.streak.last === today) return null;
  const gap = M.streak.last == null ? 99 : today - M.streak.last;
  let shielded = 0;
  if (gap === 1) M.streak.n++;
  else if (gap - 1 <= shieldLeft(M, today)) { shielded = gap - 1; for (let k = 0; k < shielded; k++) M.shieldUsed.push(today); M.streak.n++; }
  else M.streak.n = 1;
  M.streak.best = Math.max(M.streak.best, M.streak.n);
  M.streak.last = today;
  M.dailyCount++; M.tickets++;
  M.shieldUsed = M.shieldUsed.filter((d) => d > today - 7);
  saveMeta(M);
  return { streak: M.streak.n, shielded, xp: onDaily() };
}
/** Numbers the practice titles are measured by. */
export async function practiceStats() {
  const qs = await allQuestions(); const p = prog(); const M = meta();
  const acc = {}; let mastered = 0, wrong3 = 0;
  for (const q of qs) {
    const r = p[q.uid]; if (!r) continue;
    const a = (acc[q.sec] ||= [0, 0]); a[0] += r[0]; a[1] += r[1];
    if (inSrs(r) && r[4] >= 2) mastered++;
    if (r[0] - r[1] >= 3) wrong3 = 1;
  }
  const hex = radarScores(qs, p).every(hexOk) ? 1 : 0;
  return { streak: Math.max(M.streak.best, 0), daily: M.dailyCount, night: M.night, correct: M.correct, combo: M.combo, mastered, wrong3, acc, hex, lv: levelMastery(qs, p) };
}
// ---- ability radar: six skills, scored by each question's latest result
const AXES = [
  { k: '读音', types: ['汉字读音'], sec: '文字' },
  { k: '书写', types: ['汉字书写'] },
  { k: '词汇', types: ['语境选词'], sec: '語彙' },
  { k: '用法', types: ['近义替换', '词语用法'] },
  { k: '语法', types: ['语法填空'], sec: '文法' },
  { k: '文章', types: ['句子组合', '文章语法'], sec: '読解' },
];
const axisOf = (q) => (AXES.find((a) => a.types.includes(q.type)) || AXES.find((a) => a.sec === q.sec) || AXES[5]).k;
/** Per axis: n answered, known (latest answer right), total, and a score that is pulled toward 50 while n is small. */
function radarScores(qs, p) {
  return AXES.map((a) => {
    const list = qs.filter((q) => axisOf(q) === a.k);
    let n = 0, known = 0;
    for (const q of list) { const r = p[q.uid]; if (r) { n++; if (isKnown(r)) known++; } }
    return { k: a.k, n, known, total: list.length, score: n ? Math.round(((known + 2.5) / (n + 5)) * 100) : null };
  });
}
function radarSvg(now, prev, hex) {
  const W = 320, H = 270, cx = W / 2, cy = 138, R = 92;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i * Math.PI) / 3; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const poly = (vals) => vals.map((v, i) => pt(i, Math.max(0, v ?? 0) / 100).map((x) => x.toFixed(1)).join(',')).join(' ');
  let g = '';
  for (const f of [0.25, 0.5, 0.75, 1]) g += `<polygon class="rd-ring" points="${poly(AXES.map(() => f * 100))}"/>`;
  AXES.forEach((_, i) => { const [x, y] = pt(i, 1); g += `<line class="rd-axis" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/>`; });
  if (prev) g += `<polygon class="rd-prev" points="${poly(prev)}"/>`;
  g += `<polygon class="rd-now ${hex ? 'hex' : ''}" points="${poly(now.map((a) => a.score))}"/>`;
  now.forEach((a, i) => { const [x, y] = pt(i, (a.score ?? 0) / 100); g += `<circle class="rd-dot ${a.score == null ? 'none' : ''}" cx="${x}" cy="${y}" r="4"><title>${a.k} ${a.score ?? '未测'}（答过 ${a.n} 题，${a.known} 题最近一次答对）</title></circle>`; });
  now.forEach((a, i) => {
    const [x, y] = pt(i, 1.22);
    g += `<text class="rd-lab" x="${x}" y="${y - 6}">${a.k}</text><text class="rd-val ${a.score == null ? 'none' : ''}" x="${x}" y="${y + 11}">${a.score ?? '未测'}</text>`;
  });
  return `<svg class="radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="能力雷达图">${g}</svg>`;
}
// enough answers for the hexagon: 20, or 80% of a small question type
const hexOk = (a) => a.total > 0 && a.n >= Math.min(20, Math.ceil(a.total * 0.8)) && a.score >= 85;
const grade = (v) => v == null ? '–' : v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 65 ? 'B' : v >= 50 ? 'C' : 'D';
// shared across every level: one picture of the whole of your Japanese
function radarCard(qs, p, M) {
  const lvq = qs;
  const now = radarScores(lvq, p);
  const today = dayNum();
  // one snapshot per day, to compare with a week ago
  const H = ((M.hist ||= {}).all ||= {});
  if (now.some((a) => a.n)) { H[today] = now.map((a) => a.score); for (const d of Object.keys(H)) if (+d < today - 40) delete H[d]; saveMeta(M); }
  const old = Object.keys(H).map(Number).filter((d) => d <= today - 7).sort((a, b) => b - a)[0];
  const prev = old != null ? H[old] : null;
  const tested = now.filter((a) => a.n >= 5);
  const hex = now.every(hexOk);
  let msg;
  if (!tested.length) msg = '先做几组题，这里就会画出你的能力图。每项至少答 5 题才开始分析。';
  else if (hex) msg = '<b>六边形战士！</b>六项全部 85 分以上，没有短板。';
  else {
    const best = tested.reduce((a, b) => (b.score > a.score ? b : a));
    const worst = tested.reduce((a, b) => (b.score < a.score ? b : a));
    const spread = best.score - worst.score;
    msg = `最强：<b>${best.k} ${best.score}</b>　最需要加强：<b>${worst.k} ${worst.score}</b><br>${spread < 10 ? '各项很均衡，整体往上推就行。' : spread > 25 ? `偏科比较明显，先补「${worst.k}」最划算。` : `「${worst.k}」稍微落后一点。`}`;
    const untested = now.filter((a) => a.n < 5 && a.total);
    if (untested.length) msg += `<br><small>还没怎么做过：${untested.map((a) => a.k).join('、')}</small>`;
    if (prev) {
      const d = now.map((a, i) => [a.k, a.score != null && prev[i] != null ? a.score - prev[i] : 0]).sort((a, b) => b[1] - a[1])[0];
      if (d[1] > 0) msg += `<br><small>比一周前进步最多：${d[0]} +${d[1]}</small>`;
    }
    msg += `<button class="qrd-go" data-ax="${worst.k}">练「${worst.k}」15 题 ›</button>`;
  }
  return `<div class="qradar ${hex ? 'hex' : ''}"><div class="qrd-h"><b>能力分析</b><small>全部等级 · 按每题最近一次的结果</small></div>
    ${radarSvg(now, prev, hex)}
    <div class="qrd-legend"><span><i class="now"></i>现在</span>${prev ? '<span><i class="prev"></i>一周前</span>' : ''}</div>
    <div class="qrd-msg">${msg}</div>
    <div class="qrd-rows">${now.map((a) => `<div class="${a.n ? '' : 'none'}"><b>${a.k}</b><span class="qbar"><i style="width:${a.score ?? 0}%"></i></span><em class="g-${grade(a.score)}">${grade(a.score)}</em><small>${a.known}/${a.n} 对 · 共 ${a.total} 题${a.total && a.total < 40 ? ' · 题少' : ''}</small></div>`).join('')}</div></div>`;
}

const DAILY_N = 15;
function newDaily(qs, p, lv) {
  return { day: dayNum(), lv, uids: buildRound(qs, p, lv).list.map((q) => q.uid), i: 0, res: [], ans: {} };
}
function buildRound(qs, p, lv) {
  const today = dayNum();
  const pool = qs.filter((q) => q.lv === lv);
  const due = pool.filter((q) => isDue(p[q.uid], today)).sort((a, b) => (p[a.uid][5] ?? 0) - (p[b.uid][5] ?? 0)).slice(0, 8);
  const fresh = shuffle(pool.filter((q) => !p[q.uid]));
  const rest = pool.filter((q) => p[q.uid] && !due.includes(q)).sort((a, b) => (p[a.uid][1] / p[a.uid][0]) - (p[b.uid][1] / p[b.uid][0]));
  const list = [...due];
  for (const q of [...fresh, ...rest]) { if (list.length >= DAILY_N) break; list.push(q); }
  return { list: shuffle(list), due: due.length };
}

function stats(list, p) {
  let done = 0, ok = 0;
  for (const q of list) { const r = p[q.uid]; if (r) { done++; if (r[2]) ok++; } }
  return { done, ok, total: list.length };
}
function bar(s) {
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const acc = s.done ? Math.round((s.ok / s.done) * 100) : null;
  return `<span class="qstat">${s.done}/${s.total}${acc !== null ? ` · <b class="${acc >= 80 ? 'good' : acc >= 50 ? 'mid' : 'bad'}">${acc}%</b>` : ''}</span>
    <span class="qbar"><i style="width:${pct}%"></i></span>`;
}
// vocabulary/kanji questions group by their tags (a question can be in several); grammar by point
const ORDER = ['长音', '促音', '拗音', '浊音・半浊音', '音读', '训读', '特殊读法', '送假名', '形近字', '同音字',
  '名词', '动词', 'い形容词', 'な形容词', '副词', '外来语', '数量词', '拟声拟态词', '连语・惯用句'];
function groups(list) {
  const m = new Map();
  for (const q of list) for (const g of (q.tags && q.tags.length ? q.tags : [q.point])) (m.get(g) || m.set(g, []).get(g)).push(q);
  const rank = (g) => { const i = ORDER.indexOf(g); return i < 0 ? 999 : i; };
  return new Map([...m].sort((a, b) => rank(a[0]) - rank(b[0])));
}
const inGroup = (q, g) => (q.tags && q.tags.length ? q.tags.includes(g) : q.point === g);
const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m.get(k) || m.set(k, []).get(k)).push(x); return m; }, new Map());

// ---------------- home ----------------
export async function renderHome(box, ctx) {
  const qs = await allQuestions();
  if (!qs.length) {
    box.innerHTML = `<div class="pagehead"><h2>练习</h2></div>
      <div class="card"><p>还没有题库。</p><p class="muted">在「词典」页用「从 GitHub 同步」下载，或者直接导入题库文件（.json）。</p>
      <button class="primary" id="qgo">去词典页</button></div>`;
    box.querySelector('#qgo').onclick = () => ctx.navigate({ v: 'dicts' });
    return;
  }
  const ui = Object.assign({ lv: null, mode: 'point' }, getJSON(UI_KEY, {}));
  const levels = [...new Set(qs.map((q) => q.lv))].sort().reverse(); // N5, N4 …
  if (!levels.includes(ui.lv)) ui.lv = levels[0];
  const saveUi = () => setJSON(UI_KEY, ui);
  const p = prog();
  const lvq = qs.filter((q) => q.lv === ui.lv);
  const wrong = lvq.filter((q) => isWrong(p, q.uid));
  const s = stats(lvq, p);
  const M = meta();
  const mast = levelMastery(qs, p);
  const today = dayNum();
  const dueN = lvq.filter((q) => isDue(p[q.uid], today)).length;
  const D = M.daily && M.daily.day === today ? M.daily : null;
  const done = dailyDoneToday(M);
  const streak = streakNow(M);
  const tier = TIER_FX.findLastIndex((_, k) => (mast[ui.lv] || 0) >= TIERS[k]);

  let body = '';
  if (ui.mode === 'point') {
    for (const [sec, list] of groupBy(lvq, (q) => q.sec)) {
      body += `<div class="qsec"><div class="qsec-h"><b>${esc(sec)}</b>${bar(stats(list, p))}</div>`;
      for (const [type, tl] of groupBy(list, (q) => q.type)) {
        const points = groups(tl);
        body += `<details class="qtype"><summary><span>${esc(type)}</span><small>${points.size} 个分类</small>${bar(stats(tl, p))}</summary>
          <button class="qrow all" data-k="type" data-v="${esc(sec + '\u0001' + type)}">练习全部 ${tl.length} 题 ›</button>
          ${[...points].map(([pt, pl]) => `<button class="qrow" data-k="point" data-v="${esc(sec + '\u0001' + type + '\u0001' + pt)}">
            <span lang="ja">${esc(pt)}</span>${pl.length > 1 ? `<small>${pl.length}题</small>` : ''}${bar(stats(pl, p))}</button>`).join('')}
        </details>`;
      }
      body += '</div>';
    }
  } else {
    for (const [unit, list] of groupBy(lvq, (q) => q.unit)) {
      body += `<button class="qrow unit" data-k="unit" data-v="${esc(unit)}"><span>${esc(unit)}</span><small>${list.length}题</small>${bar(stats(list, p))}</button>`;
    }
  }

  box.innerHTML = `<div class="pagehead"><h2>练习</h2></div>
    <div class="qlvs">${LV_ORDER.map((l) => `<button class="qlv ${l === ui.lv ? 'on' : ''}" ${levels.includes(l) ? `data-lv="${l}"` : 'disabled'}>${badgeHtml(l, mast[l] || 0, !levels.includes(l))}<small>${levels.includes(l) ? `${mast[l] || 0}%` : '未开放'}</small></button>`).join('')}</div>
    <div class="qlvnext">${ui.lv} 掌握 ${mast[ui.lv] || 0}%${tier < 5 ? `　·　${TIERS[tier + 1]}% 解锁「${TIER_FX[tier + 1]}」` : '　·　满开 🎉'}</div>
    <div class="qdaily ${done ? 'done' : ''}">
      <div class="qd-main"><b>每日一练</b><small>${done ? '今天已完成 ✓' : D ? `进行中 ${D.i}/${D.uids.length}` : `复习 ${Math.min(dueN, 8)} · 新题 ${DAILY_N - Math.min(dueN, 8)}`}</small></div>
      <div class="qd-streak ${streak ? 'on' : ''}"><b>🔥${streak}</b><small>连续天数</small></div>
      <button class="primary" id="q-daily">${done ? '再练一组' : D ? '继续' : '开始'}</button>
      <div class="qd-sub">🎫 旅券 ×${M.tickets}<small>（开启「旅」的今日事件）</small>${bonus().shield ? `<span>🛡 断签保护 ${shieldLeft(M, today)}</span>` : ''}</div>
    </div>
    <div class="qlisten"><div><b>🎧 听力</b><small>听词选字 · 听写 · 听句选义（${esc(ui.lv)}）</small></div><button class="primary" id="q-listen">开始</button></div>
    ${radarCard(qs, p, M)}
    <div class="qtop">
      <div class="qsum">${bar(s)}</div>
      <div class="qacts">
        <button class="primary" id="q-rand">随机 20 题</button>
        <button id="q-wrong" ${wrong.length ? '' : 'disabled'}>错题本（${wrong.length}）</button>
        <button id="q-new" ${s.done < s.total ? '' : 'disabled'}>没做过的</button>
      </div>
    </div>
    <div class="seg mode"><button data-m="point" class="${ui.mode === 'point' ? 'on' : ''}">按考点</button><button data-m="unit" class="${ui.mode === 'unit' ? 'on' : ''}">按单元</button></div>
    <div class="qlist">${body}</div>`;

  box.querySelectorAll('[data-lv]').forEach((b) => b.onclick = () => { ui.lv = b.dataset.lv; saveUi(); renderHome(box, ctx); });
  box.querySelector('.qrd-go')?.addEventListener('click', (e) => start({ k: 'axis', v: e.target.dataset.ax }));
  box.querySelector('#q-daily').onclick = () => {
    if (done) return start({ k: 'review' });
    if (!D) { M.daily = newDaily(qs, p, ui.lv); saveMeta(M); }
    start({ k: 'daily' });
  };
  box.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { ui.mode = b.dataset.m; saveUi(); renderHome(box, ctx); });
  const start = (sel) => ctx.navigate({ v: 'practice', sid: 's' + Date.now(), sel: { lv: ui.lv, ...sel } });
  box.querySelector('#q-listen').onclick = () => ctx.navigate({ v: 'listen', sid: 'l' + Date.now(), lv: ui.lv });
  box.querySelector('#q-rand').onclick = () => start({ k: 'random' });
  box.querySelector('#q-wrong').onclick = () => start({ k: 'wrong' });
  box.querySelector('#q-new').onclick = () => start({ k: 'new' });
  box.querySelectorAll('.qrow[data-k]').forEach((b) => b.onclick = () => start({ k: b.dataset.k, v: b.dataset.v }));
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

async function selectQuestions(sel) {
  const p = prog();
  const qs = (await allQuestions()).filter((q) => q.lv === sel.lv);
  const [a, b, c] = (sel.v || '').split('\u0001');
  switch (sel.k) {
    case 'type': return { title: `${b}`, list: qs.filter((q) => q.sec === a && q.type === b) };
    case 'point': return { title: c, list: qs.filter((q) => q.sec === a && q.type === b && inGroup(q, c)) };
    case 'unit': return { title: sel.v, list: qs.filter((q) => q.unit === sel.v) };
    case 'wrong': return { title: '错题本', list: shuffle(qs.filter((q) => isWrong(p, q.uid))) };
    case 'new': return { title: '没做过的', list: qs.filter((q) => !p[q.uid]).slice(0, 20) };
    case 'ids': return { title: '重做错题', list: qs.filter((q) => sel.ids.includes(q.uid)) };
    case 'axis': {
      const pool = (await allQuestions()).filter((q) => axisOf(q) === sel.v);
      const lvRank = (q) => -parseInt(q.lv.slice(1), 10); // easier levels first
      const wrongFirst = shuffle(pool.filter((q) => isWrong(p, q.uid))), fresh = shuffle(pool.filter((q) => !p[q.uid])).sort((a, b) => lvRank(a) - lvRank(b)), rest = shuffle(pool.filter((q) => p[q.uid] && !isWrong(p, q.uid)));
      return { title: `补强 · ${sel.v}`, list: [...wrongFirst, ...fresh, ...rest].slice(0, 15) };
    }
    case 'review': return { title: '加练一组', list: buildRound(await allQuestions(), p, sel.lv).list };
    case 'daily': {
      // a round belongs to one study day: an old one (page reopened the next day) is replaced, never replayed
      const M = meta(); const all = await allQuestions(); const today = dayNum();
      if (!M.daily || M.daily.day !== today) { M.daily = newDaily(all, p, sel.lv); saveMeta(M); }
      const D = M.daily;
      const by = Object.fromEntries(all.map((q) => [q.uid, q]));
      const list = D.uids.map((u) => by[u]).filter(Boolean);
      // only the question you were on keeps its answer (answered but not yet moved past); saved by uid
      const cur = list[D.i]; const k = cur && D.ans && !Array.isArray(D.ans) && typeof D.ans[cur.uid] === 'number' ? D.ans[cur.uid] : 0;
      return { title: '每日一练', daily: true, day: today, list, i: D.i || 0, results: (D.res || []).map(([u, ok]) => ({ q: by[u], ok })).filter((r) => r.q), answered: k ? { [D.i]: k } : {} };
    }
    default: return { title: '随机 20 题', list: shuffle(qs.slice()).slice(0, 20) };
  }
}

const optHtml = (t) => esc(t).replace(/__(.+?)__/g, '<u>$1</u>');
// question text: __x__ → underline, （　） blank highlighted
export function qHtml(t) {
  return esc(t).replace(/__(.+?)__/g, '<u>$1</u>').replace(/（[\s　]*）/g, '<span class="blank">（　　　）</span>');
}

// ---------------- practice session ----------------
const sessions = new Map(); // sid -> {title, list, i, results, answered}

export async function renderPractice(box, state, ctx) {
  let S = sessions.get(state.sid);
  if (S && S.daily && S.day !== dayNum()) S = null; // app left open overnight: start today's round
  if (!S) {
    S = { i: 0, results: [], answered: {}, ...(await selectQuestions(state.sel)), combo: 0, best: 0, xp: 0, hints: bonus().hint || 0, gone: {} };
    sessions.set(state.sid, S);
  }
  const persist = () => { if (!S.daily) return; const M = meta(); if (M.daily && M.daily.day === S.day) { M.daily.i = S.i; M.daily.res = S.results.map((r) => [r.q.uid, r.ok ? 1 : 0]); const cur = list[S.i]; M.daily.ans = cur && S.answered[S.i] ? { [cur.uid]: S.answered[S.i] } : {}; saveMeta(M); } };
  const { title, list } = S;
  if (!list.length) { box.innerHTML = '<div class="pagehead"><h2>没有题目</h2></div>'; return; }
  const show = () => {
    const i = S.i;
    const q = list[i];
    box.innerHTML = `<div class="qhead"><span>${esc(title)}</span><span class="qcombo ${S.combo >= 2 ? 'on' : ''}">${S.combo >= 2 ? `🔥 ${S.combo} 連続` : ''}</span><span>${i + 1} / ${list.length}</span></div>
      <div class="qprog"><i style="width:${(i / list.length) * 100}%"></i></div>
      <div class="qcard">
        <div class="qmeta">${esc(q.lv)} · ${esc(q.sec)} · ${esc(q.type)} · ${esc(q.unit)} 第${q.n}题</div>
        ${q.ctx ? `<div class="qctx" lang="ja">${qHtml(q.ctx)}</div>` : ''}
        <div class="qtext" lang="ja">${qHtml(q.q)}</div>
        <div class="qopts">${q.o.map((o, k) => `<button class="qopt" data-k="${k + 1}" lang="ja"><b>${k + 1}</b><span>${optHtml(o)}</span></button>`).join('')}</div>
        ${S.hints > 0 && q.o.length > 2 ? `<button class="qhintbtn">💡 消去一个错项 <small>还剩 ${S.hints}</small></button>` : ''}
        <div class="qexp" hidden></div>
      </div>
      <div class="qnav" hidden><button class="primary" id="qnext">${i + 1 < list.length ? '下一题 ›' : '看结果'}</button></div>`;
    box.querySelectorAll('.qopt').forEach((b) => b.onclick = () => answer(+b.dataset.k));
    const hb = box.querySelector('.qhintbtn');
    const hide = (k) => { const b = box.querySelector(`.qopt[data-k="${k}"]`); b.classList.add('gone'); b.disabled = true; };
    (S.gone[i] || []).forEach(hide);
    if (hb) hb.onclick = () => {
      const left = q.o.map((_, k) => k + 1).filter((k) => k !== q.a && !(S.gone[i] || []).includes(k));
      if (left.length <= 1 || S.hints <= 0) return;
      const k = left[Math.floor(Math.random() * left.length)];
      (S.gone[i] ||= []).push(k); S.hints--; hide(k); sfx('tap');
      hb.innerHTML = S.hints > 0 ? `💡 消去一个错项 <small>还剩 ${S.hints}</small>` : '💡 用完了'; if (!S.hints) hb.disabled = true;
    };
    if (S.answered[i]) answer(S.answered[i], true);
  };
  const answer = (k, replay = false) => {
    const i = S.i;
    const q = list[i];
    if (box.querySelector('.qopts').classList.contains('done')) return;
    const ok = k === q.a;
    let gain = null;
    if (!replay) {
      record(q.uid, ok);
      S.results.push({ q, ok });
      S.answered[i] = k;
      S.combo = ok ? S.combo + 1 : 0; S.best = Math.max(S.best, S.combo);
      const M = meta();
      if (ok) M.correct++;
      M.combo = Math.max(M.combo, S.combo);
      const h = new Date().getHours(); if (h < 4) M.night++;
      saveMeta(M);
      gain = onAnswer(ok, S.combo); S.xp += gain.xp;
      sfx(ok ? 'ok' : 'ng');
      persist();
      afterPractice();
      const c = box.querySelector('.qcombo'); c.className = 'qcombo' + (S.combo >= 2 ? ' on pop' : ''); c.textContent = S.combo >= 2 ? `🔥 ${S.combo} 連続` : '';
    }
    box.querySelector('.qhintbtn')?.remove();
    box.querySelector('.qopts').classList.add('done');
    box.querySelectorAll('.qopt').forEach((b) => {
      const n = +b.dataset.k;
      if (n === q.a) b.classList.add('right');
      else if (n === k) b.classList.add('wrong');
    });
    const exp = box.querySelector('.qexp');
    exp.innerHTML = `<div class="qres ${ok ? 'ok' : 'ng'}">${ok ? '✓ 正确' : `✗ 正确答案是 ${q.a}`}${gain && gain.xp ? `<span class="qgain ${gain.crit ? 'crit' : ''}">${gain.crit ? '会心！' : ''}+${gain.xp} XP${gain.cuke ? ` · 🥒+${gain.cuke}` : ""}</span>` : ''}</div>
      <div class="qfull" lang="ja">${qHtml(q.q).replace(/<span class="blank">（　　　）<\/span>/, `<span class="fill">${optHtml(q.o[q.a - 1])}</span>`)}</div>
      ${q.tr ? `<div class="qtr" lang="zh-CN">${esc(q.tr)}</div>` : ''}
      <div class="qpoint">${q.tags && q.tags.length ? `考查词：<span lang="ja">${esc(q.point)}</span>　<small>${q.tags.map(esc).join('・')}</small>` : `考点：<span lang="ja">${esc(q.point)}</span>`}</div>
      ${(q.notes || []).map((n) => `<div class="qnote">${esc(n)}</div>`).join('')}
      <div class="qhint">长按选中任意词可以查词典</div>`;
    exp.hidden = false;
    box.querySelector('.qnav').hidden = false;
    box.querySelector('#qnext').onclick = () => { S.i++; persist(); window.scrollTo(0, 0); if (S.i < list.length) show(); else done(); };
  };
  const done = () => {
    const results = S.results;
    const ok = results.filter((r) => r.ok).length;
    const wrongIds = results.filter((r) => !r.ok).map((r) => r.q.uid);
    if (S.daily && !S.finished) { S.finished = finishDaily() || {}; if (S.finished.xp) S.xp += S.finished.xp; afterPractice(); if (S.finished.streak) sfx('unlock'); }
    const F = S.finished;
    const weak = groupBy(results.filter((r) => !r.ok), (r) => r.q.tags?.[0] || r.q.point);
    const worst = [...weak].sort((a, b) => b[1].length - a[1].length)[0];
    box.innerHTML = `<div class="qdone">
      ${F && F.streak ? `<div class="qstreak"><b>🔥 ${F.streak}</b><span>天连续打卡${F.shielded ? `（🛡 保护了 ${F.shielded} 天）` : ''}</span><small>🎫 旅券 ×1 · 🥒 +10 · 去「旅」开启今日事件</small></div>` : ''}
      <div class="qscore">${ok} / ${results.length}</div>
      <div class="muted">${title}</div>
      <div class="qsumrow"><div><b>+${S.xp}</b><span>XP</span></div><div><b>${S.best}</b><span>最长连对</span></div><div><b>${results.length ? Math.round((ok / results.length) * 100) : 0}%</b><span>正确率</span></div></div>
      ${worst ? `<div class="qworst">这组最常错：<span lang="ja">${esc(worst[0])}</span>（${worst[1].length} 题）</div>` : ''}
      ${results.filter((r) => !r.ok).map((r) => `<div class="qwrong" lang="ja">${esc(r.q.lv)}-${r.q.n}　${qHtml(r.q.q)} → <b>${optHtml(r.q.o[r.q.a - 1])}</b></div>`).join('')}
      <div class="qacts">
        ${wrongIds.length ? '<button class="primary" id="qredo">重做错题</button>' : ''}
        <button id="qhome">回到练习</button>
      </div></div>`;
    box.querySelector('#qredo')?.addEventListener('click', () => ctx.navigate({ v: 'practice', sid: 's' + Date.now(), sel: { lv: state.sel.lv, k: 'ids', ids: wrongIds } }, true));
    box.querySelector('#qhome').onclick = () => history.back();
  };
  if (S.i >= list.length) done(); else show();
}
