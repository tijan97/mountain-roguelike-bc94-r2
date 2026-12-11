// A small seeded random number generator (mulberry32): the same seed builds the same
// pass, stages the same encounters and plays the same screenshots, which is what makes
// a run repeatable and the staged scenes honest renders of the real rules.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one of `list` with the seeded random. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** An integer in [min, max] with the seeded random. */
export function int(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}
