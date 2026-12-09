// TypelessTW Web App — Google Drive AppData Sync, AES-GCM & Cross-Device Relay
// ---------- Google Drive AppData Sync & Cross-Device Relay ----------
let tokenClient = null;
function onHeaderGoogleClick() {
  if (!state.googleToken) { googleSignIn(); }
  else { switchTab('sync', document.getElementById('tabBtnSync')); }
}
function googleSignIn() {
  const rawId = (document.getElementById('googleClientIdInput').value || '').trim();
  state.googleClientId = (!rawId || rawId === OLD_DESKTOP_CLIENT_ID) ? DEFAULT_GOOGLE_CLIENT_ID : rawId;
  saveState();
  if (!window.google?.accounts?.oauth2) {
    document.getElementById('googleStatus').className = 'status err';
    document.getElementById('googleStatus').textContent = 'Google 登入元件尚在載入中，請稍後 2 秒再試。';
    return;
  }
  try {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: state.googleClientId,
      scope: GOOGLE_SCOPES,
      callback: async (resp) => {
        if (resp.error) {
          document.getElementById('googleStatus').className = 'status err';
          document.getElementById('googleStatus').textContent = `Google 登入失敗（${resp.error}）。若為 origin_mismatch，請展開下方設定填入「網頁應用程式」OAuth Client ID。`;
          return;
        }
        state.googleToken = resp.access_token;
        try {
          const ui = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${state.googleToken}` } }).then(r => r.json());
          state.googleEmail = ui.email || '已登入 Google';
        } catch { state.googleEmail = '已登入 Google'; }
        updateGoogleUi();
        showToast(`✅ 已登入 ${state.googleEmail}`);
        syncWithGoogleDrive();
      }
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  } catch (err) {
    document.getElementById('googleStatus').className = 'status err';
    document.getElementById('googleStatus').textContent = '無法啟動 Google 登入：' + err.message;
  }
}
function googleSignOut() {
  state.googleToken = ''; state.googleEmail = '';
  updateGoogleUi(); showToast('已登出 Google 帳號');
}
function updateGoogleUi() {
  const ok = !!state.googleToken;
  document.getElementById('hdrGoogleBtn').textContent = ok ? state.googleEmail : 'Google 同步';
  document.getElementById('btnGoogleLogin').style.display = ok ? 'none' : 'inline-flex';
  document.getElementById('btnGoogleSync').style.display = ok ? 'inline-flex' : 'none';
  document.getElementById('btnPollRelay').style.display = ok ? 'inline-flex' : 'none';
  document.getElementById('btnGoogleLogout').style.display = ok ? 'inline-flex' : 'none';
  if (ok) {
    document.getElementById('googleStatus').className = 'status ok';
    document.getElementById('googleStatus').textContent = `已連線 Google 帳號：${state.googleEmail}（雲端同步與送到電腦貼上已就緒）`;
  }
  if (typeof updateCloudSummaryCounts === 'function') updateCloudSummaryCounts();
}

async function driveFindFile(filename) {
  const q = encodeURIComponent(`name='${filename}' and 'appDataFolder' in parents and trashed=false`);
  const res = await fetch(`${DRIVE_FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`, {
    headers: { Authorization: `Bearer ${state.googleToken}` }
  });
  if (!res.ok) throw new Error(`Drive 查詢失敗 HTTP ${res.status}`);
  const data = await res.json();
  return data.files?.[0]?.id || null;
}
async function driveReadJson(fileId) {
  const res = await fetch(`${DRIVE_FILES_URL}/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${state.googleToken}` }
  });
  if (!res.ok) throw new Error(`Drive 讀取失敗 HTTP ${res.status}`);
  return await res.json();
}
async function driveUploadJson(filename, obj, fileId = null) {
  const boundary = '-------typeless_tw_' + Date.now();
  const meta = fileId ? { name: filename } : { name: filename, parents: ['appDataFolder'] };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(obj)}\r\n--${boundary}--`;
  const url = fileId ? `${DRIVE_UPLOAD_URL}/${fileId}?uploadType=multipart` : `${DRIVE_UPLOAD_URL}?uploadType=multipart`;
  const res = await fetch(url, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${state.googleToken}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  if (!res.ok) throw new Error(`Drive 上傳失敗 HTTP ${res.status}`);
}

async function syncWithGoogleDrive() {
  if (!state.googleToken) return showToast('請先登入 Google 帳號');
  const st = document.getElementById('googleStatus');
  st.className = 'status'; st.textContent = '🔄 正在與 Google Drive 雙向合併詞庫、片語與設定...';
  try {
    const fid = await driveFindFile(SYNC_MAIN_FILENAME);
    let remote = fid ? await driveReadJson(fid) : {};
    // Merge vocab safely (union by lowercase term)
    const vMap = new Map();
    for (const v of [...(remote.vocab || []), ...state.vocab]) {
      const k = (v.term || '').trim().toLowerCase();
      if (!k) continue;
      if (!vMap.has(k) || (v.updated_at || 0) >= (vMap.get(k).updated_at || 0)) vMap.set(k, v);
    }
    state.vocab = Array.from(vMap.values());
    // Merge snippets safely
    const sMap = new Map();
    for (const s of [...(remote.snippets || []), ...state.snippets]) {
      const k = (s.trigger || '').trim().toLowerCase();
      if (!k) continue;
      if (!sMap.has(k) || (s.updated_at || 0) >= (sMap.get(k).updated_at || 0)) sMap.set(k, s);
    }
    state.snippets = Array.from(sMap.values());
    // Adopt API keys from cloud if local is empty
    const rKey = remote.shared_settings?.providers?.gemini?.api_key || '';
    if (!state.apiKey && rKey) state.apiKey = rKey;
    const localTs = Number(state.settingsUpdatedAt || 0);
    const remoteTs = Number(remote.settings_updated_at || remote.updated_at || 0);
    const localIsNewer = localTs > remoteTs && localTs > 0;
    const remoteHasKeys = Boolean(remote.shared_settings?.sync_api_keys_enabled);
    const remoteIsNewer = !localIsNewer && remoteTs > localTs && remoteTs > 0;

    const rGem = remote.shared_settings?.providers?.gemini?.api_key || '';
    const rGroq = remote.shared_settings?.custom_stt_api_key || '';
    const rDg = remote.shared_settings?.deepgram_api_key || '';
    if (!localIsNewer) {
      if (remoteIsNewer && remoteHasKeys) {
        state.apiKey = rGem;
        state.groqKey = rGroq;
        state.deepgramKey = rDg;
      } else {
        if (!state.apiKey && rGem) state.apiKey = rGem;
        if (!state.groqKey && rGroq) state.groqKey = rGroq;
        if (!state.deepgramKey && rDg) state.deepgramKey = rDg;
      }
    }
    if (!state.customInst && remote.shared_settings?.custom_instruction) state.customInst = remote.shared_settings.custom_instruction;

    const mergedShared = { ...(remote.shared_settings || {}), sync_api_keys_enabled: true };
    mergedShared.custom_stt_api_key = localIsNewer ? (state.groqKey || '') : (state.groqKey || rGroq || '');
    mergedShared.deepgram_api_key = localIsNewer ? (state.deepgramKey || '') : (state.deepgramKey || rDg || '');
    mergedShared.providers = {
      ...(mergedShared.providers || {}),
      gemini: {
        ...(mergedShared.providers?.gemini || {}),
        api_key: localIsNewer ? (state.apiKey || '') : (state.apiKey || rGem || ''),
        model: state.model
      }
    };

    // Merge history safely with source-level deduplication by normalized output_text
    const histMap = new Map();
    const combinedHist = [...(state.history || []), ...(Array.isArray(remote.history) ? remote.history : [])];
    for (const h of combinedHist) {
      const norm = (h && h.output_text ? String(h.output_text) : '').trim().replace(/\s+/g, ' ');
      if (!norm) continue;
      const prev = histMap.get(norm);
      const hTs = String(h.timestamp || h.created_at || '');
      if (!prev) {
        histMap.set(norm, { ...h });
      } else {
        const prevTs = String(prev.timestamp || prev.created_at || '');
        histMap.set(norm, {
          ...prev,
          timestamp: hTs > prevTs ? (h.timestamp || prev.timestamp) : prev.timestamp,
          created_at: hTs > prevTs ? (h.created_at || prev.created_at) : prev.created_at,
          starred: Boolean(prev.starred || h.starred),
          model: prev.model || h.model || '',
          duration_sec: prev.duration_sec > 0 ? prev.duration_sec : (h.duration_sec || 0)
        });
      }
    }
    state.history = Array.from(histMap.values())
      .sort((a, b) => String(b.timestamp || b.created_at || '').localeCompare(String(a.timestamp || a.created_at || '')))
      .slice(0, 200);

    const syncLimRaw = Number(localStorage.getItem('ttw_sync_hist_limit') || '100');
    const syncLim = syncLimRaw === 0 ? 500 : Math.max(20, Math.min(500, syncLimRaw || 100));
    if (typeof window.createLocalSnapshot === 'function') {
      try { window.createLocalSnapshot('雲端同步前自動備份'); } catch {}
    }

    // Merge medical favorites safely
    const localMedFavs = typeof window.getWebMedFavorites === 'function' ? window.getWebMedFavorites() : [];
    const remoteMedFavs = Array.isArray(remote.medical_favorites) ? remote.medical_favorites : [];
    const favMap = new Map();
    for (const f of [...remoteMedFavs, ...localMedFavs]) {
      if (!f || !f.code) continue;
      favMap.set(`${f.type || 'icd'}:${f.code}`, f);
    }
    const mergedMedFavs = Array.from(favMap.values());
    if (typeof window.setWebMedFavorites === 'function') window.setWebMedFavorites(mergedMedFavs);

    // Merge med_code_history safely
    const localMedHist = (() => { try { return JSON.parse(localStorage.getItem('ttw_web_med_code_history') || '[]'); } catch { return []; } })();
    const remoteMedHist = Array.isArray(remote.med_code_history) ? remote.med_code_history : [];
    const medKeySet = new Set();
    const mergedMedHist = [];
    for (const m of [...localMedHist, ...remoteMedHist]) {
      const k = `${m?.timestamp || ''}|${m?.summary || ''}`;
      if (!medKeySet.has(k)) { medKeySet.add(k); mergedMedHist.push(m); }
    }

    const merged = {
      ...remote,
      schema_version: 1,
      settings_updated_at: Math.max(localTs, remoteTs, Date.now()),
      updated_at: Date.now(),
      updated_by_device: state.deviceId,
      shared_settings: { ...mergedShared, sync_history_limit: syncLimRaw },
      vocab: state.vocab,
      snippets: state.snippets,
      history: state.history.slice(0, syncLim),
      medical_favorites: mergedMedFavs,
      med_code_history: mergedMedHist.slice(0, 50)
    };
    await driveUploadJson(SYNC_MAIN_FILENAME, merged, fid);
    if (typeof window.setWebMedCodeHistory === 'function') {
      window.setWebMedCodeHistory(mergedMedHist.slice(0, 50));
    }
    saveState(); syncUiFromState(); renderVocabAndSnippets(); renderHistory();
    const medCnt = mergedMedHist.length;
    st.className = 'status ok';
    st.textContent = `雲端同步完成：詞庫 ${state.vocab.length} 筆、片語 ${state.snippets.length} 筆、紀錄 ${Math.min(state.history.length, syncLim)} 筆${medCnt ? `、醫療編碼 ${medCnt} 診` : ''}已對齊。`;
    showToast('Google Drive 雙向同步完成');
  } catch (err) {
    st.className = 'status err'; st.textContent = '❌ 同步失敗：' + err.message;
  }
}

function _loadSeenRelayIds() {
  try { return JSON.parse(localStorage.getItem('ttw_seen_relay_ids') || '[]'); } catch { return []; }
}
function _markRelaySeen(id, txt) {
  if (!id) return;
  const list = _loadSeenRelayIds().filter(x => x !== id);
  list.unshift(id);
  localStorage.setItem('ttw_seen_relay_ids', JSON.stringify(list.slice(0, 40)));
  if (txt) {
    localStorage.setItem('ttw_last_recv_relay_txt', txt);
    localStorage.setItem('ttw_last_recv_relay_ts', String(Date.now()));
  }
}
async function sendRelayFromEl(elId) {
  const txt = (document.getElementById(elId).value || '').trim();
  if (!txt) return showToast('目前沒有可傳送的文字');
  if (!state.googleToken) {
    showToast('請先至「☁️ 紀錄／同步／設定」登入 Google 帳號');
    switchTab('sync', document.getElementById('tabBtnSync'));
    return;
  }
  const now = Date.now();
  const lastSentTxt = localStorage.getItem('ttw_last_sent_relay_txt') || '';
  const lastSentTs = Number(localStorage.getItem('ttw_last_sent_relay_ts') || '0');
  if (txt === lastSentTxt && (now - lastSentTs) < 10000) {
    return showToast('📡 剛剛已傳送過相同文字，已略過重複推送');
  }
  try {
    const rid = Math.random().toString(16).slice(2) + now.toString(16);
    const fid = await driveFindFile(SYNC_RELAY_FILENAME);
    await driveUploadJson(SYNC_RELAY_FILENAME, {
      id: rid,
      text: txt,
      from_device: state.deviceId,
      created_at: now
    }, fid);
    localStorage.setItem('ttw_last_sent_relay_txt', txt);
    localStorage.setItem('ttw_last_sent_relay_ts', String(now));
    _markRelaySeen(rid);
    showToast('📡 已推送至電腦版！電腦將在幾秒內自動貼上');
  } catch (err) { showToast('❌ 傳送失敗：' + err.message); }
}

async function pollRelayFromDrive() {
  if (!state.googleToken) return showToast('請先登入 Google 帳號');
  try {
    const fid = await driveFindFile(SYNC_RELAY_FILENAME);
    if (!fid) return showToast('目前沒有其他裝置傳來的文字');
    const data = await driveReadJson(fid);
    const rid = (data?.id || '').trim();
    const txt = (data?.text || '').trim();
    if (!rid || !txt) return showToast('目前沒有新文字');
    if (data.from_device && data.from_device === state.deviceId) return showToast('目前沒有其他裝置的新文字');
    const seen = _loadSeenRelayIds();
    if (seen.includes(rid)) return showToast('目前沒有尚未接收的新文字');
    const lastTxt = localStorage.getItem('ttw_last_recv_relay_txt') || '';
    const lastTs = Number(localStorage.getItem('ttw_last_recv_relay_ts') || '0');
    if (txt === lastTxt && (Date.now() - lastTs) < 30000) {
      _markRelaySeen(rid);
      return showToast('目前沒有尚未接收的新文字');
    }
    _markRelaySeen(rid, txt);
    document.getElementById('voiceOutput').value = txt;
    switchTab('voice', document.querySelector('.tab-btn'));
    showToast(`📥 已接收來自 ${data.from_device || '另一裝置'} 的文字`);
  } catch (err) { showToast('❌ 接收失敗：' + err.message); }
}

