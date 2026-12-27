// Typeless TW Web v3.0.0 — Cloud Sync V2 (api_keys_updated_at, Tombstones, med_code_pinned, teleprompter_store, 401 Silent Refresh & Relay)
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SYNC_SCHEMA_VERSION = 1;
  const SYNC_MIN_READER_SCHEMA_VERSION = 1;
  const TOMBSTONE_TTL_MS = 180 * 24 * 3600 * 1000;
  function _catalogDefaultModel(pid, fallback) {
    try {
      const rootObj = typeof window !== 'undefined' ? window : globalThis;
      const cat = rootObj?.WebModelCatalog?.getActiveModelsCatalog?.() || rootObj?.SHARED_SPEC?.MODELS_CATALOG;
      if (pid === 'groq_stt') return cat?.special_tracks?.groq_stt_chain?.[0] || fallback;
      return cat?.providers?.[pid]?.default_model || fallback;
    } catch { return fallback; }
  }
  const _normKey = (k) => String(k || '').trim().toLowerCase();
  const _normGlLang = (l) => { const r = String(l || '').trim().toLowerCase(); if (!r || r === '*' || r === 'all' || r === 'any') return 'all'; if (r === 'nan_tw') return 'taiwanese'; if (r === 'zh-tw' || r === 'zh_tw' || r === 'zh-hant') return 'zh_tw'; if (r === 'zh-cn' || r === 'zh_cn' || r === 'zh-hans') return 'zh_cn'; return r; };
  const _normGlKey = (l, s) => { const src = String(s || '').trim().toLowerCase(); return src ? `${_normGlLang(l)}::${src}` : ''; };
  const _normGlTomb = (rk) => { const t = String(rk || '').trim(); if (!t) return ''; const idx = t.indexOf('::'); return idx >= 0 ? _normGlKey(t.slice(0, idx), t.slice(idx + 2)) : _normGlKey('all', t); };
  function _mergeGlossaryWithTombstones(localList, localTombs, remoteList, remoteTombs, nowMs) {
    const cutoff = Math.max(0, nowMs - TOMBSTONE_TTL_MS), tombs = {}, map = new Map();
    for (const src of [localTombs, remoteTombs]) {
      if (!src || typeof src !== 'object') continue;
      for (const [rk, rv] of Object.entries(src)) { const k = _normGlTomb(rk), t = Number(rv || 0); if (k && t > 0) tombs[k] = Math.max(tombs[k] || 0, t); }
    }
    for (const item of [...(Array.isArray(remoteList) ? remoteList : []), ...(Array.isArray(localList) ? localList : [])]) {
      if (!item || typeof item !== 'object') continue;
      const src = String(item.source || '').trim(), tgt = String(item.target || '').trim(), lang = _normGlLang(item.target_lang);
      const k = _normGlKey(lang, src); if (!k || !tgt) continue;
      const norm = { source: src, target: tgt, target_lang: lang, aliases: String(item.aliases || '').trim(), updated_at: Number(item.updated_at || 0) };
      const prev = map.get(k);
      if (!prev || norm.updated_at > prev.updated_at || (norm.updated_at === prev.updated_at && (norm.aliases.length + norm.target.length) >= (prev.aliases.length + prev.target.length))) map.set(k, norm);
    }
    const items = [], finalTombs = {};
    for (const [k, item] of map.entries()) { const tTs = tombs[k] || 0; if (tTs > 0 && tTs > item.updated_at) finalTombs[k] = tTs; else items.push(item); }
    for (const [k, t] of Object.entries(tombs)) { if (!map.has(k) && t >= cutoff && !finalTombs[k]) finalTombs[k] = t; }
    return { items, tombstones: finalTombs };
  }
  const VALID_POLISH = new Set(['verbatim', 'light', 'medium', 'heavy']);
  const VALID_STYLES = new Set(['natural', 'casual_chat', 'concise_bullets', 'polite_business', 'warm_explain', 'medical_formal', 'formal', 'casual', 'concise', 'medical']);
  const VALID_PROVIDERS = new Set(['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek']);
  const _langToCloud = (id) => (String(id || '').trim() === 'nan_tw' ? 'taiwanese' : String(id || '').trim());
  const _langFromCloud = (id) => (String(id || '').trim() === 'taiwanese' ? 'nan_tw' : String(id || '').trim());
  const _normScript = (v) => (String(v || '').trim().toLowerCase() === 'simplified' ? 'simplified' : 'traditional');

  function _hasAnyLocalKey(st) {
    return Boolean(
      (st.apiKey || '').trim() || (st.groqKey || '').trim() || (st.deepgramKey || '').trim()
      || (st.openaiKey || '').trim() || (st.claudeKey || '').trim()
      || (st.openrouterKey || '').trim() || (st.deepseekKey || '').trim()
    );
  }
  function _remoteHasAnyKey(rs) {
    if (!rs || typeof rs !== 'object') return false;
    if (String(rs.custom_stt_api_key || '').trim() || String(rs.deepgram_api_key || '').trim()) return true;
    const provs = rs.providers;
    if (provs && typeof provs === 'object') {
      return Object.values(provs).some(p => p && typeof p === 'object' && String(p.api_key || '').trim());
    }
    return false;
  }

  function _mergeListWithTombstones(localList, localTombs, remoteList, remoteTombs, keyField, nowMs) {
    const cutoff = Math.max(0, nowMs - TOMBSTONE_TTL_MS);
    const tombs = {};
    for (const src of [localTombs, remoteTombs]) {
      if (!src || typeof src !== 'object') continue;
      for (const [rk, rv] of Object.entries(src)) {
        const k = _normKey(rk), t = Number(rv || 0);
        if (k && t > 0) tombs[k] = Math.max(tombs[k] || 0, t);
      }
    }
    const map = new Map();
    for (const item of [...(Array.isArray(remoteList) ? remoteList : []), ...(Array.isArray(localList) ? localList : [])]) {
      if (!item || typeof item !== 'object') continue;
      const k = _normKey(item[keyField]);
      if (!k) continue;
      const prev = map.get(k);
      if (!prev || Number(item.updated_at || 0) >= Number(prev.updated_at || 0)) {
        map.set(k, { ...item });
      }
    }
    const mergedList = [], finalTombs = {};
    for (const [k, item] of map.entries()) {
      const tTs = tombs[k] || 0;
      const uTs = Number(item.updated_at || 0);
      if (tTs > 0 && tTs > uTs) finalTombs[k] = tTs;
      else mergedList.push(item);
    }
    for (const [k, t] of Object.entries(tombs)) {
      if (!map.has(k) && t >= cutoff && !finalTombs[k]) finalTombs[k] = t;
    }
    return { items: mergedList, tombstones: finalTombs };
  }

  function _mergeCatTombstones(localT, remoteT) {
    const out = {};
    for (const src of [localT, remoteT]) {
      if (!src || typeof src !== 'object') continue;
      for (const [k, rv] of Object.entries(src)) {
        const nk = _normKey(k), v = Number(rv || 0);
        if (!nk || !v) continue;
        if (!(nk in out) || Math.abs(v) > Math.abs(out[nk]) || (Math.abs(v) === Math.abs(out[nk]) && v < out[nk])) {
          out[nk] = v;
        }
      }
    }
    return out;
  }

  function _normalizePinnedItem(raw, type) {
    if (!raw) return null;
    if (typeof raw === 'string') return { code: raw.trim(), name: '', type };
    const code = String(raw.code || '').trim();
    return code ? { code, name: String(raw.name || raw.zh_name || '').trim(), type: raw.type || type, updated_at: Number(raw.updated_at || 0) } : null;
  }

  function _mergeMedCodePinned(localFavs, remotePayload, localTombs) {
    const rp = (remotePayload && typeof remotePayload.med_code_pinned === 'object' && remotePayload.med_code_pinned) ? remotePayload.med_code_pinned : {};
    const legacy = Array.isArray(remotePayload?.medical_favorites) ? remotePayload.medical_favorites : [];
    const tombs = {};
    for (const src of [rp.tombstones, localTombs]) {
      if (!src || typeof src !== 'object') continue;
      for (const [rk, rv] of Object.entries(src)) {
        const ts = Number(rv || 0);
        if (rk && ts > 0) tombs[rk] = Math.max(tombs[rk] || 0, ts);
      }
    }
    const icdMap = new Map(), nhiMap = new Map();
    const put = (item, fallbackType) => {
      const n = _normalizePinnedItem(item, fallbackType);
      if (!n) return;
      const t = n.type === 'nhi' ? 'nhi' : 'icd';
      const tk = `${t === 'nhi' ? 'nhi' : 'icd10'}:${n.code.toUpperCase()}`;
      if (Number(tombs[tk] || 0) > Number(n.updated_at || 0)) return;
      const target = t === 'nhi' ? nhiMap : icdMap;
      if (!target.has(n.code) || (n.name && !target.get(n.code).name)) target.set(n.code, n);
    };
    (Array.isArray(rp.icd10) ? rp.icd10 : []).forEach(x => put(x, 'icd'));
    (Array.isArray(rp.nhi) ? rp.nhi : []).forEach(x => put(x, 'nhi'));
    legacy.forEach(x => put(x, x?.type === 'nhi' ? 'nhi' : 'icd'));
    (Array.isArray(localFavs) ? localFavs : []).forEach(x => put(x, x?.type === 'nhi' ? 'nhi' : 'icd'));
    const icd10 = Array.from(icdMap.values());
    const nhi = Array.from(nhiMap.values());
    return {
      pinnedPayload: { icd10, nhi, tombstones: tombs },
      flatList: [...icd10, ...nhi],
    };
  }

  function _mergeTeleprompterStores(localTp, remoteTp) {
    const loc = (localTp && typeof localTp === 'object') ? localTp : {};
    const rem = (remoteTp && typeof remoteTp === 'object') ? remoteTp : {};
    const deleted = {};
    for (const src of [loc.deleted, rem.deleted]) {
      if (!src || typeof src !== 'object') continue;
      for (const [k, v] of Object.entries(src)) {
        const ts = Number(v || 0);
        if (k && ts > 0) deleted[k] = Math.max(deleted[k] || 0, ts);
      }
    }
    const map = new Map();
    for (const sc of [...(Array.isArray(rem.scripts) ? rem.scripts : []), ...(Array.isArray(loc.scripts) ? loc.scripts : [])]) {
      if (!sc || !sc.id) continue;
      const prev = map.get(sc.id);
      if (!prev || Number(sc.updated_at || 0) >= Number(prev.updated_at || 0)) map.set(sc.id, { ...sc });
    }
    const scripts = [];
    for (const sc of map.values()) {
      if (Number(deleted[sc.id] || 0) >= Math.max(1, Number(sc.updated_at || 0))) continue;
      scripts.push(sc);
    }
    scripts.sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
    const active = loc.active_script_id || rem.active_script_id || (scripts[0]?.id || '');
    return {
      active_script_id: scripts.some(s => s.id === active) ? active : (scripts[0]?.id || ''),
      settings: { ...(rem.settings || {}), ...(loc.settings || {}) },
      scripts: scripts.slice(0, 200),
      deleted,
    };
  }

  /**
   * 純邏輯三路安全合併（可供 Node.js 單元測試直接驗證，100% 對齊桌面版 sync_merge_settings.py / sync_merge_vocab.py）
   */
  function mergeCloudSyncPayloads(localState, remotePayload, opts = {}) {
    const nowMs = Number(opts.nowMs || Date.now());
    const syncKeysEnabled = opts.syncApiKeysEnabled !== false && !opts.isPublicPcMode;
    const syncHistLimitRaw = opts.syncHistoryLimit !== undefined ? Number(opts.syncHistoryLimit) : 100;
    const syncHistLimit = syncHistLimitRaw === 0 ? 500 : Math.max(20, Math.min(500, syncHistLimitRaw || 100));
    const remote = (remotePayload && typeof remotePayload === 'object') ? remotePayload : {};
    const reqReaderVer = Number(remote.min_reader_schema_version || 0);
    if (reqReaderVer > SYNC_SCHEMA_VERSION) {
      throw new Error(`雲端同步資料由較新版 Typeless TW 建立（需支援同步格式 v${reqReaderVer}），請重新整理網頁更新至最新版後再同步。`);
    }
    const rs = (remote.shared_settings && typeof remote.shared_settings === 'object') ? remote.shared_settings : {};

    const vMerged = _mergeListWithTombstones(localState.vocab, localState.vocabTombstones, remote.vocab, remote.vocab_tombstones, 'term', nowMs);
    const sMerged = _mergeListWithTombstones(localState.snippets, localState.snippetTombstones, remote.snippets, remote.snippet_tombstones, 'trigger', nowMs);
    const gMerged = _mergeGlossaryWithTombstones(localState.translationGlossary, localState.translationGlossaryTombstones, remote.translation_glossary, remote.translation_glossary_tombstones, nowMs);
    const catTombs = _mergeCatTombstones(localState.vocabCategoryTombstones, remote.vocab_category_tombstones);

    // 獨立 api_keys_updated_at 與空白新機防洗空保護
    const rGem = String(rs.providers?.gemini?.api_key || '').trim();
    const rGroq = String(rs.custom_stt_api_key || '').trim();
    const rDg = String(rs.deepgram_api_key || '').trim();
    const rOpenai = String(rs.providers?.openai?.api_key || '').trim();
    const rClaude = String(rs.providers?.claude?.api_key || '').trim();
    const rOpenrouter = String(rs.providers?.openrouter?.api_key || '').trim();
    const rDeepseek = String(rs.providers?.deepseek?.api_key || '').trim();
    const remHasKey = _remoteHasAnyKey(rs);
    const locHasKey = _hasAnyLocalKey(localState);
    const hasExplicitRemKeyTs = Number(rs.api_keys_updated_at || 0) > 0;
    const remKeyTs = Number(rs.api_keys_updated_at || remote.settings_updated_at || 0);
    const locKeyTs = Number(localState.apiKeysUpdatedAt || 0);
    const blankLocalAdopt = !locHasKey && !localState.apiKeysExplicitlyCleared && remHasKey;
    const remoteKeysWin = blankLocalAdopt || (remHasKey && remKeyTs > locKeyTs);

    let nextApiKey = String(localState.apiKey || '').trim();
    let nextGroqKey = String(localState.groqKey || '').trim();
    let nextDgKey = String(localState.deepgramKey || '').trim();
    let nextOpenaiKey = String(localState.openaiKey || '').trim();
    let nextClaudeKey = String(localState.claudeKey || '').trim();
    let nextOpenrouterKey = String(localState.openrouterKey || '').trim();
    let nextDeepseekKey = String(localState.deepseekKey || '').trim();
    let nextKeyTs = locKeyTs;
    let nextCleared = Boolean(localState.apiKeysExplicitlyCleared);

    if (blankLocalAdopt || (opts.isPublicPcMode && !locHasKey && remHasKey) || (syncKeysEnabled && remoteKeysWin)) {
      if (hasExplicitRemKeyTs && Number(rs.api_keys_updated_at) > locKeyTs && remHasKey) {
        nextApiKey = rGem; nextGroqKey = rGroq; nextDgKey = rDg;
        if (rs.providers?.openai) nextOpenaiKey = rOpenai;
        if (rs.providers?.claude) nextClaudeKey = rClaude;
        if (rs.providers?.openrouter) nextOpenrouterKey = rOpenrouter;
        if (rs.providers?.deepseek) nextDeepseekKey = rDeepseek;
      } else {
        if (rGem) nextApiKey = rGem;
        if (rGroq) nextGroqKey = rGroq;
        if (rDg) nextDgKey = rDg;
        if (rOpenai) nextOpenaiKey = rOpenai;
        if (rClaude) nextClaudeKey = rClaude;
        if (rOpenrouter) nextOpenrouterKey = rOpenrouter;
        if (rDeepseek) nextDeepseekKey = rDeepseek;
      }
      nextKeyTs = Math.max(locKeyTs, remKeyTs);
      if (_hasAnyLocalKey({ apiKey: nextApiKey, groqKey: nextGroqKey, deepgramKey: nextDgKey, openaiKey: nextOpenaiKey, claudeKey: nextClaudeKey, openrouterKey: nextOpenrouterKey, deepseekKey: nextDeepseekKey })) nextCleared = false;
    }

    // 無損保留 remote 與 shared_settings / providers 下所有跨平台欄位（與 Python sync_merge_settings.py 數學等價 remote_wins）
    const localSettingsTs = Number(localState.settingsUpdatedAt || 0);
    const remoteSettingsTs = Number(remote.settings_updated_at || 0);
    const remoteWins = Boolean(opts.preferRemote) || (remoteSettingsTs > localSettingsTs) || (localSettingsTs === 0 && !locHasKey);

    const outShared = { ...rs };
    const outProvs = { ...(rs.providers && typeof rs.providers === 'object' ? rs.providers : {}) };
    const pickVal = (locV, remV, defV) => (remoteWins ? (remV || locV || defV) : (locV || remV || defV));
    const gemDef = _catalogDefaultModel('gemini', 'gemini-flash-latest');
    const nextGemModel = pickVal(localState.model, rs.providers?.gemini?.model, gemDef);
    const nextOpenaiModel = pickVal(localState.openaiModel, rs.providers?.openai?.model, _catalogDefaultModel('openai', 'gpt-4o-mini'));
    const nextClaudeModel = pickVal(localState.claudeModel, rs.providers?.claude?.model, _catalogDefaultModel('claude', 'claude-sonnet-4-5'));
    const nextOpenrouterModel = pickVal(localState.openrouterModel, rs.providers?.openrouter?.model, _catalogDefaultModel('openrouter', 'openrouter/auto'));
    const nextDeepseekModel = pickVal(localState.deepseekModel, rs.providers?.deepseek?.model, _catalogDefaultModel('deepseek', 'deepseek-chat'));
    const nextOpenaiBase = pickVal(localState.openaiBaseUrl, rs.providers?.openai?.base_url, '');
    const nextDeepseekBase = pickVal(localState.deepseekBaseUrl, rs.providers?.deepseek?.base_url, '');
    const nextGroqSttModel = pickVal(localState.groqSttModel, rs.custom_stt_model, _catalogDefaultModel('groq_stt', 'whisper-large-v3-turbo'));
    const nextAiEngine = (() => {
      const rp = String(rs.provider || '').trim().toLowerCase();
      const lp = String(localState.aiEngine || '').trim().toLowerCase();
      if (remoteWins && VALID_PROVIDERS.has(rp)) return rp;
      if (VALID_PROVIDERS.has(lp)) return lp;
      return VALID_PROVIDERS.has(rp) ? rp : 'gemini';
    })();
    const nextStyle = (() => {
      const rsVal = String(rs.style_preset || '').trim();
      const lsVal = String(localState.style || '').trim();
      if (remoteWins && VALID_STYLES.has(rsVal)) return rsVal;
      if (VALID_STYLES.has(lsVal)) return lsVal;
      return VALID_STYLES.has(rsVal) ? rsVal : 'natural';
    })();
    const nextPolish = (() => {
      const rpVal = String(rs.polish_level || '').trim();
      const lpVal = String(localState.polishLevel || '').trim();
      if (remoteWins && VALID_POLISH.has(rpVal)) return rpVal;
      if (VALID_POLISH.has(lpVal)) return lpVal;
      return VALID_POLISH.has(rpVal) ? rpVal : 'medium';
    })();
    const nextScript = (() => {
      const hasR = 'output_chinese_script' in rs;
      if (remoteWins && hasR) return _normScript(rs.output_chinese_script);
      if (localState.outputChineseScript) return _normScript(localState.outputChineseScript);
      return hasR ? _normScript(rs.output_chinese_script) : 'traditional';
    })();
    const nextTargetLang = (() => {
      const rl = _langFromCloud(rs.translate_target_lang || '');
      const ll = _langFromCloud(localState.targetLang || '');
      return remoteWins ? (rl || ll || 'en') : (ll || rl || 'en');
    })();
    const nextWhisper = (remoteWins && 'whisper_mode' in rs)
      ? Boolean(rs.whisper_mode)
      : (localState.whisperMode !== undefined ? Boolean(localState.whisperMode) : Boolean(rs.whisper_mode));
    const nextBilingual = (remoteWins && 'translate_bilingual' in rs)
      ? Boolean(rs.translate_bilingual)
      : (localState.translateBilingual !== undefined ? Boolean(localState.translateBilingual) : Boolean(rs.translate_bilingual));
    const nextBiOrder = (() => {
      const ro = String(rs.translate_bilingual_order || '').trim();
      const lo = String(localState.bilingualOrder || '').trim();
      if (remoteWins && (ro === 'zh_first' || ro === 'target_first')) return ro;
      if (lo === 'zh_first' || lo === 'target_first') return lo;
      return (ro === 'zh_first' || ro === 'target_first') ? ro : 'zh_first';
    })();
    const nextCustomInst = (remoteWins && typeof rs.custom_instruction === 'string')
      ? rs.custom_instruction
      : (localState.customInst || String(rs.custom_instruction || ''));

    if (syncKeysEnabled) {
      outShared.sync_api_keys_enabled = true;
      outShared.api_keys_updated_at = nextKeyTs || (_hasAnyLocalKey({ apiKey: nextApiKey, groqKey: nextGroqKey, deepgramKey: nextDgKey, openaiKey: nextOpenaiKey, claudeKey: nextClaudeKey, openrouterKey: nextOpenrouterKey, deepseekKey: nextDeepseekKey }) ? nowMs : 0);
      outShared.custom_stt_api_key = nextGroqKey;
      outShared.custom_stt_model = nextGroqSttModel;
      outShared.deepgram_api_key = nextDgKey;
      outProvs.gemini = { ...(outProvs.gemini || {}), api_key: nextApiKey, model: nextGemModel };
      outProvs.openai = { ...(outProvs.openai || {}), api_key: nextOpenaiKey, model: nextOpenaiModel, base_url: nextOpenaiBase };
      outProvs.claude = { ...(outProvs.claude || {}), api_key: nextClaudeKey, model: nextClaudeModel };
      if (nextOpenrouterKey || outProvs.openrouter) outProvs.openrouter = { ...(outProvs.openrouter || {}), api_key: nextOpenrouterKey, model: nextOpenrouterModel };
      outProvs.deepseek = { ...(outProvs.deepseek || {}), api_key: nextDeepseekKey, model: nextDeepseekModel, base_url: nextDeepseekBase };
    } else {
      // 公用電腦／關閉金鑰同步：原封不動保留雲端既有金鑰與時間戳
      outShared.sync_api_keys_enabled = rs.sync_api_keys_enabled !== undefined ? Boolean(rs.sync_api_keys_enabled) : true;
      outShared.api_keys_updated_at = Number(rs.api_keys_updated_at || 0);
      outProvs.gemini = { ...(outProvs.gemini || {}), model: nextGemModel };
      if (outProvs.openai) outProvs.openai = { ...outProvs.openai, model: nextOpenaiModel };
      if (outProvs.claude) outProvs.claude = { ...outProvs.claude, model: nextClaudeModel };
      if (outProvs.deepseek) outProvs.deepseek = { ...outProvs.deepseek, model: nextDeepseekModel };
    }
    outShared.providers = outProvs;
    outShared.provider = nextAiEngine;
    outShared.style_preset = nextStyle;
    outShared.polish_level = nextPolish;
    outShared.output_chinese_script = nextScript;
    outShared.translate_target_lang = _langToCloud(nextTargetLang);
    outShared.whisper_mode = nextWhisper;
    outShared.translate_bilingual = nextBilingual;
    outShared.translate_bilingual_order = nextBiOrder;
    outShared.sync_history_limit = syncHistLimitRaw;
    outShared.custom_instruction = nextCustomInst;

    // 歷史紀錄去重合併（以標準 ISO timestamp 降冪排序，保留 starred）
    const histMap = new Map();
    for (const h of [...(Array.isArray(localState.history) ? localState.history : []), ...(Array.isArray(remote.history) ? remote.history : [])]) {
      const norm = String(h?.output_text || '').trim().replace(/\s+/g, ' ');
      if (!norm) continue;
      const prev = histMap.get(norm);
      const hTs = String(h.timestamp || h.created_at || '');
      if (!prev) histMap.set(norm, { ...h });
      else {
        const prevTs = String(prev.timestamp || prev.created_at || '');
        histMap.set(norm, {
          ...prev,
          timestamp: hTs > prevTs ? (h.timestamp || prev.timestamp) : prev.timestamp,
          created_at: hTs > prevTs ? (h.created_at || prev.created_at) : prev.created_at,
          starred: Boolean(prev.starred || h.starred),
          model: prev.model || h.model || '',
          duration_sec: Number(prev.duration_sec || 0) > 0 ? prev.duration_sec : (h.duration_sec || 0),
        });
      }
    }
    const mergedHistory = Array.from(histMap.values())
      .sort((a, b) => String(b.timestamp || b.created_at || '').localeCompare(String(a.timestamp || a.created_at || '')))
      .slice(0, 200);

    // 醫療常用碼（標準 med_code_pinned）＋ 50 診歷史
    const medPin = _mergeMedCodePinned(opts.localMedFavorites, remote, opts.localMedFavTombstones);
    const medKeySet = new Set(), mergedMedHist = [];
    for (const m of [...(Array.isArray(opts.localMedHistory) ? opts.localMedHistory : []), ...(Array.isArray(remote.med_code_history) ? remote.med_code_history : [])]) {
      const k = `${m?.timestamp || ''}|${m?.summary || ''}`;
      if (!medKeySet.has(k)) { medKeySet.add(k); mergedMedHist.push(m); }
    }
    const mergedTp = _mergeTeleprompterStores(opts.localTeleprompter, remote.teleprompter_store);

    const nextSettingsTs = Math.max(localSettingsTs, remoteSettingsTs) || nowMs;
    const nextLocalState = {
      apiKey: nextApiKey,
      groqKey: nextGroqKey,
      deepgramKey: nextDgKey,
      openaiKey: nextOpenaiKey,
      claudeKey: nextClaudeKey,
      openrouterKey: nextOpenrouterKey,
      deepseekKey: nextDeepseekKey,
      aiEngine: nextAiEngine,
      model: nextGemModel,
      openaiModel: nextOpenaiModel,
      claudeModel: nextClaudeModel,
      openrouterModel: nextOpenrouterModel,
      deepseekModel: nextDeepseekModel,
      openaiBaseUrl: nextOpenaiBase,
      deepseekBaseUrl: nextDeepseekBase,
      groqSttModel: nextGroqSttModel,
      style: nextStyle,
      polishLevel: nextPolish,
      outputChineseScript: nextScript,
      targetLang: nextTargetLang,
      whisperMode: nextWhisper,
      translateBilingual: nextBilingual,
      bilingualOrder: nextBiOrder,
      settingsUpdatedAt: nextSettingsTs,
      apiKeysUpdatedAt: nextKeyTs,
      apiKeysExplicitlyCleared: nextCleared,
      customInst: nextCustomInst,
      vocab: vMerged.items,
      vocabTombstones: vMerged.tombstones,
      vocabCategoryTombstones: catTombs,
      snippets: sMerged.items,
      snippetTombstones: sMerged.tombstones,
      translationGlossary: gMerged.items,
      translationGlossaryTombstones: gMerged.tombstones,
      history: mergedHistory,
    };

    const uploadPayload = {
      ...remote,
      schema_version: SYNC_SCHEMA_VERSION,
      min_reader_schema_version: Math.max(SYNC_MIN_READER_SCHEMA_VERSION, Number(remote.min_reader_schema_version || 1)),
      settings_updated_at: nextSettingsTs,
      updated_at: nowMs,
      updated_by_device: localState.deviceId || 'WebApp',
      shared_settings: outShared,
      vocab: vMerged.items,
      vocab_tombstones: vMerged.tombstones,
      vocab_category_tombstones: catTombs,
      snippets: sMerged.items,
      snippet_tombstones: sMerged.tombstones,
      translation_glossary: gMerged.items,
      translation_glossary_tombstones: gMerged.tombstones,
      history: mergedHistory.slice(0, syncHistLimit),
      med_code_pinned: medPin.pinnedPayload,
      med_code_history: mergedMedHist.slice(0, 50),
      teleprompter_store: mergedTp,
    };

    return {
      nextLocalState,
      uploadPayload,
      remoteWins,
      medFavoritesFlat: medPin.flatList,
      medFavTombstones: medPin.pinnedPayload.tombstones,
      medHistory: mergedMedHist.slice(0, 50),
      teleprompterStore: mergedTp,
      syncHistLimit,
    };
  }

  // ---------- Browser Google Drive OAuth & 401 Silent Refresh ----------
  let tokenClient = null;
  let _silentRefreshPromise = null;
  let _lastRelayAutoCheck = 0;

  function _initTokenClient(onDone) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: state.googleClientId,
      scope: GOOGLE_SCOPES,
      callback: (resp) => onDone(resp),
    });
    return tokenClient;
  }

  function requestSilentTokenRefresh() {
    if (!window.google?.accounts?.oauth2 || !state.googleEmail) return Promise.resolve(false);
    if (_silentRefreshPromise) return _silentRefreshPromise;
    _silentRefreshPromise = new Promise((resolve) => {
      try {
        const tc = _initTokenClient((resp) => {
          _silentRefreshPromise = null;
          if (resp && resp.access_token && !resp.error) {
            state.googleToken = resp.access_token;
            state.tokenExpiresAt = Date.now() + (Number(resp.expires_in || 3500) - 60) * 1000;
            resolve(true);
          } else resolve(false);
        });
        tc.requestAccessToken({ prompt: '', hint: state.googleEmail });
      } catch { _silentRefreshPromise = null; resolve(false); }
    });
    return _silentRefreshPromise;
  }

  async function driveApiFetch(url, init = {}) {
    if (state.tokenExpiresAt && Date.now() > state.tokenExpiresAt && state.googleEmail) {
      await requestSilentTokenRefresh();
    }
    const headers = { ...(init.headers || {}), Authorization: `Bearer ${state.googleToken}` };
    let resp = await fetch(url, { ...init, headers });
    if (resp.status === 401 && state.googleEmail) {
      const ok = await requestSilentTokenRefresh();
      if (ok) {
        resp = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${state.googleToken}` } });
      }
    }
    return resp;
  }

  function onHeaderGoogleClick() {
    if (!state.googleToken) googleSignIn();
    else switchTab('sync', document.getElementById('tabBtnSync'));
  }

  function googleSignIn() {
    const rawId = (document.getElementById('googleClientIdInput')?.value || '').trim();
    state.googleClientId = (!rawId || rawId === OLD_DESKTOP_CLIENT_ID) ? DEFAULT_GOOGLE_CLIENT_ID : rawId;
    saveState();
    const st = document.getElementById('googleStatus');
    if (!window.google?.accounts?.oauth2) {
      if (st) { st.className = 'status err'; st.textContent = 'Google 登入元件尚在載入中，請稍後 2 秒再試。'; }
      return;
    }
    try {
      const tc = _initTokenClient(async (resp) => {
        if (resp.error) {
          if (st) { st.className = 'status err'; st.textContent = `Google 登入失敗（${resp.error}）。若為 origin_mismatch，請展開設定填入網頁版 OAuth Client ID。`; }
          return;
        }
        state.googleToken = resp.access_token;
        state.tokenExpiresAt = Date.now() + (Number(resp.expires_in || 3500) - 60) * 1000;
        try {
          const ui = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${state.googleToken}` } }).then(r => r.json());
          state.googleEmail = ui.email || '已登入 Google';
        } catch { state.googleEmail = '已登入 Google'; }
        updateGoogleUi();
        showToast(`已登入 ${state.googleEmail}`, 'success');
        syncWithGoogleDrive();
      });
      tc.requestAccessToken({ prompt: 'consent' });
    } catch (err) {
      if (st) { st.className = 'status err'; st.textContent = '無法啟動 Google 登入：' + err.message; }
    }
  }

  function googleSignOut() {
    state.googleToken = ''; state.googleEmail = ''; state.tokenExpiresAt = 0;
    updateGoogleUi(); showToast('已登出 Google 帳號');
  }

  function updateGoogleUi() {
    const ok = !!state.googleToken;
    const hdr = document.getElementById('hdrGoogleBtn'); if (hdr) hdr.textContent = ok ? state.googleEmail : 'Google 同步';
    const setShow = (id, s) => { const e = document.getElementById(id); if (e) e.style.display = s ? 'inline-flex' : 'none'; };
    setShow('btnGoogleLogin', !ok); setShow('btnGoogleSync', ok); setShow('btnPollRelay', ok); setShow('btnGoogleLogout', ok);
    const st = document.getElementById('googleStatus');
    if (ok && st) { st.className = 'status ok'; st.textContent = `已連線 Google 帳號：${state.googleEmail}（雲端同步 V2 已就緒）`; }
    if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
  }

  async function driveFindFile(filename) {
    const q = encodeURIComponent(`name='${filename}' and 'appDataFolder' in parents and trashed=false`);
    const res = await driveApiFetch(`${DRIVE_FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`);
    if (!res.ok) throw new Error(`Drive 查詢失敗 HTTP ${res.status}`);
    const data = await res.json();
    return data.files?.[0]?.id || null;
  }
  async function driveReadJson(fileId) {
    const res = await driveApiFetch(`${DRIVE_FILES_URL}/${fileId}?alt=media`);
    if (!res.ok) throw new Error(`Drive 讀取失敗 HTTP ${res.status}`);
    return await res.json();
  }
  async function driveUploadJson(filename, obj, fileId = null) {
    const boundary = '-------typeless_tw_' + Date.now();
    const meta = fileId ? { name: filename } : { name: filename, parents: ['appDataFolder'] };
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(obj)}\r\n--${boundary}--`;
    const url = fileId ? `${DRIVE_UPLOAD_URL}/${fileId}?uploadType=multipart` : `${DRIVE_UPLOAD_URL}?uploadType=multipart`;
    const res = await driveApiFetch(url, {
      method: fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    if (!res.ok) throw new Error(`Drive 上傳失敗 HTTP ${res.status}`);
  }

  function _readLocalMedHistMerged() {
    const read = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    const primary = read('ttw_med_code_history_v1');
    const legacy = read('ttw_web_med_code_history');
    if (legacy.length) {
      localStorage.removeItem('ttw_web_med_code_history');
      return [...primary, ...legacy];
    }
    return primary;
  }

  async function syncWithGoogleDrive() {
    if (!state.googleToken) { showToast('請先登入 Google 帳號', 'warn'); return; }
    const st = document.getElementById('googleStatus');
    if (st) { st.className = 'status'; st.textContent = '正在與 Google Drive 雙向合併（防洗空 V2 協定）...'; }
    try {
      const fid = await driveFindFile(SYNC_MAIN_FILENAME);
      const remote = fid ? await driveReadJson(fid) : {};
      if (typeof window.createLocalSnapshot === 'function') {
        try { window.createLocalSnapshot('雲端同步前自動備份'); } catch {}
      }
      const localSnap = {
        ...state,
        whisperMode: localStorage.getItem('ttw_whisper_mode') === '1',
        translateBilingual: Boolean(document.getElementById('chkBilingual')?.checked),
        bilingualOrder: localStorage.getItem('ttw_bilingual_order') === 'target_first' ? 'target_first' : 'zh_first',
      };
      const res = mergeCloudSyncPayloads(localSnap, remote, {
        isPublicPcMode: typeof isPublicPcMode !== 'undefined' && isPublicPcMode,
        syncHistoryLimit: Number(localStorage.getItem('ttw_sync_hist_limit') || '100'),
        localMedFavorites: typeof window.getWebMedFavorites === 'function' ? window.getWebMedFavorites() : [],
        localMedFavTombstones: typeof window.getWebMedFavTombstones === 'function' ? window.getWebMedFavTombstones() : {},
        localMedHistory: _readLocalMedHistMerged(),
        localTeleprompter: typeof window.exportWebTeleprompterStore === 'function' ? window.exportWebTeleprompterStore() : null,
      });
      await driveUploadJson(SYNC_MAIN_FILENAME, res.uploadPayload, fid);
      const prevModels = { gemini: state.model, openai: state.openaiModel, claude: state.claudeModel, openrouter: state.openrouterModel, deepseek: state.deepseekModel };
      Object.assign(state, res.nextLocalState);
      if (res.remoteWins && typeof setProviderModelTier === 'function') {
        const nextModels = { gemini: state.model, openai: state.openaiModel, claude: state.claudeModel, openrouter: state.openrouterModel, deepseek: state.deepseekModel };
        for (const [pid, nm] of Object.entries(nextModels)) {
          if (nm && nm !== prevModels[pid]) setProviderModelTier(pid, 'pinned');
        }
      }
      localStorage.setItem('ttw_whisper_mode', state.whisperMode ? '1' : '0');
      localStorage.setItem('ttw_bilingual_order', state.bilingualOrder === 'target_first' ? 'target_first' : 'zh_first');
      const chkBi = document.getElementById('chkBilingual');
      if (chkBi) chkBi.checked = Boolean(state.translateBilingual);
      if (typeof setOutputChineseScript === 'function') {
        setOutputChineseScript(state.outputChineseScript, { fromSync: true, silent: true });
      }
      if (typeof window.setWebMedFavorites === 'function') window.setWebMedFavorites(res.medFavoritesFlat);
      if (typeof window.setWebMedFavTombstones === 'function') window.setWebMedFavTombstones(res.medFavTombstones);
      if (typeof window.setWebMedCodeHistory === 'function') window.setWebMedCodeHistory(res.medHistory);
      if (typeof window.applyMergedTeleprompterStore === 'function') window.applyMergedTeleprompterStore(res.teleprompterStore);
      saveState(); syncUiFromState(); renderVocabAndSnippets(); renderHistory();
      if (st) {
        st.className = 'status ok';
        st.textContent = `雲端同步完成：詞庫 ${state.vocab.length} 筆、片語 ${state.snippets.length} 筆、自訂翻譯 ${(state.translationGlossary || []).length} 筆、紀錄 ${Math.min(state.history.length, res.syncHistLimit)} 筆、醫療 ${res.medHistory.length} 診、提詞機 ${res.teleprompterStore.scripts.length} 稿已對齊。`;
      }
      showToast('Google Drive 雲端同步 V2 完成', 'success');
    } catch (err) {
      if (st) { st.className = 'status err'; st.textContent = '同步失敗：' + err.message; }
      showToast('同步失敗：' + err.message, 'error');
    }
  }

  function _loadSeenRelayIds() { try { return JSON.parse(localStorage.getItem('ttw_seen_relay_ids') || '[]'); } catch { return []; } }
  function _markRelaySeen(id, txt) {
    if (!id) return;
    const list = _loadSeenRelayIds().filter(x => x !== id);
    list.unshift(id);
    localStorage.setItem('ttw_seen_relay_ids', JSON.stringify(list.slice(0, 40)));
    if (txt) {
      localStorage.setItem('ttw_last_recv_relay_txt', txt);
      localStorage.setItem('ttw_last_recv_relay_ts', String(Date.now()));
    }
  }
  async function sendRelayFromEl(elId) {
    const txt = (document.getElementById(elId)?.value || '').trim();
    return sendRelayText(txt);
  }
  async function sendRelayText(txt) {
    const clean = String(txt || '').trim();
    if (!clean) return showToast('目前沒有可傳送的文字', 'warn');
    if (!state.googleToken) {
      showToast('請先至「同步／設定／紀錄」登入 Google 帳號', 'warn');
      switchTab('sync', document.getElementById('tabBtnSync'));
      return;
    }
    const now = Date.now();
    if (clean === localStorage.getItem('ttw_last_sent_relay_txt') && (now - Number(localStorage.getItem('ttw_last_sent_relay_ts') || '0')) < 10000) {
      return showToast('剛剛已傳送過相同文字，已略過重複推送');
    }
    try {
      const rid = Math.random().toString(16).slice(2) + now.toString(16);
      const fid = await driveFindFile(SYNC_RELAY_FILENAME);
      await driveUploadJson(SYNC_RELAY_FILENAME, { id: rid, text: clean, from_device: state.deviceId, created_at: now }, fid);
      localStorage.setItem('ttw_last_sent_relay_txt', clean);
      localStorage.setItem('ttw_last_sent_relay_ts', String(now));
      _markRelaySeen(rid);
      showToast('已推送至電腦／手機，對方幾秒內將自動接收', 'success');
    } catch (err) { showToast('傳送失敗：' + err.message, 'error'); }
  }
  async function pollRelayFromDrive(silent = false) {
    if (!state.googleToken) { if (!silent) showToast('請先登入 Google 帳號', 'warn'); return; }
    try {
      const fid = await driveFindFile(SYNC_RELAY_FILENAME);
      if (!fid) { if (!silent) showToast('目前沒有其他裝置傳來的文字'); return; }
      const data = await driveReadJson(fid);
      const rid = String(data?.id || '').trim(), txt = String(data?.text || '').trim();
      if (!rid || !txt || (data.from_device && data.from_device === state.deviceId) || _loadSeenRelayIds().includes(rid)) {
        if (!silent) showToast('目前沒有尚未接收的新文字');
        return;
      }
      _markRelaySeen(rid, txt);
      const out = document.getElementById('voiceOutput');
      if (out) out.value = txt;
      switchTab('voice');
      showToast(`已接收來自 ${data.from_device || '另一裝置'} 的文字`, 'success');
    } catch (err) { if (!silent) showToast('接收失敗：' + err.message, 'error'); }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state?.googleToken && (Date.now() - _lastRelayAutoCheck) > 25000) {
        _lastRelayAutoCheck = Date.now();
        pollRelayFromDrive(true);
      }
    });
  }

  return {
    mergeCloudSyncPayloads,
    onHeaderGoogleClick,
    googleSignIn,
    googleSignOut,
    updateGoogleUi,
    syncWithGoogleDrive,
    syncGoogleDriveNow: syncWithGoogleDrive,
    sendRelayFromEl,
    sendRelayText,
    pollRelayFromDrive,
  };
});
