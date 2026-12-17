// 一日の時間の流れ（12/11 ユーザー）：掘り始めは朝 → 地層を降りるごとに日が傾く → 採掘終了で夕方
// → シャワー口に投げ込んで家に帰ったら夜 → 地層の再生が終わると早朝 → 朝の鐘で朝。
// 空の色は旧 v3 の「1日の時間」の色をそのまま使う（0＝早朝、0.08＝朝、0.34＝昼、0.665＝夕暮れ、0.74＝夕方、0.82〜0.94＝夜、1＝早朝）。

const KEYS = [
  { t: 0.00, top: '#2b3d6b', mid: '#7b6b8f', bot: '#e8a27c', mtn: '#3d4163', star: 0.15, night: 0.22, warm: 0.55, cloud: '#fce2c8' },
  { t: 0.08, top: '#3a7cc2', mid: '#72b4e8', bot: '#cde9f7', mtn: '#466b91', star: 0.00, night: 0.00, warm: 0.22, cloud: '#fff7eb' },
  { t: 0.34, top: '#2b6cb5', mid: '#5ca0de', bot: '#a8d8f0', mtn: '#3c5d82', star: 0.00, night: 0.00, warm: 0.10, cloud: '#f2f7ff' },
  { t: 0.52, top: '#315d99', mid: '#6f8ec2', bot: '#e8c499', mtn: '#454e73', star: 0.00, night: 0.06, warm: 0.38, cloud: '#fae4c8' },
  { t: 0.665, top: '#262b59', mid: '#8c4b62', bot: '#e88b54', mtn: '#362947', star: 0.28, night: 0.34, warm: 0.85, cloud: '#eba67c' },
  { t: 0.74, top: '#1c1f45', mid: '#6e3652', bot: '#cf6b48', mtn: '#281e38', star: 0.50, night: 0.52, warm: 0.94, cloud: '#cf8264' },
  { t: 0.82, top: '#0c1226', mid: '#16203d', bot: '#233154', mtn: '#151c33', star: 1.00, night: 0.85, warm: 1.00, cloud: '#2a3759' },
  { t: 0.94, top: '#0f162e', mid: '#1c274a', bot: '#2e3a5e', mtn: '#1a223b', star: 0.85, night: 0.72, warm: 0.92, cloud: '#354166' },
  { t: 1.00, top: '#2b3d6b', mid: '#7b6b8f', bot: '#e8a27c', mtn: '#3d4163', star: 0.15, night: 0.22, warm: 0.55, cloud: '#fce2c8' },
];

export const PHASE = {
  morning: 0.08,   // 朝の鐘のあと・1層目のはじめ
  lateDig: 0.6,    // いちばん下の層を掘り終えるころ
  evening: 0.68,   // 採掘終了（作業場の時間）
  dusk: 0.74,      // 塊をシャワー口へ投げ込み終えるころ
  night: 0.84,     // みんなが家に帰ったら
  dawn: 1.0,       // 地層の再生が終わったら（早朝）
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function blend(a, b, t) {
  const pa = hex(a);
  const pb = hex(b);
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// 時刻 p（0〜1）の空の色と、夜の暗さ・明かりの強さ
export function dayState(p) {
  p = ((p % 1) + 1) % 1;
  let k0 = KEYS[0];
  let k1 = KEYS[1];
  for (let i = 0; i < KEYS.length - 1; i++) {
    if (p >= KEYS[i].t && p <= KEYS[i + 1].t) { k0 = KEYS[i]; k1 = KEYS[i + 1]; break; }
  }
  const u = Math.max(0, Math.min(1, (p - k0.t) / Math.max(0.0001, k1.t - k0.t)));
  const l = (a, b) => a + (b - a) * u;
  return {
    phase: p,
    top: blend(k0.top, k1.top, u), mid: blend(k0.mid, k1.mid, u), bot: blend(k0.bot, k1.bot, u),
    mtn: blend(k0.mtn, k1.mtn, u), cloud: blend(k0.cloud, k1.cloud, u),
    star: l(k0.star, k1.star), night: l(k0.night, k1.night), warm: l(k0.warm, k1.warm),
  };
}

// 時刻は目標へなめらかに近づく（日をまたぐときは 1 → 0 へ回り込む）
export function createClock(start = PHASE.morning) {
  let cur = start;
  return {
    get: () => cur,
    // snap：演出の中では演出の決めた時刻をそのまま使う
    step(target, { snap = false, rate = 0.06 } = {}) {
      if (snap) { cur = target; return cur; }
      let d = (target % 1) - (cur % 1);
      if (d < -0.5) d += 1;
      if (d > 0.5) d -= 1;
      cur = (((cur + d * rate) % 1) + 1) % 1;
      return cur;
    },
  };
}
