import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { formatSpokenText } = require('../spoken-formatter.js');
const { mergeCloudSyncPayloads } = require('../cloud-sync.js');
const { createQrMatrix, splitTextForQr, encodeSessionKeyHash, decodeSessionKeyHash } = require('../web-qr-share.js');
const {
  parseTeleprompterHighlights,
  formatReadingDuration,
  advanceTeleprompterCursor,
} = require('../web-teleprompter.js');
const { WebTeleprompterAligner } = require('../web-teleprompter-aligner.js');
const {
  WEB_PROVIDERS,
  PROVIDER_ORDER,
  STT_ENGINE_OPTIONS,
  sanitizeModelId,
  isChatCapableModelId,
  formatProviderApiError,
  getProviderModelTier,
  setProviderModelTier,
  getProviderModel,
  getMergedModelsForProvider,
  stripReasoningThinkTags,
  buildModelsCatalogSigningPayload,
  verifyModelsCatalogSignature,
  validateAndAcceptRemoteCatalog,
  refreshRemoteModelsCatalog,
  isDatedSnapshotModelId,
  sortModelsNonSnapshotFirst,
  isDeprecatedModelError,
  resolveSuccessorModel,
  streamOpenAiCompatibleChat,
  callActiveTextStream,
  fetchOnlineModelsForProvider,
  hasNoTemperatureModelCached,
  clearModelCapabilityCache,
} = require('../web-ai-providers.js');

// 1. spoken-formatter.js
test('verbatim mode preserves text verbatim without modifying corrections or commands', () => {
  const raw = '我們約星期三，啊不對，星期四，換行，請問方便嗎，問號';
  assert.equal(formatSpokenText(raw, { polishLevel: 'verbatim', mode: 'dictate', isFinal: true }), raw);
  assert.equal(formatSpokenText(raw, { polishLevel: 'medium', mode: 'dictate', isFinal: false }), raw);
  assert.equal(formatSpokenText(raw, { polishLevel: 'medium', mode: 'translate', isFinal: true }), raw);
});

test('correction slot replacement and bare 不對 immunity', () => {
  const fixed = formatSpokenText('我們約星期三，啊不對，星期四兩點開會', { polishLevel: 'medium' });
  assert.ok(fixed.includes('星期四'), `Expected 星期四 in: ${fixed}`);
  assert.ok(!fixed.includes('星期三'), `Unexpected 星期三 in: ${fixed}`);
  assert.ok(!fixed.includes('啊不對'), `Unexpected 啊不對 in: ${fixed}`);

  const safe1 = formatSpokenText('你這樣說不對，這樣對不對？', { polishLevel: 'medium' });
  assert.equal(safe1, '你這樣說不對，這樣對不對？');
  const safe2 = formatSpokenText('這個答案不對。', { polishLevel: 'medium' });
  assert.equal(safe2, '這個答案不對。');
});

test('quote protection, line breaks, punctuation commands, and ordinal bullets', () => {
  const q = formatSpokenText('他說「不要換行，加個問號」然後結束', { polishLevel: 'medium' });
  assert.ok(q.includes('「不要換行，加個問號」'), `Quote corrupted: ${q}`);

  const cmd = formatSpokenText('早安，換行，請問明天方便嗎，問號', { polishLevel: 'medium' });
  assert.ok(cmd.includes('早安\n請問明天方便嗎？'), `Got: ${cmd}`);

  const ord = formatSpokenText('第一，準備病歷，第二，聯絡病人，第三，安排回診', { polishLevel: 'medium' });
  assert.ok(ord.includes('1. 準備病歷'), `Got: ${ord}`);
  assert.ok(ord.includes('2. 聯絡病人'), `Got: ${ord}`);
  assert.ok(ord.includes('3. 安排回診'), `Got: ${ord}`);
});

// 2. cloud-sync.js mergeCloudSyncPayloads
test('blank new web device modifying style NEVER wipes cloud API keys', () => {
  const local = {
    apiKey: '', groqKey: '', deepgramKey: '',
    apiKeysUpdatedAt: 0, apiKeysExplicitlyCleared: false,
    settingsUpdatedAt: 9999999, model: 'gemini-flash-latest',
    vocab: [], vocabTombstones: {}, snippets: [], snippetTombstones: {}, history: [],
  };
  const remote = {
    settings_updated_at: 1000,
    shared_settings: {
      api_keys_updated_at: 1000,
      sync_api_keys_enabled: true,
      providers: {
        gemini: { api_key: 'AIzaCLOUD123', model: 'gemini-flash-latest' },
        openai: { api_key: 'sk-keep-me' },
      },
      custom_stt_api_key: 'gsk_cloud_456',
    },
    extra_future_field: { kept: true },
  };
  const res = mergeCloudSyncPayloads(local, remote, { nowMs: 20000 });
  assert.equal(res.nextLocalState.apiKey, 'AIzaCLOUD123');
  assert.equal(res.nextLocalState.groqKey, 'gsk_cloud_456');
  assert.equal(res.uploadPayload.shared_settings.providers.gemini.api_key, 'AIzaCLOUD123');
  assert.equal(res.uploadPayload.shared_settings.providers.openai.api_key, 'sk-keep-me');
  assert.deepEqual(res.uploadPayload.extra_future_field, { kept: true });
});

test('public PC mode never overwrites cloud API keys', () => {
  const local = {
    apiKey: 'AIzaTEMP', groqKey: '', deepgramKey: '',
    apiKeysUpdatedAt: 99999999, apiKeysExplicitlyCleared: false,
    vocab: [], vocabTombstones: {}, snippets: [], snippetTombstones: {}, history: [],
  };
  const remote = {
    shared_settings: {
      api_keys_updated_at: 500,
      sync_api_keys_enabled: true,
      providers: { gemini: { api_key: 'AIzaOWNER' } },
      custom_stt_api_key: 'gsk_owner',
    },
  };
  const res = mergeCloudSyncPayloads(local, remote, { isPublicPcMode: true, nowMs: 100000 });
  assert.equal(res.uploadPayload.shared_settings.providers.gemini.api_key, 'AIzaOWNER');
  assert.equal(res.uploadPayload.shared_settings.custom_stt_api_key, 'gsk_owner');
});

test('vocab/snippet tombstones prevent resurrection and allow re-add', () => {
  const local = {
    apiKey: 'AIzaK', groqKey: '', deepgramKey: '', apiKeysUpdatedAt: 100,
    vocab: [{ term: 'ReAdded', updated_at: 500 }],
    vocabTombstones: { deletedterm: 300, readded: 200 },
    snippets: [],
    snippetTombstones: { addr: 400 },
    history: [],
  };
  const remote = {
    vocab: [
      { term: 'DeletedTerm', updated_at: 100 },
      { term: 'KeptTerm', updated_at: 100 },
    ],
    snippets: [{ trigger: 'addr', content: 'old', updated_at: 100 }],
  };
  const res = mergeCloudSyncPayloads(local, remote, { nowMs: 1000 });
  const terms = res.nextLocalState.vocab.map(v => v.term);
  assert.ok(terms.includes('ReAdded'));
  assert.ok(terms.includes('KeptTerm'));
  assert.ok(!terms.includes('DeletedTerm'));
  assert.equal(res.nextLocalState.snippets.length, 0);
});

test('med_code_pinned and teleprompter_store merge bidirectionally', () => {
  const res = mergeCloudSyncPayloads(
    { vocab: [], snippets: [], history: [] },
    {
      med_code_pinned: { icd10: [{ code: 'I10', name: '高血壓' }], nhi: [{ code: '19001C', name: '超音波' }], tombstones: {} },
      teleprompter_store: {
        active_script_id: 's1',
        scripts: [{ id: 's1', title: '雲端稿', content: 'hello', updated_at: 200 }],
        deleted: { s_old: 300 },
      },
    },
    {
      localMedFavorites: [{ type: 'icd', code: 'O14.90', name: '子癇前症' }],
      localTeleprompter: {
        scripts: [
          { id: 's2', title: '網頁稿', content: 'world', updated_at: 400 },
          { id: 's_old', title: '已刪稿', content: 'x', updated_at: 100 },
        ],
      },
      nowMs: 1000,
    },
  );
  assert.equal(res.uploadPayload.med_code_pinned.icd10.length, 2);
  assert.equal(res.uploadPayload.med_code_pinned.nhi.length, 1);
  assert.deepEqual(res.teleprompterStore.scripts.map(s => s.id), ['s2', 's1']);
});

// 3. web-qr-share.js
test('offline QR generator builds valid matrix for UTF-8 Chinese and session hash round-trips', () => {
  const qr = createQrMatrix('妊娠 32 週合併高血壓追蹤');
  assert.ok(qr.size >= 21 && qr.size <= 81);
  assert.equal(qr.modules.length, qr.size);
  const parts = splitTextForQr('一二三四五六七八九十'.repeat(40), 120);
  assert.ok(parts.length >= 2);
  const hash = encodeSessionKeyHash({ g: 'AIzaTEST', q: 'gsk_TEST' });
  assert.deepEqual(decodeSessionKeyHash('#' + hash), { g: 'AIzaTEST', q: 'gsk_TEST' });
});

