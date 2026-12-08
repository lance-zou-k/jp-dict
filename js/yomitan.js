// Yomitan / Yomichan dictionary (.zip with index.json + term_bank_N.json) support.
import { norm } from './kana.js';

// ---------- minimal zip reader (reads slices of a File/Blob, no full load) ----------
async function bytes(blob, start, len) {
  return new Uint8Array(await blob.slice(start, start + len).arrayBuffer());
}

export async function listZip(blob) {
  const tailLen = Math.min(blob.size, 65557);
  const tail = await bytes(blob, blob.size - tailLen, tailLen);
  const tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 zip 文件');
  let count = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOff = tv.getUint32(eocd + 16, true);
  // zip64
  if (cdOff === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && tv.getUint32(loc, true) === 0x07064b50) {
      const z64 = Number(tv.getBigUint64(loc + 8, true));
      const rec = await bytes(blob, z64, 56);
      const rv = new DataView(rec.buffer);
      count = Number(rv.getBigUint64(32, true));
      cdSize = Number(rv.getBigUint64(40, true));
      cdOff = Number(rv.getBigUint64(48, true));
    }
  }
  const cd = await bytes(blob, cdOff, cdSize);
  const dv = new DataView(cd.buffer);
  const dec = new TextDecoder();
  const out = [];
  let p = 0;
  for (let i = 0; i < count && dv.getUint32(p, true) === 0x02014b50; i++) {
    const method = dv.getUint16(p + 10, true);
    let comp = dv.getUint32(p + 20, true);
    let size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    let off = dv.getUint32(p + 42, true);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nl));
    // zip64 extra field
    let x = p + 46 + nl;
    const xe = x + xl;
    while (x + 4 <= xe) {
      const id = dv.getUint16(x, true), l = dv.getUint16(x + 2, true);
      if (id === 1) {
        let q = x + 4;
        if (size === 0xffffffff) { size = Number(dv.getBigUint64(q, true)); q += 8; }
        if (comp === 0xffffffff) { comp = Number(dv.getBigUint64(q, true)); q += 8; }
        if (off === 0xffffffff) { off = Number(dv.getBigUint64(q, true)); }
      }
      x += 4 + l;
    }
    if (!name.endsWith('/')) out.push({ name, method, comp, size, off });
    p = xe + cl;
  }
  return out;
}

export async function readZipEntry(blob, e) {
  const lh = await bytes(blob, e.off, 30);
  const lv = new DataView(lh.buffer);
  const start = e.off + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
  const raw = blob.slice(start, start + e.comp);
  if (e.method === 0) return new Uint8Array(await raw.arrayBuffer());
  if (e.method !== 8) throw new Error('不支持的 zip 压缩方式: ' + e.method);
  const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---------- import ----------
const bankNo = (name) => +(name.match(/(\d+)\.json$/) || [0, 0])[1];

/**
 * Import a Yomitan zip into an OPFS directory.
 * writeFile(name, data) writes into the dictionary's directory.
 */
export async function importYomitan(file, writeFile, onStatus) {
  const entries = await listZip(file);
  const byName = new Map(entries.map((e) => [e.name.replace(/^.*?\/(?=index\.json$)/, ''), e]));
  const idxE = entries.find((e) => /(^|\/)index\.json$/.test(e.name));
  if (!idxE) throw new Error('zip 里没有 index.json，不是 Yomitan 词典');
  const prefix = idxE.name.slice(0, idxE.name.length - 'index.json'.length);
  const index = JSON.parse(new TextDecoder().decode(await readZipEntry(file, idxE)));
  const format = index.format || index.version || 3;
  const inDir = (re) => entries.filter((e) => e.name.startsWith(prefix) && re.test(e.name.slice(prefix.length)))
    .sort((a, b) => bankNo(a.name) - bankNo(b.name));
  const banks = inDir(/^term_bank_\d+\.json$/);
  if (!banks.length) throw new Error('zip 里没有 term_bank 文件（可能是汉字词典或频率表，暂不支持）');

  // tags
  const tags = {};
  for (const e of inDir(/^tag_bank_\d+\.json$/)) {
    for (const t of JSON.parse(new TextDecoder().decode(await readZipEntry(file, e)))) tags[t[0]] = { c: t[1], n: t[3] };
  }

  const pairs = [];
  const heads = [];
  const bankStarts = [];
  const media = new Set();
  let id = 0;
  for (let b = 0; b < banks.length; b++) {
    onStatus(`读取词条 ${b + 1} / ${banks.length}…`);
    const data = await readZipEntry(file, banks[b]);
    const rows = JSON.parse(new TextDecoder().decode(data));
    bankStarts.push(id);
    for (const r of rows) {
      const expr = r[0] || '', rd = r[1] || '';
      heads.push(rd && rd !== expr ? `${expr}【${rd}】` : expr);
      const ne = norm(expr);
      if (ne) pairs.push([ne, id]);
      const nr = norm(rd);
      if (nr && nr !== ne) pairs.push([nr, id]);
      id++;
    }
    if (rows.some((r) => JSON.stringify(format >= 3 ? r[5] : r.slice(5)).includes('"path"'))) {
      collectPaths(rows.map((r) => (format >= 3 ? r[5] : r.slice(5))), media);
    }
    await writeFile(`bank_${b}.json`, data);
  }
  onStatus('建立索引…');
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));

  // images and other media referenced by entries
  let n = 0;
  for (const path of media) {
    const e = byName.get(path) || entries.find((x) => x.name === prefix + path);
    if (!e) continue;
    if (++n % 50 === 0) onStatus(`复制图片 ${n} / ${media.size}…`);
    await writeFile('m_' + encodeURIComponent(path), await readZipEntry(file, e));
  }
  let css = '';
  const cssE = entries.find((e) => e.name === prefix + 'styles.css');
  if (cssE) css = new TextDecoder().decode(await readZipEntry(file, cssE));

  await writeFile('index.json', JSON.stringify({
    format, tags, heads, bankStarts, nk: pairs.map((p) => p[0]), ni: pairs.map((p) => p[1]),
  }));
  return { title: index.title || file.name.replace(/\.zip$/i, ''), entries: id, css, revision: index.revision || '' };
}

