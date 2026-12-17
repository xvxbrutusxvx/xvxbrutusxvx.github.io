// 左上の世界：夜空・遠くの山・大地のジオラマ・地面の下の土・シャワーの管。

import {
  SCREEN_W, LEFT_W, GROUND_Y, HORIZON, PIPE_Y, STRATA_TOP, K, DOT, HOPPER_X,
  colCenter,
} from './layout.js';
import { hash } from './strata.js';
import { drawDiorama } from './diorama.js';
import { drawShowerHeadSprite } from './src/sprites.js';
import { paintRichMeadow } from './landscape.js';
import { lit } from './lit.js';
import { slab } from './mat.js';
import { VILLAGE } from './layout.js';

// ---- 夜空（旧 v3 の空をそのまま。夜の色は旧の「夜」の時刻の色） ----
// 空は星がまたたき雲が流れるので、毎フレーム描く（土台の絵の空の部分は透明にしてある）。
const SD = 2; // 旧の地層・山・草原のドット（2px）

// 変わらない絵（草原・土）は一度だけ描いて使い回す
const CACHE = new Map();
function cached(key, paint) {
  if (!CACHE.has(key)) {
    const c = document.createElement('canvas');
    c.width = SCREEN_W;
    c.height = 900;
    paint(c.getContext('2d'));
    CACHE.set(key, c);
  }
  return CACHE.get(key);
}
export const NIGHT = {
  top: '#0d1429', mid: '#19233f', bot: '#283558', mtn: '#171f37', cloud: '#2f3c5f', star: 0.92, night: 0.8,
};
const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: Math.round((hash(i, 1, 701) * 1560 + 20) / DOT) * DOT,
  y: Math.round((hash(i, 2, 701) * 145 + 6) / DOT) * DOT,
  phase: hash(i, 3, 701) * Math.PI * 2,
  big: i % 5 === 0,
}));
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({
  x: hash(i, 1, 555) * 1600,
  y: 22 + hash(i, 2, 555) * 70,
  w: 66 + Math.floor(hash(i, 3, 555) * 64),
  speed: 0.0048 + hash(i, 4, 555) * 0.0066, // px / ms（旧の 1フレームあたり 0.08〜0.19）
}));
export const MOON = { x: 822, y: 54 };

// day：daycycle.js の dayState（空の色・星・夜の暗さ）。省くと夜
export function drawSky(ctx, now = 0, day = null) {
  const sky = day ?? { ...NIGHT, phase: 0.84 };
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, sky.top);
  g.addColorStop(0.55, sky.mid);
  g.addColorStop(1, sky.bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCREEN_W, GROUND_Y);
  drawSunOrMoon(ctx, sky);
  // またたく星
  for (const st of STARS) {
    if (sky.star < 0.03) break;
    const tw = 0.35 + 0.65 * Math.sin(now * 0.0024 + st.phase);
    ctx.fillStyle = `rgba(255, 248, 224, ${Math.max(0, tw * sky.star * 0.85)})`;
    ctx.fillRect(st.x, st.y, DOT, DOT);
    if (st.big && tw > 0.75) {
      ctx.fillRect(st.x - DOT, st.y, DOT * 3, DOT);
      ctx.fillRect(st.x, st.y - DOT, DOT, DOT * 3);
    }
  }
  drawClouds(ctx, now, sky);
}

// 太陽と月（旧と同じ動き：太陽は左から右へ弧を描いて山へ沈み、夜は月が昇る）
function drawSunOrMoon(ctx, sky) {
  const p = sky.phase;
  const snap = (v) => Math.round(v / DOT) * DOT;
  if (p < 0.75) {
    const ridge = HORIZON - 40;
    const sunX = snap(140 + Math.min(1, p / 0.72) * 1300);
    let sunY;
    if (p <= 0.665) {
      const u = Math.max(0, Math.min(1, (p - 0.02) / (0.665 - 0.02)));
      sunY = snap(ridge - Math.sin(u * Math.PI) * (ridge - 22));
    } else sunY = snap(ridge + Math.min(1, (p - 0.665) / 0.085) * 28);
    const sunset = p >= 0.56;
    const half = sunset ? DOT * 4 : DOT * 3;
    ctx.fillStyle = sunset ? '#ff884a' : p < 0.14 ? '#ffd08a' : '#fff8d4';
    ctx.fillRect(sunX - half, sunY - half, half * 2, half * 2);
    ctx.fillStyle = sunset ? '#ffe299' : '#ffffff';
    ctx.fillRect(sunX - (half - DOT), sunY - (half - DOT), (half - DOT) * 2, (half - DOT) * 2);
    return;
  }
  const mt = Math.max(0, Math.min(1, (p - 0.74) / 0.26));
  const mx = snap(240 + mt * 1160);
  const my = snap(175 - Math.sin(mt * Math.PI) * 120);
  ctx.fillStyle = '#e8f0ff';
  ctx.fillRect(mx - DOT * 4, my - DOT * 5, DOT * 8, DOT * 10);
  ctx.fillRect(mx - DOT * 5, my - DOT * 4, DOT * 10, DOT * 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx - DOT * 4, my - DOT * 3, DOT * 3, DOT * 6);
  ctx.fillStyle = sky.top;
  ctx.fillRect(mx, my - DOT * 5, DOT * 5, DOT * 6);
  ctx.fillRect(mx - DOT, my - DOT * 4, DOT * 4, DOT * 4);
}

