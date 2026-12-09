// 旅 (game): explore real places, live a day in Japan, befriend yokai.
import { AREA, SPOTS, OMIKUJI } from '../game/data/asakusa.js';
import { CHARS, YOKAI, DAYS, RANKS, TITLES, ATTRS, LEVELS, TIERS } from '../game/data/world.js';
import { STORY } from '../game/data/story.js';
import { MAP } from '../game/data/asakusa-map.js';
import { TRAVELERS, ITEMS, DESTS, REGIONS, CARDS, NOTES, ART } from '../game/data/tabi.js';
import { PHOTOS } from '../game/data/tabi-photos.js';
import { allQuestions, record as recordBank, qHtml, practiceStats, tickets, useTicket, meta } from './quiz.js';

const KEY = 'jpdict.game';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SPOT = Object.fromEntries(SPOTS.map((s) => [s.id, s]));
const YK = Object.fromEntries(YOKAI.map((y) => [y.id, y]));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------- state ----------------
const fresh = () => ({
  day: 0, xp: 0, titles: {}, cur: null, spots: {}, yokai: {}, stories: {}, flags: {},
  log: {}, answers: [0, 0], streak: 0, best: 0, omikuji: null, set: { furi: true, sound: true }, credits: false,
});
let G = load();
function load() {
  try { return Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return fresh(); }
}
const save = () => localStorage.setItem(KEY, JSON.stringify(G));
const sp = (id) => (G.spots[id] ||= { layer: 0, visits: [], seen: 0 });
const today = () => DAYS[Math.min(G.day, DAYS.length - 1)];
const rank = () => { let r = RANKS[0], next = null; for (const x of RANKS) { if (G.xp >= x[0]) r = x; else { next = x; break; } } return { r, next }; };

// ---------------- text ----------------
// {漢字|かんじ} → ruby. Furigana can be hidden; tapping a word shows its reading for a moment.
function rb(s) {
  return esc(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
}
const ja = (s) => `<span lang="ja">${rb(s)}</span>`;
function bi(o, cls = '') {
  return `<div class="g-bi ${cls}"><div class="g-ja" lang="ja">${rb(o.ja)}</div>${o.zh ? `<button class="g-zhbtn">中文</button><div class="g-zh" lang="zh-CN" hidden>${esc(o.zh)}</div>` : ''}</div>`;
}
function wireBi(root) {
  root.querySelectorAll('.g-zhbtn').forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const z = b.nextElementSibling; z.hidden = !z.hidden; b.classList.toggle('on', !z.hidden); sfx('tap');
  });
}
const img = (spec) => {
  if (!spec) return '';
  const [k, id] = spec.includes(':') ? spec.split(':') : ['photo', spec];
  return `game/img/${k}/${id}.webp`;
};

// ---------------- sound (synthesized, no files) ----------------
let AC = null;
export function sfx(kind) {
  if (!G.set.sound) return;
  try {
    AC ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = AC.currentTime;
    const tone = (f, t, d, type = 'sine', v = 0.12) => {
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0 + t);
      g.gain.setValueAtTime(0, t0 + t); g.gain.linearRampToValueAtTime(v, t0 + t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + t + d);
      o.connect(g).connect(AC.destination); o.start(t0 + t); o.stop(t0 + t + d + 0.05);
    };
    if (kind === 'tap') tone(880, 0, 0.06, 'triangle', 0.05);
    else if (kind === 'ok') { tone(784, 0, 0.12, 'triangle'); tone(1175, 0.09, 0.22, 'triangle'); }
    else if (kind === 'ng') { tone(220, 0, 0.18, 'square', 0.06); tone(185, 0.12, 0.25, 'square', 0.05); }
    else if (kind === 'unlock') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.1));
    else if (kind === 'yokai') [1319, 1568, 1760, 2093, 2637].forEach((f, i) => tone(f, i * 0.06, 0.4, 'sine', 0.07));
    else if (kind === 'page') tone(660, 0, 0.05, 'sine', 0.04);
    else if (kind === 'day') [392, 523, 659].forEach((f, i) => tone(f, i * 0.15, 0.6, 'sine', 0.08));
  } catch { /* audio unavailable */ }
}

// ---------------- rewards ----------------
let toastT = 0;
function toast(html, cls = '') {
  let el = document.getElementById('g-toast');
  if (!el) { el = document.createElement('div'); el.id = 'g-toast'; document.body.appendChild(el); }
  el.className = 'g-toast show ' + cls; el.innerHTML = html;
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600);
}
// ---- attributes: the current title's bonus, plus 知+1% for every title owned
export function bonus() {
  const b = { xp: Object.keys(G.titles).filter((id) => TITLES[id]).length * 0.01, combo: 0, luck: 0, hint: 0, shield: 0 };
  const t = G.cur && TITLES[G.cur];
  if (t) for (const [k, v] of Object.entries(t.b || {})) b[k] += v;
  return b;
}
const bonusChips = (b) => Object.entries(b || {}).filter(([, v]) => v).map(([k, v]) => `<span class="g-attr a-${k}"><b>${ATTRS[k][0]}</b>${esc(ATTRS[k][1](v))}</span>`).join('');
function addXp(n) {
  const before = rank().r;
  n = Math.round(n * (1 + bonus().xp));
  G.xp += n;
  const after = rank().r;
  if (after !== before) setTimeout(() => { sfx('unlock'); toast(`<b>等级提升</b><br><span lang="ja">「${esc(after[1])}」</span><br><small>${esc(after[2])}</small>`, 'big'); }, 900);
  return n;
}
/** XP for a correct answer: combo bonus on a 3+ streak, and a lucky ×3 "critical". */
function answerXp(base, combo) {
  const b = bonus();
  let n = base + (combo >= 3 ? b.combo : 0);
  const crit = Math.random() < b.luck;
  if (crit) n *= 3;
  T().cuke += 1;
  return { xp: addXp(n), crit, cuke: 1 };
}
export function onAnswer(ok, combo) {
  if (!ok) return { xp: 0, crit: false };
  const r = answerXp(3, combo); save(); return r;
}
export function onDaily() { const n = addXp(50); T().cuke += 10; save(); return n; }

let titleQ = [];
function giveTitle(id) {
  if (G.titles[id] || !TITLES[id]) return;
  G.titles[id] = Date.now();
  if (!G.cur) G.cur = id;
  save();
  titleQ.push(id);
  if (titleQ.length === 1) setTimeout(showTitleQ, 500);
}
function showTitleQ() {
  const id = titleQ[0]; if (!id) return;
  const t = TITLES[id];
  sfx('unlock');
  toast(`<div class="g-tcard r-${t.r}"><i>${t.r}</i><small>获得称号</small><b lang="ja">「${esc(t.n)}」</b><span>${esc(t.d)}</span><div>${bonusChips(t.b)}</div></div>`, 'big title');
  setTimeout(() => { titleQ.shift(); if (titleQ.length) showTitleQ(); }, 3000);
}
// progress toward a title: [current, target, done]
function goalOf(t, st) {
  if (!t.goal) return null;
  const [k, target] = t.goal;
  const spots = Object.values(G.spots);
  let v = 0, done;
  if (k === 'ura') v = SPOTS.filter((x) => (G.spots[x.id]?.layer || 0) >= 2).length;
  else if (k === 'oku') v = spots.filter((x) => x.layer >= 3).length;
  else if (k === 'yokai') v = Object.keys(G.yokai).length;
  else if (k === 'gbest') v = G.best;
  else if (!st) return null;
  else if (k.startsWith('acc:')) { const a = st.acc[k.slice(4)] || [0, 0]; v = a[0]; done = a[0] >= target && a[1] / a[0] >= 0.9; return [Math.min(v, target), target, done, a[0] ? Math.round((a[1] / a[0]) * 100) : 0]; }
  else if (k.startsWith('lv:')) v = st.lv[k.slice(3)] || 0;
  else v = st[k] || 0;
  return [Math.min(v, target), target, done ?? v >= target];
}
function checkTitles(st) {
  for (const [id, t] of Object.entries(TITLES)) {
    if (G.titles[id]) continue;
    if (t.set ? t.set.every((x) => G.titles[x]) : goalOf(t, st)?.[2]) giveTitle(id);
  }
}
function checkMeta() { checkTitles(null); }
// ---- level badges (N5…N1): effects grow with mastery
export const LV_ORDER = ['N5', 'N4', 'N3', 'N2', 'N1'];
const tierOf = (pct) => TIERS.reduce((t, x, k) => (pct >= x && k ? k : t), 0);
export function badgeHtml(lv, pct, locked = false) {
  const L = LEVELS[lv]; const t = locked ? 0 : tierOf(pct);
  const parts = t >= 4 ? [12, 38, 62, 84].map((x, k) => `<i class="lvb-p" style="--x:${x}%;--d:${k * 0.65}s">${L.m}</i>`).join('') : '';
  return `<span class="lvb t${t} ${locked ? 'locked' : ''}" style="--c:${L.c};--c2:${L.c2}"><span class="lvb-ring"></span><span class="lvb-core"><b>${lv}</b></span>${t >= 5 ? '<i class="lvb-crown">👑</i>' : ''}${parts}</span>`;
}
function checkBadges(st) {
  G.tiers ||= {};
  for (const [lv, pct] of Object.entries(st.lv)) {
    const t = tierOf(pct);
    if (t > (G.tiers[lv] || 0)) {
      const first = G.tiers[lv] == null && t === 0;
      G.tiers[lv] = t; save();
      if (!first) setTimeout(() => { sfx('yokai'); toast(`<div class="g-bup">${badgeHtml(lv, pct)}<b>${lv} 徽章进化！</b><small>${['', '点亮了', '泛起了光晕', '彩虹光环出现了', `${LEVELS[lv].m} 开始飘落`, '满开 · 戴上了王冠'][t]}</small></div>`, 'big'); }, 1200);
    }
  }
}
export async function afterPractice() {
  try { const st = await practiceStats(); checkTitles(st); checkBadges(st); } catch (e) { console.warn(e); }
}
function logAnswer(point, ok) {
  const l = (G.log[point] ||= [0, 0]);
  l[0]++; if (ok) l[1]++;
  G.answers[0]++; if (ok) G.answers[1]++;
  G.streak = ok ? G.streak + 1 : 0;
  G.best = Math.max(G.best, G.streak);
  if (G.streak >= 10) giveTitle('perfect10');
}
function befriend(id) {
  if (G.yokai[id]) return false;
  G.yokai[id] = { day: G.day, t: Date.now() };
  addXp(50); checkMeta(); save();
  return true;
}

// ---------------- conditions ----------------
function okuOpen(s) {
  if (!s.oku) return false;
  const st = sp(s.id);
  if (st.layer >= 3) return true;
  const r = s.oku.req || {};
  if (r.day) return today().id === r.day;
  if (r.flag) return !!G.flags[r.flag];
  if (r.visits) return st.visits.length >= r.visits;
  return st.layer >= 2;
}
const okuToday = (s) => s.oku && s.oku.req?.day === today().id && sp(s.id).layer < 3;

