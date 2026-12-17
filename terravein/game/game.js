// ゲームロジック。DOM に触らない（Node の sim.mjs からも使う）。

import { CONFIG, PRIMARIES, MIX, COMPLEMENT, ORE_YIELD } from './config.js';
import { makeRng, randInt, weightedPick, neighbors } from './hex.js';
import { flow, canPlace, layoutCost } from './workshop.js';

const emptyTank = () => ({ red: 0, yellow: 0, blue: 0 });
const sumOf = (o) => Object.values(o).reduce((s, v) => s + v, 0);

// 雨に使われなかった色（そのまま流れ残る分）。雨が降らなければ全部、白の雨なら何も残らない
export function leftoverOf(tank, rain) {
  if (!rain) return { ...tank };
  const left = emptyTank();
  if (rain.kind === 'white') return left;
  const used = rain.kind === 'pure' ? [rain.color] : Object.entries(MIX).find(([, v]) => v === rain.color)[0].split('+');
  for (const c of PRIMARIES) if (!used.includes(c)) left[c] = tank[c];
  return left;
}

// タンクの中身から雨を決める（色の反応はここで起きる）
// 戻り値: { color, kind: 'pure'|'mix'|'white', amount: 雨の量, total: タンクの総量, dirt: 薄まりの粒数 }
// dirtMul：薄まりで減る雨の倍率（レリック「澄ましの布」で 0.5）
export function rainOf(tank, cfg = CONFIG, dirtMul = 1) {
  const R = cfg.rain;
  const total = sumOf(tank);
  if (total < R.minAmount) return null;
  const sorted = PRIMARIES.map((k) => [k, tank[k]]).sort((a, b) => b[1] - a[1]);
  const [[k0, n0], [k1, n1], [, n2]] = sorted;
  const isMix = n1 > 0 && n1 >= n0 * R.mixRatio;
  if (n2 > 0 && n2 >= n0 * R.whiteRatio) return { color: 'white', kind: 'white', amount: Math.floor(total), total, dirt: 0 };
  const dirt = isMix ? n2 : n1 + n2;
  const amount = Math.max(0, Math.floor(total - (dirt + dirt * R.dirtPenalty) * dirtMul));
  if (isMix) return { color: MIX[[k0, k1].sort().join('+')], kind: 'mix', amount, total, dirt };
  return { color: k0, kind: 'pure', amount, total, dirt };
}

export class Game {
  constructor(config = CONFIG, seed = config.seed) {
    this.cfg = config;
    this.rng = makeRng(seed);
    this.cols = config.columns * config.columnWidth;
    this.rows = config.rows;
    this.day = 1;
    // 区画：浴びた雨の記録と大きさ（大きいほど、育つのに多くの雨が要る）
    this.plots = Array.from({ length: config.columns }, () => ({ rain: {}, scale: 1 }));
    // 掘る力・作業場の広さ（ごほうびで増える）
    this.charges = config.charges;
    this.hops = config.hops;
    this.layers = config.layersPerDay;
    this.wsHeight = config.workshop.height;
    this.budget = config.workshop.budget ?? Infinity; // 1晩に置ける部品のコストの合計（レリックの分は costCap で足す）
    // レリック：持っているもの（id）と、枠に付けているもの（id）
    this.relicSlots = config.relics?.slots ?? 0;
    this.relics = [];   // 持っているレリック（id）
    this.relicLv = {};  // レリックごとの段階（1 = I, 2 = II）
    this.equipped = [];
    // ステージ：goal.plots 区画を育てきるとクリアしてレベルアップ
    this.stage = 1;
    this.stageGrown = 0;    // このステージで育てきった区画の数
    this.stageDays = [];    // ステージをクリアした日
    this.stageReset = false; // 翌朝、全区画が次のステージの区画に入れ替わる
    this.lastLevelUp = null; // 直前のレベルアップの中身（画面表示用）
    this.discovered = new Set(); // 見つけた景色（雨の色）
    // 大地の願い：区画ごとに育ててほしい景色（雨の色）。6色から重ならないように選ぶ
    // ステージ制では、ステージごとに決まった順の願いが来る（wishQueue）。そのあとはランダム
    this.stageColors = new Set(); // このステージで育てきった色（7色そろうとクリア）
    this.diorama = [];  // ステージごとに育てきった色（ジオラマの表示用）
    this.dups = 0;      // かぶりボーナスの数
    this.wishQueue = this.stageOrder(1);
    const wishPool = Object.keys(config.biomes);
    for (let i = wishPool.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [wishPool[i], wishPool[j]] = [wishPool[j], wishPool[i]]; }
    this.wishes = config.stages ? this.wishQueue.splice(0, config.columns) : wishPool.slice(0, config.columns);
    // 列ごとの地層の色の割合（合計1）。願いが決まったときはその色にしやすい割合から始まり、毎晩、降った雨の色へ寄る
    this.mix = this.wishes.map((w) => this.startMixFor(w));
    this.lastShift = this.mix.map(() => null); // 昨夜の雨で、その列がどう変わったか（画面表示用）
    this.grown = 0;     // 願いどおりに育ちきった区画の数（入れ替えのたびに増える）
    this.grownDays = []; // 1区画育つごとに、その日
    this.toSwap = [];   // 翌朝、新しい願いに入れ替わる区画
    this.pickFor = [];   // 翌朝、新しい願いになる区画（ステージが変わるときは全区画）
    this.nextWishes = {}; // その区画の次の願い（夜に選べる）
    this.dry = new Array(config.columns).fill(0); // 区画ごとに、願いの色の雨が届かなかった夜の数
    this.carry = Array.from({ length: config.columns }, emptyTank); // 翌朝のタンクに足す色（貯め置き器の分。rain.carry が 0 なら使われなかった色は残らない）
    // 作業場：手持ちの部品（種類名）と、格子に置いた部品
    this.inventory = [...config.workshop.startParts];
    this.layout = [];
    this.nextPartId = 1;
    this.cleared = false;
    this.clearedDay = null;
    this.startDay();
  }

