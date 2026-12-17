// 画面の並び（1600×900）。夜の画面が土台で、昼の画面はこの上に重ねる（Design.md 9.1）。
// 座標はすべてここに集める。描画の各ファイルはここから位置を読む。

import { CONFIG } from './game/config.js';

export const SCREEN_W = 1600;
export const SCREEN_H = 900;
export const DOT = 3; // ドット絵の1ドットの大きさ（旧試作と同じ）

// ---- 左：世界（大地・シャワー・地層） ----
export const LEFT_W = 1180;
export const GROUND_Y = 372;   // 地面の高さ（大地と村で共通）。草の生え際＝シャワーの管の高さ（12/10 ユーザー）
export const HORIZON = 118;    // 地平線（ここから手前が斜めに見下ろした大地）
export const PIPE_Y = 380;     // シャワーの管の高さ（草の生え際に半分埋まる）

// 地層：横 25 × 縦 11 の六角マス
export const COLS = CONFIG.columns * CONFIG.columnWidth;
export const ROWS = CONFIG.rows;
export const K = CONFIG.columns;
export const CW = CONFIG.columnWidth;
export const SQ3 = Math.sqrt(3);
export const HEX_R = 26;
export const STRATA_X = Math.round((LEFT_W - SQ3 * HEX_R * (COLS + 0.5)) / 2);
export const STRATA_TOP = 428;
export const STRATA_Y = STRATA_TOP + 6;

export function cellCenter(c, r) {
  return {
    x: STRATA_X + SQ3 * HEX_R * (c + 0.5 + (r & 1 ? 0.5 : 0)),
    y: STRATA_Y + HEX_R + r * HEX_R * 1.5,
  };
}

// 列（区画・ノズル・タンクの番号）の横の範囲
export const colLeft = (k) => STRATA_X + SQ3 * HEX_R * (k * CW + 0.25);
export const COL_W = SQ3 * HEX_R * CW;
export const colCenter = (k) => colLeft(k) + COL_W / 2;

// ---- 右：村と作業場 ----
export const RIGHT_X = LEFT_W;
export const CARD_Y = 12;          // メニューと状態カード
export const HOPPER_X = 1196;      // シャワー口（住人が雨の玉を入れる）
export const VILLAGE = {
  tree: { x: 1236, y: 276 },      // ご神木（レリックの光がともる）。家から離して左上の奥に（12/10 ユーザー）。12/14 上の状態カードと重ならないよう 40 下げた
  houses: [1352, 1420, 1490],
  fire: { x: 1430 },
};
export const ROOM = { x: 1208, y: 440, w: 330, h: 442 }; // 作業場（地下の部屋）。地面との間は鎖が見える空洞
export const SHAFT_X = 1566;       // エレベーターの縦穴
export const PUMP_Y = GROUND_Y;    // ポンプの口は地面に出ている
export const MACHINE = { x: ROOM.x + 22, y: 472, w: ROOM.w - 44, h: 110 }; // 加工機
export const TANK = { y: 640, h: 112 };
export const LEVER = { x: 1500, y: 834 };  // 作業場エレベーターの歯車とレバー（下の階の奥の壁。昼も見えたまま）

// 作業場の中の5本の列（ポンプ・タンクの横位置）
export const wsCol = (k) => ROOM.x + 40 + k * ((ROOM.w - 80) / (K - 1));

// ---- 昼の画面（夜の画面の上に重ねる。Design.md 9.1） ----
// 左：上から 区画 → 出口（降る雨）→ パイプ盤面 → タンク。ここまでが STRATA_TOP より上に収まる。
// 地層の色の割合の帯は昼は出さない（夜の結果で見せる。12/10 ユーザー）
export const DAY = {
  plotsY: 6, plotsH: 60,
  exitsY: 70, exitsH: 48,       // 降る雨（色の玉と量を大きく）
  wsY: 122, wsH: 222,           // パイプ盤面（いちばん伸びたときの段数で割る）
  tanksY: 348, tanksH: 72,      // タンク（大きく）
};
// 右：状態カード → レリック（村の上）→ 部品（作業場の上）。レバーと看板は隠さない
export const DAY_RIGHT = {
  x: 1190, w: 344,
  hud: { y: 8, h: 112 },
  relics: { y: 126, h: 206 },
  parts: { y: 338, h: 452 },
};
export const SIGN = { x: ROOM.x + 40, y: 804, w: 200, h: 46 }; // 操作ボタン（木の看板）
