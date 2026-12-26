# Typeless TW Site — 官方網站、跨平台 Web PWA 與常青簽章雲端

> **線上入口**：https://blue130icelog.github.io/typeless-tw-site/  
> **跨平台免安裝 Web 工作台**：https://blue130icelog.github.io/typeless-tw-site/app.html

本倉庫承載 **Typeless TW** 生態系的三大核心服務：
1. **官方網站與安全下載中心**（`index.html`、`downloads.html`、`version.json`）：提供 Windows 安裝版／免安裝單一執行檔與 Android APK 最新版本下載、SHA-256 校驗碼與白話更新動態。
2. **免安裝跨平台 Web PWA 工作台**（`app.html`、`sw.js`）：支援 macOS、iPadOS、Linux 與 Chromebook 瀏覽器直接使用多供應商 AI 語音轉寫、25 語系雙向口譯、AI 語音跟讀懸浮提詞器、SRT 字幕工作台、醫療臨床編碼（含本機台灣個資脫敏）與 Google Drive 加密同步。
3. **零信任 Ed25519 簽章常青型錄（Evergreen Cloud Catalogs）**（`data/*_catalog.json` ＋ `scripts/evergreen_autopilot.py`）：在不收集任何使用者資料的前提下，透過靜態簽章 JSON 為全球已安裝的 Windows、Android 與 Web 客戶端提供雲端新模型接替、離線模型鏡像切換、健保編碼更新與影視字型／去背模型／圖庫健康路由。

---

## 本機開發與驗證指令

```powershell
# 1. 驗證 Web PWA 單檔行數上限 (< 750 行)、零原生彈窗、VM 啟動與 29 項 Node 測試
python verify_web_app.py

# 2. 驗證線上 GitHub Release 資產、SHA-256 與版本元資料一致性
python verify_release.py --online
```
