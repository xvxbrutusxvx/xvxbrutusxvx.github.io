// 昼の画面（段階2）：夜の画面（main.js が描く土台）の上に重ねて、遊べるようにする。
// 左：区画 → 出口 → パイプ盤面 → タンク（地層の上）。地層は土台の絵をそのまま掘る。
// 右：状態カード → レリック → 部品。レバーと看板（操作ボタン）は隠さない。
// ルールは prototype/rain/game.js のまま。操作は prototype/rain/view.js と同じ。
// 夜は仮のつなぎ：昼の画面を消し、雨の結果を小さなカードで出す（雨や光の演出は段階4）。

import { CONFIG, COLORS, PRIMARIES } from './game/config.js';
import { rainOf } from './game/game.js';
import { partShape, canPlace, occupancy, resolvePart, partColors } from './game/workshop.js';
import {
  LEFT_W, STRATA_TOP, K, COLS, ROWS, HEX_R, cellCenter, colLeft, COL_W, DAY, DAY_RIGHT, SIGN, SCREEN_W, SCREEN_H,
} from './layout.js';
import { hexPath, shade } from './strata.js';
import { neighbors } from './game/hex.js';
import { createMiners } from './miners.js';
import { dotImg, dotText } from './dottext.js';
import { drawPipe, drawFlange, drawLiquid, drawCanister, drawBoiler, drawColumnTank, drawBarrel, drawValve, drawSwatch, PW } from './pipes.js';
import { cropStrata } from './lift.js';
import { sfxStrike, sfxCrack, sfxBurst, sfxUnlock, sfxPlace, sfxLift, sfxLoot } from './sfx.js';
import { drawWater, drawVatBack, drawVatFront } from './water.js';
import { pigment, tankTop } from './camp.js';
import { startFresh } from './store.js';
import { RELEASE, expose } from './release.js';

const STEP = 110; // 連鎖1塊ごとの間隔(ms)
const R = HEX_R;

