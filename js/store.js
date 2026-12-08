// User-imported MDict dictionaries, kept in the browser's private file system (OPFS).
import { parseMdict, RecordReader } from './mdict.js';
import { norm } from './kana.js';
import { importYomitan, YomiDict } from './yomitan.js';

const META_KEY = 'jpdict.dicts';

export function loadMetas() {
  try { return JSON.parse(localStorage.getItem(META_KEY)) || []; } catch { return []; }
}
export function saveMetas(metas) {
  localStorage.setItem(META_KEY, JSON.stringify(metas));
}

async function root() {
  const r = await navigator.storage.getDirectory();
  return r.getDirectoryHandle('dicts', { create: true });
}
async function dictDir(id, create = false) {
  return (await root()).getDirectoryHandle(id, { create });
}
async function writeFile(dir, name, data) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  if (data instanceof Blob) await data.stream().pipeTo(w);
  else { await w.write(data); await w.close(); }
  return fh;
}
async function readFile(dir, name) {
  return (await dir.getFileHandle(name)).getFile();
}

export function guessLang(name) {
  return /日汉|日漢|日中|中日|汉|漢|双解|雙解|中文|chinese|zh/i.test(name) ? 'zh' : 'ja';
}

// keys like 「たべる【食べる】」 also become findable as 「たべる」 and 「食べる」
function keyVariants(key) {
  const out = new Set();
  const k = norm(key);
  if (k) out.add(k);
  const m = key.match(/^(.+?)[【\[［(（](.+?)[】\]］)）]/);
  if (m) {
    out.add(norm(m[1].replace(/[-‐・]/g, '')));
    for (const p of m[2].split(/[・･,，、/／]/)) if (p.trim()) out.add(norm(p.replace(/[▽▼×〈〉]/g, '')));
  }
  return out;
}

function buildIndex(keys) {
  const pairs = [];
  keys.forEach((k, i) => { for (const v of keyVariants(k)) pairs.push([v, i]); });
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  return { nk: pairs.map((p) => p[0]), ni: pairs.map((p) => p[1]) };
}

