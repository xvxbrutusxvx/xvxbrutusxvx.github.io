// 本番の画面の効果音（音の作り方は旧 v3 の src/audio.js の道具を使う）
// 12/14 ユーザー「鉱石を掘ったところが無音なので、採掘音がほしい」
import { sound } from './src/audio.js';

// 音を出せるようにする（ブラウザはクリックの中でしか音を始めさせないので、クリックのたびに呼ぶ）
export const sfxUnlock = () => sound.unlock();

// つるはしが岩に当たった瞬間：「カツン」（高い金属の当たり）＋「ゴッ」（岩の手ごたえ）
export function sfxStrike() {
  sound.unlock();
  if (!sound.ctx || sound.muted) return;
  sound.playNoise({ dur: 0.045, vol: 0.16, filterFreq: 3200, filterType: 'highpass' });
  sound.playTone(1180 + Math.random() * 120, { type: 'triangle', dur: 0.07, vol: 0.12, slideTo: 760 });
  sound.playNoise({ dur: 0.12, vol: 0.2, filterFreq: 520, filterType: 'lowpass', delay: 0.01 });
  sound.playTone(150, { type: 'sine', dur: 0.12, vol: 0.16, slideTo: 70, delay: 0.01 });
}

// 鉱石の塊がひとつ砕けた：岩の割れる音＋宝石の澄んだ音。連鎖が先へ進むほど音が上がる
const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
export function sfxCrack(hop = 0, size = 1) {
  if (!sound.ctx || sound.muted) return;
  if (!sound._canPlay('crack', 40)) return;
  const big = Math.min(1, size / 6);
  sound.playNoise({ dur: 0.1 + big * 0.06, vol: 0.12 + big * 0.06, filterFreq: 900 + Math.random() * 300, filterType: 'bandpass' });
  sound.playTone(200, { type: 'triangle', dur: 0.08, vol: 0.1, slideTo: 90 });
  const f = SCALE[Math.min(SCALE.length - 1, hop)];
  sound.playTone(f, { type: 'sine', dur: 0.22, vol: 0.12, delay: 0.015 });
  sound.playTone(f * 1.5, { type: 'sine', dur: 0.16, vol: 0.05, delay: 0.03 });
}

// 爆ぜ石が爆ぜた：低い「ドン」＋はじける砂利の音
export function sfxBurst() {
  if (!sound.ctx || sound.muted) return;
  if (!sound._canPlay('burst', 60)) return;
  sound.playTone(110, { type: 'sine', dur: 0.32, vol: 0.26, slideTo: 38 });
  sound.playNoise({ dur: 0.3, vol: 0.24, filterFreq: 420, filterType: 'lowpass' });
  sound.playNoise({ dur: 0.18, vol: 0.12, filterFreq: 2600, filterType: 'highpass', delay: 0.03 });
}

// 本番の画面は BGM なし（12/14 ユーザー「BGMはOFF」）
sound.noBgm = true;
const ok = () => sound.ctx && !sound.muted;

// ---- 昼 ----
// 採掘師が投げた鉱石が作業場の床に落ちる：軽い「ポコッ」
export function sfxOreIn() { if (ok()) sound.playPipePop(false); }

// 部品を置く：金具がはまる「カチャン」
export function sfxPlace() {
  if (!ok()) return;
  sound.playNoise({ dur: 0.05, vol: 0.12, filterFreq: 2600, filterType: 'bandpass' });
  sound.playTone(620, { type: 'triangle', dur: 0.07, vol: 0.12, slideTo: 420 });
  sound.playTone(240, { type: 'sine', dur: 0.1, vol: 0.1, delay: 0.035, slideTo: 150 });
}
// 部品を持ち上げる：外れる「カコッ」（置く音より軽く、上がる音）
export function sfxLift() {
  if (!ok()) return;
  sound.playNoise({ dur: 0.04, vol: 0.09, filterFreq: 2200, filterType: 'bandpass' });
  sound.playTone(330, { type: 'triangle', dur: 0.08, vol: 0.1, slideTo: 560 });
}
// 部品・レリックを拾う：きらっと上がる音（レリックは少し豪華に）
export function sfxLoot(kind = 'part') {
  if (!ok()) return;
  const notes = kind === 'relic' ? [783.99, 987.77, 1174.66, 1567.98] : [659.25, 880.0, 1174.66];
  notes.forEach((f, i) => sound.playTone(f, { type: 'sine', dur: 0.26, vol: 0.1, delay: i * 0.05 }));
}

// ---- 夕方〜朝 ----
// ポンプから塊が飛び出す：丸い「ポコン」
export function sfxLumpOut() { if (ok()) sound.playPipePop(true); }
// 住人が塊をシャワーの口へ投げ込む：「ちゃぽん」
export function sfxSplash() {
  if (!ok() || !sound._canPlay('splash', 60)) return;
  sound.playNoise({ dur: 0.12, vol: 0.08, filterFreq: 1800, filterType: 'bandpass' });
  const f = 520 + Math.random() * 80;
  sound.playTone(f, { type: 'sine', dur: 0.12, vol: 0.09, slideTo: f * 1.6 });
}
// シャワーから雨が出る
export function sfxShower() { if (ok() && sound._canPlay('shower', 120)) sound.playShower(); }
// 地層が新しいマスで戻る：小さな「ぽこぽこ」
export function sfxRegen() {
  if (!ok()) return;
  for (let i = 0; i < 4; i++) {
    const f = 300 + Math.random() * 160;
    sound.playTone(f, { type: 'sine', dur: 0.07, vol: 0.05, slideTo: f * 1.7, delay: i * 0.09 + Math.random() * 0.03 });
  }
}
// 育てきった色の光が大地へ飛び立つ
export function sfxOrb() {
  if (!ok()) return;
  sound.playTone(523.25, { type: 'sine', dur: 0.5, vol: 0.08, slideTo: 1046.5 });
}
// 光が届いて、大地の片がはまる（大地が育つ）
export function sfxPieceIn() { if (ok()) sound.playBloom(); }
// 7つそろってレベルアップ
export function sfxLevelUp() { if (ok()) sound.playTierUp(); }
// 早朝になった
export function sfxDawn() { if (ok()) sound.playMorning(); }
