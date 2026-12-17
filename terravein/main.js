// 本番の見た目（作業中）。段階1：夜の画面（土台の1枚）を止まった絵で描く。
// 段階2：その上に昼の画面（day.js）を重ねて遊べるようにする。
// ゲームの中身は prototype/rain/ のものをそのまま使う。
// ?night=1 で夜の絵だけ。?demo=1 で、区画の育ち・タンクの中身・掘った跡・レリックを仮に入れて見た目を確かめられる。

import { CONFIG, PRIMARIES } from './game/config.js';
import { Game } from './game/game.js';
import { SCREEN_W, SCREEN_H, K, GROUND_Y } from './layout.js';
import { drawSky, drawMountains, drawLand, drawTopsoil, drawShowerPipe, drawNightVeil } from './world.js';
import { drawStrata, drawStrataLights, drawAtmosphere, css, hash } from './strata.js';
import {
  drawVillage, drawPumps, drawHopper, drawWorkshop, drawElevator, drawLever, campLightSpots, drawSacredTreeGlow, FIRE, drawWorkshopFlow,
} from './camp.js';
import { createLift } from './lift.js';
import { initDay } from './day.js';
import { createNight } from './night.js';
import { dayState, createClock, PHASE } from './daycycle.js';
import { createTitle } from './title.js';
import { createGuide } from './guide.js';
import { createPanels } from './panels.js';
import { expose, pageParams } from './release.js';
import { loadGame, saveGame, savedInfo, takeFresh, startFresh, loadSettings, applySettings } from './store.js';

const params = pageParams(); // 公開版では遊ぶ人向けの指定だけ
const seed = params.has('seed') ? Number(params.get('seed')) : 20261210;
const game = new Game(CONFIG, seed);
expose({ game: game }); // デバッグ用

// ---- 途中保存（12/17）：保存があれば、その翌朝から続ける。見た目確認用のURLのときと「はじめから」のあとは読まない ----
const fresh = takeFresh();
const checking = ['demo', 'all', 'grown', 'night', 'seed'].some((k) => params.has(k)) || params.get('save') === '0';
const resumed = !fresh && !checking ? loadGame(game) : null;
applySettings(loadSettings());

if (params.get('demo')) applyDemo(game);
// ?all=1：大地の35片を全部はめる（見た目の確認用）
if (params.get('all')) game.dioramaGot = () => true;
// ?grown=2：Lv2 まで育てきり、Lv3 を育てている途中（半透明の姿が立つ）
if (params.get('grown')) {
  const n = Number(params.get('grown'));
  game.dioramaGot = (c, lv) => lv <= n;
  game.stage = n + 1;
}

