// Typeless TW Web v3.1.2 — 4-Layer Evergreen AI Model Catalog, Ed25519 OTA Verifier, Anti-Rollback & Deprecation Self-Healing
(function (root, factory) {
  const sharedSpec = (typeof root !== 'undefined' && root && root.SHARED_SPEC)
    ? root.SHARED_SPEC
    : (typeof require === 'function' ? require('./shared-spec-data.js') : null);
  const api = factory(sharedSpec, root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) {
    root.WebModelCatalog = api;
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (SHARED_SPEC, root) {
  'use strict';

  const CATALOG_OTA_STORAGE_KEY = 'ttw_models_catalog_ota_v1';
  const MODEL_TIERS_STORAGE_KEY = 'ttw_model_tiers_v1';
  const OTA_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const VALID_MODEL_TIERS = ['fast', 'balanced', 'pro', 'audio_long', 'pinned'];
  const PROVIDER_ORDER = ['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek'];
  const PROVIDER_SIGN_ORDER = ['gemini', 'openai', 'claude', 'deepseek', 'groq', 'openrouter'];
  const TRACK_SIGN_ORDER = [
    'gemini_realtime_ws', 'gemini_medical_pro', 'gemini_medical_fast',
    'gemini_vision_ocr', 'gemini_audio_scoring', 'openai_vision_ocr',
    'openai_stt_chain', 'deepgram_stt_chain', 'groq_stt_chain',
  ];
  const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;
  const DATED_SNAPSHOT_RE = /(?:-20\d{2}-?\d{2}-?\d{2}|-\d{4}|-00\d|-preview-\d{2}-\d{2})$/i;
  const HEX64_RE = /^[0-9a-f]{64}$/;
  const HEX128_RE = /^[0-9a-f]{128}$/;
  const ED25519_SPKI_PREFIX = new Uint8Array([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]);
  const DEFAULT_NON_CHAT_RE = /(?:^|[-_/.:])(whisper|tts|orpheus|playai|guard|safeguard|prompt-guard|embed|embedding|embeddings|moderation|omni-moderation|dall-e|gpt-image|imagen|veo|sora|aqa|robotics|babbage|davinci|realtime|audio-preview|transcribe|computer-use|lyria|rerank)(?:$|[-_/.:0-9])/i;
  const DEPRECATED_PATTERNS = [
    'deprecated', 'decommissioned', 'has been shut down', 'has been retired', 'retired', 'sunset',
    'model_not_found', 'does not exist', 'not found for api version', 'no longer supported',
    'no longer available', 'is not supported for generatecontent', '所選模型已下架',
  ];

  const SUPPLEMENTAL_PROVIDER_MODELS = {
    gemini: [
      ['gemini-2.5-flash', 'Gemini 2.5 Flash（均衡高速）'],
      ['gemini-2.5-pro', 'Gemini 2.5 Pro（複雜改寫／醫療最精準）'],
      ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite（極速省額度）'],
    ],
    groq: [
      ['deepseek-r1-distill-llama-70b', 'DeepSeek R1 Distill 70B（深度推理）'],
      ['gemma2-9b-it', 'Gemma 2 9B（輕量穩定）'],
    ],
    openai: [],
    claude: [['claude-3-7-sonnet-latest', 'Claude 3.7 Sonnet Latest']],
    openrouter: [['google/gemini-2.5-pro-preview', 'Gemini 2.5 Pro Preview']],
    deepseek: [],
  };

  const STT_LABEL_MAP = {
    'whisper-large-v3-turbo': 'Groq Whisper v3 Turbo（極速）',
    'whisper-large-v3': 'Groq Whisper v3（高準確）',
    'gpt-4o-transcribe': 'OpenAI gpt-4o-transcribe（高準確）',
    'gpt-4o-mini-transcribe': 'OpenAI gpt-4o-mini-transcribe（極速）',
    'whisper-1': 'OpenAI Whisper-1',
    'nova-3': 'Deepgram Nova-3（最新毫秒串流）',
    'nova-2': 'Deepgram Nova-2（穩定串流）',
  };

  const WEB_PROVIDERS = {
    gemini: { id: 'gemini', label: 'Google Gemini（免費額度・原生音訊）', shortLabel: 'Gemini', keyField: 'apiKey', modelField: 'model', storageKey: 'ttw_model', inputId: 'apiKeyInput', defaultModel: 'gemini-flash-latest', defaultBaseUrl: 'https://generativelanguage.googleapis.com', nativeAudio: true, tierTargets: { fast: 'gemini-flash-lite-latest', balanced: 'gemini-flash-latest', pro: 'gemini-pro-latest', audio_long: 'gemini-transcribe-1' }, models: [] },
    groq: { id: 'groq', label: 'Groq（免費極速・Whisper + LLM）', shortLabel: 'Groq', keyField: 'groqKey', modelField: 'groqModel', storageKey: 'ttw_groq_model', inputId: 'webGroqKeyInput', defaultModel: 'llama-3.3-70b-versatile', defaultBaseUrl: 'https://api.groq.com/openai/v1', nativeAudio: false, tierTargets: { fast: 'llama-3.1-8b-instant', balanced: 'llama-3.3-70b-versatile', pro: 'qwen/qwen3-32b', audio_long: 'llama-3.3-70b-versatile' }, models: [] },
    openai: { id: 'openai', label: 'OpenAI（GPT-4o / 4.1）', shortLabel: 'OpenAI', keyField: 'openaiKey', modelField: 'openaiModel', storageKey: 'ttw_openai_model', baseUrlField: 'openaiBaseUrl', inputId: 'webOpenaiKeyInput', defaultModel: 'gpt-4o-mini', defaultBaseUrl: 'https://api.openai.com/v1', nativeAudio: false, tierTargets: { fast: 'gpt-4o-mini', balanced: 'gpt-4o-mini', pro: 'gpt-4.1', audio_long: 'gpt-4o-mini' }, models: [] },
    claude: { id: 'claude', label: 'Anthropic Claude（直連瀏覽器）', shortLabel: 'Claude', keyField: 'claudeKey', modelField: 'claudeModel', storageKey: 'ttw_claude_model', inputId: 'webClaudeKeyInput', defaultModel: 'claude-sonnet-4-5', defaultBaseUrl: 'https://api.anthropic.com', nativeAudio: false, tierTargets: { fast: 'claude-haiku-4-5', balanced: 'claude-sonnet-4-5', pro: 'claude-opus-4-1', audio_long: 'claude-sonnet-4-5' }, models: [] },
    openrouter: { id: 'openrouter', label: 'OpenRouter（跨廠免費／百款模型）', shortLabel: 'OpenRouter', keyField: 'openrouterKey', modelField: 'openrouterModel', storageKey: 'ttw_openrouter_model', inputId: 'webOpenrouterKeyInput', defaultModel: 'deepseek/deepseek-chat-v3-0324:free', defaultBaseUrl: 'https://openrouter.ai/api/v1', nativeAudio: false, tierTargets: { fast: 'deepseek/deepseek-chat-v3-0324:free', balanced: 'deepseek/deepseek-chat-v3-0324:free', pro: 'qwen/qwen3-235b-a22b', audio_long: 'deepseek/deepseek-chat-v3-0324:free' }, models: [] },
    deepseek: { id: 'deepseek', label: 'DeepSeek（V3 / R1）', shortLabel: 'DeepSeek', keyField: 'deepseekKey', modelField: 'deepseekModel', storageKey: 'ttw_deepseek_model', baseUrlField: 'deepseekBaseUrl', inputId: 'webDeepseekKeyInput', defaultModel: 'deepseek-chat', defaultBaseUrl: 'https://api.deepseek.com/v1', nativeAudio: false, tierTargets: { fast: 'deepseek-chat', balanced: 'deepseek-chat', pro: 'deepseek-reasoner', audio_long: 'deepseek-chat' }, models: [] },
  };
  const GROQ_STT_MODELS = [];
  const STT_ENGINE_OPTIONS = [];

  const FALLBACK_BUILTIN_CATALOG = {
    schema_version: 1,
    catalog_seq: 1,
    providers: {},
    special_tracks: {
      openai_stt_chain: ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe', 'whisper-1'],
      deepgram_stt_chain: ['nova-3', 'nova-2'],
      groq_stt_chain: ['whisper-large-v3-turbo', 'whisper-large-v3'],
    },
    deprecation_map: [],
    endpoint_presets: [],
    non_chat_keywords: [],
  };

  let _activeCatalog = getBuiltinModelsCatalog();
  let _nonChatRe = DEFAULT_NON_CHAT_RE;
  const _catalogListeners = [];
  const _noTemperatureModels = new Set();
  const _maxCompletionTokensModels = new Set();

  function _isPlainObj(v) { return Boolean(v && typeof v === 'object' && !Array.isArray(v)); }
  function _toIntOrZero(val) { const n = Number(val || 0); return Number.isFinite(n) ? Math.trunc(n) : 0; }
  function _getSpec() { return (root && root.SHARED_SPEC) || SHARED_SPEC || {}; }

  function getBuiltinModelsCatalog() {
    const spec = _getSpec();
    return _isPlainObj(spec.MODELS_CATALOG) ? spec.MODELS_CATALOG : FALLBACK_BUILTIN_CATALOG;
  }
  function getBuiltinPublicKeyHex() { return String(_getSpec().MANIFEST_ED25519_PUBLIC_KEY || '').trim().toLowerCase(); }
  function getActiveModelsCatalog() { return _activeCatalog || getBuiltinModelsCatalog(); }
  function getActiveNonChatRegExp() { return _nonChatRe; }
  function onModelsCatalogUpdated(listener) { if (typeof listener === 'function') _catalogListeners.push(listener); }

  function sanitizeModelId(raw, fallback = 'gemini-flash-latest') {
    const clean = String(raw || '').trim().replace(/^models\//, '');
    return MODEL_ID_RE.test(clean) ? clean : fallback;
  }

  function isDatedSnapshotModelId(modelId) {
    return DATED_SNAPSHOT_RE.test(String(modelId || '').trim());
  }

  function sortModelsNonSnapshotFirst(models) {
    const dedup = Array.from(new Set((Array.isArray(models) ? models : []).filter(id => MODEL_ID_RE.test(String(id || '')))));
    return dedup.sort((a, b) => {
      const sa = isDatedSnapshotModelId(a) ? 1 : 0, sb = isDatedSnapshotModelId(b) ? 1 : 0;
      return sa !== sb ? sa - sb : a.localeCompare(b);
    });
  }

  function getSpecialTrackModels(trackId, catalog = null) {
    const cat = catalog || getActiveModelsCatalog();
    const arr = cat?.special_tracks?.[trackId];
    if (Array.isArray(arr) && arr.length) return arr.map(x => String(x || '').trim()).filter(Boolean);
    const fb = getBuiltinModelsCatalog()?.special_tracks?.[trackId];
    return Array.isArray(fb) ? fb.map(x => String(x || '').trim()).filter(Boolean) : [];
  }

  function syncProvidersFromCatalog(catalog) {
    const cat = catalog || getActiveModelsCatalog();
    const kws = Array.isArray(cat.non_chat_keywords)
      ? cat.non_chat_keywords.map(k => String(k || '').trim().toLowerCase()).filter(Boolean)
      : [];
    _nonChatRe = kws.length
      ? new RegExp(`(?:^|[-_/.:])(${kws.map(k => k.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('|')})(?:$|[-_/.:0-9])`, 'i')
      : DEFAULT_NON_CHAT_RE;

    const provs = _isPlainObj(cat.providers) ? cat.providers : {};
    for (const pid of PROVIDER_ORDER) {
      const meta = WEB_PROVIDERS[pid];
      const pCat = _isPlainObj(provs[pid]) ? provs[pid] : {};
      if (pCat.default_model) meta.defaultModel = sanitizeModelId(pCat.default_model, meta.defaultModel);
      if (pCat.default_base_url) meta.defaultBaseUrl = String(pCat.default_base_url).trim();
      if (_isPlainObj(pCat.tier_targets)) meta.tierTargets = { ...meta.tierTargets, ...pCat.tier_targets };
      const nextModels = [], seen = new Set();
      const pushM = (id, lbl) => {
        const clean = sanitizeModelId(id, '');
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        nextModels.push([clean, String(lbl || clean)]);
      };
      if (Array.isArray(pCat.models)) pCat.models.forEach(m => { if (_isPlainObj(m)) pushM(m.id, m.label || m.id); });
      (SUPPLEMENTAL_PROVIDER_MODELS[pid] || []).forEach(([id, lbl]) => pushM(id, lbl));
      if (pid === 'gemini' && !seen.has('gemini-transcribe-1')) {
        pushM('gemini-transcribe-1', 'Gemini Transcribe 1（最新專用聽打・8 小時＋詞級時間戳）');
      }
      meta.models = nextModels;
    }

    const groqChain = getSpecialTrackModels('groq_stt_chain', cat);
    const openaiChain = getSpecialTrackModels('openai_stt_chain', cat);
    const dgChain = getSpecialTrackModels('deepgram_stt_chain', cat);
    const gemFast = WEB_PROVIDERS.gemini.tierTargets?.fast || 'gemini-flash-lite-latest';
    GROQ_STT_MODELS.splice(0, GROQ_STT_MODELS.length, ...groqChain.map(m => [m, STT_LABEL_MAP[m] || `Groq ${m}`]));
    const sttOpts = [
      ['auto', '自動最佳 STT（Groq → OpenAI → Deepgram → Gemini）'],
      ['local:tinyasr', '本機離線 75 語引擎 · 免金鑰零上傳'],
    ];
    groqChain.forEach(m => sttOpts.push([`groq:${m}`, STT_LABEL_MAP[m] || `Groq ${m}`]));
    openaiChain.forEach(m => sttOpts.push([`openai:${m}`, STT_LABEL_MAP[m] || `OpenAI ${m}`]));
    dgChain.forEach(m => sttOpts.push([`deepgram:${m}`, STT_LABEL_MAP[m] || `Deepgram ${m}`]));
    sttOpts.push([`gemini:${gemFast}`, 'Gemini Flash-Lite 聽打']);
    STT_ENGINE_OPTIONS.splice(0, STT_ENGINE_OPTIONS.length, ...sttOpts);

    const wsTrack = getSpecialTrackModels('gemini_realtime_ws', cat);
    if (wsTrack.length && typeof GEMINI_LIVE_MODELS !== 'undefined' && Array.isArray(GEMINI_LIVE_MODELS)) {
      GEMINI_LIVE_MODELS.splice(0, GEMINI_LIVE_MODELS.length, ...wsTrack);
    }
  }

  function _setActiveCatalog(nextCat) {
    if (!_isPlainObj(nextCat)) return;
    _activeCatalog = nextCat;
    syncProvidersFromCatalog(nextCat);
    for (const fn of _catalogListeners) { try { fn(nextCat); } catch {} }
  }
  syncProvidersFromCatalog(_activeCatalog);

  function _hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function buildModelsCatalogSigningString(doc) {
    const d = _isPlainObj(doc) ? doc : {};
    const lines = [
      'typeless-tw-models-catalog-v1',
      `schema_version=${_toIntOrZero(d.schema_version)}`,
      `catalog_seq=${_toIntOrZero(d.catalog_seq)}`,
    ];
    const providers = _isPlainObj(d.providers) ? d.providers : {};
    for (const pid of PROVIDER_SIGN_ORDER) {
      const p = _isPlainObj(providers[pid]) ? providers[pid] : {};
      const tt = _isPlainObj(p.tier_targets) ? p.tier_targets : {};
      lines.push(`provider.${pid}.tiers=${String(tt.fast || '').trim()}|${String(tt.balanced || '').trim()}|${String(tt.pro || '').trim()}|${String(tt.audio_long || '').trim()}`);
      const mParts = [];
      if (Array.isArray(p.models)) {
        for (const m of p.models) {
          if (_isPlainObj(m)) mParts.push(`${String(m.id || '').trim()}@${String(m.tier || '').trim()}@${m.audio ? 1 : 0}`);
        }
      }
      lines.push(`provider.${pid}.models=${mParts.join(';')}`);
    }
    const tracks = _isPlainObj(d.special_tracks) ? d.special_tracks : {};
    for (const tid of TRACK_SIGN_ORDER) {
      const arr = Array.isArray(tracks[tid]) ? tracks[tid].map(x => String(x ?? '').trim()) : [];
      lines.push(`track.${tid}=${arr.join(',')}`);
    }
    if (Array.isArray(d.deprecation_map)) {
      d.deprecation_map.forEach((item, idx) => {
        if (_isPlainObj(item)) lines.push(`deprecate.${idx}=${String(item.pattern || '').trim()}=>${String(item.replacement || '').trim()}`);
      });
    }
    if (Array.isArray(d.endpoint_presets)) {
      d.endpoint_presets.forEach((ep, idx) => {
        if (_isPlainObj(ep)) lines.push(`preset.${idx}=${String(ep.id || '').trim()}|${String(ep.base_url || '').trim()}|${String(ep.default_model || '').trim()}`);
      });
    }
    const kws = Array.isArray(d.non_chat_keywords) ? d.non_chat_keywords.map(k => String(k ?? '').trim().toLowerCase()) : [];
    lines.push(`denylist=${kws.join(',')}`);
    return lines.join('\n');
  }

  function buildModelsCatalogSigningPayload(doc) {
    return new TextEncoder().encode(buildModelsCatalogSigningString(doc));
  }

  async function _importEd25519PublicKey(subtle, pubBytes) {
    try {
      return await subtle.importKey('raw', pubBytes, { name: 'Ed25519' }, false, ['verify']);
    } catch {
      const spki = new Uint8Array(ED25519_SPKI_PREFIX.length + pubBytes.length);
      spki.set(ED25519_SPKI_PREFIX, 0);
      spki.set(pubBytes, ED25519_SPKI_PREFIX.length);
      return subtle.importKey('spki', spki, { name: 'Ed25519' }, false, ['verify']);
    }
  }

  const ALLOWED_AI_HOSTS = new Set([
    'generativelanguage.googleapis.com', 'api.openai.com', 'api.anthropic.com',
    'api.deepseek.com', 'api.groq.com', 'openrouter.ai', 'api.together.xyz',
    'api.fireworks.ai', 'api.mistral.ai', 'api.x.ai', 'dashscope.aliyuncs.com', 'api.deepgram.com',
  ]);
  function getTrustedCatalogPublicKeys(explicitKeyHex) {
    if (explicitKeyHex !== undefined && explicitKeyHex !== null && String(explicitKeyHex).trim() !== '') {
      const k = String(explicitKeyHex).trim().toLowerCase();
      return HEX64_RE.test(k) ? [k] : [];
    }
    const spec = _getSpec();
    const rev = new Set((Array.isArray(spec.REVOKED_BOT_ED25519_PUBLIC_KEYS) ? spec.REVOKED_BOT_ED25519_PUBLIC_KEYS : []).map(x => String(x || '').trim().toLowerCase()));
    const out = [];
    const add = (raw) => { const k = String(raw || '').trim().toLowerCase(); if (HEX64_RE.test(k) && !out.includes(k)) out.push(k); };
    add(spec.MANIFEST_ED25519_PUBLIC_KEY);
    add(spec.ROOT_RECOVERY_ED25519_PUBLIC_KEY);
    (Array.isArray(spec.CATALOG_BOT_ED25519_PUBLIC_KEYS) ? spec.CATALOG_BOT_ED25519_PUBLIC_KEYS : []).forEach(k => {
      const norm = String(k || '').trim().toLowerCase();
      if (norm && !rev.has(norm)) add(norm);
    });
    return out;
  }
  function isAllowedAiProviderUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return false;
    try {
      const u = new URL(clean);
      const h = (u.hostname || '').toLowerCase();
      if ((h === 'localhost' || h === '127.0.0.1' || h === '::1') && (u.protocol === 'http:' || u.protocol === 'https:')) return true;
      return u.protocol === 'https:' && ALLOWED_AI_HOSTS.has(h);
    } catch { return false; }
  }
  async function verifyModelsCatalogSignature(doc, publicKeyHex) {
    const sigNorm = String(_isPlainObj(doc) ? (doc.signature_ed25519 || '') : '').trim().toLowerCase();
    if (!HEX128_RE.test(sigNorm)) return false;
    const subtle = (root && root.crypto && root.crypto.subtle) || (typeof crypto !== 'undefined' && crypto && crypto.subtle);
    if (!subtle || typeof subtle.verify !== 'function') return false;
    const payload = buildModelsCatalogSigningPayload(doc), sigBytes = _hexToBytes(sigNorm);
    for (const pubNorm of getTrustedCatalogPublicKeys(publicKeyHex)) {
      try {
        const key = await _importEd25519PublicKey(subtle, _hexToBytes(pubNorm));
        if (await subtle.verify({ name: 'Ed25519' }, key, sigBytes, payload)) return true;
      } catch {}
    }
    return false;
  }

  function _readOtaCacheWrapper() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      const obj = JSON.parse(localStorage.getItem(CATALOG_OTA_STORAGE_KEY) || 'null');
      return _isPlainObj(obj) ? obj : null;
    } catch { return null; }
  }

  function _writeOtaCacheWrapper(wrapper) {
    try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(CATALOG_OTA_STORAGE_KEY, JSON.stringify(wrapper)); } catch {}
  }

  function getCachedCatalogSeq() {
    const w = _readOtaCacheWrapper();
    return _isPlainObj(w?.catalog) ? _toIntOrZero(w.catalog.catalog_seq) : 0;
  }

  async function validateAndAcceptRemoteCatalog(remoteDoc, opts = {}) {
    if (!_isPlainObj(remoteDoc)) return null;
    const seq = _toIntOrZero(remoteDoc.catalog_seq);
    const builtinSeq = _toIntOrZero(getBuiltinModelsCatalog().catalog_seq);
    const cachedSeq = opts.cachedSeq !== undefined ? _toIntOrZero(opts.cachedSeq) : getCachedCatalogSeq();
    const minSeq = Math.max(builtinSeq, cachedSeq, _toIntOrZero(opts.minSeq));
    if (seq <= 0 || seq < minSeq) return null;
    if (!_isPlainObj(remoteDoc.providers) || !_isPlainObj(remoteDoc.providers.gemini) || !_isPlainObj(remoteDoc.providers.openai)) return null;
    for (const pObj of Object.values(remoteDoc.providers)) {
      if (_isPlainObj(pObj) && pObj.default_base_url && !isAllowedAiProviderUrl(pObj.default_base_url)) return null;
    }
    if (Array.isArray(remoteDoc.endpoint_presets)) {
      for (const ep of remoteDoc.endpoint_presets) {
        if (_isPlainObj(ep) && ep.base_url && !isAllowedAiProviderUrl(ep.base_url)) return null;
      }
    }
    if (!(await verifyModelsCatalogSignature(remoteDoc, opts.publicKeyHex))) return null;
    return JSON.parse(JSON.stringify(remoteDoc));
  }

  async function hydrateCachedModelsCatalog() {
    const w = _readOtaCacheWrapper();
    if (!_isPlainObj(w?.catalog)) return false;
    const accepted = await validateAndAcceptRemoteCatalog(w.catalog, { cachedSeq: 0 });
    if (accepted) { _setActiveCatalog(accepted); return true; }
    return false;
  }

  async function refreshRemoteModelsCatalog(opts = {}) {
    const now = Number(opts.nowMs || Date.now());
    const force = Boolean(opts.force);
    const w = _readOtaCacheWrapper();
    let currentSeq = _toIntOrZero(getBuiltinModelsCatalog().catalog_seq);

    if (_isPlainObj(w?.catalog)) {
      const localAccepted = await validateAndAcceptRemoteCatalog(w.catalog, { cachedSeq: 0, publicKeyHex: opts.publicKeyHex });
      if (localAccepted) {
        currentSeq = Math.max(currentSeq, _toIntOrZero(localAccepted.catalog_seq));
        if (_toIntOrZero(_activeCatalog?.catalog_seq) < currentSeq) _setActiveCatalog(localAccepted);
      }
      if (!force && Number(w.checked_at || 0) > 0 && (now - Number(w.checked_at)) < OTA_REFRESH_INTERVAL_MS) {
        return { updated: false, reason: 'throttled', catalog: getActiveModelsCatalog() };
      }
    } else if (!force && _isPlainObj(w) && Number(w.checked_at || 0) > 0 && (now - Number(w.checked_at)) < OTA_REFRESH_INTERVAL_MS) {
      return { updated: false, reason: 'throttled', catalog: getActiveModelsCatalog() };
    }

    const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) return { updated: false, reason: 'no_fetch', catalog: getActiveModelsCatalog() };

    const builtin = getBuiltinModelsCatalog();
    const candidates = Array.isArray(opts.urls) && opts.urls.length
      ? opts.urls
      : [
          ...(typeof location !== 'undefined' && /^https?:$/i.test(location?.protocol || '') ? ['./data/models_catalog.json'] : []),
          String(builtin.catalog_url || '').trim(),
          String(builtin.catalog_raw_url || '').trim(),
        ].filter(u => u && (u.startsWith('./') || u.startsWith('https://')));

    for (const url of candidates) {
      try {
        const resp = await fetchFn(url, { cache: 'no-cache' });
        if (!resp || !resp.ok) continue;
        const accepted = await validateAndAcceptRemoteCatalog(await resp.json(), { minSeq: currentSeq, cachedSeq: currentSeq, publicKeyHex: opts.publicKeyHex });
        if (!accepted) continue;
        const prevSeq = _toIntOrZero(_activeCatalog?.catalog_seq);
        _setActiveCatalog(accepted);
        _writeOtaCacheWrapper({ checked_at: now, catalog: accepted });
        return { updated: _toIntOrZero(accepted.catalog_seq) >= prevSeq, catalog: accepted };
      } catch {}
    }
    return { updated: false, reason: 'unreachable_or_rejected', catalog: getActiveModelsCatalog() };
  }

  function inferEffectiveCatalogProvider(provider, baseUrl = '') {
    const pid = String(provider || 'gemini').trim().toLowerCase();
    const low = String(baseUrl || '').trim().toLowerCase();
    if (pid === 'openai') {
      if (low.includes('api.groq.com')) return 'groq';
      if (low.includes('openrouter.ai')) return 'openrouter';
    }
    return pid;
  }

  function resolveTierTargetModel(provider, tier, baseUrl = '', catalog = null) {
    const cat = catalog || getActiveModelsCatalog();
    const effPid = inferEffectiveCatalogProvider(provider, baseUrl);
    const provs = _isPlainObj(cat.providers) ? cat.providers : {};
    const pObj = _isPlainObj(provs[effPid]) ? provs[effPid] : (_isPlainObj(provs[provider]) ? provs[provider] : {});
    const tt = _isPlainObj(pObj.tier_targets) ? pObj.tier_targets : {};
    return sanitizeModelId(tt[tier], '') || sanitizeModelId(pObj.default_model, 'gemini-flash-latest');
  }

  function resolveEffectiveProviderModel(provider, storedModel, modelTier = 'pinned', baseUrl = '', catalog = null) {
    const tierNorm = String(modelTier || 'pinned').trim().toLowerCase();
    if (tierNorm === 'fast' || tierNorm === 'balanced' || tierNorm === 'pro' || (tierNorm === 'audio_long' && provider === 'gemini')) {
      return resolveTierTargetModel(provider, tierNorm, baseUrl, catalog);
    }
    return sanitizeModelId(storedModel, '') || resolveTierTargetModel(provider, 'balanced', baseUrl, catalog);
  }

  function isDeprecatedModelError(status, rawErrorText) {
    const code = Number(status || 0);
    if (code === 401 || code === 402 || code === 403 || code === 429 || code >= 500) return false;
    if (code !== 404 && code !== 400) return false;
    const low = String(rawErrorText || '').toLowerCase();
    if (/invalid_api_key|incorrect api key|api key not valid|authentication_error|insufficient_quota|insufficient_balance|credit balance|rate_limit|rate limit|requires terms acceptance/.test(low)) return false;
    if (/\btemperature\b|\bmax_tokens\b|\bmax_completion_tokens\b|\bthinkingbudget\b|\bthinking_config\b/.test(low)
      && !/model_not_found|decommissioned|deprecated|does not exist/.test(low)) return false;
    if (code === 404) return /model|models\/|not found|does not exist|no longer available|deprecated|decommissioned|retired|sunset|所選模型已下架/.test(low);
    return DEPRECATED_PATTERNS.some(p => low.includes(p));
  }

  function resolveSuccessorModel(provider, failedModel, baseUrl = '', catalog = null) {
    const cat = catalog || getActiveModelsCatalog();
    const cleanFailed = sanitizeModelId(failedModel, '');
    if (provider === 'gemini' && /^gemini-transcribe/i.test(cleanFailed)) return cleanFailed;
    const effPid = inferEffectiveCatalogProvider(provider, baseUrl);
    if (effPid !== 'openrouter' && Array.isArray(cat.deprecation_map)) {
      for (const rule of cat.deprecation_map) {
        if (!_isPlainObj(rule)) continue;
        const pat = String(rule.pattern || '').trim();
        const rep = sanitizeModelId(rule.replacement, '');
        if (!pat || !rep || rep === cleanFailed) continue;
        const re = new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
        if (re.test(cleanFailed)) return rep;
      }
    }
    const balanced = resolveTierTargetModel(provider, 'balanced', baseUrl, cat);
    if (balanced && balanced !== cleanFailed) return balanced;
    const provModels = cat?.providers?.[effPid]?.models || cat?.providers?.[provider]?.models || [];
    for (const m of provModels) {
      const mid = sanitizeModelId(m?.id, '');
      if (mid && mid !== cleanFailed) return mid;
    }
    return cleanFailed;
  }

  function adaptOpenAiPayloadForReasoning(modelId, basePayload) {
    const key = sanitizeModelId(modelId, '').toLowerCase();
    const out = { ...basePayload };
    if (key && _noTemperatureModels.has(key)) delete out.temperature;
    if (key && _maxCompletionTokensModels.has(key) && 'max_tokens' in out) {
      out.max_completion_tokens = out.max_tokens;
      delete out.max_tokens;
    }
    return out;
  }

  function adaptOpenAiPayloadOn400(modelId, sentPayload, rawErrorText) {
    const low = String(rawErrorText || '').toLowerCase();
    const key = sanitizeModelId(modelId, '').toLowerCase();
    const next = { ...sentPayload };
    let changed = false;
    if ('temperature' in next && low.includes('temperature') && /unsupported|not supported|only the default|invalid|does not support/.test(low)) {
      if (key) _noTemperatureModels.add(key);
      delete next.temperature;
      changed = true;
    }
    if ('max_tokens' in next && (low.includes('max_completion_tokens') || (low.includes('max_tokens') && /unsupported|not supported/.test(low)))) {
      if (key) _maxCompletionTokensModels.add(key);
      next.max_completion_tokens = next.max_tokens;
      delete next.max_tokens;
      changed = true;
    }
    return changed ? next : null;
  }

  function hasNoTemperatureModelCached(modelId) { return _noTemperatureModels.has(sanitizeModelId(modelId, '').toLowerCase()); }
  function clearModelCapabilityCache() { _noTemperatureModels.clear(); _maxCompletionTokensModels.clear(); }

  return {
    CATALOG_OTA_STORAGE_KEY, MODEL_TIERS_STORAGE_KEY, OTA_REFRESH_INTERVAL_MS,
    VALID_MODEL_TIERS, PROVIDER_ORDER, PROVIDER_SIGN_ORDER, TRACK_SIGN_ORDER,
    WEB_PROVIDERS, GROQ_STT_MODELS, STT_ENGINE_OPTIONS,
    getBuiltinModelsCatalog, getBuiltinPublicKeyHex, getActiveModelsCatalog, getActiveNonChatRegExp,
    onModelsCatalogUpdated, syncProvidersFromCatalog, sanitizeModelId,
    isDatedSnapshotModelId, sortModelsNonSnapshotFirst, buildModelsCatalogSigningString,
    buildModelsCatalogSigningPayload, verifyModelsCatalogSignature, validateAndAcceptRemoteCatalog,
    getTrustedCatalogPublicKeys, isAllowedAiProviderUrl,
    hydrateCachedModelsCatalog, refreshRemoteModelsCatalog, inferEffectiveCatalogProvider,
    resolveTierTargetModel, resolveEffectiveProviderModel, getSpecialTrackModels,
    isDeprecatedModelError, resolveSuccessorModel, adaptOpenAiPayloadForReasoning,
    adaptOpenAiPayloadOn400, hasNoTemperatureModelCached, clearModelCapabilityCache,
  };
});
