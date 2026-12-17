/**
 * ColorRock サウンドエンジン（Web Audio API プロシージャル SE & 環境BGM）
 * - マスターコンプレッサー（DynamicsCompressorNode）＆カテゴリ別スロットルにより、
 *   黒鉱石の大連鎖や高速連打でも音が爆音化・クリップしない心地よい音響設計
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.seGain = null;
    this.muted = false;
    this.volume = 1; // 設定の音量（0〜1）。全体の音の大きさにかける
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.currentPhase = 'dig';
    this.currentTier = 1;
    this._lastPlayedAt = new Map();
    this._splashChainStep = 0;
    this._lastSplashAt = 0;
  }

  /** カテゴリ別の最小発音間隔ガード（同時多重発音による爆音増幅を防止） */
  _canPlay(key, cooldownMs = 80) {
    const now = performance.now();
    const prev = this._lastPlayedAt.get(key) || 0;
    if (now - prev < cooldownMs) return false;
    this._lastPlayedAt.set(key, now);
    return true;
  }

  /** 初回クリック／タップ時に AudioContext を起動 */
  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      // マスターコンプレッサー：大連鎖でも耳に刺さらない一定の上限に収める
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(10, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.16, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.68 * this.volume;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.seGain = this.ctx.createGain();
      this.seGain.gain.value = 0.78;
      this.seGain.connect(this.compressor);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.24;
      this.bgmGain.connect(this.compressor);

      this.startBgmLoop();
      this._watchFocus();
    }
    if (this.ctx && this.ctx.state === 'suspended' && this._inPlay()) {
      this.ctx.resume().catch(() => {});
    }
  }

  /** 遊んでいる最中か：画面が見えていて、ウィンドウが手前にある（12/11 ユーザー：裏に回したら鳴らさない） */
  _inPlay() {
    return document.visibilityState === 'visible' && document.hasFocus();
  }

  /** タブを隠す・ほかのウィンドウを手前にすると、BGM も効果音も止める。戻ると続きから鳴る */
  _watchFocus() {
    const sync = () => {
      if (!this.ctx) return;
      if (this._inPlay()) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      } else if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('blur', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('pagehide', () => this.ctx?.suspend().catch(() => {}));
    sync(); // 裏にある間に鳴らし始めた場合も、すぐ止める
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.68 * this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.setMuted(this.muted);
  }

  toggleMute() {
    this.unlock();
    this.setMuted(!this.muted);
    return this.muted;
  }

  setContextState(phase, tier = 1) {
    this.currentPhase = phase || 'dig';
    this.currentTier = tier || 1;
  }

  /** 澄んだベル／クリスタル系トーンを1音鳴らす */
  playTone(freq, { type = 'sine', dur = 0.16, vol = 0.20, delay = 0, attack = 0.008, slideTo = null, dest = 'se' } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(dest === 'bgm' ? this.bgmGain : this.seGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** 短いノイズバースト（岩の砕け・シャワーの水しぶき用） */
  playNoise({ dur = 0.09, vol = 0.14, filterFreq = 1400, filterType = 'bandpass', delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.4);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime + delay;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.seGain);
    src.start(t0);
  }

  /** 硬い岩を軽く削った音 */
  playChip() {
    this.unlock();
    if (!this._canPlay('chip', 45)) return;
    this.playNoise({ dur: 0.05, vol: 0.11, filterFreq: 1850 });
    this.playTone(270 + Math.random() * 50, { type: 'triangle', dur: 0.055, vol: 0.11, slideTo: 160 });
  }

  /** 岩＆鉱石を砕いた爽快音 */
  playDig({ oreCount = 0, isSecondary = false } = {}) {
    this.unlock();
    if (!this._canPlay('dig', 45)) return;
    this.playNoise({ dur: 0.08, vol: 0.13, filterFreq: 1200 });
    this.playTone(175, { type: 'triangle', dur: 0.08, vol: 0.13, slideTo: 88 });

    if (oreCount > 0) {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const baseFreq = pentatonic[Math.min(pentatonic.length - 1, Math.floor(Math.random() * pentatonic.length))];
      this.playTone(baseFreq, { type: 'sine', dur: 0.20, vol: 0.15, delay: 0.012 });
      this.playTone(baseFreq * 1.5, { type: 'sine', dur: 0.16, vol: 0.08, delay: 0.03 });
      if (isSecondary) {
        this.playTone(baseFreq * 1.25, { type: 'triangle', dur: 0.22, vol: 0.11, delay: 0.045 });
      }
    }
  }

  /** 飛沫による自動混色（化学反応）のキラキラ上昇SE */
  playSplashMix(reactionCount = 1) {
    this.unlock();
    if (!this._canPlay('splash', 75)) return;
    const now = performance.now();
    if (now - this._lastSplashAt > 650) {
      this._splashChainStep = 0;
    } else {
      this._splashChainStep = Math.min(7, this._splashChainStep + 1);
    }
    this._lastSplashAt = now;

    const scale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
    const f1 = scale[this._splashChainStep % scale.length];
    const f2 = f1 * 1.25;
    this.playTone(f1, { type: 'sine', dur: 0.18, vol: 0.13, attack: 0.005 });
    this.playTone(f2, { type: 'sine', dur: 0.22, vol: 0.11, delay: 0.035 });
    if (reactionCount >= 2) {
      this.playTone(f1 * 1.5, { type: 'triangle', dur: 0.20, vol: 0.08, delay: 0.065 });
    }
  }

  /** 補色バーストの爽快和音（爆音化しないようスロットル＆適度な音量） */
  playBurst() {
    this.unlock();
    if (!this._canPlay('burst', 140)) return;
    this.playNoise({ dur: 0.18, vol: 0.16, filterFreq: 950, filterType: 'lowpass' });
    this.playTone(145, { type: 'triangle', dur: 0.18, vol: 0.18, slideTo: 65 });
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this.playTone(f, { type: 'sine', dur: 0.34, vol: 0.11, delay: 0.015 + idx * 0.03 });
    });
  }

  /** 特殊鉱石（白・黒・虹）の専用SE（大連鎖時の爆音防止スロットル付き） */
  playSpecial(type) {
    this.unlock();
    if (type === 'white') {
      if (!this._canPlay('spec_white', 150)) return;
      [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
        this.playTone(f, { type: 'sine', dur: 0.28, vol: 0.11, delay: i * 0.038 });
      });
    } else if (type === 'black') {
      // 黒曜石の大亀裂：大連鎖しても驚かない落ち着いた低音＋クリスタル響き
      if (!this._canPlay('spec_black', 180)) return;
      this.playNoise({ dur: 0.16, vol: 0.11, filterFreq: 560, filterType: 'lowpass' });
      this.playTone(125, { type: 'triangle', dur: 0.18, vol: 0.13, slideTo: 62 });
      this.playTone(392.0, { type: 'sine', dur: 0.22, vol: 0.09, delay: 0.035 });
    } else if (type === 'rainbow' || type === 'blessing') {
      if (!this._canPlay('spec_rainbow', 200)) return;
      [587.33, 739.99, 880.0, 1174.66, 1318.51].forEach((f, i) => {
        this.playTone(f, { type: 'sine', dur: 0.34, vol: 0.11, delay: i * 0.045 });
      });
    }
  }

  /** ご神木のつぼみ開花SE */
  playBloom() {
    this.unlock();
    if (!this._canPlay('bloom', 220)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playTone(f, { type: 'sine', dur: 0.40, vol: 0.13, delay: i * 0.06 });
    });
  }

  /** Tier解放＆全消しおかわりの祝福ファンファーレ */
  playTierUp() {
    this.unlock();
    if (!this._canPlay('tierup', 350)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      this.playTone(f, { type: 'sine', dur: 0.48, vol: 0.13, delay: i * 0.065 });
      this.playTone(f * 0.5, { type: 'triangle', dur: 0.40, vol: 0.06, delay: i * 0.065 });
    });
  }

  /** 2系統強化木札クリック時の温かな木琴＋キラリ音 */
  playSkillUnlock() {
    this.unlock();
    this.playTone(440, { type: 'triangle', dur: 0.14, vol: 0.18 });
    this.playTone(554.37, { type: 'triangle', dur: 0.16, vol: 0.18, delay: 0.06 });
    this.playTone(659.25, { type: 'sine', dur: 0.30, vol: 0.19, delay: 0.12 });
    this.playTone(880, { type: 'sine', dur: 0.34, vol: 0.14, delay: 0.18 });
  }

  /** 夜のシャワー散布の優しい水しぶき音 */
  playShower() {
    this.unlock();
    this.playNoise({ dur: 0.40, vol: 0.11, filterFreq: 2400, filterType: 'bandpass' });
    this.playTone(659.25, { type: 'sine', dur: 0.26, vol: 0.08, delay: 0.05 });
    this.playTone(880.0, { type: 'sine', dur: 0.28, vol: 0.07, delay: 0.14 });
  }

  /** 翌朝の爽やかな目覚めチャイム */
  playRipple(dropEv) {
    this.unlock();
    if (!this.ctx || this.muted || !dropEv) return;
    // 色彩の波紋：澄んだ結晶チャイム
    const baseFreqs = { red: 440, blue: 523.25, yellow: 587.33, rainbow: 659.25 };
    const f0 = baseFreqs[dropEv.originColor] || 493.88;
    this.playTone(f0, { type: 'triangle', dur: 0.22, vol: 0.16, slideTo: f0 * 1.25 });
    this.playTone(f0 * 1.5, { type: 'sine', dur: 0.28, vol: 0.12, delay: 0.04 });
    if (dropEv.gemCount >= 20) {
      this.playTone(f0 * 2.0, { type: 'sine', dur: 0.34, vol: 0.11, delay: 0.09 });
    }
    // 加工機点火の低音ボッという音（少し遅れて）
    this.playTone(130, { type: 'sawtooth', dur: 0.24, vol: 0.07, delay: 0.85, slideTo: 220 });
  }

  playFurnaceIgnite() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    // 「ぼぅっ！」という暖かく力強い着火音
    this.playNoise({ dur: 0.36, vol: 0.20, filterFreq: 420, filterType: 'lowpass' });
    this.playTone(95, { type: 'sine', dur: 0.32, vol: 0.16, slideTo: 165 });
    this.playTone(140, { type: 'triangle', dur: 0.24, vol: 0.10, delay: 0.04, slideTo: 85 });
  }

  playLeverClunk() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    // 「ガコン！」という重厚な金属レバー音
    this.playNoise({ dur: 0.07, vol: 0.18, filterFreq: 1100, filterType: 'bandpass' });
    this.playTone(185, { type: 'square', dur: 0.08, vol: 0.12, slideTo: 92 });
    this.playTone(320, { type: 'triangle', dur: 0.11, vol: 0.10, delay: 0.05, slideTo: 140 });
  }

  playElevatorStopThud() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    // 到着時の「ガクンッ！」という重みのある停止衝撃音
    this.playNoise({ dur: 0.18, vol: 0.22, filterFreq: 380, filterType: 'lowpass' });
    this.playTone(110, { type: 'sine', dur: 0.22, vol: 0.22, slideTo: 48 });
    this.playTone(260, { type: 'triangle', dur: 0.09, vol: 0.09, delay: 0.03, slideTo: 130 });
  }

  /** パイプ排出口から欠片・核が飛び出すときの「ポコッ」音 */
  playPipePop(isCore = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const key = isCore ? 'pipe_pop_core' : 'pipe_pop_frag';
    if (!this._canPlay(key, 52)) return;
    const jitter = 0.92 + Math.random() * 0.18;
    if (isCore) {
      // 上段の核：やや丸みのある低め「ポコン」
      const f0 = 230 * jitter;
      this.playTone(f0, { type: 'sine', dur: 0.085, vol: 0.11, slideTo: f0 * 1.75, attack: 0.004 });
      this.playTone(f0 * 2.1, { type: 'triangle', dur: 0.04, vol: 0.045, delay: 0.012 });
    } else {
      // 地上ノズルの欠片：軽やかで可愛い「ポコッ」
      const f0 = 360 * jitter;
      this.playTone(f0, { type: 'sine', dur: 0.075, vol: 0.10, slideTo: f0 * 1.85, attack: 0.003 });
      this.playTone(f0 * 2.4, { type: 'sine', dur: 0.045, vol: 0.04, delay: 0.01 });
    }
  }

  /** エレベーター到着後の澄んだ到着音「チーン♪」 */
  playElevatorDing() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    if (!this._canPlay('elev_ding', 240)) return;
    const f0 = 1318.51; // E6：澄んだエレベーターベル
    this.playTone(f0, { type: 'sine', dur: 0.82, vol: 0.14, attack: 0.003 });
    this.playTone(f0 * 2.0, { type: 'sine', dur: 0.56, vol: 0.075, attack: 0.003 });
    this.playTone(f0 * 2.756, { type: 'sine', dur: 0.34, vol: 0.042, attack: 0.002 });
    this.playTone(f0 * 4.08, { type: 'triangle', dur: 0.055, vol: 0.05, attack: 0.001 });
  }

  playMorning() {
    this.unlock();
    this.playTone(659.25, { type: 'sine', dur: 0.26, vol: 0.10 });
    this.playTone(783.99, { type: 'sine', dur: 0.30, vol: 0.11, delay: 0.09 });
    this.playTone(1046.5, { type: 'sine', dur: 0.40, vol: 0.12, delay: 0.18 });
  }

  /**
   * 町の鐘の音（金属の非整数倍音を重ねた澄んだ鐘の響き）
   * - mode === 'start': 朝の出発を告げる澄んだ2連鐘（カーン、カーン♪）
   * - mode === 'end'  : 夕方の採掘終了を告げる落ち着いた深みのある鐘（ゴーン…）
   */
  playBell(mode = 'start') {
    this.unlock();
    if (!this.ctx || this.muted) return;

    const strikeBell = (baseFreq, delaySec, durSec, peakVol) => {
      // 鐘特有の倍音比（基音・オクターブ・短3度寄り金属倍音・高次倍音）
      const partials = [
        { mul: 1.00, vol: 1.00, dur: durSec },
        { mul: 2.00, vol: 0.52, dur: durSec * 0.72 },
        { mul: 2.756, vol: 0.32, dur: durSec * 0.48 },
        { mul: 4.07, vol: 0.16, dur: durSec * 0.28 },
      ];
      for (const p of partials) {
        this.playTone(baseFreq * p.mul, {
          type: 'sine',
          dur: p.dur,
          vol: peakVol * p.vol,
          delay: delaySec,
          attack: 0.004,
        });
      }
      // 打ち鳴らす瞬間の小さな金属アタック音
      this.playTone(baseFreq * 5.4, {
        type: 'triangle',
        dur: 0.06,
        vol: peakVol * 0.24,
        delay: delaySec,
        attack: 0.002,
      });
    };

    if (mode === 'end') {
      // 終了の鐘：少し低めで温かい余韻（ゴーン…）
      strikeBell(392.0, 0, 1.35, 0.16);
      strikeBell(587.33, 0.22, 1.15, 0.10);
    } else {
      // 開始の鐘：澄んだ軽やかな2連鐘（カーン、カーン♪）
      strikeBell(523.25, 0, 0.95, 0.15);
      strikeBell(659.25, 0.18, 1.10, 0.14);
    }
  }

  /**
   * 地下エレベーター降下時の鎖＆歯車＆着底ガコン音
   */
  playElevatorChain(slideDurSec = 0.82) {
    this.unlock();
    if (!this.ctx || this.muted) return;

    // 1. レバーをガコンと下げる音（0.05s）
    this.playTone(180, { type: 'square', dur: 0.08, vol: 0.08, delay: 0.04, endFreq: 110 });
    this.playTone(540, { type: 'triangle', dur: 0.05, vol: 0.06, delay: 0.06 });

    // 2. 鎖のリンクが噛み合いながら降りていく「ガチャ・ガチャ・ガチャ…」連続音
    const startDelay = 0.18;
    const steps = 9;
    const stepGap = slideDurSec / steps;
    for (let i = 0; i < steps; i++) {
      const t = startDelay + i * stepGap;
      // 低い歯車の唸り
      this.playTone(95 + (i % 2) * 14, { type: 'sawtooth', dur: 0.08, vol: 0.045, delay: t, endFreq: 78 });
      // 鉄鎖の金属クリック音
      this.playTone(720 + (i % 3) * 110, { type: 'triangle', dur: 0.045, vol: 0.065, delay: t + 0.01, endFreq: 420 });
      this.playTone(1380 + (i % 2) * 180, { type: 'sine', dur: 0.03, vol: 0.04, delay: t + 0.015 });
    }

    // 3. 着底の「ガコン！」重い停止音
    const landT = startDelay + slideDurSec;
    this.playTone(115, { type: 'triangle', dur: 0.22, vol: 0.15, delay: landT, endFreq: 48 });
    this.playTone(290, { type: 'square', dur: 0.09, vol: 0.07, delay: landT, endFreq: 140 });
  }

  /** 朝昼夕夜で表情が変わる穏やかなプロシージャル環境BGM */
  startBgmLoop() {
    if (this.bgmTimer || this.noBgm) return; // noBgm：本番の画面（hd/sfx.js）は BGM なし（12/14 ユーザー）
    const dayScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25];
    const nightScale = [220.0, 261.63, 329.63, 392.0, 493.88, 523.25];
    const pattern = [0, 2, 4, 3, 5, 4, 2, 1];

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const isNight = this.currentPhase === 'night' || this.currentPhase === 'evening';
      const scale = isNight ? nightScale : dayScale;
      const idx = pattern[this.bgmStep % pattern.length];
      const freq = scale[idx % scale.length];

      this.playTone(freq, {
        type: 'sine',
        dur: isNight ? 1.35 : 0.72,
        vol: isNight ? 0.17 : 0.14,
        attack: isNight ? 0.08 : 0.02,
        dest: 'bgm',
      });

      if (this.bgmStep % 4 === 0) {
        this.playTone(freq * 0.5, {
          type: 'triangle',
          dur: 1.4,
          vol: 0.10,
          attack: 0.06,
          dest: 'bgm',
        });
      }
      if (this.currentTier >= 2 && this.bgmStep % 4 === 2) {
        this.playTone(freq * 2, {
          type: 'sine',
          dur: 0.9,
          vol: 0.055,
          attack: 0.04,
          dest: 'bgm',
        });
      }
      this.bgmStep += 1;
    }, 620);
  }
}

export const sound = new SoundEngine();
