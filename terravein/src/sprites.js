/**
 * HD-2D ドット絵スプライト描画モジュール（Phase 1）
 * 採掘師（2フレームトコトコ歩行＋頭上山盛り運搬）・住民・地層の化石／木の根など。
 * 後から外部スプライトシートへ差し替え可能な独立インターフェース。
 */

function drawPixelPattern(ctx, pattern, palette, cx, cy, scale = 3, flipX = false) {
  const rows = pattern.length;
  const cols = pattern[0].length;
  const ox = Math.round(cx - (cols * scale) / 2);
  const oy = Math.round(cy - (rows * scale) / 2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = pattern[r][c];
      const color = palette[ch];
      if (!color) continue;
      const drawCol = flipX ? cols - 1 - c : c;
      ctx.fillStyle = color;
      ctx.fillRect(ox + drawCol * scale, oy + r * scale, scale, scale);
    }
  }
}

const MINER_WALK_A = [
  '..YYYY..',
  '.YYYYYY.',
  '.YSSSY..',
  '..BBBB..',
  '.BBBBBB.',
  '..BBBB..',
  '.DD..DD.',
  'DD....DD',
];

const MINER_WALK_B = [
  '..YYYY..',
  '.YYYYYY.',
  '.YSSSY..',
  '..BBBB..',
  '.BBBBBB.',
  '..BBBB..',
  '..DDDD..',
  '..DD.DD.',
];

const MINER_CARRY_A = [
  '.CYYYYC.',
  '.YYYYYY.',
  '.YSSSY..',
  '.CBBBBC.',
  '..BBBB..',
  '..BBBB..',
  '.DD..DD.',
  'DD....DD',
];

const MINER_CARRY_B = [
  '.CYYYYC.',
  '.YYYYYY.',
  '.YSSSY..',
  '.CBBBBC.',
  '..BBBB..',
  '..BBBB..',
  '..DDDD..',
  '..DD.DD.',
];

// 採掘師の万歳ポーズ（クリア時の万歳三唱！）
const MINER_CHEER = [
  'C.YYYY.C',
  'CYYYYYYC',
  '.YSSSY..',
  '..BBBB..',
  '..BBBB..',
  '..BBBB..',
  '.DD..DD.',
  '..D..D..',
];

const VILLAGER_A = [
  '..HHHH..',
  '.HSSSSH.',
  '..SSSS..',
  '.CCCCCC.',
  '.CCCCCC.',
  '..CCCC..',
  '..DD.DD.',
  '..DD.DD.',
];

const VILLAGER_CHEER = [
  '..HHHH..',
  'C.SSSS.C',
  'C.SSSS.C',
  '.CCCCCC.',
  '..CCCC..',
  '..CCCC..',
  '.DD..DD.',
  '..D..D..',
];

// 地層に埋まっている小さなアンモナイト化石（7x7）
const FOSSIL_AMMONITE = [
  '..LLL..',
  '.LDDDL.',
  'LDLLLDL',
  'LDLDDDL',
  'LDLLDDL',
  '.LDDDL.',
  '..LLL..',
];

// ゴツゴツした鉱石（原石＋尖った宝石結晶）ドット絵（6x5）
const ORE_CHUNK_PATTERN = [
  '..LL..',
  '.LBBL.',
  'RBBBB.',
  'RBBDD.',
  '.RRRR.',
];

/**
 * 掘り出した「鉱石（原石＆宝石結晶）」のドット絵を描画
 */
export function drawOreChunkSprite(ctx, cx, cy, colorObj, scale = 2.5) {
  if (!colorObj) return;
  drawPixelPattern(
    ctx,
    ORE_CHUNK_PATTERN,
    {
      L: colorObj.light || '#ffffff',
      B: colorObj.base || '#cccccc',
      D: colorObj.dark || '#444444',
      R: '#4a434d', // 母岩の石かけら
    },
    cx,
    cy,
    scale,
    false
  );
}

/**
 * 採掘師ドットキャラを描画（トコトコ2フレーム歩行＋頭上山盛り鉱石対応！）
 */
export function drawMinerSprite(
  ctx,
  x,
  y,
  {
    flipX = false,
    walkFrame = 0,
    cheering = false,
    carryColors = [], // 頭上に積んだ鉱石の色配列（1〜3個）
    helmetColor = '#f3ca72',
    suitColor = '#4f7ea8',
    scale = 3,
  } = {}
) {
  const isCarrying = carryColors && carryColors.length > 0;
  const pattern = cheering
    ? MINER_CHEER
    : isCarrying
      ? (walkFrame % 2 === 0 ? MINER_CARRY_A : MINER_CARRY_B)
      : (walkFrame % 2 === 0 ? MINER_WALK_A : MINER_WALK_B);

  const palette = {
    Y: helmetColor,
    S: '#f7d6b8',
    B: suitColor,
    C: '#e8c49a', // 持ち上げる手
    D: '#242736',
  };

  drawPixelPattern(ctx, pattern, palette, x, y, scale, flipX);

  // 頭上に山盛り抱えた「ゴツゴツした鉱石（原石）」を描画（最大3個！）
  if (isCarrying) {
    const stack = carryColors.slice(0, 3);
    const offsets = [
      { dx: 0, dy: -5.4 * scale },
      { dx: -1.7 * scale, dy: -6.8 * scale },
      { dx: 1.7 * scale, dy: -6.8 * scale },
    ];
    stack.forEach((colObj, idx) => {
      const off = offsets[idx];
      drawOreChunkSprite(ctx, x + off.dx, y + off.dy, colObj, Math.max(2, scale * 0.72));
    });
  }
}

/**
 * ★ つるはしを持って掘削するドット絵の採掘師（振り上げ → 力強く振り下ろし！）
 */
export function drawMinerPickaxeSprite(
  ctx,
  x,
  y,
  {
    flipX = false,
    swingPhase = 0, // 0..1 (<0.42: 振り上げ, >=0.42: 振り下ろし)
    helmetColor = '#f3ca72',
    suitColor = '#4f7ea8',
    scale = 3,
  } = {}
) {
  const s = scale;
  const dir = flipX ? -1 : 1;
  const swingingDown = swingPhase >= 0.42;

  // 採掘師本体を描画
  drawMinerSprite(ctx, x, y, {
    flipX,
    walkFrame: swingingDown ? 0 : 1,
    helmetColor,
    suitColor,
    scale: s,
  });

  // ドット絵つるはし（木の柄＋鉄の銀刃＆キラッとハイライト）
  const px = Math.round(x);
  const py = Math.round(y);
  if (!swingingDown) {
    // 頭上後方へ高く振り上げた状態！
    const hx = px - dir * 3 * s;
    const hy = py - 5 * s;
    // 木の柄（斜め）
    ctx.fillStyle = '#7d502e';
    ctx.fillRect(hx, hy, s, s);
    ctx.fillRect(hx - dir * s, hy - s, s, s);
    ctx.fillRect(hx - dir * 2 * s, hy - 2 * s, s, s);
    ctx.fillRect(hx - dir * 3 * s, hy - 3 * s, s, s);
    // つるはしの鉄刃（大きく弧を描くドット）
    const bx = hx - dir * 3 * s;
    const by = hy - 3 * s;
    ctx.fillStyle = '#5c667a';
    ctx.fillRect(bx - s, by - 2 * s, 3 * s, s);
    ctx.fillRect(bx - 2 * s, by - s, 5 * s, s);
    ctx.fillStyle = '#d8e4f5';
    ctx.fillRect(bx - s, by - 2 * s, 2 * s, s);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx, by - 2 * s, s, s);
  } else {
    // 前方下へ力強く振り下ろした状態！
    const hx = px + dir * 3 * s;
    const hy = py - s;
    // 木の柄（斜め前へ）
    ctx.fillStyle = '#7d502e';
    ctx.fillRect(hx, hy, s, s);
    ctx.fillRect(hx + dir * s, hy + s, s, s);
    ctx.fillRect(hx + dir * 2 * s, hy + 2 * s, s, s);
    ctx.fillRect(hx + dir * 3 * s, hy + 2 * s, s, s);
    // つるはしの鉄刃（地面へザクッ！）
    const bx = hx + dir * 3 * s;
    const by = hy + 2 * s;
    ctx.fillStyle = '#5c667a';
    ctx.fillRect(bx, by - 2 * s, s, 5 * s);
    ctx.fillRect(bx + dir * s, by - s, s, 4 * s);
    ctx.fillStyle = '#d8e4f5';
    ctx.fillRect(bx + dir * s, by - s, s, 2 * s);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx + dir * s, by + 2 * s, s, s);
  }
}

/**
 * 住民ドットキャラを描画（大地エリア）
 */
export function drawVillagerSprite(
  ctx,
  x,
  y,
  { cheering = false, shirtColor = '#e88b76', hairColor = '#5a3b2e', scale = 3 } = {}
) {
  const palette = {
    H: hairColor,
    S: '#f7d6b8',
    C: shirtColor,
    D: '#2d3142',
  };
  drawPixelPattern(ctx, cheering ? VILLAGER_CHEER : VILLAGER_A, palette, x, y, scale, false);
}

/**
 * 地層に埋まっている小さなアンモナイト化石を描画
 */
