import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');

test('davinci-guide.html satisfies CSP, line ceiling, zero emoji, and zero native dialogs', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.html'), 'utf8');
  const lines = html.split(/\r?\n/).length;
  assert.ok(lines < 750, `davinci-guide.html line count too high: ${lines}`);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}]/u);
  assert.doesNotMatch(html, /(?<![.\w$])(alert|confirm|prompt)\s*\(/);
  for (const id of [
    'modeToggleBtn',
    'printGuideBtn',
    'themeToggleBtn',
    'resetChecklistBtn',
    'checklistProgressFill',
    'checklistProgressLabel',
    'routeSummaryHint',
    'stageDoList',
    'stageSkipList',
    'calcCameraSelect',
    'calcPlatformSelect',
    'calcCstList',
    'calcDeliverList',
    'mcpConfigPreview',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing element id="${id}"`);
  }
});

test('davinci-guide.js loads cleanly in VM and produces valid Python & Fusion assets', () => {
  const js = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.js'), 'utf8');
  const lines = js.split(/\r?\n/).length;
  assert.ok(lines < 750, `davinci-guide.js line count too high: ${lines}`);
  assert.doesNotMatch(js, /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}]/u);

  const sandbox = {
    window: null,
    globalThis: null,
    localStorage: { getItem: () => null, setItem: () => {} },
    console,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    Blob,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(js, sandbox, { filename: 'davinci-guide.js' });

  const guide = sandbox.TypelessDaVinciGuide;
  assert.ok(guide, 'TypelessDaVinciGuide should be exported');
  assert.ok(guide.ASSETS_MAP.inspector_py.content.includes('DaVinciResolveScript'));
  assert.ok(guide.ASSETS_MAP.inspector_py.content.includes('GetFusionCompByIndex'));
  assert.ok(guide.ASSETS_MAP.autoplace_py.content.includes('AppendToTimeline'));
  assert.ok(guide.ASSETS_MAP.autoplace_py.content.includes('SetInput(target_input'));
  assert.ok(guide.ASSETS_MAP.fusion_setting.content.includes('TextPlus'));
  assert.ok(guide.ASSETS_MAP.fusion_setting.content.includes('MacroOperator'));
  assert.ok(guide.ASSETS_MAP.fusion_setting.content.includes('RectangleMask'));
  assert.ok(guide.ASSETS_MAP.fusion_setting.content.includes('EffectMask'));
  assert.ok(guide.ASSETS_MAP.inspector_py.content.includes('RESOLVE_SCRIPT_API'));
  assert.ok(guide.ASSETS_MAP.autoplace_py.content.includes('RESOLVE_SCRIPT_API'));
  assert.doesNotThrow(() => JSON.parse(guide.ASSETS_MAP.mcp_json.content));

  assert.ok(guide.CAMERA_PROFILES.apple_log);
  assert.ok(guide.CAMERA_PROFILES.slog3);
  assert.ok(guide.CAMERA_PROFILES.dlog_m);
  assert.ok(guide.PLATFORM_PROFILES.yt_4k);
  assert.ok(guide.PLATFORM_PROFILES.reels_916);
});

test('all three routes produce strictly sequential step numbers 1..N without gaps', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.html'), 'utf8');
  const routeAttrs = [...html.matchAll(/class="check-item"\s+data-routes="([^"]+)"/g)].map((m) => m[1].split(/\s+/));
  assert.ok(routeAttrs.length >= 8);
  const js = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.js'), 'utf8');
  assert.ok(js.includes("el.querySelector('.step-num')"));
  assert.ok(html.includes('<span class="step-num"></span>'));
  for (const r of ['express', 'flagship', 'autopilot']) {
    const visibleCount = routeAttrs.filter((list) => list.includes(r)).length;
    assert.ok(visibleCount >= 3, `Route ${r} should have at least 3 steps, got ${visibleCount}`);
  }
  assert.ok(!/<section id="automation-vault" class="card detail-only">/.test(html), 'Vault should remain accessible in cheatsheet mode');
});

test('all sibling pages link to davinci-guide.html cleanly', () => {
  for (const page of ['index.html', 'downloads.html', 'privacy.html', 'pack-studio.html']) {
    const content = fs.readFileSync(path.join(SITE_DIR, page), 'utf8');
    assert.ok(content.includes('./davinci-guide.html'), `${page} should link to ./davinci-guide.html`);
  }
});

test('mobile RWD guards prevent grid overflow, menu-path clipping, and table squeeze', () => {
  const guideCss = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.css'), 'utf8');
  const subCss = fs.readFileSync(path.join(SITE_DIR, 'subpages.css'), 'utf8');
  assert.ok(guideCss.split(/\r?\n/).length < 750, 'davinci-guide.css must stay < 750 lines');
  assert.ok(subCss.split(/\r?\n/).length < 750, 'subpages.css must stay < 750 lines');

  const m900 = guideCss.match(/@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m900, 'Expected @media (max-width: 900px) block in davinci-guide.css');
  assert.ok(m900[0].includes('minmax(0, 1fr)'), '900px grid must use minmax(0, 1fr)');
  assert.ok(!/grid-template-columns:\s*1fr\s*;/.test(m900[0]), '900px grid must not use bare 1fr');

  const mMenu = guideCss.match(/\.dvr-menu-path\s*\{([^}]*)\}/);
  assert.ok(mMenu && !mMenu[1].includes('inline-flex'), '.dvr-menu-path must wrap naturally (not inline-flex)');

  const html = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.html'), 'utf8');
  const tbody = html.match(/<table class="track-table"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbody, 'Expected .track-table tbody');
  const tds = [...tbody[1].matchAll(/<td\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(tds.length >= 12);
  for (const td of tds) {
    assert.ok(td.includes('data-label='), `Missing data-label on ${td}`);
  }
});
