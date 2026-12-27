// Typeless TW Web v3.2.0 — Modular Modal Templates (keeps app.html lean & maintainable)
(function (root) {
  'use strict';

  const MODAL_MARKUP = `
  <div id="onboardModal" class="modal-backdrop">
    <div class="modal-card">
      <div style="font-size:12px;font-weight:700;color:var(--primary);margin-bottom:4px;">Typeless TW 快速設定</div>
      <h3>1. 貼上免費 Google Gemini 金鑰</h3>
      <p class="hint" style="margin-bottom:10px;">填寫 Google AI Studio 免費金鑰即可啟用中英雙語語音輸入與 <span data-lang-count>25</span> 語系翻譯（僅存瀏覽器本機，零中繼伺服器）。</p>
      <input id="onboardKeyInput" type="password" placeholder="貼上 Gemini API Key（AIza...）" style="margin-bottom:8px;" />
      <div class="row" style="margin-bottom:12px;"><a class="btn btn-sm btn-outline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">前往取得免費金鑰</a></div>
      <div style="background:var(--sub-bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:12.5px;margin-bottom:12px;">
        <strong>2. 開始說話：</strong>按「開始語音輸入」或 <span class="kbd">Alt</span>+<span class="kbd">Space</span>，亦可點上方「置頂懸浮窗」在 Word／HIS 旁隨開隨講。
      </div>
      <div class="row" style="justify-content:flex-end;margin-bottom:0;">
        <button type="button" class="btn btn-sm btn-outline" onclick="closeWebOnboarding(false)">略過</button>
        <button type="button" class="btn btn-sm btn-primary" onclick="closeWebOnboarding(true)">儲存並開始使用</button>
      </div>
    </div>
  </div>
  <div id="rewriteModal" class="modal-backdrop" onclick="if(event.target===this)closeRewriteModal()">
    <div class="modal-card" style="max-width:560px;"><div class="ttw-modal-hdr"><h3>AI 再潤飾／自訂翻譯</h3><button type="button" class="chip-x" onclick="closeRewriteModal()">×</button></div>
      <textarea id="rwOrigText" style="min-height:76px;margin-bottom:10px;"></textarea>
      <div class="row"><select id="rwActionSelect" style="flex:1;" onchange="syncRewriteLangRow()"><option value="translate">翻譯成指定語言</option><option value="formal">更正式禮貌</option><option value="casual">更親切自然</option><option value="bullets">重點條列</option><option value="concise">精簡濃縮</option></select><button type="button" id="btnRwRun" class="btn btn-primary" onclick="runHistoryRewrite()">開始 AI 改寫</button></div>
      <div id="rwLangRow" class="row"><select id="rwLangSelect" style="flex:1;"></select><input type="text" id="rwCustomLangInput" style="flex:1;" placeholder="或輸入任意語言" /></div>
      <div id="rwStatus" class="hint" style="margin-bottom:6px;"></div>
      <textarea id="rwResultText" style="min-height:110px;margin-bottom:10px;"></textarea>
      <div class="row" style="justify-content:flex-end;margin:0;"><button type="button" class="btn btn-sm btn-outline" onclick="closeRewriteModal()">關閉</button><button type="button" class="btn btn-sm btn-primary" onclick="copyEl('rwResultText', this)">複製結果</button></div>
    </div>
  </div>
  <div id="shadowModal" class="modal-backdrop" onclick="if(event.target===this)closeShadowCoach()">
    <div class="modal-card" style="max-width:540px;"><div class="ttw-modal-hdr"><h3>跟讀練習</h3><button type="button" class="chip-x" onclick="closeShadowCoach()">×</button></div>
      <div id="shadowTargetText" style="padding:12px;border-radius:12px;background:var(--sub-bg);border:1px solid var(--border);font-weight:600;margin-bottom:10px;"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
        <button type="button" class="btn btn-sm btn-outline" onclick="playShadowRef(1.0)">1.0x 標準</button>
        <button type="button" class="btn btn-sm btn-outline" onclick="playShadowRef(0.75)">0.75x 慢速</button>
        <button type="button" id="btnShadowMine" class="btn btn-sm btn-outline" onclick="playShadowMine()" disabled>我的錄音</button>
      </div>
      <button type="button" id="btnShadowRec" class="btn btn-primary" style="width:100%;margin-bottom:8px;" onclick="toggleShadowRecord()">開始跟讀錄音</button>
      <div id="shadowStatus" class="hint" style="margin-bottom:6px;"></div>
      <div id="shadowResult" style="max-height:220px;overflow-y:auto;padding:12px;border-radius:12px;background:var(--sub-bg);border:1px solid var(--border);font-size:13.5px;"></div>
    </div>
  </div>
  <div id="spotlightModal" class="modal-backdrop" onclick="if(event.target===this)closeSpotlightSearch()">
    <div class="modal-card spotlight-card">
      <input id="spotlightInput" type="text" placeholder="搜尋歷史紀錄、常用片語或詞庫（Enter 複製、Esc 關閉）..." oninput="renderSpotlightResults()" onkeydown="onSpotlightKeydown(event)" />
      <div id="spotlightList" class="spotlight-list"></div>
    </div>
  </div>
  <div id="batchVocabModal" class="modal-backdrop" onclick="if(event.target===this)closeBatchVocabModal()">
    <div class="modal-card"><div class="ttw-modal-hdr"><h3>批次貼上詞彙</h3><button type="button" class="chip-x" onclick="closeBatchVocabModal()">×</button></div>
      <input id="batchVocabCat" type="text" placeholder="統一分類（選填）" style="margin-bottom:8px;" />
      <textarea id="batchVocabText" style="min-height:130px;margin-bottom:10px;" placeholder="每行一筆：正確詞=別名1,別名2"></textarea>
      <div class="row" style="justify-content:flex-end;margin:0;"><button type="button" class="btn btn-sm btn-outline" onclick="closeBatchVocabModal()">取消</button><button type="button" class="btn btn-sm btn-primary" onclick="applyBatchVocab()">批次加入</button></div>
    </div>
  </div>
  <div id="batchGlossaryModal" class="modal-backdrop" onclick="if(event.target===this)closeBatchGlossaryModal()">
    <div class="modal-card"><div class="ttw-modal-hdr"><h3>批次貼上自訂翻譯</h3><button type="button" class="chip-x" onclick="closeBatchGlossaryModal()">×</button></div>
      <select id="batchGlossaryLang" style="margin-bottom:8px;" aria-label="預設目標語言"></select>
      <textarea id="batchGlossaryText" style="min-height:130px;margin-bottom:10px;" placeholder="每行一筆，支援「＝」「=」「→」「|」或 Tab，例如：* 蛋餅＝dan bing"></textarea>
      <div class="row" style="justify-content:flex-end;margin:0;"><button type="button" class="btn btn-sm btn-outline" onclick="closeBatchGlossaryModal()">取消</button><button type="button" class="btn btn-sm btn-primary" onclick="applyBatchGlossary()">批次加入</button></div>
    </div>
  </div>
  <div id="aiVocabModal" class="modal-backdrop" onclick="if(event.target===this)closeAiVocabModal()">
    <div class="modal-card"><div class="ttw-modal-hdr"><h3>AI 智慧推薦詞彙</h3><button type="button" class="chip-x" onclick="closeAiVocabModal()">×</button></div>
      <div id="aiVocabStatus" class="hint" style="margin-bottom:8px;"></div>
      <div id="aiVocabList" style="max-height:260px;overflow-y:auto;margin-bottom:10px;"></div>
      <div class="row" style="justify-content:flex-end;margin:0;"><button type="button" class="btn btn-sm btn-outline" onclick="closeAiVocabModal()">關閉</button><button type="button" class="btn btn-sm btn-primary" onclick="acceptAiVocabSelected()">加入所選</button></div>
    </div>
  </div>
  <div id="healthModal" class="modal-backdrop" onclick="if(event.target===this)closeHealthModal()">
    <div class="modal-card" style="max-width:560px;"><div class="ttw-modal-hdr"><h3>系統健檢與常青狀態</h3><button type="button" class="chip-x" onclick="closeHealthModal()">×</button></div>
      <div id="healthList" style="margin-bottom:12px;max-height:58vh;overflow-y:auto;"></div>
      <div class="row" style="justify-content:space-between;margin:0;">
        <button type="button" class="btn btn-sm btn-outline" onclick="refreshEvergreenFromHealthCheck()">立即檢查常青目錄更新</button>
        <button type="button" class="btn btn-sm btn-primary" onclick="closeHealthModal()">完成</button>
      </div>
    </div>
  </div>`;

  function mountWebModals() {
    if (typeof document === 'undefined' || !document.body) return false;
    if (document.getElementById('onboardModal')) return true;
    const host = document.createElement('div');
    host.id = 'ttwModalsHost';
    host.innerHTML = MODAL_MARKUP;
    document.body.appendChild(host);
    return true;
  }

  if (typeof root !== 'undefined' && root) root.mountWebModals = mountWebModals;
  if (typeof module !== 'undefined' && module.exports) module.exports = { MODAL_MARKUP, mountWebModals };
  mountWebModals();
})(typeof window !== 'undefined' ? window : globalThis);
