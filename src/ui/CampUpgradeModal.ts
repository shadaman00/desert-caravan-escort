import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_SYNERGY_PAIRS,
  SUPPORT_UNIT_SPECS,
  TURRET_ELEMENT_MAP,
  WAGON_TURRET_COMBAT_SPECS,
  getKasimCampBriefing,
  getMercenaryUnlockGate,
  getStageEnemyScout,
  getTurretUnlockGate,
  isHeroPromotionUnlocked,
  isSupplyTentUnlocked,
  type CharacterId,
  type DeckPresetSpec,
  type ElementType,
  type SupportCharacterId,
} from '@/data/rosterSynergyData';
import type { ArenaSaveStateV3, ChestOpenOutcome, WagonTurretType } from '@/data/saveStore';
import {
  CHARACTER_DISPLAY_META,
  CHARACTER_ORDER,
  CHEST_DROP_WEIGHTS,
  CHEST_DUPLICATE_GOLD_REFUNDS,
  GEAR_RARITY_META,
  MAX_STAR_TIER,
  MAX_UPGRADE_LEVEL,
  type ChestTier,
  type ResourceKey,
} from '@/data/upgradeItemData';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import {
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
  type ActionCostRequirement,
} from './ActionCostButton';

export type CampTabId = 'FORMATION' | 'WAGON' | 'SQUAD' | 'SUPPLY';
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

const SLOT_POSITION_LABELS = ['전방', '좌익', '우익', '후방'] as const;

