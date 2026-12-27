// Typeless TW Web v3.2.0 — Core State, 25 Clean Languages, AES-GCM Vault, Full Backup I/O & PWA Deep Links
const LANGUAGES = [
  { id: 'nan_tw', label: '台灣台語（媠聲真人發音）', bcp47: 'nan-TW', prompt: 'natural colloquial Taiwanese Hokkien (台灣台語). Output TWO lines ONLY: Line 1 is standard MOE Taiwanese Hanzi (教育部台灣台語漢字); Line 2 is the exact corresponding MOE Tâi-lô Romanization (臺羅拼音 with tone diacritics) for SuiSiann TTS.' },
  { id: 'hak_tw', label: '台灣客語（四縣／海陸腔）', bcp47: 'zh-TW', prompt: 'authentic natural Taiwanese Hakka (台灣客家話，以四縣腔為主). Output TWO lines ONLY: Line 1 is standard MOE Taiwanese Hakka Hanzi (教育部臺灣客家語推薦用字); Line 2 is the corresponding MOE Hakka Pinyin (客語拼音).' },
  { id: 'en', label: '英文（English）', bcp47: 'en-US', prompt: 'natural idiomatic English' },
  { id: 'ja', label: '日文（日本語）', bcp47: 'ja-JP', prompt: 'natural polite Japanese' },
  { id: 'ko', label: '韓文（한국어）', bcp47: 'ko-KR', prompt: 'natural polite Korean' },
  { id: 'yue', label: '粵語／廣東話（香港繁體）', bcp47: 'zh-HK', prompt: 'natural Hong Kong Cantonese (Traditional Chinese)' },
  { id: 'zh_cn', label: '簡體中文（简体中文）', bcp47: 'zh-CN', prompt: 'natural Mainland Simplified Chinese' },
  { id: 'id', label: '印尼文（Bahasa Indonesia）', bcp47: 'id-ID', prompt: 'natural polite Indonesian' },
  { id: 'ms', label: '馬來文（Bahasa Melayu）', bcp47: 'ms-MY', prompt: 'natural polite Malaysian Malay' },
  { id: 'vi', label: '越南文（Tiếng Việt）', bcp47: 'vi-VN', prompt: 'natural polite Vietnamese' },
  { id: 'th', label: '泰文（ภาษาไทย）', bcp47: 'th-TH', prompt: 'natural polite Thai' },
  { id: 'tl', label: '菲律賓文／他加祿語（Filipino）', bcp47: 'fil-PH', prompt: 'natural polite Filipino (Tagalog)' },
  { id: 'my', label: '緬甸文（မြန်မာဘာသာ）', bcp47: 'my-MM', prompt: 'natural polite Burmese (Myanmar script)' },
  { id: 'km', label: '柬埔寨文／高棉語（ភាសាខ្មែរ）', bcp47: 'km-KH', prompt: 'natural polite Khmer (Cambodian script)' },
  { id: 'hi', label: '印度文／印地語（हिन्दी）', bcp47: 'hi-IN', prompt: 'natural polite Hindi (Devanagari script)' },
  { id: 'fr', label: '法文（Français）', bcp47: 'fr-FR', prompt: 'natural polite French' },
  { id: 'de', label: '德文（Deutsch）', bcp47: 'de-DE', prompt: 'natural standard German' },
  { id: 'es', label: '西班牙文（Español）', bcp47: 'es-ES', prompt: 'natural international Spanish' },
  { id: 'it', label: '義大利文（Italiano）', bcp47: 'it-IT', prompt: 'natural polite Italian' },
  { id: 'pt', label: '葡萄牙文（Português）', bcp47: 'pt-BR', prompt: 'natural polite Portuguese' },
  { id: 'ru', label: '俄文（Русский）', bcp47: 'ru-RU', prompt: 'natural polite Russian' },
  { id: 'nl', label: '荷蘭文（Nederlands）', bcp47: 'nl-NL', prompt: 'natural polite standard Dutch' },
  { id: 'tr', label: '土耳其文（Türkçe）', bcp47: 'tr-TR', prompt: 'natural polite standard Turkish' },
  { id: 'ar', label: '阿拉伯文（العربية）', bcp47: 'ar-SA', prompt: 'clear polite Modern Standard Arabic' },
  { id: 'zh_tw', label: '台灣繁體中文', bcp47: 'zh-TW', prompt: 'natural Traditional Chinese (Taiwan zh-TW)' },
];

const STYLE_MAP = {
  natural: '自然日常：順暢自然、不生硬、不誇張的台灣日常繁體中文口吻。',
  casual_chat: '輕鬆聊天：親切口語、短句好讀、溫暖有溫度，適合 LINE 訊息或社群互動，絕不官腔。',
  concise_bullets: '重點條列：去蕪存菁，若包含多個項目、清單或步驟，自動換行整理成清楚的條列或編號清單。',
  polite_business: '禮貌商務：委婉得體、有禮貌、結構清楚，適合 Email、公事協調與正式請託。',
  warm_explain: '溫暖好懂：用淺顯白話把複雜事情講清楚，口吻溫和有耐心，適合衛教、教學或跟長輩說明。',
  medical_formal: '專業正式：精準、客觀、有條理的醫療與正式書面語氣，保留正確專業術語與英文縮寫。',
  formal: '禮貌商務：委婉得體、有禮貌、結構清楚的台灣繁體中文書面語。',
  casual: '輕鬆聊天：親切自然、輕鬆好讀的台灣繁體中文口語風格。',
  concise: '重點條列：極度精簡、重點明確，必要時使用短句與條列。',
  medical: '專業正式：台灣臨床醫療專業用語風格，精準保留醫學術語與數據單位。',
};

const HALLUCINATIONS = new Set([
  '謝謝觀看', '感謝觀看', '謝謝收看', '感謝收看', '請訂閱', '訂閱頻道',
  '字幕由社區提供', '字幕由amaraorg社區提供', '中文字幕', 'subtitlesbytheamaraorgcommunity',
  'thankyouforwatching', 'thanksforwatching', 'pleasesubscribe', 'you',
]);

