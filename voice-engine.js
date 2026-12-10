// TypelessTW Web App — Gemini SSE / Live WebSocket / Voice Recording & Interpreter Engine
// ---------- Gemini SSE Streaming ----------
function buildVocabPrompt() {
  if (!state.vocab.length) return '';
  const items = state.vocab.slice(0, 80).map(v => v.aliases ? `${v.term}（常見誤認：${v.aliases}）` : v.term);
  return `\n專有名詞詞庫（務必優先採用正確寫法）：${items.join('、')}`;
}
let lastSameSessionText = '', lastSameSessionTs = 0;

function buildContextPrompt() {
  if (!document.getElementById('chkCtxMemory').checked) return '';
  if (document.getElementById('chkIncognito')?.checked) return '';
  const blocks = [];
  const samePrev = (Date.now() - lastSameSessionTs <= 300000 && lastSameSessionText) ? lastSameSessionText : '';
  if (samePrev) {
    blocks.push(`[同一對話剛說完的前一句（請自然銜接人稱、稱謂與語境）]\n${samePrev.slice(0, 240)}`);
  }
  const recent = state.history.slice(0, 2).map(h => (h.output_text || '').trim()).filter(t => t && t !== samePrev).join('\n');
  if (recent) {
    blocks.push(`[近期剛輸入的內容]\n${recent.slice(0, 220)}`);
  }
  const styleSamples = [];
  const seenStyle = new Set();
  for (const h of state.history) {
    if (!h.starred) continue;
    if ((h.mode || '').startsWith('translate') || (h.mode || '').startsWith('interpret')) continue;
    const norm = (h.output_text || '').trim().replace(/\s+/g, ' ');
    if (norm.length < 8 || seenStyle.has(norm)) continue;
    seenStyle.add(norm);
    styleSamples.push(norm.slice(0, 120));
    if (styleSamples.length >= 4) break;
  }
  if (styleSamples.length) {
    blocks.push(`[使用者個人寫作風格指紋（僅供微妙模仿口吻、句長、稱謂與標點習慣，切勿照抄內容）]\n${styleSamples.map(s => `- 「${s}」`).join('\n')}`);
  }
  if (!blocks.length) return '';
  return `\n<previous_context>\n${blocks.join('\n\n')}\n</previous_context>\n（上述為唯讀對話脈絡與個人風格參考，請銜接前一句語境並微妙模仿風格，切勿重複輸出前文）`;
}
function buildCustomInst() {
  return state.customInst.trim() ? `\n使用者自訂指令：${state.customInst.trim()}` : '';
}

async function callGeminiStream(parts, systemPrompt, onDelta, disableThinking = false) {
  if (!state.apiKey) throw new Error('請先至「☁️ 紀錄／同步／設定」填入 Gemini API Key！');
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
        generationConfig: genConfig
      })
    });
  };
  let resp = await doFetch(useNoThink);
  if (!resp.ok && resp.status === 400 && useNoThink) {
    resp = await doFetch(false);
  }
  if (!resp.ok) throw new Error(`Gemini API 錯誤（HTTP ${resp.status}）：${(await resp.text()).slice(0, 140)}`);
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
        const delta = obj.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
        if (delta) { full += delta; onDelta(normalizeCjkSpacing(full)); }
      } catch {}
    }
  }
  return filterHallucination(full);
}

// ---------- Gemini Live WebSocket (Verified models/gemini-3.5-transcribe-live) ----------
class WebGeminiLiveClient {
  constructor(apiKey, vocabTerms, onText) {
    this.apiKey = apiKey;
    this.vocabTerms = vocabTerms.slice(0, 30);
    this.onText = onText;
    this.ws = null;
    this.ready = false;
    this.closed = false;
    this.modelIdx = 0;
    this.committed = [];
    this.interim = '';
    this.pcmQueue = [];
  }
  start() {
    if (!this.apiKey) return;
    this._connect();
  }
  _connect() {
    if (this.closed || this.modelIdx >= GEMINI_LIVE_MODELS.length) return;
    const model = GEMINI_LIVE_MODELS[this.modelIdx];
    this.ready = false;
    try {
      const ws = new WebSocket(`${GEMINI_LIVE_WS_URL}?key=${encodeURIComponent(this.apiKey)}`);
      this.ws = ws;
      ws.onopen = () => {
        const transCfg = { languageCodes: ['zh-TW', 'en-US'] };
        if (this.vocabTerms.length) transCfg.customVocabulary = this.vocabTerms;
        const setup = { model, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: transCfg };
        if (!model.includes('transcribe')) {
          setup.systemInstruction = { parts: [{ text: '你是靜默語音轉錄監聽器，不需回覆任何內容。' }] };
        }
        ws.send(JSON.stringify({ setup }));
      };
      ws.onmessage = async (ev) => {
        const text = typeof ev.data === 'string' ? ev.data : await ev.data.text();
        try {
          const obj = JSON.parse(text);
          if (!this.ready && (obj.setupComplete || obj.setup_complete)) {
            this.ready = true;
            this._flushQueue();
            return;
          }
          const sc = obj.serverContent || obj.server_content || {};
          const im = sc.interimInputTranscription || sc.interim_input_transcription;
          const fn = sc.inputTranscription || sc.input_transcription;
          if (im && im.text) {
            this.interim = normalizeCjkSpacing(im.text);
            this.onText(joinTranscriptSegments([...this.committed, this.interim]));
          } else if (fn && fn.text) {
            this.committed.push(normalizeCjkSpacing(fn.text));
            this.interim = '';
            this.onText(joinTranscriptSegments(this.committed));
          }
        } catch {}
      };
      ws.onclose = () => {
        if (this.closed) return;
        if (!this.ready) {
          this.modelIdx++;
          this._connect();
        } else {
          // 長錄音超過 WebSocket 單次連線時長時自動無縫重連，保留已提交全文
          if (this.interim) {
            this.committed.push(this.interim);
            this.interim = '';
          }
          setTimeout(() => {
            if (!this.closed) this._connect();
          }, 400);
        }
      };
      ws.onerror = () => {};
    } catch {}
  }
  feedPcm16(int16Bytes) {
    if (this.closed) return;
    const b64 = uint8ToBase64(new Uint8Array(int16Bytes.buffer, int16Bytes.byteOffset, int16Bytes.byteLength));
    if (!this.ready || !this.ws || this.ws.readyState !== 1) {
      if (this.pcmQueue.length < 30) this.pcmQueue.push(b64);
      return;
    }
    this.ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } } }));
  }
  _flushQueue() {
    while (this.pcmQueue.length && this.ready && this.ws?.readyState === 1) {
      const b64 = this.pcmQueue.shift();
      this.ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } } }));
    }
  }
  stop() {
    this.closed = true;
    try {
      if (this.ws && this.ws.readyState === 1) {
        this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        this.ws.close(1000, 'done');
      }
    } catch {}
    this.ws = null;
  }
}

