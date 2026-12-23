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
  const STORAGE_SETTINGS_KEY = 'umaspark_settings_v1';
  const STORAGE_TOUR_KEY = 'umaspark_tour_done_v1';
  const QUICK_LINEAGE_CHARAS = ['愛麗速子', '成田路', '富士奇石', '小栗帽', '北部玄駒', '萊茵實力'];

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
    objectiveMode: 'expected', // 'expected' (v2 probabilistic) | 'coverage' (exact B&B)
    pinnedSkills: [],
    activeTab: 'decks',        // decks | box | doctor | explorer
    activeDeckRank: '0',       // '0' | '1' | '2' | '3' | 'dual'
    boxTypeFilter: 'ALL',
    boxRarityFilter: 'SSR',
    explorerMode: 'skills',    // skills | cards
    selectedSkillName: null,
    dualLeft: '愛麗速子',
    dualRight: '小栗帽',
    doctorSlotIds: ['30257', '30134', '30032', '30242', '30233', '30082'],
    pickerSlotIdx: -1,
  };

  let ownedCardIds = new Set(loadStoredBox());
  let missingCardIds = new Set(loadStoredMissing());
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
  function loadStoredSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (typeof s.useBox === 'boolean' && ownedCardIds.size > 0) state.useBox = s.useBox;
      if (typeof s.allowBorrow === 'boolean') state.allowBorrow = s.allowBorrow;
      if (typeof s.allowSR === 'boolean') state.allowSR = s.allowSR;
      if (s.objectiveMode === 'expected' || s.objectiveMode === 'coverage') state.objectiveMode = s.objectiveMode;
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
  // Core Pure-Formula Recalculation (with smart on-demand Doctor & Dual)
  // =========================================================================
  function getOptOptions() {
    return {
      friendCardId: state.friendCardId || null,
      excludeCharaNames: state.excludeCharaNames,
      excludeCardIds: Array.from(missingCardIds),
      useBox: state.useBox,
      ownedCardIds: Array.from(ownedCardIds),
      allowBorrow: state.allowBorrow,
      allowSR: state.allowSR,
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
    };
    const skillEval = E.evaluateAllSkills(db, state.track, config);
    const cardEvals = E.evaluateAllCards(db, skillEval, config);
    const optOptions = getOptOptions();

    const singleRes = E.findBestDecks(cardEvals, skillEval, optOptions);
    const dualRes = state.activeDeckRank === 'dual'
      ? E.findComplementaryDecks(cardEvals, skillEval, {
          ...optOptions,
          leftExclude: state.dualLeft,
          rightExclude: state.dualRight,
        })
      : null;
    const doctorRes = state.activeTab === 'doctor'
      ? E.diagnoseDeck(state.doctorSlotIds, cardEvals, skillEval, optOptions)
      : null;
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

    if (!state.selectedSkillName || !skillEval.scoreMap.has(state.selectedSkillName)) {
      state.selectedSkillName = skillEval.scoredList[0] ? skillEval.scoredList[0].name : null;
    }

    latestCalc = { skillEval, cardEvals, singleRes, dualRes, doctorRes, elapsedMs };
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

  function ensureDualCalc() {
    if (!latestCalc) return;
    if (!latestCalc.dualRes) {
      const t0 = performance.now();
      latestCalc.dualRes = E.findComplementaryDecks(latestCalc.cardEvals, latestCalc.skillEval, {
        ...getOptOptions(),
        leftExclude: state.dualLeft,
        rightExclude: state.dualRight,
      });
      latestCalc.elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    }
  }

  // =========================================================================
  // Init & Event Wiring
  // =========================================================================
  function init() {
    loadStoredSettings();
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
        ['trackModal', 'condModal', 'cardDetailModal', 'pickerModal', 'csvModal'].forEach(closeModal);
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

    // Deck Rank Switcher (#1 / #2 / #3 / #4 / Dual) — cached switch when not dual!
    document.querySelectorAll('#deckRankSwitcher .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeDeckRank = btn.dataset.rank;
        document.querySelectorAll('#deckRankSwitcher .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('dualControls').classList.toggle('hidden', state.activeDeckRank !== 'dual');
        if (state.activeDeckRank === 'dual') ensureDualCalc();
        renderAll();
      });
    });

    // Algorithm Mode Switcher (v2 Expected White Sparks vs Exact Full-Pool B&B)
    document.querySelectorAll('#algoModeSwitcher .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.objectiveMode = btn.dataset.algo;
        saveStoredSettings();
        syncQuickControls();
        recalculate();
      });
    });

    document.getElementById('dualLeftSelect').addEventListener('change', (ev) => {
      state.dualLeft = ev.target.value;
      if (latestCalc) latestCalc.dualRes = null;
      ensureDualCalc();
      renderAll();
    });
    document.getElementById('dualRightSelect').addEventListener('change', (ev) => {
      state.dualRight = ev.target.value;
      if (latestCalc) latestCalc.dualRes = null;
      ensureDualCalc();
      renderAll();
    });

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
      }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `umaspark_box_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已下載卡庫與無此卡備份 JSON');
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
    initTour();
  }

  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }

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
    document.getElementById('dualLeftSelect').innerHTML = `<option value="">不排除任何角色</option>` + opts;
    document.getElementById('dualRightSelect').innerHTML = `<option value="">不排除任何角色</option>` + opts;
    document.getElementById('dualLeftSelect').value = state.dualLeft;
    document.getElementById('dualRightSelect').value = state.dualRight;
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
    renderActiveTab();
  }

  // =========================================================================
  // Master Renderers
  // =========================================================================
  function renderAll() {
    if (!latestCalc) return;
    document.getElementById('dataMetaBadge').textContent = `0 Token · 台服 ${db.latestTwDate}`;
    document.getElementById('tabBoxCount').textContent = String(ownedCardIds.size);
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
    const condParts = [
      fCard ? `友人：${fCard.name}` : '無綁定友人',
      state.excludeCharaNames.length ? `排除：${state.excludeCharaNames.join('/')}` : null,
      state.innateSkills.length ? `自帶降權(${state.innateSkills.length})` : null,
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

    document.getElementById('calcMetaText').textContent =
      `${state.objectiveMode === 'expected' ? 'v2 機率期望' : 'Exact B&B 全域最優'} · 有效白技 ${latestCalc.skillEval.scoredList.length} 項 · 避坑 ${latestCalc.skillEval.trapList.length} 項 · ${latestCalc.elapsedMs} ms`;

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
    const extraEvt = ce.goodEvents.find(e => !e.alreadyHint);
    const typeIcon = TYPE_ICON_URL[c.type] || '';

    return `
      <div class="art-card ${isBorrowed ? 'is-borrowed' : ''} ${isOwned && !isBorrowed ? 'is-owned-glow' : ''}" data-inspect-id="${esc(c.id)}">
        <div class="art-frame">
          <img class="art-img" referrerpolicy="no-referrer" loading="lazy" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
          <div class="art-top-left">
            <span class="rarity-chip rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
            ${isBorrowed ? `<span class="ribbon-borrow">好友租借</span>` : (isOwned ? `<span class="ribbon-owned">✓ 已擁有</span>` : '')}
          </div>
          ${typeIcon ? `<div class="art-type-icon" title="${esc(c.type)}"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
          <div class="art-scrim">
            <div class="art-name">${esc(c.name)}</div>
            <div class="art-title">${esc(c.title)}</div>
          </div>
        </div>
        <div class="art-skills-bar">
          ${topHints.map(h => `<div class="art-sk-line ${h.tier === 'T0' ? 't0' : ''}"><span>${esc(h.name)}</span></div>`).join('')}
          ${extraEvt ? `<div class="art-sk-line evt"><span>事：${esc(extraEvt.white)}${extraEvt.isGold ? ' ★' : ''}</span></div>` : ''}
          ${!topHints.length && !extraEvt ? `<div class="art-sk-line text-muted"><span>${isFriend ? '劇本強化／事件' : '點卡看詳情'}</span></div>` : ''}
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
  // TAB 1: Hero 6-Card Deck Showcase
  // =========================================================================
  function renderSingleDeckStage(deck, heading, coreTotal) {
    const idsStr = deck.cards.map(x => x.card.id).join(',');
    const isExp = state.objectiveMode === 'expected' && deck.expectedValue !== null;
    const metricBadges = isExp
      ? `<span class="badge badge-emerald tabular" title="考量靈感機率、提示池稀釋、SP預算與金技2×白因子率的綜合期望值">期望值 ${deck.expectedValue.toFixed(1)} · 預計 ${deck.expectedSparks.toFixed(1)} 顆白因子</span>
         <span class="badge badge-cyan tabular">核心覆蓋 ${deck.hitCores.length} / ${coreTotal}（期望 ${deck.expectedCoreSparks.toFixed(2)} 顆）</span>
         <span class="badge badge-muted tabular" title="預估白技SP花費／預算，以及總涵蓋有效白技數">SP ${deck.spSpent}/${deck.spBudget} · ${deck.coveredSkillCount} 技</span>`
      : `<span class="badge badge-emerald tabular">核心覆蓋 ${deck.hitCores.length} / ${coreTotal}</span>
         <span class="badge badge-cyan tabular">${deck.certified ? 'Exact 全域最優 · ' : ''}評分 ${deck.total}</span>
         <span class="badge badge-muted tabular">共 ${deck.coveredSkillCount} 種有效白技${deck.expectedValue != null ? ` · 期望 ${deck.expectedValue.toFixed(1)}` : ''}</span>`;

    return `
      <div class="deck-stage" style="margin-bottom:16px;">
        <div class="deck-stage-head">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:16px;">${esc(heading)}</strong>
            ${metricBadges}
          </div>
          <button type="button" class="btn btn-xs btn-ghost send-doctor-btn" data-ids="${esc(idsStr)}">帶入配卡體檢</button>
        </div>

        <div class="deck-cards-row">
          ${deck.cards.map(ce => renderArtCardHtml(ce, { borrowedIds: deck.borrowedIds, allowMarkMissing: true })).join('')}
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
                return `<span class="cov-pill cov-hit">${esc(sk.name)}${multStr}${goldStr}</span>`;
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

  function renderDecksStage() {
    const container = document.getElementById('decksStageContainer');
    const { skillEval, singleRes, dualRes } = latestCalc;
    const coreTotal = skillEval.coreTargets.length;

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
      html += renderSingleDeckStage(deck, actualIdx === 0 ? '最佳推薦配卡 #1（點擊任意卡面看完整技能）' : `多樣化備選配卡 #${actualIdx + 1}（與前案至少更換 2 張）`, coreTotal);
      container.innerHTML = html;
    } else {
      if (!dualRes || !dualRes.deckA) {
        container.innerHTML = `<div class="deck-stage" style="text-align:center; padding:48px; color:var(--text-2);">${esc((dualRes && dualRes.warning) || '可用卡片不足，無法產生雙套互補配卡。')}</div>`;
        return;
      }
      const overlapList = dualRes.overlapCores || [];
      const onlyAList = dualRes.onlyACores || [];
      const onlyBList = dualRes.onlyBCores || [];
      const missList = dualRes.unionMissCores || [];
      let html = '';
      if (dualRes.warning) {
        html += `<div style="margin-bottom:12px; padding:10px 14px; border-radius:10px; background:var(--amber-soft); color:#fcd34d; font-size:12.5px;">${esc(dualRes.warning)}</div>`;
      }
      html += `
        <div class="insight-box" style="margin-bottom:16px; background:var(--bg-surface);">
          <div class="insight-title">
            <span style="font-size:14px;">左右家系交替互補合體總覽</span>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${dualRes.unionExpectedValue ? `<span class="badge badge-emerald tabular">聯集期望值 ${dualRes.unionExpectedValue.toFixed(1)}（核心期望 ${dualRes.unionCoreExpected.toFixed(2)} 顆）</span>` : ''}
              <span class="badge badge-cyan tabular">聯集核心 ${dualRes.unionCoreHitCount} / ${dualRes.totalCoreCount}</span>
              <span class="badge badge-muted tabular">共 ${dualRes.unionCoveredCount} 種有效白技</span>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px; font-size:12.5px;">
            <div><strong class="text-amber">雙邊疊加(高繼承)：</strong><span style="color:var(--text-1);">${esc(overlapList.map(s => s.name).join('、') || '無')}</span></div>
            <div><strong class="text-emerald">左右各自補強：</strong><span style="color:var(--text-2);">左 A 獨有（${esc(onlyAList.map(s => s.name).join('、') || '無')}）｜ 右 B 獨有（${esc(onlyBList.map(s => s.name).join('、') || '無')}）</span></div>
            ${missList.length ? `<div class="chip-wrap" style="margin-top:2px;"><strong class="text-rose">皆未涵蓋：</strong>${missList.map(s => `<button type="button" class="cov-pill cov-miss pin-trigger-btn" data-pin="${esc(s.name)}">＋ 釘選 ${esc(s.name)}</button>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
      html += renderSingleDeckStage(dualRes.deckA, `左家系 A（避開：${state.dualLeft || '無'}）`, dualRes.totalCoreCount);
      if (dualRes.deckB) {
        html += renderSingleDeckStage(dualRes.deckB, `右家系 B 互補套（避開：${state.dualRight || '無'}）`, dualRes.totalCoreCount);
      }
      container.innerHTML = html;
    }

    bindCardInspectClicks(container);
    container.querySelectorAll('.pin-trigger-btn').forEach(b => b.addEventListener('click', () => togglePinSkill(b.dataset.pin)));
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
      const typeIcon = TYPE_ICON_URL[c.type] || '';
      return `
        <div class="wall-card ${owned ? 'owned' : ''}" data-card-id="${esc(c.id)}" role="checkbox" aria-checked="${owned}" tabindex="0" title="${esc(c.fullName)}｜本場 ${ce.totalScore} 分">
          <div class="wall-art-wrap">
            <img class="wall-art-img" referrerpolicy="no-referrer" loading="lazy" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
            <div class="wall-check" aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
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

    reportEl.innerHTML = `
      <div class="deck-stage">
        <div class="deck-stage-head">
          <strong style="font-size:15px;">體檢診斷與換卡建議</strong>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${isExp ? `<span class="badge badge-emerald tabular">期望值 ${current.expectedValue.toFixed(1)} · ${current.expectedSparks.toFixed(1)} 顆白因子</span>` : ''}
            <span class="badge badge-cyan tabular">核心 ${current.hitCores.length} / ${coreTotal}</span>
            <span class="badge badge-muted tabular">廣度分 ${current.total} · ${current.coveredSkillCount} 種白技</span>
          </div>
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
                    <span class="badge badge-emerald tabular">${isExp ? `+${sw.delta.toFixed(2)} 期望 (${sw.deltaPct > 0 ? '+' : ''}${sw.deltaPct}%)` : `+${sw.delta} 分`}</span>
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

    listEl.innerHTML = list.map(sk => {
      const sel = sk.name === state.selectedSkillName;
      return `
        <button type="button" class="skill-item ${sel ? 'selected' : ''}" data-sk="${esc(sk.name)}">
          <div style="display:flex; align-items:center; gap:9px; min-width:0;">
            <span class="tier-tag tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '自帶' : sk.tier === 'TRAP' ? '避坑' : sk.tier}</span>
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(sk.name)}</div>
              <div style="font-size:11px; color:var(--text-3);">${esc(sk.category)} · ${sk.sp} SP</div>
            </div>
          </div>
          <strong class="tabular" style="font-size:13.5px; color:${sk.tier === 'T0' ? '#34d399' : 'var(--text-2)'};">${sk.score.toFixed(1)}</strong>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.skill-item').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedSkillName = btn.dataset.sk;
        renderSkillExplorer();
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
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="tier-tag tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '本體自帶' : sk.tier === 'TRAP' ? '賽道陷阱' : sk.tier}</span>
            <strong style="font-size:18px;">${esc(sk.name)}</strong>
            <span class="badge badge-muted tabular">${sk.score.toFixed(1)} 分 · ${sk.sp} SP</span>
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

    document.getElementById('detailCardTitle').textContent = `${c.name} [${c.title}]`;
    const body = document.getElementById('cardDetailBody');
    body.innerHTML = `
      <div class="card-detail-layout">
        <div>
          <div class="art-frame" style="border-radius:12px; border:1px solid var(--border-strong);">
            <img class="art-img" referrerpolicy="no-referrer" src="${cardArtUrl(c.id)}" alt="${esc(c.fullName)}" onerror="this.onerror=null;this.src='${cardThumbUrl(c.id)}';" />
            <div class="art-top-left"><span class="rarity-chip rarity-${esc(c.rarity)}">${esc(c.rarity)}</span></div>
            ${typeIcon ? `<div class="art-type-icon"><img referrerpolicy="no-referrer" src="${typeIcon}" alt="${esc(c.type)}" /></div>` : ''}
          </div>
          <button id="detailToggleBoxBtn" type="button" class="btn ${owned ? 'btn-secondary' : 'btn-primary'}" style="width:100%; margin-top:10px;">
            ${owned ? '✓ 已在我的卡庫（點擊移出）' : '＋ 加入我的卡庫'}
          </button>
          <button id="detailToggleMissingBtn" type="button" class="btn ${isMissing ? 'btn-secondary' : 'btn-danger-ghost'} btn-sm" style="width:100%; margin-top:6px;">
            ${isMissing ? '復原此卡回推薦池' : '✕ 我無此卡（換一張並記錄）'}
          </button>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-emerald tabular">本場公式評分 ${ce.totalScore}</span>
            <span class="badge badge-muted tabular">提示命中 ${ce.hitCount}/${ce.poolSize} (${Math.round(ce.hitRatio * 100)}%)</span>
            <span class="badge badge-muted tabular">靈感 Lv+${c.stats.hintLv} / 率+${c.stats.hintRate}%</span>
            <span class="badge badge-muted tabular">賽+${c.stats.raceBonus}% / SP+${c.stats.skillPtBonus}</span>
          </div>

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

  function copyStreamSummary() {
    if (!latestCalc) return;
    const { skillEval, singleRes, dualRes } = latestCalc;
    const t = state.track;
    const trackName = (E.TRACKS.find(x => x.id === t.trackId) || {}).name || '';
    const gName = t.groundType === 1 ? '草地' : '沙地';
    const rName = t.rotation === 1 ? '順時針' : '逆時針';
    const sName = { 1: '春', 2: '夏', 3: '秋', 4: '冬' }[t.season];
    const wName = { 1: '晴', 2: '陰', 3: '雨', 4: '雪' }[t.weather];
    const cName = { 1: '良', 2: '稍重', 3: '重', 4: '不良' }[t.groundCond];
    const styleName = { 1: '領頭', 2: '前列', 3: '居中', 4: '後追' }[state.style];
    const modeLabel = state.objectiveMode === 'expected' ? 'v2 白因子期望值模型' : 'v2 全卡池 Exact B&B 精確覆蓋';

    const t0List = skillEval.coreTargets.slice(0, 12).map(s => `${s.name}(${s.score})`).join('、');
    const trapStr = skillEval.trapList.slice(0, 5).map(s => s.name).join('、');
    const fmt = (d) => d.cards.map(ce => `${ce.card.type.slice(0, 1)}${ce.card.name}[${ce.card.title.slice(0, 4)}]${d.borrowedIds.includes(ce.card.id) ? '(租借)' : ''}`).join(' + ');

    const lines = [
      `【${trackName} ${gName}${t.distance}m ${rName}/${sName}/${wName}/${cName}｜${styleName} 種馬配卡速覽】`,
      `※ 算法：${modeLabel}｜${state.useBox ? `我的卡庫（${ownedCardIds.size}張）${state.allowBorrow ? '＋1租借格' : ''}` : `台服全卡池（至 ${db.latestTwDate}）`}`,
      ``,
      `■ 核心白因子：${t0List}`,
      trapStr ? `■ 本場避坑技：${trapStr}` : '',
      ``,
    ];

    if (state.activeDeckRank === 'dual' && dualRes && dualRes.deckA && dualRes.deckB) {
      lines.push(`■ 族譜雙家系互補（聯集核心 ${dualRes.unionCoreHitCount}/${dualRes.totalCoreCount}｜聯集期望 ${dualRes.unionExpectedValue.toFixed(1)}）：`);
      lines.push(`  左 A（避${state.dualLeft || '無'}）：${fmt(dualRes.deckA)}`);
      lines.push(`  右 B（避${state.dualRight || '無'}）：${fmt(dualRes.deckB)}`);
    } else {
      const top1 = singleRes.decks[0];
      const top2 = singleRes.decks[1];
      if (top1) lines.push(`■ 最佳配卡 #1（核心 ${top1.hitCores.length}/${skillEval.coreTargets.length}${top1.expectedValue != null ? `｜期望 ${top1.expectedValue.toFixed(1)}` : ''}）：\n  ${fmt(top1)}`);
      if (top2) lines.push(`■ 多樣備選 #2（核心 ${top2.hitCores.length}/${skillEval.coreTargets.length}${top2.expectedValue != null ? `｜期望 ${top2.expectedValue.toFixed(1)}` : ''}）：\n  ${fmt(top2)}`);
    }

    navigator.clipboard.writeText(lines.filter(Boolean).join('\n')).then(
      () => showToast('已複製速覽文字到剪貼簿！'),
      () => showToast('複製失敗，請確認剪貼簿權限')
    );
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

    // Position popover cleanly below target if space allows, else above, clamped to viewport
    const popW = pop.offsetWidth || 380;
    const popH = pop.offsetHeight || 190;
    const gap = 14;

    let top = sTop + sHeight + gap;
    if (top + popH > vh - 12) {
      const aboveTop = sTop - popH - gap;
      top = aboveTop >= 12 ? aboveTop : Math.max(12, vh - popH - 12);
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
