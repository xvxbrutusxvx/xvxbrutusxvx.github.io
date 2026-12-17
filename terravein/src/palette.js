/**
 * 宝石・水彩・鉱物を意識した洗練カラーパレットと色の法則（Phase 1: 6色）
 */

export const COLOR_ORDER = ['red', 'blue', 'yellow', 'purple', 'orange', 'green'];
export const ALL_RESOURCE_COLORS = ['red', 'blue', 'yellow', 'purple', 'orange', 'green', 'white', 'black'];

export const COLORS = {
  red: {
    id: 'red',
    name: 'ルビー紅',
    short: '赤',
    base: '#d94b64',
    light: '#ff8da1',
    dark: '#8c233a',
    glow: '#ff6482',
    tint: 'rgba(217, 75, 100, 0.34)',
    isPrimary: true,
    components: ['red'],
  },
  blue: {
    id: 'blue',
    name: 'サファイア蒼',
    short: '青',
    base: '#3e7de0',
    light: '#8bc1ff',
    dark: '#1f4488',
    glow: '#62a8ff',
    tint: 'rgba(62, 125, 224, 0.34)',
    isPrimary: true,
    components: ['blue'],
  },
  yellow: {
    id: 'yellow',
    name: 'シトリン黄',
    short: '黄',
    base: '#e8b944',
    light: '#fff09c',
    dark: '#9b7118',
    glow: '#ffd666',
    tint: 'rgba(232, 185, 68, 0.34)',
    isPrimary: true,
    components: ['yellow'],
  },
  purple: {
    id: 'purple',
    name: 'アメジスト紫',
    short: '紫',
    base: '#955ce0',
    light: '#cfa8ff',
    dark: '#522a8c',
    glow: '#b983ff',
    tint: 'rgba(149, 92, 224, 0.36)',
    isPrimary: false,
    components: ['red', 'blue'],
  },
  orange: {
    id: 'orange',
    name: 'サンストーン橙',
    short: '橙',
    base: '#ea7f42',
    light: '#ffc08f',
    dark: '#994318',
    glow: '#ff9d62',
    tint: 'rgba(234, 127, 66, 0.36)',
    isPrimary: false,
    components: ['red', 'yellow'],
  },
  green: {
    id: 'green',
    name: 'エメラルド緑',
    short: '緑',
    base: '#3bb884',
    light: '#8cf2c2',
    dark: '#1c6b4d',
    glow: '#5ee3ab',
    tint: 'rgba(59, 184, 132, 0.36)',
    isPrimary: false,
    components: ['blue', 'yellow'],
  },
};

/**
 * 特殊鉱石カラーパレット（白：光結晶 / 黒：黒曜石 / 虹：虹色原石）
 */
export const SPECIAL_ORES = {
  white: {
    id: 'white',
    name: '月光白結晶',
    short: '白',
    base: '#e8f1ff',
    light: '#ffffff',
    dark: '#9eb4d4',
    glow: '#e8f6ff',
  },
  black: {
    id: 'black',
    name: '深層黒曜石',
    short: '黒',
    base: '#3b3554',
    light: '#867cb3',
    dark: '#181426',
    glow: '#a38cff',
  },
  rainbow: {
    id: 'rainbow',
    name: '虹色原石',
    short: '虹',
    base: '#ff8fe0',
    light: '#fff8c8',
    dark: '#6c5ce7',
    glow: '#9bf6ff',
  },
};

/** 通常6色または特殊色（白・黒・虹）のカラー定義を統一取得 */
export function getColorDef(colorId) {
  return COLORS[colorId] || SPECIAL_ORES[colorId] || null;
}

/**
 * 本格的な地層断面カラーパレット（浅い表土〜砂岩〜赤土粘土〜頁岩〜玄武岩〜最深黒曜石）
 * 各層にベース・縞アクセント・ハイライト・影色を持たせ、コンクリート感をなくす
 */
export const STRATA_LAYERS = [
  { name: '表土・赤土',   base: '#8a5a44', band: '#a26f55', light: '#b88569', dark: '#593728', pebble: '#cfa488' },
  { name: '黄土・砂岩',   base: '#9c784e', band: '#b59062', light: '#cba878', dark: '#664c2e', pebble: '#dec092' },
  { name: '赤茶粘土層',   base: '#7c4e48', band: '#946159', light: '#ad7870', dark: '#4f2f2b', pebble: '#bd8f84' },
  { name: '頁岩・古土層', base: '#62565f', band: '#786a74', light: '#8f808b', dark: '#3e353d', pebble: '#9e909b' },
  { name: '深層玄武岩',   base: '#434b61', band: '#555f7a', light: '#6c7896', dark: '#292f40', pebble: '#7e8ba8' },
  { name: '黒曜・深淵層', base: '#2f2c45', band: '#413d5e', light: '#58537a', dark: '#1b192b', pebble: '#6f6994' },
];

export const STONE_TIERS = STRATA_LAYERS;

/** 混色テーブル（異なる基本色2つ → 二次色） */
const MIX_TABLE = {
  'blue+red': 'purple',
  'red+yellow': 'orange',
  'blue+yellow': 'green',
};

/** 補色ペア */
const COMPLEMENT_PAIRS = new Set([
  'green+red',
  'blue+orange',
  'purple+yellow',
]);

function pairKey(a, b) {
  return a < b ? `${a}+${b}` : `${b}+${a}`;
}

export function getMixResult(colorA, colorB) {
  if (!colorA || !colorB || colorA === colorB) return null;
  return MIX_TABLE[pairKey(colorA, colorB)] || null;
}

export function isComplementary(colorA, colorB) {
  if (!colorA || !colorB || colorA === colorB) return false;
  return COMPLEMENT_PAIRS.has(pairKey(colorA, colorB));
}

/**
 * 大地の目標色に対して「近い色（構成要素の色）」かどうかを判定
 * 例: 目標が purple のとき、red や blue を置くと true（予兆の脈打ち演出）
 */
export function isNearTargetColor(placedColor, targetColor) {
  if (!placedColor || !targetColor || placedColor === targetColor) return false;
  const target = COLORS[targetColor];
  if (!target) return false;
  return target.components.includes(placedColor);
}

/** 16進カラーまたは rgb()/rgba() 文字列をRGBに分解 */
export function hexToRgb(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return { r: 0, g: 0, b: 0 };
  if (colorStr.startsWith('rgb')) {
    const m = colorStr.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    }
  }
  const h = colorStr.replace('#', '');
  return {
    r: parseInt(h.slice(0, 2), 16) || 0,
    g: parseInt(h.slice(2, 4), 16) || 0,
    b: parseInt(h.slice(4, 6), 16) || 0,
  };
}

/** 2つの16進カラーをブレンド */
export function blendHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}
