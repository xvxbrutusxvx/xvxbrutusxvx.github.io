// タイトル画面（12/17 公開準備）。夜の景色の上にロゴを浮かべ、「はじめる」で昼の画面へ。
// ロゴは鉱石の文字（12/17 ユーザー：案B に決定）。TERRA は地層の土（苔と草が生え、芽が揺れる）、VEIN は地層に埋まった宝石。
// ?title=0 でタイトルを飛ばす（開発用）。描画はすべてここ。ゲームの中身には触らない。

import { COLORS as OLD, STRATA_LAYERS } from './src/palette.js';
import { dotText, dotImg } from './dottext.js';
import { sfxUnlock, sfxDawn } from './sfx.js';

// ---- 手作りのドット字（8×10。I だけ細い）。2ドットの太さで、鉱石の陰影が入るように ----
const GLYPHS = {
  T: ['11111111', '11111111', '...11...', '...11...', '...11...', '...11...', '...11...', '...11...', '...11...', '...11...'],
  E: ['11111111', '11111111', '11......', '11......', '111111..', '111111..', '11......', '11......', '11111111', '11111111'],
  R: ['1111111.', '11111111', '11....11', '11....11', '11111111', '1111111.', '11..111.', '11...111', '11....11', '11....11'],
  A: ['...11...', '..1111..', '.111111.', '111..111', '11....11', '11....11', '11111111', '11111111', '11....11', '11....11'],
  V: ['11....11', '11....11', '11....11', '11....11', '111..111', '.11..11.', '.111111.', '..1111..', '..1111..', '...11...'],
  I: ['111111', '111111', '..11..', '..11..', '..11..', '..11..', '..11..', '..11..', '111111', '111111'],
  N: ['11....11', '111...11', '1111..11', '11111.11', '11.11111', '11..1111', '11...111', '11....11', '11....11', '11....11'],
};
const WORD = 'TERRAVEIN';
const GAP = 2; // 字と字のあいだ（ドット）
const GH = 10;

// 文字列をひとつの格子に（cell[y][x] = 何文字目か、なければ -1）
function layout(word) {
  const cols = [];
  const starts = [];
  [...word].forEach((ch, i) => {
    const g = GLYPHS[ch];
    if (i > 0) for (let k = 0; k < GAP; k++) cols.push(new Array(GH).fill(-1));
    starts.push(cols.length);
    for (let x = 0; x < g[0].length; x++) cols.push(g.map((row) => (row[x] === '1' ? i : -1)));
  });
  return { w: cols.length, h: GH, starts, at: (x, y) => (x < 0 || y < 0 || x >= cols.length || y >= GH ? -1 : cols[x][y]) };
}
const GRID = layout(WORD);

const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const EDGE = 'rgba(12,9,20,0.92)';

