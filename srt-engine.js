// TypelessTW Web App — Audio / SRT Forced-Alignment & Live Video Preview Engine (v2.18.1)
// Extracted from app.html for cleaner modular architecture.

// ---------- Audio File Processor ----------
function isWebVideoFile(file) {
  const t = (file.type || '').toLowerCase();
  if (t.startsWith('video/')) return true;
  const ext = (file.name || '').toLowerCase().split('.').pop();
  return ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', '3gp', 'wmv'].includes(ext);
}
function guessWebAudioMime(file) {
  const t = (file.type || '').toLowerCase();
  if (t && t !== 'audio/x-m4a' && t !== 'audio/x-wav') return t.split(';')[0];
  const ext = (file.name || '').toLowerCase().split('.').pop();
  const map = { m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', m4v: 'video/mp4', aac: 'audio/aac', mp3: 'audio/mp3', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac' };
  return map[ext] || 'audio/mp4';
}
async function extractAudioWavFromVideoInBrowser(file) {
  const arrBuf = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const targetRate = decoded.duration > 480 ? 12000 : 16000;
    const outLen = Math.max(1, Math.floor(decoded.duration * targetRate));
    const offCtx = new OfflineAudioContext(1, outLen, targetRate);
    const src = offCtx.createBufferSource();
    src.buffer = decoded;
    src.connect(offCtx.destination);
    src.start(0);
    const rendered = await offCtx.startRendering();
    const samples = rendered.getChannelData(0);
    const wavBuf = new ArrayBuffer(44 + samples.length * 2);
    const dv = new DataView(wavBuf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF'); dv.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE'); writeStr(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, targetRate, true); dv.setUint32(28, targetRate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    writeStr(36, 'data'); dv.setUint32(40, samples.length * 2, true);
    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    return new Blob([wavBuf], { type: 'audio/wav' });
  } finally {
    try { await ctx.close(); } catch (_) {}
  }
}
function encodeFloat32SliceToWavBlob(samples, startIdx, endIdx, sampleRate) {
  const len = Math.max(1, endIdx - startIdx);
  const wavBuf = new ArrayBuffer(44 + len * 2);
  const dv = new DataView(wavBuf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); dv.setUint32(4, 36 + len * 2, true);
  writeStr(8, 'WAVE'); writeStr(12, 'fmt '); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  writeStr(36, 'data'); dv.setUint32(40, len * 2, true);
  let offset = 44;
  for (let i = startIdx; i < endIdx; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    offset += 2;
  }
  return new Blob([wavBuf], { type: 'audio/wav' });
}

async function decodeMediaToMonoChunks(file, chunkSec = 450) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error('此瀏覽器不支援 Web Audio API 抽音。');
  const ab = await file.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    const targetRate = 16000;
    const outLen = Math.max(1, Math.floor(decoded.duration * targetRate));
    const offCtx = new OfflineAudioContext(1, outLen, targetRate);
    const src = offCtx.createBufferSource();
    src.buffer = decoded;
    src.connect(offCtx.destination);
    src.start(0);
    const rendered = await offCtx.startRendering();
    const samples = rendered.getChannelData(0);
    const stepSamples = Math.floor(chunkSec * targetRate);
    const marginSamples = Math.floor(Math.min(12, chunkSec * 0.15) * targetRate);
    const winSamples = Math.floor(0.12 * targetRate); // 120ms 靜音谷偵測窗
    const chunks = [];
    let s = 0;
    while (s < samples.length) {
      let e = Math.min(samples.length, s + stepSamples);
      // 若尚未到音檔結尾，在目標切點 ±12 秒內尋找音量最低（靜音谷）位置切分，絕不劈開講話中的詞彙
      if (samples.length - s > stepSamples + Math.floor(15 * targetRate)) {
        const lo = Math.max(s + Math.floor(30 * targetRate), e - marginSamples);
        const hi = Math.min(samples.length - winSamples, e + marginSamples);
        let bestPos = e, bestEnergy = Infinity;
        for (let pos = lo; pos < hi; pos += winSamples) {
          let acc = 0;
          for (let k = 0; k < winSamples; k += 4) {
            const v = samples[pos + k];
            acc += v * v;
          }
          if (acc < bestEnergy) { bestEnergy = acc; bestPos = pos + (winSamples >> 1); }
        }
        e = bestPos;
      } else {
        e = samples.length;
      }
      chunks.push({
        blob: encodeFloat32SliceToWavBlob(samples, s, e, targetRate),
        offsetSec: s / targetRate,
        durationSec: (e - s) / targetRate
      });
      s = e;
    }
    return { samples, sampleRate: targetRate, duration: samples.length / targetRate, chunks };
  } finally {
    try { await ctx.close(); } catch (_) {}
  }
}

