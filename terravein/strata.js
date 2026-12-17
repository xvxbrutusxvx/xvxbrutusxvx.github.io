// 地層の描画（旧 v3 の絵柄。段階2.5）。
// - 地の土は旧 v3 と同じ作り：2px の細かいドットで、波打つ多色の層・層の境目の明暗・うねる縞。
//   列ごとの地層の割合の色を、うっすら重ねる。
// - 灰色の岩も鉱石と同じ作り：角ばった灰色の石がいくつか地層に埋まる（旧のごつごつ岩は浮いて見えたため 12/10 に変更）。
// - 鉱石は「地層に埋まった宝石の粒」。1マス1個の扱いは変わらず、粒の並び方だけマスごとに7種類から選ぶ。
//   隣の同じ色の鉱石とは、境目にも粒を置いて1本の鉱脈に見せる。
// - 立体感はドットの描き込みではなく、光と疑似的な影で出す（右下への落ち影・左上からの光・深さの陰り・
//   斜めの光の筋・霧・ほこり）。光は加算で重ねる。

import { COLORS, PRIMARIES } from './game/config.js';
import { COLORS as OLD_COLORS, STRATA_LAYERS, hexToRgb } from './src/palette.js';
import {
  COLS, ROWS, K, HEX_R, STRATA_TOP, LEFT_W, SCREEN_H,
  cellCenter, colLeft, COL_W,
} from './layout.js';

const R = HEX_R;
const SD = 3; // 地の土のドット（12/14：大地の一枚絵・鉱石とそろえて 3px）
const D = 3;  // 岩・鉱石のドット（旧と同じ 3px）