test('QR format information matches ISO/IEC 18004 coordinates, dual copies, ECC-L, mask, and BCH(15,5)', () => {
  for (const sample of ['HI', '妊娠 32 週合併高血壓追蹤', 'https://example.com/' + 'a'.repeat(180)]) {
    const qr = createQrMatrix(sample);
    const { size, modules, mask } = qr;
    let copy1 = 0, copy2 = 0;
    for (let i = 0; i <= 5; i++) copy1 |= modules[i][8] << i;
    copy1 |= modules[7][8] << 6;
    copy1 |= modules[8][8] << 7;
    copy1 |= modules[8][7] << 8;
    for (let i = 9; i < 15; i++) copy1 |= modules[8][14 - i] << i;

    for (let i = 0; i < 8; i++) copy2 |= modules[8][size - 1 - i] << i;
    for (let i = 8; i < 15; i++) copy2 |= modules[size - 15 + i][8] << i;

    assert.equal(copy1, copy2, `Format info mismatch for sample len=${sample.length}`);
    assert.equal(modules[size - 8][8], 1, 'Dark module must be set at (size-8, 8)');

    const rawFmt = copy1 ^ 0x5412;
    assert.equal((rawFmt >>> 13) & 0b11, 0b01, 'ECC level must be L (0b01)');
    assert.equal((rawFmt >>> 10) & 0b111, mask, 'Format mask bits must match qr.mask');
    let rem = rawFmt;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    assert.equal(rem, 0, 'BCH(15,5) remainder must be 0');
  }
});

// 4. cloud-sync.js key clearing & med_code_pinned tombstones
test('newer explicit api_keys_updated_at clears secondary keys while legacy payload preserves them', () => {
  const local = {
    apiKey: 'AIzaKEEP', groqKey: 'gsk_OLD', deepgramKey: 'dg_OLD',
    apiKeysUpdatedAt: 100, apiKeysExplicitlyCleared: false,
    vocab: [], vocabTombstones: {}, snippets: [], snippetTombstones: {}, history: [],
  };
  const remoteExplicit = {
    settings_updated_at: 200,
    shared_settings: {
      api_keys_updated_at: 200,
      sync_api_keys_enabled: true,
      providers: { gemini: { api_key: 'AIzaKEEP' } },
      custom_stt_api_key: '',
      deepgram_api_key: '',
    },
  };
  const res1 = mergeCloudSyncPayloads(local, remoteExplicit, { nowMs: 1000 });
  assert.equal(res1.nextLocalState.apiKey, 'AIzaKEEP');
  assert.equal(res1.nextLocalState.groqKey, '');
  assert.equal(res1.nextLocalState.deepgramKey, '');
  assert.equal(res1.uploadPayload.shared_settings.custom_stt_api_key, '');

  const remoteLegacy = {
    settings_updated_at: 200,
    shared_settings: {
      sync_api_keys_enabled: true,
      providers: { gemini: { api_key: 'AIzaNEW' } },
    },
  };
  const res2 = mergeCloudSyncPayloads(local, remoteLegacy, { nowMs: 1000 });
  assert.equal(res2.nextLocalState.apiKey, 'AIzaNEW');
  assert.equal(res2.nextLocalState.groqKey, 'gsk_OLD');
  assert.equal(res2.nextLocalState.deepgramKey, 'dg_OLD');
});

test('med_code_pinned tombstones prevent deleted favorites from resurrecting and allow re-add', () => {
  const res = mergeCloudSyncPayloads(
    { vocab: [], snippets: [], history: [] },
    {
      med_code_pinned: {
        icd10: [{ code: 'I10', name: '高血壓', updated_at: 200 }],
        nhi: [{ code: '19001C', name: '超音波', updated_at: 200 }],
        tombstones: { 'nhi:19001C': 300 },
      },
    },
    {
      localMedFavorites: [{ type: 'nhi', code: '19001C', name: '超音波', updated_at: 600 }],
      localMedFavTombstones: { 'icd10:I10': 500 },
      nowMs: 1000,
    },
  );
  assert.equal(res.uploadPayload.med_code_pinned.icd10.length, 0);
  assert.equal(res.medFavTombstones['icd10:I10'], 500);
  assert.equal(res.uploadPayload.med_code_pinned.nhi.length, 1);
  assert.equal(res.medFavoritesFlat[0].code, '19001C');
});

test('Web cloud sync preserves Windows desktop_hotkeys payload verbatim across round-trip', () => {
  const desktopHotkeys = {
    updated_at: 1735465000000,
    trigger_mode: 'toggle',
    dictate_hotkey: 'mouse_middle+mouse_x1',
    edit_hotkey: '',
    translate_hotkey: 'f8',
    quick_search_hotkey: 'ctrl+shift+f',
    zhuyin_lookup_hotkey: 'alt+z',
    zhuyin_pinned_hotkey: '',
    script_convert_hotkey: 'alt+s',
    teleprompter_hotkey: 'ctrl+alt+p',
    mouse_chord_buffer_enabled: true,
    mouse_right_cancel_enabled: true,
    mouse_hold_passthrough_enabled: false,
    mouse_gesture_switch_enabled: true,
    fullscreen_pause_mouse_enabled: true,
  };
  const res = mergeCloudSyncPayloads(
    { vocab: [], snippets: [], history: [], settingsUpdatedAt: 1735469999000 },
    { settings_updated_at: 1735465000000, desktop_hotkeys: desktopHotkeys, shared_settings: {} },
    { nowMs: 1735470000000 },
  );
  assert.deepEqual(res.uploadPayload.desktop_hotkeys, desktopHotkeys);
});

// 5. web-teleprompter.js
test('teleprompter highlight parser, duration estimator, and voice cursor advance', () => {
  const txt = '開場【自然朗讀】以及**直視鏡頭**結尾';
  const tokens = parseTeleprompterHighlights(txt);
  assert.deepEqual(tokens.filter(t => t.hl).map(t => t.text), ['自然朗讀', '直視鏡頭']);
  assert.equal(tokens[0].rawStart, 0);
  assert.equal(tokens[0].rawEnd, 2);
  assert.equal(tokens[1].rawStart, 2);
  assert.equal(tokens[1].rawEnd, 8);
  assert.equal(tokens[3].rawStart, 10);
  assert.equal(tokens[3].rawEnd, 18);
  assert.equal(tokens[tokens.length - 1].rawEnd, txt.length);
  const partial = advanceTeleprompterCursor(txt, 0, '自然朗讀');
  assert.equal(partial, 7);
  assert.ok(tokens[1].rawEnd > partial, 'Highlight token must not dim prematurely before closing bracket');
  assert.equal(formatReadingDuration('一二三四五六七', 210), '約 2 秒');
  const script = '大家好歡迎體驗跨平台提詞器現在您可以直接照著畫面自然朗讀不需要死背台詞';
  const next = advanceTeleprompterCursor(script, 0, '體驗跨平台提詞器');
  assert.ok(next > 6, `Expected cursor > 6, got ${next}`);
});

test('WebTeleprompterAligner handles homophones, variants, Taiwan accents, and digit expansion', () => {
  const mockZy = new Map([
    ['藉', ['ㄐㄧㄝˋ']], ['借', ['ㄐㄧㄝˋ']],
    ['由', ['ㄧㄡˊ']],
    ['臨', ['ㄌㄧㄣˊ']], ['林', ['ㄌㄧㄣˊ']],
    ['床', ['ㄔㄨㄤˊ']],
    ['實', ['ㄕˊ']], ['時', ['ㄕˊ']],
    ['證', ['ㄓㄥˋ']], ['政', ['ㄓㄥˋ']],
    ['跨', ['ㄎㄨㄚˋ']], ['平', ['ㄆㄧㄥˊ']],
    ['台', ['ㄊㄞˊ']], ['臺', ['ㄊㄞˊ']],
    ['提', ['ㄊㄧˊ']], ['詞', ['ㄘˊ']],
    ['機', ['ㄐㄧ']], ['器', ['ㄑㄧˋ']],
  ]);
  const a1 = new WebTeleprompterAligner('今天藉由臨床實證分享經驗', { zhuyinLookup: mockZy });
  const r1 = a1.feedTranscript('今天借由林床時政');
  assert.equal(r1.matched, true);
  assert.equal(r1.charIndex, 8, `Expected cursor at end of 臨床實證 (8), got ${r1.charIndex}`);

  const a2 = new WebTeleprompterAligner('歡迎體驗跨平台提詞機現在開始', { zhuyinLookup: mockZy });
  const r2 = a2.feedTranscript('跨平臺提詞器');
  assert.equal(r2.matched, true);
  assert.ok(r2.charIndex >= 9, `Expected variant + tail-substitution match >= 9, got ${r2.charIndex}`);

  const a3 = new WebTeleprompterAligner('開啟 0-Token 語音跟讀，妊娠 32 週追蹤');
  const r3 = a3.feedTranscript('開啟零 token 語音跟讀');
  assert.equal(r3.matched, true);
  assert.ok(r3.charIndex >= 14, `Expected 0-Token expansion match >= 14, got ${r3.charIndex}`);
  const r4 = a3.feedTranscript('妊娠三十二週');
  assert.equal(r4.matched, true);
  assert.ok(r4.charIndex >= 21, `Expected 32->三十二 match >= 21, got ${r4.charIndex}`);
});

