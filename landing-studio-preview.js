/* Typeless TW — Studio v6 Interactive Micro-Stage & Accessible Keyboard Tablist Navigation */
(function () {
  'use strict';

  const DOMAIN_NOTES = {
    sub: '字幕工作區：自動標出卡詞、重複句與換氣停頓；支援原地標記重點套用 6 款關鍵字強調動畫、25 語雙語字幕、智慧重新斷句與點字原地補錄配音。',
    text: '文字工作區：內建 37 款封面與片中動態標題卡（含極簡純色、手繪筆刷與透明底框），單行自動收緊光學置中，可自訂三段動效並同步個人風格，也能放進人物背後營造立體景深。',
    broll: '空鏡工作區：輸入關鍵字即從多個免費正版圖庫挑選空鏡預覽並鋪上時間軸，搭配雙機位教學圓窗自由拖曳擺位，快速豐富口播畫面。',
    sticker: '貼圖工作區：匯入照片即可在本機一鍵去背做成貼紙外框，或選用超過 1,300 款圖示與動態跟隨效果。',
    audio: '音訊工作區：內建錄音棚人聲淨化、本機去迴音降噪與免費公版配樂音效，說話時配樂自動壓低音量，人聲清晰不刺耳。',
    frame: '畫面工作區：點選一鍵視覺總監自動完成膚色調色與動態包裝，支援拿照片一鍵追色、16 款電影風格，並在播放中即時預覽人物去背、景深模糊與滿版全螢幕。',
    shorts: '精華工作區：自動從長片挑出重點並批次輸出多支直式短片，支援智慧跟隨說話者、雙人上下分屏，並把雙語字幕鎖在社群按鈕安全區內。',
  };

  const LAYER_SUBS = {
    sub: '點掉多餘贅字，雙語字幕自動避開社群按鈕安全區',
    behind: '大標題立體疊在人物後方，前景說話字幕依然清晰',
    matting: '影片播放中即時去背與景深模糊，邊播邊調免等待',
  };

  function initStudioPreview() {
    const stage = document.getElementById('v6MicroStage');
    const subEl = document.getElementById('v6StageSubText');
    const hintEl = document.getElementById('v6DockHint');
    if (!stage) return;

    document.querySelectorAll('[data-v6-layer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const layer = btn.getAttribute('data-v6-layer') || 'behind';
        stage.setAttribute('data-layer', layer);
        document.querySelectorAll('[data-v6-layer]').forEach(function (b) {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (subEl && LAYER_SUBS[layer]) subEl.textContent = LAYER_SUBS[layer];
      });
    });

    document.querySelectorAll('[data-v6-domain]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const dom = btn.getAttribute('data-v6-domain') || 'frame';
        document.querySelectorAll('[data-v6-domain]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        if (hintEl && DOMAIN_NOTES[dom]) hintEl.textContent = DOMAIN_NOTES[dom];
        if (dom === 'text') {
          const behindBtn = document.querySelector('[data-v6-layer="behind"]');
          if (behindBtn) behindBtn.click();
        } else if (dom === 'frame') {
          const matBtn = document.querySelector('[data-v6-layer="matting"]');
          if (matBtn) matBtn.click();
        } else if (dom === 'sub') {
          const subBtn = document.querySelector('[data-v6-layer="sub"]');
          if (subBtn) subBtn.click();
        }
      });
    });
  }

  function initAccessibleTablists() {
    document.querySelectorAll('[role="tablist"]').forEach(function (tablist) {
      tablist.addEventListener('keydown', function (e) {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
        const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
        if (tabs.length < 2) return;
        const idx = tabs.indexOf(document.activeElement);
        if (idx < 0) return;
        e.preventDefault();
        let next = idx;
        if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        tabs[next].focus();
        tabs[next].click();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      initStudioPreview();
      initAccessibleTablists();
    });
  } else {
    initStudioPreview();
    initAccessibleTablists();
  }
})();
