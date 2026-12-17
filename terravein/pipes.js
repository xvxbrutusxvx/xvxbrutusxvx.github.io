// 作業場の盤面の絵：部品を「管」と「機械」として描く（12/11 ユーザー：四角い箱ではなくパイプやろ過器に）。
// 組み合わせごとの絵は用意しない。どの部品も流れはマスの下の真ん中から入り、上の真ん中へ出るので、
// 部品ごとに「入口から出口までの管の道筋」を描けば、隣の部品や空きマスのまっすぐな管と同じ位置でつながる。
// 管の中には、その流れから降る雨の色の水が流れて見える。

import { drawWater } from './water.js';
import { slab, dropShadow } from './mat.js';

// 12/14：部品も大地と同じ描き方（3px のドットの管・右上からの光・左下の影）で確定

export const PW = 12; // 管の太さ

const IRON = { out: '#353a49', // 縁取り（12/14：黒が濃いので淡く。前は #1b1d25）
  body: '#56607a', dim: '#3e4556', hi: '#a3b0c6', lo: '#30364a' };

function strokePts(ctx, pts, width, color, dx = 0, dy = 0) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
  ctx.stroke();
}

// 鉄の管（3px のドット。右上の側が明るく、左下へ影。曲がり角は鉄の継ぎ手）
export function drawPipe(ctx, pts, { dim = false } = {}) {
  drawRichPipe(ctx, pts, dim);
}

// ---- 3px のドットの管 ----
// 管の中心線からの「ずれ」の向きで明るさを決める（右上の側が明るく、左下の側が暗い）。左下へ影。
// 形ごとに一度だけ描いて使い回す
const PIPE_CACHE = new Map();
const LP = [0.6, -0.8];
const IRON5 = ['#171b25', '#2b3242', '#434d63', '#647189', '#9aa8c0'];
const DIM5 = ['#171b25', '#252b38', '#353d4e', '#4a5468', '#6c7890'];
function drawRichPipe(ctx, pts, dim) {
  const key = (dim ? 'd' : 'b') + pts.map((p) => p.map(Math.round).join(',')).join(';');
  let c = PIPE_CACHE.get(key);
  if (!c) { c = paintRichPipe(pts, dim); PIPE_CACHE.set(key, c); }
  ctx.drawImage(c.cv, c.x, c.y);
  for (let i = 1; i < pts.length - 1; i++) slab(ctx, pts[i][0] - 9, pts[i][1] - 9, 18, 18, 'iron', { base: dim ? 0.3 : 0.5 });
}
function nearest(pts, x, y) {
  let best = { d: Infinity, ox: 0, oy: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const ox = x - (ax + dx * t), oy = y - (ay + dy * t);
    const d = Math.hypot(ox, oy);
    if (d < best.d) best = { d, ox, oy };
  }
  return best;
}
function paintRichPipe(pts, dim) {
  const half = PW / 2;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.floor((Math.min(...xs) - half - 12) / 3) * 3, y0 = Math.floor((Math.min(...ys) - half - 12) / 3) * 3;
  const x1 = Math.max(...xs) + half + 12, y1 = Math.max(...ys) + half + 12;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((x1 - x0) / 3) * 3; cv.height = Math.ceil((y1 - y0) / 3) * 3;
  const g = cv.getContext('2d');
  const R = dim ? DIM5 : IRON5;
  const inside = (x, y, r) => nearest(pts, x, y).d <= r;
  for (let v = 0; v < cv.height; v += 3) for (let u = 0; u < cv.width; u += 3) {
    const x = x0 + u + 1.5, y = y0 + v + 1.5;
    const n = nearest(pts, x, y);
    if (n.d <= half + 0.5) {
      const t = (n.ox * LP[0] + n.oy * LP[1]) / half; // -1 左下 〜 +1 右上
      let k = 2 + Math.round(t * 1.2);
      if (t > 0.25 && t < 0.7) k = 4;
      g.fillStyle = R[Math.max(0, Math.min(4, k))];
    } else if (n.d <= half + 3.5) g.fillStyle = '#2a2e3a';
    else if (inside(x + 4, y - 4, half + 3.5)) g.fillStyle = 'rgba(4,3,8,0.35)';
    else continue;
    g.fillRect(u, v, 3, 3);
  }
  return { cv, x: x0, y: y0 };
}

