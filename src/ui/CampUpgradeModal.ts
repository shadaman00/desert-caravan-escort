import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_SYNERGY_PAIRS,
  SUPPORT_UNIT_SPECS,
  TURRET_ELEMENT_MAP,
  WAGON_TURRET_COMBAT_SPECS,
  computeSquadRadarMetrics,
  getStageEnemyScout,
  type CharacterId,
  type DeckPresetSpec,
  type ElementPairId,
  type ElementType,
  type SquadRadarMetrics,
  type SupportCharacterId,
} from '@/data/rosterSynergyData';
import type { ArenaSaveStateV3, ChestOpenOutcome, WagonTurretType } from '@/data/saveStore';
import {
  CHARACTER_DISPLAY_META,
  CHARACTER_ORDER,
  CHEST_MERGE_COUNT,
  GEAR_RARITY_META,
  MAX_STAR_TIER,
  MAX_UPGRADE_LEVEL,
  type ChestTier,
  type ResourceKey,
} from '@/data/upgradeItemData';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import {
  computeChestPromoteCost,
  computeChestPurchaseCost,
  computeGrowthLevelCap,
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeHeroUpgradePreview,
  computeSquadCombatPower,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import { computeWagonMaxHp, computeWagonSpeed } from '@/systems/WagonController';
import {
  createActionCostButton,
  shouldShowSupplyDrawerChip,
  type ActionCostRequirement,
} from './ActionCostButton';
import { createSquadRadarChartWidget } from './SquadRadarChartSvg';
import { createWuXingPentagonWidget, type WuXingWheelViewMode } from './WuXingPentagonSvg';

export type CampTabId = 'FORMATION' | 'SQUAD' | 'WAGON';
export type WagonPreviewFxKind = 'NONE' | 'EQUIP' | 'ARMOR' | 'ENGINE' | 'TURRET';
export type WagonCockpitPart = 'ARMOR' | 'ENGINE' | 'TURRET';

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
  onPurchaseAndOpenChest?: (tier: 'common' | 'rare') => ChestOpenOutcome;
  onClaimFreeChest: () => boolean;
  onActivateDiscount: () => boolean;
  onPromoteChestViaAd: (fromTier: 'common' | 'rare') => boolean;
  onMergeChests?: (fromTier: 'common' | 'rare') => boolean;
  onSwapSquadMember: (slotIndex: number, mercId: SupportCharacterId) => boolean;
  onApplyDeckPreset?: (presetId: DeckPresetSpec['id']) => void;
}

const TURRET_NAMES: Record<WagonTurretType, string> = {
  HARPOON: '고대 작살포',
  LASER: '열선 레이저',
  MORTAR: '화염 박격포',
};

const TURRET_SHORT_NAMES: Record<WagonTurretType, string> = {
  HARPOON: '작살',
  LASER: '레이저',
  MORTAR: '박격포',
};

const TURRET_IMG_PATHS: Record<WagonTurretType, string> = {
  HARPOON: './assets/units/turret_harpoon.png',
  LASER: './assets/units/turret_laser.png',
  MORTAR: './assets/units/turret_mortar.png',
};

/**
 * Full-Viewport Zero-Scroll v5.0 3-Zone Command Deck Camp Hub:
 * - Single 36px unified topbar (3 tabs | Combat Power + Toast | Depart & Close), zero global currency header
 * - Tab 1 FORMATION (45:55): Wu Xing wheel + enlarged 5-axis radar (grey vs gold delta) | 5 slots + 8 merc chips
 * - Tab 2 SQUAD (25:40:35): Textless 9-hero portrait rail | big art + 3 inc gauges | ActionCostButton + conditional Supply Drawer
 * - Tab 3 WAGON (62:38): Interactive 3-pin Sandwalker cockpit + 3 gauges | focused part upgrade + 3-icon turret switcher
 */
export class CampUpgradeModal {
  private readonly overlayEl: HTMLElement;
  private readonly callbacks: CampUpgradeCallbacks;
  private readonly cleanups: Array<() => void> = [];
  private readonly timerIds = new Set<number>();

  private activeTab: CampTabId = 'FORMATION';
  private selectedSlotIdx = 0;
  private selectedUpgradeHeroId: CharacterId = 'kasim';
  private selectedWagonPart: WagonCockpitPart = 'ARMOR';
  private selectedShopChestTier: 'common' | 'rare' = 'common';
  private supplyDrawerOpen = false;
  private wheelViewMode: WuXingWheelViewMode = 'SYNERGY';
  private selectedWheelElement: ElementType | null = null;
  private scoutHighlightActive = false;
  private feedbackText = '';

  private prevCurrencies: Record<ResourceKey, number> | null = null;
  private lastSpendDeltas: Partial<
    Record<ResourceKey, { from: number; to: number; delta: number }>
  > = {};

  private readonly cpBadgeEl: HTMLElement;
  private readonly cpDeltaSlotEl: HTMLElement;
  private prevCp: number | null = null;
  private displayedCp: number | null = null;
  private cpAnimRafId: number | null = null;

  private readonly feedbackEl: HTMLElement;
  private readonly tabButtons = new Map<CampTabId, HTMLButtonElement>();
  private readonly squadTabBadgeEl: HTMLElement;
  private readonly panelFormation: HTMLElement;
  private readonly panelSquad: HTMLElement;
  private readonly panelWagon: HTMLElement;

  private pendingWheelPulse: { elements: ElementType[]; pairs: ElementPairId[] } | null = null;
  private recentRadarComparison: { baseline: SquadRadarMetrics; untilMs: number } | null = null;
  private pendingChestReveal: ChestOpenOutcome | null = null;
  private recentHeroEffect: { id: CharacterId; kind: 'LEVEL' | 'PROMOTE'; statText: string } | null =
    null;
  private wagonPreviewFx: WagonPreviewFxKind = 'NONE';

  private lastState: ArenaSaveStateV3 | null = null;
  private lastRenderedState: ArenaSaveStateV3 | null = null;
  private lastRenderedTab: CampTabId | null = null;
  private lastRenderedFeedback: string | null = null;
  private lastRenderedUpgradeHeroId: CharacterId | null = null;
  private lastRenderedWagonPart: WagonCockpitPart | null = null;
  private lastRenderedShopTier: 'common' | 'rare' = 'common';
  private lastRenderedDrawerOpen = false;
  private lastRenderedHighlight = false;
  private lastRenderedRevealRef: ChestOpenOutcome | null = null;
  private lastRenderedWagonFx: WagonPreviewFxKind = 'NONE';
  private lastRenderedHeroFx: { id: CharacterId; kind: 'LEVEL' | 'PROMOTE'; statText: string } | null =
    null;

  constructor(containerEl: HTMLElement, callbacks: CampUpgradeCallbacks) {
    this.callbacks = callbacks;

    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-camp-overlay hidden';
    overlay.dataset.testid = 'camp-upgrade-modal';
    this.overlayEl = overlay;

    const modal = document.createElement('div');
    modal.className = 'camp-modal-shell';

    // Single Unified 36px Topbar: [Left: 3 Tabs] [Center: CP + Toast] [Right: Depart & Close]
    const topBar = document.createElement('div');
    topBar.className = 'camp-topbar-v5';
    topBar.dataset.testid = 'camp-topbar-v5';

    const tabGroup = document.createElement('div');
    tabGroup.className = 'camp-tabs';

    const addTab = (id: CampTabId, testId: string, label: string): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-tab-btn';
      btn.dataset.testid = testId;
      btn.textContent = label;
      const onClick = () => {
        this.activeTab = id;
        this.pendingChestReveal = null;
        this.supplyDrawerOpen = false;
        this.lastSpendDeltas = {};
        this.renderCurrentState();
      };
      btn.addEventListener('click', onClick);
      this.cleanups.push(() => btn.removeEventListener('click', onClick));
      this.tabButtons.set(id, btn);
      tabGroup.appendChild(btn);
      return btn;
    };

    addTab('FORMATION', 'camp-tab-formation', '편성');
    const squadTabBtn = addTab('SQUAD', 'camp-tab-squad', '대원');
    const squadBadge = document.createElement('span');
    squadBadge.className = 'camp-tab-badge hidden';
    squadBadge.dataset.testid = 'camp-tab-squad-badge';
    this.squadTabBadgeEl = squadBadge;
    squadTabBtn.appendChild(squadBadge);
    addTab('WAGON', 'camp-tab-wagon', '마차');

    const centerWrap = document.createElement('div');
    centerWrap.className = 'camp-topbar-center';

    const cpWrap = document.createElement('div');
    cpWrap.className = 'camp-cp-wrap';
    const cpBadge = document.createElement('span');
    cpBadge.className = 'camp-cp-pill';
    cpBadge.dataset.testid = 'camp-cp-badge';
    this.cpBadgeEl = cpBadge;
    const cpDeltaSlot = document.createElement('span');
    cpDeltaSlot.className = 'camp-cp-delta-slot';
    this.cpDeltaSlotEl = cpDeltaSlot;
    cpWrap.append(cpBadge, cpDeltaSlot);

    const feedback = document.createElement('span');
    feedback.className = 'camp-feedback hidden';
    feedback.dataset.testid = 'camp-feedback-msg';
    this.feedbackEl = feedback;

    centerWrap.append(cpWrap, feedback);

    const headerActions = document.createElement('div');
    headerActions.className = 'camp-header-actions';

    const departBtn = document.createElement('button');
    departBtn.type = 'button';
    departBtn.className = 'arena-primary-btn camp-small-btn';
    departBtn.dataset.testid = 'btn-camp-depart';
    departBtn.textContent = '출전';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'arena-secondary-btn camp-small-btn camp-close-icon-btn';
    closeBtn.dataset.testid = 'btn-camp-close';
    closeBtn.textContent = '✕';
    closeBtn.ariaLabel = '정비소 닫기';

