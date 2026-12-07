/* Typeless TW Web v2.36.1 — 96,840 字離線查注音（＋漢語拼音＋22,777 碼嘸蝦米＋截圖 OCR）、50 診醫療編碼歷史、精簡／進階雙模式 */
(function () {
  'use strict';

  const MED_HIST_KEY = 'ttw_med_code_history_v1';
  const UI_MODE_KEY = 'ttw_web_ui_mode';
  const NO_DOT_KEY = 'ttw_web_icd_nodot';

  let cnsMap = null;
  let cnsPromise = null;
  let boshiamyRevMap = null;
  let boshiamyPromise = null;
  let lastZhuyinPlain = '';
  let lastZhuyinAnnotated = '';

  // ---------- 1. 精簡模式 vs 進階／醫療專業模式 ----------
  function getWebUiMode() {
    const saved = localStorage.getItem(UI_MODE_KEY);
    return saved === 'simple' ? 'simple' : 'advanced';
  }

  window.applyWebUiMode = function applyWebUiMode(mode) {
    const eff = mode === 'simple' ? 'simple' : 'advanced';
    localStorage.setItem(UI_MODE_KEY, eff);
    const btn = document.getElementById('hdrUiModeBtn');
    if (btn) {
      btn.textContent = eff === 'simple' ? '✨ 精簡模式' : '🩺 進階／醫療';
      btn.title = eff === 'simple'
        ? '目前為精簡模式（點擊切換為進階／醫療專業模式）'
        : '目前為進階／醫療專業模式（點擊切換為精簡模式）';
    }
    const medTabBtn = document.getElementById('tabBtnMed');
    if (medTabBtn) {
      medTabBtn.style.display = eff === 'advanced' ? '' : 'none';
    }
    // 隱藏／顯示醫療專屬選項
    const voiceMode = document.getElementById('voiceMode');
    if (voiceMode) {
      const soapOpt = voiceMode.querySelector('option[value="soap"]');
      if (soapOpt) soapOpt.hidden = (eff !== 'advanced');
      if (eff !== 'advanced' && voiceMode.value === 'soap') voiceMode.value = 'dictate';
    }
    const stylePreset = document.getElementById('stylePreset');
    if (stylePreset) {
      const medOpt = stylePreset.querySelector('option[value="medical"]');
      if (medOpt) medOpt.hidden = (eff !== 'advanced');
      if (eff !== 'advanced' && stylePreset.value === 'medical') stylePreset.value = 'natural';
    }
    // 若正在醫療編碼分頁且切回精簡模式，自動切回語音輸入
    const medSec = document.getElementById('tab-med');
    if (eff !== 'advanced' && medSec && medSec.classList.contains('active')) {
      const firstBtn = document.querySelector('.tabs .tab-btn');
      if (typeof window.switchTab === 'function' && firstBtn) {
        window.switchTab('voice', firstBtn);
      }
    }
  };

  window.toggleWebUiMode = function toggleWebUiMode() {
    const next = getWebUiMode() === 'simple' ? 'advanced' : 'simple';
    window.applyWebUiMode(next);
    if (typeof window.showToast === 'function') {
      window.showToast(next === 'simple' ? '✨ 已切換為精簡模式' : '🩺 已切換為進階／醫療專業模式');
    }
  };

  // ---------- 2. 延遲載入 96,840 字 CNS11643 注音表與 22,777 碼嘸蝦米字根 ----------
  async function ensureCnsLoaded() {
    if (cnsMap) return cnsMap;
    if (!cnsPromise) {
      cnsPromise = (async () => {
        const st = document.getElementById('zhuyinStatus');
        if (st) st.textContent = '⏳ 首次開啟，正在背景載入 96,840 字 CNS11643 標準注音庫...';
        const resp = await fetch('./data/cns_zhuyin_tw.tsv?v=2361');
        if (!resp.ok) throw new Error('無法載入 CNS11643 字庫 (HTTP ' + resp.status + ')');
        const txt = await resp.text();
        const map = new Map();
        const lines = txt.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const tab = line.indexOf('\t');
          if (tab <= 0) continue;
          const ch = line.slice(0, tab).trim();
          const vals = line.slice(tab + 1).trim();
          if (!ch || !vals) continue;
          map.set(ch, vals.split(/\s+/).filter(Boolean));
        }
        cnsMap = map;
        if (st) {
          st.className = 'status ok';
          st.textContent = `✅ 已載入 ${map.size.toLocaleString()} 字 CNS11643 標準注音庫（支援直接輸入、貼上截圖 Ctrl+V 或拍照辨識）。`;
        }
        return map;
      })().catch(err => {
        cnsPromise = null;
        throw err;
      });
    }
    return cnsPromise;
  }

  async function ensureBoshiamyLoaded() {
    if (boshiamyRevMap) return boshiamyRevMap;
    if (!boshiamyPromise) {
      boshiamyPromise = (async () => {
        const resp = await fetch('./data/boshiamy_table.tsv?v=2361');
        if (!resp.ok) throw new Error('無法載入嘸蝦米字根表 (HTTP ' + resp.status + ')');
        const txt = await resp.text();
        const rev = new Map();
        const lines = txt.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const tab = line.indexOf('\t');
          if (tab <= 0) continue;
          const code = line.slice(0, tab).trim().toUpperCase();
          const chars = line.slice(tab + 1).trim().split(/\s+/);
          if (!code) continue;
          for (let j = 0; j < chars.length; j++) {
            const ch = chars[j];
            if (!ch) continue;
            let arr = rev.get(ch);
            if (!arr) {
              arr = [];
              rev.set(ch, arr);
            }
            if (arr.length < 3 && !arr.includes(code)) {
              arr.push(code);
            }
          }
        }
        // 每個字依碼長排序（短碼優先）
        for (const [, arr] of rev) {
          arr.sort((a, b) => a.length - b.length || a.localeCompare(b));
        }
        boshiamyRevMap = rev;
        return rev;
      })().catch(err => {
        boshiamyPromise = null;
        throw err;
      });
    }
    return boshiamyPromise;
  }

  // ---------- 3. 注音 → 漢語拼音確定性轉換 ----------
  const INIT_PY = {
    'ㄅ': 'b', 'ㄆ': 'p', 'ㄇ': 'm', 'ㄈ': 'f',
    'ㄉ': 'd', 'ㄊ': 't', 'ㄋ': 'n', 'ㄌ': 'l',
    'ㄍ': 'g', 'ㄎ': 'k', 'ㄏ': 'h',
    'ㄐ': 'j', 'ㄑ': 'q', 'ㄒ': 'x',
    'ㄓ': 'zh', 'ㄔ': 'ch', 'ㄕ': 'sh', 'ㄖ': 'r',
    'ㄗ': 'z', 'ㄘ': 'c', 'ㄙ': 's',
  };
  const FINAL_PY = {
    'ㄚ': 'a', 'ㄛ': 'o', 'ㄜ': 'e', 'ㄝ': 'ê',
    'ㄞ': 'ai', 'ㄟ': 'ei', 'ㄠ': 'ao', 'ㄡ': 'ou',
    'ㄢ': 'an', 'ㄣ': 'en', 'ㄤ': 'ang', 'ㄥ': 'eng', 'ㄦ': 'er',
    'ㄧ': 'i', 'ㄧㄚ': 'ia', 'ㄧㄛ': 'io', 'ㄧㄝ': 'ie',
    'ㄧㄞ': 'iai', 'ㄧㄠ': 'iao', 'ㄧㄡ': 'iu', 'ㄧㄢ': 'ian',
    'ㄧㄣ': 'in', 'ㄧㄤ': 'iang', 'ㄧㄥ': 'ing',
    'ㄨ': 'u', 'ㄨㄚ': 'ua', 'ㄨㄛ': 'uo', 'ㄨㄞ': 'uai',
    'ㄨㄟ': 'ui', 'ㄨㄢ': 'uan', 'ㄨㄣ': 'un', 'ㄨㄤ': 'uang', 'ㄨㄥ': 'ong',
    'ㄩ': 'ü', 'ㄩㄝ': 'üe', 'ㄩㄢ': 'üan', 'ㄩㄣ': 'ün', 'ㄩㄥ': 'iong',
  };
  const STANDALONE_FINAL_PY = {
    'ㄧ': 'yi', 'ㄧㄚ': 'ya', 'ㄧㄛ': 'yo', 'ㄧㄝ': 'ye',
    'ㄧㄞ': 'yai', 'ㄧㄠ': 'yao', 'ㄧㄡ': 'you', 'ㄧㄢ': 'yan',
    'ㄧㄣ': 'yin', 'ㄧㄤ': 'yang', 'ㄧㄥ': 'ying',
    'ㄨ': 'wu', 'ㄨㄚ': 'wa', 'ㄨㄛ': 'wo', 'ㄨㄞ': 'wai',
    'ㄨㄟ': 'wei', 'ㄨㄢ': 'wan', 'ㄨㄣ': 'wen', 'ㄨㄤ': 'wang', 'ㄨㄥ': 'weng',
    'ㄩ': 'yu', 'ㄩㄝ': 'yue', 'ㄩㄢ': 'yuan', 'ㄩㄣ': 'yun', 'ㄩㄥ': 'yong',
  };
  const TONE_MARKS = {
    a: ['ā', 'á', 'ǎ', 'à'],
    o: ['ō', 'ó', 'ǒ', 'ò'],
    e: ['ē', 'é', 'ě', 'è'],
    i: ['ī', 'í', 'ǐ', 'ì'],
    u: ['ū', 'ú', 'ǔ', 'ù'],
    ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
  };

  function applyPinyinTone(syllable, tone) {
    if (!syllable || tone === 5) return syllable;
    const idx = tone - 1;
    if (idx < 0 || idx > 3) return syllable;
    const targetOrder = ['a', 'o', 'e'];
    for (const v of targetOrder) {
      const p = syllable.indexOf(v);
      if (p >= 0) return syllable.slice(0, p) + TONE_MARKS[v][idx] + syllable.slice(p + 1);
    }
    const iuIdx = syllable.indexOf('iu');
    if (iuIdx >= 0) return syllable.slice(0, iuIdx + 1) + TONE_MARKS.u[idx] + syllable.slice(iuIdx + 2);
    const uiIdx = syllable.indexOf('ui');
    if (uiIdx >= 0) return syllable.slice(0, uiIdx + 1) + TONE_MARKS.i[idx] + syllable.slice(uiIdx + 2);
    for (let i = syllable.length - 1; i >= 0; i--) {
      const ch = syllable[i];
      if (TONE_MARKS[ch]) return syllable.slice(0, i) + TONE_MARKS[ch][idx] + syllable.slice(i + 1);
    }
    return syllable;
  }

  function zhuyinToPinyin(zy) {
    if (!zy) return '';
    let s = zy.trim();
    let tone = 1;
    if (s.startsWith('˙') || s.endsWith('˙')) {
      tone = 5;
      s = s.replace(/˙/g, '');
    } else if (s.endsWith('ˊ')) {
      tone = 2; s = s.slice(0, -1);
    } else if (s.endsWith('ˇ')) {
      tone = 3; s = s.slice(0, -1);
    } else if (s.endsWith('ˋ')) {
      tone = 4; s = s.slice(0, -1);
    }
    if (!s) return '';
    const first = s[0];
    let ini = '';
    let fin = s;
    if (INIT_PY[first]) {
      ini = INIT_PY[first];
      fin = s.slice(1);
    }
    let raw = '';
    if (!ini) {
      raw = STANDALONE_FINAL_PY[fin] || FINAL_PY[fin] || fin;
    } else if (!fin) {
      raw = ini + 'i';
    } else {
      let pyFin = FINAL_PY[fin] || fin;
      if ((ini === 'j' || ini === 'q' || ini === 'x') && pyFin.startsWith('ü')) {
        pyFin = 'u' + pyFin.slice(1);
      }
      raw = ini + pyFin;
    }
    return applyPinyinTone(raw, tone);
  }

  function isCjkChar(cp) {
    return (
      (cp >= 0x3400 && cp <= 0x4DBF) ||
      (cp >= 0x4E00 && cp <= 0x9FFF) ||
      (cp >= 0xF900 && cp <= 0xFAFF) ||
      (cp >= 0x20000 && cp <= 0x323AF)
    );
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.onZhuyinTabOpened = function onZhuyinTabOpened() {
    ensureCnsLoaded().catch(err => {
      const st = document.getElementById('zhuyinStatus');
      if (st) { st.className = 'status err'; st.textContent = '❌ ' + err.message; }
    });
  };

  window.runWebZhuyinLookup = async function runWebZhuyinLookup() {
    const inp = document.getElementById('zhuyinInput');
    const outBox = document.getElementById('zhuyinResultGrid');
    const st = document.getElementById('zhuyinStatus');
    if (!inp || !outBox) return;
    const text = inp.value || '';
    if (!text.trim()) {
      outBox.innerHTML = '<div class="hint">請輸入或貼上任何中文／生僻字，或直接按 Ctrl+V 貼上截圖／上傳照片。</div>';
      lastZhuyinPlain = '';
      lastZhuyinAnnotated = '';
      return;
    }
    try {
      const map = await ensureCnsLoaded();
      const showPy = Boolean(document.getElementById('chkZhuyinPinyin')?.checked);
      const showBosh = Boolean(document.getElementById('chkZhuyinBoshiamy')?.checked);
      const bMap = showBosh ? await ensureBoshiamyLoaded() : null;

      const chars = Array.from(text);
      const htmlParts = [];
      const annotatedParts = [];
      let cjkCount = 0;

      for (const ch of chars) {
        if (ch === '\n') {
          htmlParts.push('<div class="zy-break"></div>');
          annotatedParts.push('\n');
          continue;
        }
        const cp = ch.codePointAt(0);
        if (!isCjkChar(cp)) {
          if (ch.trim()) {
            htmlParts.push(`<span class="zy-punct">${escapeHtml(ch)}</span>`);
          }
          annotatedParts.push(ch);
          continue;
        }
        cjkCount++;
        const readings = map.get(ch) || [];
        const mainZy = readings[0] || '—';
        const altZy = readings.slice(1, 3);
        const py = showPy && readings.length ? zhuyinToPinyin(readings[0]) : '';
        const bosh = (showBosh && bMap) ? (bMap.get(ch) || []).slice(0, 2).join(' / ') : '';

        annotatedParts.push(readings.length ? `${ch}(${readings.join('/')})` : ch);

        htmlParts.push(`
          <div class="zy-tile" title="點此複製「${escapeHtml(ch)}（${escapeHtml(readings.join('／') || '無')}）」" onclick="copyTextQuick('${escapeHtml(ch)}（${escapeHtml(readings.join('／') || '')}）')">
            <div class="zy-char">${escapeHtml(ch)}</div>
            <div class="zy-bopo">${escapeHtml(mainZy)}</div>
            ${altZy.length ? `<div class="zy-alt">${escapeHtml(altZy.join('・'))}</div>` : ''}
            ${py ? `<div class="zy-py">${escapeHtml(py)}</div>` : ''}
            ${bosh ? `<div class="zy-bosh">蝦 ${escapeHtml(bosh)}</div>` : ''}
          </div>
        `);
      }

      outBox.innerHTML = htmlParts.join('');
      lastZhuyinPlain = text.trim();
      lastZhuyinAnnotated = annotatedParts.join('');
      if (st) {
        st.className = 'status ok';
        st.textContent = `✅ 已完成標注（共 ${cjkCount} 個中文字 · CNS11643 離線 96,840 字庫）`;
      }
    } catch (err) {
      if (st) { st.className = 'status err'; st.textContent = '❌ 查注音失敗：' + err.message; }
    }
  };

  window.copyTextQuick = async function copyTextQuick(txt) {
    try {
      await navigator.clipboard.writeText(txt);
      if (typeof window.showToast === 'function') window.showToast('📋 已複製：' + txt.slice(0, 24));
    } catch (_) {}
  };

  window.copyZhuyinPlain = function copyZhuyinPlain() {
    if (!lastZhuyinPlain) return;
    window.copyTextQuick(lastZhuyinPlain);
  };

  window.copyZhuyinAnnotated = function copyZhuyinAnnotated() {
    if (!lastZhuyinAnnotated) return;
    window.copyTextQuick(lastZhuyinAnnotated);
  };

  // ---------- 4. 圖片／截圖 OCR 查注音（4096 tokens 長文不截斷 + 2048px 縮放） ----------
  function resizeImageToJpegBase64(file, maxSide = 2048) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (Math.max(w, h) > maxSide) {
            const scale = maxSide / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          URL.revokeObjectURL(url);
          resolve(dataUrl.split(',')[1]);
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('圖片讀取失敗'));
      };
      img.src = url;
    });
  }

  window.handleZhuyinImageFile = async function handleZhuyinImageFile(file) {
    if (!file) return;
    const st = document.getElementById('zhuyinStatus');
    const apiKey = (window.state && window.state.apiKey) ? window.state.apiKey.trim() : '';
    if (!apiKey) {
      if (st) {
        st.className = 'status err';
        st.textContent = '❌ 圖片 OCR 查注音需要先填入免費 Gemini API Key（純輸入文字則完全免金鑰離線可用）。';
      }
      return;
    }
    try {
      if (st) { st.className = 'status'; st.textContent = '🔍 正在辨識圖片中的全部中文字（支援長文不截斷）...'; }
      const b64 = await resizeImageToJpegBase64(file, 2048);
      const model = (window.state && window.state.model) ? window.state.model : 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [{
          parts: [
            {
              text: '請精準辨識圖片中的所有中文字（包含罕見字、古字、人名、醫學名詞與長段文字），只輸出辨識出的原始文字，不要加任何說明、注音或標記；若有多行請保留換行。'
            },
            { inline_data: { mime_type: 'image/jpeg', data: b64 } }
          ]
        }],
        generationConfig: { temperature: 0.0, maxOutputTokens: 4096 }
      };
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        const errTxt = await resp.text();
        throw new Error(`Gemini API ${resp.status}: ${errTxt.slice(0, 140)}`);
      }
      const data = await resp.json();
      const extracted = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!extracted) throw new Error('圖片中未偵測到文字');
      const inp = document.getElementById('zhuyinInput');
      if (inp) inp.value = extracted;
      await window.runWebZhuyinLookup();
    } catch (err) {
      if (st) { st.className = 'status err'; st.textContent = '❌ 圖片辨識失敗：' + err.message; }
    }
  };

  // 全頁支援於查注音分頁直接 Ctrl+V / Cmd+V 貼上截圖
  document.addEventListener('paste', (e) => {
    const sec = document.getElementById('tab-zhuyin');
    if (!sec || !sec.classList.contains('active')) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          window.handleZhuyinImageFile(file);
          return;
        }
      }
    }
  });

  // ---------- 5. 50 診醫療編碼歷史（ICD-10／健保碼）檢視與一鍵複製 ----------
  window.setWebMedCodeHistory = function setWebMedCodeHistory(list) {
    if (!Array.isArray(list)) return;
    const trimmed = list.slice(0, 50);
    try {
      localStorage.setItem(MED_HIST_KEY, JSON.stringify(trimmed));
    } catch (_) {}
    window.renderWebMedHistory();
  };

  function loadWebMedCodeHistory() {
    try {
      const raw = localStorage.getItem(MED_HIST_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  window.toggleWebIcdNoDot = function toggleWebIcdNoDot(checked) {
    localStorage.setItem(NO_DOT_KEY, checked ? '1' : '0');
    window.renderWebMedHistory();
  };

  window.renderWebMedHistory = function renderWebMedHistory() {
    const box = document.getElementById('medHistoryList');
    const cntEl = document.getElementById('medHistCount');
    const chkNoDot = document.getElementById('chkWebIcdNoDot');
    if (!box) return;
    const noDot = localStorage.getItem(NO_DOT_KEY) === '1';
    if (chkNoDot) chkNoDot.checked = noDot;

    const q = (document.getElementById('medSearchInput')?.value || '').trim().toLowerCase();
    const all = loadWebMedCodeHistory();
    if (cntEl) cntEl.textContent = `${all.length} 診`;

    const filtered = !q ? all : all.filter(item => {
      const hay = JSON.stringify(item).toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      box.innerHTML = all.length
        ? '<div class="hint">找不到符合關鍵字的醫療編碼紀錄。</div>'
        : '<div class="hint">尚無醫療編碼紀錄。請登入 Google 帳號並按「🔄 同步雲端最新 50 診」，即可檢視你在 Windows／Android 累積的 ICD-10 與健保碼歷史。</div>';
      return;
    }

    box.innerHTML = filtered.map((s) => {
      const ts = escapeHtml(s.timestamp || s.time || '');
      const summary = escapeHtml(s.summary || s.raw_text || s.text || '');
      const icdList = Array.isArray(s.icd10) ? s.icd10 : (Array.isArray(s.icd_codes) ? s.icd_codes : []);
      const nhiList = Array.isArray(s.nhi) ? s.nhi : (Array.isArray(s.nhi_codes) ? s.nhi_codes : []);

      const icdHtml = icdList.map(c => {
        const rawCode = String(c.code || c || '');
        const copyCode = noDot ? rawCode.replace(/\./g, '') : rawCode;
        const name = c.name || c.zh_name || c.title || '';
        return `<button class="med-pill med-icd" onclick="copyTextQuick('${escapeHtml(copyCode)}')" title="點此複製 ${escapeHtml(copyCode)}"><strong>${escapeHtml(copyCode)}</strong> ${escapeHtml(name)}</button>`;
      }).join('');

      const nhiHtml = nhiList.map(c => {
        const rawCode = String(c.code || c || '');
        const name = c.name || c.zh_name || c.title || '';
        return `<button class="med-pill med-nhi" onclick="copyTextQuick('${escapeHtml(rawCode)}')" title="點此複製 ${escapeHtml(rawCode)}"><strong>${escapeHtml(rawCode)}</strong> ${escapeHtml(name)}</button>`;
      }).join('');

      return `
        <div class="hist-item med-card">
          <div class="hist-meta">
            <span>🩺 ${ts || '診次紀錄'}</span>
            <span>ICD-10：${icdList.length} 筆 ｜ 健保碼：${nhiList.length} 筆</span>
          </div>
          ${summary ? `<div style="font-size:13px;margin:4px 0 8px;color:var(--text);">${summary.slice(0, 220)}</div>` : ''}
          ${icdHtml ? `<div class="med-pill-row">${icdHtml}</div>` : ''}
          ${nhiHtml ? `<div class="med-pill-row" style="margin-top:5px;">${nhiHtml}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  // 初始化 UI 模式與醫療編碼歷史
  document.addEventListener('DOMContentLoaded', () => {
    window.applyWebUiMode(getWebUiMode());
    window.renderWebMedHistory();
  });
})();
