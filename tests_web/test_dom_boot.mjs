import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');

const BUILTIN_ALLOW = new Set([
  'if', 'for', 'while', 'switch', 'return', 'typeof', 'Boolean', 'String', 'Number',
  'Array', 'Object', 'Date', 'Math', 'JSON', 'console', 'document', 'window', 'navigator',
  'localStorage', 'sessionStorage', 'encodeURIComponent', 'decodeURIComponent', 'event', 'this',
]);

function makeStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
  };
}

function makeClassList(initial = '') {
  const set = new Set(String(initial).split(/\s+/).filter(Boolean));
  return {
    add(...xs) { xs.forEach(x => x && set.add(x)); },
    remove(...xs) { xs.forEach(x => set.delete(x)); },
    toggle(x, force) {
      if (force === true) { set.add(x); return true; }
      if (force === false) { set.delete(x); return false; }
      if (set.has(x)) { set.delete(x); return false; }
      set.add(x); return true;
    },
    contains(x) { return set.has(x); },
  };
}

function makeEl(tag = 'div', id = '', cls = '') {
  const attrs = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    value: '',
    checked: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    className: cls,
    classList: makeClassList(cls),
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    children: [],
    get options() { return el.children; },
    files: [],
    scrollTop: 0,
    scrollHeight: 100,
    clientHeight: 100,
    selectionStart: 0,
    selectionEnd: 0,
    appendChild(c) { el.children.push(c); return c; },
    removeChild(c) { el.children = el.children.filter(x => x !== c); return c; },
    remove() {},
    setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'class') el.classList = makeClassList(v); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener() {},
    removeEventListener() {},
    focus() {},
    blur() {},
    click() {},
    scrollTo() {},
    scrollIntoView() {},
    setSelectionRange() {},
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 40, right: 100, bottom: 40 }; },
    getContext() {
      return {
        clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
        fill() {}, arc() {}, roundRect() {}, save() {}, restore() {}, scale() {},
        createLinearGradient() { return { addColorStop() {} }; },
        fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '',
      };
    },
  };
  return el;
}

function registerElementsFromHtml(markup, byId) {
  for (const m of String(markup || '').matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"([^>]*)>/g)) {
    const tag = m[1];
    const id = m[2];
    const full = m[0];
    const clsM = full.match(/\bclass="([^"]*)"/);
    const el = makeEl(tag, id, clsM ? clsM[1] : '');
    if (/\bchecked\b/.test(full)) el.checked = true;
    const valM = full.match(/\bvalue="([^"]*)"/);
    if (valM) el.value = valM[1];
    byId.set(id, el);
  }
}