test('WebTeleprompterAligner holds position on improvisation, resumes, and relocks across jump', () => {
  const script = '第一段開場白先跟大家打招呼。第二段介紹今日重點醫療新知與臨床觀察。第三段結語提醒各位記得準時回診追蹤。';
  const aligner = new WebTeleprompterAligner(script);
  const s1 = aligner.feedTranscript('第一段開場白');
  assert.equal(s1.matched, true);
  const heldPos = s1.charIndex;

  // Improvisation off-script must stay put
  const imp = aligner.feedTranscript('今天外面天氣真的很冷記得多穿一件外套');
  assert.equal(imp.matched, false);
  assert.equal(imp.charIndex, heldPos);

  // Resume smoothly after pause
  const s2 = aligner.feedTranscript('先跟大家打招呼');
  assert.equal(s2.matched, true);
  assert.ok(s2.charIndex > heldPos);

  // Simulate SpeechRecognition restart & jump far ahead (miss streak triggers global relock on 4th miss)
  aligner.notifyUtteranceReset();
  const farScript = '開頭段落說明背景資訊。' + '中間補充說明內容不重複的文字甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥。'.repeat(2) + '最後壓軸結論請大家立即行動預約諮詢。';
  const aJump = new WebTeleprompterAligner(farScript);
  assert.equal(aJump.feedTranscript('開頭段落說明').matched, true);
  let res;
  for (let k = 0; k < 4; k++) res = aJump.feedTranscript('最後壓軸結論請大家');
  assert.equal(res.matched, true, 'Expected 4th high-confidence miss to trigger global relock');
  assert.ok(res.charIndex > farScript.indexOf('最後壓軸結論'), `Expected relocked cursor past jump target, got ${res.charIndex}`);
});

// 6. web-ai-providers.js & multi-provider cloud sync
test('WebAiProviders defines all 6 providers, preserves custom model IDs, and strips <think> blocks', () => {
  assert.deepEqual(PROVIDER_ORDER, ['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek']);
  assert.ok(WEB_PROVIDERS.gemini.models.length >= 8);
  assert.ok(WEB_PROVIDERS.groq.models.length >= 6);
  assert.ok(WEB_PROVIDERS.openai.models.length >= 5);
  assert.ok(WEB_PROVIDERS.claude.models.length >= 4);
  assert.ok(WEB_PROVIDERS.openrouter.models.length >= 5);
  assert.ok(WEB_PROVIDERS.deepseek.models.length >= 2);

  assert.equal(sanitizeModelId('models/gemini-2.5-pro-exp'), 'gemini-2.5-pro-exp');
  assert.equal(sanitizeModelId('deepseek/deepseek-chat-v3-0324:free'), 'deepseek/deepseek-chat-v3-0324:free');
  assert.equal(sanitizeModelId('bad model id!'), 'gemini-flash-latest');

  assert.equal(stripReasoningThinkTags('<think>internal plan\nline2</think>\n最終結果'), '最終結果');
  assert.equal(stripReasoningThinkTags('前文<think>streaming...'), '前文');
  assert.equal(stripReasoningThinkTags('乾淨輸出文字'), '乾淨輸出文字');
});

test('cloud-sync.js merges openai, claude, deepseek keys/models and custom_stt_model', () => {
  const local = {
    apiKey: '', groqKey: '', deepgramKey: '',
    openaiKey: '', claudeKey: '', openrouterKey: '', deepseekKey: '',
    apiKeysUpdatedAt: 0, apiKeysExplicitlyCleared: false,
    vocab: [], vocabTombstones: {}, snippets: [], snippetTombstones: {}, history: [],
  };
  const remote = {
    settings_updated_at: 1000,
    shared_settings: {
      api_keys_updated_at: 1000,
      sync_api_keys_enabled: true,
      custom_stt_model: 'whisper-large-v3',
      providers: {
        gemini: { api_key: 'AIzaG1', model: 'gemini-2.5-flash' },
        openai: { api_key: 'sk-oai-1', model: 'gpt-4.1-mini', base_url: 'https://api.openai.com/v1' },
        claude: { api_key: 'sk-ant-1', model: 'claude-sonnet-4-5' },
        deepseek: { api_key: 'sk-ds-1', model: 'deepseek-reasoner', base_url: 'https://api.deepseek.com/v1' },
      },
    },
  };
  const res = mergeCloudSyncPayloads(local, remote, { nowMs: 2000 });
  assert.equal(res.nextLocalState.openaiKey, 'sk-oai-1');
  assert.equal(res.nextLocalState.claudeKey, 'sk-ant-1');
  assert.equal(res.nextLocalState.deepseekKey, 'sk-ds-1');
  assert.equal(res.nextLocalState.openaiModel, 'gpt-4.1-mini');
  assert.equal(res.nextLocalState.claudeModel, 'claude-sonnet-4-5');
  assert.equal(res.nextLocalState.deepseekModel, 'deepseek-reasoner');
  assert.equal(res.nextLocalState.groqSttModel, 'whisper-large-v3');
  assert.equal(res.uploadPayload.shared_settings.providers.claude.api_key, 'sk-ant-1');
  assert.equal(res.uploadPayload.shared_settings.custom_stt_model, 'whisper-large-v3');
});

test('WebAiProviders filters non-chat models, auto-heals saved TTS model, preserves discovered label, and formats terms error', () => {
  for (const bad of [
    ['groq', 'canopylabs/orpheus-v1-english'],
    ['groq', 'canopylabs/orpheus-arabic-saudi'],
    ['groq', 'playai-tts'],
    ['groq', 'whisper-large-v3'],
    ['groq', 'meta-llama/llama-prompt-guard-2-86m'],
    ['openai', 'dall-e-3'],
    ['openai', 'text-embedding-3-small'],
    ['openai', 'gpt-4o-realtime-preview'],
    ['openai', 'gpt-3.5-turbo-instruct'],
  ]) {
    assert.equal(isChatCapableModelId(bad[0], bad[1]), false, `Expected ${bad[0]}:${bad[1]} to be filtered`);
  }
  for (const good of [
    ['groq', 'llama-3.3-70b-versatile'],
    ['groq', 'qwen/qwen3-32b'],
    ['groq', 'moonshotai/kimi-k2-instruct'],
    ['openai', 'gpt-4.1-mini'],
  ]) {
    assert.equal(isChatCapableModelId(good[0], good[1]), true, `Expected ${good[0]}:${good[1]} to be allowed`);
  }

  const prevState = globalThis.state;
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.state = { aiEngine: 'groq', groqModel: 'canopylabs/orpheus-v1-english' };
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    assert.equal(getProviderModel('groq'), 'llama-3.3-70b-versatile');
    assert.equal(globalThis.state.groqModel, 'llama-3.3-70b-versatile');

    mem.set('ttw_discovered_models_v1', JSON.stringify({ groq: ['moonshotai/kimi-k2-instruct', 'canopylabs/orpheus-v1-english'] }));
    globalThis.state.groqModel = 'moonshotai/kimi-k2-instruct';
    const merged = getMergedModelsForProvider('groq');
    const kimi = merged.find(([id]) => id === 'moonshotai/kimi-k2-instruct');
    assert.ok(kimi, 'Expected discovered chat model in merged list');
    assert.equal(kimi[1], 'moonshotai/kimi-k2-instruct（線上偵測）');
    assert.equal(merged.find(([id]) => id === 'canopylabs/orpheus-v1-english'), undefined);
  } finally {
    if (prevState === undefined) delete globalThis.state; else globalThis.state = prevState;
    if (prevStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevStorage;
  }

  const fullUrl = 'https://console.groq.com/playground?model=canopylabs/orpheus-v1-english';
  const formatted = formatProviderApiError('Groq', 400, JSON.stringify({
    error: { message: `The model \`canopylabs/orpheus-v1-english\` requires terms acceptance. Please have the org admin accept the terms at ${fullUrl}` },
  }));
  assert.ok(formatted.includes('API Key 驗證正常'));
  assert.ok(formatted.includes(fullUrl), `Expected full URL intact in: ${formatted}`);
});

