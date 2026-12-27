// Typeless TW Web v3.2.0 — AES-GCM Key Encryption Vault, Zero-Residue Clinic Wipe, PII Shield & Shared-Spec CJK Filters
const _WIPE_SENSITIVE_LS_KEYS = [
  'ttw_api_key_enc', 'ttw_history_v2', 'ttw_web_clip_history_v1',
  'ttw_med_code_history_v1', 'ttw_web_med_code_history', 'ttw_web_med_favs_v1', 'ttw_web_med_fav_tombs_v1',
  'ttw_web_snapshots_v1', 'ttw_teleprompter_store_v1',
  'ttw_last_sent_relay_txt', 'ttw_last_sent_relay_ts',
  'ttw_last_recv_relay_txt', 'ttw_last_recv_relay_ts', 'ttw_seen_relay_ids',
  'ttw_custom_inst', 'ttw_vocab_v2', 'ttw_snippets_v2', 'ttw_glossary_v1', 'ttw_glossary_tombs_v1',
];
const PII_SHIELD_STORAGE_KEY = 'ttw_web_pii_shield';

function isClinicalPiiShieldEnabled() {
  try { return localStorage.getItem(PII_SHIELD_STORAGE_KEY) === '1'; } catch { return false; }
}
function toggleClinicalPiiShield(checked) {
  const on = Boolean(checked);
  try { localStorage.setItem(PII_SHIELD_STORAGE_KEY, on ? '1' : '0'); } catch {}
  if (typeof showToast === 'function') {
    showToast(on ? '已啟用雲端送出前臨床個資去識別化' : '已關閉雲端送出前自動去識別化');
  }
}
function applyClinicalPiiShield(text, opts = {}) {
  const src = String(text == null ? '' : text);
  if (!src) return { text: '', redactedCount: 0, categories: [] };
  const shouldRun = Boolean(opts.force) || isClinicalPiiShieldEnabled();
  if (!shouldRun || typeof redactClinicalPii !== 'function') {
    return { text: src, redactedCount: 0, categories: [] };
  }
  const res = redactClinicalPii(src);
  if (res.redactedCount > 0 && !opts.silent && typeof showToast === 'function') {
    showToast(`已自動遮蔽 ${res.redactedCount} 筆臨床個資`, 'info');
  }
  return res;
}
async function _deriveAesKey(password, saltBytes) {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
function validateWebApiKeys() {
  const warnEl = document.getElementById('keyFormatWarn');
  const g = (id) => (document.getElementById(id)?.value || '').trim();
  const gem = g('apiKeyInput'), groq = g('webGroqKeyInput'), dg = g('webDeepgramKeyInput');
  const oai = g('webOpenaiKeyInput'), cl = g('webClaudeKeyInput'), or = g('webOpenrouterKeyInput'), ds = g('webDeepseekKeyInput');
  const errs = [];
  if (gem && (gem.startsWith('gsk_') || gem.startsWith('sk-'))) errs.push('• Gemini API Key 應為 AIza 開頭（似乎貼成 Groq 或 OpenAI Key）');
  if (groq && (groq.startsWith('AIza') || groq.startsWith('sk-'))) errs.push('• Groq Whisper Key 應為 gsk_ 開頭（可能導致 HTTP 401）');
  if (dg && (dg.startsWith('AIza') || dg.startsWith('gsk_') || dg.startsWith('sk-'))) errs.push('• Deepgram API Key 不應為 AIza / gsk_ / sk- 開頭');
  if (oai && (oai.startsWith('AIza') || oai.startsWith('gsk_') || oai.startsWith('sk-ant-') || oai.startsWith('sk-or-'))) errs.push('• OpenAI API Key 似乎貼成其他供應商金鑰');
  if (cl && !cl.startsWith('sk-ant-')) errs.push('• Claude API Key 應為 sk-ant- 開頭');
  if (or && !or.startsWith('sk-or-')) errs.push('• OpenRouter API Key 應為 sk-or- 開頭');
  if (ds && (ds.startsWith('AIza') || ds.startsWith('gsk_') || ds.startsWith('sk-ant-'))) errs.push('• DeepSeek API Key 似乎貼成其他供應商金鑰');
  if (warnEl) {
    warnEl.style.display = errs.length ? 'block' : 'none';
    warnEl.innerHTML = errs.length ? ('<b>API Key 格式提醒（防 HTTP 401）：</b><br>' + errs.map(esc).join('<br>')) : '';
  }
  return errs;
}
const _VAULT_KEY_SLOTS = [
  ['apiKey', 'apiKeyInput', 'ttw_api_key', 'ttw_api_key_session'],
  ['groqKey', 'webGroqKeyInput', 'ttw_groq_key', 'ttw_groq_key_session'],
  ['deepgramKey', 'webDeepgramKeyInput', 'ttw_deepgram_key', 'ttw_deepgram_key_session'],
  ['openaiKey', 'webOpenaiKeyInput', 'ttw_openai_key', 'ttw_openai_key_session'],
  ['claudeKey', 'webClaudeKeyInput', 'ttw_claude_key', 'ttw_claude_key_session'],
  ['openrouterKey', 'webOpenrouterKeyInput', 'ttw_openrouter_key', 'ttw_openrouter_key_session'],
  ['deepseekKey', 'webDeepseekKeyInput', 'ttw_deepseek_key', 'ttw_deepseek_key_session'],
];
async function encryptWebApiKeyWithPassword() {
  const bundleObj = {};
  let hasAny = false;
  for (const [f, inpId] of _VAULT_KEY_SLOTS) {
    const val = (document.getElementById(inpId)?.value || state[f] || '').trim();
    bundleObj[f] = val;
    if (val) hasAny = true;
  }
  if (!hasAny) return TypelessWebModal.alert('尚未填入金鑰', '請先填入至少一組 API Key 後再設定加密密碼。');
  const pw = await TypelessWebModal.prompt(
    '密碼加密儲存 API Key',
    '請設定一組短密碼來以 AES-GCM 256-bit 加密儲存所有 API Key（輸入全程遮罩保護）：',
    { password: true, placeholder: '輸入加密密碼', confirmText: '加密儲存' }
  );
  if (!pw || !pw.trim()) return;
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await _deriveAesKey(pw.trim(), salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode(JSON.stringify(bundleObj)));
    const pack = { salt: btoa(String.fromCharCode(...salt)), iv: btoa(String.fromCharCode(...iv)), ct: btoa(String.fromCharCode(...new Uint8Array(ct))) };
    localStorage.setItem('ttw_api_key_enc', JSON.stringify(pack));
    for (const [f, , lk, sk] of _VAULT_KEY_SLOTS) {
      localStorage.removeItem(lk);
      sessionStorage.setItem(sk, bundleObj[f]);
      state[f] = bundleObj[f];
    }
    const btn = document.getElementById('btnUnlockEncKey');
    if (btn) btn.style.display = 'inline-flex';
    showToast('已使用 AES-GCM 256-bit 加密儲存全部供應商 API Key', 'success');
  } catch (e) {
    await TypelessWebModal.alert('加密失敗', String(e.message || e));
  }
}
async function unlockEncryptedWebKey() {
  const rawPack = localStorage.getItem('ttw_api_key_enc');
  if (!rawPack) return;
  const pw = await TypelessWebModal.prompt(
    '解鎖加密金鑰',
    '請輸入密碼以解鎖本機 AES-GCM 加密的 API Key（忘記密碼可按取消後點「清除金鑰」重設）：',
    { password: true, placeholder: '輸入解鎖密碼', confirmText: '解鎖' }
  );
  if (!pw) return;
  try {
    const pack = JSON.parse(rawPack);
    const b2u = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
    const aesKey = await _deriveAesKey(pw.trim(), b2u(pack.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b2u(pack.iv) }, aesKey, b2u(pack.ct));
    const decoded = new TextDecoder().decode(pt).trim();
    if (decoded.startsWith('{')) {
      const obj = JSON.parse(decoded);
      for (const [f, , , sk] of _VAULT_KEY_SLOTS) { state[f] = String(obj[f] || '').trim(); sessionStorage.setItem(sk, state[f]); }
    } else { state.apiKey = decoded; sessionStorage.setItem('ttw_api_key_session', decoded); }
    syncUiFromState();
    showToast('已解鎖所有 API Key，可立即開始使用', 'success');
  } catch {
    showToast('密碼錯誤，無法解鎖金鑰', 'error');
  }
}
function togglePublicPcMode() {
  const chk = document.getElementById('chkPublicPcMode');
  isPublicPcMode = !!(chk && chk.checked);
  if (isPublicPcMode) {
    sessionStorage.setItem('ttw_public_pc', '1');
    localStorage.removeItem('ttw_api_key_enc');
    for (const [f, , lk, sk] of _VAULT_KEY_SLOTS) { localStorage.removeItem(lk); if (state[f]) sessionStorage.setItem(sk, state[f]); }
    showToast('已開啟公用電腦模式：關閉分頁即自動銷毀金鑰，同步亦絕不覆蓋雲端金鑰', 'warn');
  } else {
    sessionStorage.removeItem('ttw_public_pc'); localStorage.removeItem('ttw_public_pc');
    saveState();
    showToast('已關閉公用電腦模式');
  }
}
function performZeroResidueWebWipe() {
  const st = (typeof state !== 'undefined' && state) ? state : ((typeof window !== 'undefined' && window.state) ? window.state : null);
  for (const [f, , lk, sk] of _VAULT_KEY_SLOTS) {
    if (st) st[f] = '';
    try { localStorage.removeItem(lk); } catch {}
    try { sessionStorage.removeItem(sk); } catch {}
  }
  if (st) {
    st.history = [];
    st.vocab = [];
    st.snippets = [];
    st.translationGlossary = [];
    st.translationGlossaryTombstones = {};
    st.customInst = '';
    st.lastOutput = '';
    st.prevOutput = '';
    st.pendingLearn = null;
    st.googleToken = '';
    st.googleEmail = '';
    st.tokenExpiresAt = 0;
  }
  for (const k of _WIPE_SENSITIVE_LS_KEYS) {
    try { localStorage.removeItem(k); } catch {}
  }
  try { sessionStorage.clear(); } catch {}
  if (typeof WebStorageVault !== 'undefined' && WebStorageVault.idbDel) {
    ['ttw_history_v2', 'ttw_vocab_v2', 'ttw_snippets_v2'].forEach((k) => {
      try { WebStorageVault.idbDel(k).catch(() => {}); } catch {}
    });
  }
  if (typeof window !== 'undefined') {
    if (typeof window.setWebMedFavorites === 'function') window.setWebMedFavorites([]);
    if (typeof window.setWebMedFavTombstones === 'function') window.setWebMedFavTombstones({});
    if (typeof window.setWebMedCodeHistory === 'function') window.setWebMedCodeHistory([]);
    if (typeof window.clearAllWebClipboard === 'function') window.clearAllWebClipboard();
    if (typeof window.resetWebTeleprompterStore === 'function') window.resetWebTeleprompterStore();
  }
  if (typeof document !== 'undefined') {
    ['voiceOutput', 'medPredictInput', 'interpOutA', 'interpOutB', 'fileOutput', 'zhuyinInput', 'prompterEditor', 'customInstInput'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const medRes = document.getElementById('medPredictResult');
    if (medRes) medRes.innerHTML = '';
    const medQuick = document.getElementById('medOfflineQuickBox');
    if (medQuick) { medQuick.innerHTML = ''; medQuick.style.display = 'none'; }
  }
  if (typeof syncUiFromState === 'function') try { syncUiFromState(); } catch {}
  if (typeof updateGoogleUi === 'function') try { updateGoogleUi(); } catch {}
  if (typeof renderVocabAndSnippets === 'function') try { renderVocabAndSnippets(); } catch {}
  if (typeof renderHistory === 'function') try { renderHistory(); } catch {}
  if (typeof renderWebClipboard === 'function') try { renderWebClipboard(); } catch {}
  if (typeof renderLocalSnapshots === 'function') try { renderLocalSnapshots(); } catch {}
}

async function wipeWebKeysAndData() {
  const ok = await TypelessWebModal.confirm(
    '立即清除金鑰與所有敏感紀錄',
    '確定要抹除此瀏覽器中的所有 API 金鑰、登入狀態、語音與剪貼簿歷史、50 診醫療紀錄、提詞講稿與本機快照嗎？',
    { confirmText: '立即抹除', cancelText: '取消', danger: true }
  );
  if (!ok) return;
  performZeroResidueWebWipe();
  showToast('已安全抹除本瀏覽器全部金鑰與敏感紀錄', 'success');
}

function normalizeCjkSpacing(text) {
  if (!text) return '';
  let s = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const cjk = '[\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff]';
  const cjkPunct = '[，。？！、：；（）「」『』《》〈〉【】—…]';
  for (let i = 0; i < 3; i++) {
    s = s.replace(new RegExp(`(${cjk})[ \\t\\u3000]+(${cjk})`, 'g'), '$1$2');
    s = s.replace(new RegExp(`(${cjkPunct})[ \\t\\u3000]+(${cjk}|${cjkPunct})`, 'g'), '$1$2');
    s = s.replace(new RegExp(`(${cjk}|${cjkPunct})[ \\t\\u3000]+(${cjkPunct})`, 'g'), '$1$2');
  }
  return s.replace(/([^\n \t])[ \t]{2,}/g, '$1 ').trim();
}
function filterHallucination(text) {
  const clean = normalizeCjkSpacing(text);
  if (!clean) return '';
  const spec = (typeof window !== 'undefined' && window.SHARED_SPEC)
    || (typeof globalThis !== 'undefined' && globalThis.SHARED_SPEC)
    || (typeof require === 'function' ? require('./shared-spec-data.js') : null);
  const noSpeech = String(spec?.NO_SPEECH_TOKEN || '[[NO_SPEECH]]');
  if (clean.includes(noSpeech)) return '';
  const flat = clean.toLowerCase().replace(/[\s，。？！、：；,.?!'"()（）【】\-_]/g, '');
  if (!flat) return '';
  if (typeof HALLUCINATIONS !== 'undefined' && HALLUCINATIONS.has(flat)) return '';
  if (Array.isArray(spec?.HALLUCINATION_EXACT)) {
    for (const item of spec.HALLUCINATION_EXACT) {
      const f = String(item || '').toLowerCase().replace(/[\s，。？！、：；,.?!'"()（）【】\-_]/g, '');
      if (f && flat === f) return '';
    }
  }
  if (Array.isArray(spec?.HALLUCINATION_SUBSTRINGS)) {
    const low = clean.toLowerCase();
    for (const sub of spec.HALLUCINATION_SUBSTRINGS) {
      const s = String(sub || '').trim().toLowerCase();
      if (s && low.includes(s)) return '';
    }
  }
  return clean;
}
function joinTranscriptSegments(parts) {
  let out = '';
  for (const raw of parts) {
    const seg = (raw || '').trim();
    if (!seg) continue;
    if (out) {
      const last = out[out.length - 1], first = seg[0];
      const asciiAlnum = c => /[A-Za-z0-9]/.test(c);
      if ((asciiAlnum(last) && asciiAlnum(first)) || ('.?!,;:'.includes(last) && first.charCodeAt(0) < 128)) out += ' ';
    }
    out += seg;
  }
  return normalizeCjkSpacing(out);
}
function extractVocabCorrections(original, edited) {
  const a = (original || '').trim(), b = (edited || '').trim();
  if (!a || !b || a === b) return [];
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let sA = a.length - 1, sB = b.length - 1;
  while (sA >= p && sB >= p && a[sA] === b[sB]) { sA--; sB--; }
  const leftCtx = a.slice(Math.max(0, p - 1), p);
  let wrong = a.slice(p, sA + 1).trim(), right = b.slice(p, sB + 1).trim();
  if (!wrong || !right || wrong === right) return [];
  if (wrong.length === 1 && right.length === 1 && /[\u4e00-\u9fff]/.test(wrong)) {
    const extR = a.slice(sA + 1, Math.min(a.length, sA + 3)).replace(/[，。？！、：；\s].*$/, '');
    if (extR) { wrong += extR; right += extR; }
    else if (leftCtx && /[\u4e00-\u9fff]/.test(leftCtx)) { wrong = leftCtx + wrong; right = leftCtx + right; }
  }
  return (wrong.length > 14 || right.length > 14) ? [] : [[wrong, right]];
}

// ---------- Full 6-Provider Backup JSON Export / Import ----------
function buildWebBackupPayload() {
  let tiers = {};
  try { tiers = JSON.parse(localStorage.getItem('ttw_model_tiers_v1') || '{}'); } catch {}
  return {
    schema_version: 1,
    exported_at: Date.now(),
    provider: state.aiEngine || 'gemini',
    providers: {
      gemini: { api_key: state.apiKey || '', model: state.model || 'gemini-flash-latest', base_url: '' },
      groq: { api_key: state.groqKey || '', model: state.groqModel || 'llama-3.3-70b-versatile', base_url: '' },
      openai: { api_key: state.openaiKey || '', model: state.openaiModel || 'gpt-4o-mini', base_url: state.openaiBaseUrl || '' },
      claude: { api_key: state.claudeKey || '', model: state.claudeModel || 'claude-sonnet-4-5', base_url: '' },
      openrouter: { api_key: state.openrouterKey || '', model: state.openrouterModel || 'deepseek/deepseek-chat-v3-0324:free', base_url: '' },
      deepseek: { api_key: state.deepseekKey || '', model: state.deepseekModel || 'deepseek-chat', base_url: state.deepseekBaseUrl || '' },
    },
    custom_stt_api_key: state.groqKey || '',
    custom_stt_model: state.groqSttModel || 'whisper-large-v3-turbo',
    deepgram_api_key: state.deepgramKey || '',
    model_tiers: tiers,
    style_preset: state.style,
    polish_level: state.polishLevel || 'medium',
    output_chinese_script: state.outputChineseScript === 'simplified' ? 'simplified' : 'traditional',
    translate_target_lang: state.targetLang === 'nan_tw' ? 'taiwanese' : state.targetLang,
    custom_instruction: state.customInst,
    vocab: state.vocab,
    snippets: state.snippets,
    translation_glossary: state.translationGlossary || [],
    translation_glossary_tombstones: state.translationGlossaryTombstones || {},
    med_code_pinned: typeof window.getWebMedFavorites === 'function' ? window.getWebMedFavorites() : [],
    teleprompter_store: typeof window.exportWebTeleprompterStore === 'function' ? window.exportWebTeleprompterStore() : null,
  };
}
function applyWebBackupObject(obj) {
  const ss = obj.shared_settings || obj;
  const provs = ss.providers || {};
  let keysUpdated = false;
  const adoptKey = (field, val) => {
    const clean = String(val || '').trim();
    if (clean && clean !== state[field]) { state[field] = clean; keysUpdated = true; }
  };
  adoptKey('apiKey', provs.gemini?.api_key || obj.api_key);
  adoptKey('groqKey', provs.groq?.api_key || ss.custom_stt_api_key);
  adoptKey('deepgramKey', ss.deepgram_api_key);
  adoptKey('openaiKey', provs.openai?.api_key);
  adoptKey('claudeKey', provs.claude?.api_key);
  adoptKey('openrouterKey', provs.openrouter?.api_key);
  adoptKey('deepseekKey', provs.deepseek?.api_key);
  if (keysUpdated) { state.apiKeysUpdatedAt = Date.now(); state.apiKeysExplicitlyCleared = false; }
  if (ss.provider && ['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek'].includes(ss.provider)) state.aiEngine = ss.provider;
  if (provs.gemini?.model) state.model = normalizeWebModel(provs.gemini.model);
  if (provs.groq?.model) state.groqModel = provs.groq.model;
  if (provs.openai?.model) state.openaiModel = provs.openai.model;
  if (provs.openai?.base_url) state.openaiBaseUrl = provs.openai.base_url;
  if (provs.claude?.model) state.claudeModel = provs.claude.model;
  if (provs.openrouter?.model) state.openrouterModel = provs.openrouter.model;
  if (provs.deepseek?.model) state.deepseekModel = provs.deepseek.model;
  if (provs.deepseek?.base_url) state.deepseekBaseUrl = provs.deepseek.base_url;
  if (ss.custom_stt_model) state.groqSttModel = ss.custom_stt_model;
  if (ss.model_tiers && typeof ss.model_tiers === 'object') {
    try { localStorage.setItem('ttw_model_tiers_v1', JSON.stringify(ss.model_tiers)); } catch {}
  }
  if (ss.style_preset) state.style = ss.style_preset;
  if (ss.polish_level && ['verbatim', 'light', 'medium', 'heavy'].includes(ss.polish_level)) state.polishLevel = ss.polish_level;
  if (ss.output_chinese_script === 'simplified' || ss.output_chinese_script === 'traditional') {
    state.outputChineseScript = ss.output_chinese_script;
    if (typeof setOutputChineseScript === 'function') setOutputChineseScript(ss.output_chinese_script, { fromSync: true, silent: true });
  }
  if (ss.translate_target_lang) state.targetLang = ss.translate_target_lang === 'taiwanese' ? 'nan_tw' : ss.translate_target_lang;
  if (typeof ss.custom_instruction === 'string') state.customInst = ss.custom_instruction;
  const restoreNow = Date.now();
  if (Array.isArray(obj.vocab)) obj.vocab.forEach(v => upsertVocab(v.term || '', v.aliases || '', v.category || ''));
  if (Array.isArray(obj.snippets)) {
    if (!state.snippetTombstones || typeof state.snippetTombstones !== 'object') state.snippetTombstones = {};
    const ex = new Set(state.snippets.map(s => String(s.trigger || '').trim().toLowerCase()));
    obj.snippets.forEach((s) => {
      const trg = String(s?.trigger || '').trim();
      const sKey = trg.toLowerCase();
      if (!trg) return;
      delete state.snippetTombstones[sKey];
      if (!ex.has(sKey)) {
        ex.add(sKey);
        state.snippets.push({ ...s, trigger: trg, updated_at: Math.max(Number(s?.updated_at || 0), restoreNow) });
      }
    });
  }
  if (Array.isArray(obj.translation_glossary)) {
    if (!Array.isArray(state.translationGlossary)) state.translationGlossary = [];
    if (!state.translationGlossaryTombstones || typeof state.translationGlossaryTombstones !== 'object') state.translationGlossaryTombstones = {};
    const seenG = new Set(state.translationGlossary.map(g => normalizeGlossaryKey(g.target_lang, g.source)));
    obj.translation_glossary.forEach((g) => {
      const src = String(g?.source || '').trim(), tgt = String(g?.target || '').trim();
      const lang = normalizeGlossaryLang(g?.target_lang);
      const k = normalizeGlossaryKey(lang, src);
      if (src && tgt && k) {
        delete state.translationGlossaryTombstones[k];
        if (!seenG.has(k)) {
          seenG.add(k);
          state.translationGlossary.push({ source: src, target: tgt, target_lang: lang, aliases: String(g?.aliases || '').trim(), updated_at: Math.max(Number(g?.updated_at || 0), restoreNow) });
        }
      }
    });
  }
  if (Array.isArray(obj.med_code_pinned) && typeof window.setWebMedFavorites === 'function') {
    const curFavs = typeof window.getWebMedFavorites === 'function' ? window.getWebMedFavorites() : [];
    const seen = new Set(curFavs.map(x => `${x.type}:${x.code}`));
    const merged = [...curFavs];
    obj.med_code_pinned.forEach(x => { if (x?.code && !seen.has(`${x.type || 'icd'}:${x.code}`)) merged.push(x); });
    window.setWebMedFavorites(merged);
  }
  if (obj.teleprompter_store && typeof window.applyMergedTeleprompterStore === 'function') {
    window.applyMergedTeleprompterStore(obj.teleprompter_store);
  }
}
function exportBackupJson() {
  downloadTextFile('typeless_tw_backup.json', JSON.stringify(buildWebBackupPayload(), null, 2));
}
function importBackupJsonFile(f) {
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      applyWebBackupObject(JSON.parse(r.result));
      saveState(); syncUiFromState(); renderVocabAndSnippets();
      showToast(`匯入成功，目前詞庫共 ${state.vocab.length} 筆`, 'success');
    } catch (e) { showToast('備份檔格式錯誤：' + e.message, 'error'); }
  };
  r.readAsText(f);
}
function importBackupJson(ev) { importBackupJsonFile(ev?.target?.files?.[0]); }

// ---------- Custom Translation Glossary Core (Shared Golden Vectors Parity) ----------
const _GL_ZH_LANGS = new Set(['zh_tw', 'zh_cn', 'yue', 'nan_tw', 'taiwanese', 'hak_tw']);
const _GL_BULLET_RE = /^\s*(?:[*•\-–—]+|\d+[.)、．])\s*/;
const _GL_COMMENT_RE = /^\s*(?:#|\/\/)/;
const _GL_ASSIGN_SEPS = ['＝', '=', '→', '->', '=>'];

function normalizeGlossaryLang(langId) {
  const raw = String(langId || '').trim().toLowerCase();
  if (!raw || raw === '*' || raw === 'all' || raw === 'any') return 'all';
  if (raw === 'nan_tw') return 'taiwanese';
  if (raw === 'zh-tw' || raw === 'zh_tw' || raw === 'zh-hant') return 'zh_tw';
  if (raw === 'zh-cn' || raw === 'zh_cn' || raw === 'zh-hans') return 'zh_cn';
  return raw;
}
function normalizeGlossaryKey(targetLang, source) {
  const src = String(source || '').trim().toLowerCase();
  return src ? `${normalizeGlossaryLang(targetLang)}::${src}` : '';
}
function normalizeGlossaryTombstoneKey(rawKey) {
  const t = String(rawKey || '').trim();
  if (!t) return '';
  const idx = t.indexOf('::');
  return idx >= 0 ? normalizeGlossaryKey(t.slice(0, idx), t.slice(idx + 2)) : normalizeGlossaryKey('all', t);
}
function parseBulkGlossaryText(rawText, defaultLangId = 'all', nowMs = Date.now()) {
  const defLang = normalizeGlossaryLang(defaultLangId);
  const out = [];
  for (const rawLine of String(rawText || '').split(/\r?\n/)) {
    if (_GL_COMMENT_RE.test(rawLine)) continue;
    const cleaned = rawLine.replace(_GL_BULLET_RE, '').trim();
    if (!cleaned) continue;
    let parts = ['', '', '', ''];
    if (cleaned.includes('|')) parts = cleaned.split('|').map(s => s.trim());
    else if (cleaned.includes('\t')) parts = cleaned.split('\t').map(s => s.trim());
    else {
      let bestPos = -1, bestSep = '';
      for (const sep of _GL_ASSIGN_SEPS) {
        const pos = cleaned.indexOf(sep);
        if (pos > 0 && (bestPos === -1 || pos < bestPos || (pos === bestPos && sep.length > bestSep.length))) {
          bestPos = pos; bestSep = sep;
        }
      }
      if (bestPos > 0) parts = [cleaned.slice(0, bestPos).trim(), cleaned.slice(bestPos + bestSep.length).trim(), '', ''];
    }
    const src = String(parts[0] || '').trim(), tgt = String(parts[1] || '').trim();
    if (!src || !tgt) continue;
    const effLang = String(parts[3] || '').trim() ? normalizeGlossaryLang(parts[3]) : defLang;
    out.push({ source: src, target: tgt, target_lang: effLang, aliases: String(parts[2] || '').trim(), updated_at: Math.max(0, Number(nowMs) || 0) });
  }
  return out;
}
function filterGlossaryForLang(entries, targetLangId, draftText = '', topK = 80) {
  if (!Array.isArray(entries) || !entries.length) return [];
  const effLang = normalizeGlossaryLang(targetLangId);
  const bySrc = new Map();
  for (const e of entries) {
    const src = String(e?.source || '').trim(), tgt = String(e?.target || '').trim();
    if (!src || !tgt) continue;
    const el = normalizeGlossaryLang(e?.target_lang);
    if (effLang !== 'all' && el !== effLang && el !== 'all') continue;
    const sk = src.toLowerCase(), prev = bySrc.get(sk);
    const norm = { source: src, target: tgt, target_lang: el, aliases: String(e?.aliases || '').trim(), updated_at: Number(e?.updated_at || 0) };
    if (!prev || (prev.target_lang === 'all' && el !== 'all') || (prev.target_lang === el && norm.updated_at >= prev.updated_at)) bySrc.set(sk, norm);
  }
  const cmp = (a, b) => b.source.length - a.source.length || a.source.toLowerCase().localeCompare(b.source.toLowerCase());
  let list = Array.from(bySrc.values());
  if (draftText && topK > 0 && list.length > topK) {
    const dl = String(draftText).toLowerCase();
    const hits = [], rest = [];
    for (const e of list) {
      const alHit = e.aliases && e.aliases.split(/[,，、；;/]+/).some(a => a.trim() && dl.includes(a.trim().toLowerCase()));
      (dl.includes(e.source.toLowerCase()) || alHit ? hits : rest).push(e);
    }
    list = [...hits.sort(cmp), ...rest.sort(cmp)];
  } else list.sort(cmp);
  return topK > 0 ? list.slice(0, topK) : list;
}
function findGlossaryMatches(text, entries, targetLangId, reverse = false) {
  const s = String(text || '');
  if (!s || !Array.isArray(entries) || !entries.length) return [];
  const scoped = filterGlossaryForLang(entries, targetLangId, '', 0);
  const pats = [];
  for (const e of scoped) {
    if (reverse) pats.push({ pat: e.target, rep: e.source, ascii: /^[\x00-\x7F]*$/.test(e.target) });
    else {
      pats.push({ pat: e.source, rep: e.target, ascii: /^[\x00-\x7F]*$/.test(e.source) });
      for (const a of String(e.aliases || '').split(/[,，、；;/]+/)) {
        const ac = a.trim(); if (ac) pats.push({ pat: ac, rep: e.target, ascii: /^[\x00-\x7F]*$/.test(ac) });
      }
    }
  }
  pats.sort((a, b) => b.pat.length - a.pat.length || a.pat.toLowerCase().localeCompare(b.pat.toLowerCase()));
  const low = s.toLowerCase(), occ = new Array(s.length).fill(false), hits = [];
  const isWord = (c) => /[A-Za-z0-9_]/.test(c);
  for (const p of pats) {
    const pl = p.pat.toLowerCase();
    if (!pl) continue;
    let pos = 0;
    while (pos <= low.length - pl.length) {
      const idx = low.indexOf(pl, pos);
      if (idx < 0) break;
      const end = idx + pl.length;
      const boundOk = !p.ascii || ((idx === 0 || !isWord(s[idx - 1])) && (end === s.length || !isWord(s[end])));
      let free = boundOk;
      if (free) { for (let k = idx; k < end; k++) { if (occ[k]) { free = false; break; } } }
      if (free) { for (let k = idx; k < end; k++) occ[k] = true; hits.push([idx, s.slice(idx, end), p.rep]); pos = end; }
      else pos = idx + 1;
    }
  }
  return hits.sort((a, b) => a[0] - b[0]).map(([, m, r]) => [m, r]);
}
function buildGlossaryPrompt(targetLangId, sourceLangId = '', draftText = '') {
  const entries = (typeof state !== 'undefined' && Array.isArray(state?.translationGlossary)) ? state.translationGlossary : [];
  if (!entries.length) return '';
  const tgtL = normalizeGlossaryLang(targetLangId), srcL = sourceLangId ? normalizeGlossaryLang(sourceLangId) : '';
  const reverse = Boolean(srcL && !_GL_ZH_LANGS.has(srcL) && _GL_ZH_LANGS.has(tgtL));
  const scoped = filterGlossaryForLang(entries, reverse ? srcL : tgtL, draftText, 80);
  if (!scoped.length) return '';
  if (reverse) {
    const rev = scoped.slice().sort((a, b) => b.target.length - a.target.length || a.target.toLowerCase().localeCompare(b.target.toLowerCase()));
    return `\nCustom Translation Glossary — Reverse (Whole-Word Match, Longest First):\n${rev.map(e => `- "${e.target}" → ${e.source}`).join('\n')}`;
  }
  return `\n【最高優先】自訂翻譯對照表（遇到重疊詞組必須優先匹配較長完整詞組）：\n${scoped.map(e => `- 「${e.source}」${e.aliases ? `（別名：${e.aliases}）` : ''} → ${e.target}`).join('\n')}`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    _VAULT_KEY_SLOTS,
    _WIPE_SENSITIVE_LS_KEYS,
    isClinicalPiiShieldEnabled,
    toggleClinicalPiiShield,
    applyClinicalPiiShield,
    performZeroResidueWebWipe,
    normalizeCjkSpacing,
    filterHallucination,
    joinTranscriptSegments,
    extractVocabCorrections,
    buildWebBackupPayload,
    applyWebBackupObject,
    normalizeGlossaryLang,
    normalizeGlossaryKey,
    normalizeGlossaryTombstoneKey,
    parseBulkGlossaryText,
    filterGlossaryForLang,
    findGlossaryMatches,
    buildGlossaryPrompt,
  };
}