function uint8ToBase64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function downsampleToInt16(float32, srcRate) {
  const ratio = srcRate / 16000;
  const newLen = Math.max(1, Math.round(float32.length / ratio));
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.min(float32.length - 1, Math.round(i * ratio));
    const v = Math.max(-1, Math.min(1, float32[idx]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

function syncVoiceOutputView(ta, autoScroll = true) {
  if (!ta) return;
  try {
    ta.style.height = 'auto';
    const maxH = Math.max(260, Math.round((window.innerHeight || 800) * 0.62));
    const targetH = Math.max(155, Math.min(ta.scrollHeight + 4, maxH));
    ta.style.height = `${targetH}px`;
    if (autoScroll) ta.scrollTop = ta.scrollHeight;
  } catch {}
}

// ---------- Voice Recording + Waveform + Pause + Live WS ----------
let mediaRec = null, mediaStream = null, audioCtx = null, analyser = null, scriptNode = null, rafId = 0;
let chunks = [], isVoiceRec = false, isPaused = false, isCancelled = false;
let liveWs = null, liveRec = null, liveTranscript = '', recStartMs = 0, editSourceText = '';

const WAVE_BAR_COUNT = 13;
const waveSmoothed = new Float32Array(WAVE_BAR_COUNT);
let wavePhase = 0;
let waveRmsSmooth = 0;

function drawWave() {
  if (!isVoiceRec || !analyser) return;
  const cvs = document.getElementById('waveCanvas');
  if (!cvs) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = Math.max(120, cvs.clientWidth || 200);
  const cssH = Math.max(30, cvs.clientHeight || 36);
  if (cvs.width !== Math.round(cssW * dpr) || cvs.height !== Math.round(cssH * dpr)) {
    cvs.width = Math.round(cssW * dpr);
    cvs.height = Math.round(cssH * dpr);
  }
  const ctx = cvs.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  // Update elapsed recording timer
  const timerEl = document.getElementById('waveTimer');
  if (timerEl && recStartMs > 0) {
    const sec = Math.max(0, Math.floor((Date.now() - recStartMs) / 1000));
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    timerEl.textContent = `${mm}:${ss}`;
  }

  // 即時時域 RMS 音量（對人聲極高靈敏度，徹底解決高頻 FFT 看起來不動的問題）
  const timeData = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(timeData);
  let sumSq = 0;
  for (let i = 0; i < timeData.length; i++) {
    const norm = (timeData[i] - 128) / 128;
    sumSq += norm * norm;
  }
  const rms = isPaused ? 0 : Math.sqrt(sumSq / timeData.length);
  // 自動增益曲線：輕聲說話也能流暢拉升至 0.45~0.95
  const boosted = Math.min(1, Math.pow(rms * 5.8, 0.72));
  waveRmsSmooth += (boosted - waveRmsSmooth) * (boosted > waveRmsSmooth ? 0.42 : 0.16);
  wavePhase += isPaused ? 0.025 : (0.14 + waveRmsSmooth * 0.14);

  const half = (WAVE_BAR_COUNT - 1) / 2;
  const barW = 3.5;
  const gap = 5.5;
  const totalW = WAVE_BAR_COUNT * barW + (WAVE_BAR_COUNT - 1) * gap;
  const startX = (cssW - totalW) / 2;
  const centerY = cssH / 2;
  const maxH = cssH - 6;
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';

  const grad = ctx.createLinearGradient(0, centerY - maxH / 2, 0, centerY + maxH / 2);
  if (isPaused) {
    grad.addColorStop(0, '#fbbf24');
    grad.addColorStop(1, '#f59e0b');
  } else if (isLight) {
    grad.addColorStop(0, '#6366f1');
    grad.addColorStop(0.5, '#4f46e5');
    grad.addColorStop(1, '#3b82f6');
  } else {
    grad.addColorStop(0, '#a5b4fc');
    grad.addColorStop(0.5, '#818cf8');
    grad.addColorStop(1, '#38bdf8');
  }
  ctx.fillStyle = grad;

  for (let i = 0; i < WAVE_BAR_COUNT; i++) {
    const dist = Math.abs(i - half) / half; // 0 at center, 1 at edges
    const envelope = 1 - dist * 0.55;
    // 有機行進波 ＋ 雙諧波起伏（Apple Dynamic Island / Windows 動態島同款流體律動）
    const ripple = 0.5 + 0.35 * Math.sin(wavePhase - dist * 2.6 + i * 0.35) + 0.15 * Math.cos(wavePhase * 1.7 + i * 0.8);
    const idleWave = (0.18 + 0.10 * Math.sin(wavePhase * 0.85 + i * 0.55)) * envelope;
    const activeWave = (0.20 + waveRmsSmooth * 0.85 * ripple) * envelope;
    const target = isPaused ? (0.16 * envelope) : Math.min(1, Math.max(idleWave, activeWave));

    const alpha = target > waveSmoothed[i] ? 0.40 : 0.18;
    waveSmoothed[i] += (target - waveSmoothed[i]) * alpha;

    const h = Math.max(4, waveSmoothed[i] * maxH);
    const x = startX + i * (barW + gap);
    const y = centerY - h / 2;
    const r = Math.min(barW / 2, h / 2);

    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, barW, h, r);
    } else {
      ctx.rect(x, y, barW, h);
    }
    ctx.fill();
  }
  ctx.restore();
  rafId = requestAnimationFrame(drawWave);
}

let prepolishTimer = null;

function encodeInt16ToWavBlob(int16Arr, sampleRate = 16000) {
  const dataBytes = int16Arr.byteLength;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const wStr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  wStr(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); wStr(8, 'WAVE');
  wStr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  wStr(36, 'data'); v.setUint32(40, dataBytes, true);
  new Int16Array(buf, 44).set(int16Arr);
  return new Blob([buf], { type: 'audio/wav' });
}

function hasVoicedInt16(int16Arr) {
  if (!int16Arr || int16Arr.length < 4000) return false;
  let voiced = 0;
  for (let p = 0; p + 320 <= int16Arr.length; p += 320) {
    let sumSq = 0, peak = 0;
    for (let i = p; i < p + 320; i++) {
      const n = Math.abs(int16Arr[i]) / 32768;
      if (n > peak) peak = n;
      sumSq += n * n;
    }
    if (Math.sqrt(sumSq / 320) >= 0.014 && peak >= 0.028) voiced++;
  }
  return voiced >= 4;
}

function joinPolishedWebSegments(parts, mode, langId, bi) {
  const clean = parts.map(s => (s || '').trim()).filter(Boolean);
  if (!clean.length) return '';
  if (clean.length === 1) return clean[0];
  if (mode === 'translate') {
    if (bi || langId === 'nan_tw') return clean.join('\n\n');
    const sep = ['zh_tw', 'zh_cn', 'yue', 'ja'].includes(langId) ? '' : ' ';
    return clean.join(sep);
  }
  let out = clean[0];
  for (let i = 1; i < clean.length; i++) {
    const seg = clean[i];
    if (/[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(seg)) out += ' ' + seg;
    else out += seg;
  }
  return out;
}

function cleanupAudioGraph() {
  cancelAnimationFrame(rafId);
  if (prepolishTimer) { clearInterval(prepolishTimer); prepolishTimer = null; }
  if (liveWs) { liveWs.stop(); liveWs = null; }
  if (liveRec) { try { liveRec.stop(); } catch {} liveRec = null; }
  if (scriptNode) { try { scriptNode.disconnect(); } catch {} scriptNode = null; }
  if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
  if (mediaStream) {
    if (mediaStream._cleanupExtra) { try { mediaStream._cleanupExtra(); } catch {} mediaStream._cleanupExtra = null; }
    try { mediaStream.getTracks().forEach(t => t.stop()); } catch {}
    mediaStream = null;
  }
  analyser = null;
  document.getElementById('waveWrap').classList.remove('active', 'paused');
  waveSmoothed.fill(0);
  const timerEl = document.getElementById('waveTimer');
  if (timerEl) timerEl.textContent = '00:00';
  document.getElementById('btnVoicePause').style.display = 'none';
  document.getElementById('btnVoiceCancel').style.display = 'none';
}

async function toggleVoiceRecord() {
  const btn = document.getElementById('btnVoiceRec');
  const st = document.getElementById('voiceStatus');
  const out = document.getElementById('voiceOutput');
  if (isVoiceRec) {
    isVoiceRec = false; isPaused = false;
    btn.textContent = '開始語音輸入';
    btn.classList.remove('btn-danger'); btn.classList.add('btn-primary');
    if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
    cleanupAudioGraph();
    return;
  }
  dismissLearnedVocab();
  const mode = document.getElementById('voiceMode').value;
  // 有原文時進入 Speak-to-Edit 改寫；空欄時自動進入 Typeless 同款 Ask Anything 語音指令生成
  editSourceText = (mode === 'edit') ? out.value.trim() : '';
  let extraStreams = [];
  let mixCtx = null;
  try {
    const srcMode = (document.getElementById('audioSourceSelect') || {}).value || 'mic';
    const whisperOn = !!(document.getElementById('chkWhisperMode') || {}).checked;
    if (srcMode === 'mic') {
      const rawMic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: !whisperOn, autoGainControl: true } });
      if (whisperOn) {
        extraStreams.push(rawMic);
        mixCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (mixCtx.state === 'suspended') { try { await mixCtx.resume(); } catch {} }
        const dest = mixCtx.createMediaStreamDestination();
        const gain = mixCtx.createGain();
        gain.gain.value = 3.2;
        const comp = mixCtx.createDynamicsCompressor();
        mixCtx.createMediaStreamSource(rawMic).connect(gain);
        gain.connect(comp);
        comp.connect(dest);
        mediaStream = dest.stream;
      } else {
        mediaStream = rawMic;
      }
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        throw new Error('目前瀏覽器（如手機 Safari）不支援擷取系統聲音，請切換回「🎤 僅錄麥克風」或改用電腦版 Chrome / Edge。');
      }
      const dispStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      extraStreams.push(dispStream);
      const dispAudioTracks = dispStream.getAudioTracks();
      if (!dispAudioTracks.length) {
        dispStream.getTracks().forEach(t => t.stop());
        throw new Error('未偵測到系統音訊！請在瀏覽器分享視窗中務必勾選「分享分頁音訊」或「分享系統音訊」。');
      }
      if (srcMode === 'system') {
        mediaStream = new MediaStream(dispAudioTracks);
      } else {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: !whisperOn, autoGainControl: true } });
        extraStreams.push(micStream);
        mixCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (mixCtx.state === 'suspended') { try { await mixCtx.resume(); } catch {} }
        const dest = mixCtx.createMediaStreamDestination();
        mixCtx.createMediaStreamSource(new MediaStream(dispAudioTracks)).connect(dest);
        const micNode = mixCtx.createMediaStreamSource(micStream);
        if (whisperOn) {
          const gain = mixCtx.createGain();
          gain.gain.value = 3.2;
          const comp = mixCtx.createDynamicsCompressor();
          micNode.connect(gain);
          gain.connect(comp);
          comp.connect(dest);
        } else {
          micNode.connect(dest);
        }
        mediaStream = dest.stream;
      }
    }
    const cleanupExtraFn = () => {
      extraStreams.forEach(s => { try { s.getTracks().forEach(t => t.stop()); } catch {} });
      extraStreams = [];
      if (mixCtx) { try { mixCtx.close(); } catch {} mixCtx = null; }
    };
    mediaStream._cleanupExtra = cleanupExtraFn;
    chunks = []; liveTranscript = ''; isCancelled = false; isPaused = false; recStartMs = Date.now();
    const pcm16Chunks = [];
    let pcm16TotalSamples = 0;
    let preCommittedSamples = 0;
    const prepolishTasks = [];
    const buildModePrompt = () => {
      const lang = LANGUAGES.find(l => l.id === document.getElementById('targetLang').value) || LANGUAGES[0];
      const bi = document.getElementById('chkBilingual').checked;
      const styleId = document.getElementById('stylePreset').value || 'natural';
      const styleDesc = STYLE_MAP[styleId] || STYLE_MAP.natural;
      const polishId = document.getElementById('polishLevel')?.value || 'medium';
      const antiAiRule = (styleId !== 'polite_business' && styleId !== 'medical_formal')
        ? '【去 AI 腔與微語氣保留】嚴禁無故冒出「總而言之、值得注意的是、此外、然而、綜上所述、不僅如此、不勝感激」等典型 AI 公文翻譯腔連接詞；忠實保留說話者原本的口語溫度、情緒起伏、台灣日常用語（如「超扯、先這樣、好喔、沒關係」）、反問與真人打字節奏，絕不過度正經或像作文。'
        : '【去 AI 腔】避免空洞冗長的 AI 套話與過度客套，維持精煉、真實、自然的台灣職場／醫療專業口吻。';
      const POLISH_MAP = {
        verbatim: '【潤稿強度：逐字稿】忠實逐字保留使用者實際說出的字詞、語氣與語序，不要改寫句型或刪減口語表現，僅補上正確標點符號與詞庫校正。',
        light: '【潤稿強度：輕度修正】僅刪除明顯贅詞（嗯、啊、那個、um、uh）、口吃與講錯自我修正處，完整保留原句結構與語序。',
        medium: '【潤稿強度：中度整理】去除口語贅詞與重複，適度梳理跳躍或倒裝的句子、補上自然連接詞與分段，完整保留所有資訊重點。',
        heavy: '【潤稿強度：重度重寫】即使口語非常凌亂或前後跳題，請主動重組邏輯脈絡、去蕪存菁並潤飾為結構清晰流暢的書面段落（不可編造事實）。',
      };
      const polishDesc = POLISH_MAP[polishId] || POLISH_MAP.medium;
      let sys = '', userTxt = '';
      if (mode === 'dictate') {
        if (polishId === 'verbatim') {
          sys = `你是中英雙語自動識別・原語言忠實逐字轉錄語音輸入引擎。**嚴格依照使用者實際說出的語言輸出**（絕對禁止私自翻譯）：說中文（或中英夾雜）時中文部分一律使用台灣繁體中文（zh-TW）與全形標點；說整句或整段英文時必須完整輸出英文原文與標準英文半形標點。${polishDesc} 本次為逐字稿最高優先模式：嚴禁刪減口語詞彙、嚴禁重組句型，並完全忽略任何輸出語氣或條列改寫設定，僅補上正確標點符號與詞庫校正。只輸出最終文字。${buildVocabPrompt()}${buildCustomInst()}`;
        } else {
          sys = `你是中英雙語自動識別・原語言忠實轉錄語音輸入引擎（類似 Typeless）。**嚴格依照使用者實際說出的語言輸出**（絕對禁止私自翻譯）：說中文（或中英夾雜）時中文部分一律使用台灣繁體中文（zh-TW）與全形標點；說整句或整段英文時**必須完整輸出英文原文**與標準英文半形標點，**絕對不可把英文翻譯成中文**！若講到一半反悔或自我更正（如「約星期二…喔不對改星期三兩點」），請清除整個猶豫過程只留最終定案意圖；若口述出現明顯列舉（第一、第二、步驟…）請自動換行條列。只輸出最終文字。中文數字規範：概數、成語、星期用中文數字，時間、日期、金額、劑量、單位用阿拉伯數字。語氣：${styleDesc} ${polishDesc} ${antiAiRule}${buildVocabPrompt()}${buildContextPrompt()}${buildCustomInst()}`;
        }
        userTxt = '請依說話者實際使用的語言，將這段語音從頭到尾完整轉為乾淨流暢的文字（說中文輸出台灣繁體中文，說英文直接輸出英文原文、絕不可翻譯成中文），切勿遺漏前半段任何句子。';
      } else if (mode === 'translate') {
        sys = `Translate spoken input directly into ${lang.prompt}. Strip filler words, repetitions, and discarded mid-sentence self-corrections (translate only the final intended meaning). Apply tone and rewrite depth: ${styleDesc} ${polishDesc} Auto-format spoken lists or steps cleanly. ${bi ? 'Output cleaned Traditional Chinese (Taiwan) first, then a newline, then the translation.' : 'Output ONLY the translation.'}${buildVocabPrompt()}${buildCustomInst()}`;
        userTxt = 'Translate and polish this speech according to the target tone and rewrite level.';
      } else if (mode === 'edit') {
        if (editSourceText) {
          sys = `你是台灣繁體中文精準語音改寫助手（Speak-to-Edit）。請區分兩種指令：(1) 局部微調（如改時間、改字詞、加標點）：採最小改動原則，只改指定處、其餘原文原封不動；(2) 整段重寫／換語氣／摘要／翻譯：依指令重構語氣與結構並保留所有關鍵事實與數據。只輸出最終文字，不加任何說明。${buildVocabPrompt()}${buildCustomInst()}`;
          userTxt = `以下是需要改寫的原文：\n${editSourceText}\n\n請依照語音指令改寫上述原文。`;
        } else {
          sys = `你是全能的「語音指令即時撰寫助手（Ask Anything）」。使用者未提供原文，正在口述撰寫、草擬、條列或問答指令。預設語氣偏好：${styleDesc} ${antiAiRule} 若語音指令明確指定其他語言或語氣，請以指令為優先。直接輸出可直接貼上使用的最終成品文字，絕對不要加上「好的，以下是…」等寒暄或 Markdown 外框。${buildVocabPrompt()}${buildCustomInst()}`;
          userTxt = '請直接執行這段語音中的撰寫、草擬或問答指令，只輸出最終成品文字。';
        }
      } else if (mode === 'summary') {
        sys = `你是台灣繁體中文重點摘要專家，請整理為【核心結論】【重點條列】【待辦事項】，只輸出結果。${buildVocabPrompt()}${buildCustomInst()}`;
        userTxt = '請將這段語音整理為重點摘要。';
      } else if (mode === 'soap') {
        sys = `你是台灣臨床醫療病歷整理助手，請將口述內容整理為標準繁體中文 SOAP 格式（S 主訴／O 客觀檢查／A 評估診斷／P 處置計畫），未提及欄位標示「無特別提及」。${buildVocabPrompt()}${buildCustomInst()}`;
        userTxt = '請整理為醫療 SOAP 病歷格式。';
      } else if (mode === 'email') {
        sys = `你是台灣商務書信專家，請將口述內容潤飾為得體完整的繁體中文 Email（含主旨與正文），只輸出 Email 內容。${buildVocabPrompt()}${buildCustomInst()}`;
        userTxt = '請整理為正式商務 Email。';
      }
      return { lang, bi, sys, userTxt };
    };
    const concatPcmSlice = (startSample, endSample) => {
      const len = Math.max(0, endSample - startSample);
      const res = new Int16Array(len);
      let cur = 0, outPos = 0;
      for (const ch of pcm16Chunks) {
        const chEnd = cur + ch.length;
        if (chEnd > startSample && cur < endSample) {
          const s0 = Math.max(0, startSample - cur);
          const s1 = Math.min(ch.length, endSample - cur);
          res.set(ch.subarray(s0, s1), outPos);
          outPos += (s1 - s0);
        }
        cur = chEnd;
        if (cur >= endSample) break;
      }
      return res;
    };

    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const recInstance = mime ? new MediaRecorder(mediaStream, { mimeType: mime }) : new MediaRecorder(mediaStream);
    mediaRec = recInstance;
    recInstance.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recInstance.onstop = async () => {
      cleanupExtraFn();
      if (isCancelled) { st.className = 'status'; st.textContent = '已取消錄音。'; return; }
      const durSec = ((Date.now() - recStartMs) / 1000).toFixed(1);
      const actualMime = (recInstance.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
      const blob = new Blob(chunks, { type: actualMime });
      if (!state.apiKey) {
        if (liveTranscript) {
          applyFinalVoiceOutput(normalizeCjkSpacing(liveTranscript), mode, Number(durSec));
          st.className = 'status ok';
          st.textContent = `✅ 瀏覽器免費即時辨識完成（${durSec}s，填入 Gemini Key 可開啟 AI 精修）。`;
        } else {
          st.className = 'status err';
          st.textContent = '請先至「☁️ 紀錄／同步／設定」填入 Gemini API Key！';
        }
        return;
      }
      st.className = 'status';
      st.textContent = '✨ Gemini AI 串流精修中...';
      try {
        const { lang, bi, sys, userTxt } = buildModePrompt();
        const fastDictateNoThink = mode === 'dictate' && (document.getElementById('polishLevel')?.value || 'medium') !== 'heavy';
        let finalTxt = '';
        if (prepolishTasks.length > 0 && (mode === 'dictate' || mode === 'translate')) {
          try {
            const tailArr = concatPcmSlice(preCommittedSamples, pcm16TotalSamples);
            let tailTxt = '';
            if (hasVoicedInt16(tailArr)) {
              const tailB64 = await blobToBase64(encodeInt16ToWavBlob(tailArr, 16000));
              tailTxt = await callGeminiStream(
                [{ inlineData: { mimeType: 'audio/wav', data: tailB64 } }, { text: userTxt }],
                sys,
                partial => { out.value = partial; }
              );
            }
            const prefixTexts = await Promise.all(prepolishTasks);
            finalTxt = joinPolishedWebSegments([...prefixTexts, tailTxt], mode, lang.id, bi);
          } catch {
            finalTxt = '';
          }
        }
        if (!finalTxt) {
          const CHUNK_SEC = 60;
          const SPLIT_THRESHOLD_SAMPLES = 16000 * (CHUNK_SEC + 30); // > 90 秒自動分段
          if (pcm16TotalSamples > SPLIT_THRESHOLD_SAMPLES) {
            const chunkSamples = 16000 * CHUNK_SEC;
            const totalChunks = Math.ceil(pcm16TotalSamples / chunkSamples);
            const partTexts = [];
            const actionLabel = mode === 'translate' ? '長錄音分段翻譯中' : '長錄音分段處理中';
            for (let idx = 0; idx < totalChunks; idx++) {
              const s0 = idx * chunkSamples;
              const s1 = Math.min(pcm16TotalSamples, s0 + chunkSamples);
              if (s1 - s0 < 16000 * 0.2 && partTexts.length > 0) break;
              st.textContent = `✨ ${actionLabel}（${idx + 1}/${totalChunks}）...`;
              const sliceArr = concatPcmSlice(s0, s1);
              const sliceB64 = await blobToBase64(encodeInt16ToWavBlob(sliceArr, 16000));
              const prevJoined = (mode === 'dictate' || mode === 'translate')
                ? joinPolishedWebSegments(partTexts, mode, lang.id, bi)
                : partTexts.join('\n\n');
              const chunkSys = prevJoined
                ? `${sys}\n\n[前一段剛說完的內容（請自然銜接語氣與專有名詞，切勿重複輸出）]\n${prevJoined.slice(-240)}`
                : sys;
              const part = await callGeminiStream(
                [{ inlineData: { mimeType: 'audio/wav', data: sliceB64 } }, { text: userTxt }],
                chunkSys,
                partial => {
                  const previewList = [...partTexts, partial];
                  out.value = (mode === 'dictate' || mode === 'translate')
                    ? joinPolishedWebSegments(previewList, mode, lang.id, bi)
                    : previewList.join('\n\n');
                  syncVoiceOutputView(out, true);
                },
                fastDictateNoThink
              );
              if (part && part.trim()) partTexts.push(part.trim());
            }
            finalTxt = (mode === 'dictate' || mode === 'translate')
              ? joinPolishedWebSegments(partTexts, mode, lang.id, bi)
              : partTexts.join('\n\n');
          } else {
            const b64 = await blobToBase64(blob);
            const parts = [{ inlineData: { mimeType: actualMime, data: b64 } }, { text: userTxt }];
            finalTxt = await callGeminiStream(parts, sys, partial => {
              out.value = partial;
              syncVoiceOutputView(out, true);
            }, fastDictateNoThink);
          }
        }
        if (!finalTxt) {
          st.className = 'status err';
          st.textContent = '未辨識出有效語音，請再試一次。';
          return;
        }
        applyFinalVoiceOutput(finalTxt, mode, Number(durSec));
        if (mode === 'translate' && document.getElementById('chkAutoSpeak').checked) {
          const toSpeak = (lang.id === 'nan_tw')
            ? (extractTailoForTts(finalTxt) || finalTxt)
            : (bi ? (finalTxt.split('\n').map(s => s.trim()).filter(Boolean).slice(1).join('\n') || finalTxt) : finalTxt);
          speakText(toSpeak, lang.id);
        }
        st.className = 'status ok';
        st.textContent = `✅ 完成（${durSec}s）· 已自動複製到剪貼簿，可直接貼上！`;
      } catch (err) {
        st.className = 'status err';
        st.textContent = '❌ ' + err.message;
      }
    };
    recInstance.start(250);
    isVoiceRec = true;
    btn.textContent = '停止語音輸入';
    btn.classList.remove('btn-primary'); btn.classList.add('btn-danger');
    document.getElementById('btnVoicePause').style.display = 'inline-flex';
    document.getElementById('btnVoicePause').textContent = '⏸ 暫停';
    document.getElementById('btnVoiceCancel').style.display = 'inline-flex';
    document.getElementById('waveWrap').classList.add('active');
    document.getElementById('waveWrap').classList.remove('paused');
    document.getElementById('waveBadge').textContent = '聆聽中';
    st.className = 'status';
    st.textContent = '🎙 錄音中... 說完再按一次按鈕（或 Alt+Space）精修';

    // Web Audio waveform + Gemini Live PCM16 stream + Background Long-Speech Pre-Polisher
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') { try { await audioCtx.resume(); } catch {} }
    const src = audioCtx.createMediaStreamSource(mediaStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    drawWave();

    const useLiveWs = document.getElementById('chkLiveWs').checked;
    const needPcmCapture = !!state.apiKey;
    if (useLiveWs && state.apiKey && mode !== 'edit') {
      const vocabTerms = state.vocab.map(v => v.term).filter(Boolean);
      liveWs = new WebGeminiLiveClient(state.apiKey, vocabTerms, txt => {
        if (!isVoiceRec || isPaused) return;
        liveTranscript = txt;
        out.value = txt;
        syncVoiceOutputView(out, true);
        document.getElementById('waveBadge').textContent = '即時串流中';
      });
      liveWs.start();
    } else if (useLiveWs && mode !== 'edit') {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        let srCommitted = '';
        const startSr = () => {
          liveRec = new SR();
          liveRec.lang = 'zh-TW'; liveRec.interimResults = true; liveRec.continuous = true;
          liveRec.onresult = e => {
            if (isPaused) return;
            let sessionTxt = '';
            for (let i = 0; i < e.results.length; i++) sessionTxt += e.results[i][0].transcript;
            liveTranscript = normalizeCjkSpacing((srCommitted ? srCommitted + ' ' : '') + sessionTxt);
            if (liveTranscript) {
              out.value = liveTranscript;
              syncVoiceOutputView(out, true);
            }
          };
          liveRec.onend = () => {
            if (isVoiceRec && !isPaused && !isCancelled) {
              srCommitted = liveTranscript;
              try { startSr(); } catch {}
            }
          };
          try { liveRec.start(); } catch {}
        };
        startSr();
      }
    }
    if (needPcmCapture) {
      scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
      src.connect(scriptNode);
      scriptNode.connect(audioCtx.destination);
      scriptNode.onaudioprocess = e => {
        if (!isVoiceRec || isPaused) return;
        const pcm16 = downsampleToInt16(e.inputBuffer.getChannelData(0), audioCtx.sampleRate);
        pcm16Chunks.push(pcm16);
        pcm16TotalSamples += pcm16.length;
        if (liveWs) liveWs.feedPcm16(pcm16);
      };
      // 停用 28 秒背景切段預處理：結束錄音一律送出 100% 完整未切割音檔給 Gemini 原生串流精修，徹底杜絕長文只輸出最後一句。
    }
  } catch (err) {
    extraStreams.forEach(s => { try { s.getTracks().forEach(t => t.stop()); } catch {} });
    if (mixCtx) { try { mixCtx.close(); } catch {} }
    cleanupAudioGraph();
    st.className = 'status err';
    st.textContent = '無法存取麥克風：' + err.message;
  }
}

