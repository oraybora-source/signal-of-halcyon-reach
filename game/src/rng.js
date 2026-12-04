// Seeded RNG (mulberry32). All randomness in the game flows through
// one seeded stream created at world creation, so a ?shot= capture
// with a fixed seed always renders the same frame. Math.random is
// never used by the game.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer in [min, max] from a stream.
export function intInRange(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Float in [min, max) from a stream.
export function floatInRange(rng, min, max) {
  return min + rng() * (max - min);
}

// Pick one element from an array using a stream.
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
