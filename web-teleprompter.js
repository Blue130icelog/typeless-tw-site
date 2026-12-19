// Typeless TW Web v3.0.1 — Voice-Following Cloud Teleprompter
// Semi-global Banded DP aligner + pixel-accurate #tpCaretAnchor damping scroll + 0-Token SR & AI Live fallback
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const AlignerMod = (typeof WebTeleprompterAligner !== 'undefined' && WebTeleprompterAligner)
    || (typeof require === 'function' ? require('./web-teleprompter-aligner.js') : null);

  const STORE_KEY = 'ttw_teleprompter_store_v1';
  const HL_RE = /【([^【】\n]{1,40})】|\*\*([^*\n]{1,40})\*\*/g;
  const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
  const WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
  const DEFAULT_CONTENT = '大家好，歡迎體驗 Typeless TW 跨平台提詞機。\n\n現在您可以直接照著畫面【自然朗讀】，不必死背台詞。\n開啟「0-Token 語音跟讀」，就會【你快它快、你停它停】，臨時即興補充兩句也會安靜等您。\n\n講稿與電腦版、手機版透過 Google Drive 雲端雙向互通！';

  function parseTeleprompterHighlights(text) {
    const src = String(text || '');
    const tokens = [];
    let last = 0;
    HL_RE.lastIndex = 0;
    let m;
    while ((m = HL_RE.exec(src)) !== null) {
      if (m.index > last) {
        tokens.push({ text: src.slice(last, m.index), hl: false, rawStart: last, rawEnd: m.index, contentStart: last });
      }
      const pad = m[1] !== undefined ? 1 : 2;
      tokens.push({ text: m[1] || m[2] || '', hl: true, rawStart: m.index, rawEnd: m.index + m[0].length, contentStart: m.index + pad });
      last = m.index + m[0].length;
    }
    if (last < src.length) {
      tokens.push({ text: src.slice(last), hl: false, rawStart: last, rawEnd: src.length, contentStart: last });
    }
    return tokens;
  }

  function countSpokenUnits(text) {
    const cleaned = String(text || '').replace(HL_RE, (_, a, b) => a || b || '');
    return (cleaned.match(CJK_RE) || []).length + (cleaned.match(WORD_RE) || []).length * 2;
  }

  function formatReadingDuration(text, cpm = 210) {
    const units = countSpokenUnits(text);
    if (units <= 0) return '約 0 秒';
    const sec = Math.max(1, Math.round((units / Math.max(90, Math.min(420, Number(cpm) || 210))) * 60));
    if (sec < 60) return `約 ${sec} 秒`;
    const mins = Math.floor(sec / 60), rem = sec % 60;
    return rem === 0 ? `約 ${mins} 分` : `約 ${mins} 分 ${rem} 秒`;
  }

  function _getZhuyinLookup(override) {
    if (override) return override;
    if (typeof window !== 'undefined' && typeof window.getWebCnsZhuyinMap === 'function') return window.getWebCnsZhuyinMap();
    return null;
  }

  function advanceTeleprompterCursor(scriptText, currentIdx, spokenChunk, zhuyinLookup) {
    if (!AlignerMod) return currentIdx;
    const aligner = new AlignerMod.WebTeleprompterAligner(scriptText, { zhuyinLookup: _getZhuyinLookup(zhuyinLookup) });
    aligner.seekToCharIndex(currentIdx);
    const res = aligner.feedTranscript(spokenChunk);
    return res.matched && res.charIndex > currentIdx ? res.charIndex : currentIdx;
  }

  // ---------- Browser State ----------
  let _tpState = null, _tpPlaying = false, _tpVoiceFollow = false, _tpMirror = false, _tpFontPx = 30;
  let _tpSpeed = 36, _tpWidthPct = 82, _tpCursor = 0, _tpVoiceEngine = 'auto';
  let _tpAligner = null, _tpAlignerScript = null;
  let _tpScrollRaf = 0, _tpSmoothScrollTop = 0, _tpTargetScrollTop = 0, _tpProgrammaticScrollUntil = 0;
  let _tpRec = null, _tpSrRestartTimer = 0, _tpSrWatchdog = 0, _tpSrFatalError = false, _tpActiveTrack = '';
  let _tpAiWs = null, _tpAiCtx = null, _tpAiStream = null, _tpAiPcmHandle = null;
  let _tpGroqTimer = 0, _tpGroqBusy = false, _tpGroqRing = [], _tpGroqRingLen = 0, _tpAiLastTextAt = 0, _tpAiLastRms = 0;

  function _nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function _setVoiceStatus(msg, kind = '') {
    const el = document.getElementById('prompterVoiceStatus');
    if (!el) return;
    el.className = 'status tp-voice-status' + (kind ? ` ${kind}` : '');
    el.textContent = msg;
  }
  function _defaultState() {
    return {
      active_script_id: 'builtin_welcome_v1',
      settings: { font_size: 30, mirror_x: false, speed: 36, width_pct: 82, web_voice_engine: 'auto' },
      scripts: [{ id: 'builtin_welcome_v1', title: '範例講稿', content: DEFAULT_CONTENT, last_char_index: 0, updated_at: 1 }],
      deleted: {},
    };
  }
  function _loadStore() {
    if (_tpState) return _tpState;
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      _tpState = (raw && Array.isArray(raw.scripts) && raw.scripts.length) ? raw : _defaultState();
    } catch { _tpState = _defaultState(); }
    _tpFontPx = Number(_tpState.settings?.font_size || 30);
    _tpMirror = Boolean(_tpState.settings?.mirror_x);
    _tpSpeed = Number(_tpState.settings?.speed || 36);
    _tpWidthPct = Number(_tpState.settings?.width_pct || 82);
    _tpVoiceEngine = _tpState.settings?.web_voice_engine === 'ai_live' ? 'ai_live' : 'auto';
    return _tpState;
  }
  function _saveStore() {
    const st = _loadStore();
    st.settings = { font_size: _tpFontPx, mirror_x: _tpMirror, speed: _tpSpeed, width_pct: _tpWidthPct, web_voice_engine: _tpVoiceEngine };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch {}
  }
  function _activeScript() {
    const st = _loadStore();
    return st.scripts.find(s => s.id === st.active_script_id) || st.scripts[0];
  }
  function _ensureAligner(forceResetText = false) {
    const cur = _activeScript();
    const raw = cur ? String(cur.content || '') : '';
    const lookup = _getZhuyinLookup();
    if (!_tpAligner && AlignerMod) {
      _tpAligner = new AlignerMod.WebTeleprompterAligner(raw, { zhuyinLookup: lookup });
      _tpAlignerScript = raw;
      _tpAligner.seekToCharIndex(_tpCursor);
    } else if (_tpAligner && (forceResetText || _tpAlignerScript !== raw)) {
      _tpAligner.setScript(raw, lookup);
      _tpAlignerScript = raw;
      _tpAligner.seekToCharIndex(_tpCursor);
    }
    return _tpAligner;
  }
  function _hasAnyAiKey() {
    return typeof state !== 'undefined' && Boolean((state?.apiKey || '').trim() || (state?.groqKey || '').trim());
  }

  function exportWebTeleprompterStore() { return _loadStore(); }
  function applyMergedTeleprompterStore(merged) {
    if (!merged || !Array.isArray(merged.scripts)) return;
    _tpState = merged;
    if (!_tpState.scripts.length) _tpState = _defaultState();
    _tpCursor = Math.max(0, Number(_activeScript()?.last_char_index || 0));
    _saveStore();
    _ensureAligner(true);
    _renderPrompterSelect();
    _renderPrompterStage(true);
  }

  function _renderPrompterSelect() {
    const sel = document.getElementById('prompterScriptSelect');
    if (sel) {
      const st = _loadStore();
      sel.innerHTML = st.scripts.map(s => `<option value="${_esc(s.id)}">${_esc(s.title || '未命名講稿')}</option>`).join('');
      const cur = _activeScript();
      if (cur) sel.value = cur.id;
    }
    const engSel = document.getElementById('prompterVoiceEngine');
    if (engSel) engSel.value = _tpVoiceEngine;
    const cur = _activeScript();
    const ed = document.getElementById('prompterEditor');
    if (ed && cur && document.activeElement !== ed) ed.value = cur.content || '';
    const dur = document.getElementById('prompterDurationLbl');
    if (dur && cur) dur.textContent = `預估口播時長：${formatReadingDuration(cur.content)}`;
  }

  function _spanHtml(slice, cls, rawPos, idAttr = '') {
    const escTxt = _esc(slice).replace(/\n/g, '<br>');
    const cAttr = cls ? ` class="${cls}"` : '';
    const iAttr = idAttr ? ` id="${idAttr}"` : '';
    return `<span${iAttr}${cAttr} data-raw-start="${rawPos}">${escTxt}</span>`;
  }

  function _renderPrompterStage(snapScroll = false) {
    const stage = document.getElementById('prompterStage');
    const contentEl = document.getElementById('prompterTextFlow');
    const cur = _activeScript();
    if (!stage || !contentEl || !cur) return;
    const prevScroll = stage.scrollTop || 0;
    stage.style.fontSize = `${_tpFontPx}px`;
    contentEl.style.maxWidth = `${_tpWidthPct}%`;
    contentEl.style.transform = _tpMirror ? 'scaleX(-1)' : 'none';

    const raw = cur.content || '';
    const tokens = parseTeleprompterHighlights(raw);
    const parts = [];
    let anchorPlaced = false;

    for (const tk of tokens) {
      const txt = tk.text || '';
      const hlCls = tk.hl ? 'tp-hl' : '';
      let i = 0;
      while (i < txt.length) {
        const rawPos = tk.contentStart + i;
        if (rawPos < _tpCursor) {
          const endInTk = Math.min(txt.length, _tpCursor - tk.contentStart);
          const chunkEnd = Math.min(endInTk, i + 12);
          parts.push(_spanHtml(txt.slice(i, chunkEnd), hlCls ? `${hlCls} tp-read-done` : 'tp-read-done', rawPos));
          i = chunkEnd;
        } else if (!anchorPlaced) {
          const chunkEnd = Math.min(txt.length, i + 8);
          parts.push(_spanHtml(txt.slice(i, chunkEnd), hlCls ? `${hlCls} tp-reading-now` : 'tp-reading-now', rawPos, 'tpCaretAnchor'));
          anchorPlaced = true;
          i = chunkEnd;
        } else {
          const chunkEnd = Math.min(txt.length, i + 10);
          parts.push(_spanHtml(txt.slice(i, chunkEnd), hlCls, rawPos));
          i = chunkEnd;
        }
      }
    }
    if (!anchorPlaced) {
      parts.push(`<span id="tpCaretAnchor" data-raw-start="${raw.length}">\u200b</span>`);
    }
    contentEl.innerHTML = parts.join('');
    stage.scrollTop = prevScroll;

    _updateScrollTargetFromAnchor(snapScroll);
    const fLbl = document.getElementById('prompterFontLbl'); if (fLbl) fLbl.textContent = `${_tpFontPx}px`;
    const dur = document.getElementById('prompterDurationLbl'); if (dur) dur.textContent = `預估口播時長：${formatReadingDuration(raw)}`;
    _bindStageEvents(stage, contentEl);
  }

  function _updateScrollTargetFromAnchor(snapScroll = false) {
    const stage = document.getElementById('prompterStage');
    const anchor = document.getElementById('tpCaretAnchor');
    if (!stage || !anchor || typeof stage.getBoundingClientRect !== 'function' || typeof anchor.getBoundingClientRect !== 'function') return;
    const stRect = stage.getBoundingClientRect();
    const anRect = anchor.getBoundingClientRect();
    const clientH = stage.clientHeight || stRect.height || 340;
    const maxScroll = Math.max(0, (stage.scrollHeight || 0) - clientH);
    const rawTarget = (anRect.top - stRect.top) + (stage.scrollTop || 0) - clientH * 0.28;
    _tpTargetScrollTop = Math.max(0, maxScroll > 0 ? Math.min(maxScroll, rawTarget) : rawTarget);
    if (snapScroll) {
      _tpSmoothScrollTop = _tpTargetScrollTop;
      _tpProgrammaticScrollUntil = _nowMs() + 140;
      stage.scrollTop = _tpSmoothScrollTop;
    }
  }

  function _bindStageEvents(stage, contentEl) {
    if (contentEl && !contentEl._tpBound && typeof contentEl.addEventListener === 'function') {
      contentEl._tpBound = true;
      contentEl.addEventListener('click', (e) => {
        const node = e.target?.closest?.('[data-raw-start]');
        if (!node) return;
        const rawIdx = Math.max(0, Number(node.dataset?.rawStart ?? node.getAttribute?.('data-raw-start') ?? 0));
        const cur = _activeScript();
        if (!cur) return;
        _tpCursor = Math.min(String(cur.content || '').length, rawIdx);
        cur.last_char_index = _tpCursor;
        _ensureAligner()?.seekToCharIndex(_tpCursor);
        _saveStore();
        _renderPrompterStage(true);
        _setVoiceStatus(`已跳至第 ${_tpCursor} 字起讀，可直接接著唸。`, 'ok');
      });
    }
    if (stage && !stage._tpBound && typeof stage.addEventListener === 'function') {
      stage._tpBound = true;
      stage.addEventListener('scroll', () => {
        if (_nowMs() <= _tpProgrammaticScrollUntil) return;
        _tpSmoothScrollTop = stage.scrollTop || 0;
        _tpTargetScrollTop = _tpSmoothScrollTop;
        if (_tpPlaying && !_tpVoiceFollow) return;
        const nodes = contentEl?.querySelectorAll?.('[data-raw-start]');
        if (!nodes || !nodes.length || typeof stage.getBoundingClientRect !== 'function') return;
        const stRect = stage.getBoundingClientRect();
        const eyeY = stRect.top + (stage.clientHeight || stRect.height || 340) * 0.28;
        let bestIdx = _tpCursor, bestDist = Infinity;
        for (let i = 0; i < nodes.length; i++) {
          const r = nodes[i].getBoundingClientRect?.();
          if (!r) continue;
          const d = Math.abs(r.top - eyeY);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = Number(nodes[i].dataset?.rawStart ?? nodes[i].getAttribute?.('data-raw-start') ?? 0);
          }
        }
        const cur = _activeScript();
        if (cur && bestDist < 120 && Math.abs(bestIdx - _tpCursor) >= 3) {
          _tpCursor = Math.max(0, Math.min(String(cur.content || '').length, bestIdx));
          cur.last_char_index = _tpCursor;
          _ensureAligner()?.seekToCharIndex(_tpCursor);
          _saveStore();
        }
      }, { passive: true });
    }
  }

  function _tickPrompterLoop() {
    if (!_tpPlaying) { _tpScrollRaf = 0; return; }
    const stage = document.getElementById('prompterStage');
    if (stage) {
      const clientH = stage.clientHeight || 340;
      const maxScroll = Math.max(0, (stage.scrollHeight || 0) - clientH);
      if (_tpVoiceFollow) {
        const diff = _tpTargetScrollTop - _tpSmoothScrollTop;
        if (Math.abs(diff) > 0.35) {
          _tpSmoothScrollTop += diff * 0.20;
          _tpProgrammaticScrollUntil = _nowMs() + 140;
          stage.scrollTop = Math.max(0, maxScroll > 0 ? Math.min(maxScroll, _tpSmoothScrollTop) : _tpSmoothScrollTop);
        }
      } else {
        _tpSmoothScrollTop = Math.min(maxScroll > 0 ? maxScroll : Infinity, _tpSmoothScrollTop + _tpSpeed / 60);
        _tpProgrammaticScrollUntil = _nowMs() + 140;
        stage.scrollTop = _tpSmoothScrollTop;
      }
    }
    _tpScrollRaf = requestAnimationFrame(_tickPrompterLoop);
  }

  function _consumeHeardAlternatives(alts, trackLabel) {
    if (!_tpPlaying || !_tpVoiceFollow || !alts || !alts.length) return;
    const cur = _activeScript();
    if (!cur) return;
    const preview = String(alts[0] || '').trim().slice(-24);
    if (preview) _setVoiceStatus(`聆聽中（${trackLabel}）｜剛聽到：「${preview}」`, 'ok');

    const aligner = _ensureAligner();
    if (!aligner) return;
    let res = null;
    for (const cand of alts) {
      if (!cand) continue;
      const r = aligner.feedTranscript(cand);
      if (r.matched) { res = r; break; }
    }
    if (res && res.matched && res.charIndex !== _tpCursor) {
      _tpCursor = Math.max(0, Math.min(String(cur.content || '').length, res.charIndex));
      cur.last_char_index = _tpCursor;
      _saveStore();
      _renderPrompterStage(false);
    }
  }

  function _stopAiLiveTrack() {
    if (_tpGroqTimer) { clearInterval(_tpGroqTimer); _tpGroqTimer = 0; }
    _tpGroqBusy = false; _tpGroqRing = []; _tpGroqRingLen = 0;
    if (_tpAiWs) { try { _tpAiWs.stop(); } catch {} _tpAiWs = null; }
    if (_tpAiPcmHandle) { try { _tpAiPcmHandle.disconnect(); } catch {} _tpAiPcmHandle = null; }
    if (_tpAiCtx) { try { _tpAiCtx.close(); } catch {} _tpAiCtx = null; }
    if (_tpAiStream) { try { _tpAiStream.getTracks().forEach(t => t.stop()); } catch {} _tpAiStream = null; }
  }

  function _stopBrowserSrTrack() {
    if (_tpSrWatchdog) { clearTimeout(_tpSrWatchdog); _tpSrWatchdog = 0; }
    if (_tpSrRestartTimer) { clearTimeout(_tpSrRestartTimer); _tpSrRestartTimer = 0; }
    if (_tpRec) {
      try { _tpRec.onstart = null; _tpRec.onresult = null; _tpRec.onerror = null; _tpRec.onend = null; _tpRec.stop(); } catch {}
      _tpRec = null;
    }
  }

  function _stopVoiceFollow() {
    _tpActiveTrack = '';
    _stopBrowserSrTrack();
    _stopAiLiveTrack();
  }

  function _fallbackToCruise(msg) {
    _stopVoiceFollow();
    _tpVoiceFollow = false;
    const chk = document.getElementById('chkPrompterVoiceFollow'); if (chk) chk.checked = false;
    _setVoiceStatus(msg, 'err');
    if (typeof showToast === 'function') showToast(msg, 'warn');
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

  async function _pollGroqWindow() {
    if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'ai_live' || _tpGroqBusy) return;
    if (!state?.groqKey || _tpGroqRingLen < 8000 || _tpAiLastRms < 0.008) return;
    if (_tpAiWs && (Date.now() - _tpAiLastTextAt) < 2500) return;
    _tpGroqBusy = true;
    try {
      const merged = new Int16Array(_tpGroqRingLen);
      let off = 0;
      for (const ch of _tpGroqRing) { merged.set(ch, off); off += ch.length; }
      const blob = _buildWavFromInt16(merged, 16000);
      const fd = new FormData();
      fd.append('file', blob, 'tp.wav');
      fd.append('model', 'whisper-large-v3-turbo');
      fd.append('language', 'zh');
      fd.append('response_format', 'json');
      const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: `Bearer ${state.groqKey}` }, body: fd,
      });
      if (resp.ok && _tpPlaying && _tpVoiceFollow && _tpActiveTrack === 'ai_live') {
        const data = await resp.json();
        const txt = String(data?.text || '').trim();
        if (txt) {
          _tpAiLastTextAt = Date.now();
          _consumeHeardAlternatives([txt], 'Groq Whisper');
        }
      }
    } catch {} finally { _tpGroqBusy = false; }
  }

  async function _startAiLiveFollow(reasonMsg) {
    _stopVoiceFollow();
    if (!_hasAnyAiKey()) {
      _fallbackToCruise(reasonMsg || '瀏覽器不支援語音跟讀，且尚未填寫 Gemini / Groq Key，已切回等速滾動。');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioCompressorWeb === 'undefined') {
      _fallbackToCruise('此環境無法開啟麥克風音訊串流，已切回等速滾動。');
      return;
    }
    _tpActiveTrack = 'ai_live';
    _setVoiceStatus(reasonMsg ? `${reasonMsg}，啟動 AI 串流麥克風...` : '正在開啟 AI 串流麥克風...', '');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'ai_live') {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      _tpAiStream = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      _tpAiCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      _tpAiLastTextAt = Date.now();
      _tpGroqRing = []; _tpGroqRingLen = 0;

      if (state.apiKey && typeof WebGeminiLiveClient !== 'undefined') {
        _tpAiWs = new WebGeminiLiveClient(state.apiKey, [], (txt) => {
          if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'ai_live') return;
          _tpAiLastTextAt = Date.now();
          _consumeHeardAlternatives([txt], 'Gemini Live');
        });
        _tpAiWs.start();
        _setVoiceStatus('聆聽中（Gemini Live 0.3s 串流）｜請開始朗讀...', 'ok');
      } else {
        _setVoiceStatus('聆聽中（Groq Whisper 滑動視窗）｜請開始朗讀...', 'ok');
      }

      _tpAiPcmHandle = await AudioCompressorWeb.attachPcm16Capture(ctx, src, (pcm16) => {
        if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'ai_live') return;
        let sq = 0;
        for (let i = 0; i < pcm16.length; i += 4) { const v = pcm16[i] / 32768; sq += v * v; }
        _tpAiLastRms = Math.sqrt(sq / Math.max(1, Math.ceil(pcm16.length / 4)));
        if (_tpAiWs) _tpAiWs.feedPcm16(pcm16);
        _tpGroqRing.push(pcm16);
        _tpGroqRingLen += pcm16.length;
        const maxS = Math.floor(16000 * 2.2);
        while (_tpGroqRingLen > maxS && _tpGroqRing.length > 1) {
          _tpGroqRingLen -= _tpGroqRing.shift().length;
        }
      });
      if (state.groqKey) _tpGroqTimer = setInterval(_pollGroqWindow, 1300);
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        pausePrompterIfPlaying();
        _setVoiceStatus('麥克風權限被拒絕，請在瀏覽器網址列允許麥克風後重試。', 'err');
      } else {
        _fallbackToCruise(`無法啟動 AI 串流跟讀（${err?.message || err}），已切回等速滾動。`);
      }
    }
  }

  function _startBrowserSrFollow() {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) {
      if (_hasAnyAiKey()) _startAiLiveFollow('此瀏覽器不支援 0-Token 語音辨識，自動切換 AI 串流');
      else _fallbackToCruise('此瀏覽器不支援 0-Token 語音辨識（建議使用 Chrome 或填入 Gemini/Groq Key），已切回等速滾動。');
      return;
    }
    _stopVoiceFollow();
    _tpActiveTrack = 'sr';
    _tpSrFatalError = false;
    let srStarted = false;

    const launch = () => {
      if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'sr' || _tpSrFatalError) return;
      _tpRec = new SR();
      _tpRec.lang = 'zh-TW';
      _tpRec.interimResults = true;
      _tpRec.continuous = true;
      _tpRec.maxAlternatives = 3;
      _tpRec.onstart = () => {
        srStarted = true;
        if (_tpSrWatchdog) { clearTimeout(_tpSrWatchdog); _tpSrWatchdog = 0; }
        _setVoiceStatus('聆聽中（0-Token）｜請開始照著講稿朗讀...', 'ok');
      };
      _tpRec.onresult = (e) => {
        if (!srStarted) { srStarted = true; if (_tpSrWatchdog) { clearTimeout(_tpSrWatchdog); _tpSrWatchdog = 0; } }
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
        _consumeHeardAlternatives(alts, '0-Token');
      };
      _tpRec.onerror = (e) => {
        const code = String(e?.error || '');
        if (code === 'no-speech' || code === 'aborted') return;
        if (code === 'not-allowed') {
          _tpSrFatalError = true;
          pausePrompterIfPlaying();
          _setVoiceStatus('麥克風權限被拒絕，請在瀏覽器網址列允許麥克風後重試。', 'err');
          return;
        }
        if (['network', 'service-not-allowed', 'language-not-supported', 'audio-capture'].includes(code)) {
          _tpSrFatalError = true;
          _stopBrowserSrTrack();
          if (_hasAnyAiKey()) _startAiLiveFollow(`0-Token 辨識不可用（${code}），已自動切換 AI 串流`);
          else _fallbackToCruise(`0-Token 辨識無法連線（${code}），請改用 Chrome 或填入 Gemini/Groq Key；已切回等速滾動。`);
        }
      };
      _tpRec.onend = () => {
        _ensureAligner()?.notifyUtteranceReset();
        if (_tpPlaying && _tpVoiceFollow && _tpActiveTrack === 'sr' && !_tpSrFatalError) {
          _tpSrRestartTimer = setTimeout(launch, 120);
        }
      };
      try { _tpRec.start(); } catch {
        _tpSrFatalError = true;
        if (_hasAnyAiKey()) _startAiLiveFollow('0-Token 辨識啟動失敗，已自動切換 AI 串流');
        else _fallbackToCruise('0-Token 辨識啟動失敗，已切回等速滾動。');
      }
    };

    _setVoiceStatus('正在啟動 0-Token 語音辨識...', '');
    _tpSrWatchdog = setTimeout(() => {
      if (!_tpPlaying || !_tpVoiceFollow || _tpActiveTrack !== 'sr' || srStarted) return;
      _tpSrFatalError = true;
      _stopBrowserSrTrack();
      if (_hasAnyAiKey()) _startAiLiveFollow('0-Token 辨識 2.5 秒無回應，已自動切換 AI 串流');
      else _fallbackToCruise('0-Token 辨識無回應，請確認瀏覽器語音服務或填入 Gemini/Groq Key；已切回等速滾動。');
    }, 2500);
    launch();
  }

  function _startVoiceFollow() {
    if (typeof isVoiceRec !== 'undefined' && isVoiceRec && typeof cancelVoiceRecord === 'function') {
      cancelVoiceRecord();
      if (typeof showToast === 'function') showToast('已停止主頁語音輸入，改由提詞機收音');
    }
    if (_tpVoiceEngine === 'ai_live') _startAiLiveFollow('');
    else _startBrowserSrFollow();
  }

  function onPrompterTabOpened() {
    _tpCursor = Math.max(0, Number(_activeScript()?.last_char_index || 0));
    _ensureAligner(false);
    _renderPrompterSelect();
    _renderPrompterStage(true);
    if (typeof window !== 'undefined' && typeof window.ensureWebCnsZhuyinLoaded === 'function') {
      window.ensureWebCnsZhuyinLoaded().then((map) => { if (map) _ensureAligner()?.rebuildPhonetics(map); }).catch(() => {});
    }
  }
  function onPrompterScriptSelected(id) {
    const st = _loadStore(); st.active_script_id = id;
    _tpCursor = Math.max(0, Number(_activeScript()?.last_char_index || 0));
    _ensureAligner(true); _saveStore(); _renderPrompterSelect(); _renderPrompterStage(true);
  }
  function onPrompterEditorInput(val) {
    const cur = _activeScript(); if (!cur) return;
    cur.content = String(val || ''); cur.updated_at = Date.now();
    _tpCursor = Math.min(_tpCursor, cur.content.length);
    _ensureAligner(true); _saveStore(); _renderPrompterStage(false);
  }
  async function createNewPrompterScript() {
    const title = await TypelessWebModal.prompt('新增提詞機講稿', '請輸入講稿標題：', { placeholder: '例如：衛教直播開場' });
    if (!title || !title.trim()) return;
    const id = 'web_' + Date.now().toString(36);
    const st = _loadStore();
    st.scripts.unshift({ id, title: title.trim(), content: '', last_char_index: 0, updated_at: Date.now() });
    st.active_script_id = id; _tpCursor = 0; _ensureAligner(true); _saveStore(); _renderPrompterSelect(); _renderPrompterStage(true);
    showToast('已建立新講稿', 'success');
  }
  function importVoiceToPrompter() {
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) { showToast('語音輸入框目前是空的', 'warn'); return; }
    const cur = _activeScript(); if (!cur) return;
    cur.content = txt; cur.last_char_index = 0; cur.updated_at = Date.now(); _tpCursor = 0;
    _ensureAligner(true); _saveStore(); _renderPrompterSelect(); _renderPrompterStage(true);
    showToast('已從語音輸入帶入講稿', 'success');
  }
  async function deleteCurrentPrompterScript() {
    const st = _loadStore(); if (st.scripts.length <= 1) { showToast('至少需保留一份講稿', 'warn'); return; }
    const cur = _activeScript();
    const ok = await TypelessWebModal.confirm('刪除講稿', `確定要刪除「${cur.title}」嗎？`, { confirmText: '刪除', danger: true });
    if (!ok) return;
    st.deleted = st.deleted || {}; st.deleted[cur.id] = Date.now();
    st.scripts = st.scripts.filter(s => s.id !== cur.id);
    st.active_script_id = st.scripts[0]?.id || ''; _tpCursor = 0;
    _ensureAligner(true); _saveStore(); _renderPrompterSelect(); _renderPrompterStage(true);
  }
  function togglePrompterPlay() {
    _tpPlaying = !_tpPlaying;
    const btn = document.getElementById('btnPrompterPlay');
    if (btn) { btn.textContent = _tpPlaying ? '暫停滾動' : '開始提詞'; btn.classList.toggle('btn-danger', _tpPlaying); btn.classList.toggle('btn-primary', !_tpPlaying); }
    _tpVoiceFollow = Boolean(document.getElementById('chkPrompterVoiceFollow')?.checked);
    cancelAnimationFrame(_tpScrollRaf); _tpScrollRaf = 0;
    _stopVoiceFollow();
    if (_tpPlaying) {
      const cur = _activeScript();
      if (cur && _tpCursor >= Math.max(0, String(cur.content || '').length - 2)) {
        _tpCursor = 0; cur.last_char_index = 0; _ensureAligner()?.resetProgress(); _saveStore(); _renderPrompterStage(true);
      } else {
        const stage = document.getElementById('prompterStage');
        _tpSmoothScrollTop = stage?.scrollTop || 0;
        _updateScrollTargetFromAnchor(false);
      }
      if (typeof AudioCompressorWeb !== 'undefined') AudioCompressorWeb.ScreenWakeLockGuard.acquire('prompter');
      if (_tpVoiceFollow) _startVoiceFollow();
      else _setVoiceStatus(`等速自動滾動中（速度 ${_tpSpeed}）`, '');
      _tpScrollRaf = requestAnimationFrame(_tickPrompterLoop);
    } else {
      _setVoiceStatus('已暫停提詞 · 點擊講稿任意句子可跳段起讀。', '');
      if (typeof AudioCompressorWeb !== 'undefined') AudioCompressorWeb.ScreenWakeLockGuard.release('prompter');
    }
  }
  function resetPrompterPosition() {
    _tpCursor = 0; const cur = _activeScript(); if (cur) cur.last_char_index = 0;
    _ensureAligner()?.resetProgress();
    _saveStore(); _renderPrompterStage(true);
    _setVoiceStatus('已回到講稿開頭。', '');
  }
  function togglePrompterMirror() { _tpMirror = !_tpMirror; _saveStore(); _renderPrompterStage(false); }
  function adjustPrompterFont(delta) { _tpFontPx = Math.max(20, Math.min(64, _tpFontPx + delta)); _saveStore(); _renderPrompterStage(false); }
  function onPrompterSpeedChanged(val) { _tpSpeed = Math.max(8, Math.min(180, Number(val) || 36)); _saveStore(); }
  function onPrompterWidthChanged(val) { _tpWidthPct = Math.max(50, Math.min(100, Number(val) || 82)); _saveStore(); _renderPrompterStage(false); }
  function onPrompterEngineChanged(val) {
    _tpVoiceEngine = val === 'ai_live' ? 'ai_live' : 'auto';
    _saveStore();
    if (_tpPlaying && _tpVoiceFollow) {
      _stopVoiceFollow();
      _startVoiceFollow();
    }
  }
  function onPrompterVoiceModeChanged() {
    _tpVoiceFollow = Boolean(document.getElementById('chkPrompterVoiceFollow')?.checked);
    if (!_tpPlaying) return;
    _stopVoiceFollow();
    if (_tpVoiceFollow) _startVoiceFollow();
    else {
      const stage = document.getElementById('prompterStage');
      _tpSmoothScrollTop = stage?.scrollTop || 0;
      _setVoiceStatus(`已切換為等速自動滾動（速度 ${_tpSpeed}）`, '');
    }
  }
  function pausePrompterIfPlaying() {
    if (!_tpPlaying) return;
    _tpPlaying = false;
    cancelAnimationFrame(_tpScrollRaf); _tpScrollRaf = 0;
    _stopVoiceFollow();
    const btn = document.getElementById('btnPrompterPlay');
    if (btn) { btn.textContent = '開始提詞'; btn.classList.remove('btn-danger'); btn.classList.add('btn-primary'); }
    _setVoiceStatus('已自動暫停提詞並釋放麥克風。', '');
    if (typeof AudioCompressorWeb !== 'undefined') AudioCompressorWeb.ScreenWakeLockGuard.release('prompter');
  }
  function togglePrompterFullscreen() {
    const el = document.getElementById('prompterStageWrap'); if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.().catch(() => {});
  }

  return {
    parseTeleprompterHighlights,
    countSpokenUnits,
    formatReadingDuration,
    advanceTeleprompterCursor,
    exportWebTeleprompterStore,
    applyMergedTeleprompterStore,
    onPrompterTabOpened,
    onPrompterScriptSelected,
    onPrompterEditorInput,
    createNewPrompterScript,
    importVoiceToPrompter,
    deleteCurrentPrompterScript,
    togglePrompterPlay,
    resetPrompterPosition,
    togglePrompterMirror,
    adjustPrompterFont,
    onPrompterSpeedChanged,
    onPrompterWidthChanged,
    onPrompterEngineChanged,
    onPrompterVoiceModeChanged,
    pausePrompterIfPlaying,
    togglePrompterFullscreen,
  };
});