// ---- ロゴ：鉱石の文字。TERRA は地層の土と石、VEIN は地層に埋まった宝石 ----
const STONE = (() => {
  const l = STRATA_LAYERS[1];
  return { X: rgbOf(l.dark).map((v) => Math.round(v * 0.6)), D: rgbOf(l.dark), B: rgbOf(l.base), L: rgbOf(l.light), W: rgbOf(l.pebble) };
})();
const GEM_ORDER = ['red', 'yellow', 'blue', 'green'];
const gemPal = (k) => {
  const c = OLD[k];
  const D = rgbOf(c.dark);
  return { X: mix(D, [14, 8, 22], 0.5), D, B: rgbOf(c.base), L: rgbOf(c.light), W: [255, 255, 255], glow: rgbOf(c.glow || c.base) };
};
const MOSS = { d: rgbOf('#2f5a2a'), g: rgbOf('#4f8a3a'), l: rgbOf('#8fcb5a'), w: rgbOf('#d4f29a'), s: rgbOf('#6f9c3c') };
// 芽と草の形（1マス＝ロゴのドットの半分）。下の行が土に接する。. は透明
const SPROUTS = {
  big: ['....ll.', 'gg..lwl', 'dgg.gl.', '.dgs...', '...s...', '...s...'],
  small: ['g...l', 'gg.ll', '.gsl.', '..s..'],
  tuft: ['.l..l.', 'gl.gl.', 'dggggl'],
};
// どの文字のどこに生やすか（文字の左からのドット位置。sway：揺れの位相）
const GROWTH = [
  { letter: 0, col: 1.5, kind: 'big', sway: 0 },
  { letter: 0, col: 6, kind: 'tuft', sway: 1.3 },
  { letter: 1, col: 6.5, kind: 'small', sway: 2.1 },
  { letter: 2, col: 2, kind: 'tuft', sway: 0.7 },
  { letter: 3, col: 4, kind: 'small', sway: 2.8 },
  { letter: 4, col: 4, kind: 'big', sway: 1.9 },
];
function letterPal(i) {
  return i < 5 ? STONE : gemPal(GEM_ORDER[i - 5]);
}
function paintB(dot) {
  const pad = 3;
  const W = (GRID.w + pad * 2) * dot;
  const H = (GRID.h + pad * 2) * dot;
  const full = document.createElement('canvas');
  const glow = document.createElement('canvas');
  full.width = glow.width = W;
  full.height = glow.height = H;
  const f = full.getContext('2d');
  const g = glow.getContext('2d');
  const id = (x, y) => GRID.at(x, y);
  // 外側：暗いふち＋左下に落ちる影（光は右上から）
  f.fillStyle = 'rgba(8,6,14,0.55)';
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) if (id(x, y) >= 0) f.fillRect((x + pad - 1) * dot, (y + pad + 1) * dot, dot, dot);
  f.fillStyle = EDGE;
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
    if (id(x, y) < 0) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (Math.abs(dx) + Math.abs(dy) < 2) f.fillRect((x + pad + dx) * dot, (y + pad + dy) * dot, dot, dot);
  }
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
    const i = id(x, y);
    if (i < 0) continue;
    const p = letterPal(i);
    const same = (dx, dy) => id(x + dx, y + dy) === i;
    // 面の向き：右上が開いていれば光、左下が開いていれば陰。ごつごつに見えるよう、ところどころ段を入れる
    const lit = !same(0, -1) || !same(1, 0);
    const shadow = !same(0, 1) || !same(-1, 0);
    const n = ((x * 73856093) ^ (y * 19349663) ^ (i * 83492791)) >>> 0;
    const r = (n % 1000) / 1000;
    let c;
    if (lit && shadow) c = p.B;
    else if (lit) c = !same(0, -1) && !same(1, 0) ? p.W : p.L;
    else if (shadow) c = !same(0, 1) && !same(-1, 0) ? p.X : p.D;
    else c = r < 0.22 ? p.L : r > 0.82 ? p.D : p.B;
    f.fillStyle = css(c);
    f.fillRect((x + pad) * dot, (y + pad) * dot, dot, dot);
    // 石の文字には小石のつぶ、宝石の文字には面の筋
    if (i < 5 && r > 0.9) {
      f.fillStyle = css(STONE.W);
      f.fillRect((x + pad) * dot + 2, (y + pad) * dot + 2, Math.max(2, dot / 3), Math.max(2, dot / 3));
    }
    if (i >= 5) {
      g.fillStyle = css(p.glow);
      g.fillRect((x + pad) * dot, (y + pad) * dot, dot, dot);
    }
  }
  // 苔と草（TERRA の上の面）。ところどころ途切れさせて、土から生えている感じに
  const u = dot / 2;
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
    const i = id(x, y);
    if (i < 0 || i >= 5 || id(x, y - 1) === i) continue;
    const n = ((x * 2654435761) ^ (y * 40503) ^ (i * 97)) >>> 0;
    if (n % 10 < 3) continue;
    const px = (x + pad) * dot;
    const py = (y + pad) * dot;
    f.fillStyle = css(MOSS.g);
    f.fillRect(px, py, dot, u);
    f.fillStyle = css(MOSS.l);
    f.fillRect(px + u, py, u, Math.max(2, u / 2)); // 右上から光
    f.fillStyle = css(MOSS.d);
    f.fillRect(px, py + u, dot, 2);
    // 垂れた草
    if (n % 7 < 3) {
      f.fillStyle = css(MOSS.g);
      f.fillRect(px + (n % 2 ? u : 0), py + u, 2, u);
    }
  }
  // きらめく点の候補（宝石の文字の、光の当たる側）
  const sparks = [];
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
    const i = id(x, y);
    if (i >= 5 && (id(x, y - 1) !== i || id(x + 1, y) !== i)) sparks.push([(x + pad) * dot + dot / 2, (y + pad) * dot + dot / 2]);
  }
  return { full, glow, w: W, h: H, pad, sparks };
}

