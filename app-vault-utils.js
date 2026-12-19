// Typeless TW Web v3.0.0 — AES-GCM Key Encryption Vault, Public PC Mode & CJK Text Utilities
async function _deriveAesKey(password, saltBytes) {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
function validateWebApiKeys() {
  const warnEl = document.getElementById('keyFormatWarn');
  const g = (id) => (document.getElementById(id)?.value || '').trim();
  const gem = g('apiKeyInput'), groq = g('webGroqKeyInput'), dg = g('webDeepgramKeyInput');
  const oai = g('webOpenaiKeyInput'), cl = g('webClaudeKeyInput'), or = g('webOpenrouterKeyInput'), ds = g('webDeepseekKeyInput');
  const errs = [];
  if (gem && (gem.startsWith('gsk_') || gem.startsWith('sk-'))) errs.push('• Gemini API Key 應為 AIza 開頭（似乎貼成 Groq 或 OpenAI Key）');
  if (groq && (groq.startsWith('AIza') || groq.startsWith('sk-'))) errs.push('• Groq Whisper Key 應為 gsk_ 開頭（可能導致 HTTP 401）');
  if (dg && (dg.startsWith('AIza') || dg.startsWith('gsk_') || dg.startsWith('sk-'))) errs.push('• Deepgram API Key 不應為 AIza / gsk_ / sk- 開頭');
  if (oai && (oai.startsWith('AIza') || oai.startsWith('gsk_') || oai.startsWith('sk-ant-') || oai.startsWith('sk-or-'))) errs.push('• OpenAI API Key 似乎貼成其他供應商金鑰');
  if (cl && !cl.startsWith('sk-ant-')) errs.push('• Claude API Key 應為 sk-ant- 開頭');
  if (or && !or.startsWith('sk-or-')) errs.push('• OpenRouter API Key 應為 sk-or- 開頭');
  if (ds && (ds.startsWith('AIza') || ds.startsWith('gsk_') || ds.startsWith('sk-ant-'))) errs.push('• DeepSeek API Key 似乎貼成其他供應商金鑰');
  if (warnEl) {
    warnEl.style.display = errs.length ? 'block' : 'none';
    warnEl.innerHTML = errs.length ? ('<b>API Key 格式提醒（防 HTTP 401）：</b><br>' + errs.map(esc).join('<br>')) : '';
  }
  return errs;
}
const _VAULT_KEY_SLOTS = [
  ['apiKey', 'apiKeyInput', 'ttw_api_key', 'ttw_api_key_session'],
  ['groqKey', 'webGroqKeyInput', 'ttw_groq_key', 'ttw_groq_key_session'],
  ['deepgramKey', 'webDeepgramKeyInput', 'ttw_deepgram_key', 'ttw_deepgram_key_session'],
  ['openaiKey', 'webOpenaiKeyInput', 'ttw_openai_key', 'ttw_openai_key_session'],
  ['claudeKey', 'webClaudeKeyInput', 'ttw_claude_key', 'ttw_claude_key_session'],
  ['openrouterKey', 'webOpenrouterKeyInput', 'ttw_openrouter_key', 'ttw_openrouter_key_session'],
  ['deepseekKey', 'webDeepseekKeyInput', 'ttw_deepseek_key', 'ttw_deepseek_key_session'],
];
async function encryptWebApiKeyWithPassword() {
  const bundleObj = {};
  let hasAny = false;
  for (const [f, inpId] of _VAULT_KEY_SLOTS) {
    const val = (document.getElementById(inpId)?.value || state[f] || '').trim();
    bundleObj[f] = val;
    if (val) hasAny = true;
  }
  if (!hasAny) return TypelessWebModal.alert('尚未填入金鑰', '請先填入至少一組 API Key 後再設定加密密碼。');
  const pw = await TypelessWebModal.prompt(
    '密碼加密儲存 API Key',
    '請設定一組短密碼來以 AES-GCM 256-bit 加密儲存所有 API Key（輸入全程遮罩保護）：',
    { password: true, placeholder: '輸入加密密碼', confirmText: '加密儲存' }
  );
  if (!pw || !pw.trim()) return;
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await _deriveAesKey(pw.trim(), salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode(JSON.stringify(bundleObj)));
    const pack = { salt: btoa(String.fromCharCode(...salt)), iv: btoa(String.fromCharCode(...iv)), ct: btoa(String.fromCharCode(...new Uint8Array(ct))) };
    localStorage.setItem('ttw_api_key_enc', JSON.stringify(pack));
    for (const [f, , lk, sk] of _VAULT_KEY_SLOTS) {
      localStorage.removeItem(lk);
      sessionStorage.setItem(sk, bundleObj[f]);
      state[f] = bundleObj[f];
    }
    const btn = document.getElementById('btnUnlockEncKey');
    if (btn) btn.style.display = 'inline-flex';
    showToast('已使用 AES-GCM 256-bit 加密儲存全部供應商 API Key', 'success');
  } catch (e) {
    await TypelessWebModal.alert('加密失敗', String(e.message || e));
  }
}
async function unlockEncryptedWebKey() {
  const rawPack = localStorage.getItem('ttw_api_key_enc');
  if (!rawPack) return;
  const pw = await TypelessWebModal.prompt(
    '解鎖加密金鑰',
    '請輸入密碼以解鎖本機 AES-GCM 加密的 API Key（忘記密碼可按取消後點「清除金鑰」重設）：',
    { password: true, placeholder: '輸入解鎖密碼', confirmText: '解鎖' }
  );
  if (!pw) return;
  try {
    const pack = JSON.parse(rawPack);
    const b2u = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
    const aesKey = await _deriveAesKey(pw.trim(), b2u(pack.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b2u(pack.iv) }, aesKey, b2u(pack.ct));
    const decoded = new TextDecoder().decode(pt).trim();
    if (decoded.startsWith('{')) {
      const obj = JSON.parse(decoded);
      for (const [f, , , sk] of _VAULT_KEY_SLOTS) { state[f] = String(obj[f] || '').trim(); sessionStorage.setItem(sk, state[f]); }
    } else { state.apiKey = decoded; sessionStorage.setItem('ttw_api_key_session', decoded); }
    syncUiFromState();
    showToast('已解鎖所有 API Key，可立即開始使用', 'success');
  } catch {
    showToast('密碼錯誤，無法解鎖金鑰', 'error');
  }
}
function togglePublicPcMode() {
  const chk = document.getElementById('chkPublicPcMode');
  isPublicPcMode = !!(chk && chk.checked);
  if (isPublicPcMode) {
    sessionStorage.setItem('ttw_public_pc', '1');
    localStorage.removeItem('ttw_api_key_enc');
    for (const [f, , lk, sk] of _VAULT_KEY_SLOTS) { localStorage.removeItem(lk); if (state[f]) sessionStorage.setItem(sk, state[f]); }
    showToast('已開啟公用電腦模式：關閉分頁即自動銷毀金鑰，同步亦絕不覆蓋雲端金鑰', 'warn');
  } else {
    sessionStorage.removeItem('ttw_public_pc'); localStorage.removeItem('ttw_public_pc');
    saveState();
    showToast('已關閉公用電腦模式');
  }
}
async function wipeWebKeysAndData() {
  const ok = await TypelessWebModal.confirm(
    '立即清除金鑰與紀錄',
    '確定要立即清除此瀏覽器中的所有 API Key、加密金鑰、登入狀態與歷史紀錄嗎？（離開診間或公用電腦前執行最安全）',
    { confirmText: '立即抹除', cancelText: '取消', danger: true }
  );
  if (!ok) return;
  for (const [f, , lk] of _VAULT_KEY_SLOTS) { state[f] = ''; localStorage.removeItem(lk); }
  state.history = []; state.googleToken = ''; state.tokenExpiresAt = 0;
  ['ttw_api_key_enc', 'ttw_history_v2'].forEach(k => localStorage.removeItem(k));
  sessionStorage.clear();
  if (typeof WebStorageVault !== 'undefined' && WebStorageVault.idbDel) WebStorageVault.idbDel('ttw_history_v2').catch(() => {});
  syncUiFromState();
  if (document.getElementById('voiceOutput')) document.getElementById('voiceOutput').value = '';
  try { renderHistory(); } catch {}
  showToast('已安全抹除本瀏覽器所有 API Key 與紀錄', 'success');
}