const GEMINI_LIVE_WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const GEMINI_LIVE_MODELS = ['models/gemini-transcribe-live-1', 'models/gemini-3.5-transcribe-live', 'models/gemini-3.8-live'];
const SYNC_MAIN_FILENAME = 'typeless_tw_sync_v1.json';
const SYNC_RELAY_FILENAME = 'typeless_tw_relay_v1.json';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';
const OLD_DESKTOP_CLIENT_ID = '879841775357-rfthgl8r8f56krr2uh68tfbid3od9tui.apps.googleusercontent.com';
const DEFAULT_GOOGLE_CLIENT_ID = '879841775357-9ed20q5rigk525tahr0cvd07bnk9mofr.apps.googleusercontent.com';
const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;

const _qrImportedOnBoot = (typeof consumeSessionHashOnBoot === 'function') ? consumeSessionHashOnBoot() : false;

function normalizeWebModel(m) {
  const clean = String(m || '').trim().replace(/^models\//, '');
  return MODEL_ID_RE.test(clean) ? clean : 'gemini-flash-latest';
}
function loadWebGoogleClientId() {
  const saved = (localStorage.getItem('ttw_google_client_id') || '').trim();
  return (!saved || saved === OLD_DESKTOP_CLIENT_ID) ? DEFAULT_GOOGLE_CLIENT_ID : saved;
}
function loadJson(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function migrateOldVocab() {
  const old = (localStorage.getItem('ttw_vocab') || '').trim();
  if (!old) return [];
  return old.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(t => ({ term: t, aliases: '', category: '', updated_at: Date.now() }));
}

let isPublicPcMode = sessionStorage.getItem('ttw_public_pc') === '1' || localStorage.getItem('ttw_public_pc') === '1';
let state = {
  apiKey: sessionStorage.getItem('ttw_api_key_session') || localStorage.getItem('ttw_api_key') || '',
  groqKey: sessionStorage.getItem('ttw_groq_key_session') || localStorage.getItem('ttw_groq_key') || '',
  deepgramKey: sessionStorage.getItem('ttw_deepgram_key_session') || localStorage.getItem('ttw_deepgram_key') || '',
  openaiKey: sessionStorage.getItem('ttw_openai_key_session') || localStorage.getItem('ttw_openai_key') || '',
  claudeKey: sessionStorage.getItem('ttw_claude_key_session') || localStorage.getItem('ttw_claude_key') || '',
  openrouterKey: sessionStorage.getItem('ttw_openrouter_key_session') || localStorage.getItem('ttw_openrouter_key') || '',
  deepseekKey: sessionStorage.getItem('ttw_deepseek_key_session') || localStorage.getItem('ttw_deepseek_key') || '',
  model: normalizeWebModel(localStorage.getItem('ttw_model')),
  groqModel: localStorage.getItem('ttw_groq_model') || 'llama-3.3-70b-versatile',
  groqSttModel: localStorage.getItem('ttw_groq_stt_model') || 'whisper-large-v3-turbo',
  sttPreference: localStorage.getItem('ttw_stt_pref') || 'auto',
  openaiModel: localStorage.getItem('ttw_openai_model') || 'gpt-4o-mini',
  openaiBaseUrl: localStorage.getItem('ttw_openai_base_url') || '',
  claudeModel: localStorage.getItem('ttw_claude_model') || 'claude-sonnet-4-5',
  openrouterModel: localStorage.getItem('ttw_openrouter_model') || 'deepseek/deepseek-chat-v3-0324:free',
  deepseekModel: localStorage.getItem('ttw_deepseek_model') || 'deepseek-chat',
  deepseekBaseUrl: localStorage.getItem('ttw_deepseek_base_url') || '',
  aiEngine: localStorage.getItem('ttw_ai_engine') || 'gemini',
  autoFallbackGroq: localStorage.getItem('ttw_auto_fallback_groq') !== '0',
  style: localStorage.getItem('ttw_style') || 'natural',
  polishLevel: localStorage.getItem('ttw_polish_level') || 'medium',
  outputChineseScript: localStorage.getItem('ttw_output_chinese_script') === 'simplified' ? 'simplified' : 'traditional',
  targetLang: localStorage.getItem('ttw_lang') || 'en',
  customInst: localStorage.getItem('ttw_custom_inst') || '',
  googleClientId: loadWebGoogleClientId(),
  deviceId: localStorage.getItem('ttw_device_id') || ('WebApp-' + Math.random().toString(16).slice(2, 10)),
  settingsUpdatedAt: Number(localStorage.getItem('ttw_settings_updated_at') || '0'),
  apiKeysUpdatedAt: Number(localStorage.getItem('ttw_api_keys_updated_at') || '0'),
  apiKeysExplicitlyCleared: localStorage.getItem('ttw_api_keys_cleared') === '1',
  vocab: loadJson('ttw_vocab_v2', migrateOldVocab()),
  vocabTombstones: loadJson('ttw_vocab_tombs_v1', {}),
  vocabCategoryTombstones: loadJson('ttw_vocab_cat_tombs_v1', {}),
  snippets: loadJson('ttw_snippets_v2', []),
  snippetTombstones: loadJson('ttw_snippet_tombs_v1', {}),
  translationGlossary: loadJson('ttw_glossary_v1', []),
  translationGlossaryTombstones: loadJson('ttw_glossary_tombs_v1', {}),
  history: loadJson('ttw_history_v2', []),
  lastOutput: '', prevOutput: '', pendingLearn: null,
  googleToken: '', googleEmail: '', tokenExpiresAt: 0,
};
localStorage.setItem('ttw_device_id', state.deviceId);
window.state = state;

function _lsSet(k, v) {
  if (typeof WebStorageVault !== 'undefined' && WebStorageVault.safeSetLocalStorage) return WebStorageVault.safeSetLocalStorage(k, v);
  try { localStorage.setItem(k, v); return true; } catch { return false; }
}
const _WEB_KEY_SLOTS = [
  ['apiKey', 'ttw_api_key', 'ttw_api_key_session'], ['groqKey', 'ttw_groq_key', 'ttw_groq_key_session'],
  ['deepgramKey', 'ttw_deepgram_key', 'ttw_deepgram_key_session'], ['openaiKey', 'ttw_openai_key', 'ttw_openai_key_session'],
  ['claudeKey', 'ttw_claude_key', 'ttw_claude_key_session'], ['openrouterKey', 'ttw_openrouter_key', 'ttw_openrouter_key_session'],
  ['deepseekKey', 'ttw_deepseek_key', 'ttw_deepseek_key_session'],
];
function saveState() {
  if (isPublicPcMode) {
    _WEB_KEY_SLOTS.forEach(([f, lk, sk]) => { sessionStorage.setItem(sk, state[f] || ''); localStorage.removeItem(lk); });
  } else if (!localStorage.getItem('ttw_api_key_enc')) {
    _WEB_KEY_SLOTS.forEach(([f, lk, sk]) => { if (state[f]) localStorage.setItem(lk, state[f]); else localStorage.removeItem(lk); sessionStorage.removeItem(sk); });
  }
  localStorage.setItem('ttw_model', state.model);
  localStorage.setItem('ttw_groq_model', state.groqModel || 'llama-3.3-70b-versatile');
  localStorage.setItem('ttw_groq_stt_model', state.groqSttModel || 'whisper-large-v3-turbo');
  localStorage.setItem('ttw_stt_pref', state.sttPreference || 'auto');
  localStorage.setItem('ttw_openai_model', state.openaiModel || 'gpt-4o-mini');
  localStorage.setItem('ttw_openai_base_url', state.openaiBaseUrl || '');
  localStorage.setItem('ttw_claude_model', state.claudeModel || 'claude-sonnet-4-5');
  localStorage.setItem('ttw_openrouter_model', state.openrouterModel || 'deepseek/deepseek-chat-v3-0324:free');
  localStorage.setItem('ttw_deepseek_model', state.deepseekModel || 'deepseek-chat');
  localStorage.setItem('ttw_deepseek_base_url', state.deepseekBaseUrl || '');
  localStorage.setItem('ttw_ai_engine', state.aiEngine || 'gemini');
  localStorage.setItem('ttw_auto_fallback_groq', state.autoFallbackGroq ? '1' : '0');
  localStorage.setItem('ttw_style', state.style);
  localStorage.setItem('ttw_polish_level', state.polishLevel || 'medium');
  localStorage.setItem('ttw_output_chinese_script', state.outputChineseScript === 'simplified' ? 'simplified' : 'traditional');
  localStorage.setItem('ttw_lang', state.targetLang);
  localStorage.setItem('ttw_custom_inst', state.customInst);
  localStorage.setItem('ttw_google_client_id', state.googleClientId);
  localStorage.setItem('ttw_settings_updated_at', String(state.settingsUpdatedAt || 0));
  localStorage.setItem('ttw_api_keys_updated_at', String(state.apiKeysUpdatedAt || 0));
  localStorage.setItem('ttw_api_keys_cleared', state.apiKeysExplicitlyCleared ? '1' : '0');
  _lsSet('ttw_vocab_v2', JSON.stringify(state.vocab || []));
  _lsSet('ttw_vocab_tombs_v1', JSON.stringify(state.vocabTombstones || {}));
  _lsSet('ttw_vocab_cat_tombs_v1', JSON.stringify(state.vocabCategoryTombstones || {}));
  _lsSet('ttw_snippets_v2', JSON.stringify(state.snippets || []));
  _lsSet('ttw_snippet_tombs_v1', JSON.stringify(state.snippetTombstones || {}));
  _lsSet('ttw_glossary_v1', JSON.stringify(state.translationGlossary || []));
  _lsSet('ttw_glossary_tombs_v1', JSON.stringify(state.translationGlossaryTombstones || {}));
  _lsSet('ttw_history_v2', JSON.stringify((state.history || []).slice(0, 500)));
  if (typeof WebBus !== 'undefined') WebBus.emit('state_saved', { at: Date.now() });
}

// AES-GCM Key Encryption & CJK Text Utilities moved to app-vault-utils.js

// ---------- Navigation (Desktop Sidebar + Mobile 5-Tab Bottom Bar & Toolbox Sheet) ----------
const TOOLBOX_TABS = new Set(['zhuyin', 'file', 'prompter', 'clip', 'med']);
function switchTab(id, btn) {
  const wasPrompter = document.getElementById('tab-prompter')?.classList.contains('active');
  if (wasPrompter && id !== 'prompter' && typeof pausePrompterIfPlaying === 'function') pausePrompterIfPlaying();
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.tab-btn, .mbnav-btn').forEach(b => b.classList.remove('active'));
  const sec = document.getElementById('tab-' + id);
  if (sec) sec.classList.add('active');
  if (btn && btn.classList.contains('tab-btn')) btn.classList.add('active');
  else document.querySelector(`.tab-btn[data-tab-id="${id}"]`)?.classList.add('active');
  const mKey = TOOLBOX_TABS.has(id) ? 'toolbox' : id;
  document.querySelector(`.mbnav-btn[data-mb-id="${mKey}"]`)?.classList.add('active');
  closeMobileToolbox();
  if (id === 'sync') renderHistory();
  if (id === 'zhuyin' && typeof onZhuyinTabOpened === 'function') onZhuyinTabOpened();
  if (id === 'clip' && typeof renderWebClipboard === 'function') renderWebClipboard();
  if (id === 'med') {
    if (typeof onMedTabOpened === 'function') onMedTabOpened();
    else {
      if (typeof renderWebMedHistory === 'function') renderWebMedHistory();
      if (typeof renderMedFavorites === 'function') renderMedFavorites();
    }
  }
  if (id === 'prompter' && typeof onPrompterTabOpened === 'function') onPrompterTabOpened();
}
function toggleMobileToolbox() {
  document.getElementById('mobileToolboxSheet')?.classList.toggle('show');
}
function closeMobileToolbox() {
  document.getElementById('mobileToolboxSheet')?.classList.remove('show');
}

function copyEl(id, btnEl) {
  const val = (document.getElementById(id)?.value || '').trim();
  if (!val) return showToast('目前沒有可複製的文字', 'warn');
  if (typeof recordWebClipboard === 'function') recordWebClipboard(val);
  navigator.clipboard.writeText(val).then(() => {
    if (btnEl && typeof flashCopyButton === 'function') flashCopyButton(btnEl);
    showToast('已複製到剪貼簿', 'success');
  }).catch(() => showToast('複製被瀏覽器攔截，請手動按 Ctrl+C / ⌘+C', 'warn'));
}
function downloadTextFile(filename, content) {
  if (!(content || '').trim()) return showToast('目前沒有可匯出的內容', 'warn');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

// ---------- TTS (SuiSiann Taiwanese + Web Speech API) ----------
let currentSuiSiannAudio = null;
function extractTailoForTts(text) {
  const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/[A-Za-z]/.test(lines[i])) return lines[i].replace(/^[0-9.\-•*)\]\s：:、，]+/, '').trim();
  }
  return '';
}
function playSuiSiannTailo(tailoText) {
  const clean = (tailoText || '').trim();
  if (!clean) return showToast('找不到臺羅拼音，請先選擇「台灣台語」翻譯再播放', 'warn');
  if (currentSuiSiannAudio) { try { currentSuiSiannAudio.pause(); } catch {} }
  const matched = clean.match(/[^.?!;。？！；]+[.?!;。？！；]*/g);
  const queue = (matched ? matched.map(s => s.trim()).filter(Boolean) : [clean]);
  let idx = 0;
  showToast('正在以「媠聲」播放台語發音...');
  const a = currentSuiSiannAudio || new Audio();
  currentSuiSiannAudio = a;
  const playNext = () => {
    if (idx >= queue.length) return;
    const seg = queue[idx++];
    a.src = (typeof WebEvergreenRuntime !== 'undefined' && WebEvergreenRuntime.getSuiSiannUrl)
      ? WebEvergreenRuntime.getSuiSiannUrl(seg)
      : `https://hapsing.ithuan.tw/bangtsam?taibun=${encodeURIComponent(seg)}`;
    a.onended = playNext;
    a.onerror = () => showToast('媠聲語音暫時無法播放，請稍後再試', 'error');
    a.play().catch(() => showToast('瀏覽器阻擋自動播放，請再點一次朗讀', 'warn'));
  };
  playNext();
}
function speakVoiceOutput() {
  const txt = (document.getElementById('voiceOutput')?.value || '').trim();
  if (!txt) return showToast('目前沒有可朗讀的文字', 'warn');
  const mode = document.getElementById('voiceMode')?.value || 'dictate';
  const langId = mode === 'translate' ? (document.getElementById('targetLang')?.value || 'en') : 'zh_tw';
  speakText(txt, langId);
}
function speakText(text, langId, rate = 1.0) {
  if (!text) return;
  if (langId === 'nan_tw' || langId === 'taiwanese') return playSuiSiannTailo(extractTailoForTts(text) || text.trim());
  if (!('speechSynthesis' in window)) return;
  const info = LANGUAGES.find(l => l.id === langId) || LANGUAGES[0];
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.trim());
  u.lang = info.bcp47;
  u.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 1.0));
  window.speechSynthesis.speak(u);
}

