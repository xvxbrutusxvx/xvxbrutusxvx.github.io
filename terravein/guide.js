// 1日目の案内（R8。12/17 ユーザー）：場面ごとに、邪魔にならないところへ、話し手のセリフとして説明を出す。
//   採掘師：掘り方 → 層を下る（最後の層を掘りきると、自動で作業場へ移る）
//   加工機の職人：パーツの説明 → よければ雨を降らせる
//   村人：シャワー口に入れたところで演出を一旦止めて、シャワーが大地と地層に何をするか → 寝静まったら朝の鐘
//   採掘師：2日目の朝にひとこと（これで一巡り）
// 案内を見終えるか「案内を消す」を押すと、このブラウザでは二度と出ない（localStorage）。
// ?guide=1 でいつでも出す、?guide=0 で出さない。
// 文字はすべて光るドット文字。枠は昼の画面と同じ澄んだ枠（.glass）。セリフの中の『』は看板やボタンの名前。

import { dotImg } from './dottext.js';
import { figure } from './figure.js';
import { drawMinerSprite, drawVillagerSprite } from './src/sprites.js';
import { HELMET, SUIT } from './miners.js';

const DONE_KEY = 'terravein-guide-done';
const FACE = { dx: 2, dy: 8 }; // 顔の絵の位置の微調整

// 話し手。絵は旧の人の絵（夜の演出と同じ描き方）
const WHO = {
  miner: {
    name: '採掘師', color: '#f3ca72',
    paint: (ctx) => figure(ctx, 42, 46, (c) => drawMinerSprite(c, 42, 46, { helmetColor: HELMET[0], suitColor: SUIT[0], scale: 4 }), { dot: 4 }),
  },
  smith: {
    name: '加工機の職人', color: '#f2b880',
    paint: (ctx) => figure(ctx, 42, 48, (c) => drawVillagerSprite(c, 42, 48, { shirtColor: '#b0743e', hairColor: '#3d3040', scale: 4 }), { dot: 4 }),
  },
  villager: {
    name: '村人', color: '#9fd38a',
    paint: (ctx) => figure(ctx, 42, 48, (c) => drawVillagerSprite(c, 42, 48, { shirtColor: '#82c8eb', hairColor: '#593b2e', scale: 4 }), { dot: 4 }),
  },
};

// 枠を置く場所（1600×900 の画面の座標）。
//   top：パイプ盤面の上（掘っている間は使わない場所）／low：地層の上（作業場の間は掘らない）／village：シャワーの下の右（夜。住人の近く）
const POS = {
  top: { left: 200, top: 132, width: 770 },
  low: { left: 200, top: 560, width: 770 },
  village: { left: 400, top: 438, width: 770 }, // 夜：シャワーの管のすぐ下の右寄せ（住人とシャワー口の近く。12/17 ユーザー）
};