function drawClouds(ctx, now, sky) {
  // ゆったり流れる2トーンの雲
  const cloudAlpha = 0.8 - sky.night * 0.45;
  for (const cl of CLOUDS) {
    const px = (cl.x + now * cl.speed) % (SCREEN_W + 200);
    const cx = Math.round((px - 100) / DOT) * DOT;
    const cy = Math.round(cl.y / DOT) * DOT;
    ctx.globalAlpha = cloudAlpha * 0.65;
    ctx.fillStyle = sky.mtn;
    ctx.fillRect(cx + DOT, cy + DOT * 2, cl.w - DOT * 2, DOT * 2);
    ctx.globalAlpha = cloudAlpha;
    ctx.fillStyle = sky.cloud;
    ctx.fillRect(cx, cy, cl.w, DOT * 3);
    ctx.fillRect(cx + DOT * 3, cy - DOT * 2, cl.w - DOT * 7, DOT * 2);
    ctx.fillRect(cx + DOT * 6, cy - DOT * 3, Math.max(DOT * 4, cl.w - DOT * 14), DOT);
  }
  ctx.globalAlpha = 1;
}

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}

// 遠くの山（旧の3層をそのまま）
// 空の色に合わせて毎フレーム描く（時刻で色が変わる）
export function drawMountains(ctx, day = null) {
  const sky = day ?? NIGHT;
  const hz = HORIZON;
  const fill = (col, fn, ridge) => {
    for (let x = 0; x < SCREEN_W; x += SD * 2) {
      const mh = Math.round(fn(x) / SD) * SD;
      ctx.fillStyle = col;
      ctx.fillRect(x, hz - mh, SD * 2, mh + 12);
      if (ridge) {
        ctx.fillStyle = ridge;
        ctx.fillRect(x, hz - mh, SD * 2, SD);
      }
    }
  };
  fill(mix(sky.mtn, sky.bot, 0.72), (x) => Math.sin(x * 0.0028 + 2.4) * 38 + Math.cos(x * 0.0072) * 18 + 64);
  fill(mix(sky.mtn, sky.bot, 0.46), (x) => Math.sin(x * 0.0042 + 1.2) * 30 + Math.cos(x * 0.011) * 14 + 44);
  fill(sky.mtn, (x) => Math.sin(x * 0.0062) * 20 + Math.cos(x * 0.016) * 10 + 26, mix(sky.mtn, sky.cloud, 0.28));
}

// 夜の暗さ（旧の「地上にかかる夜の青いベール」）。土台の上に毎フレーム重ねる
export function drawNightVeil(ctx, day = null) {
  const night = day ? day.night : NIGHT.night;
  if (night <= 0.01) return;
  ctx.fillStyle = `rgba(12, 18, 42, ${night * 0.34})`;
  ctx.fillRect(0, 0, SCREEN_W, GROUND_Y + 2);
}

// ---- 大地：斜め上から見下ろした地面 ----
// 奥（地平線）から手前（地面の縁）までを1枚の地面として描き、
// 横から見た小物を「奥にあるものから順に」重ねて奥行きを出す（旧試作と同じ作り）。
// 手前は地面だけ（区画は出さない）。奥の広い場所に、育てきった色の部品（7色×Lv1〜5、diorama.js）が立っていく。
export const FIELD_TOP = GROUND_Y - 58;  // 手前の帯（雨が当たる地面）の奥の端

// 地面：大地の一枚絵と同じ描き方の草地（3px のドット・5段の色・月の光の陰影。焚き火のまわりは土）。12/14 案A
function drawGroundPlane(ctx) {
  ctx.drawImage(cached('ground', (c) => paintRichMeadow(c, 0, SCREEN_W, HORIZON, GROUND_Y, { clearings: [[VILLAGE.fire.x, 312, 64, 15]] })), 0, 0);
}

export const dioramaGot = (game) => game.dioramaGot ?? ((color, lv) => (game.diorama[lv - 1] ?? []).includes(color));

// got・ghostLv：夜の演出中は、まだ光が届いていない部品を隠したり、半透明で立てるLvを変えたりする
export function drawLand(ctx, game, now, { got = dioramaGot(game), ghostLv = game.cfg.stages ? game.stage : null } = {}) {
  drawGroundPlane(ctx);
  // 育てきった色の部品（ステージ＝Lv）と、今育てているLvの部品の半透明の姿（12/11 ユーザー案）
  drawDiorama(ctx, got, now, { ghostLv });
  // 手前の帯は地面だけ（区画は出さない。区画の情報は昼の画面にある。夜は雨が当たると地面がその色に光る：段階4）
  drawGroundEdge(ctx);
}