// つなぎ目の金具（部品の入口・出口）。種類の色の輪
export function drawFlange(ctx, x, y, color, light, horizontal = true) {
  const w = PW + 10;
  const h = 4;
  const [W, H] = horizontal ? [w, h] : [h, w];
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - W / 2 - 1, y - H / 2 - 1, W + 2, H + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - W / 2, y - H / 2, W, H);
  ctx.fillStyle = light;
  ctx.fillRect(x - W / 2, y - H / 2, W, 1);
}

// 管の中を流れる水（細い窓に雨の色、明るい粒が流れの向きへ動く）
export function drawLiquid(ctx, pts, color, light, now) {
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  strokePts(ctx, pts, 6, color);
  ctx.setLineDash([3, 9]);
  ctx.lineDashOffset = -now * 0.035;
  strokePts(ctx, pts, 4, light);
  ctx.restore();
}

// ---------- 機械 ----------

// ガラスの筒（ろ過器）：中に入ってきた水、真ん中に網、上下に種類の色の帽子
// pig：網の手前（下）の入ってきた色、outPig：網を抜けたあと（上）の色
export function drawCanister(ctx, cx, cy, w, h, { pig = null, outPig = null, group, now = 0, seed = 0 } = {}) {
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  const cap = 6;
  dropShadow(ctx, x - 2, y - 2, w + 4, h + 4, { dx: -6, dy: 6, a: 0.36 });
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#141a28';
  ctx.fillRect(x, y + cap, w, h - cap * 2);
  const my = Math.round(cy);
  // 網より下は入ってきた色で満ちている。網を抜けた上は、取り除いたあとの色（何も残らなければ空）
  if (pig) drawWater(ctx, x + 2, my - 3, w - 4, y + h - cap - (my - 3), [{ pig, v: 1 }], 1, now, { seed, wave: 0 });
  if (outPig) drawWater(ctx, x + 2, y + cap, w - 4, my - 3 - (y + cap), [{ pig: outPig, v: 1 }], 0.7, now, { seed: seed + 5, wave: 1 });
  // 網
  ctx.fillStyle = 'rgba(210,220,235,0.55)';
  ctx.fillRect(x + 2, my - 3, w - 4, 1);
  ctx.fillRect(x + 2, my + 2, w - 4, 1);
  for (let xx = x + 3; xx < x + w - 2; xx += 4) ctx.fillRect(xx, my - 3, 1, 6);
  // ガラスの光
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.fillRect(x + w - 9, y + cap + 2, 3, h - cap * 2 - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + 3, y + cap + 2, 1, h - cap * 2 - 4);
  // 帽子
  for (const yy of [y, y + h - cap]) {
    ctx.fillStyle = group.color;
    ctx.fillRect(x - 2, yy, w + 4, cap);
    ctx.fillStyle = group.light;
    ctx.fillRect(x - 2, yy, w + 4, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x - 2, yy + cap - 1, w + 4, 1);
  }
}

