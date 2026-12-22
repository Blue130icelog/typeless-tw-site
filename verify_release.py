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
WIN_RUNTIME_DEFAULTS = Path(
    r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw\shared_spec\runtime_defaults.json"
)
AND_GRADLE = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw-android\app\build.gradle.kts")
AND_README = Path(r"C:\Users\IBOla\.gemini\antigravity\scratch\typeless-tw-android\README.md")


def _build_manifest_signing_payload(vj: dict) -> bytes:
    win = vj.get("windows") if isinstance(vj.get("windows"), dict) else {}
    and_ = vj.get("android") if isinstance(vj.get("android"), dict) else {}
    try:
        apk_size = int(and_.get("apk_size") or 0)
    except (TypeError, ValueError):
        apk_size = 0
    lines = [
        "typeless-tw-manifest-v1",
        f"windows.version={str(win.get('version') or '').strip()}",
        f"windows.download_url={str(win.get('download_url') or '').strip()}",
        f"windows.direct_installer_url={str(win.get('direct_installer_url') or '').strip()}",
        f"windows.portable_url={str(win.get('portable_url') or '').strip()}",
        f"windows.installer_sha256={str(win.get('installer_sha256') or '').strip().lower()}",
        f"android.version={str(and_.get('version') or '').strip()}",
        f"android.download_url={str(and_.get('download_url') or '').strip()}",
        f"android.direct_apk_url={str(and_.get('direct_apk_url') or '').strip()}",
        f"android.apk_sha256={str(and_.get('apk_sha256') or '').strip().lower()}",
        f"android.apk_size={apk_size}",
    ]
    return "\n".join(lines).encode("utf-8")


def _verify_ed25519_manifest(vj: dict, errors: list[str]) -> None:
    sig_hex = str(vj.get("signature_ed25519") or "").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{128}", sig_hex):
        errors.append(f"version.json 缺少有效的 128 碼 Ed25519 數位簽章 (signature_ed25519): {sig_hex!r}")
        return
    if not WIN_RUNTIME_DEFAULTS.is_file():
        errors.append(f"找不到 shared_spec runtime_defaults.json 無法讀取 Ed25519 公鑰: {WIN_RUNTIME_DEFAULTS}")
        return
    rd = json.loads(WIN_RUNTIME_DEFAULTS.read_text(encoding="utf-8"))
    upd = rd.get("updater") or {}
    allowed_manifest_keys = [
        str(upd.get("manifest_ed25519_public_key") or "").strip().lower(),
        str(upd.get("root_recovery_ed25519_public_key") or "").strip().lower(),
    ]
    allowed_manifest_keys = [k for k in allowed_manifest_keys if re.fullmatch(r"[0-9a-f]{64}", k)]
    if not allowed_manifest_keys:
        errors.append("runtime_defaults.json 缺少有效 manifest/root Ed25519 公鑰")
        return
    try:
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

        msg = _build_manifest_signing_payload(vj)
        sig_bytes = bytes.fromhex(sig_hex)
        ok = False
        for pk in allowed_manifest_keys:
            try:
                Ed25519PublicKey.from_public_bytes(bytes.fromhex(pk)).verify(sig_bytes, msg)
                ok = True
                break
            except Exception:
                continue
        if not ok:
            errors.append("version.json Ed25519 簽章未通過 Key A / Root Recovery Key 驗證（嚴禁使用 Key B）")
    except Exception as exc:
        errors.append(f"version.json Ed25519 數位簽章驗證失敗: {exc}")

    # 同時驗證 data/*_catalog.json 簽章完整性（接受 Key A / Root / 未撤銷 Key B）
    win_root = WIN_RUNTIME_DEFAULTS.parent.parent
    if str(win_root) not in sys.path:
        sys.path.insert(0, str(win_root))
    try:
        from src.media_catalog_service import verify_media_catalog_signature
        from src.medical_catalog_service import verify_medical_catalog_signature
        from src.model_catalog_service import verify_models_catalog_signature
        from src.offline_catalog_service import verify_offline_catalog_signature
        from src.runtime_endpoints_service import verify_runtime_endpoints_signature

        for fn, vfn in (
            ("models_catalog.json", verify_models_catalog_signature),
            ("offline_models_catalog.json", verify_offline_catalog_signature),
            ("runtime_endpoints_catalog.json", verify_runtime_endpoints_signature),
            ("medical_coding_catalog.json", verify_medical_catalog_signature),
            ("media_production_catalog.json", verify_media_catalog_signature),
        ):
            p = SITE_DIR / "data" / fn
            if p.is_file():
                doc = json.loads(p.read_text(encoding="utf-8"))
                if not vfn(doc):
                    errors.append(f"data/{fn} Ed25519 數位簽章驗證失敗")
    except Exception as exc:
        errors.append(f"常青型錄簽章批次驗證異常: {exc}")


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

    # 0. 強制檢查 SHA-256 與 Ed25519 非對稱簽章（配合雙端 Fail-Closed 更新器）
    if not re.fullmatch(r"[0-9a-f]{64}", win_sha):
        errors.append(f"version.json windows.installer_sha256 格式無效或遺漏: {win_sha!r}")
    if not re.fullmatch(r"[0-9a-f]{64}", and_sha):
        errors.append(f"version.json android.apk_sha256 格式無效或遺漏: {and_sha!r}")
    _verify_ed25519_manifest(vj, errors)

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

    # 1b. 核對 language_count 與網頁版 LANGUAGES 清單一致（支援 Web v3.0 拆檔至 app-core.js）
    lang_cnt = vj.get("language_count")
    app_core_path = SITE_DIR / "app-core.js"
    lang_src = app_core_path.read_text(encoding="utf-8") if app_core_path.is_file() else (SITE_DIR / "app.html").read_text(encoding="utf-8")
    m_langs = re.search(r"const\s+LANGUAGES\s*=\s*\[(.*?)\];", lang_src, re.S)
    if not m_langs:
        errors.append("找不到網頁版 LANGUAGES 清單（app-core.js / app.html）")
    elif isinstance(lang_cnt, int):
        web_cnt = len(re.findall(r"\{\s*id:\s*'", m_langs.group(1)))
        if web_cnt != lang_cnt:
            errors.append(f"網頁版 LANGUAGES ({web_cnt}) != version.json language_count ({lang_cnt})")

    # 1c. 執行網頁版品質守門與 Node.js 單元測試
    web_verify_py = SITE_DIR / "verify_web_app.py"
    if web_verify_py.is_file():
        import subprocess
        wv = subprocess.run([sys.executable, str(web_verify_py)], cwd=str(SITE_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace")
        if wv.returncode != 0:
            errors.append("verify_web_app.py 失敗:\n" + (wv.stdout or "") + (wv.stderr or ""))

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