export function drawFossilSprite(ctx, x, y, scale = 3) {
  drawPixelPattern(
    ctx,
    FOSSIL_AMMONITE,
    {
      L: 'rgba(232, 218, 190, 0.55)',
      D: 'rgba(55, 42, 34, 0.5)',
    },
    x,
    y,
    scale,
    false
  );
}

// 温かい灯りのともる採掘師の小屋（14x11）
const COTTAGE_PATTERN = [
  '.....RRRR.....',
  '....RRRRRR....',
  '...RRRRRRRR...',
  '..RRRRRRRRRR..',
  '.RRRRRRRRRRRR.',
  '..WWWWWWWWWW..',
  '..WGGWWDDWWW..',
  '..WGGWWDDWWW..',
  '..WWWWWDDWWW..',
  '..BBBBBBBBBB..',
];

const TREE_PATTERN = [
  '...LLL...',
  '..LLLLL..',
  '.LLGGGLL.',
  '.LGGGGGL.',
  '..GGGGG..',
  '...TTT...',
  '...TTT...',
];

const CAMPFIRE_A = [
  '...Y...',
  '..OYO..',
  '.OYYYO.',
  '.ROOOR.',
  'BB...BB',
];

const CAMPFIRE_B = [
  '..Y....',
  '..OYO..',
  '.OYYYO.',
  '.RROOR.',
  'BB...BB',
];

/** 右側拠点：温かい灯りのドット絵小屋を描画 */
export function drawCottageSprite(ctx, x, y, { roofColor = '#a8524c', wallColor = '#d4c3a3', scale = 4 } = {}) {
  drawPixelPattern(
    ctx,
    COTTAGE_PATTERN,
    {
      R: roofColor,
      W: wallColor,
      G: '#ffdf85', // 温かい窓明かり
      D: '#5e3d28', // 木の扉
      B: '#59505e', // 石の土台
    },
    x,
    y,
    scale,
    false
  );
}

/** 右側拠点：ドット絵の木を描画 */
export function drawTreeSprite(ctx, x, y, { leafLight = '#68b88a', leafDark = '#3a7a5c', scale = 4 } = {}) {
  drawPixelPattern(
    ctx,
    TREE_PATTERN,
    {
      L: leafLight,
      G: leafDark,
      T: '#6b4730',
    },
    x,
    y,
    scale,
    false
  );
}

/** 右側拠点：パチパチ揺れる焚き火を描画 */
export function drawCampfireSprite(ctx, x, y, frame = 0, scale = 4) {
  drawPixelPattern(
    ctx,
    frame % 2 === 0 ? CAMPFIRE_A : CAMPFIRE_B,
    {
      Y: '#fff4a8',
      O: '#ff9d42',
      R: '#e04f38',
      B: '#593a24',
    },
    x,
    y,
    scale,
    false
  );
}

// 壁掛けたいまつ（2フレーム揺らめき）
const TORCH_A = [
  '..Y..',
  '.OYO.',
  '.ROO.',
  '..W..',
  '..W..',
  '..B..',
];

const TORCH_B = [
  '.Y...',
  '.OYO.',
  '.OOR.',
  '..W..',
  '..W..',
  '..B..',
];

// 吊りカンテラ
const LANTERN_PATTERN = [
  '..M..',
  '.MMM.',
  '.MGY.',
  '.MYY.',
  '.MMM.',
];

// 採掘師の作業台・ツルハシ立て
const WORKBENCH_PATTERN = [
  '..P...C...',
  '.PPP..C...',
  '..P.......',
  'TTTTTTTTTT',
  '.W......W.',
  '.W..BB..W.',
  '.W..BB..W.',
];

/** 壁掛けたいまつを描画 */
export function drawTorchSprite(ctx, x, y, frame = 0, scale = 3) {
  drawPixelPattern(
    ctx,
    frame % 2 === 0 ? TORCH_A : TORCH_B,
    {
      Y: '#fff6b8',
      O: '#ff9c3b',
      R: '#de4c32',
      W: '#70492e',
      B: '#3d281a',
    },
    x,
    y,
    scale,
    false
  );
}

/** 吊りカンテラを描画 */
export function drawLanternSprite(ctx, x, y, scale = 3) {
  drawPixelPattern(
    ctx,
    LANTERN_PATTERN,
    {
      M: '#463936',
      G: '#ffcf66',
      Y: '#fff7c4',
    },
    x,
    y,
    scale,
    false
  );
}

/** 作業台＆道具を描画 */
export function drawWorkbenchSprite(ctx, x, y, scale = 3) {
  drawPixelPattern(
    ctx,
    WORKBENCH_PATTERN,
    {
      P: '#c8d4e6',
      C: '#f3ca72',
      T: '#8c5d3c',
      W: '#5e3c25',
      B: '#44364a',
    },
    x,
    y,
    scale,
    false
  );
}

/**
 * 作業場の棚・床に「直接山盛り積み上がる鉱石の山」（木箱なし・0個のときは何も描かない！）
 */
export function drawOreCrateSprite(
  ctx,
  cx,
  cy,
  { colorDef, amount = 0, scale = 2 } = {}
) {
  if (amount <= 0 || !colorDef) return;
  const s = scale;
  const baseY = Math.round(cy + 14 * s);

  // 山のサイズに応じた接地シャドウ
  const level = amount >= 90 ? 5 : amount >= 60 ? 4 : amount >= 35 ? 3 : amount >= 16 ? 2 : 1;
  const shadowW = (18 + level * 4) * s;
  ctx.fillStyle = 'rgba(4, 3, 10, 0.52)';
  ctx.fillRect(Math.round(cx - shadowW / 2), baseY - s, shadowW, 3 * s);

  // 下段〜上段のピラミッド状に、母岩混じりの宝石原石が直接ゴロゴロ山盛りになる！
  const rows = [
    { count: 6, yOff: -3 * s },
    { count: 5, yOff: -7 * s },
    { count: 4, yOff: -11 * s },
    { count: 3, yOff: -15 * s },
    { count: 2, yOff: -19 * s },
  ];

  for (let r = 0; r < level; r++) {
    const cfg = rows[r];
    const span = cfg.count * 4.5 * s;
    const startX = Math.round(cx - span / 2);
    for (let i = 0; i < cfg.count; i++) {
      const gx = Math.round(startX + i * 4.5 * s + ((r + i) % 2) * s);
      const gy = baseY + cfg.yOff + (i % 2 === 0 ? 0 : s);
      // 少し母岩をまとったゴツゴツ原石ドット
      ctx.fillStyle = '#3d3640';
      ctx.fillRect(gx - s, gy + s, 5 * s, 3 * s);
      ctx.fillStyle = colorDef.dark;
      ctx.fillRect(gx - s, gy, 4 * s, 3 * s);
      ctx.fillStyle = colorDef.base;
      ctx.fillRect(gx, gy - s, 3 * s, 3 * s);
      ctx.fillStyle = colorDef.light;
      ctx.fillRect(gx, gy - s, s, s);
    }
  }
}

/** 縦穴エレベーターの木製ゴンドラ（カンテラ付き！） */
export function drawElevatorCabSprite(ctx, cx, cy, scale = 3) {
  const s = scale;
  const w = 16 * s;
  const h = 18 * s;
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2);

  // 屋根と支柱
  ctx.fillStyle = '#3d2719';
  ctx.fillRect(left - s, top, w + 2 * s, 2 * s);
  ctx.fillStyle = '#6b452a';
  ctx.fillRect(left, top + 2 * s, 2 * s, h - 4 * s);
  ctx.fillRect(left + w - 2 * s, top + 2 * s, 2 * s, h - 4 * s);
  // 奥の格子
  ctx.fillStyle = 'rgba(42, 28, 20, 0.72)';
  ctx.fillRect(left + 2 * s, top + 2 * s, w - 4 * s, h - 5 * s);
  // 床板
  ctx.fillStyle = '#805334';
  ctx.fillRect(left - s, top + h - 3 * s, w + 2 * s, 3 * s);
  // 天井に吊るされた小さなカンテラ
  ctx.fillStyle = '#ffdf78';
  ctx.fillRect(Math.round(cx - s), top + 3 * s, 2 * s, 3 * s);
  ctx.fillStyle = '#fff9d6';
  ctx.fillRect(Math.round(cx - s * 0.5), top + 4 * s, s, s);
}

/**
 * 顔料加工場（上段）：ガラスの顔料タンク＋ミキサー歯車＋圧送パイプ
 */
