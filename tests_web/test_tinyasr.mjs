import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SHARED_SPEC = require('../shared-spec-data.js');
globalThis.SHARED_SPEC = SHARED_SPEC;
const WebTinyAsr = require('../web-tinyasr.js');

const ROOT = path.resolve(import.meta.dirname, '..');

test('TinyASR catalog ships all 38 packs and 3 core files with valid SHA-256', () => {
  const core = WebTinyAsr.getCoreFiles();
  const packs = WebTinyAsr.getCatalogPacks();
  assert.equal(core.length, 3);
  assert.equal(packs.length, 38);
  for (const cf of core) {
    assert.match(cf.sha256, /^[0-9a-f]{64}$/);
    assert.ok(cf.expected_bytes > 10000);
  }
  for (const pk of packs) {
    assert.match(pk.sha256, /^[0-9a-f]{64}$/);
    assert.ok(pk.expected_bytes > 10 * 1024 * 1024);
    assert.ok(Array.isArray(pk.langs) && pk.langs.length >= 1);
  }
});

test('Language code lookup maps English, Spanish, Chinese and Vietnamese accurately', () => {
  assert.equal(WebTinyAsr.findPackForLang('en')?.id, 'tinyasr_en_ru_uk');
  assert.equal(WebTinyAsr.findPackForLang('es')?.id, 'tinyasr_es_it_pt');
  assert.equal(WebTinyAsr.findPackForLang('zh-Hant')?.id, 'tinyasr_zh');
  assert.equal(WebTinyAsr.findPackForLang('zh')?.id, 'tinyasr_zh');
  assert.equal(WebTinyAsr.findPackForLang('vi')?.id, 'tinyasr_vi');
  assert.equal(WebTinyAsr.findPackForLang('yue')?.id, 'tinyasr_yue');
});

test('Relaxed SIMD probe passes in Node 24 and both WASM binaries have full exports', () => {
  assert.equal(WebTinyAsr.supportsRelaxedSimd(), true);
  const need = [
    'tinyasr_alloc', 'tinyasr_dealloc', 'tinyasr_clock', 'tinyasr_load', 'tinyasr_set_para', 'tinyasr_free',
    'tinyasr_lang_count', 'tinyasr_lang', 'tinyasr_session_new', 'tinyasr_session_set_context',
    'tinyasr_session_push', 'tinyasr_session_finish', 'tinyasr_session_free',
    'tinyasr_file_new', 'tinyasr_file_set_context', 'tinyasr_file_push', 'tinyasr_file_finish',
    'tinyasr_file_next', 'tinyasr_file_position', 'tinyasr_file_free',
    'tinylid_alloc', 'tinylid_dealloc', 'tinylid_load', 'tinylid_set_vad', 'tinylid_detect', 'tinylid_free',
  ];
  for (const fname of ['tinyasr.wasm', 'tinyasr-relaxed.wasm']) {
    const buf = fs.readFileSync(path.join(ROOT, 'assets', 'wasm', fname));
    assert.equal(buf.subarray(0, 8).toString('hex'), '0061736d01000000');
    const mod = new WebAssembly.Module(buf);
    const exportsSet = new Set(WebAssembly.Module.exports(mod).map(e => e.name));
    for (const sym of need) assert.ok(exportsSet.has(sym), `${fname} missing ${sym}`);
  }
});

test('Event state machine handles partial, commit, replace and SRT cue aggregation', () => {
  let acc = { committed: [], partialOpen: [], partialTail: [], text: '', finalText: '' };
  acc = WebTinyAsr.applyTinyAsrEvents(acc, [
    { type: 'partial', open: [{ text: '你', start: 0.1, end: 0.2 }], tail: [{ text: '好', start: 0.2, end: 0.35 }] },
  ], 'zh-Hant');
  assert.equal(acc.text, '你好');
  assert.equal(acc.finalText, '');

  acc = WebTinyAsr.applyTinyAsrEvents(acc, [
    { type: 'commit', words: [{ text: '你好', start: 0.1, end: 0.4 }, { text: '世界', start: 0.4, end: 0.8 }] },
  ], 'zh-Hant');
  assert.equal(acc.finalText, '你好世界');

  acc = WebTinyAsr.applyTinyAsrEvents(acc, [
    { type: 'replace', words: [{ text: '你好，', start: 0.1, end: 0.4 }, { text: '世界。', start: 0.4, end: 0.8 }] },
  ], 'zh-Hant');
  assert.equal(acc.finalText, '你好，世界。');

  const cues = WebTinyAsr.wordsToSrtCues([
    { text: '今天', start: 0.0, end: 0.3 },
    { text: '天氣真好。', start: 0.3, end: 0.9 },
    { text: '明天', start: 2.1, end: 2.5 },
    { text: '去散步。', start: 2.5, end: 3.1 },
  ], 'zh-Hant');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, '今天天氣真好。');
  assert.equal(cues[1].text, '明天去散步。');
  assert.ok(cues[1].st >= 2.0);
});

test('Mixed CJK and English joins preserve spacing around Latin tokens', () => {
  const txt = WebTinyAsr.joinTinyAsrWords([
    { text: '我們用' }, { text: 'OpenAI' }, { text: 'API' }, { text: '測試' },
  ], 'zh-Hant');
  assert.equal(txt, '我們用OpenAI API測試');
  const en = WebTinyAsr.joinTinyAsrWords([
    { text: 'Hello' }, { text: 'world' }, { text: '!' },
  ], 'en');
  assert.equal(en, 'Hello world!');
});
