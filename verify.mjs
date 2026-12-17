import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const here = import.meta.dirname;
const src = fs.readFileSync(path.join(here, 'main.ts'), 'utf8');

function runMain(inputBuf, tmpBase) {
  const indir = path.join(tmpBase, 'input');
  const outdir = path.join(tmpBase, 'output');
  fs.mkdirSync(indir, { recursive: true });
  fs.mkdirSync(outdir, { recursive: true });
  fs.writeFileSync(path.join(indir, 'case.in'), inputBuf);
  const adjusted = src.replaceAll("'/input'", JSON.stringify(indir)).replaceAll("'/output'", JSON.stringify(outdir));
  const tmpMain = path.join(tmpBase, 'main.mjs');
  fs.writeFileSync(tmpMain, adjusted);
  execFileSync('node', ['--no-warnings', tmpMain], { stdio: 'ignore' });
  return fs.readFileSync(path.join(outdir, 'case.out'), 'utf8');
}

let failures = 0;

// ---- 1. examples ----
const cases = ['ex1-brief', 'ex2-edges', 'ex3-few', 'p1-practice'];
for (const id of cases) {
  const inp = fs.readFileSync(path.join(here, 'examples/input', id + '.in'));
  const ref = fs.readFileSync(path.join(here, 'examples/reference', id + '.out'), 'utf8');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
  const got = runMain(inp, tmp);
  if (got !== ref) {
    failures++;
    console.log(`FAIL ${id}:\n--- got ---\n${got}\n--- ref ---\n${ref}`);
  } else {
    console.log(`ok example ${id}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- 2. naive reference ----
function naive(text) {
  const words = text.match(/[a-z]+/g) || [];
  const m = new Map();
  for (const w of words) m.set(w, (m.get(w) || 0) + 1);
  const arr = [...m.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return arr.slice(0, 10).map(([w, c]) => `${w} ${c}`).join('\n') + (arr.length ? '\n' : '');
}

// ---- 3. random cross-checks ----
const WS = [' ', '  ', '\t', '\n', '\r\n', '\r', ' \t ', '\n\r\n'];
function randWord(rng, maxLen) {
  const len = 1 + Math.floor(rng() * maxLen);
  let s = '';
  for (let i = 0; i < len; i++) s += String.fromCharCode(97 + Math.floor(rng() * 26));
  return s;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let checked = 0;
const N_RAND = 350;
for (let t = 0; t < N_RAND; t++) {
  const rng = mulberry32(0xC0FFEE + t);
  const mode = t % 7;
  let words = [];
  let maxLen = 5;
  if (mode === 0) { words = []; }                              // empty
  else if (mode === 1) { words = [randWord(rng, 5)]; }        // single word
  else if (mode === 2) { maxLen = 3000; for (let i = 0; i < 30; i++) words.push(randWord(rng, 3000)); } // long words
  else if (mode === 3) { const w = randWord(rng, 4); for (let i = 0; i < 100; i++) words.push(rng() < 0.8 ? w : randWord(rng, 4)); } // heavy ties
  else if (mode === 4) { for (let i = 0; i < 60; i++) words.push(randWord(rng, 3)); } // many ties short alpha
  else if (mode === 5) { for (let i = 0; i < 200; i++) words.push(randWord(rng, 8)); }
  else { for (let i = 0; i < 50; i++) words.push(randWord(rng, 12)); }
  let text = '';
  // leading/trailing whitespace sometimes
  if (rng() < 0.5) text += WS[Math.floor(rng() * WS.length)];
  for (let i = 0; i < words.length; i++) {
    text += words[i];
    if (i < words.length - 1 || rng() < 0.5) text += WS[Math.floor(rng() * WS.length)];
  }
  const exp = naive(text);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
  const got = runMain(Buffer.from(text, 'latin1'), tmp);
  if (got !== exp) {
    failures++;
    console.log(`FAIL random #${t} (mode ${mode}):\n--- got ---\n${got}\n--- exp ---\n${exp}\n--- input ---\n${JSON.stringify(text.slice(0, 400))}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  checked++;
}
console.log(`random cross-checks: ${checked}/${N_RAND} done, ${failures} total failures so far`);

// ---- 4. timing p1-practice (best of 5), real paths style via temp ----
const p1 = fs.readFileSync(path.join(here, 'examples/input', 'p1-practice.in'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
const indir = path.join(tmp, 'input'); const outdir = path.join(tmp, 'output');
fs.mkdirSync(indir); fs.mkdirSync(outdir);
fs.writeFileSync(path.join(indir, 'p1-practice.in'), p1);
const adjusted = src.replaceAll("'/input'", JSON.stringify(indir)).replaceAll("'/output'", JSON.stringify(outdir));
const tmpMain = path.join(tmp, 'main.mjs');
fs.writeFileSync(tmpMain, adjusted);
let best = Infinity;
for (let i = 0; i < 5; i++) {
  const t0 = process.hrtime.bigint();
  execFileSync('node', ['--no-warnings', tmpMain], { stdio: 'ignore' });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (ms < best) best = ms;
}
console.log(`p1-practice best of 5: ${best.toFixed(1)} ms`);
fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`FAILURES: ${failures}`); process.exit(1); }
console.log('ALL PASS');
