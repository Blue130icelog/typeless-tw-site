// Typeless TW Web v3.3.0 — On-Device TinyASR 75-Language Model Manager Modal (Design System v2)
// Dynamically injects quick-launch button & modal without inflating app.html line count.
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const MODAL_ID = 'tinyAsrManagerModal';
  let _activeDlPackId = '';

  function _esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function _fmtMb(bytes) {
    return `${(Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1)} MB`;
  }

  function _isDark() {
    return typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') !== 'light';
  }

  function _ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('tinyasrUiStyles')) return;
    const st = document.createElement('style');
    st.id = 'tinyasrUiStyles';
    st.textContent = `
      #${MODAL_ID} { position:fixed; inset:0; z-index:9900; background:rgba(0,0,0,0.62); display:flex; align-items:center; justify-content:center; padding:16px; }
      #${MODAL_ID} .ta-box { width:min(760px, 100%); max-height:88vh; display:flex; flex-direction:column; border-radius:16px; overflow:hidden; box-shadow:0 24px 64px rgba(0,0,0,0.45); }
      #${MODAL_ID} .ta-hdr { display:flex; align-items:center; justify-content:space-between; padding:16px 20px 10px; gap:12px; }
      #${MODAL_ID} .ta-title { font-size:17px; font-weight:700; margin:0; }
      #${MODAL_ID} .ta-close { width:34px; height:34px; border-radius:10px; border:none; cursor:pointer; font-size:18px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; }
      #${MODAL_ID} .ta-sub { padding:0 20px 10px; font-size:13px; opacity:0.8; line-height:1.5; }
      #${MODAL_ID} .ta-toolbar { display:flex; flex-wrap:wrap; gap:8px; padding:0 20px 12px; align-items:center; }
      #${MODAL_ID} .ta-search { flex:1; min-width:180px; padding:9px 12px; border-radius:10px; font-size:13.5px; border:1px solid #334155; }
      #${MODAL_ID} .ta-select { padding:8px 10px; border-radius:10px; font-size:13px; border:1px solid #334155; max-width:260px; }
      #${MODAL_ID} .ta-prog { margin:0 20px 10px; padding:10px 12px; border-radius:10px; display:none; align-items:center; gap:10px; font-size:13px; }
      #${MODAL_ID} .ta-bar-wrap { flex:1; height:8px; border-radius:99px; background:rgba(148,163,184,0.28); overflow:hidden; }
      #${MODAL_ID} .ta-bar { height:100%; width:0%; background:#5850EC; transition:width 0.16s ease; }
      #${MODAL_ID} .ta-scroll { flex:1; overflow-y:auto; padding:0 20px 18px; }
      #${MODAL_ID} .ta-sec { font-size:12px; font-weight:700; letter-spacing:0.04em; opacity:0.72; margin:12px 0 8px; }
      #${MODAL_ID} .ta-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px; }
      #${MODAL_ID} .ta-card { border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:6px; border:1px solid; }
      #${MODAL_ID} .ta-card-title { font-size:14px; font-weight:700; }
      #${MODAL_ID} .ta-card-meta { font-size:12px; opacity:0.75; }
      #${MODAL_ID} .ta-card-actions { display:flex; gap:6px; margin-top:auto; padding-top:4px; }
      #${MODAL_ID} .ta-btn { padding:7px 11px; border-radius:9px; font-size:12.5px; font-weight:600; cursor:pointer; border:1px solid transparent; }
      #${MODAL_ID} .ta-btn-pri { background:#5850EC; color:#FFFFFF; }
      #${MODAL_ID} .ta-btn-sec { background:transparent; border-color:#475569; color:inherit; }
      #${MODAL_ID} .ta-btn-del { background:transparent; border-color:#f43f5e66; color:#fb7185; }
    `;
    document.head.appendChild(st);
  }

  function closeTinyAsrManager() {
    const el = document.getElementById(MODAL_ID);
    if (el) el.remove();
  }

  async function _renderModalContent() {
    const box = document.querySelector(`#${MODAL_ID} .ta-box`);
    if (!box || typeof WebTinyAsr === 'undefined') return;
    const dark = _isDark();
    box.style.background = dark ? '#14161A' : '#FFFFFF';
    box.style.color = dark ? '#F4F5F7' : '#0F172A';
    box.style.border = `1px solid ${dark ? '#23262E' : '#E2E8F0'}`;

    const installed = await WebTinyAsr.listInstalledPacks();
    const installedSet = new Set(installed);
    const usedBytes = await WebTinyAsr.getStorageUsageBytes();
    const allPacks = WebTinyAsr.getCatalogPacks();
    const query = (document.getElementById('taSearchInput')?.value || '').trim().toLowerCase();
    const langPref = WebTinyAsr.getSavedLangPref();

    const sub = document.getElementById('taSubText');
    if (sub) {
      sub.textContent = `已安裝 ${installed.length} / ${allPacks.length} 個語言包 · 本機空間 ${_fmtMb(usedBytes)} · 免金鑰純本機辨識，音訊絕不上傳`;
    }

    const langSel = document.getElementById('taLangPrefSelect');
    if (langSel) {
      langSel.innerHTML = '';
      const addOpt = (v, lbl) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = lbl; langSel.appendChild(o);
      };
      addOpt('auto', installed.length >= 2 ? '辨識語言：自動偵測已安裝語言' : '辨識語言：自動選擇已安裝語言');
      for (const pid of installed) {
        const p = WebTinyAsr.resolvePackById(pid);
        if (!p) continue;
        for (const lc of p.langs || []) addOpt(lc, `${p.label} · ${lc}`);
      }
      langSel.value = Array.from(langSel.options).some(o => o.value === langPref) ? langPref : 'auto';
    }

    const listEl = document.getElementById('taPackList');
    if (!listEl) return;
    listEl.innerHTML = '';
    const match = (p) => {
      if (!query) return true;
      return `${p.label} ${p.id} ${(p.langs || []).join(' ')} ${(p.lid_codes || []).join(' ')}`.toLowerCase().includes(query);
    };
    const buildSection = (title, items) => {
      if (!items.length) return;
      const h = document.createElement('div');
      h.className = 'ta-sec';
      h.textContent = title;
      listEl.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'ta-grid';
      for (const p of items) {
        const isInst = installedSet.has(p.id);
        const card = document.createElement('div');
        card.className = 'ta-card';
        card.style.background = dark ? '#1C1F26' : '#F8FAFC';
        card.style.borderColor = isInst ? '#5850EC' : (dark ? '#2A2E38' : '#E2E8F0');
        card.innerHTML = `
          <div class="ta-card-title">${_esc(p.label)}</div>
          <div class="ta-card-meta">${_esc(p.size_desc)} · ${_esc((p.langs || []).slice(0, 4).join(', '))}${(p.langs || []).length > 4 ? '…' : ''}</div>
          <div class="ta-card-actions"></div>
        `;
        const act = card.querySelector('.ta-card-actions');
        if (isInst) {
          const useBtn = document.createElement('button');
          useBtn.type = 'button';
          useBtn.className = 'ta-btn ta-btn-pri';
          useBtn.textContent = '啟用離線辨識';
          useBtn.onclick = () => {
            WebTinyAsr.setSavedLangPref(p.default_lang, p.id);
            if (typeof state !== 'undefined') state.sttPreference = 'local:tinyasr';
            if (typeof saveState === 'function') saveState();
            const sttSel = document.getElementById('groqSttModelSelect');
            if (sttSel) sttSel.value = 'local:tinyasr';
            if (typeof showToast === 'function') showToast(`已啟用本機離線辨識：${p.label}`, 'success');
            _refreshQuickBadge();
            _renderModalContent();
          };
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'ta-btn ta-btn-del';
          delBtn.textContent = '刪除';
          delBtn.onclick = async () => {
            await WebTinyAsr.deletePack(p.id);
            if (typeof showToast === 'function') showToast(`已移除語言包：${p.label}`);
            _refreshQuickBadge();
            _renderModalContent();
          };
          act.appendChild(useBtn);
          act.appendChild(delBtn);
        } else {
          const dlBtn = document.createElement('button');
          dlBtn.type = 'button';
          dlBtn.className = 'ta-btn ta-btn-pri';
          dlBtn.textContent = _activeDlPackId === p.id ? '下載中' : '下載安裝';
          dlBtn.disabled = Boolean(_activeDlPackId);
          dlBtn.onclick = () => _startDownload(p);
          act.appendChild(dlBtn);
        }
        grid.appendChild(card);
      }
      listEl.appendChild(grid);
    };

    buildSection('台灣常用與門診多語推薦', allPacks.filter(p => p.featured_tw && match(p)));
    buildSection('全球多語擴充語言包', allPacks.filter(p => !p.featured_tw && match(p)));
  }

  async function _startDownload(p) {
    _activeDlPackId = p.id;
    const prog = document.getElementById('taProgRow');
    const bar = document.getElementById('taProgBar');
    const txt = document.getElementById('taProgText');
    if (prog) prog.style.display = 'flex';
    if (bar) bar.style.width = '2%';
    if (txt) txt.textContent = `準備下載 ${p.label}`;
    _renderModalContent();
    try {
      await WebTinyAsr.downloadPack(p.id, (pct, msg) => {
        if (bar) bar.style.width = `${pct}%`;
        if (txt) txt.textContent = msg;
      });
      if (typeof showToast === 'function') showToast(`${p.label} 下載並驗證完成`, 'success');
      WebTinyAsr.setSavedLangPref(WebTinyAsr.getSavedLangPref() || p.default_lang, p.id);
      if (typeof state !== 'undefined' && !state.apiKey && !state.groqKey && !state.openaiKey && !state.deepgramKey) {
        state.sttPreference = 'local:tinyasr';
        if (typeof saveState === 'function') saveState();
      }
    } catch (err) {
      const msg = (err && err.name === 'AbortError') ? '已取消下載' : String((err && err.message) || err);
      if (typeof showToast === 'function') showToast(msg, 'warn');
    } finally {
      _activeDlPackId = '';
      if (prog) prog.style.display = 'none';
      _refreshQuickBadge();
      _renderModalContent();
    }
  }

  async function openTinyAsrManager() {
    if (typeof document === 'undefined' || typeof WebTinyAsr === 'undefined') return;
    _ensureStyles();
    closeTinyAsrManager();
    const dark = _isDark();
    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.innerHTML = `
      <div class="ta-box" role="dialog" aria-modal="true" aria-label="本機離線 75 語模型中心">
        <div class="ta-hdr">
          <h3 class="ta-title">本機離線 75 語模型中心</h3>
          <button type="button" class="ta-close" id="taCloseBtn" aria-label="關閉">✕</button>
        </div>
        <div class="ta-sub" id="taSubText">正在讀取本機模型狀態...</div>
        <div class="ta-toolbar">
          <input type="text" id="taSearchInput" class="ta-search" placeholder="搜尋語言名稱或代碼，例如 中文、日語、vi、en" />
          <select id="taLangPrefSelect" class="ta-select"></select>
          <button type="button" id="taClearAllBtn" class="ta-btn ta-btn-del">清空全部</button>
        </div>
        <div class="ta-prog" id="taProgRow">
          <span id="taProgText">下載中</span>
          <div class="ta-bar-wrap"><div class="ta-bar" id="taProgBar"></div></div>
          <button type="button" id="taCancelDlBtn" class="ta-btn ta-btn-sec">取消</button>
        </div>
        <div class="ta-scroll" id="taPackList"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    const closeBtn = document.getElementById('taCloseBtn');
    if (closeBtn) {
      closeBtn.style.background = dark ? '#23262E' : '#F1F5F9';
      closeBtn.style.color = dark ? '#E2E8F0' : '#0F172A';
      closeBtn.onclick = closeTinyAsrManager;
    }
    const search = document.getElementById('taSearchInput');
    if (search) {
      search.style.background = dark ? '#0B0C0E' : '#FFFFFF';
      search.style.color = dark ? '#F4F5F7' : '#0F172A';
      search.oninput = () => _renderModalContent();
    }
    const langSel = document.getElementById('taLangPrefSelect');
    if (langSel) {
      langSel.style.background = dark ? '#0B0C0E' : '#FFFFFF';
      langSel.style.color = dark ? '#F4F5F7' : '#0F172A';
      langSel.onchange = () => {
        const v = langSel.value;
        const pk = v === 'auto' ? null : WebTinyAsr.findPackForLang(v);
        WebTinyAsr.setSavedLangPref(v, pk ? pk.id : '');
        if (typeof showToast === 'function') showToast(`已切換離線辨識語言：${v === 'auto' ? '自動偵測' : v}`);
      };
    }
    const cancelBtn = document.getElementById('taCancelDlBtn');
    if (cancelBtn) cancelBtn.onclick = () => { if (_activeDlPackId) WebTinyAsr.cancelDownload(_activeDlPackId); };
    const clearBtn = document.getElementById('taClearAllBtn');
    if (clearBtn) {
      clearBtn.onclick = async () => {
        const ok = (typeof TypelessWebModal !== 'undefined' && TypelessWebModal.confirm)
          ? await TypelessWebModal.confirm('清空全部離線模型', '確定移除瀏覽器內所有已下載的本機語言包嗎？之後可隨時重新下載。')
          : true;
        if (!ok) return;
        await WebTinyAsr.clearAllModels();
        if (typeof showToast === 'function') showToast('已清空本機離線語言包');
        _refreshQuickBadge();
        _renderModalContent();
      };
    }
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeTinyAsrManager(); });
    const onEsc = (e) => { if (e.key === 'Escape') { closeTinyAsrManager(); document.removeEventListener('keydown', onEsc); } };
    document.addEventListener('keydown', onEsc);
    await _renderModalContent();
  }

  async function _refreshQuickBadge() {
    const btn = document.getElementById('btnOpenTinyAsr');
    const chk = document.getElementById('chkWebOfflineInput');
    if (typeof WebTinyAsr === 'undefined') return;
    const cnt = (await WebTinyAsr.listInstalledPacks()).length;
    if (btn) {
      btn.textContent = cnt > 0 ? `75 語 · ${cnt}` : '75 語模型';
      btn.title = cnt > 0 ? `本機離線 75 語模型中心（已安裝 ${cnt} 款語言包）` : '開啟本機離線 75 語模型中心';
    }
    if (chk) {
      const isOff = typeof state !== 'undefined' && state.sttPreference === 'local:tinyasr' && cnt > 0;
      chk.checked = isOff;
    }
  }

  function syncWebOfflineCheckbox() {
    const chk = document.getElementById('chkWebOfflineInput');
    if (!chk || typeof state === 'undefined') return;
    chk.checked = state.sttPreference === 'local:tinyasr';
  }

  async function _onOfflineToggleChanged(checked) {
    const chk = document.getElementById('chkWebOfflineInput');
    const sttSel = document.getElementById('groqSttModelSelect');
    const stEl = document.getElementById('voiceStatus');
    if (checked) {
      const installed = (typeof WebTinyAsr !== 'undefined') ? await WebTinyAsr.listInstalledPacks() : [];
      if (!installed.length) {
        if (chk) chk.checked = false;
        if (typeof showToast === 'function') showToast('請先下載任一本機語言包即可切換為離線輸入', 'warn');
        openTinyAsrManager();
        return;
      }
      if (typeof state !== 'undefined') state.sttPreference = 'local:tinyasr';
      if (sttSel) sttSel.value = 'local:tinyasr';
      if (typeof saveState === 'function') saveState();
      if (stEl) { stEl.className = 'status ok'; stEl.textContent = '已切換為本機離線輸入，音訊絕不上傳。'; }
      if (typeof showToast === 'function') showToast('已切換為本機離線輸入', 'success');
    } else {
      if (typeof state !== 'undefined') state.sttPreference = 'auto';
      if (sttSel) sttSel.value = 'auto';
      if (typeof saveState === 'function') saveState();
      if (stEl) { stEl.className = 'status'; stEl.textContent = '已切換為線上 AI 輸入。'; }
      if (typeof showToast === 'function') showToast('已切換為線上 AI 輸入');
    }
  }

  function _injectQuickButton() {
    if (typeof document === 'undefined') return;
    _ensureStyles();
    const existingChk = document.getElementById('chkWebOfflineInput');
    const existingBtn = document.getElementById('btnOpenTinyAsr');
    if (existingChk && existingBtn) {
      existingChk.checked = typeof state !== 'undefined' && state.sttPreference === 'local:tinyasr';
      existingChk.onchange = () => _onOfflineToggleChanged(existingChk.checked);
      existingBtn.onclick = openTinyAsrManager;
      _refreshQuickBadge();
      return;
    }
    const anchor = document.getElementById('btnToggleChineseScript');
    if (!anchor || !anchor.parentNode) return;
    const lbl = document.createElement('label');
    lbl.id = 'lblWebOfflineInput';
    lbl.className = 'check-lbl voice-offline-chk';
    lbl.title = '勾選使用本機離線語音辨識，取消勾選切換為線上 AI 輸入';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.id = 'chkWebOfflineInput';
    chk.checked = typeof state !== 'undefined' && state.sttPreference === 'local:tinyasr';
    chk.onchange = () => _onOfflineToggleChanged(chk.checked);
    lbl.appendChild(chk);
    lbl.appendChild(document.createTextNode(' 本機離線輸入'));

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btnOpenTinyAsr';
    btn.className = 'btn btn-sm ta-quick-btn';
    btn.textContent = '75 語模型';
    btn.onclick = openTinyAsrManager;

    anchor.parentNode.insertBefore(lbl, anchor.nextSibling);
    anchor.parentNode.insertBefore(btn, lbl.nextSibling);
    _refreshQuickBadge();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _injectQuickButton);
    else _injectQuickButton();
  }

  return { openTinyAsrManager, closeTinyAsrManager, syncWebOfflineCheckbox };
});
