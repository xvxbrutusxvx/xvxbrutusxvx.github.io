// 公開版かどうか（12/17）。ここは false のまま。公開用フォルダを作る tools/build-release.mjs が true に書き換える。
// 公開版では：デバッグのメニュー・見た目確認用のURL（?demo など）・開発用の窓口（window.game など）を使わない。
export const RELEASE = true;

// 開発中だけ、確認用に window へ出す
export function expose(obj) {
  if (!RELEASE) Object.assign(window, obj);
}

// 公開版で受け付けるURLの指定（遊ぶ人向けのものだけ）
const PUBLIC_PARAMS = ['guide'];
export function pageParams() {
  const p = new URLSearchParams(location.search);
  if (!RELEASE) return p;
  const out = new URLSearchParams();
  for (const k of PUBLIC_PARAMS) if (p.has(k)) out.set(k, p.get(k));
  return out;
}
