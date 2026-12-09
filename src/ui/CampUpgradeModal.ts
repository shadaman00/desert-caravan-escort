import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  ELEMENT_CORE_LABEL_MAP,
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_ORDER,
  ELEMENT_SYNERGY_PAIRS,
  SUPPORT_UNIT_SPECS,
  SYNERGY_LINK_SPECS,
  TURRET_ELEMENT_MAP,
  computeSynergyLinkTier,
  computeSynergyScale,
  getHeroSynergyCodexDetail,
  getStageEnemyScout,
  type CharacterId,
  type DeckPresetSpec,
  type ElementPairId,
  type ElementType,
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
  RESOURCE_DISPLAY_META,
  type ChestTier,
  type ResourceKey,
} from '@/data/upgradeItemData';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import {
  computeChestPromoteCost,
  computeGrowthLevelCap,
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeHeroUpgradePreview,
  computeSquadCombatPower,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import { computeWagonMaxHp, computeWagonSpeed } from '@/systems/WagonController';
import { createWuXingPentagonWidget, type WuXingWheelViewMode } from './WuXingPentagonSvg';

export type CampTabId = 'FORMATION' | 'SQUAD' | 'WAGON';
export type WagonPreviewFxKind = 'NONE' | 'EQUIP' | 'ARMOR' | 'ENGINE' | 'TURRET';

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
  onMergeChests?: (fromTier: 'common' | 'rare') => boolean;
  onSwapSquadMember: (slotIndex: number, mercId: SupportCharacterId) => boolean;
  onApplyDeckPreset?: (presetId: DeckPresetSpec['id']) => void;
}

