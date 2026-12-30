// Typeless TW Web v3.0.0 — Audio / SRT Forced-Alignment, Zero-Bloat 12kHz Chunks, Checkpoint Resume, 1-to-1 Bilingual SRT & VTT Export
function isWebVideoFile(file) {
  const t = (file?.type || '').toLowerCase();
  if (t.startsWith('video/')) return true;
  const ext = (file?.name || '').toLowerCase().split('.').pop();
  return ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', '3gp', 'wmv'].includes(ext);
}
function guessWebAudioMime(file) {
  const t = (file?.type || '').toLowerCase();
  if (t && t !== 'audio/x-m4a' && t !== 'audio/x-wav') return t.split(';')[0];
  const ext = (file?.name || '').toLowerCase().split('.').pop();
  const map = { m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', m4v: 'video/mp4', aac: 'audio/aac', mp3: 'audio/mp3', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac' };
  return map[ext] || 'audio/mp4';
}

let _webPreviewMediaUrl = '', _webPreviewVttUrl = '', _webSrtCues = [], _webDetectedOrientation = '';

function formatWebSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}
function formatWebVttTime(sec) { return formatWebSrtTime(sec).replace(',', '.'); }
function parseWebSrtTime(ts) {
  const s = String(ts || '').trim();
  const m3 = s.match(/(\d+):(\d+):(\d+)(?:[,.](\d+))?/);
  if (m3) return Number(m3[1]) * 3600 + Number(m3[2]) * 60 + Number(m3[3]) + Number(String(m3[4] || '0').padEnd(3, '0').slice(0, 3)) / 1000;
  const m2 = s.match(/(\d+):(\d+)(?:[,.](\d+))?/);
  if (m2) return Number(m2[1]) * 60 + Number(m2[2]) + Number(String(m2[3] || '0').padEnd(3, '0').slice(0, 3)) / 1000;
  return 0;
}
function parseWebSrtToCues(srtText) {
  const rawLines = String(srtText || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const cues = [];
  const tsLineIndices = [];
  for (let i = 0; i < rawLines.length; i++) {
    const ln = rawLines[i].trim();
    if (ln.includes('-->') && /\d+:\d+/.test(ln)) tsLineIndices.push(i);
  }
  for (let k = 0; k < tsLineIndices.length; k++) {
    const tIdx = tsLineIndices[k];
    const nextTIdx = k + 1 < tsLineIndices.length ? tsLineIndices[k + 1] : rawLines.length;
    const parts = rawLines[tIdx].split('-->');
    if (parts.length < 2) continue;
    let endExclusive = nextTIdx;
    if (k + 1 < tsLineIndices.length && nextTIdx - 1 > tIdx && /^\d+$/.test(rawLines[nextTIdx - 1].trim())) {
      endExclusive = nextTIdx - 1;
    }
    const bodyLines = [];
    for (let j = tIdx + 1; j < endExclusive; j++) {
      const s = rawLines[j].trim();
      if (!s) {
        if (bodyLines.length > 0) break;
        continue;
      }
      bodyLines.push(s);
    }
    const text = bodyLines.join('\n').trim();
    if (text) cues.push({ st: parseWebSrtTime(parts[0]), en: parseWebSrtTime(parts[1]), text });
  }
  return cues;
}
function cuesToSrtText(cues) {
  return cues.map((c, i) => `${i + 1}\n${formatWebSrtTime(c.st)} --> ${formatWebSrtTime(c.en)}\n${c.text}`).join('\n\n') + '\n';
}
function cuesToVttText(cues) {
  return 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${formatWebVttTime(c.st)} --> ${formatWebVttTime(c.en)}\n${c.text}`).join('\n\n') + '\n';
}

function updateWebVideoVttTrack(cues) {
  const vid = document.getElementById('srtPreviewVideo');
  if (!vid) return;
  Array.from(vid.querySelectorAll('track')).forEach(t => t.remove());
  if (_webPreviewVttUrl) { try { URL.revokeObjectURL(_webPreviewVttUrl); } catch {} }
  _webPreviewVttUrl = URL.createObjectURL(new Blob([cuesToVttText(cues)], { type: 'text/vtt;charset=utf-8' }));
  const tr = document.createElement('track');
  tr.kind = 'subtitles'; tr.label = '字幕預覽'; tr.srclang = 'zh'; tr.default = true; tr.src = _webPreviewVttUrl;
  vid.appendChild(tr);
  setTimeout(() => { try { if (vid.textTracks?.[0]) vid.textTracks[0].mode = 'showing'; } catch {} }, 50);
}
function loadWebSrtPreview(file, srtText) {
  const box = document.getElementById('srtPreviewBox'), vid = document.getElementById('srtPreviewVideo');
  if (!box || !vid) return;
  box.style.display = 'block';
  if (file) {
    if (_webPreviewMediaUrl) { try { URL.revokeObjectURL(_webPreviewMediaUrl); } catch {} }
    _webPreviewMediaUrl = URL.createObjectURL(file); vid.src = _webPreviewMediaUrl;
  }
  refreshWebSrtPreviewFromText(srtText);
}
function syncWebCuesToTextarea() {
  const out = document.getElementById('fileOutput');
  if (out) out.value = cuesToSrtText(_webSrtCues);
  updateWebVideoVttTrack(_webSrtCues);
}
function refreshWebSrtPreviewFromText(overrideText) {
  const vid = document.getElementById('srtPreviewVideo'), listEl = document.getElementById('srtCueList');
  const srtText = typeof overrideText === 'string' ? overrideText : (document.getElementById('fileOutput')?.value || '');
  const cues = parseWebSrtToCues(srtText); _webSrtCues = cues;
  updateWebVideoVttTrack(cues);
  if (!listEl) return;
  listEl.innerHTML = '';
  cues.forEach((c, i) => {
    const row = document.createElement('div'); row.className = 'srt-cue-row';
    const playBtn = document.createElement('button');
    playBtn.type = 'button'; playBtn.className = 'srt-cue-btn';
    playBtn.textContent = `▶ ${String(i + 1).padStart(2, '0')} | ${formatWebSrtTime(c.st).slice(3, 11)}`;
    playBtn.onclick = () => { if (vid) { vid.currentTime = Math.max(0, c.st + 0.01); vid.play().catch(() => {}); } };
    const txtInp = document.createElement('textarea');
    txtInp.rows = c.text.includes('\n') ? 2 : 1; txtInp.className = 'srt-cue-input'; txtInp.value = c.text;
    txtInp.onfocus = () => { if (vid) vid.currentTime = Math.max(0, c.st + 0.01); };
    txtInp.oninput = () => { if (_webSrtCues[i]) { _webSrtCues[i].text = txtInp.value; syncWebCuesToTextarea(); } };
    row.appendChild(playBtn); row.appendChild(txtInp); listEl.appendChild(row);
  });
}
function shiftWebSrtTime(deltaSec) {
  const out = document.getElementById('fileOutput'); if (!out) return;
  const cues = parseWebSrtToCues(out.value); if (!cues.length) return;
  out.value = cuesToSrtText(cues.map(c => {
    const st = Math.max(0, c.st + deltaSec);
    return { st, en: Math.max(st + 0.25, c.en + deltaSec), text: c.text };
  }));
  refreshWebSrtPreviewFromText(out.value);
}

function detectWebVideoOrientation(file) {
  return new Promise((resolve) => {
    if (!file || !isWebVideoFile(file)) { resolve(''); return; }
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
    const url = URL.createObjectURL(file); let done = false;
    const fin = (r) => { if (done) return; done = true; try { URL.revokeObjectURL(url); } catch {} resolve(r); };
    const t = setTimeout(() => fin(''), 3000);
    v.onloadedmetadata = () => { clearTimeout(t); fin(v.videoWidth && v.videoHeight ? (v.videoHeight > v.videoWidth ? 'portrait' : 'landscape') : ''); };
    v.onerror = () => { clearTimeout(t); fin(''); };
    v.src = url;
  });
}

async function onWebAudioFileChanged(fileOverride) {
  const out = document.getElementById('fileOutput'), st = document.getElementById('fileStatus');
  const box = document.getElementById('srtPreviewBox'), listEl = document.getElementById('srtCueList'), vid = document.getElementById('srtPreviewVideo');
  if (out) out.value = ''; if (listEl) listEl.innerHTML = ''; if (box) box.style.display = 'none';
  if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch {} }
  _webSrtCues = []; _webDetectedOrientation = '';
  const f = fileOverride || document.getElementById('audioFileInput')?.files?.[0];
  if (!f) {
    if (st) { st.className = 'status'; st.textContent = '支援 .m4a/.mp3/.wav/.ogg/.webm 與 .mp4/.mov/.mkv 影片（純音檔零膨脹直傳、長影片 12kHz 高速切片＋斷點續跑）。'; }
    return;
  }
  if (st) { st.className = 'status'; st.textContent = `已選擇「${f.name}」（${(f.size / 1048576).toFixed(1)} MB），請點上方按鈕開始處理。`; }
  if (isWebVideoFile(f)) {
    _webDetectedOrientation = await detectWebVideoOrientation(f);
    if (st && _webDetectedOrientation) {
      st.textContent = `已選擇「${f.name}」（${(f.size / 1048576).toFixed(1)} MB）｜${_webDetectedOrientation === 'portrait' ? '直式影片（中文 11 字／英文 30 字元）' : '橫式影片（中文 15 字／英文 50 字元）'}`;
    }
  }
}

function downloadWebSrtFile() {
  const f = document.getElementById('audioFileInput')?.files?.[0];
  const stem = f?.name ? f.name.replace(/\.[^.]+$/, '') : 'TypelessTW_字幕';
  downloadTextFile(`${stem}.srt`, document.getElementById('fileOutput')?.value || '');
}
function downloadWebVttFile() {
  const raw = document.getElementById('fileOutput')?.value || '';
  const cues = parseWebSrtToCues(raw);
  if (!cues.length) return showToast('目前沒有可匯出的字幕內容', 'warn');
  const f = document.getElementById('audioFileInput')?.files?.[0];
  const stem = f?.name ? f.name.replace(/\.[^.]+$/, '') : 'TypelessTW_字幕';
  downloadTextFile(`${stem}.vtt`, cuesToVttText(cues));
}

async function processAudioFile(mode) {
  const f = document.getElementById('audioFileInput')?.files?.[0];
    const st = document.getElementById('fileStatus'), out = document.getElementById('fileOutput');
  if (!f) { st.className = 'status err'; st.textContent = '請先選擇一個錄音檔或影片檔。'; return; }
  if (typeof hasAnyConfiguredAiKey === 'function' ? !hasAnyConfiguredAiKey() : (!state.apiKey && !state.groqKey)) { await TypelessWebModal.alert('尚未填入 API Key', '請先至「同步／設定／紀錄」填入任一 AI API Key。'); return; }
  const ckKey = AudioCompressorWeb.ChunkCheckpointStore.makeKey(f, `file_${mode}`);
  try {
    const extra = `${buildVocabPrompt()}${buildCustomInst()}`;
    const prompts = {
      transcript: `你是中英雙語逐字稿整理專家，依說話者實際使用的語言輸出乾淨流暢逐字稿（中文轉台灣繁體中文，英文保留原文不翻譯）。${extra}`,
      summary: `你是台灣繁體中文重點摘要專家，輸出【核心結論】【重點條列】【待辦事項】，不要使用大量星號。${extra}`,
    };
    st.className = 'status'; st.textContent = `準備音訊中（${f.name}，${(f.size / 1048576).toFixed(1)} MB）...`;
    const prep = await AudioCompressorWeb.prepareOptimalMediaChunks(f, 150, 12000);
    const saved = await AudioCompressorWeb.ChunkCheckpointStore.load(ckKey);
    const partsOut = (saved && Array.isArray(saved.parts) && saved.total === prep.chunks.length) ? saved.parts.slice() : [];
    const startIdx = partsOut.length;
    if (startIdx > 0) showToast(`偵測到斷點快取，從第 ${startIdx + 1}/${prep.chunks.length} 段無縫續跑`);

    for (let ci = startIdx; ci < prep.chunks.length; ci++) {
      const ck = prep.chunks[ci];
      st.textContent = prep.chunks.length > 1
        ? `正在處理第 ${ci + 1}/${prep.chunks.length} 段（${prep.direct ? '原檔直傳' : '12kHz 高速切片'}）...`
        : `正在處理 ${f.name}（${prep.direct ? '原檔零膨脹直傳' : '12kHz 抽音'}）...`;
      const partRes = await callAudioAiWithFallback(ck.blob, ck.mime, prompts[mode] || prompts.transcript, '請處理這份音訊。', (p) => {
        if (out) out.value = [...partsOut, p].join('\n\n');
      }, false);
      partsOut.push((partRes || '').trim());
      await AudioCompressorWeb.ChunkCheckpointStore.save(ckKey, { total: prep.chunks.length, parts: partsOut });
    }
    const resRaw = partsOut.filter(Boolean).join('\n\n');
    const res = (typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(resRaw) : resRaw;
    if (out) out.value = res;
    await AudioCompressorWeb.ChunkCheckpointStore.clear(ckKey);
    if (res) addHistory('audio_file', res);
    st.className = 'status ok';
    st.textContent = `處理完成（${prep.chunks.length > 1 ? `共 ${prep.chunks.length} 段` : (prep.direct ? '原檔直傳零膨脹' : '已抽音完成')}）。`;
  } catch (err) {
    st.className = 'status err';
    st.textContent = `${err.message}（已完成段落已自動暫存，重按可斷點續跑）`;
  }
}

function detectWebMediaDuration(file) {
  return new Promise((resolve) => {
    if (!file || typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      resolve(0);
      return;
    }
    const el = document.createElement(isWebVideoFile(file) ? 'video' : 'audio');
    if (!el || !('onloadedmetadata' in el)) { resolve(0); return; }
    el.preload = 'metadata';
    el.muted = true;
    const url = URL.createObjectURL(file);
    let done = false;
    const fin = (sec) => {
      if (done) return;
      done = true;
      try { URL.revokeObjectURL(url); } catch {}
      resolve(Number.isFinite(sec) && sec > 0 ? sec : 0);
    };
    const t = setTimeout(() => fin(0), 2500);
    el.onloadedmetadata = () => { clearTimeout(t); fin(Number(el.duration || 0)); };
    el.onerror = () => { clearTimeout(t); fin(0); };
    el.src = url;
  });
}

async function callGeminiDirectSrtChunk(audioBlob, mime, gemKey, sysPrompt) {
  const b64 = (typeof blobToBase64 === 'function')
    ? await blobToBase64(audioBlob)
    : Buffer.from(await audioBlob.arrayBuffer()).toString('base64');
  const baseUrl = (typeof getProviderBaseUrl === 'function')
    ? getProviderBaseUrl('gemini')
    : 'https://generativelanguage.googleapis.com';
  const rawMdl = (typeof getProviderModel === 'function' ? getProviderModel('gemini') : state?.model) || 'gemini-flash-latest';
  const resolveBalanced = () => (typeof WebModelCatalog !== 'undefined' && WebModelCatalog.resolveTierTargetModel)
    ? WebModelCatalog.resolveTierTargetModel('gemini', 'balanced', baseUrl)
    : 'gemini-flash-latest';
  const effMdl = /^gemini-transcribe/i.test(rawMdl) ? resolveBalanced() : rawMdl;

  const invokeOnce = async (mdl) => {
    const cleanBase = String(baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
    const apiRoot = cleanBase.includes('/v1') ? cleanBase : `${cleanBase}/v1beta`;
    const url = `${apiRoot}/models/${encodeURIComponent(mdl)}:generateContent`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType: mime || 'audio/wav', data: b64 } },
            { text: '請直接輸出此段音訊的標準 SRT 字幕。' },
          ],
        }],
        generationConfig: { temperature: 0.1 },
      }),
    });
    if (!resp.ok) {
      const rawErr = await resp.text().catch(() => '');
      const msg = (typeof formatProviderApiError === 'function')
        ? formatProviderApiError('Gemini', resp.status, rawErr)
        : `Gemini API 錯誤（HTTP ${resp.status}）：${rawErr.slice(0, 140)}`;
      const err = new Error(msg);
      err.status = resp.status;
      err.rawBody = rawErr;
      throw err;
    }
    const j = await resp.json();
    const txt = j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    return (typeof filterHallucination === 'function') ? filterHallucination(txt) : txt.trim();
  };

  try {
    return await invokeOnce(effMdl);
  } catch (err) {
    if (typeof WebModelCatalog !== 'undefined' && WebModelCatalog.isDeprecatedModelError?.(err?.status, `${err?.rawBody || ''} ${err?.message || ''}`)) {
      const nextMdl = WebModelCatalog.resolveSuccessorModel?.('gemini', effMdl, baseUrl);
      if (nextMdl && nextMdl !== effMdl) return await invokeOnce(nextMdl);
    }
    throw err;
  }
}

function parseGeminiDirectSrtCues(rawText, offsetSec, minPrevEnd, fallbackDurationSec) {
  const off = Math.max(0, Number(offsetSec) || 0);
  let prevEnd = Math.max(off, Number(minPrevEnd) || 0);
  const cleaned = String(rawText || '').replace(/```[a-zA-Z]*\r?\n?/g, '').replace(/```/g, '').trim();
  if (!cleaned) return [];

  const parsed = parseWebSrtToCues(cleaned);
  if (parsed.length > 0) {
    const out = [];
    for (const c of parsed) {
      let st = Math.max(prevEnd, c.st + off);
      let en = Math.max(st + 0.75, c.en + off);
      out.push({ st, en, text: c.text });
      prevEnd = en;
    }
    return out;
  }

  // 相容 [MM:SS.mm] 或純行輸出退路
  const lines = cleaned.split(/\r?\n/).map(s => s.trim().replace(/^\d+[.)．、]\s*/, '').trim()).filter(Boolean);
  if (!lines.length) return [];
  const bracketed = [];
  for (const ln of lines) {
    const m = ln.match(/^\[?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\]?\s*(?:[-–>]+)?\s*(.+)$/);
    if (m && m[4]) {
      const sec = Number(m[1]) * 60 + Number(m[2]) + Number(String(m[3] || '0').padEnd(3, '0').slice(0, 3)) / 1000;
      bracketed.push({ relSt: sec, text: m[4].trim() });
    }
  }
  if (bracketed.length > 0) {
    return bracketed.map((b, i) => {
      const nextRel = i + 1 < bracketed.length ? bracketed[i + 1].relSt : b.relSt + 2.4;
      const st = Math.max(prevEnd, b.relSt + off);
      const en = Math.max(st + 0.8, nextRel + off - 0.04);
      prevEnd = en;
      return { st, en, text: b.text };
    });
  }

  const totalDur = Math.max(lines.length * 1.2, Number(fallbackDurationSec) || lines.length * 2.4);
  const totalChars = Math.max(1, lines.reduce((a, s) => a + Math.max(2, s.length), 0));
  let acc = 0;
  return lines.map((ln) => {
    const w = Math.max(2, ln.length);
    const st = Math.max(prevEnd, off + totalDur * (acc / totalChars));
    acc += w;
    const en = Math.max(st + 0.8, off + totalDur * (acc / totalChars));
    prevEnd = en;
    return { st, en, text: ln };
  });
}

async function _processAudioFileViaTinyAsr(f, st, out) {
  st.className = 'status';
  st.textContent = '正在於本機解碼音軌為 16kHz 音訊...';
  const rawBuf = await f.arrayBuffer();
  const tmpCtx = new (window.AudioContext || window.webkitAudioContext)();
  const decoded = await tmpCtx.decodeAudioData(rawBuf.slice(0));
  await tmpCtx.close().catch(() => {});
  const targetLen = Math.max(1, Math.ceil(decoded.duration * 16000));
  const offCtx = new OfflineAudioContext(1, targetLen, 16000);
  const src = offCtx.createBufferSource();
  src.buffer = decoded;
  src.connect(offCtx.destination);
  src.start(0);
  const rendered = await offCtx.startRendering();
  const pcm16k = rendered.getChannelData(0);
  const vocabTxt = (state.vocab || []).slice(0, 60).map(v => v.term).filter(Boolean).join(', ');
  const cues = await WebTinyAsr.transcribeFloat32ToCues(pcm16k, {
    vocabText: vocabTxt,
    onProgress: (r) => { st.textContent = `本機離線字幕轉寫中（${Math.round(r * 100)}%）...`; },
  });
  if (!cues.length) { st.className = 'status err'; st.textContent = '未偵測到有效人聲。'; return; }
  const srtTxt = cuesToSrtText(cues);
  if (out) out.value = srtTxt;
  loadWebSrtPreview(f, srtTxt);
  st.className = 'status ok';
  st.textContent = `本機離線轉字幕完成（共 ${cues.length} 句 · 音訊零上傳）。`;
}

async function processAudioFileSrt() {
  const f = document.getElementById('audioFileInput')?.files?.[0];
  if (!f) { await TypelessWebModal.alert('尚未選取檔案', '請先選擇音檔或影片檔。'); return; }
  const gemKey = (document.getElementById('apiKeyInput')?.value || state.apiKey || '').trim();
  const groqKey = (document.getElementById('webGroqKeyInput')?.value || state.groqKey || '').trim();
  const dgKey = (document.getElementById('webDeepgramKeyInput')?.value || state.deepgramKey || '').trim();
  const oaiKey = (document.getElementById('webOpenaiKeyInput')?.value || state.openaiKey || '').trim();
  const st = document.getElementById('fileStatus'), out = document.getElementById('fileOutput');
  const preferTiny = typeof WebTinyAsr !== 'undefined' && (state.sttPreference === 'local:tinyasr' || (!gemKey && !groqKey && !dgKey && !oaiKey));
  if (preferTiny) {
    const installed = await WebTinyAsr.listInstalledPacks();
    if (installed.length > 0) {
      try { await _processAudioFileViaTinyAsr(f, st, out); }
      catch (err) { st.className = 'status err'; st.textContent = String(err?.message || err); }
      return;
    }
  }
  if (!gemKey && !groqKey && !dgKey && !oaiKey) {
    await TypelessWebModal.alert('需要 API Key 或離線模型', '請先至「同步／設定／紀錄」填入 API Key，或點選「本機離線 75 語」下載免金鑰語言包。');
    return;
  }
  const ckKey = AudioCompressorWeb.ChunkCheckpointStore.makeKey(f, 'srt_v3');
  try {
    st.className = 'status'; st.textContent = `準備音軌切片中（${f.name}）...`;
    const prep = await AudioCompressorWeb.prepareOptimalMediaChunks(f, 120, 12000);
    const realMediaDur = prep.duration > 0 ? prep.duration : await detectWebMediaDuration(f);
    const saved = await AudioCompressorWeb.ChunkCheckpointStore.load(ckKey);
    const allCues = (saved && Array.isArray(saved.cues) && saved.total === prep.chunks.length) ? saved.cues.slice() : [];
    const startCi = (saved && saved.total === prep.chunks.length) ? Number(saved.nextCi || 0) : 0;
    if (startCi > 0) showToast(`偵測到斷點快取，從第 ${startCi + 1}/${prep.chunks.length} 段續跑 SRT`);

    const alignNormMap = { '0':'零','1':'一','2':'二','3':'三','4':'四','5':'五','6':'六','7':'七','8':'八','9':'九','〇':'零','兩':'二','两':'二','台':'臺','里':'裡','裏':'裡','为':'為','爲':'為','着':'著','启':'啟','这':'這','个':'個','们':'們','会':'會','说':'說','对':'對','时':'時','来':'來','后':'後','点':'點','没':'沒','还':'還','让':'讓','经':'經','过':'過','样':'樣','学':'學','医':'醫','药':'藥','产':'產','检':'檢','诊':'診','疗':'療','怀':'懷','周':'週','儿':'兒','妇':'婦','问':'問','题':'題','应':'應','该':'該','觉':'覺','现':'現','实':'實','际':'際','进':'進','关':'關','系':'係','电':'電','脑':'腦','网':'網','页':'頁' };
    const tokRe = /[a-z0-9]+|[\u4e00-\u9fff]/g;
    const tokenize = s => { let n = ''; for (const ch of String(s || '').toLowerCase().replace(/['’]/g, '')) n += alignNormMap[ch] || ch; return n.match(tokRe) || []; };
    const isAscii = t => /^[a-z0-9]+$/.test(t);
    const scoreTok = (a, b) => a === b ? [4, true] : ((a.length >= 4 && b.length >= 4 && isAscii(a) && isAscii(b) && (a.slice(0, 4) === b.slice(0, 4) || a.startsWith(b) || b.startsWith(a))) ? [2, true] : [-2, false]);
    const orient = _webDetectedOrientation || (isWebVideoFile(f) ? await detectWebVideoOrientation(f) : '');
    const isPort = orient === 'portrait';
    const sysPrompt = `你是頂級中英雙語逐字稿字幕聽打師。依說話語言原字轉錄（中文用台灣繁體中文，英文保留原文不翻譯）。自然語意斷句：中文每行 <= ${isPort ? 11 : 15} 字，英文每行 ${isPort ? '28–34' : '48–56'} 字元。移除句中逗號句號（保留？！與小數點），每行一條字幕，不加編號或時間戳。${buildVocabPrompt()}${buildCustomInst()}`;

    let srcLabel = '', segEngine = state.apiKey ? 'Gemini' : 'Groq';
    for (let ci = startCi; ci < prep.chunks.length; ci++) {
      const ck = prep.chunks[ci], tag = prep.chunks.length > 1 ? `（${ci + 1}/${prep.chunks.length}）` : '';
      const wToks = [];
      let rawTranscript = '';
      const pushTokens = (words, stS, enS) => {
        const toks = tokenize(words); if (!toks.length) return;
        const dur = Math.max(0.05, enS - stS), totW = toks.reduce((a, t) => a + Math.max(1, t.length), 0);
        let acc = 0;
        for (const t of toks) { const wt = Math.max(1, t.length); wToks.push({ tok: t, st: stS + dur * (acc / totW), en: stS + dur * ((acc + wt) / totW) }); acc += wt; }
      };
      const _track = (tid, fb) => {
        const arr = typeof WebModelCatalog !== 'undefined' && WebModelCatalog.getSpecialTrackModels
          ? WebModelCatalog.getSpecialTrackModels(tid) : [];
        return arr.length ? arr : fb;
      };
      if (dgKey) {
        for (const dgMdl of _track('deepgram_stt_chain', ['nova-3', 'nova-2'])) {
          try {
            st.textContent = `步驟 1/2${tag}：Deepgram 時間軸擷取中...`;
            const dr = await fetch(`https://api.deepgram.com/v1/listen?model=${encodeURIComponent(dgMdl)}&detect_language=true&punctuate=true&smart_format=true`, { method: 'POST', headers: { Authorization: `Token ${dgKey}`, 'Content-Type': ck.mime }, body: ck.blob });
            if (!dr.ok) continue;
            const dj = await dr.json();
            rawTranscript = String(dj?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
            for (const w of (dj?.results?.channels?.[0]?.alternatives?.[0]?.words || [])) pushTokens(w.punctuated_word || w.word, Number(w.start || 0) + ck.offsetSec, Math.max(Number(w.start || 0) + 0.05, Number(w.end || 0)) + ck.offsetSec);
            if (wToks.length) { srcLabel = `Deepgram ${dgMdl}`; break; }
          } catch {}
        }
        if (!wToks.length && !groqKey && !oaiKey && !gemKey) throw new Error('Deepgram 失敗且未設定 Groq、OpenAI 或 Gemini 備援金鑰');
      }
      if (!wToks.length && groqKey) {
        st.textContent = `步驟 1/2${tag}：Groq Whisper 詞級時間軸擷取中...`;
        const gChain = Array.from(new Set([state.groqSttModel, ..._track('groq_stt_chain', ['whisper-large-v3-turbo', 'whisper-large-v3'])].filter(Boolean)));
        let lastStatus = 0;
        for (const gMdl of gChain) {
          const callG = async (wordGran) => {
            const fd = new FormData(); fd.append('file', ck.blob, ck.name); fd.append('model', gMdl); fd.append('response_format', 'verbose_json');
            if (wordGran) fd.append('timestamp_granularities[]', 'word'); fd.append('timestamp_granularities[]', 'segment');
            return fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${groqKey}` }, body: fd });
          };
          let wr = await callG(true); if (!wr.ok && (wr.status === 400 || wr.status === 422)) wr = await callG(false);
          if (!wr.ok) { lastStatus = wr.status; continue; }
          const wj = await wr.json();
          rawTranscript = String(wj.text || '').trim();
          for (const it of (wj.words?.length ? wj.words : (wj.segments || []))) pushTokens(it.word || it.text, Number(it.start || 0) + ck.offsetSec, Math.max(Number(it.start || 0) + 0.05, Number(it.end || 0)) + ck.offsetSec);
          if (wToks.length) { srcLabel = `Groq ${gMdl}`; break; }
        }
        if (!wToks.length && !oaiKey && !gemKey) throw new Error(`Groq Whisper HTTP ${lastStatus || 500}`);
      }
      if (!wToks.length && oaiKey) {
        st.textContent = `步驟 1/2${tag}：OpenAI 詞級時間軸擷取中...`;
        const base = (state.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
        const oChain = _track('openai_stt_chain', ['gpt-4o-mini-transcribe']);
        let lastStatus = 0;
        for (const oMdl of [...oChain].reverse()) {
          const fd = new FormData(); fd.append('file', ck.blob, ck.name); fd.append('model', oMdl); fd.append('response_format', 'verbose_json');
          fd.append('timestamp_granularities[]', 'word'); fd.append('timestamp_granularities[]', 'segment');
          const or = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${oaiKey}` }, body: fd });
          if (!or.ok) { lastStatus = or.status; continue; }
          const oj = await or.json();
          rawTranscript = String(oj.text || '').trim();
          for (const it of (oj.words?.length ? oj.words : (oj.segments || []))) pushTokens(it.word || it.text, Number(it.start || 0) + ck.offsetSec, Math.max(Number(it.start || 0) + 0.05, Number(it.end || 0)) + ck.offsetSec);
          if (wToks.length) { srcLabel = `OpenAI ${oMdl}`; break; }
        }
        if (!wToks.length && !gemKey) throw new Error(`OpenAI STT HTTP ${lastStatus || 500}`);
      }
      if (!wToks.length && gemKey) {
        st.textContent = `Gemini 原生音訊時間軸直出字幕中${tag}...`;
        const gemSrtSys = `你是專業台灣繁體中文影視字幕聽打師。請依此段音訊的真實說話時間（從 00:00:00,000 起算），直接輸出標準 SRT 字幕格式（編號、HH:MM:SS,mmm --> HH:MM:SS,mmm、字幕文字）。中文用台灣繁體中文且每行 <= ${isPort ? 11 : 15} 字，英文保留原文每行 <= ${isPort ? 32 : 52} 字元，移除句中逗號與句號，不要輸出程式碼區塊或額外說明。${buildVocabPrompt()}${buildCustomInst()}`;
        const rawGemSrt = await callGeminiDirectSrtChunk(ck.blob, ck.mime, gemKey, gemSrtSys);
        const prevEndGem = allCues.length ? allCues[allCues.length - 1].en : ck.offsetSec;
        const chunkDur = ck.durationSec > 0 ? ck.durationSec : (prep.chunks.length === 1 ? realMediaDur : 0);
        const gemCues = parseGeminiDirectSrtCues(rawGemSrt, ck.offsetSec, prevEndGem, chunkDur);
        if (gemCues.length) {
          srcLabel = 'Gemini 原生音訊';
          segEngine = '台灣繁中斷句';
          gemCues.forEach(c => allCues.push(c));
        }
        await AudioCompressorWeb.ChunkCheckpointStore.save(ckKey, { total: prep.chunks.length, nextCi: ci + 1, cues: allCues });
        continue;
      }
      if (!wToks.length) continue;

      let rawLines = '';
      if (state.aiEngine === 'gemini' && state.apiKey && typeof callActiveAudioStream === 'function') {
        st.textContent = `步驟 2/2${tag}：Gemini 語意斷句 ＋ Banded DP 對齊...`;
        rawLines = await callActiveAudioStream(ck.blob, ck.mime, sysPrompt, '嚴格逐字轉錄並依自然語意每行一條字幕輸出。', () => {}, false);
      } else {
        st.textContent = `步驟 2/2${tag}：AI 語意斷句 ＋ Banded DP 對齊...`;
        const baseTxt = rawTranscript || wToks.map(w => w.tok).join(' ');
        rawLines = (typeof callActiveTextStream === 'function')
          ? await callActiveTextStream(`請依據以下逐字內容自然語意斷句，每行一條字幕輸出：\n\n${baseTxt}`, sysPrompt, () => {})
          : await callGroqChatStream(`請依據以下逐字內容自然語意斷句，每行一條字幕輸出：\n\n${baseTxt}`, sysPrompt, () => {});
      }
      const lines = rawLines.split(/\r?\n/).map(s => s.trim().replace(/^\d+[.)．、]\s*/, '').trim()).filter(s => s && !s.startsWith('```'));
      if (!lines.length) continue;

      const gToks = [], spans = [];
      for (const ln of lines) { const stI = gToks.length; tokenize(ln).forEach(t => gToks.push(t)); spans.push({ stI, enI: gToks.length, text: ln }); }
      const nG = gToks.length, nW = wToks.length, band = Math.max(80, Math.floor(0.28 * Math.max(nG, nW)));
      const rowLos = new Int32Array(nG + 1), btRows = new Array(nG + 1);
      let prevLo = 0, prevDp = new Int32Array(Math.min(nW, band) + 1);
      const bt0 = new Uint8Array(prevDp.length); for (let j = 0; j < prevDp.length; j++) { prevDp[j] = -2 * j; bt0[j] = 2; } btRows[0] = bt0;
      for (let i = 1; i <= nG; i++) {
        const cen = Math.floor((i * nW) / nG), jLo = Math.max(0, cen - band), jHi = Math.min(nW, cen + band), width = jHi - jLo + 1;
        rowLos[i] = jLo; const curr = new Int32Array(width), bt = new Uint8Array(width), prevHi = prevLo + prevDp.length - 1;
        for (let idx = 0; idx < width; idx++) {
          const j = jLo + idx; let best = -1e9, d = 0;
          if (j > 0 && j - 1 >= prevLo && j - 1 <= prevHi) { const sc = prevDp[j - 1 - prevLo] + scoreTok(gToks[i - 1], wToks[j - 1].tok)[0]; if (sc > best) { best = sc; d = 0; } }
          if (j >= prevLo && j <= prevHi) { const sc = prevDp[j - prevLo] - 2; if (sc > best) { best = sc; d = 1; } }
          if (idx > 0) { const sc = curr[idx - 1] - 2; if (sc > best) { best = sc; d = 2; } }
          curr[idx] = best; bt[idx] = d;
        }
        prevDp = curr; prevLo = jLo; btRows[i] = bt;
      }
      const anchors = []; let bi = nG, bj = Math.min(nW, rowLos[nG] + btRows[nG].length - 1);
      while (bi > 0 && bj > 0) {
        const idx = bj - rowLos[bi]; if (idx < 0 || idx >= btRows[bi].length) break;
        const d = btRows[bi][idx];
        if (d === 0) { if (scoreTok(gToks[bi - 1], wToks[bj - 1].tok)[1]) anchors.push([bi - 1, bj - 1]); bi--; bj--; }
        else if (d === 1) bi--; else bj--;
      }
      anchors.reverse();
      const gTimes = new Array(nG), tStart = wToks[0].st, tEnd = wToks[nW - 1].en;
      if (!anchors.length) {
        const d = Math.max(0.5, tEnd - tStart); for (let i = 0; i < nG; i++) gTimes[i] = [tStart + d * (i / nG), tStart + d * ((i + 1) / nG)];
      } else {
        const [fG, fW] = anchors[0];
        if (fG > 0) { const t1 = wToks[fW].st, t0 = Math.max(ck.offsetSec, Math.min(tStart, t1 - 0.6)); for (let i = 0; i < fG; i++) gTimes[i] = [t0 + (t1 - t0) * (i / fG), t0 + (t1 - t0) * ((i + 1) / fG)]; }
        for (let a = 0; a < anchors.length; a++) {
          const [gi, wi] = anchors[a]; gTimes[gi] = [wToks[wi].st, wToks[wi].en];
          if (a + 1 < anchors.length) {
            const [ng, nw] = anchors[a + 1], gap = ng - gi - 1;
            if (gap > 0) { const t0 = wToks[wi].en, t1 = Math.max(t0 + 0.05, wToks[nw].st); for (let k = 0; k < gap; k++) gTimes[gi + 1 + k] = [t0 + (t1 - t0) * (k / gap), t0 + (t1 - t0) * ((k + 1) / gap)]; }
          }
        }
        const [lG, lW] = anchors[anchors.length - 1], tail = nG - 1 - lG;
        if (tail > 0) { const t0 = wToks[lW].en, t1 = Math.max(t0 + 0.05, tEnd); for (let k = 0; k < tail; k++) gTimes[lG + 1 + k] = [t0 + (t1 - t0) * (k / tail), t0 + (t1 - t0) * ((k + 1) / tail)]; }
      }
      let prevEnd = allCues.length ? allCues[allCues.length - 1].en : 0;
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i]; let stS = sp.enI > sp.stI ? gTimes[sp.stI][0] : prevEnd, enS = sp.enI > sp.stI ? gTimes[sp.enI - 1][1] : prevEnd + 0.8;
        if (stS < prevEnd) stS = prevEnd; if (enS - stS < 0.75) enS = stS + 0.75;
        if (i + 1 < spans.length && spans[i + 1].enI > spans[i + 1].stI) { const ns = gTimes[spans[i + 1].stI][0]; if (enS > ns - 0.02 && ns > stS + 0.45) enS = ns - 0.02; }
        prevEnd = Math.max(stS + 0.45, enS); allCues.push({ st: stS, en: prevEnd, text: sp.text });
      }
      await AudioCompressorWeb.ChunkCheckpointStore.save(ckKey, { total: prep.chunks.length, nextCi: ci + 1, cues: allCues });
    }
    if (!allCues.length) throw new Error('未偵測到有效字幕內容。');
    await AudioCompressorWeb.ChunkCheckpointStore.clear(ckKey);
    const fmtScript = (typeof formatByOutputChineseScript === 'function')
      ? (s) => formatByOutputChineseScript(s)
      : (s) => s;
    const finalCues = allCues.map(c => ({ st: c.st, en: c.en, text: fmtScript(c.text) }));
    const srt = cuesToSrtText(finalCues); if (out) out.value = srt;
    loadWebSrtPreview(f, srt);
    st.className = 'status ok';
    st.textContent = `已完成 SRT 字幕（${allCues.length} 條｜${srcLabel || '時間軸'}＋${segEngine} 強制對齊），可翻譯為雙語字幕或匯出 .srt / .vtt。`;
  } catch (err) { st.className = 'status err'; st.textContent = `${err.message}（已完成段落已保存斷點）`; }
}