// ---- 1600×900 の枠をウィンドウに合わせて拡大縮小 ----
const frame = document.getElementById('frame');
function fit() {
  const s = Math.min(window.innerWidth / SCREEN_W, window.innerHeight / SCREEN_H);
  frame.style.transform = `translate(-50%, -50%) scale(${s})`;
}
fit();
window.addEventListener('resize', fit);

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// 動かない部分は一度だけ描いておく
const base = document.createElement('canvas');
base.width = SCREEN_W;
base.height = SCREEN_H;
// 夕方〜朝の演出（段階4）。演出中は、土台の絵の一部（タンクの中身・焚き火の住人・鐘楼・まだ光の届かない部品）を演出の側で描く
// 作業場エレベーター（次の層へ下る・夕方に一番上まで戻る）
const lift = createLift(game, { getBase: () => base });
expose({ lift: lift }); // デバッグ用
const night = createNight(game, { repaint: () => paintBase(performance.now()), getBase: () => base, lift });
expose({ night: night }); // デバッグ用
// 大地（地面・ジオラマ）は毎フレーム描く（12/14：風車の羽が回る・窓の光がゆらぐ）。土台の絵では大地の部分は透明
let landOpts;
function paintBase(now) {
  const o = night.baseOpts();
  landOpts = o.land;
  const b = base.getContext('2d');
  b.imageSmoothingEnabled = false;
  b.clearRect(0, 0, SCREEN_W, SCREEN_H); // 空は毎フレーム描くので、土台の空の部分は透明
  drawTopsoil(b);
  drawStrata(b, game, { bands: game.phase === 'night' }); // 色の割合の帯は夜の結果でだけ見せる
  drawWorkshop(b, game, o.workshop);
  drawShowerPipe(b);
  drawVillage(b, game, now, o.village);
  drawPumps(b);
  drawHopper(b);
}
paintBase(0);
expose({ repaint: () => paintBase(performance.now()) }); // デバッグ用
// ゲームの状態が変わったら土台を描き直す（掘った跡・タンク・ジオラマ・ご神木の光・状態カード）
// 遊び方・設定の画面（タイトルとメニューから開く）
let guide = null;
const panels = createPanels({ frame, guide: { restart: () => guide?.restart() } });
expose({ panels: panels }); // デバッグ用
const day = initDay(game, { repaint: () => paintBase(performance.now()), canvas, night, lift, getBase: () => base, panels });
// 毎晩、朝の鐘の前に自動で保存（見た目確認用のURLでは保存しない）
night.onEnded(() => { if (!checking) saveGame(game); });
// タイトル画面（12/17）。夜の景色の上にロゴ。「はじめる」で朝へ（?title=0 で飛ばす）
const title = createTitle({
  frame, params: params.get('night') || fresh ? new URLSearchParams('title=0') : params,
  save: resumed ? savedInfo() : null,
  onNew: startFresh, onHelp: () => panels.openHelp(), onSettings: () => panels.openSettings(),
});
expose({ title: title }); // デバッグ用
// 1日目の案内（12/17）。場面ごとに採掘師・職人・村人のセリフ（?guide=1 でいつでも、?guide=0 で出さない）
guide = params.get('night') ? null : createGuide(game, { frame, night, title, params });
expose({ guide: guide }); // デバッグ用
// ?night=1：昼の画面を外して、夜の絵だけを見る（見た目の確認用）
if (params.get('night')) {
  game.phase = 'night';
  for (const el of frame.children) if (el !== canvas) el.style.display = 'none';
}

