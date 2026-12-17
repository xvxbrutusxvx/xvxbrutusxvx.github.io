// 作業場：タンクからノズルまで、雨が下から上へ流れる格子。DOM に触らない。
//
// 格子は 横 = 列の数、縦 = cfg.workshop.height。row 0 がタンクのすぐ上、いちばん上の段の上がノズル。
// 部品を置いていないマスは、流れがそのまま真上へ通る。

import { PRIMARIES } from './config.js';

const emptyTank = () => ({ red: 0, yellow: 0, blue: 0 });

// 色を選ぶ部品の、置いたときの色（選んでいなければ赤、2色なら赤・青）
export function partColors(p, cfg) {
  const n = cfg.parts[p.type].colors ?? 0;
  const def = ['red', 'blue'];
  return Array.from({ length: n }, (_, i) => p.colors?.[i] ?? def[i]);
}

// 置いた部品の、色を当てはめた中身（ろ過器なら remove、一色分配器なら pick、二連ろ過器なら通り道ごとの remove）
export function resolvePart(p, cfg) {
  const def = cfg.parts[p.type];
  if (!def.colors) return def;
  const cs = partColors(p, cfg);
  if (def.lanes) return { ...def, lanes: def.lanes.map((l, i) => ({ ...l, remove: cs[i] })) };
  return { ...def, [def.colorAs]: cs[0] };
}

// 置いた部品のコストの合計
export function layoutCost(layout, cfg) {
  return layout.reduce((n, p) => n + (cfg.parts[p.type].cost ?? 0), 0);
}

// 部品の形を、置いた位置・向きに合わせて格子の座標に直す
export function partShape(def, x, y, mirror = false) {
  const maxX = Math.max(...def.cells.map(([dx]) => dx));
  const tr = ([dx, dy]) => [x + (mirror ? maxX - dx : dx), y + dy];
  // lanes：横に並んだ通り道。それぞれが入口と出口を兼ね、流れはそのまま真上へ抜ける（二連ろ過器など）
  if (def.lanes) {
    const lanes = def.lanes.map((l) => ({ ...l, at: tr(l.at) }));
    const ins = lanes.map((l) => l.at);
    return { cells: def.cells.map(tr), in: ins[0], ins, out: ins, lanes };
  }
  const i = tr(def.in);
  return { cells: def.cells.map(tr), in: i, ins: [i], out: def.out.map(tr) };
}

// マス → { id, role: 'in' | 'out' | 'body' }
export function occupancy(layout, cfg) {
  const occ = new Map();
  for (const p of layout) {
    const s = partShape(cfg.parts[p.type], p.x, p.y, p.mirror);
    for (const [c, r] of s.cells) occ.set(`${c},${r}`, { id: p.id, role: 'body' });
    for (const [c, r] of s.out) occ.set(`${c},${r}`, { id: p.id, role: 'out' });
    for (const [c, r] of s.ins) occ.set(`${c},${r}`, { id: p.id, role: 'in' });
  }
  return occ;
}

// 置けるか：格子の中で、ほかの部品と重ならない
// H は格子の段数（ごほうびで増える。省略すると設定の初期値）
export function canPlace(layout, type, x, y, mirror, cfg, ignoreId = null, H = cfg.workshop.height) {
  const W = cfg.columns;
  const s = partShape(cfg.parts[type], x, y, mirror);
  const occ = occupancy(layout.filter((p) => p.id !== ignoreId), cfg);
  return s.cells.every(([c, r]) => c >= 0 && c < W && r >= 0 && r < H && !occ.has(`${c},${r}`));
}