test('shared_spec data & golden_vectors pii_redactor stay aligned with Windows and Android', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const SHARED_SPEC = require('../shared-spec-data.js');
  const { redactClinicalPii } = require('../web-pii-redactor.js');
  const golden = JSON.parse(fs.readFileSync(path.join(testDir, 'golden_vectors.json'), 'utf8'));

  assert.equal(SHARED_SPEC.EXPECTED_LANGUAGE_COUNT, 25);
  assert.equal(SHARED_SPEC.LANGUAGES_META.length, 25);
  assert.equal(SHARED_SPEC.PROVIDER_ORDER[0], 'gemini');
  assert.equal(SHARED_SPEC.PROVIDER_ORDER[SHARED_SPEC.PROVIDER_ORDER.length - 1], 'deepseek');
  assert.equal(SHARED_SPEC.TELEMETRY_DEFAULT_OPT_IN, false);
  assert.match(SHARED_SPEC.MANIFEST_ED25519_PUBLIC_KEY, /^[0-9a-f]{64}$/);

  for (const c of golden.pii_redactor) {
    const res = redactClinicalPii(c.raw);
    for (const req of c.must_contain) {
      assert.ok(res.text.includes(req), `[${c.id}] missing ${req} in: ${res.text}`);
    }
    for (const ban of c.must_not_contain) {
      assert.ok(!res.text.includes(ban), `[${c.id}] leaked ${ban} in: ${res.text}`);
    }
  }
});

test('Layer 1: semantic tiers resolve catalog targets while existing saved gemini-transcribe-1 stays pinned & untouched', () => {
  assert.equal(isChatCapableModelId('gemini', 'gemini-transcribe-1'), true);
  assert.equal(isChatCapableModelId('gemini', 'gemini-transcribe-2'), true);
  assert.equal(isChatCapableModelId('gemini', 'gemini-transcribe-live-1'), true);
  assert.equal(isChatCapableModelId('openai', 'gpt-4o-transcribe'), false);

  const prevState = globalThis.state;
  const prevStorage = globalThis.localStorage;
  const mem = new Map([['ttw_model', 'gemini-transcribe-1']]);
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  globalThis.state = { aiEngine: 'gemini', model: 'gemini-transcribe-1' };
  try {
    // Existing saved gemini-transcribe-1 defaults to 'pinned' and is NEVER overwritten
    assert.equal(getProviderModelTier('gemini'), 'pinned');
    assert.equal(getProviderModel('gemini'), 'gemini-transcribe-1');
    assert.equal(globalThis.state.model, 'gemini-transcribe-1');
    assert.equal(resolveSuccessorModel('gemini', 'gemini-transcribe-1'), 'gemini-transcribe-1');

    // Explicit semantic tiers dynamically resolve from catalog tier_targets
    setProviderModelTier('gemini', 'fast');
    assert.equal(getProviderModel('gemini'), 'gemini-flash-lite-latest');
    assert.equal(globalThis.state.model, 'gemini-flash-lite-latest');

    setProviderModelTier('gemini', 'pro');
    assert.equal(getProviderModel('gemini'), 'gemini-pro-latest');

    setProviderModelTier('gemini', 'audio_long');
    assert.equal(getProviderModel('gemini'), 'gemini-transcribe-1');
    assert.equal(globalThis.state.model, 'gemini-transcribe-1');

    setProviderModelTier('claude', 'pro');
    assert.equal(getProviderModel('claude'), 'claude-opus-4-1');
    assert.equal(globalThis.state.claudeModel, 'claude-opus-4-1');
  } finally {
    if (prevState === undefined) delete globalThis.state; else globalThis.state = prevState;
    if (prevStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevStorage;
  }
});

test('Layer 2: Ed25519 signature verification on data/models_catalog.json, anti-rollback & evergreen STT chains', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const signedDoc = JSON.parse(fs.readFileSync(path.join(siteDir, 'data', 'models_catalog.json'), 'utf8'));

  assert.equal(await verifyModelsCatalogSignature(signedDoc), true, 'Official signed models_catalog.json must verify');

  const tampered = JSON.parse(JSON.stringify(signedDoc));
  tampered.providers.openai.tier_targets.balanced = 'evil-injected-model';
  assert.equal(await verifyModelsCatalogSignature(tampered), false, 'Tampered tier_targets must fail Ed25519 verification');

  // Generate ephemeral Ed25519 test keypair via WebCrypto to test anti-rollback & OTA caching
  const kp = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pubHex = Buffer.from(await globalThis.crypto.subtle.exportKey('raw', kp.publicKey)).toString('hex');
  const signWithTestKey = async (docObj) => {
    const copy = JSON.parse(JSON.stringify(docObj));
    const sigBuf = await globalThis.crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, buildModelsCatalogSigningPayload(copy));
    copy.signature_ed25519 = Buffer.from(sigBuf).toString('hex');
    return copy;
  };

  const rollbackDoc = await signWithTestKey({ ...signedDoc, catalog_seq: getBuiltinModelsCatalog().catalog_seq - 1 });
  assert.equal(await validateAndAcceptRemoteCatalog(rollbackDoc, { publicKeyHex: pubHex }), null, 'Downgraded catalog_seq must be rejected');

  const futureSeq = signedDoc.catalog_seq + 5;
  const futureDoc = await signWithTestKey({ ...signedDoc, catalog_seq: futureSeq });
  const accepted = await validateAndAcceptRemoteCatalog(futureDoc, { publicKeyHex: pubHex });
  assert.ok(accepted && accepted.catalog_seq === futureSeq, 'Valid higher catalog_seq must be accepted');
  // Cannot roll back from cachedSeq=futureSeq down to signedDoc.catalog_seq
  const replayOld = await signWithTestKey({ ...signedDoc, catalog_seq: futureSeq - 1 });
  assert.equal(await validateAndAcceptRemoteCatalog(replayOld, { cachedSeq: futureSeq, publicKeyHex: pubHex }), null);

  // Evergreen STT options include nova-3, nova-2, gpt-4o-transcribe, gpt-4o-mini-transcribe
  const sttIds = STT_ENGINE_OPTIONS.map(([id]) => id);
  assert.ok(sttIds.includes('deepgram:nova-3'));
  assert.ok(sttIds.includes('deepgram:nova-2'));
  assert.ok(sttIds.includes('openai:gpt-4o-transcribe'));
  assert.ok(sttIds.includes('openai:gpt-4o-mini-transcribe'));

  // 24h background throttle & localStorage OTA cache
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  let netHits = 0;
  try {
    const r1 = await refreshRemoteModelsCatalog({
      force: true,
      nowMs: 1_700_000_000_000,
      urls: ['https://test.local/models_catalog.json'],
      fetchFn: async () => { netHits++; return { ok: true, status: 200, json: async () => signedDoc }; },
    });
    assert.equal(r1.updated, true);
    assert.equal(netHits, 1);
    assert.ok(mem.has('ttw_models_catalog_ota_v1'));

    const r2 = await refreshRemoteModelsCatalog({
      force: false,
      nowMs: 1_700_000_000_000 + 3600_000,
      urls: ['https://test.local/models_catalog.json'],
      fetchFn: async () => { netHits++; return { ok: true, status: 200, json: async () => signedDoc }; },
    });
    assert.equal(r2.reason, 'throttled');
    assert.equal(netHits, 1, 'Must not re-fetch within 24h window');
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevStorage;
  }
});

