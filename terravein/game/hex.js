// 乱数と六角マス（pointy-top, odd-r）の共通処理。

export function makeRng(seed) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // 途中保存用：乱数の進み具合を読み書きする
  rng.getState = () => a;
  rng.setState = (v) => { a = v >>> 0; };
  return rng;
}

export const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

export function weightedPick(rng, weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = rng() * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

function toCube(c, r) {
  const x = c - (r - (r & 1)) / 2;
  return [x, -x - r, r];
}

export function hexDist(c1, r1, c2, r2) {
  const [x1, y1, z1] = toCube(c1, r1);
  const [x2, y2, z2] = toCube(c2, r2);
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2), Math.abs(z1 - z2));
}

const ODD_DIRS = [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]];
const EVEN_DIRS = [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];

export function neighbors(c, r, cols, rows) {
  const out = [];
  for (const [dc, dr] of (r & 1) ? ODD_DIRS : EVEN_DIRS) {
    const nc = c + dc;
    const nr = r + dr;
    if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) out.push([nc, nr]);
  }
  return out;
}