// 場面：when で出て、until で消える。lines は「つぎへ」で進む。最後のセリフは until を待つ（ok があればボタンで閉じる）
// focus：そのセリフの間、光らせる画面の部品（CSS の選び方）
function scenes(game, startDay) {
  return [
    {
      id: 'dig', who: 'miner', pos: 'top',
      when: (s) => s.phase === 'dig' && !s.night && s.layer === 1,
      until: (s) => s.chargesLeft === 0 || s.phase !== 'dig',
      lines: [
        { t: ['おはよう！ 採掘師だ。', 'この地層から色の鉱石を掘り出して、雨のもとを集めるぞ。'] },
        { t: ['地層にカーソルを合わせると、砕ける範囲が光る。', '同じ色でつながった鉱石は、まとめて連鎖して砕けるんだ。'] },
        { t: ['砕けた鉱石は、その列の上のタンクに入る。', '光る印は部品やレリック。隣の鉱石を砕くと一緒に手に入るぞ。'], focus: '#d-tanks' },
        { t: ['クリックで掘る。', '右上の「手数」がなくなるまで、掘ってみよう！'], focus: '.charges' },
      ],
    },
    {
      id: 'descend', who: 'miner', pos: 'top',
      when: (s) => s.phase === 'dig' && !s.night && s.chargesLeft === 0 && !s.last,
      until: (s) => s.chargesLeft > 0 || s.phase !== 'dig',
      lines: [
        { t: ['手数を使い切った。看板『次の層 ▼』を押すと、一つ下の層へ下りる。', `今日は${game.layers}層まで。最後の層を掘りきったら、作業場へ移るぞ。`], focus: '#d-sign' },
      ],
    },
    {
      id: 'workshop', who: 'smith', pos: 'low',
      when: (s) => s.phase === 'workshop' && !s.night,
      until: (s) => s.phase !== 'workshop' || s.night,
      lines: [
        { t: ['おつかれさん、今日の採掘はおしまい。ここからは加工機の職人の出番だ。', 'タンクの鉱石は今夜、雨になって真上の区画に降るんだ。'], focus: '#d-tanks' },
        { t: ['区画にはそれぞれ願う色がある。雨の色はタンクで多い色。', '2色が同じくらいなら混ざって、赤＋黄で橙、青＋黄で緑、赤＋青で紫だ。'], focus: '#d-plots' },
        { t: ['そこでパイプの部品だ。右の欄から選んで、タンクの上の盤面に置く。', '曲がり管なら、流れを隣の列へ移して合流させ、色を混ぜられる。'], focus: '#d-parts' },
        { t: ['右クリックかRで左右反転、置いた部品はクリックで持ち上げ。', '部品にはコストがあって、今夜の上限までしか置けない。'], focus: '#d-parts' },
        { t: ['盤面の上の「降る雨」に、区画へ降る雨の色と量が出る。', 'これでよければ、看板『雨を降らせる ☂』を押そう！'], focus: '#d-sign' },
      ],
    },
    {
      id: 'shower', who: 'villager', pos: 'village',
      when: (s) => s.nightState === 'held',
      until: (s) => s.nightState !== 'held',
      ok: 'つづきを見る ▶',
      onClose: (env) => env.night.release(),
      lines: [
        { t: ['雨のもとを、みんなでシャワー口へ入れたよ。', 'ここから管を通って、5つのシャワーから雨が降るんだ。'] },
        { t: ['雨が区画の願う色なら、区画が育つ。', '育てきると、その景色のかけらが大地にはまるよ。'] },
        { t: ['雨は下の地層にもしみこむ。その列の地層は、雨の色の割合へ寄って', '明日の朝によみがえる。今夜の雨が、明日掘る鉱石を決めるんだ。'] },
      ],
    },
    {
      id: 'bell', who: 'villager', pos: 'village',
      when: (s) => s.nightState === 'ended',
      until: (s) => s.nightState !== 'ended',
      lines: [
        { t: ['みんな寝静まったね。', '画面をクリックして朝の鐘を鳴らすと、次の朝が始まるよ。'] },
      ],
    },
    {
      id: 'end', who: 'miner', pos: 'top',
      when: (s) => s.phase === 'dig' && !s.night && s.day > startDay(),
      until: () => false,
      ok: 'さあ、掘ろう ▶',
      lines: [
        { t: ['これで一日がひとめぐり。掘って、つないで、雨を降らせる。', '大地の景色を全部そろえるまで、何日かかるかな？'] },
      ],
    },
  ];
}

