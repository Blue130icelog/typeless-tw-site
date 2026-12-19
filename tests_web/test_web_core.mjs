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
