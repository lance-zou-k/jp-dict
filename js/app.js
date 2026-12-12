import { Builtin } from './builtin.js';
import { norm, isRomaji, romaji2hira, deinflect } from './kana.js';
import * as store from './store.js';
import * as quiz from './quiz.js';
import * as game from './game.js';
import * as listen from './listen.js';
import { speak } from './tts.js';
import { getSync, saveSync, syncNow } from './sync.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const B = new Builtin();
const SETTINGS_KEY = 'jpdict.settings';
const APP_VERSION = '2026-12-08 · 17';
const settings = Object.assign({ zhOpen: false, theme: 'auto' }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
const DATA_CACHE = 'jpdict-data-v1';

const input = $('#q');
let builtinReady = false;
let current = { v: 'search', q: '' };

// ---------------- small storage helpers ----------------
const getList = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const setList = (k, v) => localStorage.setItem(k, JSON.stringify(v));
function addHistory(w, id) {
  const h = getList('jpdict.history').filter((x) => x.w !== w);
  h.unshift({ w, id, t: Date.now() });
  setList('jpdict.history', h.slice(0, 500));
}
const isStarred = (w) => getList('jpdict.stars').some((x) => x.w === w);
function toggleStar(w, id, r) {
  let s = getList('jpdict.stars');
  if (s.some((x) => x.w === w)) s = s.filter((x) => x.w !== w);
  else s.unshift({ w, id, r, t: Date.now() });
  setList('jpdict.stars', s);
  return s.some((x) => x.w === w);
}

// ---------------- dictionaries ----------------
async function enabledDicts() {
  const out = [];
  for (const m of store.loadMetas()) {
    if (!m.enabled) continue;
    try { out.push(await store.openDict(m)); } catch (e) { console.warn('dict failed', m.title, e); }
  }
  return out;
}

// ---------------- routing ----------------
function navigate(state, replace = false) {
  if (replace) history.replaceState(state, '');
  else history.pushState(state, '');
  render(state);
}
window.addEventListener('popstate', (e) => render(e.state || { v: 'search', q: '' }));

function showView(v) {
  const vv = v.startsWith('tabi') ? 'tabi' : v === 'listen' ? 'practice' : v;
  document.querySelectorAll('.view').forEach((el) => { el.hidden = el.id !== 'view-' + vv; });
  document.body.classList.toggle('in-tabi', vv === 'tabi');
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === v || (v === 'entry' && b.dataset.v === 'search') || ((v === 'practice' || v === 'listen') && b.dataset.v === 'quiz') || (v.startsWith('tabi') && b.dataset.v === 'tabi')));
  hideSelBtn();
  if (typeof hideTapPop === 'function') hideTapPop();
}

async function render(state) {
  current = state;
  if (state.v === 'search') {
    showView('search');
    if (input.value !== (state.q || '')) input.value = state.q || '';
    doSearch(state.q || '');
  } else if (state.v === 'entry') {
    showView('entry');
    await renderEntry(state.w, state.id, state.trail || []);
  } else if (state.v === 'history') { showView('history'); renderHistory(); }
  else if (state.v === 'words') { showView('words'); renderWords(); }
  else if (state.v === 'dicts') { showView('dicts'); renderDicts(); }
  else if (state.v === 'quiz') { showView('quiz'); await quiz.renderHome($('#quiz-home'), { navigate }); }
  else if (state.v.startsWith('tabi')) { showView(state.v); await game.render($('#tabi'), state, { navigate }); }
  else if (state.v === 'practice') { showView('practice'); await quiz.renderPractice($('#practice'), state, { navigate }); }
  else if (state.v === 'listen') { showView('practice'); await listen.renderListen($('#practice'), state, { navigate }); }
  window.scrollTo(0, state.scroll || 0);
}

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  const v = b.dataset.v;
  if (v === 'search') { navigate({ v: 'search', q: input.value }); input.focus(); }
  else navigate({ v });
}));

// ---------------- search ----------------
let searchTimer = 0;
input.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const st = { v: 'search', q: input.value };
    if (current.v === 'search') navigate(st, true); else navigate(st);
  }, 120);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    input.blur();
    const first = $('#results li[data-w]');
    if (first) first.click();
  }
});
$('#clear').addEventListener('click', () => { input.value = ''; navigate({ v: 'search', q: '' }, current.v === 'search'); input.focus(); });

