// 夕方〜朝の演出（R6 段階4。流れは Design.md 9.1「夕方〜朝の演出の流れ・決定版」）。
// game.endDay() の結果（game.lastNight）を見せるだけで、ゲームの中身は変えない。
// ただし地層の再生のところで game.nextDay() を呼ぶ（翌朝の地層が下から現れる）。
//
// 流れ（時間はすべて演出の始まりからのミリ秒）：
//   採掘師が作業場のタンクの前に来て手を上げる → タンクが減り、加工機に雨の色が溜まる
//   → 顔料の塊がガラス管を上って地上のポンプから出る／採掘師はエレベーターで地上へ
//   → 住人が塊をシャワー口へ投げ込む → 投げ込み終えたら同時に：みんな焚き火で手を上げて家へ／夜になる／
//     透明な管を水が通り、シャワーが出る（雨の量は雨が降った地面の上に、その色の光るドットの数字）
//   → 地層が再生し、育てきった色の光が大地へ飛んで、半透明の部品が実体になる（ゆっくり明滅して「クリア」）
//   → 7つそろえばレベルアップ、次のLvの部品が半透明で立ち上がる → 早朝。クリックで朝の鐘が鳴り、昼の画面へ。
// テンポは、掘ったあと鉱石を拾い集める採掘師くらいの速さ（12/11 ユーザー「もっとテンポを上げていい」）。
// 演出の途中でクリックすると、終わった姿まで飛ばす（もう一度クリックで朝の鐘）。

import { CONFIG, COLORS } from './game/config.js';
import {
  drawMinerSprite, drawVillagerSprite, drawVillagerCarrierSprite, drawOreChunkSprite,
} from './src/sprites.js';
import { sound } from './src/audio.js';
import { sfxLumpOut, sfxOreIn, sfxSplash, sfxShower, sfxRegen, sfxOrb, sfxPieceIn, sfxLevelUp, sfxDawn } from './sfx.js';
import { dotText, dotPips } from './dottext.js';
import { PHASE } from './daycycle.js';
import { figure } from './figure.js';
import {
  SCREEN_W, SCREEN_H, LEFT_W, GROUND_Y, PIPE_Y, HOPPER_X, ROOM, SHAFT_X, MACHINE, STRATA_TOP,
  K, colLeft, colCenter, COL_W, wsCol,
} from './layout.js';
import { FIELD_TOP, PIPE_IN, drawShowerHead } from './world.js';
import {
  pigment, drawMachine, drawTanks, tankTop, FLOORS, HOUSES, SITTERS, FIRE, BELL, drawBellTower,
} from './camp.js';
import { drawGhost, pieceBox, ghostList, piecesOfLv, GHOST_ALPHA } from './diorama.js';
import { dioramaGot } from './world.js';
import { HELMET, SUIT } from './miners.js';
import { hash, css, rgb, hexPath } from './strata.js';
import { cellCenter, HEX_R, ROWS, CW } from './layout.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (u) => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

// ---- 時間の目安（ミリ秒） ----
const T = {
  minersIn: 0,        // 採掘師がタンクの前へ
  drain: [300, 1200], // タンクが減り、加工機に溜まる
  lumpsAt: 1250,      // 塊がガラス管を上り始める
  lumpGap: 200,       // 同じ列の塊の間隔
  lumpUp: 350,        // 管を上る時間
  lumpPop: 260,       // ポンプから飛び出して地面に落ちるまで
  throwFly: 240,      // シャワー口へ投げ込む塊が飛ぶ時間
  cabDown: [500, 1100],
  cabUp: [2000, 2600],
  front: 1.6,         // シャワーの管の中を水が進む速さ（px/ms）
  spray: 1300,        // 1本のシャワーが出ている時間
  reveal: 1100,       // 地層が再生する時間（列の再生が始まってから、いちばん遅いマスが出きるまで）
  popSpan: 550,       // 上のマスから下のマスへ再生が進む時間
  popJit: 250,        // マスごとのばらつき
  pop: 280,           // 1マスがぽこっと出る時間
  liftUp: 250,        // 作業場エレベーターが一番上へ巻き上げられ始める（加工機に流し込みながら）
  doorLit: 300,       // 家に入るとき戸口が明るくなる時間
  lampsOut: [700, 500], // 最後の人が入ってから明かりが落ちはじめるまで／落ちきるまで
  orbGap: 350,
  orbFly: 650,
  rise: 900,          // 次のLvの部品が立ち上がる時間
  cheer: 600,
};
const SPEED = { miner: 0.5, villager: 0.75 }; // 歩く速さ（px/ms）
const SHIRTS = ['#f08c7d', '#82c8eb', '#f3ca72', '#9fd38a', '#d9a3e8', '#f2b880'];
const HAIRS = ['#593b2e', '#3d3040', '#4a352a', '#2e2a3a', '#6a4a30', '#3a2a22'];

// ---- 動く人（採掘師・住人）：時間ごとの区切り（歩く・立つ・手を上げる・消えている）を前もって決めておく ----
function actor(x, y, t, props) {
  return { x, y, t, segs: [], ...props };
}
function walk(a, x, y, speed, carry = null) {
  const dur = Math.max(1, Math.hypot(x - a.x, y - a.y) / speed);
  a.segs.push({ t0: a.t, t1: a.t + dur, x0: a.x, y0: a.y, x1: x, y1: y, mode: 'walk', carry });
  a.t += dur;
  a.x = x;
  a.y = y;
}
function stay(a, dur, mode = 'idle', carry = null) {
  if (dur <= 0) return;
  a.segs.push({ t0: a.t, t1: a.t + dur, x0: a.x, y0: a.y, x1: a.x, y1: a.y, mode, carry });
  a.t += dur;
}
const until = (a, t, mode = 'idle') => stay(a, t - a.t, mode);
function hide(a, x, y, t) {
  a.segs.push({ t0: a.t, t1: t, mode: 'hidden' });
  a.t = t;
  a.x = x;
  a.y = y;
}
function posOf(a, t) {
  const s = a.segs.find((q) => t >= q.t0 && t < q.t1);
  if (!s) {
    const first = a.segs[0];
    if (!first || t < first.t0) return a.hiddenBefore ? null : { x: first?.x0 ?? a.x, y: first?.y0 ?? a.y, mode: 'idle' };
    return a.goneAfter ? null : { x: a.x, y: a.y, mode: 'idle' };
  }
  if (s.mode === 'hidden') return null;
  const u = clamp01((t - s.t0) / (s.t1 - s.t0));
  return { x: lerp(s.x0, s.x1, u), y: lerp(s.y0, s.y1, u), mode: s.mode, carry: s.carry, flip: s.x1 < s.x0 };
}