// 決まった乱数（同じマスはいつも同じ模様）
export function hash(a, b, s = 0) {
  let h = (a * 374761393 + b * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hexPath(ctx, x, y, rad) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const px = x + rad * Math.cos(a);
    const py = y + rad * Math.sin(a);
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

export const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
export const css = ([r, g, b], a = 1) => `rgba(${r},${g},${b},${a})`;
export const shade = (hex, t) => css(mixRgb(rgb(hex), t < 0 ? [0, 0, 0] : [255, 255, 255], Math.abs(t)));

// 列の割合（赤黄青）を1つの色にまとめる
export function mixColor(mix) {
  const sum = PRIMARIES.reduce((s, c) => s + (mix?.[c] ?? 0), 0) || 1;
  const acc = [0, 0, 0];
  for (const c of PRIMARIES) {
    const [r, g, b] = rgb(COLORS[c].fill);
    const w = (mix?.[c] ?? 0) / sum;
    acc[0] += r * w; acc[1] += g * w; acc[2] += b * w;
  }
  return acc.map(Math.round);
}

const blank = (w, h) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
};

// ---- 地の土（旧 buildStrataAndCaveCanvases と同じ式） ----
const STRATA_H = SCREEN_H - STRATA_TOP;
const SPAN = 1.7; // 画面の地層の高さの何倍で、旧の6層ぶんになるか（上から4層ほどが見える）
const LAYERS = STRATA_LAYERS.map((l) => ({
  base: hexToRgb(l.base), band: hexToRgb(l.band), light: hexToRgb(l.light), dark: hexToRgb(l.dark), pebble: hexToRgb(l.pebble),
}));
const asArr = (c) => [c.r, c.g, c.b];
const TINT = 0.1; // 列の割合の色をどれだけ重ねるか

// その高さの層（岩のふち取り・小石の色に使う）
function layerAt(y) {
  const rel = Math.max(0, Math.min(1, (y - STRATA_TOP) / (STRATA_H * SPAN)));
  return STRATA_LAYERS[Math.min(STRATA_LAYERS.length - 1, Math.floor(rel * (STRATA_LAYERS.length - 1)))];
}

// 層ごとの5段の色（暗い→明るい）。大地の一枚絵と同じく、明るさで段を選び、境目は市松に散らす
const RAMPS = LAYERS.map((l) => [asArr(l.dark), mixRgb(asArr(l.dark), asArr(l.base), 0.5), asArr(l.base), asArr(l.band), asArr(l.light)]);
const BAYER = [[0, 0.5], [0.75, 0.25]];
// 月の光の向き（右上から。landscape.js の L と同じ）
const LIGHT = (() => { const v = [0.62, -0.42, 0.66]; const m = Math.hypot(...v); return v.map((a) => a / m); })();
function vnoise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// 地の土：旧と同じ波打つ層の並びを、3px のドットと「高さ＋月の光の陰影」で描く（12/14 案A）。
// 層の上の縁は段になって光を受け、下は陰になる。層の中は横に伸びた起伏と縞で、ところどころ石英の筋が走る。
let earthCache = null;
let earthKey = '';
function earthCanvas(game) {
  const key = JSON.stringify(game.mix);
  if (earthCache && earthKey === key) return earthCache;
  const gw = Math.ceil(LEFT_W / SD);
  const gh = Math.ceil(STRATA_H / SD);
  const seed = 101;
  const tints = Array.from({ length: K }, (_, k) => mixColor(game.mix[k]));
  // 旧の式（2px 単位）で層の位置を決める
  const O = 2;
  const spanGy = (STRATA_H / O) * SPAN;
  const startGy = -6;
  const info = new Array(gw * gh);
  const H = new Float32Array(gw * gh);
  for (let v = 0; v < gh; v++) for (let u = 0; u < gw; u++) {
    const gx = (u * SD + SD / 2) / O, gy = (v * SD + SD / 2) / O;
    const depthNorm = (gy - startGy) / spanGy;
    const warp = Math.sin(gx * 0.0085 + depthNorm * 4.2 + seed * 0.17) * 1.8;
    const ampVar = 0.65 + 0.55 * Math.sin(gx * 0.0052 - depthNorm * 2.7 + seed * 0.41);
    const wave = (Math.sin(gx * 0.013 + warp + seed * 0.3) * 20
      + Math.cos(gx * 0.031 - depthNorm * 3.1 - seed * 0.7) * 9.5
      + Math.sin(gx * 0.071 + gy * 0.012 + seed) * 4.0) * ampVar;
    const rel = Math.max(0, Math.min(1, (gy - startGy + wave) / spanGy));
    const f = rel * (LAYERS.length - 1);
    const idx = Math.min(LAYERS.length - 1, Math.floor(f));
    const frac = f - idx;
    const ripple = Math.sin((gy + wave * 0.88) * (0.20 + 0.06 * Math.sin(gx * 0.01)) + Math.sin(gx * 0.021 + gy * 0.008) * 2.2);
    const x = u * SD, y = v * SD;
    // 高さ：横に伸びた起伏＋縞のうね＋層の上の縁の段
    let h = vnoise(x * 0.018, y * 0.06, 5) * 3.2 + vnoise(x * 0.05, y * 0.14, 6) * 1.2 + ripple * 0.7;
    if (idx > 0 && frac < 0.1) h += 2.6 * (1 - frac / 0.1);
    let quartz = false;
    if (rel > 0.42 && rel < 0.86) {
      const q = Math.abs(Math.sin((gx * 0.03 + gy * 0.065) + Math.sin(gx * 0.015) * 3.0));
      if (q < 0.05) quartz = true;
    }
    info[v * gw + u] = { idx, frac, quartz, tex: vnoise(x * 0.2, y * 0.3, 7) - 0.5 };
    H[v * gw + u] = h;
  }
  const hAt = (u, v) => H[Math.max(0, Math.min(gh - 1, v)) * gw + Math.max(0, Math.min(gw - 1, u))];
  const flat = LIGHT[2];
  const img = new ImageData(gw, gh);
  const d = img.data;
  for (let v = 0; v < gh; v++) for (let u = 0; u < gw; u++) {
    const it = info[v * gw + u];
    const nx = -(hAt(u + 1, v) - hAt(u - 1, v)) / 2;
    const ny = -(hAt(u, v + 1) - hAt(u, v - 1)) / 2;
    const dd = (nx * LIGHT[0] + ny * LIGHT[1] + LIGHT[2]) / Math.hypot(nx, ny, 1);
    const shadeV = 0.5 + (dd - flat) * 1.8 + it.tex * 0.18;
    const k = Math.max(0, Math.min(4, Math.floor(shadeV * 5 + BAYER[v & 1][u & 1] * 0.45 - 0.22)));
    let c = it.quartz ? (k >= 2 ? [218, 226, 242] : [150, 160, 186]) : RAMPS[it.idx][k];
    const col = Math.max(0, Math.min(K - 1, Math.floor((u * SD - colLeft(0)) / COL_W)));
    c = mixRgb(c, tints[col], TINT);
    const p = (v * gw + u) * 4;
    d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
  }
  const small = blank(gw, gh);
  const sc = small.getContext('2d');
  sc.putImageData(img, 0, 0);
  // 小石：影は左下、光は右上
  for (let i = 0; i < 34; i++) {
    const px = Math.floor(hash(i, 1, 443) * (gw - 10)) + 5;
    const py = Math.floor(4 + hash(i, 2, 443) * (gh - 10));
    const l = layerAt(STRATA_TOP + py * SD);
    const pw = i % 3 === 0 ? 3 : 2;
    sc.fillStyle = l.dark; sc.fillRect(px - 1, py + 1, pw, 1);
    sc.fillStyle = l.pebble; sc.fillRect(px, py, pw, 1);
    sc.fillStyle = l.light; sc.fillRect(px + pw - 1, py, 1, 1);
  }
  // 表土のすぐ下に伸びる木の根
  sc.fillStyle = '#4a2e1e';
  for (let i = 0; i < 22; i++) {
    let rx = Math.floor(hash(i, 1, 801) * (gw - 14)) + 7;
    let ry = 0;
    const len = 4 + Math.floor(hash(i, 2, 801) * 8);
    for (let st = 0; st < len; st++) {
      sc.fillRect(rx, ry, 1, 1);
      if (hash(i, st, 809) > 0.6) rx += hash(st, i, 811) > 0.5 ? 1 : -1;
      ry += 1;
    }
  }
  const cv = blank(LEFT_W, STRATA_H);
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.drawImage(small, 0, 0, gw * SD, gh * SD);
  earthCache = cv;
  earthKey = key;
  return cv;
}

// ---- 鉱石：地層に埋まった宝石の粒 ----
const ORE = {};
// 混色の鉱石（紫・橙・緑）も同じ作り。ステージ2から地層に混ざる（config の strata.mixedOre）
for (const k of [...PRIMARIES, 'purple', 'orange', 'green']) {
  const c = OLD_COLORS[k];
  // X：いちばん深い陰（暗い色をさらに沈めた色）。12/14 ユーザー「ぼこぼこに。影の多い所と少ない所のメリハリ」
  const x = asArr(hexToRgb(c.dark)).map((v, i) => Math.round(v * 0.5 + [14, 8, 22][i] * 0.5));
  ORE[k] = { X: `rgb(${x.join(',')})`, D: c.dark, B: c.base, L: c.light, W: '#ffffff', glow: c.glow || c.base };
}

// 粒の形。X=深い陰 D=暗 B=地 L=明 W=光（. は透明）。光は右上から（12/14：大地の月の光とそろえる。下で左右を反転）
// 12/14：ごつごつした面で光の当たる側と陰の側をはっきり分ける（陰の側は深い陰まで落とす）
const GRAIN = {
  big5: ['.LWB.', 'LWLBD', 'LLBDX', 'BBDDX', '.DXX.'],
  big4: ['.WB.', 'LWBD', 'BBDX', '.DX.'],
  mid3: ['.WB', 'LBD', 'BX.'],
  small: ['LB', 'DX'],
  tiny: ['L'],
};

// 粒の並び（マスの中心からのずれ。ドット単位）。マスごとにどれか1つ＋左右反転
const SETS = [
  // ばらばら
  [['big4', -3, -3], ['mid3', 2, -5], ['mid3', -6, 2], ['small', 3, 1], ['small', -1, 3], ['tiny', 5, -2]],
  [['big4', -1, -2], ['mid3', -6, -4], ['small', 4, -4], ['mid3', 3, 3], ['small', -5, 3], ['tiny', -2, -5]],
  // ぎゅっと詰まった塊
  [['big4', -4, -3], ['mid3', 1, -5], ['big4', 0, -1], ['mid3', -5, 1], ['small', 4, -2], ['small', -1, 3], ['tiny', -6, -4], ['tiny', 5, 3]],
  // 細かい粒がたくさん
  [['small', -5, -5], ['tiny', -1, -6], ['small', 3, -5], ['tiny', 6, -2], ['small', -7, -1], ['mid3', -2, -2], ['small', 2, -1], ['tiny', -4, 3], ['small', 0, 3], ['small', 5, 2], ['tiny', -1, 6]],
  // 大粒が2つ
  [['big4', -5, -4], ['big4', 1, 0], ['small', 3, -5], ['tiny', -4, 3], ['tiny', 6, 4], ['tiny', -1, -6]],
  // ふちに寄って集まる
  [['big4', 1, -5], ['mid3', -3, -4], ['small', 5, -1], ['small', 1, -1], ['tiny', -4, 0], ['tiny', -3, 4], ['small', -6, -2]],
  // 大粒1つと、まわりの小粒
  [['big5', -2, -2], ['small', -6, -5], ['tiny', 4, -5], ['small', 5, 1], ['tiny', -6, 3], ['tiny', 0, 5]],
];

// 灰色の岩：鉱石と同じ作りの「地層に埋まった石」。大小の角ばった石がいくつか埋まる。
// 石の色は少し青みのある灰色（暖かい地層の色から浮かず、鉱石とも見分けやすい）。K=ひび
const STONE = { D: '#3b3b48', B: '#666675', L: '#9898a6', W: '#b9b9c4', K: '#262630' };
// 光の当たる上の面（L）・正面（B）・陰の右面（D）に分けた、角ばった塊。K=ひび
Object.assign(GRAIN, {
  rock11: ['..LLLLBB...', '.LLWLLLBB..', 'LLLLLLLBBD.', 'LLLLLLBBBDD', 'BBBBBBKBDDD', 'BBBBBBBKDDD', 'BBBKBBBDDD.', '.DDDDDDDD..'],
  rock8: ['.LLLB...', 'LWLLBB..', 'LLLLBBBD', 'BBBBBBDD', 'BBKBBBDD', 'BBBKBDD.', '.DDDDD..'],
  rock5: ['LLB..', 'LLBBD', 'BBBDD', '.DDD.'],
  pebble: ['LB', 'BD'],
});
// 光を右上からにするため、粒の形を左右反転しておく
for (const k of Object.keys(GRAIN)) GRAIN[k] = GRAIN[k].map((row) => [...row].reverse().join(''));
// 奥のものから順に描く（あとの石が手前に重なる）
const STONE_SETS = [
  [['rock5', 2, -7], ['rock11', -6, -4], ['pebble', 5, 3], ['tiny', -7, 4]],
  [['rock8', -7, -6], ['pebble', 5, -6], ['rock8', 0, -2], ['tiny', -5, 4]],
  [['rock5', -8, -6], ['rock11', -5, -3], ['pebble', 6, -3]],
  [['rock8', -1, -7], ['rock11', -7, -1], ['pebble', 5, 2]],
];
function paintStone(ctx, x, y, c, r, pal = STONE) {
  const rim = layerAt(y).dark;
  const set = STONE_SETS[Math.floor(hash(c, r, 91) * STONE_SETS.length)];
  const mir = hash(c, r, 92) < 0.5;
  set.forEach(([k, dx, dy]) => {
    const w = GRAIN[k][0].length;
    const ax = mir ? -dx - w + 1 : dx;
    grain(ctx, k, snap(x) + ax * D, snap(y) + dy * D, pal, rim, null, k.startsWith('rock') ? 2 : 1);
  });
}

// 色の岩脈（ステージ4から）：灰色の石に、その色が少し染みて、ひびが光る色の筋になる
const tintHex = (a, b, t) => css(mixRgb(rgb(a), rgb(b), t));
const VEIN_STONE = Object.fromEntries(PRIMARIES.map((k) => {
  const o = OLD_COLORS[k];
  return [k, { D: tintHex(STONE.D, o.dark, 0.55), B: tintHex(STONE.B, o.base, 0.5), L: tintHex(STONE.L, o.light, 0.45), W: tintHex(STONE.W, o.light, 0.5), K: o.light, streak: o.light, deep: o.dark }];
}));
// 爆ぜ石（ステージ5から）：炭のように黒い丸い石。ひびの奥が熾火のように橙に光る
const BURST = { D: '#1c1820', B: '#342e3a', L: '#524a58', W: '#6e6676', K: '#ff9a3c' };
const EMBER = [[0, -3, 'Y'], [0, -2, 'O'], [-1, -1, 'O'], [0, -1, 'Y'], [1, 0, 'O'], [0, 0, 'Y'], [-1, 1, 'O'], [-2, 2, 'O'], [2, 1, 'O'], [3, 2, 'O'], [1, 2, 'O']];
function paintBurst(ctx, x, y, c, r) {
  const rim = layerAt(y).dark;
  const mir = hash(c, r, 96) < 0.5;
  grain(ctx, 'rock11', snap(x) - 5 * D, snap(y) - 4 * D, BURST, rim, null, 2);
  for (const [i, j, k] of EMBER) {
    ctx.fillStyle = k === 'Y' ? '#ffe08a' : '#ff8a2c';
    ctx.fillRect(snap(x) + (mir ? -i : i) * D, snap(y) + j * D, D, D);
  }
}

// 色の岩脈の光る筋（左下から右上へ、少し折れながら走る）
const STREAK = [[-5, 3], [-4, 3], [-3, 2], [-2, 1], [-1, 1], [0, 0], [1, -1], [2, -1], [3, -2], [4, -3], [5, -3]];
function paintVein(ctx, x, y, c, r, color) {
  const pal = VEIN_STONE[color];
  paintStone(ctx, x, y, c, r, pal);
  const mir = hash(c, r, 93) < 0.5;
  const oy = Math.round((hash(c, r, 94) - 0.5) * 4);
  for (const [i, j] of STREAK) {
    const px = snap(x) + (mir ? -i : i) * D;
    const py = snap(y) + (j + oy) * D;
    ctx.fillStyle = pal.deep; ctx.fillRect(px - D, py + D, D, D); // 筋の下の陰
    ctx.fillStyle = pal.streak; ctx.fillRect(px, py, D, D);
  }
}

// 粒を1つ描く：左下の落ち影 ＋ 岩がふちをつかむ縁取り（その層の暗い色。右上の縁だけ月の光で明るい）＋ 粒
const RIM_LIGHT = 'rgba(214,230,255,0.38)';
function grain(ctx, kind, gx, gy, o, rim, glints, drop = 1) {
  const rows = GRAIN[kind];
  const h = rows.length;
  const w = rows[0].length;
  const on = (i, j) => j >= 0 && j < h && i >= 0 && i < w && rows[j][i] !== '.';
  ctx.fillStyle = 'rgba(8,5,12,0.58)';
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) ctx.fillRect(gx + (i - drop) * D, gy + (j + drop) * D, D, D);
  ctx.fillStyle = rim;
  for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
    if (on(i, j)) continue;
    if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) ctx.fillRect(gx + i * D, gy + j * D, D, D);
  }
  ctx.fillStyle = RIM_LIGHT;
  for (let j = -1; j < h; j++) for (let i = 0; i <= w; i++) {
    if (on(i, j)) continue;
    if (on(i - 1, j) || on(i, j + 1)) ctx.fillRect(gx + i * D, gy + j * D, D, D);
  }
  // 左下の縁は岩のくぼみの陰で暗く（粒が地層から盛り上がって見える）
  ctx.fillStyle = 'rgba(8,5,12,0.4)';
  for (let j = 0; j <= h; j++) for (let i = -1; i < w; i++) {
    if (on(i, j)) continue;
    if (on(i + 1, j) || on(i, j - 1)) ctx.fillRect(gx + i * D, gy + j * D, D, D);
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = rows[j][i];
    if (ch === '.') continue;
    ctx.fillStyle = o[ch];
    ctx.fillRect(gx + i * D, gy + j * D, D, D);
    if (ch === 'W' && glints) glints.push([gx + i * D, gy + j * D]);
  }
}

