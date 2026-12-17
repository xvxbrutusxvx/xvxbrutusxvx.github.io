// 途中保存（R8。12/17 ユーザー）：ゲームの状態を文字（JSON）にして、また戻す。DOM に触らない（Node でも動く）。
// 保存するのは Game の持ち物すべて（設定 cfg を除く）。乱数は進み具合だけを保存する。
// Set は { __set: [...] }、Map は { __map: [...] } の形にして戻す。関数（デバッグ用の上書きなど）は保存しない。

export const SAVE_VERSION = 1;

function pack(v) {
  if (v instanceof Set) return { __set: [...v].map(pack) };
  if (v instanceof Map) return { __map: [...v].map(([k, x]) => [pack(k), pack(x)]) };
  if (Array.isArray(v)) return v.map(pack);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (typeof x !== 'function') o[k] = pack(x);
    return o;
  }
  return v;
}

function unpack(v) {
  if (Array.isArray(v)) return v.map(unpack);
  if (v && typeof v === 'object') {
    if (Array.isArray(v.__set)) return new Set(v.__set.map(unpack));
    if (Array.isArray(v.__map)) return new Map(v.__map.map(([k, x]) => [unpack(k), unpack(x)]));
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = unpack(x);
    return o;
  }
  return v;
}

// key：設定が変わって保存が合わなくなったのを見分ける印（区画の総数など。呼ぶ側が決める）
export function serializeGame(game, { key = '', meta = {} } = {}) {
  const state = {};
  for (const [k, v] of Object.entries(game)) {
    if (k === 'cfg' || k === 'rng' || typeof v === 'function') continue;
    state[k] = pack(v);
  }
  return JSON.stringify({ v: SAVE_VERSION, key, savedAt: Date.now(), rng: game.rng.getState(), state, meta });
}

// 合わない保存（版が違う・key が違う・壊れている）なら null。合えば game に書き戻して meta を返す
export function restoreGame(game, text, { key = '' } = {}) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || data.v !== SAVE_VERSION || data.key !== key || !data.state) return null;
  for (const [k, v] of Object.entries(data.state)) game[k] = unpack(v);
  game.rng.setState(data.rng);
  return { savedAt: data.savedAt, ...(data.meta ?? {}) };
}