    const onDepart = () => this.callbacks.onDepartMatch();
    const onClose = () => this.callbacks.onCloseCamp();
    departBtn.addEventListener('click', onDepart);
    closeBtn.addEventListener('click', onClose);
    this.cleanups.push(() => {
      departBtn.removeEventListener('click', onDepart);
      closeBtn.removeEventListener('click', onClose);
    });

    headerActions.append(departBtn, closeBtn);
    topBar.append(tabGroup, centerWrap, headerActions);

    // Body Panels (Expanded 340px+ Zero-Scroll Workspace)
    const body = document.createElement('div');
    body.className = 'camp-body';
    body.dataset.testid = 'camp-body';

    this.panelFormation = document.createElement('div');
    this.panelFormation.className = 'camp-panel camp-panel-formation';
    this.panelFormation.dataset.testid = 'camp-formation-panel';

    this.panelSquad = document.createElement('div');
    this.panelSquad.className = 'camp-panel camp-panel-squad hidden';
    this.panelSquad.dataset.testid = 'camp-panel-squad';

    this.panelWagon = document.createElement('div');
    this.panelWagon.className = 'camp-panel camp-panel-wagon hidden';
    this.panelWagon.dataset.testid = 'camp-panel-wagon';

    body.append(this.panelFormation, this.panelSquad, this.panelWagon);

