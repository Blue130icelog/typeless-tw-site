// Typeless TW Web v3.0.0 — Always-on-Top Document Picture-in-Picture Dynamic Island (with In-Page Fallback)
(function (global) {
  'use strict';

  let _pipWin = null;
  let _fallbackEl = null;
  let _lastState = { recording: false, paused: false, timer: '00:00', liveText: '', statusText: '就緒 · Alt+Space 開始錄音', chineseScript: 'traditional' };

  function _pipStyles() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const bg = isLight ? 'rgba(255,255,255,0.96)' : 'rgba(13,16,24,0.96)';
    const fg = isLight ? '#0f172a' : '#f8fafc';
    const muted = isLight ? '#64748b' : '#94a3b8';
    const border = isLight ? '#cbd5e1' : 'rgba(255,255,255,0.14)';
    const cardBg = isLight ? '#f1f5f9' : '#1a2130';
    return `
      *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang TC","Microsoft JhengHei UI",sans-serif;}
      body{margin:0;padding:12px;background:${isLight ? '#f5f7fb' : '#0b0e14'};color:${fg};overflow:hidden;}
      .island{background:${bg};border:1px solid ${border};border-radius:18px;padding:11px 13px;display:flex;flex-direction:column;gap:8px;box-shadow:0 12px 32px rgba(0,0,0,.28);height:calc(100vh - 24px);}
      .top{display:flex;align-items:center;gap:8px;}
      .dot{width:8px;height:8px;border-radius:50%;background:#6366f1;flex-shrink:0;}
      .dot.rec{background:#f43f5e;box-shadow:0 0 0 4px rgba(244,63,94,.22);}
      .dot.pause{background:#f59e0b;}
      .dot.ok{background:#10b981;}
      .title{font-size:12.5px;font-weight:700;white-space:nowrap;}
      .timer{margin-left:auto;font-family:ui-monospace,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;font-size:12px;color:${muted};font-weight:700;}
      .wave{width:100%;height:30px;display:block;border-radius:10px;background:${cardBg};}
      .sub{flex:1;min-height:36px;max-height:76px;overflow-y:auto;font-size:12.5px;line-height:1.45;color:${fg};background:${cardBg};border-radius:10px;padding:6px 9px;word-break:break-word;}
      .btns{display:flex;gap:6px;}
      button{border:1px solid ${border};border-radius:10px;padding:7px 10px;font-size:12px;font-weight:700;cursor:pointer;background:${cardBg};color:${fg};transition:transform .08s,opacity .12s;}
      button:active{transform:scale(.96);}
      .pri{flex:1;background:#4f46e5;color:#fff;border-color:#4f46e5;}
      .pri.rec{background:#e11d48;border-color:#e11d48;}
      .ok{background:#059669;color:#fff;border-color:#059669;}
    `;
  }

  function _islandMarkup() {
    return `
      <div class="island">
        <div class="top">
          <span class="dot" id="pipDot"></span>
          <span class="title" id="pipTitle">Typeless TW 靈動島</span>
          <span class="timer" id="pipTimer">00:00</span>
        </div>
        <canvas class="wave" id="pipWaveCanvas" width="300" height="30"></canvas>
        <div class="sub" id="pipSub">就緒 · 點開始說話，說完自動複製</div>
        <div class="btns">
          <button type="button" class="pri" id="pipBtnRec">開始說話</button>
          <button type="button" id="pipBtnPause" style="display:none;">暫停</button>
          <button type="button" id="pipBtnScript">繁／簡：繁體</button>
          <button type="button" id="pipBtnCopy">複製</button>
        </div>
      </div>`;
  }

  function _getRootDoc() {
    if (_pipWin && !_pipWin.closed) return _pipWin.document;
    return _fallbackEl ? document : null;
  }

  function _bindControls(root, isPip) {
    const q = (id) => (isPip ? root.getElementById(id) : root.querySelector('#' + id));
    const btnRec = q('pipBtnRec');
    const btnPause = q('pipBtnPause');
    const btnScript = q('pipBtnScript');
    const btnCopy = q('pipBtnCopy');
    if (btnRec) btnRec.onclick = () => { if (typeof toggleVoiceRecord === 'function') toggleVoiceRecord(); };
    if (btnPause) btnPause.onclick = () => { if (typeof toggleVoicePause === 'function') toggleVoicePause(); };
    if (btnScript) btnScript.onclick = () => { if (typeof toggleOutputChineseScript === 'function') toggleOutputChineseScript(); };
    if (btnCopy) btnCopy.onclick = () => {
      const txt = (document.getElementById('voiceOutput')?.value || _lastState.liveText || '').trim();
      if (!txt) return;
      navigator.clipboard.writeText(txt).then(() => {
        btnCopy.classList.add('ok'); btnCopy.textContent = '已複製';
        setTimeout(() => { btnCopy.classList.remove('ok'); btnCopy.textContent = '複製'; }, 1200);
      }).catch(() => {});
    };
  }

  function _applyUiPatch(patch = {}) {
    Object.assign(_lastState, patch);
    const isPip = Boolean(_pipWin && !_pipWin.closed);
    const root = isPip ? _pipWin.document : _fallbackEl;
    if (!root) return;
    const q = (id) => (isPip ? root.getElementById(id) : root.querySelector('#' + id));
    const dot = q('pipDot'), title = q('pipTitle'), timer = q('pipTimer'), sub = q('pipSub');
    const btnRec = q('pipBtnRec'), btnPause = q('pipBtnPause'), btnScript = q('pipBtnScript'), btnCopy = q('pipBtnCopy'), cvs = q('pipWaveCanvas');
    if (dot) dot.className = 'dot' + (_lastState.paused ? ' pause' : (_lastState.recording ? ' rec' : (patch.copied ? ' ok' : '')));
    if (title) title.textContent = _lastState.paused ? '已暫停' : (_lastState.recording ? '聆聽中' : (_lastState.statusText || 'Typeless TW 靈動島'));
    if (timer && _lastState.timer) timer.textContent = _lastState.timer;
    if (sub && typeof patch.liveText === 'string') sub.textContent = patch.liveText || '聆聽中...';
    if (btnRec) {
      btnRec.textContent = _lastState.recording ? '停止並精修' : '開始說話';
      btnRec.classList.toggle('rec', Boolean(_lastState.recording));
    }
    if (btnPause) {
      btnPause.style.display = _lastState.recording ? '' : 'none';
      btnPause.textContent = _lastState.paused ? '繼續' : '暫停';
    }
    if (btnScript) {
      const eff = _lastState.chineseScript || (typeof getOutputChineseScript === 'function' ? getOutputChineseScript() : 'traditional');
      btnScript.textContent = eff === 'simplified' ? '繁／簡：簡體' : '繁／簡：繁體';
    }
    if (patch.copied && btnCopy) {
      btnCopy.classList.add('ok'); btnCopy.textContent = '已複製';
      setTimeout(() => { btnCopy.classList.remove('ok'); btnCopy.textContent = '複製'; }, 1400);
    }
    if (typeof patch.waveCanvasFn === 'function' && cvs) {
      try { patch.waveCanvasFn(cvs); } catch {}
    }
  }

  function _openFallbackIsland() {
    if (_fallbackEl) { _fallbackEl.remove(); _fallbackEl = null; return false; }
    const box = document.createElement('div');
    box.id = 'ttwFallbackPipIsland';
    box.className = 'ttw-fallback-pip';
    box.innerHTML = `<div class="ttw-fp-hdr"><span>Typeless 迷你靈動島</span><button type="button" class="chip-x" id="pipCloseFallback" aria-label="關閉">×</button></div>${_islandMarkup()}`;
    document.body.appendChild(box);
    _fallbackEl = box;
    box.querySelector('#pipCloseFallback').onclick = () => { box.remove(); _fallbackEl = null; };
    _bindControls(box, false);
    _applyUiPatch({});
    showToast('已開啟頁內迷你靈動島（Chrome/Edge 電腦版支援跨視窗永遠置頂）');
    return true;
  }

  async function toggleWebPipIsland() {
    if (_pipWin && !_pipWin.closed) {
      _pipWin.close();
      _pipWin = null;
      return;
    }
    if (global.documentPictureInPicture && typeof global.documentPictureInPicture.requestWindow === 'function') {
      try {
        const win = await global.documentPictureInPicture.requestWindow({ width: 380, height: 210 });
        _pipWin = win;
        const styleEl = win.document.createElement('style');
        styleEl.textContent = _pipStyles();
        win.document.head.appendChild(styleEl);
        win.document.body.innerHTML = _islandMarkup();
        _bindControls(win.document, true);
        _applyUiPatch({});
        win.document.addEventListener('keydown', (e) => {
          if (e.altKey && e.code === 'Space') {
            e.preventDefault();
            if (typeof toggleVoiceRecord === 'function') toggleVoiceRecord();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (typeof cancelVoiceRecord === 'function') cancelVoiceRecord();
          }
        });
        // 關鍵保護：關閉 PiP 小窗時只卸載小窗視圖，絕不中斷進行中的錄音！
        win.addEventListener('pagehide', () => { _pipWin = null; });
        showToast('已開啟永遠置頂懸浮靈動島（浮於 Word / HIS / LINE 最上層）', 'success');
        return;
      } catch (err) {
        console.warn('Document PiP fallback:', err);
      }
    }
    _openFallbackIsland();
  }

  global.toggleWebPipIsland = toggleWebPipIsland;
  global.updateWebPipIsland = _applyUiPatch;
  if (typeof WebBus !== 'undefined') {
    WebBus.on((msg) => {
      if (msg.type === 'theme' && _pipWin && !_pipWin.closed) {
        const stEl = _pipWin.document.querySelector('style');
        if (stEl) stEl.textContent = _pipStyles();
      }
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