// ---------- History (Fixes Bug #1: Unified addHistory with ISO timestamp) ----------
function addHistory(mode, outputText, durSec = 0, modelOverride = '') {
  const clean = String(outputText || '').trim();
  if (!clean || document.getElementById('chkIncognito')?.checked) return;
  const normNew = clean.replace(/\s+/g, ' ');
  let wasStarred = false;
  state.history = (state.history || []).filter((old) => {
    const same = String(old.output_text || '').trim().replace(/\s+/g, ' ') === normNew;
    if (same && old.starred) wasStarred = true;
    return !same;
  });
  const now = new Date();
  state.history.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    created_at: now.toLocaleString('zh-TW', { hour12: false }),
    timestamp: now.toISOString().replace('T', ' ').slice(0, 19),
    mode: String(mode || 'dictate'),
    output_text: clean,
    duration_sec: Number(durSec || 0),
    model: modelOverride || (typeof getActiveProviderModelLabel === 'function' ? getActiveProviderModelLabel() : (state.apiKey ? `${state.aiEngine || 'gemini'}:${state.model}` : 'browser:speech')),
    starred: wasStarred,
  });
  state.history = state.history.slice(0, 500);
  saveState();
  try { renderHistory(); } catch {}
}
window.addHistory = addHistory;

// ---------- Vocab & Snippets (With Tombstones) ----------
function upsertVocab(term, aliases = '', category = '') {
  const clean = String(term || '').trim();
  if (!clean) return;
  const key = clean.toLowerCase();
  if (!state.vocabTombstones) state.vocabTombstones = {};
  delete state.vocabTombstones[key];
  const idx = state.vocab.findIndex(v => (v.term || '').toLowerCase() === key);
  if (idx >= 0) {
    const ex = state.vocab[idx];
    const aSet = new Set((ex.aliases || '').split(/[,，、]/).map(s => s.trim()).filter(Boolean));
    String(aliases || '').split(/[,，、]/).map(s => s.trim()).filter(Boolean).forEach(a => aSet.add(a));
    ex.aliases = Array.from(aSet).join('、');
    if (category && !ex.category) ex.category = category;
    ex.updated_at = Date.now();
  } else {
    state.vocab.unshift({ term: clean, aliases: String(aliases || '').trim(), category: String(category || '').trim(), updated_at: Date.now() });
  }
  saveState(); renderVocabAndSnippets();
}
function addVocabItem() {
  const t = document.getElementById('vTerm'), a = document.getElementById('vAliases'), c = document.getElementById('vCat');
  if (!t.value.trim()) return showToast('請輸入專有名詞', 'warn');
  upsertVocab(t.value, a.value, c.value);
  t.value = ''; a.value = ''; c.value = '';
  showToast('已加入個人詞庫', 'success');
}
function deleteVocabItem(i) {
  const item = state.vocab[i];
  if (item && item.term) {
    if (!state.vocabTombstones) state.vocabTombstones = {};
    state.vocabTombstones[item.term.trim().toLowerCase()] = Date.now();
  }
  state.vocab.splice(i, 1); saveState(); renderVocabAndSnippets();
}
function addSnippetItem() {
  const tr = document.getElementById('snTrigger'), ct = document.getElementById('snContent');
  if (!tr.value.trim() || !ct.value.trim()) return showToast('請輸入觸發詞與展開內容', 'warn');
  const key = tr.value.trim().toLowerCase();
  if (!state.snippetTombstones) state.snippetTombstones = {};
  delete state.snippetTombstones[key];
  state.snippets.unshift({ trigger: tr.value.trim(), content: ct.value.trim(), updated_at: Date.now() });
  tr.value = ''; ct.value = '';
  saveState(); renderVocabAndSnippets(); showToast('已新增常用片語', 'success');
}
function deleteSnippetItem(i) {
  const sn = state.snippets[i];
  if (sn && sn.trigger) {
    if (!state.snippetTombstones) state.snippetTombstones = {};
    state.snippetTombstones[sn.trigger.trim().toLowerCase()] = Date.now();
  }
  state.snippets.splice(i, 1); saveState(); renderVocabAndSnippets();
}
function expandSnippetVariables(txt) {
  const now = new Date(), wk = ['日', '一', '二', '三', '四', '五', '六'];
  const fmt = d => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return String(txt || '')
    .replace(/\{今天日期\}|\{date\}/g, fmt(now))
    .replace(/\{明天日期\}/g, fmt(new Date(now.getTime() + 86400000)))
    .replace(/\{下週同日\}|\{next_week\}/g, fmt(new Date(now.getTime() + 7 * 86400000)))
    .replace(/\{星期幾\}|\{weekday\}/g, `星期${wk[now.getDay()]}`)
    .replace(/\{現在時間\}|\{time\}/g, hhmm);
}
function insertSnippet(i) {
  const sn = state.snippets[i]; if (!sn) return;
  const out = document.getElementById('voiceOutput');
  state.prevOutput = out.value;
  const expanded = expandSnippetVariables(sn.content);
  out.value = out.value ? (out.value + '\n' + expanded) : expanded;
  showToast(`已插入片語「${sn.trigger}」`);
}
function editVocabItem(i) {
  const v = state.vocab[i]; if (!v) return;
  document.getElementById('vTerm').value = v.term || '';
  document.getElementById('vAliases').value = v.aliases || '';
  document.getElementById('vCat').value = v.category || '';
  document.getElementById('vTerm').focus();
  showToast(`已帶入「${v.term}」，修改後按新增即可更新`);
}
function copySnippetContent(i) {
  const sn = state.snippets[i]; if (!sn) return;
  const expanded = expandSnippetVariables(sn.content);
  if (typeof recordWebClipboard === 'function') recordWebClipboard(expanded);
  navigator.clipboard.writeText(expanded).then(() => showToast(`已複製片語「${sn.trigger}」`, 'success'));
}
function updateCloudSummaryCounts() {
  const el = document.getElementById('cloudSummaryCounts');
  if (el) el.textContent = `詞庫 ${(state.vocab || []).length} 筆 · 片語 ${(state.snippets || []).length} 筆 · 自訂翻譯 ${(state.translationGlossary || []).length} 筆 · 紀錄 ${(state.history || []).length} 筆`;
}
function renderVocabAndSnippets() {
  const vl = document.getElementById('vocabList');
  if (vl) {
    if (!state.vocab.length) {
      vl.innerHTML = '<span class="hint">尚無自訂詞庫，可於上方新增或由「自動學習」一鍵加入。</span>';
    } else {
      const groups = new Map();
      state.vocab.forEach((v, i) => {
        const cat = String(v.category || '').trim() || '未分類';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push({ v, i });
      });
      vl.innerHTML = Array.from(groups.entries()).map(([cat, items]) =>
        `<div class="vocab-group"><div class="vocab-group-hdr">${esc(cat)} · ${items.length}</div><div class="pill-list">${items.map(({ v, i }) =>
          `<span class="chip clickable" data-vocab-idx="${i}" title="點擊帶入上方編輯">${esc(v.term)}<button class="chip-x" type="button" data-vocab-del="${i}" aria-label="刪除">×</button></span>`
        ).join('')}</div></div>`
      ).join('');
    }
  }
  const sl = document.getElementById('snippetList');
  if (sl) {
    sl.innerHTML = state.snippets.length ? state.snippets.map((s, i) =>
      `<div class="snippet-card"><div class="snippet-body" style="cursor:pointer;" data-snippet-edit="${i}"><div class="snippet-trigger">${esc(s.trigger)}</div><div class="snippet-preview">${esc(s.content)}</div></div><div class="snippet-actions"><button class="btn btn-sm btn-outline" type="button" data-snippet-copy="${i}">複製</button><button class="chip-x" type="button" data-snippet-del="${i}" aria-label="刪除">×</button></div></div>`
    ).join('') : '<span class="hint">尚無常用片語。</span>';
  }
  if (typeof renderGlossarySection === 'function') renderGlossarySection();
  updateCloudSummaryCounts();
}

