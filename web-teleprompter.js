// Typeless TW Web v3.0.2 — Voice-Following Cloud Teleprompter
// Single-line #tpCaretAnchor + trailing-punct/newline advance + 60fps damping scroll + WebTeleprompterVoice controller
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const AlignerMod = (typeof WebTeleprompterAligner !== 'undefined' && WebTeleprompterAligner)
    || (typeof require === 'function' ? require('./web-teleprompter-aligner.js') : null);
  const VoiceMod = (typeof WebTeleprompterVoice !== 'undefined' && WebTeleprompterVoice)
    || (typeof require === 'function' ? require('./web-teleprompter-voice.js') : null);

  const STORE_KEY = 'ttw_teleprompter_store_v1';
  const HL_RE = /【([^【】\n]{1,40})】|\*\*([^*\n]{1,40})\*\*/g;
  const STAGE_CUE_RE = /\[(?:停頓|換氣|微笑|看鏡頭|看鏡頭微笑|切畫面|切空鏡|慢一點|放慢|強調|深呼吸|手勢|轉場|pause|smile|breath|cut)(?:[^\]\n]{0,16})\]/gi;
  const STAGE_CUE_HEAD_RE = /^\[(?:停頓|換氣|微笑|看鏡頭|看鏡頭微笑|切畫面|切空鏡|慢一點|放慢|強調|深呼吸|手勢|轉場|pause|smile|breath|cut)(?:[^\]\n]{0,16})\]/i;
  const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
  const WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
  const TRAILING_PUNCT_RE = /[\s，。！？、；：,.!?;:」』）》”’—…]/;
  const DEFAULT_CONTENT = '大家好，歡迎體驗 Typeless TW 跨平台提詞機。\n\n現在您可以直接照著畫面【自然朗讀】，不必死背台詞。\n開啟「AI 語音跟讀」，就會【你快它快、你停它停】，臨時即興補充兩句也會安靜等您。\n\n講稿與電腦版、手機版透過 Google Drive 雲端雙向互通。';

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

  function _advancePastTrailingPunct(raw, idx, tokens) {
    let curIdx = Math.max(0, Math.min(raw.length, Number(idx || 0)));
    if (Array.isArray(tokens)) {
      for (const tk of tokens) {
        if (tk.hl && curIdx === tk.contentStart + tk.text.length) {
          curIdx = tk.rawEnd;
          break;
        }
      }
    }
    while (curIdx < raw.length) {
      if (TRAILING_PUNCT_RE.test(raw[curIdx])) {
        curIdx++;
        continue;
      }
      if (raw[curIdx] === '[') {
        const mCue = raw.slice(curIdx).match(STAGE_CUE_HEAD_RE);
        if (mCue) {
          curIdx += mCue[0].length;
          continue;
        }
      }
      break;
    }
    return curIdx;
  }

  function countSpokenUnits(text) {
    const cleaned = String(text || '')
      .replace(STAGE_CUE_RE, '')
      .replace(HL_RE, (_, a, b) => a || b || '');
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
  let _tpSpeed = 36, _tpWidthPct = 82, _tpEyeYPct = 28, _tpOffsetXPct = 0, _tpCursor = 0, _tpVoiceEngine = 'auto';
  let _tpAligner = null, _tpAlignerScript = null, _tpVoiceCtrl = null, _tpWinBound = false;
  let _tpScrollRaf = 0, _tpSmoothScrollTop = 0, _tpTargetScrollTop = 0, _tpProgrammaticScrollUntil = 0;

  function _clamp(v, lo, hi, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb;
  }
  function _offsetXLabel(v) {
    if (!v) return '置中';
    return v < 0 ? `左 ${Math.abs(v)}%` : `右 ${v}%`;
  }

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
      settings: { font_size: 30, mirror_x: false, mirror_horizontal: false, speed: 36, width_pct: 82, eye_y_pct: 28, offset_x_pct: 0, web_voice_engine: 'auto' },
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
    _tpFontPx = _clamp(_tpState.settings?.font_size, 20, 64, 30);
    _tpMirror = Boolean(_tpState.settings?.mirror_x ?? _tpState.settings?.mirror_horizontal);
    _tpSpeed = _clamp(_tpState.settings?.speed, 8, 180, 36);
    _tpWidthPct = _clamp(_tpState.settings?.width_pct, 30, 100, 82);
    _tpEyeYPct = Math.round(_clamp(_tpState.settings?.eye_y_pct, 4, 85, 28));
    _tpOffsetXPct = Math.round(_clamp(_tpState.settings?.offset_x_pct, -45, 45, 0));
    const eng = _tpState.settings?.web_voice_engine;
    _tpVoiceEngine = (eng === 'ai_live' || eng === 'browser_sr') ? eng : 'auto';
    return _tpState;
  }
  function _saveStore() {
    const st = _loadStore();
    st.settings = {
      ...(st.settings || {}),
      font_size: _tpFontPx,
      mirror_x: _tpMirror,
      mirror_horizontal: _tpMirror,
      speed: _tpSpeed,
      width_pct: _tpWidthPct,
      eye_y_pct: _tpEyeYPct,
      offset_x_pct: _tpOffsetXPct,
      web_voice_engine: _tpVoiceEngine,
    };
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
  function _getKeys() {
    if (typeof state === 'undefined' || !state) return {};
    return {
      apiKey: String(state.apiKey || '').trim(),
      groqKey: String(state.groqKey || '').trim(),
      deepgramKey: String(state.deepgramKey || '').trim(),
      openaiKey: String(state.openaiKey || '').trim(),
      openaiBaseUrl: String(state.openaiBaseUrl || '').trim(),
      model: String(state.model || 'gemini-flash-latest').trim(),
    };
  }
  function _hasAnyAiKey() {
    const k = _getKeys();
    return Boolean(k.apiKey || k.groqKey || k.deepgramKey || k.openaiKey);
  }

  function exportWebTeleprompterStore() { return _loadStore(); }
  function resetWebTeleprompterStore() {
    _tpState = _defaultState();
    _tpCursor = 0;
    try { localStorage.removeItem(STORE_KEY); } catch {}
    _ensureAligner(true);
    _renderPrompterSelect();
    _renderPrompterStage(true);
  }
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

  function _syncLayoutControls() {
    const sR = document.getElementById('prompterSpeedRange'); if (sR) sR.value = String(_tpSpeed);
    const yR = document.getElementById('prompterEyeYRange'); if (yR) yR.value = String(_tpEyeYPct);
    const yL = document.getElementById('prompterEyeYLbl'); if (yL) yL.textContent = `${_tpEyeYPct}%`;
    const xR = document.getElementById('prompterOffsetXRange'); if (xR) xR.value = String(_tpOffsetXPct);
    const xL = document.getElementById('prompterOffsetXLbl'); if (xL) xL.textContent = _offsetXLabel(_tpOffsetXPct);
    const wR = document.getElementById('prompterWidthRange'); if (wR) wR.value = String(_tpWidthPct);
    const wL = document.getElementById('prompterWidthLbl'); if (wL) wL.textContent = `${_tpWidthPct}%`;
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
    _syncLayoutControls();
    const cur = _activeScript();
    const ed = document.getElementById('prompterEditor');
    if (ed && cur && document.activeElement !== ed) ed.value = cur.content || '';
    const dur = document.getElementById('prompterDurationLbl');
    if (typeof updatePrompterBudgetBadge === 'function') updatePrompterBudgetBadge();
    else if (dur && cur) dur.textContent = `預估口播時長：${formatReadingDuration(cur.content)}`;
  }

  function _spanHtml(slice, cls, rawPos, idAttr = '') {
    const cAttr = cls ? ` class="${cls}"` : '';
    const iAttr = idAttr ? ` id="${idAttr}"` : '';
    return `<span${iAttr}${cAttr} data-raw-start="${rawPos}">${_esc(slice)}</span>`;
  }

  function _applyStageLayout(stage, contentEl) {
    const clientH = stage.clientHeight || 340;
    const eyeY = clientH * (_tpEyeYPct / 100);
    const halfLine = Math.round(_tpFontPx * 0.88);
    stage.style.fontSize = `${_tpFontPx}px`;
    const guide = document.getElementById('prompterEyeGuide');
    if (guide) guide.style.top = `${_tpEyeYPct}%`;
    const effWidth = Math.max(25, Math.min(_tpWidthPct, 100 - Math.abs(_tpOffsetXPct)));
    const leftPct = Math.max(0, Math.min(100 - effWidth, Math.round((50 + _tpOffsetXPct - effWidth / 2) * 10) / 10));
    contentEl.style.paddingTop = `${Math.max(2, Math.round(eyeY - halfLine))}px`;
    contentEl.style.paddingBottom = `${Math.max(60, Math.round(clientH - eyeY + halfLine))}px`;
    contentEl.style.width = `${effWidth}%`;
    contentEl.style.maxWidth = `${effWidth}%`;
    contentEl.style.marginLeft = `${leftPct}%`;
    contentEl.style.marginRight = '0';
    contentEl.style.transform = _tpMirror ? 'scaleX(-1)' : 'none';
  }

  function _renderPrompterStage(snapScroll = false) {
    const stage = document.getElementById('prompterStage');
    const contentEl = document.getElementById('prompterTextFlow');
    const cur = _activeScript();
    if (!stage || !contentEl || !cur) return;
    const prevScroll = stage.scrollTop || 0;
    _applyStageLayout(stage, contentEl);

    const raw = cur.content || '';
    const tokens = parseTeleprompterHighlights(raw);
    const parts = [];
    let anchorPlaced = false;

    for (const tk of tokens) {
      const hlCls = tk.hl ? 'tp-hl' : '';
      const lines = String(tk.text || '').split('\n');
      let charOff = 0;
      for (let li = 0; li < lines.length; li++) {
        const lineTxt = lines[li];
        let i = 0;
        while (i < lineTxt.length) {
          const rawPos = tk.contentStart + charOff + i;
          if (rawPos < _tpCursor) {
            const endInLine = Math.min(lineTxt.length, _tpCursor - (tk.contentStart + charOff));
            const chunkEnd = Math.min(endInLine, i + 12);
            parts.push(_spanHtml(lineTxt.slice(i, chunkEnd), hlCls ? `${hlCls} tp-read-done` : 'tp-read-done', rawPos));
            i = chunkEnd;
          } else if (!anchorPlaced && lineTxt[i].trim()) {
            const chunkEnd = Math.min(lineTxt.length, i + 8);
            parts.push(_spanHtml(lineTxt.slice(i, chunkEnd), hlCls ? `${hlCls} tp-reading-now` : 'tp-reading-now', rawPos, 'tpCaretAnchor'));
            anchorPlaced = true;
            i = chunkEnd;
          } else if (!anchorPlaced) {
            let wsEnd = i + 1;
            while (wsEnd < lineTxt.length && !lineTxt[wsEnd].trim()) wsEnd++;
            parts.push(_spanHtml(lineTxt.slice(i, wsEnd), hlCls, rawPos));
            i = wsEnd;
          } else {
            const chunkEnd = Math.min(lineTxt.length, i + 10);
            parts.push(_spanHtml(lineTxt.slice(i, chunkEnd), hlCls, rawPos));
            i = chunkEnd;
          }
        }
        charOff += lineTxt.length;
        if (li < lines.length - 1) {
          parts.push('<br>');
          charOff += 1;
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
    const dur = document.getElementById('prompterDurationLbl');
    if (typeof updatePrompterBudgetBadge === 'function') updatePrompterBudgetBadge();
    else if (dur) dur.textContent = `預估口播時長：${formatReadingDuration(raw)}`;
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
    const anchorMid = anRect.top + (anRect.height > 0 ? anRect.height * 0.5 : _tpFontPx * 0.88);
    const rawTarget = (anchorMid - stRect.top) + (stage.scrollTop || 0) - clientH * (_tpEyeYPct / 100);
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
        const eyeY = stRect.top + (stage.clientHeight || stRect.height || 340) * (_tpEyeYPct / 100);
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
    const guide = document.getElementById('prompterEyeGuide');
    const wrap = document.getElementById('prompterStageWrap');
    if (guide && wrap && !guide._tpBound && typeof guide.addEventListener === 'function') {
      guide._tpBound = true;
      let dragging = false;
      const moveFromClientY = (clientY) => {
        const wr = wrap.getBoundingClientRect?.();
        if (!wr || !wr.height) return;
        const pct = Math.round(_clamp(((clientY - wr.top) / wr.height) * 100, 4, 85, 28));
        if (pct !== _tpEyeYPct) onPrompterEyeYChanged(pct);
      };
      guide.addEventListener('pointerdown', (e) => {
        dragging = true;
        guide.classList?.add('dragging');
        if (typeof guide.setPointerCapture === 'function' && e.pointerId !== undefined) {
          try { guide.setPointerCapture(e.pointerId); } catch {}
        }
        e.preventDefault?.();
        moveFromClientY(e.clientY);
      });
      guide.addEventListener('pointermove', (e) => { if (dragging) moveFromClientY(e.clientY); });
      const endDrag = () => { if (!dragging) return; dragging = false; guide.classList?.remove('dragging'); };
      guide.addEventListener('pointerup', endDrag);
      guide.addEventListener('pointercancel', endDrag);
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('pointermove', (e) => { if (dragging) moveFromClientY(e.clientY); });
        window.addEventListener('pointerup', endDrag);
      }
    }
    if (!_tpWinBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      _tpWinBound = true;
      const onResizeSync = () => {
        const sec = document.getElementById('tab-prompter');
        if (sec?.classList?.contains('active')) _renderPrompterStage(true);
      };
      window.addEventListener('resize', onResizeSync);
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('fullscreenchange', onResizeSync);
      }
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
    if (res && res.matched) {
      const raw = String(cur.content || '');
      const tokens = parseTeleprompterHighlights(raw);
      const nextIdx = _advancePastTrailingPunct(raw, res.charIndex, tokens);
      if (nextIdx !== _tpCursor) {
        _tpCursor = nextIdx;
        cur.last_char_index = _tpCursor;
        _saveStore();
        _renderPrompterStage(false);
      }
    }
  }

  function _ensureVoiceCtrl() {
    if (_tpVoiceCtrl || !VoiceMod) return _tpVoiceCtrl;
    _tpVoiceCtrl = VoiceMod.createTeleprompterVoiceController({
      isPlaying: () => _tpPlaying && _tpVoiceFollow,
      getEngineMode: () => _tpVoiceEngine,
      getKeys: _getKeys,
      hasAnyAiKey: _hasAnyAiKey,
      getScriptHint: () => {
        const cur = _activeScript();
        if (!cur) return '';
        const win = String(cur.content || '').slice(Math.max(0, _tpCursor - 6), _tpCursor + 64);
        return win.replace(STAGE_CUE_RE, ' ').replace(/[【】*]/g, '').replace(/\s+/g, ' ').trim();
      },
      onStatus: (msg, kind) => _setVoiceStatus(msg, kind || ''),
      onHeardAlternatives: (alts, label) => _consumeHeardAlternatives(alts, label),
      onUtteranceReset: () => _ensureAligner()?.notifyUtteranceReset(),
      onPermissionDenied: (msg) => {
        pausePrompterIfPlaying();
        _setVoiceStatus(msg, 'err');
      },
      onFallbackCruise: (msg) => {
        _tpVoiceFollow = false;
        const chk = document.getElementById('chkPrompterVoiceFollow'); if (chk) chk.checked = false;
        _setVoiceStatus(msg, 'err');
        if (typeof showToast === 'function') showToast(msg, 'warn');
      },
    });
    return _tpVoiceCtrl;
  }

  function _stopVoiceFollow() { _tpVoiceCtrl?.stop(); }
  function _startVoiceFollow() { _ensureVoiceCtrl()?.start(); }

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
  function onPrompterSpeedChanged(val) { _tpSpeed = _clamp(val, 8, 180, 36); _saveStore(); _syncLayoutControls(); }
  function onPrompterWidthChanged(val) { _tpWidthPct = Math.round(_clamp(val, 30, 100, 82)); _saveStore(); _syncLayoutControls(); _renderPrompterStage(false); }
  function onPrompterEyeYChanged(val) {
    _tpEyeYPct = Math.round(_clamp(val, 4, 85, 28));
    _saveStore();
    _syncLayoutControls();
    _renderPrompterStage(true);
  }
  function onPrompterOffsetXChanged(val) {
    _tpOffsetXPct = Math.round(_clamp(val, -45, 45, 0));
    _saveStore();
    _syncLayoutControls();
    _renderPrompterStage(false);
  }
  function resetPrompterLayout() {
    _tpEyeYPct = 28;
    _tpOffsetXPct = 0;
    _tpWidthPct = 82;
    _saveStore();
    _syncLayoutControls();
    _renderPrompterStage(true);
    if (typeof showToast === 'function') showToast('已重置提詞機版面位置', 'success');
  }
  function onPrompterEngineChanged(val) {
    _tpVoiceEngine = (val === 'ai_live' || val === 'browser_sr') ? val : 'auto';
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
    resetWebTeleprompterStore,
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
    onPrompterEyeYChanged,
    onPrompterOffsetXChanged,
    resetPrompterLayout,
    onPrompterEngineChanged,
    onPrompterVoiceModeChanged,
    pausePrompterIfPlaying,
    togglePrompterFullscreen,
  };
});