// ---------------- entry point ----------------
let NAV = null;
export async function render(box, state, ctx) {
  NAV = ctx.navigate;
  box.classList.add('g-root');
  const v = state.v;
  if (v === 'tabi') return home(box);
  if (v === 'tabi-spot') return spot(box, state);
  if (v === 'tabi-map') return mapFull(box, state);
  if (v === 'tabi-story') return story(box, state);
  if (v === 'tabi-zukan') return zukan(box, state);
  if (v === 'tabi-me') return me(box);
  if (v === 'tabi-yokai') return yokaiMeet(box, state);
  if (v === 'tabi-quiz') return challenge(box, state);
  if (v === 'tabi-trip') return trip(box);
  if (v === 'tabi-pack') return pack(box, state);
  if (v === 'tabi-shop') return shop(box);
  if (v === 'tabi-mail') return mailView(box, state);
  if (v === 'tabi-album') return album(box);
}

// ---------------- home ----------------
function home(box) {
  if (!G.titles.first_step) { giveTitle('first_step'); save(); }
  const d = today();
  const { r, next } = rank();
  const pct = next ? Math.round(((G.xp - r[0]) / (next[0] - r[0])) * 100) : 100;
  const storyPending = d.story && !G.stories[d.story];
  const last = G.day >= DAYS.length - 1;
  const cur = G.cur && TITLES[G.cur];
  const vnStarted = G.vnPos?.[d.story];
  const paid = vnStarted || G.paid?.[d.story];
  const tk = tickets();
  box.innerHTML = `
    <div class="g-top">
      <div class="g-cal ${d.weather === 'rain' ? 'rain' : ''}">
        <div class="g-date"><b>${d.date[0]}</b>月<b>${d.date[1]}</b>日<span>（${d.wd}）</span></div>
        <div class="g-dname">${esc(d.name)}</div>
        <div class="g-ddesc">${bi(d)}</div>
      </div>
      <div class="g-rank" id="g-me">
        <div class="g-rname" lang="ja">${esc(r[1])}</div>
        <div class="g-xpbar"><i style="width:${pct}%"></i></div>
        <div class="g-xp">${G.xp} XP${next ? ` · 下一级 ${next[0]}` : ''}</div>
        ${cur ? `<div class="g-curt r-${cur.r}" lang="ja">「${esc(cur.n)}」</div>` : ''}
        <div class="g-badges"></div>
      </div>
    </div>
    ${storyPending ? `<button class="g-event ${paid || tk ? '' : 'lock'}" id="g-story"><span>${vnStarted ? `继续 ${Math.round(100 * G.vnPos[d.story] / STORY[d.story].lines.length)}%` : paid ? '今日事件' : tk ? `今日事件 · 🎫×1` : '🔒 完成每日一练获得旅券'}</span><b lang="ja">${esc(STORY[d.story].title)}</b><i>${paid || tk ? '▶' : '›'}</i></button>` : ''}
    <div class="g-area">
      <div class="g-areahead"><b lang="ja">${esc(AREA.name)}</b><span>${esc(AREA.yomi)} · ${esc(AREA.lv)}</span></div>
      ${bi(AREA.intro, 'small')}
      <div class="g-map"><svg role="img" aria-label="浅草地图"></svg><span class="g-maphint">⤢ 点地图放大</span><span class="g-mapattr">© OpenStreetMap contributors</span></div>
      <div class="g-legend"><span><i class="l0"></i>未去</span><span><i class="l1"></i>表</span><span><i class="l2"></i>里</span><span><i class="l3"></i>奥</span><span><i class="lx"></i>今日限定</span></div>
    </div>
    ${(() => { const u = unreadMail(); const away = Object.entries(T().trav).filter(([, s]) => s.away).map(([id]) => TRV[id].name);
      return `<button class="tb-banner ${u ? 'new' : ''}" id="g-trip"><span>${u ? '📮' : '🎒'}</span><div><b>妖怪の旅</b><small>${u ? `有 ${u} 封新的信！` : away.length ? `${esc(away.join('、'))} 旅行中……` : '旅伴在家，等着出发'}</small></div><em>🥒 ${T().cuke}</em><i>›</i></button>`; })()}
    <div class="g-row">
      <button class="g-tile" id="g-zukan"><span>👻</span>妖怪图鉴<small>${Object.keys(G.yokai).length} / ${YOKAI.length}</small></button>
      <button class="g-tile" id="g-me2"><span>📜</span>旅の記録<small>称号・数据</small></button>
    </div>
    <div class="g-endday">
      ${last ? `<div class="muted">第一年结束了。浅草可以继续自由探索。</div>` : `<button id="g-next" class="g-nextday">结束这一天 → ${DAYS[G.day + 1].date[0]}/${DAYS[G.day + 1].date[1]} ${esc(DAYS[G.day + 1].name)}</button>`}
    </div>`;
  wireBi(box);
  box.querySelector('#g-story')?.addEventListener('click', () => {
    if (!paid) {
      if (!useTicket()) { toast('🎫 旅券不够了：去「练习」完成每日一练就能拿到'); setTimeout(() => NAV({ v: 'quiz' }), 900); return; }
      (G.paid ||= {})[d.story] = 1; save();
    }
    sfx('tap'); NAV({ v: 'tabi-story', id: d.story });
  });
  practiceStats().then((st) => {
    checkTitles(st);
    const el = box.querySelector('.g-badges');
    if (el) el.innerHTML = LV_ORDER.filter((l) => st.lv[l] != null).map((l) => badgeHtml(l, st.lv[l])).join('');
  }).catch(() => {});
  box.querySelector('#g-zukan').onclick = () => NAV({ v: 'tabi-zukan' });
  box.querySelector('#g-trip').onclick = () => { sfx('tap'); NAV({ v: 'tabi-trip' }); };
  box.querySelector('#g-me').onclick = box.querySelector('#g-me2').onclick = () => NAV({ v: 'tabi-me' });
  mapPreview(box);
  box.querySelector('#g-next')?.addEventListener('click', () => {
    if (storyPending) { toast('今天的事件还没看哦～'); return; }
    const miss = SPOTS.filter(okuToday);
    if (miss.length && !confirm(`今天限定：${miss.map((s) => s.name).join('、')} 的「奥」还没去看。错过就要等明年了，确定结束这一天吗？`)) return;
    G.day++; save(); sfx('day');
    home(box); window.scrollTo(0, 0);
    toast(`<b>${DAYS[G.day].date[0]}月${DAYS[G.day].date[1]}日</b><br>${esc(DAYS[G.day].name)}`, 'big');
  });
}

