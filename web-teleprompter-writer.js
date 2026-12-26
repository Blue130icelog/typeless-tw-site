// Typeless TW Web v3.2.0 — Cloud Teleprompter AI Script Writer & Offline Formatter
// 1:1 parity with Windows teleprompter_ai_service.py & Android TeleprompterAiWriterController.kt
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const FILLER_PHRASES = [
    '換句話說，', '簡單來說，', '值得特別注意的是，', '眾所周知，',
    '在這個部分我們可以看到，', '坦白講，', '老實說，',
  ];
  let _targetSec = 0, _writerBusy = false;

  function _countUnits(text) {
    if (typeof countSpokenUnits === 'function') return countSpokenUnits(text);
    const s = String(text || '')
      .replace(/\[(?:停頓|換氣|微笑|看鏡頭|看鏡頭微笑|切畫面|切空鏡|慢一點|放慢|強調|深呼吸|手勢|轉場|pause|smile|breath|cut)(?:[^\]\n]{0,16})\]/gi, '')
      .replace(/【([^【】\n]{1,40})】|\*\*([^*\n]{1,40})\*\*/g, '$1$2');
    const cjk = (s.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
    const words = (s.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
    return cjk + words * 2;
  }

  function targetPrompterCharBudget(cpm, targetSec) {
    const sec = Number(targetSec || 0);
    if (sec <= 0) return 0;
    const safeCpm = Math.max(90, Math.min(420, Math.trunc(Number(cpm) || 210)));
    return Math.max(30, Math.round((safeCpm * sec) / 60));
  }

  function computePrompterBudgetHint(text, cpm, targetSec) {
    const safeCpm = Math.max(90, Math.min(420, Math.trunc(Number(cpm) || 210)));
    const sec = Number(targetSec || 0);
    const units = _countUnits(text);
    const estSec = units <= 0 ? 0 : Math.max(1, Math.round((units / safeCpm) * 60));
    const durLbl = (typeof formatReadingDuration === 'function')
      ? formatReadingDuration(text, safeCpm)
      : (estSec <= 0 ? '約 0 秒' : `約 ${estSec} 秒`);
    if (sec <= 0) return `預估口播時長：${durLbl}（${units} 字）`;
    const tLbl = (sec >= 60 && sec % 60 === 0) ? `${sec / 60} 分鐘` : `${sec} 秒`;
    if (units === 0) return `目標 ${tLbl} · 建議約 ${targetPrompterCharBudget(safeCpm, sec)} 字`;
    const diff = estSec - sec;
    if (Math.abs(diff) <= 5) return `${units} 字 · ${durLbl} · 符合 ${tLbl}`;
    if (diff > 5) return `${units} 字 · ${durLbl} · 超時約 ${diff} 秒`;
    const remChars = Math.max(5, Math.round((Math.abs(diff) * safeCpm) / 60));
    return `${units} 字 · ${durLbl} · 距 ${tLbl} 尚有 ${remChars} 字`;
  }

  function insertPrompterStageCue(fullText, cursorPos, cueTag) {
    const txt = String(fullText || '');
    const pos = Math.max(0, Math.min(Math.trunc(Number(cursorPos) || 0), txt.length));
    const tag = String(cueTag || '[停頓]').trim() || '[停頓]';
    const pre = (pos === 0 || [' ', '\n', '　'].includes(txt[pos - 1])) ? '' : ' ';
    const suf = (pos < txt.length && [' ', '\n', '　'].includes(txt[pos])) ? '' : ' ';
    const ins = pre + tag + suf;
    return { text: txt.slice(0, pos) + ins + txt.slice(pos), cursor: pos + ins.length };
  }

  function offlineDraftPrompterScript(topic, targetSec) {
    const clean = String(topic || '今日重點分享').replace(/\s+/g, ' ').trim().slice(0, 48) || '今日重點分享';
    const eff = Number(targetSec) > 0 ? Number(targetSec) : 60;
    if (eff <= 35) {
      return `今天用 30 秒帶大家看懂【${clean}】最關鍵的重點。[停頓]\n\n很多人一開始容易忽略細節，其實只要掌握【核心原則】，就能大幅減少走冤枉路。\n\n覺得實用的話記得先收藏起來，我們下支影片見。`;
    }
    return `很多人常問我關於【${clean}】到底該怎麼判斷？今天一次幫大家整理清楚。[停頓]\n\n第一個重點，先確認【目前現況與核心目標】，不要急著一次改太多細節。\n第二個重點，觀察執行後的【關鍵變化數據】，每一步都有依據才安心。[停頓]\n第三個重點，遇到不確定的狀況時，優先尋求【專業評估與建議】。\n\n把這三個原則記下來，日常執行就會非常輕鬆。歡迎分享給需要的朋友。`;
  }

  function offlineSpokenPrompterScript(src) {
    let text = String(src || '').replace(/\r\n?/g, '\n').trim();
    if (!text) return '';
    text = text.replace(/\*\*([^*]+)\*\*/g, '【$1】');
    text = text.replace(/【[^【】\n]*】|(\d+(?:\.\d+)?%)/g, function (m, pct) { return pct ? ('【' + pct + '】') : m; });
    const out = [];
    for (const rawLine of text.split('\n')) {
      const ln = rawLine.trim();
      if (!ln) continue;
      const parts = ln.split(/([。！？!?；;])/);
      let buf = '';
      const segs = [];
      for (const p of parts) {
        buf += p;
        if (/^[。！？!?；;]$/.test(p) && buf.trim().length >= 14) {
          segs.push(buf.trim());
          buf = '';
        }
      }
      if (buf.trim()) segs.push(buf.trim());
      out.push(segs.join('\n'));
    }
    return out.join('\n\n');
  }

  function offlineCondensePrompterScript(src, cpm, targetSec) {
    let cleaned = offlineSpokenPrompterScript(src);
    if (!cleaned) return '';
    for (const fp of FILLER_PHRASES) cleaned = cleaned.split(fp).join('');
    const budget = targetPrompterCharBudget(cpm, Number(targetSec) > 0 ? Number(targetSec) : 60);
    if (_countUnits(cleaned) <= budget) return cleaned;
    const sentences = (cleaned.match(/[^。！？!?\n]+[。！？!?\n]?/g) || []).map(s => s.trim()).filter(Boolean);
    const kept = [];
    let used = 0;
    for (const s of sentences) {
      const u = _countUnits(s);
      if (kept.length > 0 && used + u > budget) break;
      kept.push(s);
      used += u;
    }
    return kept.join('\n');
  }

  function updatePrompterBudgetBadge() {
    const ed = document.getElementById('prompterEditor');
    const lbl = document.getElementById('prompterDurationLbl');
    if (!ed || !lbl) return;
    lbl.textContent = computePrompterBudgetHint(ed.value || '', 210, _targetSec);
  }

  function onPrompterTargetSecChanged(val) {
    _targetSec = Math.max(0, Math.trunc(Number(val) || 0));
    updatePrompterBudgetBadge();
  }

  function _applyEditorText(nextText, cursorPos) {
    const ed = document.getElementById('prompterEditor');
    if (!ed) return;
    ed.value = nextText;
    if (typeof onPrompterEditorInput === 'function') onPrompterEditorInput(nextText);
    updatePrompterBudgetBadge();
    if (typeof cursorPos === 'number') {
      try { ed.focus(); ed.setSelectionRange(cursorPos, cursorPos); } catch (_) {}
    }
  }

  function insertWebPrompterPauseCue() {
    const ed = document.getElementById('prompterEditor');
    if (!ed) return;
    const pos = typeof ed.selectionStart === 'number' ? ed.selectionStart : ed.value.length;
    const res = insertPrompterStageCue(ed.value, pos, '[停頓]');
    _applyEditorText(res.text, res.cursor);
  }

  async function runWebPrompterWriter(mode) {
    if (_writerBusy) return;
    const ed = document.getElementById('prompterEditor');
    const st = document.getElementById('prompterVoiceStatus');
    const sel = document.getElementById('prompterScriptSelect');
    if (!ed) return;
    const startScriptId = sel ? String(sel.value || '') : '';
    const isSameScript = function () { return !sel || String(sel.value || '') === startScriptId; };
    const effSec = _targetSec > 0 ? _targetSec : (mode === 'condense' ? 60 : 0);
    const budget = effSec > 0 ? targetPrompterCharBudget(210, effSec) : 220;
    let srcText = String(ed.value || '').trim();

    if (mode === 'draft') {
      const topic = (typeof TypelessWebModal !== 'undefined' && TypelessWebModal.prompt)
        ? await TypelessWebModal.prompt('AI 口播擬稿', '請輸入想分享的主題或三個重點（未填金鑰亦可使用本機口播範本）：', {
          placeholder: '例如：孕期水腫居家照護三個重點',
          confirmText: '開始擬稿',
        })
        : '';
      if (topic === null) return;
      srcText = String(topic || '').trim() || '今日重點分享';
    } else if (!srcText) {
      if (typeof showToast === 'function') showToast('請先在下方講稿區輸入文字', 'warn');
      return;
    }

    _writerBusy = true;
    try {
      const hasAi = (typeof hasAnyConfiguredAiKey === 'function')
        ? hasAnyConfiguredAiKey()
        : Boolean(typeof state !== 'undefined' && (state.apiKey || state.groqKey));

      if (hasAi && typeof callActiveTextStream === 'function') {
        try {
          if (st) st.textContent = '正在為您整理台灣繁體口播講稿...';
          const sys = `你是台灣專業短影音與演講口播編劇。請使用自然好唸的台灣繁體中文短句，將重點關鍵詞以【重點】標記，換氣處適度加入 [停頓]，不要輸出標題、星號說明或多餘前言。${effSec > 0 ? `目標口播時長約 ${effSec} 秒（請嚴格控制在約 ${budget} 字以內）。` : ''}`;
          const usr = mode === 'draft'
            ? `請針對主題「${srcText}」撰寫可直接上鏡朗讀的口播講稿。`
            : (mode === 'condense'
              ? `請保留核心觀點，將以下講稿精簡濃縮至約 ${budget} 字以內，適合限時口播：\n\n${srcText}`
              : `請將以下書面文字改寫成自然順口、好換氣的口播提詞講稿：\n\n${srcText}`);
          const out = await callActiveTextStream(usr, sys, function (partial) {
            if (ed && partial && isSameScript()) ed.value = partial;
          });
          if (!isSameScript()) return;
          const cleanRaw = String(out || '').trim();
          const clean = (typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(cleanRaw) : cleanRaw;
          if (clean) {
            _applyEditorText(clean);
            if (st) st.textContent = '已完成 AI 口播講稿整理，可直接按「開始提詞」。';
            return;
          }
        } catch (_) {
          // 自動退回本機離線排版
        }
      }

      if (!isSameScript()) return;
      const fbRaw = mode === 'draft'
        ? offlineDraftPrompterScript(srcText, effSec)
        : (mode === 'condense' ? offlineCondensePrompterScript(srcText, 210, effSec) : offlineSpokenPrompterScript(srcText));
      const fallback = (typeof formatByOutputChineseScript === 'function') ? formatByOutputChineseScript(fbRaw) : fbRaw;
      _applyEditorText(fallback);
      if (st) st.textContent = '已套用本機口播分段與重點標記（免金鑰離線可用）。';
    } finally {
      _writerBusy = false;
    }
  }

  if (typeof document !== 'undefined') {
    const bindWriterInit = function () {
      const ed = document.getElementById('prompterEditor');
      if (ed && !ed._tpWriterBound && typeof ed.addEventListener === 'function') {
        ed._tpWriterBound = true;
        ed.addEventListener('input', updatePrompterBudgetBadge);
      }
      updatePrompterBudgetBadge();
    };
    if (document.readyState === 'loading' && typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', bindWriterInit);
    } else {
      bindWriterInit();
    }
  }

  return {
    targetPrompterCharBudget,
    computePrompterBudgetHint,
    insertPrompterStageCue,
    offlineDraftPrompterScript,
    offlineSpokenPrompterScript,
    offlineCondensePrompterScript,
    updatePrompterBudgetBadge,
    onPrompterTargetSecChanged,
    insertWebPrompterPauseCue,
    runWebPrompterWriter,
  };
});