let searchSeq = 0;
async function collect(raw) {
  const q = raw.trim();
  const keys = [];
  if (isRomaji(q)) keys.push(romaji2hira(q));
  keys.push(norm(q));
  const dicts = await enabledDicts();
  const rows = [];
  const seenB = new Set();
  const seenM = new Set();
  const builtinWords = new Set();
  const addB = (id, note) => {
    if (seenB.has(id)) return;
    seenB.add(id);
    const h = B.head(id);
    builtinWords.add(norm(h.w));
    rows.push({ w: h.w, id, r: h.r, note, src: 'b' });
  };
  const addM = (n, display, title, note) => {
    if (builtinWords.has(n)) return;
    const k = n + '|' + display;
    const ex = rows.find((r) => r.mk === k);
    if (ex) { if (!ex.titles.includes(title)) ex.titles.push(title); return; }
    if (seenM.has(k)) return;
    seenM.add(k);
    // Yomitan heads read "目を通す【めをとおす】": look the entry up by the word, show the reading apart
    const m = display.match(/^(.+?)【(.+)】$/);
    rows.push({ w: m ? m[1] : display, r: m ? m[2] : undefined, mk: k, titles: [title], note, src: 'm' });
  };
  for (const k of keys) {
    if (builtinReady) B.exact(k).forEach((id) => addB(id));
    for (const d of dicts) d.exact(k).forEach((i) => addM(k, d.keyOf(i), d.meta.title));
  }
  for (const k of keys) {
    for (const [base, { labels, type }] of deinflect(k)) {
      const note = `「${q}」的原形` + (labels.length ? `（${labels.join('・')}）` : '');
      const nb = norm(base);
      if (builtinReady) B.exact(nb).forEach((id) => { if (!type || B.kinds[id].includes(type)) addB(id, note); });
      // MDX entries carry no part of speech: only trust verb/adjective-looking bases
      const looks = !type || (type === 'v' ? /[うくぐすつぬぶむる]$/.test(nb) : /い$/.test(nb));
      if (looks && nb.length >= 2 && !labels.includes('连用形・名词')) for (const d of dicts) d.exact(nb).forEach((i) => addM(nb, d.keyOf(i), d.meta.title, note));
    }
  }
  // a phrase or compound no dictionary has as one word: split it into the longest words it does have
  if (builtinReady && !rows.length) {
    const parts = segment(keys[keys.length - 1]);
    if (parts.filter((x) => x.ids.length).length >= 2) {
      rows.push({ split: parts.map((x) => x.s) });
      for (const x of parts) if (x.ids.length && !/^[ぁ-ゖ]$/.test(x.s)) addB(x.ids[0], `「${q}」的一部分：${x.s}${x.note ? `（${x.note}）` : ''}`);
    }
  }
  for (const k of keys) {
    if (builtinReady) B.prefix(k, 40).forEach((id) => addB(id));
    for (const d of dicts) d.prefix(k, 15).forEach((nk) => d.exact(nk).slice(0, 2).forEach((i) => addM(nk, d.keyOf(i), d.meta.title)));
  }
  return rows.slice(0, 80);
}

// Greedy longest match: at each position take the longest stretch that is a builtin word,
// directly or after deinflection (順番に抜け出した → 順番・に・抜け出した).
function lookupPiece(t) {
  const ids = B.exact(t);
  if (ids.length) return { ids };
  for (const [base, { labels, type }] of deinflect(t)) {
    const hit = B.exact(norm(base)).filter((id) => !type || B.kinds[id].includes(type));
    if (hit.length) return { ids: hit, note: `${base}${labels.length ? '・' + labels.join('・') : ''}` };
  }
  return null;
}
function segment(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    let got = null;
    for (let n = Math.min(12, text.length - i); n >= 1; n--) {
      const t = text.slice(i, i + n);
      const hit = lookupPiece(t);
      if (hit) { got = { s: t, ...hit }; break; }
    }
    if (!got) got = { s: text[i], ids: [] };
    const last = out[out.length - 1];
    if (!got.ids.length && last && !last.ids.length) last.s += got.s; else out.push(got);
    i += got.s.length;
  }
  return out;
}

async function doSearch(raw) {
  const seq = ++searchSeq;
  const ul = $('#results');
  if (!raw.trim()) {
    ul.innerHTML = '';
    $('#search-home').hidden = false;
    return;
  }
  $('#search-home').hidden = true;
  const rows = await collect(raw);
  if (seq !== searchSeq) return;
  if (!rows.length) {
    ul.innerHTML = `<li class="empty">没有找到「${esc(raw)}」</li>`;
    return;
  }
  ul.innerHTML = rows.map((r, i) => r.split ? `<li class="split"><span class="muted">拆分</span> <span lang="ja">${r.split.map(esc).join('<i>｜</i>')}</span></li>` : `<li data-i="${i}" data-w="${esc(r.w)}" ${r.id !== undefined ? `data-id="${r.id}"` : ''}>
      <div class="row1"><span class="w" lang="ja">${esc(r.w)}</span>${r.r ? `<span class="r" lang="ja">【${esc(r.r)}】</span>` : ''}
      ${r.titles ? `<span class="tag">${esc(r.titles.join('・'))}</span>` : ''}</div>
      ${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}
      <div class="snip" lang="ja"></div></li>`).join('');
  ul.querySelectorAll('li[data-w]').forEach((li) => li.addEventListener('click', () => {
    history.replaceState({ ...current, scroll: window.scrollY }, '');
    navigate({ v: 'entry', w: li.dataset.w, id: li.dataset.id !== undefined ? +li.dataset.id : undefined });
  }));
  // fill snippets for the first rows
  rows.slice(0, 25).forEach(async (r, i) => {
    if (r.id === undefined) return;
    try {
      const rec = await B.record(r.id);
      if (seq !== searchSeq) return;
      const g = rec.j?.[0]?.s?.[0]?.g || rec.z?.[0]?.s?.[0]?.g || (rec.see ? `→ ${rec.see.join('、')}` : '');
      const el = ul.querySelector(`li[data-i="${i}"] .snip`);
      if (el) el.textContent = g;
    } catch { /* offline and not cached */ }
  });
}

