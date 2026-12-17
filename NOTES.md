# NOTES — Top-10 Word Frequency Sprint

## Design plan
- Read the single `/input/*.in` file once as a Buffer (`fs.readFileSync`).
- Single pass over bytes: a word is a maximal run of `a-z` (0x61-0x7A);
  manual loop tracking word `start`; on leaving a word, insert into table.
- Custom open-addressing table (linear probing):
  - Keys referenced by (start, length) into the shared buffer; never allocate
    per-occurrence strings.
  - Entry stores `start`, `len`, `count` (Int32Array) and a 32-bit hash
    (Uint32Array). On probe hit: compare hash, then full word bytes via a
    loop over the buffer — we never trust hash equality alone, so crafted
    collision pairs (FNV/djb2/sdbm/Java31/Murmur3...) are neutralised.
  - Growth: load factor > 0.7 -> double capacity, rehash using stored hashes.
- Top-10: v1 sorts all entries with (count desc, bytes asc) comparator;
  later pass replaces full sort with online top-10 selection.
- Output: single `fs.writeFileSync` of a preallocated Buffer (word bytes
  copied from input buffer, digits written manually).

## Timings (p1-practice, best of 5, node v24 local)
- v1 baseline: 300.4 ms — profile: node startup ~95ms, read 15ms, scan+insert
  62ms (non-inlined), sort 23ms, remainder per-run overhead & string building.
- pass 1: 126.3 ms — insert inlined into scan loop, grow() rehash without
  recursion, initial cap 64k (skips 2 grows at ~20-31k distinct), Uint32Array
  hashes, output built directly into a preallocated Buffer.
- pass 2: 123.9 ms — replaced full sort of ~20k entries with online top-10
  (binary-insert into a length-10 array during the final table scan).
  Measured floor (node startup + readFileSync only) is ~99-117 ms process
  overhead; main.ts is within ~10-25 ms of the achievable floor. Remaining
  in-process costs: read ~15 ms, scan+insert ~44 ms.

## Final verification
- Final run of verify.mjs against pass-2 main.ts: all 4 examples match the
  references byte-for-byte (ex1-brief, ex2-edges with CRLF/lone-CR/tabs,
  ex3-few <10 distinct words, p1-practice 1.37MB / 20k distinct / 210k words).
- 350/350 random cross-checks vs naive reference passed (empty input, single
  word, 3000-letter words, heavy ties, weird whitespace runs, leading/
  trailing whitespace, mixed CRLF/CR).
- Correctness is hash-collision-proof: full byte comparison on every probe
  hit regardless of hash function.
- p1-practice best of 5: 120.3 ms final (baseline v1 was 300.4 ms, ~2.5x
  faster). Process floor (node + readFileSync only) measured at ~99-117 ms,
  so algorithmic work is ~10-25 ms on top of irreducible startup cost —
  far under the 1.5 s cap even with 3x slower hardware.
