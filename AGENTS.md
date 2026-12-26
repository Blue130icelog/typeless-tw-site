# AGENTS.md — Typeless TW Site（官網、跨平台 Web PWA 與常青簽章雲端）

> **最高優先規則（節省 Token、零過時架構與對外白話憲法）：**
> 1. **禁止遞迴掃描**：禁止列舉 `.git/`、`__pycache__/` 或外部快取目錄。優先依下方入口地圖精準讀檔，跨端深度規範按需查閱 `../typeless-tw/docs/MAINTENANCE_RUNBOOK.md` 與 `../typeless-tw/docs/ARCHITECTURE_INDEX.md`，回覆請使用**繁體中文**。
> 2. **終端環境**：本機為 **Windows PowerShell 5.1**（禁用 `&&` / `||`，改用 `;` 與 `$LASTEXITCODE`）。
> 3. **Web PWA 模組化與 UI 一致性規範**：
>    - 所有前端 `.js` 模組嚴格維持單檔 **`< 750` 行**（由 `verify_web_app.py` 自動把關）。
>    - **嚴禁使用瀏覽器原生 `alert()`、`confirm()`、`prompt()`**；所有確認框、輸入框與通知一律使用 `web-modal-toast.js` 客製深淺色主題元件，維持高對比可讀性與正式簡潔書面語。
>    - `shared-spec-data.js` 為自動生成檔，嚴禁手改；修改共用規格請至 `../typeless-tw/shared_spec/` 並執行 `sync_shared_spec.py`。
> 4. **對外白話寫法（`#COPY-01`）**：
>    - 官網首頁（`index.html`、`landing.js`）、下載中心（`downloads.html`、`downloads.js`）、最新動態（`version.json`、`data/changelog_archive.json`）與 Web PWA 一般使用者介面，一律採「使用情境 → 一個動作 → 具體結果」白話寫法。
>    - 首屏與更新說明嚴禁直接出現工程縮寫（如 `DPAPI`、`Keystore`、`Ed25519`、`SHA-256`、`GGUF`、`NPU`、`VAD`、`ONNX`、`json3`、模型代號與毫秒參數）；技術校驗資訊只放在「技術規格」折疊區與下載中心校驗區。更新說明第一句須能單獨看懂且限約 **48 字**。
> 5. **常青簽章型錄與零信任安全（`#EVG-01`、`ADR-02`）**：
>    - `data/*.json` 五大常青型錄一律附帶 RFC 8032 Ed25519 簽章；`data/media_production_catalog.json` 必須同時保留 `signature_ed25519`（v1 向下相容舊客戶端）與 `signature_v2_ed25519`（v2 全量欄位保護），嚴禁單獨改動 JSON 內容卻未重簽（否則客戶端驗簽會視為竄改並拒絕套用）。
>    - 嚴禁將任何 API Key 拼入 URL Query String（如 `?key=`），所有供應商請求一律透過 Header 傳遞金鑰，且使用者金鑰僅以 Web Crypto / 本機儲存於瀏覽器端，絕不上傳至本站伺服器。

## 專案概況與模組地圖
- **網站網址**：https://blue130icelog.github.io/typeless-tw-site/
- **姐妹專案**：Windows `../typeless-tw` ｜ Android `../typeless-tw-android`
- **官網與發佈元資料**：`index.html`、`landing.css`、`landing.js`、`downloads.html`、`downloads.js`、`privacy.html`、`privacy.js`、`version.json`、`data/changelog_archive.json`
- **跨平台 Web PWA 工作台**：`app.html`、`app.css`、`manifest.webmanifest`、`sw.js`、`app-core.js`、`voice-engine.js`、`web-ai-providers.js`、`web-provider-ui.js`、`web-model-catalog.js`、`web-evergreen-runtime.js`、`web-teleprompter.js`、`web-teleprompter-aligner.js`、`web-teleprompter-voice.js`、`srt-engine.js`、`pack-studio.html`、`cloud-sync.js`、`web-med-catalog.js`、`web-pii-redactor.js`、`spoken-formatter.js`、`web-modal-toast.js`、`shared-spec-data.js`
- **五大常青簽章型錄與自動巡檢機器人**：
  - `scripts/evergreen_autopilot.py`（GitHub Actions 每週／每日自動巡檢雲端模型、離線模型鏡像、健保醫療碼、端點健康度、字型／ONNX／圖庫／公版音訊與 TTS 路由並自動重簽）
  - `data/models_catalog.json`、`data/offline_models_catalog.json`、`data/medical_coding_catalog.json`、`data/runtime_endpoints_catalog.json`、`data/media_production_catalog.json`

## 常用驗證指令
- **Web PWA 結構、行數上限、VM 啟動與 29 項 Node 單元測試**：`python verify_web_app.py`
- **線上發佈資產與型錄雙簽章完整性驗證**：`python verify_release.py --online`
