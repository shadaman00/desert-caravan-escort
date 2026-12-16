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
import { createSquadRadarChartWidget } from './SquadRadarChartSvg';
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
  telemetryEl: HTMLElement;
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
  private selectedUpgradeHeroId: CharacterId = 'kasim';
  private wheelViewMode: WuXingWheelViewMode = 'SYNERGY';
  private selectedWheelElement: ElementType | null = null;
  private scoutHighlightActive = false;
  private feedbackText = '교체 대기: 슬롯 1';

  private readonly resourceRowEl: HTMLElement;
  private readonly resourceWidgets = new Map<ResourceKey, ResourceWidgetRefs>();
  private openTooltipKey: ResourceKey | null = null;
  private prevCurrencies: Record<ResourceKey, number> | null = null;
  private sessionSpent: Record<ResourceKey, number> = {
    gold: 0,
    gears: 0,
    steelPlates: 0,
    trainingTomes: 0,
  };
  private previewCost: Partial<Record<ResourceKey, number>> | null = null;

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

  private pendingWheelPulse: { elements: ElementType[]; pairs: ElementPairId[] } | null = null;
  private pendingChestReveal: ChestOpenOutcome | null = null;
  private recentHeroEffect: { id: CharacterId; kind: 'LEVEL' | 'PROMOTE'; statText: string } | null =
    null;
  private wagonPreviewFx: WagonPreviewFxKind = 'NONE';

  private lastState: ArenaSaveStateV3 | null = null;
  private lastRenderedState: ArenaSaveStateV3 | null = null;
  private lastRenderedTab: CampTabId | null = null;
  private lastRenderedFeedback: string | null = null;
  private lastRenderedUpgradeHeroId: CharacterId | null = null;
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
    resourceRow.dataset.testid = 'camp-resources';
    this.resourceRowEl = resourceRow;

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
      const telemetryEl = document.createElement('span');
      telemetryEl.className = 'camp-res-telemetry';
      telemetryEl.dataset.testid = `camp-res-telemetry-${testId.replace('camp-', '')}`;
      pill.innerHTML = RESOURCE_ICON_SVG[key];
      pill.append(valEl, telemetryEl);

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
        telemetryEl,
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

    modal.append(header, navBar, body);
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

  private getCurrencyValue(state: ArenaSaveStateV3, key: ResourceKey): number {
    if (key === 'gold') return state.currencies.gold;
    if (key === 'gears') return state.currencies.gears;
    if (key === 'steelPlates') return state.currencies.steelPlates;
    return state.currencies.trainingTomes;
  }

  private setResourcePreviewCost(cost: Partial<Record<ResourceKey, number>> | null): void {
    this.previewCost = cost;
    this.syncResourceTelemetry();
  }

  private bindCostPreview(el: HTMLElement, cost: Partial<Record<ResourceKey, number>> | null): void {
    if (!cost || Object.values(cost).every((v) => !v || v <= 0)) return;
    const onEnter = () => this.setResourcePreviewCost(cost);
    const onLeave = () => this.setResourcePreviewCost(null);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('focusin', onEnter);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('focusout', onLeave);
  }

  private syncResourceTelemetry(): void {
    const s = this.lastState;
    this.resourceWidgets.forEach((widget, key) => {
      const have = s ? this.getCurrencyValue(s, key) : 0;
      const spent = this.sessionSpent[key];
      const req = this.previewCost?.[key] ?? 0;

      widget.telemetryEl.classList.remove('is-preview-ok', 'is-preview-short', 'is-session-spent');
      widget.pill.classList.remove('is-res-short', 'is-res-ok');

      if (req > 0) {
        if (have >= req) {
          widget.telemetryEl.textContent = `-${req} → ${have - req}`;
          widget.telemetryEl.classList.add('is-preview-ok');
          widget.pill.classList.add('is-res-ok');
        } else {
          widget.telemetryEl.textContent = `-${req} (부족 ${req - have})`;
          widget.telemetryEl.classList.add('is-preview-short');
          widget.pill.classList.add('is-res-short');
        }
      } else if (spent > 0) {
        widget.telemetryEl.textContent = `사용 -${spent}`;
        widget.telemetryEl.classList.add('is-session-spent');
      } else {
        widget.telemetryEl.textContent = '';
      }

      const meta = RESOURCE_DISPLAY_META[key];
      const previewRow =
        req > 0
          ? have >= req
            ? `<div><b>예정 소모:</b> <span style="color:#4ade80">-${req} (잔여 ${have - req})</span></div>`
            : `<div><b>예정 소모:</b> <span style="color:#f87171">-${req} (부족 ${req - have})</span></div>`
          : '';
      widget.tooltipEl.innerHTML = `
        <strong style="color:${meta.colorHex}">${meta.label}</strong>
        <div><b>보유:</b> ${have} · <b>이번 사용:</b> ${spent > 0 ? `-${spent}` : '0'}</div>
        ${previewRow}
        <div><b>용도:</b> ${meta.usage}</div>
        <div><b>획득처:</b> ${meta.sources}</div>
      `;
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
      this.scoutHighlightActive = false;
      this.pendingChestReveal = null;
      this.recentHeroEffect = null;
      this.wagonPreviewFx = 'NONE';
      this.openTooltipKey = null;
      this.previewCost = null;
      this.syncTooltipVisibility();
      this.clearAllTimers();
      this.prevCurrencies = null;
      this.prevCp = null;
      this.displayedCp = null;
      return;
    }
    if (state) {
      if (wasHidden) {
        this.lastRenderedState = null;
        this.sessionSpent = {
          gold: 0,
          gears: 0,
          steelPlates: 0,
          trainingTomes: 0,
        };
        this.previewCost = null;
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
    this.lastRenderedHighlight = this.scoutHighlightActive;
    this.lastRenderedRevealRef = this.pendingChestReveal;
    this.lastRenderedWagonFx = this.wagonPreviewFx;
    this.lastRenderedHeroFx = this.recentHeroEffect;

    this.stageBadgeEl.textContent = `Stage ${s.matchStats.currentStage} (${s.matchStats.winsCount}승)`;
    this.animateCombatPower(computeSquadCombatPower(s));

    // Context-aware header: hide currency pills on Formation tab where no spending happens
    this.resourceRowEl.classList.toggle('hidden', this.activeTab === 'FORMATION');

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
        const delta = nextVal - this.prevCurrencies[key];
        if (delta < 0) {
          this.sessionSpent[key] += -delta;
        }
        this.spawnResourceDelta(key, delta);
      }
    });
    this.prevCurrencies = currentCurrencies;
    this.previewCost = null;

    if (this.activeTab === 'FORMATION') {
      this.feedbackEl.textContent =
        this.feedbackText.length > 26
          ? `교체 대기: 슬롯 ${this.selectedSlotIdx + 1}`
          : this.feedbackText;
    } else {
      this.feedbackEl.textContent = this.feedbackText.startsWith('교체 대기') ? '' : this.feedbackText;
    }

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

    this.syncResourceTelemetry();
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

    // Left Column: Mode Bar + (Compact Wu Xing Wheel | 5-Axis Radar) + Summary + Scout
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

    const radarWidget = createSquadRadarChartWidget({ testId: 'camp-squad-radar' });
    radarWidget.sync({ current: currentRadar, preview: null });

    visualRow.append(wheelWidget.svg, radarWidget.svg);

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
      summaryEl.innerHTML = `<strong>오행 ${preview.uniqueElementCount}/5 (ATK +${atkPct}%)</strong> · 2인 링크 ${activePairList.length}개`;
    }

    const scoutMini = document.createElement('div');
    scoutMini.className = 'camp-formation-scout';
    scoutMini.dataset.testid = 'camp-formation-scout';
    const coreLabel = scout.coreElements
      .map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`)
      .join('·');
    const traitBadge = scout.stage >= 10 ? '☠ 5원소' : '🛡 링크';
    scoutMini.innerHTML = `
      <div class="camp-scout-clue-row">
        <strong>Lv.${scout.stage} ${scout.leaderName}</strong>
        <span>코어: ${coreLabel}</span>
        <span class="camp-clue-pill">${traitBadge}</span>
      </div>
    `;

    wheelCol.append(modeBar, visualRow, summaryEl, scoutMini);

    // Right Column: 5 Active Slots + 8-Mercenary Pool + Compact Active Pair Chips
    const rosterCol = document.createElement('div');
    rosterCol.className = 'camp-formation-roster-col';

    const activeSlotsRow = document.createElement('div');
    activeSlotsRow.className = 'camp-active-slots';

    const kasimChip = document.createElement('div');
    kasimChip.className = 'camp-slot-card is-fixed';
    kasimChip.innerHTML = `
      <span class="camp-slot-tag">대장 · ☀태양</span>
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
        <span class="camp-slot-tag">슬롯${idx + 1} · ${elMeta.icon}${elMeta.name}</span>
        <div class="camp-slot-hero">
          <img src="./assets/characters/${mercId}.png" alt="${spec.name}" />
          <strong>${spec.name}</strong>
        </div>
      `;
      slotBtn.addEventListener('click', () => {
        this.selectedSlotIdx = idx;
        this.selectedWheelElement = spec.element;
        this.feedbackText = `교체 대기: 슬롯 ${idx + 1} (${spec.name})`;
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
      btn.className = [
        'camp-bench-card',
        isDeployed ? 'is-deployed' : '',
      ]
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
        radarWidget.sync({ current: currentRadar, preview: null });
      };
      btn.addEventListener('pointerenter', showSwapPreview);
      btn.addEventListener('focus', showSwapPreview);
      btn.addEventListener('pointerleave', clearSwapPreview);
      btn.addEventListener('blur', clearSwapPreview);
      btn.addEventListener('click', () => {
        const prevPreview = computeWuXingDeckPreview(s.activeSquadIds);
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
              ? `슬롯 ${this.selectedSlotIdx + 1} ${spec.name} 편성 · 링크 발동!`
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

    // Concise Top Bar (clue only + Ad Discount Button; no answer spoilers)
    const topBar = document.createElement('div');
    topBar.className = 'camp-wagon-top-bar';
    const stratInfo = document.createElement('div');
    stratInfo.className = 'camp-wagon-strategy-banner';
    stratInfo.innerHTML = `
      <span>⚙ <strong>차체 · 포탑 정비</strong></span>
      <span class="camp-clue-pill">Stage ${scout.stage} 코어: ${leaderMeta.icon}${leaderMeta.name}</span>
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
    const eqTurretSpec = WAGON_TURRET_COMBAT_SPECS[eqTurret];
    const curTurretAtk = Math.round(eqTurretSpec.atk + (eqTurretLv - 1) * eqTurretSpec.atkPerLv);
    const nextTurretAtk = Math.round(eqTurretSpec.atk + eqTurretLv * eqTurretSpec.atkPerLv);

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

    const maxHpRef = computeWagonMaxHp(MAX_UPGRADE_LEVEL);
    const maxSpdRef = Math.round(computeWagonSpeed(MAX_UPGRADE_LEVEL, 1, 1));
    const maxAtkRef = Math.round(eqTurretSpec.atk + (MAX_UPGRADE_LEVEL - 1) * eqTurretSpec.atkPerLv);

    const pctHpCur = Math.min(100, Math.round((curHp / maxHpRef) * 100));
    const pctSpdCur = Math.min(100, Math.round((curSpd / maxSpdRef) * 100));
    const pctAtkCur = Math.min(100, Math.round((curTurretAtk / maxAtkRef) * 100));

    previewStage.innerHTML = `
      <div class="camp-wagon-preview-head">
        <span class="camp-wagon-pilot">
          <img class="camp-wagon-pilot-avatar" src="./assets/characters/kasim.png" alt="카심" />
          <span><b>카심</b> · 샌드워커</span>
        </span>
        <span class="camp-wagon-turret-tag" style="color:${eqTurretEl.colorHex}">${eqTurretEl.icon} ${TURRET_NAMES[eqTurret]} Lv.${eqTurretLv}</span>
      </div>
      <div class="camp-wagon-chassis-summary">
        <span>장갑 Lv.${s.wagon.armorLv} · 엔진 Lv.${s.wagon.engineLv}</span>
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
      <div class="camp-wagon-stat-gauges" data-testid="camp-wagon-stat-gauges">
        <div class="camp-inc-row">
          <div class="camp-inc-head"><span>장갑 HP</span><span class="camp-inc-val" data-gauge-val="hp">${curHp}</span></div>
          <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="hp" style="width:${pctHpCur}%"></div><div class="camp-inc-cur" style="width:${pctHpCur}%"></div></div>
        </div>
        <div class="camp-inc-row">
          <div class="camp-inc-head"><span>엔진 속도</span><span class="camp-inc-val" data-gauge-val="spd">${curSpd}</span></div>
          <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="spd" style="width:${pctSpdCur}%"></div><div class="camp-inc-cur" style="width:${pctSpdCur}%"></div></div>
        </div>
        <div class="camp-inc-row">
          <div class="camp-inc-head"><span>포탑 화력</span><span class="camp-inc-val" data-gauge-val="atk">${curTurretAtk}</span></div>
          <div class="camp-inc-bar"><div class="camp-inc-after" data-gauge-after="atk" style="width:${pctAtkCur}%"></div><div class="camp-inc-cur" style="width:${pctAtkCur}%"></div></div>
        </div>
      </div>
    `;

    const hpAfterEl = previewStage.querySelector<HTMLElement>('[data-gauge-after="hp"]');
    const hpValEl = previewStage.querySelector<HTMLElement>('[data-gauge-val="hp"]');
    const spdAfterEl = previewStage.querySelector<HTMLElement>('[data-gauge-after="spd"]');
    const spdValEl = previewStage.querySelector<HTMLElement>('[data-gauge-val="spd"]');
    const atkAfterEl = previewStage.querySelector<HTMLElement>('[data-gauge-after="atk"]');
    const atkValEl = previewStage.querySelector<HTMLElement>('[data-gauge-val="atk"]');

    const setWagonGaugeHover = (kind: WagonPreviewFxKind | null, hoveredTurret?: WagonTurretType) => {
      if (hpAfterEl && hpValEl) {
        if (kind === 'ARMOR') {
          const nextHpVal = computeWagonMaxHp(s.wagon.armorLv + 1);
          const pct = Math.min(100, Math.round((nextHpVal / maxHpRef) * 100));
          hpAfterEl.style.width = `${pct}%`;
          hpValEl.innerHTML = `${curHp} <em class="is-plus">(+${nextHpVal - curHp})</em>`;
        } else {
          hpAfterEl.style.width = `${pctHpCur}%`;
          hpValEl.textContent = String(curHp);
        }
      }
      if (spdAfterEl && spdValEl) {
        if (kind === 'ENGINE') {
          const nextSpdVal = Math.round(computeWagonSpeed(s.wagon.engineLv + 1, 1, 1));
          const pct = Math.min(100, Math.round((nextSpdVal / maxSpdRef) * 100));
          spdAfterEl.style.width = `${pct}%`;
          spdValEl.innerHTML = `${curSpd} <em class="is-plus">(+${nextSpdVal - curSpd})</em>`;
        } else {
          spdAfterEl.style.width = `${pctSpdCur}%`;
          spdValEl.textContent = String(curSpd);
        }
      }
      if (atkAfterEl && atkValEl) {
        if (kind === 'TURRET') {
          const tType = hoveredTurret ?? eqTurret;
          const tSpec = WAGON_TURRET_COMBAT_SPECS[tType];
          const tLv = s.wagon.turretLevels[tType] ?? 1;
          const tCurAtk = Math.round(tSpec.atk + (tLv - 1) * tSpec.atkPerLv);
          const tNextAtk = Math.round(tSpec.atk + tLv * tSpec.atkPerLv);
          const tMax = Math.round(tSpec.atk + (MAX_UPGRADE_LEVEL - 1) * tSpec.atkPerLv);
          const pct = Math.min(100, Math.round((tNextAtk / tMax) * 100));
          atkAfterEl.style.width = `${pct}%`;
          atkValEl.innerHTML = `${tCurAtk} <em class="is-plus">(+${tNextAtk - tCurAtk})</em>`;
        } else {
          atkAfterEl.style.width = `${pctAtkCur}%`;
          atkValEl.textContent = String(curTurretAtk);
        }
      }
    };
    void nextTurretAtk;

    // 3-Column Wagon Layout: Left = 포탑, Center = 차체, Right = 마차·캐릭터 이미지 & 정보
    const chassisSection = document.createElement('div');
    chassisSection.className = 'camp-wagon-section is-chassis-col';
    chassisSection.dataset.testid = 'wagon-group-chassis';
    chassisSection.innerHTML = `<div class="camp-wagon-section-head"><span>⚙ 차체</span></div>`;
    const chassisGrid = document.createElement('div');
    chassisGrid.className = 'camp-wagon-subgrid is-chassis';
    chassisSection.appendChild(chassisGrid);

    const turretSection = document.createElement('div');
    turretSection.className = 'camp-wagon-section is-turrets-col';
    turretSection.dataset.testid = 'wagon-group-turrets';
    turretSection.innerHTML = `<div class="camp-wagon-section-head"><span>🔫 포탑</span></div>`;
    const turretGrid = document.createElement('div');
    turretGrid.className = 'camp-wagon-subgrid is-turrets';
    turretSection.appendChild(turretGrid);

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
      targetGrid: HTMLElement,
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

      const card = document.createElement('div');
      card.className = turretType ? 'camp-item-card is-turret-card' : 'camp-item-card is-chassis-card';
      const elMeta = turretType ? ELEMENT_META[TURRET_ELEMENT_MAP[turretType]] : null;
      const capLockHtml = isStageCapped
        ? `<div class="camp-cap-lock-badge" data-testid="cap-lock-${btnTestId}">🔒 적 Lv.${unlockStage} 격파 해금</div>`
        : '';

      const curPct = Math.min(100, Math.round((lv / MAX_UPGRADE_LEVEL) * 100));
      const nextPct = Math.min(100, Math.round((Math.min(MAX_UPGRADE_LEVEL, lv + 1) / MAX_UPGRADE_LEVEL) * 100));

      const inlineElHtml = elMeta
        ? `<span class="camp-el-pill" style="border-color:${elMeta.colorHex};color:${elMeta.colorHex}">${elMeta.icon}${elMeta.name}</span>`
        : '';

      card.innerHTML = `
        <div class="camp-card-title">
          <span class="camp-card-name-group">${title}${inlineElHtml}</span>
          <span class="camp-lv-tag">Lv.${lv}${cost.maxed ? '' : `→${lv + 1}`}</span>
        </div>
        ${statLine ? `<div class="camp-card-stat">${statLine}</div>` : ''}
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
            ? `강화 (${cost.gold}G·판${cost.steelPlates})`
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
        eqBtn.textContent = equipped ? '장착중' : '장착';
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

        card.addEventListener('pointerenter', () => setWagonGaugeHover(fxKind, turretType));
        card.addEventListener('focusin', () => setWagonGaugeHover(fxKind, turretType));
        card.addEventListener('pointerleave', () => setWagonGaugeHover(null));
        card.addEventListener('focusout', () => setWagonGaugeHover(null));
        if (!cost.maxed && !isStageCapped) {
          this.bindCostPreview(card, {
            gold: cost.gold,
            steelPlates: cost.steelPlates,
          });
        }
        card.appendChild(actions);
        targetGrid.appendChild(card);
      };

    const nextHp = computeWagonMaxHp(s.wagon.armorLv + 1);
    makeCard(
      chassisGrid,
      '마차 장갑 내구도',
      s.wagon.armorLv,
      `HP ${curHp} → ${nextHp}`,
      'btn-upgrade-armor',
      () => this.callbacks.onUpgradeArmor(),
      'ARMOR'
    );

    const nextSpd = Math.round(computeWagonSpeed(s.wagon.engineLv + 1, 1, 1));
    makeCard(
      chassisGrid,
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
        turretGrid,
        t.name,
        lv,
        '',
        `btn-upgrade-turret-${t.type}`,
        () => this.callbacks.onUpgradeTurret(t.type),
        'TURRET',
        t.type
      );
    }

    layout.append(turretSection, chassisSection, previewStage);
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

    // Top Supply Chest (Single Unified Button when 0, Promote/Merge shown only when owned > 0)
    const chestBar = document.createElement('div');
    chestBar.className = 'camp-chest-bar camp-squad-top-bar';

    const { common, rare, legend } = s.currencies.unopenedChests;
    const totalOwnedChests = common + rare + legend;
    const highestOwnedTier: ChestTier | null =
      legend > 0 ? 'legend' : rare > 0 ? 'rare' : common > 0 ? 'common' : null;

    const supplyBtn = document.createElement('button');
    supplyBtn.type = 'button';
    supplyBtn.className = totalOwnedChests > 0 ? 'camp-mini-btn is-chest-ready' : 'camp-mini-btn';
    supplyBtn.dataset.testid = 'btn-open-supply-chest';
    supplyBtn.disabled = totalOwnedChests <= 0 || !highestOwnedTier;
    supplyBtn.textContent = `보급 상자 (${totalOwnedChests})`;
    supplyBtn.addEventListener('click', () => {
      if (!highestOwnedTier) return;
      const res = this.callbacks.onOpenChest(highestOwnedTier);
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
    chestBar.appendChild(supplyBtn);

    if (totalOwnedChests > 0) {
      const promoteFrom: 'common' | 'rare' | null =
        common > 0 ? 'common' : rare > 0 ? 'rare' : null;
      if (promoteFrom) {
        const promoteCost = computeChestPromoteCost(promoteFrom);
        const canAffordPromote =
          s.currencies.gold >= promoteCost.gold && s.currencies.gears >= promoteCost.gears;
        const adPromoteBtn = document.createElement('button');
        adPromoteBtn.type = 'button';
        adPromoteBtn.className = [
          'camp-mini-btn',
          'camp-ad-btn',
          !canAffordPromote ? 'is-insufficient' : 'is-affordable',
        ].join(' ');
        adPromoteBtn.dataset.testid = 'btn-ad-promote-chest';
        adPromoteBtn.disabled = !canAffordPromote;
        adPromoteBtn.textContent =
          promoteFrom === 'common'
            ? `상자 승격: 일반→희귀 (${promoteCost.gold}G·태엽${promoteCost.gears})`
            : `상자 승격: 희귀→전설 (${promoteCost.gold}G·태엽${promoteCost.gears})`;
        adPromoteBtn.addEventListener('click', () => {
          const ok = this.callbacks.onPromoteChestViaAd(promoteFrom);
          this.feedbackText = ok
            ? promoteFrom === 'common'
              ? '일반 상자 1개 → 희귀 상자로 승격!'
              : '희귀 상자 1개 → 전설 상자로 승격!'
            : '금화 또는 태엽이 부족합니다.';
          if (this.lastState) this.renderCurrentState();
        });
        this.bindCostPreview(adPromoteBtn, {
          gold: promoteCost.gold,
          gears: promoteCost.gears,
        });
        chestBar.appendChild(adPromoteBtn);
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
      const canMerge = mergeHave >= CHEST_MERGE_COUNT;
      if (mergeHave > 0) {
        const mergeBtn = document.createElement('button');
        mergeBtn.type = 'button';
        mergeBtn.className = canMerge ? 'camp-mini-btn is-chest-ready is-affordable' : 'camp-mini-btn';
        mergeBtn.dataset.testid = 'btn-merge-chest';
        mergeBtn.disabled = !canMerge;
        mergeBtn.textContent = `3개 합성 (${Math.min(mergeHave, CHEST_MERGE_COUNT)}/${CHEST_MERGE_COUNT})`;
        mergeBtn.addEventListener('click', () => {
          const ok = this.callbacks.onMergeChests?.(mergeFrom) ?? false;
          this.feedbackText = ok
            ? `${mergeFrom === 'common' ? '일반' : '희귀'} 상자 3개 → 상위 상자 1개 합성!`
            : '동일 등급 상자가 3개 이상 필요합니다.';
          if (this.lastState) this.renderCurrentState();
        });
        chestBar.appendChild(mergeBtn);
      }
    }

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

    // Master-Detail 2-Column Squad Upgrade (Left: Active-5 First 9-Hero 3x3 Grid, Right: Incremental Telemetry Gauge Detail)
    const deployedOrder: CharacterId[] = ['kasim', ...s.activeSquadIds];
    const benchOrder = CHARACTER_ORDER.filter((id) => !deployedOrder.includes(id));
    const orderedHeroes: CharacterId[] = [...deployedOrder, ...benchOrder];

    if (!orderedHeroes.includes(this.selectedUpgradeHeroId)) {
      this.selectedUpgradeHeroId = orderedHeroes[0] ?? 'kasim';
    }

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

    const masterDetail = document.createElement('div');
    masterDetail.className = 'camp-squad-master-detail';
    masterDetail.dataset.testid = 'camp-squad-master-detail';

    const heroGrid = document.createElement('div');
    heroGrid.className = 'camp-hero-grid camp-hero-grid-compact';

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
        'is-compact-tile',
        isDeployed ? 'is-deployed' : '',
        isSelected ? 'is-active-detail' : '',
        canLv || canStar ? 'is-upgradable' : '',
        fxActive?.kind === 'LEVEL' ? 'is-fx-level' : '',
        fxActive?.kind === 'PROMOTE' ? 'is-fx-promote' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.dataset.testid = `camp-hero-${id}`;
      card.style.setProperty('--el-color', elMeta.colorHex);
      card.innerHTML = `
        ${fxActive ? `<span class="camp-hero-fx-float">${fxActive.statText}</span>` : ''}
        <div class="camp-hero-head">
          <span class="camp-hero-identity">
            <img class="camp-hero-portrait" src="./assets/characters/${id}.png" alt="${meta.name}" />
            <strong>${meta.name}</strong>
          </span>
          ${canLv || canStar ? '<span class="camp-upgradable-dot" aria-label="강화 가능"></span>' : ''}
        </div>
        <div class="camp-compact-subrow">
          <span style="color:${elMeta.colorHex}">${elMeta.icon}</span>
          <span data-testid="hero-lv-${id}">Lv.${gear.level}</span>
          <span class="camp-star-badge ${fxActive?.kind === 'PROMOTE' ? 'is-star-pop' : ''}" data-testid="hero-star-${id}">${'★'.repeat(star)}</span>
        </div>
        ${isDeployed ? '<span class="camp-deployed-badge is-compact">출전 중</span>' : ''}
      `;
      card.addEventListener('click', () => {
        this.selectedUpgradeHeroId = id;
        if (this.lastState) this.renderCurrentState();
      });
      heroGrid.appendChild(card);
    }

    // Right 40%: Single Selected Hero Detail Upgrade Panel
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
    const selCanLv =
      !selLvCost.maxed &&
      !selStageCapped &&
      selGear.level < MAX_UPGRADE_LEVEL &&
      s.currencies.gold >= selLvCost.gold;
    const selCanStar =
      !selStarCost.maxed &&
      selStar < MAX_STAR_TIER &&
      s.currencies.gears >= selStarCost.gears &&
      s.currencies.trainingTomes >= selStarCost.tomes;
    const wMeta = GEAR_RARITY_META[selGear.weaponRarity];
    const tMeta = GEAR_RARITY_META[selGear.trinketRarity];
    const selFx = this.recentHeroEffect?.id === selId ? this.recentHeroEffect : null;

    const detailPanel = document.createElement('div');
    detailPanel.className = [
      'camp-hero-detail-panel',
      selFx?.kind === 'LEVEL' ? 'is-fx-level' : '',
      selFx?.kind === 'PROMOTE' ? 'is-fx-promote' : '',
    ]
      .filter(Boolean)
      .join(' ');
    detailPanel.dataset.testid = 'camp-hero-detail-panel';
    detailPanel.style.setProperty('--el-color', selElMeta.colorHex);
    if (selFx) {
      const fxBadge = document.createElement('span');
      fxBadge.className = 'camp-hero-fx-float';
      fxBadge.textContent = selFx.statText;
      detailPanel.appendChild(fxBadge);
    }

    const detailSplit = document.createElement('div');
    detailSplit.className = 'camp-detail-split';

    // Left Half: Stats & Upgrade Controls
    const statsCol = document.createElement('div');
    statsCol.className = 'camp-detail-stats-col';
    statsCol.dataset.testid = 'camp-detail-stats-col';

    const splitActions = document.createElement('div');
    splitActions.className = 'camp-detail-actions';

    // Horizontal Incremental Telemetry Gauges (HP & ATK) + Level Up Action
    const hpDiff = Math.max(0, selPreview.hpAfter - selPreview.hpBefore);
    const atkDiff = Math.max(0, selPreview.atkAfter - selPreview.atkBefore);
    const hpMaxRef = computeHeroUpgradePreview(selId, MAX_UPGRADE_LEVEL, selStar, selGear).hpBefore;
    const atkMaxRef = computeHeroUpgradePreview(selId, MAX_UPGRADE_LEVEL, selStar, selGear).atkBefore;
    const hpCurPct = Math.min(100, Math.round((selPreview.hpBefore / Math.max(1, hpMaxRef)) * 100));
    const hpNextPct = Math.min(100, Math.round((selPreview.hpAfter / Math.max(1, hpMaxRef)) * 100));
    const atkCurPct = Math.min(100, Math.round((selPreview.atkBefore / Math.max(1, atkMaxRef)) * 100));
    const atkNextPct = Math.min(100, Math.round((selPreview.atkAfter / Math.max(1, atkMaxRef)) * 100));

    const lvCol = document.createElement('div');
    lvCol.className = 'camp-hero-action-col is-level is-detail-box';
    const lvGauges = document.createElement('div');
    lvGauges.className = 'camp-hero-gauges';
    lvGauges.dataset.testid = `hero-gauges-${selId}`;
    lvGauges.innerHTML = `
      <div class="camp-inc-row">
        <div class="camp-inc-head">
          <span>체력 HP</span>
          <span class="camp-inc-val">${selPreview.hpBefore}${!selLvCost.maxed && hpDiff > 0 ? ` <em class="is-plus">(+${hpDiff})</em>` : ''}</span>
        </div>
        <div class="camp-inc-bar">
          <div class="camp-inc-after" style="width:${selLvCost.maxed ? hpCurPct : hpNextPct}%"></div>
          <div class="camp-inc-cur" style="width:${hpCurPct}%"></div>
        </div>
      </div>
      <div class="camp-inc-row">
        <div class="camp-inc-head">
          <span>공격 ATK</span>
          <span class="camp-inc-val">${selPreview.atkBefore}${!selLvCost.maxed && atkDiff > 0 ? ` <em class="is-plus">(+${atkDiff})</em>` : ''}</span>
        </div>
        <div class="camp-inc-bar">
          <div class="camp-inc-after is-atk" style="width:${selLvCost.maxed ? atkCurPct : atkNextPct}%"></div>
          <div class="camp-inc-cur is-atk" style="width:${atkCurPct}%"></div>
        </div>
      </div>
    `;

    const lvBtn = document.createElement('button');
    lvBtn.type = 'button';
    lvBtn.className = [
      'camp-upgrade-btn',
      selCanLv ? 'is-affordable' : !selLvCost.maxed && !selStageCapped ? 'is-insufficient' : '',
    ]
      .filter(Boolean)
      .join(' ');
    lvBtn.dataset.testid = `btn-level-${selId}`;
    lvBtn.disabled = !selCanLv;
    lvBtn.textContent = selLvCost.maxed
      ? '최고 레벨'
      : selStageCapped
        ? '상한 도달'
        : `레벨업 (${selLvCost.gold}G)`;
    lvBtn.addEventListener('click', () => {
      const ok = this.callbacks.onUpgradeHeroLevel(selId);
      if (ok) {
        this.feedbackText = `${selMeta.name} Lv.${selGear.level + 1} 달성!`;
        triggerHeroFx(selId, 'LEVEL', `+HP ${hpDiff} / +ATK ${atkDiff}`);
      } else {
        this.feedbackText = '금화가 부족합니다.';
      }
      if (this.lastState) this.renderCurrentState();
    });
    lvCol.append(lvGauges, lvBtn);
    if (!selLvCost.maxed && !selStageCapped) {
      this.bindCostPreview(lvCol, { gold: selLvCost.gold });
    }

    // Star Promote & Synergy Resonance Efficiency Gauge
    const promCol = document.createElement('div');
    promCol.className = 'camp-hero-action-col is-promote is-detail-box';
    const synMaxRef = 160;
    const synCurPct = Math.min(100, Math.round((selPreview.synergyScaleBefore / synMaxRef) * 100));
    const synNextPct = Math.min(100, Math.round((selPreview.synergyScaleAfter / synMaxRef) * 100));
    const synDiff = Math.max(0, selPreview.synergyScaleAfter - selPreview.synergyScaleBefore);
    const starPips = Array.from({ length: MAX_STAR_TIER }, (_, i) => {
      if (i < selStar) return '<span class="camp-pip is-on">★</span>';
      if (!selStarCost.maxed && i === selStar) return '<span class="camp-pip is-next">★</span>';
      return '<span class="camp-pip">☆</span>';
    }).join('');

    const promGauge = document.createElement('div');
    promGauge.className = 'camp-inc-row';
    promGauge.innerHTML = `
      <div class="camp-inc-head">
        <span>상생 공명 ${starPips}</span>
        <span class="camp-inc-val">${selPreview.synergyScaleBefore}%${!selStarCost.maxed ? ` <em class="is-plus">(+${synDiff}%)</em>` : ''}</span>
      </div>
      <div class="camp-inc-bar">
        <div class="camp-inc-after is-syn" style="width:${selStarCost.maxed ? synCurPct : synNextPct}%"></div>
        <div class="camp-inc-cur is-syn" style="width:${synCurPct}%"></div>
      </div>
    `;

    const promBtn = document.createElement('button');
    promBtn.type = 'button';
    promBtn.className = [
      'camp-upgrade-btn',
      'camp-promote-btn',
      selCanStar ? 'is-affordable' : !selStarCost.maxed ? 'is-insufficient' : '',
    ]
      .filter(Boolean)
      .join(' ');
    promBtn.dataset.testid = `btn-promote-${selId}`;
    promBtn.disabled = !selCanStar;
    promBtn.textContent = selStarCost.maxed
      ? '5★ MAX'
      : `승급 (태엽 ${s.currencies.gears}/${selStarCost.gears} · 교본 ${s.currencies.trainingTomes}/${selStarCost.tomes})`;
    promBtn.addEventListener('click', () => {
      const ok = this.callbacks.onPromoteHeroStar(selId);
      if (ok) {
        this.feedbackText = `${selMeta.name} ${selStar + 1}성 승급!`;
        triggerHeroFx(selId, 'PROMOTE', `${selStar + 1}★ 상생 ${selPreview.synergyScaleAfter}%!`);
      } else {
        this.feedbackText = '태엽 또는 교본이 부족합니다.';
      }
      if (this.lastState) this.renderCurrentState();
    });
    promCol.append(promGauge, promBtn);
    if (!selStarCost.maxed) {
      this.bindCostPreview(promCol, {
        gears: selStarCost.gears,
        trainingTomes: selStarCost.tomes,
      });
    }

    splitActions.append(lvCol, promCol);
    statsCol.appendChild(splitActions);

    // Right Half: Large Hero Artwork & Profile Info
    const profileCol = document.createElement('div');
    profileCol.className = 'camp-detail-profile-col';
    profileCol.dataset.testid = 'camp-detail-profile-col';
    profileCol.innerHTML = `
      <div class="camp-detail-portrait-frame">
        <img class="camp-detail-portrait-lg" src="./assets/characters/${selId}.png" alt="${selMeta.name}" />
      </div>
      <div class="camp-detail-profile-info">
        <div class="camp-detail-name-row">
          <strong>${selMeta.name}</strong>
          <span class="camp-el-pill" style="border-color:${selElMeta.colorHex};color:${selElMeta.colorHex}">${selElMeta.icon} ${selElMeta.name}</span>
          ${selDeployed ? '<span class="camp-deployed-badge">출전 중</span>' : ''}
        </div>
        <div class="camp-detail-role-row">${selMeta.role} · Lv.${selGear.level} · <span class="camp-star-badge">${'★'.repeat(selStar)}</span></div>
        <div class="camp-detail-sub">
          <span style="color:${wMeta.colorHex}">무:${wMeta.label}</span> / <span style="color:${tMeta.colorHex}">장:${tMeta.label}</span>
        </div>
        ${
          selStageCapped
            ? `<div class="camp-cap-lock-badge" data-testid="cap-lock-hero-${selId}">🔒 적 Lv.${unlockStage} 격파 해금 (최대 Lv.${growthCap})</div>`
            : ''
        }
      </div>
    `;

    detailSplit.append(statsCol, profileCol);
    detailPanel.appendChild(detailSplit);

    masterDetail.append(heroGrid, detailPanel);
    this.panelSquad.append(chestBar, masterDetail);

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
