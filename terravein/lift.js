// 作業場エレベーター（12/11 ユーザー）：作業場そのものが、地面から鎖で吊られた大きなエレベーター。
// 次の層へ：レバーがガコンと倒れる → 地層が上へ流れ（作業場が下っていく）、鎖が送られ、作業場の箱がガタガタ揺れる
//           → 着いたら大きくガクンと揺れてレバーが戻り、チン。（旧 triggerRippleAndBoostSequence）
// 作業終了：夜の演出の始めに、加工機に流し込みながら地層が下へ流れ、作業場が一番上まで巻き上げられて戻る。
//           最後は朝いちばんに掘った1層目の地層で止まる。（旧 startEveningToTreeSequence の reverseScroll）
// 採掘師が乗る小さいかご（縦穴）は別もの。ただ上下するだけ。

import { sound } from './src/audio.js';
import { SCREEN_H, LEFT_W, STRATA_TOP, ROOM, SHAFT_X } from './layout.js';
import { strataBackdrop } from './strata.js';
import { drawChains } from './camp.js';

const STRATA_H = SCREEN_H - STRATA_TOP;
const T = { lever: 260, down: 1350, land: 320, up: 1250, ding: 120 };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (u) => u * u * (3 - 2 * u);
// 加速 → 速く流れる → ゆっくり着く
const glide = (u) => (1 - Math.cos(Math.PI * clamp01(u))) / 2;

// 地層の部分だけを切り出した絵
export function cropStrata(src) {
  const cv = document.createElement('canvas');
  cv.width = LEFT_W;
  cv.height = STRATA_H;
  cv.getContext('2d').drawImage(src, 0, STRATA_TOP, LEFT_W, STRATA_H, 0, 0, LEFT_W, STRATA_H);
  return cv;
}

// 揺れる作業場の箱（3階ぶん）。鎖・縦穴・村は揺らさない
const BOX = { x: ROOM.x - 6, y: ROOM.y - 17, w: SHAFT_X - 26 - (ROOM.x - 6), h: SCREEN_H - (ROOM.y - 17) };

