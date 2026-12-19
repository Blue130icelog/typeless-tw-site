"""Typeless TW 跨平台發布防呆檢查腳本。

每次推播官網前執行，自動核對：
1. version.json 的 Windows／Android 版號 === 兩大專案原始碼版號
2. version.json 下載網址包含正確版號且實際 HTTP 200 OK
3. downloads.html / index.html 靜態後備版號與 SHA-256 與 version.json 100% 一致
4. downloads.html Android 區塊絕不含 Windows Release 說明連結
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

SITE_DIR = Path(__file__).resolve().parent
WIN_INIT = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw\src\__init__.py")
WIN_ISS = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw\build\installer.iss")
WIN_README = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw\README.md")
AND_GRADLE = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw-android\app\build.gradle.kts")
AND_README = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw-android\README.md")


def check_http_200(url: str) -> int:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "TypelessTW-Verifier/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return int(resp.status)


def main() -> int:
    errors: list[str] = []
    vj = json.loads((SITE_DIR / "version.json").read_text(encoding="utf-8"))
    win_ver = vj["windows"]["version"]
    and_ver = vj["android"]["version"]
    win_sha = str(vj["windows"].get("installer_sha256", "")).strip()
    and_sha = str(vj["android"].get("apk_sha256", "")).strip()

    # 0. 強制檢查 SHA-256 必須為合法 64 碼小寫十六進位字串（配合雙端 Fail-Closed 更新器）
    if not re.fullmatch(r"[0-9a-f]{64}", win_sha):
        errors.append(f"version.json windows.installer_sha256 格式無效或遺漏: {win_sha!r}")
    if not re.fullmatch(r"[0-9a-f]{64}", and_sha):
        errors.append(f"version.json android.apk_sha256 格式無效或遺漏: {and_sha!r}")

    # 1. 核對原始碼版號
    if WIN_INIT.exists():
        m = re.search(r'__version__\s*=\s*"([^"]+)"', WIN_INIT.read_text(encoding="utf-8"))
        if not m or m.group(1) != win_ver:
            errors.append(f"Windows __init__.py ({m.group(1) if m else '?'}) != version.json ({win_ver})")
    if WIN_ISS.exists():
        m = re.search(r'#define\s+MyAppVersion\s+"([^"]+)"', WIN_ISS.read_text(encoding="utf-8"))
        if not m or m.group(1) != win_ver:
            errors.append(f"Windows installer.iss ({m.group(1) if m else '?'}) != version.json ({win_ver})")
    if AND_GRADLE.exists():
        m = re.search(r'versionName\s*=\s*"([^"]+)"', AND_GRADLE.read_text(encoding="utf-8"))
        if not m or m.group(1) != and_ver:
            errors.append(f"Android build.gradle.kts ({m.group(1) if m else '?'}) != version.json ({and_ver})")
    if WIN_README.exists():
        txt = WIN_README.read_text(encoding="utf-8")
        if f"v{win_ver}" not in txt or f"v{and_ver}" not in txt:
            errors.append(f"Windows README.md 未同步包含 v{win_ver} 與 v{and_ver}")
    if AND_README.exists():
        txt = AND_README.read_text(encoding="utf-8")
        if f"v{win_ver}" not in txt or f"v{and_ver}" not in txt:
            errors.append(f"Android README.md 未同步包含 v{win_ver} 與 v{and_ver}")

    # 1b. 核對 language_count 與網頁版 LANGUAGES 清單一致
    lang_cnt = vj.get("language_count")
    app_html = (SITE_DIR / "app.html").read_text(encoding="utf-8")
    m_langs = re.search(r"const\s+LANGUAGES\s*=\s*\[(.*?)\];", app_html, re.S)
    if m_langs and isinstance(lang_cnt, int):
        web_cnt = len(re.findall(r"\{\s*id:\s*'", m_langs.group(1)))
        if web_cnt != lang_cnt:
            errors.append(f"app.html LANGUAGES ({web_cnt}) != version.json language_count ({lang_cnt})")

    # 2. 核對網址檔名版號
    if f"v{win_ver}" not in vj["windows"]["direct_installer_url"]:
        errors.append("Windows direct_installer_url 未包含最新版本號")
    if f"v{and_ver}" not in vj["android"]["direct_apk_url"]:
        errors.append("Android direct_apk_url 未包含最新版本號")

    # 3. 核對 downloads.html / index.html 靜態版號與 SHA-256
    dl_html = (SITE_DIR / "downloads.html").read_text(encoding="utf-8")
    idx_html = (SITE_DIR / "index.html").read_text(encoding="utf-8")
    for label, needle in [
        ("downloads.html Windows version", f"v{win_ver}"),
        ("downloads.html Windows SHA-256", win_sha),
        ("downloads.html Android version", f"v{and_ver}"),
        ("downloads.html Android SHA-256", and_sha),
        ("index.html Windows version", f"Win v{win_ver}"),
        ("index.html Android version", f"Android v{and_ver}"),
    ]:
        hay = dl_html if label.startswith("downloads") else idx_html
        if needle not in hay:
            errors.append(f"缺少 {label}: {needle}")
    if "完整 Release 說明" in dl_html:
        errors.append("downloads.html 仍殘留『完整 Release 說明』按鈕")

    # 4. 若帶 --online 則實測遠端 HTTP 200
    if "--online" in sys.argv:
        for key, url in [
            ("Windows Setup", vj["windows"]["direct_installer_url"]),
            ("Windows Portable", vj["windows"]["portable_url"]),
            ("Android APK", vj["android"]["direct_apk_url"]),
        ]:
            try:
                code = check_http_200(url)
                if code != 200:
                    errors.append(f"{key} HTTP {code}: {url}")
            except Exception as exc:
                errors.append(f"{key} 無法連線: {exc}")

    if errors:
        print("RELEASE VERIFY FAILED:")
        for e in errors:
            print("  -", e)
        return 1
    print(f"RELEASE VERIFY OK: Windows v{win_ver} | Android v{and_ver}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
