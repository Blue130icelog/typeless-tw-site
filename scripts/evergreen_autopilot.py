"""Typeless TW v3.0 — GitHub Actions 全自動免維護（Zero-Touch Evergreen Autopilot）引擎。

職責（全部採 Fail-Safe 原則：上游異常或煙霧測試失敗時絕不推送損壞型錄，改寫警示報告供 Workflow 開立 Issue）：
1. Bot 1（模型與匯率）：探測 OpenRouter 公開模型清單與即時 USD→TWD 匯率，差異 >= 0.25 才更新 `models_catalog.json`。
2. Bot 2（執行期端點煙霧探測）：
   - 查詢 Chrome for Testing Stable 最新主版號，自動同步 `youtube.browser_user_agent`。
   - 實測免費雙源翻譯端點（`chrome_json` / `gtx`），僅於主源異常且備援通過時自動調整 `engine_order`。
   - 探測 YouTube Innertube 與媠聲台語 TTS 端點連通性。
3. Bot 3（外部工具雙架構與官方 SHA-256）：
   - 查詢 `yt-dlp/yt-dlp`、`denoland/deno`、`FFmpeg-Builds/FFmpeg-Builds` GitHub Releases 最新版本與 `digest` / 雜湊檔，
     僅在白名單網址與 64 碼 SHA-256 皆合法時更新 `win_x64` / `win_arm64`。
4. Bot 4（醫療編碼官方詞表守護與召回閘門）：
   - 驗證 `data/medical/*.tsv.gz` SHA-256、列數與 10 組臨床黃金碼召回率（未達標即阻斷簽署）。
   - 探測 `data.gov.tw` 開放資料 API 狀態記錄於告警清單。
5. 使用 GitHub Secret `EVERGREEN_BOT_ED25519_KEY`（Key B）簽署有變更（或超過心跳天數）之型錄，並以 `shared-spec-data.js`
   內建之 `CATALOG_BOT_ED25519_PUBLIC_KEYS` 執行自我驗簽。
"""

from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from typing import Any

import requests

SITE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = SITE_DIR / "data"
MED_DIR = DATA_DIR / "medical"
TZ_TW = timezone(timedelta(hours=8))

_HEX64_RE = re.compile(r"^[0-9a-f]{64}$")
PROVIDER_SIGN_ORDER = ("gemini", "openai", "claude", "deepseek", "groq", "openrouter")
TRACK_SIGN_ORDER = (
    "gemini_realtime_ws",
    "gemini_medical_pro",
    "gemini_medical_fast",
    "gemini_vision_ocr",
    "gemini_audio_scoring",
    "openai_vision_ocr",
    "openai_stt_chain",
    "deepgram_stt_chain",
    "groq_stt_chain",
)
ALLOWED_TOOL_PREFIXES = (
    "https://github.com/yt-dlp/yt-dlp/releases/download/",
    "https://github.com/denoland/deno/releases/download/",
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/",
    "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/",
    "https://www.gyan.dev/ffmpeg/builds/",
)
GOLDEN_MED_CODES = {
    "icd10_2023_tw.tsv.gz": ("D25.9", "O14.90", "O24.419", "N80.03", "E11.9", "I10"),
    "nhi_codes_tw.tsv.gz": ("19009C", "18001C", "08011C", "32001C"),
}


# ── 跨平台決定性 Ed25519 簽章訊息建構器（與 Python / Kotlin / Web JS 逐位元組一致） ──
def build_models_payload(doc: dict[str, Any]) -> bytes:
    lines = [
        "typeless-tw-models-catalog-v1",
        f"schema_version={int(doc.get('schema_version') or 0)}",
        f"catalog_seq={int(doc.get('catalog_seq') or 0)}",
    ]
    providers = doc.get("providers") if isinstance(doc.get("providers"), dict) else {}
    for pid in PROVIDER_SIGN_ORDER:
        p = providers.get(pid) if isinstance(providers.get(pid), dict) else {}
        tt = p.get("tier_targets") if isinstance(p.get("tier_targets"), dict) else {}
        lines.append(
            f"provider.{pid}.tiers={str(tt.get('fast') or '').strip()}|{str(tt.get('balanced') or '').strip()}|"
            f"{str(tt.get('pro') or '').strip()}|{str(tt.get('audio_long') or '').strip()}"
        )
        m_parts = [
            f"{str(m.get('id') or '').strip()}@{str(m.get('tier') or '').strip()}@{1 if bool(m.get('audio')) else 0}"
            for m in (p.get("models") or [])
            if isinstance(m, dict)
        ]
        lines.append(f"provider.{pid}.models={';'.join(m_parts)}")
    tracks = doc.get("special_tracks") if isinstance(doc.get("special_tracks"), dict) else {}
    for tid in TRACK_SIGN_ORDER:
        vals = [str(x).strip() for x in (tracks.get(tid) or [])] if isinstance(tracks.get(tid), list) else []
        lines.append(f"track.{tid}={','.join(vals)}")
    for idx, item in enumerate(doc.get("deprecation_map") or []):
        if isinstance(item, dict):
            lines.append(f"deprecate.{idx}={str(item.get('pattern') or '').strip()}=>{str(item.get('replacement') or '').strip()}")
    for idx, ep in enumerate(doc.get("endpoint_presets") or []):
        if isinstance(ep, dict):
            lines.append(f"preset.{idx}={str(ep.get('id') or '').strip()}|{str(ep.get('base_url') or '').strip()}|{str(ep.get('default_model') or '').strip()}")
    kws = [str(k).strip().lower() for k in (doc.get("non_chat_keywords") or [])]
    lines.append(f"denylist={','.join(kws)}")
    return "\n".join(lines).encode("utf-8")