function collectPaths(node, set) {
  if (Array.isArray(node)) { for (const x of node) collectPaths(x, set); return; }
  if (node && typeof node === 'object') {
    if (typeof node.path === 'string') set.add(node.path);
    for (const k of Object.keys(node)) if (k !== 'path') collectPaths(node[k], set);
  }
}

// ---------- rendering ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kebab = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const EM_KEYS = /^(margin|padding|fontSize|width|height|top|left|right|bottom)/;
const ALLOWED = new Set(['span', 'div', 'ruby', 'rt', 'rp', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'ol', 'ul', 'li',
  'details', 'summary', 'br', 'img', 'a', 'b', 'i', 'em', 'strong', 'sup', 'sub', 'p', 'small']);

function styleStr(st) {
  if (!st || typeof st !== 'object') return '';
  return Object.entries(st).map(([k, v]) => `${kebab(k)}:${typeof v === 'number' && EM_KEYS.test(k) ? v + 'em' : v}`).join(';');
}

function linkHref(href) {
  if (typeof href !== 'string') return '';
  if (href.startsWith('?')) {
    const q = new URLSearchParams(href.slice(1)).get('query');
    return q ? 'entry://' + encodeURIComponent(q) : '';
  }
  return /^https?:/.test(href) ? href : '';
}

function imgHtml(n) {
  const unit = n.sizeUnits === 'em' ? 'em' : 'px';
  const st = [];
  if (n.width) st.push(`width:${n.width}${unit}`);
  if (n.height) st.push(`height:${n.height}${unit}`);
  if (n.verticalAlign) st.push(`vertical-align:${n.verticalAlign}`);
  if (n.pixelated || n.imageRendering === 'pixelated') st.push('image-rendering:pixelated');
  return `<img src="${esc(n.path)}" alt="${esc(n.alt || n.description || '')}" ${n.title ? `title="${esc(n.title)}"` : ''} style="${st.join(';')}" class="gloss-image">`;
}

export function sc(node) {
  if (node == null) return '';
  if (typeof node === 'string') return esc(node).replace(/\n/g, '<br>');
  if (Array.isArray(node)) return node.map(sc).join('');
  if (typeof node !== 'object') return esc(node);
  const tag = ALLOWED.has(node.tag) ? node.tag : 'span';
  if (tag === 'br') return '<br>';
  if (tag === 'img') return imgHtml(node);
  const attrs = [`class="gloss-sc-${tag}"`];
  const st = styleStr(node.style);
  if (st) attrs.push(`style="${esc(st)}"`);
  if (node.data && typeof node.data === 'object') {
    for (const [k, v] of Object.entries(node.data)) attrs.push(`data-sc-${kebab(k)}="${esc(v)}"`);
  }
  if (node.lang) attrs.push(`lang="${esc(node.lang)}"`);
  if (node.title) attrs.push(`title="${esc(node.title)}"`);
  if (node.colSpan) attrs.push(`colspan="${+node.colSpan}"`);
  if (node.rowSpan) attrs.push(`rowspan="${+node.rowSpan}"`);
  if (tag === 'details' && node.open) attrs.push('open');
  if (tag === 'a') attrs.push(`href="${esc(linkHref(node.href))}"`);
  return `<${tag} ${attrs.join(' ')}>${sc(node.content)}</${tag}>`;
}

