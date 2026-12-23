/**
 * UmaSpark Pure-Formula Optimizer — UI Controller
 */
(function () {
  'use strict';

  const E = window.UmaFormulaEngine;
  const STORAGE_BOX_KEY = 'umaspark_owned_cards_v1';
  const STORAGE_SETTINGS_KEY = 'umaspark_settings_v1';

  // Quick lineage characters for Kyoto 2000m (Chrono Genesis breeding tree)
  const QUICK_LINEAGE_CHARAS = ['愛麗速子', '成田路', '富士奇石', '小栗帽', '北部玄駒', '萊茵實力'];

  // App State
  let db = E.buildDatabase(window.UMA_RAW_DATA);
  let state = {
    presetKey: 'kyoto_2000_shuka',
    track: { ...E.COURSE_PRESETS[0] },
    style: 2,
    staminaMode: 'abundant',
    friendCardId: '30257', // 塔可拜茵 [本能有在咆哮嗎！？]
    excludeCharaNames: [],
    innatePresetKey: 'chrono_genesis',
    innateSkills: ['跨越憧憬', '飛躍的預感', '咬住不放', '光明'],
    useBox: false,
    allowBorrow: true,
    allowSR: true,
    pinnedSkills: [],
    activeTab: 'decks',
    deckViewMode: 'single', // 'single' | 'dual'
    dualLeft: '愛麗速子',
    dualRight: '小栗帽',
    doctorSlotIds: ['30257', '30134', '30032', '30242', '30233', '30082'],
    pickerSlotIdx: -1,
    expandedSkillId: null,
  };

  let ownedCardIds = new Set(loadStoredBox());
  let latestCalc = null;
  let pendingSkillsCsv = null;
  let pendingCardsCsv = null;

  // =========================================================================
  // Persistence Helpers
  // =========================================================================
  function loadStoredBox() {
    try {
      const raw = localStorage.getItem(STORAGE_BOX_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(id => typeof id === 'string') : [];
    } catch { return []; }
  }

  function saveStoredBox() {
    try {
      localStorage.setItem(STORAGE_BOX_KEY, JSON.stringify(Array.from(ownedCardIds)));
    } catch { /* ignore storage errors */ }
  }

  function loadStoredSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (typeof saved.useBox === 'boolean' && ownedCardIds.size > 0) state.useBox = saved.useBox;
      if (typeof saved.allowBorrow === 'boolean') state.allowBorrow = saved.allowBorrow;
      if (typeof saved.allowSR === 'boolean') state.allowSR = saved.allowSR;
      if (saved.friendCardId !== undefined) state.friendCardId = saved.friendCardId;
    } catch { /* ignore */ }
  }

  function saveStoredSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify({
        useBox: state.useBox,
        allowBorrow: state.allowBorrow,
        allowSR: state.allowSR,
        friendCardId: state.friendCardId,
      }));
    } catch { /* ignore */ }
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Core Recalculation (Pure Formula)
  // =========================================================================
  function recalculate() {
    const t0 = performance.now();
    const config = {
      style: state.style,
      staminaMode: state.staminaMode,
      innateSkills: state.innateSkills,
    };

    const skillEval = E.evaluateAllSkills(db, state.track, config);
    const cardEvals = E.evaluateAllCards(db, skillEval, config);

    const optOptions = {
      friendCardId: state.friendCardId || null,
      excludeCharaNames: state.excludeCharaNames,
      useBox: state.useBox,
      ownedCardIds: Array.from(ownedCardIds),
      allowBorrow: state.allowBorrow,
      allowSR: state.allowSR,
      pinnedSkills: state.pinnedSkills,
      topN: 5,
    };

    const singleRes = E.findBestDecks(cardEvals, skillEval, optOptions);
    const dualRes = state.deckViewMode === 'dual'
      ? E.findComplementaryDecks(cardEvals, skillEval, {
          ...optOptions,
          leftExclude: state.dualLeft,
          rightExclude: state.dualRight,
        })
      : null;

    const doctorRes = E.diagnoseDeck(state.doctorSlotIds, cardEvals, skillEval, optOptions);
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

    latestCalc = { skillEval, cardEvals, singleRes, dualRes, doctorRes, elapsedMs };
    renderAll();
  }

  // =========================================================================
  // UI Initialization & Control Binding
  // =========================================================================
  function initControls() {
    loadStoredSettings();

    // Presets
    const presetSel = document.getElementById('presetSelect');
    presetSel.innerHTML = E.COURSE_PRESETS.map(p =>
      `<option value="${esc(p.key)}">${esc(p.label)}</option>`
    ).join('');
    presetSel.value = state.presetKey;

    // Tracks
    const trackSel = document.getElementById('trackSelect');
    trackSel.innerHTML = E.TRACKS.map(t =>
      `<option value="${t.id}">${esc(t.name)}</option>`
    ).join('');

    // Friend / Group cards
    populateFriendDropdown();

    // Exclude charas dropdown & Dual dropdowns
    populateCharaDropdowns();

    // Innate Presets
    const innateSel = document.getElementById('innatePresetSelect');
    innateSel.innerHTML = E.ACE_INNATE_PRESETS.map(p =>
      `<option value="${esc(p.key)}">${esc(p.label)}</option>`
    ).join('');
    innateSel.value = state.innatePresetKey;

    syncTrackInputsFromState();
    syncToggleInputsFromState();
    renderExcludeChips();
    renderInnateChips();

    // Bind events
    presetSel.addEventListener('change', () => {
      const p = E.COURSE_PRESETS.find(x => x.key === presetSel.value);
      if (!p) return;
      state.presetKey = p.key;
      state.track = { ...p };
      state.style = p.defaultStyle;
      state.staminaMode = p.defaultStaminaMode;
      syncTrackInputsFromState();
      syncStyleStaminaButtons();
      recalculate();
    });

    const trackFieldIds = [
      ['trackSelect', 'trackId', Number],
      ['distanceInput', 'distance', Number],
      ['groundSelect', 'groundType', Number],
      ['rotationSelect', 'rotation', Number],
      ['seasonSelect', 'season', Number],
      ['weatherSelect', 'weather', Number],
      ['condSelect', 'groundCond', Number],
      ['lateZoneSelect', 'lateStartZone', String],
      ['lateDelayInput', 'lateToFinalCorner', Number],
      ['downhillSelect', 'downhillZone', String],
      ['uphillSelect', 'uphillZone', String],
    ];
    for (const [id, key, cast] of trackFieldIds) {
      document.getElementById(id).addEventListener('change', (ev) => {
        state.track[key] = cast(ev.target.value);
        if (key === 'distance' || key === 'lateToFinalCorner') {
          const lateStart = Math.round(state.track.distance * 2 / 3);
          state.track.finalCornerRemain = Math.max(0, state.track.distance - (lateStart + (state.track.lateToFinalCorner || 0)));
        }
        updateCourseDistTag();
        recalculate();
      });
    }

    document.querySelectorAll('#styleGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.style = Number(btn.dataset.style);
        syncStyleStaminaButtons();
        recalculate();
      });
    });

    document.querySelectorAll('#staminaGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.staminaMode = btn.dataset.stam;
        syncStyleStaminaButtons();
        recalculate();
      });
    });

    document.getElementById('friendSelect').addEventListener('change', (ev) => {
      state.friendCardId = ev.target.value;
      saveStoredSettings();
      recalculate();
    });

    document.getElementById('extraExcludeSelect').addEventListener('change', (ev) => {
      const name = ev.target.value;
      if (name && !state.excludeCharaNames.includes(name)) {
        state.excludeCharaNames.push(name);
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

    document.getElementById('useBoxToggle').addEventListener('change', (ev) => {
      if (ev.target.checked && ownedCardIds.size === 0) {
        showToast('請先在「我的支援卡庫」勾選擁有的卡片！');
        switchTab('box');
      }
      state.useBox = ev.target.checked;
      saveStoredSettings();
      recalculate();
    });

    document.getElementById('allowBorrowToggle').addEventListener('change', (ev) => {
      state.allowBorrow = ev.target.checked;
      saveStoredSettings();
      recalculate();
    });

    document.getElementById('allowSrToggle').addEventListener('change', (ev) => {
      state.allowSR = ev.target.checked;
      saveStoredSettings();
      recalculate();
    });

    document.getElementById('clearPinsBtn').addEventListener('click', () => {
      state.pinnedSkills = [];
      recalculate();
    });

    // Header actions
    document.getElementById('headerBoxBtn').addEventListener('click', () => switchTab('box'));
    document.getElementById('copySummaryBtn').addEventListener('click', copyStreamSummary);

    // Main Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Deck sub-mode
    document.getElementById('modeSingleBtn').addEventListener('click', () => {
      state.deckViewMode = 'single';
      document.getElementById('modeSingleBtn').classList.add('active');
      document.getElementById('modeDualBtn').classList.remove('active');
      document.getElementById('dualControls').classList.add('hidden');
      recalculate();
    });
    document.getElementById('modeDualBtn').addEventListener('click', () => {
      state.deckViewMode = 'dual';
      document.getElementById('modeDualBtn').classList.add('active');
      document.getElementById('modeSingleBtn').classList.remove('active');
      document.getElementById('dualControls').classList.remove('hidden');
      recalculate();
    });

    document.getElementById('dualLeftSelect').addEventListener('change', (ev) => {
      state.dualLeft = ev.target.value;
      recalculate();
    });
    document.getElementById('dualRightSelect').addEventListener('change', (ev) => {
      state.dualRight = ev.target.value;
      recalculate();
    });

    // Box Tab Events
    const boxReRender = () => renderBoxTab();
    ['boxSearchInput', 'boxRaritySelect', 'boxTypeSelect', 'boxSortSelect', 'boxOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', boxReRender);
    });

    document.getElementById('boxApplyAndGoBtn').addEventListener('click', () => {
      if (ownedCardIds.size === 0) {
        showToast('請至少勾選幾張擁有的支援卡！');
        return;
      }
      state.useBox = true;
      document.getElementById('useBoxToggle').checked = true;
      saveStoredSettings();
      switchTab('decks');
      recalculate();
      showToast(`已套用我的卡庫（${ownedCardIds.size}張）重新計算！`);
    });

    document.getElementById('boxSelectVisibleBtn').addEventListener('click', () => {
      const list = getFilteredBoxCards();
      for (const ce of list) ownedCardIds.add(ce.card.id);
      saveStoredBox();
      recalculate();
      showToast(`已勾選目前畫面 ${list.length} 張卡`);
    });

    document.getElementById('boxDeselectVisibleBtn').addEventListener('click', () => {
      const list = getFilteredBoxCards();
      for (const ce of list) ownedCardIds.delete(ce.card.id);
      saveStoredBox();
      recalculate();
      showToast(`已取消目前畫面 ${list.length} 張卡`);
    });

    document.getElementById('boxSelectAllSrBtn').addEventListener('click', () => {
      let n = 0;
      for (const c of db.cards) {
        if (c.rarity === 'SR') { ownedCardIds.add(c.id); n++; }
      }
      saveStoredBox();
      recalculate();
      showToast(`已全選所有 SR 支援卡（${n}張）`);
    });

    document.getElementById('boxClearAllBtn').addEventListener('click', () => {
      if (ownedCardIds.size === 0) return;
      if (!confirm('確定要清空全部已勾選的支援卡庫嗎？')) return;
      ownedCardIds.clear();
      state.useBox = false;
      document.getElementById('useBoxToggle').checked = false;
      saveStoredBox();
      saveStoredSettings();
      recalculate();
      showToast('已清空支援卡庫');
    });

    document.getElementById('boxExportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({
        exportedAt: new Date().toISOString(),
        ownedCardIds: Array.from(ownedCardIds),
      }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `umaspark_box_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已下載支援卡庫 JSON 備份');
    });

    document.getElementById('boxImportBtn').addEventListener('click', () => {
      document.getElementById('boxImportInput').click();
    });
    document.getElementById('boxImportInput').addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          const ids = Array.isArray(obj) ? obj : (obj.ownedCardIds || []);
          ownedCardIds = new Set(ids.filter(id => db.cardById.has(id)));
          saveStoredBox();
          recalculate();
          showToast(`成功匯入 ${ownedCardIds.size} 張支援卡！`);
        } catch {
          showToast('JSON 檔案格式錯誤');
        }
      };
      reader.readAsText(file);
      ev.target.value = '';
    });

    // Doctor Tab Events
    document.getElementById('loadImg4Btn').addEventListener('click', () => {
      state.doctorSlotIds = ['30257', '30134', '30032', '30242', '30233', '30082'];
      recalculate();
      showToast('已載入圖 4 愛麗速子範例卡組');
    });
    document.getElementById('loadBestToDoctorBtn').addEventListener('click', () => {
      if (latestCalc && latestCalc.singleRes.decks[0]) {
        state.doctorSlotIds = latestCalc.singleRes.decks[0].cards.map(x => x.card.id);
        recalculate();
        showToast('已帶入第 1 推薦配卡');
      }
    });
    document.getElementById('clearDoctorBtn').addEventListener('click', () => {
      state.doctorSlotIds = ['', '', '', '', '', ''];
      recalculate();
    });

    // Skills & Cards Table Filters
    ['skillSearchInput', 'skillTierSelect', 'skillCatSelect'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderSkillsTab);
    });
    ['cardSearchInput', 'cardRaritySelect', 'cardTypeSelect', 'cardOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderCardsTab);
    });

    // Picker Modal
    document.getElementById('closePickerBtn').addEventListener('click', closePicker);
    document.getElementById('pickerModal').addEventListener('click', (ev) => {
      if (ev.target.id === 'pickerModal') closePicker();
    });
    ['pickerSearchInput', 'pickerTypeSelect', 'pickerOwnedOnly'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderPickerList);
    });

    // CSV Modal
    initCsvModal();
  }

  function populateFriendDropdown() {
    const sel = document.getElementById('friendSelect');
    const friends = db.cards
      .filter(c => (c.type === '友人' || c.type === '團隊') && c.rarity === 'SSR')
      .sort((a, b) => (b.twDate || '').localeCompare(a.twDate || ''));

    sel.innerHTML = `<option value="">不綁定（純 6 張自由選卡）</option>` +
      friends.map(c => `<option value="${esc(c.id)}">[${esc(c.type)}] ${esc(c.name)} [${esc(c.title)}] (${esc(c.twDate.slice(0, 7))})</option>`).join('');

    if (friends.some(c => c.id === state.friendCardId)) {
      sel.value = state.friendCardId;
    } else {
      sel.value = '';
    }
  }

  function populateCharaDropdowns() {
    const extraSel = document.getElementById('extraExcludeSelect');
    const leftSel = document.getElementById('dualLeftSelect');
    const rightSel = document.getElementById('dualRightSelect');
    const opts = db.allCharacterNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    extraSel.innerHTML = `<option value="">＋ 加入其他培育角色排除...</option>` + opts;
    leftSel.innerHTML = `<option value="">不排除任何角色</option>` + opts;
    rightSel.innerHTML = `<option value="">不排除任何角色</option>` + opts;
    leftSel.value = state.dualLeft;
    rightSel.value = state.dualRight;
  }

  function syncTrackInputsFromState() {
    const t = state.track;
    document.getElementById('trackSelect').value = String(t.trackId);
    document.getElementById('distanceInput').value = String(t.distance);
    document.getElementById('groundSelect').value = String(t.groundType);
    document.getElementById('rotationSelect').value = String(t.rotation);
    document.getElementById('seasonSelect').value = String(t.season);
    document.getElementById('weatherSelect').value = String(t.weather);
    document.getElementById('condSelect').value = String(t.groundCond);
    document.getElementById('lateZoneSelect').value = t.lateStartZone;
    document.getElementById('lateDelayInput').value = String(t.lateToFinalCorner || 0);
    document.getElementById('downhillSelect').value = t.downhillZone;
    document.getElementById('uphillSelect').value = t.uphillZone;
    document.getElementById('presetNote').textContent = t.note || '自訂賽道條件';
    updateCourseDistTag();
  }

  function updateCourseDistTag() {
    const dt = E.getDistanceType(state.track.distance);
    const dtName = { 1: '短距離', 2: '一哩', 3: '中距離', 4: '長距離' }[dt];
    const basis = state.track.distance % 400 === 0 ? '主要距離' : '非主要距離';
    document.getElementById('courseDistTag').textContent = `${dtName}・${basis}`;
  }

  function syncStyleStaminaButtons() {
    document.querySelectorAll('#styleGroup .seg-btn').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.style) === state.style);
    });
    document.querySelectorAll('#staminaGroup .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.stam === state.staminaMode);
    });
  }

  function syncToggleInputsFromState() {
    document.getElementById('useBoxToggle').checked = state.useBox;
    document.getElementById('allowBorrowToggle').checked = state.allowBorrow;
    document.getElementById('allowSrToggle').checked = state.allowSR;
  }

  function renderExcludeChips() {
    const wrap = document.getElementById('quickCharaChips');
    const allShow = Array.from(new Set([...QUICK_LINEAGE_CHARAS, ...state.excludeCharaNames]));
    wrap.innerHTML = allShow.map(name => {
      const active = state.excludeCharaNames.includes(name);
      return `<button type="button" class="chip chip-btn ${active ? 'active' : ''}" data-excl="${esc(name)}">${active ? '✕ ' : ''}${esc(name)}</button>`;
    }).join('');
    wrap.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        const n = b.dataset.excl;
        if (state.excludeCharaNames.includes(n)) {
          state.excludeCharaNames = state.excludeCharaNames.filter(x => x !== n);
        } else {
          state.excludeCharaNames.push(n);
        }
        renderExcludeChips();
        recalculate();
      });
    });
  }

  function renderInnateChips() {
    const wrap = document.getElementById('innateChips');
    if (!state.innateSkills.length) {
      wrap.innerHTML = `<span style="font-size:11.5px; color:var(--text-muted);">未設定（全部白技皆以正常權重計分）</span>`;
      return;
    }
    wrap.innerHTML = state.innateSkills.map(sk =>
      `<button type="button" class="chip chip-btn active" data-innate="${esc(sk)}">✕ ${esc(sk)}</button>`
    ).join('');
    wrap.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        state.innateSkills = state.innateSkills.filter(x => x !== b.dataset.innate);
        renderInnateChips();
        recalculate();
      });
    });
  }

  function renderPinnedChips() {
    const sec = document.getElementById('pinnedSection');
    const wrap = document.getElementById('pinnedChips');
    if (!state.pinnedSkills.length) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    wrap.innerHTML = state.pinnedSkills.map(sk =>
      `<button type="button" class="chip chip-btn chip-pin" data-unpin="${esc(sk)}">✕ ${esc(sk)}</button>`
    ).join('');
    wrap.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => togglePinSkill(b.dataset.unpin));
    });
  }

  function togglePinSkill(skillName) {
    if (state.pinnedSkills.includes(skillName)) {
      state.pinnedSkills = state.pinnedSkills.filter(x => x !== skillName);
      showToast(`已取消釘選「${skillName}」`);
    } else {
      state.pinnedSkills.push(skillName);
      showToast(`已釘選必拿「${skillName}」，重新最佳化中！`);
    }
    recalculate();
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach(b => {
      const isAct = b.dataset.tab === tabId;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('hidden', p.id !== `tab-${tabId}`);
    });
    renderActiveTab();
  }

  // =========================================================================
  // Master Renderers
  // =========================================================================
  function renderAll() {
    if (!latestCalc) return;
    const { skillEval, singleRes, elapsedMs } = latestCalc;

    // Header & Meta
    document.getElementById('dataMetaBadge').textContent = `${db.cards.length}張卡・台服至 ${db.latestTwDate}`;
    const boxBtn = document.getElementById('headerBoxBtn');
    const boxText = document.getElementById('headerBoxText');
    boxText.textContent = state.useBox
      ? `Box 模式中（${ownedCardIds.size}張）`
      : `我的卡庫（${ownedCardIds.size}張）`;
    boxBtn.classList.toggle('btn-box-active', state.useBox);
    document.getElementById('tabBoxCount').textContent = String(ownedCardIds.size);
    document.getElementById('tabSkillCount').textContent = String(skillEval.scoredList.length);
    document.getElementById('sidebarBoxCount').textContent = ownedCardIds.size > 0
      ? `已勾選 ${ownedCardIds.size} 張支援卡${state.useBox ? '（生效中）' : '（目前未啟用過濾）'}`
      : '尚未勾選卡片（請到「我的支援卡庫」勾選）';

    // KPIs
    document.getElementById('kpiSpeed').textContent = `${elapsedMs} ms`;
    document.getElementById('kpiSkills').textContent = `${skillEval.scoredList.length} 項`;
    document.getElementById('kpiTraps').textContent = `自動偵測賽道陷阱 ${skillEval.trapList.length} 項`;

    const topDeck = singleRes.decks[0];
    if (topDeck) {
      document.getElementById('kpiCoreHit').textContent = `${topDeck.hitCores.length} / ${skillEval.coreTargets.length}`;
      document.getElementById('kpiDeckScore').textContent = `最佳配卡公式評分 ${topDeck.total}`;
    } else {
      document.getElementById('kpiCoreHit').textContent = `0 / ${skillEval.coreTargets.length}`;
      document.getElementById('kpiDeckScore').textContent = '無符合條件的配卡';
    }

    document.getElementById('kpiBoxState').textContent = state.useBox
      ? (state.allowBorrow ? 'Box + 1 租借' : '純自備 Box')
      : '全卡池模式';
    document.getElementById('kpiBoxSub').textContent = `卡庫已存 ${ownedCardIds.size} 張支援卡`;

    renderPinnedChips();
    renderActiveTab();
  }

  function renderActiveTab() {
    if (state.activeTab === 'decks') renderDecksTab();
    else if (state.activeTab === 'box') renderBoxTab();
    else if (state.activeTab === 'doctor') renderDoctorTab();
    else if (state.activeTab === 'skills') renderSkillsTab();
    else if (state.activeTab === 'cards') renderCardsTab();
  }

  // -------------------------------------------------------------------------
  // Tab 1: Decks (Single Top 5 & Dual Complementary)
  // -------------------------------------------------------------------------
  function renderSupportTileHtml(ce, options) {
    const c = ce.card;
    const isFriend = c.type === '友人' || c.type === '團隊';
    const isBorrowed = options && options.borrowedIds && options.borrowedIds.includes(c.id);
    const isOwned = ownedCardIds.has(c.id);

    const topHints = ce.goodHints.slice(0, 5);
    const topEvts = ce.goodEvents.filter(e => !e.alreadyHint).slice(0, 2);

    return `
      <div class="support-tile ${isBorrowed ? 'is-borrowed' : ''} ${isFriend ? 'is-friend' : ''}">
        <div class="type-stripe type-${esc(c.type)}"></div>
        <div class="tile-meta">
          <div style="display:flex; gap:4px; align-items:center;">
            <span class="type-tag tag-${esc(c.type)}">${esc(c.type.slice(0, 1))}</span>
            <span class="rarity-tag rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
          </div>
          ${isBorrowed
            ? `<span class="pill-badge pill-amber" style="padding:1px 6px; font-size:10px;">好友租借</span>`
            : (isOwned
                ? `<span class="pill-badge pill-emerald" style="padding:1px 6px; font-size:10px;">已擁有</span>`
                : `<span class="tabular" style="font-size:11px; color:var(--text-muted);">${isFriend ? '劇本' : ce.totalScore + '分'}</span>`)
          }
        </div>
        <div>
          <div class="tile-name">${esc(c.name)}</div>
          <div class="tile-title" title="${esc(c.title)}">[${esc(c.title)}]</div>
        </div>
        <div class="tile-stats tabular">
          ${isFriend
            ? `<span>事件白技 ${ce.goodEvents.length}</span>`
            : `<span>命中 ${ce.hitCount}/${ce.poolSize}</span><span>靈Lv+${c.stats.hintLv}</span><span>率+${c.stats.hintRate}%</span>`
          }
        </div>
        <div class="skill-mini-list">
          ${topHints.map(h => `<span class="sk-tag ${h.tier === 'T0' ? 't0' : h.tier === 'T1' ? 't1' : ''}">${esc(h.name)}</span>`).join('')}
          ${topEvts.map(e => `<span class="sk-tag evt" title="事件:${esc(e.raw)}">事:${esc(e.white)}${e.isGold ? '(金)' : ''}</span>`).join('')}
        </div>
      </div>
    `;
  }

  function renderSingleDeckCard(deck, rankLabel, isPrimary, coreTotal) {
    const typeSummary = Object.entries(deck.typeCounts)
      .map(([t, cnt]) => `${t.slice(0, 1)}${cnt}`)
      .join(' ');
    const cardIdsStr = deck.cards.map(x => x.card.id).join(',');

    return `
      <article class="deck-block ${isPrimary ? 'rank-1' : ''}">
        <div class="deck-head">
          <div class="deck-rank-title">
            <span class="rank-badge">${esc(rankLabel)}</span>
            <strong class="tabular" style="font-size:15px;">組合總分 ${deck.total}</strong>
            <span class="pill-badge pill-emerald tabular">核心命中 ${deck.hitCores.length} / ${coreTotal}</span>
            <span class="pill-badge pill-cyan tabular">覆蓋有效白技 ${deck.coveredSkillCount} 種</span>
            <span class="pill-badge pill-slate">${esc(typeSummary)}</span>
          </div>
          <button type="button" class="btn btn-xs btn-ghost send-doctor-btn" data-ids="${esc(cardIdsStr)}">帶入配卡體檢</button>
        </div>

        <div class="deck-grid">
          ${deck.cards.map(ce => renderSupportTileHtml(ce, { borrowedIds: deck.borrowedIds })).join('')}
        </div>

        <div class="core-coverage-box">
          <div style="display:flex; align-items:flex-start; gap:8px; flex-wrap:wrap;">
            <span style="font-size:11.5px; font-weight:700; color:#34d399; min-width:74px; padding-top:3px;">已覆蓋核心</span>
            <div class="chip-wrap" style="flex:1;">
              ${deck.hitCores.map(sk => {
                const src = deck.skillSources.get(sk.name);
                const multi = src && src.hintCount >= 2 ? ` ×${src.hintCount}` : (src && src.evtGold ? ' ★金' : '');
                return `<span class="core-skill-pill core-hit">${esc(sk.name)}${multi}</span>`;
              }).join('')}
            </div>
          </div>
          ${deck.missCores.length ? `
            <div style="display:flex; align-items:flex-start; gap:8px; flex-wrap:wrap;">
              <span style="font-size:11.5px; font-weight:700; color:#fb7185; min-width:74px; padding-top:3px;">未涵蓋核心</span>
              <div class="chip-wrap" style="flex:1;">
                ${deck.missCores.map(sk =>
                  `<button type="button" class="core-skill-pill core-miss pin-trigger-btn" data-pin="${esc(sk.name)}" title="點擊釘選必拿此技能並立即重算">＋ 釘選 ${esc(sk.name)}</button>`
                ).join('')}
              </div>
            </div>
          ` : `<div style="font-size:12px; color:#34d399; font-weight:600;">全部 ${coreTotal} 項核心白因子 100% 覆蓋！</div>`}
        </div>
      </article>
    `;
  }

  function renderDecksTab() {
    const container = document.getElementById('decksContainer');
    const { skillEval, singleRes, dualRes } = latestCalc;

    if (state.deckViewMode === 'single') {
      if (!singleRes.decks.length) {
        container.innerHTML = `<div class="panel" style="text-align:center; padding:32px; color:var(--text-secondary);">${esc(singleRes.warning || '沒有足夠的支援卡組合，請調整支援卡庫或開啟租借格。')}</div>`;
        return;
      }
      let html = '';
      if (singleRes.warning) {
        html += `<div class="panel" style="margin-bottom:12px; border-color:rgba(245,158,11,0.5); color:#fcd34d; font-size:12.5px;">${esc(singleRes.warning)}</div>`;
      }
      html += singleRes.decks.map((d, idx) =>
        renderSingleDeckCard(d, idx === 0 ? '最佳推薦 #1' : `備選 #${idx + 1}`, idx === 0, skillEval.coreTargets.length)
      ).join('');
      container.innerHTML = html;
    } else {
      if (!dualRes || !dualRes.deckA) {
        container.innerHTML = `<div class="panel" style="text-align:center; padding:32px; color:var(--text-secondary);">無法生成雙套互補配卡，請確認支援卡庫至少擁有 5 張以上支援卡。</div>`;
        return;
      }
      let html = `
        <div class="panel" style="margin-bottom:14px; border-color:rgba(16,185,129,0.5);">
          <div class="panel-header">
            <div class="panel-title">族譜左右家系合體成果</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <span class="pill-badge pill-emerald tabular">聯集核心覆蓋 ${dualRes.unionCoreHitCount} / ${dualRes.totalCoreCount}</span>
              <span class="pill-badge pill-cyan tabular">聯集有效白因子 ${dualRes.unionCoveredCount} 種</span>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div style="display:flex; gap:8px; align-items:flex-start; flex-wrap:wrap;">
              <span style="font-size:11.5px; font-weight:700; color:#fbbf24; min-width:96px; padding-top:3px;">雙邊疊加(高繼承)</span>
              <div class="chip-wrap" style="flex:1;">${dualRes.overlapCores.map(s => `<span class="core-skill-pill core-overlap">${esc(s.name)}</span>`).join('') || '<span class="text-muted">無</span>'}</div>
            </div>
            <div style="display:flex; gap:8px; align-items:flex-start; flex-wrap:wrap;">
              <span style="font-size:11.5px; font-weight:700; color:#38bdf8; min-width:96px; padding-top:3px;">左家系 A 獨有</span>
              <div class="chip-wrap" style="flex:1;">${dualRes.onlyACores.map(s => `<span class="core-skill-pill core-hit">${esc(s.name)}</span>`).join('') || '<span class="text-muted">無</span>'}</div>
            </div>
            <div style="display:flex; gap:8px; align-items:flex-start; flex-wrap:wrap;">
              <span style="font-size:11.5px; font-weight:700; color:#c4b5fd; min-width:96px; padding-top:3px;">右家系 B 獨有</span>
              <div class="chip-wrap" style="flex:1;">${dualRes.onlyBCores.map(s => `<span class="core-skill-pill core-hit">${esc(s.name)}</span>`).join('') || '<span class="text-muted">無</span>'}</div>
            </div>
            ${dualRes.unionMissCores.length ? `
              <div style="display:flex; gap:8px; align-items:flex-start; flex-wrap:wrap;">
                <span style="font-size:11.5px; font-weight:700; color:#fb7185; min-width:96px; padding-top:3px;">兩邊皆未涵蓋</span>
                <div class="chip-wrap" style="flex:1;">${dualRes.unionMissCores.map(s => `<button type="button" class="core-skill-pill core-miss pin-trigger-btn" data-pin="${esc(s.name)}">＋ 釘選 ${esc(s.name)}</button>`).join('')}</div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
      html += renderSingleDeckCard(dualRes.deckA, `左家系 A（避開：${state.dualLeft || '無'}）`, true, dualRes.totalCoreCount);
      if (dualRes.deckB) {
        html += renderSingleDeckCard(dualRes.deckB, `右家系 B 互補套（避開：${state.dualRight || '無'}）`, true, dualRes.totalCoreCount);
      }
      container.innerHTML = html;
    }

    container.querySelectorAll('.pin-trigger-btn').forEach(btn => {
      btn.addEventListener('click', () => togglePinSkill(btn.dataset.pin));
    });
    container.querySelectorAll('.send-doctor-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.doctorSlotIds = btn.dataset.ids.split(',');
        switchTab('doctor');
        recalculate();
      });
    });
  }

  // -------------------------------------------------------------------------
  // Tab 2: My Support Card Box Manager
  // -------------------------------------------------------------------------
  function getFilteredBoxCards() {
    const q = (document.getElementById('boxSearchInput').value || '').trim().toLowerCase();
    const rar = document.getElementById('boxRaritySelect').value;
    const typ = document.getElementById('boxTypeSelect').value;
    const sortBy = document.getElementById('boxSortSelect').value;
    const ownedOnly = document.getElementById('boxOwnedOnlyCheck').checked;

    let list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (rar !== 'ALL' && c.rarity !== rar) return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownedOnly && !ownedCardIds.has(c.id)) return false;
      if (q) {
        const hay = `${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'date') {
      list = list.slice().sort((a, b) => (b.card.twDate || '').localeCompare(a.card.twDate || ''));
    } else if (sortBy === 'owned') {
      list = list.slice().sort((a, b) => Number(ownedCardIds.has(b.card.id)) - Number(ownedCardIds.has(a.card.id)) || b.totalScore - a.totalScore);
    }
    return list;
  }

  function renderBoxTab() {
    const grid = document.getElementById('boxGrid');
    const list = getFilteredBoxCards();

    let ssrCnt = 0, srCnt = 0, rCnt = 0;
    for (const id of ownedCardIds) {
      const c = db.cardById.get(id);
      if (!c) continue;
      if (c.rarity === 'SSR') ssrCnt++;
      else if (c.rarity === 'SR') srCnt++;
      else rCnt++;
    }
    document.getElementById('boxSummaryLine').textContent =
      `已擁有 ${ownedCardIds.size} 張（SSR ${ssrCnt} / SR ${srCnt} / R ${rCnt}）｜目前篩選顯示 ${list.length} 張。點擊整張卡即可勾選或取消。`;

    if (!list.length) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1; text-align:center; padding:28px; color:var(--text-secondary);">沒有符合篩選條件的支援卡。</div>`;
      return;
    }

    grid.innerHTML = list.map(ce => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      const topSkills = ce.goodHints.slice(0, 4);
      const evtExtra = ce.goodEvents.filter(e => !e.alreadyHint).slice(0, 1);
      return `
        <div class="box-card ${owned ? 'owned' : ''}" data-card-id="${esc(c.id)}" role="checkbox" aria-checked="${owned}" tabindex="0">
          <div class="type-stripe type-${esc(c.type)}"></div>
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-top:2px;">
            <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
              <span class="type-tag tag-${esc(c.type)}">${esc(c.type)}</span>
              <span class="rarity-tag rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
              <span class="tabular" style="font-size:11.5px; font-weight:700; color:${ce.totalScore >= 70 ? '#34d399' : '#94a3b8'};">${ce.totalScore}分</span>
            </div>
            <div class="check-circle" aria-hidden="true">
              ${owned ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
            </div>
          </div>
          <div>
            <div class="tile-name">${esc(c.name)}</div>
            <div class="tile-title" title="${esc(c.title)}">[${esc(c.title)}]</div>
          </div>
          <div class="tile-stats tabular">
            <span>命中 ${ce.hitCount}/${ce.poolSize}</span>
            <span>靈Lv+${c.stats.hintLv}</span>
            <span>率+${c.stats.hintRate}%</span>
            <span>${esc(c.twDate.slice(0, 7))}</span>
          </div>
          <div class="skill-mini-list">
            ${topSkills.map(h => `<span class="sk-tag ${h.tier === 'T0' ? 't0' : h.tier === 'T1' ? 't1' : ''}">${esc(h.name)}</span>`).join('')}
            ${evtExtra.map(e => `<span class="sk-tag evt">事:${esc(e.white)}</span>`).join('')}
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.box-card').forEach(el => {
      const toggle = () => {
        const id = el.dataset.cardId;
        if (ownedCardIds.has(id)) ownedCardIds.delete(id);
        else ownedCardIds.add(id);
        saveStoredBox();
        recalculate();
      };
      el.addEventListener('click', toggle);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); toggle(); }
      });
    });
  }

  // -------------------------------------------------------------------------
  // Tab 3: Deck Doctor
  // -------------------------------------------------------------------------
  function renderDoctorTab() {
    const slotsEl = document.getElementById('doctorSlots');
    const evalMap = new Map(latestCalc.cardEvals.map(ce => [ce.card.id, ce]));

    slotsEl.innerHTML = state.doctorSlotIds.map((cid, idx) => {
      const ce = evalMap.get(cid);
      if (!ce) {
        return `
          <div class="doctor-slot" data-slot="${idx}">
            <div style="font-size:11.5px; color:var(--text-muted);">卡槽 #${idx + 1}</div>
            <div style="text-align:center; color:var(--text-secondary); font-weight:600;">＋ 點擊選卡</div>
            <div></div>
          </div>
        `;
      }
      const c = ce.card;
      return `
        <div class="doctor-slot filled" data-slot="${idx}" style="position:relative;">
          <div class="type-stripe type-${esc(c.type)}"></div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:2px;">
            <span class="type-tag tag-${esc(c.type)}">${esc(c.type.slice(0, 1))}</span>
            <span class="rarity-tag rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
          </div>
          <div>
            <div class="tile-name">${esc(c.name)}</div>
            <div class="tile-title">[${esc(c.title)}]</div>
          </div>
          <div class="tile-stats tabular">
            <span>命中 ${ce.hitCount}/${ce.poolSize}</span>
            <span>${ce.totalScore}分</span>
          </div>
        </div>
      `;
    }).join('');

    slotsEl.querySelectorAll('.doctor-slot').forEach(el => {
      el.addEventListener('click', () => openPicker(Number(el.dataset.slot)));
    });

    const reportEl = document.getElementById('doctorReport');
    const diag = latestCalc.doctorRes;
    if (!diag) {
      reportEl.innerHTML = `<div class="panel" style="text-align:center; padding:28px; color:var(--text-secondary);">請點擊上方 6 個卡槽選擇你目前使用的支援卡，系統會立刻給出純公式體檢報告與換卡建議。</div>`;
      return;
    }

    const { current, dilutionWarnings, swapSuggestions } = diag;
    const coreTotal = latestCalc.skillEval.coreTargets.length;

    reportEl.innerHTML = `
      <div class="panel" style="margin-bottom:12px;">
        <div class="panel-header">
          <div class="panel-title">體檢總覽</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <span class="pill-badge pill-cyan tabular">目前總分 ${current.total}</span>
            <span class="pill-badge pill-emerald tabular">核心命中 ${current.hitCores.length} / ${coreTotal}</span>
            <span class="pill-badge pill-slate tabular">覆蓋有效白技 ${current.coveredSkillCount} 種</span>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
          <div>
            <div style="font-size:12px; font-weight:700; color:#fb7185; margin-bottom:5px;">目前缺漏的核心白因子（${current.missCores.length} 項）</div>
            <div class="chip-wrap">
              ${current.missCores.map(sk => `<span class="core-skill-pill core-miss" style="cursor:default;">${esc(sk.name)} (${sk.score})</span>`).join('') || '<span class="text-emerald" style="font-size:12.5px;">全部核心白因子皆已覆蓋！</span>'}
            </div>
          </div>

          ${dilutionWarnings.length ? `
            <div style="padding:10px 12px; border-radius:8px; background:rgba(244,63,94,0.1); border:1px solid rgba(244,63,94,0.3);">
              <div style="font-size:12px; font-weight:700; color:#fda4af; margin-bottom:5px;">提示池稀釋警告（無效技比例過高）</div>
              ${dilutionWarnings.map(w => `
                <div style="font-size:12px; color:#fecdd3; margin-bottom:3px;">
                  • <strong>${esc(w.card.fullName)}</strong>：有效命中僅 <strong>${w.hitCount}/${w.poolSize} (${w.hitRatio}%)</strong>，混入廢技：${esc(w.badSkills.join('、'))}
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">純公式最優單格換卡建議（依淨增分排序）</div>
          <span style="font-size:11.5px; color:var(--text-muted);">${state.useBox ? '搜尋範圍：我的卡庫' + (state.allowBorrow ? '＋租借' : '') : '搜尋範圍：全卡池'}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${swapSuggestions.length ? swapSuggestions.map((sw, i) => `
            <div class="swap-card">
              <div style="flex:1; min-width:260px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                  <span class="pill-badge pill-emerald tabular">＋${sw.delta} 分</span>
                  <span style="font-size:13px;">把 <strong>${esc(sw.from.card.name)} [${esc(sw.from.card.title)}]</strong></span>
                  <span style="color:var(--accent-cyan); font-weight:700;">→</span>
                  <span style="font-size:13px;">換成 <strong class="text-emerald">${esc(sw.to.card.name)} [${esc(sw.to.card.title)}]</strong>${sw.isBorrowed ? ' <span class="pill-badge pill-amber">租借</span>' : ''}</span>
                </div>
                <div style="font-size:12px; color:var(--text-secondary);">
                  <span class="text-emerald">新增：</span>${sw.gained.map(g => esc(g.name)).join('、') || '提高提示純度與靈感Lv'}
                  ${sw.lost.length ? ` ｜ <span class="text-rose">失去：</span>${sw.lost.map(l => esc(l.name)).join('、')}` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm apply-swap-btn" data-from="${esc(sw.from.card.id)}" data-to="${esc(sw.to.card.id)}">套用此替換</button>
            </div>
          `).join('') : '<div style="font-size:13px; color:var(--text-emerald);">這套配卡已經非常接近最優解，沒有明顯可提升的單格替換！</div>'}
        </div>
      </div>
    `;

    reportEl.querySelectorAll('.apply-swap-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = state.doctorSlotIds.indexOf(btn.dataset.from);
        if (idx !== -1) {
          state.doctorSlotIds[idx] = btn.dataset.to;
          recalculate();
          showToast('已套用替換並重新體檢！');
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // Tab 4: Skills Rating Table
  // -------------------------------------------------------------------------
  function renderSkillsTab() {
    const q = (document.getElementById('skillSearchInput').value || '').trim().toLowerCase();
    const tierF = document.getElementById('skillTierSelect').value;
    const catF = document.getElementById('skillCatSelect').value;

    const baseList = tierF === 'TRAP'
      ? latestCalc.skillEval.trapList
      : latestCalc.skillEval.scoredList;

    const list = baseList.filter(sk => {
      if (tierF !== 'ALL' && tierF !== 'TRAP' && sk.tier !== tierF) return false;
      if (catF !== 'ALL' && sk.category !== catF) return false;
      if (q) {
        const hay = `${sk.name} ${sk.category} ${sk.tags.join(' ')} ${sk.desc}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const wrap = document.getElementById('skillsTableContainer');
    if (!list.length) {
      wrap.innerHTML = `<div style="padding:28px; text-align:center; color:var(--text-secondary);">沒有符合條件的技能。</div>`;
      return;
    }

    const rows = list.map(sk => {
      const pinned = state.pinnedSkills.includes(sk.name);
      const isExp = state.expandedSkillId === sk.id;
      const pct = Math.min(100, Math.round(sk.score * 10));
      let detailRow = '';

      if (isExp) {
        const hintHolders = (db.hintCardIndex.get(sk.name) || []).filter(c => c.rarity !== 'R');
        const evtHolders = (db.eventCardIndex.get(sk.name) || []).filter(x => x.card.rarity !== 'R');
        detailRow = `
          <tr>
            <td colspan="7" style="background:var(--bg-input); padding:12px 16px;">
              <div style="font-size:12px; color:var(--text-secondary); margin-bottom:6px;">
                <strong>說明：</strong>${esc(sk.desc)} ｜ <code style="color:#7dd3fc;">${esc(sk.cond)}</code>
              </div>
              <div style="font-size:12px; margin-bottom:4px;"><strong>提示持有卡（${hintHolders.length}）：</strong></div>
              <div class="chip-wrap" style="margin-bottom:8px;">
                ${hintHolders.map(c => {
                  const own = ownedCardIds.has(c.id);
                  return `<span class="chip" style="${own ? 'border-color:#10b981; color:#6ee7b7;' : ''}">[${esc(c.rarity)}${esc(c.type.slice(0,1))}] ${esc(c.name)}[${esc(c.title)}]${own ? ' ✓' : ''}</span>`;
                }).join('') || '<span class="text-muted">無 SSR/SR 提示卡</span>'}
              </div>
              ${evtHolders.length ? `
                <div style="font-size:12px; margin-bottom:4px;"><strong>事件取得卡（${evtHolders.length}）：</strong></div>
                <div class="chip-wrap">
                  ${evtHolders.map(x => {
                    const own = ownedCardIds.has(x.card.id);
                    return `<span class="chip" style="${own ? 'border-color:#10b981; color:#6ee7b7;' : ''}">[${esc(x.card.rarity)}${esc(x.card.type.slice(0,1))}] ${esc(x.card.name)}[${esc(x.card.title)}] → ${esc(x.raw)}${x.isGold ? '(金)' : ''}${own ? ' ✓' : ''}</span>`;
                  }).join('')}
                </div>
              ` : ''}
            </td>
          </tr>
        `;
      }

      return `
        <tr class="skill-row" data-sid="${esc(sk.id)}" style="cursor:pointer;">
          <td><span class="tier-badge tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '自帶' : sk.tier === 'TRAP' ? '避坑' : sk.tier}</span></td>
          <td><strong>${esc(sk.name)}</strong></td>
          <td><span class="pill-badge pill-slate">${esc(sk.category)}</span></td>
          <td class="tabular">
            <div class="score-bar-wrap">
              <strong style="min-width:30px;">${sk.score.toFixed(1)}</strong>
              <div class="score-bar"><div class="score-bar-fill" style="width:${pct}%;"></div></div>
            </div>
          </td>
          <td class="tabular">${sk.sp}</td>
          <td>
            <div class="chip-wrap">
              ${sk.tags.map(t => `<span class="sk-tag ${sk.tier === 'T0' ? 't0' : ''}">${esc(t)}</span>`).join('')}
            </div>
          </td>
          <td>
            ${sk.isTrap ? '' : `<button type="button" class="btn btn-xs ${pinned ? 'btn-box-active' : 'btn-ghost'} pin-table-btn" data-pin="${esc(sk.name)}">${pinned ? '已釘選' : '釘選必拿'}</button>`}
          </td>
        </tr>
        ${detailRow}
      `;
    }).join('');

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>分級</th>
            <th>白因子名稱</th>
            <th>分類</th>
            <th>公式評分</th>
            <th>SP</th>
            <th>公式判讀理由</th>
            <th>鎖定</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    wrap.querySelectorAll('.skill-row').forEach(tr => {
      tr.addEventListener('click', (ev) => {
        if (ev.target.closest('.pin-table-btn')) return;
        const sid = tr.dataset.sid;
        state.expandedSkillId = state.expandedSkillId === sid ? null : sid;
        renderSkillsTab();
      });
    });

    wrap.querySelectorAll('.pin-table-btn').forEach(btn => {
      btn.addEventListener('click', () => togglePinSkill(btn.dataset.pin));
    });
  }

  // -------------------------------------------------------------------------
  // Tab 5: Single Card Strength Ranking
  // -------------------------------------------------------------------------
  function renderCardsTab() {
    const q = (document.getElementById('cardSearchInput').value || '').trim().toLowerCase();
    const rar = document.getElementById('cardRaritySelect').value;
    const typ = document.getElementById('cardTypeSelect').value;
    const ownedOnly = document.getElementById('cardOwnedOnlyCheck').checked;

    const list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (c.type === '友人' || c.type === '團隊') return false;
      if (rar === 'ALL' && c.rarity === 'R') return false;
      if (rar !== 'ALL' && c.rarity !== rar) return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownedOnly && !ownedCardIds.has(c.id)) return false;
      if (q) {
        const hay = `${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).slice(0, 100);

    const wrap = document.getElementById('cardsTableContainer');
    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>支援卡</th>
            <th>公式分</th>
            <th>池命中率</th>
            <th>靈感參數</th>
            <th>命中有效白技 / 事件連動</th>
            <th>卡庫</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((ce, idx) => {
            const c = ce.card;
            const owned = ownedCardIds.has(c.id);
            const excl = state.excludeCharaNames.includes(c.name);
            return `
              <tr style="${excl ? 'opacity:0.45;' : ''}">
                <td class="tabular text-muted">${idx + 1}</td>
                <td>
                  <div style="display:flex; align-items:center; gap:6px;">
                    <span class="type-tag tag-${esc(c.type)}">${esc(c.type.slice(0, 1))}</span>
                    <span class="rarity-tag rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
                    <div>
                      <strong>${esc(c.name)}</strong>${excl ? ' <span class="pill-badge pill-rose">同名排除</span>' : ''}
                      <div style="font-size:11px; color:var(--text-secondary);">[${esc(c.title)}]</div>
                    </div>
                  </div>
                </td>
                <td class="tabular"><strong class="text-emerald">${ce.totalScore}</strong></td>
                <td class="tabular">${ce.hitCount}/${ce.poolSize} (${Math.round(ce.hitRatio * 100)}%)</td>
                <td class="tabular" style="font-size:11.5px; color:var(--text-secondary); white-space:nowrap;">
                  Lv+${c.stats.hintLv} / 率+${c.stats.hintRate}%<br/>賽+${c.stats.raceBonus}% / SP+${c.stats.skillPtBonus}
                </td>
                <td>
                  <div class="skill-mini-list">
                    ${ce.goodHints.map(h => `<span class="sk-tag ${h.tier === 'T0' ? 't0' : h.tier === 'T1' ? 't1' : ''}">${esc(h.name)}</span>`).join('')}
                    ${ce.goodEvents.filter(e => !e.alreadyHint).map(e => `<span class="sk-tag evt">事:${esc(e.white)}${e.isGold ? '(金)' : ''}</span>`).join('')}
                  </div>
                </td>
                <td>
                  <button type="button" class="btn btn-xs ${owned ? 'btn-primary' : 'btn-ghost'} rank-own-btn" data-cid="${esc(c.id)}">${owned ? '已擁有' : '＋加入'}</button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.rank-own-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cid;
        if (ownedCardIds.has(id)) ownedCardIds.delete(id);
        else ownedCardIds.add(id);
        saveStoredBox();
        recalculate();
      });
    });
  }

  // -------------------------------------------------------------------------
  // Picker Modal (Deck Doctor Slot Editor)
  // -------------------------------------------------------------------------
  function openPicker(slotIdx) {
    state.pickerSlotIdx = slotIdx;
    document.getElementById('pickerTitle').textContent = `更換卡槽 #${slotIdx + 1} 支援卡`;
    document.getElementById('pickerSearchInput').value = '';
    document.getElementById('pickerModal').classList.add('open');
    renderPickerList();
    document.getElementById('pickerSearchInput').focus();
  }

  function closePicker() {
    document.getElementById('pickerModal').classList.remove('open');
  }

  function renderPickerList() {
    const q = (document.getElementById('pickerSearchInput').value || '').trim().toLowerCase();
    const typ = document.getElementById('pickerTypeSelect').value;
    const ownOnly = document.getElementById('pickerOwnedOnly').checked;

    const list = latestCalc.cardEvals.filter(ce => {
      const c = ce.card;
      if (c.rarity === 'R') return false;
      if (typ !== 'ALL' && c.type !== typ) return false;
      if (ownOnly && !ownedCardIds.has(c.id)) return false;
      if (q) {
        const hay = `${c.name} ${c.title} ${c.hints.join(' ')} ${c.rawEvents.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).slice(0, 60);

    const wrap = document.getElementById('pickerList');
    wrap.innerHTML = list.map(ce => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      return `
        <button type="button" class="picker-item" data-pick="${esc(c.id)}">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="type-tag tag-${esc(c.type)}">${esc(c.type.slice(0, 1))}</span>
            <span class="rarity-tag rarity-${esc(c.rarity)}">${esc(c.rarity)}</span>
            <div>
              <strong>${esc(c.name)}</strong> <span style="color:var(--text-secondary);">[${esc(c.title)}]</span>
              <div style="font-size:11px; color:var(--text-muted);">${esc(ce.goodHints.slice(0, 5).map(h => h.name).join('、') || c.rawEvents.slice(0, 3).join('、'))}</div>
            </div>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            <div class="tabular text-emerald" style="font-weight:700;">${ce.totalScore}分</div>
            ${owned ? '<span style="font-size:10.5px; color:#34d399;">已擁有</span>' : ''}
          </div>
        </button>
      `;
    }).join('');

    wrap.querySelectorAll('.picker-item').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.pickerSlotIdx >= 0) {
          state.doctorSlotIds[state.pickerSlotIdx] = btn.dataset.pick;
          closePicker();
          recalculate();
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // CSV Drag & Drop Hot-Reload Modal
  // -------------------------------------------------------------------------
  function initCsvModal() {
    const modal = document.getElementById('csvModal');
    const statusEl = document.getElementById('csvUploadStatus');
    const applyBtn = document.getElementById('applyCsvBtn');
    const dlBtn = document.getElementById('downloadBundleBtn');
    const dz = document.getElementById('csvDropzone');

    document.getElementById('openCsvModalBtn').addEventListener('click', () => {
      modal.classList.add('open');
    });
    document.getElementById('closeCsvModalBtn').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (ev) => { if (ev.target === modal) modal.classList.remove('open'); });

    const updateStatus = () => {
      const parts = [];
      if (pendingSkillsCsv) parts.push(`技能 CSV：${pendingSkillsCsv.length} 列`);
      if (pendingCardsCsv) parts.push(`支援卡 CSV：${pendingCardsCsv.length} 列`);
      statusEl.textContent = parts.join(' ｜ ') || '尚未選取檔案';
      const ready = Boolean(pendingSkillsCsv || pendingCardsCsv);
      applyBtn.disabled = !ready;
      dlBtn.classList.toggle('hidden', !ready);
    };

    const handleFile = (file, forcedType) => {
      const reader = new FileReader();
      reader.onload = () => {
        const rows = E.parseCsvText(reader.result);
        if (!rows.length) { showToast('CSV 解析失敗或為空檔'); return; }
        const isSkills = forcedType === 'skills' || ('skill_id' in rows[0]);
        const isCards = forcedType === 'cards' || ('support_id' in rows[0]);
        if (isSkills) pendingSkillsCsv = rows;
        else if (isCards) pendingCardsCsv = rows;
        else { showToast(`無法辨識 ${file.name} 欄位格式`); return; }
        updateStatus();
      };
      reader.readAsText(file, 'utf-8');
    };

    document.getElementById('skillsCsvFile').addEventListener('change', (ev) => {
      if (ev.target.files[0]) handleFile(ev.target.files[0], 'skills');
    });
    document.getElementById('cardsCsvFile').addEventListener('change', (ev) => {
      if (ev.target.files[0]) handleFile(ev.target.files[0], 'cards');
    });

    dz.addEventListener('dragover', (ev) => { ev.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (ev) => {
      ev.preventDefault();
      dz.classList.remove('dragover');
      for (const f of ev.dataTransfer.files) handleFile(f, null);
    });

    const buildNewBundle = () => {
      const base = window.UMA_RAW_DATA;
      const converted = E.convertRawCsvToBundle(pendingSkillsCsv || [], pendingCardsCsv || []);
      return {
        generatedAt: converted.generatedAt,
        latestTwDate: pendingCardsCsv ? converted.latestTwDate : base.latestTwDate,
        skillCount: pendingSkillsCsv ? converted.skillCount : base.skillCount,
        cardCount: pendingCardsCsv ? converted.cardCount : base.cardCount,
        skills: pendingSkillsCsv ? converted.skills : base.skills,
        cards: pendingCardsCsv ? converted.cards : base.cards,
      };
    };

    applyBtn.addEventListener('click', () => {
      const bundle = buildNewBundle();
      window.UMA_RAW_DATA = bundle;
      db = E.buildDatabase(bundle);
      populateFriendDropdown();
      populateCharaDropdowns();
      modal.classList.remove('open');
      recalculate();
      showToast(`已套用新版資料（${db.cards.length}張卡 / ${db.normalSkills.length}白技）`);
    });

    dlBtn.addEventListener('click', () => {
      const bundle = buildNewBundle();
      const jsText = '// Auto-generated by UmaSpark Web Importer\nwindow.UMA_RAW_DATA = ' + JSON.stringify(bundle) + ';\n';
      const blob = new Blob([jsText], { type: 'application/javascript' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'data_bundle.js';
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已下載新版 data_bundle.js，覆蓋原檔即可永久生效！');
    });
  }

  // -------------------------------------------------------------------------
  // Copy Concise Summary for Streamer / Discord
  // -------------------------------------------------------------------------
  function copyStreamSummary() {
    if (!latestCalc) return;
    const { skillEval, singleRes } = latestCalc;
    const t = state.track;
    const trackName = (E.TRACKS.find(x => x.id === t.trackId) || {}).name || '';
    const gName = t.groundType === 1 ? '草地' : '沙地';
    const rName = t.rotation === 1 ? '順時針' : '逆時針';
    const sName = { 1: '春', 2: '夏', 3: '秋', 4: '冬' }[t.season];
    const wName = { 1: '晴', 2: '陰', 3: '雨', 4: '雪' }[t.weather];
    const cName = { 1: '良', 2: '稍重', 3: '重', 4: '不良' }[t.groundCond];
    const styleName = { 1: '領頭', 2: '前列', 3: '居中', 4: '後追' }[state.style];

    const t0List = skillEval.coreTargets.slice(0, 12).map(s => `${s.name}(${s.score})`).join('、');
    const trapStr = skillEval.trapList.slice(0, 5).map(s => s.name).join('、');
    const top1 = singleRes.decks[0];
    const top2 = singleRes.decks[1];

    const fmtDeck = (d) => d.cards.map(ce => {
      const tag = d.borrowedIds.includes(ce.card.id) ? '(租借)' : '';
      return `${ce.card.type.slice(0, 1)}${ce.card.name}[${ce.card.title.slice(0, 4)}]${tag}`;
    }).join(' + ');

    const lines = [
      `【${trackName} ${gName}${t.distance}m ${rName}/${sName}/${wName}/${cName}｜${styleName} 種馬白因子＆配卡速覽】`,
      state.useBox ? `※ 篩選模式：我的卡庫（${ownedCardIds.size}張）${state.allowBorrow ? '＋1租借格' : ''}` : `※ 篩選模式：台服全卡池（截至 ${db.latestTwDate}）`,
      ``,
      `■ T0 核心白因子：${t0List}`,
      trapStr ? `■ 本場避坑無效技：${trapStr}` : '',
      ``,
      top1 ? `■ 最佳配卡 #1（核心 ${top1.hitCores.length}/${skillEval.coreTargets.length}｜評分 ${top1.total}）：\n  ${fmtDeck(top1)}` : '',
      top2 ? `■ 備選配卡 #2（核心 ${top2.hitCores.length}/${skillEval.coreTargets.length}｜評分 ${top2.total}）：\n  ${fmtDeck(top2)}` : '',
    ].filter(Boolean).join('\n');

    navigator.clipboard.writeText(lines).then(
      () => showToast('已複製純公式速覽文字到剪貼簿！'),
      () => showToast('複製失敗，請允許瀏覽器剪貼簿權限')
    );
  }

  // Boot
  initControls();
  recalculate();
})();
