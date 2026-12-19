/* Typeless TW V4 Privacy & Security Center Script — Interactive SVG Flow, Live Storage Check & ZH/EN Toggle */
(function () {
  'use strict';

  const FLOW_SCENARIOS = {
    offline: {
      send: '無任何對外傳送。語音辨識、查注音、離線高頻醫療碼與離線 QR 皆於本機完成。',
      never: '錄音、文字、詞庫、病歷內容、API 金鑰與診斷資訊 100% 不離開您的裝置。',
      endpoint: '對外連線端點：無（對外封包 0 bytes）',
      activeNodes: ['node-device', 'node-local'],
      activePaths: ['path-local'],
      mode: 'safe',
    },
    cloud: {
      send: '即時辨識音訊、您勾選的輸出語氣與個人詞庫提示詞，直連您自填金鑰的 AI 供應商。',
      never: '不經過開發者任何伺服器、不建立雲端帳號、不記錄您與 AI 的對話歷程。',
      endpoint: '端點：您自選之 Gemini / OpenAI / Anthropic / DeepSeek / Groq / Deepgram',
      activeNodes: ['node-device', 'node-ai'],
      activePaths: ['path-ai'],
      mode: 'active',
    },
    medical: {
      send: '僅傳送經本機 PiiRedactor 脫敏後的臨床摘要（血壓、劑量、孕週與症狀描述）。',
      never: '病人姓名、台灣身分證（模 10 檢核碼）、病歷號、生日、電話與 Email 於送出前自動遮罩。',
      endpoint: '流程：裝置 → 本機 PiiRedactor 濾網 → 自選 AI 供應商（建議搭配零訓練付費層級或純離線）',
      activeNodes: ['node-device', 'node-pii', 'node-ai'],
      activePaths: ['path-pii', 'path-ai'],
      mode: 'safe',
    },
    sync: {
      send: '您的設定、個人詞庫、片語與加密同步紀錄（含 tombstone 防覆蓋標記）。',
      never: '絕不要求或讀取您 Google 雲端硬碟裡的其他文件、照片或資料夾。',
      endpoint: '端點：您個人 Google Drive 隱藏區（drive.appdata）',
      activeNodes: ['node-device', 'node-gdrive'],
      activePaths: ['path-gdrive'],
      mode: 'active',
    },
  };

  let clearConfirmArmed = false;
  let clearConfirmTimer = null;

  function applySiteTheme(theme) {
    const eff = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', eff);
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', eff === 'dark' ? '#111827' : '#ffffff');
    const btn = document.getElementById('themeToggleBtn');
    if (btn) btn.textContent = eff === 'dark' ? '淺色模式' : '深色模式';
  }

  function toggleSiteTheme() {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('ttw_web_theme', next); } catch (_) {}
    applySiteTheme(next);
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem('ttw_web_theme'); } catch (_) {}
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    applySiteTheme(saved || (mq && mq.matches ? 'dark' : 'light'));
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', function (e) {
        let cur = null;
        try { cur = localStorage.getItem('ttw_web_theme'); } catch (_) {}
        if (!cur) applySiteTheme(e.matches ? 'dark' : 'light');
      });
    }
  }

  function setFlowScenario(key) {
    const info = FLOW_SCENARIOS[key];
    if (!info) return;
    document.querySelectorAll('[data-flow-btn]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-flow-btn') === key);
    });
    document.querySelectorAll('.flow-node').forEach(function (node) {
      const on = info.activeNodes.includes(node.id);
      node.classList.toggle('active', on && info.mode === 'active');
      node.classList.toggle('safe', on && info.mode === 'safe');
      node.classList.toggle('dim', !on);
    });
    document.querySelectorAll('.flow-path').forEach(function (p) {
      const on = info.activePaths.includes(p.id);
      p.classList.toggle('active', on && info.mode === 'active');
      p.classList.toggle('safe', on && info.mode === 'safe');
    });
    const sendEl = document.getElementById('flowSendText');
    const neverEl = document.getElementById('flowNeverText');
    const epEl = document.getElementById('flowEndpointText');
    if (sendEl) sendEl.textContent = info.send;
    if (neverEl) neverEl.textContent = info.never;
    if (epEl) epEl.textContent = info.endpoint;
  }

  function inspectBrowserStorage() {
    const rawCookie = (typeof document.cookie === 'string' ? document.cookie : '').trim();
    const cookies = rawCookie ? rawCookie.split(';').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    let lsCount = 0;
    let ssCount = 0;
    let hasKeyStored = false;
    const keyHintRe = /(api_?key|groq_?key|deepgram_?key|token)/i;
    try {
      lsCount = localStorage.length;
      for (let i = 0; i < localStorage.length; i++) {
        if (keyHintRe.test(String(localStorage.key(i) || ''))) hasKeyStored = true;
      }
    } catch (_) {}
    try {
      ssCount = sessionStorage.length;
      for (let i = 0; i < sessionStorage.length; i++) {
        if (keyHintRe.test(String(sessionStorage.key(i) || ''))) hasKeyStored = true;
      }
    } catch (_) {}

    const cEl = document.getElementById('chkCookieCount');
    const sEl = document.getElementById('chkStorageCount');
    const kEl = document.getElementById('chkKeyStatus');
    if (cEl) {
      cEl.textContent = String(cookies.length) + ' 個';
      cEl.className = 'check-val' + (cookies.length > 0 ? ' warn' : '');
    }
    if (sEl) sEl.textContent = String(lsCount + ssCount) + ' 項';
    if (kEl) {
      kEl.textContent = hasKeyStored ? '偵測到本機設定' : '無金鑰殘留';
      kEl.className = 'check-val' + (hasKeyStored ? ' warn' : '');
    }
    return { cookieCount: cookies.length, storageCount: lsCount + ssCount, hasKeyStored };
  }

  function wipeBrowserStorage() {
    const btn = document.getElementById('wipeStorageBtn');
    const msg = document.getElementById('wipeStorageMsg');
    if (!clearConfirmArmed) {
      clearConfirmArmed = true;
      if (btn) btn.textContent = '再點一次確認全部清除';
      if (msg) msg.textContent = '此操作將清除本網域下儲存的網頁版主題偏好、設定與 API 金鑰（不影響桌機／Android App 與 Google Drive）。';
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(function () {
        clearConfirmArmed = false;
        if (btn) btn.textContent = '一鍵清除本網站所有瀏覽器儲存資料';
      }, 5000);
      return;
    }
    clearConfirmArmed = false;
    clearTimeout(clearConfirmTimer);
    try { localStorage.clear(); } catch (_) {}
    try { sessionStorage.clear(); } catch (_) {}
    inspectBrowserStorage();
    if (btn) btn.textContent = '一鍵清除本網站所有瀏覽器儲存資料';
    if (msg) msg.textContent = '✓ 已清除本網站於此瀏覽器的所有 localStorage 與 sessionStorage 資料。';
  }

  function setPolicyLang(lang) {
    const isEn = lang === 'en';
    document.documentElement.lang = isEn ? 'en' : 'zh-Hant-TW';
    const zh = document.getElementById('langZhPanel');
    const en = document.getElementById('langEnPanel');
    if (zh) zh.classList.toggle('active', !isEn);
    if (en) en.classList.toggle('active', isEn);
    document.querySelectorAll('[data-lang-btn]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang-btn') === (isEn ? 'en' : 'zh'));
    });
  }

  function initEvents() {
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.addEventListener('click', toggleSiteTheme);

    document.querySelectorAll('[data-flow-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { setFlowScenario(btn.getAttribute('data-flow-btn')); });
    });

    document.querySelectorAll('[data-lang-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { setPolicyLang(btn.getAttribute('data-lang-btn')); });
    });

    const refreshBtn = document.getElementById('refreshStorageBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', inspectBrowserStorage);

    const wipeBtn = document.getElementById('wipeStorageBtn');
    if (wipeBtn) wipeBtn.addEventListener('click', wipeBrowserStorage);

    const printBtn = document.getElementById('printPolicyBtn');
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
  }

  window.__ttwPrivacyApi = {
    setFlowScenario,
    inspectBrowserStorage,
    wipeBrowserStorage,
    setPolicyLang,
  };

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initEvents();
    setFlowScenario('medical');
    inspectBrowserStorage();
    if (typeof location !== 'undefined' && location.hash === '#en-summary') {
      setPolicyLang('en');
    }
  });
})();