  // 願いが決まったときの、その列の地層の色の割合。願いの材料の色が startMix ぶんを占める（白なら3色均等）
  startMixFor(wish) {
    const S = this.cfg.soak.startMix;
    const mats = PRIMARIES.includes(wish) ? [wish]
      : wish === 'white' ? [...PRIMARIES]
      : Object.entries(MIX).find(([, v]) => v === wish)[0].split('+');
    const share = mats.length === 3 ? 1 : mats.length === 1 ? S.primary : S.mixed;
    const rest = PRIMARIES.length - mats.length;
    return Object.fromEntries(PRIMARIES.map((c) => [c, mats.includes(c) ? share / mats.length : (1 - share) / rest]));
  }

  // その列にこの雨（ノズルから出た3色）が降ったら、翌日の地層の色の割合がどうなるか
  // 雨が多いほど強く寄る（fullAt 粒で最大の shift。shift=0.5 なら、翌日は半分が雨の色の割合になる）
  nextMixOf(k, out) {
    const S = this.cfg.soak;
    const mix = this.mix[k];
    const total = PRIMARIES.reduce((s, c) => s + (out?.[c] ?? 0), 0);
    const fx = this.fx;
    const s = total > 0 ? Math.min(0.9, S.shift * fx.soak) * Math.min(1, total / (S.fullAt / fx.soak)) : 0;
    let next = Object.fromEntries(PRIMARIES.map((c) => [c, (1 - s) * mix[c] + (s ? (s * out[c]) / total : 0)]));
    // 願いの石：願いにしやすい割合へ、毎晩少し戻る
    if (fx.wish > 0) {
      const home = this.startMixFor(this.wishes[k]);
      next = Object.fromEntries(PRIMARIES.map((c) => [c, (1 - fx.wish) * next[c] + fx.wish * home[c]]));
    }
    return { mix: next, strength: s + fx.wish };
  }

  // 付けているレリックの効果をまとめたもの
  get fx() {
    const f = { rain: 0, budget: 0, drop: 1, dirt: 1, comp: 1, soak: 1, wish: 0 };
    for (const id of this.equipped) {
      const r = this.cfg.relics.list[id];
      const v = this.relicValue(id);
      if (r.fx === 'rain' || r.fx === 'budget' || r.fx === 'wish') f[r.fx] += v;
      else f[r.fx] *= v;
    }
    return f;
  }

  // レリックの今の段階の値・説明（lv を省くと持っている段階）
  relicValue(id, lv = this.relicLv[id] ?? 1) {
    const v = this.cfg.relics.list[id].value;
    return Array.isArray(v) ? v[Math.min(lv, v.length) - 1] : v;
  }

  relicNote(id, lv = this.relicLv[id] ?? 1) {
    const n = this.cfg.relics.list[id].note;
    return Array.isArray(n) ? n[Math.min(lv, n.length) - 1] : n;
  }

  relicMaxLv(id) {
    const v = this.cfg.relics.list[id].value;
    return Array.isArray(v) ? v.length : 1;
  }

  // レリックを手に入れる（持っていれば、その段階まで強くなる）。枠が空いていれば付ける
  gainRelic(id, lv = 1) {
    if (!this.relics.includes(id)) {
      this.relics.push(id);
      if (this.equipped.length < this.relicSlots) this.equipped.push(id);
    }
    this.relicLv[id] = Math.max(this.relicLv[id] ?? 0, lv);
  }

  // コスト上限（レリックの分を含む）
  get costCap() {
    return this.budget + this.fx.budget;
  }

  // レリックを付ける（昼だけ。枠が空いていなければ付けられない）
  equip(id) {
    if (this.phase === 'night' || !this.relics.includes(id) || this.equipped.includes(id)) return false;
    if (this.equipped.length >= this.relicSlots) return false;
    this.equipped.push(id);
    this.trimLayout();
    return true;
  }

  // レリックを外す（昼だけ）
  unequip(id) {
    if (this.phase === 'night') return false;
    const i = this.equipped.indexOf(id);
    if (i < 0) return false;
    this.equipped.splice(i, 1);
    this.trimLayout();
    return true;
  }

  // コスト上限が下がって置いた部品が収まらなくなったら、あとに置いたものから手持ちに戻す
  trimLayout() {
    while (this.layout.length && this.usedCost > this.costCap) this.remove(this.layout[this.layout.length - 1].id);
  }

  // ステージ n をクリアしたときに増えるもの（levelUp が配列ならステージごと、1つならいつも同じ）
  levelUpFor(n) {
    const L = this.cfg.stages?.levelUp;
    return { ...(Array.isArray(L) ? L[n - 1] ?? {} : L ?? {}) };
  }

  // 今のステージの、区画の必要な雨の倍率
  get stageScale() {
    return this.cfg.stages ? this.cfg.stages.rainScale ** (this.stage - 1) : 1;
  }

  // ステージ n の願いの順（設定になければランダムな順）
  stageOrder(n) {
    const o = this.cfg.stages?.order?.[n - 1];
    if (o) return [...o];
    const pool = Object.keys(this.cfg.biomes);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool;
  }

