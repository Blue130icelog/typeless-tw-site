// Typeless TW Web v3.2.0 — Evergreen Runtime Endpoints & Medical Coding Catalog Ed25519 Verifier + Anti-Rollback OTA
(function (root, factory) {
  const sharedSpec = (typeof root !== 'undefined' && root && root.SHARED_SPEC)
    ? root.SHARED_SPEC
    : (typeof require === 'function' ? require('./shared-spec-data.js') : null);
  const modelCatalog = (typeof root !== 'undefined' && root && root.WebModelCatalog)
    ? root.WebModelCatalog
    : (typeof require === 'function' ? require('./web-model-catalog.js') : null);
  const api = factory(sharedSpec, modelCatalog, root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) {
    root.WebEvergreenRuntime = api;
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (SHARED_SPEC, ModelCat, root) {
  'use strict';

  const RUNTIME_OTA_KEY = 'ttw_runtime_endpoints_ota_v1';
  const MEDICAL_OTA_KEY = 'ttw_medical_coding_ota_v1';
  const OTA_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const HEX64_RE = /^[0-9a-f]{64}$/;
  const HEX128_RE = /^[0-9a-f]{128}$/;
  const ED25519_SPKI_PREFIX = new Uint8Array([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]);
  const ALLOWED_MED_PREFIXES = [
    'https://blue130icelog.github.io/typeless-tw-site/data/medical/',
    'https://raw.githubusercontent.com/Blue130icelog/typeless-tw-site/main/data/medical/',
  ];

  const _isObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
  const _toInt = (v) => { const n = Number(v || 0); return Number.isFinite(n) ? Math.trunc(n) : 0; };
  const _getSpec = () => (root && root.SHARED_SPEC) || SHARED_SPEC || {};

  function getBuiltinRuntimeEndpointsCatalog() {
    const s = _getSpec();
    return _isObj(s.RUNTIME_ENDPOINTS_CATALOG) ? s.RUNTIME_ENDPOINTS_CATALOG : { schema_version: 1, catalog_seq: 1, tts: { suisiann_url_template: 'https://hapsing.ithuan.tw/bangtsam?taibun={taibun}' } };
  }
  function getBuiltinMedicalCodingCatalog() {
    const s = _getSpec();
    return _isObj(s.MEDICAL_CODING_CATALOG) ? s.MEDICAL_CODING_CATALOG : { schema_version: 1, catalog_seq: 1, icd10_edition: '2023.1', nhi_edition: '2026.12', assets: {}, deprecated_code_map: { icd10: {}, nhi: {} } };
  }

  let _activeRuntime = getBuiltinRuntimeEndpointsCatalog();
  let _activeMedical = getBuiltinMedicalCodingCatalog();
  let _runtimeVerifiedSource = 'builtin';
  let _medicalVerifiedSource = 'builtin';

  function getActiveRuntimeEndpointsCatalog() { return _activeRuntime || getBuiltinRuntimeEndpointsCatalog(); }
  function getActiveMedicalCodingCatalog() { return _activeMedical || getBuiltinMedicalCodingCatalog(); }

  function buildRuntimeEndpointsSigningString(doc) {
    const d = _isObj(doc) ? doc : {};
    const yt = _isObj(d.youtube) ? d.youtube : {};
    const nmt = _isObj(d.free_nmt) ? d.free_nmt : {};
    const tts = _isObj(d.tts) ? d.tts : {};
    const tools = _isObj(d.external_tools) ? d.external_tools : {};
    const lines = [
      'typeless-tw-runtime-endpoints-v1',
      `schema_version=${_toInt(d.schema_version)}`,
      `catalog_seq=${_toInt(d.catalog_seq)}`,
      `yt.ua=${String(yt.browser_user_agent || '').trim()}`,
      `yt.consent=${String(yt.consent_cookie || '').trim()}`,
    ];
    if (Array.isArray(yt.innertube_clients)) {
      yt.innertube_clients.forEach((c, i) => {
        if (_isObj(c)) {
          lines.push(`yt.client.${i}=${String(c.clientName || '').trim()}|${String(c.clientVersion || '').trim()}|${String(c.androidSdkVersion || '').trim()}|${String(c.ua || '').trim()}`);
        }
      });
    }
    const orderVals = Array.isArray(nmt.engine_order) ? nmt.engine_order.map(x => String(x || '').trim()) : [];
    lines.push(`nmt.chrome=${String(nmt.chrome_json_url || '').trim()}`);
    lines.push(`nmt.gtx=${String(nmt.gtx_url || '').trim()}`);
    lines.push(`nmt.order=${orderVals.join(',')}`);
    const gParts = [];
    if (Array.isArray(nmt.extra_tw_glossary)) {
      for (const p of nmt.extra_tw_glossary) {
        if (Array.isArray(p) && p.length >= 2) gParts.push(`${String(p[0] || '').trim()}=>${String(p[1] || '').trim()}`);
      }
    }
    lines.push(`nmt.glossary=${gParts.join(';')}`);
    lines.push(`tts.suisiann=${String(tts.suisiann_url_template || '').trim()}`);
    const voices = _isObj(tts.edge_neural_voices) ? tts.edge_neural_voices : {};
    for (const lid of Object.keys(voices).sort()) {
      lines.push(`tts.voice.${String(lid).trim()}=${String(voices[lid] || '').trim()}`);
    }
    for (const tname of Object.keys(tools).sort()) {
      const amap = _isObj(tools[tname]) ? tools[tname] : {};
      for (const archK of Object.keys(amap).sort()) {
        const info = _isObj(amap[archK]) ? amap[archK] : {};
        lines.push(`tool.${tname}.${archK}=${String(info.version || '').trim()}|${String(info.url || '').trim()}|${String(info.sha256 || '').trim().toLowerCase()}`);
      }
    }
    return lines.join('\n');
  }

  function buildMedicalCatalogSigningString(doc) {
    const d = _isObj(doc) ? doc : {};
    const lines = [
      'typeless-tw-medical-catalog-v1',
      `schema_version=${_toInt(d.schema_version)}`,
      `catalog_seq=${_toInt(d.catalog_seq)}`,
      `icd10_edition=${String(d.icd10_edition || '').trim()}`,
      `nhi_edition=${String(d.nhi_edition || '').trim()}`,
    ];
    const assets = _isObj(d.assets) ? d.assets : {};
    for (const fname of Object.keys(assets).sort()) {
      const info = _isObj(assets[fname]) ? assets[fname] : {};
      lines.push(`asset.${fname}=${String(info.url || '').trim()}|${String(info.sha256 || '').trim().toLowerCase()}|${_toInt(info.bytes)}|${_toInt(info.row_count)}`);
    }
    const dep = _isObj(d.deprecated_code_map) ? d.deprecated_code_map : {};
    for (const kind of Object.keys(dep).sort()) {
      const sub = _isObj(dep[kind]) ? dep[kind] : {};
      for (const code of Object.keys(sub).sort()) {
        lines.push(`deprecated.${kind}.${String(code).trim().toUpperCase()}=${String(sub[code] || '').trim().toUpperCase()}`);
      }
    }
    return lines.join('\n');
  }

  function _hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  async function _importEd25519Pub(subtle, pubBytes) {
    try {
      return await subtle.importKey('raw', pubBytes, { name: 'Ed25519' }, false, ['verify']);
    } catch {
      const spki = new Uint8Array(ED25519_SPKI_PREFIX.length + pubBytes.length);
      spki.set(ED25519_SPKI_PREFIX, 0);
      spki.set(pubBytes, ED25519_SPKI_PREFIX.length);
      return subtle.importKey('spki', spki, { name: 'Ed25519' }, false, ['verify']);
    }
  }

  async function _verifyDocSignature(doc, payloadStr, explicitPubHex) {
    const sigNorm = String(_isObj(doc) ? (doc.signature_ed25519 || '') : '').trim().toLowerCase();
    if (!HEX128_RE.test(sigNorm)) return false;
    const subtle = (root && root.crypto && root.crypto.subtle) || (typeof crypto !== 'undefined' && crypto && crypto.subtle);
    if (!subtle || typeof subtle.verify !== 'function') return false;
    const payload = new TextEncoder().encode(payloadStr);
    const sigBytes = _hexToBytes(sigNorm);
    const pubKeys = ModelCat?.getTrustedCatalogPublicKeys ? ModelCat.getTrustedCatalogPublicKeys(explicitPubHex) : [];
    for (const pubHex of pubKeys) {
      try {
        const key = await _importEd25519Pub(subtle, _hexToBytes(pubHex));
        if (await subtle.verify({ name: 'Ed25519' }, key, sigBytes, payload)) return true;
      } catch {}
    }
    return false;
  }

  function verifyRuntimeEndpointsSignature(doc, pubHex) {
    return _verifyDocSignature(doc, buildRuntimeEndpointsSigningString(doc), pubHex);
  }
  function verifyMedicalCatalogSignature(doc, pubHex) {
    return _verifyDocSignature(doc, buildMedicalCatalogSigningString(doc), pubHex);
  }

  function _readCache(key) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      const obj = JSON.parse(localStorage.getItem(key) || 'null');
      return _isObj(obj) ? obj : null;
    } catch { return null; }
  }
  function _writeCache(key, obj) {
    try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }

  async function validateAndAcceptRuntimeEndpoints(doc, opts = {}) {
    if (!_isObj(doc)) return null;
    const seq = _toInt(doc.catalog_seq);
    const builtinSeq = _toInt(getBuiltinRuntimeEndpointsCatalog().catalog_seq);
    const cachedSeq = opts.cachedSeq !== undefined ? _toInt(opts.cachedSeq) : _toInt(_readCache(RUNTIME_OTA_KEY)?.catalog?.catalog_seq);
    const minSeq = Math.max(builtinSeq, cachedSeq, _toInt(opts.minSeq));
    if (seq <= 0 || seq < minSeq) return null;
    const sui = String(doc.tts?.suisiann_url_template || '').trim();
    if (!sui.startsWith('https://hapsing.ithuan.tw/')) return null;
    const cUrl = String(doc.free_nmt?.chrome_json_url || '').trim();
    const gUrl = String(doc.free_nmt?.gtx_url || '').trim();
    if (cUrl && !cUrl.startsWith('https://translate.googleapis.com/')) return null;
    if (gUrl && !gUrl.startsWith('https://translate.googleapis.com/')) return null;
    if (!(await verifyRuntimeEndpointsSignature(doc, opts.publicKeyHex))) return null;
    return JSON.parse(JSON.stringify(doc));
  }

  async function validateAndAcceptMedicalCatalog(doc, opts = {}) {
    if (!_isObj(doc) || !_isObj(doc.assets)) return null;
    const seq = _toInt(doc.catalog_seq);
    const builtinSeq = _toInt(getBuiltinMedicalCodingCatalog().catalog_seq);
    const cachedSeq = opts.cachedSeq !== undefined ? _toInt(opts.cachedSeq) : _toInt(_readCache(MEDICAL_OTA_KEY)?.catalog?.catalog_seq);
    const minSeq = Math.max(builtinSeq, cachedSeq, _toInt(opts.minSeq));
    if (seq <= 0 || seq < minSeq) return null;
    if (!doc.assets['icd10_2023_tw.tsv.gz'] || !doc.assets['nhi_codes_tw.tsv.gz']) return null;
    for (const info of Object.values(doc.assets)) {
      const u = String(info?.url || '').trim();
      const sha = String(info?.sha256 || '').trim().toLowerCase();
      if (!ALLOWED_MED_PREFIXES.some(p => u.startsWith(p)) || !HEX64_RE.test(sha)) return null;
    }
    if (!(await verifyMedicalCatalogSignature(doc, opts.publicKeyHex))) return null;
    return JSON.parse(JSON.stringify(doc));
  }

  async function _refreshGeneric(cfg, opts = {}) {
    const now = Number(opts.nowMs || Date.now());
    const force = Boolean(opts.force);
    const w = _readCache(cfg.cacheKey);
    let curSeq = _toInt(cfg.getBuiltin().catalog_seq);
    if (_isObj(w?.catalog)) {
      const loc = await cfg.validate(w.catalog, { cachedSeq: 0, publicKeyHex: opts.publicKeyHex });
      if (loc) {
        curSeq = Math.max(curSeq, _toInt(loc.catalog_seq));
        if (_toInt(cfg.getActive()?.catalog_seq) < curSeq) cfg.setActive(loc, 'ota_cache');
      }
    }
    if (!force && _isObj(w) && Number(w.checked_at || 0) > 0 && (now - Number(w.checked_at)) < OTA_INTERVAL_MS) {
      return { updated: false, reason: 'throttled', catalog: cfg.getActive() };
    }
    const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) return { updated: false, reason: 'no_fetch', catalog: cfg.getActive() };
    const builtin = cfg.getBuiltin();
    const candidates = Array.isArray(opts.urls) && opts.urls.length ? opts.urls : [
      ...(typeof location !== 'undefined' && /^https?:$/i.test(location?.protocol || '') ? [cfg.localRelUrl] : []),
      String(builtin.catalog_url || '').trim(),
      String(builtin.catalog_raw_url || '').trim(),
    ].filter(u => u && (u.startsWith('./') || u.startsWith('https://')));

    for (const url of candidates) {
      try {
        const resp = await fetchFn(url, { cache: 'no-cache' });
        if (!resp || !resp.ok) continue;
        const accepted = await cfg.validate(await resp.json(), { minSeq: curSeq, cachedSeq: curSeq, publicKeyHex: opts.publicKeyHex });
        if (!accepted) continue;
        cfg.setActive(accepted, 'ota_verified');
        _writeCache(cfg.cacheKey, { checked_at: now, catalog: accepted });
        return { updated: true, catalog: accepted };
      } catch {}
    }
    return { updated: false, reason: 'unreachable_or_rejected', catalog: cfg.getActive() };
  }

  function refreshRemoteRuntimeEndpointsCatalog(opts = {}) {
    return _refreshGeneric({
      cacheKey: RUNTIME_OTA_KEY,
      localRelUrl: './data/runtime_endpoints_catalog.json',
      getBuiltin: getBuiltinRuntimeEndpointsCatalog,
      getActive: getActiveRuntimeEndpointsCatalog,
      setActive: (c, src) => { _activeRuntime = c; _runtimeVerifiedSource = src; },
      validate: validateAndAcceptRuntimeEndpoints,
    }, opts);
  }

  function refreshRemoteMedicalCodingCatalog(opts = {}) {
    return _refreshGeneric({
      cacheKey: MEDICAL_OTA_KEY,
      localRelUrl: './data/medical_coding_catalog.json',
      getBuiltin: getBuiltinMedicalCodingCatalog,
      getActive: getActiveMedicalCodingCatalog,
      setActive: (c, src) => { _activeMedical = c; _medicalVerifiedSource = src; },
      validate: validateAndAcceptMedicalCatalog,
    }, opts);
  }

  async function refreshAllEvergreenCatalogs(opts = {}) {
    const [models, endpoints, medical] = await Promise.all([
      ModelCat?.refreshRemoteModelsCatalog ? ModelCat.refreshRemoteModelsCatalog(opts) : Promise.resolve({ updated: false }),
      refreshRemoteRuntimeEndpointsCatalog(opts),
      refreshRemoteMedicalCodingCatalog(opts),
    ]);
    return { models, endpoints, medical };
  }

  function getSuiSiannUrl(tailoText) {
    const tpl = String(getActiveRuntimeEndpointsCatalog()?.tts?.suisiann_url_template || 'https://hapsing.ithuan.tw/bangtsam?taibun={taibun}');
    const enc = encodeURIComponent(String(tailoText || '').trim());
    return tpl.includes('{taibun}') ? tpl.replace('{taibun}', enc) : `https://hapsing.ithuan.tw/bangtsam?taibun=${enc}`;
  }

  function getMedicalEditionLabel() {
    const mc = getActiveMedicalCodingCatalog();
    return `ICD-10-CM ${mc?.icd10_edition || '2023.1'} · 健保碼 ${mc?.nhi_edition || '2026.12'}`;
  }

  function getEvergreenCatalogStatus() {
    const mCat = ModelCat?.getActiveModelsCatalog ? ModelCat.getActiveModelsCatalog() : {};
    const rCat = getActiveRuntimeEndpointsCatalog();
    const dCat = getActiveMedicalCodingCatalog();
    return {
      modelsSeq: _toInt(mCat?.catalog_seq),
      runtimeSeq: _toInt(rCat?.catalog_seq),
      runtimeSource: _runtimeVerifiedSource,
      medicalSeq: _toInt(dCat?.catalog_seq),
      medicalSource: _medicalVerifiedSource,
      medicalEdition: getMedicalEditionLabel(),
    };
  }

  if (typeof document !== 'undefined' && typeof setTimeout === 'function') {
    setTimeout(() => {
      refreshRemoteRuntimeEndpointsCatalog().catch(() => {});
      refreshRemoteMedicalCodingCatalog().catch(() => {});
    }, 2400);
  }

  return {
    getBuiltinRuntimeEndpointsCatalog,
    getBuiltinMedicalCodingCatalog,
    getActiveRuntimeEndpointsCatalog,
    getActiveMedicalCodingCatalog,
    buildRuntimeEndpointsSigningString,
    buildMedicalCatalogSigningString,
    verifyRuntimeEndpointsSignature,
    verifyMedicalCatalogSignature,
    validateAndAcceptRuntimeEndpoints,
    validateAndAcceptMedicalCatalog,
    refreshRemoteRuntimeEndpointsCatalog,
    refreshRemoteMedicalCodingCatalog,
    refreshAllEvergreenCatalogs,
    getSuiSiannUrl,
    getMedicalEditionLabel,
    getEvergreenCatalogStatus,
  };
});