function toggleVoicePause() {
  if (!isVoiceRec || !mediaRec) return;
  const btn = document.getElementById('btnVoicePause');
  if (!isPaused) {
    isPaused = true;
    try { if (mediaRec.state === 'recording') mediaRec.pause(); } catch {}
    btn.textContent = '▶ 繼續錄音';
    document.getElementById('waveWrap').classList.add('paused');
    document.getElementById('waveBadge').textContent = '已暫停';
  } else {
    isPaused = false;
    try { if (mediaRec.state === 'paused') mediaRec.resume(); } catch {}
    btn.textContent = '⏸ 暫停';
    document.getElementById('waveWrap').classList.remove('paused');
    document.getElementById('waveBadge').textContent = '聆聽中';
  }
}

function cancelVoiceRecord() {
  if (!isVoiceRec) return;
  isCancelled = true; isVoiceRec = false; isPaused = false;
  const btn = document.getElementById('btnVoiceRec');
  btn.textContent = '開始語音輸入';
  btn.classList.remove('btn-danger'); btn.classList.add('btn-primary');
  if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
  cleanupAudioGraph();
}

async function autoCopyToClipboard(txt) {
  const clean = (txt || '').trim();
  if (!clean) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = clean;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function applyFinalVoiceOutput(text, mode, durSec) {
  const out = document.getElementById('voiceOutput');
  // Check snippet trigger match (ignoring trailing punctuation added by AI polish)
  let finalOut = text;
  const normSpeech = text.trim().replace(/[。？！，、.!?,]+$/g, '').trim();
  const trigMatch = state.snippets.find(s => s.trigger && s.trigger.trim().replace(/[。？！，、.!?,]+$/g, '').trim() === normSpeech);
  if (trigMatch) { finalOut = expandSnippetVariables(trigMatch.content); showToast(`⚡ 已展開片語「${trigMatch.trigger}」`); }
  state.prevOutput = state.lastOutput;
  state.lastOutput = finalOut;
  out.value = finalOut;
  syncVoiceOutputView(out, true);
  if ((finalOut || '').trim()) {
    autoCopyToClipboard(finalOut).then(ok => {
      if (ok && !trigMatch) showToast('📋 已自動複製到剪貼簿');
    });
  }
  if (!document.getElementById('chkIncognito').checked) {
    const langId = document.getElementById('targetLang').value;
    const normNew = (finalOut || '').trim().replace(/\s+/g, ' ');
    let wasStarred = false;
    if (normNew) {
      lastSameSessionText = finalOut.trim().slice(0, 240);
      lastSameSessionTs = Date.now();
      state.history = state.history.filter(old => {
        const same = (old.output_text || '').trim().replace(/\s+/g, ' ') === normNew;
        if (same && old.starred) wasStarred = true;
        return !same;
      });
    }
    state.history.unshift({
      id: Date.now().toString(36),
      created_at: new Date().toLocaleString('zh-TW'),
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      mode: mode === 'translate' ? `translate:${langId}` : mode,
      output_text: finalOut,
      duration_sec: durSec || 0,
      model: state.apiKey ? `gemini:${state.model}` : 'browser:speech',
      starred: wasStarred
    });
    state.history = state.history.slice(0, 500);
    saveState();
  }
}

// ---------- Quick-Fix Actions + Auto-Learn Correction Watcher ----------
function undoVoiceOutput() {
  const out = document.getElementById('voiceOutput');
  if (!state.prevOutput && !state.lastOutput) return showToast('目前沒有可復原的內容');
  const tmp = out.value;
  out.value = state.prevOutput || '';
  state.prevOutput = tmp;
  showToast('↩ 已復原上一版內容');
}
function clearVoiceOutput() {
  const out = document.getElementById('voiceOutput');
  state.prevOutput = out.value;
  out.value = '';
  dismissLearnedVocab();
}
async function quickRewrite(action) {
  const out = document.getElementById('voiceOutput');
  const src = out.value.trim();
  if (!src) return showToast('請先有文字再執行快修');
  const st = document.getElementById('voiceStatus');
  const lang = LANGUAGES.find(l => l.id === document.getElementById('targetLang').value) || LANGUAGES[0];
  const map = {
    formal: '請將以下文字改寫為更正式、得體、精準的台灣繁體中文書面語，只輸出結果：',
    casual: '請將以下文字改寫為更親切自然、輕鬆好讀的台灣繁體中文口語，只輸出結果：',
    bullets: '請將以下文字精簡整理為清晰的繁體中文重點條列，只輸出結果：',
    translate: `Translate the following text into ${lang.prompt}. Output ONLY the translation:`
  };
  state.prevOutput = src;
  st.className = 'status'; st.textContent = '✨ 快修處理中...';
  try {
    const res = await callGeminiStream(
      [{ text: `${map[action]}\n\n${src}` }],
      `你是台灣繁體中文文字快修專家，只輸出改寫後的最終文字。${buildVocabPrompt()}`,
      p => { out.value = p; }
    );
    if (res) {
      state.lastOutput = res; out.value = res; st.className = 'status ok'; st.textContent = '✅ 快修完成（可點「↩ 復原」回到上一版）';
      if (action === 'translate' && document.getElementById('chkAutoSpeak').checked) {
        speakText(res, lang.id);
      }
    }
  } catch (err) { st.className = 'status err'; st.textContent = '❌ ' + err.message; }
}

let learnTimer = null;
document.getElementById('voiceOutput').addEventListener('input', () => {
  if (!state.lastOutput || isVoiceRec) return;
  clearTimeout(learnTimer);
  learnTimer = setTimeout(() => {
    const cur = document.getElementById('voiceOutput').value.trim();
    const pairs = extractVocabCorrections(state.lastOutput, cur);
    if (pairs.length) {
      const [wrong, right] = pairs[0];
      state.pendingLearn = { wrong, right };
      document.getElementById('learnDiffText').textContent = `原辨識「${wrong}」 ➔ 改為「${right}」`;
      document.getElementById('btnAcceptLearn').textContent = `✅ 記住「${right.slice(0, 10)}」進詞庫`;
      document.getElementById('learnBanner').classList.add('show');
    }
  }, 1300);
});

function acceptLearnedVocab() {
  if (!state.pendingLearn) return;
  const { wrong, right } = state.pendingLearn;
  upsertVocab(right, wrong, '自動學習');
  state.lastOutput = document.getElementById('voiceOutput').value.trim();
  dismissLearnedVocab();
  showToast(`✅ 已永久記住：${wrong} ➔ ${right}`);
}
function dismissLearnedVocab() {
  state.pendingLearn = null;
  document.getElementById('learnBanner').classList.remove('show');
}

// ---------- Interpreter ----------
let interpRec = null, interpSide = '', interpChunks = [];
async function toggleInterp(side) {
  const btn = document.getElementById('btnInterp' + side);
  const st = document.getElementById('interpStatus');
  if (interpRec) {
    const prevSide = interpSide;
    const prevBtn = document.getElementById('btnInterp' + prevSide);
    const recToStop = interpRec;
    interpRec = null; interpSide = '';
    if (prevBtn) {
      prevBtn.textContent = prevSide === 'A' ? '我方開始說話' : '對方開始說話';
      prevBtn.classList.remove('btn-danger', 'btn-teal'); prevBtn.classList.add('btn-primary');
    }
    try { if (recToStop.state !== 'inactive') recToStop.stop(); } catch {}
    if (prevSide === side) return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunksLocal = [];
    interpChunks = chunksLocal; interpSide = side;
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const recLocal = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    interpRec = recLocal;
    recLocal.ondataavailable = e => { if (e.data.size > 0) chunksLocal.push(e.data); };
    recLocal.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      st.textContent = '✨ 口譯中...';
      try {
        const actualMime = (recLocal.mimeType || 'audio/mp4').split(';')[0] || 'audio/mp4';
        const b64 = await blobToBase64(new Blob(chunksLocal, { type: actualMime }));
        const target = LANGUAGES.find(l => l.id === document.getElementById('interpLang').value) || LANGUAGES[0];
        const targetDesc = side === 'A' ? target.prompt : 'natural Traditional Chinese (Taiwan zh-TW)';
        const sys = `You are a face-to-face interpreter. Output line 1 as cleaned original transcript, line 2 as natural translation into ${targetDesc}. No labels or extra commentary.${buildVocabPrompt()}`;
        const outEl = document.getElementById('interpOut' + side);
        const res = await callGeminiStream(
          [{ inlineData: { mimeType: actualMime, data: b64 } }, { text: 'Interpret this speech.' }],
          sys,
          p => { outEl.value = p; }
        );
        const lines = res.split('\n').map(s => s.trim()).filter(Boolean);
        const transPart = (side === 'A' && target.id === 'nan_tw')
          ? (extractTailoForTts(res) || res)
          : (lines.length >= 2 ? lines.slice(1).join('\n') : res);
        outEl.dataset.trans = transPart;
        if (document.getElementById('chkInterpAutoSpeak').checked) {
          speakText(transPart, side === 'A' ? target.id : 'zh_tw');
        }
        st.className = 'status ok'; st.textContent = '✅ 口譯完成！';
      } catch (err) { st.className = 'status err'; st.textContent = '❌ ' + err.message; }
    };
    recLocal.start();
    btn.textContent = '結束說話並口譯';
    btn.classList.remove('btn-primary', 'btn-teal'); btn.classList.add('btn-danger');
    st.className = 'status'; st.textContent = `${side === 'A' ? '我方' : '對方'}聆聽中...`;
  } catch (err) { st.className = 'status err'; st.textContent = '無法存取麥克風：' + err.message; }
}

