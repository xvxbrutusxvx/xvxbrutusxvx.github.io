// ブラウザに残すもの（R8。12/17 ユーザー）：途中保存・設定。
// 途中保存は毎晩、朝の鐘の前（夜の演出が終わったとき）に自動で行う。そのときゲームの中はもう翌朝なので、
// 続きは「翌朝」から始まる。ブラウザが落ちても、最後の夜の分から続けられる。

import { CONFIG } from './game/config.js';
import { serializeGame, restoreGame } from './game/save.js';
import { sound } from './src/audio.js';

const SAVE_KEY = 'terravein-save';
const SETTINGS_KEY = 'terravein-settings';
const FRESH_KEY = 'terravein-fresh'; // 「はじめから」で読み込み直したとき（このタブだけ）

// 設定が変わって盤面の大きさなどが合わなくなった保存は使わない
const saveKey = () => [CONFIG.columns, CONFIG.columnWidth, CONFIG.rows, CONFIG.stages?.count ?? 0, Object.keys(CONFIG.biomes).length].join('-');

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

export function saveGame(game) {
  return write(SAVE_KEY, serializeGame(game, { key: saveKey(), meta: { day: game.day, stage: game.stage } }));
}

// 保存があれば game に書き戻して { day, stage, savedAt } を返す。なければ null
export function loadGame(game) {
  const text = read(SAVE_KEY);
  if (!text) return null;
  return restoreGame(game, text, { key: saveKey() });
}

// 保存の中身は読まずに、何日目かだけ見る（タイトル画面の「つづきから」用）
export function savedInfo() {
  try {
    const d = JSON.parse(read(SAVE_KEY));
    return d?.key === saveKey() ? { day: d.meta?.day, stage: d.meta?.stage, savedAt: d.savedAt } : null;
  } catch { return null; }
}

// 「はじめから」：保存を消して、読み込み直す（読み込み直したページはタイトルを飛ばしてすぐ朝へ）
export function startFresh() {
  try { localStorage.removeItem(SAVE_KEY); sessionStorage.setItem(FRESH_KEY, '1'); } catch { /* 何もしない */ }
  location.reload();
}
export function takeFresh() {
  try {
    const v = sessionStorage.getItem(FRESH_KEY);
    sessionStorage.removeItem(FRESH_KEY);
    return Boolean(v);
  } catch { return false; }
}

// ---- 設定 ----
const DEFAULTS = { volume: 1 }; // 1＝これまでの大きさ
export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(read(SETTINGS_KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { write(SETTINGS_KEY, JSON.stringify(s)); }
export function applySettings(s) { sound.setVolume(s.volume); }
