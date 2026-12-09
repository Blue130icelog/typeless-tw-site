// Typeless TW Web v2.38.0 — Modular Flagship Pro Features
// 1. Vocab Search / Category Filter / Batch Import / AI Recommend / Dedupe / Rename Category
// 2. Snippet Edit + Dynamic Variable Chips
// 3. Voice Quick-bar 6-Tone & 25-Lang Popovers
// 4. Spotlight Ctrl+K Global Search (History + Snippets + Vocab)
// 5. Clipboard History (Pin / Search / Undo / Incognito-aware)
// 6. History Multi-select Merge & Star-only Filter
// 7. Live Medical ICD-10 & NHI Predictor + Favorites
// 8. Local Rolling Snapshots (5x) & System Health Check

(function () {
  const CLIP_KEY = 'ttw_web_clip_history_v1';
  const SNAP_KEY = 'ttw_web_snapshots_v1';
  const MED_FAV_KEY = 'ttw_web_med_favs_v1';
  const SYNC_LIMIT_KEY = 'ttw_sync_hist_limit';

  // ---------- 1. Vocab Enhanced Filtering, Batch Import, AI Recommend, Dedupe, Rename ----------
  window._vocabActiveCat = '';
  window.setVocabCatFilter = function (cat) {
    window._vocabActiveCat = cat || '';
    renderVocabAndSnippets();
  };

  const _origRenderVocab = window.renderVocabAndSnippets;
  window.renderVocabAndSnippets = function () {
    const q = (document.getElementById('vocabSearchInput')?.value || '').trim().toLowerCase();
    const catFilter = window._vocabActiveCat || '';
    const vl = document.getElementById('vocabList');
    const filterBar = document.getElementById('vocabCatFilterBar');

    // Collect categories
    const cats = new Map();
    (state.vocab || []).forEach((v) => {
      const c = String(v.category || '').trim() || '未分類';
      cats.set(c, (cats.get(c) || 0) + 1);
    });
    if (filterBar) {
      if (!state.vocab.length) {
        filterBar.innerHTML = '';
      } else {
        const pills = [`<button class="filter-pill ${!catFilter ? 'active' : ''}" onclick="setVocabCatFilter('')">全部 · ${state.vocab.length}</button>`];
        cats.forEach((cnt, c) => {
          pills.push(`<button class="filter-pill ${catFilter === c ? 'active' : ''}" onclick="setVocabCatFilter('${esc(c).replace(/'/g, "\\'")}')">${esc(c)} · ${cnt}</button>`);
        });
        filterBar.innerHTML = pills.join('');
      }
    }

    if (!state.vocab.length) {
      vl.innerHTML = '<span class="hint">尚無自訂詞庫，可於上方新增、批次貼上或點「AI 智慧推薦」。</span>';
    } else {
      const groups = new Map();
      state.vocab.forEach((v, i) => {
        const cat = String(v.category || '').trim() || '未分類';
        if (catFilter && cat !== catFilter) return;
        if (q && !(v.term || '').toLowerCase().includes(q) && !(v.aliases || '').toLowerCase().includes(q) && !cat.toLowerCase().includes(q)) return;
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push({ v, i });
      });
      vl.innerHTML = groups.size ? Array.from(groups.entries()).map(([cat, items]) =>
        `<div class="vocab-group"><div class="vocab-group-hdr">${esc(cat)} · ${items.length}</div><div class="pill-list">${items.map(({ v, i }) =>
          `<span class="chip clickable" onclick="editVocabItem(${i})" title="點擊帶入上方編輯">${esc(v.term)}<button class="chip-x" type="button" onclick="event.stopPropagation();deleteVocabItem(${i})" aria-label="刪除">×</button></span>`
        ).join('')}</div></div>`
      ).join('') : '<span class="hint">找不到符合條件的詞彙。</span>';
    }

    const sl = document.getElementById('snippetList');
    sl.innerHTML = state.snippets.length ? state.snippets.map((s, i) =>
      `<div class="snippet-card"><div class="snippet-body" style="cursor:pointer;" onclick="editSnippetItem(${i})" title="點擊帶入上方編輯"><div class="snippet-trigger">${esc(s.trigger)}</div><div class="snippet-preview">${esc(s.content)}</div></div><div class="snippet-actions"><button class="btn btn-sm btn-outline" type="button" onclick="copySnippetContent(${i})">複製</button><button class="chip-x" type="button" onclick="deleteSnippetItem(${i})" aria-label="刪除">×</button></div></div>`
    ).join('') : '<span class="hint">尚無常用片語。</span>';

    const qb = document.getElementById('quickSnippetsBar');
    if (qb) {
      qb.innerHTML = state.snippets.slice(0, 8).map((s, i) =>
        `<button class="btn btn-sm btn-outline" onclick="insertSnippet(${i})">${esc(s.trigger)}</button>`
      ).join('');
    }
    if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
  };

  window.editSnippetItem = function (i) {
    const s = state.snippets[i];
    if (!s) return;
    document.getElementById('snTrigger').value = s.trigger || '';
    document.getElementById('snContent').value = s.content || '';
    document.getElementById('snTrigger').focus();
    window._editingSnippetIdx = i;
    showToast(`已帶入片語「${s.trigger}」，修改後按新增即可更新`);
  };

  const _origAddSnippet = window.addSnippetItem;
  window.addSnippetItem = function () {
    const tr = document.getElementById('snTrigger'), ct = document.getElementById('snContent');
    const trigger = (tr.value || '').trim(), content = (ct.value || '').trim();
    if (!trigger || !content) return showToast('請輸入觸發詞與展開內容');
    const existIdx = state.snippets.findIndex(s => s.trigger === trigger);
    if (existIdx >= 0) {
      state.snippets[existIdx].content = content;
      state.snippets[existIdx].updated_at = Date.now();
    } else if (typeof window._editingSnippetIdx === 'number' && state.snippets[window._editingSnippetIdx]) {
      state.snippets[window._editingSnippetIdx] = { trigger, content, updated_at: Date.now() };
    } else {
      state.snippets.unshift({ trigger, content, updated_at: Date.now() });
    }
    window._editingSnippetIdx = null;
    tr.value = ''; ct.value = '';
    saveState(); renderVocabAndSnippets(); showToast('已儲存常用片語');
  };

  window.insertSnippetVar = function (token) {
    const inp = document.getElementById('snContent');
    if (!inp) return;
    const st = inp.selectionStart ?? inp.value.length;
    const en = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, st) + token + inp.value.slice(en);
    inp.focus();
    inp.setSelectionRange(st + token.length, st + token.length);
  };

  window.deduplicateVocab = function () {
    const map = new Map();
    let merged = 0;
    for (const v of state.vocab) {
      const key = String(v.term || '').trim().toLowerCase();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, { ...v });
      } else {
        merged++;
        const ex = map.get(key);
        const aSet = new Set([...(ex.aliases || '').split(/[,，、]/), ...(v.aliases || '').split(/[,，、]/)].map(s => s.trim()).filter(Boolean));
        ex.aliases = Array.from(aSet).join('、');
        if (!ex.category && v.category) ex.category = v.category;
      }
    }
    if (!merged) return showToast('目前詞庫沒有重複項目');
    state.vocab = Array.from(map.values());
    saveState(); renderVocabAndSnippets();
    showToast(`已合併 ${merged} 筆重複詞彙`);
  };

  window.renameVocabCategory = function () {
    const cats = Array.from(new Set(state.vocab.map(v => String(v.category || '').trim() || '未分類')));
    if (!cats.length) return showToast('目前沒有可修改的分類');
    const oldCat = prompt(`請輸入要修改的既有分類名稱：\n（現有分類：${cats.join('、')}）`, window._vocabActiveCat || cats[0]);
    if (oldCat === null) return;
    const newCat = prompt(`將「${oldCat}」更名為：`, oldCat);
    if (newCat === null) return;
    const target = newCat.trim();
    let count = 0;
    state.vocab.forEach(v => {
      const cur = String(v.category || '').trim() || '未分類';
      if (cur === oldCat.trim()) { v.category = target; count++; }
    });
    if (!count) return showToast(`找不到分類「${oldCat}」`);
    window._vocabActiveCat = '';
    saveState(); renderVocabAndSnippets();
    showToast(`已更新 ${count} 筆詞彙分類`);
  };

  window.openBatchVocabModal = function () {
    document.getElementById('batchVocabText').value = '';
    document.getElementById('batchVocabCat').value = window._vocabActiveCat && window._vocabActiveCat !== '未分類' ? window._vocabActiveCat : '';
    document.getElementById('batchVocabModal').classList.add('show');
  };
  window.closeBatchVocabModal = function () { document.getElementById('batchVocabModal')?.classList.remove('show'); };
  window.applyBatchVocab = function () {
    const raw = (document.getElementById('batchVocabText').value || '').trim();
    const cat = (document.getElementById('batchVocabCat').value || '').trim();
    if (!raw) return showToast('請先貼上詞彙清單');
    const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    let added = 0;
    for (const ln of lines) {
      const eq = ln.indexOf('=');
      if (eq > 0) {
        const term = ln.slice(0, eq).trim();
        const aliases = ln.slice(eq + 1).trim();
        if (term) { upsertVocab(term, aliases, cat); added++; }
      } else {
        upsertVocab(ln, '', cat); added++;
      }
    }
    closeBatchVocabModal();
    showToast(`已批次加入 ${added} 筆詞彙`);
  };

  window.openAiVocabRecommend = async function () {
    if (!state.apiKey) return showToast('請先在「同步／設定」填入 Gemini API Key');
    const modal = document.getElementById('aiVocabModal');
    const box = document.getElementById('aiVocabList');
    const st = document.getElementById('aiVocabStatus');
    modal.classList.add('show');
    box.innerHTML = '';
    st.textContent = 'AI 正在分析近期歷史紀錄，挑選容易誤認的專有名詞...';
    const sample = (state.history || []).slice(0, 30).map(h => h.output_text || '').join('\n').slice(0, 3500);
    if (!sample.trim()) {
      st.textContent = '目前尚無歷史紀錄可供分析，請先語音輸入幾段內容再試。';
      return;
    }
    try {
      const existing = new Set((state.vocab || []).map(v => (v.term || '').toLowerCase()));
      const sys = '你是台灣繁體中文語音辨識詞庫專家。請從使用者近期口述紀錄中，挑選 6~12 個最容易被語音辨識誤認的專有名詞（人名、診所/公司名、醫學/專業術語、英文縮寫），嚴格只回傳 JSON 陣列：[{"term":"正確詞","aliases":"常見同音誤認","category":"分類"}]。不要回傳任何其他文字。';
      const raw = await callGeminiStream([{ text: sample }], sys, () => {});
      const s = raw.indexOf('['), e = raw.lastIndexOf(']');
      const arr = JSON.parse(s >= 0 && e > s ? raw.slice(s, e + 1) : raw);
      const fresh = (Array.isArray(arr) ? arr : []).filter(x => x && x.term && !existing.has(String(x.term).toLowerCase()));
      if (!fresh.length) {
        st.textContent = '近期紀錄中的專有名詞都已在詞庫內了。';
        return;
      }
      st.textContent = `推薦 ${fresh.length} 個專有名詞，勾選後點擊「加入所選」：`;
      window._aiVocabCandidates = fresh;
      box.innerHTML = fresh.map((item, idx) =>
        `<label class="clip-card" style="cursor:pointer;"><input type="checkbox" class="ai-vocab-cb" data-idx="${idx}" checked style="width:16px;height:16px;margin:0;"><div style="flex:1;"><div style="font-size:13.5px;font-weight:600;color:var(--text);">${esc(item.term)} <span class="ver-pill">${esc(item.category || '推薦')}</span></div>${item.aliases ? `<div class="hint" style="margin:2px 0 0;">常見誤認：${esc(item.aliases)}</div>` : ''}</div></label>`
      ).join('');
    } catch (err) {
      st.textContent = 'AI 推薦失敗：' + (err.message || err);
    }
  };
  window.closeAiVocabModal = function () { document.getElementById('aiVocabModal')?.classList.remove('show'); };
  window.acceptAiVocabSelected = function () {
    const cbs = document.querySelectorAll('.ai-vocab-cb:checked');
    const arr = window._aiVocabCandidates || [];
    let cnt = 0;
    cbs.forEach(cb => {
      const it = arr[Number(cb.dataset.idx)];
      if (it && it.term) { upsertVocab(it.term, it.aliases || '', it.category || ''); cnt++; }
    });
    closeAiVocabModal();
    showToast(cnt ? `已加入 ${cnt} 筆 AI 推薦詞彙` : '未勾選任何詞彙');
  };

  // ---------- 2. Voice Quick-bar (對齊 Windows／Android 邏輯：翻譯模式 5 鈕 / 一般模式 3 鈕 + 雙語順序) ----------
  const POLISH_PROMPTS = {
    verbatim: '逐字稿：忠實保留原話每一字詞，僅補上正確台灣繁體中文標點與專有名詞校正，不刪減不改寫。',
    light: '輕度修正：去除明顯口吃、贅詞與錯別字，保留原本口語語序與自然風格。',
    medium: '中度整理：使句子更通順精練、結構清楚，保留所有關鍵事實與專有名詞。',
    heavy: '重度重寫：深度潤飾文句與邏輯結構，呈現高度專業流暢的台灣繁體中文書面品質。',
  };
  window._getBilingualOrder = function () {
    return localStorage.getItem('ttw_bilingual_order') === 'target_first' ? 'target_first' : 'zh_first';
  };
  window.syncVoiceQuickBarMode = function () {
    const mode = document.getElementById('voiceMode')?.value || 'dictate';
    const isTrans = (mode === 'translate');
    const bar = document.getElementById('voiceQuickBar');
    const btnReplay = document.getElementById('btnQuickReplay');
    const btnCoach = document.getElementById('btnQuickCoach');
    const wPolish = document.getElementById('wrapQuickPolish');
    const wTone = document.getElementById('wrapQuickTone');
    const wTrans = document.getElementById('wrapQuickTrans');
    if (btnReplay) btnReplay.style.display = isTrans ? '' : 'none';
    if (btnCoach) btnCoach.style.display = isTrans ? '' : 'none';
    if (bar && wPolish && wTone && wTrans && btnReplay && btnCoach) {
      // 翻譯模式順序：重播、跟讀、翻譯、改寫、語氣；一般模式順序：改寫、語氣、翻譯
      const anchor = bar.querySelector('.btn-primary');
      const ordered = isTrans
        ? [btnReplay, btnCoach, wTrans, wPolish, wTone]
        : [wPolish, wTone, wTrans, btnReplay, btnCoach];
      ordered.forEach(node => { if (anchor) bar.insertBefore(node, anchor); });
    }
  };
  const _vmSel = document.getElementById('voiceMode');
  if (_vmSel) _vmSel.addEventListener('change', window.syncVoiceQuickBarMode);
  window.syncVoiceQuickBarMode();

  function _renderQuickTransMenu(el) {
    const chkBi = document.getElementById('chkBilingual');
    const isBi = !!(chkBi && chkBi.checked);
    const order = window._getBilingualOrder();
    const biHeader = `
      <div style="padding:6px 8px;border-bottom:1px solid var(--border);margin-bottom:4px;display:flex;flex-wrap:wrap;gap:4px;" onclick="event.stopPropagation()">
        <button type="button" class="btn btn-sm ${isBi ? 'btn-primary' : 'btn-outline'}" style="padding:3px 8px;font-size:11.5px;" onclick="toggleQuickBilingual()">${isBi ? '✓ ' : ''}雙語翻譯</button>
        <button type="button" class="btn btn-sm ${isBi && order === 'zh_first' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 8px;font-size:11.5px;" onclick="setQuickBilingualOrder('zh_first')">中文在前</button>
        <button type="button" class="btn btn-sm ${isBi && order === 'target_first' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 8px;font-size:11.5px;" onclick="setQuickBilingualOrder('target_first')">外語在前</button>
      </div>`;
    el.innerHTML = biHeader + LANGUAGES.map(l =>
      `<button type="button" class="quick-pop-item" onclick="quickTranslateToLang('${l.id}')">${esc(l.label)}</button>`
    ).join('') + `<div style="padding:4px 6px;border-top:1px solid var(--border);margin-top:4px;"><button type="button" class="quick-pop-item" style="width:100%;font-weight:600;color:var(--primary);" onclick="quickTranslateCustom()">自訂任意語言...</button></div>`;
  }
  window.toggleQuickBilingual = function () {
    const chk = document.getElementById('chkBilingual');
    if (chk) chk.checked = !chk.checked;
    const curLang = document.getElementById('targetLang')?.value || 'en';
    window.quickTranslateToLang(curLang);
  };
  window.setQuickBilingualOrder = function (order) {
    const chk = document.getElementById('chkBilingual');
    if (chk) chk.checked = true;
    localStorage.setItem('ttw_bilingual_order', order);
    const curLang = document.getElementById('targetLang')?.value || 'en';
    window.quickTranslateToLang(curLang);
  };
  window.toggleQuickPop = function (id, ev) {
    if (ev) ev.stopPropagation();
    document.querySelectorAll('.quick-pop-menu').forEach(el => {
      if (el.id !== id) el.classList.remove('show');
    });
    const el = document.getElementById(id);
    if (!el) return;
    if (id === 'popQuickTrans') _renderQuickTransMenu(el);
    el.classList.toggle('show');
  };
  document.addEventListener('click', () => {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
  });
  window.quickRewritePolish = async function (levelId) {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const out = document.getElementById('voiceOutput');
    const txt = (out?.value || '').trim();
    if (!txt) return showToast('目前沒有可改寫的文字');
    if (!state.apiKey) return showToast('請先填入 Gemini API Key');
    const st = document.getElementById('voiceStatus');
    st.textContent = 'AI 正在改寫文字...';
    try {
      const desc = POLISH_PROMPTS[levelId] || POLISH_PROMPTS.medium;
      const sys = `你是台灣繁體中文文字潤飾專家。請依照以下改寫程度整理文字：${desc}。保留原意與專有名詞，只輸出改寫結果本身。${buildVocabPrompt()}`;
      const res = await callGeminiStream([{ text: txt }], sys, p => { out.value = p; });
      out.value = res;
      if (res) addHistory('rewrite', res);
      st.textContent = '已完成文字改寫。';
    } catch (e) { st.textContent = '改寫失敗：' + e.message; }
  };
  window.quickRewriteTone = async function (styleId) {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const out = document.getElementById('voiceOutput');
    const txt = (out?.value || '').trim();
    if (!txt) return showToast('目前沒有可改寫的文字');
    if (!state.apiKey) return showToast('請先填入 Gemini API Key');
    const st = document.getElementById('voiceStatus');
    st.textContent = 'AI 正在轉換語氣...';
    try {
      const desc = STYLE_MAP[styleId] || STYLE_MAP.natural;
      const sys = `你是台灣繁體中文文字潤飾專家。請將文字改寫為以下語氣：${desc}。保留原意與專有名詞，只輸出改寫結果本身。${buildVocabPrompt()}`;
      const res = await callGeminiStream([{ text: txt }], sys, p => { out.value = p; });
      out.value = res;
      if (res) addHistory('rewrite', res);
      st.textContent = '已完成語氣轉換。';
    } catch (e) { st.textContent = '改寫失敗：' + e.message; }
  };
  function _buildBilingualInstruction() {
    const chkBi = document.getElementById('chkBilingual');
    if (!chkBi || !chkBi.checked) return '';
    if (window._getBilingualOrder() === 'target_first') {
      return ' Bilingual Output (REQUIRED — Translation First, Traditional Chinese Second): Output the translation first, then a blank line, then the polished Traditional Chinese (Taiwan zh-TW) version. Do NOT add language labels.';
    }
    return ' Bilingual Output (REQUIRED — Traditional Chinese First, Translation Second): Output the polished Traditional Chinese (Taiwan zh-TW) version first, then a blank line, then the translation. Do NOT add language labels.';
  }
  window.quickTranslateToLang = async function (langId) {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const out = document.getElementById('voiceOutput');
    const txt = (out?.value || '').trim();
    if (!txt) return showToast('目前沒有可翻譯的文字');
    if (!state.apiKey) return showToast('請先填入 Gemini API Key');
    const targetSel = document.getElementById('targetLang');
    if (targetSel) targetSel.value = langId;
    const info = LANGUAGES.find(l => l.id === langId) || LANGUAGES[2];
    const st = document.getElementById('voiceStatus');
    st.textContent = `正在翻譯為 ${info.label}...`;
    try {
      const biRule = _buildBilingualInstruction();
      const sys = `You are a professional translator. Translate the user's text directly into ${info.prompt}.${biRule} Output ONLY the final text without explanations.${buildVocabPrompt()}`;
      const res = await callGeminiStream([{ text: txt }], sys, p => { out.value = p; });
      out.value = res;
      if (res) addHistory('translate:' + langId, res);
      // 翻譯完成後自動切換成翻譯模式 5 鈕（重播／跟讀／翻譯／改寫／語氣），與 Windows／Android 完全一致
      const vm = document.getElementById('voiceMode');
      if (vm && vm.value !== 'translate') {
        vm.value = 'translate';
        window.syncVoiceQuickBarMode();
      }
      st.textContent = `已完成翻譯（${info.label}）。`;
    } catch (e) { st.textContent = '翻譯失敗：' + e.message; }
  };
  window.quickTranslateCustom = async function () {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const custom = prompt('請輸入想翻譯的目標語言（如：法文、拉丁文、文言文、泰文）：');
    if (!custom || !custom.trim()) return;
    const out = document.getElementById('voiceOutput');
    const txt = (out?.value || '').trim();
    if (!txt) return showToast('目前沒有可翻譯的文字');
    if (!state.apiKey) return showToast('請先填入 Gemini API Key');
    const st = document.getElementById('voiceStatus');
    st.textContent = `正在翻譯為 ${custom.trim()}...`;
    try {
      const biRule = _buildBilingualInstruction();
      const sys = `You are a professional translator. Translate the user's text directly into ${custom.trim()}.${biRule} Output ONLY the final text without explanations.${buildVocabPrompt()}`;
      const res = await callGeminiStream([{ text: txt }], sys, p => { out.value = p; });
      out.value = res;
      if (res) addHistory('translate:custom', res);
      st.textContent = `已完成翻譯（${custom.trim()}）。`;
    } catch (e) { st.textContent = '翻譯失敗：' + e.message; }
  };

  // ---------- 3. Spotlight Ctrl+K / ⌘+K Global Search ----------
  window._spotItems = [];
  window._spotIdx = 0;
  window.openSpotlightSearch = function () {
    const m = document.getElementById('spotlightModal');
    const inp = document.getElementById('spotlightInput');
    if (!m || !inp) return;
    inp.value = '';
    m.classList.add('show');
    renderSpotlightResults();
    setTimeout(() => inp.focus(), 30);
  };
  window.closeSpotlightSearch = function () { document.getElementById('spotlightModal')?.classList.remove('show'); };
  window.renderSpotlightResults = function () {
    const q = (document.getElementById('spotlightInput')?.value || '').trim().toLowerCase();
    const list = [];
    (state.snippets || []).forEach(s => {
      if (!q || (s.trigger || '').toLowerCase().includes(q) || (s.content || '').toLowerCase().includes(q)) {
        list.push({ type: '片語', title: s.trigger, copy: expandSnippetVariables(s.content), sub: s.content });
      }
    });
    (state.vocab || []).forEach(v => {
      if (!q || (v.term || '').toLowerCase().includes(q) || (v.aliases || '').toLowerCase().includes(q)) {
        list.push({ type: '詞庫', title: v.term, copy: v.term, sub: v.category || v.aliases || '' });
      }
    });
    (state.history || []).slice(0, 60).forEach(h => {
      const t = h.output_text || '';
      if (!q || t.toLowerCase().includes(q)) {
        list.push({ type: '紀錄', title: t.slice(0, 68), copy: t, sub: h.created_at || '' });
      }
    });
    window._spotItems = list.slice(0, 24);
    window._spotIdx = 0;
    const box = document.getElementById('spotlightList');
    if (!box) return;
    box.innerHTML = window._spotItems.length ? window._spotItems.map((it, idx) =>
      `<button type="button" class="spotlight-item ${idx === 0 ? 'active' : ''}" onclick="pickSpotlightItem(${idx})"><div style="min-width:0;flex:1;"><div style="font-size:13.5px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.title)}</div>${it.sub ? `<div class="hint" style="margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.sub)}</div>` : ''}</div><span class="spotlight-badge">${esc(it.type)}</span></button>`
    ).join('') : '<p class="hint" style="padding:12px;text-align:center;">找不到相符的紀錄、片語或詞庫。</p>';
  };
  window.pickSpotlightItem = function (idx) {
    const it = window._spotItems[idx];
    if (!it) return;
    navigator.clipboard.writeText(it.copy).then(() => {
      recordWebClipboard(it.copy);
      showToast(`已複製${it.type}內容`);
    });
    closeSpotlightSearch();
  };
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSpotlightSearch();
    } else if (e.key === 'Escape') {
      closeSpotlightSearch();
    }
  });
  window.onSpotlightKeydown = function (e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      window._spotIdx = Math.min(window._spotItems.length - 1, window._spotIdx + 1);
      highlightSpot();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      window._spotIdx = Math.max(0, window._spotIdx - 1);
      highlightSpot();
    } else if (e.key === 'Enter' && window._spotItems.length) {
      e.preventDefault();
      pickSpotlightItem(window._spotIdx);
    }
  };
  function highlightSpot() {
    document.querySelectorAll('#spotlightList .spotlight-item').forEach((el, i) => {
      el.classList.toggle('active', i === window._spotIdx);
      if (i === window._spotIdx) el.scrollIntoView({ block: 'nearest' });
    });
  }

  // ---------- 4. Clipboard History (Pin / Search / Undo / Incognito-aware) ----------
  let _clipItems = [];
  let _clipUndoSnap = null;
  function loadClip() {
    try { _clipItems = JSON.parse(localStorage.getItem(CLIP_KEY) || '[]'); } catch { _clipItems = []; }
    if (!Array.isArray(_clipItems)) _clipItems = [];
  }
  function saveClip() {
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(_clipItems.slice(0, 80))); } catch {}
  }
  loadClip();

  window.recordWebClipboard = function (text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    if (document.getElementById('chkIncognito')?.checked) return;
    const existIdx = _clipItems.findIndex(c => c.text === clean);
    let pinned = false;
    if (existIdx >= 0) { pinned = !!_clipItems[existIdx].pinned; _clipItems.splice(existIdx, 1); }
    _clipItems.unshift({ text: clean, pinned, ts: new Date().toLocaleTimeString('zh-TW', { hour12: false }) });
    saveClip();
    renderWebClipboard();
  };

  // Hook copyEl so every copy automatically enters Clipboard History
  const _origCopyEl = window.copyEl;
  if (typeof _origCopyEl === 'function') {
    window.copyEl = function (elId) {
      const el = document.getElementById(elId);
      if (el && el.value) recordWebClipboard(el.value);
      return _origCopyEl(elId);
    };
  }

  window.renderWebClipboard = function () {
    const box = document.getElementById('clipHistoryList');
    if (!box) return;
    const q = (document.getElementById('clipSearchInput')?.value || '').trim().toLowerCase();
    const sorted = _clipItems.map((c, i) => ({ c, i }))
      .filter(({ c }) => !q || c.text.toLowerCase().includes(q))
      .sort((a, b) => Number(!!b.c.pinned) - Number(!!a.c.pinned));
    box.innerHTML = sorted.length ? sorted.map(({ c, i }) =>
      `<div class="clip-card"><div class="clip-text">${esc(c.text)}<div class="hint" style="margin-top:3px;">${c.pinned ? '已釘選 · ' : ''}${esc(c.ts || '')}</div></div><div class="snippet-actions"><button class="btn btn-sm btn-outline" onclick="copyClipItem(${i})">複製</button><button class="icon-btn ${c.pinned ? 'starred' : ''}" onclick="togglePinClip(${i})" title="釘選">${c.pinned ? SVG_STAR_FILLED : SVG_STAR_OUTLINE}</button><button class="icon-btn trash" onclick="deleteClipItem(${i})" title="刪除">${SVG_TRASH}</button></div></div>`
    ).join('') : '<p class="hint">尚無剪貼簿歷史（複製文字或點上方「貼上目前剪貼簿」即可記錄）。</p>';
  };
  window.copyClipItem = function (i) {
    const c = _clipItems[i]; if (!c) return;
    navigator.clipboard.writeText(c.text).then(() => showToast('已複製剪貼簿項目'));
  };
  window.togglePinClip = function (i) {
    if (!_clipItems[i]) return;
    _clipItems[i].pinned = !_clipItems[i].pinned;
    saveClip(); renderWebClipboard();
  };
  window.deleteClipItem = function (i) {
    _clipUndoSnap = _clipItems.slice();
    _clipItems.splice(i, 1);
    saveClip(); renderWebClipboard();
    showClipUndo('已刪除 1 筆剪貼簿紀錄');
  };
  window.clearUnpinnedClips = function () {
    const unpinnedCount = _clipItems.filter(c => !c.pinned).length;
    if (!unpinnedCount) return showToast('目前沒有未釘選的剪貼簿項目');
    _clipUndoSnap = _clipItems.slice();
    _clipItems = _clipItems.filter(c => c.pinned);
    saveClip(); renderWebClipboard();
    showClipUndo(`已清除 ${unpinnedCount} 筆未釘選紀錄`);
  };
  function showClipUndo(msg) {
    const b = document.getElementById('clipUndoBanner');
    const t = document.getElementById('clipUndoText');
    if (t) t.textContent = msg;
    if (b) b.classList.add('show');
  }
  window.undoClipAction = function () {
    if (!_clipUndoSnap) return;
    _clipItems = _clipUndoSnap.slice();
    _clipUndoSnap = null;
    document.getElementById('clipUndoBanner')?.classList.remove('show');
    saveClip(); renderWebClipboard(); showToast('已復原剪貼簿歷史');
  };
  window.dismissClipUndo = function () {
    _clipUndoSnap = null;
    document.getElementById('clipUndoBanner')?.classList.remove('show');
  };
  window.captureSystemClipboard = async function () {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt || !txt.trim()) return showToast('系統剪貼簿目前為空');
      recordWebClipboard(txt);
      showToast('已收錄系統剪貼簿文字');
    } catch {
      showToast('瀏覽器未授權讀取剪貼簿，請直接貼上文字');
    }
  };

  // ---------- 5. History Multi-Select Merge & Star-Only Filter ----------
  window._histStarOnly = false;
  window._histSelected = new Set();
  window.toggleHistStarFilter = function () {
    window._histStarOnly = !window._histStarOnly;
    const btn = document.getElementById('btnHistStarFilter');
    if (btn) btn.classList.toggle('active', window._histStarOnly);
    renderHistory();
  };
  window.toggleHistSelect = function (idx, checked) {
    if (checked) window._histSelected.add(idx); else window._histSelected.delete(idx);
    const btn = document.getElementById('btnHistMerge');
    if (btn) btn.textContent = window._histSelected.size ? `合併勾選（${window._histSelected.size}）` : '合併勾選';
  };
  const _origRenderHist = window.renderHistory;
  window.renderHistory = function () {
    const q = (document.getElementById('histSearch')?.value || '').trim().toLowerCase();
    const list = state.history.filter(h => {
      if (window._histStarOnly && !h.starred) return false;
      return !q || (h.output_text || '').toLowerCase().includes(q);
    });
    const totalChars = state.history.reduce((s, h) => s + (h.output_text || '').length, 0);
    document.getElementById('statCount').textContent = state.history.length;
    document.getElementById('statChars').textContent = totalChars.toLocaleString();
    document.getElementById('statSaved').textContent = `${Math.round(totalChars / 45)} 分`;
    if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
    const box = document.getElementById('historyList');
    box.innerHTML = list.length ? list.slice(0, 60).map((h) => {
      const idx = state.history.indexOf(h);
      const checked = window._histSelected.has(idx) ? 'checked' : '';
      const starCls = h.starred ? 'icon-btn starred' : 'icon-btn';
      const starIcon = h.starred ? SVG_STAR_FILLED : SVG_STAR_OUTLINE;
      return `<div class="hist-item"><div class="hist-meta"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="hist-select-cb" ${checked} onchange="toggleHistSelect(${idx}, this.checked)"><span>${esc(h.created_at)} · ${esc(h.mode)}</span></label><div class="hist-actions"><button class="btn btn-sm btn-outline" style="padding:3px 8px;" onclick="replayHistoryItem(${idx})">重播</button><button class="btn btn-sm btn-outline" style="padding:3px 8px;" onclick="openShadowFromHistory(${idx})">跟讀</button><button class="btn btn-sm btn-outline" style="padding:3px 8px;" onclick="openRewriteFromHistory(${idx})">再潤飾</button><button class="btn btn-sm btn-outline" style="padding:3px 8px;" onclick="addHistoryToVocab(${idx})">加詞庫</button><button class="btn btn-sm btn-outline" style="padding:3px 8px;" onclick="navigator.clipboard.writeText(state.history[${idx}].output_text).then(()=>{recordWebClipboard(state.history[${idx}].output_text);showToast('已複製');})">複製</button><button class="icon-btn trash" onclick="deleteHistoryItem(${idx})" title="刪除此筆紀錄" aria-label="刪除">${SVG_TRASH}</button><button class="${starCls}" onclick="toggleStarHistory(${idx})" title="星號收藏" aria-label="星號收藏">${starIcon}</button></div></div><div style="white-space:pre-wrap;font-size:13.5px;color:var(--text);">${esc(h.output_text)}</div></div>`;
    }).join('') : '<p class="hint">尚無符合條件的歷史紀錄。</p>';
  };
  window.mergeSelectedHistory = async function () {
    const idxs = Array.from(window._histSelected).filter(i => state.history[i]).sort((a, b) => b - a);
    if (idxs.length < 2) return showToast('請先勾選至少 2 筆紀錄再合併');
    const joined = idxs.map(i => state.history[i].output_text).join('\n\n');
    const useAi = state.apiKey && confirm(`已選取 ${idxs.length} 筆紀錄。\n\n按「確定」由 AI 潤飾整合成一篇順暢文章；\n按「取消」直接純文字拼接並複製。`);
    let finalTxt = joined;
    if (useAi) {
      showToast('AI 正在整合成完整文章...');
      try {
        const sys = '你是台灣繁體中文編輯。請將以下多段口述紀錄順暢整合成一篇結構清晰、連貫自然的完整繁體中文文章，保留所有重要資訊與專有名詞，只輸出最終文章。' + buildVocabPrompt();
        finalTxt = await callGeminiStream([{ text: joined }], sys, () => {});
      } catch (e) { showToast('AI 整合失敗，改以純拼接輸出：' + e.message); }
    }
    if (finalTxt) {
      addHistory('merge', finalTxt);
      navigator.clipboard.writeText(finalTxt).catch(() => {});
      recordWebClipboard(finalTxt);
      window._histSelected.clear();
      const btn = document.getElementById('btnHistMerge');
      if (btn) btn.textContent = '合併勾選';
      renderHistory();
      showToast('已合併完成、存入紀錄並複製到剪貼簿');
    }
  };

  // ---------- 6. Live Medical ICD-10 & NHI Predictor + Favorites ----------
  let _medFavs = [];
  function loadMedFavs() {
    try { _medFavs = JSON.parse(localStorage.getItem(MED_FAV_KEY) || '[]'); } catch { _medFavs = []; }
    if (!Array.isArray(_medFavs)) _medFavs = [];
  }
  function saveMedFavs() {
    try { localStorage.setItem(MED_FAV_KEY, JSON.stringify(_medFavs)); } catch {}
  }
  loadMedFavs();
  window.getWebMedFavorites = () => _medFavs;
  window.setWebMedFavorites = (arr) => { if (Array.isArray(arr)) { _medFavs = arr; saveMedFavs(); renderMedFavorites(); } };

  window.renderMedFavorites = function () {
    const box = document.getElementById('medFavList');
    if (!box) return;
    if (!_medFavs.length) {
      box.innerHTML = '<span class="hint">尚無常用診斷碼／健保碼，可在上方預測結果點擊「收藏」加入。</span>';
      return;
    }
    const noDot = localStorage.getItem('ttw_web_icd_nodot') === '1';
    box.innerHTML = _medFavs.map((f, i) => {
      const code = f.type === 'icd' && noDot ? String(f.code || '').replace(/\./g, '') : String(f.code || '');
      const cls = f.type === 'nhi' ? 'med-pill med-nhi' : 'med-pill med-icd';
      return `<span class="${cls}" style="display:inline-flex;align-items:center;gap:6px;" onclick="copyTextQuick('${esc(code).replace(/'/g, "\\'")}')"><b>${esc(code)}</b> ${esc(f.name || '')}<button class="chip-x" type="button" onclick="event.stopPropagation();removeMedFavorite(${i})">×</button></span>`;
    }).join('');
  };
  window.addMedFavorite = function (type, code, name) {
    if (_medFavs.some(f => f.code === code && f.type === type)) return showToast('已在常用清單中');
    _medFavs.unshift({ type, code, name });
    saveMedFavs(); renderMedFavorites(); showToast(`已收藏 ${code}`);
  };
  window.removeMedFavorite = function (i) {
    _medFavs.splice(i, 1); saveMedFavs(); renderMedFavorites();
  };

  window.runWebMedPredict = async function () {
    const inp = (document.getElementById('medPredictInput')?.value || '').trim();
    const outBox = document.getElementById('medPredictResult');
    const st = document.getElementById('medPredictStatus');
    if (!inp) return showToast('請先輸入或貼上病歷摘要／主訴');
    if (!state.apiKey) {
      st.textContent = '請先至「同步／設定」填入 Gemini API Key 以啟用即時編碼預測。';
      return;
    }
    st.textContent = 'AI 正在依據 2023 ICD-10-CM 與台灣健保署代碼進行預測...';
    outBox.innerHTML = '';
    try {
      const sys = '你是台灣資深臨床醫療編碼師，熟悉衛福部 2023 ICD-10-CM 診斷碼與健保署診療項目代碼（NHI code）。請根據使用者提供的病歷摘要或主訴，預測最相關的 3~5 個 ICD-10-CM 代碼與 2~5 個健保處置／檢驗代碼。嚴格只回傳 JSON：{"icd10":[{"code":"代碼","name":"繁中診斷名稱"}],"nhi":[{"code":"代碼","name":"繁中項目名稱"}]}。';
      const raw = await callGeminiStream([{ text: inp }], sys, () => {});
      const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
      const obj = JSON.parse(s >= 0 && e > s ? raw.slice(s, e + 1) : raw);
      const icds = Array.isArray(obj.icd10) ? obj.icd10 : [];
      const nhis = Array.isArray(obj.nhi) ? obj.nhi : [];
      const noDot = localStorage.getItem('ttw_web_icd_nodot') === '1';
      let html = '';
      if (icds.length) {
        html += '<div class="vocab-group-hdr" style="margin-top:6px;">ICD-10-CM 診斷碼（點擊複製・右鍵或＋收藏）</div><div class="med-pill-row">' +
          icds.map(x => {
            const c = noDot ? String(x.code || '').replace(/\./g, '') : String(x.code || '');
            return `<span class="med-pill med-icd" style="display:inline-flex;align-items:center;gap:6px;" onclick="copyTextQuick('${esc(c).replace(/'/g, "\\'")}')"><b>${esc(c)}</b> ${esc(x.name || '')}<button class="chip-x" type="button" title="加入常用" onclick="event.stopPropagation();addMedFavorite('icd','${esc(x.code || '').replace(/'/g, "\\'")}','${esc(x.name || '').replace(/'/g, "\\'")}')">＋</button></span>`;
          }).join('') + '</div>';
      }
      if (nhis.length) {
        html += '<div class="vocab-group-hdr" style="margin-top:10px;">健保代碼（點擊複製・＋收藏）</div><div class="med-pill-row">' +
          nhis.map(x =>
            `<span class="med-pill med-nhi" style="display:inline-flex;align-items:center;gap:6px;" onclick="copyTextQuick('${esc(x.code || '').replace(/'/g, "\\'")}')"><b>${esc(x.code || '')}</b> ${esc(x.name || '')}<button class="chip-x" type="button" title="加入常用" onclick="event.stopPropagation();addMedFavorite('nhi','${esc(x.code || '').replace(/'/g, "\\'")}','${esc(x.name || '').replace(/'/g, "\\'")}')">＋</button></span>`
          ).join('') + '</div>';
      }
      outBox.innerHTML = html || '<span class="hint">未能識別出明確代碼，請補充更完整的診斷描述。</span>';
      st.textContent = '預測完成（僅供臨床編碼輔助參考，請由醫師最終確認）。';
      // Save to 50-encounter med history
      if ((icds.length || nhis.length) && typeof setWebMedCodeHistory === 'function') {
        const cur = JSON.parse(localStorage.getItem('ttw_web_med_code_history') || '[]');
        cur.unshift({
          timestamp: new Date().toLocaleString('zh-TW', { hour12: false }),
          summary: inp.slice(0, 200),
          icd10: icds,
          nhi: nhis,
        });
        setWebMedCodeHistory(cur.slice(0, 50));
      }
    } catch (err) {
      st.textContent = '編碼預測失敗：' + (err.message || err);
    }
  };

  // ---------- 7. Local Rolling Snapshots (5x) & System Health Check & Sync Limit ----------
  function loadSnaps() {
    try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); } catch { return []; }
  }
  window.createLocalSnapshot = function (reason = '手動建立') {
    const snaps = loadSnaps();
    snaps.unshift({
      ts: new Date().toLocaleString('zh-TW', { hour12: false }),
      reason,
      vocabCount: (state.vocab || []).length,
      snippetCount: (state.snippets || []).length,
      data: {
        model: state.model, style: state.style, polishLevel: state.polishLevel,
        targetLang: state.targetLang, customInst: state.customInst,
        vocab: state.vocab, snippets: state.snippets,
      }
    });
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(snaps.slice(0, 5))); } catch {}
    renderLocalSnapshots();
  };
  window.renderLocalSnapshots = function () {
    const box = document.getElementById('localSnapList');
    if (!box) return;
    const snaps = loadSnaps();
    box.innerHTML = snaps.length ? snaps.map((s, i) =>
      `<div class="snap-row"><div><div style="font-size:13px;font-weight:600;color:var(--text);">${esc(s.ts)} · ${esc(s.reason)}</div><div class="hint" style="margin:0;">詞庫 ${s.vocabCount} 筆 · 片語 ${s.snippetCount} 筆</div></div><button class="btn btn-sm btn-outline" onclick="restoreLocalSnapshot(${i})">還原</button></div>`
    ).join('') : '<p class="hint">尚無本機快照（儲存設定時會自動建立，最多保留 5 份）。</p>';
  };
  window.restoreLocalSnapshot = function (i) {
    const snaps = loadSnaps();
    const s = snaps[i]; if (!s || !s.data) return;
    if (!confirm(`確定要還原「${s.ts}」的快照（詞庫 ${s.vocabCount} 筆、片語 ${s.snippetCount} 筆）嗎？`)) return;
    Object.assign(state, s.data);
    saveState(); syncUiFromState(); renderVocabAndSnippets();
    showToast('已從本機快照還原設定與詞庫');
  };

  // Auto-snapshot on saveSettings
  const _origSaveSettings = window.saveSettings;
  if (typeof _origSaveSettings === 'function') {
    window.saveSettings = function () {
      createLocalSnapshot('儲存設定前自動備份');
      return _origSaveSettings();
    };
  }

  window.runWebHealthCheck = async function () {
    const modal = document.getElementById('healthModal');
    const box = document.getElementById('healthList');
    modal.classList.add('show');
    const rows = [];
    const addRow = (ok, title, desc) => {
      const cls = ok === true ? 'health-ok' : (ok === 'warn' ? 'health-warn' : 'health-err');
      rows.push(`<div class="health-row"><div style="display:flex;align-items:center;gap:10px;"><span class="health-dot ${cls}"></span><div><div style="font-size:13.5px;font-weight:600;color:var(--text);">${esc(title)}</div><div class="hint" style="margin:0;">${esc(desc)}</div></div></div></div>`);
    };
    const keyOk = !!(state.apiKey && state.apiKey.startsWith('AIza'));
    addRow(keyOk ? true : 'warn', 'Gemini API Key', keyOk ? '格式正確（AIza...）' : '尚未設定或格式異常，建議至同步／設定填入');
    const micSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    addRow(micSupported, '瀏覽器麥克風錄音 API', micSupported ? '支援 MediaDevices 錄音' : '此環境不支援麥克風錄音（需 HTTPS）');
    const wsOk = typeof WebSocket === 'function';
    addRow(wsOk, 'Gemini Live 0.3s 即時串流', wsOk ? '支援 WebSocket 即時串流' : '瀏覽器不支援 WebSocket');
    const clipOk = !!(navigator.clipboard && navigator.clipboard.writeText);
    addRow(clipOk, '剪貼簿讀寫支援', clipOk ? '支援一鍵複製與剪貼簿歷史' : '此瀏覽器限制剪貼簿 API');
    addRow(!!state.googleToken ? true : 'warn', 'Google Drive 雲端同步', state.googleToken ? `已連線：${state.googleEmail}` : '尚未登入（可於同步分頁一鍵登入）');
    let usedKb = 0;
    try { for (const k in localStorage) { if (Object.prototype.hasOwnProperty.call(localStorage, k)) usedKb += (localStorage[k].length * 2) / 1024; } } catch {}
    addRow(usedKb < 4000 ? true : 'warn', '本機儲存空間', `已使用約 ${Math.round(usedKb)} KB（上限約 5,120 KB）`);
    box.innerHTML = rows.join('');
  };
  window.closeHealthModal = function () { document.getElementById('healthModal')?.classList.remove('show'); };

  window.onSyncLimitChanged = function (val) {
    localStorage.setItem(SYNC_LIMIT_KEY, String(val || '100'));
    showToast(`已設定每次同步上限：${val === '0' ? '全部' : val + ' 組'}`);
  };

  // Init on load
  (function initProModules() {
    const limSel = document.getElementById('syncHistoryLimitSelect');
    if (limSel) limSel.value = localStorage.getItem(SYNC_LIMIT_KEY) || '100';
    renderVocabAndSnippets();
    renderHistory();
    renderWebClipboard();
    renderMedFavorites();
    renderLocalSnapshots();
  })();
})();