const snap = (v) => Math.round(v / D) * D;

function paintOre(ctx, x, y, color, c, r, glints) {
  const o = ORE[color];
  const rim = layerAt(y).dark;
  const set = SETS[Math.floor(hash(c, r, 61) * SETS.length)];
  const mir = hash(c, r, 62) < 0.5;
  set.forEach(([k, dx, dy], i) => {
    const w = GRAIN[k][0].length;
    const jx = hash(c * 7 + i, r, 63) < 0.3 ? 1 : 0;
    const ax = mir ? -dx - w + 1 - jx : dx + jx;
    grain(ctx, k, snap(x) + ax * D, snap(y) + dy * D, o, rim, i === 0 ? glints : null);
  });
}

// 晶洞（ステージ3から）：灰色の硬い殻に包まれた結晶。殻のすき間から中の結晶が少しのぞく。
// ひびが入ると殻が割れて、中の結晶がむき出しになる（まわりに殻のかけらが残る）
const CRACK = ['K...', '.K..', '.KK.', '...K', '...K'];
function paintGeode(ctx, x, y, cell, c, r, glints) {
  const o = ORE[cell.color];
  const rim = layerAt(y).dark;
  if (!cell.cracked) {
    paintStone(ctx, x, y, c, r);
    grain(ctx, 'big4', snap(x) - 2 * D, snap(y) - 2 * D, o, STONE.K, glints);
    grain(ctx, 'tiny', snap(x) + 3 * D, snap(y) + 2 * D, o, STONE.K, null);
    return;
  }
  paintOre(ctx, x, y, cell.color, c, r, glints);
  const mir = hash(c, r, 95) < 0.5;
  [['rock5', -8, -7], ['pebble', 5, -7], ['rock5', 4, 3], ['pebble', -8, 4]].forEach(([k, dx, dy]) => {
    const w = GRAIN[k][0].length;
    grain(ctx, k, snap(x) + (mir ? -dx - w + 1 : dx) * D, snap(y) + dy * D, STONE, rim, null, 2);
  });
  // 割れ目
  ctx.fillStyle = STONE.K;
  CRACK.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'K') ctx.fillRect(snap(x) + (mir ? 3 - i : i) * D - 2 * D, snap(y) + j * D - 3 * D, D, D); }));
}

