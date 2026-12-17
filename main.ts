import fs from 'node:fs';

// locate the single /input/*.in
const inDir = '/input';
let name = null;
for (const f of fs.readdirSync(inDir)) if (f.endsWith('.in')) { name = f; break; }
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;
const outDir = '/output';
const outPath = outDir + '/' + name.slice(0, -3) + '.out';

// open-addressing table (linear probing); entries: start, len, hash, count
let cap = 1 << 16;
let mask = cap - 1;
let size = 0;
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let counts = new Int32Array(cap);

function grow() {
  const oS = starts, oL = lens, oH = hashes, oC = counts;
  const oCap = cap;
  cap <<= 1; mask = cap - 1;
  starts = new Int32Array(cap); lens = new Int32Array(cap);
  hashes = new Uint32Array(cap); counts = new Int32Array(cap);
  const nS = starts, nL = lens, nH = hashes, nC = counts;
  size = 0;
  for (let i = 0; i < oCap; i++) {
    const il = oL[i];
    if (il === 0) continue;
    const is_ = oS[i], ih = oH[i], ic = oC[i];
    let q = ih & mask;
    while (nL[q] !== 0) {
      if (nH[q] === ih && nL[q] === il) {
        let ss = nS[q], e = true;
        for (let j = 0; j < il; j++) if (buf[is_ + j] !== buf[ss + j]) { e = false; break; }
        if (e) { nC[q] += ic; break; }
      }
      q = (q + 1) & mask;
    }
    if (nL[q] === 0) { nS[q] = is_; nL[q] = il; nH[q] = ih; nC[q] = ic; size++; }
  }
}

// main scan: word = maximal run of a-z; insert inlined
let ws = -1, h = 0;
let len = 0, hash = 0, idx = 0, s = 0, eq = true, c = 0;
for (let i = 0; i < n; i++) {
  c = buf[i];
  if (c >= 97 && c <= 122) {
    if (ws < 0) { ws = i; h = 0; }
    h = (Math.imul(h, 33) + c) | 0;
  } else if (ws >= 0) {
    len = i - ws; hash = h >>> 0; idx = hash & mask;
    while (lens[idx] !== 0) {
      if (hashes[idx] === hash && lens[idx] === len) {
        s = starts[idx]; eq = true;
        for (let j = 0; j < len; j++) if (buf[ws + j] !== buf[s + j]) { eq = false; break; }
        if (eq) { counts[idx]++; break; }
      }
      idx = (idx + 1) & mask;
    }
    if (lens[idx] === 0) {
      starts[idx] = ws; lens[idx] = len; hashes[idx] = hash; counts[idx] = 1;
      if (++size * 10 > cap * 7) grow();
    }
    ws = -1;
  }
}
if (ws >= 0) {
  len = n - ws; hash = h >>> 0; idx = hash & mask;
  while (lens[idx] !== 0) {
    if (hashes[idx] === hash && lens[idx] === len) {
      s = starts[idx]; eq = true;
      for (let j = 0; j < len; j++) if (buf[ws + j] !== buf[s + j]) { eq = false; break; }
      if (eq) { counts[idx]++; break; }
    }
    idx = (idx + 1) & mask;
  }
  if (lens[idx] === 0) {
    starts[idx] = ws; lens[idx] = len; hashes[idx] = hash; counts[idx] = 1;
    if (++size * 10 > cap * 7) grow();
  }
}

// top-10 selection during one table scan (no full sort)
// order: count desc, then word bytes asc
function cmpByte(a, b) {
  const la = lens[a], lb = lens[b], sa = starts[a], sb = starts[b];
  const m = la < lb ? la : lb;
  for (let i = 0; i < m; i++) {
    const d = buf[sa + i] - buf[sb + i];
    if (d !== 0) return d;
  }
  return la - lb;
}
function cmpEntry(a, b) {
  const d = counts[b] - counts[a];
  return d !== 0 ? d : cmpByte(a, b);
}

const top = [];  // sorted best-first, length <= 10
for (let i = 0; i < cap; i++) {
  if (lens[i] === 0) continue;
  const e = i;
  if (top.length < 10) {
    // insert in place
    let lo = 0, hi = top.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmpEntry(e, top[mid]) < 0) hi = mid; else lo = mid + 1;
    }
    top.splice(lo, 0, e);
  } else if (cmpEntry(e, top[9]) < 0) {
    top.pop();
    let lo = 0, hi = 9;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmpEntry(e, top[mid]) < 0) hi = mid; else lo = mid + 1;
    }
    top.splice(lo, 0, e);
  }
}

// build output directly into a buffer
let outLen = 0;
for (const e of top) {
  let v = counts[e], d = 1;
  while (v >= 10) { v = (v / 10) | 0; d++; }
  outLen += lens[e] + 2 + d;
}
const out = Buffer.allocUnsafe(outLen);
let p = 0;
for (const e of top) {
  const st = starts[e], ln = lens[e];
  buf.copy(out, p, st, st + ln);
  p += ln;
  out[p++] = 32;
  let v = counts[e];
  if (v === 0) { out[p++] = 48; }
  else {
    let t = v, d = 0;
    while (t > 0) { t = (t / 10) | 0; d++; }
    let q = p + d;
    while (v > 0) { out[--q] = 48 + (v % 10); v = (v / 10) | 0; }
    p += d;
  }
  out[p++] = 10;
}
fs.writeFileSync(outPath, out);