// 釜（濃縮器）：横長の丸い胴、種類の色の帯、圧力計
export function drawBoiler(ctx, x, y, w, h, { group, now = 0 } = {}) {
  x = Math.round(x); y = Math.round(y);
  dropShadow(ctx, x, y, w, h, { dx: -6, dy: 6, a: 0.36 });
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - 2, y + 2, w + 4, h - 4);
  ctx.fillRect(x + 2, y - 2, w - 4, h + 4);
  // 胴：上が明るく下が暗い（横に寝た筒）
  const rows = Math.ceil(h / 2);
  for (let i = 0; i < rows; i++) {
    const v = i / (rows - 1);
    const l = 0.55 - Math.abs(v - 0.3) * 1.4;
    const c = l >= 0 ? mix([110, 86, 60], [214, 178, 120], l) : mix([110, 86, 60], [40, 28, 20], -l);
    ctx.fillStyle = `rgb(${c})`;
    ctx.fillRect(x, y + i * 2, w, 2);
  }
  // 端の丸み
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x, y, 4, h);
  ctx.fillRect(x + w - 4, y, 4, h);
  // 帯と鋲
  for (const bx of [x + 14, x + w - 20]) {
    ctx.fillStyle = group.color;
    ctx.fillRect(bx, y - 1, 6, h + 2);
    ctx.fillStyle = group.light;
    ctx.fillRect(bx, y - 1, 1, h + 2);
    for (let ry = y + 5; ry < y + h - 4; ry += 9) {
      ctx.fillStyle = '#2a2f3c'; ctx.fillRect(bx + 2, ry, 2, 2);
      ctx.fillStyle = '#ffe9b0'; ctx.fillRect(bx + 2, ry, 1, 1);
    }
  }
  // 圧力計（針がゆっくり揺れる）
  const gx = Math.round(x + w / 2 + 34);
  const gy = Math.round(y + h / 2);
  ctx.fillStyle = IRON.out;
  ctx.fillRect(gx - 9, gy - 7, 18, 14);
  ctx.fillRect(gx - 7, gy - 9, 14, 18);
  ctx.fillStyle = '#e8e0cc';
  ctx.fillRect(gx - 7, gy - 5, 14, 10);
  ctx.fillRect(gx - 5, gy - 7, 10, 14);
  const a = -2.2 + Math.sin(now * 0.002) * 0.35 + 1.6;
  ctx.strokeStyle = '#b8323c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gx, gy + 1);
  ctx.lineTo(gx + Math.cos(a) * 6, gy + 1 + Math.sin(a) * 6);
  ctx.stroke();
  ctx.fillStyle = '#2a2f3c';
  ctx.fillRect(gx - 1, gy, 2, 2);
}

// 縦の筒の釜（単色濃縮器）：縦に長い胴、色が渦を巻いて一色にまとまる窓
export function drawColumnTank(ctx, cx, y0, y1, { group, pig = null, now = 0 } = {}) {
  const w = 46;
  const x = Math.round(cx - w / 2);
  const y = Math.round(y0);
  const h = Math.round(y1 - y0);
  dropShadow(ctx, x, y, w, h, { dx: -6, dy: 6, a: 0.36 });
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  const cols = w / 2;
  for (let i = 0; i < cols; i++) {
    const u = (i + 0.5) / cols;
    const e = Math.abs(u - 0.5) * 2;
    let l = 0.3 - e * e * 1.3;
    if (u > 0.7 && u < 0.85) l += 0.5;
    const c = l >= 0 ? mix([110, 86, 60], [214, 178, 120], l) : mix([110, 86, 60], [40, 28, 20], -l);
    ctx.fillStyle = `rgb(${c})`;
    ctx.fillRect(x + i * 2, y, 2, h);
  }
  // 窓
  const wy = y + 14;
  const wh = h - 28;
  ctx.fillStyle = '#141a28';
  ctx.fillRect(x + 12, wy, w - 24, wh);
  if (pig) drawWater(ctx, x + 12, wy, w - 24, wh, [{ pig, v: 1 }], 0.9, now, { wave: 1, seed: 3 });
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(x + w - 17, wy + 2, 2, wh - 4);
  // 帯
  for (const by of [y + 4, y + h - 10]) {
    ctx.fillStyle = group.color;
    ctx.fillRect(x - 2, by, w + 4, 6);
    ctx.fillStyle = group.light;
    ctx.fillRect(x - 2, by, w + 4, 1);
  }
}

