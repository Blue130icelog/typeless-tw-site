// Typeless TW Web v3.0.0 — Taiwanese Spoken Disfluency & Dictation Command Formatter
// 100% aligned with typeless-tw/src/spoken_disfluency_formatter.py (pure JS, Node testable)
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') root.SpokenDisfluencyFormatter = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SENT_END = new Set(['。', '？', '！', '!', '?', '\n']);
  const ZH_REVOCATION_RE = /[，,、\s]*(?:啊|喔|噢|欸|哎)?(?:剛剛那句刪掉|剛剛那句不要|剛剛那句不算|前面那句刪掉|前面那句不要|這句刪掉|這句不要|這句不算)(?=$|[，。？！、；,;!?\s])/;
  const EN_REVOCATION_RE = /[,\s]*(?:scratch\s+that|forget\s+what\s+I\s+just\s+said)(?=$|[,.!?;:\s])/i;

  // 嚴禁匹配裸「不對」，徹底免疫「你這樣說不對」「答案不對」「對不對」
  const ZH_CORRECTION_RE = /[，,、\s]*(?:啊不對|喔不對|噢不對|欸不對|哎不對|不對不對|啊說錯了|喔說錯了|我說錯了|我講錯了|說錯了|講錯了|口誤|更正一下|算了改成|算了改為|算了不要|算了不用)(?:[，,、\s]*(?:應該是|我是說|其實是|改成|改為|改|是))?[，,、\s]*/;
  const EN_CORRECTION_RE = /,\s*(?:oh\s+wait\s+no|wait\s+no,?\s+I\s+mean|sorry,?\s+I\s+mean|no\s+wait,?\s+I\s+mean)\s*,?\s*/i;

  const ZH_SLOT_PATTERNS = [
    /(?:下個?|這|本)?(?:星期|禮拜|週)[一二三四五六日天]/g,
    /(?:\d{1,2}|[零一二兩三四五六七八九十]{1,3})\s*(?:點半?|點鐘?|時|分|號|日|月)/g,
    /(?:\d+(?:[./]\d+)?|[零一二兩三四五六七八九十百千萬半]+)\s*(?:毫克|公克|毫升|公分|公尺|分鐘|小時|禮拜|個月|mg|ml|mcg|kg|cm|mmHg|%|度|歲|週|天|次|顆|粒|包|杯|份|個|張|台|支|隻|元|塊|樓|診)?/gi,
  ];
  const EN_SLOT_PATTERNS = [
    /(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/gi,
    /(?:January|February|March|April|May|June|July|August|September|October|November|December)/gi,
    /\d+(?:[.:/]\d+)?(?:\s*(?:am|pm|mg|ml|mcg|kg|cm|hours?|mins?|minutes?|days?|weeks?|%))?/gi,
  ];
  const ZH_SAFE_ANCHORS = new Set(['去', '來', '買', '開', '寫', '寄', '打', '改', '約', '在', '到', '從', '給', '找', '吃', '喝', '看', '聽', '拿', '帶', '做', '點', '叫']);
  const QUOTE_RE = /「[^」]*」|『[^』]*』|“[^”]*”|"[^"\n]*"/g;
  const PARA_UNAMB_RE = /(?:([，。？！、；：,!?\s]|^)[，、\s]*)(另起一段|換下一段|空一行)(?=[，。？！、；：,!?\s]|$)/g;
  const PARA_NEXT_RE = /([，。？！、；：,!?\s]+)(下一段)(?=[，。？！、；：,!?\s]|$)/g;
  const LINE_BREAK_RE = /(?:([，。？！、；：,!?\s]|^)[，、\s]*)(換行|換一行|換下一行)(?=[，。？！、；：,!?\s]|$)/g;
  const FORBID_BREAK_PRE = /(?:怎麼|如何|不要|不能|不會|自動|手動|隨意|按下|輸入|叫做|稱為|是否|想要|要|是：|是)[，、\s]*$/;
  const FORBID_PUNCT_PRE = /(?:打個|打上|打一個|加上|加個|畫上|劃上|充滿|滿頭|滿臉|一臉|好多|一堆|一個|這個|那個|沒有|什麼|幾個|標上|打|畫|加|留|寫|是|的)[，、\s]*$/;
  const PUNCT_RULES = [
    ['(?:驚嘆號|感嘆號)', '！'],
    ['問號', '？'],
    ['句號', '。'],
    ['逗號', '，'],
    ['頓號', '、'],
    ['冒號', '：'],
  ];
  const ORDINAL_ORDER = ['第一', '第二', '第三', '第四', '第五'];
  const ORDINAL_RE = /([，,、；;。\s]+|^)(第一|第二|第三|第四|第五)(?=[，,、：:\s])/g;

  function _splitLastSentence(text) {
    let last = -1;
    for (let i = 0; i < text.length; i++) if (SENT_END.has(text[i])) last = i;
    return last < 0 ? ['', text] : [text.slice(0, last + 1), text.slice(last + 1)];
  }
  function _maskQuotes(text) {
    const saved = [];
    const masked = text.replace(QUOTE_RE, (m) => {
      const idx = saved.length;
      saved.push(m);
      return `\uE000Q${idx}\uE001`;
    });
    return { masked, saved };
  }
  function _unmaskQuotes(text, saved) {
    return text.replace(/\uE000Q(\d+)\uE001/g, (_, i) => saved[Number(i)] || '');
  }
  function _replaceSlot(before, after, patterns) {
    const cleanAfter = after.trim();
    if (!cleanAfter) return null;
    for (const pat of patterns) {
      pat.lastIndex = 0;
      const head = cleanAfter.match(new RegExp('^' + pat.source, pat.flags.replace('g', '')));
      if (!head) continue;
      const matches = Array.from(before.matchAll(pat));
      if (!matches.length) continue;
      const last = matches[matches.length - 1];
      const st = last.index, en = st + last[0].length;
      return before.slice(0, st) + cleanAfter + before.slice(en);
    }
    return null;
  }

  function _applyRevocations(text) {
    let out = text;
    for (let i = 0; i < 4; i++) {
      const m = out.match(ZH_REVOCATION_RE) || out.match(EN_REVOCATION_RE);
      if (!m) break;
      const idx = m.index, en = idx + m[0].length;
      const before = out.slice(0, idx);
      const after = out.slice(en).replace(/^[，,、。\s]+/, '');
      const [prefix] = _splitLastSentence(before.trimEnd().replace(/[。？！!?]+$/, ''));
      out = prefix + after;
    }
    return out;
  }

  function _applyCorrections(text) {
    let out = text;
    for (let i = 0; i < 6; i++) {
      const m = out.match(ZH_CORRECTION_RE) || out.match(EN_CORRECTION_RE);
      if (!m) break;
      const idx = m.index, en = idx + m[0].length;
      const [sentHead, curBefore] = _splitLastSentence(out.slice(0, idx));
      const rawAfter = out.slice(en);
      if (!rawAfter.trim()) {
        out = sentHead + curBefore.replace(/[，,、\s]*$/, '');
        break;
      }
      const isEn = EN_CORRECTION_RE.test(m[0]);
      // 1) 同類槽位替換（星期／時間／數字單位）
      const slotRes = _replaceSlot(curBefore, rawAfter, isEn ? EN_SLOT_PATTERNS : ZH_SLOT_PATTERNS);
      if (slotRes !== null) {
        out = sentHead + slotRes;
        continue;
      }
      // 2) 安全動詞錨點回溯
      let replaced = false;
      const afterClean = rawAfter.trim();
      if (!isEn && afterClean.length >= 2 && ZH_SAFE_ANCHORS.has(afterClean[0])) {
        const pos = curBefore.lastIndexOf(afterClean[0]);
        if (pos >= 0) {
          out = sentHead + curBefore.slice(0, pos) + afterClean;
          replaced = true;
        }
      }
      if (replaced) continue;
      // 3) 最小回退：保留句界，取代最後一個未完結子句
      const sepIdx = Math.max(curBefore.lastIndexOf('，'), curBefore.lastIndexOf(','), curBefore.lastIndexOf('；'));
      const kept = sepIdx >= 0 ? curBefore.slice(0, sepIdx + 1) : '';
      out = sentHead + kept + afterClean;
    }
    return out;
  }

  function _applyFormattingCommands(text) {
    const { masked, saved } = _maskQuotes(text);
    let s = masked;
    s = s.replace(PARA_UNAMB_RE, (full, lead, cmd, off) => {
      const pre = s.slice(Math.max(0, off - 8), off + (lead || '').length);
      return FORBID_BREAK_PRE.test(pre) ? full : '\n\n';
    });
    s = s.replace(PARA_NEXT_RE, (full, lead, cmd, off) => {
      const pre = s.slice(Math.max(0, off - 8), off + lead.length);
      return FORBID_BREAK_PRE.test(pre) ? full : '\n\n';
    });
    s = s.replace(LINE_BREAK_RE, (full, lead, cmd, off) => {
      const pre = s.slice(Math.max(0, off - 8), off + (lead || '').length);
      return FORBID_BREAK_PRE.test(pre) ? full : '\n';
    });
    for (const [patStr, sym] of PUNCT_RULES) {
      const re = new RegExp(`(?:[，,、；;\\s]*)${patStr}(?=$|[，。？！、；：,!?;:\\s\\n])`, 'g');
      s = s.replace(re, (full, off) => {
        const pre = s.slice(Math.max(0, off - 6), off);
        return FORBID_PUNCT_PRE.test(pre) ? full : sym;
      });
    }
    // 清理換行與標點周邊殘留多餘逗號
    s = s.replace(/[，,、]+\s*\n/g, '\n').replace(/\n[，,、\s]+/g, '\n').replace(/[，,、]+([。？！：])/g, '$1');
    s = s.replace(/([。？！])([。？！]+)/g, '$1').replace(/\n{3,}/g, '\n\n');
    return _unmaskQuotes(s, saved);
  }

  function _applyOrdinalBullets(text) {
    const hits = Array.from(text.matchAll(ORDINAL_RE)).map(m => m[2]);
    if (hits.length < 2) return text;
    if (hits[0] !== '第一' || hits[1] !== '第二') return text;
    let expect = 0;
    return text.replace(ORDINAL_RE, (full, lead, word) => {
      if (word === ORDINAL_ORDER[expect]) {
        expect++;
        const prefix = expect === 1 ? (lead && !lead.includes('\n') ? '\n' : (lead || '')) : '\n';
        return `${prefix}${expect}. `;
      }
      return full;
    }).replace(/\n\s*(\d+\. )[，,、：:\s]*/g, '\n$1').replace(/^\n+/, '').replace(/^(1\. )[，,、：:\s]*/, '$1');
  }

  function _tidyPunct(text) {
    return String(text || '')
      .replace(/[，,、]+([，。？！：])/g, '$1')
      .replace(/^\s*[，,、]+/, '')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
  }

  function formatSpokenText(text, opts = {}) {
    const raw = String(text == null ? '' : text);
    if (!raw.trim()) return raw;
    const polishLevel = String(opts.polishLevel || 'medium').toLowerCase();
    const mode = String(opts.mode || 'dictate').toLowerCase();
    const isFinal = opts.isFinal !== false;
    // 最高紅線：逐字稿模式、非最終結果、或非 dictate 模式一律原字不動
    if (polishLevel === 'verbatim' || !isFinal || mode !== 'dictate') return raw;
    let out = _applyRevocations(raw);
    out = _applyCorrections(out);
    out = _applyFormattingCommands(out);
    if (polishLevel !== 'light') out = _applyOrdinalBullets(out);
    return _tidyPunct(out);
  }

  return { formatSpokenText };
});