// ---------- History Helpers ----------
const SVG_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
const SVG_STAR_OUTLINE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
const SVG_STAR_FILLED = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
let _histUndoSnapshot = null;
function replayHistoryItem(idx) {
  const h = state.history[idx]; if (!h || !h.output_text) return;
  const m = String(h.mode || '');
  speakText(h.output_text, m.startsWith('translate:') ? m.slice('translate:'.length) : 'zh_tw');
}
function showHistoryUndo(msg) {
  const b = document.getElementById('histUndoBanner'), t = document.getElementById('histUndoText');
  if (t) t.textContent = msg;
  if (b) b.classList.add('show');
}
function dismissHistoryUndo() { _histUndoSnapshot = null; document.getElementById('histUndoBanner')?.classList.remove('show'); }
function undoHistoryDelete() {
  if (!_histUndoSnapshot) return;
  state.history = _histUndoSnapshot.slice(); _histUndoSnapshot = null;
  if (window._histSelected) window._histSelected.clear();
  document.getElementById('histUndoBanner')?.classList.remove('show');
  saveState(); renderHistory(); showToast('已復原歷史紀錄', 'success');
}
function deleteHistoryItem(idx) {
  if (idx < 0 || idx >= state.history.length) return;
  _histUndoSnapshot = state.history.slice();
  if (window._histSelected) window._histSelected.clear();
  state.history.splice(idx, 1); saveState(); renderHistory();
  showHistoryUndo('已刪除 1 筆歷史紀錄');
}
function toggleStarHistory(idx) {
  const h = state.history[idx]; if (!h) return;
  h.starred = !h.starred; saveState(); renderHistory();
}
function addHistoryToVocab(idx) {
  const h = state.history[idx]; if (!h || !h.output_text) return;
  const txt = h.output_text.trim();
  if (txt.length <= 24) { upsertVocab(txt); showToast(`已加入詞庫「${txt}」`, 'success'); }
  else {
    document.getElementById('vTerm').value = txt.slice(0, 40);
    switchTab('vocab');
    document.getElementById('vTerm').focus();
    showToast('已帶入詞庫輸入框，可精簡後儲存');
  }
}
function renderHistory() {
  const q = (document.getElementById('histSearch')?.value || '').trim().toLowerCase();
  const list = (state.history || []).filter(h => !q || (h.output_text || '').toLowerCase().includes(q));
  const totalChars = (state.history || []).reduce((s, h) => s + (h.output_text || '').length, 0);
  if (document.getElementById('statCount')) document.getElementById('statCount').textContent = state.history.length;
  if (document.getElementById('statChars')) document.getElementById('statChars').textContent = totalChars.toLocaleString();
  if (document.getElementById('statSaved')) document.getElementById('statSaved').textContent = `${Math.round(totalChars / 45)} 分`;
  updateCloudSummaryCounts();
  const box = document.getElementById('historyList');
  if (!box) return;
  box.innerHTML = list.length ? list.slice(0, 60).map((h) => {
    const idx = state.history.indexOf(h);
    return `<div class="hist-item"><div class="hist-meta"><span>${esc(h.created_at)} · ${esc(h.mode)}</span><div class="hist-actions"><button class="btn btn-sm btn-outline" data-hist-act="copy" data-idx="${idx}">複製</button><button class="icon-btn trash" data-hist-act="del" data-idx="${idx}" aria-label="刪除">${SVG_TRASH}</button><button class="icon-btn ${h.starred ? 'starred' : ''}" data-hist-act="star" data-idx="${idx}" aria-label="星號收藏">${h.starred ? SVG_STAR_FILLED : SVG_STAR_OUTLINE}</button></div></div><div class="hist-body">${esc(h.output_text)}</div></div>`;
  }).join('') : '<p class="hint">尚無歷史紀錄。</p>';
}
function exportHistoryMd() {
  downloadTextFile('TypelessTW_歷史紀錄.md', state.history.map(h => `### ${h.created_at} (${h.mode})\n${h.output_text}`).join('\n\n'));
}
function deduplicateHistory() {
  if (!Array.isArray(state.history) || state.history.length <= 1) return showToast('目前沒有重複紀錄');
  const seen = new Set(), kept = [];
  for (const h of state.history) {
    const k = String(h?.output_text || '').trim();
    if (!k || !seen.has(k)) { if (k) seen.add(k); kept.push(h); }
  }
  const removed = state.history.length - kept.length;
  if (removed > 0) { if (window._histSelected) window._histSelected.clear(); state.history = kept; saveState(); renderHistory(); showToast(`已清除 ${removed} 筆重複紀錄`, 'success'); }
  else showToast('目前沒有重複紀錄');
}
async function clearHistory() {
  if (!state.history.length) return showToast('目前沒有歷史紀錄');
  const ok = await TypelessWebModal.confirm('清空歷史紀錄', `確定要清空全部 ${state.history.length} 筆本機歷史紀錄嗎？（清空後仍可按「復原」還原）`, { confirmText: '清空', danger: true });
  if (!ok) return;
  _histUndoSnapshot = state.history.slice();
  if (window._histSelected) window._histSelected.clear();
  const cnt = state.history.length;
  state.history = []; saveState(); renderHistory();
  showHistoryUndo(`已清空 ${cnt} 筆歷史紀錄`);
}

