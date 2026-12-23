/**
 * UmaSpark Pure-Formula Optimizer — Clean Minimal UI Controller
 */
(function () {
  'use strict';

  const E = window.UmaFormulaEngine;
  const STORAGE_BOX_KEY = 'umaspark_owned_cards_v1';
  const STORAGE_SETTINGS_KEY = 'umaspark_settings_v1';
  const QUICK_LINEAGE_CHARAS = ['愛麗速子', '成田路', '富士奇石', '小栗帽', '北部玄駒', '萊茵實力'];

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
    pinnedSkills: [],
    activeTab: 'decks',        // decks | box | doctor | lookup
    deckViewMode: 'single',    // single | dual
    lookupMode: 'skills',      // skills | cards
    advOpen: false,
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

  function loadStoredSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (typeof s.useBox === 'boolean' && ownedCardIds.size > 0) state.useBox = s.useBox;
      if (typeof s.allowBorrow === 'boolean') state.allowBorrow = s.allowBorrow;
      if (typeof s.allowSR === 'boolean') state.allowSR = s.allowSR;
      if (s.friendCardId !== undefined) state.friendCardId = s.friendCardId;
    } catch {}
  }

  function saveStoredSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify({
        useBox: state.useBox,
        allowBorrow: state.allowBorrow,
        allowSR: state.allowSR,
        friendCardId: state.friendCardId,
      }));
    } catch {}
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Core Recalculation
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
  // Init & Event Wiring
  // =========================================================================
  function init() {
    loadStoredSettings();

    const presetSel = document.getElementById('presetSelect');
    presetSel.innerHTML = E.COURSE_PRESETS.map(p =>
      `<option value="${esc(p.key)}">${esc(p.label)}</option>`
    ).join('');
    presetSel.value = state.presetKey;

    document.getElementById('trackSelect').innerHTML = E.TRACKS.map(t =>
      `<option value="${t.id}">${esc(t.name)}</option>`
    ).join('');

    populateFriendDropdown();
    populateCharaDropdowns();

    const innateSel = document.getElementById('innatePresetSelect');
    innateSel.innerHTML = E.ACE_INNATE_PRESETS.map(p =>
      `<option value="${esc(p.key)}">${esc(p.label)}</option>`
    ).join('');
    innateSel.value = state.innatePresetKey;

    syncTrackInputs();
    syncQuickButtons();
    renderExcludeChips();
    renderInnateChips();

    // Quick preset change
    presetSel.addEventListener('change', () => {
      const p = E.COURSE_PRESETS.find(x => x.key === presetSel.value);
      if (!p) return;
      state.presetKey = p.key;
      state.track = { ...p };
      state.style = p.defaultStyle;
      state.staminaMode = p.defaultStaminaMode;
      syncTrackInputs();
      syncQuickButtons();
      recalculate();
    });

    // Running style
    document.querySelectorAll('#styleGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.style = Number(btn.dataset.style);
        syncQuickButtons();
        recalculate();
      });
    });

    // Source (All vs My Box)
    document.querySelectorAll('#sourceGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wantBox = btn.dataset.src === 'box';
        if (wantBox && ownedCardIds.size === 0) {
          showToast('請先勾選你擁有的支援卡！');
          switchTab('box');
          return;
        }
        state.useBox = wantBox;
        saveStoredSettings();
        syncQuickButtons();
        recalculate();
      });
    });

    // Advanced drawer toggle
    document.getElementById('toggleAdvBtn').addEventListener('click', () => {
      state.advOpen = !state.advOpen;
      document.getElementById('advancedDrawer').classList.toggle('hidden', !state.advOpen);
      document.getElementById('toggleAdvBtn').setAttribute('aria-expanded', String(state.advOpen));
    });

    // Advanced track fields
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
        state.track[key] = cast(ev.target.value);
        if (key === 'distance' || key === 'lateToFinalCorner') {
          const lateStart = Math.round(state.track.distance * 2 / 3);
          state.track.finalCornerRemain = Math.max(0, state.track.distance - (lateStart + (state.track.lateToFinalCorner || 0)));
        }
        recalculate();
      });
    }

    // Stamina mode
    document.querySelectorAll('#staminaGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.staminaMode = btn.dataset.stam;
        syncQuickButtons();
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

    document.getElementById('allowBorrowToggle').checked = state.allowBorrow;
    document.getElementById('allowSrToggle').checked = state.allowSR;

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

    // Top Navigation Tabs
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('copySummaryBtn').addEventListener('click', copyStreamSummary);

    // Deck view mode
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

    document.getElementById('dualLeftSelect').addEventListener('change', (ev) => { state.dualLeft = ev.target.value; recalculate(); });
    document.getElementById('dualRightSelect').addEventListener('change', (ev) => { state.dualRight = ev.target.value; recalculate(); });

    // Lookup sub-switch
    document.getElementById('lookupSkillsBtn').addEventListener('click', () => {
      state.lookupMode = 'skills';
      document.getElementById('lookupSkillsBtn').classList.add('active');
      document.getElementById('lookupCardsBtn').classList.remove('active');
      document.getElementById('lookupSkillsPane').classList.remove('hidden');
      document.getElementById('lookupCardsPane').classList.add('hidden');
      renderSkillsTab();
    });
    document.getElementById('lookupCardsBtn').addEventListener('click', () => {
      state.lookupMode = 'cards';
      document.getElementById('lookupCardsBtn').classList.add('active');
      document.getElementById('lookupSkillsBtn').classList.remove('active');
      document.getElementById('lookupCardsPane').classList.remove('hidden');
      document.getElementById('lookupSkillsPane').classList.add('hidden');
      renderCardsTab();
    });

    // Box Tab Filters & Actions
    ['boxSearchInput', 'boxRaritySelect', 'boxTypeSelect', 'boxSortSelect', 'boxOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderBoxTab);
    });

    document.getElementById('boxApplyAndGoBtn').addEventListener('click', () => {
      if (ownedCardIds.size === 0) { showToast('請先勾選幾張支援卡！'); return; }
      state.useBox = true;
      saveStoredSettings();
      syncQuickButtons();
      switchTab('decks');
      recalculate();
      showToast(`已切換為「我的卡庫（${ownedCardIds.size}張）」並重算！`);
    });

    document.getElementById('boxSelectVisibleBtn').addEventListener('click', () => {
      const list = getFilteredBoxCards();
      for (const ce of list) ownedCardIds.add(ce.card.id);
      saveStoredBox();
      recalculate();
      showToast(`已全選目前顯示的 ${list.length} 張卡`);
    });

    document.getElementById('boxSelectAllSrBtn').addEventListener('click', () => {
      let n = 0;
      for (const c of db.cards) if (c.rarity === 'SR') { ownedCardIds.add(c.id); n++; }
      saveStoredBox();
      recalculate();
      showToast(`已全選所有 SR（${n}張）`);
    });

    document.getElementById('boxClearAllBtn').addEventListener('click', () => {
      if (!ownedCardIds.size || !confirm('確定清空已勾選的全部支援卡嗎？')) return;
      ownedCardIds.clear();
      state.useBox = false;
      saveStoredBox();
      saveStoredSettings();
      syncQuickButtons();
      recalculate();
      showToast('已清空卡庫');
    });

    document.getElementById('boxExportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ownedCardIds: Array.from(ownedCardIds) }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `umaspark_box_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已匯出卡庫備份 JSON');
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
          ownedCardIds = new Set(ids.filter(id => db.cardById.has(id)));
          saveStoredBox();
          recalculate();
          showToast(`成功匯入 ${ownedCardIds.size} 張支援卡`);
        } catch { showToast('JSON 格式錯誤'); }
      };
      r.readAsText(f);
      ev.target.value = '';
    });

    // Doctor Tab Buttons
    document.getElementById('loadImg4Btn').addEventListener('click', () => {
      state.doctorSlotIds = ['30257', '30134', '30032', '30242', '30233', '30082'];
      recalculate();
      showToast('已載入圖 4 愛麗速子範例');
    });
    document.getElementById('loadBestToDoctorBtn').addEventListener('click', () => {
      if (latestCalc && latestCalc.singleRes.decks[0]) {
        state.doctorSlotIds = latestCalc.singleRes.decks[0].cards.map(x => x.card.id);
        recalculate();
      }
    });
    document.getElementById('clearDoctorBtn').addEventListener('click', () => {
      state.doctorSlotIds = ['', '', '', '', '', ''];
      recalculate();
    });

    // Lookup Table Filters
    ['skillSearchInput', 'skillTierSelect', 'skillCatSelect'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderSkillsTab);
    });
    ['cardSearchInput', 'cardRaritySelect', 'cardTypeSelect', 'cardOwnedOnlyCheck'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderCardsTab);
    });

    // Picker Modal
    document.getElementById('closePickerBtn').addEventListener('click', closePicker);
    document.getElementById('pickerModal').addEventListener('click', (ev) => { if (ev.target.id === 'pickerModal') closePicker(); });
    ['pickerSearchInput', 'pickerTypeSelect', 'pickerOwnedOnly'].forEach(id => {
      document.getElementById(id).addEventListener(id.includes('Input') ? 'input' : 'change', renderPickerList);
    });

    initCsvModal();
  }

  function populateFriendDropdown() {
    const sel = document.getElementById('friendSelect');
    const friends = db.cards
      .filter(c => (c.type === '友人' || c.type === '團隊') && c.rarity === 'SSR')
      .sort((a, b) => (b.twDate || '').localeCompare(a.twDate || ''));
    sel.innerHTML = `<option value="">友人卡：不綁定（6 自由格）</option>` +
      friends.map(c => `<option value="${esc(c.id)}">友人卡：${esc(c.name)} [${esc(c.title)}]</option>`).join('');
    sel.value = friends.some(c => c.id === state.friendCardId) ? state.friendCardId : '';
  }

  function populateCharaDropdowns() {
    const opts = db.allCharacterNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    document.getElementById('extraExcludeSelect').innerHTML = `<option value="">＋ 排除其他種馬角色...</option>` + opts;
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
  }

  function syncQuickButtons() {
    document.querySelectorAll('#styleGroup .seg-btn').forEach(b => {
      b.classList.toggle('active-accent', Number(b.dataset.style) === state.style);
    });
    document.querySelectorAll('#sourceGroup .seg-btn').forEach(b => {
      const isBox = b.dataset.src === 'box';
      b.classList.toggle('active-accent', isBox === state.useBox);
    });
    document.querySelectorAll('#staminaGroup .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.stam === state.staminaMode);
    });
  }

  function renderExcludeChips() {
    const wrap = document.getElementById('quickCharaChips');
    const allShow = Array.from(new Set([...QUICK_LINEAGE_CHARAS, ...state.excludeCharaNames]));
    wrap.innerHTML = allShow.map(name => {
      const act = state.excludeCharaNames.includes(name);
      return `<button type="button" class="chip chip-btn ${act ? 'active' : ''}" data-excl="${esc(name)}">${act ? '✕ ' : ''}${esc(name)}</button>`;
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
      wrap.innerHTML = `<span class="text-muted" style="font-size:12px;">未設定</span>`;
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

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(b => {
      const act = b.dataset.tab === tabId;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', String(act));
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('hidden', p.id !== `tab-${tabId}`);
    });
    renderActiveTab();
  }

  // =========================================================================
  // Renderers
  // =========================================================================
  function renderAll() {
    if (!latestCalc) return;
    document.getElementById('dataMetaBadge').textContent = `0 Token・台服至 ${db.latestTwDate}`;
    document.getElementById('tabBoxCount').textContent = String(ownedCardIds.size);
    document.getElementById('srcBoxBtn').textContent = `我的卡庫 (${ownedCardIds.size})`;
    syncQuickButtons();

    // Quiet 1-line summary
    const fCard = state.friendCardId ? db.cardById.get(state.friendCardId) : null;
    const stamLabel = { abundant: '耐力充裕', normal: '耐力剛好', tight: '高耐需' }[state.staminaMode];
    const parts = [
      `友人：${fCard ? fCard.name : '無'}`,
      stamLabel,
      state.innateSkills.length ? `自帶降權 ${state.innateSkills.length} 技` : '無自帶降權',
      state.excludeCharaNames.length ? `排除：${state.excludeCharaNames.join('、')}` : null,
      state.useBox ? (state.allowBorrow ? '卡庫＋1租借格' : '純自備卡庫') : null,
    ].filter(Boolean);
    document.getElementById('activeSummaryLine').innerHTML = parts
      .map(p => `<span>${esc(p)}</span>`)
      .join('<span class="summary-dot">·</span>');

    // Pinned inline
    const pinWrap = document.getElementById('pinnedInlineWrap');
    if (state.pinnedSkills.length) {
      pinWrap.classList.remove('hidden');
      document.getElementById('pinnedChips').innerHTML = state.pinnedSkills.map(sk =>
        `<button type="button" class="chip chip-btn chip-pin" data-unpin="${esc(sk)}">✕ ${esc(sk)}</button>`
      ).join('');
      document.querySelectorAll('#pinnedChips button').forEach(b => {
        b.addEventListener('click', () => togglePinSkill(b.dataset.unpin));
      });
    } else {
      pinWrap.classList.add('hidden');
    }

    document.getElementById('calcSpeedHint').textContent =
      `有效白技 ${latestCalc.skillEval.scoredList.length} 項 · 避坑 ${latestCalc.skillEval.trapList.length} 項 · ${latestCalc.elapsedMs} ms`;

    renderActiveTab();
  }

  function renderActiveTab() {
    if (state.activeTab === 'decks') renderDecksTab();
    else if (state.activeTab === 'box') renderBoxTab();
    else if (state.activeTab === 'doctor') renderDoctorTab();
    else if (state.activeTab === 'lookup') {
      if (state.lookupMode === 'skills') renderSkillsTab();
      else renderCardsTab();
    }
  }

  // -------------------------------------------------------------------------
  // Tab 1: Recommended Decks (Clean Primary + Collapsible Alternatives)
  // -------------------------------------------------------------------------
  function renderTile(ce, borrowedIds) {
    const c = ce.card;
    const isFriend = c.type === '友人' || c.type === '團隊';
    const isBorrowed = borrowedIds && borrowedIds.includes(c.id);
    const isOwned = ownedCardIds.has(c.id);

    // Show ONLY top 3 key skills per card to stay ultra clean!
    const topHints = ce.goodHints.slice(0, 3);
    const extraEvt = ce.goodEvents.find(e => !e.alreadyHint);

    const statusBadge = isBorrowed
      ? `<span class="badge-soft badge-amber">租借</span>`
      : (isOwned
          ? `<span class="badge-soft badge-emerald">已擁有</span>`
          : `<span class="tabular">${isFriend ? '劇本' : `${ce.hitCount}/${ce.poolSize}`}</span>`);

    return `
      <div class="support-tile ${isBorrowed ? 'is-borrowed' : ''}" title="${esc(c.fullName)}｜靈感Lv+${c.stats.hintLv} 靈感率+${c.stats.hintRate}%">
        <div class="type-bar bar-${esc(c.type)}"></div>
        <div class="tile-top">
          <span class="tile-type-label"><span class="type-dot dot-${esc(c.type)}"></span>${esc(c.type)} ${esc(c.rarity)}</span>
          ${statusBadge}
        </div>
        <div>
          <div class="tile-name">${esc(c.name)}</div>
          <div class="tile-sub">${esc(c.title)}</div>
        </div>
        <div class="tile-skills">
          ${topHints.map(h => `<div class="tile-sk ${h.tier === 'T0' ? 't0' : ''}"><span>${esc(h.name)}</span></div>`).join('')}
          ${extraEvt ? `<div class="tile-sk evt"><span>事：${esc(extraEvt.white)}${extraEvt.isGold ? ' ★' : ''}</span></div>` : ''}
          ${!topHints.length && !extraEvt ? `<div class="tile-sk text-muted"><span>劇本強化／事件</span></div>` : ''}
        </div>
      </div>
    `;
  }

  function renderDeckCard(deck, title, isPrimary, coreTotal) {
    const idsStr = deck.cards.map(x => x.card.id).join(',');
    const hitText = deck.hitCores.map(sk => {
      const src = deck.skillSources.get(sk.name);
      const tag = src && src.hintCount >= 2 ? `×${src.hintCount}` : (src && src.evtGold ? '★' : '');
      return `${sk.name}${tag}`;
    }).join('、');

    return `
      <article class="card-panel ${isPrimary ? 'primary-deck' : ''}" style="margin-bottom:14px;">
        <div class="section-head" style="margin-bottom:14px;">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <strong style="font-size:15px;">${esc(title)}</strong>
            <span class="badge-soft badge-emerald tabular">核心 ${deck.hitCores.length} / ${coreTotal}</span>
            <span class="badge-soft badge-muted tabular">總分 ${deck.total} · ${deck.coveredSkillCount} 種白技</span>
          </div>
          <button type="button" class="btn btn-xs btn-ghost send-doctor-btn" data-ids="${esc(idsStr)}">帶入體檢</button>
        </div>

        <div class="deck-grid">
          ${deck.cards.map(ce => renderTile(ce, deck.borrowedIds)).join('')}
        </div>

        <div class="deck-footer">
          <div class="cov-row">
            <span class="cov-label text-emerald">已涵蓋核心</span>
            <span style="color:var(--text-secondary); line-height:1.6;">${esc(hitText) || '無'}</span>
          </div>
          ${deck.missCores.length ? `
            <div class="cov-row">
              <span class="cov-label text-rose">未涵蓋核心</span>
              <div class="chip-wrap">
                ${deck.missCores.map(sk =>
                  `<button type="button" class="miss-btn pin-trigger-btn" data-pin="${esc(sk.name)}" title="點擊釘選必拿，立即重算">＋ ${esc(sk.name)}</button>`
                ).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </article>
    `;
  }

  function renderDecksTab() {
    const container = document.getElementById('decksContainer');
    const { skillEval, singleRes, dualRes } = latestCalc;
    const coreTotal = skillEval.coreTargets.length;

    if (state.deckViewMode === 'single') {
      if (!singleRes.decks.length) {
        container.innerHTML = `<div class="card-panel" style="text-align:center; padding:40px; color:var(--text-secondary);">${esc(singleRes.warning || '目前卡庫內沒有足夠的可用支援卡。')}</div>`;
        return;
      }
      const primary = singleRes.decks[0];
      const alts = singleRes.decks.slice(1);
      let html = '';
      if (singleRes.warning) {
        html += `<div class="card-panel" style="margin-bottom:14px; padding:12px 16px; border-color:rgba(245,158,11,0.4); color:#fcd34d; font-size:13px;">${esc(singleRes.warning)}</div>`;
      }
      html += renderDeckCard(primary, '最佳推薦配卡 #1', true, coreTotal);
      if (alts.length) {
        html += `
          <details class="alt-decks-details">
            <summary>
              <span>展開其他 ${alts.length} 套備選配卡（分數相近的替代組合）</span>
              <span style="font-size:12px; color:var(--text-muted);">點擊展開</span>
            </summary>
            ${alts.map((d, i) => renderDeckCard(d, `備選配卡 #${i + 2}`, false, coreTotal)).join('')}
          </details>
        `;
      }
      container.innerHTML = html;
    } else {
      if (!dualRes || !dualRes.deckA) {
        container.innerHTML = `<div class="card-panel" style="text-align:center; padding:40px; color:var(--text-secondary);">卡片數量不足，無法產生左右互補配卡。</div>`;
        return;
      }
      let html = `
        <div class="card-panel" style="margin-bottom:16px;">
          <div class="section-head" style="margin-bottom:10px;">
            <strong>左右家系合體覆蓋總覽</strong>
            <div style="display:flex; gap:8px;">
              <span class="badge-soft badge-emerald tabular">聯集核心 ${dualRes.unionCoreHitCount} / ${dualRes.totalCoreCount}</span>
              <span class="badge-soft badge-muted tabular">共 ${dualRes.unionCoveredCount} 種有效白技</span>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="cov-row">
              <span class="cov-label text-amber">雙邊疊加</span>
              <span style="color:var(--text-primary);">${esc(dualRes.overlapCores.map(s => s.name).join('、')) || '無'}</span>
            </div>
            <div class="cov-row">
              <span class="cov-label text-emerald">左／右補強</span>
              <span style="color:var(--text-secondary);">左獨有：${esc(dualRes.onlyACores.map(s => s.name).join('、') || '無')} ｜ 右獨有：${esc(dualRes.onlyBCores.map(s => s.name).join('、') || '無')}</span>
            </div>
            ${dualRes.unionMissCores.length ? `
              <div class="cov-row">
                <span class="cov-label text-rose">皆未涵蓋</span>
                <div class="chip-wrap">${dualRes.unionMissCores.map(s => `<button type="button" class="miss-btn pin-trigger-btn" data-pin="${esc(s.name)}">＋ ${esc(s.name)}</button>`).join('')}</div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
      html += renderDeckCard(dualRes.deckA, `左家系 A（避開：${state.dualLeft || '無'}）`, true, dualRes.totalCoreCount);
      if (dualRes.deckB) {
        html += renderDeckCard(dualRes.deckB, `右家系 B 互補套（避開：${state.dualRight || '無'}）`, true, dualRes.totalCoreCount);
      }
      container.innerHTML = html;
    }

    container.querySelectorAll('.pin-trigger-btn').forEach(b => b.addEventListener('click', () => togglePinSkill(b.dataset.pin)));
    container.querySelectorAll('.send-doctor-btn').forEach(b => {
      b.addEventListener('click', () => {
        state.doctorSlotIds = b.dataset.ids.split(',');
        switchTab('doctor');
        recalculate();
      });
    });
  }

  // -------------------------------------------------------------------------
  // Tab 2: My Box (Clean Spacious Cards)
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

    if (sortBy === 'date') list = list.slice().sort((a, b) => (b.card.twDate || '').localeCompare(a.card.twDate || ''));
    else if (sortBy === 'owned') list = list.slice().sort((a, b) => Number(ownedCardIds.has(b.card.id)) - Number(ownedCardIds.has(a.card.id)) || b.totalScore - a.totalScore);
    return list;
  }

  function renderBoxTab() {
    const grid = document.getElementById('boxGrid');
    const list = getFilteredBoxCards();
    document.getElementById('boxSummaryBadge').textContent = `已選 ${ownedCardIds.size} 張`;

    if (!list.length) {
      grid.innerHTML = `<div class="card-panel" style="grid-column:1/-1; text-align:center; padding:36px; color:var(--text-muted);">沒有符合條件的支援卡。</div>`;
      return;
    }

    grid.innerHTML = list.map(ce => {
      const c = ce.card;
      const owned = ownedCardIds.has(c.id);
      const previewSkills = ce.goodHints.slice(0, 3).map(h => h.name).join(' · ');
      return `
        <div class="box-card ${owned ? 'owned' : ''}" data-card-id="${esc(c.id)}" role="checkbox" aria-checked="${owned}" tabindex="0">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <span class="tile-type-label" style="font-size:11.5px;">
              <span class="type-dot dot-${esc(c.type)}"></span>${esc(c.type)} ${esc(c.rarity)}
              <span class="text-muted tabular" style="margin-left:4px;">${ce.totalScore}分</span>
            </span>
            <div class="check-dot" aria-hidden="true">
              ${owned ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
            </div>
          </div>
          <div>
            <div class="tile-name">${esc(c.name)}</div>
            <div class="tile-sub">${esc(c.title)}</div>
          </div>
          <div style="font-size:11.5px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${esc(previewSkills || c.rawEvents.slice(0, 2).join(' · ') || '—')}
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
      el.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); toggle(); } });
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
        return `<div class="doctor-slot" data-slot="${idx}"><span class="text-muted" style="font-size:11.5px;">卡槽 ${idx + 1}</span><strong style="color:var(--text-secondary);">＋ 選卡</strong><span></span></div>`;
      }
      const c = ce.card;
      return `
        <div class="doctor-slot filled" data-slot="${idx}">
          <div class="type-bar bar-${esc(c.type)}"></div>
          <span class="tile-type-label" style="font-size:11px;"><span class="type-dot dot-${esc(c.type)}"></span>${esc(c.type)} ${esc(c.rarity)}</span>
          <div>
            <div class="tile-name">${esc(c.name)}</div>
            <div class="tile-sub">${esc(c.title)}</div>
          </div>
          <div class="text-muted tabular" style="font-size:11px;">命中 ${ce.hitCount}/${ce.poolSize} · ${ce.totalScore}分</div>
        </div>
      `;
    }).join('');

    slotsEl.querySelectorAll('.doctor-slot').forEach(el => {
      el.addEventListener('click', () => openPicker(Number(el.dataset.slot)));
    });

    const reportEl = document.getElementById('doctorReport');
    const diag = latestCalc.doctorRes;
    if (!diag) {
      reportEl.innerHTML = `<div class="card-panel" style="text-align:center; padding:36px; color:var(--text-muted);">點擊上方卡槽選擇 6 張支援卡即可開始體檢。</div>`;
      return;
    }

    const { current, dilutionWarnings, swapSuggestions } = diag;
    const coreTotal = latestCalc.skillEval.coreTargets.length;

    reportEl.innerHTML = `
      <div class="card-panel" style="margin-bottom:14px;">
        <div class="section-head" style="margin-bottom:12px;">
          <strong>體檢結果</strong>
          <div style="display:flex; gap:8px;">
            <span class="badge-soft badge-emerald tabular">核心 ${current.hitCores.length} / ${coreTotal}</span>
            <span class="badge-soft badge-muted tabular">總分 ${current.total} · ${current.coveredSkillCount} 種白技</span>
          </div>
        </div>

        <div class="cov-row" style="margin-bottom:10px;">
          <span class="cov-label text-rose">缺漏核心</span>
          <span style="color:#fda4af;">${esc(current.missCores.map(s => s.name).join('、')) || '全部核心已涵蓋！'}</span>
        </div>

        ${dilutionWarnings.length ? `
          <div style="margin-top:12px; padding:12px 14px; border-radius:10px; background:var(--rose-soft); border:1px solid rgba(244,63,94,0.25); font-size:12.5px; color:#fecdd3;">
            <strong style="display:block; margin-bottom:4px;">廢技稀釋提醒</strong>
            ${dilutionWarnings.map(w => `<div>• ${esc(w.card.fullName)}（有效 ${w.hitCount}/${w.poolSize}）：混入 ${esc(w.badSkills.join('、'))}</div>`).join('')}
          </div>
        ` : ''}
      </div>

      <div class="card-panel">
        <div class="section-head" style="margin-bottom:12px;">
          <strong>最划算的單格換卡建議</strong>
          <span style="font-size:12px; color:var(--text-muted);">${state.useBox ? '搜尋範圍：我的卡庫' : '搜尋範圍：全卡池'}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${swapSuggestions.length ? swapSuggestions.map(sw => `
            <div class="swap-row">
              <div>
                <div style="font-size:13.5px; margin-bottom:3px;">
                  <span class="badge-soft badge-emerald tabular" style="margin-right:6px;">+${sw.delta}</span>
                  換掉 <strong>${esc(sw.from.card.name)}</strong> [${esc(sw.from.card.title)}] → <strong class="text-emerald">${esc(sw.to.card.name)}</strong> [${esc(sw.to.card.title)}]
                </div>
                <div style="font-size:12px; color:var(--text-muted);">
                  新增：${esc(sw.gained.map(g => g.name).join('、') || '提升純度與靈感')}${sw.lost.length ? ` ｜ 失去：${esc(sw.lost.map(l => l.name).join('、'))}` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm apply-swap-btn" data-from="${esc(sw.from.card.id)}" data-to="${esc(sw.to.card.id)}">套用</button>
            </div>
          `).join('') : '<div style="color:var(--text-emerald); font-size:13px;">目前配卡已經接近最佳解！</div>'}
        </div>
      </div>
    `;

    reportEl.querySelectorAll('.apply-swap-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = state.doctorSlotIds.indexOf(btn.dataset.from);
        if (idx !== -1) { state.doctorSlotIds[idx] = btn.dataset.to; recalculate(); showToast('已套用替換'); }
      });
    });
  }

  // -------------------------------------------------------------------------
  // Tab 4: Skills & Cards Lookup
  // -------------------------------------------------------------------------
  function renderSkillsTab() {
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

    const wrap = document.getElementById('skillsTableContainer');
    if (!list.length) { wrap.innerHTML = `<div style="padding:32px; text-align:center; color:var(--text-muted);">沒有符合條件的技能。</div>`; return; }

    wrap.innerHTML = `
      <table class="clean-table">
        <thead>
          <tr><th>分級</th><th>白因子名稱</th><th>分類</th><th>評分</th><th>SP</th><th>評分依據</th><th></th></tr>
        </thead>
        <tbody>
          ${list.map(sk => {
            const pinned = state.pinnedSkills.includes(sk.name);
            const exp = state.expandedSkillId === sk.id;
            let detail = '';
            if (exp) {
              const hints = (db.hintCardIndex.get(sk.name) || []).filter(c => c.rarity !== 'R');
              const evts = (db.eventCardIndex.get(sk.name) || []).filter(x => x.card.rarity !== 'R');
              detail = `
                <tr><td colspan="7" style="background:var(--bg-input); padding:14px 16px; font-size:12px; color:var(--text-secondary);">
                  <div style="margin-bottom:8px;">${esc(sk.desc)}</div>
                  <div><strong>提示卡（${hints.length}）：</strong>${esc(hints.map(c => `${c.name}[${c.title}]`).join('、') || '無')}</div>
                  ${evts.length ? `<div style="margin-top:4px;"><strong>事件卡（${evts.length}）：</strong>${esc(evts.map(x => `${x.card.name}[${x.card.title}]→${x.raw}`).join('、'))}</div>` : ''}
                </td></tr>
              `;
            }
            return `
              <tr class="skill-row" data-sid="${esc(sk.id)}" style="cursor:pointer;">
                <td><span class="tier-pill tier-${esc(sk.tier)}">${sk.tier === 'INNATE' ? '自帶' : sk.tier === 'TRAP' ? '避坑' : sk.tier}</span></td>
                <td><strong>${esc(sk.name)}</strong></td>
                <td class="text-muted">${esc(sk.category)}</td>
                <td class="tabular"><strong>${sk.score.toFixed(1)}</strong></td>
                <td class="tabular text-muted">${sk.sp}</td>
                <td style="color:var(--text-secondary); font-size:12px;">${esc(sk.tags.join(' · '))}</td>
                <td style="text-align:right;">
                  ${sk.isTrap ? '' : `<button type="button" class="btn btn-xs ${pinned ? 'btn-primary' : 'btn-ghost'} pin-table-btn" data-pin="${esc(sk.name)}">${pinned ? '已釘選' : '釘選'}</button>`}
                </td>
              </tr>
              ${detail}
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.skill-row').forEach(tr => {
      tr.addEventListener('click', (ev) => {
        if (ev.target.closest('.pin-table-btn')) return;
        state.expandedSkillId = state.expandedSkillId === tr.dataset.sid ? null : tr.dataset.sid;
        renderSkillsTab();
      });
    });
    wrap.querySelectorAll('.pin-table-btn').forEach(b => b.addEventListener('click', () => togglePinSkill(b.dataset.pin)));
  }

  function renderCardsTab() {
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
    }).slice(0, 80);

    const wrap = document.getElementById('cardsTableContainer');
    wrap.innerHTML = `
      <table class="clean-table">
        <thead>
          <tr><th>#</th><th>支援卡</th><th>評分</th><th>命中率</th><th>靈感</th><th>核心有效技能</th><th>卡庫</th></tr>
        </thead>
        <tbody>
          ${list.map((ce, i) => {
            const c = ce.card;
            const owned = ownedCardIds.has(c.id);
            const skList = ce.goodHints.slice(0, 5).map(h => h.name).join('、');
            return `
              <tr>
                <td class="tabular text-muted">${i + 1}</td>
                <td>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span class="type-dot dot-${esc(c.type)}"></span>
                    <div><strong>${esc(c.name)}</strong> <span class="text-muted" style="font-size:12px;">[${esc(c.title)}]</span></div>
                  </div>
                </td>
                <td class="tabular"><strong class="text-emerald">${ce.totalScore}</strong></td>
                <td class="tabular text-muted">${ce.hitCount}/${ce.poolSize}</td>
                <td class="tabular text-muted" style="font-size:12px;">Lv+${c.stats.hintLv} / +${c.stats.hintRate}%</td>
                <td style="font-size:12px; color:var(--text-secondary);">${esc(skList)}</td>
                <td><button type="button" class="btn btn-xs ${owned ? 'btn-primary' : 'btn-ghost'} rank-own-btn" data-cid="${esc(c.id)}">${owned ? '已擁有' : '＋加入'}</button></td>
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
  // Picker & CSV Modals
  // -------------------------------------------------------------------------
  function openPicker(idx) {
    state.pickerSlotIdx = idx;
    document.getElementById('pickerTitle').textContent = `更換卡槽 #${idx + 1}`;
    document.getElementById('pickerSearchInput').value = '';
    document.getElementById('pickerModal').classList.add('open');
    renderPickerList();
    document.getElementById('pickerSearchInput').focus();
  }
  function closePicker() { document.getElementById('pickerModal').classList.remove('open'); }

  function renderPickerList() {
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
    }).slice(0, 50);

    const wrap = document.getElementById('pickerList');
    wrap.innerHTML = list.map(ce => {
      const c = ce.card;
      return `
        <button type="button" class="picker-item" data-pick="${esc(c.id)}">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="type-dot dot-${esc(c.type)}"></span>
            <div>
              <strong>${esc(c.name)}</strong> <span class="text-muted">[${esc(c.title)}]</span>
              <div style="font-size:11.5px; color:var(--text-muted);">${esc(ce.goodHints.slice(0, 4).map(h => h.name).join('、') || c.rawEvents.slice(0, 2).join('、'))}</div>
            </div>
          </div>
          <span class="tabular text-emerald" style="font-weight:700;">${ce.totalScore}分</span>
        </button>
      `;
    }).join('');
    wrap.querySelectorAll('.picker-item').forEach(b => {
      b.addEventListener('click', () => {
        if (state.pickerSlotIdx >= 0) { state.doctorSlotIds[state.pickerSlotIdx] = b.dataset.pick; closePicker(); recalculate(); }
      });
    });
  }

  function initCsvModal() {
    const modal = document.getElementById('csvModal');
    const statusEl = document.getElementById('csvUploadStatus');
    const applyBtn = document.getElementById('applyCsvBtn');
    const dlBtn = document.getElementById('downloadBundleBtn');
    const dz = document.getElementById('csvDropzone');

    document.getElementById('openCsvModalBtn').addEventListener('click', () => modal.classList.add('open'));
    document.getElementById('closeCsvModalBtn').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (ev) => { if (ev.target === modal) modal.classList.remove('open'); });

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
        if (forced === 'skills' || ('skill_id' in rows[0])) pendingSkillsCsv = rows;
        else if (forced === 'cards' || ('support_id' in rows[0])) pendingCardsCsv = rows;
        else { showToast('無法辨識欄位格式'); return; }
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
      populateFriendDropdown();
      populateCharaDropdowns();
      modal.classList.remove('open');
      recalculate();
      showToast(`已套用新版資料（${db.cards.length}張卡）`);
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
    const fmt = (d) => d.cards.map(ce => `${ce.card.type.slice(0, 1)}${ce.card.name}[${ce.card.title.slice(0, 4)}]${d.borrowedIds.includes(ce.card.id) ? '(租借)' : ''}`).join(' + ');

    const lines = [
      `【${trackName} ${gName}${t.distance}m ${rName}/${sName}/${wName}/${cName}｜${styleName} 種馬配卡速覽】`,
      state.useBox ? `※ 來源：我的卡庫（${ownedCardIds.size}張）${state.allowBorrow ? '＋1租借格' : ''}` : `※ 來源：台服全卡池（至 ${db.latestTwDate}）`,
      ``,
      `■ 核心白因子：${t0List}`,
      trapStr ? `■ 本場避坑技：${trapStr}` : '',
      ``,
      top1 ? `■ 最佳配卡 #1（核心 ${top1.hitCores.length}/${skillEval.coreTargets.length}）：\n  ${fmt(top1)}` : '',
      top2 ? `■ 備選配卡 #2（核心 ${top2.hitCores.length}/${skillEval.coreTargets.length}）：\n  ${fmt(top2)}` : '',
    ].filter(Boolean).join('\n');

    navigator.clipboard.writeText(lines).then(
      () => showToast('已複製速覽文字到剪貼簿！'),
      () => showToast('複製失敗，請確認剪貼簿權限')
    );
  }

  init();
  recalculate();
})();