// 隣り合う同じ色の鉱石の境目に置く粒（1本の鉱脈に見せる）
function paintSeam(ctx, a, b, color, c, r) {
  const o = ORE[color];
  const rim = layerAt((a.y + b.y) / 2).dark;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const t = hash(c, r, 70);
  grain(ctx, t < 0.5 ? 'small' : 'mid3', snap(mx - D), snap(my - D), o, rim, null);
  grain(ctx, 'tiny', snap(mx + (t - 0.5) * 14), snap(my + 7 - t * 10), o, rim, null);
}

// 隣のマス（行ずらしの六角）
function neighbors(c, r) {
  const odd = r & 1;
  return [
    [c - 1, r], [c + 1, r],
    [c - 1 + odd, r - 1], [c + odd, r - 1],
    [c - 1 + odd, r + 1], [c + odd, r + 1],
  ];
}

// 掘ったあと：地層はそのまま、鉱石の粒が取れたあとのくぼみが残る（粒と同じ場所・同じ形）。
// くぼみは右上の内側が影、左下の内側が光を受ける（月の光が右上から）。ところどころに小さなかけらが残る。
function pocket(ctx, kind, gx, gy, lay) {
  const rows = GRAIN[kind];
  const h = rows.length;
  const w = rows[0].length;
  const on = (i, j) => j >= 0 && j < h && i >= 0 && i < w && rows[j][i] !== '.';
  const lit = css(asArr(hexToRgb(lay.light)), 0.75);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!on(i, j)) continue;
    if (!on(i + 1, j) || !on(i, j - 1)) ctx.fillStyle = 'rgba(10,6,8,0.62)';
    else if (!on(i - 1, j) || !on(i, j + 1)) ctx.fillStyle = lit;
    else ctx.fillStyle = 'rgba(20,12,14,0.42)';
    ctx.fillRect(gx + i * D, gy + j * D, D, D);
  }
}
function paintDug(ctx, x, y, color, c, r) {
  const lay = layerAt(y);
  const set = SETS[Math.floor(hash(c, r, 61) * SETS.length)];
  const mir = hash(c, r, 62) < 0.5;
  set.forEach(([k, dx, dy], i) => {
    const w = GRAIN[k][0].length;
    const jx = hash(c * 7 + i, r, 63) < 0.3 ? 1 : 0;
    const ax = mir ? -dx - w + 1 - jx : dx + jx;
    const gx = snap(x) + ax * D;
    const gy = snap(y) + dy * D;
    pocket(ctx, k, gx, gy, lay);
    // 取り残しの小さなかけら
    if (ORE[color] && k !== 'tiny' && hash(c, r, 64 + i) < 0.3) {
      ctx.globalAlpha = 0.8;
      grain(ctx, 'tiny', gx + D, gy + (GRAIN[k].length - 1) * D, ORE[color], lay.dark, null);
      ctx.globalAlpha = 1;
    }
  });
}