export function drawPigmentMachineSprite(
  ctx,
  cx,
  cy,
  { activeColorDefs = [], pumping = false, phase = 0, scale = 3 } = {}
) {
  const s = scale;
  const baseLeft = Math.round(cx - 24 * s);
  const baseY = Math.round(cy + 14 * s);

  // 土台の木＆鉄フレーム
  ctx.fillStyle = '#241812';
  ctx.fillRect(baseLeft - s, baseY - 9 * s, 50 * s, 10 * s);
  ctx.fillStyle = '#5c3b24';
  ctx.fillRect(baseLeft, baseY - 8 * s, 48 * s, 8 * s);
  ctx.fillStyle = '#875a38';
  ctx.fillRect(baseLeft, baseY - 8 * s, 48 * s, 2 * s);

  // 3連ガラス顔料タンク（中身がチャプチャプ揺れる！）
  const tankOffsets = [-15, 0, 15];
  tankOffsets.forEach((offX, i) => {
    const tx = Math.round(cx + offX * s - 5 * s);
    const ty = baseY - 26 * s;
    const cDef = activeColorDefs[i % Math.max(1, activeColorDefs.length)] || null;

    // 金属キャップ（上下）
    ctx.fillStyle = '#474f63';
    ctx.fillRect(tx - s, ty - 2 * s, 12 * s, 2 * s);
    ctx.fillRect(tx - s, ty + 18 * s, 12 * s, 2 * s);
    ctx.fillStyle = '#9aa6bd';
    ctx.fillRect(tx, ty - 2 * s, 4 * s, s);

    // ガラス胴体
    ctx.fillStyle = 'rgba(28, 36, 54, 0.82)';
    ctx.fillRect(tx, ty, 10 * s, 18 * s);

    // 中の顔料液
    if (cDef) {
      const wave = pumping ? Math.round(Math.sin(phase * 12 + i * 2) * 2) * s : Math.round(Math.sin(phase * 3 + i) * 1) * s;
      const liqH = Math.max(4 * s, 12 * s + wave);
      const liqY = ty + 18 * s - liqH;
      ctx.fillStyle = cDef.dark;
      ctx.fillRect(tx + s, liqY, 8 * s, liqH);
      ctx.fillStyle = cDef.base;
      ctx.fillRect(tx + s, liqY, 6 * s, liqH - s);
      ctx.fillStyle = cDef.light;
      ctx.fillRect(tx + 2 * s, liqY, 3 * s, 2 * s);
    }

    // ガラスのハイライト筋
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(tx + s, ty + 2 * s, s, 12 * s);
  });

  // 横連絡パイプ＆回転歯車
  ctx.fillStyle = '#7c879e';
  ctx.fillRect(baseLeft + 2 * s, baseY - 14 * s, 44 * s, 2 * s);
  ctx.fillStyle = '#b4bfd4';
  ctx.fillRect(baseLeft + 2 * s, baseY - 14 * s, 44 * s, s);

  const gearX = Math.round(cx + 25 * s);
  const gearY = baseY - 13 * s;
  const gStep = Math.floor(phase * (pumping ? 10 : 2)) % 2;
  ctx.fillStyle = '#d4a359';
  ctx.fillRect(gearX - 3 * s, gearY - 3 * s, 6 * s, 6 * s);
  ctx.fillStyle = '#f3ca72';
  if (gStep === 0) {
    ctx.fillRect(gearX - 4 * s, gearY - s, 8 * s, 2 * s);
    ctx.fillRect(gearX - s, gearY - 4 * s, 2 * s, 8 * s);
  } else {
    ctx.fillRect(gearX - 3 * s, gearY - 3 * s, 2 * s, 2 * s);
    ctx.fillRect(gearX + s, gearY + s, 2 * s, 2 * s);
    ctx.fillRect(gearX + s, gearY - 3 * s, 2 * s, 2 * s);
    ctx.fillRect(gearX - 3 * s, gearY + s, 2 * s, 2 * s);
  }
  ctx.fillStyle = '#3b291c';
  ctx.fillRect(gearX - s, gearY - s, 2 * s, 2 * s);
}

/**
 * 地表の顔料ポンプ吹き出し口（ポンポン撃つときに反動で伸縮！）
 */
export function drawPumpNozzleSprite(ctx, cx, groundY, { recoil = 0, scale = 3 } = {}) {
  const s = scale;
  const compress = Math.round(recoil * 3 * s);
  const baseH = 12 * s - compress;
  const topY = Math.round(groundY - baseH);

  // 土台フランジ
  ctx.fillStyle = '#383e4d';
  ctx.fillRect(Math.round(cx - 7 * s), groundY - 3 * s, 14 * s, 4 * s);
  ctx.fillStyle = '#8b96ad';
  ctx.fillRect(Math.round(cx - 6 * s), groundY - 3 * s, 12 * s, s);

  // ポンプ筒（少し左斜めに顔料を吹き出す可愛いラッパ口）
  ctx.fillStyle = '#5c667d';
  ctx.fillRect(Math.round(cx - 4 * s), topY, 8 * s, baseH);
  ctx.fillStyle = '#a6b3cc';
  ctx.fillRect(Math.round(cx - 3 * s), topY, 2 * s, baseH);

  // 吹き出し口リング（真鍮アクセント）
  ctx.fillStyle = '#b8833e';
  ctx.fillRect(Math.round(cx - 6 * s), topY - 2 * s, 12 * s, 3 * s);
  ctx.fillStyle = '#f3ca72';
  ctx.fillRect(Math.round(cx - 5 * s), topY - 2 * s, 6 * s, s);
}

/**
 * シャワー管の右端・地上側に付く「住人用ホッパー投入口」
 * - 真下の「2又合流ジョイント（drawShowerJunctionSprite）」へ上から合流する。
 * - 将来、住人スキルの成長によって特殊な何かを投入すると翌朝に地層変化が起きる！
 */
export function drawHopperSprite(ctx, cx, junctionY, { activeColorDef = null, pulse = 0, scale = 2 } = {}) {
  const s = scale;
  const x = Math.round(cx);
  const y = Math.round(junctionY);
  const bump = Math.round(pulse * 2 * s);
  const topY = y - 16 * s - bump;

  // 1. 2又ジョイントへ繋がる太めの縦ガラス首管
  ctx.fillStyle = 'rgba(182, 224, 250, 0.34)';
  ctx.fillRect(x - 5 * s, y - 9 * s, 10 * s, 5 * s);
  ctx.fillStyle = '#8592ad';
  ctx.fillRect(x - 6 * s, y - 9 * s, s, 5 * s);
  ctx.fillRect(x + 5 * s, y - 9 * s, s, 5 * s);
  ctx.fillStyle = 'rgba(244, 252, 255, 0.72)';
  ctx.fillRect(x - 3 * s, y - 9 * s, 2 * s, 5 * s);

  // 2. 幅広じょうご本体（欠片がこんもり山盛りに積もるワイドホッパー）
  ctx.fillStyle = '#4f5a70';
  ctx.fillRect(x - 13 * s, topY + 4 * s, 26 * s, 3 * s);
  ctx.fillStyle = '#68758f';
  ctx.fillRect(x - 12 * s, topY + 4 * s, 22 * s, 2 * s);

  ctx.fillStyle = '#5c6880';
  ctx.fillRect(x - 18 * s, topY + s, 36 * s, 3 * s);
  ctx.fillStyle = '#8695b2';
  ctx.fillRect(x - 17 * s, topY + s, 28 * s, 2 * s);
  ctx.fillStyle = '#b4c2db';
  ctx.fillRect(x - 15 * s, topY + s, 10 * s, s);

  // 3. 幅広真鍮の上縁リム（くっきりハイライト）
  ctx.fillStyle = '#9c6a32';
  ctx.fillRect(x - 21 * s, topY - s, 42 * s, 2 * s);
  ctx.fillStyle = '#d49e4e';
  ctx.fillRect(x - 20 * s, topY - s, 40 * s, s);
  ctx.fillStyle = '#fae096';
  ctx.fillRect(x - 18 * s, topY - s, 18 * s, s);

  // 4. 投入中の光る雫（住人が何かを入れたときキラッと輝く）
  if (activeColorDef && pulse > 0.05) {
    ctx.fillStyle = activeColorDef.base;
    ctx.fillRect(x - 5 * s, topY - 2 * s, 10 * s, s);
    ctx.fillStyle = activeColorDef.light;
    ctx.fillRect(x - 3 * s, topY - 2 * s, 4 * s, s);
  }
}

/**
 * シャワー管の右端にある「2又合流ジョイント（Y字／T字真鍮バルブ）」
 * - 下：地下の作業場ポンプから直接伸びてくるガラス圧送管
 * - 上：地上の住人ホッパー投入口
 * - 左：大地＆地層へ伸びるメインの透明ガラスシャワー管
 */