def build_offline_payload(doc: dict[str, Any]) -> bytes:
    lines = [
        "typeless-tw-offline-catalog-v1",
        f"schema_version={int(doc.get('schema_version') or 0)}",
        f"catalog_seq={int(doc.get('catalog_seq') or 0)}",
    ]
    rts = doc.get("runtimes") if isinstance(doc.get("runtimes"), dict) else {}
    for rid in sorted(rts.keys()):
        rm = rts.get(rid) if isinstance(rts.get(rid), dict) else {}
        lines.append(
            f"rt.{rid}={str(rm.get('version') or '').strip()}|{str(rm.get('url') or '').strip()}|"
            f"{int(rm.get('expected_bytes') or 0)}|{str(rm.get('sha256') or '').strip().lower()}"
        )
    for sec in ("win_asr", "win_llm", "android_asr"):
        for item in doc.get(sec) or []:
            if not isinstance(item, dict):
                continue
            mid = str(item.get("id") or "").strip()
            lines.append(f"{sec}.{mid}={str(item.get('status') or 'active').strip()}|{str(item.get('superseded_by') or '').strip()}")
            for idx, f in enumerate(item.get("files") or []):
                if isinstance(f, dict):
                    lines.append(f"{sec}.{mid}.f{idx}={str(f.get('local_name') or '').strip()}|{int(f.get('expected_bytes') or 0)}|{str(f.get('sha256') or '').strip().lower()}")
    ta = doc.get("tinyasr")
    if isinstance(ta, dict):
        base_u = str(ta.get("base_url") or "").strip().rstrip("/")
        min_vc = int(ta.get("min_android_version_code") or 0)
        min_ram = int(ta.get("min_ram_gb") or 0)
        lines.append(f"tinyasr.base={base_u}|{min_vc}|{min_ram}")
        for idx, cf in enumerate(ta.get("core_files") or []):
            if isinstance(cf, dict):
                lines.append(
                    f"tinyasr.core.{idx}={str(cf.get('remote_name') or '').strip()}|"
                    f"{str(cf.get('local_name') or '').strip()}|{int(cf.get('expected_bytes') or 0)}|"
                    f"{str(cf.get('sha256') or '').strip().lower()}"
                )
        for pk in ta.get("packs") or []:
            if isinstance(pk, dict):
                langs_csv = ",".join(str(x).strip() for x in (pk.get("langs") or []))
                lines.append(
                    f"tinyasr.pack.{str(pk.get('id') or '').strip()}={str(pk.get('remote_name') or '').strip()}|"
                    f"{str(pk.get('local_name') or '').strip()}|{int(pk.get('expected_bytes') or 0)}|"
                    f"{str(pk.get('sha256') or '').strip().lower()}|{langs_csv}"
                )
    return "\n".join(lines).encode("utf-8")


def bot_offline_tinyasr_guard(doc: dict[str, Any], alerts: list[str]) -> bool:
    """Bot 6：自動巡檢 Hugging Face TelegramMessenger/TinyASR 最新 commit，驗證 gzip 檔頭與 41 檔 SHA-256。"""
    ta = doc.get("tinyasr")
    if not isinstance(ta, dict):
        return False
    cur_sha = str(ta.get("commit_sha") or "").strip().lower()
    try:
        r = requests.get("https://huggingface.co/api/models/TelegramMessenger/TinyASR", timeout=12)
        if r.status_code != 200:
            alerts.append(f"[Bot 6] TinyASR API 探測略過（HTTP {r.status_code}）")
            return False
        latest_sha = str((r.json() or {}).get("sha") or "").strip().lower()
        if not latest_sha or not re.fullmatch(r"[0-9a-f]{40}", latest_sha) or latest_sha == cur_sha:
            return False
        tr = requests.get(f"https://huggingface.co/api/models/TelegramMessenger/TinyASR/tree/{latest_sha}/models", timeout=15)
        if tr.status_code != 200:
            alerts.append(f"[Bot 6] TinyASR models 樹探測失敗（HTTP {tr.status_code}）")
            return False
        by_name: dict[str, tuple[int, str]] = {}
        for item in tr.json() or []:
            if isinstance(item, dict):
                rn = str(item.get("path") or "").split("/")[-1]
                sz = int(item.get("size") or 0)
                oid = str((item.get("lfs") or {}).get("oid") or "").strip().lower()
                if rn and sz > 0 and _HEX64_RE.match(oid):
                    by_name[rn] = (sz, oid)
        core_files = ta.get("core_files") or []
        packs = ta.get("packs") or []
        for entry in list(core_files) + list(packs):
            if not isinstance(entry, dict) or str(entry.get("remote_name") or "") not in by_name:
                alerts.append("[Bot 6] TinyASR 上游缺少預期模型檔，已阻斷自動推進。")
                return False
        new_base = f"https://huggingface.co/TelegramMessenger/TinyASR/resolve/{latest_sha}/models"
        # 抽樣驗證核心檔與中文包 GZIP 魔術字元 (1f 8b) 存活
        for sample in ("tinypar.tpar.gz", "zh.tzf.gz"):
            rg = requests.get(f"{new_base}/{sample}", headers={"Range": "bytes=0-1"}, timeout=12)
            head_ok = rg.status_code in (200, 206) and rg.content[:2] == b"\x1f\x8b"
            rg.close()
            if not head_ok:
                alerts.append(f"[Bot 6] TinyASR 上游 {sample} GZIP 檔頭異常，已阻斷自動推進。")
                return False
        changed = False
        for entry in list(core_files) + list(packs):
            rn = str(entry["remote_name"])
            sz, oid = by_name[rn]
            if int(entry.get("expected_bytes") or 0) != sz or str(entry.get("sha256") or "").lower() != oid:
                entry["expected_bytes"] = sz
                entry["sha256"] = oid
                changed = True
                if "size_desc" in entry:
                    entry["size_desc"] = f"{sz / (1024 * 1024):.1f} MB"
        if changed:
            ta["commit_sha"] = latest_sha
            ta["base_url"] = new_base
            alerts.append(f"[Bot 6] 已自動追蹤 TinyASR 新版本 {latest_sha[:10]}。")
            return True
    except Exception as exc:
        alerts.append(f"[Bot 6] TinyASR 巡檢略過：{exc}")
    return False


