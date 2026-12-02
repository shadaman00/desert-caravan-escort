import {
  SYNERGY_LINK_SPECS,
  computeSynergyLinkTier,
  computeSynergyScale,
  type CharacterId,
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
import {
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeSquadCombatPower,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import { computeWagonMaxHp, computeWagonSpeed } from '@/systems/WagonController';

export type CampTabId = 'WAGON' | 'SQUAD' | 'SYNERGY';

export interface CampUpgradeCallbacks {
  onDepartMatch: () => void;
  onCloseCamp: () => void;
  onUpgradeArmor: () => boolean;
  onUpgradeEngine: () => boolean;
  onUpgradeTurret: (type: WagonTurretType) => boolean;
  onUpgradeHeroLevel: (id: CharacterId) => boolean;
  onPromoteHeroStar: (id: CharacterId) => boolean;
  onOpenChest: (tier: ChestTier) => ChestOpenOutcome;
  onClaimFreeChest: () => boolean;
  onActivateDiscount: () => boolean;
  onPromoteChestViaAd: (fromTier: 'common' | 'rare') => boolean;
}

/**
 * Camp & Upgrade Modal mounted inside Zone 2 (960 x 396px).
 * Displays Wagon 3-Part upgrades, 5-Hero Level/Star/Gear upgrades, Chests, and 5-Way Synergy Codex.
 */
export class CampUpgradeModal {
  private readonly overlayEl: HTMLElement;
  private readonly callbacks: CampUpgradeCallbacks;
  private readonly cleanups: Array<() => void> = [];

  private activeTab: CampTabId = 'WAGON';
  private feedbackText = '마차와 5인 대원을 강화하고 상생 시너지 등급을 올려보세요!';

  private readonly goldEl: HTMLElement;
  private readonly gearsEl: HTMLElement;
  private readonly platesEl: HTMLElement;
  private readonly tomesEl: HTMLElement;
  private readonly stageBadgeEl: HTMLElement;
  private readonly cpBadgeEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;

  private readonly tabButtons = new Map<CampTabId, HTMLButtonElement>();
  private readonly btnAdDiscount: HTMLButtonElement;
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

    addTab('WAGON', 'camp-tab-wagon', '마차 3파츠');
    addTab('SQUAD', 'camp-tab-squad', '5인 대원 · 상자');
    addTab('SYNERGY', 'camp-tab-synergy', '상생 도감');

    const feedback = document.createElement('span');
    feedback.className = 'camp-feedback';
    feedback.dataset.testid = 'camp-feedback-msg';
    this.feedbackEl = feedback;

    navBar.append(tabGroup, feedback);

    // Body Panels
    const body = document.createElement('div');
    body.className = 'camp-body';

    this.panelWagon = document.createElement('div');
    this.panelWagon.className = 'camp-panel camp-panel-wagon';
    this.panelWagon.dataset.testid = 'camp-panel-wagon';

    this.panelSquad = document.createElement('div');
    this.panelSquad.className = 'camp-panel camp-panel-squad hidden';
    this.panelSquad.dataset.testid = 'camp-panel-squad';

    this.panelSynergy = document.createElement('div');
    this.panelSynergy.className = 'camp-panel camp-panel-synergy hidden';
    this.panelSynergy.dataset.testid = 'camp-panel-synergy';

    body.append(this.panelWagon, this.panelSquad, this.panelSynergy);
    modal.append(header, navBar, body);
    overlay.appendChild(modal);
    containerEl.appendChild(overlay);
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
    this.panelWagon.classList.toggle('hidden', this.activeTab !== 'WAGON');
    this.panelSquad.classList.toggle('hidden', this.activeTab !== 'SQUAD');
    this.panelSynergy.classList.toggle('hidden', this.activeTab !== 'SYNERGY');

    if (this.activeTab === 'WAGON') this.renderWagonTab(s);
    else if (this.activeTab === 'SQUAD') this.renderSquadTab(s);
    else this.renderSynergyTab(s);
  }

  private renderWagonTab(s: ArenaSaveStateV3): void {
    this.panelWagon.innerHTML = '';
    const discount = s.matchStats.discountActive;

    const makeCard = (
      title: string,
      lv: number,
      statLine: string,
      btnTestId: string,
      onUpgrade: () => boolean
    ) => {
      const cost = computeWagonUpgradeCost(lv, discount);
      const canAfford =
        !cost.maxed &&
        s.currencies.gold >= cost.gold &&
        s.currencies.steelPlates >= cost.steelPlates;

      const card = document.createElement('div');
      card.className = 'camp-item-card';
      card.innerHTML = `
        <div class="camp-card-title">${title} <span class="camp-lv-tag">Lv.${lv}</span></div>
        <div class="camp-card-stat">${statLine}</div>
      `;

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

      card.appendChild(btn);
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
        () => this.callbacks.onUpgradeTurret(t.type)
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
      card.className = 'camp-hero-card';
      card.dataset.testid = `camp-hero-${id}`;
      card.innerHTML = `
        <div class="camp-hero-head">
          <span class="camp-hero-identity">
            <img class="camp-hero-portrait" src="./assets/characters/${id}.png" alt="${meta.name}" />
            <strong>${meta.name}</strong>
          </span>
          <span class="camp-star-badge" data-testid="hero-star-${id}">${'★'.repeat(star)}</span>
        </div>
        <div class="camp-hero-meta">${meta.role} · <span data-testid="hero-lv-${id}">Lv.${gear.level}</span></div>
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
      '☀ 태양 원정대 완전 상생: 5인 전원 생존 시 아군 전체 이동속도 +10%, 최종 공격력 +15% 상시 적용';
    codex.appendChild(fullBanner);

    const grid = document.createElement('div');
    grid.className = 'camp-synergy-grid';

    for (const link of SYNERGY_LINK_SPECS) {
      const tier = computeSynergyLinkTier(s.starTiers[link.from], s.starTiers[link.to]);
      const scalePct = Math.round(computeSynergyScale(tier) * 100);
      const fromName = CHARACTER_DISPLAY_META[link.from].name;
      const toName = CHARACTER_DISPLAY_META[link.to].name;

      const card = document.createElement('div');
      card.className = 'camp-syn-card';
      card.style.borderColor = link.colorHex;
      card.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${link.colorHex}">${link.name}</strong>
          <span data-testid="codex-tier-${link.id}">Tier ${tier} (${scalePct}%)</span>
        </div>
        <div class="camp-syn-pair">${fromName} → ${toName}</div>
        <div class="camp-syn-desc">${link.baseEffectDesc}</div>
      `;
      grid.appendChild(card);
    }

    codex.appendChild(grid);
    this.panelSynergy.appendChild(codex);
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