function proj() {
  const [s, w, n, e] = AREA.bounds;
  const kx = Math.cos(((s + n) / 2) * Math.PI / 180);
  const W = 1000, H = Math.round(W * (n - s) / ((e - w) * kx));
  return { W, H, p: ([lat, lon]) => [((lon - w) / (e - w)) * W, ((n - lat) / (n - s)) * H] };
}
// ---------------- map ----------------
const ICON = { kaminarimon: '🏮', nakamise: '🍡', hozomon: '🏯', hondo: '🙏', jinja: '⛩️', hanayashiki: '🎡', rokku: '🎭', kappabashi: '🍳', kappadera: '🥒', sumida: '🌉', imado: '🐈' };
const ROADW = { major: [13, 9], road: [9, 6], street: [6.5, 4], walk: [9, 6], bridge: [13, 9] }; // [casing, fill] in screen px
// static layers: land / water / parks / roads; widths in screen px (non-scaling-stroke)
function mapBase() {
  const { W, H, p } = proj();
  const path = (pts) => pts.map((q, i) => (i ? 'L' : 'M') + p(q).map((v) => v.toFixed(1)).join(' ')).join('');
  let g = `<rect class="m-land" x="-2000" y="-2000" width="${W + 4000}" height="${H + 4000}"/>`;
  for (const a of MAP.areas || []) g += `<path class="m-${a.k}" d="${path(a.pts)}Z"/>`;
  const lines = MAP.lines || [];
  const [bs, bw, bn, be] = AREA.bounds;
  const riverW = (W / ((be - bw) * 111320 * Math.cos(((bs + bn) / 2) * Math.PI / 180))) * 170; // ~170 m wide
  for (const l of lines) if (l.k === 'river') g += `<path class="m-river" stroke-width="${riverW.toFixed(1)}" d="${path(l.pts)}"/>`;
  const order = ['street', 'road', 'walk', 'major', 'bridge'];
  for (const l of lines) if (l.k === 'rail') g += `<path class="m-rail" d="${path(l.pts)}"/><path class="m-rail2" d="${path(l.pts)}"/>`;
  for (const k of order) for (const l of lines) if (l.k === k) g += `<path class="m-case m-${k}c" stroke-width="${ROADW[k][0]}" d="${path(l.pts)}"/>`;
  for (const k of order) for (const l of lines) if (l.k === k) g += `<path class="m-fill m-${k}" stroke-width="${ROADW[k][1]}" d="${path(l.pts)}"/>`;
  return g;
}
// labels and pins: drawn at constant screen size for the current zoom (k = screen px per map unit)
function mapOverlay(k) {
  const { p } = proj();
  const u = 1 / k;
  let g = '';
  for (const t of MAP.labels || []) {
    const [x, y] = p(t.at);
    const fs = t.k === 'water' ? 15 : t.k === 'area' ? 13 : 11.5;
    g += `<text class="m-lab ${t.k || ''}" x="${x}" y="${y}" font-size="${fs * u}" stroke-width="${3.5 * u}" ${t.r ? `transform="rotate(${t.r} ${x} ${y})"` : ''}>${esc(t.t)}</text>`;
  }
  // greedy clustering in screen space
  const pts = SPOTS.map((s) => ({ s, xy: p(s.pos) }));
  const clusters = [];
  for (const q of pts) {
    const c = clusters.find((c) => Math.hypot(c.xy[0] - q.xy[0], c.xy[1] - q.xy[1]) * k < 58);
    if (c) { c.m.push(q.s); c.xy = [(c.xy[0] * (c.m.length - 1) + q.xy[0]) / c.m.length, (c.xy[1] * (c.m.length - 1) + q.xy[1]) / c.m.length]; } else clusters.push({ xy: q.xy, m: [q.s] });
  }
  for (const c of clusters) {
    const [x, y] = c.xy;
    const tr = `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${u})`;
    if (c.m.length === 1) {
      const s = c.m[0], L = G.spots[s.id]?.layer || 0, hot = okuToday(s);
      const name = s.short || s.name.replace(/（.*）/, '');
      const tw = name.length * 12 + 14;
      g += `<g class="g-pin l${L} ${hot ? 'hot' : ''}" data-id="${s.id}" transform="${tr}">
        ${hot ? '<circle class="pulse" cy="-22" r="22"/>' : ''}<circle class="hit" cy="-14" r="26"/>
        <path class="pinb" d="M0 0 L-7 -9 A17 17 0 1 1 7 -9 Z" transform="translate(0 0)"/><circle class="pinc" cy="-22" r="13"/>
        <text class="pini" y="-17">${ICON[s.id] || '📍'}</text>
        <rect class="pinbg" x="${-tw / 2}" y="4" width="${tw}" height="18" rx="9"/><text class="pinl" y="17.5" lang="ja">${esc(name)}</text></g>`;
    } else {
      const ids = c.m.map((s) => s.id).join(',');
      const lv = Math.min(...c.m.map((s) => G.spots[s.id]?.layer || 0));
      const hot = c.m.some(okuToday);
      const name = (c.m.find((s) => s.id === 'hondo') ? '浅草寺' : (c.m[0].short || c.m[0].name)) + ` 等${c.m.length}处`;
      const tw = name.length * 11.5 + 14;
      g += `<g class="g-pin cl l${lv} ${hot ? 'hot' : ''}" data-cl="${ids}" transform="${tr}">
        ${hot ? '<circle class="pulse" r="26"/>' : ''}<circle class="hit" r="28"/>
        <circle class="clb" r="19"/><text class="cln" y="6">${c.m.length}</text>
        <rect class="pinbg" x="${-tw / 2}" y="22" width="${tw}" height="18" rx="9"/><text class="pinl" y="35.5" lang="ja">${esc(name)}</text></g>`;
    }
  }
  return g;
}
// draws base once, overlay for the current view; returns setView([x, y, w])
function mountMap(svg, initial, fit) {
  const { W, H } = proj();
  svg.innerHTML = `<g>${mapBase()}</g><g class="m-ov"></g>`;
  const ov = svg.lastChild;
  let v = initial.slice();
  const set = (nv) => {
    v = nv;
    const r = svg.getBoundingClientRect();
    const w = v[2], h = fit ? H : w * (r.height / r.width);
    svg.setAttribute('viewBox', `${v[0]} ${v[1]} ${w} ${h}`);
    const k = (r.width || 360) / w;
    svg.classList.toggle('far', k < 0.6); svg.classList.toggle('mid', k >= 0.6 && k < 1.1);
    ov.innerHTML = mapOverlay(k);
  };
  set(v);
  return { set, get: () => v, W, H };
}
function wireMapTaps(svg, onPin, onCluster, onEmpty) {
  let down = null;
  svg.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  svg.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id],[data-cl]');
    if (t?.dataset.id) onPin(t.dataset.id);
    else if (t?.dataset.cl) onCluster(t.dataset.cl.split(','));
    else onEmpty?.();
  });
}
function mapPreview(box) {
  const svg = box.querySelector('.g-map svg');
  const { W } = proj();
  mountMap(svg, [0, 0, W], true);
  wireMapTaps(svg, (id) => { sfx('tap'); NAV({ v: 'tabi-spot', id }); }, (ids) => { sfx('tap'); NAV({ v: 'tabi-map', focus: ids }); }, () => NAV({ v: 'tabi-map' }));
}
function mapFull(box, state) {
  box.innerHTML = `<div class="g-mapfs"><svg role="img" aria-label="浅草地图"></svg>
    <button class="g-back2" aria-label="返回">‹</button><button class="g-mapfit">全图</button><span class="g-mapattr fs">© OpenStreetMap contributors</span>
    <div class="g-legend fs"><span><i class="l0"></i>未去</span><span><i class="l1"></i>表</span><span><i class="l2"></i>里</span><span><i class="l3"></i>奥</span><span><i class="lx"></i>今日限定</span></div></div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  const svg = box.querySelector('svg');
  const { W, H, p } = proj();
  const r0 = svg.getBoundingClientRect();
  const asp = r0.height / r0.width;
  const fitAll = () => { const w = Math.max(W, H / asp) * 1.04; return [W / 2 - w / 2, H / 2 - (w * asp) / 2, w]; };
  const around = (ids) => {
    const xy = SPOTS.filter((s) => ids.includes(s.id)).map((s) => p(s.pos));
    const pad = ids.length > 6 ? 1.18 : 2.4;
    const xs = xy.map((q) => q[0]), ys = xy.map((q) => q[1]);
    const w = Math.max(340, (Math.max(...xs) - Math.min(...xs)) * pad, ((Math.max(...ys) - Math.min(...ys)) * pad) / asp);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return [cx - w / 2, cy - (w * asp) / 2, w];
  };
  const start = state.view || (state.focus ? around(state.focus) : around(SPOTS.map((s) => s.id)));
  const M = mountMap(svg, start, false);
  const maxW = fitAll()[2], minW = 120;
  const clamp = ([x, y, w]) => {
    w = Math.min(maxW, Math.max(minW, w));
    const h = w * asp;
    x = Math.min(Math.max(x, -w * 0.4), W - w * 0.6);
    y = Math.min(Math.max(y, -h * 0.4), H - h * 0.6);
    return [x, y, w];
  };
  let raf = 0, pending = null;
  const apply = (nv) => { pending = clamp(nv); if (!raf) raf = requestAnimationFrame(() => { raf = 0; M.set(pending); history.replaceState({ ...history.state, view: pending }, ''); }); };
  const animateTo = (target) => {
    const from = M.get(), t0 = performance.now();
    const tick = (t) => { const a = Math.min(1, (t - t0) / 280), e = 1 - (1 - a) ** 3; M.set(clamp(from.map((v, i) => v + (target[i] - v) * e))); if (a < 1) requestAnimationFrame(tick); else history.replaceState({ ...history.state, view: M.get() }, ''); };
    requestAnimationFrame(tick);
  };
  // pointer pan / pinch
  const pts = new Map();
  let last = null;
  const toMap = (cx, cy, v) => { const r = svg.getBoundingClientRect(); return [v[0] + ((cx - r.left) / r.width) * v[2], v[1] + ((cy - r.top) / r.height) * v[2] * asp]; };
  const gesture = () => {
    const a = [...pts.values()];
    if (a.length === 1) return { c: a[0], d: 0 };
    return { c: [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2], d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) };
  };
  svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = { g: gesture(), v: M.get() }; });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const g = gesture(), v = last.v, r = svg.getBoundingClientRect();
    let w = v[2];
    if (g.d && last.g.d) w = v[2] * (last.g.d / g.d);
    const anchor = toMap(last.g.c[0], last.g.c[1], v);
    const nx = anchor[0] - ((g.c[0] - r.left) / r.width) * w, ny = anchor[1] - ((g.c[1] - r.top) / r.height) * w * asp;
    apply([nx, ny, w]);
  });
  const up = (e) => { pts.delete(e.pointerId); last = pts.size ? { g: gesture(), v: pending || M.get() } : null; };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const v = M.get(), f = Math.exp(e.deltaY * 0.0015), a = toMap(e.clientX, e.clientY, v), w = v[2] * f;
    apply([a[0] - (a[0] - v[0]) * f, a[1] - (a[1] - v[1]) * f, w]);
  }, { passive: false });
  svg.addEventListener('dblclick', (e) => { const v = M.get(), a = toMap(e.clientX, e.clientY, v), w = v[2] / 2; animateTo(clamp([a[0] - w / 2, a[1] - (w * asp) / 2, w])); });
  box.querySelector('.g-mapfit').onclick = () => animateTo(fitAll());
  wireMapTaps(svg, (id) => { sfx('tap'); NAV({ v: 'tabi-spot', id }); }, (ids) => { sfx('tap'); animateTo(clamp(around(ids))); });
}

// ---------------- spot ----------------
function spot(box, state) {
  const s = SPOT[state.id];
  const st = sp(s.id);
  const dayId = today().id;
  if (!st.visits.includes(dayId)) { st.visits.push(dayId); }
  if (st.layer < 1) { st.layer = 1; addXp(10); }
  save();
  const tab = state.tab || (st.layer >= 3 ? 'oku' : st.layer >= 2 ? 'ura' : 'omote');
  const oOpen = okuOpen(s);
  const photo = (tab === 'oku' && s.oku?.photo) || s.photo;
  box.innerHTML = `
    <div class="g-photo" style="background-image:url('${img(photo)}')"><button class="g-back" aria-label="返回">‹</button>
      <div class="g-ptitle"><b lang="ja">${esc(s.name)}</b><span lang="ja">${esc(s.yomi)}</span></div></div>
    <div class="g-credit">${credit(photo)}</div>
    <div class="g-tabs">
      <button data-t="omote" class="${tab === 'omote' ? 'on' : ''}">表<small>看见的</small></button>
      <button data-t="ura" class="${tab === 'ura' ? 'on' : ''} ${st.layer < 2 ? 'lock' : ''}">里<small>${st.layer < 2 ? '🔒 挑战解锁' : '故事'}</small></button>
      ${s.oku ? `<button data-t="oku" class="${tab === 'oku' ? 'on' : ''} ${!oOpen ? 'lock' : ''} ${okuToday(s) ? 'hot' : ''}">奥<small>${oOpen ? '隐藏' : '🔒'}</small></button>` : ''}
    </div>
    <div class="g-body" id="g-body"></div>`;
  box.querySelector('.g-back').onclick = () => history.back();
  box.querySelectorAll('.g-tabs button').forEach((b) => b.onclick = () => { sfx('tap'); NAV({ v: 'tabi-spot', id: s.id, tab: b.dataset.t }, true); });
  const body = box.querySelector('#g-body');
  if (tab === 'omote') {
    body.innerHTML = `${bi(s.omote)}
      <div class="g-talk">${s.talk.map(line).join('')}</div>
      ${st.layer < 2 ? `<button class="g-cta" id="g-ch">挑战 · 解锁「里」<small>答错不超过 1 题</small></button>` : `<button class="g-cta ghost" data-go="ura">去看「里」的故事 ›</button>`}
      ${s.omikuji ? `<button class="g-cta omk" id="g-omk">🎋 抽一支浅草寺的签（100 円）</button><div id="g-omkres"></div>` : ''}`;
  } else if (tab === 'ura') {
    if (st.layer < 2) body.innerHTML = `<div class="g-locked">🔒 先在「表」完成挑战，才能听到这里的故事。</div><button class="g-cta" id="g-ch">开始挑战</button>`;
    else {
      body.innerHTML = s.ura.map((c, i) => `<div class="g-card"><div class="g-ct"><span>${i + 1}</span><b lang="ja">${rb(c.t)}</b></div>${bi(c)}</div>`).join('')
        + (s.travel ? `<button class="g-cta travel" id="g-travel">⏳ 穿越到 ${esc(s.travel.era)}</button><div id="g-trv"></div>` : '')
        + (s.id === 'rokku' && !G.flags.ura_rokku ? '' : '');
      if (s.id === 'rokku' && !G.flags.ura_rokku) { G.flags.ura_rokku = 1; save(); }
    }
  } else if (tab === 'oku') {
    const o = s.oku;
    if (!oOpen) body.innerHTML = `<div class="g-locked">🔒 ${esc(o.hint)}</div>`;
    else {
      if (st.layer < 3) { st.layer = 3; addXp(40); sfx('unlock'); checkMeta(); save(); toast(`解锁「奥」：<span lang="ja">${esc(o.t)}</span>`); }
      if (s.id === 'hondo' && dayId === 'hozuki') giveTitle('hozuki');
      body.innerHTML = `<div class="g-card oku"><div class="g-ct"><span>奥</span><b lang="ja">${rb(o.t)}</b></div>${bi(o)}</div>
        ${o.yokai ? (G.yokai[o.yokai] ? `<div class="g-met">✓ 已和「${esc(YK[o.yokai].name)}」成为朋友</div>` : `<button class="g-cta yokai" id="g-yk">有什么东西在看着你……</button>`) : ''}
        ${o.travel ? `<button class="g-cta travel" id="g-trs">⏳ ${esc(STORY[o.travel].title)}</button>` : ''}`;
    }
  }
  wireBi(body);
  body.querySelector('[data-go]')?.addEventListener('click', (e) => NAV({ v: 'tabi-spot', id: s.id, tab: e.target.dataset.go }, true));
  body.querySelector('#g-ch')?.addEventListener('click', () => { sfx('tap'); NAV({ v: 'tabi-quiz', kind: 'spot', id: s.id, sid: 'q' + Date.now() }); });
  body.querySelector('#g-yk')?.addEventListener('click', () => { sfx('yokai'); NAV({ v: 'tabi-yokai', id: s.oku.yokai, sid: 'y' + Date.now() }); });
  body.querySelector('#g-trs')?.addEventListener('click', () => NAV({ v: 'tabi-story', id: s.oku.travel }));
  body.querySelector('#g-travel')?.addEventListener('click', () => {
    const t = s.travel; sfx('unlock');
    body.querySelector('#g-trv').innerHTML = `<div class="g-travelcard"><img src="${img(t.photo)}" alt=""><div class="g-era">${esc(t.era)}</div>${bi(t)}<div class="g-credit">${credit(t.photo)}</div></div>`;
    wireBi(body.querySelector('#g-trv'));
    if (!G.flags['travel_' + s.id]) { G.flags['travel_' + s.id] = 1; addXp(20); giveTitle('time_travel'); save(); }
  });
  body.querySelector('#g-omk')?.addEventListener('click', () => omikuji(body.querySelector('#g-omkres')));
}

function line(l) {
  const c = CHARS[l.c] || CHARS.narr;
  const face = c.img ? `<img src="${img('art:' + c.img)}" alt="">` : `<i style="background:${c.color}">${esc((c.name || '?')[0])}</i>`;
  return `<div class="g-line ${l.c === 'hero' ? 'me' : ''}"><div class="g-face">${face}</div><div class="g-bub"><div class="g-who" style="color:${c.color}">${esc(c.name)}</div>${bi(l)}</div></div>`;
}

function omikuji(out) {
  let r = Math.random() * 100, pick = OMIKUJI[0];
  for (const o of OMIKUJI) { if ((r -= o[1]) < 0) { pick = o; break; } }
  sfx('tap');
  out.innerHTML = `<div class="g-omk shake">がらがら……</div>`;
  setTimeout(() => {
    const kyo = pick[0] === '凶';
    sfx(kyo ? 'ng' : 'ok');
    out.innerHTML = `<div class="g-omk ${kyo ? 'kyo' : 'kichi'}"><div class="g-omkr" lang="ja">${pick[0]}</div>${bi({ ja: pick[2], zh: pick[3] })}
      ${kyo ? '<button class="g-cta" id="g-tie">把签绑在架子上</button>' : ''}<small>浅草寺的签：100 支里大吉 17、吉 35、凶 30</small></div>`;
    wireBi(out);
    if (pick[0] === '大吉') giveTitle('daikichi');
    out.querySelector('#g-tie')?.addEventListener('click', (e) => { e.target.outerHTML = '<div class="g-met">🎋 结好了。坏运气留在寺里了。</div>'; giveTitle('kyo'); save(); });
    save();
  }, 900);
}

function credit(id) {
  const c = CREDITS[id];
  if (!c) return '';
  return `Photo: ${esc(c.author)} · <a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.license)}</a>`;
}
let CREDITS = {};
fetch('game/data/credits.json').then((r) => r.json()).then((j) => { CREDITS = j; }).catch(() => {});

// ---------------- challenge (spot quiz / yokai) ----------------
const sessions = new Map();
async function bankPick({ tag, n }) {
  let qs = [];
  try { qs = (await allQuestions()).filter((q) => q.lv === AREA.lv && !q.ctx && q.type !== '词语用法' && !q.q.includes('★') && q.q.length < 60 && (!tag || (q.tags || []).includes(tag))); } catch { /* no bank */ }
  return shuffle(qs).slice(0, n).map((q) => ({
    q: q.q, o: q.o, a: q.a, point: q.tags?.length ? q.tags[0] : q.point, ex: [q.tr, ...(q.notes || [])].filter(Boolean).join('\n'),
    uid: q.uid, bank: true,
  }));
}
function prepare(q) {
  const idx = shuffle(q.o.map((_, i) => i));
  return { ...q, o: idx.map((i) => q.o[i]), a: idx.indexOf(q.a - 1) + 1 };
}
async function challenge(box, state) {
  let S = sessions.get(state.sid);
  if (!S) {
    let list, title, need, onPass;
    if (state.kind === 'spot') {
      const s = SPOT[state.id];
      list = [...s.quiz.map(prepare), ...(await bankPick({ n: 2 }))];
      title = `${s.name} · 挑战`; need = list.length - 1;
      onPass = () => { const st = sp(s.id); if (st.layer < 2) { st.layer = 2; addXp(30); checkMeta(); } };
    }
    S = { list: shuffle(list), i: 0, ok: 0, title, need, onPass, done: false, answered: null };
    sessions.set(state.sid, S);
  }
  const show = () => {
    const q = S.list[S.i];
    box.innerHTML = `<div class="g-qhead"><button class="g-back2">‹</button><span>${esc(S.title)}</span><span>${S.i + 1}/${S.list.length}</span></div>
      <div class="g-qprog">${S.list.map((_, i) => `<i class="${i < S.i ? 'd' : ''} ${i === S.i ? 'c' : ''}"></i>`).join('')}</div>
      <div class="g-qcard"><div class="g-qtext" lang="ja">${q.bank ? qHtml(q.q) : rb(q.q).replace('（　）', '<span class="g-blank">（　　）</span>')}</div>
      <div class="g-opts">${q.o.map((o, k) => `<button class="g-opt" data-k="${k + 1}" lang="ja">${rb(o)}</button>`).join('')}</div>
      <div class="g-qexp" hidden></div></div>`;
    box.querySelector('.g-back2').onclick = () => history.back();
    box.querySelectorAll('.g-opt').forEach((b) => b.onclick = () => answer(+b.dataset.k));
  };
  const answer = (k) => {
    const q = S.list[S.i];
    const opts = box.querySelector('.g-opts');
    if (opts.classList.contains('done')) return;
    opts.classList.add('done');
    const ok = k === q.a;
    if (ok) S.ok++;
    sfx(ok ? 'ok' : 'ng');
    logAnswer(q.point || '其他', ok);
    if (q.uid) recordBank(q.uid, ok);
    if (ok) answerXp(5, G.streak);
    save();
    box.querySelectorAll('.g-opt').forEach((b) => { const n = +b.dataset.k; if (n === q.a) b.classList.add('right'); else if (n === k) b.classList.add('wrong'); });
    if (!ok) box.querySelector('.g-qcard').classList.add('shake');
    const ex = box.querySelector('.g-qexp');
    ex.innerHTML = `<div class="g-res ${ok ? 'ok' : 'ng'}">${ok ? '◎ 正解！' : '✗ 再想想～'}</div>${q.point ? `<div class="g-point">考点：${esc(q.point)}</div>` : ''}<div class="g-exptext">${esc(q.ex || '').replace(/\n/g, '<br>')}</div>
      <button class="g-cta" id="g-nq">${S.i + 1 < S.list.length ? '下一题 ›' : '看结果'}</button>`;
    ex.hidden = false;
    ex.querySelector('#g-nq').onclick = () => { S.i++; sfx('page'); window.scrollTo(0, 0); S.i < S.list.length ? show() : finish(); };
  };
  const finish = () => {
    const pass = S.ok >= S.need;
    if (pass && !S.done) { S.done = true; S.onPass(); sfx('unlock'); save(); }
    box.innerHTML = `<div class="g-finish ${pass ? 'pass' : 'fail'}"><div class="g-fscore">${S.ok} / ${S.list.length}</div>
      <div class="g-fmsg">${pass ? '解锁了「里」！这里藏着的故事都可以看了。' : '差一点点！再试一次吧（会换题顺序）。'}</div>
      <button class="g-cta" id="g-fb">${pass ? '去看故事 ›' : '再挑战一次'}</button></div>`;
    box.querySelector('#g-fb').onclick = () => {
      if (pass) NAV({ v: 'tabi-spot', id: state.id, tab: 'ura' }, true);
      else NAV({ ...state, sid: 'q' + Date.now() }, true);
    };
  };
  S.i < S.list.length ? show() : finish();
}

// ---------------- yokai encounter ----------------
async function yokaiMeet(box, state) {
  const y = YK[state.id];
  let S = sessions.get(state.sid);
  if (!S) {
    const fromBank = await bankPick({ tag: y.tag, n: 3 });
    const list = fromBank.length >= 3 ? fromBank : [...fromBank, ...shuffle(y.qs).slice(0, 3 - fromBank.length).map((q) => prepare({ ...q, point: y.tag, ex: '' }))];
    S = { list: shuffle(list), i: 0, ok: 0, phase: 'intro' };
    sessions.set(state.sid, S);
  }
  const art = y.img ? `<img class="g-yart" src="${img('art:' + y.img)}" alt="">` : '<div class="g-yart sil">？</div>';
  if (S.phase === 'intro') {
    box.innerHTML = `<div class="g-ymeet"><button class="g-back2">‹</button>${art}
      <div class="g-yname" lang="ja">${esc(y.name)}<small>${esc(y.yomi)}</small></div>
      <div class="g-ytag">考点：${esc(y.tag)}</div>
      ${bi({ ja: y.ja, zh: y.zh })}
      <div class="g-ysay">答对 3 题中的 2 题，和它成为朋友吧！</div>
      <button class="g-cta yokai" id="g-ygo">好！</button></div>`;
    wireBi(box);
    box.querySelector('.g-back2').onclick = () => history.back();
    box.querySelector('#g-ygo').onclick = () => { S.phase = 'q'; sfx('tap'); yokaiMeet(box, state); };
    return;
  }
  if (S.phase === 'q') {
    const q = S.list[S.i];
    box.innerHTML = `<div class="g-qhead"><span></span><span lang="ja">${esc(y.name)}の問題</span><span>${S.i + 1}/3</span></div>
      <div class="g-ysmall">${art}</div>
      <div class="g-qcard"><div class="g-qtext" lang="ja">${q.bank ? qHtml(q.q) : rb(q.q)}</div>
      <div class="g-opts">${q.o.map((o, k) => `<button class="g-opt" data-k="${k + 1}" lang="ja">${rb(o)}</button>`).join('')}</div><div class="g-qexp" hidden></div></div>`;
    box.querySelectorAll('.g-opt').forEach((b) => b.onclick = () => {
      const opts = box.querySelector('.g-opts'); if (opts.classList.contains('done')) return; opts.classList.add('done');
      const k = +b.dataset.k, ok = k === q.a;
      if (ok) S.ok++;
      sfx(ok ? 'ok' : 'ng'); logAnswer(q.point || y.tag, ok); if (q.uid) recordBank(q.uid, ok); if (ok) answerXp(5, G.streak); save();
      box.querySelectorAll('.g-opt').forEach((x) => { const n = +x.dataset.k; if (n === q.a) x.classList.add('right'); else if (n === k) x.classList.add('wrong'); });
      const ex = box.querySelector('.g-qexp');
      ex.innerHTML = `<div class="g-res ${ok ? 'ok' : 'ng'}">${ok ? '◎' : '✗'}</div><div class="g-exptext">${esc(q.ex || '').replace(/\n/g, '<br>')}</div><button class="g-cta" id="g-nq">›</button>`;
      ex.hidden = false;
      ex.querySelector('#g-nq').onclick = () => { S.i++; if (S.i >= 3) S.phase = 'end'; yokaiMeet(box, state); };
    });
    return;
  }
  const pass = S.ok >= 2;
  if (pass && !S.saved) { S.saved = true; befriend(y.id); sfx('yokai'); }
  box.innerHTML = `<div class="g-ymeet ${pass ? 'won' : ''}">${art}
    <div class="g-yname" lang="ja">${esc(y.name)}</div>
    <div class="g-fmsg">${pass ? `✨ 和「${esc(y.name)}」成为了朋友！已收录进图鉴 No.${String(y.no).padStart(3, '0')}` : `${esc(y.name)}跑掉了……下次再来吧。`}</div>
    <button class="g-cta" id="g-yb">${pass ? '去图鉴看看' : '返回'}</button></div>`;
  box.querySelector('#g-yb').onclick = () => pass ? NAV({ v: 'tabi-zukan', id: y.id }, true) : history.back();
}

// ---------------- story (visual novel) ----------------
function story(box, state) {
  const S = STORY[state.id];
  G.vnPos = G.vnPos || {};
  let i = state.i ?? G.vnPos[state.id] ?? 0;
  if (i >= S.lines.length) i = 0;
  const resumed = i > 0;
  let bg = S.bg, onstage = [];
  // replay state up to i (background / characters)
  for (let k = 0; k < i && k < S.lines.length; k++) { const l = S.lines[k]; if (l.bg) bg = l.bg; if (l.show) onstage = l.show; }
  box.innerHTML = `<div class="g-vn"><div class="g-vnbg"></div><div class="g-vnchars"></div>
    <div class="g-vntop"><button class="g-back2">‹</button><span lang="ja">${esc(S.title)}</span>${resumed ? '<button class="g-vnre" title="从头开始">⟲</button>' : ''}<button class="g-vnlog" title="回看">≡</button><button class="g-vnzh">中</button></div>
    <div class="g-vnbox" id="g-vnbox"></div></div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelector('.g-vnre')?.addEventListener('click', () => { if (confirm('从头开始这段剧情？')) { delete G.vnPos[state.id]; save(); NAV({ v: state.v, id: state.id, i: 0 }, true); } });
  let zhOn = false;
  box.querySelector('.g-vnzh').onclick = (e) => { zhOn = !zhOn; e.target.classList.toggle('on', zhOn); box.querySelectorAll('.g-vnzhline').forEach((z) => z.hidden = !zhOn); };
  const logView = () => {
    const rows = [];
    for (let k = 0; k <= i && k < S.lines.length; k++) {
      const l = S.lines[k];
      if (l.ja) { const c = CHARS[l.c] || CHARS.narr; rows.push(`<div class="g-logrow ${l.c === 'narr' ? 'narr' : ''}">${c.name ? `<b style="color:${c.color}">${esc(c.name)}</b>` : ''}<div lang="ja">${rb(l.ja)}</div>${l.zh ? `<small lang="zh-CN">${esc(l.zh)}</small>` : ''}</div>`); }
      else if (l.choice && k < i) { const q = prepare(l.choice); rows.push(`<div class="g-logrow q"><div lang="ja">${rb(q.q)}</div><div class="g-logans" lang="ja">→ ${rb(q.o[q.a - 1])}</div></div>`); }
      else if (l.yokai && k < i) rows.push(`<div class="g-logrow sys">✨ 遇见了 <span lang="ja">${esc(YK[l.yokai].name)}</span></div>`);
    }
    const ov = document.createElement('div');
    ov.className = 'g-vnlogv';
    ov.innerHTML = `<div class="g-loghead"><b>回看</b><button>✕</button></div><div class="g-logbody">${rows.join('') || '<div class="g-logrow sys">还没有内容</div>'}</div>`;
    box.querySelector('.g-vn').appendChild(ov);
    const bd = ov.querySelector('.g-logbody'); bd.scrollTop = bd.scrollHeight;
    ov.querySelector('button').onclick = (e) => { e.stopPropagation(); ov.remove(); };
  };
  box.querySelector('.g-vnlog').onclick = (e) => { e.stopPropagation(); logView(); };
  const setBg = () => { const el = box.querySelector('.g-vnbg'); el.className = 'g-vnbg'; if (bg.startsWith('scene:')) { el.style.backgroundImage = ''; el.classList.add('sc-' + bg.slice(6)); } else el.style.backgroundImage = `url('${img(bg)}')`; };
  const setChars = () => {
    box.querySelector('.g-vnchars').innerHTML = '';
  };
  setBg(); setChars();
  const vb = box.querySelector('#g-vnbox');
  const step = () => {
    if (i >= S.lines.length) return end();
    const l = S.lines[i];
    history.replaceState({ ...state, i }, '');
    if (!G.stories[state.id]) { G.vnPos[state.id] = i; save(); }
    if (l.bg) { bg = l.bg; setBg(); }
    if (l.show) { onstage = l.show; setChars(); }
    if (!l.ja && !l.choice && !l.yokai && !l.xp && !l.title && !l.flag) { i++; return step(); }
    if (l.xp) { addXp(l.xp); save(); i++; return step(); }
    if (l.title) { giveTitle(l.title); save(); i++; return step(); }
    if (l.flag) { G.flags[l.flag] = 1; save(); i++; return step(); }
    if (l.yokai) {
      const y = YK[l.yokai];
      const isNew = befriend(l.yokai);
      sfx('yokai');
      vb.innerHTML = `<div class="g-vnyk">${y.img ? `<img src="${img('art:' + y.img)}" alt="">` : '<div class="sil">？</div>'}<div><b lang="ja">${esc(y.name)}</b><br>${isNew ? `收录进妖怪图鉴 No.${String(y.no).padStart(3, '0')}` : '已在图鉴中'}<br><small>考点：${esc(y.tag)}</small></div></div><div class="g-vnnext">▼</div>`;
      vb.onclick = () => { i++; sfx('page'); step(); };
      return;
    }
    if (l.choice) {
      const q = prepare(l.choice);
      vb.innerHTML = `<div class="g-vnq" lang="ja">${rb(q.q)}</div><div class="g-opts vn">${q.o.map((o, k) => `<button class="g-opt" data-k="${k + 1}" lang="ja">${rb(o)}</button>`).join('')}</div><div class="g-qexp" hidden></div>`;
      vb.onclick = null;
      let tried = false;
      vb.querySelectorAll('.g-opt').forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const k = +b.dataset.k, ok = k === q.a;
        if (!tried) { logAnswer(q.point, ok); if (ok) addXp(5); save(); tried = true; }
        if (!ok) { sfx('ng'); b.classList.add('wrong'); b.disabled = true; vb.classList.remove('shake'); void vb.offsetWidth; vb.classList.add('shake'); return; }
        sfx('ok');
        vb.querySelector('.g-opts').classList.add('done');
        vb.querySelectorAll('.g-opt').forEach((x) => { x.disabled = true; x.onclick = null; });
        b.classList.add('right');
        const ex = vb.querySelector('.g-qexp');
        ex.innerHTML = `<div class="g-point">考点：${esc(q.point)}</div><div class="g-exptext">${esc(q.ex)}</div><button class="g-cta" id="g-vc">继续 ›</button>`;
        ex.hidden = false;
        ex.querySelector('#g-vc').onclick = (ev) => { ev.stopPropagation(); i++; step(); };
      });
      return;
    }
    const c = CHARS[l.c] || CHARS.narr;
    vb.innerHTML = `${c.img ? `<img class="g-vnface" src="${img('art:' + c.img)}" alt="">` : ''}${c.name ? `<div class="g-vnname" style="color:${c.color}">${esc(c.name)}</div>` : ''}
      <div class="g-vntext ${l.c === 'narr' ? 'narr' : ''}" lang="ja">${rb(l.ja)}</div>
      <div class="g-vnzhline" lang="zh-CN" ${zhOn ? '' : 'hidden'}>${esc(l.zh)}</div><div class="g-vnnext">▼</div>`;
    vb.onclick = () => { i++; sfx('page'); step(); };
  };
  const end = () => {
    if (!G.stories[state.id]) G.stories[state.id] = Date.now();
    delete G.vnPos[state.id]; save();
    vb.innerHTML = `<div class="g-vnend"><b lang="ja">${esc(S.title)}</b><span>— 完 —</span><button class="g-cta" id="g-vnb">返回地图</button></div>`;
    vb.onclick = null;
    vb.querySelector('#g-vnb').onclick = () => NAV({ v: 'tabi' }, true);
  };
  step();
}

