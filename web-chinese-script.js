// Typeless TW Web v3.2.0 — Lazy-Loaded Pure-Glyph Traditional-to-Simplified Converter (100% Aligned with OpenCC TS)
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) {
    root.WebChineseScript = api;
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const SCRIPT_STORAGE_KEY = 'ttw_output_chinese_script';
  const DICT_URL = './data/opencc_ts_pure.tsv?v=320';

  const BUILTIN_FALLBACK_CHARS = {
    '臺': '台', '裡': '里', '裏': '里', '為': '为', '爲': '为', '眾': '众',
    '線': '线', '衛': '卫', '啟': '启', '髮': '发', '發': '发', '麵': '面',
    '讚': '赞', '點': '点', '體': '体', '繁': '繁', '簡': '简', '轉': '转',
    '語': '语', '音': '音', '輸': '输', '電': '电', '腦': '脑', '網': '网',
    '頁': '页', '醫': '医', '療': '疗', '藥': '药', '產': '产', '檢': '检',
    '診': '诊', '懷': '怀', '週': '周', '兒': '儿', '婦': '妇', '問': '问',
    '題': '题', '應': '应', '該': '该', '覺': '觉', '現': '现', '實': '实',
    '際': '际', '進': '进', '關': '关', '係': '系', '說': '说', '對': '对',
    '時': '时', '來': '来', '後': '后', '沒': '没', '還': '还', '讓': '让',
    '經': '经', '過': '过', '樣': '样', '學': '学', '軟': '软', '這': '这',
    '個': '个', '們': '们', '會': '会', '與': '与', '記': '记', '錄': '录',
  };

  let _dict = null;
  let _loadPromise = null;

  function _normalizeScript(val) {
    return String(val || '').trim().toLowerCase() === 'simplified' ? 'simplified' : 'traditional';
  }

  function getOutputChineseScript() {
    const st = (typeof state !== 'undefined' && state) ? state : (root && root.state);
    if (st && st.outputChineseScript) return _normalizeScript(st.outputChineseScript);
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return _normalizeScript(localStorage.getItem(SCRIPT_STORAGE_KEY));
      }
    } catch {}
    return 'traditional';
  }

  function parseOpenccPureTsv(tsvText) {
    const s1Phrases = new Map();
    const s1Chars = new Map();
    const s2Phrases = new Map();
    const s2Chars = new Map();
    let s1Max = 1;
    let s2Max = 1;
    let section = '';

    for (const rawLine of String(tsvText || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#')) {
        if (line === '#s1_phrases' || line === '#s1_chars' || line === '#s2_phrases' || line === '#s2_chars') {
          section = line;
        }
        continue;
      }
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const k = line.slice(0, tab);
      const v = line.slice(tab + 1);
      if (!k || !v) continue;
      if (section === '#s1_phrases') {
        s1Phrases.set(k, v);
        if (k.length > s1Max) s1Max = k.length;
      } else if (section === '#s1_chars') {
        s1Chars.set(k, v);
      } else if (section === '#s2_phrases') {
        s2Phrases.set(k, v);
        if (k.length > s2Max) s2Max = k.length;
      } else if (section === '#s2_chars') {
        s2Chars.set(k, v);
      }
    }
    return {
      s1: { phrases: s1Phrases, chars: s1Chars, maxLen: s1Max },
      s2: { phrases: s2Phrases, chars: s2Chars, maxLen: s2Max },
      size: s1Phrases.size + s1Chars.size + s2Phrases.size + s2Chars.size,
    };
  }

  function _applyStage(text, stage) {
    const n = text.length;
    if (!n) return text;
    const { phrases, chars, maxLen } = stage;
    let out = '';
    let i = 0;
    while (i < n) {
      const code = text.charCodeAt(i);
      if (code < 0x3400) {
        out += text[i++];
        continue;
      }
      let matched = false;
      if (phrases.size > 0 && maxLen >= 2) {
        const upper = Math.min(maxLen, n - i);
        for (let len = upper; len >= 2; len--) {
          const repl = phrases.get(text.slice(i, i + len));
          if (repl !== undefined) {
            out += repl;
            i += len;
            matched = true;
            break;
          }
        }
      }
      if (!matched) {
        const cp = text.codePointAt(i);
        const step = cp > 0xffff ? 2 : 1;
        const ch = step === 2 ? text.slice(i, i + 2) : text[i];
        out += chars.get(ch) ?? ch;
        i += step;
      }
    }
    return out;
  }

  function convertToSimplifiedPure(text, dictOverride = null) {
    const src = String(text == null ? '' : text);
    if (!src || !/[\u3400-\u9fff\uf900-\ufaff]/.test(src)) return src;
    const active = dictOverride || _dict;
    if (active && active.s1 && active.s2) {
      return _applyStage(_applyStage(src, active.s1), active.s2);
    }
    let out = '';
    for (const ch of src) out += BUILTIN_FALLBACK_CHARS[ch] || ch;
    return out;
  }

  async function ensureOpenccTsLoaded(opts = {}) {
    if (_dict) return _dict;
    if (_loadPromise) return _loadPromise;
    const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) return null;
    _loadPromise = (async () => {
      try {
        const resp = await fetchFn(opts.url || DICT_URL);
        if (!resp || !resp.ok) throw new Error(`HTTP ${resp ? resp.status : 0}`);
        const parsed = parseOpenccPureTsv(await resp.text());
        if (parsed.size > 100) _dict = parsed;
        return _dict;
      } catch {
        _loadPromise = null;
        return null;
      }
    })();
    return _loadPromise;
  }

  function isOpenccTsLoaded() { return Boolean(_dict && _dict.size > 100); }

  function formatByOutputChineseScript(text, scriptOverride = '') {
    const eff = scriptOverride ? _normalizeScript(scriptOverride) : getOutputChineseScript();
    if (eff !== 'simplified') return String(text == null ? '' : text);
    return convertToSimplifiedPure(text);
  }

  function syncChineseScriptUi() {
    if (typeof document === 'undefined') return;
    const eff = getOutputChineseScript();
    const label = eff === 'simplified' ? '繁／簡：簡體' : '繁／簡：繁體';
    const sel = document.getElementById('outputScriptSelect');
    if (sel) sel.value = eff;
    const btn = document.getElementById('btnToggleChineseScript');
    if (btn) {
      btn.textContent = label;
      btn.classList.toggle('btn-primary', eff === 'simplified');
      btn.classList.toggle('btn-outline', eff !== 'simplified');
    }
    if (typeof updateWebPipIsland === 'function') {
      updateWebPipIsland({ chineseScript: eff });
    }
  }

  function setOutputChineseScript(nextScript, opts = {}) {
    const eff = _normalizeScript(nextScript);
    const st = (typeof state !== 'undefined' && state) ? state : (root && root.state);
    if (st) {
      st.outputChineseScript = eff;
      if (!opts.fromSync) st.settingsUpdatedAt = Date.now();
    }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(SCRIPT_STORAGE_KEY, eff);
      }
    } catch {}
    if (eff === 'simplified') ensureOpenccTsLoaded().catch(() => {});
    syncChineseScriptUi();
    if (!opts.silent && typeof showToast === 'function') {
      showToast(eff === 'simplified' ? '已切換為純字形簡體輸出（保留台灣慣用語）' : '已切換為台灣繁體輸出');
    }
    if (!opts.fromSync && typeof saveState === 'function') {
      try { saveState(); } catch {}
    }
    return eff;
  }

  function toggleOutputChineseScript() {
    const next = getOutputChineseScript() === 'simplified' ? 'traditional' : 'simplified';
    return setOutputChineseScript(next);
  }

  if (typeof document !== 'undefined') {
    const init = () => {
      syncChineseScriptUi();
      if (getOutputChineseScript() === 'simplified') ensureOpenccTsLoaded().catch(() => {});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return {
    SCRIPT_STORAGE_KEY,
    parseOpenccPureTsv,
    convertToSimplifiedPure,
    ensureOpenccTsLoaded,
    isOpenccTsLoaded,
    getOutputChineseScript,
    setOutputChineseScript,
    toggleOutputChineseScript,
    formatByOutputChineseScript,
    syncChineseScriptUi,
  };
});
