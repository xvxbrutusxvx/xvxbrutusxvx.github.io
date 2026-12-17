// 一枚絵の大地（12/13）。
// 完成した大地を1枚の絵として描き、35片に切り分ける。育てきった片から、絵のその場所にはまっていく。
//
// 描き方（12/13 ユーザー「ドット絵を統一感のあるものに、ライティングや影でリッチに」）
//  - 大地全体を 1ドット＝3px の小さな絵（LW×LH）に描き、3倍に拡大して出す。地形も小物も同じドットの粗さになる。
//  - 地面は「種類ごとの5段の色」＋「高さ」で描く。高さから面の向きを出し、右上の月の光で明るさを決め、
//    その明るさで5段の色を選ぶ（ドット絵らしい段々の陰影。段の境目はうすく市松に散らす）。奥ほど夜のもやで青くかすむ。
//  - 立っている物（木・家・風車など）は、光と反対の左手前へ影を落とし、光の側の縁を1ドット明るくする。
//  - 窓・灯籠・噴水・水晶・大樹の光は、拡大したあとに加算の光で重ねる（旧 v3 と同じ光り方）。
//  - 片の領域は「いちばん近い片の中心」（奥行きは 2.4 倍で測る）。地面はその形で切り抜き、立っている物は足もとのある片のもの。
// 座標は画面そのまま（x：0〜1180、y：地平線 118 〜 手前 314）。

import { drawLandPropSprite } from './src/sprites.js';
import { HORIZON, GROUND_Y } from './layout.js';

const S = 3;                       // 1ドットの大きさ（旧 v3・地層と同じ）
const FRONT = GROUND_Y - 58;       // 大地の手前の端（ここより手前は雨の当たる帯）
const LW = Math.ceil(1180 / S);    // 小さな絵の幅
const LH = Math.ceil((FRONT + 6) / S);
const V0 = Math.floor(HORIZON / S); // 地面が始まる行

// ---- 色（暗い→明るいの5段）。夜の画面の上に夜のベールがかかるので、少し明るめ ----
const RAMP = {
  meadow:  ['#183a30', '#21503f', '#2c6650', '#3d8064', '#5ea07c'],
  forest:  ['#0e2a20', '#16402e', '#205a3e', '#317a52', '#4f9c68'],
  snow:    ['#6a78a0', '#8e9abf', '#b2bddd', '#d6def2', '#f6f9ff'], // 12/14 ユーザー「雪山を少し明るく」：暗い側を一段上げた
  frost:   ['#2a4450', '#365a66', '#46707a', '#5e8c94', '#86b0b4'],
  rock:    ['#262d44', '#363f5e', '#4c5880', '#6a78a4', '#93a0c8'],
  water:   ['#10304c', '#174670', '#22629a', '#3a86c0', '#8cc8f0'],
  bank:    ['#3a3024', '#56462e', '#7a6440', '#a08658', '#c8ac78'],
  wet:     ['#1a3a3a', '#24504a', '#2e6658', '#40806a', '#5e9e80'],
  flower:  ['#3a1a26', '#5c2434', '#8a3444', '#c24a5c', '#f2808e'],
  stem:    ['#1e3a26', '#2a4c30', '#365e3a', '#467446', '#5e9056'],
  lav:     ['#22183a', '#36285a', '#523e86', '#7458b2', '#a88ae0'],
  vine:    ['#241c30', '#33283f', '#443652', '#584868', '#746084'],
  gold:    ['#3c2c10', '#6a4c18', '#9a7226', '#cca23a', '#f2d46e'],
  wheat:   ['#33280f', '#5a4518', '#866624', '#b08c34', '#d8b452'],
  orch:    ['#1c2814', '#2a3c1c', '#3e5628', '#567234', '#76924a'],
  autumn:  ['#3a1418', '#5e2228', '#8c3634', '#c0543e', '#ec8256'],
  sunset:  ['#3e1c10', '#6a3018', '#a2522a', '#d8803e', '#f6b26a'],
  sunhill: ['#16280f', '#24401a', '#3a6028', '#558038', '#7aa452'],
  soil:    ['#3b241b', '#5a372b', '#7a4d38', '#8c5d41', '#a87454'],
};
const HAZE = [46, 60, 96]; // 奥のもやの色
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const RGB = Object.fromEntries(Object.entries(RAMP).map(([k, v]) => [k, v.map(hex)]));
const BAYER = [[0, 0.5], [0.75, 0.25]];