/**
 * v6.0 Scenario-Integrated 4-Tab Oasis Camp Hub:
 * - Single compact topbar (4 single-purpose tabs | 2 currencies + CP | Depart & Close)
 * - Kasim's 1-line tactical briefing strip explaining next gate enemy weakness
 * - Tab 1 FORMATION: Sandwalker + 4-escort live formation diagram (left) | Non-duplicated waiting comrades & rescue silhouettes (right)
 * - Tab 2 WAGON: Interactive 3-pin Sandwalker armor/engine/turret repair cockpit
 * - Tab 3 SQUAD: Pure hero level-up (gold) & star promotion (ancient gears) without chest clutter
 * - Tab 4 SUPPLY: Jafar's dedicated oasis supply tent (free supply, chest open, common/rare shop)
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
  private feedbackText = '';

  private prevCurrencies: Record<ResourceKey, number> | null = null;
  private lastSpendDeltas: Partial<
    Record<ResourceKey, { from: number; to: number; delta: number }>
  > = {};

  private readonly goldPillEl: HTMLElement;
  private readonly gearsPillEl: HTMLElement;
  private readonly cpBadgeEl: HTMLElement;
  private readonly briefingEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;
  private readonly tabButtons = new Map<CampTabId, HTMLButtonElement>();
  private readonly supplyTabBadgeEl: HTMLElement;
  private readonly panelFormation: HTMLElement;
  private readonly panelWagon: HTMLElement;
  private readonly panelSquad: HTMLElement;
  private readonly panelSupply: HTMLElement;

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
  private lastRenderedRevealRef: ChestOpenOutcome | null = null;
  private lastRenderedWagonFx: WagonPreviewFxKind = 'NONE';
  private lastRenderedHeroFx: { id: CharacterId; kind: 'LEVEL' | 'PROMOTE'; statText: string } | null =
    null;

  constructor(containerEl: HTMLElement, callbacks: CampUpgradeCallbacks) {
    this.callbacks = callbacks;

    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-camp-overlay v6-camp-overlay hidden';
    overlay.dataset.testid = 'camp-upgrade-modal';
    this.overlayEl = overlay;

    const modal = document.createElement('div');
    modal.className = 'camp-modal-shell v6-camp-shell';

    // Topbar: [4 Single-Purpose Tabs] [2 Currencies + CP] [Depart & Close]
    const topBar = document.createElement('div');
    topBar.className = 'camp-topbar-v5 v6-camp-topbar';
    topBar.dataset.testid = 'camp-topbar-v5';

    const tabGroup = document.createElement('div');
    tabGroup.className = 'camp-tabs v6-camp-tabs';

    const addTab = (id: CampTabId, testId: string, label: string): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-tab-btn v6-camp-tab-btn';
      btn.dataset.testid = testId;
      btn.textContent = label;
      const onClick = () => {
        this.activeTab = id;
        this.pendingChestReveal = null;
        this.lastSpendDeltas = {};
        this.renderCurrentState();
      };
      btn.addEventListener('click', onClick);
      this.cleanups.push(() => btn.removeEventListener('click', onClick));
      this.tabButtons.set(id, btn);
      tabGroup.appendChild(btn);
      return btn;
    };

    addTab('FORMATION', 'camp-tab-formation', '1. 호위 진형');
    addTab('WAGON', 'camp-tab-wagon', '2. 마차 수리');
    addTab('SQUAD', 'camp-tab-squad', '3. 대원 훈련');
    const supplyTabBtn = addTab('SUPPLY', 'camp-tab-supply', '4. 자파르 보급소');
    const supplyBadge = document.createElement('span');
    supplyBadge.className = 'camp-tab-badge hidden';
    supplyBadge.dataset.testid = 'camp-tab-supply-badge';
    this.supplyTabBadgeEl = supplyBadge;
    supplyTabBtn.appendChild(supplyBadge);

    const centerWrap = document.createElement('div');
    centerWrap.className = 'camp-topbar-center v6-camp-currencies';

    const goldPill = document.createElement('span');
    goldPill.className = 'v6-currency-pill is-gold';
    goldPill.dataset.testid = 'camp-currency-gold';
    this.goldPillEl = goldPill;

    const gearsPill = document.createElement('span');
    gearsPill.className = 'v6-currency-pill is-gears';
    gearsPill.dataset.testid = 'camp-currency-gears';
    this.gearsPillEl = gearsPill;

    const cpBadge = document.createElement('span');
    cpBadge.className = 'camp-cp-pill v6-cp-pill';
    cpBadge.dataset.testid = 'camp-cp-badge';
    this.cpBadgeEl = cpBadge;

    centerWrap.append(goldPill, gearsPill, cpBadge);

    const headerActions = document.createElement('div');
    headerActions.className = 'camp-header-actions';

    const departBtn = document.createElement('button');
    departBtn.type = 'button';
    departBtn.className = 'arena-primary-btn camp-small-btn v6-btn-depart-mini';
    departBtn.dataset.testid = 'btn-camp-depart';
    departBtn.textContent = '⚔ 출격';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'arena-secondary-btn camp-small-btn camp-close-icon-btn';
    closeBtn.dataset.testid = 'btn-camp-close';
    closeBtn.textContent = '✕';
    closeBtn.ariaLabel = '야영지 닫기';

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

    // Kasim 1-Line Tactical Briefing Bar
    const briefingBar = document.createElement('div');
    briefingBar.className = 'v6-kasim-briefing';
    briefingBar.dataset.testid = 'camp-kasim-briefing';
    const briefingAvatar = document.createElement('img');
    briefingAvatar.src = './assets/characters/kasim.png';
    briefingAvatar.alt = '카심';
    briefingAvatar.className = 'v6-kasim-avatar';
    const briefingText = document.createElement('span');
    briefingText.className = 'v6-kasim-text';
    this.briefingEl = briefingText;
    const feedback = document.createElement('span');
    feedback.className = 'camp-feedback v6-camp-toast hidden';
    feedback.dataset.testid = 'camp-feedback-msg';
    this.feedbackEl = feedback;
    briefingBar.append(briefingAvatar, briefingText, feedback);

    // Body Panels
    const body = document.createElement('div');
    body.className = 'camp-body v6-camp-body';
    body.dataset.testid = 'camp-body';

    this.panelFormation = document.createElement('div');
    this.panelFormation.className = 'camp-panel camp-panel-formation';
    this.panelFormation.dataset.testid = 'camp-formation-panel';

    this.panelWagon = document.createElement('div');
    this.panelWagon.className = 'camp-panel camp-panel-wagon hidden';
    this.panelWagon.dataset.testid = 'camp-panel-wagon';

    this.panelSquad = document.createElement('div');
    this.panelSquad.className = 'camp-panel camp-panel-squad hidden';
    this.panelSquad.dataset.testid = 'camp-panel-squad';

    this.panelSupply = document.createElement('div');
    this.panelSupply.className = 'camp-panel v6-panel-supply hidden';
    this.panelSupply.dataset.testid = 'camp-panel-supply';

    body.append(this.panelFormation, this.panelWagon, this.panelSquad, this.panelSupply);
    modal.append(topBar, briefingBar, body);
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
    }
    this.timerIds.clear();
  }

  public setActiveTab(tab: CampTabId): void {
    this.activeTab = tab;
    this.lastRenderedTab = null;
    this.pendingChestReveal = null;
    this.lastSpendDeltas = {};
    if (this.lastState && !this.overlayEl.classList.contains('hidden')) {
      this.renderCurrentState();
    }
  }

  public triggerScoutHighlight(): void {
    if (this.lastState && !this.overlayEl.classList.contains('hidden')) {
      this.renderCurrentState();
    }
  }

  public setVisible(visible: boolean, state?: ArenaSaveStateV3): void {
    const wasHidden = this.overlayEl.classList.contains('hidden');
    this.overlayEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.pendingChestReveal = null;
      this.recentHeroEffect = null;
      this.wagonPreviewFx = 'NONE';
      this.lastSpendDeltas = {};
      this.clearAllTimers();
      this.prevCurrencies = null;
      return;
    }
    if (state) {
      if (wasHidden) {
        this.lastRenderedState = null;
        this.feedbackText = '';
        this.lastSpendDeltas = {};
        this.prevCurrencies = {
          gold: state.currencies.gold,
          gears: state.currencies.gears,
          steelPlates: 0,
          trainingTomes: 0,
        };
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
    this.lastRenderedRevealRef = this.pendingChestReveal;
    this.lastRenderedWagonFx = this.wagonPreviewFx;
    this.lastRenderedHeroFx = this.recentHeroEffect;

    this.goldPillEl.textContent = `🪙 ${s.currencies.gold.toLocaleString()}`;
    this.gearsPillEl.textContent = `⚙ ${s.currencies.gears.toLocaleString()}`;
    this.cpBadgeEl.textContent = `전투력 ${computeSquadCombatPower(s).toLocaleString()}`;
    this.briefingEl.textContent = getKasimCampBriefing(
      s.matchStats.currentStage,
      s.activeSquadIds,
      s.wagon.equippedTurret
    );

    const currentCurrencies: Record<ResourceKey, number> = {
      gold: s.currencies.gold,
      gears: s.currencies.gears,
      steelPlates: 0,
      trainingTomes: 0,
    };

    if (this.prevCurrencies) {
      const nextDeltas: Partial<
        Record<ResourceKey, { from: number; to: number; delta: number }>
      > = {};
      let hasNegative = false;
      (['gold', 'gears'] as const).forEach((key) => {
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

    const showToast = Boolean(this.feedbackText);
    this.feedbackEl.classList.toggle('hidden', !showToast);
    this.feedbackEl.textContent = showToast ? this.feedbackText : '';

    const chests = s.currencies.unopenedChests;
    const supplyUnlocked = isSupplyTentUnlocked(s.matchStats.highestUnlockedStage);
    const totalChests =
      chests.common + chests.rare + chests.legend + s.matchStats.dailyFreeChestsRemaining;
    this.supplyTabBadgeEl.classList.toggle('hidden', !supplyUnlocked || totalChests <= 0);
    if (supplyUnlocked && totalChests > 0) {
      this.supplyTabBadgeEl.textContent = String(totalChests);
    }

    this.tabButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === this.activeTab);
    });
    this.panelFormation.classList.toggle('hidden', this.activeTab !== 'FORMATION');
    this.panelWagon.classList.toggle('hidden', this.activeTab !== 'WAGON');
    this.panelSquad.classList.toggle('hidden', this.activeTab !== 'SQUAD');
    this.panelSupply.classList.toggle('hidden', this.activeTab !== 'SUPPLY');

    if (this.activeTab !== 'FORMATION') this.panelFormation.innerHTML = '';
    if (this.activeTab !== 'WAGON') this.panelWagon.innerHTML = '';
    if (this.activeTab !== 'SQUAD') this.panelSquad.innerHTML = '';
    if (this.activeTab !== 'SUPPLY') this.panelSupply.innerHTML = '';

    if (this.activeTab === 'FORMATION') this.renderFormationTab(s);
    else if (this.activeTab === 'WAGON') this.renderWagonTab(s);
    else if (this.activeTab === 'SQUAD') this.renderSquadTab(s);
    else this.renderSupplyTab(s);
  }

  private createAdDiscountChip(s: ArenaSaveStateV3, label = '🎬 비용 30% 절감'): HTMLElement {
    if (s.matchStats.discountActive) {
      const badge = document.createElement('span');
      badge.className = 'v5-discount-active-chip';
      badge.dataset.testid = 'btn-ad-discount';
      badge.textContent = '✨ 30% 절감 적용 중';
      return badge;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'camp-mini-btn camp-ad-btn v5-discount-chip';
    btn.dataset.testid = 'btn-ad-discount';
    btn.textContent = label;
    btn.addEventListener('click', () => {
      const ok = this.callbacks.onActivateDiscount();
      this.feedbackText = ok
        ? '다음 강화 금화 30% 절감 적용!'
        : '이미 절감 혜택이 적용 중입니다.';
      if (this.lastState) this.renderCurrentState();
    });
    return btn;
  }

  /**
   * Tab 1: [1. 호위 진형]
   * Left: Actual Sandwalker + 4-Escort Formation Diagram with glowing elemental chain lines
   * Right: Non-duplicated Waiting Comrades + Locked Rescue Silhouettes
   */
  private renderFormationTab(s: ArenaSaveStateV3): void {
    this.panelFormation.innerHTML = '';
    const preview = computeWuXingDeckPreview(s.activeSquadIds);
    const scout = getStageEnemyScout(s.matchStats.currentStage);
    const weakSet = new Set<ElementType>(scout.weakElements);

    const layout = document.createElement('div');
    layout.className = 'v6-formation-layout';

    // LEFT: Sandwalker Escort Formation Diagram
    const diagramCol = document.createElement('div');
    diagramCol.className = 'v6-formation-diagram';
    diagramCol.dataset.testid = 'camp-formation-diagram';

    const diagramTitle = document.createElement('div');
    diagramTitle.className = 'v6-section-head';
    const atkPct = Math.round((preview.atkBonusMult - 1) * 100);
    diagramTitle.innerHTML = `<span>🛡 샌드워커 호위 진형도</span><span class="v6-syn-pill" data-testid="camp-wheel-summary">협동 ${preview.uniqueElementCount}/5 (+${atkPct}%)</span>`;

    const field = document.createElement('div');
    field.className = 'v6-formation-field';
    field.dataset.testid = 'camp-formation-field';

    // Plain-Korean glowing connection SVG behind slots (aligned dynamically to 3x3 grid centers)
    const activePairLines = ELEMENT_SYNERGY_PAIRS.map((pair) => {
      const on = preview.activePairs[pair.id];
      const slotCoords: Record<number, [number, number]> = {
        [-1]: [50, 50], // Kasim center
        0: [83, 50],    // Front (Right)
        1: [50, 18],    // Left flank (Top)
        2: [50, 82],    // Right flank (Bottom)
        3: [17, 50],    // Rear (Left)
      };
      const findSlot = (el: ElementType): number => {
        if (el === 'SUN') return -1;
        return s.activeSquadIds.findIndex((id) => CHARACTER_ELEMENT_MAP[id] === el);
      };
      const idxA = findSlot(pair.a);
      const idxB = findSlot(pair.b);
      if (idxA === -2 || idxB === -2 || !on) return '';
      const [x1, y1] = slotCoords[idxA] ?? [50, 50];
      const [x2, y2] = slotCoords[idxB] ?? [50, 50];
      return `<line data-slot-a="${idxA}" data-slot-b="${idxB}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%" stroke="${pair.colorHex}" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="6 4" opacity="0.88" />`;
    }).join('');

    field.innerHTML = `<svg class="v6-formation-lines-svg" aria-hidden="true">${activePairLines}</svg>`;

    // Center: Sandwalker + Captain Kasim
    const centerNode = document.createElement('div');
    centerNode.className = 'v6-formation-center';
    centerNode.dataset.testid = 'formation-center-wagon';
    centerNode.innerHTML = `
      <img class="v6-formation-wagon-img" src="./assets/units/sandwalker_se.png" alt="샌드워커" />
      <span class="v6-formation-center-label">☀ 카심 (마차)</span>
    `;
    field.appendChild(centerNode);

    // 4 Escort Slots around the wagon (horizontal compact badge cards in 3x3 CSS grid)
    for (let idx = 0; idx < s.activeSquadIds.length; idx++) {
      const mercId = s.activeSquadIds[idx];
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const isCounter = weakSet.has(spec.element);
      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className = [
        'v6-formation-slot',
        `is-pos-${idx}`,
        this.selectedSlotIdx === idx ? 'is-selected' : '',
        isCounter ? 'is-counter-match' : '',
      ]
        .filter(Boolean)
        .join(' ');
      slotBtn.dataset.testid = `formation-slot-${idx}`;
      slotBtn.style.setProperty('--el-color', elMeta.colorHex);
      slotBtn.innerHTML = `
        <img class="v6-slot-avatar" src="./assets/characters/${mercId}.png" alt="${spec.name}" />
        <span class="v6-slot-body">
          <span class="v6-slot-top">
            <span class="v6-slot-name">${elMeta.icon} ${spec.name}</span>
            <span class="v6-slot-pos">${SLOT_POSITION_LABELS[idx] ?? `슬롯${idx + 1}`}</span>
          </span>
          ${
            isCounter
              ? '<span class="v6-slot-weak-tag">약점 +38%</span>'
              : `<span class="v6-slot-role">${spec.role.split('·')[0]}</span>`
          }
        </span>
      `;
      slotBtn.addEventListener('click', () => {
        this.selectedSlotIdx = idx;
        if (this.lastState) this.renderCurrentState();
      });
      field.appendChild(slotBtn);
    }

    const pairStrip = document.createElement('div');
    pairStrip.className = 'camp-active-pair-strip v6-pair-strip';
    pairStrip.dataset.testid = 'camp-active-pair-strip';
    pairStrip.innerHTML = ELEMENT_SYNERGY_PAIRS.map((pair) => {
      const on = preview.activePairs[pair.id];
      const mA = ELEMENT_META[pair.a];
      const mB = ELEMENT_META[pair.b];
      const plainName = pair.name.split(' (')[0];
      return `<span class="camp-pair-chip ${on ? 'is-on' : 'is-off'}" style="--pair-color:${pair.colorHex}">${mA.icon}${mB.icon} ${plainName}</span>`;
    }).join('');

    diagramCol.append(diagramTitle, field, pairStrip);

    // RIGHT: Non-duplicated Waiting Comrades + Locked Rescue Silhouettes
    const waitingCol = document.createElement('div');
    waitingCol.className = 'v6-waiting-roster';
    waitingCol.dataset.testid = 'camp-waiting-roster';

    const selectedMercId = s.activeSquadIds[this.selectedSlotIdx];
    const selectedName = selectedMercId ? SUPPORT_UNIT_SPECS[selectedMercId].name : '슬롯';
    const waitingHead = document.createElement('div');
    waitingHead.className = 'v6-section-head';
    waitingHead.innerHTML = `<span>⛺ 대기 동료 · 구출 예정</span><span class="v6-replace-hint">교체 대상: ${selectedName}</span>`;

    const waitingList = document.createElement('div');
    waitingList.className = 'v6-waiting-grid';

    const waitingIds = ALL_MERCENARY_ORDER.filter((id) => !s.activeSquadIds.includes(id));
    for (const mercId of waitingIds) {
      const spec = SUPPORT_UNIT_SPECS[mercId];
      const elMeta = ELEMENT_META[spec.element];
      const unlocked = s.mercenaries[mercId]?.unlocked !== false;
      const unlockGate = getMercenaryUnlockGate(mercId);
      const isCounter = weakSet.has(spec.element);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = [
        'v6-waiting-card',
        unlocked ? '' : 'is-locked-rescue',
        unlocked && isCounter ? 'is-counter-match' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.dataset.testid = `formation-merc-${mercId}`;
      card.style.setProperty('--el-color', elMeta.colorHex);
      card.disabled = !unlocked;

      if (!unlocked) {
        card.innerHTML = `
          <div class="v6-waiting-portrait-wrap">
            <img class="v6-waiting-portrait is-silhouette" src="./assets/characters/${mercId}.png" alt="${spec.name}" />
            <span class="v6-lock-overlay">🔒</span>
          </div>
          <div class="v6-waiting-meta">
            <strong>${spec.name}</strong>
            <span>제${unlockGate}관문 돌파 합류</span>
          </div>
        `;
      } else {
        card.innerHTML = `
          <div class="v6-waiting-portrait-wrap">
            <img class="v6-waiting-portrait" src="./assets/characters/${mercId}.png" alt="${spec.name}" />
          </div>
          <div class="v6-waiting-meta">
            <strong>${elMeta.icon} ${spec.name}</strong>
            <span>${spec.role}</span>
          </div>
          <div class="v6-waiting-actions">
            ${isCounter ? '<em class="v6-weak-inline">약점!</em>' : ''}
            <span class="v6-swap-pill">교체</span>
          </div>
        `;
        card.addEventListener('click', () => {
          const ok = this.callbacks.onSwapSquadMember(this.selectedSlotIdx, mercId);
          if (ok) {
            this.feedbackText = `${SLOT_POSITION_LABELS[this.selectedSlotIdx]} 자리 → ${spec.name} 배치!`;
          }
          if (this.lastState) this.renderCurrentState();
        });
      }
      waitingList.appendChild(card);
    }

    const tipBox = document.createElement('div');
    tipBox.className = 'v6-formation-tip';
    const weakEl = scout.weakElements[0] ?? 'WIND';
    const weakMeta = ELEMENT_META[weakEl];
    const beatsSelf = ELEMENT_META[ELEMENT_COUNTER_MAP[weakEl]];
    tipBox.innerHTML = `💡 <b>제${scout.stage}관문 팁</b>: <b>${weakMeta.icon}${weakMeta.name}</b> 대원이 <b>${beatsSelf.icon}${beatsSelf.name}</b> 코어에 <b>+38%</b> 추가 피해!`;

    waitingCol.append(waitingHead, waitingList, tipBox);
    layout.append(diagramCol, waitingCol);
    this.panelFormation.appendChild(layout);

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => this.syncFormationLines(field));
    }
  }

  private syncFormationLines(fieldEl: HTMLElement): void {
    if (!fieldEl.isConnected) return;
    const fieldRect = fieldEl.getBoundingClientRect();
    if (fieldRect.width <= 0 || fieldRect.height <= 0) return;

    const getCenterPct = (selector: string): [number, number] | null => {
      const el = fieldEl.querySelector(selector) as HTMLElement | null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const cx = ((r.left + r.width / 2 - fieldRect.left) / fieldRect.width) * 100;
      const cy = ((r.top + r.height / 2 - fieldRect.top) / fieldRect.height) * 100;
      return [cx, cy];
    };

    const coords: Record<string, [number, number] | null> = {
      '-1': getCenterPct('[data-testid="formation-center-wagon"]'),
      '0': getCenterPct('[data-testid="formation-slot-0"]'),
      '1': getCenterPct('[data-testid="formation-slot-1"]'),
      '2': getCenterPct('[data-testid="formation-slot-2"]'),
      '3': getCenterPct('[data-testid="formation-slot-3"]'),
    };

    const lines = fieldEl.querySelectorAll('svg.v6-formation-lines-svg line');
    lines.forEach((line) => {
      const aKey = line.getAttribute('data-slot-a') ?? '-1';
      const bKey = line.getAttribute('data-slot-b') ?? '-1';
      const a = coords[aKey];
      const b = coords[bKey];
      if (!a || !b) return;
      line.setAttribute('x1', `${a[0].toFixed(2)}%`);
      line.setAttribute('y1', `${a[1].toFixed(2)}%`);
      line.setAttribute('x2', `${b[0].toFixed(2)}%`);
      line.setAttribute('y2', `${b[1].toFixed(2)}%`);
    });
  }

  /**
   * Tab 2: [2. 마차 수리] Interactive 3-Pin Sandwalker Cockpit (2-currency: Gold + Ancient Gears)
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
      s.currencies.gears >= armorCost.gears;

    const engineCost = computeWagonUpgradeCost(s.wagon.engineLv, discount, growthCap);
    const engineCapped = Boolean(engineCost.cappedByStage) && !engineCost.maxed;
    const engineCanAfford =
      !engineCost.maxed &&
      !engineCapped &&
      s.currencies.gold >= engineCost.gold &&
      s.currencies.gears >= engineCost.gears;

    const turretCost = computeWagonUpgradeCost(eqTurretLv, discount, growthCap);
    const turretCapped = Boolean(turretCost.cappedByStage) && !turretCost.maxed;
    const turretCanAfford =
      !turretCost.maxed &&
      !turretCapped &&
      s.currencies.gold >= turretCost.gold &&
      s.currencies.gears >= turretCost.gears;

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

    makeHotspotPin('TURRET', 'wagon-pin-turret', 'is-pin-turret', `${eqTurretEl.icon} 포탑 Lv.${eqTurretLv}`, turretCanAfford);
    makeHotspotPin('ARMOR', 'wagon-pin-armor', 'is-pin-armor', `🛡 장갑 Lv.${s.wagon.armorLv}`, armorCanAfford);
    makeHotspotPin('ENGINE', 'wagon-pin-engine', 'is-pin-engine', `⚙ 엔진 Lv.${s.wagon.engineLv}`, engineCanAfford);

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
    headRight.append(cluePill, this.createAdDiscountChip(s, '🎬 수리비 30% 절감'));
    panelHead.append(partTitleEl, headRight);
    sidePanel.appendChild(panelHead);

    const buildReqs = (costGold: number, costGears: number): ActionCostRequirement[] => {
      const list: ActionCostRequirement[] = [
        { key: 'gold', have: s.currencies.gold, cost: costGold },
      ];
      if (costGears > 0) {
        list.push({ key: 'gears', have: s.currencies.gears, cost: costGears });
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
        label: armorCost.maxed ? '최고 레벨' : `장갑 수리 (Lv.${s.wagon.armorLv}→${s.wagon.armorLv + 1})`,
        requirements: buildReqs(armorCost.gold, armorCost.gears),
        maxed: armorCost.maxed,
        stageCapped: armorCapped,
        capLockText: `🔒 제${unlockStage}관문 돌파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeArmor();
          if (ok) {
            this.feedbackText = `마차 장갑 Lv.${s.wagon.armorLv + 1} 수리 완료!`;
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
        label: engineCost.maxed ? '최고 레벨' : `엔진 정비 (Lv.${s.wagon.engineLv}→${s.wagon.engineLv + 1})`,
        requirements: buildReqs(engineCost.gold, engineCost.gears),
        maxed: engineCost.maxed,
        stageCapped: engineCapped,
        capLockText: `🔒 제${unlockStage}관문 돌파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeEngine();
          if (ok) {
            this.feedbackText = `다족 엔진 Lv.${s.wagon.engineLv + 1} 정비 완료!`;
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
      const switcher = document.createElement('div');
      switcher.className = 'v5-turret-switcher';
      switcher.dataset.testid = 'v5-turret-switcher';

      for (const tType of ['HARPOON', 'MORTAR', 'LASER'] as const) {
        const elM = ELEMENT_META[TURRET_ELEMENT_MAP[tType]];
        const tLv = s.wagon.turretLevels[tType] ?? 1;
        const unlocked = s.wagon.unlockedTurrets.includes(tType);
        const unlockGate = getTurretUnlockGate(tType);
        const active = eqTurret === tType;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = [
          'v5-turret-switch-btn',
          active ? 'is-active' : '',
          !unlocked ? 'is-locked-turret' : '',
        ]
          .filter(Boolean)
          .join(' ');
        btn.dataset.testid = `btn-equip-turret-${tType}`;
        btn.disabled = !unlocked;
        btn.style.setProperty('--el-color', elM.colorHex);
        btn.innerHTML = unlocked
          ? `
            <img src="${TURRET_IMG_PATHS[tType]}" alt="${TURRET_NAMES[tType]}" />
            <span class="v5-ts-name">${elM.icon} ${TURRET_SHORT_NAMES[tType]}</span>
            <span class="v5-ts-lv">Lv.${tLv}${active ? ' · 장착' : ''}</span>
          `
          : `
            <img class="is-silhouette" src="${TURRET_IMG_PATHS[tType]}" alt="${TURRET_NAMES[tType]}" />
            <span class="v5-ts-name">🔒 ${TURRET_SHORT_NAMES[tType]}</span>
            <span class="v5-ts-lv">제${unlockGate}관문 복구</span>
          `;
        btn.addEventListener('click', () => {
          if (!unlocked || eqTurret === tType) return;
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
        requirements: buildReqs(turretCost.gold, turretCost.gears),
        maxed: turretCost.maxed,
        stageCapped: turretCapped,
        capLockText: `🔒 제${unlockStage}관문 돌파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeTurret(eqTurret);
          if (ok) {
            this.feedbackText = `${TURRET_NAMES[eqTurret]} Lv.${eqTurretLv + 1} 강화 완료!`;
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

  /**
   * Tab 3: [3. 대원 훈련] Pure Hero Training & Star Promotion (NO chest clutter)
   */
  private renderSquadTab(s: ArenaSaveStateV3): void {
    this.panelSquad.innerHTML = '';
    const discount = s.matchStats.discountActive;
    const growthCap = computeGrowthLevelCap(
      s.matchStats.highestUnlockedStage,
      s.matchStats.campaignCleared
    );
    const unlockStage = Math.min(10, s.matchStats.highestUnlockedStage);
    const promoUnlocked = isHeroPromotionUnlocked(s.matchStats.highestUnlockedStage);

    const deployedOrder: CharacterId[] = ['kasim', ...s.activeSquadIds];
    const unlockedBench = CHARACTER_ORDER.filter(
      (id) => !deployedOrder.includes(id) && (id === 'kasim' || s.mercenaries[id]?.unlocked)
    );
    const lockedBench = CHARACTER_ORDER.filter(
      (id) => id !== 'kasim' && !s.mercenaries[id]?.unlocked
    );
    const orderedHeroes: CharacterId[] = [...deployedOrder, ...unlockedBench, ...lockedBench];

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

    // LEFT: Compact Portrait Rail
    const rail = document.createElement('div');
    rail.className = 'v5-squad-rail camp-hero-grid';
    rail.dataset.testid = 'v5-squad-rail';

    for (const id of orderedHeroes) {
      const meta = CHARACTER_DISPLAY_META[id];
      const elMeta = ELEMENT_META[CHARACTER_ELEMENT_MAP[id]];
      const isUnlocked = id === 'kasim' || s.mercenaries[id]?.unlocked !== false;
      const isDeployed = id === 'kasim' || s.activeSquadIds.includes(id);
      const isSelected = id === this.selectedUpgradeHeroId;
      const gear = s.squadGear[id];
      const star = s.starTiers[id] ?? 1;
      const lvCost = computeHeroLevelCost(gear.level, discount, growthCap);
      const isStageCapped = Boolean(lvCost.cappedByStage) && !lvCost.maxed;
      const starCost = computeHeroPromoteCost(star);

      const canLv =
        isUnlocked &&
        !lvCost.maxed &&
        !isStageCapped &&
        gear.level < MAX_UPGRADE_LEVEL &&
        s.currencies.gold >= lvCost.gold;
      const canStar =
        isUnlocked &&
        (promoUnlocked || star > 1) &&
        !starCost.maxed &&
        star < MAX_STAR_TIER &&
        s.currencies.gears >= starCost.gears;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = [
        'camp-hero-card',
        'v5-rail-tile',
        isDeployed ? 'is-deployed' : '',
        isSelected ? 'is-active-detail' : '',
        !isUnlocked ? 'is-locked-hero' : '',
        canLv || canStar ? 'is-upgradable' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.dataset.testid = `camp-hero-${id}`;
      card.dataset.deployed = isDeployed ? 'true' : 'false';
      card.ariaLabel = `${meta.name} (${elMeta.name})`;
      card.title = isUnlocked ? meta.name : `${meta.name} (미구출)`;
      card.style.setProperty('--el-color', elMeta.colorHex);
      card.innerHTML = `
        <img class="v5-rail-portrait ${isUnlocked ? '' : 'is-silhouette'}" src="./assets/characters/${id}.png" alt="${meta.name}" />
        ${isDeployed ? '<span class="v5-rail-deployed-pin" aria-hidden="true"></span>' : ''}
        ${!isUnlocked ? '<span class="v6-rail-lock" aria-hidden="true">🔒</span>' : ''}
        ${canLv || canStar ? '<span class="camp-upgradable-dot v5-rail-dot" aria-label="훈련 가능"></span>' : ''}
      `;
      card.addEventListener('click', () => {
        this.selectedUpgradeHeroId = id;
        this.lastSpendDeltas = {};
        if (this.lastState) this.renderCurrentState();
      });
      rail.appendChild(card);
    }

    // CENTER: Selected Hero Showcase & Growth Gauges
    const selId = this.selectedUpgradeHeroId;
    const selUnlocked = selId === 'kasim' || s.mercenaries[selId]?.unlocked !== false;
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
          ${selDeployed ? '<span class="camp-deployed-badge">출전 중</span>' : !selUnlocked ? `<span class="v6-locked-pill">🔒 제${getMercenaryUnlockGate(selId as SupportCharacterId)}관문 구출</span>` : ''}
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
        <img class="v5-stage-portrait ${selUnlocked ? '' : 'is-silhouette'}" src="./assets/characters/${selId}.png" alt="${selMeta.name}" />
      </div>
      <div class="camp-hero-gauges v5-stage-gauges" data-testid="hero-gauges-${selId}">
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
        <div class="camp-inc-row">
          <div class="camp-inc-head">
            <span>협동 위력 ${starPips}</span>
            <span class="camp-inc-val">${selPreview.synergyScaleBefore}%${!selStarCost.maxed ? ` <em class="is-plus">(+${synDiff}%)</em>` : ''}</span>
          </div>
          <div class="camp-inc-bar">
            <div class="camp-inc-after is-syn" style="width:${selStarCost.maxed ? synCurPct : synNextPct}%"></div>
            <div class="camp-inc-cur is-syn" style="width:${synCurPct}%"></div>
          </div>
        </div>
      </div>
    `;

    // RIGHT: Pure Training Actions (Level up with Gold + Star Promote with Ancient Gears)
    const actionsCol = document.createElement('div');
    actionsCol.className = 'v5-squad-actions v6-training-actions';
    actionsCol.dataset.testid = 'v5-squad-actions';

    const utilityRow = document.createElement('div');
    utilityRow.className = 'v5-utility-row';
    utilityRow.appendChild(this.createAdDiscountChip(s, '🎬 훈련비 30% 절감'));
    actionsCol.appendChild(utilityRow);

    if (!selUnlocked) {
      const gate = getMercenaryUnlockGate(selId as SupportCharacterId);
      const lockedBox = document.createElement('div');
      lockedBox.className = 'v6-locked-action-card';
      lockedBox.innerHTML = `
        <div class="v6-locked-icon">🔒</div>
        <strong>아직 사막에 고립된 동료</strong>
        <p>제${gate}관문을 돌파하면 <b>${selMeta.name}</b>이(가) 야영지에 합류하여 훈련할 수 있습니다!</p>
      `;
      actionsCol.appendChild(lockedBox);
    } else {
      const lvBtn = createActionCostButton({
        testId: `btn-level-${selId}`,
        title: `Lv.${selGear.level} → Lv.${selGear.level + 1} 훈련`,
        label: selLvCost.maxed ? '최고 레벨' : `${selMeta.name} 훈련`,
        requirements: [{ key: 'gold', have: s.currencies.gold, cost: selLvCost.gold }],
        maxed: selLvCost.maxed,
        stageCapped: selStageCapped,
        capLockText: `🔒 제${unlockStage}관문 돌파 해금`,
        rollDeltas: this.lastSpendDeltas,
        onClick: () => {
          const ok = this.callbacks.onUpgradeHeroLevel(selId);
          if (ok) {
            this.feedbackText = `${selMeta.name} Lv.${selGear.level + 1} 훈련 완료!`;
            triggerHeroFx(selId, 'LEVEL', `HP +${hpDiff} · ATK +${atkDiff}`);
          } else {
            this.feedbackText = '금화가 부족합니다.';
          }
          if (this.lastState) this.renderCurrentState();
        },
      });
      actionsCol.appendChild(lvBtn.el);

      const canPromoteNow = promoUnlocked || selStar > 1;
      if (!canPromoteNow) {
        const lockPromoCard = document.createElement('div');
        lockPromoCard.className = 'v6-promo-locked-box';
        lockPromoCard.dataset.testid = `promote-locked-${selId}`;
        lockPromoCard.innerHTML = `
          <strong>★ 대원 승급 (제3관문 돌파 개방)</strong>
          <span>고대 태엽으로 성급을 올려 원소 협동 위력을 +15%씩 높입니다.</span>
        `;
        actionsCol.appendChild(lockPromoCard);
      } else {
        const promoBtn = createActionCostButton({
          testId: `btn-promote-${selId}`,
          variant: 'promote',
          title: `${selStar}★ → ${Math.min(MAX_STAR_TIER, selStar + 1)}★ 승급`,
          label: selStarCost.maxed ? '최고 성급' : `${selMeta.name} 승급 ★`,
          requirements: [{ key: 'gears', have: s.currencies.gears, cost: selStarCost.gears }],
          maxed: selStarCost.maxed,
          maxedText: '5★ 달성',
          rollDeltas: this.lastSpendDeltas,
          onClick: () => {
            const ok = this.callbacks.onPromoteHeroStar(selId);
            if (ok) {
              this.feedbackText = `${selMeta.name} ${selStar + 1}★ 승급 완료!`;
              triggerHeroFx(selId, 'PROMOTE', `협동 +15%`);
            } else {
              this.feedbackText = '고대 태엽이 부족합니다.';
            }
            if (this.lastState) this.renderCurrentState();
          },
        });
        actionsCol.appendChild(promoBtn.el);
      }
    }

    deck.append(rail, centerStage, actionsCol);
    this.panelSquad.appendChild(deck);
  }

  /**
   * Tab 4: [4. 자파르 보급소] Dedicated Oasis Supply Tent (no confusing merge/ad-promote clutter)
   */
  private renderSupplyTab(s: ArenaSaveStateV3): void {
    this.panelSupply.innerHTML = '';
    const unlocked = isSupplyTentUnlocked(s.matchStats.highestUnlockedStage);

    if (!unlocked) {
      const lockedWrap = document.createElement('div');
      lockedWrap.className = 'v6-supply-locked';
      lockedWrap.dataset.testid = 'camp-supply-locked';
      lockedWrap.innerHTML = `
        <img class="v6-jafar-img is-silhouette" src="./assets/characters/jafar.png" alt="자파르 상단" />
        <div class="v6-supply-locked-body">
          <span class="v6-locked-pill">🔒 제1관문 돌파 시 개방</span>
          <h3>자파르 오아시스 보급소 준비 중</h3>
          <p>제1관문 아포피스 잔당을 물리치면 자파르 대상단이 야영지 보급 천막을 개설합니다.<br/>매일 무료 보급 상자와 희귀 장비 보급품을 받아보세요!</p>
        </div>
      `;
      this.panelSupply.appendChild(lockedWrap);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'v6-supply-grid';
    wrap.dataset.testid = 'camp-supply-tent';

    // Left: Jafar Tent Showcase & Probability Card
    const tentLeft = document.createElement('div');
    tentLeft.className = 'v6-jafar-card';
    const tier = this.selectedShopChestTier;
    const weights = CHEST_DROP_WEIGHTS[tier];
    const refund = CHEST_DUPLICATE_GOLD_REFUNDS[tier];
    tentLeft.innerHTML = `
      <img class="v6-jafar-img" src="./assets/characters/jafar.png" alt="상인 자파르" />
      <div class="v6-jafar-speech">
        <strong>🐪 자파르의 오아시스 보급소</strong>
        <p>“사막의 보물과 원정대 장비를 챙겨 가시오!”</p>
      </div>
      <div class="v6-rate-box">
        <div class="v6-rate-title">${tier === 'rare' ? '희귀' : '일반'} 상자 확률 · 중복 시 금화 +${refund}G</div>
        <div class="v6-rate-chips">
          ${weights.common > 0 ? `<span>일반 ${Math.round(weights.common * 100)}%</span>` : ''}
          <span>희귀 ${Math.round(weights.rare * 100)}%</span>
          <span>영웅 ${Math.round(weights.epic * 100)}%</span>
          <span>전설 ${Math.round(weights.legend * 100)}%</span>
        </div>
      </div>
    `;

    // Right: Free Supply + Owned Chest Opener + Simple Shop (Common / Rare)
    const counterRight = document.createElement('div');
    counterRight.className = 'v6-supply-counter';

    const { common, rare, legend } = s.currencies.unopenedChests;
    const totalOwned = common + rare + legend;
    const highestTier: ChestTier | null =
      legend > 0 ? 'legend' : rare > 0 ? 'rare' : common > 0 ? 'common' : null;

    const handleRevealOutcome = (res: ChestOpenOutcome) => {
      if (res.opened && res.targetChar && res.rarity) {
        this.pendingChestReveal = res;
        const heroName = CHARACTER_DISPLAY_META[res.targetChar].name;
        const slotLabel = res.slot === 'weapon' ? '무기' : '장신구';
        const rarLabel = GEAR_RARITY_META[res.rarity].label;
        this.feedbackText = res.upgraded
          ? `${heroName} ${rarLabel} ${slotLabel} 획득!`
          : `중복 장비 → 금화 +${res.refundGold}G 환급`;
      }
      if (this.lastState) this.renderCurrentState();
    };

    // Row 1: Daily Free & Owned Chest Openers
    const ownedRow = document.createElement('div');
    ownedRow.className = 'v6-supply-row';

    const freeBtn = document.createElement('button');
    freeBtn.type = 'button';
    freeBtn.className =
      s.matchStats.dailyFreeChestsRemaining > 0
        ? 'v6-btn-teal v6-supply-action-btn'
        : 'v6-btn-ghost v6-supply-action-btn';
    freeBtn.dataset.testid = 'btn-claim-free-chest';
    freeBtn.disabled = s.matchStats.dailyFreeChestsRemaining <= 0;
    freeBtn.textContent =
      s.matchStats.dailyFreeChestsRemaining > 0
        ? `🎁 일일 무료 보급 받기 (${s.matchStats.dailyFreeChestsRemaining})`
        : '🎁 오늘 무료 보급 완료';
    freeBtn.addEventListener('click', () => {
      const ok = this.callbacks.onClaimFreeChest();
      this.feedbackText = ok ? '일일 무료 보급 상자 수령!' : '오늘 무료 보급을 모두 받았습니다.';
      if (this.lastState) this.renderCurrentState();
    });

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className =
      totalOwned > 0
        ? 'v6-btn-primary v6-supply-action-btn'
        : 'v6-btn-ghost v6-supply-action-btn';
    openBtn.dataset.testid = 'btn-open-supply-chest';
    openBtn.disabled = totalOwned <= 0 || !highestTier;
    openBtn.textContent = totalOwned > 0 ? `📦 보유 상자 열기 (${totalOwned})` : '📦 보유 상자 없음';
    openBtn.addEventListener('click', () => {
      if (!highestTier) return;
      handleRevealOutcome(this.callbacks.onOpenChest(highestTier));
    });

    ownedRow.append(freeBtn, openBtn);

    // Row 2: Simple Chest Shop Card
    const shopCard = document.createElement('div');
    shopCard.className = 'v5-chest-shop-card v6-shop-card';
    shopCard.dataset.testid = 'v5-chest-shop-card';

    const tierToggle = document.createElement('div');
    tierToggle.className = 'v6-shop-tier-tabs';
    for (const t of ['common', 'rare'] as const) {
      const tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.className = tier === t ? 'camp-mini-btn is-active' : 'camp-mini-btn';
      tBtn.dataset.testid = `btn-shop-tier-${t}`;
      tBtn.textContent = t === 'common' ? '일반 상자 (150G)' : '희귀 상자 (380G+2태엽)';
      tBtn.addEventListener('click', () => {
        this.selectedShopChestTier = t;
        if (this.lastState) this.renderCurrentState();
      });
      tierToggle.appendChild(tBtn);
    }

    const shopCost = computeChestPurchaseCost(tier);
    const shopReqs: ActionCostRequirement[] = [
      { key: 'gold', have: s.currencies.gold, cost: shopCost.gold },
    ];
    if (shopCost.gears > 0) {
      shopReqs.push({ key: 'gears', have: s.currencies.gears, cost: shopCost.gears });
    }
    const buyAcb = createActionCostButton({
      testId: 'btn-purchase-chest',
      label: `${tier === 'rare' ? '희귀' : '일반'} 상자 구매 · 즉시 개봉`,
      requirements: shopReqs,
      rollDeltas: this.lastSpendDeltas,
      onClick: () => {
        if (!this.callbacks.onPurchaseAndOpenChest) return;
        const res = this.callbacks.onPurchaseAndOpenChest(tier);
        if (!res.opened) {
          this.feedbackText = '재화가 부족합니다.';
          if (this.lastState) this.renderCurrentState();
          return;
        }
        handleRevealOutcome(res);
      },
    });

    shopCard.append(tierToggle, buyAcb.el);
    counterRight.append(ownedRow, shopCard);

    wrap.append(tentLeft, counterRight);
    this.panelSupply.appendChild(wrap);

    const revealEl = this.renderChestRevealOverlay();
    if (revealEl) {
      this.panelSupply.appendChild(revealEl);
    }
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

    const detailHtml = rev.upgraded
      ? `<div class="camp-reveal-upgrade">장비 승급 · <b style="color:${rarMeta.colorHex}">${rarMeta.label}</b> · 스탯 +${statBonusPct}%</div>`
      : `<div class="camp-reveal-refund">중복 변환 · 금화 <b>+${rev.refundGold}G</b> 환급</div>`;

    card.innerHTML = `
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

  public destroy(): void {
    this.clearAllTimers();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