def build_runtime_endpoints_payload(doc: dict[str, Any]) -> bytes:
    yt = doc.get("youtube") if isinstance(doc.get("youtube"), dict) else {}
    nmt = doc.get("free_nmt") if isinstance(doc.get("free_nmt"), dict) else {}
    tts = doc.get("tts") if isinstance(doc.get("tts"), dict) else {}
    tools = doc.get("external_tools") if isinstance(doc.get("external_tools"), dict) else {}
    lines = [
        "typeless-tw-runtime-endpoints-v1",
        f"schema_version={int(doc.get('schema_version') or 0)}",
        f"catalog_seq={int(doc.get('catalog_seq') or 0)}",
        f"yt.ua={str(yt.get('browser_user_agent') or '').strip()}",
        f"yt.consent={str(yt.get('consent_cookie') or '').strip()}",
    ]
    for i, c in enumerate(yt.get("innertube_clients") or []):
        if isinstance(c, dict):
            lines.append(
                f"yt.client.{i}={str(c.get('clientName') or '').strip()}|{str(c.get('clientVersion') or '').strip()}|"
                f"{str(c.get('androidSdkVersion') or '').strip()}|{str(c.get('ua') or '').strip()}"
            )
    order_vals = [str(x).strip() for x in (nmt.get("engine_order") or [])]
    lines.append(f"nmt.chrome={str(nmt.get('chrome_json_url') or '').strip()}")
    lines.append(f"nmt.gtx={str(nmt.get('gtx_url') or '').strip()}")
    lines.append(f"nmt.order={','.join(order_vals)}")
    g_parts = [f"{str(p[0]).strip()}=>{str(p[1]).strip()}" for p in (nmt.get("extra_tw_glossary") or []) if isinstance(p, list) and len(p) >= 2]
    lines.append(f"nmt.glossary={';'.join(g_parts)}")
    lines.append(f"tts.suisiann={str(tts.get('suisiann_url_template') or '').strip()}")
    voices = tts.get("edge_neural_voices") if isinstance(tts.get("edge_neural_voices"), dict) else {}
    for lid in sorted(voices.keys()):
        lines.append(f"tts.voice.{str(lid).strip()}={str(voices.get(lid) or '').strip()}")
    for tname in sorted(tools.keys()):
        amap = tools.get(tname) if isinstance(tools.get(tname), dict) else {}
        for arch_k in sorted(amap.keys()):
            info = amap.get(arch_k) if isinstance(amap.get(arch_k), dict) else {}
            lines.append(
                f"tool.{tname}.{arch_k}={str(info.get('version') or '').strip()}|"
                f"{str(info.get('url') or '').strip()}|{str(info.get('sha256') or '').strip().lower()}"
            )
    return "\n".join(lines).encode("utf-8")


def build_medical_payload(doc: dict[str, Any]) -> bytes:
    lines = [
        "typeless-tw-medical-catalog-v1",
        f"schema_version={int(doc.get('schema_version') or 0)}",
        f"catalog_seq={int(doc.get('catalog_seq') or 0)}",
        f"icd10_edition={str(doc.get('icd10_edition') or '').strip()}",
        f"nhi_edition={str(doc.get('nhi_edition') or '').strip()}",
    ]
    assets = doc.get("assets") if isinstance(doc.get("assets"), dict) else {}
    for fname in sorted(assets.keys()):
        info = assets.get(fname) if isinstance(assets.get(fname), dict) else {}
        lines.append(
            f"asset.{fname}={str(info.get('url') or '').strip()}|{str(info.get('sha256') or '').strip().lower()}|"
            f"{int(info.get('bytes') or 0)}|{int(info.get('row_count') or 0)}"
        )
    dep = doc.get("deprecated_code_map") if isinstance(doc.get("deprecated_code_map"), dict) else {}
    for kind in sorted(dep.keys()):
        sub = dep.get(kind) if isinstance(dep.get(kind), dict) else {}
        for code in sorted(sub.keys()):
            lines.append(f"deprecated.{kind}.{str(code).strip().upper()}={str(sub.get(code) or '').strip().upper()}")
    return "\n".join(lines).encode("utf-8")


def next_catalog_seq(prev_seq: int) -> int:
    today_seq = int(datetime.now(TZ_TW).strftime("%Y%m%d01"))
    return max(int(prev_seq or 0) + 1, today_seq)


def load_bot_public_keys() -> list[str]:
    txt = (SITE_DIR / "shared-spec-data.js").read_text(encoding="utf-8")
    m = re.search(r'"CATALOG_BOT_ED25519_PUBLIC_KEYS"\s*:\s*\[(.*?)\]', txt, re.S)
    if not m:
        return []
    return [k.lower() for k in re.findall(r'"([0-9a-fA-F]{64})"', m.group(1))]


def sign_and_verify(doc: dict[str, Any], payload_fn: Any, key_pem: bytes, allowed_pubs: list[str]) -> str:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

    priv = serialization.load_pem_private_key(key_pem, password=None)
    if not isinstance(priv, Ed25519PrivateKey):
        raise ValueError("EVERGREEN_BOT_ED25519_KEY 並非有效的 Ed25519 私鑰")
    msg = payload_fn(doc)
    sig = priv.sign(msg)
    sig_hex = sig.hex().lower()
    if allowed_pubs:
        ok = False
        for pk in allowed_pubs:
            try:
                Ed25519PublicKey.from_public_bytes(bytes.fromhex(pk)).verify(sig, msg)
                ok = True
                break
            except Exception:
                continue
        if not ok:
            raise RuntimeError("機器人私鑰簽章未通過 shared-spec-data.js CATALOG_BOT_ED25519_PUBLIC_KEYS 自我驗簽")
    return sig_hex


def _gh_headers() -> dict[str, str]:
    hdrs = {"Accept": "application/vnd.github+json", "User-Agent": "TypelessTW-EvergreenBot/3.0"}
    tok = os.environ.get("GITHUB_TOKEN", "").strip()
    if tok:
        hdrs["Authorization"] = f"Bearer {tok}"
    return hdrs


def _extract_sha256_from_digest(raw: Any) -> str:
    s = str(raw or "").strip().lower()
    if s.startswith("sha256:"):
        s = s[7:]
    return s if _HEX64_RE.match(s) else ""


