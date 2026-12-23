/**
 * UmaSpark Pure-Formula Engine (Zero AI Token)
 * 純數學公式：賽道條件解析 -> 白因子評分 -> 支援卡評分 -> 最佳種馬配卡 & 族譜互補最佳化 & 現有卡組體檢
 *
 * 所有運算 100% 基於 tw_skills.csv 與 tw_support_cards.csv 原始數值與條件語法，完全離線、確定性、可重現。
 */
(function (root) {
  'use strict';

  // =========================================================================
  // 1. 常數與預設賽道資料庫 (可完全自訂，預設載入熱門 G1)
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

  const COURSE_PRESETS = [
    {
      key: 'kyoto_2000_shuka',
      label: '秋華賞｜京都 草地 2000m（順／秋／晴／良）',
      note: '2027/1 CM＆小萌盃：終盤1333m（第3彎出口、距終彎25m）；上坡970-1145m純中盤；下坡1270-1420m橫跨終盤起點！',
      trackId: 10008, groundType: 1, distance: 2000, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 25, finalCornerRemain: 642, finalStraightLen: 328,
      downhillZone: 'cross_late', uphillZone: 'mid', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
    },
    {
      key: 'tokyo_2000_tenno_aki',
      label: '天皇賞(秋)｜東京 草地 2000m（逆／秋／晴／良）',
      note: '終盤1333m即進最終彎道（0m最速王手）；下坡在終盤前段、最終直線525m超長。',
      trackId: 10006, groundType: 1, distance: 2000, rotation: 2, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 667, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
    },
    {
      key: 'tokyo_2400_derby',
      label: '日本達比｜東京 草地 2400m（逆／春／晴／良）',
      note: '終盤1600m即進最終彎道（0m最速王手／紅焰）；最終直線525m，上坡在直線中段。',
      trackId: 10006, groundType: 1, distance: 2400, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 800, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 3, defaultStaminaMode: 'normal',
    },
    {
      key: 'nakayama_2500_arima',
      label: '有馬紀念｜中山 草地 2500m（順／冬／晴／良）',
      note: '非主要距離！終盤1667m為直線（直線一口氣最速），下坡在中盤、上坡在終盤直線尾端。',
      trackId: 10005, groundType: 1, distance: 2500, rotation: 1, season: 4, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 210, finalCornerRemain: 620, finalStraightLen: 310,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
    },
    {
      key: 'hanshin_2200_takarazuka',
      label: '寶塚紀念｜阪神 草地 2200m（順／夏／晴／良）',
      note: '非主要距離！終盤1467m在第3彎中段，下坡涵蓋終盤前段、最終直線尾端有急坡。',
      trackId: 10009, groundType: 1, distance: 2200, rotation: 1, season: 2, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 85, finalCornerRemain: 648, finalStraightLen: 356,
      downhillZone: 'late_early', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
    },
    {
      key: 'nakayama_2000_satsuki',
      label: '皋月賞｜中山 草地 2000m（順／春／晴／良）',
      note: '終盤1333m在第3彎中段，離最終彎約50m，下坡在中盤、終盤尾段上坡。',
      trackId: 10005, groundType: 1, distance: 2000, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 50, finalCornerRemain: 617, finalStraightLen: 310,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
    },
    {
      key: 'kyoto_3000_kikuka',
      label: '菊花賞｜京都 草地 3000m（順／秋／晴／良）',
      note: '非主要距離長距離！終盤2000m正對淀之坂上坡（登山家有效），隨後接長下坡。',
      trackId: 10008, groundType: 1, distance: 3000, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 380, finalCornerRemain: 620, finalStraightLen: 404,
      downhillZone: 'late_early', uphillZone: 'cross_late', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
    },
    {
      key: 'kyoto_3200_tenno_haru',
      label: '天皇賞(春)｜京都 草地 3200m（順／春／晴／良）',
      note: '超長距離高耐需！終盤2133m在對向直線（直線一口氣最速），緊接著上坡與下坡。',
      trackId: 10008, groundType: 1, distance: 3200, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'straight', lateToFinalCorner: 460, finalCornerRemain: 607, finalStraightLen: 404,
      downhillZone: 'late_early', uphillZone: 'late_early', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'tight',
    },
    {
      key: 'tokyo_1600_yasuda',
      label: '安田紀念｜東京 草地 1600m（逆／春／晴／良）',
      note: '終盤1067m正處最終彎道入口，最終直線525m，下坡在中盤、上坡在最終直線。',
      trackId: 10006, groundType: 1, distance: 1600, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 533, finalStraightLen: 525,
      downhillZone: 'mid', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
    },
    {
      key: 'hanshin_1600_oka',
      label: '櫻花賞｜阪神 草地 1600m（順／春／晴／良）',
      note: '終盤1067m在最終彎道前段，外圈474m長直線，下坡在終盤前段、急上坡在終點前。',
      trackId: 10009, groundType: 1, distance: 1600, rotation: 1, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 533, finalStraightLen: 474,
      downhillZone: 'late_early', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 3, defaultStaminaMode: 'abundant',
    },
    {
      key: 'chukyo_1200_takamatsu',
      label: '高松宮紀念｜中京 草地 1200m（逆／春／晴／良）',
      note: '短距離！終盤800m在最終彎道尾端，下坡在中盤、最終直線入口起即上坡。',
      trackId: 10007, groundType: 1, distance: 1200, rotation: 2, season: 1, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 400, finalStraightLen: 412,
      downhillZone: 'mid', uphillZone: 'late_early', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
    },
    {
      key: 'nakayama_1200_sprinters',
      label: '短途馬錦標｜中山 草地 1200m（順／秋／晴／良）',
      note: '短距離！終盤800m正處下坡後段與最終彎道，直線一口氣延遲、終點前上坡。',
      trackId: 10005, groundType: 1, distance: 1200, rotation: 1, season: 3, weather: 1, groundCond: 1,
      lateStartZone: 'final_corner', lateToFinalCorner: 0, finalCornerRemain: 400, finalStraightLen: 310,
      downhillZone: 'cross_late', uphillZone: 'late_end', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'abundant',
    },
    {
      key: 'oi_2000_teio',
      label: '帝王賞｜大井 沙地 2000m（順／夏／晴／良）',
      note: '沙地平坦賽道（無上下坡），終盤1333m在第3彎道中段，最終直線386m。',
      trackId: 10101, groundType: 2, distance: 2000, rotation: 1, season: 2, weather: 1, groundCond: 1,
      lateStartZone: 'corner3', lateToFinalCorner: 75, finalCornerRemain: 592, finalStraightLen: 386,
      downhillZone: 'none', uphillZone: 'none', isStraightCourse: false, isNight: false,
      defaultStyle: 2, defaultStaminaMode: 'normal',
    },
  ];

  // 預設本體自帶技能快捷包（玩家也可任意勾選／取消）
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

  // =========================================================================
  // 2. 資料前處理：自動用 skill_id 前綴建立「金技 → 白技」對照表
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

  function buildDatabase(rawData) {
    const skills = rawData.skills || [];
    const cards = rawData.cards || [];

    // 依 skill_id[:-1] 自動分組，實現零硬編碼的金白技能對照！
    const byPrefix = new Map();
    const normalByName = new Map();
    const rareByName = new Map();

    for (const s of skills) {
      if (s.rarity === 'normal') {
        // 排除 ◎ 和 ×（白因子只抽 ○ / 基礎白技）
        if (!s.name.endsWith('◎') && !s.name.endsWith('×')) {
          if (!normalByName.has(s.name)) normalByName.set(s.name, s);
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
    for (const [, group] of byPrefix) {
      const normals = group.filter(x => x.rarity === 'normal' && !x.name.endsWith('◎') && !x.name.endsWith('×'));
      const rares = group.filter(x => x.rarity === 'rare');
      if (normals.length && rares.length) {
        // 通常每組只有 1 個基礎白技（若有多個取 ID 較大或末尾為 2/1 的）
        const baseWhite = normals.find(x => x.id.endsWith('2')) || normals[0];
        for (const r of rares) {
          goldToWhite.set(r.name, baseWhite.name);
        }
      }
    }

    // 整理支援卡結構並建立白技反向索引
    const processedCards = [];
    const hintCardIndex = new Map();  // whiteSkillName -> [card]
    const eventCardIndex = new Map(); // whiteSkillName -> [{card, rawEvent, isGold}]

    for (const c of cards) {
      const stats = parseCardEffects(c.effects);
      const uniqueHintSet = new Set(c.hints || []);
      const mappedEvents = [];
      const seenEvWhite = new Set();

      for (const ev of (c.events || [])) {
        const whiteName = goldToWhite.get(ev) || ev;
        const isGold = goldToWhite.has(ev);
        if (normalByName.has(whiteName) && !seenEvWhite.has(whiteName)) {
          seenEvWhite.add(whiteName);
          mappedEvents.push({ raw: ev, white: whiteName, isGold });
        }
      }

      const cardObj = {
        id: c.id,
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
        rawEvents: c.events || [],
        mappedEvents,
      };
      processedCards.push(cardObj);

      for (const h of cardObj.hints) {
        if (!hintCardIndex.has(h)) hintCardIndex.set(h, []);
        hintCardIndex.get(h).push(cardObj);
      }
      for (const ev of mappedEvents) {
        if (!eventCardIndex.has(ev.white)) eventCardIndex.set(ev.white, []);
        eventCardIndex.get(ev.white).push({ card: cardObj, raw: ev.raw, isGold: ev.isGold });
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
      cards: processedCards,
      cardById: new Map(processedCards.map(c => [c.id, c])),
      hintCardIndex,
      eventCardIndex,
      allCharacterNames: Array.from(new Set(processedCards.map(c => c.name))).sort(),
    };
  }

  // =========================================================================
  // 3. 純公式：技能解析與賽道適用評分
  // =========================================================================
  function getDistanceType(dist) {
    if (dist <= 1400) return 1;      // 短距離
    if (dist <= 1800) return 2;      // 一哩
    if (dist <= 2400) return 3;      // 中距離
    return 4;                        // 長距離
  }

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
        const m = t.match(/^(.+?)\s+(-?[\d.]+)$/);
        if (m) {
          effects.push({ type: m[1].trim(), value: parseFloat(m[2]) });
        }
      }
    }
    return { cond, duration, isInfinite, effects };
  }

  /**
   * 評估單一 OR 分支 (以 @ 分隔) 在指定賽道與跑法下的硬性相容性與發動可靠度
   */
  function evalClause(clause, track, style) {
    const distType = getDistanceType(track.distance);
    const isBasis = track.distance % 400 === 0 ? 1 : 0;

    // 1. 特殊活動 / 視野 / 負面妨害先排除
    if (clause.includes('is_other_character_activate_advantage_skill')) {
      return { ok: false, trapReason: null, rel: 0 };
    }

    // 2. 硬性賽道／跑法條件檢查
    const hardNumChecks = [
      [/running_style==(\d+)/g, v => v === style, '跑法不符'],
      [/running_style!=(\d+)/g, v => v !== style, '跑法排除'],
      [/distance_type==(\d+)/g, v => v === distType, '距離不符'],
      [/distance_type!=(\d+)/g, v => v !== distType, '距離排除'],
      [/ground_type==(\d+)/g, v => v === track.groundType, '場地草/沙不符'],
      [/rotation==(\d+)/g, v => v === track.rotation, '順/逆時針不符'],
      [/season==(\d+)/g, v => v === track.season, '季節不符'],
      [/weather==(\d+)/g, v => v === track.weather, '天氣不符'],
      [/ground_condition==(\d+)/g, v => v === track.groundCond, '場地狀態不符'],
      [/is_basis_distance==(\d+)/g, v => v === isBasis, isBasis ? '本場為主要距離' : '本場為非主要距離'],
      [/track_id==(\d+)/g, v => v === track.trackId, '賽場不符'],
      [/course_distance==(\d+)/g, v => track.distance === v, '距離不符'],
      [/course_distance>=(\d+)/g, v => track.distance >= v, '距離過短'],
      [/course_distance<=(\d+)/g, v => track.distance <= v, '距離過長'],
      [/course_distance>(\d+)/g, v => track.distance > v, '距離過短'],
      [/course_distance<(\d+)/g, v => track.distance < v, '距離過長'],
    ];

    for (const [regex, fn, reason] of hardNumChecks) {
      let m;
      while ((m = regex.exec(clause)) !== null) {
        if (!fn(parseInt(m[1], 10))) {
          return { ok: false, trapReason: reason, rel: 0 };
        }
      }
    }

    if (clause.includes('corner_count==0') && !track.isStraightCourse) {
      return { ok: false, trapReason: '非純直線賽道', rel: 0 };
    }
    if (clause.includes('time==4') && !track.isNight) {
      return { ok: false, trapReason: '非夜間賽', rel: 0 };
    }
    if (clause.includes('is_dirtgrade') && track.groundType !== 2) {
      return { ok: false, trapReason: '非沙地賽', rel: 0 };
    }
    if (clause.includes('down_slope_random==1') && track.downhillZone === 'none') {
      return { ok: false, trapReason: '本賽道無下坡', rel: 0 };
    }
    if (clause.includes('up_slope_random==1') && track.uphillZone === 'none') {
      return { ok: false, trapReason: '本賽道無上坡', rel: 0 };
    }

    // 3. 名次區間相容性 (9人制 CM 實戰跑法分佈模型)
    // 典型 order_rate 分佈：領頭 [5, 25], 前列 [15, 50], 居中 [40, 80], 後追 [55, 95]
    const styleBands = {
      1: { lo: 5, hi: 28, peak: 12, ordLo: 1, ordHi: 2.5 },
      2: { lo: 15, hi: 52, peak: 33, ordLo: 1.8, ordHi: 4.5 },
      3: { lo: 38, hi: 80, peak: 58, ordLo: 4.0, ordHi: 7.2 },
      4: { lo: 55, hi: 98, peak: 78, ordLo: 5.8, ordHi: 9.0 },
    };
    const band = styleBands[style] || styleBands[2];

    let reqLo = 0, reqHi = 100;
    const orMatches = [
      [/order_rate>=(\d+)/g, v => { reqLo = Math.max(reqLo, v); }],
      [/order_rate>(\d+)/g, v => { reqLo = Math.max(reqLo, v + 5); }],
      [/order_rate<=(\d+)/g, v => { reqHi = Math.min(reqHi, v); }],
      [/order_rate<(\d+)/g, v => { reqHi = Math.min(reqHi, v - 5); }],
      [/order==(\d+)/g, v => {
        const pct = ((v - 0.5) / 9) * 100;
        reqLo = Math.max(reqLo, pct - 7);
        reqHi = Math.min(reqHi, pct + 7);
      }],
      [/order>=(\d+)/g, v => { reqLo = Math.max(reqLo, ((v - 1) / 9) * 100); }],
      [/order<=(\d+)/g, v => { reqHi = Math.min(reqHi, (v / 9) * 100); }],
    ];
    for (const [rx, fn] of orMatches) {
      let m;
      while ((m = rx.exec(clause)) !== null) fn(parseInt(m[1], 10));
    }

    let rel = 1.0;
    if (reqLo > 0 || reqHi < 100) {
      const overlapLo = Math.max(band.lo, reqLo);
      const overlapHi = Math.min(band.hi, reqHi);
      if (overlapHi <= overlapLo) {
        return { ok: false, trapReason: '名次條件與跑法不符', rel: 0 };
      }
      const coverage = (overlapHi - overlapLo) / (band.hi - band.lo);
      if (coverage < 0.12) {
        return { ok: false, trapReason: '名次條件過窄', rel: 0 };
      }
      rel *= Math.min(1.0, 0.35 + 0.72 * coverage);
    }

    // 4. 額外觸發門檻可靠度估算
    if (clause.includes('post_number<=3')) rel *= 0.33;
    if (clause.includes('post_number>=6')) rel *= 0.44;
    if (clause.includes('post_number==7')) rel *= 0.08;
    if (clause.includes('random_lot==50')) rel *= 0.5;
    if (clause.includes('random_lot==15')) rel *= 0.18;
    if (clause.includes('popularity>=4')) rel *= 0.42;
    if (clause.includes('running_style_count_same<=1')) rel *= 0.25;
    if (clause.includes('running_style_count_same_rate>=40')) rel *= 0.38;
    if (clause.includes('running_style_equal_popularity_one==1')) rel *= 0.35;
    if (clause.includes('same_skill_horse_count>=5')) rel *= 0.15;
    if (clause.includes('same_skill_horse_count==1')) rel *= 0.35;
    if (clause.includes('is_temptation==0') && clause.includes('running_style_temptation')) {
      return { ok: false, trapReason: '妨害策略技', rel: 0 };
    }
    if (clause.includes('blocked_side_continuetime>=2')) rel *= 0.68;
    if (clause.includes('blocked_front_continuetime>=1')) rel *= 0.52;
    if (clause.includes('overtake_target_time>=2')) rel *= 0.62;
    if (clause.includes('is_overtake==1') || clause.includes('change_order_onetime<0')) {
      rel *= (style === 1 ? 0.55 : 0.84);
    }
    if (clause.includes('distance_diff_top_float<=25') || clause.includes('distance_diff_top<=5')) {
      rel *= (style <= 2 ? 0.85 : 0.45);
    }
    if (clause.includes('distance_diff_top<=10')) {
      rel *= (style <= 2 ? 0.90 : 0.65);
    }
    if (clause.includes('distance_diff_top>=20')) {
      rel *= (style === 4 ? 0.55 : style === 3 ? 0.32 : 0.05);
    }
    if (clause.includes('compete_fight_count>0')) rel *= 0.68;
    if (clause.includes('activate_count_start>=3')) {
      // 打好基礎：領頭必備，前列/後排序盤極難湊齊3技
      rel *= (style === 1 ? 0.96 : 0.15);
    }
    if (clause.includes('activate_count_middle>=3')) rel *= 0.95;
    if (clause.includes('activate_count_all>=13')) rel *= 0.88;
    if (clause.includes('infront_near_lane_time>=3')) rel *= (style === 1 ? 0.45 : 0.92);
    if (clause.includes('behind_near_lane_time>=3')) rel *= (style === 4 ? 0.55 : 0.92);
    if (clause.includes('near_count>=3')) rel *= 0.90;
    if (clause.includes('is_move_lane==1')) rel *= 0.60;
    if (clause.includes('remain_distance>=600') && clause.includes('is_finalcorner==1')) {
      if (track.finalCornerRemain < 600) {
        return { ok: false, trapReason: '終彎剩餘距離不足600m（完全不發動）', rel: 0 };
      }
    }

    return { ok: true, trapReason: null, rel };
  }

  /**
   * 幫單一白技打分（0 ~ 10 分制），並附上透明的公式標籤與分類
   */
  function scoreSkill(skill, track, config) {
    const style = config.style;
    const staminaMode = config.staminaMode || 'abundant';
    const innateSet = new Set(config.innateSkills || []);
    const sp = skill.sp || 170;

    if (!skill.cond) return null;
    const blocks = skill.cond.split('||').map(parseEffectBlock);

    // 找第一個符合的 effect block（雙區塊通常是「強化條件 || 保底條件」）
    // 注意特殊兩段式技能（如「擅長切換」：第1段減速、第2段目前速度+0.25）
    let activeBlock = null;
    let activeBranch = null;
    let activeRel = 0;
    let trapReason = null;
    let isTwoStageSwitch = blocks.length === 2 && blocks[1].cond.includes('is_activate_other_skill_detail==1');

    if (isTwoStageSwitch) {
      const b0 = blocks[0];
      for (const br of b0.cond.split('@')) {
        const res = evalClause(br, track, style);
        if (res.ok && res.rel > activeRel) {
          activeRel = res.rel;
          // 計算第一段負速度面積，讓純公式精確扣除前期減速代價
          let stage1NegArea = 0;
          for (const e0 of b0.effects) {
            if (e0.type.includes('速度') && e0.value < 0) {
              stage1NegArea += Math.abs(e0.value) * (b0.duration || 1.2);
            }
          }
          activeBlock = {
            cond: blocks[1].cond,
            duration: blocks[1].duration,
            isInfinite: false,
            effects: blocks[1].effects,
            stage1NegArea,
          };
          activeBranch = br;
        }
      }
    } else {
      for (const blk of blocks) {
        for (const br of blk.cond.split('@')) {
          const res = evalClause(br, track, style);
          if (res.ok) {
            if (res.rel > activeRel) {
              activeRel = res.rel;
              activeBlock = blk;
              activeBranch = br;
            }
          } else if (!trapReason && res.trapReason) {
            trapReason = res.trapReason;
          }
        }
        if (activeBlock) break;
      }
    }

    if (!activeBlock) {
      return null;
    }

    // 過濾純妨害、純視野、純負面技
    const effs = activeBlock.effects;
    const hasPosBuff = effs.some(e =>
      e.value > 0 && (
        e.type.includes('速度') || e.type.includes('加速力') ||
        e.type.includes('上升') || e.type.includes('持久力') ||
        e.type.includes('集中力') || e.type.includes('起跑延遲') ||
        e.type.includes('移動速度')
      )
    );
    const hasNegDebuff = effs.some(e =>
      (e.type.includes('速度增加') && e.value < 0 && !isTwoStageSwitch) ||
      (e.type.includes('加速力') && e.value < 0) ||
      e.type.includes('延長暴衝') ||
      e.type.includes('視野') ||
      e.type.includes('狂歡節') ||
      e.type.includes('嘉年華') ||
      e.type.includes('暴衝機會') && e.value > 0
    );
    if (!hasPosBuff || hasNegDebuff) return null;

    const tags = [];
    let rawScore = 0;
    let category = '其他';
    let isTrap = false;
    let trapNote = '';

    // 計算 SP 性價比係數（基準 165 SP）
    const spFactor = Math.max(0.86, Math.min(1.36, 165 / Math.max(90, sp)));

    // --- A. 綠技（常駐屬性加成） ---
    if (activeBlock.isInfinite) {
      category = '綠技';
      let greenPts = 0;
      for (const e of effs) {
        if (e.type === '速度上升') {
          greenPts += (e.value / 40) * 8.4;
          tags.push(`速度+${e.value}`);
        } else if (e.type === '力量上升') {
          const pWeight = (track.groundType === 2 || track.distance <= 1600) ? 4.8 : 4.2;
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
      // 綠技 SP 通常為 90~120，給予適度折扣加成
      const greenSpMult = sp <= 100 ? 1.08 : sp <= 130 ? 1.02 : 0.94;
      rawScore = greenPts * activeRel * greenSpMult;
    } else {
      // --- B. 主動技能（加速 / 速度 / 現在速度 / 回復 / 走位起跑） ---
      const cond = isTwoStageSwitch ? activeBlock.cond : (activeBranch + ' ' + activeBlock.cond);
      const dur = activeBlock.duration || 2.4;
      let accelVal = 0, targetVelVal = 0, currVelVal = 0, healVal = 0, laneVal = 0, startVal = 0;
      let hpDrain = 0;

      for (const e of effs) {
        if (e.type === '增加加速力') accelVal += e.value;
        else if (e.type === '目標速度增加') targetVelVal += e.value;
        else if (e.type === '目前速度增加') currVelVal += e.value;
        else if (e.type === '恢復持久力') {
          if (e.value > 0) healVal += e.value;
          else hpDrain += Math.abs(e.value);
        } else if (e.type === '增強賽道移動速度') laneVal += e.value;
        else if (e.type === '提升集中力' || e.type === '降低起跑延遲') startVal += 1;
      }

      let isCoreAccel = false;

      // B1. 加速計算（高度依賴賽道幾何！）
      if (accelVal > 0) {
        category = '加速';
        // 前 1~2 秒加速邊際效益最高，對短持續時間（如 0.9s 王手 / 1.2s 1/8 加速）採遞減曲線避免低估
        const accelMag = (accelVal / 0.2) * Math.min(1.18, 0.88 + (dur / 3.0) * 0.30);
        let geomMult = 0.25;

        if (cond.includes('down_slope_random==1')) {
          if (track.downhillZone === 'cross_late') {
            geomMult = 1.52;
            isCoreAccel = true;
            tags.push('下坡跨終盤核心加速');
          } else if (track.downhillZone === 'late_early') {
            geomMult = 1.15;
            isCoreAccel = true;
            tags.push('終盤前段下坡加速');
          } else {
            geomMult = 0.04;
            isTrap = true;
            trapNote = '下坡不在終盤起點，加速無效';
            tags.push('賽道陷阱：下坡位置不對');
          }
        } else if (cond.includes('up_slope_random==1')) {
          if (track.uphillZone === 'cross_late') {
            geomMult = 1.48;
            isCoreAccel = true;
            tags.push('上坡跨終盤核心加速');
          } else if (track.uphillZone === 'late_early') {
            geomMult = 1.05;
            tags.push('終盤前段上坡加速');
          } else {
            geomMult = 0.02;
            isTrap = true;
            trapNote = '上坡位於中盤或終盤尾段，加速完全無效';
            tags.push('賽道陷阱：上坡加速無效');
          }
        } else if (cond.includes('is_lastspurt==1') && cond.includes('corner==0')) {
          // 直線一口氣
          if (track.lateStartZone === 'straight') {
            geomMult = 1.58;
            isCoreAccel = true;
            tags.push('直線起終盤最速加速');
          } else {
            geomMult = 0.08;
            isTrap = true;
            trapNote = '終盤非直線起點，延遲至最終直線無效';
            tags.push('賽道陷阱：非直線起終盤');
          }
        } else if (cond.includes('is_finalcorner==1') && cond.includes('remain_distance>=600')) {
          // 自信的一步 (王手白技)
          if (track.lateToFinalCorner <= 5) {
            geomMult = 1.56;
            isCoreAccel = true;
            tags.push('終彎0m最速王手');
          } else if (track.lateToFinalCorner <= 35) {
            geomMult = 0.42;
            tags.push(`延遲${track.lateToFinalCorner}m偏弱`);
          } else {
            geomMult = 0.12;
            isTrap = true;
            trapNote = `終彎延遲${track.lateToFinalCorner}m過晚`;
            tags.push('賽道陷阱：終彎過晚');
          }
        } else if (cond.includes('phase_firstquarter_random==2')) {
          // 1/8 隨機加速（憧憬/順風/頂點/曙光）
          geomMult = 1.32;
          isCoreAccel = true;
          tags.push('終盤1/8優良加速');
        } else if (cond.includes('phase_firsthalf_random==2')) {
          // 1/4 隨機加速（正面對決/正面突破/居中超前姿勢/機不可失）
          geomMult = 1.20;
          tags.push('終盤1/4有效加速');
        } else if (cond.includes('infront_near_lane_time>=1') && cond.includes('is_lastspurt==1')) {
          // 避開力竭賽馬娘（垂馬回避）
          geomMult = 1.02;
          tags.push('汎用終盤加速＋防卡位');
        } else if (cond.includes('is_lastspurt==1') && !cond.includes('corner==0')) {
          // 長距離終盤即時加速等
          geomMult = 1.24;
          isCoreAccel = true;
          tags.push('衝刺即開加速');
        } else if (cond.includes('phase==0') || cond.includes('activate_count_start>=3')) {
          // 序盤起跑加速
          category = '序盤';
          if (cond.includes('activate_count_start>=3')) {
            geomMult = style === 1 ? 1.35 : 0.15;
            if (style !== 1) {
              isTrap = true;
              trapNote = '非領頭序盤極難湊齊3技發動';
              tags.push('領頭專用');
            } else {
              isCoreAccel = true;
              tags.push('領頭序盤必備加速');
            }
          } else {
            geomMult = style === 1 ? 1.15 : style === 2 ? 0.78 : 0.42;
            tags.push('起跑加速搶位');
          }
        } else if (cond.includes('phase_laterhalf_random==1')) {
          // 中盤後半小複合（穩健的步伐等）
          geomMult = 0.58;
          tags.push('中盤後半接續複合');
        } else if (cond.includes('phase_random==2') || cond.includes('is_finalcorner_random==1') || cond.includes('phase>=2')) {
          // 後期隨機加速（上昇氣流、短途檔位、一飛衝天）
          geomMult = track.distance <= 1600 ? 0.76 : 0.48;
          tags.push('後期隨機加速');
        } else {
          // 彎道加速、直線加速、中盤加速等
          geomMult = 0.22;
          tags.push('加速區命中率低');
        }

        rawScore += 7.1 * accelMag * geomMult * activeRel * spFactor;
      }

      // B2. 速度／現在速度計算
      if (targetVelVal > 0 || currVelVal > 0) {
        const effVel = targetVelVal * 1.0 + currVelVal * 1.16;
        let netAreaRaw = effVel * dur;
        if (activeBlock.stage1NegArea) {
          netAreaRaw = Math.max(0.08, netAreaRaw - activeBlock.stage1NegArea * 1.55);
          tags.push('前期先降速再加速');
        }
        const velArea = netAreaRaw / 0.36; // 0.15 * 2.4s = 1.0 標準白速單位
        let timingMult = 1.0;

        if (cond.includes('down_slope_random==1')) {
          category = '接續';
          if (track.downhillZone === 'cross_late') {
            timingMult = 1.68;
            tags.push('下坡跨終盤神級接續');
          } else if (track.downhillZone === 'late_early') {
            timingMult = 1.15;
            tags.push('終盤下坡速度');
          } else {
            timingMult = 0.98;
            tags.push('中盤下坡速度');
          }
        } else if (cond.includes('up_slope_random==1')) {
          category = '中盤';
          timingMult = track.uphillZone === 'cross_late' ? 1.42 : 1.0;
          tags.push(track.uphillZone === 'cross_late' ? '上坡跨終盤接續' : '上坡速度');
        } else if (cond.includes('phase_laterhalf_random==1')) {
          category = '接續';
          timingMult = 1.42;
          tags.push('中盤後半高機率接續');
        } else if (cond.includes('corner_random==3')) {
          category = '中盤';
          timingMult = track.lateStartZone === 'corner3' ? 1.24 : 1.08;
          tags.push(currVelVal > 0 ? '第3彎現在速壓線' : '第3彎速度');
        } else if (cond.includes('phase_laterhalf_random==0') || cond.includes('phase==0')) {
          category = '序盤';
          timingMult = style <= 2 ? 1.12 : 0.85;
          tags.push('序盤搶位');
        } else if (cond.includes('phase_random==1') || cond.includes('phase_firsthalf_random==1') || cond.includes('phase==1') || cond.includes('activate_count_middle>=3')) {
          category = '中盤';
          timingMult = style <= 2 ? 1.08 : 1.02;
          tags.push(currVelVal > 0 ? '中盤現在速' : '中盤推位');
        } else if (cond.includes('all_corner_random==1') || cond.includes('straight_random==1')) {
          category = '通用';
          timingMult = 1.06;
          tags.push(cond.includes('all_corner_random') ? '彎道速度' : '直線速度');
        } else if (cond.includes('distance_rate_after_random==50') || cond.includes('activate_count_all>=13')) {
          category = '後半';
          timingMult = currVelVal > 0 ? 1.12 : 0.96;
          tags.push(currVelVal > 0 ? '後半現在速不浪費' : '後半速度');
        } else if (cond.includes('phase_firsthalf_random==2')) {
          category = '終盤';
          timingMult = currVelVal > 0 ? 1.06 : 0.62;
          tags.push(currVelVal > 0 ? '終盤前段現在速' : '終盤前段速度');
        } else if (cond.includes('is_lastspurt==1') || cond.includes('is_last_straight==1') || cond.includes('remain_distance<=200')) {
          category = '末腳';
          timingMult = 0.98;
          if (targetVelVal >= 0.25 || currVelVal >= 0.25) tags.push('0.25高倍率末腳');
          else tags.push('終盤末腳');
        } else if (cond.includes('is_finalcorner')) {
          category = '終盤';
          timingMult = 0.86;
          tags.push('最終彎道速度');
        } else {
          category = '通用';
          timingMult = 1.0;
        }

        if (targetVelVal >= 0.25 && category === '中盤') tags.push('0.25超值強速');
        if (sp <= 130 && velArea >= 1.0) tags.push(`${sp}SP超高性價比`);

        // 限制單純中盤高倍率白速上限於 9.1，保留賽道核心加速與100SP神白的頂尖區分度
        let velScore = Math.min(9.4, 5.45 * velArea * timingMult * activeRel * spFactor);
        rawScore += velScore;
      }

      // B3. 回復技加分／扣體懲罰
      if (healVal > 0) {
        // 終盤/後期才開的回復技對衝刺判定幾乎無幫助！
        const isLateHeal = cond.includes('phase>=2') || cond.includes('phase==2') || cond.includes('phase_random==2') || cond.includes('activate_count_end_after');
        if (targetVelVal === 0 && currVelVal === 0 && accelVal === 0) {
          category = '回復';
          const healMult = isLateHeal ? 0.45 : (staminaMode === 'tight' ? 6.2 : staminaMode === 'normal' ? 2.4 : 0.75);
          rawScore += (healVal / 0.015) * healMult * activeRel * spFactor;
          tags.push(isLateHeal ? '終盤回復過晚' : (staminaMode === 'abundant' ? '耐力充裕低優先' : '持久力回復'));
        } else {
          const bonusHeal = isLateHeal ? 0.05 : (staminaMode === 'tight' ? 1.8 : staminaMode === 'normal' ? 0.6 : 0.15);
          rawScore += (healVal / 0.015) * bonusHeal;
        }
      }
      if (hpDrain > 0) {
        if (hpDrain >= 0.05) {
          // 如「可疑的作戰」直接扣 100% 持久力，屬於嚴重自殺風險陷阱！
          isTrap = true;
          trapNote = `扣除 ${Math.round(hpDrain * 100)}% 持久力，高風險失速陷阱`;
          tags.push('高風險大幅扣耐');
          rawScore = 1.0;
        } else {
          const drainUnits = hpDrain / 0.02;
          const drainPen = (staminaMode === 'abundant' ? 0.45 : staminaMode === 'normal' ? 1.5 : 4.2) * drainUnits;
          rawScore = Math.max(0.5, rawScore - drainPen);
          if (staminaMode === 'tight') tags.push('扣體力風險');
        }
      }

      // B4. 起跑集中力＆走位技
      if (startVal > 0 && rawScore === 0) {
        category = '起跑';
        rawScore = (style === 1 ? 6.5 : 4.2) * spFactor;
        tags.push('防晚起跑');
      }
      if (laneVal > 0 && rawScore === 0) {
        category = '走位';
        rawScore = 3.8 * activeRel * spFactor;
        tags.push('變道防卡位');
      }

      // 標記供最佳化器識別賽道不可替代核心加速
      activeBlock._isCoreAccel = isCoreAccel;
    }

    // 壓縮至 0 ~ 10 分區間（保留高分區鑑別度）
    let finalScore = Math.min(10.0, Math.round(rawScore * 10) / 10);

    // 本體自帶技能降權（僅省 SP，不新增技能格）
    const isInnate = innateSet.has(skill.name);
    let tier = 'T3';
    if (isTrap) {
      finalScore = Math.min(finalScore, 1.5);
      tier = 'TRAP';
    } else if (isInnate) {
      finalScore = Math.round(finalScore * 0.42 * 10) / 10;
      tier = 'INNATE';
      tags.unshift('本體自帶（僅省SP減費）');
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
      sp,
      desc: skill.desc,
      cond: skill.cond,
      category,
      score: finalScore,
      tier,
      isTrap,
      trapNote,
      isInnate,
      isCoreAccel: Boolean(activeBlock._isCoreAccel && !isInnate && !isTrap),
      rel: Math.round(activeRel * 100),
      tags: Array.from(new Set(tags)).slice(0, 4),
    };
  }

  function evaluateAllSkills(db, track, config) {
    const scoredList = [];
    const scoreMap = new Map();
    const trapList = [];

    for (const s of db.normalSkills) {
      // 僅評分可由支援卡（提示或事件）取得，或是本體自帶的白技
      const hasCard = db.hintCardIndex.has(s.name) || db.eventCardIndex.has(s.name);
      if (!hasCard && !(config.innateSkills || []).includes(s.name)) continue;

      const res = scoreSkill(s, track, config);
      if (!res) continue;

      if (res.isTrap) {
        trapList.push(res);
        scoreMap.set(res.name, res);
      } else if (res.score >= 2.0 || res.isInnate) {
        scoredList.push(res);
        scoreMap.set(res.name, res);
      }
    }

    scoredList.sort((a, b) => b.score - a.score || a.sp - b.sp);
    trapList.sort((a, b) => a.sp - b.sp);

    // 選出本賽道最核心的 Top 16 T0/T1 指標技能，用於衡量配卡覆蓋率
    const coreTargets = scoredList
      .filter(s => !s.isInnate && !s.isTrap && s.score >= 6.8)
      .slice(0, 16);

    return { scoredList, scoreMap, trapList, coreTargets };
  }

  // =========================================================================
  // 4. 純公式：支援卡評分
  // =========================================================================
  function evaluateAllCards(db, skillEval, config) {
    const scoreMap = skillEval.scoreMap;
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
          // 金技事件點完後抽白因子機率為 2 倍，給予高係數加成！
          const mult = alreadyHint ? (ev.isGold ? 0.35 : 0.15) : (ev.isGold ? 1.05 : 0.72);
          const pts = s.score * mult;
          evtScoreSum += pts;
          goodEvents.push({
            raw: ev.raw,
            white: ev.white,
            isGold: ev.isGold,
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

      // 靈感倍率：靈感Lv（省SP買更多白技）+ 靈感率（實際觸發）+ SP加成 + 競賽加成
      const hintEngineMult = 1.0
        + st.hintLv * 0.085
        + st.hintRate * 0.0052
        + st.skillPtBonus * 0.03
        + st.raceBonus * 0.0035;

      // 池子純度倍率（提示池越不稀釋，刷到目標技越穩）
      const purityMult = poolSize > 0 ? (0.72 + 0.38 * hitRatio) : 0.8;

      const totalScore = Math.round(((hintScoreSum * purityMult) + evtScoreSum) * hintEngineMult * 10) / 10;

      results.push({
        card,
        totalScore,
        goodHints,
        badHints,
        goodEvents,
        poolSize,
        hitCount: goodHints.length,
        hitRatio,
        hintEngineMult,
      });
    }

    results.sort((a, b) => b.totalScore - a.totalScore);
    return results;
  }

  // =========================================================================
  // 5. 純公式：組合最佳化引擎（單套 5+1、Box+租借、族譜雙套互補、卡組體檢）
  // =========================================================================
  function evaluateDeckCombo(cardEvals, friendCardEval, skillEval, extraWeights) {
    const allEvals = friendCardEval ? [friendCardEval, ...cardEvals] : cardEvals;
    const skillSources = new Map(); // skillName -> { hintCount, evtGold, evtWhite, score }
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
      // 不可替代的賽道核心加速（如直滑、王手、直線一口氣、1/8加速）在組合評估時給予 1.85x 權重，防止被一般中盤速洗掉！
      const coreAccelMult = rec.skill.isCoreAccel ? 1.85 : 1.0;
      const wMult = (extraWeights && extraWeights.has(name) ? extraWeights.get(name) : 1.0) * coreAccelMult;
      const wBase = base * wMult;

      if (rec.hintCount > 0) {
        // 第1張完整得分，第2張給T0/T1雙重保險加分，第3張以上大幅遞減避免浪費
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

    // 加上非友人卡的靈感Lv/率與純度總體品質分
    let qualityBonus = 0;
    for (const ce of cardEvals) {
      qualityBonus += ce.card.stats.hintLv * 1.5
        + ce.card.stats.hintRate * 0.06
        + ce.card.stats.skillPtBonus * 0.8
        + ce.card.stats.raceBonus * 0.12
        + (ce.hitRatio - 0.5) * 4.5;
    }

    // 屬性平衡懲罰（避免4~5張同屬性卡導致無人島種馬難練）
    let balancePenalty = 0;
    const nonFriendTypes = {};
    for (const ce of cardEvals) {
      nonFriendTypes[ce.card.type] = (nonFriendTypes[ce.card.type] || 0) + 1;
    }
    const maxSameType = Math.max(0, ...Object.values(nonFriendTypes));
    if (maxSameType >= 4) balancePenalty = 12;
    else if (maxSameType === 3) balancePenalty = 3;

    const total = Math.round((coverageScore + qualityBonus - balancePenalty) * 10) / 10;

    // 核對 Core Targets 命中
    const hitCores = [];
    const missCores = [];
    for (const ct of skillEval.coreTargets) {
      if (skillSources.has(ct.name)) hitCores.push(ct);
      else missCores.push(ct);
    }

    return {
      total,
      coverageScore: Math.round(coverageScore * 10) / 10,
      qualityBonus: Math.round(qualityBonus * 10) / 10,
      balancePenalty,
      cards: allEvals,
      nonFriendCards: cardEvals,
      friendCard: friendCardEval,
      skillSources,
      typeCounts,
      hitCores,
      missCores,
      coveredSkillCount: skillSources.size,
    };
  }

  /**
   * 建構精選候選池（確保高分卡 + 每個稀缺 T0 核心技能的最佳攜帶卡都進入搜尋空間）
   */
  function buildCandidatePool(cardEvals, options) {
    const excludeNames = new Set(options.excludeCharaNames || []);
    const excludeCardIds = new Set(options.excludeCardIds || []);
    if (options.friendCardId) {
      const f = cardEvals.find(x => x.card.id === options.friendCardId);
      if (f) excludeNames.add(f.card.name);
    }
    const allowSR = options.allowSR !== false;
    const allowR = Boolean(options.allowR);
    const ownedSet = options.useBox ? new Set(options.ownedCardIds || []) : null;

    const eligible = cardEvals.filter(ce => {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊') return false;
      if (excludeCardIds.has(c.id)) return false;
      if (excludeNames.has(c.name)) return false;
      if (c.rarity === 'SR' && !allowSR) return false;
      if (c.rarity === 'R' && !allowR) return false;
      return ce.totalScore > 8;
    });

    // 區分「自有卡池」與「租借候選池」
    const pickTopAndAnchors = (list, limit) => {
      const picked = new Map();
      for (const ce of list.slice(0, Math.min(limit, list.length))) {
        picked.set(ce.card.id, ce);
      }
      // 針對最核心前 10 個 T0/T1 技能，確保各挑前 2 張最強持有卡進入池子（避免漏掉秋賽馬娘○、直線滑下等單功能強卡）
      const anchors = (options.coreTargets || []).slice(0, 10);
      for (const sk of anchors) {
        let added = 0;
        for (const ce of list) {
          const hasSk = ce.goodHints.some(h => h.name === sk.name) ||
            ce.goodEvents.some(e => e.white === sk.name);
          if (hasSk) {
            picked.set(ce.card.id, ce);
            added++;
            if (added >= 2) break;
          }
        }
      }
      return Array.from(picked.values()).sort((a, b) => b.totalScore - a.totalScore);
    };

    if (!ownedSet) {
      return { pool: pickTopAndAnchors(eligible, 24), borrowPool: [], friendIsBorrowed: false };
    }

    const ownedEligible = eligible.filter(ce => ownedSet.has(ce.card.id));
    const friendIsBorrowed = Boolean(options.friendCardId && !ownedSet.has(options.friendCardId));
    const canBorrowSlot = Boolean(options.allowBorrow) && !friendIsBorrowed;
    const borrowEligible = canBorrowSlot
      ? eligible.filter(ce => !ownedSet.has(ce.card.id))
      : [];

    return {
      pool: pickTopAndAnchors(ownedEligible, 24),
      borrowPool: canBorrowSlot ? pickTopAndAnchors(borrowEligible, 14) : [],
      friendIsBorrowed,
    };
  }

  /**
   * 求解最佳 5 張（＋1 固定友人）或 6 張種馬配卡
   * 使用貪婪播種 + 精準 1-swap / 2-swap 局部全域搜尋，確保 <25ms 找到全域最優或近最優 Top N 組合
   */
  function findBestDecks(cardEvals, skillEval, options) {
    const slotCount = options.friendCardId ? 5 : 6;
    const friendCardEval = options.friendCardId
      ? cardEvals.find(ce => ce.card.id === options.friendCardId) || null
      : null;

    const { pool, borrowPool, friendIsBorrowed } = buildCandidatePool(cardEvals, {
      ...options,
      coreTargets: skillEval.coreTargets,
    });

    const extraWeights = new Map(options.extraWeights || []);
    const pinnedSkills = options.pinnedSkills || [];
    for (const skName of pinnedSkills) {
      extraWeights.set(skName, (extraWeights.get(skName) || 1.0) * 3.2);
    }
    const topN = options.topN || 5;

    // 確保被鎖定必拿技能的持有卡也進入候選池
    if (pinnedSkills.length) {
      const pinnedSet = new Set(pinnedSkills);
      const excludeNames = new Set(options.excludeCharaNames || []);
      const excludeCardIds = new Set(options.excludeCardIds || []);
      if (friendCardEval) excludeNames.add(friendCardEval.card.name);
      const ownedSet = options.useBox ? new Set(options.ownedCardIds || []) : null;
      const poolIds = new Set(pool.map(x => x.card.id));
      const borrowIds = new Set(borrowPool.map(x => x.card.id));
      for (const skName of pinnedSet) {
        let added = 0;
        for (const ce of cardEvals) {
          if (ce.card.type === '友人' || ce.card.type === '團隊') continue;
          if (excludeCardIds.has(ce.card.id)) continue;
          if (excludeNames.has(ce.card.name)) continue;
          if (ce.card.rarity === 'SR' && options.allowSR === false) continue;
          if (ce.card.rarity === 'R' && !options.allowR) continue;
          const hasSk = ce.goodHints.some(h => h.name === skName) || ce.goodEvents.some(e => e.white === skName);
          if (!hasSk) continue;
          if (!ownedSet || ownedSet.has(ce.card.id)) {
            if (!poolIds.has(ce.card.id)) { pool.push(ce); poolIds.add(ce.card.id); added++; }
          } else if (options.allowBorrow && !friendIsBorrowed) {
            if (!borrowIds.has(ce.card.id)) { borrowPool.push(ce); borrowIds.add(ce.card.id); added++; }
          }
          if (added >= 3) break;
        }
      }
    }

    // 若沒有足夠卡片，回傳所有可用卡
    const totalAvail = pool.length + (borrowPool.length > 0 ? 1 : 0);
    if (pool.length === 0 && borrowPool.length === 0) {
      return { decks: [], friendIsBorrowed, warning: '目前篩選條件（或已勾選的支援卡庫）內沒有可用的支援卡。' };
    }

    // 建構統一搜尋陣列，標記每張卡是否為「租借格」
    const items = [
      ...pool.map(ce => ({ ce, isBorrow: false })),
      ...borrowPool.map(ce => ({ ce, isBorrow: true })),
    ];

    const isValidSet = (arr) => {
      let borrowCnt = 0;
      const names = new Set();
      for (const it of arr) {
        if (it.isBorrow) {
          borrowCnt++;
          if (borrowCnt > 1) return false;
        }
        if (names.has(it.ce.card.name)) return false;
        names.add(it.ce.card.name);
      }
      return true;
    };

    const scoreItems = (arr) => evaluateDeckCombo(arr.map(x => x.ce), friendCardEval, skillEval, extraWeights);

    // 多起點貪婪建構 + 1-opt 爬山 + 強制錨點搜尋
    const seenKeys = new Set();
    const results = [];

    const recordDeck = (arr) => {
      const key = arr.map(x => x.ce.card.id).sort().join(',');
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      const ev = scoreItems(arr);
      const borrowedIds = new Set(arr.filter(x => x.isBorrow).map(x => x.ce.card.id));
      if (friendIsBorrowed && friendCardEval) borrowedIds.add(friendCardEval.card.id);
      results.push({ ...ev, borrowedIds: Array.from(borrowedIds) });
    };

    // 起點集：前 12 張單卡作為種子，確保多樣化探索
    const seeds = items.slice(0, Math.min(14, items.length));
    for (const seed of seeds) {
      let current = [seed];
      // 貪婪補滿至 slotCount
      while (current.length < slotCount) {
        let bestNext = null;
        let bestVal = -Infinity;
        for (const cand of items) {
          if (current.some(x => x.ce.card.id === cand.ce.card.id)) continue;
          const trial = [...current, cand];
          if (!isValidSet(trial)) continue;
          const val = scoreItems(trial).total;
          if (val > bestVal) {
            bestVal = val;
            bestNext = cand;
          }
        }
        if (!bestNext) break;
        current.push(bestNext);
      }
      if (current.length < Math.min(slotCount, totalAvail)) continue;

      // 1-opt 爬山最佳化至收斂
      let improved = true;
      let currentScore = scoreItems(current).total;
      let iter = 0;
      while (improved && iter < 10) {
        improved = false;
        iter++;
        for (let i = 0; i < current.length; i++) {
          for (const cand of items) {
            if (current.some(x => x.ce.card.id === cand.ce.card.id)) continue;
            const trial = current.slice();
            trial[i] = cand;
            if (!isValidSet(trial)) continue;
            const val = scoreItems(trial).total;
            if (val > currentScore + 0.05) {
              current = trial;
              currentScore = val;
              improved = true;
              break;
            }
          }
          if (improved) break;
        }
      }
      recordDeck(current);
    }

    // 額外做一次 2-opt 檢查最強解的鄰域，並收集次優解
    results.sort((a, b) => b.total - a.total);
    if (results.length > 0 && results[0].nonFriendCards.length === slotCount) {
      const topItems = results[0].nonFriendCards.map(ce => ({
        ce,
        isBorrow: results[0].borrowedIds.includes(ce.card.id),
      }));
      const topPool = items.slice(0, Math.min(18, items.length));
      // 檢查所有 1-swap 鄰居作為高品質備選
      for (let i = 0; i < topItems.length; i++) {
        for (const cand of topPool) {
          if (topItems.some(x => x.ce.card.id === cand.ce.card.id)) continue;
          const trial = topItems.slice();
          trial[i] = cand;
          if (!isValidSet(trial)) continue;
          recordDeck(trial);
        }
      }
      // 檢查 2-swap 找看看有沒有更強的全域解
      let bestScore = results[0].total;
      const smallPool = items.slice(0, Math.min(14, items.length));
      for (let i = 0; i < topItems.length; i++) {
        for (let j = i + 1; j < topItems.length; j++) {
          for (let a = 0; a < smallPool.length; a++) {
            const c1 = smallPool[a];
            if (topItems.some((x, idx) => idx !== i && idx !== j && x.ce.card.id === c1.ce.card.id)) continue;
            for (let b = a + 1; b < smallPool.length; b++) {
              const c2 = smallPool[b];
              if (topItems.some((x, idx) => idx !== i && idx !== j && x.ce.card.id === c2.ce.card.id)) continue;
              const trial = topItems.slice();
              trial[i] = c1;
              trial[j] = c2;
              if (!isValidSet(trial)) continue;
              const ev = scoreItems(trial);
              if (ev.total > bestScore + 0.05) {
                bestScore = ev.total;
                recordDeck(trial);
              }
            }
          }
        }
      }
    }

    results.sort((a, b) => b.total - a.total);
    return {
      decks: results.slice(0, topN),
      friendIsBorrowed,
      warning: totalAvail < slotCount ? `可用卡片僅 ${totalAvail} 張（不足 ${slotCount} 張），建議放寬卡庫或開啟租借格。` : null,
    };
  }

  /**
   * 族譜左右互補最佳化：一次算出左家系 (Deck A) + 右家系 (Deck B)
   * 自動避開各自正在培育的種馬同名衝突，並讓兩套合體覆蓋最多核心白因子！
   */
  function findComplementaryDecks(cardEvals, skillEval, options) {
    const leftExcl = options.leftExclude ? [options.leftExclude] : [];
    const rightExcl = options.rightExclude ? [options.rightExclude] : [];

    // Step 1: 算左家系主力 Deck A
    const resA1 = findBestDecks(cardEvals, skillEval, {
      ...options,
      excludeCharaNames: leftExcl,
      topN: 1,
    });
    if (!resA1.decks.length) return null;
    const deckA = resA1.decks[0];

    // Step 2: 根據 Deck A 已覆蓋的技能，動態加權「Deck A 未涵蓋的核心技能」去求 Deck B
    const weightsB = new Map();
    for (const sk of skillEval.scoredList) {
      if (deckA.skillSources.has(sk.name)) {
        // 最核心 T0 技能雙邊疊加仍有價值 (0.62x)，其餘降至 0.42x 騰出空間補新技
        weightsB.set(sk.name, sk.score >= 8.0 ? 0.65 : 0.42);
      } else {
        // A 套沒拿到的核心技，在 B 套給予大幅補洞加權！
        weightsB.set(sk.name, sk.score >= 7.0 ? 1.72 : 1.35);
      }
    }

    const resB = findBestDecks(cardEvals, skillEval, {
      ...options,
      excludeCharaNames: rightExcl,
      extraWeights: weightsB,
      topN: 1,
    });
    if (!resB.decks.length) return { deckA, deckB: null };
    const deckB = resB.decks[0];

    // 計算聯集覆蓋率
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
    };
  }

  /**
   * 現有 6 張配卡體檢：計算分數、稀釋警告、缺漏核心、以及每一格「換哪張卡最賺」
   */
  function diagnoseDeck(deckCardIds, cardEvals, skillEval, options) {
    const evalMap = new Map(cardEvals.map(ce => [ce.card.id, ce]));
    const selected = deckCardIds.map(id => evalMap.get(id)).filter(Boolean);
    if (!selected.length) return null;

    const friendCard = selected.find(ce => ce.card.type === '友人' || ce.card.type === '團隊') || null;
    const nonFriend = selected.filter(ce => ce !== friendCard);

    const current = evaluateDeckCombo(nonFriend, friendCard, skillEval, null);

    // 抓出技能池被無效技稀釋的卡片警告
    const dilutionWarnings = nonFriend
      .filter(ce => ce.poolSize >= 5 && ce.hitRatio < 0.7)
      .map(ce => ({
        card: ce.card,
        hitCount: ce.hitCount,
        poolSize: ce.poolSize,
        hitRatio: Math.round(ce.hitRatio * 100),
        badSkills: ce.badHints.map(b => b.name),
      }));

    // 針對每一個非友人格位，枚舉候選池找最佳 1-for-1 替換建議
    const excludeNames = new Set(options.excludeCharaNames || []);
    const excludeCardIds = new Set(options.excludeCardIds || []);
    const ownedSet = options.useBox ? new Set(options.ownedCardIds || []) : null;
    const allowSR = options.allowSR !== false;

    const swapPool = cardEvals.filter(ce => {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊') return false;
      if (excludeCardIds.has(c.id)) return false;
      if (excludeNames.has(c.name)) return false;
      if (c.rarity === 'SR' && !allowSR) return false;
      if (c.rarity === 'R') return false;
      if (ownedSet && !options.allowBorrow && !ownedSet.has(c.id)) return false;
      return ce.totalScore >= 25;
    }).slice(0, 60);

    const swapSuggestions = [];
    for (let i = 0; i < nonFriend.length; i++) {
      const removed = nonFriend[i];
      const otherNames = new Set(nonFriend.filter((_, idx) => idx !== i).map(x => x.card.name));
      if (friendCard) otherNames.add(friendCard.card.name);
      const otherIds = new Set(nonFriend.filter((_, idx) => idx !== i).map(x => x.card.id));

      let bestSwap = null;
      for (const cand of swapPool) {
        if (cand.card.id === removed.card.id) continue;
        if (otherIds.has(cand.card.id) || otherNames.has(cand.card.name)) continue;

        const trial = nonFriend.slice();
        trial[i] = cand;
        const ev = evaluateDeckCombo(trial, friendCard, skillEval, null);
        const delta = Math.round((ev.total - current.total) * 10) / 10;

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
            slotIndex: i,
            from: removed,
            to: cand,
            delta,
            newTotal: ev.total,
            newCoreHit: ev.hitCores.length,
            gained: gained.slice(0, 6),
            lost: lost.slice(0, 4),
            isBorrowed: Boolean(ownedSet && !ownedSet.has(cand.card.id)),
          };
        }
      }
      if (bestSwap && bestSwap.delta > 1.5) {
        swapSuggestions.push(bestSwap);
      }
    }
    swapSuggestions.sort((a, b) => b.delta - a.delta);

    return {
      current,
      dilutionWarnings,
      swapSuggestions: swapSuggestions.slice(0, 4),
    };
  }

  // =========================================================================
  // 6. 瀏覽器端直接解析 CSV 文字（零後端拖拉更新支援！）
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
    getDistanceType,
    buildDatabase,
    evaluateAllSkills,
    evaluateAllCards,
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