// ---------------- zukan ----------------
function zukan(box, state) {
  if (state.id) {
    const y = YK[state.id], met = G.yokai[y.id];
    box.innerHTML = `<div class="g-ydetail ${met ? '' : 'unk'}"><button class="g-back2">‹</button>
      <div class="g-yno">No.${String(y.no).padStart(3, '0')} ・ ${esc(y.where)} ${'★'.repeat(y.rar)}${'☆'.repeat(3 - y.rar)}</div>
      ${met && y.img ? `<img class="g-yart" src="${img('art:' + y.img)}" alt="">` : '<div class="g-yart sil">？</div>'}
      <div class="g-yname" lang="ja">${met ? esc(y.name) : '？？？'}<small>${met ? esc(y.yomi) : ''}</small></div>
      <div class="g-ytag">考点：${esc(y.tag)}</div>
      ${met ? bi({ ja: y.ja, zh: y.zh }) : `<div class="g-locked">还没遇到。线索：${esc(y.where)}</div>`}
      ${met ? `<div class="muted small">相遇于 ${DAYS[met.day].date[0]}月${DAYS[met.day].date[1]}日</div>` : ''}</div>`;
    wireBi(box);
    box.querySelector('.g-back2').onclick = () => history.back();
    return;
  }
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>妖怪図鑑</b><span>${Object.keys(G.yokai).length} / ${YOKAI.length}</span></div>
    <div class="g-zgrid">${YOKAI.map((y) => {
      const met = G.yokai[y.id];
      return `<button class="g-zc ${met ? '' : 'unk'}" data-id="${y.id}"><div class="g-zimg">${met && y.img ? `<img src="${img('art:' + y.img)}" alt="">` : '<span>？</span>'}</div>
        <div class="g-zno">No.${String(y.no).padStart(3, '0')}</div><div class="g-zn" lang="ja">${met ? esc(y.name) : '？？？'}</div><div class="g-zt">${esc(y.tag)}</div></button>`;
    }).join('')}</div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelectorAll('.g-zc').forEach((b) => b.onclick = () => NAV({ v: 'tabi-zukan', id: b.dataset.id }));
}