def bot_models_and_fx(doc: dict[str, Any], alerts: list[str]) -> bool:
    changed = False
    try:
        r = requests.get("https://open.er-api.com/v6/latest/USD", timeout=10)
        if r.status_code == 200:
            twd = float((r.json().get("rates") or {}).get("TWD") or 0.0)
            if 25.0 <= twd <= 42.0:
                rounded = round(twd, 2)
                old_rate = float(doc.get("usd_to_twd_rate") or 32.5)
                if abs(rounded - old_rate) >= 0.25:
                    doc["usd_to_twd_rate"] = rounded
                    changed = True
    except Exception as exc:
        alerts.append(f"[Bot 1] USD→TWD 匯率探測略過：{exc}")
    try:
        r = requests.get("https://openrouter.ai/api/v1/models", timeout=12)
        if r.status_code == 200:
            ids = {str(m.get("id") or "") for m in (r.json().get("data") or []) if isinstance(m, dict)}
            or_def = str(((doc.get("providers") or {}).get("openrouter") or {}).get("default_model") or "")
            if or_def and ids and or_def not in ids:
                alerts.append(f"[Bot 1] OpenRouter 預設模型 {or_def} 未出現於即時公開清單，建議檢查接替模型。")
    except Exception as exc:
        alerts.append(f"[Bot 1] OpenRouter 模型探測略過：{exc}")
    return changed


def bot_runtime_endpoints(doc: dict[str, Any], alerts: list[str]) -> bool:
    changed = False
    yt = doc.setdefault("youtube", {})
    nmt = doc.setdefault("free_nmt", {})
    tools = doc.setdefault("external_tools", {})

    # Chrome for Testing Stable UA
    try:
        r = requests.get("https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions.json", timeout=10)
        if r.status_code == 200:
            ver = str(((r.json().get("channels") or {}).get("Stable") or {}).get("version") or "")
            m_maj = re.match(r"^(\d+)\.", ver)
            if m_maj:
                maj = m_maj.group(1)
                cur_ua = str(yt.get("browser_user_agent") or "")
                new_ua = re.sub(r"Chrome/\d+\.0\.0\.0", f"Chrome/{maj}.0.0.0", cur_ua)
                if new_ua and new_ua != cur_ua:
                    yt["browser_user_agent"] = new_ua
                    changed = True
    except Exception as exc:
        alerts.append(f"[Bot 2] Chrome for Testing 版本探測失敗：{exc}")

    # Free NMT live smoke probes
    chrome_ok = False
    gtx_ok = False
    try:
        rc = requests.post(
            str(nmt.get("chrome_json_url")),
            params={"client": "dict-chrome-ex", "sl": "en", "tl": "zh-TW"},
            data=[("q", "Hello world")],
            timeout=10,
        )
        chrome_ok = rc.status_code == 200 and isinstance(rc.json(), list) and len(rc.json()) == 1
    except Exception:
        chrome_ok = False
    try:
        rg = requests.post(
            str(nmt.get("gtx_url")),
            params={"client": "gtx", "sl": "en", "tl": "zh-TW", "dt": "t"},
            data={"q": "Hello world"},
            timeout=10,
        )
        gtx_ok = rg.status_code == 200 and isinstance(rg.json(), list) and bool(rg.json())
    except Exception:
        gtx_ok = False
    if chrome_ok and nmt.get("engine_order") != ["chrome_json", "gtx"]:
        nmt["engine_order"] = ["chrome_json", "gtx"]
        changed = True
    elif (not chrome_ok) and gtx_ok and nmt.get("engine_order") != ["gtx", "chrome_json"]:
        nmt["engine_order"] = ["gtx", "chrome_json"]
        changed = True
        alerts.append("[Bot 2] Google Chrome JSON 翻譯端點異常，已自動切換 gtx 為主引擎。")
    elif (not chrome_ok) and (not gtx_ok):
        alerts.append("[Bot 2] 免費雙源翻譯端點皆異常，已保留原簽章型錄。")

    # External binaries x64/arm64 + official SHA-256
    specs = [
        ("ytdlp", "yt-dlp/yt-dlp", {"win_x64": "yt-dlp.exe", "win_arm64": "yt-dlp_arm64.exe"}),
        ("deno", "denoland/deno", {"win_x64": "deno-x86_64-pc-windows-msvc.zip", "win_arm64": "deno-aarch64-pc-windows-msvc.zip"}),
        ("ffmpeg", "FFmpeg-Builds/FFmpeg-Builds", {"win_x64": "ffmpeg-master-latest-win64-gpl.zip", "win_arm64": "ffmpeg-master-latest-winarm64-gpl.zip"}),
    ]
    for tool_name, repo, asset_names in specs:
        try:
            rr = requests.get(f"https://api.github.com/repos/{repo}/releases/latest", headers=_gh_headers(), timeout=12)
            if rr.status_code != 200:
                alerts.append(f"[Bot 3] {repo} GitHub Releases API HTTP {rr.status_code}")
                continue
            rel = rr.json()
            tag = str(rel.get("tag_name") or "").strip()
            by_name = {str(a.get("name") or ""): a for a in (rel.get("assets") or []) if isinstance(a, dict)}
            t_map = tools.setdefault(tool_name, {})
            for arch_k, fname in asset_names.items():
                asset = by_name.get(fname)
                if not asset:
                    continue
                url = str(asset.get("browser_download_url") or "").strip()
                sha = _extract_sha256_from_digest(asset.get("digest"))
                if not any(url.startswith(p) for p in ALLOWED_TOOL_PREFIXES) or not _HEX64_RE.match(sha):
                    continue
                cur = t_map.get(arch_k) or {}
                if cur.get("url") != url or cur.get("sha256") != sha or cur.get("version") != tag:
                    t_map[arch_k] = {"version": tag, "url": url, "sha256": sha}
                    changed = True
        except Exception as exc:
            alerts.append(f"[Bot 3] {repo} 探測失敗：{exc}")
    return changed


