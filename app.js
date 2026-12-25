/**
 * UmaSpark Visual Edition — Card-First UI/UX Controller
 * Uses official GameTora CDN artwork (3:4 full-art + 128x128 square icon + official type icons)
 * with graceful fallback if offline.
 */
(function () {
  'use strict';

  const E = window.UmaFormulaEngine;
  const STORAGE_BOX_KEY = 'umaspark_owned_cards_v1';
  const STORAGE_MISSING_KEY = 'umaspark_missing_cards_v1';
  const STORAGE_LBS_KEY = 'umaspark_card_lbs_v1';
  const STORAGE_LINEAGE_KEY = 'umaspark_lineage_v3';
  const STORAGE_SETTINGS_KEY = 'umaspark_settings_v1';
  const STORAGE_TOUR_KEY = 'umaspark_tour_done_v1';
  const STORAGE_FEEDBACK_KEY = 'umaspark_feedback_queue_v1';
  const QUICK_LINEAGE_CHARAS = ['愛麗速子', '成田路', '富士奇石', '小栗帽', '北部玄駒', '萊茵實力'];
  const LB_LABELS = ['0破', '1破', '2破', '3破', '滿破'];

  // Official Uma Musume Type Icon Map (verified HTTP 200 on GameTora)
  const TYPE_ICON_URL = {
    '速度': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_00.png',
    '持久力': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_01.png',
    '力量': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_02.png',
    '意志力': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_03.png',
    '智力': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_04.png',
    '友人': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_05.png',
    '團隊': 'https://gametora.com/images/umamusume/icons/utx_ico_obtain_06.png',
  };

  function cardArtUrl(id) {
    return `https://gametora.com/images/umamusume/supports/tex_support_card_${id}.png`;
  }
  function cardThumbUrl(id) {
    return `https://gametora.com/images/umamusume/supports/support_card_s_${id}.png`;
  }

  let db = E.buildDatabase(window.UMA_RAW_DATA);
  let state = {
    presetKey: 'kyoto_2000_shuka',
    track: { ...E.COURSE_PRESETS[0] },
    style: 2,
    staminaMode: 'abundant',
    friendCardId: '30257',
    excludeCharaNames: [],
    innatePresetKey: 'chrono_genesis',
    innateSkills: ['跨越憧憬', '飛躍的預感', '咬住不放', '光明'],
    useBox: false,
    allowBorrow: true,
    allowSR: true,
    scenarioKey: 'island',     // 'island' | 'standard' | 'compact'
    customSpBudget: null,      // optional numeric override
    valuationMode: 'physics',  // 'physics' (v3 1D 馬身 E[ΔL]) | 'classic' (v2 0-10)
    bondUnique: false,         // optional bond >= 80 SP unique bonus
    parentAff: 105,
    gpAff: 21,
    objectiveMode: 'expected', // 'expected' (v3 Exact Dual B&B) | 'coverage' (Exact Coverage B&B)
    pinnedSkills: [],
    activeTab: 'decks',        // decks | box | doctor | explorer
    activeDeckRank: '0',       // '0' | '1' | '2' | '3' | 'dual'
    boxTypeFilter: 'ALL',
    boxRarityFilter: 'SSR',
    explorerMode: 'skills',    // skills | cards
    selectedSkillName: null,
    // 3-Generation 6-Ancestor Lineage Tree State
    lineageWorkflow: 'parents_only', // 'parents_only' | 'fresh'
    lineageActiveNode: 0,            // 0=左親, 1=右親, 2..5=4祖輩
    lineageCharas: ['北部玄駒', '萊茵實力', '愛麗速子', '成田路', '富士奇石', '小栗帽'],
    lineageGpSkills: { 2: [], 3: [], 4: [], 5: [] },
    lineageShowAllP: false,
    doctorSlotIds: ['30257', '30134', '30032', '30242', '30233', '30082'],
    pickerSlotIdx: -1,
  };

  let ownedCardIds = new Set(loadStoredBox());
  let missingCardIds = new Set(loadStoredMissing());
  let cardLbs = loadStoredLbs();
  let latestCalc = null;
  let pendingSkillsCsv = null;
  let pendingCardsCsv = null;

  function loadStoredBox() {
    try {
      const raw = localStorage.getItem(STORAGE_BOX_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(id => typeof id === 'string') : [];
    } catch { return []; }
  }
  function saveStoredBox() {
    try { localStorage.setItem(STORAGE_BOX_KEY, JSON.stringify(Array.from(ownedCardIds))); } catch {}
  }
  function loadStoredMissing() {
    try {
      const raw = localStorage.getItem(STORAGE_MISSING_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(id => typeof id === 'string') : [];
    } catch { return []; }
  }
  function saveStoredMissing() {
    try { localStorage.setItem(STORAGE_MISSING_KEY, JSON.stringify(Array.from(missingCardIds))); } catch {}
  }
  function loadStoredLbs() {
    try {
      const raw = localStorage.getItem(STORAGE_LBS_KEY);
      if (!raw) return {};
      const obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : {};
    } catch { return {}; }
  }
  function saveStoredLbs() {
    try { localStorage.setItem(STORAGE_LBS_KEY, JSON.stringify(cardLbs)); } catch {}
  }
  function loadStoredLineage() {
    try {
      const raw = localStorage.getItem(STORAGE_LINEAGE_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      if (obj.workflow === 'fresh' || obj.workflow === 'parents_only') state.lineageWorkflow = obj.workflow;
      if (Array.isArray(obj.charas) && obj.charas.length === 6) state.lineageCharas = obj.charas.map(x => String(x || ''));
      if (obj.gpSkills && typeof obj.gpSkills === 'object') {
        for (const k of [2, 3, 4, 5]) {
          state.lineageGpSkills[k] = Array.isArray(obj.gpSkills[k]) ? obj.gpSkills[k].map(String) : [];
        }
      }
    } catch {}
  }
  function saveStoredLineage() {
    try {
      localStorage.setItem(STORAGE_LINEAGE_KEY, JSON.stringify({
        workflow: state.lineageWorkflow,
        charas: state.lineageCharas,
        gpSkills: state.lineageGpSkills,
      }));
    } catch {}
  }
  function getCardLb(cardId) {
    return Object.prototype.hasOwnProperty.call(cardLbs, cardId) ? cardLbs[cardId] : 4;
  }
  function setCardLb(cardId, lb) {
    const clamped = Math.max(0, Math.min(4, parseInt(lb, 10) || 0));
    if (clamped === 4) delete cardLbs[cardId];
    else cardLbs[cardId] = clamped;
    saveStoredLbs();
  }
  function loadStoredSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (typeof s.useBox === 'boolean' && ownedCardIds.size > 0) state.useBox = s.useBox;
      if (typeof s.allowBorrow === 'boolean') state.allowBorrow = s.allowBorrow;
      if (typeof s.allowSR === 'boolean') state.allowSR = s.allowSR;
      if (s.objectiveMode === 'expected' || s.objectiveMode === 'coverage') state.objectiveMode = s.objectiveMode;
      if (s.scenarioKey && E.SCENARIO_PRESETS[s.scenarioKey]) state.scenarioKey = s.scenarioKey;
      if (s.valuationMode === 'physics' || s.valuationMode === 'classic') state.valuationMode = s.valuationMode;
      if (typeof s.bondUnique === 'boolean') state.bondUnique = s.bondUnique;
      if (typeof s.customSpBudget === 'number' && s.customSpBudget >= 400) state.customSpBudget = s.customSpBudget;
      if (typeof s.parentAff === 'number' && s.parentAff >= 0) state.parentAff = s.parentAff;
      if (typeof s.gpAff === 'number' && s.gpAff >= 0) state.gpAff = s.gpAff;
      if (s.friendCardId !== undefined) state.friendCardId = String(s.friendCardId || '');
    } catch {}
  }
  function saveStoredSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify({
        useBox: state.useBox,
        allowBorrow: state.allowBorrow,
        allowSR: state.allowSR,
        objectiveMode: state.objectiveMode,
        scenarioKey: state.scenarioKey,
        valuationMode: state.valuationMode,
        bondUnique: state.bondUnique,
        customSpBudget: state.customSpBudget,
        parentAff: state.parentAff,
        gpAff: state.gpAff,
        friendCardId: state.friendCardId,
      }));
    } catch {}
  }

  /**
   * 強制保證卡庫、無此卡、固定友人與體檢卡槽在載入／匯入／更新資料後完全一致合法
   */
  function reconcileStoredState() {
    ownedCardIds = new Set(Array.from(ownedCardIds).filter(id => db.cardById.has(id)));
    missingCardIds = new Set(Array.from(missingCardIds).filter(id => db.cardById.has(id) && !ownedCardIds.has(id)));
    if (state.useBox && ownedCardIds.size === 0) state.useBox = false;
    if (state.friendCardId) {
      const fc = db.cardById.get(state.friendCardId);
      if (!fc || (fc.type !== '友人' && fc.type !== '團隊') || missingCardIds.has(state.friendCardId)) {
        state.friendCardId = '';
      }
    }
    state.doctorSlotIds = state.doctorSlotIds.slice(0, 6).map(id => (id && db.cardById.has(id) ? id : ''));
    while (state.doctorSlotIds.length < 6) state.doctorSlotIds.push('');
    saveStoredBox();
    saveStoredMissing();
    saveStoredSettings();
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Core Pure-Formula Recalculation (v3 Engine + Smart On-Demand Doctor & Lineage)
  // =========================================================================
  function getOptOptions() {
    return {
      friendCardId: state.friendCardId || null,
      excludeCharaNames: state.excludeCharaNames,
      excludeCardIds: Array.from(missingCardIds),
      useBox: state.useBox,
      ownedCardIds: Array.from(ownedCardIds),
      cardLbs,
      allowBorrow: state.allowBorrow,
      allowSR: state.allowSR,
      scenarioKey: state.scenarioKey,
      customSpBudget: state.customSpBudget,
      valuationMode: state.valuationMode,
      objectiveMode: state.objectiveMode,
      pinnedSkills: state.pinnedSkills,
      topN: 4,
    };
  }

  function recalculate() {
    const t0 = performance.now();
    const config = {
      style: state.style,
      staminaMode: state.staminaMode,
      innateSkills: state.innateSkills,
      valuationMode: state.valuationMode,
      scenarioKey: state.scenarioKey,
      customSpBudget: state.customSpBudget,
      cardLbs,
      useBox: state.useBox,
      ownedCardIds: Array.from(ownedCardIds),
      includeUniqueBonus: true,
      bondLevel: state.bondUnique ? 80 : 0,
      friendCardId: state.friendCardId || null,
    };
    const skillEval = E.evaluateAllSkills(db, state.track, config);
    const cardEvals = E.evaluateAllCards(db, skillEval, config);
    const optOptions = getOptOptions();

    const singleRes = E.findBestDecks(cardEvals, skillEval, optOptions);
    const treeRes = state.activeDeckRank === 'dual'
      ? E.optimizeLineageTree(cardEvals, skillEval, {
          ...optOptions,
          workflow: state.lineageWorkflow,
          nodeCharas: state.lineageCharas,
          gpOwnedSkills: state.lineageGpSkills,
          affinity: { parentAff: state.parentAff, gpAff: state.gpAff },
        })
      : null;
    const doctorRes = state.activeTab === 'doctor'
      ? E.diagnoseDeck(state.doctorSlotIds, cardEvals, skillEval, optOptions)
      : null;
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

    if (!state.selectedSkillName || !skillEval.scoreMap.has(state.selectedSkillName)) {
      state.selectedSkillName = skillEval.scoredList[0] ? skillEval.scoredList[0].name : null;
    }

    latestCalc = { skillEval, cardEvals, singleRes, treeRes, doctorRes, elapsedMs };
    renderAll();
  }

  function ensureDoctorCalc() {
    if (!latestCalc) return;
    if (!latestCalc.doctorRes) {
      latestCalc.doctorRes = E.diagnoseDeck(
        state.doctorSlotIds, latestCalc.cardEvals, latestCalc.skillEval, getOptOptions()
      );
    }
  }

  function ensureTreeCalc() {
    if (!latestCalc) return;
    if (!latestCalc.treeRes) {
      const t0 = performance.now();
      latestCalc.treeRes = E.optimizeLineageTree(latestCalc.cardEvals, latestCalc.skillEval, {
        ...getOptOptions(),
        workflow: state.lineageWorkflow,
        nodeCharas: state.lineageCharas,
        gpOwnedSkills: state.lineageGpSkills,
        affinity: { parentAff: state.parentAff, gpAff: state.gpAff },
      });
      latestCalc.elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    }
  }

  // =========================================================================
  // Init & Event Wiring
  // =========================================================================
  function init() {
    loadStoredSettings();
    loadStoredLineage();
    reconcileStoredState();

    // Populate modals & dropdowns
    renderPresetGrid();
    document.getElementById('trackSelect').innerHTML = E.TRACKS.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    populateFriendDropdown();
    populateCharaDropdowns();
    renderBoxTypeIcons();

    const innateSel = document.getElementById('innatePresetSelect');
    innateSel.innerHTML = E.ACE_INNATE_PRESETS.map(p => `<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('');
    innateSel.value = state.innatePresetKey;

    syncTrackInputs();
    syncQuickControls();
    renderExcludeChips();
    renderInnateChips();

    // Navigation Tabs
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Context Ribbon Triggers
    document.getElementById('openTrackModalBtn').addEventListener('click', () => openModal('trackModal'));
    document.getElementById('closeTrackModalBtn').addEventListener('click', () => closeModal('trackModal'));
    document.getElementById('openCondModalBtn').addEventListener('click', () => openModal('condModal'));
    document.getElementById('closeCondModalBtn').addEventListener('click', () => closeModal('condModal'));
    document.getElementById('closeDetailModalBtn').addEventListener('click', () => closeModal('cardDetailModal'));
    document.getElementById('closePickerBtn').addEventListener('click', () => closeModal('pickerModal'));

    ['trackModal', 'condModal', 'cardDetailModal', 'pickerModal'].forEach(id => {
      document.getElementById(id).addEventListener('click', (ev) => {
        if (ev.target.id === id) closeModal(id);
      });
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (tourActive) { endTour(true); return; }
        ['trackModal', 'condModal', 'cardDetailModal', 'pickerModal', 'csvModal', 'scanModal', 'feedbackModal'].forEach(closeModal);
      }
    });

    // Style & Source segmented buttons
    document.querySelectorAll('#styleGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.style = Number(btn.dataset.style);
        syncQuickControls();
        recalculate();
      });
    });

    document.querySelectorAll('#sourceGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wantBox = btn.dataset.src === 'box';
        if (wantBox && ownedCardIds.size === 0) {
          showToast('請先點選你擁有的卡面！');
          switchTab('box');
          return;
        }
        state.useBox = wantBox;
        saveStoredSettings();
        syncQuickControls();
        recalculate();
      });
    });

    // Deck Rank Switcher (#1 / #2 / #3 / #4 / 3-Gen Lineage Tree)
    document.querySelectorAll('#deckRankSwitcher .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeDeckRank = btn.dataset.rank;
        document.querySelectorAll('#deckRankSwitcher .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        if (state.activeDeckRank === 'dual') ensureTreeCalc();
        renderAll();
      });
    });

    // Algorithm Mode Switcher (v3 Exact Dual B&B vs Exact Coverage B&B)
    document.querySelectorAll('#algoModeSwitcher .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.objectiveMode = btn.dataset.algo;
        saveStoredSettings();
        syncQuickControls();
        recalculate();
      });
    });

    // v3 Scenario Preset, Valuation Mode, Custom SP, Affinity & Bond Unique Controls
    document.querySelectorAll('#scenarioGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.scenarioKey = btn.dataset.scen;
        saveStoredSettings();
        syncQuickControls();
        recalculate();
      });
    });
    document.querySelectorAll('#valuationGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.valuationMode = btn.dataset.val;
        saveStoredSettings();
        syncQuickControls();
        recalculate();
      });
    });
    const spIn = document.getElementById('customSpInput');
    if (spIn) {
      spIn.value = state.customSpBudget ? String(state.customSpBudget) : '';
      spIn.addEventListener('change', () => {
        const v = parseInt(spIn.value, 10);
        state.customSpBudget = Number.isFinite(v) && v >= 400 ? v : null;
        if (!state.customSpBudget) spIn.value = '';
        saveStoredSettings();
        recalculate();
      });
    }
    const pAffIn = document.getElementById('parentAffInput');
    const gAffIn = document.getElementById('gpAffInput');
    if (pAffIn) {
      pAffIn.value = String(state.parentAff);
      pAffIn.addEventListener('change', () => {
        state.parentAff = Math.max(0, Math.min(300, parseInt(pAffIn.value, 10) || 0));
        saveStoredSettings();
        if (latestCalc) latestCalc.treeRes = null;
        if (state.activeDeckRank === 'dual') ensureTreeCalc();
        renderAll();
      });
    }
    if (gAffIn) {
      gAffIn.value = String(state.gpAff);
      gAffIn.addEventListener('change', () => {
        state.gpAff = Math.max(0, Math.min(200, parseInt(gAffIn.value, 10) || 0));
        saveStoredSettings();
        if (latestCalc) latestCalc.treeRes = null;
        if (state.activeDeckRank === 'dual') ensureTreeCalc();
        renderAll();
      });
    }
    const bondToggle = document.getElementById('bondUniqueToggle');
    if (bondToggle) {
      bondToggle.checked = state.bondUnique;
      bondToggle.addEventListener('change', (ev) => {
        state.bondUnique = ev.target.checked;
        saveStoredSettings();
        recalculate();
      });
    }

    // Custom track inputs inside Track Modal (clears preset geometry so engine synthesizes fresh intervals)
    const trackFields = [
      ['trackSelect', 'trackId', Number],
      ['distanceInput', 'distance', Number],
      ['groundSelect', 'groundType', Number],
      ['rotationSelect', 'rotation', Number],
      ['seasonSelect', 'season', Number],
      ['weatherSelect', 'weather', Number],
      ['condSelect', 'groundCond', Number],
      ['downhillSelect', 'downhillZone', String],
      ['uphillSelect', 'uphillZone', String],
      ['lateZoneSelect', 'lateStartZone', String],
      ['lateDelayInput', 'lateToFinalCorner', Number],
    ];
    for (const [id, key, cast] of trackFields) {
      document.getElementById(id).addEventListener('change', (ev) => {
        state.presetKey = 'custom';
        state.track = { ...state.track, [key]: cast(ev.target.value), geometry: null };
        delete state.track.isDirtGrade;
        if (key === 'distance' || key === 'lateToFinalCorner') {
          const lateStart = Math.round(state.track.distance * 2 / 3);
          state.track.finalCornerRemain = Math.max(0, state.track.distance - (lateStart + (state.track.lateToFinalCorner || 0)));
        }
        renderPresetGrid();
        recalculate();
      });
    }
    ['nightCheck', 'straightCourseCheck'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', (ev) => {
        state.presetKey = 'custom';
        const field = id === 'nightCheck' ? 'isNight' : 'isStraightCourse';
        state.track = { ...state.track, [field]: ev.target.checked };
        if (field === 'isStraightCourse') state.track.geometry = null;
        renderPresetGrid();
        recalculate();
      });
    });

    // Condition modal events
    document.getElementById('friendSelect').addEventListener('change', (ev) => {
      state.friendCardId = ev.target.value;
      saveStoredSettings();
      recalculate();
    });
    document.querySelectorAll('#staminaGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.staminaMode = btn.dataset.stam;
        syncQuickControls();
        recalculate();
      });
    });
    document.getElementById('extraExcludeSelect').addEventListener('change', (ev) => {
      const n = ev.target.value;
      if (n && !state.excludeCharaNames.includes(n)) {
        state.excludeCharaNames.push(n);
        renderExcludeChips();
        recalculate();
      }
      ev.target.value = '';
    });
    document.getElementById('clearExclBtn').addEventListener('click', () => {
      state.excludeCharaNames = [];
      renderExcludeChips();
      recalculate();
    });
    innateSel.addEventListener('change', () => {
      state.innatePresetKey = innateSel.value;
      const p = E.ACE_INNATE_PRESETS.find(x => x.key === innateSel.value);
      state.innateSkills = p ? [...p.skills] : [];
      renderInnateChips();
      recalculate();
    });
    document.getElementById('allowBorrowToggle').checked = state.allowBorrow;
    document.getElementById('allowSrToggle').checked = state.allowSR;
    document.getElementById('allowBorrowToggle').addEventListener('change', (ev) => {
      state.allowBorrow = ev.target.checked; saveStoredSettings(); recalculate();
    });
    document.getElementById('allowSrToggle').addEventListener('change', (ev) => {
      state.allowSR = ev.target.checked; saveStoredSettings(); recalculate();
    });
    document.getElementById('clearPinsBtn').addEventListener('click', () => {
      state.pinnedSkills = []; recalculate();
    });
    document.getElementById('clearMissingBtn').addEventListener('click', () => {
      if (!missingCardIds.size) return;
      missingCardIds.clear();
      saveStoredMissing();
      recalculate();
      showToast('已復原所有標記「無此卡」的支援卡');
    });

    // Box Tab Events
    document.querySelectorAll('#boxRaritySeg .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.boxRarityFilter = btn.dataset.rar;
        document.querySelectorAll('#boxRaritySeg .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderBoxWall();
      });
    });
    ['boxSearchInput', 'boxSortSelect', 'boxOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderBoxWall);
    });
    document.getElementById('boxApplyAndGoBtn').addEventListener('click', () => {
      if (ownedCardIds.size === 0) { showToast('請先點選幾張擁有的卡面！'); return; }
      state.useBox = true;
      saveStoredSettings();
      syncQuickControls();
      switchTab('decks');
      recalculate();
      showToast(`已套用我的卡庫（${ownedCardIds.size}張）！`);
    });
    document.getElementById('boxSelectVisibleBtn').addEventListener('click', () => {
      const list = getFilteredBoxCards();
      for (const ce of list) { ownedCardIds.add(ce.card.id); missingCardIds.delete(ce.card.id); }
      saveStoredBox();
      saveStoredMissing();
      recalculate();
      showToast(`已全選本頁 ${list.length} 張卡`);
    });
    document.getElementById('boxSelectAllSrBtn').addEventListener('click', () => {
      let n = 0;
      for (const c of db.cards) if (c.rarity === 'SR') { ownedCardIds.add(c.id); missingCardIds.delete(c.id); n++; }
      saveStoredBox();
      saveStoredMissing();
      recalculate();
      showToast(`已全選所有 SR（${n}張）`);
    });
    document.getElementById('boxClearAllBtn').addEventListener('click', () => {
      if (!ownedCardIds.size || !confirm('確定清空全部已選卡庫嗎？')) return;
      ownedCardIds.clear();
      state.useBox = false;
      saveStoredBox();
      saveStoredSettings();
      syncQuickControls();
      recalculate();
      showToast('已清空卡庫');
    });
    document.getElementById('boxExportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({
        exportedAt: new Date().toISOString(),
        ownedCardIds: Array.from(ownedCardIds),
        missingCardIds: Array.from(missingCardIds),
        cardLbs,
      }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `umaspark_box_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已下載卡庫、突破數與無此卡備份 JSON');
    });
    document.getElementById('boxImportBtn').addEventListener('click', () => document.getElementById('boxImportInput').click());
    document.getElementById('boxImportInput').addEventListener('change', (ev) => {
      const f = ev.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          const ids = Array.isArray(obj) ? obj : (obj.ownedCardIds || []);
          ownedCardIds = new Set(ids.map(String).filter(id => db.cardById.has(id)));
          if (!Array.isArray(obj) && Array.isArray(obj.missingCardIds)) {
            missingCardIds = new Set(obj.missingCardIds.map(String).filter(id => db.cardById.has(id) && !ownedCardIds.has(id)));
          }
          if (!Array.isArray(obj) && obj.cardLbs && typeof obj.cardLbs === 'object') {
            const cleanLbs = {};
            for (const [k, v] of Object.entries(obj.cardLbs)) {
              const n = parseInt(v, 10);
              if (db.cardById.has(k) && n >= 0 && n <= 3) cleanLbs[k] = n;
            }
            cardLbs = cleanLbs;
            saveStoredLbs();
          }
          reconcileStoredState();
          populateFriendDropdown();
          syncQuickControls();
          recalculate();
          showToast(`成功匯入 ${ownedCardIds.size} 張支援卡${missingCardIds.size ? `（含 ${missingCardIds.size} 張無此卡記錄）` : ''}`);
        } catch { showToast('JSON 格式錯誤'); }
      };
      r.readAsText(f);
      ev.target.value = '';
    });

    // Doctor Tab Events
    document.getElementById('loadImg4Btn').addEventListener('click', () => {
      state.doctorSlotIds = ['30257', '30134', '30032', '30242', '30233', '30082'];
      recalculate();
      showToast('已載入圖 4 愛麗速子範例');
    });
    document.getElementById('loadBestToDoctorBtn').addEventListener('click', () => {
      if (latestCalc && latestCalc.singleRes.decks[0]) {
        const ids = latestCalc.singleRes.decks[0].cards.map(x => x.card.id);
        while (ids.length < 6) ids.push('');
        state.doctorSlotIds = ids.slice(0, 6);
        recalculate();
      }
    });
    document.getElementById('clearDoctorBtn').addEventListener('click', () => {
      state.doctorSlotIds = ['', '', '', '', '', ''];
      recalculate();
    });

    // Explorer Mode
    document.getElementById('expSkillsBtn').addEventListener('click', () => {
      state.explorerMode = 'skills';
      document.getElementById('expSkillsBtn').classList.add('active');
      document.getElementById('expCardsBtn').classList.remove('active');
      document.getElementById('expSkillsPane').classList.remove('hidden');
      document.getElementById('expCardsPane').classList.add('hidden');
      renderSkillExplorer();
    });
    document.getElementById('expCardsBtn').addEventListener('click', () => {
      state.explorerMode = 'cards';
      document.getElementById('expCardsBtn').classList.add('active');
      document.getElementById('expSkillsBtn').classList.remove('active');
      document.getElementById('expCardsPane').classList.remove('hidden');
      document.getElementById('expSkillsPane').classList.add('hidden');
      renderCardRankGrid();
    });
    ['skillSearchInput', 'skillTierSelect', 'skillCatSelect'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderSkillExplorer);
    });
    ['cardSearchInput', 'cardRaritySelect', 'cardTypeSelect', 'cardOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderCardRankGrid);
    });

    // Picker Filters
    ['pickerSearchInput', 'pickerTypeSelect', 'pickerOwnedOnly'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderPickerGrid);
    });

    document.getElementById('copySummaryBtn').addEventListener('click', copyStreamSummary);
    initCsvModal();
    initScanModal();
    initFeedbackModal();
    initTour();
  }

  function openModal(id) {
    document.getElementById(id).classList.add('open');
    document.body.classList.add('modal-open');
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove('open');
    if (!document.querySelector('.modal-backdrop.open')) {
      document.body.classList.remove('modal-open');
    }
  }

  function renderPresetGrid() {
    const grid = document.getElementById('presetGrid');
    grid.innerHTML = E.COURSE_PRESETS.map(p => {
      const act = state.presetKey === p.key;
      const [name, rest] = p.label.split('｜');
      return `
        <button type="button" class="preset-card ${act ? 'active' : ''}" data-preset="${esc(p.key)}">
          <div style="font-weight:700; font-size:13px; color:var(--text-1);">${esc(name)}</div>
          <div style="font-size:11.5px; color:var(--text-2); margin-top:2px;">${esc(rest || '')}</div>
        </button>
      `;
    }).join('');
    grid.querySelectorAll('.preset-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = E.COURSE_PRESETS.find(x => x.key === btn.dataset.preset);
        if (!p) return;
        state.presetKey = p.key;
        state.track = { ...p };
        state.style = p.defaultStyle;
        state.staminaMode = p.defaultStaminaMode;
        syncTrackInputs();
        syncQuickControls();
        renderPresetGrid();
        closeModal('trackModal');
        recalculate();
      });
    });
  }

  function renderBoxTypeIcons() {
    const wrap = document.getElementById('boxTypeIcons');
    const types = ['速度', '持久力', '力量', '意志力', '智力', '友人', '團隊'];
    wrap.innerHTML = `<button type="button" class="type-filter-btn type-filter-all active" data-t="ALL">全部</button>` +
      types.map(t =>
        `<button type="button" class="type-filter-btn" data-t="${esc(t)}" title="${esc(t)}"><img referrerpolicy="no-referrer" src="${TYPE_ICON_URL[t]}" alt="${esc(t)}"></button>`
      ).join('');
    wrap.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        state.boxTypeFilter = btn.dataset.t;
        wrap.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
        renderBoxWall();
      });
    });
  }

  function populateFriendDropdown() {
    const sel = document.getElementById('friendSelect');
    const friends = db.cards
      .filter(c => (c.type === '友人' || c.type === '團隊') && c.rarity === 'SSR')
      .sort((a, b) => (b.twDate || '').localeCompare(a.twDate || ''));
    sel.innerHTML = `<option value="">不綁定（6 張自由格）</option>` +
      friends.map(c => {
        const isMiss = missingCardIds.has(c.id);
        return `<option value="${esc(c.id)}" ${isMiss ? 'disabled' : ''}>${esc(c.name)} [${esc(c.title)}]${isMiss ? '（已標無此卡）' : ''}</option>`;
      }).join('');
    if (!friends.some(c => c.id === state.friendCardId && !missingCardIds.has(c.id))) {
      state.friendCardId = '';
    }
    sel.value = state.friendCardId;
  }

  function populateCharaDropdowns() {
    const opts = db.allCharacterNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    document.getElementById('extraExcludeSelect').innerHTML = `<option value="">＋ 加入其他角色排除...</option>` + opts;
  }

  function syncTrackInputs() {
    const t = state.track;
    document.getElementById('trackSelect').value = String(t.trackId);
    document.getElementById('distanceInput').value = String(t.distance);
    document.getElementById('groundSelect').value = String(t.groundType);
    document.getElementById('rotationSelect').value = String(t.rotation);
    document.getElementById('seasonSelect').value = String(t.season);
    document.getElementById('weatherSelect').value = String(t.weather);
    document.getElementById('condSelect').value = String(t.groundCond);
    document.getElementById('downhillSelect').value = t.downhillZone;
    document.getElementById('uphillSelect').value = t.uphillZone;
    document.getElementById('lateZoneSelect').value = t.lateStartZone;
    document.getElementById('lateDelayInput').value = String(t.lateToFinalCorner || 0);
    const nChk = document.getElementById('nightCheck');
    const sChk = document.getElementById('straightCourseCheck');
    if (nChk) nChk.checked = Boolean(t.isNight);
    if (sChk) sChk.checked = Boolean(t.isStraightCourse);
  }

  function syncQuickControls() {
    document.querySelectorAll('#styleGroup .seg-btn').forEach(b => b.classList.toggle('active-emerald', Number(b.dataset.style) === state.style));
    document.querySelectorAll('#sourceGroup .seg-btn').forEach(b => b.classList.toggle('active-emerald', (b.dataset.src === 'box') === state.useBox));
    document.querySelectorAll('#staminaGroup .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.stam === state.staminaMode));
    document.querySelectorAll('#algoModeSwitcher .seg-btn').forEach(b => b.classList.toggle('active-emerald', b.dataset.algo === state.objectiveMode));
    document.querySelectorAll('#scenarioGroup .seg-btn').forEach(b => b.classList.toggle('active-emerald', b.dataset.scen === state.scenarioKey));
    document.querySelectorAll('#valuationGroup .seg-btn').forEach(b => b.classList.toggle('active-emerald', b.dataset.val === state.valuationMode));
  }

  function renderExcludeChips() {
    const wrap = document.getElementById('quickCharaChips');
    const allShow = Array.from(new Set([...QUICK_LINEAGE_CHARAS, ...state.excludeCharaNames]));
    wrap.innerHTML = allShow.map(name => {
      const act = state.excludeCharaNames.includes(name);
      return `<button type="button" class="cov-pill ${act ? 'cov-miss' : ''}" style="${act ? '' : 'background:var(--bg-elevated);color:var(--text-2);border:1px solid var(--border);cursor:pointer;'}" data-excl="${esc(name)}">${act ? '✕ ' : ''}${esc(name)}</button>`;
    }).join('');
    wrap.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        const n = b.dataset.excl;
        state.excludeCharaNames = state.excludeCharaNames.includes(n)
          ? state.excludeCharaNames.filter(x => x !== n)
          : [...state.excludeCharaNames, n];
        renderExcludeChips();
        recalculate();
      });
    });
  }

  function renderInnateChips() {
    const wrap = document.getElementById('innateChips');
    if (!state.innateSkills.length) {
      wrap.innerHTML = `<span class="text-muted" style="font-size:12px;">無（全部白技以標準權重計算）</span>`;
      return;
    }
    wrap.innerHTML = state.innateSkills.map(sk =>
      `<button type="button" class="cov-pill cov-pin" data-innate="${esc(sk)}">✕ ${esc(sk)}</button>`
    ).join('');
    wrap.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        state.innateSkills = state.innateSkills.filter(x => x !== b.dataset.innate);
        renderInnateChips();
        recalculate();
      });
    });
  }

  function togglePinSkill(skillName) {
    if (state.pinnedSkills.includes(skillName)) {
      state.pinnedSkills = state.pinnedSkills.filter(x => x !== skillName);
      showToast(`已取消釘選「${skillName}」`);
    } else {
      state.pinnedSkills.push(skillName);
      showToast(`已釘選必拿「${skillName}」`);
    }
    recalculate();
  }

  function markCardMissing(cardId) {
    const card = db.cardById.get(cardId);
    if (!card) return;

    // 記錄換卡前目前顯示配卡的 IDs，方便告訴使用者換上了哪張卡
    const prevIds = new Set();
    if (latestCalc && state.activeDeckRank !== 'dual') {
      const idx = Number(state.activeDeckRank) || 0;
      const d = latestCalc.singleRes.decks[idx] || latestCalc.singleRes.decks[0];
      if (d) d.cards.forEach(ce => prevIds.add(ce.card.id));
    }

    missingCardIds.add(cardId);
    ownedCardIds.delete(cardId);
    let unboundFriend = false;
    if (state.friendCardId === cardId) {
      state.friendCardId = '';
      document.getElementById('friendSelect').value = '';
      saveStoredSettings();
      unboundFriend = true;
    }
    saveStoredMissing();
    saveStoredBox();
    populateFriendDropdown();
    recalculate();

    // 找出新補進來的替代卡名
    let replacedBy = null;
    if (latestCalc && state.activeDeckRank !== 'dual') {
      const idx = Number(state.activeDeckRank) || 0;
      const d = latestCalc.singleRes.decks[idx] || latestCalc.singleRes.decks[0];
      if (d) {
        const added = d.cards.find(ce => !prevIds.has(ce.card.id));
        if (added) replacedBy = added.card;
      }
    }

    if (replacedBy) {
      showToast(`已記錄無「${card.name}」，換成「${replacedBy.name} [${replacedBy.title}]」`);
    } else if (unboundFriend) {
      showToast(`已記錄無「${card.name}」並取消固定友人，已重新配卡`);
    } else {
      showToast(`已記錄無「${card.name} [${card.title}]」，已重新配卡`);
    }
  }

  function restoreMissingCard(cardId) {
    const card = db.cardById.get(cardId);
    missingCardIds.delete(cardId);
    saveStoredMissing();
    populateFriendDropdown();
    recalculate();
    if (card) showToast(`已復原「${card.name} [${card.title}]」回推薦池`);
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(b => {
      const act = b.dataset.tab === tabId;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', String(act));
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== `tab-${tabId}`));
    if (tabId === 'doctor') ensureDoctorCalc();
    // Scroll into view cleanly when switching tabs on mobile
    if (window.innerWidth <= 768) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    renderActiveTab();
  }

  // =========================================================================
  // Master Renderers
  // =========================================================================
  function renderAll() {
    if (!latestCalc) return;
    document.getElementById('dataMetaBadge').textContent = `0 Token · 台服 ${db.latestTwDate}`;
    document.querySelectorAll('.tab-box-count').forEach(el => {
      el.textContent = String(ownedCardIds.size);
      el.classList.toggle('has-count', ownedCardIds.size > 0);
    });
    document.getElementById('srcBoxBtn').textContent = `我的卡庫 (${ownedCardIds.size})`;
    syncQuickControls();

    // Update Context Ribbon Track Text
    const t = state.track;
    const tName = (E.TRACKS.find(x => x.id === t.trackId) || {}).name || '';
    const gName = t.groundType === 1 ? '草地' : '沙地';
    const rName = t.rotation === 1 ? '順時針' : '逆時針';
    const sName = { 1: '春天', 2: '夏天', 3: '秋天', 4: '冬天' }[t.season];
    const wName = { 1: '晴天', 2: '陰天', 3: '雨天', 4: '雪天' }[t.weather];
    const cName = { 1: '良好', 2: '稍重', 3: '重', 4: '不良' }[t.groundCond];
    const downTag = { cross_late: '下坡跨終盤', late_early: '終盤下坡', mid: '中盤下坡', early: '序盤下坡', none: '無下坡' }[t.downhillZone] || '下坡自訂';
    const presetObj = E.COURSE_PRESETS.find(p => p.key === state.presetKey);
    const raceTitle = presetObj ? presetObj.label.split('｜')[0] + '｜' : '';

    document.getElementById('ribbonTrackTitle').textContent = `${raceTitle}${tName} ${gName} ${t.distance}m`;
    document.getElementById('ribbonTrackSub').textContent = `${rName} · ${sName} · ${wName} · ${cName} · ${downTag}${t.isNight ? ' · 夜間' : ''}`;

    // Condition summary button text
    const fCard = state.friendCardId ? db.cardById.get(state.friendCardId) : null;
    const scenObj = E.SCENARIO_PRESETS[state.scenarioKey] || E.SCENARIO_PRESETS.island;
    const condParts = [
      state.customSpBudget ? `${state.customSpBudget}SP` : scenObj.shortLabel,
      state.valuationMode === 'physics' ? '馬身v3' : '經典v2',
      fCard ? `友人：${fCard.name}` : '無綁定友人',
      state.excludeCharaNames.length ? `排除：${state.excludeCharaNames.join('/')}` : null,
      state.innateSkills.length ? `自帶(${state.innateSkills.length})` : null,
    ].filter(Boolean);
    document.getElementById('condSummaryText').textContent = condParts.join(' · ');

    // Pinned Strip
    const pinStrip = document.getElementById('pinnedStrip');
    if (state.pinnedSkills.length) {
      pinStrip.classList.remove('hidden');
      document.getElementById('pinnedChips').innerHTML = state.pinnedSkills.map(sk =>
        `<button type="button" class="cov-pill cov-pin" data-unpin="${esc(sk)}">✕ ${esc(sk)}</button>`
      ).join('');
      document.querySelectorAll('#pinnedChips button').forEach(b => b.addEventListener('click', () => togglePinSkill(b.dataset.unpin)));
    } else {
      pinStrip.classList.add('hidden');
    }

    // Missing Cards Strip (Recorded via "我無此卡")
    const missStrip = document.getElementById('missingStrip');
    if (missingCardIds.size > 0) {
      missStrip.classList.remove('hidden');
      const missCards = Array.from(missingCardIds).map(id => db.cardById.get(id)).filter(Boolean);
      document.getElementById('missingChips').innerHTML = missCards.map(c =>
        `<button type="button" class="missing-chip" data-restore-id="${esc(c.id)}" title="點擊復原「${esc(c.fullName)}」">
          <img referrerpolicy="no-referrer" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          <span>${esc(c.name)}[${esc(c.title.slice(0, 4))}]</span>
          <span style="opacity:0.75;">✕</span>
        </button>`
      ).join('');
      document.querySelectorAll('#missingChips [data-restore-id]').forEach(b => {
        b.addEventListener('click', () => restoreMissingCard(b.dataset.restoreId));
      });
    } else {
      missStrip.classList.add('hidden');
    }

    const modeStr = state.objectiveMode === 'expected'
      ? (state.valuationMode === 'physics' ? 'v3 馬身物理＋Exact Dual B&B' : 'v3 經典期望＋Exact Dual B&B')
      : 'Exact B&B 全域最優';
    document.getElementById('calcMetaText').textContent =
      `${modeStr} · 有效白技 ${latestCalc.skillEval.scoredList.length} 項 · 避坑 ${latestCalc.skillEval.trapList.length} 項 · ${latestCalc.elapsedMs} ms`;

    renderActiveTab();
  }

  function renderActiveTab() {
    if (state.activeTab === 'decks') renderDecksStage();
    else if (state.activeTab === 'box') renderBoxWall();
    else if (state.activeTab === 'doctor') renderDoctorTab();
    else if (state.activeTab === 'explorer') {
      if (state.explorerMode === 'skills') renderSkillExplorer();
      else renderCardRankGrid();
    }
  }

  // =========================================================================
  // Shared Full-Art Support Card Component
  // =========================================================================
  function renderArtCardHtml(ce, options) {
    const c = ce.card;
    const isFriend = c.type === '友人' || c.type === '團隊';
    const isBorrowed = options && options.borrowedIds && options.borrowedIds.includes(c.id);
    const isOwned = ownedCardIds.has(c.id);

    const topHints = ce.goodHints.slice(0, 3);
    const chosenBranch = ce.chosenGoldBranch || (options && options.chosenBranches && options.chosenBranches[c.id]);
    const extraEvt = !chosenBranch ? ce.goodEvents.find(e => !e.alreadyHint) : null;
    const typeIcon = TYPE_ICON_URL[c.type] || '';
    const showLbTag = state.useBox && isOwned && !isBorrowed && c.activeLb != null && c.activeLb < 4;

    return `
      <div class="art-card ${isBorrowed ? 'is-borrowed' : ''} ${isOwned && !isBorrowed ? 'is-owned-glow' : ''}" data-inspect-id="${esc(c.id)}">
        <div class="art-frame">
          <img class="art-img" referrerpolicy="no-referrer" loading="lazy" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
          <div class="art-top-left">
            <span class="rarity-chip rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
            ${isBorrowed ? `<span class="ribbon-borrow">好友租借</span>` : (isOwned ? `<span class="ribbon-owned">${showLbTag ? LB_LABELS[c.activeLb] : '✓ 已擁有'}</span>` : '')}
          </div>
          ${typeIcon ? `<div class="art-type-icon" title="${esc(c.type)}"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
          <div class="art-scrim">
            <div class="art-name">${esc(c.name)}</div>
            <div class="art-title">${esc(c.title)}</div>
          </div>
        </div>
        <div class="art-skills-bar">
          ${topHints.map(h => `<div class="art-sk-line ${h.tier === 'T0' ? 't0' : ''}"><span>${esc(h.name)}</span></div>`).join('')}
          ${chosenBranch ? `<div class="art-sk-line evt" title="此多金技卡於本場最佳事件選項"><span>選：${esc(chosenBranch.join('＋'))} ★</span></div>` : ''}
          ${extraEvt ? `<div class="art-sk-line evt"><span>事：${esc(extraEvt.white)}${extraEvt.isGold ? ' ★' : ''}</span></div>` : ''}
          ${!topHints.length && !extraEvt && !chosenBranch ? `<div class="art-sk-line text-muted"><span>${isFriend ? '劇本強化／事件' : '點卡看詳情'}</span></div>` : ''}
        </div>
        ${options && options.allowMarkMissing ? `
          <div class="art-card-footer">
            <button type="button" class="missing-btn" data-mark-missing="${esc(c.id)}" title="標記沒有這張卡並立即換一張適合的替代卡">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
              我無此卡
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function bindCardInspectClicks(rootEl) {
    rootEl.querySelectorAll('[data-mark-missing]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        markCardMissing(btn.dataset.markMissing);
      });
    });
    rootEl.querySelectorAll('[data-inspect-id]').forEach(el => {
      el.addEventListener('click', () => openCardDetailModal(el.dataset.inspectId));
    });
  }

  // =========================================================================
  // TAB 1: Hero 6-Card Deck Showcase + 3-Generation 6-Ancestor Lineage Tree
  // =========================================================================
  let reportDeckRegistry = new Map();

  function renderSingleDeckStage(deck, heading, coreTotal, reportMeta) {
    const idsStr = deck.cards.map(x => x.card.id).join(',');
    const reportKey = `rk_${reportDeckRegistry.size}`;
    reportDeckRegistry.set(reportKey, {
      source: (reportMeta && reportMeta.source) || 'recommend',
      label: (reportMeta && reportMeta.label) || heading,
      deck,
    });
    const isExp = state.objectiveMode === 'expected' && deck.expectedValue !== null;
    const isPhys = state.valuationMode === 'physics';
    const valStr = isPhys ? `期望 +${deck.expectedValue.toFixed(2)} 馬身` : `期望值 ${deck.expectedValue.toFixed(1)}`;
    const certTag = deck.certified ? ' · Exact認證' : '';
    const metricBadges = isExp
      ? `<span class="badge badge-emerald tabular" title="v3 全卡池對偶分支定界＋多金自選＋SP預算模型">${valStr} · 預計 ${deck.expectedSparks.toFixed(1)} 顆白因子</span>
         <span class="badge badge-cyan tabular">核心覆蓋 ${deck.hitCores.length} / ${coreTotal}（期望 ${deck.expectedCoreSparks.toFixed(2)} 顆）</span>
         <span class="badge badge-muted tabular" title="預估白技SP花費／預算，以及總涵蓋有效白技數">SP ${deck.spSpent}/${deck.spBudget} · ${deck.coveredSkillCount} 技${certTag}</span>`
      : `<span class="badge badge-emerald tabular">核心覆蓋 ${deck.hitCores.length} / ${coreTotal}</span>
         <span class="badge badge-cyan tabular">${deck.certified ? 'Exact 全域最優 · ' : ''}評分 ${deck.total}</span>
         <span class="badge badge-muted tabular">共 ${deck.coveredSkillCount} 種有效白技${deck.expectedValue != null ? ` · ${valStr}` : ''}</span>`;

    return `
      <div class="deck-stage" style="margin-bottom:16px;">
        <div class="deck-stage-head">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:16px;">${esc(heading)}</strong>
            ${metricBadges}
          </div>
          <div class="deck-head-actions">
            <button type="button" class="btn btn-xs btn-feedback report-deck-btn" data-report-key="${esc(reportKey)}" title="覺得這組牌怪怪的？一鍵複製回報內容幫演算法對答案">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
              回報牌組問題
            </button>
            <button type="button" class="btn btn-xs btn-ghost send-doctor-btn" data-ids="${esc(idsStr)}">帶入配卡體檢</button>
          </div>
        </div>

        <div class="deck-cards-row">
          ${deck.cards.map(ce => renderArtCardHtml(ce, { borrowedIds: deck.borrowedIds, chosenBranches: deck.chosenBranches, allowMarkMissing: true })).join('')}
        </div>

        <div class="insight-grid">
          <div class="insight-box">
            <div class="insight-title">
              <span class="text-emerald">已覆蓋核心白因子（${deck.hitCores.length}）</span>
              <span style="font-size:11px; color:var(--text-3);">×2 = 雙卡疊出 · ★ = 金技雙倍白因子率</span>
            </div>
            <div class="chip-wrap">
              ${deck.hitCores.map(sk => {
                const src = deck.skillSources.get(sk.name);
                const multStr = src && src.hintCount >= 2 ? ` ×${src.hintCount}` : '';
                const goldStr = src && src.evtGold ? ' ★' : '';
                const dlTip = isPhys ? ` (+${sk.dl.toFixed(2)}馬身)` : ` (${sk.score}分)`;
                return `<span class="cov-pill cov-hit" title="${esc(sk.name)}${dlTip}">${esc(sk.name)}${multStr}${goldStr}</span>`;
              }).join('')}
            </div>
          </div>

          <div class="insight-box">
            <div class="insight-title">
              <span class="text-rose">未涵蓋核心（點擊可直接釘選補齊）</span>
            </div>
            <div class="chip-wrap">
              ${deck.missCores.length
                ? deck.missCores.map(sk => `<button type="button" class="cov-pill cov-miss pin-trigger-btn" data-pin="${esc(sk.name)}">＋ 釘選 ${esc(sk.name)}</button>`).join('')
                : `<span class="text-emerald" style="font-size:12.5px; font-weight:600;">全部 ${coreTotal} 項核心白因子 100% 覆蓋！</span>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderLineageStage(container, treeRes, skillEval) {
    const coreTotal = skillEval.coreTargets.length;
    const isPhys = treeRes.isPhys;
    const charaOptsHtml = (selected) =>
      `<option value="">不排除</option>` +
      db.allCharacterNames.map(n => `<option value="${esc(n)}" ${n === selected ? 'selected' : ''}>${esc(n)}</option>`).join('');

    const activeIdx = Math.max(0, Math.min(5, state.lineageActiveNode));
    const activeNode = treeRes.nodes[activeIdx];
    const renderNodeCard = (n) => {
      const node = treeRes.nodes[n];
      const act = n === activeIdx;
      const gpCnt = (state.lineageGpSkills[n] || []).length;
      const statusBadge = state.lineageWorkflow === 'parents_only' && n >= 2
        ? `<span class="badge ${gpCnt ? 'badge-emerald' : 'badge-muted'} tabular">${gpCnt ? `已勾 ${gpCnt} 技` : '點此勾已刷白技'}</span>`
        : (node.deck ? `<span class="badge badge-cyan tabular">核心 ${node.deck.hitCores.length}/${coreTotal}</span>` : `<span class="badge badge-muted">無解</span>`);
      return `
        <div class="lineage-node ${act ? 'active' : ''}" data-lineage-node="${n}">
          <div class="lineage-node-top">
            <span class="${n < 2 ? 'lineage-role-parent' : 'lineage-role-gp'}">${esc(node.role)}</span>
            ${statusBadge}
          </div>
          <select class="select lineage-chara-sel" data-chara-node="${n}" style="width:100%; min-height:30px; font-size:12px;">
            ${charaOptsHtml(state.lineageCharas[n])}
          </select>
        </div>
      `;
    };

    const shownP = state.lineageShowAllP ? treeRes.coreInheritances : treeRes.coreInheritances.slice(0, 6);
    const jBadge = isPhys
      ? `本體最終期望 ＋${treeRes.totalAceJ.toFixed(2)} 馬身`
      : `本體最終期望價值 ${treeRes.totalAceJ.toFixed(1)}`;

    let html = `
      <div class="lineage-panel">
        <div class="lineage-head">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <div id="lineageWorkflowSeg" class="seg">
              <button type="button" class="seg-btn ${state.lineageWorkflow === 'parents_only' ? 'active-emerald' : ''}" data-wf="parents_only" title="勾選 4 隻祖輩已經刷到的核心白因子，精準推算左右父母最佳補洞＆雙疊配卡">祖輩已刷完 → 最佳化父母</button>
              <button type="button" class="seg-btn ${state.lineageWorkflow === 'fresh' ? 'active-emerald' : ''}" data-wf="fresh" title="一次聯合規劃 4 祖輩＋2 父母全部 6 套種馬配卡">從零六祖先聯合規劃</button>
            </div>
            <span class="badge badge-emerald tabular">${jBadge}</span>
            <span class="badge badge-muted tabular" title="以個別相性（親代 ${state.parentAff}／祖輩 ${state.gpAff}）及兩次繼承事件條件化估算">核心平均繼承率 ${treeRes.avgCorePAce}%（估計）</span>
          </div>
        </div>

        <div class="lineage-tree-grid">
          <div class="lineage-row-gp">${[2, 3, 4, 5].map(renderNodeCard).join('')}</div>
          <div class="lineage-row-parents">${[0, 1].map(renderNodeCard).join('')}</div>
        </div>

        <div class="insight-box" style="padding:12px 14px;">
          <div class="insight-title" style="margin-bottom:8px;">
            <span class="text-emerald">本體最終繼承率 P_ace（兩次繼承事件估計值｜滑鼠移上可看 6 祖先貢獻）</span>
            ${treeRes.coreInheritances.length > 6 ? `<button type="button" id="toggleAllPAceBtn" class="btn btn-xs btn-ghost">${state.lineageShowAllP ? '收合' : `展開全部 ${treeRes.coreInheritances.length} 項`}</button>` : ''}
          </div>
          <div class="chip-wrap">
            ${shownP.map(item => {
              const tip = `左親${item.nodeQs[0]}% / 右親${item.nodeQs[1]}% / 祖輩[${item.nodeQs.slice(2).join('%,')}%]`;
              const cls = item.pAcePct >= 15 ? 'cov-hit' : item.pAcePct > 0 ? 'cov-pin' : 'cov-miss';
              return `<span class="cov-pill ${cls}" style="cursor:default;" title="${esc(tip)}">${esc(item.skill.name)} <strong class="tabular">${item.pAcePct.toFixed(1)}%</strong></span>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    // Focus area: either Grandparent owned-skill checklist (in parents_only mode when clicking a GP) OR full-art 6-card deck!
    if (state.lineageWorkflow === 'parents_only' && activeIdx >= 2) {
      const checkedSet = new Set(state.lineageGpSkills[activeIdx] || []);
      html += `
        <div class="deck-stage">
          <div class="deck-stage-head">
            <div>
              <strong style="font-size:15.5px;">勾選「${esc(activeNode.role)}：${esc(activeNode.charaName || '未指定')}」已刷出的白因子</strong>
              <div style="font-size:12px; color:var(--text-2); margin-top:2px;">勾選後立即重算「左親代 / 右親代」的最佳補洞與雙疊配卡（點上方左親代或右親代可切換檢視配卡）。</div>
            </div>
            <button type="button" id="clearGpSkillsBtn" class="btn btn-xs btn-ghost">清空本祖輩</button>
          </div>
          <div class="gp-skill-grid">
            ${skillEval.coreTargets.map(sk => {
              const chk = checkedSet.has(sk.name);
              const valTag = isPhys ? `+${sk.dl.toFixed(2)}` : `${sk.score}`;
              return `<button type="button" class="gp-skill-toggle ${chk ? 'checked' : ''}" data-gp-skill="${esc(sk.name)}">
                <span>${chk ? '✓ ' : ''}${esc(sk.name)}</span>
                <span class="tabular" style="font-size:11px; opacity:0.8;">${valTag}</span>
              </button>`;
            }).join('')}
          </div>
        </div>
      `;
    } else if (activeNode.deck) {
      const title = `${activeNode.role}（${activeNode.charaName || '不排除'}）最佳推薦配卡`;
      html += renderSingleDeckStage(activeNode.deck, title, coreTotal, { source: 'lineage', label: title });
    } else {
      html += `<div class="deck-stage" style="text-align:center; padding:36px; color:var(--text-2);">${esc(activeNode.warning || '此節點目前可用卡片不足。')}</div>`;
    }

    container.innerHTML = html;

    // Bind Lineage Interactions
    container.querySelectorAll('#lineageWorkflowSeg .seg-btn').forEach(b => {
      b.addEventListener('click', () => {
        state.lineageWorkflow = b.dataset.wf;
        if (state.lineageWorkflow === 'parents_only' && state.lineageActiveNode >= 2) state.lineageActiveNode = 0;
        saveStoredLineage();
        if (latestCalc) latestCalc.treeRes = null;
        ensureTreeCalc();
        renderAll();
      });
    });
    container.querySelectorAll('[data-lineage-node]').forEach(el => {
      el.addEventListener('click', (ev) => {
        if (ev.target.tagName === 'SELECT' || ev.target.tagName === 'OPTION') return;
        state.lineageActiveNode = Number(el.dataset.lineageNode);
        renderDecksStage();
      });
    });
    container.querySelectorAll('.lineage-chara-sel').forEach(sel => {
      sel.addEventListener('click', (ev) => ev.stopPropagation());
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.charaNode);
        state.lineageCharas[idx] = sel.value;
        saveStoredLineage();
        if (latestCalc) latestCalc.treeRes = null;
        ensureTreeCalc();
        renderAll();
      });
    });
    container.querySelectorAll('[data-gp-skill]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sk = btn.dataset.gpSkill;
        const arr = state.lineageGpSkills[activeIdx] || [];
        state.lineageGpSkills[activeIdx] = arr.includes(sk) ? arr.filter(x => x !== sk) : [...arr, sk];
        saveStoredLineage();
        if (latestCalc) latestCalc.treeRes = null;
        ensureTreeCalc();
        renderAll();
      });
    });
    const clearGpBtn = document.getElementById('clearGpSkillsBtn');
    if (clearGpBtn) {
      clearGpBtn.addEventListener('click', () => {
        state.lineageGpSkills[activeIdx] = [];
        saveStoredLineage();
        if (latestCalc) latestCalc.treeRes = null;
        ensureTreeCalc();
        renderAll();
      });
    }
    const togglePBtn = document.getElementById('toggleAllPAceBtn');
    if (togglePBtn) {
      togglePBtn.addEventListener('click', () => {
        state.lineageShowAllP = !state.lineageShowAllP;
        renderDecksStage();
      });
    }
  }

  function renderDecksStage() {
    const container = document.getElementById('decksStageContainer');
    const { skillEval, singleRes, treeRes } = latestCalc;
    const coreTotal = skillEval.coreTargets.length;
    reportDeckRegistry = new Map();

    if (state.activeDeckRank !== 'dual') {
      const reqIdx = Number(state.activeDeckRank) || 0;
      const actualIdx = reqIdx < singleRes.decks.length ? reqIdx : 0;
      const deck = singleRes.decks[actualIdx];
      if (!deck) {
        container.innerHTML = `<div class="deck-stage" style="text-align:center; padding:48px; color:var(--text-2);">${esc(singleRes.warning || '目前卡庫沒有足夠的可用支援卡，請到「我的卡庫」勾選卡片或開啟好友租借格。')}</div>`;
        return;
      }
      let html = '';
      if (singleRes.warning) {
        html += `<div style="margin-bottom:12px; padding:10px 14px; border-radius:10px; background:var(--amber-soft); color:#fcd34d; font-size:12.5px;">${esc(singleRes.warning)}</div>`;
      }
      if (reqIdx > 0 && actualIdx !== reqIdx) {
        html += `<div style="margin-bottom:12px; padding:8px 14px; border-radius:10px; background:var(--bg-surface); border:1px solid var(--border); color:var(--text-2); font-size:12px;">目前條件下共有 ${singleRes.decks.length} 套彼此差異 ≥2 張卡的獨立配卡，已顯示方案 #${actualIdx + 1}。</div>`;
      }
      const rankLabel = actualIdx === 0 ? '最佳推薦配卡 #1' : `多樣化備選配卡 #${actualIdx + 1}`;
      html += renderSingleDeckStage(deck, actualIdx === 0 ? '最佳推薦配卡 #1（點擊任意卡面看完整技能）' : `多樣化備選配卡 #${actualIdx + 1}（與前案至少更換 2 張）`, coreTotal, { source: 'recommend', label: rankLabel });
      container.innerHTML = html;
    } else {
      ensureTreeCalc();
      const tr = latestCalc.treeRes;
      if (!tr) {
        container.innerHTML = `<div class="deck-stage" style="text-align:center; padding:48px; color:var(--text-2);">可用卡片不足，無法產生三代族譜配卡。</div>`;
        return;
      }
      renderLineageStage(container, tr, skillEval);
    }

    bindCardInspectClicks(container);
    container.querySelectorAll('.pin-trigger-btn').forEach(b => b.addEventListener('click', () => togglePinSkill(b.dataset.pin)));
    container.querySelectorAll('.report-deck-btn').forEach(b => {
      b.addEventListener('click', () => {
        const entry = reportDeckRegistry.get(b.dataset.reportKey);
        if (entry) openFeedbackModal(entry);
      });
    });
    container.querySelectorAll('.send-doctor-btn').forEach(b => {
      b.addEventListener('click', () => {
        const ids = b.dataset.ids.split(',').filter(Boolean);
        while (ids.length < 6) ids.push('');
        state.doctorSlotIds = ids.slice(0, 6);
        if (latestCalc) latestCalc.doctorRes = null;
        switchTab('doctor');
        recalculate();
      });
    });
  }

  // =========================================================================
  // TAB 2: Visual Card Wall — My Support Card Box
  // =========================================================================
  function getFilteredBoxCards() {
    const q = (document.getElementById('boxSearchInput').value || '').trim().toLowerCase();
    const rar = state.boxRarityFilter;
    const typ = state.boxTypeFilter;
    const sortBy = document.getElementById('boxSortSelect').value;
    const ownedOnly = document.getElementById('boxOwnedOnlyCheck').checked;

    let list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (rar !== 'ALL' && c.rarity !== rar) return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownedOnly && !ownedCardIds.has(c.id)) return false;
      if (q && !`${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortBy === 'date') list = list.slice().sort((a, b) => (b.card.twDate || '').localeCompare(a.card.twDate || ''));
    else if (sortBy === 'owned') list = list.slice().sort((a, b) => Number(ownedCardIds.has(b.card.id)) - Number(ownedCardIds.has(a.card.id)) || b.totalScore - a.totalScore);
    return list;
  }

  function renderBoxWall() {
    const wall = document.getElementById('boxWall');
    const list = getFilteredBoxCards();
    document.getElementById('boxSummaryBadge').textContent = `已擁有 ${ownedCardIds.size} 張`;

    if (!list.length) {
      wall.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:44px; color:var(--text-3);">沒有符合篩選條件的支援卡。</div>`;
      return;
    }

    wall.innerHTML = list.map(ce => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      const isMissing = missingCardIds.has(c.id);
      const lb = getCardLb(c.id);
      const typeIcon = TYPE_ICON_URL[c.type] || '';
      return `
        <div class="wall-card ${owned ? 'owned' : ''}" data-card-id="${esc(c.id)}" role="checkbox" aria-checked="${owned}" tabindex="0" title="${esc(c.fullName)}｜本場 ${ce.totalScore} 分">
          <div class="wall-art-wrap">
            <img class="wall-art-img" referrerpolicy="no-referrer" loading="lazy" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
            <div class="wall-check" aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            ${owned ? `<button type="button" class="lb-badge-btn ${lb < 4 ? 'lb-low' : ''}" data-cycle-lb="${esc(c.id)}" title="點擊切換這張卡的實際突破數（0破～滿破，即時影響靈感與SP計算）">${LB_LABELS[lb]}</button>` : ''}
            ${isMissing && !owned ? `<span class="ribbon-missing">無此卡</span>` : ''}
            ${typeIcon ? `<div class="art-type-icon"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
            <div class="wall-footer">
              <div class="wall-name">${esc(c.name)}</div>
              <div class="wall-meta">
                <span>${esc(c.rarity)}</span>
                <span class="tabular ${ce.totalScore >= 80 ? 'text-emerald' : ''}">${ce.totalScore > 0 ? ce.totalScore + '分' : c.type}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    wall.querySelectorAll('[data-cycle-lb]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.cycleLb;
        const nextLb = (getCardLb(id) + 4) % 5; // 4 -> 3 -> 2 -> 1 -> 0 -> 4
        setCardLb(id, nextLb);
        recalculate();
      });
    });

    wall.querySelectorAll('.wall-card').forEach(el => {
      const toggle = () => {
        const id = el.dataset.cardId;
        if (ownedCardIds.has(id)) ownedCardIds.delete(id);
        else { ownedCardIds.add(id); missingCardIds.delete(id); saveStoredMissing(); }
        saveStoredBox();
        recalculate();
      };
      el.addEventListener('click', toggle);
      el.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); toggle(); } });
    });
  }

  // =========================================================================
  // TAB 3: Visual Deck Doctor
  // =========================================================================
  function renderDoctorTab() {
    const slotsEl = document.getElementById('doctorSlots');
    const evalMap = new Map(latestCalc.cardEvals.map(ce => [ce.card.id, ce]));

    slotsEl.innerHTML = state.doctorSlotIds.map((cid, idx) => {
      const ce = evalMap.get(cid);
      if (!ce) {
        return `
          <div class="doctor-card" data-slot="${idx}">
            <div class="doctor-empty">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span style="font-size:12px; font-weight:600;">卡槽 #${idx + 1}</span>
            </div>
          </div>
        `;
      }
      const c = ce.card;
      const isFriend = c.type === '友人' || c.type === '團隊';
      const hasWarn = !isFriend && ce.poolSize >= 5 && ce.hitRatio < 0.7;
      const typeIcon = TYPE_ICON_URL[c.type] || '';
      return `
        <div class="doctor-card filled ${hasWarn ? 'has-warn' : ''}" data-slot="${idx}">
          <div class="art-frame">
            <img class="art-img" referrerpolicy="no-referrer" loading="lazy" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
            <div class="art-top-left">
              <span class="rarity-chip rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
              ${hasWarn ? `<span class="ribbon-borrow" style="background:#f43f5e;color:#fff;">廢技稀釋</span>` : ''}
            </div>
            ${typeIcon ? `<div class="art-type-icon"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
            <div class="art-scrim">
              <div class="art-name">${esc(c.name)}</div>
              <div class="art-title">${esc(c.title)}</div>
            </div>
          </div>
          <div class="art-skills-bar" style="flex-direction:row; justify-content:space-between; align-items:center;">
            <span class="tabular" style="font-size:11.5px; color:${hasWarn ? '#fda4af' : 'var(--text-2)'};">${isFriend ? '劇本卡' : `命中 ${ce.hitCount}/${ce.poolSize}`}</span>
            <span style="font-size:11px; color:var(--cyan); font-weight:600;">點此換卡</span>
          </div>
        </div>
      `;
    }).join('');

    slotsEl.querySelectorAll('.doctor-card').forEach(el => {
      el.addEventListener('click', () => openPicker(Number(el.dataset.slot)));
    });

    const reportEl = document.getElementById('doctorReport');
    ensureDoctorCalc();
    const diag = latestCalc.doctorRes;
    if (!diag) {
      reportEl.innerHTML = `<div class="deck-stage" style="text-align:center; padding:36px; color:var(--text-3);">點擊上方 6 個卡槽選取目前卡組即可體檢。</div>`;
      return;
    }

    const { current, draftIssues, dilutionWarnings, swapSuggestions, objectiveMode } = diag;
    const coreTotal = latestCalc.skillEval.coreTargets.length;
    const isExp = objectiveMode === 'expected' && current.expectedValue !== null;
    const isPhys = state.valuationMode === 'physics';
    const curExpLabel = isPhys ? `期望 ＋${current.expectedValue.toFixed(2)} 馬身` : `期望值 ${current.expectedValue.toFixed(1)}`;

    reportEl.innerHTML = `
      <div class="deck-stage">
        <div class="deck-stage-head">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:15px;">體檢診斷與換卡建議</strong>
            ${isExp ? `<span class="badge badge-emerald tabular">${curExpLabel} · ${current.expectedSparks.toFixed(1)} 顆白因子</span>` : ''}
            <span class="badge badge-cyan tabular">核心 ${current.hitCores.length} / ${coreTotal}</span>
            <span class="badge badge-muted tabular">廣度分 ${current.total} · ${current.coveredSkillCount} 種白技</span>
          </div>
          <button type="button" id="doctorReportFeedbackBtn" class="btn btn-xs btn-feedback" title="覺得體檢評分或換卡建議怪怪的？一鍵回報">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
            回報體檢建議怪怪的
          </button>
        </div>

        ${draftIssues && draftIssues.length ? `
          <div style="padding:10px 14px; border-radius:10px; background:var(--rose-soft); border:1px solid rgba(244,63,94,0.3); color:#fecdd3; font-size:12.5px;">
            <strong>編組規則警告：</strong>${esc(draftIssues.join(' ｜ '))}
          </div>
        ` : ''}

        <div class="insight-grid">
          <div class="insight-box">
            <div class="insight-title"><span class="text-rose">目前缺漏核心（${current.missCores.length}）</span></div>
            <div class="chip-wrap">
              ${current.missCores.length
                ? current.missCores.map(s => `<span class="cov-pill cov-miss" style="cursor:default;">${esc(s.name)}</span>`).join('')
                : `<span class="text-emerald" style="font-size:12.5px;">全部核心已覆蓋！</span>`
              }
            </div>
          </div>

          <div class="insight-box">
            <div class="insight-title"><span class="text-amber">技能池稀釋診斷</span></div>
            ${dilutionWarnings.length
              ? dilutionWarnings.map(w => `<div style="font-size:12px; color:#fecdd3; margin-bottom:6px;"><strong>${esc(w.card.name)} [${esc(w.card.title)}]</strong>（${w.hitCount}/${w.poolSize}）混入廢技：${esc(w.badSkills.join('、'))}</div>`).join('')
              : `<div style="font-size:12.5px; color:var(--text-emerald);">這套卡的技能池都很乾淨，沒有嚴重廢技稀釋！</div>`
            }
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
          <div style="font-size:13px; font-weight:700; color:var(--text-2);">最推薦的合法單格換卡升級（嚴格遵守 1 張租借上限與已釘選必拿技）</div>
          ${swapSuggestions.length ? swapSuggestions.map(sw => `
            <div class="swap-visual-row">
              <div class="swap-pair">
                <div class="thumb-sq" title="${esc(sw.from.card.fullName)}">
                  <img referrerpolicy="no-referrer" src="${cardThumbUrl(sw.from.card.id)}" alt="${esc(sw.from.card.name)}" />
                </div>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                <div class="thumb-sq ${ownedCardIds.has(sw.to.card.id) ? 'owned-ring' : ''}" title="${esc(sw.to.card.fullName)}">
                  <img referrerpolicy="no-referrer" src="${cardThumbUrl(sw.to.card.id)}" alt="${esc(sw.to.card.name)}" />
                </div>
                <div>
                  <div style="font-size:13.5px; font-weight:700; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="badge badge-emerald tabular">${isExp ? `+${sw.delta.toFixed(2)} ${isPhys ? '馬身' : '期望'} (${sw.deltaPct > 0 ? '+' : ''}${sw.deltaPct}%)` : `+${sw.delta} 分`}</span>
                    ${sw.isBorrowed ? `<span class="badge badge-amber">好友租借</span>` : ''}
                    <span>卡槽#${sw.slotIndex + 1} ${esc(sw.from.card.name)} → <span class="text-emerald">${esc(sw.to.card.name)} [${esc(sw.to.card.title)}]</span></span>
                  </div>
                  <div style="font-size:12px; color:var(--text-2); margin-top:2px;">
                    <span class="text-emerald">新增：</span>${esc(sw.gained.map(g => g.name).join('、') || '提高靈感純度／期望取得率')}
                    ${sw.lost.length ? ` ｜ <span class="text-rose">失去：</span>${esc(sw.lost.map(l => l.name).join('、'))}` : ''}
                  </div>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm apply-swap-btn" data-slot-idx="${sw.slotIndex}" data-to="${esc(sw.to.card.id)}">套用替換</button>
            </div>
          `).join('') : `<div style="font-size:13px; color:var(--text-2);">在目前卡庫與規則限制下，沒有找到可再提升分數的合法單格換卡建議。</div>`}
        </div>
      </div>
    `;

    const docFbBtn = document.getElementById('doctorReportFeedbackBtn');
    if (docFbBtn) {
      docFbBtn.addEventListener('click', () => {
        openFeedbackModal({
          source: 'doctor',
          label: '配卡體檢目前卡組',
          deck: current,
          swapSuggestions: swapSuggestions.slice(0, 3),
        });
      });
    }

    reportEl.querySelectorAll('.apply-swap-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sIdx = Number(btn.dataset.slotIdx);
        if (sIdx >= 0 && sIdx < state.doctorSlotIds.length) {
          state.doctorSlotIds[sIdx] = btn.dataset.to;
          if (latestCalc) latestCalc.doctorRes = null;
          recalculate();
          showToast('已套用換卡！');
        }
      });
    });
  }

  // =========================================================================
  // TAB 4: Master-Detail White Skill & Card Explorer
  // =========================================================================
  function renderSkillExplorer() {
    const q = (document.getElementById('skillSearchInput').value || '').trim().toLowerCase();
    const tierF = document.getElementById('skillTierSelect').value;
    const catF = document.getElementById('skillCatSelect').value;
    const base = tierF === 'TRAP' ? latestCalc.skillEval.trapList : latestCalc.skillEval.scoredList;

    const list = base.filter(sk => {
      if (tierF !== 'ALL' && tierF !== 'TRAP' && sk.tier !== tierF) return false;
      if (catF !== 'ALL' && sk.category !== catF) return false;
      if (q && !`${sk.name} ${sk.category} ${sk.tags.join(' ')} ${sk.desc}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const listEl = document.getElementById('skillListScroll');
    if (!list.length) {
      listEl.innerHTML = `<div style="padding:32px; text-align:center; color:var(--text-3);">沒有符合的技能。</div>`;
      document.getElementById('skillDetailPane').innerHTML = `<div style="color:var(--text-3);">請選擇左側白因子查看持有卡面。</div>`;
      return;
    }

    if (!list.some(s => s.name === state.selectedSkillName)) {
      state.selectedSkillName = list[0].name;
    }

    const isPhys = state.valuationMode === 'physics';
    listEl.innerHTML = list.map(sk => {
      const sel = sk.name === state.selectedSkillName;
      const rightLabel = isPhys && !sk.isTrap ? `+${sk.dl.toFixed(2)}` : sk.score.toFixed(1);
      return `
        <button type="button" class="skill-item ${sel ? 'selected' : ''}" data-sk="${esc(sk.name)}">
          <div style="display:flex; align-items:center; gap:9px; min-width:0;">
            <span class="tier-tag tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '自帶' : sk.tier === 'TRAP' ? '避坑' : sk.tier}</span>
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(sk.name)}</div>
              <div style="font-size:11px; color:var(--text-3);">${esc(sk.category)} · ${sk.sp} SP${isPhys && !sk.isTrap ? ` · ${sk.dlPer100Sp.toFixed(2)}馬身/100SP` : ''}</div>
            </div>
          </div>
          <strong class="tabular" style="font-size:13.5px; color:${sk.tier === 'T0' ? '#34d399' : 'var(--text-2)'};" title="${isPhys ? '1D 運動學期望馬身增益' : '經典評分'}">${rightLabel}</strong>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.skill-item').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedSkillName = btn.dataset.sk;
        renderSkillExplorer();
        if (window.innerWidth <= 960) {
          const detail = document.getElementById('skillDetailPane');
          if (detail) detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    // Right Detail Pane with Card Portraits!
    const sk = list.find(s => s.name === state.selectedSkillName) || list[0];
    const pinned = state.pinnedSkills.includes(sk.name);
    const hintHolders = (db.hintCardIndex.get(sk.name) || []).filter(c => c.rarity !== 'R');
    const evtHolders = (db.eventCardIndex.get(sk.name) || []).filter(x => x.card.rarity !== 'R');

    const renderHolder = (card, subLabel) => {
      const owned = ownedCardIds.has(card.id);
      return `
        <div class="holder-card ${owned ? 'owned' : ''}" data-inspect-id="${esc(card.id)}">
          <div class="thumb-sq ${owned ? 'owned-ring' : ''}" style="width:46px; height:46px;">
            <img referrerpolicy="no-referrer" loading="lazy" src="${cardThumbUrl(card.id)}" alt="${esc(card.name)}" />
          </div>
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(card.name)}</div>
            <div style="font-size:11px; color:var(--text-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(card.title)}</div>
            <div style="font-size:10.5px; color:${owned ? '#34d399' : 'var(--text-3)'};">${esc(subLabel)}${owned ? ' · ✓已擁有' : ''}</div>
          </div>
        </div>
      `;
    };

    const detailEl = document.getElementById('skillDetailPane');
    detailEl.innerHTML = `
      <div class="mobile-back-list-bar">
        <button id="scrollBackSkillListBtn" type="button" class="btn btn-xs btn-ghost">↑ 回到白因子清單</button>
      </div>
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="tier-tag tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '本體自帶' : sk.tier === 'TRAP' ? '賽道陷阱' : sk.tier}</span>
            <strong style="font-size:18px;">${esc(sk.name)}</strong>
            ${sk.isTrap ? `<span class="badge badge-muted tabular">${sk.sp} SP</span>` : `<span class="badge badge-emerald tabular">＋${sk.dl.toFixed(2)} 馬身</span><span class="badge badge-muted tabular">${sk.score.toFixed(1)} 分 · ${sk.sp} SP</span>`}
          </div>
          <div style="font-size:13px; color:var(--text-2); margin-top:6px;">${esc(sk.desc)}</div>
          <div class="chip-wrap" style="margin-top:8px;">
            ${sk.tags.map(t => `<span class="badge badge-cyan">${esc(t)}</span>`).join('')}
          </div>
        </div>
        ${sk.isTrap ? '' : `<button id="detailPinBtn" type="button" class="btn btn-sm ${pinned ? 'btn-primary' : 'btn-secondary'}">${pinned ? '已釘選必拿' : '＋ 釘選必拿'}</button>`}
      </div>

      <div>
        <div style="font-size:12.5px; font-weight:700; color:var(--text-2); margin-bottom:8px;">提示持有支援卡（${hintHolders.length} 張｜點卡看詳情或加入卡庫）</div>
        <div class="holder-grid">
          ${hintHolders.map(c => renderHolder(c, `靈感Lv+${c.stats.hintLv} · 率+${c.stats.hintRate}%`)).join('') || '<span class="text-muted">無 SSR/SR 提示卡</span>'}
        </div>
      </div>

      ${evtHolders.length ? `
        <div>
          <div style="font-size:12.5px; font-weight:700; color:var(--amber); margin-bottom:8px;">事件取得支援卡（${evtHolders.length} 張）</div>
          <div class="holder-grid">
            ${evtHolders.map(x => renderHolder(x.card, `${x.raw}${x.isGold ? ' (金★)' : ''}`)).join('')}
          </div>
        </div>
      ` : ''}
    `;

    const pinBtn = document.getElementById('detailPinBtn');
    if (pinBtn) pinBtn.addEventListener('click', () => togglePinSkill(sk.name));
    const backListBtn = document.getElementById('scrollBackSkillListBtn');
    if (backListBtn) {
      backListBtn.addEventListener('click', () => {
        const listPane = document.querySelector('.skill-list-pane');
        if (listPane) listPane.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    bindCardInspectClicks(detailEl);
  }

  function renderCardRankGrid() {
    const q = (document.getElementById('cardSearchInput').value || '').trim().toLowerCase();
    const rar = document.getElementById('cardRaritySelect').value;
    const typ = document.getElementById('cardTypeSelect').value;
    const ownedOnly = document.getElementById('cardOwnedOnlyCheck').checked;

    const list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊' || c.rarity === 'R') return false;
      if (rar !== 'ALL' && c.rarity !== rar) return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownedOnly && !ownedCardIds.has(c.id)) return false;
      if (q && !`${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 60);

    const grid = document.getElementById('cardRankGrid');
    grid.innerHTML = list.map((ce, i) => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      return `
        <div class="holder-card ${owned ? 'owned' : ''}" data-inspect-id="${esc(c.id)}" style="padding:10px 12px;">
          <span class="tabular text-muted" style="font-size:12px; font-weight:700; min-width:22px;">#${i + 1}</span>
          <div class="thumb-sq ${owned ? 'owned-ring' : ''}">
            <img referrerpolicy="no-referrer" loading="lazy" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          </div>
          <div style="min-width:0; flex:1;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.name)}</strong>
              <strong class="tabular text-emerald" style="font-size:13px;">${ce.totalScore}</strong>
            </div>
            <div style="font-size:11px; color:var(--text-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.title)}</div>
            <div style="font-size:11px; color:var(--text-3); margin-top:2px;">命中 ${ce.hitCount}/${ce.poolSize} · Lv+${c.stats.hintLv} · ${esc(ce.goodHints.slice(0, 2).map(h => h.name).join('、'))}</div>
          </div>
        </div>
      `;
    }).join('');

    bindCardInspectClicks(grid);
  }

  // =========================================================================
  // Card Detail Modal (Click ANY card anywhere!)
  // =========================================================================
  function openCardDetailModal(cardId) {
    const ce = latestCalc.cardEvals.find(x => x.card.id === cardId);
    if (!ce) return;
    const c = ce.card;
    const owned = ownedCardIds.has(c.id);
    const isMissing = missingCardIds.has(c.id);
    const typeIcon = TYPE_ICON_URL[c.type] || '';

    const lb = getCardLb(c.id);
    const baseLv = ({ SSR: 30, SR: 25, R: 20 }[c.rarity] || 30) + 5 * lb;
    const goldBranches = E.getCardGoldBranches(c);

    document.getElementById('detailCardTitle').textContent = `${c.name} [${c.title}]`;
    const body = document.getElementById('cardDetailBody');
    body.innerHTML = `
      <div class="card-detail-layout">
        <div class="card-detail-hero">
          <div class="art-frame card-detail-art" style="border-radius:12px; border:1px solid var(--border-strong);">
            <img class="art-img" referrerpolicy="no-referrer" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
            <div class="art-top-left"><span class="rarity-chip rarity-${esc(c.rarity)}">${esc(c.rarity)}</span></div>
            ${typeIcon ? `<div class="art-type-icon"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
          </div>
          <div class="card-detail-actions">
            <button id="detailToggleBoxBtn" type="button" class="btn ${owned ? 'btn-secondary' : 'btn-primary'}" style="width:100%;">
              ${owned ? '✓ 已在我的卡庫（點擊移出）' : '＋ 加入我的卡庫'}
            </button>
            ${owned ? `
              <div style="margin-top:8px;">
                <div style="font-size:11px; color:var(--text-3); margin-bottom:4px;">我的突破等級（目前 Lv${baseLv}）</div>
                <div id="detailLbSeg" class="seg" style="width:100%; justify-content:space-between;">
                  ${[0, 1, 2, 3, 4].map(n => `<button type="button" class="seg-btn ${n === lb ? 'active-emerald' : ''}" style="flex:1; padding:0 4px; font-size:11px;" data-set-lb="${n}">${LB_LABELS[n]}</button>`).join('')}
                </div>
              </div>
            ` : ''}
            <button id="detailToggleMissingBtn" type="button" class="btn ${isMissing ? 'btn-secondary' : 'btn-danger-ghost'} btn-sm" style="width:100%; margin-top:6px;">
              ${isMissing ? '復原此卡回推薦池' : '✕ 我無此卡（換一張並記錄）'}
            </button>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-emerald tabular">單卡期望 ${ce.expectedScore.toFixed(2)}</span>
            <span class="badge badge-muted tabular">提示命中 ${ce.hitCount}/${ce.poolSize} (${Math.round(ce.hitRatio * 100)}%)</span>
            <span class="badge badge-muted tabular">靈感 Lv+${c.stats.hintLv} / 率+${c.stats.hintRate}%</span>
            <span class="badge badge-muted tabular">賽+${c.stats.raceBonus}% / SP+${c.stats.skillPtBonus}</span>
          </div>
          ${goldBranches ? `
            <div style="font-size:12px; color:#fde68a; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); padding:7px 10px; border-radius:8px;">
              <strong>金技事件分支：</strong>${esc(goldBranches.map(g => g.join('＋')).join(' ／ '))}
            </div>
          ` : ''}

          <div>
            <div style="font-size:12px; font-weight:700; color:var(--emerald); margin-bottom:6px;">本場有效提示技能（${ce.goodHints.length}）</div>
            <div class="chip-wrap">
              ${ce.goodHints.map(h => `<span class="cov-pill cov-hit">${esc(h.name)} (${h.score})</span>`).join('') || '<span class="text-muted">無</span>'}
            </div>
          </div>

          ${ce.goodEvents.length ? `
            <div>
              <div style="font-size:12px; font-weight:700; color:var(--amber); margin-bottom:6px;">本場有效事件技能</div>
              <div class="chip-wrap">
                ${ce.goodEvents.map(e => `<span class="cov-pill cov-pin" style="cursor:default;">${esc(e.raw)} → ${esc(e.white)}${e.isGold ? ' ★金' : ''}</span>`).join('')}
              </div>
            </div>
          ` : ''}

          ${ce.badHints.length ? `
            <div>
              <div style="font-size:12px; font-weight:700; color:var(--text-3); margin-bottom:6px;">本場不適用／會稀釋提示池的技能（${ce.badHints.length}）</div>
              <div class="chip-wrap">
                ${ce.badHints.map(b => `<span class="badge badge-muted">${esc(b.name)}</span>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    document.querySelectorAll('#detailLbSeg [data-set-lb]').forEach(btn => {
      btn.addEventListener('click', () => {
        setCardLb(c.id, Number(btn.dataset.setLb));
        recalculate();
        openCardDetailModal(c.id);
      });
    });
    document.getElementById('detailToggleBoxBtn').addEventListener('click', () => {
      if (ownedCardIds.has(c.id)) ownedCardIds.delete(c.id);
      else { ownedCardIds.add(c.id); missingCardIds.delete(c.id); saveStoredMissing(); }
      saveStoredBox();
      recalculate();
      openCardDetailModal(c.id);
    });
    document.getElementById('detailToggleMissingBtn').addEventListener('click', () => {
      if (missingCardIds.has(c.id)) {
        restoreMissingCard(c.id);
        openCardDetailModal(c.id);
      } else {
        closeModal('cardDetailModal');
        markCardMissing(c.id);
      }
    });
    openModal('cardDetailModal');
  }

  // =========================================================================
  // Visual Card Picker Modal (for Deck Doctor)
  // =========================================================================
  function openPicker(slotIdx) {
    state.pickerSlotIdx = slotIdx;
    document.getElementById('pickerTitle').textContent = `更換卡槽 #${slotIdx + 1}`;
    document.getElementById('pickerSearchInput').value = '';
    openModal('pickerModal');
    renderPickerGrid();
    document.getElementById('pickerSearchInput').focus();
  }

  function renderPickerGrid() {
    const q = (document.getElementById('pickerSearchInput').value || '').trim().toLowerCase();
    const typ = document.getElementById('pickerTypeSelect').value;
    const ownOnly = document.getElementById('pickerOwnedOnly').checked;

    const list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (c.rarity === 'R') return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownOnly && !ownedCardIds.has(c.id)) return false;
      if (q && !`${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 60);

    const grid = document.getElementById('pickerGrid');
    grid.innerHTML = list.map(ce => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      return `
        <button type="button" class="holder-card ${owned ? 'owned' : ''}" data-pick="${esc(c.id)}" style="text-align:left;">
          <div class="thumb-sq ${owned ? 'owned-ring' : ''}" style="width:46px; height:46px;">
            <img referrerpolicy="no-referrer" loading="lazy" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          </div>
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.name)}</div>
            <div style="font-size:11px; color:var(--text-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.title)}</div>
            <div style="font-size:11px; color:var(--emerald); font-weight:700;" class="tabular">${ce.totalScore} 分</div>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.pickerSlotIdx >= 0) {
          state.doctorSlotIds[state.pickerSlotIdx] = btn.dataset.pick;
          closeModal('pickerModal');
          recalculate();
        }
      });
    });
  }

  // =========================================================================
  // CSV Modal & Streamer Summary Copy
  // =========================================================================
  function initCsvModal() {
    const statusEl = document.getElementById('csvUploadStatus');
    const applyBtn = document.getElementById('applyCsvBtn');
    const dlBtn = document.getElementById('downloadBundleBtn');
    const dz = document.getElementById('csvDropzone');

    document.getElementById('openCsvModalBtn').addEventListener('click', () => openModal('csvModal'));
    document.getElementById('closeCsvModalBtn').addEventListener('click', () => closeModal('csvModal'));
    document.getElementById('csvModal').addEventListener('click', (ev) => { if (ev.target.id === 'csvModal') closeModal('csvModal'); });

    const updateStatus = () => {
      const parts = [];
      if (pendingSkillsCsv) parts.push(`技能 CSV：${pendingSkillsCsv.length} 列`);
      if (pendingCardsCsv) parts.push(`支援卡 CSV：${pendingCardsCsv.length} 列`);
      statusEl.textContent = parts.join(' ｜ ');
      const ready = Boolean(pendingSkillsCsv || pendingCardsCsv);
      applyBtn.disabled = !ready;
      dlBtn.classList.toggle('hidden', !ready);
    };

    const handleFile = (file, forced) => {
      const r = new FileReader();
      r.onload = () => {
        const rows = E.parseCsvText(r.result);
        if (!rows.length) { showToast('CSV 解析失敗'); return; }
        const isSkills = 'skill_id' in rows[0] && '繁中技能名' in rows[0];
        const isCards = 'support_id' in rows[0] && '繁中名稱' in rows[0];
        if (forced === 'skills') {
          if (!isSkills) { showToast('此檔案不是有效的 tw_skills.csv（缺少 skill_id 欄位）'); return; }
          pendingSkillsCsv = rows;
        } else if (forced === 'cards') {
          if (!isCards) { showToast('此檔案不是有效的 tw_support_cards.csv（缺少 support_id 欄位）'); return; }
          pendingCardsCsv = rows;
        } else if (isSkills) {
          pendingSkillsCsv = rows;
        } else if (isCards) {
          pendingCardsCsv = rows;
        } else {
          showToast('無法辨識 CSV 欄位格式');
          return;
        }
        updateStatus();
      };
      r.readAsText(file, 'utf-8');
    };

    document.getElementById('skillsCsvFile').addEventListener('change', (ev) => { if (ev.target.files[0]) handleFile(ev.target.files[0], 'skills'); });
    document.getElementById('cardsCsvFile').addEventListener('change', (ev) => { if (ev.target.files[0]) handleFile(ev.target.files[0], 'cards'); });
    dz.addEventListener('dragover', (ev) => { ev.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (ev) => { ev.preventDefault(); dz.classList.remove('dragover'); for (const f of ev.dataTransfer.files) handleFile(f, null); });

    const buildBundle = () => {
      const base = window.UMA_RAW_DATA;
      const conv = E.convertRawCsvToBundle(pendingSkillsCsv || [], pendingCardsCsv || []);
      return {
        generatedAt: conv.generatedAt,
        latestTwDate: pendingCardsCsv ? conv.latestTwDate : base.latestTwDate,
        skillCount: pendingSkillsCsv ? conv.skillCount : base.skillCount,
        cardCount: pendingCardsCsv ? conv.cardCount : base.cardCount,
        skills: pendingSkillsCsv ? conv.skills : base.skills,
        cards: pendingCardsCsv ? conv.cards : base.cards,
      };
    };

    applyBtn.addEventListener('click', () => {
      const b = buildBundle();
      window.UMA_RAW_DATA = b;
      db = E.buildDatabase(b);
      reconcileStoredState();
      populateFriendDropdown();
      populateCharaDropdowns();
      closeModal('csvModal');
      recalculate();
      showToast(`已更新資料（${db.cards.length}張卡）`);
    });

    dlBtn.addEventListener('click', () => {
      const jsText = '// Auto-generated by UmaSpark\nwindow.UMA_RAW_DATA = ' + JSON.stringify(buildBundle()) + ';\n';
      const blob = new Blob([jsText], { type: 'application/javascript' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'data_bundle.js';
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  // =========================================================================
  // 0-Token Offline Screenshot Card Scanner Modal (Box & Deck Doctor)
  // =========================================================================
  function initScanModal() {
    const Scanner = window.UmaCardScanner;
    const modal = document.getElementById('scanModal');
    const titleEl = document.getElementById('scanModalTitle');
    const dz = document.getElementById('scanDropzone');
    const fileInput = document.getElementById('scanFileInput');
    const addMoreInput = document.getElementById('scanAddMoreInput');
    const statusEl = document.getElementById('scanStatusMsg');
    const resultsArea = document.getElementById('scanResultsArea');
    const summaryEl = document.getElementById('scanSummaryText');
    const previewStrip = document.getElementById('scanPreviewStrip');
    const optionsBar = document.getElementById('scanOptionsBar');
    const cardsList = document.getElementById('scanCardsList');
    const selectedCountEl = document.getElementById('scanSelectedCount');
    const applyBtn = document.getElementById('scanApplyBtn');
    const syncLbCheck = document.getElementById('scanSyncLbCheck');

    if (!modal || !Scanner) return;

    const CV = window.UmaCardVision;
    const progressEl = document.getElementById('scanProgress');
    const progressText = document.getElementById('scanProgressText');
    const progressBar = document.getElementById('scanProgressBar');
    const pillsEl = document.getElementById('scanFilterPills');
    const lbFixBar = document.getElementById('scanLbFixBar');
    const lbFixText = document.getElementById('scanLbFixText');
    const skipRCheck = document.getElementById('scanSkipRCheck');

    const scanState = {
      target: 'box',         // 'box' | 'doctor'
      importMode: 'merge',   // 'merge' | 'replace'
      screenshots: [],       // [{ fileName, previewUrl, count, occluded, elapsedMs }]
      dets: [],              // raw detections of every screenshot, merged again whenever new screenshots arrive
      edits: new Map(),      // entry key -> { lb, checked, cardId } made by the user; survives a re-merge
      entries: [],
      filter: 'all',         // 'all' | 'review' | 'SSR' | 'SR' | 'R'
      seenFiles: new Set(),
      confirmUnknown: false,
      totalMs: 0,
    };
    let scanRun = 0; // bump to cancel a running batch
    let scanBusy = false;
    const scanQueue = [];
    const yieldToMain = () => (window.scheduler && window.scheduler.yield ? window.scheduler.yield() : new Promise(r => setTimeout(r, 0)));
    const isSkipped = (e) => scanState.target === 'box' && skipRCheck.checked && e.rarity === 'R';
    const isChosen = (e) => e.checked && !isSkipped(e);
    const lbUnknown = (e) => scanState.target === 'box' && !e.lbDetected;

    function rebuildEntries() {
      const merged = scanState.target === 'doctor'
        // Deck order matters and the same card can legally appear twice (own + borrowed): never merge here
        ? scanState.dets.map((d, i) => Object.assign({ order: i, checked: true, needsReview: d.tier !== 'high', reviewReasons: [], rarity: (db.cardById.get(d.cardId) || {}).rarity }, d))
        : CV.mergeBatchDetections(scanState.dets, { cardById: db.cardById, existingLb: id => (ownedCardIds.has(id) ? getCardLb(id) : undefined) }).entries;
      scanState.entries = merged.filter(e => db.cardById.has(e.cardId)).map(e => {
        const key = `${e.cardId}|${e.isBorrowedHint ? 'b' : ''}|${e.reviewReasons.includes('dup-in-shot') ? e.order : ''}|${scanState.target === 'doctor' ? e.order : ''}`;
        const ent = Object.assign(e, { uid: key, expandedAlt: false });
        const ed = scanState.edits.get(key);
        if (ed) {
          if (ed.lb !== undefined) { ent.lb = ed.lb; ent.lbDetected = true; }
          if (ed.checked !== undefined) ent.checked = ed.checked;
          if (ed.cardId) { ent.cardId = ed.cardId; ent.rarity = db.cardById.get(ed.cardId).rarity; }
          if (ed.done) ent.needsReview = false;
        }
        return ent;
      });
    }
    function editEntry(ent, patch) {
      const ed = scanState.edits.get(ent.uid) || {};
      scanState.edits.set(ent.uid, Object.assign(ed, patch));
      scanState.confirmUnknown = false;
    }

    function resetScan() {
      stopScan();
      scanState.screenshots = [];
      scanState.dets = [];
      scanState.entries = [];
      scanState.edits.clear();
      scanState.seenFiles.clear();
      scanState.filter = 'all';
      scanState.confirmUnknown = false;
      scanState.totalMs = 0;
      statusEl.textContent = '';
      resultsArea.classList.add('hidden');
      dz.classList.remove('hidden');
    }

    function openScanFor(target) {
      scanState.target = target === 'doctor' ? 'doctor' : 'box';
      titleEl.textContent = scanState.target === 'doctor' ? '截圖帶入配卡體檢' : '截圖自動識卡匯入';
      optionsBar.classList.toggle('hidden', scanState.target === 'doctor');
      if (scanState.target === 'doctor') resetScan();
      openModal('scanModal');
      // Pre-warm fingerprint DB in background immediately when user opens modal
      Scanner.ensureFingerprintsLoaded().catch(() => {});
      renderScanResults();
    }

    const openBoxScanBtn = document.getElementById('openScanModalBtn');
    const openDocScanBtn = document.getElementById('doctorScanBtn');
    if (openBoxScanBtn) openBoxScanBtn.addEventListener('click', () => openScanFor('box'));
    if (openDocScanBtn) openDocScanBtn.addEventListener('click', () => openScanFor('doctor'));
    document.getElementById('closeScanModalBtn').addEventListener('click', () => closeModal('scanModal'));
    modal.addEventListener('click', (ev) => { if (ev.target.id === 'scanModal') closeModal('scanModal'); });
    document.getElementById('scanResetBtn').addEventListener('click', resetScan);

    document.querySelectorAll('#scanImportModeSeg .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        scanState.importMode = btn.dataset.mode;
        document.querySelectorAll('#scanImportModeSeg .seg-btn').forEach(b => b.classList.toggle('active-emerald', b === btn));
      });
    });

    async function handleFiles(fileList) {
      const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
      if (!files.length) { showToast('請選擇 PNG / JPG 截圖圖片檔'); return; }

      const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;
      const fresh = files.filter(f => {
        const k = fileKey(f);
        if (scanState.seenFiles.has(k)) return false;
        scanState.seenFiles.add(k);
        return true;
      });
      if (!fresh.length) { showToast('這些截圖已經掃描過了'); return; }
      scanQueue.push(...fresh);
      if (scanBusy) return; // the running loop below picks the new files up
      scanBusy = true;
      const run = ++scanRun;
      const failed = [];
      let done = 0;
      const setProgress = (label) => {
        progressBar.style.transform = `scaleX(${done / (done + scanQueue.length || 1)})`;
        progressText.textContent = label;
      };
      statusEl.textContent = '';
      dz.classList.add('hidden');
      progressEl.classList.remove('hidden');
      setProgress(`載入離線指紋庫…（共 ${scanQueue.length} 張截圖）`);
      try {
        await Scanner.ensureFingerprintsLoaded();
        while (scanQueue.length && run === scanRun) {
          await yieldToMain(); // let taps, scrolling and the progress bar through between screenshots
          if (run !== scanRun) break;
          const f = scanQueue[0];
          try {
            const res = await Scanner.scanImageFile(f, { shot: scanState.screenshots.length, yieldToMain });
            if (run !== scanRun) break;
            scanState.totalMs += res.elapsedMs;
            scanState.screenshots.push({
              fileName: res.fileName,
              previewUrl: res.previewUrl,
              count: res.detections.length,
              occluded: res.detections.filter(d => d.bottomOccluded).length,
              elapsedMs: res.elapsedMs,
            });
            scanState.dets.push(...res.detections);
          } catch (err) {
            if (run !== scanRun) break;
            failed.push(f.name || '未命名'); // one broken file must not abort the other 19
            scanState.seenFiles.delete(fileKey(f));
          }
          scanQueue.shift();
          done++;
          setProgress(`掃描中 ${done}/${done + scanQueue.length} · 已讀到 ${scanState.dets.length} 格卡面`);
        }
      } catch (err) {
        scanQueue.splice(0).forEach(f => scanState.seenFiles.delete(fileKey(f)));
        statusEl.textContent = `掃描失敗：${err.message || err}`;
        dz.classList.remove('hidden');
        progressEl.classList.add('hidden');
        scanBusy = false;
        return;
      }
      if (run !== scanRun) return; // stopped or reset: whoever bumped scanRun cleans up
      scanBusy = false;
      progressEl.classList.add('hidden');
      showScanOutcome(failed);
    }

    function showScanOutcome(failed) {
      scanState.confirmUnknown = false;
      rebuildEntries();
      dz.classList.toggle('hidden', scanState.screenshots.length > 0);
      resultsArea.classList.toggle('hidden', scanState.screenshots.length === 0);
      renderScanResults();
      const review = scanState.entries.filter(e => e.needsReview && !isSkipped(e)).length;
      showToast(scanState.entries.length
        ? `完成！${scanState.entries.length} 張不重複${review ? `，${review} 張待確認` : '，全部高信心'}${failed.length ? `；${failed.length} 張讀取失敗` : ''}`
        : (failed.length ? `${failed.length} 張圖片無法讀取` : '未偵測到支援卡，請確認截圖包含完整卡面'));
    }

    function stopScan() {
      scanRun++;
      scanBusy = false;
      scanQueue.splice(0).forEach(f => scanState.seenFiles.delete(`${f.name}|${f.size}|${f.lastModified}`));
      progressEl.classList.add('hidden');
    }
    document.getElementById('scanCancelBtn').addEventListener('click', () => { stopScan(); showScanOutcome([]); });

    fileInput.addEventListener('change', (ev) => { handleFiles(ev.target.files); ev.target.value = ''; });
    addMoreInput.addEventListener('change', (ev) => { handleFiles(ev.target.files); ev.target.value = ''; });
    dz.addEventListener('dragover', (ev) => { ev.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (ev) => { ev.preventDefault(); dz.classList.remove('dragover'); handleFiles(ev.dataTransfer.files); });

    // Support Ctrl+V clipboard screenshot paste while Scan Modal is open
    document.addEventListener('paste', (ev) => {
      if (!modal.classList.contains('open')) return;
      const items = ev.clipboardData && ev.clipboardData.items;
      if (!items) return;
      const imgs = [];
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) imgs.push(f);
        }
      }
      if (imgs.length) {
        ev.preventDefault();
        handleFiles(imgs);
      }
    });

    function renderScanResults() {
      if (!scanState.screenshots.length) {
        resultsArea.classList.add('hidden');
        dz.classList.remove('hidden');
        return;
      }

      const tiles = scanState.dets.length;
      summaryEl.textContent = `${scanState.screenshots.length} 張截圖 · ${tiles} 格 → ${scanState.entries.length} 張不重複 · ${scanState.totalMs} ms`;
      previewStrip.innerHTML = scanState.screenshots.map((sc, i) => `
        <div class="scan-preview-card" title="${esc(sc.fileName)}">
          <img src="${sc.previewUrl}" alt="截圖 #${i + 1}" decoding="async" />
          <div class="scan-preview-meta tabular">
            <span>圖 #${i + 1}</span>
            <span class="${sc.count > 0 ? 'text-emerald' : 'text-rose'}">${sc.count} 張${sc.occluded ? ` · 遮 ${sc.occluded}` : ''}</span>
          </div>
        </div>
      `).join('');
      renderScanList();
    }

    const REVIEW_LABEL = {
      'id-uncertain': '卡面待確認', 'lb-missing': '突破未讀到', 'lb-uncertain': '突破不確定', 'lb-conflict': '突破前後不一',
      'rarity-mismatch': '稀有度不符', 'type-mismatch': '類型不符', 'dup-in-shot': '同圖重複',
    };
    const inFilter = (e) => scanState.filter === 'all' || (scanState.filter === 'review' ? e.needsReview && !isSkipped(e) : e.rarity === scanState.filter);

    function scanItemHtml(ent) {
      const c = db.cardById.get(ent.cardId);
      const altCands = (ent.candidates || []).filter(x => x.id !== ent.cardId && db.cardById.has(x.id)).slice(0, 2);
      const showAlt = altCands.length && (ent.expandedAlt || (ent.needsReview && ent.tier !== 'high'));
      const unknown = lbUnknown(ent);
      return `
        <div class="scan-item ${isChosen(ent) ? 'checked' : ''} ${ent.needsReview ? 'is-warn' : ''} ${isSkipped(ent) ? 'is-skipped' : ''}" data-uid="${esc(ent.uid)}">
          <div class="scan-item-top">
            <input type="checkbox" class="scan-item-check" data-act="toggle" aria-label="匯入 ${esc(c.name)}" ${isChosen(ent) ? 'checked' : ''} ${isSkipped(ent) ? 'disabled' : ''} />
            <div class="thumb-sq" style="width:44px; height:44px;">
              <img referrerpolicy="no-referrer" loading="lazy" decoding="async" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
            </div>
            <div style="min-width:0; flex:1;">
              <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.name)} <span style="font-weight:500; font-size:11px; color:var(--text-2);">[${esc(c.title)}]</span></div>
              <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-top:2px;">
                <span class="badge badge-muted">${esc(c.rarity)} ${esc(c.type)}</span>
                ${ent.needsReview ? (ent.reviewReasons || []).map(r => `<span class="badge badge-amber">${REVIEW_LABEL[r] || r}</span>`).join('') : ''}
                ${ent.isBorrowedHint ? '<span class="badge badge-amber">疑似租借</span>' : ''}
                ${altCands.length && !showAlt ? '<button type="button" class="btn btn-xs btn-ghost" data-act="alt" style="min-height:22px; font-size:10.5px; padding:0 6px; border:none;">不是這張？</button>' : ''}
              </div>
            </div>
            <button type="button" class="scan-lb-btn ${unknown ? 'lb-unknown' : (ent.lb < 4 ? 'lb-low' : '')}" data-act="lb" title="點擊調整突破數（0破～滿破）">${unknown ? '突破？' : (ent.lb === null || ent.lb === undefined ? '—' : LB_LABELS[ent.lb])}</button>
          </div>
          ${showAlt ? `
            <div class="scan-alt-row"><span>改選：</span>
              ${altCands.map(alt => { const ac = db.cardById.get(alt.id); return `<button type="button" class="scan-alt-pill" data-act="swap" data-id="${esc(ac.id)}"><img referrerpolicy="no-referrer" loading="lazy" src="${cardThumbUrl(ac.id)}" alt="" /><span>${esc(ac.name)}(${alt.pct}%)</span></button>`; }).join('')}
              <button type="button" class="scan-alt-pill" data-act="ok">卡面正確 ✓</button>
            </div>` : ''}
        </div>`;
    }

    function updateScanCounts() {
      const E2 = scanState.entries;
      const n = { all: E2.length, review: E2.filter(e => e.needsReview && !isSkipped(e)).length, SSR: 0, SR: 0, R: 0 };
      E2.forEach(e => { n[e.rarity] = (n[e.rarity] || 0) + 1; });
      pillsEl.classList.toggle('hidden', scanState.target === 'doctor');
      pillsEl.innerHTML = [['all', '全部'], ['review', '⚠ 待確認'], ['SSR', 'SSR'], ['SR', 'SR'], ['R', 'R']]
        .filter(([k]) => n[k] > 0 || k === 'all')
        .map(([k, label]) => `<button type="button" role="tab" aria-selected="${scanState.filter === k}" class="scan-pill tabular ${scanState.filter === k ? 'active' : ''} ${k === 'review' ? 'warn' : ''}" data-filter="${k}">${label} ${n[k]}${k === 'R' && skipRCheck.checked ? '（略過）' : ''}</button>`).join('');
      const chosen = E2.filter(isChosen);
      const unknown = chosen.filter(e => lbUnknown(e) && !ownedCardIds.has(e.cardId));
      lbFixBar.classList.toggle('hidden', unknown.length === 0);
      lbFixText.textContent = `${unknown.length} 張突破數被底部列遮住，補拍下一頁或直接指定：`;
      selectedCountEl.textContent = `已勾選 ${chosen.length} / ${E2.length} 張`;
      applyBtn.disabled = chosen.length === 0;
      applyBtn.textContent = scanState.target === 'doctor'
        ? `帶入前 ${Math.min(6, chosen.length)} 張卡到配卡體檢`
        : (scanState.confirmUnknown ? `仍要匯入（${unknown.length} 張暫以滿破計）` : `匯入這 ${chosen.length} 張卡到我的卡庫`);
      return unknown;
    }

    function renderScanList() {
      updateScanCounts();
      const list = scanState.entries.filter(inFilter);
      cardsList.innerHTML = list.length
        ? list.map(scanItemHtml).join('')
        : '<div style="grid-column:1/-1; text-align:center; padding:24px; color:var(--text-3);">這個分類沒有卡片。</div>';
    }
    function refreshItem(ent) { // touch one row instead of rebuilding 285
      const el = Array.from(cardsList.children).find(x => x.dataset.uid === ent.uid);
      if (el) el.outerHTML = scanItemHtml(ent);
      updateScanCounts();
    }

    pillsEl.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-filter]');
      if (!b) return;
      scanState.filter = b.dataset.filter;
      renderScanList();
      cardsList.scrollTop = 0;
      if (cardsList.getBoundingClientRect().top < pillsEl.getBoundingClientRect().bottom) cardsList.scrollIntoView({ block: 'start' });
    });
    skipRCheck.addEventListener('change', renderScanList);
    lbFixBar.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-bulk-lb]');
      if (!b) return;
      const lb = Number(b.dataset.bulkLb);
      scanState.entries.filter(e => isChosen(e) && lbUnknown(e) && !ownedCardIds.has(e.cardId)).forEach(e => {
        editEntry(e, { lb });
        Object.assign(e, { lb, lbDetected: true, reviewReasons: e.reviewReasons.filter(r => r !== 'lb-missing') });
        e.needsReview = e.reviewReasons.length > 0;
      });
      renderScanList();
    });
    // One delegated listener for every row
    cardsList.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-act]');
      const row = ev.target.closest('.scan-item');
      if (!b || !row) return;
      const ent = scanState.entries.find(e => e.uid === row.dataset.uid);
      if (!ent) return;
      const act = b.dataset.act;
      if (act === 'toggle') { ent.checked = b.checked; editEntry(ent, { checked: ent.checked }); }
      else if (act === 'lb') {
        const from = ent.lbDetected ? ent.lb : (ent.lbSuggested === null || ent.lbSuggested === undefined ? 0 : ent.lbSuggested + 1);
        ent.lb = (from + 4) % 5; // 4->3->2->1->0->4 ; unknown starts at the stored value, else 滿破
        ent.lbDetected = true;
        ent.reviewReasons = (ent.reviewReasons || []).filter(r => !r.startsWith('lb-'));
        ent.needsReview = ent.reviewReasons.length > 0;
        editEntry(ent, { lb: ent.lb });
      } else if (act === 'swap' || act === 'ok') {
        if (act === 'swap') { ent.cardId = b.dataset.id; ent.rarity = db.cardById.get(ent.cardId).rarity; ent.checked = true; }
        ent.tier = 'high';
        ent.expandedAlt = false;
        ent.reviewReasons = (ent.reviewReasons || []).filter(r => r.startsWith('lb-'));
        ent.needsReview = ent.reviewReasons.length > 0;
        editEntry(ent, { cardId: ent.cardId, checked: ent.checked, done: !ent.needsReview });
      } else if (act === 'alt') ent.expandedAlt = true;
      refreshItem(ent);
    });

    applyBtn.addEventListener('click', () => {
      const chosen = scanState.entries.filter(e => isChosen(e) && db.cardById.has(e.cardId));
      if (!chosen.length) return;
      // getCardLb() falls back to 滿破 for cards without a stored value, so an unread LB must be acknowledged once
      if (scanState.target === 'box' && syncLbCheck.checked && !scanState.confirmUnknown
        && chosen.some(e => lbUnknown(e) && !ownedCardIds.has(e.cardId))) {
        scanState.confirmUnknown = true;
        scanState.filter = 'review';
        renderScanList();
        showToast('有突破數沒讀到的卡，請確認後再按一次匯入');
        return;
      }

      if (scanState.target === 'doctor') {
        const ids = chosen.slice(0, 6).map(e => e.cardId);
        while (ids.length < 6) ids.push('');
        state.doctorSlotIds = ids;
        if (latestCalc) latestCalc.doctorRes = null;
        closeModal('scanModal');
        switchTab('doctor');
        recalculate();
        showToast(`已從截圖帶入 ${chosen.slice(0, 6).length} 張支援卡並完成體檢！`);
        return;
      }

      // Box Import Mode
      if (scanState.importMode === 'replace') {
        // "僅匯入 SSR＋SR" must not wipe R cards the user already owns
        const keep = skipRCheck.checked ? Array.from(ownedCardIds).filter(id => (db.cardById.get(id) || {}).rarity === 'R') : [];
        const keepLb = keep.map(id => getCardLb(id));
        ownedCardIds.clear();
        cardLbs = {};
        keep.forEach((id, i) => { ownedCardIds.add(id); setCardLb(id, keepLb[i]); });
      }
      const syncLb = syncLbCheck.checked;
      let added = 0;
      for (const ent of chosen) {
        if (!ownedCardIds.has(ent.cardId)) added++;
        ownedCardIds.add(ent.cardId);
        missingCardIds.delete(ent.cardId);
        if (syncLb && ent.lbDetected) {
          setCardLb(ent.cardId, ent.lb);
        }
      }
      saveStoredBox();
      saveStoredMissing();
      saveStoredLbs();
      reconcileStoredState();
      populateFriendDropdown();
      syncQuickControls();
      closeModal('scanModal');
      recalculate();
      showToast(`截圖匯入成功！新增 ${added} 張（目前卡庫共 ${ownedCardIds.size} 張）`);
    });
  }

  function copyStreamSummary() {
    if (!latestCalc) return;
    const { skillEval, singleRes, treeRes } = latestCalc;
    const t = state.track;
    const trackName = (E.TRACKS.find(x => x.id === t.trackId) || {}).name || '';
    const gName = t.groundType === 1 ? '草地' : '沙地';
    const rName = t.rotation === 1 ? '順時針' : '逆時針';
    const sName = { 1: '春', 2: '夏', 3: '秋', 4: '冬' }[t.season];
    const wName = { 1: '晴', 2: '陰', 3: '雨', 4: '雪' }[t.weather];
    const cName = { 1: '良', 2: '稍重', 3: '重', 4: '不良' }[t.groundCond];
    const styleName = { 1: '領頭', 2: '前列', 3: '居中', 4: '後追' }[state.style];
    const scenObj = E.SCENARIO_PRESETS[state.scenarioKey] || E.SCENARIO_PRESETS.island;
    const isPhys = state.valuationMode === 'physics';
    const modeLabel = `${scenObj.shortLabel}${state.customSpBudget ? `(${state.customSpBudget}SP)` : ''}｜${isPhys ? 'v3馬身物理' : '經典評分'}｜${state.objectiveMode === 'expected' ? 'Exact Dual B&B' : 'Exact 廣度'}`;

    const t0List = skillEval.coreTargets.slice(0, 10).map(s => isPhys ? `${s.name}(+${s.dl.toFixed(2)}馬身)` : `${s.name}(${s.score})`).join('、');
    const trapStr = skillEval.trapList.slice(0, 5).map(s => s.name).join('、');
    const fmt = (d) => d.cards.map(ce => {
      const br = d.chosenBranches && d.chosenBranches[ce.card.id];
      const brStr = br ? `<選:${br.join('+')}>` : '';
      return `${ce.card.type.slice(0, 1)}${ce.card.name}[${ce.card.title.slice(0, 4)}]${brStr}${d.borrowedIds.includes(ce.card.id) ? '(租借)' : ''}`;
    }).join(' + ');

    const lines = [
      `【${trackName} ${gName}${t.distance}m ${rName}/${sName}/${wName}/${cName}｜${styleName} 種馬配卡速覽】`,
      `※ 引擎：${modeLabel}｜${state.useBox ? `我的卡庫（${ownedCardIds.size}張）${state.allowBorrow ? '＋1租借格' : ''}` : `台服全卡池（至 ${db.latestTwDate}）`}`,
      ``,
      `■ 核心白因子：${t0List}`,
      trapStr ? `■ 本場避坑技：${trapStr}` : '',
      ``,
    ];

    if (state.activeDeckRank === 'dual' && treeRes && treeRes.deckA && treeRes.deckB) {
      const jStr = isPhys ? `+${treeRes.totalAceJ.toFixed(2)}馬身` : `${treeRes.totalAceJ.toFixed(1)}`;
      lines.push(`■ 三代族譜規劃（${treeRes.workflow === 'parents_only' ? '祖輩已刷完→最佳化父母' : '六祖先聯合'}｜本體期望 ${jStr}｜平均繼承 ${treeRes.avgCorePAce}%）：`);
      lines.push(`  左親代（${state.lineageCharas[0] || '無'}）：${fmt(treeRes.deckA)}`);
      lines.push(`  右親代（${state.lineageCharas[1] || '無'}）：${fmt(treeRes.deckB)}`);
    } else {
      const top1 = singleRes.decks[0];
      const top2 = singleRes.decks[1];
      const valTag = (d) => d.expectedValue != null ? (isPhys ? `｜期望+${d.expectedValue.toFixed(2)}馬身` : `｜期望${d.expectedValue.toFixed(1)}`) : '';
      if (top1) lines.push(`■ 最佳配卡 #1（核心 ${top1.hitCores.length}/${skillEval.coreTargets.length}${valTag(top1)}）：\n  ${fmt(top1)}`);
      if (top2) lines.push(`■ 多樣備選 #2（核心 ${top2.hitCores.length}/${skillEval.coreTargets.length}${valTag(top2)}）：\n  ${fmt(top2)}`);
    }

    navigator.clipboard.writeText(lines.filter(Boolean).join('\n')).then(
      () => showToast('已複製速覽文字到剪貼簿！'),
      () => showToast('複製失敗，請確認剪貼簿權限')
    );
  }

  // =========================================================================
  // One-Click Deck Feedback / Calibration Reporter
  // =========================================================================
  const FB_REASONS = [
    { key: 'swap_better', label: '換掉某張卡會更好' },
    { key: 'event_unreliable', label: '事件難走完 / 體感差' },
    { key: 'sp_overload', label: 'SP 太多點不完' },
    { key: 'stats_weak', label: '屬性不夠 / 跑不贏 G1' },
    { key: 'skill_overrated', label: '某招技能被高估（難觸發）' },
    { key: 'skill_missing', label: '必拿核心被漏掉 / 低估' },
    { key: 'stamina_off', label: '耐力回復太少或太多' },
    { key: 'good_reference', label: '這組很準（存為參考答案）' },
  ];

  const fbState = {
    entry: null,
    reasons: new Set(),
    removeIds: new Set(),
    addIds: [],
    lastSavedSig: '',
  };

  function loadFeedbackQueue() {
    try {
      const raw = localStorage.getItem(STORAGE_FEEDBACK_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveFeedbackQueue(arr) {
    try { localStorage.setItem(STORAGE_FEEDBACK_KEY, JSON.stringify(arr)); } catch {}
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }
  function fallbackCopy(text) {
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('copy_failed'));
      } catch (err) { reject(err); }
    });
  }

  function buildFeedbackPayload() {
    const entry = fbState.entry;
    if (!entry || !entry.deck) return null;
    const deck = entry.deck;
    const t = state.track;
    const styleName = { 1: '領頭', 2: '前列', 3: '居中', 4: '後追' }[state.style] || String(state.style);
    const tName = (E.TRACKS.find(x => x.id === t.trackId) || {}).name || String(t.trackId);
    const presetObj = E.COURSE_PRESETS.find(p => p.key === state.presetKey);
    const trackLabel = presetObj ? presetObj.label : `${tName} ${t.groundType === 1 ? '草地' : '沙地'} ${t.distance}m`;
    const scenObj = E.SCENARIO_PRESETS[state.scenarioKey] || E.SCENARIO_PRESETS.island;

    const cardBrief = (id) => {
      const c = db.cardById.get(id);
      return c ? { id: c.id, name: c.name, title: c.title, rarity: c.rarity, type: c.type } : { id };
    };

    const recommendedDeck = deck.cards.map(ce => {
      const c = ce.card;
      const isBorrowed = Boolean(deck.borrowedIds && deck.borrowedIds.includes(c.id));
      const chosenGoldBranch = ce.chosenGoldBranch || (deck.chosenBranches && deck.chosenBranches[c.id]) || null;
      return {
        id: c.id,
        name: c.name,
        title: c.title,
        rarity: c.rarity,
        type: c.type,
        lb: c.activeLb != null ? c.activeLb : getCardLb(c.id),
        borrowed: isBorrowed,
        ...(chosenGoldBranch ? { chosenGoldBranch } : {}),
      };
    });

    const reasonKeys = Array.from(fbState.reasons);
    const reasonLabels = reasonKeys.map(k => (FB_REASONS.find(r => r.key === k) || {}).label || k);
    const removeCards = Array.from(fbState.removeIds).map(cardBrief);
    const preferCards = fbState.addIds.map(cardBrief);
    const note = (document.getElementById('fbNoteInput').value || '').trim();

    const payload = {
      schema: 'umaspark-feedback-v1',
      ts: new Date().toISOString(),
      source: entry.source || 'recommend',
      sourceLabel: entry.label || '',
      context: {
        presetKey: state.presetKey,
        trackLabel,
        track: {
          trackId: t.trackId,
          groundType: t.groundType,
          distance: t.distance,
          rotation: t.rotation,
          season: t.season,
          weather: t.weather,
          groundCond: t.groundCond,
          downhillZone: t.downhillZone,
          uphillZone: t.uphillZone,
          lateStartZone: t.lateStartZone,
          lateToFinalCorner: t.lateToFinalCorner,
          finalCornerRemain: t.finalCornerRemain,
          isNight: Boolean(t.isNight),
          isStraightCourse: Boolean(t.isStraightCourse),
        },
        style: state.style,
        styleName,
        staminaMode: state.staminaMode,
        scenarioKey: state.scenarioKey,
        spBudget: state.customSpBudget || scenObj.spBudgetBase,
        valuationMode: state.valuationMode,
        objectiveMode: state.objectiveMode,
        useBox: state.useBox,
        ownedCount: ownedCardIds.size,
        allowBorrow: state.allowBorrow,
        allowSR: state.allowSR,
        friendCardId: state.friendCardId || null,
        excludeCharaNames: state.excludeCharaNames.slice(),
        innatePresetKey: state.innatePresetKey,
        innateSkills: state.innateSkills.slice(),
        pinnedSkills: state.pinnedSkills.slice(),
        missingCardIds: Array.from(missingCardIds),
      },
      recommendedDeck,
      metrics: {
        expectedValue: deck.expectedValue != null ? Number(deck.expectedValue.toFixed(3)) : null,
        expectedSparks: deck.expectedSparks != null ? Number(deck.expectedSparks.toFixed(2)) : null,
        spSpent: deck.spSpent != null ? deck.spSpent : null,
        spBudget: deck.spBudget != null ? deck.spBudget : null,
        hitCoreCount: deck.hitCores ? deck.hitCores.length : 0,
        missCores: deck.missCores ? deck.missCores.map(s => s.name) : [],
      },
      feedback: {
        reasons: reasonKeys,
        reasonLabels,
        removeCards,
        preferCards,
        note,
      },
    };

    if (entry.swapSuggestions && entry.swapSuggestions.length) {
      payload.doctorTopSwaps = entry.swapSuggestions.map(sw => ({
        slot: sw.slotIndex + 1,
        fromId: sw.from.card.id,
        fromName: sw.from.card.name,
        toId: sw.to.card.id,
        toName: sw.to.card.name,
        delta: Number(sw.delta.toFixed(3)),
      }));
    }
    return payload;
  }

  function formatFeedbackText(p) {
    const ctx = p.context;
    const deckStr = p.recommendedDeck.map(c => {
      const lbStr = c.borrowed ? '借' : (c.lb < 4 ? LB_LABELS[c.lb] : '滿破');
      return `${c.name}[${c.title}](${c.id}/${lbStr})`;
    }).join('、');

    const lines = [
      `【UmaSpark 演算法校準回報】`,
      `賽道：${ctx.trackLabel}｜腳質：${ctx.styleName}｜劇本：${ctx.scenarioKey}(${ctx.spBudget}SP)｜模式：${ctx.valuationMode}/${ctx.objectiveMode}`,
      `來源：${p.sourceLabel}｜卡池：${ctx.useBox ? `我的卡庫(${ctx.ownedCount}張)` : '全卡池'}${ctx.excludeCharaNames.length ? `｜排除：${ctx.excludeCharaNames.join('/')}` : ''}`,
      `目前卡組：${deckStr}`,
    ];
    if (p.feedback.reasonLabels.length) lines.push(`問題類型：${p.feedback.reasonLabels.join('、')}`);
    if (p.feedback.removeCards.length) lines.push(`不建議帶：${p.feedback.removeCards.map(c => `${c.name}[${c.title}](${c.id})`).join('、')}`);
    if (p.feedback.preferCards.length) lines.push(`建議改帶：${p.feedback.preferCards.map(c => `${c.name}[${c.title}](${c.id})`).join('、')}`);
    if (p.feedback.note) lines.push(`補充說明：${p.feedback.note}`);
    lines.push('```json');
    lines.push(JSON.stringify(p));
    lines.push('```');
    return lines.join('\n');
  }

  function renderFeedbackHistoryBar() {
    const bar = document.getElementById('fbHistoryBar');
    const txt = document.getElementById('fbHistoryText');
    const q = loadFeedbackQueue();
    if (!q.length) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    txt.textContent = `本機考題庫已累積 ${q.length} 筆回報（可一次匯出 JSON 批次校準）`;
  }

  function renderFeedbackReasonPills() {
    const wrap = document.getElementById('fbReasonPills');
    wrap.innerHTML = FB_REASONS.map(r => {
      const act = fbState.reasons.has(r.key);
      return `<button type="button" class="fb-reason-pill ${act ? 'active' : ''}" data-fb-reason="${esc(r.key)}">${act ? '✓ ' : ''}${esc(r.label)}</button>`;
    }).join('');
    wrap.querySelectorAll('[data-fb-reason]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.fbReason;
        if (fbState.reasons.has(k)) fbState.reasons.delete(k);
        else fbState.reasons.add(k);
        renderFeedbackReasonPills();
      });
    });
  }

  function renderFeedbackDeckChips() {
    const wrap = document.getElementById('fbDeckCardChips');
    if (!fbState.entry || !fbState.entry.deck) { wrap.innerHTML = ''; return; }
    const deck = fbState.entry.deck;
    wrap.innerHTML = deck.cards.map(ce => {
      const c = ce.card;
      const bad = fbState.removeIds.has(c.id);
      const borrowed = deck.borrowedIds && deck.borrowedIds.includes(c.id);
      return `
        <button type="button" class="fb-card-chip ${bad ? 'selected-bad' : ''}" data-fb-remove="${esc(c.id)}">
          <img referrerpolicy="no-referrer" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          <div class="fb-card-chip-meta">
            <div class="fb-card-chip-name">${bad ? '✕ ' : ''}${esc(c.name)}</div>
            <div class="fb-card-chip-sub">${esc(c.title)}${borrowed ? ' · 借' : ''}</div>
          </div>
        </button>
      `;
    }).join('');
    wrap.querySelectorAll('[data-fb-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.fbRemove;
        if (fbState.removeIds.has(id)) fbState.removeIds.delete(id);
        else {
          fbState.removeIds.add(id);
          fbState.reasons.add('swap_better');
          renderFeedbackReasonPills();
        }
        renderFeedbackDeckChips();
      });
    });
  }

  function renderFeedbackBetterSelected() {
    const wrap = document.getElementById('fbBetterSelected');
    wrap.innerHTML = fbState.addIds.map(id => {
      const c = db.cardById.get(id);
      if (!c) return '';
      return `
        <button type="button" class="fb-better-pill" data-fb-unadd="${esc(c.id)}" title="點擊移除">
          <img referrerpolicy="no-referrer" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          <span>＋ ${esc(c.name)} [${esc(c.title.slice(0, 6))}]</span>
          <span style="opacity:0.75;">✕</span>
        </button>
      `;
    }).join('');
    wrap.querySelectorAll('[data-fb-unadd]').forEach(btn => {
      btn.addEventListener('click', () => {
        fbState.addIds = fbState.addIds.filter(x => x !== btn.dataset.fbUnadd);
        renderFeedbackBetterSelected();
        renderFeedbackCardSearch();
      });
    });
  }

  function renderFeedbackCardSearch() {
    const input = document.getElementById('fbCardSearchInput');
    const resultsEl = document.getElementById('fbCardSearchResults');
    const q = (input.value || '').trim().toLowerCase();
    if (!q) {
      resultsEl.classList.add('hidden');
      resultsEl.innerHTML = '';
      return;
    }
    const deckIds = new Set((fbState.entry && fbState.entry.deck ? fbState.entry.deck.cards : []).map(ce => ce.card.id));
    const matches = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (c.rarity === 'R') return false;
      return `${c.name} ${c.title} ${c.id} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase().includes(q);
    }).slice(0, 14);

    resultsEl.classList.remove('hidden');
    if (!matches.length) {
      resultsEl.innerHTML = `<div style="grid-column:1/-1; padding:10px; text-align:center; font-size:12px; color:var(--text-3);">找不到符合「${esc(q)}」的 SSR/SR 支援卡</div>`;
      return;
    }
    resultsEl.innerHTML = matches.map(ce => {
      const c = ce.card;
      const picked = fbState.addIds.includes(c.id);
      const inDeck = deckIds.has(c.id);
      return `
        <button type="button" class="fb-card-chip" data-fb-pick-add="${esc(c.id)}" style="${picked ? 'border-color:rgba(16,185,129,0.65);background:var(--emerald-soft);color:#a7f3d0;' : ''}">
          <img referrerpolicy="no-referrer" src="${cardThumbUrl(c.id)}" alt="${esc(c.name)}" />
          <div class="fb-card-chip-meta">
            <div class="fb-card-chip-name">${picked ? '✓ ' : ''}${esc(c.name)} <span style="opacity:0.75;font-weight:500;">${esc(c.rarity)}·${esc(c.type)}</span></div>
            <div class="fb-card-chip-sub">${esc(c.title)}${inDeck ? '（已在目前牌組）' : ''}</div>
          </div>
        </button>
      `;
    }).join('');
    resultsEl.querySelectorAll('[data-fb-pick-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.fbPickAdd;
        if (fbState.addIds.includes(id)) {
          fbState.addIds = fbState.addIds.filter(x => x !== id);
        } else {
          fbState.addIds.push(id);
          fbState.reasons.add('swap_better');
          renderFeedbackReasonPills();
        }
        input.value = '';
        renderFeedbackBetterSelected();
        renderFeedbackCardSearch();
      });
    });
  }

  function savePayloadToQueue(payload) {
    const sig = JSON.stringify({
      s: payload.sourceLabel,
      p: payload.context.presetKey,
      st: payload.context.style,
      d: payload.recommendedDeck.map(c => c.id),
      f: payload.feedback,
    });
    const q = loadFeedbackQueue();
    if (sig !== fbState.lastSavedSig) {
      q.push(payload);
      saveFeedbackQueue(q);
      fbState.lastSavedSig = sig;
    }
    renderFeedbackHistoryBar();
    return q.length;
  }

  function openFeedbackModal(entry) {
    fbState.entry = entry;
    fbState.reasons = new Set();
    fbState.removeIds = new Set();
    fbState.addIds = [];
    fbState.lastSavedSig = '';

    document.getElementById('fbModalTitle').textContent = `回報「${entry.label}」哪裡怪`;
    document.getElementById('fbNoteInput').value = '';
    document.getElementById('fbCardSearchInput').value = '';
    document.getElementById('fbCardSearchResults').classList.add('hidden');
    document.getElementById('fbCardSearchResults').innerHTML = '';

    const styleName = { 1: '領頭', 2: '前列', 3: '居中', 4: '後追' }[state.style] || '';
    const scenObj = E.SCENARIO_PRESETS[state.scenarioKey] || E.SCENARIO_PRESETS.island;
    const sp = state.customSpBudget || scenObj.spBudgetBase;
    const trackTitle = document.getElementById('ribbonTrackTitle').textContent;
    document.getElementById('fbContextBar').innerHTML = `
      <span class="badge badge-cyan">${esc(trackTitle)}</span>
      <span class="badge badge-muted">${esc(styleName)} · ${esc(scenObj.shortLabel)}(${sp}SP)</span>
      <span class="badge badge-muted">${state.useBox ? `我的卡庫 (${ownedCardIds.size}張)` : '全卡池'}</span>
      <span class="badge badge-muted">${state.valuationMode === 'physics' ? '馬身v3' : '經典v2'}</span>
    `;

    renderFeedbackReasonPills();
    renderFeedbackDeckChips();
    renderFeedbackBetterSelected();
    renderFeedbackHistoryBar();
    openModal('feedbackModal');
  }

  function initFeedbackModal() {
    const modal = document.getElementById('feedbackModal');
    if (!modal) return;
    document.getElementById('closeFeedbackModalBtn').addEventListener('click', () => closeModal('feedbackModal'));
    modal.addEventListener('click', (ev) => { if (ev.target.id === 'feedbackModal') closeModal('feedbackModal'); });
    document.getElementById('fbCardSearchInput').addEventListener('input', renderFeedbackCardSearch);

    document.getElementById('fbCopyBtn').addEventListener('click', () => {
      const payload = buildFeedbackPayload();
      if (!payload) return;
      const totalSaved = savePayloadToQueue(payload);
      const text = formatFeedbackText(payload);
      copyTextSafe(text).then(
        () => {
          closeModal('feedbackModal');
          showToast(`已複製回報內容（並存為第 ${totalSaved} 筆考題），直接貼給開發者即可！`);
        },
        () => showToast('複製失敗，請改用「匯出全部考題 JSON」下載')
      );
    });

    document.getElementById('fbSaveOnlyBtn').addEventListener('click', () => {
      const payload = buildFeedbackPayload();
      if (!payload) return;
      const totalSaved = savePayloadToQueue(payload);
      closeModal('feedbackModal');
      showToast(`已加入考題庫（累計 ${totalSaved} 筆），可隨時一次匯出 JSON`);
    });

    document.getElementById('fbExportAllBtn').addEventListener('click', () => {
      const q = loadFeedbackQueue();
      if (!q.length) { showToast('考題庫目前沒有紀錄'); return; }
      const blob = new Blob([JSON.stringify({
        schema: 'umaspark-feedback-bundle-v1',
        exportedAt: new Date().toISOString(),
        count: q.length,
        cases: q,
      }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `umaspark_feedback_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`已下載 ${q.length} 筆演算法校準考題 JSON！`);
    });

    document.getElementById('fbClearHistoryBtn').addEventListener('click', () => {
      if (!confirm('確定清空本機累積的所有回報紀錄嗎？')) return;
      saveFeedbackQueue([]);
      fbState.lastSavedSig = '';
      renderFeedbackHistoryBar();
      showToast('已清空本機回報紀錄');
    });
  }

  // =========================================================================
  // First-Time Interactive Spotlight Tour
  // =========================================================================
  const TOUR_STEPS = [
    {
      tab: 'decks',
      selector: '.context-ribbon',
      title: '1. 先選比賽賽道、跑法與培育條件',
      body: '點左側賽道可一鍵切換熱門 G1 場地或自訂上下坡幾何（已預設秋華賞・京都2000m）；點右側齒輪可換劇本友人卡、設定「培育種馬排除同名卡」與本體自帶技降權。',
    },
    {
      tab: 'box',
      selector: '.box-filter-bar',
      title: '2. 用視覺卡牆 10 秒勾選你的支援卡庫',
      body: '上方直接點官方屬性圖示篩選，點下方支援卡卡面就會亮起存檔（各自獨立存在你的瀏覽器）。勾完後點「用我的卡庫算最佳配卡」，會自動從你的卡配出最優 5 張＋1 張好友租借！',
    },
    {
      tab: 'decks',
      selector: '.deck-cards-row',
      title: '3. 一眼看懂最佳 6 張種馬配卡（沒卡可一鍵換）',
      body: '上方可切換「最佳 #1～#4」或「族譜左右互補 A+B」。如果看到哪張卡你沒有，直接點卡片底部的「我無此卡」就會立刻換一張適合的替代卡並幫你記住；點卡面則可看完整有效／廢技。',
    },
    {
      tab: 'decks',
      selector: '.insight-grid',
      title: '4. 核心白因子覆蓋一覽＆點擊釘選補齊',
      body: '左邊顯示已涵蓋的核心白因子（×2 為雙卡疊出、★ 為金技雙倍白因子率）；如果右邊有你一定要拿的技能（如秋賽馬娘○），點「＋ 釘選」就會立刻重算強制納入！',
    },
    {
      tab: 'decks',
      selector: '.topbar-right',
      title: '5. 配卡體檢、查圖鑑＆一鍵複製給主播',
      body: '上方分頁還有「配卡體檢（圖文對照換卡升級）」與「白因子圖鑑（點技能看所有持有卡面）」。算完後點右上「複製給主播」，就能一鍵把濃縮總結貼到聊天室或 Discord！',
    },
  ];

  let tourActive = false;
  let tourIndex = 0;

  function initTour() {
    document.getElementById('startTourBtn').addEventListener('click', () => startTour(0));
    document.getElementById('tourSkipBtn').addEventListener('click', () => endTour(true));
    document.getElementById('tourShield').addEventListener('click', () => endTour(true));
    document.getElementById('tourPrevBtn').addEventListener('click', () => {
      if (tourIndex > 0) showTourStep(tourIndex - 1);
    });
    document.getElementById('tourNextBtn').addEventListener('click', () => {
      if (tourIndex < TOUR_STEPS.length - 1) showTourStep(tourIndex + 1);
      else endTour(true);
    });

    const repositionIfActive = () => {
      if (tourActive) positionTourToTarget(TOUR_STEPS[tourIndex]);
    };
    window.addEventListener('resize', repositionIfActive);
    window.addEventListener('scroll', repositionIfActive, { passive: true });
  }

  function startTour(stepIdx) {
    tourActive = true;
    document.getElementById('tourLayer').classList.remove('hidden');
    showTourStep(stepIdx || 0);
  }

  function endTour(markDone) {
    tourActive = false;
    document.getElementById('tourLayer').classList.add('hidden');
    if (markDone) {
      try { localStorage.setItem(STORAGE_TOUR_KEY, '1'); } catch {}
    }
    if (state.activeTab !== 'decks') {
      switchTab('decks');
    }
  }

  function showTourStep(idx) {
    tourIndex = idx;
    const step = TOUR_STEPS[idx];
    if (step.tab && state.activeTab !== step.tab) {
      if (step.tab === 'decks' && state.activeDeckRank === 'dual') {
        state.activeDeckRank = '0';
        document.querySelectorAll('#deckRankSwitcher .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.rank === '0'));
        document.getElementById('dualControls').classList.add('hidden');
        recalculate();
      }
      switchTab(step.tab);
    }

    document.getElementById('tourStepNum').textContent = `${idx + 1} / ${TOUR_STEPS.length}`;
    document.getElementById('tourTitle').textContent = step.title;
    document.getElementById('tourBody').textContent = step.body;
    document.getElementById('tourPrevBtn').classList.toggle('hidden', idx === 0);
    document.getElementById('tourNextBtn').textContent = idx === TOUR_STEPS.length - 1 ? '開始使用！' : '下一步';

    document.getElementById('tourDots').innerHTML = TOUR_STEPS.map((_, i) =>
      `<span class="tour-dot ${i === idx ? 'active' : i < idx ? 'done' : ''}"></span>`
    ).join('');

    const target = document.querySelector(step.selector);
    if (target) {
      target.scrollIntoView({ behavior: 'auto', block: 'center' });
    }
    requestAnimationFrame(() => positionTourToTarget(step));
  }

  function positionTourToTarget(step) {
    const target = document.querySelector(step.selector);
    const spot = document.getElementById('tourSpotlight');
    const pop = document.getElementById('tourPopover');
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (!target) {
      spot.style.width = '0px';
      spot.style.height = '0px';
      pop.style.left = `${Math.max(12, (vw - pop.offsetWidth) / 2)}px`;
      pop.style.top = `${Math.max(12, (vh - pop.offsetHeight) / 2)}px`;
      return;
    }

    const r = target.getBoundingClientRect();
    const sTop = Math.max(4, r.top - pad);
    const sLeft = Math.max(4, r.left - pad);
    const sWidth = Math.min(vw - 8, r.width + pad * 2);
    const sHeight = Math.min(vh - 8, r.height + pad * 2);

    spot.style.top = `${sTop}px`;
    spot.style.left = `${sLeft}px`;
    spot.style.width = `${sWidth}px`;
    spot.style.height = `${sHeight}px`;

    // Position popover cleanly below target if space allows, else above, clamped to viewport & mobile bottom nav
    const popW = pop.offsetWidth || 380;
    const popH = pop.offsetHeight || 190;
    const gap = 14;
    const bottomSafe = vw <= 768 ? 82 : 12;

    let top = sTop + sHeight + gap;
    if (top + popH > vh - bottomSafe) {
      const aboveTop = sTop - popH - gap;
      top = aboveTop >= 12 ? aboveTop : Math.max(12, vh - popH - bottomSafe);
    }

    let left = sLeft + (sWidth - popW) / 2;
    left = Math.max(12, Math.min(vw - popW - 12, left));

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  function maybeAutoStartTour() {
    try {
      if (!localStorage.getItem(STORAGE_TOUR_KEY)) {
        setTimeout(() => startTour(0), 320);
      }
    } catch {}
  }

  init();
  recalculate();
  maybeAutoStartTour();
})();