// ---------------- entry ----------------
function blockHtml(b, zh) {
  const senses = b.s.map((s) => `<li>
      ${s.t ? s.t.map((t) => `<span class="stag">${esc(t)}</span>`).join('') : ''}
      <span class="gloss" ${zh ? 'lang="zh-CN"' : 'lang="ja"'}>${esc(s.g)}</span>
      ${s.f && !zh ? s.f.map((w) => ` <a class="chip" data-w="${esc(w)}">→ ${esc(w)}</a>`).join('') : ''}
      ${s.x ? `<ul class="ex">${s.x.map((x) => `<li>${zh ? '' : `<button class="say sm" data-say="${esc(x[0])}">🔊</button>`}<span lang="ja">${esc(x[0])}</span>${x[1] ? `<span class="exr" ${zh ? 'lang="zh-CN"' : 'lang="ja"'}>${esc(x[1])}</span>` : ''}</li>`).join('')}</ul>` : ''}
    </li>`).join('');
  const rel = (label, arr) => (arr ? `<div class="rel"><span>${label}</span>${arr.map((w) => `<a class="chip" lang="ja" data-w="${esc(w)}">${esc(w)}</a>`).join('')}</div>` : '');
  return `<div class="blk">
    ${b.p ? `<span class="pos">${esc(b.p)}</span>` : ''}
    <ol class="senses">${senses}</ol>
    ${zh ? rel('近义', b.sy) + rel('反义', b.an) + rel('相关', b.re) : rel('類義語', b.sy) + rel('対義語', b.an) + rel('関連語', b.re)}
    ${b.e ? `<details class="ety"><summary>${zh ? '词源' : '語源'}</summary><div ${zh ? 'lang="zh-CN"' : 'lang="ja"'}>${b.e.map(esc).join('<br>')}</div></details>` : ''}
  </div>`;
}

async function gatherBuiltin(w, id) {
  if (!builtinReady) return [];
  let ids = id !== undefined ? [id] : B.exact(norm(w)).filter((i) => B.words[i] === w);
  const recs = await Promise.all(ids.map((i) => B.record(i)));
  for (const rec of recs) {
    if (!rec.see) continue;
    for (const t of rec.see) {
      const tid = B.idOfWord(t, norm(t));
      if (tid === undefined || ids.includes(tid)) continue;
      const tr = await B.record(tid);
      if (!rec.j && tr.j) { rec.jFrom = t; rec.j = tr.j; }
      if (!rec.z && tr.z) { rec.zFrom = t; rec.z = tr.z; }
      (rec.r ||= []);
      for (const r of tr.r || []) if (!rec.r.includes(r)) rec.r.push(r);
      if (B.words[tid] && /^[ぁ-ゟー]+$/.test(t) && !rec.r.includes(t) && t !== rec.w) rec.r.push(t);
    }
  }
  return recs;
}

async function gatherMdx(w, readings) {
  const out = [];
  const dicts = await enabledDicts();
  for (const d of dicts) {
    let hits = await d.lookup(norm(w));
    let via = '';
    if (!hits.length) {
      for (const r of readings) {
        hits = await d.lookup(norm(r));
        if (hits.length) { via = r; break; }
      }
    }
    if (hits.length) out.push({ d, hits, via });
  }
  return out;
}

