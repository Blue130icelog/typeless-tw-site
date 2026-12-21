// Typeless TW Web v3.0.0 — Custom Glass Modal, Toast, Search Enhance, IndexedDB Vault, BroadcastChannel & Auto-Lock
(function (global) {
  'use strict';

  const DB_NAME = 'typeless_tw_web_v3';
  const DB_STORE = 'kv';
  const BUS_NAME = 'typeless_tw_bus';
  const AUTO_LOCK_KEY = 'ttw_auto_lock_min';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ---------- 1. Custom Glass Toast + Copy Feedback ----------
  let _toastTimer = null;
  function inferToastKind(msg) {
    const s = String(msg || '');
    if (s.includes('失敗') || s.includes('錯誤') || s.includes('❌') || s.includes('無法')) return 'error';
    if (s.includes('警告') || s.includes('⚠') || s.includes('請先') || s.includes('尚未')) return 'warn';
    if (s.includes('已完成') || s.includes('已複製') || s.includes('已儲存') || s.includes('已加入') || s.includes('已解鎖') || s.includes('成功') || s.includes('已復原') || s.includes('✅')) return 'success';
    return 'info';
  }

  function showToast(msg, kind) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('toast');
    if (!el) return;
    const eff = kind || inferToastKind(msg);
    el.textContent = String(msg || '');
    el.setAttribute('data-kind', eff);
    el.classList.add('show');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => el.classList.remove('show'), eff === 'error' ? 3600 : 2500);
  }

  function flashCopyButton(btnEl, copiedLabel) {
    if (!btnEl || btnEl.dataset.ttwCopying === '1') return;
    const orig = btnEl.dataset.ttwOrigLabel || btnEl.textContent;
    btnEl.dataset.ttwOrigLabel = orig;
    btnEl.dataset.ttwCopying = '1';
    btnEl.classList.add('copy-flash-ok');
    btnEl.textContent = copiedLabel || '✓ 已複製';
    setTimeout(() => {
      btnEl.classList.remove('copy-flash-ok');
      btnEl.textContent = orig;
      btnEl.dataset.ttwCopying = '0';
    }, 1200);
  }

  // ---------- 2. Custom Glass Modal (Zero Native alert/confirm/prompt) ----------
  const EYE_OPEN_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  const _modalQueue = [];
  let _activeModal = null;

  function _ensureModalHost() {
    let host = document.getElementById('ttwCustomModalBackdrop');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'ttwCustomModalBackdrop';
    host.className = 'modal-backdrop ttw-glass-modal-backdrop';
    host.innerHTML = '<div class="modal-card ttw-glass-modal-card" role="dialog" aria-modal="true" id="ttwCustomModalCard"></div>';
    document.body.appendChild(host);
    return host;
  }

  function _drainModalQueue() {
    if (_activeModal || !_modalQueue.length) return;
    const job = _modalQueue.shift();
    _activeModal = job;
    const host = _ensureModalHost();
    const card = document.getElementById('ttwCustomModalCard');
    const isPrompt = job.mode === 'prompt';
    const isConfirm = job.mode === 'confirm';
    const inputType = job.password ? 'password' : 'text';
    const okCls = job.danger ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-primary';
    const pwToggleHtml = (isPrompt && job.password)
      ? `<button type="button" class="ttw-pw-toggle" id="ttwModalPwToggle" title="顯示或隱藏密碼" aria-label="切換密碼顯示">${EYE_OPEN_SVG}</button>`
      : '';
    const inputHtml = isPrompt
      ? `<div class="ttw-modal-input-wrap"><input id="ttwModalInput" type="${inputType}" value="${escHtml(job.defaultValue || '')}" placeholder="${escHtml(job.placeholder || '')}" autocomplete="${job.password ? 'new-password' : 'off'}" />${pwToggleHtml}</div>`
      : '';
    const cancelHtml = (isConfirm || isPrompt)
      ? `<button type="button" class="btn btn-sm btn-outline" id="ttwModalCancel">${escHtml(job.cancelText || '取消')}</button>`
      : '';
    card.innerHTML = `
      <div class="ttw-modal-hdr">
        <h3>${escHtml(job.title || '提示')}</h3>
        <button type="button" class="chip-x ttw-modal-close" id="ttwModalClose" aria-label="關閉">×</button>
      </div>
      <div class="ttw-modal-msg">${escHtml(job.message || '').replace(/\n/g, '<br>')}</div>
      ${inputHtml}
      <div class="row ttw-modal-foot">
        ${cancelHtml}
        <button type="button" class="${okCls}" id="ttwModalOk">${escHtml(job.confirmText || '確定')}</button>
      </div>`;

    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      host.onclick = null;
      host.classList.remove('show');
      _activeModal = null;
      job.resolve(val);
      setTimeout(_drainModalQueue, 16);
    };
    const inp = document.getElementById('ttwModalInput');
    const okBtn = document.getElementById('ttwModalOk');
    const cancelBtn = document.getElementById('ttwModalCancel');
    const closeBtn = document.getElementById('ttwModalClose');
    const pwBtn = document.getElementById('ttwModalPwToggle');

    if (pwBtn && inp) {
      pwBtn.onclick = () => {
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        pwBtn.innerHTML = show ? EYE_OFF_SVG : EYE_OPEN_SVG;
        inp.focus();
      };
    }
    const doOk = () => finish(isPrompt ? (inp ? inp.value : '') : true);
    const doCancel = () => finish(isPrompt ? null : (isConfirm ? false : true));
    if (okBtn) okBtn.onclick = doOk;
    if (cancelBtn) cancelBtn.onclick = doCancel;
    if (closeBtn) closeBtn.onclick = doCancel;
    host.onclick = (ev) => { if (ev.target === host) doCancel(); };

    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        doCancel();
      } else if (ev.key === 'Enter' && !ev.isComposing && (isPrompt ? ev.target === inp : true)) {
        if (ev.target && ev.target.tagName === 'BUTTON' && ev.target === cancelBtn) return;
        ev.preventDefault();
        ev.stopPropagation();
        doOk();
      }
    };
    document.addEventListener('keydown', onKey, true);
    host.classList.add('show');
    setTimeout(() => {
      if (inp) { inp.focus(); if (job.defaultValue) inp.select(); }
      else if (okBtn) okBtn.focus();
    }, 20);
  }

  const TypelessWebModal = {
    alert(title, message, opts = {}) {
      return new Promise((resolve) => {
        _modalQueue.push({ mode: 'alert', title, message, confirmText: opts.confirmText || '我知道了', resolve });
        _drainModalQueue();
      });
    },
    confirm(title, message, opts = {}) {
      return new Promise((resolve) => {
        _modalQueue.push({
          mode: 'confirm', title, message,
          confirmText: opts.confirmText || '確定',
          cancelText: opts.cancelText || '取消',
          danger: Boolean(opts.danger),
          resolve,
        });
        _drainModalQueue();
      });
    },
    prompt(title, message, opts = {}) {
      return new Promise((resolve) => {
        _modalQueue.push({
          mode: 'prompt', title, message,
          defaultValue: opts.defaultValue || '',
          placeholder: opts.placeholder || '',
          password: Boolean(opts.password),
          confirmText: opts.confirmText || '確定',
          cancelText: opts.cancelText || '取消',
          resolve,
        });
        _drainModalQueue();
      });
    },
  };

  // ---------- 3. Search Box Leading Magnifier & Clear Button ----------
  const SEARCH_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';
  function enhanceWebSearchInputs() {
    const ids = ['clipSearchInput', 'vocabSearchInput', 'medSearchInput', 'histSearch', 'spotlightInput', 'prompterSearchInput'];
    ids.forEach((id) => {
      const inp = document.getElementById(id);
      if (!inp || inp.dataset.ttwEnhanced === '1') return;
      inp.dataset.ttwEnhanced = '1';
      const parent = inp.parentNode;
      if (!parent) return;
      const wrap = document.createElement('div');
      wrap.className = 'ttw-search-wrap';
      if (inp.style.flex) wrap.style.flex = inp.style.flex;
      if (inp.style.minWidth) wrap.style.minWidth = inp.style.minWidth;
      if (id === 'spotlightInput') wrap.classList.add('spotlight-search-wrap');
      parent.insertBefore(wrap, inp);
      const icon = document.createElement('span');
      icon.className = 'ttw-search-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = SEARCH_SVG;
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'ttw-search-clear';
      clr.setAttribute('aria-label', '清除搜尋');
      clr.textContent = '×';
      wrap.appendChild(icon);
      wrap.appendChild(inp);
      wrap.appendChild(clr);
      inp.classList.add('ttw-search-input');
      const syncVis = () => { clr.style.display = inp.value ? 'inline-flex' : 'none'; };
      clr.onclick = () => {
        inp.value = '';
        syncVis();
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.focus();
      };
      inp.addEventListener('input', syncVis);
      syncVis();
    });
  }

  // ---------- 4. IndexedDB Storage Vault + Quota Guard ----------
  let _idbPromise = null;
  function _openIdb() {
    if (_idbPromise) return _idbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    _idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return _idbPromise;
  }

  const WebStorageVault = {
    async idbGet(key) {
      const db = await _openIdb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(DB_STORE, 'readonly');
          const req = tx.objectStore(DB_STORE).get(key);
          req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
          req.onerror = () => resolve(null);
        } catch { resolve(null); }
      });
    },
    async idbSet(key, val) {
      const db = await _openIdb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).put(val, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    },
    async idbDel(key) {
      const db = await _openIdb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).delete(key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    },
    safeSetLocalStorage(key, valStr) {
      try {
        localStorage.setItem(key, valStr);
        return true;
      } catch {
        // QuotaExceededError：修剪舊快照後重試，並將完整副本備份至 IndexedDB
        try {
          const rawSnaps = localStorage.getItem('ttw_web_snapshots_v1');
          if (rawSnaps) {
            const arr = JSON.parse(rawSnaps);
            if (Array.isArray(arr) && arr.length > 1) {
              localStorage.setItem('ttw_web_snapshots_v1', JSON.stringify(arr.slice(0, 1)));
            }
          }
          localStorage.setItem(key, valStr);
          this.idbSet(key, valStr).catch(() => {});
          return true;
        } catch {
          this.idbSet(key, valStr).catch(() => {});
          if (key === 'ttw_history_v2') {
            try {
              const parsed = JSON.parse(valStr);
              if (Array.isArray(parsed)) {
                localStorage.setItem(key, JSON.stringify(parsed.slice(0, 80)));
              }
            } catch {}
          }
          return false;
        }
      }
    },
  };

  // ---------- 5. BroadcastChannel Cross-Tab & PiP Real-Time Sync ----------
  let _bus = null;
  const _busListeners = new Set();
  if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    try {
      _bus = new BroadcastChannel(BUS_NAME);
      _bus.onmessage = (ev) => {
        const msg = ev && ev.data;
        if (!msg || typeof msg !== 'object') return;
        _busListeners.forEach((fn) => { try { fn(msg); } catch {} });
      };
    } catch { _bus = null; }
  }
  const WebBus = {
    emit(type, payload) {
      if (!_bus) return;
      try { _bus.postMessage({ type, payload, ts: Date.now() }); } catch {}
    },
    on(fn) {
      if (typeof fn === 'function') _busListeners.add(fn);
      return () => _busListeners.delete(fn);
    },
  };

  // ---------- 6. Idle Auto-Relock for Encrypted API Keys (All 7 Providers) ----------
  let _idleTimer = null;
  const _AUTO_LOCK_SLOTS = [
    ['apiKey', 'apiKeyInput', 'ttw_api_key_session'],
    ['groqKey', 'webGroqKeyInput', 'ttw_groq_key_session'],
    ['deepgramKey', 'webDeepgramKeyInput', 'ttw_deepgram_key_session'],
    ['openaiKey', 'webOpenaiKeyInput', 'ttw_openai_key_session'],
    ['claudeKey', 'webClaudeKeyInput', 'ttw_claude_key_session'],
    ['openrouterKey', 'webOpenrouterKeyInput', 'ttw_openrouter_key_session'],
    ['deepseekKey', 'webDeepseekKeyInput', 'ttw_deepseek_key_session'],
  ];
  function _getAutoLockMinutes() {
    const raw = Number(localStorage.getItem(AUTO_LOCK_KEY) || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  function relockEncryptedWebKeysNow() {
    if (!localStorage.getItem('ttw_api_key_enc')) return false;
    const hasUnlocked = _AUTO_LOCK_SLOTS.some(([field, , sk]) => Boolean(sessionStorage.getItem(sk) || (global.state && global.state[field])));
    if (!hasUnlocked) return false;
    for (const [field, inpId, sk] of _AUTO_LOCK_SLOTS) {
      sessionStorage.removeItem(sk);
      if (global.state) global.state[field] = '';
      if (typeof document !== 'undefined') {
        const el = document.getElementById(inpId);
        if (el) el.value = '';
      }
    }
    showToast('已因閒置逾時自動上鎖全部加密金鑰', 'warn');
    return true;
  }
  function resetAutoLockTimer() {
    clearTimeout(_idleTimer);
    const mins = _getAutoLockMinutes();
    if (mins > 0 && localStorage.getItem('ttw_api_key_enc')) {
      _idleTimer = setTimeout(relockEncryptedWebKeysNow, mins * 60 * 1000);
    }
  }
  function onAutoLockMinutesChanged(val) {
    localStorage.setItem(AUTO_LOCK_KEY, String(Number(val) || 0));
    resetAutoLockTimer();
    const m = Number(val) || 0;
    showToast(m > 0 ? `已設定閒置 ${m} 分鐘自動上鎖金鑰` : '已關閉閒置自動上鎖');
  }

  // ---------- 7. Non-intrusive PWA Update Banner ----------
  function showWebUpdateBanner(onReload) {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.getElementById('ttwSwUpdateBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'ttwSwUpdateBanner';
    bar.className = 'ttw-update-banner';
    bar.innerHTML = '<span>新版網頁版已就緒</span><button type="button" class="btn btn-sm btn-primary" id="ttwSwReloadBtn">重新載入</button><button type="button" class="chip-x" id="ttwSwDismissBtn" aria-label="關閉">×</button>';
    document.body.appendChild(bar);
    const reloadBtn = document.getElementById('ttwSwReloadBtn');
    const dismissBtn = document.getElementById('ttwSwDismissBtn');
    if (reloadBtn) reloadBtn.onclick = () => { if (typeof onReload === 'function') onReload(); else location.reload(); };
    if (dismissBtn) dismissBtn.onclick = () => bar.remove();
  }

  // Expose globally
  global.TypelessWebModal = TypelessWebModal;
  global.WebStorageVault = WebStorageVault;
  global.WebBus = WebBus;
  global.showToast = showToast;
  global.flashCopyButton = flashCopyButton;
  global.enhanceWebSearchInputs = enhanceWebSearchInputs;
  global.onAutoLockMinutesChanged = onAutoLockMinutesChanged;
  global.relockEncryptedWebKeysNow = relockEncryptedWebKeysNow;
  global.showWebUpdateBanner = showWebUpdateBanner;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      TypelessWebModal, WebStorageVault, WebBus, showToast, flashCopyButton,
      enhanceWebSearchInputs, onAutoLockMinutesChanged, relockEncryptedWebKeysNow, showWebUpdateBanner,
    };
  }

  if (typeof document !== 'undefined') {
    const boot = () => {
      enhanceWebSearchInputs();
      const sel = document.getElementById('autoLockSelect');
      if (sel) sel.value = String(_getAutoLockMinutes());
      ['pointerdown', 'keydown', 'scroll'].forEach((ev) => {
        document.addEventListener(ev, resetAutoLockTimer, { passive: true });
      });
      resetAutoLockTimer();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