test('Layer 3 & Layer 4: snapshot sorting, header-only Gemini discovery, 404/400 self-healing & reasoning temperature adaptation', async () => {
  assert.equal(isDatedSnapshotModelId('gpt-4o-2024-08-06'), true);
  assert.equal(isDatedSnapshotModelId('claude-3-5-sonnet-20241022'), true);
  assert.equal(isDatedSnapshotModelId('gpt-4.1-mini'), false);
  assert.equal(isDatedSnapshotModelId('deepseek/deepseek-chat-v3-0324:free'), false);
  assert.deepEqual(
    sortModelsNonSnapshotFirst(['gpt-4o-2024-08-06', 'gpt-4.1', 'gpt-4-0613', 'chatgpt-4o-latest']),
    ['chatgpt-4o-latest', 'gpt-4.1', 'gpt-4-0613', 'gpt-4o-2024-08-06'],
  );

  // Strict exclusion of 401/402/403/429 from deprecated self-healing
  assert.equal(isDeprecatedModelError(401, 'model_not_found invalid_api_key'), false);
  assert.equal(isDeprecatedModelError(402, 'insufficient_quota'), false);
  assert.equal(isDeprecatedModelError(403, 'forbidden model'), false);
  assert.equal(isDeprecatedModelError(429, 'rate_limit model'), false);
  assert.equal(isDeprecatedModelError(404, '{"error":{"message":"The model `gpt-3.5-turbo-0613` does not exist"}}'), true);
  assert.equal(isDeprecatedModelError(400, 'model has been decommissioned'), true);
  assert.equal(resolveSuccessorModel('openai', 'gpt-3.5-turbo-0613'), 'gpt-4o-mini');
  assert.equal(resolveSuccessorModel('claude', 'claude-3-5-sonnet-20241022'), 'claude-sonnet-4-5');
  assert.equal(resolveSuccessorModel('gemini', 'gemini-1.5-pro-002'), 'gemini-pro-latest');

  const prevFetch = globalThis.fetch;
  const prevState = globalThis.state;
  const prevStorage = globalThis.localStorage;
  const prevToast = globalThis.showToast;
  const mem = new Map();
  const toasts = [];
  const calls = [];
  clearModelCapabilityCache();

  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  globalThis.showToast = (msg, kind) => toasts.push({ msg, kind });
  globalThis.state = {
    aiEngine: 'openai',
    apiKey: 'AIzaTEST',
    openaiKey: 'sk-test',
    openaiModel: 'gpt-3.5-turbo-0613',
    modelTiers: { openai: 'pinned' },
  };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const bodyObj = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url: u, headers: init?.headers || {}, body: bodyObj });
    if (u.includes('generativelanguage.googleapis.com/v1beta/models')) {
      return {
        ok: true, status: 200,
        json: async () => ({
          models: [
            { name: 'models/gemini-2.5-flash-001', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
      };
    }
    if (bodyObj?.model === 'gpt-3.5-turbo-0613') {
      return {
        ok: false, status: 404,
        text: async () => JSON.stringify({ error: { message: 'The model `gpt-3.5-turbo-0613` has been deprecated and does not exist.' } }),
      };
    }
    if (bodyObj?.model === 'o3-mini' && 'temperature' in bodyObj) {
      return {
        ok: false, status: 400,
        text: async () => JSON.stringify({ error: { message: "Unsupported parameter: 'temperature' is not supported with this model." } }),
      };
    }
    return {
      ok: true, status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ choices: [{ message: { content: `OK:${bodyObj?.model}` } }] }),
    };
  };

  try {
    // 1) Gemini /models discovery uses x-goog-api-key header and sorts non-snapshots first
    const gemList = await fetchOnlineModelsForProvider('gemini');
    assert.ok(!calls[0].url.includes('AIzaTEST'), 'Gemini API key must never appear in discovery URL');
    assert.equal(calls[0].headers['x-goog-api-key'], 'AIzaTEST');
    assert.deepEqual(gemList, ['gemini-3.8-flash', 'gemini-2.5-flash-001']);

    // 2) Runtime 404 deprecated model self-heals in-flight, persists state.openaiModel, and shows toast
    const healedOut = await callActiveTextStream('測試自癒', 'sys', null, { allowFallback: false });
    assert.equal(healedOut, 'OK:gpt-4o-mini');
    assert.equal(globalThis.state.openaiModel, 'gpt-4o-mini');
    assert.ok(toasts.some(t => t.msg.includes('原模型 gpt-3.5-turbo-0613 已退役，已自動無感升級至 gpt-4o-mini')));

    // 3) Reasoning model temperature 400 auto-adapts and caches capability for subsequent calls
    const beforeLen = calls.length;
    const rOut1 = await streamOpenAiCompatibleChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'o3-mini', systemPrompt: 'sys', userText: 'hi', label: 'OpenAI',
    });
    assert.equal(rOut1, 'OK:o3-mini');
    assert.equal(calls.length - beforeLen, 2, 'First o3-mini call retries once without temperature');
    assert.equal('temperature' in calls[calls.length - 1].body, false);
    assert.equal(hasNoTemperatureModelCached('o3-mini'), true);

    const beforeLen2 = calls.length;
    const rOut2 = await streamOpenAiCompatibleChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'o3-mini', systemPrompt: 'sys', userText: 'hi2', label: 'OpenAI',
    });
    assert.equal(rOut2, 'OK:o3-mini');
    assert.equal(calls.length - beforeLen2, 1, 'Second o3-mini call omits temperature immediately from cache');
    assert.equal('temperature' in calls[calls.length - 1].body, false);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevToast === undefined) delete globalThis.showToast; else globalThis.showToast = prevToast;
    if (prevState === undefined) delete globalThis.state; else globalThis.state = prevState;
    if (prevStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevStorage;
    clearModelCapabilityCache();
  }
});

// Cross-platform shared golden vectors (spoken disfluency + cloud sync tombstones)
test('web spoken formatter and cloud sync satisfy shared golden_vectors.json', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const url = await import('node:url');
  const dir = path.dirname(url.fileURLToPath(import.meta.url));
  const golden = JSON.parse(fs.readFileSync(path.join(dir, 'golden_vectors.json'), 'utf8'));

  for (const c of golden.spoken_disfluency_cases || []) {
    const out = formatSpokenText(c.raw, { polishLevel: c.polish_level, mode: 'dictate', isFinal: true });
    if (c.expected !== undefined) {
      assert.equal(out, c.expected, `${c.id} mismatch: ${out}`);
    }
    for (const tok of c.must_contain || []) {
      assert.ok(out.includes(tok), `${c.id} missing ${tok} in: ${out}`);
    }
    for (const tok of c.must_not_contain || []) {
      assert.ok(!out.includes(tok), `${c.id} leaked ${tok} in: ${out}`);
    }
  }

  const tv = golden.cloud_sync_merge?.tombstone_vs_readd;
  if (tv) {
    const local = {
      apiKey: 'AIzaK', groqKey: '', deepgramKey: '', apiKeysUpdatedAt: 100,
      vocab: [{ term: tv.readded_term, updated_at: tv.readded_edit_at }],
      vocabTombstones: {
        [tv.deleted_term.toLowerCase()]: tv.deleted_at,
        [tv.readded_term.toLowerCase()]: tv.readded_tombstone_at,
      },
      snippets: [], snippetTombstones: {}, history: [],
    };
    const remote = {
      vocab: [{ term: tv.deleted_term, updated_at: tv.deleted_remote_edit_at }],
      vocab_tombstones: {},
    };
    const res = mergeCloudSyncPayloads(local, remote, { nowMs: 10000 });
    const terms = new Set(res.nextLocalState.vocab.map(v => v.term));
    assert.ok(!terms.has(tv.deleted_term), 'deleted term must stay tombstoned');
    assert.ok(terms.has(tv.readded_term), 'readded term with newer timestamp must survive');
  }
});

test('evergreen v3.0: min_reader_schema_version blocks overwrite, bot keys & allowlist enforced', () => {
  const local = { vocab: [], snippets: [], history: [] };
  assert.throws(
    () => mergeCloudSyncPayloads(local, { schema_version: 2, min_reader_schema_version: 2 }, { nowMs: 1000 }),
    /v2/,
  );
  const ok = mergeCloudSyncPayloads(local, { schema_version: 1, min_reader_schema_version: 1 }, { nowMs: 1000 });
  assert.equal(ok.uploadPayload.min_reader_schema_version, 1);

  const mc = require('../web-model-catalog.js');
  assert.equal(mc.isAllowedAiProviderUrl('https://api.openai.com/v1'), true);
  assert.equal(mc.isAllowedAiProviderUrl('https://evil.example/v1'), false);
  const trusted = mc.getTrustedCatalogPublicKeys();
  assert.ok(trusted.length >= 3, 'Expected Key A + Root + Key B');
});

