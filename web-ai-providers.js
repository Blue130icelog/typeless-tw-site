// Typeless TW Web v3.1.1 — Multi-Provider AI Router, Online Model Discovery & Reasoning Tag Stripper
// Zero relay server: direct browser HTTPS to Gemini, Groq, OpenAI, Claude, OpenRouter & DeepSeek
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const DISCOVERED_KEY = 'ttw_discovered_models_v1';
  const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;
  const NON_CHAT_MODEL_RE = /(?:^|[-_/.:])(whisper|tts|orpheus|playai|guard|safeguard|prompt-guard|embed|embedding|embeddings|moderation|omni-moderation|dall-e|gpt-image|imagen|veo|sora|aqa|robotics|babbage|davinci|realtime|audio-preview|transcribe|computer-use|lyria)(?:$|[-_/.:0-9])/i;

  function isChatCapableModelId(pid, id) {
    const clean = sanitizeModelId(id, '');
    if (!clean) return false;
    const meta = getProviderMeta(pid);
    if (meta.models.some(([mid]) => mid === clean)) return true;
    if (NON_CHAT_MODEL_RE.test(clean) || /^gpt-3\.5-turbo-instruct/i.test(clean)) return false;
    if (pid === 'openai' && getProviderBaseUrl('openai').includes('api.openai.com')) {
      return /^(gpt-|o[1-9]|chatgpt-)/i.test(clean);
    }
    return true;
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
    if (/decommissioned|deprecated|model_not_found|does not exist|not a chat model|does not support chat|model_not_supported/i.test(cleanMsg)) {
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

  const WEB_PROVIDERS = {
    gemini: {
      id: 'gemini',
      label: 'Google Gemini（免費額度・原生音訊）',
      shortLabel: 'Gemini',
      keyField: 'apiKey',
      modelField: 'model',
      inputId: 'apiKeyInput',
      defaultModel: 'gemini-flash-latest',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com',
      nativeAudio: true,
      models: [
        ['gemini-flash-latest', 'Gemini Flash Latest（推薦：自動最新穩定版）'],
        ['gemini-3.8-flash', 'Gemini 3.8 Flash（Google 最新主力）'],
        ['gemini-2.5-flash', 'Gemini 2.5 Flash（均衡高速）'],
        ['gemini-2.5-pro', 'Gemini 2.5 Pro（複雜改寫／醫療最精準）'],
        ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite（極速省額度）'],
        ['gemini-transcribe-1', 'Gemini Transcribe 1（專用聽打）'],
        ['gemini-flash-lite-latest', 'Gemini Flash-Lite Latest（低延遲）'],
        ['gemini-pro-latest', 'Gemini Pro Latest（高階旗艦）'],
      ],
    },
    groq: {
      id: 'groq',
      label: 'Groq（免費極速・Whisper + LLM）',
      shortLabel: 'Groq',
      keyField: 'groqKey',
      modelField: 'groqModel',
      inputId: 'webGroqKeyInput',
      defaultModel: 'llama-3.3-70b-versatile',
      defaultBaseUrl: 'https://api.groq.com/openai/v1',
      nativeAudio: false,
      models: [
        ['llama-3.3-70b-versatile', 'Llama 3.3 70B（推薦：高速均衡）'],
        ['qwen/qwen3-32b', 'Qwen3 32B（繁中潤飾極佳）'],
        ['meta-llama/llama-4-scout-17b-16e-instruct', 'Llama 4 Scout 17B（新一代快速）'],
        ['deepseek-r1-distill-llama-70b', 'DeepSeek R1 Distill 70B（深度推理）'],
        ['llama-3.1-8b-instant', 'Llama 3.1 8B Instant（極速回應）'],
        ['gemma2-9b-it', 'Gemma 2 9B（輕量穩定）'],
      ],
    },
    openai: {
      id: 'openai',
      label: 'OpenAI（GPT-4o / 4.1）',
      shortLabel: 'OpenAI',
      keyField: 'openaiKey',
      modelField: 'openaiModel',
      baseUrlField: 'openaiBaseUrl',
      inputId: 'webOpenaiKeyInput',
      defaultModel: 'gpt-4o-mini',
      defaultBaseUrl: 'https://api.openai.com/v1',
      nativeAudio: false,
      models: [
        ['gpt-4o-mini', 'GPT-4o mini（推薦：極速高性價比）'],
        ['gpt-4.1-mini', 'GPT-4.1 mini（新一代精準快速）'],
        ['gpt-4.1', 'GPT-4.1（高階專業潤飾）'],
        ['gpt-4.1-nano', 'GPT-4.1 nano（超低延遲）'],
        ['gpt-4o', 'GPT-4o（全能旗艦）'],
      ],
    },
    claude: {
      id: 'claude',
      label: 'Anthropic Claude（直連瀏覽器）',
      shortLabel: 'Claude',
      keyField: 'claudeKey',
      modelField: 'claudeModel',
      inputId: 'webClaudeKeyInput',
      defaultModel: 'claude-sonnet-4-5',
      defaultBaseUrl: 'https://api.anthropic.com',
      nativeAudio: false,
      models: [
        ['claude-sonnet-4-5', 'Claude Sonnet 4.5（推薦：繁中文筆極佳）'],
        ['claude-haiku-4-5', 'Claude Haiku 4.5（極速低延遲）'],
        ['claude-opus-4-1', 'Claude Opus 4.1（最高品質寫作）'],
        ['claude-3-7-sonnet-latest', 'Claude 3.7 Sonnet Latest'],
      ],
    },
    openrouter: {
      id: 'openrouter',
      label: 'OpenRouter（跨廠免費／百款模型）',
      shortLabel: 'OpenRouter',
      keyField: 'openrouterKey',
      modelField: 'openrouterModel',
      inputId: 'webOpenrouterKeyInput',
      defaultModel: 'deepseek/deepseek-chat-v3-0324:free',
      defaultBaseUrl: 'https://openrouter.ai/api/v1',
      nativeAudio: false,
      models: [
        ['deepseek/deepseek-chat-v3-0324:free', 'DeepSeek V3 0324（免費・中文強）'],
        ['qwen/qwen3-235b-a22b', 'Qwen3 235B A22B（繁中旗艦）'],
        ['google/gemini-2.5-pro-preview', 'Gemini 2.5 Pro Preview'],
        ['anthropic/claude-sonnet-4', 'Claude Sonnet 4'],
        ['openai/gpt-4.1-mini', 'GPT-4.1 mini'],
      ],
    },
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek（V3 / R1）',
      shortLabel: 'DeepSeek',
      keyField: 'deepseekKey',
      modelField: 'deepseekModel',
      baseUrlField: 'deepseekBaseUrl',
      inputId: 'webDeepseekKeyInput',
      defaultModel: 'deepseek-chat',
      defaultBaseUrl: 'https://api.deepseek.com/v1',
      nativeAudio: false,
      models: [
        ['deepseek-chat', 'DeepSeek Chat / V3（推薦：快速中文強）'],
        ['deepseek-reasoner', 'DeepSeek Reasoner / R1（深度推理）'],
      ],
    },
  };

  const PROVIDER_ORDER = ['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek'];
  const GROQ_STT_MODELS = [
    ['whisper-large-v3-turbo', 'Groq Whisper v3 Turbo（極速）'],
    ['whisper-large-v3', 'Groq Whisper v3（高準確）'],
  ];
  const STT_ENGINE_OPTIONS = [
    ['auto', '自動最佳 STT（Groq → OpenAI → Deepgram → Gemini）'],
    ['groq:whisper-large-v3-turbo', 'Groq Whisper v3 Turbo（極速）'],
    ['groq:whisper-large-v3', 'Groq Whisper v3（高準確）'],
    ['openai:gpt-4o-mini-transcribe', 'OpenAI gpt-4o-mini-transcribe'],
    ['deepgram:nova-2', 'Deepgram Nova-2'],
    ['gemini:gemini-flash-lite-latest', 'Gemini Flash-Lite 聽打'],
  ];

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

  function sanitizeModelId(m, fallback = 'gemini-flash-latest') {
    const clean = String(m || '').trim().replace(/^models\//, '');
    return MODEL_ID_RE.test(clean) ? clean : fallback;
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
  function _saveDiscovered(obj) {
    try { localStorage.setItem(DISCOVERED_KEY, JSON.stringify(obj)); } catch {}
  }

  function _getState() {
    return (typeof state !== 'undefined' && state) ? state : {};
  }

  function getProviderMeta(pid) {
    return WEB_PROVIDERS[pid] || WEB_PROVIDERS.gemini;
  }

  function getProviderBaseUrl(pid) {
    const meta = getProviderMeta(pid);
    const st = _getState();
    const custom = meta.baseUrlField ? String(st[meta.baseUrlField] || '').trim() : '';
    return (custom || meta.defaultBaseUrl).replace(/\/+$/, '');
  }

  function getProviderModel(pid) {
    const meta = getProviderMeta(pid);
    const st = _getState();
    const clean = sanitizeModelId(st[meta.modelField], meta.defaultModel);
    if (!isChatCapableModelId(pid, clean)) {
      st[meta.modelField] = meta.defaultModel;
      return meta.defaultModel;
    }
    return clean;
  }

  function getProviderApiKey(pid) {
    const meta = getProviderMeta(pid);
    return String(_getState()[meta.keyField] || '').trim();
  }

  function hasAnyConfiguredAiKey(stObj) {
    const st = stObj || _getState();
    return ALL_KEY_FIELDS.some(f => Boolean(String(st[f] || '').trim()));
  }

  function getActiveProviderModelLabel() {
    const st = _getState();
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    return `${pid}:${getProviderModel(pid)}`;
  }

  function getMergedModelsForProvider(pid) {
    const meta = getProviderMeta(pid);
    const out = [], seen = new Set();
    const add = (id, label) => {
      const clean = sanitizeModelId(id, '');
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push([clean, label || clean]);
    };
    meta.models.forEach(([id, lbl]) => add(id, lbl));
    const disc = _loadDiscovered()[pid];
    if (Array.isArray(disc)) {
      disc.forEach((m) => { if (isChatCapableModelId(pid, m)) add(m, `${m}（線上偵測）`); });
    }
    const curModel = getProviderModel(pid);
    if (curModel && !seen.has(curModel)) add(curModel, `${curModel}（自訂）`);
    return out;
  }

  function _normalizeOpenAiEndpoint(baseUrl) {
    const b = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (b.endsWith('/chat/completions')) return b;
    return `${b}/chat/completions`;
  }

  async function _readSseStream(resp, extractDelta, onDelta) {
    const ct = String(resp.headers?.get?.('content-type') || '').toLowerCase();
    if (!resp.body || typeof resp.body.getReader !== 'function' || (!ct.includes('event-stream') && ct.includes('json'))) {
      const json = await resp.json();
      const text = extractDelta(json, true) || '';
      const cleaned = _cleanFinal(text);
      if (cleaned && onDelta) onDelta(cleaned);
      return cleaned;
    }
    const reader = resp.body.getReader();
    const dec = new TextDecoder('utf-8');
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
          const obj = JSON.parse(raw);
          const delta = extractDelta(obj, false);
          if (delta) {
            full += delta;
            if (onDelta) onDelta(_cleanNorm(full));
          }
        } catch {}
      }
    }
    return _cleanFinal(full);
  }

  async function streamOpenAiCompatibleChat({ baseUrl, apiKey, model, systemPrompt, userText, onDelta, extraHeaders, label }) {
    if (!apiKey) throw new Error(`尚未設定 ${label || 'API'} Key`);
    const url = _normalizeOpenAiEndpoint(baseUrl);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`, ...(extraHeaders || {}) };
    let resp;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0.2,
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: userText },
          ],
        }),
      });
    } catch (netErr) {
      const hint = String(baseUrl).includes('deepseek')
        ? '（若官方 DeepSeek 端點受瀏覽器 CORS 限制，建議改用 OpenRouter 或相容代理端點）'
        : '';
      const err = new Error(`${label || 'AI'} 連線失敗：${netErr?.message || netErr}${hint}`);
      err.status = 0;
      throw err;
    }
    if (!resp.ok) {
      const err = new Error(formatProviderApiError(label || 'AI', resp.status, await resp.text().catch(() => '')));
      err.status = resp.status;
      throw err;
    }
    return _readSseStream(
      resp,
      (obj, whole) => whole
        ? (obj?.choices?.[0]?.message?.content || '')
        : (obj?.choices?.[0]?.delta?.content || ''),
      onDelta,
    );
  }

  async function streamClaudeMessages({ baseUrl, apiKey, model, systemPrompt, userText, onDelta }) {
    if (!apiKey) throw new Error('尚未設定 Anthropic Claude API Key');
    const cleanBase = String(baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '').replace(/\/v1\/messages$/, '').replace(/\/v1$/, '');
    const resp = await fetch(`${cleanBase}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        stream: true,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: [{ role: 'user', content: userText }],
      }),
    });
    if (!resp.ok) {
      const err = new Error(formatProviderApiError('Claude', resp.status, await resp.text().catch(() => '')));
      err.status = resp.status;
      throw err;
    }
    return _readSseStream(
      resp,
      (obj, whole) => {
        if (whole) return (obj?.content || []).map(p => p?.text || '').join('');
        return (obj?.type === 'content_block_delta' && obj?.delta?.text) ? obj.delta.text : '';
      },
      onDelta,
    );
  }

  async function _callSingleProviderText(pid, userText, systemPrompt, onDelta, disableThinking) {
    const meta = getProviderMeta(pid);
    const key = getProviderApiKey(pid);
    const model = getProviderModel(pid);
    const baseUrl = getProviderBaseUrl(pid);
    if (!key) { const e = new Error(`尚未設定 ${meta.shortLabel} API Key`); e.status = 401; throw e; }

    if (pid === 'gemini') {
      if (typeof callGeminiStream !== 'function') throw new Error('Gemini 引擎尚未載入');
      const prevModel = _getState().model;
      const effModel = model.startsWith('gemini-transcribe') ? 'gemini-flash-latest' : model;
      _getState().model = effModel;
      try {
        return await callGeminiStream([{ text: userText }], systemPrompt, onDelta, Boolean(disableThinking));
      } finally {
        _getState().model = prevModel;
      }
    }
    if (pid === 'claude') {
      return streamClaudeMessages({ baseUrl, apiKey: key, model, systemPrompt, userText, onDelta });
    }
    const extraHeaders = pid === 'openrouter'
      ? { 'HTTP-Referer': (typeof location !== 'undefined' ? location.origin : 'https://typeless-tw.local'), 'X-Title': 'Typeless TW Web' }
      : undefined;
    return streamOpenAiCompatibleChat({ baseUrl, apiKey: key, model, systemPrompt, userText, onDelta, extraHeaders, label: meta.shortLabel });
  }

  async function callActiveTextStream(userText, systemPrompt, onDelta, opts = {}) {
    const st = _getState();
    const primary = WEB_PROVIDERS[opts.provider] ? opts.provider : (WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini');
    const allowFallback = opts.allowFallback !== undefined ? Boolean(opts.allowFallback) : (st.autoFallbackGroq !== false);
    const candidates = [primary];
    if (allowFallback) {
      for (const pid of PROVIDER_ORDER) {
        if (pid !== primary && getProviderApiKey(pid)) candidates.push(pid);
      }
    }
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const pid = candidates[i];
      if (!getProviderApiKey(pid) && i > 0) continue;
      try {
        if (i > 0 && typeof showToast === 'function') {
          showToast(`${getProviderMeta(primary).shortLabel} 暫時無法使用，自動切換 ${getProviderMeta(pid).shortLabel} 備援...`, 'warn');
        }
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
    const st = _getState();
    const pref = String(st.sttPreference || 'auto');
    const ext = String(mime || '').includes('wav') ? 'wav' : (String(mime || '').includes('mp4') ? 'm4a' : 'webm');
    const order = [];
    if (pref.startsWith('groq:')) order.push(['groq', pref.slice(5)]);
    else if (pref.startsWith('openai:')) order.push(['openai', pref.slice(7)]);
    else if (pref.startsWith('deepgram:')) order.push(['deepgram', pref.slice(9)]);
    else if (pref.startsWith('gemini:')) order.push(['gemini', pref.slice(7)]);
    if (st.groqKey) order.push(['groq', st.groqSttModel || 'whisper-large-v3-turbo']);
    if (st.openaiKey) order.push(['openai', 'gpt-4o-mini-transcribe'], ['openai', 'whisper-1']);
    if (st.deepgramKey) order.push(['deepgram', 'nova-2']);
    if (st.apiKey) order.push(['gemini', 'gemini-flash-lite-latest']);

    const seen = new Set();
    let lastErr = null;
    for (const [eng, mdl] of order) {
      const tag = `${eng}:${mdl}`;
      if (seen.has(tag)) continue;
      seen.add(tag);
      try {
        if (eng === 'groq' && st.groqKey) {
          const fd = new FormData();
          fd.append('file', audioBlob, `voice.${ext}`);
          fd.append('model', mdl);
          fd.append('response_format', 'json');
          if (hintText) fd.append('prompt', String(hintText).slice(0, 200));
          const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${st.groqKey}` }, body: fd });
          if (!r.ok) throw new Error(`Groq Whisper HTTP ${r.status}`);
          return String((await r.json())?.text || '').trim();
        }
        if (eng === 'openai' && st.openaiKey) {
          const base = getProviderBaseUrl('openai').replace(/\/chat\/completions$/, '');
          const fd = new FormData();
          fd.append('file', audioBlob, `voice.${ext}`);
          fd.append('model', mdl);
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
          const j = await r.json();
          return String(j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
        }
        if (eng === 'gemini' && st.apiKey && typeof blobToBase64 === 'function') {
          const b64 = await blobToBase64(audioBlob);
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`;
          const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': st.apiKey },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime || 'audio/webm', data: b64 } }, { text: '嚴格逐字轉錄音訊（中文用台灣繁體，英文保留原文），無清晰人聲回傳空字串。' }] }],
              generationConfig: { temperature: 0.0, thinkingConfig: { thinkingBudget: 0 } },
            }),
          });
          if (!r.ok) throw new Error(`Gemini STT HTTP ${r.status}`);
          const j = await r.json();
          return String(j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '').trim();
        }
      } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error('目前所選供應商不支援直接聽音，請補填 Groq / OpenAI / Deepgram 或 Gemini 金鑰作為語音辨識引擎。');
  }

  async function callActiveAudioStream(audioBlob, mime, sysPrompt, userTxt, onDelta, disableThinking) {
    const st = _getState();
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    if (pid === 'gemini' && getProviderApiKey('gemini') && typeof callGeminiStream === 'function' && typeof blobToBase64 === 'function') {
      try {
        const b64 = await blobToBase64(audioBlob);
        const rawModel = getProviderModel('gemini');
        const prev = st.model;
        st.model = rawModel.startsWith('gemini-transcribe') ? 'gemini-flash-latest' : rawModel;
        try {
          return await callGeminiStream([{ inlineData: { mimeType: mime, data: b64 } }, { text: userTxt }], sysPrompt, onDelta, Boolean(disableThinking));
        } finally {
          st.model = prev;
        }
      } catch (err) {
        if (st.autoFallbackGroq === false) throw err;
      }
    }
    const rawText = await transcribeAudioBestEffort(audioBlob, mime, '');
    if (!rawText) return '';
    return callActiveTextStream(`${userTxt}\n\n原始語音逐字：\n${rawText}`, sysPrompt, onDelta, { disableThinking });
  }

  async function fetchOnlineModelsForProvider(pid) {
    const meta = getProviderMeta(pid);
    const key = getProviderApiKey(pid);
    const base = getProviderBaseUrl(pid).replace(/\/chat\/completions$/, '');
    if (!key) throw new Error(`請先填入 ${meta.shortLabel} API Key`);

    let list = [];
    if (pid === 'gemini') {
      const r = await fetch(`${base}/v1beta/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      const j = await r.json();
      list = (j.models || [])
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(id => isChatCapableModelId('gemini', id));
    } else if (pid === 'claude') {
      const r = await fetch(`${base.replace(/\/v1$/, '')}/v1/models`, {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      const j = await r.json();
      list = (j.data || []).map(m => String(m.id || '')).filter(id => isChatCapableModelId('claude', id));
    } else {
      const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error(formatProviderApiError(meta.shortLabel, r.status, await r.text().catch(() => '')));
      const j = await r.json();
      list = (j.data || [])
        .filter(m => {
          if (pid === 'groq' && m?.active === false) return false;
          if (pid === 'openrouter' && Array.isArray(m?.architecture?.output_modalities) && !m.architecture.output_modalities.includes('text')) return false;
          return isChatCapableModelId(pid, String(m?.id || ''));
        })
        .map(m => String(m.id || ''));
    }
    const clean = Array.from(new Set(list.filter(id => MODEL_ID_RE.test(id)))).slice(0, 120);
    const cache = _loadDiscovered();
    cache[pid] = clean;
    _saveDiscovered(cache);
    const st = _getState();
    if (st[meta.modelField] && !isChatCapableModelId(pid, st[meta.modelField])) st[meta.modelField] = meta.defaultModel;
    return clean;
  }

  // ---------- Settings DOM Sync Helpers ----------
  function populateWebProviderControls() {
    const st = _getState();
    const engSel = document.getElementById('aiEngineSelect');
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    if (engSel) {
      if (!engSel.options?.length || engSel.options.length !== PROVIDER_ORDER.length) {
        engSel.innerHTML = PROVIDER_ORDER.map(id => `<option value="${id}">${WEB_PROVIDERS[id].label}</option>`).join('');
      }
      engSel.value = pid;
    }
    const mdlSel = document.getElementById('modelSelect');
    if (mdlSel) {
      const models = getMergedModelsForProvider(pid);
      mdlSel.innerHTML = models.map(([id, lbl]) => `<option value="${id}">${lbl}</option>`).join('');
      mdlSel.value = getProviderModel(pid);
    }
    const mdlLbl = document.getElementById('modelSelectLabel');
    if (mdlLbl) mdlLbl.textContent = `${getProviderMeta(pid).shortLabel} 模型`;
    const sttSel = document.getElementById('groqSttModelSelect');
    if (sttSel) {
      if (!sttSel.options?.length || sttSel.options.length !== STT_ENGINE_OPTIONS.length) {
        sttSel.innerHTML = STT_ENGINE_OPTIONS.map(([id, lbl]) => `<option value="${id}">${lbl}</option>`).join('');
      }
      sttSel.value = st.sttPreference || 'auto';
    }
    const baseWrap = document.getElementById('customBaseUrlWrap');
    const baseInp = document.getElementById('customBaseUrlInput');
    const meta = getProviderMeta(pid);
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
    const sets = [['webOpenaiKeyInput', 'openaiKey'], ['webClaudeKeyInput', 'claudeKey'], ['webOpenrouterKeyInput', 'openrouterKey'], ['webDeepseekKeyInput', 'deepseekKey']];
    let changed = false;
    for (const [elId, field] of sets) {
      const val = g(elId);
      if (val !== undefined && val !== String(st[field] || '')) { st[field] = val; changed = true; }
    }
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    const meta = getProviderMeta(pid);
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
    }
    return changed;
  }

  function onWebProviderChanged(val) {
    const st = _getState();
    st.aiEngine = WEB_PROVIDERS[val] ? val : 'gemini';
    populateWebProviderControls();
    if (typeof saveState === 'function') saveState();
  }
  function onWebModelSelectChanged(val) {
    const st = _getState();
    const meta = getProviderMeta(st.aiEngine);
    st[meta.modelField] = sanitizeModelId(val, meta.defaultModel);
    if (typeof saveState === 'function') saveState();
  }
  function applyCustomWebModel() {
    const inp = document.getElementById('customModelIdInput');
    const raw = (inp?.value || '').trim();
    if (!MODEL_ID_RE.test(raw)) {
      if (typeof showToast === 'function') showToast('模型 ID 格式無效（僅限英數與 . _ : / -）', 'warn');
      return;
    }
    const st = _getState();
    const meta = getProviderMeta(st.aiEngine);
    st[meta.modelField] = sanitizeModelId(raw, meta.defaultModel);
    inp.value = '';
    populateWebProviderControls();
    if (typeof saveState === 'function') saveState();
    if (typeof showToast === 'function') showToast(`已套用模型：${st[meta.modelField]}`, 'success');
  }
  async function refreshProviderModelsOnline() {
    const st = _getState();
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    const stEl = document.getElementById('settingsStatus');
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
    const pid = WEB_PROVIDERS[st.aiEngine] ? st.aiEngine : 'gemini';
    const keyInp = document.getElementById(getProviderMeta(pid).inputId);
    if (keyInp && keyInp.value.trim()) st[getProviderMeta(pid).keyField] = keyInp.value.trim();
    const stEl = document.getElementById('settingsStatus');
    if (stEl) { stEl.className = 'status'; stEl.textContent = `正在測試 ${getActiveProviderModelLabel()} 連線...`; }
    const t0 = Date.now();
    try {
      await _callSingleProviderText(pid, 'Reply OK only.', 'Reply with OK only.', null, true);
      const ms = Date.now() - t0;
      const msg = `連線成功：${getActiveProviderModelLabel()}（${ms} ms）`;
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
  }

  return {
    WEB_PROVIDERS, PROVIDER_ORDER, GROQ_STT_MODELS, STT_ENGINE_OPTIONS, ALL_KEY_FIELDS, ALL_KEY_STORAGE,
    sanitizeModelId, isChatCapableModelId, formatProviderApiError, stripReasoningThinkTags, getProviderMeta, getProviderBaseUrl, getProviderModel,
    getProviderApiKey, hasAnyConfiguredAiKey, getActiveProviderModelLabel, getMergedModelsForProvider,
    streamOpenAiCompatibleChat, streamClaudeMessages, callActiveTextStream, transcribeAudioBestEffort,
    callActiveAudioStream, fetchOnlineModelsForProvider, populateWebProviderControls,
    readExtraProviderInputsIntoState, onWebProviderChanged, onWebModelSelectChanged,
    applyCustomWebModel, refreshProviderModelsOnline, testActiveWebProvider,
  };
});
