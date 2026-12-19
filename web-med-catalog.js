// Typeless TW Web v3.0.0 — Offline High-Frequency Taiwan Clinical ICD-10-CM & NHI Code Fast Lookup Index (<10ms, Zero API Key)
(function (global) {
  'use strict';

  const OFFLINE_MED_INDEX = [
    // 婦產科
    { type: 'icd', code: 'Z34.90', name: '常規產前檢查（未特定孕期）', kw: '產檢 產前檢查 prenatal' },
    { type: 'icd', code: 'O13.9', name: '妊娠高血壓（無蛋白尿）', kw: '妊娠高血壓 gestational hypertension' },
    { type: 'icd', code: 'O14.90', name: '子癇前症（未明示嚴重度）', kw: '子癇前症 子癲前症 preeclampsia' },
    { type: 'icd', code: 'O24.419', name: '妊娠期糖尿病', kw: '妊娠糖尿病 gdm 血糖' },
    { type: 'icd', code: 'O20.0', name: '先兆性流產', kw: '先兆流產 早期出血 安胎 threatened abortion' },
    { type: 'icd', code: 'O47.00', name: '早產假性宮縮（37 週前）', kw: '宮縮 早產 安胎 uterine contraction' },
    { type: 'icd', code: 'O60.00', name: '未伴分娩之早產陣痛', kw: '早產陣痛 preterm labor' },
    { type: 'icd', code: 'O80', name: '單胞胎自然產', kw: '自然產 nsd normal delivery' },
    { type: 'icd', code: 'O82', name: '單胞胎剖腹產', kw: '剖腹產 cs cesarean' },
    { type: 'icd', code: 'N76.0', name: '急性陰道炎', kw: '陰道炎 白帶 分泌物 vaginitis' },
    { type: 'icd', code: 'B37.31', name: '念珠菌外陰陰道炎', kw: '念珠菌 黴菌感染 candidiasis' },
    { type: 'icd', code: 'N94.6', name: '痛經（生理痛）', kw: '痛經 經痛 dysmenorrhea' },
    { type: 'icd', code: 'N92.0', name: '經血過多／月經規則異常', kw: '月經過多 經期異常 menorrhagia' },
    { type: 'icd', code: 'D25.9', name: '子宮平滑肌瘤', kw: '子宮肌瘤 myoma fibroid' },
    { type: 'icd', code: 'N80.9', name: '子宮內膜異位症', kw: '內膜異位 巧克力囊腫 endometriosis' },
    { type: 'icd', code: 'E28.2', name: '多囊性卵巢症候群', kw: '多囊 pcos' },
    { type: 'icd', code: 'N95.1', name: '停經症候群／更年期症狀', kw: '更年期 熱潮紅 menopause' },
    { type: 'icd', code: 'Z01.419', name: '婦科常規檢查／子宮頸抹片', kw: '抹片 婦檢 pap smear' },
    { type: 'nhi', code: '19001C', name: '腹部／婦產科超音波檢查', kw: '超音波 腹部 婦科 產科 sonography ultrasound' },
    { type: 'nhi', code: '19009C', name: '陰道超音波檢查', kw: '陰道超音波 tvus' },
    { type: 'nhi', code: '18020B', name: '胎兒監視器檢查 (NST)', kw: '胎心音監視器 nst 胎動' },
    { type: 'nhi', code: '31001C', name: '子宮頸抹片檢查採樣', kw: '抹片 pap' },
    // 內科／家醫／三高
    { type: 'icd', code: 'I10', name: '原發性高血壓', kw: '高血壓 htn hypertension 血壓高' },
    { type: 'icd', code: 'E11.9', name: '第 2 型糖尿病（無併發症）', kw: '糖尿病 dm diabetes 血糖' },
    { type: 'icd', code: 'E78.5', name: '高血脂症', kw: '高血脂 膽固醇 dyslipidemia cholesterol' },
    { type: 'icd', code: 'E79.0', name: '高尿酸血症', kw: '尿酸 痛風 hyperuricemia gout' },
    { type: 'icd', code: 'K21.9', name: '胃食道逆流（無食道炎）', kw: '胃食道逆流 火燒心 逆流 gerd' },
    { type: 'icd', code: 'K29.70', name: '胃炎（未明示出血）', kw: '胃炎 胃痛 gastritis' },
    { type: 'icd', code: 'K59.00', name: '便祕', kw: '便秘 便祕 constipation' },
    { type: 'icd', code: 'A09', name: '感染性胃腸炎與結腸炎', kw: '腸胃炎 腹瀉 嘔吐 gastroenteritis' },
    { type: 'icd', code: 'N39.0', name: '泌尿道感染（未特定部位）', kw: '泌尿道感染 頻尿 尿痛 uti' },
    { type: 'icd', code: 'R51.9', name: '頭痛', kw: '頭痛 headache' },
    { type: 'icd', code: 'R42', name: '頭暈與眩暈', kw: '頭暈 眩暈 dizziness vertigo' },
    { type: 'icd', code: 'G47.00', name: '失眠', kw: '失眠 睡不著 insomnia' },
    { type: 'icd', code: 'F41.9', name: '焦慮症', kw: '焦慮 anxiety' },
    { type: 'icd', code: 'M54.50', name: '下背痛', kw: '下背痛 腰痛 back pain' },
    { type: 'icd', code: 'L20.9', name: '異位性皮膚炎', kw: '異位性皮膚炎 濕疹 eczema' },
    { type: 'icd', code: 'L50.9', name: '蕁麻疹', kw: '蕁麻疹 過敏 紅疹 urticaria' },
    // 呼吸／耳鼻喉／兒科
    { type: 'icd', code: 'J00', name: '急性鼻咽炎（一般感冒）', kw: '感冒 流鼻水 uri common cold' },
    { type: 'icd', code: 'J02.9', name: '急性咽炎', kw: '喉嚨痛 咽炎 pharyngitis' },
    { type: 'icd', code: 'J03.90', name: '急性扁桃腺炎', kw: '扁桃腺炎 tonsillitis' },
    { type: 'icd', code: 'J06.9', name: '急性上呼吸道感染', kw: '上呼吸道感染 uri 咳嗽' },
    { type: 'icd', code: 'J20.9', name: '急性支氣管炎', kw: '支氣管炎 咳嗽 bronchitis' },
    { type: 'icd', code: 'J30.9', name: '過敏性鼻炎', kw: '過敏性鼻炎 鼻塞 打噴嚏 allergic rhinitis' },
    { type: 'icd', code: 'J01.90', name: '急性鼻竇炎', kw: '鼻竇炎 sinusitis' },
    { type: 'icd', code: 'H66.90', name: '中耳炎', kw: '中耳炎 耳朵痛 otitis media' },
    { type: 'icd', code: 'J45.909', name: '氣喘（輕度／未明示）', kw: '氣喘 喘 asthma' },
    { type: 'icd', code: 'J11.1', name: '流行性感冒（類流感）', kw: '流感 發燒 influenza flu' },
    { type: 'icd', code: 'R50.9', name: '發燒', kw: '發燒 fever' },
    { type: 'icd', code: 'R05.9', name: '咳嗽', kw: '咳嗽 cough' },
    // 健保常見檢驗／處置
    { type: 'nhi', code: '08011C', name: '全套血液檢查 I（CBC）', kw: '抽血 cbc 血球 貧血' },
    { type: 'nhi', code: '06012C', name: '尿液常規檢查（Urinalysis）', kw: '驗尿 尿液常規 ua' },
    { type: 'nhi', code: '09005C', name: '飯前／隨機血糖', kw: '血糖 glucose sugar' },
    { type: 'nhi', code: '09006C', name: '糖化血色素（HbA1c）', kw: '糖化血色素 hba1c' },
    { type: 'nhi', code: '09025C', name: '肝功能 GPT（ALT）', kw: '肝功能 gpt alt' },
    { type: 'nhi', code: '09015C', name: '腎功能 Creatinine', kw: '腎功能 creatinine egfr' },
    { type: 'nhi', code: '09001C', name: '總膽固醇（Total Cholesterol）', kw: '膽固醇 cholesterol lipid' },
    { type: 'nhi', code: '09004C', name: '三酸甘油酯（TG）', kw: '三酸甘油酯 tg' },
    { type: 'nhi', code: '09043C', name: '低密度脂蛋白（LDL）', kw: '低密度 ldl' },
    { type: 'nhi', code: '18001C', name: '靜止心電圖（EKG）', kw: '心電圖 ekg ecg' },
    { type: 'nhi', code: '32001C', name: '胸部 X 光（CXR）', kw: 'x光 胸部 cxr' },
    { type: 'nhi', code: '14065C', name: '流感病毒抗原快篩', kw: '流感快篩 flu test' },
    { type: 'nhi', code: '12095C', name: '尿液妊娠試驗（驗孕）', kw: '驗孕 pregnancy test hcg' },
    { type: 'nhi', code: '39004C', name: '點滴靜脈注射', kw: '點滴 iv 注射' },
    { type: 'nhi', code: '48001C', name: '小傷口換藥處置', kw: '換藥 傷口 dressing' },
  ];

  function searchOfflineMedCodes(query, limit = 10) {
    const clean = String(query || '').trim().toLowerCase();
    if (!clean) return [];
    const terms = clean.split(/[\s,，、;；]+/).filter(t => t.length >= 1);
    const hits = [];
    for (const item of OFFLINE_MED_INDEX) {
      const hay = `${item.code} ${item.name} ${item.kw}`.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (hay.includes(t)) score += t.length >= 2 ? 3 : 1;
      }
      // 反向支援在長病歷敘述中直接掃描常見中文關鍵字
      if (score === 0 && clean.length >= 3) {
        const kws = item.kw.toLowerCase().split(/\s+/);
        for (const k of kws) {
          if (k.length >= 2 && clean.includes(k)) score += 3;
        }
      }
      if (score > 0) hits.push({ item, score });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit).map(h => h.item);
  }

  global.searchOfflineMedCodes = searchOfflineMedCodes;
})(typeof window !== 'undefined' ? window : globalThis);