// 7. Web v3.2.0 Security, Zero-Residue Clinic Wipe, Expiring 7-Key QR, OpenCC Pure-Glyph, Evergreen Runtime/Medical & NHIA Denial Guard
test('v3.2.0 security: idle auto-lock relocks ALL 7 provider keys and zero-residue wipe clears clinic data', () => {
  const { relockEncryptedWebKeysNow } = require('../web-modal-toast.js');
  const { performZeroResidueWebWipe, filterHallucination, _VAULT_KEY_SLOTS, _WIPE_SENSITIVE_LS_KEYS } = require('../app-vault-utils.js');
  const { buildSessionKeyPayload, encodeSessionKeyHash, consumeSessionHashOnBoot } = require('../web-qr-share.js');

  const prevLS = globalThis.localStorage, prevSS = globalThis.sessionStorage, prevSt = globalThis.state;
  const prevLoc = globalThis.location, prevHist = globalThis.history;
  const lsMap = new Map(), ssMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => lsMap.set(k, String(v)),
    removeItem: (k) => lsMap.delete(k),
  };
  globalThis.sessionStorage = {
    getItem: (k) => (ssMap.has(k) ? ssMap.get(k) : null),
    setItem: (k, v) => ssMap.set(k, String(v)),
    removeItem: (k) => ssMap.delete(k),
    clear: () => ssMap.clear(),
  };

  try {
    // A) Only OpenAI + Claude unlocked (no Gemini/Groq) -> auto-lock MUST trigger and clear ALL 7 slots
    lsMap.set('ttw_api_key_enc', '{"salt":"a","iv":"b","ct":"c"}');
    ssMap.set('ttw_openai_key_session', 'sk-oai-secret');
    ssMap.set('ttw_claude_key_session', 'sk-ant-secret');
    ssMap.set('ttw_deepseek_key_session', 'sk-ds-secret');
    globalThis.state = {
      apiKey: '', groqKey: '', deepgramKey: '',
      openaiKey: 'sk-oai-secret', claudeKey: 'sk-ant-secret', openrouterKey: 'sk-or-secret', deepseekKey: 'sk-ds-secret',
      googleEmail: 'dr@clinic.tw', googleToken: 'tok',
      history: [{ output_text: '病人病歷' }], vocab: [{ term: '子癇前症' }], snippets: [{ trigger: 't', content: 'c' }],
    };
    assert.equal(relockEncryptedWebKeysNow(), true);
    for (const [f, , , sk] of _VAULT_KEY_SLOTS) {
      assert.equal(globalThis.state[f], '', `${f} must be cleared on auto-lock`);
      assert.equal(ssMap.get(sk), undefined, `${sk} must be removed on auto-lock`);
    }

    // B) Zero-residue clinic wipe clears med history, clipboard, snapshots, teleprompter, relay & email
    for (const k of _WIPE_SENSITIVE_LS_KEYS) lsMap.set(k, 'sensitive');
    lsMap.set('ttw_openai_key', 'sk-leak');
    performZeroResidueWebWipe();
    for (const k of _WIPE_SENSITIVE_LS_KEYS) assert.equal(lsMap.has(k), false, `${k} must be wiped`);
    assert.equal(lsMap.has('ttw_openai_key'), false);
    assert.equal(globalThis.state.googleEmail, '');
    assert.equal(globalThis.state.history.length, 0);

    // C) 7-key expiring QR payload + expiry enforcement
    const qrPayload = buildSessionKeyPayload({ apiKey: 'AIza1', openaiKey: 'sk-2', claudeKey: 'sk-ant-3', aiEngine: 'claude' }, 100000);
    assert.equal(qrPayload.o, 'sk-2');
    assert.equal(qrPayload.c, 'sk-ant-3');
    assert.equal(qrPayload.e, 'claude');
    const hashStr = '#' + encodeSessionKeyHash(qrPayload);
    globalThis.history = { replaceState() {} };
    globalThis.location = { hash: hashStr, pathname: '/app.html', search: '' };
    assert.equal(consumeSessionHashOnBoot(100000 + 20 * 60 * 1000), false, 'Expired QR must be rejected');
    globalThis.location = { hash: hashStr, pathname: '/app.html', search: '' };
    assert.equal(consumeSessionHashOnBoot(100000 + 5000), true, 'Fresh QR within 10min must succeed');
    assert.equal(ssMap.get('ttw_claude_key_session'), 'sk-ant-3');

    // D) NO_SPEECH_TOKEN & HALLUCINATION_SUBSTRINGS filtering
    assert.equal(filterHallucination('[[NO_SPEECH]]'), '');
    assert.equal(filterHallucination('謝謝觀看'), '');
    assert.equal(filterHallucination('正常門診病歷紀錄'), '正常門診病歷紀錄');
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLS;
    if (prevSS === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prevSS;
    if (prevSt === undefined) delete globalThis.state; else globalThis.state = prevSt;
    if (prevLoc === undefined) delete globalThis.location; else globalThis.location = prevLoc;
    if (prevHist === undefined) delete globalThis.history; else globalThis.history = prevHist;
  }
});

test('v3.2.0 OpenCC pure-glyph T->S, Evergreen Runtime/Medical Ed25519 verify, real 78,839-row NHIA denial audit & Cloud Sync v2', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const zlib = require('node:zlib');
  const { fileURLToPath } = require('node:url');
  const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  // 1) Pure-glyph OpenCC T->S matches Taiwan terminology (no mainland lexical rewrite)
  const { parseOpenccPureTsv, convertToSimplifiedPure } = require('../web-chinese-script.js');
  const dict = parseOpenccPureTsv(fs.readFileSync(path.join(siteDir, 'data', 'opencc_ts_pure.tsv'), 'utf8'));
  assert.ok(dict.size > 2000, `Expected >2000 OpenCC entries, got ${dict.size}`);
  assert.equal(convertToSimplifiedPure('軟體系統追蹤', dict), '软体系统追踪');
  assert.equal(convertToSimplifiedPure('臺灣子癇前症產檢', dict), '台湾子痫前症产检');

  // 2) Runtime Endpoints + Medical Coding Catalog Ed25519 signature verification & anti-rollback
  const ev = require('../web-evergreen-runtime.js');
  const rtDoc = JSON.parse(fs.readFileSync(path.join(siteDir, 'data', 'runtime_endpoints_catalog.json'), 'utf8'));
  const medDoc = JSON.parse(fs.readFileSync(path.join(siteDir, 'data', 'medical_coding_catalog.json'), 'utf8'));
  assert.equal(await ev.verifyRuntimeEndpointsSignature(rtDoc), true, 'Signed runtime_endpoints_catalog.json must verify');
  assert.equal(await ev.verifyMedicalCatalogSignature(medDoc), true, 'Signed medical_coding_catalog.json must verify');
  const badRt = JSON.parse(JSON.stringify(rtDoc));
  badRt.tts.suisiann_url_template = 'https://evil.example/?q={taibun}';
  assert.equal(await ev.verifyRuntimeEndpointsSignature(badRt), false, 'Tampered runtime endpoints must fail Ed25519');
  assert.equal(await ev.validateAndAcceptRuntimeEndpoints(badRt), null, 'Non-allowlisted TTS URL must be rejected');

  // 3) Real 78,839-entry medical TSV.gz hydration + NHIA denial-prevention audit
  const medIdx = require('../web-med-full-index.js');
  const readGz = (name) => zlib.gunzipSync(fs.readFileSync(path.join(siteDir, 'data', 'medical', name))).toString('utf8');
  const stats = medIdx.hydrateMedIndexFromTexts({
    icd: readGz('icd10_2023_tw.tsv.gz'),
    nhi: readGz('nhi_codes_tw.tsv.gz'),
    parents: readGz('icd10_parents_tw.tsv.gz'),
    excludes1: readGz('icd10_excludes1_tw.tsv.gz'),
    paired: readGz('icd10_paired_tw.tsv.gz'),
  });
  assert.ok(stats.loaded && stats.icdCount > 70000 && stats.nhiCount > 5000, `Unexpected med stats: ${JSON.stringify(stats)}`);
  const hitsIcd = medIdx.searchFullMedCodes('O14.90', 5);
  assert.ok(hitsIcd.some(x => x.code === 'O14.90'), 'Must find O14.90 in full index');
  const hitsNhi = medIdx.searchFullMedCodes('19009C', 5);
  assert.ok(hitsNhi.some(x => x.code === '19009C'), 'Must find 19009C in full index');
  const audit = medIdx.auditClinicalMedCodes(['A00', 'A04.0', 'A05.0', 'A48.3']);
  assert.ok(audit.nonBillable.some(x => x.code === 'A00'), 'Must flag non-billable parent code A00');
  assert.ok(audit.excludes1Conflicts.length >= 1, 'Must flag Excludes1 conflict A04.0 vs A05.0');
  assert.ok(audit.pairedReminders.some(x => x.code === 'A48.3'), 'Must flag paired coding rule for A48.3');

  // 4) Cloud Sync V2 bidirectional shared settings + taiwanese<->nan_tw normalization + remote_wins
  const syncRes = mergeCloudSyncPayloads(
    {
      apiKey: 'AIza1', settingsUpdatedAt: 100, outputChineseScript: 'traditional',
      targetLang: 'en', style: 'natural', polishLevel: 'medium', vocab: [], snippets: [], history: [],
    },
    {
      settings_updated_at: 500,
      shared_settings: {
        output_chinese_script: 'simplified',
        translate_target_lang: 'taiwanese',
        style_preset: 'medical_formal',
        polish_level: 'light',
        whisper_mode: true,
        translate_bilingual: true,
        translate_bilingual_order: 'target_first',
      },
    },
    { nowMs: 1000 },
  );
  assert.equal(syncRes.remoteWins, true);
  assert.equal(syncRes.nextLocalState.outputChineseScript, 'simplified');
  assert.equal(syncRes.nextLocalState.targetLang, 'nan_tw');
  assert.equal(syncRes.nextLocalState.style, 'medical_formal');
  assert.equal(syncRes.nextLocalState.polishLevel, 'light');
  assert.equal(syncRes.nextLocalState.whisperMode, true);
  assert.equal(syncRes.uploadPayload.shared_settings.translate_target_lang, 'taiwanese');
  assert.equal(syncRes.uploadPayload.shared_settings.output_chinese_script, 'simplified');
});