const RESOURCE_ICON_SVG: Record<ResourceKey, string> = {
  gold: `<svg class="camp-res-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="#facc15" stroke="#854d0e" stroke-width="1.4"/><circle cx="8" cy="8" r="3.4" fill="none" stroke="#fef9c3" stroke-width="1.1"/></svg>`,
  gears: `<svg class="camp-res-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.3" fill="none" stroke="#38bdf8" stroke-width="2.2"/><circle cx="8" cy="8" r="1.7" fill="#bae6fd"/><path d="M8 1.2v2M8 12.8v2M1.2 8h2M12.8 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M12.8 3.2l-1.4 1.4M4.6 11.4l-1.4 1.4" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  steelPlates: `<svg class="camp-res-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10" rx="2" fill="#94a3b8" stroke="#e2e8f0" stroke-width="1.3"/><circle cx="4.6" cy="5.4" r="0.9" fill="#1e293b"/><circle cx="11.4" cy="5.4" r="0.9" fill="#1e293b"/><circle cx="4.6" cy="10.6" r="0.9" fill="#1e293b"/><circle cx="11.4" cy="10.6" r="0.9" fill="#1e293b"/></svg>`,
  trainingTomes: `<svg class="camp-res-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.8A1.8 1.8 0 0 1 4.8 1H13v13H4.8A1.8 1.8 0 0 1 3 12.2z" fill="#7e22ce" stroke="#e9d5ff" stroke-width="1.2"/><path d="M5.5 4.5h5.2M5.5 7.5h4.2" stroke="#f3e8ff" stroke-width="1.3" stroke-linecap="round"/></svg>`,
};

interface ResourceWidgetRefs {
  wrap: HTMLElement;
  pill: HTMLButtonElement;
  valEl: HTMLElement;
  deltaSlot: HTMLElement;
  tooltipEl: HTMLElement;
  key: ResourceKey;
  unitLabel: string;
  deltaSuffix: string;
}

/**
 * Full-Viewport Zero-Scroll 3-Tab Camp & Expedition Hub (v3.9):
 * 1) FORMATION (Preset-free 5-slot swap + Wu Xing pulse + counter flash + active synergy summary + Codex Popover)
 * 2) SQUAD (Investment Chest Promote + 3-Merge + Scoped Chest Reveal + Split Level/Promote Cards)
 * 3) WAGON (2-Col Real-Time Wagon Preview Stage with Equip/Upgrade VFX + 5 Part Cards)
 */
export class CampUpgradeModal {
  private readonly overlayEl: HTMLElement;
  private readonly callbacks: CampUpgradeCallbacks;
  private readonly cleanups: Array<() => void> = [];
  private readonly timerIds = new Set<number>();

  private activeTab: CampTabId = 'FORMATION';
  private selectedSlotIdx = 0;
  private wheelViewMode: WuXingWheelViewMode = 'SYNERGY';
  private selectedWheelElement: ElementType | null = null;
  private selectedCodexChar: CharacterId = 'kasim';
  private detailExpanded = false;
  private codexPopoverOpen = false;
  private scoutHighlightActive = false;
  private feedbackText = '출전 편성과 오행 공명을 확인하고 대원·마차를 정비하세요.';

  private readonly resourceWidgets = new Map<ResourceKey, ResourceWidgetRefs>();
  private openTooltipKey: ResourceKey | null = null;
  private prevCurrencies: Record<ResourceKey, number> | null = null;

  private readonly stageBadgeEl: HTMLElement;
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
  private readonly codexPopoverEl: HTMLElement;

  private pendingWheelPulse: { elements: ElementType[]; pairs: ElementPairId[] } | null = null;
  private pendingChestReveal: ChestOpenOutcome | null = null;
  private recentHeroEffect: { id: CharacterId; kind: 'LEVEL' | 'PROMOTE'; statText: string } | null =
    null;
  private wagonPreviewFx: WagonPreviewFxKind = 'NONE';

  private lastState: ArenaSaveStateV3 | null = null;
  private lastRenderedState: ArenaSaveStateV3 | null = null;
  private lastRenderedTab: CampTabId | null = null;
  private lastRenderedFeedback: string | null = null;
  private lastRenderedDetailExpanded: boolean | null = null;
  private lastRenderedPopoverOpen: boolean | null = null;
  private lastRenderedCodexChar: CharacterId | null = null;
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

    // Top Header: Stage + Animated CP + 4 Visual Resource Pills + Depart / Close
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

    titleGroup.append(title, stageBadge, cpWrap);

    const resourceRow = document.createElement('div');
    resourceRow.className = 'camp-resources';

    const makeResPill = (
      key: ResourceKey,
      testId: string,
      unitLabel: string,
      deltaSuffix: string
    ) => {
      const meta = RESOURCE_DISPLAY_META[key];
      const wrap = document.createElement('div');
      wrap.className = 'camp-res-wrap';
      wrap.style.setProperty('--res-color', meta.colorHex);

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'camp-res-pill';
      pill.dataset.testid = testId;
      pill.title = `${meta.label} — 용도: ${meta.usage} | 획득처: ${meta.sources}`;

      const valEl = document.createElement('span');
      valEl.className = 'camp-res-val';
      valEl.textContent = `${unitLabel} 0`;
      pill.innerHTML = RESOURCE_ICON_SVG[key];
      pill.appendChild(valEl);

      const tooltipEl = document.createElement('div');
      tooltipEl.className = 'camp-res-tooltip';
      tooltipEl.dataset.testid = `tooltip-${testId}`;
      tooltipEl.innerHTML = `
        <strong style="color:${meta.colorHex}">${meta.label}</strong>
        <div><b>용도:</b> ${meta.usage}</div>
        <div><b>획득처:</b> ${meta.sources}</div>
      `;

      const deltaSlot = document.createElement('span');
      deltaSlot.className = 'camp-res-delta-slot';

      const onPillClick = (e: MouseEvent) => {
        e.stopPropagation();
        this.openTooltipKey = this.openTooltipKey === key ? null : key;
        this.syncTooltipVisibility();
      };
      pill.addEventListener('click', onPillClick);
      this.cleanups.push(() => pill.removeEventListener('click', onPillClick));

      wrap.append(pill, tooltipEl, deltaSlot);
      resourceRow.appendChild(wrap);
      this.resourceWidgets.set(key, {
        wrap,
        pill,
        valEl,
        deltaSlot,
        tooltipEl,
        key,
        unitLabel,
        deltaSuffix,
      });
    };

    makeResPill('gold', 'camp-gold', '금화', 'G');
    makeResPill('gears', 'camp-gears', '태엽', '태엽');
    makeResPill('steelPlates', 'camp-plates', '강철판', '판');
    makeResPill('trainingTomes', 'camp-tomes', '교본', '교본');

    const closeTooltips = () => {
      if (this.openTooltipKey !== null) {
        this.openTooltipKey = null;
        this.syncTooltipVisibility();
      }
    };
    modal.addEventListener('click', closeTooltips);
    this.cleanups.push(() => modal.removeEventListener('click', closeTooltips));

    const headerActions = document.createElement('div');
    headerActions.className = 'camp-header-actions';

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

    headerActions.append(departBtn, closeBtn);
    header.append(titleGroup, resourceRow, headerActions);

    // Role-Based 3-Tab Strip + Feedback
    const navBar = document.createElement('div');
    navBar.className = 'camp-nav-bar';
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
        this.codexPopoverOpen = false;
        this.pendingChestReveal = null;
        this.openTooltipKey = null;
        this.syncTooltipVisibility();
        this.renderCurrentState();
      };
      btn.addEventListener('click', onClick);
      this.cleanups.push(() => btn.removeEventListener('click', onClick));
      this.tabButtons.set(id, btn);
      tabGroup.appendChild(btn);
      return btn;
    };

    addTab('FORMATION', 'camp-tab-formation', '1. 출전 편성');
    const squadTabBtn = addTab('SQUAD', 'camp-tab-squad', '2. 대원 강화 · 보급');
    const squadBadge = document.createElement('span');
    squadBadge.className = 'camp-tab-badge hidden';
    squadBadge.dataset.testid = 'camp-tab-squad-badge';
    this.squadTabBadgeEl = squadBadge;
    squadTabBtn.appendChild(squadBadge);
    addTab('WAGON', 'camp-tab-wagon', '3. 마차 정비');

    const feedback = document.createElement('span');
    feedback.className = 'camp-feedback';
    feedback.dataset.testid = 'camp-feedback-msg';
    this.feedbackEl = feedback;

    navBar.append(tabGroup, feedback);

    // Body Panels (3 Tabs)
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

    // Popover Overlay for Full Wu Xing Codex
    const codexPopover = document.createElement('div');
    codexPopover.className = 'camp-codex-popover-backdrop hidden';
    codexPopover.dataset.testid = 'camp-codex-popover';
    const onBackdropClick = (e: MouseEvent) => {
      if (e.target === codexPopover) {
        this.codexPopoverOpen = false;
        this.renderCurrentState();
      }
    };
    codexPopover.addEventListener('click', onBackdropClick);
    this.cleanups.push(() => codexPopover.removeEventListener('click', onBackdropClick));
    this.codexPopoverEl = codexPopover;

    modal.append(header, navBar, body, codexPopover);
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

  private syncTooltipVisibility(): void {
    this.resourceWidgets.forEach((w, key) => {
      w.wrap.classList.toggle('is-tooltip-open', this.openTooltipKey === key);
    });
  }

  private spawnResourceDelta(key: ResourceKey, delta: number): void {
    if (delta === 0) return;
    const widget = this.resourceWidgets.get(key);
    if (!widget) return;

    const el = document.createElement('span');
    el.className = delta > 0 ? 'camp-res-delta is-plus' : 'camp-res-delta is-minus';
    el.textContent = `${delta > 0 ? '+' : ''}${delta}${widget.deltaSuffix}`;
    widget.deltaSlot.appendChild(el);
    this.scheduleTimer(() => {
      el.remove();
    }, 820);
  }

  private animateCombatPower(targetCp: number): void {
    if (this.prevCp === null) {
      this.prevCp = targetCp;
      this.displayedCp = targetCp;
      this.cpBadgeEl.textContent = `전투력 ${targetCp}`;
      return;
    }
    if (this.prevCp === targetCp) {
      this.cpBadgeEl.textContent = `전투력 ${targetCp}`;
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
      this.cpBadgeEl.textContent = `전투력 ${targetCp}`;
      return;
    }

    if (this.cpAnimRafId !== null) {
      window.cancelAnimationFrame(this.cpAnimRafId);
      this.cpAnimRafId = null;
    }

    const startTime = performance.now();
    const durationMs = 450;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(fromCp + (targetCp - fromCp) * eased);
      this.displayedCp = val;
      this.cpBadgeEl.textContent = `전투력 ${val}`;
      if (t < 1) {
        this.cpAnimRafId = window.requestAnimationFrame(step);
      } else {
        this.cpAnimRafId = null;
        this.displayedCp = targetCp;
        this.cpBadgeEl.textContent = `전투력 ${targetCp}`;
      }
    };
    this.cpAnimRafId = window.requestAnimationFrame(step);
  }

  public setActiveTab(tab: CampTabId): void {
    this.activeTab = tab;
    this.lastRenderedTab = null;
    this.codexPopoverOpen = false;
    this.pendingChestReveal = null;
    this.openTooltipKey = null;
    this.syncTooltipVisibility();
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
      this.detailExpanded = false;
      this.codexPopoverOpen = false;
      this.scoutHighlightActive = false;
      this.pendingChestReveal = null;
      this.recentHeroEffect = null;
      this.wagonPreviewFx = 'NONE';
      this.openTooltipKey = null;
      this.syncTooltipVisibility();
      this.codexPopoverEl.classList.add('hidden');
      this.clearAllTimers();
      this.prevCurrencies = null;
      this.prevCp = null;
      this.displayedCp = null;
      return;
    }
    if (state) {
      if (wasHidden) {
        this.lastRenderedState = null;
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
      this.lastRenderedDetailExpanded === this.detailExpanded &&
      this.lastRenderedPopoverOpen === this.codexPopoverOpen &&
      this.lastRenderedCodexChar === this.selectedCodexChar &&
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
    this.lastRenderedDetailExpanded = this.detailExpanded;
    this.lastRenderedPopoverOpen = this.codexPopoverOpen;
    this.lastRenderedCodexChar = this.selectedCodexChar;
    this.lastRenderedHighlight = this.scoutHighlightActive;
    this.lastRenderedRevealRef = this.pendingChestReveal;
    this.lastRenderedWagonFx = this.wagonPreviewFx;
    this.lastRenderedHeroFx = this.recentHeroEffect;

    this.stageBadgeEl.textContent = `Stage ${s.matchStats.currentStage} (${s.matchStats.winsCount}승)`;
    this.animateCombatPower(computeSquadCombatPower(s));

    const currentCurrencies: Record<ResourceKey, number> = {
      gold: s.currencies.gold,
      gears: s.currencies.gears,
      steelPlates: s.currencies.steelPlates,
      trainingTomes: s.currencies.trainingTomes,
    };
    this.resourceWidgets.forEach((widget, key) => {
      const nextVal = currentCurrencies[key];
      widget.valEl.textContent = `${widget.unitLabel} ${nextVal}`;
      if (this.prevCurrencies && this.prevCurrencies[key] !== nextVal) {
        this.spawnResourceDelta(key, nextVal - this.prevCurrencies[key]);
      }
    });
    this.prevCurrencies = currentCurrencies;

    this.feedbackEl.textContent = this.feedbackText;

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

    this.renderCodexPopover(s);
  }

  private createAdDiscountButton(s: ArenaSaveStateV3): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'camp-mini-btn camp-ad-btn';
    btn.dataset.testid = 'btn-ad-discount';
    btn.disabled = s.matchStats.discountActive;
    btn.textContent = s.matchStats.discountActive ? '30% 할인 적용중' : '30% 할인 (광고)';
    btn.addEventListener('click', () => {
      const ok = this.callbacks.onActivateDiscount();
      this.feedbackText = ok
        ? '다음 강화 금화 30% 할인 활성화!'
        : '이미 강화 30% 할인이 적용 중입니다.';
      if (this.lastState) this.renderCurrentState();
    });
    return btn;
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

  private buildSynergyDisclosureSection(s: ArenaSaveStateV3): HTMLElement {
    const detail = getHeroSynergyCodexDetail(
      this.selectedCodexChar,
      s.activeSquadIds,
      s.wagon.equippedTurret
    );
    const scout = getStageEnemyScout(s.matchStats.currentStage);

    const elMeta = ELEMENT_META[detail.element];
    const strongMeta = ELEMENT_META[detail.strongAgainst];
    const weakMeta = ELEMENT_META[detail.weakAgainst];
    const enemyLeaderMeta = ELEMENT_META[scout.leaderElement];
    const enemyCoreLabel = ELEMENT_CORE_LABEL_MAP[scout.leaderElement];
    const isCounterMatch = scout.weakElements.includes(detail.element);

    const activePairCount = detail.pairs.filter((p) => p.fulfilled).length;

    const wrap = document.createElement('div');
    wrap.className = 'camp-synergy-progressive';

    // Single-line Summary Bar (Zero-Scroll)
    const summaryBar = document.createElement('div');
    summaryBar.className = 'camp-synergy-summary-bar';
    summaryBar.dataset.testid = 'camp-synergy-summary-bar';
    summaryBar.style.setProperty('--el-color', elMeta.colorHex);

    const summaryLeft = document.createElement('div');
    summaryLeft.className = 'camp-summary-left';
    summaryLeft.innerHTML = `
      <img class="camp-summary-avatar" src="./assets/characters/${detail.charId}.png" alt="${detail.charName}" />
      <strong class="camp-summary-hero">${elMeta.icon} ${detail.charName}</strong>
      <span class="camp-codex-status ${detail.soloFulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">1인기 ${detail.soloFulfilled ? '충족' : '대기'}</span>
      <span class="camp-codex-status ${activePairCount > 0 ? 'is-fulfilled' : 'is-unfulfilled'}">2인기 ${activePairCount}/${detail.pairs.length}</span>
      <span class="camp-codex-status ${detail.formationFulfilled ? 'is-fulfilled' : 'is-unfulfilled'}">오행진 ${detail.formationFulfilled ? '충족' : '대기'}</span>
      ${
        isCounterMatch
          ? `<span class="camp-counter-hit-badge" data-testid="camp-hero-counter-badge">Stage ${scout.stage} 카운터 +30%</span>`
          : ''
      }
    `;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'camp-mini-btn camp-summary-toggle';
    toggleBtn.dataset.testid = 'btn-toggle-synergy-detail';
    toggleBtn.textContent = this.detailExpanded ? '상세 접기 ▴' : '상세 보기 ▾';
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.detailExpanded = !this.detailExpanded;
      if (this.lastState) this.renderCurrentState();
    });

    summaryBar.addEventListener('click', () => {
      this.detailExpanded = !this.detailExpanded;
      if (this.lastState) this.renderCurrentState();
    });

    summaryBar.append(summaryLeft, toggleBtn);
    wrap.appendChild(summaryBar);

    if (!this.detailExpanded) {
      return wrap;
    }

    // Expanded 3-Tier Synergy Detail Drawer
    const drawer = document.createElement('div');
    drawer.className = 'camp-synergy-detail-drawer';
    drawer.dataset.testid = 'camp-synergy-detail';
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
            isCounterMatch
              ? `<span class="camp-drawer-matchup is-core-counter" data-testid="camp-drawer-counter-badge">Stage ${scout.stage} 적 ${enemyLeaderMeta.icon}카운터! +30%</span>`
              : `<span class="camp-drawer-matchup">현재 Stage 적: ${enemyLeaderMeta.icon}${enemyCoreLabel}</span>`
          }
        </div>
      </div>
    `;

    const chipPool = CHARACTER_ORDER.filter((id) => CHARACTER_ELEMENT_MAP[id] === detail.element);
    const selectorRow = document.createElement('div');
    selectorRow.className = 'camp-drawer-hero-chips';
    for (const cid of chipPool) {
      const cMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[cid]];
      const cName = cid === 'kasim' ? '카심' : SUPPORT_UNIT_SPECS[cid].name;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className =
        cid === this.selectedCodexChar ? 'camp-mini-btn is-active' : 'camp-mini-btn';
      chip.dataset.testid = `camp-synergy-detail-hero-${cid}`;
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
    wrap.appendChild(drawer);
    return wrap;
  }

  private renderFormationTab(s: ArenaSaveStateV3): void {
    this.panelFormation.innerHTML = '';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);
    const scout = getStageEnemyScout(s.matchStats.currentStage);

    const layout = document.createElement('div');
    layout.className = 'camp-formation-layout';

    // Left Column: Mode Bar + Wu Xing Pentagon + 1-Line Summary + Scout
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

    const btnCodexPopover = document.createElement('button');
    btnCodexPopover.type = 'button';
    btnCodexPopover.className = 'camp-mini-btn camp-codex-trigger-btn';
    btnCodexPopover.dataset.testid = 'btn-open-codex-popover';
    btnCodexPopover.textContent = '전체 도감';
    btnCodexPopover.addEventListener('click', () => {
      this.codexPopoverOpen = true;
      if (this.lastState) this.renderCurrentState();
    });

    modeBar.append(btnSynergyMode, btnCounterMode, btnCodexPopover);

    const wheelWidget = createWuXingPentagonWidget({
      compact: false,
      testId: 'camp-wuxing-wheel',
      onSelectElement: (el) => {
        this.selectedWheelElement = el;
        this.selectedCodexChar = this.pickHeroForElement(el, s.activeSquadIds);
        this.detailExpanded = true;
        if (this.lastState) this.renderCurrentState();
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
      summaryEl.innerHTML = `<strong>${m.icon} ${m.name} 선택</strong> · 상극 우위 <b>${beats.icon} ${beats.name}</b> (+38%)`;
    } else {
      summaryEl.innerHTML = `<strong>활성 상생: ${preview.uniqueElementCount}/5 (ATK +${atkPct}%)</strong> · 2인 링크 ${activePairList.length}개 활성`;
    }

    const scoutMini = document.createElement('div');
    scoutMini.className = 'camp-formation-scout';
    const coreLabel = scout.coreElements
      .map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`)
      .join('·');
    scoutMini.innerHTML = `
      <div><strong>Lv.${scout.stage} ${scout.leaderName} (${scout.difficultyMult.toFixed(2)}×):</strong> ${coreLabel}</div>
      <div class="camp-scout-tip">${scout.hint}</div>
    `;

    wheelCol.append(modeBar, wheelWidget.svg, summaryEl, scoutMini);

    // Right Column: Scout 1-Tap Guide + 5 Active Slots (NO preset buttons) + 7-Mercenary Pool + Active Synergy Strip + Disclosure
    const rosterCol = document.createElement('div');
    rosterCol.className = 'camp-formation-roster-col';

    const recCounterMeta = ELEMENT_META[scout.recommendedCounter];
    const recTurretName =
      scout.recommendedTurret === 'LASER'
        ? '열선 레이저'
        : scout.recommendedTurret === 'MORTAR'
          ? '화염 박격포'
          : '고대 작살포';
    const isRecTurretEquipped = s.wagon.equippedTurret === scout.recommendedTurret;
    const guideBar = document.createElement('div');
    guideBar.className = this.scoutHighlightActive
      ? 'formation-scout-guide is-scout-highlight'
      : 'formation-scout-guide';
    guideBar.dataset.testid = 'formation-scout-guide';
    const guideText = document.createElement('span');
    guideText.innerHTML = `🎯 <strong>Stage ${scout.stage} 추천:</strong> <b style="color:${recCounterMeta.colorHex}">${recCounterMeta.icon}${recCounterMeta.name} 영웅 (+38%)</b> · 추천 포탑 <b>${recTurretName}</b>`;
    const eqRecBtn = document.createElement('button');
    eqRecBtn.type = 'button';
    eqRecBtn.className = isRecTurretEquipped
      ? 'camp-mini-btn is-active'
      : this.scoutHighlightActive
        ? 'camp-mini-btn is-scout-highlight'
        : 'camp-mini-btn';
    eqRecBtn.dataset.testid = 'btn-formation-equip-rec-turret';
    eqRecBtn.disabled = isRecTurretEquipped;
    eqRecBtn.textContent = isRecTurretEquipped ? `${recTurretName} 장착중` : `${recTurretName} 장착`;
    eqRecBtn.addEventListener('click', () => {
      if (this.callbacks.onEquipTurret(scout.recommendedTurret)) {
        this.scoutHighlightActive = false;
        const turretEl = TURRET_ELEMENT_MAP[scout.recommendedTurret];
        this.pendingWheelPulse = { elements: [turretEl], pairs: [] };
        this.feedbackText = `추천 포탑 [${recTurretName}] 장착 완료! (+38% 상극 공명)`;
        if (this.lastState) this.renderCurrentState();
      }
    });
    guideBar.append(guideText, eqRecBtn);

    const activeSlotsRow = document.createElement('div');
    activeSlotsRow.className = 'camp-active-slots';

    const kasimCounter = scout.weakElements.includes('SUN');
    const kasimChip = document.createElement('button');
    kasimChip.type = 'button';
    kasimChip.className = [
      'camp-slot-card',
      'is-fixed',
      this.selectedCodexChar === 'kasim' ? 'is-codex-focus' : '',
      kasimCounter ? 'is-counter-active' : '',
    ]
      .filter(Boolean)
      .join(' ');
    kasimChip.innerHTML = `
      <span class="camp-slot-tag">대장 · ☀태양</span>
      <div class="camp-slot-hero">
        <img src="./assets/characters/kasim.png" alt="카심" />
        <strong>카심</strong>
      </div>
      ${kasimCounter ? '<span class="camp-slot-counter-pill">약점 공략 +38%</span>' : ''}
    `;
    kasimChip.addEventListener('click', () => {
      this.selectedCodexChar = 'kasim';
      this.selectedWheelElement = 'SUN';
      this.detailExpanded = true;
      if (this.lastState) this.renderCurrentState();
    });
    activeSlotsRow.appendChild(kasimChip);

    for (let idx = 0; idx < s.activeSquadIds.length; idx++) {
      const mercId = s.activeSquadIds[idx];
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const isSlotCounter = scout.weakElements.includes(spec.element);
      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className = [
        'camp-slot-card',
        this.selectedSlotIdx === idx ? 'is-selected' : '',
        isSlotCounter ? 'is-counter-active' : '',
      ]
        .filter(Boolean)
        .join(' ');
      slotBtn.dataset.testid = `formation-slot-${idx}`;
      slotBtn.style.setProperty('--el-color', elMeta.colorHex);
      slotBtn.innerHTML = `
        <span class="camp-slot-tag">슬롯 ${idx + 1} · ${elMeta.icon}${elMeta.name}</span>
        <div class="camp-slot-hero">
          <img src="./assets/characters/${mercId}.png" alt="${spec.name}" />
          <strong>${spec.name}</strong>
        </div>
        ${isSlotCounter ? '<span class="camp-slot-counter-pill">약점 공략 +38%</span>' : ''}
      `;
      slotBtn.addEventListener('click', () => {
        this.selectedSlotIdx = idx;
        this.selectedCodexChar = mercId;
        this.selectedWheelElement = spec.element;
        this.feedbackText = `슬롯 ${idx + 1} (${spec.name}) 교체 대상 대기 중 — 아래 대원을 선택하세요.`;
        if (this.lastState) this.renderCurrentState();
      });
      activeSlotsRow.appendChild(slotBtn);
    }

    const benchGrid = document.createElement('div');
    benchGrid.className = 'camp-bench-grid';
    for (const mercId of ALL_MERCENARY_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const deployedIdx = s.activeSquadIds.indexOf(mercId);
      const isDeployed = deployedIdx >= 0;
      const isCounterRec = scout.weakElements.includes(spec.element);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'camp-bench-card',
        isDeployed ? 'is-deployed' : '',
        isCounterRec ? 'is-counter-recommended' : '',
        isCounterRec && this.scoutHighlightActive ? 'is-scout-highlight' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.dataset.testid = `formation-merc-${mercId}`;
      btn.style.setProperty('--el-color', elMeta.colorHex);
      const counterBadgeHtml = isCounterRec
        ? `<span class="camp-counter-badge" data-testid="formation-rec-hero-${mercId}">상극 +38%</span>`
        : '';
      btn.innerHTML = `
        <img class="camp-hero-portrait" src="./assets/characters/${mercId}.png" alt="${spec.name}" />
        <div class="camp-bench-meta">
          <span class="camp-bench-name">${elMeta.icon} ${spec.name} ${counterBadgeHtml}</span>
          <span class="camp-bench-role">${spec.role}</span>
        </div>
        <span class="camp-bench-badge">${isDeployed ? `슬롯${deployedIdx + 1}` : '대기'}</span>
      `;
      btn.addEventListener('click', () => {
        const prevPreview = computeWuXingDeckPreview(s.activeSquadIds);
        this.selectedCodexChar = mercId;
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
          this.feedbackText =
            newlyActivatedPairs.length > 0
              ? `슬롯 ${this.selectedSlotIdx + 1} ${spec.name} 편성! 오행 합동 링크 발동!`
              : `슬롯 ${this.selectedSlotIdx + 1}에 ${spec.name}(${elMeta.icon} ${elMeta.name}) 편성 완료!`;
        }
        if (this.lastState) this.renderCurrentState();
      });
      benchGrid.appendChild(btn);
    }

    // Active Synergy Summary Strip (replaces presetRow with live synergy readout)
    const activeCounters = (['kasim', ...s.activeSquadIds] as CharacterId[]).filter((cid) =>
      scout.weakElements.includes(CHARACTER_ELEMENT_MAP[cid])
    );
    const activePairChipsHtml =
      activePairList.length > 0
        ? activePairList
            .map(
              (p) =>
                `<span class="camp-syn-strip-chip is-pair" style="border-color:${p.colorHex}">${ELEMENT_META[p.a].icon}↔${ELEMENT_META[p.b].icon} ${p.name}</span>`
            )
            .join('')
        : '<span class="camp-syn-strip-chip is-dim">2인 합동 링크 대기</span>';
    const counterChipHtml =
      activeCounters.length > 0
        ? `<span class="camp-syn-strip-chip is-counter">⚔ 상극 +38% (${activeCounters.map((c) => CHARACTER_DISPLAY_META[c].name).join('·')})</span>`
        : '<span class="camp-syn-strip-chip is-dim">상극 영웅 미편성</span>';

    const activeSynStrip = document.createElement('div');
    activeSynStrip.className = 'camp-active-synergy-strip';
    activeSynStrip.dataset.testid = 'camp-active-synergy-strip';
    activeSynStrip.innerHTML = `
      <span class="camp-syn-strip-chip is-resonance">☀ 오행 공명 ${preview.uniqueElementCount}/5 (ATK +${atkPct}%)</span>
      ${activePairChipsHtml}
      ${counterChipHtml}
    `;

    const synergyDisclosure = this.buildSynergyDisclosureSection(s);

    rosterCol.append(guideBar, activeSlotsRow, benchGrid, activeSynStrip, synergyDisclosure);
    layout.append(wheelCol, rosterCol);
    this.panelFormation.appendChild(layout);
  }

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
    const counterMeta = ELEMENT_META[scout.recommendedCounter];

    const TURRET_NAMES: Record<WagonTurretType, string> = {
      HARPOON: '고대 작살포',
      LASER: '열선 레이저',
      MORTAR: '화염 박격포',
    };
    const TURRET_IMG_PATHS: Record<WagonTurretType, string> = {
      HARPOON: './assets/units/turret_harpoon.png',
      LASER: './assets/units/turret_laser.png',
      MORTAR: './assets/units/turret_mortar.png',
    };

    // Top Strategy Banner + Ad Discount Button
    const topBar = document.createElement('div');
    topBar.className = 'camp-wagon-top-bar';
    const stratInfo = document.createElement('div');
    stratInfo.className = 'camp-wagon-strategy-banner';
    stratInfo.innerHTML = `
      <span>🔭 <strong>Stage ${scout.stage} 적 약점:</strong> ${leaderMeta.icon}${scout.leaderName} (${leaderMeta.name}) → </span>
      <span class="camp-wagon-rec-text">${counterMeta.icon} ${TURRET_NAMES[scout.recommendedTurret]} 추천 (+38% 피해)</span>
    `;
    topBar.append(stratInfo, this.createAdDiscountButton(s));

    const layout = document.createElement('div');
    layout.className = 'camp-wagon-layout';

    // Left Column: Real-Time Wagon Preview Stage
    const curHp = computeWagonMaxHp(s.wagon.armorLv);
    const curSpd = Math.round(computeWagonSpeed(s.wagon.engineLv, 1, 1));
    const eqTurret = s.wagon.equippedTurret;
    const eqTurretEl = ELEMENT_META[TURRET_ELEMENT_MAP[eqTurret]];
    const eqTurretLv = s.wagon.turretLevels[eqTurret] ?? 1;

    const previewStage = document.createElement('div');
    previewStage.className = [
      'camp-wagon-preview',
      this.wagonPreviewFx !== 'NONE' ? `is-fx-${this.wagonPreviewFx.toLowerCase()}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    previewStage.dataset.testid = 'camp-wagon-preview';
    previewStage.dataset.equippedTurret = eqTurret;
    previewStage.dataset.fx = this.wagonPreviewFx;
    previewStage.style.setProperty('--turret-el-color', eqTurretEl.colorHex);
    previewStage.innerHTML = `
      <div class="camp-wagon-preview-head">
        <span>실시간 마차 프리뷰</span>
        <span style="color:${eqTurretEl.colorHex}">${eqTurretEl.icon} ${TURRET_NAMES[eqTurret]}</span>
      </div>
      <div class="camp-wagon-stage-arena">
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
      </div>
      <div class="camp-wagon-preview-stats">
        <div class="camp-wagon-stat-chip"><b>최대 HP</b><span>${curHp}</span></div>
        <div class="camp-wagon-stat-chip"><b>이동속도</b><span>${curSpd} px/s</span></div>
        <div class="camp-wagon-stat-chip"><b>포탑 화력</b><span style="color:${eqTurretEl.colorHex}">Lv.${eqTurretLv}</span></div>
      </div>
    `;

    // Right Column: 5 Upgrade / Equip Part Cards
    const wagonGrid = document.createElement('div');
    wagonGrid.className = 'camp-wagon-grid';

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

    const makeCard = (
      title: string,
      lv: number,
      statLine: string,
      btnTestId: string,
      onUpgrade: () => boolean,
      fxKind: WagonPreviewFxKind,
      turretType?: WagonTurretType
    ) => {
      const cost = computeWagonUpgradeCost(lv, discount, growthCap);
      const isStageCapped = Boolean(cost.cappedByStage) && !cost.maxed;
      const hasGold = s.currencies.gold >= cost.gold;
      const hasPlates = s.currencies.steelPlates >= cost.steelPlates;
      const canAfford = !cost.maxed && !isStageCapped && hasGold && hasPlates;
      const isRecommended = Boolean(
        turretType &&
          (turretType === scout.recommendedTurret ||
            scout.weakElements.includes(TURRET_ELEMENT_MAP[turretType]))
      );

      const card = document.createElement('div');
      card.className = isRecommended ? 'camp-item-card is-recommended' : 'camp-item-card';
      const elMeta = turretType ? ELEMENT_META[TURRET_ELEMENT_MAP[turretType]] : null;
      const elBadgeHtml = elMeta
        ? `<div class="camp-card-badges"><span class="camp-el-pill" style="border-color:${elMeta.colorHex};color:${elMeta.colorHex}">${elMeta.icon} ${elMeta.name}</span>${
            isRecommended
              ? `<span class="camp-recommend-pill" data-testid="wagon-recommended-turret">추천 포탑</span>`
              : ''
          }</div>`
        : '';
      const capLockHtml = isStageCapped
        ? `<div class="camp-cap-lock-badge" data-testid="cap-lock-${btnTestId}">🔒 적 마차 Lv.${unlockStage} 격파 시 상한 해금 (최대 Lv.${growthCap})</div>`
        : '';

      const curPct = Math.min(100, Math.round((lv / MAX_UPGRADE_LEVEL) * 100));
      const nextPct = Math.min(100, Math.round((Math.min(MAX_UPGRADE_LEVEL, lv + 1) / MAX_UPGRADE_LEVEL) * 100));

      card.innerHTML = `
        <div class="camp-card-title">${title} <span class="camp-lv-tag">Lv.${lv}${cost.maxed ? '' : `→${lv + 1}`}</span></div>
        ${elBadgeHtml}
        <div class="camp-card-stat">${statLine}</div>
        <div class="camp-part-progress" aria-hidden="true">
          <div class="camp-part-progress-after" style="width:${nextPct}%"></div>
          <div class="camp-part-progress-cur" style="width:${curPct}%"></div>
        </div>
        ${capLockHtml}
      `;

      const actions = document.createElement('div');
      actions.className = 'camp-card-actions';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'camp-upgrade-btn',
        canAfford ? 'is-affordable' : !cost.maxed && !isStageCapped ? 'is-insufficient' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.dataset.testid = btnTestId;
      btn.disabled = !canAfford;
      btn.textContent = cost.maxed
        ? '최고 레벨'
        : isStageCapped
          ? '상한 도달'
          : cost.steelPlates > 0
            ? `강화 (${cost.gold}G · 판 ${s.currencies.steelPlates}/${cost.steelPlates})`
            : `강화 (${cost.gold}G)`;
      btn.addEventListener('click', () => {
        const ok = onUpgrade();
        if (ok) {
          this.feedbackText = `${title} 강화 성공! (Lv.${lv + 1})`;
          triggerWagonFx(fxKind);
        } else {
          this.feedbackText = '재화가 부족합니다.';
        }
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
            triggerWagonFx('EQUIP');
          }
          if (this.lastState) this.renderCurrentState();
        });
        actions.appendChild(eqBtn);
      }

      card.appendChild(actions);
      wagonGrid.appendChild(card);
    };

    const nextHp = computeWagonMaxHp(s.wagon.armorLv + 1);
    makeCard(
      '마차 장갑 내구도',
      s.wagon.armorLv,
      `HP ${curHp} → ${nextHp}`,
      'btn-upgrade-armor',
      () => this.callbacks.onUpgradeArmor(),
      'ARMOR'
    );

    const nextSpd = Math.round(computeWagonSpeed(s.wagon.engineLv + 1, 1, 1));
    makeCard(
      '다족 엔진',
      s.wagon.engineLv,
      `속도 ${curSpd} → ${nextSpd} px/s`,
      'btn-upgrade-engine',
      () => this.callbacks.onUpgradeEngine(),
      'ENGINE'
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
        'TURRET',
        t.type
      );
    }

    layout.append(previewStage, wagonGrid);
    this.panelWagon.append(topBar, layout);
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

  private renderSquadTab(s: ArenaSaveStateV3): void {
    this.panelSquad.innerHTML = '';
    const discount = s.matchStats.discountActive;

    // Top Supply Chests, Investment Promote, 3-Merge & Ad Discount Bar
    const chestBar = document.createElement('div');
    chestBar.className = 'camp-chest-bar camp-squad-top-bar';

    const addChestBtn = (tier: ChestTier, label: string) => {
      const count = s.currencies.unopenedChests[tier];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = count > 0 ? 'camp-mini-btn is-chest-ready' : 'camp-mini-btn';
      btn.dataset.testid = `btn-open-chest-${tier}`;
      btn.disabled = count <= 0;
      btn.textContent = `${label} (${count})`;
      btn.addEventListener('click', () => {
        const res = this.callbacks.onOpenChest(tier);
        if (res.opened && res.targetChar && res.rarity) {
          this.pendingChestReveal = res;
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

    // Investment Chest Promote Button (120G+2 gears / 300G+5 gears)
    const promoteFrom: 'common' | 'rare' | null =
      s.currencies.unopenedChests.common > 0
        ? 'common'
        : s.currencies.unopenedChests.rare > 0
          ? 'rare'
          : null;
    const promoteCost = promoteFrom ? computeChestPromoteCost(promoteFrom) : null;
    const canAffordPromote = Boolean(
      promoteCost &&
        s.currencies.gold >= promoteCost.gold &&
        s.currencies.gears >= promoteCost.gears
    );
    const adPromoteBtn = document.createElement('button');
    adPromoteBtn.type = 'button';
    adPromoteBtn.className = [
      'camp-mini-btn',
      'camp-ad-btn',
      promoteFrom && !canAffordPromote ? 'is-insufficient' : canAffordPromote ? 'is-affordable' : '',
    ]
      .filter(Boolean)
      .join(' ');
    adPromoteBtn.dataset.testid = 'btn-ad-promote-chest';
    adPromoteBtn.disabled = !canAffordPromote;
    adPromoteBtn.textContent =
      promoteFrom === 'common' && promoteCost
        ? `상자 승격: 일반→희귀 (${promoteCost.gold}G·태엽${promoteCost.gears})`
        : promoteFrom === 'rare' && promoteCost
          ? `상자 승격: 희귀→전설 (${promoteCost.gold}G·태엽${promoteCost.gears})`
          : '상자 승격 (없음)';
    adPromoteBtn.addEventListener('click', () => {
      if (!promoteFrom) return;
      const ok = this.callbacks.onPromoteChestViaAd(promoteFrom);
      this.feedbackText = ok
        ? promoteFrom === 'common'
          ? '일반 상자 1개 → 희귀 상자로 투자 승격!'
          : '희귀 상자 1개 → 전설 상자로 투자 승격!'
        : '금화 또는 태엽이 부족합니다.';
      if (this.lastState) this.renderCurrentState();
    });
    chestBar.appendChild(adPromoteBtn);

    // 3-Chest Merge Button
    const mergeFrom: 'common' | 'rare' =
      s.currencies.unopenedChests.common >= CHEST_MERGE_COUNT
        ? 'common'
        : s.currencies.unopenedChests.rare >= CHEST_MERGE_COUNT
          ? 'rare'
          : s.currencies.unopenedChests.rare > s.currencies.unopenedChests.common
            ? 'rare'
            : 'common';
    const mergeHave = s.currencies.unopenedChests[mergeFrom];
    const canMerge = mergeHave >= CHEST_MERGE_COUNT;
    const mergeBtn = document.createElement('button');
    mergeBtn.type = 'button';
    mergeBtn.className = canMerge ? 'camp-mini-btn is-chest-ready is-affordable' : 'camp-mini-btn';
    mergeBtn.dataset.testid = 'btn-merge-chest';
    mergeBtn.disabled = !canMerge;
    mergeBtn.textContent = `3개 합성 (${Math.min(mergeHave, CHEST_MERGE_COUNT)}/${CHEST_MERGE_COUNT})`;
    mergeBtn.title = '동일 등급 상자 3개를 상위 등급 상자 1개로 합성 (추가 재화 0)';
    mergeBtn.addEventListener('click', () => {
      const ok = this.callbacks.onMergeChests?.(mergeFrom) ?? false;
      this.feedbackText = ok
        ? `${mergeFrom === 'common' ? '일반' : '희귀'} 상자 3개 → 상위 상자 1개 합성 완료!`
        : '동일 등급 상자가 3개 이상 필요합니다.';
      if (this.lastState) this.renderCurrentState();
    });
    chestBar.appendChild(mergeBtn);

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
    chestBar.append(freeBtn, this.createAdDiscountButton(s));

    // Deployed-First 8-Hero Upgrade Grid (Split Level Up vs Star Promote)
    const deployedOrder: CharacterId[] = ['kasim', ...s.activeSquadIds];
    const benchOrder = CHARACTER_ORDER.filter((id) => !deployedOrder.includes(id));
    const orderedHeroes: CharacterId[] = [...deployedOrder, ...benchOrder];

    const heroGrid = document.createElement('div');
    heroGrid.className = 'camp-hero-grid';
    const growthCap = computeGrowthLevelCap(
      s.matchStats.highestUnlockedStage,
      s.matchStats.campaignCleared
    );
    const unlockStage = Math.min(10, s.matchStats.highestUnlockedStage);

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

    for (const id of orderedHeroes) {
      const meta = CHARACTER_DISPLAY_META[id];
      const elMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[id]];
      const isDeployed = id === 'kasim' || s.activeSquadIds.includes(id);
      const gear = s.squadGear[id];
      const star = s.starTiers[id] ?? 1;
      const lvCost = computeHeroLevelCost(gear.level, discount, growthCap);
      const isStageCapped = Boolean(lvCost.cappedByStage) && !lvCost.maxed;
      const starCost = computeHeroPromoteCost(star);
      const upgradePreview = computeHeroUpgradePreview(id, gear.level, star, gear);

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

      const wMeta = GEAR_RARITY_META[gear.weaponRarity];
      const tMeta = GEAR_RARITY_META[gear.trinketRarity];
      const capLockHtml = isStageCapped
        ? `<div class="camp-cap-lock-badge" data-testid="cap-lock-hero-${id}">🔒 Lv.${unlockStage} 격파 시 해금</div>`
        : '';

      const fxActive = this.recentHeroEffect?.id === id ? this.recentHeroEffect : null;
      const card = document.createElement('div');
      card.className = [
        'camp-hero-card',
        isDeployed ? 'is-deployed' : '',
        fxActive?.kind === 'LEVEL' ? 'is-fx-level' : '',
        fxActive?.kind === 'PROMOTE' ? 'is-fx-promote' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.dataset.testid = `camp-hero-${id}`;
      card.innerHTML = `
        ${fxActive ? `<span class="camp-hero-fx-float">${fxActive.statText}</span>` : ''}
        <div class="camp-hero-head">
          <span class="camp-hero-identity">
            <img class="camp-hero-portrait" src="./assets/characters/${id}.png" alt="${meta.name}" />
            <strong>${meta.name}</strong>
            ${isDeployed ? '<span class="camp-deployed-badge">출전 중</span>' : ''}
          </span>
          <span class="camp-star-badge ${fxActive?.kind === 'PROMOTE' ? 'is-star-pop' : ''}" data-testid="hero-star-${id}">${'★'.repeat(star)}</span>
        </div>
        <div class="camp-hero-meta">
          <span style="color:${elMeta.colorHex}">${elMeta.icon}${elMeta.name}</span> · <span data-testid="hero-lv-${id}">Lv.${gear.level}</span> · <span style="color:${wMeta.colorHex}">무:${wMeta.label}</span>/<span style="color:${tMeta.colorHex}">장:${tMeta.label}</span>
        </div>
        ${capLockHtml}
      `;

      const splitActions = document.createElement('div');
      splitActions.className = 'camp-hero-split-actions';

      // Left: Level Up (Base Stats)
      const lvCol = document.createElement('div');
      lvCol.className = 'camp-hero-action-col is-level';
      const lvPreviewLine = document.createElement('div');
      lvPreviewLine.className = 'camp-hero-preview-line';
      lvPreviewLine.textContent = lvCost.maxed
        ? `HP ${upgradePreview.hpBefore} · ATK ${upgradePreview.atkBefore}`
        : `HP ${upgradePreview.hpBefore}→${upgradePreview.hpAfter} · ATK ${upgradePreview.atkBefore}→${upgradePreview.atkAfter}`;

      const lvBtn = document.createElement('button');
      lvBtn.type = 'button';
      lvBtn.className = [
        'camp-mini-btn',
        canLv ? 'is-affordable' : !lvCost.maxed && !isStageCapped ? 'is-insufficient' : '',
      ]
        .filter(Boolean)
        .join(' ');
      lvBtn.dataset.testid = `btn-level-${id}`;
      lvBtn.disabled = !canLv;
      lvBtn.textContent = lvCost.maxed
        ? 'MAX'
        : isStageCapped
          ? '상한 도달'
          : `레벨업 ${lvCost.gold}G`;
      lvBtn.addEventListener('click', () => {
        const hpDiff = upgradePreview.hpAfter - upgradePreview.hpBefore;
        const atkDiff = upgradePreview.atkAfter - upgradePreview.atkBefore;
        const ok = this.callbacks.onUpgradeHeroLevel(id);
        if (ok) {
          this.feedbackText = `${meta.name} Lv.${gear.level + 1} 달성!`;
          triggerHeroFx(id, 'LEVEL', `+HP ${hpDiff} / +ATK ${atkDiff}`);
        } else {
          this.feedbackText = '금화가 부족합니다.';
        }
        if (this.lastState) this.renderCurrentState();
      });
      lvCol.append(lvPreviewLine, lvBtn);

      // Right: Star Promote (Synergy Tier Breakthrough)
      const promCol = document.createElement('div');
      promCol.className = 'camp-hero-action-col is-promote';
      const promPreviewLine = document.createElement('div');
      promPreviewLine.className = 'camp-hero-preview-line is-promote-line';
      promPreviewLine.textContent = starCost.maxed
        ? `5★ · 상생 ${upgradePreview.synergyScaleBefore}%`
        : `${upgradePreview.starBefore}★→${upgradePreview.starAfter}★ · 상생 ${upgradePreview.synergyScaleBefore}%→${upgradePreview.synergyScaleAfter}%`;

      const promBtn = document.createElement('button');
      promBtn.type = 'button';
      promBtn.className = [
        'camp-mini-btn',
        'camp-promote-btn',
        canStar ? 'is-affordable' : !starCost.maxed ? 'is-insufficient' : '',
      ]
        .filter(Boolean)
        .join(' ');
      promBtn.dataset.testid = `btn-promote-${id}`;
      promBtn.disabled = !canStar;
      promBtn.textContent = starCost.maxed
        ? '5★ MAX'
        : `승급 태엽${s.currencies.gears}/${starCost.gears}·교본${s.currencies.trainingTomes}/${starCost.tomes}`;
      promBtn.addEventListener('click', () => {
        const ok = this.callbacks.onPromoteHeroStar(id);
        if (ok) {
          this.feedbackText = `${meta.name} ${star + 1}성 승급 완료! 상생 Tier 상승!`;
          triggerHeroFx(id, 'PROMOTE', `${star + 1}★ 상생 ${upgradePreview.synergyScaleAfter}%!`);
        } else {
          this.feedbackText = '태엽 또는 교본이 부족합니다.';
        }
        if (this.lastState) this.renderCurrentState();
      });
      promCol.append(promPreviewLine, promBtn);

      splitActions.append(lvCol, promCol);
      card.appendChild(splitActions);
      heroGrid.appendChild(card);
    }

    this.panelSquad.append(chestBar, heroGrid);

    const revealOverlay = this.renderChestRevealOverlay();
    if (revealOverlay) {
      this.panelSquad.appendChild(revealOverlay);
    }
  }

  private renderCodexPopover(s: ArenaSaveStateV3): void {
    this.codexPopoverEl.innerHTML = '';
    this.codexPopoverEl.classList.toggle('hidden', !this.codexPopoverOpen);
    if (!this.codexPopoverOpen) return;

    const card = document.createElement('div');
    card.className = 'camp-codex-popover-card';

    const popHead = document.createElement('div');
    popHead.className = 'camp-codex-popover-head';
    const popTitle = document.createElement('h3');
    popTitle.className = 'camp-codex-popover-title';
    popTitle.textContent = '오행 상생 · 상극 전체 도감';
    const closePopBtn = document.createElement('button');
    closePopBtn.type = 'button';
    closePopBtn.className = 'camp-mini-btn';
    closePopBtn.dataset.testid = 'btn-close-codex-popover';
    closePopBtn.textContent = '닫기';
    closePopBtn.addEventListener('click', () => {
      this.codexPopoverOpen = false;
      if (this.lastState) this.renderCurrentState();
    });
    popHead.append(popTitle, closePopBtn);

    const codex = document.createElement('div');
    codex.className = 'camp-synergy-codex';
    codex.dataset.testid = 'camp-synergy-codex';

    const fullBanner = document.createElement('div');
    fullBanner.className = 'camp-full-synergy-banner';
    fullBanner.textContent =
      '☀ 사막 오행 상생(5/5 생존 ATK+18%/SPD+12%/피해감소 8%) · 상극 약점(+38% / -22% 피해)';
    codex.appendChild(fullBanner);

    const pairGrid = document.createElement('div');
    pairGrid.className = 'camp-synergy-grid';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);

    for (const pair of ELEMENT_SYNERGY_PAIRS) {
      const active = preview.activePairs[pair.id];
      const pairCard = document.createElement('div');
      pairCard.className = active ? 'camp-syn-card is-active' : 'camp-syn-card';
      pairCard.style.borderColor = pair.colorHex;
      pairCard.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${pair.colorHex}">${pair.name}</strong>
          <span>${active ? '활성' : '대기'}</span>
        </div>
        <div class="camp-syn-desc">• ${pair.effectA}<br/>• ${pair.effectB}</div>
      `;
      pairGrid.appendChild(pairCard);
    }
    codex.appendChild(pairGrid);

    const counterRow = document.createElement('div');
    counterRow.className = 'camp-counter-matrix';
    for (const attacker of ELEMENT_ORDER) {
      const aMeta = ELEMENT_META[attacker];
      const dMeta = ELEMENT_META[ELEMENT_COUNTER_MAP[attacker]];
      const pill = document.createElement('div');
      pill.className = 'camp-counter-pill';
      pill.innerHTML = `<span style="color:${aMeta.colorHex}">${aMeta.icon}${aMeta.name}</span> ▶ <span style="color:${dMeta.colorHex}">${dMeta.icon}${dMeta.name}</span> <b>+38%</b>`;
      counterRow.appendChild(pill);
    }
    codex.appendChild(counterRow);

    const linkGrid = document.createElement('div');
    linkGrid.className = 'camp-synergy-grid';
    for (const link of SYNERGY_LINK_SPECS) {
      const tier = computeSynergyLinkTier(s.starTiers[link.from], s.starTiers[link.to]);
      const scalePct = Math.round(computeSynergyScale(tier) * 100);
      const fromName = CHARACTER_DISPLAY_META[link.from].name;
      const toName = CHARACTER_DISPLAY_META[link.to].name;

      const linkCard = document.createElement('div');
      linkCard.className = 'camp-syn-card is-compact';
      linkCard.style.borderColor = link.colorHex;
      linkCard.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${link.colorHex}">${link.name}</strong>
          <span data-testid="codex-tier-${link.id}">Tier ${tier} (${scalePct}%)</span>
        </div>
        <div class="camp-syn-pair">${fromName} → ${toName}</div>
        <div class="camp-syn-desc">${link.baseEffectDesc}</div>
      `;
      linkGrid.appendChild(linkCard);
    }

    codex.appendChild(linkGrid);
    card.append(popHead, codex);
    this.codexPopoverEl.appendChild(card);
  }

  public destroy(): void {
    this.clearAllTimers();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
