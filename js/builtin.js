// Built-in open dictionary (Wiktionary-derived), loaded from ./data.
export class Builtin {
  async load() {
    const [idx, heads, meta] = await Promise.all([
      fetch('data/index.txt').then((r) => r.text()),
      fetch('data/heads.txt').then((r) => r.text()),
      fetch('data/meta.json').then((r) => r.json()),
    ]);
    this.meta = meta;
    this.keys = [];
    this.vals = [];
    for (const line of idx.split('\n')) {
      const t = line.indexOf('\t');
      if (t < 0) continue;
      this.keys.push(line.slice(0, t));
      this.vals.push(line.slice(t + 1));
    }
    this.words = [];
    this.readings = [];
    this.scores = [];
    this.kinds = [];
    for (const line of heads.split('\n')) {
      if (!line) continue;
      const [w, r, s, k] = line.split('\t');
      this.kinds.push(k || '');
      this.words.push(w);
      this.readings.push(r);
      this.scores.push(+s || 0);
    }
    this.shards = new Map();
  }
  lb(x) {
    let lo = 0, hi = this.keys.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] < x) lo = m + 1; else hi = m; }
    return lo;
  }
  exact(n) {
    const i = this.lb(n);
    if (this.keys[i] !== n) return [];
    return this.vals[i].split(',').map(Number).sort((a, b) => this.scores[b] - this.scores[a]);
  }
  prefix(n, limit) {
    const out = [];
    for (let i = this.lb(n); i < this.keys.length && this.keys[i].startsWith(n) && out.length < limit; i++) {
      if (this.keys[i] === n) continue;
      for (const id of this.vals[i].split(',').map(Number)) if (!out.includes(id)) out.push(id);
    }
    return out.slice(0, limit);
  }
  head(id) { return { id, w: this.words[id], r: this.readings[id] }; }
  idOfWord(w, n) {
    return this.exact(n).find((id) => this.words[id] === w);
  }
  async record(id) {
    const s = Math.floor(id / this.meta.shard);
    if (!this.shards.has(s)) {
      const p = fetch(`data/e/${s}.json`).then((r) => { if (!r.ok) throw new Error('网络错误'); return r.json(); });
      this.shards.set(s, p);
      p.catch(() => this.shards.delete(s));
    }
    return (await this.shards.get(s))[id % this.meta.shard];
  }
}