export function createLift(game, { getBase }) {
  let run = null;
  let hold = null;     // 巻き上げのあと、夜に地層が再生するまで見せておく1層目の絵
  let firstImg = null; // 1層目を掘り終えた絵（次の層へ下るときにとっておく）

  // ---- 次の層へ：from＝今の地層の絵、to＝次の層の地層の絵（呼ぶ前に土台は次の層に描き直しておく） ----
  function descend(from, to) {
    if (game.layer === 2) firstImg = from; // 1層目から下りるときの絵（夕方に戻る先）
    const t0 = performance.now();
    const s1 = t0 + T.lever;
    const s2 = s1 + T.down;
    run = {
      dir: 1, t0, s1, s2, end: s2 + T.land, from, to, fill: 2, fired: new Set(),
      cues: [
        [t0, () => sound.playLeverClunk()],
        [s1, () => sound.playElevatorChain(T.down / 1000)],
        [s2, () => sound.playElevatorStopThud()],
        [s2 + T.ding, () => sound.playElevatorDing()],
      ],
    };
  }

  // ---- 作業終了：startAt（performance.now の時刻）から巻き上げて、1層目の絵まで戻る ----
  function ascend(startAt, layersUp) {
    if (!firstImg || layersUp <= 0) { firstImg = null; return 0; }
    const from = cropStrata(getBase());
    const s2 = startAt + T.up;
    run = {
      dir: -1, t0: startAt, s1: startAt, s2, end: s2 + T.land, from, to: firstImg, fill: Math.min(6, 1 + layersUp), fired: new Set(),
      cues: [
        [startAt, () => sound.playElevatorChain(T.up / 1000)],
        [s2, () => sound.playElevatorStopThud()],
        [s2 + T.ding, () => sound.playElevatorDing()],
      ],
    };
    hold = firstImg;
    firstImg = null;
    return T.up + T.land;
  }

  function update(now) {
    if (!run) return;
    for (const [at, play] of run.cues) {
      if (run.fired.has(at) || now < at) continue;
      run.fired.add(at);
      if (now < at + 150) play(); // 飛ばしたときは鳴らさない
    }
    if (now >= run.end + 200) run = null;
  }

  // 0〜1：地層がどこまで流れたか
  const progress = (now) => (run ? glide((now - run.s1) / (run.s2 - run.s1)) : 1);
  const moving = (now) => run && now >= run.s1 && now < run.s2;

  // ---- 地層：前の絵 → 土 → 次の絵 と縦につないだ帯を流す ----
  function drawStrata(ctx, now) {
    update(now);
    if (!run) {
      if (hold) ctx.drawImage(hold, 0, STRATA_TOP);
      return;
    }
    if (now >= run.end) {
      if (run.dir < 0 && hold) ctx.drawImage(hold, 0, STRATA_TOP);
      return; // 下りたあとは土台がもう次の層
    }
    const panels = [run.from, ...Array.from({ length: run.fill }, () => backdrop()), run.to];
    const span = (panels.length - 1) * STRATA_H;
    const off = progress(now) * span;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, STRATA_TOP, LEFT_W, STRATA_H);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    panels.forEach((img, i) => {
      // 下るときは帯が上へ（次の絵は下から）、上るときは帯が下へ（戻る先の絵は上から）
      const y = Math.round(STRATA_TOP + run.dir * (i * STRATA_H - off));
      if (y > STRATA_TOP - STRATA_H && y < SCREEN_H) ctx.drawImage(img, 0, y);
    });
    // 速く流れているあいだは、少しぶれて見える
    const v = Math.sin(progress(now) * Math.PI);
    if (moving(now) && v > 0.3) {
      ctx.fillStyle = `rgba(10, 8, 16, ${0.18 * v})`;
      ctx.fillRect(0, STRATA_TOP, LEFT_W, STRATA_H);
    }
    ctx.restore();
  }
  let bd = null;
  let bdKey = '';
  function backdrop() {
    const key = JSON.stringify(game.mix);
    if (!bd || bdKey !== key) { bd = strataBackdrop(game); bdKey = key; }
    return bd;
  }

  // ---- 作業場の箱の揺れ：動いているあいだは細かくガタガタ、着いた瞬間に大きくガクン ----
  function shake(now) {
    if (!run || now < run.s1) return { x: 0, y: 0 };
    if (now < run.s2) return { x: Math.round(Math.sin(now * 0.055) * 1.4), y: Math.round(Math.cos(now * 0.072) * 1.8) };
    const u = (now - run.s2) / T.land;
    if (u >= 1) return { x: 0, y: 0 };
    const bounce = Math.sin(u * Math.PI * 2.5) * (1 - u) * 10;
    return { x: Math.round(Math.cos(u * Math.PI * 4) * (1 - u) * 2.6), y: Math.round(Math.abs(bounce) * (u < 0.35 ? 1 : 0.65)) };
  }

  // 揺れている作業場の箱を描き直し、鎖を送る
  function drawRoom(ctx, now) {
    if (!run || now < run.s1 || now >= run.end) return;
    const s = shake(now);
    if (s.x || s.y) {
      const base = getBase();
      ctx.drawImage(base, BOX.x, BOX.y, BOX.w, BOX.h, BOX.x + s.x, BOX.y + s.y, BOX.w, BOX.h);
    }
    drawChains(ctx, run.dir * progress(now) * 60, true);
  }

  // レバー：下るときは倒れて、着いたら戻る。歯車は鎖と一緒に回る（上るときは逆回り）
  function lever(now) {
    if (!run) return { down: 0, gear: 0 };
    let down = 0;
    if (run.dir > 0) {
      if (now < run.s1) down = ease(clamp01((now - run.t0) / T.lever));
      else if (now < run.s2) down = 1;
      else down = 1 - ease(clamp01((now - run.s2) / 160));
    }
    return { down, gear: run.dir * progress(now) * 9 };
  }

  return {
    descend, ascend, drawStrata, drawRoom, shake, lever,
    busy: (now = performance.now()) => !!run && now < run.end,
    // 鉱石のきらめき・部品の印などは、流れているあいだと、戻ってきた1層目の絵を見せているあいだは出さない
    strataAlpha: (now) => ((run && now < run.end) || hold ? 0 : 1),
    // 夜の演出：地層の再生の前に、見せていた1層目の絵を受け取る
    takeHold: () => { const h = hold; hold = null; return h; },
    // 夜の演出を飛ばしたとき：巻き上げも終わった姿へ
    skip: (now) => { if (run) { run.fired = new Set(run.cues.map((c) => c[0])); run.end = Math.min(run.end, now); run.s2 = Math.min(run.s2, now); run.s1 = Math.min(run.s1, now - 1); } },
    forgetFirst: () => { firstImg = null; },
  };
}
