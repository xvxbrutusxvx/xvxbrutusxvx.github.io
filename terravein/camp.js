// 右側：村（ご神木・住人の家・焚き火）、シャワー口、作業場（ポンプ→加工機→タンク）、エレベーター、レバー、状態カード。

import { COLORS, PRIMARIES } from './game/config.js';
import {
  drawCottageSprite, drawVillagerSprite, drawElevatorCabSprite,
  drawLanternSprite, drawTreeSprite, drawTorchSprite,
} from './src/sprites.js';
import {
  SCREEN_H, RIGHT_X, GROUND_Y, PIPE_Y, HOPPER_X, VILLAGE, ROOM, SHAFT_X, MACHINE, TANK, LEVER,
  CARD_Y, K, wsCol,
} from './layout.js';
import { drawTopsoil } from './world.js';
import { hash, shade } from './strata.js';
import { COLORS as OLD_COLORS } from './src/palette.js';
import { drawWater, drawVatBack, drawVatFront } from './water.js';
import { lit } from './lit.js';
import { figure } from './figure.js';
import { slab, column, rod, dropShadow } from './mat.js';

// ---- 村（旧 v3 の村をそのまま並べ直す） ----
// 旧と同じく、草原の上に「奥の列（小さな木・鐘楼・家）→ 手前の列（大きな家・焚き火）」と重ねて奥行きを出す。
// ご神木は家から離して奥の左に、ひとりで立つ。いちばん手前の地面にはポンプの口が5本並ぶ（村のあとに描く）。
export const VILLAGE_BACK_Y = 206;   // 奥の列の足もと
export const VILLAGE_MID_Y = 296;    // 手前の列の足もと
export const FIRE = { x: VILLAGE.fire.x, y: VILLAGE_MID_Y + 12 };
const TREE_BASE_Y = VILLAGE.tree.y; // ご神木の根もと（奥の左）

const BACK_TREES = [
  { x: 1330, y: VILLAGE_BACK_Y - 8, light: '#5ea882', dark: '#31634c' },
  { x: 1288, y: VILLAGE_MID_Y + 4, light: '#66b58b', dark: '#366e54' },
  { x: 1516, y: VILLAGE_BACK_Y - 2, light: '#6cc292', dark: '#387558' },
];
export const BELL = { x: 1394, y: VILLAGE_BACK_Y + 6 };
export const HOUSES = [
  { x: 1458, y: VILLAGE_BACK_Y - 4, roof: '#6d5e96', wall: '#cfc4ad', scale: 3 },
  { x: VILLAGE.houses[0], y: VILLAGE_MID_Y - 18, roof: '#b5564e', wall: '#e0d0b4', scale: 4 },
  { x: VILLAGE.houses[2], y: VILLAGE_MID_Y - 14, roof: '#4c75a8', wall: '#d9ccb2', scale: 4 },
];

// 大地の一枚絵と同じく、物ごとに左手前へ倒れる影と右上の縁の光をつける（12/14 案A）
// sitters：焚き火を囲む住人を描くか（夜の演出中は演出の側で動かす）。bell：鐘楼（鳴らすときは演出の側で描く）
const VBOX = { x: RIGHT_X - 24, y: 40, w: 1600 - RIGHT_X + 24, h: GROUND_Y - 20 };
export function drawVillage(ctx, game, now, { sitters = true, bell = true } = {}) {
  // 足もとが奥のものから順に描く（ご神木は 12/14 に手前へ下げたので、奥の列のあと）
  const list = [
    { y: TREE_BASE_Y + 4, draw: () => lit(ctx, VBOX, { x: VILLAGE.tree.x, y: TREE_BASE_Y + 4 }, (c) => drawSacredTree(c, game, now)) },
    ...BACK_TREES.map((t) => ({ y: t.y + 10, draw: () => lit(ctx, VBOX, { x: t.x, y: t.y + 10 }, (c) => drawTreeSprite(c, t.x, t.y, { leafLight: t.light, leafDark: t.dark, scale: 3 })) })),
    ...(bell ? [{ y: BELL.y + 4, draw: () => lit(ctx, VBOX, { x: BELL.x, y: BELL.y + 4 }, (c) => drawBellTower(c, BELL.x, BELL.y, now)) }] : []),
    ...HOUSES.map((h) => ({ y: h.y + h.scale * 5, draw: () => lit(ctx, VBOX, { x: h.x, y: h.y + h.scale * 5 }, (c) => drawCottageSprite(c, h.x, h.y, { roofColor: h.roof, wallColor: h.wall, scale: h.scale })) })),
  ];
  list.sort((a, b) => a.y - b.y).forEach((o) => o.draw());
  const shirts = ['#f08c7d', '#82c8eb', '#f3ca72'];
  const hairs = ['#593b2e', '#3d3040', '#4a352a'];
  if (sitters) SITTERS.forEach((p, i) => {
    figure(ctx, p.x, p.y, (c) => drawVillagerSprite(c, p.x, p.y, { shirtColor: shirts[i], hairColor: hairs[i], scale: 3 })); // 12/17：歩く住人・採掘師と同じ描き方に
  });
}