let _webPreviewMediaUrl = '';
let _webPreviewVttUrl = '';

function parseWebSrtTime(ts) {
  const m = String(ts || '').trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0').slice(0, 3)) / 1000;
}

function parseWebSrtToCues(srtText) {
  const blocks = String(srtText || '').trim().split(/\r?\n\r?\n+/);
  const cues = [];
  for (const b of blocks) {
    const lines = b.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const tIdx = lines.findIndex(l => l.includes('-->'));
    if (tIdx < 0) continue;
    const parts = lines[tIdx].split('-->');
    if (parts.length < 2) continue;
    const text = lines.slice(tIdx + 1).join('\n').trim();
    if (!text) continue;
    cues.push({ st: parseWebSrtTime(parts[0]), en: parseWebSrtTime(parts[1]), text });
  }
  return cues;
}

function formatWebVttTime(sec) {
  return formatWebSrtTime(sec).replace(',', '.');
}

function loadWebSrtPreview(file, srtText) {
  const box = document.getElementById('srtPreviewBox');
  const vid = document.getElementById('srtPreviewVideo');
  if (!box || !vid) return;
  box.style.display = 'block';
  if (file) {
    if (_webPreviewMediaUrl) { try { URL.revokeObjectURL(_webPreviewMediaUrl); } catch (_) {} }
    _webPreviewMediaUrl = URL.createObjectURL(file);
    vid.src = _webPreviewMediaUrl;
  }
  refreshWebSrtPreviewFromText(srtText);
}

let _webSrtCues = [];

