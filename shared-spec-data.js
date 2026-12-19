// 自動產生之三平台共用規格常數（來源：typeless-tw/shared_spec/*.json）。
// 請勿手動編輯本檔！修改規格後請執行 `python scripts/sync_shared_spec.py` 同步 Win / Android / Web。
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') root.SHARED_SPEC = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  return {
  "EXPECTED_LANGUAGE_COUNT": 25,
  "PROVIDER_ORDER": [
    "gemini",
    "openai",
    "claude",
    "deepseek"
  ],
  "VERSION_CHECK_API_URL": "https://api.github.com/repos/Blue130icelog/typeless-tw-site/contents/version.json",
  "VERSION_CHECK_RAW_URL": "https://raw.githubusercontent.com/Blue130icelog/typeless-tw-site/main/version.json",
  "DEFAULT_DOWNLOAD_PAGE": "https://blue130icelog.github.io/typeless-tw-site/downloads.html",
  "MANIFEST_ED25519_PUBLIC_KEY": "cb8278e32a55ab837b9c4c1091eac700b395e0df21cc56f489b7c5438e7500f1",
  "VERTICAL_SAFE_BOTTOM_PCT": 71,
  "VERTICAL_SAFE_SIDE_MARGIN_PCT": 11,
  "TELEMETRY_DEFAULT_OPT_IN": false,
  "COLORS": {
    "surface_dark_hex": "#0B0E14",
    "surface_dark_rgba": "rgba(11, 14, 20, 248)",
    "surface_dark_glass_argb": "#F60E121B",
    "surface_card_hex": "#141923",
    "surface_card_rgba": "rgba(20, 25, 35, 248)",
    "surface_card_glass_argb": "#E6141923",
    "surface_btn_rgba": "rgba(29, 36, 52, 245)",
    "border_accent_hex": "#818CF8",
    "border_accent_rgba": "rgba(129, 140, 248, 96)",
    "border_subtle_hex": "#1F2636",
    "border_subtle_rgba": "rgba(31, 38, 54, 255)",
    "text_primary_hex": "#F8FAFC",
    "text_secondary_hex": "#E2E8F0",
    "text_muted_hex": "#8B95A9",
    "text_danger_hex": "#FDA4AF",
    "accent_zhuyin_hex": "#FDE047",
    "accent_pinyin_hex": "#818CF8",
    "accent_boshiamy_hex": "#34D399",
    "accent_primary_hex": "#4F46E5",
    "accent_primary_dark_hex": "#6366F1",
    "accent_success_hex": "#10B981"
  },
  "METRICS": {
    "radius_card": 16,
    "radius_tile": 10,
    "radius_button": 10,
    "fade_in_ms": 160,
    "fade_out_ms": 180
  },
  "NO_SPEECH_TOKEN": "[[NO_SPEECH]]",
  "HALLUCINATION_EXACT": [
    "謝謝觀看",
    "謝謝收看",
    "感謝觀看",
    "感謝收看",
    "感謝您的觀看",
    "謝謝大家的觀看",
    "謝謝大家的收看",
    "請不吝點讚訂閱轉發打賞支持明鏡與點點欄目",
    "請按讚訂閱",
    "請訂閱我的頻道",
    "歡迎訂閱",
    "訂閱頻道",
    "字幕由社區提供",
    "字幕由amaraorg社區提供",
    "由amaraorg社區提供",
    "中文字幕",
    "繁體中文",
    "台灣繁體中文",
    "以下是台灣繁體中文",
    "thanksforwatching",
    "thankyouforwatching",
    "pleasesubscribe",
    "subtitlesbytheamaraorgcommunity",
    "mbc뉴스",
    "ご視聴ありがとうございました"
  ],
  "LANGUAGES_META": [
    {
      "id": "zh_tw",
      "label": "繁體中文（外語翻台灣繁中）",
      "bcp47": "zh-TW"
    },
    {
      "id": "taiwanese",
      "label": "台語／台灣閩南語（媠聲真人發音）",
      "bcp47": "zh-TW"
    },
    {
      "id": "hak_tw",
      "label": "客語／台灣客家話（四縣／海陸腔）",
      "bcp47": "zh-TW"
    },
    {
      "id": "yue",
      "label": "粵語／廣東話（香港繁體）",
      "bcp47": "zh-HK"
    },
    {
      "id": "zh_cn",
      "label": "簡體中文（简体中文）",
      "bcp47": "zh-CN"
    },
    {
      "id": "ja",
      "label": "日文（日本語）",
      "bcp47": "ja-JP"
    },
    {
      "id": "ko",
      "label": "韓文（한국어）",
      "bcp47": "ko-KR"
    },
    {
      "id": "id",
      "label": "印尼文（Bahasa Indonesia）",
      "bcp47": "id-ID"
    },
    {
      "id": "ms",
      "label": "馬來文（Bahasa Melayu）",
      "bcp47": "ms-MY"
    },
    {
      "id": "vi",
      "label": "越南文（Tiếng Việt）",
      "bcp47": "vi-VN"
    },
    {
      "id": "th",
      "label": "泰文（ภาษาไทย）",
      "bcp47": "th-TH"
    },
    {
      "id": "tl",
      "label": "菲律賓文／他加祿語（Filipino / Tagalog）",
      "bcp47": "fil-PH"
    },
    {
      "id": "my",
      "label": "緬甸文（မြန်မာဘာသာ）",
      "bcp47": "my-MM"
    },
    {
      "id": "km",
      "label": "柬埔寨文／高棉語（ភាសាខ្មែរ）",
      "bcp47": "km-KH"
    },
    {
      "id": "hi",
      "label": "印度文／印地語（हिन्दी / Hindi）",
      "bcp47": "hi-IN"
    },
    {
      "id": "en",
      "label": "英文（English）",
      "bcp47": "en-US"
    },
    {
      "id": "es",
      "label": "西班牙文（Español）",
      "bcp47": "es-ES"
    },
    {
      "id": "fr",
      "label": "法文（Français）",
      "bcp47": "fr-FR"
    },
    {
      "id": "de",
      "label": "德文（Deutsch）",
      "bcp47": "de-DE"
    },
    {
      "id": "it",
      "label": "義大利文（Italiano）",
      "bcp47": "it-IT"
    },
    {
      "id": "pt",
      "label": "葡萄牙文（Português）",
      "bcp47": "pt-BR"
    },
    {
      "id": "ru",
      "label": "俄文（Русский）",
      "bcp47": "ru-RU"
    },
    {
      "id": "nl",
      "label": "荷蘭文（Nederlands）",
      "bcp47": "nl-NL"
    },
    {
      "id": "tr",
      "label": "土耳其文（Türkçe）",
      "bcp47": "tr-TR"
    },
    {
      "id": "ar",
      "label": "阿拉伯文（العربية）",
      "bcp47": "ar-SA"
    }
  ]
};
});
