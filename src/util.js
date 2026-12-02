// Seeded random numbers. City tiles reseed before building so a tile looks the same every time it streams in.
let state = 20261201;
export function seed(n) { state = (n | 0) ^ 0x5bd1e995; }
export function rng() {
  state |= 0; state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rand = (a, b) => a + rng() * (b - a);
export const randi = (a, b) => a + Math.floor(rng() * (b - a));
export const pick = (arr) => arr[Math.floor(rng() * arr.length)];
export function hash2(x, z) {
  let h = Math.imul((x * 100) | 0, 374761393) ^ Math.imul((z * 100) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