  // 次に来る願い：決まった順が残っていればそれ、なければランダム（かぶる）
  nextWish() {
    if (this.wishQueue.length) return this.wishQueue.shift();
    const pool = Object.keys(this.cfg.biomes);
    return pool[Math.floor(this.rng() * pool.length)];
  }

  // ステージのノルマ：まだ育てきっていない色
  get missingColors() {
    return Object.keys(this.cfg.biomes).filter((c) => !this.stageColors.has(c));
  }

  // かぶりボーナスによる雨の増え方
  get dupRate() {
    return this.dups * (this.cfg.stages?.dupBonus ?? 0);
  }

  // 次の願いの案：ステージが変わるときは全区画を重ならない色に、そうでなければ今と違う色をおまかせで
  proposeWishes(list, all) {
    const out = {};
    if (all) {
      const pool = Object.keys(this.cfg.biomes);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      list.forEach((k, i) => { out[k] = pool[i % pool.length]; });
    } else {
      for (const k of list) {
        const pool = Object.keys(this.cfg.biomes).filter((c) => c !== this.wishes[k]);
        out[k] = pool[Math.floor(this.rng() * pool.length)];
      }
    }
    return out;
  }

  // 夜のあいだに、入れ替わる区画の次の願いを選ぶ（goal.pickWish が true のとき）
  chooseWish(k, color) {
    if (this.phase !== 'night' || !this.cfg.goal.pickWish) return false;
    if (!this.pickFor.includes(k) || !this.cfg.biomes[color]) return false;
    this.nextWishes[k] = color;
    return true;
  }

  // 区画をまっさらにして、新しい願いにする
  setWish(k, wish) {
    this.wishes[k] = wish;
    this.mix[k] = this.startMixFor(wish);
    this.lastShift[k] = null;
    this.plots[k] = { rain: {}, scale: this.stageScale };
    this.dry[k] = 0;
  }

  // 区画のすね具合（0 ならすねていない）。その列の地層がこの段数ぶんやせる
  sulkLevel(k) {
    const S = this.cfg.sulk;
    if (!S) return 0;
    return Math.max(0, Math.min(S.maxLevel, this.dry[k] - S.after + 1));
  }

  columnOf(col) {
    return Math.floor(col / this.cfg.columnWidth);
  }

