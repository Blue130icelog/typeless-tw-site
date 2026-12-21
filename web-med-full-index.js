// Typeless TW Web v3.2.0 — Lazy 78,839-Entry Taiwan ICD-10-CM & NHI Full Index + NHIA Denial-Prevention Engine (SHA-256 Verified)
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) {
    root.WebMedFullIndex = api;
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const _state = {
    loaded: false,
    loading: false,
    degraded: false,
    loadPromise: null,
    icdRows: [],
    nhiRows: [],
    icdMap: new Map(),
    parentMap: new Map(),
    excludes1Map: new Map(),
    pairedMap: new Map(),
  };

  const _normCode = (c) => String(c || '').trim().toUpperCase();

  async function _sha256Hex(arrayBuffer) {
    const subtle = (root && root.crypto && root.crypto.subtle) || (typeof crypto !== 'undefined' && crypto && crypto.subtle);
    if (!subtle || typeof subtle.digest !== 'function') return '';
    const digest = await subtle.digest('SHA-256', arrayBuffer);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function _gunzipToText(arrayBuffer) {
    const DS = (root && root.DecompressionStream) || (typeof DecompressionStream !== 'undefined' ? DecompressionStream : null);
    if (!DS) return null;
    const ds = new DS('gzip');
    const stream = new Blob([arrayBuffer]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }

  function parseIcdTsv(text) {
    const rows = [];
    const map = new Map();
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split('\t');
      const code = _normCode(parts[0]);
      if (!code) continue;
      const zh = String(parts[1] || '').trim();
      const en = String(parts[2] || '').trim();
      const row = { type: 'icd', code, name: zh || en, en, hay: `${code} ${zh} ${en}`.toLowerCase() };
      rows.push(row);
      map.set(code, row);
    }
    return { rows, map };
  }

  function parseNhiTsv(text) {
    const rows = [];
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split('\t');
      const code = _normCode(parts[0]);
      if (!code) continue;
      const name = String(parts[1] || '').trim();
      const pts = String(parts[3] || '').trim();
      const note = String(parts[5] || '').trim();
      rows.push({
        type: 'nhi',
        code,
        name,
        points: pts,
        hay: `${code} ${name} ${note.slice(0, 120)}`.toLowerCase(),
      });
    }
    return rows;
  }

  function parseParentTsv(text) {
    const map = new Map();
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split('\t');
      const code = _normCode(parts[0]);
      if (code) map.set(code, String(parts[1] || parts[2] || '').trim());
    }
    return map;
  }

  function parseExcludes1Tsv(text) {
    const map = new Map();
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const lhs = _normCode(line.slice(0, tab));
      const rhs = line.slice(tab + 1).split(',').map(_normCode).filter(Boolean);
      if (lhs && rhs.length) map.set(lhs, rhs);
    }
    return map;
  }

  function parsePairedTsv(text) {
    const map = new Map();
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const code = _normCode(line.slice(0, tab));
      const rule = line.slice(tab + 1).trim();
      if (code && rule) map.set(code, rule);
    }
    return map;
  }

  function hydrateMedIndexFromTexts(texts) {
    if (texts.icd) {
      const parsed = parseIcdTsv(texts.icd);
      _state.icdRows = parsed.rows;
      _state.icdMap = parsed.map;
    }
    if (texts.nhi) _state.nhiRows = parseNhiTsv(texts.nhi);
    if (texts.parents) _state.parentMap = parseParentTsv(texts.parents);
    if (texts.excludes1) _state.excludes1Map = parseExcludes1Tsv(texts.excludes1);
    if (texts.paired) _state.pairedMap = parsePairedTsv(texts.paired);
    _state.loaded = _state.icdRows.length > 0 && _state.nhiRows.length > 0;
    return getFullMedIndexStats();
  }

  async function _fetchVerifiedGzipTsv(fname, assetMeta, fetchFn) {
    const relUrl = `./data/medical/${fname}`;
    const candidates = [
      ...(typeof location !== 'undefined' && /^https?:$/i.test(location?.protocol || '') ? [relUrl] : []),
      String(assetMeta?.url || '').trim(),
    ].filter(Boolean);
    const expSha = String(assetMeta?.sha256 || '').trim().toLowerCase();
    for (const u of candidates) {
      try {
        const resp = await fetchFn(u);
        if (!resp || !resp.ok) continue;
        const buf = await resp.arrayBuffer();
        if (expSha) {
          const gotSha = await _sha256Hex(buf);
          if (gotSha && gotSha !== expSha) continue;
        }
        const txt = await _gunzipToText(buf);
        if (txt === null) { _state.degraded = true; return null; }
        return txt;
      } catch {}
    }
    return null;
  }

  async function ensureFullMedIndexLoaded(opts = {}) {
    if (_state.loaded) return getFullMedIndexStats();
    if (_state.loadPromise) return _state.loadPromise;
    const DS = (root && root.DecompressionStream) || (typeof DecompressionStream !== 'undefined' ? DecompressionStream : null);
    if (!DS) { _state.degraded = true; return getFullMedIndexStats(); }
    const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) return getFullMedIndexStats();

    _state.loading = true;
    _state.loadPromise = (async () => {
      try {
        const cat = (root?.WebEvergreenRuntime?.getActiveMedicalCodingCatalog?.()) || root?.SHARED_SPEC?.MEDICAL_CODING_CATALOG || {};
        const assets = cat.assets || {};
        const [icd, nhi, parents, excludes1, paired] = await Promise.all([
          _fetchVerifiedGzipTsv('icd10_2023_tw.tsv.gz', assets['icd10_2023_tw.tsv.gz'], fetchFn),
          _fetchVerifiedGzipTsv('nhi_codes_tw.tsv.gz', assets['nhi_codes_tw.tsv.gz'], fetchFn),
          _fetchVerifiedGzipTsv('icd10_parents_tw.tsv.gz', assets['icd10_parents_tw.tsv.gz'], fetchFn),
          _fetchVerifiedGzipTsv('icd10_excludes1_tw.tsv.gz', assets['icd10_excludes1_tw.tsv.gz'], fetchFn),
          _fetchVerifiedGzipTsv('icd10_paired_tw.tsv.gz', assets['icd10_paired_tw.tsv.gz'], fetchFn),
        ]);
        hydrateMedIndexFromTexts({ icd, nhi, parents, excludes1, paired });
        return getFullMedIndexStats();
      } finally {
        _state.loading = false;
        if (!_state.loaded) _state.loadPromise = null;
      }
    })();
    return _state.loadPromise;
  }

  function searchFullMedCodes(query, limit = 16) {
    const clean = String(query || '').trim().toLowerCase();
    if (!clean) return [];
    const seen = new Set();
    const out = [];
    const pushItem = (it, score) => {
      const k = `${it.type}:${it.code}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ ...it, _score: score });
    };

    if (typeof root?.searchOfflineMedCodes === 'function') {
      root.searchOfflineMedCodes(clean, 8).forEach((it, idx) => pushItem(it, 100 - idx));
    }
    if (!_state.loaded) return out.slice(0, limit);

    const terms = clean.split(/[\s,，、;；]+/).filter(Boolean);
    const codeQuery = _normCode(terms[0] || '');
    const scanList = (rows, bonus) => {
      let matched = 0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        let score = 0;
        if (codeQuery && r.code === codeQuery) score = 200;
        else if (codeQuery && r.code.startsWith(codeQuery)) score = 120;
        else {
          let allOk = true;
          for (let t = 0; t < terms.length; t++) {
            if (!r.hay.includes(terms[t])) { allOk = false; break; }
          }
          if (!allOk) continue;
          score = 40 + bonus - Math.min(20, r.code.length);
        }
        pushItem(r, score);
        if (++matched >= 80 && score < 120) break;
      }
    };
    scanList(_state.icdRows, 5);
    scanList(_state.nhiRows, 4);
    out.sort((a, b) => b._score - a._score);
    return out.slice(0, limit).map(({ _score, ...rest }) => rest);
  }

  function _codePrefixes(code) {
    const c = _normCode(code);
    const prefs = [c];
    const dot = c.indexOf('.');
    if (dot > 0) {
      for (let len = c.length - 1; len > dot + 1; len--) prefs.push(c.slice(0, len));
      prefs.push(c.slice(0, dot));
    } else if (c.length > 3) {
      prefs.push(c.slice(0, 3));
    }
    return prefs;
  }

  function auditClinicalMedCodes(icdCodes, nhiCodes = []) {
    const icds = Array.from(new Set((Array.isArray(icdCodes) ? icdCodes : []).map(_normCode).filter(Boolean)));
    const nhis = Array.from(new Set((Array.isArray(nhiCodes) ? nhiCodes : []).map(_normCode).filter(Boolean)));
    const nonBillable = [];
    const excludes1Conflicts = [];
    const pairedReminders = [];
    const deprecated = [];

    const cat = (root?.WebEvergreenRuntime?.getActiveMedicalCodingCatalog?.()) || root?.SHARED_SPEC?.MEDICAL_CODING_CATALOG || {};
    const depIcd = cat?.deprecated_code_map?.icd10 || {};
    const depNhi = cat?.deprecated_code_map?.nhi || {};

    for (const c of icds) {
      if (depIcd[c]) deprecated.push({ type: 'icd', code: c, replacement: depIcd[c] });
      if (_state.parentMap.has(c) && !_state.icdMap.has(c)) {
        nonBillable.push({ code: c, name: _state.parentMap.get(c) || '' });
      }
      for (const p of _codePrefixes(c)) {
        const rule = _state.pairedMap.get(p);
        if (rule) { pairedReminders.push({ code: c, rule }); break; }
      }
    }
    for (const n of nhis) {
      if (depNhi[n]) deprecated.push({ type: 'nhi', code: n, replacement: depNhi[n] });
    }

    const seenPair = new Set();
    for (let i = 0; i < icds.length; i++) {
      const a = icds[i];
      const aPrefs = _codePrefixes(a);
      for (let j = i + 1; j < icds.length; j++) {
        const b = icds[j];
        const bPrefs = _codePrefixes(b);
        let conflict = false;
        for (const ap of aPrefs) {
          const ex = _state.excludes1Map.get(ap);
          if (ex && bPrefs.some(bp => ex.includes(bp))) { conflict = true; break; }
        }
        if (!conflict) {
          for (const bp of bPrefs) {
            const ex = _state.excludes1Map.get(bp);
            if (ex && aPrefs.some(ap => ex.includes(ap))) { conflict = true; break; }
          }
        }
        if (conflict) {
          const key = a < b ? `${a}|${b}` : `${b}|${a}`;
          if (!seenPair.has(key)) { seenPair.add(key); excludes1Conflicts.push({ a, b }); }
        }
      }
    }
    return { nonBillable, excludes1Conflicts, pairedReminders, deprecated };
  }

  function renderMedAuditHtml(audit, escFn) {
    const e = typeof escFn === 'function' ? escFn : (s) => String(s || '');
    if (!audit) return '';
    const rows = [];
    audit.nonBillable.forEach((x) => {
      rows.push(`<div class="med-audit-item med-audit-err">非最末碼警示：<b>${e(x.code)}</b>${x.name ? `（${e(x.name)}）` : ''} 屬父類代碼，健保申報請細分至最末碼</div>`);
    });
    audit.excludes1Conflicts.forEach((x) => {
      rows.push(`<div class="med-audit-item med-audit-err">Excludes1 互斥核刪風險：<b>${e(x.a)}</b> 與 <b>${e(x.b)}</b> 不可同時申報</div>`);
    });
    audit.deprecated.forEach((x) => {
      rows.push(`<div class="med-audit-item med-audit-warn">代碼已停用：<b>${e(x.code)}</b> 建議改用 <b>${e(x.replacement)}</b></div>`);
    });
    audit.pairedReminders.slice(0, 3).forEach((x) => {
      rows.push(`<div class="med-audit-item med-audit-info">配對編碼提醒（<b>${e(x.code)}</b>）：${e(x.rule.slice(0, 110))}</div>`);
    });
    return rows.length ? `<div class="med-audit-box">${rows.join('')}</div>` : '';
  }

  function getFullMedIndexStats() {
    return {
      loaded: _state.loaded,
      loading: _state.loading,
      degraded: _state.degraded,
      icdCount: _state.icdRows.length,
      nhiCount: _state.nhiRows.length,
      parentCount: _state.parentMap.size,
      excludes1Count: _state.excludes1Map.size,
      pairedCount: _state.pairedMap.size,
    };
  }

  return {
    parseIcdTsv,
    parseNhiTsv,
    parseParentTsv,
    parseExcludes1Tsv,
    parsePairedTsv,
    hydrateMedIndexFromTexts,
    ensureFullMedIndexLoaded,
    searchFullMedCodes,
    auditClinicalMedCodes,
    renderMedAuditHtml,
    getFullMedIndexStats,
  };
});
