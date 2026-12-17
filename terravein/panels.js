// 遊び方と設定の画面（R8。12/17 ユーザー）。タイトル画面とメニューから開く。
// 画面全体を少し暗くして、真ん中に澄んだ枠。文字はすべて光るドット文字（言葉づかいはホバーの説明文と同じ）。
// Esc か「とじる」で閉じる。

import { CONFIG, COLORS } from './game/config.js';
import { dotImg } from './dottext.js';
import { loadSettings, saveSettings, applySettings, savedInfo, startFresh } from './store.js';
import { sfxUnlock, sfxPlace } from './sfx.js';

const GOLD = '#ffe9b0';
const TEXT = '#f3e2bd';
const SUB = '#d9c49a';
const T = (t, o = {}) => dotImg(t, { px: 11, dot: 2, glow: 0.3, fine: true, color: TEXT, ...o });

// ---- 遊び方：見出しと行（1行ずつ。長い行は枠の幅に収まるように手で折る） ----
function helpPages() {
  const R = CONFIG.rain;
  const pct = (v) => `${Math.round(v * 100)}%`;
  const plots = (CONFIG.stages?.count ?? 1) * Object.keys(CONFIG.biomes).length;
  const sw = (c) => ({ swatch: c });
  return [
    {
      tab: '一日の流れ',
      lines: [
        { h: 'めざすこと' },
        `色の鉱石を掘って雨を降らせ、大地の${plots}か所の景色をそろえます。`,
        '何日でそろえられるかが、あなたの記録になります。',
        { h: '一日の流れ' },
        `朝　地層を掘る。1つの層で${CONFIG.charges}回掘れて、1日に${CONFIG.layersPerDay}層まで（レベルアップで増える）。`,
        '夕　作業場でパイプの部品を並べ、雨の流れを決める。',
        '夜　雨が降る。願いの色の雨で区画が育ち、地層がよみがえる。',
        '朝の鐘を鳴らすと、次の日が始まります。',
        { h: '途中保存' },
        '毎晩、朝の鐘の前に自動で保存します。',
        'ブラウザを閉じても、タイトルの「つづきから」で翌朝から続けられます。',
      ],
    },
    {
      tab: '掘る',
      lines: [
        { h: '鉱石を掘る' },
        '地層にカーソルを合わせると、連鎖の範囲と各タンクに入る量を予告します。',
        '同じ色でつながった鉱石は塊になり、隣の塊へ連鎖して砕けます。',
        'クリックで掘ると、砕けた鉱石はその列の上のタンクに入ります。',
        '右上の「手数」を使い切ったら、看板『次の層 ▼』で下の層へ。',
        { h: '光る印' },
        '✦ 部品　◆ レリック（水色に光る結晶）',
        '隣の鉱石を砕くと一緒に、離れていれば1手で掘り出せます。',
        'レリックは深い層ほど出やすくなります。',
        { h: '新しい地層' },
        'ステージが進むと、地層に新しい種類の石が混ざり始めます。',
        '出てきた夜に「新しい地層」として知らせます。',
      ],
    },
    {
      tab: '作業場',
      lines: [
        { h: 'パイプの部品' },
        'タンクの鉱石は、下から上へまっすぐ流れて、真上の区画に雨として降ります。',
        '右の欄から部品を選んでパイプ盤面に置くと、流れを変えられます。',
        '　流れを移す：曲がり管など。隣の列へ移し、移った先の流れと合流して混ざる',
        '　色を選ぶ：ろ過器など。選んだ色を取り除く',
        '　流れを分ける：半分管など。流れの一部を隣の列へ分ける',
        '　増やす・貯める：濃縮器・貯め置き器など',
        '部品にはコストがあり、置けるのは今夜の上限まで。',
        '盤面の上の「降る雨」に、区画へ降る雨の色と量が出ます。',
        { h: 'レリック' },
        'シャワー全体に効きます。右上の枠に付けて使い、昼ならいつでも付け替えられます。',
      ],
    },
    {
      tab: '雨と大地',
      lines: [
        { h: '雨の色の決まり方' },
        `タンクで多い色の順に見て、2番目の色が1番目の${pct(R.mixRatio)}以上なら混色の雨。`,
        '足りなければ、1番目の色の雨になります。',
        [sw('red'), '赤＋', sw('yellow'), '黄＝', sw('orange'), '橙　', sw('blue'), '青＋', sw('yellow'), '黄＝', sw('green'), '緑　', sw('red'), '赤＋', sw('blue'), '青＝', sw('purple'), '紫'],
        `3色とも1番目の${pct(R.whiteRatio)}以上なら白の雨。白を願う区画でだけ育ちます。`,
        '雨に使われなかった色は「薄まり」になり、そのぶん雨が減ります。',
        { h: '区画と大地' },
        '区画にはそれぞれ願う色があります。願いの色の雨で区画が育ちます。',
        '育てきると、その景色のかけらが大地にはまります。',
        '7色そろうとレベルアップ。次のステージの区画は大きく、要る雨が増えます。',
        '補色の雨は、その区画では育たないかわりに、両隣の雨を増やします。',
        { h: '雨は地層にしみこむ' },
        '雨はその列の地層にもしみこみ、翌朝の地層は雨の色の割合へ寄ります。',
        '今夜の雨が、明日掘れる鉱石を決めます。',
      ],
    },
    {
      tab: '操作',
      lines: [
        { h: '操作' },
        'クリック　鉱石を掘る／部品を置く／置いた部品を持ち上げる',
        '右クリック・R　選んでいる部品を左右反転',
        '1・2・3　部品の色を選ぶ（二連ろ過器の右は 4・5・6）',
        'Esc　部品の選択をやめる／この画面を閉じる',
        '夜の演出はクリックでとばせます。',
        { h: '説明' },
        '名前や数字にカーソルを合わせると、短い説明が出ます。',
      ],
    },
  ];
}