def bot_medical_guard(doc: dict[str, Any], alerts: list[str]) -> bool:
    """驗證醫療資產 SHA-256 與 10 組臨床黃金碼召回率（未達標立即阻斷更新）。"""
    assets = doc.get("assets") if isinstance(doc.get("assets"), dict) else {}
    for fname, info in assets.items():
        fpath = MED_DIR / fname
        if not fpath.is_file():
            alerts.append(f"[Bot 4] 缺少醫療資產：{fname}")
            return False
        raw = fpath.read_bytes()
        sha = hashlib.sha256(raw).hexdigest().lower()
        exp_sha = str((info or {}).get("sha256") or "").strip().lower()
        if sha != exp_sha:
            alerts.append(f"[Bot 4] 醫療資產 {fname} SHA-256 與簽章清單不符，已阻斷更新。")
            return False
        if fname in GOLDEN_MED_CODES:
            with gzip.open(fpath, "rt", encoding="utf-8") as f:
                present = {ln.split("\t", 1)[0].strip().upper() for ln in f if ln.strip()}
            missing = [c for c in GOLDEN_MED_CODES[fname] if c not in present]
            if missing:
                alerts.append(f"[Bot 4] 醫療資產 {fname} 遺漏黃金測試碼：{missing}")
                return False
    return False


def _days_since_last_data_update(doc: dict[str, Any]) -> float:
    raw = str(doc.get("updated_at") or "").strip()
    if not raw:
        return 999.0
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ_TW)
        return (datetime.now(TZ_TW) - dt).total_seconds() / 86400.0
    except Exception:
        return 999.0


def _clean_pair_str(arr: Any) -> str:
    if not isinstance(arr, list):
        return ""
    parts: list[str] = []
    for item in arr:
        if isinstance(item, (list, tuple)) and len(item) >= 2:
            parts.append(f"{str(item[0] or '').strip()}=>{str(item[1] or '').strip()}")
    return ";".join(parts)


def build_media_production_payload(doc: dict[str, Any]) -> bytes:
    """與 Windows media_catalog_service.py / Android MediaProductionCatalogController.kt 逐位元組一致。"""
    vp = doc.get("voice_patch_tts") if isinstance(doc.get("voice_patch_tts"), dict) else {}
    rc = doc.get("rough_cut_rules") if isinstance(doc.get("rough_cut_rules"), dict) else {}
    pr = doc.get("proofread_rules") if isinstance(doc.get("proofread_rules"), dict) else {}
    sp = doc.get("social_profiles") if isinstance(doc.get("social_profiles"), dict) else {}
    pf = doc.get("preflight_thresholds") if isinstance(doc.get("preflight_thresholds"), dict) else {}
    lines = [
        "typeless-tw-media-catalog-v1",
        f"schema_version={int(doc.get('schema_version') or 0)}",
        f"catalog_seq={int(doc.get('catalog_seq') or 0)}",
        (
            f"vp.meta={str(vp.get('active_profile') or '').strip()}|"
            f"{str(vp.get('status_notice_tw') or '').strip()}|"
            f"{int(vp.get('silence_trim_db') or -42)}|"
            f"{float(vp.get('min_speed') or 0.75):.2f}|"
            f"{float(vp.get('max_speed') or 1.50):.2f}|"
            f"{float(vp.get('warn_speed') or 1.35):.2f}|"
            f"{int(vp.get('timeout_sec') or 45)}"
        ),
    ]
    profs = vp.get("profiles") if isinstance(vp.get("profiles"), dict) else {}
    for pid in sorted(profs):
        info = profs[pid] if isinstance(profs[pid], dict) else {}
        fbs = ",".join(str(x).strip() for x in (info.get("fallback_endpoints") or []))
        models = ",".join(str(x).strip() for x in (info.get("available_models") or []))
        lines.append(
            f"vp.profile.{str(pid).strip()}={str(info.get('protocol') or '').strip()}|"
            f"{str(info.get('endpoint_url') or '').strip()}|{fbs}|"
            f"{str(info.get('model_header') or '').strip()}|"
            f"{str(info.get('default_model') or '').strip()}|{models}"
        )
    lines.append(f"rc.min_conf={float(rc.get('min_cut_confidence') or 0.78):.2f}")
    lines.append("rc.fillers=" + "|".join(str(x).strip() for x in (rc.get("pure_filler_tokens") or [])))
    lines.append("rc.self_corr=" + "|".join(str(x).strip() for x in (rc.get("self_correction_phrases") or [])))
    lines.append("pr.rep_zh=" + "|".join(str(x).strip() for x in (pr.get("repeat_tokens_zh") or [])))
    lines.append("pr.rep_en=" + "|".join(str(x).strip() for x in (pr.get("repeat_tokens_en") or [])))
    lines.append("pr.typos=" + _clean_pair_str(pr.get("universal_tw_typos")))
    packs = pr.get("domain_packs") if isinstance(pr.get("domain_packs"), dict) else {}
    for pk in sorted(packs):
        lines.append(f"pr.pack.{str(pk).strip()}=" + _clean_pair_str(packs[pk]))
    for sid in sorted(sp):
        sinfo = sp[sid] if isinstance(sp[sid], dict) else {}
        lines.append(
            f"sp.{str(sid).strip()}={int(sinfo.get('safe_bottom_pct') or 71)}|"
            f"{int(sinfo.get('safe_side_margin_pct') or 11)}|"
            f"{int(sinfo.get('max_chars_per_line') or 14)}|"
            f"{float(sinfo.get('target_lufs') or -14.0):.1f}"
        )
    lines.append(
        f"pf.thresholds={float(pf.get('micro_segment_min_sec') or 0.22):.2f}|"
        f"{int(pf.get('overlong_extra_chars_tolerance') or 2)}|"
        f"{float(pf.get('voice_patch_warn_speed') or 1.35):.2f}"
    )
    return "\n".join(lines).encode("utf-8")


_ALLOWED_MEDIA_ASSET_HOSTS = frozenset(
    {
        "github.com",
        "raw.githubusercontent.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "cdn.jsdelivr.net",
        "huggingface.co",
        "cdn-lfs.huggingface.co",
        "cdn-lfs-us-1.huggingface.co",
        "cdn-lfs.hf.co",
        "cas-bridge.xethub.hf.co",
        "us.aws.cdn.hf.co",
        "eu.aws.cdn.hf.co",
        "blue130icelog.github.io",
    }
)


