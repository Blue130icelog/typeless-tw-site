/* Typeless TW — DaVinci 新手陪剪教練模組（7 圖示模擬器、4 步精靈、Web Speech 語音與 Wake Lock） */
(function (global) {
  'use strict';

  var _simAdvanceTimer = null;
  var _wakeLockSentinel = null;
  var _wakeLockWanted = false;
  var _cachedZhVoice = null;
  var _isSpeaking = false;

  function getData() {
    return global.TypelessDaVinciData || {};
  }

  function pickZhTwVoice() {
    if (typeof global.speechSynthesis === 'undefined' || !global.speechSynthesis.getVoices) return null;
    var voices = global.speechSynthesis.getVoices() || [];
    var exact = voices.find(function (v) { return /^zh[-_]TW$/i.test(v.lang || ''); });
    if (exact) return exact;
    var hant = voices.find(function (v) { return /zh[-_]Hant|zh[-_]HK/i.test(v.lang || ''); });
    if (hant) return hant;
    return voices.find(function (v) { return /^zh/i.test(v.lang || ''); }) || null;
  }

  function stopSpeech() {
    _isSpeaking = false;
    if (typeof global.speechSynthesis !== 'undefined' && global.speechSynthesis.cancel) {
      try { global.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
    }
    if (typeof document === 'undefined') return;
    var speakBtn = document.getElementById('coachSpeakBtn');
    var stopBtn = document.getElementById('coachStopSpeakBtn');
    if (speakBtn) speakBtn.textContent = '唸這一步給我聽';
    if (stopBtn) stopBtn.classList.add('is-hidden');
  }

  function speakCoachStep(stepIdx, rate) {
    var steps = getData().COACH_STEPS || [];
    var step = steps[stepIdx];
    if (!step) return false;
    if (typeof global.speechSynthesis === 'undefined' || typeof global.SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    try { global.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
    var utter = new global.SpeechSynthesisUtterance(step.speechText);
    utter.lang = 'zh-TW';
    utter.rate = rate === 0.9 ? 0.9 : 1.0;
    var voice = _cachedZhVoice || pickZhTwVoice();
    if (voice) {
      _cachedZhVoice = voice;
      utter.voice = voice;
    }
    _isSpeaking = true;
    if (typeof document !== 'undefined') {
      var speakBtn = document.getElementById('coachSpeakBtn');
      var stopBtn = document.getElementById('coachStopSpeakBtn');
      if (speakBtn) speakBtn.textContent = '重新朗讀這一步';
      if (stopBtn) stopBtn.classList.remove('is-hidden');
    }
    utter.onend = function () { stopSpeech(); };
    utter.onerror = function () { stopSpeech(); };
    global.speechSynthesis.speak(utter);
    return true;
  }

  function initSimulator(deps) {
    var data = getData();
    var SIM_PAGES = data.SIM_PAGES || [];
    var SIM_PAGE_PANELS = data.SIM_PAGE_PANELS || {};
    var SIM_MISSIONS = data.SIM_MISSIONS || [];

    var simMissionIdx = 0;
    var simCompleted = false;
    var simCurrentPage = 'edit';
    var simFeedbackText = '請先依上方藍色任務提示，點選最底下對應的頁面圖示。';
    var simFeedbackClass = '';

    function getSimPageLabel(pageId) {
      var found = SIM_PAGES.find(function (p) { return p.id === pageId; });
      return found ? (found.zh + '（' + found.en + '）') : pageId;
    }

    function renderSimulator() {
      var mission = SIM_MISSIONS[simMissionIdx];
      var scoreEl = document.getElementById('simScoreBadge');
      var titleEl = document.getElementById('simMissionTitle');
      var stepEl = document.getElementById('simStepBadge');
      var promptEl = document.getElementById('simPromptBanner');
      var pageEl = document.getElementById('simCurrentPageLabel');
      var visualEl = document.getElementById('simStageVisual');
      var panelHeadEl = document.getElementById('simPanelHead');
      var panelActionsEl = document.getElementById('simPanelActions');

      if (simCompleted) {
        if (scoreEl) scoreEl.textContent = '已完成 4 / 4 關';
        if (titleEl) titleEl.textContent = '恭喜全部通關';
        if (stepEl) stepEl.textContent = '介面記憶達成';
        if (promptEl) promptEl.textContent = '你已經熟悉 DaVinci 最核心的 4 個位置，現在可以自由點選下方 7 顆圖示複習，或直接往下做 4 步實戰精靈。';
      } else if (mission) {
        if (scoreEl) scoreEl.textContent = '任務 ' + (simMissionIdx + 1) + ' / ' + SIM_MISSIONS.length;
        if (titleEl) titleEl.textContent = mission.title;
        if (stepEl) stepEl.textContent = simCurrentPage === mission.targetPage ? '第 2 步：點右側按鈕' : '第 1 步：點底部圖示';
        if (promptEl) promptEl.textContent = mission.prompt;
      }

      if (pageEl) pageEl.textContent = '目前頁面：' + getSimPageLabel(simCurrentPage);
      if (visualEl) {
        visualEl.textContent = simFeedbackText;
        visualEl.classList.toggle('is-ok', simFeedbackClass === 'is-ok');
        visualEl.classList.toggle('is-warn', simFeedbackClass === 'is-warn');
      }

      document.querySelectorAll('[data-sim-page]').forEach(function (btn) {
        var pid = btn.getAttribute('data-sim-page');
        btn.classList.toggle('active', pid === simCurrentPage);
        var needHl = !simCompleted && mission && pid === mission.targetPage && simCurrentPage !== mission.targetPage;
        btn.classList.toggle('is-target', Boolean(needHl));
      });

      var panelInfo = SIM_PAGE_PANELS[simCurrentPage] || SIM_PAGE_PANELS.edit;
      if (panelHeadEl && panelInfo) panelHeadEl.textContent = panelInfo.head;
      if (panelActionsEl && panelInfo) {
        panelActionsEl.innerHTML = '';
        panelInfo.actions.forEach(function (act) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'sim-action-btn';
          b.setAttribute('data-sim-action', act.id);
          b.textContent = act.label;
          if (!simCompleted && mission && simCurrentPage === mission.targetPage && act.id === mission.targetAction) {
            b.classList.add('is-target');
          }
          b.addEventListener('click', function () { handleSimAction(act.id); });
          panelActionsEl.appendChild(b);
        });
      }
    }

    function handleSimPageClick(pageId) {
      if (_simAdvanceTimer) { clearTimeout(_simAdvanceTimer); _simAdvanceTimer = null; }
      simCurrentPage = pageId;
      if (simCompleted) {
        simFeedbackText = '你已切到「' + getSimPageLabel(pageId) + '」，可檢視右側對應操作項目。';
        simFeedbackClass = '';
        renderSimulator();
        return;
      }
      var mission = SIM_MISSIONS[simMissionIdx];
      if (mission && pageId === mission.targetPage) {
        simFeedbackText = mission.actionHint;
        simFeedbackClass = 'is-ok';
      } else if (mission) {
        simFeedbackText = mission.wrongPageHint;
        simFeedbackClass = 'is-warn';
      }
      renderSimulator();
    }

    function handleSimAction(actionId) {
      if (simCompleted) {
        simFeedbackText = '你點擊了這個面板功能，練習進度已全數完成，可隨時重玩。';
        simFeedbackClass = '';
        renderSimulator();
        return;
      }
      var mission = SIM_MISSIONS[simMissionIdx];
      if (!mission) return;
      if (simCurrentPage === mission.targetPage && actionId === mission.targetAction) {
        simFeedbackText = mission.successMsg;
        simFeedbackClass = 'is-ok';
        renderSimulator();
        if (_simAdvanceTimer) clearTimeout(_simAdvanceTimer);
        _simAdvanceTimer = setTimeout(function () {
          _simAdvanceTimer = null;
          if (simMissionIdx + 1 < SIM_MISSIONS.length) {
            simMissionIdx += 1;
            simFeedbackText = '做得很好，請依照新任務提示繼續點選底部圖示。';
            simFeedbackClass = '';
          } else {
            simCompleted = true;
            if (deps.unlockBadge) deps.unlockBadge('sim');
            simFeedbackText = '已解鎖「認識 DaVinci 介面」徽章！往下跟著 4 步陪剪精靈實戰吧。';
            simFeedbackClass = 'is-ok';
          }
          renderSimulator();
        }, 850);
      } else if (simCurrentPage !== mission.targetPage) {
        simFeedbackText = mission.wrongPageHint;
        simFeedbackClass = 'is-warn';
        renderSimulator();
      } else {
        simFeedbackText = '頁面選對了，請點選發光框線標示的那顆對應按鈕。';
        simFeedbackClass = 'is-warn';
        renderSimulator();
      }
    }

    document.querySelectorAll('[data-sim-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleSimPageClick(btn.getAttribute('data-sim-page'));
      });
    });

    var simRestartBtn = document.getElementById('simRestartBtn');
    if (simRestartBtn) {
      simRestartBtn.addEventListener('click', function () {
        if (_simAdvanceTimer) { clearTimeout(_simAdvanceTimer); _simAdvanceTimer = null; }
        simMissionIdx = 0;
        simCompleted = false;
        simCurrentPage = 'edit';
        simFeedbackText = '模擬器已重設，請先點選下方發光提示的頁面圖示。';
        simFeedbackClass = '';
        renderSimulator();
      });
    }

    renderSimulator();
  }

  function initCoachWizard(deps) {
    var data = getData();
    var COACH_STEPS = data.COACH_STEPS || [];
    var PRACTICE_SCRIPT_LINES = data.PRACTICE_SCRIPT_LINES || [];
    var prefs = deps.prefs;
    var badges = deps.badges;

    var coachStep = Math.max(0, Math.min(COACH_STEPS.length - 1, Number(prefs.coachStep) || 0));
    var coachDoneBanner = false;

    var hasSpeech = typeof global.speechSynthesis !== 'undefined' && typeof global.SpeechSynthesisUtterance !== 'undefined';
    if (hasSpeech) {
      _cachedZhVoice = pickZhTwVoice();
      if (global.speechSynthesis.addEventListener) {
        global.speechSynthesis.addEventListener('voiceschanged', function () {
          _cachedZhVoice = pickZhTwVoice();
        });
      }
    } else {
      ['coachSpeakBtn', 'coachStopSpeakBtn', 'coachRateBtn', 'coachAutoReadBtn'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.classList.add('is-hidden');
      });
    }

    var coachSpeakBtn = document.getElementById('coachSpeakBtn');
    var coachStopSpeakBtn = document.getElementById('coachStopSpeakBtn');
    var coachRateBtn = document.getElementById('coachRateBtn');
    var coachAutoReadBtn = document.getElementById('coachAutoReadBtn');
    var coachLargeTextBtn = document.getElementById('coachLargeTextBtn');
    var coachWakeLockBtn = document.getElementById('coachWakeLockBtn');
    var coachCardEl = document.getElementById('coachCard');

    function syncVoiceControls() {
      if (coachRateBtn) {
        var slow = prefs.voiceRate === 0.9;
        coachRateBtn.textContent = slow ? '語速：慢速 0.9x' : '語速：正常 1.0x';
        coachRateBtn.classList.toggle('active', slow);
        coachRateBtn.setAttribute('aria-pressed', slow ? 'true' : 'false');
      }
      if (coachAutoReadBtn) {
        coachAutoReadBtn.textContent = prefs.autoRead ? '換步自動唸：開' : '換步自動唸：關';
        coachAutoReadBtn.classList.toggle('active', Boolean(prefs.autoRead));
        coachAutoReadBtn.setAttribute('aria-pressed', prefs.autoRead ? 'true' : 'false');
      }
      if (coachLargeTextBtn && coachCardEl) {
        coachCardEl.classList.toggle('is-large-text', Boolean(prefs.largeText));
        coachLargeTextBtn.classList.toggle('active', Boolean(prefs.largeText));
        coachLargeTextBtn.setAttribute('aria-pressed', prefs.largeText ? 'true' : 'false');
      }
    }

    function renderCoachStep(autoSpeak) {
      var step = COACH_STEPS[coachStep];
      if (!step) return;
      prefs.coachStep = coachStep;
      deps.savePrefs();

      var badgeEl = document.getElementById('coachStepBadge');
      var titleEl = document.getElementById('coachStepTitle');
      var listEl = document.getElementById('coachStepList');
      var helpBox = document.getElementById('coachHelpBox');
      var helpText = document.getElementById('coachHelpText');
      var prevBtn = document.getElementById('coachPrevBtn');
      var nextBtn = document.getElementById('coachNextBtn');
      var progEl = document.getElementById('coachProgressText');

      if (badgeEl) badgeEl.textContent = '第 ' + (coachStep + 1) + ' 步／共 ' + COACH_STEPS.length + ' 步 · ' + step.shortBadge;
      if (titleEl) titleEl.textContent = step.title;
      if (listEl) {
        listEl.innerHTML = '';
        step.plainSteps.forEach(function (txt) {
          var li = document.createElement('li');
          li.textContent = txt;
          listEl.appendChild(li);
        });
      }
      if (helpBox) helpBox.open = false;
      if (helpText) helpText.textContent = step.helpText;
      if (prevBtn) prevBtn.disabled = coachStep === 0;
      if (nextBtn) {
        if (coachStep === COACH_STEPS.length - 1) {
          nextBtn.textContent = coachDoneBanner ? '已完成並解鎖徽章' : '完成第一支影片（解鎖徽章）';
        } else {
          nextBtn.textContent = '我做好了，下一步';
        }
      }
      if (progEl) {
        progEl.textContent = coachDoneBanner
          ? '已解鎖「完成第一支達文西影片」徽章，可隨時回頭複習任一步驟。'
          : '目前進度：第 ' + (coachStep + 1) + ' / ' + COACH_STEPS.length + ' 步';
      }

      document.querySelectorAll('[data-coach-step]').forEach(function (dot) {
        var idx = Number(dot.getAttribute('data-coach-step'));
        dot.classList.toggle('active', idx === coachStep);
        dot.classList.toggle('done', idx < coachStep || (badges.first_export && idx === COACH_STEPS.length - 1));
        dot.setAttribute('aria-selected', idx === coachStep ? 'true' : 'false');
      });

      if (autoSpeak && prefs.autoRead && hasSpeech) {
        speakCoachStep(coachStep, prefs.voiceRate);
      } else {
        stopSpeech();
      }
    }

    document.querySelectorAll('[data-coach-step]').forEach(function (dot) {
      dot.addEventListener('click', function () {
        coachDoneBanner = false;
        coachStep = Number(dot.getAttribute('data-coach-step')) || 0;
        renderCoachStep(true);
      });
    });

    var coachPrevBtn = document.getElementById('coachPrevBtn');
    var coachNextBtn = document.getElementById('coachNextBtn');
    if (coachPrevBtn) {
      coachPrevBtn.addEventListener('click', function () {
        if (coachStep > 0) {
          coachDoneBanner = false;
          coachStep -= 1;
          renderCoachStep(true);
        }
      });
    }
    if (coachNextBtn) {
      coachNextBtn.addEventListener('click', function () {
        if (coachStep + 1 < COACH_STEPS.length) {
          coachDoneBanner = false;
          coachStep += 1;
          renderCoachStep(true);
        } else {
          coachDoneBanner = true;
          deps.unlockBadge('first_export');
          renderCoachStep(false);
        }
      });
    }

    if (coachSpeakBtn) {
      coachSpeakBtn.addEventListener('click', function () { speakCoachStep(coachStep, prefs.voiceRate); });
    }
    if (coachStopSpeakBtn) {
      coachStopSpeakBtn.addEventListener('click', function () { stopSpeech(); });
    }
    if (coachRateBtn) {
      coachRateBtn.addEventListener('click', function () {
        prefs.voiceRate = prefs.voiceRate === 0.9 ? 1.0 : 0.9;
        deps.savePrefs();
        syncVoiceControls();
        if (_isSpeaking) speakCoachStep(coachStep, prefs.voiceRate);
      });
    }
    if (coachAutoReadBtn) {
      coachAutoReadBtn.addEventListener('click', function () {
        prefs.autoRead = !prefs.autoRead;
        deps.savePrefs();
        syncVoiceControls();
      });
    }
    if (coachLargeTextBtn) {
      coachLargeTextBtn.addEventListener('click', function () {
        prefs.largeText = !prefs.largeText;
        deps.savePrefs();
        syncVoiceControls();
      });
    }

    var copyPracticeBtn = document.getElementById('copyPracticeScriptBtn');
    if (copyPracticeBtn) {
      copyPracticeBtn.addEventListener('click', function () {
        deps.copyText(PRACTICE_SCRIPT_LINES.join('\n'), copyPracticeBtn, '已複製練手稿');
      });
    }

    // Screen Wake Lock API (gracefully hidden if unsupported)
    var hasWakeLock = typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function';
    function syncWakeLockBtn() {
      if (!coachWakeLockBtn) return;
      var active = Boolean(_wakeLockSentinel);
      coachWakeLockBtn.textContent = active ? '螢幕常亮：開' : '螢幕常亮：關';
      coachWakeLockBtn.classList.toggle('active', active);
      coachWakeLockBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    function requestWakeLock() {
      if (!hasWakeLock) return;
      navigator.wakeLock.request('screen').then(function (sentinel) {
        _wakeLockSentinel = sentinel;
        sentinel.addEventListener('release', function () {
          _wakeLockSentinel = null;
          syncWakeLockBtn();
        });
        syncWakeLockBtn();
      }).catch(function () {
        _wakeLockSentinel = null;
        _wakeLockWanted = false;
        syncWakeLockBtn();
      });
    }
    if (!hasWakeLock && coachWakeLockBtn) {
      coachWakeLockBtn.classList.add('is-hidden');
    } else if (coachWakeLockBtn) {
      coachWakeLockBtn.addEventListener('click', function () {
        if (_wakeLockSentinel) {
          _wakeLockWanted = false;
          _wakeLockSentinel.release().catch(function () { /* ignore */ });
          _wakeLockSentinel = null;
          syncWakeLockBtn();
        } else {
          _wakeLockWanted = true;
          requestWakeLock();
        }
      });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && _wakeLockWanted && !_wakeLockSentinel) {
          requestWakeLock();
        }
      });
    }

    syncVoiceControls();
    renderCoachStep(false);
  }

  function initCoachAndSim(deps) {
    initSimulator(deps);
    initCoachWizard(deps);
  }

  global.TypelessDaVinciCoach = {
    initCoachAndSim: initCoachAndSim,
    speakCoachStep: speakCoachStep,
    stopSpeech: stopSpeech
  };
})(typeof window !== 'undefined' ? window : globalThis);
