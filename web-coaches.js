// Typeless TW Web v3.0.0 — Pronunciation Shadowing Coach & History Rewrite Modal
(function (global) {
  'use strict';

  let _shadowTarget = '', _shadowLang = 'en', _shadowRec = null, _shadowStream = null, _shadowChunks = [], _shadowAudioUrl = null, _shadowAudioEl = null;

  function openShadowCoach(text, langId) {
    const clean = String(text || '').trim();
    if (!clean) return showToast('目前沒有可供跟讀的文字', 'warn');
    _shadowTarget = clean; _shadowLang = langId || 'en';
    document.getElementById('shadowTargetText').textContent = clean;
    document.getElementById('shadowStatus').textContent = '先聽一次標準發音，再點「開始跟讀錄音」照著念，完成後進行 AI 發音評分。';
    document.getElementById('shadowResult').innerHTML = '評分會顯示：<b>總分 / 準確 / 流暢 / 語調</b>、逐字紅綠燈標記與繁體中文嘴型建議。';
    const mine = document.getElementById('btnShadowMine');
    if (mine) { mine.disabled = true; mine.style.opacity = '0.45'; }
    const rec = document.getElementById('btnShadowRec');
    if (rec) { rec.textContent = '開始跟讀錄音'; rec.className = 'btn btn-primary'; }
    document.getElementById('shadowModal')?.classList.add('show');
  }
  function openShadowFromVoice() {
    const mode = document.getElementById('voiceMode')?.value || 'dictate';
    openShadowCoach(document.getElementById('voiceOutput')?.value || '', mode === 'translate' ? (document.getElementById('targetLang')?.value || 'en') : 'zh_tw');
  }
  function openShadowFromHistory(idx) {
    const h = state.history[idx]; if (!h) return;
    const m = String(h.mode || '');
    const lid = m.startsWith('translate:') ? m.split(':')[1] : (m === 'translate' ? (document.getElementById('targetLang')?.value || 'en') : 'zh_tw');
    openShadowCoach(h.output_text, lid);
  }
  function closeShadowCoach() {
    try { if (_shadowRec && _shadowRec.state === 'recording') _shadowRec.stop(); } catch {}
    try { _shadowStream?.getTracks().forEach(t => t.stop()); } catch {}
    try { _shadowAudioEl?.pause(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
    _shadowRec = null; _shadowStream = null;
    document.getElementById('shadowModal')?.classList.remove('show');
  }
  function playShadowRef(rate) {
    try { _shadowAudioEl?.pause(); } catch {}
    speakText(_shadowTarget, _shadowLang, rate);
    document.getElementById('shadowStatus').textContent = rate < 1 ? '正在播放 0.75x 慢速示範...' : '正在播放 1.0x 標準示範...';
  }
  function playShadowMine() {
    if (!_shadowAudioUrl) return;
    try { window.speechSynthesis?.cancel(); } catch {}
    try { _shadowAudioEl?.pause(); } catch {}
    _shadowAudioEl = new Audio(_shadowAudioUrl);
    _shadowAudioEl.play().catch(() => showToast('無法播放錄音', 'error'));
  }
  async function toggleShadowRecord() {
    const recBtn = document.getElementById('btnShadowRec'), statusEl = document.getElementById('shadowStatus');
    if (_shadowRec && _shadowRec.state === 'recording') {
      _shadowRec.stop(); recBtn.textContent = '開始跟讀錄音'; recBtn.className = 'btn btn-primary'; return;
    }
    try { window.speechSynthesis?.cancel(); } catch {}
    try { _shadowAudioEl?.pause(); } catch {}
    try {
      _shadowStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      _shadowRec = (typeof AudioCompressorWeb !== 'undefined') ? AudioCompressorWeb.createOptimalMediaRecorder(_shadowStream) : new MediaRecorder(_shadowStream);
      _shadowChunks = [];
      _shadowRec.ondataavailable = e => { if (e.data?.size > 0) _shadowChunks.push(e.data); };
      _shadowRec.onstop = async () => {
        try { _shadowStream?.getTracks().forEach(t => t.stop()); } catch {}
        _shadowStream = null;
        const blob = new Blob(_shadowChunks, { type: _shadowRec?.mimeType || 'audio/webm' });
        if (blob.size < 800) { statusEl.textContent = '錄音時間過短，請唸完整句再停止。'; return; }
        if (_shadowAudioUrl) URL.revokeObjectURL(_shadowAudioUrl);
        _shadowAudioUrl = URL.createObjectURL(blob);
        const mine = document.getElementById('btnShadowMine'); if (mine) { mine.disabled = false; mine.style.opacity = '1'; }
        await _evalShadowBlob(blob);
      };
      _shadowRec.start();
      recBtn.textContent = '停止錄音並 AI 評分'; recBtn.className = 'btn btn-danger';
      statusEl.textContent = '錄音中... 自然唸出上方句子後再按一次按鈕。';
    } catch (err) { statusEl.textContent = '無法啟動麥克風：' + (err.message || err); }
  }
  async function _evalShadowBlob(blob) {
    const statusEl = document.getElementById('shadowStatus'), resEl = document.getElementById('shadowResult'), recBtn = document.getElementById('btnShadowRec');
    if (!state.apiKey) { statusEl.textContent = '已錄音完成（可點「聽我的錄音」對照）；填入 Gemini API Key 即可 AI 評分。'; return; }
    recBtn.disabled = true; statusEl.textContent = 'Gemini 正在分析發音、重音與語調...';
    try {
      const b64 = await blobToBase64(blob);
      const mime = (blob.type || 'audio/webm').split(';')[0];
      const langObj = LANGUAGES.find(l => l.id === _shadowLang) || LANGUAGES[0];
      const sys = '你是母語級外語發音教練，擅長教台灣學習者改善口音與語調。請直接聆聽原始錄音並只回傳 JSON：{"score":0到100,"accuracy":0到100,"fluency":0到100,"intonation":0到100,"heard":"實際聽到內容","words":[{"text":"單字","status":"good|warn|bad","note":"10字內繁中提示"}],"tips":["嘴型/重音建議"],"summary":"簡短總評"}。';
      const track = (typeof WebModelCatalog !== 'undefined' && WebModelCatalog.getSpecialTrackModels)
        ? WebModelCatalog.getSpecialTrackModels('gemini_audio_scoring')
        : [];
      const curSafe = (state.model && !/^gemini-transcribe/i.test(state.model) && state.model.includes('gemini')) ? [state.model] : [];
      const candidates = Array.from(new Set([...track, ...curSafe, 'gemini-flash-latest']));
      let data = null, lastErr = '';
      for (const mdl of candidates) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text: `目標語言：${langObj.label}\n目標句子：\n${_shadowTarget}` }, { inlineData: { mimeType: mime, data: b64 } }] }],
            generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
          }),
        });
        if (resp.ok) { data = await resp.json(); break; }
        lastErr = `HTTP ${resp.status}`;
        if (resp.status !== 404 && resp.status !== 400) break;
      }
      if (!data) throw new Error(lastErr || '無法連線評分模型');
      const raw = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
      const obj = JSON.parse(s >= 0 && e > s ? raw.slice(s, e + 1) : raw);
      const score = Math.max(0, Math.min(100, Math.round(Number(obj.score || 0))));
      const scColor = score >= 85 ? '#16a34a' : (score >= 65 ? '#d97706' : '#dc2626');
      const notes = [];
      const wordsHtml = (obj.words || []).map(w => {
        const st = String(w.status || 'good').toLowerCase();
        const cls = st === 'good' ? 'shadow-w-good' : (st === 'warn' ? 'shadow-w-warn' : 'shadow-w-bad');
        if (w.note && st !== 'good') notes.push(`<li><b>${esc(w.text)}</b>：${esc(w.note)}</li>`);
        return `<span class="shadow-word ${cls}">${esc(w.text)}</span>`;
      }).join('');
      resEl.innerHTML = `<div style="margin-bottom:8px;"><span style="font-size:26px;font-weight:800;color:${scColor};">${score}</span> <span class="hint">/ 100 · 準確 ${Math.round(Number(obj.accuracy ?? score))} · 流暢 ${Math.round(Number(obj.fluency ?? score))} · 語調 ${Math.round(Number(obj.intonation ?? score))}</span></div><div style="margin:6px 0;line-height:1.9;">${wordsHtml}</div>${obj.summary ? `<div style="margin-top:8px;font-weight:700;">${esc(obj.summary)}</div>` : ''}${notes.length ? `<ul style="margin:6px 0 0 18px;">${notes.join('')}</ul>` : ''}${(obj.tips || []).length ? `<ul style="margin:6px 0 0 18px;">${obj.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`;
      statusEl.textContent = `評分完成，總分 ${score} 分`;
    } catch (err) { statusEl.textContent = 'AI 評分失敗：' + (err.message || err); }
    finally { recBtn.disabled = false; }
  }

  function openRewriteFromHistory(idx) {
    const h = state.history[idx]; if (!h || !h.output_text) return;
    if (typeof hasAnyConfiguredAiKey === 'function' ? !hasAnyConfiguredAiKey() : (!state.apiKey && !state.groqKey)) return showToast('請先至「同步／設定／紀錄」填入 API Key', 'warn');
    document.getElementById('rwOrigText').value = h.output_text;
    document.getElementById('rwResultText').value = '';
    document.getElementById('rwStatus').textContent = '選擇潤飾方式或指定任意翻譯語言後點擊「開始 AI 改寫」。';
    const sel = document.getElementById('rwLangSelect');
    if (sel && !sel.options.length) LANGUAGES.forEach(l => { const o = document.createElement('option'); o.value = l.id; o.textContent = l.label; sel.appendChild(o); });
    if (sel) sel.value = state.targetLang || 'en';
    document.getElementById('rwCustomLangInput').value = '';
    syncRewriteLangRow();
    document.getElementById('rewriteModal')?.classList.add('show');
  }
  function closeRewriteModal() { document.getElementById('rewriteModal')?.classList.remove('show'); }
  function syncRewriteLangRow() {
    const row = document.getElementById('rwLangRow');
    if (row) row.style.display = document.getElementById('rwActionSelect')?.value === 'translate' ? 'flex' : 'none';
  }
  async function runHistoryRewrite() {
    const src = (document.getElementById('rwOrigText')?.value || '').trim(); if (!src) return;
    const act = document.getElementById('rwActionSelect')?.value || 'translate';
    const btn = document.getElementById('btnRwRun'), stEl = document.getElementById('rwStatus'), outEl = document.getElementById('rwResultText');
    btn.disabled = true; btn.textContent = '改寫中...'; stEl.textContent = 'AI 處理中...'; outEl.value = '';
    try {
      let sys = '';
      if (act === 'translate') {
        const custom = (document.getElementById('rwCustomLangInput')?.value || '').trim();
        const linfo = LANGUAGES.find(l => l.id === document.getElementById('rwLangSelect')?.value) || LANGUAGES[2];
        sys = `You are a professional translator. Translate directly into ${custom || linfo.prompt}. Output ONLY the translated text.${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt(custom ? 'all' : linfo.id, '', src) : ''}`;
      } else {
        const map = { formal: '禮貌得體的商務正式台灣繁體中文', casual: '親切自然的日常口語', bullets: '條理分明的重點條列', concise: '大幅精簡保留核心重點' };
        sys = `你是台灣繁體中文潤飾助手，請改寫為${map[act] || map.formal}，只輸出最終文字。${buildVocabPrompt()}`;
      }
      const safeSrc = (typeof applyClinicalPiiShield === 'function') ? applyClinicalPiiShield(src).text : src;
      const resRaw = (typeof callActiveTextStream === 'function')
        ? await callActiveTextStream(safeSrc, sys, p => { outEl.value = p; })
        : (state.apiKey ? await callGeminiStream([{ text: safeSrc }], sys, p => { outEl.value = p; }) : await callGroqChatStream(safeSrc, sys, p => { outEl.value = p; }));
      const res = (act !== 'translate' && typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(resRaw) : resRaw;
      outEl.value = res;
      if (res) { addHistory('rewrite', res); stEl.textContent = '改寫完成並已存入歷史紀錄。'; }
    } catch (err) { stEl.textContent = '改寫失敗：' + (err.message || err); }
    finally { btn.disabled = false; btn.textContent = '開始 AI 改寫'; }
  }

  Object.assign(global, {
    openShadowCoach, openShadowFromVoice, openShadowFromHistory, closeShadowCoach,
    playShadowRef, playShadowMine, toggleShadowRecord,
    openRewriteFromHistory, closeRewriteModal, syncRewriteLangRow, runHistoryRewrite,
  });
})(typeof window !== 'undefined' ? window : globalThis);
