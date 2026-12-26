// Typeless TW Web v3.0.1 — Causal Forward-Biased Banded DP Teleprompter Aligner
// Ported 1:1 from desktop src/teleprompter_aligner.py with Taiwan accent tolerance & 1-4 digit Chinese expansion
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') root.WebTeleprompterAligner = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const TOKEN_RE = /[A-Za-z]+(?:['’-][A-Za-z]+)*|\d+|[\u4e00-\u9fff\u3400-\u4dbf]/g;
  const TONE_MARKS_RE = /[ˊˇˋ˙12345\s]/g;
  const STAGE_CUE_RE = /\[(?:停頓|換氣|微笑|看鏡頭|看鏡頭微笑|切畫面|切空鏡|慢一點|放慢|強調|深呼吸|手勢|轉場|pause|smile|breath|cut)(?:[^\]\n]{0,16})\]/gi;
  const ZH_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function maskStageCuesPreservingOffsets(text) {
    const s = String(text || '');
    if (!s.includes('[')) return s;
    return s.replace(STAGE_CUE_RE, (m) => ' '.repeat(m.length));
  }
  const VARIANT_MAP = {
    '臺': '台', '裏': '裡', '里': '裡', '兩': '二', '两': '二',
    '爲': '為', '为': '為', '着': '著', '医': '醫', '周': '週',
    '说': '說', '对': '對', '时': '時', '来': '來', '后': '後',
    '点': '點', '没': '沒', '还': '還', '让': '讓', '经': '經',
    '过': '過', '样': '樣', '学': '學', '药': '藥', '产': '產',
    '检': '檢', '诊': '診', '疗': '療', '怀': '懷', '儿': '兒',
    '妇': '婦', '问': '問', '题': '題', '应': '應', '该': '該',
    '觉': '覺', '现': '現', '实': '實', '际': '際', '进': '進',
    '关': '關', '系': '係', '电': '電', '脑': '腦', '网': '網',
    '页': '頁', '词': '詞', '会': '會', '个': '個', '们': '們',
    '这': '這', '发': '發', '开': '開', '启': '啟', '读': '讀',
    '语': '語', '声': '聲', '线': '線', '云': '雲', '双': '雙',
    '体': '體', '证': '證', '临': '臨', '欢': '歡', '验': '驗',
    '机': '機',
  };

  function normalizeCjkVariant(ch) {
    return VARIANT_MAP[ch] || ch;
  }

  function stripZhuyinTone(zy) {
    return String(zy || '').trim().replace(TONE_MARKS_RE, '');
  }

  function normalizeTwAccentZhuyin(zyNoTone) {
    let s = String(zyNoTone || '');
    if (!s) return '';
    if (s[0] === 'ㄓ') s = 'ㄗ' + s.slice(1);
    else if (s[0] === 'ㄔ') s = 'ㄘ' + s.slice(1);
    else if (s[0] === 'ㄕ') s = 'ㄙ' + s.slice(1);
    else if (s[0] === 'ㄋ') s = 'ㄌ' + s.slice(1);
    return s.replace(/ㄤ/g, 'ㄢ').replace(/ㄥ/g, 'ㄣ');
  }

  function normalizeEnStem(word) {
    let w = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (w.length > 4) {
      for (const suf of ['ing', 'ed', 'es', 'ly', 'tion']) {
        if (w.endsWith(suf) && w.length - suf.length >= 3) {
          w = w.slice(0, -suf.length);
          return w;
        }
      }
      if (w.endsWith('s') && w.length >= 4) w = w.slice(0, -1);
    }
    return w;
  }

  function expandNumberToZhChars(numStr) {
    const clean = String(numStr || '').replace(/^0+/, '');
    if (!clean) return ['零'];
    if (clean.length > 4) {
      return Array.from(numStr).map((d) => ZH_DIGITS[Number(d)] || d);
    }
    const n = parseInt(clean, 10);
    if (!Number.isFinite(n) || n === 0) return ['零'];
    const out = [];
    const th = Math.floor(n / 1000);
    const hu = Math.floor((n % 1000) / 100);
    const te = Math.floor((n % 100) / 10);
    const on = n % 10;
    if (th > 0) out.push(ZH_DIGITS[th], '千');
    if (hu > 0) out.push(ZH_DIGITS[hu], '百');
    else if (th > 0 && (te > 0 || on > 0)) out.push('零');
    if (te > 0) {
      if (te === 1 && th === 0 && hu === 0) out.push('十');
      else out.push(ZH_DIGITS[te], '十');
    } else if (hu > 0 && on > 0) {
      out.push('零');
    }
    if (on > 0) out.push(ZH_DIGITS[on]);
    return out;
  }

  function _wrapLookup(lookup) {
    if (!lookup) return null;
    if (typeof lookup === 'function') return lookup;
    if (typeof lookup.get === 'function') return (ch) => lookup.get(ch) || [];
    return null;
  }

  function _buildPhoneticSets(rawCh, normCh, fn) {
    const phSet = new Set();
    const twSet = new Set();
    if (fn) {
      let readings = fn(rawCh);
      if ((!readings || !readings.length) && normCh !== rawCh) readings = fn(normCh);
      if (Array.isArray(readings)) {
        for (const r of readings) {
          const p = stripZhuyinTone(r);
          if (p) {
            phSet.add(p);
            twSet.add(normalizeTwAccentZhuyin(p));
          }
        }
      }
    }
    return { phSet, twSet };
  }

  function tokenizeForAlignment(text, zhuyinLookup) {
    const fn = _wrapLookup(zhuyinLookup);
    const src = maskStageCuesPreservingOffsets(text);
    const tokens = [];
    TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = TOKEN_RE.exec(src)) !== null) {
      const surf = m[0];
      const st = m.index;
      const ed = st + surf.length;
      if (/^\d+$/.test(surf)) {
        const digits = expandNumberToZhChars(surf);
        for (const ch of digits) {
          const { phSet, twSet } = _buildPhoneticSets(ch, ch, fn);
          tokens.push({
            index: tokens.length,
            surface: ch,
            rawChar: ch,
            kind: 'cjk',
            charStart: st,
            charEnd: ed,
            phonetics: phSet,
            twPhonetics: twSet,
            enStem: '',
          });
        }
      } else if (surf.charCodeAt(0) < 128) {
        const low = surf.toLowerCase();
        tokens.push({
          index: tokens.length,
          surface: low,
          rawChar: low,
          kind: 'en',
          charStart: st,
          charEnd: ed,
          phonetics: null,
          twPhonetics: null,
          enStem: normalizeEnStem(low),
        });
      } else {
        const norm = normalizeCjkVariant(surf);
        const { phSet, twSet } = _buildPhoneticSets(surf, norm, fn);
        tokens.push({
          index: tokens.length,
          surface: norm,
          rawChar: surf,
          kind: 'cjk',
          charStart: st,
          charEnd: ed,
          phonetics: phSet,
          twPhonetics: twSet,
          enStem: '',
        });
      }
    }
    return tokens;
  }

  function _setsIntersect(a, b) {
    if (!a || !b || a.size === 0 || b.size === 0) return false;
    for (const v of a) if (b.has(v)) return true;
    return false;
  }

  function tokenSimilarity(a, b) {
    if (a.kind !== b.kind) return 0.0;
    if (a.surface === b.surface) return 1.0;
    if (a.kind === 'cjk') {
      if (a.phonetics && b.phonetics && a.phonetics.size > 0 && b.phonetics.size > 0) {
        if (_setsIntersect(a.phonetics, b.phonetics)) return 0.97;
        if (_setsIntersect(a.twPhonetics, b.twPhonetics)) return 0.86;
        for (const pa of a.twPhonetics) {
          for (const pb of b.twPhonetics) {
            if (pa.length >= 2 && pb.length >= 2 && pa[0] === pb[0] && pa[pa.length - 1] === pb[pb.length - 1]) {
              return 0.52;
            }
          }
        }
      }
      return 0.0;
    }
    if (a.enStem && a.enStem === b.enStem) return 0.94;
    const la = a.surface.length;
    const lb = b.surface.length;
    if (Math.min(la, lb) >= 3 && (a.surface.startsWith(b.surface) || b.surface.startsWith(a.surface))) return 0.86;
    if (Math.min(la, lb) >= 4 && Math.abs(la - lb) <= 1) {
      let diffs = 0, ia = 0, ib = 0;
      while (ia < la && ib < lb) {
        if (a.surface[ia] === b.surface[ib]) { ia++; ib++; }
        else {
          diffs++;
          if (diffs > 1) break;
          if (la > lb) ia++;
          else if (lb > la) ib++;
          else { ia++; ib++; }
        }
      }
      diffs += (la - ia) + (lb - ib);
      if (diffs <= 1) return 0.85;
    }
    return 0.0;
  }

  class WebTeleprompterAligner {
    constructor(scriptText = '', opts = {}) {
      this._zhuyinLookup = _wrapLookup(opts.zhuyinLookup || null);
      this._scriptText = '';
      this._tokens = [];
      this._curTokenIdx = -1;
      this._estimatedCpm = Math.max(90, Math.min(420, Number(opts.initialCpm || 210)));
      this._lastAdvanceTime = 0;
      this._prevHeardCount = 0;
      this._missStreak = 0;
      this.setScript(scriptText, opts.zhuyinLookup || null);
    }

    get scriptText() { return this._scriptText; }
    get tokens() { return this._tokens; }
    get currentTokenIndex() { return this._curTokenIdx; }
    get estimatedCpm() { return this._estimatedCpm; }
    get currentCharIndex() {
      if (!this._tokens.length || this._curTokenIdx < 0) return 0;
      const idx = Math.min(this._curTokenIdx, this._tokens.length - 1);
      return this._tokens[idx].charEnd;
    }
    get progressRatio() {
      if (!this._tokens.length || this._curTokenIdx < 0) return 0;
      return Math.min(1, Math.max(0, (this._curTokenIdx + 1) / this._tokens.length));
    }

    setScript(scriptText, zhuyinLookup) {
      if (zhuyinLookup !== undefined && zhuyinLookup !== null) {
        this._zhuyinLookup = _wrapLookup(zhuyinLookup);
      }
      this._scriptText = String(scriptText || '');
      this._tokens = tokenizeForAlignment(this._scriptText, this._zhuyinLookup);
      this._curTokenIdx = -1;
      this._lastAdvanceTime = 0;
      this._prevHeardCount = 0;
      this._missStreak = 0;
    }

    rebuildPhonetics(zhuyinLookup) {
      const fn = _wrapLookup(zhuyinLookup);
      if (!fn) return;
      this._zhuyinLookup = fn;
      for (const tk of this._tokens) {
        if (tk.kind === 'cjk') {
          const { phSet, twSet } = _buildPhoneticSets(tk.rawChar || tk.surface, tk.surface, fn);
          tk.phonetics = phSet;
          tk.twPhonetics = twSet;
        }
      }
    }

    resetProgress() {
      this._curTokenIdx = -1;
      this._lastAdvanceTime = 0;
      this._prevHeardCount = 0;
      this._missStreak = 0;
    }

    notifyUtteranceReset() {
      this._prevHeardCount = 0;
    }

    seekToCharIndex(charIdx) {
      const c = Number(charIdx || 0);
      if (!this._tokens.length || c <= 0) {
        this._curTokenIdx = -1;
      } else {
        let best = -1;
        for (const tok of this._tokens) {
          if (tok.charStart < c) best = tok.index;
          else break;
        }
        this._curTokenIdx = best;
      }
      this._lastAdvanceTime = 0;
      this._missStreak = 0;
      return this._snapshot(true, 1.0);
    }

    _snapshot(matched, confidence) {
      return {
        tokenIndex: this._curTokenIdx,
        charIndex: this.currentCharIndex,
        progressRatio: this.progressRatio,
        matched: Boolean(matched),
        confidence: Math.round(confidence * 1000) / 1000,
        estimatedCpm: Math.round(this._estimatedCpm * 10) / 10,
      };
    }

    _runSemiGlobalDp(query, sliceStart, winStart, winEnd, globalRelock = false) {
      const m = query.length;
      const sLen = winEnd - sliceStart + 1;
      if (m === 0 || sLen <= 0) return { bestIdx: -1, bestRawNorm: 0 };

      const gapPen = 0.36;
      let prevRow = new Float64Array(sLen + 1);
      let dpM1 = null;
      let currRow = new Float64Array(sLen + 1);
      for (let i = 1; i <= m; i++) {
        if (i === m) dpM1 = prevRow;
        currRow = new Float64Array(sLen + 1);
        currRow[0] = -gapPen * i;
        const qt = query[i - 1];
        for (let j = 1; j <= sLen; j++) {
          const sim = tokenSimilarity(qt, this._tokens[sliceStart + j - 1]);
          const matchScore = prevRow[j - 1] + (sim >= 0.5 ? sim : -0.42);
          const delQ = prevRow[j] - gapPen;
          const skipS = currRow[j - 1] - gapPen;
          currRow[j] = Math.max(matchScore, delQ, skipS);
        }
        prevRow = currRow;
      }

      const anchor = this._curTokenIdx;
      let bestIdx = -1;
      let bestAdj = -1e9;
      let bestRawNorm = 0;

      for (let j = 1; j <= sLen; j++) {
        const candIdx = sliceStart + j - 1;
        if (candIdx < winStart || candIdx > winEnd) continue;
        const candTok = this._tokens[candIdx];
        const tailSim = tokenSimilarity(query[m - 1], candTok);

        let rawNorm = 0;
        let tailPenalty = 0;
        if (globalRelock) {
          if (tailSim < 0.85) continue;
          rawNorm = currRow[j] / m;
          if (rawNorm < 0.84) continue;
          const adj = rawNorm;
          if (adj > bestAdj) { bestAdj = adj; bestIdx = candIdx; bestRawNorm = rawNorm; }
          continue;
        }

        if (tailSim >= 0.5) {
          rawNorm = currRow[j] / m;
        } else if (m >= 4 && dpM1 && tokenSimilarity(query[m - 2], candTok) >= 0.85) {
          rawNorm = dpM1[j] / (m - 1);
          tailPenalty = 0.05;
        } else {
          continue;
        }

        const step = anchor >= 0 ? (candIdx - anchor) : candIdx;
        let minReq = 0.58;
        let distPen = 0;
        if (anchor < 0) {
          minReq = m >= 2 ? 0.58 : 0.95;
          distPen = Math.max(0, candIdx * 0.003);
        } else if (step >= 0 && step <= 6) {
          minReq = m >= 2 ? 0.54 : (step === 1 ? 0.94 : 1.1);
          distPen = step * 0.004;
        } else if (step >= 7 && step <= 24) {
          if (m < 3) continue;
          minReq = 0.70;
          distPen = 0.024 + (step - 6) * 0.005;
        } else if (step > 24) {
          if (m < 4) continue;
          minReq = 0.78;
          distPen = 0.11 + (step - 24) * 0.004;
        } else {
          if (m < 4) continue;
          minReq = 0.86;
          distPen = 0.08 + Math.abs(step) * 0.015;
        }
        if (tailPenalty > 0) minReq = Math.max(minReq, 0.78);
        if (rawNorm < minReq) continue;
        const adj = rawNorm - distPen - tailPenalty;
        if (adj > bestAdj) { bestAdj = adj; bestIdx = candIdx; bestRawNorm = rawNorm; }
      }
      return { bestIdx, bestRawNorm };
    }

    feedTranscript(rawTranscript, nowSec) {
      if (!this._tokens.length) return this._snapshot(false, 0);
      const heard = tokenizeForAlignment(rawTranscript || '', this._zhuyinLookup);
      if (!heard.length) return this._snapshot(false, 0);

      const now = nowSec === undefined || nowSec === null ? Date.now() / 1000 : Number(nowSec);
      const hLen = heard.length;
      const delta = hLen >= this._prevHeardCount ? (hLen - this._prevHeardCount) : hLen;
      this._prevHeardCount = hLen;

      const qLen = Math.min(hLen, Math.max(2, Math.min(9, (delta > 0 ? delta : 3) + 3)));
      const query = heard.slice(-qLen);
      const m = query.length;
      const n = this._tokens.length;
      const anchor = this._curTokenIdx;

      const winStart = anchor >= 0 ? Math.max(0, anchor - 4) : 0;
      const winEnd = anchor >= 0 ? Math.min(n - 1, anchor + 56) : Math.min(n - 1, 80);
      const sliceStart = Math.max(0, winStart - m);

      let { bestIdx, bestRawNorm } = this._runSemiGlobalDp(query, sliceStart, winStart, winEnd, false);

      if (bestIdx < 0) {
        this._missStreak++;
        if (this._missStreak >= 4 && m >= 5) {
          const relockQ = heard.slice(-Math.min(hLen, 8));
          const relock = this._runSemiGlobalDp(relockQ, 0, 0, n - 1, true);
          if (relock.bestIdx >= 0) {
            bestIdx = relock.bestIdx;
            bestRawNorm = relock.bestRawNorm;
            this._missStreak = 0;
          }
        }
      } else {
        this._missStreak = 0;
      }

      if (bestIdx < 0) return this._snapshot(false, 0);

      const stepTaken = this._curTokenIdx >= 0 ? (bestIdx - this._curTokenIdx) : (bestIdx + 1);
      if (stepTaken >= 1 && stepTaken <= 20 && this._lastAdvanceTime > 0) {
        const dt = now - this._lastAdvanceTime;
        if (dt >= 0.12 && dt <= 4.5) {
          const instCpm = (stepTaken / dt) * 60;
          const clamped = Math.max(90, Math.min(420, instCpm));
          this._estimatedCpm = this._estimatedCpm * 0.72 + clamped * 0.28;
        }
      }
      if (bestIdx !== this._curTokenIdx) {
        this._curTokenIdx = bestIdx;
        this._lastAdvanceTime = now;
      } else if (this._lastAdvanceTime <= 0) {
        this._lastAdvanceTime = now;
      }
      return this._snapshot(true, Math.min(1, Math.max(0, bestRawNorm)));
    }
  }

  return {
    normalizeCjkVariant,
    stripZhuyinTone,
    normalizeTwAccentZhuyin,
    normalizeEnStem,
    expandNumberToZhChars,
    maskStageCuesPreservingOffsets,
    tokenizeForAlignment,
    tokenSimilarity,
    WebTeleprompterAligner,
  };
});