// 樽（貯め置き器）：木の板と、種類の色のたが
export function drawBarrel(ctx, cx, cy, w, h, { group, pig = null, now = 0 } = {}) {
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  dropShadow(ctx, x, y, w, h, { dx: -6, dy: 6, a: 0.36 });
  ctx.fillStyle = '#1a120c';
  ctx.fillRect(x - 2, y + 2, w + 4, h - 4);
  ctx.fillRect(x + 2, y - 2, w - 4, h + 4);
  const cols = w / 2;
  for (let i = 0; i < cols; i++) {
    const u = (i + 0.5) / cols;
    const e = Math.abs(u - 0.5) * 2;
    let l = 0.25 - e * e * 1.2;
    if (u > 0.7 && u < 0.82) l += 0.35;
    const c = l >= 0 ? mix([122, 80, 46], [206, 150, 92], l) : mix([122, 80, 46], [44, 26, 14], -l);
    ctx.fillStyle = `rgb(${c})`;
    // 胴のふくらみ：真ん中の段ほど横に広い
    ctx.fillRect(x + i * 2, y, 2, h);
    if (i % 6 === 5) { ctx.fillStyle = 'rgba(30,18,10,0.6)'; ctx.fillRect(x + i * 2, y + 2, 1, h - 4); }
  }
  // 上の口から、中に溜まった水が少し見える
  if (pig) {
    ctx.fillStyle = pig.dark;
    ctx.fillRect(x + 6, y + 2, w - 12, 4);
    const sh = Math.round(Math.sin(now * 0.004) * 2);
    ctx.fillStyle = pig.light;
    ctx.fillRect(x + w / 2 - 6 + sh, y + 3, 6, 1);
  }
  for (const hy of [y + 8, y + h - 14]) {
    ctx.fillStyle = group.color;
    ctx.fillRect(x - 2, hy, w + 4, 5);
    ctx.fillStyle = group.light;
    ctx.fillRect(x - 2, hy, w + 4, 1);
  }
}

// 分かれ目の弁（半分管・分配管・一色分配器）。丸いハンドル
export function drawValve(ctx, x, y, group, now = 0) {
  x = Math.round(x); y = Math.round(y);
  dropShadow(ctx, x - 10, y - 10, 20, 20, { dx: -5, dy: 5, a: 0.36 });
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - 11, y - 9, 22, 18);
  ctx.fillRect(x - 9, y - 11, 18, 22);
  ctx.fillStyle = group.color;
  ctx.fillRect(x - 9, y - 7, 18, 14);
  ctx.fillRect(x - 7, y - 9, 14, 18);
  ctx.fillStyle = group.light;
  ctx.fillRect(x - 7, y - 9, 14, 2);
  ctx.fillRect(x - 9, y - 7, 2, 6);
  // ハンドルのスポーク（ゆっくり回る）
  const a = now * 0.0012;
  ctx.fillStyle = IRON.out;
  for (let i = 0; i < 4; i++) {
    const t = a + (i * Math.PI) / 2;
    ctx.fillRect(Math.round(x + Math.cos(t) * 5) - 1, Math.round(y + Math.sin(t) * 5) - 1, 3, 3);
  }
  ctx.fillRect(x - 2, y - 2, 4, 4);
}

// 色の札：ろ過器が取り除く色（斜線つき）・分配器が選ぶ色
export function drawSwatch(ctx, x, y, fill, { removed = false } = {}) {
  x = Math.round(x); y = Math.round(y);
  ctx.fillStyle = IRON.out;
  ctx.fillRect(x - 1, y - 1, 14, 14);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, 10, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + 1, y + 1, 10, 2);
  if (removed) {
    ctx.fillStyle = '#10121a';
    for (let i = 0; i < 12; i++) ctx.fillRect(x + i, y + 11 - i, 2, 2);
  }
}

function mix(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',');
}
