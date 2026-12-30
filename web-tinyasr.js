// Typeless TW Web v3.3.0 — On-Device TinyASR 75-Language WASM Engine (Apache-2.0)
// Single-threaded SIMD128 / Relaxed-SIMD auto-probe: zero COOP/COEP required, Google OAuth safe.
// Supports streaming live dictation, tinylid auto-language detection + replay, context biasing, and file->SRT.
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) root.WebTinyAsr = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const IDB_NAME = 'ttw_tinyasr_idb_v1';
  const IDB_STORE = 'blobs';
  const PREF_LANG_KEY = 'ttw_tinyasr_lang_pref';
  const PREF_PACK_KEY = 'ttw_tinyasr_pack_pref';
  const IDLE_RELEASE_MS = 180000;
  const CHUNK_FILE_SAMPLES = 80000;
  const LID_WINDOW_SAMPLES = 19200; // 1.2s at 16kHz

  let _dbPromise = null;
  let _worker = null;
  let _workerReady = false;
  let _workerReadyPromise = null;
  let _workerWaiters = {};
  let _reqSeq = 1;
  let _loadedPacks = new Set();
  let _idleTimer = 0;
  let _activeDownloads = new Map();
  let _abortControllers = new Map();
  let _overrideCatalog = null;

  function _getCatalog() {
    if (_overrideCatalog && Array.isArray(_overrideCatalog.packs) && _overrideCatalog.packs.length) {
      return _overrideCatalog;
    }
    const spec = (root && root.SHARED_SPEC) || (typeof SHARED_SPEC !== 'undefined' ? SHARED_SPEC : null);
    const ta = spec && spec.TINYASR_CATALOG;
    if (ta && Array.isArray(ta.packs) && ta.packs.length) return ta;
    return { base_url: '', commit_sha: '', core_files: [], packs: [] };
  }

  function getCatalogPacks() { return (_getCatalog().packs || []).slice(); }
  function getCoreFiles() { return (_getCatalog().core_files || []).slice(); }
  function getBaseUrl() { return String(_getCatalog().base_url || '').replace(/\/+$/, ''); }
  function resolvePackById(packId) { return (_getCatalog().packs || []).find(p => p.id === packId) || null; }

  function findPackForLang(langCode) {
    const clean = String(langCode || '').trim().toLowerCase();
    if (!clean) return null;
    const packs = _getCatalog().packs || [];
    for (const p of packs) {
      if ((p.langs || []).some(l => String(l).toLowerCase() === clean)) return p;
    }
    const base = clean.split('-')[0];
    for (const p of packs) {
      if ((p.lid_codes || []).some(l => String(l).toLowerCase() === base)) return p;
      if ((p.langs || []).some(l => String(l).toLowerCase().split('-')[0] === base)) return p;
    }
    return null;
  }

  function getSavedLangPref() {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(PREF_LANG_KEY)) || 'auto'; } catch { return 'auto'; }
  }
  function setSavedLangPref(lang, packId) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PREF_LANG_KEY, String(lang || 'auto'));
        if (packId) localStorage.setItem(PREF_PACK_KEY, String(packId));
      }
    } catch {}
  }
  function getSavedPackPref() {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(PREF_PACK_KEY)) || ''; } catch { return ''; }
  }

  function supportsRelaxedSimd() {
    try {
      if (typeof WebAssembly === 'undefined' || typeof WebAssembly.validate !== 'function') return false;
      const probe = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 25, 1, 23, 0, 253, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 253, 129, 2, 11]);
      return WebAssembly.validate(probe);
    } catch { return false; }
  }

  function selectWasmUrl() {
    return supportsRelaxedSimd() ? './assets/wasm/tinyasr-relaxed.wasm' : './assets/wasm/tinyasr.wasm';
  }

  function _openDb() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('瀏覽器不支援本機模型儲存空間')); return; }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('無法開啟本機模型資料庫'));
    });
    return _dbPromise;
  }

  async function _idbGet(key) {
    const db = await _openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const r = tx.objectStore(IDB_STORE).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
  }

  async function _idbPut(key, val) {
    const db = await _openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function _idbDel(key) {
    const db = await _openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function _idbKeys() {
    const db = await _openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const r = tx.objectStore(IDB_STORE).getAllKeys();
      r.onsuccess = () => resolve((r.result || []).map(String));
      r.onerror = () => reject(r.error);
    });
  }

  async function _sha256Hex(arrayBuf) {
    const subtle = (root && root.crypto && root.crypto.subtle) || (typeof crypto !== 'undefined' && crypto.subtle);
    if (!subtle) throw new Error('目前環境不支援檔案完整性驗證');
    const digest = await subtle.digest('SHA-256', arrayBuf);
    const u8 = new Uint8Array(digest);
    let out = '';
    for (let i = 0; i < u8.length; i++) out += u8[i].toString(16).padStart(2, '0');
    return out;
  }

  async function _gunzipBuffer(gzBuf) {
    const head = new Uint8Array(gzBuf, 0, Math.min(2, gzBuf.byteLength));
    if (head.length < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return gzBuf;
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('目前瀏覽器版本過舊，無法解壓本機語音模型，請升級 Chrome / Edge / Safari');
    }
    const ds = new DecompressionStream('gzip');
    return await new Response(new Blob([gzBuf]).stream().pipeThrough(ds)).arrayBuffer();
  }

  async function _fetchVerifiedGunzipped(url, expectedSha, expectedBytes, signal, onBytes) {
    const resp = await fetch(url, { signal });
    if (!resp.ok) throw new Error(`下載模型失敗（HTTP ${resp.status}）`);
    const reader = resp.body ? resp.body.getReader() : null;
    let gzBuf;
    if (reader) {
      const parts = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        total += value.byteLength;
        if (onBytes) onBytes(total, expectedBytes || total);
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const ch of parts) { merged.set(ch, off); off += ch.byteLength; }
      gzBuf = merged.buffer;
    } else {
      gzBuf = await resp.arrayBuffer();
      if (onBytes) onBytes(gzBuf.byteLength, expectedBytes || gzBuf.byteLength);
    }
    if (expectedSha) {
      const got = await _sha256Hex(gzBuf);
      if (got !== expectedSha.toLowerCase()) {
        throw new Error('模型檔案完整性驗證未通過，已中止安裝');
      }
    }
    return await _gunzipBuffer(gzBuf);
  }

  async function listInstalledPacks() {
    try {
      const keys = await _idbKeys();
      return keys.filter(k => k.startsWith('pack:')).map(k => k.slice(5));
    } catch { return []; }
  }

  async function isCoreReady() {
    try {
      const core = getCoreFiles();
      if (!core.length) return false;
      for (const cf of core) {
        const rec = await _idbGet(`core:${cf.local_name}`);
        if (!rec || !rec.buf || rec.sha256 !== String(cf.sha256 || '').toLowerCase()) return false;
      }
      return true;
    } catch { return false; }
  }

  async function isPackInstalled(packId) {
    try {
      const pk = resolvePackById(packId);
      const rec = await _idbGet(`pack:${packId}`);
      if (!rec || !rec.buf) return false;
      return !pk || !pk.sha256 || rec.sha256 === String(pk.sha256).toLowerCase();
    } catch { return false; }
  }

  async function getStorageUsageBytes() {
    try {
      const keys = await _idbKeys();
      let total = 0;
      for (const k of keys) {
        const rec = await _idbGet(k);
        if (rec && rec.buf) total += rec.buf.byteLength;
      }
      return total;
    } catch { return 0; }
  }

  async function deletePack(packId) {
    await _idbDel(`pack:${packId}`);
    _loadedPacks.delete(packId);
    if (_worker && _workerReady) {
      try { _worker.postMessage({ type: 'unload_pack', packId }); } catch {}
    }
  }

  async function clearAllModels() {
    const keys = await _idbKeys();
    for (const k of keys) await _idbDel(k);
    releaseWorker();
  }

  function cancelDownload(packId) {
    const ctrl = _abortControllers.get(packId);
    if (ctrl) { try { ctrl.abort(); } catch {} _abortControllers.delete(packId); }
  }

  async function _checkQuota(needBytes) {
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (est.quota && est.usage !== undefined && (est.quota - est.usage) < needBytes * 2.2) {
          throw new Error('瀏覽器可用儲存空間不足，請先刪除其他已安裝語言包');
        }
      }
    } catch (err) {
      if (String(err && err.message || '').includes('儲存空間不足')) throw err;
    }
  }

  async function downloadPack(packId, onProgress) {
    if (_activeDownloads.has(packId)) return _activeDownloads.get(packId);
    const pk = resolvePackById(packId);
    if (!pk) throw new Error(`找不到語言包：${packId}`);
    const baseUrl = getBaseUrl();
    if (!baseUrl) throw new Error('離線模型型錄尚未同步完成');

    const ctrl = new AbortController();
    _abortControllers.set(packId, ctrl);

    const job = (async () => {
      const core = getCoreFiles();
      await _checkQuota(pk.expected_bytes + core.reduce((a, c) => a + (c.expected_bytes || 0), 0));

      for (const cf of core) {
        const existing = await _idbGet(`core:${cf.local_name}`);
        if (existing && existing.buf && existing.sha256 === String(cf.sha256).toLowerCase()) continue;
        if (onProgress) onProgress(2, '正在下載共用辨識核心');
        const raw = await _fetchVerifiedGunzipped(`${baseUrl}/${cf.remote_name}`, cf.sha256, cf.expected_bytes, ctrl.signal, (got, tot) => {
          if (onProgress) onProgress(Math.min(18, Math.round((got / Math.max(1, tot)) * 18)), '下載共用辨識核心中');
        });
        await _idbPut(`core:${cf.local_name}`, { buf: raw, sha256: String(cf.sha256).toLowerCase(), updatedAt: Date.now() });
      }

      if (onProgress) onProgress(20, `正在下載 ${pk.label} · ${pk.size_desc}`);
      const packRaw = await _fetchVerifiedGunzipped(`${baseUrl}/${pk.remote_name}`, pk.sha256, pk.expected_bytes, ctrl.signal, (got, tot) => {
        const pct = 20 + Math.min(78, Math.round((got / Math.max(1, tot)) * 78));
        if (onProgress) onProgress(pct, `下載 ${pk.label} · ${pct}%`);
      });
      await _idbPut(`pack:${pk.id}`, { buf: packRaw, sha256: String(pk.sha256).toLowerCase(), updatedAt: Date.now() });
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
      if (onProgress) onProgress(100, `${pk.label} 已安裝並驗證完成`);
      return pk;
    })().finally(() => {
      _activeDownloads.delete(packId);
      _abortControllers.delete(packId);
    });

    _activeDownloads.set(packId, job);
    return job;
  }

  // ---------- Pure Event Assembly & SRT Cue Aggregation (unit-tested in Node) ----------
  function joinTinyAsrWords(words, langCode) {
    const isCjk = /^(zh|yue|ja)/i.test(String(langCode || ''));
    let out = '';
    for (const w of words || []) {
      const t = String(w && w.text !== undefined ? w.text : (w || ''));
      if (!t) continue;
      if (t === '\n' || t === '\n\n') { out += t; continue; }
      if (!out || out.endsWith('\n')) { out += t.trimStart(); continue; }
      if (w && w.join === true) { out += t; continue; }
      if (isCjk) {
        const prev = out[out.length - 1];
        const cur = t[0];
        if (/[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(cur)) out += ' ' + t;
        else out += t;
      } else {
        out += /^[.,!?;:)\]]/.test(t) ? t : (' ' + t);
      }
    }
    return out.trim();
  }

  function applyTinyAsrEvents(acc, events, langCode) {
    const committed = Array.isArray(acc.committed) ? acc.committed.slice() : [];
    let partialOpen = Array.isArray(acc.partialOpen) ? acc.partialOpen.slice() : [];
    let partialTail = Array.isArray(acc.partialTail) ? acc.partialTail.slice() : [];
    for (const ev of events || []) {
      if (!ev || typeof ev !== 'object') continue;
      if (ev.type === 'replace' && Array.isArray(ev.words)) {
        committed.length = 0;
        committed.push(...ev.words);
        partialOpen = [];
        partialTail = [];
      } else if (ev.type === 'commit' && Array.isArray(ev.words)) {
        committed.push(...ev.words);
        partialOpen = [];
        partialTail = [];
      } else if (ev.type === 'partial') {
        partialOpen = Array.isArray(ev.open) ? ev.open : [];
        partialTail = Array.isArray(ev.tail) ? ev.tail : [];
      }
    }
    const text = joinTinyAsrWords([...committed, ...partialOpen, ...partialTail], langCode);
    const finalText = joinTinyAsrWords(committed, langCode);
    return { committed, partialOpen, partialTail, text, finalText };
  }

  function wordsToSrtCues(words, langCode) {
    const isCjk = /^(zh|yue|ja)/i.test(String(langCode || ''));
    const maxChars = isCjk ? 20 : 48;
    const cues = [];
    let buf = [];
    let curStart = 0;
    let curEnd = 0;
    const flush = () => {
      if (!buf.length) return;
      const txt = joinTinyAsrWords(buf, langCode).replace(/\s*\n+\s*/g, ' ').trim();
      if (txt) cues.push({ st: curStart, en: Math.max(curStart + 0.6, curEnd), text: txt });
      buf = [];
    };
    for (const w of words || []) {
      const t = String((w && w.text) || '');
      if (!t || t === '\n' || t === '\n\n') { flush(); continue; }
      const st = Number(w.start || 0);
      const en = Number(w.end || st + 0.25);
      if (!buf.length) { curStart = st; curEnd = en; }
      else {
        const gap = st - curEnd;
        const previewLen = joinTinyAsrWords([...buf, w], langCode).length;
        if (gap > 0.7 || previewLen > maxChars) { flush(); curStart = st; }
        curEnd = en;
      }
      buf.push(w);
      if (/[。？！?!]$/.test(t.trim()) && joinTinyAsrWords(buf, langCode).length >= (isCjk ? 6 : 16)) flush();
    }
    flush();
    return cues;
  }

  function _normalizeOutputText(raw, langCode) {
    let s = String(raw || '').trim();
    if (!s) return '';
    const isZh = /^zh/i.test(String(langCode || ''));
    if (isZh && typeof formatByOutputChineseScript === 'function') {
      try { s = formatByOutputChineseScript(s); } catch {}
    }
    return s;
  }

  // ---------- Embedded Blob Web Worker (Zero external worker file required) ----------
  const WORKER_CODE = `
let ex = null, MEM = null, vad = null, para = null, lid = 0, S = 0, activePack = '';
const models = {};
const td = new TextDecoder('utf-8');
const te = new TextEncoder();
function mem() { if (!MEM || MEM.buffer.byteLength === 0) MEM = ex.memory; return new Uint8Array(MEM.buffer); }
function str(p) { if (!p) return ''; const m = mem(); let e = p; while (m[e]) e++; return td.decode(m.subarray(p, e)); }
function put(b) { const p = ex.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function cstr(s) { return put(te.encode(String(s || '') + '\\0')); }
function freePair(a) { ex.tinyasr_dealloc(a[0], a[1]); }
function withPcm(f32, fn) {
  const p = ex.tinyasr_alloc(f32.length * 4);
  try { new Float32Array(ex.memory.buffer, p, f32.length).set(f32); return fn(p); }
  finally { ex.tinyasr_dealloc(p, f32.length * 4); }
}
function stopSession() {
  if (!S) return [];
  const ev = JSON.parse(str(ex.tinyasr_session_finish(S)) || '[]');
  ex.tinyasr_session_free(S); S = 0; return ev;
}
onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'init') {
      const wasmUrl = new URL(m.wasmUrl, m.baseHref).href;
      let resp = await fetch(wasmUrl);
      let bytes = await resp.arrayBuffer();
      if (!WebAssembly.validate(bytes)) {
        resp = await fetch(new URL('./assets/wasm/tinyasr.wasm', m.baseHref).href);
        bytes = await resp.arrayBuffer();
      }
      const inst = await WebAssembly.instantiate(bytes, { env: { now: () => performance.now() / 1000 } });
      ex = inst.instance.exports; MEM = ex.memory;
      vad = new Uint8Array(m.vad);
      para = m.para ? new Uint8Array(m.para) : null;
      if (m.lid) {
        const lb = new Uint8Array(m.lid);
        const lp = ex.tinylid_alloc(lb.length);
        try { mem().set(lb, lp); lid = ex.tinylid_load(lp, lb.length); } finally { ex.tinylid_dealloc(lp, lb.length); }
        if (lid && vad) {
          const vp = ex.tinylid_alloc(vad.length);
          try { mem().set(vad, vp); ex.tinylid_set_vad(lid, vp, vad.length); } finally { ex.tinylid_dealloc(vp, vad.length); }
        }
      }
      postMessage({ id: m.id, ok: true });
    } else if (m.type === 'load_pack') {
      if (!models[m.packId]) {
        const a = put(new Uint8Array(m.buf)), v = put(vad), err = ex.tinyasr_alloc(512);
        let ptr = 0, msg = '';
        try { ptr = ex.tinyasr_load(a[0], a[1], v[0], v[1], err, 512); msg = str(err); }
        finally { freePair(a); freePair(v); ex.tinyasr_dealloc(err, 512); }
        if (!ptr) throw new Error(msg || '模型載入失敗');
        if (para) {
          const pb = put(para), pe = ex.tinyasr_alloc(256);
          try { ex.tinyasr_set_para(ptr, pb[0], pb[1], pe, 256); } finally { freePair(pb); ex.tinyasr_dealloc(pe, 256); }
        }
        models[m.packId] = ptr;
      }
      postMessage({ id: m.id, ok: true });
    } else if (m.type === 'unload_pack') {
      if (activePack === m.packId) { stopSession(); activePack = ''; }
      if (models[m.packId]) { ex.tinyasr_free(models[m.packId]); delete models[m.packId]; }
    } else if (m.type === 'lid_detect') {
      if (!lid) { postMessage({ id: m.id, ok: true, lang: '', prob: 0 }); return; }
      const cPair = cstr(m.candidates || '');
      const outP = ex.tinyasr_alloc(48), pP = ex.tinyasr_alloc(4);
      let lang = '', prob = 0;
      try {
        const rc = withPcm(m.pcm, p => ex.tinylid_detect(lid, p, m.pcm.length, cPair[0], outP, 48, pP));
        if (rc === 1) { lang = str(outP); prob = new Float32Array(ex.memory.buffer, pP, 1)[0]; }
      } finally { freePair(cPair); ex.tinyasr_dealloc(outP, 48); ex.tinyasr_dealloc(pP, 4); }
      postMessage({ id: m.id, ok: true, lang, prob });
    } else if (m.type === 'start') {
      stopSession();
      const ptr = models[m.packId];
      if (!ptr) throw new Error('尚未載入語言包');
      const l = cstr(m.lang), err = ex.tinyasr_alloc(512);
      try { S = ex.tinyasr_session_new(ptr, l[0], ex.tinyasr_clock(), 1, 0, err, 512); if (!S) throw new Error(str(err) || '無法啟動辨識'); }
      finally { freePair(l); ex.tinyasr_dealloc(err, 512); }
      activePack = m.packId;
      if (m.vocab || m.prev) {
        const vP = cstr(m.vocab || ''), pP = cstr(m.prev || '');
        try { ex.tinyasr_session_set_context(S, vP[0], pP[0], 0, 1.5); } finally { freePair(vP); freePair(pP); }
      }
      postMessage({ id: m.id, ok: true });
    } else if (m.type === 'push') {
      if (!S) { postMessage({ id: m.id, ok: true, ev: [] }); return; }
      const ev = JSON.parse(str(withPcm(m.pcm, p => ex.tinyasr_session_push(S, p, m.pcm.length))) || '[]');
      postMessage({ id: m.id, ok: true, ev });
    } else if (m.type === 'finish') {
      const ev = stopSession();
      postMessage({ id: m.id, ok: true, ev });
    } else if (m.type === 'file') {
      stopSession();
      const ptr = models[m.packId];
      const l = cstr(m.lang), err = ex.tinyasr_alloc(512);
      let f = 0;
      try { f = ex.tinyasr_file_new(ptr, l[0], 1, err, 512); if (!f) throw new Error(str(err) || '無法啟動音檔轉寫'); }
      finally { freePair(l); ex.tinyasr_dealloc(err, 512); }
      if (m.vocab) {
        const vP = cstr(m.vocab);
        try { ex.tinyasr_file_set_context(f, vP[0], 0, 0, 1.5); } finally { freePair(vP); }
      }
      const words = [];
      const drain = () => { for (let r; (r = ex.tinyasr_file_next(f));) { const arr = JSON.parse(str(r) || '[]'); for (const w of arr) words.push(w); } };
      try {
        const total = m.pcm.length;
        for (let off = 0; off < total; off += ${CHUNK_FILE_SAMPLES}) {
          const ch = m.pcm.subarray(off, Math.min(total, off + ${CHUNK_FILE_SAMPLES}));
          withPcm(ch, p => ex.tinyasr_file_push(f, p, ch.length));
          drain();
          postMessage({ type: 'file_progress', id: m.id, ratio: Math.min(1, (off + ch.length) / Math.max(1, total)) });
        }
        ex.tinyasr_file_finish(f);
        drain();
      } finally { ex.tinyasr_file_free(f); }
      postMessage({ id: m.id, ok: true, words });
    }
  } catch (err) {
    postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
  }
};
`;

  function _resetIdleTimer() {
    if (_idleTimer) clearTimeout(_idleTimer);
    _idleTimer = setTimeout(() => { releaseWorker(); }, IDLE_RELEASE_MS);
  }

  function releaseWorker() {
    if (_idleTimer) { clearTimeout(_idleTimer); _idleTimer = 0; }
    if (_worker) { try { _worker.terminate(); } catch {} _worker = null; }
    _workerReady = false;
    _workerReadyPromise = null;
    _loadedPacks.clear();
    Object.values(_workerWaiters).forEach(w => w.reject(new Error('本機語音引擎已釋放')));
    _workerWaiters = {};
  }

  function _callWorker(msg, onFileProgress) {
    _resetIdleTimer();
    const id = _reqSeq++;
    return new Promise((resolve, reject) => {
      _workerWaiters[id] = { resolve, reject, onFileProgress };
      _worker.postMessage({ ...msg, id });
    });
  }

  async function _ensureWorker() {
    if (_worker && _workerReady) return;
    if (_workerReadyPromise) return _workerReadyPromise;
    _workerReadyPromise = (async () => {
      const vad = await _idbGet('core:silero_vad.onnx');
      const para = await _idbGet('core:tinypar.tpar');
      const lid = await _idbGet('core:tinylid.bin');
      if (!vad || !vad.buf) throw new Error('尚未安裝 TinyASR 共用辨識核心，請先開啟「本機離線 75 語」下載語言包');
      const blob = new Blob([WORKER_CODE], { type: 'text/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      _worker = new Worker(blobUrl);
      URL.revokeObjectURL(blobUrl);
      _worker.onmessage = (e) => {
        const d = e.data || {};
        const w = _workerWaiters[d.id];
        if (!w) return;
        if (d.type === 'file_progress') { if (w.onFileProgress) w.onFileProgress(d.ratio); return; }
        delete _workerWaiters[d.id];
        if (d.ok) w.resolve(d);
        else w.reject(new Error(d.error || '本機語音辨識發生錯誤'));
      };
      _worker.onerror = (e) => { releaseWorker(); };
      await _callWorker({
        type: 'init',
        wasmUrl: selectWasmUrl(),
        baseHref: typeof location !== 'undefined' ? location.href : 'https://localhost/',
        vad: vad.buf,
        para: para ? para.buf : null,
        lid: lid ? lid.buf : null,
      });
      _workerReady = true;
    })().catch(err => { releaseWorker(); throw err; });
    return _workerReadyPromise;
  }

  async function _ensurePackLoaded(packId) {
    await _ensureWorker();
    if (_loadedPacks.has(packId)) return;
    const rec = await _idbGet(`pack:${packId}`);
    if (!rec || !rec.buf) throw new Error(`尚未下載語言包：${packId}`);
    await _callWorker({ type: 'load_pack', packId, buf: rec.buf });
    _loadedPacks.add(packId);
  }

  async function _resolveStartTarget(explicitLang) {
    const installed = await listInstalledPacks();
    if (!installed.length) throw new Error('尚未下載任何本機離線語言包');
    const wanted = String(explicitLang || getSavedLangPref() || 'auto');
    if (wanted !== 'auto') {
      const pk = findPackForLang(wanted);
      if (pk && installed.includes(pk.id)) return { packId: pk.id, lang: wanted, autoDetect: false, installed };
    }
    const savedPack = getSavedPackPref();
    const firstPackId = installed.includes('tinyasr_zh') ? 'tinyasr_zh' : (installed.includes(savedPack) ? savedPack : installed[0]);
    const pk = resolvePackById(firstPackId);
    return { packId: firstPackId, lang: (pk && pk.default_lang) || 'zh-Hant', autoDetect: wanted === 'auto' && installed.length >= 2, installed };
  }

  async function createLiveSession({ lang, vocabText, prevText, onPartial, onCommit, onLangDetected } = {}) {
    const target = await _resolveStartTarget(lang);
    await _ensurePackLoaded(target.packId);
    let curPackId = target.packId;
    let curLang = target.lang;
    let acc = { committed: [], partialOpen: [], partialTail: [], text: '', finalText: '' };
    let lidPending = target.autoDetect;
    let lidSamples = [];
    let lidSampleCount = 0;
    let chain = Promise.resolve();
    let closed = false;

    await _callWorker({ type: 'start', packId: curPackId, lang: curLang, vocab: vocabText || '', prev: prevText || '' });

    const _handleEv = (ev, reset) => {
      acc = applyTinyAsrEvents(reset ? { committed: [], partialOpen: [], partialTail: [] } : acc, ev, curLang);
      const disp = _normalizeOutputText(acc.text, curLang);
      if (onPartial && disp) onPartial(disp, curLang);
      if (onCommit && acc.finalText) onCommit(_normalizeOutputText(acc.finalText, curLang), curLang);
    };

    const pushPcmFloat32 = (f32) => {
      if (closed || !f32 || !f32.length) return;
      const copy = new Float32Array(f32);
      if (lidPending) {
        lidSamples.push(copy);
        lidSampleCount += copy.length;
      }
      chain = chain.then(async () => {
        if (closed) return;
        if (lidPending && lidSampleCount >= LID_WINDOW_SAMPLES) {
          lidPending = false;
          const merged = new Float32Array(lidSampleCount);
          let off = 0;
          for (const ch of lidSamples) { merged.set(ch, off); off += ch.length; }
          const candCodes = [];
          for (const pid of target.installed) {
            const p = resolvePackById(pid);
            if (p && p.lid_codes) candCodes.push(...p.lid_codes);
          }
          const res = await _callWorker({ type: 'lid_detect', pcm: merged, candidates: [...new Set(candCodes)].join(',') });
          if (res && res.lang && res.prob >= 0.45) {
            const matchedPk = target.installed.map(resolvePackById).find(p => p && (p.lid_codes || []).includes(res.lang));
            if (matchedPk && matchedPk.id !== curPackId) {
              curPackId = matchedPk.id;
              curLang = matchedPk.default_lang;
              await _ensurePackLoaded(curPackId);
              await _callWorker({ type: 'start', packId: curPackId, lang: curLang, vocab: vocabText || '', prev: prevText || '' });
              if (onLangDetected) onLangDetected(curLang, res.prob);
              const rEv = await _callWorker({ type: 'push', pcm: merged });
              _handleEv(rEv.ev, true);
              lidSamples = [];
              return;
            }
          }
          lidSamples = [];
        }
        const r = await _callWorker({ type: 'push', pcm: copy });
        _handleEv(r.ev, false);
      }).catch(() => {});
    };

    const finish = async () => {
      if (closed) return _normalizeOutputText(acc.finalText || acc.text, curLang);
      closed = true;
      await chain;
      const r = await _callWorker({ type: 'finish' });
      _handleEv(r.ev, false);
      _resetIdleTimer();
      return _normalizeOutputText(acc.finalText || acc.text, curLang);
    };

    const cancel = () => { closed = true; _resetIdleTimer(); };
    return { pushPcmFloat32, finish, cancel, getActiveLang: () => curLang };
  }

  async function transcribeFloat32ToCues(f32Pcm16k, { lang, vocabText, onProgress } = {}) {
    const target = await _resolveStartTarget(lang);
    await _ensurePackLoaded(target.packId);
    const res = await _callWorker({ type: 'file', packId: target.packId, lang: target.lang, pcm: f32Pcm16k, vocab: vocabText || '' }, onProgress);
    const cues = wordsToSrtCues(res.words || [], target.lang).map(c => ({ ...c, text: _normalizeOutputText(c.text, target.lang) }));
    _resetIdleTimer();
    return cues;
  }

  async function maybeStartForVoiceDictate({ hasAiKey, st, out, onLiveText, isActive }) {
    const want = (typeof state !== 'undefined' && state.sttPreference === 'local:tinyasr') || !hasAiKey;
    if (!want) return null;
    const installed = await listInstalledPacks();
    if (!installed.length) return null;
    const vocabTxt = ((typeof state !== 'undefined' && state.vocab) || []).slice(0, 60).map(v => v.term).filter(Boolean).join(', ');
    const prev = (typeof state !== 'undefined' && state.lastOutput) ? String(state.lastOutput).slice(0, 240) : '';
    return createLiveSession({
      vocabText: vocabTxt,
      prevText: prev,
      onPartial: (txt) => { if (isActive()) onLiveText(txt); },
      onLangDetected: (lang) => { if (st) st.textContent = `自動偵測語言：${lang}`; },
    }).catch(() => null);
  }

  return {
    IDB_NAME, getCatalogPacks, getCoreFiles, resolvePackById, findPackForLang,
    getSavedLangPref, setSavedLangPref, getSavedPackPref, supportsRelaxedSimd, selectWasmUrl,
    listInstalledPacks, isCoreReady, isPackInstalled, getStorageUsageBytes,
    downloadPack, cancelDownload, deletePack, clearAllModels,
    createLiveSession, transcribeFloat32ToCues, maybeStartForVoiceDictate, releaseWorker,
    joinTinyAsrWords, applyTinyAsrEvents, wordsToSrtCues,
  };
});