export function drawShowerJunctionSprite(
  ctx,
  cx,
  pipeY,
  { activeColorDef = null, pumping = false, scale = 2 } = {}
) {
  const s = scale;
  const x = Math.round(cx);
  const y = Math.round(pipeY);

  // 1. 下（作業場ポンプ側）＆上（住人ホッパー側）＆左（シャワー管側）の真鍮フランジ口
  ctx.fillStyle = '#7d5224';
  ctx.fillRect(x - 5 * s, y - 6 * s, 10 * s, 12 * s); // 本体ベース
  ctx.fillRect(x - 8 * s, y - 4 * s, 3 * s, 8 * s);   // 左フランジ（シャワー管側）
  ctx.fillRect(x - 4 * s, y - 8 * s, 8 * s, 2 * s);   // 上フランジ（住人ホッパー側）
  ctx.fillRect(x - 4 * s, y + 6 * s, 8 * s, 2 * s);   // 下フランジ（作業場ポンプ側）

  // 2. 真鍮本体の明るい面＆ハイライト
  ctx.fillStyle = pumping ? '#e6b25c' : '#c99344';
  ctx.fillRect(x - 4 * s, y - 5 * s, 8 * s, 10 * s);
  ctx.fillRect(x - 7 * s, y - 3 * s, 3 * s, 6 * s);
  ctx.fillStyle = '#fae096';
  ctx.fillRect(x - 4 * s, y - 5 * s, 6 * s, 2 * s);
  ctx.fillRect(x - 7 * s, y - 3 * s, 2 * s, 2 * s);
  ctx.fillRect(x - 3 * s, y - 8 * s, 4 * s, s);
  ctx.fillRect(x - 3 * s, y + 6 * s, 4 * s, s);

  // 3. 中央の澄んだガラス合流窓（流れている顔料の色が透けて光る！）
  ctx.fillStyle = '#3d4c63';
  ctx.fillRect(x - 3 * s, y - 3 * s, 6 * s, 6 * s);
  if (activeColorDef) {
    ctx.fillStyle = activeColorDef.dark;
    ctx.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s);
    ctx.fillStyle = activeColorDef.base;
    ctx.fillRect(x - 2 * s, y - 2 * s, 3 * s, 3 * s);
    ctx.fillStyle = activeColorDef.light;
    ctx.fillRect(x - 2 * s, y - 2 * s, 2 * s, s);
  } else {
    ctx.fillStyle = '#8ec5e8';
    ctx.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s);
    ctx.fillStyle = '#dff5ff';
    ctx.fillRect(x - 2 * s, y - 2 * s, 2 * s, s);
  }
}

/**
 * 透明ガラスシャワー管に取り付けられた「上下両向きシャワーヘッド」（ダイヤル廃止・クリアドット絵統一版）
 * - 面の澄んだ真鍮カラー＋澄んだガラス覗き窓＋上下の繊細なノズルで全体テイストと完全統一！
 * - 噴射時は真鍮がほのかに明るく輝き、中央ガラス窓に散布中の顔料色が透ける。
 */
export function drawShowerHeadSprite(
  ctx,
  cx,
  pipeY,
  {
    curColorDef = null,
    spraying = false,
    scale = 2,
  } = {}
) {
  const s = scale;
  const x = Math.round(cx);
  const y = Math.round(pipeY);

  // 1. パイプ中央の真鍮ジョイントカラー（黒ベタを避けた温かい茶影＋澄んだ真鍮面）
  ctx.fillStyle = '#6e4720';
  ctx.fillRect(x - 6 * s, y - 4 * s, 12 * s, 8 * s);
  ctx.fillStyle = spraying ? '#e0ab58' : '#b8833e';
  ctx.fillRect(x - 5 * s, y - 3 * s, 10 * s, 6 * s);
  ctx.fillStyle = '#f7da8c';
  ctx.fillRect(x - 5 * s, y - 3 * s, 10 * s, s);

  // 左右の細い真鍮留めリング
  ctx.fillStyle = '#9c6a32';
  ctx.fillRect(x - 7 * s, y - 3 * s, s, 6 * s);
  ctx.fillRect(x + 6 * s, y - 3 * s, s, 6 * s);

  // 中央の小さなガラス覗き窓（散布中の色または澄んだ水色ガラスが覗く）
  ctx.fillStyle = '#3b495e';
  ctx.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s);
  if (curColorDef) {
    ctx.fillStyle = curColorDef.base;
    ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
    ctx.fillStyle = curColorDef.light;
    ctx.fillRect(x - s, y - s, s, s);
  } else {
    ctx.fillStyle = '#9ad0f0';
    ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
    ctx.fillStyle = '#eef9ff';
    ctx.fillRect(x - s, y - s, s, s);
  }

  // 2A. 上向きシャワーヘッド（大地へかける）
  ctx.fillStyle = '#535d73';
  ctx.fillRect(x - 2 * s, y - 7 * s, 4 * s, 3 * s);
  ctx.fillStyle = '#8d9cb8';
  ctx.fillRect(x - s, y - 7 * s, s, 3 * s);
  // ノズル傘
  ctx.fillStyle = spraying ? '#e6b25c' : '#6c7994';
  ctx.fillRect(x - 6 * s, y - 9 * s, 12 * s, 2 * s);
  ctx.fillStyle = spraying ? '#fae096' : '#a4b3cf';
  ctx.fillRect(x - 5 * s, y - 9 * s, 8 * s, s);
  // 噴射口スリット＆光るノズル穴
  ctx.fillStyle = '#3c4559';
  ctx.fillRect(x - 5 * s, y - 10 * s, 10 * s, s);
  ctx.fillStyle = spraying && curColorDef ? curColorDef.light : '#d6ebfa';
  ctx.fillRect(x - 4 * s, y - 10 * s, s, s);
  ctx.fillRect(x - s, y - 10 * s, 2 * s, s);
  ctx.fillRect(x + 3 * s, y - 10 * s, s, s);

  // 2B. 下向きシャワーヘッド（地表＆地層へかける）
  ctx.fillStyle = '#535d73';
  ctx.fillRect(x - 2 * s, y + 4 * s, 4 * s, 3 * s);
  ctx.fillStyle = '#8d9cb8';
  ctx.fillRect(x - s, y + 4 * s, s, 3 * s);
  // ノズル傘
  ctx.fillStyle = spraying ? '#e6b25c' : '#6c7994';
  ctx.fillRect(x - 6 * s, y + 7 * s, 12 * s, 2 * s);
  ctx.fillStyle = spraying ? '#fae096' : '#a4b3cf';
  ctx.fillRect(x - 5 * s, y + 7 * s, 8 * s, s);
  // 噴射口スリット＆光るノズル穴
  ctx.fillStyle = '#3c4559';
  ctx.fillRect(x - 5 * s, y + 9 * s, 10 * s, s);
  ctx.fillStyle = spraying && curColorDef ? curColorDef.light : '#d6ebfa';
  ctx.fillRect(x - 4 * s, y + 9 * s, s, s);
  ctx.fillRect(x - s, y + 9 * s, 2 * s, s);
  ctx.fillRect(x + 3 * s, y + 9 * s, s, s);
}

/**
 * 休憩所の木製ベッド（夜は採掘師が布団に潜って寝る！）
 */
