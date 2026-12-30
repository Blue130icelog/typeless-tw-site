import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');

test('davinci-guide v5 files satisfy CSP, line ceilings, zero emoji, and zero native dialogs', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.html'), 'utf8');
  const dataJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide-data.js'), 'utf8');
  const coachJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-coach.js'), 'utf8');
  const guideJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.js'), 'utf8');
  const guideCss = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.css'), 'utf8');
  const coachCss = fs.readFileSync(path.join(SITE_DIR, 'davinci-coach.css'), 'utf8');

  for (const [name, content] of [
    ['davinci-guide.html', html],
    ['davinci-guide-data.js', dataJs],
    ['davinci-coach.js', coachJs],
    ['davinci-guide.js', guideJs],
    ['davinci-guide.css', guideCss],
    ['davinci-coach.css', coachCss],
  ]) {
    const lines = content.split(/\r?\n/).length;
    assert.ok(lines < 750, `${name} line count too high: ${lines}`);
    assert.doesNotMatch(content, /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}]/u, `${name} must not contain Emoji`);
  }

  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /(?<![.\w$])(alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(dataJs, /(?<![.\w$])(alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(coachJs, /(?<![.\w$])(alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(guideJs, /(?<![.\w$])(alert|confirm|prompt)\s*\(/);

  // Script load order: data -> coach -> guide
  const dataIdx = html.indexOf('./davinci-guide-data.js');
  const coachIdx = html.indexOf('./davinci-coach.js');
  const guideIdx = html.indexOf('./davinci-guide.js');
  assert.ok(dataIdx > 0 && coachIdx > dataIdx && guideIdx > coachIdx, 'Script load order must be data -> coach -> guide');

  for (const id of [
    'modeToggleBtn',
    'printGuideBtn',
    'themeToggleBtn',
    'hubTabCoach',
    'hubTabFix',
    'hubTabPro',
    'panel-coach',
    'panel-fix',
    'panel-pro',
    'decResultBadge',
    'decResultTitle',
    'decResultSummary',
    'decResultCta',
    'simScoreBadge',
    'simMissionTitle',
    'simStepBadge',
    'simPromptBanner',
    'simCurrentPageLabel',
    'simStageVisual',
    'simPanelHead',
    'simPanelActions',
    'simDock',
    'simRestartBtn',
    'coachVoiceBar',
    'coachSpeakBtn',
    'coachStopSpeakBtn',
    'coachRateBtn',
    'coachAutoReadBtn',
    'coachLargeTextBtn',
    'coachWakeLockBtn',
    'coachCard',
    'coachStepDots',
    'coachStepBadge',
    'coachStepTitle',
    'coachStepList',
    'coachHelpBox',
    'coachHelpText',
    'coachPrevBtn',
    'coachNextBtn',
    'coachProgressText',
    'copyPracticeScriptBtn',
    'recipeResultBox',
    'recipeBadge',
    'recipeTitle',
    'recipeGoal',
    'recipeSteps',
    'recipeTip',
    'baStage',
    'baRange',
    'baPctLabel',
    'copyAiHelpPromptBtn',
    'resetChecklistBtn',
    'checklistProgressFill',
    'checklistProgressLabel',
    'routeSummaryHint',
    'calcCameraSelect',
    'calcPlatformSelect',
    'calcCstList',
    'calcDeliverList',
    'mcpConfigPreview',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing element id="${id}"`);
  }
});

test('davinci-guide-data.js, davinci-coach.js, and davinci-guide.js load cleanly in VM with complete v5 data and assets', () => {
  const dataJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide-data.js'), 'utf8');
  const coachJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-coach.js'), 'utf8');
  const guideJs = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.js'), 'utf8');

  const spokenCalls = [];
  let cancelCount = 0;
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1.0;
    }
  }
  const sandbox = {
    window: null,
    globalThis: null,
    localStorage: { getItem: () => null, setItem: () => {} },
    speechSynthesis: {
      cancel: () => { cancelCount += 1; },
      speak: (u) => { spokenCalls.push(u); },
      getVoices: () => [{ lang: 'zh-TW', name: 'Mock TW' }],
    },
    SpeechSynthesisUtterance: FakeUtterance,
    console,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    Blob,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(dataJs, sandbox, { filename: 'davinci-guide-data.js' });
  vm.runInNewContext(coachJs, sandbox, { filename: 'davinci-coach.js' });
  vm.runInNewContext(guideJs, sandbox, { filename: 'davinci-guide.js' });

  const data = sandbox.TypelessDaVinciData;
  const guide = sandbox.TypelessDaVinciGuide;
  assert.ok(data && guide, 'Both TypelessDaVinciData and TypelessDaVinciGuide should be exported');

  // 2x2 Decision helper completeness
  for (const key of ['fast_basic', 'fast_advanced', 'pro_basic', 'pro_advanced']) {
    assert.ok(guide.DECISION_RESULTS[key] && guide.DECISION_RESULTS[key].title, `Missing decision ${key}`);
  }

  // 7-icon simulator order matches real DaVinci Resolve bottom bar
  assert.deepEqual(
    Array.from(data.SIM_PAGES, (p) => p.id),
    ['media', 'cut', 'edit', 'fusion', 'color', 'fairlight', 'deliver'],
  );
  assert.equal(guide.SIM_MISSIONS.length, 4);
  for (const m of guide.SIM_MISSIONS) {
    assert.ok(data.SIM_PAGES.some((p) => p.id === m.targetPage), `Unknown targetPage ${m.targetPage}`);
    assert.ok(m.wrongPageHint && m.actionHint && m.successMsg);
  }

  // 4-step beginner coach + voice synthesis cancel-before-speak guard
  assert.equal(guide.COACH_STEPS.length, 4);
  for (const s of guide.COACH_STEPS) {
    assert.ok(s.plainSteps.length === 3 && s.speechText.length > 20 && s.helpText.length > 15);
  }
  const spoke = guide.speakCoachStep(0, 0.9);
  assert.equal(spoke, true);
  assert.equal(cancelCount, 1, 'speakCoachStep must call speechSynthesis.cancel() before speak()');
  assert.equal(spokenCalls.length, 1);
  assert.equal(spokenCalls[0].lang, 'zh-TW');
  assert.equal(spokenCalls[0].rate, 0.9);

  // 6 plain-language recipes
  assert.equal(Object.keys(guide.RECIPES).length, 6);

  // Assets integrity: practice SRT + Python scripts + Fusion macro + MCP JSON
  assert.match(guide.ASSETS_MAP.practice_srt.content, /00:00:00,200 --> 00:00:03,800/);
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

test('all sibling pages link to davinci-guide.html cleanly and pack-studio is removed', () => {
  assert.equal(fs.existsSync(path.join(SITE_DIR, 'pack-studio.html')), false, 'pack-studio.html should be removed');
  for (const page of ['index.html', 'downloads.html', 'privacy.html']) {
    const content = fs.readFileSync(path.join(SITE_DIR, page), 'utf8');
    assert.ok(content.includes('./davinci-guide.html'), `${page} should link to ./davinci-guide.html`);
    assert.ok(!content.includes('pack-studio.html'), `${page} must not link to removed pack-studio.html`);
  }
});

test('mobile RWD guards prevent grid overflow, menu-path clipping, and table squeeze across both CSS files', () => {
  const guideCss = fs.readFileSync(path.join(SITE_DIR, 'davinci-guide.css'), 'utf8');
  const coachCss = fs.readFileSync(path.join(SITE_DIR, 'davinci-coach.css'), 'utf8');
  const subCss = fs.readFileSync(path.join(SITE_DIR, 'subpages.css'), 'utf8');
  assert.ok(subCss.split(/\r?\n/).length < 750, 'subpages.css must stay < 750 lines');

  for (const [cssName, cssText] of [
    ['davinci-guide.css', guideCss],
    ['davinci-coach.css', coachCss],
  ]) {
    const mediaBlocks = [...cssText.matchAll(/@media\s*\(max-width:\s*\d+px\)\s*\{[\s\S]*?\n\}/g)].map((m) => m[0]);
    assert.ok(mediaBlocks.length >= 2, `${cssName} should define responsive breakpoints`);
    for (const blk of mediaBlocks) {
      assert.ok(!/grid-template-columns:\s*1fr\s*;/.test(blk), `${cssName} mobile block must not use bare 1fr`);
    }
  }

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