// 小さなゆらぎ（0〜1）
function rnd(a, b, s = 0) {
  let h = (a * 374761393 + b * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = rnd(xi, yi, s), b = rnd(xi + 1, yi, s), c = rnd(xi, yi + 1, s), d = rnd(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// 明るさ（0〜1）から5段の色を選ぶ（境目は市松に散らす）
function pick(ramp, shade, u, v) {
  const k = Math.max(0, Math.min(4, Math.floor(shade * 5 + BAYER[v & 1][u & 1] * 0.45 - 0.22)));
  return RGB[ramp][k];
}
const depthOf = (y) => Math.max(0, Math.min(1, (y - HORIZON) / (FRONT - HORIZON)));
function hazed(c, y, extra = 0) {
  const f = Math.min(0.8, (1 - depthOf(y)) ** 1.6 * 0.3 + extra);
  return [c[0] + (HAZE[0] - c[0]) * f, c[1] + (HAZE[1] - c[1]) * f, c[2] + (HAZE[2] - c[2]) * f];
}

// ---- 35片の中心（奥から手前へ5列。左は雪と森の山地、真ん中は川、右へ花・ぶどう・麦・果樹の里） ----
const R5 = 142, R4 = 180, R3 = 216, R2 = 252, R1 = 292;
export const SEEDS = [
  { color: 'white', lv: 5, x: 90, y: R5 }, { color: 'blue', lv: 5, x: 270, y: R5 }, { color: 'green', lv: 4, x: 450, y: R5 },
  { color: 'red', lv: 4, x: 620, y: R5 }, { color: 'orange', lv: 5, x: 800, y: R5 }, { color: 'yellow', lv: 5, x: 990, y: R5 },
  { color: 'purple', lv: 4, x: 1130, y: R5 },
  { color: 'white', lv: 4, x: 70, y: R4 }, { color: 'green', lv: 5, x: 220, y: R4 }, { color: 'blue', lv: 4, x: 370, y: R4 },
  { color: 'red', lv: 5, x: 530, y: R4 }, { color: 'purple', lv: 5, x: 700, y: R4 }, { color: 'yellow', lv: 4, x: 880, y: R4 },
  { color: 'orange', lv: 4, x: 1070, y: R4 },
  { color: 'white', lv: 3, x: 100, y: R3 }, { color: 'green', lv: 3, x: 250, y: R3 }, { color: 'blue', lv: 3, x: 440, y: R3 },
  { color: 'red', lv: 3, x: 590, y: R3 }, { color: 'purple', lv: 3, x: 760, y: R3 }, { color: 'yellow', lv: 3, x: 940, y: R3 },
  { color: 'orange', lv: 3, x: 1110, y: R3 },
  { color: 'white', lv: 2, x: 60, y: R2 }, { color: 'green', lv: 2, x: 200, y: R2 }, { color: 'blue', lv: 2, x: 380, y: R2 },
  { color: 'red', lv: 2, x: 560, y: R2 }, { color: 'purple', lv: 2, x: 730, y: R2 }, { color: 'yellow', lv: 2, x: 900, y: R2 },
  { color: 'orange', lv: 2, x: 1080, y: R2 },
  { color: 'white', lv: 1, x: 100, y: R1 }, { color: 'green', lv: 1, x: 250, y: R1 }, { color: 'blue', lv: 1, x: 420, y: R1 },
  { color: 'red', lv: 1, x: 580, y: R1 }, { color: 'purple', lv: 1, x: 740, y: R1 }, { color: 'yellow', lv: 1, x: 920, y: R1 },
  { color: 'orange', lv: 1, x: 1100, y: R1 },
];
const seedIndex = (color, lv) => SEEDS.findIndex((s) => s.color === color && s.lv === lv);
export const seedOf = (color, lv) => SEEDS[seedIndex(color, lv)];

const DEPTH = 2.4;
function cellAt(x, y) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < SEEDS.length; i++) {
    const dx = x - SEEDS[i].x;
    const dy = (y - SEEDS[i].y) * DEPTH;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// ---- 地面：種類と高さ ----
// だ円の内側か（縁はゆらぎで少し崩す）。戻り値は中心からの近さ 0〜1（外は負）
function inEllipse(x, y, cx, cy, rx, ry, wob = 0.18, s = 1) {
  const r = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  return 1 - r + (noise(x * 0.06, y * 0.12, s) - 0.5) * wob * 2;
}
// 奥へすぼまる台形の畑（足もと y が手前の辺）
function inField(x, y, cx, by, w, h) {
  if (y > by || y < by - h) return false;
  const t = (by - y) / h;
  const half = w / 2 - t * w * 0.12;
  return Math.abs(x - cx) < half + (noise(x * 0.1, y * 0.1, 7) - 0.5) * 6;
}
// 川の道筋
const RIVER = [[270, 154], [320, 168], [372, 182], [410, 204], [396, 232], [372, 256], [400, 282], [424, 300]];
function riverDist(x, y) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, ay] = RIVER[i], [bx, by] = RIVER[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
    if (d < best) best = d;
  }
  return best;
}
const riverHalf = (y) => 5 + 11 * depthOf(y) + 0;
const WATERS = [[270, 154, 86, 11], [372, 185, 56, 12], [430, 300, 36, 8]];
function waterAmount(x, y) {
  let w = riverHalf(y) - riverDist(x, y) + (noise(x * 0.2, y * 0.2, 3) - 0.5) * 3;
  for (const [cx, cy, rx, ry] of WATERS) w = Math.max(w, inEllipse(x, y, cx, cy, rx, ry, 0.1, 4) * 8);
  return w; // 0 より大きければ水。0〜-4 が岸
}

// 地面の1点：{ ramp, h（高さ・ドット単位）, tex（模様 -1〜1） }
function groundAt(x, y) {
  const n1 = noise(x * 0.05, y * 0.1, 11);
  let g = { ramp: 'meadow', h: n1 * 2.2, tex: (noise(x * 0.3, y * 0.5, 12) - 0.5) };
  let e;
  // 雪の地面・雪の丘のふもと（左の奥）
  if ((e = inEllipse(x, y, 90, 178, 150, 36)) > 0) g = { ramp: 'snow', h: 6 * Math.min(1, e * 1.4) + n1 * 2, tex: (noise(x * 0.4, y * 0.6, 13) - 0.5) * 0.6 };
  // 霜の草地（左の手前）
  if ((e = inEllipse(x, y, 80, 276, 112, 44)) > 0) g = { ramp: 'frost', h: n1 * 3, tex: (noise(x * 0.3, y * 0.5, 14) - 0.5) };
  // 雪原（平ら。きらきら）
  if ((e = inEllipse(x, y, 104, 216, 86, 16, 0.1)) > 0) g = { ramp: 'snow', h: 0, tex: rnd(Math.floor(x / S), Math.floor(y / S), 15) > 0.93 ? 1 : 0.15 };
  // 森の下草（こんもり）
  if ((e = inEllipse(x, y, 240, 232, 122, 66)) > 0 || inEllipse(x, y, 250, 294, 94, 26) > 0) g = { ramp: 'forest', h: noise(x * 0.09, y * 0.16, 16) * 7, tex: (noise(x * 0.5, y * 0.8, 17) - 0.5) };
  // 川べりの湿地
  if ((e = inEllipse(x, y, 400, 244, 66, 70)) > 0) g = { ramp: 'wet', h: n1 * 1.5, tex: (noise(x * 0.5, y * 0.3, 18) - 0.5) };
  // 花の丘のふもと（紅葉の草地）
  if ((e = inEllipse(x, y, 560, 196, 104, 28)) > 0) g = { ramp: 'autumn', h: 3 * Math.min(1, e * 2) + n1 * 2, tex: (noise(x * 0.3, y * 0.5, 19) - 0.5) * 0.7 };
  // 赤い花畑（奥の小さな畑と、手前の大きな畑）：うね＋花の点
  // うね：3行に1行、盛り上がった行（手前の面が陰、奥の面が光る）
  const row = Math.floor(y / S);
  const furrow = (k) => (row % 3 === 0 ? k : row % 3 === 1 ? k * 0.4 : 0);
  if (inField(x, y, 520, 240, 112, 30) || inField(x, y, 580, 314, 176, 52)) {
    const dot = rnd(Math.floor(x / S), Math.floor(y / S), 20) > 0.6 && Math.floor(y / S) % 2 === 0;
    g = { ramp: dot ? 'flower' : 'stem', h: furrow(1.4), tex: dot ? 0.4 : 0 };
  }
  // ラベンダー畑
  if (inField(x, y, 760, 246, 194, 48)) g = { ramp: 'lav', h: furrow(2), tex: (rnd(Math.floor(x / S), row, 21) > 0.82 && row % 3 === 0 ? 0.9 : (noise(x * 0.5, y, 21) - 0.5) * 0.4) };
  // ぶどう畑の地面
  if (inEllipse(x, y, 750, 288, 92, 26) > 0) g = { ramp: 'vine', h: n1 * 2, tex: (noise(x * 0.4, y * 0.6, 22) - 0.5) };
  // 黄金の麦畑（奥）と麦畑（手前）
  if (inField(x, y, 890, 206, 204, 42)) g = { ramp: 'gold', h: furrow(1.8), tex: (noise(x * 0.15, y * 0.3, 23) - 0.5) * 0.7 };
  if (inField(x, y, 910, 314, 196, 64)) g = { ramp: 'wheat', h: furrow(1.8), tex: (noise(x * 0.15, y * 0.3, 24) - 0.5) * 0.7 };
  // 果樹園の地面
  if ((e = inEllipse(x, y, 1100, 250, 98, 68)) > 0) g = { ramp: 'orch', h: n1 * 3, tex: (noise(x * 0.3, y * 0.5, 25) - 0.5) };
  // 水と岸
  const w = waterAmount(x, y);
  if (w > 0) g = { ramp: 'water', h: -2, tex: 0, water: true };
  else if (w > -4) g = { ramp: 'bank', h: -1 + n1, tex: (noise(x * 0.6, y * 0.6, 26) - 0.5) };
  return g;
}

// 月の光の向き（右上の奥から）。n・L で明るさ
const L = (() => { const v = [0.62, -0.42, 0.66]; const m = Math.hypot(...v); return v.map((a) => a / m); })();
const FLAT = L[2];

function paintGround(img) {
  const H = new Float32Array(LW * LH);
  const G = new Array(LW * LH);
  for (let v = V0; v < LH; v++) for (let u = 0; u < LW; u++) {
    const g = groundAt(u * S + S / 2, v * S + S / 2);
    G[v * LW + u] = g;
    H[v * LW + u] = g.h;
  }
  const hAt = (u, v) => H[Math.max(V0, Math.min(LH - 1, v)) * LW + Math.max(0, Math.min(LW - 1, u))];
  for (let v = V0; v < LH; v++) for (let u = 0; u < LW; u++) {
    const g = G[v * LW + u];
    const y = v * S + S / 2;
    let c;
    if (g.water) {
      // 水：横に流れる明るい筋と、月のきらめき
      const streak = noise(u * 0.25, v * 1.3, 27);
      const k = streak > 0.72 ? 3 : streak > 0.45 ? 2 : 1;
      c = RGB.water[rnd(u, v, 28) > 0.985 ? 4 : k];
    } else {
      const nx = -(hAt(u + 1, v) - hAt(u - 1, v)) / 2;
      const ny = -(hAt(u, v + 1) - hAt(u, v - 1)) / 2;
      const m = Math.hypot(nx, ny, 1);
      const d = (nx * L[0] + ny * L[1] + L[2]) / m;
      const shade = 0.52 + (d - FLAT) * 2.0 + g.tex * 0.16;
      c = pick(g.ramp, shade, u, v);
    }
    c = hazed(c, y);
    const i = (v * LW + u) * 4;
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
  }
}

// ---- 山・丘（小さな絵のドット単位で描く。右の面が明るく、左の面が陰） ----
function putPx(ctx, u, v, c) { ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; ctx.fillRect(u, v, 1, 1); }
function mountainArt(ctx, cx, by, w, h, ramp, snow, seed) {
  const cu = cx / S, bv = by / S, hw = w / S / 2, hh = h / S;
  for (let u = Math.floor(cu - hw); u <= Math.ceil(cu + hw); u++) {
    const t = 1 - Math.abs(u - cu) / hw;
    if (t <= 0) continue;
    const top = bv - hh * Math.pow(t, 0.95) - (noise(u * 0.3, 0, seed) - 0.5) * 3 * t;
    const snowLine = top + (t > 0.5 ? hh * (t - 0.5) * 0.9 + (noise(u * 0.5, 1, seed) - 0.5) * 3 : -1);
    for (let v = Math.floor(top); v <= bv + 1; v++) {
      // 面の向き：峰より右は光の側。尾根の筋（斜めのしわ）で明暗をつける
      const side = u > cu ? 0.72 : 0.3;
      const ridge = noise((u - cu) * 0.35 + v * 0.35, v * 0.08, seed + 1);
      let shade = side + (ridge - 0.5) * 0.5 + (v - top < 1.5 ? 0.12 : 0) - ((v - top) / (bv - top + 1)) * 0.12;
      const r = snow && v < snowLine ? 'snow' : ramp;
      if (r === 'snow') shade += 0.4;
      putPx(ctx, u, v, hazed(pick(r, shade, u, v), v * S, 0.04));
    }
  }
}
function hillArt(ctx, cx, by, w, h, ramp, seed) {
  const cu = cx / S, bv = by / S, hw = w / S / 2, hh = h / S;
  for (let u = Math.floor(cu - hw); u <= Math.ceil(cu + hw); u++) {
    const t = Math.cos(((u - cu) / hw) * (Math.PI / 2));
    if (!(t > 0)) continue;
    const top = bv - hh * t - (noise(u * 0.4, 0, seed) - 0.5) * 1.5;
    for (let v = Math.floor(top); v <= bv + 1; v++) {
      const k = (v - top) / (bv - top + 1);
      const shade = 0.5 + ((u - cu) / hw) * 0.32 + (1 - k) * 0.22 - k * 0.12 + (noise(u * 0.5, v * 0.5, seed + 2) - 0.5) * 0.18;
      putPx(ctx, u, v, hazed(pick(ramp, shade, u, v), v * S, 0.03));
    }
  }
}

// ---- 家（小さな絵のドット。右の面が明るい。Y は灯った窓） ----
const HOUSE_COLORS = {
  chapel: { r: '#7a2430', R: '#c8424e', w: '#a89a86', W: '#efe0c8', Y: '#ffd98a', D: '#4a2c1c', b: '#545a6a', T: '#f2cf6a' },
  manor:  { r: '#3e2a68', R: '#6b4aa8', w: '#9a8eaa', W: '#e0d4ee', Y: '#ffd98a', D: '#3a2618', b: '#4c5064', T: '#c8a8ff' },
  hut:    { r: '#8a4420', R: '#d0743a', w: '#a08c6c', W: '#dcc8a4', Y: '#ffd98a', D: '#4a2c1c', b: '#54504a', T: '#f2cf6a' },
};
const HOUSES = {
  chapel: [
    '.........T.........',
    '........TTT........',
    '.........R.........',
    '........rRR........',
    '.......rrRRR.......',
    '......rrrRRRR......',
    '.....rrrrRRRRR.....',
    '....rrrrrRRRRRR....',
    '...rrrrrrRRRRRRR...',
    '....wwwwwWWWWWW....',
    '....wYwwwWWWWYW....',
    '....wYwwwWWWWYW....',
    '....wwwwDDWWWWW....',
    '....wwwwDDWWWWW....',
    '...bbbbbbbbbbbbb...',
  ],
  manor: [
    '.....rRR..............',
    '....rrRRR....rrrRRRR..',
    '...rrrRRRR..rrrrRRRRR.',
    '..rrrrRRRRRrrrrrRRRRRR',
    '.rrrrrRRRRRRrrrrRRRRRR',
    '..wwwwWWWWW.wwwwWWWWW.',
    '..wYYwWYYWW.wYYwWWYYW.',
    '..wwwwWWWWW.wwwwWWWWW.',
    '..wYYwWDDWW.wYYwWWYYW.',
    '..wwwwWDDWW.wwwwWWWWW.',
    '.bbbbbbbbbbbbbbbbbbbbb',
  ],
  hut: [
    '.....rRRR.....',
    '....rrRRRR....',
    '...rrrRRRRR...',
    '..rrrrRRRRRR..',
    '.rrrrrRRRRRRR.',
    '..wwwwWWWWWW..',
    '..wYYwWDDWYW..',
    '..wwwwWDDWWW..',
    '.bbbbbbbbbbbb.',
  ],
};
function houseArt(ctx, kind, cx, by) {
  const pat = HOUSES[kind], col = HOUSE_COLORS[kind];
  const u0 = Math.round(cx / S - pat[0].length / 2), v0 = Math.round(by / S) - pat.length;
  pat.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    ctx.fillStyle = col[ch];
    ctx.fillRect(u0 + i, v0 + j, 1, 1);
  }));
}