// ---- 列の上の帯：その列の土の割合（赤黄青） ----
function drawMixBands(ctx, game) {
  for (let k = 0; k < K; k++) {
    const x = Math.round(colLeft(k)) + 9;
    const w = Math.round(COL_W) - 18;
    const y = STRATA_TOP - 3;
    const m = game.mix[k];
    const sum = PRIMARIES.reduce((s, c) => s + (m?.[c] ?? 0), 0) || 1;
    ctx.fillStyle = 'rgba(10,7,5,0.8)';
    ctx.fillRect(x - 3, y - 3, w + 6, 12);
    let cx = x;
    for (const c of PRIMARIES) {
      const cw = Math.round((w * (m?.[c] ?? 0)) / sum);
      ctx.fillStyle = COLORS[c].fill;
      ctx.fillRect(cx, y, cw, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(cx, y, cw, 3);
      cx += cw;
    }
  }
}

// ---- 描画 ----
let glintList = []; // きらめきの場所（画面の座標）

export function drawStrata(ctx, game, { bands = true } = {}) {
  const cells = game.board.cells;
  const earth = earthCanvas(game);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(earth, 0, STRATA_TOP);
  ctx.beginPath();
  ctx.rect(0, STRATA_TOP, LEFT_W, STRATA_H);
  ctx.clip();

  // 1. 掘ったあと・岩・面ごとのうっすらした明暗
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = cells[r][c];
    const { x, y } = cellCenter(c, r);
    ctx.save();
    hexPath(ctx, x, y, R * 1.025);
    ctx.clip();
    if (cell.broken) {
      paintDug(ctx, x, y, cell.color, c, r);
    } else {
      const facet = hash(c, r, 19);
      if (facet > 0.62 || facet < 0.34) {
        const g = ctx.createLinearGradient(x - R, y - R, x + R, y + R);
        if (facet > 0.62) { g.addColorStop(0, 'rgba(255,246,224,0.11)'); g.addColorStop(1, 'rgba(255,246,224,0.01)'); }
        else { g.addColorStop(0, 'rgba(14,10,22,0.02)'); g.addColorStop(1, 'rgba(14,10,22,0.14)'); }
        ctx.fillStyle = g;
        ctx.fillRect(x - R, y - R, R * 2, R * 2);
      }
      if (cell.vein) { if (cell.veinColor) paintVein(ctx, x, y, c, r, cell.veinColor); else paintStone(ctx, x, y, c, r); }
      if (cell.burst) paintBurst(ctx, x, y, c, r);
    }
    ctx.restore();
  }

  // 2. 鉱石の粒と、同じ色どうしの境目の粒
  glintList = [];
  const live = (c, r) => r >= 0 && r < ROWS && c >= 0 && c < COLS && cells[r][c].color && !cells[r][c].broken;
  const shell = (x) => x.geode && !x.cracked; // 殻に包まれたままの晶洞（境目の粒は出さない）
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!live(c, r) || shell(cells[r][c])) continue;
    const color = cells[r][c].color;
    const a = cellCenter(c, r);
    for (const [nc, nr] of neighbors(c, r)) {
      if (!live(nc, nr) || cells[nr][nc].color !== color || shell(cells[nr][nc])) continue;
      if (nr < r || (nr === r && nc < c)) continue;
      paintSeam(ctx, a, cellCenter(nc, nr), color, c * 31 + nc, r * 17 + nr);
    }
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!live(c, r)) continue;
    const cell = cells[r][c];
    const { x, y } = cellCenter(c, r);
    const gl = [];
    ctx.save();
    hexPath(ctx, x, y, R * 1.025);
    ctx.clip();
    if (cell.geode) paintGeode(ctx, x, y, cell, c, r, gl);
    else paintOre(ctx, x, y, cell.color, c, r, gl);
    ctx.restore();
    for (const [gx, gy] of gl) glintList.push({ x: gx, y: gy, color: cell.color, ph: hash(c, r, 33) });
  }
  // 部品・レリックのマスは光るので、毎フレーム day.js（drawLoot）が描く

  paintVeil(ctx, STRATA_TOP);
  ctx.restore();

  if (bands) drawMixBands(ctx, game);
}