test('Teleprompter AI writer offline parity, single-Gemini-key SRT parser & changelog archive freshness', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const writer = require('../web-teleprompter-writer.js');
  assert.equal(writer.targetPrompterCharBudget(210, 30), 105);
  assert.ok(writer.computePrompterBudgetHint('', 210, 30).includes('105 字'));
  const ins = writer.insertPrompterStageCue('大家好今天分享重點', 3, '[停頓]');
  assert.equal(ins.text, '大家好 [停頓] 今天分享重點');
  const draft30 = writer.offlineDraftPrompterScript('孕期血壓管理', 30);
  assert.ok(draft30.includes('【孕期血壓管理】') && draft30.includes('[停頓]'));
  const spoken = writer.offlineSpokenPrompterScript('成功率高達 95%，**核心關鍵**在於規律作息。');
  assert.ok(spoken.includes('【95%】') && spoken.includes('【核心關鍵】'));
  const spokenNested = writer.offlineSpokenPrompterScript('**提升 95% 效率**，而且【穩定度 99% 以上】，整體高達98.5%！');
  assert.ok(spokenNested.includes('【提升 95% 效率】') && spokenNested.includes('【穩定度 99% 以上】') && spokenNested.includes('【98.5%】'));
  assert.ok(!/【[^【】]*【/.test(spokenNested), `Must never produce nested highlight brackets: ${spokenNested}`);
  const condensed = writer.offlineCondensePrompterScript('換句話說，' + '這是一段需要被濃縮成三十秒口播的詳細說明句子。'.repeat(10), 210, 30);
  assert.ok(!condensed.includes('換句話說，') && condensed.length < 180);

  const srtMod = require('../srt-engine.js');
  // Compact SRT without blank lines or with whitespace-only blank lines must NOT collapse into cue #1
  const compactSrt = '1\n00:00:00,400 --> 00:00:02,500\n第一句字幕\nFirst line\n2\n00:00:02,600 --> 00:00:05,000\n2026\n   \n3\n00:00:05,100 --> 00:00:07,000\n第三句結論';
  const compactParsed = srtMod.parseWebSrtToCues(compactSrt);
  assert.equal(compactParsed.length, 3, `Expected 3 cues from compact SRT, got ${compactParsed.length}`);
  assert.equal(compactParsed[0].text, '第一句字幕\nFirst line');
  assert.equal(compactParsed[1].text, '2026');
  assert.equal(compactParsed[2].text, '第三句結論');
  const gemCues1 = srtMod.parseGeminiDirectSrtCues('1\n00:00:00,400 --> 00:00:02,500\n大家好歡迎收看\n\n2\n00:00:02,600 --> 00:00:05,000\n今天分享三個技巧', 120, 120.2);
  assert.equal(gemCues1.length, 2);
  assert.ok(Math.abs(gemCues1[0].st - 120.4) < 0.01);
  assert.ok(Math.abs(gemCues1[1].en - 125.0) < 0.01);
  const gemCues2 = srtMod.parseGeminiDirectSrtCues('[00:01.20] 第一句重點\n[00:03.80] 第二句結論', 60, 60);
  assert.equal(gemCues2.length, 2);
  assert.ok(gemCues2[0].st >= 61.1 && gemCues2[1].st >= 63.7);
  // Short MM:SS,mmm timestamps without HH: prefix must parse accurately instead of returning 0
  assert.ok(Math.abs(srtMod.parseWebSrtTime('00:02,400') - 2.4) < 0.001);
  assert.ok(Math.abs(srtMod.parseWebSrtTime('01:05.250') - 65.25) < 0.001);
  const gemShortSrt = srtMod.parseGeminiDirectSrtCues('1\n00:02,400 --> 00:05,800\n兩段式時間碼字幕', 10, 10);
  assert.equal(gemShortSrt.length, 1);
  assert.ok(Math.abs(gemShortSrt[0].st - 12.4) < 0.01 && Math.abs(gemShortSrt[0].en - 15.8) < 0.01);

  // Stage cue [停頓] must be masked out of spoken alignment & excluded from spoken char counts
  const { countSpokenUnits } = require('../web-teleprompter.js');
  const { maskStageCuesPreservingOffsets } = require('../web-teleprompter-aligner.js');
  const cueScript = '今天看重點。[停頓] 下一步很簡單。';
  assert.equal(maskStageCuesPreservingOffsets(cueScript).length, cueScript.length);
  assert.equal(countSpokenUnits('一二三四五 [停頓] [看鏡頭]'), 5);
  const cueAligner = new WebTeleprompterAligner(cueScript);
  const rCue1 = cueAligner.feedTranscript('今天看重點');
  assert.equal(rCue1.matched, true);
  const rCue2 = cueAligner.feedTranscript('下一步很簡單');
  assert.equal(rCue2.matched, true);
  assert.ok(rCue2.charIndex >= cueScript.indexOf('簡單') + 2, `Expected aligner to skip [停頓] cleanly, got ${rCue2.charIndex}`);

  const vj = JSON.parse(fs.readFileSync(path.join(siteDir, 'version.json'), 'utf8'));
  const archive = JSON.parse(fs.readFileSync(path.join(siteDir, 'data', 'changelog_archive.json'), 'utf8'));
  assert.equal(archive.windows[0].ver, vj.windows.version, 'Changelog archive latest Windows version must match version.json');
  assert.equal(archive.android[0].ver, vj.android.version, 'Changelog archive latest Android version must match version.json');
});

test('callGeminiDirectSrtChunk uses header-only x-goog-api-key, works when aiEngine !== gemini, resolves gemini-transcribe* & auto-heals 404', async () => {
  const srtMod = require('../srt-engine.js');
  const prevFetch = globalThis.fetch;
  const prevState = globalThis.state;
  const prevGetMdl = globalThis.getProviderModel;
  const prevCat = globalThis.WebModelCatalog;
  const seen = [];

  try {
    globalThis.state = { aiEngine: 'claude', model: 'gemini-transcribe-1', apiKey: '' };
    globalThis.WebModelCatalog = require('../web-model-catalog.js');
    globalThis.getProviderModel = () => globalThis.state.model;
    globalThis.fetch = async (url, init) => {
      seen.push({ url: String(url), headers: init?.headers || {}, body: JSON.parse(init.body) });
      if (String(url).includes('gemini-1.5-pro-002')) {
        return {
          ok: false,
          status: 404,
          text: async () => JSON.stringify({ error: { message: 'models/gemini-1.5-pro-002 is not found or deprecated' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '1\n00:00:00,300 --> 00:00:02,100\n原生音訊直出字幕' }] } }],
        }),
      };
    };

    const fakeBlob = new Blob([Uint8Array.from([82, 73, 70, 70])], { type: 'audio/wav' });
    const srtOut = await srtMod.callGeminiDirectSrtChunk(fakeBlob, 'audio/wav', 'AIzaUNSAVED_INPUT_KEY', 'sys');
    assert.ok(srtOut.includes('原生音訊直出字幕'));
    assert.equal(seen.length, 1);
    assert.ok(!seen[0].url.includes('AIzaUNSAVED_INPUT_KEY'), 'API key must never leak into Gemini URL');
    assert.ok(!seen[0].url.includes('gemini-transcribe'), 'Pseudo transcribe model ID must resolve to real Gemini model');
    assert.equal(seen[0].headers['x-goog-api-key'], 'AIzaUNSAVED_INPUT_KEY');
    assert.equal(seen[0].body.contents[0].parts[0].inlineData.mimeType, 'audio/wav');

    // Deprecated pinned Gemini model self-heals on 404
    globalThis.state.model = 'gemini-1.5-pro-002';
    const healedSrt = await srtMod.callGeminiDirectSrtChunk(fakeBlob, 'audio/wav', 'AIzaUNSAVED_INPUT_KEY', 'sys');
    assert.ok(healedSrt.includes('原生音訊直出字幕'));
    assert.equal(seen.length, 3);
    assert.ok(seen[2].url.includes('gemini-pro-latest'));
  } finally {
    globalThis.fetch = prevFetch;
    if (prevState === undefined) delete globalThis.state; else globalThis.state = prevState;
    if (prevGetMdl === undefined) delete globalThis.getProviderModel; else globalThis.getProviderModel = prevGetMdl;
    if (prevCat === undefined) delete globalThis.WebModelCatalog; else globalThis.WebModelCatalog = prevCat;
  }
});

