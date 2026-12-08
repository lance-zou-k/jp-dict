// Sync personal files from a private GitHub repository:
//   dicts/  dictionary files (.zip Yomitan, .mdx/.mdd/.css MDict; big files may be split as name.zip.001, .002 …)
//   quiz/   question banks (*.json)
import * as store from './store.js';
import { importBank, loadBankMetas } from './quiz.js';

const KEY = 'jpdict.sync';
export const getSync = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const saveSync = (s) => localStorage.setItem(KEY, JSON.stringify(s));

function api(cfg, path, accept) {
  return fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
  });
}

async function download(cfg, path, size, onStatus, label) {
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const r = await api(cfg, `/contents/${enc}`, 'application/vnd.github.raw');
  if (!r.ok) throw new Error(`下载 ${path} 失败（${r.status}）`);
  const reader = r.body.getReader();
  const chunks = [];
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (got - last > 1 << 20) { last = got; onStatus(`${label}　${(got / 1048576).toFixed(0)} / ${(size / 1048576).toFixed(0)} MB`); }
  }
  return new Blob(chunks);
}

const PART = /\.(?:part)?(\d{1,3})$/i;

export async function syncNow(onStatus) {
  const cfg = getSync();
  if (!cfg.repo || !cfg.token) throw new Error('请先填写仓库和密钥');
  onStatus('连接 GitHub…');
  const info = await api(cfg, '');
  if (info.status === 401) throw new Error('密钥无效或已过期');
  if (info.status === 404) throw new Error('找不到这个仓库（检查仓库名，以及密钥是否有这个仓库的权限）');
  if (!info.ok) throw new Error('GitHub 返回错误 ' + info.status);
  const branch = (await info.json()).default_branch;
  const tr = await api(cfg, `/git/trees/${branch}?recursive=1`);
  if (!tr.ok) throw new Error('读取文件列表失败 ' + tr.status);
  const tree = (await tr.json()).tree.filter((t) => t.type === 'blob');
  const synced = cfg.files || {};
  const report = [];

  // ---- question banks
  for (const f of tree.filter((t) => /^quiz\/[^/]+\.json$/i.test(t.path))) {
    if (synced[f.path] === f.sha && loadBankMetas().some((m) => m.src === f.path)) continue;
    onStatus(`下载题库 ${f.path}…`);
    const text = await (await download(cfg, f.path, f.size, onStatus, f.path)).text();
    const bank = await importBank(text, { src: f.path });
    synced[f.path] = f.sha;
    report.push(`题库「${bank.title}」${bank.questions.length} 题`);
  }

  // ---- dictionaries: group split parts, then group .mdx with same-name .mdd/.css
  const groups = new Map();
  for (const f of tree.filter((t) => /^dicts\//i.test(t.path))) {
    const base = f.path.replace(PART, '');
    if (!/\.(zip|mdx|mdd|css)$/i.test(base)) continue;
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push(f);
  }
  const metas = store.loadMetas();
  const pending = [];
  for (const [base, parts] of groups) {
    parts.sort((a, b) => +((a.path.match(PART) || [0, 0])[1]) - +((b.path.match(PART) || [0, 0])[1]));
    const sig = parts.map((p) => p.sha).join(',');
    const installed = metas.some((m) => m.src === base || (m.srcExtra || []).includes(base));
    if (synced[base] === sig && (installed || /\.(mdd|css)$/i.test(base))) continue;
    pending.push({ base, parts, sig });
  }
  // an MDict resource changed → re-import its .mdx too
  for (const p of [...pending]) {
    if (/\.(mdd|css)$/i.test(p.base)) {
      const mdx = p.base.replace(/(\.\d+)?\.(mdd|css)$/i, '.mdx');
      if (groups.has(mdx) && !pending.some((x) => x.base === mdx)) {
        const parts = groups.get(mdx);
        pending.push({ base: mdx, parts, sig: parts.map((x) => x.sha).join(',') });
      }
    }
  }
  const files = new Map();
  for (const p of pending) {
    const name = p.base.split('/').pop();
    const total = p.parts.reduce((s, x) => s + x.size, 0);
    const blobs = [];
    for (const [k, part] of p.parts.entries()) {
      blobs.push(await download(cfg, part.path, part.size, onStatus, `下载 ${name}${p.parts.length > 1 ? `（${k + 1}/${p.parts.length}）` : ''}`));
    }
    files.set(p.base, new File(blobs, name));
    onStatus(`已下载 ${name}（${(total / 1048576).toFixed(1)} MB）`);
  }
  for (const p of pending.filter((x) => /\.(zip|mdx)$/i.test(x.base))) {
    // replace an older copy from the same path
    for (const m of store.loadMetas().filter((m) => m.src === p.base)) await store.deleteDict(m.id);
    const stem = p.base.replace(/\.(zip|mdx)$/i, '');
    const extras = /\.mdx$/i.test(p.base)
      ? [...groups.keys()].filter((b) => b !== p.base && b.startsWith(stem) && /\.(mdd|css)$/i.test(b))
      : [];
    const sel = [files.get(p.base)];
    for (const e of extras) {
      if (!files.has(e)) {
        const parts = groups.get(e);
        const blobs = [];
        for (const part of parts) blobs.push(await download(cfg, part.path, part.size, onStatus, `下载 ${e.split('/').pop()}`));
        files.set(e, new File(blobs, e.split('/').pop()));
      }
      sel.push(files.get(e));
    }
    const added = await store.importFiles(sel, onStatus);
    const all = store.loadMetas();
    for (const a of added) {
      const m = all.find((x) => x.id === a.id);
      m.src = p.base;
      m.srcExtra = extras;
    }
    store.saveMetas(all);
    synced[p.base] = p.sig;
    for (const e of extras) synced[e] = groups.get(e).map((x) => x.sha).join(',');
    report.push(...added.map((a) => `词典「${a.title}」`));
  }
  for (const p of pending.filter((x) => /\.(mdd|css)$/i.test(x.base))) synced[p.base] = p.sig;

  cfg.files = synced;
  cfg.last = Date.now();
  saveSync(cfg);
  return report;
}