// Backup JSON export/import moved to app-vault-utils.js (keeps app-core.js < 750 lines)

// ---------- Settings Save / UI Sync ----------
async function saveSettings() {
  const keyErrs = validateWebApiKeys();
  if (keyErrs.length) {
    const force = await TypelessWebModal.confirm(
      'API Key 格式提醒',
      '偵測到 API Key 格式可能貼錯欄位：\n\n' + keyErrs.join('\n') + '\n\n建議取消修正，確定仍要強制儲存嗎？',
      { confirmText: '仍要儲存', cancelText: '返回修正', danger: true }
    );
    if (!force) return;
  }
  if (typeof window.createLocalSnapshot === 'function') {
    try { window.createLocalSnapshot('儲存設定前自動備份'); } catch {}
  }
  const newGem = (document.getElementById('apiKeyInput')?.value || '').trim();
  const newGroq = (document.getElementById('webGroqKeyInput')?.value || '').trim();
  const newDg = (document.getElementById('webDeepgramKeyInput')?.value || '').trim();
  const hadAnyKey = Boolean(typeof hasAnyConfiguredAiKey === 'function' ? hasAnyConfiguredAiKey(state) : (state.apiKey || state.groqKey || state.deepgramKey));
  const extraChanged = (typeof readExtraProviderInputsIntoState === 'function') ? readExtraProviderInputsIntoState(state) : false;
  const keysChanged = extraChanged || (newGem !== (state.apiKey || '')) || (newGroq !== (state.groqKey || '')) || (newDg !== (state.deepgramKey || ''));
  if (keysChanged) {
    state.apiKey = newGem; state.groqKey = newGroq; state.deepgramKey = newDg;
    state.apiKeysUpdatedAt = Date.now();
    const hasNow = Boolean(typeof hasAnyConfiguredAiKey === 'function' ? hasAnyConfiguredAiKey(state) : (newGem || newGroq || newDg));
    state.apiKeysExplicitlyCleared = hadAnyKey && !hasNow;
  }
  state.aiEngine = document.getElementById('aiEngineSelect')?.value || state.aiEngine || 'gemini';
  if (state.aiEngine === 'gemini') state.model = normalizeWebModel(document.getElementById('modelSelect')?.value || state.model);
  state.autoFallbackGroq = document.getElementById('chkAutoFallbackGroq') ? document.getElementById('chkAutoFallbackGroq').checked : true;
  state.style = document.getElementById('stylePreset')?.value || 'natural';
  state.polishLevel = document.getElementById('polishLevel')?.value || 'medium';
  state.targetLang = document.getElementById('targetLang')?.value || 'en';
  state.customInst = document.getElementById('customInstInput')?.value || '';
  state.googleClientId = document.getElementById('googleClientIdInput')?.value.trim() || DEFAULT_GOOGLE_CLIENT_ID;
  state.settingsUpdatedAt = Date.now();
  saveState();
  const stEl = document.getElementById('settingsStatus');
  if (stEl) { stEl.className = 'status ok'; stEl.textContent = '設定已儲存。'; }
  showToast('設定已儲存', 'success');
}
function syncUiFromState() {
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('apiKeyInput', state.apiKey || '');
  setVal('webGroqKeyInput', state.groqKey || '');
  setVal('webDeepgramKeyInput', state.deepgramKey || '');
  validateWebApiKeys();
  const chkPub = document.getElementById('chkPublicPcMode'); if (chkPub) chkPub.checked = isPublicPcMode;
  const chkPii = document.getElementById('chkPiiShield'); if (chkPii && typeof isClinicalPiiShieldEnabled === 'function') chkPii.checked = isClinicalPiiShieldEnabled();
  const btnU = document.getElementById('btnUnlockEncKey'); if (btnU) btnU.style.display = localStorage.getItem('ttw_api_key_enc') ? 'inline-flex' : 'none';
  setVal('modelSelect', normalizeWebModel(state.model));
  setVal('aiEngineSelect', state.aiEngine || 'gemini');
  if (typeof populateWebProviderControls === 'function') populateWebProviderControls();
  if (typeof syncChineseScriptUi === 'function') syncChineseScriptUi();
  const chkFb = document.getElementById('chkAutoFallbackGroq'); if (chkFb) chkFb.checked = state.autoFallbackGroq !== false;
  setVal('stylePreset', state.style || 'natural');
  setVal('polishLevel', state.polishLevel || 'medium');
  setVal('targetLang', state.targetLang || 'en');
  setVal('customInstInput', state.customInst || '');
  setVal('googleClientIdInput', state.googleClientId || DEFAULT_GOOGLE_CLIENT_ID);
  const chkA = document.getElementById('chkAutoSpeak'); if (chkA) chkA.checked = localStorage.getItem('ttw_auto_speak') === '1';
  const chkW = document.getElementById('chkWhisperMode'); if (chkW) chkW.checked = localStorage.getItem('ttw_whisper_mode') === '1';
}

