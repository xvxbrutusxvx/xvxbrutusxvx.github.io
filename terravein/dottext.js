// ドット調の文字（12/11 ユーザー：木札は浮くので、背景と同じ粗いドットの光る文字に）。
// 数字は 3×5 の手作りの字、日本語はいったん小さく描いてから角ばった点に置き換えて拡大する。
// 1ドット分の暗いふちを付けて読みやすくし、光は加算でにじませる。

const DIGITS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
  '+': ['000', '010', '111', '010', '000'],
  '%': ['101', '001', '010', '100', '101'],
  '/': ['001', '001', '010', '100', '100'],
  ' ': ['000', '000', '000', '000', '000'],
  '×': ['000', '101', '010', '101', '000'],
};
const isDigits = (s) => [...s].every((ch) => DIGITS[ch]);

// 文字の形（true/false の格子）
const MASKS = new Map();
function maskOf(text, px, weight = 'bold') {
  const key = `${px}|${weight}|${text}`;
  if (MASKS.has(key)) return MASKS.get(key);
  let m;
  if (isDigits(text)) {
    const w = text.length * 4 - 1;
    m = { w, h: 5, on: Array.from({ length: 5 }, () => new Array(w).fill(false)) };
    [...text].forEach((ch, i) => DIGITS[ch].forEach((row, y) => [...row].forEach((v, x) => { if (v === '1') m.on[y][i * 4 + x] = true; })));
  } else {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const font = `${weight} ${px}px "Yu Gothic UI", "Meiryo", "Hiragino Kaku Gothic ProN", sans-serif`;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 2;
    const h = px + 4;
    c.width = w;
    c.height = h;
    g.font = font;
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(text, 1, h / 2 + 1);
    const d = g.getImageData(0, 0, w, h).data;
    m = { w, h, on: Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => d[(y * w + x) * 4 + 3] > 110)) };
  }
  MASKS.set(key, m);
  return m;
}

// 拡大した絵（ふち付き）と、光らせる用（色だけ）
const SPRITES = new Map();
function spriteOf(text, { px = 11, dot = 2, color = '#fff1cf', edge = 'rgba(14,10,20,0.9)', weight = 'bold' }) {
  const key = `${text}|${px}|${dot}|${color}|${edge}|${weight}`;
  if (SPRITES.has(key)) return SPRITES.get(key);
  const m = maskOf(text, px, weight);
  const pad = 2;
  const W = (m.w + pad * 2) * dot;
  const H = (m.h + pad * 2) * dot;
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const full = make();
  const glow = make();
  const f = full.getContext('2d');
  const g = glow.getContext('2d');
  f.fillStyle = edge;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!m.on[y][x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) f.fillRect((x + pad + dx) * dot, (y + pad + dy) * dot, dot, dot);
  }
  f.fillStyle = color;
  g.fillStyle = color;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!m.on[y][x]) continue;
    f.fillRect((x + pad) * dot, (y + pad) * dot, dot, dot);
    g.fillRect((x + pad) * dot, (y + pad) * dot, dot, dot);
  }
  // 上の段を少し明るく（光が上から当たる）
  f.globalCompositeOperation = 'source-atop';
  f.fillStyle = 'rgba(255,255,255,0.22)';
  for (let y = 0; y < m.h; y++) if (y < m.h * 0.4) f.fillRect(0, (y + pad) * dot, W, dot);
  const o = { full, glow, w: W, h: H };
  SPRITES.set(key, o);
  return o;
}