export function createPanels({ frame, guide = null, game = null }) {
  const back = document.createElement('div');
  back.id = 'panel-back';
  back.hidden = true;
  back.innerHTML = `<div id="panel" class="glass">
    <div class="p-head"><div class="p-title"></div><button class="dbtn p-close"></button></div>
    <div class="p-tabs"></div><div class="p-body"></div></div>`;
  frame.appendChild(back);
  const $ = (s) => back.querySelector(s);
  $('.p-close').innerHTML = T('とじる', { color: '#fff1cf' });

  let mode = null;
  let page = 0;
  let confirmNew = false;

  function lineHTML(l) {
    if (typeof l === 'string') return `<div class="p-line">${T(l)}</div>`;
    if (Array.isArray(l)) {
      return `<div class="p-line">${l.map((x) => (typeof x === 'string' ? T(x)
        : `<i class="p-sw" style="background:${COLORS[x.swatch].fill};box-shadow:0 0 6px ${COLORS[x.swatch].glow}"></i>`)).join('')}</div>`;
    }
    return `<div class="p-h">${T(l.h, { color: GOLD, glow: 0.5, px: 12 })}</div>`;
  }

  function renderHelp() {
    const pages = helpPages();
    $('.p-title').innerHTML = T('遊び方', { color: GOLD, glow: 0.6, px: 14 });
    $('.p-tabs').innerHTML = pages.map((p, i) => `<button class="dbtn p-tab ${i === page ? 'on' : ''}" data-page="${i}">${T(p.tab, { color: i === page ? '#fff0a0' : SUB })}</button>`).join('');
    $('.p-body').innerHTML = pages[page].lines.map(lineHTML).join('');
  }

  function renderSettings() {
    const s = loadSettings();
    const info = savedInfo();
    const steps = Math.round(s.volume * 10);
    $('.p-title').innerHTML = T('設定', { color: GOLD, glow: 0.6, px: 14 });
    $('.p-tabs').innerHTML = '';
    const pips = Array.from({ length: 10 }, (_, i) => `<button class="p-pip ${i < steps ? 'on' : ''}" data-vol="${(i + 1) / 10}" title="${(i + 1) * 10}%"></button>`).join('');
    $('.p-body').innerHTML = [
      lineHTML({ h: '音量' }),
      `<div class="p-row"><button class="dbtn p-vol0" data-vol="0">${T(steps ? '音を消す' : '音なし', { color: steps ? '#fff1cf' : '#ff9a7a' })}</button><div class="p-pips">${pips}</div><span class="p-val">${T(`${steps * 10}%`, { color: GOLD })}</span></div>`,
      lineHTML({ h: '案内' }),
      `<div class="p-row"><button class="dbtn p-guide">${T('1日目の案内をもう一度見る', { color: '#fff1cf' })}</button></div>`,
      `<div class="p-line p-note">${T('採掘師・職人・村人のセリフで、一日の流れを案内します。今の場面から始まります。', { color: SUB })}</div>`,
      lineHTML({ h: '途中保存' }),
      `<div class="p-line">${T(info ? `${info.day}日目の朝から続けられます（${new Date(info.savedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} に保存）` : 'まだ保存はありません。最初の夜、朝の鐘の前に保存します。')}</div>`,
      `<div class="p-line p-note">${T('毎晩、朝の鐘の前に自動で保存します。', { color: SUB })}</div>`,
      info ? `<div class="p-row"><button class="dbtn p-new ${confirmNew ? 'warn' : ''}">${T(confirmNew ? 'もう一度押すと、保存を消して1日目から始めます' : '保存を消して、はじめから', { color: confirmNew ? '#ff9a7a' : '#fff1cf' })}</button></div>` : '',
    ].join('');
  }

  function render() {
    $('#panel').classList.toggle('help', mode === 'help');
    if (mode === 'help') renderHelp(); else if (mode === 'settings') renderSettings();
  }

  function open(m) {
    sfxUnlock();
    mode = m;
    confirmNew = false;
    back.hidden = false;
    back.classList.remove('p-in');
    void back.offsetWidth;
    back.classList.add('p-in');
    render();
  }
  function close() { mode = null; back.hidden = true; }

  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('.p-close')) { close(); return; }
    const tab = e.target.closest('[data-page]');
    if (tab) { page = Number(tab.dataset.page); render(); return; }
    const vol = e.target.closest('[data-vol]');
    if (vol) {
      const s = loadSettings();
      s.volume = Number(vol.dataset.vol);
      saveSettings(s);
      applySettings(s);
      sfxPlace(); // 今の大きさで鳴らしてみる
      render();
      return;
    }
    if (e.target.closest('.p-guide')) { guide?.restart(); close(); return; }
    if (e.target.closest('.p-new')) {
      if (!confirmNew) { confirmNew = true; render(); return; }
      startFresh();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (mode && e.key === 'Escape') { e.stopPropagation(); close(); }
  }, true);

  void game;
  return { openHelp: () => open('help'), openSettings: () => open('settings'), close, isOpen: () => !!mode };
}
