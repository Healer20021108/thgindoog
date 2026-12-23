/**
 * UmaSpark Pure-Formula Engine v2 (Zero AI Token)
 * 純數學公式：精確賽道區間幾何 -> 結構化條件語法樹(AST) -> 白因子評分
 * -> 機率期望白因子＋SP預算最佳化 & 全卡池 Exact Branch-and-Bound 全域最優求解
 * -> 雙家系交替互補最佳化 & 嚴格合法性配卡體檢
 *
 * 所有運算 100% 離線、確定性、零 AI Token，完全基於 tw_skills.csv 與 tw_support_cards.csv。
 */
(function (root) {
  'use strict';

  // =========================================================================
  // 1. 常數與預設賽道資料庫（內建官方精確彎道／直線／上下坡區間幾何）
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

  // 地方沙地交流賽場（對應 is_dirtgrade==1）
  const DIRT_GRADE_TRACK_IDS = new Set([10101, 10103, 10104, 10105]);

  // 實戰混合目標技能白名單（TW master data 驗證：對自己正面加成 + 對對手負面干擾，不應誤判為自傷技）
  // value = 'self_buff_with_opp_debuff'：僅保留正向自增益，不扣自體持久力、不因對手負速而過濾整招
  const MIXED_TARGET_SELF_BUFF_IDS = new Set([
    '200692', // 觀察情勢：自回+0.015，對手速-0.05
    '201082', // 速度吞噬者：自速+0.15，對手速-0.15
    '201222', // 持久力吞噬者：自回+0.015，對手耐-0.005
    '202132', // 灌注氣魄：自速+0.15，對手速-0.035
    '202542', // 壓力：自速+0.15，對手速-0.035
    '202912', // 瓦解敵勢：自速+0.15，對手速-0.035
    '202942', // 鬼氣逼人：自速+0.15，對手速-0.035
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
      note: '非主要距離長距離！終盤2000m正對直線與淀之坂上坡（直線一口氣最速），下坡2175m已偏晚。',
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
      note: '超長距離高耐需！終盤2133m在對向直線（直線一口氣／發揮本領有效）；第二段下坡2375m距終盤242m直滑無效！',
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

  // 預設本體自帶技能快捷包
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

  // 機率期望白因子模型參數（明確參數化，可調整／校準）
  const DEFAULT_FARMING_PARAMS = {
    lambdaBase: 2.5,     // 基準每場有效技能靈感次數（隨 hintRate 放大）
    goldEventProb: 0.72, // 金技事件鏈完整跑完之基準機率（多金事件卡依 Ng 分攤）
    whiteEventProb: 0.55,// 白技事件取得之基準機率
    spBudgetBase: 1500,  // 扣除固有／雜項後可用於支援卡白技的基準 SP 預算
    spPerBonus: 18,      // 每點技能 Pt 加成提供的額外 SP
    spPerRace: 2,        // 每 1% 競賽加成提供的額外 SP
    whiteSparkRate: 0.20,// 一般白技抽中白因子的基準機率
    goldSparkMult: 2.0,  // 購買金技後白因子抽中倍率（0.20 -> 0.40）
    dualT0Bonus: 0.25,   // 雙家系同時擁有 T0 白因子的額外偏好加權
    hintDiscounts: [0, 0.10, 0.20, 0.30, 0.35, 0.40], // Hint Lv 0..5 對應折扣
  };

  // =========================================================================
  // 2. 資料前處理：金轉白映射 + 修復事件覆蓋（保留全數 289 條金技路徑）
  // =========================================================================
  function parseCardEffects(effStr) {
    const out = {
      hintLv: 0,
      hintRate: 0,
      raceBonus: 0,
      skillPtBonus: 0,
      initBond: 0,
      trainingBonus: 0,
    };
    if (!effStr) return out;
    const mapping = [
      ['靈感Lv提升', 'hintLv'],
      ['靈感發生率提升', 'hintRate'],
      ['競賽加成', 'raceBonus'],
      ['技能Pt加成', 'skillPtBonus'],
      ['初期情誼量條提升', 'initBond'],
      ['訓練效果提升', 'trainingBonus'],
    ];
    const parts = effStr.split('|');
    for (const part of parts) {
      for (const [label, key] of mapping) {
        if (part.indexOf(label) !== -1) {
          const matches = part.match(/lv\d+=(\d+)/g);
          if (matches && matches.length) {
            let maxVal = 0;
            for (const m of matches) {
              const v = parseInt(m.split('=')[1], 10);
              if (v > maxVal) maxVal = v;
            }
            out[key] = maxVal;
          }
        }
      }
    }
    return out;
  }

  // =========================================================================
  // 3. 結構化條件語法樹（AST）一次性編譯（零正則漏判）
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
          // 保留非數值走位效果（如「迴避危險」：改變賽道 50% of the track）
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
        if (m) {
          atoms.push({ key: m[1], op: m[2], v: parseFloat(m[3]), raw: t });
        } else {
          atoms.push({ key: t, op: 'raw', v: 0, raw: t });
        }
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
      const stats = parseCardEffects(c.effects);
      const uniqueHintSet = new Set(c.hints || []);
      const rawEvents = c.events || [];

      // 修復事件順序覆蓋漏洞：依白技名合併金/白事件，永遠不因先出現白事件而丟失金事件！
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
        // 顯示名稱優先呈現金技名（不依賴 CSV 出現順序）
        rec.raw = rec.goldRaw || rec.whiteRaw || ev;
      }

      const mappedEvents = Array.from(mergedEvMap.values()).sort((a, b) =>
        (b.isGold - a.isGold) || a.white.localeCompare(b.white)
      );

      const cardObj = {
        id: String(c.id),
        name: c.name,
        title: c.title,
        fullName: `${c.name} [${c.title}]`,
        rarity: c.rarity,
        type: c.type,
        obtain: c.obtain,
        twDate: c.twDate,
        uniqueDesc: c.uniqueDesc,
        stats,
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
  // 4. 精確賽道幾何區間引擎 + 連續終盤加速重疊積分
  // =========================================================================
  function getDistanceType(dist) {
    if (dist <= 1400) return 1;      // 短距離
    if (dist <= 1800) return 2;      // 一哩
    if (dist <= 2400) return 3;      // 中距離
    return 4;                        // 長距離
  }

  /**
   * 取得賽道彎道／直線／上下坡區間。若為自訂賽道則從使用者設定自動合成一致幾何區間。
   */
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

    // 自訂賽道幾何合成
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
        if (delay === 0) {
          F = Math.max(D * 0.3, L - 250);
          // 終盤已在最終直線
        } else {
          F = Math.min(S - 160, L + delay);
        }
      } else {
        F = Math.min(S - 160, L + delay);
      }
      const cLen = Math.max(160, Math.min(300, S - F));
      const c3Start = Math.max(D * 0.25, F - cLen);
      const c2Start = Math.max(120, D * 0.15);
      if (track.lateStartZone === 'straight' && delay > 0) {
        // 直線起終盤：第3彎在終盤之後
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
      corners,
      outside,
      straights,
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
    const k = atom.key;
    const op = atom.op;
    const v = atom.v;

    if (k === 'corner') return op === '!=' ? corners : outside;
    if (k === 'corner_random') {
      const ix = corners.length + v - 5;
      return ix >= 0 && ix < corners.length ? [corners[ix]] : [];
    }
    if (k === 'all_corner_random') return corners;
    if (k === 'straight_random') return straights;
    if (k === 'phase_corner_random') {
      const u = phaseBounds[v], y = phaseBounds[v + 1];
      if (u == null || y == null) return [];
      return intersectIntervals(corners, [[u, y]]);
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
    return null; // 非空間區間條件
  }

  /**
   * 連續終盤加速窗口重疊積分：
   * k(x) = max(0, 1 - (L - x)/d) 若 x < L（進終盤前提早發動但接續到終盤）
   *      = max(0, 1 - (x - L)/W) 若 x >= L（進終盤後在有效加速段內發動）
   * 立即觸發技取首個可行點 x0；隨機觸發技在所有合法區間上求解析平均 E[k]。
   */
  function computeLateOverlap(runs, isRandom, L, d, W) {
    if (!runs || !runs.length) return 0;
    const effD = Math.max(10, d);
    const effW = Math.max(40, W || 100);

    if (!isRandom) {
      const x = runs[0][0];
      if (x < L) return Math.max(0, 1 - (L - x) / effD);
      return Math.max(0, 1 - (x - L) / effW);
    }

    const antideriv = (x) => {
      if (x <= L - effD) return 0;
      if (x < L) {
        const t = x - (L - effD);
        return (t * t) / (2 * effD);
      }
      if (x < L + effW) {
        const t = x - L;
        return effD / 2 + t - (t * t) / (2 * effW);
      }
      return (effD + effW) / 2;
    };

    let integral = 0;
    let totalLen = 0;
    for (const [l, r] of runs) {
      integral += antideriv(r) - antideriv(l);
      totalLen += r - l;
    }
    return totalLen > 1e-6 ? Math.max(0, Math.min(1, integral / totalLen)) : 0;
  }

  /**
   * 評估單一 AND 分支（支援靜態過濾、精確空間區間交集、9人制名次分佈與動態門檻可靠度）
   */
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

      // 排除純聯賽/妨害策略
      if (a.key === 'is_other_character_activate_advantage_skill' ||
          a.key.startsWith('running_style_temptation_opponent_count')) {
        return { ok: false, rel: 0, runs: [] };
      }

      // 1. 靜態硬性條件檢查（含能力值門檻）
      if (a.key in staticVars) {
        const fn = CMP_FN[a.op];
        if (fn && !fn(staticVars[a.key], a.v)) {
          return { ok: false, rel: 0, runs: [] };
        }
        if (a.key.startsWith('base_')) {
          notes.push(`需基礎屬性≥${a.v}`);
        }
        continue;
      }

      // 2. 精確賽道空間區間交集（自動判定 600m 終彎、無坡、非直線、777 等！）
      const atomWin = getAtomIntervals(a, geo);
      if (atomWin !== null) {
        runs = intersectIntervals(runs, atomWin);
        if (!runs.length) {
          return { ok: false, rel: 0, runs: [] };
        }
        if (a.key.endsWith('_random')) isRandom = true;
        continue;
      }

      // 3. 名次區間收集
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
        } else if (a.op === '>=') {
          reqLo = Math.max(reqLo, ((a.v - 1) / 9) * 100);
        } else if (a.op === '<=') {
          reqHi = Math.min(reqHi, (a.v / 9) * 100);
        }
        continue;
      }

      // 4. 動態觸發門檻可靠度模型
      if (a.key === 'post_number') {
        if (a.op === '<=' && a.v <= 3) rel *= 0.33;
        else if (a.op === '>=' && a.v >= 6) rel *= 0.44;
        else if (a.op === '==' && a.v === 7) rel *= 0.08;
      } else if (a.key === 'random_lot') {
        rel *= Math.max(0.05, Math.min(1.0, a.v / 100));
      } else if (a.key === 'popularity') {
        if (a.op === '>=' && a.v >= 4) rel *= 0.45;
        else if (a.op === '<=' && a.v <= 3) rel *= 0.55;
      } else if (a.key === 'running_style_count_same' && a.op === '<=' && a.v <= 1) {
        rel *= 0.25;
      } else if (a.key === 'running_style_count_same_rate' && a.op === '>=' && a.v >= 40) {
        rel *= 0.38;
      } else if (a.key === 'running_style_equal_popularity_one') {
        rel *= 0.35;
      } else if (a.key === 'same_skill_horse_count') {
        rel *= (a.v >= 5 ? 0.15 : 0.35);
      } else if (a.key === 'blocked_side_continuetime') {
        rel *= (a.v >= 2 ? 0.68 : 0.78);
      } else if (a.key === 'blocked_front_continuetime') {
        rel *= 0.52;
      } else if (a.key === 'overtake_target_time') {
        rel *= (a.v >= 2 ? 0.62 : 0.74);
      } else if (a.key === 'is_overtake' || (a.key === 'change_order_onetime' && a.op === '<')) {
        rel *= (style === 1 ? 0.55 : 0.84);
      } else if (a.key === 'change_order_onetime' && a.op === '>') {
        rel *= (style === 1 ? 0.72 : 0.68);
      } else if (a.key === 'distance_diff_top_float' && a.v <= 25) {
        rel *= (style <= 2 ? 0.85 : 0.45);
      } else if (a.key === 'distance_diff_top') {
        if (a.op === '<=' && a.v <= 5) rel *= (style <= 2 ? 0.82 : 0.42);
        else if (a.op === '<=' && a.v <= 10) rel *= (style <= 2 ? 0.82 : 0.58);
        else if (a.op === '>=' && a.v >= 20) rel *= (style === 4 ? 0.55 : style === 3 ? 0.32 : 0.05);
      } else if (a.key === 'distance_diff_rate') {
        rel *= (a.v >= 75 ? 0.65 : 0.78);
      } else if (a.key === 'compete_fight_count') {
        rel *= 0.68;
      } else if (a.key === 'activate_count_start') {
        rel *= (style === 1 ? 0.96 : 0.15);
      } else if (a.key === 'activate_count_middle') {
        rel *= 0.95;
      } else if (a.key === 'activate_count_all') {
        rel *= 0.88;
      } else if (a.key === 'infront_near_lane_time') {
        if (a.v >= 3) rel *= (style === 1 ? 0.45 : 0.90);
        else rel *= (style === 1 ? 0.52 : 0.88); // 避開力竭賽馬娘：領頭較少前方阻擋
      } else if (a.key === 'behind_near_lane_time') {
        rel *= (style === 4 ? 0.55 : 0.92);
      } else if (a.key === 'near_count') {
        rel *= 0.90;
      } else if (a.key === 'is_move_lane') {
        // 修復 lane==2 漏扣懲罰（靈巧步伐／輕快步伐）
        rel *= 0.62;
      } else if (a.key === 'is_badstart' && a.v === 0) {
        rel *= 0.88;
        notes.push('需無晚起跑');
      } else if (a.key === 'order_rate_out50_continue') {
        rel *= (style === 4 ? 0.84 : style === 3 ? 0.65 : 0.20);
      } else if (a.key === 'temptation_count' && a.v === 0) {
        rel *= 0.88;
      } else if (a.key === 'lastspurt' && a.v === 2) {
        rel *= (staminaMode === 'tight' ? 0.74 : 0.92);
      } else if (a.key === 'hp_per' && a.op === '<=') {
        rel *= (staminaMode === 'tight' ? 0.85 : staminaMode === 'normal' ? 0.65 : 0.45);
      } else if (a.key === 'is_surrounded') {
        rel *= 0.42;
      } else if (a.key === 'lane_type' && a.v === 0) {
        rel *= 0.72;
      }
    }

    // 5. 名次區間相容性檢查
    const band = STYLE_BANDS[style] || STYLE_BANDS[2];
    if (reqLo > 0 || reqHi < 100) {
      const overlapLo = Math.max(band.lo, reqLo);
      const overlapHi = Math.min(band.hi, reqHi);
      if (overlapHi <= overlapLo) {
        return { ok: false, rel: 0, runs: [] };
      }
      const coverage = (overlapHi - overlapLo) / (band.hi - band.lo);
      if (coverage < 0.12) {
        return { ok: false, rel: 0, runs: [] };
      }
      rel *= Math.min(1.0, 0.35 + 0.72 * coverage);
    }

    return { ok: true, rel: Math.min(1.0, rel), runs, isRandom, keys, rawSet, notes };
  }

  function evalExpr(branches, track, geo, style, staminaMode, statProfile) {
    let best = null;
    for (const atoms of branches) {
      const res = evalBranch(atoms, track, geo, style, staminaMode, statProfile);
      if (res.ok && (!best || res.rel > best.rel)) {
        best = res;
      }
    }
    return best;
  }

  /**
   * 評估單一 block（包含共享前置歷史 [pre] + 當前條件 body）
   */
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
      runs = runs
        .map(([l, r]) => [Math.max(earliestPre, l), r])
        .filter(([l, r]) => r > l + 1e-6);
      if (!runs.length) return null;
    }

    // 合併共享歷史可靠度與標籤（修復 滿腔鬥志 / 毫無保留的熱情 / 發揮本領 / 衝勁）
    const rel = Math.min(1.0, bodyRes.rel * (preRes ? preRes.rel : 1.0));
    const notes = Array.from(new Set([...(preRes ? preRes.notes : []), ...bodyRes.notes]));

    return {
      block,
      rel,
      runs,
      isRandom: bodyRes.isRandom,
      keys: bodyRes.keys,
      rawSet: bodyRes.rawSet,
      preKeys: preRes ? preRes.keys : new Set(),
      notes,
    };
  }

  /**
   * 幫單一已通過條件檢查的 block 計算分數、分類與標籤
   */
  function scoreSingleEvalBlock(skill, ev, track, geo, config, extra) {
    const style = config.style;
    const staminaMode = config.staminaMode || 'abundant';
    const sp = skill.sp || 170;
    const spFactor = Math.max(0.86, Math.min(1.36, 165 / Math.max(90, sp)));
    const block = ev.block;
    const effs = block.effects;
    const isMixedTarget = MIXED_TARGET_SELF_BUFF_IDS.has(skill.id);
    const isSelfTrade = SELF_TRADE_SKILL_IDS.has(skill.id);

    // 過濾純妨害、純負面技（但保留正面視野伴隨技如「跑法的訣竅○」與混合目標自增益技！）
    const hasPosBuff = effs.some(e =>
      e.value > 0 && (
        e.type.includes('速度') || e.type.includes('加速力') ||
        e.type.includes('上升') || e.type.includes('持久力') ||
        e.type.includes('集中力') || e.type.includes('起跑延遲') ||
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
        if (e.type === '速度上升') {
          greenPts += (e.value / 40) * 8.4;
          tags.push(`速度+${e.value}`);
        } else if (e.type === '力量上升') {
          const pWeight = (track.groundType === 2 || geo.D <= 1600) ? 4.8 : 4.2;
          greenPts += (e.value / 40) * pWeight;
          tags.push(`力量+${e.value}`);
        } else if (e.type === '意志力上升') {
          greenPts += (e.value / 40) * 3.8;
          tags.push(`意志+${e.value}`);
        } else if (e.type === '持久力上升') {
          const stWeight = staminaMode === 'tight' ? 6.8 : staminaMode === 'normal' ? 4.2 : 3.0;
          greenPts += (e.value / 40) * stWeight;
          tags.push(`耐力+${e.value}`);
        } else if (e.type === '智力上升') {
          greenPts += (e.value / 40) * 3.2;
          tags.push(`智力+${e.value}`);
        } else if (e.type === '增加暴衝機會' && e.value < 0) {
          greenPts += 1.4;
          tags.push('降暴衝');
        }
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
        } else if (e.type === '增強賽道移動速度' || e.type === '改變賽道') {
          laneVal += e.value;
        } else if (e.type === '提升集中力' || e.type === '降低起跑延遲') {
          startVal += 1;
        }
      }

      const rawSet = ev.rawSet;
      const keys = ev.keys;
      const effDurDist = 20 * dur * (geo.D / 1000);
      const lateWindow = 100;

      // B1. 加速技評分（以真實賽道幾何區間做連續積分，消除硬門檻誤判！）
      if (accelVal > 0) {
        category = '加速';
        const accelMag = (accelVal / 0.2) * Math.min(1.18, 0.88 + (dur / 3.0) * 0.30);
        let geomMult = 0.25;

        if (keys.has('phase_firstquarter_random') && rawSet.has('phase_firstquarter_random==2')) {
          geomMult = 1.34;
          isCoreAccel = true;
          tags.push('終盤1/8優良加速');
        } else if (keys.has('phase_firsthalf_random') && rawSet.has('phase_firsthalf_random==2')) {
          geomMult = 1.18;
          tags.push('終盤1/4有效加速');
        } else if (rawSet.has('infront_near_lane_time>=1') && rawSet.has('is_lastspurt==1')) {
          geomMult = 1.02;
          tags.push('汎用終盤加速＋防卡位');
        } else if (rawSet.has('phase==0') || keys.has('activate_count_start')) {
          category = '序盤';
          if (keys.has('activate_count_start')) {
            if (style === 1) {
              geomMult = 1.35;
              isCoreAccel = true;
              tags.push('領頭序盤必備加速');
            } else {
              geomMult = 0.15;
              isTrap = true;
              trapNote = '非領頭序盤極難湊齊3技發動';
              tags.push('領頭專用');
            }
          } else {
            geomMult = style === 1 ? 1.15 : style === 2 ? 0.78 : 0.42;
            tags.push('起跑加速搶位');
          }
        } else if (rawSet.has('phase_laterhalf_random==1')) {
          geomMult = 0.58;
          tags.push('中盤後半接續複合');
        } else if (
          keys.has('down_slope_random') || keys.has('up_slope_random') ||
          keys.has('is_finalcorner') || keys.has('is_lastspurt') ||
          rawSet.has('phase==2') || rawSet.has('phase>=2')
        ) {
          // 真實幾何區間連續積分（直滑／急降／登山家／王手／直線一口氣／發揮本領／無所迷惘／全力以赴／領先到底）
          const pot = computeLateOverlap(ev.runs, ev.isRandom, geo.L, effDurDist, lateWindow);
          geomMult = 1.56 * pot;
          if (pot >= 0.50) {
            isCoreAccel = true;
            if (keys.has('down_slope_random')) tags.push('下坡命中終盤核心加速');
            else if (keys.has('up_slope_random')) tags.push('上坡命中終盤核心加速');
            else if (rawSet.has('corner==0')) tags.push('直線起終盤最速加速');
            else if (keys.has('is_finalcorner')) {
              const delay = Math.max(0, Math.round(ev.runs[0][0] - geo.L));
              tags.push(delay <= 5 ? '終彎0m最速加速' : `終彎延遲${delay}m有效加速`);
            } else {
              tags.push('終盤即開核心加速');
            }
          } else if (pot >= 0.03) {
            if (keys.has('is_finalcorner')) {
              const delay = Math.max(0, Math.round(ev.runs[0][0] - geo.L));
              tags.push(`延遲${delay}m偏弱`);
            } else if (keys.has('down_slope_random') || keys.has('up_slope_random')) {
              tags.push(`坡道終盤命中率${Math.round(pot * 100)}%`);
            } else {
              tags.push('後期隨機加速');
            }
          } else {
            isTrap = true;
            if (keys.has('down_slope_random')) {
              trapNote = '本賽道下坡位置無法覆蓋終盤起點，加速無效';
              tags.push('賽道陷阱：下坡位置不對');
            } else if (keys.has('up_slope_random')) {
              trapNote = '本賽道上坡位置無法覆蓋終盤起點，加速無效';
              tags.push('賽道陷阱：上坡加速無效');
            } else if (rawSet.has('corner==0')) {
              trapNote = '終盤起點離直線過遠，加速延遲無效';
              tags.push('賽道陷阱：非直線起終盤');
            } else {
              trapNote = '終盤發動區間過晚，加速效益極低';
              tags.push('賽道陷阱：發動過晚');
            }
          }
        } else if (rawSet.has('phase_random==2') || keys.has('is_finalcorner_random')) {
          geomMult = geo.D <= 1600 ? 0.76 : 0.48;
          tags.push('後期隨機加速');
        } else {
          geomMult = 0.22;
          tags.push('加速區命中率低');
        }

        rawScore += 7.1 * accelMag * geomMult * ev.rel * spFactor;
      }

      // B2. 速度／現在速度評分（嚴格以當前分支 ev 判定時機，杜絕跨分支洩漏）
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
          if (allEarly) {
            category = '序盤';
            timingMult = style <= 2 ? 1.12 : 0.85;
            tags.push('序盤下坡搶位');
          } else if (bridgePot >= 0.18) {
            category = '接續';
            timingMult = 1.28 + Math.min(0.40, bridgePot * 0.75);
            tags.push('下坡跨終盤神級接續');
          } else if (ev.runs.some(([l]) => l >= geo.L)) {
            category = '終盤';
            timingMult = 1.10;
            tags.push('終盤下坡速度');
          } else {
            category = '中盤';
            timingMult = 0.98;
            tags.push('中盤下坡速度');
          }
        } else if (keys.has('up_slope_random')) {
          const bridgePot = computeLateOverlap(ev.runs, true, geo.L, effDurDist, 30);
          if (bridgePot >= 0.18) {
            category = '接續';
            timingMult = 1.25 + Math.min(0.25, bridgePot * 0.5);
            tags.push('上坡跨終盤接續');
          } else {
            category = '中盤';
            timingMult = 1.0;
            tags.push('上坡速度');
          }
        } else if (rawSet.has('phase_laterhalf_random==1')) {
          category = '接續';
          timingMult = 1.42;
          tags.push('中盤後半高機率接續');
        } else if (rawSet.has('corner_random==3')) {
          category = '中盤';
          const c3Bridge = computeLateOverlap(ev.runs, true, geo.L, effDurDist, 40);
          timingMult = c3Bridge >= 0.15 ? 1.24 : 1.08;
          tags.push(currVelVal > 0 ? '第3彎現在速壓線' : '第3彎速度');
        } else if (rawSet.has('phase_laterhalf_random==0') || rawSet.has('phase==0') || rawSet.has('phase_random==0')) {
          category = '序盤';
          timingMult = style <= 2 ? 1.12 : 0.85;
          tags.push('序盤搶位');
        } else if (
          rawSet.has('phase_random==1') || rawSet.has('phase_firsthalf_random==1') ||
          rawSet.has('phase==1') || keys.has('activate_count_middle') || rawSet.has('phase_corner_random==1')
        ) {
          category = '中盤';
          timingMult = style <= 2 ? 1.08 : 1.02;
          tags.push(currVelVal > 0 ? '中盤現在速' : '中盤推位');
        } else if (keys.has('all_corner_random') || keys.has('straight_random')) {
          category = '通用';
          timingMult = 1.06;
          tags.push(keys.has('all_corner_random') ? '彎道速度' : '直線速度');
        } else if (keys.has('distance_rate_after_random') || keys.has('activate_count_all')) {
          category = '後半';
          timingMult = currVelVal > 0 ? 1.12 : 0.96;
          tags.push(currVelVal > 0 ? '後半現在速不浪費' : '後半速度');
        } else if (rawSet.has('phase_firsthalf_random==2')) {
          category = '終盤';
          timingMult = currVelVal > 0 ? 1.06 : 0.62;
          tags.push(currVelVal > 0 ? '終盤前段現在速' : '終盤前段速度');
        } else if (keys.has('is_lastspurt') || keys.has('is_last_straight') || rawSet.has('remain_distance<=200') || rawSet.has('phase_firsthalf_random==3') || rawSet.has('phase_random==3')) {
          category = '末腳';
          timingMult = 0.98;
          if (targetVelVal >= 0.25 || currVelVal >= 0.25) tags.push('0.25高倍率末腳');
          else tags.push('終盤末腳');
        } else if (keys.has('is_finalcorner') || keys.has('is_finalcorner_random')) {
          category = '終盤';
          timingMult = 0.86;
          tags.push('最終彎道速度');
        } else {
          category = '通用';
          timingMult = 1.0;
        }

        if (targetVelVal >= 0.25 && category === '中盤') tags.push('0.25超值強速');
        if (sp <= 130 && velArea >= 1.0) tags.push(`${sp}SP超高性價比`);

        const velScore = Math.min(9.4, 5.45 * velArea * timingMult * ev.rel * spFactor);
        rawScore += velScore;
      }

      // B3. 回復技加分／扣體懲罰（精確判斷 777 與終盤回復時機）
      if (healVal > 0) {
        const earliestTrigger = ev.runs.length ? ev.runs[0][0] : 0;
        const isLateHeal =
          earliestTrigger >= geo.L - 1 ||
          rawSet.has('phase>=2') || rawSet.has('phase==2') ||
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
          // 如「可疑的作戰」：特殊機率型大幅扣耐高風險陷阱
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

      // B4. 起跑集中力＆走位技（伴隨效果給予合理小加成，不因主分 > 0 而丟棄）
      if (startVal > 0 && rawScore === 0) {
        category = '起跑';
        rawScore = (style === 1 ? 6.5 : 4.2) * spFactor;
        tags.push('防晚起跑');
      }
      if (laneVal > 0) {
        if (rawScore === 0) {
          category = '走位';
          rawScore = 3.8 * ev.rel * spFactor;
          tags.push('變道防卡位');
        } else {
          rawScore += 0.25 * ev.rel;
        }
      }
    }

    return { rawScore, category, isTrap, trapNote, isCoreAccel, tags, rel: ev.rel };
  }

  /**
   * 完整技能評分（支援兩段聯動技、條件備援混合期望、共用歷史前置、精確區間）
   */
  function scoreSkill(skill, track, config, _geo) {
    const style = config.style;
    const staminaMode = config.staminaMode || 'abundant';
    const innateSet = new Set(config.innateSkills || []);
    const statProfile = config.statProfile || { base_speed: 1400, base_power: 1250, base_wiz: 1200 };
    const geo = _geo || resolveTrackGeometry(track);
    const programs = skill._compiled || compileSkillProgram(skill);
    if (!programs.length) return null;

    let scored = null;

    // 1. 兩段聯動技（如「擅長切換」先減速再加速、「未雨綢繆」雙段加速）
    if (programs.length === 2 && programs[1].isFollowUp) {
      const ev0 = evalCompiledBlock(programs[0], track, geo, style, staminaMode, statProfile);
      const ev1 = ev0 ? evalCompiledBlock(programs[1], track, geo, style, staminaMode, statProfile) : null;
      if (ev0 && ev1) {
        let stage1NegArea = 0;
        let stage1PosBonus = 0;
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
          stage1NegArea,
          stage1PosBonus,
          allowStage1Neg: true,
        });
      }
    } else {
      // 2. 評估所有可行 block（支援條件強化 || 備援保底混合期望，例如「捕捉」、「投機取巧」）
      const validBlocks = [];
      for (const blk of programs) {
        if (blk.isFollowUp) continue;
        const ev = evalCompiledBlock(blk, track, geo, style, staminaMode, statProfile);
        if (!ev) continue;
        const sc = scoreSingleEvalBlock(skill, ev, track, geo, config, null);
        if (sc) validBlocks.push({ ev, sc });
      }
      if (!validBlocks.length) return null;

      if (validBlocks.length >= 2 && validBlocks[0].ev.rel < 0.96) {
        const b0 = validBlocks[0];
        const b1 = validBlocks[1];
        const p0 = b0.ev.rel;
        // 若兩區塊為互斥條件（例如 投機取巧：人氣<=3 15% || 人氣>=4 30%），相加機率混合；否則為強條件||保底
        const mutuallyExclusive =
          (b0.ev.rawSet.has('popularity<=3') && b1.ev.rawSet.has('popularity>=4')) ||
          (b0.ev.rawSet.has('popularity>=4') && b1.ev.rawSet.has('popularity<=3'));
        const mixRaw = mutuallyExclusive
          ? (b0.sc.rawScore + b1.sc.rawScore)
          : (b0.sc.rawScore + (1 - p0) * (b1.sc.rawScore / Math.max(0.05, b1.ev.rel)) * b1.ev.rel);
        const effRel = mutuallyExclusive
          ? Math.min(1.0, b0.ev.rel + b1.ev.rel)
          : Math.min(1.0, p0 + (1 - p0) * b1.ev.rel);
        scored = {
          ...b0.sc,
          rawScore: mixRaw,
          rel: effRel,
          tags: Array.from(new Set([...b0.sc.tags, '含備援發動'])),
        };
      } else {
        scored = validBlocks[0].sc;
      }
    }

    if (!scored) return null;

    let finalScore = Math.min(10.0, Math.round(scored.rawScore * 10) / 10);
    const isInnate = innateSet.has(skill.name);
    let tier = 'T3';
    if (scored.isTrap) {
      finalScore = Math.min(finalScore, 1.5);
      tier = 'TRAP';
    } else if (isInnate) {
      finalScore = Math.round(finalScore * 0.42 * 10) / 10;
      tier = 'INNATE';
      scored.tags.unshift('本體自帶（僅省SP減費）');
    } else if (finalScore >= 7.6) {
      tier = 'T0';
    } else if (finalScore >= 5.8) {
      tier = 'T1';
    } else if (finalScore >= 4.0) {
      tier = 'T2';
    } else {
      tier = 'T3';
    }

    return {
      id: skill.id,
      name: skill.name,
      sp: skill.sp || 170,
      desc: skill.desc,
      cond: skill.cond,
      category: scored.category,
      score: finalScore,
      tier,
      isTrap: scored.isTrap,
      trapNote: scored.trapNote,
      isInnate,
      isCoreAccel: Boolean(scored.isCoreAccel && !isInnate && !scored.isTrap),
      rel: Math.round(scored.rel * 100),
      tags: Array.from(new Set(scored.tags)).slice(0, 4),
    };
  }

  function evaluateAllSkills(db, track, config) {
    const geo = resolveTrackGeometry(track);
    const scoredList = [];
    const scoreMap = new Map();
    const trapList = [];
    const allEvaluatedMap = new Map();

    for (const s of db.normalSkills) {
      const hasCard = db.hintCardIndex.has(s.name) || db.eventCardIndex.has(s.name);
      if (!hasCard && !(config.innateSkills || []).includes(s.name)) continue;

      const res = scoreSkill(s, track, config, geo);
      if (!res) continue;

      allEvaluatedMap.set(res.name, res);
      if (res.isTrap) {
        trapList.push(res);
        scoreMap.set(res.name, res);
      } else if (res.score >= 2.0 || res.isInnate) {
        scoredList.push(res);
        scoreMap.set(res.name, res);
      }
    }

    scoredList.sort((a, b) => b.score - a.score || a.sp - b.sp || a.id.localeCompare(b.id));
    trapList.sort((a, b) => a.sp - b.sp || a.id.localeCompare(b.id));

    const coreTargets = scoredList
      .filter(s => !s.isInnate && !s.isTrap && s.score >= 6.8)
      .slice(0, 16);

    return { scoredList, scoreMap, allEvaluatedMap, trapList, coreTargets, geometry: geo };
  }

  // =========================================================================
  // 5. 支援卡單卡評分（同步提供廣度分 + 機率期望白因子單卡分）
  // =========================================================================
  function evaluateAllCards(db, skillEval, config) {
    const scoreMap = skillEval.scoreMap;
    const fp = { ...DEFAULT_FARMING_PARAMS, ...(config && config.farmingParams) };
    const results = [];

    for (const card of db.cards) {
      const goodHints = [];
      const badHints = [];
      let hintScoreSum = 0;

      for (const h of card.hints) {
        const s = scoreMap.get(h);
        if (s && !s.isTrap && s.score >= 3.2) {
          goodHints.push(s);
          hintScoreSum += s.score;
        } else {
          badHints.push({ name: h, reason: s && s.isTrap ? s.trapNote : '非本賽道/跑法有效技' });
        }
      }
      goodHints.sort((a, b) => b.score - a.score);

      const goodEvents = [];
      let evtScoreSum = 0;
      const hintNames = new Set(goodHints.map(x => x.name));

      for (const ev of card.mappedEvents) {
        const s = scoreMap.get(ev.white);
        if (s && !s.isTrap && s.score >= 3.5) {
          const alreadyHint = hintNames.has(ev.white);
          const mult = alreadyHint ? (ev.isGold ? 0.35 : 0.15) : (ev.isGold ? 1.05 : 0.72);
          const pts = s.score * mult;
          evtScoreSum += pts;
          goodEvents.push({
            raw: ev.raw,
            white: ev.white,
            isGold: ev.isGold,
            hasWhiteEvent: ev.hasWhiteEvent,
            rareSp: ev.rareSp,
            skillScore: s.score,
            tier: s.tier,
            alreadyHint,
            contrib: Math.round(pts * 10) / 10,
          });
        }
      }

      const poolSize = card.hints.length;
      const hitRatio = poolSize > 0 ? goodHints.length / poolSize : 0;
      const st = card.stats;

      const hintEngineMult = 1.0
        + st.hintLv * 0.085
        + st.hintRate * 0.0052
        + st.skillPtBonus * 0.03
        + st.raceBonus * 0.0035;

      const purityMult = poolSize > 0 ? (0.72 + 0.38 * hitRatio) : 0.8;
      const totalScore = Math.round(((hintScoreSum * purityMult) + evtScoreSum) * hintEngineMult * 10) / 10;

      // 單卡每招靈感取得機率（Poisson 模型：n_c 越大越稀釋，靈感率越高越穩）
      const lambda = fp.lambdaBase * (1 + st.hintRate / 100);
      const hintProbPerSkill = poolSize > 0 ? (1 - Math.exp(-lambda / poolSize)) : 0;
      const effHintLv = Math.min(5, 1 + st.hintLv);
      const pg = fp.goldEventProb / Math.max(1, card.allGoldEventCount);
      const pw = fp.whiteEventProb / Math.max(1, card.allWhiteEventCount / 2);

      // 快速計算單卡獨立期望白因子價值（供期望值排序參考）
      let singleExpected = 0;
      const seenEv = new Set();
      for (const h of card.hints) {
        const s = scoreMap.get(h);
        if (!s || s.isTrap) continue;
        const u = s.score * (s.isCoreAccel ? 1.85 : 1.0);
        singleExpected += u * fp.whiteSparkRate * hintProbPerSkill;
        seenEv.add(h);
      }
      for (const ev of card.mappedEvents) {
        const s = scoreMap.get(ev.white);
        if (!s || s.isTrap) continue;
        const u = s.score * (s.isCoreAccel ? 1.85 : 1.0);
        const hAlready = seenEv.has(ev.white) ? hintProbPerSkill : 0;
        const pWhite = ev.hasWhiteEvent ? pw : 0;
        const pGold = ev.isGold ? pg : 0;
        const pAny = 1 - (1 - hAlready) * (1 - pWhite) * (1 - pGold);
        const addedBase = Math.max(0, pAny - hAlready) * fp.whiteSparkRate;
        const addedGold = pGold * fp.whiteSparkRate * (fp.goldSparkMult - 1);
        singleExpected += u * (addedBase + addedGold);
      }

      results.push({
        card,
        totalScore,
        expectedScore: Math.round(singleExpected * 100) / 100,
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

  // =========================================================================
  // 6. 機率期望白因子 + SP 預算凹性背包評估器（v2 核心演算法）
  // =========================================================================
  function createExpectedSparkModel(cardEvals, skillEval, options) {
    const fp = { ...DEFAULT_FARMING_PARAMS, ...(options && options.farmingParams) };
    const S = skillEval.scoredList;
    const N = S.length;
    const ix = new Map(S.map((s, i) => [s.name, i]));
    const coreSet = new Set(skillEval.coreTargets.map(x => x.name));
    const extraWeights = options && options.extraWeights ? options.extraWeights : null;

    const w = new Float64Array(N);
    const gb = new Float64Array(N);
    const baseCost = new Float64Array(N);
    const upCost = new Float64Array(N);
    const isCore = new Uint8Array(N);

    for (let i = 0; i < N; i++) {
      const sk = S[i];
      const wMult = extraWeights && extraWeights.has(sk.name) ? extraWeights.get(sk.name) : 1.0;
      w[i] = sk.score * (sk.isCoreAccel ? 1.85 : 1.0) * wMult;
      gb[i] = sk.tier === 'T0' ? fp.dualT0Bonus : 0;
      baseCost[i] = sk.sp || 170;
      isCore[i] = coreSet.has(sk.name) ? 1 : 0;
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

    // 預配置無 GC 緩衝區，確保數萬次評估仍 <10ms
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

    function evalExpected(nonFriendEvals, friendEval, otherProbs, wantDetails) {
      gen++;
      let budget = fp.spBudgetBase;
      let nActive = 0;
      let nPack = 0;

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
        const j = nPack++;
        pAmt[j] = units;
        pPrice[j] = sp;
        pInc[j] = gain;
        pIdx[j] = i;
        const effW = otherProbs ? w[i] * (1 - (1 - gb[i]) * otherProbs[i]) : w[i];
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
      let val = 0;
      let sparks = 0;
      let coreSparks = 0;

      for (let r = 0; r < nPack && left > 1e-8; r++) {
        const j = pOrd[r];
        const i = pIdx[j];
        const amt = Math.min(pAmt[j], left / pPrice[j]);
        const p = pInc[j] * amt;
        left -= amt * pPrice[j];
        probOut[i] += p;
        const effW = otherProbs ? w[i] * (1 - (1 - gb[i]) * otherProbs[i]) : w[i];
        val += p * effW;
        sparks += p;
        if (isCore[i]) coreSparks += p;
      }

      // 輕度屬性平衡護欄（防止 4~5 張同屬性卡導致種馬實戰訓練崩盤）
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
        rawExpectedValue: Math.round(val * 100) / 100,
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

    function computeUnionMetrics(deckAEvals, deckBEvals, friendEval) {
      const a = evalExpected(deckAEvals, friendEval, null, true);
      const b = evalExpected(deckBEvals, friendEval, null, true);
      let unionVal = 0;
      let unionCoreP = 0;
      let unionTotalSparks = 0;
      for (let i = 0; i < N; i++) {
        const pa = a.P[i];
        const pb = b.P[i];
        const u = pa + pb - pa * pb;
        unionVal += w[i] * (u + gb[i] * pa * pb);
        unionTotalSparks += u;
        if (isCore[i]) unionCoreP += u;
      }
      return {
        unionExpectedValue: Math.round(unionVal * 100) / 100,
        unionCoreExpected: Math.round(unionCoreP * 100) / 100,
        unionTotalSparks: Math.round(unionTotalSparks * 100) / 100,
        a,
        b,
      };
    }

    return { S, N, ix, w, gb, isCore, evalExpected, computeUnionMetrics };
  }

  // =========================================================================
  // 7. 組合評估器 + 共享嚴格合法性合約（Shared Feasibility Contract）
  // =========================================================================
  function evaluateDeckCombo(cardEvals, friendCardEval, skillEval, extraWeights, expectedModel) {
    // 依 card.id 正規化排序，避免浮點數加總順序差異
    const sortedNonFriend = cardEvals.slice().sort((a, b) => a.card.id.localeCompare(b.card.id));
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
      } else if (rec.evtGold) {
        coverageScore += wBase * 1.05;
      } else if (rec.evtWhite) {
        coverageScore += wBase * 0.78;
      }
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

    return {
      total,
      coverageScore: Math.round(coverageScore * 10) / 10,
      qualityBonus: Math.round(qualityBonus * 10) / 10,
      balancePenalty,
      expectedValue: expMetrics ? expMetrics.expectedValue : null,
      expectedSparks: expMetrics ? expMetrics.expectedSparks : null,
      expectedCoreSparks: expMetrics ? expMetrics.expectedCoreSparks : null,
      spBudget: expMetrics ? expMetrics.spBudget : null,
      spSpent: expMetrics ? expMetrics.spSpent : null,
      spNeeded: expMetrics ? expMetrics.spNeeded : null,
      cards: allEvals,
      nonFriendCards: sortedNonFriend,
      friendCard: friendCardEval,
      skillSources,
      typeCounts,
      hitCores,
      missCores,
      coveredSkillCount: skillSources.size,
    };
  }

  /**
   * 判斷一張卡是否能提供指定技能（檢查原始提示＋合併事件，不受分數門檻截斷，保證低分釘選技仍可解）
   */
  function cardProvidesSkill(card, skillName) {
    if (card.hints.includes(skillName)) return true;
    for (const ev of card.mappedEvents) {
      if (ev.white === skillName) return true;
    }
    return false;
  }

  /**
   * 共享嚴格合法性前處理（單套、雙套互補、配卡體檢全面共用）
   */
  function resolveFeasibilityContext(cardEvals, options) {
    const evalById = new Map(cardEvals.map(ce => [ce.card.id, ce]));
    const excludeCardIds = new Set((options.excludeCardIds || []).map(String));
    const excludeCharaNames = new Set(options.excludeCharaNames || []);
    const useBox = Boolean(options.useBox);
    // 強制 owned 與 excludeCardIds 互斥
    const ownedSet = useBox
      ? new Set((options.ownedCardIds || []).map(String).filter(id => !excludeCardIds.has(id)))
      : null;
    const allowBorrow = Boolean(options.allowBorrow);
    const borrowCap = useBox ? (allowBorrow ? 1 : 0) : 0;
    const allowSR = options.allowSR !== false;
    const allowR = Boolean(options.allowR);

    let friendCardEval = null;
    let friendIsBorrowed = false;
    let friendWarning = null;

    if (options.friendCardId) {
      const fid = String(options.friendCardId);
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

    // 移除舊版 totalScore > 8 的武斷門檻！任何合法卡都允許參與求解（特別保護小卡庫與釘選技）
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

    // 精確計算可組出之最多不同角色數（修復同名卡導致 0 解卻無警告的 Bug）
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
      evalById,
      excludeCardIds,
      excludeCharaNames,
      useBox,
      ownedSet,
      allowBorrow,
      borrowCap,
      remBorrowCap,
      allowSR,
      allowR,
      friendCardEval,
      friendIsBorrowed,
      friendWarning,
      slotCount,
      legalItems,
      maxDistinctNonFriend,
    };
  }

  // =========================================================================
  // 8. 全卡池 Exact Branch-and-Bound 全域最優求解器（含硬釘選位元遮罩與多樣性）
  // =========================================================================
  function compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, slotCount, remBorrowCap, pinnedSkills) {
    const types = new Map();
    const chars = new Map();
    const skillIx = new Map();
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

    // 硬釘選位元遮罩（支援至多 30 個同時釘選技能；若友人卡已覆蓋則自動滿足）
    const activePins = [];
    const friendPinMask = [];
    const pinList = Array.from(new Set(pinnedSkills || []));
    for (const skName of pinList) {
      if (friendCardEval && cardProvidesSkill(friendCardEval.card, skName)) continue;
      activePins.push(skName);
    }
    const pinCount = Math.min(30, activePins.length);
    const fullPinMask = pinCount > 0 ? ((1 << pinCount) - 1) : 0;

    const list = legalItems.map(it => {
      const ce = it.ce;
      const st = ce.card.stats;
      let pMask = 0;
      for (let p = 0; p < pinCount; p++) {
        if (cardProvidesSkill(ce.card, activePins[p])) pMask |= (1 << p);
      }
      return {
        it,
        id: ce.card.id,
        ty: getIdx(types, ce.card.type),
        ch: getIdx(chars, ce.card.name),
        br: it.isBorrow ? 1 : 0,
        vec: encodeCard(ce),
        pMask,
        q: st.hintLv * 1.5 + st.hintRate * 0.06 + st.skillPtBonus * 0.8 + st.raceBonus * 0.12 + (ce.hitRatio - 0.5) * 4.5,
      };
    });

    const M = skillIx.size;
    const N = list.length;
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
      const wMult = (extraWeights && extraWeights.has(name) ? extraWeights.get(name) : 1.0);
      const u = b * (sk.isCoreAccel ? 1.85 : 1.0) * wMult;

      const valFn = (a) => (a & 3)
        ? u * (1 + ((a & 3) >= 2 && b >= 6.8 ? 0.22 : 0) + ((a & 3) >= 3 && b >= 7.6 ? 0.06 : 0) + ((a & 4) ? 0.18 : 0))
        : u * ((a & 4) ? 1.05 : ((a & 8) ? 0.78 : 0));

      baseVal += valFn(init[j]);
      for (let a = 0; a < 16; a++) {
        for (let mi = 0; mi < MODES.length; mi++) {
          const m = MODES[mi];
          const z = a + 16 * m;
          const ns = ((a | m) & 12) | Math.min(3, (a & 3) + (m & 1));
          nextState[z] = ns;
          delta[j * 256 + z] = valFn(ns) - valFn(a);
        }
      }
      // 計算超集合上包絡 U(t, m) = max_{t' >= t} Δ(t', m)，保證數學上嚴格可容許（絕不誤剪全域最優解）
      for (let a = 0; a < 16; a++) {
        for (let mi = 0; mi < MODES.length; mi++) {
          const m = MODES[mi];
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
      for (let k = 0; k < x.vec.length; k++) {
        const [j, m] = x.vec[k];
        s += ub[j * 256 + 16 * m + init[j]];
      }
      x.singleUb = s;
    }
    list.sort((a, b) => b.singleUb - a.singleUb || a.id.localeCompare(b.id));

    const off = new Uint32Array(N + 1);
    const vArr = [];
    const pArr = [];
    const qu = new Float64Array(N);
    const ch = new Uint16Array(N);
    const ty = new Uint8Array(N);
    const br = new Uint8Array(N);
    const pm = new Int32Array(N);

    for (let i = 0; i < N; i++) {
      const x = list[i];
      off[i] = vArr.length;
      for (let k = 0; k < x.vec.length; k++) {
        vArr.push(x.vec[k][0]);
        pArr.push(256 * x.vec[k][0] + 16 * x.vec[k][1]);
      }
      qu[i] = x.q;
      ch[i] = x.ch;
      ty[i] = x.ty;
      br[i] = x.br;
      pm[i] = x.pMask;
    }
    off[N] = vArr.length;

    const feats = Uint16Array.from(vArr);
    const ptr = Uint32Array.from(pArr);
    const numChars = chars.size;
    const numTypes = Math.max(8, types.size + 1);

    const addInto = (state, i) => {
      for (let j = off[i]; j < off[i + 1]; j++) {
        const k = feats[j];
        state[k] = nextState[(ptr[j] & 255) + state[k]];
      }
    };
    const calcGain = (state, i, table) => {
      let g = qu[i];
      for (let j = off[i]; j < off[i + 1]; j++) {
        g += table[ptr[j] + state[feats[j]]];
      }
      return g;
    };

    return {
      N, M, K: slotCount, remBorrowCap, fullPinMask, activePins,
      list, init, baseVal, qu, ch, ty, br, pm, numChars, numTypes,
      delta, ub, addInto, calcGain,
    };
  }

  /**
   * 執行單次 Exact Branch-and-Bound（可傳入 forbiddenSets 確保與已找到的方案至少相差 2 張卡！）
   */
  function solveExactBnB(C, forbiddenSets, maxNodes) {
    const { N, M, K, remBorrowCap, fullPinMask, list, init, baseVal, ch, ty, br, pm, numChars, numTypes, delta, ub, addInto, calcGain } = C;
    if (K <= 0 || N < K) return null;

    // 快速前置檢查：全體合法卡的釘選聯集是否覆蓋 fullPinMask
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

    let bestRounded = -Infinity;
    let bestRaw = -Infinity;
    let bestChosen = null;
    let nodes = 0;
    let truncated = false;

    states[0].set(init);
    for (let i = 0; i < N; i++) seq[0][i] = i;

    function visit(d, n, borr, raw, pen, pinMask) {
      if (++nodes > nodeLimit) { truncated = true; return; }
      const need = K - d;
      const cur = states[d];
      const dest = states[d + 1];
      const ar = seq[d];
      const ord = ordBuf[d];
      const g = gainBuf[d];
      const b = boundBuf[d];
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
          // 檢查多樣性限制（與既有解最多重疊 K - 2 張卡）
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
        while (j > 0 && b[ord[j - 1]] < h) {
          ord[j] = ord[j - 1];
          j--;
        }
        ord[j] = i;
      }

      if (need === 1 || L < need) return;

      // 後綴釘選遮罩剪枝（若剩餘所有候選卡的聯集都湊不齊缺漏釘選技，立即剪枝！）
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

        // 動態讀取最新 bestRounded，使上層分支能即時剪枝！
        const threshold = bestRounded === -Infinity ? -Infinity : (bestRounded + 0.05 - 1e-8);
        let topBound = raw - pen;
        for (let j = a; j < a + need; j++) topBound += b[ord[j]];
        if (topBound < threshold) break;

        const i = ord[a];
        const t = ty[i];
        const newPen = Math.max(pen, typeCounts[t] === 2 ? 3 : typeCounts[t] >= 3 ? 12 : 0);
        let childBound = raw + g[i] - newPen;
        let r = need - 1;
        let borrowUsed = borr + br[i];

        for (let j = a + 1; j < L && r > 0; j++) {
          const y = ord[j];
          if (ch[y] === ch[i] || borrowUsed + br[y] > remBorrowCap) continue;
          childBound += b[y];
          borrowUsed += br[y];
          r--;
        }
        if (r > 0 || childBound < threshold) continue;

        dest.set(cur);
        addInto(dest, i);
        chosen[d] = i;
        busyChar[ch[i]] = 1;
        typeCounts[t]++;

        for (let j = a + 1; j < L; j++) child[j - a - 1] = ord[j];
        visit(d + 1, L - a - 1, borr + br[i], raw + g[i], newPen, pinMask | pm[i]);

        busyChar[ch[i]] = 0;
        typeCounts[t]--;
      }
    }

    visit(0, N, 0, baseVal, 0, 0);
    if (!bestChosen) return null;

    const pickedItems = Array.from(bestChosen, idx => list[idx].it);
    return {
      indices: bestChosen,
      items: pickedItems,
      score: bestRounded,
      nodes,
      certified: !truncated,
    };
  }

  // =========================================================================
  // 9. 主推薦配卡求解器（支援雙模式：v2 白因子期望值 / 全卡池 Exact B&B）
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

    const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);

    // 決定實際可組出的張數（若卡庫不同角色不足 slotCount，回傳明確警告並組滿現有最大張數）
    const targetK = Math.min(slotCount, maxDistinctNonFriend);
    const warnings = [];
    if (friendWarning) warnings.push(friendWarning);
    if (maxDistinctNonFriend < slotCount) {
      warnings.push(`可用不同角色卡僅 ${maxDistinctNonFriend} 種（不足 ${slotCount} 格），建議放寬卡庫或開啟好友租借格。`);
    }

    // 檢查釘選技能是否皆有合法持有卡
    const unpinnedImpossible = [];
    const activePins = [];
    for (const skName of pinnedSkills) {
      if (friendCardEval && cardProvidesSkill(friendCardEval.card, skName)) continue;
      const hasHolder = legalItems.some(it => cardProvidesSkill(it.ce.card, skName));
      if (!hasHolder) unpinnedImpossible.push(skName);
      else activePins.push(skName);
    }
    if (unpinnedImpossible.length) {
      warnings.push(`已釘選的「${unpinnedImpossible.join('、')}」在目前可用卡池中無合法支援卡，已略過不可達成之釘選。`);
    }

    // 編譯全卡池 Exact B&B（用於 coverage 模式直接求解，也用於 expected 模式提供硬釘選可行種子！）
    const bnbCtx = compileCoverageBnB(
      legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, activePins
    );

    const formatDeckResult = (items, certified) => {
      const ev = evaluateDeckCombo(items.map(x => x.ce), friendCardEval, skillEval, extraWeights, expectedModel);
      const borrowedIds = items.filter(x => x.isBorrow).map(x => x.ce.card.id);
      if (friendIsBorrowed && friendCardEval) borrowedIds.push(friendCardEval.card.id);
      return {
        ...ev,
        borrowedIds,
        objectiveMode,
        certified: Boolean(certified),
      };
    };

    // --- 模式 B：全卡池 Exact Branch-and-Bound 全域最優（序列多樣性 Top-N） ---
    if (objectiveMode === 'coverage') {
      const decks = [];
      const forbiddenSets = [];

      for (let r = 0; r < topN; r++) {
        let sol = solveExactBnB(bnbCtx, forbiddenSets, 120000);
        // 若嚴格多樣性 (overlap <= K-2) 找不到更多方案，則停止（不塞入高度雷同偽方案）
        if (!sol && r === 0 && activePins.length > 0) {
          // 釘選組合互相衝突（例如同一角色或超過卡槽上限），回報明確警告並退回軟加權求解
          warnings.push(`釘選組合「${activePins.join('、')}」因同角色或卡槽衝突無法同時滿足，已自動改以高權重近似最佳解。`);
          for (const skName of activePins) {
            extraWeights.set(skName, (extraWeights.get(skName) || 1.0) * 3.5);
          }
          const softCtx = compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, []);
          sol = solveExactBnB(softCtx, [], 120000);
          if (sol) {
            decks.push(formatDeckResult(sol.items, sol.certified));
          }
          break;
        }
        if (!sol) break;

        decks.push(formatDeckResult(sol.items, sol.certified));
        const mask = new Uint8Array(bnbCtx.N);
        for (let k = 0; k < sol.indices.length; k++) mask[sol.indices[k]] = 1;
        forbiddenSets.push(mask);
      }

      return {
        decks,
        friendIsBorrowed,
        objectiveMode,
        warning: warnings.length ? warnings.join(' ') : null,
      };
    }

    // --- 模式 A：v2 機率期望白因子＋SP 預算模型（硬釘選保護＋多樣性 Top-N） ---
    // 建構高品質候選池（自有 Top 40 + 租借 Top 24 + 每個核心技最高機率持有卡 + 所有釘選技持有卡）
    const pinCount = activePins.length;
    const itemPinMask = new Map();
    const fullPinMask = pinCount > 0 ? ((1 << Math.min(30, pinCount)) - 1) : 0;

    for (const it of legalItems) {
      let m = 0;
      for (let p = 0; p < Math.min(30, pinCount); p++) {
        if (cardProvidesSkill(it.ce.card, activePins[p])) m |= (1 << p);
      }
      itemPinMask.set(it.ce.card.id, m);
    }

    const ownedSorted = legalItems
      .filter(it => !it.isBorrow)
      .sort((a, b) => b.ce.expectedScore - a.ce.expectedScore || b.ce.totalScore - a.ce.totalScore || a.ce.card.id.localeCompare(b.ce.card.id));
    const borrowSorted = legalItems
      .filter(it => it.isBorrow)
      .sort((a, b) => b.ce.expectedScore - a.ce.expectedScore || b.ce.totalScore - a.ce.totalScore || a.ce.card.id.localeCompare(b.ce.card.id));

    const candMap = new Map();
    for (const it of ownedSorted.slice(0, 42)) candMap.set(it.ce.card.id, it);
    for (const it of borrowSorted.slice(0, 24)) candMap.set(it.ce.card.id, it);

    // 確保每個核心技與釘選技的最佳單卡（依期望機率）進入候選池
    const anchorSkills = [...skillEval.coreTargets.map(s => s.name), ...activePins];
    for (const skName of anchorSkills) {
      for (const bucket of [ownedSorted, borrowSorted]) {
        let added = 0;
        for (const it of bucket) {
          if (cardProvidesSkill(it.ce.card, skName)) {
            candMap.set(it.ce.card.id, it);
            if (++added >= 2) break;
          }
        }
      }
    }

    // 取得 Exact B&B 最佳覆蓋解作為必合法種子（同時驗證硬釘選可行性）
    let exactSeed = solveExactBnB(bnbCtx, [], 80000);
    let enforceHardPins = fullPinMask !== 0;
    if (!exactSeed && enforceHardPins) {
      warnings.push(`釘選組合「${activePins.join('、')}」因同角色或卡槽衝突無法同時滿足，已自動改以高權重近似最佳解。`);
      enforceHardPins = false;
      for (const skName of activePins) {
        extraWeights.set(skName, (extraWeights.get(skName) || 1.0) * 3.5);
      }
      const softCtx = compileCoverageBnB(legalItems, friendCardEval, skillEval, extraWeights, targetK, remBorrowCap, []);
      exactSeed = solveExactBnB(softCtx, [], 80000);
    }
    if (exactSeed) {
      for (const it of exactSeed.items) candMap.set(it.ce.card.id, it);
    }

    const candPool = Array.from(candMap.values());

    const isLegalDeck = (arr, forbiddenIdSets) => {
      if (arr.length !== targetK) return false;
      let borrowCnt = 0;
      const names = new Set();
      let pMask = 0;
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (it.isBorrow && ++borrowCnt > remBorrowCap) return false;
        if (names.has(it.ce.card.name)) return false;
        names.add(it.ce.card.name);
        if (enforceHardPins) pMask |= (itemPinMask.get(it.ce.card.id) || 0);
      }
      if (enforceHardPins && (pMask & fullPinMask) !== fullPinMask) return false;
      if (forbiddenIdSets && forbiddenIdSets.length) {
        for (let u = 0; u < forbiddenIdSets.length; u++) {
          const fs = forbiddenIdSets[u];
          let ov = 0;
          for (let i = 0; i < arr.length; i++) if (fs.has(arr[i].ce.card.id)) ov++;
          if (ov > targetK - 2) return false;
        }
      }
      return true;
    };

    const scoreExpDeck = (arr) => expectedModel.evalExpected(arr.map(x => x.ce), friendCardEval, null, false);

    // 貪婪建構（若開啟硬釘選則先強制覆蓋未滿足之釘選技）
    const greedyBuild = (pool, forbiddenIdSets, forcedFirst) => {
      const cur = forcedFirst ? [forcedFirst] : [];
      while (cur.length < targetK) {
        let curMask = 0;
        if (enforceHardPins) {
          for (const x of cur) curMask |= (itemPinMask.get(x.ce.card.id) || 0);
        }
        const needMask = enforceHardPins ? (fullPinMask & ~curMask) : 0;
        const slotsLeft = targetK - cur.length;

        let bestNext = null;
        let bestScore = -Infinity;
        let bestPinGain = -1;

        for (const cand of pool) {
          if (cur.some(x => x.ce.card.id === cand.ce.card.id || x.ce.card.name === cand.ce.card.name)) continue;
          const bUsed = cur.reduce((s, x) => s + (x.isBorrow ? 1 : 0), 0);
          if (bUsed + (cand.isBorrow ? 1 : 0) > remBorrowCap) continue;

          const trial = [...cur, cand];
          if (trial.length === targetK && !isLegalDeck(trial, forbiddenIdSets)) continue;

          const cPinMask = itemPinMask.get(cand.ce.card.id) || 0;
          const pinGain = needMask ? popcount32(cPinMask & needMask) : 0;
          if (needMask && slotsLeft <= popcount32(needMask) && pinGain === 0) continue;

          const v = scoreExpDeck(trial);
          if (needMask && pinGain > bestPinGain && slotsLeft <= 2) {
            bestPinGain = pinGain;
            bestScore = v;
            bestNext = cand;
          } else if (v > bestScore && (!needMask || slotsLeft > 2 || pinGain >= bestPinGain)) {
            bestScore = v;
            if (pinGain > bestPinGain) bestPinGain = pinGain;
            bestNext = cand;
          }
        }
        if (!bestNext) break;
        cur.push(bestNext);
      }
      return isLegalDeck(cur, forbiddenIdSets) ? cur : null;
    };

    const localImprove = (startDeck, pool, forbiddenIdSets, maxRounds) => {
      let cur = startDeck.slice();
      let curScore = scoreExpDeck(cur);
      for (let r = 0; r < (maxRounds || 4); r++) {
        let bestMove = null;
        for (let i = 0; i < cur.length; i++) {
          const old = cur[i];
          for (const cand of pool) {
            if (cand.ce.card.id === old.ce.card.id) continue;
            if (cur.some((x, idx) => idx !== i && (x.ce.card.id === cand.ce.card.id || x.ce.card.name === cand.ce.card.name))) continue;
            const trial = cur.slice();
            trial[i] = cand;
            if (!isLegalDeck(trial, forbiddenIdSets)) continue;
            const v = scoreExpDeck(trial);
            if (v > curScore + 1e-7) {
              curScore = v;
              bestMove = [i, cand];
            }
          }
        }
        if (!bestMove) break;
        cur[bestMove[0]] = bestMove[1];
      }
      return { items: cur, val: curScore };
    };

    const decks = [];
    const forbiddenIdSets = [];
    const forbiddenBnbSets = [];

    for (let rank = 0; rank < topN; rank++) {
      let bestCand = null;
      const rounds = rank === 0 ? 3 : 2;

      // 種子 1：無強制起點貪婪建構
      const g0 = greedyBuild(candPool, forbiddenIdSets, null);
      if (g0) bestCand = localImprove(g0, candPool, forbiddenIdSets, rounds);

      // 種子 2：精確 B&B 該輪最優可行解（保證永遠不輸給覆蓋最優且 100% 滿足硬釘選與多樣性！）
      const needBnb = rank === 0 || enforceHardPins || !bestCand;
      const bnbSol = rank === 0 ? exactSeed : (needBnb ? solveExactBnB(bnbCtx, forbiddenBnbSets, 40000) : null);
      if (bnbSol && isLegalDeck(bnbSol.items, forbiddenIdSets)) {
        const imp = localImprove(bnbSol.items, candPool, forbiddenIdSets, rounds);
        if (!bestCand || imp.val > bestCand.val + 1e-7) bestCand = imp;
      }

      // 種子 3：以候選池前 2 張（次選 1 張）高期望單卡為起點探索替代流域
      const extraSeedCnt = rank === 0 ? 2 : 1;
      for (let sIdx = 0; sIdx < Math.min(extraSeedCnt, candPool.length); sIdx++) {
        const gs = greedyBuild(candPool, forbiddenIdSets, candPool[sIdx]);
        if (gs) {
          const imp = localImprove(gs, candPool, forbiddenIdSets, 2);
          if (!bestCand || imp.val > bestCand.val + 1e-7) bestCand = imp;
        }
      }

      if (!bestCand) break;
      decks.push(formatDeckResult(bestCand.items, false));

      const idSet = new Set(bestCand.items.map(x => x.ce.card.id));
      forbiddenIdSets.push(idSet);
      const bnbMask = new Uint8Array(bnbCtx.N);
      for (let k = 0; k < bnbCtx.N; k++) {
        if (idSet.has(bnbCtx.list[k].id)) bnbMask[k] = 1;
      }
      forbiddenBnbSets.push(bnbMask);
    }

    return {
      decks,
      friendIsBorrowed,
      objectiveMode,
      warning: warnings.length ? warnings.join(' ') : null,
    };
  }

  function popcount32(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  // =========================================================================
  // 10. 族譜左右互補最佳化 v2（合併全域排除 + 廣度保護交替聯合最佳化）
  // =========================================================================
  function findComplementaryDecks(cardEvals, skillEval, options) {
    const opts = options || {};
    const globalExcl = opts.excludeCharaNames || [];
    // 修復 P0 漏洞：合併全域排除與左右家系個別排除，不再覆蓋全域排除！
    const leftExcl = Array.from(new Set([...globalExcl, ...(opts.leftExclude ? [opts.leftExclude] : [])]));
    const rightExcl = Array.from(new Set([...globalExcl, ...(opts.rightExclude ? [opts.rightExclude] : [])]));

    const ctxA = resolveFeasibilityContext(cardEvals, { ...opts, excludeCharaNames: leftExcl });
    const ctxB = resolveFeasibilityContext(cardEvals, { ...opts, excludeCharaNames: rightExcl });
    const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);

    // Step 1: 用 Exact B&B 快速求左家系主力種子 A（全卡池精確解，~2ms）
    const resA = findBestDecks(cardEvals, skillEval, {
      ...opts,
      objectiveMode: 'coverage',
      excludeCharaNames: leftExcl,
      topN: 1,
    });
    if (!resA.decks.length) {
      return {
        deckA: null,
        deckB: null,
        unionCoveredCount: 0,
        unionCoreHitCount: 0,
        totalCoreCount: skillEval.coreTargets.length,
        overlapCores: [],
        onlyACores: [],
        onlyBCores: [],
        unionMissCores: skillEval.coreTargets.slice(),
        unionExpectedValue: 0,
        unionCoreExpected: 0,
        warning: resA.warning || '左家系可用卡片不足，無法產生互補配卡。',
      };
    }

    // Step 2: 動態補洞權重求右家系互補種子 B（與 T0=7.6 對齊）
    const seedA = resA.decks[0];
    const weightsB = new Map();
    for (const sk of skillEval.scoredList) {
      if (seedA.skillSources.has(sk.name)) {
        weightsB.set(sk.name, sk.tier === 'T0' ? 0.65 : 0.42);
      } else {
        weightsB.set(sk.name, sk.score >= 6.8 ? 1.75 : 1.35);
      }
    }

    const resB = findBestDecks(cardEvals, skillEval, {
      ...opts,
      objectiveMode: 'coverage',
      excludeCharaNames: rightExcl,
      extraWeights: weightsB,
      topN: 1,
    });

    if (!resB.decks.length) {
      // 安全回傳完整結構，絕不讓 UI 崩潰！
      const onlyACores = [];
      const unionMissCores = [];
      for (const ct of skillEval.coreTargets) {
        if (seedA.skillSources.has(ct.name)) onlyACores.push(ct);
        else unionMissCores.push(ct);
      }
      return {
        deckA: seedA,
        deckB: null,
        unionCoveredCount: seedA.skillSources.size,
        unionCoreHitCount: onlyACores.length,
        totalCoreCount: skillEval.coreTargets.length,
        overlapCores: [],
        onlyACores,
        onlyBCores: [],
        unionMissCores,
        unionExpectedValue: seedA.expectedValue || 0,
        unionCoreExpected: seedA.expectedCoreSparks || 0,
        warning: resB.warning || '右家系可用卡片不足，僅能產生左家系配卡。',
      };
    }

    // Step 3: 廣度保護交替聯合最佳化（最大化真實兩代聯集期望白因子 J = Σ u_s [P_A + P_B - (1 - β_s) P_A P_B]，同時維持初始核心覆蓋數不降！）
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
            if (cardProvidesSkill(it.ce.card, skName)) {
              mp.set(it.ce.card.id, it);
              if (++n >= 2) break;
            }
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

    const satisfiesPins = (list, friendEval) => {
      for (const skName of activePins) {
        if (friendEval && cardProvidesSkill(friendEval.card, skName)) continue;
        if (!list.some(x => cardProvidesSkill(x.ce.card, skName))) return false;
      }
      return true;
    };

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
      if (enforcePins && !satisfiesPins(arr, friendEval)) return false;
      return true;
    };

    const improveSide = (curSide, otherSide, pool, fCtx, enforcePins, isLeft) => {
      let side = curSide.slice();
      const otherProbs = expectedModel.evalExpected(
        otherSide.map(x => x.ce),
        (isLeft ? ctxB : ctxA).friendCardEval,
        null,
        true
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
            if (v > curVal + 1e-7) {
              curVal = v;
              bestSwap = [i, cand];
            }
          }
        }
        if (!bestSwap) break;
        side[bestSwap[0]] = bestSwap[1];
      }
      return side;
    };

    // 執行至多 2 輪交替坐標上升（每輪對 A、B 各優化至多 2 次單換）
    if (opts.objectiveMode !== 'coverage') {
      let prevUnionJ = expectedModel.computeUnionMetrics(
        itemsA.map(x => x.ce), itemsB.map(x => x.ce), ctxA.friendCardEval
      ).unionExpectedValue;

      for (let cycle = 0; cycle < 2; cycle++) {
        itemsA = improveSide(itemsA, itemsB, poolA, ctxA, enforcePinsA, true);
        itemsB = improveSide(itemsB, itemsA, poolB, ctxB, enforcePinsB, false);
        const nowJ = expectedModel.computeUnionMetrics(
          itemsA.map(x => x.ce), itemsB.map(x => x.ce), ctxA.friendCardEval
        ).unionExpectedValue;
        if (nowJ - prevUnionJ < 1e-6) break;
        prevUnionJ = nowJ;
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
    const unionMetrics = expectedModel.computeUnionMetrics(
      deckA.nonFriendCards, deckB.nonFriendCards, ctxA.friendCardEval
    );

    const unionSkills = new Set([...deckA.skillSources.keys(), ...deckB.skillSources.keys()]);
    const overlapCores = [];
    const onlyACores = [];
    const onlyBCores = [];
    const unionMissCores = [];

    for (const ct of skillEval.coreTargets) {
      const inA = deckA.skillSources.has(ct.name);
      const inB = deckB.skillSources.has(ct.name);
      if (inA && inB) overlapCores.push(ct);
      else if (inA) onlyACores.push(ct);
      else if (inB) onlyBCores.push(ct);
      else unionMissCores.push(ct);
    }

    return {
      deckA,
      deckB,
      unionCoveredCount: unionSkills.size,
      unionCoreHitCount: overlapCores.length + onlyACores.length + onlyBCores.length,
      totalCoreCount: skillEval.coreTargets.length,
      overlapCores,
      onlyACores,
      onlyBCores,
      unionMissCores,
      unionExpectedValue: unionMetrics.unionExpectedValue,
      unionCoreExpected: unionMetrics.unionCoreExpected,
      unionTotalSparks: unionMetrics.unionTotalSparks,
      warning: null,
    };
  }

  // =========================================================================
  // 11. 現有配卡體檢 v2（修復 2 張租借漏洞、保留原始槽位、尊重釘選與全合法候選池）
  // =========================================================================
  function diagnoseDeck(deckCardIds, cardEvals, skillEval, options) {
    const opts = options || {};
    const evalMap = new Map(cardEvals.map(ce => [ce.card.id, ce]));
    const objectiveMode = opts.objectiveMode === 'coverage' ? 'coverage' : 'expected';
    const expectedModel = createExpectedSparkModel(cardEvals, skillEval, opts);

    // 保留原始槽位索引 (0..5)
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

    // 檢查現有草稿是否有編組違規（重複卡、同角色、複數友人、超出租借上限）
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

    // 目前已覆蓋的釘選技（換卡建議絕不建議拆掉玩家釘選的必拿技！）
    const coveredPins = pinnedSkills.filter(skName =>
      slotEntries.some(ent => cardProvidesSkill(ent.ce.card, skName))
    );

    const dilutionWarnings = nonFriend
      .filter(ce => ce.poolSize >= 5 && ce.hitRatio < 0.7)
      .map(ce => ({
        card: ce.card,
        hitCount: ce.hitCount,
        poolSize: ce.poolSize,
        hitRatio: Math.round(ce.hitRatio * 100),
        badSkills: ce.badHints.map(b => b.name),
      }));

    // 全合法候選池（移除舊版 >=25 / 前60 / 禁R 的武斷限制！）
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

    const metricOf = (ev) => objectiveMode === 'expected' ? (ev.expectedValue || 0) : ev.total;
    const curMetric = metricOf(current);
    const minDelta = objectiveMode === 'expected' ? 0.15 : 1.5;

    const swapSuggestions = [];
    for (let i = 0; i < nonFriendEntries.length; i++) {
      const removedEntry = nonFriendEntries[i];
      const removed = removedEntry.ce;
      const otherNonFriend = nonFriend.filter((_, idx) => idx !== i);
      const otherNames = new Set(otherNonFriend.map(x => x.card.name));
      if (friendCard) otherNames.add(friendCard.card.name);
      const otherIds = new Set(otherNonFriend.map(x => x.card.id));
      if (friendCard) otherIds.add(friendCard.card.id);

      // 扣除被換掉那格的租借數後，檢查剩餘所有卡（含友人格！）之已用租借數
      const borrowsWithoutSlot = currentBorrows - (isCardBorrowed(removed) ? 1 : 0);

      let bestSwap = null;
      for (const cand of swapPool) {
        if (cand.card.id === removed.card.id) continue;
        if (otherIds.has(cand.card.id) || otherNames.has(cand.card.name)) continue;

        // 嚴格遵守租借上限：換完後全 6 格未擁有卡總數 <= borrowCap（修復 P0 雙租借 Bug！）
        const candBorrow = isCardBorrowed(cand) ? 1 : 0;
        if (useBox && borrowsWithoutSlot + candBorrow > borrowCap) continue;

        const trial = nonFriend.slice();
        trial[i] = cand;

        // 嚴格尊重已覆蓋之釘選必拿技
        if (coveredPins.length) {
          const allTrial = friendCard ? [friendCard, ...trial] : trial;
          const keepsPins = coveredPins.every(skName => allTrial.some(ce => cardProvidesSkill(ce.card, skName)));
          if (!keepsPins) continue;
        }

        const ev = evaluateDeckCombo(trial, friendCard, skillEval, null, expectedModel);
        const newMetric = metricOf(ev);
        const delta = Math.round((newMetric - curMetric) * 100) / 100;

        if (!bestSwap || delta > bestSwap.delta) {
          const gained = [];
          const lost = [];
          for (const [k, rec] of ev.skillSources) {
            if (!current.skillSources.has(k) && rec.skill.score >= 5.5) gained.push(rec.skill);
          }
          for (const [k, rec] of current.skillSources) {
            if (!ev.skillSources.has(k) && rec.skill.score >= 5.5) lost.push(rec.skill);
          }
          gained.sort((a, b) => b.score - a.score);
          lost.sort((a, b) => b.score - a.score);

          bestSwap = {
            slotIndex: removedEntry.origIdx, // 保留原始 0..5 卡槽編號！
            from: removed,
            to: cand,
            delta: objectiveMode === 'expected' ? delta : Math.round((ev.total - current.total) * 10) / 10,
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
      if (bestSwap && bestSwap.delta > minDelta) {
        swapSuggestions.push(bestSwap);
      }
    }
    swapSuggestions.sort((a, b) => b.delta - a.delta);

    return {
      current,
      draftIssues: Array.from(new Set(draftIssues)),
      dilutionWarnings,
      swapSuggestions: swapSuggestions.slice(0, 4),
      objectiveMode,
    };
  }

  // =========================================================================
  // 12. 瀏覽器端直接解析 CSV 文字（含嚴格欄位驗證）
  // =========================================================================
  function parseCsvText(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r') {
          // ignore
        } else if (ch === '\n') {
          row.push(field);
          if (row.some(x => x.trim() !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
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
      for (let i = 0; i < headers.length; i++) {
        obj[headers[i]] = (r[i] || '').trim();
      }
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

    const cards = cardsCsvRows.map(c => ({
      id: c['support_id'] || '',
      name: c['繁中名稱'] || '',
      title: c['繁中稱號'] || '',
      rarity: c['稀有度'] || '',
      type: c['類型'] || '',
      obtain: c['取得方式'] || '',
      twDate: c['台服上線日'] || '',
      uniqueDesc: c['固有加成內容'] || '',
      effects: c['支援效果(各等級)'] || '',
      hints: (c['提示技能'] || '').split('、').map(x => x.trim()).filter(Boolean),
      events: (c['事件技能'] || '').split('、').map(x => x.trim()).filter(Boolean),
    }));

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
    DEFAULT_FARMING_PARAMS,
    getDistanceType,
    resolveTrackGeometry,
    computeLateOverlap,
    buildDatabase,
    scoreSkill,
    evaluateAllSkills,
    evaluateAllCards,
    createExpectedSparkModel,
    evaluateDeckCombo,
    findBestDecks,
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