    modal.append(topBar, body);
    overlay.appendChild(modal);
    containerEl.appendChild(overlay);
  }

  private scheduleTimer(fn: () => void, ms: number): void {
    if (typeof window === 'undefined') return;
    const id = window.setTimeout(() => {
      this.timerIds.delete(id);
      fn();
    }, ms);
    this.timerIds.add(id);
  }

  private clearAllTimers(): void {
    if (typeof window !== 'undefined') {
      this.timerIds.forEach((id) => window.clearTimeout(id));
      if (this.cpAnimRafId !== null) {
        window.cancelAnimationFrame(this.cpAnimRafId);
        this.cpAnimRafId = null;
      }
    }
    this.timerIds.clear();
  }

  private formatPower(val: number): string {
    return val.toLocaleString('en-US');
  }

  private animateCombatPower(targetCp: number): void {
    if (this.prevCp === null) {
      this.prevCp = targetCp;
      this.displayedCp = targetCp;
      this.cpBadgeEl.textContent = `전투력 ${this.formatPower(targetCp)}`;
      return;
    }
    if (this.prevCp === targetCp) {
      this.cpBadgeEl.textContent = `전투력 ${this.formatPower(targetCp)}`;
      return;
    }

    const fromCp = this.displayedCp ?? this.prevCp;
    const delta = targetCp - this.prevCp;
    this.prevCp = targetCp;

    const deltaBadge = document.createElement('span');
    deltaBadge.className = delta > 0 ? 'camp-cp-delta is-plus' : 'camp-cp-delta is-minus';
    deltaBadge.textContent = `${delta > 0 ? '▲ +' : '▼ '}${delta} CP`;
    this.cpDeltaSlotEl.innerHTML = '';
    this.cpDeltaSlotEl.appendChild(deltaBadge);
    this.scheduleTimer(() => {
      deltaBadge.remove();
    }, 900);

    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      this.displayedCp = targetCp;
      this.cpBadgeEl.textContent = `전투력 ${this.formatPower(targetCp)}`;
      return;
    }

    if (this.cpAnimRafId !== null) {
      window.cancelAnimationFrame(this.cpAnimRafId);
      this.cpAnimRafId = null;
    }

    const startTime = performance.now();
    const durationMs = 420;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(fromCp + (targetCp - fromCp) * eased);
      this.displayedCp = val;
      this.cpBadgeEl.textContent = `전투력 ${this.formatPower(val)}`;
      if (t < 1) {
        this.cpAnimRafId = window.requestAnimationFrame(step);
      } else {
        this.cpAnimRafId = null;
        this.displayedCp = targetCp;
        this.cpBadgeEl.textContent = `전투력 ${this.formatPower(targetCp)}`;
      }
    };
    this.cpAnimRafId = window.requestAnimationFrame(step);
  }

  public setActiveTab(tab: CampTabId): void {
    this.activeTab = tab;
    this.lastRenderedTab = null;
    this.pendingChestReveal = null;
    this.supplyDrawerOpen = false;
    this.lastSpendDeltas = {};
    if (this.lastState && !this.overlayEl.classList.contains('hidden')) {
      this.renderCurrentState();
    }
  }

  public triggerScoutHighlight(): void {
    this.scoutHighlightActive = true;
    this.lastRenderedHighlight = false;
    if (this.lastState && !this.overlayEl.classList.contains('hidden')) {
      this.renderCurrentState();
    }
  }

  public setVisible(visible: boolean, state?: ArenaSaveStateV3): void {
    const wasHidden = this.overlayEl.classList.contains('hidden');
    this.overlayEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.scoutHighlightActive = false;
      this.pendingChestReveal = null;
      this.recentHeroEffect = null;
      this.wagonPreviewFx = 'NONE';
      this.supplyDrawerOpen = false;
      this.recentRadarComparison = null;
      this.lastSpendDeltas = {};
      this.clearAllTimers();
      this.prevCurrencies = null;
      this.prevCp = null;
      this.displayedCp = null;
      return;
    }
    if (state) {
      if (wasHidden) {
        this.lastRenderedState = null;
        this.feedbackText = '';
        this.lastSpendDeltas = {};
        this.supplyDrawerOpen = false;
        this.recentRadarComparison = null;
        this.prevCurrencies = {
          gold: state.currencies.gold,
          gears: state.currencies.gears,
          steelPlates: state.currencies.steelPlates,
          trainingTomes: state.currencies.trainingTomes,
        };
        const initialCp = computeSquadCombatPower(state);
        this.prevCp = initialCp;
        this.displayedCp = initialCp;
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
      this.lastRenderedFeedback === this.feedbackText &&
      this.lastRenderedUpgradeHeroId === this.selectedUpgradeHeroId &&
      this.lastRenderedWagonPart === this.selectedWagonPart &&
      this.lastRenderedShopTier === this.selectedShopChestTier &&
      this.lastRenderedDrawerOpen === this.supplyDrawerOpen &&
      this.lastRenderedHighlight === this.scoutHighlightActive &&
      this.lastRenderedRevealRef === this.pendingChestReveal &&
      this.lastRenderedWagonFx === this.wagonPreviewFx &&
      this.lastRenderedHeroFx === this.recentHeroEffect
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
    this.lastRenderedUpgradeHeroId = this.selectedUpgradeHeroId;
    this.lastRenderedWagonPart = this.selectedWagonPart;
    this.lastRenderedShopTier = this.selectedShopChestTier;
    this.lastRenderedDrawerOpen = this.supplyDrawerOpen;
    this.lastRenderedHighlight = this.scoutHighlightActive;
    this.lastRenderedRevealRef = this.pendingChestReveal;
    this.lastRenderedWagonFx = this.wagonPreviewFx;
    this.lastRenderedHeroFx = this.recentHeroEffect;

    this.animateCombatPower(computeSquadCombatPower(s));

    const currentCurrencies: Record<ResourceKey, number> = {
      gold: s.currencies.gold,
      gears: s.currencies.gears,
      steelPlates: s.currencies.steelPlates,
      trainingTomes: s.currencies.trainingTomes,
    };

    if (this.prevCurrencies) {
      const nextDeltas: Partial<
        Record<ResourceKey, { from: number; to: number; delta: number }>
      > = {};
      let hasNegative = false;
      (['gold', 'gears', 'steelPlates', 'trainingTomes'] as const).forEach((key) => {
        const prev = this.prevCurrencies?.[key] ?? currentCurrencies[key];
        const cur = currentCurrencies[key];
        const delta = cur - prev;
        if (delta < 0) {
          nextDeltas[key] = { from: prev, to: cur, delta };
          hasNegative = true;
        }
      });
      if (hasNegative) {
        this.lastSpendDeltas = nextDeltas;
        this.scheduleTimer(() => {
          this.lastSpendDeltas = {};
        }, 420);
      }
    }
    this.prevCurrencies = currentCurrencies;

    const showToast = Boolean(this.feedbackText && !this.feedbackText.startsWith('교체 대기'));
    this.feedbackEl.classList.toggle('hidden', !showToast);
    this.feedbackEl.textContent = showToast ? this.feedbackText : '';

    const chests = s.currencies.unopenedChests;
    const totalChests =
      chests.common + chests.rare + chests.legend + s.matchStats.dailyFreeChestsRemaining;
    this.squadTabBadgeEl.classList.toggle('hidden', totalChests <= 0);
    if (totalChests > 0) {
      this.squadTabBadgeEl.textContent = String(totalChests);
    }

    this.tabButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === this.activeTab);
    });
    this.panelFormation.classList.toggle('hidden', this.activeTab !== 'FORMATION');
    this.panelSquad.classList.toggle('hidden', this.activeTab !== 'SQUAD');
    this.panelWagon.classList.toggle('hidden', this.activeTab !== 'WAGON');

    if (this.activeTab !== 'FORMATION') this.panelFormation.innerHTML = '';
    if (this.activeTab !== 'SQUAD') this.panelSquad.innerHTML = '';
    if (this.activeTab !== 'WAGON') this.panelWagon.innerHTML = '';

    if (this.activeTab === 'FORMATION') this.renderFormationTab(s);
    else if (this.activeTab === 'SQUAD') this.renderSquadTab(s);
    else this.renderWagonTab(s);
  }

  private createAdDiscountChip(s: ArenaSaveStateV3): HTMLElement {
    if (s.matchStats.discountActive) {
      const badge = document.createElement('span');
      badge.className = 'v5-discount-active-chip';
      badge.dataset.testid = 'btn-ad-discount';
      badge.textContent = '✨ 30% 할인 활성';
      return badge;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'camp-mini-btn camp-ad-btn v5-discount-chip';
    btn.dataset.testid = 'btn-ad-discount';
    btn.textContent = '🏷 30% 할인';
    btn.addEventListener('click', () => {
      const ok = this.callbacks.onActivateDiscount();
      this.feedbackText = ok
        ? '다음 강화 금화 30% 할인 적용!'
        : '이미 강화 30% 할인이 적용 중입니다.';
      if (this.lastState) this.renderCurrentState();
    });
    return btn;
  }

  /**
   * Phase 3: [출전 편성] '도식 중심' 스쿼드 빌더 (Left 45% 오행·5축 방사선 그래프 | Right 55% 5슬롯+대원 풀)
   */
  private renderFormationTab(s: ArenaSaveStateV3): void {
    this.panelFormation.innerHTML = '';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);
    const scout = getStageEnemyScout(s.matchStats.currentStage);
    const radarOpts = {
      squadGear: s.squadGear,
      armorLv: s.wagon.armorLv,
      engineLv: s.wagon.engineLv,
      turretLv: s.wagon.turretLevels[s.wagon.equippedTurret] ?? 1,
      equippedTurret: s.wagon.equippedTurret,
    };
    const currentRadar = computeSquadRadarMetrics(s.activeSquadIds, radarOpts);

    const layout = document.createElement('div');
    layout.className = 'camp-formation-layout';

    // Left 45%: Compact Wu Xing Ring (top) + Enlarged 5-Axis Radar Chart (bottom)
    const wheelCol = document.createElement('div');
    wheelCol.className = 'camp-formation-wheel-col';

    const modeBar = document.createElement('div');
    modeBar.className = 'camp-wheel-mode-bar';

    const btnSynergyMode = document.createElement('button');
    btnSynergyMode.type = 'button';
    btnSynergyMode.className =
      this.wheelViewMode === 'SYNERGY' ? 'camp-mini-btn is-active' : 'camp-mini-btn';
    btnSynergyMode.dataset.testid = 'btn-wheel-synergy';
    btnSynergyMode.textContent = '상생';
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
    btnCounterMode.textContent = '상극';
    btnCounterMode.addEventListener('click', () => {
      this.wheelViewMode = 'COUNTER';
      this.selectedWheelElement = null;
      this.renderFormationTab(s);
    });

    const coreLabel = scout.coreElements
      .map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`)
      .join('·');
    const scoutMini = document.createElement('span');
    scoutMini.className = 'camp-formation-scout-pill';
    scoutMini.dataset.testid = 'camp-formation-scout';
    scoutMini.textContent = `적 Lv.${scout.stage} ${coreLabel}`;

    modeBar.append(btnSynergyMode, btnCounterMode, scoutMini);

    const visualRow = document.createElement('div');
    visualRow.className = 'camp-formation-visual-row';

    const wheelWidget = createWuXingPentagonWidget({
      compact: true,
      testId: 'camp-wuxing-wheel',
      onSelectElement: (el) => {
        this.selectedWheelElement = el;
        this.renderFormationTab(s);
      },
    });
    wheelWidget.sync({
      activePairs: preview.activePairs,
      presentElements: preview.presentElements,
      viewMode: this.wheelViewMode,
      selectedElement: this.selectedWheelElement,
      enemyCoreElement: scout.leaderElement,
      enemyCoreElements: scout.coreElements,
    });
    if (this.pendingWheelPulse) {
      wheelWidget.triggerPulse(this.pendingWheelPulse.elements, this.pendingWheelPulse.pairs);
      this.pendingWheelPulse = null;
    }

    const activePairList = ELEMENT_SYNERGY_PAIRS.filter((p) => preview.activePairs[p.id]);
    const summaryEl = document.createElement('div');
    summaryEl.className = 'camp-formation-summary';
    summaryEl.dataset.testid = 'camp-wheel-summary';
    const atkPct = Math.round((preview.atkBonusMult - 1) * 100);
    if (this.selectedWheelElement) {
      const m = ELEMENT_META[this.selectedWheelElement];
      const beats = ELEMENT_META[ELEMENT_COUNTER_MAP[this.selectedWheelElement]];
      summaryEl.innerHTML = `<strong>${m.icon} ${m.name}</strong> ▶ 우위 <b>${beats.icon} ${beats.name}</b> (+38%)`;
    } else {
      summaryEl.innerHTML = `<strong>오행 ${preview.uniqueElementCount}/5 (ATK +${atkPct}%)</strong> · 링크 ${activePairList.length}개`;
    }

    const radarWidget = createSquadRadarChartWidget({ testId: 'camp-squad-radar' });
    const hasRecentSwap =
      this.recentRadarComparison && this.recentRadarComparison.untilMs > Date.now();
    const syncDefaultRadar = () => {
      if (hasRecentSwap && this.recentRadarComparison) {
        radarWidget.sync({
          current: this.recentRadarComparison.baseline,
          preview: currentRadar,
        });
      } else {
        radarWidget.sync({ current: currentRadar, preview: null });
      }
    };
    syncDefaultRadar();

    visualRow.append(wheelWidget.svg, summaryEl);
    wheelCol.append(modeBar, visualRow, radarWidget.svg);

    // Right 55%: 5 Active Slots + 8-Mercenary Portrait Pool + Pair Strip
    const rosterCol = document.createElement('div');
    rosterCol.className = 'camp-formation-roster-col';

    const activeSlotsRow = document.createElement('div');
    activeSlotsRow.className = 'camp-active-slots';

    const kasimChip = document.createElement('div');
    kasimChip.className = 'camp-slot-card is-fixed';
    kasimChip.innerHTML = `
      <span class="camp-slot-tag">대장·☀</span>
      <div class="camp-slot-hero">
        <img src="./assets/characters/kasim.png" alt="카심" />
        <strong>카심</strong>
      </div>
    `;
    activeSlotsRow.appendChild(kasimChip);

    for (let idx = 0; idx < s.activeSquadIds.length; idx++) {
      const mercId = s.activeSquadIds[idx];
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className = [
        'camp-slot-card',
        this.selectedSlotIdx === idx ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      slotBtn.dataset.testid = `formation-slot-${idx}`;
      slotBtn.style.setProperty('--el-color', elMeta.colorHex);
      slotBtn.innerHTML = `
        <span class="camp-slot-tag">슬롯${idx + 1}·${elMeta.icon}</span>
        <div class="camp-slot-hero">
          <img src="./assets/characters/${mercId}.png" alt="${spec.name}" />
          <strong>${spec.name}</strong>
        </div>
      `;
      slotBtn.addEventListener('click', () => {
        this.selectedSlotIdx = idx;
        this.selectedWheelElement = spec.element;
        if (this.lastState) this.renderCurrentState();
      });
      activeSlotsRow.appendChild(slotBtn);
    }

    const computeSwappedPreview = (nextMerc: SupportCharacterId) => {
      const nextSquad = [...s.activeSquadIds];
      const existingIdx = nextSquad.indexOf(nextMerc);
      if (existingIdx === this.selectedSlotIdx) return null;
      if (existingIdx >= 0) {
        nextSquad[existingIdx] = nextSquad[this.selectedSlotIdx];
        nextSquad[this.selectedSlotIdx] = nextMerc;
      } else {
        nextSquad[this.selectedSlotIdx] = nextMerc;
      }
      return computeSquadRadarMetrics(nextSquad, radarOpts);
    };

    const benchGrid = document.createElement('div');
    benchGrid.className = 'camp-bench-grid';
    for (const mercId of ALL_MERCENARY_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const deployedIdx = s.activeSquadIds.indexOf(mercId);
      const isDeployed = deployedIdx >= 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = ['camp-bench-card', isDeployed ? 'is-deployed' : '']
        .filter(Boolean)
        .join(' ');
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
      const showSwapPreview = () => {
        radarWidget.sync({ current: currentRadar, preview: computeSwappedPreview(mercId) });
      };
      const clearSwapPreview = () => {
        syncDefaultRadar();
      };
      btn.addEventListener('pointerenter', showSwapPreview);
      btn.addEventListener('focus', showSwapPreview);
      btn.addEventListener('pointerleave', clearSwapPreview);
      btn.addEventListener('blur', clearSwapPreview);
      btn.addEventListener('click', () => {
        const prevPreview = computeWuXingDeckPreview(s.activeSquadIds);
        const prevRadar = currentRadar;
        this.selectedWheelElement = spec.element;
        this.scoutHighlightActive = false;
        const ok = this.callbacks.onSwapSquadMember(this.selectedSlotIdx, mercId);
        if (ok && this.lastState) {
          const nextPreview = computeWuXingDeckPreview(this.lastState.activeSquadIds);
          const newlyActivatedPairs: ElementPairId[] = [];
          const newlyActivatedEls: ElementType[] = [spec.element];
          for (const pair of ELEMENT_SYNERGY_PAIRS) {
            if (nextPreview.activePairs[pair.id] && !prevPreview.activePairs[pair.id]) {
              newlyActivatedPairs.push(pair.id);
              if (!newlyActivatedEls.includes(pair.a)) newlyActivatedEls.push(pair.a);
              if (!newlyActivatedEls.includes(pair.b)) newlyActivatedEls.push(pair.b);
            }
          }
          this.pendingWheelPulse = {
            elements: newlyActivatedEls,
            pairs: newlyActivatedPairs,
          };
          const compRef = { baseline: prevRadar, untilMs: Date.now() + 1800 };
          this.recentRadarComparison = compRef;
          this.scheduleTimer(() => {
            if (this.recentRadarComparison === compRef) {
              this.recentRadarComparison = null;
              if (this.lastState && this.activeTab === 'FORMATION') {
                this.renderFormationTab(this.lastState);
              }
            }
          }, 1820);

          this.feedbackText =
            newlyActivatedPairs.length > 0
              ? `슬롯 ${this.selectedSlotIdx + 1} ${spec.name} · 링크 발동!`
              : `슬롯 ${this.selectedSlotIdx + 1} → ${spec.name}`;
        }
        if (this.lastState) this.renderCurrentState();
      });
      benchGrid.appendChild(btn);
    }

    const pairStrip = document.createElement('div');
    pairStrip.className = 'camp-active-pair-strip';
    pairStrip.dataset.testid = 'camp-active-pair-strip';
    pairStrip.innerHTML = ELEMENT_SYNERGY_PAIRS.map((pair) => {
      const on = preview.activePairs[pair.id];
      const mA = ELEMENT_META[pair.a];
      const mB = ELEMENT_META[pair.b];
      return `<span class="camp-pair-chip ${on ? 'is-on' : 'is-off'}" style="--pair-color:${pair.colorHex}">${mA.icon}${mB.icon} ${pair.name.split(' ')[0]}</span>`;
    }).join('');

    rosterCol.append(activeSlotsRow, benchGrid, pairStrip);
    layout.append(wheelCol, rosterCol);
    this.panelFormation.appendChild(layout);
  }

  /**
   * Phase 2: [마차 정비] Direct Manipulation 3-Pin Wagon Cockpit (62% Cockpit | 38% Focused Panel)
   */
  private renderWagonTab(s: ArenaSaveStateV3): void {
    this.panelWagon.innerHTML = '';
    const discount = s.matchStats.discountActive;
    const growthCap = computeGrowthLevelCap(
      s.matchStats.highestUnlockedStage,
      s.matchStats.campaignCleared
    );
    const unlockStage = Math.min(10, s.matchStats.highestUnlockedStage);
    const scout = getStageEnemyScout(s.matchStats.currentStage);
    const leaderMeta = ELEMENT_META[scout.leaderElement];

    const curHp = computeWagonMaxHp(s.wagon.armorLv);
    const nextHp = computeWagonMaxHp(s.wagon.armorLv + 1);
    const curSpd = Math.round(computeWagonSpeed(s.wagon.engineLv, 1, 1));
    const nextSpd = Math.round(computeWagonSpeed(s.wagon.engineLv + 1, 1, 1));
    const eqTurret = s.wagon.equippedTurret;
    const eqTurretEl = ELEMENT_META[TURRET_ELEMENT_MAP[eqTurret]];
    const eqTurretLv = s.wagon.turretLevels[eqTurret] ?? 1;
    const eqTurretSpec = WAGON_TURRET_COMBAT_SPECS[eqTurret];
    const curTurretAtk = Math.round(eqTurretSpec.atk + (eqTurretLv - 1) * eqTurretSpec.atkPerLv);
    const nextTurretAtk = Math.round(eqTurretSpec.atk + eqTurretLv * eqTurretSpec.atkPerLv);

    const armorCost = computeWagonUpgradeCost(s.wagon.armorLv, discount, growthCap);
    const armorCapped = Boolean(armorCost.cappedByStage) && !armorCost.maxed;
    const armorCanAfford =
      !armorCost.maxed &&
      !armorCapped &&
      s.currencies.gold >= armorCost.gold &&
      s.currencies.steelPlates >= armorCost.steelPlates;

    const engineCost = computeWagonUpgradeCost(s.wagon.engineLv, discount, growthCap);
    const engineCapped = Boolean(engineCost.cappedByStage) && !engineCost.maxed;
    const engineCanAfford =
      !engineCost.maxed &&
      !engineCapped &&
      s.currencies.gold >= engineCost.gold &&
      s.currencies.steelPlates >= engineCost.steelPlates;

    const turretCost = computeWagonUpgradeCost(eqTurretLv, discount, growthCap);
    const turretCapped = Boolean(turretCost.cappedByStage) && !turretCost.maxed;
    const turretCanAfford =
      !turretCost.maxed &&
      !turretCapped &&
      s.currencies.gold >= turretCost.gold &&
      s.currencies.steelPlates >= turretCost.steelPlates;

    const triggerWagonFx = (fx: WagonPreviewFxKind) => {
      this.wagonPreviewFx = fx;
      this.scheduleTimer(() => {
        if (this.wagonPreviewFx === fx) {
          this.wagonPreviewFx = 'NONE';
          if (this.lastState && this.activeTab === 'WAGON') {
            this.renderCurrentState();
          }
        }
      }, 650);
    };

    const deck = document.createElement('div');
    deck.className = 'v5-wagon-deck';
    deck.dataset.testid = 'v5-wagon-deck';

    // Left + Center (62%): Interactive Sandwalker Cockpit with 3 Direct-Touch Hotspot Pins + 3 Stat Gauges
    const cockpit = document.createElement('div');
    cockpit.className = [
      'v5-wagon-cockpit',
      this.wagonPreviewFx !== 'NONE' ? `is-fx-${this.wagonPreviewFx.toLowerCase()}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    cockpit.dataset.testid = 'camp-wagon-preview';
    cockpit.dataset.equippedTurret = eqTurret;
    cockpit.dataset.fx = this.wagonPreviewFx;
    cockpit.style.setProperty('--turret-el-color', eqTurretEl.colorHex);

    const maxHpRef = computeWagonMaxHp(MAX_UPGRADE_LEVEL);
    const maxSpdRef = Math.round(computeWagonSpeed(MAX_UPGRADE_LEVEL, 1, 1));
    const maxAtkRef = Math.round(eqTurretSpec.atk + (MAX_UPGRADE_LEVEL - 1) * eqTurretSpec.atkPerLv);

    const pctHpCur = Math.min(100, Math.round((curHp / maxHpRef) * 100));
    const pctHpNext = Math.min(100, Math.round((nextHp / maxHpRef) * 100));
    const pctSpdCur = Math.min(100, Math.round((curSpd / maxSpdRef) * 100));
    const pctSpdNext = Math.min(100, Math.round((nextSpd / maxSpdRef) * 100));
    const pctAtkCur = Math.min(100, Math.round((curTurretAtk / maxAtkRef) * 100));
    const pctAtkNext = Math.min(100, Math.round((nextTurretAtk / maxAtkRef) * 100));

    const stageEl = document.createElement('div');
    stageEl.className = 'v5-wagon-stage camp-wagon-stage-arena';
    stageEl.innerHTML = `
      <div class="wagon-fx-exhaust" aria-hidden="true"></div>
      <img
        class="camp-wagon-body-sprite"
        src="./assets/units/sandwalker_se.png"
        onerror="this.onerror=null;this.src='./assets/mech/sandwalker_body.png';"
        alt="샌드워커 마차"
      />
      <img
        class="camp-wagon-turret-sprite"
        src="${TURRET_IMG_PATHS[eqTurret]}"
        alt="${TURRET_NAMES[eqTurret]}"
      />
      <div class="wagon-fx-shield" aria-hidden="true"></div>
      <div class="wagon-fx-charge" aria-hidden="true"></div>
      <div class="wagon-fx-spark" aria-hidden="true"></div>
    `;

    const makeHotspotPin = (
      part: WagonCockpitPart,
      testId: string,
      extraClass: string,
      labelHtml: string,
      canAfford: boolean
    ) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = [
        'v5-hotspot-pin',
        extraClass,
        this.selectedWagonPart === part ? 'is-active' : '',
      ]
        .filter(Boolean)
        .join(' ');
      pin.dataset.testid = testId;
      pin.innerHTML = `
        <span>${labelHtml}</span>
        ${canAfford ? '<span class="camp-upgradable-dot" aria-label="강화 가능"></span>' : ''}
      `;
      pin.addEventListener('click', () => {
        this.selectedWagonPart = part;
        this.renderWagonTab(s);
      });
      stageEl.appendChild(pin);
    };

    makeHotspotPin(
      'TURRET',
      'wagon-pin-turret',
      'is-pin-turret',
      `${eqTurretEl.icon} 포탑 Lv.${eqTurretLv}`,
      turretCanAfford
    );
    makeHotspotPin(
      'ARMOR',
      'wagon-pin-armor',
      'is-pin-armor',
      `🛡 장갑 Lv.${s.wagon.armorLv}`,
      armorCanAfford
    );
    makeHotspotPin(
      'ENGINE',
      'wagon-pin-engine',
      'is-pin-engine',
      `⚙ 엔진 Lv.${s.wagon.engineLv}`,
      engineCanAfford
    );

    const gaugesEl = document.createElement('div');
    gaugesEl.className = 'camp-wagon-stat-gauges';
    gaugesEl.dataset.testid = 'camp-wagon-stat-gauges';
    gaugesEl.innerHTML = `
      <div class="camp-inc-row ${this.selectedWagonPart === 'ARMOR' ? 'is-focused' : ''}" data-cockpit-gauge="ARMOR">
        <div class="camp-inc-head"><span>장갑 HP</span><span class="camp-inc-val" data-gauge-val="hp">${curHp}</span></div>
        <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="hp" style="width:${pctHpCur}%"></div><div class="camp-inc-cur" style="width:${pctHpCur}%"></div></div>
      </div>
      <div class="camp-inc-row ${this.selectedWagonPart === 'ENGINE' ? 'is-focused' : ''}" data-cockpit-gauge="ENGINE">
        <div class="camp-inc-head"><span>엔진 속도</span><span class="camp-inc-val" data-gauge-val="spd">${curSpd}</span></div>
        <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="spd" style="width:${pctSpdCur}%"></div><div class="camp-inc-cur is-atk" style="width:${pctSpdCur}%"></div></div>
      </div>
      <div class="camp-inc-row ${this.selectedWagonPart === 'TURRET' ? 'is-focused' : ''}" data-cockpit-gauge="TURRET">
        <div class="camp-inc-head"><span>포탑 화력</span><span class="camp-inc-val" data-gauge-val="atk">${curTurretAtk}</span></div>
        <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="atk" style="width:${pctAtkCur}%"></div><div class="camp-inc-cur is-syn" style="width:${pctAtkCur}%"></div></div>
      </div>
    `;

    cockpit.append(stageEl, gaugesEl);

    const setCockpitGaugePreview = (part: WagonCockpitPart, active: boolean) => {
      const hpRow = gaugesEl.querySelector<HTMLElement>('[data-cockpit-gauge="ARMOR"]');
      const hpAfter = gaugesEl.querySelector<HTMLElement>('[data-gauge-after="hp"]');
      const hpVal = gaugesEl.querySelector<HTMLElement>('[data-gauge-val="hp"]');
      const spdRow = gaugesEl.querySelector<HTMLElement>('[data-cockpit-gauge="ENGINE"]');
      const spdAfter = gaugesEl.querySelector<HTMLElement>('[data-gauge-after="spd"]');
      const spdVal = gaugesEl.querySelector<HTMLElement>('[data-gauge-val="spd"]');
      const atkRow = gaugesEl.querySelector<HTMLElement>('[data-cockpit-gauge="TURRET"]');
      const atkAfter = gaugesEl.querySelector<HTMLElement>('[data-gauge-after="atk"]');
      const atkVal = gaugesEl.querySelector<HTMLElement>('[data-gauge-val="atk"]');

      hpRow?.classList.toggle('is-preview-active', active && part === 'ARMOR');
      spdRow?.classList.toggle('is-preview-active', active && part === 'ENGINE');
      atkRow?.classList.toggle('is-preview-active', active && part === 'TURRET');

      if (hpAfter && hpVal) {
        if (active && part === 'ARMOR' && !armorCost.maxed) {
          hpAfter.style.width = `${pctHpNext}%`;
          hpVal.innerHTML = `${curHp} <em class="is-plus">(+${nextHp - curHp})</em>`;
        } else {
          hpAfter.style.width = `${pctHpCur}%`;
          hpVal.textContent = String(curHp);
        }
      }
      if (spdAfter && spdVal) {
        if (active && part === 'ENGINE' && !engineCost.maxed) {
          spdAfter.style.width = `${pctSpdNext}%`;
          spdVal.innerHTML = `${curSpd} <em class="is-plus">(+${nextSpd - curSpd})</em>`;
        } else {
          spdAfter.style.width = `${pctSpdCur}%`;
          spdVal.textContent = String(curSpd);
        }
      }
      if (atkAfter && atkVal) {
        if (active && part === 'TURRET' && !turretCost.maxed) {
          atkAfter.style.width = `${pctAtkNext}%`;
          atkVal.innerHTML = `${curTurretAtk} <em class="is-plus">(+${nextTurretAtk - curTurretAtk})</em>`;
        } else {
          atkAfter.style.width = `${pctAtkCur}%`;
          atkVal.textContent = String(curTurretAtk);
        }
      }
    };

    // Right (38%): Focused Single-Part Upgrade Panel (0 Clutter, ActionCostButton Integrated)
    const sidePanel = document.createElement('div');
    sidePanel.className = 'v5-wagon-panel';
    sidePanel.dataset.testid = 'v5-wagon-panel';

    const panelHead = document.createElement('div');
    panelHead.className = 'v5-panel-head';
    const partLabel =
      this.selectedWagonPart === 'ARMOR'
        ? `🛡 마차 장갑 · Lv.${s.wagon.armorLv}`
        : this.selectedWagonPart === 'ENGINE'
          ? `⚙ 다족 엔진 · Lv.${s.wagon.engineLv}`
          : `${eqTurretEl.icon} ${TURRET_NAMES[eqTurret]} · Lv.${eqTurretLv}`;

    const partTitleEl = document.createElement('span');
    partTitleEl.className = 'v5-panel-title';
    partTitleEl.textContent = partLabel;

    const headRight = document.createElement('div');
    headRight.className = 'v5-panel-head-tools';
    const cluePill = document.createElement('span');
    cluePill.className = 'camp-clue-pill';
    cluePill.textContent = `적 코어: ${leaderMeta.icon}${leaderMeta.name}`;
    headRight.append(cluePill, this.createAdDiscountChip(s));
    panelHead.append(partTitleEl, headRight);
    sidePanel.appendChild(panelHead);

    const buildReqs = (costGold: number, costPlates: number): ActionCostRequirement[] => {
      const list: ActionCostRequirement[] = [
        { key: 'gold', have: s.currencies.gold, cost: costGold },
      ];
      if (costPlates > 0) {
        list.push({
          key: 'steelPlates',
          have: s.currencies.steelPlates,
          cost: costPlates,
        });
      }
      return list;
    };

    if (this.selectedWagonPart === 'ARMOR') {
      const focusGauge = document.createElement('div');
      focusGauge.className = 'v5-focus-stat-box';
      focusGauge.innerHTML = `
        <div class="camp-inc-head">
          <span>장갑 내구도 HP</span>
          <span class="camp-inc-val">${curHp}${!armorCost.maxed ? ` <em class="is-plus">(+${nextHp - curHp})</em>` : ''}</span>
        </div>
        <div class="camp-inc-bar">
          <div class="camp-inc-after" style="width:${armorCost.maxed ? pctHpCur : pctHpNext}%"></div>
          <div class="camp-inc-cur" style="width:${pctHpCur}%"></div>
        </div>
      `;

      const acb = createActionCostButton({
        testId: 'btn-upgrade-armor',
        label: armorCost.maxed ? '최고 레벨' : `장갑 강화 (Lv.${s.wagon.armorLv}→${s.wagon.armorLv + 1})`,
        requirements: buildReqs(armorCost.gold, armorCost.steelPlates),
        maxed: armorCost.maxed,
        stageCapped: armorCapped,
        capLockText: `🔒 적 Lv.${unlockStage} 격파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeArmor();
          if (ok) {
            this.feedbackText = `마차 장갑 Lv.${s.wagon.armorLv + 1} 강화!`;
            triggerWagonFx('ARMOR');
          } else {
            this.feedbackText = '재화가 부족합니다.';
          }
          if (this.lastState) this.renderCurrentState();
        },
        onHoverChange: (on) => setCockpitGaugePreview('ARMOR', on),
      });

      sidePanel.append(focusGauge, acb.el);
    } else if (this.selectedWagonPart === 'ENGINE') {
      const focusGauge = document.createElement('div');
      focusGauge.className = 'v5-focus-stat-box';
      focusGauge.innerHTML = `
        <div class="camp-inc-head">
          <span>기동 속도 px/s</span>
          <span class="camp-inc-val">${curSpd}${!engineCost.maxed ? ` <em class="is-plus">(+${nextSpd - curSpd})</em>` : ''}</span>
        </div>
        <div class="camp-inc-bar">
          <div class="camp-inc-after" style="width:${engineCost.maxed ? pctSpdCur : pctSpdNext}%"></div>
          <div class="camp-inc-cur is-atk" style="width:${pctSpdCur}%"></div>
        </div>
      `;

      const acb = createActionCostButton({
        testId: 'btn-upgrade-engine',
        label: engineCost.maxed ? '최고 레벨' : `엔진 강화 (Lv.${s.wagon.engineLv}→${s.wagon.engineLv + 1})`,
        requirements: buildReqs(engineCost.gold, engineCost.steelPlates),
        maxed: engineCost.maxed,
        stageCapped: engineCapped,
        capLockText: `🔒 적 Lv.${unlockStage} 격파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeEngine();
          if (ok) {
            this.feedbackText = `다족 엔진 Lv.${s.wagon.engineLv + 1} 강화!`;
            triggerWagonFx('ENGINE');
          } else {
            this.feedbackText = '재화가 부족합니다.';
          }
          if (this.lastState) this.renderCurrentState();
        },
        onHoverChange: (on) => setCockpitGaugePreview('ENGINE', on),
      });

      sidePanel.append(focusGauge, acb.el);
    } else {
      // 3-Icon Direct Turret Switcher: immediate cockpit visual swap + aiming sweep FX
      const switcher = document.createElement('div');
      switcher.className = 'v5-turret-switcher';
      switcher.dataset.testid = 'v5-turret-switcher';

      for (const tType of ['HARPOON', 'LASER', 'MORTAR'] as const) {
        const elM = ELEMENT_META[TURRET_ELEMENT_MAP[tType]];
        const tLv = s.wagon.turretLevels[tType] ?? 1;
        const active = eqTurret === tType;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = active ? 'v5-turret-switch-btn is-active' : 'v5-turret-switch-btn';
        btn.dataset.testid = `btn-equip-turret-${tType}`;
        btn.style.setProperty('--el-color', elM.colorHex);
        btn.innerHTML = `
          <img src="${TURRET_IMG_PATHS[tType]}" alt="${TURRET_NAMES[tType]}" />
          <span class="v5-ts-name">${elM.icon} ${TURRET_SHORT_NAMES[tType]}</span>
          <span class="v5-ts-lv">Lv.${tLv}${active ? ' · 장착' : ''}</span>
        `;
        btn.addEventListener('click', () => {
          if (eqTurret === tType) return;
          const ok = this.callbacks.onEquipTurret(tType);
          if (ok) {
            this.feedbackText = `${TURRET_NAMES[tType]} 장착 완료!`;
            triggerWagonFx('EQUIP');
          }
          if (this.lastState) this.renderCurrentState();
        });
        switcher.appendChild(btn);
      }

      const focusGauge = document.createElement('div');
      focusGauge.className = 'v5-focus-stat-box';
      focusGauge.innerHTML = `
        <div class="camp-inc-head">
          <span>${TURRET_NAMES[eqTurret]} 화력</span>
          <span class="camp-inc-val">${curTurretAtk}${!turretCost.maxed ? ` <em class="is-plus">(+${nextTurretAtk - curTurretAtk})</em>` : ''}</span>
        </div>
        <div class="camp-inc-bar">
          <div class="camp-inc-after" style="width:${turretCost.maxed ? pctAtkCur : pctAtkNext}%"></div>
          <div class="camp-inc-cur is-syn" style="width:${pctAtkCur}%"></div>
        </div>
      `;

      const acb = createActionCostButton({
        testId: `btn-upgrade-turret-${eqTurret}`,
        label: turretCost.maxed
          ? '최고 레벨'
          : `${TURRET_SHORT_NAMES[eqTurret]} 강화 (Lv.${eqTurretLv}→${eqTurretLv + 1})`,
        requirements: buildReqs(turretCost.gold, turretCost.steelPlates),
        maxed: turretCost.maxed,
        stageCapped: turretCapped,
        capLockText: `🔒 적 Lv.${unlockStage} 격파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeTurret(eqTurret);
          if (ok) {
            this.feedbackText = `${TURRET_NAMES[eqTurret]} Lv.${eqTurretLv + 1} 강화!`;
            triggerWagonFx('TURRET');
          } else {
            this.feedbackText = '재화가 부족합니다.';
          }
          if (this.lastState) this.renderCurrentState();
        },
        onHoverChange: (on) => setCockpitGaugePreview('TURRET', on),
      });

      sidePanel.append(switcher, focusGauge, acb.el);
    }

    deck.append(cockpit, sidePanel);
    this.panelWagon.appendChild(deck);
  }

  private renderChestRevealOverlay(): HTMLElement | null {
    const rev = this.pendingChestReveal;
    if (!rev || !rev.opened || !rev.targetChar || !rev.rarity) {
      return null;
    }

    const heroMeta = CHARACTER_DISPLAY_META[rev.targetChar];
    const rarMeta = GEAR_RARITY_META[rev.rarity];
    const slotLabel = rev.slot === 'weapon' ? '무기' : '장신구';
    const statBonusPct = Math.round(rarMeta.statBonusPct * 100);

    const backdrop = document.createElement('div');
    backdrop.className = 'camp-chest-reveal-backdrop';
    backdrop.dataset.testid = 'camp-chest-reveal';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.pendingChestReveal = null;
        if (this.lastState) this.renderCurrentState();
      }
    });

    const card = document.createElement('div');
    card.className = `camp-chest-reveal-card is-rarity-${rev.rarity}`;
    card.style.setProperty('--rar-color', rarMeta.colorHex);

    const coinsHtml = !rev.upgraded
      ? '<div class="camp-coin-burst" aria-hidden="true"><span class="camp-coin-fly">🪙</span><span class="camp-coin-fly is-d2">🪙</span><span class="camp-coin-fly is-d3">🪙</span></div>'
      : '';

    const detailHtml = rev.upgraded
      ? `<div class="camp-reveal-upgrade">장비 승급 · <b style="color:${rarMeta.colorHex}">${rarMeta.label}</b> · 스탯 +${statBonusPct}%</div>`
      : `<div class="camp-reveal-refund">중복 변환 · 금화 <b>+${rev.refundGold}G</b> 환급</div>`;

    card.innerHTML = `
      ${coinsHtml}
      <div class="camp-reveal-tier" style="color:${rarMeta.colorHex}">${rarMeta.label} 등급 ${slotLabel} 획득</div>
      <img class="camp-reveal-portrait" src="./assets/characters/${rev.targetChar}.png" alt="${heroMeta.name}" />
      <div class="camp-reveal-hero">${heroMeta.name} (${slotLabel})</div>
      ${detailHtml}
    `;

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'arena-primary-btn camp-small-btn';
    confirmBtn.dataset.testid = 'btn-close-chest-reveal';
    confirmBtn.textContent = '확인';
    confirmBtn.addEventListener('click', () => {
      this.pendingChestReveal = null;
      if (this.lastState) this.renderCurrentState();
    });

    card.appendChild(confirmBtn);
    backdrop.appendChild(card);
    return backdrop;
  }

  /**
   * Phase 2: [대원 강화] 3-Zone Command Deck (Left 25% Portrait Rail | Center 40% Art + 3 Gauges | Right 35% ActionCostButtons + Conditional Supply Drawer)
   */
  private renderSquadTab(s: ArenaSaveStateV3): void {
    this.panelSquad.innerHTML = '';
    const discount = s.matchStats.discountActive;
    const growthCap = computeGrowthLevelCap(
      s.matchStats.highestUnlockedStage,
      s.matchStats.campaignCleared
    );
    const unlockStage = Math.min(10, s.matchStats.highestUnlockedStage);

    const deployedOrder: CharacterId[] = ['kasim', ...s.activeSquadIds];
    const benchOrder = CHARACTER_ORDER.filter((id) => !deployedOrder.includes(id));
    const orderedHeroes: CharacterId[] = [...deployedOrder, ...benchOrder];

    if (!orderedHeroes.includes(this.selectedUpgradeHeroId)) {
      this.selectedUpgradeHeroId = orderedHeroes[0] ?? 'kasim';
    }

    const triggerHeroFx = (id: CharacterId, kind: 'LEVEL' | 'PROMOTE', statText: string) => {
      const fx = { id, kind, statText };
      this.recentHeroEffect = fx;
      this.scheduleTimer(() => {
        if (this.recentHeroEffect === fx) {
          this.recentHeroEffect = null;
          if (this.lastState && this.activeTab === 'SQUAD') {
            this.renderCurrentState();
          }
        }
      }, 720);
    };

    const deck = document.createElement('div');
    deck.className = 'v5-squad-deck';
    deck.dataset.testid = 'camp-squad-master-detail';

    // LEFT 25%: Textless 2-Column Compact Portrait Rail (9 heroes, deployed 5 pinned on top)
    const rail = document.createElement('div');
    rail.className = 'v5-squad-rail camp-hero-grid';
    rail.dataset.testid = 'v5-squad-rail';

    for (const id of orderedHeroes) {
      const meta = CHARACTER_DISPLAY_META[id];
      const elMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[id]];
      const isDeployed = id === 'kasim' || s.activeSquadIds.includes(id);
      const isSelected = id === this.selectedUpgradeHeroId;
      const gear = s.squadGear[id];
      const star = s.starTiers[id] ?? 1;
      const lvCost = computeHeroLevelCost(gear.level, discount, growthCap);
      const isStageCapped = Boolean(lvCost.cappedByStage) && !lvCost.maxed;
      const starCost = computeHeroPromoteCost(star);

      const canLv =
        !lvCost.maxed &&
        !isStageCapped &&
        gear.level < MAX_UPGRADE_LEVEL &&
        s.currencies.gold >= lvCost.gold;
      const canStar =
        !starCost.maxed &&
        star < MAX_STAR_TIER &&
        s.currencies.gears >= starCost.gears &&
        s.currencies.trainingTomes >= starCost.tomes;

      const fxActive = this.recentHeroEffect?.id === id ? this.recentHeroEffect : null;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = [
        'camp-hero-card',
        'v5-rail-tile',
        isDeployed ? 'is-deployed' : '',
        isSelected ? 'is-active-detail' : '',
        canLv || canStar ? 'is-upgradable' : '',
        fxActive?.kind === 'LEVEL' ? 'is-fx-level' : '',
        fxActive?.kind === 'PROMOTE' ? 'is-fx-promote' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.dataset.testid = `camp-hero-${id}`;
      card.dataset.deployed = isDeployed ? 'true' : 'false';
      card.ariaLabel = `${meta.name} (${elMeta.name})`;
      card.title = meta.name;
      card.style.setProperty('--el-color', elMeta.colorHex);
      card.innerHTML = `
        <img class="v5-rail-portrait" src="./assets/characters/${id}.png" alt="${meta.name}" />
        ${isDeployed ? '<span class="v5-rail-deployed-pin" aria-hidden="true"></span>' : ''}
        ${canLv || canStar ? '<span class="camp-upgradable-dot v5-rail-dot" aria-label="강화 가능"></span>' : ''}
      `;
      card.addEventListener('click', () => {
        this.selectedUpgradeHeroId = id;
        this.lastSpendDeltas = {};
        if (this.lastState) this.renderCurrentState();
      });
      rail.appendChild(card);
    }

    // CENTER 40%: Selected Hero Big Artwork + 3 Horizontal Growth Gauges (HP, ATK, Synergy ★)
    const selId = this.selectedUpgradeHeroId;
    const selMeta = CHARACTER_DISPLAY_META[selId];
    const selElMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[selId]];
    const selDeployed = selId === 'kasim' || s.activeSquadIds.includes(selId);
    const selGear = s.squadGear[selId];
    const selStar = s.starTiers[selId] ?? 1;
    const selLvCost = computeHeroLevelCost(selGear.level, discount, growthCap);
    const selStageCapped = Boolean(selLvCost.cappedByStage) && !selLvCost.maxed;
    const selStarCost = computeHeroPromoteCost(selStar);
    const selPreview = computeHeroUpgradePreview(selId, selGear.level, selStar, selGear);
    const wMeta = GEAR_RARITY_META[selGear.weaponRarity];
    const tMeta = GEAR_RARITY_META[selGear.trinketRarity];
    const selFx = this.recentHeroEffect?.id === selId ? this.recentHeroEffect : null;

    const hpDiff = Math.max(0, selPreview.hpAfter - selPreview.hpBefore);
    const atkDiff = Math.max(0, selPreview.atkAfter - selPreview.atkBefore);
    const hpMaxRef = computeHeroUpgradePreview(selId, MAX_UPGRADE_LEVEL, selStar, selGear).hpBefore;
    const atkMaxRef = computeHeroUpgradePreview(selId, MAX_UPGRADE_LEVEL, selStar, selGear).atkBefore;
    const hpCurPct = Math.min(100, Math.round((selPreview.hpBefore / Math.max(1, hpMaxRef)) * 100));
    const hpNextPct = Math.min(100, Math.round((selPreview.hpAfter / Math.max(1, hpMaxRef)) * 100));
    const atkCurPct = Math.min(100, Math.round((selPreview.atkBefore / Math.max(1, atkMaxRef)) * 100));
    const atkNextPct = Math.min(100, Math.round((selPreview.atkAfter / Math.max(1, atkMaxRef)) * 100));

    const synMaxRef = 160;
    const synCurPct = Math.min(100, Math.round((selPreview.synergyScaleBefore / synMaxRef) * 100));
    const synNextPct = Math.min(100, Math.round((selPreview.synergyScaleAfter / synMaxRef) * 100));
    const synDiff = Math.max(0, selPreview.synergyScaleAfter - selPreview.synergyScaleBefore);
    const starPips = Array.from({ length: MAX_STAR_TIER }, (_, i) => {
      if (i < selStar) return '<span class="camp-pip is-on">★</span>';
      if (!selStarCost.maxed && i === selStar) return '<span class="camp-pip is-next">★</span>';
      return '<span class="camp-pip">☆</span>';
    }).join('');

    const centerStage = document.createElement('div');
    centerStage.className = [
      'v5-squad-stage',
      'camp-hero-detail-panel',
      selFx?.kind === 'LEVEL' ? 'is-fx-level' : '',
      selFx?.kind === 'PROMOTE' ? 'is-fx-promote' : '',
    ]
      .filter(Boolean)
      .join(' ');
    centerStage.dataset.testid = 'camp-hero-detail-panel';
    centerStage.style.setProperty('--el-color', selElMeta.colorHex);
    centerStage.innerHTML = `
      ${selFx ? `<span class="camp-hero-fx-float">${selFx.statText}</span>` : ''}
      <div class="v5-stage-header">
        <div class="camp-detail-name-row">
          <strong>${selMeta.name}</strong>
          <span class="camp-el-pill" style="border-color:${selElMeta.colorHex};color:${selElMeta.colorHex}">${selElMeta.icon} ${selElMeta.name}</span>
          ${selDeployed ? '<span class="camp-deployed-badge">출전 중</span>' : ''}
        </div>
        <div class="camp-detail-sub">
          ${selMeta.role} · <span data-testid="hero-lv-${selId}">Lv.${selGear.level}</span> · <span class="camp-star-badge" data-testid="hero-star-${selId}">${'★'.repeat(selStar)}</span>
        </div>
        <div class="v5-gear-badges" data-testid="hero-gear-badges-${selId}">
          <span class="v5-gear-badge" data-testid="hero-weapon-badge-${selId}" style="--gear-color:${wMeta.colorHex}">⚔ 무기: ${wMeta.label}</span>
          <span class="v5-gear-badge" data-testid="hero-trinket-badge-${selId}" style="--gear-color:${tMeta.colorHex}">💍 장신구: ${tMeta.label}</span>
        </div>
      </div>
      <div class="v5-stage-portrait-wrap">
        <img class="v5-stage-portrait" src="./assets/characters/${selId}.png" alt="${selMeta.name}" />
      </div>
      <div class="camp-hero-gauges v5-stage-gauges" data-testid="hero-gauges-${selId}">
        <div class="camp-inc-row" data-hero-gauge="hp">
          <div class="camp-inc-head">
            <span>체력 HP</span>
            <span class="camp-inc-val">${selPreview.hpBefore}${!selLvCost.maxed && hpDiff > 0 ? ` <em class="is-plus">(+${hpDiff})</em>` : ''}</span>
          </div>
          <div class="camp-inc-bar">
            <div class="camp-inc-after" style="width:${selLvCost.maxed ? hpCurPct : hpNextPct}%"></div>
            <div class="camp-inc-cur" style="width:${hpCurPct}%"></div>
          </div>
        </div>
        <div class="camp-inc-row" data-hero-gauge="atk">
          <div class="camp-inc-head">
            <span>공격 ATK</span>
            <span class="camp-inc-val">${selPreview.atkBefore}${!selLvCost.maxed && atkDiff > 0 ? ` <em class="is-plus">(+${atkDiff})</em>` : ''}</span>
          </div>
          <div class="camp-inc-bar">
            <div class="camp-inc-after is-atk" style="width:${selLvCost.maxed ? atkCurPct : atkNextPct}%"></div>
            <div class="camp-inc-cur is-atk" style="width:${atkCurPct}%"></div>
          </div>
        </div>
        <div class="camp-inc-row" data-hero-gauge="syn">
          <div class="camp-inc-head">
            <span>상생 공명 ${starPips}</span>
            <span class="camp-inc-val">${selPreview.synergyScaleBefore}%${!selStarCost.maxed ? ` <em class="is-plus">(+${synDiff}%)</em>` : ''}</span>
          </div>
          <div class="camp-inc-bar">
            <div class="camp-inc-after is-syn" style="width:${selStarCost.maxed ? synCurPct : synNextPct}%"></div>
            <div class="camp-inc-cur is-syn" style="width:${synCurPct}%"></div>
          </div>
        </div>
      </div>
    `;

    const setHeroGaugePreview = (kind: 'LEVEL' | 'PROMOTE', active: boolean) => {
      const hpRow = centerStage.querySelector<HTMLElement>('[data-hero-gauge="hp"]');
      const atkRow = centerStage.querySelector<HTMLElement>('[data-hero-gauge="atk"]');
      const synRow = centerStage.querySelector<HTMLElement>('[data-hero-gauge="syn"]');
      hpRow?.classList.toggle('is-preview-active', active && kind === 'LEVEL');
      atkRow?.classList.toggle('is-preview-active', active && kind === 'LEVEL');
      synRow?.classList.toggle('is-preview-active', active && kind === 'PROMOTE');
    };

    // RIGHT 35%: Permanent 보급함(N) + 30% 할인 Utility Bar + 3-Card Compact Action Stack (레벨업 · 보급상자 구매 · 성급 승급)
    const actionsCol = document.createElement('div');
    actionsCol.className = 'v5-squad-actions v5-actions-3stack';
    actionsCol.dataset.testid = 'v5-squad-actions';

    const utilityRow = document.createElement('div');
    utilityRow.className = 'v5-utility-row';

    const { common, rare, legend } = s.currencies.unopenedChests;
    const totalOwnedChests = common + rare + legend;
    const totalChestsAvailable = totalOwnedChests + s.matchStats.dailyFreeChestsRemaining;
    const showSupply = shouldShowSupplyDrawerChip(
      totalOwnedChests,
      s.matchStats.dailyFreeChestsRemaining
    );

    const supplyChip = document.createElement('button');
    supplyChip.type = 'button';
    supplyChip.className = [
      'v5-supply-chip-btn',
      this.supplyDrawerOpen ? 'is-open' : '',
      !showSupply ? 'is-empty' : '',
    ]
      .filter(Boolean)
      .join(' ');
    supplyChip.dataset.testid = 'btn-toggle-supply-drawer';
    supplyChip.innerHTML = showSupply
      ? `🎁 보급함 (${totalChestsAvailable})<span class="v5-supply-alert-dot" data-testid="supply-drawer-alert-dot" aria-label="수령 가능"></span>`
      : '🎁 보급함 (0)';
    supplyChip.addEventListener('click', () => {
      this.supplyDrawerOpen = !this.supplyDrawerOpen;
      this.renderSquadTab(s);
    });
    utilityRow.appendChild(supplyChip);

    utilityRow.appendChild(this.createAdDiscountChip(s));
    actionsCol.appendChild(utilityRow);

    if (this.supplyDrawerOpen) {
      const drawer = document.createElement('div');
      drawer.className = 'v5-supply-drawer';
      drawer.dataset.testid = 'camp-supply-drawer';

      const drawerHead = document.createElement('div');
      drawerHead.className = 'v5-drawer-head';
      drawerHead.innerHTML = `<span>🎁 보급함 (${totalOwnedChests} 보유)</span>`;
      const closeDrawerBtn = document.createElement('button');
      closeDrawerBtn.type = 'button';
      closeDrawerBtn.className = 'v5-drawer-close';
      closeDrawerBtn.textContent = '✕';
      closeDrawerBtn.addEventListener('click', () => {
        this.supplyDrawerOpen = false;
        this.renderSquadTab(s);
      });
      drawerHead.appendChild(closeDrawerBtn);
      drawer.appendChild(drawerHead);

      if (!showSupply) {
        const emptyHint = document.createElement('div');
        emptyHint.className = 'v5-drawer-empty';
        emptyHint.textContent = '보유 상자가 없습니다 · 아래 상자 카드에서 구매하세요';
        drawer.appendChild(emptyHint);
      }

      const highestOwnedTier: ChestTier | null =
        legend > 0 ? 'legend' : rare > 0 ? 'rare' : common > 0 ? 'common' : null;

      if (totalOwnedChests > 0 && highestOwnedTier) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'camp-mini-btn is-chest-ready v5-drawer-btn';
        openBtn.dataset.testid = 'btn-open-supply-chest';
        openBtn.textContent = `보급 상자 열기 (${totalOwnedChests})`;
        openBtn.addEventListener('click', () => {
          const res = this.callbacks.onOpenChest(highestOwnedTier);
          if (res.opened && res.targetChar && res.rarity) {
            this.pendingChestReveal = res;
            const heroName = CHARACTER_DISPLAY_META[res.targetChar].name;
            const slotLabel = res.slot === 'weapon' ? '무기' : '장신구';
            const rarLabel = GEAR_RARITY_META[res.rarity].label;
            this.feedbackText = res.upgraded
              ? `${heroName} ${rarLabel} ${slotLabel} 장착!`
              : `중복 장비 → +${res.refundGold}G 환급`;
          }
          if (this.lastState) this.renderCurrentState();
        });
        drawer.appendChild(openBtn);

        const promoteFrom: 'common' | 'rare' | null =
          common > 0 ? 'common' : rare > 0 ? 'rare' : null;
        if (promoteFrom) {
          const promoteCost = computeChestPromoteCost(promoteFrom);
          const promAcb = createActionCostButton({
            testId: 'btn-ad-promote-chest',
            variant: 'compact',
            label: promoteFrom === 'common' ? '상자 승격 (일반→희귀)' : '상자 승격 (희귀→전설)',
            requirements: [
              { key: 'gold', have: s.currencies.gold, cost: promoteCost.gold },
              { key: 'gears', have: s.currencies.gears, cost: promoteCost.gears },
            ],
            rollDeltas: this.lastSpendDeltas,
            onClick: () => {
              const ok = this.callbacks.onPromoteChestViaAd(promoteFrom);
              this.feedbackText = ok
                ? promoteFrom === 'common'
                  ? '일반 상자 → 희귀 승격!'
                  : '희귀 상자 → 전설 승격!'
                : '재화가 부족합니다.';
              if (this.lastState) this.renderCurrentState();
            },
          });
          drawer.appendChild(promAcb.el);
        }

        const mergeFrom: 'common' | 'rare' =
          common >= CHEST_MERGE_COUNT
            ? 'common'
            : rare >= CHEST_MERGE_COUNT
              ? 'rare'
              : rare > common
                ? 'rare'
                : 'common';
        const mergeHave = s.currencies.unopenedChests[mergeFrom];
        if (mergeHave > 0) {
          const canMerge = mergeHave >= CHEST_MERGE_COUNT;
          const mergeBtn = document.createElement('button');
          mergeBtn.type = 'button';
          mergeBtn.className = canMerge
            ? 'camp-mini-btn is-chest-ready is-affordable v5-drawer-btn'
            : 'camp-mini-btn v5-drawer-btn';
          mergeBtn.dataset.testid = 'btn-merge-chest';
          mergeBtn.disabled = !canMerge;
          mergeBtn.textContent = `3개 합성 (${Math.min(mergeHave, CHEST_MERGE_COUNT)}/${CHEST_MERGE_COUNT})`;
          mergeBtn.addEventListener('click', () => {
            const ok = this.callbacks.onMergeChests?.(mergeFrom) ?? false;
            this.feedbackText = ok ? '상자 3개 → 상위 상자 합성!' : '동일 등급 3개 필요';
            if (this.lastState) this.renderCurrentState();
          });
          drawer.appendChild(mergeBtn);
        }
      }

      if (s.matchStats.dailyFreeChestsRemaining > 0) {
        const freeBtn = document.createElement('button');
        freeBtn.type = 'button';
        freeBtn.className = 'camp-mini-btn camp-free-btn v5-drawer-btn';
        freeBtn.dataset.testid = 'btn-free-supply-chest';
        freeBtn.textContent = `무료 보급 (${s.matchStats.dailyFreeChestsRemaining}/3)`;
        freeBtn.addEventListener('click', () => {
          const ok = this.callbacks.onClaimFreeChest();
          this.feedbackText = ok ? '무료 일반 상자 1개 수령!' : '오늘 무료 보급 완료';
          if (this.lastState) this.renderCurrentState();
        });
        drawer.appendChild(freeBtn);
      }

      actionsCol.appendChild(drawer);
    }

    const levelAcb = createActionCostButton({
      testId: `btn-level-${selId}`,
      variant: 'compact',
      label: selLvCost.maxed ? '최고 레벨' : '레벨업',
      requirements: [{ key: 'gold', have: s.currencies.gold, cost: selLvCost.gold }],
      maxed: selLvCost.maxed,
      maxedText: 'Lv.50 MAX',
      stageCapped: selStageCapped,
      capLockText: `🔒 적 Lv.${unlockStage} 격파 해금 (최대 Lv.${growthCap})`,
      rollDeltas: this.lastSpendDeltas,
      onClick: () => {
        const ok = this.callbacks.onUpgradeHeroLevel(selId);
        if (ok) {
          this.feedbackText = `${selMeta.name} Lv.${selGear.level + 1} 달성!`;
          triggerHeroFx(selId, 'LEVEL', `+HP ${hpDiff} / +ATK ${atkDiff}`);
        } else {
          this.feedbackText = '금화가 부족합니다.';
        }
        if (this.lastState) this.renderCurrentState();
      },
      onHoverChange: (on) => setHeroGaugePreview('LEVEL', on),
    });

    // Equipment Supply Chest Shop Card (Random Hero Gear Drop + Auto Equip Stronger / Refund Duplicate)
    const chestShopCard = document.createElement('div');
    chestShopCard.className = 'v5-chest-shop-card';
    chestShopCard.dataset.testid = 'v5-chest-shop-card';

    const shopTabs = document.createElement('div');
    shopTabs.className = 'v5-chest-shop-tabs';

    const makeShopTab = (tier: 'common' | 'rare', label: string) => {
      const tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.className =
        this.selectedShopChestTier === tier ? 'v5-chest-tab-btn is-active' : 'v5-chest-tab-btn';
      tBtn.dataset.testid = `btn-shop-tier-${tier}`;
      tBtn.textContent = label;
      tBtn.addEventListener('click', () => {
        this.selectedShopChestTier = tier;
        this.renderSquadTab(s);
      });
      return tBtn;
    };

    shopTabs.append(
      makeShopTab('common', '📦 일반 상자'),
      makeShopTab('rare', '💎 희귀 상자')
    );

    const shopCost = computeChestPurchaseCost(this.selectedShopChestTier);
    const shopReqs: ActionCostRequirement[] = [
      { key: 'gold', have: s.currencies.gold, cost: shopCost.gold },
    ];
    if (shopCost.gears > 0) {
      shopReqs.push({ key: 'gears', have: s.currencies.gears, cost: shopCost.gears });
    }

    const chestShopAcb = createActionCostButton({
      testId: 'btn-purchase-chest',
      variant: 'compact',
      label: '상자 구매 · 즉시 개봉',
      requirements: shopReqs,
      rollDeltas: this.lastSpendDeltas,
      onClick: () => {
        const res = this.callbacks.onPurchaseAndOpenChest?.(this.selectedShopChestTier);
        if (res && res.opened && res.targetChar && res.rarity) {
          this.pendingChestReveal = res;
          const heroName = CHARACTER_DISPLAY_META[res.targetChar].name;
          const slotLabel = res.slot === 'weapon' ? '무기' : '장신구';
          const rarLabel = GEAR_RARITY_META[res.rarity].label;
          this.feedbackText = res.upgraded
            ? `${heroName} ${rarLabel} ${slotLabel} 자동 장착!`
            : `중복 장비(${heroName}) → +${res.refundGold}G 환급`;
        } else {
          this.feedbackText = '재화가 부족합니다.';
        }
        if (this.lastState) this.renderCurrentState();
      },
    });
    chestShopCard.append(shopTabs, chestShopAcb.el);

    const promoteAcb = createActionCostButton({
      testId: `btn-promote-${selId}`,
      variant: 'compact',
      label: selStarCost.maxed
        ? '5★ MAX'
        : `성급 승급 ${'★'.repeat(selStar)}→${'★'.repeat(selStar + 1)}`,
      requirements: [
        { key: 'gears', have: s.currencies.gears, cost: selStarCost.gears },
        { key: 'trainingTomes', have: s.currencies.trainingTomes, cost: selStarCost.tomes },
      ],
      maxed: selStarCost.maxed,
      maxedText: '5★ 최고 성급',
      rollDeltas: this.lastSpendDeltas,
      onClick: () => {
        const ok = this.callbacks.onPromoteHeroStar(selId);
        if (ok) {
          this.feedbackText = `${selMeta.name} ${selStar + 1}성 승급!`;
          triggerHeroFx(selId, 'PROMOTE', `${selStar + 1}★ 상생 ${selPreview.synergyScaleAfter}%!`);
        } else {
          this.feedbackText = '태엽 또는 교본이 부족합니다.';
        }
        if (this.lastState) this.renderCurrentState();
      },
      onHoverChange: (on) => setHeroGaugePreview('PROMOTE', on),
    });

    actionsCol.append(levelAcb.el, chestShopCard, promoteAcb.el);

    deck.append(rail, centerStage, actionsCol);
    this.panelSquad.appendChild(deck);

    const revealOverlay = this.renderChestRevealOverlay();
    if (revealOverlay) {
      this.panelSquad.appendChild(revealOverlay);
    }
  }

  public destroy(): void {
    this.clearAllTimers();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
