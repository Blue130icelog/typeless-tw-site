// Typeless TW Web v3.0.0 — Voice-Following Cloud Teleprompter (100% synced schema with desktop/Android teleprompter_store)
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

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
      if (m.index > last) tokens.push({ text: src.slice(last, m.index), hl: false, rawStart: last, rawEnd: m.index });
      tokens.push({ text: m[1] || m[2] || '', hl: true, rawStart: m.index, rawEnd: m.index + m[0].length });
      last = m.index + m[0].length;
    }
    if (last < src.length) tokens.push({ text: src.slice(last), hl: false, rawStart: last, rawEnd: src.length });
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

  function advanceTeleprompterCursor(scriptText, currentIdx, spokenChunk) {
    const normChar = (c) => /[a-z0-9\u4e00-\u9fff]/i.test(c) ? c.toLowerCase() : '';
    const spoken = Array.from(String(spokenChunk || '')).map(normChar).join('').slice(-18);
    if (spoken.length < 2) return currentIdx;
    const text = String(scriptText || '');
    const winStart = Math.max(0, currentIdx - 6);
    const winEnd = Math.min(text.length, currentIdx + 120);
    // 建立視窗正規化字元與原索引對照
    let normWin = '';
    const idxMap = [];
    for (let i = winStart; i < winEnd; i++) {
      const nc = normChar(text[i]);
      if (nc) { normWin += nc; idxMap.push(i); }
    }
    // 優先匹配最後 4~8 字尾段
    for (let len = Math.min(8, spoken.length); len >= 2; len--) {
      const needle = spoken.slice(-len);
      const hit = normWin.indexOf(needle);
      if (hit >= 0) {
        const nextRawIdx = idxMap[Math.min(idxMap.length - 1, hit + needle.length - 1)] + 1;
        if (nextRawIdx > currentIdx) return nextRawIdx;
      }
    }
    return currentIdx;
  }

  // ---------- Browser State & UI ----------
  let _tpState = null, _tpPlaying = false, _tpVoiceFollow = false, _tpRec = null, _tpScrollRaf = 0, _tpMirror = false, _tpFontPx = 30;
  let _tpSpeed = 36, _tpWidthPct = 82, _tpCursor = 0;

  function _defaultState() {
    return {
      active_script_id: 'builtin_welcome_v1',
      settings: { font_size: 30, mirror_x: false, speed: 36, width_pct: 82 },
      scripts: [{ id: 'builtin_welcome_v1', title: '範例講稿', content: DEFAULT_CONTENT, last_char_index: 0, updated_at: 1 }],
      deleted: {},
    };
  }
  function _loadStore() {
    if (_tpState) return _tpState;
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (raw && Array.isArray(raw.scripts) && raw.scripts.length) _tpState = raw;
      else _tpState = _defaultState();
    } catch { _tpState = _defaultState(); }
    _tpFontPx = Number(_tpState.settings?.font_size || 30);
    _tpMirror = Boolean(_tpState.settings?.mirror_x);
    _tpSpeed = Number(_tpState.settings?.speed || 36);
    _tpWidthPct = Number(_tpState.settings?.width_pct || 82);
    return _tpState;
  }
  function _saveStore() {
    const st = _loadStore();
    st.settings = { font_size: _tpFontPx, mirror_x: _tpMirror, speed: _tpSpeed, width_pct: _tpWidthPct };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch {}
  }
  function _activeScript() {
    const st = _loadStore();
    return st.scripts.find(s => s.id === st.active_script_id) || st.scripts[0];
  }
  function exportWebTeleprompterStore() { return _loadStore(); }
  function applyMergedTeleprompterStore(merged) {
    if (!merged || !Array.isArray(merged.scripts)) return;
    _tpState = merged;
    if (!_tpState.scripts.length) _tpState = _defaultState();
    _saveStore();
    _renderPrompterSelect();
    _renderPrompterStage();
  }

  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function _renderPrompterSelect() {
    const sel = document.getElementById('prompterScriptSelect');
    if (!sel) return;
    const st = _loadStore();
    sel.innerHTML = st.scripts.map(s => `<option value="${_esc(s.id)}">${_esc(s.title || '未命名講稿')}</option>`).join('');
    const cur = _activeScript();
    if (cur) sel.value = cur.id;
    const ed = document.getElementById('prompterEditor');
    if (ed && cur && document.activeElement !== ed) ed.value = cur.content || '';
    const dur = document.getElementById('prompterDurationLbl');
    if (dur && cur) dur.textContent = `預估口播時長：${formatReadingDuration(cur.content)}`;
  }
  function _renderPrompterStage() {
    const stage = document.getElementById('prompterStage');
    const contentEl = document.getElementById('prompterTextFlow');
    const cur = _activeScript();
    if (!stage || !contentEl || !cur) return;
    stage.style.fontSize = `${_tpFontPx}px`;
    contentEl.style.maxWidth = `${_tpWidthPct}%`;
    contentEl.style.transform = _tpMirror ? 'scaleX(-1)' : 'none';
    const raw = cur.content || '';
    const tokens = parseTeleprompterHighlights(raw);
    contentEl.innerHTML = tokens.map((tk) => {
      const done = tk.rawEnd <= _tpCursor;
      const cls = tk.hl ? 'tp-hl' : '';
      const dim = done ? ' tp-read-done' : '';
      return `<span class="${cls}${dim}">${_esc(tk.text).replace(/\n/g, '<br>')}</span>`;
    }).join('');
    const fLbl = document.getElementById('prompterFontLbl'); if (fLbl) fLbl.textContent = `${_tpFontPx}px`;
    const dur = document.getElementById('prompterDurationLbl'); if (dur) dur.textContent = `預估口播時長：${formatReadingDuration(raw)}`;
  }

  function _scrollStep() {
    if (!_tpPlaying || _tpVoiceFollow) return;
    const stage = document.getElementById('prompterStage');
    if (stage) stage.scrollTop += _tpSpeed / 60;
    _tpScrollRaf = requestAnimationFrame(_scrollStep);
  }
  function _stopVoiceFollow() {
    if (_tpRec) { try { _tpRec.onend = null; _tpRec.stop(); } catch {} _tpRec = null; }
  }
  function _startVoiceFollow() {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) {
      _tpVoiceFollow = false;
      const chk = document.getElementById('chkPrompterVoiceFollow'); if (chk) chk.checked = false;
      if (typeof showToast === 'function') showToast('此瀏覽器不支援語音跟讀，已自動切回等速自動滾動', 'warn');
      _tpScrollRaf = requestAnimationFrame(_scrollStep);
      return;
    }
    const start = () => {
      _tpRec = new SR();
      _tpRec.lang = 'zh-TW'; _tpRec.interimResults = true; _tpRec.continuous = true;
      _tpRec.onresult = (e) => {
        if (!_tpPlaying || !_tpVoiceFollow) return;
        let lastTxt = '';
        for (let i = Math.max(0, e.resultIndex - 1); i < e.results.length; i++) lastTxt += e.results[i][0].transcript;
        const cur = _activeScript();
        if (!cur) return;
        const nextIdx = advanceTeleprompterCursor(cur.content || '', _tpCursor, lastTxt);
        if (nextIdx > _tpCursor) {
          _tpCursor = nextIdx;
          cur.last_char_index = nextIdx;
          _renderPrompterStage();
          const stage = document.getElementById('prompterStage');
          const ratio = cur.content.length ? (nextIdx / cur.content.length) : 0;
          if (stage) stage.scrollTo({ top: Math.max(0, ratio * stage.scrollHeight - stage.clientHeight * 0.3), behavior: 'smooth' });
        }
      };
      _tpRec.onend = () => { if (_tpPlaying && _tpVoiceFollow) try { start(); } catch {} };
      try { _tpRec.start(); } catch {}
    };
    start();
  }

  function onPrompterTabOpened() { _renderPrompterSelect(); _renderPrompterStage(); }
  function onPrompterScriptSelected(id) {
    const st = _loadStore(); st.active_script_id = id; _tpCursor = Number(_activeScript()?.last_char_index || 0);
    _saveStore(); _renderPrompterSelect(); _renderPrompterStage();
  }
  function onPrompterEditorInput(val) {
    const cur = _activeScript(); if (!cur) return;
    cur.content = String(val || ''); cur.updated_at = Date.now();
    _saveStore(); _renderPrompterStage();
  }
  async function createNewPrompterScript() {
    const title = await TypelessWebModal.prompt('新增提詞機講稿', '請輸入講稿標題：', { placeholder: '例如：衛教直播開場' });
    if (!title || !title.trim()) return;
    const id = 'web_' + Date.now().toString(36);
    const st = _loadStore();
    st.scripts.unshift({ id, title: title.trim(), content: '', last_char_index: 0, updated_at: Date.now() });
    st.active_script_id = id; _tpCursor = 0; _saveStore(); _renderPrompterSelect(); _renderPrompterStage();
    showToast('已建立新講稿', 'success');
  }
  function importVoiceToPrompter() {
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) { showToast('語音輸入框目前是空的', 'warn'); return; }
    const cur = _activeScript(); if (!cur) return;
    cur.content = txt; cur.last_char_index = 0; cur.updated_at = Date.now(); _tpCursor = 0;
    _saveStore(); _renderPrompterSelect(); _renderPrompterStage();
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
    _saveStore(); _renderPrompterSelect(); _renderPrompterStage();
  }
  function togglePrompterPlay() {
    _tpPlaying = !_tpPlaying;
    const btn = document.getElementById('btnPrompterPlay');
    if (btn) { btn.textContent = _tpPlaying ? '暫停滾動' : '開始提詞'; btn.classList.toggle('btn-danger', _tpPlaying); btn.classList.toggle('btn-primary', !_tpPlaying); }
    _tpVoiceFollow = Boolean(document.getElementById('chkPrompterVoiceFollow')?.checked);
    cancelAnimationFrame(_tpScrollRaf); _stopVoiceFollow();
    if (_tpPlaying) {
      if (typeof AudioCompressorWeb !== 'undefined') AudioCompressorWeb.ScreenWakeLockGuard.acquire('prompter');
      if (_tpVoiceFollow) _startVoiceFollow(); else _tpScrollRaf = requestAnimationFrame(_scrollStep);
    } else if (typeof AudioCompressorWeb !== 'undefined') {
      AudioCompressorWeb.ScreenWakeLockGuard.release('prompter');
    }
  }
  function resetPrompterPosition() {
    _tpCursor = 0; const cur = _activeScript(); if (cur) cur.last_char_index = 0;
    const stage = document.getElementById('prompterStage'); if (stage) stage.scrollTop = 0;
    _saveStore(); _renderPrompterStage();
  }
  function togglePrompterMirror() { _tpMirror = !_tpMirror; _saveStore(); _renderPrompterStage(); }
  function adjustPrompterFont(delta) { _tpFontPx = Math.max(20, Math.min(64, _tpFontPx + delta)); _saveStore(); _renderPrompterStage(); }
  function onPrompterSpeedChanged(val) { _tpSpeed = Math.max(8, Math.min(180, Number(val) || 36)); _saveStore(); }
  function onPrompterWidthChanged(val) { _tpWidthPct = Math.max(50, Math.min(100, Number(val) || 82)); _saveStore(); _renderPrompterStage(); }
  function onPrompterVoiceModeChanged() {
    _tpVoiceFollow = Boolean(document.getElementById('chkPrompterVoiceFollow')?.checked);
    if (!_tpPlaying) return;
    cancelAnimationFrame(_tpScrollRaf);
    _stopVoiceFollow();
    if (_tpVoiceFollow) _startVoiceFollow();
    else _tpScrollRaf = requestAnimationFrame(_scrollStep);
  }
  function pausePrompterIfPlaying() {
    if (!_tpPlaying) return;
    _tpPlaying = false;
    cancelAnimationFrame(_tpScrollRaf);
    _stopVoiceFollow();
    const btn = document.getElementById('btnPrompterPlay');
    if (btn) { btn.textContent = '開始提詞'; btn.classList.remove('btn-danger'); btn.classList.add('btn-primary'); }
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
    onPrompterVoiceModeChanged,
    pausePrompterIfPlaying,
    togglePrompterFullscreen,
  };
});
