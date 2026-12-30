// Typeless TW Web v3.2.0 — Multi-Provider Streaming Voice Engine, Pause-Aware Timer, AudioWorklet & Clinical PII Shield
function buildVocabPrompt() {
  if (!state.vocab.length) return '';
  const items = state.vocab.slice(0, 80).map(v => v.aliases ? `${v.term}（常見誤認：${v.aliases}）` : v.term);
  return `\n專有名詞詞庫（務必優先採用正確寫法）：${items.join('、')}`;
}
let lastSameSessionText = '', lastSameSessionTs = 0;

function buildContextPrompt() {
  if (!document.getElementById('chkCtxMemory')?.checked || document.getElementById('chkIncognito')?.checked) return '';
  const shield = (s) => (typeof applyClinicalPiiShield === 'function') ? applyClinicalPiiShield(s, { silent: true }).text : s;
  const blocks = [];
  const samePrev = (Date.now() - lastSameSessionTs <= 300000 && lastSameSessionText) ? lastSameSessionText : '';
  if (samePrev) blocks.push(`[同一對話剛說完的前一句（請自然銜接人稱與語境）]\n${shield(samePrev).slice(0, 240)}`);
  const recent = state.history.slice(0, 2).map(h => (h.output_text || '').trim()).filter(t => t && t !== samePrev).join('\n');
  if (recent) blocks.push(`[近期剛輸入的內容]\n${shield(recent).slice(0, 220)}`);
  const styles = [];
  const seen = new Set();
  for (const h of state.history) {
    if (!h.starred || (h.mode || '').startsWith('translate') || (h.mode || '').startsWith('interpret')) continue;
    const norm = shield((h.output_text || '').trim().replace(/\s+/g, ' '));
    if (norm.length < 8 || seen.has(norm)) continue;
    seen.add(norm); styles.push(norm.slice(0, 120));
    if (styles.length >= 4) break;
  }
  if (styles.length) blocks.push(`[個人寫作風格指紋（僅微妙模仿口吻與句長，勿照抄）]\n${styles.map(s => `- 「${s}」`).join('\n')}`);
  return blocks.length ? `\n<previous_context>\n${blocks.join('\n\n')}\n</previous_context>` : '';
}
function buildCustomInst() { return (state.customInst || '').trim() ? `\n使用者自訂指令：${state.customInst.trim()}` : ''; }

function _formatDictateResult(text, mode, polishLevel, isFinal) {
  if (typeof SpokenDisfluencyFormatter !== 'undefined' && SpokenDisfluencyFormatter.formatSpokenText) {
    return SpokenDisfluencyFormatter.formatSpokenText(text, { mode, polishLevel, isFinal });
  }
  return text;
}

async function callGeminiStream(parts, systemPrompt, onDelta, disableThinking = false) {
  if (!state.apiKey) throw new Error('請先至「同步／設定／紀錄」填入 Gemini API Key。');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${state.model}:streamGenerateContent?alt=sse`;
  const useNoThink = disableThinking && String(state.model || '').toLowerCase().includes('flash');
  const doFetch = (noThink) => {
    const genConfig = { temperature: 0.2 };
    if (noThink) genConfig.thinkingConfig = { thinkingBudget: 0 };
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: genConfig,
      }),
    });
  };
  let resp = await doFetch(useNoThink);
  if (!resp.ok && resp.status === 400 && useNoThink) resp = await doFetch(false);
  if (!resp.ok) {
    const rawErr = await resp.text().catch(() => '');
    const msg = typeof formatProviderApiError === 'function'
      ? formatProviderApiError('Gemini', resp.status, rawErr)
      : `Gemini API 錯誤（HTTP ${resp.status}）：${rawErr.slice(0, 140)}`;
    const err = new Error(msg);
    err.status = resp.status;
    throw err;
  }
  const reader = resp.body.getReader(), dec = new TextDecoder('utf-8');
  let buf = '', full = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      try {
        const delta = JSON.parse(raw).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
        if (delta) { full += delta; if (onDelta) onDelta(normalizeCjkSpacing(full)); }
      } catch {}
    }
  }
  return filterHallucination(full);
}

// Groq 極速雙引擎（支援自訂 Whisper 模型 ＋ LLM 並自動剝離 <think> 推理標籤）
async function callGroqChatStream(userText, systemPrompt, onDelta) {
  if (!state.groqKey) throw new Error('尚未設定 Groq API Key');
  const mdl = state.groqModel || 'llama-3.3-70b-versatile';
  if (typeof streamOpenAiCompatibleChat === 'function') {
    return streamOpenAiCompatibleChat({ baseUrl: 'https://api.groq.com/openai/v1', apiKey: state.groqKey, model: mdl, systemPrompt, userText, onDelta, label: 'Groq' });
  }
  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.groqKey}` },
    body: JSON.stringify({ model: mdl, stream: true, temperature: 0.2, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userText }] }),
  });
  if (!resp.ok) throw new Error(`Groq Chat 錯誤（HTTP ${resp.status}）：${(await resp.text()).slice(0, 120)}`);
  const reader = resp.body.getReader(), dec = new TextDecoder('utf-8');
  let buf = '', full = '';
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim(); if (!raw || raw === '[DONE]') continue;
      try { const delta = JSON.parse(raw).choices?.[0]?.delta?.content || ''; if (delta) { full += delta; if (onDelta) onDelta(normalizeCjkSpacing(full)); } } catch {}
    }
  }
  return filterHallucination(full);
}

