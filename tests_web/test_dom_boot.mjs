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

test('app.html sequential VM boot loads all local scripts with zero errors and exposes every inline handler', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'app.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map(m => m[1])
    .filter(s => !/^https?:\/\//.test(s));
  assert.ok(scriptSrcs.length >= 10, `Expected >= 10 local scripts, found ${scriptSrcs.length}`);

  const byId = new Map();
  for (const m of html.matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"([^>]*)>/g)) {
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

  const docEl = makeEl('html', '', '');
  const head = makeEl('head', '', '');
  const body = makeEl('body', '', '');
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

  // Every inline handler function referenced by app.html must be callable on window
  const missing = [];
  for (const m of html.matchAll(/\b(on(?:click|change|input|keydown|keyup|submit))="([^"]+)"/g)) {
    const attr = m[1];
    const expr = m[2].replace(/'[^']*'/g, "''");
    for (const callM of expr.matchAll(/(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
      const fn = callM[1];
      if (BUILTIN_ALLOW.has(fn)) continue;
      if (typeof ctx[fn] !== 'function') missing.push(`${attr}: ${fn}`);
    }
  }
  assert.deepEqual(missing, [], `Missing global inline handlers: ${missing.join(', ')}`);

  // Basic interactive smoke assertions across tabs
  const srtSel = byId.get('srtBiLangSelect');
  assert.equal(srtSel.children.length, 25, 'srtBiLangSelect must be populated with all 25 LANGUAGES');
  assert.equal(srtSel.value, 'en');

  ctx.switchTab('prompter');
  ctx.onPrompterTabOpened();
  ctx.onPrompterVoiceModeChanged();
  ctx.switchTab('voice');
  ctx.toggleWebTheme();
});