// ---------- 1-to-1 AI Bilingual SRT Subtitle Translator ----------
async function translateWebSrtBilingual() {
  const out = document.getElementById('fileOutput'), st = document.getElementById('fileStatus');
  const cues = parseWebSrtToCues(out?.value || '');
  if (!cues.length) { showToast('請先產出或貼上 SRT 字幕內容', 'warn'); return; }
  if (typeof hasAnyConfiguredAiKey === 'function' ? !hasAnyConfiguredAiKey() : (!state.apiKey && !state.groqKey)) { await TypelessWebModal.alert('需要 API Key', '雙語字幕翻譯需要任一 AI API Key。'); return; }
  const targetLangId = document.getElementById('srtBiLangSelect')?.value || 'en';
  const order = document.getElementById('srtBiOrderSelect')?.value || 'primary_top';
  const lang = LANGUAGES.find(l => l.id === targetLangId) || LANGUAGES[2];
  const BATCH = 25;
  try {
    const translated = new Array(cues.length);
    for (let s = 0; s < cues.length; s += BATCH) {
      const slice = cues.slice(s, s + BATCH);
      st.className = 'status'; st.textContent = `雙語字幕 1-to-1 對齊翻譯中（${Math.min(cues.length, s + BATCH)} / ${cues.length} 條）...`;
      const payload = slice.map((c, idx) => ({ id: s + idx + 1, text: c.text.replace(/\n/g, ' ') }));
      const sys = `你是專業影視字幕翻譯師。將每條字幕精準翻譯為 ${lang.prompt}。嚴格保持 1-to-1 id 對應，只回傳 JSON 陣列：[{"id":編號,"tr":"譯文"}]，不可合併或漏翻任何條目。${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt(targetLangId, '', slice.map(c => c.text).join('\n')) : ''}`;
      const raw = (typeof callActiveTextStream === 'function')
        ? await callActiveTextStream(JSON.stringify(payload), sys, () => {}, { disableThinking: true })
        : (state.apiKey ? await callGeminiStream([{ text: JSON.stringify(payload) }], sys, () => {}, true) : await callGroqChatStream(JSON.stringify(payload), sys, () => {}));
      const a = raw.indexOf('['), b = raw.lastIndexOf(']');
      const arr = JSON.parse(a >= 0 && b > a ? raw.slice(a, b + 1) : raw);
      const map = new Map((Array.isArray(arr) ? arr : []).map(x => [Number(x.id), String(x.tr || '').trim()]));
      slice.forEach((c, idx) => {
        const id = s + idx + 1;
        const tr = map.get(id) || '';
        translated[s + idx] = { st: c.st, en: c.en, text: tr ? (order === 'trans_top' ? `${tr}\n${c.text}` : `${c.text}\n${tr}`) : c.text };
      });
    }
    const biSrt = cuesToSrtText(translated);
    out.value = biSrt;
    refreshWebSrtPreviewFromText(biSrt);
    st.className = 'status ok';
    st.textContent = `雙語字幕翻譯完成（共 ${translated.length} 條 1-to-1 時間軸鎖定），可下載 .srt 或 .vtt。`;
    showToast('雙語字幕已對齊完成', 'success');
  } catch (err) {
    st.className = 'status err'; st.textContent = '雙語翻譯失敗：' + err.message;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatWebSrtTime,
    parseWebSrtTime,
    parseWebSrtToCues,
    cuesToSrtText,
    cuesToVttText,
    parseGeminiDirectSrtCues,
    callGeminiDirectSrtChunk,
  };
}
