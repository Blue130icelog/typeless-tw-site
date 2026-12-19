// Typeless TW Web v3.0.0 — Local Taiwan Clinical PII Redactor (aligned with Windows pii_redactor.py & Android PiiRedactor.kt)
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const TW_ID_LETTER_VALS = {
    A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18,
    K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27,
    U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
  };
  const TW_ID_WEIGHTS = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
  const TW_ID_RE = /(?<![A-Za-z0-9])([A-Za-z][1289]\d{8})(?![A-Za-z0-9])/g;
  const TW_MOBILE_RE = /(?<!\d)09\d{2}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/g;
  const TW_LANDLINE_RE = /(?<!\d)(?:\(0[2-8]\)\s?|0[2-8][-\s]?)\d{3,4}[-\s]?\d{4}(?!\d)/g;
  const EMAIL_RE = /(?<![A-Za-z0-9._%+\-])[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}(?![A-Za-z0-9._%+\-])/g;
  const MRN_RE = /((?:病歷號(?:碼)?|病例號(?:碼)?|MRN|Chart\s*(?:No\.?|#)?)\s*[：:=]?\s*)(?=[A-Za-z0-9\-]*\d)[A-Za-z0-9\-]{4,18}/gi;
  const PATIENT_NAME_RE = /((?:病人(?:姓名)?|病患(?:姓名)?|個案(?:姓名)?|姓名|Patient(?:\s*Name)?)\s*[：:=]\s*)(?:[\u4e00-\u9fff]{2,4}|[A-Z][a-zA-Z.'-]*(?:\s+[A-Z][a-zA-Z.'-]*){0,2})/gi;
  const DOB_RE = /((?:出生(?:日期|年月日)|生日|DOB)\s*[：:=]\s*)(?:\d{2,4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)/gi;

  function isValidTwNationalId(candidate) {
    const s = String(candidate || '').trim().toUpperCase();
    if (s.length !== 10 || !/^[A-Z][1289]\d{8}$/.test(s)) return false;
    const code = TW_ID_LETTER_VALS[s[0]];
    if (!code) return false;
    const digits = [Math.floor(code / 10), code % 10];
    for (let i = 1; i < 10; i++) digits.push(Number(s[i]));
    let total = 0;
    for (let i = 0; i < 11; i++) total += digits[i] * TW_ID_WEIGHTS[i];
    return total % 10 === 0;
  }

  function redactClinicalPii(text) {
    const src = String(text == null ? '' : text);
    if (!src) return { text: '', redactedCount: 0, categories: [] };
    let out = src;
    let redactedCount = 0;
    const categories = [];
    const mark = (cat, delta) => {
      if (delta > 0) {
        redactedCount += delta;
        if (!categories.includes(cat)) categories.push(cat);
      }
    };
    out = out.replace(TW_ID_RE, (m, tok) => {
      if (isValidTwNationalId(tok)) { mark('tw_id', 1); return '[PII_ID]'; }
      return m;
    });
    let n = 0;
    out = out.replace(MRN_RE, (_, pfx) => { n++; return `${pfx}[PII_MRN]`; }); mark('mrn', n);
    n = 0;
    out = out.replace(PATIENT_NAME_RE, (_, pfx) => { n++; return `${pfx}[PII_NAME]`; }); mark('name', n);
    n = 0;
    out = out.replace(DOB_RE, (_, pfx) => { n++; return `${pfx}[PII_DOB]`; }); mark('dob', n);
    n = 0;
    out = out.replace(EMAIL_RE, () => { n++; return '[PII_EMAIL]'; }); mark('email', n);
    n = 0;
    out = out.replace(TW_MOBILE_RE, () => { n++; return '[PII_PHONE]'; }); mark('phone', n);
    n = 0;
    out = out.replace(TW_LANDLINE_RE, () => { n++; return '[PII_TEL]'; }); mark('tel', n);
    return { text: out, redactedCount, categories };
  }

  return { isValidTwNationalId, redactClinicalPii };
});
