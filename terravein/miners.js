// 掘る演出（旧 v3 の動きをそのまま流用。段階3の前倒し）
// 1. 採掘師は常駐しない（タンクの表示と重なるため。12/10 ユーザー）。
// 2. マスをクリックすると、採掘師がそのマスの横へ上から飛び降りて、つるはしを振り下ろす。当たった瞬間に連鎖が始まる。
// 3. 割れたマスから、鉱石のかけらが1〜2個ころんと飛び出して、その場に転がる（ぽろぽろ）。
// 4. 連鎖が終わって鉱石が落ち着いたら、すぐに採掘師が拾い集めて頭に積み、右下の坑道から作業場へ投げ入れる
//    （多いときは仲間が駆けつけて手分けする）。運ぶのは見た目だけなので、待たずに次を掘れる・次の層へ進める。
// 採掘が終わったら（作業場の時間）採掘師は消える。見た目だけ。ゲームの中身（タンクの量）は掘った瞬間に決まっている。
// 5. 残り手数（12/11 試遊）：地層の空き地に、その層の手数ぶんの採掘師が立つ。つるはしを振っている人が残り手数で、
//    1手掘るごとに1人が手を上げて止まる。層が変わる・掘り終えると、全員手を振って消える。
// 6. 掘り終えたら、パイプ盤面のそばに数人が現れて、パイプをいじるよう促す。雨を降らせると消える。

import { sfxOreIn } from './sfx.js';
import { drawMinerSprite as oldMiner, drawMinerPickaxeSprite as oldPickaxe, drawOreChunkSprite } from './src/sprites.js';
import { figure } from './figure.js';
import { COLORS as OLD_COLORS } from './src/palette.js';
import { STRATA_TOP, STRATA_X, COLS, ROWS, SQ3, HEX_R, cellCenter, ROOM, RIGHT_X, K, colLeft, COL_W, DAY } from './layout.js';
import { hash } from './strata.js';

const DOT = 3;
// 採掘師の絵の大きさ（12/17 ユーザー：もう少しだけ大きく。3 → 4）。足もとの高さは前と同じに保つ
const FIG = 4;
const lift = (y) => y - (FIG - DOT) * 4;
// 陰影・ふち・影・縁の光つきで描く（figure.js）
function drawMinerSprite(ctx, x, y, st) {
  const yy = lift(y);
  figure(ctx, x, yy, (c) => oldMiner(c, x, yy, { ...st, scale: FIG }), { dot: FIG });
}
function drawMinerPickaxeSprite(ctx, x, y, st) {
  const yy = lift(y);
  figure(ctx, x, yy, (c) => oldPickaxe(c, x, yy, { ...st, scale: FIG }), { dot: FIG });
}
export const HELMET = ['#f3ca72', '#7de0c6', '#f2948a', '#8cc2ff', '#d4a8ff'];
export const SUIT = ['#4f7ea8', '#5a8a6e', '#8c5e7a', '#646ea8', '#99744d'];
const SWING = 320;      // つるはしを振る時間（旧と同じ）
const IMPACT = 155;     // 振り下ろして当たるまで（旧と同じ）
const APPROACH = 170;   // マスの横まで跳ぶ時間
const STRATA_W = SQ3 * HEX_R * (COLS + 0.5);
// 昼は作業場の上に部品の欄が乗るので、見えている下の階（看板の横）へ投げ入れる
const TUNNEL = { x: RIGHT_X + 8, y: 864 };  // 作業場への坑道の口（下の階）
const FLOOR = { x: ROOM.x + 20, y: 872 };   // 投げ入れた鉱石が落ちる床
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (u) => u * u * (3 - 2 * u);

