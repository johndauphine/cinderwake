/** Seeded generator (mulberry32), so layouts and captures are repeatable. */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + (hi - lo) * rng();
  rng.int = (lo, hi) => Math.floor(rng.range(lo, hi + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  /** The seed of fork n, for work on a second thread. */
  rng.seedOf = (n) => (seed * 7919 + n * 104729) >>> 0;
  rng.fork = (n) => createRng(rng.seedOf(n));
  return rng;
}