// ---- 立っている物（x, y は画面での足もと。owner を書かないものは、足もとのある片のもの） ----
// art(ctx)：小さな絵に描く。glow：加算の光 [x, y, 半径, 色]（画面の座標）
// t：動く物（風車の羽）の時刻。片の絵はコマごとに1回だけ用意する
const sprite = (type, v = 0) => (ctx, o, t = 0) => drawLandPropSprite(ctx, { type, x: Math.round(o.x / S), y: Math.round(o.y / S), variant: v }, { isNight: true, scale: 1, now: t });
const P = (type, x, y, v = 0, glow = null) => ({ x, y, art: sprite(type, v), cast: true, glow });
const WARM = [255, 214, 140];
const OBJECTS = [
  // 奥の山並み（影は落とさない）
  { x: 90, y: 152, owner: ['white', 5], art: (c) => mountainArt(c, 90, 152, 300, 132, 'rock', true, 31) },
  { x: 270, y: 148, owner: ['blue', 5], art: (c) => {
    mountainArt(c, 270, 148, 176, 80, 'rock', false, 32);
    // 滝：白い筋が縦に流れる
    for (let v = Math.floor(96 / S); v < Math.floor(150 / S); v++) {
      putPx(c, Math.round(268 / S), v, hex(v % 3 ? '#9fd6ff' : '#e8f6ff'));
      putPx(c, Math.round(268 / S) + 1, v, hex(v % 2 ? '#5aa6d8' : '#9fd6ff'));
    }
  }, glow: [[270, 150, 34, [140, 210, 255]]] },
  { x: 450, y: 152, owner: ['green', 4], art: (c) => mountainArt(c, 450, 152, 264, 102, 'forest', false, 33) },
  { x: 620, y: 156, owner: ['red', 4], art: (c) => {
    hillArt(c, 620, 156, 224, 42, 'autumn', 34);
    drawLandPropSprite(c, { type: 'oak_tree', x: Math.round(586 / S), y: Math.round(132 / S), variant: 1 }, { isNight: true, scale: 1 });
    drawLandPropSprite(c, { type: 'oak_tree', x: Math.round(648 / S), y: Math.round(128 / S), variant: 4 }, { isNight: true, scale: 1 });
  } },
  { x: 800, y: 154, owner: ['orange', 5], art: (c) => {
    hillArt(c, 800, 154, 264, 52, 'sunset', 35);
    drawLandPropSprite(c, { type: 'orchard_tree', x: Math.round(812 / S), y: Math.round(108 / S), variant: 2 }, { isNight: true, scale: 1 });
  } },
  { x: 990, y: 154, owner: ['yellow', 5], art: (c) => {
    hillArt(c, 990, 154, 264, 48, 'sunhill', 36);
    // ひまわり：丘の斜面に並ぶ花（茶色の芯＋黄色い花びら。右上が明るい）
    for (let row = 0; row < 3; row++) for (let i = -84 + row * 9; i <= 84; i += 18) {
      const t = Math.cos((i / 132) * (Math.PI / 2));
      const u = Math.round((990 + i) / S), v = Math.round((154 - 48 * t + 8 + row * 9) / S);
      if (v > 154 / S) continue;
      putPx(c, u, v + 1, hex('#2a4a22')); putPx(c, u, v + 2, hex('#2a4a22'));
      putPx(c, u - 1, v, hex('#c88a18')); putPx(c, u + 1, v, hex('#ffe27a'));
      putPx(c, u, v - 1, hex('#ffe27a')); putPx(c, u, v + 0, hex('#6a3a14'));
    }
  } },
  { x: 1130, y: 160, owner: ['purple', 4], art: (c) => {
    hillArt(c, 1130, 160, 112, 20, 'rock', 37);
    const list = [[-8, 6, '#5a34a0', '#955ce0'], [0, 9, '#7a48c0', '#b48cff'], [7, 5, '#5a34a0', '#9a6ae8']];
    for (const [du, hgt, dark, light] of list) {
      const u = Math.round(1130 / S) + du / 2 | 0, v = Math.round(152 / S);
      for (let k = 0; k < hgt; k++) { putPx(c, u, v - k, hex(dark)); putPx(c, u + 1, v - k, hex(light)); }
    }
  }, glow: [[1130, 140, 40, [180, 130, 255]]] },
  // 雪の丘・白樺の林・石灯籠（白）
  { x: 60, y: 188, owner: ['white', 4], art: (c) => hillArt(c, 60, 188, 176, 32, 'snow', 38) },
  P('pine_tree', 28, 250), P('pine_tree', 60, 258, 3), P('sapling', 94, 250), P('pine_tree', 124, 244, 1),
  P('stone_lantern', 84, 292, 0, [[84, 280, 22, WARM]]), P('stone_lantern', 124, 298, 0, [[124, 286, 22, WARM]]),
  // 古の大樹と森（緑）
  { x: 220, y: 188, owner: ['green', 5], cast: true, art: sprite('symbol_tree'), glow: [[220, 140, 60, [160, 255, 190]]] },
  P('pine_tree', 166, 206), P('oak_tree', 196, 216, 3), P('pine_tree', 264, 208, 3), P('oak_tree', 292, 220),
  P('pine_tree', 232, 232), P('oak_tree', 314, 238, 6), P('pine_tree', 184, 240, 1),
  P('oak_tree', 168, 258), P('pine_tree', 214, 264, 3), P('oak_tree', 254, 256, 1), P('pine_tree', 298, 262),
  P('sapling', 222, 292), P('sapling', 254, 298), P('sprout', 282, 292), P('sapling', 304, 300),
  // 川の物（青）：池の橋・水草・噴水
  P('wooden_bridge', 372, 190), P('water_lily', 338, 184), P('water_lily', 404, 182),
  P('spring_fountain', 470, 224, 0, [[470, 206, 34, [150, 220, 255]]]),
  // 花の礼拝堂・バラのアーチ・花の小道（赤）
  { x: 530, y: 184, owner: ['red', 5], cast: true, art: (c) => houseArt(c, 'chapel', 530, 184), glow: [[516, 158, 26, WARM], [556, 158, 26, WARM]] },
  P('flower_arch', 596, 216), P('flower_patch', 560, 296, 1), P('flower_patch', 604, 292, 2), P('flower_patch', 632, 300, 3),
  // 葡萄の館・ぶどう棚・つる草（紫）
  { x: 700, y: 182, owner: ['purple', 5], cast: true, art: (c) => houseArt(c, 'manor', 700, 182), glow: [[684, 162, 30, WARM], [724, 162, 30, WARM]] },
  P('vine_trellis', 700, 262), P('vine_trellis', 752, 266), P('sprout', 724, 296), P('sprout', 756, 292), P('sprout', 780, 300),
  // 風車・麦の束・草原（黄）
  { ...P('windmill', 950, 224, 0, [[950, 190, 26, WARM]]), anim: true }, P('harvest_barrel', 862, 206), P('reed_tuft', 890, 296), P('reed_tuft', 922, 292), P('reed_tuft', 950, 300),
  // 収穫小屋・果樹園・若い果樹（橙）
  { x: 1070, y: 186, owner: ['orange', 4], cast: true, art: (c) => houseArt(c, 'hut', 1070, 186), glow: [[1062, 172, 22, WARM]] },
  P('harvest_barrel', 1100, 188),
  P('orchard_tree', 1060, 218), P('orchard_tree', 1104, 214, 2), P('orchard_tree', 1148, 222, 4),
  P('orchard_tree', 1044, 254), P('orchard_tree', 1090, 258, 3), P('orchard_tree', 1136, 252, 1),
  P('sapling', 1082, 294), P('sapling', 1116, 300), P('sapling', 1146, 292),
];

