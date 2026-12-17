// 大地のジオラマ：7色 × Lv1〜5 ＝ 35片で、全体として1枚の絵になる（一枚絵は landscape.js）。
// 片ごとに置き場所は最初から決まっている。その色をそのステージ（Lv）で育てきると、絵のその場所にはまる。
// どの列で、どの順番で育てたかは関係ない。今育てている Lv の片は、半透明の姿で立つ。

import { COLORS } from './game/config.js';
import { drawLandPiece, SEEDS } from './landscape.js';

// 片の足もとは片の中心
export const ALL_PIECES = SEEDS.map((s) => ({ color: s.color, lv: s.lv, x: s.x, y: s.y }));
const findPiece = (color, lv) => ALL_PIECES.find((p) => p.color === color && p.lv === lv);
const placed = (p) => ({ ...p });

// 片を1つ描く。一枚絵の切り抜きは画面の座標で描く（p.x, p.y を動かしたときは、その分ずらす）
function drawPiece(ctx, p, now) {
  const s0 = findPiece(p.color, p.lv);
  ctx.save();
  ctx.translate(p.x - s0.x, p.y - s0.y);
  drawLandPiece(ctx, p.color, p.lv, now);
  ctx.restore();
}

// ---- 半透明の姿（今育てているLvの部品。12/11 ユーザー案） ----
// 部品ごとに小さなキャンバスへ描き、その色でうっすら染めておく。絵の上下左右の範囲（box）も測っておく。
const GW = 560;
const GH = 460;
const GFX = 280; // キャンバスの中の足もとの位置
const GFY = 320;
const GHOSTS = new Map();
function ghostOf(color, lv) {
  const key = `${color}:${lv}`;
  if (GHOSTS.has(key)) return GHOSTS.get(key);
  const p = placed(findPiece(color, lv));
  const c = document.createElement('canvas');
  c.width = GW;
  c.height = GH;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  drawPiece(g, { ...p, x: GFX, y: GFY }, 0);
  // 絵の範囲
  const data = g.getImageData(0, 0, GW, GH).data;
  let x0 = GW, x1 = 0, y0 = GH, y1 = 0;
  for (let y = 0; y < GH; y += 2) for (let x = 0; x < GW; x += 2) {
    if (data[(y * GW + x) * 4 + 3] < 20) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  // その色の光でうっすら染める
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = 0.55;
  g.fillStyle = COLORS[color]?.glow ?? '#ffffff';
  g.fillRect(0, 0, GW, GH);
  const o = { canvas: c, p, box: { x0: p.x + x0 - GFX, x1: p.x + x1 - GFX, y0: p.y + y0 - GFY, y1: p.y + y1 - GFY } };
  GHOSTS.set(key, o);
  return o;
}

export const GHOST_ALPHA = 0.55;
// 半透明の姿を1つ描く（dy：立ち上がるときの下へのずれ）
export function drawGhost(ctx, color, lv, alpha = GHOST_ALPHA, dy = 0) {
  const o = ghostOf(color, lv);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(o.canvas, Math.round(o.p.x - GFX), Math.round(o.p.y - GFY + dy));
  ctx.restore();
}

// 部品の絵の範囲（光が飛んでいく先・「クリア」を出す位置）
export function pieceBox(color, lv) {
  return ghostOf(color, lv).box;
}

// そのLvで、まだ育っていない部品（半透明で立てるもの）
export function ghostList(lv, got) {
  if (!lv) return [];
  return ALL_PIECES.filter((p) => p.lv === lv && !got(p.color, p.lv));
}
export const piecesOfLv = (lv) => ALL_PIECES.filter((p) => p.lv === lv);

// 育てきった部品を奥から順に描く。got(color, lv) が true のものを立てる。
// ghostLv があれば、そのLvのまだ育っていない部品を半透明で同じ並びに立てる。
export function drawDiorama(ctx, got, now, { ghostLv = null } = {}) {
  const list = ALL_PIECES.filter((p) => got(p.color, p.lv)).map(placed);
  const ghosts = ghostList(ghostLv, got).map((p) => ({ ...placed(p), ghost: true }));
  [...list, ...ghosts]
    .sort((a, b) => a.y - b.y)
    .forEach((p) => (p.ghost ? drawGhost(ctx, p.color, p.lv) : drawPiece(ctx, p, now)));
}