export function createGuide(game, { frame, night, title, params }) {
  const p = params.get('guide');
  let on = p === '1' || (p !== '0' && !localStorage.getItem(DONE_KEY) && game.day === 1);
  let startDay = game.day; // 案内を始めた日（その翌朝にしめくくりのひとこと）
  const list = scenes(game, () => startDay);
  const done = new Set();
  let cur = null; // { sc, i }
  let focused = null;

  // ---- 枠 ----
  const box = document.createElement('div');
  box.id = 'guide';
  box.className = 'glass';
  box.hidden = true;
  box.innerHTML = `<canvas class="g-face" width="84" height="76"></canvas>
    <div class="g-body"><div class="g-name"></div><div class="g-text"></div>
    <div class="g-btns"><button class="dbtn g-skip"></button><button class="dbtn g-next"></button></div></div>`;
  frame.appendChild(box);
  const face = box.querySelector('.g-face');
  const nameEl = box.querySelector('.g-name');
  const textEl = box.querySelector('.g-text');
  const nextBtn = box.querySelector('.g-next');
  const skipBtn = box.querySelector('.g-skip');
  skipBtn.innerHTML = dotImg('案内を消す', { px: 9, dot: 2, color: '#b5a68f', glow: 0, fine: true });
  skipBtn.title = 'このあとの案内を出さない（このブラウザでは次から出ません）';

  const T = (t, o = {}) => dotImg(t, { px: 11, dot: 2, glow: 0.35, fine: true, ...o });

  function setFocus(sel) {
    const el = sel ? frame.querySelector(sel) : null;
    if (el === focused) return;
    focused?.classList.remove('guide-focus');
    focused = el;
    focused?.classList.add('guide-focus');
  }

  function show() {
    if (!cur) { box.hidden = true; setFocus(null); return; }
    const { sc, i } = cur;
    const w = WHO[sc.who];
    const pos = POS[sc.pos];
    Object.assign(box.style, { left: `${pos.left}px`, top: `${pos.top}px`, width: `${pos.width}px` });
    const g = face.getContext('2d');
    g.clearRect(0, 0, face.width, face.height);
    g.imageSmoothingEnabled = false;
    // 別の絵に描いてから、胸から上を2倍に（顔が見える大きさに）
    const src = document.createElement('canvas');
    src.width = face.width;
    src.height = face.height;
    w.paint(src.getContext('2d'));
    g.drawImage(src, -30 + FACE.dx, -44 + FACE.dy, src.width * 2, src.height * 2);
    nameEl.innerHTML = T(w.name, { color: w.color, glow: 0.5 });
    const line = sc.lines[i];
    textEl.innerHTML = line.t.map((l) => `<div>${T(l, { color: '#f3e2bd' })}</div>`).join('');
    const last = i === sc.lines.length - 1;
    const label = !last ? 'つぎへ ▶' : sc.ok ?? null;
    nextBtn.hidden = !label;
    if (label) nextBtn.innerHTML = T(label, { color: '#fff0a0', glow: 0.6 });
    setFocus(line.focus);
    box.hidden = false;
    box.classList.remove('g-in');
    void box.offsetWidth; // 出るたびにふわっと
    box.classList.add('g-in');
  }

  function close() {
    if (!cur) return;
    done.add(cur.sc.id);
    cur.sc.onClose?.({ night });
    cur = null;
    if (done.has('end')) finish();
    show();
  }

  function finish() {
    on = false;
    localStorage.setItem(DONE_KEY, '1');
    night.setHold(false);
    cur = null;
    show();
  }

  nextBtn.addEventListener('click', () => {
    if (!cur) return;
    if (cur.i < cur.sc.lines.length - 1) { cur.i++; show(); return; }
    close();
  });
  skipBtn.addEventListener('click', finish);

  // 毎フレーム（main.js）：今の状態を見て、場面を出す・消す
  function update(now) {
    if (!on) return;
    night.setHold(!done.has('shower'));
    if (title.active()) { if (!box.hidden) box.hidden = true; return; }
    const nightState = night.state(now);
    const s = {
      phase: game.phase, day: game.day, layer: game.layer, chargesLeft: game.chargesLeft,
      last: game.isLastLayer(), night: game.phase === 'night' || night.active(), nightState,
    };
    if (cur && cur.sc.until(s)) close();
    if (!cur) {
      const sc = list.find((q) => !done.has(q.id) && q.when(s));
      if (sc) {
        // 前の場面がとばされたら（同じ日の流れを先に進めた）、それより前の場面は済んだことにする
        for (const q of list) { if (q === sc) break; done.add(q.id); }
        cur = { sc, i: 0 };
        show();
      }
    } else if (box.hidden) show();
  }

  // 設定の「案内をもう一度見る」：今の場面から始め直す
  function restart() {
    localStorage.removeItem(DONE_KEY);
    done.clear();
    cur = null;
    startDay = game.day;
    on = true;
    show();
  }

  return { update, restart, active: () => on };
}
