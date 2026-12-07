// Minimal MDict (.mdx / .mdd) reader for the browser.
// Supports format versions 1.x and 2.x, zlib / LZO / uncompressed blocks,
// and "Encrypted=2" key-index encryption. Registration-key encryption
// (Encrypted bit 1) is not supported.

// ---------- RIPEMD-128 ----------
const RL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11, 8,
  3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6, 13, 11, 5, 12, 1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5, 6, 2];
const RR = [5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12, 6, 11, 3, 7, 0, 13, 5, 10, 14, 15, 8, 12, 4, 9, 1, 2,
  15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2, 10, 0, 4, 13, 8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10, 14];
const SL = [11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12,
  11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5, 11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12];
const SR = [8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11,
  9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5, 15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8];
const KL = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc];
const KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0];
function rf(j, x, y, z) {
  if (j < 16) return x ^ y ^ z;
  if (j < 32) return (x & y) | (~x & z);
  if (j < 48) return (x | ~y) ^ z;
  return (x & z) | (y & ~z);
}
const rol = (x, s) => (x << s) | (x >>> (32 - s));

export function ripemd128(msg) {
  const len = msg.length;
  const padLen = ((len + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(msg);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, (len * 8) >>> 0, true);
  dv.setUint32(padLen - 4, Math.floor(len / 0x20000000), true);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476;
  const X = new Array(16);
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) X[i] = dv.getUint32(off + i * 4, true);
    let A = h0, B = h1, C = h2, D = h3, Ap = h0, Bp = h1, Cp = h2, Dp = h3, T;
    for (let j = 0; j < 64; j++) {
      T = rol((A + rf(j, B, C, D) + X[RL[j]] + KL[j >> 4]) | 0, SL[j]);
      A = D; D = C; C = B; B = T;
      T = rol((Ap + rf(63 - j, Bp, Cp, Dp) + X[RR[j]] + KR[j >> 4]) | 0, SR[j]);
      Ap = Dp; Dp = Cp; Cp = Bp; Bp = T;
    }
    T = (h1 + C + Dp) | 0;
    h1 = (h2 + D + Ap) | 0;
    h2 = (h3 + A + Bp) | 0;
    h3 = (h0 + B + Cp) | 0;
    h0 = T;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [h0, h1, h2, h3].forEach((h, i) => ov.setUint32(i * 4, h >>> 0, true));
  return out;
}

function fastDecrypt(data, key) {
  const b = new Uint8Array(data);
  let prev = 0x36;
  for (let i = 0; i < b.length; i++) {
    const cur = b[i];
    let t = ((cur >> 4) | (cur << 4)) & 0xff;
    t = t ^ prev ^ (i & 0xff) ^ key[i % key.length];
    prev = cur;
    b[i] = t;
  }
  return b;
}

function mdxDecrypt(block) {
  const k = new Uint8Array(8);
  k.set(block.subarray(4, 8));
  k.set([0x95, 0x36, 0, 0], 4);
  const out = new Uint8Array(block.length);
  out.set(block.subarray(0, 8));
  out.set(fastDecrypt(block.subarray(8), ripemd128(k)), 8);
  return out;
}