export function drawBedSprite(
  ctx,
  cx,
  floorY,
  { sleeping = false, helmetColor = '#f3ca72', blanketColor = '#5878a8', scale = 3 } = {}
) {
  const s = scale;
  const left = Math.round(cx - 11 * s);
  const top = Math.round(floorY - 8 * s);

  // 木のベッドフレーム（頭板・足板・床板）
  ctx.fillStyle = '#3d2618';
  ctx.fillRect(left, top - 3 * s, 2 * s, 11 * s);
  ctx.fillRect(left + 20 * s, top, 2 * s, 8 * s);
  ctx.fillStyle = '#6b452a';
  ctx.fillRect(left, top + 4 * s, 22 * s, 3 * s);

  // マットレス＆枕
  ctx.fillStyle = '#e8dfd1';
  ctx.fillRect(left + 2 * s, top + 2 * s, 18 * s, 2 * s);
  ctx.fillStyle = '#fff9ee';
  ctx.fillRect(left + 2 * s, top, 4 * s, 2 * s);

  if (sleeping) {
    // 採掘師の顔とナイトキャップ／ヘルメット脇置き
    ctx.fillStyle = '#f7d6b8';
    ctx.fillRect(left + 4 * s, top - s, 3 * s, 3 * s);
    // 閉じた目
    ctx.fillStyle = '#2d2424';
    ctx.fillRect(left + 5 * s, top, s, s);
    // ふっくら掛け布団
    ctx.fillStyle = blanketColor;
    ctx.fillRect(left + 7 * s, top - s, 13 * s, 5 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(left + 7 * s, top - s, 13 * s, s);
    // 枕元に置いたヘルメット
    ctx.fillStyle = helmetColor;
    ctx.fillRect(left - 2 * s, floorY - 3 * s, 3 * s, 2 * s);
  } else {
    // 昼間は綺麗に畳まれた布団
    ctx.fillStyle = blanketColor;
    ctx.fillRect(left + 10 * s, top, 10 * s, 4 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(left + 10 * s, top, 10 * s, s);
  }
}

/**
 * 顔料の玉／バケツを運ぶ住人スプライト（夕方フェーズ用）
 */
export function drawVillagerCarrierSprite(
  ctx,
  x,
  y,
  { flipX = false, carryColorDef = null, shirtColor = '#e88b76', hairColor = '#5a3b2e', scale = 3 } = {}
) {
  const palette = {
    H: hairColor,
    S: '#f7d6b8',
    C: shirtColor,
    D: '#2d3142',
  };
  drawPixelPattern(ctx, VILLAGER_A, palette, x, y, scale, flipX);

  if (carryColorDef) {
    const ox = Math.round(x + (flipX ? -4.2 : 1.5) * scale);
    const oy = Math.round(y - 1.5 * scale);
    ctx.fillStyle = '#2b1e16';
    ctx.fillRect(ox - 1, oy - 1, scale * 3 + 2, scale * 3 + 2);
    ctx.fillStyle = carryColorDef.dark;
    ctx.fillRect(ox, oy, scale * 3, scale * 3);
    ctx.fillStyle = carryColorDef.base;
    ctx.fillRect(ox, oy, scale * 2.5, scale * 2.5);
    ctx.fillStyle = carryColorDef.light;
    ctx.fillRect(ox, oy, scale, scale);
  }
}

/**
 * 昼間の住人の頭上にちょこっと出る「希望の色の絵文字風ミニ吹き出し」
 */
export function drawWishIconBubble(ctx, cx, cy, colorId, colorDef, scale = 2) {
  const s = scale;
  const w = 13 * s;
  const h = 11 * s;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h);

  // 小さなドット吹き出し本体（薄い影縁＋クリーム白＋下しっぽ）
  ctx.fillStyle = 'rgba(26, 22, 34, 0.55)';
  ctx.fillRect(x, y - s, w, s);
  ctx.fillRect(x, y + h, w, s);
  ctx.fillRect(x - s, y, s, h);
  ctx.fillRect(x + w, y, s, h);

  ctx.fillStyle = 'rgba(255, 251, 242, 0.95)';
  ctx.fillRect(x, y, w, h);
  // 下の小さなしっぽ
  ctx.fillRect(Math.round(cx - s), y + h, 2 * s, 2 * s);
  ctx.fillStyle = 'rgba(26, 22, 34, 0.45)';
  ctx.fillRect(Math.round(cx - s), y + h + 2 * s, 2 * s, s);

  const ix = Math.round(cx);
  const iy = Math.round(y + h / 2);
  const base = colorDef?.base || '#888';
  const light = colorDef?.light || '#ccc';
  const dark = colorDef?.dark || '#444';

  if (colorId === 'purple') {
    // ブドウの房アイコン
    ctx.fillStyle = '#4e9c6b';
    ctx.fillRect(ix - s, iy - 4 * s, 3 * s, s);
    ctx.fillStyle = dark;
    ctx.fillRect(ix - 3 * s, iy - 2 * s, 6 * s, 3 * s);
    ctx.fillRect(ix - 2 * s, iy + s, 4 * s, 2 * s);
    ctx.fillRect(ix - s, iy + 3 * s, 2 * s, s);
    ctx.fillStyle = base;
    ctx.fillRect(ix - 2 * s, iy - 2 * s, 4 * s, 3 * s);
    ctx.fillRect(ix - s, iy + s, 2 * s, 2 * s);
    ctx.fillStyle = light;
    ctx.fillRect(ix - 2 * s, iy - 2 * s, s, s);
    ctx.fillRect(ix, iy - s, s, s);
  } else if (colorId === 'blue') {
    // 川・水滴＆さざ波アイコン
    ctx.fillStyle = dark;
    ctx.fillRect(ix - s, iy - 4 * s, 2 * s, 2 * s);
    ctx.fillRect(ix - 2 * s, iy - 2 * s, 4 * s, 3 * s);
    ctx.fillRect(ix - 3 * s, iy + s, 6 * s, 2 * s);
    ctx.fillStyle = base;
    ctx.fillRect(ix - s, iy - 3 * s, 2 * s, 4 * s);
    ctx.fillRect(ix - 2 * s, iy, 4 * s, 2 * s);
    ctx.fillStyle = light;
    ctx.fillRect(ix - s, iy - s, s, 2 * s);
    ctx.fillRect(ix + s, iy + s, 2 * s, s);
  } else if (colorId === 'green') {
    // 緑の木アイコン
    ctx.fillStyle = '#6b4730';
    ctx.fillRect(ix - s, iy + s, 2 * s, 3 * s);
    ctx.fillStyle = dark;
    ctx.fillRect(ix - 3 * s, iy - 2 * s, 6 * s, 4 * s);
    ctx.fillStyle = base;
    ctx.fillRect(ix - 2 * s, iy - 3 * s, 4 * s, 4 * s);
    ctx.fillStyle = light;
    ctx.fillRect(ix - 2 * s, iy - 3 * s, 2 * s, 2 * s);
  } else if (colorId === 'orange') {
    // 夕焼け果実（オレンジ）アイコン
    ctx.fillStyle = '#4e9c6b';
    ctx.fillRect(ix, iy - 4 * s, 2 * s, s);
    ctx.fillStyle = dark;
    ctx.fillRect(ix - 3 * s, iy - 2 * s, 6 * s, 5 * s);
    ctx.fillStyle = base;
    ctx.fillRect(ix - 2 * s, iy - 2 * s, 4 * s, 4 * s);
    ctx.fillStyle = light;
    ctx.fillRect(ix - 2 * s, iy - s, 2 * s, s);
  } else {
    // 花アイコン（赤・黄など）
    ctx.fillStyle = '#4e9c6b';
    ctx.fillRect(ix - s, iy + 2 * s, 2 * s, 2 * s);
    ctx.fillStyle = base;
    ctx.fillRect(ix - 3 * s, iy - 2 * s, 6 * s, 4 * s);
    ctx.fillRect(ix - 2 * s, iy - 3 * s, 4 * s, 6 * s);
    ctx.fillStyle = '#fff4b0';
    ctx.fillRect(ix - s, iy - s, 2 * s, 2 * s);
  }
}

/**
 * 大地エリアの段階発展オブジェクト（シムシティ的プロップ＆ランドマーク）
 * - 面の澄んだクリアな2pxドット絵で、ヘックスに切られず丸ごと1オブジェクトとして出現！
 * - scale=2 で地層・草原の 2px ドット解像度と完全統一。
 */
export function drawLandPropSprite(ctx, prop, { now = 0, isNight = false, scale = 2 } = {}) {
  const s = scale;
  const x = Math.round(prop.x);
  const y = Math.round(prop.y);
  const v = prop.variant || 0;

  switch (prop.type) {
    case 'sprout': {
      // Lv.1：可愛い若葉の芽
      ctx.fillStyle = 'rgba(18, 42, 28, 0.25)';
      ctx.fillRect(x - 2 * s, y, 4 * s, s);
      ctx.fillStyle = '#3d8254';
      ctx.fillRect(x - s, y - 2 * s, s, 2 * s);
      ctx.fillStyle = '#6ec97f';
      ctx.fillRect(x - 3 * s, y - 3 * s, 2 * s, s);
      ctx.fillRect(x, y - 3 * s, 2 * s, s);
      ctx.fillStyle = '#a8f0a8';
      ctx.fillRect(x - 2 * s, y - 4 * s, s, s);
      break;
    }

    case 'flower_patch': {
      // Lv.1〜2：色とりどりの花壇（紫・ピンク・黄・白）
      const petals = ['#e08ce8', '#f598b2', '#ffe07d', '#c69cff', '#fff4e0'];
      const colA = petals[v % petals.length];
      const colB = petals[(v + 2) % petals.length];
      ctx.fillStyle = 'rgba(18, 42, 28, 0.24)';
      ctx.fillRect(x - 5 * s, y, 10 * s, 2 * s);
      ctx.fillStyle = '#3a7d52';
      ctx.fillRect(x - 5 * s, y - 2 * s, 10 * s, 3 * s);
      ctx.fillStyle = '#5eb878';
      ctx.fillRect(x - 4 * s, y - 3 * s, 8 * s, 2 * s);
      // 3輪の花
      ctx.fillStyle = colA;
      ctx.fillRect(x - 4 * s, y - 4 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 2 * s, y - 3 * s, 2 * s, 2 * s);
      ctx.fillStyle = colB;
      ctx.fillRect(x - s, y - 5 * s, 2 * s, 2 * s);
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(x - 3 * s, y - 4 * s, s, s);
      ctx.fillRect(x, y - 4 * s, s, s);
      break;
    }

    case 'vine_trellis': {
      // Lv.2：たわわに実る紫ブドウ棚（1ユニット丸ごと）
      ctx.fillStyle = 'rgba(20, 38, 26, 0.30)';
      ctx.fillRect(x - 10 * s, y + s, 20 * s, 2 * s);
      // 木の支柱2本
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x - 8 * s, y - 6 * s, 2 * s, 8 * s);
      ctx.fillRect(x + 6 * s, y - 6 * s, 2 * s, 8 * s);
      ctx.fillStyle = '#8a5c38';
      ctx.fillRect(x - 8 * s, y - 6 * s, s, 7 * s);
      ctx.fillRect(x + 6 * s, y - 6 * s, s, 7 * s);
      // 横木＆葉の帯
      ctx.fillStyle = '#9c6b42';
      ctx.fillRect(x - 10 * s, y - 6 * s, 20 * s, s);
      ctx.fillStyle = '#2d6b45';
      ctx.fillRect(x - 10 * s, y - 9 * s, 20 * s, 3 * s);
      ctx.fillStyle = '#52ad6e';
      ctx.fillRect(x - 9 * s, y - 10 * s, 18 * s, 2 * s);
      ctx.fillStyle = '#89de9c';
      ctx.fillRect(x - 7 * s, y - 10 * s, 5 * s, s);
      ctx.fillRect(x + 2 * s, y - 10 * s, 5 * s, s);
      // 垂れ下がる紫ブドウの房×3
      for (const gx of [-6, -1, 4]) {
        ctx.fillStyle = '#6c3899';
        ctx.fillRect(x + gx * s, y - 6 * s, 3 * s, 3 * s);
        ctx.fillRect(x + (gx + 1) * s, y - 3 * s, 2 * s, s);
        ctx.fillStyle = '#a864e0';
        ctx.fillRect(x + gx * s, y - 6 * s, 2 * s, 2 * s);
        ctx.fillStyle = '#e5c2ff';
        ctx.fillRect(x + gx * s, y - 6 * s, s, s);
      }
      break;
    }

    case 'harvest_barrel': {
      // Lv.2〜3：収穫カゴ＆ワイン樽
      ctx.fillStyle = 'rgba(26, 20, 14, 0.30)';
      ctx.fillRect(x - 5 * s, y + s, 10 * s, 2 * s);
      ctx.fillStyle = '#6e4526';
      ctx.fillRect(x - 4 * s, y - 4 * s, 5 * s, 5 * s);
      ctx.fillStyle = '#9e683b';
      ctx.fillRect(x - 3 * s, y - 4 * s, 3 * s, 5 * s);
      ctx.fillStyle = '#475063';
      ctx.fillRect(x - 4 * s, y - 3 * s, 5 * s, s);
      ctx.fillRect(x - 4 * s, y - s, 5 * s, s);
      // 隣にブドウ山盛りカゴ
      ctx.fillStyle = '#8a5a32';
      ctx.fillRect(x + 2 * s, y - 2 * s, 4 * s, 3 * s);
      ctx.fillStyle = '#a864e0';
      ctx.fillRect(x + 2 * s, y - 3 * s, 4 * s, s);
      ctx.fillStyle = '#e5c2ff';
      ctx.fillRect(x + 3 * s, y - 4 * s, 2 * s, s);
      break;
    }

    case 'flower_arch': {
      // Lv.3：花とブドウのアーチ
      ctx.fillStyle = 'rgba(20, 38, 26, 0.28)';
      ctx.fillRect(x - 8 * s, y + s, 16 * s, 2 * s);
      ctx.fillStyle = '#6b4528';
      ctx.fillRect(x - 7 * s, y - 10 * s, 2 * s, 11 * s);
      ctx.fillRect(x + 5 * s, y - 10 * s, 2 * s, 11 * s);
      ctx.fillStyle = '#2f6e47';
      ctx.fillRect(x - 8 * s, y - 13 * s, 16 * s, 4 * s);
      ctx.fillStyle = '#5bb876';
      ctx.fillRect(x - 7 * s, y - 14 * s, 14 * s, 3 * s);
      // アーチを彩る花々
      ctx.fillStyle = '#f29bc4';
      ctx.fillRect(x - 6 * s, y - 13 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 4 * s, y - 13 * s, 2 * s, 2 * s);
      ctx.fillStyle = '#ffe58a';
      ctx.fillRect(x - s, y - 14 * s, 2 * s, 2 * s);
      ctx.fillStyle = '#c280f0';
      ctx.fillRect(x - 4 * s, y - 11 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 2 * s, y - 11 * s, 2 * s, 2 * s);
      break;
    }

    case 'windmill': {
      // Lv.4 ランドマーク：小さな風車小屋（羽がゆっくり回転＋夜に窓が暖かく灯る！）
      ctx.fillStyle = 'rgba(22, 34, 24, 0.36)';
      ctx.fillRect(x - 10 * s, y + s, 20 * s, 3 * s);
      // 石造り土台＆白壁の塔
      ctx.fillStyle = '#7e8799';
      ctx.fillRect(x - 7 * s, y - 5 * s, 14 * s, 6 * s);
      ctx.fillStyle = '#efe6d5';
      ctx.fillRect(x - 6 * s, y - 16 * s, 12 * s, 11 * s);
      ctx.fillStyle = '#d6c8b2';
      ctx.fillRect(x + 2 * s, y - 16 * s, 4 * s, 11 * s);
      // とんがり赤紫屋根
      ctx.fillStyle = '#7a3e65';
      ctx.fillRect(x - 8 * s, y - 19 * s, 16 * s, 3 * s);
      ctx.fillStyle = '#a65889';
      ctx.fillRect(x - 6 * s, y - 22 * s, 12 * s, 3 * s);
      ctx.fillRect(x - 3 * s, y - 24 * s, 6 * s, 2 * s);
      ctx.fillStyle = '#d482b4';
      ctx.fillRect(x - 5 * s, y - 22 * s, 5 * s, 2 * s);
      // 扉＆小窓（夜は暖かく発光！）
      ctx.fillStyle = '#633c24';
      ctx.fillRect(x - 2 * s, y - 5 * s, 4 * s, 6 * s);
      ctx.fillStyle = isNight ? '#ffe285' : '#6b8eb5';
      ctx.fillRect(x - 2 * s, y - 12 * s, 4 * s, 3 * s);
      if (isNight) {
        ctx.fillStyle = '#fff9d6';
        ctx.fillRect(x - s, y - 11 * s, 2 * s, s);
      }
      // 回転する4枚羽根（4段階ステップでパキッとドット回転！）
      const hubX = x;
      const hubY = y - 18 * s;
      const diag = Math.floor(now * 0.0022) % 2 === 1;
      ctx.fillStyle = '#5c3b24';
      if (!diag) {
        ctx.fillRect(hubX - 11 * s, hubY - s, 22 * s, 2 * s);
        ctx.fillRect(hubX - s, hubY - 11 * s, 2 * s, 22 * s);
        ctx.fillStyle = '#f7efe0';
        ctx.fillRect(hubX - 11 * s, hubY - 3 * s, 8 * s, 2 * s);
        ctx.fillRect(hubX + 3 * s, hubY + s, 8 * s, 2 * s);
        ctx.fillRect(hubX + s, hubY - 11 * s, 2 * s, 8 * s);
        ctx.fillRect(hubX - 3 * s, hubY + 3 * s, 2 * s, 8 * s);
      } else {
        for (let k = 2; k <= 9; k++) {
          ctx.fillStyle = '#5c3b24';
          ctx.fillRect(hubX - k * s, hubY - k * s, 2 * s, 2 * s);
          ctx.fillRect(hubX + (k - 1) * s, hubY + (k - 1) * s, 2 * s, 2 * s);
          ctx.fillRect(hubX + (k - 1) * s, hubY - k * s, 2 * s, 2 * s);
          ctx.fillRect(hubX - k * s, hubY + (k - 1) * s, 2 * s, 2 * s);
          if (k >= 4) {
            ctx.fillStyle = '#f7efe0';
            ctx.fillRect(hubX - k * s, hubY - (k + 1) * s, 2 * s, s);
            ctx.fillRect(hubX + k * s, hubY + (k - 1) * s, 2 * s, s);
            ctx.fillRect(hubX + (k + 1) * s, hubY - k * s, s, 2 * s);
            ctx.fillRect(hubX - (k + 1) * s, hubY + (k - 1) * s, s, 2 * s);
          }
        }
      }
      ctx.fillStyle = '#f3ca72';
      ctx.fillRect(hubX - s, hubY - s, 2 * s, 2 * s);
      break;
    }

    case 'reed_tuft': {
      // Lv.1：水辺の葦と丸い小石
      ctx.fillStyle = '#998b74';
      ctx.fillRect(x - 3 * s, y, 3 * s, s);
      ctx.fillStyle = '#3d8a62';
      ctx.fillRect(x - s, y - 4 * s, s, 5 * s);
      ctx.fillRect(x + s, y - 5 * s, s, 6 * s);
      ctx.fillStyle = '#7cd69c';
      ctx.fillRect(x - 2 * s, y - 3 * s, s, 3 * s);
      ctx.fillRect(x + 2 * s, y - 3 * s, s, 3 * s);
      if (v % 2 === 0) {
        ctx.fillStyle = '#f5f8ff';
        ctx.fillRect(x + s, y - 6 * s, s, s);
      }
      break;
    }

    case 'water_lily': {
      // Lv.2：川面に浮かぶ睡蓮の葉とピンクの花
      const bob = Math.round(Math.sin(now * 0.0025 + v) * 0.7) * s;
      ctx.fillStyle = 'rgba(18, 66, 98, 0.35)';
      ctx.fillRect(x - 4 * s, y + s + bob, 8 * s, 2 * s);
      ctx.fillStyle = '#328c5c';
      ctx.fillRect(x - 4 * s, y - s + bob, 8 * s, 2 * s);
      ctx.fillStyle = '#5cc788';
      ctx.fillRect(x - 3 * s, y - s + bob, 5 * s, s);
      if (v % 2 === 0) {
        ctx.fillStyle = '#ff9ec4';
        ctx.fillRect(x - s, y - 3 * s + bob, 3 * s, 2 * s);
        ctx.fillStyle = '#fff5b8';
        ctx.fillRect(x, y - 3 * s + bob, s, s);
      }
      break;
    }

    case 'wooden_bridge': {
      // Lv.3：小川にかかる木造の太鼓橋
      ctx.fillStyle = 'rgba(14, 52, 82, 0.38)';
      ctx.fillRect(x - 16 * s, y + 2 * s, 32 * s, 3 * s);
      // 橋の土台＆アーチ板
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x - 16 * s, y - s, 32 * s, 4 * s);
      ctx.fillStyle = '#8f5f38';
      ctx.fillRect(x - 15 * s, y - 2 * s, 30 * s, 3 * s);
      ctx.fillRect(x - 10 * s, y - 4 * s, 20 * s, 3 * s);
      ctx.fillStyle = '#bd8552';
      ctx.fillRect(x - 14 * s, y - 2 * s, 28 * s, s);
      ctx.fillRect(x - 9 * s, y - 4 * s, 18 * s, s);
      // 欄干の柱＆手すり
      ctx.fillStyle = '#5c3b24';
      for (const px of [-14, -7, 0, 7, 13]) {
        const py = Math.abs(px) <= 7 ? y - 8 * s : y - 6 * s;
        ctx.fillRect(x + px * s, py, 2 * s, 5 * s);
      }
      ctx.fillStyle = '#c9935b';
      ctx.fillRect(x - 14 * s, y - 6 * s, 8 * s, s);
      ctx.fillRect(x - 7 * s, y - 8 * s, 15 * s, s);
      ctx.fillRect(x + 7 * s, y - 6 * s, 8 * s, s);
      break;
    }

    case 'stone_lantern': {
      // Lv.3：岸辺の石灯籠（夜に暖かく灯る！）
      ctx.fillStyle = 'rgba(18, 36, 30, 0.34)';
      ctx.fillRect(x - 4 * s, y + s, 8 * s, 2 * s);
      ctx.fillStyle = '#6f7a8c';
      ctx.fillRect(x - 3 * s, y - s, 6 * s, 2 * s);
      ctx.fillRect(x - s, y - 5 * s, 2 * s, 4 * s);
      // 火袋
      ctx.fillStyle = '#8d99ad';
      ctx.fillRect(x - 3 * s, y - 9 * s, 6 * s, 4 * s);
      ctx.fillStyle = isNight ? '#ffdf78' : '#535e70';
      ctx.fillRect(x - 2 * s, y - 8 * s, 4 * s, 2 * s);
      if (isNight) {
        ctx.fillStyle = '#fffbe0';
        ctx.fillRect(x - s, y - 8 * s, 2 * s, s);
      }
      // 笠屋根
      ctx.fillStyle = '#5c6678';
      ctx.fillRect(x - 4 * s, y - 11 * s, 8 * s, 2 * s);
      ctx.fillStyle = '#a8b5cc';
      ctx.fillRect(x - 3 * s, y - 12 * s, 6 * s, s);
      ctx.fillRect(x - s, y - 13 * s, 2 * s, s);
      break;
    }

    case 'spring_fountain': {
      // Lv.4 ランドマーク：輝く泉の石造り噴水（Tier解放の象徴！）
      ctx.fillStyle = 'rgba(12, 48, 78, 0.38)';
      ctx.fillRect(x - 13 * s, y + 2 * s, 26 * s, 3 * s);
      // 外周の石盤＆澄んだ泉水面
      ctx.fillStyle = '#7c8ba3';
      ctx.fillRect(x - 12 * s, y - 2 * s, 24 * s, 5 * s);
      ctx.fillStyle = '#b9c8e0';
      ctx.fillRect(x - 11 * s, y - 3 * s, 22 * s, 2 * s);
      ctx.fillStyle = '#4ec5eb';
      ctx.fillRect(x - 10 * s, y - 2 * s, 20 * s, 3 * s);
      ctx.fillStyle = '#a6f0ff';
      ctx.fillRect(x - 8 * s, y - 2 * s, 16 * s, s);
      // 中央の2段石柱
      ctx.fillStyle = '#8897b0';
      ctx.fillRect(x - 3 * s, y - 9 * s, 6 * s, 8 * s);
      ctx.fillStyle = '#c4d3eb';
      ctx.fillRect(x - 5 * s, y - 8 * s, 10 * s, 2 * s);
      ctx.fillRect(x - 2 * s, y - 12 * s, 4 * s, 4 * s);
      // 躍動する水しぶき（2フレームアニメ）
      const wave = Math.floor(now * 0.006) % 2;
      ctx.fillStyle = '#d4f8ff';
      ctx.fillRect(x - s, y - (15 + wave) * s, 2 * s, (4 + wave) * s);
      ctx.fillRect(x - (4 + wave) * s, y - 13 * s, 2 * s, 2 * s);
      ctx.fillRect(x + (2 + wave) * s, y - 13 * s, 2 * s, 2 * s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - (6 - wave) * s, y - 10 * s, s, 4 * s);
      ctx.fillRect(x + (5 - wave) * s, y - 10 * s, s, 4 * s);
      ctx.fillRect(x - s, y - (15 + wave) * s, s, 2 * s);
      break;
    }

    case 'sapling': {
      // Lv.1：若木の苗＆赤いキノコ
      ctx.fillStyle = 'rgba(18, 38, 26, 0.28)';
      ctx.fillRect(x - 3 * s, y, 6 * s, s);
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x - s, y - 3 * s, 2 * s, 4 * s);
      ctx.fillStyle = '#3d8f5c';
      ctx.fillRect(x - 3 * s, y - 6 * s, 6 * s, 3 * s);
      ctx.fillStyle = '#7ae096';
      ctx.fillRect(x - 2 * s, y - 7 * s, 4 * s, 2 * s);
      if (v % 2 === 0) {
        ctx.fillStyle = '#f4f0e4';
        ctx.fillRect(x + 3 * s, y - s, s, 2 * s);
        ctx.fillStyle = '#e8685c';
        ctx.fillRect(x + 2 * s, y - 2 * s, 3 * s, s);
      }
      break;
    }

    case 'pine_tree': {
      // Lv.2：針葉樹（大小バリエーション）
      const big = v % 3 === 0;
      const sc = big ? 1.2 : 1;
      const w = (n) => Math.max(s, Math.round(n * sc) * s);
      ctx.fillStyle = 'rgba(14, 34, 24, 0.36)';
      ctx.fillRect(x - w(4), y, w(9), w(2));
      ctx.fillStyle = '#4a2e1b';
      ctx.fillRect(x - s, y - w(2), 2 * s, w(3));
      ctx.fillStyle = '#1b4a34';
      ctx.fillRect(x - w(5), y - w(5), w(10), w(4));
      ctx.fillStyle = '#2d704d';
      ctx.fillRect(x - w(4), y - w(8), w(8), w(4));
      ctx.fillStyle = '#4da671';
      ctx.fillRect(x - w(2), y - w(11), w(5), w(3));
      ctx.fillStyle = '#85de9f';
      ctx.fillRect(x - s, y - w(12), 2 * s, w(2));
      break;
    }

    case 'oak_tree': {
      // Lv.2：広葉樹
      const big = v % 3 === 0;
      const sc = big ? 1.2 : 1;
      const w = (n) => Math.max(s, Math.round(n * sc) * s);
      ctx.fillStyle = 'rgba(14, 34, 24, 0.36)';
      ctx.fillRect(x - w(5), y, w(11), w(2));
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x - s, y - w(3), 2 * s, w(4));
      ctx.fillStyle = '#245c3f';
      ctx.fillRect(x - w(6), y - w(7), w(12), w(5));
      ctx.fillStyle = '#459c67';
      ctx.fillRect(x - w(5), y - w(10), w(10), w(4));
      ctx.fillStyle = '#7ad496';
      ctx.fillRect(x - w(3), y - w(11), w(6), w(2));
      ctx.fillStyle = '#aef2bf';
      ctx.fillRect(x - w(2), y - w(11), 2 * s, s);
      break;
    }

    case 'orchard_tree': {
      // Lv.2：オレンジ果樹（夕焼けの実りの丘用）
      ctx.fillStyle = 'rgba(42, 24, 14, 0.32)';
      ctx.fillRect(x - 5 * s, y, 10 * s, 2 * s);
      ctx.fillStyle = '#633c24';
      ctx.fillRect(x - s, y - 3 * s, 2 * s, 4 * s);
      ctx.fillStyle = '#3c7a54';
      ctx.fillRect(x - 5 * s, y - 8 * s, 10 * s, 6 * s);
      ctx.fillStyle = '#5ea873';
      ctx.fillRect(x - 4 * s, y - 9 * s, 8 * s, 3 * s);
      ctx.fillStyle = '#f28c38';
      ctx.fillRect(x - 3 * s, y - 7 * s, 2 * s, 2 * s);
      ctx.fillRect(x + s, y - 6 * s, 2 * s, 2 * s);
      ctx.fillStyle = '#ffd699';
      ctx.fillRect(x - 3 * s, y - 7 * s, s, s);
      ctx.fillRect(x + s, y - 6 * s, s, s);
      break;
    }

    case 'forest_plaza': {
      // Lv.3：森の小広場（丸太ベンチ＆木製ランタン柱：夜に暖かく灯る！）
      ctx.fillStyle = 'rgba(14, 32, 22, 0.34)';
      ctx.fillRect(x - 9 * s, y + s, 18 * s, 2 * s);
      // 丸太ベンチ
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x - 8 * s, y - s, 2 * s, 3 * s);
      ctx.fillRect(x - s, y - s, 2 * s, 3 * s);
      ctx.fillStyle = '#99653c';
      ctx.fillRect(x - 9 * s, y - 3 * s, 11 * s, 2 * s);
      ctx.fillStyle = '#c98e59';
      ctx.fillRect(x - 9 * s, y - 3 * s, 11 * s, s);
      // 木製ランタン柱
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(x + 5 * s, y - 12 * s, 2 * s, 13 * s);
      ctx.fillRect(x + 3 * s, y - 12 * s, 4 * s, s);
      ctx.fillStyle = '#3d4554';
      ctx.fillRect(x + 2 * s, y - 11 * s, 3 * s, 4 * s);
      ctx.fillStyle = isNight ? '#ffdf78' : '#a8c2d9';
      ctx.fillRect(x + 3 * s, y - 10 * s, s, 2 * s);
      break;
    }

    case 'symbol_tree': {
      // Lv.4 ランドマーク：光を宿すシンボルツリー（大樹）
      ctx.fillStyle = 'rgba(12, 32, 22, 0.42)';
      ctx.fillRect(x - 13 * s, y + s, 26 * s, 3 * s);
      // どっしりした幹＆根張り
      ctx.fillStyle = '#4a2e1b';
      ctx.fillRect(x - 4 * s, y - 9 * s, 8 * s, 11 * s);
      ctx.fillRect(x - 6 * s, y - s, 12 * s, 3 * s);
      ctx.fillStyle = '#734a2d';
      ctx.fillRect(x - 3 * s, y - 9 * s, 4 * s, 10 * s);
      // 豊かな3段樹冠（澄んだ翡翠〜若葉のグラデ）
      ctx.fillStyle = '#1e573a';
      ctx.fillRect(x - 13 * s, y - 17 * s, 26 * s, 9 * s);
      ctx.fillStyle = '#378c5c';
      ctx.fillRect(x - 11 * s, y - 22 * s, 22 * s, 8 * s);
      ctx.fillStyle = '#68c787';
      ctx.fillRect(x - 8 * s, y - 25 * s, 16 * s, 5 * s);
      ctx.fillStyle = '#aef2bf';
      ctx.fillRect(x - 5 * s, y - 26 * s, 10 * s, 2 * s);
      // 大樹に宿る小さな光の果実・花（夜にきらめく）
      const glowCol = isNight ? '#fff5a8' : '#ffe885';
      ctx.fillStyle = glowCol;
      ctx.fillRect(x - 8 * s, y - 15 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 6 * s, y - 16 * s, 2 * s, 2 * s);
      ctx.fillRect(x - s, y - 21 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 3 * s, y - 12 * s, s, s);
      ctx.fillRect(x - 4 * s, y - 19 * s, s, s);
      break;
    }

    default:
      break;
  }
}