// ---------------- record / report ----------------
async function me(box) {
  let st = null; try { st = await practiceStats(); } catch { /* no bank */ }
  const { r, next } = rank();
  const spots = SPOTS.map((s) => G.spots[s.id]?.layer || 0);
  const okuTotal = SPOTS.filter((s) => s.oku).length;
  const weak = Object.entries(G.log).filter(([, v]) => v[0] >= 2).map(([k, v]) => [k, v[1] / v[0], v]).sort((a, b) => a[1] - b[1]);
  const acc = G.answers[0] ? Math.round((G.answers[1] / G.answers[0]) * 100) : 0;
  const bar = (n, d) => `<span class="g-mbar"><i style="width:${d ? Math.round((n / d) * 100) : 0}%"></i></span>`;
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>旅の記録</b><span></span></div>
    <div class="g-mecard"><div class="g-mrank" lang="ja">${esc(r[1])}</div><div class="muted small">${esc(r[2])}</div>
      <div class="g-xpbar"><i style="width:${next ? Math.round(((G.xp - r[0]) / (next[0] - r[0])) * 100) : 100}%"></i></div>
      <div class="g-xp">${G.xp} XP ${next ? `· 下一级「${esc(next[1])}」${next[0]}` : ''}</div></div>
    <div class="g-sect">进度</div>
    <div class="g-stats">
      <div><span>日历</span>${bar(G.day + 1, DAYS.length)}<b>${G.day + 1}/${DAYS.length}</b></div>
      <div><span>地点「表」</span>${bar(spots.filter((x) => x >= 1).length, SPOTS.length)}<b>${spots.filter((x) => x >= 1).length}/${SPOTS.length}</b></div>
      <div><span>地点「里」</span>${bar(spots.filter((x) => x >= 2).length, SPOTS.length)}<b>${spots.filter((x) => x >= 2).length}/${SPOTS.length}</b></div>
      <div><span>地点「奥」</span>${bar(spots.filter((x) => x >= 3).length, okuTotal)}<b>${spots.filter((x) => x >= 3).length}/${okuTotal}</b></div>
      <div><span>妖怪</span>${bar(Object.keys(G.yokai).length, YOKAI.length)}<b>${Object.keys(G.yokai).length}/${YOKAI.length}</b></div>
      <div><span>剧情</span>${bar(Object.keys(G.stories).length, Object.keys(STORY).length)}<b>${Object.keys(G.stories).length}/${Object.keys(STORY).length}</b></div>
    </div>
    <div class="g-sect">答题</div>
    <div class="g-nums"><div><b>${G.answers[0]}</b><span>答题数</span></div><div><b>${acc}%</b><span>正确率</span></div><div><b>${G.best}</b><span>最长连对</span></div></div>
    ${weak.length ? `<div class="g-sect">最需要加强的考点</div><div class="g-weak">${weak.slice(0, 6).map(([k, a, v]) => `<div><span>${esc(k)}</span>${bar(v[1], v[0])}<b class="${a >= 0.8 ? 'good' : a >= 0.5 ? 'mid' : 'bad'}">${Math.round(a * 100)}%</b><small>${v[1]}/${v[0]}</small></div>`).join('')}</div>` : ''}
    ${st ? `<div class="g-sect">日语等级徽章 <small>掌握越多，特效越多</small></div><div class="g-lvrow">${LV_ORDER.map((l) => `<div>${badgeHtml(l, st.lv[l] || 0, st.lv[l] == null)}<small>${st.lv[l] == null ? '未开放' : st.lv[l] + '%'}</small></div>`).join('')}</div>` : ''}
    <div class="g-sect">当前属性 <small>来自当前称号 · 每个称号另加 知+1%</small></div>
    <div class="g-attrs">${Object.entries(bonus()).map(([k, v]) => `<div class="${v ? '' : 'zero'}"><b>${ATTRS[k][0]}</b><span>${v ? esc(ATTRS[k][1](v)) : '—'}</span></div>`).join('')}</div>
    <div class="g-sect">称号 <small>${Object.keys(G.titles).filter((id) => TITLES[id]).length}/${Object.keys(TITLES).length} · 点一下装备</small></div>
    <div class="g-titles">${Object.entries(TITLES).sort((a, b) => !!G.titles[b[0]] - !!G.titles[a[0]]).map(([id, t]) => {
      const got = !!G.titles[id]; const g = goalOf(t, st);
      return `<button class="g-title r-${t.r} ${got ? '' : 'no'} ${G.cur === id ? 'cur' : ''}" data-id="${id}">
        <i class="g-rar">${t.r}</i>${G.cur === id ? '<i class="g-eq">装备中</i>' : ''}
        <b lang="ja">${got ? esc(t.n) : '？？？'}</b>
        <small>${got ? esc(t.d) : '提示：' + esc(t.hint || '')}</small>
        ${!got && g ? `<span class="g-tprog"><i style="width:${Math.round((g[0] / g[1]) * 100)}%"></i></span><small class="g-tnum">${g[0]}/${g[1]}${g[3] != null ? ` · 正确率 ${g[3]}%（需 90%）` : ''}</small>` : ''}
        ${!got && t.set ? `<small class="g-tnum">${t.set.filter((x) => G.titles[x]).length}/${t.set.length}</small>` : ''}
        <div class="g-tb">${bonusChips(t.b)}</div></button>`;
    }).join('')}</div>
    <div class="g-sect">设置</div>
    <div class="g-sets">
      <label><input type="checkbox" id="g-furi" ${G.set.furi ? 'checked' : ''}> 显示假名注音</label>
      <label><input type="checkbox" id="g-snd" ${G.set.sound ? 'checked' : ''}> 音效</label>
      <button id="g-credits">照片与图片出处</button>
      <button id="g-reset" class="danger">重新开始（清空游戏进度）</button>
    </div><div id="g-crlist"></div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelectorAll('.g-title').forEach((b) => b.onclick = () => { if (!G.titles[b.dataset.id]) return; G.cur = b.dataset.id; save(); sfx('tap'); me(box); });
  box.querySelector('#g-furi').onchange = (e) => { G.set.furi = e.target.checked; save(); applyFuri(); };
  box.querySelector('#g-snd').onchange = (e) => { G.set.sound = e.target.checked; save(); sfx('tap'); };
  box.querySelector('#g-reset').onclick = () => { if (confirm('真的要清空旅行进度吗？（题库做题记录不受影响）')) { G = fresh(); save(); NAV({ v: 'tabi' }, true); } };
  box.querySelector('#g-credits').onclick = () => {
    box.querySelector('#g-crlist').innerHTML = `<div class="g-crs">${Object.entries(CREDITS).map(([, c]) => `<div><a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.title)}</a><br><small>${esc(c.author)} · ${esc(c.license)}</small></div>`).join('')}
      <div><small>人物与妖怪插画：AI 生成（Animagine XL 4.0）</small></div></div>`;
  };
}