// 焚き火を囲んで休む住人の位置（絵の中心）
export const SITTERS = [-28, 26, 8].map((dx, i) => ({ x: FIRE.x + dx, y: FIRE.y - 4 + (i === 2 ? 14 : 0) }));

// 旧の「町の鐘楼」（朝の鐘はここで鳴る）
export function drawBellTower(ctx, bx, by, now, ringing = false) {
  const sway = ringing ? Math.sin(now * 0.04) * 5.5 : 0;
  ctx.fillStyle = '#5c3b24';
  ctx.fillRect(bx - 10, by - 30, 4, 34);
  ctx.fillRect(bx + 6, by - 30, 4, 34);
  ctx.fillRect(bx - 14, by - 34, 28, 6);
  ctx.fillStyle = '#8f5d38';
  ctx.fillRect(bx - 12, by - 34, 24, 2);
  const bellX = Math.round(bx + sway);
  ctx.fillStyle = '#b88323';
  ctx.fillRect(bellX - 5, by - 25, 10, 10);
  ctx.fillStyle = '#f3ca52';
  ctx.fillRect(bellX - 4, by - 24, 8, 8);
  ctx.fillStyle = '#fff9cc';
  ctx.fillRect(bellX - 3, by - 23, 3, 4);
  ctx.fillRect(bellX - 6, by - 16, 12, 2);
}

// ご神木：旧の真ん中の木をそのまま。葉の5つの光る点がレリックの枠（最初3つ、ステージ2・4で+1）。
// レリックを付けた枠は明るく光り、空いている枠はうっすら、まだ開いていない枠は光らない。
const TREE_SPOTS = [[-32, -76], [30, -78], [-14, -98], [16, -102], [0, -114]];
function drawSacredTree(ctx, game, now) {
  const tx = VILLAGE.tree.x;
  const ty = TREE_BASE_Y;
  ctx.fillStyle = '#472c1b';
  ctx.fillRect(tx - 18, ty - 50, 36, 54);
  ctx.fillRect(tx - 28, ty - 8, 56, 12);
  ctx.fillRect(tx - 36, ty - 2, 72, 6);
  ctx.fillStyle = '#6e472f';
  ctx.fillRect(tx - 12, ty - 50, 16, 50);
  ctx.fillRect(tx - 20, ty - 6, 26, 8);
  ctx.fillStyle = '#8c5e42';
  ctx.fillRect(tx - 8, ty - 48, 6, 44);
  // 幹の紋（夜はうっすら光る。光は毎フレームの加算で足す）
  ctx.fillStyle = 'rgba(255, 250, 210, 0.85)';
  ctx.fillRect(tx - 2, ty - 34, 4, 10);
  ctx.fillRect(tx - 4, ty - 28, 8, 3);
  ctx.fillRect(tx - 2, ty - 18, 4, 4);
  // 樹冠
  ctx.fillStyle = '#1e4f3b';
  ctx.fillRect(tx - 58, ty - 102, 116, 56);
  ctx.fillRect(tx - 46, ty - 122, 92, 26);
  ctx.fillRect(tx - 28, ty - 132, 56, 14);
  ctx.fillStyle = '#337d59';
  ctx.fillRect(tx - 52, ty - 104, 104, 44);
  ctx.fillRect(tx - 38, ty - 120, 76, 22);
  ctx.fillRect(tx - 20, ty - 128, 40, 12);
  ctx.fillStyle = '#5bb584';
  ctx.fillRect(tx - 40, ty - 110, 74, 20);
  ctx.fillRect(tx - 24, ty - 122, 46, 12);
  ctx.fillStyle = '#9be0b5';
  ctx.fillRect(tx - 26, ty - 116, 44, 8);
  ctx.fillRect(tx - 12, ty - 124, 24, 5);
  // 光る点（レリックの枠）
  const slots = game.relicSlots ?? 3;
  const lit = game.equipped?.length ?? 0;
  TREE_SPOTS.forEach(([dx, dy], i) => {
    const x = tx + dx;
    const y = ty + dy;
    if (i < lit) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillRect(x - 6, y - 1, 12, 2);
      ctx.fillRect(x - 1, y - 6, 2, 12);
    } else if (i < slots) {
      ctx.fillStyle = 'rgba(255, 244, 180, 0.55)';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    } else {
      ctx.fillStyle = 'rgba(18, 36, 32, 0.55)';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
  });
}