function updateWebVideoVttTrack(cues) {
  const vid = document.getElementById('srtPreviewVideo');
  if (!vid) return;
  Array.from(vid.querySelectorAll('track')).forEach(t => t.remove());
  if (_webPreviewVttUrl) { try { URL.revokeObjectURL(_webPreviewVttUrl); } catch (_) {} }
  const vtt = 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${formatWebVttTime(c.st)} --> ${formatWebVttTime(c.en)}\n${c.text}`).join('\n\n') + '\n';
  _webPreviewVttUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt;charset=utf-8' }));
  const tr = document.createElement('track');
  tr.kind = 'subtitles'; tr.label = '繁中字幕'; tr.srclang = 'zh'; tr.default = true; tr.src = _webPreviewVttUrl;
  vid.appendChild(tr);
  setTimeout(() => { try { if (vid.textTracks && vid.textTracks[0]) vid.textTracks[0].mode = 'showing'; } catch (_) {} }, 50);
}

function syncWebCuesToTextarea() {
  const out = document.getElementById('fileOutput');
  if (!out) return;
  out.value = _webSrtCues.map((c, i) => `${i + 1}\n${formatWebSrtTime(c.st)} --> ${formatWebSrtTime(c.en)}\n${c.text}`).join('\n\n') + '\n';
  updateWebVideoVttTrack(_webSrtCues);
}

function refreshWebSrtPreviewFromText(overrideText) {
  const vid = document.getElementById('srtPreviewVideo');
  const listEl = document.getElementById('srtCueList');
  const srtText = typeof overrideText === 'string' ? overrideText : (document.getElementById('fileOutput')?.value || '');
  const cues = parseWebSrtToCues(srtText);
  _webSrtCues = cues;
  updateWebVideoVttTrack(cues);
  if (listEl) {
    listEl.innerHTML = '';
    cues.forEach((c, i) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;padding:5px 8px;border-bottom:1px solid #f1f5f9;align-items:center;';
      row.onmouseenter = () => { row.style.background = '#f0fdfa'; };
      row.onmouseleave = () => { row.style.background = '#fff'; };

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.title = '點擊跳轉至此句播放';
      playBtn.style.cssText = 'border:1px solid #99f6e4;background:#f0fdfa;color:#0f766e;font-family:monospace;font-size:11.5px;padding:3px 7px;border-radius:6px;cursor:pointer;white-space:nowrap;flex-shrink:0;';
      playBtn.textContent = `▶ ${String(i + 1).padStart(2, '0')} | ${formatWebSrtTime(c.st).slice(3, 11)}`;
      playBtn.onclick = () => {
        if (vid) { vid.currentTime = Math.max(0, c.st + 0.01); vid.play().catch(() => {}); }
      };

      const txtInp = document.createElement('input');
      txtInp.type = 'text';
      txtInp.value = c.text;
      txtInp.placeholder = '直接輸入修改此句字幕（按 Enter 跳轉播放驗證）';
      txtInp.style.cssText = 'flex:1;min-width:0;border:1px solid transparent;background:transparent;color:#0f172a;font-size:13px;padding:4px 6px;border-radius:6px;outline:none;';
      txtInp.onfocus = () => {
        txtInp.style.borderColor = '#14b8a6';
        txtInp.style.background = '#fff';
        if (vid) { vid.currentTime = Math.max(0, c.st + 0.01); }
      };
      txtInp.onblur = () => {
        txtInp.style.borderColor = 'transparent';
        txtInp.style.background = 'transparent';
      };
      txtInp.oninput = () => {
        if (_webSrtCues[i]) {
          _webSrtCues[i].text = txtInp.value;
          syncWebCuesToTextarea();
        }
      };
      txtInp.onkeydown = ev => {
        if (ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          if (vid) { vid.currentTime = Math.max(0, c.st + 0.01); vid.play().catch(() => {}); }
        }
      };

      row.appendChild(playBtn); row.appendChild(txtInp);
      listEl.appendChild(row);
    });
  }
}

function shiftWebSrtTime(deltaSec) {
  const out = document.getElementById('fileOutput');
  if (!out) return;
  const cues = parseWebSrtToCues(out.value);
  if (!cues.length) return;
  const shifted = cues.map((c, i) => {
    const st = Math.max(0, c.st + deltaSec);
    const en = Math.max(st + 0.25, c.en + deltaSec);
    return `${i + 1}\n${formatWebSrtTime(st)} --> ${formatWebSrtTime(en)}\n${c.text}`;
  });
  out.value = shifted.join('\n\n') + '\n';
  refreshWebSrtPreviewFromText(out.value);
}

async function processAudioFile(mode) {
  const f = document.getElementById('audioFileInput').files[0];
  const st = document.getElementById('fileStatus');
  const out = document.getElementById('fileOutput');
  if (!f) { st.className = 'status err'; st.textContent = '請先選擇一個錄音檔或影片檔！'; return; }
  const isVid = isWebVideoFile(f);
  try {
    const extra = `${buildVocabPrompt()}${buildCustomInst()}`;
    const prompts = {
      transcript: `你是中英雙語逐字稿整理專家，請依說話者實際使用的語言輸出乾淨流暢的逐字稿（中文轉為台灣繁體中文，英文直接保留英文原文、不可翻譯成中文）。${extra}`,
      summary: `你是台灣繁體中文重點摘要專家，輸出【核心結論】【重點條列】【待辦事項】。${extra}`
    };
    let chunks = [];
    if (isVid || f.size > 16 * 1024 * 1024) {
      st.className = 'status'; st.textContent = `🎬 正在瀏覽器本機解碼並自動分段（${f.name}，${(f.size / 1048576).toFixed(1)} MB）...`;
      try {
        const dec = await decodeMediaToMonoChunks(f, 120);
        chunks = dec.chunks.map(c => ({ blob: c.blob, mime: 'audio/wav' }));
      } catch (decErr) {
        if (f.size <= 16 * 1024 * 1024) {
          chunks = [{ blob: f, mime: guessWebAudioMime(f) }];
        } else {
          throw new Error('此影音編碼瀏覽器無法解碼，較大檔案請改用 Windows 或 Android 版處理（' + decErr.message + '）');
        }
      }
    } else {
      chunks = [{ blob: f, mime: guessWebAudioMime(f) }];
    }

    const partsOut = [];
    for (let ci = 0; ci < chunks.length; ci++) {
      st.className = 'status';
      st.textContent = chunks.length > 1
        ? `✨ 正在處理第 ${ci + 1} / ${chunks.length} 段（超長影音自動分段）...`
        : `✨ 正在處理 ${f.name}（${(f.size / 1048576).toFixed(1)} MB）...`;
      const b64 = await blobToBase64(chunks[ci].blob);
      const partRes = await callGeminiStream(
        [{ inlineData: { mimeType: chunks[ci].mime, data: b64 } }, { text: '請處理這份音訊檔案。' }],
        prompts[mode] || prompts.transcript,
        p => { out.value = [...partsOut, p].join('\n\n'); }
      );
      if (partRes && partRes.trim()) partsOut.push(partRes.trim());
    }
    const res = partsOut.join('\n\n');
    out.value = res;
    if (res && !document.getElementById('chkIncognito').checked) {
      state.history.unshift({ id: Date.now().toString(36), created_at: new Date().toLocaleString('zh-TW'), mode: 'audio_file', output_text: res, duration_sec: 0, model: `gemini:${state.model}` });
      state.history = state.history.slice(0, 500);
      saveState();
    }
    st.className = 'status ok'; st.textContent = chunks.length > 1 ? `✅ 超長影音自動分段處理完成（共 ${chunks.length} 段）！` : (isVid ? '✅ 影片抽音與轉錄完成！' : '✅ 錄音檔處理完成！');
  } catch (err) { st.className = 'status err'; st.textContent = '❌ ' + err.message; }
}

let _webDetectedOrientation = '';

function detectWebVideoOrientation(file) {
  return new Promise(resolve => {
    if (!file || !isWebVideoFile(file)) { resolve(''); return; }
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = res => {
      if (done) return;
      done = true;
      try { URL.revokeObjectURL(url); } catch (_) {}
      resolve(res);
    };
    const timer = setTimeout(() => finish(''), 3000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        finish(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
      } else {
        finish('');
      }
    };
    v.onerror = () => { clearTimeout(timer); finish(''); };
    v.src = url;
  });
}

async function onWebAudioFileChanged() {
  const out = document.getElementById('fileOutput');
  const st = document.getElementById('fileStatus');
  const box = document.getElementById('srtPreviewBox');
  const listEl = document.getElementById('srtCueList');
  const vid = document.getElementById('srtPreviewVideo');
  if (out) out.value = '';
  if (listEl) listEl.innerHTML = '';
  if (box) box.style.display = 'none';
  if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (_) {} }
  _webSrtCues = [];
  _webDetectedOrientation = '';
  const f = document.getElementById('audioFileInput')?.files?.[0];
  if (!f) {
    if (st) {
      st.className = 'status';
      st.textContent = '支援 .m4a / .mp3 / .wav / .ogg / .webm 與 .mp4 / .mov / .mkv 影片（瀏覽器本機自動抽離音軌、超長影片自動分段處理）。';
    }
    return;
  }
  if (st) {
    st.className = 'status';
    st.textContent = `✅ 已選擇新檔案「${f.name}」（${(f.size / 1048576).toFixed(1)} MB），舊結果已清空，請點上方按鈕開始處理。`;
  }
  if (isWebVideoFile(f)) {
    _webDetectedOrientation = await detectWebVideoOrientation(f);
    if (st && _webDetectedOrientation) {
      const tag = _webDetectedOrientation === 'portrait'
        ? '📱 直式影片（自動套用：中文 11 字／英文 ~30 字元）'
        : '🖥️ 橫式影片（自動套用：中文 15 字／英文 ~50 字元）';
      st.textContent = `✅ 已選擇「${f.name}」（${(f.size / 1048576).toFixed(1)} MB）｜${tag}`;
    }
  }
}

function downloadWebSrtFile() {
  const f = document.getElementById('audioFileInput')?.files?.[0];
  const stem = f && f.name ? f.name.replace(/\.[^.]+$/, '') : 'TypelessTW_字幕';
  downloadTextFile(`${stem}.srt`, document.getElementById('fileOutput').value);
}

function formatWebSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const r = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${r}`;
}