// ---------- Interpreter Font Zoom ----------
const INTERP_FONT_DEFAULT = 20;
function applyInterpFont(px) {
  const clamped = Math.max(14, Math.min(64, Math.round(Number(px) || INTERP_FONT_DEFAULT)));
  document.documentElement.style.setProperty('--interp-font', clamped + 'px');
  const lbl = document.getElementById('interpFontLabel');
  if (lbl) lbl.textContent = clamped + 'px';
  try { localStorage.setItem('ttw_interp_font_px', String(clamped)); } catch {}
}
function adjustInterpFont(delta) {
  let cur = INTERP_FONT_DEFAULT;
  try { cur = Number(localStorage.getItem('ttw_interp_font_px')) || INTERP_FONT_DEFAULT; } catch {}
  applyInterpFont(cur + delta);
}
function resetInterpFont() {
  applyInterpFont(INTERP_FONT_DEFAULT);
}
(function initInterpFont() {
  let saved = INTERP_FONT_DEFAULT;
  try { saved = Number(localStorage.getItem('ttw_interp_font_px')) || INTERP_FONT_DEFAULT; } catch {}
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => applyInterpFont(saved));
  } else {
    applyInterpFont(saved);
  }
})();

// Audio / SRT / Preview Engine moved to srt-engine.js