// ご神木の光（加算）：付けたレリックの数だけ葉の点が光り、幹の紋と木全体がほんのり光る
export function drawSacredTreeGlow(ctx, game, now) {
  const tx = VILLAGE.tree.x;
  const ty = TREE_BASE_Y;
  const lit = Math.min(game.equipped?.length ?? 0, TREE_SPOTS.length);
  const pulse = 0.78 + 0.22 * Math.sin(now * 0.0045);
  const power = 0.35 + 0.65 * (lit / TREE_SPOTS.length);
  const rad = (x, y, r, stops) => {
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  rad(tx, ty - 72, 124, [[0, `rgba(255,244,185,${0.22 * pulse * power})`], [0.45, `rgba(170,255,210,${0.12 * pulse * power})`], [1, 'rgba(0,0,0,0)']]);
  rad(tx, ty - 26, 36, [[0, `rgba(255,248,200,${0.6 * pulse})`], [1, 'rgba(0,0,0,0)']]);
  TREE_SPOTS.slice(0, lit).forEach(([dx, dy], i) => {
    const g = 0.65 + 0.35 * Math.sin(now * 0.006 + i * 1.3);
    rad(tx + dx, ty + dy, 16, [[0, `rgba(255,252,215,${0.5 * g})`], [0.5, `rgba(255,232,140,${0.2 * g})`], [1, 'rgba(0,0,0,0)']]);
  });
}

// ---- シャワー口：雨の玉を1つ入れる大きさのじょうご ----
export function drawHopper(ctx) {
  const x = HOPPER_X;
  const top = GROUND_Y - 42;
  // 管へ降りる首と曲がり角
  column(ctx, x - 6, top + 33, 12, PIPE_Y - top - 33, 'iron');
  slab(ctx, x - 9, PIPE_Y - 9, 18, 18, 'brass');
  // じょうごの胴（下へすぼまる）
  for (let i = 0; i < 6; i++) {
    const w = 42 - i * 6;
    rod(ctx, x - w / 2, top + 9 + i * 4, w, 3, 'iron', { base: 0.9 - i * 0.08, outline: false });
  }
  // ふちと中の暗い口
  slab(ctx, x - 24, top, 48, 9, 'brass');
  ctx.fillStyle = '#14161c';
  ctx.fillRect(x - 15, top + 3, 30, 3);
}

// ---- 作業場（地下の部屋）：旧の「明かりのついた階の部屋」の箱をそのまま使う ----
// 上の階：ポンプへの管と加工機 ／ 中の階：タンク5本 ／ 下の階：レバーと操作の看板。
// 部屋は旧と同じく地面から2本の鎖で吊られている。
export const FLOORS = [600, 790, ROOM.y + ROOM.h]; // 各階の床の高さ
const ROOM_L = ROOM.x;
const ROOM_R = ROOM.x + ROOM.w;
const SHAFT_L = SHAFT_X - 26;
export const ROOM_LAMPS = FLOORS.flatMap((fy, i) => {
  const ceil = i === 0 ? ROOM.y : FLOORS[i - 1] + 12;
  const ty = fy - Math.min(82, fy - ceil - 26);
  return [
    { x: ROOM_L + 11, y: ty, r: 70, a: 0.2 },
    { x: ROOM_R - 2, y: ty, r: 70, a: 0.2 },
    { x: (ROOM_L + ROOM_R) / 2 + 1, y: ceil + 20, r: 110, a: 0.2 },
  ];
});

// 作業場を吊る2本の鎖。shift：鎖の送り（作業場エレベーターが動くと輪が流れる。0〜10）
export const CHAIN_XS = [ROOM_L + 56, ROOM_R - 56];
export const CAVE_TOP = GROUND_Y + 12;
export function drawChains(ctx, shift = 0, clear = false) {
  const top = CAVE_TOP + 5;
  const bottom = ROOM.y - 14;
  for (const cx of CHAIN_XS) {
    if (clear) {
      ctx.fillStyle = '#0c0a10';
      ctx.fillRect(cx - 5, top, 10, bottom - top);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 5, top, 10, bottom - top);
    ctx.clip();
    const off = ((shift % 10) + 10) % 10;
    for (let cy = top - 10 + off; cy < bottom; cy += 10) {
      ctx.fillStyle = '#3b4252';
      ctx.fillRect(cx - 4, Math.round(cy), 8, 7);
      ctx.fillStyle = '#7c8aa3';
      ctx.fillRect(cx - 3, Math.round(cy) + 1, 6, 5);
      ctx.fillStyle = '#1d222e';
      ctx.fillRect(cx - 1, Math.round(cy) + 2, 2, 3);
    }
    ctx.restore();
    ctx.fillStyle = '#47556b';
    ctx.fillRect(cx - 9, CAVE_TOP - 2, 18, 7);
    ctx.fillStyle = '#9aa8bf';
    ctx.fillRect(cx - 7, CAVE_TOP - 1, 14, 2);
  }
}

// dynamic：夜の演出中。タンクと加工機の中身は演出の側で毎フレーム描くので、ここでは描かない
export function drawWorkshop(ctx, game, { dynamic = false } = {}) {
  // 右側の地下の土（旧の赤土が深くなるほど暗く）
  drawTopsoil(ctx, RIGHT_X, 1600, SCREEN_H);
  const deep = ctx.createLinearGradient(0, GROUND_Y, 0, SCREEN_H);
  deep.addColorStop(0, 'rgba(8,6,14,0.1)');
  deep.addColorStop(1, 'rgba(8,6,14,0.55)');
  ctx.fillStyle = deep;
  ctx.fillRect(RIGHT_X, GROUND_Y, 1600 - RIGHT_X, SCREEN_H - GROUND_Y);
  // 地層と作業場のあいだの坑道の壁（旧と同じ横板）
  slab(ctx, RIGHT_X, ROOM.y, ROOM_L - RIGHT_X, SCREEN_H - ROOM.y, 'darkwood', { base: 0.5, grain: 0.35, planks: 5, outline: false, seed: 1 });
  // 地層から下の階へ鉱石を運び込む坑道の口（採掘師はここから投げ入れる）
  ctx.fillStyle = '#0d0a08';
  ctx.fillRect(RIGHT_X - 4, SCREEN_H - 58, ROOM_L - RIGHT_X + 8, 58);
  slab(ctx, RIGHT_X - 6, SCREEN_H - 63, ROOM_L - RIGHT_X + 12, 6, 'wood');

  // 部屋の奥の壁（暗い板張り。横の板と縦の継ぎ目）
  slab(ctx, ROOM_L, ROOM.y, SHAFT_L - ROOM_L, SCREEN_H - ROOM.y, 'darkwood', { base: 0.5, grain: 0.3, planks: 6, vplanks: 14, outline: false, seed: 2 });
  // 地面と部屋のあいだの空洞（旧と同じく、部屋は空洞に鎖で吊られている）
  const caveTop = GROUND_Y + 12;
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(ROOM_L - 6, caveTop, SHAFT_L - ROOM_L + 6, ROOM.y - caveTop);
  // 空洞の天井の土のでこぼこ
  for (let x = ROOM_L - 6; x < SHAFT_L; x += 6) {
    const d = Math.round(hash(x, 3, 62) * 3) * 3;
    ctx.fillStyle = '#3b241b';
    ctx.fillRect(x, caveTop, 6, d + 3);
    ctx.fillStyle = '#5a372b';
    ctx.fillRect(x, caveTop, 6, d);
  }
  // 吊り鎖（空洞の天井の金具から部屋の天井へ）
  drawChains(ctx, 0);
  // 天井の梁と吊り金具
  slab(ctx, ROOM_L - 3, ROOM.y - 12, SHAFT_L - ROOM_L + 6, 12, 'wood', { grain: 0.4, seed: 3 });
  for (const cx of [ROOM_L + 56, ROOM_R - 56]) slab(ctx, cx - 9, ROOM.y - 18, 18, 6, 'iron', { base: 0.5 });
  // 各階：床（奥行きのある板の床）・柱・天井の陰・たいまつ・吊りカンテラ
  FLOORS.forEach((fy, i) => {
    const ceil = i === 0 ? ROOM.y : FLOORS[i - 1] + 12;
    const roomH = fy - ceil;
    const deckTop = fy - 22;
    // 床：奥行きのある板の床（上から見た面）と、手前の縁
    slab(ctx, ROOM_L, deckTop, SHAFT_L - ROOM_L, 21, 'wood', { base: 0.5, grain: 0.3, vplanks: 11, outline: false, seed: 10 + i });
    ctx.fillStyle = 'rgba(8, 5, 10, 0.52)';
    ctx.fillRect(ROOM_L, deckTop, SHAFT_L - ROOM_L, 3);
    if (fy < SCREEN_H - 4) slab(ctx, ROOM_L, fy, SHAFT_L - ROOM_L, 12, 'wood', { base: 0.7, vplanks: 11, outline: false, seed: 20 + i });
    column(ctx, ROOM_L - 3, ceil, 9, roomH, 'wood', { outline: false });
    const cs = ctx.createLinearGradient(0, ceil, 0, ceil + 34);
    cs.addColorStop(0, 'rgba(6, 5, 12, 0.62)');
    cs.addColorStop(1, 'rgba(6, 5, 12, 0)');
    ctx.fillStyle = cs;
    ctx.fillRect(ROOM_L, ceil, SHAFT_L - ROOM_L, 34);
    const ty = fy - Math.min(82, roomH - 26);
    drawTorchSprite(ctx, ROOM_L + 11, ty, i, 3);
    drawTorchSprite(ctx, ROOM_R - 2, ty, i + 1, 3);
    const cx = Math.round((ROOM_L + ROOM_R) / 2);
    ctx.fillStyle = '#382a24';
    ctx.fillRect(cx, ceil, 2, 16);
    drawLanternSprite(ctx, cx + 1, ceil + 20, 3);
  });

  // 加工機を出た雨の色は、透明なガラス管を通って地上のポンプへ上がる（旧と同じ。中の顔料が見える）
  const rains = dynamic ? [] : game.forecast?.().rains ?? [];
  pipeRains = rains.map((r) => (r && r.amount > 0 ? pigment(r.color) : null));
  for (let k = 0; k < K; k++) glassPipe(ctx, Math.round(wsCol(k)), GROUND_Y - 4, MACHINE.y + 4, pipeRains[k]);
  // 加工機とタンクの影（奥の壁へ、左下へ落ちる。12/14 大地と同じ光の向き）
  machineShadows(ctx);
  // タンクから加工機へは鉄の管（下から入る）
  for (let k = 0; k < K; k++) pipeV(ctx, Math.round(wsCol(k)), MACHINE.y + MACHINE.h - 6, TANK.y - 4);
  if (dynamic) return;
  drawMachine(ctx, pipeRains);
  drawTanks(ctx, game.tanks);
  machineRims(ctx);
}

// 加工機・タンクの落ち影と、右上の縁の光（大地の物と同じ。月の光は右上から）
const SH = { dx: -9, dy: 6 };
function machineShadows(ctx) {
  ctx.fillStyle = 'rgba(4, 3, 8, 0.34)';
  ctx.fillRect(MACHINE.x + SH.dx, MACHINE.y + SH.dy, MACHINE.w, MACHINE.h);
  for (let k = 0; k < K; k++) ctx.fillRect(Math.round(wsCol(k)) - 22 + SH.dx, TANK.y + SH.dy, 44, TANK.h);
}
export function machineRims(ctx) {
  ctx.fillStyle = 'rgba(214, 230, 255, 0.32)';
  ctx.fillRect(MACHINE.x + 3, MACHINE.y - 3, MACHINE.w, 3);
  ctx.fillRect(MACHINE.x + MACHINE.w, MACHINE.y, 3, MACHINE.h - 3);
  for (let k = 0; k < K; k++) {
    const x = Math.round(wsCol(k)) - 22;
    ctx.fillRect(x + 44, TANK.y + 3, 3, TANK.h - 3);
  }
}

// 色の名前 → 旧の宝石の3段の色（暗・中・明）
export function pigment(color) {
  const o = OLD_COLORS[color];
  if (o?.base) return o;
  const c = COLORS[color];
  return c ? { base: c.fill, light: c.glow, dark: shade(c.fill, -0.4) } : null;
}

let pipeRains = [];

function pipeV(ctx, x, y0, y1) {
  column(ctx, x - 6, y0, 12, y1 - y0, 'iron');
}

// 透明なガラス管（旧の地上行きガラスパイプと同じ描き方）。col があれば中に雨の色の顔料が満ちて見える
function glassPipe(ctx, x, y0, y1, col) {
  const h = y1 - y0;
  ctx.fillStyle = 'rgba(195, 228, 252, 0.22)';
  ctx.fillRect(x - 6, y0, 12, h);
  if (col) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = col.dark;
    ctx.fillRect(x - 4, y0, 8, h);
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = col.base;
    ctx.fillRect(x - 3, y0, 5, h);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgba(205, 232, 255, 0.6)';
  ctx.fillRect(x - 7, y0, 1, h);
  ctx.fillRect(x + 6, y0, 1, h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.fillRect(x + 2, y0 + 2, 2, h - 4); // 映り込みは右寄り（月の光は右上から）
  // 両端の金具
  for (const yy of [y0, y1 - 6]) slab(ctx, x - 9, yy, 18, 6, 'iron', { base: 0.5 });
}

// ガラス管の中を上っていく顔料の粒（毎フレーム）。旧の「パイプ内を駆け上がる光の欠片」
export function drawWorkshopFlow(ctx, game, now) {
  drawTanks(ctx, game.tanks, { now }); // 水面が揺れるので毎フレーム描き直す（土台の絵にも同じものが入っている）
  const y0 = GROUND_Y + 2;
  const y1 = MACHINE.y + 2;
  for (let k = 0; k < K; k++) {
    const col = pipeRains[k];
    if (!col) continue;
    const x = Math.round(wsCol(k));
    for (let i = 0; i < 3; i++) {
      const t = ((now * 0.00035 + i / 3 + k * 0.17) % 1);
      const y = Math.round(y1 - (y1 - y0) * t);
      const r = 3 + Math.round(Math.sin(t * Math.PI * 8));
      ctx.fillStyle = col.dark;
      ctx.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
      ctx.fillStyle = col.base;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = col.light;
      ctx.fillRect(x - r + 1, y - r + 1, r, r);
    }
  }
}

// ポンプの口は村の丘より手前なので、村のあとに描く
export function drawPumps(ctx) {
  for (let k = 0; k < K; k++) drawPump(ctx, Math.round(wsCol(k)));
}

// 地上に出ているポンプの口（雨の玉が出てくる）
function drawPump(ctx, x) {
  const g = GROUND_Y;
  dropShadow(ctx, x - 12, g - 33, 24, 36, { a: 0.3 });
  column(ctx, x - 9, g - 33, 18, 27, 'iron');
  slab(ctx, x - 15, g - 9, 30, 12, 'iron', { base: 0.3 });
  slab(ctx, x - 12, g - 39, 24, 6, 'brass');
}

// 加工機：旧の「顔料加工機」の作り（木と鉄の土台・ガラスの顔料槽・連絡管・真鍮の歯車）を横に5槽ぶん広げた形。
// 中のパイプの仕組みは見せない。各槽には、その列から出る雨の色の顔料が見える。下から入って上から出る。
// levels：各槽の顔料の高さ（0〜1。省くと色のある槽は 0.68）
export function drawMachine(ctx, cols, levels = null) {
  const { x, y, w, h } = MACHINE;
  const baseH = 22;
  const bodyB = y + h - baseH;
  // 鉄の胴（上の面と右の縁が月の光で明るい。鋲が並ぶ）
  slab(ctx, x - 3, y - 3, w + 6, bodyB - y + 3, 'iron', { base: 0.5, rivets: 7 });
  // 横の連絡管（槽の後ろを通る）
  const py = bodyB - 18;
  rod(ctx, x + 9, py, w - 18, 6, 'iron', { base: 0.7 });
  // ガラスの顔料槽（列ごと）
  for (let k = 0; k < K; k++) {
    const cx = Math.round(wsCol(k));
    const tw = 30;
    const tx = cx - tw / 2;
    const ty = y + 16;
    const th = bodyB - ty - 10;
    slab(ctx, tx - 3, ty - 6, tw + 6, 6, 'iron', { base: 0.5 });
    slab(ctx, tx - 3, ty + th, tw + 6, 6, 'iron', { base: 0.3 });
    ctx.fillStyle = 'rgba(28, 36, 54, 0.9)';
    ctx.fillRect(tx, ty, tw, th);
    const c = cols[k];
    const lv = levels ? levels[k] ?? 0 : 0.68;
    if (c && lv > 0) {
      const lh = Math.max(3, Math.round(th * lv));
      const ly = ty + th - lh;
      ctx.fillStyle = c.dark;
      ctx.fillRect(tx + 3, ly, tw - 6, lh);
      ctx.fillStyle = c.base;
      ctx.fillRect(tx + 3, ly, tw - 10, lh - 3);
      ctx.fillStyle = c.light;
      ctx.fillRect(tx + 6, ly, 9, 3);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(tx + tw - 9, ty + 3, 3, th - 9);
  }
  // 真鍮の歯車（旧と同じ十字の歯車）
  const gx = x + w - 12;
  const gy = y + 12;
  ctx.fillStyle = '#d4a359';
  ctx.fillRect(gx - 9, gy - 9, 18, 18);
  ctx.fillStyle = '#f3ca72';
  ctx.fillRect(gx - 12, gy - 3, 24, 6);
  ctx.fillRect(gx - 3, gy - 12, 6, 24);
  ctx.fillStyle = '#3b291c';
  ctx.fillRect(gx - 3, gy - 3, 6, 6);
  // 木と鉄の土台
  slab(ctx, x - 6, bodyB, w + 12, baseH, 'wood', { base: 0.5, grain: 0.35, seed: 5 });
  // 名札「加工機」は外した（12/11 ユーザー：看板は消す）
}

// タンク：旧の顔料槽と同じガラスの筒。赤・黄・青の割合を下から積む。
// 高さは数そのままではなく、その日いちばん多いタンクを8割5分とした比べ方（後半に量が増えてもはみ出さない。12/10 ユーザー）。
// 正確な数は昼の画面のタンクの欄にある。
// frac：各タンクの残りの割合（夜の演出でタンクが減っていく）。top：高さの基準（減っている間は変えない）
export function tankTop(tanks) {
  return Math.max(20, ...(tanks ?? []).map((t) => PRIMARIES.reduce((s, c) => s + (t?.[c] ?? 0), 0)));
}
export function drawTanks(ctx, tanks, { frac = null, top = tankTop(tanks), now = 0 } = {}) {
  const totals = (tanks ?? []).map((t) => PRIMARIES.reduce((s, c) => s + (t?.[c] ?? 0), 0));
  for (let k = 0; k < K; k++) {
    const cx = Math.round(wsCol(k));
    const w = 44;
    const x = cx - w / 2;
    const y = TANK.y;
    const h = TANK.h;
    // 水の入ったガラスの筒（昼のタンクと同じ描き方。水面が揺れ、泡が上がる）
    drawVatBack(ctx, x, y, w, h, { dot: 3 });
    const t = tanks?.[k] ?? {};
    const level = 0.85 * (totals[k] / top) * (frac ? frac[k] ?? 1 : 1);
    drawWater(ctx, x, y + 2, w, h - 4, PRIMARIES.map((c) => ({ pig: pigment(c), v: t[c] ?? 0 })), level, now,
      { seed: k * 2.3, wave: 1.2, dot: 3 });
    drawVatFront(ctx, x, y, w, h, { band: 6, dot: 3 });
    // 番号
    ctx.fillStyle = '#e8d2a6';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(k + 1), cx, y + h + 22);
  }
}

// ---- エレベーター（旧の縦穴をそのまま）と、下に移したレバー ----
export function drawElevator(ctx, now, { cabY = GROUND_Y + 32 } = {}) {
  const sl = SHAFT_X - 26;
  const sr = SHAFT_X + 26;
  const g = GROUND_Y;
  // 縦穴
  ctx.fillStyle = 'rgba(10, 9, 16, 0.7)';
  ctx.fillRect(sl, g + 8, sr - sl, SCREEN_H - g - 8);
  column(ctx, sl - 3, g, 6, SCREEN_H - g, 'wood', { outline: false });
  column(ctx, sr - 3, g, 6, SCREEN_H - g, 'wood', { outline: false });
  // はしご
  const lx = sr - 13;
  ctx.fillStyle = '#7a5234';
  ctx.fillRect(lx, g + 8, 2, SCREEN_H - g - 8);
  ctx.fillRect(lx + 8, g + 8, 2, SCREEN_H - g - 8);
  for (let ly = g + 16; ly < SCREEN_H; ly += 14) ctx.fillRect(lx, ly, 10, 2);
  // 地上のやぐらと滑車
  ctx.fillStyle = 'rgba(10, 18, 26, 0.26)';
  ctx.fillRect(sl - 4, g - 4, sr - sl + 14, 6);
  dropShadow(ctx, sl, g - 56, sr - sl, 56, { dx: -9, dy: 3, a: 0.22 });
  column(ctx, sl + 3, g - 54, 6, 54, 'wood');
  column(ctx, sr - 9, g - 54, 6, 54, 'wood');
  slab(ctx, sl - 3, g - 60, sr - sl + 6, 9, 'wood', { grain: 0.4, seed: 7 });
  slab(ctx, SHAFT_X - 6, g - 51, 12, 9, 'iron', { base: 0.7 });
  // 吊り綱（動いているときは模様がずれる）
  const off = Math.floor(now / 60) % 8;
  for (let y = g - 46; y < cabY - 24; y += 8) {
    ctx.fillStyle = (Math.floor(y / 8) + off) % 2 ? '#9e8462' : '#7d6a50';
    ctx.fillRect(SHAFT_X - 1, y, 2, 6);
  }
  drawElevatorCabSprite(ctx, SHAFT_X, cabY, 3);
}

// 旧の作業場の壁に付いていた「歯車とレバー」。作業場エレベーターを動かす（12/11 ユーザー：小さくして、下の階の真ん中あたりへ）。
// 下の階の奥の壁、操作ボタンと縦穴のあいだに鉄の板で取り付ける。
// down：0 = 止まっている（レバーは上）、1 = 下っている（ガクッと下がる）。gear：歯車の回転（鎖と一緒に回る）
export function drawLever(ctx, down = 0, gear = 0) {
  const gx = LEVER.x;
  const gy = LEVER.y;
  // 壁に打ちつけた鉄の板と鋲
  ctx.fillStyle = 'rgba(8,5,10,0.5)';
  ctx.fillRect(gx - 17, gy - 16, 36, 36);
  slab(ctx, gx - 18, gy - 18, 33, 33, 'iron', { base: 0.3 });
  ctx.fillStyle = '#8b9bb5';
  for (const [dx, dy] of [[-15, -14], [12, -14], [-15, 12], [12, 12]]) ctx.fillRect(gx + dx, gy + dy, 2, 2);
  // 歯車
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(gear);
  ctx.fillStyle = '#8b9bb5';
  for (let t = 0; t < 8; t++) {
    ctx.save();
    ctx.rotate((t * Math.PI) / 4);
    ctx.fillRect(-3, -14, 6, 5);
    ctx.restore();
  }
  ctx.fillStyle = '#6c7a91';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3b4252';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9aa8bf';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // レバー（軸から左へ斜めに出る。下がると先の玉が赤く光る）
  const tipX = gx - 26;
  const tipY = Math.round(gy - 13 + down * 26);
  for (const [color, w] of [['#2b2f3a', 5], ['#9aa8bf', 3]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }
  ctx.fillStyle = '#b4bfd4';
  ctx.beginPath();
  ctx.arc(gx, gy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = down > 0.6 ? '#ff595e' : '#e07a5f';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(tipX - 3, tipY - 3, 2, 2);
}

// 操作ボタン（看板）は昼の画面の側（day.js の #d-sign）で、クリアな枠＋光るドット文字にした（12/11 ユーザー）

// ---- 上の欄：メニューと状態カード ----
export function drawCards(ctx, game) {
  board(ctx, RIGHT_X + 12, CARD_Y, 176, 52);
  label(ctx, 'メニュー', RIGHT_X + 100, CARD_Y + 27, 17);
  board(ctx, RIGHT_X + 198, CARD_Y, 202, 52);
  label(ctx, `${game.day}日目`, RIGHT_X + 248, CARD_Y + 20, 17);
  label(ctx, `ステージ ${game.stage}`, RIGHT_X + 340, CARD_Y + 20, 15);
  label(ctx, `${game.layer ?? 1}層目`, RIGHT_X + 248, CARD_Y + 39, 13, '#d9c49a');
  label(ctx, `育った区画 ${game.stageGrown ?? 0}`, RIGHT_X + 340, CARD_Y + 39, 13, '#d9c49a');
}

export function board(ctx, x, y, w, h) {
  ctx.fillStyle = '#2a1c10';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#6b452a';
  ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = '#80583a';
  ctx.fillRect(x + 3, y + 3, w - 6, 3);
  ctx.fillStyle = '#4a3020';
  ctx.fillRect(x + 3, y + h - 6, w - 6, 3);
}

export function label(ctx, text, x, y, size, color = '#f3e2bd') {
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// 炊き火・窓・ランタンなどの光の位置（加算で光らせる）
export function campLightSpots() {
  const spots = [{ x: FIRE.x, y: FIRE.y - 4, r: 92, c: [255, 190, 100], a: 0.34 }];
  HOUSES.forEach((h, i) => spots.push({ x: h.x - h.scale * 3, y: h.y + h.scale, r: h.scale * 11, c: [255, 224, 145], a: 0.24, house: i }));
  for (const t of BACK_TREES) spots.push({ x: t.x, y: t.y - 4, r: 22, c: [190, 220, 255], a: 0.12 });
  for (const lx of ROOM_LAMPS) spots.push({ x: lx.x, y: lx.y, r: lx.r, c: [255, 200, 120], a: lx.a });
  spots.push({ x: MACHINE.x + MACHINE.w / 2, y: MACHINE.y + 56, r: 110, c: [140, 200, 255], a: 0.14 });
  spots.push({ x: SHAFT_X, y: GROUND_Y - 30, r: 40, c: [255, 223, 120], a: 0.3 });
  return spots;
}