export function createMiners(game) {
  let board = game.board;
  let used = [];       // この層で掘った採掘師 { i, x, y, flip, swingAt, chunks, haulAt }
  let chunks = [];     // 転がっている鉱石 { x0, y0, x, y, color, bornAt, dur, peak, scale, picked }
  let hauls = [];      // 鉱石を運んでいる採掘師 { s, wps, startAt, departAt, arriveAt, carryDur, throws, vanishAt }

  let crew = [];       // 地層に立つ採掘師（残り手数）{ x, y, i, flip, done, doneAt, bornAt }
  let crewBoard = null;
  let leaving = [];    // 手を振って消える採掘師 { x, y, i, flip, at }
  let pipeCrew = null; // 掘り終えたあと、パイプのそばで促す採掘師 { list, at }

  const n = () => Math.max(game.charges, game.chargesLeft);

  // 層が変わったら、掘った人と転がっている鉱石を片づける（運んでいる最中の人はそのまま運び続ける）
  function resetIfNewBoard() {
    if (game.board === board) return;
    settlePicked(performance.now());
    board = game.board;
    used = [];
    chunks = chunks.filter((ch) => ch.hauled && !ch.picked);
  }
  // 拾う時刻を過ぎた鉱石は、絵を描いていなかった間（層が流れている間など）でも拾ったことにする
  const settlePicked = (now) => { for (const ch of chunks) if (now >= ch.pickAt) ch.picked = true; };

  // ---- 残り手数の採掘師 ----
  // 鉱石・岩・部品のない空き地に、手数ぶん、横に散らして立たせる
  function buildCrew(now) {
    const cells = game.board.cells;
    const count = game.charges;
    const free = [];
    for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
      const x = cells[r][c];
      if (x.color || x.vein || (x.burst && !x.broken) || ((x.item || x.relic) && !x.taken)) continue;
      // 真上のマスも空いているところ（頭が鉱石に重なりにくい）
      const up = cells[r - 1][c];
      free.push({ c, r, open: !up.color && !up.vein ? 0 : 1 });
    }
    const taken = [];
    const list = [];
    for (let i = 0; i < count; i++) {
      const target = ((i + 0.5) / count) * COLS;
      let best = null;
      let bd = Infinity;
      for (const f of free) {
        if (taken.some((t) => Math.abs(t.c - f.c) < 3 && Math.abs(t.r - f.r) < 3)) continue;
        const d = Math.abs(f.c - target) + f.open * 2 + hash(f.c, f.r, 71 + i) * 1.5;
        if (d < bd) { bd = d; best = f; }
      }
      if (!best) best = free[i % Math.max(1, free.length)] ?? { c: Math.round(target), r: ROWS - 2 };
      taken.push(best);
      const p = cellCenter(best.c, best.r);
      list.push({ x: p.x, y: p.y + 4, i: i % HELMET.length, flip: hash(best.c, best.r, 5) < 0.5, done: false, doneAt: 0, bornAt: now });
    }
    // 途中から始めたとき（読み込み直しなど）は、使った手数ぶん手を上げておく
    list.slice(0, Math.max(0, game.charges - game.chargesLeft)).forEach((m) => { m.done = true; });
    crew = list;
    crewBoard = game.board;
  }
  function dismissCrew(now) {
    for (const m of crew) leaving.push({ ...m, at: now });
    crew = [];
  }
  // 1手掘ったら、掘ったマスにいちばん近い、まだ動いている人が手を上げて止まる
  function markUsed(c, r, now) {
    const p = cellCenter(c, r);
    let best = null;
    let bd = Infinity;
    for (const m of crew) {
      if (m.done) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < bd) { bd = d; best = m; }
    }
    if (best) { best.done = true; best.doneAt = now; }
    return best;
  }

  // マスをクリックしたとき。当たった瞬間に onImpact を呼ぶ（そこから連鎖の動きが始まる）
  function dig(c, r, onImpact) {
    resetIfNewBoard();
    const slot = n() - game.chargesLeft - 1; // detonate で1つ減ったあとに呼ばれる
    const p = cellCenter(c, r);
    const flip = p.x > STRATA_X + STRATA_W / 2; // 画面の右半分では左向きに叩く
    const now = performance.now();
    // 掘りに行くのは、手を上げて止まる人と同じ人（同じ色。12/11 ユーザー）
    const who = markUsed(c, r, now);
    used.push({
      i: who ? who.i : Math.max(0, slot) % HELMET.length,
      fromX: p.x + (flip ? 14 : -14), fromY: p.y - 46, // 常駐はしない。クリックしたマスの上から飛び降りてくる
      x: p.x + (flip ? 14 : -14), y: p.y + 4,
      flip, bornAt: now, swingAt: now + APPROACH,
      onImpact, impacted: false, chunks: [], haulAt: Infinity,
    });
  }

  // 割れた塊ごとに呼ぶ：マスから鉱石のかけらが飛び出して転がる
  function breakCells(o, now = performance.now()) {
    const col = OLD_COLORS[o.color];
    if (!col) return;
    const m = used[used.length - 1];
    for (const [c, r] of o.cells) {
      const p = cellCenter(c, r);
      const count = hash(c, r, 101) < 0.42 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const rx = (hash(c + k * 7, r, 211 + k * 19) - 0.5) * HEX_R * 0.92;
        const ry = (hash(c, r + k * 11, 307 + k * 23) - 0.5) * HEX_R * 0.78;
        const ch = {
          x0: p.x, y0: p.y - 4, x: p.x + rx, y: p.y + ry,
          color: col, bornAt: now + k * 60 + Math.random() * 50,
          dur: 360 + Math.random() * 120, peak: 12 + Math.random() * 12,
          scale: k === 0 ? 2.2 : 1.8, picked: false, hauled: false, pickAt: Infinity,
        };
        chunks.push(ch);
        m?.chunks.push(ch);
      }
    }
  }

  // 連鎖が終わったら呼ぶ：転がった鉱石が落ち着いたところで、すぐに拾い集めて作業場へ運ぶ。
  // 掘った本人が拾い、鉱石が多いときは仲間が駆けつけて手分けする（旧の「ワラワラ」）。
  // 運ぶのは見た目だけなので、待たずに次を掘ったり次の層へ進んだりできる。
  function haul() {
    const m = used.find((u) => u.impacted && u.haulAt === Infinity);
    if (!m) return;
    const now = performance.now();
    const settle = Math.max(0, ...m.chunks.map((ch) => ch.bornAt + ch.dur)) - now;
    const startAt = now + Math.max(120, settle + 200);
    m.haulAt = startAt;
    const list = m.chunks.filter((ch) => !ch.picked);
    list.forEach((ch) => { ch.hauled = true; });
    if (!list.length) return;
    // 本人に近い順に並べ、12個ずつに分けて手分けする（最大4人）
    const crew = Math.min(4, Math.ceil(list.length / 12));
    const route = nearestRoute({ x: m.x, y: m.y }, list);
    const groups = Array.from({ length: crew }, (_, g) => route.slice(Math.floor((g * route.length) / crew), Math.floor(((g + 1) * route.length) / crew)));
    groups.forEach((grp, g) => {
      if (!grp.length) return;
      // 本人は今いる場所から、仲間は最初に拾う鉱石の場所にぽんと現れる
      const s = g === 0 ? { x: m.x, y: m.y, i: m.i } : { x: grp[0].x, y: grp[0].y - 6, i: (m.i + g) % HELMET.length };
      const st = startAt + g * 45;
      const step = Math.max(28, Math.min(64, Math.round(520 / grp.length)));
      let t = st + 60;
      const wps = grp.map((ch) => { const w = { ch, x: ch.x, y: ch.y, at: t }; ch.pickAt = t; t += step; return w; });
      const departAt = t + 30;
      const carryDur = 520 + (g % 4) * 55;
      const arriveAt = departAt + carryDur;
      // 坑道の口で鉱石を作業場の床へ投げ入れる（ぽとっと落ちる）
      const throws = grp.slice(0, 8).map((ch, k) => ({
        color: ch.color, at: arriveAt + k * 25, dur: 240,
        x: FLOOR.x + (Math.random() - 0.5) * 22, y: FLOOR.y - Math.random() * 10, peak: 20 + Math.random() * 14,
      }));
      const vanishAt = arriveAt + throws.length * 25 + 280;
      hauls.push({ s, wps, startAt: st, departAt, arriveAt, carryDur, throws, vanishAt, end: vanishAt + 300 });
    });
  }

  function nearestRoute(from, list) {
    const route = [];
    const pool = list.slice();
    let cur = from;
    while (pool.length) {
      let best = 0;
      let bd = Infinity;
      pool.forEach((p, j) => { const d = Math.hypot(p.x - cur.x, p.y - cur.y); if (d < bd) { bd = d; best = j; } });
      cur = pool.splice(best, 1)[0];
      route.push(cur);
    }
    return route;
  }

  function draw(ctx, now) {
    settlePicked(now);
    resetIfNewBoard();
    drawCrew(ctx, now);
    // 掘り終えて作業場の時間になっても、最後の1手の動き（掘る・運ぶ）は終わりまで見せる。夜には消す
    if (game.phase === 'night') { used = []; hauls = []; chunks = []; return; }
    // 転がっている鉱石（飛び出す → 跳ねて止まる）
    for (const ch of chunks) {
      if (ch.picked || now < ch.bornAt) continue;
      const t = clamp01((now - ch.bornAt) / ch.dur);
      let x = ch.x;
      let y = ch.y;
      if (t < 1) {
        if (t < 0.78) {
          const u = t / 0.78;
          x = ch.x0 + (ch.x - ch.x0) * u;
          y = ch.y0 + (ch.y - ch.y0) * u - Math.sin(u * Math.PI) * ch.peak;
        } else {
          y = ch.y - Math.sin(((t - 0.78) / 0.22) * Math.PI) * 5;
        }
      }
      const s = ch.scale;
      ctx.fillStyle = 'rgba(10, 8, 16, 0.34)';
      ctx.fillRect(Math.round(ch.x - 2.5 * s), Math.round(ch.y + 1.4 * s + 2), Math.round(5 * s), Math.round(1.6 * s));
      drawOreChunkSprite(ctx, Math.round(x / 2) * 2, Math.round(y / 2) * 2, ch.color, s);
    }
    chunks = chunks.filter((ch) => !ch.picked);

    // 掘った採掘師：マスの上から飛び降りて、つるはしを振る。運び始めるまでその場で待つ
    for (const m of used) {
      if (now >= m.haulAt) continue;
      const age = now - m.bornAt;
      let x = m.x;
      let y = m.y;
      let phase = 0;
      if (age < APPROACH) {
        const u = clamp01(age / APPROACH);
        const e = 1 - (1 - u) * (1 - u);
        x = m.fromX + (m.x - m.fromX) * e;
        y = m.fromY + (m.y - m.fromY) * e - Math.sin(u * Math.PI) * 18;
        phase = 0.15;
      } else {
        phase = clamp01((now - m.swingAt) / SWING);
        if (phase >= 0.42 && phase < 0.65) y += 3; // 当たった反動
      }
      if (!m.impacted && now >= m.swingAt + IMPACT) {
        m.impacted = true;
        m.onImpact?.();
      }
      shadow(ctx, x, m.y + 9);
      const style = { flipX: m.flip, helmetColor: HELMET[m.i], suitColor: SUIT[m.i], scale: DOT };
      if (phase < 1) drawMinerPickaxeSprite(ctx, x, y, { ...style, swingPhase: phase });
      else drawMinerSprite(ctx, x, y - Math.abs(Math.sin(now * 0.006 + m.i)) * 2, { ...style, walkFrame: 0 });
    }
    drawHauls(ctx, now);
  }

  // 残り手数の採掘師・手を振って消える人・パイプのそばで促す人
  function drawCrew(ctx, now) {
    if (game.phase === 'dig') {
      pipeCrew = null;
      if (crewBoard !== game.board) {
        if (crew.length) dismissCrew(now);
        buildCrew(now + (leaving.length ? 500 : 0));
      }
    } else if (crew.length) {
      dismissCrew(now);
    }
    if (game.phase === 'workshop' && !pipeCrew) pipeCrew = { list: pipeSpots(), at: now + 650 };
    if (game.phase !== 'workshop') pipeCrew = null;

    for (const m of crew) {
      if (now < m.bornAt) continue;
      const style = { flipX: m.flip, helmetColor: HELMET[m.i], suitColor: SUIT[m.i], scale: DOT };
      const fadeIn = clamp01((now - m.bornAt) / 250);
      ctx.save();
      ctx.globalAlpha = fadeIn;
      shadow(ctx, m.x, m.y + 9);
      if (m.done) {
        // 手を上げて止まる（上げた瞬間だけぴょこっと跳ねる）
        const hop = now - m.doneAt < 260 ? Math.sin(((now - m.doneAt) / 260) * Math.PI) * 6 : 0;
        drawMinerSprite(ctx, m.x, m.y - hop, { ...style, cheering: true });
      } else {
        // つるはしを振り続ける（人ごとに少しずらす）
        const ph = ((now * 0.0011 + m.i * 0.37) % 1);
        drawMinerPickaxeSprite(ctx, m.x, m.y, { ...style, swingPhase: ph });
      }
      ctx.restore();
    }
    // 手を振って消える（0.9秒）
    for (const m of leaving) {
      const age = now - m.at;
      if (age > 900) continue;
      const style = { flipX: m.flip, helmetColor: HELMET[m.i], suitColor: SUIT[m.i], scale: DOT };
      ctx.save();
      ctx.globalAlpha = age < 550 ? 1 : 1 - (age - 550) / 350;
      const hop = Math.abs(Math.sin(age / 110)) * 4;
      shadow(ctx, m.x, m.y + 9);
      drawMinerSprite(ctx, m.x, m.y - hop, { ...style, cheering: Math.floor(age / 140) % 2 === 0 });
      ctx.restore();
    }
    leaving = leaving.filter((m) => now - m.at <= 900);
    // パイプのそばで促す：跳ねながら手を上げたり、つるはしで管を叩いたり
    if (pipeCrew && now >= pipeCrew.at) {
      pipeCrew.list.forEach((m, j) => {
        const age = now - pipeCrew.at;
        const style = { flipX: m.flip, helmetColor: HELMET[m.i], suitColor: SUIT[m.i], scale: DOT };
        ctx.save();
        ctx.globalAlpha = clamp01(age / 250);
        const beat = (now / 900 + j * 0.33) % 1;
        shadow(ctx, m.x, m.y + 9);
        if (beat < 0.5) {
          const hop = Math.abs(Math.sin(beat * 2 * Math.PI * 2)) * 6;
          drawMinerSprite(ctx, m.x, m.y - hop, { ...style, cheering: true });
        } else {
          // レンチで管を締める（縦・横に回す）
          drawMinerSprite(ctx, m.x, m.y, { ...style, walkFrame: 0 });
          drawWrench(ctx, m.x, m.y, m.flip, Math.floor(now / 160) % 2);
        }
        ctx.restore();
      });
    }
  }
  // レンチ（ドット絵。frame 0 = 縦、1 = 横に回したところ）
  function drawWrench(ctx, x, y, flip, frame) {
    const pat = frame ? ['...##', '####.', '...##'] : ['#.#', '###', '.#.', '.#.', '.#.'];
    const s = FIG;
    const dir = flip ? -1 : 1;
    const bx = Math.round(x + dir * 3 * s); // 手元に持つ
    const by = Math.round(lift(y) - (frame ? 1 : 4) * s);
    pat.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      const px = flip ? bx - (i + 1) * s : bx + i * s; // 左向きなら左右反転
      ctx.fillStyle = '#3c4048';
      ctx.fillRect(px + 1, by + j * s + 1, s, s);
      ctx.fillStyle = j === 0 ? '#eef2f7' : '#b9c0ca';
      ctx.fillRect(px, by + j * s, s, s);
    }));
  }

  // パイプ盤面のそば：盤面の下の左右の端と、真ん中のすき間（タンクの上の縁に立つ）
  function pipeSpots() {
    const y = DAY.tanksY - 6;
    const xs = [colLeft(0) + 16, colLeft(Math.floor(K / 2)) - 7, colLeft(K - 1) + COL_W - 16];
    return xs.map((x, j) => ({ x, y, i: (j * 2 + 1) % HELMET.length, flip: j === xs.length - 1 }));
  }

  function drawHauls(ctx, now) {
    for (const m of hauls) {
      if (now < m.startAt) continue;
      const style = { helmetColor: HELMET[m.s.i], suitColor: SUIT[m.s.i], scale: DOT };
      const carried = [];
      let x = m.s.x;
      let y = m.s.y;
      let flip = false;
      if (now < m.departAt) {
        // 鉱石をたどって拾う（通った鉱石は頭の上へ）
        let px = m.s.x;
        let py = m.s.y;
        let pt = m.startAt;
        let placed = false;
        for (const w of m.wps) {
          if (now >= w.at) {
            w.ch.picked = true;
            carried.push(w.ch.color);
            px = w.x; py = w.y; pt = w.at;
          } else {
            const u = clamp01((now - pt) / Math.max(1, w.at - pt));
            x = px + (w.x - px) * u;
            y = py + (w.y - py) * u - Math.abs(Math.sin(u * Math.PI * 2)) * 5;
            flip = w.x < px;
            placed = true;
            break;
          }
        }
        if (!placed) { x = px; y = py - Math.abs(Math.sin(now * 0.02)) * 3; }
      } else if (now < m.arriveAt) {
        // 坑道の口へ走る
        for (const w of m.wps) { w.ch.picked = true; carried.push(w.ch.color); }
        const last = m.wps[m.wps.length - 1];
        const u = clamp01((now - m.departAt) / m.carryDur);
        x = last.x + (TUNNEL.x - last.x) * ease(u);
        y = last.y + (TUNNEL.y - last.y) * ease(u) - Math.abs(Math.sin(u * Math.PI * 6)) * 7;
        flip = TUNNEL.x < last.x;
      } else if (now < m.vanishAt) {
        x = TUNNEL.x;
        y = TUNNEL.y;
      } else {
        continue;
      }
      shadow(ctx, x, y + 9);
      drawMinerSprite(ctx, x, y, { ...style, flipX: flip, walkFrame: Math.floor(now * 0.012) % 2, carryColors: carried });
    }
    // 投げ入れた鉱石（坑道の口から床へ弧を描いて落ちる）
    for (const m of hauls) {
      for (const t of m.throws) {
        // 床に落ちた瞬間に「ポコッ」（遅れて描いたときは鳴らさない）
        if (!t.popped && now >= t.at + t.dur) { t.popped = true; if (now < t.at + t.dur + 200) sfxOreIn(); }
        if (now < t.at || now > t.at + t.dur + 260) continue;
        const u = clamp01((now - t.at) / t.dur);
        const x = TUNNEL.x + (t.x - TUNNEL.x) * u;
        const y = TUNNEL.y - 12 + (t.y - TUNNEL.y + 12) * u - Math.sin(u * Math.PI) * t.peak;
        drawOreChunkSprite(ctx, Math.round(x), Math.round(y), t.color, 2.0);
      }
    }
    hauls = hauls.filter((m) => now < m.end);
  }

  function shadow(ctx, x, y) {
    ctx.fillStyle = 'rgba(8, 6, 14, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, 10, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return { dig, breakCells, haul, draw, get chunks() { return chunks; }, get hauling() { return hauls.length; } };
}