export function initDay(game, { repaint, canvas, night, lift, getBase, panels = null }) {
  const $ = (id) => document.getElementById(id);
  const root = $('day');
  const nightEl = $('night-card');

  // ---------- 作業場の格子（row 0 がタンクのすぐ上） ----------
  const WS_MAX = CONFIG.workshop.height + [CONFIG.stages?.levelUp ?? []].flat().reduce((n, l) => n + (l.wsHeight ?? 0), 0);
  const rowH = DAY.wsH / WS_MAX;
  const wsTop = () => Math.ceil((WS_MAX - game.wsHeight) / 2);
  const cx0 = (k) => colLeft(k) + 4;
  const cw = COL_W - 8;
  const wsRect = (k, r) => ({ x: cx0(k), y: DAY.wsY + (wsTop() + game.wsHeight - 1 - r) * rowH + 2, w: cw, h: rowH - 3 });
  const wsCenter = (k, r) => (r >= game.wsHeight
    ? { x: cx0(k) + cw / 2, y: DAY.wsY }
    : { x: cx0(k) + cw / 2, y: wsRect(k, r).y + (rowH - 3) / 2 });
  // 部品の種類（12/11 ユーザー：種類ごとに色を決め、部品の欄では種類ごとの行に並べる）
  const PART_GROUPS = [
    { label: '流れを移す', color: '#4f7ea0', light: '#9cc8ec', types: ['bend', 'bend2', 'hbend', 'hbend2', 'cross'] },
    { label: '色を選ぶ', color: '#8a8478', light: '#d8d2c4', types: ['filter', 'twin', 'pick'] },
    { label: '流れを分ける', color: '#4f9a86', light: '#9ee6d0', types: ['half', 'split'] },
    { label: '増やす・貯める', color: '#b08a3a', light: '#f3d48a', types: ['boost', 'unify', 'store'] },
  ];
  const groupOf = (type) => PART_GROUPS.find((g) => g.types.includes(type)) ?? { label: 'その他', color: '#666', light: '#ccc', types: [] };
  const PART_TINT = Object.fromEntries(Object.keys(CONFIG.parts).map((t) => [t, groupOf(t).color]));
  const partTint = (type, def = CONFIG.parts[type]) => COLORS[def.remove ?? def.pick]?.fill ?? PART_TINT[type] ?? '#666';
  const cellTint = (type, dx, dy, def = CONFIG.parts[type]) => {
    const lane = def.lanes?.find(({ at }) => at[0] === dx && at[1] === dy);
    return lane?.remove ? COLORS[lane.remove].fill : partTint(type, def);
  };

  // ---------- 状態 ----------
  let hover = null;        // 地層でカーソルが乗っているマス
  let preview = null;      // 掘ったらどうなるか
  let anim = null;         // 掘った連鎖の動き（採掘師が動いている間も入る）
  const miners = createMiners(game); // 掘る採掘師と転がる鉱石（旧 v3 の動き）
  expose({ miners }); // デバッグ用
  let particles = [];
  let lootPending = new Map(); // 掘った手で取れる部品・レリックのマス → 取れる時刻（それまで印を残す）
  let flyers = [];             // 取った部品・レリックが右の欄へ飛んでいく光
  let keepHint = false;
  let wsHover = null;      // 作業場でカーソルが乗っているマス { k, r }
  let selIndex = null;     // 手持ちから選んでいる部品の番号
  let selMirror = false;
  const selColors = {};
  const selColorsFor = (type) => (selColors[type] ??= partColors({ type }, CONFIG));
  let menuOpen = false;

  // 夜の演出中は、翌朝の地層に入れ替わったあとも（game.phase が 'dig' に戻っても）夜として扱う
  const isNight = () => game.phase === 'night' || night.active();

  // ---------- マウスの位置 ----------
  const localXY = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (SCREEN_W / rect.width), y: (e.clientY - rect.top) * (SCREEN_H / rect.height) };
  };
  function cellAt(mx, my) {
    if (mx > LEFT_W || my < STRATA_TOP) return null;
    let best = null;
    let bd = Infinity;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const p = cellCenter(c, r);
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bd) { bd = d; best = { c, r }; }
    }
    return bd <= R * R ? best : null;
  }
  function wsCellAt(mx, my) {
    if (my < DAY.wsY || my >= DAY.wsY + DAY.wsH) return null;
    const r = wsTop() + game.wsHeight - 1 - Math.floor((my - DAY.wsY - 2) / rowH);
    const k = [...Array(K).keys()].find((i) => mx >= cx0(i) && mx < cx0(i) + cw);
    return k === undefined || r < 0 || r >= game.wsHeight ? null : { k, r };
  }

  // ---------- 作業場：置こうとしている部品 ----------
  function ghost() {
    if (selIndex === null || !wsHover || isNight()) return null;
    const type = game.inventory[selIndex];
    if (!type) return null;
    const [ix, iy] = partShape(CONFIG.parts[type], 0, 0, selMirror).in;
    const x = wsHover.k - ix;
    const y = wsHover.r - iy;
    const ok = game.canAfford(type) && canPlace(game.layout, type, x, y, selMirror, CONFIG, null, game.wsHeight);
    return { id: -1, type, x, y, mirror: selMirror, colors: selColorsFor(type), ok };
  }
  const shownLayout = () => { const g = ghost(); return g?.ok ? [...game.layout, g] : game.layout; };
  const tanksWithPreview = () => (preview
    ? game.tanks.map((t, k) => Object.fromEntries(PRIMARIES.map((c) => [c, t[c] + preview.deltas[k][c]])))
    : game.tanks);

  // ---------- Canvas に描く部分（盤面の地・格子・部品・流れ・掘る予告） ----------
  function drawLeftPanel(ctx) {
    // 夜の画面の上段（大地〜シャワーの管）を覆う木の板。下の大地がうっすら見える（12/11 ユーザー：もっと透かす）
    ctx.fillStyle = 'rgba(16,11,7,0.6)';
    ctx.fillRect(0, 0, LEFT_W, STRATA_TOP - 4);
    // 縁は木ではなく、澄んだ細い線（右の欄の枠と同じ）
    ctx.fillStyle = 'rgba(6,8,16,0.6)';
    ctx.fillRect(0, STRATA_TOP - 8, LEFT_W, 4);
    ctx.fillRect(LEFT_W - 4, 0, 4, STRATA_TOP - 4);
    ctx.fillStyle = 'rgba(214,232,255,0.45)';
    ctx.fillRect(0, STRATA_TOP - 7, LEFT_W - 3, 2);
    ctx.fillRect(LEFT_W - 3, 0, 2, STRATA_TOP - 5);
  }

  // ---------- 作業場の盤面：管と機械（hd/pipes.js） ----------
  // 段の境目の y（r 段目の下の端・上の端）と真ん中
  const rowBot = (r) => Math.round(wsRect(0, r).y + rowH - 1.5);
  const rowTopY = (r) => Math.round(wsRect(0, r).y - 1.5);
  const rowMid = (r) => Math.round(wsRect(0, r).y + (rowH - 3) / 2);
  const colX = (k) => Math.round(cx0(k) + cw / 2);
  const wsBottomY = () => DAY.wsY + DAY.wsH;
  const pigOf = (mix) => {
    if (!mix || !PRIMARIES.some((c) => mix[c] > 0)) return null;
    const r = rainOf(mix, CONFIG, game.fx.dirt);
    return r ? pigment(r.color) : null;
  };
  // 部品の中の道筋（入口の下の端 → 入口の真ん中 → … → 出口の上の端）
  function partRoute(sh, out) {
    const [c, r] = sh.in;
    const [oc, or] = out;
    const pts = [[colX(c), rowBot(r)], [colX(c), rowMid(r)]];
    const has = (x, y) => sh.cells.some(([a, b]) => a === x && b === y);
    if (oc === c) {
      if (or !== r) pts.push([colX(c), rowMid(or)]);
    } else if (has(oc, r)) {
      pts.push([colX(oc), rowMid(r)]);
      if (or !== r) pts.push([colX(oc), rowMid(or)]);
    } else {
      pts.push([colX(c), rowMid(or)], [colX(oc), rowMid(or)]);
    }
    pts.push([colX(oc), rowTopY(or)]);
    return pts;
  }
  // 交差管：下の端から、隣の列の上の端へ（途中で斜めに渡る）
  const crossRoute = (c, oc, r) => {
    const y0 = rowBot(r);
    const y1 = rowTopY(r);
    const q = Math.round((y0 - y1) / 4);
    return [[colX(c), y0], [colX(c), y0 - q], [colX(oc), y1 + q], [colX(oc), y1]];
  };
  // 部品ひとつ（管 → 中の水 → 機械 → 金具）
  function drawPartArt(ctx, p, paths, now) {
    const def = resolvePart(p, CONFIG);
    const sh = partShape(def, p.x, p.y, p.mirror);
    const grp = groupOf(p.type);
    const mine = paths.filter((q) => q.part === p.id);
    const [c, r] = sh.in;
    if (sh.lanes) {
      const routes = sh.lanes.map((l, i) => {
        const [lc, lr] = l.at;
        const oc = def.cross ? sh.lanes[1 - i].at[0] : lc;
        return { l, pts: def.cross ? crossRoute(lc, oc, lr) : [[colX(lc), rowBot(lr)], [colX(lc), rowTopY(lr)]] };
      });
      routes.forEach(({ pts }, i) => {
        drawPipe(ctx, pts);
        const q = mine.find((m) => m.from[0] === sh.lanes[i].at[0]);
        const pig = q && pigOf(q.mix);
        if (def.cross) { if (pig) drawLiquid(ctx, pts, pig.base, pig.light, now); return; }
        // 二連ろ過器：筒の網より下は入ってきた色、上は取り除いたあとの色
        const [x, y0] = pts[0];
        const y1 = pts[pts.length - 1][1];
        const my = rowMid(sh.lanes[i].at[1]);
        const inP = q && pigOf(q.inMix);
        if (inP) drawLiquid(ctx, [[x, y0], [x, my]], inP.base, inP.light, now);
        if (pig) drawLiquid(ctx, [[x, my], [x, y1]], pig.base, pig.light, now);
      });
      if (!def.cross) {
        routes.forEach(({ l }, i) => {
          const [lc, lr] = l.at;
          const q = mine.find((m) => m.from[0] === lc);
          drawCanister(ctx, colX(lc), rowMid(lr), 30, rowH - 6, { pig: q && pigOf(q.inMix), outPig: q && pigOf(q.mix), group: grp, now, seed: i + p.id });
          if (l.remove) drawSwatch(ctx, colX(lc) + 24, rowMid(lr) - 6, COLORS[l.remove].fill, { removed: true });
        });
      }
      for (const l of sh.lanes) {
        drawFlange(ctx, colX(l.at[0]), rowBot(l.at[1]), grp.color, grp.light);
        drawFlange(ctx, colX(l.at[0]), rowTopY(l.at[1]), grp.color, grp.light);
      }
      return;
    }
    const routes = def.store
      ? [[[colX(c), rowBot(r)], [colX(c), rowMid(r)]]]
      : sh.out.map((o) => partRoute(sh, o));
    for (const pts of routes) drawPipe(ctx, pts);
    const inPig = mine[0] && pigOf(mine[0].inMix);
    // 分かれる前の共通の道筋（j 点目まで）は入ってきた中身の色、分かれたあとはそれぞれの中身の色
    let j = 1;
    if (routes.length > 1) {
      const [a2, b2] = routes;
      while (j < a2.length && j < b2.length && a2[j][0] === b2[j][0] && a2[j][1] === b2[j][1]) j++;
    }
    routes.forEach((pts, i) => {
      const q = def.store ? mine[0] : mine.find((m) => m.to[0] === sh.out[i][0] && m.to[1] === sh.out[i][1]);
      const pig = q && pigOf(q.mix);
      if (def.remove) {
        // ろ過器：筒の網より下は入ってきた色、上は取り除いたあとの色（道筋はまっすぐ上）
        const x = pts[0][0];
        const my = Math.round((rowMid(r) + rowMid(r + 1)) / 2);
        if (inPig) drawLiquid(ctx, [[x, pts[0][1]], [x, my]], inPig.base, inPig.light, now);
        if (pig) drawLiquid(ctx, [[x, my], [x, pts[pts.length - 1][1]]], pig.base, pig.light, now);
        return;
      }
      if (pig) drawLiquid(ctx, routes.length > 1 ? pts.slice(j - 1) : pts, pig.base, pig.light, now);
    });
    if (routes.length > 1 && inPig && j > 1) drawLiquid(ctx, routes[0].slice(0, j), inPig.base, inPig.light, now);
    if (def.remove) {
      drawCanister(ctx, colX(c), (rowMid(r) + rowMid(r + 1)) / 2, 40, rowH + 14, { pig: inPig, outPig: mine[0] && pigOf(mine[0].mix), group: grp, now, seed: p.id });
      drawSwatch(ctx, colX(c) + 30, (rowMid(r) + rowMid(r + 1)) / 2 - 6, COLORS[def.remove].fill, { removed: true });
    } else if (def.store) {
      drawBarrel(ctx, colX(c), (rowMid(r) + rowMid(r + 1)) / 2, 58, rowH + 18, { group: grp, pig: inPig, now });
    } else if (def.unify) {
      const outPig = mine[0] && pigOf(mine[0].mix);
      drawColumnTank(ctx, colX(c), rowMid(r + 3) - 12, rowMid(r) + 12, { group: grp, pig: outPig, now });
    } else if (def.mult) {
      // 12/13 ユーザー：4マスからはみ出さない。通す列の側は管から少し出たところまで（元のまま）、
      // 通さない列の側は、その列を通り抜ける管が見えるよう、管の手前で止める
      const other = sh.cells.map(([a]) => a).find((a) => a !== c) ?? c;
      const dir = Math.sign(other - c) || 1;
      const near = colX(c) - dir * 34;
      const far = colX(other) - dir * (PW / 2 + 4 + 8); // 管の外枠と釜の縁の分＋すき間
      const x0 = Math.min(near, far);
      drawBoiler(ctx, x0, rowMid(r + 1) - 12, Math.max(near, far) - x0, rowMid(r) - rowMid(r + 1) + 24, { group: grp, now });
    } else if (sh.out.length > 1) {
      // 分かれ目：道筋がはじめて分かれる点に弁
      const [vx, vy] = routes[0][j - 1];
      drawValve(ctx, vx, vy, grp, now);
      if (def.pick) drawSwatch(ctx, vx + 14, vy - 18, COLORS[def.pick].fill);
    }
    drawFlange(ctx, colX(c), rowBot(r), grp.color, grp.light);
    if (!def.store) for (const [oc, or] of sh.out) drawFlange(ctx, colX(oc), rowTopY(or), grp.color, grp.light);
  }

  function drawWorkshop(ctx, now) {
    const WH = game.wsHeight;
    const g = ghost();
    const fc = game.forecast(tanksWithPreview(), shownLayout());
    const occ = occupancy(game.layout, CONFIG);
    // 格子のマス（置く場所の目安。うすく）。部品が置いてあるマスは、その種類の色をうすく敷いて「ふさがっている」とわかるように
    const typeOf = new Map(game.layout.map((p) => [p.id, p.type]));
    for (let k = 0; k < K; k++) for (let r = 0; r < WH; r++) {
      const q = wsRect(k, r);
      const o = occ.get(`${k},${r}`);
      ctx.fillStyle = 'rgba(30,24,18,0.55)';
      ctx.fillRect(q.x, q.y, q.w, q.h);
      if (o) {
        const grp = groupOf(typeOf.get(o.id));
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = grp.color;
        ctx.fillRect(q.x, q.y, q.w, q.h);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = grp.light;
        ctx.fillRect(q.x, q.y, q.w, 1);
        ctx.fillRect(q.x, q.y + q.h - 1, q.w, 1);
        ctx.fillRect(q.x, q.y, 1, q.h);
        ctx.fillRect(q.x + q.w - 1, q.y, 1, q.h);
        ctx.globalAlpha = 1;
      } else {
        // 空きマス：四辺にうすい枠（12/17 見えにくいとの声で明るく）。上と左を少し明るくして、くぼんだ窓に見せる
        ctx.fillStyle = 'rgba(255,236,200,0.42)';
        ctx.fillRect(q.x, q.y, q.w, 1);
        ctx.fillRect(q.x, q.y, 1, q.h);
        ctx.fillStyle = 'rgba(255,236,200,0.24)';
        ctx.fillRect(q.x, q.y + q.h - 1, q.w, 1);
        ctx.fillRect(q.x + q.w - 1, q.y, 1, q.h);
      }
    }
    // 格子の上下の空き段と、部品のないマス：列ごとのまっすぐな管
    // 部品のマスでも、その部品が自分の管を通さない列（濃縮器の釜の後ろなど）は、流れがなくても管を描く（12/14 タンクが空だと管が切れていた）
    const partCols = new Map(game.layout.map((p) => {
      const sh = partShape(resolvePart(p, CONFIG), p.x, p.y, p.mirror);
      const cols = new Set([sh.in?.[0], ...(sh.out ?? []).map((o) => o[0]), ...(sh.lanes ?? []).map((l) => l.at[0])]);
      return [p.id, cols];
    }));
    const straight = [];
    for (let k = 0; k < K; k++) {
      straight.push({ k, pts: [[colX(k), wsBottomY()], [colX(k), rowBot(0)]], from: 'below' });
      for (let r = 0; r < WH; r++) {
        const o = occ.get(`${k},${r}`);
        const passes = o && !partCols.get(o.id)?.has(k);
        if (o && !passes && !fc.paths.some((q) => q.part === undefined && q.from[0] === k && q.from[1] === r)) continue;
        straight.push({ k, r, pts: [[colX(k), rowBot(r)], [colX(k), rowTopY(r)]] });
      }
      straight.push({ k, pts: [[colX(k), rowTopY(WH - 1)], [colX(k), DAY.wsY]], from: 'above' });
    }
    for (const s of straight) drawPipe(ctx, s.pts, { dim: true });
    // 管の中の水：下はタンクの中身、空きマスはそこを通る流れ、上は出口へ向かう中身
    const tanks = tanksWithPreview();
    for (const s of straight) {
      let mix = null;
      if (s.from === 'below') mix = tanks[s.k];
      else if (s.from === 'above') mix = fc.outputs[s.k];
      else mix = fc.paths.find((q) => q.part === undefined && q.from[0] === s.k && q.from[1] === s.r)?.mix;
      const pig = pigOf(mix);
      if (pig) drawLiquid(ctx, s.pts, pig.base, pig.light, now);
    }
    // 部品
    for (const p of game.layout) drawPartArt(ctx, p, fc.paths, now);
    if (g) {
      ctx.save();
      ctx.globalAlpha = 0.6;
      drawPartArt(ctx, g, g.ok ? fc.paths : [], now);
      ctx.restore();
      if (!g.ok) {
        const sh = partShape(resolvePart(g, CONFIG), g.x, g.y, g.mirror);
        ctx.fillStyle = 'rgba(200,50,50,0.35)';
        for (const [c2, r2] of sh.cells) if (c2 >= 0 && c2 < K && r2 >= 0 && r2 < WH) { const q = wsRect(c2, r2); ctx.fillRect(q.x, q.y, q.w, q.h); }
      }
    }
    // ホバー中の部品の名前
    const hv = wsHover && !g ? occ.get(`${wsHover.k},${wsHover.r}`) : null;
    const hp = hv && game.layout.find((p) => p.id === hv.id);
    const named = g ?? hp;
    if (named) {
      const def = resolvePart(named, CONFIG);
      const sh = partShape(def, named.x, named.y, named.mirror);
      const topR = Math.max(...sh.cells.map(([, b]) => b));
      const xs = sh.cells.map(([a]) => colX(a));
      const x = (Math.min(...xs) + Math.max(...xs)) / 2;
      const y = Math.max(DAY.wsY + 8, rowTopY(Math.min(topR, WH - 1)) - 12);
      const grp = groupOf(named.type);
      const w = def.name.length * 12 + 16;
      ctx.fillStyle = 'rgba(10,12,22,0.8)';
      ctx.fillRect(Math.round(x - w / 2), y - 9, w, 18);
      ctx.fillStyle = grp.light;
      ctx.fillRect(Math.round(x - w / 2), y - 9, w, 1);
      ctx.fillRect(Math.round(x - w / 2), y + 8, w, 1);
      dotText(ctx, def.name, x, y, { color: grp.light, glow: 0.4 });
    }
  }

  function drawPreview(ctx, now) {
    if (!preview || anim) return;
    const pulse = 0.55 + 0.45 * Math.sin(now / 160);
    ctx.save();
    // 一緒に取れる（単独なら掘り出す）部品・レリックのマス
    for (const [c, r] of preview.pickups) {
      const { x, y } = cellCenter(c, r);
      hexPath(ctx, x, y, R - 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(255,226,140,${0.55 + 0.45 * pulse})`;
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(255,240,200,${0.35 + 0.3 * pulse})`;
    for (const o of preview.order.slice(1)) {
      const a = cellCenter(o.from[0], o.from[1]);
      const b = cellCenter(o.cells[0][0], o.cells[0][1]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // 溶ける色の岩脈：その色の点線の枠
    ctx.setLineDash([4, 3]);
    for (const [c, r] of preview.melts ?? []) {
      const { x, y } = cellCenter(c, r);
      hexPath(ctx, x, y, R - 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS[game.board.cells[r][c].veinColor].glow;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    preview.order.forEach((o, i) => {
      for (const [c, r] of o.cells) {
        const { x, y } = cellCenter(c, r);
        hexPath(ctx, x, y, R - 2);
        ctx.lineWidth = i === 0 ? 3 : 2;
        // 晶洞にひびが入るだけのマスは水色（何も取れない）
        ctx.strokeStyle = o.burst ? `rgba(255,154,60,${0.6 + 0.4 * pulse})` : o.crack ? `rgba(150,215,255,${0.6 + 0.4 * pulse})` : i === 0 ? '#ffffff' : `rgba(255,236,170,${0.5 + 0.5 * pulse})`;
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  // ---------- 部品・レリックのマス（光る印。12/11 試遊：鉱石とは別のマスにして、見やすく） ----------
  const LOOT_ICON = {
    // 部品：真鍮の曲がり管
    item: { pat: ['...#####', '...#hHh#', '...#hhh#', '####hhh#', '#Hhhhhh#', '#hhhhhh#', '#hhh####', '#####...'], pal: { '#': '#5b3a12', h: '#e2a640', H: '#fff0b0' }, glow: [255, 214, 120] },
    // レリック：澄んだ結晶（上位版は金色）
    relic: { pat: ['...#...', '..#H#..', '.#hHh#.', '#hhHhh#', '#hhhhh#', '.#hhh#.', '..#h#..', '...#...'], pal: { '#': '#1e5a6a', h: '#7fe6f5', H: '#f2ffff' }, glow: [140, 235, 255] },
    relicUp: { pat: ['...#...', '..#H#..', '.#hHh#.', '#hhHhh#', '#hhhhh#', '.#hhh#.', '..#h#..', '...#...'], pal: { '#': '#6a4a10', h: '#ffd27a', H: '#fff6d8' }, glow: [255, 214, 120] },
  };
  const lootKind = (cell) => (cell.item ? 'item' : (cell.relicLv ?? 1) > 1 ? 'relicUp' : 'relic');
  function drawLootIcon(ctx, kind, x, y, alpha = 1) {
    const { pat, pal } = LOOT_ICON[kind];
    const D3 = 3;
    const ox = Math.round(x - (pat[0].length * D3) / 2);
    const oy = Math.round(y - (pat.length * D3) / 2);
    ctx.globalAlpha = alpha;
    pat.forEach((row, j) => [...row].forEach((ch, i) => {
      if (!pal[ch]) return;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(ox + i * D3, oy + j * D3, D3, D3);
    }));
    ctx.globalAlpha = 1;
  }
  let lootBoard = null;
  function drawLoot(ctx, now) {
    if (lootBoard !== game.board) { lootBoard = game.board; lootPending = new Map(); }
    const cells = game.board.cells;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = cells[r][c];
      if (!cell.item && !cell.relic) continue;
      const key = `${c},${r}`;
      // 掘り終えたら印は消す（最後の1手で取ったものは、取れる瞬間まで見せる）
      if (game.phase !== 'dig' && !lootPending.has(key)) continue;
      if (cell.taken) {
        const t = lootPending.get(key);
        if (t === undefined) continue;
        if (now >= t) { lootPending.delete(key); collectLoot(cell, c, r, now); continue; }
      }
      const kind = lootKind(cell);
      const { x, y } = cellCenter(c, r);
      const ph = (c * 0.7 + r * 1.3) % 6.28;
      const pulse = 0.5 + 0.5 * Math.sin(now / 420 + ph);
      // 掘りかけの穴（土の中に埋まって見える）
      ctx.save();
      hexPath(ctx, x, y, R * 0.62);
      ctx.fillStyle = 'rgba(16,10,8,0.55)';
      ctx.fill();
      // 光（加算）
      ctx.globalCompositeOperation = 'lighter';
      const [gr, gg, gb] = LOOT_ICON[kind].glow;
      const g = ctx.createRadialGradient(x, y, 2, x, y, R * 1.5);
      g.addColorStop(0, `rgba(${gr},${gg},${gb},${0.55 + 0.35 * pulse})`);
      g.addColorStop(0.45, `rgba(${gr},${gg},${gb},${0.18 + 0.15 * pulse})`);
      g.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - R * 1.5, y - R * 1.5, R * 3, R * 3);
      ctx.globalCompositeOperation = 'source-over';
      const bob = Math.round(Math.sin(now / 520 + ph) * 1.5);
      drawLootIcon(ctx, kind, x, y + bob);
      // ときどき、きらっと光る
      const tw = (now / 1700 + ph / 6.28) % 1;
      if (tw < 0.16) {
        const a = Math.sin((tw / 0.16) * Math.PI);
        const sx = Math.round(x + 9);
        const sy = Math.round(y - 12);
        ctx.fillStyle = `rgba(255,255,240,${a})`;
        ctx.fillRect(sx - 1, sy - 5, 3, 11);
        ctx.fillRect(sx - 5, sy - 1, 11, 3);
      }
      ctx.restore();
    }
    drawFlyers(ctx, now);
  }
  // 取った瞬間：光がはじけて、右の欄（部品／レリック）へ飛んでいく
  function collectLoot(cell, c, r, now) {
    const { x, y } = cellCenter(c, r);
    const kind = lootKind(cell);
    sfxLoot(kind === 'item' ? 'part' : 'relic');
    const [gr, gg, gb] = LOOT_ICON[kind].glow;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 3;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, life: 1, color: `rgb(${gr},${gg},${gb})`, size: 3 + Math.random() * 3 });
    }
    const box = cell.item ? DAY_RIGHT.parts : DAY_RIGHT.relics;
    flyers.push({ kind, x0: x, y0: y, x1: DAY_RIGHT.x + DAY_RIGHT.w / 2, y1: box.y + 40, at: now, dur: 650 });
  }
  function drawFlyers(ctx, now) {
    for (const f of flyers) {
      const u = Math.min(1, (now - f.at) / f.dur);
      const e = u * u * (3 - 2 * u);
      const x = f.x0 + (f.x1 - f.x0) * e;
      const y = f.y0 + (f.y1 - f.y0) * e - Math.sin(u * Math.PI) * 120;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const [gr, gg, gb] = LOOT_ICON[f.kind].glow;
      const g = ctx.createRadialGradient(x, y, 1, x, y, 22);
      g.addColorStop(0, `rgba(${gr},${gg},${gb},0.8)`);
      g.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - 22, y - 22, 44, 44);
      ctx.restore();
      drawLootIcon(ctx, f.kind, x, y, 1 - Math.max(0, u - 0.85) / 0.15);
    }
    flyers = flyers.filter((f) => now - f.at < f.dur);
  }

  function drawDigAnim(ctx, now) {
    if (!anim?.cellTimes) return;
    while (anim.events.length && anim.events[0].t <= now) spawnBurst(anim.events.shift().o);
    // 砕ける直前のマスを白く光らせる
    for (const [key, t] of anim.cellTimes) {
      if (now < t - STEP * 0.8 || now >= t + 120) continue;
      const [c, r] = key.split(',').map(Number);
      const { x, y } = cellCenter(c, r);
      const a = now < t ? 0.85 * (1 - (t - now) / (STEP * 0.8)) : 0.85 * (1 - (now - t) / 120);
      hexPath(ctx, x, y, R);
      ctx.fillStyle = `rgba(255,255,240,${a})`;
      ctx.fill();
    }
    if (now >= anim.end) {
      anim = null;
      miners.haul(); // 転がった鉱石を、すぐに採掘師が作業場へ運ぶ
      repaint();
      refresh();
    }
  }

  function spawnBurst(o) {
    if (o.burst) {
      // 爆ぜ石：橙と白の火花が大きく散る
      sfxBurst();
      for (const [c, r] of o.cells) {
        const { x, y } = cellCenter(c, r);
        const reach = 1 + 0.45 * ((CONFIG.strata?.burst?.radius ?? 1) - 1); // 範囲が広いほど遠くまで飛ぶ
        for (let i = 0; i < 40; i++) {
          const a = Math.random() * Math.PI * 2;
          const s = (2.5 + Math.random() * 5) * reach;
          particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 1, color: ['#ffe08a', '#ff9a3c', '#fff4d8', '#6e6676'][i % 4], size: 3 + Math.random() * 4 });
        }
      }
      return;
    }
    sfxCrack(o.hop ?? 0, o.cells.length);
    if (!o.crack && !o.melt) miners.breakCells(o); // 晶洞にひびが入るだけ・岩脈が溶けるだけなら、鉱石は飛び出さない（かけらだけ）
    for (const [c, r] of o.cells) {
      const { x, y } = cellCenter(c, r);
      const col = o.melt ? COLORS[o.melt] : o.crack ? { glow: '#b9b9c4', fill: '#666675' } : COLORS[o.color];
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 1.5 + Math.random() * 3;
        particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2.5, life: 1, color: Math.random() < 0.5 ? col.glow : col.fill, size: 3 + Math.random() * 3 });
      }
    }
  }
  function drawParticles(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    particles = particles.filter((p) => p.life > 0);
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy; p.vy -= 0.05; p.vx *= 0.97; p.life -= 0.025;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x / 3) * 3, Math.round(p.y / 3) * 3, p.size, p.size);
    }
    ctx.restore();
  }

  // main.js の毎フレームの最後に呼ばれる
  function draw(ctx, now) {
    const sliding = lift?.busy(now); // 作業場エレベーターで地層が流れているあいだは、地層の上の印や採掘師を出さない
    if (!isNight()) {
      drawLeftPanel(ctx);
      drawWorkshop(ctx, now);
      drawDayTanks(ctx, now);
      if (!sliding) {
        drawPreview(ctx, now);
        drawLoot(ctx, now);
      }
    }
    drawDigAnim(ctx, now);
    if (!isNight() && !sliding) miners.draw(ctx, now);
    drawParticles(ctx);
  }

  // ---------- 文字の部分（HTML） ----------
  const sw = (c) => `<span class="drop" style="background:${COLORS[c].fill}"></span>`;
  const num = (v) => String(+v.toFixed(1));
  const colStyle = (k) => `left:${cx0(k)}px;width:${cw}px`;
  // ドット文字（画像）。昼の画面の文字はすべてこれ（12/11 ユーザー）
  const GOLD = '#ffe9b0';
  const SUB = '#d9c49a';
  const T = (t, o = {}) => dotImg(t, { px: 10, dot: 2, glow: 0.35, fine: true, ...o }); // 日本語は細かいドット（見本の C）
  const setHTML = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
  const dpips = (on, total) => Array.from({ length: total }, (_, i) => `<i class="dpip ${i < on ? 'on' : ''}"></i>`).join('');
  const dsq = (c) => `<i class="dsq" style="background:${COLORS[c].fill};box-shadow:0 0 6px ${COLORS[c].glow}"></i>`;
  // 小さな札：色つきの細い枠の中にドット文字
  const tag = (text, color, title = '') => `<span class="dtag" style="--c:${color}"${title ? ` title="${title}"` : ''}>${T(text, { color, glow: 0.25 })}</span>`;

  function rainCalc(rain, out) {
    const RN = CONFIG.rain;
    const name = (c) => COLORS[c].name;
    const lines = [];
    const sorted = PRIMARIES.map((c) => [c, out?.[c] ?? 0]).sort((a, b) => b[1] - a[1]);
    const [[c0, n0], [c1, n1], [c2, n2]] = sorted;
    if (out) {
      lines.push(`ノズルの中身：${PRIMARIES.map((c) => `${name(c)}${num(out[c])}`).join('・')}（合計 ${num(rain.total)}）`);
      if (rain.kind === 'white') lines.push(`3番の${name(c2)}${num(n2)}が、1番の${name(c0)}${num(n0)}の${RN.whiteRatio * 10}割以上 → 白の雨（薄まりなし）`);
      else if (rain.kind === 'mix') lines.push(`2番の${name(c1)}${num(n1)}が、1番の${name(c0)}${num(n0)}の${RN.mixRatio * 10}割以上 → ${name(c0)}＋${name(c1)}で${name(rain.color)}の雨` + (n2 > 0 ? `（3番の${name(c2)}${num(n2)}が薄まり）` : ''));
      else lines.push(n1 > 0 ? `2番の${name(c1)}${num(n1)}が、1番の${name(c0)}${num(n0)}の${RN.mixRatio * 10}割未満 → ${name(c0)}の雨（${[c1, c2].filter((c) => out[c] > 0).map((c) => `${name(c)}${num(out[c])}`).join('・')}が薄まり）` : `${name(c0)}だけ → ${name(c0)}の雨`);
    }
    const base = rain.base ?? rain.amount;
    if (rain.dirt > 0) {
      const f = (1 + RN.dirtPenalty) * game.fx.dirt;
      lines.push(`雨の量：合計${num(rain.total)} − 薄まり${num(rain.dirt)}×${num(f)}（${num(rain.dirt * f)}） ＝ ${base}${Number.isInteger(rain.total - rain.dirt * f) ? '' : '（切り捨て）'}${game.fx.dirt !== 1 ? '（澄ましの布で減り方が軽い）' : ''}`);
    } else lines.push(`雨の量：合計${num(rain.total)} ＝ ${base}（薄まりなし${Number.isInteger(rain.total) ? '' : '・切り捨て'}）`);
    if (rain.bonus) {
      const parts = [game.dupRate ? `かぶり +${Math.round(game.dupRate * 100)}%` : '', game.fx.rain ? `レリック +${Math.round(game.fx.rain * 100)}%` : '',
        rain.comp ? `補色（区画${rain.compFrom.map((i) => i + 1).join('・')}から） +${Math.round(rain.comp * 100)}%` : ''].filter(Boolean);
      lines.push(`増える分：${base} ×（1 ＋ ${Math.round(rain.bonus * 100)}%） ＝ ${rain.amount}（切り捨て。${parts.join('、')}）`);
    }
    lines.push(`→ 区画に降る量 ${rain.amount}`);
    return lines.join('\n');
  }
  // 雨の名前と量（大きく）。薄まり・増える分・補色は小さな札。計算の中身はホバーで
  const rainLabel = (rain, out) => {
    const tags = [
      rain.dirt > 0 ? tag(`薄-${Math.round(rain.total - (rain.base ?? rain.amount))}`, '#ffb59a') : '',
      rain.bonus ? tag(`+${Math.round(rain.bonus * 100)}%`, '#c8f09a') : '',
      rain.isComp ? tag('補色', '#d8c0ff', 'この区画の願いの補色。この区画には効かないが、両隣の雨が増える') : '',
    ].join('');
    return `<span class="rcalc" title="${rainCalc(rain, out)}">${T(COLORS[rain.color].name, { px: 12, color: COLORS[rain.color].glow, glow: 0.6 })}${T(String(rain.amount), { dot: 3, color: '#fff4d8', glow: 0.5 })}</span>${tags}`;
  };
  const normTag = (wish) => (CONFIG.stages
    ? game.stageColors.has(wish)
      ? ` <span class="tag dup" title="この色はもうそろっている。育てきると、かぶりボーナス（すべての雨 +${Math.round(CONFIG.stages.dupBonus * 100)}%）">かぶり</span>`
      : ' <span class="tag norm" title="まだそろっていない色。育てきるとジオラマに入る">ノルマ</span>'
    : '');

  function renderPlots() {
    const nStage = CONFIG.plotStages.length;
    setHTML($('d-plots'), game.plots.map((_, k) => {
      const st = game.plotState(k);
      const done = game.isPlotDone(k);
      const wish = game.wishes[k];
      const off = st.color && st.color !== wish;
      const next = st.nextAt ? `次の段階まで あと ${Math.ceil(st.nextAt - st.amount)}` : done ? '育ちきった（明日、新しい願いへ）' : '';
      const size = (game.plots[k].scale ?? 1) > 1.001 ? `要る雨 ×${+game.plots[k].scale.toFixed(1)}（${game.stagesOf(k).at(-1)}で育ちきる）` : '';
      const tint = st.color ? COLORS[st.color].fill : 'transparent';
      const wishName = CONFIG.biomes[wish][nStage - 1];
      const dup = game.stageColors.has(wish);
      const tip = [`区画${k + 1}：${wishName}（${COLORS[wish].name}）を願う`, dup ? 'かぶり：もうそろっている色。育てきると すべての雨 +' + Math.round(CONFIG.stages.dupBonus * 100) + '%' : 'ノルマ：育てきるとジオラマに入る',
        st.color ? `いま ${st.name}${off ? '（願いと違う色）' : ''}` : '雨を待っている', st.color ? next : '', size].filter(Boolean).join('\n');
      return `<div class="plot ${done ? 'done' : ''}" style="${colStyle(k)};top:${DAY.plotsY}px;height:${DAY.plotsH}px" title="${tip}">
        <div class="fill" style="background:${tint};opacity:${0.14 + 0.12 * st.stage}"></div>
        <div class="pwish">${dsq(wish)}${T(wishName, { color: COLORS[wish].glow, glow: 0.4 })}${dup ? tag('かぶり', '#c8f09a') : ''}</div>
        <div class="pline">${T(`${done ? '✦' : ''}${st.name}`, { color: off ? '#d89a7a' : done ? '#fff0a0' : '#f3e2bd' })}<span class="pstage">${dpips(st.stage, nStage)}</span>${st.nextAt ? T(`あと${Math.ceil(st.nextAt - st.amount)}`, { color: GOLD }) : ''}</div>
      </div>`;
    }).join(''));
  }

  // 出口：作業場を通ったあとの雨（色の塊。量が多いほど大きい）
  function renderExits() {
    const base = game.forecast();
    const next = game.forecast(tanksWithPreview(), shownLayout());
    setHTML($('d-exits'), next.rains.map((rain, k) => {
      const was = base.rains[k];
      const changed = (preview || ghost()?.ok) && (rain?.color !== was?.color || rain?.amount !== was?.amount);
      const src = next.sources[k];
      const from = src.length && (src.length > 1 || src[0] !== k) ? tag(`←${src.map((i) => i + 1).join('+')}`, GOLD, `タンク${src.map((i) => i + 1).join('+')}から`) : '';
      const st = next.stored[k];
      const keep = PRIMARIES.some((c) => st[c]) ? tag(`貯${PRIMARIES.filter((c) => st[c]).map((c) => `${COLORS[c].name}${st[c]}`).join('')}`, GOLD, '明日へ貯める') : '';
      const useless = rain && !rain.isComp && rain.color !== game.wishes[k] && (rain.color === 'white' || CONFIG.wrongRainNoEffect);
      const blob = rain ? 3 * Math.round((14 + Math.min(14, Math.sqrt(rain.amount) * 1.8)) / 3) : 0; // 3px のドットにそろえる
      const tip = `区画${k + 1}に降る雨${src.length && (src.length > 1 || src[0] !== k) ? `（タンク${src.map((i) => i + 1).join('+')}から）` : ''}${useless ? '\n願いと違う色：効果なし' : ''}`;
      return `<div class="exit ${changed ? 'changed' : ''} ${useless ? 'warn' : ''}" style="${colStyle(k)};top:${DAY.exitsY}px;height:${DAY.exitsH}px" title="${tip}">
        ${rain ? `<span class="blobw" style="--g:${COLORS[rain.color].glow}"><span class="blob" style="width:${blob}px;height:${blob}px;--f:${COLORS[rain.color].fill};--g:${COLORS[rain.color].glow};--d:${shade(COLORS[rain.color].fill, -0.35)}"></span></span>${rainLabel(rain, next.outputs[k])}` : `<span class="norain">${T('雨なし', { color: '#8a7a68', glow: 0 })}</span>`}${from}${keep}
      </div>`;
    }).join(''));
  }

  // タンク：水の入ったガラス槽（canvas の drawDayTanks）。ここは上の見出し（番号・合計・色ごとの数）とホバーの説明だけ
  function renderTanks() {
    setHTML($('d-tanks'), game.tanks.map((tank, k) => {
      const d = preview ? preview.deltas[k] : { red: 0, yellow: 0, blue: 0 };
      const after = Object.fromEntries(PRIMARIES.map((c) => [c, tank[c] + d[c]]));
      const total = PRIMARIES.reduce((s, c) => s + after[c], 0);
      const counts = total ? PRIMARIES.filter((c) => after[c] > 0).map((c) =>
        `<span class="tkcol">${dsq(c)}${T(String(after[c]), { dot: 2, color: '#ffffff', glow: 0.2 })}${d[c] ? T(`+${d[c]}`, { dot: 2, color: '#fff4c8', glow: 0.4 }) : ''}</span>`).join('')
        : T('空', { color: '#6a5a48', glow: 0 });
      const carry = game.carry[k];
      const carried = PRIMARIES.filter((c) => carry[c] > 0);
      const solo = total ? rainOf(after, CONFIG, game.fx.dirt) : null;
      const tip = [`タンク${k + 1}：${PRIMARIES.map((c) => `${COLORS[c].name}${after[c]}`).join('・')}${d.red + d.yellow + d.blue ? `（掘ると ${PRIMARIES.filter((c) => d[c]).map((c) => `${COLORS[c].name}+${d[c]}`).join(' ')}）` : ''}`,
        carried.length ? `貯め置き器に取っておいた色：${carried.map((c) => `${COLORS[c].name}${carry[c]}`).join(' ')}` : '',
        `部品なしなら ${solo ? `${COLORS[solo.color].name}の雨 ${solo.amount}` : '雨なし'}`].filter(Boolean).join('\n');
      return `<div class="tank" style="${colStyle(k)};top:${DAY.tanksY}px;height:${DAY.tanksH}px" title="${tip}">
        <div class="thead"><span class="tno">${T(String(k + 1), { dot: 2, glow: 0.3 })}</span>${T(String(total), { dot: 3, color: SUB, glow: 0.3 })}<span class="tcounts">${counts}</span></div>
      </div>`;
    }).join(''));
  }

  // タンクの槽（毎フレーム。水面が揺れ、泡が上がる）。高さはその日いちばん多いタンクを8割5分とした比べ方（夜の作業場のタンクと同じ）
  const TANK_HEAD = 22;
  function drawDayTanks(ctx, now) {
    const tanks = tanksWithPreview();
    const top = tankTop(tanks);
    const flash = 0.5 + 0.5 * Math.sin(now * 0.008);
    for (let k = 0; k < K; k++) {
      const x = cx0(k) + 6;
      const w = cw - 12;
      const y = DAY.tanksY + TANK_HEAD + 6;
      const h = DAY.tanksH - TANK_HEAD - 10;
      const t = tanks[k];
      const d = preview ? preview.deltas[k] : null;
      const total = PRIMARIES.reduce((s, c) => s + t[c], 0);
      drawVatBack(ctx, x, y, w, h);
      drawWater(ctx, x, y + 2, w, h - 2,
        PRIMARIES.map((c) => ({ pig: pigment(c), v: t[c], flash: !!d?.[c] })),
        0.9 * (total / top), now, { seed: k * 1.7, wave: 1.6, flash });
      drawVatFront(ctx, x, y, w, h, { band: 6 });
    }
  }

  // ---------- 右：状態カード ----------
  const allPlots = () => CONFIG.stages.count * Object.keys(CONFIG.biomes).length;
  const BEST_KEY = () => `colorrock-rain-best-${allPlots()}`;
  const best = () => Number(localStorage.getItem(BEST_KEY())) || null;
  function recordBest(day) {
    const prev = best();
    if (!game.debugUsed && (!prev || day < prev)) localStorage.setItem(BEST_KEY(), String(day));
    return prev;
  }

  // 3段目の短い一言：掘る予告・掘った結果（msg）、なければ今やること。長い説明は「?」のホバーで
  let msg = null; // [[文字, 色], ...]
  // 部品・レリックが取れるときは、そちらだけ（1行に収めるため。連鎖の数はタンクの予告で見える）
  const setMsg = (main, loot) => { msg = loot.length ? loot : main; };
  const lootSegs = (items, relics, got) => [
    ...(items.length ? [[`✦${items.map((t) => CONFIG.parts[t].name).join('・')}${got ? ' 入手' : ''}`, '#ffe08a']] : []),
    ...(relics.length ? [[`◆${relicGotText(relics, '・')}${got ? ' 入手' : ''}`, '#9ff3ff']] : []),
  ];

  function renderHud() {
    const ST = CONFIG.stages;
    const got = game.diorama.slice(0, ST.count).reduce((n, d) => n + (d?.length ?? 0), 0);
    setHTML($('d-hud-main'), `<span>${T(`${game.day}日目`, { px: 12, color: GOLD, glow: 0.55 })}</span><span>${T(`ステージ${game.stage}`)}</span><span>${T(`${game.layer}/${game.layers}層`)}</span>`);
    setHTML($('d-hud-goal'), `<span class="charges" title="起爆：この層であと何回掘れるか">${T('手数', { color: SUB })}${dpips(game.chargesLeft, game.charges)}</span>` +
      (game.cleared ? `<span>${T(`✦ ${game.clearedDay}日で達成`, { color: '#fff0a0' })}</span>` : `<span title="ジオラマ（全${allPlots()}か所）">${T(`✦ ${got}/${allPlots()}`, { color: '#fff0a0' })}</span>`) +
      (game.missingColors.length ? `<span title="ノルマの残り：この色を育てきるとステージクリア">${T('残り', { color: SUB })}${game.missingColors.map(dsq).join('')}</span>` : ''));
    const extra = (game.dupRate ? `<span title="かぶりボーナス：すべての雨が増える">${T(`かぶり+${Math.round(game.dupRate * 100)}%`, { color: '#c8f09a' })}</span>` : '') +
      (game.stageScale > 1 ? `<span title="このステージは区画が大きく、育てきるのに要る雨が多い">${T(`要る雨×${+game.stageScale.toFixed(1)}`, { color: SUB })}</span>` : '') +
      (best() ? `<span title="自己ベスト（全か所をそろえた日数）">${T(`ベスト${best()}日`, { color: SUB })}</span>` : '');
    const help = isNight()
      ? '雨の夜。画面をクリックすると演出をとばせます。終わったらクリックで朝の鐘。'
      : game.phase === 'workshop'
      ? '今日の採掘は終わり。部品を並べて雨の流れを決め、看板を押して雨を降らせましょう。'
      : game.chargesLeft > 0
        ? '地層にカーソルを合わせると、連鎖の範囲と各タンクに入る量を予告します。光る印は部品・レリック：隣の鉱石を砕くと一緒に、離れていれば1手で掘り出せます。'
        : (game.isLastLayer() ? '起爆を使い切りました。看板を押すと掘り終えます。' : '起爆を使い切りました。看板を押して次の層へ。');
    $('d-help').title = `${help}\n（クリックで遊び方）`;
    const idle = isNight() ? [] // 夜は演出の側（左上）に「クリックでとばす」が出る
      : game.phase === 'workshop' ? [['パイプをつなぐ', '#f3e2bd']]
      : game.chargesLeft > 0 ? [['鉱石を掘る', '#f3e2bd']]
      : [[game.isLastLayer() ? '看板で掘り終える' : '看板で次の層へ', '#ffe08a']];
    const busy = !isNight() && (preview || anim || keepHint) && msg;
    // ふだんは今やることの一言と、かぶり・要る雨・自己ベスト。掘る予告・結果が出ている間はそれだけ
    setHTML($('d-hint'), (busy ? msg : idle).map(([t, c]) => `<span>${T(t, { color: c, glow: 0.3 })}</span>`).join('') +
      (busy ? '' : `<span class="extra">${extra}</span>`));
    // 看板（操作ボタン）：クリアな枠に光るドット文字
    const sign = $('d-sign');
    const label = isNight() ? '朝へ ☀' : game.phase === 'workshop' ? '雨を降らせる ☂' : game.isLastLayer() ? '掘り終える ✓' : '次の層 ▼';
    const ready = !isNight() && (game.chargesLeft === 0 || game.phase === 'workshop');
    setHTML(sign, T(label, { px: 12, dot: 2, color: ready ? '#fff0a0' : '#fff1cf', glow: ready ? 0.8 : 0.45 }));
    sign.disabled = Boolean(anim);
    sign.classList.toggle('ready', ready);
    if ($('d-menu-stage')) setHTML($('d-menu-stage'), T(game.stage >= CONFIG.stages.count
      ? `ステージ${game.stage}（最後）` : `ステージを進める ${game.stage}→${game.stage + 1}`));
  }

  // ---------- 右：レリック ----------
  const ROMAN = ['', 'I', 'II', 'III', 'IV'];
  // レリックの記号（見た目だけ。絵は後で）
  const RELIC_ICON = { rain: '☂', budget: '⚒', drop: '✦', dirt: '❖', comp: '◐', soak: '❦', wish: '◈' };
  const relicName = (id, lv = game.relicLv[id] ?? 1) => `${CONFIG.relics.list[id].name}${lv > 1 ? ` ${ROMAN[lv] ?? lv}` : ''}`;
  const relicGotText = (list, sep = '」「') => list.map(({ id, lv }) => `${relicName(id, lv)}${lv > 1 ? '（上位版）' : ''}`).join(sep);
  // 欄の見出しに、カーソルの乗った（なければ選んでいる）ものの名前を出す（名前はマスに入りきらないため）
  let hoverRelic = null;
  let hoverPart = null;
  const relicHeadName = () => (hoverRelic ? T(relicName(hoverRelic), { color: '#9ff3ff', glow: 0.5 }) : '');
  function renderRelics() {
    const full = game.equipped.length >= game.relicSlots;
    const tile = (id, on) => {
      const lv = game.relicLv[id] ?? 1;
      const max = game.relicMaxLv(id);
      const can = !isNight() && (on || !full);
      const tip = `${relicName(id)}\n${game.relicNote(id)}${lv < max ? `\n上位版：${game.relicNote(id, lv + 1)}` : ''}\n${on ? 'クリックで外す' : full ? '枠がいっぱい。付けているものを外すと付けられます' : 'クリックで付ける'}`;
      return `<button class="tile relic ${on ? 'on' : ''}" data-relic="${id}" ${can ? '' : 'disabled'} title="${tip}">
        ${T(RELIC_ICON[id] ?? '◆', { px: 18, dot: 2, color: lv > 1 ? '#ffd27a' : '#9ff3ff', glow: 0.8 })}${lv > 1 ? '<i class="upmark"></i>' : ''}</button>`; // 上位版：金色の記号と、右下の金の印
    };
    const slots = Array.from({ length: game.relicSlots }, (_, i) => (game.equipped[i] ? tile(game.equipped[i], true) : `<div class="tile empty" title="空き枠">${T('+', { dot: 3, color: '#6a6a80', glow: 0 })}</div>`)).join('');
    const spare = game.relics.filter((id) => !game.equipped.includes(id));
    setHTML($('d-relics'), `<h2 title="シャワー全体に効く。昼ならいつでも付け替えられる。地層の水色に光る結晶のマス。隣の鉱石を砕くか、1手使って掘り出すと手に入る（深い層ほど出やすい）">${T('レリック', { glow: 0.45 })}<span class="dcount">${T(`${game.equipped.length}/${game.relicSlots}`, { dot: 2 })}</span><span class="hname" id="d-relics-name">${relicHeadName()}</span></h2>` +
      `<div class="tiles">${slots}</div>` +
      (spare.length ? `<div class="tiles spare">${spare.map((id) => tile(id, false)).join('')}</div>` : ''));
  }

  // ---------- 右：部品 ----------
  const miniShape = (type) => {
    const def = CONFIG.parts[type];
    const w = Math.max(...def.cells.map(([x]) => x)) + 1;
    const h = Math.max(...def.cells.map(([, y]) => y)) + 1;
    const cells = [];
    for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) {
      const on = def.cells.some(([cx, cy]) => cx === x && cy === y);
      cells.push(`<i class="${on ? 'on' : ''}" style="background:${on ? cellTint(type, x, y) : 'transparent'}"></i>`);
    }
    return `<span class="mini" style="grid-template-columns:repeat(${w},10px)">${cells.join('')}</span>`;
  };
  const partHeadName = () => {
    const selType = selIndex !== null ? game.inventory[selIndex] : null;
    const type = hoverPart ?? selType;
    if (!type) return '';
    return T(`${CONFIG.parts[type].name}${type === selType && selMirror ? '（反転）' : ''}`, { color: groupOf(type).light, glow: 0.5 });
  };
  function renderParts() {
    const over = game.usedCost >= game.costCap;
    const selType = selIndex !== null ? game.inventory[selIndex] : null;
    const owned = new Set(game.inventory);
    const selDef = selType ? CONFIG.parts[selType] : null;
    // 選んでいる部品が色を選ぶものなら、大きな色ボタン（二連ろ過器は左右）
    const picker = selDef?.colors ? `<div class="cpicker">${selColorsFor(selType).map((cur, i) => (selDef.colors > 1 ? `<span class="clabel">${T(i ? '右' : '左', { color: SUB, glow: 0 })}</span>` : '') +
      PRIMARIES.map((c) => `<span class="cpick ${c === cur ? 'on' : ''}" data-type="${selType}" data-i="${i}" data-c="${c}" style="background:${COLORS[c].fill}" title="${COLORS[c].name}（キー ${i * 3 + PRIMARIES.indexOf(c) + 1}）">${T(COLORS[c].name, { color: '#ffffff', glow: 0.3 })}</span>`).join('')).join('')}</div>` : '';
    const groups = PART_GROUPS.map((g) => ({ g, types: g.types.filter((t) => owned.has(t)) })).filter(({ types }) => types.length);
    const other = Object.keys(CONFIG.parts).filter((t) => owned.has(t) && !PART_GROUPS.some((g) => g.types.includes(t)));
    if (other.length) groups.push({ g: groupOf(other[0]), types: other });
    const tileOf = (type, g) => {
      const def = CONFIG.parts[type];
      const n = game.inventory.filter((t) => t === type).length;
      return `<button class="tile part ${selType === type ? 'sel' : ''} ${game.canAfford(type) ? '' : 'over'}" data-type="${type}" style="--cat:${g.color};--catl:${g.light}" ${isNight() ? 'disabled' : ''} title="${def.name}（コスト${def.cost ?? 0}）\n${def.note}">
        ${miniShape(type)}<span class="tcost">${T(String(def.cost ?? 0), { dot: 2, color: '#fff1cf', glow: 0 })}</span>${n > 1 ? `<span class="tqty">${T(`×${n}`, { color: GOLD, glow: 0.3 })}</span>` : ''}</button>`;
    };
    setHTML($('d-parts'), `<h2 title="選んでパイプ盤面に置く。右クリックか R で左右反転、置いた部品をクリックで持ち上げ、Esc で選択解除。色は 1・2・3（二連の右は 4・5・6）。鉱石の ✦ を砕くと増える">${T('部品', { glow: 0.45 })}<span class="dcount ${over ? 'full' : ''}" title="今夜のコスト（使っている / 上限）">${T(`${game.usedCost}/${game.costCap}`, { dot: 2, color: over ? '#ff9a7a' : '#fff1cf' })}</span><span class="hname" id="d-parts-name">${partHeadName()}</span></h2>` +
      picker +
      '<div class="pgroups">' + (groups.length
        ? groups.map(({ g, types }) => `<div class="pgroup" style="--cat:${g.color}"><div class="pglabel">${T(g.label, { color: g.light, glow: 0.3 })}</div><div class="tiles parts">${types.map((t) => tileOf(t, g)).join('')}</div></div>`).join('')
        : `<div class="note">${T('手持ちなし', { color: SUB, glow: 0 })}</div>`) + '</div>');
  }

  function refresh() {
    root.classList.toggle('hidden', isNight());
    renderHud();
    if (isNight()) return;
    renderPlots();
    renderExits();
    renderTanks();
    renderRelics();
    renderParts();
  }

  function setPreview(cell) {
    hover = cell;
    preview = null;
    if (cell && !anim && game.phase === 'dig' && game.chargesLeft > 0) preview = game.simulate(cell.c, cell.r) ?? game.simulatePick(cell.c, cell.r);
    if (preview) {
      keepHint = false;
      setMsg([[preview.pick ? '1手で掘り出す' : `連鎖${preview.clusterCount}塊 鉱石${preview.ore}${preview.cracks ? ` 晶洞にひび${preview.cracks}` : ''}${preview.melts?.length ? ` 岩脈が溶ける${preview.melts.length}` : ''}${preview.bursts ? ` 爆ぜ${preview.bursts}` : ''}`, '#f3e2bd']], lootSegs(preview.items, preview.relics, false));
    }
    refresh();
  }

  // ---------- 夜：演出は night.js。ここでは35か所をそろえた日の文（自己ベスト）だけ作る ----------
  function clearText() {
    if (!(game.cleared && game.clearedDay === game.day)) return '';
    const prev = recordBest(game.clearedDay);
    const rec = !prev ? '初めての達成' : game.clearedDay < prev ? `自己ベスト更新！ 前は ${prev}日` : `自己ベスト ${prev}日`;
    return `✦ ジオラマの${allPlots()}か所を ${game.clearedDay}日でそろえました！（${rec}）`;
  }
  function renderWishPick() {
    const box = document.getElementById('n-pick');
    const list = game.pickFor ?? [];
    if (!box || !CONFIG.goal.pickWish || !list.length) return;
    const nStage = CONFIG.plotStages.length;
    box.innerHTML = `<h2>次の願いを選ぶ${game.stageReset ? '（新しいステージ：全区画）' : ''}</h2>` + list.map((k) =>
      `<div class="pick-row"><span class="rk">区画${k + 1}</span>${Object.keys(CONFIG.biomes).map((c) =>
        `<button class="wish ${game.nextWishes[k] === c ? 'sel' : ''}" data-k="${k}" data-c="${c}" title="${CONFIG.biomes[c].join(' → ')}">${sw(c)}${CONFIG.biomes[c][nStage - 1]}</button>`).join('')}</div>`).join('');
  }
  // 朝の鐘のあと（地層の入れ替え＝game.nextDay() は演出の中で済んでいる）
  night.onMorning(() => {
    nightEl.hidden = true;
    keepHint = false;
    msg = null;
    repaint();
    refresh();
  });

  // ---------- 入力 ----------
  canvas.addEventListener('mousemove', (e) => {
    if (isNight()) return;
    const p = localXY(e);
    const cell = cellAt(p.x, p.y);
    if (cell?.c !== hover?.c || cell?.r !== hover?.r) setPreview(cell);
    const wc = wsCellAt(p.x, p.y);
    if (wc?.k !== wsHover?.k || wc?.r !== wsHover?.r) { wsHover = wc; renderExits(); }
  });
  canvas.addEventListener('mouseleave', () => { wsHover = null; if (!isNight()) setPreview(null); });
  canvas.addEventListener('click', (e) => {
    sfxUnlock();
    if (isNight()) { night.click(); return; }
    if (anim || lift?.busy()) return;
    const p = localXY(e);
    const wc = wsCellAt(p.x, p.y);
    if (wc) { clickWorkshop(wc); return; }
    const cell = cellAt(p.x, p.y);
    if (!cell) return;
    const res = game.detonate(cell.c, cell.r);
    if (!res) return;
    // 取れる部品・レリックは、その隣の鉱石が砕けるまで印を残す
    for (const [c, r] of res.pickups) lootPending.set(`${c},${r}`, Infinity);
    // 採掘師がマスの横へ跳んでつるはしを振り、当たった瞬間から連鎖が始まる
    anim = { waiting: true };
    miners.dig(cell.c, cell.r, () => {
      sfxStrike();
      const now = performance.now();
      const cellTimes = new Map();
      const events = [];
      res.order.forEach((o, i) => {
        const t = now + i * STEP;
        for (const [c, r] of o.cells) cellTimes.set(`${c},${r}`, t);
        events.push({ t, o });
      });
      // 溶ける色の岩脈：最初の塊が砕けた少しあとに、その色のかけらが散る
      for (const [c, r] of res.melts ?? []) events.push({ t: now + STEP * 0.5, o: { cells: [[c, r]], melt: game.board.cells[r][c].veinColor ?? 'red', hop: 0 } });
      events.sort((a, b) => a.t - b.t);
      // 部品・レリック：単独なら当たった瞬間、一緒に取るなら隣の鉱石が砕けた瞬間
      for (const [c, r] of res.pickups) {
        let t = res.pick ? now : Infinity;
        for (const [nc, nr] of neighbors(c, r, COLS, ROWS)) t = Math.min(t, cellTimes.get(`${nc},${nr}`) ?? Infinity);
        lootPending.set(`${c},${r}`, Number.isFinite(t) ? t : now);
      }
      anim = { cellTimes, events, end: now + res.order.length * STEP + 200 };
    });
    preview = null;
    setMsg([[res.pick ? '掘り出した！' : `連鎖${res.clusterCount}塊 鉱石${res.ore} → タンク`, '#f3e2bd']], lootSegs(res.items, res.relics, true));
    keepHint = res.items.length > 0 || res.relics.length > 0;
    refresh();
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (selIndex === null) return;
    selMirror = !selMirror;
    refresh();
  });
  function clickWorkshop(c) {
    if (selIndex !== null) {
      const g = ghost();
      if (g?.ok && game.place(selIndex, g.x, g.y, g.mirror, g.colors)) { selIndex = null; sfxPlace(); }
    } else {
      const o = occupancy(game.layout, CONFIG).get(`${c.k},${c.r}`);
      if (o) {
        const p = game.layout.find((q) => q.id === o.id);
        selMirror = p.mirror;
        if (p.colors) selColors[p.type] = [...p.colors];
        game.remove(o.id);
        sfxLift();
        selIndex = game.inventory.length - 1; // 持ち上げた部品をそのまま選ぶ
      }
    }
    refresh();
  }

  $('d-sign').addEventListener('click', () => {
    if (isNight()) { night.click(); return; }
    if (anim || lift?.busy()) return;
    preview = null;
    keepHint = false;
    if (game.phase === 'workshop') {
      selIndex = null;
      game.endDay();
      night.start({ clearText: clearText() });
      refresh();
      return;
    }
    // 次の層へ：作業場エレベーターが下る（地層が上へ流れて、次の層が下から出てくる）
    const from = cropStrata(getBase());
    game.nextLayer();
    repaint();
    if (game.phase === 'dig') lift?.descend(from, cropStrata(getBase()));
    refresh();
  });

  nightEl.addEventListener('click', (e) => {
    const w = e.target.closest('.wish');
    if (w) { game.chooseWish(Number(w.dataset.k), w.dataset.c); renderWishPick(); return; }
    if (e.target.closest('#n-morning')) night.click();
  });

  window.addEventListener('keydown', (e) => {
    if (isNight()) return;
    if (e.key === 'Escape') { selIndex = null; refresh(); }
    if ((e.key === 'r' || e.key === 'R') && selIndex !== null) { selMirror = !selMirror; refresh(); }
    const n = '123456'.indexOf(e.key);
    const type = selIndex !== null ? game.inventory[selIndex] : null;
    if (n >= 0 && type && CONFIG.parts[type].colors > Math.floor(n / 3)) {
      selColorsFor(type)[Math.floor(n / 3)] = PRIMARIES[n % 3];
      refresh();
    }
  });

  $('d-parts').addEventListener('click', (e) => {
    const cb = e.target.closest('.cpick');
    if (cb) { selColorsFor(cb.dataset.type)[Number(cb.dataset.i)] = cb.dataset.c; refresh(); return; }
    const b = e.target.closest('.part');
    if (!b || isNight()) return;
    const type = b.dataset.type;
    selIndex = selIndex !== null && game.inventory[selIndex] === type ? null : game.inventory.indexOf(type);
    refresh();
  });
  $('d-parts').addEventListener('mouseover', (e) => {
    const t = e.target.closest('.part')?.dataset.type ?? null;
    if (t !== hoverPart) { hoverPart = t; setHTML($('d-parts-name'), partHeadName()); }
  });
  $('d-parts').addEventListener('mouseleave', () => { hoverPart = null; setHTML($('d-parts-name'), partHeadName()); });
  $('d-relics').addEventListener('mouseover', (e) => {
    const id = e.target.closest('[data-relic]')?.dataset.relic ?? null;
    if (id !== hoverRelic) { hoverRelic = id; setHTML($('d-relics-name'), relicHeadName()); }
  });
  $('d-relics').addEventListener('mouseleave', () => { hoverRelic = null; setHTML($('d-relics-name'), relicHeadName()); });
  $('d-relics').addEventListener('click', (e) => {
    const b = e.target.closest('[data-relic]');
    if (!b || b.disabled) return;
    const id = b.dataset.relic;
    if (game.equipped.includes(id)) game.unequip(id); else game.equip(id);
    repaint(); // ご神木の光
    refresh();
  });

  // ---------- メニュー（デバッグ） ----------
  // ボタンの文字をドット文字に（文字はHTMLに書いたものをそのまま使う）
  $('d-menu-btn').innerHTML = T('メニュー', { glow: 0.45 });
  $('d-help').innerHTML = T('?', { glow: 0.45 });
  $('d-help').addEventListener('click', () => panels?.openHelp()); // ホバーで今の一言、クリックで遊び方
  for (const el of $('d-menu').querySelectorAll('button:not(#d-menu-stage), .note')) {
    el.innerHTML = T(el.textContent.trim(), el.matches('.note') ? { color: SUB, glow: 0 } : {});
  }
  // 公開版ではデバッグの項目を外す（index.html で class="dev" の付いたもの）
  if (RELEASE) for (const el of $('d-menu').querySelectorAll('.dev')) el.remove();
  $('d-menu-btn').addEventListener('click', () => { menuOpen = !menuOpen; $('d-menu').hidden = !menuOpen; });
  $('d-menu').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'help' || act === 'settings') {
      menuOpen = false;
      $('d-menu').hidden = true;
      if (act === 'help') panels?.openHelp(); else panels?.openSettings();
      return;
    }
    if (RELEASE) return;
    if (act === 'parts') game.inventory.push(...Object.keys(CONFIG.parts));
    if (act === 'relics') {
      for (const id of Object.keys(CONFIG.relics.list)) {
        const lv = Math.min(game.relicMaxLv(id), (game.relicLv[id] ?? 0) + 1);
        if (!game.relics.includes(id)) game.relics.push(id);
        game.relicLv[id] = lv;
      }
      game.debugUsed = true;
    }
    if (act === 'stage' && !game.debugStageUp() && isNight()) alert('夜のあいだは進められません。朝にしてから押してください');
    if (act === 'bonus') game.debugAddBonus();
    if (act === 'reset') { if (confirm('保存を消して、すべて最初に戻しますか？')) startFresh(); return; }
    repaint();
    refresh();
  });

  refresh();
  return { draw };
}
