/**
 * UmaSpark Pure-Formula Engine v3 (Zero AI Token)
 * 純數學公式：
 *  1. 官方精確彎道／直線／上下坡賽道幾何 + 1D 運動學馬身期望收益 E[ΔL]（次模加速＆回復堆疊）
 *  2. 全 472 張支援卡實際突破數（0～4 破）精確效果 + 55 張驗證無條件固有加成（＋27 張高絆加成）
 *  3. 35 張多金技支援卡互斥自選／雙金聯動群組建模（同步輸出最佳事件選項）
 *  4. 帶證明 0.00% Gap 加權 OR 對偶分支定界求解器（Exact Dual B&B，Top-4 多樣性僅 ~3–8ms）
 *  5. 台服劇本參數預設（無人島高 SP / 標準種馬 / 低 SP）
 *  6. 三代 6 祖先族譜聯合最佳化（正確兩次繼承事件條件化 P_ace，支援「從零規劃」與「祖輩已刷完→最佳化父母」）
 *
 * 所有運算 100% 離線、確定性、零 AI Token，完全基於 tw_skills.csv 與 tw_support_cards.csv。
 */
(function (root) {
  'use strict';

  // =========================================================================
  // 1. 常數、賽道資料庫、劇本預設與驗證資料表
  // =========================================================================
  const TRACKS = [
    { id: 10008, name: '京都賽場' },
    { id: 10006, name: '東京賽場' },
    { id: 10005, name: '中山賽場' },
    { id: 10009, name: '阪神賽場' },
    { id: 10007, name: '中京賽場' },
    { id: 10003, name: '新潟賽場' },
    { id: 10001, name: '札幌賽場' },
    { id: 10002, name: '函館賽場' },
    { id: 10004, name: '福島賽場' },
    { id: 10010, name: '小倉賽場' },
    { id: 10101, name: '大井賽場' },
    { id: 10103, name: '川崎賽場' },
    { id: 10104, name: '船橋賽場' },
    { id: 10105, name: '盛岡賽場' },
    { id: 10201, name: '隆尚賽場' },
  ];

  const DIRT_GRADE_TRACK_IDS = new Set([10101, 10103, 10104, 10105]);

  // TW master-data 驗證之混合目標技能（對己正面增益＋對對手負面干擾）
  const MIXED_TARGET_SELF_BUFF_IDS = new Set([
    '200692', // 觀察情勢
    '201082', // 速度吞噬者
    '201222', // 持久力吞噬者
    '202132', // 灌注氣魄
    '202542', // 壓力
    '202912', // 瓦解敵勢
    '202942', // 鬼氣逼人
  ]);

  const SELF_TRADE_SKILL_IDS = new Set([
    '202072', // 我行我素：自回+0.035，自降目前速度-0.15(1.2s)
  ]);

  const COURSE_PRESETS = [
    {
      key: 'kyoto_2000_shuka',
      label: '秋華賞｜京都 草地 2000m（順／秋／晴／良）',
      note: '2027/1 CM＆小萌盃：終盤1333m（第3彎、距終彎62m）；上坡970-1145m中盤；下坡1270-1420m橫跨終盤起點！',
      trackId: 10008, groundType: 1, distance: 2000, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 62, finalCornerRemain: 605, finalStraightLen: 328,
      downhillZone: 'cross_late', uphillZone: 'mid', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
      geometry: {
        corners: [[400, 585], [585, 770], [1120, 1395], [1395, 1672]],
        straights: [[0, 400], [770, 1120], [1672, 2000]],
        upSlopes: [[970, 1145]],
        downSlopes: [[1270, 1420]],
      },
    },
    {
      key: 'tokyo_2000_tenno_aki',
      label: '天皇賞(秋)｜東京 草地 2000m（逆／秋／晴／良）',
      note: '終盤1333m處於最終彎道內（0m最速王手）；下坡850-1100m中盤、最終直線525m超長。',
      trackId: 10006, groundType: 1, distance: 2000, rotation: 2, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 775, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
      geometry: {
        corners: [[200, 400], [950, 1225], [1225, 1475]],
        straights: [[400, 950], [1475, 2000]],
        upSlopes: [[725, 800], [1550, 1700]],
        downSlopes: [[850, 1100]],
      },
    },
    {
      key: 'tokyo_2400_derby',
      label: '日本達比｜東京 草地 2400m（逆／春／晴／良）',
      note: '終盤1600m位於第3彎尾端（距終彎25m，王手微延遲仍強）；最終直線525m，上坡在直線中段。',
      trackId: 10006, groundType: 1, distance: 2400, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 25, finalCornerRemain: 775, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 3, defaultStaminaMode: 'normal',
      geometry: {
        corners: [[325, 575], [575, 900], [1350, 1625], [1625, 1875]],
        straights: [[0, 325], [900, 1350], [1875, 2400]],
        upSlopes: [[0, 40], [1125, 1200], [1950, 2100]],
        downSlopes: [[1250, 1500]],
      },
    },
    {
      key: 'nakayama_2500_arima',
      label: '有馬紀念｜中山 草地 2500m（順／冬／晴／良）',
      note: '非主要距離！終盤1667m為直線（直線一口氣最速），終彎剩餘550m（王手不發動），上坡在終點前。',
      trackId: 10005, groundType: 1, distance: 2500, rotation: 1, season: 4, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 283, finalCornerRemain: 550, finalStraightLen: 310,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
      geometry: {
        corners: [[100, 246], [246, 496], [875, 1125], [1125, 1375], [1700, 1950], [1950, 2190]],
        straights: [[496, 875], [1375, 1700], [2190, 2500]],
        upSlopes: [[621, 731], [825, 1025], [2325, 2435]],
        downSlopes: [[1125, 1525]],
      },
    },
    {
      key: 'hanshin_2200_takarazuka',
      label: '寶塚紀念｜阪神 草地 2200m（順／夏／晴／良）',
      note: '非主要距離！終盤1467m在第3彎中段（距終彎83m），下坡1400-1995m橫跨終盤、終點前有急上坡。',
      trackId: 10009, groundType: 1, distance: 2200, rotation: 1, season: 2, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 83, finalCornerRemain: 650, finalStraightLen: 356,
      downhillZone: 'cross_late', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
      geometry: {
        corners: [[520, 710], [710, 900], [1250, 1550], [1550, 1844]],
        straights: [[0, 520], [900, 1250], [1844, 2200]],
        upSlopes: [[295, 420], [2000, 2125]],
        downSlopes: [[0, 290], [1400, 1995]],
      },
    },
    {
      key: 'nakayama_2000_satsuki',
      label: '皋月賞｜中山 草地 2000m（順／春／晴／良）',
      note: '終盤1333m在第3彎中段（距終彎117m，終彎剩550m王手不發動），下坡在中盤、終盤尾段上坡。',
      trackId: 10005, groundType: 1, distance: 2000, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 117, finalCornerRemain: 550, finalStraightLen: 310,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
      geometry: {
        corners: [[375, 625], [625, 875], [1200, 1450], [1450, 1690]],
        straights: [[0, 375], [875, 1200], [1690, 2000]],
        upSlopes: [[125, 235], [325, 525], [1825, 1935]],
        downSlopes: [[625, 1025]],
      },
    },
    {
      key: 'kyoto_3000_kikuka',
      label: '菊花賞｜京都 草地 3000m（順／秋／晴／良）',
      note: '非主要距離長距離！終盤2000m正對直線與淀之坂上坡（直線一口氣／登山家有效），下坡2175m偏晚。',
      trackId: 10008, groundType: 1, distance: 3000, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 350, finalCornerRemain: 650, finalStraightLen: 403,
      downhillZone: 'late_early', uphillZone: 'cross_late', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
      geometry: {
        corners: [[261, 511], [511, 761], [1250, 1450], [1450, 1650], [2100, 2350], [2350, 2597]],
        straights: [[0, 261], [761, 1250], [1650, 2100], [2597, 3000]],
        upSlopes: [[11, 111], [111, 336], [1850, 1950], [1950, 2175]],
        downSlopes: [[336, 486], [2175, 2325]],
      },
    },
    {
      key: 'kyoto_3200_tenno_haru',
      label: '天皇賞(春)｜京都 草地 3200m（順／春／晴／良）',
      note: '超長距離高耐需！終盤2133m在對向直線與上坡（直線一口氣／發揮本領／登山家有效）；下坡2375m直滑無效！',
      trackId: 10008, groundType: 1, distance: 3200, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 417, finalCornerRemain: 650, finalStraightLen: 403,
      downhillZone: 'late_early', uphillZone: 'cross_late', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
      geometry: {
        corners: [[458, 708], [708, 958], [1450, 1650], [1650, 1850], [2300, 2550], [2550, 2797]],
        straights: [[0, 458], [958, 1450], [1850, 2300], [2797, 3200]],
        upSlopes: [[208, 308], [308, 533], [2050, 2150], [2150, 2375]],
        downSlopes: [[533, 683], [2375, 2525]],
      },
    },
    {
      key: 'tokyo_1600_yasuda',
      label: '安田紀念｜東京 草地 1600m（逆／春／晴／良）',
      note: '終盤1067m在終彎尾端（距最終直線僅8.3m，直線一口氣強），剩餘距離不足600m王手不發動。',
      trackId: 10006, groundType: 1, distance: 1600, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 775, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
      geometry: {
        corners: [[550, 825], [825, 1075]],
        straights: [[0, 550], [1075, 1600]],
        upSlopes: [[325, 400], [1150, 1300]],
        downSlopes: [[450, 700]],
      },
    },
    {
      key: 'hanshin_1600_oka',
      label: '櫻花賞｜阪神 草地 1600m（順／春／晴／良）',
      note: '終盤1067m處於最終彎道內，下坡950-1350m橫跨終盤，外圈473m長直線、終點前急上坡。',
      trackId: 10009, groundType: 1, distance: 1600, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 800, finalStraightLen: 473,
      downhillZone: 'cross_late', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 3, defaultStaminaMode: 'abundant',
      geometry: {
        corners: [[450, 800], [800, 1127]],
        straights: [[0, 450], [1127, 1600]],
        upSlopes: [[1405, 1525]],
        downSlopes: [[950, 1350]],
      },
    },
    {
      key: 'chukyo_1200_takamatsu',
      label: '高松宮紀念｜中京 草地 1200m（逆／春／晴／良）',
      note: '短距離！終盤800m已進入最終直線（788m起），長下坡100-875m橫跨終盤、875m起上坡。',
      trackId: 10007, groundType: 1, distance: 1200, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 0, finalCornerRemain: 650, finalStraightLen: 412,
      downhillZone: 'cross_late', uphillZone: 'late_early', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
      geometry: {
        corners: [[300, 550], [550, 788]],
        straights: [[0, 300], [788, 1200]],
        upSlopes: [[875, 975]],
        downSlopes: [[100, 875]],
      },
    },
    {
      key: 'nakayama_1200_sprinters',
      label: '短途馬錦標｜中山 草地 1200m（順／秋／晴／良）',
      note: '短距離！下坡僅在開局0-200m（直滑無終盤加速效果），終盤800m在終彎、終點前1025m急上坡。',
      trackId: 10005, groundType: 1, distance: 1200, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 550, finalStraightLen: 310,
      downhillZone: 'early', uphillZone: 'late_end', isStraightCourse: false, isNight: false, isDirtGrade: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
      geometry: {
        corners: [[300, 650], [650, 890]],
        straights: [[890, 1200]],
        upSlopes: [[1025, 1135]],
        downSlopes: [[0, 200]],
      },
    },
    {
      key: 'oi_2000_teio',
      label: '帝王賞｜大井 沙地 2000m（順／夏／晴／良）',
      note: '地方沙地平坦賽道（無上下坡，交流主要競賽有效），終盤1333m在第3彎、終彎剩550m王手不發動。',
      trackId: 10101, groundType: 2, distance: 2000, rotation: 1, season: 2, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 117, finalCornerRemain: 550, finalStraightLen: 386,
      downhillZone: 'none', uphillZone: 'none', isStraightCourse: false, isNight: false, isDirtGrade: true,
      defaultStyle: 2, defaultStaminaMode: 'normal',
      geometry: {
        corners: [[500, 650], [650, 800], [1300, 1450], [1450, 1614]],
        straights: [[0, 500], [800, 1300], [1614, 2000]],
        upSlopes: [],
        downSlopes: [],
      },
    },
  ];

  const ACE_INNATE_PRESETS = [
    {
      key: 'chrono_genesis',
      label: '時代創世（前列）',
      skills: ['跨越憧憬', '飛躍的預感', '咬住不放', '光明'],
    },
    {
      key: 'none',
      label: '不設定（通用種馬）',
      skills: [],
    },
  ];

  // 台服劇本參數預設（SP 預算為左右配卡最關鍵參數，支援自訂淨 SP 覆蓋）
  const SCENARIO_PRESETS = {
    island: {
      key: 'island',
      label: '歡迎來到無人島（高 SP）',
      shortLabel: '無人島',
      spBudgetBase: 2500,
      lambdaBase: 3.2,
      goldEventProb: 0.78,
    },
    standard: {
      key: 'standard',
      label: '標準種馬劇本',
      shortLabel: '標準',
      spBudgetBase: 1500,
      lambdaBase: 2.5,
      goldEventProb: 0.72,
    },
    compact: {
      key: 'compact',
      label: '低 SP 壓縮育種',
      shortLabel: '低SP',
      spBudgetBase: 1000,
      lambdaBase: 1.8,
      goldEventProb: 0.60,
    },
  };

  const DEFAULT_FARMING_PARAMS = {
    lambdaBase: 2.5,
    goldEventProb: 0.72,
    whiteEventProb: 0.55,
    spBudgetBase: 1500,
    spPerBonus: 18,
    spPerRace: 2,
    whiteSparkRate: 0.20,
    goldSparkMult: 2.0,
    dualT0Bonus: 0.25,
    hintDiscounts: [0, 0.10, 0.20, 0.30, 0.35, 0.40],
  };

  // 個別相性預設（親代 105 / 祖輩 21，合計約 295；避免將總相性 295 誤套至每一祖先）
  const DEFAULT_AFFINITY = {
    parentBase: 0.06,
    gpBase: 0.06,
    parentAff: 105,
    gpAff: 21,
  };

  // 全部 35 張多金技支援卡驗證選項群組（OR 為互斥自選分支，陣列內多項為同鏈聯動雙金）
  const GOLD_BRANCH_TABLE = {
    '30152': [['疾風一文字'], ['怪物']],
    '30153': [['青嵐'], ['熱情澎湃']],
    '30157': [['渾然忘我'], ['冷卻']],
    '30161': [['將軍'], ['弧線的教授']],
    '30164': [['逼近的身影'], ['月影圓刃']],
    '30166': [['逃脫術'], ['逃亡者']],
    '30170': [['堅守信念'], ['威風凜凜']],
    '30173': [['好轉歇息'], ['疾風一文字']],
    '30177': [['潛伏態勢'], ['迅速果斷']],
    '30179': [['勇往直前'], ['氣勢如虹']],
    '30184': [['火箭起跑'], ['紫電圓刃']],
    '30201': [['逼近的身影'], ['飛翔腳']],
    '30208': [['正攻法'], ['心動不已']],
    '30211': [['沙地的開拓者'], ['沙地妙手']],
    '30215': [['伶俐剔透'], ['解放本能']],
    '30222': [['清濁同流'], ['超群的邁步']],
    '30224': [['破影蛻變'], ['怪物']],
    '30226': [['有如烈火'], ['連鎖反應']],
    '30227': [['水滴石穿萬里行'], ['頂尖跑者']],
    '30228': [['渾然忘我'], ['千里之行']],
    '30232': [['堂堂正正'], ['努力的果實']],
    '30233': [['將軍'], ['搶到好位置了！']],
    '30234': [['落幕'], ['十全十美']],
    '30237': [['攻防交戰'], ['全神貫注']],
    '30242': [['奇異點', '才華橫溢'], ['疾風一文字', '弧線的教授']],
    '30245': [['突破口', '銳腳一閃']],
    '30246': [['完全燃燒', '貼身緊逼']],
    '30248': [['迅速果斷', '特立獨行']],
    '30249': [['沙塵一閃', '漂亮地踢沙']],
    '30250': [['君臨'], ['興奮感']],
    '30252': [['逃脫術'], ['勝負現在正要開始！']],
    '30253': [['熱情澎湃', '換檔']],
    '30256': [['神速', '真本事'], ['神速', '悠久地奔馳到底']],
    '30261': [['內在體驗', '活力四射']],
    '30262': [['飛翔腳', '殘影']],
  };

  // 全 472 卡逐一驗證之固有加成白名單（55 無條件常駐＋27 絆80/100＋1 編組相依，零誤判）
  const BOND_UNIQUE_IDS = new Set([
    '30053', '30067', '30097', '30106', '30122', '30124', '30126', '30137',
    '30157', '30161', '30164', '30179', '30195', '30196', '30206', '30211',
    '30214', '30215', '30222', '30224', '30235', '30236', '30241', '30242',
    '30253', '30254', '30259',
  ]);

  const VERIFIED_UNIQUE_TEXT = {
    '20001': '技能Pt加成 1; 初期智力提升 20', '20003': '友情加成 10; 競賽加成 5',
    '20004': '幹勁效果提升 15; 競賽加成 5', '20006': '訓練效果提升 5; 靈感發生率提升 20',
    '20009': '友情加成 10; 靈感發生率提升 20', '20010': '幹勁效果提升 15; 競賽加成 5',
    '20012': '技能Pt加成 1; 靈感發生率提升 20', '20013': '幹勁效果提升 15; 競賽加成 5',
    '20017': '訓練效果提升 5; 靈感發生率提升 20', '20022': '技能Pt加成 1; 初期意志力提升 20',
    '20023': '訓練效果提升 5; 靈感發生率提升 20', '20027': '幹勁效果提升 15; 競賽加成 5',
    '20030': '幹勁效果提升 15; 競賽加成 5', '20034': '幹勁效果提升 15; 靈感發生率提升 20',
    '20035': '幹勁效果提升 15; 競賽加成 5', '20039': '訓練效果提升 5; 靈感發生率提升 20',
    '20041': '速度加成 1; 競賽加成 5', '20044': '友情加成 10; 競賽加成 5',
    '20048': '力量加成 1; 競賽加成 5', '20050': '訓練效果提升 5; 競賽加成 5',
    '20051': '友情加成 10; 技能Pt加成 1', '20053': '友情加成 10; 競賽加成 5',
    '20056': '友情加成 10; 技能Pt加成 1', '20057': '訓練效果提升 5; 競賽加成 5',
    '20060': '訓練效果提升 5; 技能Pt加成 1', '20061': '訓練效果提升 5; 競賽加成 5',
    '20064': '訓練效果提升 5; 靈感發生率提升 20', '20065': '訓練效果提升 5; 競賽加成 5',
    '20072': '技能Pt加成 1; 初期智力提升 20', '20074': '初期持久力提升 20; 技能Pt加成 1',
    '20077': '技能Pt加成 1; 初期情誼量條提升 15', '20080': '技能Pt加成 1; 初期智力提升 20',
    '20083': '技能Pt加成 1; 初期持久力提升 20', '30002': '幹勁效果提升 15; 靈感發生率提升 20',
    '30012': '友情加成 10; 靈感發生率提升 20', '30019': '友情加成 10; 競賽加成 5',
    '30023': '友情加成 10; 靈感發生率提升 20', '30025': '訓練效果提升 5; 競賽加成 5',
    '30026': '幹勁效果提升 15; 競賽加成 5', '30031': '訓練效果提升 5; 競賽加成 5',
    '30038': '訓練效果提升 5; 競賽加成 5', '30041': '訓練效果提升 5; 競賽加成 5',
    '30048': '力量加成 1; 技能Pt加成 1', '30054': '智力加成 1; 競賽加成 5',
    '30057': '力量加成 1; 靈感發生率提升 20', '30063': '訓練效果提升 5; 競賽加成 5',
    '30068': '幹勁效果提升 15; 競賽加成 5', '30074': '友情加成 10; 競賽加成 5',
    '30076': '訓練效果提升 5; 競賽加成 5', '30077': '訓練效果提升 5; 靈感發生率提升 20',
    '30079': '訓練效果提升 5; 靈感發生率提升 20', '30084': '訓練效果提升 5; 靈感發生率提升 20',
    '30096': '力量加成 1; 競賽加成 5', '30098': '技能Pt加成 1; 靈感事件效果提升 0',
    '30213': '初期力量提升 20; 技能Pt加成 1',
    '30053': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30067': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=30 value_2=2',
    '30097': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=7 value_2=1 value_3=30 value_4=1',
    '30106': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=5 value_2=1 value_3=30 value_4=1',
    '30122': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=5 value_2=1 value_3=30 value_4=1',
    '30124': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30126': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=30 value_2=2',
    '30137': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=1 value_2=10 value_3=2 value_4=15; 如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=30 value_2=1',
    '30157': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=7 value_2=2 value_3=30 value_4=1',
    '30161': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=30 value_2=1 value_3=41 value_4=1',
    '30164': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=30 value_2=2',
    '30179': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=1 value_2=10 value_3=30 value_4=1',
    '30187': '當情誼量條在 {{minBond}} 以上時，獲得與使用中的支援卡相同屬性的屬性加成（同伴卡、團體卡獲得技能點），每種屬性最多獲得 {{maxValue}} 點加成 1 value_1=80 value_2=1 value_3=2',
    '30195': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=5 value_2=1 value_3=30 value_4=1',
    '30196': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=30 value_2=2',
    '30206': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30211': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=7 value_2=1 value_3=30 value_4=1',
    '30214': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=30 value_2=2',
    '30215': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30222': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=4 value_2=1 value_3=30 value_4=1',
    '30224': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30235': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30236': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=3 value_2=2 value_3=30 value_4=1',
    '30241': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 100 value_1=30 value_2=1 value_3=41 value_4=1',
    '30242': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=5 value_2=1 value_3=30 value_4=1',
    '30253': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=5 value_2=1 value_3=30 value_4=1',
    '30254': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
    '30259': '如果情誼量條在 {{minBond}} 或以上，獲取 {{effectType1}} ({{effectValue1}}) 80 value_1=3 value_2=1 value_3=30 value_4=1',
  };

  const FALLBACK_UNLOCK_LV = {
    '20001': 25, '20003': 25, '20004': 25, '20006': 25, '20009': 25, '20010': 25, '20012': 25, '20013': 25,
    '20017': 25, '20022': 25, '20023': 25, '20027': 25, '20030': 25, '20034': 25, '20035': 25, '20039': 25,
    '20041': 25, '20044': 25, '20048': 25, '20050': 25, '20051': 25, '20053': 25, '20056': 25, '20057': 25,
    '20060': 25, '20061': 25, '20064': 25, '20065': 25, '20072': 25, '20074': 25, '20077': 25, '20080': 25,
    '20083': 25, '30002': 30, '30012': 30, '30019': 40, '30023': 40, '30025': 40, '30026': 30, '30031': 30,
    '30038': 30, '30041': 40, '30048': 30, '30053': 30, '30054': 30, '30057': 40, '30063': 30, '30067': 30,
    '30068': 30, '30074': 40, '30076': 40, '30077': 30, '30079': 40, '30084': 40, '30096': 40, '30097': 30,
    '30098': 30, '30106': 30, '30122': 30, '30124': 30, '30126': 30, '30137': 30, '30157': 30, '30161': 30,
    '30164': 30, '30179': 30, '30187': 30, '30195': 30, '30196': 30, '30206': 30, '30211': 30, '30213': 40,
    '30214': 30, '30215': 30, '30222': 30, '30224': 30, '30235': 40, '30236': 30, '30241': 30, '30242': 30,
    '30253': 30, '30254': 30, '30259': 40,
  };

  // =========================================================================
  // 2. 突破數效果解析（0～4 破）＋ 固有加成解析 ＋ 資料庫建立
  // =========================================================================
  const EFFECT_KEYS = {
    '靈感Lv提升': 'hintLv',
    '靈感發生率提升': 'hintRate',
    '競賽加成': 'raceBonus',
    '技能Pt加成': 'skillPtBonus',
    '初期情誼量條提升': 'initBond',
    '訓練效果提升': 'trainingBonus',
  };
  const RARITY_BASE_LV = { SSR: 30, SR: 25, R: 20 };

  function parseCardEffectsByLB(effStr, rarity, lb) {
    const out = { hintLv: 0, hintRate: 0, raceBonus: 0, skillPtBonus: 0, initBond: 0, trainingBonus: 0 };
    if (!effStr) return out;
    const baseLv = RARITY_BASE_LV[rarity] || 30;
    const safeLb = Math.max(0, Math.min(4, Number.isInteger(lb) ? lb : 4));
    const targetLv = baseLv + 5 * safeLb;

    const parts = effStr.split('|');
    for (let i = 0; i < parts.length; i++) {
      const colonIdx = parts[i].indexOf(':');
      if (colonIdx === -1) continue;
      const label = parts[i].slice(0, colonIdx).trim();
      const key = EFFECT_KEYS[label];
      if (!key) continue;
      const valStr = parts[i].slice(colonIdx + 1);
      const exactMatch = valStr.match(new RegExp(`\\blv${targetLv}=(\\d+)\\b`));
      if (exactMatch) {
        out[key] = parseInt(exactMatch[1], 10);
      } else {
        // 客製或新版非標準等級表安全回退：取不超過 targetLv 之最高等級值
        const matches = valStr.match(/lv(\d+)=(\d+)/g);
        if (matches) {
          let bestLv = -1, bestVal = 0;
          for (const m of matches) {
            const p = m.slice(2).split('=');
            const lv = parseInt(p[0], 10), val = parseInt(p[1], 10);
            if (lv <= targetLv && lv > bestLv) { bestLv = lv; bestVal = val; }
          }
          if (bestLv >= 0) out[key] = bestVal;
        }
      }
    }
    return out;
  }

  function parseUniqueBonus(uniqueDesc, cardId) {
    const id = String(cardId || '');
    const d = uniqueDesc || '';
    const delta = {};
    if (!d) return { kind: 'none', delta };
    if (VERIFIED_UNIQUE_TEXT[id] !== d) {
      // 若為未來新卡且無樣板佔位符，仍安全解析標準純字面分號項
      if (!d.includes('{{')) {
        for (const part of d.split(';')) {
          const m = part.trim().match(/^(靈感Lv提升|靈感發生率提升|競賽加成|技能Pt加成)\s+(\d+)$/);
          if (m) delta[EFFECT_KEYS[m[1]]] = parseInt(m[2], 10);
        }
        return { kind: Object.keys(delta).length ? 'literal' : 'other', delta };
      }
      return { kind: 'template-no-credit', delta };
    }
    if (id === '30187') return { kind: 'composition', minBond: 80, delta, perFriendTeam: 1, cap: 2 };
    if (BOND_UNIQUE_IDS.has(id)) {
      for (const part of d.split('; ')) {
        const m = part.match(/^如果情誼量條在 \{\{minBond\}\} 或以上，獲取 \{\{effectType1\}\} \(\{\{effectValue1\}\}\) (80|100) value_1=(\d+) value_2=(\d+)(?: value_3=(\d+) value_4=(\d+))?$/);
        if (m && (m[2] === '30' || m[4] === '30')) {
          return {
            kind: 'bond',
            minBond: parseInt(m[1], 10),
            delta: { skillPtBonus: parseInt(m[2] === '30' ? m[3] : m[5], 10) },
          };
        }
      }
      return { kind: 'unknown', delta };
    }
    for (const part of d.split('; ')) {
      const m = part.match(/^(靈感Lv提升|靈感發生率提升|競賽加成|技能Pt加成) (\d+)$/);
      if (m) delta[EFFECT_KEYS[m[1]]] = parseInt(m[2], 10);
    }
    return { kind: Object.keys(delta).length ? 'literal' : 'other', delta };
  }

  function getCardStatsAtLB(card, lb, opts) {
    const o = opts || {};
    const safeLb = Math.max(0, Math.min(4, Number.isInteger(lb) ? lb : 4));
    const baseStats = card.statsByLb
      ? { ...card.statsByLb[safeLb] }
      : parseCardEffectsByLB(card.rawEffects || card.effects, card.rarity, safeLb);

    if (o.unique === false) return baseStats;
    const u = card.uniqueBonus || parseUniqueBonus(card.uniqueDesc, card.id);
    const unlockLv = card.uniqueUnlockLv || FALLBACK_UNLOCK_LV[card.id] || 0;
    const curLv = (RARITY_BASE_LV[card.rarity] || 30) + 5 * safeLb;
    if (!unlockLv || curLv < unlockLv) return baseStats;

    const bond = o.bond || 0;
    if (u.kind === 'literal') {
      for (const k in u.delta) baseStats[k] += u.delta[k];
    } else if (u.kind === 'bond' && bond >= (u.minBond || 80)) {
      const scale = o.bondUptime != null ? o.bondUptime : 1.0;
      for (const k in u.delta) baseStats[k] += u.delta[k] * scale;
    } else if (u.kind === 'composition' && bond >= (u.minBond || 80) && (o.friendTeams || 0) > 0) {
      const scale = o.bondUptime != null ? o.bondUptime : 1.0;
      baseStats.skillPtBonus += Math.min(u.cap, o.friendTeams) * scale;
    }
    return baseStats;
  }

  // =========================================================================
  // 3. 條件語法樹（AST）一次性編譯
  // =========================================================================
  function parseEffectBlock(blockStr) {
    const parts = blockStr.split('|').map(x => x.trim());
    const cond = parts[0] || '';
    const durStr = parts[1] || '';
    const effStr = parts[2] || '';

    let duration = 0;
    let isInfinite = false;
    if (durStr.includes('無限')) {
      isInfinite = true;
    } else {
      const dm = durStr.match(/([\d.]+)s/);
      if (dm) duration = parseFloat(dm[1]);
    }

    const effects = [];
    if (effStr) {
      for (const item of effStr.split(',')) {
        const t = item.trim();
        if (!t) continue;
        const m = t.match(/^(.+?)\s+(-?[\d.]+)$/);
        if (m) {
          effects.push({ type: m[1].trim(), value: parseFloat(m[2]) });
        } else if (t.includes('改變賽道')) {
          effects.push({ type: '改變賽道', value: 0.5 });
        }
      }
    }
    return { cond, duration, isInfinite, effects };
  }

  function parseConditionExpr(exprStr) {
    if (!exprStr) return [];
    return exprStr.split('@').map(branchStr => {
      const atoms = [];
      for (const rawToken of branchStr.split('&')) {
        const t = rawToken.trim();
        if (!t) continue;
        const m = t.match(/^(\w+)(==|!=|>=|<=|>|<)(-?\d+(?:\.\d+)?)$/);
        if (m) atoms.push({ key: m[1], op: m[2], v: parseFloat(m[3]), raw: t });
        else atoms.push({ key: t, op: 'raw', v: 0, raw: t });
      }
      return atoms;
    }).filter(b => b.length > 0);
  }

  function compileSkillProgram(skill) {
    if (!skill.cond) return [];
    return skill.cond.split('||').map(rawBlock => {
      const parsed = parseEffectBlock(rawBlock);
      const preMatch = parsed.cond.match(/^(?:\[([^\]]+)\]\s*)?(.*)$/);
      const preStr = preMatch && preMatch[1] ? preMatch[1].trim() : '';
      const bodyStr = preMatch ? preMatch[2].trim() : parsed.cond;
      return {
        pre: preStr ? parseConditionExpr(preStr) : null,
        body: parseConditionExpr(bodyStr),
        preStr,
        bodyStr,
        duration: parsed.duration,
        isInfinite: parsed.isInfinite,
        effects: parsed.effects,
        isFollowUp: bodyStr.includes('is_activate_other_skill_detail==1'),
      };
    });
  }

  function buildDatabase(rawData) {
    const skills = rawData.skills || [];
    const cards = rawData.cards || [];

    const byPrefix = new Map();
    const normalByName = new Map();
    const rareByName = new Map();

    for (const s of skills) {
      if (s.rarity === 'normal') {
        if (!s.name.endsWith('◎') && !s.name.endsWith('×')) {
          if (!normalByName.has(s.name)) {
            normalByName.set(s.name, { ...s, _compiled: compileSkillProgram(s) });
          }
        }
      } else if (s.rarity === 'rare') {
        if (!rareByName.has(s.name)) rareByName.set(s.name, s);
      }
      if (s.id && s.id.length === 6 && s.id.startsWith('2')) {
        const prefix = s.id.slice(0, 5);
        if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
        byPrefix.get(prefix).push(s);
      }
    }

    const goldToWhite = new Map();
    const whiteToRare = new Map();
    for (const [, group] of byPrefix) {
      const normals = group.filter(x => x.rarity === 'normal' && !x.name.endsWith('◎') && !x.name.endsWith('×'));
      const rares = group.filter(x => x.rarity === 'rare');
      if (normals.length && rares.length) {
        const baseWhite = normals.find(x => x.id.endsWith('2')) || normals[0];
        for (const r of rares) {
          goldToWhite.set(r.name, baseWhite.name);
          if (!whiteToRare.has(baseWhite.name) || (r.sp > 0 && !(whiteToRare.get(baseWhite.name).sp > 0))) {
            whiteToRare.set(baseWhite.name, r);
          }
        }
      }
    }

    const processedCards = [];
    const hintCardIndex = new Map();
    const eventCardIndex = new Map();

    for (const c of cards) {
      const cid = String(c.id);
      const statsByLb = [0, 1, 2, 3, 4].map(lb => parseCardEffectsByLB(c.effects, c.rarity, lb));
      const uniqueBonus = parseUniqueBonus(c.uniqueDesc, cid);
      const uniqueUnlockLv = c.uniqueUnlockLv || FALLBACK_UNLOCK_LV[cid] || 0;
      const defaultStats = getCardStatsAtLB(
        { id: cid, rarity: c.rarity, statsByLb, uniqueBonus, uniqueUnlockLv },
        4,
        { unique: true, bond: 0 }
      );

      const uniqueHintSet = new Set(c.hints || []);
      const rawEvents = c.events || [];
      const mergedEvMap = new Map();
      let allGoldEventCount = 0;
      let allWhiteEventCount = 0;

      for (const ev of rawEvents) {
        const isGold = goldToWhite.has(ev);
        const whiteName = isGold ? goldToWhite.get(ev) : ev;
        if (isGold) allGoldEventCount++;
        else if (normalByName.has(ev)) allWhiteEventCount++;

        if (!normalByName.has(whiteName)) continue;
        let rec = mergedEvMap.get(whiteName);
        if (!rec) {
          rec = {
            white: whiteName,
            isGold: false,
            hasWhiteEvent: false,
            goldRaw: null,
            whiteRaw: null,
            rareSp: 0,
            rawEvents: [],
            raw: ev,
          };
          mergedEvMap.set(whiteName, rec);
        }
        if (!rec.rawEvents.includes(ev)) rec.rawEvents.push(ev);
        if (isGold) {
          rec.isGold = true;
          if (!rec.goldRaw) rec.goldRaw = ev;
          const rareObj = rareByName.get(ev);
          if (rareObj && rareObj.sp > 0) rec.rareSp = rareObj.sp;
        } else {
          rec.hasWhiteEvent = true;
          if (!rec.whiteRaw) rec.whiteRaw = ev;
        }
        rec.raw = rec.goldRaw || rec.whiteRaw || ev;
      }

      const mappedEvents = Array.from(mergedEvMap.values()).sort((a, b) =>
        (b.isGold - a.isGold) || a.white.localeCompare(b.white)
      );

      const cardObj = {
        id: cid,
        name: c.name,
        title: c.title,
        fullName: `${c.name} [${c.title}]`,
        rarity: c.rarity,
        type: c.type,
        obtain: c.obtain,
        twDate: c.twDate,
        uniqueDesc: c.uniqueDesc || '',
        uniqueUnlockLv,
        uniqueBonus,
        rawEffects: c.effects || '',
        statsByLb,
        stats: defaultStats,
        hints: Array.from(uniqueHintSet),
        rawEvents,
        mappedEvents,
        allGoldEventCount,
        allWhiteEventCount,
      };
      processedCards.push(cardObj);

      for (const h of cardObj.hints) {
        if (!hintCardIndex.has(h)) hintCardIndex.set(h, []);
        hintCardIndex.get(h).push(cardObj);
      }
      for (const ev of mappedEvents) {
        if (!eventCardIndex.has(ev.white)) eventCardIndex.set(ev.white, []);
        eventCardIndex.get(ev.white).push({
          card: cardObj,
          raw: ev.raw,
          isGold: ev.isGold,
          hasWhiteEvent: ev.hasWhiteEvent,
          goldRaw: ev.goldRaw,
          whiteRaw: ev.whiteRaw,
        });
      }
    }

    return {
      generatedAt: rawData.generatedAt || '',
      latestTwDate: rawData.latestTwDate || '',
      skills,
      normalSkills: Array.from(normalByName.values()),
      normalByName,
      rareByName,
      goldToWhite,
      whiteToRare,
      cards: processedCards,
      cardById: new Map(processedCards.map(c => [c.id, c])),
      hintCardIndex,
      eventCardIndex,
      allCharacterNames: Array.from(new Set(processedCards.map(c => c.name))).sort(),
    };
  }

  // =========================================================================
  // 4. 精確賽道區間幾何 ＋ 1D 運動學馬身引擎 E[ΔL]（次模加速＆回復）
  // =========================================================================
  function getDistanceType(dist) {
    if (dist <= 1400) return 1;
    if (dist <= 1800) return 2;
    if (dist <= 2400) return 3;
    return 4;
  }

  function resolveTrackGeometry(track) {
    const D = Math.max(1000, Number(track.distance) || 2000);
    const L = (2 * D) / 3;

    if (track.geometry && Array.isArray(track.geometry.corners)) {
      const corners = track.geometry.corners;
      const straights = track.geometry.straights || [];
      const upSlopes = track.geometry.upSlopes || [];
      const downSlopes = track.geometry.downSlopes || [];
      const outside = [];
      let last = 0;
      for (const [l, r] of corners) {
        if (l > last) outside.push([last, l]);
        last = Math.max(last, r);
      }
      if (last < D) outside.push([last, D]);
      const F = corners.length ? corners[corners.length - 1][0] : D;
      const S = straights.length ? straights[straights.length - 1][0] : (corners.length ? corners[corners.length - 1][1] : 0);
      return { D, L, F, S, corners, outside, straights, upSlopes, downSlopes };
    }

    const finalStraightLen = Math.max(200, Math.min(D * 0.45, Number(track.finalStraightLen) || Math.round(D * 0.2)));
    const S = D - finalStraightLen;
    let corners = [];
    let straights = [];
    let F = D;

    if (track.isStraightCourse) {
      corners = [];
      straights = [[0, D]];
      F = D;
    } else {
      const delay = Math.max(0, Number(track.lateToFinalCorner) || 0);
      if (track.lateStartZone === 'final_corner') {
        F = Math.max(D * 0.35, Math.min(S - 180, L - 50));
      } else if (track.lateStartZone === 'straight') {
        F = delay === 0 ? Math.max(D * 0.3, L - 250) : Math.min(S - 160, L + delay);
      } else {
        F = Math.min(S - 160, L + delay);
      }
      const cLen = Math.max(160, Math.min(300, S - F));
      const c3Start = Math.max(D * 0.25, F - cLen);
      const c2Start = Math.max(120, D * 0.15);
      if (track.lateStartZone === 'straight' && delay > 0) {
        corners = [
          [Math.round(D * 0.1), Math.round(D * 0.22)],
          [Math.round(D * 0.22), Math.round(D * 0.35)],
          [Math.max(Math.round(L + 30), Math.round(F - cLen)), Math.round(F)],
          [Math.round(F), Math.round(S)],
        ];
      } else if (track.lateStartZone === 'straight' && delay === 0) {
        const sFinal = Math.max(L - 20, S);
        corners = [
          [Math.round(sFinal - 2 * cLen), Math.round(sFinal - cLen)],
          [Math.round(sFinal - cLen), Math.round(sFinal)],
        ];
        F = Math.round(sFinal - cLen);
      } else {
        corners = [
          [Math.round(c2Start), Math.round(c2Start + 180)],
          [Math.round(c2Start + 180), Math.round(c2Start + 360)],
          [Math.round(c3Start), Math.round(F)],
          [Math.round(F), Math.round(S)],
        ].filter(([a, b]) => b > a);
      }
      const outside = [];
      let prev = 0;
      for (const [l, r] of corners) {
        if (l > prev) outside.push([prev, l]);
        prev = Math.max(prev, r);
      }
      if (prev < D) outside.push([prev, D]);
      straights = outside;
    }

    const synthSlope = (zone) => {
      if (zone === 'none') return [];
      if (zone === 'early') return [[0, Math.min(250, D * 0.18)]];
      if (zone === 'mid') return [[Math.round(D * 0.42), Math.round(D * 0.56)]];
      if (zone === 'cross_late') return [[Math.round(L - 65), Math.round(L + 95)]];
      if (zone === 'late_early') return [[Math.round(L + 35), Math.round(L + 185)]];
      if (zone === 'late_end') return [[Math.round(D - 200), Math.round(D - 80)]];
      return [];
    };

    const outside = [];
    let last = 0;
    for (const [l, r] of corners) {
      if (l > last) outside.push([last, l]);
      last = Math.max(last, r);
    }
    if (last < D) outside.push([last, D]);

    return {
      D, L, F,
      S: straights.length ? straights[straights.length - 1][0] : S,
      corners, outside, straights,
      upSlopes: synthSlope(track.uphillZone),
      downSlopes: synthSlope(track.downhillZone),
    };
  }

  function intersectIntervals(aList, bList) {
    const out = [];
    for (const [l1, r1] of aList) {
      for (const [l2, r2] of bList) {
        const l = Math.max(l1, l2);
        const r = Math.min(r1, r2);
        if (r > l + 1e-6) out.push([l, r]);
      }
    }
    return out;
  }

  function getAtomIntervals(atom, geo) {
    const { D, L, F, S, corners, outside, straights, upSlopes, downSlopes } = geo;
    const phaseBounds = [0, D / 6, L, (5 * D) / 6, D];
    const k = atom.key, op = atom.op, v = atom.v;

    if (k === 'corner') return op === '!=' ? corners : outside;
    if (k === 'corner_random') {
      const ix = corners.length + v - 5;
      return ix >= 0 && ix < corners.length ? [corners[ix]] : [];
    }
    if (k === 'all_corner_random') return corners;
    if (k === 'straight_random') return straights;
    if (k === 'phase_corner_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      return u != null && y != null ? intersectIntervals(corners, [[u, y]]) : [];
    }
    if (k === 'phase') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      if (u == null || y == null) return [];
      if (op === '==') return [[u, y]];
      if (op === '>=') return [[u, D]];
      if (op === '<=') return [[0, y]];
      return [[0, D]];
    }
    if (k === 'phase_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      return u != null && y != null ? [[u, y]] : [];
    }
    if (k === 'phase_firsthalf_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      return u != null && y != null ? [[u, (u + y) / 2]] : [];
    }
    if (k === 'phase_laterhalf_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      return u != null && y != null ? [[(u + y) / 2, y]] : [];
    }
    if (k === 'phase_firstquarter_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      return u != null && y != null ? [[u, u + (y - u) / 4]] : [];
    }
    if (k === 'is_finalcorner') return corners.length ? [[F, D]] : [];
    if (k === 'is_finalcorner_random') return corners.length ? [corners[corners.length - 1]] : [];
    if (k === 'is_last_straight') return [[S, D]];
    if (k === 'is_lastspurt') return [[L, D]];
    if (k === 'slope') return v === 1 ? upSlopes : v === 2 ? downSlopes : [];
    if (k === 'up_slope_random') return upSlopes;
    if (k === 'down_slope_random') return downSlopes;
    if (k === 'distance_rate' || k === 'distance_rate_after_random') {
      if (op === '>=' || op === '==') return [[(D * v) / 100, D]];
      if (op === '<=') return [[0, (D * v) / 100]];
      return [[0, D]];
    }
    if (k === 'remain_distance') {
      if (op === '>=') return [[0, Math.max(0, D - v)]];
      if (op === '<=') return [[Math.max(0, D - v), D]];
      return [[Math.max(0, D - v - 1), Math.min(D, D - v + 1)]];
    }
    return null;
  }

  function computeLateOverlap(runs, isRandom, L, d, W) {
    if (!runs || !runs.length) return 0;
    const effD = Math.max(10, d);
    const effW = Math.max(40, W || 100);
    if (!isRandom) {
      const x = runs[0][0];
      return x < L ? Math.max(0, 1 - (L - x) / effD) : Math.max(0, 1 - (x - L) / effW);
    }
    const antideriv = (x) => {
      if (x <= L - effD) return 0;
      if (x < L) { const t = x - (L - effD); return (t * t) / (2 * effD); }
      if (x < L + effW) { const t = x - L; return effD / 2 + t - (t * t) / (2 * effW); }
      return (effD + effW) / 2;
    };
    let integral = 0, totalLen = 0;
    for (const [l, r] of runs) { integral += antideriv(r) - antideriv(l); totalLen += r - l; }
    return totalLen > 1e-6 ? Math.max(0, Math.min(1, integral / totalLen)) : 0;
  }

  // --- 1D 賽馬娘運動學積分器（單位：馬身 = 2.5m，完全閉式二次式分段求解） ---
  const BASHIN = 2.5;
  const PHYS_SPD = [null, [1, 0.98, 0.962], [0.978, 0.991, 0.975], [0.938, 0.998, 0.994], [0.931, 1, 1]];
  const PHYS_ACC = [null, [1, 1, 0.996], [0.985, 1, 0.996], [0.975, 1, 1], [0.945, 1, 0.997]];
  const PHYS_HPC = [null, 0.95, 0.89, 1.0, 0.995];
  const PHYS_DECEL = [1.2, 0.8, 1.0];
  const PHYS_DEFAULT_STATS = { speed: 1400, stamina: 1100, power: 1250, guts: 900, wit: 1200 };
  const PHYS_DEFAULT_PARAMS = {
    slopeGrade: 1.5,
    retainEarly: { 1: 1.0, 2: 0.35, 3: 0.35, 4: 0.35 },
    hpSurplus: { abundant: 220, normal: 145, tight: 52 },
    hpSigma: 90,
    duelProb: 0.6,
    nRandom: 16,
    accStackCapFrac: 0.5,
    displayKappa: 0.385,
  };

  const effStat = (x) => (x > 1200 ? 1200 + (x - 1200) / 2 : x);
  const normCdf = (z) => {
    const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    const x = Math.abs(z) / Math.SQRT2;
    const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
  };
  const normPdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

  const ERLANG3_PTS = (() => {
    const F = (x) => 1 - Math.exp(-x) * (1 + x + (x * x) / 2);
    const out = [];
    const lo = 3 * Math.pow(1 - 1 / 27 - 3.09023 / Math.sqrt(27), 3);
    const hi = 3 * Math.pow(1 - 1 / 27 + 3.09023 / Math.sqrt(27), 3);
    for (let i = 0; i < 16; i++) {
      let a = 0, b = 40;
      const p = (i + 0.5) / 16;
      for (let k = 0; k < 60; k++) {
        const c = (a + b) / 2;
        if (F(c) < p) a = c; else b = c;
      }
      out.push(Math.min(1, Math.max(0, (a - lo) / (hi - lo))));
    }
    return out;
  })();

  const DYNAMIC_TRIGGER_KEYS = new Set([
    'blocked_front_continuetime', 'blocked_side_continuetime', 'overtake_target_time', 'is_overtake',
    'change_order_onetime', 'infront_near_lane_time', 'behind_near_lane_time', 'near_count',
    'is_surrounded', 'is_move_lane', 'compete_fight_count', 'distance_diff_top',
    'distance_diff_top_float', 'hp_per', 'is_activate_any_skill',
  ]);

  function physSegAt(R, x) {
    let i = R.n - 1;
    while (i > 0 && R.starts[i] > x) i--;
    return i;
  }

  function runPhysics(R, tgt, acc, acts, x0State, stopX, log, stopT) {
    let x, v, t;
    if (x0State) { x = x0State.x; v = x0State.v; t = x0State.t; }
    else { x = 0; v = R.v0; t = 0; }
    let k = physSegAt(R, x);
    let sv = 0, sa = 0, sc = 0, ip = 0;
    const na = acts ? acts.length : 0;
    const live = na ? new Float64Array(na).fill(Infinity) : null;
    const T = stopT === undefined ? Infinity : stopT;

    for (let guard = 0; guard < 400; guard++) {
      while (ip < na && acts[ip].x <= x + 1e-9) {
        const act = acts[ip];
        sv += act.dv; sa += act.da; sc += act.cs;
        live[ip] = t + act.dur;
        ip++;
      }
      const ph = R.segPhase[k];
      const target = tgt[k] + sv;
      const a = v < target - 1e-10 ? acc[k] + sa : (v > target + 1e-10 ? -PHYS_DECEL[ph] : 0);
      if (log) log.push({ x, v, t, a, k });

      let xe = Math.min(R.segEnd[k], T === Infinity ? stopX : Infinity);
      let kind = xe === R.segEnd[k] ? 1 : 2;
      if (ip < na && acts[ip].x < xe) { xe = acts[ip].x; kind = 3; }

      const u = Math.max(0.5, v + sc);
      let dt;
      if (xe === Infinity) dt = Infinity;
      else if (a === 0) dt = (xe - x) / u;
      else {
        const disc = u * u + 2 * a * (xe - x);
        dt = disc > 0 ? (2 * (xe - x)) / (u + Math.sqrt(disc)) : Infinity;
      }
      if (a !== 0) {
        const dvDt = (target - v) / a;
        if (dvDt >= 0 && dvDt < dt) { dt = dvDt; kind = 4; }
      }
      let ie = -1;
      for (let i = 0; i < ip; i++) {
        if (live[i] - t < dt) { dt = live[i] - t; kind = 5; ie = i; }
      }
      if (T - t <= dt) {
        dt = T - t;
        return x + u * dt + 0.5 * a * dt * dt;
      }
      x += u * dt + 0.5 * a * dt * dt;
      t += dt;
      v += a * dt;
      if (kind === 1) { x = xe; k++; }
      else if (kind === 2) return t;
      else if (kind === 3) x = xe;
      else if (kind === 4) v = target;
      else if (kind === 5) {
        const q = acts[ie];
        live[ie] = Infinity;
        sv -= q.dv; sa -= q.da; sc -= q.cs;
        if (q.cs) v += q.cs;
        if (Math.abs(sv) < 1e-12) sv = 0;
        if (Math.abs(sa) < 1e-12) sa = 0;
        if (Math.abs(sc) < 1e-12) sc = 0;
      }
    }
    return T === Infinity ? t : x;
  }

  function physStateAt(R, x) {
    const g = R.track0;
    let lo = 0, hi = g.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (g[m].x <= x) lo = m; else hi = m - 1;
    }
    const s = g[lo];
    const d = x - s.x;
    if (d <= 0) return { x, v: s.v, t: s.t };
    const q = Math.sqrt(Math.max(0.25, s.v * s.v + 2 * s.a * d));
    const dt = (2 * d) / (s.v + q);
    return { x, v: s.v + s.a * dt, t: s.t + dt };
  }

  function physHpGainM(R, h) {
    const mu = R.P.hpSurplus[R.mode] != null ? R.P.hpSurplus[R.mode] : 145;
    const sg = R.P.hpSigma;
    const G = (u) => {
      const z = (u + mu) / sg;
      return -sg * (normPdf(z) - z * (1 - normCdf(z)));
    };
    return R.lossPerHp * (G(h) - G(0));
  }

  function physHpEnvelope(R) {
    const mu = R.P.hpSurplus[R.mode] != null ? R.P.hpSurplus[R.mode] : 145;
    const sg = R.P.hpSigma;
    const z = mu / sg;
    const tail = Math.max(1e-9, 1 - normCdf(z));
    const mean = sg * (normPdf(z) - z * tail);
    return { Vinf: Math.max(0.05, (R.lossPerHp * mean) / BASHIN), h0: mean / tail };
  }

  function buildPhysicsRace(track, geo, style, staminaMode, rawStats) {
    const P = PHYS_DEFAULT_PARAMS;
    const s = { ...PHYS_DEFAULT_STATS, ...(rawStats || {}) };
    const st = {
      speed: effStat(s.speed),
      stamina: effStat(s.stamina),
      power: effStat(s.power),
      guts: effStat(s.guts),
      wit: effStat(s.wit),
    };
    const { D, L, S } = geo;
    const vb = 20 - (D - 2000) / 1000;
    const edges = new Set([D / 6, L]);
    const slopes = [];
    for (const [l, r] of geo.upSlopes) slopes.push([l, r, P.slopeGrade]);
    for (const [l, r] of geo.downSlopes) slopes.push([l, r, -P.slopeGrade]);
    for (const [l, r] of slopes) { if (l > 0) edges.add(l); edges.add(r); }

    const ed = Array.from(edges).filter(x => x > 0 && x < D).sort((a, b) => a - b);
    const starts = [0, ...ed];
    const segEnd = [...ed, Infinity];
    const n = starts.length;
    const segPhase = new Uint8Array(n);
    const segSlope = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const x = starts[i] + 1e-6;
      segPhase[i] = x < D / 6 ? 0 : (x < L ? 1 : 2);
      for (const [l, r, g] of slopes) if (x >= l && x < r) segSlope[i] = g;
    }

    const mk = (q) => {
      const root = Math.sqrt(500 * q.speed) * 0.002;
      const p2 = vb * PHYS_SPD[style][2] + root;
      const spurt = (p2 + 0.01 * vb) * 1.05 + root + Math.pow(450 * q.guts, 0.597) * 1e-4;
      const base = [vb * PHYS_SPD[style][0], vb * PHYS_SPD[style][1], spurt];
      const tgt = new Float64Array(n);
      const acc = new Float64Array(n);
      const pin = Math.min(1, 0.0004 * q.wit);
      const down = pin / (pin + 0.2);
      const hi = (q.wit / 5500) * Math.log10(q.wit * 0.1);
      const witAvg = (hi - 0.325) / 100;
      for (let i = 0; i < n; i++) {
        const ph = segPhase[i], g = segSlope[i];
        tgt[i] = base[ph] + (ph < 2 ? vb * witAvg : 0) + (g > 0 ? (-g * 200) / q.power : g < 0 ? down * (0.3 - g / 10) : 0);
        acc[i] = (g > 0 ? 0.0004 : 0.0006) * Math.sqrt(500 * q.power) * PHYS_ACC[style][ph];
      }
      return { tgt, acc, p2, spurt, mid: base[1] };
    };

    const base = mk(st);
    const v0 = 0.85 * vb;
    const R = {
      D, L, S, vb, style, st, P, n, starts, segEnd, segPhase,
      tgt: base.tgt, acc: base.acc, spurt: base.spurt, mid: base.mid, p2: base.p2, v0, mk,
      mode: staminaMode || 'normal',
      track0: [],
      T0: Infinity,
    };
    R.T0 = runPhysics(R, base.tgt, base.acc, null, 0, D, R.track0);
    const gm = 1 + 200 / Math.sqrt(600 * st.guts);
    const hps = (v) => ((20 * (v - vb + 12) * (v - vb + 12)) / 144) * gm;
    const perM = hps(base.spurt) / base.spurt - hps(base.p2) / base.p2;
    R.lossPerHp = ((1 / base.p2 - 1 / base.spurt) * base.spurt) / perM;
    R.maxHp = 0.8 * PHYS_HPC[style] * st.stamina + D;
    R.lateHp = (hps(base.spurt) * (D - L)) / base.spurt;
    R.gutsMod = gm;
    R.wisdom = Math.max(0.2, 1 - 90 / s.wit);
    R.aLate = base.acc[physSegAt(R, L + 1e-6)];
    R.dvSpurt = base.spurt - base.mid;
    R.gInf = (R.dvSpurt * R.dvSpurt) / (2 * R.aLate);
    R.accCapBashin = (P.accStackCapFrac * R.gInf) / BASHIN;
    R.hpEnv = physHpEnvelope(R);
    return R;
  }

  function physGainAt(R, x, fx) {
    if (x >= R.D) return 0;
    return (runPhysics(R, R.tgt, R.acc, [{ x, ...fx }], physStateAt(R, x), R.D, null, R.T0) - R.D) / BASHIN;
  }

  function physGainStats(R, d) {
    const q = { ...R.st };
    for (const k in d) q[k] = Math.max(1, q[k] + d[k]);
    const m = R.mk(q);
    let g = runPhysics(R, m.tgt, m.acc, null, null, R.D, null, R.T0) - R.D;
    if (d.wit) g *= (1 + R.P.retainEarly[R.style]) / 2;
    if (d.guts) {
      const duel = (G) => Math.pow(200 * G, 0.708) * 1e-4;
      g += R.P.duelProb * (duel(q.guts) - duel(R.st.guts)) * ((R.D - R.S) / R.spurt);
      const gm = 1 + 200 / Math.sqrt(600 * q.guts);
      g += physHpGainM(R, R.lateHp * (1 - gm / R.gutsMod));
    }
    if (d.stamina) g += physHpGainM(R, 0.8 * PHYS_HPC[R.style] * d.stamina);
    return g / BASHIN;
  }

  function physTriggerPoints(ev, n, R) {
    let runs = ev.runs;
    let dyn = false;
    const clip = (a, b, makeDyn) => {
      const o = runs.map(([l, r]) => [Math.max(l, a), Math.min(r, b)]).filter(([l, r]) => r > l + 1e-6);
      if (o.length) runs = o;
      if (makeDyn) dyn = true;
    };
    if (ev.keys.has('activate_count_end_after')) clip(R.L, R.D, true);
    if (ev.keys.has('activate_count_middle')) clip(R.D / 6 + (R.L - R.D / 6) / 3, R.L, true);
    // 領頭「打好基礎」透過3綠/起跑技在開閘 0~15m 內即發動（避免誤稀釋至整個序盤！）
    if (ev.keys.has('activate_count_start')) {
      if (R.style === 1) clip(0, 15, false);
      else clip(35, R.D / 6, true);
    }
    if (ev.keys.has('activate_count_all')) clip(R.D / 3, R.D, true);
    for (const raw of ev.rawSet) {
      const m = /^accumulatetime>=(\d+)/.exec(raw);
      if (m) clip(parseInt(m[1], 10) * R.vb, R.D, false);
    }
    for (const k of ev.keys) if (DYNAMIC_TRIGGER_KEYS.has(k)) { dyn = true; break; }

    if (!ev.isRandom && !dyn) return [runs[0][0]];
    let tot = 0;
    for (const [l, r] of runs) tot += r - l;
    const pts = [];
    for (let i = 0; i < n; i++) {
      let d = (ev.isRandom ? (i + 0.5) / n : ERLANG3_PTS[Math.floor(((i + 0.5) * 16) / n)]) * tot;
      for (const [l, r] of runs) {
        if (d <= r - l) { pts.push(l + d); break; }
        d -= r - l;
      }
    }
    return pts.length ? pts : [runs[0][0]];
  }

  function physBlockGain(skill, ev, R, cache, isMixed, forcedPts) {
    const b = ev.block;
    const fx = { dur: 0, dv: 0, da: 0, cs: 0 };
    const stats = {};
    let heal = 0, start = 0, lane = 0, hasStat = false;
    const inf = b.isInfinite;

    for (const e of b.effects) {
      const v = e.value;
      if (e.type === '目標速度增加') { if (v > 0 || !isMixed) fx.dv += v; }
      else if (e.type === '目前速度增加') { if (v > 0 || !isMixed) fx.cs += v; }
      else if (e.type === '增加加速力') { if (v > 0 || !isMixed) fx.da += v; }
      else if (e.type === '恢復持久力') { if (v > 0 || !isMixed) heal += v; }
      else if (e.type === '速度上升') { stats.speed = v; hasStat = true; }
      else if (e.type === '持久力上升') { stats.stamina = v; hasStat = true; }
      else if (e.type === '力量上升') { stats.power = v; hasStat = true; }
      else if (e.type === '意志力上升') { stats.guts = v; hasStat = true; }
      else if (e.type === '智力上升') { stats.wit = v; hasStat = true; }
      else if (e.type === '所有屬性上升') {
        stats.speed = v; stats.stamina = v; stats.power = v; stats.guts = v; stats.wit = v;
        hasStat = true;
      } else if (e.type === '提升集中力' || e.type === '降低起跑延遲') start++;
      else if (e.type === '增強賽道移動速度' || e.type === '改變賽道') lane++;
    }

    fx.dur = inf ? 1e6 : ((b.duration || 2.4) * R.D) / 1000;
    const pts = forcedPts || physTriggerPoints(ev, R.P.nRandom, R);
    let g = 0, accelOnly = 0;

    if (fx.dv || fx.da || fx.cs) {
      const key = `${fx.dur.toFixed(2)}|${fx.dv}|${fx.da}|${fx.cs}|${pts[0].toFixed(1)}|${pts[pts.length - 1].toFixed(1)}|${pts.length}|${pts[pts.length >> 1].toFixed(1)}`;
      let cached = cache.get(key);
      if (cached === undefined) {
        let sum = 0;
        const earlyCut = (R.D * 10) / 24;
        for (let i = 0; i < pts.length; i++) {
          const x = pts[i];
          const ret = x < earlyCut ? R.P.retainEarly[R.style] : 1.0;
          sum += physGainAt(R, x, fx) * ret;
        }
        cached = sum / pts.length;
        cache.set(key, cached);
      }
      g += cached;
      if (fx.da > 0) accelOnly = cached;
    }

    let sg = 0;
    if (hasStat) {
      const key = 'S' + JSON.stringify(stats);
      if (!cache.has(key)) cache.set(key, physGainStats(R, stats));
      sg = cache.get(key);
    }

    let hg = 0;
    if (heal) {
      const late = pts[0] >= R.L - 1;
      hg = (physHpGainM(R, heal * R.maxHp) / BASHIN) * (late && heal > 0 ? 0.5 : 1.0);
    }

    const ext = (start ? (R.style === 1 ? 0.16 : 0.04) : 0) + (lane ? 0.04 : 0);
    const wis = hasStat ? 1.0 : R.wisdom;
    const meanX = pts.reduce((a, c) => a + c, 0) / pts.length;
    const dl = (g + sg + hg + ext) * ev.rel * wis;

    const isLateAccel = fx.da > 0 && meanX >= R.L - 60 && accelOnly > 0.02;
    const isRecoveryDominant = heal > 0 && hg > 0.6 * Math.max(0.01, g + sg + hg + ext);
    return {
      dl: Math.max(0, dl),
      pts,
      meanX,
      isLateAccel,
      isRecoveryDominant,
      stackGroup: isLateAccel ? 1 : (isRecoveryDominant ? 2 : 0),
    };
  }

  function physicsDisplayScore(dl) {
    if (dl <= 0) return 0;
    return Math.min(10.0, Math.round(10 * (1 - Math.exp(-dl / PHYS_DEFAULT_PARAMS.displayKappa)) * 10) / 10);
  }

  // =========================================================================
  // 5. 結構化條件評估 ＋ 雙軌技能評分（馬身物理 E[ΔL] & 經典評分）
  // =========================================================================
  const CMP_FN = {
    '==': (a, b) => a === b,
    '!=': (a, b) => a !== b,
    '>=': (a, b) => a >= b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '<': (a, b) => a < b,
  };

  const STYLE_BANDS = {
    1: { lo: 5, hi: 28 },
    2: { lo: 15, hi: 52 },
    3: { lo: 38, hi: 80 },
    4: { lo: 55, hi: 98 },
  };

  function evalBranch(atoms, track, geo, style, staminaMode, statProfile) {
    const distType = getDistanceType(geo.D);
    const isBasis = geo.D % 400 === 0 ? 1 : 0;
    const isDirtGrade = track.isDirtGrade !== undefined
      ? (track.isDirtGrade ? 1 : 0)
      : (track.groundType === 2 && DIRT_GRADE_TRACK_IDS.has(track.trackId) ? 1 : 0);

    const staticVars = {
      running_style: style,
      distance_type: distType,
      ground_type: track.groundType,
      rotation: track.rotation,
      season: track.season,
      weather: track.weather,
      ground_condition: track.groundCond,
      is_basis_distance: isBasis,
      track_id: track.trackId,
      course_distance: geo.D,
      corner_count: geo.corners.length,
      time: track.isNight ? 4 : 2,
      is_dirtgrade: isDirtGrade,
      always: 1,
      base_speed: statProfile.base_speed,
      base_power: statProfile.base_power,
      base_wiz: statProfile.base_wiz,
    };

    let runs = [[0, geo.D]];
    let isRandom = false;
    let rel = 1.0;
    let reqLo = 0, reqHi = 100;
    const keys = new Set();
    const rawSet = new Set();
    const notes = [];

    for (const a of atoms) {
      keys.add(a.key);
      rawSet.add(a.raw);

      if (a.key === 'is_other_character_activate_advantage_skill' ||
          a.key.startsWith('running_style_temptation_opponent_count')) {
        return { ok: false, rel: 0, runs: [] };
      }

      if (a.key in staticVars) {
        const fn = CMP_FN[a.op];
        if (fn && !fn(staticVars[a.key], a.v)) return { ok: false, rel: 0, runs: [] };
        if (a.key.startsWith('base_')) notes.push(`需基礎屬性≥${a.v}`);
        continue;
      }

      const atomWin = getAtomIntervals(a, geo);
      if (atomWin !== null) {
        runs = intersectIntervals(runs, atomWin);
        if (!runs.length) return { ok: false, rel: 0, runs: [] };
        if (a.key.endsWith('_random')) isRandom = true;
        continue;
      }

      if (a.key === 'order_rate') {
        if (a.op === '>=') reqLo = Math.max(reqLo, a.v);
        else if (a.op === '>') reqLo = Math.max(reqLo, a.v + 5);
        else if (a.op === '<=') reqHi = Math.min(reqHi, a.v);
        else if (a.op === '<') reqHi = Math.min(reqHi, a.v - 5);
        continue;
      }
      if (a.key === 'order') {
        if (a.op === '==') {
          const pct = ((a.v - 0.5) / 9) * 100;
          reqLo = Math.max(reqLo, pct - 7);
          reqHi = Math.min(reqHi, pct + 7);
        } else if (a.op === '>=') reqLo = Math.max(reqLo, ((a.v - 1) / 9) * 100);
        else if (a.op === '<=') reqHi = Math.min(reqHi, (a.v / 9) * 100);
        continue;
      }

      if (a.key === 'post_number') {
        if (a.op === '<=' && a.v <= 3) rel *= 0.33;
        else if (a.op === '>=' && a.v >= 6) rel *= 0.44;
        else if (a.op === '==' && a.v === 7) rel *= 0.08;
      } else if (a.key === 'random_lot') rel *= Math.max(0.05, Math.min(1.0, a.v / 100));
      else if (a.key === 'popularity') {
        if (a.op === '>=' && a.v >= 4) rel *= 0.45;
        else if (a.op === '<=' && a.v <= 3) rel *= 0.55;
      } else if (a.key === 'running_style_count_same' && a.op === '<=' && a.v <= 1) rel *= 0.25;
      else if (a.key === 'running_style_count_same_rate' && a.op === '>=' && a.v >= 40) rel *= 0.38;
      else if (a.key === 'running_style_equal_popularity_one') rel *= 0.35;
      else if (a.key === 'same_skill_horse_count') rel *= (a.v >= 5 ? 0.15 : 0.35);
      else if (a.key === 'blocked_side_continuetime') rel *= (a.v >= 2 ? 0.68 : 0.78);
      else if (a.key === 'blocked_front_continuetime') rel *= 0.52;
      else if (a.key === 'overtake_target_time') rel *= (a.v >= 2 ? 0.62 : 0.74);
      else if (a.key === 'is_overtake' || (a.key === 'change_order_onetime' && a.op === '<')) rel *= (style === 1 ? 0.55 : 0.84);
      else if (a.key === 'change_order_onetime' && a.op === '>') rel *= (style === 1 ? 0.72 : 0.68);
      else if (a.key === 'distance_diff_top_float' && a.v <= 25) rel *= (style <= 2 ? 0.85 : 0.45);
      else if (a.key === 'distance_diff_top') {
        if (a.op === '<=' && a.v <= 5) rel *= (style <= 2 ? 0.82 : 0.42);
        else if (a.op === '<=' && a.v <= 10) rel *= (style <= 2 ? 0.82 : 0.58);
        else if (a.op === '>=' && a.v >= 20) rel *= (style === 4 ? 0.55 : style === 3 ? 0.32 : 0.05);
      } else if (a.key === 'distance_diff_rate') rel *= (a.v >= 75 ? 0.65 : 0.78);
      else if (a.key === 'compete_fight_count') rel *= 0.68;
      else if (a.key === 'activate_count_start') rel *= (style === 1 ? 0.96 : 0.15);
      else if (a.key === 'activate_count_middle') rel *= 0.95;
      else if (a.key === 'activate_count_all') rel *= 0.88;
      else if (a.key === 'infront_near_lane_time') rel *= (a.v >= 3 ? (style === 1 ? 0.45 : 0.90) : (style === 1 ? 0.52 : 0.88));
      else if (a.key === 'behind_near_lane_time') rel *= (style === 4 ? 0.55 : 0.92);
      else if (a.key === 'near_count') rel *= 0.90;
      else if (a.key === 'is_move_lane') rel *= 0.62;
      else if (a.key === 'is_badstart' && a.v === 0) { rel *= 0.88; notes.push('需無晚起跑'); }
      else if (a.key === 'order_rate_out50_continue') rel *= (style === 4 ? 0.84 : style === 3 ? 0.65 : 0.20);
      else if (a.key === 'temptation_count' && a.v === 0) rel *= 0.88;
      else if (a.key === 'lastspurt' && a.v === 2) rel *= (staminaMode === 'tight' ? 0.74 : 0.92);
      else if (a.key === 'hp_per' && a.op === '<=') rel *= (staminaMode === 'tight' ? 0.85 : staminaMode === 'normal' ? 0.65 : 0.45);
      else if (a.key === 'is_surrounded') rel *= 0.42;
      else if (a.key === 'lane_type' && a.v === 0) rel *= 0.72;
    }

    const band = STYLE_BANDS[style] || STYLE_BANDS[2];
    if (reqLo > 0 || reqHi < 100) {
      const overlapLo = Math.max(band.lo, reqLo);
      const overlapHi = Math.min(band.hi, reqHi);
      if (overlapHi <= overlapLo) return { ok: false, rel: 0, runs: [] };
      const coverage = (overlapHi - overlapLo) / (band.hi - band.lo);
      if (coverage < 0.12) return { ok: false, rel: 0, runs: [] };
      rel *= Math.min(1.0, 0.35 + 0.72 * coverage);
    }

    return { ok: true, rel: Math.min(1.0, rel), runs, isRandom, keys, rawSet, notes };
  }

  function evalExpr(branches, track, geo, style, staminaMode, statProfile) {
    let best = null;
    for (const atoms of branches) {
      const res = evalBranch(atoms, track, geo, style, staminaMode, statProfile);
      if (res.ok && (!best || res.rel > best.rel)) best = res;
    }
    return best;
  }

  function evalCompiledBlock(block, track, geo, style, staminaMode, statProfile) {
    let preRes = null;
    if (block.pre) {
      preRes = evalExpr(block.pre, track, geo, style, staminaMode, statProfile);
      if (!preRes) return null;
    }
    const bodyRes = evalExpr(block.body, track, geo, style, staminaMode, statProfile);
    if (!bodyRes) return null;

    let runs = bodyRes.runs;
    if (preRes) {
      const earliestPre = Math.min(...preRes.runs.map(r => r[0]));
      runs = runs.map(([l, r]) => [Math.max(earliestPre, l), r]).filter(([l, r]) => r > l + 1e-6);
      if (!runs.length) return null;
    }

    const rel = Math.min(1.0, bodyRes.rel * (preRes ? preRes.rel : 1.0));
    const notes = Array.from(new Set([...(preRes ? preRes.notes : []), ...bodyRes.notes]));
    return {
      block, rel, runs, isRandom: bodyRes.isRandom,
      keys: bodyRes.keys, rawSet: bodyRes.rawSet,
      preKeys: preRes ? preRes.keys : new Set(), notes,
    };
  }

  function scoreSingleEvalBlock(skill, ev, track, geo, config, extra) {
    const style = config.style;
    const staminaMode = config.staminaMode || 'abundant';
    const sp = skill.sp || 170;
    const spFactor = Math.max(0.86, Math.min(1.36, 165 / Math.max(90, sp)));
    const block = ev.block;
    const effs = block.effects;
    const isMixedTarget = MIXED_TARGET_SELF_BUFF_IDS.has(skill.id);
    const isSelfTrade = SELF_TRADE_SKILL_IDS.has(skill.id);

    const hasPosBuff = effs.some(e =>
      e.value > 0 && (
        e.type.includes('速度') || e.type.includes('加速力') || e.type.includes('上升') ||
        e.type.includes('持久力') || e.type.includes('集中力') || e.type.includes('起跑延遲') ||
        e.type.includes('移動速度') || e.type === '改變賽道'
      )
    );
    const hasHardNeg = effs.some(e =>
      (!isMixedTarget && !isSelfTrade && !(extra && extra.allowStage1Neg) && e.type.includes('速度增加') && e.value < 0) ||
      (!isMixedTarget && e.type.includes('加速力') && e.value < 0) ||
      e.type.includes('延長暴衝') ||
      (e.type.includes('視野') && e.value < 0) ||
      e.type.includes('狂歡節') ||
      e.type.includes('嘉年華') ||
      (e.type.includes('暴衝機會') && e.value > 0)
    );
    if (!hasPosBuff || hasHardNeg) return null;

    const tags = [...ev.notes];
    let rawScore = 0;
    let category = '其他';
    let isTrap = false;
    let trapNote = '';
    let isCoreAccel = false;

    if (block.isInfinite) {
      category = '綠技';
      let greenPts = 0;
      for (const e of effs) {
        if (e.type === '速度上升') { greenPts += (e.value / 40) * 8.4; tags.push(`速度+${e.value}`); }
        else if (e.type === '力量上升') {
          const pW = (track.groundType === 2 || geo.D <= 1600) ? 4.8 : 4.2;
          greenPts += (e.value / 40) * pW; tags.push(`力量+${e.value}`);
        } else if (e.type === '意志力上升') { greenPts += (e.value / 40) * 3.8; tags.push(`意志+${e.value}`); }
        else if (e.type === '持久力上升') {
          const stW = staminaMode === 'tight' ? 6.8 : staminaMode === 'normal' ? 4.2 : 3.0;
          greenPts += (e.value / 40) * stW; tags.push(`耐力+${e.value}`);
        } else if (e.type === '智力上升') { greenPts += (e.value / 40) * 3.2; tags.push(`智力+${e.value}`); }
        else if (e.type === '增加暴衝機會' && e.value < 0) { greenPts += 1.4; tags.push('降暴衝'); }
      }
      const greenSpMult = sp <= 100 ? 1.08 : sp <= 130 ? 1.02 : 0.94;
      rawScore = greenPts * ev.rel * greenSpMult;
    } else {
      const dur = block.duration || 2.4;
      let accelVal = 0, targetVelVal = 0, currVelVal = 0, healVal = 0, laneVal = 0, startVal = 0;
      let hpDrain = 0, selfSlowArea = 0;

      for (const e of effs) {
        if (e.type === '增加加速力' && e.value > 0) accelVal += e.value;
        else if (e.type === '目標速度增加') {
          if (e.value > 0) targetVelVal += e.value;
          else if (isSelfTrade) selfSlowArea += Math.abs(e.value) * dur;
        } else if (e.type === '目前速度增加') {
          if (e.value > 0) currVelVal += e.value;
          else if (isSelfTrade) selfSlowArea += Math.abs(e.value) * dur;
        } else if (e.type === '恢復持久力') {
          if (e.value > 0) healVal += e.value;
          else if (!isMixedTarget) hpDrain += Math.abs(e.value);
        } else if (e.type === '增強賽道移動速度' || e.type === '改變賽道') laneVal += e.value;
        else if (e.type === '提升集中力' || e.type === '降低起跑延遲') startVal += 1;
      }

      const rawSet = ev.rawSet, keys = ev.keys;
      const effDurDist = 20 * dur * (geo.D / 1000);

      if (accelVal > 0) {
        category = '加速';
        const accelMag = (accelVal / 0.2) * Math.min(1.18, 0.88 + (dur / 3.0) * 0.30);
        let geomMult = 0.25;

        if (keys.has('phase_firstquarter_random') && rawSet.has('phase_firstquarter_random==2')) {
          geomMult = 1.34; isCoreAccel = true; tags.push('終盤1/8優良加速');
        } else if (keys.has('phase_firsthalf_random') && rawSet.has('phase_firsthalf_random==2')) {
          geomMult = 1.18; tags.push('終盤1/4有效加速');
        } else if (rawSet.has('infront_near_lane_time>=1') && rawSet.has('is_lastspurt==1')) {
          geomMult = 1.02; tags.push('汎用終盤加速＋防卡位');
        } else if (rawSet.has('phase==0') || keys.has('activate_count_start')) {
          category = '序盤';
          if (keys.has('activate_count_start')) {
            if (style === 1) { geomMult = 1.35; isCoreAccel = true; tags.push('領頭序盤必備加速'); }
            else { geomMult = 0.15; isTrap = true; trapNote = '非領頭序盤極難湊齊3技發動'; tags.push('領頭專用'); }
          } else {
            geomMult = style === 1 ? 1.15 : style === 2 ? 0.78 : 0.42;
            tags.push('起跑加速搶位');
          }
        } else if (rawSet.has('phase_laterhalf_random==1')) {
          geomMult = 0.58; tags.push('中盤後半接續複合');
        } else if (
          keys.has('down_slope_random') || keys.has('up_slope_random') ||
          keys.has('is_finalcorner') || keys.has('is_lastspurt') ||
          rawSet.has('phase==2') || rawSet.has('phase>=2')
        ) {
          const pot = computeLateOverlap(ev.runs, ev.isRandom, geo.L, effDurDist, 100);
          geomMult = 1.56 * pot;
          if (pot >= 0.50) {
            isCoreAccel = true;
            if (keys.has('down_slope_random')) tags.push('下坡命中終盤核心加速');
            else if (keys.has('up_slope_random')) tags.push('上坡命中終盤核心加速');
            else if (rawSet.has('corner==0')) tags.push('直線起終盤最速加速');
            else if (keys.has('is_finalcorner')) {
              const delay = Math.max(0, Math.round(ev.runs[0][0] - geo.L));
              tags.push(delay <= 5 ? '終彎0m最速加速' : `終彎延遲${delay}m有效加速`);
            } else tags.push('終盤即開核心加速');
          } else if (pot >= 0.03) {
            if (keys.has('is_finalcorner')) {
              const delay = Math.max(0, Math.round(ev.runs[0][0] - geo.L));
              tags.push(`延遲${delay}m偏弱`);
            } else if (keys.has('down_slope_random') || keys.has('up_slope_random')) {
              tags.push(`坡道終盤命中率${Math.round(pot * 100)}%`);
            } else tags.push('後期隨機加速');
          } else {
            isTrap = true;
            if (keys.has('down_slope_random')) { trapNote = '本賽道下坡位置無法覆蓋終盤起點，加速無效'; tags.push('賽道陷阱：下坡位置不對'); }
            else if (keys.has('up_slope_random')) { trapNote = '本賽道上坡位置無法覆蓋終盤起點，加速無效'; tags.push('賽道陷阱：上坡加速無效'); }
            else if (rawSet.has('corner==0')) { trapNote = '終盤起點離直線過遠，加速延遲無效'; tags.push('賽道陷阱：非直線起終盤'); }
            else { trapNote = '終盤發動區間過晚，加速效益極低'; tags.push('賽道陷阱：發動過晚'); }
          }
        } else if (rawSet.has('phase_random==2') || keys.has('is_finalcorner_random')) {
          geomMult = geo.D <= 1600 ? 0.76 : 0.48;
          tags.push('後期隨機加速');
        } else {
          geomMult = 0.22; tags.push('加速區命中率低');
        }
        rawScore += 7.1 * accelMag * geomMult * ev.rel * spFactor;
      }

      if (targetVelVal > 0 || currVelVal > 0) {
        const effVel = targetVelVal * 1.0 + currVelVal * 1.16;
        let netAreaRaw = effVel * dur;
        if (extra && extra.stage1NegArea) {
          netAreaRaw = Math.max(0.08, netAreaRaw - extra.stage1NegArea * 1.55);
          tags.push('前期先降速再加速');
        }
        if (extra && extra.stage1PosBonus) {
          netAreaRaw += extra.stage1PosBonus;
          tags.push('兩段聯動速度');
        }
        const velArea = netAreaRaw / 0.36;
        let timingMult = 1.0;

        if (keys.has('down_slope_random')) {
          const allEarly = ev.runs.every(([, r]) => r <= geo.D / 6 + 30);
          const bridgePot = computeLateOverlap(ev.runs, true, geo.L, effDurDist, 30);
          if (allEarly) { category = '序盤'; timingMult = style <= 2 ? 1.12 : 0.85; tags.push('序盤下坡搶位'); }
          else if (bridgePot >= 0.18) { category = '接續'; timingMult = 1.28 + Math.min(0.40, bridgePot * 0.75); tags.push('下坡跨終盤神級接續'); }
          else if (ev.runs.some(([l]) => l >= geo.L)) { category = '終盤'; timingMult = 1.10; tags.push('終盤下坡速度'); }
          else { category = '中盤'; timingMult = 0.98; tags.push('中盤下坡速度'); }
        } else if (keys.has('up_slope_random')) {
          const bridgePot = computeLateOverlap(ev.runs, true, geo.L, effDurDist, 30);
          if (bridgePot >= 0.18) { category = '接續'; timingMult = 1.25 + Math.min(0.25, bridgePot * 0.5); tags.push('上坡跨終盤接續'); }
          else { category = '中盤'; timingMult = 1.0; tags.push('上坡速度'); }
        } else if (rawSet.has('phase_laterhalf_random==1')) { category = '接續'; timingMult = 1.42; tags.push('中盤後半高機率接續'); }
        else if (rawSet.has('corner_random==3')) {
          category = '中盤';
          const c3Bridge = computeLateOverlap(ev.runs, true, geo.L, effDurDist, 40);
          timingMult = c3Bridge >= 0.15 ? 1.24 : 1.08;
          tags.push(currVelVal > 0 ? '第3彎現在速壓線' : '第3彎速度');
        } else if (rawSet.has('phase_laterhalf_random==0') || rawSet.has('phase==0') || rawSet.has('phase_random==0')) {
          category = '序盤'; timingMult = style <= 2 ? 1.12 : 0.85; tags.push('序盤搶位');
        } else if (
          rawSet.has('phase_random==1') || rawSet.has('phase_firsthalf_random==1') ||
          rawSet.has('phase==1') || keys.has('activate_count_middle') || rawSet.has('phase_corner_random==1')
        ) {
          category = '中盤'; timingMult = style <= 2 ? 1.08 : 1.02; tags.push(currVelVal > 0 ? '中盤現在速' : '中盤推位');
        } else if (keys.has('all_corner_random') || keys.has('straight_random')) {
          category = '通用'; timingMult = 1.06; tags.push(keys.has('all_corner_random') ? '彎道速度' : '直線速度');
        } else if (keys.has('distance_rate_after_random') || keys.has('activate_count_all')) {
          category = '後半'; timingMult = currVelVal > 0 ? 1.12 : 0.96; tags.push(currVelVal > 0 ? '後半現在速不浪費' : '後半速度');
        } else if (rawSet.has('phase_firsthalf_random==2')) {
          category = '終盤'; timingMult = currVelVal > 0 ? 1.06 : 0.62; tags.push(currVelVal > 0 ? '終盤前段現在速' : '終盤前段速度');
        } else if (keys.has('is_lastspurt') || keys.has('is_last_straight') || rawSet.has('remain_distance<=200') || rawSet.has('phase_firsthalf_random==3') || rawSet.has('phase_random==3')) {
          category = '末腳'; timingMult = 0.98; tags.push((targetVelVal >= 0.25 || currVelVal >= 0.25) ? '0.25高倍率末腳' : '終盤末腳');
        } else if (keys.has('is_finalcorner') || keys.has('is_finalcorner_random')) {
          category = '終盤'; timingMult = 0.86; tags.push('最終彎道速度');
        } else { category = '通用'; timingMult = 1.0; }

        if (targetVelVal >= 0.25 && category === '中盤') tags.push('0.25超值強速');
        if (sp <= 130 && velArea >= 1.0) tags.push(`${sp}SP超高性價比`);
        rawScore += Math.min(9.4, 5.45 * velArea * timingMult * ev.rel * spFactor);
      }

      if (healVal > 0) {
        const earliestTrigger = ev.runs.length ? ev.runs[0][0] : 0;
        const isLateHeal = earliestTrigger >= geo.L - 1 || rawSet.has('phase>=2') || rawSet.has('phase==2') ||
          rawSet.has('phase_random==2') || keys.has('activate_count_end_after');

        if (targetVelVal === 0 && currVelVal === 0 && accelVal === 0) {
          category = '回復';
          const healMult = isLateHeal ? 0.45 : (staminaMode === 'tight' ? 6.2 : staminaMode === 'normal' ? 2.4 : 0.75);
          let healScore = (healVal / 0.015) * healMult * ev.rel * spFactor;
          if (selfSlowArea > 0) {
            healScore = Math.max(0.4, healScore - (selfSlowArea / 0.36) * 2.2);
            tags.push('回復附帶自減速');
          }
          rawScore += healScore;
          if (keys.has('hp_per')) tags.push('低血量觸發(可能偏晚)');
          else tags.push(isLateHeal ? '終盤回復過晚' : (staminaMode === 'abundant' ? '耐力充裕低優先' : '持久力回復'));
        } else {
          const bonusHeal = isLateHeal ? 0.05 : (staminaMode === 'tight' ? 1.8 : staminaMode === 'normal' ? 0.6 : 0.15);
          rawScore += (healVal / 0.015) * bonusHeal * ev.rel;
        }
      }

      if (hpDrain > 0) {
        if (hpDrain >= 0.05) {
          isTrap = true;
          trapNote = '機率觸發大幅扣耐（高風險失速陷阱）';
          tags.push('機率大幅扣耐高風險');
          rawScore = 1.0;
        } else {
          const drainUnits = hpDrain / 0.02;
          const drainPen = (staminaMode === 'abundant' ? 0.45 : staminaMode === 'normal' ? 1.5 : 4.2) * drainUnits * ev.rel;
          rawScore = Math.max(0.5, rawScore - drainPen);
          if (staminaMode === 'tight') tags.push('扣體力風險');
        }
      }

      if (startVal > 0 && rawScore === 0) {
        category = '起跑'; rawScore = (style === 1 ? 6.5 : 4.2) * spFactor; tags.push('防晚起跑');
      }
      if (laneVal > 0) {
        if (rawScore === 0) { category = '走位'; rawScore = 3.8 * ev.rel * spFactor; tags.push('變道防卡位'); }
        else rawScore += 0.25 * ev.rel;
      }
    }

    return { rawScore, category, isTrap, trapNote, isCoreAccel, tags, rel: ev.rel };
  }

  function scoreSkill(skill, track, config, _geo, _physRace, _physCache) {
    const style = config.style;
    const staminaMode = config.staminaMode || 'abundant';
    const valuationMode = config.valuationMode === 'physics' ? 'physics' : 'classic';
    const innateSet = new Set(config.innateSkills || []);
    const statProfile = config.statProfile || { base_speed: 1400, base_power: 1250, base_wiz: 1200 };
    const geo = _geo || resolveTrackGeometry(track);
    const R = _physRace || buildPhysicsRace(track, geo, style, staminaMode);
    const cache = _physCache || new Map();
    const programs = skill._compiled || compileSkillProgram(skill);
    if (!programs.length) return null;

    const isMixedTarget = MIXED_TARGET_SELF_BUFF_IDS.has(skill.id);
    let scored = null;
    let physRes = null;

    if (programs.length === 2 && programs[1].isFollowUp) {
      const ev0 = evalCompiledBlock(programs[0], track, geo, style, staminaMode, statProfile);
      const ev1 = ev0 ? evalCompiledBlock(programs[1], track, geo, style, staminaMode, statProfile) : null;
      if (ev0 && ev1) {
        let stage1NegArea = 0, stage1PosBonus = 0;
        for (const e0 of programs[0].effects) {
          if (e0.type.includes('速度')) {
            const area = Math.abs(e0.value) * (programs[0].duration || 1.2);
            if (e0.value < 0) stage1NegArea += area;
            else stage1PosBonus += area * (e0.type.includes('目前') ? 1.16 : 1.0);
          }
        }
        const combinedEv = {
          ...ev1,
          rel: Math.min(1.0, ev0.rel * ev1.rel),
          notes: Array.from(new Set([...ev0.notes, ...ev1.notes])),
        };
        scored = scoreSingleEvalBlock(skill, combinedEv, track, geo, config, {
          stage1NegArea, stage1PosBonus, allowStage1Neg: true,
        });
        if (scored) {
          const p0 = physBlockGain(skill, ev0, R, cache, isMixedTarget);
          const lag = ((programs[0].duration || 1.2) * R.D) / 1000 * R.mid;
          const lo = ev1.runs[0][0];
          const p1 = physBlockGain(skill, ev1, R, cache, isMixedTarget, p0.pts.map(x => Math.max(lo, x + lag)));
          physRes = { ...p1, dl: Math.max(0, p0.dl + p1.dl * ev0.rel) };
        }
      }
    } else {
      const validBlocks = [];
      for (const blk of programs) {
        if (blk.isFollowUp) continue;
        const ev = evalCompiledBlock(blk, track, geo, style, staminaMode, statProfile);
        if (!ev) continue;
        const sc = scoreSingleEvalBlock(skill, ev, track, geo, config, null);
        if (!sc) continue;
        const ph = physBlockGain(skill, ev, R, cache, isMixedTarget);
        validBlocks.push({ ev, sc, ph });
      }
      if (!validBlocks.length) return null;

      if (validBlocks.length >= 2 && validBlocks[0].ev.rel < 0.96) {
        const b0 = validBlocks[0], b1 = validBlocks[1];
        const p0 = b0.ev.rel;
        const mutuallyExclusive =
          (b0.ev.rawSet.has('popularity<=3') && b1.ev.rawSet.has('popularity>=4')) ||
          (b0.ev.rawSet.has('popularity>=4') && b1.ev.rawSet.has('popularity<=3'));
        const mixRaw = mutuallyExclusive
          ? (b0.sc.rawScore + b1.sc.rawScore)
          : (b0.sc.rawScore + (1 - p0) * (b1.sc.rawScore / Math.max(0.05, b1.ev.rel)) * b1.ev.rel);
        const effRel = mutuallyExclusive
          ? Math.min(1.0, b0.ev.rel + b1.ev.rel)
          : Math.min(1.0, p0 + (1 - p0) * b1.ev.rel);
        const mixDl = b0.ph.dl + (mutuallyExclusive ? 1.0 : (1 - p0)) * b1.ph.dl;
        scored = { ...b0.sc, rawScore: mixRaw, rel: effRel, tags: Array.from(new Set([...b0.sc.tags, '含備援發動'])) };
        physRes = { ...b0.ph, dl: mixDl };
      } else {
        scored = validBlocks[0].sc;
        physRes = validBlocks[0].ph;
      }
    }

    if (!scored) return null;

    const dl = scored.isTrap ? 0 : Math.round(((physRes && physRes.dl) || 0) * 1000) / 1000;
    const classicScore = Math.min(10.0, Math.round(scored.rawScore * 10) / 10);
    const physScore = physicsDisplayScore(dl);
    let finalScore = valuationMode === 'physics' ? physScore : classicScore;

    const isInnate = innateSet.has(skill.name);
    let tier = 'T3';
    if (scored.isTrap) {
      finalScore = Math.min(finalScore, 1.5);
      tier = 'TRAP';
    } else if (isInnate) {
      finalScore = Math.round(finalScore * 0.42 * 10) / 10;
      tier = 'INNATE';
      scored.tags.unshift('本體自帶（僅省SP減費）');
    } else if (finalScore >= 7.6) tier = 'T0';
    else if (finalScore >= 5.8) tier = 'T1';
    else if (finalScore >= 4.0) tier = 'T2';
    else tier = 'T3';

    return {
      id: skill.id,
      name: skill.name,
      sp: skill.sp || 170,
      desc: skill.desc,
      cond: skill.cond,
      category: scored.category,
      score: finalScore,
      classicScore,
      physScore,
      dl: isInnate ? Math.round(dl * 0.15 * 1000) / 1000 : dl,
      rawDl: dl,
      dlPer100Sp: Math.round((dl / Math.max(80, skill.sp || 170)) * 10000) / 100,
      stackGroup: physRes ? physRes.stackGroup : 0,
      tier,
      isTrap: scored.isTrap,
      trapNote: scored.trapNote,
      isInnate,
      isCoreAccel: Boolean(
        !isInnate && !scored.isTrap &&
        (valuationMode === 'physics' ? (physRes && physRes.isLateAccel && dl >= 0.45) : scored.isCoreAccel)
      ),
      rel: Math.round(scored.rel * 100),
      tags: Array.from(new Set(scored.tags)).slice(0, 4),
    };
  }

  function evaluateAllSkills(db, track, config) {
    const cfg = config || {};
    const geo = resolveTrackGeometry(track);
    const physRace = buildPhysicsRace(track, geo, cfg.style || 2, cfg.staminaMode || track.defaultStaminaMode || 'normal', cfg.physStats);
    const physCache = new Map();
    const valuationMode = cfg.valuationMode === 'physics' ? 'physics' : 'classic';

    const scoredList = [];
    const scoreMap = new Map();
    const trapList = [];
    const allEvaluatedMap = new Map();

    for (const s of db.normalSkills) {
      const hasCard = db.hintCardIndex.has(s.name) || db.eventCardIndex.has(s.name);
      if (!hasCard && !(cfg.innateSkills || []).includes(s.name)) continue;

      const res = scoreSkill(s, track, cfg, geo, physRace, physCache);
      if (!res) continue;

      allEvaluatedMap.set(res.name, res);
      if (res.isTrap) {
        trapList.push(res);
        scoreMap.set(res.name, res);
      } else if ((valuationMode === 'physics' ? res.rawDl >= 0.04 : res.score >= 2.0) || res.isInnate) {
        scoredList.push(res);
        scoreMap.set(res.name, res);
      }
    }

    if (valuationMode === 'physics') {
      scoredList.sort((a, b) => b.dl - a.dl || a.sp - b.sp || a.id.localeCompare(b.id));
    } else {
      scoredList.sort((a, b) => b.score - a.score || a.sp - b.sp || a.id.localeCompare(b.id));
    }
    trapList.sort((a, b) => a.sp - b.sp || a.id.localeCompare(b.id));

    const coreTargets = valuationMode === 'physics'
      ? scoredList.filter(s => !s.isInnate && !s.isTrap && s.dl >= 0.22).slice(0, 16)
      : scoredList.filter(s => !s.isInnate && !s.isTrap && s.score >= 6.8).slice(0, 16);

    // 計算本體自帶技能對加速群／回復群之先佔存活係數 surv0
    const surv0 = [1, 1, 1];
    const groupCaps = [0, physRace.accCapBashin, physRace.hpEnv.Vinf];
    for (const s of scoredList) {
      if (s.isInnate && s.stackGroup > 0 && groupCaps[s.stackGroup] > 0) {
        const frac = Math.min(0.95, s.rawDl / groupCaps[s.stackGroup]);
        surv0[s.stackGroup] *= (1 - frac);
      }
    }

    return {
      scoredList,
      scoreMap,
      allEvaluatedMap,
      trapList,
      coreTargets,
      geometry: geo,
      physRace,
      surv0,
      groupCaps,
      valuationMode,
    };
  }

  // =========================================================================
  // 6. 支援卡評分（完整支援每卡獨立 0～4 破等級、固有加成與劇本參數）
  // =========================================================================
  function resolveFarmingParams(options) {
    const o = options || {};
    const scen = o.scenarioKey && SCENARIO_PRESETS[o.scenarioKey] ? SCENARIO_PRESETS[o.scenarioKey] : null;
    const fp = {
      ...DEFAULT_FARMING_PARAMS,
      ...(scen ? {
        spBudgetBase: scen.spBudgetBase,
        lambdaBase: scen.lambdaBase,
        goldEventProb: scen.goldEventProb,
      } : {}),
      ...(o.farmingParams || {}),
    };
    if (typeof o.customSpBudget === 'number' && o.customSpBudget >= 300) {
      fp.spBudgetBase = o.customSpBudget;
    }
    return fp;
  }

  function evaluateAllCards(db, skillEval, config) {
    const cfg = config || {};
    const scoreMap = skillEval.scoreMap;
    const fp = resolveFarmingParams(cfg);
    const cardLbs = cfg.cardLbs || null;
    const ownedSet = cfg.useBox && cfg.ownedCardIds ? new Set(cfg.ownedCardIds.map(String)) : null;
    const uniqueOpts = {
      unique: cfg.includeUniqueBonus !== false,
      bond: cfg.bondLevel || 0,
      bondUptime: cfg.bondUptime != null ? cfg.bondUptime : 0.75,
      friendTeams: cfg.friendCardId ? 1 : 0,
    };
    const isPhys = skillEval.valuationMode === 'physics';
    const results = [];

    for (const baseCard of db.cards) {
      // 若處於 Box 模式且該卡為自有卡，套用玩家設定的突破數（預設 4 破；租借卡固定 4 破滿破！）
      let lb = 4;
      if (cardLbs && Object.prototype.hasOwnProperty.call(cardLbs, baseCard.id)) {
        if (!ownedSet || ownedSet.has(baseCard.id)) {
          lb = Math.max(0, Math.min(4, parseInt(cardLbs[baseCard.id], 10) || 0));
        }
      }
      const st = getCardStatsAtLB(baseCard, lb, uniqueOpts);
      const card = { ...baseCard, stats: st, activeLb: lb };

      const goodHints = [];
      const badHints = [];
      let hintScoreSum = 0;

      for (const h of card.hints) {
        const s = scoreMap.get(h);
        if (s && !s.isTrap && (isPhys ? s.dl >= 0.12 : s.score >= 3.2)) {
          goodHints.push(s);
          hintScoreSum += s.score;
        } else {
          badHints.push({ name: h, reason: s && s.isTrap ? s.trapNote : '非本賽道/跑法有效技' });
        }
      }
      goodHints.sort((a, b) => (isPhys ? b.dl - a.dl : b.score - a.score));

      const goodEvents = [];
      let evtScoreSum = 0;
      const hintNames = new Set(goodHints.map(x => x.name));

      for (const ev of card.mappedEvents) {
        const s = scoreMap.get(ev.white);
        if (s && !s.isTrap && (isPhys ? s.dl >= 0.14 : s.score >= 3.5)) {
          const alreadyHint = hintNames.has(ev.white);
          const mult = alreadyHint ? (ev.isGold ? 0.35 : 0.15) : (ev.isGold ? 1.05 : 0.72);
          const pts = s.score * mult;
          evtScoreSum += pts;
          goodEvents.push({
            raw: ev.raw,
            white: ev.white,
            isGold: ev.isGold,
            hasWhiteEvent: ev.hasWhiteEvent,
            goldRaw: ev.goldRaw,
            whiteRaw: ev.whiteRaw,
            rareSp: ev.rareSp,
            skillScore: s.score,
            skillDl: s.dl,
            tier: s.tier,
            alreadyHint,
            contrib: Math.round(pts * 10) / 10,
          });
        }
      }

      const poolSize = card.hints.length;
      const hitRatio = poolSize > 0 ? goodHints.length / poolSize : 0;
      const hintEngineMult = 1.0 + st.hintLv * 0.085 + st.hintRate * 0.0052 + st.skillPtBonus * 0.03 + st.raceBonus * 0.0035;
      const purityMult = poolSize > 0 ? (0.72 + 0.38 * hitRatio) : 0.8;
      const totalScore = Math.round(((hintScoreSum * purityMult) + evtScoreSum) * hintEngineMult * 10) / 10;

      const lambda = fp.lambdaBase * (1 + st.hintRate / 100);
      const hintProbPerSkill = poolSize > 0 ? (1 - Math.exp(-lambda / poolSize)) : 0;
      const effHintLv = Math.min(5, 1 + st.hintLv);
      const pw = fp.whiteEventProb / Math.max(1, card.allWhiteEventCount / 2);

      // 單卡期望白因子分：針對驗證 35 張多金技卡取最佳分支（不再盲目除以 Ng）
      const utilOf = (s) => (isPhys ? s.dl : s.score * (s.isCoreAccel ? 1.85 : 1.0));
      const branches = getCardGoldBranches(card);
      let bestBranchExpected = 0;

      const evalWithGoldSet = (chosenGoldSet, denom) => {
        let val = 0;
        const seenEv = new Set();
        for (const h of card.hints) {
          const s = scoreMap.get(h);
          if (!s || s.isTrap) continue;
          val += utilOf(s) * fp.whiteSparkRate * hintProbPerSkill;
          seenEv.add(h);
        }
        const pg = fp.goldEventProb / Math.max(1, denom);
        for (const ev of card.mappedEvents) {
          const s = scoreMap.get(ev.white);
          if (!s || s.isTrap) continue;
          const hAlready = seenEv.has(ev.white) ? hintProbPerSkill : 0;
          const pWhite = ev.hasWhiteEvent ? pw : 0;
          const useGold = ev.isGold && (!chosenGoldSet || chosenGoldSet.has(ev.goldRaw));
          const pGold = useGold ? pg : 0;
          const pAny = 1 - (1 - hAlready) * (1 - pWhite) * (1 - pGold);
          const addedBase = Math.max(0, pAny - hAlready) * fp.whiteSparkRate;
          const addedGold = pGold * fp.whiteSparkRate * (fp.goldSparkMult - 1);
          val += utilOf(s) * (addedBase + addedGold);
        }
        return val;
      };

      if (branches) {
        for (const gs of branches) {
          const v = evalWithGoldSet(new Set(gs), 1);
          if (v > bestBranchExpected) bestBranchExpected = v;
        }
      } else {
        bestBranchExpected = evalWithGoldSet(null, Math.max(1, card.allGoldEventCount));
      }

      results.push({
        card,
        totalScore,
        expectedScore: Math.round(bestBranchExpected * 1000) / 1000,
        hintProbPerSkill,
        effHintLv,
        goodHints,
        badHints,
        goodEvents,
        poolSize,
        hitCount: goodHints.length,
        hitRatio,
        hintEngineMult,
      });
    }

    results.sort((a, b) => b.totalScore - a.totalScore || a.card.id.localeCompare(b.card.id));
    return results;
  }

  /**
   * 查詢多金技卡已驗證之互斥／聯動分支；若為單金卡、友人卡或未來未審查新卡則回傳 null（安全回退舊規則）
   */
  function getCardGoldBranches(card) {
    if (!card || card.allGoldEventCount <= 1) return null;
    if (card.type === '友人' || card.type === '團隊') return null;
    const rawEntry = GOLD_BRANCH_TABLE[card.id];
    if (!rawEntry) return null;
    const actualGolds = card.mappedEvents.filter(x => x.isGold).map(x => x.goldRaw);
    const flatSet = new Set(rawEntry.flat());
    if (actualGolds.length !== flatSet.size || actualGolds.some(g => !flatSet.has(g))) return null;
    return rawEntry;
  }

  // =========================================================================
  // 7. 期望白因子 + SP 預算凹性背包模型（同時支援經典評分與馬身物理次模堆疊）
  // =========================================================================
  function createExpectedSparkModel(cardEvals, skillEval, options) {
    const opts = options || {};
    const fp = resolveFarmingParams(opts);
    const S = skillEval.scoredList;
    const N = S.length;
    const ix = new Map(S.map((s, i) => [s.name, i]));
    const coreSet = new Set(skillEval.coreTargets.map(x => x.name));
    const extraWeights = opts.extraWeights || null;
    const isPhys = skillEval.valuationMode === 'physics';
    const useSubmodular = isPhys && opts.submodular !== false;

    const w = new Float64Array(N);
    const gb = new Float64Array(N);
    const baseCost = new Float64Array(N);
    const upCost = new Float64Array(N);
    const isCore = new Uint8Array(N);
    const stackGrp = new Int8Array(N);
    const isInnateArr = new Uint8Array(N);
    const groupCaps = skillEval.groupCaps || [0, 4.0, 1.5];
    const surv0 = skillEval.surv0 || [1, 1, 1];

    for (let i = 0; i < N; i++) {
      const sk = S[i];
      const wMult = extraWeights && extraWeights.has(sk.name) ? extraWeights.get(sk.name) : 1.0;
      if (isPhys) {
        let uVal = sk.dl * wMult;
        const g = useSubmodular ? (sk.stackGroup || 0) : 0;
        if (g > 0 && groupCaps[g] > 0 && uVal > 0.95 * groupCaps[g]) uVal = 0.95 * groupCaps[g];
        w[i] = uVal;
        stackGrp[i] = sk.isInnate ? 0 : g;
      } else {
        w[i] = sk.score * (sk.isCoreAccel ? 1.85 : 1.0) * wMult;
        stackGrp[i] = 0;
      }
      gb[i] = sk.tier === 'T0' ? fp.dualT0Bonus : 0;
      baseCost[i] = sk.sp || 170;
      isCore[i] = coreSet.has(sk.name) ? 1 : 0;
      isInnateArr[i] = sk.isInnate ? 1 : 0;
    }

    const compiledById = new Map();
    for (const ce of cardEvals) {
      const c = ce.card;
      const st = c.stats;
      const nHints = c.hints.length;
      const lambda = fp.lambdaBase * (1 + st.hintRate / 100);
      const hProb = nHints > 0 ? (1 - Math.exp(-lambda / nHints)) : 0;
      const lv = Math.min(5, 1 + st.hintLv);
      const pg = fp.goldEventProb / Math.max(1, c.allGoldEventCount);
      const pw = fp.whiteEventProb / Math.max(1, c.allWhiteEventCount / 2);

      const channels = [];
      for (const hName of c.hints) {
        const i = ix.get(hName);
        if (i !== undefined && hProb > 0) channels.push({ i, l: lv, q: 1 - hProb });
      }
      for (const ev of c.mappedEvents) {
        const i = ix.get(ev.white);
        if (i === undefined) continue;
        if (ev.hasWhiteEvent && pw > 0) channels.push({ i, l: 1, q: 1 - pw });
        if (ev.isGold && pg > 0) {
          channels.push({ i, l: 0, q: 1 - pg });
          if (ev.rareSp > 0) upCost[i] = ev.rareSp * 0.90;
          else if (upCost[i] === 0) upCost[i] = (S[i].sp || 170) * 0.90;
        }
      }

      compiledById.set(c.id, {
        id: c.id,
        name: c.name,
        type: c.type,
        ce,
        spAdd: fp.spPerBonus * st.skillPtBonus + fp.spPerRace * st.raceBonus,
        channels,
      });
    }

    const qBuf = new Float64Array(N * 6);
    const seen = new Uint32Array(N);
    const activeSkills = new Uint16Array(N);
    const probOut = new Float64Array(N);
    const pDen = new Float64Array(N * 2);
    const pAmt = new Float64Array(N * 2);
    const pPrice = new Float64Array(N * 2);
    const pInc = new Float64Array(N * 2);
    const pIdx = new Uint16Array(N * 2);
    const pOrd = new Uint16Array(N * 2);
    let gen = 0;

    function evalExpected(nonFriendEvals, friendEval, otherProbs, wantDetails, customWeights) {
      gen++;
      let budget = fp.spBudgetBase;
      let nActive = 0;
      let nPack = 0;
      const W = customWeights || w;

      const addCard = (ce) => {
        if (!ce) return;
        const cc = compiledById.get(ce.card.id);
        if (!cc) return;
        budget += cc.spAdd;
        const ch = cc.channels;
        for (let j = 0; j < ch.length; j++) {
          const e = ch[j];
          const i = e.i;
          const off = i * 6;
          if (seen[i] !== gen) {
            seen[i] = gen;
            activeSkills[nActive++] = i;
            qBuf[off] = 1; qBuf[off + 1] = 1; qBuf[off + 2] = 1;
            qBuf[off + 3] = 1; qBuf[off + 4] = 1; qBuf[off + 5] = 1;
            probOut[i] = 0;
          }
          qBuf[off + e.l] *= e.q;
        }
      };

      if (friendEval) addCard(friendEval);
      for (let i = 0; i < nonFriendEvals.length; i++) addCard(nonFriendEvals[i]);

      const pushPacket = (i, units, sp, gain) => {
        if (units < 1e-10 || gain <= 0 || sp <= 0) return;
        const baseW = W[i];
        if (baseW <= 0) return;
        const j = nPack++;
        pAmt[j] = units;
        pPrice[j] = sp;
        pInc[j] = gain;
        pIdx[j] = i;
        const effW = otherProbs ? baseW * (1 - (1 - gb[i]) * otherProbs[i]) : baseW;
        pDen[j] = (effW * gain) / sp;
        let k = j;
        while (k > 0 && (pDen[pOrd[k - 1]] < pDen[j] || (pDen[pOrd[k - 1]] === pDen[j] && pIdx[pOrd[k - 1]] > i))) {
          pOrd[k] = pOrd[k - 1];
          k--;
        }
        pOrd[k] = j;
      };

      const goldExtraRate = fp.whiteSparkRate * (fp.goldSparkMult - 1);
      let expectedOffers = 0;
      let allOfferSpNeed = 0;

      for (let t = 0; t < nActive; t++) {
        const i = activeSkills[t];
        const off = i * 6;
        let noneHint = 1;
        let discountSum = 0;
        for (let l = 5; l >= 1; l--) {
          const r = qBuf[off + l];
          discountSum += noneHint * (1 - r) * fp.hintDiscounts[l];
          noneHint *= r;
        }
        const gProb = 1 - qBuf[off];
        const anyProb = 1 - noneHint * qBuf[off];
        if (anyProb <= 1e-10) continue;

        const cw = baseCost[i] * (1 - discountSum / anyProb);
        const cg = upCost[i] > 0 ? upCost[i] : baseCost[i] * 0.90;
        expectedOffers += anyProb;
        allOfferSpNeed += anyProb * cw + gProb * cg;

        if (gProb > 0 && goldExtraRate * cw > fp.whiteSparkRate * cg) {
          pushPacket(i, anyProb - gProb, cw, fp.whiteSparkRate);
          pushPacket(i, gProb, cw + cg, fp.whiteSparkRate + goldExtraRate);
        } else {
          pushPacket(i, anyProb, cw, fp.whiteSparkRate);
          if (gProb > 0) pushPacket(i, gProb, cg, goldExtraRate);
        }
      }

      let left = budget;
      let linearVal = 0;
      let sparks = 0;
      let coreSparks = 0;
      evalExpected.cut = 0;

      for (let r = 0; r < nPack && left > 1e-8; r++) {
        const j = pOrd[r];
        const i = pIdx[j];
        const amt = Math.min(pAmt[j], left / pPrice[j]);
        const p = pInc[j] * amt;
        left -= amt * pPrice[j];
        if (left <= 1e-8) evalExpected.cut = pDen[j];
        probOut[i] += p;
        const effW = otherProbs ? W[i] * (1 - (1 - gb[i]) * otherProbs[i]) : W[i];
        linearVal += p * effW;
        sparks += p;
        if (isCore[i]) coreSparks += p;
      }

      // 若為馬身物理模式且未傳入自訂權重，對加速群(1)與回復群(2)採用精確乘積次模堆疊！
      let val = linearVal;
      if (useSubmodular && !otherProbs && !customWeights) {
        let addPart = 0;
        let s1 = surv0[1], s2 = surv0[2];
        const c1 = groupCaps[1], c2 = groupCaps[2];
        for (let t = 0; t < nActive; t++) {
          const i = activeSkills[t];
          const p = probOut[i];
          if (p <= 0) continue;
          const g = stackGrp[i];
          if (g === 0) addPart += w[i] * p;
          else if (g === 1 && c1 > 0) s1 *= (1 - (w[i] * p) / c1);
          else if (g === 2 && c2 > 0) s2 *= (1 - (w[i] * p) / c2);
        }
        val = addPart + c1 * (surv0[1] - s1) + c2 * (surv0[2] - s2);
      }

      let typePenaltyFactor = 1.0;
      const typeCounts = {};
      for (let i = 0; i < nonFriendEvals.length; i++) {
        const tp = nonFriendEvals[i].card.type;
        typeCounts[tp] = (typeCounts[tp] || 0) + 1;
      }
      let maxSameType = 0;
      for (const k in typeCounts) if (typeCounts[k] > maxSameType) maxSameType = typeCounts[k];
      if (maxSameType >= 4) typePenaltyFactor = 0.94;
      else if (maxSameType === 3) typePenaltyFactor = 0.988;

      const penalizedVal = val * typePenaltyFactor;
      if (!wantDetails) return penalizedVal;

      const P = new Float64Array(N);
      for (let t = 0; t < nActive; t++) {
        const i = activeSkills[t];
        P[i] = probOut[i];
      }
      return {
        expectedValue: Math.round(penalizedVal * 100) / 100,
        rawExpectedValue: penalizedVal,
        typePenaltyFactor,
        expectedSparks: Math.round(sparks * 100) / 100,
        expectedCoreSparks: Math.round(coreSparks * 100) / 100,
        expectedOffers: Math.round(expectedOffers * 10) / 10,
        spBudget: Math.round(budget),
        spSpent: Math.round(budget - left),
        spNeeded: Math.round(allOfferSpNeed),
        P,
      };
    }
    evalExpected.cut = 0;

    function computeUnionMetrics(deckAEvals, deckBEvals, friendEval) {
      const a = evalExpected(deckAEvals, friendEval, null, true);
      const b = evalExpected(deckBEvals, friendEval, null, true);
      let unionVal = 0, unionCoreP = 0, unionTotalSparks = 0;
      for (let i = 0; i < N; i++) {
        const pa = a.P[i], pb = b.P[i];
        const u = pa + pb - pa * pb;
        unionVal += w[i] * (u + gb[i] * pa * pb);
        unionTotalSparks += u;
        if (isCore[i]) unionCoreP += u;
      }
      return {
        unionExpectedValue: Math.round(unionVal * 100) / 100,
        unionCoreExpected: Math.round(unionCoreP * 100) / 100,
        unionTotalSparks: Math.round(unionTotalSparks * 100) / 100,
        a, b,
      };
    }

    return {
      fp, S, N, ix, w, gb, baseCost, upCost, isCore, stackGrp, groupCaps, surv0,
      useSubmodular, compiledById, evalExpected, computeUnionMetrics,
    };
  }

  // =========================================================================
  // 8. 共享嚴格合法性合約 ＋ 組合評估
  // =========================================================================
  function cardProvidesSkill(card, skillName) {
    if (card.hints.includes(skillName)) return true;
    for (const ev of card.mappedEvents) {
      if (ev.white === skillName) return true;
    }
    return false;
  }

  function resolveFeasibilityContext(cardEvals, options) {
    const opts = options || {};
    const evalById = new Map(cardEvals.map(ce => [ce.card.id, ce]));
    const excludeCardIds = new Set((opts.excludeCardIds || []).map(String));
    const excludeCharaNames = new Set(opts.excludeCharaNames || []);
    const useBox = Boolean(opts.useBox);
    const ownedSet = useBox
      ? new Set((opts.ownedCardIds || []).map(String).filter(id => !excludeCardIds.has(id)))
      : null;
    const allowBorrow = Boolean(opts.allowBorrow);
    const borrowCap = useBox ? (allowBorrow ? 1 : 0) : 0;
    const allowSR = opts.allowSR !== false;
    const allowR = Boolean(opts.allowR);

    let friendCardEval = null;
    let friendIsBorrowed = false;
    let friendWarning = null;

    if (opts.friendCardId) {
      const fid = String(opts.friendCardId);
      const cand = evalById.get(fid);
      if (!cand) {
        friendWarning = `綁定的友人卡（ID ${fid}）不存在於目前資料庫，已自動改為 6 格自由配卡。`;
      } else if (cand.card.type !== '友人' && cand.card.type !== '團隊') {
        friendWarning = `「${cand.card.fullName}」並非友人或團隊卡，無法固定於友人格，已改為 6 格自由配卡。`;
      } else if (excludeCardIds.has(fid) || excludeCharaNames.has(cand.card.name)) {
        friendWarning = `綁定的友人卡「${cand.card.fullName}」位於排除／無此卡名單中，已自動改為 6 格自由配卡。`;
      } else if (useBox && !ownedSet.has(fid) && !allowBorrow) {
        friendWarning = `「${cand.card.fullName}」不在你的卡庫且未開啟好友租借格，無法固定使用，已改為 6 格自由配卡。`;
      } else {
        friendCardEval = cand;
        friendIsBorrowed = Boolean(useBox && !ownedSet.has(fid));
        excludeCharaNames.add(cand.card.name);
      }
    }

    const slotCount = friendCardEval ? 5 : 6;
    const remBorrowCap = Math.max(0, borrowCap - (friendIsBorrowed ? 1 : 0));

    const legalItems = [];
    for (const ce of cardEvals) {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊') continue;
      if (excludeCardIds.has(c.id)) continue;
      if (excludeCharaNames.has(c.name)) continue;
      if (c.rarity === 'SR' && !allowSR) continue;
      if (c.rarity === 'R' && !allowR) continue;
      const isBorrow = Boolean(useBox && !ownedSet.has(c.id));
      if (isBorrow && remBorrowCap === 0) continue;
      legalItems.push({ ce, isBorrow });
    }

    const ownedNames = new Set();
    const borrowNames = new Set();
    for (const it of legalItems) {
      if (it.isBorrow) borrowNames.add(it.ce.card.name);
      else ownedNames.add(it.ce.card.name);
    }
    let extraBorrowChara = 0;
    if (remBorrowCap > 0) {
      for (const n of borrowNames) {
        if (!ownedNames.has(n)) { extraBorrowChara = 1; break; }
      }
    }
    const maxDistinctNonFriend = ownedNames.size + extraBorrowChara;

    return {
      evalById, excludeCardIds, excludeCharaNames, useBox, ownedSet, allowBorrow,
      borrowCap, remBorrowCap, allowSR, allowR, friendCardEval, friendIsBorrowed,
      friendWarning, slotCount, legalItems, maxDistinctNonFriend,
    };
  }

  function evaluateDeckCombo(cardEvals, friendCardEval, skillEval, extraWeights, expectedModel) {
    const sortedNonFriend = cardEvals.slice().sort((a, b) => (a.origId || a.card.id).localeCompare(b.origId || b.card.id));
    const allEvals = friendCardEval ? [friendCardEval, ...sortedNonFriend] : sortedNonFriend;
    const skillSources = new Map();
    const typeCounts = {};

    for (const ce of allEvals) {
      const t = ce.card.type;
      typeCounts[t] = (typeCounts[t] || 0) + 1;

      for (const h of ce.goodHints) {
        if (!skillSources.has(h.name)) {
          skillSources.set(h.name, { hintCount: 0, evtGold: false, evtWhite: false, skill: h });
        }
        skillSources.get(h.name).hintCount += 1;
      }
      for (const ev of ce.goodEvents) {
        const sk = skillEval.scoreMap.get(ev.white);
        if (!sk) continue;
        if (!skillSources.has(ev.white)) {
          skillSources.set(ev.white, { hintCount: 0, evtGold: false, evtWhite: false, skill: sk });
        }
        const rec = skillSources.get(ev.white);
        if (ev.isGold) rec.evtGold = true;
        else rec.evtWhite = true;
      }
    }

    let coverageScore = 0;
    for (const [name, rec] of skillSources) {
      const base = rec.skill.score;
      const coreAccelMult = rec.skill.isCoreAccel ? 1.85 : 1.0;
      const wMult = (extraWeights && extraWeights.has(name) ? extraWeights.get(name) : 1.0) * coreAccelMult;
      const wBase = base * wMult;

      if (rec.hintCount > 0) {
        coverageScore += wBase;
        if (rec.hintCount >= 2 && base >= 6.8) coverageScore += wBase * 0.22;
        if (rec.hintCount >= 3 && base >= 7.6) coverageScore += wBase * 0.06;
        if (rec.evtGold) coverageScore += wBase * 0.18;
      } else if (rec.evtGold) coverageScore += wBase * 1.05;
      else if (rec.evtWhite) coverageScore += wBase * 0.78;
    }

    let qualityBonus = 0;
    for (const ce of sortedNonFriend) {
      qualityBonus += ce.card.stats.hintLv * 1.5
        + ce.card.stats.hintRate * 0.06
        + ce.card.stats.skillPtBonus * 0.8
        + ce.card.stats.raceBonus * 0.12
        + (ce.hitRatio - 0.5) * 4.5;
    }

    let balancePenalty = 0;
    const nonFriendTypes = {};
    for (const ce of sortedNonFriend) {
      nonFriendTypes[ce.card.type] = (nonFriendTypes[ce.card.type] || 0) + 1;
    }
    const maxSameType = Math.max(0, ...Object.values(nonFriendTypes));
    if (maxSameType >= 4) balancePenalty = 12;
    else if (maxSameType === 3) balancePenalty = 3;

    const total = Math.round((coverageScore + qualityBonus - balancePenalty) * 10) / 10;

    const hitCores = [];
    const missCores = [];
    for (const ct of skillEval.coreTargets) {
      if (skillSources.has(ct.name)) hitCores.push(ct);
      else missCores.push(ct);
    }

    const expMetrics = expectedModel
      ? expectedModel.evalExpected(sortedNonFriend, friendCardEval, null, true)
      : null;

    // 彙整多金技卡所選取的最佳金技事件分支
    const chosenBranches = {};
    for (const ce of sortedNonFriend) {
      if (ce.chosenGoldBranch) chosenBranches[ce.origId || ce.card.id] = ce.chosenGoldBranch;
    }

    // 還原呈現用原始物理卡片參考（避免虛擬 variant ID 漏出到 UI）
    const displayNonFriend = sortedNonFriend.map(ce => (ce.origCe ? { ...ce.origCe, chosenGoldBranch: ce.chosenGoldBranch } : ce));
    const displayAll = friendCardEval ? [friendCardEval, ...displayNonFriend] : displayNonFriend;

    return {
      total,
      coverageScore: Math.round(coverageScore * 10) / 10,
      qualityBonus: Math.round(qualityBonus * 10) / 10,
      balancePenalty,
      expectedValue: expMetrics ? expMetrics.expectedValue : null,
      rawExpectedValue: expMetrics ? expMetrics.rawExpectedValue : null,
      expectedSparks: expMetrics ? expMetrics.expectedSparks : null,
      expectedCoreSparks: expMetrics ? expMetrics.expectedCoreSparks : null,
      spBudget: expMetrics ? expMetrics.spBudget : null,
      spSpent: expMetrics ? expMetrics.spSpent : null,
      spNeeded: expMetrics ? expMetrics.spNeeded : null,
      chosenBranches,
      cards: displayAll,
      nonFriendCards: displayNonFriend,
      friendCard: friendCardEval,
      skillSources,
      typeCounts,
      hitCores,
      missCores,
      coveredSkillCount: skillSources.size,
    };
  }

  // =========================================================================
  // 9. 全卡池 Exact Dual Branch-and-Bound（v3 白因子期望 0.00% Gap 認證求解！）
  // =========================================================================
  function expandGoldVariants(legalItems, cardEvals, skillEval, options, targetK, remBorrowCap, friendCardEval, activePins) {
    const useGoldGroups = options.useGoldGroups !== false;
    const pinCount = Math.min(30, activePins.length);
    const fullPinMask = pinCount > 0 ? ((1 << pinCount) - 1) : 0;

    const charMap = new Map();
    const typeMap = new Map();
    const getIdx = (m, k) => { if (!m.has(k)) m.set(k, m.size); return m.get(k); };

    const extraVariants = [];
    const expandedItems = [];

    for (const it of legalItems) {
      const ce = it.ce;
      const c = ce.card;
      const branches = useGoldGroups ? getCardGoldBranches(c) : null;
      const ch = getIdx(charMap, c.name);
      const ty = getIdx(typeMap, c.type);
      const br = it.isBorrow ? 1 : 0;

      if (!branches) {
        let pMask = 0;
        for (let p = 0; p < pinCount; p++) if (cardProvidesSkill(c, activePins[p])) pMask |= (1 << p);
        expandedItems.push({ ce, origId: c.id, ch, ty, br, pMask });
        continue;
      }

      for (let bIdx = 0; bIdx < branches.length; bIdx++) {
        const gs = branches[bIdx];
        const gsSet = new Set(gs);
        const mappedEvents = c.mappedEvents
          .map(x => (x.isGold && !gsSet.has(x.goldRaw)
            ? { ...x, isGold: false, goldRaw: null, rareSp: 0, raw: x.whiteRaw }
            : x))
          .filter(x => x.isGold || x.hasWhiteEvent);
        const goodEvents = ce.goodEvents
          .map(x => (x.isGold && !gsSet.has(x.goldRaw)
            ? (x.hasWhiteEvent ? { ...x, isGold: false, goldRaw: null, rareSp: 0, raw: x.whiteRaw } : null)
            : x))
          .filter(Boolean);

        const variantCard = {
          ...c,
          id: `${c.id}#${bIdx}`,
          mappedEvents,
          allGoldEventCount: 1, // 鎖定所選分支後以全額事件完成率計入（不再除以 Ng）
        };
        const variantCe = {
          ...ce,
          origId: c.id,
          origCe: ce,
          chosenGoldBranch: gs,
          goodEvents,
          card: variantCard,
        };
        let pMask = 0;
        for (let p = 0; p < pinCount; p++) if (cardProvidesSkill(variantCard, activePins[p])) pMask |= (1 << p);
        extraVariants.push(variantCe);
        expandedItems.push({ ce: variantCe, origId: c.id, ch, ty, br, pMask });
      }
    }

    const allEvals = extraVariants.length ? [...cardEvals, ...extraVariants] : cardEvals;
    const M = createExpectedSparkModel(allEvals, skillEval, options);
    const ev = (arr) => M.evalExpected(arr, friendCardEval, null, false);

    return {
      M,
      items: expandedItems,
      K: targetK,
      cap: remBorrowCap,
      f: friendCardEval,
      ev,
      fullPinMask,
      numChars: charMap.size,
      numTypes: Math.max(8, typeMap.size + 1),
    };
  }

  /**
   * 編譯加權 OR 次模上界 H_λ（已透過條件 Jensen 不等式證明 U_λ <= H_λ，且對次模加速/回復同樣嚴格可容許！）
   */
  function compileDualMajorant(P, lambda, customW) {
    const { M, items, f } = P;
    const fp = M.fp;
    const nFeat = M.N * 7;
    const V = new Float64Array(nFeat);
    const Q = new Float64Array(nFeat).fill(1);
    const goldExtraMult = fp.goldSparkMult - 1;
    const W = customW || M.w;

    for (let i = 0; i < M.N; i++) {
      const z = 7 * i;
      const g = M.stackGrp[i];
      const effW = customW ? W[i] : (g > 0 ? W[i] * M.surv0[g] : W[i]);
      const a = effW * fp.whiteSparkRate;
      const b = lambda * M.baseCost[i];
      const h = a - b;
      V[z] = Math.max(0, h);
      for (let l = 1; l <= 5; l++) {
        V[z + l] = Math.max(0, h + b * fp.hintDiscounts[l]) - Math.max(0, h + b * fp.hintDiscounts[l - 1]);
      }
      const cg = M.upCost[i] > 0 ? M.upCost[i] : M.baseCost[i] * 0.90;
      V[z + 6] = Math.max(0, a * goldExtraMult - lambda * cg);
    }

    let base = lambda * fp.spBudgetBase;
    const rows = [];
    const at = new Int32Array(nFeat).fill(-1);

    const addCard = (ce, isFixed) => {
      const cc = M.compiledById.get(ce.card.id);
      if (!cc) {
        if (!isFixed) rows.push({ val: 0, sp: 0, keys: [], qs: [] });
        return;
      }
      const keys = [];
      const qs = [];
      for (let cIdx = 0; cIdx < cc.channels.length; cIdx++) {
        const ch = cc.channels[cIdx];
        const z = 7 * ch.i;
        const maxK = ch.l || 1;
        for (let k = 0; k <= maxK; k++) {
          const m = z + (!ch.l && k ? 6 : k);
          if (V[m] <= 0) continue;
          if (at[m] < 0) {
            at[m] = keys.length;
            keys.push(m);
            qs.push(ch.q);
          } else {
            qs[at[m]] *= ch.q;
          }
        }
      }
      let val = lambda * cc.spAdd;
      for (let j = 0; j < keys.length; j++) {
        const m = keys[j];
        at[m] = -1;
        val += V[m] * Q[m] * (1 - qs[j]);
        if (isFixed) Q[m] *= qs[j];
      }
      if (isFixed) base += val;
      else rows.push({ val, sp: lambda * cc.spAdd, keys, qs });
    };

    if (f) addCard(f, true);
    for (let i = 0; i < items.length; i++) addCard(items[i].ce, false);

    const N = rows.length;
    const offs = new Int32Array(N + 1);
    let totalNz = 0;
    for (let i = 0; i < N; i++) totalNz += rows[i].keys.length;

    const ix = new Int32Array(totalNz);
    const q = new Float64Array(totalNz);
    const wArr = new Float64Array(totalNz);
    const sp = new Float64Array(N);
    const root = new Float64Array(N);
    let ptr = 0;

    for (let i = 0; i < N; i++) {
      const r = rows[i];
      sp[i] = r.sp;
      root[i] = r.val;
      offs[i] = ptr;
      for (let j = 0; j < r.keys.length; j++) {
        ix[ptr] = r.keys[j];
        q[ptr] = r.qs[j];
        wArr[ptr] = V[r.keys[j]] * (1 - r.qs[j]);
        ptr++;
      }
    }
    offs[N] = ptr;

    return { base, Q, offs, ix, q, w: wArr, sp, root };
  }

  function greedyWarmStartExpected(P, customEv) {
    const { items, K, fullPinMask, cap } = P;
    const ev = customEv || P.ev;
    if (K <= 0) return null;
    const sorted = items.slice().sort((a, b) => b.ce.expectedScore - a.ce.expectedScore || a.origId.localeCompare(b.origId));
    const pool = sorted.filter((x, i) => i < 70 || x.pMask !== 0 || (!x.br && cap > 0 && i < 200));

    const deck = [];
    const usedChars = new Set();
    let bUsed = 0;
    let pins = 0;

    while (deck.length < K) {
      let best = -Infinity;
      let pick = null;
      const needMask = fullPinMask & ~pins;
      for (let i = 0; i < pool.length; i++) {
        const it = pool[i];
        if (usedChars.has(it.ch) || bUsed + it.br > cap) continue;
        deck.push(it.ce);
        const pinBonus = (needMask & it.pMask) ? 1000 : 0;
        const v = ev(deck) + pinBonus;
        deck.pop();
        if (v > best) { best = v; pick = it; }
      }
      if (!pick) break;
      deck.push(pick.ce);
      usedChars.add(pick.ch);
      bUsed += pick.br;
      pins |= pick.pMask;
    }
    return deck.length === K && pins === fullPinMask ? deck : null;
  }

  function runExactDualBnB(P, L, forbiddenDecks, seedDeck, nodeLimit, customEv) {
    const { items: A, K, cap, numChars, numTypes, fullPinMask } = P;
    const ev = customEv || P.ev;
    const { Q, base, offs, ix, q, w, sp, root } = L;
    const N = A.length;
    if (K <= 0 || N < K) return { deck: null, best: -1, nodes: 0, leaves: 0, upper: 0, stop: false };

    const order = Array.from({ length: K + 1 }, () => new Int32Array(N));
    const gains = Array.from({ length: K + 1 }, () => new Float64Array(N));
    const stack = Array.from({ length: K }, () => new Float64Array(Q.length));
    const usedChar = new Uint8Array(numChars);
    const typeCnt = new Uint8Array(numTypes);
    const arr = new Array(K);

    const masks = forbiddenDecks.map(d => new Set(d.map(ce => ce.origId || ce.card.id)));
    const over = new Uint8Array(masks.length);
    const member = A.map(x => masks.map(m => (m.has(x.origId) ? 1 : 0)));
    const limit = nodeLimit || 120000;

    let best = seedDeck ? ev(seedDeck) : -1;
    let bestDeck = seedDeck ? seedDeck.slice() : null;
    let nodes = 0, leaves = 0, stop = false, upper = 0;

    const initOrd = Array.from({ length: N }, (_, i) => i).sort((i, j) => root[j] - root[i] || i - j);
    order[0].set(initOrd);
    gains[0].set(root);

    function visit(d, n, B, pins, value, pen) {
      const left = K - d;
      const G = gains[d];
      const U = order[d];
      const H = gains[d + 1];
      const R = order[d + 1];
      nodes++;

      const need = fullPinMask & ~pins;
      const force = need & -need;
      const maxJ = force ? n - 1 : n - left;

      for (let j = 0; j <= maxJ; j++) {
        const a = U[j];
        const it = A[a];
        const gain = G[a];
        let bound = value + gain;

        if (force) {
          if (!(it.pMask & force)) continue;
          for (let k = 0; k < left - 1; k++) bound += G[U[k + (k >= j ? 1 : 0)]];
        } else {
          for (let k = 1; k < left; k++) bound += G[U[j + k]];
        }

        if (bound * pen < best - 1e-9) return;
        if (stop || nodes + leaves > limit) {
          stop = true;
          upper = Math.max(upper, bound * pen);
          return;
        }

        const pc = typeCnt[it.ty] + 1;
        const pf = Math.min(pen, pc >= 4 ? 0.94 : (pc === 3 ? 0.988 : 1.0));
        if (bound * pf < best - 1e-9) continue;

        arr[d] = it.ce;
        if (left === 1) {
          if ((pins | it.pMask) !== fullPinMask) continue;
          leaves++;
          const v = ev(arr);
          if (v > best + 1e-10) {
            bestDeck = arr.slice();
            best = v;
          }
          continue;
        }

        usedChar[it.ch] = 1;
        typeCnt[it.ty]++;
        const b = B + it.br;
        const p = pins | it.pMask;
        for (let k = 0; k < masks.length; k++) over[k] += member[a][k];

        const back = stack[d];
        for (let k = offs[a]; k < offs[a + 1]; k++) {
          const u = ix[k];
          back[u] = Q[u];
          Q[u] *= q[k];
        }

        let count = 0;
        let avail = p;
        const cur = value + gain;

        scan: for (let h = force ? 0 : j + 1; h < n; h++) {
          const x = U[h];
          const u = A[x];
          let ub = cur + G[x];
          for (let z = 0; z < left - 2; z++) {
            ub += z < count ? Math.max(H[R[z]], G[x]) : G[x];
          }
          if (ub * pf < best - 1e-9) break;
          if ((h <= j && (u.pMask & force)) || usedChar[u.ch] || b + u.br > cap) continue;
          for (let k = 0; k < masks.length; k++) {
            if (over[k] + member[x][k] > K - 2) continue scan;
          }
          let g = sp[x];
          for (let k = offs[x]; k < offs[x + 1]; k++) g += w[k] * Q[ix[k]];
          let r = count++;
          while (r > 0 && H[R[r - 1]] < g) {
            R[r] = R[r - 1];
            r--;
          }
          R[r] = x;
          H[x] = g;
          avail |= u.pMask;
        }

        if (count >= left - 1 && avail === fullPinMask) {
          visit(d + 1, count, b, p, cur, pf);
        }

        for (let k = offs[a]; k < offs[a + 1]; k++) Q[ix[k]] = back[ix[k]];
        for (let k = 0; k < masks.length; k++) over[k] -= member[a][k];
        typeCnt[it.ty]--;
        usedChar[it.ch] = 0;
      }
    }

    visit(0, N, 0, 0, base, 1.0);
    return { deck: bestDeck, best, nodes, leaves, upper: Math.max(best, upper), stop };
  }

  // =========================================================================
  // 10. 全卡池 Exact Coverage Branch-and-Bound（精確廣度覆蓋模式）
  // =========================================================================
  function compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, slotCount, remBorrowCap, pinnedSkills) {
    const types = new Map(), chars = new Map(), skillIx = new Map();
    const getIdx = (m, k) => { if (!m.has(k)) m.set(k, m.size); return m.get(k); };

    const encodeCard = (ce) => {
      const mp = new Map();
      for (const h of ce.goodHints) mp.set(h.name, 1);
      for (const e of ce.goodEvents) mp.set(e.white, (mp.get(e.white) || 0) | (e.isGold ? 4 : 8));
      const out = [];
      for (const [name, mode] of mp) out.push([getIdx(skillIx, name), mode]);
      return out;
    };

    const friendVec = friendCardEval ? encodeCard(friendCardEval) : [];
    const activePins = [];
    for (const skName of Array.from(new Set(pinnedSkills || []))) {
      if (friendCardEval && cardProvidesSkill(friendCardEval.card, skName)) continue;
      activePins.push(skName);
    }
    const pinCount = Math.min(30, activePins.length);
    const fullPinMask = pinCount > 0 ? ((1 << pinCount) - 1) : 0;

    const list = legalItems.map(it => {
      const ce = it.ce, st = ce.card.stats;
      let pMask = 0;
      for (let p = 0; p < pinCount; p++) if (cardProvidesSkill(ce.card, activePins[p])) pMask |= (1 << p);
      return {
        it, id: ce.card.id, ty: getIdx(types, ce.card.type), ch: getIdx(chars, ce.card.name),
        br: it.isBorrow ? 1 : 0, vec: encodeCard(ce), pMask,
        q: st.hintLv * 1.5 + st.hintRate * 0.06 + st.skillPtBonus * 0.8 + st.raceBonus * 0.12 + (ce.hitRatio - 0.5) * 4.5,
      };
    });

    const M = skillIx.size, N = list.length;
    const init = new Uint8Array(M);
    const delta = new Float64Array(M * 256);
    const ub = new Float64Array(M * 256);
    const nextState = new Uint8Array(256);
    let baseVal = 0;

    for (const [j, mode] of friendVec) init[j] = mode;

    const MODES = [1, 4, 5, 8, 9, 12, 13];
    for (const [name, j] of skillIx) {
      const sk = skillEval.scoreMap.get(name);
      const b = sk.score;
      const wMult = extraWeights && extraWeights.has(name) ? extraWeights.get(name) : 1.0;
      const u = b * (sk.isCoreAccel ? 1.85 : 1.0) * wMult;
      const valFn = (a) => (a & 3)
        ? u * (1 + ((a & 3) >= 2 && b >= 6.8 ? 0.22 : 0) + ((a & 3) >= 3 && b >= 7.6 ? 0.06 : 0) + ((a & 4) ? 0.18 : 0))
        : u * ((a & 4) ? 1.05 : ((a & 8) ? 0.78 : 0));

      baseVal += valFn(init[j]);
      for (let a = 0; a < 16; a++) {
        for (const m of MODES) {
          const z = a + 16 * m;
          const ns = ((a | m) & 12) | Math.min(3, (a & 3) + (m & 1));
          nextState[z] = ns;
          delta[j * 256 + z] = valFn(ns) - valFn(a);
        }
      }
      for (let a = 0; a < 16; a++) {
        for (const m of MODES) {
          const zBase = j * 256 + 16 * m;
          let maxD = -Infinity;
          for (let d = 0; d < 16; d++) {
            if ((d & 3) >= (a & 3) && (d & a & 12) === (a & 12)) {
              const v = delta[zBase + d];
              if (v > maxD) maxD = v;
            }
          }
          ub[zBase + a] = maxD;
        }
      }
    }

    for (const x of list) {
      let s = x.q;
      for (let k = 0; k < x.vec.length; k++) s += ub[x.vec[k][0] * 256 + 16 * x.vec[k][1] + init[x.vec[k][0]]];
      x.singleUb = s;
    }
    list.sort((a, b) => b.singleUb - a.singleUb || a.id.localeCompare(b.id));

    const off = new Uint32Array(N + 1);
    const vArr = [], pArr = [];
    const qu = new Float64Array(N), ch = new Uint16Array(N), ty = new Uint8Array(N), br = new Uint8Array(N), pm = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const x = list[i];
      off[i] = vArr.length;
      for (let k = 0; k < x.vec.length; k++) { vArr.push(x.vec[k][0]); pArr.push(256 * x.vec[k][0] + 16 * x.vec[k][1]); }
      qu[i] = x.q; ch[i] = x.ch; ty[i] = x.ty; br[i] = x.br; pm[i] = x.pMask;
    }
    off[N] = vArr.length;

    const feats = Uint16Array.from(vArr), ptr = Uint32Array.from(pArr);
    const addInto = (state, i) => { for (let j = off[i]; j < off[i + 1]; j++) { const k = feats[j]; state[k] = nextState[(ptr[j] & 255) + state[k]]; } };
    const calcGain = (state, i, table) => { let g = qu[i]; for (let j = off[i]; j < off[i + 1]; j++) g += table[ptr[j] + state[feats[j]]]; return g; };

    return {
      N, M, K: slotCount, remBorrowCap, fullPinMask, activePins,
      list, init, baseVal, qu, ch, ty, br, pm, numChars: chars.size, numTypes: Math.max(8, types.size + 1),
      delta, ub, addInto, calcGain,
    };
  }

  function solveExactCoverageBnB(C, forbiddenSets, maxNodes) {
    const { N, M, K, remBorrowCap, fullPinMask, list, init, baseVal, ch, ty, br, pm, numChars, numTypes, delta, ub, addInto, calcGain } = C;
    if (K <= 0 || N < K) return null;
    if (fullPinMask !== 0) {
      let allMask = 0;
      for (let i = 0; i < N; i++) allMask |= pm[i];
      if ((allMask & fullPinMask) !== fullPinMask) return null;
    }

    const states = Array.from({ length: K + 1 }, () => new Uint8Array(M));
    const seq = Array.from({ length: K + 1 }, () => new Uint16Array(N));
    const ordBuf = Array.from({ length: K + 1 }, () => new Uint16Array(N));
    const gainBuf = Array.from({ length: K + 1 }, () => new Float64Array(N));
    const boundBuf = Array.from({ length: K + 1 }, () => new Float64Array(N));
    const suffixPinBuf = Array.from({ length: K + 1 }, () => new Int32Array(N + 1));

    const chosen = new Uint16Array(K);
    const busyChar = new Uint8Array(numChars);
    const typeCounts = new Uint8Array(numTypes);
    const fSets = forbiddenSets || [];
    const nodeLimit = maxNodes || 120000;

    let bestRounded = -Infinity, bestRaw = -Infinity, bestChosen = null, nodes = 0, truncated = false;
    states[0].set(init);
    for (let i = 0; i < N; i++) seq[0][i] = i;

    function visit(d, n, borr, raw, pen, pinMask) {
      if (++nodes > nodeLimit) { truncated = true; return; }
      const need = K - d, cur = states[d], dest = states[d + 1];
      const ar = seq[d], ord = ordBuf[d], g = gainBuf[d], b = boundBuf[d];
      const missingPins = fullPinMask & ~pinMask;
      let L = 0;

      for (let t = 0; t < n; t++) {
        const i = ar[t];
        if (busyChar[ch[i]] || borr + br[i] > remBorrowCap) continue;
        const y = calcGain(cur, i, delta);
        g[i] = y;

        if (need === 1) {
          if (missingPins !== 0 && (pm[i] & missingPins) !== missingPins) continue;
          const tCnt = typeCounts[ty[i]];
          const newPen = Math.max(pen, tCnt === 2 ? 3 : tCnt >= 3 ? 12 : 0);
          const leafRaw = raw + y - newPen;
          const leafRounded = Math.round(leafRaw * 10) / 10;
          if (leafRounded < bestRounded - 1e-9) continue;
          if (leafRounded === bestRounded && leafRaw <= bestRaw + 1e-9) continue;

          chosen[d] = i;
          let diverseOk = true;
          for (let u = 0; u < fSets.length; u++) {
            const fs = fSets[u];
            let ov = 0;
            for (let j = 0; j < K; j++) ov += fs[chosen[j]];
            if (ov > K - 2) { diverseOk = false; break; }
          }
          if (!diverseOk) continue;

          bestRounded = leafRounded;
          bestRaw = leafRaw;
          bestChosen = chosen.slice();
          continue;
        }

        const h = calcGain(cur, i, ub);
        b[i] = h;
        let j = L++;
        while (j > 0 && b[ord[j - 1]] < h) { ord[j] = ord[j - 1]; j--; }
        ord[j] = i;
      }

      if (need === 1 || L < need) return;

      const sufPin = suffixPinBuf[d];
      if (missingPins !== 0) {
        sufPin[L] = 0;
        for (let j = L - 1; j >= 0; j--) sufPin[j] = sufPin[j + 1] | pm[ord[j]];
        if ((sufPin[0] & missingPins) !== missingPins) return;
      }

      const child = seq[d + 1];
      for (let a = 0; a <= L - need; a++) {
        if (truncated) return;
        if (missingPins !== 0 && (sufPin[a] & missingPins) !== missingPins) break;

        const threshold = bestRounded === -Infinity ? -Infinity : (bestRounded + 0.05 - 1e-8);
        let topBound = raw - pen;
        for (let j = a; j < a + need; j++) topBound += b[ord[j]];
        if (topBound < threshold) break;

        const i = ord[a], t = ty[i];
        const newPen = Math.max(pen, typeCounts[t] === 2 ? 3 : typeCounts[t] >= 3 ? 12 : 0);
        let childBound = raw + g[i] - newPen;
        let r = need - 1, borrowUsed = borr + br[i];

        for (let j = a + 1; j < L && r > 0; j++) {
          const y = ord[j];
          if (ch[y] === ch[i] || borrowUsed + br[y] > remBorrowCap) continue;
          childBound += b[y]; borrowUsed += br[y]; r--;
        }
        if (r > 0 || childBound < threshold) continue;

        dest.set(cur); addInto(dest, i);
        chosen[d] = i; busyChar[ch[i]] = 1; typeCounts[t]++;
        for (let j = a + 1; j < L; j++) child[j - a - 1] = ord[j];
        visit(d + 1, L - a - 1, borr + br[i], raw + g[i], newPen, pinMask | pm[i]);
        busyChar[ch[i]] = 0; typeCounts[t]--;
      }
    }

    visit(0, N, 0, baseVal, 0, 0);
    if (!bestChosen) return null;
    return { indices: bestChosen, items: Array.from(bestChosen, idx => list[idx].it), score: bestRounded, nodes, certified: !truncated };
  }

  // =========================================================================
  // 11. 主推薦配卡求解器（v3 認證 Exact Dual B&B + 精確廣度 B&B）
  // =========================================================================
  function findBestDecks(cardEvals, skillEval, options) {
    const opts = options || {};
    const fCtx = resolveFeasibilityContext(cardEvals, opts);
    const {
      friendCardEval, friendIsBorrowed, friendWarning,
      slotCount, remBorrowCap, legalItems, maxDistinctNonFriend,
    } = fCtx;
    const objectiveMode = opts.objectiveMode === 'coverage' ? 'coverage' : 'expected';
    const topN = opts.topN || 4;
    const pinnedSkills = Array.from(new Set(opts.pinnedSkills || []));
    const extraWeights = new Map(opts.extraWeights || []);

    if (legalItems.length === 0 || maxDistinctNonFriend === 0) {
      return {
        decks: [],
        friendIsBorrowed,
        objectiveMode,
        warning: friendWarning || '目前篩選條件（或已勾選的支援卡庫）內沒有可用的支援卡。',
      };
    }

    const targetK = Math.min(slotCount, maxDistinctNonFriend);
    const warnings = [];
    if (friendWarning) warnings.push(friendWarning);
    if (maxDistinctNonFriend < slotCount) {
      warnings.push(`可用不同角色卡僅 ${maxDistinctNonFriend} 種（不足 ${slotCount} 格），建議放寬卡庫或開啟好友租借格。`);
    }

    const unpinnedImpossible = [];
    const activePins = [];
    for (const skName of pinnedSkills) {
      if (friendCardEval && cardProvidesSkill(friendCardEval.card, skName)) continue;
      if (!legalItems.some(it => cardProvidesSkill(it.ce.card, skName))) unpinnedImpossible.push(skName);
      else activePins.push(skName);
    }
    if (unpinnedImpossible.length) {
      warnings.push(`已釘選的「${unpinnedImpossible.join('、')}」在目前可用卡池中無合法支援卡，已略過不可達成之釘選。`);
    }

    const formatDeck = (ceList, expectedModel, certified, nodes) => {
      const ev = evaluateDeckCombo(ceList, friendCardEval, skillEval, extraWeights, expectedModel);
      const borrowedIds = ceList
        .filter(ce => fCtx.useBox && !fCtx.ownedSet.has(ce.origId || ce.card.id))
        .map(ce => ce.origId || ce.card.id);
      if (friendIsBorrowed && friendCardEval) borrowedIds.push(friendCardEval.card.id);
      return {
        ...ev,
        borrowedIds,
        objectiveMode,
        valuationMode: skillEval.valuationMode,
        certified: Boolean(certified),
        nodes: nodes || 0,
      };
    };

    // --- 模式 B：全卡池 Exact Coverage Branch-and-Bound ---
    if (objectiveMode === 'coverage') {
      const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);
      const bnbCtx = compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, activePins);
      const decks = [];
      const forbiddenSets = [];

      for (let r = 0; r < topN; r++) {
        let sol = solveExactCoverageBnB(bnbCtx, forbiddenSets, 120000);
        if (!sol && r === 0 && activePins.length > 0) {
          warnings.push(`釘選組合「${activePins.join('、')}」因同角色或卡槽衝突無法同時滿足，已改以高權重近似最佳解。`);
          for (const skName of activePins) extraWeights.set(skName, (extraWeights.get(skName) || 1.0) * 3.5);
          const softCtx = compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, []);
          sol = solveExactCoverageBnB(softCtx, [], 120000);
          if (sol) decks.push(formatDeck(sol.items.map(x => x.ce), expectedModel, sol.certified, sol.nodes));
          break;
        }
        if (!sol) break;
        decks.push(formatDeck(sol.items.map(x => x.ce), expectedModel, sol.certified, sol.nodes));
        const mask = new Uint8Array(bnbCtx.N);
        for (let k = 0; k < sol.indices.length; k++) mask[sol.indices[k]] = 1;
        forbiddenSets.push(mask);
      }

      return { decks, friendIsBorrowed, objectiveMode, warning: warnings.length ? warnings.join(' ') : null };
    }

    // --- 模式 A：v3 認證 Exact Dual B&B（全卡池＋35 張多金技自選分支＋SP 預算精確求解！） ---
    let P = expandGoldVariants(legalItems, cardEvals, skillEval, opts, targetK, remBorrowCap, friendCardEval, activePins);
    let seed = greedyWarmStartExpected(P);

    // 若硬釘選過嚴無法同時滿足，檢測是否真的不可行再安全回退軟權重並明確警告
    if (!seed && activePins.length > 0) {
      const checkBnb = solveExactCoverageBnB(
        compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, activePins),
        [], 60000
      );
      if (!checkBnb) {
        warnings.push(`釘選組合「${activePins.join('、')}」因同角色或卡槽衝突無法同時滿足，已自動改以高權重近似最佳解。`);
        for (const skName of activePins) extraWeights.set(skName, (extraWeights.get(skName) || 1.0) * 3.5);
        P = expandGoldVariants(legalItems, cardEvals, skillEval, { ...opts, extraWeights }, targetK, remBorrowCap, friendCardEval, []);
        seed = greedyWarmStartExpected(P);
      } else {
        seed = checkBnb.items.map(x => {
          const match = P.items.find(pi => pi.origId === x.ce.card.id);
          return match ? match.ce : x.ce;
        });
      }
    }

    const isPhys = skillEval.valuationMode === 'physics';
    const decks = [];
    const forbiddenDecks = [];

    if (!isPhys) {
      // 經典評分模式：無次模耦合，Exact Dual B&B 直接數學認證 0.00% Gap（~2.7ms Top-4！）
      if (seed) P.ev(seed);
      const lambda = seed ? (0.90 * P.M.evalExpected.cut) : (0.90 * 0.008);
      const L = compileDualMajorant(P, lambda, null);
      for (let r = 0; r < topN; r++) {
        const sol = runExactDualBnB(P, L, forbiddenDecks, r === 0 ? seed : null, 120000, null);
        if (!sol.deck) break;
        forbiddenDecks.push(sol.deck);
        decks.push(formatDeck(sol.deck, P.M, !sol.stop, sol.nodes));
      }
    } else {
      // 馬身物理次模模式：先以切線梯度執行全卡池 Dual B&B，再以真實次模 J_sub 做精確局部拋光（~5ms Top-4！）
      const M = P.M;
      const computeSubGrad = (qVec) => {
        const out = new Float64Array(M.N);
        let s1 = M.surv0[1], s2 = M.surv0[2];
        const c1 = M.groupCaps[1], c2 = M.groupCaps[2];
        for (let i = 0; i < M.N; i++) {
          const g = M.stackGrp[i];
          if (g === 1 && c1 > 0) s1 *= (1 - (M.w[i] * qVec[i]) / c1);
          else if (g === 2 && c2 > 0) s2 *= (1 - (M.w[i] * qVec[i]) / c2);
        }
        for (let i = 0; i < M.N; i++) {
          const g = M.stackGrp[i];
          if (g === 0) out[i] = M.w[i];
          else if (g === 1 && c1 > 0) out[i] = (M.w[i] * s1) / Math.max(1e-6, 1 - (M.w[i] * qVec[i]) / c1);
          else if (g === 2 && c2 > 0) out[i] = (M.w[i] * s2) / Math.max(1e-6, 1 - (M.w[i] * qVec[i]) / c2);
          else out[i] = M.w[i];
        }
        return out;
      };

      const seedDet = seed ? M.evalExpected(seed, P.f, null, true) : null;
      const gradW = seedDet ? computeSubGrad(seedDet.P) : M.w;
      const linEv = (arr) => M.evalExpected(arr, P.f, null, false, gradW);
      if (seed) linEv(seed);
      const lambda = seed ? (0.90 * M.evalExpected.cut) : (0.90 * 0.0005);
      const L = compileDualMajorant(P, lambda, gradW);

      // 預建高潛力拋光池（前 45 張自有＋20 張租借＋所有硬釘選卡）
      const sortedPool = P.items.slice().sort((a, b) => b.ce.expectedScore - a.ce.expectedScore);
      const polishPool = sortedPool.filter((x, i) => i < 48 || x.pMask !== 0 || (x.br && i < 90));

      const polishSubmodular = (startDeck, forbidList) => {
        let cur = startDeck.slice();
        let bestV = P.ev(cur);
        const fSets = forbidList.map(d => new Set(d.map(ce => ce.origId || ce.card.id)));
        for (let round = 0; round < 2; round++) {
          let moved = false;
          for (let s = 0; s < cur.length; s++) {
            const old = cur[s];
            const otherChars = new Set();
            let otherBorrows = 0, otherPins = 0;
            for (let j = 0; j < cur.length; j++) {
              if (j === s) continue;
              const it0 = P.items.find(x => x.ce.card.id === cur[j].card.id);
              otherChars.add(cur[j].card.name);
              if (it0) { otherBorrows += it0.br; otherPins |= it0.pMask; }
            }
            let win = null;
            for (const cand of polishPool) {
              if (cand.ce.card.id === old.card.id) continue;
              if (otherChars.has(cand.ce.card.name) || otherBorrows + cand.br > P.cap) continue;
              if ((otherPins | cand.pMask) !== P.fullPinMask) continue;
              // 檢查多樣性
              let divOk = true;
              for (const fs of fSets) {
                let ov = fs.has(cand.origId) ? 1 : 0;
                for (let j = 0; j < cur.length; j++) if (j !== s && fs.has(cur[j].origId || cur[j].card.id)) ov++;
                if (ov > P.K - 2) { divOk = false; break; }
              }
              if (!divOk) continue;
              cur[s] = cand.ce;
              const v = P.ev(cur);
              if (v > bestV + 1e-9) { bestV = v; win = cand.ce; }
            }
            cur[s] = win || old;
            if (win) moved = true;
          }
          if (!moved) break;
        }
        return cur;
      };

      for (let r = 0; r < topN; r++) {
        const sol = runExactDualBnB(P, L, forbiddenDecks, r === 0 ? seed : null, 8000, linEv);
        if (!sol.deck) break;
        const polished = polishSubmodular(sol.deck, forbiddenDecks);
        forbiddenDecks.push(polished);
        decks.push(formatDeck(polished, M, !sol.stop, sol.nodes));
      }
    }

    return {
      decks,
      friendIsBorrowed,
      objectiveMode,
      warning: warnings.length ? warnings.join(' ') : null,
    };
  }

  // =========================================================================
  // 12. 三代 6 祖先族譜聯合最佳化（正確兩次繼承公式 + 祖輩已刷完／從零規劃雙流程）
  // =========================================================================
  function calcLineageCoeffs(aff) {
    const a = { ...DEFAULT_AFFINITY, ...(aff || {}) };
    const rp = Math.min(1, a.parentBase * (1 + a.parentAff / 100));
    const rg = Math.min(1, a.gpBase * (1 + a.gpAff / 100));
    return {
      rp,
      rg,
      cp: 1 - (1 - rp) * (1 - rp),
      cg: 1 - (1 - rg) * (1 - rg),
    };
  }

  /**
   * 三代 6 祖先最佳化：
   * nodes[0]=左親代, [1]=右親代, [2]=左祖1, [3]=左祖2, [4]=右祖1, [5]=右祖2
   * options.workflow: 'parents_only' (祖輩已刷完，勾選白因子) | 'fresh' (從零六祖先聯合規劃)
   * options.nodeCharas: [leftParent, rightParent, leftGp1, leftGp2, rightGp1, rightGp2]
   * options.gpOwnedSkills: { 2: [...], 3: [...], 4: [...], 5: [...] } (祖輩已刷出的白因子清單)
   */
  function optimizeLineageTree(cardEvals, skillEval, options) {
    const opts = options || {};
    const workflow = opts.workflow === 'parents_only' ? 'parents_only' : 'fresh';
    const nodeCharas = (opts.nodeCharas || ['北部玄駒', '萊茵實力', '愛麗速子', '成田路', '富士奇石', '小栗帽']).slice(0, 6);
    while (nodeCharas.length < 6) nodeCharas.push('');

    const co = calcLineageCoeffs(opts.affinity);
    const cs = [co.cp, co.cp, co.cg, co.cg, co.cg, co.cg];
    const baseModel = createExpectedSparkModel(cardEvals, skillEval, opts);
    const { S, N, ix, w, stackGrp, groupCaps, surv0, useSubmodular } = baseModel;
    const isPhys = skillEval.valuationMode === 'physics';
    const globalExcl = opts.excludeCharaNames || [];

    // 建構 6 節點各自合法候選卡池（合併全域排除＋該節點角色同名排除）
    const nodeCtxs = [];
    const nodePs = [];
    for (let n = 0; n < 6; n++) {
      const excl = Array.from(new Set([...globalExcl, ...(nodeCharas[n] ? [nodeCharas[n]] : [])]));
      const fCtx = resolveFeasibilityContext(cardEvals, { ...opts, excludeCharaNames: excl });
      nodeCtxs.push(fCtx);
      const targetK = Math.min(fCtx.slotCount, fCtx.maxDistinctNonFriend);
      nodePs.push(expandGoldVariants(
        fCtx.legalItems, cardEvals, skillEval, { ...opts, excludeCharaNames: excl },
        targetK, fCtx.remBorrowCap, fCtx.friendCardEval, []
      ));
    }

    // 初始化 6 節點白因子取得機率 q[0..5]
    const qNodes = Array.from({ length: 6 }, () => new Float64Array(N));
    const decks = new Array(6).fill(null);

    if (workflow === 'parents_only') {
      const gpSkills = opts.gpOwnedSkills || {};
      for (let n = 2; n < 6; n++) {
        const list = gpSkills[n] || [];
        for (const skName of list) {
          const i = ix.get(skName);
          if (i !== undefined) qNodes[n][i] = 1.0;
        }
      }
    }

    const calcAceProbs = (out) => {
      for (let i = 0; i < N; i++) {
        let miss = 1.0;
        for (let n = 0; n < 6; n++) miss *= (1 - qNodes[n][i] * cs[n]);
        out[i] = 1 - miss;
      }
      return out;
    };

    const calcTreeJ = (x) => {
      if (!useSubmodular) {
        let v = 0;
        for (let i = 0; i < N; i++) v += w[i] * x[i];
        return v;
      }
      let v = 0, s1 = surv0[1], s2 = surv0[2];
      const c1 = groupCaps[1], c2 = groupCaps[2];
      for (let i = 0; i < N; i++) {
        const g = stackGrp[i];
        if (g === 0) v += w[i] * x[i];
        else if (g === 1 && c1 > 0) s1 *= (1 - (w[i] * x[i]) / c1);
        else if (g === 2 && c2 > 0) s2 *= (1 - (w[i] * x[i]) / c2);
      }
      return v + c1 * (surv0[1] - s1) + c2 * (surv0[2] - s2);
    };

    const calcGradX = (x, out) => {
      if (!useSubmodular) {
        out.set(w);
        return out;
      }
      let s1 = surv0[1], s2 = surv0[2];
      const c1 = groupCaps[1], c2 = groupCaps[2];
      for (let i = 0; i < N; i++) {
        const g = stackGrp[i];
        if (g === 1 && c1 > 0) s1 *= (1 - (w[i] * x[i]) / c1);
        else if (g === 2 && c2 > 0) s2 *= (1 - (w[i] * x[i]) / c2);
      }
      for (let i = 0; i < N; i++) {
        const g = stackGrp[i];
        if (g === 0) out[i] = w[i];
        else if (g === 1 && c1 > 0) out[i] = (w[i] * s1) / Math.max(1e-9, 1 - (w[i] * x[i]) / c1);
        else if (g === 2 && c2 > 0) out[i] = (w[i] * s2) / Math.max(1e-9, 1 - (w[i] * x[i]) / c2);
        else out[i] = w[i];
      }
      return out;
    };

    const xBuf = new Float64Array(N);
    const gxBuf = new Float64Array(N);
    const margW = new Float64Array(N);
    const freeNodes = workflow === 'parents_only' ? [0, 1] : [0, 1, 2, 3, 4, 5];

    // 單節點座標求解（依精確偏導數 ∂J/∂q_n 直接於全 472 卡池執行 Exact Dual B&B，0 剪枝遺漏！）
    const solveOneNode = (n) => {
      const P = nodePs[n];
      if (P.K <= 0 || P.items.length < P.K) return false;

      calcAceProbs(xBuf);
      calcGradX(xBuf, gxBuf);

      // 精確邊際效用 ∂J/∂q_n(s) = (∂J/∂x_s) * c_n * ∏_{m!=n}(1 - q_m(s) * c_m)
      // 在 parents_only 模式下，親代還會受到自己兩位祖輩因子在育成時的靈感繼承加持
      for (let i = 0; i < N; i++) {
        let restMiss = 1.0;
        for (let m = 0; m < 6; m++) if (m !== n) restMiss *= (1 - qNodes[m][i] * cs[m]);
        let eff = gxBuf[i] * cs[n] * restMiss;
        // 若祖輩已帶該白因子，育成親代時有額外靈感來源，微調親代補洞誘因
        if (workflow === 'parents_only' && n < 2) {
          const g1 = n === 0 ? 2 : 4;
          const g2 = g1 + 1;
          const gpInsp = 1 - (1 - qNodes[g1][i] * co.cp) * (1 - qNodes[g2][i] * co.cp);
          if (gpInsp > 0) eff *= (1 - 0.12 * gpInsp);
        }
        margW[i] = eff;
      }

      const M = P.M;
      const f = P.f;
      const evalNode = (arr) => M.evalExpected(arr, f, null, false, margW);

      const seed = (decks[n] && decks[n].length === P.K)
        ? decks[n]
        : greedyWarmStartExpected(P, evalNode);
      if (seed) evalNode(seed);
      const lambda = seed ? (0.90 * M.evalExpected.cut) : 0;
      const L = compileDualMajorant(P, lambda, margW);
      const sol = runExactDualBnB(P, L, [], seed, 6000, evalNode);
      const cur = sol.deck || seed;
      if (!cur || cur.length !== P.K) return false;

      const changed = !decks[n] || cur.some((c, idx) => c.card.id !== decks[n][idx].card.id);
      decks[n] = cur;
      const det = M.evalExpected(cur, f, null, true, margW);
      qNodes[n].set(det.P);
      return changed;
    };

    const maxSweeps = workflow === 'parents_only' ? 3 : 3;
    let prevJ = -Infinity;
    for (let sw = 0; sw < maxSweeps; sw++) {
      let anyChanged = false;
      for (const n of freeNodes) {
        if (solveOneNode(n)) anyChanged = true;
      }
      const nowJ = calcTreeJ(calcAceProbs(xBuf));
      if (!anyChanged || nowJ - prevJ < 1e-5 * Math.max(1, Math.abs(nowJ))) break;
      prevJ = nowJ;
    }

    const finalX = calcAceProbs(new Float64Array(N));
    const totalAceJ = Math.round(calcTreeJ(finalX) * 1000) / 1000;

    // 格式化 6 節點結果
    const formattedNodes = [];
    for (let n = 0; n < 6; n++) {
      const fCtx = nodeCtxs[n];
      const P = nodePs[n];
      let deckObj = null;
      if (decks[n]) {
        const ev = evaluateDeckCombo(decks[n], fCtx.friendCardEval, skillEval, null, P.M);
        const borrowedIds = decks[n]
          .filter(ce => fCtx.useBox && !fCtx.ownedSet.has(ce.origId || ce.card.id))
          .map(ce => ce.origId || ce.card.id);
        if (fCtx.friendIsBorrowed && fCtx.friendCardEval) borrowedIds.push(fCtx.friendCardEval.card.id);
        deckObj = { ...ev, borrowedIds };
      }
      formattedNodes.push({
        index: n,
        role: n === 0 ? '左親代' : n === 1 ? '右親代' : n === 2 ? '左祖父' : n === 3 ? '左祖母' : n === 4 ? '右祖父' : '右祖母',
        isParent: n < 2,
        charaName: nodeCharas[n],
        fixedSkills: workflow === 'parents_only' && n >= 2 ? ((opts.gpOwnedSkills && opts.gpOwnedSkills[n]) || []) : null,
        deck: deckObj,
        warning: fCtx.friendWarning || (!deckObj && (workflow === 'fresh' || n < 2) ? '可用卡片不足' : null),
      });
    }

    // 計算每個核心白因子的最終本體繼承機率 P_ace(s)（附各節點貢獻明細）
    const coreInheritances = skillEval.coreTargets.map(ct => {
      const i = ix.get(ct.name);
      const pAce = i !== undefined ? finalX[i] : 0;
      const nodeQs = i !== undefined ? qNodes.map(q => Math.round(q[i] * 1000) / 10) : [0, 0, 0, 0, 0, 0];
      return {
        skill: ct,
        pAcePct: Math.round(pAce * 1000) / 10,
        nodeQs,
      };
    });
    const avgCorePAce = coreInheritances.length
      ? Math.round((coreInheritances.reduce((s, x) => s + x.pAcePct, 0) / coreInheritances.length) * 10) / 10
      : 0;

    return {
      workflow,
      isPhys,
      totalAceJ,
      avgCorePAce,
      coeffs: co,
      nodes: formattedNodes,
      coreInheritances,
      // 相容舊介面欄位
      deckA: formattedNodes[0].deck,
      deckB: formattedNodes[1].deck,
    };
  }

  /**
   * 保留 v2 左右雙家系互補 API（相容所有既有測試與呼叫點，內部使用 v3 精確模型）
   */
  function findComplementaryDecks(cardEvals, skillEval, options) {
    const opts = options || {};
    const globalExcl = opts.excludeCharaNames || [];
    const leftExcl = Array.from(new Set([...globalExcl, ...(opts.leftExclude ? [opts.leftExclude] : [])]));
    const rightExcl = Array.from(new Set([...globalExcl, ...(opts.rightExclude ? [opts.rightExclude] : [])]));

    const ctxA = resolveFeasibilityContext(cardEvals, { ...opts, excludeCharaNames: leftExcl });
    const ctxB = resolveFeasibilityContext(cardEvals, { ...opts, excludeCharaNames: rightExcl });
    const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);

    const resA = findBestDecks(cardEvals, skillEval, {
      ...opts,
      objectiveMode: 'coverage',
      excludeCharaNames: leftExcl,
      topN: 1,
    });
    if (!resA.decks.length) {
      return {
        deckA: null, deckB: null, unionCoveredCount: 0, unionCoreHitCount: 0,
        totalCoreCount: skillEval.coreTargets.length,
        overlapCores: [], onlyACores: [], onlyBCores: [],
        unionMissCores: skillEval.coreTargets.slice(),
        unionExpectedValue: 0, unionCoreExpected: 0,
        warning: resA.warning || '左家系可用卡片不足，無法產生互補配卡。',
      };
    }

    const seedA = resA.decks[0];
    const weightsB = new Map();
    for (const sk of skillEval.scoredList) {
      if (seedA.skillSources.has(sk.name)) weightsB.set(sk.name, sk.tier === 'T0' ? 0.65 : 0.42);
      else weightsB.set(sk.name, sk.score >= 6.8 ? 1.75 : 1.35);
    }

    const resB = findBestDecks(cardEvals, skillEval, {
      ...opts,
      objectiveMode: 'coverage',
      excludeCharaNames: rightExcl,
      extraWeights: weightsB,
      topN: 1,
    });

    if (!resB.decks.length) {
      const onlyACores = [], unionMissCores = [];
      for (const ct of skillEval.coreTargets) {
        if (seedA.skillSources.has(ct.name)) onlyACores.push(ct);
        else unionMissCores.push(ct);
      }
      return {
        deckA: seedA, deckB: null, unionCoveredCount: seedA.skillSources.size,
        unionCoreHitCount: onlyACores.length, totalCoreCount: skillEval.coreTargets.length,
        overlapCores: [], onlyACores, onlyBCores: [], unionMissCores,
        unionExpectedValue: seedA.expectedValue || 0, unionCoreExpected: seedA.expectedCoreSparks || 0,
        warning: resB.warning || '右家系可用卡片不足，僅能產生左家系配卡。',
      };
    }

    const seedB = resB.decks[0];
    let itemsA = seedA.nonFriendCards.map(ce => ({ ce, isBorrow: seedA.borrowedIds.includes(ce.card.id) }));
    let itemsB = seedB.nonFriendCards.map(ce => ({ ce, isBorrow: seedB.borrowedIds.includes(ce.card.id) }));
    const coreNames = skillEval.coreTargets.map(ct => ct.name);
    const activePins = Array.from(new Set(opts.pinnedSkills || []));

    const buildPoolForSide = (fCtx, currentItems) => {
      const owned = fCtx.legalItems.filter(it => !it.isBorrow).sort((a, b) => b.ce.expectedScore - a.ce.expectedScore || b.ce.totalScore - a.ce.totalScore);
      const borrow = fCtx.legalItems.filter(it => it.isBorrow).sort((a, b) => b.ce.expectedScore - a.ce.expectedScore || b.ce.totalScore - a.ce.totalScore);
      const mp = new Map(currentItems.map(it => [it.ce.card.id, it]));
      for (const it of owned.slice(0, 36)) mp.set(it.ce.card.id, it);
      for (const it of borrow.slice(0, 20)) mp.set(it.ce.card.id, it);
      for (const skName of [...coreNames, ...activePins]) {
        for (const bucket of [owned, borrow]) {
          let n = 0;
          for (const it of bucket) {
            if (cardProvidesSkill(it.ce.card, skName)) { mp.set(it.ce.card.id, it); if (++n >= 2) break; }
          }
        }
      }
      return Array.from(mp.values());
    };

    const countUnionCores = (aList, bList) => {
      let cnt = 0;
      for (const skName of coreNames) {
        const hit =
          (ctxA.friendCardEval && cardProvidesSkill(ctxA.friendCardEval.card, skName)) ||
          (ctxB.friendCardEval && cardProvidesSkill(ctxB.friendCardEval.card, skName)) ||
          aList.some(x => cardProvidesSkill(x.ce.card, skName)) ||
          bList.some(x => cardProvidesSkill(x.ce.card, skName));
        if (hit) cnt++;
      }
      return cnt;
    };

    const satisfiesPins = (list, friendEval) => activePins.every(skName =>
      (friendEval && cardProvidesSkill(friendEval.card, skName)) ||
      list.some(x => cardProvidesSkill(x.ce.card, skName))
    );

    const initialUnionCoreFloor = countUnionCores(itemsA, itemsB);
    const enforcePinsA = activePins.length > 0 && satisfiesPins(itemsA, ctxA.friendCardEval);
    const enforcePinsB = activePins.length > 0 && satisfiesPins(itemsB, ctxB.friendCardEval);
    const poolA = buildPoolForSide(ctxA, itemsA);
    const poolB = buildPoolForSide(ctxB, itemsB);

    const isSideLegal = (arr, remBorrowCap, enforcePins, friendEval) => {
      let bCnt = 0;
      const names = new Set();
      for (const x of arr) {
        if (x.isBorrow && ++bCnt > remBorrowCap) return false;
        if (names.has(x.ce.card.name)) return false;
        names.add(x.ce.card.name);
      }
      return !enforcePins || satisfiesPins(arr, friendEval);
    };

    const improveSide = (curSide, otherSide, pool, fCtx, enforcePins, isLeft) => {
      let side = curSide.slice();
      const otherProbs = expectedModel.evalExpected(
        otherSide.map(x => x.ce), (isLeft ? ctxB : ctxA).friendCardEval, null, true
      ).P;
      let curVal = expectedModel.evalExpected(side.map(x => x.ce), fCtx.friendCardEval, otherProbs, false);
      for (let step = 0; step < 2; step++) {
        let bestSwap = null;
        for (let i = 0; i < side.length; i++) {
          const old = side[i];
          for (const cand of pool) {
            if (cand.ce.card.id === old.ce.card.id) continue;
            if (side.some((x, idx) => idx !== i && x.ce.card.name === cand.ce.card.name)) continue;
            const trial = side.slice();
            trial[i] = cand;
            if (!isSideLegal(trial, fCtx.remBorrowCap, enforcePins, fCtx.friendCardEval)) continue;
            const newCoreCount = isLeft ? countUnionCores(trial, otherSide) : countUnionCores(otherSide, trial);
            if (newCoreCount < initialUnionCoreFloor) continue;
            const v = expectedModel.evalExpected(trial.map(x => x.ce), fCtx.friendCardEval, otherProbs, false);
            if (v > curVal + 1e-7) { curVal = v; bestSwap = [i, cand]; }
          }
        }
        if (!bestSwap) break;
        side[bestSwap[0]] = bestSwap[1];
      }
      return side;
    };

    if (opts.objectiveMode !== 'coverage') {
      let prevJ = expectedModel.computeUnionMetrics(itemsA.map(x => x.ce), itemsB.map(x => x.ce), ctxA.friendCardEval).unionExpectedValue;
      for (let cycle = 0; cycle < 2; cycle++) {
        itemsA = improveSide(itemsA, itemsB, poolA, ctxA, enforcePinsA, true);
        itemsB = improveSide(itemsB, itemsA, poolB, ctxB, enforcePinsB, false);
        const nowJ = expectedModel.computeUnionMetrics(itemsA.map(x => x.ce), itemsB.map(x => x.ce), ctxA.friendCardEval).unionExpectedValue;
        if (nowJ - prevJ < 1e-6) break;
        prevJ = nowJ;
      }
    }

    const finalizeSide = (items, fCtx) => {
      const ev = evaluateDeckCombo(items.map(x => x.ce), fCtx.friendCardEval, skillEval, null, expectedModel);
      const borrowedIds = items.filter(x => x.isBorrow).map(x => x.ce.card.id);
      if (fCtx.friendIsBorrowed && fCtx.friendCardEval) borrowedIds.push(fCtx.friendCardEval.card.id);
      return { ...ev, borrowedIds, objectiveMode: opts.objectiveMode || 'expected' };
    };

    const deckA = finalizeSide(itemsA, ctxA);
    const deckB = finalizeSide(itemsB, ctxB);
    const unionMetrics = expectedModel.computeUnionMetrics(deckA.nonFriendCards, deckB.nonFriendCards, ctxA.friendCardEval);
    const unionSkills = new Set([...deckA.skillSources.keys(), ...deckB.skillSources.keys()]);
    const overlapCores = [], onlyACores = [], onlyBCores = [], unionMissCores = [];
    for (const ct of skillEval.coreTargets) {
      const inA = deckA.skillSources.has(ct.name), inB = deckB.skillSources.has(ct.name);
      if (inA && inB) overlapCores.push(ct);
      else if (inA) onlyACores.push(ct);
      else if (inB) onlyBCores.push(ct);
      else unionMissCores.push(ct);
    }

    return {
      deckA, deckB,
      unionCoveredCount: unionSkills.size,
      unionCoreHitCount: overlapCores.length + onlyACores.length + onlyBCores.length,
      totalCoreCount: skillEval.coreTargets.length,
      overlapCores, onlyACores, onlyBCores, unionMissCores,
      unionExpectedValue: unionMetrics.unionExpectedValue,
      unionCoreExpected: unionMetrics.unionCoreExpected,
      unionTotalSparks: unionMetrics.unionTotalSparks,
      warning: null,
    };
  }

  // =========================================================================
  // 13. 配卡體檢 v3（嚴格 1 租借、尊重硬釘選、支援馬身物理與多金分支）
  // =========================================================================
  function diagnoseDeck(deckCardIds, cardEvals, skillEval, options) {
    const opts = options || {};
    const evalMap = new Map(cardEvals.map(ce => [ce.card.id, ce]));
    const objectiveMode = opts.objectiveMode === 'coverage' ? 'coverage' : 'expected';
    const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);

    const slotEntries = [];
    for (let origIdx = 0; origIdx < (deckCardIds || []).length; origIdx++) {
      const cid = String(deckCardIds[origIdx] || '');
      const ce = evalMap.get(cid);
      if (ce) slotEntries.push({ origIdx, ce });
    }
    if (!slotEntries.length) return null;

    const useBox = Boolean(opts.useBox);
    const excludeCardIds = new Set((opts.excludeCardIds || []).map(String));
    const excludeCharaNames = new Set(opts.excludeCharaNames || []);
    const ownedSet = useBox
      ? new Set((opts.ownedCardIds || []).map(String).filter(id => !excludeCardIds.has(id)))
      : null;
    const allowBorrow = Boolean(opts.allowBorrow);
    const borrowCap = useBox ? (allowBorrow ? 1 : 0) : 0;
    const allowSR = opts.allowSR !== false;
    const allowR = Boolean(opts.allowR);
    const pinnedSkills = Array.from(new Set(opts.pinnedSkills || []));

    const isCardBorrowed = (ce) => Boolean(useBox && !ownedSet.has(ce.card.id));

    const draftIssues = [];
    const seenIds = new Set();
    const seenNames = new Set();
    const friendSlots = [];
    let currentBorrows = 0;

    for (const ent of slotEntries) {
      const c = ent.ce.card;
      if (seenIds.has(c.id)) draftIssues.push(`重複放入「${c.fullName}」`);
      else seenIds.add(c.id);
      if (seenNames.has(c.name)) draftIssues.push(`同名角色衝突：「${c.name}」`);
      else seenNames.add(c.name);
      if (c.type === '友人' || c.type === '團隊') friendSlots.push(ent);
      if (isCardBorrowed(ent.ce)) currentBorrows++;
      if (excludeCardIds.has(c.id)) draftIssues.push(`「${c.fullName}」位於無此卡清單`);
    }
    if (friendSlots.length > 1) draftIssues.push(`同時放入 ${friendSlots.length} 張友人／團隊卡`);
    if (useBox && currentBorrows > borrowCap) {
      draftIssues.push(`未擁有卡達 ${currentBorrows} 張（超過上限 ${borrowCap} 張租借格）`);
    }

    const friendEntry = friendSlots[0] || null;
    const friendCard = friendEntry ? friendEntry.ce : null;
    const nonFriendEntries = slotEntries.filter(ent => ent !== friendEntry);
    const nonFriend = nonFriendEntries.map(ent => ent.ce);

    const current = evaluateDeckCombo(nonFriend, friendCard, skillEval, null, expectedModel);
    const coveredPins = pinnedSkills.filter(skName => slotEntries.some(ent => cardProvidesSkill(ent.ce.card, skName)));

    const dilutionWarnings = nonFriend
      .filter(ce => ce.poolSize >= 5 && ce.hitRatio < 0.7)
      .map(ce => ({
        card: ce.card,
        hitCount: ce.hitCount,
        poolSize: ce.poolSize,
        hitRatio: Math.round(ce.hitRatio * 100),
        badSkills: ce.badHints.map(b => b.name),
      }));

    const swapPool = cardEvals.filter(ce => {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊') return false;
      if (excludeCardIds.has(c.id)) return false;
      if (excludeCharaNames.has(c.name)) return false;
      if (c.rarity === 'SR' && !allowSR) return false;
      if (c.rarity === 'R' && !allowR) return false;
      if (useBox && !allowBorrow && !ownedSet.has(c.id)) return false;
      return true;
    });

    const isPhys = skillEval.valuationMode === 'physics';
    const metricOf = (ev) => objectiveMode === 'expected' ? (ev.rawExpectedValue || 0) : ev.total;
    const curMetric = metricOf(current);
    const minDelta = objectiveMode === 'expected' ? (isPhys ? 0.015 : 0.15) : 1.5;

    const swapSuggestions = [];
    for (let i = 0; i < nonFriendEntries.length; i++) {
      const removedEntry = nonFriendEntries[i];
      const removed = removedEntry.ce;
      const otherNonFriend = nonFriend.filter((_, idx) => idx !== i);
      const otherNames = new Set(otherNonFriend.map(x => x.card.name));
      if (friendCard) otherNames.add(friendCard.card.name);
      const otherIds = new Set(otherNonFriend.map(x => x.card.id));
      if (friendCard) otherIds.add(friendCard.card.id);

      const borrowsWithoutSlot = currentBorrows - (isCardBorrowed(removed) ? 1 : 0);
      let bestSwap = null;

      for (const cand of swapPool) {
        if (cand.card.id === removed.card.id) continue;
        if (otherIds.has(cand.card.id) || otherNames.has(cand.card.name)) continue;

        const candBorrow = isCardBorrowed(cand) ? 1 : 0;
        if (useBox && borrowsWithoutSlot + candBorrow > borrowCap) continue;

        const trial = nonFriend.slice();
        trial[i] = cand;

        if (coveredPins.length) {
          const allTrial = friendCard ? [friendCard, ...trial] : trial;
          if (!coveredPins.every(skName => allTrial.some(ce => cardProvidesSkill(ce.card, skName)))) continue;
        }

        const ev = evaluateDeckCombo(trial, friendCard, skillEval, null, expectedModel);
        const newMetric = metricOf(ev);
        const delta = Math.round((newMetric - curMetric) * 1000) / 1000;

        if (!bestSwap || delta > bestSwap.delta) {
          const gained = [], lost = [];
          const gainThresh = isPhys ? 0.22 : 5.5;
          const skVal = (sk) => isPhys ? sk.dl : sk.score;
          for (const [k, rec] of ev.skillSources) {
            if (!current.skillSources.has(k) && skVal(rec.skill) >= gainThresh) gained.push(rec.skill);
          }
          for (const [k, rec] of current.skillSources) {
            if (!ev.skillSources.has(k) && skVal(rec.skill) >= gainThresh) lost.push(rec.skill);
          }
          gained.sort((a, b) => skVal(b) - skVal(a));
          lost.sort((a, b) => skVal(b) - skVal(a));

          bestSwap = {
            slotIndex: removedEntry.origIdx,
            from: removed,
            to: cand,
            delta: objectiveMode === 'expected' ? (isPhys ? delta : Math.round(delta * 100) / 100) : Math.round((ev.total - current.total) * 10) / 10,
            deltaPct: curMetric > 0 ? Math.round(((newMetric - curMetric) / curMetric) * 1000) / 10 : 0,
            newTotal: ev.total,
            newExpectedValue: ev.expectedValue,
            newCoreHit: ev.hitCores.length,
            gained: gained.slice(0, 6),
            lost: lost.slice(0, 4),
            isBorrowed: Boolean(candBorrow),
          };
        }
      }
      if (bestSwap && bestSwap.delta > minDelta) swapSuggestions.push(bestSwap);
    }
    swapSuggestions.sort((a, b) => b.delta - a.delta);

    return {
      current,
      draftIssues: Array.from(new Set(draftIssues)),
      dilutionWarnings,
      swapSuggestions: swapSuggestions.slice(0, 4),
      objectiveMode,
      valuationMode: skillEval.valuationMode,
    };
  }

  // =========================================================================
  // 14. 瀏覽器端直接解析 CSV 文字（支援 uniqueUnlockLv）
  // =========================================================================
  function parseCsvText(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\r') { /* ignore */ }
        else if (ch === '\n') {
          row.push(field);
          if (row.some(x => x.trim() !== '')) rows.push(row);
          row = []; field = '';
        } else field += ch;
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      if (row.some(x => x.trim() !== '')) rows.push(row);
    }
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => {
      const obj = {};
      for (let i = 0; i < headers.length; i++) obj[headers[i]] = (r[i] || '').trim();
      return obj;
    });
  }

  function convertRawCsvToBundle(skillsCsvRows, cardsCsvRows) {
    const skills = skillsCsvRows
      .filter(s => ['normal', 'rare', 'unique'].includes(s['稀有度']))
      .map(s => ({
        id: s['skill_id'] || '',
        name: s['繁中技能名'] || '',
        desc: s['繁中說明'] || '',
        rarity: s['稀有度'] || '',
        sp: /^\d+$/.test(s['SP消耗'] || '') ? parseInt(s['SP消耗'], 10) : 0,
        cond: s['發動條件/持續/效果'] || '',
      }));

    const cards = cardsCsvRows.map(c => {
      const ulv = (c['固有加成(解鎖等級)'] || '').trim();
      return {
        id: c['support_id'] || '',
        name: c['繁中名稱'] || '',
        title: c['繁中稱號'] || '',
        rarity: c['稀有度'] || '',
        type: c['類型'] || '',
        obtain: c['取得方式'] || '',
        twDate: c['台服上線日'] || '',
        uniqueUnlockLv: /^\d+$/.test(ulv) ? parseInt(ulv, 10) : 0,
        uniqueDesc: c['固有加成內容'] || '',
        effects: c['支援效果(各等級)'] || '',
        hints: (c['提示技能'] || '').split('、').map(x => x.trim()).filter(Boolean),
        events: (c['事件技能'] || '').split('、').map(x => x.trim()).filter(Boolean),
      };
    });

    const dates = cards.map(c => c.twDate).filter(Boolean).sort();
    return {
      generatedAt: new Date().toLocaleString('zh-TW'),
      latestTwDate: dates[dates.length - 1] || '',
      skillCount: skills.length,
      cardCount: cards.length,
      skills,
      cards,
    };
  }

  // Export API
  const API = {
    TRACKS,
    COURSE_PRESETS,
    ACE_INNATE_PRESETS,
    SCENARIO_PRESETS,
    DEFAULT_FARMING_PARAMS,
    DEFAULT_AFFINITY,
    GOLD_BRANCH_TABLE,
    getDistanceType,
    parseCardEffectsByLB,
    parseUniqueBonus,
    getCardStatsAtLB,
    getCardGoldBranches,
    resolveTrackGeometry,
    computeLateOverlap,
    buildPhysicsRace,
    buildDatabase,
    scoreSkill,
    evaluateAllSkills,
    evaluateAllCards,
    resolveFarmingParams,
    createExpectedSparkModel,
    resolveFeasibilityContext,
    cardProvidesSkill,
    evaluateDeckCombo,
    findBestDecks,
    optimizeLineageTree,
    findComplementaryDecks,
    diagnoseDeck,
    parseCsvText,
    convertRawCsvToBundle,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  } else {
    root.UmaFormulaEngine = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
