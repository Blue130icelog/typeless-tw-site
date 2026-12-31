/* Typeless TW V4 Download Center Script — Live Ed25519 Verify, Local SHA-256 Dropzone & Filterable Archive */
(function () {
  'use strict';

  const SITE_BASE = 'https://blue130icelog.github.io/typeless-tw-site/';
  const MANIFEST_ED25519_PUB_HEX = (typeof window !== 'undefined' && window.SHARED_SPEC && window.SHARED_SPEC.MANIFEST_ED25519_PUBLIC_KEY)
    ? String(window.SHARED_SPEC.MANIFEST_ED25519_PUBLIC_KEY).trim().toLowerCase()
    : 'cb8278e32a55ab837b9c4c1091eac700b395e0df21cc56f489b7c5438e7500f1';
  const ED25519_SPKI_PREFIX_HEX = '302a300506032b6570032100';
  const ARCHIVE_PAGE_SIZE = 12;

  const state = {
    manifest: null,
    winSha: '3ed355f56bdc6bb83d57135987daf0931e246cc84fdf938e90fc7b3f5f089b6f',
    andSha: '765d95c0a7e55d413606743529bd94e27768f804532fcbe2d4e621001b5472f9',
    ttsSha: '94f70c1261e4b2f35680bf934341f77c2e61b6ca91181477190111eddee76d65',
    winVer: '2.68.1',
    andVer: '1.79.5',
    ttsVer: '2.13.0',
    archive: null,
    archiveLoading: false,
    clPlatform: 'windows',
    clTag: 'all',
    clQuery: '',
    clSince: '',
    clShowAll: false,
    lastTrigger: null,
  };

  function hexToBytes(hex) {
    const clean = String(hex || '').trim().toLowerCase();
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
    return out;
  }

  function bytesToHex(buf) {
    const arr = new Uint8Array(buf);
    let hex = '';
    for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
    return hex;
  }

  function buildManifestPayload(vj) {
    const win = vj && vj.windows && typeof vj.windows === 'object' ? vj.windows : {};
    const and_ = vj && vj.android && typeof vj.android === 'object' ? vj.android : {};
    const apkSize = Number.isFinite(Number(and_.apk_size)) ? Math.trunc(Number(and_.apk_size)) : 0;
    const lines = [
      'typeless-tw-manifest-v1',
      'windows.version=' + String(win.version || '').trim(),
      'windows.download_url=' + String(win.download_url || '').trim(),
      'windows.direct_installer_url=' + String(win.direct_installer_url || '').trim(),
      'windows.portable_url=' + String(win.portable_url || '').trim(),
      'windows.installer_sha256=' + String(win.installer_sha256 || '').trim().toLowerCase(),
      'android.version=' + String(and_.version || '').trim(),
      'android.download_url=' + String(and_.download_url || '').trim(),
      'android.direct_apk_url=' + String(and_.direct_apk_url || '').trim(),
      'android.apk_sha256=' + String(and_.apk_sha256 || '').trim().toLowerCase(),
      'android.apk_size=' + apkSize,
    ];
    return new TextEncoder().encode(lines.join('\n'));
  }

  async function verifyManifestEd25519(vj) {
    const badge = document.getElementById('ed25519Badge');
    const sigHex = String((vj && vj.signature_ed25519) || '').trim().toLowerCase();
    if (!/^[0-9a-f]{128}$/.test(sigHex)) {
      if (badge) { badge.className = 'status-pill warn'; badge.textContent = '清單缺少有效 Ed25519 簽章'; }
      return false;
    }
    const subtle = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;
    if (!subtle) {
      if (badge) { badge.className = 'status-pill'; badge.textContent = 'App 內建更新器強制 Ed25519 驗簽'; }
      return null;
    }
    try {
      const spki = hexToBytes(ED25519_SPKI_PREFIX_HEX + MANIFEST_ED25519_PUB_HEX);
      const key = await subtle.importKey('spki', spki, { name: 'Ed25519' }, false, ['verify']);
      const payload = buildManifestPayload(vj);
      const ok = await subtle.verify('Ed25519', key, hexToBytes(sigHex), payload);
      if (badge) {
        badge.className = ok ? 'status-pill ok' : 'status-pill warn';
        badge.textContent = ok
          ? '✓ 本頁版本清單已通過瀏覽器即時 Ed25519 驗簽'
          : '⚠ 清單簽章驗證未通過，請重新整理或前往 GitHub 核對';
      }
      return ok;
    } catch (_) {
      if (badge) { badge.className = 'status-pill'; badge.textContent = 'App 內建更新器強制 Ed25519 驗簽（瀏覽器不支援 WebCrypto Ed25519）'; }
      return null;
    }
  }

  // --- Theme Sync ---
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

  // --- OS Detection & Scenario Focus ---
  function detectOs() {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.includes('android')) return 'android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
    if (ua.includes('macintosh') || ua.includes('mac os')) return 'macos';
    if (ua.includes('windows')) return 'windows';
    return 'other';
  }

  function focusCard(cardId) {
    document.querySelectorAll('.card.focused').forEach(function (el) { el.classList.remove('focused'); });
    const target = document.getElementById(cardId);
    if (target) {
      target.classList.add('focused');
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function applyOsRecommendation() {
    const os = detectOs();
    const banner = document.getElementById('osRecText');
    const jump = document.getElementById('osRecBtn');
    const map = {
      windows: { card: 'card-windows', text: '已偵測為 <strong>Windows 電腦</strong>：個人電腦推薦「標準安裝版」，公司／醫院無管理員權限電腦可選「免安裝可攜版」。', label: '直達 Windows 下載' },
      android: { card: 'card-android', text: '已偵測為 <strong>Android 裝置</strong>：下載 APK 直接覆蓋安裝，既有設定、金鑰與個人詞庫 100% 完整保留。', label: '直達 Android APK' },
      ios: { card: 'card-web', text: '已偵測為 <strong>iPhone / iPad</strong>：免安裝直接開啟 Web v3.2 PWA，點 Safari「分享 → 加入主畫面」即可獨立啟動。', label: '前往 Web v3.2' },
      macos: { card: 'card-web', text: '已偵測為 <strong>Mac 電腦</strong>：推薦免安裝 Web v3.2 PWA（Chrome / Edge 支援置頂懸浮靈動島與口播提詞機）。', label: '前往 Web v3.2' },
    };
    const info = map[os];
    if (!info) return;
    if (banner) banner.innerHTML = info.text;
    if (jump) {
      jump.textContent = info.label;
      jump.setAttribute('data-jump-card', info.card);
    }
  }

  // --- Copy Helper ---
  function fallbackCopy(txt, onOk) {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (document.execCommand('copy') && onOk) onOk();
      document.body.removeChild(ta);
    } catch (_) {}
  }

  function copyText(txt, btn) {
    if (!txt || !btn) return;
    const mark = function () {
      const old = btn.textContent;
      btn.textContent = '✓ 已複製';
      setTimeout(function () { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(mark).catch(function () { fallbackCopy(txt, mark); });
    } else {
      fallbackCopy(txt, mark);
    }
  }

  // --- Sync version.json ---
  function renderLatestNotes(ulId, ver, notes) {
    const ul = document.getElementById(ulId);
    if (!ul || !notes) return;
    const lines = String(notes).split('\n').map(function (s) { return s.replace(/^[•・\-\s]+/, '').trim(); }).filter(Boolean);
    if (!lines.length) return;
    ul.innerHTML = '';
    lines.forEach(function (line, idx) {
      const li = document.createElement('li');
      if (idx === 0) {
        const st = document.createElement('strong');
        st.textContent = '最新更新（v' + ver + '）：';
        li.appendChild(st);
      }
      li.appendChild(document.createTextNode(line));
      ul.appendChild(li);
    });
  }

  function loadLiveManifest() {
    fetch('./version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        state.manifest = d;
        if (d.language_count) {
          document.querySelectorAll('[data-lang-count]').forEach(function (el) { el.textContent = String(d.language_count); });
        }
        const dateEl = document.getElementById('manifestUpdatedBadge');
        if (dateEl && d.updated_at) dateEl.textContent = '最後發布：' + String(d.updated_at).slice(0, 10);

        if (d.windows) {
          const w = d.windows;
          if (w.version) state.winVer = String(w.version);
          if (w.installer_sha256) state.winSha = String(w.installer_sha256).toLowerCase();
          const wb = document.getElementById('winBadge'); if (wb && w.version) wb.textContent = 'v' + w.version;
          const ws = document.getElementById('winSetupBtn'); if (ws && w.direct_installer_url) ws.href = w.direct_installer_url;
          const wp = document.getElementById('winPortableBtn'); if (wp && w.portable_url) wp.href = w.portable_url;
          const wc = document.getElementById('winShaCode'); if (wc && w.installer_sha256) wc.textContent = w.installer_sha256;
          if (w.version && w.notes) renderLatestNotes('winLatestList', w.version, w.notes);
        }
        if (d.android) {
          const a = d.android;
          if (a.version) state.andVer = String(a.version);
          if (a.apk_sha256) state.andSha = String(a.apk_sha256).toLowerCase();
          const ab = document.getElementById('andBadge'); if (ab && a.version) ab.textContent = 'v' + a.version;
          const aa = document.getElementById('andApkBtn'); if (aa && a.direct_apk_url) aa.href = a.direct_apk_url;
          const ac = document.getElementById('andShaCode'); if (ac && a.apk_sha256) ac.textContent = a.apk_sha256;
          const am = document.getElementById('andMetaLine');
          if (am && a.apk_size) {
            const mb = (a.apk_size / 1048576).toFixed(1);
            am.textContent = '檔案大小：' + mb + ' MB（' + Number(a.apk_size).toLocaleString() + ' bytes）｜ 支援 Android 8 以上 ｜ 直接覆蓋安裝，原設定與詞庫完整保留。';
          }
          if (a.version && a.notes) renderLatestNotes('andLatestList', a.version, a.notes);
        }
        verifyManifestEd25519(d);
      })
      .catch(function () {});
  }

  // --- Drag & Drop Local SHA-256 Verifier (Zero Upload) ---
  function compareHashResult(hash, fileName) {
    const clean = String(hash || '').trim().toLowerCase();
    const resEl = document.getElementById('verifyFileResult');
    if (!resEl) return;
    resEl.classList.add('show');
    if (clean === state.winSha) {
      resEl.className = 'verify-result show ok';
      resEl.innerHTML = '<strong>✓ 驗證通過：100% 官方原版檔案（Windows Setup v' + escapeHtml(state.winVer) + '）</strong>'
        + '<div>檔案：' + escapeHtml(fileName) + '（完全於本機計算，未上傳至任何伺服器）</div>'
        + '<code>' + escapeHtml(clean) + '</code>';
    } else if (clean === state.andSha) {
      resEl.className = 'verify-result show ok';
      resEl.innerHTML = '<strong>✓ 驗證通過：100% 官方原版檔案（Android APK v' + escapeHtml(state.andVer) + '）</strong>'
        + '<div>檔案：' + escapeHtml(fileName) + '（完全於本機計算，未上傳至任何伺服器）</div>'
        + '<code>' + escapeHtml(clean) + '</code>';
    } else if (state.ttsSha && clean === state.ttsSha) {
      resEl.className = 'verify-result show ok';
      resEl.innerHTML = '<strong>✓ 驗證通過：100% 官方原版檔案（TTS TW Setup v' + escapeHtml(state.ttsVer) + '）</strong>'
        + '<div>檔案：' + escapeHtml(fileName) + '（完全於本機計算，未上傳至任何伺服器）</div>'
        + '<code>' + escapeHtml(clean) + '</code>';
    } else {
      resEl.className = 'verify-result show err';
      resEl.innerHTML = '<strong>⚠ 雜湊值與最新版 Setup / APK 不相符</strong>'
        + '<div>檔案：' + escapeHtml(fileName) + '。若您下載的是舊版本或 Windows 免安裝可攜版（Portable），請以 GitHub Releases 頁面核對；若非預期，請刪除並重新自上方直連按鈕下載。</div>'
        + '<code>' + escapeHtml(clean) + '</code>';
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function hashLocalFile(file) {
    const resEl = document.getElementById('verifyFileResult');
    if (!file) return;
    const subtle = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;
    if (!subtle) {
      if (resEl) {
        resEl.className = 'verify-result show info';
        resEl.textContent = '此瀏覽器環境不支援 WebCrypto，請改用下方 PowerShell 指令核對 SHA-256。';
      }
      return;
    }
    if (resEl) {
      resEl.className = 'verify-result show info';
      resEl.textContent = '正在本機計算「' + file.name + '」的 SHA-256（檔案絕不上傳）…';
    }
    try {
      const buf = await file.arrayBuffer();
      const digest = await subtle.digest('SHA-256', buf);
      compareHashResult(bytesToHex(digest), file.name);
    } catch (_) {
      if (resEl) {
        resEl.className = 'verify-result show err';
        resEl.textContent = '讀取檔案失敗，請確認檔案未損毀或重新選取。';
      }
    }
  }

  function initDropzone() {
    const dz = document.getElementById('shaDropzone');
    const inp = document.getElementById('shaFileInput');
    if (!dz || !inp) return;
    dz.addEventListener('click', function () { inp.click(); });
    dz.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); }
    });
    inp.addEventListener('change', function () {
      if (inp.files && inp.files[0]) hashLocalFile(inp.files[0]);
      inp.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('dragover'); });
    });
    dz.addEventListener('drop', function (e) {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) hashLocalFile(files[0]);
    });
  }

  // --- Semver comparison for "Since version" upgrade diff ---
  function compareSemver(a, b) {
    const pa = String(a || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    const pb = String(b || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function populateSinceSelect() {
    const sel = document.getElementById('clSinceSelect');
    if (!sel || !state.archive) return;
    const list = state.archive[state.clPlatform] || [];
    const seen = [];
    list.forEach(function (it) { if (it.ver && !seen.includes(it.ver)) seen.push(it.ver); });
    const step = Math.max(1, Math.floor(seen.length / 8));
    const picks = seen.filter(function (_, idx) { return idx > 0 && (idx % step === 0 || idx === seen.length - 1); });
    sel.innerHTML = '<option value="">比較：全部過往版本</option>';
    picks.forEach(function (v) {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = '從 v' + v + ' 升級至今';
      sel.appendChild(opt);
    });
    state.clSince = '';
  }

  function filterArchiveItems() {
    if (!state.archive) return [];
    const list = state.archive[state.clPlatform] || [];
    const q = state.clQuery.trim().toLowerCase();
    return list.filter(function (item) {
      if (state.clTag === 'major') {
        const isDotZero = /^\d+\.\d+\.0$/.test(String(item.ver || ''));
        if (!item.major && !isDotZero) return false;
      } else if (state.clTag !== 'all' && (!item.tags || !item.tags.includes(state.clTag))) {
        return false;
      }
      if (state.clSince && (!item.ver || compareSemver(item.ver, state.clSince) <= 0)) return false;
      if (q) {
        const hay = (item.title + ' ' + item.desc + ' ' + item.ver).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function appendSafeInlineText(parent, text) {
    const stack = [parent];
    String(text || '').split(/(<\/?(?:code|strong)>)/g).forEach(function (tok) {
      if (tok === '<code>' || tok === '<strong>') {
        const el = document.createElement(tok === '<code>' ? 'code' : 'strong');
        stack[stack.length - 1].appendChild(el);
        stack.push(el);
      } else if (tok === '</code>' || tok === '</strong>') {
        const want = tok === '</code>' ? 'CODE' : 'STRONG';
        if (stack.length > 1 && stack[stack.length - 1].tagName === want) stack.pop();
      } else if (tok) {
        stack[stack.length - 1].appendChild(document.createTextNode(tok));
      }
    });
  }

  function renderArchive() {
    const listEl = document.getElementById('clArchiveList');
    const countEl = document.getElementById('clArchiveCount');
    const moreBtn = document.getElementById('clLoadMoreBtn');
    if (!listEl) return;
    if (!state.archive) {
      listEl.textContent = '';
      if (countEl) countEl.textContent = state.archiveLoading ? '正在載入過往更新紀錄…' : '點擊「展開／載入過往紀錄」或輸入關鍵字查詢。';
      if (moreBtn) moreBtn.style.display = 'none';
      return;
    }
    const items = filterArchiveItems();
    const visible = state.clShowAll ? items : items.slice(0, ARCHIVE_PAGE_SIZE);
    listEl.textContent = '';
    visible.forEach(function (it) {
      const li = document.createElement('li');
      li.className = 'cl-item';
      const head = document.createElement('div');
      head.className = 'cl-item-head';
      if (it.ver) {
        const verSpan = document.createElement('span');
        verSpan.className = 'cl-ver';
        verSpan.textContent = 'v' + String(it.ver);
        head.appendChild(verSpan);
      }
      const titleEl = document.createElement('strong');
      titleEl.textContent = String(it.title || '');
      head.appendChild(titleEl);
      const descEl = document.createElement('div');
      appendSafeInlineText(descEl, it.desc);
      li.appendChild(head);
      li.appendChild(descEl);
      listEl.appendChild(li);
    });
    if (countEl) {
      const platLabel = state.clPlatform === 'windows' ? 'Windows' : 'Android';
      countEl.textContent = platLabel + ' 符合條件 ' + items.length + ' 筆（目前顯示 ' + visible.length + ' 筆）';
    }
    if (moreBtn) {
      if (items.length > visible.length) {
        moreBtn.style.display = 'inline-flex';
        moreBtn.textContent = '顯示其餘 ' + (items.length - visible.length) + ' 筆紀錄';
      } else {
        moreBtn.style.display = 'none';
      }
    }
  }

  function ensureArchiveLoaded() {
    if (state.archive || state.archiveLoading) { renderArchive(); return; }
    state.archiveLoading = true;
    renderArchive();
    fetch('./data/changelog_archive.json?v=532')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        state.archiveLoading = false;
        if (data && data.windows && data.android) {
          state.archive = data;
          const sumEl = document.getElementById('archiveFoldSummary');
          if (sumEl) {
            sumEl.textContent = '展開／檢索 Windows（' + data.windows.length + ' 筆）與 Android（' + data.android.length + ' 筆）完整歷史更新紀錄';
          }
          populateSinceSelect();
        }
        renderArchive();
      })
      .catch(function () {
        state.archiveLoading = false;
        const countEl = document.getElementById('clArchiveCount');
        if (countEl) countEl.textContent = '暫時無法載入過往更新紀錄，請重新整理或前往 GitHub Releases 查看。';
      });
  }

  // --- QR Modal ---
  function openQrModal(target, triggerEl) {
    const modal = document.getElementById('qrModal');
    const canvas = document.getElementById('dlQrCanvas');
    const desc = document.getElementById('qrTargetDesc');
    const url = target === 'web' ? (SITE_BASE + 'app.html') : (SITE_BASE + 'downloads.html');
    if (triggerEl) state.lastTrigger = triggerEl;
    document.querySelectorAll('[data-qr-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-qr-tab') === target);
    });
    if (desc) {
      desc.textContent = target === 'web'
        ? 'iPhone / iPad 掃碼免安裝直開 Web v3.2 PWA'
        : 'Android 手機掃碼開啟下載中心安裝最新 APK';
    }
    if (canvas && typeof window.drawQrToCanvas === 'function') {
      try { window.drawQrToCanvas(canvas, url, 220); } catch (_) {}
    }
    if (modal) {
      const wasOpen = modal.classList.contains('open');
      modal.classList.add('open');
      if (!wasOpen) {
        const closeBtn = modal.querySelector('[data-close-modal]');
        if (closeBtn) closeBtn.focus();
      }
    }
  }

  function closeQrModal(modal) {
    if (!modal || !modal.classList.contains('open')) return;
    modal.classList.remove('open');
    if (state.lastTrigger && typeof state.lastTrigger.focus === 'function') {
      try { state.lastTrigger.focus(); } catch (_) {}
      state.lastTrigger = null;
    }
  }

  function initEvents() {
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.addEventListener('click', toggleSiteTheme);

    document.querySelectorAll('[data-jump-card]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.scenario-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        focusCard(btn.getAttribute('data-jump-card'));
      });
    });

    // Post-download golden 10s assist (does NOT prevent default download)
    ['winSetupBtn', 'winPortableBtn'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', function () {
        const assist = document.getElementById('winPostDlAssist');
        if (assist) assist.classList.add('show');
      });
    });
    const andBtn = document.getElementById('andApkBtn');
    if (andBtn) andBtn.addEventListener('click', function () {
      const assist = document.getElementById('andPostDlAssist');
      if (assist) assist.classList.add('show');
    });
    document.querySelectorAll('[data-dismiss-assist]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = btn.closest('.post-dl-assist');
        if (p) p.classList.remove('show');
      });
    });

    // Copy buttons
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const el = document.getElementById(btn.getAttribute('data-copy-target'));
        if (el) copyText((el.textContent || '').trim(), btn);
      });
    });
    document.querySelectorAll('[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyText(btn.getAttribute('data-copy-text') || '', btn);
      });
    });

    // Install guide tabs
    document.querySelectorAll('[data-guide-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-guide-tab');
        document.querySelectorAll('[data-guide-tab]').forEach(function (b) {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('[data-guide-pane], .tab-pane').forEach(function (p) {
          p.classList.toggle('active', p.id === id);
        });
      });
    });

    // Archive controls
    const archiveFold = document.getElementById('archiveFold');
    if (archiveFold) {
      archiveFold.addEventListener('toggle', function () { if (archiveFold.open) ensureArchiveLoaded(); });
    }
    document.querySelectorAll('[data-cl-platform]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.clPlatform = btn.getAttribute('data-cl-platform');
        state.clSince = '';
        state.clShowAll = false;
        document.querySelectorAll('[data-cl-platform]').forEach(function (b) {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        ensureArchiveLoaded();
        populateSinceSelect();
        renderArchive();
      });
    });
    document.querySelectorAll('[data-cl-tag]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.clTag = chip.getAttribute('data-cl-tag');
        state.clShowAll = false;
        document.querySelectorAll('[data-cl-tag]').forEach(function (c) { c.classList.toggle('active', c === chip); });
        if (!state.archive) ensureArchiveLoaded(); else renderArchive();
      });
    });
    const clSearch = document.getElementById('clSearchInput');
    if (clSearch) clSearch.addEventListener('input', function () {
      state.clQuery = clSearch.value;
      state.clShowAll = false;
      if (!state.archive) ensureArchiveLoaded(); else renderArchive();
    });
    const clSince = document.getElementById('clSinceSelect');
    if (clSince) clSince.addEventListener('change', function () { state.clSince = clSince.value; state.clShowAll = false; renderArchive(); });
    const clMore = document.getElementById('clLoadMoreBtn');
    if (clMore) clMore.addEventListener('click', function () { state.clShowAll = true; renderArchive(); });

    document.querySelectorAll('[data-jump-guide]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const gid = btn.getAttribute('data-jump-guide');
        const gbtn = document.querySelector('[data-guide-tab="' + gid + '"]');
        if (gbtn) gbtn.click();
        focusCard('card-guides');
      });
    });

    // QR Modal & Accessible Tablist Arrow Navigation
    document.querySelectorAll('[role="tablist"]').forEach(function (tl) {
      tl.addEventListener('keydown', function (e) {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
        const tabs = Array.from(tl.querySelectorAll('[role="tab"], .tab-btn'));
        const idx = tabs.indexOf(document.activeElement);
        if (idx < 0 || tabs.length < 2) return;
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

    document.querySelectorAll('[data-open-qr]').forEach(function (b) {
      b.addEventListener('click', function () { openQrModal(b.getAttribute('data-open-qr') || 'android', b); });
    });
    document.querySelectorAll('[data-qr-tab]').forEach(function (b) {
      b.addEventListener('click', function () { openQrModal(b.getAttribute('data-qr-tab')); });
    });
    document.querySelectorAll('[data-close-modal]').forEach(function (b) {
      b.addEventListener('click', function () {
        closeQrModal(b.closest('.modal-backdrop'));
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach(function (bd) {
      bd.addEventListener('click', function (e) { if (e.target === bd) closeQrModal(bd); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(function (m) { closeQrModal(m); });
    });
  }

  // Expose minimal test hooks on window for automated verification
  window.__ttwDownloadsApi = {
    buildManifestPayload,
    verifyManifestEd25519,
    compareHashResult,
    compareSemver,
    filterArchiveItems,
    setStateForTest: function (patch) { Object.assign(state, patch); },
  };

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initEvents();
    initDropzone();
    applyOsRecommendation();
    loadLiveManifest();
    const af = document.getElementById('archiveFold');
    if (af && af.open) ensureArchiveLoaded();
  });
})();