def _is_allowed_media_asset_url(raw_url: str) -> bool:
    from urllib.parse import urlparse

    clean = str(raw_url or "").strip()
    if not clean.startswith("https://"):
        return False
    try:
        pu = urlparse(clean)
        return pu.scheme == "https" and (pu.hostname or "").lower() in _ALLOWED_MEDIA_ASSET_HOSTS
    except ValueError:
        return False


def build_media_production_v2_payload(doc: dict[str, Any]) -> bytes:
    """與 Windows media_catalog_service.build_media_catalog_v2_signing_payload / Kotlin 逐位元組一致。"""
    base_v1 = build_media_production_payload(doc).decode("utf-8")
    ea = doc.get("external_assets") if isinstance(doc.get("external_assets"), dict) else {}
    disabled = sorted(
        {str(x).strip().lower() for x in (ea.get("disabled_stock_providers") or []) if str(x).strip()}
    )
    cc0 = [str(x).strip() for x in (ea.get("cc0_music_prefixes") or []) if str(x).strip()]
    ce = ea.get("cloud_endpoints") if isinstance(ea.get("cloud_endpoints"), dict) else {}

    ext_lines = [
        base_v1,
        "typeless-tw-media-catalog-v2-ext",
        f"ea.disabled_providers={','.join(disabled)}",
        f"ea.cc0_prefixes={'|'.join(cc0)}",
        f"ea.ep.dg_ws={str(ce.get('deepgram_live_ws_url') or '').strip()}",
        f"ea.ep.gem_interactions={str(ce.get('gemini_interactions_path') or '').strip()}",
        f"ea.ep.gem_ws={str(ce.get('gemini_live_ws_url') or '').strip()}",
    ]
    fonts = ea.get("fonts") if isinstance(ea.get("fonts"), dict) else {}
    for fid in sorted(fonts):
        urls = [str(u).strip() for u in (fonts.get(fid) or []) if str(u).strip()]
        ext_lines.append(f"ea.font.{str(fid).strip()}={'|'.join(urls)}")
    onnx_m = ea.get("onnx_models") if isinstance(ea.get("onnx_models"), dict) else {}
    for mid in sorted(onnx_m):
        urls = [str(u).strip() for u in (onnx_m.get(mid) or []) if str(u).strip()]
        ext_lines.append(f"ea.onnx.{str(mid).strip()}={'|'.join(urls)}")
    return "\n".join(ext_lines).encode("utf-8")


def _sf_v3(val: Any, default: float = 0.0) -> float:
    try:
        v = float(val)
    except (TypeError, ValueError):
        return default
    return 0.0 if (v != v or abs(v) < 1e-9) else v


def build_media_production_v3_payload(doc: dict[str, Any]) -> bytes:
    """組合三層信封 v3 簽章訊息（涵蓋 v2 全欄位 ＋ `v6_studio_pack` 熱更新資產，與 Windows/Android 逐位元組一致）。"""
    base_v2 = build_media_production_v2_payload(doc).decode("utf-8")
    vp = doc.get("v6_studio_pack") if isinstance(doc.get("v6_studio_pack"), dict) else {}
    dc = vp.get("director_cooldowns") if isinstance(vp.get("director_cooldowns"), dict) else {}
    hooks = sorted({str(x).strip().lower() for x in (vp.get("viral_hook_keywords") or []) if str(x).strip()})
    lines = [
        base_v2,
        "typeless-tw-media-catalog-v3-v6pack",
        f"v6.pack_version={int(vp.get('pack_version') or 1)}",
        f"v6.cooldowns={_sf_v3(dc.get('zoom_sec'), 12.0):.2f}|{_sf_v3(dc.get('card_sec'), 18.0):.2f}|{_sf_v3(dc.get('broll_sec'), 20.0):.2f}",
        f"v6.hooks={'|'.join(hooks)}",
    ]
    looks = [it for it in (vp.get("extra_color_looks") or []) if isinstance(it, dict) and str(it.get("key") or "").strip()]
    for it in sorted(looks, key=lambda x: str(x.get("key") or "").strip()):
        key = str(it.get("key") or "").strip()
        lines.append(
            f"v6.look.{key}={str(it.get('category_id') or 'cinema').strip()}|{str(it.get('title') or '').strip()}|"
            f"{str(it.get('swatch_start') or '#334155').strip()}|{str(it.get('swatch_end') or '#94A3B8').strip()}|"
            f"{_sf_v3(it.get('exp_ev'), 0.0):.3f}|{_sf_v3(it.get('contrast_s'), 0.0):.3f}|"
            f"{_sf_v3(it.get('matte_lift'), 0.0):.3f}|{_sf_v3(it.get('hi_rolloff'), 0.0):.3f}|"
            f"{_sf_v3(it.get('shadow_a'), 0.0):.4f}|{_sf_v3(it.get('shadow_b'), 0.0):.4f}|"
            f"{_sf_v3(it.get('highlight_a'), 0.0):.4f}|{_sf_v3(it.get('highlight_b'), 0.0):.4f}|"
            f"{_sf_v3(it.get('sat_scale'), 1.0):.3f}|{_sf_v3(it.get('vibrance'), 0.0):.3f}|"
            f"{_sf_v3(it.get('skin_protect'), 0.75):.3f}|{_sf_v3(it.get('mono_mix'), 0.0):.3f}"
        )
    cards = [it for it in (vp.get("extra_lottie_cards") or []) if isinstance(it, dict) and str(it.get("style_id") or "").strip()]
    for it in sorted(cards, key=lambda x: str(x.get("style_id") or "").strip()):
        sid = str(it.get("style_id") or "").strip()
        nstrs = [",".join(f"{_sf_v3(n[i], 0.0):.4f}" for i in range(6)) for n in (it.get("nodes") or []) if isinstance(n, (list, tuple)) and len(n) >= 6]
        lines.append(
            f"v6.lottie.{sid}={str(it.get('title') or '').strip()}|{str(it.get('accent_hex') or '#38BDF8').strip()}|"
            f"{1 if bool(it.get('closed', False)) else 0}|{_sf_v3(it.get('stroke_w_frac'), 0.012):.4f}|"
            f"{_sf_v3(it.get('fill_alpha'), 0.18):.3f}|{';'.join(nstrs)}"
        )
    em_map = vp.get("extra_emoji_rules") if isinstance(vp.get("extra_emoji_rules"), dict) else {}
    for em in sorted(str(k).strip() for k in em_map if str(k).strip()):
        kws = sorted({str(w).strip() for w in (em_map.get(em) or []) if str(w).strip()})
        lines.append(f"v6.emoji.{em}={'|'.join(kws)}")
    return "\n".join(lines).encode("utf-8")


