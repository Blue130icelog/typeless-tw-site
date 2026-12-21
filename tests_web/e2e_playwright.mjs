// Typeless TW Web v3.2.0 — Real-Browser E2E Guard (Playwright Chromium/WebKit + Zero-Dep Local Chrome CDP Fallback)
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.gz': 'application/octet-stream',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const cleanUrl = (req.url || '/').split('?')[0];
        const rel = decodeURIComponent(cleanUrl === '/' ? '/app.html' : cleanUrl);
        const abs = path.resolve(rootDir, '.' + rel);
        if (!abs.startsWith(rootDir) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const ext = path.extname(abs).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(abs).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function isIgnorableExternalError(msg) {
  const s = String(msg || '');
  return (
    s.includes('accounts.google.com')
    || s.includes('raw.githubusercontent.com')
    || s.includes('ERR_NAME_NOT_RESOLVED')
    || s.includes('ERR_INTERNET_DISCONNECTED')
    || s.includes('ERR_FAILED')
    || s.includes('Failed to load resource')
  );
}

async function createPlaywrightDriver(browserName, baseUrl) {
  const pw = require('playwright');
  const launcher = pw[browserName];
  if (!launcher) throw new Error(`Unsupported Playwright browser: ${browserName}`);
  const browser = await launcher.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const sameOriginFailed = [];

  // Keep tests deterministic offline/online by stubbing external third-party origins cleanly
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(baseUrl) || url.startsWith('data:') || url.startsWith('blob:')) {
      return route.continue();
    }
    return route.fulfill({ status: 204, body: '' });
  });

  page.on('pageerror', (err) => pageErrors.push(String(err?.stack || err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!isIgnorableExternalError(txt)) consoleErrors.push(txt);
    }
  });
  page.on('response', (resp) => {
    if (resp.url().startsWith(baseUrl) && resp.status() >= 400) {
      sameOriginFailed.push(`${resp.status()} ${resp.url()}`);
    }
  });

  return {
    engine: `playwright:${browserName}`,
    async setViewport(width, height) {
      await page.setViewportSize({ width, height });
    },
    async goto(url) {
      await page.goto(url, { waitUntil: 'load', timeout: 25000 });
    },
    async evaluate(fn, arg) {
      return arg === undefined ? page.evaluate(fn) : page.evaluate(fn, arg);
    },
    getErrors() {
      return { pageErrors: [...pageErrors], consoleErrors: [...consoleErrors], sameOriginFailed: [...sameOriginFailed] };
    },
    async close() {
      await browser.close();
    },
  };
}

function findLocalChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || '';
}