// ---------- LZO1X ----------
export function lzo1xDecompress(src, outLen) {
  let out = new Uint8Array(Math.max(outLen, 16));
  let op = 0, ip = 0, t = 0, m;
  const ensure = (n) => {
    if (op + n > out.length) { const o2 = new Uint8Array((op + n) * 2); o2.set(out); out = o2; }
  };
  const lit = (n) => { ensure(n); for (let i = 0; i < n; i++) out[op++] = src[ip++]; };
  const copy = (pos, n) => { ensure(n); for (let i = 0; i < n; i++) out[op++] = out[pos++]; };
  let state = 0; // 0 = read instruction, 1 = first literal run, 2 = match (t set), 3 = match_next
  if (src[ip] > 17) {
    t = src[ip++] - 17;
    if (t < 4) state = 3; else { lit(t); state = 1; }
  }
  for (;;) {
    if (state === 0) {
      t = src[ip++];
      if (t >= 16) { state = 2; continue; }
      if (t === 0) { while (src[ip] === 0) { t += 255; ip++; } t += 15 + src[ip++]; }
      lit(t + 3);
      state = 1;
      continue;
    }
    if (state === 1) {
      t = src[ip++];
      if (t >= 16) { state = 2; continue; }
      m = op - 0x801 - (t >> 2) - (src[ip++] << 2);
      copy(m, 3);
      t = src[ip - 2] & 3;
      if (t === 0) { state = 0; continue; }
      state = 3;
      continue;
    }
    if (state === 2) {
      if (t >= 64) {
        m = op - 1 - ((t >> 2) & 7) - (src[ip++] << 3);
        t = (t >> 5) - 1;
      } else if (t >= 32) {
        t &= 31;
        if (t === 0) { while (src[ip] === 0) { t += 255; ip++; } t += 31 + src[ip++]; }
        m = op - 1 - ((src[ip] >> 2) + (src[ip + 1] << 6));
        ip += 2;
      } else if (t >= 16) {
        m = op - ((t & 8) << 11);
        t &= 7;
        if (t === 0) { while (src[ip] === 0) { t += 255; ip++; } t += 7 + src[ip++]; }
        m -= (src[ip] >> 2) + (src[ip + 1] << 6);
        ip += 2;
        if (m === op) break; // end of stream
        m -= 0x4000;
      } else {
        m = op - 1 - (t >> 2) - (src[ip++] << 2);
        copy(m, 2);
        t = src[ip - 2] & 3;
        if (t === 0) { state = 0; continue; }
        state = 3;
        continue;
      }
      copy(m, t + 2);
      t = src[ip - 2] & 3;
      if (t === 0) { state = 0; continue; }
      state = 3;
      continue;
    }
    // state 3: match_next — copy t literals then read next match
    lit(t);
    t = src[ip++];
    state = 2;
  }
  return out.subarray(0, op);
}

// ---------- block helpers ----------
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompressBlock(block, decompSize) {
  const type = block[0];
  const body = block.subarray(8);
  if (type === 0) return body;
  if (type === 1) return lzo1xDecompress(body, decompSize);
  if (type === 2) return inflate(body);
  throw new Error('未知的压缩格式: ' + type);
}

async function readBytes(blob, start, len) {
  return new Uint8Array(await blob.slice(start, start + len).arrayBuffer());
}

function parseHeaderXml(text) {
  const attrs = {};
  const re = /(\w+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(text))) attrs[m[1]] = m[2];
  return attrs;
}

