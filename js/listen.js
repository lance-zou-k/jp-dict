// 听力 (listening practice) built from the question banks, spoken by the browser's Japanese voice.
//   word  听词选字: hear a word, choose how it is written
//   dict  听写:     hear a word, type its reading (romaji is turned into kana)
//   sent  听句选义: hear a sentence, choose its meaning
import { allQuestions, record, progRec, dayNum } from './quiz.js';
import { onAnswer, afterPractice, sfx } from './game.js';
import { speak, stopSpeaking, ttsSupported, hasJaVoice, clean } from './tts.js';
import { norm, romaji2hira } from './kana.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const under = (t) => (String(t).match(/__(.+?)__/) || [])[1];
export const MODES = { word: '听词选字', dict: '听写', sent: '听句选义' };

/** Every listening item a level's questions can give. */
export function listenItems(qs) {
  const items = [];
  const reads = qs.filter((q) => q.type === '汉字读音' && under(q.q));
  const written = reads.map((q) => under(q.q));
  for (const q of reads) {
    const w = under(q.q), r = q.o[q.a - 1];
    // distractors: other words sharing a kanji first, then similar length
    const others = [...new Set(written.filter((x) => x !== w))];
    const share = shuffle(others.filter((x) => [...x].some((c) => /[一-鿿]/.test(c) && w.includes(c))));
    const near = shuffle(others.filter((x) => !share.includes(x) && Math.abs(x.length - w.length) <= 1));
    const opts = shuffle([w, ...[...share, ...near].slice(0, 3)]);
    if (opts.length === 4) items.push({ mode: 'word', uid: 'Lword:' + q.uid, q, say: r, opts, a: opts.indexOf(w) + 1, show: w, sub: r });
    items.push({ mode: 'dict', uid: 'Ldict:' + q.uid, q, say: r, ans: norm(r), show: w, sub: r });
  }
  for (const q of qs.filter((q) => q.type === '汉字书写' && under(q.q))) {
    const r = under(q.q);
    items.push({ mode: 'word', uid: 'Lword:' + q.uid, q, say: r, opts: q.o, a: q.a, show: q.o[q.a - 1], sub: r });
  }
  const sents = qs.filter((q) => (q.type === '语境选词' || q.type === '语法填空') && q.tr && /（[\s　]*）/.test(q.q));
  for (const q of sents) {
    const full = q.q.replace(/（[\s　]*）/, q.o[q.a - 1]);
    const pool = shuffle(sents.filter((x) => x !== q && x.tr !== q.tr)).slice(0, 3).map((x) => x.tr);
    const opts = shuffle([q.tr, ...pool]);
    items.push({ mode: 'sent', uid: 'Lsent:' + q.uid, q, say: full, opts, a: opts.indexOf(q.tr) + 1, show: full, sub: q.tr });
  }
  return items;
}

/** A round: missed/due items first, then new ones, then the rest; a mix of the three kinds. */
export async function buildListen(lv, mode, n = 12) {
  const qs = (await allQuestions()).filter((q) => q.lv === lv);
  const today = dayNum();
  const all = listenItems(qs).filter((it) => !mode || it.mode === mode);
  const rank = (it) => { const r = progRec(it.uid); if (!r) return 1; if (r[2] === 0 || (r[5] != null && r[5] <= today)) return 0; return 2; };
  const byMode = {};
  for (const it of shuffle(all)) (byMode[it.mode] ||= []).push(it);
  for (const k in byMode) byMode[k].sort((x, y) => rank(x) - rank(y));
  const kinds = Object.keys(byMode);
  const out = [];
  for (let i = 0; out.length < n && kinds.some((k) => byMode[k].length); i++) {
    const k = kinds[i % kinds.length];
    if (byMode[k].length) out.push(byMode[k].shift());
  }
  return out;
}
export async function listenCounts(lv) {
  const qs = (await allQuestions()).filter((q) => q.lv === lv);
  const items = listenItems(qs);
  const c = { all: items.length, done: 0, ok: 0 };
  for (const it of items) { const r = progRec(it.uid); if (r) { c.done++; if (r[2]) c.ok++; } }
  return c;
}

