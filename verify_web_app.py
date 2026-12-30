"""Typeless TW Web v3.2.0 自動化靜態品質閘門、跨檔函式呼叫圖守門與 Node.js 單元測試。"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

SITE_DIR = Path(__file__).resolve().parent
APP_HTML_MAX_LINES = 620
JS_CSS_MAX_LINES = 750

BUILTIN_ALLOW = {
    "if", "for", "while", "switch", "return", "typeof", "Boolean", "String", "Number",
    "Array", "Object", "Date", "Math", "JSON", "console", "document", "window", "navigator",
    "localStorage", "sessionStorage", "encodeURIComponent", "decodeURIComponent", "event", "this",
}


def _extract_js_defined_funcs(js_text: str) -> set[str]:
    names: set[str] = set()
    for pat in (
        r"\bfunction\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(",
        r"\b(?:window|global|root)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=",
        r"\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>",
    ):
        names.update(re.findall(pat, js_text))
    # Object.assign(global, { fnA, fnB, ... }) / return { fnA, fnB: alias }
    for m in re.finditer(r"(?:Object\.assign\([^,]+,\s*\{|return\s*\{)([^}]+)\}", js_text):
        for tok in re.findall(r"\b([A-Za-z_$][A-Za-z0-9_$]*)\b(?=\s*[,:\n}])", m.group(1)):
            names.add(tok)
    return names


def main() -> int:
    errors: list[str] = []
    app_html_path = SITE_DIR / "app.html"
    app_html = app_html_path.read_text(encoding="utf-8")

    # 1. Line-count ratchets
    app_lines = len(app_html.splitlines())
    if app_lines >= APP_HTML_MAX_LINES:
        errors.append(f"app.html 行數超標：{app_lines} >= {APP_HTML_MAX_LINES}")

    js_files = sorted(SITE_DIR.glob("*.js"))
    if not js_files:
        errors.append("找不到任何 .js 檔案")
    for p in js_files + [SITE_DIR / "app.css"]:
        if not p.is_file():
            continue
        n = len(p.read_text(encoding="utf-8").splitlines())
        if n >= JS_CSS_MAX_LINES:
            errors.append(f"{p.name} 行數超標：{n} >= {JS_CSS_MAX_LINES}")

    # 2. CSP check & PWA asset checks
    if "Content-Security-Policy" not in app_html:
        errors.append("app.html 缺少 Content-Security-Policy <meta>")
    for rel in (
        "sw.js", "manifest.webmanifest", "assets/favicon.svg", "assets/icon-192.png",
        "assets/icon-512.png", "data/opencc_ts_pure.tsv",
        "assets/wasm/tinyasr.wasm", "assets/wasm/tinyasr-relaxed.wasm",
        "web-tinyasr.js", "web-tinyasr-ui.js",
    ):
        if not (SITE_DIR / rel).is_file():
            errors.append(f"缺少必要 PWA／資料檔案：{rel}")

    # 2b. sw.js CACHE_SHELL vs app.html ?v= cache-key strict alignment
    sw_txt = (SITE_DIR / "sw.js").read_text(encoding="utf-8") if (SITE_DIR / "sw.js").is_file() else ""
    m_sw_ver = re.search(r"CACHE_SHELL\s*=\s*['\"]ttw-shell-v(\d+)['\"]", sw_txt)
    if not m_sw_ver:
        errors.append("sw.js 缺少 CACHE_SHELL 版本號")
    else:
        sw_v = m_sw_ver.group(1)
        if f"./shared-spec-data.js?v={sw_v}" not in sw_txt:
            errors.append(f"sw.js DATA_ASSETS 的 shared-spec-data.js 版本未對齊 v{sw_v}")
        if f"./sw.js?v={sw_v}" not in app_html:
            errors.append(f"app.html 註冊的 sw.js 版本未對齊 v{sw_v}")
        for m_v in re.finditer(r'(?:href|src)="(?!https?://)([^"?]+\.(?:css|js))\?v=(\d+)"', app_html):
            if m_v.group(2) != sw_v:
                errors.append(f"app.html 快取版本漂移：{m_v.group(1)}?v={m_v.group(2)} != v{sw_v}")
        cs_txt = (SITE_DIR / "web-chinese-script.js").read_text(encoding="utf-8") if (SITE_DIR / "web-chinese-script.js").is_file() else ""
        m_occ_url = re.search(r"DICT_URL\s*=\s*['\"](\./data/opencc_ts_pure\.tsv\?v=\d+)['\"]", cs_txt)
        if not m_occ_url:
            errors.append("web-chinese-script.js 缺少版本化的 opencc_ts_pure.tsv DICT_URL")
        elif m_occ_url.group(1) not in sw_txt:
            errors.append(f"sw.js DATA_ASSETS 未與 web-chinese-script.js 的 {m_occ_url.group(1)} 對齊")

    # 2c. Web version consistency across shared-spec-data.js / app.html / index.html / downloads.html
    spec_txt = (SITE_DIR / "shared-spec-data.js").read_text(encoding="utf-8") if (SITE_DIR / "shared-spec-data.js").is_file() else ""
    m_web_ver = re.search(r'"WEB_APP_VERSION"\s*:\s*"(\d+\.\d+\.\d+)"', spec_txt)
    if not m_web_ver:
        errors.append("shared-spec-data.js 缺少 WEB_APP_VERSION")
    else:
        web_ver = m_web_ver.group(1)
        if f"Web v{web_ver}" not in app_html:
            errors.append(f"app.html Web 版號未對齊 Web v{web_ver}")
        for page_name in ("index.html", "downloads.html"):
            pp = SITE_DIR / page_name
            if pp.is_file() and f"Web v{web_ver}" not in pp.read_text(encoding="utf-8"):
                errors.append(f"{page_name} Web 版號未對齊 Web v{web_ver}")

    # 2d. Manifest PWA shortcuts & share_target validation
    mf_path = SITE_DIR / "manifest.webmanifest"
    if mf_path.is_file():
        try:
            mf = json.loads(mf_path.read_text(encoding="utf-8"))
            shortcuts = mf.get("shortcuts")
            if not isinstance(shortcuts, list) or len(shortcuts) < 3:
                errors.append("manifest.webmanifest 缺少至少 3 組 PWA shortcuts")
            else:
                for sc in shortcuts:
                    u = str((sc or {}).get("url") or "")
                    mt = re.search(r"[?&]tab=([a-z0-9_-]+)", u)
                    if mt and f'id="tab-{mt.group(1)}"' not in app_html:
                        errors.append(f"manifest.webmanifest shortcut 指向不存在分頁：{u}")
            if not isinstance(mf.get("share_target"), dict):
                errors.append("manifest.webmanifest 缺少 share_target 設定")
        except Exception as exc:
            errors.append(f"manifest.webmanifest JSON 格式錯誤：{exc}")

    # 2e. Unified terminology, zero emojis in UI chrome, zero hardcoded dying models & RWD CSS wrap guard
    if "醫療編碼" in app_html:
        errors.append("app.html 仍殘留舊稱呼「醫療編碼」，應統一為「ICD 碼／健保碼」")
    if "極速省額度" in app_html:
        errors.append("app.html 檔位按鈕仍寫「極速省額度」，應統一為「極速省額」")
    if "繁／簡：繁體" not in app_html:
        errors.append("app.html 缺少「繁／簡：繁體」輸出切換控制項")
    if re.search(r"[\U0001F1E6-\U0001F1FF\U0001F300-\U0001FAFF]", app_html):
        errors.append("app.html 偵測到非正式 Emoji 圖示，請改用純文字或 SVG")
    css_txt = (SITE_DIR / "app.css").read_text(encoding="utf-8") if (SITE_DIR / "app.css").is_file() else ""
    for sel_name in (".tier-capsule-bar", ".header-actions", ".quick-bar"):
        m_blk = re.search(re.escape(sel_name) + r"\s*\{([^}]+)\}", css_txt)
        if not m_blk or "flex-wrap: wrap" not in m_blk.group(1):
            errors.append(f"app.css {sel_name} 缺少 flex-wrap: wrap（窄螢幕文字裁切風險）")
    for mod_name, banned_pat, desc in (
        ("srt-engine.js", r"model=nova-2|'whisper-1'", "硬編碼舊 STT 模型"),
        ("web-teleprompter-voice.js", r"model=nova-2|'whisper-1'|DEEPGRAM_WS_URL\s*=\s*'[^']*nova-", "硬編碼舊提詞模型"),
        ("web-coaches.js", r"models/\$\{encodeURIComponent\(state\.model", "發音評分繞過 special_tracks"),
        ("zhuyin-med-web.js", r"window\.state\?\.model\s*&&\s*window\.state\.model\.includes\('gemini'\)\)\s*\?\s*window\.state\.model", "截圖 OCR 繞過 special_tracks"),
    ):
        mp = SITE_DIR / mod_name
        if mp.is_file() and re.search(banned_pat, mp.read_text(encoding="utf-8")):
            errors.append(f"{mod_name} 違規：{desc}（必須走 WebModelCatalog.getSpecialTrackModels）")

    # 3. Zero native alert/confirm/prompt & zero REST URL ?key= leakage & node --check
    all_defined: set[str] = set()
    script_srcs = re.findall(r'<script\s+src="([^"?]+)', app_html)
    for src in script_srcs:
        if src.startswith("http"):
            continue
        if not (SITE_DIR / src).is_file():
            errors.append(f"app.html 引用了不存在的腳本：{src}")

    for p in js_files:
        txt = p.read_text(encoding="utf-8")
        # node --check
        chk = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
        if chk.returncode != 0:
            errors.append(f"JS 語法錯誤 ({p.name}): {chk.stderr.strip()}")
        # Native blocking dialogs (allow TypelessWebModal object method definitions only)
        stripped = re.sub(r"//.*", "", txt)
        stripped = re.sub(r"/\*.*?\*/", "", stripped, flags=re.S)
        for line_no, line in enumerate(stripped.splitlines(), 1):
            if p.name == "web-modal-toast.js" and re.match(r"^\s*(?:alert|confirm|prompt)\s*\([^)]*\)\s*\{", line):
                continue
            for m in re.finditer(r"(?<![.\w$])(alert|confirm|prompt)\s*\(", line):
                errors.append(f"{p.name}:{line_no} 殘留原生系統彈窗呼叫：{m.group(0)}")
            if re.search(r"\b(?:window|globalThis|self)\.(?:alert|confirm|prompt)\s*\(", line):
                errors.append(f"{p.name}:{line_no} 殘留 window/global 原生系統彈窗呼叫")
        # URL ?key= leakage (allow WebSocket BidiGenerateContent?key=)
        for line_no, line in enumerate(txt.splitlines(), 1):
            if "?key=" in line and "GEMINI_LIVE_WS_URL" not in line and "wss://" not in line:
                errors.append(f"{p.name}:{line_no} 偵測到 REST URL ?key= 金鑰外洩風險")
        all_defined.update(_extract_js_defined_funcs(txt))

    # Also disallow alert/confirm/prompt in app.html
    for m in re.finditer(r"(?<![.\w$])(alert|confirm|prompt)\s*\(", app_html):
        errors.append(f"app.html 殘留原生系統彈窗呼叫：{m.group(0)}")

    # 4. Cross-file HTML inline handler Call-Graph check (app.html + web-modals-init.js)
    modals_txt = (SITE_DIR / "web-modals-init.js").read_text(encoding="utf-8") if (SITE_DIR / "web-modals-init.js").is_file() else ""
    for src_label, markup in (("app.html", app_html), ("web-modals-init.js", modals_txt)):
        for attr, expr in re.findall(r'\b(on(?:click|change|input|keydown|keyup|submit))="([^"]+)"', markup):
            cleaned_expr = re.sub(r"'[^']*'", "''", expr)
            for call in re.findall(r"(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(", cleaned_expr):
                if call in BUILTIN_ALLOW:
                    continue
                if call not in all_defined:
                    errors.append(f"{src_label} {attr} 呼叫了未定義的函式：{call} (expr={expr!r})")

    # Check LANGUAGES count == 25 & zero flag emojis
    app_core = (SITE_DIR / "app-core.js").read_text(encoding="utf-8") if (SITE_DIR / "app-core.js").is_file() else ""
    m_langs = re.search(r"const\s+LANGUAGES\s*=\s*\[(.*?)\];", app_core, re.S)
    if not m_langs:
        errors.append("app-core.js 找不到 LANGUAGES 陣列")
    else:
        cnt = len(re.findall(r"\{\s*id:\s*'", m_langs.group(1)))
        if cnt != 25:
            errors.append(f"app-core.js LANGUAGES 數量不符：預期 25，實際 {cnt}")
        if re.search(r"[\U0001F1E6-\U0001F1FF\U0001F300-\U0001FAFF]", m_langs.group(1)):
            errors.append("app-core.js LANGUAGES 選單殘留 Emoji，應保持正式書面用語")

    # 5. Run Node.js unit & VM boot smoke tests
    for rel_test in ("tests_web/test_web_core.mjs", "tests_web/test_dom_boot.mjs", "tests_web/test_davinci_guide.mjs", "tests_web/test_tinyasr.mjs"):
        test_file = SITE_DIR / rel_test
        if not test_file.is_file():
            errors.append(f"缺少 {rel_test}")
        else:
            res = subprocess.run(["node", "--test", str(test_file)], cwd=str(SITE_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace")
            if res.returncode != 0:
                errors.append(f"Node.js 測試失敗 ({rel_test})：\n{res.stdout}\n{res.stderr}")
            else:
                print(res.stdout.strip())

    if errors:
        print("WEB APP VERIFY FAILED:")
        for e in errors:
            print("  -", e)
        return 1
    print(f"WEB APP VERIFY OK (app.html={app_lines}L, {len(js_files)} JS modules < {JS_CSS_MAX_LINES}L, 0 native dialogs, 0 call-graph gaps)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
