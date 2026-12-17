// 作業場・シャワーなどの「物」を、大地の一枚絵と同じ描き方で塗る道具（12/14 案A）。
// - 1ドット＝3px。素材ごとに5段の色（暗い→明るい）を持ち、明るさで段を選ぶ（境目は市松に散らす）。
// - 光は右上の月から：上の面と右の縁が明るく、左と下が暗い。影は左下へ落ちる。

import { hash } from './strata.js';

export const S = 3;
export const snap = (v) => Math.round(v / S) * S;
// 外側の縁取りの濃さ（12/14 ユーザー「黒が濃いので少し淡く」：0.85 → 0.5）
const OUTLINE = 0.5;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const RAMP = {
  iron:     ['#171b25', '#2b3242', '#434d63', '#647189', '#9aa8c0'],
  brass:    ['#40260e', '#6e4a1c', '#a6782e', '#d6a84e', '#f6d88a'],
  wood:     ['#22150d', '#3a2417', '#583922', '#7a5132', '#a07048'],
  darkwood: ['#120c09', '#1c130e', '#281b13', '#36251a', '#4a3324'],
  stone:    ['#1e1c24', '#33303b', '#4b4754', '#68636f', '#8e8894'],
};
const RGB = Object.fromEntries(Object.entries(RAMP).map(([k, v]) => [k, v.map(hex)]));
const BAYER = [[0, 0.5], [0.75, 0.25]];
export const ramp = (name, k) => RGB[name][Math.max(0, Math.min(4, k))];

function noise1(x, y, s) {
  const xi = Math.floor(x), xf = x - xi, u = xf * xf * (3 - 2 * xf);
  const a = hash(xi, y, s), b = hash(xi + 1, y, s);
  return a + (b - a) * u;
}
function level(shade, i, j) {
  return Math.max(0, Math.min(4, Math.floor(shade * 5 + BAYER[j & 1][i & 1] * 0.45 - 0.22)));
}
function dot(ctx, c, x, y, a = 1) {
  ctx.fillStyle = a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  ctx.fillRect(x, y, S, S);
}

// 板・箱：上の段と右の縁が明るく、左と下が暗い。base は 0.1・0.3・0.5・0.7・0.9（5段の真ん中）のどれかにする。
// grain：横の木目の強さ。planks：何段ごとに板の継ぎ目を入れるか。rivets：鋲の間隔（ドット）。outline：外側に暗い縁
export function slab(ctx, x, y, w, h, name, { base = 0.5, grain = 0, planks = 0, vplanks = 0, rivets = 0, outline = true, seed = 0, alpha = 1 } = {}) {
  x = snap(x); y = snap(y);
  const nw = Math.max(1, Math.round(w / S)), nh = Math.max(1, Math.round(h / S));
  const R = RGB[name];
  if (outline) {
    ctx.fillStyle = `rgba(22,20,30,${OUTLINE * alpha})`;
    ctx.fillRect(x - S, y - S, (nw + 2) * S, (nh + 2) * S);
  }
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
    let s = base;
    // 段の真ん中に来るよう、0.2 きざみで明るさを足し引きする（段の境目で市松だらけにならないように）
    if (j === 0) s += 0.4;
    if (j === nh - 1 && nh > 1) s -= 0.2;
    if (i === nw - 1 && nw > 1) s += 0.2;
    if (i === 0 && nw > 1) s -= 0.2;
    if (grain) s += (noise1(i * 0.22 + seed * 7, j, 300 + seed) - 0.5) * grain;
    if (planks && j > 0 && j % planks === 0) s -= 0.4;
    if (planks && j % planks === 1) s += 0.12;
    if (vplanks && i > 0 && i % vplanks === 0) s -= 0.3;
    dot(ctx, R[level(s, x / S + i, y / S + j)], x + i * S, y + j * S, alpha);
  }
  if (rivets) for (let i = 2; i < nw - 1; i += rivets) {
    dot(ctx, R[0], x + (i - 1) * S, y + 2 * S, alpha);
    dot(ctx, R[4], x + i * S, y + S, alpha);
  }
}

// 縦の筒・柱：右寄りに映り込みの光、左の端が暗い
export function column(ctx, x, y, w, h, name, { base = 0.62, outline = true, alpha = 1 } = {}) {
  x = snap(x); y = snap(y);
  const nw = Math.max(1, Math.round(w / S)), nh = Math.max(1, Math.round(h / S));
  const R = RGB[name];
  if (outline) {
    ctx.fillStyle = `rgba(22,20,30,${OUTLINE * alpha})`;
    ctx.fillRect(x - S, y, (nw + 2) * S, nh * S);
  }
  for (let i = 0; i < nw; i++) {
    const u = (i + 0.5) / nw;
    let s = base - Math.abs(u - 0.55) * 0.7;
    if (u > 0.62 && u < 0.86) s += 0.4;
    for (let j = 0; j < nh; j++) dot(ctx, R[level(s, x / S + i, y / S + j)], x + i * S, y + j * S, alpha);
  }
}

// 横の筒：上が明るく下が暗い
export function rod(ctx, x, y, w, h, name, { base = 0.45, outline = true, alpha = 1 } = {}) {
  x = snap(x); y = snap(y);
  const nw = Math.max(1, Math.round(w / S)), nh = Math.max(1, Math.round(h / S));
  const R = RGB[name];
  if (outline) {
    ctx.fillStyle = `rgba(22,20,30,${OUTLINE * alpha})`;
    ctx.fillRect(x, y - S, nw * S, (nh + 2) * S);
  }
  for (let j = 0; j < nh; j++) {
    const v = (j + 0.5) / nh;
    let s = base - Math.abs(v - 0.4) * 0.8;
    if (v > 0.12 && v < 0.34) s += 0.4;
    for (let i = 0; i < nw; i++) dot(ctx, R[level(s, x / S + i, y / S + j)], x + i * S, y + j * S, alpha);
  }
}

// 左下へ落ちる影（物の形の箱をずらして薄く）
export function dropShadow(ctx, x, y, w, h, { dx = -6, dy = 6, a = 0.34 } = {}) {
  ctx.fillStyle = `rgba(4,3,8,${a})`;
  ctx.fillRect(snap(x + dx), snap(y + dy), snap(w), snap(h));
}