/**
 * 大地左側「神秘の泉」と3つのプリズム台座（クリアな面ドット絵・ノイズなし）
 */
export function drawMysticSpringSprite(ctx, cx, cy, equippedRelics = [], unlockedCount = 1, now = 0) {
  ctx.save();
  const x = Math.round(cx);
  const y = Math.round(cy);

  // 石造りの聖域ベース（楕円の泉）
  ctx.fillStyle = '#5c6670';
  ctx.fillRect(x - 66, y - 16, 132, 34);
  ctx.fillStyle = '#7e8b99';
  ctx.fillRect(x - 62, y - 18, 124, 30);
  ctx.fillStyle = '#a5b4c4';
  ctx.fillRect(x - 58, y - 18, 116, 6);

  // 澄んだ泉の水面（セットされたプリズムの色が少し混ざる）
  const activeColors = equippedRelics.filter(Boolean).map((r) => r.color);
  ctx.fillStyle = '#256fa3';
  ctx.fillRect(x - 52, y - 12, 104, 22);
  ctx.fillStyle = '#3e9cd4';
  ctx.fillRect(x - 48, y - 10, 96, 18);
  ctx.fillStyle = activeColors[0] || '#7ce4ff';
  ctx.globalAlpha = activeColors.length > 0 ? 0.55 : 0.42;
  ctx.fillRect(x - 42, y - 8, 84, 12);
  ctx.globalAlpha = 1;

  // 水面のさざ波ハイライト（クリアな横ドット）
  const waveShift = Math.round(Math.sin(now * 0.003) * 4);
  ctx.fillStyle = '#d8f8ff';
  ctx.fillRect(x - 32 + waveShift, y - 5, 18, 2);
  ctx.fillRect(x + 8 - waveShift, y + 1, 22, 2);

  // 泉の周囲に3つの石台座を配置
  const pedestalOffsets = [
    { dx: -46, dy: -26 },
    { dx: 0,   dy: -34 },
    { dx: 46,  dy: -26 },
  ];

  pedestalOffsets.forEach((off, idx) => {
    const px = x + off.dx;
    const py = y + off.dy;
    const unlocked = idx < unlockedCount;
    const relic = unlocked ? equippedRelics[idx] : null;

    // 台座の影
    ctx.fillStyle = 'rgba(12, 18, 28, 0.36)';
    ctx.fillRect(px - 10, py + 10, 20, 4);

    // 石台座本体
    ctx.fillStyle = unlocked ? '#6c7a89' : '#3d4550';
    ctx.fillRect(px - 9, py - 2, 18, 13);
    ctx.fillStyle = unlocked ? '#9cb0c2' : '#55606e';
    ctx.fillRect(px - 11, py - 5, 22, 5);
    ctx.fillStyle = unlocked ? '#d0e2f2' : '#6c7887';
    ctx.fillRect(px - 10, py - 5, 20, 2);

    if (relic) {
      // 浮遊するプリズム結晶
      const bob = Math.round(Math.sin(now * 0.005 + idx * 1.7) * 2.5);
      const gy = py - 15 + bob;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 3, gy - 7, 6, 14);
      ctx.fillStyle = relic.color || '#a8d8ff';
      ctx.fillRect(px - 5, gy - 5, 10, 10);
      ctx.fillRect(px - 3, gy - 8, 6, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 2, gy - 5, 3, 4);
    } else if (unlocked) {
      // 空の台座（淡い受け皿）
      ctx.fillStyle = '#8ad8ff';
      ctx.fillRect(px - 4, py - 6, 8, 2);
    }
  });

  ctx.restore();
}

