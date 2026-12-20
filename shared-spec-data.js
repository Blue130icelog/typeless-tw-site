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
  ],
  "MODELS_CATALOG": {
    "schema_version": 1,
    "catalog_seq": 2026122001,
    "catalog_url": "https://blue130icelog.github.io/typeless-tw-site/data/models_catalog.json",
    "catalog_raw_url": "https://raw.githubusercontent.com/Blue130icelog/typeless-tw-site/main/data/models_catalog.json",
    "tiers": [
      {
        "id": "fast",
        "label": "極速省額度",
        "short_label": "極速",
        "icon": "zap",
        "desc": "最低延遲、最省額度，自動對應最新輕量模型"
      },
      {
        "id": "balanced",
        "label": "均衡主力",
        "short_label": "均衡",
        "icon": "sparkles",
        "desc": "推薦預設：速度與繁中潤飾最佳平衡，永不過時"
      },
      {
        "id": "pro",
        "label": "旗艦精準",
        "short_label": "旗艦",
        "icon": "layers",
        "desc": "最高推理與專業術語精準度，適合長文與專業改寫"
      }
    ],
    "providers": {
      "gemini": {
        "label": "Google Gemini",
        "short_label": "Gemini",
        "default_base_url": "https://generativelanguage.googleapis.com",
        "default_model": "gemini-flash-latest",
        "supports_native_audio": true,
        "tier_targets": {
          "fast": "gemini-flash-lite-latest",
          "balanced": "gemini-flash-latest",
          "pro": "gemini-pro-latest",
          "audio_long": "gemini-transcribe-1"
        },
        "models": [
          {
            "id": "gemini-flash-latest",
            "label": "Gemini Flash Latest（推薦：自動對應最新穩定 Flash，不失效）",
            "tier": "balanced",
            "badge": "推薦常青",
            "audio": true
          },
          {
            "id": "gemini-3.8-flash",
            "label": "Gemini 3.8 Flash（Google 官方最新主力模型）",
            "tier": "balanced",
            "badge": "最新主力",
            "audio": true
          },
          {
            "id": "gemini-transcribe-1",
            "label": "Gemini Transcribe 1（最新專用聽打・8 小時＋詞級時間戳）",
            "tier": "audio_long",
            "badge": "專用聽打",
            "audio": true
          },
          {
            "id": "gemini-transcribe-live-1",
            "label": "Gemini Transcribe Live 1（最新即時串流抗噪聽打）",
            "tier": "fast",
            "badge": "即時串流",
            "audio": true
          },
          {
            "id": "gemini-flash-lite-latest",
            "label": "Gemini Flash-Lite Latest（極速、最省額度）",
            "tier": "fast",
            "badge": "極速常青",
            "audio": true
          },
          {
            "id": "gemini-pro-latest",
            "label": "Gemini Pro Latest（複雜改寫與專業術語最精準）",
            "tier": "pro",
            "badge": "旗艦常青",
            "audio": true
          }
        ]
      },
      "openai": {
        "label": "OpenAI",
        "short_label": "OpenAI",
        "default_base_url": "https://api.openai.com/v1",
        "default_model": "gpt-4o-mini",
        "supports_native_audio": true,
        "tier_targets": {
          "fast": "gpt-4o-mini",
          "balanced": "gpt-4o-mini",
          "pro": "gpt-4.1",
          "audio_long": "gpt-4o-mini"
        },
        "models": [
          {
            "id": "gpt-4o-mini",
            "label": "GPT-4o mini（推薦：極速、高性價比）",
            "tier": "balanced",
            "badge": "推薦主力",
            "audio": true
          },
          {
            "id": "gpt-4.1-mini",
            "label": "GPT-4.1 mini（新一代精準快速模型）",
            "tier": "balanced",
            "badge": "新一代",
            "audio": false
          },
          {
            "id": "gpt-4.1-nano",
            "label": "GPT-4.1 nano（超低延遲、極省額度）",
            "tier": "fast",
            "badge": "極速省額",
            "audio": false
          },
          {
            "id": "gpt-4.1",
            "label": "GPT-4.1（高階專業潤飾與翻譯）",
            "tier": "pro",
            "badge": "旗艦精準",
            "audio": false
          },
          {
            "id": "gpt-4o",
            "label": "GPT-4o（全能多模態旗艦）",
            "tier": "pro",
            "badge": "多模態",
            "audio": true
          }
        ]
      },
      "claude": {
        "label": "Anthropic Claude",
        "short_label": "Claude",
        "default_base_url": "https://api.anthropic.com",
        "default_model": "claude-sonnet-4-5",
        "supports_native_audio": false,
        "tier_targets": {
          "fast": "claude-haiku-4-5",
          "balanced": "claude-sonnet-4-5",
          "pro": "claude-opus-4-1",
          "audio_long": "claude-sonnet-4-5"
        },
        "models": [
          {
            "id": "claude-sonnet-4-5",
            "label": "Claude Sonnet 4.5（推薦：繁中潤飾與英文文筆極佳）",
            "tier": "balanced",
            "badge": "推薦主力",
            "audio": false
          },
          {
            "id": "claude-haiku-4-5",
            "label": "Claude Haiku 4.5（極速回應、低延遲）",
            "tier": "fast",
            "badge": "極速省額",
            "audio": false
          },
          {
            "id": "claude-opus-4-1",
            "label": "Claude Opus 4.1（最高品質專業寫作）",
            "tier": "pro",
            "badge": "旗艦精準",
            "audio": false
          }
        ]
      },
      "deepseek": {
        "label": "DeepSeek",
        "short_label": "DeepSeek",
        "default_base_url": "https://api.deepseek.com/v1",
        "default_model": "deepseek-chat",
        "supports_native_audio": false,
        "tier_targets": {
          "fast": "deepseek-chat",
          "balanced": "deepseek-chat",
          "pro": "deepseek-reasoner",
          "audio_long": "deepseek-chat"
        },
        "models": [
          {
            "id": "deepseek-chat",
            "label": "DeepSeek Chat / V3（推薦：速度快、中文潤飾極佳）",
            "tier": "balanced",
            "badge": "推薦主力",
            "audio": false
          },
          {
            "id": "deepseek-reasoner",
            "label": "DeepSeek Reasoner / R1（深度推理與複雜改寫）",
            "tier": "pro",
            "badge": "旗艦推理",
            "audio": false
          }
        ]
      },
      "groq": {
        "label": "Groq（極速免費推論）",
        "short_label": "Groq",
        "default_base_url": "https://api.groq.com/openai/v1",
        "default_model": "llama-3.3-70b-versatile",
        "supports_native_audio": false,
        "tier_targets": {
          "fast": "llama-3.1-8b-instant",
          "balanced": "llama-3.3-70b-versatile",
          "pro": "qwen/qwen3-32b",
          "audio_long": "llama-3.3-70b-versatile"
        },
        "models": [
          {
            "id": "llama-3.3-70b-versatile",
            "label": "Llama 3.3 70B（推薦：高速均衡）",
            "tier": "balanced",
            "badge": "推薦免費",
            "audio": false
          },
          {
            "id": "qwen/qwen3-32b",
            "label": "Qwen3 32B（繁中潤飾極佳）",
            "tier": "pro",
            "badge": "繁中強項",
            "audio": false
          },
          {
            "id": "meta-llama/llama-4-scout-17b-16e-instruct",
            "label": "Llama 4 Scout 17B（新一代極速）",
            "tier": "fast",
            "badge": "新一代",
            "audio": false
          },
          {
            "id": "llama-3.1-8b-instant",
            "label": "Llama 3.1 8B Instant（極速回應）",
            "tier": "fast",
            "badge": "極速省額",
            "audio": false
          }
        ]
      },
      "openrouter": {
        "label": "OpenRouter（跨廠百款模型）",
        "short_label": "OpenRouter",
        "default_base_url": "https://openrouter.ai/api/v1",
        "default_model": "deepseek/deepseek-chat-v3-0324:free",
        "supports_native_audio": false,
        "tier_targets": {
          "fast": "deepseek/deepseek-chat-v3-0324:free",
          "balanced": "deepseek/deepseek-chat-v3-0324:free",
          "pro": "qwen/qwen3-235b-a22b",
          "audio_long": "deepseek/deepseek-chat-v3-0324:free"
        },
        "models": [
          {
            "id": "deepseek/deepseek-chat-v3-0324:free",
            "label": "DeepSeek V3 0324（免費・中文強）",
            "tier": "balanced",
            "badge": "免費推薦",
            "audio": false
          },
          {
            "id": "qwen/qwen3-235b-a22b",
            "label": "Qwen3 235B A22B（繁中旗艦）",
            "tier": "pro",
            "badge": "旗艦精準",
            "audio": false
          },
          {
            "id": "openai/gpt-4.1-mini",
            "label": "OpenAI GPT-4.1 mini（跨廠路由）",
            "tier": "balanced",
            "badge": "跨廠主力",
            "audio": false
          },
          {
            "id": "anthropic/claude-sonnet-4",
            "label": "Claude Sonnet 4（跨廠路由）",
            "tier": "pro",
            "badge": "跨廠文筆",
            "audio": false
          }
        ]
      }
    },
    "special_tracks": {
      "gemini_realtime_ws": [
        "models/gemini-transcribe-live-1",
        "models/gemini-3.5-transcribe-live",
        "models/gemini-3.8-live"
      ],
      "gemini_medical_pro": [
        "gemini-pro-latest",
        "gemini-flash-latest"
      ],
      "gemini_medical_fast": [
        "gemini-flash-latest",
        "gemini-flash-lite-latest"
      ],
      "gemini_vision_ocr": [
        "gemini-flash-latest",
        "gemini-3.8-flash",
        "gemini-pro-latest"
      ],
      "gemini_audio_scoring": [
        "gemini-flash-latest",
        "gemini-3.8-flash",
        "gemini-flash-lite-latest"
      ],
      "openai_vision_ocr": [
        "gpt-4o-mini",
        "gpt-4.1-mini"
      ],
      "openai_stt_chain": [
        "gpt-4o-transcribe",
        "gpt-4o-mini-transcribe",
        "whisper-1"
      ],
      "deepgram_stt_chain": [
        "nova-3",
        "nova-2"
      ],
      "groq_stt_chain": [
        "whisper-large-v3-turbo",
        "whisper-large-v3"
      ]
    },
    "deprecation_map": [
      {
        "pattern": "gemini-1.0-*",
        "replacement": "gemini-flash-latest"
      },
      {
        "pattern": "gemini-1.5-pro*",
        "replacement": "gemini-pro-latest"
      },
      {
        "pattern": "gemini-1.5-*",
        "replacement": "gemini-flash-latest"
      },
      {
        "pattern": "gemini-2.0-flash-lite*",
        "replacement": "gemini-flash-lite-latest"
      },
      {
        "pattern": "gemini-2.0-*",
        "replacement": "gemini-flash-latest"
      },
      {
        "pattern": "gemini-2.5-flash-lite*",
        "replacement": "gemini-flash-lite-latest"
      },
      {
        "pattern": "gemini-2.5-pro*",
        "replacement": "gemini-pro-latest"
      },
      {
        "pattern": "gemini-2.5-flash*",
        "replacement": "gemini-flash-latest"
      },
      {
        "pattern": "gemini-exp-*",
        "replacement": "gemini-flash-latest"
      },
      {
        "pattern": "gpt-3.5-*",
        "replacement": "gpt-4o-mini"
      },
      {
        "pattern": "gpt-4-0*",
        "replacement": "gpt-4.1"
      },
      {
        "pattern": "gpt-4-1106*",
        "replacement": "gpt-4.1"
      },
      {
        "pattern": "gpt-4-turbo*",
        "replacement": "gpt-4.1"
      },
      {
        "pattern": "gpt-4.5-preview*",
        "replacement": "gpt-4.1"
      },
      {
        "pattern": "claude-2*",
        "replacement": "claude-sonnet-4-5"
      },
      {
        "pattern": "claude-instant*",
        "replacement": "claude-haiku-4-5"
      },
      {
        "pattern": "claude-3-opus*",
        "replacement": "claude-opus-4-1"
      },
      {
        "pattern": "claude-3-haiku*",
        "replacement": "claude-haiku-4-5"
      },
      {
        "pattern": "claude-3-5-haiku*",
        "replacement": "claude-haiku-4-5"
      },
      {
        "pattern": "claude-3-sonnet*",
        "replacement": "claude-sonnet-4-5"
      },
      {
        "pattern": "claude-3-5-sonnet*",
        "replacement": "claude-sonnet-4-5"
      },
      {
        "pattern": "claude-3-7-sonnet*",
        "replacement": "claude-sonnet-4-5"
      },
      {
        "pattern": "llama3-70b-8192",
        "replacement": "llama-3.3-70b-versatile"
      },
      {
        "pattern": "llama3-8b-8192",
        "replacement": "llama-3.1-8b-instant"
      },
      {
        "pattern": "mixtral-8x7b-32768",
        "replacement": "llama-3.3-70b-versatile"
      },
      {
        "pattern": "gemma-7b-it",
        "replacement": "llama-3.1-8b-instant"
      }
    ],
    "endpoint_presets": [
      {
        "id": "openai",
        "label": "OpenAI 官方",
        "base_url": "https://api.openai.com/v1",
        "default_model": "gpt-4o-mini"
      },
      {
        "id": "groq",
        "label": "Groq 極速免費",
        "base_url": "https://api.groq.com/openai/v1",
        "default_model": "llama-3.3-70b-versatile"
      },
      {
        "id": "openrouter",
        "label": "OpenRouter 百款模型",
        "base_url": "https://openrouter.ai/api/v1",
        "default_model": "deepseek/deepseek-chat-v3-0324:free"
      },
      {
        "id": "ollama",
        "label": "Ollama 本機模型",
        "base_url": "http://127.0.0.1:11434/v1",
        "default_model": "qwen3:8b"
      }
    ],
    "non_chat_keywords": [
      "whisper",
      "tts",
      "orpheus",
      "playai",
      "guard",
      "safeguard",
      "prompt-guard",
      "embed",
      "embedding",
      "embeddings",
      "moderation",
      "omni-moderation",
      "dall-e",
      "gpt-image",
      "imagen",
      "veo",
      "sora",
      "aqa",
      "robotics",
      "babbage",
      "davinci",
      "realtime",
      "audio-preview",
      "transcribe",
      "computer-use",
      "lyria",
      "rerank"
    ]
  }
};
});
