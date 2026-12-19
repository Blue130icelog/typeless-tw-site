"""Typeless TW Web v3.0.0 自動化靜態品質閘門、跨檔函式呼叫圖守門與 Node.js 單元測試。"""

from __future__ import annotations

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
    for rel in ("sw.js", "manifest.webmanifest", "assets/favicon.svg", "assets/icon-192.png", "assets/icon-512.png"):
        if not (SITE_DIR / rel).is_file():
            errors.append(f"缺少必要 PWA 檔案：{rel}")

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

    # 4. Cross-file HTML inline handler Call-Graph check (prevents ReferenceError like addHistory / syncGoogleDriveNow)
    for attr, expr in re.findall(r'\b(on(?:click|change|input|keydown|keyup|submit))="([^"]+)"', app_html):
        cleaned_expr = re.sub(r"'[^']*'", "''", expr)
        for call in re.findall(r"(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(", cleaned_expr):
            if call in BUILTIN_ALLOW:
                continue
            if call not in all_defined:
                errors.append(f"app.html {attr} 呼叫了未定義的函式：{call} (expr={expr!r})")

    # Check LANGUAGES count == 25
    app_core = (SITE_DIR / "app-core.js").read_text(encoding="utf-8") if (SITE_DIR / "app-core.js").is_file() else ""
    m_langs = re.search(r"const\s+LANGUAGES\s*=\s*\[(.*?)\];", app_core, re.S)
    if not m_langs:
        errors.append("app-core.js 找不到 LANGUAGES 陣列")
    else:
        cnt = len(re.findall(r"\{\s*id:\s*'", m_langs.group(1)))
        if cnt != 25:
            errors.append(f"app-core.js LANGUAGES 數量不符：預期 25，實際 {cnt}")

    # 5. Run Node.js unit & VM boot smoke tests
    for rel_test in ("tests_web/test_web_core.mjs", "tests_web/test_dom_boot.mjs"):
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