/**
 * 上段エレベーターレバー奥の「燃料タンク」（鉱石の核を投入する炉タンク）
 */
export function drawFuelTankSprite(ctx, cx, cy, { fillRatio = 0, ignited = false, now = 0, scale = 1.5 } = {}) {
  ctx.save();
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);

  // 鉄脚＆影
  ctx.fillStyle = 'rgba(10, 8, 14, 0.45)';
  ctx.fillRect(x - 16, y - 2, 32, 4);
  ctx.fillStyle = '#333b48';
  ctx.fillRect(x - 13, y - 8, 5, 8);
  ctx.fillRect(x + 8, y - 8, 5, 8);

  // タンク本体（重厚な鉄胴）
  ctx.fillStyle = '#3e4756';
  ctx.fillRect(x - 15, y - 34, 30, 28);
  ctx.fillStyle = '#5c687c';
  ctx.fillRect(x - 13, y - 32, 26, 24);
  ctx.fillStyle = '#8896ab';
  ctx.fillRect(x - 13, y - 32, 4, 24);

  // 上部の投入口ホッパー
  ctx.fillStyle = '#2c3340';
  ctx.fillRect(x - 12, y - 40, 24, 6);
  ctx.fillStyle = '#738299';
  ctx.fillRect(x - 14, y - 42, 28, 3);

  // 炉窓（石炭・鉱石の核が溜まり点火すると赤熱！）
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(x - 9, y - 26, 18, 14);

  const clampedFill = Math.max(0, Math.min(1, fillRatio));
  if (ignited) {
    const flick = Math.floor(now * 0.018) % 2;
    ctx.fillStyle = '#e85d2a';
    ctx.fillRect(x - 8, y - 25, 16, 12);
    ctx.fillStyle = flick ? '#ffbe42' : '#ff8c38';
    ctx.fillRect(x - 6, y - 23, 12, 9);
    ctx.fillStyle = '#fff5b8';
    ctx.fillRect(x - 3, y - 20, 6, 5);
  } else if (clampedFill > 0) {
    const h = Math.max(3, Math.round(11 * clampedFill));
    ctx.fillStyle = '#2d313d';
    ctx.fillRect(x - 8, y - 13 - h, 16, h);
    ctx.fillStyle = '#ff7b3b';
    ctx.fillRect(x - 5, y - 15, 4, 2);
    ctx.fillRect(x + 2, y - 16, 3, 2);
  }

  ctx.restore();
}

/**
 * 大地開拓（深度120m解放）：水晶のアーチ
 */
export function drawCrystalArchSprite(ctx, cx, cy, now = 0) {
  ctx.save();
  const x = Math.round(cx);
  const y = Math.round(cy);
  const shimmer = 0.75 + 0.25 * Math.sin(now * 0.004);

  // 左柱・右柱
  ctx.fillStyle = '#6ec8f5';
  ctx.fillRect(x - 24, y - 34, 8, 34);
  ctx.fillRect(x + 16, y - 34, 8, 34);
  // アーチ上部
  ctx.fillRect(x - 20, y - 42, 40, 9);
  ctx.fillRect(x - 14, y - 46, 28, 6);

  // ハイライト面
  ctx.fillStyle = '#d8f6ff';
  ctx.globalAlpha = shimmer;
  ctx.fillRect(x - 22, y - 32, 3, 28);
  ctx.fillRect(x + 18, y - 32, 3, 28);
  ctx.fillRect(x - 14, y - 44, 28, 3);
  ctx.restore();
}