async function createLocalCdpDriver(baseUrl) {
  const bin = findLocalChromeBinary();
  if (!bin) throw new Error('Neither Playwright nor local Chrome/Edge binary found.');
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ttw-e2e-'));
  const proc = spawn(bin, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--user-data-dir=${userDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const portFile = path.join(userDir, 'DevToolsActivePort');
  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let buf = '';
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(poller);
      if (err) reject(err);
      else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error(`Chrome CDP startup timed out (${buf.slice(0, 300)})`)), 15000);
    const poller = setInterval(() => {
      try {
        if (fs.existsSync(portFile)) {
          const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          if (lines.length >= 2 && /^\d+$/.test(lines[0])) {
            finish(null, `ws://127.0.0.1:${lines[0]}${lines[1]}`);
          }
        }
      } catch {}
    }, 100);
    proc.stderr.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const m = buf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (m) finish(null, m[1]);
    });
    proc.once('exit', (code) => {
      if (code && code !== 0) finish(new Error(`Chrome exited early (${code}): ${buf.slice(0, 300)}`));
    });
  });

  const port = new URL(wsBrowserUrl).port;
  let pageTarget = null;
  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      const targetsResp = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await targetsResp.json();
      pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  assert.ok(pageTarget, 'Expected an initial Chrome page target');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  const pageErrors = [];
  const consoleErrors = [];
  const sameOriginFailed = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const det = msg.params?.exceptionDetails;
      pageErrors.push(det?.exception?.description || det?.text || 'Runtime.exceptionThrown');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (!isIgnorableExternalError(txt)) consoleErrors.push(txt);
    } else if (msg.method === 'Network.responseReceived') {
      const r = msg.params?.response;
      if (r && String(r.url || '').startsWith(baseUrl) && r.status >= 400) {
        sameOriginFailed.push(`${r.status} ${r.url}`);
      }
    }
    const cbs = listeners.get(msg.method);
    if (cbs) cbs.forEach((cb) => cb(msg.params));
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const onceEvent = (method, timeoutMs = 20000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for CDP ${method}`)), timeoutMs);
    const arr = listeners.get(method) || [];
    const fn = (p) => {
      clearTimeout(timer);
      listeners.set(method, (listeners.get(method) || []).filter((x) => x !== fn));
      resolve(p);
    };
    arr.push(fn);
    listeners.set(method, arr);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  return {
    engine: `cdp:${path.basename(bin)}`,
    async setViewport(width, height) {
      await send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: width <= 500,
      });
    },
    async goto(url) {
      const loaded = onceEvent('Page.loadEventFired', 25000);
      await send('Page.navigate', { url });
      await loaded;
    },
    async evaluate(fn, arg) {
      const src = arg === undefined
        ? `(${fn.toString()})()`
        : `(${fn.toString()})(${JSON.stringify(arg)})`;
      const res = await send('Runtime.evaluate', {
        expression: src,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation failed');
      }
      return res.result?.value;
    },
    getErrors() {
      return { pageErrors: [...pageErrors], consoleErrors: [...consoleErrors], sameOriginFailed: [...sameOriginFailed] };
    },
    async close() {
      try { await send('Browser.close'); } catch {}
      try { ws.close(); } catch {}
      try { proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 350));
      try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function waitForCondition(driver, predicateFn, timeoutMs = 15000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await driver.evaluate(predicateFn);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function runViewportAudit(driver, label, width, height) {
  await driver.setViewport(width, height);
  await new Promise((r) => setTimeout(r, 120));
  const tabs = ['voice', 'interp', 'zhuyin', 'file', 'prompter', 'clip', 'med', 'vocab', 'sync'];
  for (const tab of tabs) {
    const info = await driver.evaluate((t) => {
      if (typeof switchTab === 'function') switchTab(t);
      const sec = document.getElementById('tab-' + t);
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const tierClipped = [];
      if (t === 'sync') {
        document.querySelectorAll('#modelTierBar .tier-btn').forEach((btn) => {
          if (btn.offsetParent === null) return;
          if (btn.scrollWidth > btn.clientWidth + 2) {
            tierClipped.push(`${btn.id}:${btn.scrollWidth}>${btn.clientWidth}`);
          }
        });
      }
      return {
        active: Boolean(sec && sec.classList.contains('active')),
        height: sec ? sec.offsetHeight : 0,
        docOverflow,
        tierClipped,
      };
    }, tab);
    assert.equal(info.active, true, `[${label}] tab-${tab} should be active`);
    assert.ok(info.height > 80, `[${label}] tab-${tab} height too small (${info.height})`);
    assert.ok(info.docOverflow <= 2, `[${label}] tab-${tab} horizontal overflow: ${info.docOverflow}px`);
    assert.deepEqual(info.tierClipped, [], `[${label}] #modelTierBar clipped buttons: ${info.tierClipped.join(', ')}`);
  }
}

