// 立っている物に、大地の一枚絵と同じ光をつける（案A。12/14）。
// 物を一度別の絵に描き、その形で「左手前へ倒れる影」と「右上の縁の光（1ドット）」を作ってから本体を重ねる。
// 月は右上の奥にある（landscape.js の L と同じ向き）。

const RIM = 'rgba(214,230,255,0.55)';
let tmp = null;
let sil = null;

// box：物がはみ出さない範囲（画面の座標）。foot：足もと。dot：ドットの大きさ（縁の光の太さ）
export function lit(ctx, box, foot, paint, { dot = 3, shadow = 0.38, rim = RIM } = {}) {
  if (!tmp) { tmp = document.createElement('canvas'); sil = document.createElement('canvas'); }
  for (const c of [tmp, sil]) if (c.width !== box.w || c.height !== box.h) { c.width = box.w; c.height = box.h; }
  const t = tmp.getContext('2d');
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.clearRect(0, 0, box.w, box.h);
  t.imageSmoothingEnabled = false;
  t.translate(-box.x, -box.y);
  paint(t);
  t.setTransform(1, 0, 0, 1, 0, 0);
  const s = sil.getContext('2d');
  const shape = (color) => {
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, box.w, box.h);
    s.drawImage(tmp, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = color;
    s.fillRect(0, 0, box.w, box.h);
    s.globalCompositeOperation = 'source-over';
  };
  // 影：足もとを軸に、上の方ほど左手前へ（足もとより上の部分だけを倒す）
  shape('#060a14');
  const fu = foot.x - box.x;
  const fv = foot.y - box.y;
  const a0 = ctx.globalAlpha; // 外で薄くしているとき（人が現れる・消える）は影も一緒に薄く
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = shadow * a0;
  ctx.translate(foot.x, foot.y); // 外の移動（作業場の揺れなど）も効くように
  ctx.transform(1, 0, 0.7, -0.32, 0, 0);
  ctx.drawImage(sil, 0, 0, box.w, fv, -fu, -fv, box.w, fv);
  ctx.restore();
  // 縁の光 → 本体
  shape(rim);
  ctx.drawImage(sil, box.x + dot, box.y - dot);
  ctx.drawImage(tmp, box.x, box.y);
}