test('app.html sequential VM boot loads all local scripts with zero errors and exposes every inline handler', async () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'app.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1])
    .filter(s => !/^https?:\/\//.test(s));
  assert.ok(scriptSrcs.length >= 10, `Expected >= 10 local scripts, found ${scriptSrcs.length}`);

  const byId = new Map();
  registerElementsFromHtml(html, byId);

  const docEl = makeEl('html', '', '');
  const head = makeEl('head', '', '');
  const body = makeEl('body', '', '');
  const origBodyAppend = body.appendChild.bind(body);
  body.appendChild = (c) => {
    if (c && c.id) byId.set(c.id, c);
    if (c && typeof c.innerHTML === 'string' && c.innerHTML.includes('id="')) {
      registerElementsFromHtml(c.innerHTML, byId);
    }
    return origBodyAppend(c);
  };
  const doc = {
    documentElement: docEl,
    head,
    body,
    activeElement: null,
    visibilityState: 'visible',
    fullscreenElement: null,
    getElementById(id) { return byId.get(id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag, '', ''); },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {},
  };

  const sandbox = {
    console,
    document: doc,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: { protocol: 'https:', href: 'https://typeless.local/app.html', hash: '', search: '' },
    navigator: {
      userAgent: 'node-vm-smoke',
      clipboard: { writeText: async () => {}, readText: async () => '' },
      mediaDevices: null,
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: async () => ({ ok: false, status: 503, text: async () => '', json: async () => ({}) }),
    TextEncoder,
    TextDecoder,
    URL,
    Blob,
    Uint8Array,
    Int32Array,
    Float32Array,
    Map,
    Set,
    Array,
    Object,
    Promise,
    Error,
    RegExp,
    Math,
    Date,
    JSON,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 1280,
    innerHeight: 800,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const rel of scriptSrcs) {
    const abs = path.join(SITE_DIR, rel);
    assert.ok(fs.existsSync(abs), `Missing script file: ${rel}`);
    const code = fs.readFileSync(abs, 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }

  // Every inline handler function referenced by app.html & web-modals-init.js must be callable on window
  const modalsJs = fs.readFileSync(path.join(SITE_DIR, 'web-modals-init.js'), 'utf8');
  const missing = [];
  for (const [srcLabel, markup] of [['app.html', html], ['web-modals-init.js', modalsJs]]) {
    for (const m of markup.matchAll(/\b(on(?:click|change|input|keydown|keyup|submit))="([^"]+)"/g)) {
      const attr = m[1];
      const expr = m[2].replace(/'[^']*'/g, "''");
      for (const callM of expr.matchAll(/(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
        const fn = callM[1];
        if (BUILTIN_ALLOW.has(fn)) continue;
        if (typeof ctx[fn] !== 'function') missing.push(`${srcLabel} ${attr}: ${fn}`);
      }
    }
  }
  assert.deepEqual(missing, [], `Missing global inline handlers: ${missing.join(', ')}`);
  assert.equal(ctx.toggleOutputChineseScript(), 'simplified');
  assert.equal(byId.get('btnToggleChineseScript').textContent, '繁／簡：簡體');
  assert.equal(ctx.toggleOutputChineseScript(), 'traditional');
  assert.equal(byId.get('btnToggleChineseScript').textContent, '繁／簡：繁體');

  // Verify all 7 dynamically mounted modals from web-modals-init.js exist and open/close cleanly
  for (const modalId of ['onboardModal', 'rewriteModal', 'shadowModal', 'spotlightModal', 'batchVocabModal', 'aiVocabModal', 'healthModal']) {
    assert.ok(byId.get(modalId), `Dynamic modal #${modalId} was not mounted by web-modals-init.js`);
  }
  ctx.openWebOnboarding();
  assert.equal(byId.get('onboardModal').classList.contains('show'), true);
  ctx.closeWebOnboarding(false);
  assert.equal(byId.get('onboardModal').classList.contains('show'), false);

  ctx.openSpotlightSearch();
  assert.equal(byId.get('spotlightModal').classList.contains('show'), true);
  ctx.closeSpotlightSearch();
  assert.equal(byId.get('spotlightModal').classList.contains('show'), false);

  await ctx.runWebHealthCheck();
  assert.equal(byId.get('healthModal').classList.contains('show'), true);
  assert.ok(byId.get('healthList').innerHTML.includes('Ed25519'));
  ctx.closeHealthModal();
  assert.equal(byId.get('healthModal').classList.contains('show'), false);

  ctx.openBatchVocabModal();
  assert.equal(byId.get('batchVocabModal').classList.contains('show'), true);
  ctx.closeBatchVocabModal();
  assert.equal(byId.get('batchVocabModal').classList.contains('show'), false);

  ctx.openBatchGlossaryModal();
  assert.equal(byId.get('batchGlossaryModal').classList.contains('show'), true);
  byId.get('batchGlossaryLang').value = 'id';
  byId.get('batchGlossaryText').value = '* 蛋餅＝dan bing\n* 蔥抓餅加蛋＝cong zhua bing dengan telur';
  ctx.applyBatchGlossary();
  assert.equal(byId.get('batchGlossaryModal').classList.contains('show'), false);
  assert.equal(ctx.state.translationGlossary.length, 2);
  ctx.deleteGlossaryItem(0);
  assert.equal(ctx.state.translationGlossary.length, 1);
  assert.ok(Object.keys(ctx.state.translationGlossaryTombstones).length >= 1);

  ctx.state.apiKey = 'AIzaTestModalKey';
  ctx.state.history.unshift({
    id: 'h_modal_test',
    output_text: '病患王小明，身分證 A123456789，手機 0912-345-678',
    mode: 'dictate',
    starred: true,
    created_at: '2026-12-22 10:00',
  });
  ctx.openRewriteFromHistory(0);
  assert.equal(byId.get('rewriteModal').classList.contains('show'), true);
  assert.ok(byId.get('rwOrigText').value.includes('王小明'));
  ctx.closeRewriteModal();
  assert.equal(byId.get('rewriteModal').classList.contains('show'), false);

  ctx.openShadowCoach('Hello clinical shadowing test', 'en');
  assert.equal(byId.get('shadowModal').classList.contains('show'), true);
  ctx.closeShadowCoach();
  assert.equal(byId.get('shadowModal').classList.contains('show'), false);

  // Verify PII Shield protects both buildContextPrompt() and Speak-to-Edit _buildVoiceModePrompt('edit')
  ctx.toggleClinicalPiiShield(true);
  byId.get('chkCtxMemory').checked = true;
  byId.get('chkIncognito').checked = false;
  const ctxPrompt = ctx.buildContextPrompt();
  assert.ok(ctxPrompt.includes('<previous_context>'), 'Context memory should build prompt when enabled');
  assert.ok(!ctxPrompt.includes('A123456789') && !ctxPrompt.includes('0912-345-678'), `Context prompt leaked PII: ${ctxPrompt}`);
  vm.runInContext("editSourceText = '病人身分證 A123456789 聯絡 0912-345-678';", ctx);
  const editBuilt = ctx._buildVoiceModePrompt('edit');
  assert.ok(!editBuilt.userTxt.includes('A123456789') && !editBuilt.userTxt.includes('0912-345-678'), `Speak-to-Edit leaked PII: ${editBuilt.userTxt}`);
  ctx.toggleClinicalPiiShield(false);
  ctx.state.apiKey = '';
  ctx.state.history.length = 0;

  // Basic interactive smoke assertions across tabs
  const srtSel = byId.get('srtBiLangSelect');
  assert.equal(srtSel.children.length, 25, 'srtBiLangSelect must be populated with all 25 LANGUAGES');
  assert.equal(srtSel.value, 'en');

  ctx.switchTab('prompter');
  ctx.onPrompterTabOpened();
  ctx.onPrompterVoiceModeChanged();

  // Teleprompter layout controls: vertical eye-line & horizontal text offset
  ctx.onPrompterEyeYChanged(16);
  assert.equal(byId.get('prompterEyeGuide').style.top, '16%');
  assert.equal(byId.get('prompterEyeYLbl').textContent, '16%');

  ctx.onPrompterWidthChanged(50);
  ctx.onPrompterOffsetXChanged(-20);
  assert.equal(byId.get('prompterOffsetXLbl').textContent, '左 20%');
  const flowEl = byId.get('prompterTextFlow');
  const leftVal = parseFloat(flowEl.style.marginLeft);
  const wVal = parseFloat(flowEl.style.width);
  assert.equal(wVal, 50);
  assert.equal(leftVal, 5);

  ctx.onPrompterOffsetXChanged(20);
  assert.equal(byId.get('prompterOffsetXLbl').textContent, '右 20%');
  const rightLeft = parseFloat(flowEl.style.marginLeft);
  assert.equal(rightLeft, 45);
  assert.ok(rightLeft + parseFloat(flowEl.style.width) <= 100);

  // Anti-inflation regression: repeated eye-Y drags must NEVER mutate #prompterStage vertical padding
  const stageEl = byId.get('prompterStage');
  for (let k = 0; k < 20; k++) {
    ctx.onPrompterEyeYChanged(k % 3 === 0 ? 4 : (k % 3 === 1 ? 40 : 8));
  }
  assert.equal(stageEl.style.paddingTop || '', '', '#prompterStage paddingTop must stay empty to prevent border-box growth');
  assert.equal(stageEl.style.paddingBottom || '', '', '#prompterStage paddingBottom must stay empty to prevent border-box growth');
  ctx.onPrompterEyeYChanged(4);
  assert.equal(byId.get('prompterEyeGuide').style.top, '4%');
  assert.equal(byId.get('prompterEyeYLbl').textContent, '4%');
  assert.ok(flowEl.style.paddingTop && flowEl.style.paddingBottom, 'Inner #prompterTextFlow must own dynamic vertical padding');

  ctx.resetPrompterLayout();
  assert.equal(byId.get('prompterEyeGuide').style.top, '28%');
  assert.equal(byId.get('prompterEyeYLbl').textContent, '28%');
  assert.equal(byId.get('prompterOffsetXLbl').textContent, '置中');
  assert.equal(byId.get('prompterWidthLbl').textContent, '82%');
  assert.equal(parseFloat(flowEl.style.width), 82);
  assert.equal(parseFloat(flowEl.style.marginLeft), 9);

  // Verify Teleprompter AI Writer offline mode, budget badge persistence & pause cue insertion + crisp vector SVG mobile nav
  assert.ok(html.includes('class="mbnav-svg"') && !html.includes('<span class="mbnav-pill">音</span>'), 'Mobile bottom nav must use vector SVG icons');
  byId.get('prompterEditor').value = '換句話說，今天成功率達到 92%，**核心原則**非常清楚。';
  ctx.onPrompterTargetSecChanged(30);
  await ctx.runWebPrompterWriter('spoken');
  assert.ok(byId.get('prompterEditor').value.includes('【92%】') && byId.get('prompterEditor').value.includes('【核心原則】'));
  assert.ok(byId.get('prompterDurationLbl').textContent.includes('30 秒'), `Budget badge was overwritten: ${byId.get('prompterDurationLbl').textContent}`);
  ctx.insertWebPrompterPauseCue();
  assert.ok(byId.get('prompterEditor').value.includes('[停頓]'));
  assert.ok(byId.get('prompterDurationLbl').textContent.includes('30 秒'), 'Budget badge must persist after editor input');

  ctx.switchTab('voice');
  ctx.toggleWebTheme();
});

test('teleprompter voice-follow end-to-end simulation updates status, caret anchor, read-done spans, and stops cleanly', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'app.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1])
    .filter(s => !/^https?:\/\//.test(s));

  const byId = new Map();
  for (const m of html.matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"([^>]*)>/g)) {
    const clsM = m[0].match(/\bclass="([^"]*)"/);
    const el = makeEl(m[1], m[2], clsM ? clsM[1] : '');
    if (/\bchecked\b/.test(m[0])) el.checked = true;
    const valM = m[0].match(/\bvalue="([^"]*)"/);
    if (valM) el.value = valM[1];
    byId.set(m[2], el);
  }

  let activeRec = null;
  let stopCalls = 0;
  class FakeSpeechRecognition {
    constructor() { activeRec = this; this.lang = ''; this.interimResults = false; this.continuous = false; this.maxAlternatives = 1; }
    start() { if (this.onstart) this.onstart(); }
    stop() { stopCalls++; if (this.onend) this.onend(); }
  }

  const doc = {
    documentElement: makeEl('html'),
    head: makeEl('head'),
    body: makeEl('body'),
    activeElement: null,
    visibilityState: 'visible',
    fullscreenElement: null,
    getElementById(id) {
      if (id === 'tpCaretAnchor') {
        const flow = byId.get('prompterTextFlow')?.innerHTML || '';
        return flow.includes('id="tpCaretAnchor"') ? makeEl('span', 'tpCaretAnchor') : null;
      }
      return byId.get(id) || null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {},
  };

  const sandbox = {
    console,
    document: doc,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: { protocol: 'https:', href: 'https://typeless.local/app.html', hash: '', search: '' },
    navigator: { userAgent: 'node-vm-tp', clipboard: { writeText: async () => {}, readText: async () => '' }, mediaDevices: null },
    SpeechRecognition: FakeSpeechRecognition,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: async () => ({ ok: false, status: 503, text: async () => '', json: async () => ({}) }),
    TextEncoder, TextDecoder, URL, Blob, Uint8Array, Int16Array, Int32Array, Float32Array, Float64Array, DataView, ArrayBuffer,
    Map, Set, Array, Object, Promise, Error, RegExp, Math, Date, JSON,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 800,
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const rel of scriptSrcs) {
    vm.runInContext(fs.readFileSync(path.join(SITE_DIR, rel), 'utf8'), ctx, { filename: rel });
  }

  ctx.switchTab('prompter');
  ctx.togglePrompterPlay();
  assert.ok(activeRec, 'SpeechRecognition instance should be created on play');

  const spoken = '現在您可以直接照著畫面自然朗讀';
  activeRec.onresult({ resultIndex: 0, results: [{ length: 1, 0: { transcript: spoken } }] });

  const statusText = byId.get('prompterVoiceStatus').textContent;
  assert.ok(statusText.includes('剛聽到') && statusText.includes('自然朗讀'), `Unexpected voice status: ${statusText}`);
  const flowHtml = byId.get('prompterTextFlow').innerHTML;
  assert.ok(flowHtml.includes('id="tpCaretAnchor"'), 'Expected #tpCaretAnchor in rendered teleprompter flow');
  assert.ok(flowHtml.includes('tp-read-done'), 'Expected spoken text to be marked tp-read-done');

  // Test A: Verify multi-line script advances past "，\n" and never wraps <br> inside #tpCaretAnchor
  const multiScript = '大家好，\n歡迎體驗 Typeless TW【懸浮提詞器】。\n\n現在你可以直接看著畫面';
  ctx.applyMergedTeleprompterStore({
    active_script_id: 's_multi',
    settings: { font_size: 30, mirror_x: false, speed: 36, width_pct: 82, web_voice_engine: 'browser_sr' },
    scripts: [{ id: 's_multi', title: '多行測試', content: multiScript, last_char_index: 0, updated_at: 100 }],
    deleted: {},
  });
  activeRec.onresult({ resultIndex: 0, results: [{ length: 1, 0: { transcript: '大家好' } }] });
  const multiHtml = byId.get('prompterTextFlow').innerHTML;
  const anchorM = multiHtml.match(/<span id="tpCaretAnchor"[^>]*data-raw-start="(\d+)"[^>]*>([\s\S]*?)<\/span>/);
  assert.ok(anchorM, `Expected #tpCaretAnchor in multi-line HTML: ${multiHtml}`);
  assert.ok(!anchorM[2].includes('<br>'), `#tpCaretAnchor must never contain <br>: ${anchorM[0]}`);
  assert.ok(Number(anchorM[1]) >= 5, `Expected cursor to skip past "，\\n" to line 2 (>=5), got ${anchorM[1]}`);
  assert.ok(anchorM[2].includes('歡迎'), `Expected anchor to land on line 2 "歡迎", got ${anchorM[2]}`);

  ctx.pausePrompterIfPlaying();
  assert.ok(stopCalls >= 1, 'Expected recognizer.stop() on pausePrompterIfPlaying');
});

test('Doubao/third-party browser with Gemini key automatically uses AI REST sliding window fallback', async () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'app.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1])
    .filter(s => !/^https?:\/\//.test(s));

  const byId = new Map();
  for (const m of html.matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"([^>]*)>/g)) {
    const clsM = m[0].match(/\bclass="([^"]*)"/);
    const el = makeEl(m[1], m[2], clsM ? clsM[1] : '');
    if (/\bchecked\b/.test(m[0])) el.checked = true;
    const valM = m[0].match(/\bvalue="([^"]*)"/);
    if (valM) el.value = valM[1];
    byId.set(m[2], el);
  }

  let trackStopped = false;
  let capturedInterval = null;
  let capturedPcmCb = null;
  let capturedFetch = null;

  class FakeAudioContext {
    constructor() { this.state = 'running'; this.sampleRate = 16000; this.destination = {}; }
    async resume() {}
    createMediaStreamSource() { return { connect() {} }; }
    createScriptProcessor() { return { connect() {}, disconnect() {}, onaudioprocess: null }; }
    async close() {}
  }

  const doc = {
    documentElement: makeEl('html'),
    head: makeEl('head'),
    body: makeEl('body'),
    activeElement: null,
    visibilityState: 'visible',
    fullscreenElement: null,
    getElementById(id) {
      if (id === 'tpCaretAnchor') {
        const flow = byId.get('prompterTextFlow')?.innerHTML || '';
        return flow.includes('id="tpCaretAnchor"') ? makeEl('span', 'tpCaretAnchor') : null;
      }
      return byId.get(id) || null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {},
  };

  const sandbox = {
    console,
    document: doc,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: { protocol: 'https:', href: 'https://typeless.local/app.html', hash: '', search: '' },
    navigator: {
      userAgent: 'DoubaoBrowser-fake',
      clipboard: { writeText: async () => {}, readText: async () => '' },
      mediaDevices: {
        async getUserMedia() {
          return { getTracks: () => [{ stop() { trackStopped = true; } }] };
        },
      },
    },
    AudioContext: FakeAudioContext,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: (fn) => { capturedInterval = fn; return 77; },
    clearInterval: () => { capturedInterval = null; },
    fetch: async (url, init) => {
      capturedFetch = { url: String(url), headers: init?.headers || {} };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '大家好歡迎體驗 Typeless TW 跨平台提詞機' }] } }],
        }),
        text: async () => '',
      };
    },
    TextEncoder, TextDecoder, URL, Blob, Uint8Array, Int16Array, Int32Array, Float32Array, Float64Array, DataView, ArrayBuffer,
    Map, Set, Array, Object, Promise, Error, RegExp, Math, Date, JSON,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 800,
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const rel of scriptSrcs) {
    vm.runInContext(fs.readFileSync(path.join(SITE_DIR, rel), 'utf8'), ctx, { filename: rel });
  }

  // Override attachPcm16Capture to capture PCM callback directly
  ctx.AudioCompressorWeb.attachPcm16Capture = async (_ctx, _src, cb) => {
    capturedPcmCb = cb;
    return { disconnect() {} };
  };
  ctx.state.apiKey = 'AIzaTEST';

  ctx.switchTab('prompter');
  ctx.togglePrompterPlay();
  // Wait for async getUserMedia + attachPcm16Capture
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.ok(capturedPcmCb, 'Expected AI stream PCM16 capture to attach automatically without SpeechRecognition');
  assert.ok(capturedInterval, 'Expected 1.05s REST sliding window timer to start');

  // Feed 8000 samples (~0.5s) of voiced PCM16 audio
  const voiced = new Int16Array(8000);
  for (let i = 0; i < voiced.length; i++) voiced[i] = Math.round(Math.sin(i * 0.2) * 8000);
  capturedPcmCb(voiced);

  // Trigger REST sliding window poll
  capturedInterval();
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.ok(capturedFetch, 'Expected Gemini REST snapshot fetch to execute');
  assert.ok(capturedFetch.url.includes('gemini-flash-lite-latest:generateContent'), `Unexpected URL: ${capturedFetch.url}`);
  assert.ok(!capturedFetch.url.includes('?key='), 'API key must NEVER be in REST URL');
  assert.equal(capturedFetch.headers['x-goog-api-key'], 'AIzaTEST');

  const stTxt = byId.get('prompterVoiceStatus').textContent;
  assert.ok(stTxt.includes('Gemini AI') && stTxt.includes('跨平台提詞機'), `Unexpected status: ${stTxt}`);
  const flowHtml = byId.get('prompterTextFlow').innerHTML;
  assert.ok(flowHtml.includes('tp-read-done'), 'Expected AI snapshot to mark read text as tp-read-done');

  ctx.pausePrompterIfPlaying();
  assert.equal(trackStopped, true, 'Expected microphone track stopped on pause');
});