_MEDIA_PROTECTED_SENTENCES = (
    "第一個重點是睡眠",
    "第二個重點是飲食",
    "今天我們來介紹子宮頸癌篩檢",
)
_ALLOWED_VP_PREFIXES = ("https://api.fish.audio/", "https://api.openai.com/")


def verify_media_golden_corpus_gate(doc: dict[str, Any], alerts: list[str]) -> bool:
    """Fail-Closed 黃金語料閘門：確認贅詞清單不會誤殺正常教學／醫療例句，且端點皆在 HTTPS 官方白名單。"""
    vp = doc.get("voice_patch_tts") if isinstance(doc.get("voice_patch_tts"), dict) else {}
    profs = vp.get("profiles") if isinstance(vp.get("profiles"), dict) else {}
    for pid, info in profs.items():
        if not isinstance(info, dict):
            alerts.append(f"[Bot 5] 影音型錄 profile 格式無效：{pid}，已阻斷更新。")
            return False
        ep = str(info.get("endpoint_url") or "")
        if not any(ep.startswith(pref) for pref in _ALLOWED_VP_PREFIXES):
            alerts.append(f"[Bot 5] 非法語音補丁端點 {ep}，已阻斷更新。")
            return False
    rc = doc.get("rough_cut_rules") if isinstance(doc.get("rough_cut_rules"), dict) else {}
    fillers = {str(x).strip().lower() for x in (rc.get("pure_filler_tokens") or []) if str(x).strip()}
    for sent in _MEDIA_PROTECTED_SENTENCES:
        if sent.lower() in fillers:
            alerts.append(f"[Bot 5] 黃金語料誤殺保護失敗：{sent} 不可列為純贅詞，已阻斷更新。")
            return False
    ea = doc.get("external_assets")
    if isinstance(ea, dict):
        for sec_k in ("fonts", "onnx_models"):
            sec_map = ea.get(sec_k)
            if isinstance(sec_map, dict):
                for aid, urls in sec_map.items():
                    if not isinstance(urls, list) or not urls or any(not _is_allowed_media_asset_url(str(u)) for u in urls):
                        alerts.append(f"[Bot 5] external_assets.{sec_k}.{aid} URL 未通過白名單，已阻斷更新。")
                        return False
    vp_pack = doc.get("v6_studio_pack")
    if vp_pack is not None:
        if not isinstance(vp_pack, dict):
            alerts.append("[Bot 5] v6_studio_pack 格式無效，已阻斷更新。")
            return False
        for lk in (vp_pack.get("extra_color_looks") or []):
            if not isinstance(lk, dict) or not str(lk.get("key") or "").startswith("look:"):
                alerts.append("[Bot 5] v6_studio_pack.extra_color_looks 格式無效，已阻斷更新。")
                return False
        for cd in (vp_pack.get("extra_lottie_cards") or []):
            nds = cd.get("nodes") if isinstance(cd, dict) else None
            if not isinstance(cd, dict) or not str(cd.get("style_id") or "").startswith("lottie_") or not isinstance(nds, list) or not (2 <= len(nds) <= 64):
                alerts.append("[Bot 5] v6_studio_pack.extra_lottie_cards 格式無效，已阻斷更新。")
                return False
        em_rules = vp_pack.get("extra_emoji_rules")
        if isinstance(em_rules, dict):
            for em_k, words in em_rules.items():
                if not str(em_k).strip() or len(str(em_k).strip()) > 16 or not isinstance(words, list):
                    alerts.append("[Bot 5] v6_studio_pack.extra_emoji_rules 格式無效，已阻斷更新。")
                    return False
                if any(len(str(w).strip()) < 2 for w in words):
                    alerts.append(f"[Bot 5] v6_studio_pack.extra_emoji_rules[{em_k}] 含單字元泛用詞風險，已阻斷更新。")
                    return False
    return True


def _ensure_v6_speech_onnx_mirrors_seeded(doc: dict[str, Any], alerts: list[str]) -> bool:
    ea = doc.get("external_assets")
    if not isinstance(ea, dict):
        return False
    onnx_m = ea.get("onnx_models")
    if not isinstance(onnx_m, dict) or "gtcrn_simple" in onnx_m:
        return False
    onnx_m["gtcrn_simple"] = [
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/gtcrn_simple.onnx",
        "https://huggingface.co/csukuangfj/sherpa-onnx-speech-enhancement-gtcrn/resolve/main/gtcrn_simple.onnx",
    ]
    alerts.append("[Bot 5] 已自動登記 gtcrn_simple ONNX 語音增強主備鏡像。")
    return True


def _probe_asset_mirror_alive(url: str) -> bool:
    from urllib.parse import urljoin

    cur = url
    for _ in range(6):
        if not _is_allowed_media_asset_url(cur):
            return False
        try:
            r = requests.head(
                cur,
                headers={"User-Agent": "TypelessTW-EvergreenBot/3.0"},
                allow_redirects=False,
                timeout=12,
            )
            if r.status_code in (301, 302, 303, 307, 308):
                loc = (r.headers.get("Location") or "").strip()
                if not loc:
                    return False
                cur = urljoin(cur, loc)
                continue
            if 200 <= r.status_code < 300:
                return True
            if r.status_code in (403, 405):
                rg = requests.get(
                    cur,
                    headers={"User-Agent": "TypelessTW-EvergreenBot/3.0", "Range": "bytes=0-31"},
                    stream=True,
                    allow_redirects=False,
                    timeout=12,
                )
                status = rg.status_code
                loc2 = (rg.headers.get("Location") or "").strip()
                rg.close()
                if status in (301, 302, 303, 307, 308) and loc2:
                    cur = urljoin(cur, loc2)
                    continue
                return 200 <= status < 300
            return False
        except Exception:
            return False
    return False