// (x, y) を中心に描く。glow：光のにじみの強さ（0 でなし）。alpha：全体の濃さ
// fine：日本語は細かいドットで（12/11 ユーザー：昼の画面とそろえる）。数字は粗いドットのまま
export function dotText(ctx, text, x, y, { px = 11, dot = 2, color = '#fff1cf', glow = 0.6, alpha = 1, align = 'center', weight = 'bold', fine = true } = {}) {
  if (alpha <= 0) return;
  const fd = fine && !isDigits(String(text)) ? 1 : dot;
  const s = spriteOf(String(text), { px: fd === dot ? px : Math.round(px * dot * 0.95), dot: fd, color, weight });
  const left = Math.round(align === 'left' ? x : x - s.w / 2);
  const top = Math.round(y - s.h / 2);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (glow > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = glow * alpha;
    ctx.filter = `blur(${dot * 3}px)`;
    ctx.drawImage(s.glow, left, top);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = alpha;
  ctx.drawImage(s.full, left, top);
  ctx.restore();
  return s.w;
}

// 光るドットの印（育ちの段階など）。on：点いている／lit：今夜点いた（強く光る）
export function dotPips(ctx, n, onCount, x, y, { size = 6, gap = 4, color = '#fff1cf', litFrom = onCount, alpha = 1, now = 0 } = {}) {
  const total = n * size + (n - 1) * gap;
  const x0 = Math.round(x - total / 2);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const px = x0 + i * (size + gap);
    const py = Math.round(y - size / 2);
    ctx.fillStyle = 'rgba(14,10,20,0.85)';
    ctx.fillRect(px - 2, py - 2, size + 4, size + 4);
    if (i < onCount) {
      const lit = i >= litFrom;
      if (lit) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.filter = 'blur(4px)';
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha * (0.6 + 0.3 * Math.sin(now * 0.006 + i));
        ctx.fillRect(px - 3, py - 3, size + 6, size + 6);
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
      }
      ctx.fillStyle = color;
      ctx.fillRect(px, py, size, size);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(px, py, size / 2, size / 2);
    } else {
      ctx.fillStyle = 'rgba(120,110,100,0.45)';
      ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
    }
  }
  ctx.restore();
}

// 画面部品（HTML）に入れるドット文字。光のにじみを焼き込んだ画像を作って <img> の文字列で返す（昼の画面のボタン・表示用）
const IMGS = new Map();
// fine：日本語の文字は細かいドット（1ドット＝1画素）で作り直す。大きさは同じ（12/11 ユーザー：粗いと漢字がつぶれて読みにくい。見本 samples/dotfont.html の C）。
//       数字は 3×5 の手作りの字のまま粗いドットで描く（見やすい）
export function dotImg(text, { px = 11, dot = 2, color = '#fff1cf', glow = 0.5, cls = '', weight = 'bold', fine = false } = {}) {
  text = String(text);
  const digits = isDigits(text);
  const fd = fine && !digits ? 1 : dot;               // 文字の1ドットの大きさ
  const fpx = fd === dot ? px : Math.round(px * dot * 0.95); // 細かくした分、元の字を大きく作る
  const key = `${text}|${fpx}|${fd}|${dot}|${color}|${glow}|${weight}`;
  let o = IMGS.get(key);
  if (!o) {
    const s = spriteOf(text, { px: fpx, dot: fd, color, weight });
    const e = glow > 0 ? dot * 3 : 0; // にじみの分の余白（にじみの柔らかさは元のドットの大きさで決める）
    const c = document.createElement('canvas');
    c.width = s.w + e * 2;
    c.height = s.h + e * 2;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (glow > 0) {
      g.globalAlpha = glow;
      g.filter = `blur(${dot * 2}px)`;
      g.drawImage(s.glow, e, e);
      g.filter = 'none';
      g.globalAlpha = 1;
    }
    g.drawImage(s.full, e, e);
    // 余白（光のにじみ＋文字の上下の空き）は外にはみ出させ、並べるときは文字の大きさだけで詰める
    o = { src: c.toDataURL(), w: c.width, h: c.height, my: e + fd * (digits ? 1 : 3), mx: e + fd };
    IMGS.set(key, o);
  }
  return `<img class="dt ${cls}" src="${o.src}" width="${o.w}" height="${o.h}" style="margin:-${o.my}px -${o.mx}px" alt="${text.replace(/"/g, '&quot;')}">`;
}
