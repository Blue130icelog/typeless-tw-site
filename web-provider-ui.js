// Typeless TW Web v3.2.0 — AI Provider Settings DOM Controls, Tier Capsule Bar & Online Discovery UI
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;
  let _uiModelFilterQuery = '';
  let _uiIncludeSnapshots = false;

  const _getState = () => (typeof state !== 'undefined' && state) ? state : ((root && root.state) ? root.state : {});

  function _syncTierBarDom(pid, activeModel) {
    const tier = getProviderModelTier(pid);
    for (const [elId, tId] of [['btnTierFast', 'fast'], ['btnTierBalanced', 'balanced'], ['btnTierPro', 'pro'], ['btnTierAudioLong', 'audio_long'], ['btnTierPinned', 'pinned']]) {
      const btn = document.getElementById(elId);
      if (!btn) continue;
      if (tId === 'audio_long') btn.style.display = pid === 'gemini' ? 'inline-flex' : 'none';
      const isAct = tier === tId;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    }
    const hintEl = document.getElementById('modelTierHint');
    if (hintEl) {
      const descMap = {
        fast: `常青極速檔位 · 自動對應 ${activeModel}`,
        balanced: `常青均衡主力 · 自動對應 ${activeModel}`,
        pro: `常青旗艦精準 · 自動對應 ${activeModel}`,
        audio_long: `專用長音訊與詞級時間軸聽打 · ${activeModel}`,
        pinned: `指定鎖定模型 · ${activeModel}`,
      };
      hintEl.textContent = descMap[tier] || descMap.pinned;
    }
  }

  function _fillSelectOptions(sel, items) {
    sel.textContent = '';
    items.forEach(([id, lbl]) => {
      const o = document.createElement('option');
      o.value = String(id);
      o.textContent = String(lbl);
      sel.appendChild(o);
    });
  }

  function _renderModelSelectOptions(pid) {
    const mdlSel = document.getElementById('modelSelect');
    if (!mdlSel) return;
    const activeModel = getProviderModel(pid);
    const allWithSnaps = getMergedModelsForProvider(pid, { includeSnapshots: true, searchQuery: '' });
    const filterRow = document.getElementById('modelFilterRow');
    if (filterRow) filterRow.style.display = (allWithSnaps.length > 8 || _uiModelFilterQuery.trim()) ? 'flex' : 'none';
    const snapBtn = document.getElementById('btnToggleModelSnapshots');
    if (snapBtn) {
      snapBtn.classList.toggle('active', _uiIncludeSnapshots);
      snapBtn.setAttribute('aria-pressed', _uiIncludeSnapshots ? 'true' : 'false');
    }
    const models = getMergedModelsForProvider(pid, { includeSnapshots: _uiIncludeSnapshots, searchQuery: _uiModelFilterQuery });
    _fillSelectOptions(mdlSel, models);
    mdlSel.value = activeModel;
  }

  function populateWebProviderControls() {
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', meta = getProviderMeta(pid);
    const engSel = document.getElementById('aiEngineSelect');
    if (engSel) {
      if (!engSel.options?.length || engSel.options.length !== PROVIDER_ORDER.length) {
        _fillSelectOptions(engSel, PROVIDER_ORDER.map(id => [id, WEB_PROVIDERS[id].label]));
      }
      engSel.value = pid;
    }
    _syncTierBarDom(pid, getProviderModel(pid));
    _renderModelSelectOptions(pid);
    const mdlLbl = document.getElementById('modelSelectLabel');
    if (mdlLbl) mdlLbl.textContent = `${meta.shortLabel} 模型與常青檔位`;
    const sttSel = document.getElementById('groqSttModelSelect');
    if (sttSel) {
      if (!sttSel.options?.length || sttSel.options.length !== STT_ENGINE_OPTIONS.length) {
        _fillSelectOptions(sttSel, STT_ENGINE_OPTIONS);
      }
      sttSel.value = st.sttPreference || 'auto';
      if (typeof syncWebOfflineCheckbox === 'function') syncWebOfflineCheckbox();
    }
    const baseWrap = document.getElementById('customBaseUrlWrap'), baseInp = document.getElementById('customBaseUrlInput');
    if (baseWrap && baseInp) {
      baseWrap.style.display = meta.baseUrlField ? 'block' : 'none';
      if (meta.baseUrlField) baseInp.value = String(st[meta.baseUrlField] || meta.defaultBaseUrl);
    }
    const det = document.getElementById('moreProvidersDetails');
    if (det && ['openai', 'claude', 'openrouter', 'deepseek'].includes(pid)) det.open = true;
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setV('webOpenaiKeyInput', st.openaiKey);
    setV('webClaudeKeyInput', st.claudeKey);
    setV('webOpenrouterKeyInput', st.openrouterKey);
    setV('webDeepseekKeyInput', st.deepseekKey);
  }

  function readExtraProviderInputsIntoState(stObj) {
    const st = stObj || _getState();
    const g = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : undefined; };
    let changed = false;
    for (const [elId, field] of [['webOpenaiKeyInput', 'openaiKey'], ['webClaudeKeyInput', 'claudeKey'], ['webOpenrouterKeyInput', 'openrouterKey'], ['webDeepseekKeyInput', 'deepseekKey']]) {
      const val = g(elId);
      if (val !== undefined && val !== String(st[field] || '')) { st[field] = val; changed = true; }
    }
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', meta = getProviderMeta(pid);
    const mdlVal = g('modelSelect');
    if (mdlVal) st[meta.modelField] = sanitizeModelId(mdlVal, meta.defaultModel);
    if (meta.baseUrlField) {
      const bVal = g('customBaseUrlInput');
      if (bVal !== undefined) st[meta.baseUrlField] = bVal || meta.defaultBaseUrl;
    }
    const sttVal = g('groqSttModelSelect');
    if (sttVal) {
      st.sttPreference = sttVal;
      if (sttVal.startsWith('groq:')) st.groqSttModel = sttVal.slice(5);
      if (typeof syncWebOfflineCheckbox === 'function') syncWebOfflineCheckbox();
    }
    return changed;
  }

  function onWebProviderChanged(val) {
    const st = _getState();
    st.aiEngine = WEB_PROVIDERS[val] ? val : 'gemini';
    _uiModelFilterQuery = '';
    const fInp = document.getElementById('modelFilterInput');
    if (fInp) fInp.value = '';
    populateWebProviderControls();
    if (typeof saveState === 'function') saveState();
  }

  function onWebModelTierSelected(tier) {
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    setProviderModelTier(pid, tier);
    populateWebProviderControls();
    if (typeof saveState === 'function') saveState();
  }

  function onWebModelFilterChanged(query) {
    _uiModelFilterQuery = String(query || '');
    const st = _getState();
    _renderModelSelectOptions(WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini');
  }

  function toggleWebModelSnapshots() {
    _uiIncludeSnapshots = !_uiIncludeSnapshots;
    const st = _getState();
    _renderModelSelectOptions(WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini');
  }

  function onWebModelSelectChanged(val) {
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', meta = getProviderMeta(pid);
    st[meta.modelField] = sanitizeModelId(val, meta.defaultModel);
    setProviderModelTier(pid, 'pinned');
    _syncTierBarDom(pid, st[meta.modelField]);
    if (typeof saveState === 'function') saveState();
  }

  function applyCustomWebModel() {
    const inp = document.getElementById('customModelIdInput'), raw = (inp?.value || '').trim();
    if (!MODEL_ID_RE.test(raw)) {
      if (typeof showToast === 'function') showToast('模型 ID 格式無效（僅限英數與 . _ : / -）', 'warn');
      return;
    }
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', meta = getProviderMeta(pid);
    st[meta.modelField] = sanitizeModelId(raw, meta.defaultModel);
    setProviderModelTier(pid, 'pinned');
    inp.value = '';
    populateWebProviderControls();
    if (typeof saveState === 'function') saveState();
    if (typeof showToast === 'function') showToast(`已套用模型：${st[meta.modelField]}`, 'success');
  }

  async function refreshProviderModelsOnline() {
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', stEl = document.getElementById('settingsStatus');
    readExtraProviderInputsIntoState(st);
    const keyInp = document.getElementById(getProviderMeta(pid).inputId);
    if (keyInp && keyInp.value.trim()) st[getProviderMeta(pid).keyField] = keyInp.value.trim();
    if (stEl) { stEl.className = 'status'; stEl.textContent = `正在從 ${getProviderMeta(pid).shortLabel} 探索可用模型...`; }
    try {
      const list = await fetchOnlineModelsForProvider(pid);
      populateWebProviderControls();
      const msg = `已偵測到 ${list.length} 款 ${getProviderMeta(pid).shortLabel} 可用模型`;
      if (stEl) { stEl.className = 'status ok'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'success');
    } catch (err) {
      const msg = `探索模型失敗：${err?.message || err}`;
      if (stEl) { stEl.className = 'status err'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'error');
    }
  }

  async function testActiveWebProvider() {
    const st = _getState();
    readExtraProviderInputsIntoState(st);
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini', keyInp = document.getElementById(getProviderMeta(pid).inputId);
    if (keyInp && keyInp.value.trim()) st[getProviderMeta(pid).keyField] = keyInp.value.trim();
    const stEl = document.getElementById('settingsStatus');
    if (stEl) { stEl.className = 'status'; stEl.textContent = `正在測試 ${getActiveProviderModelLabel()} 連線...`; }
    const t0 = Date.now();
    try {
      await callActiveTextStream('Reply OK only.', 'Reply with OK only.', null, { provider: pid, allowFallback: false, disableThinking: true });
      const msg = `連線成功：${getActiveProviderModelLabel()}（${Date.now() - t0} ms）`;
      if (stEl) { stEl.className = 'status ok'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'success');
    } catch (err) {
      const msg = `連線測試失敗：${err?.message || err}`;
      if (stEl) { stEl.className = 'status err'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'error');
    }
  }

  if (typeof WebModelCatalog !== 'undefined' && WebModelCatalog.onModelsCatalogUpdated) {
    WebModelCatalog.onModelsCatalogUpdated(() => {
      if (typeof document !== 'undefined' && document.getElementById('aiEngineSelect')) {
        try { populateWebProviderControls(); } catch {}
      }
    });
  }
  if (typeof document !== 'undefined' && typeof state !== 'undefined' && document.getElementById('aiEngineSelect')) {
    try { populateWebProviderControls(); } catch {}
    if (typeof WebModelCatalog !== 'undefined') {
      WebModelCatalog.hydrateCachedModelsCatalog?.().catch(() => {});
      if (typeof setTimeout === 'function') setTimeout(() => { WebModelCatalog.refreshRemoteModelsCatalog?.().catch(() => {}); }, 1800);
    }
  }

  return {
    populateWebProviderControls,
    readExtraProviderInputsIntoState,
    onWebProviderChanged,
    onWebModelTierSelected,
    onWebModelFilterChanged,
    toggleWebModelSnapshots,
    onWebModelSelectChanged,
    applyCustomWebModel,
    refreshProviderModelsOnline,
    testActiveWebProvider,
  };
});
