/* TTS TW Twin-Star Live Manifest Sync — Shared between index.html and downloads.html */
(function (root) {
  'use strict';

  const TTS_API_URL = 'https://api.github.com/repos/Blue130icelog/typeless-voice-releases/contents/version.json';
  const TTS_RAW_URL = 'https://raw.githubusercontent.com/Blue130icelog/typeless-voice-releases/main/version.json';

  function normalizeSha256(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    return /^[0-9a-f]{64}$/.test(clean) ? clean : '';
  }

  function renderNotesList(ul, ver, notes) {
    if (!ul || !notes) return;
    const lines = String(notes)
      .split(/\r?\n/)
      .map(function (s) { return s.replace(/^[•・\-\s]+/, '').trim(); })
      .filter(Boolean);
    if (!lines.length) return;
    ul.innerHTML = '';
    lines.forEach(function (line, idx) {
      const li = document.createElement('li');
      if (idx === 0 && ver) {
        const st = document.createElement('strong');
        st.textContent = '最新更新（v' + ver + '）：';
        li.appendChild(st);
      }
      li.appendChild(document.createTextNode(line));
      ul.appendChild(li);
    });
  }

  function extractFirstNoteLine(notes) {
    const first = String(notes || '')
      .split(/\r?\n/)
      .map(function (s) { return s.replace(/^[•・\-\s]+/, '').trim(); })
      .filter(Boolean)[0] || '';
    return first.length > 76 ? first.slice(0, 75) + '…' : first;
  }

  function applyTtsManifest(doc, payload) {
    if (!doc || !payload || typeof payload !== 'object') return null;
    const w = payload.windows && typeof payload.windows === 'object' ? payload.windows : null;
    if (!w) return null;

    const ver = String(w.version || '').trim();
    const sha = normalizeSha256(w.installer_sha256);
    const directUrl = String(w.direct_installer_url || '').trim();
    const notes = String(w.notes || '').trim();
    const dateStr = payload.updated_at ? String(payload.updated_at).slice(0, 10) : '';

    // 1. Homepage (index.html) companion card
    const macUrl = ver ? ('https://github.com/Blue130icelog/typeless-voice-releases/releases/download/v' + ver + '/TTSTW_v' + ver + '_macOS_arm64.dmg') : '';
    const homeVer = doc.getElementById('ttsHomeVerBadge');
    if (homeVer && ver) homeVer.textContent = 'v' + ver;
    const homeDate = doc.getElementById('ttsHomeDate');
    if (homeDate && dateStr) homeDate.textContent = '最後發布：' + dateStr;
    const homeDlBtn = doc.getElementById('ttsHomeDlBtn');
    if (homeDlBtn && ver) homeDlBtn.textContent = '前往下載 TTS TW（v' + ver + '）';
    const homeDirectBtn = doc.getElementById('ttsHomeDirectBtn');
    if (homeDirectBtn && directUrl) homeDirectBtn.href = directUrl;
    const homeMacBtn = doc.getElementById('ttsHomeMacBtn');
    if (homeMacBtn && ver) {
      homeMacBtn.href = macUrl;
      homeMacBtn.textContent = '下載 macOS Apple Silicon（v' + ver + '）';
    }
    const homeNote = doc.getElementById('ttsHomeLatestNote');
    const summaryLine = extractFirstNoteLine(notes);
    if (homeNote && ver && summaryLine) {
      homeNote.textContent = '最新動態（v' + ver + '）：' + summaryLine;
    }

    // 2. Download center (downloads.html) #card-tts-tw
    const dlBadge = doc.getElementById('ttsBadge');
    if (dlBadge && ver) dlBadge.textContent = 'v' + ver;
    const dlDate = doc.getElementById('ttsUpdatedBadge');
    if (dlDate && dateStr) dlDate.textContent = '最後發布：' + dateStr;
    const dlBtn = doc.getElementById('ttsSetupBtn');
    if (dlBtn) {
      if (directUrl) dlBtn.href = directUrl;
      if (ver) dlBtn.textContent = '下載 TTS TW 安裝檔（v' + ver + '）';
    }
    const dlMacBtn = doc.getElementById('ttsMacBtn');
    if (dlMacBtn && ver) {
      dlMacBtn.href = macUrl;
      dlMacBtn.textContent = '下載 macOS Apple Silicon（v' + ver + '）';
    }
    const shaEl = doc.getElementById('ttsShaCode');
    if (shaEl && sha) shaEl.textContent = sha;
    const listEl = doc.getElementById('ttsLatestList');
    if (listEl && ver && notes) renderNotesList(listEl, ver, notes);

    // 2b. Optional Android APK download buttons (preserved independently of desktop releases)
    const a = payload.android && typeof payload.android === 'object' ? payload.android : null;
    if (a) {
      const aVer = String(a.version || '').trim();
      const aUrl = String(a.direct_apk_url || '').trim();
      const homeAndBtn = doc.getElementById('ttsHomeAndroidBtn');
      if (homeAndBtn) {
        if (aUrl) homeAndBtn.href = aUrl;
        if (aVer) homeAndBtn.textContent = '下載 Android 版 APK（v' + aVer + '）';
      }
      const dlAndBtn = doc.getElementById('ttsAndroidBtn');
      if (dlAndBtn) {
        if (aUrl) dlAndBtn.href = aUrl;
        if (aVer) dlAndBtn.textContent = '下載 Android 版 APK（v' + aVer + '）';
      }
    }

    // 3. Sync live SHA-256 into downloads.js browser-local verifier
    const summary = { version: ver, sha256: sha, direct_installer_url: directUrl, notes: notes, updated_at: dateStr };
    if (typeof window !== 'undefined') {
      window.__ttsTwLatest = summary;
      if (window.__ttwDownloadsApi && typeof window.__ttwDownloadsApi.setStateForTest === 'function') {
        const patch = {};
        if (ver) patch.ttsVer = ver;
        if (sha) patch.ttsSha = sha;
        window.__ttwDownloadsApi.setStateForTest(patch);
      }
    }
    return summary;
  }

  function fetchTtsManifest() {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(TTS_API_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github.raw+json' },
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (data) {
        if (data && data.windows) return data;
        return fetch(TTS_RAW_URL + '?t=' + Date.now(), { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; });
      });
  }

  function bindTtsUiEvents(doc) {
    if (!doc) return;
    const setupBtn = doc.getElementById('ttsSetupBtn');
    if (setupBtn) {
      setupBtn.addEventListener('click', function () {
        const assist = doc.getElementById('ttsPostDlAssist');
        if (assist) assist.classList.add('show');
      });
    }
    if (typeof location !== 'undefined' && location.hash === '#card-tts-tw') {
      const card = doc.getElementById('card-tts-tw');
      if (card) {
        card.classList.add('focused');
        if (typeof card.scrollIntoView === 'function') {
          setTimeout(function () { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
        }
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      bindTtsUiEvents(document);
      fetchTtsManifest().then(function (d) {
        if (d) applyTtsManifest(document, d);
      });
    });
  }

  const api = { applyTtsManifest: applyTtsManifest, normalizeSha256: normalizeSha256, extractFirstNoteLine: extractFirstNoteLine };
  if (typeof window !== 'undefined') window.__ttsTwSyncApi = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.__ttsTwSyncApi = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