// ---------- Theme, Onboarding, Shortcuts & Global Drag-and-Drop ----------
function applyWebTheme(theme) {
  const eff = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', eff);
  const meta = document.getElementById('metaThemeColor'); if (meta) meta.setAttribute('content', eff === 'dark' ? '#0b0e14' : '#f5f7fb');
  const btn = document.getElementById('hdrThemeBtn'); if (btn) btn.textContent = eff === 'dark' ? '淺色模式' : '深色模式';
}
function toggleWebTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('ttw_web_theme', next);
  applyWebTheme(next);
  if (typeof WebBus !== 'undefined') WebBus.emit('theme', { theme: next });
}
function openWebOnboarding() {
  const inp = document.getElementById('onboardKeyInput'); if (inp) inp.value = state.apiKey || '';
  document.getElementById('onboardModal')?.classList.add('show');
}
function closeWebOnboarding(saveKey) {
  if (saveKey) {
    const k = (document.getElementById('onboardKeyInput')?.value || '').trim();
    if (k) { state.apiKey = k; state.apiKeysUpdatedAt = Date.now(); state.apiKeysExplicitlyCleared = false; saveState(); syncUiFromState(); showToast('金鑰已儲存，可以開始說話了', 'success'); }
  }
  localStorage.setItem('ttw_web_onboard_done', '1');
  document.getElementById('onboardModal')?.classList.remove('show');
}
function initGlobalDragAndDrop() {
  let dragDepth = 0, overlay = null;
  const ensure = () => {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'ttwDropOverlay';
    overlay.className = 'ttw-drop-overlay';
    overlay.innerHTML = '<div class="ttw-drop-card">放開檔案自動處理<div class="hint">圖片 → 查注音 OCR ｜ 音訊／影片 → 轉錄／SRT ｜ .json → 匯入備份</div></div>';
    document.body.appendChild(overlay);
    return overlay;
  };
  document.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault(); dragDepth++; ensure().classList.add('show');
  });
  document.addEventListener('dragover', (e) => { if (dragDepth > 0) e.preventDefault(); });
  document.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth && overlay) overlay.classList.remove('show');
  });
  document.addEventListener('drop', async (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault(); dragDepth = 0; if (overlay) overlay.classList.remove('show');
    const f = e.dataTransfer.files[0];
    const t = (f.type || '').toLowerCase(), ext = (f.name || '').toLowerCase().split('.').pop();
    if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) {
      switchTab('zhuyin');
      if (typeof handleZhuyinImageFile === 'function') handleZhuyinImageFile(f);
    } else if (t.startsWith('audio/') || t.startsWith('video/') || ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac', 'mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi'].includes(ext)) {
      switchTab('file');
      const inp = document.getElementById('audioFileInput');
      if (inp && typeof DataTransfer !== 'undefined') { try { const dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; } catch {} }
      if (typeof onWebAudioFileChanged === 'function') onWebAudioFileChanged(f);
    } else if (ext === 'json') {
      const ok = await TypelessWebModal.confirm('匯入備份檔', `偵測到「${f.name}」，要立即合併匯入詞庫、片語與設定嗎？`, { confirmText: '立即匯入' });
      if (ok) importBackupJsonFile(f);
    } else {
      showToast('不支援的檔案類型（支援圖片、音訊／影片與 .json 備份）', 'warn');
    }
  });
}