const sessions = new Map();
export async function renderListen(box, state, ctx) {
  let S = sessions.get(state.sid);
  if (!S) {
    const list = state.ids ? (await buildListen(state.lv, null, 999)).filter((it) => state.ids.includes(it.uid)) : await buildListen(state.lv, state.mode);
    S = { list, i: 0, results: [], combo: 0, xp: 0, slow: false, answered: {} };
    sessions.set(state.sid, S);
  }
  const { list } = S;
  if (!list.length) { box.innerHTML = '<div class="pagehead"><h2>没有可用的听力题</h2></div>'; return; }
  if (!ttsSupported()) { box.innerHTML = '<div class="pagehead"><h2>这个浏览器不能朗读日语</h2></div>'; return; }
  const play = (it) => speak(it.say, S.slow ? 0.55 : 0.9);

  const show = () => {
    const it = list[S.i];
    box.innerHTML = `<div class="qhead"><span>听力 · ${esc(MODES[it.mode])}</span><span class="qcombo ${S.combo >= 2 ? 'on' : ''}">${S.combo >= 2 ? `🔥 ${S.combo} 連続` : ''}</span><span>${S.i + 1} / ${list.length}</span></div>
      <div class="qprog"><i style="width:${(S.i / list.length) * 100}%"></i></div>
      <div class="qcard lcard">
        <div class="lask">${it.mode === 'word' ? '听到的是哪个词？' : it.mode === 'dict' ? '听到的词怎么读？用假名或罗马字写下来' : '这句话是什么意思？'}</div>
        <div class="lplay"><button class="lbig" aria-label="播放">🔊</button><button class="lslow ${S.slow ? 'on' : ''}">🐢 慢速</button></div>
        ${hasJaVoice() ? '' : '<div class="lwarn">没找到日语语音。如果听不到声音：手机「设置 → 文字转语音」里安装 Google 日语语音数据。</div>'}
        ${it.mode === 'dict'
    ? `<div class="ldict"><input id="lin" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例：sakana / さかな"><div class="lkana" lang="ja"></div>
            <div class="lbtns"><button class="primary" id="lok">确定</button><button id="lskip">不会</button></div></div>`
    : `<div class="qopts">${it.opts.map((o, k) => `<button class="qopt" data-k="${k + 1}" ${it.mode === 'sent' ? 'lang="zh-CN"' : 'lang="ja"'}><b>${k + 1}</b><span>${esc(o)}</span></button>`).join('')}</div>`}
        <div class="qexp" hidden></div>
      </div>
      <div class="qnav" hidden><button class="primary" id="qnext">${S.i + 1 < list.length ? '下一题 ›' : '看结果'}</button></div>`;
    box.querySelector('.lbig').onclick = () => play(it);
    box.querySelector('.lslow').onclick = (e) => { S.slow = !S.slow; e.currentTarget.classList.toggle('on', S.slow); play(it); };
    box.querySelectorAll('.qopt').forEach((b) => b.onclick = () => answer(+b.dataset.k));
    const inp = box.querySelector('#lin');
    if (inp) {
      const kana = () => { const v = inp.value.trim(); return /^[a-z' -]+$/i.test(v) ? romaji2hira(v.toLowerCase()) : v; };
      inp.oninput = () => { box.querySelector('.lkana').textContent = /[a-z]/i.test(inp.value) ? '→ ' + kana() : ''; };
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); answer(kana()); } };
      box.querySelector('#lok').onclick = () => answer(kana());
      box.querySelector('#lskip').onclick = () => answer('');
    }
    if (S.answered[S.i] !== undefined) answer(S.answered[S.i], true);
    else setTimeout(() => play(it), 250);
  };

  const answer = (k, replay = false) => {
    const it = list[S.i];
    if (box.querySelector('.qexp').hidden === false) return;
    const ok = it.mode === 'dict' ? norm(String(k)).replace(/[\s　]/g, '') === it.ans : k === it.a;
    let gain = null;
    if (!replay) {
      record(it.uid, ok);
      S.results.push({ it, ok });
      S.answered[S.i] = k;
      S.combo = ok ? S.combo + 1 : 0;
      gain = onAnswer(ok, S.combo); S.xp += gain.xp;
      sfx(ok ? 'ok' : 'ng');
      afterPractice();
    }
    box.querySelectorAll('.qopt').forEach((b) => {
      const n = +b.dataset.k; b.disabled = true;
      if (n === it.a) b.classList.add('right'); else if (n === k) b.classList.add('wrong');
    });
    const inp = box.querySelector('#lin');
    if (inp) { inp.value = k; inp.disabled = true; box.querySelector('.lbtns').hidden = true; inp.classList.add(ok ? 'right' : 'wrong'); }
    const exp = box.querySelector('.qexp');
    exp.innerHTML = `<div class="qres ${ok ? 'ok' : 'ng'}">${ok ? '✓ 正确' : '✗ 不对'}${gain && gain.xp ? `<span class="qgain ${gain.crit ? 'crit' : ''}">${gain.crit ? '会心！' : ''}+${gain.xp} XP</span>` : ''}</div>
      <div class="lans"><b lang="ja">${esc(clean(it.show))}</b><span lang="${it.mode === 'sent' ? 'zh-CN' : 'ja'}">${esc(it.sub)}</span></div>
      ${it.mode === 'dict' && !ok && k ? `<div class="qnote">你写的：<span lang="ja">${esc(k)}</span>　正确读音：<span lang="ja">${esc(it.sub)}</span></div>` : ''}
      ${it.mode !== 'sent' && it.q.q ? `<div class="qnote" lang="ja">例句：${esc(clean(it.q.q))}${it.q.tr ? `　<span lang="zh-CN">${esc(it.q.tr)}</span>` : ''}</div>` : ''}
      <div class="qhint">再点 🔊 可以多听几遍</div>`;
    exp.hidden = false;
    box.querySelector('.qnav').hidden = false;
    box.querySelector('#qnext').onclick = () => { stopSpeaking(); S.i++; window.scrollTo(0, 0); if (S.i < list.length) show(); else done(); };
  };

  const done = () => {
    const ok = S.results.filter((r) => r.ok).length;
    const wrong = S.results.filter((r) => !r.ok);
    box.innerHTML = `<div class="qdone">
      <div class="qscore">${ok} / ${S.results.length}</div>
      <div class="muted">听力练习</div>
      <div class="qsumrow"><div><b>+${S.xp}</b><span>XP</span></div><div><b>${S.results.length ? Math.round((ok / S.results.length) * 100) : 0}%</b><span>正确率</span></div></div>
      ${wrong.map((r) => `<div class="qwrong"><button class="lmini" data-say="${esc(r.it.say)}">🔊</button> <span lang="ja">${esc(clean(r.it.show))}</span>　<small>${esc(r.it.sub)}</small></div>`).join('')}
      <div class="qacts">
        ${wrong.length ? '<button class="primary" id="lredo">重做听错的</button>' : ''}
        <button id="lmore">再来一组</button>
        <button id="lback">返回练习</button>
      </div></div>`;
    box.querySelectorAll('.lmini').forEach((b) => b.onclick = () => speak(b.dataset.say));
    box.querySelector('#lredo')?.addEventListener('click', () => ctx.navigate({ v: 'listen', sid: 'l' + Date.now(), lv: state.lv, ids: wrong.map((r) => r.it.uid) }, true));
    box.querySelector('#lmore').onclick = () => ctx.navigate({ v: 'listen', sid: 'l' + Date.now(), lv: state.lv, mode: state.mode }, true);
    box.querySelector('#lback').onclick = () => ctx.navigate({ v: 'quiz' });
  };
  if (S.i >= list.length) done(); else show();
}