  // ----- 盤面生成 -----
  generateBoard() {
    const { cfg, cols, rows, rng } = this;
    const W = cfg.columnWidth;
    const cells = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => ({ color: null, broken: false, vein: false }))
    );

    // 列ごとの色の出やすさ（雨の染み込みで変わる割合）
    const weights = this.mix.map((m) => ({ ...m }));
    // すねた区画の列は、鉱石が減り、灰色の岩が増える
    const sulk = this.mix.map((_, k) => this.sulkLevel(k));
    const oreKeep = sulk.map((lv) => Math.max(0, 1 - lv * (cfg.sulk?.oreDrop ?? 0)));
    const veinRate = sulk.map((lv) => cfg.veins + lv * (cfg.sulk?.veinAdd ?? 0));

    // 岩脈：列ごとに短い線分で置く
    for (let k = 0; k < cfg.columns; k++) {
      const target = Math.round(W * rows * veinRate[k]);
      let placed = 0;
      for (let seg = 0; seg < 40 && placed < target; seg++) {
        let c = k * W + randInt(rng, 0, W - 1);
        let r = randInt(rng, 0, rows - 1);
        const [dc, dr] = [[1, 0], [0, 1], [1, 1], [-1, 1]][Math.floor(rng() * 4)];
        const len = randInt(rng, cfg.veinLength[0], cfg.veinLength[1]);
        for (let i = 0; i < len && placed < target; i++) {
          if (c < 0 || c >= cols || r < 0 || r >= rows) break;
          if (!cells[r][c].vein) { cells[r][c].vein = true; placed++; }
          c += dc; r += dr;
        }
      }
    }

    // 色の岩脈（ステージ4から）：ふつうの岩脈とは別に、列ごとに短い線分で足す
    if (this.hasStrata('colorVein')) {
      for (let k = 0; k < cfg.columns; k++) {
        const target = Math.round(W * rows * cfg.strata.colorVein.rate);
        let placed = 0;
        for (let seg = 0; seg < 40 && placed < target; seg++) {
          let c = k * W + randInt(rng, 0, W - 1);
          let r = randInt(rng, 0, rows - 1);
          const [dc, dr] = [[1, 0], [0, 1], [1, 1], [-1, 1]][Math.floor(rng() * 4)];
          const len = randInt(rng, cfg.veinLength[0], cfg.veinLength[1]);
          const vc = weightedPick(rng, weights[k]);
          for (let i = 0; i < len && placed < target; i++) {
            if (c < 0 || c >= cols || r < 0 || r >= rows) break;
            if (!cells[r][c].vein) { cells[r][c].vein = true; cells[r][c].veinColor = vc; placed++; }
            c += dc; r += dr;
          }
        }
      }
    }

    // 鉱石の塊。同じ色の別の塊とはくっつけない（くっつくと巨大化して盤面が一度に消える）
    const owner = Array.from({ length: rows }, () => new Array(cols).fill(-1));
    let nextOwner = 0;
    const canTake = (c, r, color, id) =>
      !cells[r][c].color && !cells[r][c].vein &&
      neighbors(c, r, cols, rows).every(([nc, nr]) => cells[nr][nc].color !== color || owner[nr][nc] === id);
    const grow = (sc, sr, color, size) => {
      const id = nextOwner++;
      if (!canTake(sc, sr, color, id)) return 0;
      // 晶洞：塊ごと硬い殻に包まれる（ステージ3から）
      const geode = this.hasStrata('geode') && rng() < cfg.strata.geode.share;
      cells[sr][sc].color = color;
      if (geode) cells[sr][sc].geode = true;
      owner[sr][sc] = id;
      const members = [[sc, sr]];
      let tries = 0;
      while (members.length < size && tries < size * 12) {
        tries++;
        const [mc, mr] = members[Math.floor(rng() * members.length)];
        const ns = neighbors(mc, mr, cols, rows).filter(([c, r]) => canTake(c, r, color, id));
        if (!ns.length) continue;
        const [nc, nr] = ns[Math.floor(rng() * ns.length)];
        cells[nr][nc].color = color;
        if (geode) cells[nr][nc].geode = true;
        owner[nr][nc] = id;
        members.push([nc, nr]);
      }
      return members.length;
    };

    const target = Math.round(oreKeep.reduce((s, f) => s + f * W * rows * cfg.density, 0));
    let placed = 0;
    let attempts = 0;
    while (placed < target && attempts < 4000) {
      attempts++;
      const c = Math.floor(rng() * cols);
      const r = Math.floor(rng() * rows);
      if (cells[r][c].color || cells[r][c].vein) continue;
      if (rng() > oreKeep[this.columnOf(c)]) continue; // やせた列には塊ができにくい
      const size = Math.min(target - placed, randInt(rng, cfg.clusterSize[0], cfg.clusterSize[1]));
      placed += grow(c, r, this.pickOreColor(weights[this.columnOf(c)]), size);
    }
    // 爆ぜ石（ステージ5から）：鉱石の隣の空き地のマスに埋まっている
    if (this.hasStrata('burst')) {
      const B = cfg.strata.burst;
      const free = [];
      // 鉱石の隣の空き地にだけ埋める（連鎖で届くように。離れていると、直接叩くしかなくなる）
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (cells[r][c].color || cells[r][c].vein) continue;
        if (neighbors(c, r, cols, rows).some(([nc, nr]) => cells[nr][nc].color)) free.push([c, r]);
      }
      for (let n = randInt(rng, B.count[0], B.count[1]); n > 0 && free.length; n--) {
        const [c, r] = free.splice(Math.floor(rng() * free.length), 1)[0];
        cells[r][c].burst = true;
      }
    }
    // 部品・レリックは、鉱石のない空き地のマスに埋まっている（12/11 試遊）。
    // 砕いた鉱石の隣にあれば一緒に手に入る。離れていれば、1手使って単独で掘り出す（取捨選択）
    const empties = () => {
      const list = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = cells[r][c];
        if (!x.color && !x.vein && !x.burst && !x.item && !x.relic) list.push([c, r]);
      }
      return list;
    };
    // 部品のドロップ：深い層ほど埋まっている確率が高く、珍しい部品が出やすい
    const D = cfg.drops;
    const li = Math.min(this.layer, D.chance.length) - 1;
    if (rng() < Math.min(1, D.chance[li] * this.fx.drop)) {
      const ores = empties();
      if (ores.length) {
        const rw = D.rarity[li];
        const types = Object.keys(cfg.parts).filter((t) => cfg.parts[t].drop !== false);
        const weights = Object.fromEntries(types.map((t) => [t, rw[cfg.parts[t].rarity - 1] / types.filter((u) => cfg.parts[u].rarity === cfg.parts[t].rarity).length]));
        if (Object.values(weights).some((w) => w > 0)) {
          const [c, r] = ores[Math.floor(rng() * ores.length)];
          cells[r][c].item = weightedPick(rng, weights);
        }
      }
    }
    // レリック：部品とは別の印。深い層ほど出やすい。持っていないものは I、持っているものは1つ上の段階だけ
    // （上位版は upFromLayer 層目より深い層でだけ）
    const RL = cfg.relics;
    if (RL) {
      const ri = Math.min(this.layer, RL.chance.length) - 1;
      const pool = Object.keys(RL.list)
        .map((id) => ({ id, lv: (this.relicLv[id] ?? 0) + 1 }))
        .filter(({ id, lv }) => lv <= this.relicMaxLv(id) && (lv === 1 || this.layer >= (RL.upFromLayer ?? 1)));
      if (pool.length && rng() < RL.chance[ri]) {
        const ores = empties();
        if (ores.length) {
          const [c, r] = ores[Math.floor(rng() * ores.length)];
          const pickd = pool[Math.floor(rng() * pool.length)];
          cells[r][c].relic = pickd.id;
          cells[r][c].relicLv = pickd.lv;
        }
      }
    }
    return { cells, version: 0 };
  }

  // その地層の石がもう出るか（cfg.strata の fromStage 以上のステージ）
  hasStrata(id) {
    const S = this.cfg.strata?.[id];
    return Boolean(S && this.stage >= (S.fromStage ?? 1));
  }
  // ステージ n から新しく出る地層の石（レベルアップの夜に知らせる）
  strataFrom(n) {
    return Object.entries(this.cfg.strata ?? {}).filter(([, S]) => S.fromStage === n).map(([id, S]) => ({ id, ...S }));
  }
  // 塊の色：ふだんはその列の割合で赤黄青。混色の鉱石が出るステージなら、一部が混色（材料2色の割合の掛け算）
  pickOreColor(w) {
    const M = this.cfg.strata?.mixedOre;
    if (this.hasStrata('mixedOre') && this.rng() < M.share) {
      const mw = Object.fromEntries(Object.entries(MIX).map(([k, v]) => [v, k.split('+').reduce((p, c) => p * (w[c] ?? 0), 1)]));
      if (Object.values(mw).some((x) => x > 0)) return weightedPick(this.rng, mw);
    }
    return weightedPick(this.rng, w);
  }

  // ----- 塊（同じ色の繋がり） -----
  clusters(board = this.board) {
    if (board._clusters && board._clustersVersion === board.version) return board._clusters;
    const { cols, rows } = this;
    const label = Array.from({ length: rows }, () => new Array(cols).fill(-1));
    const list = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = board.cells[r][c];
        if (!cell.color || cell.broken || label[r][c] !== -1) continue;
        const id = list.length;
        const members = [];
        const stack = [[c, r]];
        label[r][c] = id;
        while (stack.length) {
          const [cc, cr] = stack.pop();
          members.push([cc, cr]);
          for (const [nc, nr] of neighbors(cc, cr, cols, rows)) {
            const n = board.cells[nr][nc];
            if (label[nr][nc] === -1 && !n.broken && n.color === cell.color && !n.geode === !cell.geode) {
              label[nr][nc] = id;
              stack.push([nc, nr]);
            }
          }
        }
        list.push({ id, color: cell.color, cells: members, geode: Boolean(cell.geode), cracked: Boolean(cell.cracked) });
      }
    }
    board._clusters = { list, label };
    board._clustersVersion = board.version;
    return board._clusters;
  }

  // 起爆した場合の連鎖と、各タンクに入る量を計算する（盤面は変えない）
  simulate(col, row, board = this.board) {
    const cell = board.cells[row]?.[col];
    if (!cell || cell.broken) return null;
    const startBurst = Boolean(cell.burst); // 爆ぜ石を直接叩く
    if (!cell.color && !startBurst) return null;
    const { cols, rows } = this;
    const { list, label } = this.clusters(board);
    const reach = this.cfg.jump + 1;

    // 塊から reach マス以内を、岩脈を通らずに広がって触れた別の塊を返す。
    // 同じ色の色の岩脈は溶けて、塊の一部のように伝っていける（距離は増えない）。溶けた岩脈は melts に入る
    const melts = new Map();
    const spread = (cl) => {
      const dist = new Map(cl.cells.map(([c, r]) => [`${c},${r}`, { d: 0, src: [c, r] }]));
      const q = cl.cells.map(([c, r]) => [c, r]);
      const touched = [];
      const melt = ORE_YIELD[cl.color];
      while (q.length) {
        const [c, r] = q.shift();
        const { d, src } = dist.get(`${c},${r}`);
        for (const [nc, nr] of neighbors(c, r, cols, rows)) {
          const k = `${nc},${nr}`;
          const n = board.cells[nr][nc];
          if (dist.has(k)) continue;
          if (n.vein) {
            if (!n.veinColor || !melt.includes(n.veinColor) || d >= reach) continue; // 塊（か溶けた岩脈）にじかに触れている色の岩脈だけ
            dist.set(k, { d, src });
            if (!melts.has(k)) melts.set(k, [nc, nr]);
            q.push([nc, nr]);
            continue;
          }
          if (d >= reach) continue;
          dist.set(k, { d: d + 1, src });
          const id = label[nr][nc];
          if (id !== -1 && id !== cl.id) touched.push({ id, src });
          q.push([nc, nr]);
        }
      }
      return touched;
    };

    const startId = label[row][col];
    const visited = new Set([startId]);
    const queue = startBurst ? [] : [{ id: startId, hop: 0, from: [col, row] }];
    const order = [];
    while (queue.length) {
      const cur = queue.shift();
      const cl = list[cur.id];
      // ひびの入っていない晶洞は、ひびが入るだけ（何も取れず、連鎖もここで止まる）
      const crack = cl.geode && !cl.cracked;
      order.push({ ...cl, hop: cur.hop, from: cur.from, crack });
      if (crack || cur.hop >= this.hops) continue;
      for (const t of spread(cl)) {
        if (visited.has(t.id)) continue;
        visited.add(t.id);
        queue.push({ id: t.id, hop: cur.hop + 1, from: t.src });
      }
    }

    // 爆ぜ石：砕いた塊の隣（か、直接叩いたもの）が爆ぜて、まわり1マスを色に関係なく砕く。隣の爆ぜ石も爆ぜる
    const fired = new Set();
    const bq = [];
    const smashed = [];
    const fire = (c, r, from, hop) => { const k = `${c},${r}`; if (fired.has(k)) return; fired.add(k); bq.push({ c, r, from, hop }); };
    const isBurst = (c, r) => board.cells[r][c].burst && !board.cells[r][c].broken;
    if (startBurst) fire(col, row, [col, row], 0);
    const hit = new Set();
    for (const o of order) for (const [c, r] of o.cells) {
      hit.add(`${c},${r}`);
      if (!o.crack) for (const [nc, nr] of neighbors(c, r, cols, rows)) if (isBurst(nc, nr)) fire(nc, nr, [c, r], o.hop + 1);
    }
    while (bq.length) {
      const b = bq.shift();
      order.push({ color: null, burst: true, cells: [[b.c, b.r]], hop: b.hop, from: b.from });
      // 爆ぜ石から radius マス以内（間に何があっても届く）。近いマスから順に
      const radius = this.cfg.strata?.burst?.radius ?? 1;
      const near = [];
      const seenB = new Set([`${b.c},${b.r}`]);
      let ring = [[b.c, b.r]];
      for (let d = 1; d <= radius; d++) {
        const next = [];
        for (const [c0, r0] of ring) for (const [nc, nr] of neighbors(c0, r0, cols, rows)) {
          const k = `${nc},${nr}`;
          if (seenB.has(k)) continue;
          seenB.add(k);
          next.push([nc, nr]);
        }
        near.push(...next);
        ring = next;
      }
      for (const [nc, nr] of near) {
        const k = `${nc},${nr}`;
        const n = board.cells[nr][nc];
        if (isBurst(nc, nr)) { fire(nc, nr, [b.c, b.r], b.hop + 1); continue; }
        if (n.vein && !melts.has(k) && !hit.has(k)) { hit.add(k); smashed.push([nc, nr]); continue; }
        if (!n.color || n.broken || hit.has(k)) continue;
        hit.add(k);
        order.push({ color: n.color, cells: [[nc, nr]], geode: Boolean(n.geode), crack: Boolean(n.geode && !n.cracked), blast: true, hop: b.hop + 1, from: [b.c, b.r] });
      }
    }

    const deltas = Array.from({ length: this.cfg.columns }, emptyTank);
    // 砕いた鉱石のどれかに隣り合う部品・レリックのマスは、一緒に手に入る
    const seen = new Set();
    const pickups = [];
    let ore = 0;
    for (const o of order) {
      if (o.crack) continue;
      const mult = o.geode ? this.cfg.strata.geode.mult : 1; // ひびの入った晶洞は中身が mult 倍
      for (const [c, r] of o.cells) {
        if (o.color) for (const y of ORE_YIELD[o.color]) deltas[this.columnOf(c)][y] += mult;
        for (const [nc, nr] of neighbors(c, r, cols, rows)) {
          const k = `${nc},${nr}`;
          if (seen.has(k) || !this.hasLoot(nc, nr, board)) continue;
          seen.add(k);
          pickups.push([nc, nr]);
        }
      }
      if (o.color) ore += o.cells.length * mult;
    }
    return { order, deltas, ore, ...this.lootOf(pickups, board), pickups,
      clusterCount: order.filter((o) => !o.burst && !o.blast).length, cracks: order.filter((o) => o.crack).length,
      melts: [...melts.values()], smashed, bursts: order.filter((o) => o.burst).length, blasted: order.filter((o) => o.blast).length };
  }

  // 部品・レリックのマス（まだ取っていないもの）
  hasLoot(c, r, board = this.board) {
    const x = board.cells[r]?.[c];
    return Boolean(x && (x.item || x.relic) && !x.taken);
  }
  lootOf(list, board = this.board) {
    const items = [];
    const relics = [];
    for (const [c, r] of list) {
      const x = board.cells[r][c];
      if (x.item) items.push(x.item);
      if (x.relic) relics.push({ id: x.relic, lv: x.relicLv ?? 1 });
    }
    return { items, relics };
  }
  // 離れた部品・レリックを単独で掘り出したらどうなるか（盤面は変えない）
  simulatePick(col, row, board = this.board) {
    if (!this.hasLoot(col, row, board)) return null;
    const pickups = [[col, row]];
    return { order: [], deltas: Array.from({ length: this.cfg.columns }, emptyTank), ore: 0, ...this.lootOf(pickups, board), pickups, clusterCount: 0, pick: true };
  }

  // ----- 昼の行動 -----
  // 鉱石のマスなら起爆、部品・レリックのマスなら単独で掘り出す（どちらも1手）
  detonate(col, row) {
    if (this.phase !== 'dig' || this.chargesLeft <= 0) return null;
    const res = this.simulate(col, row) ?? this.simulatePick(col, row);
    if (!res) return null;
    for (const o of res.order) for (const [c, r] of o.cells) this.board.cells[r][c][o.crack ? 'cracked' : 'broken'] = true;
    for (const [c, r] of res.pickups) this.board.cells[r][c].taken = true;
    for (const [c, r] of res.melts ?? []) Object.assign(this.board.cells[r][c], { vein: false, melted: true }); // 溶けた色の岩脈は消える
    for (const [c, r] of res.smashed ?? []) Object.assign(this.board.cells[r][c], { vein: false, melted: true }); // 爆ぜ石で壊れた岩脈も消える
    res.deltas.forEach((d, k) => { for (const c of PRIMARIES) this.tanks[k][c] += d[c]; });
    this.inventory.push(...res.items);
    // レリック：手に入れて、枠が空いていればそのまま付ける。持っているものなら強くなる
    for (const { id, lv } of res.relics) this.gainRelic(id, lv);
    this.board.version++;
    this.chargesLeft--;
    // 最後の層で手数を使い切ったら、そのまま作業場の時間へ（12/11 試遊）
    if (this.chargesLeft <= 0 && this.isLastLayer()) this.phase = 'workshop';
    return res;
  }

  // 次の層へ（残りの起爆は捨てる）。最後の層なら掘るのを終えて作業場へ
  nextLayer() {
    if (this.phase !== 'dig') return false;
    if (this.layer >= this.layers) { this.phase = 'workshop'; return true; }
    this.layer++;
    this.board = this.generateBoard();
    this.chargesLeft = this.charges;
    return true;
  }

  isLastLayer() {
    return this.layer >= this.layers;
  }

  // ----- 作業場：部品を置く・外す（掘り終えたあとだけ） -----
  // 置いた部品のコストの合計
  get usedCost() {
    return layoutCost(this.layout, this.cfg);
  }

  // その部品を、コストの上限を超えずに置けるか
  canAfford(type) {
    return this.usedCost + (this.cfg.parts[type]?.cost ?? 0) <= this.costCap;
  }

  // 手持ちの index 番目の部品を置く。colors は色を選ぶ部品の色（['red'] や ['red', 'blue']）
  place(index, x, y, mirror = false, colors = null) {
    if (this.phase === 'night') return false; // 掘っている最中も置ける
    const type = this.inventory[index];
    if (!type || !this.canAfford(type) || !canPlace(this.layout, type, x, y, mirror, this.cfg, null, this.wsHeight)) return false;
    this.inventory.splice(index, 1);
    const p = { id: this.nextPartId++, type, x, y, mirror };
    if (this.cfg.parts[type].colors) p.colors = [...(colors ?? [])];
    this.layout.push(p);
    return true;
  }

  // 置いた部品を外して手持ちに戻す
  remove(id) {
    if (this.phase === 'night') return false;
    const i = this.layout.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this.inventory.push(this.layout[i].type);
    this.layout.splice(i, 1);
    return true;
  }

  // タンクの中身が作業場を通ったあと、ノズルごとにどんな雨になるか
  forecast(tanks = this.tanks, layout = this.layout) {
    const f = flow(tanks, layout, this.cfg, this.wsHeight);
    const fx = this.fx;
    const raw = f.outputs.map((o) => rainOf(o, this.cfg, fx.dirt));
    // 補色：区画の願いの補色の雨は、その区画には効かないが、両隣の雨を増やす（レリックで倍率が上がる）
    const C0 = this.cfg.complement;
    const C = C0 && { perDrop: C0.perDrop * fx.comp, max: C0.max * fx.comp };
    const comp = raw.map(() => 0);
    const compFrom = raw.map(() => []);
    if (C) raw.forEach((r, k) => {
      if (!r || r.amount <= 0 || COMPLEMENT[this.wishes[k]] !== r.color) return;
      const b = Math.min(C.max, r.amount * C.perDrop);
      for (const n of [k - 1, k + 1]) if (n >= 0 && n < raw.length) { comp[n] += b; compFrom[n].push(k); }
    });
    const rains = raw.map((r, k) => {
      if (!r) return r;
      const isComp = C && COMPLEMENT[this.wishes[k]] === r.color && r.amount > 0;
      const rate = this.dupRate + fx.rain + comp[k];
      const out = { ...r, base: r.amount, comp: comp[k], compFrom: compFrom[k], isComp };
      if (rate > 0) { out.amount = Math.floor(r.amount * (1 + rate)); out.bonus = rate; }
      return out;
    });
    return { ...f, rains };
  }

  // 目標の区画数
  get goalPlots() {
    if (this.cfg.stages && this.cfg.goal.swap) return Object.keys(this.cfg.biomes).length;
    return this.cfg.goal.swap ? this.cfg.goal.plots : this.cfg.columns;
  }

  // ----- 夜：雨が降る -----
  endDay() {
    if (this.phase !== 'workshop') return null;
    const before = this.plots.map((_, i) => this.plotState(i));
    const fc = this.forecast();
    const rains = fc.rains;
    rains.forEach((rain, k) => {
      // 願いの色の雨が届かなければ、区画は乾いていく
      this.dry[k] = rain && rain.amount > 0 && rain.color === this.wishes[k] ? 0 : this.dry[k] + 1;
      // 染み込み：ノズルから出た3色の割合へ、その列の地層が寄る（雨にならなかった色も染み込む）
      const before = this.mix[k];
      const nm = this.nextMixOf(k, fc.outputs[k]);
      this.mix[k] = nm.mix;
      this.lastShift[k] = nm.strength > 0 ? { before, after: nm.mix, strength: nm.strength } : null;
      if (!rain) return;
      this.discovered.add(rain.color);
      // 白の雨は、白を願う区画でだけ育つ。ほかの区画では何も起きない（育たず、洗い流しもしない）
      if (rain.color === 'white' && this.wishes[k] !== 'white') return;
      // 設定によっては、願いと違う色の雨も何も起こさない
      if (this.cfg.wrongRainNoEffect && rain.color !== this.wishes[k]) return;
      const p = this.plots[k].rain;
      // 新しい雨は、ほかの色の景色を少し洗い流す
      const wash = rain.amount * this.cfg.washRate;
      for (const c of Object.keys(p)) if (c !== rain.color) p[c] = Math.max(0, p[c] - wash);
      p[rain.color] = (p[rain.color] || 0) + rain.amount;
    });
    // 使われなかった色は rain.carry の割合だけ翌日に残る（今は 0＝残らない）
    // 貯め置き器に入れた分は、減らずにそのまま翌朝のタンクへ
    this.carry = fc.outputs.map((o, k) => {
      const left = leftoverOf(o, rains[k]);
      for (const c of PRIMARIES) left[c] = Math.floor(left[c] * this.cfg.rain.carry) + fc.stored[k][c];
      return left;
    });
    const after = this.plots.map((_, i) => this.plotState(i));
    const G = this.cfg.goal;
    if (G.swap) {
      this.toSwap = after.map((_, k) => k).filter((k) => this.isPlotDone(k));
      this.grownColors = [];
      for (const k of this.toSwap) {
        this.grown++; this.grownDays.push(this.day);
        const c = this.wishes[k];
        // ノルマの色ならジオラマに入る。もうそろっている色なら、かぶりボーナス
        if (this.stageColors.has(c)) { this.dups++; this.grownColors.push({ k, color: c, dup: true }); }
        else { this.stageColors.add(c); (this.diorama[this.stage - 1] ??= []).push(c); this.grownColors.push({ k, color: c, dup: false }); }
      }
      this.stageGrown = this.stageColors.size;
    } else {
      const n = after.filter((_, k) => this.isPlotDone(k)).length;
      while (this.grown < n) { this.grown++; this.grownDays.push(this.day); }
    }
    this.lastLevelUp = null;
    const ST = this.cfg.stages;
    if (ST && G.swap) {
      // ステージクリア（7色そろった）：レベルアップして、翌朝から次のステージ
      if (this.stageColors.size >= this.goalPlots) {
        this.stageDays.push(this.day);
        const gains = this.levelUpFor(this.stage);
        this.lastLevelUp = { stage: this.stage, gains };
        for (const [key, v] of Object.entries(gains)) this[key] += v;
        this.stage++;
        this.stageColors = new Set();
        this.stageGrown = 0;
        this.wishQueue = this.stageOrder(this.stage);
        this.stageReset = true;
        if (!this.cleared && this.stageDays.length >= ST.count) { this.cleared = true; this.clearedDay = this.day; }
      }
    } else if (!this.cleared && this.grown >= this.goalPlots) {
      this.cleared = true;
      this.clearedDay = this.day;
    }
    this.pickFor = this.stageReset ? this.plots.map((_, k) => k) : [...this.toSwap];
    if (ST && G.swap) { this.nextWishes = {}; for (const k of this.pickFor) this.nextWishes[k] = this.nextWish(); }
    else this.nextWishes = this.proposeWishes(this.pickFor, this.stageReset);
    this.phase = 'night';
    this.lastNight = { rains, wishes: [...this.wishes], grownColors: this.grownColors ?? [], sources: fc.sources, outputs: fc.outputs, soak: [...this.lastShift], tanks: this.tanks.map((t) => ({ ...t })), before, after, swapped: [...this.toSwap] };
    return this.lastNight;
  }

  // 区画の今の姿：いちばん多く浴びた雨の色と、その育ち具合
  plotState(i) {
    const rain = this.plots[i].rain;
    const good = Object.entries(rain).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    let color = null;
    let amount = 0;
    if (good.length) [color, amount] = good[0];
    const stages = this.stagesOf(i);
    const stage = stages.filter((t) => amount >= t).length;
    const name = color && stage > 0 ? this.cfg.biomes[color][stage - 1] : '更地';
    const nextAt = stage < stages.length ? stages[stage] : null;
    return { color, amount, stage, name, nextAt };
  }

  // 区画の段階のしきい値（区画の大きさに合わせて増える）
  stagesOf(i) {
    const sc = this.plots[i].scale ?? 1;
    return this.cfg.plotStages.map((t) => Math.round(t * sc));
  }

  // 区画が願いどおりに育ちきったか
  isPlotDone(k) {
    const st = this.plotState(k);
    return st.color === this.wishes[k] && st.stage >= this.cfg.plotStages.length;
  }

  nextDay() {
    if (this.phase !== 'night') return;
    // 新しいステージなら全区画を入れ替える。そうでなければ育ちきった区画だけ
    for (const k of this.pickFor) this.setWish(k, this.nextWishes[k]);
    this.toSwap = [];
    this.pickFor = [];
    this.nextWishes = {};
    this.stageReset = false;
    // 置いた部品は手持ちに戻す（翌日は置き直す）
    if (this.cfg.workshop.clearAfterRain) {
      this.inventory.push(...this.layout.map((p) => p.type));
      this.layout = [];
    }
    this.day++;
    this.startDay();
  }

  // デバッグ用：今のステージを飛ばして次のステージへ。レベルアップのごほうびはつく（ジオラマ・日数の記録には入らない）
  // 夜（願いの入れ替えを準備中）は使えない
  debugStageUp() {
    const ST = this.cfg.stages;
    if (!ST || this.stage >= ST.count || this.phase === 'night') return false;
    const gains = this.levelUpFor(this.stage);
    for (const [key, v] of Object.entries(gains)) this[key] += v;
    if (this.phase === 'dig') this.chargesLeft += gains.charges ?? 0;
    this.stage++;
    this.stageColors = new Set();
    this.stageGrown = 0;
    this.wishQueue = this.stageOrder(this.stage);
    for (let k = 0; k < this.wishes.length; k++) this.setWish(k, this.nextWish());
    this.debugUsed = true;
    return true;
  }

  // デバッグ用：大地ボーナス（かぶりボーナス）を1つ足す
  debugAddBonus() {
    this.dups++;
    this.debugUsed = true;
  }

  startDay() {
    this.phase = 'dig';
    this.layer = 1;
    this.tanks = this.carry.map((t) => ({ ...t }));
    this.chargesLeft = this.charges;
    this.board = this.generateBoard();
  }

  // score(結果) が最大の起爆位置。同じ塊のどこを押しても結果は同じなので塊ごとに1回だけ計算する
  bestMove(score, board = this.board) {
    let best = null;
    let bestScore = -Infinity;
    const starts = this.clusters(board).list.map((cl) => cl.cells[0]);
    // 爆ぜ石は直接叩ける
    board.cells.forEach((row, r) => row.forEach((x, c) => { if (x.burst && !x.broken) starts.push([c, r]); }));
    for (const [c, r] of starts) {
      const s = this.simulate(c, r, board);
      const v = score(s);
      if (v > bestScore) { bestScore = v; best = { ...s, col: c, row: r, score: v }; }
    }
    return best;
  }
}

export { sumOf };
