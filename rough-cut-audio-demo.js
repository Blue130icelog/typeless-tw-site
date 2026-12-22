/* Typeless TW — Rough-Cut Before/After Real Audio A/B Demo Player (WebAudio 15ms soft-ramp) */
(function () {
  'use strict';

  const DEMO_AUDIO_URL = './assets/demo_rough_cut_sample.mp3?v=406';
  const AUDIO_SEGMENTS = [
    { id: 'c0', start: 0.0, end: 3.641, ng: false },
    { id: 'c1', start: 3.641, end: 4.708, ng: true },
    { id: 'c2', start: 4.708, end: 8.722, ng: false },
    { id: 'c3', start: 8.722, end: 9.477, ng: true },
    { id: 'c4', start: 9.477, end: 12.713, ng: false },
    { id: 'c5', start: 12.713, end: 13.849, ng: true },
    { id: 'c6', start: 13.849, end: 19.58, ng: false },
  ];

  let audioCtx = null;
  let audioBuffer = null;
  let loadPromise = null;
  let activeSource = null;
  let activeGain = null;
  let rafId = null;
  let playMode = ''; // '' | 'before' | 'after'
  let scheduleItems = [];
  let startCtxTime = 0;

  function getRefs() {
    return {
      btnBefore: document.getElementById('cutPlayBeforeBtn'),
      btnAfter: document.getElementById('cutPlayAfterBtn'),
      btnStop: document.getElementById('cutAudioStopBtn'),
      status: document.getElementById('cutAudioStatus'),
      tr: document.getElementById('cutTranscript'),
      tl: document.getElementById('cutTimeline'),
    };
  }

  function clearHighlights() {
    document.querySelectorAll('.cut-ng.is-playing, #cutTranscript > span.is-playing').forEach(function (el) {
      el.classList.remove('is-playing');
    });
    document.querySelectorAll('#cutTimeline .wave-seg.is-playing').forEach(function (el) {
      el.classList.remove('is-playing');
    });
  }

  function highlightSegment(segId) {
    clearHighlights();
    const refs = getRefs();
    if (!segId || !refs.tr || !refs.tl) return;
    const ngBtn = refs.tr.querySelector('[data-cut-id="' + segId + '"]');
    if (ngBtn) {
      ngBtn.classList.add('is-playing');
    } else {
      const idx = AUDIO_SEGMENTS.findIndex(function (s) { return s.id === segId; });
      if (idx >= 0 && refs.tr.children[idx]) {
        refs.tr.children[idx].classList.add('is-playing');
      }
    }
    const wave = refs.tl.querySelector('[data-wave-id="' + segId + '"]');
    if (wave) wave.classList.add('is-playing');
  }

  function stopPlayback(statusText) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
      } catch (_) {}
      activeSource = null;
    }
    activeGain = null;
    playMode = '';
    scheduleItems = [];
    clearHighlights();
    const refs = getRefs();
    if (refs.btnBefore) refs.btnBefore.classList.remove('active');
    if (refs.btnAfter) refs.btnAfter.classList.remove('active');
    if (refs.btnStop) refs.btnStop.disabled = true;
    if (refs.status && statusText) refs.status.textContent = statusText;
  }

  function ensureAudioLoaded() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return Promise.reject(new Error('瀏覽器不支援 WebAudio'));
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    if (audioBuffer) return Promise.resolve(audioBuffer);
    if (loadPromise) return loadPromise;
    loadPromise = fetch(DEMO_AUDIO_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      })
      .then(function (ab) {
        return audioCtx.decodeAudioData(ab);
      })
      .then(function (buf) {
        audioBuffer = buf;
        return buf;
      })
      .catch(function (err) {
        loadPromise = null;
        throw err;
      });
    return loadPromise;
  }

  function getRemovedCutSet() {
    const rm = new Set();
    document.querySelectorAll('#cutTranscript .cut-ng.removed').forEach(function (el) {
      if (el.dataset && el.dataset.cutId) rm.add(el.dataset.cutId);
    });
    return rm;
  }

  function buildConcatenatedBuffer(buf, keptSegs) {
    const sr = buf.sampleRate;
    const ch = buf.numberOfChannels;
    const fadeSamples = Math.max(8, Math.round(sr * 0.015)); // 15ms soft-ramp anti-pop
    const ranges = keptSegs.map(function (s) {
      const a = Math.max(0, Math.min(buf.length - 1, Math.round(s.start * sr)));
      const b = Math.max(a + 1, Math.min(buf.length, Math.round(s.end * sr)));
      return { id: s.id, start: a, end: b, len: b - a };
    });
    const totalLen = ranges.reduce(function (acc, r) { return acc + r.len; }, 0);
    const out = audioCtx.createBuffer(ch, Math.max(1, totalLen), sr);
    const sched = [];
    let cursor = 0;

    for (let i = 0; i < ranges.length; i += 1) {
      const r = ranges[i];
      const fLen = Math.min(fadeSamples, Math.floor(r.len / 3));
      for (let c = 0; c < ch; c += 1) {
        const src = buf.getChannelData(c);
        const dst = out.getChannelData(c);
        for (let k = 0; k < r.len; k += 1) {
          let sample = src[r.start + k];
          if (i > 0 && k < fLen) {
            sample *= Math.sin((k / fLen) * (Math.PI / 2));
          }
          if (i < ranges.length - 1 && k >= r.len - fLen) {
            sample *= Math.sin(((r.len - 1 - k) / fLen) * (Math.PI / 2));
          }
          dst[cursor + k] = sample;
        }
      }
      sched.push({
        id: r.id,
        tlStart: cursor / sr,
        tlEnd: (cursor + r.len) / sr,
      });
      cursor += r.len;
    }
    return { buffer: out, schedule: sched, duration: cursor / sr };
  }

  function startDemo(mode) {
    const refs = getRefs();
    if (playMode === mode) {
      stopPlayback('已停止試聽。');
      return;
    }
    stopPlayback('');
    playMode = mode;
    if (refs.btnBefore) refs.btnBefore.classList.toggle('active', mode === 'before');
    if (refs.btnAfter) refs.btnAfter.classList.toggle('active', mode === 'after');
    if (refs.btnStop) refs.btnStop.disabled = false;
    if (refs.status) refs.status.textContent = '正在載入專案示範語音…';

    ensureAudioLoaded()
      .then(function (buf) {
        if (playMode !== mode) return;
        let keptSegs = AUDIO_SEGMENTS;
        if (mode === 'after') {
          const rm = getRemovedCutSet();
          keptSegs = AUDIO_SEGMENTS.filter(function (s) {
            return rm.size > 0 ? !rm.has(s.id) : !s.ng;
          });
          if (keptSegs.length === 0) keptSegs = AUDIO_SEGMENTS.filter(function (s) { return !s.ng; });
        }
        const built = buildConcatenatedBuffer(buf, keptSegs);
        const src = audioCtx.createBufferSource();
        const gain = audioCtx.createGain();
        src.buffer = built.buffer;
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        gain.gain.linearRampToValueAtTime(1.0, audioCtx.currentTime + 0.02);
        src.connect(gain);
        gain.connect(audioCtx.destination);
        src.onended = function () {
          if (activeSource === src) {
            stopPlayback(
              mode === 'before'
                ? '剪前原音播放完畢，共 19.6 秒（含 3 段 NG 口吃）。'
                : '剪後成品播放完畢，共 ' + built.duration.toFixed(1) + ' 秒，已於切點套用 15ms 柔順淡入淡出。'
            );
          }
        };
        activeSource = src;
        activeGain = gain;
        scheduleItems = built.schedule;
        startCtxTime = audioCtx.currentTime;
        src.start(0);
        if (refs.status) {
          refs.status.textContent = mode === 'before'
            ? '正在播放剪前原音（完整保留口吃與停頓）…'
            : '正在播放剪後成品（已無縫跳切 ' + (AUDIO_SEGMENTS.length - keptSegs.length) + ' 段 NG 區間）…';
        }

        function tick() {
          if (!activeSource || !audioCtx) return;
          const elapsed = audioCtx.currentTime - startCtxTime;
          const hit = scheduleItems.find(function (it) { return elapsed >= it.tlStart && elapsed < it.tlEnd; });
          if (hit) highlightSegment(hit.id);
          rafId = requestAnimationFrame(tick);
        }
        rafId = requestAnimationFrame(tick);
      })
      .catch(function () {
        stopPlayback('本機音訊載入失敗，請確認瀏覽器音效權限。');
      });
  }

  function init() {
    const refs = getRefs();
    if (!refs.btnBefore || !refs.btnAfter) return;
    refs.btnBefore.addEventListener('click', function () { startDemo('before'); });
    refs.btnAfter.addEventListener('click', function () { startDemo('after'); });
    if (refs.btnStop) {
      refs.btnStop.addEventListener('click', function () { stopPlayback('已停止試聽。'); });
    }
    // 切換互動分頁或按下剪輯重設／單句剪除時自動停止，避免音畫狀態不同步
    document.querySelectorAll('[data-sb-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        if (tab.getAttribute('data-sb-tab') !== 'panel-cut' && playMode) {
          stopPlayback('已停止試聽。');
        }
      });
    });
    ['cutAllNgBtn', 'cutResetBtn'].forEach(function (id) {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', function () {
          if (playMode) stopPlayback('剪輯範圍已變更，請重新點擊試聽。');
        });
      }
    });
    if (refs.tr) {
      refs.tr.addEventListener('click', function (ev) {
        if (playMode && ev.target && ev.target.closest && ev.target.closest('.cut-ng')) {
          stopPlayback('剪輯範圍已變更，請重新點擊試聽。');
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
