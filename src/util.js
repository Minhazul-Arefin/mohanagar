export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = mulberry32(20261201);
export const rand = (a, b) => a + rng() * (b - a);
export const randi = (a, b) => a + Math.floor(rng() * (b - a));
export const pick = (arr) => arr[Math.floor(rng() * arr.length)];
export function hash2(x, z) {
  let h = Math.imul((x * 100) | 0, 374761393) ^ Math.imul((z * 100) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
