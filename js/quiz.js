// Practice (练习): question banks stored on this device (OPFS), progress in localStorage.
const BANKS_KEY = 'jpdict.quizbanks';
const PROG_KEY = 'jpdict.quizprog';
const UI_KEY = 'jpdict.quizui';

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

// ---- progress: uid -> [attempts, correct, lastResult(1/0), lastTime]
const prog = () => getJSON(PROG_KEY, {});
export function record(uid, ok) {
  const p = prog();
  const r = p[uid] || [0, 0, 0, 0];
  r[0]++; if (ok) r[1]++; r[2] = ok ? 1 : 0; r[3] = Date.now();
  p[uid] = r;
  setJSON(PROG_KEY, p);
}
const isWrong = (p, uid) => p[uid] && p[uid][2] === 0;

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
    <div class="seg lv">${levels.map((l) => `<button data-lv="${l}" class="${l === ui.lv ? 'on' : ''}">${l}</button>`).join('')}</div>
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
  box.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { ui.mode = b.dataset.m; saveUi(); renderHome(box, ctx); });
  const start = (sel) => ctx.navigate({ v: 'practice', sid: 's' + Date.now(), sel: { lv: ui.lv, ...sel } });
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
  if (!S) {
    S = { ...(await selectQuestions(state.sel)), i: 0, results: [], answered: {} };
    sessions.set(state.sid, S);
  }
  const { title, list } = S;
  if (!list.length) { box.innerHTML = '<div class="pagehead"><h2>没有题目</h2></div>'; return; }
  const show = () => {
    const i = S.i;
    const q = list[i];
    box.innerHTML = `<div class="qhead"><span>${esc(title)}</span><span>${i + 1} / ${list.length}</span></div>
      <div class="qprog"><i style="width:${(i / list.length) * 100}%"></i></div>
      <div class="qcard">
        <div class="qmeta">${esc(q.lv)} · ${esc(q.sec)} · ${esc(q.type)} · ${esc(q.unit)} 第${q.n}题</div>
        ${q.ctx ? `<div class="qctx" lang="ja">${qHtml(q.ctx)}</div>` : ''}
        <div class="qtext" lang="ja">${qHtml(q.q)}</div>
        <div class="qopts">${q.o.map((o, k) => `<button class="qopt" data-k="${k + 1}" lang="ja"><b>${k + 1}</b><span>${optHtml(o)}</span></button>`).join('')}</div>
        <div class="qexp" hidden></div>
      </div>
      <div class="qnav" hidden><button class="primary" id="qnext">${i + 1 < list.length ? '下一题 ›' : '看结果'}</button></div>`;
    box.querySelectorAll('.qopt').forEach((b) => b.onclick = () => answer(+b.dataset.k));
    if (S.answered[i]) answer(S.answered[i], true);
  };
  const answer = (k, replay = false) => {
    const i = S.i;
    const q = list[i];
    if (box.querySelector('.qopts').classList.contains('done')) return;
    const ok = k === q.a;
    if (!replay) {
      record(q.uid, ok);
      S.results.push({ q, ok });
      S.answered[i] = k;
    }
    box.querySelector('.qopts').classList.add('done');
    box.querySelectorAll('.qopt').forEach((b) => {
      const n = +b.dataset.k;
      if (n === q.a) b.classList.add('right');
      else if (n === k) b.classList.add('wrong');
    });
    const exp = box.querySelector('.qexp');
    exp.innerHTML = `<div class="qres ${ok ? 'ok' : 'ng'}">${ok ? '✓ 正确' : `✗ 正确答案是 ${q.a}`}</div>
      <div class="qfull" lang="ja">${qHtml(q.q).replace(/<span class="blank">（　　　）<\/span>/, `<span class="fill">${optHtml(q.o[q.a - 1])}</span>`)}</div>
      ${q.tr ? `<div class="qtr" lang="zh-CN">${esc(q.tr)}</div>` : ''}
      <div class="qpoint">${q.tags && q.tags.length ? `考查词：<span lang="ja">${esc(q.point)}</span>　<small>${q.tags.map(esc).join('・')}</small>` : `考点：<span lang="ja">${esc(q.point)}</span>`}</div>
      ${(q.notes || []).map((n) => `<div class="qnote">${esc(n)}</div>`).join('')}
      <div class="qhint">长按选中任意词可以查词典</div>`;
    exp.hidden = false;
    box.querySelector('.qnav').hidden = false;
    box.querySelector('#qnext').onclick = () => { S.i++; window.scrollTo(0, 0); if (S.i < list.length) show(); else done(); };
  };
  const done = () => {
    const results = S.results;
    const ok = results.filter((r) => r.ok).length;
    const wrongIds = results.filter((r) => !r.ok).map((r) => r.q.uid);
    box.innerHTML = `<div class="qdone">
      <div class="qscore">${ok} / ${results.length}</div>
      <div class="muted">${title}</div>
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