// 立っている物を1つ描く：影（左手前へ倒す）→ 光の縁（右上へ1ドットずらした明るい影）→ 本体
const RIM = 'rgba(214,230,255,0.55)';
function drawObject(ctx, o, tmp, frameT = 0) {
  if (!o.cast) { o.art(ctx, o, frameT); return; }
  const t = tmp.getContext('2d');
  t.clearRect(0, 0, tmp.width, tmp.height);
  o.art(t, o, frameT);
  // 形だけの影絵
  const sil = document.createElement('canvas');
  sil.width = tmp.width; sil.height = tmp.height;
  const s = sil.getContext('2d');
  s.drawImage(tmp, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#000';
  s.fillRect(0, 0, sil.width, sil.height);
  const fu = Math.round(o.x / S), fv = Math.round(o.y / S);
  // 影：足もとを軸に、上の方ほど左手前へ（月が右奥にあるので）
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.setTransform(1, 0, 0.7, -0.32, fu, fv + 1);
  ctx.drawImage(sil, 0, 0, sil.width, fv + 1, -fu, -fv - 1, sil.width, fv + 1);
  ctx.restore();
  // 光の縁：明るい色の影絵を右上へ1ドットずらして置き、その上に本体（はみ出た1ドットが縁になる）
  s.globalCompositeOperation = 'source-over';
  s.clearRect(0, 0, sil.width, sil.height);
  s.drawImage(tmp, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = RIM;
  s.fillRect(0, 0, sil.width, sil.height);
  ctx.drawImage(sil, 1, -1);
  ctx.drawImage(tmp, 0, 0);
}

// ---- 片ごとの絵を用意する（最初に1回） ----
let PIECE_ART = null;
function build() {
  if (PIECE_ART) return PIECE_ART;
  const ground = document.createElement('canvas');
  ground.width = LW; ground.height = LH;
  const g = ground.getContext('2d');
  const img = g.createImageData(LW, LH);
  paintGround(img);
  g.putImageData(img, 0, 0);
  const cell = new Int16Array(LW * LH).fill(-1);
  for (let v = V0; v < LH; v++) for (let u = 0; u < LW; u++) cell[v * LW + u] = cellAt(u * S + S / 2, v * S + S / 2);
  const tmp = document.createElement('canvas');
  tmp.width = LW; tmp.height = LH;
  // 片の絵を1コマ描く（frameT：動く物の時刻）
  const paint = (k, objs, frameT) => {
    const c = document.createElement('canvas');
    c.width = LW; c.height = LH;
    const q = c.getContext('2d');
    // 地面の切り抜き（片の形の型で1回で）
    const m = document.createElement('canvas');
    m.width = LW; m.height = LH;
    const mq = m.getContext('2d');
    mq.fillStyle = '#000';
    for (let v = V0; v < LH; v++) for (let u = 0; u < LW; u++) if (cell[v * LW + u] === k) mq.fillRect(u, v, 1, 1);
    q.drawImage(ground, 0, 0);
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(m, 0, 0);
    q.globalCompositeOperation = 'source-over';
    // 立っている物（奥から）
    for (const o of objs) drawObject(q, o, tmp, frameT);
    // 絵のある範囲だけ切り出す
    const d = q.getImageData(0, 0, LW, LH).data;
    let u0 = LW, u1 = -1, v0 = LH, v1 = -1;
    for (let v = 0; v < LH; v++) for (let u = 0; u < LW; u++) {
      if (d[(v * LW + u) * 4 + 3] === 0) continue;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const out = document.createElement('canvas');
    out.width = Math.max(1, u1 - u0 + 1); out.height = Math.max(1, v1 - v0 + 1);
    out.getContext('2d').drawImage(c, -u0, -v0);
    return { art: out, x: u0 * S, y: v0 * S };
  };
  PIECE_ART = SEEDS.map((sd, k) => {
    const objs = OBJECTS.filter((o) => (o.owner ? seedIndex(...o.owner) === k : cellAt(o.x, o.y) === k)).sort((a, b) => a.y - b.y);
    // 風車のある片は、羽の2コマ（十字・斜め）を用意する（旧の風車と同じ、パキッと切り替わる回り方）
    const frames = objs.some((o) => o.anim) ? [paint(k, objs, 0), paint(k, objs, 500)] : [paint(k, objs, 0)];
    return { frames, glows: objs.flatMap((o) => o.glow ?? []) };
  });
  return PIECE_ART;
}

// 片をひとつ描く（3倍に拡大した絵 → 加算の光）
export function drawLandPiece(ctx, color, lv, now = 0) {
  const a = build()[seedIndex(color, lv)];
  if (!a) return;
  const f = a.frames[a.frames.length > 1 ? Math.floor(now * 0.0022) % 2 : 0];
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(f.art, f.x, f.y, f.art.width * S, f.art.height * S);
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, y, r, c] of a.glows) {
    const k = 0.85 + Math.sin(now * 0.0018 + x * 0.01) * 0.15;
    const gr = ctx.createRadialGradient(x, y, 1, x, y, r);
    gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${0.32 * k})`);
    gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = gr;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

// ---- 大地の外の地面（村・手前の帯）も、同じ描き方の草地にする（12/14 案Aで確定） ----
// 3px のドット・草地の5段の色・高さのゆらぎ・月の光の陰影・奥のもや。焚き火のまわりは踏み固めた土。
// ramp：草地のかわりの色（土の帯は 'soil'）。dark：下へ行くほど暗くする量
export function paintRichMeadow(ctx, x0, x1, y0, y1, { clearings = [], ramp: base = 'meadow', dark = 0, haze = true } = {}) {
  const u0 = Math.floor(x0 / S), u1 = Math.ceil(x1 / S), v0 = Math.floor(y0 / S), v1 = Math.ceil(y1 / S);
  const w = u1 - u0, h = v1 - v0;
  const H = new Float32Array(w * h);
  const at = (u, v) => {
    const x = (u0 + u) * S + S / 2, y = (v0 + v) * S + S / 2;
    let hh = noise(x * 0.035, y * 0.08, 11) * 2.4;
    let ramp = base;
    for (const [cx, cy, rx, ry] of clearings) {
      const e = inEllipse(x, y, cx, cy, rx, ry, 0.25, 42);
      if (e > 0) { ramp = 'bank'; hh = e > 0.35 ? 0 : hh * 0.5; }
    }
    return { x, y, h: hh, ramp, tex: noise(x * 0.3, y * 0.5, 12) - 0.5 };
  };
  const G = [];
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const g = at(u, v); G.push(g); H[v * w + u] = g.h; }
  const hAt = (u, v) => H[Math.max(0, Math.min(h - 1, v)) * w + Math.max(0, Math.min(w - 1, u))];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const q = c.getContext('2d');
  const img = q.createImageData(w, h);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const g = G[v * w + u];
    const nx = -(hAt(u + 1, v) - hAt(u - 1, v)) / 2;
    const ny = -(hAt(u, v + 1) - hAt(u, v - 1)) / 2;
    const d = (nx * L[0] + ny * L[1] + L[2]) / Math.hypot(nx, ny, 1);
    // 手前ほど少し明るく（大地の帯と村の地面がつながって見えるように）
    const shade = 0.4 + (d - FLAT) * 1.5 + g.tex * 0.12 + (haze ? depthOf(g.y) * 0.14 : 0.1) - dark * ((g.y - y0) / (y1 - y0));
    let col = pick(g.ramp, shade, u0 + u, v0 + v);
    // 草の房：まばらに、1ドット明るい点
    if (g.ramp === 'meadow' && rnd(u0 + u, v0 + v, 43) > 0.982) col = RGB.meadow[4];
    if (haze) col = hazed(col, g.y);
    else if (base === 'soil' && rnd(u0 + u, v0 + v, 44) > 0.975) col = RGB.soil[4]; // 小石
    const i = (v * w + u) * 4;
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
  }
  q.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  ctx.drawImage(c, u0 * S, v0 * S, w * S, h * S);
  ctx.restore();
}