function decodeHtmlEntities(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

function jsEncoding(enc, isMdd) {
  if (isMdd) return 'utf-16le';
  const e = (enc || 'UTF-8').toUpperCase();
  if (e === 'GBK' || e === 'GB2312' || e === 'GB18030') return 'gb18030';
  if (e === 'BIG5') return 'big5';
  if (e.startsWith('UTF-16')) return 'utf-16le';
  return 'utf-8';
}

/**
 * Parse an MDX/MDD file and return everything needed to look up records later.
 * The result is plain JSON (safe to store).
 * onProgress(fraction) is called while reading key blocks.
 */
export async function parseMdict(blob, isMdd, onProgress = () => {}) {
  let pos = 0;
  const hl = new DataView((await readBytes(blob, 0, 4)).buffer).getUint32(0, false);
  const hbytes = await readBytes(blob, 4, hl);
  const htext = new TextDecoder('utf-16le').decode(hbytes).replace(/\0+$/, '');
  const header = parseHeaderXml(htext);
  for (const k of Object.keys(header)) header[k] = decodeHtmlEntities(header[k]);
  pos = 4 + hl + 4;

  const version = parseFloat(header.GeneratedByEngineVersion || '2.0');
  const v2 = version >= 2;
  const W = v2 ? 8 : 4;
  const encrypted = header.Encrypted === 'Yes' ? 1 : header.Encrypted === 'No' ? 0 : parseInt(header.Encrypted || '0', 10) || 0;
  if (encrypted & 1) throw new Error('这个词典需要注册码（加密词典），暂不支持');
  const encoding = jsEncoding(header.Encoding, isMdd);
  const unit = encoding === 'utf-16le' ? 2 : 1;
  const dec = new TextDecoder(encoding);

  const readNum = (dv, o) => (W === 8 ? Number(dv.getBigUint64(o, false)) : dv.getUint32(o, false));

  // --- keyword section header ---
  const khLen = v2 ? 40 : 16;
  const kh = await readBytes(blob, pos, khLen);
  const khv = new DataView(kh.buffer);
  let o = 0;
  const numKeyBlocks = readNum(khv, o); o += W;
  const numEntries = readNum(khv, o); o += W;
  let kbInfoDecompSize = 0;
  if (v2) { kbInfoDecompSize = readNum(khv, o); o += W; }
  const kbInfoSize = readNum(khv, o); o += W;
  const kbSize = readNum(khv, o); o += W;
  pos += khLen + (v2 ? 4 : 0);

  // --- key block info ---
  let kbi = await readBytes(blob, pos, kbInfoSize);
  pos += kbInfoSize;
  if (v2) {
    if (encrypted & 2) kbi = mdxDecrypt(kbi);
    kbi = await decompressBlock(kbi, kbInfoDecompSize);
  }
  const kbiv = new DataView(kbi.buffer, kbi.byteOffset, kbi.byteLength);
  const blocks = [];
  o = 0;
  for (let i = 0; i < numKeyBlocks; i++) {
    o += W; // entries in block
    const fs = v2 ? kbiv.getUint16(o, false) : kbiv.getUint8(o); o += v2 ? 2 : 1;
    o += (fs + (v2 ? 1 : 0)) * unit;
    const ls = v2 ? kbiv.getUint16(o, false) : kbiv.getUint8(o); o += v2 ? 2 : 1;
    o += (ls + (v2 ? 1 : 0)) * unit;
    const comp = readNum(kbiv, o); o += W;
    const decomp = readNum(kbiv, o); o += W;
    blocks.push([comp, decomp]);
  }

  // --- key blocks ---
  const keys = new Array(numEntries);
  const starts = new Array(numEntries);
  let n = 0;
  let kpos = pos;
  for (let bi = 0; bi < blocks.length; bi++) {
    const [comp, decomp] = blocks[bi];
    const raw = await decompressBlock(await readBytes(blob, kpos, comp), decomp);
    kpos += comp;
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    let p = 0;
    while (p < raw.length) {
      const id = readNum(dv, p); p += W;
      let e = p;
      if (unit === 2) { while (e + 1 < raw.length && (raw[e] || raw[e + 1])) e += 2; }
      else { while (e < raw.length && raw[e]) e++; }
      keys[n] = dec.decode(raw.subarray(p, e));
      starts[n] = id;
      n++;
      p = e + unit;
    }
    if (bi % 20 === 0) onProgress(bi / blocks.length);
  }
  keys.length = n; starts.length = n;
  pos = kpos;

  // --- record section ---
  const rhLen = W * 4;
  const rh = await readBytes(blob, pos, rhLen);
  const rhv = new DataView(rh.buffer);
  const numRecBlocks = readNum(rhv, 0);
  const recInfoSize = readNum(rhv, W * 2);
  pos += rhLen;
  const ri = await readBytes(blob, pos, recInfoSize);
  const riv = new DataView(ri.buffer);
  pos += recInfoSize;
  const rec = { comp: [], decomp: [], fileOff: [], decompOff: [] };
  let fo = pos, dof = 0;
  for (let i = 0; i < numRecBlocks; i++) {
    const c = readNum(riv, i * 2 * W);
    const d = readNum(riv, i * 2 * W + W);
    rec.comp.push(c); rec.decomp.push(d); rec.fileOff.push(fo); rec.decompOff.push(dof);
    fo += c; dof += d;
  }
  const total = dof;

  // end offset of each record = next larger start (records never span blocks)
  const sortedStarts = Array.from(new Set(starts)).sort((a, b) => a - b);
  const nextOf = new Map();
  for (let i = 0; i < sortedStarts.length; i++) nextOf.set(sortedStarts[i], i + 1 < sortedStarts.length ? sortedStarts[i + 1] : total);
  const ends = starts.map((s) => {
    let e = nextOf.get(s);
    const b = findBlock(rec, s);
    const bEnd = rec.decompOff[b] + rec.decomp[b];
    return e > bEnd ? bEnd : e;
  });
  onProgress(1);
  return { header, version, encoding, keys, starts, ends, rec };
}

function findBlock(rec, off) {
  let lo = 0, hi = rec.decompOff.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rec.decompOff[mid] <= off) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Reads record bytes [start, end) using the stored block table. Keeps a small block cache. */
export class RecordReader {
  constructor(blob, rec) {
    this.blob = blob;
    this.rec = rec;
    this.cache = new Map();
  }
  async block(i) {
    if (this.cache.has(i)) return this.cache.get(i);
    const raw = await readBytes(this.blob, this.rec.fileOff[i], this.rec.comp[i]);
    const p = decompressBlock(raw, this.rec.decomp[i]);
    this.cache.set(i, p);
    if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value);
    return p;
  }
  async read(start, end) {
    const b = findBlock(this.rec, start);
    const data = await this.block(b);
    const base = this.rec.decompOff[b];
    return data.subarray(start - base, end - base);
  }
}