function glow(x, y, r, c, a) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, css(c, a));
  g.addColorStop(1, css(c, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---- 一日の時間（12/11 ユーザー）：掘るほど日が傾き、採掘終了で夕方。夜の演出の中は演出が時刻を決める ----
const clock = createClock(PHASE.morning);
function targetPhase(now) {
  if (title.active()) return PHASE.night; // タイトルは夜空。はじめると朝へ明けていく
  const t = night.phaseAt(now);
  if (t != null) return t;
  if (game.phase === 'night') return PHASE.night;
  if (game.phase === 'workshop') return PHASE.evening;
  const layers = Math.max(1, game.layers ?? 1);
  const used = game.charges ? (game.charges - game.chargesLeft) / game.charges : 0;
  const prog = Math.min(1, ((game.layer ?? 1) - 1 + used) / layers);
  return PHASE.morning + prog * (PHASE.lateDig - PHASE.morning);
}
expose({ clock: clock }); // デバッグ用

function frameLoop(now) {
  const sky = dayState(clock.step(targetPhase(now), { snap: night.snapsPhase() }));
  drawSky(ctx, now, sky);
  drawMountains(ctx, sky);
  drawLand(ctx, game, now, landOpts);
  ctx.drawImage(base, 0, 0);
  lift.drawStrata(ctx, now);
  lift.drawRoom(ctx, now);
  night.drawUnder(ctx, now);
  drawNightVeil(ctx, sky);
  // 動く小物：焚き火・エレベーターの鎖とレバー
  drawVillageAnimated(now);
  drawElevator(ctx, now, night.elevator(now));
  {
    const s = lift.shake(now);
    const lv = lift.lever(now);
    ctx.save();
    ctx.translate(s.x, s.y); // レバーは作業場の壁に付いているので一緒に揺れる
    drawLever(ctx, lv.down, lv.gear);
    ctx.restore();
  }
  if (!night.active()) {
    const s = lift.shake(now); // 作業場エレベーターが揺れているときは一緒に揺れる
    ctx.save();
    ctx.translate(s.x, s.y);
    drawWorkshopFlow(ctx, game, now);
    ctx.restore();
  }
  night.drawActors(ctx, now);
  // 夜の暗さ（画面の縁を少し落とす）
  const v = ctx.createRadialGradient(SCREEN_W * 0.42, SCREEN_H * 0.5, 300, SCREEN_W * 0.42, SCREEN_H * 0.5, 1050);
  v.addColorStop(0, 'rgba(8,10,30,0)');
  v.addColorStop(1, `rgba(8,10,30,${0.12 + 0.33 * sky.night})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  // 光（加算）
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of campLightSpots()) {
    const flick = 0.85 + 0.15 * Math.sin(now * 0.011 + s.x);
    const lamp = s.house != null ? night.houseLamp(s.house, now) : 1; // 寝た家は明かりが落ちる
    glow(s.x, s.y, s.r, s.c, s.a * flick * lamp * (0.35 + 0.65 * sky.warm));
  }
  drawSacredTreeGlow(ctx, game, now);
  night.drawLights(ctx, now);
  ctx.restore();
  ctx.globalAlpha = Math.min(night.strataLightsAlpha(now), lift.strataAlpha(now)); // 再生中の地層は、新しい鉱石のきらめきをまだ出さない
  drawStrataLights(ctx, game, now);
  ctx.globalAlpha = 1;
  drawAtmosphere(ctx, now, { groundY: GROUND_Y });
  night.drawLabels(ctx, now);
  if (title.active()) title.draw(ctx, now);
  else day.draw(ctx, now);
  guide?.update(now);
  requestAnimationFrame(frameLoop);
}

// 焚き火だけは毎フレーム描き直す（ちらちら揺れる）
import { drawCampfireSprite } from './src/sprites.js';
function drawVillageAnimated(now) {
  drawCampfireSprite(ctx, FIRE.x, FIRE.y, Math.floor(now / 170) % 2, 4);
  // 火の粉（旧と同じ）
  for (let i = 0; i < 6; i++) {
    const cyc = (now * 0.00055 + i * 0.17) % 1;
    ctx.fillStyle = `rgba(255, 218, 120, ${(1 - cyc) * 0.8})`;
    ctx.fillRect(Math.round(FIRE.x + Math.sin(cyc * 6 + i * 2) * 14), Math.round(FIRE.y - 12 - cyc * 64), 3, 3);
  }
}

requestAnimationFrame(frameLoop);

// ---- 見た目確認用の仮の状態 ----
function applyDemo(g) {
  const stages = g.cfg.plotStages;
  g.wishes.forEach((w, k) => {
    const st = k % 4; // 0〜3段階
    if (st > 0) g.plots[k].rain = { [w]: g.stagesOf(k)[st - 1] };
  });
  g.tanks = g.tanks.map((_, k) => Object.fromEntries(PRIMARIES.map((c, i) => [c, ((k * 7 + i * 5) % 13) + 2])));
  // 掘った跡を少し
  const cells = g.board.cells;
  for (let r = 0; r < 3; r++) for (let c = 0; c < cells[0].length; c++) if ((c + r) % 4 === 0) cells[r][c].broken = true;
  g.relics = g.relics.length ? g.relics : Object.keys(g.cfg.relics?.list ?? {}).slice(0, 2);
  g.equipped = g.relics.slice(0, 2);
  // 育てきった部品（?dio=0〜35 で数を変えられる。ふつうは14個。順番はばらばら）
  const n = Math.max(0, Math.min(35, Number(params.get('dio') ?? 14)));
  const keys = [];
  for (const c of Object.keys(g.cfg.biomes)) for (let lv = 1; lv <= 5; lv++) keys.push(`${c}:${lv}`);
  const shown = new Set(keys.sort((a, b) => hash(a.length, a.charCodeAt(0) * 7 + Number(a.slice(-1)), 90) - hash(b.length, b.charCodeAt(0) * 7 + Number(b.slice(-1)), 90)).slice(0, n));
  g.dioramaGot = (color, lv) => shown.has(`${color}:${lv}`);
  // ?board=1：作業場に見本の部品を並べる（部品の見た目の見比べ用。12/14）
  if (params.get('board')) {
    const keep = g.canAfford;
    g.canAfford = () => true;
    for (const [t, x, y, m, cols] of [['bend', 0, 0], ['hbend', 2, 0], ['filter', 4, 0, false, ['red']], ['store', 0, 1], ['boost', 2, 1],
      ['twin', 0, 3, false, ['red', 'blue']], ['half', 2, 3]]) {
      g.inventory.push(t);
      if (!g.place(g.inventory.length - 1, x, y, m, cols)) g.inventory.pop();
    }
    g.canAfford = keep;
  }
  void stages;
  void K;
}