function normalizeCjkSpacing(text) {
  if (!text) return '';
  let s = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const cjk = '[\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff]';
  const cjkPunct = '[，。？！、：；（）「」『』《》〈〉【】—…]';
  for (let i = 0; i < 3; i++) {
    s = s.replace(new RegExp(`(${cjk})[ \\t\\u3000]+(${cjk})`, 'g'), '$1$2');
    s = s.replace(new RegExp(`(${cjkPunct})[ \\t\\u3000]+(${cjk}|${cjkPunct})`, 'g'), '$1$2');
    s = s.replace(new RegExp(`(${cjk}|${cjkPunct})[ \\t\\u3000]+(${cjkPunct})`, 'g'), '$1$2');
  }
  return s.replace(/([^\n \t])[ \t]{2,}/g, '$1 ').trim();
}
function filterHallucination(text) {
  const clean = normalizeCjkSpacing(text);
  if (!clean) return '';
  const flat = clean.toLowerCase().replace(/[\s，。？！、：；,.?!'"()（）【】\-_]/g, '');
  return HALLUCINATIONS.has(flat) ? '' : clean;
}
function joinTranscriptSegments(parts) {
  let out = '';
  for (const raw of parts) {
    const seg = (raw || '').trim();
    if (!seg) continue;
    if (out) {
      const last = out[out.length - 1], first = seg[0];
      const asciiAlnum = c => /[A-Za-z0-9]/.test(c);
      if ((asciiAlnum(last) && asciiAlnum(first)) || ('.?!,;:'.includes(last) && first.charCodeAt(0) < 128)) out += ' ';
    }
    out += seg;
  }
  return normalizeCjkSpacing(out);
}
function extractVocabCorrections(original, edited) {
  const a = (original || '').trim(), b = (edited || '').trim();
  if (!a || !b || a === b) return [];
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let sA = a.length - 1, sB = b.length - 1;
  while (sA >= p && sB >= p && a[sA] === b[sB]) { sA--; sB--; }
  const leftCtx = a.slice(Math.max(0, p - 1), p);
  let wrong = a.slice(p, sA + 1).trim(), right = b.slice(p, sB + 1).trim();
  if (!wrong || !right || wrong === right) return [];
  if (wrong.length === 1 && right.length === 1 && /[\u4e00-\u9fff]/.test(wrong)) {
    const extR = a.slice(sA + 1, Math.min(a.length, sA + 3)).replace(/[，。？！、：；\s].*$/, '');
    if (extR) { wrong += extR; right += extR; }
    else if (leftCtx && /[\u4e00-\u9fff]/.test(leftCtx)) { wrong = leftCtx + wrong; right = leftCtx + right; }
  }
  return (wrong.length > 14 || right.length > 14) ? [] : [[wrong, right]];
}
