// Typeless TW Web v3.0.0 — Bidirectional Free-Language Interpreter (25-Lang A/B, Swap, 60fps Wave & Markdown Export)
let interpRec = null, interpSide = '', interpAudioCtx = null, interpAnalyser = null, interpRaf = 0, interpLog = [];

function swapInterpLanguages() {
  const a = document.getElementById('interpLangA'), b = document.getElementById('interpLangB');
  if (!a || !b) return;
  const tmp = a.value; a.value = b.value; b.value = tmp;
  localStorage.setItem('ttw_interp_lang_a', a.value);
  localStorage.setItem('ttw_interp_lang_b', b.value);
  syncInterpHeaders();
}
function syncInterpHeaders() {
  const a = document.getElementById('interpLangA')?.value || 'zh_tw';
  const b = document.getElementById('interpLangB')?.value || 'en';
  localStorage.setItem('ttw_interp_lang_a', a); localStorage.setItem('ttw_interp_lang_b', b);
  const nameA = (LANGUAGES.find(l => l.id === a)?.label || a).replace(/^.+?\s(?=\S)/, '').split(' (')[0];
  const nameB = (LANGUAGES.find(l => l.id === b)?.label || b).replace(/^.+?\s(?=\S)/, '').split(' (')[0];
  if (document.getElementById('interpHdrA')) document.getElementById('interpHdrA').textContent = `A 方（${nameA} → ${nameB}）`;
  if (document.getElementById('interpHdrB')) document.getElementById('interpHdrB').textContent = `B 方（${nameB} → ${nameA}）`;
}
function _drawInterpWave(side) {
  if (!interpAnalyser) return;
  const cvs = document.getElementById('interpWave' + side);
  if (cvs) {
    const td = new Uint8Array(interpAnalyser.fftSize); interpAnalyser.getByteTimeDomainData(td);
    let sq = 0; for (let i = 0; i < td.length; i++) { const n = (td[i] - 128) / 128; sq += n * n; }
    const lvl = Math.min(1, Math.sqrt(sq / td.length) * 6.5);
    const ctx = cvs.getContext('2d'), w = cvs.width, h = cvs.height;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = side === 'A' ? '#6366f1' : '#0d9488';
    const bars = 16, bw = 4, gap = 4, sx = (w - bars * (bw + gap)) / 2, t = Date.now() / 160;
    for (let i = 0; i < bars; i++) {
      const env = 0.25 + 0.75 * Math.sin(Math.PI * i / (bars - 1));
      const bh = Math.max(3, (0.14 + lvl * env * (0.55 + 0.45 * Math.sin(t + i * 0.6))) * (h - 4));
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(sx + i * (bw + gap), (h - bh) / 2, bw, bh, 2); else ctx.rect(sx + i * (bw + gap), (h - bh) / 2, bw, bh); ctx.fill();
    }
  }
  interpRaf = requestAnimationFrame(() => _drawInterpWave(side));
}
async function toggleInterp(side) {
  const btn = document.getElementById('btnInterp' + side), st = document.getElementById('interpStatus');
  if (interpRec) {
    const prev = interpSide, prevBtn = document.getElementById('btnInterp' + prev), old = interpRec;
    interpRec = null; interpSide = '';
    cancelAnimationFrame(interpRaf);
    if (interpAudioCtx) { try { interpAudioCtx.close(); } catch {} interpAudioCtx = null; interpAnalyser = null; }
    document.querySelectorAll('.interp-wave').forEach(c => { c.style.display = 'none'; });
    AudioCompressorWeb?.ScreenWakeLockGuard?.release('interp');
    if (prevBtn) { prevBtn.textContent = prev === 'A' ? 'A 方開始說話' : 'B 方開始說話'; prevBtn.classList.remove('btn-danger'); prevBtn.classList.add('btn-primary'); }
    try { if (old.state !== 'inactive') old.stop(); } catch {}
    if (prev === side) return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunksLocal = []; interpSide = side;
    const recLocal = AudioCompressorWeb.createOptimalMediaRecorder(stream); interpRec = recLocal;
    recLocal.ondataavailable = e => { if (e.data.size > 0) chunksLocal.push(e.data); };
    const langMapTiny = { zh_tw: 'zh-Hant', zh_cn: 'zh-Hans', cantonese: 'yue', en: 'en', ja: 'ja', ko: 'ko', vi: 'vi', id: 'id', ms: 'ms', th: 'th', fr: 'fr', de: 'de', es: 'es', it: 'it', pt: 'pt', ru: 'ru', uk: 'uk', ar: 'ar', hi: 'hi', nl: 'nl', tr: 'tr', pl: 'pl', sv: 'sv' };
    recLocal.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      st.textContent = '口譯中...';
      try {
        const mime = (recLocal.mimeType || 'audio/webm').split(';')[0];
        const lA = LANGUAGES.find(l => l.id === document.getElementById('interpLangA')?.value) || LANGUAGES[24];
        const lB = LANGUAGES.find(l => l.id === document.getElementById('interpLangB')?.value) || LANGUAGES[2];
        const srcLang = side === 'A' ? lA : lB;
        const target = side === 'A' ? lB : lA;
        const outEl = document.getElementById('interpOut' + side);
        let res = '';
        const hasCloud = typeof hasAnyConfiguredAiKey === 'function' ? hasAnyConfiguredAiKey() : Boolean(state.apiKey || state.groqKey);
        const wantTiny = typeof WebTinyAsr !== 'undefined' && (state.sttPreference === 'local:tinyasr' || !hasCloud);
        if (wantTiny) {
          const tinyCode = langMapTiny[srcLang.id] || '';
          const pk = tinyCode ? WebTinyAsr.findPackForLang(tinyCode) : null;
          if (pk && await WebTinyAsr.isPackInstalled(pk.id)) {
            const rawBuf = await new Blob(chunksLocal, { type: mime }).arrayBuffer();
            const tmpCtx = new (window.AudioContext || window.webkitAudioContext)();
            const dec = await tmpCtx.decodeAudioData(rawBuf.slice(0));
            await tmpCtx.close().catch(() => {});
            const offCtx = new OfflineAudioContext(1, Math.max(1, Math.ceil(dec.duration * 16000)), 16000);
            const srcNode = offCtx.createBufferSource(); srcNode.buffer = dec; srcNode.connect(offCtx.destination); srcNode.start(0);
            const pcm16k = (await offCtx.startRendering()).getChannelData(0);
            const cues = await WebTinyAsr.transcribeFloat32ToCues(pcm16k, { lang: tinyCode });
            const origText = cues.map(c => c.text).join(' ').trim();
            if (origText) {
              if (hasCloud && typeof callActiveTextStream === 'function') {
                const tSys = `Translate the transcript accurately into ${target.prompt}. Output translation only.`;
                const trText = await callActiveTextStream(origText, tSys, p => { if (outEl) outEl.value = `${origText}\n${p}`; });
                res = `${origText}\n${trText}`;
              } else {
                res = origText;
              }
            }
          }
        }
        if (!res) {
          const sys = `You are a face-to-face interpreter. Output line 1 as cleaned original transcript, line 2 as natural translation into ${target.prompt}. No labels or extra commentary.${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt(target.id, srcLang.id) : ''}`;
          res = await callAudioAiWithFallback(new Blob(chunksLocal, { type: mime }), mime, sys, 'Interpret this speech.', p => { if (outEl) outEl.value = p; }, true);
        }
        if (outEl) outEl.value = res;
        const lines = res.split('\n').map(s => s.trim()).filter(Boolean);
        const trans = (target.id === 'nan_tw') ? (extractTailoForTts(res) || res) : (lines.length >= 2 ? lines.slice(1).join('\n') : res);
        if (outEl) outEl.dataset.trans = trans;
        interpLog.push({ ts: new Date().toLocaleTimeString('zh-TW', { hour12: false }), side, target: target.label, text: res });
        if (document.getElementById('chkInterpAutoSpeak')?.checked) speakText(trans, target.id);
        st.className = 'status ok'; st.textContent = '口譯完成。';
      } catch (err) { st.className = 'status err'; st.textContent = err.message; }
    };
    interpAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    interpAnalyser = interpAudioCtx.createAnalyser(); interpAnalyser.fftSize = 128;
    interpAudioCtx.createMediaStreamSource(stream).connect(interpAnalyser);
    const waveCvs = document.getElementById('interpWave' + side);
    if (waveCvs) waveCvs.style.display = 'block';
    _drawInterpWave(side);
    AudioCompressorWeb?.ScreenWakeLockGuard?.acquire('interp');
    recLocal.start();
    btn.textContent = '結束說話並口譯'; btn.classList.remove('btn-primary'); btn.classList.add('btn-danger');
    st.className = 'status'; st.textContent = `${side} 方聆聽中...`;
  } catch (err) { st.className = 'status err'; st.textContent = '無法存取麥克風：' + err.message; }
}
function exportInterpLogMd() {
  if (!interpLog.length) return showToast('目前沒有口譯對話紀錄', 'warn');
  const md = interpLog.map(x => `### [${x.ts}] ${x.side} 方 → ${x.target}\n${x.text}`).join('\n\n');
  downloadTextFile('TypelessTW_口譯紀錄.md', md);
}
function speakInterpSide(side) {
  const outEl = document.getElementById('interpOut' + side);
  if (!outEl) return;
  const targetLangId = side === 'A' ? (document.getElementById('interpLangB')?.value || 'en') : (document.getElementById('interpLangA')?.value || 'zh_tw');
  speakText(outEl.dataset.trans || outEl.value, targetLangId);
}
const INTERP_FONT_DEFAULT = 20;
function applyInterpFont(px) {
  const c = Math.max(14, Math.min(64, Math.round(Number(px) || INTERP_FONT_DEFAULT)));
  document.documentElement.style.setProperty('--interp-font', c + 'px');
  if (document.getElementById('interpFontLabel')) document.getElementById('interpFontLabel').textContent = c + 'px';
  try { localStorage.setItem('ttw_interp_font_px', String(c)); } catch {}
}
function adjustInterpFont(d) { applyInterpFont((Number(localStorage.getItem('ttw_interp_font_px')) || INTERP_FONT_DEFAULT) + d); }
function resetInterpFont() { applyInterpFont(INTERP_FONT_DEFAULT); }
(function initInterpUi() {
  const run = () => { applyInterpFont(Number(localStorage.getItem('ttw_interp_font_px')) || INTERP_FONT_DEFAULT); syncInterpHeaders(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