// 3. 列の境目の点線と、4. 深さの陰り・左上から差す光（旧 drawStrataOpticalVeil）。top：地層の上の端
function paintVeil(ctx, top) {
  const bottom = top + STRATA_H;
  ctx.save();
  ctx.fillStyle = 'rgba(255,225,170,0.08)';
  for (let k = 1; k < K; k++) {
    const x = Math.round(colLeft(k) / SD) * SD;
    for (let y = top + 4; y < bottom; y += 8) ctx.fillRect(x, y, SD, SD);
  }
  const depth = ctx.createLinearGradient(0, top, 0, bottom);
  depth.addColorStop(0, 'rgba(8, 6, 14, 0.36)');
  depth.addColorStop(0.08, 'rgba(10, 8, 18, 0.12)');
  depth.addColorStop(0.55, 'rgba(10, 10, 22, 0.22)');
  depth.addColorStop(1, 'rgba(6, 6, 16, 0.46)');
  ctx.fillStyle = depth;
  ctx.fillRect(0, top, LEFT_W, STRATA_H);
  ctx.globalCompositeOperation = 'soft-light';
  const sun = ctx.createLinearGradient(LEFT_W, top, LEFT_W * 0.25, bottom); // 右上から差す光
  sun.addColorStop(0, 'rgba(255, 240, 214, 0.2)');
  sun.addColorStop(0.5, 'rgba(200, 195, 210, 0.05)');
  sun.addColorStop(1, 'rgba(16, 20, 44, 0.3)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, top, LEFT_W, STRATA_H);
  ctx.restore();
}

// 鉱石のない地の土だけの地層（作業場エレベーターで潜るあいだに流れていく土）
export function strataBackdrop(game) {
  const cv = blank(LEFT_W, STRATA_H);
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.drawImage(earthCanvas(game), 0, 0);
  paintVeil(c, 0);
  return cv;
}

// 鉱石の光（加算）：ほのかな発光と、ときどき光るきらめき
export function drawStrataLights(ctx, game, now) {
  const cells = game.board.cells;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = cells[r][c];
      if (cell.burst && !cell.broken) {
        // 爆ぜ石：熾火の光が、息をするように強くなったり弱くなったりする
        const { x, y } = cellCenter(c, r);
        const g = ctx.createRadialGradient(x, y, 1, x, y, R * 0.9);
        g.addColorStop(0, `rgba(255,150,60,${0.22 + 0.14 * Math.sin(now * 0.005 + hash(c, r, 32) * 6.28)})`);
        g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - R, y - R, R * 2, R * 2);
        continue;
      }
      if (cell.veinColor && cell.vein) {
        // 色の岩脈の筋が、ほのかに光る
        const { x, y } = cellCenter(c, r);
        const g = ctx.createRadialGradient(x, y, 2, x, y, R);
        g.addColorStop(0, css(rgb(ORE[cell.veinColor].glow), 0.14 + 0.06 * Math.sin(now * 0.002 + hash(c, r, 31) * 6.28)));
        g.addColorStop(1, css(rgb(ORE[cell.veinColor].glow), 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - R, y - R, R * 2, R * 2);
        continue;
      }
      if (!cell.color || cell.broken) continue;
      const { x, y } = cellCenter(c, r);
      const pulse = 0.75 + 0.25 * Math.sin(now * 0.0011 + hash(c, r, 30) * 6.28);
      const g = ctx.createRadialGradient(x, y, 2, x, y, R * 1.1);
      // 殻に包まれた晶洞はほのかに、ひびが入ると強く光る
      const glowA = cell.geode ? (cell.cracked ? 0.45 : 0.12) : 0.3;
      g.addColorStop(0, css(rgb(ORE[cell.color].glow), glowA * pulse));
      g.addColorStop(1, css(rgb(ORE[cell.color].glow), 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - R * 1.2, y - R * 1.2, R * 2.4, R * 2.4);
    }
  }
  // きらめき：大きい粒の光る点が、ときどき十字に光る
  for (const gl of glintList) {
    const t = (now * 0.00017 + gl.ph * 7) % 1;
    if (t > 0.08) continue;
    const a = Math.sin((t / 0.08) * Math.PI);
    ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
    ctx.fillRect(gl.x, gl.y - D, D, 3 * D);
    ctx.fillRect(gl.x - D, gl.y, 3 * D, D);
    ctx.fillStyle = css(rgb(ORE[gl.color].glow), 0.5 * a);
    ctx.fillRect(gl.x, gl.y - 3 * D, D, 2 * D);
    ctx.fillRect(gl.x, gl.y + 2 * D, D, 2 * D);
    ctx.fillRect(gl.x - 3 * D, gl.y, 2 * D, D);
    ctx.fillRect(gl.x + 2 * D, gl.y, 2 * D, D);
  }
  ctx.restore();
}

