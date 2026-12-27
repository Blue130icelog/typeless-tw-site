// Typeless TW Web v3.0.0 — Modular Pro Features (Safe Event Delegation, Zero Native Dialogs, med_code_pinned Sync & Quick-bar)
(function () {
  'use strict';

  const CLIP_KEY = 'ttw_web_clip_history_v1';
  const SNAP_KEY = 'ttw_web_snapshots_v1';
  const MED_FAV_KEY = 'ttw_web_med_favs_v1';
  const MED_FAV_TOMB_KEY = 'ttw_web_med_fav_tombs_v1';
  const MED_HIST_KEY = 'ttw_med_code_history_v1';
  const SYNC_LIMIT_KEY = 'ttw_sync_hist_limit';

  // ---------- 1. Vocab Filter, Batch Import, AI Recommend, Dedupe, Rename ----------
  window._vocabActiveCat = '';
  window.setVocabCatFilter = function (cat) { window._vocabActiveCat = cat || ''; renderVocabAndSnippets(); };

  window.renderVocabAndSnippets = function () {
    const q = (document.getElementById('vocabSearchInput')?.value || '').trim().toLowerCase();
    const catFilter = window._vocabActiveCat || '';
    const vl = document.getElementById('vocabList'), filterBar = document.getElementById('vocabCatFilterBar');
    const cats = new Map();
    (state.vocab || []).forEach(v => { const c = String(v.category || '').trim() || '未分類'; cats.set(c, (cats.get(c) || 0) + 1); });
    if (filterBar) {
      if (!state.vocab.length) filterBar.innerHTML = '';
      else {
        const pills = [`<button type="button" class="filter-pill ${!catFilter ? 'active' : ''}" data-vocab-cat="">全部 · ${state.vocab.length}</button>`];
        cats.forEach((cnt, c) => pills.push(`<button type="button" class="filter-pill ${catFilter === c ? 'active' : ''}" data-vocab-cat="${esc(c)}">${esc(c)} · ${cnt}</button>`));
        filterBar.innerHTML = pills.join('');
      }
    }
    if (vl) {
      if (!state.vocab.length) vl.innerHTML = '<span class="hint">尚無自訂詞庫，可於上方新增、批次貼上或點「AI 智慧推薦」。</span>';
      else {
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
            `<span class="chip clickable" data-vocab-idx="${i}" title="點擊帶入上方編輯">${esc(v.term)}<button class="chip-x" type="button" data-vocab-del="${i}" aria-label="刪除">×</button></span>`
          ).join('')}</div></div>`
        ).join('') : '<span class="hint">找不到符合條件的詞彙。</span>';
      }
    }
    const sl = document.getElementById('snippetList');
    if (sl) {
      sl.innerHTML = state.snippets.length ? state.snippets.map((s, i) =>
        `<div class="snippet-card"><div class="snippet-body" style="cursor:pointer;" data-snippet-edit="${i}" title="點擊編輯"><div class="snippet-trigger">${esc(s.trigger)}</div><div class="snippet-preview">${esc(s.content)}</div></div><div class="snippet-actions"><button class="btn btn-sm btn-outline" type="button" data-snippet-copy="${i}">複製</button><button class="chip-x" type="button" data-snippet-del="${i}" aria-label="刪除">×</button></div></div>`
      ).join('') : '<span class="hint">尚無常用片語。</span>';
    }
    if (typeof renderGlossarySection === 'function') renderGlossarySection();
    if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
  };

  // ---------- 1b. Custom Translation Glossary UI ----------
  window._glossaryLangFilter = '';
  window._editingGlossaryKey = '';
  window._editingGlossaryAliases = '';
  const _glLangName = (id) => {
    const n = normalizeGlossaryLang(id);
    if (n === 'all') return '全語系';
    const hit = LANGUAGES.find(l => l.id === n || (n === 'taiwanese' && l.id === 'nan_tw'));
    return hit ? hit.label.replace(/[（(][^）)]*[）)]/g, '').trim() : n;
  };
  window.setGlossaryLangFilter = (langId) => { window._glossaryLangFilter = langId || ''; renderGlossarySection(); };
  window.renderGlossarySection = () => {
    if (!Array.isArray(state.translationGlossary)) state.translationGlossary = [];
    const list = state.translationGlossary;
    const q = (document.getElementById('glossarySearchInput')?.value || '').trim().toLowerCase();
    const lf = window._glossaryLangFilter || '';
    const bar = document.getElementById('glossaryLangFilterBar'), box = document.getElementById('glossaryList');
    if (bar) {
      if (!list.length) bar.innerHTML = '';
      else {
        const cnts = new Map();
        list.forEach(g => { const k = normalizeGlossaryLang(g.target_lang); cnts.set(k, (cnts.get(k) || 0) + 1); });
        const pills = [`<button type="button" class="filter-pill ${!lf ? 'active' : ''}" data-gl-lang="">全部 · ${list.length}</button>`];
        cnts.forEach((c, k) => pills.push(`<button type="button" class="filter-pill ${lf === k ? 'active' : ''}" data-gl-lang="${esc(k)}">${esc(_glLangName(k))} · ${c}</button>`));
        bar.innerHTML = pills.join('');
      }
    }
    if (box) {
      const hits = list.map((g, i) => ({ g, i })).filter(({ g }) =>
        (!lf || normalizeGlossaryLang(g.target_lang) === lf) &&
        (!q || (g.source || '').toLowerCase().includes(q) || (g.target || '').toLowerCase().includes(q) || (g.aliases || '').toLowerCase().includes(q))
      );
      box.innerHTML = hits.length ? hits.map(({ g, i }) =>
        `<div class="snippet-card"><div class="snippet-body" style="cursor:pointer;" data-gl-edit="${i}" title="點擊編輯"><div class="snippet-trigger">${esc(g.source)} → ${esc(g.target)}</div><div class="snippet-preview">${esc(_glLangName(g.target_lang))}${g.aliases ? ' · 別名：' + esc(g.aliases) : ''}</div></div><div class="snippet-actions"><button class="btn btn-sm btn-outline" type="button" data-gl-copy="${i}">複製</button><button class="chip-x" type="button" data-gl-del="${i}" aria-label="刪除">×</button></div></div>`
      ).join('') : `<span class="hint">${list.length ? '找不到符合條件的自訂翻譯。' : '尚無自訂翻譯，可於上方新增或點擊批次貼上。'}</span>`;
    }
  };
  window.addGlossaryItem = () => {
    const srcEl = document.getElementById('glSource'), tgtEl = document.getElementById('glTarget'), langEl = document.getElementById('glLangSelect');
    const source = (srcEl?.value || '').trim(), target = (tgtEl?.value || '').trim();
    const target_lang = normalizeGlossaryLang(langEl?.value || 'all');
    if (!source || !target) return showToast('請輸入原文詞彙與固定譯文', 'warn');
    if (!Array.isArray(state.translationGlossary)) state.translationGlossary = [];
    if (!state.translationGlossaryTombstones) state.translationGlossaryTombstones = {};
    const now = Date.now(), key = normalizeGlossaryKey(target_lang, source);
    if (window._editingGlossaryKey && window._editingGlossaryKey !== key) {
      state.translationGlossaryTombstones[window._editingGlossaryKey] = now;
      state.translationGlossary = state.translationGlossary.filter(g => normalizeGlossaryKey(g.target_lang, g.source) !== window._editingGlossaryKey);
    }
    delete state.translationGlossaryTombstones[key];
    const exIdx = state.translationGlossary.findIndex(g => normalizeGlossaryKey(g.target_lang, g.source) === key);
    if (exIdx >= 0) state.translationGlossary[exIdx] = { ...state.translationGlossary[exIdx], source, target, target_lang, updated_at: now };
    else state.translationGlossary.unshift({ source, target, target_lang, aliases: window._editingGlossaryAliases || '', updated_at: now });
    window._editingGlossaryKey = ''; window._editingGlossaryAliases = ''; srcEl.value = ''; tgtEl.value = '';
    saveState(); renderVocabAndSnippets(); showToast('已儲存自訂翻譯', 'success');
  };
  window.editGlossaryItem = (i) => {
    const g = (state.translationGlossary || [])[i]; if (!g) return;
    document.getElementById('glSource').value = g.source || '';
    document.getElementById('glTarget').value = g.target || '';
    const langSel = document.getElementById('glLangSelect');
    if (langSel) langSel.value = g.target_lang === 'taiwanese' ? 'nan_tw' : normalizeGlossaryLang(g.target_lang);
    window._editingGlossaryKey = normalizeGlossaryKey(g.target_lang, g.source);
    window._editingGlossaryAliases = String(g.aliases || '');
    document.getElementById('glSource').focus();
    showToast(`已帶入「${g.source}」，修改後按新增即可更新`);
  };
  window.deleteGlossaryItem = (i) => {
    const g = (state.translationGlossary || [])[i]; if (!g) return;
    const key = normalizeGlossaryKey(g.target_lang, g.source);
    if (key && key === window._editingGlossaryKey) { window._editingGlossaryKey = ''; window._editingGlossaryAliases = ''; }
    if (!state.translationGlossaryTombstones) state.translationGlossaryTombstones = {};
    if (key) state.translationGlossaryTombstones[key] = Date.now();
    state.translationGlossary.splice(i, 1); saveState(); renderVocabAndSnippets();
  };
  window.copyGlossaryTarget = (i) => {
    const g = (state.translationGlossary || [])[i]; if (!g) return;
    if (typeof recordWebClipboard === 'function') recordWebClipboard(g.target);
    navigator.clipboard.writeText(g.target).then(() => showToast('已複製固定譯文', 'success'));
  };
  window.openBatchGlossaryModal = () => {
    const ta = document.getElementById('batchGlossaryText'); if (ta) ta.value = '';
    const sel = document.getElementById('batchGlossaryLang'), cur = document.getElementById('glLangSelect')?.value || 'all';
    if (sel) sel.value = cur;
    document.getElementById('batchGlossaryModal')?.classList.add('show');
  };
  window.closeBatchGlossaryModal = () => document.getElementById('batchGlossaryModal')?.classList.remove('show');
  window.applyBatchGlossary = () => {
    const raw = (document.getElementById('batchGlossaryText')?.value || '').trim();
    const defLang = document.getElementById('batchGlossaryLang')?.value || 'all';
    const parsed = parseBulkGlossaryText(raw, defLang, Date.now());
    if (!parsed.length) return showToast('未辨識到有效的對照項目', 'warn');
    if (!Array.isArray(state.translationGlossary)) state.translationGlossary = [];
    if (!state.translationGlossaryTombstones) state.translationGlossaryTombstones = {};
    const map = new Map(state.translationGlossary.map(g => [normalizeGlossaryKey(g.target_lang, g.source), g]));
    parsed.forEach(g => { const k = normalizeGlossaryKey(g.target_lang, g.source); if (k) { map.set(k, g); delete state.translationGlossaryTombstones[k]; } });
    state.translationGlossary = Array.from(map.values());
    saveState(); renderVocabAndSnippets(); closeBatchGlossaryModal();
    showToast(`已批次加入 ${parsed.length} 筆自訂翻譯`, 'success');
  };

  window.editSnippetItem = function (i) {
    const s = state.snippets[i]; if (!s) return;
    document.getElementById('snTrigger').value = s.trigger || '';
    document.getElementById('snContent').value = s.content || '';
    document.getElementById('snTrigger').focus();
    window._editingSnippetIdx = i;
    showToast(`已帶入片語「${s.trigger}」，修改後按新增即可更新`);
  };
  window.addSnippetItem = function () {
    const tr = document.getElementById('snTrigger'), ct = document.getElementById('snContent');
    const trigger = (tr.value || '').trim(), content = (ct.value || '').trim();
    if (!trigger || !content) return showToast('請輸入觸發詞與展開內容', 'warn');
    if (!state.snippetTombstones) state.snippetTombstones = {};
    delete state.snippetTombstones[trigger.toLowerCase()];
    const existIdx = state.snippets.findIndex(s => s.trigger === trigger);
    if (existIdx >= 0) { state.snippets[existIdx].content = content; state.snippets[existIdx].updated_at = Date.now(); }
    else if (typeof window._editingSnippetIdx === 'number' && state.snippets[window._editingSnippetIdx]) state.snippets[window._editingSnippetIdx] = { trigger, content, updated_at: Date.now() };
    else state.snippets.unshift({ trigger, content, updated_at: Date.now() });
    window._editingSnippetIdx = null; tr.value = ''; ct.value = '';
    saveState(); renderVocabAndSnippets(); showToast('已儲存常用片語', 'success');
  };
  window.insertSnippetVar = function (token) {
    const inp = document.getElementById('snContent'); if (!inp) return;
    const st = inp.selectionStart ?? inp.value.length, en = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, st) + token + inp.value.slice(en);
    inp.focus(); inp.setSelectionRange(st + token.length, st + token.length);
  };
  window.deduplicateVocab = function () {
    const map = new Map(); let merged = 0;
    for (const v of state.vocab) {
      const key = String(v.term || '').trim().toLowerCase(); if (!key) continue;
      if (!map.has(key)) map.set(key, { ...v });
      else {
        merged++; const ex = map.get(key);
        const aSet = new Set([...(ex.aliases || '').split(/[,，、]/), ...(v.aliases || '').split(/[,，、]/)].map(s => s.trim()).filter(Boolean));
        ex.aliases = Array.from(aSet).join('、');
        if (!ex.category && v.category) ex.category = v.category;
      }
    }
    if (!merged) return showToast('目前詞庫沒有重複項目');
    state.vocab = Array.from(map.values()); saveState(); renderVocabAndSnippets();
    showToast(`已合併 ${merged} 筆重複詞彙`, 'success');
  };
  window.renameVocabCategory = async function () {
    const cats = Array.from(new Set(state.vocab.map(v => String(v.category || '').trim() || '未分類')));
    if (!cats.length) return showToast('目前沒有可修改的分類', 'warn');
    const oldCat = await TypelessWebModal.prompt('修改分類名稱', `現有分類：${cats.join('、')}\n請輸入要修改的既有分類：`, { defaultValue: window._vocabActiveCat || cats[0] });
    if (oldCat === null || !oldCat.trim()) return;
    const newCat = await TypelessWebModal.prompt('輸入新分類名稱', `將「${oldCat.trim()}」更名為：`, { defaultValue: oldCat.trim() });
    if (newCat === null) return;
    let count = 0;
    state.vocab.forEach(v => { if ((String(v.category || '').trim() || '未分類') === oldCat.trim()) { v.category = newCat.trim(); v.updated_at = Date.now(); count++; } });
    if (!count) return showToast(`找不到分類「${oldCat}」`, 'warn');
    window._vocabActiveCat = ''; saveState(); renderVocabAndSnippets();
    showToast(`已更新 ${count} 筆詞彙分類`, 'success');
  };
  window.openBatchVocabModal = () => {
    document.getElementById('batchVocabText').value = '';
    document.getElementById('batchVocabCat').value = window._vocabActiveCat && window._vocabActiveCat !== '未分類' ? window._vocabActiveCat : '';
    document.getElementById('batchVocabModal')?.classList.add('show');
  };
  window.closeBatchVocabModal = () => document.getElementById('batchVocabModal')?.classList.remove('show');
  window.applyBatchVocab = () => {
    const raw = (document.getElementById('batchVocabText')?.value || '').trim();
    const cat = (document.getElementById('batchVocabCat')?.value || '').trim();
    if (!raw) return showToast('請先貼上詞彙清單', 'warn');
    let added = 0;
    for (const ln of raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      const eq = ln.indexOf('=');
      if (eq > 0) { const t = ln.slice(0, eq).trim(); if (t) { upsertVocab(t, ln.slice(eq + 1).trim(), cat); added++; } }
      else { upsertVocab(ln, '', cat); added++; }
    }
    closeBatchVocabModal(); showToast(`已批次加入 ${added} 筆詞彙`, 'success');
  };
  const _hasAi = () => (typeof hasAnyConfiguredAiKey === 'function') ? hasAnyConfiguredAiKey() : Boolean(state.apiKey || state.groqKey);
  const _runText = (u, s, cb, opt) => (typeof callActiveTextStream === 'function') ? callActiveTextStream(u, s, cb, opt) : (state.apiKey ? callGeminiStream([{ text: u }], s, cb) : callGroqChatStream(u, s, cb));
  window.openAiVocabRecommend = async () => {
    if (!_hasAi()) return showToast('請先填入任一 AI API Key', 'warn');
    const modal = document.getElementById('aiVocabModal'), box = document.getElementById('aiVocabList'), st = document.getElementById('aiVocabStatus');
    modal?.classList.add('show'); box.innerHTML = ''; st.textContent = 'AI 正在分析近期歷史紀錄...';
    const sampleRaw = (state.history || []).slice(0, 30).map(h => h.output_text || '').join('\n').slice(0, 3500);
    if (!sampleRaw.trim()) { st.textContent = '尚無歷史紀錄可供分析。'; return; }
    const sample = (typeof applyClinicalPiiShield === 'function')
      ? applyClinicalPiiShield(sampleRaw, { force: true, silent: true }).text
      : ((typeof window.redactClinicalPii === 'function') ? window.redactClinicalPii(sampleRaw).text : sampleRaw);
    try {
      const existing = new Set((state.vocab || []).map(v => (v.term || '').toLowerCase()));
      const sys = '你是台灣繁體中文語音辨識詞庫專家。從近期紀錄挑選 6~12 個最容易誤認的專有名詞，嚴格回傳 JSON 陣列：[{"term":"正確詞","aliases":"誤認","category":"分類"}]。';
      const raw = await _runText(sample, sys, () => {});
      const s = raw.indexOf('['), e = raw.lastIndexOf(']');
      const fresh = JSON.parse(s >= 0 && e > s ? raw.slice(s, e + 1) : raw).filter(x => x?.term && !existing.has(String(x.term).toLowerCase()));
      if (!fresh.length) { st.textContent = '近期紀錄中的專有名詞都已在詞庫內。'; return; }
      window._aiVocabCandidates = fresh;
      st.textContent = `推薦 ${fresh.length} 個專有名詞，勾選後按「加入所選」：`;
      box.innerHTML = fresh.map((it, idx) => `<label class="clip-card" style="cursor:pointer;"><input type="checkbox" class="ai-vocab-cb" data-idx="${idx}" checked style="width:16px;height:16px;margin:0;"><div style="flex:1;"><div style="font-size:13.5px;font-weight:600;">${esc(it.term)} <span class="ver-pill">${esc(it.category || '推薦')}</span></div>${it.aliases ? `<div class="hint" style="margin:2px 0 0;">常見誤認：${esc(it.aliases)}</div>` : ''}</div></label>`).join('');
    } catch (err) { st.textContent = 'AI 推薦失敗：' + (err.message || err); }
  };
  window.closeAiVocabModal = () => document.getElementById('aiVocabModal')?.classList.remove('show');
  window.acceptAiVocabSelected = () => {
    const arr = window._aiVocabCandidates || []; let cnt = 0;
    document.querySelectorAll('.ai-vocab-cb:checked').forEach(cb => { const it = arr[Number(cb.dataset.idx)]; if (it?.term) { upsertVocab(it.term, it.aliases || '', it.category || ''); cnt++; } });
    closeAiVocabModal(); showToast(cnt ? `已加入 ${cnt} 筆 AI 推薦詞彙` : '未勾選任何詞彙');
  };

  // ---------- 2. Voice Quick-bar Popovers ----------
  const POLISH_PROMPTS = {
    verbatim: '逐字稿：忠實保留原話每一字詞，僅補標點與詞庫校正。',
    light: '輕度修正：去除口吃贅詞，保留原本口語語序。',
    medium: '中度整理：使句子通順精練，保留所有關鍵事實。',
    heavy: '重度重寫：深度潤飾文句與邏輯結構，呈現專業書面品質。',
  };
  window._getBilingualOrder = () => localStorage.getItem('ttw_bilingual_order') === 'target_first' ? 'target_first' : 'zh_first';
  window.syncVoiceQuickBarMode = () => {
    const isTrans = document.getElementById('voiceMode')?.value === 'translate';
    ['btnQuickReplay', 'btnQuickCoach'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = isTrans ? '' : 'none'; });
  };
  document.getElementById('voiceMode')?.addEventListener('change', window.syncVoiceQuickBarMode);
  window.syncVoiceQuickBarMode();

  function _renderQuickTransMenu(el) {
    const isBi = Boolean(document.getElementById('chkBilingual')?.checked), order = window._getBilingualOrder();
    el.innerHTML = `<div style="padding:6px 8px;border-bottom:1px solid var(--border);margin-bottom:4px;display:flex;flex-wrap:wrap;gap:4px;" data-stop-prop="1"><button type="button" class="btn btn-sm ${isBi ? 'btn-primary' : 'btn-outline'}" data-quick-act="toggle-bi">${isBi ? '✓ ' : ''}雙語</button><button type="button" class="btn btn-sm ${isBi && order === 'zh_first' ? 'btn-primary' : 'btn-outline'}" data-quick-act="order-zh">中文在前</button><button type="button" class="btn btn-sm ${isBi && order === 'target_first' ? 'btn-primary' : 'btn-outline'}" data-quick-act="order-tgt">外語在前</button></div>` +
      LANGUAGES.map(l => `<button type="button" class="quick-pop-item" data-quick-lang="${esc(l.id)}">${esc(l.label)}</button>`).join('') +
      `<div style="padding:4px 6px;border-top:1px solid var(--border);margin-top:4px;"><button type="button" class="quick-pop-item" style="width:100%;font-weight:600;color:var(--primary);" data-quick-act="custom-lang">自訂任意語言...</button></div>`;
  }
  window.toggleQuickPop = (id, ev) => {
    if (ev) ev.stopPropagation();
    document.querySelectorAll('.quick-pop-menu').forEach(el => { if (el.id !== id) el.classList.remove('show'); });
    const el = document.getElementById(id); if (!el) return;
    if (id === 'popQuickTrans') _renderQuickTransMenu(el);
    el.classList.toggle('show');
  };
  document.addEventListener('click', () => document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show')));

  async function _runQuickAi(sys, txt, modeTag, stDone, applyScript = true) {
    const out = document.getElementById('voiceOutput'), st = document.getElementById('voiceStatus');
    st.textContent = 'AI 處理中...';
    const wantS = applyScript && typeof getOutputChineseScript === 'function' && getOutputChineseScript() === 'simplified';
    if (wantS && typeof ensureOpenccTsLoaded === 'function') await ensureOpenccTsLoaded();
    const fmt = (s) => (wantS && typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(s) : s;
    const safeTxt = (typeof applyClinicalPiiShield === 'function') ? applyClinicalPiiShield(txt).text : txt;
    const resRaw = await _runText(safeTxt, sys, p => { out.value = fmt(p); });
    const res = fmt(resRaw);
    out.value = res;
    if (res) addHistory(modeTag, res);
    st.textContent = stDone;
  }
  window.quickRewritePolish = async (levelId) => {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) return showToast('目前沒有可改寫的文字', 'warn');
    if (!_hasAi()) return showToast('請先填入 API Key', 'warn');
    try { await _runQuickAi(`你是台灣繁體中文潤飾專家：${POLISH_PROMPTS[levelId] || POLISH_PROMPTS.medium}。只輸出結果。${buildVocabPrompt()}`, txt, 'rewrite', '已完成文字改寫。'); }
    catch (e) { document.getElementById('voiceStatus').textContent = '改寫失敗：' + e.message; }
  };
  window.quickRewriteTone = async (styleId) => {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) return showToast('目前沒有可改寫的文字', 'warn');
    if (!_hasAi()) return showToast('請先填入 API Key', 'warn');
    try { await _runQuickAi(`你是台灣繁體中文潤飾專家：${STYLE_MAP[styleId] || STYLE_MAP.natural}。只輸出結果。${buildVocabPrompt()}`, txt, 'rewrite', '已完成語氣轉換。'); }
    catch (e) { document.getElementById('voiceStatus').textContent = '改寫失敗：' + e.message; }
  };
  function _biRule() {
    if (!document.getElementById('chkBilingual')?.checked) return '';
    return window._getBilingualOrder() === 'target_first'
      ? ' Bilingual Output: translation first, blank line, then Traditional Chinese (Taiwan).'
      : ' Bilingual Output: Traditional Chinese (Taiwan) first, blank line, then translation.';
  }
  window.quickTranslateToLang = async (langId) => {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) return showToast('目前沒有可翻譯的文字', 'warn');
    if (!_hasAi()) return showToast('請先填入 API Key', 'warn');
    const info = LANGUAGES.find(l => l.id === langId) || LANGUAGES[2];
    const sel = document.getElementById('targetLang'); if (sel) sel.value = langId;
    try {
      await _runQuickAi(`Translate directly into ${info.prompt}.${_biRule()} Output ONLY the final text.${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt(langId) : ''}`, txt, 'translate:' + langId, `已完成翻譯（${info.label}）。`, false);
      const vm = document.getElementById('voiceMode'); if (vm && vm.value !== 'translate') { vm.value = 'translate'; window.syncVoiceQuickBarMode(); }
    } catch (e) { document.getElementById('voiceStatus').textContent = '翻譯失敗：' + e.message; }
  };
  window.quickTranslateCustom = async () => {
    document.querySelectorAll('.quick-pop-menu.show').forEach(el => el.classList.remove('show'));
    const custom = await TypelessWebModal.prompt('自訂目標語言', '請輸入想翻譯的語言（如：拉丁文、文言文、瑞典文）：', { placeholder: '輸入語言名稱' });
    if (!custom || !custom.trim()) return;
    const txt = (document.getElementById('voiceOutput')?.value || '').trim();
    if (!txt) return showToast('目前沒有可翻譯的文字', 'warn');
    try { await _runQuickAi(`Translate directly into ${custom.trim()}.${_biRule()} Output ONLY the final text.${buildVocabPrompt()}${typeof buildGlossaryPrompt === 'function' ? buildGlossaryPrompt('all') : ''}`, txt, 'translate:custom', `已完成翻譯（${custom.trim()}）。`, false); }
    catch (e) { document.getElementById('voiceStatus').textContent = '翻譯失敗：' + e.message; }
  };

  // ---------- 3. Spotlight Ctrl+K ----------
  window._spotItems = []; window._spotIdx = 0;
  window.openSpotlightSearch = () => {
    const m = document.getElementById('spotlightModal'), inp = document.getElementById('spotlightInput');
    if (!m || !inp) return; inp.value = ''; m.classList.add('show'); renderSpotlightResults(); setTimeout(() => inp.focus(), 30);
  };
  window.closeSpotlightSearch = () => document.getElementById('spotlightModal')?.classList.remove('show');
  window.renderSpotlightResults = () => {
    const q = (document.getElementById('spotlightInput')?.value || '').trim().toLowerCase(), list = [];
    (state.snippets || []).forEach(s => { if (!q || (s.trigger || '').toLowerCase().includes(q) || (s.content || '').toLowerCase().includes(q)) list.push({ type: '片語', title: s.trigger, copy: expandSnippetVariables(s.content), sub: s.content }); });
    (state.vocab || []).forEach(v => { if (!q || (v.term || '').toLowerCase().includes(q) || (v.aliases || '').toLowerCase().includes(q)) list.push({ type: '詞庫', title: v.term, copy: v.term, sub: v.category || v.aliases || '' }); });
    (state.translationGlossary || []).forEach(g => { if (!q || (g.source || '').toLowerCase().includes(q) || (g.target || '').toLowerCase().includes(q)) list.push({ type: '翻譯', title: `${g.source} → ${g.target}`, copy: g.target, sub: _glLangName(g.target_lang) }); });
    (state.history || []).slice(0, 60).forEach(h => { const t = h.output_text || ''; if (!q || t.toLowerCase().includes(q)) list.push({ type: '紀錄', title: t.slice(0, 68), copy: t, sub: h.created_at || '' }); });
    window._spotItems = list.slice(0, 24); window._spotIdx = 0;
    const box = document.getElementById('spotlightList'); if (!box) return;
    box.innerHTML = window._spotItems.length ? window._spotItems.map((it, idx) =>
      `<button type="button" class="spotlight-item ${idx === 0 ? 'active' : ''}" data-spot-idx="${idx}"><div style="min-width:0;flex:1;"><div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.title)}</div>${it.sub ? `<div class="hint" style="margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.sub)}</div>` : ''}</div><span class="spotlight-badge">${esc(it.type)}</span></button>`
    ).join('') : '<p class="hint" style="padding:12px;text-align:center;">找不到相符內容。</p>';
  };
  window.pickSpotlightItem = (idx) => {
    const it = window._spotItems[idx]; if (!it) return;
    navigator.clipboard.writeText(it.copy).then(() => { recordWebClipboard(it.copy); showToast(`已複製${it.type}內容`, 'success'); });
    closeSpotlightSearch();
  };
  window.onSpotlightKeydown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); window._spotIdx = Math.min(window._spotItems.length - 1, window._spotIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); window._spotIdx = Math.max(0, window._spotIdx - 1); }
    else if (e.key === 'Enter' && window._spotItems.length) { e.preventDefault(); pickSpotlightItem(window._spotIdx); return; }
    else return;
    document.querySelectorAll('#spotlightList .spotlight-item').forEach((el, i) => { el.classList.toggle('active', i === window._spotIdx); if (i === window._spotIdx) el.scrollIntoView({ block: 'nearest' }); });
  };
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSpotlightSearch(); }
    else if (e.key === 'Escape') closeSpotlightSearch();
  });

  // ---------- 4. Clipboard History (Unified History Card Format + Pinned Filter) ----------
  let _clipItems = [], _clipUndoSnap = null;
  window._clipPinOnly = false;
  try { _clipItems = JSON.parse(localStorage.getItem(CLIP_KEY) || '[]'); if (!Array.isArray(_clipItems)) _clipItems = []; } catch { _clipItems = []; }
  const saveClip = () => { try { localStorage.setItem(CLIP_KEY, JSON.stringify(_clipItems.slice(0, 80))); } catch {} };
  window.clearAllWebClipboard = () => { _clipItems = []; _clipUndoSnap = null; try { localStorage.removeItem(CLIP_KEY); } catch {} window.renderWebClipboard(); };
  window.toggleClipPinFilter = () => {
    window._clipPinOnly = !window._clipPinOnly;
    document.getElementById('btnClipPinFilter')?.classList.toggle('active', window._clipPinOnly);
    window.renderWebClipboard();
  };
  window.recordWebClipboard = (text) => {
    const clean = String(text || '').trim();
    if (!clean || document.getElementById('chkIncognito')?.checked) return;
    const ex = _clipItems.findIndex(c => c.text === clean);
    let pinned = false; if (ex >= 0) { pinned = Boolean(_clipItems[ex].pinned); _clipItems.splice(ex, 1); }
    _clipItems.unshift({ text: clean, pinned, ts: new Date().toLocaleString('zh-TW', { hour12: false }) });
    saveClip(); renderWebClipboard();
  };
  window.renderWebClipboard = () => {
    const box = document.getElementById('clipHistoryList'); if (!box) return;
    const cntEl = document.getElementById('clipTotalCount');
    if (cntEl) cntEl.textContent = `共 ${_clipItems.length} 筆`;
    const q = (document.getElementById('clipSearchInput')?.value || '').trim().toLowerCase();
    const sorted = _clipItems.map((c, i) => ({ c, i }))
      .filter(({ c }) => (!window._clipPinOnly || c.pinned) && (!q || c.text.toLowerCase().includes(q)))
      .sort((a, b) => Number(!!b.c.pinned) - Number(!!a.c.pinned));
    box.innerHTML = sorted.length ? sorted.map(({ c, i }) =>
      `<div class="hist-item"><div class="hist-meta"><span>${c.pinned ? '已收藏 · ' : ''}${esc(c.ts || '')} · ${c.text.length} 字</span><div class="hist-actions"><button type="button" class="btn btn-sm btn-outline" data-clip-act="copy" data-idx="${i}">複製</button><button type="button" class="btn btn-sm btn-outline" data-clip-act="relay" data-idx="${i}">傳送</button><button type="button" class="btn btn-sm btn-outline" data-clip-act="qr" data-idx="${i}">QR</button><button type="button" class="icon-btn trash" data-clip-act="del" data-idx="${i}" aria-label="刪除">${SVG_TRASH}</button><button type="button" class="icon-btn ${c.pinned ? 'starred' : ''}" data-clip-act="pin" data-idx="${i}" aria-label="收藏">${c.pinned ? SVG_STAR_FILLED : SVG_STAR_OUTLINE}</button></div></div><div class="hist-body">${esc(c.text)}</div></div>`
    ).join('') : '<p class="hint">尚無符合條件的剪貼簿歷史。</p>';
  };
  window.clearUnpinnedClips = () => {
    const cnt = _clipItems.filter(c => !c.pinned).length;
    if (!cnt) return showToast('沒有未釘選的項目');
    _clipUndoSnap = _clipItems.slice(); _clipItems = _clipItems.filter(c => c.pinned); saveClip(); renderWebClipboard();
    document.getElementById('clipUndoText').textContent = `已清除 ${cnt} 筆未釘選紀錄`;
    document.getElementById('clipUndoBanner')?.classList.add('show');
  };
  window.undoClipAction = () => { if (!_clipUndoSnap) return; _clipItems = _clipUndoSnap.slice(); _clipUndoSnap = null; document.getElementById('clipUndoBanner')?.classList.remove('show'); saveClip(); renderWebClipboard(); showToast('已復原剪貼簿歷史', 'success'); };
  window.dismissClipUndo = () => { _clipUndoSnap = null; document.getElementById('clipUndoBanner')?.classList.remove('show'); };
  window.captureSystemClipboard = async () => {
    try { const t = await navigator.clipboard.readText(); if (!t?.trim()) return showToast('系統剪貼簿目前為空'); recordWebClipboard(t); showToast('已收錄系統剪貼簿文字', 'success'); }
    catch { showToast('瀏覽器未授權讀取剪貼簿', 'warn'); }
  };

  // ---------- 5. History Multi-Select, Relay & QR ----------
  window._histStarOnly = false; window._histSelected = new Set();
  window.toggleHistStarFilter = () => {
    window._histStarOnly = !window._histStarOnly;
    document.getElementById('btnHistStarFilter')?.classList.toggle('active', window._histStarOnly);
    renderHistory();
  };
  window.renderHistory = () => {
    const q = (document.getElementById('histSearch')?.value || '').trim().toLowerCase();
    const list = (state.history || []).filter(h => (!window._histStarOnly || h.starred) && (!q || (h.output_text || '').toLowerCase().includes(q)));
    const totalChars = (state.history || []).reduce((s, h) => s + (h.output_text || '').length, 0);
    if (document.getElementById('statCount')) document.getElementById('statCount').textContent = state.history.length;
    if (document.getElementById('statChars')) document.getElementById('statChars').textContent = totalChars.toLocaleString();
    if (document.getElementById('statSaved')) document.getElementById('statSaved').textContent = `${Math.round(totalChars / 45)} 分`;
    if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
    const mBtn = document.getElementById('btnHistMerge');
    if (mBtn) mBtn.textContent = window._histSelected.size ? `合併勾選（${window._histSelected.size}）` : '合併勾選';
    const box = document.getElementById('historyList'); if (!box) return;
    box.innerHTML = list.length ? list.slice(0, 60).map((h) => {
      const idx = state.history.indexOf(h), checked = window._histSelected.has(idx) ? 'checked' : '';
      return `<div class="hist-item"><div class="hist-meta"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="hist-select-cb" data-hist-sel="${idx}" ${checked}><span>${esc(h.created_at)} · ${esc(h.mode)}</span></label><div class="hist-actions"><button type="button" class="btn btn-sm btn-outline" data-hist-act="replay" data-idx="${idx}">重播</button><button type="button" class="btn btn-sm btn-outline" data-hist-act="shadow" data-idx="${idx}">跟讀</button><button type="button" class="btn btn-sm btn-outline" data-hist-act="rewrite" data-idx="${idx}">潤飾</button><button type="button" class="btn btn-sm btn-outline" data-hist-act="relay" data-idx="${idx}">傳送</button><button type="button" class="btn btn-sm btn-outline" data-hist-act="qr" data-idx="${idx}">QR</button><button type="button" class="btn btn-sm btn-outline" data-hist-act="copy" data-idx="${idx}">複製</button><button type="button" class="icon-btn trash" data-hist-act="del" data-idx="${idx}" aria-label="刪除">${SVG_TRASH}</button><button type="button" class="icon-btn ${h.starred ? 'starred' : ''}" data-hist-act="star" data-idx="${idx}" aria-label="收藏">${h.starred ? SVG_STAR_FILLED : SVG_STAR_OUTLINE}</button></div></div><div style="white-space:pre-wrap;font-size:13.5px;">${esc(h.output_text)}</div></div>`;
    }).join('') : '<p class="hint">尚無符合條件的歷史紀錄。</p>';
  };
  window.mergeSelectedHistory = async () => {
    const idxs = Array.from(window._histSelected).filter(i => state.history[i]).sort((a, b) => b - a);
    if (idxs.length < 2) return showToast('請先勾選至少 2 筆紀錄再合併', 'warn');
    const joined = idxs.map(i => state.history[i].output_text).join('\n\n');
    const useAi = _hasAi() && await TypelessWebModal.confirm('合併歷史紀錄', `已選取 ${idxs.length} 筆紀錄。要由 AI 順暢整合成完整文章，還是純文字拼接？`, { confirmText: 'AI 潤飾整合', cancelText: '純文字拼接' });
    let finalTxt = joined;
    if (useAi) {
      showToast('AI 正在整合成完整文章...');
      try {
        const sys = '你是台灣繁體中文編輯，將多段紀錄順暢整合成結構清晰的繁體中文文章，只輸出最終文字。' + buildVocabPrompt();
        const safeJoined = (typeof applyClinicalPiiShield === 'function') ? applyClinicalPiiShield(joined).text : joined;
        const mergedRaw = await _runText(safeJoined, sys, () => {});
        finalTxt = (typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(mergedRaw) : mergedRaw;
      } catch (e) { showToast('AI 整合失敗，改以純拼接：' + e.message, 'warn'); }
    }
    if (finalTxt) {
      addHistory('merge', finalTxt); navigator.clipboard.writeText(finalTxt).catch(() => {}); recordWebClipboard(finalTxt);
      window._histSelected.clear(); renderHistory(); showToast('已合併完成並複製', 'success');
    }
  };

  // ---------- 6. Medical Favorites & Live Predictor (med_code_pinned + ttw_med_code_history_v1) ----------
  let _medFavs = [], _medFavTombs = {};
  try { _medFavs = JSON.parse(localStorage.getItem(MED_FAV_KEY) || '[]'); if (!Array.isArray(_medFavs)) _medFavs = []; } catch { _medFavs = []; }
  try { _medFavTombs = JSON.parse(localStorage.getItem(MED_FAV_TOMB_KEY) || '{}'); if (!_medFavTombs || typeof _medFavTombs !== 'object' || Array.isArray(_medFavTombs)) _medFavTombs = {}; } catch { _medFavTombs = {}; }
  const saveMedFavs = () => { try { localStorage.setItem(MED_FAV_KEY, JSON.stringify(_medFavs)); } catch {} };
  const saveMedFavTombs = () => { try { localStorage.setItem(MED_FAV_TOMB_KEY, JSON.stringify(_medFavTombs)); } catch {} };
  const _medTombKey = (type, code) => `${type === 'nhi' ? 'nhi' : 'icd10'}:${String(code || '').trim().toUpperCase()}`;
  window.getWebMedFavorites = () => _medFavs;
  window.setWebMedFavorites = (arr) => { if (Array.isArray(arr)) { _medFavs = arr; saveMedFavs(); renderMedFavorites(); } };
  window.getWebMedFavTombstones = () => _medFavTombs;
  window.setWebMedFavTombstones = (obj) => { if (obj && typeof obj === 'object' && !Array.isArray(obj)) { _medFavTombs = { ...obj }; saveMedFavTombs(); } };
  window.renderMedFavorites = () => {
    const box = document.getElementById('medFavList'); if (!box) return;
    if (!_medFavs.length) { box.innerHTML = '<span class="hint">尚無常用診斷碼／健保碼，可在上方結果點「＋」收藏（雲端自動與雙端 med_code_pinned 互通）。</span>'; return; }
    const noDot = localStorage.getItem('ttw_web_icd_nodot') === '1';
    box.innerHTML = _medFavs.map((f, i) => {
      const code = f.type === 'icd' && noDot ? String(f.code || '').replace(/\./g, '') : String(f.code || '');
      return `<span class="med-pill ${f.type === 'nhi' ? 'med-nhi' : 'med-icd'}" data-copy-text="${esc(code)}"><b>${esc(code)}</b> ${esc(f.name || '')}<button class="chip-x" type="button" data-med-fav-del="${i}">×</button></span>`;
    }).join('');
  };
  window.addMedFavorite = (type, code, name) => {
    if (_medFavs.some(f => f.code === code && f.type === type)) return showToast('已在常用清單中');
    delete _medFavTombs[_medTombKey(type, code)];
    saveMedFavTombs();
    _medFavs.unshift({ type, code, name, updated_at: Date.now() }); saveMedFavs(); renderMedFavorites(); showToast(`已收藏 ${code}`, 'success');
  };
  window.runWebMedPredict = async () => {
    const inp = (document.getElementById('medPredictInput')?.value || '').trim();
    const outBox = document.getElementById('medPredictResult'), st = document.getElementById('medPredictStatus');
    if (!inp) return showToast('請先輸入或貼上病歷摘要／主訴', 'warn');
    if (!_hasAi()) { st.textContent = '請先填入 API Key 以啟用深度 AI 編碼預測（上方已提供免金鑰離線快速匹配）。'; return; }
    const edLabel = (typeof WebEvergreenRuntime !== 'undefined' && WebEvergreenRuntime.getMedicalEditionLabel)
      ? WebEvergreenRuntime.getMedicalEditionLabel() : 'ICD-10-CM 2023.1 · 健保碼 2026.12';
    st.textContent = `AI 正在依據 ${edLabel} 進行分析與防核刪檢查...`; outBox.innerHTML = '';
    try {
      const piiRes = (typeof applyClinicalPiiShield === 'function')
        ? applyClinicalPiiShield(inp, { force: true })
        : ((typeof window.redactClinicalPii === 'function') ? window.redactClinicalPii(inp) : { text: inp });
      const safeInp = piiRes.text;
      const sys = `你是台灣資深臨床醫療編碼師，熟悉 ${edLabel}。嚴格只回傳 JSON：{"icd10":[{"code":"代碼","name":"繁中名稱"}],"nhi":[{"code":"代碼","name":"繁中項目"}]}。`;
      const raw = await _runText(safeInp, sys, () => {});
      const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
      const obj = JSON.parse(s >= 0 && e > s ? raw.slice(s, e + 1) : raw);
      const icds = Array.isArray(obj.icd10) ? obj.icd10 : [], nhis = Array.isArray(obj.nhi) ? obj.nhi : [];
      const noDot = localStorage.getItem('ttw_web_icd_nodot') === '1';
      let html = '';
      if (icds.length) html += '<div class="vocab-group-hdr">ICD-10-CM 診斷碼</div><div class="med-pill-row">' + icds.map(x => { const rc = String(x.code || ''), cc = noDot ? rc.replace(/\./g, '') : rc; return `<span class="med-pill med-icd" data-copy-text="${esc(cc)}"><b>${esc(cc)}</b> ${esc(x.name || '')}<button class="chip-x" type="button" data-med-fav-type="icd" data-med-code="${esc(rc)}" data-med-name="${esc(x.name || '')}">＋</button></span>`; }).join('') + '</div>';
      if (nhis.length) html += '<div class="vocab-group-hdr" style="margin-top:8px;">健保代碼</div><div class="med-pill-row">' + nhis.map(x => `<span class="med-pill med-nhi" data-copy-text="${esc(x.code || '')}"><b>${esc(x.code || '')}</b> ${esc(x.name || '')}<button class="chip-x" type="button" data-med-fav-type="nhi" data-med-code="${esc(x.code || '')}" data-med-name="${esc(x.name || '')}">＋</button></span>`).join('') + '</div>';
      if (typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.auditClinicalMedCodes) {
        const audit = WebMedFullIndex.auditClinicalMedCodes(icds.map(x => x.code), nhis.map(x => x.code));
        html += WebMedFullIndex.renderMedAuditHtml(audit, esc);
      }
      outBox.innerHTML = html || '<span class="hint">未能識別明確代碼，請補充診斷描述。</span>';
      st.textContent = '預測完成（僅供臨床編碼輔助參考，請由醫師最終確認）。';
      if ((icds.length || nhis.length) && typeof setWebMedCodeHistory === 'function') {
        const cur = JSON.parse(localStorage.getItem(MED_HIST_KEY) || '[]');
        cur.unshift({ timestamp: new Date().toLocaleString('zh-TW', { hour12: false }), summary: safeInp.slice(0, 200), icd10: icds, nhi: nhis });
        setWebMedCodeHistory(cur.slice(0, 50));
      }
    } catch (err) { st.textContent = '編碼預測失敗：' + (err.message || err); }
  };

  // ---------- 7. Local Snapshots, Health Check & Sync Limit ----------
  const loadSnaps = () => { try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); } catch { return []; } };
  window.createLocalSnapshot = (reason = '手動建立') => {
    const snaps = loadSnaps();
    snaps.unshift({ ts: new Date().toLocaleString('zh-TW', { hour12: false }), reason, vocabCount: (state.vocab || []).length, snippetCount: (state.snippets || []).length, glossaryCount: (state.translationGlossary || []).length, data: { model: state.model, style: state.style, polishLevel: state.polishLevel, targetLang: state.targetLang, customInst: state.customInst, vocab: state.vocab, snippets: state.snippets, translationGlossary: state.translationGlossary } });
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(snaps.slice(0, 5))); } catch {}
    renderLocalSnapshots();
  };
  window.renderLocalSnapshots = () => {
    const box = document.getElementById('localSnapList'); if (!box) return;
    const snaps = loadSnaps();
    box.innerHTML = snaps.length ? snaps.map((s, i) => {
      const gCnt = Number(s.glossaryCount) || (Array.isArray(s.data?.translationGlossary) ? s.data.translationGlossary.length : 0);
      return `<div class="snap-row"><div><div style="font-size:13px;font-weight:600;">${esc(s.ts)} · ${esc(s.reason)}</div><div class="hint" style="margin:0;">詞庫 ${Number(s.vocabCount) || 0} 筆 · 片語 ${Number(s.snippetCount) || 0} 筆 · 自訂翻譯 ${gCnt} 筆</div></div><button type="button" class="btn btn-sm btn-outline" data-snap-restore="${i}">還原</button></div>`;
    }).join('') : '<p class="hint">尚無本機快照。</p>';
  };
  window.restoreLocalSnapshot = async (i) => {
    const s = loadSnaps()[i]; if (!s?.data) return;
    const gCnt = Number(s.glossaryCount) || (Array.isArray(s.data?.translationGlossary) ? s.data.translationGlossary.length : 0);
    const ok = await TypelessWebModal.confirm('還原本機快照', `確定還原「${s.ts}」的快照（詞庫 ${s.vocabCount} 筆、片語 ${s.snippetCount} 筆、自訂翻譯 ${gCnt} 筆）嗎？`, { confirmText: '立即還原' });
    if (!ok) return;
    const keepGl = Array.isArray(s.data.translationGlossary) ? s.data.translationGlossary : (state.translationGlossary || []);
    const now = Date.now();
    Object.assign(state, s.data, { translationGlossary: keepGl });
    if (!state.vocabTombstones) state.vocabTombstones = {};
    if (!state.snippetTombstones) state.snippetTombstones = {};
    if (!state.translationGlossaryTombstones) state.translationGlossaryTombstones = {};
    state.vocab = (state.vocab || []).map((v) => { const k = String(v?.term || '').trim().toLowerCase(); if (k) delete state.vocabTombstones[k]; return { ...v, updated_at: Math.max(Number(v?.updated_at || 0), now) }; });
    state.snippets = (state.snippets || []).map((sn) => { const k = String(sn?.trigger || '').trim().toLowerCase(); if (k) delete state.snippetTombstones[k]; return { ...sn, updated_at: Math.max(Number(sn?.updated_at || 0), now) }; });
    state.translationGlossary = (state.translationGlossary || []).map((g) => { const k = normalizeGlossaryKey(g?.target_lang, g?.source); if (k) delete state.translationGlossaryTombstones[k]; return { ...g, updated_at: Math.max(Number(g?.updated_at || 0), now) }; });
    saveState(); syncUiFromState(); renderVocabAndSnippets(); showToast('已從本機快照還原', 'success');
  };
  window.runWebHealthCheck = async () => {
    const box = document.getElementById('healthList'); document.getElementById('healthModal')?.classList.add('show');
    const row = (ok, t, d) => `<div class="health-row"><div style="display:flex;align-items:center;gap:10px;"><span class="health-dot ${ok === true ? 'health-ok' : (ok === 'warn' ? 'health-warn' : 'health-err')}"></span><div><div style="font-size:13.5px;font-weight:600;">${esc(t)}</div><div class="hint" style="margin:0;">${esc(d)}</div></div></div></div>`;
    let usedKb = 0; try { for (const k in localStorage) if (Object.prototype.hasOwnProperty.call(localStorage, k)) usedKb += (localStorage[k].length * 2) / 1024; } catch {}
    const configured = [
      state.apiKey && 'Gemini', state.groqKey && 'Groq', state.openaiKey && 'OpenAI',
      state.claudeKey && 'Claude', state.openrouterKey && 'OpenRouter', state.deepseekKey && 'DeepSeek', state.deepgramKey && 'Deepgram',
    ].filter(Boolean);
    const ev = (typeof WebEvergreenRuntime !== 'undefined' && WebEvergreenRuntime.getEvergreenCatalogStatus)
      ? WebEvergreenRuntime.getEvergreenCatalogStatus() : null;
    const medStats = (typeof WebMedFullIndex !== 'undefined' && WebMedFullIndex.getFullMedIndexStats)
      ? WebMedFullIndex.getFullMedIndexStats() : null;
    const piiOn = typeof isClinicalPiiShieldEnabled === 'function' && isClinicalPiiShieldEnabled();
    const lockMin = Number(localStorage.getItem('ttw_auto_lock_min') || '0');
    box.innerHTML = [
      row(configured.length > 0 ? true : 'warn', 'AI 供應商金鑰', configured.length ? `已設定 ${configured.length} 家：${configured.join('、')}` : '尚未設定任何金鑰'),
      row(Boolean(ev?.modelsSeq), '常青目錄 Ed25519 信任鏈', ev ? `模型 #${ev.modelsSeq} · 端點 #${ev.runtimeSeq} · 醫療 #${ev.medicalSeq}` : '內建預設規格'),
      row(medStats?.loaded ? true : 'warn', 'ICD 碼／健保碼離線完整庫', medStats?.loaded ? `${(medStats.icdCount + medStats.nhiCount).toLocaleString()} 筆＋${(medStats.excludes1Count + medStats.pairedCount).toLocaleString()} 條防核刪規則` : '待開啟分頁自動懶載入（78,839 筆）'),
      row(Boolean(piiOn || lockMin > 0 || (typeof isPublicPcMode !== 'undefined' && isPublicPcMode)), '診間隱私與自動上鎖', `PII 去識別化：${piiOn ? '開啟' : '僅醫療編碼'} · 閒置上鎖：${lockMin > 0 ? lockMin + ' 分鐘' : '關閉'}`),
      row(Boolean(navigator.mediaDevices?.getUserMedia), '麥克風與置頂靈動島', `${navigator.mediaDevices?.getUserMedia ? '支援錄音' : '需 HTTPS'} · ${window.documentPictureInPicture ? '支援跨視窗置頂' : '頁內迷你靈動島'}`),
      row('serviceWorker' in navigator, '離線 PWA 與本機儲存', `${'serviceWorker' in navigator ? 'Service Worker 就緒' : '無 SW'} · 已用約 ${Math.round(usedKb)} KB / 5,120 KB`),
    ].join('');
  };
  window.refreshEvergreenFromHealthCheck = async () => {
    if (typeof WebEvergreenRuntime === 'undefined' || !WebEvergreenRuntime.refreshAllEvergreenCatalogs) return;
    showToast('正在驗證並檢查三座常青目錄更新...');
    try {
      await WebEvergreenRuntime.refreshAllEvergreenCatalogs({ force: true });
      await window.runWebHealthCheck();
      showToast('常青目錄 Ed25519 驗證與刷新完成', 'success');
    } catch { showToast('常青目錄刷新失敗，保留本機已簽章版本', 'warn'); }
  };
  window.closeHealthModal = () => document.getElementById('healthModal')?.classList.remove('show');
  window.onSyncLimitChanged = (val) => { localStorage.setItem(SYNC_LIMIT_KEY, String(val || '100')); showToast(`每次同步上限：${val === '0' ? '全部' : val + ' 組'}`); };

  // ---------- 8. Centralized Safe Event Delegation ----------
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-stop-prop]')) e.stopPropagation();
    const qAct = t.closest('[data-quick-act]');
    if (qAct) {
      const a = qAct.dataset.quickAct;
      if (a === 'toggle-bi') { const c = document.getElementById('chkBilingual'); if (c) c.checked = !c.checked; quickTranslateToLang(document.getElementById('targetLang')?.value || 'en'); }
      else if (a === 'order-zh') { const c = document.getElementById('chkBilingual'); if (c) c.checked = true; localStorage.setItem('ttw_bilingual_order', 'zh_first'); quickTranslateToLang(document.getElementById('targetLang')?.value || 'en'); }
      else if (a === 'order-tgt') { const c = document.getElementById('chkBilingual'); if (c) c.checked = true; localStorage.setItem('ttw_bilingual_order', 'target_first'); quickTranslateToLang(document.getElementById('targetLang')?.value || 'en'); }
      else if (a === 'custom-lang') quickTranslateCustom();
      return;
    }
    const qLang = t.closest('[data-quick-lang]'); if (qLang) { quickTranslateToLang(qLang.dataset.quickLang); return; }
    const vCat = t.closest('[data-vocab-cat]'); if (vCat) { setVocabCatFilter(vCat.dataset.vocabCat); return; }
    const vDel = t.closest('[data-vocab-del]'); if (vDel) { e.stopPropagation(); deleteVocabItem(Number(vDel.dataset.vocabDel)); return; }
    const vEd = t.closest('[data-vocab-idx]'); if (vEd) { editVocabItem(Number(vEd.dataset.vocabIdx)); return; }
    const sDel = t.closest('[data-snippet-del]'); if (sDel) { e.stopPropagation(); deleteSnippetItem(Number(sDel.dataset.snippetDel)); return; }
    const sCopy = t.closest('[data-snippet-copy]'); if (sCopy) { e.stopPropagation(); copySnippetContent(Number(sCopy.dataset.snippetCopy)); return; }
    const sEd = t.closest('[data-snippet-edit]'); if (sEd) { editSnippetItem(Number(sEd.dataset.snippetEdit)); return; }
    const gLang = t.closest('[data-gl-lang]'); if (gLang) { setGlossaryLangFilter(gLang.dataset.glLang); return; }
    const gDel = t.closest('[data-gl-del]'); if (gDel) { e.stopPropagation(); deleteGlossaryItem(Number(gDel.dataset.glDel)); return; }
    const gCopy = t.closest('[data-gl-copy]'); if (gCopy) { e.stopPropagation(); copyGlossaryTarget(Number(gCopy.dataset.glCopy)); return; }
    const gEd = t.closest('[data-gl-edit]'); if (gEd) { editGlossaryItem(Number(gEd.dataset.glEdit)); return; }
    const spIt = t.closest('[data-spot-idx]'); if (spIt) { pickSpotlightItem(Number(spIt.dataset.spotIdx)); return; }
    const mfDel = t.closest('[data-med-fav-del]'); if (mfDel) { e.stopPropagation(); const idx = Number(mfDel.dataset.medFavDel), item = _medFavs[idx]; if (item?.code) { _medFavTombs[_medTombKey(item.type, item.code)] = Date.now(); saveMedFavTombs(); } _medFavs.splice(idx, 1); saveMedFavs(); renderMedFavorites(); return; }
    const snRes = t.closest('[data-snap-restore]'); if (snRes) { restoreLocalSnapshot(Number(snRes.dataset.snapRestore)); return; }
    const cAct = t.closest('[data-clip-act]');
    if (cAct) {
      const idx = Number(cAct.dataset.idx), it = _clipItems[idx]; if (!it) return;
      if (cAct.dataset.clipAct === 'copy') navigator.clipboard.writeText(it.text).then(() => { flashCopyButton(cAct); showToast('已複製剪貼簿項目', 'success'); });
      else if (cAct.dataset.clipAct === 'relay') sendRelayText(it.text);
      else if (cAct.dataset.clipAct === 'qr') openQrShareModal(it.text, '剪貼簿 QR 閃傳');
      else if (cAct.dataset.clipAct === 'pin') { it.pinned = !it.pinned; saveClip(); renderWebClipboard(); }
      else if (cAct.dataset.clipAct === 'del') { _clipUndoSnap = _clipItems.slice(); _clipItems.splice(idx, 1); saveClip(); renderWebClipboard(); document.getElementById('clipUndoText').textContent = '已刪除 1 筆紀錄'; document.getElementById('clipUndoBanner')?.classList.add('show'); }
      return;
    }
    const hAct = t.closest('[data-hist-act]');
    if (hAct) {
      const idx = Number(hAct.dataset.idx), h = state.history[idx]; if (!h) return;
      const act = hAct.dataset.histAct;
      if (act === 'replay') replayHistoryItem(idx);
      else if (act === 'shadow') openShadowFromHistory(idx);
      else if (act === 'rewrite') openRewriteFromHistory(idx);
      else if (act === 'relay') sendRelayText(h.output_text);
      else if (act === 'qr') openQrShareModal(h.output_text, '歷史紀錄 QR 閃傳');
      else if (act === 'copy') navigator.clipboard.writeText(h.output_text).then(() => { recordWebClipboard(h.output_text); flashCopyButton(hAct); showToast('已複製', 'success'); });
      else if (act === 'del') deleteHistoryItem(idx);
      else if (act === 'star') toggleStarHistory(idx);
    }
  });
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-hist-sel]');
    if (sel) {
      const idx = Number(sel.dataset.histSel);
      if (sel.checked) window._histSelected.add(idx); else window._histSelected.delete(idx);
      const btn = document.getElementById('btnHistMerge');
      if (btn) btn.textContent = window._histSelected.size ? `合併勾選（${window._histSelected.size}）` : '合併勾選';
    }
  });

  (function initPro() {
    const limSel = document.getElementById('syncHistoryLimitSelect');
    if (limSel) limSel.value = localStorage.getItem(SYNC_LIMIT_KEY) || '100';
    renderVocabAndSnippets(); renderHistory(); renderWebClipboard(); renderMedFavorites(); renderLocalSnapshots();
  })();
})();
