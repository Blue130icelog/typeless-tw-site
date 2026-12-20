// Typeless TW Web v3.1.2 — 4-Layer Evergreen Multi-Provider AI Router, Semantic Tiers, Ed25519 Catalog OTA & Self-Healing
// Zero relay server: direct browser HTTPS to Gemini, Groq, OpenAI, Claude, OpenRouter & DeepSeek
(function (root, factory) {
  const catalogApi = (typeof root !== 'undefined' && root && root.WebModelCatalog)
    ? root.WebModelCatalog
    : (typeof require === 'function' ? require('./web-model-catalog.js') : null);
  const api = factory(catalogApi, root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function (Catalog, root) {
  'use strict';

  const DISCOVERED_KEY = 'ttw_discovered_models_v1';
  const MODEL_TIERS_KEY = Catalog.MODEL_TIERS_STORAGE_KEY;
  const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;
  const { WEB_PROVIDERS, PROVIDER_ORDER, GROQ_STT_MODELS, STT_ENGINE_OPTIONS, sanitizeModelId } = Catalog;
  const ALL_KEY_FIELDS = ['apiKey', 'groqKey', 'deepgramKey', 'openaiKey', 'claudeKey', 'openrouterKey', 'deepseekKey'];
  const ALL_KEY_STORAGE = [
    ['apiKey', 'ttw_api_key', 'ttw_api_key_session'],
    ['groqKey', 'ttw_groq_key', 'ttw_groq_key_session'],
    ['deepgramKey', 'ttw_deepgram_key', 'ttw_deepgram_key_session'],
    ['openaiKey', 'ttw_openai_key', 'ttw_openai_key_session'],
    ['claudeKey', 'ttw_claude_key', 'ttw_claude_key_session'],
    ['openrouterKey', 'ttw_openrouter_key', 'ttw_openrouter_key_session'],
    ['deepseekKey', 'ttw_deepseek_key', 'ttw_deepseek_key_session'],
  ];

  let _uiModelFilterQuery = '';
  let _uiIncludeSnapshots = false;

  Catalog.onModelsCatalogUpdated(() => {
    if (typeof document !== 'undefined' && document.getElementById('aiEngineSelect')) {
      try { populateWebProviderControls(); } catch {}
    }
  });

  function _getState() {
    return (typeof state !== 'undefined' && state) ? state : ((root && root.state) ? root.state : {});
  }

  function getProviderMeta(pid) { return WEB_PROVIDERS[pid] || WEB_PROVIDERS.gemini; }

  function getProviderBaseUrl(pid) {
    const meta = getProviderMeta(pid);
    const st = _getState();
    const custom = meta.baseUrlField ? String(st[meta.baseUrlField] || '').trim() : '';
    return (custom || meta.defaultBaseUrl).replace(/\/+$/, '');
  }

  function isChatCapableModelId(pid, id) {
    const clean = sanitizeModelId(id, '');
    if (!clean) return false;
    if (pid === 'gemini' && /^gemini-transcribe/i.test(clean)) return true;
    const meta = getProviderMeta(pid);
    if (meta.models.some(([mid]) => mid === clean)) return true;
    if (Catalog.getActiveNonChatRegExp().test(clean) || /^gpt-3\.5-turbo-instruct/i.test(clean)) return false;
    const baseUrl = getProviderBaseUrl(pid);
    const effPid = Catalog.inferEffectiveCatalogProvider(pid, baseUrl);
    if (effPid === 'openai' && baseUrl.toLowerCase().includes('api.openai.com')) {
      return /^(gpt-|o[1-9]|chatgpt-)/i.test(clean);
    }
    return true;
  }

  function _loadSavedTiersMap() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      const raw = JSON.parse(localStorage.getItem(MODEL_TIERS_KEY) || '{}');
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    } catch { return {}; }
  }
  function _saveSavedTiersMap(mapObj) {
    try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(MODEL_TIERS_KEY, JSON.stringify(mapObj)); } catch {}
  }

  function _normalizeTierForProvider(pid, rawTier) {
    const t = String(rawTier || '').trim().toLowerCase();
    if (t === 'fast' || t === 'balanced' || t === 'pro' || t === 'pinned') return t;
    if (t === 'audio_long') return pid === 'gemini' ? 'audio_long' : 'pinned';
    return '';
  }

  function getProviderModelTier(pid) {
    const effPid = WEB_PROVIDERS[pid] ? pid : 'gemini';
    const meta = getProviderMeta(effPid);
    const st = _getState();
    const fromStateMap = st.modelTiers && typeof st.modelTiers === 'object' ? _normalizeTierForProvider(effPid, st.modelTiers[effPid]) : '';
    if (fromStateMap) return fromStateMap;
    if (st.modelTier && (!st.aiEngine || st.aiEngine === effPid)) {
      const fromDirect = _normalizeTierForProvider(effPid, st.modelTier);
      if (fromDirect) return fromDirect;
    }
    const fromStorage = _normalizeTierForProvider(effPid, _loadSavedTiersMap()[effPid]);
    if (fromStorage) return fromStorage;

    let hasPersistedModel = false;
    try { hasPersistedModel = Boolean(typeof localStorage !== 'undefined' && localStorage && localStorage.getItem(meta.storageKey)); } catch {}
    const curVal = sanitizeModelId(st[meta.modelField], '');
    if (hasPersistedModel || (curVal && curVal !== meta.defaultModel)) return 'pinned';
    return 'balanced';
  }

  function setProviderModelTier(pid, tier) {
    const effPid = WEB_PROVIDERS[pid] ? pid : 'gemini';
    const norm = _normalizeTierForProvider(effPid, tier) || 'pinned';
    const st = _getState();
    if (!st.modelTiers || typeof st.modelTiers !== 'object') st.modelTiers = {};
    st.modelTiers[effPid] = norm;
    const saved = _loadSavedTiersMap();
    saved[effPid] = norm;
    _saveSavedTiersMap(saved);
    if (norm !== 'pinned') getProviderModel(effPid);
    return norm;
  }

  function getProviderModel(pid) {
    const effPid = WEB_PROVIDERS[pid] ? pid : 'gemini';
    const meta = getProviderMeta(effPid);
    const st = _getState();
    const tier = getProviderModelTier(effPid);
    const baseUrl = getProviderBaseUrl(effPid);
    if (tier === 'fast' || tier === 'balanced' || tier === 'pro' || (tier === 'audio_long' && effPid === 'gemini')) {
      const resolved = Catalog.resolveTierTargetModel(effPid, tier, baseUrl);
      const safe = isChatCapableModelId(effPid, resolved) ? resolved : meta.defaultModel;
      st[meta.modelField] = safe;
      return safe;
    }
    const clean = sanitizeModelId(st[meta.modelField], meta.defaultModel);
    if (!isChatCapableModelId(effPid, clean)) {
      st[meta.modelField] = meta.defaultModel;
      return meta.defaultModel;
    }
    return clean;
  }

  function formatProviderApiError(label, status, rawBody) {
    const name = label || 'AI';
    const raw = String(rawBody || '').trim();
    let msg = raw;
    try {
      const obj = JSON.parse(raw);
      msg = String(obj?.error?.message || obj?.message || raw);
    } catch {}
    const cleanMsg = msg.replace(/\s+/g, ' ').trim();
    const low = cleanMsg.toLowerCase();
    if (low.includes('requires terms acceptance')) {
      const urlMatch = cleanMsg.match(/https:\/\/[^\s"'`<>)]+/);
      const url = urlMatch ? urlMatch[0].replace(/[.,;]+$/, '') : 'https://console.groq.com/';
      return `API Key 驗證正常！但所選模型需先至官方控制台勾選同意條款（${url}），建議直接改選上方免簽署的主力模型（如 Llama 3.3 70B / Qwen3 32B）。`;
    }
    if (/decommissioned|deprecated|model_not_found|does not exist|not a chat model|does not support chat|model_not_supported|has been retired|sunset|no longer available/i.test(cleanMsg)) {
      return `API Key 驗證正常，但所選模型已下架或不支援文字對話（HTTP ${status}），請改選其他對話模型。`;
    }
    if (status === 401 || /invalid_api_key|incorrect api key|api key not valid|authentication_error/i.test(cleanMsg)) {
      return `${name} API Key 無效或填錯欄位（HTTP ${status}），請確認金鑰是否完整複製。`;
    }
    if (status === 402 || /insufficient_balance|insufficient_quota|credit balance is too low/i.test(cleanMsg)) {
      return `${name} 帳號額度或餘額不足（HTTP ${status}），可改選 Gemini / Groq 免費模型。`;
    }
    if (status === 429 || /rate_limit|rate limit|too many requests|resource_exhausted/i.test(cleanMsg)) {
      return `${name} 請求頻率或免費額度暫達上限（HTTP 429），請稍候幾秒或啟用自動切換備援。`;
    }
    return `${name} 錯誤（HTTP ${status}）：${cleanMsg.slice(0, 220)}`;
  }

  function stripReasoningThinkTags(text) {
    let s = String(text || '');
    if (!s.includes('<think>')) return s;
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, '');
    const openIdx = s.toLowerCase().indexOf('<think>');
    if (openIdx >= 0) s = s.slice(0, openIdx);
    return s.replace(/^\s+/, '');
  }

  function _cleanNorm(txt) {
    const stripped = stripReasoningThinkTags(txt);
    return typeof normalizeCjkSpacing === 'function' ? normalizeCjkSpacing(stripped) : stripped.trim();
  }
  function _cleanFinal(txt) {
    const stripped = stripReasoningThinkTags(txt);
    return typeof filterHallucination === 'function' ? filterHallucination(stripped) : stripped.trim();
  }

  function _loadDiscovered() {
    try {
      const raw = JSON.parse(localStorage.getItem(DISCOVERED_KEY) || '{}');
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    } catch { return {}; }
  }
  function _saveDiscovered(obj) { try { localStorage.setItem(DISCOVERED_KEY, JSON.stringify(obj)); } catch {} }

  function getProviderApiKey(pid) { return String(_getState()[getProviderMeta(pid).keyField] || '').trim(); }
  function hasAnyConfiguredAiKey(stObj) { const st = stObj || _getState(); return ALL_KEY_FIELDS.some(f => Boolean(String(st[f] || '').trim())); }
  function getActiveProviderModelLabel() {
    const st = _getState();
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    return `${pid}:${getProviderModel(pid)}`;
  }

  function getMergedModelsForProvider(pid, opts = {}) {
    const meta = getProviderMeta(pid);
    const includeSnapshots = opts.includeSnapshots !== undefined ? Boolean(opts.includeSnapshots) : true;
    const q = String(opts.searchQuery || '').trim().toLowerCase();
    const curModel = getProviderModel(pid);
    const out = [], seen = new Set();
    const add = (id, label) => {
      const clean = sanitizeModelId(id, '');
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push([clean, label || clean]);
    };
    meta.models.forEach(([id, lbl]) => add(id, lbl));
    const rawDisc = _loadDiscovered()[pid];
    if (Array.isArray(rawDisc)) {
      Catalog.sortModelsNonSnapshotFirst(rawDisc).forEach((m) => {
        if (!isChatCapableModelId(pid, m)) return;
        if (Catalog.isDatedSnapshotModelId(m) && !includeSnapshots && !q && m !== curModel) return;
        add(m, `${m}（線上偵測）`);
      });
    }
    if (curModel && !seen.has(curModel)) add(curModel, `${curModel}（自訂）`);
    if (!q) return out;
    const filtered = out.filter(([id, lbl]) => id === curModel || id.toLowerCase().includes(q) || String(lbl).toLowerCase().includes(q));
    return filtered.length ? filtered : out.filter(([id]) => id === curModel);
  }

  function _normalizeOpenAiEndpoint(baseUrl) {
    const b = String(baseUrl || '').trim().replace(/\/+$/, '');
    return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
  }

  async function _readSseStream(resp, extractDelta, onDelta) {
    const ct = String(resp.headers?.get?.('content-type') || '').toLowerCase();
    if (!resp.body || typeof resp.body.getReader !== 'function' || (!ct.includes('event-stream') && ct.includes('json'))) {
      const cleaned = _cleanFinal(extractDelta(await resp.json(), true) || '');
      if (cleaned && onDelta) onDelta(cleaned);
      return cleaned;
    }
    const reader = resp.body.getReader(), dec = new TextDecoder('utf-8');
    let buf = '', full = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        try {
          const delta = extractDelta(JSON.parse(raw), false);
          if (delta) { full += delta; if (onDelta) onDelta(_cleanNorm(full)); }
        } catch {}
      }
    }
    return _cleanFinal(full);
  }

  async function streamOpenAiCompatibleChat({ baseUrl, apiKey, model, systemPrompt, userText, onDelta, extraHeaders, label }) {
    if (!apiKey && !/127\.0\.0\.1|localhost/i.test(String(baseUrl || ''))) throw new Error(`尚未設定 ${label || 'API'} Key`);
    const url = _normalizeOpenAiEndpoint(baseUrl);
    const headers = { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}), ...(extraHeaders || {}) };
    const basePayload = {
      model, stream: true, temperature: 0.2,
      messages: [...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), { role: 'user', content: userText }],
    };
    let payload = Catalog.adaptOpenAiPayloadForReasoning(model, basePayload);
    const sendOnce = async (bodyObj) => {
      try {
        return await fetch(url, { method: 'POST', headers, body: JSON.stringify(bodyObj) });
      } catch (netErr) {
        const hint = String(baseUrl).includes('deepseek') ? '（若官方 DeepSeek 端點受瀏覽器 CORS 限制，建議改用 OpenRouter 或相容代理端點）' : '';
        const err = new Error(`${label || 'AI'} 連線失敗：${netErr?.message || netErr}${hint}`);
        err.status = 0;
        throw err;
      }
    };
    let resp = await sendOnce(payload);
    let rawErrText = '';
    if (!resp.ok && resp.status === 400) {
      rawErrText = await resp.text().catch(() => '');
      const adapted = Catalog.adaptOpenAiPayloadOn400(model, payload, rawErrText);
      if (adapted) { payload = adapted; rawErrText = ''; resp = await sendOnce(payload); }
    }
    if (!resp.ok) {
      const errBody = rawErrText || await resp.text().catch(() => '');
      const err = new Error(formatProviderApiError(label || 'AI', resp.status, errBody));
      err.status = resp.status;
      err.rawBody = errBody;
      throw err;
    }
    return _readSseStream(resp, (obj, whole) => whole ? (obj?.choices?.[0]?.message?.content || '') : (obj?.choices?.[0]?.delta?.content || ''), onDelta);
  }

  async function streamClaudeMessages({ baseUrl, apiKey, model, systemPrompt, userText, onDelta }) {
    if (!apiKey) throw new Error('尚未設定 Anthropic Claude API Key');
    const cleanBase = String(baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '').replace(/\/v1\/messages$/, '').replace(/\/v1$/, '');
    const resp = await fetch(`${cleanBase}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'x-api-key': apiKey,
        'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model, max_tokens: 4096, stream: true, ...(systemPrompt ? { system: systemPrompt } : {}), messages: [{ role: 'user', content: userText }] }),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      const err = new Error(formatProviderApiError('Claude', resp.status, errBody));
      err.status = resp.status;
      err.rawBody = errBody;
      throw err;
    }
    return _readSseStream(resp, (obj, whole) => whole ? (obj?.content || []).map(p => p?.text || '').join('') : ((obj?.type === 'content_block_delta' && obj?.delta?.text) ? obj.delta.text : ''), onDelta);
  }

  function _persistHealedProviderModel(pid, oldModel, nextModel) {
    const st = _getState();
    const meta = getProviderMeta(pid);
    const keepTranscribe = pid === 'gemini' && /^gemini-transcribe/i.test(String(st[meta.modelField] || ''));
    if (!keepTranscribe) {
      st[meta.modelField] = nextModel;
      if (typeof saveState === 'function') { try { saveState(); } catch {} }
      if (typeof document !== 'undefined' && document.getElementById('modelSelect')) { try { populateWebProviderControls(); } catch {} }
    }
    if (typeof showToast === 'function') showToast(`原模型 ${oldModel} 已退役，已自動無感升級至 ${nextModel}`, 'warn');
  }

  async function _invokeProviderTextOnce(pid, targetModel, baseUrl, key, userText, systemPrompt, onDelta, disableThinking, shortLabel) {
    if (pid === 'gemini') {
      if (typeof callGeminiStream !== 'function') throw new Error('Gemini 引擎尚未載入');
      const st = _getState();
      const prevModel = st.model;
      st.model = targetModel.startsWith('gemini-transcribe') ? Catalog.resolveTierTargetModel('gemini', 'balanced', baseUrl) : targetModel;
      try {
        return await callGeminiStream([{ text: userText }], systemPrompt, onDelta, Boolean(disableThinking));
      } finally { st.model = prevModel; }
    }
    if (pid === 'claude') return streamClaudeMessages({ baseUrl, apiKey: key, model: targetModel, systemPrompt, userText, onDelta });
    const extraHeaders = pid === 'openrouter'
      ? { 'HTTP-Referer': (typeof location !== 'undefined' && location.origin ? location.origin : 'https://typeless-tw.local'), 'X-Title': 'Typeless TW Web' }
      : undefined;
    return streamOpenAiCompatibleChat({ baseUrl, apiKey: key, model: targetModel, systemPrompt, userText, onDelta, extraHeaders, label: shortLabel });
  }

  async function _callSingleProviderText(pid, userText, systemPrompt, onDelta, disableThinking) {
    const meta = getProviderMeta(pid), key = getProviderApiKey(pid), model = getProviderModel(pid), baseUrl = getProviderBaseUrl(pid);
    if (!key && !/127\.0\.0\.1|localhost/i.test(baseUrl)) { const e = new Error(`尚未設定 ${meta.shortLabel} API Key`); e.status = 401; throw e; }
    const attemptedModel = (pid === 'gemini' && model.startsWith('gemini-transcribe')) ? Catalog.resolveTierTargetModel('gemini', 'balanced', baseUrl) : model;
    try {
      return await _invokeProviderTextOnce(pid, model, baseUrl, key, userText, systemPrompt, onDelta, disableThinking, meta.shortLabel);
    } catch (err) {
      if (Catalog.isDeprecatedModelError(err?.status, `${err?.rawBody || ''} ${err?.message || ''}`)) {
        const nextModel = Catalog.resolveSuccessorModel(pid, attemptedModel, baseUrl);
        if (nextModel && nextModel !== attemptedModel) {
          _persistHealedProviderModel(pid, attemptedModel, nextModel);
          return _invokeProviderTextOnce(pid, nextModel, baseUrl, key, userText, systemPrompt, onDelta, disableThinking, meta.shortLabel);
        }
      }
      throw err;
    }
  }

  async function callActiveTextStream(userText, systemPrompt, onDelta, opts = {}) {
    const st = _getState();
    const primary = WEB_PROVIDERS[opts.provider] ? opts.provider : (WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini');
    const allowFallback = opts.allowFallback !== undefined ? Boolean(opts.allowFallback) : (st.autoFallbackGroq !== false);
    const candidates = [primary];
    if (allowFallback) {
      for (const pid of PROVIDER_ORDER) { if (pid !== primary && getProviderApiKey(pid)) candidates.push(pid); }
    }
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const pid = candidates[i];
      if (!getProviderApiKey(pid) && i > 0) continue;
      try {
        if (i > 0 && typeof showToast === 'function') showToast(`${getProviderMeta(primary).shortLabel} 暫時無法使用，自動切換 ${getProviderMeta(pid).shortLabel} 備援...`, 'warn');
        return await _callSingleProviderText(pid, userText, systemPrompt, onDelta, Boolean(opts.disableThinking));
      } catch (err) {
        lastErr = err;
        const canRetry = allowFallback && i + 1 < candidates.length && (err?.status === 429 || err?.status >= 500 || err?.status === 0 || !getProviderApiKey(primary));
        if (!canRetry) throw err;
      }
    }
    throw lastErr || new Error('尚未設定任何可用的 AI API Key');
  }

  async function transcribeAudioBestEffort(audioBlob, mime, hintText) {
    const st = _getState(), pref = String(st.sttPreference || 'auto');
    const ext = String(mime || '').includes('wav') ? 'wav' : (String(mime || '').includes('mp4') ? 'm4a' : 'webm');
    const order = [];
    if (pref.startsWith('groq:')) order.push(['groq', pref.slice(5)]);
    else if (pref.startsWith('openai:')) order.push(['openai', pref.slice(7)]);
    else if (pref.startsWith('deepgram:')) order.push(['deepgram', pref.slice(9)]);
    else if (pref.startsWith('gemini:')) order.push(['gemini', pref.slice(7)]);
    if (st.groqKey) {
      if (st.groqSttModel) order.push(['groq', st.groqSttModel]);
      Catalog.getSpecialTrackModels('groq_stt_chain').forEach(m => order.push(['groq', m]));
    }
    if (st.openaiKey) Catalog.getSpecialTrackModels('openai_stt_chain').forEach(m => order.push(['openai', m]));
    if (st.deepgramKey) Catalog.getSpecialTrackModels('deepgram_stt_chain').forEach(m => order.push(['deepgram', m]));
    if (st.apiKey) order.push(['gemini', WEB_PROVIDERS.gemini.tierTargets?.fast || 'gemini-flash-lite-latest']);

    const seen = new Set();
    let lastErr = null;
    for (const [eng, mdl] of order) {
      const tag = `${eng}:${mdl}`;
      if (seen.has(tag)) continue;
      seen.add(tag);
      try {
        if (eng === 'groq' && st.groqKey) {
          const fd = new FormData();
          fd.append('file', audioBlob, `voice.${ext}`); fd.append('model', mdl); fd.append('response_format', 'json');
          if (hintText) fd.append('prompt', String(hintText).slice(0, 200));
          const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${st.groqKey}` }, body: fd });
          if (!r.ok) throw new Error(`Groq Whisper HTTP ${r.status}`);
          return String((await r.json())?.text || '').trim();
        }
        if (eng === 'openai' && st.openaiKey) {
          const base = getProviderBaseUrl('openai').replace(/\/chat\/completions$/, '');
          const fd = new FormData();
          fd.append('file', audioBlob, `voice.${ext}`); fd.append('model', mdl);
          if (hintText) fd.append('prompt', String(hintText).slice(0, 200));
          const r = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${st.openaiKey}` }, body: fd });
          if (!r.ok) throw new Error(`OpenAI STT HTTP ${r.status}`);
          return String((await r.json())?.text || '').trim();
        }
        if (eng === 'deepgram' && st.deepgramKey) {
          const r = await fetch(`https://api.deepgram.com/v1/listen?model=${encodeURIComponent(mdl)}&detect_language=true&punctuate=true&smart_format=true`, {
            method: 'POST', headers: { Authorization: `Token ${st.deepgramKey}`, 'Content-Type': mime || 'audio/webm' }, body: audioBlob,
          });
          if (!r.ok) throw new Error(`Deepgram HTTP ${r.status}`);
          return String((await r.json())?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
        }
        if (eng === 'gemini' && st.apiKey && typeof blobToBase64 === 'function') {
          const b64 = await blobToBase64(audioBlob);
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': st.apiKey },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime || 'audio/webm', data: b64 } }, { text: '嚴格逐字轉錄音訊（中文用台灣繁體，英文保留原文），無清晰人聲回傳空字串。' }] }],
              generationConfig: { temperature: 0.0, thinkingConfig: { thinkingBudget: 0 } },
            }),
          });
          if (!r.ok) throw new Error(`Gemini STT HTTP ${r.status}`);
          return String((await r.json())?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '').trim();
        }
      } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error('目前所選供應商不支援直接聽音，請補填 Groq / OpenAI / Deepgram 或 Gemini 金鑰作為語音辨識引擎。');
  }

  async function callActiveAudioStream(audioBlob, mime, sysPrompt, userTxt, onDelta, disableThinking) {
    const st = _getState(), pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    if (pid === 'gemini' && getProviderApiKey('gemini') && typeof callGeminiStream === 'function' && typeof blobToBase64 === 'function') {
      const b64 = await blobToBase64(audioBlob), rawModel = getProviderModel('gemini'), baseUrl = getProviderBaseUrl('gemini');
      const effModel = rawModel.startsWith('gemini-transcribe') ? Catalog.resolveTierTargetModel('gemini', 'balanced', baseUrl) : rawModel;
      const runGemAudio = async (mdl) => {
        const prev = st.model; st.model = mdl;
        try { return await callGeminiStream([{ inlineData: { mimeType: mime, data: b64 } }, { text: userTxt }], sysPrompt, onDelta, Boolean(disableThinking)); }
        finally { st.model = prev; }
      };
      try {
        return await runGemAudio(effModel);
      } catch (err) {
        if (Catalog.isDeprecatedModelError(err?.status, `${err?.rawBody || ''} ${err?.message || ''}`)) {
          const nextModel = Catalog.resolveSuccessorModel('gemini', effModel, baseUrl);
          if (nextModel && nextModel !== effModel) {
            _persistHealedProviderModel('gemini', effModel, nextModel);
            try { return await runGemAudio(nextModel); } catch (err2) { if (st.autoFallbackGroq === false) throw err2; }
          } else if (st.autoFallbackGroq === false) throw err;
        } else if (st.autoFallbackGroq === false) throw err;
      }
    }
    const rawText = await transcribeAudioBestEffort(audioBlob, mime, '');
    if (!rawText) return '';
    return callActiveTextStream(`${userTxt}\n\n原始語音逐字：\n${rawText}`, sysPrompt, onDelta, { disableThinking });
  }

  async function fetchOnlineModelsForProvider(pid) {
    const meta = getProviderMeta(pid), key = getProviderApiKey(pid);
    const base = getProviderBaseUrl(pid).replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/messages$/, '');
    if (!key && !/127\.0\.0\.1|localhost|192\.168\.|10\./i.test(base)) throw new Error(`請先填入 ${meta.shortLabel} API Key`);
    const effPid = Catalog.inferEffectiveCatalogProvider(pid, base);

    let list = [];
    if (pid === 'gemini') {
      const url = base.endsWith('/models') ? `${base}?pageSize=200` : (base.includes('/v1') ? `${base}/models?pageSize=200` : `${base}/v1beta/models?pageSize=200`);
      const r = await fetch(url, { headers: { 'x-goog-api-key': key } });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      list = ((await r.json()).models || [])
        .filter((m) => {
          const id = String(m?.name || '').replace(/^models\//, '');
          return /^gemini-transcribe/i.test(id) || !Array.isArray(m?.supportedGenerationMethods) || !m.supportedGenerationMethods.length || m.supportedGenerationMethods.includes('generateContent');
        })
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(id => isChatCapableModelId('gemini', id));
    } else if (pid === 'claude') {
      const r = await fetch(`${base.replace(/\/v1$/, '')}/v1/models`, {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      list = ((await r.json()).data || []).map(m => String(m?.id || '')).filter(id => isChatCapableModelId('claude', id));
    } else {
      const r = await fetch(base.endsWith('/models') ? base : `${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      const j = await r.json();
      const rawItems = Array.isArray(j?.data) ? j.data : (Array.isArray(j?.models) ? j.models : []);
      list = rawItems
        .filter((m) => {
          if (effPid === 'groq' && m?.active === false) return false;
          if (effPid === 'openrouter' && Array.isArray(m?.architecture?.output_modalities) && !m.architecture.output_modalities.includes('text')) return false;
          return isChatCapableModelId(pid, String(m?.id || m?.name || ''));
        })
        .map(m => sanitizeModelId(m?.id || m?.name, ''))
        .filter(Boolean);
    }

    const sorted = Catalog.sortModelsNonSnapshotFirst(list).slice(0, 150);
    const cache = _loadDiscovered();
    cache[pid] = sorted;
    _saveDiscovered(cache);
    const st = _getState();
    if (st[meta.modelField] && !isChatCapableModelId(pid, st[meta.modelField])) st[meta.modelField] = meta.defaultModel;
    return sorted;
  }

  // ---------- Settings DOM Sync & Tier Capsule Bar ----------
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
    if (sttVal) { st.sttPreference = sttVal; if (sttVal.startsWith('groq:')) st.groqSttModel = sttVal.slice(5); }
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
      const msg = `已偵測到 ${list.length} 款 ${getProviderMeta(pid).shortLabel} 可用模型！`;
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
      await _callSingleProviderText(pid, 'Reply OK only.', 'Reply with OK only.', null, true);
      const msg = `連線成功：${getActiveProviderModelLabel()}（${Date.now() - t0} ms）`;
      if (stEl) { stEl.className = 'status ok'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'success');
    } catch (err) {
      const msg = `連線測試失敗：${err?.message || err}`;
      if (stEl) { stEl.className = 'status err'; stEl.textContent = msg; }
      if (typeof showToast === 'function') showToast(msg, 'error');
    }
  }

  if (typeof document !== 'undefined' && typeof state !== 'undefined' && document.getElementById('aiEngineSelect')) {
    try { populateWebProviderControls(); } catch {}
    Catalog.hydrateCachedModelsCatalog().catch(() => {});
    if (typeof setTimeout === 'function') setTimeout(() => { Catalog.refreshRemoteModelsCatalog().catch(() => {}); }, 1800);
  }

  return {
    ...Catalog,
    WEB_PROVIDERS, PROVIDER_ORDER, GROQ_STT_MODELS, STT_ENGINE_OPTIONS, ALL_KEY_FIELDS, ALL_KEY_STORAGE,
    sanitizeModelId, isChatCapableModelId, formatProviderApiError, stripReasoningThinkTags,
    getProviderMeta, getProviderBaseUrl, getProviderModelTier, setProviderModelTier, getProviderModel,
    getProviderApiKey, hasAnyConfiguredAiKey, getActiveProviderModelLabel, getMergedModelsForProvider,
    streamOpenAiCompatibleChat, streamClaudeMessages, callActiveTextStream, transcribeAudioBestEffort,
    callActiveAudioStream, fetchOnlineModelsForProvider, populateWebProviderControls,
    readExtraProviderInputsIntoState, onWebProviderChanged, onWebModelTierSelected,
    onWebModelFilterChanged, toggleWebModelSnapshots, onWebModelSelectChanged,
    applyCustomWebModel, refreshProviderModelsOnline, testActiveWebProvider,
  };
});
