// Typeless TW Web v3.0.2 — Cross-Browser Dual-Track Teleprompter Voice Controller
// Priority: WebAudio AI Stream (Deepgram Nova-3 WS / Gemini Live WS + 1.05s Groq/Deepgram/Gemini REST window)
// Fallback: 0-Token SpeechRecognition (with 2.5s onstart watchdog + 4.5s zero-result detector for Doubao/Brave)
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') root.WebTeleprompterVoice = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function _getTrackModel(trackId, idx, fallback) {
    try {
      const mc = typeof WebModelCatalog !== 'undefined' ? WebModelCatalog : (typeof globalThis !== 'undefined' ? globalThis.WebModelCatalog : null);
      const arr = mc?.getSpecialTrackModels?.(trackId) || [];
      return arr[idx] || arr[0] || fallback;
    } catch { return fallback; }
  }
  function _getGeminiTierModel(tier, fallback) {
    try {
      const mc = typeof WebModelCatalog !== 'undefined' ? WebModelCatalog : (typeof globalThis !== 'undefined' ? globalThis.WebModelCatalog : null);
      return mc?.resolveTierTargetModel?.('gemini', tier) || fallback;
    } catch { return fallback; }
  }
  function _buildDeepgramWsUrl() {
    const mdl = _getTrackModel('deepgram_stt_chain', 0, 'nova-3');
    return `wss://api.deepgram.com/v1/listen?model=${encodeURIComponent(mdl)}&language=zh-TW&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&smart_format=true`;
  }
  const BUILTIN_HALLUCINATIONS = new Set([
    '謝謝觀看', '感謝觀看', '謝謝收看', '感謝收看', '請訂閱', '訂閱頻道',
    '字幕由社區提供', 'thankyouforwatching', 'thanksforwatching', 'pleasesubscribe', 'you',
  ]);

  function _cleanRestText(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (typeof filterHallucination === 'function') s = filterHallucination(s);
    const norm = s.toLowerCase().replace(/[\s，。！？、,.!?;:]/g, '');
    if (!norm || BUILTIN_HALLUCINATIONS.has(norm)) return '';
    if (typeof HALLUCINATIONS !== 'undefined' && HALLUCINATIONS.has(norm)) return '';
    return s;
  }

  function _rmsMeter(rms) {
    const level = Math.max(0, Math.min(5, Math.round(rms * 55)));
    return '▮'.repeat(level) + '▯'.repeat(5 - level);
  }

  function _buildWavFromInt16(int16Arr, sr = 16000) {
    if (typeof encodeInt16ToWavBlob === 'function') return encodeInt16ToWavBlob(int16Arr, sr);
    const buf = new ArrayBuffer(44 + int16Arr.byteLength), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + int16Arr.byteLength, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, int16Arr.byteLength, true);
    new Int16Array(buf, 44).set(int16Arr);
    return new Blob([buf], { type: 'audio/wav' });
  }

  async function _int16ToWavBase64(int16Arr, sr = 16000) {
    const blob = _buildWavFromInt16(int16Arr, sr);
    if (typeof blobToBase64 === 'function') {
      try { return await blobToBase64(blob); } catch {}
    }
    const ab = await blob.arrayBuffer();
    const u8 = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function createTeleprompterVoiceController(hooks) {
    let activeTrack = '';
    let srRec = null, srRestartTimer = 0, srWatchdog = 0, srZeroTimer = 0, srFatal = false;
    let aiWs = null, dgWs = null, dgConnected = false, dgCommitted = [];
    let aiCtx = null, aiStream = null, aiPcmHandle = null;
    let restTimer = 0, restBusy = false, ring = [], ringLen = 0;
    let lastWsTextAt = 0, lastRms = 0, voicedChunks = 0, lastMeterAt = 0;
    let noThinkUnsupported = false;
    let sessionId = 0;

    const getKeys = () => (hooks.getKeys ? hooks.getKeys() : {}) || {};
    const hasAnyKey = () => {
      if (typeof hooks.hasAnyAiKey === 'function') return Boolean(hooks.hasAnyAiKey());
      const k = getKeys();
      return Boolean((k.apiKey || '').trim() || (k.groqKey || '').trim() || (k.deepgramKey || '').trim() || (k.openaiKey || '').trim());
    };
    const isAlive = (sid) => sid === sessionId && (!hooks.isPlaying || hooks.isPlaying());

    function _stopSr() {
      if (srWatchdog) { clearTimeout(srWatchdog); srWatchdog = 0; }
      if (srZeroTimer) { clearTimeout(srZeroTimer); srZeroTimer = 0; }
      if (srRestartTimer) { clearTimeout(srRestartTimer); srRestartTimer = 0; }
      if (srRec) {
        try { srRec.onstart = null; srRec.onresult = null; srRec.onerror = null; srRec.onend = null; srRec.stop(); } catch {}
        srRec = null;
      }
    }

    function _stopAi() {
      if (restTimer) { clearInterval(restTimer); restTimer = 0; }
      restBusy = false; ring = []; ringLen = 0; voicedChunks = 0; lastRms = 0;
      dgConnected = false; dgCommitted = [];
      if (dgWs) { try { dgWs.onclose = null; dgWs.onmessage = null; dgWs.close(1000, 'done'); } catch {} dgWs = null; }
      if (aiWs) { try { aiWs.stop(); } catch {} aiWs = null; }
      if (aiPcmHandle) { try { aiPcmHandle.disconnect(); } catch {} aiPcmHandle = null; }
      if (aiCtx) { try { aiCtx.close(); } catch {} aiCtx = null; }
      if (aiStream) { try { aiStream.getTracks().forEach(t => t.stop()); } catch {} aiStream = null; }
    }

    function stop() {
      sessionId++;
      activeTrack = '';
      _stopSr();
      _stopAi();
    }

    function _mergeRingInt16() {
      const merged = new Int16Array(ringLen);
      let off = 0;
      for (const ch of ring) { merged.set(ch, off); off += ch.length; }
      return merged;
    }

    async function _callGeminiAudioSnapshot(int16Arr, keys, hint) {
      const b64 = await _int16ToWavBase64(int16Arr, 16000);
      const primary = _getGeminiTierModel('fast', 'gemini-flash-lite-latest');
      const fallback = (keys.model && keys.model !== primary && !/^gemini-transcribe/i.test(keys.model))
        ? keys.model
        : _getGeminiTierModel('balanced', 'gemini-flash-latest');
      const promptTxt = `只逐字輸出這段音訊實際聽到的繁體中文或英文（不加標點說明或回覆）。若無清晰人聲請回傳空字串。${hint ? `背景專有名詞參考：${hint}` : ''}`;

      const tryCall = async (model, allowNoThink) => {
        const genCfg = { temperature: 0.0, maxOutputTokens: 80 };
        if (allowNoThink && !noThinkUnsupported && String(model).includes('flash')) {
          genCfg.thinkingConfig = { thinkingBudget: 0 };
        }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        return fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': keys.apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: b64 } }, { text: promptTxt }] }],
            generationConfig: genCfg,
          }),
        });
      };

      let resp = await tryCall(primary, true);
      if (!resp.ok && resp.status === 400 && !noThinkUnsupported) {
        const bodyTxt = await resp.text().catch(() => '');
        if (/thinking/i.test(bodyTxt)) {
          noThinkUnsupported = true;
          resp = await tryCall(primary, false);
        } else {
          resp = await tryCall(fallback, true);
        }
      } else if (!resp.ok && (resp.status === 404 || resp.status === 429)) {
        resp = await tryCall(fallback, true);
      }
      if (!resp.ok) return '';
      const json = await resp.json();
      const raw = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return _cleanRestText(raw);
    }

    async function _pollRestWindow(sid) {
      if (!isAlive(sid) || activeTrack !== 'ai_live' || restBusy) return;
      if (ringLen < 7200 || voicedChunks < 1 || lastRms < 0.0075) return;
      if (lastWsTextAt > 0 && (Date.now() - lastWsTextAt) < 1600) return;

      const keys = getKeys();
      const merged = _mergeRingInt16();
      const hint = String(hooks.getScriptHint?.() || '').replace(/\s+/g, ' ').trim().slice(0, 48);
      restBusy = true;
      voicedChunks = 0;

      try {
        let txt = '', label = '';
        if ((keys.groqKey || '').trim()) {
          const fd = new FormData();
          fd.append('file', _buildWavFromInt16(merged, 16000), 'tp.wav');
          fd.append('model', _getTrackModel('groq_stt_chain', 0, 'whisper-large-v3-turbo'));
          fd.append('language', 'zh');
          fd.append('response_format', 'json');
          if (hint) fd.append('prompt', hint);
          const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST', headers: { Authorization: `Bearer ${keys.groqKey}` }, body: fd,
          });
          if (resp.ok) { txt = _cleanRestText((await resp.json())?.text); label = 'Groq Whisper'; }
        }
        if (!txt && !dgConnected && (keys.deepgramKey || '').trim()) {
          const dgMdl = _getTrackModel('deepgram_stt_chain', 0, 'nova-3');
          const resp = await fetch(`https://api.deepgram.com/v1/listen?model=${encodeURIComponent(dgMdl)}&language=zh-TW&smart_format=true`, {
            method: 'POST',
            headers: { Authorization: `Token ${keys.deepgramKey}`, 'Content-Type': 'audio/wav' },
            body: _buildWavFromInt16(merged, 16000),
          });
          if (resp.ok) {
            const j = await resp.json();
            txt = _cleanRestText(j?.results?.channels?.[0]?.alternatives?.[0]?.transcript);
            label = 'Deepgram AI';
          }
        }
        if (!txt && (keys.openaiKey || '').trim()) {
          const base = (keys.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
          const fd = new FormData();
          fd.append('file', _buildWavFromInt16(merged, 16000), 'tp.wav');
          fd.append('model', _getTrackModel('openai_stt_chain', 0, 'gpt-4o-mini-transcribe'));
          fd.append('language', 'zh');
          if (hint) fd.append('prompt', hint);
          const resp = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${keys.openaiKey}` }, body: fd });
          if (resp.ok) { txt = _cleanRestText((await resp.json())?.text); label = 'OpenAI STT'; }
        }
        if (!txt && (keys.apiKey || '').trim()) {
          txt = await _callGeminiAudioSnapshot(merged, keys, hint);
          label = 'Gemini AI';
        }
        if (txt && isAlive(sid) && activeTrack === 'ai_live') {
          hooks.onHeardAlternatives([txt], label || 'AI 跟讀');
        }
      } catch {} finally {
        restBusy = false;
      }
    }

    function _startDeepgramWs(dgKey, sid) {
      try {
        const ws = new WebSocket(_buildDeepgramWsUrl(), ['token', dgKey]);
        dgWs = ws;
        ws.onopen = () => { if (isAlive(sid)) dgConnected = true; };
        ws.onmessage = (ev) => {
          if (!isAlive(sid) || activeTrack !== 'ai_live') return;
          try {
            const obj = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
            if (obj?.type !== 'Results') return;
            const tr = String(obj?.channel?.alternatives?.[0]?.transcript || '').trim();
            if (!tr) return;
            lastWsTextAt = Date.now();
            if (obj.is_final || obj.speech_final) {
              dgCommitted.push(tr);
              if (dgCommitted.length > 6) dgCommitted.shift();
              hooks.onHeardAlternatives([dgCommitted.join('')], 'Deepgram Live');
            } else {
              hooks.onHeardAlternatives([dgCommitted.join('') + tr], 'Deepgram Live');
            }
          } catch {}
        };
        ws.onclose = () => { dgConnected = false; };
        ws.onerror = () => { dgConnected = false; };
      } catch {}
    }

    async function _startAiStream(reasonMsg) {
      stop();
      const sid = sessionId;
      if (!hasAnyKey()) {
        hooks.onFallbackCruise?.(reasonMsg || '尚未填寫 API Key，已切回等速滾動。');
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioCompressorWeb === 'undefined') {
        hooks.onFallbackCruise?.('此環境無法開啟麥克風音訊串流，已切回等速滾動。');
        return;
      }
      activeTrack = 'ai_live';
      hooks.onStatus?.(reasonMsg ? `${reasonMsg}，正在開啟麥克風...` : '正在開啟 AI 串流麥克風...', '');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (!isAlive(sid) || activeTrack !== 'ai_live') {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        aiStream = stream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
        aiCtx = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const keys = getKeys();
        lastWsTextAt = 0;
        ring = []; ringLen = 0; voicedChunks = 0;

        let trackLabel = 'AI 語音跟讀';
        if ((keys.deepgramKey || '').trim() && typeof WebSocket !== 'undefined') {
          _startDeepgramWs(keys.deepgramKey.trim(), sid);
          trackLabel = 'Deepgram Live';
        } else if ((keys.apiKey || '').trim() && typeof WebGeminiLiveClient !== 'undefined') {
          aiWs = new WebGeminiLiveClient(keys.apiKey.trim(), [], (txt) => {
            if (!isAlive(sid) || activeTrack !== 'ai_live') return;
            lastWsTextAt = Date.now();
            hooks.onHeardAlternatives([txt], 'Gemini Live');
          });
          aiWs.start();
          trackLabel = 'Gemini AI 雙軌';
        } else if ((keys.groqKey || '').trim()) {
          trackLabel = 'Groq Whisper';
        }
        hooks.onStatus?.(`聆聽中（${trackLabel}）｜請開始照著講稿朗讀...`, 'ok');

        aiPcmHandle = await AudioCompressorWeb.attachPcm16Capture(ctx, src, (pcm16) => {
          if (!isAlive(sid) || activeTrack !== 'ai_live') return;
          let sq = 0;
          for (let i = 0; i < pcm16.length; i += 4) { const v = pcm16[i] / 32768; sq += v * v; }
          lastRms = Math.sqrt(sq / Math.max(1, Math.ceil(pcm16.length / 4)));
          if (lastRms >= 0.0075) voicedChunks++;
          if (dgWs && dgConnected && dgWs.readyState === 1) {
            try { dgWs.send(pcm16.buffer.slice(pcm16.byteOffset, pcm16.byteOffset + pcm16.byteLength)); } catch {}
          }
          if (aiWs) aiWs.feedPcm16(pcm16);
          ring.push(pcm16);
          ringLen += pcm16.length;
          const maxS = Math.floor(16000 * 2.2);
          while (ringLen > maxS && ring.length > 1) ringLen -= ring.shift().length;
          const now = Date.now();
          if (lastRms >= 0.0075 && now - lastMeterAt > 280 && (now - lastWsTextAt > 1600 || !lastWsTextAt)) {
            lastMeterAt = now;
            hooks.onStatus?.(`AI 語音跟讀收音中 ${_rmsMeter(lastRms)}｜辨識對齊中...`, 'ok');
          }
        });
        restTimer = setInterval(() => { _pollRestWindow(sid); }, 1050);
      } catch (err) {
        if (err?.name === 'NotAllowedError') {
          hooks.onPermissionDenied?.('麥克風權限被拒絕，請在瀏覽器網址列允許麥克風後重試。');
        } else {
          hooks.onFallbackCruise?.(`無法啟動 AI 串流跟讀（${err?.message || err}），已切回等速滾動。`);
        }
      }
    }

    function _noKeyHintMessage() {
      let locked = false;
      try { locked = Boolean(typeof localStorage !== 'undefined' && localStorage.getItem('ttw_api_key_enc')); } catch {}
      if (locked) {
        return '偵測到 API 金鑰目前上鎖中，請先至「同步／設定／紀錄」點「解鎖金鑰」即可啟用 AI 語音跟讀。';
      }
      return '此瀏覽器未內建免費語音辨識服務，請點右上「Google 同步」或至「同步／設定／紀錄」填入 Gemini 或 Groq 金鑰以啟用 AI 語音跟讀。';
    }

    function _startBrowserSr() {
      const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (!SR) {
        if (hasAnyKey()) _startAiStream('此瀏覽器不支援 0-Token 辨識，自動切換 AI 串流');
        else hooks.onFallbackCruise?.(_noKeyHintMessage());
        return;
      }
      stop();
      const sid = sessionId;
      activeTrack = 'sr';
      srFatal = false;
      let srStarted = false, gotAnyResult = false;

      const launch = () => {
        if (!isAlive(sid) || activeTrack !== 'sr' || srFatal) return;
        srRec = new SR();
        srRec.lang = 'zh-TW';
        srRec.interimResults = true;
        srRec.continuous = true;
        srRec.maxAlternatives = 3;
        srRec.onstart = () => {
          srStarted = true;
          if (srWatchdog) { clearTimeout(srWatchdog); srWatchdog = 0; }
          hooks.onStatus?.('聆聽中（0-Token）｜請開始照著講稿朗讀...', 'ok');
          if (!srZeroTimer && !gotAnyResult) {
            srZeroTimer = setTimeout(() => {
              if (!isAlive(sid) || activeTrack !== 'sr' || gotAnyResult) return;
              srFatal = true;
              _stopSr();
              if (hasAnyKey()) _startAiStream('瀏覽器內建 0-Token 無回應，已自動切換 AI 串流跟讀');
              else hooks.onFallbackCruise?.(_noKeyHintMessage());
            }, 4500);
          }
        };
        srRec.onresult = (e) => {
          gotAnyResult = true;
          if (!srStarted) { srStarted = true; if (srWatchdog) { clearTimeout(srWatchdog); srWatchdog = 0; } }
          if (srZeroTimer) { clearTimeout(srZeroTimer); srZeroTimer = 0; }
          const len = e?.results?.length || 0;
          if (!len) return;
          const startI = Math.max(0, len - 4);
          let prefix = '';
          for (let i = startI; i < len - 1; i++) prefix += (e.results[i]?.[0]?.transcript || '');
          const lastRes = e.results[len - 1];
          const alts = [];
          const altCnt = Math.min(3, lastRes?.length || 1);
          for (let a = 0; a < altCnt; a++) {
            const t = lastRes?.[a]?.transcript;
            if (t) alts.push((prefix + t).trim());
          }
          hooks.onHeardAlternatives(alts, '0-Token');
        };
        srRec.onerror = (e) => {
          const code = String(e?.error || '');
          if (code === 'no-speech' || code === 'aborted') return;
          if (code === 'not-allowed') {
            srFatal = true;
            hooks.onPermissionDenied?.('麥克風權限被拒絕，請在瀏覽器網址列允許麥克風後重試。');
            return;
          }
          if (['network', 'service-not-allowed', 'language-not-supported', 'audio-capture'].includes(code)) {
            srFatal = true;
            _stopSr();
            if (hasAnyKey()) _startAiStream(`0-Token 辨識不可用（${code}），已自動切換 AI 串流`);
            else hooks.onFallbackCruise?.(_noKeyHintMessage());
          }
        };
        srRec.onend = () => {
          hooks.onUtteranceReset?.();
          if (isAlive(sid) && activeTrack === 'sr' && !srFatal) {
            srRestartTimer = setTimeout(launch, 120);
          }
        };
        try { srRec.start(); } catch {
          srFatal = true;
          if (hasAnyKey()) _startAiStream('0-Token 辨識啟動失敗，已自動切換 AI 串流');
          else hooks.onFallbackCruise?.(_noKeyHintMessage());
        }
      };

      hooks.onStatus?.('正在啟動 0-Token 語音辨識...', '');
      srWatchdog = setTimeout(() => {
        if (!isAlive(sid) || activeTrack !== 'sr' || srStarted) return;
        srFatal = true;
        _stopSr();
        if (hasAnyKey()) _startAiStream('0-Token 辨識 2.5 秒無回應，已自動切換 AI 串流');
        else hooks.onFallbackCruise?.(_noKeyHintMessage());
      }, 2500);
      launch();
    }

    let tinySession = null;
    async function _startTinyAsr(sid) {
      try {
        activeTrack = 'tinyasr';
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (!isAlive(sid)) { stream.getTracks().forEach(t => t.stop()); return; }
        aiStream = stream;
        aiCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (aiCtx.state === 'suspended') await aiCtx.resume().catch(() => {});
        const hint = String(hooks.getScriptHint?.() || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        tinySession = await WebTinyAsr.createLiveSession({
          vocabText: hint,
          onPartial: (txt) => {
            if (!isAlive(sid) || activeTrack !== 'tinyasr') return;
            hooks.onHeardAlternatives([txt], '本機離線');
          },
        });
        if (!isAlive(sid)) { tinySession.cancel(); tinySession = null; return; }
        hooks.onStatus?.('本機離線跟讀已啟動（免金鑰零上傳）', 'ok');
        const src = aiCtx.createMediaStreamSource(stream);
        aiPcmHandle = await AudioCompressorWeb.attachPcm16Capture(aiCtx, src, (pcm16) => {
          if (!isAlive(sid) || activeTrack !== 'tinyasr' || !tinySession) return;
          const f32 = new Float32Array(pcm16.length);
          for (let i = 0; i < pcm16.length; i++) f32[i] = pcm16[i] / 32768;
          tinySession.pushPcmFloat32(f32);
        });
      } catch {
        tinySession = null;
        if (isAlive(sid)) {
          if (hasAnyKey()) _startAiStream('本機離線啟動失敗，已自動切換 AI 串流');
          else _startBrowserSr();
        }
      }
    }

    function start() {
      if (typeof isVoiceRec !== 'undefined' && isVoiceRec && typeof cancelVoiceRecord === 'function') {
        cancelVoiceRecord();
        if (typeof showToast === 'function') showToast('已停止主頁語音輸入，改由提詞機收音');
      }
      const sid = ++sessionId;
      const mode = hooks.getEngineMode?.() || 'auto';
      const canAi = Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia);
      const preferTiny = typeof WebTinyAsr !== 'undefined' && canAi && (
        (typeof state !== 'undefined' && state.sttPreference === 'local:tinyasr') || (mode === 'auto' && !hasAnyKey())
      );
      if (preferTiny) {
        WebTinyAsr.listInstalledPacks().then((arr) => {
          if (!isAlive(sid)) return;
          if (arr.length > 0) _startTinyAsr(sid);
          else if (mode === 'ai_live' || (mode === 'auto' && hasAnyKey())) _startAiStream('');
          else _startBrowserSr();
        }).catch(() => _startBrowserSr());
        return;
      }
      if (mode === 'ai_live' || (mode === 'auto' && hasAnyKey() && canAi)) {
        _startAiStream('');
      } else {
        _startBrowserSr();
      }
    }

    return {
      start,
      stop: () => { if (tinySession) { try { tinySession.cancel(); } catch {} tinySession = null; } stop(); },
      getActiveTrack: () => activeTrack,
    };
  }

  return { createTeleprompterVoiceController };
});
