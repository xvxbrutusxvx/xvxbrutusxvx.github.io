// 人（採掘師・住人）のドット絵を、大地の一枚絵と同じ描き方に（12/17 ユーザー：絵全体がリッチになって、人がぺたっと見える。
// 焚き火のそばの住人のように）。旧の絵（src/sprites.js）はそのまま使い、描いたあとに次を足す：
//   ・ドットごとの控えめな陰影：右上が空いている面は少し明るく、左下が空いている面は少し暗く。下のほうほど少し沈める
//   ・地面へ倒れる影と、右上の縁の光（lit.js。焚き火のそばの住人と同じ）

import { lit } from './lit.js';

const LIGHT = [255, 246, 226];
const DARK = [24, 18, 40];

let src = null;
let out = null;

// (x, y)：絵の中心（旧の絵と同じ）。dot：ドットの大きさ。paint(c)：旧の関数で c に描く
export function figure(ctx, x, y, paint, { dot = 3, shadow = 0.3 } = {}) {
  const box = { x: Math.round(x - 10 * dot), y: Math.round(y - 12 * dot), w: 20 * dot, h: 18 * dot };
  if (!src) {
    src = document.createElement('canvas');
    out = document.createElement('canvas');
  }
  for (const c of [src, out]) if (c.width !== box.w || c.height !== box.h) { c.width = box.w; c.height = box.h; }
  const s = src.getContext('2d', { willReadFrequently: true });
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.clearRect(0, 0, box.w, box.h);
  s.imageSmoothingEnabled = false;
  s.translate(-box.x, -box.y);
  paint(s);
  s.setTransform(1, 0, 0, 1, 0, 0);

  const W = box.w;
  const H = box.h;
  const img = s.getImageData(0, 0, W, H);
  const d = img.data;
  const solid = (px, py) => px >= 0 && py >= 0 && px < W && py < H && d[(py * W + px) * 4 + 3] > 0;
  let top = H;
  let bot = 0;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) if (d[(py * W + px) * 4 + 3] > 0) { if (py < top) top = py; if (py > bot) bot = py; }
  if (bot < top) return;
  const span = Math.max(1, bot - top);
  const res = new ImageData(new Uint8ClampedArray(d), W, H);
  const r = res.data;
  for (let py = top; py <= bot; py++) for (let px = 0; px < W; px++) {
    const i = (py * W + px) * 4;
    if (d[i + 3] === 0) continue;
    let t = 0; // +：明るく / −：暗く
    if (!solid(px + dot, py)) t += 0.1;
    if (!solid(px, py - dot)) t += 0.1;
    if (!solid(px - dot, py)) t -= 0.14;
    if (!solid(px, py + dot)) t -= 0.12;
    t -= 0.12 * ((py - top) / span);
    const to = t > 0 ? LIGHT : DARK;
    const k = Math.min(0.3, Math.abs(t));
    r[i] = d[i] + (to[0] - d[i]) * k;
    r[i + 1] = d[i + 1] + (to[1] - d[i + 1]) * k;
    r[i + 2] = d[i + 2] + (to[2] - d[i + 2]) * k;
  }
  out.getContext('2d').putImageData(res, 0, 0);
  // 影と縁の光は焚き火のそばの住人と同じ（足もと＝絵のいちばん下）
  lit(ctx, box, { x: Math.round(x), y: box.y + bot + 1 }, (c) => c.drawImage(out, box.x, box.y), { dot, shadow });
}