test('custom translation glossary satisfies shared golden_vectors.json and composite tombstone sync', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const url = await import('node:url');
  const dir = path.dirname(url.fileURLToPath(import.meta.url));
  const contracts = JSON.parse(fs.readFileSync(path.join(dir, 'golden_vectors.json'), 'utf8')).translation_glossary_contracts;
  const vault = require('../app-vault-utils.js');

  for (const c of contracts.bulk_parse_cases) {
    const parsed = vault.parseBulkGlossaryText(c.line, 'id', 100);
    assert.equal(parsed.length, 1, `Expected 1 parsed entry for: ${c.line}`);
    assert.equal(parsed[0].source, c.expected.source);
    assert.equal(parsed[0].target, c.expected.target);
    assert.equal(parsed[0].aliases, c.expected.aliases);
    assert.equal(parsed[0].target_lang, 'id');
  }

  const lm = contracts.longest_match_cases;
  assert.deepEqual(vault.findGlossaryMatches(lm.forward_text, lm.entries, lm.forward_lang, false), lm.expected_forward_matches);
  assert.deepEqual(vault.findGlossaryMatches(lm.reverse_text, lm.entries, lm.reverse_lang, true), lm.expected_reverse_matches);

  const prevSt = globalThis.state;
  try {
    globalThis.state = { translationGlossary: lm.entries };
    const fwdPrompt = vault.buildGlossaryPrompt('id');
    assert.ok(fwdPrompt.includes('cong zhua bing dengan telur') && !fwdPrompt.includes('scallion pancake with egg'));
    const revPrompt = vault.buildGlossaryPrompt('zh_tw', 'id');
    assert.ok(revPrompt.includes('Reverse') && revPrompt.includes('"dan bing" → 蛋餅'));
  } finally {
    if (prevSt === undefined) delete globalThis.state; else globalThis.state = prevSt;
  }

  const cs = contracts.cloud_sync_composite_tombstone;
  const merged = mergeCloudSyncPayloads(
    { vocab: [], snippets: [], history: [], translationGlossary: cs.local_entries, translationGlossaryTombstones: cs.local_tombstones },
    { translation_glossary: cs.remote_entries, translation_glossary_tombstones: cs.remote_tombstones },
    { nowMs: 10000 },
  );
  const byKey = new Map(merged.nextLocalState.translationGlossary.map(g => [vault.normalizeGlossaryKey(g.target_lang, g.source), g]));
  for (const k of cs.expect_kept_keys) assert.ok(byKey.has(k), `Expected kept ${k}`);
  for (const k of cs.expect_deleted_keys) assert.ok(!byKey.has(k), `Expected deleted ${k}`);
  assert.equal(byKey.get('id::蔥抓餅')?.target, cs.expect_readded_target);
  assert.equal(vault.normalizeGlossaryLang('nan_tw'), 'taiwanese');
  assert.equal(vault.normalizeGlossaryLang('zh-tw'), 'zh_tw');
  assert.equal(merged.uploadPayload.translation_glossary.length, cs.expect_kept_keys.length);

  const zhNormMerged = mergeCloudSyncPayloads(
    { vocab: [], snippets: [], history: [], translationGlossary: [{ source: 'Hello', target: '你好', target_lang: 'zh-tw', aliases: '', updated_at: 1000 }], translationGlossaryTombstones: {} },
    { translation_glossary: [{ source: 'Hello', target: '哈囉', target_lang: 'zh_tw', aliases: '', updated_at: 2000 }], translation_glossary_tombstones: {} },
    { nowMs: 10000 },
  );
  assert.equal(zhNormMerged.nextLocalState.translationGlossary.length, 1);
  assert.equal(zhNormMerged.nextLocalState.translationGlossary[0].target_lang, 'zh_tw');
  assert.equal(zhNormMerged.nextLocalState.translationGlossary[0].target, '哈囉');
});

test('applyWebBackupObject clears tombstones and bumps updated_at so restored glossary and snippets survive cloud sync', () => {
  const vault = require('../app-vault-utils.js');
  const prevState = globalThis.state;
  const prevUpsert = globalThis.upsertVocab;
  const prevNormModel = globalThis.normalizeWebModel;
  try {
    globalThis.state = {
      vocab: [],
      vocabTombstones: {},
      snippets: [],
      snippetTombstones: { '舊片語': 9000, '已刪片語': 9000 },
      translationGlossary: [],
      translationGlossaryTombstones: { 'id::蛋餅': 9000, 'id::已刪翻譯': 9000 },
      history: [],
    };
    globalThis.upsertVocab = () => {};
    globalThis.normalizeWebModel = (m) => m;

    vault.applyWebBackupObject({
      snippets: [{ trigger: '舊片語', content: '還原片語', updated_at: 1000 }],
      translation_glossary: [{ source: '蛋餅', target: 'dan bing', target_lang: 'id', updated_at: 1000 }],
    });

    assert.equal(globalThis.state.snippetTombstones['舊片語'], undefined);
    assert.equal(globalThis.state.snippetTombstones['已刪片語'], 9000);
    assert.equal(globalThis.state.translationGlossaryTombstones['id::蛋餅'], undefined);
    assert.equal(globalThis.state.translationGlossaryTombstones['id::已刪翻譯'], 9000);

    const synced = mergeCloudSyncPayloads(
      globalThis.state,
      {
        snippet_tombstones: { '舊片語': 9000 },
        translation_glossary_tombstones: { 'id::蛋餅': 9000 },
      },
      { nowMs: Date.now() + 5000 },
    );
    assert.equal(synced.nextLocalState.snippets.length, 1);
    assert.equal(synced.nextLocalState.snippets[0].trigger, '舊片語');
    assert.equal(synced.nextLocalState.translationGlossary.length, 1);
    assert.equal(synced.nextLocalState.translationGlossary[0].target, 'dan bing');
  } finally {
    if (prevState === undefined) delete globalThis.state; else globalThis.state = prevState;
    if (prevUpsert === undefined) delete globalThis.upsertVocab; else globalThis.upsertVocab = prevUpsert;
    if (prevNormModel === undefined) delete globalThis.normalizeWebModel; else globalThis.normalizeWebModel = prevNormModel;
  }
});

test('tts-tw-sync applies live TTS TW manifest to homepage & download center elements safely', () => {
  const { applyTtsManifest, normalizeSha256 } = require('../tts-tw-sync.js');
  const validSha = '1340a3065aa4372dc66819aa77c2812b321679d50b3eb0639b9c568c4e5da580';
  assert.equal(normalizeSha256(validSha.toUpperCase()), validSha);
  assert.equal(normalizeSha256('not-a-hash'), '');

  const els = {
    ttsHomeVerBadge: { textContent: '' },
    ttsHomeDate: { textContent: '' },
    ttsHomeDlBtn: { textContent: '' },
    ttsHomeDirectBtn: { href: '' },
    ttsHomeLatestNote: { textContent: '' },
    ttsBadge: { textContent: '' },
    ttsUpdatedBadge: { textContent: '' },
    ttsSetupBtn: { textContent: '', href: '' },
    ttsShaCode: { textContent: '' },
  };
  const fakeDoc = { getElementById: (id) => els[id] || null };
  const res = applyTtsManifest(fakeDoc, {
    updated_at: '2026-12-31T21:24:26+08:00',
    windows: {
      version: '2.12.0',
      notes: '• 新增自動共用官網下載頁同步\n• 優化發音品質',
      direct_installer_url: 'https://github.com/Blue130icelog/typeless-voice-releases/releases/download/v2.12.0/TypelessVoice_Setup_v2.12.0.exe',
      installer_sha256: validSha,
    },
  });

  assert.equal(res.version, '2.12.0');
  assert.equal(els.ttsHomeVerBadge.textContent, 'v2.12.0');
  assert.equal(els.ttsHomeDlBtn.textContent, '前往下載 TTS TW（v2.12.0）');
  assert.ok(els.ttsHomeDirectBtn.href.includes('TypelessVoice_Setup_v2.12.0.exe'));
  assert.equal(els.ttsBadge.textContent, 'v2.12.0');
  assert.equal(els.ttsSetupBtn.textContent, '下載 TTS TW 安裝檔（v2.12.0）');
  assert.equal(els.ttsShaCode.textContent, validSha);
});

test('subpages.css declares .ss-storyboard base grid before @media breakpoints and prevents card overflow', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'subpages.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  const baseIdx = css.indexOf('.ss-storyboard {');
  const media920Idx = css.indexOf('@media (max-width: 920px)');
  const media640Idx = css.indexOf('@media (max-width: 640px)');
  assert.ok(baseIdx > 0 && media920Idx > 0 && media640Idx > 0, 'Missing .ss-storyboard or @media breakpoints');
  assert.ok(baseIdx < media920Idx, '.ss-storyboard base rule must precede @media (max-width: 920px)');
  assert.ok(baseIdx < media640Idx, '.ss-storyboard base rule must precede @media (max-width: 640px)');
  const cardMatch = css.match(/\.ss-card\s*\{([^}]*)\}/);
  assert.ok(cardMatch && /min-width:\s*0/.test(cardMatch[1]), '.ss-card must include min-width: 0');
});