(function bootCore() {
  document.querySelectorAll('[data-lang-count]').forEach(el => { el.textContent = String(LANGUAGES.length); });
  const optTrans = document.getElementById('optVoiceModeTranslate');
  if (optTrans) optTrans.textContent = `語音即時翻譯（${LANGUAGES.length} 語）`;
  for (const selId of ['targetLang', 'interpLangA', 'interpLangB']) {
    const sel = document.getElementById(selId);
    if (!sel) continue;
    sel.innerHTML = '';
    LANGUAGES.forEach(l => {
      const o = document.createElement('option');
      o.value = l.id; o.textContent = l.label; sel.appendChild(o);
    });
  }
  const srtSel = document.getElementById('srtBiLangSelect');
  if (srtSel) {
    srtSel.innerHTML = '';
    LANGUAGES.forEach(l => {
      const o = document.createElement('option');
      o.value = l.id; o.textContent = `雙語目標：${l.label}`; srtSel.appendChild(o);
    });
    srtSel.value = 'en';
  }
  for (const glSelId of ['glLangSelect', 'batchGlossaryLang']) {
    const glSel = document.getElementById(glSelId);
    if (!glSel) continue;
    glSel.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all'; allOpt.textContent = '全語系通用'; glSel.appendChild(allOpt);
    LANGUAGES.forEach(l => { const o = document.createElement('option'); o.value = l.id; o.textContent = l.label; glSel.appendChild(o); });
  }
  const iA = document.getElementById('interpLangA'), iB = document.getElementById('interpLangB');
  if (iA) iA.value = localStorage.getItem('ttw_interp_lang_a') || 'zh_tw';
  if (iB) iB.value = localStorage.getItem('ttw_interp_lang_b') || 'en';
  syncUiFromState(); renderVocabAndSnippets(); renderHistory();
  const savedTheme = localStorage.getItem('ttw_web_theme');
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  applyWebTheme(savedTheme || (mq && mq.matches ? 'dark' : 'light'));
  if (mq && mq.addEventListener) mq.addEventListener('change', e => { if (!localStorage.getItem('ttw_web_theme')) applyWebTheme(e.matches ? 'dark' : 'light'); });
  if (_qrImportedOnBoot) setTimeout(() => showToast('已透過 QR 載入一次性金鑰（公用電腦記憶體模式）', 'success'), 350);
  else if (window._qrExpiredOnBoot) setTimeout(() => showToast('一次性金鑰 QR 已超過 10 分鐘效期，請重新產生', 'warn'), 350);
  else if (!state.apiKey && !localStorage.getItem('ttw_web_onboard_done')) setTimeout(openWebOnboarding, 400);
  try {
    const sp = new URLSearchParams(location.search || '');
    const tabArg = (sp.get('tab') || '').trim();
    if (tabArg && ['voice', 'interp', 'zhuyin', 'file', 'prompter', 'clip', 'med', 'vocab', 'sync'].includes(tabArg)) {
      switchTab(tabArg);
    }
    const shared = (sp.get('text') || sp.get('title') || '').trim();
    if (shared) {
      const out = document.getElementById('voiceOutput');
      if (out) out.value = shared;
      if (tabArg === 'zhuyin') {
        const zIn = document.getElementById('zhuyinInput');
        if (zIn) { zIn.value = shared; if (typeof runWebZhuyinLookup === 'function') runWebZhuyinLookup(); }
      }
    }
  } catch {}
  if (typeof WebBus !== 'undefined') {
    WebBus.on((msg) => {
      if (msg.type === 'theme' && msg.payload?.theme) applyWebTheme(msg.payload.theme);
      if (msg.type === 'state_saved') {
        state.vocab = loadJson('ttw_vocab_v2', state.vocab);
        state.snippets = loadJson('ttw_snippets_v2', state.snippets);
        state.translationGlossary = loadJson('ttw_glossary_v1', state.translationGlossary);
        state.translationGlossaryTombstones = loadJson('ttw_glossary_tombs_v1', state.translationGlossaryTombstones);
        state.history = loadJson('ttw_history_v2', state.history);
        try { renderVocabAndSnippets(); renderHistory(); } catch {}
      }
    });
  }
  document.addEventListener('keydown', e => {
    if (e.altKey && e.code === 'Space') {
      e.preventDefault();
      if (document.getElementById('tab-voice')?.classList.contains('active') && typeof toggleVoiceRecord === 'function') toggleVoiceRecord();
    }
  });
  initGlobalDragAndDrop();
})();