async function processAudioFileSrt() {
  const f = document.getElementById('audioFileInput').files[0];
  if (!f) { alert('請先選擇音檔或影片檔！'); return; }
  if (!state.apiKey) { alert('請先在「紀錄／同步／設定」填入 Google Gemini API Key！'); return; }
  const groqKey = (document.getElementById('webGroqKeyInput')?.value || state.groqKey || '').trim();
  const dgKey = (document.getElementById('webDeepgramKeyInput')?.value || state.deepgramKey || '').trim();
  if (!groqKey && !dgKey) {
    alert('請先至「紀錄／同步／設定」填入免費 Groq Whisper Key（gsk_ 開頭，console.groq.com/keys 免費申請）或 Deepgram API Key。');
    return;
  }
  const st = document.getElementById('fileStatus'), out = document.getElementById('fileOutput');
  try {
    let chunks = [];
    st.className = 'status';
    st.textContent = `🎬 正在瀏覽器本機解碼音軌並準備處理（${f.name}，${(f.size / 1048576).toFixed(1)} MB）...`;
    try {
      const dec = await decodeMediaToMonoChunks(f, 120);
      chunks = dec.chunks.map((c, idx) => ({
        blob: c.blob,
        mime: 'audio/wav',
        name: `${f.name.replace(/\.[^.]+$/, '')}_part${idx + 1}.wav`,
        offsetSec: c.offsetSec
      }));
    } catch (decErr) {
      if (f.size <= 24 * 1024 * 1024 && !isWebVideoFile(f)) {
        chunks = [{ blob: f, mime: guessWebAudioMime(f), name: f.name, offsetSec: 0 }];
      } else {
        throw new Error('此影音編碼瀏覽器無法解碼，較大檔案請改用 Windows 或 Android 版處理（' + decErr.message + '）');
      }
    }

    const skipRe = /[\s，。、；：？！,.;:?!'"「」『』（）()【】《》—…\-]+/g;
    const alignNormMap = {
      '0':'零','1':'一','2':'二','3':'三','4':'四','5':'五','6':'六','7':'七','8':'八','9':'九',
      '〇':'零','兩':'二','两':'二','台':'臺','里':'裡','裏':'裡','么':'麼','爲':'為',
      '着':'著','启':'啟','啓':'啟','羣':'群','线':'線','体':'體','这':'這','个':'個',
      '们':'們','会':'會','说':'說','对':'對','时':'時','来':'來','后':'後','点':'點',
      '没':'沒','还':'還','让':'讓','经':'經','过':'過','样':'樣','学':'學','医':'醫',
      '药':'藥','产':'產','检':'檢','验':'驗','诊':'診','疗':'療','怀':'懷','周':'週',
      '儿':'兒','妇':'婦','问':'問','题':'題','应':'應','该':'該','觉':'覺','现':'現',
      '实':'實','际':'際','况':'況','进':'進','关':'關','系':'係','电':'電','脑':'腦','网':'網','页':'頁'
    };
    const normAlignCh = ch => alignNormMap[ch] || ch;
    const tokRe = /[a-z0-9]+|[\u4e00-\u9fff]/g;
    const tokenizeAlign = s => {
      const lowered = String(s || '').toLowerCase().replace(/['’]/g, '');
      let norm = '';
      for (const ch of lowered) norm += normAlignCh(ch);
      return norm.match(tokRe) || [];
    };
    const isAsciiTok = t => /^[a-z0-9]+$/.test(t);
    const tokMatchScore = (a, b) => {
      if (a === b) return [4, true];
      if (a.length >= 4 && b.length >= 4 && isAsciiTok(a) && isAsciiTok(b)) {
        if (a.slice(0, 4) === b.slice(0, 4) || a.startsWith(b) || b.startsWith(a)) return [2, true];
      }
      return [-2, false];
    };
    const orient = _webDetectedOrientation || (isWebVideoFile(f) ? await detectWebVideoOrientation(f) : '');
    const isPortrait = orient === 'portrait';
    const zhMax = isPortrait ? 11 : 15;
    const enRange = isPortrait
      ? '28–34 個英文字母（約 5–7 個英文單字，適合直式影片窄畫面）'
      : '48–56 個英文字母（約 8–11 個英文單字，適合橫式影片寬畫面）';
    const sysPrompt = `你是頂級中英雙語逐字稿字幕聽打師。請直接仔細聆聽這段音訊，將說話者的內容逐字轉錄並依真實語意與詞彙邊界自然斷句：\n1. 嚴格逐字稿原則（不可改寫或翻譯）：忠實還原說話者原話，中文使用台灣繁體中文，英文專有名詞與純英文句子直接完整保留英文原文（絕不翻譯成中文），嚴禁潤飾語氣或增刪原話。\n2. 完美語意自然斷句：中文每行控制在 ${zhMax} 個中文字以內；若為純英文句子，每行請控制在 ${enRange}，務必在完整詞彙或片語處換行，絕不可劈開詞彙。\n3. 移除句中與句尾的逗號「，」與句號「。」（保留？！與小數點）。\n4. 每條字幕佔獨立一行，只輸出純文字，不加編號或時間戳。${buildVocabPrompt()}${buildCustomInst()}`;

    const allCues = [];
    let timingSourceLabel = '';
    for (let ci = 0; ci < chunks.length; ci++) {
      const ck = chunks[ci];
      const partTag = chunks.length > 1 ? `（第 ${ci + 1}/${chunks.length} 段）` : '';
      const wToks = [];

      if (dgKey) {
        try {
          st.className = 'status'; st.textContent = `⏱️ 步驟 1/2${partTag}：正在優先以 Deepgram Nova-2 擷取高精度詞級毫秒時間軸...`;
          const dgResp = await fetch('https://api.deepgram.com/v1/listen?model=nova-2&detect_language=true&punctuate=true&smart_format=true', {
            method: 'POST',
            headers: { Authorization: `Token ${dgKey}`, 'Content-Type': ck.mime || 'audio/wav' },
            body: ck.blob
          });
          if (!dgResp.ok) throw new Error(`Deepgram HTTP ${dgResp.status}`);
          const dgJson = await dgResp.json();
          const dgWords = dgJson?.results?.channels?.[0]?.alternatives?.[0]?.words || [];
          for (const w of dgWords) {
            const toks = tokenizeAlign(w.punctuated_word || w.word || '');
            if (!toks.length) continue;
            const stS = Number(w.start || 0) + ck.offsetSec;
            const enS = Math.max(stS + 0.05, Number(w.end || (Number(w.start || 0) + 0.2)) + ck.offsetSec);
            const dur = enS - stS;
            const totW = toks.reduce((a, t) => a + Math.max(1, t.length), 0);
            let acc = 0;
            for (const t of toks) {
              const wt = Math.max(1, t.length);
              const tSt = stS + dur * (acc / totW);
              acc += wt;
              const tEn = stS + dur * (acc / totW);
              wToks.push({ tok: t, st: tSt, en: tEn });
            }
          }
          if (wToks.length) timingSourceLabel = 'Deepgram Nova-2 時間軸';
        } catch (dgErr) {
          if (!groqKey) throw new Error(`Deepgram 時間軸失敗（${dgErr.message}），且尚未設定備援 Groq Whisper Key。`);
          st.textContent = `⚠️ Deepgram 暫時無法使用（${dgErr.message}），已自動切換至免費 Groq Whisper 時間軸...`;
        }
      }

      if (!wToks.length) {
        if (!groqKey) throw new Error('未取得有效語音時間軸，請確認 Deepgram 或 Groq Whisper Key 設定。');
        st.className = 'status'; st.textContent = `⏱️ 步驟 1/2${partTag}：正在以免費 Groq Whisper 擷取詞級毫秒時間軸...`;
        async function callGroqWhisper(modelName, withWordGranularity) {
          const fd = new FormData();
          fd.append('file', ck.blob, ck.name);
          fd.append('model', modelName);
          fd.append('response_format', 'verbose_json');
          if (withWordGranularity) fd.append('timestamp_granularities[]', 'word');
          fd.append('timestamp_granularities[]', 'segment');
          return fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${groqKey}` },
            body: fd
          });
        }
        let wResp = await callGroqWhisper('whisper-large-v3-turbo', true);
        if (!wResp.ok && (wResp.status === 400 || wResp.status === 422)) {
          wResp = await callGroqWhisper('whisper-large-v3-turbo', false);
        }
        if (!wResp.ok) throw new Error(`Groq Whisper 時間軸失敗（HTTP ${wResp.status}）：${(await wResp.text()).slice(0, 220)}`);
        const wJson = await wResp.json();
        const srcItems = (Array.isArray(wJson.words) && wJson.words.length) ? wJson.words : (wJson.segments || []);
        for (const item of srcItems) {
          const toks = tokenizeAlign(item.word || item.text || '');
          if (!toks.length) continue;
          const stS = Number(item.start || 0) + ck.offsetSec;
          const enS = Math.max(stS + 0.05, Number(item.end || (Number(item.start || 0) + 0.2)) + ck.offsetSec);
          const dur = enS - stS;
          const totW = toks.reduce((a, t) => a + Math.max(1, t.length), 0);
          let acc = 0;
          for (const t of toks) {
            const wt = Math.max(1, t.length);
            const tSt = stS + dur * (acc / totW);
            acc += wt;
            const tEn = stS + dur * (acc / totW);
            wToks.push({ tok: t, st: tSt, en: tEn });
          }
        }
        if (!timingSourceLabel) timingSourceLabel = 'Groq Whisper 時間軸';
      }
      if (!wToks.length) continue;

      st.textContent = `✨ 步驟 2/2${partTag}：正在以 Google Gemini 直接聆聽原音產出逐字稿與語意斷句（詞級全域 DP 強制對齊）...`;
      const b64 = await blobToBase64(ck.blob);
      const rawLines = await callGeminiStream(
        [{ inlineData: { mimeType: ck.mime, data: b64 } }, { text: '請仔細聆聽這段音訊，嚴格依原話逐字轉錄並依自然語意斷句（每行一條字幕，不可劈開詞彙）。' }],
        sysPrompt,
        () => {}
      );
      const lines = rawLines.split(/\r?\n/).map(s => s.trim().replace(/^\d+[\.\)．、]\s*/, '').trim()).filter(s => s && !s.startsWith('```'));
      if (!lines.length) continue;

      const gToks = [], spans = [];
      for (const ln of lines) {
        const toks = tokenizeAlign(ln);
        const stI = gToks.length;
        for (const t of toks) gToks.push(t);
        spans.push({ stI, enI: gToks.length, text: ln });
      }
      const nG = gToks.length, nW = wToks.length;
      let anchors = [];
      if (nG > 0 && nW > 0) {
        const band = Math.max(80, Math.floor(0.28 * Math.max(nG, nW)));
        const NEG = -1e9;
        const rowLos = new Int32Array(nG + 1);
        const btRows = new Array(nG + 1);
        const jHi0 = Math.min(nW, band);
        let prevLo = 0;
        let prevDp = new Int32Array(jHi0 + 1);
        const bt0 = new Uint8Array(jHi0 + 1);
        for (let j = 0; j <= jHi0; j++) { prevDp[j] = -2 * j; bt0[j] = 2; }
        btRows[0] = bt0;
        for (let i = 1; i <= nG; i++) {
          const center = Math.floor((i * nW) / nG);
          const jLo = Math.max(0, center - band);
          const jHi = Math.min(nW, center + band);
          const width = jHi - jLo + 1;
          rowLos[i] = jLo;
          const currDp = new Int32Array(width);
          const bt = new Uint8Array(width);
          const gt = gToks[i - 1];
          const prevHi = prevLo + prevDp.length - 1;
          for (let idx = 0; idx < width; idx++) {
            const j = jLo + idx;
            let best = NEG, bdir = 0;
            if (j > 0 && j - 1 >= prevLo && j - 1 <= prevHi) {
              const [mSc] = tokMatchScore(gt, wToks[j - 1].tok);
              const sc = prevDp[j - 1 - prevLo] + mSc;
              if (sc > best) { best = sc; bdir = 0; }
            }
            if (j >= prevLo && j <= prevHi) {
              const sc = prevDp[j - prevLo] - 2;
              if (sc > best) { best = sc; bdir = 1; }
            }
            if (idx > 0) {
              const sc = currDp[idx - 1] - 2;
              if (sc > best) { best = sc; bdir = 2; }
            }
            currDp[idx] = best;
            bt[idx] = bdir;
          }
          prevDp = currDp;
          prevLo = jLo;
          btRows[i] = bt;
        }
        let bi = nG, bj = Math.min(nW, rowLos[nG] + btRows[nG].length - 1);
        while (bi > 0 && bj > 0) {
          const lo = rowLos[bi], idx = bj - lo;
          if (idx < 0 || idx >= btRows[bi].length) break;
          const d = btRows[bi][idx];
          if (d === 0) {
            const [, isAnc] = tokMatchScore(gToks[bi - 1], wToks[bj - 1].tok);
            if (isAnc) anchors.push([bi - 1, bj - 1]);
            bi--; bj--;
          } else if (d === 1) { bi--; } else { bj--; }
        }
        anchors.reverse();
        if (anchors.length >= 5) {
          const filtered = anchors.filter(([gi, wi], idxA) => {
            const hasL = idxA > 0 && (gi - anchors[idxA - 1][0] <= 6) && (wi - anchors[idxA - 1][1] <= 10);
            const hasR = idxA + 1 < anchors.length && (anchors[idxA + 1][0] - gi <= 6) && (anchors[idxA + 1][1] - wi <= 10);
            return hasL || hasR;
          });
          if (filtered.length >= 3) anchors = filtered;
        }
      }
      const totalSt = wToks[0].st, totalEn = wToks[nW - 1].en;
      const gTimes = new Array(nG);
      if (!anchors.length) {
        const dur = Math.max(0.5, totalEn - totalSt);
        for (let i = 0; i < nG; i++) gTimes[i] = [totalSt + dur * (i / nG), totalSt + dur * ((i + 1) / nG)];
      } else {
        const [fGi, fWi] = anchors[0];
        if (fGi > 0) {
          let leadSec = 0;
          for (let i = 0; i < fGi; i++) {
            leadSec += isAsciiTok(gToks[i]) ? 0.32 : 0.18;
          }
          const t1 = wToks[fWi].st;
          const t0 = Math.max(ck.offsetSec, Math.min(totalSt, t1 - Math.max(0.6, leadSec)));
          const sp = Math.max(0.45, t1 - t0);
          for (let i = 0; i < fGi; i++) {
            gTimes[i] = [t0 + sp * (i / fGi), t0 + sp * ((i + 1) / fGi)];
          }
        }
        for (let a = 0; a < anchors.length; a++) {
          const [gi, wi] = anchors[a];
          gTimes[gi] = [wToks[wi].st, wToks[wi].en];
          if (a + 1 < anchors.length) {
            const [ngi, nwi] = anchors[a + 1];
            const gap = ngi - gi - 1;
            if (gap > 0) {
              const t0 = wToks[wi].en, t1 = Math.max(t0 + 0.05, wToks[nwi].st), sp = t1 - t0;
              for (let k = 0; k < gap; k++) gTimes[gi + 1 + k] = [t0 + sp * (k / gap), t0 + sp * ((k + 1) / gap)];
            }
          }
        }
        const [lGi, lWi] = anchors[anchors.length - 1];
        const tail = nG - 1 - lGi;
        if (tail > 0) {
          const t0 = wToks[lWi].en, t1 = Math.max(t0 + 0.05, totalEn), sp = t1 - t0;
          for (let k = 0; k < tail; k++) gTimes[lGi + 1 + k] = [t0 + sp * (k / tail), t0 + sp * ((k + 1) / tail)];
        }
      }
      let prevEnd = allCues.length ? allCues[allCues.length - 1].en : 0;
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i];
        let stS = sp.enI > sp.stI ? gTimes[sp.stI][0] : prevEnd;
        let enS = sp.enI > sp.stI ? gTimes[sp.enI - 1][1] : prevEnd + 0.8;
        if (stS < prevEnd) stS = prevEnd;
        if (enS - stS < 0.75) enS = stS + 0.75;
        if (i + 1 < spans.length && spans[i + 1].enI > spans[i + 1].stI) {
          const nextSt = gTimes[spans[i + 1].stI][0];
          if (enS > nextSt - 0.02 && nextSt > stS + 0.45) {
            enS = nextSt - 0.02;
          }
        }
        if (enS < stS + 0.45) enS = stS + 0.45;
        prevEnd = enS;
        allCues.push({ st: stS, en: enS, text: sp.text });
      }
    }

    if (!allCues.length) throw new Error('未從音訊中偵測到有效字幕內容。');
    const blocks = allCues.map((c, idx) => `${idx + 1}\n${formatWebSrtTime(c.st)} --> ${formatWebSrtTime(c.en)}\n${c.text}`);
    out.value = blocks.join('\n\n') + '\n';
    loadWebSrtPreview(f, out.value);
    st.className = 'status ok';
    const segNote = chunks.length > 1 ? `｜自動分段 ${chunks.length} 段` : '';
    st.textContent = `✅ 已完成專業 SRT 字幕（共 ${blocks.length} 條｜${timingSourceLabel} ＋ Gemini 語意斷句強制對齊${segNote}），可直接於上方影片預覽校對！`;
  } catch (err) {
    st.className = 'status err';
    st.textContent = '❌ ' + err.message;
  }
}
