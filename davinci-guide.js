/* Typeless TW — DaVinci Resolve 旗艦影音實戰工坊互動腳本（零外部依賴、零原生彈窗、完全本機運行） */
(function (global) {
  'use strict';

  var STORAGE_THEME = 'ttw_web_theme';
  var STORAGE_MODE = 'ttw_dvr_guide_mode';
  var STORAGE_LANG = 'ttw_dvr_ui_lang';
  var STORAGE_ROUTE = 'ttw_dvr_route';
  var STORAGE_CHECKS = 'ttw_davinci_checklist_v1';
  var STORAGE_CAMERA = 'ttw_dvr_camera_preset';
  var STORAGE_PLATFORM = 'ttw_dvr_platform_preset';

  var ROUTE_META = {
    express: { title: '日常快出片路線', mins: 5, hint: '適合 Reels、Shorts 與每週口播：在 Typeless TW 完成全部包裝直接出片。' },
    flagship: { title: '達文西分層精修路線', mins: 15, hint: '適合旗艦長片與品牌片：Typeless TW 粗剪分層直推，DaVinci Studio 調色與聲音 AI 收尾。' },
    autopilot: { title: 'AI 自動化玩家路線', mins: 20, hint: '結合 MCP 自然語言控制與 MotionVFX Power Bin 模板庫，批次排字卡與填文案。' }
  };

  var STAGE_DETAILS = {
    capture: {
      dos: [
        '使用 Typeless TW 懸浮提詞撰寫口播稿並跟著聲音自動捲動開拍。',
        '外拍或診間改用 Android 內建提詞錄影相機，確保視線自然看鏡頭。',
        '全片固定使用 48kHz 音訊與一致幀率（29.97 或 30 fps），避免剪後微飄。'
      ],
      skips: [
        '不要在提詞機裡死背整篇逐字稿；善用口語重講對齊功能，唸錯直接重唸一句。',
        '不要在手機與相機混用不同 Log 格式，降低進 DaVinci 還原色彩的步驟。'
      ]
    },
    roughcut: {
      dos: [
        '手機外拍專案可先透過個人雲端硬碟接力回 Windows 七大工作區續剪。',
        '使用講稿對齊自動刪除 NG 重唸與長氣口，完成台灣繁中三層校稿與斷句。',
        '雙機位音軌自動同步、章節標記與局部放大關鍵幀皆可於此階段完成。'
      ],
      skips: [
        '決定進 DaVinci Color 頁調色時，不必重複調整基礎調光或硬烤 LUT。',
        '不要輸出成一般有損 MP4 再丟進 DaVinci 二次壓縮，應改走分層匯出包。'
      ]
    },
    handoff: {
      dos: [
        '於 Windows 版點選「匯出 DaVinci 專業分層包」或「匯出並直推 Resolve」。',
        '需要保留 37 款動態字卡與人物後方三明治時，預設選用 Apple ProRes 4444。',
        '開啟「複製輕量外連素材至分層包資料夾」，原片大檔維持原路徑零複製。'
      ],
      skips: [
        '不要在未開啟 External scripting using: Local 時重複按直推按鈕。',
        '不要搬動或刪除分層包內的 media 資料夾，以免出現 Media Offline。'
      ]
    },
    resolve: {
      dos: [
        '在 Fairlight Mixer 將 Voice Isolation 與 Dialogue Leveler 掛在 A1 整軌 Track FX。',
        '在 Color 頁全選片段，滑鼠中鍵套用個人 PowerGrade 一次完成調色與微美顏。',
        '善用 AI_MotionVFX Power Bin 搭配自動化腳本或 MCP 批次排入字卡並填字。'
      ],
      skips: [
        '切勿在 Edit 頁對 100 段切碎的人聲逐段開啟去雜音，會大幅拖慢算圖。',
        'Face Refinement 磨皮強度不要超過 0.30，Voice Isolation 不要直接拉到 100%。'
      ]
    }
  };

  var CAMERA_PROFILES = {
    rec709: {
      label: '一般相機／手機直出 (Rec.709)',
      inCs: 'Rec.709（免掛 CST）',
      inGamma: 'Gamma 2.4 / Rec.709',
      outCs: 'Rec.709',
      outGamma: 'Rec.709-A（Mac）/ Gamma 2.4（Win）',
      tone: '不需轉換色彩空間，直接以節點微調曝光、白平衡與膚色即可。'
    },
    apple_log: {
      label: 'iPhone Apple Log',
      inCs: 'Rec.2020',
      inGamma: 'Apple Log',
      outCs: 'Rec.709',
      outGamma: 'Gamma 2.4（跨平台最穩定）',
      tone: '開啟 DaVinci Tone Mapping，Saturation Compression 建議 0.90。'
    },
    slog3: {
      label: 'Sony S-Log3 / S-Gamut3.Cine',
      inCs: 'Sony S-Gamut3.Cine',
      inGamma: 'Sony S-Log3',
      outCs: 'Rec.709',
      outGamma: 'Gamma 2.4',
      tone: 'Tone Mapping 選 DaVinci，將曝光調整置於 CST 前一個節點以保留高光動態。'
    },
    dlog_m: {
      label: 'DJI D-Log M',
      inCs: 'Rec.709（搭配官方 D-Log M LUT）',
      inGamma: 'DJI D-Log M → Rec.709',
      outCs: 'Rec.709',
      outGamma: 'Gamma 2.4',
      tone: 'DJI D-Log M 建議先套官方免費還原 LUT，再串接微美顏與風格節點。'
    }
  };

  var PLATFORM_PROFILES = {
    yt_4k: {
      label: 'YouTube 4K 橫片 (16:9)',
      format: 'MP4 / H.265 (HEVC)',
      res: '3840 × 2160 · 原片幀率（29.97 / 30 fps）',
      bitrate: '40,000 – 50,000 Kbps（限制上限）',
      colorTag: 'Color Space Tag: Rec.709 / Gamma Tag: Rec.709-A',
      audio: 'AAC 320 Kbps · 48kHz · -14 LUFS（True Peak -1.0 dBTP）'
    },
    reels_916: {
      label: 'IG Reels / YouTube Shorts (9:16)',
      format: 'MP4 / H.264（高相容）',
      res: '1080 × 1920 · 30 fps',
      bitrate: '18,000 – 25,000 Kbps',
      colorTag: 'Color Space Tag: Rec.709 / Gamma Tag: Rec.709',
      audio: 'AAC 320 Kbps · 48kHz · -14 LUFS（人聲響度集中）'
    },
    master_prores: {
      label: '高畫質母帶歸檔（永久保存）',
      format: 'QuickTime / Apple ProRes 422 HQ',
      res: '原片解析度（不降轉）',
      bitrate: 'VBR 視覺無損（依幀率自動配置）',
      colorTag: '與時間軸色彩管理一致（Rec.709）',
      audio: 'Linear PCM 24-bit · 48kHz · 未壓縮'
    }
  };

  var MCP_CONFIG_JSON = [
    '{',
    '  "mcpServers": {',
    '    "davinci-resolve": {',
    '      "command": "npx",',
    '      "args": ["-y", "davinci-resolve-mcp"]',
    '    }',
    '  }',
    '}'
  ].join('\n');

  var INSPECTOR_PY = [
    '"""Typeless TW — DaVinci Resolve MotionVFX 內部文字參數探測器。',
    '放置位置：DaVinci Resolve Support/Fusion/Scripts/Edit/',
    '使用方式：於時間軸選取或放置 MotionVFX 字卡後，由 Workspace → Scripts → Edit 執行。',
    '"""',
    'import os',
    'import sys',
    'from pathlib import Path',
    '',
    '',
    'def _ensure_resolve_api_path():',
    '    candidates = []',
    '    env_dir = os.environ.get("RESOLVE_SCRIPT_API", "").strip()',
    '    if env_dir:',
    '        candidates.append(Path(env_dir) / "Modules")',
    '    candidates.append(Path(r"C:\\ProgramData\\Blackmagic Design\\DaVinci Resolve\\Support\\Developer\\Scripting\\Modules"))',
    '    candidates.append(Path("/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting/Modules"))',
    '    for mod_dir in candidates:',
    '        if mod_dir.exists() and str(mod_dir) not in sys.path:',
    '            sys.path.insert(0, str(mod_dir))',
    '',
    '',
    '_ensure_resolve_api_path()',
    'import DaVinciResolveScript as dvr_script',
    '',
    '',
    'def inspect_motionvfx_timeline():',
    '    resolve = dvr_script.scriptapp("Resolve")',
    '    if resolve is None:',
    '        print("無法連線 DaVinci Resolve Studio，請先開啟 External scripting using: Local")',
    '        return',
    '    pm = resolve.GetProjectManager()',
    '    proj = pm.GetCurrentProject() if pm else None',
    '    tl = proj.GetCurrentTimeline() if proj else None',
    '    if tl is None:',
    '        print("尚未開啟任何時間軸")',
    '        return',
    '    print(f"=== 掃描時間軸：{tl.GetName()} ===")',
    '    for track_idx in range(1, int(tl.GetTrackCount("video")) + 1):',
    '        items = tl.GetItemListInTrack("video", track_idx) or []',
    '        for item in items:',
    '            if int(item.GetFusionCompCount() or 0) <= 0:',
    '                continue',
    '            comp = item.GetFusionCompByIndex(1)',
    '            tools = comp.GetToolList(False) or {}',
    '            print(f"\\n[V{track_idx}] 片段：{item.GetName()}")',
    '            for tool in tools.values():',
    '                reg_id = tool.GetAttrs().get("TOOLS_RegID", "")',
    '                if "Text" in str(reg_id) or "Macro" in str(reg_id) or "Group" in str(reg_id):',
    '                    print(f"  - 節點：{tool.GetName()} ({reg_id})")',
    '                    inputs = tool.GetInputList() or {}',
    '                    for inp in inputs.values():',
    '                        in_id = inp.GetAttrs().get("INPS_ID", "")',
    '                        if "Text" in str(in_id) or "Title" in str(in_id) or "Font" in str(in_id):',
    '                            print(f"      * {in_id} = {tool.GetInput(in_id, 0)!r}")',
    '',
    '',
    'if __name__ == "__main__":',
    '    inspect_motionvfx_timeline()',
    ''
  ].join('\n');

  var AUTOPLACE_PY = [
    '"""Typeless TW — Power Bin AI_MotionVFX 批次排卡與自動填寫中文文案腳本。',
    '前置步驟：於 Power Bins 建立 AI_MotionVFX 資料夾，開新專案時將該資料夾拖進 Master Media Pool 即可讓 API 檢索。',
    '"""',
    'import os',
    'import sys',
    'from pathlib import Path',
    '',
    '',
    'def _ensure_resolve_api_path():',
    '    candidates = []',
    '    env_dir = os.environ.get("RESOLVE_SCRIPT_API", "").strip()',
    '    if env_dir:',
    '        candidates.append(Path(env_dir) / "Modules")',
    '    candidates.append(Path(r"C:\\ProgramData\\Blackmagic Design\\DaVinci Resolve\\Support\\Developer\\Scripting\\Modules"))',
    '    candidates.append(Path("/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting/Modules"))',
    '    for mod_dir in candidates:',
    '        if mod_dir.exists() and str(mod_dir) not in sys.path:',
    '            sys.path.insert(0, str(mod_dir))',
    '',
    '',
    '_ensure_resolve_api_path()',
    'import DaVinciResolveScript as dvr_script',
    '',
    'PLANS = [',
    '    {"template": "01_主標題", "start_sec": 2.0, "duration_sec": 4.0, "text": "核心重點開場", "input_id": "StyledText"},',
    '    {"template": "02_重點金句卡", "start_sec": 12.5, "duration_sec": 3.5, "text": "三個立刻能用的做法", "input_id": "StyledText"},',
    ']',
    '',
    '',
    'def find_clip_by_name(folder, target_name):',
    '    if folder is None:',
    '        return None',
    '    for clip in folder.GetClipList() or []:',
    '        if target_name.lower() in str(clip.GetName()).lower():',
    '            return clip',
    '    for sub in folder.GetSubFolderList() or []:',
    '        hit = find_clip_by_name(sub, target_name)',
    '        if hit is not None:',
    '            return hit',
    '    return None',
    '',
    '',
    'def run_auto_place(plans=PLANS, track_index=2):',
    '    resolve = dvr_script.scriptapp("Resolve")',
    '    if resolve is None:',
    '        print("無法連線 DaVinci Resolve Studio，請先開啟 External scripting using: Local")',
    '        return',
    '    pm = resolve.GetProjectManager()',
    '    proj = pm.GetCurrentProject() if pm else None',
    '    tl = proj.GetCurrentTimeline() if proj else None',
    '    mp = proj.GetMediaPool() if proj else None',
    '    if proj is None or tl is None or mp is None:',
    '        print("請先於 DaVinci Resolve 開啟一個專案與時間軸")',
    '        return',
    '    fps = float(tl.GetSetting("timelineFrameRate") or 30.0)',
    '    for row in plans:',
    '        clip = find_clip_by_name(mp.GetRootFolder(), row["template"])',
    '        if clip is None:',
    '            print(f"找不到模板：{row[\'template\']}（請確認已將 Power Bin AI_MotionVFX 拖入目前專案 Master Media Pool）")',
    '            continue',
    '        rec_frame = int(round(float(row["start_sec"]) * fps))',
    '        dur_frames = max(12, int(round(float(row["duration_sec"]) * fps)))',
    '        added = mp.AppendToTimeline([{',
    '            "mediaPoolItem": clip,',
    '            "startFrame": 0,',
    '            "endFrame": dur_frames,',
    '            "trackIndex": int(track_index),',
    '            "recordFrame": rec_frame,',
    '        }])',
    '        if added and int(added[0].GetFusionCompCount() or 0) > 0:',
    '            comp = added[0].GetFusionCompByIndex(1)',
    '            target_input = str(row.get("input_id") or "StyledText")',
    '            text_tools = list((comp.GetToolList(False, "TextPlus") or {}).values())',
    '            if text_tools:',
    '                text_tools[0].SetInput(target_input, str(row["text"]), 0)',
    '            print(f"已排入 V{track_index} @ {row[\'start_sec\']}s：{row[\'text\']}")',
    '',
    '',
    'if __name__ == "__main__":',
    '    run_auto_place()',
    ''
  ].join('\n');

  var FUSION_SETTING = [
    '{',
    '  Tools = ordered() {',
    '    TypelessEditorialCard = MacroOperator {',
    '      Inputs = ordered() {',
    '        MainText = InstanceInput { SourceOp = "TitleText", Source = "StyledText", Name = "主標題文字", },',
    '        MainFont = InstanceInput { SourceOp = "TitleText", Source = "Font", Name = "字型（建議 Noto Sans TC）", },',
    '        MainSize = InstanceInput { SourceOp = "TitleText", Source = "Size", Name = "文字大小", Default = 0.068, },',
    '        AccentColor = InstanceInput { SourceOp = "AccentBar", Source = "TopLeftRed", Name = "品牌飾條色彩", ControlGroup = 1, },',
    '      },',
    '      Outputs = {',
    '        MainOutput1 = InstanceOutput { SourceOp = "CardMerge", Source = "Output", },',
    '      },',
    '      Tools = ordered() {',
    '        CardMask = RectangleMask {',
    '          Inputs = {',
    '            MaskWidth = Input { Value = 1920, },',
    '            MaskHeight = Input { Value = 1080, },',
    '            Center = Input { Value = { 0.5, 0.18 }, },',
    '            Width = Input { Value = 0.64, },',
    '            Height = Input { Value = 0.13, },',
    '            CornerRadius = Input { Value = 0.24, },',
    '          },',
    '        },',
    '        CardBG = Background {',
    '          Inputs = {',
    '            Width = Input { Value = 1920, },',
    '            Height = Input { Value = 1080, },',
    '            TopLeftRed = Input { Value = 0.078, },',
    '            TopLeftGreen = Input { Value = 0.086, },',
    '            TopLeftBlue = Input { Value = 0.102, },',
    '            TopLeftAlpha = Input { Value = 0.88, },',
    '            EffectMask = Input { SourceOp = "CardMask", Source = "Mask", },',
    '          },',
    '        },',
    '        BarMask = RectangleMask {',
    '          Inputs = {',
    '            MaskWidth = Input { Value = 1920, },',
    '            MaskHeight = Input { Value = 1080, },',
    '            Center = Input { Value = { 0.195, 0.18 }, },',
    '            Width = Input { Value = 0.0065, },',
    '            Height = Input { Value = 0.088, },',
    '            CornerRadius = Input { Value = 0.45, },',
    '          },',
    '        },',
    '        AccentBar = Background {',
    '          Inputs = {',
    '            Width = Input { Value = 1920, },',
    '            Height = Input { Value = 1080, },',
    '            TopLeftRed = Input { Value = 0.345, },',
    '            TopLeftGreen = Input { Value = 0.314, },',
    '            TopLeftBlue = Input { Value = 0.925, },',
    '            EffectMask = Input { SourceOp = "BarMask", Source = "Mask", },',
    '          },',
    '        },',
    '        TitleText = TextPlus {',
    '          Inputs = {',
    '            GlobalOut = Input { Value = 150, },',
    '            Width = Input { Value = 1920, },',
    '            Height = Input { Value = 1080, },',
    '            StyledText = Input { Value = "關鍵結論重點", },',
    '            Font = Input { Value = "Noto Sans TC", },',
    '            Style = Input { Value = "Bold", },',
    '            Size = Input { Value = 0.068, },',
    '            Center = Input { Value = { 0.505, 0.18 }, },',
    '          },',
    '        },',
    '        BarMerge = Merge { Inputs = { Background = Input { SourceOp = "CardBG", Source = "Output", }, Foreground = Input { SourceOp = "AccentBar", Source = "Output", }, }, },',
    '        CardMerge = Merge { Inputs = { Background = Input { SourceOp = "BarMerge", Source = "Output", }, Foreground = Input { SourceOp = "TitleText", Source = "Output", }, }, },',
    '      },',
    '    },',
    '  },',
    '}',
    ''
  ].join('\n');

  var ASSETS_MAP = {
    mcp_json: { filename: 'davinci_mcp_config.json', content: MCP_CONFIG_JSON, mime: 'application/json;charset=utf-8' },
    inspector_py: { filename: 'Typeless_MotionVFX_Inspector.py', content: INSPECTOR_PY, mime: 'text/x-python;charset=utf-8' },
    autoplace_py: { filename: 'Typeless_MotionVFX_AutoPlace.py', content: AUTOPLACE_PY, mime: 'text/x-python;charset=utf-8' },
    fusion_setting: { filename: 'Typeless_Editorial_Card.setting', content: FUSION_SETTING, mime: 'text/plain;charset=utf-8' }
  };

  function readStore(k, fallback) {
    try {
      var v = global.localStorage ? global.localStorage.getItem(k) : null;
      return v !== null && v !== '' ? v : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStore(k, v) {
    try {
      if (global.localStorage) global.localStorage.setItem(k, String(v));
    } catch (_) {}
  }

  function applyTheme(theme) {
    var eff = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', eff);
    var meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', eff === 'dark' ? '#111827' : '#ffffff');
    var btn = document.getElementById('themeToggleBtn');
    if (btn) btn.textContent = eff === 'dark' ? '淺色模式' : '深色模式';
  }

  function applyMode(mode) {
    var eff = mode === 'cheatsheet' ? 'cheatsheet' : 'full';
    document.body.setAttribute('data-guide-mode', eff);
    writeStore(STORAGE_MODE, eff);
    var btn = document.getElementById('modeToggleBtn');
    if (btn) btn.textContent = eff === 'cheatsheet' ? '切回完整教學' : '極簡速查模式';
    document.querySelectorAll('[data-mode-btn]').forEach(function (el) {
      var active = el.getAttribute('data-mode-btn') === eff;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    try {
      var url = new URL(global.location.href);
      if (eff === 'cheatsheet') url.searchParams.set('mode', 'cheatsheet');
      else url.searchParams.delete('mode');
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch (_) {}
  }

  function applyUiLang(lang) {
    var eff = (lang === 'en' || lang === 'zh') ? lang : 'dual';
    writeStore(STORAGE_LANG, eff);
    document.querySelectorAll('[data-ui-lang-btn]').forEach(function (el) {
      var active = el.getAttribute('data-ui-lang-btn') === eff;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-dvr-en][data-dvr-zh]').forEach(function (el) {
      var en = el.getAttribute('data-dvr-en') || '';
      var zh = el.getAttribute('data-dvr-zh') || '';
      el.textContent = eff === 'en' ? en : (eff === 'zh' ? zh : (zh + ' (' + en + ')'));
    });
  }

  function loadChecks() {
    try {
      var raw = readStore(STORAGE_CHECKS, '{}');
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : {};
    } catch (_) {
      return {};
    }
  }

  function updateChecklistProgress() {
    var items = Array.prototype.slice.call(document.querySelectorAll('.check-item')).filter(function (el) {
      return !el.classList.contains('is-hidden');
    });
    var done = 0;
    items.forEach(function (el, idx) {
      var numSpan = el.querySelector('.step-num');
      if (numSpan) numSpan.textContent = (idx + 1) + '. ';
      var cb = el.querySelector('input[type="checkbox"]');
      var isDone = Boolean(cb && cb.checked);
      el.classList.toggle('done', isDone);
      if (isDone) done += 1;
    });
    var total = items.length || 1;
    var pct = Math.round((done / total) * 100);
    var fill = document.getElementById('checklistProgressFill');
    var lbl = document.getElementById('checklistProgressLabel');
    if (fill) fill.style.width = pct + '%';
    if (lbl) lbl.textContent = '已完成 ' + done + ' / ' + items.length + ' 步（' + pct + '%）';
  }

  function applyRoute(route) {
    var eff = ROUTE_META[route] ? route : 'flagship';
    writeStore(STORAGE_ROUTE, eff);
    document.querySelectorAll('[data-route-btn]').forEach(function (btn) {
      var active = btn.getAttribute('data-route-btn') === eff;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    var meta = ROUTE_META[eff];
    var hintEl = document.getElementById('routeSummaryHint');
    if (hintEl) hintEl.textContent = meta.title + '（預估約 ' + meta.mins + ' 分鐘）：' + meta.hint;
    document.querySelectorAll('.check-item[data-routes]').forEach(function (el) {
      var list = (el.getAttribute('data-routes') || '').split(/\s+/);
      el.classList.toggle('is-hidden', list.indexOf(eff) === -1);
    });
    updateChecklistProgress();
  }

  function renderStageDetail(stageKey) {
    var data = STAGE_DETAILS[stageKey] || STAGE_DETAILS.capture;
    document.querySelectorAll('[data-stage-btn]').forEach(function (btn) {
      var active = btn.getAttribute('data-stage-btn') === stageKey;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    var doUl = document.getElementById('stageDoList');
    var skipUl = document.getElementById('stageSkipList');
    if (doUl) {
      doUl.innerHTML = data.dos.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    }
    if (skipUl) {
      skipUl.innerHTML = data.skips.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    }
  }

  function renderCalculator() {
    var camSel = document.getElementById('calcCameraSelect');
    var platSel = document.getElementById('calcPlatformSelect');
    var camKey = camSel ? camSel.value : 'rec709';
    var platKey = platSel ? platSel.value : 'yt_4k';
    writeStore(STORAGE_CAMERA, camKey);
    writeStore(STORAGE_PLATFORM, platKey);
    var c = CAMERA_PROFILES[camKey] || CAMERA_PROFILES.rec709;
    var p = PLATFORM_PROFILES[platKey] || PLATFORM_PROFILES.yt_4k;

    var cstEl = document.getElementById('calcCstList');
    if (cstEl) {
      cstEl.innerHTML =
        '<dt>Input Color Space</dt><dd>' + c.inCs + '</dd>' +
        '<dt>Input Gamma</dt><dd>' + c.inGamma + '</dd>' +
        '<dt>Output Color Space</dt><dd>' + c.outCs + '</dd>' +
        '<dt>Output Gamma</dt><dd>' + c.outGamma + '</dd>' +
        '<dt>操作備註</dt><dd>' + c.tone + '</dd>';
    }
    var delivEl = document.getElementById('calcDeliverList');
    if (delivEl) {
      delivEl.innerHTML =
        '<dt>格式與編碼</dt><dd>' + p.format + '</dd>' +
        '<dt>解析度與幀率</dt><dd>' + p.res + '</dd>' +
        '<dt>建議碼率</dt><dd>' + p.bitrate + '</dd>' +
        '<dt>色彩標籤</dt><dd>' + p.colorTag + '</dd>' +
        '<dt>音訊與響度</dt><dd>' + p.audio + '</dd>';
    }
  }

  var _btnFeedbackTimers = new WeakMap();

  function flashButtonLabel(btn, tempLabel) {
    if (!btn) return;
    if (!btn.getAttribute('data-orig-label')) {
      btn.setAttribute('data-orig-label', btn.textContent || '');
    }
    var prev = _btnFeedbackTimers.get(btn);
    if (prev) clearTimeout(prev);
    btn.textContent = tempLabel;
    var tid = setTimeout(function () {
      btn.textContent = btn.getAttribute('data-orig-label') || '';
      _btnFeedbackTimers.delete(btn);
    }, 1600);
    _btnFeedbackTimers.set(btn, tid);
  }

  function copyText(text, btn) {
    function done() {
      flashButtonLabel(btn, '已複製');
    }
    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (_) {}
    if (cb) cb();
  }

  function downloadAsset(assetKey, btn) {
    var info = ASSETS_MAP[assetKey];
    if (!info) return;
    try {
      var blob = new Blob([info.content], { type: info.mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = info.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      flashButtonLabel(btn, '已下載');
    } catch (_) {}
  }

  function init() {
    var savedTheme = readStore(STORAGE_THEME, '');
    if (!savedTheme && global.matchMedia) {
      savedTheme = global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(savedTheme || 'light');

    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        writeStore(STORAGE_THEME, next);
        applyTheme(next);
      });
    }

    var printBtn = document.getElementById('printGuideBtn');
    if (printBtn) printBtn.addEventListener('click', function () { global.print(); });

    var initMode = 'full';
    try {
      var sp = new URLSearchParams(global.location.search || '');
      if (sp.get('mode') === 'cheatsheet') initMode = 'cheatsheet';
      else initMode = readStore(STORAGE_MODE, 'full');
    } catch (_) {}
    applyMode(initMode);

    var modeBtn = document.getElementById('modeToggleBtn');
    if (modeBtn) {
      modeBtn.addEventListener('click', function () {
        var cur = document.body.getAttribute('data-guide-mode') === 'cheatsheet' ? 'cheatsheet' : 'full';
        applyMode(cur === 'cheatsheet' ? 'full' : 'cheatsheet');
      });
    }
    document.querySelectorAll('[data-mode-btn]').forEach(function (el) {
      el.addEventListener('click', function () { applyMode(el.getAttribute('data-mode-btn')); });
    });

    applyUiLang(readStore(STORAGE_LANG, 'dual'));
    document.querySelectorAll('[data-ui-lang-btn]').forEach(function (el) {
      el.addEventListener('click', function () { applyUiLang(el.getAttribute('data-ui-lang-btn')); });
    });

    var checks = loadChecks();
    document.querySelectorAll('.check-item input[type="checkbox"]').forEach(function (cb) {
      var id = cb.getAttribute('data-check-id') || '';
      if (id && checks[id]) cb.checked = true;
      cb.addEventListener('change', function () {
        var cur = loadChecks();
        if (id) cur[id] = Boolean(cb.checked);
        writeStore(STORAGE_CHECKS, JSON.stringify(cur));
        updateChecklistProgress();
      });
    });

    var resetArmed = false;
    var resetTimer = null;
    var resetBtn = document.getElementById('resetChecklistBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (!resetArmed) {
          resetArmed = true;
          resetBtn.textContent = '再點一次確認重設';
          if (resetTimer) clearTimeout(resetTimer);
          resetTimer = setTimeout(function () {
            resetArmed = false;
            resetBtn.textContent = '新開一支片（重設打勾）';
          }, 3000);
          return;
        }
        if (resetTimer) clearTimeout(resetTimer);
        resetArmed = false;
        resetBtn.textContent = '新開一支片（重設打勾）';
        writeStore(STORAGE_CHECKS, '{}');
        document.querySelectorAll('.check-item input[type="checkbox"]').forEach(function (cb) { cb.checked = false; });
        updateChecklistProgress();
      });
    }

    document.querySelectorAll('[data-route-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyRoute(btn.getAttribute('data-route-btn')); });
    });
    applyRoute(readStore(STORAGE_ROUTE, 'flagship'));

    document.querySelectorAll('[data-stage-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { renderStageDetail(btn.getAttribute('data-stage-btn')); });
    });
    renderStageDetail('capture');

    var camSel = document.getElementById('calcCameraSelect');
    var platSel = document.getElementById('calcPlatformSelect');
    if (camSel) {
      camSel.value = readStore(STORAGE_CAMERA, 'rec709');
      camSel.addEventListener('change', renderCalculator);
    }
    if (platSel) {
      platSel.value = readStore(STORAGE_PLATFORM, 'yt_4k');
      platSel.addEventListener('change', renderCalculator);
    }
    renderCalculator();

    document.querySelectorAll('[data-copy-asset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var info = ASSETS_MAP[btn.getAttribute('data-copy-asset')];
        if (info) copyText(info.content, btn);
      });
    });
    document.querySelectorAll('[data-download-asset]').forEach(function (btn) {
      btn.addEventListener('click', function () { downloadAsset(btn.getAttribute('data-download-asset'), btn); });
    });
    document.querySelectorAll('[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () { copyText(btn.getAttribute('data-copy-text') || '', btn); });
    });

    var mcpPre = document.getElementById('mcpConfigPreview');
    if (mcpPre) mcpPre.textContent = MCP_CONFIG_JSON;

    document.addEventListener('keydown', function (ev) {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (ev.key === 'c' || ev.key === 'C') {
        var cur = document.body.getAttribute('data-guide-mode') === 'cheatsheet' ? 'cheatsheet' : 'full';
        applyMode(cur === 'cheatsheet' ? 'full' : 'cheatsheet');
      }
    });
  }

  global.TypelessDaVinciGuide = {
    ASSETS_MAP: ASSETS_MAP,
    CAMERA_PROFILES: CAMERA_PROFILES,
    PLATFORM_PROFILES: PLATFORM_PROFILES,
    ROUTE_META: ROUTE_META,
    init: init
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
