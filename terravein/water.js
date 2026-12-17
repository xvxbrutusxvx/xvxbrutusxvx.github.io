// 水の入ったガラス槽（昼のタンクと作業場のタンクで共通）。
// 色は下から層になって溜まる。丸い胴に見えるよう左右の端を暗く・真ん中を明るく、
// 水面はゆっくり波打ち、層の境目は少しにじみ、小さな泡がときどき上がる。
// 粗いドット（DOT px 単位の四角）で描く。

const cache = new Map();
function rgbOf(hex) {
  let v = cache.get(hex);
  if (!v) {
    const h = hex.replace('#', '');
    const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    v = [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
    cache.set(hex, v);
  }
  return v;
}
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const css = (c, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);

// 丸い胴の明るさ：u は 0（左端）〜1（右端）。-1（暗い）〜+1（明るい）
function bodyLight(u) {
  const edge = Math.abs(u - 0.5) * 2; // 0 中央 〜 1 端
  let l = 0.3 - edge * edge * 1.35;   // 端ほど暗い
  if (u > 0.7 && u < 0.84) l += 0.6;  // 右寄りの映り込み（12/14：月の光は右上から）
  return Math.max(-1, Math.min(1, l));
}
function shadeOf(p, l) {
  const base = rgbOf(p.base);
  return l >= 0 ? mix(base, rgbOf(p.light), l * 0.7) : mix(base, rgbOf(p.dark), -l);
}

/**
 * @param layers [{ pig: {base, light, dark}, v, flash }] 下から順
 * @param level 0〜1：内側の高さに対する水の高さ
 * @param opts.dot ドットの大きさ, opts.seed 槽ごとのずらし, opts.wave 波の大きさ(px), opts.flash 点滅の明るさ 0〜1
 */
export function drawWater(ctx, x, y, w, h, layers, level, now, { dot = 2, seed = 0, wave = 2, flash = 0 } = {}) {
  const total = layers.reduce((s, l) => s + l.v, 0);
  const H = Math.max(0, Math.min(1, level)) * h;
  if (total <= 0 || H < dot) return;
  const nCol = Math.floor(w / dot);
  const bottom = y + h;
  // 層の境目の高さ（下から）
  const bounds = [];
  let acc = 0;
  for (const l of layers) { acc += l.v; bounds.push((acc / total) * H); }
  const t = now * 0.001;
  for (let i = 0; i < nCol; i++) {
    const cx = x + i * dot;
    const u = (i + 0.5) / nCol;
    const L = bodyLight(u);
    // 水面のゆれ（2つの波を重ねる）
    const surf = H + Math.sin(t * 1.7 + i * 0.35 + seed) * wave * 0.6 + Math.sin(t * 2.9 - i * 0.21 + seed * 2) * wave * 0.4;
    let y0 = bottom; // 下から積む
    layers.forEach((l, j) => {
      if (l.v <= 0) return;
      // 境目は少し揺れてにじむ
      const top = j === layers.length - 1 ? surf : bounds[j] + Math.sin(t * 0.9 + i * 0.09 + j * 2 + seed) * dot * 0.8;
      const yTop = Math.round((bottom - Math.max(0, top)) / dot) * dot;
      if (yTop >= y0) return;
      let c = shadeOf(l.pig, L);
      if (l.flash) c = mix(c, [255, 255, 255], flash * 0.45);
      ctx.fillStyle = css(c);
      ctx.fillRect(cx, yTop, dot, y0 - yTop);
      // 下の層との境目：1ドットぶん色を混ぜる
      if (j > 0 && y0 < bottom) {
        const prev = layers.slice(0, j).reverse().find((p) => p.v > 0);
        if (prev) {
          ctx.fillStyle = css(mix(c, shadeOf(prev.pig, L), 0.5));
          ctx.fillRect(cx, y0 - dot, dot, dot);
        }
      }
      y0 = yTop;
    });
    // 水面：斜め上から見た面（明るい2ドット）。底は少し暗い（深さ）
    if (y0 < bottom) {
      const topL = layers.slice().reverse().find((p) => p.v > 0);
      const lit = mix(rgbOf(topL.pig.light), [255, 255, 255], 0.3 + Math.max(0, L) * 0.3);
      ctx.fillStyle = css(lit, 0.95);
      ctx.fillRect(cx, y0, dot, dot);
      if (bottom - y0 > dot * 3) {
        ctx.fillStyle = css(mix(shadeOf(topL.pig, L), rgbOf(topL.pig.light), 0.55));
        ctx.fillRect(cx, y0 + dot, dot, dot);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(cx, bottom - dot * 2, dot, dot * 2);
    }
  }
  // 泡：ゆっくり上がって、水面で消える
  const nB = Math.max(2, Math.round(w / 18));
  for (let b = 0; b < nB; b++) {
    const r = hash01(seed * 31 + b * 7.3);
    const speed = 0.12 + r * 0.18;
    const cyc = (t * speed + r * 5) % 1;
    const bx = x + dot * Math.floor(((r * 0.8 + 0.1) * w + Math.sin(t * 2 + b) * 2) / dot);
    const by = bottom - dot - cyc * (H - dot * 2);
    if (by < bottom - H + dot) continue;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * (1 - cyc)})`;
    const s = r > 0.6 ? dot * 2 : dot;
    ctx.fillRect(bx, Math.round(by / dot) * dot, s, s);
  }
}

/**
 * ガラス槽の器（後ろの暗いガラス → 水 → 前の映り込み・金具）
 * drawWater は back と front のあいだに呼ぶ。
 */
export function drawVatBack(ctx, x, y, w, h, { dot = 2 } = {}) {
  ctx.fillStyle = '#141a28';
  ctx.fillRect(x, y, w, h);
  // 奥の壁：真ん中ほど少し明るい（丸い筒の内側）
  const n = Math.floor(w / dot);
  for (let i = 0; i < n; i++) {
    const l = bodyLight((i + 0.5) / n);
    ctx.fillStyle = `rgba(150,180,220,${0.05 + Math.max(0, l) * 0.1})`;
    ctx.fillRect(x + i * dot, y, dot, h);
  }
}

export function drawVatFront(ctx, x, y, w, h, { dot = 2, band = 6 } = {}) {
  // ガラスの映り込み：右寄りの縦の光と、左端の細い光（12/14：月の光は右上から）
  const rx0 = x + w - Math.round(w * 0.2 / dot) * dot - dot * (w > 80 ? 3 : 1);
  ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.fillRect(rx0, y + band, dot * (w > 80 ? 3 : 1), h - band * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(rx0 - dot * 2, y + band, dot, h - band * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + dot, y + band, dot, h - band * 2);
  // ふち：左右の暗い線
  ctx.fillStyle = 'rgba(6,8,16,0.7)';
  ctx.fillRect(x - dot, y, dot, h);
  ctx.fillRect(x + w, y, dot, h);
  // 上下の金具の帯（丸みのある明暗）と鋲
  for (const by of [y - band + dot, y + h - dot]) {
    const n = Math.floor((w + dot * 4) / dot);
    for (let i = 0; i < n; i++) {
      const l = bodyLight((i + 0.5) / n);
      const c = mix([71, 79, 99], l >= 0 ? [190, 202, 222] : [30, 34, 46], Math.abs(l) * 0.8);
      ctx.fillStyle = css(c);
      ctx.fillRect(x - dot * 2 + i * dot, by, dot, band);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x - dot * 2, by, w + dot * 4, dot);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x - dot * 2, by + band - dot, w + dot * 4, dot);
    const step = w > 80 ? 28 : w;
    for (let rx = x + 6; rx < x + w - 4; rx += step) {
      ctx.fillStyle = '#2a2f3c';
      ctx.fillRect(rx, by + Math.round(band / 2) - dot, dot * 2, dot * 2);
      ctx.fillStyle = '#c8d2e4';
      ctx.fillRect(rx, by + Math.round(band / 2) - dot, dot, dot);
    }
  }
}

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
