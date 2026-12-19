/* Typeless TW V4 Flagship Landing Script — Zero Native Dialogs, Zero External Deps */
(function () {
  'use strict';

  const SITE_BASE = 'https://blue130icelog.github.io/typeless-tw-site/';
  let cachedVersion = null, islandMode = 'recording', islandStartMs = performance.now();
  let wavePhase = 0, karaokeTimer = null, karaokeIndex = -1;

  // --- 1. Theme Sync (shared key with downloads.html & app.html) ---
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
        let curSaved = null;
        try { curSaved = localStorage.getItem('ttw_web_theme'); } catch (_) {}
        if (!curSaved) applySiteTheme(e.matches ? 'dark' : 'light');
      });
    }
  }

  // --- 2. Smart OS Detection ---
  function detectClientOs() {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.includes('android')) return 'android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
    if (ua.includes('macintosh') || ua.includes('mac os')) return 'macos';
    if (ua.includes('windows')) return 'windows';
    return 'other';
  }

  function applySmartOsCta(winVer, andVer) {
    const os = detectClientOs();
    const hint = document.getElementById('osDetectHint');
    const mobTitle = document.getElementById('mobileStickyTitle');
    const mobSub = document.getElementById('mobileStickySub');
    const mobBtn = document.getElementById('mobileStickyBtn');
    const primary = document.getElementById('idxDownloadCta');
    const secondary = document.getElementById('idxWebCta');

    if (os === 'ios' || os === 'macos') {
      if (hint) hint.innerHTML = '已偵測為 Apple 裝置：免安裝即可直接使用 <strong>Web v3.0 PWA</strong>（含置頂靈動島與提詞機）';
      if (secondary) {
        secondary.classList.remove('btn-sec'); secondary.classList.add('btn-primary');
        secondary.textContent = os === 'ios' ? '立即開啟 iPhone 網頁版（Web v3.0）' : '立即開啟 Mac 網頁版（Web v3.0）';
      }
      if (primary) { primary.classList.remove('btn-primary'); primary.classList.add('btn-sec'); }
      if (mobTitle) mobTitle.textContent = 'Typeless TW Web v3.0';
      if (mobSub) mobSub.textContent = 'iPhone / Mac 免安裝即用';
      if (mobBtn) { mobBtn.href = './app.html'; mobBtn.textContent = '開啟網頁版'; }
    } else if (os === 'android') {
      if (hint) hint.innerHTML = '已偵測為 Android 裝置：推薦下載原生鍵盤與懸浮球 APK（<strong>v' + andVer + '</strong>）';
      if (mobTitle) mobTitle.textContent = 'Android v' + andVer;
      if (mobSub) mobSub.textContent = '語音／注音／嘸蝦米鍵盤＋懸浮球';
      if (mobBtn) { mobBtn.href = './downloads.html'; mobBtn.textContent = '下載 APK'; }
    } else if (os === 'windows' && hint) {
      hint.innerHTML = '已偵測為 Windows 裝置：推薦下載桌面旗艦版（<strong>v' + winVer + '</strong>）或 <button type="button" id="openQrInlineBtn">手機掃碼安裝</button>';
      const qrBtn = document.getElementById('openQrInlineBtn');
      if (qrBtn) qrBtn.addEventListener('click', function () { openQrModal('android'); });
    }
  }

  // --- 3. Live version.json Sync (Evergreen Architecture) ---
  function loadLiveVersion() {
    const fallbackWin = '2.37.155';
    const fallbackAnd = '1.49.285';
    applySmartOsCta(fallbackWin, fallbackAnd);

    fetch('./version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        cachedVersion = d;
        if (d.language_count) {
          document.querySelectorAll('[data-lang-count]').forEach(function (el) {
            el.textContent = String(d.language_count);
          });
        }
        if (d.windows && d.android) {
          const wv = d.windows.version, av = d.android.version;
          const tag = '（Win v' + wv + ' / Android v' + av + '）';
          const cta = document.getElementById('idxDownloadCta'); if (cta) cta.textContent = '前往下載中心' + tag;
          const ft = document.getElementById('idxFooterDl'); if (ft) ft.textContent = '最新版本下載中心' + tag;
          const btm = document.getElementById('bottomDownloadCta'); if (btm) btm.textContent = '前往下載中心' + tag;
          const liveVer = document.getElementById('liveVersionSummary');
          if (liveVer) {
            const dateStr = d.updated_at ? String(d.updated_at).slice(0, 10) : '';
            liveVer.textContent = '最新發布 Win v' + wv + ' ・ Android v' + av + (dateStr ? '（' + dateStr + ' 更新）' : '') + ' ・ Ed25519 已簽章';
          }
          const noteEl = document.getElementById('liveReleaseNote');
          if (noteEl && d.windows.notes) noteEl.textContent = d.windows.notes;
          applySmartOsCta(wv, av);
        }
      })
      .catch(function () {});
  }

  // --- 4. Real Local Taiwan PII Redactor (Official Mod-10 Checksum) & Filler Cleaner ---
  const TW_ID_MAP = {
    A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18,
    K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27,
    U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
  };

  function isValidTaiwanId(raw) {
    const s = String(raw || '').toUpperCase();
    if (!/^[A-Z][1289]\d{8}$/.test(s)) return false;
    const code = TW_ID_MAP[s[0]];
    if (!code) return false;
    const weights = [8, 7, 6, 5, 4, 3, 2, 1, 1];
    let sum = Math.floor(code / 10) + (code % 10) * 9;
    for (let i = 0; i < 9; i++) sum += Number(s[i + 1]) * weights[i];
    return sum % 10 === 0;
  }

  const SANDBOX_PRESETS = {
    medical: {
      mode: 'medical',
      raw: '呃…那個病人王大明，身分證 A123456789，手機 0912-345-678，就是說今天回診啦，然後血壓 142/88 mmHg，懷孕 32 週有輕微水腫，檢驗代號 A111111111 正常，建議兩週後追蹤。',
      hint: '注意看：合法身分證 A123456789 會被官方模 10 演算法精準遮罩，但非合法檢驗代號 A111111111 與血壓孕週完全不誤殺！',
    },
    office: {
      mode: 'office',
      raw: '嗯…就是說下週三下午兩點半，那個我們要跟廠商開會，然後記得把新版簡報跟報價單準備好，呃…如果來不及的話週二下班前跟我說一聲。',
      hint: '自動剔除「嗯、就是說、那個、然後、呃」等口語贅詞，直接補齊流暢台灣繁中標點。',
    },
    email: {
      mode: 'email',
      raw: '那個陳經理你好，就是說關於上週提到的系統整合方案，我們這邊已經測試完了，然後預計禮拜五前可以上線，再麻煩你確認一下時程喔。',
      hint: '保留核心事實，自動重整為專業禮貌的商務書信格式。',
    },
    taigi: {
      mode: 'taigi',
      raw: '阿嬤你今天血壓量起來很正常喔，藥要記得飯後吃，明天記得多喝水不要太累。',
      hint: '支援 25 語系與台語媠聲真人發音（可選配注音／台羅提示），醫病與長輩溝通零距離。',
    },
  };

  let activePreset = 'medical';

  function runPiiAndPolish(animate) {
    const inputEl = document.getElementById('sbRawInput');
    const outEl = document.getElementById('sbCleanOutput');
    const metFiller = document.getElementById('sbMetricFiller');
    const metPii = document.getElementById('sbMetricPii');
    const metHint = document.getElementById('sbModeHint');
    if (!inputEl || !outEl) return;

    let text = String(inputEl.value || '').trim();
    if (!text) {
      outEl.textContent = '請在左側輸入或點選上方情境範本。';
      return;
    }

    let piiCount = 0;
    // 1. Official Mod-10 Taiwan National ID / Resident ID
    text = text.replace(/\b([A-Za-z][1289]\d{8})\b/g, function (m) {
      if (isValidTaiwanId(m)) {
        piiCount++;
        return '[[ID_REDACTED]]';
      }
      return m;
    });
    // 2. Taiwan mobile phone numbers
    text = text.replace(/\b09\d{2}[-\s]?\d{3}[-\s]?\d{3}\b/g, function () {
      piiCount++;
      return '[[PHONE_REDACTED]]';
    });
    // 3. Email addresses
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, function () {
      piiCount++;
      return '[[EMAIL_REDACTED]]';
    });
    // 4. Patient name after clinical cue
    text = text.replace(/(病人|病患|個案|患者)([\u4e00-\u9fff]{2,3})/g, function (_, role) {
      piiCount++;
      return role + ' [[NAME_REDACTED]]';
    });

    // 5. Oral filler cleanup
    let fillerCount = 0;
    const fillerRe = /(呃[…\.，,、\s]*|嗯[…\.，,、\s]*|那個[，,、\s]*|就是說[，,、\s]*|然後[，,、\s]*|啦[，,])/g;
    text = text.replace(fillerRe, function (match) {
      fillerCount++;
      return match.endsWith('，') ? '，' : '';
    });
    text = text.replace(/，{2,}/g, '，').replace(/^，+/, '').trim();

    // Mode-specific presentation
    let formatted = text;
    if (activePreset === 'email') {
      formatted = '陳經理 您好：\n\n' + text.replace(/^陳經理你好[，,]?/, '') + '\n\n再麻煩您協助確認，謝謝！';
    } else if (activePreset === 'taigi') {
      formatted = text + '\n\n【台語口語對照】\n阿媽，你今仔日血壓量起來真正常喔！藥愛記得飯後食，明仔載愛多啉水、毋通傷忝。\n（台羅提示：A-má, lí kin-á-ji̍t hueh-ap niû--khí-lâi tsin tsìng-siông--ooh!）';
    } else if (activePreset === 'medical') {
      formatted = '【SOAP 脫敏預覽】\n' + text + '\n\n💡 建議參考碼：O13.3（妊娠高血壓參考）／ Z3A.32（妊娠 32 週）';
    }

    // Safe HTML rendering with highlighted PII badges
    const escaped = formatted
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\[\[([A-Z_]+)\]\]/g, '<span class="pii-tag">[$1]</span>');

    outEl.innerHTML = escaped;
    if (metFiller) metFiller.textContent = String(fillerCount);
    if (metPii) metPii.textContent = String(piiCount);
    if (metHint && SANDBOX_PRESETS[activePreset]) {
      metHint.textContent = SANDBOX_PRESETS[activePreset].hint;
    }

    if (animate) {
      const beam = document.getElementById('sbScanBeam');
      if (beam) {
        beam.classList.remove('run');
        void beam.offsetWidth;
        beam.classList.add('run');
      }
    }
  }

  function initSandbox1() {
    const inputEl = document.getElementById('sbRawInput');
    if (!inputEl) return;

    document.querySelectorAll('[data-sb-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.getAttribute('data-sb-preset');
        if (!SANDBOX_PRESETS[key]) return;
        activePreset = key;
        document.querySelectorAll('[data-sb-preset]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        inputEl.value = SANDBOX_PRESETS[key].raw;
        runPiiAndPolish(true);
      });
    });

    inputEl.addEventListener('input', function () { runPiiAndPolish(false); });
    const runBtn = document.getElementById('sbRunBtn');
    if (runBtn) runBtn.addEventListener('click', function () { runPiiAndPolish(true); });

    // Optional Browser Speech Recognition (Zero-Key Local Try)
    const micBtn = document.getElementById('sbMicTryBtn');
    const hintEl = document.getElementById('sbModeHint');
    if (micBtn) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const setHint = function (msg) { if (hintEl) hintEl.textContent = msg; };
      const resetMicBtn = function () {
        micBtn.classList.remove('active');
        micBtn.textContent = '點我試講一句（免 Key）';
      };
      if (!SR) {
        micBtn.textContent = '此瀏覽器不支援試講（可直接改字）';
        micBtn.disabled = true;
      } else {
        let rec = null, listening = false, lastMicErr = '', gotSpeech = false;
        const mapErr = function (code) {
          if (code === 'network') return '目前瀏覽器內建語音服務無法連線（Edge／Brave 或網路環境常見此限制；Typeless TW 正式版採 Gemini／離線 Whisper 不受影響）。請改用 Chrome 或直接修改左側文字實測。';
          if (code === 'not-allowed' || code === 'service-not-allowed') return '未取得麥克風權限，請點網址列左側允許麥克風後再試，或直接修改左側文字實測。';
          if (code === 'audio-capture') return '偵測不到可用麥克風，請檢查系統收音設定。';
          if (code === 'no-speech') return '尚未偵測到說話聲音，請靠近麥克風再試一次。';
          return '瀏覽器語音辨識無法啟動（代碼：' + (code || 'unknown') + '），可直接修改左側文字實測。';
        };
        const beginRec = function () {
          try {
            rec = new SR();
            rec.lang = 'zh-TW';
            rec.interimResults = true;
            rec.continuous = true;
            lastMicErr = ''; gotSpeech = false; listening = true;
            micBtn.classList.add('active');
            micBtn.textContent = '聆聽中…請開口說話（點擊停止）';
            setHint('正在聆聽您的麥克風，說完請再按一次停止。');
            rec.onresult = function (ev) {
              let transcript = '';
              for (let i = 0; i < ev.results.length; i++) transcript += ev.results[i][0].transcript;
              if (transcript) { gotSpeech = true; inputEl.value = transcript; runPiiAndPolish(false); }
            };
            rec.onerror = function (ev) {
              const code = (ev && ev.error) || '';
              if (code === 'aborted' && gotSpeech) return;
              lastMicErr = code || 'error';
              listening = false;
              resetMicBtn();
              setHint(mapErr(lastMicErr));
            };
            rec.onend = function () {
              listening = false;
              resetMicBtn();
              if (!lastMicErr && gotSpeech) runPiiAndPolish(true);
            };
            rec.start();
          } catch (err) {
            listening = false; resetMicBtn();
            setHint(mapErr(err && err.name === 'NotAllowedError' ? 'not-allowed' : (err && err.name)));
          }
        };
        micBtn.addEventListener('click', function () {
          if (listening && rec) { try { rec.stop(); } catch (_) {} return; }
          if (window.isSecureContext === false) { setHint('語音試講需透過正式官網 HTTPS 或 localhost 開啟，請改用線上網址或直接修改左側文字實測。'); return; }
          if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
            micBtn.textContent = '正在請求麥克風權限…';
            navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
              try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {}
              beginRec();
            }).catch(function (err) {
              resetMicBtn();
              const nm = err && err.name;
              setHint(mapErr(nm === 'NotFoundError' ? 'audio-capture' : 'not-allowed'));
            });
          } else {
            beginRec();
          }
        });
      }
    }

    inputEl.value = SANDBOX_PRESETS.medical.raw;
    runPiiAndPolish(false);
  }

  // --- 5. Sandbox 2: Click-to-Cut AI Rough-Cut Demo (with Undo) ---
  const CUT_SEGMENTS = [
    { id: 'c0', text: '大家好，今天要分享一個超實用的剪片技巧，', ng: false, sec: 3.8, bars: [18, 30, 24, 38, 28, 32, 20] },
    { id: 'c1', text: '呃…就是說', ng: true, sec: 1.6, bars: [12, 16, 10, 14] },
    { id: 'c2', text: '以前剪一支三分鐘的口播影片至少要花一小時，', ng: false, sec: 4.1, bars: [24, 40, 34, 44, 30, 26, 36, 22] },
    { id: 'c3', text: '那個那個', ng: true, sec: 1.2, bars: [14, 18, 12] },
    { id: 'c4', text: '現在用 Typeless TW 只要像改 Word 一樣', ng: false, sec: 3.4, bars: [22, 34, 42, 38, 28, 32] },
    { id: 'c5', text: '欸不對重來', ng: true, sec: 1.5, bars: [20, 14, 24, 10] },
    { id: 'c6', text: '點掉多餘口吃，畫面跟字幕就會自動吸附對齊，直接輸出 9:16 成品！', ng: false, sec: 4.5, bars: [26, 36, 46, 38, 32, 40, 28, 20] },
  ];
  const removedCutIds = new Set();

  function renderRoughCut() {
    const tr = document.getElementById('cutTranscript');
    const tl = document.getElementById('cutTimeline');
    const dur = document.getElementById('cutDurationBadge');
    if (!tr || !tl) return;

    if (!tr.dataset.built) {
      tr.dataset.built = '1';
      CUT_SEGMENTS.forEach(function (seg) {
        if (seg.ng) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cut-ng';
          btn.dataset.cutId = seg.id;
          btn.textContent = seg.text;
          btn.title = '點擊剪除或復原這段 NG 口吃';
          btn.addEventListener('click', function () {
            if (removedCutIds.has(seg.id)) removedCutIds.delete(seg.id);
            else removedCutIds.add(seg.id);
            renderRoughCut();
          });
          tr.appendChild(btn);
        } else {
          const sp = document.createElement('span');
          sp.textContent = seg.text;
          tr.appendChild(sp);
        }

        const wseg = document.createElement('div');
        wseg.className = 'wave-seg' + (seg.ng ? ' is-ng' : '');
        wseg.dataset.waveId = seg.id;
        seg.bars.forEach(function (h) {
          const b = document.createElement('span');
          b.className = 'wave-bar';
          b.style.height = h + 'px';
          wseg.appendChild(b);
        });
        tl.appendChild(wseg);
      });
    }

    let totalSec = 0;
    let savedSec = 0;
    CUT_SEGMENTS.forEach(function (seg) {
      const isRm = removedCutIds.has(seg.id);
      if (isRm) savedSec += seg.sec;
      else totalSec += seg.sec;
      const btn = tr.querySelector('[data-cut-id="' + seg.id + '"]');
      if (btn) btn.classList.toggle('removed', isRm);
      const ws = tl.querySelector('[data-wave-id="' + seg.id + '"]');
      if (ws) ws.classList.toggle('removed', isRm);
    });

    if (dur) {
      const s = totalSec.toFixed(1).padStart(4, '0');
      dur.textContent = '成片長度 00:' + s + (savedSec > 0 ? '（已精簡 -' + savedSec.toFixed(1) + 's）' : '（點紅字開始剪片）');
    }
  }

  function initSandbox2() {
    renderRoughCut();
    const cutAll = document.getElementById('cutAllNgBtn');
    const resetBtn = document.getElementById('cutResetBtn');
    if (cutAll) {
      cutAll.addEventListener('click', function () {
        CUT_SEGMENTS.forEach(function (s) { if (s.ng) removedCutIds.add(s.id); });
        renderRoughCut();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        removedCutIds.clear();
        renderRoughCut();
      });
    }
  }

  // --- 6. Sandbox 3: 60fps Dynamic Island Canvas + Karaoke Shadowing ---
  const KARAOKE_WORDS = [
    { w: 'Speaking', tip: '動名詞作主詞：表示「自然開口說話」這件事。' },
    { w: 'naturally', tip: '副詞修飾 Speaking；搭配 Typeless TW 自動去贅詞，口語即成書面語。' },
    { w: 'turns', tip: '單數動詞（配合動名詞主詞 Speaking）。片語 turn A into B = 將 A 轉化為 B。' },
    { w: 'every', tip: '限定詞，後接單數可數名詞。' },
    { w: 'fleeting', tip: '形容詞「轉瞬即逝的」/ˈfliː.tɪŋ/ — 點擊即可加入生字本並自動排入每日 SRS 閃卡！' },
    { w: 'thought', tip: '可數名詞「靈感、念頭」。' },
    { w: 'into', tip: '介系詞，表示狀態的轉化結果。' },
    { w: 'polished', tip: '過去分詞當形容詞「經過潤飾、精煉的」/ˈpɒl.ɪʃt/。' },
    { w: 'writing.', tip: '不可數名詞「文字作品、文章」。' },
  ];

  function startIslandCanvas() {
    const canvas = document.getElementById('islandWaveCanvas');
    const timerEl = document.getElementById('islandTimer');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function drawFrame(now) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      wavePhase += islandMode === 'recording' ? 0.14 : (islandMode === 'thinking' ? 0.08 : 0.02);

      const bars = 22;
      const gap = w / bars;
      for (let i = 0; i < bars; i++) {
        const norm = (i / (bars - 1)) * Math.PI;
        const env = Math.sin(norm);
        let amp = 4;
        if (islandMode === 'recording') {
          amp = 6 + env * 18 * (0.55 + 0.45 * Math.abs(Math.sin(wavePhase + i * 0.45)));
        } else if (islandMode === 'thinking') {
          amp = 5 + env * 10 * (0.5 + 0.5 * Math.sin(wavePhase * 1.4 - i * 0.35));
        } else {
          amp = 5 + env * 6;
        }
        const grad = ctx.createLinearGradient(0, (h - amp) / 2, 0, (h + amp) / 2);
        grad.addColorStop(0, islandMode === 'thinking' ? '#c084fc' : '#22d3ee');
        grad.addColorStop(1, '#818cf8');
        ctx.fillStyle = grad;
        const x = i * gap + 2;
        const y = (h - amp) / 2;
        const bw = Math.max(3, gap - 3.5);
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(x, y, bw, amp, 3);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, bw, amp);
        }
      }

      if (timerEl) {
        if (islandMode === 'recording') {
          const sec = Math.floor((now - islandStartMs) / 1000) % 60;
          timerEl.textContent = '00:' + String(sec).padStart(2, '0');
        } else if (islandMode === 'thinking') {
          timerEl.textContent = '0.3s';
        } else {
          timerEl.textContent = '完成';
        }
      }

      if (!reduced) requestAnimationFrame(drawFrame);
    }
    requestAnimationFrame(drawFrame);
  }

  function setIslandMode(mode) {
    islandMode = mode;
    islandStartMs = performance.now();
    const orb = document.getElementById('islandOrb');
    const qbar = document.getElementById('islandQuickbar');
    if (orb) orb.classList.toggle('thinking', mode === 'thinking');
    if (qbar) qbar.classList.toggle('show', mode === 'done');
    document.querySelectorAll('[data-island-mode]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-island-mode') === mode);
    });
  }

  function initSandbox3() {
    document.querySelectorAll('[data-island-mode]').forEach(function (b) {
      b.addEventListener('click', function () { setIslandMode(b.getAttribute('data-island-mode')); });
    });
    startIslandCanvas();

    const enBox = document.getElementById('karaokeEnBox');
    const tipBox = document.getElementById('karaokeTipBox');
    if (!enBox) return;

    KARAOKE_WORDS.forEach(function (item, idx) {
      const sp = document.createElement('span');
      sp.className = 'k-word';
      sp.textContent = item.w;
      sp.dataset.kIdx = String(idx);
      sp.addEventListener('click', function () {
        enBox.querySelectorAll('.k-word').forEach(function (el) { el.classList.remove('lit'); });
        sp.classList.add('lit');
        if (tipBox) tipBox.innerHTML = '<strong>AI 單字精講（' + item.w + '）</strong>：' + item.tip;
      });
      enBox.appendChild(sp);
      enBox.appendChild(document.createTextNode(' '));
    });

    const playBtn = document.getElementById('karaokePlayBtn');
    const speakBtn = document.getElementById('karaokeSpeakBtn');

    function stepKaraoke() {
      karaokeIndex++;
      const nodes = enBox.querySelectorAll('.k-word');
      if (karaokeIndex >= nodes.length) {
        clearInterval(karaokeTimer);
        karaokeTimer = null;
        karaokeIndex = -1;
        nodes.forEach(function (n) { n.classList.remove('lit'); });
        if (playBtn) playBtn.textContent = '重播詞級卡拉 OK 高亮';
        return;
      }
      nodes.forEach(function (n, i) { n.classList.toggle('lit', i === karaokeIndex); });
    }

    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (karaokeTimer) {
          clearInterval(karaokeTimer);
          karaokeTimer = null;
          karaokeIndex = -1;
          enBox.querySelectorAll('.k-word').forEach(function (n) { n.classList.remove('lit'); });
          playBtn.textContent = '播放詞級卡拉 OK 高亮';
          return;
        }
        karaokeIndex = -1;
        playBtn.textContent = '停止詞級高亮';
        stepKaraoke();
        karaokeTimer = setInterval(stepKaraoke, 360);
      });
    }

    if (speakBtn) {
      speakBtn.addEventListener('click', function () {
        if (!('speechSynthesis' in window)) return;
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance('Speaking naturally turns every fleeting thought into polished writing.');
          u.lang = 'en-US';
          u.rate = 0.94;
          window.speechSynthesis.speak(u);
          if (!karaokeTimer && playBtn) playBtn.click();
        } catch (_) {}
      });
    }
  }

  // --- 7. Modals: Lightbox, Offline QR Code, Security Verify ---
  function openLightbox(src, alt) {
    const img = document.getElementById('lightboxImg');
    const box = document.getElementById('lightboxModal');
    if (img) { img.src = src; img.alt = alt || '放大預覽'; }
    if (box) box.classList.add('open');
  }

  function openQrModal(target) {
    const modal = document.getElementById('qrModal');
    const canvas = document.getElementById('landingQrCanvas');
    const urlLabel = document.getElementById('qrTargetDesc');
    const targetUrl = target === 'web' ? (SITE_BASE + 'app.html') : (SITE_BASE + 'downloads.html');
    document.querySelectorAll('[data-qr-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-qr-tab') === target);
    });
    if (urlLabel) {
      urlLabel.textContent = target === 'web'
        ? 'iPhone / iPad 掃碼免安裝直開 Web v3.0 PWA'
        : 'Android 手機掃碼前往官方下載中心安裝最新 APK';
    }
    if (canvas && typeof window.drawQrToCanvas === 'function') {
      try { window.drawQrToCanvas(canvas, targetUrl, 220); } catch (_) {}
    }
    if (modal) modal.classList.add('open');
  }

  function openVerifyModal() {
    const modal = document.getElementById('verifyModal');
    const box = document.getElementById('verifyShaContent');
    if (box) {
      if (cachedVersion && cachedVersion.windows && cachedVersion.android) {
        box.textContent =
          'Windows v' + cachedVersion.windows.version + ' SHA-256:\n' + (cachedVersion.windows.installer_sha256 || '—') + '\n\n' +
          'Android v' + cachedVersion.android.version + ' SHA-256:\n' + (cachedVersion.android.apk_sha256 || '—') + '\n\n' +
          'Ed25519 Manifest Signature:\n' + String(cachedVersion.signature_ed25519 || '—').slice(0, 64) + '...';
      } else {
        box.textContent = '請前往下載中心查看完整 SHA-256 與 GitHub Releases 直連資訊。';
      }
    }
    if (modal) modal.classList.add('open');
  }

  // --- 8. Tabs, Persona Jump, Mobile Sticky CTA ---
  function initInteractions() {
    document.querySelectorAll('.sb-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        const id = tab.getAttribute('data-sb-tab');
        document.querySelectorAll('.sb-tab').forEach(function (t) {
          t.classList.toggle('active', t === tab);
          t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        });
        document.querySelectorAll('.sb-panel').forEach(function (p) {
          p.classList.toggle('active', p.id === id);
        });
      });
    });

    document.querySelectorAll('[data-persona-target]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        const sel = chip.getAttribute('data-persona-target');
        document.querySelectorAll('[data-persona-target]').forEach(function (c) {
          c.classList.toggle('active', c === chip);
        });
        document.querySelectorAll('.spotlight.focused').forEach(function (el) { el.classList.remove('focused'); });
        if (!sel || sel === 'top') return;
        const target = document.querySelector(sel);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (target.classList.contains('spotlight')) target.classList.add('focused');
        }
      });
    });

    document.querySelectorAll('.media-frame').forEach(function (frame) {
      const openFrame = function () {
        const img = frame.querySelector('img');
        if (img) openLightbox(img.currentSrc || img.src, img.alt);
      };
      frame.addEventListener('click', openFrame);
      frame.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFrame();
        }
      });
    });

    document.querySelectorAll('[data-open-qr]').forEach(function (btn) {
      btn.addEventListener('click', function () { openQrModal(btn.getAttribute('data-open-qr') || 'android'); });
    });
    document.querySelectorAll('[data-qr-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { openQrModal(btn.getAttribute('data-qr-tab')); });
    });

    const verifyTrigger = document.getElementById('liveStatusTrigger');
    if (verifyTrigger) verifyTrigger.addEventListener('click', openVerifyModal);

    document.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', function () {
        const m = el.closest('.modal-backdrop');
        if (m) m.classList.remove('open');
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach(function (m) { m.classList.remove('open'); });
      }
    });

    // Mobile sticky CTA appears only after scrolling past Hero
    const hero = document.getElementById('heroSection');
    const stickyBar = document.getElementById('mobileStickyCta');
    if (hero && stickyBar && 'IntersectionObserver' in window) {
      const obs = new IntersectionObserver(function (entries) {
        stickyBar.classList.toggle('show', !entries[0].isIntersecting);
      }, { threshold: 0.08 });
      obs.observe(hero);
    }

    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.addEventListener('click', toggleSiteTheme);
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initInteractions();
    initSandbox1();
    initSandbox2();
    initSandbox3();
    loadLiveVersion();
  });
})();