function glossItem(g) {
  if (typeof g === 'string') return esc(g).replace(/\n/g, '<br>');
  if (g && g.type === 'text') return esc(g.text).replace(/\n/g, '<br>');
  if (g && g.type === 'image') return imgHtml(g);
  if (g && g.type === 'structured-content') return sc(g.content);
  return '';
}

function tagChips(str, tags) {
  if (!str) return '';
  return str.split(' ').filter(Boolean)
    .map((t) => `<span class="ytag" title="${esc(tags[t]?.n || '')}">${esc(t)}</span>`).join('');
}

export const BASE_CSS = `
.yentry{margin:0 0 4px}
.yhead{font-weight:600;margin-bottom:2px}
.yhead .yrd{font-weight:400;opacity:.75}
.ytag{display:inline-block;font-size:.75em;font-weight:400;border:1px solid currentColor;opacity:.7;border-radius:4px;padding:0 4px;margin-left:4px}
.ygloss{margin:2px 0;padding-left:1.4em}
.ygloss.single{list-style:none;padding-left:0}
.ygloss li{margin:3px 0}
.yentry table{border-collapse:collapse}
.yentry td,.yentry th{border:1px solid rgba(128,128,128,.4);padding:2px 6px}
a{color:inherit}
`;

export function entryHtml(row, format, tags) {
  const [expr, rd, defTags, , , ] = row;
  const glossary = format >= 3 ? row[5] : row.slice(5);
  const termTags = format >= 3 ? row[7] : '';
  const items = (Array.isArray(glossary) ? glossary : [glossary]).map(glossItem).filter(Boolean);
  return `<div class="yentry">
    <div class="yhead" lang="ja">${esc(expr)}${rd && rd !== expr ? `<span class="yrd">【${esc(rd)}】</span>` : ''}${tagChips(defTags, tags)}${tagChips(termTags, tags)}</div>
    <ol class="ygloss ${items.length === 1 ? 'single' : ''}" lang="ja">${items.map((h) => `<li>${h}</li>`).join('')}</ol>
  </div>`;
}

function lowerBound(arr, x) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

export class YomiDict {
  constructor(meta, idx, readFile) {
    this.meta = meta;
    this.idx = idx;
    this.readFile = readFile;
    this.css = [BASE_CSS, meta.yomiCss || ''];
    this.banks = new Map();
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
  keyOf(i) { return this.idx.heads[i]; }
  bankOf(id) {
    const s = this.idx.bankStarts;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= id) lo = m; else hi = m - 1; }
    return lo;
  }
  async bank(b) {
    if (!this.banks.has(b)) {
      const p = this.readFile(`bank_${b}.json`).then((f) => f.text()).then(JSON.parse);
      this.banks.set(b, p);
      p.catch(() => this.banks.delete(b));
      if (this.banks.size > 6) this.banks.delete(this.banks.keys().next().value);
    }
    return this.banks.get(b);
  }
  async row(id) {
    const b = this.bankOf(id);
    return (await this.bank(b))[id - this.idx.bankStarts[b]];
  }
  async lookup(n) {
    const ids = this.exact(n);
    const rows = await Promise.all(ids.map(async (id) => ({ id, r: await this.row(id) })));
    // higher score first, then dictionary order
    rows.sort((a, b) => (b.r[4] || 0) - (a.r[4] || 0) || a.id - b.id);
    return rows.map(({ id, r }) => ({ key: this.keyOf(id), html: entryHtml(r, this.idx.format, this.idx.tags) }));
  }
  async resource(path) {
    const k = path.replace(/^\/+/, '');
    if (this.urls.has(k)) return this.urls.get(k);
    let url = null;
    try {
      const f = await this.readFile('m_' + encodeURIComponent(k));
      const ext = k.split('.').pop().toLowerCase();
      const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp',
        avif: 'image/avif', bmp: 'image/bmp', mp3: 'audio/mpeg', ogg: 'audio/ogg' }[ext] || '';
      url = URL.createObjectURL(new Blob([f], { type }));
    } catch { /* missing */ }
    this.urls.set(k, url);
    return url;
  }
  async resourceText() { return null; }
}