// タンクの中身を格子に流して、ノズルごとの中身を求める
// 戻り値: { outputs: ノズルごとの中身, sources: ノズルごとに元になったタンク番号の配列, paths: 描画用の流れの線（mix＝流れる中身、inMix＝部品に入る前の中身）,
//          stored: 列ごとに貯め置き器で明日へ回した中身 }
export function flow(tanks, layout, cfg, H = cfg.workshop.height) {
  const W = cfg.columns;
  const byId = new Map(layout.map((p) => [p.id, p]));
  const occ = occupancy(layout, cfg);
  const paths = [];
  const stored = Array.from({ length: W }, emptyTank);

  // 流れ: { col, row, tank, src:Set }
  let streams = tanks.map((t, k) => ({ col: k, row: 0, tank: { ...t }, src: new Set([k]) }))
    .filter((s) => PRIMARIES.some((c) => s.tank[c] > 0));

  const merge = (list) => {
    const m = new Map();
    for (const s of list) {
      const key = `${s.col},${s.row}`;
      const o = m.get(key);
      if (!o) { m.set(key, s); continue; }
      for (const c of PRIMARIES) o.tank[c] += s.tank[c];
      for (const k of s.src) o.src.add(k);
    }
    return [...m.values()];
  };

  for (let r = 0; r < H; r++) {
    streams = merge(streams);
    const next = [];
    for (const s of streams) {
      if (s.row !== r) { next.push(s); continue; }
      const o = occ.get(`${s.col},${r}`);
      if (o && o.role === 'in') {
        const p = byId.get(o.id);
        const def = resolvePart(p, cfg);
        const shape = partShape(def, p.x, p.y, p.mirror);
        const t = { ...s.tank };
        if (shape.lanes) {
          // 通り道ごとの効果をかけて、同じ列の真上へ
          const lane = shape.lanes.find(({ at }) => at[0] === s.col && at[1] === r);
          if (lane.remove) t[lane.remove] = 0;
          // 交差管：もう片方の通り道の列へ移る
          const col = def.cross ? shape.lanes.find((l) => l !== lane).at[0] : s.col;
          paths.push({ from: [s.col, r], to: [col, r], src: [...s.src], part: p.id, mix: { ...t }, inMix: { ...s.tank } });
          next.push({ col, row: r + 1, tank: t, src: new Set(s.src) });
          continue;
        }
        if (def.store) {
          // 貯め置き器：この列の明日のタンクへ
          for (const c of PRIMARIES) stored[s.col][c] += t[c];
          paths.push({ from: [s.col, r], to: [s.col, r], src: [...s.src], part: p.id, mix: { ...t }, inMix: { ...s.tank } });
          continue;
        }
        if (def.share != null) {
          // 半分管：out[1] に share 分（切り捨て）、out[0] に残り
          const side = emptyTank();
          for (const c of PRIMARIES) { side[c] = Math.floor(t[c] * def.share); t[c] -= side[c]; }
          shape.out.forEach(([oc, or], i) => {
            const nt = i === 0 ? t : side;
            if (!PRIMARIES.some((c) => nt[c] > 0)) return;
            paths.push({ from: [s.col, r], to: [oc, or], src: [...s.src], part: p.id, mix: { ...nt }, inMix: { ...s.tank } });
            next.push({ col: oc, row: or + 1, tank: nt, src: new Set(s.src) });
          });
          continue;
        }
        if (def.pick) {
          // 一色分配器：out[0] に残りの色、out[1] に選んだ1色だけ
          const picked = emptyTank();
          picked[def.pick] = t[def.pick];
          t[def.pick] = 0;
          shape.out.forEach(([oc, or], i) => {
            const nt = i === 0 ? t : picked;
            if (!PRIMARIES.some((c) => nt[c] > 0)) return;
            paths.push({ from: [s.col, r], to: [oc, or], src: [...s.src], part: p.id, mix: { ...nt }, inMix: { ...s.tank } });
            next.push({ col: oc, row: or + 1, tank: nt, src: new Set(s.src) });
          });
          continue;
        }
        if (def.remove) t[def.remove] = 0;
        if (def.unify) {
          // 単色濃縮器：いちばん多い色（同じならPRIMARIESの順で先の色）に全部をまとめる
          const top = PRIMARIES.reduce((a, c) => (t[c] > t[a] ? c : a));
          const sum = PRIMARIES.reduce((n, c) => n + t[c], 0);
          for (const c of PRIMARIES) t[c] = c === top ? sum : 0;
        }
        if (def.mult) for (const c of PRIMARIES) t[c] *= def.mult;
        const share = 1 / shape.out.length;
        for (const [oc, or] of shape.out) {
          const nt = emptyTank();
          for (const c of PRIMARIES) nt[c] = t[c] * share;
          paths.push({ from: [s.col, r], to: [oc, or], src: [...s.src], part: p.id, mix: { ...nt }, inMix: { ...s.tank } });
          next.push({ col: oc, row: or + 1, tank: nt, src: new Set(s.src) });
        }
      } else {
        paths.push({ from: [s.col, r], to: [s.col, r + 1], src: [...s.src], mix: { ...s.tank } });
        next.push({ ...s, row: r + 1 });
      }
    }
    streams = next;
  }
  streams = merge(streams);

  const outputs = Array.from({ length: W }, emptyTank);
  const sources = Array.from({ length: W }, () => []);
  for (const s of streams) {
    for (const c of PRIMARIES) outputs[s.col][c] += s.tank[c];
    sources[s.col] = [...new Set([...sources[s.col], ...s.src])].sort();
  }
  return { outputs, sources, paths, stored };
}