export function createNight(game, { repaint, getBase, lift }) {
  let seq = null;
  // 1日目の案内（guide.js）：住人が塊をシャワー口へ入れ終えたところで一旦止める（release() で続きから）
  let holdNext = false;
  let onHold = null;

  // ---------- 始める ----------
  // info.clearText：35か所をそろえた日なら、自己ベストを含めた文（day.js が作る）
  function start(info = {}) {
    const n = game.lastNight;
    if (!n) return;
    seq = build(n, info);
    // 作業場エレベーター：2層目より下で終えた日は、加工機に流し込みながら一番上まで戻る
    lift?.ascend(seq.start + T.liftUp, (game.layer ?? 1) - 1);
    sound.playBell('end');
    repaint();
  }

  function build(n, info) {
    const lu = game.lastLevelUp;
    const pieceLv = lu ? lu.stage : game.stage; // 今夜そろった部品のLv
    const gotReal = dioramaGot(game);
    const cols = n.rains.map((rain, k) => {
      if (!rain || rain.amount <= 0) return null;
      const pig = pigment(rain.color);
      return {
        k, rain, pig, matched: rain.color === n.wishes[k],
        before: n.before[k], after: n.after[k],
        lumps: Math.max(1, Math.min(4, Math.ceil(rain.amount / 15))),
      };
    });

    // ---- 採掘師：タンクの前（タンクとタンクのあいだ）に来て手を上げる → エレベーターで地上へ ----
    const F2 = FLOORS[1]; // タンクの階の床
    const MY = F2 - 12;
    const M = Math.max(1, Math.min(HELMET.length, game.charges ?? 3));
    const spots = [0, 1, 2, 3].map((i) => (wsCol(i) + wsCol(i + 1)) / 2).concat([wsCol(K - 1) + 32]);
    const miners = [];
    for (let i = 0; i < M; i++) {
      const a = actor(ROOM.x + 6, MY, T.minersIn + i * 80, { kind: 'miner', i, hiddenBefore: true, goneAfter: true });
      walk(a, spots[i], MY, SPEED.miner);
      until(a, T.drain[0], 'idle');
      until(a, T.drain[1] + 100, 'cheer');
      walk(a, SHAFT_X - 6, MY, SPEED.miner);
      miners.push(a);
    }

    // ---- 塊：加工機からガラス管を上り、ポンプから出て、横に積もる ----
    const lumps = [];
    for (const c of cols) {
      if (!c) continue;
      for (let j = 0; j < c.lumps; j++) {
        const up = T.lumpsAt + j * T.lumpGap + c.k * 90;
        const side = j % 2 ? -1 : 1;
        lumps.push({
          k: c.k, pig: c.pig, up,
          land: up + T.lumpUp + T.lumpPop,
          gx: Math.round(wsCol(c.k) + side * 23 + (j >> 1) * side * 4),
          gy: GROUND_Y - 6 - (j >> 1) * 4,
        });
      }
    }
    lumps.sort((a, b) => a.land - b.land);

    // ---- 住人：焚き火の3人と、家から出てくる3人が、塊をシャワー口へ投げ込む ----
    const doors = HOUSES.map((h) => ({ x: h.x, y: h.y + h.scale * 5 - 12 }));
    const villagers = [];
    SITTERS.forEach((p, i) => villagers.push(actor(p.x, p.y, 1100, { kind: 'villager', i, sitting: true })));
    [1, 2, 0].forEach((h, i) => {
      const a = actor(doors[h].x, doors[h].y, 1200 + i * 100, { kind: 'villager', i: i + 3, hiddenBefore: true, goneAfter: true });
      stay(a, 1);
      villagers.push(a);
    });
    const throwAt = { x: HOPPER_X + 30, y: GROUND_Y - 14 };
    let lastThrow = 0;
    for (const L of lumps) {
      // いちばん早く塊のところへ着ける住人が取りに行く
      let best = null;
      let bestAt = Infinity;
      for (const v of villagers) {
        const at = Math.max(v.t + Math.hypot(L.gx - v.x, L.gy - 10 - v.y) / SPEED.villager, L.land);
        if (at < bestAt) { bestAt = at; best = v; }
      }
      walk(best, L.gx, L.gy - 10, SPEED.villager);
      until(best, L.land);
      stay(best, 50);
      L.pick = best.t;
      walk(best, throwAt.x, throwAt.y, SPEED.villager, L.pig);
      L.throw = best.t;
      stay(best, 80);
      lastThrow = Math.max(lastThrow, L.throw + T.throwFly);
    }

    // ---- 採掘師はエレベーターで地上へ上がり、みんなで焚き火に集まって手を上げ、家に入って寝る ----
    const outAt = T.cabUp[1] + 80;
    miners.forEach((a, i) => {
      hide(a, SHAFT_X, GROUND_Y - 12, outAt + i * 100);
      stay(a, 1);
    });
    const crowd = [...villagers, ...miners];
    const entries = []; // 家に入る時刻（戸口が明るくなる）
    const ring = crowd.map((_, i) => {
      const ang = Math.PI * (0.15 + (1.7 * i) / Math.max(1, crowd.length - 1));
      return { x: FIRE.x + Math.cos(ang) * 58, y: FIRE.y - 8 + Math.sin(ang) * 16 };
    });
    crowd.forEach((a, i) => walk(a, ring[i].x, ring[i].y, a.kind === 'miner' ? SPEED.miner : SPEED.villager));
    const gather = Math.max(...crowd.map((a) => a.t), lastThrow);
    crowd.forEach((a, i) => {
      until(a, gather);
      stay(a, T.cheer, 'cheer');
      stay(a, 60 + i * 50);
      const h = i % doors.length;
      const d = doors[h];
      walk(a, d.x, d.y, a.kind === 'miner' ? SPEED.miner : SPEED.villager);
      a.goneAfter = true;
      entries.push({ h, at: a.t });
    });
    const homeEnd = Math.max(...crowd.map((a) => a.t));
    // 家ごとに、最後の人が入った時刻（ここから少しして明かりが落ち、Zの字が浮かぶ）
    const asleep = HOUSES.map((_, h) => Math.max(0, ...entries.filter((e) => e.h === h).map((e) => e.at)));

    // ---- シャワー：管の中を水が右から左へ進み、通りすぎたシャワーから雨が出る ----
    // 投げ込み終えたら、みんなが帰る・シャワーが流れる・夜になる、の3つを同時に進める（12/11 ユーザー）
    const S = lastThrow + 150;
    const nightAt = S + 800; // ここで夜になりきる
    const tk = Array.from({ length: K }, (_, k) => S + (HOPPER_X - colCenter(k)) / T.front);
    const sprayEnd = Math.max(...tk) + T.spray;
    const regenAt = S + 300;
    // 地層の再生：列ごとにシャワーが通ったあと、上のマスから順に、ばらつきながらぽこっと出る
    const pops = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < K * CW; c++) {
      const k = Math.floor(c / CW);
      const at = tk[k] + 200 + (r / Math.max(1, ROWS - 1)) * T.popSpan + hash(c, r, 707) * T.popJit;
      pops.push({ c, r, k, at, ...cellCenter(c, r) });
    }
    const regenEnd = Math.max(...pops.map((q) => q.at)) + T.pop;

    // ---- 大地：育てきった色の光が、半透明の部品へ飛んでいく ----
    const orbs = [];
    let orbT = S + 700;
    for (const g of n.grownColors ?? []) {
      if (g.dup) continue;
      const startAt = Math.max(orbT, tk[g.k] + 400);
      orbs.push({ k: g.k, color: g.color, lv: pieceLv, start: startAt, arrive: startAt + T.orbFly });
      orbT = startAt + T.orbGap;
    }
    const dups = (n.grownColors ?? []).filter((g) => g.dup).map((g) => ({ k: g.k, at: tk[g.k] + 500 }));
    const orbsEnd = orbs.length ? Math.max(...orbs.map((o) => o.arrive)) : S + 700;
    const levelAt = lu ? orbsEnd + 300 : null;
    const rise = lu ? [levelAt + 600, levelAt + 600 + T.rise] : null;


    const end = Math.max(homeEnd + 200, nightAt + 1200, sprayEnd + 200, regenEnd + 100, orbsEnd + 600, rise ? rise[1] + 200 : 0, levelAt ? levelAt + 1200 : 0);

    // 今夜そろった部品（光が届くまでは半透明のまま）
    const pending = new Set(orbs.map((o) => `${o.color}:${o.lv}`));
    return {
      start: performance.now(), n, info, lu, pieceLv, gotReal, cols, miners, villagers, lumps, top: tankTop(n.tanks),
      S, tk, sprayEnd, regenAt, regenEnd, pops, entries, asleep, orbs, dups, levelAt, rise, end, pending, lastThrow, homeEnd, nightAt,
      revealed: new Set(), regenDone: false, risen: !lu, snap: null, bellAt: null, cued: new Set(),
      gotGame: null, holdAt: holdNext ? S - 60 : null, held: false,
    };
  }

  // 家の窓の明かり（1＝ふつう）。みんな入ってしばらくすると落ちる。朝の鐘でまたともる
  function houseLamp(h, now) {
    if (!seq || seq.bellAt || !seq.asleep[h]) return 1;
    const u = clamp01((elapsed(now) - seq.asleep[h] - T.lampsOut[0]) / T.lampsOut[1]);
    return 1 - 0.8 * ease(u);
  }

  let frozen = null; // デバッグ用：時間を止めて、その場面を見る（night.at(ミリ秒)）。案内で止めるときもこれを使う
  const elapsed = (now) => frozen ?? now - seq.start;
  function release() {
    if (!seq?.held) return;
    seq.start = performance.now() - frozen;
    frozen = null;
    seq.held = false;
    seq.holdAt = null;
  }

  // ---------- 時間が来たら、土台の絵を描き直す ----------
  // 効果音：その時刻を過ぎたら1回だけ鳴らす（クリックで飛ばしたときは、飛ばした分をまとめて鳴らさない）
  function cues(t, skipped = false) {
    const s = seq;
    const cue = (key, at, fn) => {
      if (at == null || t < at || s.cued.has(key)) return;
      s.cued.add(key);
      if (!skipped) fn();
    };
    s.lumps.forEach((L, i) => {
      cue(`lo${i}`, L.up + T.lumpUp, sfxLumpOut);          // ポンプから塊が飛び出す
      cue(`ll${i}`, L.land, sfxOreIn);                      // 地面に落ちる
      cue(`lt${i}`, L.throw + T.throwFly, sfxSplash);       // シャワーの口へ投げ込む
    });
    for (let k = 0; k < K; k++) if (s.cols[k]) cue(`sh${k}`, s.tk[k], sfxShower);
    for (let k = 0; k < K; k++) cue(`rg${k}`, s.tk[k] + 260, sfxRegen); // 地層がぽこぽこ戻る
    s.orbs.forEach((o, i) => {
      cue(`os${i}`, o.start, sfxOrb);
      cue(`oa${i}`, o.arrive, sfxPieceIn);
    });
    cue('lv', s.levelAt, sfxLevelUp);
    cue('dawn', s.end, sfxDawn);
  }

  function update(now) {
    if (!seq) return;
    if (seq.holdAt != null && !seq.held && frozen == null && now - seq.start >= seq.holdAt) {
      seq.held = true;
      frozen = seq.holdAt;
      onHold?.();
    }
    const t = elapsed(now);
    cues(t);
    let dirty = false;
    if (!seq.regenDone && t >= seq.regenAt) {
      // 地層の再生：今の地層の絵をとっておき、翌朝の地層に入れ替える。とっておいた絵のマスを、ひとつずつ新しいマスに置き換える
      const base = getBase();
      if (t < seq.regenEnd) {
        seq.snap = document.createElement('canvas');
        seq.snap.width = SCREEN_W;
        seq.snap.height = SCREEN_H;
        const g = seq.snap.getContext('2d');
        g.drawImage(base, 0, 0);
        // 作業場エレベーターで戻ってきた1層目の地層（土台はまだ最後の層のまま）
        const hold = lift?.takeHold();
        if (hold) g.drawImage(hold, 0, STRATA_TOP);
      } else {
        lift?.takeHold();
      }
      seq.regenDone = true;
      game.nextDay();
      dirty = true;
    }
    for (const o of seq.orbs) {
      const key = `${o.color}:${o.lv}`;
      if (t >= o.arrive && !seq.revealed.has(key)) { seq.revealed.add(key); dirty = true; }
    }
    if (!seq.risen && seq.rise && t >= seq.rise[1]) { seq.risen = true; dirty = true; }
    if (dirty) repaint();
    // 演出が終わった（朝の鐘の前）：途中保存の合図。ゲームの中はもう翌朝
    if (!seq.endedFired && seq.regenDone && t >= seq.end) { seq.endedFired = true; onEnded?.(); }
    if (seq.bellAt && now - seq.bellAt > 1000) finish();
  }

  function finish() {
    seq = null;
    repaint();
    onMorning?.();
  }
  let onMorning = null;
  let onEnded = null;

  // ---------- クリック：途中なら終わった姿まで飛ばす。終わっていたら朝の鐘 ----------
  function click() {
    if (!seq) return false;
    const now = performance.now();
    if (seq.bellAt || seq.held) return true; // 止めている間は案内の「つづき」で進める
    // 止める場所の手前なら、止める場所まで飛ばす
    if (seq.holdAt != null && elapsed(now) < seq.holdAt) {
      seq.start = now - seq.holdAt;
      lift?.skip(now);
      cues(elapsed(now), true);
      update(now);
      return true;
    }
    if (elapsed(now) < seq.end) {
      seq.start = now - seq.end - 1;
      lift?.skip(now);
      cues(elapsed(now), true);
      sfxDawn();
      update(now);
      return true;
    }
    seq.bellAt = now;
    sound.playBell('start');
    return true;
  }

  // ---------- 土台の絵への指示（main.js の paintBase が使う） ----------
  function baseOpts() {
    if (!seq) return {};
    const s = seq;
    const got = (c, lv) => s.gotReal(c, lv) && (!s.pending.has(`${c}:${lv}`) || s.revealed.has(`${c}:${lv}`));
    const ghostLv = s.lu && !s.risen ? s.lu.stage : game.stage;
    return { land: { got, ghostLv }, village: { sitters: false, bell: false }, workshop: { dynamic: true } };
  }

  // 今見せている半透明のLvと、そのLvでそろった数
  function shownLv() {
    const o = baseOpts().land;
    const got = o?.got ?? dioramaGot(game);
    const lv = o ? o.ghostLv : game.stage;
    return { lv, got, done: piecesOfLv(lv).filter((p) => got(p.color, p.lv)).length, total: piecesOfLv(lv).length };
  }

  // ---------- 一日の時間（daycycle.js）：投げ込み終えるころ夕暮れ、家に帰ったら夜、地層が再生しきったら早朝 ----------
  function phaseAt(now) {
    if (!seq) return null;
    if (seq.bellAt) return PHASE.morning;
    const t = elapsed(now);
    const s = seq;
    if (t < s.lastThrow) return lerp(PHASE.evening, PHASE.dusk, t / Math.max(1, s.lastThrow));
    if (t < s.nightAt) return lerp(PHASE.dusk, PHASE.night, ease((t - s.lastThrow) / Math.max(1, s.nightAt - s.lastThrow)));
    const d0 = s.nightAt + 300;
    if (t < d0) return PHASE.night;
    return lerp(PHASE.night, PHASE.dawn, ease(clamp01((t - d0) / Math.max(1, s.end - d0))));
  }

  // ---------- 採掘師が乗る小さいかご（ただ上下するだけ） ----------
  function elevator(now) {
    if (!seq) return {};
    const t = elapsed(now);
    const top = GROUND_Y + 32;
    const bottom = FLOORS[1] - 27;
    let cabY = top;
    if (t >= T.cabDown[0] && t < T.cabDown[1]) { cabY = lerp(top, bottom, ease((t - T.cabDown[0]) / (T.cabDown[1] - T.cabDown[0]))) }
    else if (t >= T.cabDown[1] && t < T.cabUp[0]) cabY = bottom;
    else if (t >= T.cabUp[0] && t < T.cabUp[1]) { cabY = lerp(bottom, top, ease((t - T.cabUp[0]) / (T.cabUp[1] - T.cabUp[0]))) }
    return { cabY: Math.round(cabY) };
  }

  // ---------- 土台のすぐ上：加工機・タンク・管の中の塊・地層の再生・立ち上がる部品 ----------
  function drawUnder(ctx, now) {
    update(now);
    if (!seq) return;
    const t = elapsed(now);
    const s = seq;
    // タンクが減り、加工機に溜まる。塊が出ていくと加工機が減る
    const p = ease(clamp01((t - T.drain[0]) / (T.drain[1] - T.drain[0])));
    const frac = s.n.tanks.map(() => 1 - p);
    const levels = s.cols.map((c) => {
      if (!c) return 0;
      const q = clamp01((t - (T.lumpsAt + c.k * 90)) / (c.lumps * T.lumpGap + T.lumpUp * 0.5));
      return 0.9 * p * (1 - q);
    });
    const sh = lift?.shake(now) ?? { x: 0, y: 0 }; // 作業場エレベーターが揺れているときは一緒に揺れる
    ctx.save();
    ctx.translate(sh.x, sh.y);
    drawMachine(ctx, s.cols.map((c) => c?.pig ?? null), levels);
    drawTanks(ctx, s.n.tanks, { frac, top: s.top, now });
    ctx.restore();
    // ガラス管を上る塊
    for (const L of s.lumps) {
      const u = (t - L.up) / T.lumpUp;
      if (u < 0 || u >= 1) continue;
      const y = lerp(MACHINE.y + 10, GROUND_Y - 40, ease(u));
      drawOreChunkSprite(ctx, Math.round(wsCol(L.k)), Math.round(y), L.pig, 2);
    }
    // 地層の再生：シャワーが通るまでは列ごと前の地層のまま。通ったら、前のマスがひとつずつ新しいマスに入れ替わる。
    // 新しいマスは小さく現れ、少し大きくふくらんでから元の大きさにおさまる（ぽこっ。旧 triggerPopRegen）
    if (s.snap) {
      const base = getBase();
      for (let k = 0; k < K; k++) {
        if (t >= s.tk[k] + 200) continue;
        const x0 = k === 0 ? 0 : Math.round(colLeft(k));
        const x1 = k === K - 1 ? LEFT_W : Math.round(colLeft(k + 1));
        ctx.drawImage(s.snap, x0, STRATA_TOP, x1 - x0, SCREEN_H - STRATA_TOP, x0, STRATA_TOP, x1 - x0, SCREEN_H - STRATA_TOP);
      }
      const R = HEX_R;
      const box = (src, q, scale) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, STRATA_TOP, LEFT_W, SCREEN_H - STRATA_TOP);
        ctx.clip();
        ctx.translate(q.x, q.y);
        ctx.scale(scale, scale);
        hexPath(ctx, 0, 0, R * 1.025);
        ctx.clip();
        const w = Math.ceil(R * 2 + 4);
        ctx.drawImage(src, Math.round(q.x - w / 2), Math.round(q.y - w / 2), w, w, -w / 2, -w / 2, w, w);
        ctx.restore();
      };
      const popping = [];
      for (const q of s.pops) {
        if (t < s.tk[q.k] + 200) continue; // 列ごと前の地層を描いた
        if (t < q.at) box(s.snap, q, 1);
        else if (t < q.at + T.pop) popping.push(q);
      }
      for (const q of popping) {
        const u = (t - q.at) / T.pop;
        box(s.snap, q, 1);
        box(base, q, u < 0.65 ? 0.2 + (u / 0.65) * 0.94 : 1.14 - ((u - 0.65) / 0.35) * 0.14);
      }
      if (t > s.regenEnd) s.snap = null;
    }
    // 次のLvの部品が、下から半透明で立ち上がる
    if (s.rise && !s.risen && t >= s.rise[0]) {
      const u = ease(clamp01((t - s.rise[0]) / T.rise));
      for (const pc of ghostList(game.stage, s.gotReal)) drawGhost(ctx, pc.color, pc.lv, GHOST_ALPHA * u, Math.round((1 - u) * 18));
    }
  }

  // ---------- 人と小物：鐘楼・シャワー・管の水・地面の塊・住人・採掘師・芽 ----------
  function drawActors(ctx, now) {
    if (!seq) return;
    const t = elapsed(now);
    const s = seq;
    const ringing = s.bellAt && now - s.bellAt < 900;
    drawBellTower(ctx, BELL.x, BELL.y, now, ringing);
    // 管の中を進む水（透明な管なので見える）
    if (t >= s.S && t < s.sprayEnd + 700) {
      const fx = Math.max(0, HOPPER_X - (t - s.S) * T.front);
      const fade = 1 - clamp01((t - s.sprayEnd) / 700);
      ctx.fillStyle = `rgba(150, 210, 255, ${0.5 * fade})`;
      ctx.fillRect(Math.round(fx), PIPE_Y - PIPE_IN, Math.round(HOPPER_X - fx), PIPE_IN * 2);
      // 中を流れる色の粒（シャワー口に入れた塊の色）
      const colsOn = s.cols.filter(Boolean);
      for (let j = 0; j < 46 && colsOn.length; j++) {
        const x = HOPPER_X - ((t - s.S) * T.front * 1.05 - j * 26);
        if (x < fx || x > HOPPER_X) continue;
        const c = colsOn[j % colsOn.length].pig;
        ctx.globalAlpha = fade;
        ctx.fillStyle = c.base;
        ctx.fillRect(Math.round(x), PIPE_Y - 2 + (j % 3) - 1, 4, 3);
        ctx.fillStyle = c.light;
        ctx.fillRect(Math.round(x), PIPE_Y - 2 + (j % 3) - 1, 2, 1);
        ctx.globalAlpha = 1;
      }
    }
    // シャワーヘッドと雨のしずく
    for (let k = 0; k < K; k++) {
      const c = s.cols[k];
      const on = c && t >= s.tk[k] && t < s.tk[k] + T.spray;
      drawShowerHead(ctx, k, { colorDef: c && t >= s.tk[k] ? c.pig : null, spraying: on });
      if (c) drawSpray(ctx, k, c, t - s.tk[k]);
    }
    // 芽（願いどおりの雨が当たった区画は、育ちの段階ぶんの芽が出る）
    for (const c of s.cols) {
      if (!c || !c.matched) continue;
      const cnt = c.after.stage * 5;
      for (let j = 0; j < cnt; j++) {
        const at = s.tk[c.k] + 300 + j * 60;
        if (t < at) continue;
        const g = clamp01((t - at) / 260);
        const x = Math.round(colLeft(c.k) + 10 + hash(j, c.k, 301) * (COL_W - 20));
        const y = Math.round(FIELD_TOP + 10 + hash(j, c.k, 302) * (GROUND_Y - FIELD_TOP - 22));
        const h = Math.round(3 + 5 * g);
        ctx.fillStyle = '#3f8a4f';
        ctx.fillRect(x, y - h, 2, h);
        ctx.fillStyle = '#6cc27a';
        ctx.fillRect(x - 2, y - h, 2, 2);
        ctx.fillRect(x + 2, y - h + 1, 2, 2);
        if (g >= 1 && j % 3 === 0) {
          ctx.fillStyle = c.pig.light;
          ctx.fillRect(x, y - h - 2, 2, 2);
        }
      }
    }
    // 地面に積もった塊・運ばれている塊・投げ込まれる塊
    for (const L of s.lumps) {
      if (t >= L.up + T.lumpUp && t < L.land) {
        const u = (t - L.up - T.lumpUp) / T.lumpPop;
        const x0 = wsCol(L.k);
        const y0 = GROUND_Y - 40;
        drawOreChunkSprite(ctx, Math.round(lerp(x0, L.gx, u)), Math.round(lerp(y0, L.gy, u) - Math.sin(u * Math.PI) * 26), L.pig, 2.5);
      } else if (t >= L.land && t < L.pick) {
        drawOreChunkSprite(ctx, L.gx, L.gy, L.pig, 2.5);
      } else if (t >= L.throw && t < L.throw + T.throwFly) {
        const u = (t - L.throw) / T.throwFly;
        drawOreChunkSprite(ctx, Math.round(lerp(HOPPER_X + 34, HOPPER_X, u)), Math.round(lerp(GROUND_Y - 26, GROUND_Y - 44, u) - Math.sin(u * Math.PI) * 34), L.pig, 2.5);
      }
    }
    // 寝た家は窓の明かりが消える（絵の窓：家の模様の左下の 2×2 ドット）
    HOUSES.forEach((h, i) => {
      const off = (1 - houseLamp(i, now)) / 0.8;
      if (off <= 0) return;
      ctx.fillStyle = `rgba(52, 46, 70, ${0.85 * off})`;
      ctx.fillRect(Math.round(h.x - (14 * h.scale) / 2) + 3 * h.scale, Math.round(h.y - (10 * h.scale) / 2) + 6 * h.scale, 2 * h.scale, 2 * h.scale);
    });
    // 住人と採掘師（奥にいる人から描く）
    const people = [...s.villagers, ...s.miners]
      .map((a) => ({ a, p: posOf(a, t) }))
      .filter((o) => o.p)
      .sort((a, b) => a.p.y - b.p.y);
    for (const { a, p } of people) drawPerson(ctx, a, p, now);
  }

  function drawSpray(ctx, k, c, age) {
    if (age < 0 || age > T.spray + 700) return;
    const cx = colCenter(k);
    const n = Math.floor((T.spray - 550) / 9);
    for (let i = 0; i < n; i++) {
      const b = i * 9;
      // 上向き：放物線を描いて大地の手前の帯に降る
      let u = (age - b) / 600;
      if (u >= 0 && u < 1) {
        const dx = (hash(i, k, 311) - 0.5) * COL_W * 0.95;
        const yt = FIELD_TOP + 4 + hash(i, k, 312) * (GROUND_Y - FIELD_TOP - 16);
        const peak = 50 + hash(i, k, 313) * 50;
        const y0 = PIPE_Y - 30;
        const x = cx + dx * u;
        const y = y0 + (yt - y0) * u - peak * 4 * u * (1 - u);
        ctx.fillStyle = i % 3 ? c.pig.base : c.pig.light;
        ctx.fillRect(Math.round(x), Math.round(y), 4, 4);
        if (u > 0.9) {
          ctx.fillStyle = c.pig.light;
          ctx.fillRect(Math.round(x) - 3, Math.round(y) + 2, 2, 1);
          ctx.fillRect(Math.round(x) + 4, Math.round(y) + 2, 2, 1);
        }
      }
      // 下向き：地層へ降りそそぐ
      u = (age - b - 12) / 450;
      if (u >= 0 && u < 1) {
        const dx = (hash(i, k, 321) - 0.5) * COL_W * 0.8;
        const y0 = PIPE_Y + 30;
        const yt = STRATA_TOP + 10 + hash(i, k, 322) * 70;
        ctx.globalAlpha = 1 - u * 0.6;
        ctx.fillStyle = i % 2 ? c.pig.base : c.pig.light;
        ctx.fillRect(Math.round(cx + dx * u), Math.round(y0 + (yt - y0) * u * u), 2, 4);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawPerson(ctx, a, p, now) {
    const bob = p.mode === 'walk' ? -Math.abs(Math.sin(now * 0.02 + a.i)) * 2 : 0;
    const x = Math.round(p.x);
    const y = Math.round(p.y + bob);
    // 足もとの影
    ctx.fillStyle = 'rgba(8, 10, 18, 0.35)';
    ctx.fillRect(x - 8, Math.round(p.y) + 11, 16, 3);
    // 12/17：陰影・ふち・影・縁の光つき（figure.js）。採掘師は昼と同じく一回り大きく（足もとの高さは同じ）
    if (a.kind === 'miner') {
      const my = y - 4;
      figure(ctx, x, my, (c) => drawMinerSprite(c, x, my, {
        flipX: p.flip, walkFrame: Math.floor(now * 0.012) % 2, cheering: p.mode === 'cheer',
        helmetColor: HELMET[a.i], suitColor: SUIT[a.i], scale: 4,
      }), { dot: 4 });
      return;
    }
    const style = { shirtColor: SHIRTS[a.i % SHIRTS.length], hairColor: HAIRS[a.i % HAIRS.length], scale: 3 };
    if (p.mode === 'cheer') { const cy = y - (Math.floor(now / 180) % 2) * 2; figure(ctx, x, cy, (c) => drawVillagerSprite(c, x, cy, { ...style, cheering: true })); }
    else if (p.mode === 'walk' || p.carry) figure(ctx, x, y, (c) => drawVillagerCarrierSprite(c, x, y, { ...style, flipX: p.flip, carryColorDef: p.carry ?? null }));
    else figure(ctx, x, y, (c) => drawVillagerSprite(c, x, y, style));
  }

  // ---------- 光（加算）：大地の光・シャワーの口・飛んでいく光・再生の光・半透明の部品のゆらぎ ----------
  function glow(ctx, x, y, rx, ry, color, a) {
    if (a <= 0.003) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    g.addColorStop(0, css(color, a));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }

  function drawLights(ctx, now) {
    if (!seq && game.phase !== 'night') return;
    const t = seq ? elapsed(now) : 0;
    // 半透明の部品は、その色でほのかにゆらぐ
    const { lv, got } = shownLv();
    for (const pc of ghostList(lv, got)) {
      const b = pieceBox(pc.color, pc.lv);
      const r = Math.min(90, Math.max(30, (b.x1 - b.x0) * 0.6));
      glow(ctx, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, r, r * 0.7, rgb(COLORS[pc.color].glow), 0.1 + 0.05 * Math.sin(now * 0.003 + pc.lv + pc.x));
    }
    if (!seq) return;
    const s = seq;
    for (let k = 0; k < K; k++) {
      const c = s.cols[k];
      if (!c) continue;
      const col = rgb(c.pig.light);
      // シャワーの口の光
      const on = clamp01((t - s.tk[k]) / 200) * (1 - clamp01((t - s.tk[k] - T.spray) / 500));
      glow(ctx, colCenter(k), PIPE_Y - 30, 34, 22, col, 0.5 * on);
      glow(ctx, colCenter(k), PIPE_Y + 30, 34, 22, col, 0.4 * on);
      // 願いどおりの雨が当たった地面は、その色に光る（育つほど強く）
      if (c.matched) {
        const g = clamp01((t - s.tk[k] - 200) / 1200);
        const a = g * (0.22 + 0.1 * c.after.stage) * (0.88 + 0.12 * Math.sin(now * 0.004 + k));
        glow(ctx, colCenter(k), (FIELD_TOP + GROUND_Y) / 2, COL_W * 0.62, 30, rgb(COLORS[c.rain.color].glow), a);
      }
    }
    // 地層の再生の光：ぽこっと出たマスが、その列の雨の色でふわっと光る
    if (s.regenDone && t < s.regenEnd + 400) {
      for (const q of s.pops) {
        const u = (t - q.at) / (T.pop + 300);
        if (u <= 0 || u >= 1) continue;
        const c = s.cols[q.k];
        glow(ctx, q.x, q.y, HEX_R * 1.3, HEX_R * 1.3, c ? rgb(c.pig.light) : [200, 230, 255], 0.38 * Math.sin(u * Math.PI));
      }
    }
    // 家に入るとき、戸口がぽっと明るくなる
    for (const e of s.entries) {
      const f = (t - e.at + 120) / T.doorLit;
      if (f < 0 || f >= 1) continue;
      const d = HOUSES[e.h];
      glow(ctx, d.x, d.y + d.scale * 5 - 14, 18, 22, [255, 214, 140], 0.55 * Math.sin(f * Math.PI));
    }
    // 飛んでいく光と、届いたときの光の輪
    for (const o of s.orbs) {
      const col = rgb(COLORS[o.color].glow);
      const b = pieceBox(o.color, o.lv);
      const tx = (b.x0 + b.x1) / 2;
      const ty = (b.y0 + b.y1) / 2;
      if (t >= o.start && t < o.arrive) {
        const sx = colCenter(o.k);
        const sy = FIELD_TOP + 20;
        const cy = Math.min(sy, ty) - 110;
        for (let j = 0; j < 7; j++) {
          const u = ease(clamp01((t - o.start - j * 40) / T.orbFly));
          const x = (1 - u) * (1 - u) * sx + 2 * u * (1 - u) * ((sx + tx) / 2) + u * u * tx;
          const y = (1 - u) * (1 - u) * sy + 2 * u * (1 - u) * cy + u * u * ty;
          glow(ctx, x, y, j ? 12 - j : 22, j ? 12 - j : 22, col, j ? 0.5 - j * 0.06 : 0.95);
        }
      }
      const f = (t - o.arrive) / 700;
      if (f >= 0 && f < 1) {
        glow(ctx, tx, ty, 40 + f * 70, (40 + f * 70) * 0.7, col, 0.7 * (1 - f));
        ctx.strokeStyle = css(col, 0.8 * (1 - f));
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(tx, ty, 14 + f * 80, (14 + f * 80) * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // クリアした部品は、その色の光でゆっくり明滅する（部品そのものが光る）
    for (const o of s.orbs) {
      if (t < o.arrive) continue;
      const w = 0.5 - 0.5 * Math.cos((t - o.arrive) * 0.0026);
      drawGhost(ctx, o.color, o.lv, 0.12 + 0.3 * w);
      const b = pieceBox(o.color, o.lv);
      glow(ctx, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 60, 40, rgb(COLORS[o.color].glow), 0.08 + 0.18 * w);
    }
    // 朝の鐘の輪
    if (s.bellAt) {
      const f = (now - s.bellAt) / 600;
      if (f < 1) {
        ctx.strokeStyle = `rgba(255, 232, 138, ${0.9 * (1 - f)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(BELL.x, BELL.y - 20, 10 + f * 60, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // ---------- 文字：雨の量・クリア・Lv・レベルアップ・朝の合図 ----------
  // 木札は背景から浮くので、背景と同じ粗いドットの光る文字にする（12/11 ユーザー）
  function drawLabels(ctx, now) {
    if (!seq && game.phase !== 'night') return;
    const t = seq ? elapsed(now) : 0;
    const s = seq;
    // 今のLv（左上）
    const sl = shownLv();
    if (sl.total) dotText(ctx, `Lv${sl.lv}  ${sl.done}/${sl.total}`, 18, 30, { px: 11, dot: 2, color: '#f3e2bd', glow: 0.35, align: 'left' });
    else dotText(ctx, 'すべての景色がそろいました', 18, 30, { px: 11, dot: 2, color: '#fff0a0', glow: 0.5, align: 'left' });
    if (!s) return;
    // 雨の量：雨が降った地面の上に、その雨の色の光る数字。下に区画の育ちの印（今夜進んだ分は光る）
    for (let k = 0; k < K; k++) {
      const c = s.cols[k];
      if (!c || t < s.tk[k] + 150) continue;
      const a = clamp01((t - s.tk[k] - 150) / 250) * (c.matched ? 1 : 0.55);
      const x = Math.round(colCenter(k));
      const y = FIELD_TOP + 18 - Math.round((1 - clamp01((t - s.tk[k] - 150) / 250)) * 8);
      dotText(ctx, String(c.rain.amount), x, y, { dot: 4, color: c.pig.light, glow: c.matched ? 0.8 : 0.25, alpha: a });
      const N = CONFIG.plotStages.length;
      const same = c.after.color === c.before.color;
      dotPips(ctx, N, c.after.stage, x, y + 24, { size: 6, gap: 5, color: c.pig.light, litFrom: same ? c.before.stage : 0, alpha: a, now });
    }
    // かぶり（もうそろっている色をもう一度育てきった）
    for (const d of s.dups) {
      if (t < d.at) continue;
      const a = clamp01((t - d.at) / 300);
      dotText(ctx, `かぶり 雨+${Math.round((CONFIG.stages?.dupBonus ?? 0) * 100)}%`, Math.round(colCenter(d.k)), FIELD_TOP - 14 - Math.round((1 - a) * 8), { px: 10, dot: 2, color: '#ffe08a', glow: 0.6, alpha: a });
    }
    // クリア（実体になった部品の上。部品はゆっくり明滅する：drawLights）
    for (const o of s.orbs) {
      if (t < o.arrive) continue;
      const a = clamp01((t - o.arrive) / 300);
      const b = pieceBox(o.color, o.lv);
      const x = Math.round((b.x0 + b.x1) / 2);
      const y = Math.round(Math.max(26, b.y0 - 14) - (1 - a) * 10);
      dotText(ctx, 'クリア', x, y, { px: 10, dot: 2, color: COLORS[o.color].glow, glow: 0.5 + 0.3 * Math.sin(now * 0.003), alpha: a });
    }
    // レベルアップ・制覇
    if (s.levelAt && t >= s.levelAt) {
      const a = clamp01((t - s.levelAt) / 400);
      const lu = s.lu;
      const y = 92 - Math.round((1 - a) * 12);
      dotText(ctx, 'レベルアップ！', 420, y, { px: 12, dot: 3, color: '#ffe08a', glow: 0.7 + 0.2 * Math.sin(now * 0.004), alpha: a });
      const lines = [
        `Lv${lu.stage} の景色がそろいました`,
        Object.entries(lu.gains).map(([key, v]) => `${CONFIG.powerNames[key]} +${v}`).join('　'),
        game.stage <= (CONFIG.stages?.count ?? 0) ? `明日から Lv${game.stage}：要る雨 ×${+game.stageScale.toFixed(1)}` : '',
        ...game.strataFrom(game.stage).flatMap((S) => [`新しい地層：${S.name}`, S.note]),
        s.info.clearText ?? '',
      ].filter(Boolean);
      lines.forEach((l, i) => dotText(ctx, l, 420, y + 34 + i * 22, { px: 10, dot: 2, color: '#f3e2bd', glow: 0.25, alpha: a }));
    } else if (s.info.clearText && t >= s.end - 600) {
      dotText(ctx, s.info.clearText, 420, 92, { px: 10, dot: 2, color: '#fff0a0', glow: 0.5 });
    }
    // 寝ている家：屋根の上に Z の字がゆっくり浮かんで消える（朝の鐘まで）
    if (!s.bellAt) HOUSES.forEach((h, i) => {
      const from = s.asleep[i] + T.lampsOut[0] + T.lampsOut[1];
      if (!s.asleep[i] || t < from) return;
      for (let j = 0; j < 3; j++) {
        const f = ((t - from) / 2400 + j / 3) % 1;
        if (t - from < (j / 3) * 2400) continue;
        const x = Math.round(h.x + h.scale * 3 + Math.sin(f * 5 + i) * 3 + f * 12);
        const y = Math.round(h.y - h.scale * 6 - f * 26);
        dotText(ctx, 'Z', x, y, { px: 6 + j, dot: 2, color: '#ffe9b8', glow: 0.3, alpha: Math.sin(f * Math.PI) * 0.75 });
      }
    });
    // 演出中：飛ばせることの合図／終わったら：朝の鐘の合図
    if (t < s.end) {
      if (!s.held) dotText(ctx, 'クリックでとばす', 18, 52, { px: 9, dot: 2, color: '#d9c49a', glow: 0, alpha: 0.7, align: 'left' });
    } else if (!s.bellAt) {
      const a = clamp01((t - s.end) / 400) * (0.75 + 0.25 * Math.sin(now * 0.005));
      dotText(ctx, 'クリックで朝の鐘', BELL.x, BELL.y - 62, { px: 10, dot: 2, color: '#fff1cf', glow: 0.6, alpha: a });
    }
  }

  return {
    start, click, update, baseOpts, elevator, drawUnder, drawActors, drawLights, drawLabels,
    houseLamp,
    // 鉱石のきらめき（新しい地層のもの）は、地層が再生しきるまで出さない
    strataLightsAlpha: (now) => {
      if (!seq || !seq.regenDone) return 1;
      return clamp01((elapsed(now) - seq.regenEnd) / 400);
    },
    active: () => !!seq,
    phaseAt,
    snapsPhase: () => !!seq && !seq.bellAt,
    // デバッグ用：at(ms) でその時刻の場面に止める／at(null) で動かす。info() で時刻の目安
    at: (ms) => { if (!seq) return; if (ms == null) { seq.start = performance.now() - frozen; frozen = null; } else frozen = ms; },
    info: () => seq && { S: seq.S, tk: seq.tk.map(Math.round), end: Math.round(seq.end), levelAt: seq.levelAt, orbs: seq.orbs.map((o) => [o.color, o.start, o.arrive]), lumps: seq.lumps.length },
    onMorning: (fn) => { onMorning = fn; },
    onEnded: (fn) => { onEnded = fn; },
    // 1日目の案内用
    setHold: (v) => { holdNext = v; if (!v && seq?.held) release(); else if (!v && seq) seq.holdAt = null; },
    onHold: (fn) => { onHold = fn; },
    release,
    // 演出の今：null（演出なし）・'play'・'held'（止めている）・'ended'（終わって朝の鐘待ち）・'bell'（鐘が鳴った）
    state: (now = performance.now()) => (!seq ? null : seq.bellAt ? 'bell' : seq.held ? 'held' : elapsed(now) >= seq.end ? 'ended' : 'play'),
  };
}
