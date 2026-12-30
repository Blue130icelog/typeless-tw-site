/* Typeless TW — DaVinci Resolve 新手陪剪教練 v5 純資料與範本庫（零外部依賴、零非正式 Emoji） */
(function (global) {
  'use strict';

  var DECISION_RESULTS = {
    fast_basic: {
      badge: '今天不用開 DaVinci',
      title: '直接用 Typeless TW 一鍵輸出最省時',
      summary: '你這次追求 5 分鐘快出、也不需要額外 MotionVFX 或深層調色；在 Typeless TW 七大工作區用「一鍵視覺總監」加 37 款字卡直接輸出 MP4 品質就已經很棒。',
      ctaLabel: '查看 5 分鐘快出清單',
      actionType: 'go_express'
    },
    fast_advanced: {
      badge: '建議走極速混搭',
      title: 'Typeless TW 粗剪直推 ＋ DaVinci 10 分鐘微精修',
      summary: '把剪氣口與台灣繁中字幕留在 Typeless TW，推到 DaVinci 後只套用你的 MotionVFX 標題、開一次整軌去雜音就直接存片。',
      ctaLabel: '啟動 4 步新手精靈',
      actionType: 'scroll_coach'
    },
    pro_basic: {
      badge: '推薦新手旗艦路線',
      title: '4 步輕鬆完成你的第一支 DaVinci 質感片',
      summary: '完全不用學複雜調色或特效！先花 30 秒在下方模擬器點過按鈕位置，再跟著 4 步語音陪剪做完去雜音、字幕與輸出。',
      ctaLabel: '先玩 30 秒模擬器',
      actionType: 'scroll_sim'
    },
    pro_advanced: {
      badge: '雙軟體旗艦完全體',
      title: 'Typeless TW 分層直推 ＋ DaVinci AI 調色與 MotionVFX',
      summary: '先走過 4 步新手精靈打通流程，等你熟練後再打開第 3 頁籤下載 MotionVFX 自動排卡腳本，一支旗艦長片 15 分鐘就能完工。',
      ctaLabel: '先玩 30 秒模擬器',
      actionType: 'scroll_sim'
    }
  };

  var RECIPES = {
    noise: {
      title: '冷氣聲、環境雜音或房間回音太吵',
      badge: '30 秒搞定',
      goal: '一次把整支影片的人聲變乾淨，不必 100 小段慢慢點。',
      steps: [
        '點 DaVinci 畫面最底下右邊數來第 2 顆「音符圖示（Fairlight）」。',
        '看畫面右側「混音器（Mixer）」，找到 A1 人聲軌的「軌道特效（Track FX）」按 + 號。',
        '開啟「Voice Isolation（語音隔離）」，強度拉到 45% 到 60% 就非常乾淨自然。'
      ],
      tip: '不要拉到 100%，聲音容易變悶；順手把旁邊的 Dialogue Leveler 打開，音量會自動拉平更像 Podcast。'
    },
    subtitle: {
      title: '把 Typeless TW 的台灣繁中字幕放進來變好看',
      badge: '1 分鐘搞定',
      goal: '擺脫預設醜醜的白字黑邊，存成終身一鍵套用的字型樣式。',
      steps: [
        '切到最底下第 3 顆「剪輯頁（Edit）」，把左上方媒體庫裡的同步 .srt 檔案直接拖到時間軸最上方。',
        '點選字幕軌，在右上角 Inspector 切到「Track（軌道樣式）」，把字型改成 Noto Sans TC 或微軟正黑體粗體。',
        '稍微加上一點柔和底框陰影並存成預設，以後每支新片點一下就全套好。'
      ],
      tip: '字幕校對與斷句都在 Typeless TW 改好再推過來最省事，進 DaVinci 只管外觀漂不漂亮。'
    },
    motionvfx: {
      title: '套用我花錢買的 MotionVFX 漂亮標題與字卡',
      badge: '2 分鐘搞定',
      goal: '拖出來、改繁體中文、順手避開中文變方塊字的經典坑。',
      steps: [
        '在最底下第 3 顆「剪輯頁（Edit）」，點左上角「Effects（特效庫）」→「Titles（標題）」找到 MotionVFX 資料夾。',
        '把喜歡的標題直接拖到人物畫面上方的 V2 軌道，點擊它並在右上角 Inspector 改成你的繁中文字。',
        '若中文變成「口口口口」方塊，在同一面板把 Font 換成 Noto Sans TC 或微軟正黑體立刻恢復正常。'
      ],
      tip: '常用那 10 個 MotionVFX 可以放進跨專案 Power Bin，以後開新片不用再大海撈針。'
    },
    look: {
      title: '讓自己變亮、背景微暗像電影大光圈',
      badge: '2 分鐘搞定',
      goal: '不用懂複雜色輪，靠 Studio 內建 AI 點兩下就很有質感。',
      steps: [
        '點最底下第 5 顆「色輪圖示（Color）」，按一次 Alt + S 新增一個乾淨節點。',
        '點預覽畫面下方「人形虛線（Magic Mask）」，在自己身上點一下並按追蹤，AI 會自動把你摳出來。',
        '按 Alt + O 建立背景節點把背景拉暗一點點，或從右上 Effects 拖入 Face Refinement 把 Skin Smooth 推到 0.20 提亮氣色。'
      ],
      tip: '調完滿意後在畫面上按右鍵「Grab Still」拖進 PowerGrade 1，下次新片按中鍵 1 秒套完全片。'
    },
    export: {
      title: '剪完了，存成可以上傳 YouTube 或 IG 的成品影片',
      badge: '1 分鐘搞定',
      goal: '只填 3 個地方，一次壓縮輸出最高畫質。',
      steps: [
        '點畫面最右下角第 7 顆「小火箭圖示（Deliver）」。',
        '在左上角預設列直接點「YouTube」或選 MP4 格式（H.264／H.265），填好檔名與存檔資料夾。',
        '按下左下角「Add to Render Queue（加入算圖佇列）」，再按右側「Render All（開始輸出）」就大功告成。'
      ],
      tip: '若要確認手機 Reels 直片尺寸與防上傳色偏設定，可隨時切到第 3 頁籤用參數產生器一秒查好。'
    },
    mobile: {
      title: '外出用 Android 手機提詞拍片，回電腦接力精修',
      badge: '跨裝置接力',
      goal: '診間或外景輕鬆錄完，回家不用重新對稿就能直推 DaVinci。',
      steps: [
        '在 Android 手機打開 Typeless TW 內建提詞錄影相機，看鏡頭自然唸完。',
        '在手機上透過個人 Google 雲端硬碟「專案接力」同步至 Windows 電腦端。',
        '在 Windows 版完成最後微調後，點選「匯出並直推 Resolve」無縫交接給 DaVinci。'
      ],
      tip: '手機與相機盡量固定使用 30fps 與 48kHz 錄音，接力剪輯完全不飄移。'
    }
  };

  var SIM_PAGES = [
    { id: 'media', zh: '媒體', en: 'Media' },
    { id: 'cut', zh: '快編', en: 'Cut' },
    { id: 'edit', zh: '剪輯', en: 'Edit' },
    { id: 'fusion', zh: '特效', en: 'Fusion' },
    { id: 'color', zh: '調色', en: 'Color' },
    { id: 'fairlight', zh: '音符', en: 'Fairlight' },
    { id: 'deliver', zh: '火箭', en: 'Deliver' }
  ];

  var SIM_PAGE_PANELS = {
    media: {
      head: '媒體頁（Media）常用操作',
      actions: [
        { id: 'import_folder', label: '匯入素材資料夾' },
        { id: 'check_fps', label: '核對原始影片幀率（30fps）' }
      ]
    },
    cut: {
      head: '快編頁（Cut）常用操作',
      actions: [
        { id: 'quick_trim', label: '快速修剪影片開頭與結尾' },
        { id: 'sync_bin', label: '檢視雙層縮圖時間軸' }
      ]
    },
    edit: {
      head: '剪輯頁（Edit）常用操作',
      actions: [
        { id: 'open_titles', label: '開啟標題庫（MotionVFX）' },
        { id: 'drop_srt', label: '拖入台灣繁中同步字幕' }
      ]
    },
    fusion: {
      head: '特效頁（Fusion）常用操作',
      actions: [
        { id: 'open_nodes', label: '檢視動畫節點圖（進階用）' },
        { id: 'edit_macro', label: '微調字卡文字與字型' }
      ]
    },
    color: {
      head: '調色頁（Color）常用操作',
      actions: [
        { id: 'apply_powergrade', label: '套用個人 PowerGrade 濾鏡' },
        { id: 'magic_mask', label: '開啟 Magic Mask 人物去背' }
      ]
    },
    fairlight: {
      head: '音符頁（Fairlight）A1 軌道混音器',
      actions: [
        { id: 'voice_iso', label: '開啟人聲去雜音（50%）' },
        { id: 'dialogue_leveler', label: '開啟音量自動平衡' }
      ]
    },
    deliver: {
      head: '火箭頁（Deliver）輸出設定',
      actions: [
        { id: 'start_render', label: '加入佇列並開始輸出影片' },
        { id: 'choose_yt', label: '套用 YouTube 高畫質預設' }
      ]
    }
  };

  var SIM_MISSIONS = [
    {
      id: 'm1',
      title: '第 1 題：幫人聲開啟去雜音',
      prompt: '請先點選下方第 6 顆「音符（Fairlight）」圖示，再到右側面板開啟「人聲去雜音」。',
      targetPage: 'fairlight',
      targetAction: 'voice_iso',
      wrongPageHint: '差一點！聲音與去雜音都在右邊數來第 2 顆「音符（Fairlight）」裡面，試著點它看看。',
      actionHint: '選對頁面了！現在點一下上方右側面板發光的「開啟人聲去雜音（50%）」按鈕。',
      successMsg: '答對了！以後錄起來有冷氣聲或回音，就是點音符頁開這顆開關。'
    },
    {
      id: 'm2',
      title: '第 2 題：一秒套用美顏與調色預設',
      prompt: '請先點選下方第 5 顆「調色（Color）」圖示，再點右側面板的「套用 PowerGrade 濾鏡」。',
      targetPage: 'color',
      targetAction: 'apply_powergrade',
      wrongPageHint: '調色與美顏住在第 5 顆「調色（Color）」色輪圖示裡，點點看！',
      actionHint: '很好！現在點一下上方發光的「套用個人 PowerGrade 濾鏡」就全片變漂亮。',
      successMsg: '漂亮！只要存過一次調色預設，以後每支新片進調色頁點一下就完工。'
    },
    {
      id: 'm3',
      title: '第 3 題：打開標題庫放上 MotionVFX',
      prompt: '請先點選下方第 3 顆「剪輯（Edit）」圖示，再點上方發光的「開啟標題庫（MotionVFX）」。',
      targetPage: 'edit',
      targetAction: 'open_titles',
      wrongPageHint: '字幕、字卡與 MotionVFX 都是在第 3 顆「剪輯（Edit）」頁操作喔，點它試試。',
      actionHint: '找到主戰場了！點一下上方發光的「開啟標題庫（MotionVFX）」把標題拖上軌道。',
      successMsg: '太棒了！剪輯頁就是你放字幕跟 MotionVFX 標題的大本營。'
    },
    {
      id: 'm4',
      title: '第 4 題：存出可以上傳的成品影片',
      prompt: '最後一步！請點選最右下角第 7 顆「火箭（Deliver）」圖示，再按「開始輸出影片」。',
      targetPage: 'deliver',
      targetAction: 'start_render',
      wrongPageHint: '輸出成品永遠在最右邊第 7 顆「火箭（Deliver）」圖示，很好記吧！',
      actionHint: '抵達終點站！按一下發光的「加入佇列並開始輸出影片」完成演練。',
      successMsg: '全部 4 題通關！你已經記住 DaVinci 最常用的 4 個核心位置了。'
    }
  ];

  var COACH_STEPS = [
    {
      stepId: 'c1',
      title: '打開 DaVinci 連線小開關（只需做一次）',
      shortBadge: '一次性設定・1 分鐘',
      highlightPage: 'edit',
      plainSteps: [
        '打開電腦上的 DaVinci Resolve Studio，點左上角「偏好設定（Preferences）」。',
        '切到「系統（System）」→「一般（General）」，把 External scripting using 改為 Local。',
        '按右下角儲存（Save），接著完全關閉再重新打開 DaVinci，開一個空白測試專案放著。'
      ],
      speechText: '第一步，打開達文西連線小開關。請點畫面左上角的偏好設定，切到系統底下的 一般 頁面，把外部腳本選項改成 Local，按下儲存後，重新啟動達文西並打開一個空白專案。這個動作只需要做一次，做好了就點下一步。',
      helpText: '如果找不到「偏好設定」，Windows 請按快捷鍵 Ctrl + 逗號；Mac 請按 Command + 逗號。注意此功能需要 DaVinci Resolve Studio 付費版，若尚未設定也可手動選 File → Import → Timeline 匯入檔案。'
    },
    {
      stepId: 'c2',
      title: '從 Typeless TW 按一下，把粗剪分層送進 DaVinci',
      shortBadge: '省下 80% 粗剪時間',
      highlightPage: 'edit',
      plainSteps: [
        '把剛拍好的 10 秒練手短片（或正式影片）丟進 Windows 版 Typeless TW 做粗剪與轉字幕。',
        '點「匯出 DaVinci 專業分層包」，確認勾選需要的字卡、空鏡與補錄音軌。',
        '按右下角藍紫色的「匯出並直推 Resolve」，你的時間軸與同步字幕就會自動飛進 DaVinci！'
      ],
      speechText: '第二步，把粗剪好的影片送進達文西。在 Typeless TW 完成粗剪和字幕校對後，按下匯出達文西專業分層包，選擇匯出並直推，剪好的切點、字卡和字幕就會自動排好飛進達文西。準備好就點下一步。',
      helpText: '若提示未偵測到開啟中的達文西，不用擔心！程式已經把整個分層包資料夾存在影片旁邊了，在 DaVinci 點左上角 File → Import → Timeline 選那個 .fcpxml 檔案一樣秒載入。'
    },
    {
      stepId: 'c3',
      title: '開 1 顆「人聲去雜音」並拖進同步字幕',
      shortBadge: '聲音與字幕 2 分鐘到位',
      highlightPage: 'fairlight',
      plainSteps: [
        '點最底下第 6 顆「音符（Fairlight）」→ 右側混音器找到 A1 軌道 → Track FX 開啟 Voice Isolation，強度拉到 50%。',
        '點回最底下第 3 顆「剪輯（Edit）」→ 把左上方媒體庫裡的同步 .srt 字幕拖到時間軸最上方。',
        '想讓字幕更好看，點選字幕軌在右上角把字型換成 Noto Sans TC 或微軟正黑體粗體。'
      ],
      speechText: '第三步，讓聲音變乾淨並掛上字幕。請點最底下右邊數來第二顆音符圖示，在右邊混音器的 A1 人聲軌，打開語音隔離並拉到百分之五十。接著點回第三顆剪輯圖示，把左上角媒體庫裡的字幕檔拖到時間軸最上方就完成了。',
      helpText: '如果在音符頁看不到右側混音器，請點一下畫面右上角的「Mixer」按鈕它就會滑出來。一定要掛在整條軌道（Track FX）上，整支片幾十段切好的口播才會一次生效！'
    },
    {
      stepId: 'c4',
      title: '點右下角「小火箭」，存出你的第一支達文西影片',
      shortBadge: '大功告成・1 分鐘',
      highlightPage: 'deliver',
      plainSteps: [
        '點畫面最右下角第 7 顆「小火箭（Deliver）」進入輸出頁面。',
        '左上角直接點選「YouTube」預設（或將格式選為 MP4），幫影片取個檔名並選好桌面資料夾。',
        '點左下角「Add to Render Queue（加入佇列）」，再按右邊的「Render All（開始輸出）」就成功破關！'
      ],
      speechText: '最後一步，存出你的第一支達文西影片。請點畫面最右下角的小火箭圖示，在左上角點選 YouTube 預設，填好檔名與存檔位置後，按加入算圖佇列，再按右邊的開始輸出。恭喜你，你已經完整走通專業雙軟體剪輯流程了！',
      helpText: '找不到「開始輸出」按鈕？請看畫面右上角的「Render Queue（算圖佇列）」清單，加入佇列後，清單正下方就會亮起「Render All」按鈕。'
    }
  ];

  var PRACTICE_SCRIPT_LINES = [
    '「哈囉大家好，這是我第一次用 Typeless TW 搭配達文西測試剪片。」',
    '（故意停頓 2 秒不講話，讓 Typeless TW 幫你測試自動剪掉冷場氣口）',
    '「只要 4 個步驟就能完成去雜音跟上字幕，其實完全不難喔！」'
  ];

  var PRACTICE_SRT = [
    '1',
    '00:00:00,200 --> 00:00:03,800',
    '哈囉大家好 這是我第一次用 Typeless TW 搭配達文西測試剪片',
    '',
    '2',
    '00:00:04,000 --> 00:00:07,200',
    '剛剛那段空白氣口已經自動剪掉 節奏聽起來超流暢',
    '',
    '3',
    '00:00:07,400 --> 00:00:10,500',
    '只要 4 個步驟完成去雜音與上字幕 其實一點都不難',
    ''
  ].join('\n');

  var RESCUE_CARDS = [
    {
      id: 'red_offline',
      kind: 'red',
      visualTag: 'MEDIA OFFLINE',
      title: '畫面突然變成一整片大紅色寫英文',
      meaning: '別慌！檔案沒壞，只是影片或分層素材資料夾搬家了，達文西找不到路徑。',
      fix: '到媒體庫（Media Pool）選取變紅的素材 → 按右鍵點 Relink Selected Clips → 指向分層包底下的 media 資料夾就秒復原。'
    },
    {
      id: 'tofu_font',
      kind: 'tofu',
      visualTag: '口 口 口 口 口',
      title: 'MotionVFX 或字幕打中文全變成方塊字',
      meaning: '這是因為國外買來的模板預設選了「只有英文字形」的字型。',
      fix: '點選那張標題卡，在右上角 Inspector 把 Font（字型）改成 Noto Sans TC 或微軟正黑體，中文字立刻乖乖出現。'
    },
    {
      id: 'red_lag',
      kind: 'lag',
      visualTag: '時間軸上方出現紅線',
      title: '加了去背或特效後，播起來一卡一卡的',
      meaning: '不是你電腦壞掉，只是特效太精細，達文西還沒先幫你存好預覽快取。',
      fix: '點最上方選單 Playback → Render Cache → Smart，放開滑鼠等幾秒讓紅線變藍線，播起來就恢復 60fps 絲滑。'
    },
    {
      id: 'no_sound',
      kind: 'mute',
      visualTag: '軌道左邊 [M] 亮紅燈',
      title: '播起來有畫面，但突然完全聽不到聲音',
      meaning: '九成是軌道左邊的靜音鈕被誤按，或預覽視窗右上角的小喇叭關掉了。',
      fix: '檢查 A1 軌道左邊紅色的 M（靜音）有沒有亮起，以及預覽區右上角的喇叭圖示與音量滑桿是不是被拉到最左邊。'
    }
  ];

  var GLOSSARY_ITEMS = [
    { term: 'PowerGrade', plain: '你存好的「跨影片美顏調色濾鏡包」，以後新片進調色頁點一下 1 秒套完全片。' },
    { term: 'Track FX', plain: '「整條軌道的統一開關」，幫 A1 開一次去雜音，幾十段切碎的口播全部一次乾淨。' },
    { term: 'Power Bin', plain: '「所有新片都能共用的素材抽屜」，把常用 MotionVFX 字卡跟片頭放這裡就不用重找。' },
    { term: 'Magic Mask', plain: '「點一下自動摳圖去背」，把人物跟背景拆開，輕鬆做出人亮背景暗或人物後方大字。' },
    { term: 'ProRes 4444', plain: '「帶著透明背景的高畫質字卡影片」，疊在人物畫面上不會黑成一片，邊緣也最乾淨。' },
    { term: 'Render（算圖）', plain: '「把編輯好的所有軌道合併存成一支成品 MP4」，完成後就能直接上傳 YouTube 或 IG。' }
  ];

  var AI_HELP_PROMPT = '我是 DaVinci Resolve Studio 初學者，我的介面語系是（繁體中文／英文）。我現在正在做「（填寫你的目標，例如：開啟人聲去雜音或套用 MotionVFX）」，附上我目前的畫面截圖，請不要用複雜術語，只用 3 個最白話的步驟告訴我滑鼠要點畫面的哪裡。';

  var ROUTE_META = {
    express: { title: '日常快出片路線', mins: 5, hint: '適合 Reels、Shorts 與每週口播：在 Typeless TW 完成全部包裝直接出片。' },
    flagship: { title: '達文西分層精修路線', mins: 15, hint: '適合旗艦長片與品牌片：Typeless TW 粗剪分層直推，DaVinci Studio 調色與聲音 AI 收尾。' },
    autopilot: { title: 'AI 自動化玩家路線', mins: 20, hint: '結合 MCP 自然語言控制與 MotionVFX Power Bin 模板庫，批次排字卡與填文案。' }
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
    practice_srt: { filename: 'practice_sample.srt', content: PRACTICE_SRT, mime: 'text/plain;charset=utf-8' },
    mcp_json: { filename: 'davinci_mcp_config.json', content: MCP_CONFIG_JSON, mime: 'application/json;charset=utf-8' },
    inspector_py: { filename: 'Typeless_MotionVFX_Inspector.py', content: INSPECTOR_PY, mime: 'text/x-python;charset=utf-8' },
    autoplace_py: { filename: 'Typeless_MotionVFX_AutoPlace.py', content: AUTOPLACE_PY, mime: 'text/x-python;charset=utf-8' },
    fusion_setting: { filename: 'Typeless_Editorial_Card.setting', content: FUSION_SETTING, mime: 'text/plain;charset=utf-8' }
  };

  global.TypelessDaVinciData = {
    DECISION_RESULTS: DECISION_RESULTS,
    RECIPES: RECIPES,
    SIM_PAGES: SIM_PAGES,
    SIM_PAGE_PANELS: SIM_PAGE_PANELS,
    SIM_MISSIONS: SIM_MISSIONS,
    COACH_STEPS: COACH_STEPS,
    PRACTICE_SCRIPT_LINES: PRACTICE_SCRIPT_LINES,
    PRACTICE_SRT: PRACTICE_SRT,
    RESCUE_CARDS: RESCUE_CARDS,
    GLOSSARY_ITEMS: GLOSSARY_ITEMS,
    AI_HELP_PROMPT: AI_HELP_PROMPT,
    ROUTE_META: ROUTE_META,
    CAMERA_PROFILES: CAMERA_PROFILES,
    PLATFORM_PROFILES: PLATFORM_PROFILES,
    MCP_CONFIG_JSON: MCP_CONFIG_JSON,
    ASSETS_MAP: ASSETS_MAP
  };
})(typeof window !== 'undefined' ? window : globalThis);