function applyFuri() { document.documentElement.classList.toggle('nofuri', !G.set.furi); }
applyFuri();
// with furigana hidden, tapping a word reveals it briefly
document.addEventListener('click', (e) => {
  const r = e.target.closest?.('.nofuri ruby');
  if (r) { r.classList.add('peek'); setTimeout(() => r.classList.remove('peek'), 1600); }
});

// ================= 妖怪の旅 (send yokai friends travelling; they write postcards home) =================
const HOUR = 3600e3;
const TRV = Object.fromEntries(TRAVELERS.map((t) => [t.id, t]));
const DST = Object.fromEntries(DESTS.map((d) => [d.id, d]));
const ITM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
function T() {
  return (G.tabi ||= { cuke: 20, bag: { onigiri: 2 }, unlocked: ['midori'], trav: {}, mail: [], sv: {}, trips: 0, rain: 0, seen: {}, last: [] });
}
export function addCuke(n) { T().cuke += n; }
const cardsOf = (id) => Object.keys(CARDS[id] || {});
const rareCount = () => T().mail.filter((m) => m.type === 'card' && m.rare && m.t <= Date.now()).length;
const cardCount = () => new Set(T().mail.filter((m) => m.type === 'card' && m.t <= Date.now()).map((m) => m.trav + ':' + m.dest)).size;
const maxAway = () => (T().unlocked.length >= 3 ? 2 : 1);
const awayN = () => Object.values(T().trav).filter((s) => s.away).length;
const visibleMail = () => T().mail.map((m, i) => ({ ...m, i })).filter((m) => m.t <= Date.now());
export const unreadMail = () => { tick(); return visibleMail().filter((m) => !m.read).length; };