async function transcribeAndPolishViaGroq(audioBlob, mime, systemPrompt, userTxt, onDelta) {
  if (!state.groqKey) throw new Error('尚未設定 Groq API Key');
  const ext = (mime || '').includes('wav') ? 'wav' : ((mime || '').includes('mp4') ? 'm4a' : 'webm');
  const fd = new FormData();
  fd.append('file', audioBlob, `voice.${ext}`);
  fd.append('model', state.groqSttModel || 'whisper-large-v3-turbo');
  fd.append('response_format', 'json');
  const trResp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${state.groqKey}` },
    body: fd,
  });
  if (!trResp.ok) throw new Error(`Groq Whisper 錯誤（HTTP ${trResp.status}）：${(await trResp.text()).slice(0, 120)}`);
  const trJson = await trResp.json();
  const rawText = String(trJson.text || '').trim();
  if (!rawText) return '';
  return await callGroqChatStream(`${userTxt}\n\n原始語音逐字：\n${rawText}`, systemPrompt, onDelta);
}

async function callAudioAiWithFallback(audioBlob, mime, sysPrompt, userTxt, onDelta, disableThinking) {
  if (typeof callActiveAudioStream === 'function') {
    return callActiveAudioStream(audioBlob, mime, sysPrompt, userTxt, onDelta, disableThinking);
  }
  if ((state.aiEngine === 'groq') && Boolean(state.groqKey)) {
    return await transcribeAndPolishViaGroq(audioBlob, mime, sysPrompt, userTxt, onDelta);
  }
  const b64 = await blobToBase64(audioBlob);
  return await callGeminiStream([{ inlineData: { mimeType: mime, data: b64 } }, { text: userTxt }], sysPrompt, onDelta, disableThinking);
}

// ---------- Gemini Live WebSocket ----------
class WebGeminiLiveClient {
  constructor(apiKey, vocabTerms, onText) {
    this.apiKey = apiKey; this.vocabTerms = vocabTerms.slice(0, 30); this.onText = onText;
    this.ws = null; this.ready = false; this.closed = false; this.modelIdx = 0;
    this.hasReceivedText = false; this.exhausted = false;
    this.committed = []; this.interim = ''; this.pcmQueue = [];
  }
  start() { if (this.apiKey) this._connect(); }
  _connect() {
    if (this.closed || this.modelIdx >= GEMINI_LIVE_MODELS.length) { this.exhausted = true; return; }
    const model = GEMINI_LIVE_MODELS[this.modelIdx];
    this.ready = false;
    try {
      const ws = new WebSocket(`${GEMINI_LIVE_WS_URL}?key=${encodeURIComponent(this.apiKey)}`);
      this.ws = ws;
      ws.onopen = () => {
        const transCfg = { languageCodes: ['zh-TW', 'en-US'] };
        if (this.vocabTerms.length) transCfg.customVocabulary = this.vocabTerms;
        const setup = { model, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: transCfg };
        if (!model.includes('transcribe')) setup.systemInstruction = { parts: [{ text: '你是靜默語音轉錄監聽器，不需回覆任何內容。' }] };
        ws.send(JSON.stringify({ setup }));
      };
      ws.onmessage = async (ev) => {
        const text = typeof ev.data === 'string' ? ev.data : await ev.data.text();
        try {
          const obj = JSON.parse(text);
          if (!this.ready && (obj.setupComplete || obj.setup_complete)) { this.ready = true; this._flush(); return; }
          const sc = obj.serverContent || obj.server_content || {};
          const im = sc.interimInputTranscription || sc.interim_input_transcription;
          const fn = sc.inputTranscription || sc.input_transcription;
          if (im?.text) { this.hasReceivedText = true; this.interim = normalizeCjkSpacing(im.text); this.onText(joinTranscriptSegments([...this.committed, this.interim])); }
          else if (fn?.text) { this.hasReceivedText = true; this.committed.push(normalizeCjkSpacing(fn.text)); this.interim = ''; this.onText(joinTranscriptSegments(this.committed)); }
        } catch {}
      };
      ws.onclose = () => {
        if (this.closed) return;
        if (!this.ready) { this.modelIdx++; this._connect(); }
        else {
          if (this.interim) { this.committed.push(this.interim); this.interim = ''; }
          setTimeout(() => { if (!this.closed) this._connect(); }, 400);
        }
      };
      ws.onerror = () => {};
    } catch {}
  }
  feedPcm16(int16Bytes) {
    if (this.closed) return;
    const b64 = uint8ToBase64(new Uint8Array(int16Bytes.buffer, int16Bytes.byteOffset, int16Bytes.byteLength));
    if (!this.ready || !this.ws || this.ws.readyState !== 1) { if (this.pcmQueue.length < 30) this.pcmQueue.push(b64); return; }
    this.ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } } }));
  }
  _flush() {
    while (this.pcmQueue.length && this.ready && this.ws?.readyState === 1) {
      this.ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: this.pcmQueue.shift() } } }));
    }
  }
  stop() {
    this.closed = true;
    try { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); this.ws.close(1000, 'done'); } } catch {}
    this.ws = null;
  }
}

function uint8ToBase64(u8) {
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s);
}
function syncVoiceOutputView(ta, autoScroll = true) {
  if (!ta) return;
  try {
    ta.style.height = 'auto';
    const maxH = Math.max(260, Math.round((window.innerHeight || 800) * 0.62));
    ta.style.height = `${Math.max(155, Math.min(ta.scrollHeight + 4, maxH))}px`;
    if (autoScroll) ta.scrollTop = ta.scrollHeight;
  } catch {}
}

// ---------- Voice Recording State + Pause-Aware Timer + Waveform ----------
let mediaRec = null, mediaStream = null, audioCtx = null, analyser = null, pcmCaptureHandle = null, rafId = 0;
let chunks = [], isVoiceRec = false, isPaused = false, isCancelled = false;
let liveWs = null, liveRec = null, liveTranscript = '', recStartMs = 0, pausedAccumMs = 0, pauseStartedMs = 0, editSourceText = '';
const WAVE_BAR_COUNT = 13, waveSmoothed = new Float32Array(WAVE_BAR_COUNT);
let wavePhase = 0, waveRmsSmooth = 0;

function getElapsedRecordingSec() {
  if (!recStartMs) return 0;
  const now = (isPaused && pauseStartedMs) ? pauseStartedMs : Date.now();
  return Math.max(0, (now - recStartMs - pausedAccumMs) / 1000);
}
function _formatTimerMmSs(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function _notifyPip(patch) {
  if (typeof updateWebPipIsland === 'function') updateWebPipIsland(patch);
}

function drawWave() {
  if (!isVoiceRec || !analyser) return;
  const cvs = document.getElementById('waveCanvas');
  const timerStr = _formatTimerMmSs(getElapsedRecordingSec());
  const timerEl = document.getElementById('waveTimer');
  if (timerEl) timerEl.textContent = timerStr;

  const timeData = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(timeData);
  let sumSq = 0;
  for (let i = 0; i < timeData.length; i++) { const n = (timeData[i] - 128) / 128; sumSq += n * n; }
  const rms = isPaused ? 0 : Math.sqrt(sumSq / timeData.length);
  const boosted = Math.min(1, Math.pow(rms * 5.8, 0.72));
  waveRmsSmooth += (boosted - waveRmsSmooth) * (boosted > waveRmsSmooth ? 0.42 : 0.16);
  wavePhase += isPaused ? 0.025 : (0.14 + waveRmsSmooth * 0.14);

  const half = (WAVE_BAR_COUNT - 1) / 2;
  for (let i = 0; i < WAVE_BAR_COUNT; i++) {
    const dist = Math.abs(i - half) / half, env = 1 - dist * 0.55;
    const ripple = 0.5 + 0.35 * Math.sin(wavePhase - dist * 2.6 + i * 0.35) + 0.15 * Math.cos(wavePhase * 1.7 + i * 0.8);
    const target = isPaused ? 0.16 * env : Math.min(1, Math.max((0.18 + 0.1 * Math.sin(wavePhase * 0.85 + i * 0.55)) * env, (0.20 + waveRmsSmooth * 0.85 * ripple) * env));
    waveSmoothed[i] += (target - waveSmoothed[i]) * (target > waveSmoothed[i] ? 0.40 : 0.18);
  }
  const renderOn = (targetCanvas) => {
    if (!targetCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(120, targetCanvas.clientWidth || 200), cssH = Math.max(28, targetCanvas.clientHeight || 36);
    if (targetCanvas.width !== Math.round(cssW * dpr) || targetCanvas.height !== Math.round(cssH * dpr)) {
      targetCanvas.width = Math.round(cssW * dpr); targetCanvas.height = Math.round(cssH * dpr);
    }
    const ctx = targetCanvas.getContext('2d');
    ctx.save(); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, cssW, cssH);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const grad = ctx.createLinearGradient(0, 3, 0, cssH - 3);
    if (isPaused) { grad.addColorStop(0, '#fbbf24'); grad.addColorStop(1, '#f59e0b'); }
    else if (isLight) { grad.addColorStop(0, '#6366f1'); grad.addColorStop(1, '#3b82f6'); }
    else { grad.addColorStop(0, '#a5b4fc'); grad.addColorStop(1, '#38bdf8'); }
    ctx.fillStyle = grad;
    const barW = 3.5, gap = 5.5, totalW = WAVE_BAR_COUNT * barW + (WAVE_BAR_COUNT - 1) * gap;
    const startX = (cssW - totalW) / 2, centerY = cssH / 2, maxH = cssH - 6;
    for (let i = 0; i < WAVE_BAR_COUNT; i++) {
      const h = Math.max(4, waveSmoothed[i] * maxH), x = startX + i * (barW + gap), y = centerY - h / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, barW, h, barW / 2); else ctx.rect(x, y, barW, h);
      ctx.fill();
    }
    ctx.restore();
  };
  renderOn(cvs);
  _notifyPip({ recording: true, paused: isPaused, timer: timerStr, waveCanvasFn: renderOn });
  rafId = requestAnimationFrame(drawWave);
}

function encodeInt16ToWavBlob(int16Arr, sampleRate = 16000) {
  const buf = new ArrayBuffer(44 + int16Arr.byteLength), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + int16Arr.byteLength, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, int16Arr.byteLength, true);
  new Int16Array(buf, 44).set(int16Arr);
  return new Blob([buf], { type: 'audio/wav' });
}

function joinPolishedWebSegments(parts, mode, langId, bi) {
  const clean = parts.map(s => (s || '').trim()).filter(Boolean);
  if (!clean.length) return '';
  if (clean.length === 1) return clean[0];
  if (mode === 'translate') {
    if (bi || langId === 'nan_tw') return clean.join('\n\n');
    return clean.join(['zh_tw', 'zh_cn', 'yue', 'ja'].includes(langId) ? '' : ' ');
  }
  return clean.reduce((out, seg) => out + ((/[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(seg)) ? ' ' : '') + seg);
}

function cleanupAudioGraph() {
  cancelAnimationFrame(rafId);
  if (liveWs) { liveWs.stop(); liveWs = null; }
  if (liveRec) { try { liveRec.stop(); } catch {} liveRec = null; }
  if (pcmCaptureHandle) { try { pcmCaptureHandle.disconnect(); } catch {} pcmCaptureHandle = null; }
  if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
  if (mediaStream) {
    if (mediaStream._cleanupExtra) { try { mediaStream._cleanupExtra(); } catch {} mediaStream._cleanupExtra = null; }
    try { mediaStream.getTracks().forEach(t => t.stop()); } catch {}
    mediaStream = null;
  }
  analyser = null;
  AudioCompressorWeb?.ScreenWakeLockGuard?.release('voice');
  document.getElementById('waveWrap')?.classList.remove('active', 'paused');
  waveSmoothed.fill(0);
  if (document.getElementById('waveTimer')) document.getElementById('waveTimer').textContent = '00:00';
  if (document.getElementById('btnVoicePause')) document.getElementById('btnVoicePause').style.display = 'none';
  if (document.getElementById('btnVoiceCancel')) document.getElementById('btnVoiceCancel').style.display = 'none';
  _notifyPip({ recording: false, paused: false, timer: '00:00' });
}

function _buildVoiceModePrompt(mode) {
  const lang = LANGUAGES.find(l => l.id === document.getElementById('targetLang')?.value) || LANGUAGES[0];
  const bi = Boolean(document.getElementById('chkBilingual')?.checked);
  const styleId = document.getElementById('stylePreset')?.value || 'natural';
  const styleDesc = STYLE_MAP[styleId] || STYLE_MAP.natural;
  const polishId = document.getElementById('polishLevel')?.value || 'medium';
  const antiAi = (styleId !== 'polite_business' && styleId !== 'medical_formal')
    ? '【去 AI 腔】嚴禁「總而言之、值得注意的是、此外、然而」等公文套話，保留台灣日常口吻。'
    : '【去 AI 腔】避免冗長套話，維持精煉真實專業口吻。';
  const PM = {
    verbatim: '【潤稿強度：逐字稿】忠實逐字保留使用者實際說出的字詞、語氣與語序，僅補上標點與詞庫校正。',
    light: '【潤稿強度：輕度修正】僅刪除明顯贅詞（嗯、啊、那個）、口吃與改口處，保留原語序。',
    medium: '【潤稿強度：中度整理】去除贅詞重複、梳理跳躍句並補自然連接詞，保留所有重點。',
    heavy: '【潤稿強度：重度重寫】重組邏輯脈絡潤飾為清晰書面段落（不可編造事實）。',
  };
  let sys = '', userTxt = '';
  if (mode === 'dictate') {
    sys = polishId === 'verbatim'
      ? `你是中英雙語忠實逐字轉錄引擎。嚴格依說話語言輸出（說中文用台灣繁體中文，說英文保留英文原文絕不翻譯）。${PM.verbatim} 只輸出最終文字。${buildVocabPrompt()}${buildCustomInst()}`
      : `你是中英雙語原語言忠實轉錄引擎。嚴格依說話語言輸出（說中文用台灣繁體中文，說英文保留英文原文絕不翻譯）。講到一半反悔只留最終定案；列舉自動換行條列。只輸出最終文字。語氣：${styleDesc} ${PM[polishId] || PM.medium} ${antiAi}${buildVocabPrompt()}${buildContextPrompt()}${buildCustomInst()}`;
    userTxt = '請從頭到尾完整轉錄這段語音。';
  } else if (mode === 'translate') {
    sys = `Translate spoken input directly into ${lang.prompt}. Strip fillers and discarded self-corrections. Apply tone: ${styleDesc} ${PM[polishId] || PM.medium} ${bi ? 'Output cleaned Traditional Chinese (Taiwan) first, then a newline, then the translation.' : 'Output ONLY the translation.'}${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt(lang.id) : ''}${buildCustomInst()}`;
    userTxt = 'Translate and polish this speech.';
  } else if (mode === 'edit') {
    const safeEditSrc = (editSourceText && typeof applyClinicalPiiShield === 'function')
      ? applyClinicalPiiShield(editSourceText).text
      : editSourceText;
    sys = safeEditSrc
      ? `你是台灣繁體中文語音改寫助手（Speak-to-Edit），依指令最小改動或整段重寫，只輸出最終文字。${buildVocabPrompt()}${buildCustomInst()}`
      : `你是語音指令即時撰寫助手（Ask Anything），語氣偏好：${styleDesc} ${antiAi} 直接輸出成品文字。${buildVocabPrompt()}${buildCustomInst()}`;
    userTxt = safeEditSrc ? `原文：\n${safeEditSrc}\n\n請依語音指令改寫。` : '請直接執行語音指令。';
  } else if (mode === 'summary') {
    sys = `你是台灣繁體中文重點摘要專家，輸出【核心結論】【重點條列】【待辦事項】，只輸出結果。${buildVocabPrompt()}${buildCustomInst()}`;
    userTxt = '請將這段語音整理為重點摘要。';
  } else {
    sys = `你是台灣商務書信專家，請整理為完整繁體中文 Email。${buildVocabPrompt()}${buildCustomInst()}`;
    userTxt = '請整理為正式商務 Email。';
  }
  return { lang, bi, polishId, sys, userTxt };
}

function _hideSafariCopyRescue() {
  const el = document.getElementById('safariCopyRescueBar');
  if (el) el.style.display = 'none';
}
function showSafariCopyRescue(text) {
  let el = document.getElementById('safariCopyRescueBar');
  if (!el) return;
  el.style.display = 'flex';
  const btn = document.getElementById('btnSafariCopyRescue');
  if (btn) {
    btn.onclick = () => {
      autoCopyToClipboard(text).then((ok) => {
        if (ok) { showToast('已複製到剪貼簿', 'success'); _hideSafariCopyRescue(); }
        else showToast('請點選下方文字框按 ⌘+C / Ctrl+C 複製', 'warn');
      });
    };
  }
}

async function toggleVoiceRecord() {
  const btn = document.getElementById('btnVoiceRec'), st = document.getElementById('voiceStatus'), out = document.getElementById('voiceOutput');
  if (isVoiceRec) {
    if (isPaused && pauseStartedMs) { pausedAccumMs += Date.now() - pauseStartedMs; pauseStartedMs = 0; }
    isVoiceRec = false; isPaused = false;
    btn.textContent = '開始語音輸入'; btn.classList.remove('btn-danger'); btn.classList.add('btn-primary');
    if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
    cleanupAudioGraph();
    return;
  }
  dismissLearnedVocab(); _hideSafariCopyRescue();
  const mode = document.getElementById('voiceMode')?.value || 'dictate';
  editSourceText = (mode === 'edit') ? out.value.trim() : '';
  let extraStreams = [], mixCtx = null;
  try {
    const srcMode = document.getElementById('audioSourceSelect')?.value || 'mic';
    const whisperOn = Boolean(document.getElementById('chkWhisperMode')?.checked);
    const makeWhisperChain = (ctx, srcNode, dest) => {
      const g = ctx.createGain(); g.gain.value = 3.2;
      const c = ctx.createDynamicsCompressor();
      srcNode.connect(g); g.connect(c); c.connect(dest);
    };
    if (srcMode === 'mic') {
      const rawMic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: !whisperOn, autoGainControl: true } });
      if (whisperOn) {
        extraStreams.push(rawMic);
        mixCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (mixCtx.state === 'suspended') await mixCtx.resume().catch(() => {});
        const dest = mixCtx.createMediaStreamDestination();
        makeWhisperChain(mixCtx, mixCtx.createMediaStreamSource(rawMic), dest);
        mediaStream = dest.stream;
      } else mediaStream = rawMic;
    } else {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('目前瀏覽器不支援擷取系統聲音，請改用電腦版 Chrome / Edge。');
      const disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      extraStreams.push(disp);
      const dispTracks = disp.getAudioTracks();
      if (!dispTracks.length) { disp.getTracks().forEach(t => t.stop()); throw new Error('請在分享視窗勾選「分享分頁音訊」或「分享系統音訊」。'); }
      if (srcMode === 'system') mediaStream = new MediaStream(dispTracks);
      else {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: !whisperOn, autoGainControl: true } });
        extraStreams.push(mic);
        mixCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (mixCtx.state === 'suspended') await mixCtx.resume().catch(() => {});
        const dest = mixCtx.createMediaStreamDestination();
        mixCtx.createMediaStreamSource(new MediaStream(dispTracks)).connect(dest);
        const mn = mixCtx.createMediaStreamSource(mic);
        if (whisperOn) makeWhisperChain(mixCtx, mn, dest); else mn.connect(dest);
        mediaStream = dest.stream;
      }
    }
    const cleanupExtra = () => {
      extraStreams.forEach(s => { try { s.getTracks().forEach(t => t.stop()); } catch {} });
      extraStreams = [];
      if (mixCtx) { try { mixCtx.close(); } catch {} mixCtx = null; }
    };
    mediaStream._cleanupExtra = cleanupExtra;
    chunks = []; liveTranscript = ''; isCancelled = false; isPaused = false;
    recStartMs = Date.now(); pausedAccumMs = 0; pauseStartedMs = 0;
    const pcm16Chunks = []; let pcm16TotalSamples = 0;
    const concatPcm = (s0, s1) => {
      const res = new Int16Array(Math.max(0, s1 - s0));
      let cur = 0, pos = 0;
      for (const ch of pcm16Chunks) {
        if (cur + ch.length > s0 && cur < s1) {
          const a = Math.max(0, s0 - cur), b = Math.min(ch.length, s1 - cur);
          res.set(ch.subarray(a, b), pos); pos += b - a;
        }
        cur += ch.length; if (cur >= s1) break;
      }
      return res;
    };

    const recInstance = AudioCompressorWeb.createOptimalMediaRecorder(mediaStream);
    mediaRec = recInstance;
    recInstance.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recInstance.onstop = async () => {
      cleanupExtra();
      if (isCancelled) { st.className = 'status'; st.textContent = '已取消錄音。'; _notifyPip({ statusText: '已取消' }); return; }
      const durSec = Number(getElapsedRecordingSec().toFixed(1));
      const actualMime = (recInstance.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
      const blob = new Blob(chunks, { type: actualMime });
      const { lang, bi, polishId, sys, userTxt } = _buildVoiceModePrompt(mode);
      const wantSimplified = mode !== 'translate' && typeof getOutputChineseScript === 'function' && getOutputChineseScript() === 'simplified';
      if (wantSimplified && typeof ensureOpenccTsLoaded === 'function') {
        await ensureOpenccTsLoaded();
      }
      const fmtStream = (txt) => (wantSimplified && typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(txt) : txt;
      if (typeof hasAnyConfiguredAiKey === 'function' ? !hasAnyConfiguredAiKey() : (!state.apiKey && !state.groqKey)) {
        if (liveTranscript) {
          const fmt = _formatDictateResult(normalizeCjkSpacing(liveTranscript), mode, polishId, true);
          applyFinalVoiceOutput(fmt, mode, durSec);
          st.className = 'status ok';
          st.textContent = `本機／瀏覽器辨識完成（${durSec}s）。`;
        } else {
          st.className = 'status err';
          st.textContent = '請先設定雲端 API Key，或點選「本機離線 75 語」下載免金鑰語言包。';
        }
        return;
      }
      if (state.sttPreference === 'local:tinyasr' && liveTranscript) {
        if (mode === 'dictate' && (polishId === 'verbatim' || polishId === 'light')) {
          const fmt = _formatDictateResult(normalizeCjkSpacing(liveTranscript), mode, polishId, true);
          applyFinalVoiceOutput(fmt, mode, durSec);
          st.className = 'status ok';
          st.textContent = `本機離線辨識完成（${durSec}s · 音訊零上傳）。`;
          return;
        }
        st.className = 'status'; st.textContent = '本機轉寫完成，雲端文字潤飾中...';
        try {
          let refined = await (typeof callActiveTextStream === 'function'
            ? callActiveTextStream(`${userTxt}\n\n原始語音逐字：\n${liveTranscript}`, sys, (p) => {
              const live = fmtStream(p); out.value = live; syncVoiceOutputView(out, true); _notifyPip({ liveText: live });
            }, { disableThinking: mode === 'dictate' && polishId !== 'heavy' })
            : Promise.resolve(liveTranscript));
          refined = _formatDictateResult(refined || liveTranscript, mode, polishId, true);
          applyFinalVoiceOutput(refined, mode, durSec);
          st.className = 'status ok'; st.textContent = `完成（${durSec}s · 本機轉字加雲端潤飾）。`;
          return;
        } catch {}
      }
      st.className = 'status'; st.textContent = 'AI 串流精修中...'; _notifyPip({ statusText: 'AI 精修中...' });
      try {
        const fastNoThink = mode === 'dictate' && polishId !== 'heavy';
        let finalTxt = '';
        if (pcm16TotalSamples > 16000 * 90) {
          const step = 16000 * 60, total = Math.ceil(pcm16TotalSamples / step), parts = [];
          for (let i = 0; i < total; i++) {
            const s0 = i * step, s1 = Math.min(pcm16TotalSamples, s0 + step);
            if (s1 - s0 < 3200 && parts.length) break;
            st.textContent = `長錄音分段處理中（${i + 1}/${total}）...`;
            const sliceBlob = encodeInt16ToWavBlob(concatPcm(s0, s1), 16000);
            const prev = parts.length ? joinPolishedWebSegments(parts, mode, lang.id, bi) : '';
            const cSys = prev ? `${sys}\n[前段結尾供銜接，勿重複]\n${prev.slice(-240)}` : sys;
            const part = await callAudioAiWithFallback(sliceBlob, 'audio/wav', cSys, userTxt, (p) => {
              const live = fmtStream(joinPolishedWebSegments([...parts, p], mode, lang.id, bi));
              out.value = live;
              syncVoiceOutputView(out, true);
            }, fastNoThink);
            if (part?.trim()) parts.push(part.trim());
          }
          finalTxt = joinPolishedWebSegments(parts, mode, lang.id, bi);
        } else {
          finalTxt = await callAudioAiWithFallback(blob, actualMime, sys, userTxt, (p) => {
            const live = fmtStream(p);
            out.value = live; syncVoiceOutputView(out, true); _notifyPip({ liveText: live });
          }, fastNoThink);
        }
        if (!finalTxt) { st.className = 'status err'; st.textContent = '未辨識出有效語音，請再試一次。'; return; }
        finalTxt = _formatDictateResult(finalTxt, mode, polishId, true);
        applyFinalVoiceOutput(finalTxt, mode, durSec);
        if (mode === 'translate' && document.getElementById('chkAutoSpeak')?.checked) {
          const toSpeak = lang.id === 'nan_tw' ? (extractTailoForTts(finalTxt) || finalTxt)
            : (bi ? (finalTxt.split('\n').map(s => s.trim()).filter(Boolean).slice(1).join('\n') || finalTxt) : finalTxt);
          speakText(toSpeak, lang.id);
        }
        st.className = 'status ok';
        st.textContent = `完成（${durSec}s）· 已處理完成。`;
      } catch (err) {
        st.className = 'status err'; st.textContent = err.message; _notifyPip({ statusText: '處理失敗' });
      }
    };

    recInstance.start(250);
    isVoiceRec = true;
    AudioCompressorWeb.ScreenWakeLockGuard.acquire('voice');
    btn.textContent = '停止語音輸入'; btn.classList.remove('btn-primary'); btn.classList.add('btn-danger');
    if (document.getElementById('btnVoicePause')) { document.getElementById('btnVoicePause').style.display = 'inline-flex'; document.getElementById('btnVoicePause').textContent = '暫停'; }
    if (document.getElementById('btnVoiceCancel')) document.getElementById('btnVoiceCancel').style.display = 'inline-flex';
    document.getElementById('waveWrap')?.classList.add('active');
    document.getElementById('waveWrap')?.classList.remove('paused');
    if (document.getElementById('waveBadge')) document.getElementById('waveBadge').textContent = '聆聽中';
    st.className = 'status'; st.textContent = '錄音中... 說完再按停止（或 Alt+Space）精修';

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
    const srcNode = audioCtx.createMediaStreamSource(mediaStream);
    analyser = audioCtx.createAnalyser(); analyser.fftSize = 256; srcNode.connect(analyser);
    drawWave();

    const useLiveWs = document.getElementById('chkLiveWs')?.checked;
    const hasAiKey = typeof hasAnyConfiguredAiKey === 'function' ? hasAnyConfiguredAiKey() : Boolean(state.apiKey || state.groqKey);
    const tinyAsrSession = (typeof WebTinyAsr !== 'undefined' && WebTinyAsr.maybeStartForVoiceDictate)
      ? await WebTinyAsr.maybeStartForVoiceDictate({
        hasAiKey, st, out, isActive: () => isVoiceRec && !isPaused,
        onLiveText: (txt) => { liveTranscript = txt; out.value = txt; syncVoiceOutputView(out, true); const b = document.getElementById('waveBadge'); if (b) b.textContent = '本機離線串流中'; _notifyPip({ liveText: txt }); },
      })
      : null;
    if (tinyAsrSession) {
      const origOnStop = recInstance.onstop;
      recInstance.onstop = async () => {
        if (!isCancelled) { const finTxt = await tinyAsrSession.finish().catch(() => liveTranscript); if (finTxt) liveTranscript = finTxt; }
        else tinyAsrSession.cancel();
        await origOnStop();
      };
      pcmCaptureHandle = await AudioCompressorWeb.attachPcm16Capture(audioCtx, srcNode, (pcm16) => {
        if (!isVoiceRec || isPaused) return;
        pcm16Chunks.push(pcm16); pcm16TotalSamples += pcm16.length;
        const f32 = new Float32Array(pcm16.length); for (let i = 0; i < pcm16.length; i++) f32[i] = pcm16[i] / 32768;
        tinyAsrSession.pushPcmFloat32(f32);
      });
    } else if (useLiveWs && state.apiKey && mode !== 'edit') {
      liveWs = new WebGeminiLiveClient(state.apiKey, state.vocab.map(v => v.term).filter(Boolean), (txt) => {
        if (!isVoiceRec || isPaused) return;
        liveTranscript = txt; out.value = txt; syncVoiceOutputView(out, true);
        if (document.getElementById('waveBadge')) document.getElementById('waveBadge').textContent = '即時串流中';
        _notifyPip({ liveText: txt });
      });
      liveWs.start();
    } else if (useLiveWs && mode !== 'edit') {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        let committed = '';
        const startSr = () => {
          liveRec = new SR(); liveRec.lang = 'zh-TW'; liveRec.interimResults = true; liveRec.continuous = true;
          liveRec.onresult = (e) => {
            if (isPaused) return;
            let buf = ''; for (let i = 0; i < e.results.length; i++) buf += e.results[i][0].transcript;
            liveTranscript = normalizeCjkSpacing((committed ? committed + ' ' : '') + buf);
            if (liveTranscript) { out.value = liveTranscript; syncVoiceOutputView(out, true); _notifyPip({ liveText: liveTranscript }); }
          };
          liveRec.onend = () => { if (isVoiceRec && !isPaused && !isCancelled) { committed = liveTranscript; try { startSr(); } catch {} } };
          try { liveRec.start(); } catch {}
        };
        startSr();
      }
    }
    if (!tinyAsrSession && (typeof hasAnyConfiguredAiKey === 'function' ? hasAnyConfiguredAiKey() : (state.apiKey || state.groqKey))) {
      pcmCaptureHandle = await AudioCompressorWeb.attachPcm16Capture(audioCtx, srcNode, (pcm16) => {
        if (!isVoiceRec || isPaused) return;
        pcm16Chunks.push(pcm16); pcm16TotalSamples += pcm16.length;
        if (liveWs) liveWs.feedPcm16(pcm16);
      });
    }
  } catch (err) {
    extraStreams.forEach(s => { try { s.getTracks().forEach(t => t.stop()); } catch {} });
    if (mixCtx) { try { mixCtx.close(); } catch {} }
    cleanupAudioGraph();
    st.className = 'status err'; st.textContent = '無法存取麥克風：' + err.message;
  }
}

function toggleVoicePause() {
  if (!isVoiceRec || !mediaRec) return;
  const btn = document.getElementById('btnVoicePause');
  if (!isPaused) {
    isPaused = true; pauseStartedMs = Date.now();
    try { if (mediaRec.state === 'recording') mediaRec.pause(); } catch {}
    if (btn) btn.textContent = '繼續錄音';
    document.getElementById('waveWrap')?.classList.add('paused');
    if (document.getElementById('waveBadge')) document.getElementById('waveBadge').textContent = '已暫停';
  } else {
    isPaused = false;
    if (pauseStartedMs) { pausedAccumMs += Math.max(0, Date.now() - pauseStartedMs); pauseStartedMs = 0; }
    try { if (mediaRec.state === 'paused') mediaRec.resume(); } catch {}
    if (btn) btn.textContent = '暫停';
    document.getElementById('waveWrap')?.classList.remove('paused');
    if (document.getElementById('waveBadge')) document.getElementById('waveBadge').textContent = '聆聽中';
  }
}
function cancelVoiceRecord() {
  if (!isVoiceRec) return;
  isCancelled = true; isVoiceRec = false; isPaused = false;
  const btn = document.getElementById('btnVoiceRec');
  if (btn) { btn.textContent = '開始語音輸入'; btn.classList.remove('btn-danger'); btn.classList.add('btn-primary'); }
  if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
  cleanupAudioGraph();
}

async function autoCopyToClipboard(txt) {
  const clean = String(txt || '').trim();
  if (!clean) return false;
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(clean); return true; }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = clean; ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

function applyFinalVoiceOutput(text, mode, durSec) {
  const out = document.getElementById('voiceOutput');
  let finalOut = text;
  const normSpeech = text.trim().replace(/[。？！，、.!?,]+$/g, '').trim();
  const trig = state.snippets.find(s => s.trigger && s.trigger.trim().replace(/[。？！，、.!?,]+$/g, '').trim() === normSpeech);
  if (trig) { finalOut = expandSnippetVariables(trig.content); showToast(`已展開片語「${trig.trigger}」`, 'success'); }
  if (mode !== 'translate' && typeof formatByOutputChineseScript === 'function') {
    finalOut = formatByOutputChineseScript(finalOut);
  }
  state.prevOutput = state.lastOutput; state.lastOutput = finalOut;
  if (out) { out.value = finalOut; syncVoiceOutputView(out, true); }
  if (finalOut.trim()) {
    if (typeof recordWebClipboard === 'function') recordWebClipboard(finalOut);
    autoCopyToClipboard(finalOut).then((ok) => {
      if (ok) {
        _hideSafariCopyRescue();
        if (!trig) showToast('已自動複製到剪貼簿', 'success');
        _notifyPip({ copied: true, liveText: finalOut });
      } else {
        showSafariCopyRescue(finalOut);
        _notifyPip({ liveText: finalOut, statusText: '請點複製' });
      }
    });
  }
  const langId = document.getElementById('targetLang')?.value || 'en';
  lastSameSessionText = finalOut.trim().slice(0, 240); lastSameSessionTs = Date.now();
  addHistory(mode === 'translate' ? `translate:${langId}` : mode, finalOut, durSec || 0);
}

// ---------- Auto-Learn Correction Watcher ----------
let learnTimer = null;
document.getElementById('voiceOutput')?.addEventListener('input', () => {
  if (!state.lastOutput || isVoiceRec) return;
  clearTimeout(learnTimer);
  learnTimer = setTimeout(() => {
    const cur = document.getElementById('voiceOutput')?.value.trim() || '';
    const pairs = extractVocabCorrections(state.lastOutput, cur);
    if (pairs.length) {
      const [wrong, right] = pairs[0];
      state.pendingLearn = { wrong, right };
      if (document.getElementById('learnDiffText')) document.getElementById('learnDiffText').textContent = `原辨識「${wrong}」 ➔ 改為「${right}」`;
      if (document.getElementById('btnAcceptLearn')) document.getElementById('btnAcceptLearn').textContent = `記住「${right.slice(0, 10)}」進詞庫`;
      document.getElementById('learnBanner')?.classList.add('show');
    }
  }, 1300);
});
function acceptLearnedVocab() {
  if (!state.pendingLearn) return;
  const { wrong, right } = state.pendingLearn;
  upsertVocab(right, wrong, '自動學習');
  state.lastOutput = document.getElementById('voiceOutput')?.value.trim() || '';
  dismissLearnedVocab();
  showToast(`已永久記住：${wrong} ➔ ${right}`, 'success');
}
function dismissLearnedVocab() { state.pendingLearn = null; document.getElementById('learnBanner')?.classList.remove('show'); }

// Bidirectional Interpreter moved to web-interpreter.js