function mddKey(path) {
  let p = decodeURIComponent(path).replace(/^file:\/\//, '').replace(/\//g, '\\').toLowerCase();
  if (!p.startsWith('\\')) p = '\\' + p;
  return p;
}

const base = (name) => name.replace(/\.(mdx|mdd|css)$/i, '').replace(/\.\d+$/, '');

/**
 * Import selected files. Each .mdx starts a dictionary; .mdd/.css files with the same base
 * name (or any css when only one mdx is selected) are attached to it.
 */
export async function importFiles(files, onStatus) {
  files = Array.from(files);
  const mdxs = files.filter((f) => /\.mdx$/i.test(f.name));
  const zips = files.filter((f) => /\.zip$/i.test(f.name));
  if (!mdxs.length && !zips.length) throw new Error('请选择 .mdx 文件（MDict）或 .zip 文件（Yomitan）');
  if (navigator.storage.persist) navigator.storage.persist();
  const metas = loadMetas();
  const added = [];
  for (const zip of zips) {
    const id = 'y' + Date.now().toString(36);
    const dir = await dictDir(id, true);
    try {
      onStatus(`打开 ${zip.name}（${(zip.size / 1048576).toFixed(1)} MB）…`);
      const info = await importYomitan(zip, (name, data) => writeFile(dir, name, data), onStatus);
      const meta = {
        id, type: 'yomitan', title: info.title, file: zip.name, lang: guessLang(zip.name + ' ' + info.title),
        entries: info.entries, mdd: [], css: [], yomiCss: info.css, enabled: true, size: zip.size,
      };
      metas.push(meta);
      saveMetas(metas);
      added.push(meta);
    } catch (e) {
      try { await (await root()).removeEntry(id, { recursive: true }); } catch { /* ignore */ }
      throw e;
    }
  }
  for (const mdx of mdxs) {
    const id = 'd' + Date.now().toString(36);
    const dir = await dictDir(id, true);
    const extras = files.filter((f) => f !== mdx && (base(f.name) === base(mdx.name) || (mdxs.length === 1 && /\.(css|mdd)$/i.test(f.name))));
    onStatus(`复制 ${mdx.name}（${(mdx.size / 1048576).toFixed(1)} MB）…`);
    await writeFile(dir, 'main.mdx', mdx);
    const stored = await readFile(dir, 'main.mdx');
    onStatus(`读取词条 ${mdx.name}…`);
    const info = await parseMdict(stored, false, (p) => onStatus(`读取词条 ${mdx.name}… ${Math.round(p * 100)}%`));
    onStatus('建立索引…');
    const idx = buildIndex(info.keys);
    await writeFile(dir, 'index.json', JSON.stringify({ ...info, ...idx }));
    const meta = {
      id, title: info.header.Title && !/^title/i.test(info.header.Title) ? info.header.Title : base(mdx.name),
      file: mdx.name, lang: guessLang(mdx.name + ' ' + (info.header.Title || '')),
      entries: info.keys.length, mdd: [], css: [], enabled: true, size: mdx.size,
    };
    metas.push(meta);
    saveMetas(metas);
    await addResources(meta, extras, onStatus);
    added.push(meta);
  }
  return added;
}

export async function addResources(meta, files, onStatus) {
  const dir = await dictDir(meta.id, true);
  for (const f of files) {
    if (/\.mdd$/i.test(f.name)) {
      const n = `res${meta.mdd.length}.mdd`;
      onStatus(`复制 ${f.name}（${(f.size / 1048576).toFixed(1)} MB）…`);
      await writeFile(dir, n, f);
      const info = await parseMdict(await readFile(dir, n), true, (p) => onStatus(`读取资源 ${f.name}… ${Math.round(p * 100)}%`));
      await writeFile(dir, n + '.json', JSON.stringify({ keys: info.keys.map(mddKey), starts: info.starts, ends: info.ends, rec: info.rec }));
      meta.mdd.push(n);
    } else if (/\.css$/i.test(f.name)) {
      await writeFile(dir, 'css_' + f.name, f);
      meta.css.push(f.name);
    }
  }
  const metas = loadMetas().map((m) => (m.id === meta.id ? meta : m));
  saveMetas(metas);
  DictCache.delete(meta.id);
}

export async function deleteDict(id) {
  try { await (await root()).removeEntry(id, { recursive: true }); } catch (e) { console.warn(e); }
  saveMetas(loadMetas().filter((m) => m.id !== id));
  DictCache.delete(id);
}

export async function storageInfo() {
  if (!navigator.storage.estimate) return null;
  return navigator.storage.estimate();
}

const DictCache = new Map();

export async function openDict(meta) {
  if (DictCache.has(meta.id)) return DictCache.get(meta.id);
  const p = (async () => {
    const dir = await dictDir(meta.id);
    if (meta.type === 'yomitan') {
      const yidx = JSON.parse(await (await readFile(dir, 'index.json')).text());
      return new YomiDict(meta, yidx, (name) => readFile(dir, name));
    }
    const idx = JSON.parse(await (await readFile(dir, 'index.json')).text());
    const reader = new RecordReader(await readFile(dir, 'main.mdx'), idx.rec);
    const mdds = [];
    for (const n of meta.mdd) {
      const mi = JSON.parse(await (await readFile(dir, n + '.json')).text());
      const map = new Map();
      mi.keys.forEach((k, i) => map.set(k, i));
      mdds.push({ map, mi, reader: new RecordReader(await readFile(dir, n), mi.rec) });
    }
    const css = [];
    for (const n of meta.css) css.push(await (await readFile(dir, 'css_' + n)).text());
    return new MdxDict(meta, idx, reader, mdds, css);
  })();
  DictCache.set(meta.id, p);
  p.catch(() => DictCache.delete(meta.id));
  return p;
}

function lowerBound(arr, x) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

class MdxDict {
  constructor(meta, idx, reader, mdds, css) {
    this.meta = meta; this.idx = idx; this.reader = reader; this.mdds = mdds; this.css = css;
    this.dec = new TextDecoder(idx.encoding);
    this.urls = new Map();
  }
  exact(n) {
    const { nk, ni } = this.idx;
    const out = [];
    for (let i = lowerBound(nk, n); i < nk.length && nk[i] === n; i++) out.push(ni[i]);
    return [...new Set(out)];
  }
  prefix(n, limit) {
    const { nk } = this.idx;
    const out = [];
    for (let i = lowerBound(nk, n); i < nk.length && nk[i].startsWith(n) && out.length < limit; i++) {
      if (nk[i] !== n && !out.includes(nk[i])) out.push(nk[i]);
    }
    return out;
  }
  keyOf(i) { return this.idx.keys[i]; }
  async text(i) {
    const b = await this.reader.read(this.idx.starts[i], this.idx.ends[i]);
    return this.dec.decode(b).replace(/\0+$/, '');
  }
  /** Returns [{key, html}] for a normalized key, following @@@LINK redirects. */
  async lookup(n) {
    const out = [];
    const seen = new Set();
    for (let i of this.exact(n)) {
      let html = await this.text(i);
      for (let hop = 0; hop < 5 && html.startsWith('@@@LINK='); hop++) {
        const target = html.slice(8).trim();
        const t = this.exact(norm(target)).find((j) => j !== i);
        if (t === undefined) break;
        i = t;
        html = await this.text(i);
      }
      if (seen.has(i)) continue;
      seen.add(i);
      out.push({ key: this.keyOf(i), html });
    }
    return out;
  }
  async resource(path) {
    const k = mddKey(path);
    if (this.urls.has(k)) return this.urls.get(k);
    let url = null;
    for (const m of this.mdds) {
      const i = m.map.get(k);
      if (i !== undefined) {
        const bytes = await m.reader.read(m.mi.starts[i], m.mi.ends[i]);
        url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime(k) }));
        break;
      }
    }
    this.urls.set(k, url);
    return url;
  }
  async resourceText(path) {
    const name = path.split(/[\\/]/).pop();
    const ci = this.meta.css.findIndex((c) => c.toLowerCase() === name.toLowerCase());
    if (ci >= 0) return this.css[ci];
    const url = await this.resource(path);
    return url ? (await fetch(url)).text() : null;
  }
}

function mime(p) {
  const ext = p.split('.').pop();
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp',
    css: 'text/css', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', spx: 'audio/ogg', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' }[ext] || 'application/octet-stream';
}