async function renderEntry(w, id, trail = []) {
  const box = $('#entry');
  box.innerHTML = '<div class="loading">加载中…</div>';
  let recs = [];
  let err = '';
  try { recs = await gatherBuiltin(w, id); } catch (e) { err = '内置词典这一页还没下载（没有网络？）。'; }
  const readings = [...new Set(recs.flatMap((r) => r.r || []))];
  const mdx = await gatherMdx(w, readings);
  if (current.v !== 'entry' || current.w !== w) return;
  addHistory(w, id);

  const jaB = recs.filter((r) => r.j);
  const zhB = recs.filter((r) => r.z);
  const mJa = mdx.filter((m) => m.d.meta.lang !== 'zh');
  const mZh = mdx.filter((m) => m.d.meta.lang === 'zh');
  const accents = [...new Set(recs.flatMap((r) => (r.z || []).flatMap((b) => b.a || [])))];
  const zhCount = zhB.length + mZh.length;
  const starred = isStarred(w);

  box.innerHTML = `
    ${trail.length ? `<div class="trail">${trail.map((t, i) => `<a data-back="${trail.length - i}" lang="ja">${esc(t)}</a>`).join('<i>›</i>')}<i>›</i><b lang="ja">${esc(w)}</b></div>` : ''}
    <div class="hw"><h1 lang="ja">${esc(w)}</h1><button class="say" aria-label="朗读" data-say="${esc(readings[0] || w)}">🔊</button>
      <button class="star ${starred ? 'on' : ''}" aria-label="生词本">${starred ? '★' : '☆'}</button></div>
    ${readings.length ? `<div class="reading" lang="ja">${readings.map(esc).join('・')}</div>` : ''}
    ${accents.length ? `<div class="accent" lang="ja">${accents.map(esc).join('　')}</div>` : ''}
    ${err ? `<div class="warn">${err}</div>` : ''}
    <section class="sec-ja">
      ${mJa.map((m, i) => `<div class="src">${esc(m.d.meta.title)}${m.via ? `（读音「${esc(m.via)}」）` : ''}</div><div class="mdx" data-m="ja${i}"></div>`).join('')}
      ${jaB.map((r) => `<div class="src">ウィクショナリー${r.jFrom ? `（「${esc(r.jFrom)}」の項）` : ''}</div>${r.j.map((b) => blockHtml(b, false)).join('')}`).join('')}
      ${!jaB.length && !mJa.length ? '<div class="none">没有日文释义</div>' : ''}
    </section>
    <section class="sec-zh">
      <button class="zh-toggle">${settings.zhOpen ? '收起中文释义 ▾' : '显示中文释义 ▸'}<small>${zhCount ? zhCount + ' 个来源' : '无'}</small></button>
      <div class="zh-body" ${settings.zhOpen ? '' : 'hidden'}>
        ${mZh.map((m, i) => `<div class="src">${esc(m.d.meta.title)}${m.via ? `（读音「${esc(m.via)}」）` : ''}</div><div class="mdx" data-m="zh${i}"></div>`).join('')}
        ${zhB.map((r) => `<div class="src">维基词典（中文）${r.zFrom ? `（「${esc(r.zFrom)}」条）` : ''}</div>${r.z.map((b) => blockHtml(b, true)).join('')}`).join('')}
        ${!zhCount ? '<div class="none">没有中文释义</div>' : ''}
      </div>
    </section>
    <div class="taphint">点释义里的任意词可以直接查（连在一起的词会让你选查哪部分）</div>`;
  box.querySelectorAll('button.say').forEach((b) => b.addEventListener('click', () => speak(b.dataset.say)));
  box.querySelectorAll('.trail a[data-back]').forEach((a) => a.addEventListener('click', () => history.go(-a.dataset.back)));

  const fill = (list, tag) => list.map((m, i) => {
    const host = box.querySelector(`.mdx[data-m="${tag}${i}"]`);
    return renderMdx(host, m.d, m.hits.map((h) => h.html).join('<hr class="mdx-sep">')).then(() => host.shadowRoot);
  });
  const shadows = [...fill(mJa, 'ja'), ...fill(mZh, 'zh')];
  // underline every word that has an entry, once the imported dictionaries have rendered
  Promise.all(shadows).then((roots) => markWords([box.querySelector('.sec-ja'), ...roots, box.querySelector('.sec-zh')], w));

  const tog = box.querySelector('.zh-toggle');
  tog.addEventListener('click', () => {
    const body = box.querySelector('.zh-body');
    body.hidden = !body.hidden;
    tog.firstChild.textContent = body.hidden ? '显示中文释义 ▸' : '收起中文释义 ▾';
  });
  box.querySelector('.star').addEventListener('click', (e) => {
    const on = toggleStar(w, id, readings.join('・'));
    e.currentTarget.classList.toggle('on', on);
    e.currentTarget.textContent = on ? '★' : '☆';
  });
  box.querySelectorAll('a.chip[data-w]').forEach((a) => a.addEventListener('click', () => openWord(a.dataset.w)));
}

function openWord(w) {
  const n = norm(w);
  const id = builtinReady ? B.idOfWord(w, n) : undefined;
  history.replaceState({ ...current, scroll: window.scrollY }, '');
  if (id !== undefined || !builtinReady) navigate({ v: 'entry', w, id });
  else lookupText(w);
}

async function lookupText(text) {
  const rows = await collect(text);
  const first = rows[0];
  if (first && !first.split && (norm(first.w) === norm(text) || first.note || rows.length === 1)) navigate({ v: 'entry', w: first.w, id: first.id });
  else { input.value = text; navigate({ v: 'search', q: text }); }
}

// ---------------- MDX html rendering ----------------
async function cssWithUrls(css, d) {
  const re = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g;
  const found = [...css.matchAll(re)].map((m) => m[1]).filter((u) => !/^(data:|https?:|blob:)/.test(u));
  for (const u of new Set(found)) {
    const url = await d.resource(u);
    if (url) css = css.split(u).join(url);
  }
  return css;
}

async function renderMdx(host, d, html) {
  const shadow = host.attachShadow({ mode: 'open' });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,meta,base').forEach((e) => e.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      if (a.name.startsWith('on') || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
    }
  }
  let css = d.css.join('\n');
  for (const link of doc.querySelectorAll('link[href]')) {
    const href = link.getAttribute('href');
    if (/\.css$/i.test(href) && !/^https?:/.test(href) && !d.meta.css.some((c) => href.endsWith(c))) {
      const t = await d.resourceText(href);
      if (t) css += '\n' + t;
    }
    link.remove();
  }
  css = await cssWithUrls(css, d);
  for (const img of doc.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (/^(https?:|data:)/.test(src)) continue;
    const url = await d.resource(src);
    if (url) img.src = url; else img.remove();
  }
  shadow.innerHTML = `<style>:host{display:block;overflow-wrap:anywhere;line-height:1.7} img{max-width:100%;height:auto} ${css} ${TW_CSS}</style>` + doc.body.innerHTML;
  shadow.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^(entry|bword):\/\//i.test(href)) {
      e.preventDefault();
      const w = decodeURIComponent(href.replace(/^\w+:\/\//, '')).replace(/#.*$/, '').trim();
      if (w) openWord(w);
    } else if (/^sound:\/\//i.test(href)) {
      e.preventDefault();
      d.resource(href.replace(/^sound:\/\//i, '')).then((u) => u && new Audio(u).play());
    } else if (href.startsWith('#')) {
      e.preventDefault();
      shadow.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    } else if (href) {
      e.preventDefault();
      if (/^https?:/.test(href)) window.open(href, '_blank', 'noopener');
    }
  });
}

