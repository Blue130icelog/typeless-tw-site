/* Typeless TW Web v3.0.0 — 96,840 字離線查注音（＋漢語拼音＋22,777 碼嘸蝦米＋截圖 OCR Header Auth）、離線高頻醫療碼秒搜、50 診醫療編碼歷史與安全事件委派 */
(function () {
  'use strict';

  const MED_HIST_KEY = 'ttw_med_code_history_v1';
  const LEGACY_MED_HIST_KEY = 'ttw_web_med_code_history';
  const UI_MODE_KEY = 'ttw_web_ui_mode';
  const NO_DOT_KEY = 'ttw_web_icd_nodot';

  let cnsMap = null, cnsPromise = null, boshiamyRevMap = null, boshiamyPromise = null;
  let lastZhuyinPlain = '', lastZhuyinAnnotated = '';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ---------- 1. 精簡模式 vs 進階／醫療專業模式 ----------
  function getWebUiMode() { return localStorage.getItem(UI_MODE_KEY) === 'simple' ? 'simple' : 'advanced'; }
  window.applyWebUiMode = function applyWebUiMode(mode) {
    const eff = mode === 'simple' ? 'simple' : 'advanced';
    localStorage.setItem(UI_MODE_KEY, eff);
    const btn = document.getElementById('hdrUiModeBtn');
    if (btn) btn.textContent = eff === 'simple' ? '精簡模式' : '進階／醫療';
    const medTabBtn = document.getElementById('tabBtnMed');
    if (medTabBtn) medTabBtn.style.display = eff === 'advanced' ? '' : 'none';
    const medMobBtn = document.getElementById('mobToolMedBtn');
    if (medMobBtn) medMobBtn.style.display = eff === 'advanced' ? '' : 'none';
    const medSec = document.getElementById('tab-med');
    if (eff !== 'advanced' && medSec?.classList.contains('active') && typeof switchTab === 'function') switchTab('voice');
  };
  window.toggleWebUiMode = function toggleWebUiMode() {
    const next = getWebUiMode() === 'simple' ? 'advanced' : 'simple';
    window.applyWebUiMode(next);
    if (typeof showToast === 'function') showToast(next === 'simple' ? '已切換為精簡模式' : '已切換為進階／醫療專業模式');
  };

  // ---------- 2. 延遲載入 CNS11643 96,840 字注音與嘸蝦米字根 ----------
  async function ensureCnsLoaded(silent = false) {
    if (cnsMap) return cnsMap;
    if (!cnsPromise) {
      cnsPromise = (async () => {
        const st = silent ? null : document.getElementById('zhuyinStatus');
        if (st) st.textContent = '首次開啟，正在載入 96,840 字 CNS11643 標準注音庫...';
        const resp = await fetch('./data/cns_zhuyin_tw.tsv?v=300');
        if (!resp.ok) throw new Error('無法載入 CNS11643 字庫 (HTTP ' + resp.status + ')');
        const map = new Map();
        const lines = (await resp.text()).split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i], tab = line.indexOf('\t');
          if (tab <= 0) continue;
          const ch = line.slice(0, tab).trim(), vals = line.slice(tab + 1).trim();
          if (ch && vals) map.set(ch, vals.split(/\s+/).filter(Boolean));
        }
        cnsMap = map;
        if (st) { st.className = 'status ok'; st.textContent = `已載入 ${map.size.toLocaleString()} 字 CNS11643 標準注音庫（離線可用 · 支援截圖 Ctrl+V）。`; }
        return map;
      })().catch(err => { cnsPromise = null; throw err; });
    }
    return cnsPromise;
  }
  async function ensureBoshiamyLoaded() {
    if (boshiamyRevMap) return boshiamyRevMap;
    if (!boshiamyPromise) {
      boshiamyPromise = (async () => {
        const resp = await fetch('./data/boshiamy_table.tsv?v=300');
        if (!resp.ok) throw new Error('無法載入嘸蝦米字根表 (HTTP ' + resp.status + ')');
        const rev = new Map();
        const lines = (await resp.text()).split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i], tab = line.indexOf('\t');
          if (tab <= 0) continue;
          const code = line.slice(0, tab).trim().toUpperCase(), chars = line.slice(tab + 1).trim().split(/\s+/);
          if (!code) continue;
          for (const ch of chars) {
            if (!ch) continue;
            let arr = rev.get(ch); if (!arr) { arr = []; rev.set(ch, arr); }
            if (arr.length < 3 && !arr.includes(code)) arr.push(code);
          }
        }
        for (const [, arr] of rev) arr.sort((a, b) => a.length - b.length || a.localeCompare(b));
        boshiamyRevMap = rev;
        return rev;
      })().catch(err => { boshiamyPromise = null; throw err; });
    }
    return boshiamyPromise;
  }

  // ---------- 3. 注音 → 漢語拼音 ----------
  const INIT_PY = { 'ㄅ':'b','ㄆ':'p','ㄇ':'m','ㄈ':'f','ㄉ':'d','ㄊ':'t','ㄋ':'n','ㄌ':'l','ㄍ':'g','ㄎ':'k','ㄏ':'h','ㄐ':'j','ㄑ':'q','ㄒ':'x','ㄓ':'zh','ㄔ':'ch','ㄕ':'sh','ㄖ':'r','ㄗ':'z','ㄘ':'c','ㄙ':'s' };
  const FINAL_PY = { 'ㄚ':'a','ㄛ':'o','ㄜ':'e','ㄝ':'ê','ㄞ':'ai','ㄟ':'ei','ㄠ':'ao','ㄡ':'ou','ㄢ':'an','ㄣ':'en','ㄤ':'ang','ㄥ':'eng','ㄦ':'er','ㄧ':'i','ㄧㄚ':'ia','ㄧㄛ':'io','ㄧㄝ':'ie','ㄧㄞ':'iai','ㄧㄠ':'iao','ㄧㄡ':'iu','ㄧㄢ':'ian','ㄧㄣ':'in','ㄧㄤ':'iang','ㄧㄥ':'ing','ㄨ':'u','ㄨㄚ':'ua','ㄨㄛ':'uo','ㄨㄞ':'uai','ㄨㄟ':'ui','ㄨㄢ':'uan','ㄨㄣ':'un','ㄨㄤ':'uang','ㄨㄥ':'ong','ㄩ':'ü','ㄩㄝ':'üe','ㄩㄢ':'üan','ㄩㄣ':'ün','ㄩㄥ':'iong' };
  const STANDALONE_PY = { 'ㄧ':'yi','ㄧㄚ':'ya','ㄧㄛ':'yo','ㄧㄝ':'ye','ㄧㄞ':'yai','ㄧㄠ':'yao','ㄧㄡ':'you','ㄧㄢ':'yan','ㄧㄣ':'yin','ㄧㄤ':'yang','ㄧㄥ':'ying','ㄨ':'wu','ㄨㄚ':'wa','ㄨㄛ':'wo','ㄨㄞ':'wai','ㄨㄟ':'wei','ㄨㄢ':'wan','ㄨㄣ':'wen','ㄨㄤ':'wang','ㄨㄥ':'weng','ㄩ':'yu','ㄩㄝ':'yue','ㄩㄢ':'yuan','ㄩㄣ':'yun','ㄩㄥ':'yong' };
  const TONE_MARKS = { a:['ā','á','ǎ','à'], o:['ō','ó','ǒ','ò'], e:['ē','é','ě','è'], i:['ī','í','ǐ','ì'], u:['ū','ú','ǔ','ù'], ü:['ǖ','ǘ','ǚ','ǜ'] };
  function applyTone(syl, tone) {
    if (!syl || tone === 5) return syl;
    const idx = tone - 1; if (idx < 0 || idx > 3) return syl;
    for (const v of ['a', 'o', 'e']) { const p = syl.indexOf(v); if (p >= 0) return syl.slice(0, p) + TONE_MARKS[v][idx] + syl.slice(p + 1); }
    const iu = syl.indexOf('iu'); if (iu >= 0) return syl.slice(0, iu + 1) + TONE_MARKS.u[idx] + syl.slice(iu + 2);
    const ui = syl.indexOf('ui'); if (ui >= 0) return syl.slice(0, ui + 1) + TONE_MARKS.i[idx] + syl.slice(ui + 2);
    for (let i = syl.length - 1; i >= 0; i--) { const ch = syl[i]; if (TONE_MARKS[ch]) return syl.slice(0, i) + TONE_MARKS[ch][idx] + syl.slice(i + 1); }
    return syl;
  }
  function zhuyinToPinyin(zy) {
    let s = String(zy || '').trim(), tone = 1;
    if (s.startsWith('˙') || s.endsWith('˙')) { tone = 5; s = s.replace(/˙/g, ''); }
    else if (s.endsWith('ˊ')) { tone = 2; s = s.slice(0, -1); }
    else if (s.endsWith('ˇ')) { tone = 3; s = s.slice(0, -1); }
    else if (s.endsWith('ˋ')) { tone = 4; s = s.slice(0, -1); }
    if (!s) return '';
    let ini = '', fin = s;
    if (INIT_PY[s[0]]) { ini = INIT_PY[s[0]]; fin = s.slice(1); }
    let raw = !ini ? (STANDALONE_PY[fin] || FINAL_PY[fin] || fin) : (!fin ? ini + 'i' : ini + (((ini === 'j' || ini === 'q' || ini === 'x') && (FINAL_PY[fin] || fin).startsWith('ü')) ? 'u' + (FINAL_PY[fin] || fin).slice(1) : (FINAL_PY[fin] || fin)));
    return applyTone(raw, tone);
  }
  const isCjk = (cp) => (cp >= 0x3400 && cp <= 0x4DBF) || (cp >= 0x4E00 && cp <= 0x9FFF) || (cp >= 0xF900 && cp <= 0xFAFF) || (cp >= 0x20000 && cp <= 0x323AF);

  window.ensureWebCnsZhuyinLoaded = () => ensureCnsLoaded(true);
  window.getWebCnsZhuyinMap = () => cnsMap;
  window.onZhuyinTabOpened = () => ensureCnsLoaded(false).then((map) => {
    const st = document.getElementById('zhuyinStatus');
    if (st && map) { st.className = 'status ok'; st.textContent = `已載入 ${map.size.toLocaleString()} 字 CNS11643 標準注音庫（離線可用 · 支援截圖 Ctrl+V）。`; }
  }).catch(err => {
    const st = document.getElementById('zhuyinStatus'); if (st) { st.className = 'status err'; st.textContent = err.message; }
  });
  window.runWebZhuyinLookup = async function runWebZhuyinLookup() {
    const inp = document.getElementById('zhuyinInput'), outBox = document.getElementById('zhuyinResultGrid'), st = document.getElementById('zhuyinStatus');
    if (!inp || !outBox) return;
    const text = inp.value || '';
    if (!text.trim()) {
      outBox.innerHTML = '<div class="hint">請輸入中文／罕見字，或按 Ctrl+V 貼上截圖／拖曳圖片至此。</div>';
      lastZhuyinPlain = ''; lastZhuyinAnnotated = ''; return;
    }
    try {
      const map = await ensureCnsLoaded();
      const showPy = Boolean(document.getElementById('chkZhuyinPinyin')?.checked);
      const showBosh = Boolean(document.getElementById('chkZhuyinBoshiamy')?.checked);
      const bMap = showBosh ? await ensureBoshiamyLoaded() : null;
      const htmlParts = [], annotated = []; let cjkCnt = 0;
      for (const ch of Array.from(text)) {
        if (ch === '\n') { htmlParts.push('<div class="zy-break"></div>'); annotated.push('\n'); continue; }
        if (!isCjk(ch.codePointAt(0))) { if (ch.trim()) htmlParts.push(`<span class="zy-punct">${escapeHtml(ch)}</span>`); annotated.push(ch); continue; }
        cjkCnt++;
        const rd = map.get(ch) || [], main = rd[0] || '—', alt = rd.slice(1, 3);
        const py = showPy && rd.length ? zhuyinToPinyin(rd[0]) : '';
        const bosh = (showBosh && bMap) ? (bMap.get(ch) || []).slice(0, 2).join(' / ') : '';
        annotated.push(rd.length ? `${ch}(${rd.join('/')})` : ch);
        const copyVal = `${ch}（${rd.join('／') || ''}）`;
        htmlParts.push(`<div class="zy-tile" data-copy-text="${escapeHtml(copyVal)}" title="點此複製"><div class="zy-char">${escapeHtml(ch)}</div><div class="zy-bopo">${escapeHtml(main)}</div>${alt.length ? `<div class="zy-alt">${escapeHtml(alt.join('・'))}</div>` : ''}${py ? `<div class="zy-py">${escapeHtml(py)}</div>` : ''}${bosh ? `<div class="zy-bosh">蝦 ${escapeHtml(bosh)}</div>` : ''}</div>`);
      }
      outBox.innerHTML = htmlParts.join('');
      lastZhuyinPlain = text.trim(); lastZhuyinAnnotated = annotated.join('');
      if (st) { st.className = 'status ok'; st.textContent = `已完成標注（共 ${cjkCnt} 字 · CNS11643 離線 96,840 字庫）`; }
    } catch (err) { if (st) { st.className = 'status err'; st.textContent = '查注音失敗：' + err.message; } }
  };

  window.copyTextQuick = async function copyTextQuick(txt, btnEl) {
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      if (typeof recordWebClipboard === 'function') recordWebClipboard(txt);
      if (btnEl && typeof flashCopyButton === 'function') flashCopyButton(btnEl);
      if (typeof showToast === 'function') showToast('已複製：' + String(txt).slice(0, 24), 'success');
    } catch {
      if (typeof showToast === 'function') showToast('瀏覽器攔截剪貼簿，請手動複製', 'warn');
    }
  };
  window.copyZhuyinPlain = () => lastZhuyinPlain && window.copyTextQuick(lastZhuyinPlain);
  window.copyZhuyinAnnotated = () => lastZhuyinAnnotated && window.copyTextQuick(lastZhuyinAnnotated);

  // ---------- 4. 圖片 OCR（改用 x-goog-api-key Header，零網址列外洩） ----------
  function resizeImgB64(file, maxSide = 2048) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (Math.max(w, h) > maxSide) { const s = maxSide / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          const out = c.toDataURL('image/jpeg', 0.9).split(',')[1];
          URL.revokeObjectURL(url); resolve(out);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('圖片讀取失敗')); };
      img.src = url;
    });
  }
  window.handleZhuyinImageFile = async function handleZhuyinImageFile(file) {
    if (!file) return;
    const st = document.getElementById('zhuyinStatus');
    const apiKey = (window.state?.apiKey || '').trim();
    if (!apiKey) { if (st) { st.className = 'status err'; st.textContent = '圖片 OCR 需要填入免費 Gemini API Key（純文字查注音完全離線可用）。'; } return; }
    try {
      if (st) { st.className = 'status'; st.textContent = '正在辨識圖片中的全部中文字...'; }
      const b64 = await resizeImgB64(file, 2048);
      const track = (typeof WebModelCatalog !== 'undefined' && WebModelCatalog.getSpecialTrackModels)
        ? WebModelCatalog.getSpecialTrackModels('gemini_vision_ocr')
        : [];
      const curSafe = (window.state?.model && window.state.model.includes('gemini') && !/^gemini-transcribe/i.test(window.state.model))
        ? [window.state.model] : [];
      const candidates = Array.from(new Set([...track, ...curSafe, 'gemini-flash-latest']));
      let data = null, lastErr = '';
      for (const model of candidates) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: '請精準辨識圖片中的所有中文字，只輸出原始文字並保留換行。' }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
            generationConfig: { temperature: 0.0, maxOutputTokens: 4096 },
          }),
        });
        if (resp.ok) { data = await resp.json(); break; }
        lastErr = `Gemini API ${resp.status}`;
        if (resp.status !== 404 && resp.status !== 400) break;
      }
      if (!data) throw new Error(lastErr || '圖片 OCR 模型無法回應');
      const extracted = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!extracted) throw new Error('圖片中未偵測到文字');
      const inp = document.getElementById('zhuyinInput'); if (inp) inp.value = extracted;
      await window.runWebZhuyinLookup();
    } catch (err) { if (st) { st.className = 'status err'; st.textContent = '圖片辨識失敗：' + err.message; } }
  };
  document.addEventListener('paste', (e) => {
    if (!document.getElementById('tab-zhuyin')?.classList.contains('active')) return;
    for (const it of (e.clipboardData?.items || [])) {
      if (it.type?.startsWith('image/')) { const f = it.getAsFile(); if (f) { e.preventDefault(); window.handleZhuyinImageFile(f); return; } }
    }
  });

  // ---------- 5. 離線高頻醫療碼秒搜 + 50 診醫療編碼歷史 ----------
  function loadMedHistory() {
    try {
      const a = JSON.parse(localStorage.getItem(MED_HIST_KEY) || '[]');
      const leg = JSON.parse(localStorage.getItem(LEGACY_MED_HIST_KEY) || '[]');
      const merged = [...(Array.isArray(a) ? a : []), ...(Array.isArray(leg) ? leg : [])];
      if (Array.isArray(leg) && leg.length) { localStorage.setItem(MED_HIST_KEY, JSON.stringify(merged.slice(0, 50))); localStorage.removeItem(LEGACY_MED_HIST_KEY); }
      return merged;
    } catch { return []; }
  }
  window.setWebMedCodeHistory = function (list) {
    if (!Array.isArray(list)) return;
    try { localStorage.setItem(MED_HIST_KEY, JSON.stringify(list.slice(0, 50))); } catch {}
    window.renderWebMedHistory();
  };
  window.toggleWebIcdNoDot = function (checked) {
    localStorage.setItem(NO_DOT_KEY, checked ? '1' : '0');
    window.renderWebMedHistory();
    if (typeof renderMedFavorites === 'function') renderMedFavorites();
    renderOfflineMedQuickHits();
  };
  let _medSearchTimer = 0;
  window.onMedTabOpened = function onMedTabOpened() {
    window.renderWebMedHistory();
    if (typeof renderMedFavorites === 'function') renderMedFavorites();
    const st = document.getElementById('medIndexBadge');
    if (typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.ensureFullMedIndexLoaded) {
      if (st) st.textContent = '載入完整 78,839 筆官方詞表與防核刪規則中...';
      WebMedFullIndex.ensureFullMedIndexLoaded().then((info) => {
        if (st) {
          const ed = (typeof WebEvergreenRuntime !== 'undefined' && WebEvergreenRuntime.getMedicalEditionLabel) ? WebEvergreenRuntime.getMedicalEditionLabel() : 'ICD-10-CM 2023.1';
          st.textContent = info.loaded
            ? `離線完整庫已就緒（${(info.icdCount + info.nhiCount).toLocaleString()} 筆 · 防核刪規則 ${(info.excludes1Count + info.pairedCount).toLocaleString()} 條 · ${ed}）`
            : `高頻離線索引就緒（${ed}）`;
        }
        window.renderOfflineMedQuickHits();
      }).catch(() => {});
    }
  };
  function _renderOfflineHitsNow() {
    const box = document.getElementById('medOfflineQuickBox');
    const inp = document.getElementById('medPredictInput');
    if (!box || !inp) return;
    const rawVal = inp.value || '';
    const hits = (typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.searchFullMedCodes)
      ? WebMedFullIndex.searchFullMedCodes(rawVal, 14)
      : (typeof searchOfflineMedCodes === 'function' ? searchOfflineMedCodes(rawVal, 10) : []);
    const typedIcds = rawVal.toUpperCase().match(/\b[A-TV-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?\b/g) || [];
    const auditHtml = (typedIcds.length && typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.auditClinicalMedCodes)
      ? WebMedFullIndex.renderMedAuditHtml(WebMedFullIndex.auditClinicalMedCodes(typedIcds), escapeHtml)
      : '';
    if (!hits.length && !auditHtml) { box.innerHTML = ''; box.style.display = 'none'; return; }
    const noDot = localStorage.getItem(NO_DOT_KEY) === '1';
    const fullLoaded = typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.getFullMedIndexStats?.().loaded;
    box.style.display = 'block';
    box.innerHTML = (hits.length
      ? `<div class="vocab-group-hdr">${fullLoaded ? '離線 78,839 筆完整比對（點擊複製／＋收藏）' : '離線高頻快速匹配（點擊複製／＋收藏）'}</div><div class="med-pill-row">` +
        hits.map(x => {
          const code = (x.type === 'icd' && noDot) ? x.code.replace(/\./g, '') : x.code;
          const pts = x.points ? ` · ${x.points}點` : '';
          return `<span class="med-pill ${x.type === 'nhi' ? 'med-nhi' : 'med-icd'}" data-copy-text="${escapeHtml(code)}"><b>${escapeHtml(code)}</b> ${escapeHtml(x.name)}${escapeHtml(pts)}<button class="chip-x" type="button" data-med-fav-type="${escapeHtml(x.type)}" data-med-code="${escapeHtml(x.code)}" data-med-name="${escapeHtml(x.name)}" title="加入常用">＋</button></span>`;
        }).join('') + '</div>'
      : '') + auditHtml;
  }
  window.renderOfflineMedQuickHits = function renderOfflineMedQuickHits() {
    clearTimeout(_medSearchTimer);
    const fullLoaded = typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.getFullMedIndexStats?.().loaded;
    if (!fullLoaded) { _renderOfflineHitsNow(); return; }
    _medSearchTimer = setTimeout(_renderOfflineHitsNow, 80);
  };
  window.renderWebMedHistory = function renderWebMedHistory() {
    const box = document.getElementById('medHistoryList'), cntEl = document.getElementById('medHistCount'), chk = document.getElementById('chkWebIcdNoDot');
    if (!box) return;
    const noDot = localStorage.getItem(NO_DOT_KEY) === '1'; if (chk) chk.checked = noDot;
    const q = (document.getElementById('medSearchInput')?.value || '').trim().toLowerCase();
    const all = loadMedHistory(); if (cntEl) cntEl.textContent = `${all.length} 診`;
    const filtered = !q ? all : all.filter(it => JSON.stringify(it).toLowerCase().includes(q));
    if (!filtered.length) {
      box.innerHTML = all.length ? '<div class="hint">找不到符合關鍵字的醫療編碼紀錄。</div>' : '<div class="hint">尚無醫療編碼紀錄。登入 Google 同步即可檢視 Windows／Android 50 診歷史。</div>';
      return;
    }
    box.innerHTML = filtered.map((s) => {
      const icdList = Array.isArray(s.icd10) ? s.icd10 : (Array.isArray(s.icd_codes) ? s.icd_codes : []);
      const nhiList = Array.isArray(s.nhi) ? s.nhi : (Array.isArray(s.nhi_codes) ? s.nhi_codes : []);
      const icdHtml = icdList.map(c => { const rc = String(c.code || c || ''), cc = noDot ? rc.replace(/\./g, '') : rc; return `<button type="button" class="med-pill med-icd" data-copy-text="${escapeHtml(cc)}"><strong>${escapeHtml(cc)}</strong> ${escapeHtml(c.name || c.zh_name || '')}</button>`; }).join('');
      const nhiHtml = nhiList.map(c => { const rc = String(c.code || c || ''); return `<button type="button" class="med-pill med-nhi" data-copy-text="${escapeHtml(rc)}"><strong>${escapeHtml(rc)}</strong> ${escapeHtml(c.name || c.zh_name || '')}</button>`; }).join('');
      return `<div class="hist-item med-card"><div class="hist-meta"><span>${escapeHtml(s.timestamp || s.time || '診次紀錄')}</span><span>ICD-10：${icdList.length} ｜ 健保碼：${nhiList.length}</span></div>${s.summary ? `<div style="font-size:13px;margin:4px 0 8px;">${escapeHtml(String(s.summary).slice(0, 220))}</div>` : ''}${icdHtml ? `<div class="med-pill-row">${icdHtml}</div>` : ''}${nhiHtml ? `<div class="med-pill-row" style="margin-top:5px;">${nhiHtml}</div>` : ''}</div>`;
    }).join('');
  };

  // ---------- 6. 統一安全事件委派（零單引號內聯拼接） ----------
  document.addEventListener('click', (e) => {
    const favBtn = e.target.closest('[data-med-fav-type]');
    if (favBtn) {
      e.stopPropagation();
      if (typeof addMedFavorite === 'function') addMedFavorite(favBtn.dataset.medFavType, favBtn.dataset.medCode, favBtn.dataset.medName);
      return;
    }
    const copyNode = e.target.closest('[data-copy-text]');
    if (copyNode) {
      window.copyTextQuick(copyNode.dataset.copyText || '', copyNode.tagName === 'BUTTON' ? copyNode : null);
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    window.applyWebUiMode(getWebUiMode());
    window.renderWebMedHistory();
    document.getElementById('medPredictInput')?.addEventListener('input', renderOfflineMedQuickHits);
  });
})();
