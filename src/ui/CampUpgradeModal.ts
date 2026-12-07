import { getArenaMapByStage } from '@/data/arenaMapData';
import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  DECK_PRESETS,
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_ORDER,
  ELEMENT_SYNERGY_PAIRS,
  SUPPORT_UNIT_SPECS,
  SYNERGY_LINK_SPECS,
  TURRET_ELEMENT_MAP,
  computeSynergyLinkTier,
  computeSynergyScale,
  getEnemyStageSynergySpec,
  getHeroSynergyCodexDetail,
  getStageEnemyScout,
  type CharacterId,
  type DeckPresetSpec,
  type ElementType,
  type SupportCharacterId,
} from '@/data/rosterSynergyData';
import type { ArenaSaveStateV3, ChestOpenOutcome, WagonTurretType } from '@/data/saveStore';
import {
  CHARACTER_DISPLAY_META,
  CHARACTER_ORDER,
  GEAR_RARITY_META,
  MAX_STAR_TIER,
  MAX_UPGRADE_LEVEL,
  type ChestTier,
} from '@/data/upgradeItemData';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import {
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeSquadCombatPower,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import { computeWagonMaxHp, computeWagonSpeed } from '@/systems/WagonController';
import { createWuXingPentagonWidget, type WuXingWheelViewMode } from './WuXingPentagonSvg';

export type CampTabId = 'FORMATION' | 'WAGON' | 'SQUAD' | 'SYNERGY';

export interface CampUpgradeCallbacks {
  onDepartMatch: () => void;
  onCloseCamp: () => void;
  onUpgradeArmor: () => boolean;
  onUpgradeEngine: () => boolean;
  onUpgradeTurret: (type: WagonTurretType) => boolean;
  onEquipTurret: (type: WagonTurretType) => boolean;
  onUpgradeHeroLevel: (id: CharacterId) => boolean;
  onPromoteHeroStar: (id: CharacterId) => boolean;
  onOpenChest: (tier: ChestTier) => ChestOpenOutcome;
  onClaimFreeChest: () => boolean;
  onActivateDiscount: () => boolean;
  onPromoteChestViaAd: (fromTier: 'common' | 'rare') => boolean;
  onSwapSquadMember: (slotIndex: number, mercId: SupportCharacterId) => boolean;
  onApplyDeckPreset: (presetId: DeckPresetSpec['id']) => void;
}

/**
 * Full-Viewport 4-Tab Camp & Expedition Hub:
 * 1) FORMATION (4-slot roster swap + presets + interactive Wu Xing Pentagon)
 * 2) WAGON (Armor, Engine, 3 Element Turrets + Equip)
 * 3) SQUAD (8-Hero level/star/gear + Chests)
 * 4) SYNERGY (Bidirectional Sangsaeng + Star Counter Matrix + Link Codex)
 */
export class CampUpgradeModal {
  private readonly overlayEl: HTMLElement;
  private readonly callbacks: CampUpgradeCallbacks;
  private readonly cleanups: Array<() => void> = [];

  private activeTab: CampTabId = 'WAGON';
  private selectedSlotIdx = 0;
  private wheelViewMode: WuXingWheelViewMode = 'SYNERGY';
  private selectedWheelElement: ElementType | null = null;
  private selectedCodexChar: CharacterId = 'kasim';
  private feedbackText = '마차와 8인 원정대를 강화하고 5원소 오행 상생·상극 조합을 맞춰보세요!';

  private readonly goldEl: HTMLElement;
  private readonly gearsEl: HTMLElement;
  private readonly platesEl: HTMLElement;
  private readonly tomesEl: HTMLElement;
  private readonly stageBadgeEl: HTMLElement;
  private readonly cpBadgeEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;

  private readonly tabButtons = new Map<CampTabId, HTMLButtonElement>();
  private readonly btnAdDiscount: HTMLButtonElement;
  private readonly panelFormation: HTMLElement;
  private readonly panelWagon: HTMLElement;
  private readonly panelSquad: HTMLElement;
  private readonly panelSynergy: HTMLElement;

  private lastState: ArenaSaveStateV3 | null = null;
  private lastRenderedState: ArenaSaveStateV3 | null = null;
  private lastRenderedTab: CampTabId | null = null;
  private lastRenderedFeedback: string | null = null;

  constructor(containerEl: HTMLElement, callbacks: CampUpgradeCallbacks) {
    this.callbacks = callbacks;

    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-camp-overlay hidden';
    overlay.dataset.testid = 'camp-upgrade-modal';
    this.overlayEl = overlay;

    const modal = document.createElement('div');
    modal.className = 'camp-modal-shell';

    // Top Header: Currencies + Stage + Depart / Close
    const header = document.createElement('div');
    header.className = 'camp-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'camp-title-group';
    const title = document.createElement('h2');
    title.className = 'camp-heading';
    title.textContent = '원정대 정비소';
    const stageBadge = document.createElement('span');
    stageBadge.className = 'camp-stage-badge';
    stageBadge.dataset.testid = 'camp-stage-badge';
    this.stageBadgeEl = stageBadge;
    const cpBadge = document.createElement('span');
    cpBadge.className = 'camp-cp-pill';
    cpBadge.dataset.testid = 'camp-cp-badge';
    this.cpBadgeEl = cpBadge;
    titleGroup.append(title, stageBadge, cpBadge);

    const resourceRow = document.createElement('div');
    resourceRow.className = 'camp-resources';

    const makeResPill = (testId: string, label: string): HTMLElement => {
      const pill = document.createElement('span');
      pill.className = 'camp-res-pill';
      pill.dataset.testid = testId;
      pill.textContent = `${label}: 0`;
      resourceRow.appendChild(pill);
      return pill;
    };

    this.goldEl = makeResPill('camp-gold', '금화');
    this.gearsEl = makeResPill('camp-gears', '태엽');
    this.platesEl = makeResPill('camp-plates', '강철판');
    this.tomesEl = makeResPill('camp-tomes', '교본');

    const headerActions = document.createElement('div');
    headerActions.className = 'camp-header-actions';

    const discountBtn = document.createElement('button');
    discountBtn.type = 'button';
    discountBtn.className = 'camp-mini-btn camp-ad-btn';
    discountBtn.dataset.testid = 'btn-ad-discount';
    discountBtn.textContent = '30% 할인 (광고)';
    const onDiscount = () => {
      const ok = this.callbacks.onActivateDiscount();
      this.feedbackText = ok
        ? '다음 강화 금화 30% 할인 활성화!'
        : '이미 강화 30% 할인이 적용 중입니다.';
      if (this.lastState) this.renderCurrentState();
    };
    discountBtn.addEventListener('click', onDiscount);
    this.cleanups.push(() => discountBtn.removeEventListener('click', onDiscount));
    this.btnAdDiscount = discountBtn;

    const departBtn = document.createElement('button');
    departBtn.type = 'button';
    departBtn.className = 'arena-primary-btn camp-small-btn';
    departBtn.dataset.testid = 'btn-camp-depart';
    departBtn.textContent = '전장 출전';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'arena-secondary-btn camp-small-btn';
    closeBtn.dataset.testid = 'btn-camp-close';
    closeBtn.textContent = '닫기';

    const onDepart = () => this.callbacks.onDepartMatch();
    const onClose = () => this.callbacks.onCloseCamp();
    departBtn.addEventListener('click', onDepart);
    closeBtn.addEventListener('click', onClose);
    this.cleanups.push(() => {
      departBtn.removeEventListener('click', onDepart);
      closeBtn.removeEventListener('click', onClose);
    });

    headerActions.append(discountBtn, departBtn, closeBtn);
    header.append(titleGroup, resourceRow, headerActions);

    // Tab Strip + Feedback
    const navBar = document.createElement('div');
    navBar.className = 'camp-nav-bar';
    const tabGroup = document.createElement('div');
    tabGroup.className = 'camp-tabs';

    const addTab = (id: CampTabId, testId: string, label: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-tab-btn';
      btn.dataset.testid = testId;
      btn.textContent = label;
      const onClick = () => {
        this.activeTab = id;
        this.renderCurrentState();
      };
      btn.addEventListener('click', onClick);
      this.cleanups.push(() => btn.removeEventListener('click', onClick));
      this.tabButtons.set(id, btn);
      tabGroup.appendChild(btn);
    };

    addTab('FORMATION', 'camp-tab-formation', '출전 편성 · 오행도');
    addTab('WAGON', 'camp-tab-wagon', '마차 3파츠');
    addTab('SQUAD', 'camp-tab-squad', '8인 대원 · 상자');
    addTab('SYNERGY', 'camp-tab-synergy', '오행 상생·상극 도감');

    const feedback = document.createElement('span');
    feedback.className = 'camp-feedback';
    feedback.dataset.testid = 'camp-feedback-msg';
    this.feedbackEl = feedback;

    navBar.append(tabGroup, feedback);

    // Body Panels
    const body = document.createElement('div');
    body.className = 'camp-body';

    this.panelFormation = document.createElement('div');
    this.panelFormation.className = 'camp-panel camp-panel-formation hidden';
    this.panelFormation.dataset.testid = 'camp-formation-panel';

    this.panelWagon = document.createElement('div');
    this.panelWagon.className = 'camp-panel camp-panel-wagon';
    this.panelWagon.dataset.testid = 'camp-panel-wagon';

    this.panelSquad = document.createElement('div');
    this.panelSquad.className = 'camp-panel camp-panel-squad hidden';
    this.panelSquad.dataset.testid = 'camp-panel-squad';

    this.panelSynergy = document.createElement('div');
    this.panelSynergy.className = 'camp-panel camp-panel-synergy hidden';
    this.panelSynergy.dataset.testid = 'camp-panel-synergy';

    body.append(this.panelFormation, this.panelWagon, this.panelSquad, this.panelSynergy);
    modal.append(header, navBar, body);
    overlay.appendChild(modal);
    containerEl.appendChild(overlay);
  }

  public setActiveTab(tab: CampTabId): void {
    this.activeTab = tab;
    this.lastRenderedTab = null;
    if (this.lastState && !this.overlayEl.classList.contains('hidden')) {
      this.renderCurrentState();
    }
  }

  public setVisible(visible: boolean, state?: ArenaSaveStateV3): void {
    const wasHidden = this.overlayEl.classList.contains('hidden');
    this.overlayEl.classList.toggle('hidden', !visible);
    if (visible && state) {
      if (wasHidden) {
        this.lastRenderedState = null;
      }
      this.sync(state);
    }
  }

  public sync(state: ArenaSaveStateV3): void {
    this.lastState = state;
    if (this.overlayEl.classList.contains('hidden')) return;
    if (
      this.lastRenderedState === state &&
      this.lastRenderedTab === this.activeTab &&
      this.lastRenderedFeedback === this.feedbackText
    ) {
      return;
    }
    this.renderCurrentState();
  }

  private renderCurrentState(): void {
    const s = this.lastState;
    if (!s) return;

    this.lastRenderedState = s;
    this.lastRenderedTab = this.activeTab;
    this.lastRenderedFeedback = this.feedbackText;

    this.stageBadgeEl.textContent = `Stage ${s.matchStats.currentStage} (${s.matchStats.winsCount}승)`;
    this.cpBadgeEl.textContent = `전투력 ${computeSquadCombatPower(s)}`;
    this.goldEl.textContent = `금화 ${s.currencies.gold}`;
    this.gearsEl.textContent = `태엽 ${s.currencies.gears}`;
    this.platesEl.textContent = `강철판 ${s.currencies.steelPlates}`;
    this.tomesEl.textContent = `교본 ${s.currencies.trainingTomes}`;
    this.feedbackEl.textContent = this.feedbackText;
    this.btnAdDiscount.disabled = s.matchStats.discountActive;
    this.btnAdDiscount.textContent = s.matchStats.discountActive
      ? '30% 할인 적용중'
      : '30% 할인 (광고)';

    this.tabButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === this.activeTab);
    });
    this.panelFormation.classList.toggle('hidden', this.activeTab !== 'FORMATION');
    this.panelWagon.classList.toggle('hidden', this.activeTab !== 'WAGON');
    this.panelSquad.classList.toggle('hidden', this.activeTab !== 'SQUAD');
    this.panelSynergy.classList.toggle('hidden', this.activeTab !== 'SYNERGY');

    if (this.activeTab === 'FORMATION') this.renderFormationTab(s);
    else if (this.activeTab === 'WAGON') this.renderWagonTab(s);
    else if (this.activeTab === 'SQUAD') this.renderSquadTab(s);
    else this.renderSynergyTab(s);
  }

  private pickHeroForElement(
    el: ElementType,
    activeSquadIds: readonly SupportCharacterId[]
  ): CharacterId {
    if (el === 'SUN') return 'kasim';
    for (const id of activeSquadIds) {
      if (CHARACTER_ELEMENT_MAP[id] === el) return id;
    }
    for (const id of ALL_MERCENARY_ORDER) {
      if (CHARACTER_ELEMENT_MAP[id] === el) return id;
    }
    return 'kasim';
  }

  private buildInteractiveSynergyDrawer(s: ArenaSaveStateV3, testId: string): HTMLElement {
    const detail = getHeroSynergyCodexDetail(
      this.selectedCodexChar,
      s.activeSquadIds,
      s.wagon.equippedTurret
    );
    const nextMap = getArenaMapByStage(s.matchStats.currentStage);
    const nextEnemySpec = getEnemyStageSynergySpec(nextMap.id, s.matchStats.currentStage);

    const elMeta = ELEMENT_META[detail.element];
    const strongMeta = ELEMENT_META[detail.strongAgainst];
    const weakMeta = ELEMENT_META[detail.weakAgainst];
    const enemyCoreMeta = ELEMENT_META[nextEnemySpec.coreElement];

    const drawer = document.createElement('div');
    drawer.className = 'camp-synergy-detail-drawer';
    drawer.dataset.testid = testId;
    drawer.style.setProperty('--el-color', elMeta.colorHex);

    const head = document.createElement('div');
    head.className = 'camp-drawer-head';

    const heroGroup = document.createElement('div');
    heroGroup.className = 'camp-drawer-hero';
    heroGroup.innerHTML = `
      <img class="camp-hero-portrait" src="./assets/characters/${detail.charId}.png" alt="${detail.charName}" />
      <div>
        <div class="camp-drawer-title">${elMeta.icon} ${detail.charName} · ${elMeta.name}(${elMeta.hanja}) 3계층 상생</div>
        <div class="camp-drawer-counter-row">
          <span class="camp-drawer-matchup is-strong">유리: ${strongMeta.icon}${strongMeta.name} (+30%)</span>
          <span class="camp-drawer-matchup is-weak">불리: ${weakMeta.icon}${weakMeta.name} (-15%)</span>
          ${
            detail.element === nextEnemySpec.counterElement
              ? `<span class="camp-drawer-matchup is-core-counter">다음 Stage 적 ${enemyCoreMeta.icon}코어 카운터! +30%</span>`
              : `<span class="camp-drawer-matchup">다음 적 코어: ${enemyCoreMeta.icon}${nextEnemySpec.coreLabel}</span>`
          }
        </div>
      </div>
    `;

    const chipPool: CharacterId[] =
      testId === 'camp-codex-detail'
        ? ['kasim', ...ALL_MERCENARY_ORDER]
        : CHARACTER_ORDER.filter((id) => CHARACTER_ELEMENT_MAP[id] === detail.element);
    const selectorRow = document.createElement('div');
    selectorRow.className = 'camp-drawer-hero-chips';
    for (const cid of chipPool) {
      const cMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[cid]];
      const cName = cid === 'kasim' ? '카심' : SUPPORT_UNIT_SPECS[cid].name;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className =
        cid === this.selectedCodexChar ? 'camp-mini-btn is-active' : 'camp-mini-btn';
      chip.dataset.testid = `${testId}-hero-${cid}`;
      chip.textContent = `${cMeta.icon} ${cName}`;
      chip.addEventListener('click', () => {
        this.selectedCodexChar = cid;
        this.selectedWheelElement = CHARACTER_ELEMENT_MAP[cid];
        if (this.lastState) this.renderCurrentState();
      });
      selectorRow.appendChild(chip);
    }

    head.append(heroGroup, selectorRow);

    const tiersGrid = document.createElement('div');
    tiersGrid.className = 'camp-drawer-tiers';

    // Tier 1: Solo Resonance
    const tier1 = document.createElement('div');
    tier1.className = 'camp-drawer-tier-card';
    tier1.innerHTML = `
      <div class="camp-drawer-tier-head">
        <strong>1인기 · ${detail.solo.name}</strong>
        <span class="camp-codex-status ${detail.soloFulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">${detail.soloFulfilled ? '[충족]' : '[미충족]'}</span>
      </div>
      <div class="camp-drawer-tier-cond">${detail.solo.conditionDesc}</div>
      <div class="camp-drawer-tier-eff">${detail.solo.effectDesc}</div>
    `;

    // Tier 2: Pair Links
    const tier2 = document.createElement('div');
    tier2.className = 'camp-drawer-tier-card';
    const anyPairFulfilled = detail.pairs.some((p) => p.fulfilled);
    const pairsHtml = detail.pairs
      .map(
        (p) => `
          <div class="camp-drawer-pair-item">
            <span style="color:${p.spec.colorHex};font-weight:800">${p.spec.name}</span>
            <span class="camp-codex-status ${p.fulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">${p.fulfilled ? '[충족]' : '[미충족]'}</span>
            <div class="camp-drawer-tier-cond">파트너: ${p.partnerNames.length > 0 ? p.partnerNames.join(', ') : '미편성'}</div>
            <div class="camp-drawer-tier-eff">${p.spec.effectDesc}</div>
          </div>
        `
      )
      .join('');
    tier2.innerHTML = `
      <div class="camp-drawer-tier-head">
        <strong>2인기 · 오행 합동 링크</strong>
        <span class="camp-codex-status ${anyPairFulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">${anyPairFulfilled ? '[충족]' : '[미충족]'}</span>
      </div>
      ${pairsHtml}
    `;

    // Tier 3: Formation Combo [태양 오행진]
    const tier3 = document.createElement('div');
    tier3.className = 'camp-drawer-tier-card';
    tier3.innerHTML = `
      <div class="camp-drawer-tier-head">
        <strong>3~5인기 · [${detail.formation.name}]</strong>
        <span class="camp-codex-status ${detail.formationFulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">${detail.formationFulfilled ? '[충족]' : '[미충족]'}</span>
      </div>
      <div class="camp-drawer-tier-cond">${detail.formation.minElements}원소 이상 출전 시 게이지 충전 · 자동/수동 발동</div>
      <div class="camp-drawer-tier-eff">${detail.formation.desc}</div>
    `;

    tiersGrid.append(tier1, tier2, tier3);
    drawer.append(head, tiersGrid);
    return drawer;
  }

  private renderFormationTab(s: ArenaSaveStateV3): void {
    this.panelFormation.innerHTML = '';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);
    const scout = getStageEnemyScout(s.matchStats.currentStage);
    const nextMap = getArenaMapByStage(s.matchStats.currentStage);
    const nextEnemySpec = getEnemyStageSynergySpec(nextMap.id, s.matchStats.currentStage);

    const layout = document.createElement('div');
    layout.className = 'camp-formation-layout';

    // Left Column: Interactive SVG Wu Xing Pentagon + Resonance Summary + Enemy Scout
    const wheelCol = document.createElement('div');
    wheelCol.className = 'camp-formation-wheel-col';

    const modeBar = document.createElement('div');
    modeBar.className = 'camp-wheel-mode-bar';

    const btnSynergyMode = document.createElement('button');
    btnSynergyMode.type = 'button';
    btnSynergyMode.className =
      this.wheelViewMode === 'SYNERGY' ? 'camp-mini-btn is-active' : 'camp-mini-btn';
    btnSynergyMode.dataset.testid = 'btn-wheel-synergy';
    btnSynergyMode.textContent = '상생 보기';
    btnSynergyMode.addEventListener('click', () => {
      this.wheelViewMode = 'SYNERGY';
      this.selectedWheelElement = null;
      this.renderFormationTab(s);
    });

    const btnCounterMode = document.createElement('button');
    btnCounterMode.type = 'button';
    btnCounterMode.className =
      this.wheelViewMode === 'COUNTER' ? 'camp-mini-btn is-active' : 'camp-mini-btn';
    btnCounterMode.dataset.testid = 'btn-wheel-counter';
    btnCounterMode.textContent = '상극 보기';
    btnCounterMode.addEventListener('click', () => {
      this.wheelViewMode = 'COUNTER';
      this.selectedWheelElement = null;
      this.renderFormationTab(s);
    });
    modeBar.append(btnSynergyMode, btnCounterMode);

    const wheelWidget = createWuXingPentagonWidget({
      compact: false,
      testId: 'camp-wuxing-wheel',
      onSelectElement: (el) => {
        this.selectedWheelElement = this.selectedWheelElement === el ? null : el;
        this.selectedCodexChar = this.pickHeroForElement(el, s.activeSquadIds);
        this.renderFormationTab(s);
      },
    });
    wheelWidget.sync({
      activePairs: preview.activePairs,
      presentElements: preview.presentElements,
      viewMode: this.wheelViewMode,
      selectedElement: this.selectedWheelElement,
      enemyCoreElement: nextEnemySpec.coreElement,
    });

    const summaryEl = document.createElement('div');
    summaryEl.className = 'camp-formation-summary';
    const atkPct = Math.round((preview.atkBonusMult - 1) * 100);
    const spdPct = Math.round((preview.speedBonusMult - 1) * 100);
    const drPct = Math.round(preview.dmgReduction * 100);
    if (this.selectedWheelElement) {
      const m = ELEMENT_META[this.selectedWheelElement];
      const beats = ELEMENT_META[ELEMENT_COUNTER_MAP[this.selectedWheelElement]];
      summaryEl.innerHTML = `<strong>${m.icon} ${m.name}(${m.hanja}) 선택</strong> · 상극 우위: <b>${beats.icon} ${beats.name}</b> (+30% 피해)`;
    } else {
      summaryEl.innerHTML = `<strong>오행 ${preview.uniqueElementCount}/5 공명</strong> · ATK +${atkPct}% · SPD +${spdPct}% · 피해감소 ${drPct}%`;
    }

    const scoutMini = document.createElement('div');
    scoutMini.className = 'camp-formation-scout';
    const leaderMeta = ELEMENT_META[scout.leaderElement];
    scoutMini.innerHTML = `
      <div><strong>다음 Stage ${scout.stage} 정찰:</strong> ${scout.leaderName} (${leaderMeta.icon} ${leaderMeta.name})</div>
      <div class="camp-scout-tip">${scout.hint}</div>
    `;

    wheelCol.append(modeBar, wheelWidget.svg, summaryEl, scoutMini);

    // Right Column: 4 Active Slots + Presets + 7-Mercenary Pool Bench + Interactive 3-Tier Codex Drawer
    const rosterCol = document.createElement('div');
    rosterCol.className = 'camp-formation-roster-col';

    // Active 5-Hero Bar (Kasim fixed + 4 selectable slots)
    const activeSlotsRow = document.createElement('div');
    activeSlotsRow.className = 'camp-active-slots';

    const kasimChip = document.createElement('button');
    kasimChip.type = 'button';
    kasimChip.className =
      this.selectedCodexChar === 'kasim'
        ? 'camp-slot-card is-fixed is-codex-focus'
        : 'camp-slot-card is-fixed';
    kasimChip.innerHTML = `
      <span class="camp-slot-tag">대장 고정 · ☀태양</span>
      <div class="camp-slot-hero">
        <img src="./assets/characters/kasim.png" alt="카심" />
        <strong>카심</strong>
      </div>
    `;
    kasimChip.addEventListener('click', () => {
      this.selectedCodexChar = 'kasim';
      this.selectedWheelElement = 'SUN';
      this.renderFormationTab(s);
    });
    activeSlotsRow.appendChild(kasimChip);

    for (let idx = 0; idx < s.activeSquadIds.length; idx++) {
      const mercId = s.activeSquadIds[idx];
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className =
        this.selectedSlotIdx === idx ? 'camp-slot-card is-selected' : 'camp-slot-card';
      slotBtn.dataset.testid = `formation-slot-${idx}`;
      slotBtn.style.setProperty('--el-color', elMeta.colorHex);
      slotBtn.innerHTML = `
        <span class="camp-slot-tag">슬롯 ${idx + 1} · ${elMeta.icon}${elMeta.name}</span>
        <div class="camp-slot-hero">
          <img src="./assets/characters/${mercId}.png" alt="${spec.name}" />
          <strong>${spec.name}</strong>
        </div>
      `;
      slotBtn.addEventListener('click', () => {
        this.selectedSlotIdx = idx;
        this.selectedCodexChar = mercId;
        this.selectedWheelElement = spec.element;
        this.feedbackText = `슬롯 ${idx + 1} (${spec.name}) 교체 대상 대기 중 — 아래 대원을 선택하세요.`;
        this.renderFormationTab(s);
      });
      activeSlotsRow.appendChild(slotBtn);
    }

    // Presets Bar
    const presetRow = document.createElement('div');
    presetRow.className = 'camp-preset-row';
    for (const preset of DECK_PRESETS) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'camp-mini-btn';
      pBtn.dataset.testid = `btn-preset-${preset.id}`;
      pBtn.textContent = preset.name;
      pBtn.title = preset.desc;
      pBtn.addEventListener('click', () => {
        this.callbacks.onApplyDeckPreset(preset.id);
        this.feedbackText = `[${preset.name}] 프리셋 적용 완료: ${preset.desc}`;
        if (this.lastState) this.renderCurrentState();
      });
      presetRow.appendChild(pBtn);
    }

    // 7-Mercenary Pool Grid
    const benchGrid = document.createElement('div');
    benchGrid.className = 'camp-bench-grid';
    for (const mercId of ALL_MERCENARY_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const deployedIdx = s.activeSquadIds.indexOf(mercId);
      const isDeployed = deployedIdx >= 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isDeployed ? 'camp-bench-card is-deployed' : 'camp-bench-card';
      btn.dataset.testid = `formation-merc-${mercId}`;
      btn.style.setProperty('--el-color', elMeta.colorHex);
      btn.innerHTML = `
        <img class="camp-hero-portrait" src="./assets/characters/${mercId}.png" alt="${spec.name}" />
        <div class="camp-bench-meta">
          <span class="camp-bench-name">${elMeta.icon} ${spec.name}</span>
          <span class="camp-bench-role">${spec.role}</span>
        </div>
        <span class="camp-bench-badge">${isDeployed ? `슬롯${deployedIdx + 1}` : '대기'}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectedCodexChar = mercId;
        this.selectedWheelElement = spec.element;
        const ok = this.callbacks.onSwapSquadMember(this.selectedSlotIdx, mercId);
        if (ok) {
          this.feedbackText = `슬롯 ${this.selectedSlotIdx + 1}에 ${spec.name}(${elMeta.icon} ${elMeta.name}) 편성 완료!`;
        }
        if (this.lastState) this.renderCurrentState();
      });
      benchGrid.appendChild(btn);
    }

    const detailDrawer = this.buildInteractiveSynergyDrawer(s, 'camp-synergy-detail');

    rosterCol.append(activeSlotsRow, presetRow, benchGrid, detailDrawer);
    layout.append(wheelCol, rosterCol);
    this.panelFormation.appendChild(layout);
  }

  private renderWagonTab(s: ArenaSaveStateV3): void {
    this.panelWagon.innerHTML = '';
    const discount = s.matchStats.discountActive;

    const makeCard = (
      title: string,
      lv: number,
      statLine: string,
      btnTestId: string,
      onUpgrade: () => boolean,
      turretType?: WagonTurretType
    ) => {
      const cost = computeWagonUpgradeCost(lv, discount);
      const canAfford =
        !cost.maxed &&
        s.currencies.gold >= cost.gold &&
        s.currencies.steelPlates >= cost.steelPlates;

      const card = document.createElement('div');
      card.className = 'camp-item-card';
      const elMeta = turretType ? ELEMENT_META[TURRET_ELEMENT_MAP[turretType]] : null;
      const elBadgeHtml = elMeta
        ? `<span class="camp-el-pill" style="border-color:${elMeta.colorHex};color:${elMeta.colorHex}">${elMeta.icon} ${elMeta.name}</span>`
        : '';

      card.innerHTML = `
        <div class="camp-card-title">${title} <span class="camp-lv-tag">Lv.${lv}</span></div>
        ${elBadgeHtml}
        <div class="camp-card-stat">${statLine}</div>
      `;

      const actions = document.createElement('div');
      actions.className = 'camp-card-actions';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-upgrade-btn';
      btn.dataset.testid = btnTestId;
      btn.disabled = !canAfford;
      btn.textContent = cost.maxed
        ? '최고 레벨'
        : cost.steelPlates > 0
          ? `강화 (${cost.gold}G + 판 ${cost.steelPlates})`
          : `강화 (${cost.gold}G)`;
      btn.addEventListener('click', () => {
        const ok = onUpgrade();
        this.feedbackText = ok ? `${title} 강화 성공! (Lv.${lv + 1})` : '재화가 부족합니다.';
        if (this.lastState) this.renderCurrentState();
      });
      actions.appendChild(btn);

      if (turretType) {
        const equipped = s.wagon.equippedTurret === turretType;
        const eqBtn = document.createElement('button');
        eqBtn.type = 'button';
        eqBtn.className = equipped ? 'camp-mini-btn is-active' : 'camp-mini-btn';
        eqBtn.dataset.testid = `btn-equip-turret-${turretType}`;
        eqBtn.disabled = equipped;
        eqBtn.textContent = equipped ? '장착중' : '장착하기';
        eqBtn.addEventListener('click', () => {
          const ok = this.callbacks.onEquipTurret(turretType);
          if (ok) {
            this.feedbackText = `${title} (${elMeta?.icon ?? ''} ${elMeta?.name ?? ''}) 장착 완료!`;
          }
          if (this.lastState) this.renderCurrentState();
        });
        actions.appendChild(eqBtn);
      }

      card.appendChild(actions);
      this.panelWagon.appendChild(card);
    };

    const curHp = computeWagonMaxHp(s.wagon.armorLv);
    const nextHp = computeWagonMaxHp(s.wagon.armorLv + 1);
    makeCard(
      '마차 장갑 내구도',
      s.wagon.armorLv,
      `HP ${curHp} → ${nextHp}`,
      'btn-upgrade-armor',
      () => this.callbacks.onUpgradeArmor()
    );

    const curSpd = Math.round(computeWagonSpeed(s.wagon.engineLv, 1, 1));
    const nextSpd = Math.round(computeWagonSpeed(s.wagon.engineLv + 1, 1, 1));
    makeCard(
      '다족 엔진',
      s.wagon.engineLv,
      `속도 ${curSpd} → ${nextSpd} px/s`,
      'btn-upgrade-engine',
      () => this.callbacks.onUpgradeEngine()
    );

    const turretSpecs: Array<{ type: WagonTurretType; name: string }> = [
      { type: 'HARPOON', name: '고대 작살포' },
      { type: 'LASER', name: '열선 레이저' },
      { type: 'MORTAR', name: '화염 박격포' },
    ];
    for (const t of turretSpecs) {
      const lv = s.wagon.turretLevels[t.type] ?? 1;
      makeCard(
        t.name,
        lv,
        `포탑 화력 Lv.${lv} → Lv.${lv + 1}`,
        `btn-upgrade-turret-${t.type}`,
        () => this.callbacks.onUpgradeTurret(t.type),
        t.type
      );
    }
  }

  private renderSquadTab(s: ArenaSaveStateV3): void {
    this.panelSquad.innerHTML = '';
    const discount = s.matchStats.discountActive;

    const heroGrid = document.createElement('div');
    heroGrid.className = 'camp-hero-grid';

    for (const id of CHARACTER_ORDER) {
      const meta = CHARACTER_DISPLAY_META[id];
      const elMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[id]];
      const isDeployed = id === 'kasim' || s.activeSquadIds.includes(id);
      const gear = s.squadGear[id];
      const star = s.starTiers[id] ?? 1;
      const lvCost = computeHeroLevelCost(gear.level, discount);
      const starCost = computeHeroPromoteCost(star);

      const canLv =
        !lvCost.maxed && gear.level < MAX_UPGRADE_LEVEL && s.currencies.gold >= lvCost.gold;
      const canStar =
        !starCost.maxed &&
        star < MAX_STAR_TIER &&
        s.currencies.gears >= starCost.gears &&
        s.currencies.trainingTomes >= starCost.tomes;

      const wMeta = GEAR_RARITY_META[gear.weaponRarity];
      const tMeta = GEAR_RARITY_META[gear.trinketRarity];

      const card = document.createElement('div');
      card.className = isDeployed ? 'camp-hero-card is-deployed' : 'camp-hero-card';
      card.dataset.testid = `camp-hero-${id}`;
      card.innerHTML = `
        <div class="camp-hero-head">
          <span class="camp-hero-identity">
            <img class="camp-hero-portrait" src="./assets/characters/${id}.png" alt="${meta.name}" />
            <strong>${meta.name}</strong>
          </span>
          <span class="camp-star-badge" data-testid="hero-star-${id}">${'★'.repeat(star)}</span>
        </div>
        <div class="camp-hero-meta">
          <span style="color:${elMeta.colorHex}">${elMeta.icon}${elMeta.name}</span> · ${meta.role} · <span data-testid="hero-lv-${id}">Lv.${gear.level}</span>
        </div>
        <div class="camp-hero-gear">
          <span style="color:${wMeta.colorHex}">무기:${wMeta.label}</span>
          <span style="color:${tMeta.colorHex}">장신구:${tMeta.label}</span>
        </div>
      `;

      const actions = document.createElement('div');
      actions.className = 'camp-hero-actions';

      const lvBtn = document.createElement('button');
      lvBtn.type = 'button';
      lvBtn.className = 'camp-mini-btn';
      lvBtn.dataset.testid = `btn-level-${id}`;
      lvBtn.disabled = !canLv;
      lvBtn.textContent = lvCost.maxed ? 'MAX' : `레벨업 ${lvCost.gold}G`;
      lvBtn.addEventListener('click', () => {
        const ok = this.callbacks.onUpgradeHeroLevel(id);
        this.feedbackText = ok ? `${meta.name} Lv.${gear.level + 1} 달성!` : '금화가 부족합니다.';
        if (this.lastState) this.renderCurrentState();
      });

      const promBtn = document.createElement('button');
      promBtn.type = 'button';
      promBtn.className = 'camp-mini-btn camp-promote-btn';
      promBtn.dataset.testid = `btn-promote-${id}`;
      promBtn.disabled = !canStar;
      promBtn.textContent = starCost.maxed
        ? '5★ MAX'
        : `승급 ${starCost.gears}태엽·${starCost.tomes}교본`;
      promBtn.addEventListener('click', () => {
        const ok = this.callbacks.onPromoteHeroStar(id);
        this.feedbackText = ok
          ? `${meta.name} ${star + 1}성 승급 완료! 상생 Tier 상승!`
          : '태엽 또는 교본이 부족합니다.';
        if (this.lastState) this.renderCurrentState();
      });

      actions.append(lvBtn, promBtn);
      card.appendChild(actions);
      heroGrid.appendChild(card);
    }

    // Chests Bar
    const chestBar = document.createElement('div');
    chestBar.className = 'camp-chest-bar';

    const addChestBtn = (tier: ChestTier, label: string) => {
      const count = s.currencies.unopenedChests[tier];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-mini-btn';
      btn.dataset.testid = `btn-open-chest-${tier}`;
      btn.disabled = count <= 0;
      btn.textContent = `${label} (${count})`;
      btn.addEventListener('click', () => {
        const res = this.callbacks.onOpenChest(tier);
        if (res.opened && res.targetChar && res.rarity) {
          const heroName = CHARACTER_DISPLAY_META[res.targetChar].name;
          const slotLabel = res.slot === 'weapon' ? '무기' : '장신구';
          const rarLabel = GEAR_RARITY_META[res.rarity].label;
          this.feedbackText = res.upgraded
            ? `${heroName} ${rarLabel} ${slotLabel} 장착 완료!`
            : `중복 장비(${heroName} ${rarLabel}) → 금화 +${res.refundGold}G 환급`;
        }
        if (this.lastState) this.renderCurrentState();
      });
      chestBar.appendChild(btn);
    };

    addChestBtn('common', '일반 상자');
    addChestBtn('rare', '희귀 상자');
    addChestBtn('legend', '전설 상자');

    const promoteFrom: 'common' | 'rare' | null =
      s.currencies.unopenedChests.common > 0
        ? 'common'
        : s.currencies.unopenedChests.rare > 0
          ? 'rare'
          : null;
    const adPromoteBtn = document.createElement('button');
    adPromoteBtn.type = 'button';
    adPromoteBtn.className = 'camp-mini-btn camp-ad-btn';
    adPromoteBtn.dataset.testid = 'btn-ad-promote-chest';
    adPromoteBtn.disabled = promoteFrom === null;
    adPromoteBtn.textContent =
      promoteFrom === 'common'
        ? '상자 승격: 일반→희귀 (광고)'
        : promoteFrom === 'rare'
          ? '상자 승격: 희귀→전설 (광고)'
          : '상자 승격 (상자 없음)';
    adPromoteBtn.addEventListener('click', () => {
      if (!promoteFrom) return;
      const ok = this.callbacks.onPromoteChestViaAd(promoteFrom);
      this.feedbackText = ok
        ? promoteFrom === 'common'
          ? '일반 상자 1개 → 희귀 상자로 즉시 승격!'
          : '희귀 상자 1개 → 전설 상자로 즉시 승격!'
        : '승격 가능한 상자가 없습니다.';
      if (this.lastState) this.renderCurrentState();
    });
    chestBar.appendChild(adPromoteBtn);

    const freeBtn = document.createElement('button');
    freeBtn.type = 'button';
    freeBtn.className = 'camp-mini-btn camp-free-btn';
    freeBtn.dataset.testid = 'btn-free-supply-chest';
    freeBtn.disabled = s.matchStats.dailyFreeChestsRemaining <= 0;
    freeBtn.textContent = `무료 보급 (${s.matchStats.dailyFreeChestsRemaining}/3)`;
    freeBtn.addEventListener('click', () => {
      const ok = this.callbacks.onClaimFreeChest();
      this.feedbackText = ok ? '일일 무료 일반 상자 1개 수령!' : '오늘 무료 보급을 모두 수령했습니다.';
      if (this.lastState) this.renderCurrentState();
    });
    chestBar.appendChild(freeBtn);

    this.panelSquad.append(heroGrid, chestBar);
  }

  private renderSynergyTab(s: ArenaSaveStateV3): void {
    this.panelSynergy.innerHTML = '';
    const codex = document.createElement('div');
    codex.className = 'camp-synergy-codex';
    codex.dataset.testid = 'camp-synergy-codex';

    const fullBanner = document.createElement('div');
    fullBanner.className = 'camp-full-synergy-banner';
    fullBanner.textContent =
      '☀ 사막 오행 상생(5/5 생존 ATK+18%/SPD+12%/피해감소 8%) · 상극 약점(+30% / -15% 피해) · 3계층 영웅 도감';
    codex.appendChild(fullBanner);

    const interactiveDetail = this.buildInteractiveSynergyDrawer(s, 'camp-codex-detail');
    codex.appendChild(interactiveDetail);

    // Bidirectional 5-Element Synergy Pairs Row
    const pairGrid = document.createElement('div');
    pairGrid.className = 'camp-synergy-grid';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);

    for (const pair of ELEMENT_SYNERGY_PAIRS) {
      const active = preview.activePairs[pair.id];
      const card = document.createElement('div');
      card.className = active ? 'camp-syn-card is-active' : 'camp-syn-card';
      card.style.borderColor = pair.colorHex;
      card.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${pair.colorHex}">${pair.name}</strong>
          <span>${active ? '활성' : '대기'}</span>
        </div>
        <div class="camp-syn-desc">• ${pair.effectA}<br/>• ${pair.effectB}</div>
      `;
      pairGrid.appendChild(card);
    }
    codex.appendChild(pairGrid);

    // 5-Element Star Counter Matrix Row
    const counterRow = document.createElement('div');
    counterRow.className = 'camp-counter-matrix';
    for (const attacker of ELEMENT_ORDER) {
      const aMeta = ELEMENT_META[attacker];
      const dMeta = ELEMENT_META[ELEMENT_COUNTER_MAP[attacker]];
      const pill = document.createElement('div');
      pill.className = 'camp-counter-pill';
      pill.innerHTML = `<span style="color:${aMeta.colorHex}">${aMeta.icon}${aMeta.name}</span> ▶ <span style="color:${dMeta.colorHex}">${dMeta.icon}${dMeta.name}</span> <b>+30%</b>`;
      counterRow.appendChild(pill);
    }
    codex.appendChild(counterRow);

    // Preserve 5-Way Link Tier Codex Badges (TC-V3-P4 compatible)
    const linkGrid = document.createElement('div');
    linkGrid.className = 'camp-synergy-grid';
    for (const link of SYNERGY_LINK_SPECS) {
      const tier = computeSynergyLinkTier(s.starTiers[link.from], s.starTiers[link.to]);
      const scalePct = Math.round(computeSynergyScale(tier) * 100);
      const fromName = CHARACTER_DISPLAY_META[link.from].name;
      const toName = CHARACTER_DISPLAY_META[link.to].name;

      const card = document.createElement('div');
      card.className = 'camp-syn-card is-compact';
      card.style.borderColor = link.colorHex;
      card.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${link.colorHex}">${link.name}</strong>
          <span data-testid="codex-tier-${link.id}">Tier ${tier} (${scalePct}%)</span>
        </div>
        <div class="camp-syn-pair">${fromName} → ${toName}</div>
        <div class="camp-syn-desc">${link.baseEffectDesc}</div>
      `;
      linkGrid.appendChild(card);
    }

    codex.appendChild(linkGrid);
    this.panelSynergy.appendChild(codex);
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