function unlockState(tr) {
  const t = T(), u = tr.unlock || {};
  const parts = [];
  if (tr.yokai) parts.push([`在浅草和${tr.name}交朋友`, G.yokai[tr.yokai] ? 1 : 0, 1]);
  if (u.trips) parts.push(['旅行次数', t.trips, u.trips]);
  if (u.streak) { let best = 0; try { best = meta().streak.best; } catch { /* */ } parts.push(['最长连续打卡', best, u.streak]); }
  if (u.cards) parts.push(['收集明信片', cardCount(), u.cards]);
  if (u.rain) parts.push(['去过下雨的地方', Math.min(t.rain, 1), 1]);
  if (u.tierN5) parts.push(['N5 徽章到「彩虹光环」', Math.min(G.tiers?.N5 || 0, 3), 3]);
  if (u.rare) parts.push(['稀有明信片', rareCount(), u.rare]);
  const ready = parts.every(([, v, n]) => v >= n) && cardsOf(tr.id).length >= 8;
  return { parts, ready };
}
function checkInvites(at) {
  const t = T();
  for (const tr of TRAVELERS) {
    if (t.unlocked.includes(tr.id) || t.mail.some((m) => m.type === 'invite' && m.trav === tr.id)) continue;
    if (unlockState(tr).ready) { t.mail.push({ type: 'invite', trav: tr.id, t: at, read: 0 }); break; } // one at a time
  }
}
function tick() {
  const t = T(), now = Date.now();
  let changed = false;
  for (const [id, s] of Object.entries(t.trav)) {
    if (!s.away || now < s.back) continue;
    s.away = false; t.trips++; changed = true;
    t.sv[s.sv] = (t.sv[s.sv] || 0) + 1;
    t.mail.push({ type: 'back', trav: id, sv: s.sv, t: s.back, read: 0 });
    checkInvites(s.back);
  }
  if (changed) save();
}
function pickDest(trav, { region, kasa, ekiben, camera }) {
  const t = T();
  let c = DESTS.filter((d) => CARDS[trav]?.[d.id]);
  if (region) { const r = c.filter((d) => d.r === region); if (r.length) c = r; }
  if (camera) { const u = c.filter((d) => !t.seen[trav + ':' + d.id] && !t.mail.some((m) => m.type === 'card' && m.trav === trav && m.dest === d.id)); if (u.length) c = u; }
  const fresh = c.filter((d) => !t.last.includes(d.id)); if (fresh.length) c = fresh;
  const likes = TRV[trav].likes;
  const w = c.map((d) => {
    let x = 1 + 2 * d.tags.filter((g) => likes.includes(g)).length;
    if (kasa) x *= d.tags.includes('rain') ? 5 : 0.4;
    const far = REGIONS[d.r].far;
    x *= ekiben ? [0.5, 1, 2.2][far] : [1.7, 1, 0.45][far];
    return x;
  });
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < c.length; i++) { r -= w[i]; if (r <= 0) return c[i]; }
  return c[c.length - 1];
}
function depart(trav, items, region) {
  const t = T(), now = Date.now();
  const has = (k) => items.includes(k);
  for (const k of items) t.bag[k]--;
  let hours = 3 + Math.random() * 5;
  if (has('ekiben')) hours += 5 + Math.random() * 6;
  if (has('seishun')) hours += 3 + Math.random() * 3;
  const n = has('seishun') ? 2 : 1;
  const dests = [];
  for (let k = 0; k < n; k++) {
    const d = pickDest(trav, { region: has('chizu') ? region : null, kasa: has('kasa'), ekiben: has('ekiben'), camera: has('camera') && k === 0 });
    dests.push(d); t.last = [d.id, ...t.last].slice(0, 4);
    const rain = d.tags.includes('rain') && (has('kasa') || Math.random() < 0.4);
    if (rain) t.rain++;
    const rare = !!ART[trav + ':' + d.id] && Math.random() < (has('omamori') ? 0.14 : 0.07);
    t.mail.push({ type: 'card', trav, dest: d.id, rain, rare, t: now + hours * HOUR * (0.25 + 0.55 * (k + Math.random() * 0.5) / n), read: 0 });
  }
  // a befriended yokai who is not away may drop by while the house is quiet
  const visitors = NOTES.filter((x) => G.yokai[x.y] && !Object.entries(t.trav).some(([id, s]) => s.away && TRV[id].yokai === x.y) && TRV[trav].yokai !== x.y);
  if (visitors.length && Math.random() < 0.6) {
    const v = visitors[Math.floor(Math.random() * visitors.length)];
    t.mail.push({ type: 'note', y: v.y, ja: v.ja, zh: v.zh, t: now + hours * HOUR * (0.2 + Math.random() * 0.6), read: 0 });
  }
  t.trav[trav] = { away: true, leave: now, back: now + hours * HOUR, dests: dests.map((d) => d.id), sv: dests[0].id };
  save();
}
const travFace = (id, cls = '') => { const tr = TRV[id]; return tr?.img ? `<img class="tb-face ${cls}" src="${img('art:' + tr.img)}" alt="">` : `<i class="tb-face sil ${cls}">？</i>`; };
const yokaiFace = (y) => { const k = YK[y]; return k?.img ? `<img class="tb-face" src="${img('art:' + k.img)}" alt="">` : '<i class="tb-face sil">？</i>'; };
const hoursLeft = (ms) => { const h = ms / HOUR; return h < 1 ? '不到 1 小时' : `大约 ${Math.round(h)} 小时`; };
const mailTitle = (m) => m.type === 'card' ? `${TRV[m.trav].name}的明信片 · ${DST[m.dest].n}` : m.type === 'back' ? `${TRV[m.trav].name}回来了！` : m.type === 'invite' ? `一封邀请信 · ${TRV[m.trav].name}` : `${YK[m.y]?.name || '？'}留了一张纸条`;
const mailIcon = (m) => ({ card: '🏞️', back: '🎁', invite: '✉️', note: '📝' })[m.type];

// ---- main screen
function trip(box) {
  tick();
  const t = T(), now = Date.now();
  const mail = visibleMail().reverse();
  const unread = mail.filter((m) => !m.read);
  const nextLocked = TRAVELERS.find((tr) => !t.unlocked.includes(tr.id));
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>妖怪の旅</b><span class="tb-cuke">🥒 ${t.cuke}</span></div>
    <div class="tb-travs">${TRAVELERS.map((tr) => {
      if (!t.unlocked.includes(tr.id)) {
        if (tr !== nextLocked) return '';
        const st = unlockState(tr);
        return `<div class="tb-trav locked">${travFace(tr.id, 'sil')}<div class="tb-tinfo"><b>？？？</b><small>还有新的旅伴在等你……</small>
          <div class="tb-cond">${st.parts.map(([k, v, n]) => `<span class="${v >= n ? 'ok' : ''}">${v >= n ? '✓' : '·'} ${esc(k)}${n > 1 ? ` ${Math.min(v, n)}/${n}` : ''}</span>`).join('')}</div></div></div>`;
      }
      const s = t.trav[tr.id];
      if (s?.away) {
        const got = t.mail.filter((m) => m.type === 'card' && m.trav === tr.id && m.t >= s.leave && m.t <= now);
        const pct = Math.min(100, Math.round(((now - s.leave) / (s.back - s.leave)) * 100));
        return `<div class="tb-trav away">${travFace(tr.id)}<div class="tb-tinfo"><b lang="ja">${esc(tr.name)}</b><small>旅行中 · ${hoursLeft(s.back - now)}后回来</small>
          <span class="tb-prog"><i style="width:${pct}%"></i></span><small lang="ja">${got.length ? '現在地：' + esc(DST[got[got.length - 1].dest].n) : 'どこに{行|い}ったかな？'.replace(/\{([^|]+)\|([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>')}</small></div></div>`;
      }
      const full = awayN() >= maxAway();
      return `<div class="tb-trav">${travFace(tr.id)}<div class="tb-tinfo"><b lang="ja">${esc(tr.name)}</b><small>在家 · 喜欢：${esc(tr.zh)}</small>
        <button class="g-cta tb-go" data-id="${tr.id}" ${full ? 'disabled' : ''}>${full ? '出发位已满' : '🎒 准备出发'}</button></div></div>`;
    }).join('')}</div>
    <div class="g-sect">📮 信箱 ${unread.length ? `<small class="tb-new">${unread.length} 封新的</small>` : ''}</div>
    <div class="tb-mail">${mail.length ? mail.slice(0, 30).map((m) => `<button class="tb-m ${m.read ? '' : 'new'}" data-i="${m.i}"><span>${mailIcon(m)}</span><b>${esc(mailTitle(m))}</b>${m.rare ? '<i class="tb-sr">SR</i>' : ''}${m.rain ? '<i>☔</i>' : ''}</button>`).join('') : '<div class="muted small tb-empty">还没有信。让旅伴出发去旅行吧！</div>'}</div>
    <div class="g-row">
      <button class="g-tile" id="tb-shop"><span>🛒</span>浅草の店<small>用 🥒 买旅行用品</small></button>
      <button class="g-tile" id="tb-album"><span>🖼️</span>アルバム<small>明信片 ${cardCount()} · 土产 ${Object.keys(t.sv).length}</small></button>
    </div>
    <div class="tb-help muted small">🥒 怎么赚：练习答对 1 题 +1，每日一练 +10，读明信片答对 +3。<br>旅行按真实时间进行，大约 3–20 小时。${maxAway() > 1 ? '现在可以同时派 2 位出门。' : '旅伴满 3 位后可以同时派 2 位出门。'}</div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelectorAll('.tb-go').forEach((b) => b.onclick = () => { sfx('tap'); NAV({ v: 'tabi-pack', id: b.dataset.id }); });
  box.querySelectorAll('.tb-m').forEach((b) => b.onclick = () => { sfx('page'); NAV({ v: 'tabi-mail', i: +b.dataset.i }); });
  box.querySelector('#tb-shop').onclick = () => NAV({ v: 'tabi-shop' });
  box.querySelector('#tb-album').onclick = () => NAV({ v: 'tabi-album' });
}

