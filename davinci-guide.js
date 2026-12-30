/* Typeless TW — DaVinci Resolve 實戰工坊核心控制器（頁籤、決策、點菜、對比、老手速查與下載武器庫） */
(function (global) {
  'use strict';

  var STORAGE_CHECKLIST = 'ttw_davinci_checklist_v1';
  var STORAGE_PREFS = 'ttw_davinci_prefs_v1';
  var STORAGE_BADGES = 'ttw_dvr_badges_v1';
  var STORAGE_THEME = 'ttw_web_theme';

  var DATA = global.TypelessDaVinciData || {};
  var COACH = global.TypelessDaVinciCoach || {};
  var DECISION_RESULTS = DATA.DECISION_RESULTS || {};
  var RECIPES = DATA.RECIPES || {};
  var SIM_PAGES = DATA.SIM_PAGES || [];
  var SIM_MISSIONS = DATA.SIM_MISSIONS || [];
  var COACH_STEPS = DATA.COACH_STEPS || [];
  var AI_HELP_PROMPT = DATA.AI_HELP_PROMPT || '';
  var ROUTE_META = DATA.ROUTE_META || {};
  var CAMERA_PROFILES = DATA.CAMERA_PROFILES || {};
  var PLATFORM_PROFILES = DATA.PLATFORM_PROFILES || {};
  var MCP_CONFIG_JSON = DATA.MCP_CONFIG_JSON || '';
  var ASSETS_MAP = DATA.ASSETS_MAP || {};

  var _btnFlashTimers = new WeakMap();

  function loadJson(key, fallback) {
    try {
      var raw = global.localStorage && global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {
      /* ignore storage errors */
    }
  }

  function flashButtonLabel(btn, tempText) {
    if (!btn) return;
    if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent;
    btn.textContent = tempText;
    var prev = _btnFlashTimers.get(btn);
    if (prev) clearTimeout(prev);
    _btnFlashTimers.set(btn, setTimeout(function () {
      btn.textContent = btn.dataset.origLabel || tempText;
      _btnFlashTimers.delete(btn);
    }, 1700));
  }

  function fallbackCopy(text, cb) {
    if (typeof document === 'undefined') return;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) { /* ignore */ }
    document.body.removeChild(ta);
    if (cb) cb();
  }

  function copyText(text, btn, okLabel) {
    var done = function () { flashButtonLabel(btn, okLabel || '已複製'); };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function downloadAsset(assetKey, btn) {
    var item = ASSETS_MAP[assetKey];
    if (!item || typeof document === 'undefined') return;
    var blob = new Blob([item.content], { type: item.mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    flashButtonLabel(btn, '已下載');
  }

  function renderBadges(badges) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-badge-id]').forEach(function (el) {
      var id = el.getAttribute('data-badge-id');
      el.classList.toggle('unlocked', Boolean(badges[id]));
    });
  }

  function applyHubTab(tabName) {
    var valid = (tabName === 'fix' || tabName === 'pro') ? tabName : 'coach';
    if (typeof document === 'undefined') return valid;
    if (valid !== 'coach' && COACH.stopSpeech) COACH.stopSpeech();
    document.querySelectorAll('[data-hub-tab]').forEach(function (btn) {
      var active = btn.getAttribute('data-hub-tab') === valid;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    ['coach', 'fix', 'pro'].forEach(function (id) {
      var panel = document.getElementById('panel-' + id);
      if (panel) panel.classList.toggle('active', id === valid);
    });
    return valid;
  }

  function init() {
    if (typeof document === 'undefined') return;

    var prefs = Object.assign({
      route: 'flagship',
      uiLang: 'dual',
      camera: 'rec709',
      platform: 'yt_4k',
      hubTab: 'coach',
      coachStep: 0,
      largeText: false,
      voiceRate: 1.0,
      autoRead: false
    }, loadJson(STORAGE_PREFS, {}));
    var checks = loadJson(STORAGE_CHECKLIST, {});
    var badges = loadJson(STORAGE_BADGES, {});

    function savePrefs() { saveJson(STORAGE_PREFS, prefs); }
    function unlockBadge(badgeId) {
      if (badges[badgeId]) return;
      badges[badgeId] = true;
      saveJson(STORAGE_BADGES, badges);
      renderBadges(badges);
    }

    // 1. Theme Sync & Print
    var themeBtn = document.getElementById('themeToggleBtn');
    function syncThemeBtn() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (themeBtn) themeBtn.textContent = dark ? '淺色模式' : '深色模式';
      var meta = document.getElementById('metaThemeColor');
      if (meta) meta.setAttribute('content', dark ? '#111827' : '#ffffff');
    }
    syncThemeBtn();
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { global.localStorage.setItem(STORAGE_THEME, next); } catch (_) { /* ignore */ }
        syncThemeBtn();
      });
    }
    var printBtn = document.getElementById('printGuideBtn');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        if (typeof global.print === 'function') global.print();
      });
    }

    // 2. Hub Tabs & Deep Links (?mode=cheatsheet -> Tab 3 Pro, ?tab=fix|pro)
    var qs = new URLSearchParams(global.location ? global.location.search : '');
    var mode = qs.get('mode') === 'cheatsheet' ? 'cheatsheet' : 'full';
    var urlTab = qs.get('tab');
    var initialTab = mode === 'cheatsheet' ? 'pro' : (urlTab === 'fix' || urlTab === 'pro' || urlTab === 'coach' ? urlTab : 'coach');

    function setHubTab(tab, persist) {
      var active = applyHubTab(tab);
      if (persist !== false) {
        prefs.hubTab = active;
        savePrefs();
      }
    }
    document.querySelectorAll('[data-hub-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { setHubTab(btn.getAttribute('data-hub-tab'), true); });
    });

    // 3. Full vs Cheatsheet Mode & Keyboard 'C'
    var modeToggleBtn = document.getElementById('modeToggleBtn');
    function applyMode(nextMode, switchToPro) {
      mode = nextMode === 'cheatsheet' ? 'cheatsheet' : 'full';
      document.body.setAttribute('data-guide-mode', mode);
      if (modeToggleBtn) modeToggleBtn.textContent = mode === 'cheatsheet' ? '切回完整教學' : '極簡速查模式';
      document.querySelectorAll('[data-mode-btn]').forEach(function (btn) {
        var on = btn.getAttribute('data-mode-btn') === mode;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (switchToPro && mode === 'cheatsheet') setHubTab('pro', false);
    }
    if (modeToggleBtn) {
      modeToggleBtn.addEventListener('click', function () {
        var next = mode === 'cheatsheet' ? 'full' : 'cheatsheet';
        applyMode(next, next === 'cheatsheet');
      });
    }
    document.querySelectorAll('[data-mode-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyMode(btn.getAttribute('data-mode-btn'), false); });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.key === 'c' || ev.key === 'C') {
        var next = mode === 'cheatsheet' ? 'full' : 'cheatsheet';
        applyMode(next, next === 'cheatsheet');
      }
    });

    // 4. Tab 1A — 2-Question Decision Helper
    var decTime = 'pro';
    var decFx = 'basic';
    var currentDecAction = 'scroll_sim';
    function renderDecision() {
      var res = DECISION_RESULTS[decTime + '_' + decFx] || DECISION_RESULTS.pro_basic;
      if (!res) return;
      currentDecAction = res.actionType;
      var bEl = document.getElementById('decResultBadge');
      var tEl = document.getElementById('decResultTitle');
      var sEl = document.getElementById('decResultSummary');
      var cEl = document.getElementById('decResultCta');
      if (bEl) bEl.textContent = res.badge;
      if (tEl) tEl.textContent = res.title;
      if (sEl) sEl.textContent = res.summary;
      if (cEl) cEl.textContent = res.ctaLabel;
      document.querySelectorAll('[data-dec-time]').forEach(function (btn) {
        var on = btn.getAttribute('data-dec-time') === decTime;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-dec-fx]').forEach(function (btn) {
        var on = btn.getAttribute('data-dec-fx') === decFx;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    document.querySelectorAll('[data-dec-time]').forEach(function (btn) {
      btn.addEventListener('click', function () { decTime = btn.getAttribute('data-dec-time'); renderDecision(); });
    });
    document.querySelectorAll('[data-dec-fx]').forEach(function (btn) {
      btn.addEventListener('click', function () { decFx = btn.getAttribute('data-dec-fx'); renderDecision(); });
    });
    var decCtaBtn = document.getElementById('decResultCta');
    if (decCtaBtn) {
      decCtaBtn.addEventListener('click', function () {
        if (currentDecAction === 'go_express') {
          setHubTab('pro', true);
          applyRoute('express');
          var elChecklist = document.getElementById('sop-checklist');
          if (elChecklist && elChecklist.scrollIntoView) elChecklist.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (currentDecAction === 'scroll_coach') {
          var elCoach = document.getElementById('beginner-coach');
          if (elCoach && elCoach.scrollIntoView) elCoach.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          var elSim = document.getElementById('mini-simulator');
          if (elSim && elSim.scrollIntoView) elSim.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    // 5. Tab 2 — 6 Recipes Drawer + Before/After Slider + AI Prompt Copy
    function renderRecipe(recipeKey, fromClick) {
      var item = RECIPES[recipeKey] || RECIPES.noise;
      if (!item) return;
      var bEl = document.getElementById('recipeBadge');
      var tEl = document.getElementById('recipeTitle');
      var gEl = document.getElementById('recipeGoal');
      var sEl = document.getElementById('recipeSteps');
      var tipEl = document.getElementById('recipeTip');
      if (bEl) bEl.textContent = item.badge;
      if (tEl) tEl.textContent = item.title;
      if (gEl) gEl.textContent = item.goal;
      if (sEl) {
        sEl.innerHTML = '';
        item.steps.forEach(function (stepTxt) {
          var li = document.createElement('li');
          li.textContent = stepTxt;
          sEl.appendChild(li);
        });
      }
      if (tipEl) tipEl.textContent = '小秘訣：' + item.tip;
      document.querySelectorAll('[data-recipe-btn]').forEach(function (btn) {
        var on = btn.getAttribute('data-recipe-btn') === recipeKey;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (fromClick) unlockBadge('recipe');
    }
    document.querySelectorAll('[data-recipe-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { renderRecipe(btn.getAttribute('data-recipe-btn'), true); });
    });

    var baRange = document.getElementById('baRange');
    var baStage = document.getElementById('baStage');
    var baPctLabel = document.getElementById('baPctLabel');
    if (baRange && baStage) {
      var updateBa = function () {
        var pct = Math.max(10, Math.min(90, Number(baRange.value) || 56));
        baStage.style.setProperty('--split-pct', pct + '%');
        if (baPctLabel) baPctLabel.textContent = '精修比例 ' + pct + '%';
      };
      baRange.addEventListener('input', updateBa);
      updateBa();
    }

    var copyAiHelpBtn = document.getElementById('copyAiHelpPromptBtn');
    if (copyAiHelpBtn) {
      copyAiHelpBtn.addEventListener('click', function () { copyText(AI_HELP_PROMPT, copyAiHelpBtn, '已複製提問句'); });
    }

    // 6. Tab 3 — Pro UI Lang, Route Checklist, Calculator, Download Vault
    function applyUiLang(lang) {
      prefs.uiLang = lang;
      savePrefs();
      document.querySelectorAll('[data-ui-lang-btn]').forEach(function (btn) {
        var on = btn.getAttribute('data-ui-lang-btn') === lang;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-dvr-en][data-dvr-zh]').forEach(function (el) {
        var en = el.getAttribute('data-dvr-en');
        var zh = el.getAttribute('data-dvr-zh');
        if (lang === 'en') el.textContent = en;
        else if (lang === 'zh') el.textContent = zh;
        else el.textContent = zh + '（' + en + '）';
      });
    }
    document.querySelectorAll('[data-ui-lang-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyUiLang(btn.getAttribute('data-ui-lang-btn')); });
    });

    function updateChecklistProgress() {
      var visibleItems = Array.from(document.querySelectorAll('.check-item')).filter(function (el) {
        return !el.classList.contains('is-hidden');
      });
      var total = visibleItems.length;
      var doneCount = 0;
      visibleItems.forEach(function (el, idx) {
        var numEl = el.querySelector('.step-num');
        if (numEl) numEl.textContent = (idx + 1) + '. ';
        var cb = el.querySelector('input[type="checkbox"]');
        if (cb && cb.checked) doneCount += 1;
      });
      var pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
      var fill = document.getElementById('checklistProgressFill');
      var label = document.getElementById('checklistProgressLabel');
      if (fill) fill.style.width = pct + '%';
      if (label) label.textContent = '已完成 ' + doneCount + ' / ' + total + ' 步（' + pct + '%）';
    }

    function applyRoute(route) {
      if (!ROUTE_META[route]) route = 'flagship';
      prefs.route = route;
      savePrefs();
      document.querySelectorAll('[data-route-btn]').forEach(function (btn) {
        var on = btn.getAttribute('data-route-btn') === route;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var meta = ROUTE_META[route];
      var hint = document.getElementById('routeSummaryHint');
      if (hint && meta) hint.textContent = meta.title + '（預估約 ' + meta.mins + ' 分鐘）：' + meta.hint;
      document.querySelectorAll('.check-item[data-routes]').forEach(function (item) {
        var allowed = (item.getAttribute('data-routes') || '').split(/\s+/);
        item.classList.toggle('is-hidden', allowed.indexOf(route) === -1);
      });
      updateChecklistProgress();
    }
    document.querySelectorAll('[data-route-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyRoute(btn.getAttribute('data-route-btn')); });
    });

    document.querySelectorAll('.check-item input[type="checkbox"]').forEach(function (cb) {
      var id = cb.getAttribute('data-check-id');
      cb.checked = Boolean(checks[id]);
      var row = cb.closest('.check-item');
      if (row) row.classList.toggle('done', cb.checked);
      cb.addEventListener('change', function () {
        checks[id] = cb.checked;
        saveJson(STORAGE_CHECKLIST, checks);
        if (row) row.classList.toggle('done', cb.checked);
        updateChecklistProgress();
      });
    });

    var resetBtn = document.getElementById('resetChecklistBtn');
    if (resetBtn) {
      var resetArm = false;
      var resetTimer = null;
      var resetDoneTimer = null;
      resetBtn.addEventListener('click', function () {
        if (resetDoneTimer) { clearTimeout(resetDoneTimer); resetDoneTimer = null; }
        if (!resetArm) {
          resetArm = true;
          resetBtn.textContent = '再點一次確認全部重設';
          resetTimer = setTimeout(function () {
            resetArm = false;
            resetBtn.textContent = '新開一支片（重設打勾）';
          }, 3000);
          return;
        }
        clearTimeout(resetTimer);
        resetArm = false;
        checks = {};
        saveJson(STORAGE_CHECKLIST, checks);
        document.querySelectorAll('.check-item input[type="checkbox"]').forEach(function (cb) {
          cb.checked = false;
          var row = cb.closest('.check-item');
          if (row) row.classList.remove('done');
        });
        resetBtn.textContent = '已重設完成';
        resetDoneTimer = setTimeout(function () {
          resetDoneTimer = null;
          resetBtn.textContent = '新開一支片（重設打勾）';
        }, 1400);
        updateChecklistProgress();
      });
    }

    var camSel = document.getElementById('calcCameraSelect');
    var platSel = document.getElementById('calcPlatformSelect');
    function fillKvList(dlId, pairs) {
      var dl = document.getElementById(dlId);
      if (!dl) return;
      dl.innerHTML = '';
      pairs.forEach(function (pair) {
        var dt = document.createElement('dt');
        dt.textContent = pair[0];
        var dd = document.createElement('dd');
        dd.textContent = pair[1];
        dl.appendChild(dt);
        dl.appendChild(dd);
      });
    }
    function renderCalculator() {
      var cam = CAMERA_PROFILES[prefs.camera] || CAMERA_PROFILES.rec709;
      var plat = PLATFORM_PROFILES[prefs.platform] || PLATFORM_PROFILES.yt_4k;
      if (camSel) camSel.value = prefs.camera;
      if (platSel) platSel.value = prefs.platform;
      if (cam) {
        fillKvList('calcCstList', [
          ['輸入色彩空間', cam.inCs],
          ['輸入 Gamma', cam.inGamma],
          ['輸出色彩空間', cam.outCs],
          ['輸出 Gamma', cam.outGamma],
          ['實戰備註', cam.tone]
        ]);
      }
      if (plat) {
        fillKvList('calcDeliverList', [
          ['格式與編碼', plat.format],
          ['解析度與幀率', plat.res],
          ['建議碼率上限', plat.bitrate],
          ['色彩標籤防色偏', plat.colorTag],
          ['音訊與響度', plat.audio]
        ]);
      }
    }
    if (camSel) camSel.addEventListener('change', function () { prefs.camera = camSel.value; savePrefs(); renderCalculator(); });
    if (platSel) platSel.addEventListener('change', function () { prefs.platform = platSel.value; savePrefs(); renderCalculator(); });

    var mcpPre = document.getElementById('mcpConfigPreview');
    if (mcpPre) mcpPre.textContent = MCP_CONFIG_JSON;

    document.querySelectorAll('[data-download-asset]').forEach(function (btn) {
      btn.addEventListener('click', function () { downloadAsset(btn.getAttribute('data-download-asset'), btn); });
    });
    document.querySelectorAll('[data-copy-asset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var item = ASSETS_MAP[btn.getAttribute('data-copy-asset')];
        if (item) copyText(item.content, btn, '已複製程式碼');
      });
    });
    document.querySelectorAll('[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () { copyText(btn.getAttribute('data-copy-text') || '', btn, '已複製指令'); });
    });

    // Delegate Simulator + 4-Step Voice Coach to davinci-coach.js
    if (COACH.initCoachAndSim) {
      COACH.initCoachAndSim({
        prefs: prefs,
        badges: badges,
        savePrefs: savePrefs,
        unlockBadge: unlockBadge,
        copyText: copyText,
        flashButtonLabel: flashButtonLabel
      });
    }

    // Initial render
    applyMode(mode, false);
    setHubTab(initialTab, false);
    renderDecision();
    renderBadges(badges);
    renderRecipe('noise', false);
    applyUiLang(prefs.uiLang);
    applyRoute(prefs.route);
    renderCalculator();
  }

  global.TypelessDaVinciGuide = {
    ASSETS_MAP: ASSETS_MAP,
    DECISION_RESULTS: DECISION_RESULTS,
    RECIPES: RECIPES,
    SIM_PAGES: SIM_PAGES,
    SIM_MISSIONS: SIM_MISSIONS,
    COACH_STEPS: COACH_STEPS,
    CAMERA_PROFILES: CAMERA_PROFILES,
    PLATFORM_PROFILES: PLATFORM_PROFILES,
    ROUTE_META: ROUTE_META,
    applyHubTab: applyHubTab,
    speakCoachStep: COACH.speakCoachStep || function () { return false; },
    stopSpeech: COACH.stopSpeech || function () {},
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