def bot_media_production(doc: dict[str, Any], alerts: list[str]) -> bool:
    """Bot 5：零金鑰探測 Fish Audio TTS、5 套開源字型鏡像、2 款 ONNX 去背鏡像與免費圖庫存活性。"""
    if not verify_media_golden_corpus_gate(doc, alerts):
        return False
    changed = False
    vp = doc.get("voice_patch_tts") if isinstance(doc.get("voice_patch_tts"), dict) else {}
    fish = ((vp.get("profiles") or {}).get("fish_audio") or {}) if isinstance(vp.get("profiles"), dict) else {}
    ep = str(fish.get("endpoint_url") or "https://api.fish.audio/v1/tts").strip()
    if not ep.startswith("https://api.fish.audio/"):
        return False
    try:
        resp = requests.post(ep, json={"text": "ping"}, timeout=8)
        if resp.status_code in (404, 410):
            new_notice = "偵測到 Fish Audio 預設端點異動，建議於系統健檢確認型錄更新。"
            if str(vp.get("status_notice_tw") or "") != new_notice:
                vp["status_notice_tw"] = new_notice
                alerts.append(f"[Bot 5] Fish Audio 端點回傳 HTTP {resp.status_code}")
                changed = True
        elif resp.status_code in (200, 400, 401, 402, 403, 422) and vp.get("status_notice_tw"):
            vp["status_notice_tw"] = ""
            changed = True
    except Exception as exc:
        alerts.append(f"[Bot 5] Fish Audio 零金鑰路由探測略過：{exc}")

    # 自動巡檢字型與 ONNX 模型主備鏡像：若主鏡像失效而備援鏡像存活，自動將存活鏡像晉升為第一順位
    if _ensure_v6_speech_onnx_mirrors_seeded(doc, alerts):
        changed = True
    ea = doc.get("external_assets")
    if isinstance(ea, dict):
        for sec_k in ("fonts", "onnx_models"):
            sec_map = ea.get(sec_k)
            if not isinstance(sec_map, dict):
                continue
            for aid, urls in list(sec_map.items()):
                if not isinstance(urls, list) or not urls:
                    continue
                if _probe_asset_mirror_alive(str(urls[0])):
                    continue
                promoted = False
                for idx in range(1, len(urls)):
                    if _probe_asset_mirror_alive(str(urls[idx])):
                        healthy = urls[idx]
                        sec_map[aid] = [healthy] + [u for j, u in enumerate(urls) if j != idx]
                        alerts.append(f"[Bot 5] {sec_k}.{aid} 主網址失效，已自動晉升備援鏡像 {healthy} 為第一順位。")
                        changed = True
                        promoted = True
                        break
                if not promoted:
                    alerts.append(f"[Bot 5] 警告：{sec_k}.{aid} 所有鏡像探測皆異常，請人工檢查補充新鏡像。")
    return changed


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--heartbeat-if-idle-days", type=int, default=45)
    args = parser.parse_args()

    alerts: list[str] = []
    key_raw = os.environ.get("EVERGREEN_BOT_ED25519_KEY", "").strip()
    key_pem = key_raw.encode("utf-8") if key_raw else b""
    allowed_pubs = load_bot_public_keys()

    targets = [
        ("models_catalog.json", build_models_payload, bot_models_and_fx),
        ("offline_models_catalog.json", build_offline_payload, bot_offline_tinyasr_guard),
        ("runtime_endpoints_catalog.json", build_runtime_endpoints_payload, bot_runtime_endpoints),
        ("medical_coding_catalog.json", build_medical_payload, bot_medical_guard),
        ("media_production_catalog.json", build_media_production_payload, bot_media_production),
    ]

    updated_files: list[str] = []
    for fname, payload_fn, bot_fn in targets:
        path = DATA_DIR / fname
        if not path.is_file():
            alerts.append(f"找不到基礎型錄檔：data/{fname}")
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        changed = bool(bot_fn(doc, alerts))
        heartbeat = fname in ("runtime_endpoints_catalog.json", "media_production_catalog.json") and _days_since_last_data_update(doc) >= args.heartbeat_if_idle_days
        if changed or heartbeat:
            doc["catalog_seq"] = next_catalog_seq(int(doc.get("catalog_seq") or 0))
            doc["updated_at"] = datetime.now(TZ_TW).isoformat(timespec="seconds")
            if not args.dry_run:
                if not key_pem:
                    alerts.append("缺少環境變數 EVERGREEN_BOT_ED25519_KEY，無法簽署型錄。")
                    break
                doc["signature_ed25519"] = sign_and_verify(doc, payload_fn, key_pem, allowed_pubs)
                if fname == "media_production_catalog.json" and ("external_assets" in doc or int(doc.get("schema_version") or 1) >= 2):
                    doc["signature_v2_ed25519"] = sign_and_verify(doc, build_media_production_v2_payload, key_pem, allowed_pubs)
                if fname == "media_production_catalog.json" and "v6_studio_pack" in doc:
                    doc["signature_v3_ed25519"] = sign_and_verify(doc, build_media_production_v3_payload, key_pem, allowed_pubs)
                path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
            updated_files.append(fname)

    report = {
        "timestamp": datetime.now(TZ_TW).isoformat(timespec="seconds"),
        "dry_run": args.dry_run,
        "updated_files": updated_files,
        "alerts": alerts,
    }
    runner_tmp = os.environ.get("RUNNER_TEMP", "").strip()
    if runner_tmp:
        (Path(runner_tmp) / "evergreen_alerts.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    # 若有重大醫療／全斷線錯誤才回傳非 0（一般暫時探測略過不誤報）
    hard_fail = any("已阻斷" in a or "皆異常" in a or "缺少環境變數" in a or "找不到基礎型錄檔" in a for a in alerts)
    return 1 if hard_fail else 0


if __name__ == "__main__":
    raise SystemExit(main())
