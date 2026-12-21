// Typeless TW Web v3.0.0 — Dual-Track Audio Optimizer (24kbps Opus / 12kHz Silence-Valley Slices), AudioWorklet, WakeLock & Checkpoint Store
(function (global) {
  'use strict';

  const DIRECT_AUDIO_EXTS = new Set(['mp3', 'm4a', 'aac', 'ogg', 'opus', 'webm', 'flac']);

  function pickSupportedOpusMime() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    for (const c of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm']) {
      try { if (MediaRecorder.isTypeSupported(c)) return c; } catch {}
    }
    return '';
  }

  function createOptimalMediaRecorder(stream) {
    const mime = pickSupportedOpusMime();
    const opts = mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 };
    try {
      return new MediaRecorder(stream, opts);
    } catch {
      return mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    }
  }

  function _guessMime(file) {
    const t = String(file?.type || '').toLowerCase();
    if (t && t !== 'audio/x-m4a' && t !== 'audio/x-wav') return t.split(';')[0];
    const ext = String(file?.name || '').toLowerCase().split('.').pop();
    const map = {
      m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska',
      m4v: 'video/mp4', aac: 'audio/aac', mp3: 'audio/mp3', wav: 'audio/wav',
      ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac',
    };
    return map[ext] || 'audio/mp4';
  }

  function _isVideoFile(file) {
    const t = String(file?.type || '').toLowerCase();
    if (t.startsWith('video/')) return true;
    const ext = String(file?.name || '').toLowerCase().split('.').pop();
    return ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', '3gp', 'wmv'].includes(ext);
  }

  function _encodeWavSlice(samples, startIdx, endIdx, sampleRate) {
    const len = Math.max(1, endIdx - startIdx);
    const buf = new ArrayBuffer(44 + len * 2);
    const dv = new DataView(buf);
    const w = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + len * 2, true);
    w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, len * 2, true);
    let offset = 44;
    for (let i = startIdx; i < endIdx; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /**
   * 雙軌極速音訊切片策略：
   * - 已壓縮純音檔（.mp3/.m4a/.ogg/.webm/.aac/.flac）且 <= 14 MB：直接原檔直傳，零 11 倍 WAV 膨脹！
   * - 影片檔或超大檔案：以 OfflineAudioContext 超高速（30 分鐘 < 1 秒）轉為 12kHz 單聲道 WAV 並於 ±12s 靜音谷切分。
   */
  async function prepareOptimalMediaChunks(file, chunkSec = 180, targetRate = 12000) {
    const ext = String(file?.name || '').toLowerCase().split('.').pop();
    const isVid = _isVideoFile(file);
    if (!isVid && DIRECT_AUDIO_EXTS.has(ext) && file.size <= 14 * 1024 * 1024) {
      return {
        direct: true,
        sampleRate: 0,
        duration: 0,
        chunks: [{ blob: file, mime: _guessMime(file), name: file.name, offsetSec: 0, durationSec: 0 }],
      };
    }
    const AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) throw new Error('此瀏覽器不支援 Web Audio API 抽音。');
    const ab = await file.arrayBuffer();
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      const rate = Math.max(8000, Math.min(16000, Number(targetRate) || 12000));
      const outLen = Math.max(1, Math.floor(decoded.duration * rate));
      const offCtx = new OfflineAudioContext(1, outLen, rate);
      const src = offCtx.createBufferSource();
      src.buffer = decoded;
      src.connect(offCtx.destination);
      src.start(0);
      const rendered = await offCtx.startRendering();
      const samples = rendered.getChannelData(0);
      const stepSamples = Math.floor(chunkSec * rate);
      const marginSamples = Math.floor(Math.min(12, chunkSec * 0.15) * rate);
      const winSamples = Math.floor(0.12 * rate);
      const chunks = [];
      let s = 0, part = 1;
      const stem = String(file.name || 'media').replace(/\.[^.]+$/, '');
      while (s < samples.length) {
        let e = Math.min(samples.length, s + stepSamples);
        if (samples.length - s > stepSamples + Math.floor(15 * rate)) {
          const lo = Math.max(s + Math.floor(30 * rate), e - marginSamples);
          const hi = Math.min(samples.length - winSamples, e + marginSamples);
          let bestPos = e, bestEnergy = Infinity;
          for (let pos = lo; pos < hi; pos += winSamples) {
            let acc = 0;
            for (let k = 0; k < winSamples; k += 4) { const v = samples[pos + k]; acc += v * v; }
            if (acc < bestEnergy) { bestEnergy = acc; bestPos = pos + (winSamples >> 1); }
          }
          e = bestPos;
        } else {
          e = samples.length;
        }
        chunks.push({
          blob: _encodeWavSlice(samples, s, e, rate),
          mime: 'audio/wav',
          name: `${stem}_part${part++}.wav`,
          offsetSec: s / rate,
          durationSec: (e - s) / rate,
        });
        s = e;
      }
      return { direct: false, sampleRate: rate, duration: samples.length / rate, chunks };
    } finally {
      try { await ctx.close(); } catch {}
    }
  }

  // ---------- AudioWorklet Zero-Dropout PCM16 Capture (with ScriptProcessor Fallback) ----------
  const WORKLET_CODE = `
    class TtwPcmCaptureProcessor extends AudioWorkletProcessor {
      constructor() { super(); this._buf = []; this._len = 0; }
      process(inputs) {
        const ch = inputs && inputs[0] && inputs[0][0];
        if (!ch || !ch.length) return true;
        this._buf.push(new Float32Array(ch));
        this._len += ch.length;
        if (this._len >= 4096) {
          const out = new Float32Array(this._len);
          let off = 0;
          for (const b of this._buf) { out.set(b, off); off += b.length; }
          this._buf = []; this._len = 0;
          this.port.postMessage(out, [out.buffer]);
        }
        return true;
      }
    }
    registerProcessor('ttw-pcm-capture', TtwPcmCaptureProcessor);
  `;

  function _downsampleInt16(float32, srcRate) {
    const ratio = Math.max(1, (Number(srcRate) || 48000) / 16000);
    const newLen = Math.max(1, Math.floor(float32.length / ratio));
    const out = new Int16Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(float32.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += float32[j];
      const v = Math.max(-1, Math.min(1, sum / (end - start)));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }

  async function attachPcm16Capture(audioCtx, sourceNode, onPcm16) {
    const srcRate = audioCtx.sampleRate || 48000;
    if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined' && typeof Blob !== 'undefined') {
      let url = '';
      try {
        url = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'application/javascript' }));
        await audioCtx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(audioCtx, 'ttw-pcm-capture');
        node.port.onmessage = (ev) => {
          if (ev.data && ev.data.length) onPcm16(_downsampleInt16(ev.data, srcRate));
        };
        sourceNode.connect(node);
        return { disconnect() { try { node.port.onmessage = null; node.disconnect(); } catch {} } };
      } catch {
        if (url) try { URL.revokeObjectURL(url); } catch {}
      }
    }
    const sp = audioCtx.createScriptProcessor(4096, 1, 1);
    sourceNode.connect(sp);
    sp.connect(audioCtx.destination);
    sp.onaudioprocess = (e) => {
      onPcm16(_downsampleInt16(e.inputBuffer.getChannelData(0), srcRate));
    };
    return { disconnect() { try { sp.onaudioprocess = null; sp.disconnect(); } catch {} } };
  }

  // ---------- Screen Wake Lock Guard ----------
  const _wakeLocks = new Set();
  let _activeSentinel = null;
  async function _syncWakeLock() {
    if (!global.navigator?.wakeLock?.request) return;
    if (_wakeLocks.size > 0 && !_activeSentinel) {
      try {
        _activeSentinel = await global.navigator.wakeLock.request('screen');
        _activeSentinel.addEventListener('release', () => { _activeSentinel = null; });
      } catch {}
    } else if (_wakeLocks.size === 0 && _activeSentinel) {
      try { await _activeSentinel.release(); } catch {}
      _activeSentinel = null;
    }
  }
  const ScreenWakeLockGuard = {
    acquire(tag) { _wakeLocks.add(tag || 'default'); _syncWakeLock(); },
    release(tag) { _wakeLocks.delete(tag || 'default'); _syncWakeLock(); },
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && _wakeLocks.size > 0) _syncWakeLock();
    });
  }

  // ---------- Chunk Checkpoint Store (Resume Long Transcriptions / Translations) ----------
  const ChunkCheckpointStore = {
    makeKey(file, taskKey) {
      return `ckpt:${taskKey}:${file?.name || ''}:${file?.size || 0}:${file?.lastModified || 0}`;
    },
    async load(key) {
      if (global.WebStorageVault?.idbGet) {
        const v = await global.WebStorageVault.idbGet(key);
        if (v) return v;
      }
      try { const raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
    },
    async save(key, data) {
      if (global.WebStorageVault?.idbSet) {
        const ok = await global.WebStorageVault.idbSet(key, data);
        if (ok) return true;
      }
      try { sessionStorage.setItem(key, JSON.stringify(data)); return true; } catch { return false; }
    },
    async clear(key) {
      if (global.WebStorageVault?.idbDel) await global.WebStorageVault.idbDel(key);
      try { sessionStorage.removeItem(key); } catch {}
    },
  };

  global.AudioCompressorWeb = {
    pickSupportedOpusMime,
    createOptimalMediaRecorder,
    prepareOptimalMediaChunks,
    attachPcm16Capture,
    ScreenWakeLockGuard,
    ChunkCheckpointStore,
  };
})(typeof window !== 'undefined' ? window : globalThis);