// 草の縁（旧の「芝生と赤土の境目」の草の房）
function drawGroundEdge(ctx) {
  for (let x = 0; x < SCREEN_W; x += 3 * SD) {
    const wy = Math.round((GROUND_Y - 4 + Math.sin(x * 0.011 + 0.9) * 2.6) / SD) * SD;
    const tuft = (x % (6 * SD) === 0) ? 3 * SD : 2 * SD;
    ctx.fillStyle = '#3e735c';
    ctx.fillRect(x, wy, 2 * SD, tuft);
    ctx.fillStyle = '#62a882';
    ctx.fillRect(x, wy - SD, 2 * SD, SD);
  }
}

// ---- 地面の下の土（大地と地層のあいだ）：旧の赤土の2段＋だんだん暗く ----
export function drawTopsoil(ctx, x0 = 0, x1 = SCREEN_W, y1 = STRATA_TOP) {
  ctx.drawImage(cached(`soil${x0},${x1},${y1}`, (c) => paintTopsoil(c, x0, x1, y1)), 0, 0);
}
function paintTopsoil(ctx, x0, x1, y1) {
  // 12/14 案A：大地・地層と同じ 3px のドット・5段の色・右上からの光。下へ行くほど暗い
  paintRichMeadow(ctx, x0, x1, GROUND_Y, y1, { ramp: 'soil', dark: 0.35, haze: false });
  // 草の根
  ctx.fillStyle = '#4a6a3e';
  for (let x = Math.ceil(x0 / 3) * 3; x < Math.min(x1, LEFT_W); x += 9) {
    if (hash(x, 1, 51) < 0.35) ctx.fillRect(x, GROUND_Y, 3, 3 + Math.round(hash(x, 2, 51) * 3) * 3);
  }
}

// ---- シャワーの管：右のシャワー口から左へ。区画ごとに上下へ出るシャワーヘッド ----
// 管は透明なガラス（夜の演出で、中を水が通るのが見える。12/10 ユーザー）。ヘッドは旧のシャワーヘッドをそのまま使う。
export const PIPE_IN = 5; // 管の内側の半分の太さ（水が通る所）
export function drawShowerPipe(ctx) {
  const y = PIPE_Y;
  const x1 = HOPPER_X;
  // 12/14 案A：3px のドットのガラス管。上のふちが月の光で明るく、下のふちが暗い。地面へ落ちる影
  ctx.fillStyle = 'rgba(4, 3, 8, 0.3)';
  ctx.fillRect(0, y + 9, x1 - 6, 6);
  const rows = [
    ['rgba(8, 10, 18, 0.8)', 'rgba(215, 236, 255, 0.85)'],  // 上のふち（光）
    ['rgba(16, 24, 38, 0.5)', 'rgba(230, 244, 255, 0.34)'], // 映り込み
    ['rgba(16, 24, 38, 0.5)', 'rgba(195, 228, 252, 0.12)'],
    ['rgba(16, 24, 38, 0.5)', 'rgba(195, 228, 252, 0.08)'],
    ['rgba(16, 24, 38, 0.55)', 'rgba(120, 150, 190, 0.1)'],
    ['rgba(6, 8, 14, 0.75)', 'rgba(60, 80, 110, 0.3)'],    // 下のふち（陰）
  ];
  rows.forEach(([back, front], r) => {
    const yy = y - 9 + r * 3;
    ctx.fillStyle = back;
    ctx.fillRect(3, yy, x1 - 3, 3);
    ctx.fillStyle = front;
    ctx.fillRect(3, yy, x1 - 3, 3);
  });
  // 継ぎ目の金具
  for (let x = 39; x < x1; x += 81) slab(ctx, x, y - 12, 6, 24, 'iron', { base: 0.5 });
  // 左の端の栓
  slab(ctx, 0, y - 12, 9, 24, 'brass');
  for (let k = 0; k < K; k++) drawShowerHead(ctx, k);
}

// シャワーヘッド（上向き＝大地へ、下向き＝地層へ）。spraying のときは口が光り、覗き窓に雨の色が見える。
// 12/14：大地の物と同じく、右上の縁に月の光
export function drawShowerHead(ctx, k, { colorDef = null, spraying = false } = {}) {
  const cx = Math.round(colCenter(k));
  lit(ctx, { x: cx - 36, y: PIPE_Y - 60, w: 72, h: 120 }, { x: cx, y: PIPE_Y + 60 },
    (c) => drawShowerHeadSprite(c, cx, PIPE_Y, { curColorDef: colorDef, spraying, scale: 3 }), { shadow: 0 });
}

// 雨の数値を出す場所（ノズルの口の上）の目安
export const nozzleTop = (k) => ({ x: colCenter(k), y: PIPE_Y - 34 });