// ---- packing
function pack(box, state) {
  const t = T(), tr = TRV[state.id];
  const sel = new Set(t.bag.onigiri > 0 ? ['onigiri'] : []);
  let region = null;
  const draw = () => {
    const owned = ITEMS.filter((i) => (t.bag[i.id] || 0) > 0);
    box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>行李</b><span class="tb-cuke">🥒 ${t.cuke}</span></div>
      <div class="tb-packhead">${travFace(tr.id, 'big')}<div><b lang="ja">${esc(tr.name)}</b><small>喜欢：${esc(tr.zh)}</small></div></div>
      ${t.bag.onigiri > 0 ? '' : '<div class="tb-warn">没有おにぎり就出不了门。先去小店买一个吧（5 🥒）。</div>'}
      <div class="g-sect">放进背包 <small>每样一次用一个</small></div>
      <div class="tb-items">${owned.length ? owned.map((i) => `<button class="tb-item ${sel.has(i.id) ? 'on' : ''} ${i.need ? 'need' : ''}" data-id="${i.id}"><span>${i.e}</span><b lang="ja"><ruby>${esc(i.n)}<rt>${i.n === i.y ? '' : esc(i.y)}</rt></ruby></b><small>×${t.bag[i.id]}</small><em>${esc(i.zh)}</em></button>`).join('') : '<div class="muted small">背包是空的。</div>'}</div>
      ${sel.has('chizu') ? `<div class="g-sect">去哪个地区？</div><div class="tb-regions">${Object.entries(REGIONS).map(([k, r]) => `<button class="${region === k ? 'on' : ''}" data-r="${k}" style="--rc:${r.c}" lang="ja">${esc(r.n)}</button>`).join('')}</div>` : ''}
      <button class="g-cta tb-depart" ${sel.has('onigiri') && (!sel.has('chizu') || region) ? '' : 'disabled'}>いってらっしゃい！</button>
      <button class="tb-toshop">🛒 去小店</button>`;
    box.querySelector('.g-back2').onclick = () => history.back();
    box.querySelector('.tb-toshop').onclick = () => NAV({ v: 'tabi-shop' });
    box.querySelectorAll('.tb-item').forEach((b) => b.onclick = () => {
      const id = b.dataset.id; if (ITM[id].need) return;
      sel.has(id) ? sel.delete(id) : sel.add(id); sfx('tap'); draw();
    });
    box.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { region = b.dataset.r; sfx('tap'); draw(); });
    box.querySelector('.tb-depart').onclick = () => {
      depart(tr.id, [...sel], region); sfx('day');
      box.innerHTML = `<div class="tb-bye">${travFace(tr.id, 'big wave')}<b lang="ja">いってきます！</b><small>${esc(tr.name)}出发了。旅途中会寄明信片回来。</small></div>`;
      setTimeout(() => NAV({ v: 'tabi-trip' }, true), 1600);
    };
  };
  draw();
}

// ---- shop
function shop(box) {
  const t = T();
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b lang="ja">浅草の店</b><span class="tb-cuke">🥒 ${t.cuke}</span></div>
    <div class="tb-shopk">${travFace('midori')}<div lang="ja">いらっしゃいませ！ <small>（欢迎光临！商品名都是日语单词，一起记住吧）</small></div></div>
    <div class="tb-shop">${ITEMS.map((i) => `<div class="tb-si"><span>${i.e}</span><div><b lang="ja"><ruby>${esc(i.n)}<rt>${i.n === i.y ? '' : esc(i.y)}</rt></ruby></b><small>${esc(i.zh)}</small><em>持有 ${t.bag[i.id] || 0}</em></div>
      <button data-id="${i.id}" ${t.cuke >= i.price ? '' : 'disabled'}>🥒 ${i.price}</button></div>`).join('')}</div>`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelectorAll('.tb-si button').forEach((b) => b.onclick = () => {
    const i = ITM[b.dataset.id]; if (t.cuke < i.price) return;
    t.cuke -= i.price; t.bag[i.id] = (t.bag[i.id] || 0) + 1; save(); sfx('ok');
    toast(`买了 ${i.e} <span lang="ja">${esc(i.n)}</span>`); shop(box);
  });
}

// ---- one piece of mail
function postcardFront(m, k) {
  const d = DST[m.dest], ph = PHOTOS[m.dest], art = m.rare && ART[m.trav + ':' + m.dest];
  const tilt = ((k * 37) % 17) - 8, pos = ['br', 'bl', 'br2'][k % 3];
  const bg = art ? `style="background-image:url('game/img/tabi/art/${art}.webp')"` : ph ? `style="background-image:url('game/img/tabi/${m.dest}.webp')"` : `style="--rc:${REGIONS[d.r].c}"`;
  return `<div class="pc-front ${ph || art ? 'photo' : 'ph'} ${m.rain ? 'rain' : ''} ${m.rare ? 'rare' : ''}" ${bg}>
    ${ph || art ? '' : `<div class="pc-emoji">${d.e}</div>`}
    <div class="pc-place" lang="ja"><b>${esc(d.n)}</b><small>${esc(REGIONS[d.r].n)}</small></div>
    ${art ? '' : `<div class="pc-sticker ${pos}" style="--tilt:${tilt}deg">${travFace(m.trav)}</div>`}
    <div class="pc-stamp">${d.e}<small>${new Date(m.t).getMonth() + 1}/${new Date(m.t).getDate()}</small></div>
    ${m.rare ? '<i class="pc-sr">SR</i>' : ''}${m.rain ? '<i class="pc-rainic">☔</i>' : ''}</div>
    ${ph && !art ? `<div class="pc-credit">Photo: ${esc(ph.author)} · <a href="${esc(ph.source)}" target="_blank" rel="noopener">${esc(ph.license)}</a></div>` : ''}`;
}
function mailView(box, state) {
  tick();
  const t = T(), m = t.mail[state.i];
  if (!m || m.t > Date.now()) return NAV({ v: 'tabi-trip' }, true);
  const first = !m.read;
  m.read = 1;
  let body = '';
  if (m.type === 'card') {
    t.seen[m.trav + ':' + m.dest] = 1;
    const c = CARDS[m.trav][m.dest];
    body = `${postcardFront(m, state.i)}
      <div class="pc-back"><div class="pc-from">${travFace(m.trav)}<b lang="ja">${esc(TRV[m.trav].name)}より</b></div>${bi(c)}</div>
      <div class="g-sect">读一读 <small>答对 +3 🥒</small></div>
      <div class="g-qcard"><div class="g-qtext" lang="ja">${rb(c.q.q)}</div>
        <div class="g-opts">${shuffle(c.q.o.map((o, k) => [o, k + 1])).map(([o, k]) => `<button class="g-opt" data-k="${k}" lang="ja">${rb(o)}</button>`).join('')}</div>
        <div class="g-qexp" hidden></div></div>`;
  } else if (m.type === 'back') {
    const sv = DST[m.sv].sv;
    body = `<div class="tb-back">${travFace(m.trav, 'big')}${bi({ ja: TRV[m.trav].home })}
      <div class="tb-svcard"><span>${sv.e}</span><b lang="ja"><ruby>${esc(sv.n)}<rt>${sv.n === sv.y ? '' : esc(sv.y)}</rt></ruby></b><small>${esc(DST[m.sv].n)} の おみやげ</small><em>${esc(sv.zh)}</em></div>
      <small class="muted">已经放进「アルバム」的土产架上了。</small></div>`;
  } else if (m.type === 'invite') {
    const tr = TRV[m.trav];
    if (!t.unlocked.includes(tr.id)) { t.unlocked.push(tr.id); setTimeout(() => { sfx('yokai'); toast(`<b>新的旅伴！</b><br><span lang="ja">${esc(tr.name)}</span> 可以去旅行了`, 'big'); }, 600); }
    body = `<div class="tb-letter">${travFace(tr.id, 'big')}${bi(tr.invite)}<div class="tb-newmate">✨ ${esc(tr.name)}成为了旅伴！<br><small>喜欢：${esc(tr.zh)}</small></div></div>`;
  } else {
    body = `<div class="tb-note">${yokaiFace(m.y)}${bi({ ja: m.ja, zh: m.zh })}<small class="muted">—— ${esc(YK[m.y]?.name || '')}</small></div>`;
  }
  save();
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>${mailIcon(m)} ${esc(mailTitle(m))}</b><span></span></div><div class="tb-mailv ${first ? 'enter' : ''}">${body}</div>`;
  wireBi(box);
  box.querySelector('.g-back2').onclick = () => history.back();
  if (m.type === 'card') {
    const c = CARDS[m.trav][m.dest];
    box.querySelectorAll('.g-opt').forEach((b) => b.onclick = () => {
      const opts = box.querySelector('.g-opts'); if (opts.classList.contains('done')) return; opts.classList.add('done');
      const k = +b.dataset.k, ok = k === c.q.a;
      sfx(ok ? 'ok' : 'ng');
      box.querySelectorAll('.g-opt').forEach((x) => { const n = +x.dataset.k; if (n === c.q.a) x.classList.add('right'); else if (n === k) x.classList.add('wrong'); });
      const ex = box.querySelector('.g-qexp');
      const paid = !m.quiz && ok;
      if (!m.quiz) m.quiz = ok ? 1 : 2;
      if (paid) addCuke(3);
      if (ok) addXp(3);
      save();
      ex.innerHTML = `<div class="g-res ${ok ? 'ok' : 'ng'}">${ok ? `◎ 正解！${paid ? ' 🥒+3' : ''}` : '✗ 再读一遍明信片看看～'}</div>`; ex.hidden = false;
    });
  }
}

// ---- album: postcards by region, souvenir shelf
function album(box) {
  tick();
  const t = T(), now = Date.now();
  const got = {};
  t.mail.forEach((m, i) => { if (m.type === 'card' && m.t <= now) { const k = m.trav + ':' + m.dest; if (!got[k] || m.rare) got[k] = i; } });
  const travs = TRAVELERS.filter((tr) => t.unlocked.includes(tr.id));
  const svs = DESTS.filter((d) => t.sv[d.id]);
  box.innerHTML = `<div class="g-phead"><button class="g-back2">‹</button><b>アルバム</b><span class="tb-cuke">${Object.keys(got).length} 张</span></div>
    <div class="g-sect">土产架 <small>${svs.length}/${DESTS.length} · 点一下看单词</small></div>
    <div class="tb-shelf">${DESTS.map((d) => t.sv[d.id] ? `<button class="tb-sv" data-d="${d.id}"><span>${d.sv.e}</span>${t.sv[d.id] > 1 ? `<i>×${t.sv[d.id]}</i>` : ''}</button>` : '<div class="tb-sv empty"></div>').join('')}</div>
    <div id="tb-svinfo"></div>
    ${Object.entries(REGIONS).map(([rk, r]) => `<div class="g-sect" lang="ja"><i class="tb-rdot" style="background:${r.c}"></i>${esc(r.n)}</div>
      <div class="tb-alb">${DESTS.filter((d) => d.r === rk).map((d) => `<div class="tb-ad"><span class="tb-adn" lang="ja">${d.e} ${esc(d.n)}</span><div>${travs.map((tr) => {
        const k = tr.id + ':' + d.id;
        if (!CARDS[tr.id]?.[d.id]) return '';
        return got[k] != null ? `<button class="tb-ac ${t.mail[got[k]].rare ? 'rare' : ''}" data-i="${got[k]}">${travFace(tr.id)}</button>` : '<span class="tb-ac empty">？</span>';
      }).join('')}</div></div>`).join('')}</div>`).join('')}`;
  box.querySelector('.g-back2').onclick = () => history.back();
  box.querySelectorAll('.tb-ac[data-i]').forEach((b) => b.onclick = () => NAV({ v: 'tabi-mail', i: +b.dataset.i }));
  box.querySelectorAll('.tb-sv[data-d]').forEach((b) => b.onclick = () => {
    const d = DST[b.dataset.d], sv = d.sv; sfx('tap');
    box.querySelector('#tb-svinfo').innerHTML = `<div class="tb-svcard"><span>${sv.e}</span><b lang="ja"><ruby>${esc(sv.n)}<rt>${sv.n === sv.y ? '' : esc(sv.y)}</rt></ruby></b><small lang="ja">${esc(d.n)}</small><em>${esc(sv.zh)}</em></div>`;
  });
}