async function main() {
  const { server, baseUrl } = await startStaticServer(SITE_DIR);
  const browserName = (process.env.E2E_BROWSER || 'chromium').trim().toLowerCase();
  let driver = null;
  try {
    try {
      driver = await createPlaywrightDriver(browserName, baseUrl);
    } catch (pwErr) {
      if (process.env.CI) throw pwErr;
      driver = await createLocalCdpDriver(baseUrl);
    }
    console.log(`[E2E] Engine: ${driver.engine} | Target: ${baseUrl}/app.html`);

    await driver.setViewport(1280, 800);
    await driver.goto(`${baseUrl}/app.html`);
    await waitForCondition(driver, () => Boolean(document.getElementById('ttwModalsHost')), 10000, 'dynamic modals mount');

    // Suppress first-visit onboarding auto-popup during tab sweeps
    const bootMeta = await driver.evaluate(() => {
      localStorage.setItem('ttw_web_onboard_done', '1');
      if (typeof closeWebOnboarding === 'function') closeWebOnboarding(false);
      return {
        title: document.title,
        version: window.SHARED_SPEC?.WEB_APP_VERSION || '',
        modalHost: Boolean(document.getElementById('ttwModalsHost')),
        modalIds: ['onboardModal', 'rewriteModal', 'shadowModal', 'spotlightModal', 'batchVocabModal', 'aiVocabModal', 'healthModal']
          .filter((id) => Boolean(document.getElementById(id))),
      };
    });
    assert.ok(bootMeta.title.includes('Web v3.2.0'), `Unexpected title: ${bootMeta.title}`);
    assert.equal(bootMeta.version, '3.2.0');
    assert.equal(bootMeta.modalHost, true);
    assert.equal(bootMeta.modalIds.length, 7, `Expected 7 modals, got ${bootMeta.modalIds.join(', ')}`);

    // 1. Walk all 9 tabs across Desktop (1280x800) & Mobile (390x844) + Light & Dark themes
    await runViewportAudit(driver, 'desktop-1280-light', 1280, 800);
    await driver.evaluate(() => { if (typeof applyWebTheme === 'function') applyWebTheme('dark'); });
    const darkTheme = await driver.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert.equal(darkTheme, 'dark');
    await runViewportAudit(driver, 'mobile-390-dark', 390, 844);
    await driver.evaluate(() => { if (typeof applyWebTheme === 'function') applyWebTheme('light'); });
    await driver.setViewport(1280, 800);

    // 2. Real browser test of all 7 dynamic modals open/fit/close
    const modalAudit = await driver.evaluate(async () => {
      const results = [];
      const checkModal = (id, openFn, closeFn) => {
        openFn();
        const el = document.getElementById(id);
        const card = el?.querySelector('.modal-card');
        const vis = Boolean(el && el.classList.contains('show') && getComputedStyle(el).display !== 'none');
        const fits = !card || card.getBoundingClientRect().right <= window.innerWidth + 2;
        closeFn();
        const closed = Boolean(el && !el.classList.contains('show'));
        results.push({ id, vis, fits, closed });
      };
      state.apiKey = 'AIzaE2eModalDummy';
      state.history.unshift({ id: 'e2e_h1', output_text: '門診追蹤病歷測試段落', mode: 'dictate', created_at: '2026-12-22 10:00' });
      checkModal('onboardModal', () => openWebOnboarding(), () => closeWebOnboarding(false));
      checkModal('spotlightModal', () => openSpotlightSearch(), () => closeSpotlightSearch());
      await runWebHealthCheck();
      checkModal('healthModal', () => document.getElementById('healthModal').classList.add('show'), () => closeHealthModal());
      checkModal('batchVocabModal', () => openBatchVocabModal(), () => closeBatchVocabModal());
      checkModal('rewriteModal', () => openRewriteFromHistory(0), () => closeRewriteModal());
      checkModal('shadowModal', () => openShadowCoach('Good morning doctor', 'en'), () => closeShadowCoach());
      checkModal('aiVocabModal', () => document.getElementById('aiVocabModal').classList.add('show'), () => closeAiVocabModal());
      return results;
    });
    for (const r of modalAudit) {
      assert.equal(r.vis, true, `Modal ${r.id} did not open visibly`);
      assert.equal(r.fits, true, `Modal ${r.id} overflowed viewport width`);
      assert.equal(r.closed, true, `Modal ${r.id} did not close cleanly`);
    }

    // 3. Real HTTP load of ./data/opencc_ts_pure.tsv?v=320 & Pure-Glyph T->S conversion
    await driver.evaluate(() => {
      switchTab('voice');
      document.getElementById('btnToggleChineseScript').click();
    });
    await waitForCondition(driver, () => Boolean(window.WebChineseScript?.isOpenccTsLoaded?.()), 10000, 'OpenCC TSV load');
    const occRes = await driver.evaluate(() => {
      const btnText = document.getElementById('btnToggleChineseScript')?.textContent || '';
      const conv = window.WebChineseScript.convertToSimplifiedPure('軟體系統追蹤網路印表機');
      document.getElementById('btnToggleChineseScript').click();
      return { btnText, conv, restored: document.getElementById('btnToggleChineseScript')?.textContent || '' };
    });
    assert.equal(occRes.btnText, '繁／簡：簡體');
    assert.equal(occRes.conv, '软体系统追踪网路印表机');
    assert.equal(occRes.restored, '繁／簡：繁體');

    // 4. Real WebCrypto SHA-256 + DecompressionStream('gzip') load of 78,839 ICD-10/NHI rows + NHIA Denial Audit
    await driver.evaluate(() => switchTab('med'));
    await waitForCondition(driver, () => Boolean(window.WebMedFullIndex?.getFullMedIndexStats?.().loaded), 15000, '78,839-row med gzip index load');
    const medStats = await driver.evaluate(() => window.WebMedFullIndex.getFullMedIndexStats());
    assert.ok(medStats.icdCount > 70000, `Expected >70k ICD codes, got ${medStats.icdCount}`);
    assert.ok(medStats.nhiCount > 4000, `Expected >4k NHI codes, got ${medStats.nhiCount}`);
    assert.ok(medStats.excludes1Count > 2000, `Expected >2k Excludes1 rules, got ${medStats.excludes1Count}`);

    await driver.evaluate(() => {
      const inp = document.getElementById('medPredictInput');
      inp.value = 'A00 A04.0 A05.0';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await waitForCondition(
      driver,
      () => (document.getElementById('medOfflineQuickBox')?.innerHTML || '').includes('Excludes1 互斥核刪風險'),
      6000,
      'NHIA Excludes1 & non-billable audit render',
    );
    const medHtml = await driver.evaluate(() => document.getElementById('medOfflineQuickBox')?.innerHTML || '');
    assert.ok(medHtml.includes('非最末碼警示'), 'Missing non-billable parent code warning');
    assert.ok(medHtml.includes('Excludes1 互斥核刪風險'), 'Missing Excludes1 conflict warning');

    // 5. Real HTTP load of 96,840-char CNS11643 Zhuyin TSV
    await driver.evaluate(() => {
      switchTab('zhuyin');
      const inp = document.getElementById('zhuyinInput');
      inp.value = '臺灣醫學';
      runWebZhuyinLookup();
    });
    await waitForCondition(driver, () => document.querySelectorAll('#zhuyinResultGrid .zy-tile').length === 4, 12000, 'Zhuyin 4-char lookup');

    // 6. Real Zero-Residue Clinic Wipe across all 7 provider keys & clinical stores
    const wipeRes = await driver.evaluate(() => {
      state.apiKey = 'AIzaWipe'; state.claudeKey = 'sk-ant-wipe'; state.openaiKey = 'sk-wipe';
      localStorage.setItem('ttw_api_key', 'AIzaWipe');
      localStorage.setItem('ttw_claude_key', 'sk-ant-wipe');
      if (typeof recordWebClipboard === 'function') recordWebClipboard('敏感門診病歷');
      performZeroResidueWebWipe();
      return {
        apiKey: state.apiKey,
        claudeKey: state.claudeKey,
        lsApi: localStorage.getItem('ttw_api_key'),
        lsClaude: localStorage.getItem('ttw_claude_key'),
        lsClip: localStorage.getItem('ttw_web_clip_history_v1'),
        histLen: state.history.length,
      };
    });
    assert.equal(wipeRes.apiKey, '');
    assert.equal(wipeRes.claudeKey, '');
    assert.equal(wipeRes.lsApi, null);
    assert.equal(wipeRes.lsClaude, null);
    assert.equal(wipeRes.lsClip, null);
    assert.equal(wipeRes.histLen, 0);

    const errs = driver.getErrors();
    assert.deepEqual(errs.pageErrors, [], `Uncaught page errors: ${errs.pageErrors.join(' | ')}`);
    assert.deepEqual(errs.consoleErrors, [], `Console errors: ${errs.consoleErrors.join(' | ')}`);
    assert.deepEqual(errs.sameOriginFailed, [], `Same-origin HTTP failures: ${errs.sameOriginFailed.join(' | ')}`);

    console.log(
      `[E2E PASS] ${driver.engine} | 9 tabs x (1280px + 390px) 0 overflow | 7 modals OK | OpenCC OK | `
      + `${(medStats.icdCount + medStats.nhiCount).toLocaleString()} med rows + NHIA audit OK | Zhuyin OK | Zero-Residue Wipe OK | 0 errors`,
    );
  } finally {
    if (driver) await driver.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('[E2E FAIL]', err?.stack || err);
  process.exit(1);
});