// save：途中保存の { day }（なければ null）。onNew：保存を消してはじめから。onHelp・onSettings：遊び方・設定を開く
export function createTitle({ frame, params, onStart, save = null, onNew, onHelp, onSettings }) {
  let active = params.get('title') !== '0';
  let leaving = 0; // 「はじめる」を押した時刻（フェードアウト）
  const DOT = 8;
  const L = paintB(DOT);

  // ---- HTML の部分（ボタン・ブランド表記・見比べの切り替え） ----
  const root = document.createElement('div');
  root.id = 'title';
  root.innerHTML = `
    <div id="t-menu">
      <button id="t-start" class="tbtn"></button>
      ${save ? '<button id="t-new" class="tbtn t-sub"></button>' : ''}
      <div class="t-row"><button id="t-help" class="tbtn t-small"></button><button id="t-settings" class="tbtn t-small"></button></div>
    </div>
    <div id="t-brand">
      <img src="./brand/iristopia-icon.png" alt="" class="t-icon">
      <img src="./brand/iristopia-word-white.png" alt="iristopia" class="t-word">
      <span class="t-copy">© 2026</span>
    </div>`;
  frame.appendChild(root);
  const btn = root.querySelector('#t-start');
  btn.innerHTML = dotImgSafe(save ? `つづきから　${save.day}日目` : 'はじめる');
  root.querySelector('#t-help').innerHTML = dotImg('遊び方', { px: 11, dot: 2, color: '#f3e2bd', glow: 0.45, fine: true });
  root.querySelector('#t-settings').innerHTML = dotImg('設定', { px: 11, dot: 2, color: '#f3e2bd', glow: 0.45, fine: true });
  root.querySelector('#t-help').addEventListener('click', () => onHelp?.());
  root.querySelector('#t-settings').addEventListener('click', () => onSettings?.());
  const newBtn = root.querySelector('#t-new');
  let confirmNew = false;
  const newLabel = () => {
    newBtn.innerHTML = confirmNew
      ? dotImg('もう一度押すと、保存を消して1日目から', { px: 11, dot: 2, color: '#ff9a7a', glow: 0.45, fine: true })
      : dotImg('はじめから', { px: 12, dot: 2, color: '#f3e2bd', glow: 0.5, fine: true });
  };
  if (newBtn) {
    newLabel();
    newBtn.addEventListener('click', () => {
      if (leaving) return;
      if (!confirmNew) { confirmNew = true; newLabel(); return; }
      onNew?.();
    });
  }
  btn.addEventListener('click', () => start());
  function start() {
    if (leaving || !active) return;
    sfxUnlock();
    sfxDawn();
    leaving = performance.now();
    root.classList.add('leaving');
    setTimeout(() => {
      active = false;
      root.remove();
      document.body.classList.remove('title-mode');
      onStart?.();
    }, 700);
  }
  if (active) document.body.classList.add('title-mode');
  else root.remove();

  function draw(ctx, now) {
    if (!active) return;
    const fade = leaving ? Math.max(0, 1 - (now - leaving) / 700) : Math.min(1, now / 900);
    if (fade <= 0) return;
    // 景色を少し沈めて、ロゴを浮かせる
    ctx.save();
    ctx.globalAlpha = fade;
    const v = ctx.createLinearGradient(0, 0, 0, 900);
    v.addColorStop(0, 'rgba(6,8,22,0.25)');
    v.addColorStop(0.45, 'rgba(6,8,22,0.55)');
    v.addColorStop(1, 'rgba(6,8,22,0.8)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 1600, 900);

    const x = Math.round(800 - L.w / 2);
    const y = Math.round(330 - L.h / 2 + Math.sin(now * 0.0012) * 3);
    ctx.imageSmoothingEnabled = false;
    // 光のにじみ（加算）
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.8 + 0.2 * Math.sin(now * 0.002);
    ctx.globalAlpha = fade * 0.6 * pulse;
    ctx.filter = `blur(${DOT * 2}px)`;
    ctx.drawImage(L.glow, x, y);
    ctx.globalAlpha = fade * 0.3;
    ctx.filter = `blur(${DOT * 6}px)`;
    ctx.drawImage(L.glow, x, y);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = fade;
    ctx.drawImage(L.full, x, y);
    drawGrowth(ctx, x, y, now, fade);
    // 宝石のきらめき
    {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      L.sparks.forEach(([sx, sy], k) => {
        const ph = (now * 0.0009 + k * 0.618) % 1;
        if (ph > 0.12) return;
        const a = Math.sin((ph / 0.12) * Math.PI) * fade;
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        const px = x + sx;
        const py = y + sy;
        ctx.fillRect(px - 1, py - 7, 3, 15);
        ctx.fillRect(px - 7, py - 1, 15, 3);
        ctx.fillRect(px - 2, py - 2, 5, 5);
      });
      ctx.restore();
    }
    // 副題
    ctx.globalAlpha = fade;
    dotText(ctx, '恵みの雨', 800, y + L.h + 34, { px: 15, dot: 2, color: '#d8ecff', glow: 0.7, alpha: fade });
    ctx.restore();
  }

  // 芽と草：根もとは動かさず、上のほうだけ風でゆれる（1マスずつ、ドット絵らしく段で）
  function drawGrowth(ctx, x0, y0, now, fade) {
    const u = DOT / 2;
    const pal = { d: MOSS.d, g: MOSS.g, l: MOSS.l, w: MOSS.w, s: MOSS.s };
    ctx.save();
    ctx.globalAlpha = fade;
    for (const gr of GROWTH) {
      const sp = SPROUTS[gr.kind];
      const w = sp[0].length;
      const baseX = x0 + (L.pad + GRID.starts[gr.letter] + gr.col) * DOT - (w * u) / 2;
      const baseY = y0 + L.pad * DOT + 2; // 字の上の面に少し埋める
      const sway = Math.round(Math.sin(now * 0.0016 + gr.sway) * 1.2);
      const pix = [];
      sp.forEach((row, r) => {
        const fromTop = r;
        const dx = r < sp.length - 2 && fromTop < 3 ? sway : 0;
        [...row].forEach((ch, c) => { if (ch !== '.') pix.push([baseX + (c + dx) * u, baseY - (sp.length - r) * u, pal[ch]]); });
      });
      ctx.fillStyle = EDGE;
      for (const [px, py] of pix) ctx.fillRect(px - 2, py - 2, u + 4, u + 4);
      for (const [px, py, c] of pix) { ctx.fillStyle = css(c); ctx.fillRect(px, py, u, u); }
    }
    ctx.restore();
  }

  return { active: () => active, draw, start };
}

function dotImgSafe(text) {
  return dotImg(text, { px: 13, dot: 2, color: '#fff1cf', glow: 0.6, fine: true });
}