test('multi-provider UI switching, custom model ID, and mocked Claude/OpenAI SSE streams work cleanly', async () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'app.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1])
    .filter(s => !/^https?:\/\//.test(s));

  const byId = new Map();
  for (const m of html.matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"([^>]*)>/g)) {
    const clsM = m[0].match(/\bclass="([^"]*)"/);
    const el = makeEl(m[1], m[2], clsM ? clsM[1] : '');
    if (/\bchecked\b/.test(m[0])) el.checked = true;
    const valM = m[0].match(/\bvalue="([^"]*)"/);
    if (valM) el.value = valM[1];
    byId.set(m[2], el);
  }

  const fetchCalls = [];
  function makeSseResponse(chunks) {
    let idx = 0;
    const enc = new TextEncoder();
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'text/event-stream' },
      body: {
        getReader: () => ({
          async read() {
            if (idx >= chunks.length) return { done: true, value: undefined };
            return { done: false, value: enc.encode(chunks[idx++]) };
          },
        }),
      },
      text: async () => '',
    };
  }

  const doc = {
    documentElement: makeEl('html'),
    head: makeEl('head'),
    body: makeEl('body'),
    activeElement: null,
    visibilityState: 'visible',
    fullscreenElement: null,
    getElementById(id) { return byId.get(id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {},
  };

  const sandbox = {
    console,
    document: doc,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: { protocol: 'https:', origin: 'https://typeless.local', href: 'https://typeless.local/app.html', hash: '', search: '' },
    navigator: { userAgent: 'node-vm-providers', clipboard: { writeText: async () => {}, readText: async () => '' }, mediaDevices: null },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    fetch: async (url, init) => {
      const u = String(url);
      fetchCalls.push({ url: u, headers: init?.headers || {} });
      if (u.includes('anthropic.com/v1/messages')) {
        return makeSseResponse([
          'data: {"type":"content_block_delta","delta":{"text":"你好"}}\n\n',
          'data: {"type":"content_block_delta","delta":{"text":"世界"}}\n\n',
        ]);
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        return makeSseResponse([
          'data: {"choices":[{"delta":{"content":"<think>思考中</think>"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"繁體結果"}}]}\n\n',
          'data: [DONE]\n\n',
        ]);
      }
      return { ok: false, status: 503, text: async () => '', json: async () => ({}) };
    },
    TextEncoder, TextDecoder, URL, Blob, Uint8Array, Int16Array, Int32Array, Float32Array, Float64Array, DataView, ArrayBuffer,
    Map, Set, Array, Object, Promise, Error, RegExp, Math, Date, JSON,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 800,
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const rel of scriptSrcs) {
    vm.runInContext(fs.readFileSync(path.join(SITE_DIR, rel), 'utf8'), ctx, { filename: rel });
  }

  // Switch across all 6 providers & verify tier bar + audio_long visibility + zero emoji icons
  const tierBarM = html.match(/<div id="modelTierBar"[\s\S]*?<select id="modelSelect"/);
  assert.ok(tierBarM, 'Expected #modelTierBar directly above #modelSelect in app.html');
  assert.ok(!/\p{Extended_Pictographic}/u.test(tierBarM[0]), 'Tier bar and filter controls must contain zero emoji icons');
  assert.ok(tierBarM[0].includes('stroke-width="1.5"'), 'Tier bar icons must use crisp 1.5px stroke inline SVGs');

  for (const pid of ['gemini', 'groq', 'openai', 'claude', 'openrouter', 'deepseek']) {
    ctx.onWebProviderChanged(pid);
    const mdlOpts = byId.get('modelSelect').children;
    assert.ok(mdlOpts.length > 0 && mdlOpts.every(o => o.tagName === 'OPTION'), `Expected model options for ${pid}`);
    assert.equal(ctx.state.aiEngine, pid);
    assert.equal(
      byId.get('btnTierAudioLong').style.display,
      pid === 'gemini' ? 'inline-flex' : 'none',
      `#btnTierAudioLong visibility mismatch for ${pid}`,
    );
  }
  ctx.onWebProviderChanged('gemini');
  ctx.onWebModelTierSelected('audio_long');
  assert.equal(ctx.state.model, 'gemini-transcribe-1');
  assert.equal(byId.get('btnTierAudioLong').classList.contains('active'), true);

  ctx.onWebModelTierSelected('fast');
  assert.equal(ctx.state.model, 'gemini-flash-lite-latest');
  assert.equal(byId.get('btnTierFast').classList.contains('active'), true);

  byId.get('customModelIdInput').value = 'gemini-2.5-pro-exp-03-25';
  ctx.applyCustomWebModel();
  assert.equal(ctx.state.model, 'gemini-2.5-pro-exp-03-25');
  assert.equal(byId.get('btnTierPinned').classList.contains('active'), true);
  assert.ok(byId.get('modelSelect').children.some(o => o.value === 'gemini-2.5-pro-exp-03-25'));
  assert.equal(byId.get('modelFilterRow').style.display, 'flex', 'Filter row should show when >8 models exist');
  ctx.onWebModelFilterChanged('transcribe-1');
  assert.ok(byId.get('modelSelect').children.some(o => o.value === 'gemini-transcribe-1'));
  ctx.onWebModelFilterChanged('');

  // Test Claude SSE direct browser access header & streaming
  ctx.state.claudeKey = 'sk-ant-test';
  ctx.state.aiEngine = 'claude';
  const claudeOut = await ctx.callActiveTextStream('hi', 'sys', () => {}, { allowFallback: false });
  assert.equal(claudeOut, '你好世界');
  assert.equal(fetchCalls[0].headers['anthropic-dangerous-direct-browser-access'], 'true');

  // Test OpenRouter SSE stream + <think> stripping
  ctx.state.openrouterKey = 'sk-or-test';
  ctx.state.aiEngine = 'openrouter';
  const orOut = await ctx.callActiveTextStream('hi', 'sys', () => {}, { allowFallback: false });
  assert.equal(orOut, '繁體結果');
});