// ---- 空気の光：斜めの光の筋・霧・ほこり（旧 drawGodRays / drawAtmosphericMist / drawDustMotes の夜） ----
const MOTES = Array.from({ length: 46 }, (_, i) => ({
  x: hash(i, 1, 901) * LEFT_W,
  y: hash(i, 2, 901) * SCREEN_H,
  vx: (hash(i, 3, 901) - 0.5) * 0.12,
  vy: -0.03 - hash(i, 4, 901) * 0.08,
  size: 0.8 + hash(i, 5, 901) * 1.2,
  phase: hash(i, 6, 901) * 6.28,
  sparkle: hash(i, 7, 901) < 0.25,
}));

export function drawAtmosphere(ctx, now, { groundY = STRATA_TOP } = {}) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, LEFT_W, SCREEN_H);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  // 斜めの光の筋（夜は青白い月の光）
  const rayH = groundY * 1.18;
  const rays = [{ x: LEFT_W * 0.24, w: 135, p: 0 }, { x: LEFT_W * 0.56, w: 165, p: 1.7 }, { x: LEFT_W * 0.86, w: 130, p: 3.1 }];
  for (const ray of rays) {
    const pulse = 0.78 + 0.22 * Math.sin(now * 0.0012 + ray.p);
    const g = ctx.createLinearGradient(ray.x, 0, ray.x - 65, rayH);
    g.addColorStop(0, `rgba(185, 214, 255, ${0.06 * pulse})`);
    g.addColorStop(1, 'rgba(130, 170, 235, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ray.x - ray.w * 0.5, 0);
    ctx.lineTo(ray.x + ray.w * 0.5, 0);
    ctx.lineTo(ray.x + ray.w * 0.2 - 75, rayH);
    ctx.lineTo(ray.x - ray.w * 0.8 - 75, rayH);
    ctx.closePath();
    ctx.fill();
  }
  // 霧：地面のあたりを流れる白い霧と、深いところの紫のもや
  const drift = Math.sin(now * 0.00042) * 100;
  const m1 = ctx.createRadialGradient(LEFT_W * 0.34 + drift, groundY - 20, 20, LEFT_W * 0.34 + drift, groundY - 20, 420);
  m1.addColorStop(0, 'rgba(216, 236, 255, 0.06)');
  m1.addColorStop(1, 'rgba(170, 205, 248, 0)');
  ctx.fillStyle = m1;
  ctx.fillRect(0, 0, LEFT_W, SCREEN_H);
  const m2 = ctx.createRadialGradient(LEFT_W * 0.7 - drift * 0.6, STRATA_TOP + 30, 10, LEFT_W * 0.7 - drift * 0.6, STRATA_TOP + 30, 300);
  m2.addColorStop(0, 'rgba(216, 236, 255, 0.045)');
  m2.addColorStop(1, 'rgba(170, 205, 248, 0)');
  ctx.fillStyle = m2;
  ctx.fillRect(0, 0, LEFT_W, SCREEN_H);
  const m3 = ctx.createLinearGradient(0, SCREEN_H - 110, 0, SCREEN_H);
  m3.addColorStop(0, 'rgba(180, 90, 140, 0)');
  m3.addColorStop(1, 'rgba(190, 95, 135, 0.08)');
  ctx.fillStyle = m3;
  ctx.fillRect(0, SCREEN_H - 110, LEFT_W, 110);
  // ほこり（光る粒がゆっくり漂う）
  ctx.globalCompositeOperation = 'lighter';
  for (const m of MOTES) {
    const x = (((m.x + m.vx * now * 0.06) % LEFT_W) + LEFT_W) % LEFT_W;
    const y = (((m.y + m.vy * now * 0.06) % SCREEN_H) + SCREEN_H) % SCREEN_H;
    const tw = 0.5 + 0.5 * Math.sin(now * 0.0028 + m.phase);
    const a = 0.1 + 0.34 * tw;
    ctx.fillStyle = y < groundY ? `rgba(210, 232, 255, ${a})` : `rgba(255, 248, 222, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, m.size, 0, Math.PI * 2);
    ctx.fill();
    if (m.sparkle && tw > 0.82) {
      const sr = (tw - 0.82) * 24;
      ctx.strokeStyle = `rgba(255, 252, 236, ${(tw - 0.82) * 3.8})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - sr, y); ctx.lineTo(x + sr, y);
      ctx.moveTo(x, y - sr); ctx.lineTo(x, y + sr);
      ctx.stroke();
    }
  }
  ctx.restore();
}

