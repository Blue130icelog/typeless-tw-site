// Typeless TW Web v3.0.0 — Pure Offline QR Code Generator (Byte Mode UTF-8, ECC-L, V1–V16) & Session Key Hash Loader
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') {
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // QR Version 1..16 ECC Level L tables (data codewords, ecc per block, num blocks)
  const QR_V_INFO = [
    null,
    [19, 7, 1], [34, 10, 1], [55, 15, 1], [80, 20, 1],
    [108, 26, 1], [136, 18, 2], [156, 20, 2], [194, 24, 2],
    [232, 30, 2], [274, 18, 4], [324, 20, 4], [370, 24, 4],
    [428, 26, 4], [461, 30, 4], [523, 22, 6], [589, 24, 6],
  ];
  const ALIGN_POS = [
    null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74],
  ];

  // GF(256) with primitive polynomial 0x11d
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();
  function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]; }
  function rsGenPoly(deg) {
    let p = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(p.length + 1).fill(0);
      for (let j = 0; j < p.length; j++) {
        next[j] ^= p[j];
        next[j + 1] ^= gfMul(p[j], GF_EXP[i]);
      }
      p = next;
    }
    return p;
  }
  function rsCompute(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      rem[ecLen - 1] = gfMul(gen[ecLen], factor);
    }
    return rem;
  }
  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const s = unescape(encodeURIComponent(str));
    const out = [];
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function pickQrVersion(byteLen) {
    for (let v = 1; v <= 16; v++) {
      const cBits = v <= 9 ? 8 : 16;
      const capBytes = Math.floor((QR_V_INFO[v][0] * 8 - 4 - cBits) / 8);
      if (byteLen <= capBytes) return v;
    }
    return 0;
  }

  function buildDataCodewords(bytes, version) {
    const totalData = QR_V_INFO[version][0];
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    pushBits(4, 4); // Byte mode
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    const maxBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      cw.push(b);
    }
    const pads = [0xec, 0x11];
    for (let pi = 0; cw.length < totalData; pi++) cw.push(pads[pi & 1]);
    return cw;
  }

  function interleaveBlocks(cw, version) {
    const [totalData, ecLen, numBlocks] = QR_V_INFO[version];
    const baseLen = Math.floor(totalData / numBlocks);
    const longBlocks = totalData % numBlocks;
    const shortBlocks = numBlocks - longBlocks;
    const dataBlocks = [], eccBlocks = [];
    let pos = 0;
    for (let i = 0; i < numBlocks; i++) {
      const len = baseLen + (i >= shortBlocks ? 1 : 0);
      const blk = cw.slice(pos, pos + len);
      pos += len;
      dataBlocks.push(blk);
      eccBlocks.push(Array.from(rsCompute(blk, ecLen)));
    }
    const out = [];
    const maxData = baseLen + (longBlocks ? 1 : 0);
    for (let i = 0; i < maxData; i++) {
      for (let b = 0; b < numBlocks; b++) if (i < dataBlocks[b].length) out.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < ecLen; i++) {
      for (let b = 0; b < numBlocks; b++) out.push(eccBlocks[b][i]);
    }
    return out;
  }

  function bchFormat(mask) {
    // ECC Level L = 01
    const d = (0b01 << 3) | mask;
    let rem = d << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((d << 10) | rem) ^ 0x5412;
  }
  function bchVersion(v) {
    let rem = v << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (v << 12) | rem;
  }

  function createQrMatrix(text) {
    const bytes = utf8Bytes(String(text || ''));
    const version = pickQrVersion(bytes.length);
    if (!version) throw new Error('文字超過單張 QR 容量');
    const size = version * 4 + 17;
    const mat = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, dark, fn) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = dark ? 1 : 0;
      if (fn) isFunc[r][c] = 1;
    };
    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inBox && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r0 + dr, c0 + dc, dark, true);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0, true);
      setMod(i, 6, i % 2 === 0, true);
    }
    const aps = ALIGN_POS[version];
    for (let ai = 0; ai < aps.length; ai++) {
      for (let bi = 0; bi < aps.length; bi++) {
        const r0 = aps[ai], c0 = aps[bi];
        if (isFunc[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r0 + dr, c0 + dc, dark, true);
          }
        }
      }
    }
    // Reserve format + dark module
    for (let i = 0; i < 9; i++) { isFunc[8][i] = 1; isFunc[i][8] = 1; }
    for (let i = 0; i < 8; i++) { isFunc[8][size - 1 - i] = 1; isFunc[size - 1 - i][8] = 1; }
    setMod(size - 8, 8, true, true);
    if (version >= 7) {
      const vb = bchVersion(version);
      for (let i = 0; i < 18; i++) {
        const dark = Boolean((vb >>> i) & 1);
        const r = Math.floor(i / 3), c = (size - 11) + (i % 3);
        setMod(r, c, dark, true);
        setMod(c, r, dark, true);
      }
    }
    // Place data bits
    const codewords = interleaveBlocks(buildDataCodewords(bytes, version), version);
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let up = true;
    for (let c = size - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let step = 0; step < size; step++) {
        const r = up ? (size - 1 - step) : step;
        for (let dx = 0; dx < 2; dx++) {
          const col = c - dx;
          if (isFunc[r][col]) continue;
          const dark = bitIdx < totalBits ? Boolean((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) : false;
          mat[r][col] = dark ? 1 : 0;
          bitIdx++;
        }
      }
      up = !up;
    }
    // Fixed mask 0 (r+c)%2==0 vs simple scoring among 4 standard masks
    const masks = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
    ];
    let bestMask = 0, bestPen = Infinity, bestMat = null;
    for (let m = 0; m < masks.length; m++) {
      const test = mat.map((row) => new Uint8Array(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && masks[m](r, c)) test[r][c] ^= 1;
        }
      }
      const fmt = bchFormat(m);
      for (let i = 0; i <= 5; i++) test[i][8] = (fmt >>> i) & 1;
      test[7][8] = (fmt >>> 6) & 1;
      test[8][8] = (fmt >>> 7) & 1;
      test[8][7] = (fmt >>> 8) & 1;
      for (let i = 9; i < 15; i++) test[8][14 - i] = (fmt >>> i) & 1;
      for (let i = 0; i < 8; i++) test[8][size - 1 - i] = (fmt >>> i) & 1;
      for (let i = 8; i < 15; i++) test[size - 15 + i][8] = (fmt >>> i) & 1;
      test[size - 8][8] = 1;
      let pen = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (test[r][c] === test[r][c - 1]) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; }
          else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (test[r][c] === test[r - 1][c]) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; }
          else run = 1;
        }
      }
      if (pen < bestPen) { bestPen = pen; bestMask = m; bestMat = test; }
    }
    return { size, version, mask: bestMask, modules: bestMat };
  }

  function splitTextForQr(text, maxBytes = 460) {
    const clean = String(text || '').trim();
    if (!clean) return [];
    const chunks = [];
    let cur = '', curBytes = 0;
    for (const ch of Array.from(clean)) {
      const b = utf8Bytes(ch).length;
      if (cur && curBytes + b > maxBytes) {
        chunks.push(cur);
        cur = ch;
        curBytes = b;
      } else {
        cur += ch;
        curBytes += b;
      }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  function drawQrToCanvas(canvas, text, pxSize = 264) {
    const qr = createQrMatrix(text);
    const quiet = 3;
    const totalMods = qr.size + quiet * 2;
    const scale = Math.max(2, Math.floor(pxSize / totalMods));
    const drawSize = totalMods * scale;
    canvas.width = drawSize;
    canvas.height = drawSize;
    canvas.style.width = `${Math.min(pxSize, 280)}px`;
    canvas.style.height = `${Math.min(pxSize, 280)}px`;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, drawSize, drawSize);
    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
    return qr;
  }

  function encodeSessionKeyHash(payloadObj) {
    const json = JSON.stringify(payloadObj || {});
    const b64 = (typeof btoa === 'function')
      ? btoa(String.fromCharCode(...utf8Bytes(json)))
      : Buffer.from(json, 'utf8').toString('base64');
    return 'ttw_sk=' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function decodeSessionKeyHash(hashStr) {
    const raw = String(hashStr || '').replace(/^#/, '');
    const m = raw.match(/(?:^|&)ttw_sk=([A-Za-z0-9\-_]+)/);
    if (!m) return null;
    try {
      let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const jsonStr = (typeof atob === 'function')
        ? new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
        : Buffer.from(b64, 'base64').toString('utf8');
      const obj = JSON.parse(jsonStr);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch { return null; }
  }

  // ---------- Browser UI ----------
  let _qrPages = [], _qrPageIdx = 0, _qrExpireTimer = 0;
  const QR_SESSION_TTL_MS = 10 * 60 * 1000;
  const QR_SESSION_DISPLAY_SEC = 60;
  const QR_SESSION_KEY_MAP = [
    ['g', 'apiKey', 'ttw_api_key_session'],
    ['q', 'groqKey', 'ttw_groq_key_session'],
    ['d', 'deepgramKey', 'ttw_deepgram_key_session'],
    ['o', 'openaiKey', 'ttw_openai_key_session'],
    ['c', 'claudeKey', 'ttw_claude_key_session'],
    ['r', 'openrouterKey', 'ttw_openrouter_key_session'],
    ['s', 'deepseekKey', 'ttw_deepseek_key_session'],
  ];
  function _clearQrExpireTimer() {
    if (_qrExpireTimer) { clearInterval(_qrExpireTimer); _qrExpireTimer = 0; }
  }
  function _ensureQrModal() {
    let m = document.getElementById('ttwQrModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'ttwQrModal';
    m.className = 'modal-backdrop';
    m.innerHTML = `
      <div class="modal-card" style="max-width:380px;text-align:center;">
        <div class="ttw-modal-hdr">
          <h3 id="ttwQrTitle">手機掃碼帶走</h3>
          <button type="button" class="chip-x ttw-modal-close" id="ttwQrClose" aria-label="關閉">×</button>
        </div>
        <p class="hint" id="ttwQrHint" style="margin:0 0 12px;">純離線本機產生 QR Code，不經任何伺服器。用手機相機一掃即可複製。</p>
        <div class="ttw-qr-canvas-box"><canvas id="ttwQrCanvas"></canvas></div>
        <div id="ttwQrPager" class="row" style="justify-content:center;margin:10px 0 6px;display:none;">
          <button type="button" class="btn btn-sm btn-outline" id="ttwQrPrev">上一頁</button>
          <span id="ttwQrPageLbl" class="hint" style="margin:0;min-width:60px;">1 / 1</span>
          <button type="button" class="btn btn-sm btn-outline" id="ttwQrNext">下一頁</button>
        </div>
        <div id="ttwQrPreview" class="hint" style="max-height:56px;overflow:hidden;word-break:break-all;margin-bottom:10px;"></div>
        <button type="button" class="btn btn-sm btn-primary" style="width:100%;" id="ttwQrDone">完成</button>
      </div>`;
    document.body.appendChild(m);
    const close = () => { _clearQrExpireTimer(); m.classList.remove('show'); };
    m.onclick = (e) => { if (e.target === m) close(); };
    document.getElementById('ttwQrClose').onclick = close;
    document.getElementById('ttwQrDone').onclick = close;
    document.getElementById('ttwQrPrev').onclick = () => { if (_qrPageIdx > 0) { _qrPageIdx--; _renderQrPage(); } };
    document.getElementById('ttwQrNext').onclick = () => { if (_qrPageIdx < _qrPages.length - 1) { _qrPageIdx++; _renderQrPage(); } };
    return m;
  }
  function _renderQrPage() {
    const cvs = document.getElementById('ttwQrCanvas');
    const pager = document.getElementById('ttwQrPager');
    const lbl = document.getElementById('ttwQrPageLbl');
    const prev = document.getElementById('ttwQrPreview');
    const txt = _qrPages[_qrPageIdx] || '';
    if (cvs && txt) drawQrToCanvas(cvs, txt, 264);
    if (pager) pager.style.display = _qrPages.length > 1 ? 'flex' : 'none';
    if (lbl) lbl.textContent = `${_qrPageIdx + 1} / ${_qrPages.length}`;
    if (prev) prev.textContent = txt.length > 90 ? `${txt.slice(0, 90)}…` : txt;
  }

  function openQrShareModal(text, title, hint, opts = {}) {
    const clean = String(text || '').trim();
    if (!clean) { if (typeof showToast === 'function') showToast('目前沒有可產生 QR Code 的文字', 'warn'); return; }
    _clearQrExpireTimer();
    _ensureQrModal();
    document.getElementById('ttwQrTitle').textContent = title || '手機掃碼帶走';
    const baseHint = hint || '純離線本機產生，零網路傳輸。手機相機掃描即可直接複製或開啟。';
    const hintEl = document.getElementById('ttwQrHint');
    if (hintEl) hintEl.textContent = baseHint;
    _qrPages = splitTextForQr(clean, 460);
    _qrPageIdx = 0;
    _renderQrPage();
    const modal = document.getElementById('ttwQrModal');
    modal.classList.add('show');
    if (opts.autoCloseSec > 0) {
      let rem = Math.round(opts.autoCloseSec);
      const tick = () => {
        if (hintEl) hintEl.textContent = `${baseHint}（防窺保護：${rem} 秒後自動關閉）`;
      };
      tick();
      _qrExpireTimer = setInterval(() => {
        rem--;
        if (rem <= 0) { _clearQrExpireTimer(); modal.classList.remove('show'); }
        else tick();
      }, 1000);
    }
  }

  function buildSessionKeyPayload(stObj, nowMs = Date.now()) {
    const st = stObj || {};
    const payload = {};
    for (const [shortK, stateField] of QR_SESSION_KEY_MAP) {
      const val = String(st[stateField] || '').trim();
      if (val) payload[shortK] = val;
    }
    if (!Object.keys(payload).length) return null;
    if (st.aiEngine) payload.e = String(st.aiEngine).trim();
    payload.exp = Number(nowMs) + QR_SESSION_TTL_MS;
    return payload;
  }

  function openQrSessionKeyModal() {
    const st = typeof state !== 'undefined' ? state : {};
    const payload = buildSessionKeyPayload(st);
    if (!payload) {
      if (typeof showToast === 'function') showToast('請先填入至少一組 API Key', 'warn');
      return;
    }
    const base = location.origin + location.pathname;
    const url = `${base}#${encodeSessionKeyHash(payload)}`;
    openQrShareModal(
      url,
      '一次性金鑰 QR',
      '10 分鐘內掃描有效，將以公用電腦記憶體模式載入並立即抹除網址列痕跡。',
      { autoCloseSec: QR_SESSION_DISPLAY_SEC }
    );
  }

  function consumeSessionHashOnBoot(nowMs = Date.now()) {
    if (typeof location === 'undefined' || !location.hash) return false;
    const decoded = decodeSessionKeyHash(location.hash);
    if (!decoded) return false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
    if (decoded.exp && Number(nowMs) > Number(decoded.exp)) {
      if (typeof window !== 'undefined') window._qrExpiredOnBoot = true;
      return false;
    }
    sessionStorage.setItem('ttw_public_pc', '1');
    for (const [shortK, , sessKey] of QR_SESSION_KEY_MAP) {
      if (decoded[shortK]) sessionStorage.setItem(sessKey, String(decoded[shortK]).trim());
    }
    if (decoded.e && typeof localStorage !== 'undefined') {
      try { localStorage.setItem('ttw_ai_engine', String(decoded.e).trim()); } catch {}
    }
    return true;
  }

  return {
    QR_SESSION_TTL_MS,
    createQrMatrix,
    splitTextForQr,
    drawQrToCanvas,
    encodeSessionKeyHash,
    decodeSessionKeyHash,
    buildSessionKeyPayload,
    openQrShareModal,
    openQrSessionKeyModal,
    consumeSessionHashOnBoot,
  };
});