// ---------------- select text to look up ----------------
const selBtn = $('#selbtn');
let selText = '';
function hideSelBtn() { selBtn.hidden = true; }
document.addEventListener('selectionchange', () => {
  if (current.v !== 'entry' && current.v !== 'practice') return hideSelBtn();
  const s = (getSelection()?.toString() || '').trim();
  if (!s || s.length > 30 || s.includes('\n') || s === current.w) return hideSelBtn();
  selText = s;
  selBtn.textContent = `查「${s}」`;
  selBtn.hidden = false;
});
selBtn.addEventListener('click', () => {
  hideSelBtn();
  getSelection()?.removeAllRanges();
  history.replaceState({ ...current, scroll: window.scrollY }, '');
  lookupText(selText);
});

// ---------------- tap a word in a definition to look it up ----------------
// Works inside the built-in entries and inside imported dictionaries (shadow DOM): find the character
// under the finger, then every dictionary word (directly or after deinflection) that covers it.
const JP = /[ぁ-ゖァ-ヺー々一-鿿㐀-䶿豈-﫿]/;
function textNodes(el) {
  const out = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) out.push(n);
  return out;
}
function charAtPoint(el, x, y) {
  const r = document.createRange();
  for (const n of textNodes(el)) {
    for (let i = 0; i < n.data.length; i++) {
      r.setStart(n, i); r.setEnd(n, i + 1);
      for (const b of r.getClientRects()) if (x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1) return { node: n, off: i };
    }
  }
  return null;
}
function blockOf(node, stop) {
  let last = node.parentElement;
  for (let el = node.parentElement; el && el !== stop; el = el.parentElement) {
    if (!/^inline|^ruby|^contents/.test(getComputedStyle(el).display)) return el;
    last = el;
  }
  return stop || last;
}
// ---- mark the words that can be tapped ----
// Greedy longest match over each run of Japanese text; neighbouring words alternate underline colours
// so their boundaries stay visible. Done in small slices so the entry shows at once.
const TW_CSS = `.tw{text-decoration-line:underline;text-decoration-thickness:1.5px;text-underline-offset:3px;text-decoration-color:rgba(43,108,196,.5);text-decoration-skip-ink:none}
.tw.b{text-decoration-color:rgba(214,128,20,.6)}`;
const SKIP_KANA = new Set(['こと', 'もの', 'する', 'ある', 'いる', 'など', 'ない', 'ため', 'よう', 'その', 'この', 'それ', 'これ', 'また', 'なる', 'れる', 'られる', 'から', 'まで', 'より', 'ので', 'のに', 'として', 'という', 'ところ']);
function hasEntry(t, dicts, memo) {
  if (memo.has(t)) return memo.get(t);
  const n = norm(t);
  let ok = (builtinReady && B.exact(n).length > 0) || dicts.some((d) => d.exact(n).length);
  if (!ok && t.length >= 2 && /[ぁ-ゖ]$/.test(t)) {
    for (const [base, { labels, type }] of deinflect(t)) {
      const nb = norm(base);
      if (builtinReady && B.exact(nb).some((i) => !type || !B.kinds[i] || B.kinds[i].includes(type))) { ok = true; break; }
      const looks = !type || (type === 'v' ? /[うくぐすつぬぶむる]$/.test(nb) : /い$/.test(nb));
      if (looks && nb.length >= 2 && !labels.includes('连用形・名词') && dicts.some((d) => d.exact(nb).length)) { ok = true; break; }
    }
  }
  memo.set(t, ok);
  return ok;
}
async function markWords(roots, w) {
  const dicts = await enabledDicts();
  const memo = new Map();
  let budget = performance.now() + 25, total = 0, flip = 0;
  for (const root of roots) {
    if (!root) continue;
    const nodes = [];
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (JP.test(n.data) && !n.parentElement?.closest('a, rt, rp, style, script, button, .src, .tw, .stag, .pos') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    for (let n; (n = tw.nextNode());) nodes.push(n);
    for (const node of nodes) {
      if (current.v !== 'entry' || current.w !== w || total > 20000) return;
      const text = node.data;
      total += text.length;
      const frag = document.createDocumentFragment();
      let i = 0, last = 0, any = false;
      while (i < text.length) {
        if (!JP.test(text[i])) { i++; continue; }
        let end = i + 1;
        while (end < text.length && JP.test(text[end])) end++;
        let len = 0;
        for (let n = Math.min(12, end - i); n >= 1; n--) if (hasEntry(text.slice(i, i + n), dicts, memo)) { len = n; break; }
        if (!len) { i++; continue; }
        const word = text.slice(i, i + len);
        const kanaOnly = /^[ぁ-ゖ]+$/.test(word);
        if (!(kanaOnly && (len < 2 || SKIP_KANA.has(word)))) {
          if (i > last) frag.append(text.slice(last, i));
          const sp = document.createElement('span');
          sp.className = 'tw' + (flip++ % 2 ? ' b' : '');
          sp.textContent = word;
          frag.append(sp);
          last = i + len; any = true;
        }
        i += len;
      }
      if (any) { if (last < text.length) frag.append(text.slice(last)); node.replaceWith(frag); }
      if (performance.now() > budget) { await new Promise((r) => setTimeout(r)); budget = performance.now() + 25; }
    }
  }
}

async function candidatesAt(text, pos) {
  let a = pos, b = pos + 1;
  while (a > 0 && JP.test(text[a - 1])) a--;
  while (b < text.length && JP.test(text[b])) b++;
  const dicts = await enabledDicts();
  const found = new Map();
  const add = (w, id, s, e, note) => {
    const ex = found.get(w);
    if (!ex || e - s > ex.e - ex.s) found.set(w, { w, id, s, e, note });
  };
  for (let s = Math.max(a, pos - 10); s <= pos; s++) {
    for (let e = pos + 1; e <= Math.min(b, s + 16); e++) {
      const t = text.slice(s, e);
      const n = norm(t);
      if (builtinReady) {
        const ids = B.exact(n);
        if (ids.length) { const id = ids.find((i) => B.words[i] === t) ?? ids[0]; add(B.head(id).w, id, s, e, ''); }
      }
      for (const d of dicts) if (d.exact(n).length && !(builtinReady && B.exact(n).length)) add(t, undefined, s, e, '');
      if (t.length < 2) continue;
      for (const [base, { labels, type }] of deinflect(t)) {
        const nb = norm(base);
        const note = `${t} → ${base}${labels.length ? `（${labels.join('・')}）` : ''}`;
        if (builtinReady) {
          // some headwords carry no part of speech: accept those too
          const ids = B.exact(nb).filter((i) => !type || !B.kinds[i] || B.kinds[i].includes(type));
          if (ids.length) { add(B.head(ids[0]).w, ids[0], s, e, note); continue; }
        }
        const looks = !type || (type === 'v' ? /[うくぐすつぬぶむる]$/.test(nb) : /い$/.test(nb));
        if (looks && nb.length >= 2 && !labels.includes('连用形・名词') && dicts.some((d) => d.exact(nb).length)) add(base, undefined, s, e, note);
      }
    }
  }
  let list = [...found.values()];
  // kana right after a kanji belongs to that word (大まか is not 大 + まか); a lone kana only when nothing else covers the spot
  const KANJI = /[々一-鿿㐀-䶿豈-﫿]/, HIRA = /[ぁ-ゖ]/;
  const real = list.filter((c) => !(HIRA.test(text[c.s]) && c.s > 0 && KANJI.test(text[c.s - 1])) && (c.e - c.s > 1 || !HIRA.test(text[c.s])));
  if (real.length) list = real;
  list.sort((x, y) => (y.e - y.s) - (x.e - x.s) || x.s - y.s);
  return list.slice(0, 6);
}
const tapPop = document.createElement('div');
tapPop.className = 'tappop';
tapPop.hidden = true;
document.body.append(tapPop);
function hideTapPop() { tapPop.hidden = true; }
function goWord(c) {
  hideTapPop();
  history.replaceState({ ...current, scroll: window.scrollY }, '');
  navigate({ v: 'entry', w: c.w, id: c.id, trail: [...(current.trail || []), current.w].slice(-12) });
}
async function onTap(e) {
  if (current.v !== 'entry') return;
  const path = e.composedPath();
  if (path.includes(tapPop)) return;
  hideTapPop();
  if (path.some((el) => el instanceof Element && el.matches('a, button, summary, input, .trail, .taphint'))) return;
  const sel = getSelection();
  if (sel && !sel.isCollapsed) return;
  const box = $('#entry');
  const target = path[0] instanceof Element ? path[0] : path[0]?.parentElement;
  if (!target || !path.includes(box)) return;
  const hit = charAtPoint(target, e.clientX, e.clientY);
  if (!hit || !JP.test(hit.node.data[hit.off])) return;
  const root = hit.node.getRootNode();
  const block = blockOf(hit.node, root instanceof ShadowRoot ? null : box) || hit.node.parentElement;
  let text = '', pos = -1;
  for (const n of textNodes(block)) { if (n === hit.node) pos = text.length + hit.off; text += n.data; }
  if (pos < 0) return;
  const list = await candidatesAt(text, pos);
  if (!list.length) return;
  if (list.length === 1) return goWord(list[0]);
  tapPop.innerHTML = `<div class="tp-h" lang="ja">${esc(text.slice(Math.max(0, pos - 8), pos))}<b>${esc(text[pos])}</b>${esc(text.slice(pos + 1, pos + 9))}</div>
    ${list.map((c, i) => `<button data-i="${i}"><span lang="ja">${esc(c.w)}</span>${c.note ? `<small lang="ja">${esc(c.note)}</small>` : ''}</button>`).join('')}`;
  tapPop.querySelectorAll('button').forEach((bt) => bt.addEventListener('click', () => goWord(list[+bt.dataset.i])));
  tapPop.hidden = false;
  const h = tapPop.offsetHeight, vh = innerHeight;
  tapPop.style.top = (e.clientY + 18 + h < vh - 70 ? e.clientY + 18 : Math.max(8, e.clientY - h - 18)) + 'px';
}
document.addEventListener('click', onTap);
window.addEventListener('scroll', hideTapPop, { passive: true });

// ---------------- history & words ----------------
function listHtml(items, empty) {
  if (!items.length) return `<li class="empty">${empty}</li>`;
  return items.map((x) => `<li data-w="${esc(x.w)}" ${x.id !== undefined && x.id !== null ? `data-id="${x.id}"` : ''}>
    <div class="row1"><span class="w" lang="ja">${esc(x.w)}</span>${x.r ? `<span class="r" lang="ja">【${esc(x.r)}】</span>` : ''}
    <span class="time">${new Date(x.t).toLocaleDateString('zh-CN')}</span></div></li>`).join('');
}
function bindList(ul) {
  ul.querySelectorAll('li[data-w]').forEach((li) => li.addEventListener('click', () => {
    history.replaceState({ ...current, scroll: window.scrollY }, '');
    navigate({ v: 'entry', w: li.dataset.w, id: li.dataset.id !== undefined ? +li.dataset.id : undefined });
  }));
}
function renderHistory() {
  const ul = $('#history-list');
  ul.innerHTML = listHtml(getList('jpdict.history'), '还没有查过词');
  bindList(ul);
}
$('#history-clear').addEventListener('click', () => {
  if (confirm('清空查词历史？')) { setList('jpdict.history', []); renderHistory(); }
});
function renderWords() {
  const ul = $('#words-list');
  const s = getList('jpdict.stars');
  $('#words-count').textContent = s.length ? `${s.length} 个词` : '';
  ul.innerHTML = listHtml(s, '在词条页点 ☆ 加入生词本');
  bindList(ul);
}

// ---------------- dictionaries page ----------------
async function cachedShardCount() {
  if (!('caches' in window) || !B.meta) return 0;
  const c = await caches.open(DATA_CACHE);
  const keys = await c.keys();
  return keys.filter((k) => /\/data\/e\/\d+\.json$/.test(k.url)).length;
}

async function renderDicts() {
  const metas = store.loadMetas();
  const ul = $('#dict-list');
  ul.innerHTML = metas.length ? metas.map((m, i) => `<li data-id="${m.id}">
      <div class="dname">${esc(m.title)}</div>
      <div class="dsub">${m.type === 'yomitan' ? 'Yomitan · ' : 'MDict · '}${m.entries.toLocaleString()} 条 · ${(m.size / 1048576).toFixed(1)} MB${m.mdd.length ? ` · ${m.mdd.length} 个资源包` : ''}${m.css.length ? ` · ${m.css.length} 个 CSS` : ''}</div>
      <div class="dctl">
        <select data-a="lang"><option value="ja" ${m.lang !== 'zh' ? 'selected' : ''}>日文释义区</option><option value="zh" ${m.lang === 'zh' ? 'selected' : ''}>中文释义区（折叠）</option></select>
        <label><input type="checkbox" data-a="on" ${m.enabled ? 'checked' : ''}> 启用</label>
      </div>
      <div class="dctl">
        <button data-a="up" ${i === 0 ? 'disabled' : ''}>上移</button>
        <button data-a="down" ${i === metas.length - 1 ? 'disabled' : ''}>下移</button>
        ${m.type === 'yomitan' ? '' : '<button data-a="res">添加 MDD/CSS</button>'}
        <button data-a="del" class="danger">删除</button>
      </div></li>`).join('') : '<li class="empty">还没有导入词典。找到词典文件（.zip 或 .mdx）后点上面的按钮导入。</li>';

  ul.querySelectorAll('li[data-id]').forEach((li) => {
    const id = li.dataset.id;
    const upd = (fn) => { const ms = store.loadMetas(); fn(ms, ms.findIndex((m) => m.id === id)); store.saveMetas(ms); renderDicts(); };
    li.querySelector('[data-a=lang]').addEventListener('change', (e) => upd((ms, i) => { ms[i].lang = e.target.value; }));
    li.querySelector('[data-a=on]').addEventListener('change', (e) => upd((ms, i) => { ms[i].enabled = e.target.checked; }));
    li.querySelector('[data-a=up]').addEventListener('click', () => upd((ms, i) => { [ms[i - 1], ms[i]] = [ms[i], ms[i - 1]]; }));
    li.querySelector('[data-a=down]').addEventListener('click', () => upd((ms, i) => { [ms[i + 1], ms[i]] = [ms[i], ms[i + 1]]; }));
    li.querySelector('[data-a=del]').addEventListener('click', async () => {
      if (!confirm('删除这本词典？（会从手机里删掉）')) return;
      await store.deleteDict(id);
      renderDicts();
    });
    li.querySelector('[data-a=res]')?.addEventListener('click', () => {
      const f = document.createElement('input');
      f.type = 'file'; f.multiple = true;
      f.onchange = async () => {
        const meta = store.loadMetas().find((m) => m.id === id);
        try { await store.addResources(meta, f.files, setStatus); setStatus('已添加'); } catch (e) { setStatus('出错：' + e.message); }
        renderDicts();
      };
      f.click();
    });
  });

  const sc = getSync();
  $('#sync-repo').value = sc.repo || '';
  $('#sync-token').value = sc.token || '';
  $('#sync-last').textContent = sc.last ? `上次同步：${new Date(sc.last).toLocaleString('zh-CN')}` : '';
  const banks = quiz.loadBankMetas();
  $('#bank-list').innerHTML = banks.map((b) => `<li><div class="dname">${esc(b.title)}</div>
    <div class="dsub">题库 · ${b.count} 题</div><div class="dctl"><button data-bank="${esc(b.id)}" class="danger">删除</button></div></li>`).join('');
  $('#bank-list').querySelectorAll('[data-bank]').forEach((btn) => btn.addEventListener('click', async () => {
    if (!confirm('删除这个题库？（做题记录会保留）')) return;
    await quiz.deleteBank(btn.dataset.bank);
    renderDicts();
  }));
  $('#zh-open').checked = settings.zhOpen;
  document.querySelectorAll('#theme-seg button').forEach((b) => b.classList.toggle('on', b.dataset.t === settings.theme));
  $('#version').textContent = '版本 ' + APP_VERSION;
  if (builtinReady) {
    const n = await cachedShardCount();
    $('#offline-status').textContent = n >= B.meta.shards ? '✓ 已全部下载，可离线使用' : `已缓存 ${n} / ${B.meta.shards} 个数据包`;
  }
  const est = await store.storageInfo();
  if (est) $('#storage').textContent = `已用存储 ${(est.usage / 1048576).toFixed(0)} MB / 可用约 ${(est.quota / 1073741824).toFixed(1)} GB`;
}

function setStatus(t) { $('#import-status').textContent = t; }
$('#import-file').addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files.length) return;
  $('#import-btn').disabled = true;
  try {
    const done = [];
    for (const f of [...files].filter((f) => /\.json$/i.test(f.name))) {
      const bank = await quiz.importBank(await f.text(), { src: f.name });
      done.push(`题库「${bank.title}」${bank.questions.length} 题`);
    }
    const rest = [...files].filter((f) => !/\.json$/i.test(f.name));
    if (rest.length) {
      const added = await store.importFiles(rest, setStatus);
      done.push(...added.map((m) => `${m.title}（${m.entries.toLocaleString()} 条）`));
    }
    setStatus(`✓ 已导入：${done.join('、')}`);
  } catch (err) {
    console.error(err);
    setStatus('导入失败：' + err.message);
  }
  $('#import-btn').disabled = false;
  e.target.value = '';
  renderDicts();
});
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#sync-btn').addEventListener('click', async () => {
  const repo = $('#sync-repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  const token = $('#sync-token').value.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $('#sync-status').textContent = '仓库格式应为「用户名/仓库名」'; return; }
  if (!token) { $('#sync-status').textContent = '请填写密钥'; return; }
  const cfg = getSync();
  if (cfg.repo !== repo) cfg.files = {};
  saveSync({ ...cfg, repo, token });
  const btn = $('#sync-btn');
  btn.disabled = true;
  if (navigator.storage.persist) navigator.storage.persist();
  try {
    const rep = await syncNow((t) => { $('#sync-status').textContent = t; });
    $('#sync-status').textContent = rep.length ? '✓ 已更新：' + rep.join('、') : '✓ 已经是最新的';
  } catch (e) {
    console.error(e);
    $('#sync-status').textContent = '同步失败：' + e.message;
  }
  btn.disabled = false;
  renderDicts();
});
function applyTheme() {
  const t = settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  $('meta[name=color-scheme]').content = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#000000' : '#2b4c7e';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
document.querySelectorAll('#theme-seg button').forEach((b) => b.addEventListener('click', () => {
  settings.theme = b.dataset.t;
  saveSettings();
  applyTheme();
  document.querySelectorAll('#theme-seg button').forEach((x) => x.classList.toggle('on', x === b));
}));
$('#zh-open').addEventListener('change', (e) => { settings.zhOpen = e.target.checked; saveSettings(); });

$('#offline-btn').addEventListener('click', async () => {
  if (!builtinReady) return;
  const btn = $('#offline-btn');
  btn.disabled = true;
  if (navigator.storage.persist) navigator.storage.persist();
  const c = await caches.open(DATA_CACHE);
  const have = new Set((await c.keys()).map((k) => new URL(k.url).pathname.split('/').pop()));
  const todo = [];
  for (let i = 0; i < B.meta.shards; i++) if (!have.has(`${i}.json`)) todo.push(i);
  let done = B.meta.shards - todo.length;
  let failed = 0;
  const status = $('#offline-status');
  const worker = async () => {
    while (todo.length) {
      const i = todo.shift();
      try {
        const url = new URL(`data/e/${i}.json`, location.href).href;
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        await c.put(url, r);
        done++;
      } catch { failed++; }
      status.textContent = `下载中 ${done} / ${B.meta.shards}…`;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  status.textContent = failed ? `完成 ${done} / ${B.meta.shards}，${failed} 个失败，请再点一次` : '✓ 已全部下载，可离线使用';
  btn.disabled = false;
});

// ---------------- boot ----------------
(async () => {
  const st = history.state || { v: 'search', q: '' };
  history.replaceState(st, '');
  render(st);
  try {
    await B.load();
    builtinReady = true;
    $('#boot').hidden = true;
    render(history.state || st);
  } catch (e) {
    $('#boot').textContent = '内置词典加载失败（第一次打开需要联网）。' + e.message;
  }
  autoSync();
})();

// Pull new question banks and dictionaries from the private repo in the background,
// at most every 6 hours, so files added there show up without pressing 同步.
async function autoSync() {
  const cfg = getSync();
  if (!cfg.repo || !cfg.token || !navigator.onLine || Date.now() - (cfg.last || 0) < 6 * 3600e3) return;
  try {
    const rep = await syncNow((t) => { $('#sync-status').textContent = t; });
    $('#sync-status').textContent = rep.length ? '✓ 自动更新：' + rep.join('、') : '';
    if (rep.length) {
      if (current.v === 'dicts') renderDicts();
      const n = document.createElement('div');
      n.className = 'autosync';
      n.textContent = '✓ 已从私有仓库更新：' + rep.join('、');
      document.body.append(n);
      setTimeout(() => n.remove(), 6000);
    }
  } catch (e) { console.warn('auto sync', e); $('#sync-status').textContent = ''; }
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js');
}
