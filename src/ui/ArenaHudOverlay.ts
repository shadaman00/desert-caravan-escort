import {
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  type ArenaMapId,
} from '@/data/arenaMapData';
import type { AudioSettingsState } from '@/data/audioManifest';
import { TURRET_TABLE } from '@/data/masterData';
import {
  CHARACTER_ELEMENT_MAP,
  ELEMENT_META,
  ELEMENT_SYNERGY_PAIRS,
  FINAL_CAMPAIGN_STAGE,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  SYNERGY_LINK_SPECS,
  TURRET_ELEMENT_MAP,
  getStageEnemyScout,
  type CharacterId,
  type ElementPairId,
  type ElementType,
  type SupportCharacterId,
  type SynergyLinkId,
} from '@/data/rosterSynergyData';
import {
  WAGON_TURRET_ORDER,
  turretTypeToId,
  type ArenaSaveStateV3,
  type WagonTurretType,
} from '@/data/saveStore';
import type { MiniGameRuntimeState } from '@/systems/MiniGameManager';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import { computeSquadCombatPower } from '@/systems/UpgradeEconomy';
import type { WagonTacticalStance } from '@/systems/WagonController';
import { CampUpgradeModal, type CampTabId, type CampUpgradeCallbacks } from './CampUpgradeModal';
import { MiniGameModal, type MiniGameModalCallbacks } from './MiniGameModal';
import { PauseAudioControls } from './PauseAudioControls';
import { VictoryRewardModal, type VictoryRewardState } from './VictoryRewardModal';
import { createWuXingPentagonWidget, type WuXingPentagonWidget } from './WuXingPentagonSvg';

export type EngineScene =
  | 'BOOT'
  | 'TITLE'
  | 'CAMP'
  | 'MATCH'
  | 'PAUSED'
  | 'MATCH_VICTORY'
  | 'MATCH_DEFEAT'
  | 'MINIGAME';

export interface AllyHudCardState {
  id: SupportCharacterId;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnRemainSec: number;
}

export interface HudSnapshot {
  scene: EngineScene;
  mapId: ArenaMapId;
  mapName: string;
  selectedMapId: ArenaMapId | 'AUTO';
  currentStage: number;
  remainingMatchSec: number;
  elapsedMatchSec: number;
  suddenDeathActive: boolean;
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  equippedTurret: WagonTurretType;
  terrainLabel: string;
  terrainMult: number;
  currentSpeedPx: number;
  dashCooldownSec: number;
  dashActive: boolean;
  ultGauge: number;
  ultCooldownSec: number;
  ultActive: boolean;
  objectiveLabel: string;
  hookBannerText: string | null;
  hookBannerVariant: 'OVERCHARGE' | 'BOSS' | null;
  tacticalBriefingText: string | null;
  tacticalStance: WagonTacticalStance;
  comboGauge: number;
  comboActiveRemainSec: number;
  soloResonanceActive: Readonly<Record<CharacterId, boolean>>;
  enemyCoreElement: ElementType;
  enemyCoreElements: readonly ElementType[];
  enemyLinkName: string;
  enemyLinkActive: boolean;
  enemyLinkBroken: boolean;
  fullscreenActive: boolean;
  allies: readonly AllyHudCardState[];
  fullSynergyActive: boolean;
  activeSynergyLinks: Readonly<Record<SynergyLinkId, boolean>>;
  wuXingResonanceTier: number;
  activeElementPairs: Readonly<Record<ElementPairId, boolean>>;
  aliveElements: Readonly<Record<ElementType, boolean>>;
  brokenElements: Readonly<Record<ElementType, boolean>>;
  activeSquadIds: readonly SupportCharacterId[];
  victoryReward: VictoryRewardState;
  miniGameState: Readonly<MiniGameRuntimeState>;
  saveState: ArenaSaveStateV3;
}

export interface ArenaHudCallbacks {
  onStartMatch: () => void;
  onRematch: () => void;
  onOpenCamp: () => void;
  onOpenFormation: () => void;
  onLaunchMiniGame: () => void;
  onAmplifyViaAd: () => void;
  onSelectMap: (mapId: ArenaMapId | 'AUTO') => void;
  onSelectStage: (stage: number) => void;
  onCycleTurret: () => void;
  onEquipTurret: (turret: WagonTurretType) => void;
  onSetStance: (stance: WagonTacticalStance) => void;
  onActivateFormationCombo: () => void;
  onWagonDash: () => void;
  onCaptainUltimate: () => void;
  onPauseToggle: () => void;
  onQuitToTitle: () => void;
  onFullscreenToggle: () => void;
  onAudioChange: (next: AudioSettingsState) => void;
  camp: CampUpgradeCallbacks;
  miniGame: MiniGameModalCallbacks;
}

const TERRAIN_LABEL_MAP = {
  WATER_STREAM: '오아시스 물길 1.15x',
  QUICKSAND: '모래 함정 0.65x',
  SAND_FLAT: '단단한 모래 1.0x',
} as const;

export function getTerrainDisplayLabel(kind: keyof typeof TERRAIN_LABEL_MAP): string {
  return TERRAIN_LABEL_MAP[kind];
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * 3-Zone Landscape 960x540 Shell & HUD Overlay for Arena Wagon Battle v3.0.
 * Layout split: Zone 1 (54px / 10.0%) + Zone 2 Canvas (396px / 73.3%) + Zone 3 Controls (90px / 16.7%).
 */
export class ArenaHudOverlay {
  public readonly canvas: HTMLCanvasElement;
  public readonly joystickBase: HTMLElement;
  public readonly joystickKnob: HTMLElement;

  private readonly root: HTMLElement;
  private readonly callbacks: ArenaHudCallbacks;
  private readonly cleanups: Array<() => void> = [];
  private readonly layer1El: HTMLElement;
  private readonly layer3El: HTMLElement;

  private readonly playerHpFill: HTMLElement;
  private readonly playerHpText: HTMLElement;
  private readonly enemyHpFill: HTMLElement;
  private readonly enemyHpText: HTMLElement;
  private readonly mapBadgeEl: HTMLElement;
  private readonly matchTimerEl: HTMLElement;
  private readonly btnPause: HTMLButtonElement;

  private readonly titleOverlay: HTMLElement;
  private readonly titleProgressEl: HTMLElement;
  private readonly lobbyCpBadgeEl: HTMLElement;
  private readonly lobbyWuXingBadgeEl: HTMLElement;
  private readonly lobbyAvatarsRow: HTMLElement;
  private readonly lobbyPairsRow: HTMLElement;
  private readonly lobbyScoutEl: HTMLElement;
  private readonly openCampBtn: HTMLButtonElement;
  private readonly campSupplyBadgeEl: HTMLElement;
  private readonly titleFullscreenBtn: HTMLButtonElement;
  private lastLobbyRenderKey = '';
  private readonly stageButtons = new Map<number, HTMLButtonElement>();
  private readonly mapButtons = new Map<ArenaMapId | 'AUTO', HTMLButtonElement>();
  private readonly hookBannerEl: HTMLElement;
  private readonly tacticalBriefingEl: HTMLElement;
  private readonly comboGaugeWrapEl: HTMLElement;
  private readonly comboGaugeFillEl: HTMLElement;
  private readonly comboGaugeTextEl: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly pauseAudioControls: PauseAudioControls;

  private readonly allyStatusBar: HTMLElement;
  private readonly kasimCardEl: HTMLElement;
  private readonly kasimHpFill: HTMLElement;
  private readonly kasimSubEl: HTMLElement;
  private readonly allySlotCards: Array<{
    card: HTMLElement;
    avatarImg: HTMLImageElement;
    elBadge: HTMLElement;
    nameEl: HTMLElement;
    hpFill: HTMLElement;
    subEl: HTMLElement;
    lastCharId: SupportCharacterId;
  }> = [];

  private readonly victoryModal: VictoryRewardModal;
  private readonly miniGameModal: MiniGameModal;
  private readonly campModal: CampUpgradeModal;

  private readonly wuXingWheel: WuXingPentagonWidget;
  private readonly wuXingTierBadgeEl: HTMLElement;
  private readonly synergyStatusEl: HTMLElement;
  private readonly synergyFullBadgeEl: HTMLElement;
  private readonly synergyChipEls = new Map<SynergyLinkId, HTMLElement>();
  private readonly stanceButtons = new Map<WagonTacticalStance, HTMLButtonElement>();
  private readonly turretQuickButtons = new Map<WagonTurretType, HTMLButtonElement>();
  private readonly turretSubEl: HTMLElement;
  private readonly btnSynergyCombo: HTMLButtonElement;
  private readonly comboBtnSubEl: HTMLElement;
  private readonly btnWagonDash: HTMLButtonElement;
  private readonly dashSubEl: HTMLElement;
  private readonly btnCaptainUlt: HTMLButtonElement;
  private readonly ultSubEl: HTMLElement;

  private lastSelectedMap: ArenaMapId | 'AUTO' | null = null;
  private lastScene: EngineScene | null = null;

  constructor(root: HTMLElement, callbacks: ArenaHudCallbacks, initialAudio: AudioSettingsState) {
    this.root = root;
    this.callbacks = callbacks;

    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'viewport-shell';
    shell.dataset.testid = 'viewport-shell';

    // ------------------------------------------------------------------
    // Floating Zone 1: Top HP / Stage / Utility Pill Bar
    // ------------------------------------------------------------------
    const layer1 = document.createElement('header');
    layer1.className = 'layer-1-hud arena-hud-top hidden';
    layer1.dataset.testid = 'layer-1-hud';
    this.layer1El = layer1;

    // Player Wagon HP (West / Cobalt Blue)
    const pHpGroup = document.createElement('div');
    pHpGroup.className = 'arena-hp-group arena-hp-player';
    pHpGroup.dataset.testid = 'hud-player-hp-bar';
    const pLabel = document.createElement('span');
    pLabel.className = 'arena-team-tag arena-team-player';
    pLabel.textContent = '아군';
    const pTrack = document.createElement('div');
    pTrack.className = 'arena-hp-track';
    const pFill = document.createElement('div');
    pFill.className = 'arena-hp-fill arena-hp-fill-player';
    const pText = document.createElement('span');
    pText.className = 'arena-hp-text';
    pTrack.appendChild(pFill);
    pHpGroup.append(pLabel, pTrack, pText);

    // Center Timer & Map Badge
    const centerGroup = document.createElement('div');
    centerGroup.className = 'arena-center-hud';
    const mapBadge = document.createElement('span');
    mapBadge.className = 'hud-biome-badge';
    mapBadge.dataset.testid = 'hud-map-badge';
    const timerEl = document.createElement('span');
    timerEl.className = 'arena-match-timer';
    timerEl.dataset.testid = 'hud-match-timer';
    centerGroup.append(mapBadge, timerEl);

    // Enemy Wagon HP (East / Crimson Red) + Utility buttons
    const rightGroup = document.createElement('div');
    rightGroup.className = 'arena-hud-right';
    const eHpGroup = document.createElement('div');
    eHpGroup.className = 'arena-hp-group arena-hp-enemy';
    eHpGroup.dataset.testid = 'hud-enemy-hp-bar';
    const eLabel = document.createElement('span');
    eLabel.className = 'arena-team-tag arena-team-enemy';
    eLabel.textContent = '적군';
    const eTrack = document.createElement('div');
    eTrack.className = 'arena-hp-track';
    const eFill = document.createElement('div');
    eFill.className = 'arena-hp-fill arena-hp-fill-enemy';
    const eText = document.createElement('span');
    eText.className = 'arena-hp-text';
    eTrack.appendChild(eFill);
    eHpGroup.append(eText, eTrack, eLabel);

    const btnPause = document.createElement('button');
    btnPause.type = 'button';
    btnPause.className = 'hud-icon-btn';
    btnPause.dataset.testid = 'btn-pause';
    btnPause.title = '일시정지 (P)';
    btnPause.textContent = '일시정지';

    rightGroup.append(eHpGroup, btnPause);
    layer1.append(pHpGroup, centerGroup, rightGroup);

    // ------------------------------------------------------------------
    // Zone 2: Fixed Arena Canvas (960 x 396px = 73.3%)
    // ------------------------------------------------------------------
    const layer2 = document.createElement('main');
    layer2.className = 'layer-2-battlefield arena-battlefield';
    layer2.dataset.testid = 'layer-2-battlefield';

    const canvas = document.createElement('canvas');
    canvas.className = 'battlefield-canvas arena-canvas';
    canvas.dataset.testid = 'battlefield-canvas';
    layer2.appendChild(canvas);

    // Top-Left 5-Hero Circular Portrait Bar (Kasim + 4 dynamic merc slots; visible during MATCH/PAUSED)
    const allyBar = document.createElement('div');
    allyBar.className = 'arena-ally-bar hidden';
    allyBar.dataset.testid = 'ally-status-bar';

    const makePortraitSlot = (
      testId: string,
      imgSrc: string,
      name: string,
      el: ElementType,
      isLeader = false
    ) => {
      const card = document.createElement('div');
      card.className = isLeader ? 'arena-ally-card is-leader' : 'arena-ally-card';
      card.dataset.testid = testId;
      const elMeta = ELEMENT_META[el];
      card.style.setProperty('--el-color', elMeta.colorHex);

      const ring = document.createElement('div');
      ring.className = 'arena-ally-portrait-ring';
      const avatarImg = document.createElement('img');
      avatarImg.className = 'arena-ally-portrait-img';
      avatarImg.src = imgSrc;
      avatarImg.alt = name;
      const elBadge = document.createElement('span');
      elBadge.className = 'arena-ally-el-badge';
      elBadge.textContent = elMeta.icon;
      ring.append(avatarImg, elBadge);

      const info = document.createElement('div');
      info.className = 'arena-ally-info';
      const nameEl = document.createElement('span');
      nameEl.className = 'arena-ally-name';
      nameEl.textContent = name;
      const track = document.createElement('div');
      track.className = 'arena-ally-hp-track';
      const fill = document.createElement('div');
      fill.className = 'arena-ally-hp-fill';
      track.appendChild(fill);
      const subEl = document.createElement('span');
      subEl.className = 'arena-ally-sub';
      subEl.textContent = isLeader ? '대장' : '';
      info.append(nameEl, track, subEl);
      card.append(ring, info);
      allyBar.appendChild(card);
      return { card, avatarImg, elBadge, nameEl, hpFill: fill, subEl };
    };

    const kasimSlot = makePortraitSlot(
      'ally-card-kasim',
      './assets/characters/kasim.png',
      '카심',
      'SUN',
      true
    );
    this.kasimCardEl = kasimSlot.card;
    this.kasimHpFill = kasimSlot.hpFill;
    this.kasimSubEl = kasimSlot.subEl;

    for (const id of SUPPORT_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[id];
      const slot = makePortraitSlot(
        `ally-card-${id}`,
        `./assets/characters/${id}.png`,
        spec.name,
        spec.element,
        false
      );
      slot.subEl.textContent = spec.role.split('·')[0];
      this.allySlotCards.push({ ...slot, lastCharId: id });
    }
    layer2.appendChild(allyBar);

    // Non-Blocking Top-Center Opening Overcharge / Boss Entrance Banner
    const hookBanner = document.createElement('div');
    hookBanner.className = 'hud-hook-banner hidden';
    hookBanner.dataset.testid = 'hud-hook-banner';
    this.hookBannerEl = hookBanner;
    layer2.appendChild(hookBanner);

    // Top-Center [태양 오행진] Formation Combo Progress Strip (battle-only)
    const comboWrap = document.createElement('div');
    comboWrap.className = 'hud-combo-gauge hidden';
    comboWrap.dataset.testid = 'hud-combo-gauge';
    const comboFill = document.createElement('div');
    comboFill.className = 'hud-combo-gauge-fill';
    const comboText = document.createElement('span');
    comboText.className = 'hud-combo-gauge-text';
    comboText.textContent = '☀ 태양 오행진 0%';
    comboWrap.append(comboFill, comboText);
    this.comboGaugeWrapEl = comboWrap;
    this.comboGaugeFillEl = comboFill;
    this.comboGaugeTextEl = comboText;
    layer2.appendChild(comboWrap);

    // Non-Blocking 2-Second Opening Tactical Briefing Banner
    const briefingEl = document.createElement('div');
    briefingEl.className = 'hud-tactical-briefing hidden';
    briefingEl.dataset.testid = 'hud-tactical-briefing';
    this.tacticalBriefingEl = briefingEl;
    layer2.appendChild(briefingEl);

    // Full-Viewport Main Lobby Overlay
    const titleOverlay = document.createElement('div');
    titleOverlay.className = 'arena-overlay arena-title-overlay';
    titleOverlay.dataset.testid = 'title-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'arena-lobby-card';

    const lobbyLeft = document.createElement('div');
    lobbyLeft.className = 'arena-lobby-left';
    lobbyLeft.innerHTML = `
      <div class="arena-title-eyebrow">5v5 DESERT WU XING WAGON RPG · v3.5</div>
      <h1 class="arena-title-heading">사막 캐러밴 호위대: 오행 마차 대전</h1>
      <p class="arena-title-sub">자동 항행 & 수동 조향 개입 · 3계층 오행 상생·상극 덱으로 적 마차 코어를 격파하라!</p>
    `;

    const heroStrip = document.createElement('div');
    heroStrip.className = 'arena-title-hero-strip is-clickable';
    heroStrip.dataset.testid = 'lobby-hero-strip';
    heroStrip.setAttribute('role', 'button');
    heroStrip.tabIndex = 0;
    heroStrip.title = '클릭하여 원정대 정비소 > 출전 편성으로 이동';

    const stripHeader = document.createElement('div');
    stripHeader.className = 'arena-lobby-strip-header';
    stripHeader.innerHTML = `
      <span class="arena-lobby-strip-title">현재 출전 5인 편성</span>
      <span class="arena-lobby-edit-link" data-testid="btn-lobby-edit-formation">편성 변경 &gt;</span>
    `;
    const onHeroStripClick = () => this.callbacks.onOpenFormation();
    const onHeroStripKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.callbacks.onOpenFormation();
      }
    };
    heroStrip.addEventListener('click', onHeroStripClick);
    heroStrip.addEventListener('keydown', onHeroStripKey);
    this.cleanups.push(() => {
      heroStrip.removeEventListener('click', onHeroStripClick);
      heroStrip.removeEventListener('keydown', onHeroStripKey);
    });

    const avatarsRow = document.createElement('div');
    avatarsRow.className = 'arena-title-avatars';
    this.lobbyAvatarsRow = avatarsRow;

    const lobbyStatsRow = document.createElement('div');
    lobbyStatsRow.className = 'arena-lobby-stats';
    const progressEl = document.createElement('span');
    progressEl.className = 'arena-title-progress';
    progressEl.dataset.testid = 'title-progress-badge';
    progressEl.textContent = 'Stage 1 도전 · 0승';
    this.titleProgressEl = progressEl;

    const cpBadgeEl = document.createElement('span');
    cpBadgeEl.className = 'arena-lobby-pill';
    cpBadgeEl.dataset.testid = 'lobby-cp-badge';
    this.lobbyCpBadgeEl = cpBadgeEl;

    const wxBadgeEl = document.createElement('span');
    wxBadgeEl.className = 'arena-lobby-pill is-wuxing';
    wxBadgeEl.dataset.testid = 'lobby-wuxing-badge';
    this.lobbyWuXingBadgeEl = wxBadgeEl;

    lobbyStatsRow.append(progressEl, cpBadgeEl, wxBadgeEl);
    const pairsRow = document.createElement('div');
    pairsRow.className = 'arena-lobby-pairs';
    this.lobbyPairsRow = pairsRow;

    heroStrip.append(stripHeader, avatarsRow, lobbyStatsRow, pairsRow);
    lobbyLeft.appendChild(heroStrip);

    const lobbyRight = document.createElement('div');
    lobbyRight.className = 'arena-lobby-right';

    const scoutCard = document.createElement('div');
    scoutCard.className = 'arena-lobby-scout';
    scoutCard.dataset.testid = 'lobby-enemy-scout';
    this.lobbyScoutEl = scoutCard;

    const stageRow = document.createElement('div');
    stageRow.className = 'arena-stage-selector';
    stageRow.dataset.testid = 'lobby-stage-selector';
    for (let lv = 1; lv <= FINAL_CAMPAIGN_STAGE; lv++) {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = lv === FINAL_CAMPAIGN_STAGE ? 'arena-stage-btn is-boss-stage' : 'arena-stage-btn';
      sBtn.dataset.testid = `btn-stage-${lv}`;
      sBtn.textContent = lv === FINAL_CAMPAIGN_STAGE ? `Lv.${lv} ☠` : `Lv.${lv}`;
      const onStageClick = () => this.callbacks.onSelectStage(lv);
      sBtn.addEventListener('click', onStageClick);
      this.cleanups.push(() => sBtn.removeEventListener('click', onStageClick));
      this.stageButtons.set(lv, sBtn);
      stageRow.appendChild(sBtn);
    }

    const mapRow = document.createElement('div');
    mapRow.className = 'arena-map-selector';
    mapRow.dataset.testid = 'title-map-selector';

    const MAP_SEGMENT_LABELS: Record<ArenaMapId, { short: string; title: string }> = {
      ARENA_OASIS: { short: '오아시스', title: '사막 오아시스 (Lv.3/6/7)' },
      ARENA_CANYON: { short: '붉은 협곡', title: '붉은 협곡 (Lv.2/4/8)' },
      ARENA_TEMPLE: { short: '모래폭풍 신전', title: '모래폭풍 신전 (Lv.1/5/9/10)' },
    };

    const addMapBtn = (id: ArenaMapId | 'AUTO', label: string, tip: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arena-map-btn';
      b.dataset.testid = `btn-map-${id}`;
      b.textContent = label;
      b.title = tip;
      const onClick = () => this.callbacks.onSelectMap(id);
      b.addEventListener('click', onClick);
      this.cleanups.push(() => b.removeEventListener('click', onClick));
      this.mapButtons.set(id, b);
      mapRow.appendChild(b);
    };

    addMapBtn('AUTO', '자동', '현재 스테이지에 맞는 아레나 자동 선택');
    for (const mapId of ARENA_MAP_ORDER) {
      const seg = MAP_SEGMENT_LABELS[mapId];
      addMapBtn(mapId, seg?.short ?? ARENA_MAP_SPECS[mapId].name, seg?.title ?? ARENA_MAP_SPECS[mapId].name);
    }

    const titleActions = document.createElement('div');
    titleActions.className = 'arena-title-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'arena-primary-btn arena-start-match-btn';
    startBtn.dataset.testid = 'btn-start-match';
    startBtn.textContent = '전장 출전 시작';
    const onStartClick = () => this.callbacks.onStartMatch();
    startBtn.addEventListener('click', onStartClick);
    this.cleanups.push(() => startBtn.removeEventListener('click', onStartClick));

    const openCampBtn = document.createElement('button');
    openCampBtn.type = 'button';
    openCampBtn.className = 'arena-secondary-btn arena-open-camp-btn';
    openCampBtn.dataset.testid = 'btn-open-camp';
    const openCampLabel = document.createElement('span');
    openCampLabel.className = 'arena-open-camp-label';
    openCampLabel.textContent = '원정대 정비소';
    const campSupplyBadge = document.createElement('span');
    campSupplyBadge.className = 'arena-supply-badge hidden';
    campSupplyBadge.dataset.testid = 'camp-supply-badge';
    this.campSupplyBadgeEl = campSupplyBadge;
    openCampBtn.append(openCampLabel, campSupplyBadge);
    this.openCampBtn = openCampBtn;
    const onOpenCampClick = () => this.callbacks.onOpenCamp();
    openCampBtn.addEventListener('click', onOpenCampClick);
    this.cleanups.push(() => openCampBtn.removeEventListener('click', onOpenCampClick));

    const titleFsBtn = document.createElement('button');
    titleFsBtn.type = 'button';
    titleFsBtn.className = 'arena-fullscreen-corner-btn';
    titleFsBtn.dataset.testid = 'btn-title-fullscreen';
    titleFsBtn.title = '전체화면 전환 (V)';
    titleFsBtn.setAttribute('aria-label', '전체화면 전환');
    titleFsBtn.textContent = '⛶';
    this.titleFullscreenBtn = titleFsBtn;
    const onTitleFsClick = () => this.callbacks.onFullscreenToggle();
    titleFsBtn.addEventListener('click', onTitleFsClick);
    this.cleanups.push(() => titleFsBtn.removeEventListener('click', onTitleFsClick));

    titleActions.append(startBtn, openCampBtn);
    lobbyRight.append(stageRow, scoutCard, mapRow, titleActions);
    titleCard.append(titleFsBtn, lobbyLeft, lobbyRight);
    titleOverlay.appendChild(titleCard);
    layer2.appendChild(titleOverlay);

    // Pause Modal Overlay
    const pauseOverlay = document.createElement('div');
    pauseOverlay.className = 'arena-overlay arena-pause-overlay hidden';
    pauseOverlay.dataset.testid = 'pause-overlay';

    const pauseCard = document.createElement('div');
    pauseCard.className = 'arena-pause-card';
    const pauseTitle = document.createElement('h2');
    pauseTitle.className = 'arena-pause-title';
    pauseTitle.textContent = '전투 일시정지';

    const audioSlot = document.createElement('div');
    audioSlot.className = 'pause-audio-slot';
    this.pauseAudioControls = new PauseAudioControls(audioSlot, {
      onChange: (next) => this.callbacks.onAudioChange(next),
    });
    this.pauseAudioControls.syncSettings(initialAudio);

    const pauseActions = document.createElement('div');
    pauseActions.className = 'arena-pause-actions';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'arena-primary-btn';
    resumeBtn.dataset.testid = 'btn-resume-match';
    resumeBtn.textContent = '계속하기';
    const quitBtn = document.createElement('button');
    quitBtn.type = 'button';
    quitBtn.className = 'arena-secondary-btn';
    quitBtn.dataset.testid = 'btn-quit-to-title';
    quitBtn.textContent = '타이틀로';

    const onResumeClick = () => this.callbacks.onPauseToggle();
    const onQuitClick = () => this.callbacks.onQuitToTitle();
    resumeBtn.addEventListener('click', onResumeClick);
    quitBtn.addEventListener('click', onQuitClick);
    this.cleanups.push(() => {
      resumeBtn.removeEventListener('click', onResumeClick);
      quitBtn.removeEventListener('click', onQuitClick);
    });

    pauseActions.append(resumeBtn, quitBtn);
    pauseCard.append(pauseTitle, audioSlot, pauseActions);
    pauseOverlay.appendChild(pauseCard);
    layer2.appendChild(pauseOverlay);

    this.victoryModal = new VictoryRewardModal(layer2, {
      onLaunchMiniGame: () => this.callbacks.onLaunchMiniGame(),
      onAmplifyViaAd: () => this.callbacks.onAmplifyViaAd(),
      onOpenCamp: () => this.callbacks.onOpenCamp(),
      onRematch: () => this.callbacks.onRematch(),
      onQuitToTitle: () => this.callbacks.onQuitToTitle(),
    });
    this.miniGameModal = new MiniGameModal(layer2, this.callbacks.miniGame);
    this.campModal = new CampUpgradeModal(layer2, this.callbacks.camp);

    // ------------------------------------------------------------------
    // Floating Zone 3: Bottom Steering, Wu Xing Pentagon Wheel & Thumb-Arc Deck
    // ------------------------------------------------------------------
    const layer3 = document.createElement('footer');
    layer3.className = 'layer-3-controls arena-controls hidden';
    layer3.dataset.testid = 'layer-3-controls';
    this.layer3El = layer3;

    // Left: Virtual Joystick
    const joyWrap = document.createElement('div');
    joyWrap.className = 'arena-joystick-wrap';
    const joyBase = document.createElement('div');
    joyBase.className = 'arena-joystick-base';
    joyBase.dataset.testid = 'virtual-joystick-base';
    const joyKnob = document.createElement('div');
    joyKnob.className = 'arena-joystick-knob';
    joyKnob.dataset.testid = 'virtual-joystick-knob';
    joyBase.appendChild(joyKnob);
    const joyHint = document.createElement('span');
    joyHint.className = 'arena-joystick-hint';
    joyHint.textContent = '자동 · 조향 개입';
    joyWrap.append(joyBase, joyHint);

    // Center: 3 Tactical Stance Buttons + Live SVG Wu Xing Pentagon Wheel & Synergy Status
    const centerDock = document.createElement('div');
    centerDock.className = 'arena-center-dock';

    const stanceBar = document.createElement('div');
    stanceBar.className = 'arena-stance-group';
    stanceBar.dataset.testid = 'hud-stance-group';
    const STANCE_OPTIONS: ReadonlyArray<{
      stance: WagonTacticalStance;
      label: string;
      desc: string;
    }> = [
      { stance: 'CHARGE', label: '⚔ 돌격', desc: '동진 공세 · 아군 전진 압박' },
      { stance: 'ESCORT', label: '🛡 호위', desc: '중앙 제단 교전 · 마차 밀착 호위' },
      { stance: 'SPREAD', label: '🌀 산개', desc: '후방·측면 산개 및 카이팅 유지' },
    ];
    for (const opt of STANCE_OPTIONS) {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = 'arena-stance-btn';
      sBtn.dataset.testid = `btn-stance-${opt.stance}`;
      sBtn.title = opt.desc;
      sBtn.textContent = opt.label;
      const onStanceClick = () => this.callbacks.onSetStance(opt.stance);
      sBtn.addEventListener('click', onStanceClick);
      this.cleanups.push(() => sBtn.removeEventListener('click', onStanceClick));
      this.stanceButtons.set(opt.stance, sBtn);
      stanceBar.appendChild(sBtn);
    }

    const synergyPanel = document.createElement('div');
    synergyPanel.className = 'arena-synergy-panel';
    synergyPanel.dataset.testid = 'hud-synergy-panel';

    this.wuXingWheel = createWuXingPentagonWidget({
      compact: true,
      testId: 'hud-wuxing-wheel',
    });

    const synInfoCol = document.createElement('div');
    synInfoCol.className = 'arena-synergy-info-col';

    const synTopRow = document.createElement('div');
    synTopRow.className = 'arena-synergy-top';
    const fullBadge = document.createElement('span');
    fullBadge.className = 'arena-synergy-full-badge';
    fullBadge.dataset.testid = 'synergy-full-badge';
    const wuXingTierBadge = document.createElement('span');
    wuXingTierBadge.className = 'arena-wuxing-tier-badge';
    wuXingTierBadge.dataset.testid = 'wuxing-tier-badge';
    const synergyStatus = document.createElement('span');
    synergyStatus.className = 'arena-synergy-status';
    synTopRow.append(fullBadge, wuXingTierBadge, synergyStatus);

    const synChipRow = document.createElement('div');
    synChipRow.className = 'arena-synergy-chips';
    for (const spec of SYNERGY_LINK_SPECS) {
      const chip = document.createElement('span');
      chip.className = 'arena-synergy-chip';
      chip.dataset.testid = `synergy-chip-${spec.id}`;
      chip.style.setProperty('--syn-color', spec.colorHex);
      chip.textContent = spec.shortLabel;
      chip.title = `${spec.name}: ${spec.baseEffectDesc}`;
      synChipRow.appendChild(chip);
      this.synergyChipEls.set(spec.id, chip);
    }

    synInfoCol.append(synTopRow, synChipRow);
    synergyPanel.append(this.wuXingWheel.svg, synInfoCol);
    centerDock.append(stanceBar, synergyPanel);

    // Right: One-Touch Turret Selector + Action Deck (Turret Cycle, Dash, Captain Ult, Formation Combo)
    const rightDock = document.createElement('div');
    rightDock.className = 'arena-right-dock';

    const turretQuickBar = document.createElement('div');
    turretQuickBar.className = 'arena-turret-quick-bar';
    turretQuickBar.dataset.testid = 'hud-turret-quick-bar';
    const TURRET_SHORT_LABEL: Record<WagonTurretType, string> = {
      HARPOON: '작살',
      LASER: '레이저',
      MORTAR: '박격포',
    };
    for (const tType of WAGON_TURRET_ORDER) {
      const tEl = TURRET_ELEMENT_MAP[tType];
      const tElMeta = ELEMENT_META[tEl];
      const tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.className = 'arena-turret-quick-btn';
      tBtn.dataset.testid = `btn-turret-${tType}`;
      tBtn.style.setProperty('--el-color', tElMeta.colorHex);
      tBtn.textContent = `${tElMeta.icon} ${TURRET_SHORT_LABEL[tType]}`;
      tBtn.title = `${TURRET_TABLE[turretTypeToId(tType)].name} (${tElMeta.name})`;
      const onQuickTurret = () => this.callbacks.onEquipTurret(tType);
      tBtn.addEventListener('click', onQuickTurret);
      this.cleanups.push(() => tBtn.removeEventListener('click', onQuickTurret));
      this.turretQuickButtons.set(tType, tBtn);
      turretQuickBar.appendChild(tBtn);
    }

    const actionDeck = document.createElement('div');
    actionDeck.className = 'arena-action-deck';

    const makeActionBtn = (
      testId: string,
      title: string,
      shortcut: string,
      extraClass: string
    ): { btn: HTMLButtonElement; sub: HTMLElement } => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arena-action-btn ${extraClass}`;
      btn.dataset.testid = testId;

      const topRow = document.createElement('span');
      topRow.className = 'arena-action-title';
      topRow.textContent = title;

      const keyTag = document.createElement('span');
      keyTag.className = 'arena-action-key';
      keyTag.textContent = shortcut;

      const sub = document.createElement('span');
      sub.className = 'arena-action-sub';

      btn.append(keyTag, topRow, sub);
      return { btn, sub };
    };

    const turretCtl = makeActionBtn('btn-turret-cycle', '포탑 순환', 'Q', 'arena-btn-turret');
    const dashCtl = makeActionBtn('btn-wagon-dash', '돌진 대시', 'Space', 'arena-btn-dash');
    const ultCtl = makeActionBtn('btn-captain-ult', '일점사', 'E', 'arena-btn-ult');
    const comboCtl = makeActionBtn('btn-synergy-combo', '오행진', 'R', 'arena-btn-combo');

    const onTurretClick = () => this.callbacks.onCycleTurret();
    const onDashClick = () => this.callbacks.onWagonDash();
    const onUltClick = () => this.callbacks.onCaptainUltimate();
    const onComboClick = () => this.callbacks.onActivateFormationCombo();
    const onPauseClick = () => this.callbacks.onPauseToggle();

    turretCtl.btn.addEventListener('click', onTurretClick);
    dashCtl.btn.addEventListener('click', onDashClick);
    ultCtl.btn.addEventListener('click', onUltClick);
    comboCtl.btn.addEventListener('click', onComboClick);
    btnPause.addEventListener('click', onPauseClick);

    this.cleanups.push(() => {
      turretCtl.btn.removeEventListener('click', onTurretClick);
      dashCtl.btn.removeEventListener('click', onDashClick);
      ultCtl.btn.removeEventListener('click', onUltClick);
      comboCtl.btn.removeEventListener('click', onComboClick);
      btnPause.removeEventListener('click', onPauseClick);
    });

    actionDeck.append(turretCtl.btn, dashCtl.btn, ultCtl.btn, comboCtl.btn);
    rightDock.append(turretQuickBar, actionDeck);
    layer3.append(joyWrap, centerDock, rightDock);

    shell.append(layer2, layer1, layer3);
    this.root.appendChild(shell);

    this.canvas = canvas;
    this.joystickBase = joyBase;
    this.joystickKnob = joyKnob;

    this.playerHpFill = pFill;
    this.playerHpText = pText;
    this.enemyHpFill = eFill;
    this.enemyHpText = eText;
    this.mapBadgeEl = mapBadge;
    this.matchTimerEl = timerEl;
    this.btnPause = btnPause;

    this.titleOverlay = titleOverlay;
    this.pauseOverlay = pauseOverlay;
    this.allyStatusBar = allyBar;

    this.wuXingTierBadgeEl = wuXingTierBadge;
    this.synergyStatusEl = synergyStatus;
    this.synergyFullBadgeEl = fullBadge;
    this.turretSubEl = turretCtl.sub;
    this.btnSynergyCombo = comboCtl.btn;
    this.comboBtnSubEl = comboCtl.sub;
    this.btnWagonDash = dashCtl.btn;
    this.dashSubEl = dashCtl.sub;
    this.btnCaptainUlt = ultCtl.btn;
    this.ultSubEl = ultCtl.sub;

    this.updateViewportScale();
    if (typeof window !== 'undefined') {
      const onResize = () => this.updateViewportScale();
      window.addEventListener('resize', onResize);
      this.cleanups.push(() => window.removeEventListener('resize', onResize));
    }
  }

  public setCampTab(tab: CampTabId): void {
    this.campModal.setActiveTab(tab);
  }

  public updateViewportScale(): void {
    // Full-bleed responsive viewport uses CSS 100vw x 100dvh; no transform scaling required.
  }

  public syncAudioSettings(next: AudioSettingsState): void {
    this.pauseAudioControls.syncSettings(next);
  }

  public update(snap: HudSnapshot): void {
    // Scene overlays & battle-only floating HUD visibility
    const isBattleScene = snap.scene === 'MATCH' || snap.scene === 'PAUSED';
    if (snap.scene !== this.lastScene) {
      this.lastScene = snap.scene;
      this.titleOverlay.classList.toggle('hidden', snap.scene !== 'TITLE');
      this.pauseOverlay.classList.toggle('hidden', snap.scene !== 'PAUSED');
      this.campModal.setVisible(snap.scene === 'CAMP', snap.saveState);
      this.layer1El.classList.toggle('hidden', !isBattleScene);
      this.layer3El.classList.toggle('hidden', !isBattleScene);
      this.allyStatusBar.classList.toggle('hidden', !isBattleScene);
      this.comboGaugeWrapEl.classList.toggle('hidden', !isBattleScene);
      this.btnPause.disabled = !isBattleScene;
    } else if (snap.scene === 'CAMP') {
      this.campModal.sync(snap.saveState);
    }

    this.victoryModal.sync(snap.victoryReward);
    this.miniGameModal.sync(snap.scene === 'MINIGAME', snap.miniGameState);

    // Top-Left 5-Hero Portrait Strip (Kasim leader + 4 dynamic merc slots)
    const isElSynergyActive = (el: ElementType): boolean => {
      for (const p of ELEMENT_SYNERGY_PAIRS) {
        if ((p.a === el || p.b === el) && snap.activeElementPairs[p.id]) return true;
      }
      return false;
    };

    const kasimPct = snap.playerMaxHp > 0 ? Math.max(0, Math.min(100, (snap.playerHp / snap.playerMaxHp) * 100)) : 0;
    this.kasimHpFill.style.width = `${kasimPct.toFixed(1)}%`;
    this.kasimSubEl.textContent = `${Math.ceil(snap.playerHp)}`;
    this.kasimCardEl.classList.toggle('is-synergy', isElSynergyActive('SUN'));
    this.kasimCardEl.classList.toggle('is-solo-resonance', Boolean(snap.soloResonanceActive.kasim));
    this.kasimCardEl.classList.toggle('is-dead', snap.playerHp <= 0);

    for (let i = 0; i < this.allySlotCards.length; i++) {
      const slot = this.allySlotCards[i];
      const a = snap.allies[i];
      if (!a) continue;
      if (slot.lastCharId !== a.id) {
        slot.lastCharId = a.id;
        slot.card.dataset.testid = `ally-card-${a.id}`;
        slot.avatarImg.src = `./assets/characters/${a.id}.png`;
        slot.avatarImg.alt = a.name;
        const el = CHARACTER_ELEMENT_MAP[a.id];
        const elMeta = ELEMENT_META[el];
        slot.elBadge.textContent = elMeta.icon;
        slot.card.style.setProperty('--el-color', elMeta.colorHex);
      }
      slot.nameEl.textContent = a.name;
      slot.card.classList.toggle('is-dead', !a.alive);
      slot.card.classList.toggle('is-synergy', a.alive && isElSynergyActive(CHARACTER_ELEMENT_MAP[a.id]));
      slot.card.classList.toggle('is-solo-resonance', a.alive && Boolean(snap.soloResonanceActive[a.id]));
      if (a.alive) {
        const pct = a.maxHp > 0 ? Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)) : 0;
        slot.hpFill.style.width = `${pct.toFixed(1)}%`;
        slot.subEl.textContent = `${Math.ceil(a.hp)}`;
      } else {
        slot.hpFill.style.width = '0%';
        slot.subEl.textContent = `${Math.ceil(a.respawnRemainSec)}s`;
      }
    }

    if (snap.selectedMapId !== this.lastSelectedMap) {
      this.lastSelectedMap = snap.selectedMapId;
      this.mapButtons.forEach((btn, id) => {
        btn.classList.toggle('is-active', id === snap.selectedMapId);
      });
    }

    // Live Main Lobby Progress, Active 5-Hero Strip, Enemy Scout & Camp Chest Alert
    const st = snap.saveState.matchStats;
    const squadKey = snap.saveState.activeSquadIds.join(',');
    this.stageButtons.forEach((btn, lv) => {
      btn.classList.toggle('is-active', lv === st.currentStage);
    });

    const lobbyKey = `${st.currentStage}|${st.winsCount}|${squadKey}|${snap.saveState.wagon.equippedTurret}|${computeSquadCombatPower(snap.saveState)}`;
    if (snap.scene === 'TITLE' && lobbyKey !== this.lastLobbyRenderKey) {
      this.lastLobbyRenderKey = lobbyKey;
      const preview = computeWuXingDeckPreview(snap.saveState.activeSquadIds);
      const scout = getStageEnemyScout(st.currentStage);

      this.lobbyAvatarsRow.innerHTML = '';
      const appendLobbyHero = (id: 'kasim' | SupportCharacterId, name: string, el: ElementType) => {
        const elMeta = ELEMENT_META[el];
        const chip = document.createElement('div');
        chip.className = 'arena-lobby-hero-chip';
        chip.style.setProperty('--el-color', elMeta.colorHex);
        chip.innerHTML = `
          <img class="arena-title-avatar" src="./assets/characters/${id}.png" alt="${name}" />
          <span class="arena-lobby-hero-name">${elMeta.icon} ${name}</span>
        `;
        this.lobbyAvatarsRow.appendChild(chip);
      };
      appendLobbyHero('kasim', '카심', 'SUN');
      for (const mercId of snap.saveState.activeSquadIds) {
        const spec = SUPPORT_UNIT_SPECS[mercId];
        appendLobbyHero(mercId, spec.name, spec.element);
      }

      this.lobbyCpBadgeEl.textContent = `전투력 ${computeSquadCombatPower(snap.saveState)}`;
      const atkPct = Math.round((preview.atkBonusMult - 1) * 100);
      this.lobbyWuXingBadgeEl.textContent = `오행 ${preview.uniqueElementCount}/5 (ATK +${atkPct}%)`;

      this.lobbyPairsRow.innerHTML = '';
      for (const pair of ELEMENT_SYNERGY_PAIRS) {
        const pill = document.createElement('span');
        pill.className = preview.activePairs[pair.id] ? 'arena-lobby-pair-pill is-active' : 'arena-lobby-pair-pill';
        pill.style.setProperty('--pair-color', pair.colorHex);
        pill.textContent = `${ELEMENT_META[pair.a].icon}↔${ELEMENT_META[pair.b].icon}`;
        this.lobbyPairsRow.appendChild(pill);
      }

      const leaderMeta = ELEMENT_META[scout.leaderElement];
      const coreBadgesHtml = scout.coreElements
        .map((el) => {
          const m = ELEMENT_META[el];
          return `<span style="color:${m.colorHex}">${m.icon}${m.name}</span>`;
        })
        .join('·');
      const escortText = scout.squadElements
        .map((el, i) => `${ELEMENT_META[el].icon}${scout.escortNames[i] ?? ELEMENT_META[el].name}`)
        .join(' · ');
      const eqTurretEl = ELEMENT_META[TURRET_ELEMENT_MAP[snap.saveState.wagon.equippedTurret]];
      this.lobbyScoutEl.innerHTML = `
        <div class="arena-scout-header">
          <span class="arena-scout-title">🔭 Lv.${scout.stage} ${scout.leaderName} (${scout.difficultyMult.toFixed(2)}×)</span>
          <span class="arena-scout-leader" style="border-color:${leaderMeta.colorHex};color:${leaderMeta.colorHex}">${coreBadgesHtml}</span>
        </div>
        <div class="arena-scout-row">링크: <b>${scout.linkName}</b> · 호위: ${escortText}</div>
        <div class="arena-scout-gimmick">⚡ ${scout.gimmickDesc}</div>
        <div class="arena-scout-row">내 포탑: <b style="color:${eqTurretEl.colorHex}">${eqTurretEl.icon} ${TURRET_TABLE[turretTypeToId(snap.saveState.wagon.equippedTurret)].name}</b> · <span class="arena-scout-tip">${scout.hint}</span></div>
      `;
    }

    this.titleProgressEl.textContent =
      st.currentStage > FINAL_CAMPAIGN_STAGE
        ? `무한 아레나 Stage ${st.currentStage} · ${st.winsCount}승`
        : `Stage ${st.currentStage}/${FINAL_CAMPAIGN_STAGE} 도전 · ${st.winsCount}승`;
    this.mapButtons.get('ARENA_CANYON')?.classList.toggle('is-preview-tier', false);
    this.mapButtons.get('ARENA_TEMPLE')?.classList.toggle('is-preview-tier', false);

    const chests = snap.saveState.currencies.unopenedChests;
    const totalChests = chests.common + chests.rare + chests.legend + st.dailyFreeChestsRemaining;
    this.openCampBtn.classList.toggle('has-chest-alert', totalChests > 0);
    this.campSupplyBadgeEl.classList.toggle('hidden', totalChests <= 0);
    if (totalChests > 0) {
      this.campSupplyBadgeEl.textContent = `보급 ${totalChests}`;
    }

    // Non-blocking 2s Tactical Briefing & Top-Center Hook Banner
    const showBriefing = snap.scene === 'MATCH' && Boolean(snap.tacticalBriefingText);
    this.tacticalBriefingEl.classList.toggle('hidden', !showBriefing);
    if (showBriefing && snap.tacticalBriefingText) {
      this.tacticalBriefingEl.textContent = snap.tacticalBriefingText;
    }

    const showHook = snap.scene === 'MATCH' && Boolean(snap.hookBannerText);
    this.hookBannerEl.classList.toggle('hidden', !showHook);
    if (showHook && snap.hookBannerText) {
      this.hookBannerEl.textContent = snap.hookBannerText;
      this.hookBannerEl.classList.toggle('is-overcharge', snap.hookBannerVariant === 'OVERCHARGE');
      this.hookBannerEl.classList.toggle('is-boss', snap.hookBannerVariant === 'BOSS');
    }

    // Top-Center [태양 오행진] Combo Gauge
    const comboActive = snap.comboActiveRemainSec > 0;
    const comboPct = comboActive ? 100 : Math.max(0, Math.min(100, snap.comboGauge));
    this.comboGaugeWrapEl.classList.toggle('is-active', comboActive);
    this.comboGaugeFillEl.style.width = `${comboPct.toFixed(1)}%`;
    this.comboGaugeTextEl.textContent = comboActive
      ? `☀ 태양 오행진 발동! ${snap.comboActiveRemainSec.toFixed(1)}s`
      : `☀ 태양 오행진 ${Math.floor(comboPct)}%`;

    // Zone 1 HP & Timer
    const pRatio = snap.playerMaxHp > 0 ? Math.max(0, Math.min(1, snap.playerHp / snap.playerMaxHp)) : 0;
    const eRatio = snap.enemyMaxHp > 0 ? Math.max(0, Math.min(1, snap.enemyHp / snap.enemyMaxHp)) : 0;
    this.playerHpFill.style.width = `${(pRatio * 100).toFixed(1)}%`;
    this.playerHpText.textContent = `${Math.ceil(snap.playerHp)} / ${snap.playerMaxHp}`;
    this.enemyHpFill.style.width = `${(eRatio * 100).toFixed(1)}%`;
    this.enemyHpText.textContent = `${Math.ceil(snap.enemyHp)} / ${snap.enemyMaxHp}`;

    this.mapBadgeEl.textContent = `S${snap.currentStage} · ${snap.mapName}`;
    this.matchTimerEl.textContent = snap.suddenDeathActive
      ? `서든데스 ${formatTimer(snap.remainingMatchSec)}`
      : formatTimer(snap.remainingMatchSec);
    this.matchTimerEl.classList.toggle('is-sudden-death', snap.suddenDeathActive);
    this.titleFullscreenBtn.textContent = snap.fullscreenActive ? '⤢' : '⛶';
    this.titleFullscreenBtn.title = snap.fullscreenActive ? '창모드 전환 (V)' : '전체화면 전환 (V)';
    this.titleFullscreenBtn.classList.toggle('is-active', snap.fullscreenActive);

    // Zone 3 Status, Live Wu Xing Pentagon Wheel & Synergy Chips
    this.synergyFullBadgeEl.textContent = snap.fullSynergyActive
      ? '☀ 완전 상생 +15%ATK/+10%SPD'
      : '완전 상생 대기';
    this.synergyFullBadgeEl.classList.toggle('is-active', snap.fullSynergyActive);
    this.wuXingTierBadgeEl.textContent = `오행 ${snap.wuXingResonanceTier}/5`;
    this.wuXingTierBadgeEl.classList.toggle('is-full', snap.wuXingResonanceTier >= 5);
    this.wuXingWheel.sync({
      activePairs: snap.activeElementPairs,
      presentElements: snap.aliveElements,
      brokenElements: snap.brokenElements,
      viewMode: 'SYNERGY',
      comboActive: snap.comboActiveRemainSec > 0,
      enemyCoreElement: snap.enemyCoreElement,
      enemyCoreElements: snap.enemyCoreElements,
    });
    this.synergyStatusEl.textContent = `${snap.terrainLabel} · ${Math.round(snap.currentSpeedPx)} px/s`;
    this.synergyChipEls.forEach((chip, id) => {
      chip.classList.toggle('is-active', Boolean(snap.activeSynergyLinks[id]));
    });

    this.stanceButtons.forEach((btn, stance) => {
      btn.classList.toggle('is-active', stance === snap.tacticalStance);
    });
    this.turretQuickButtons.forEach((btn, turret) => {
      btn.classList.toggle('is-active', turret === snap.equippedTurret);
    });

    const turretId = turretTypeToId(snap.equippedTurret);
    const turretName = TURRET_TABLE[turretId].name;
    const turretEl = TURRET_ELEMENT_MAP[snap.equippedTurret];
    this.turretSubEl.textContent = `${ELEMENT_META[turretEl].icon} ${turretName}`;

    if (snap.comboActiveRemainSec > 0) {
      this.btnSynergyCombo.disabled = true;
      this.btnSynergyCombo.classList.add('is-active');
      this.comboBtnSubEl.textContent = `${snap.comboActiveRemainSec.toFixed(1)}s`;
    } else if (snap.comboGauge >= 100 && snap.wuXingResonanceTier >= 3) {
      this.btnSynergyCombo.disabled = false;
      this.btnSynergyCombo.classList.remove('is-active');
      this.comboBtnSubEl.textContent = '발동 100%';
    } else {
      this.btnSynergyCombo.disabled = true;
      this.btnSynergyCombo.classList.remove('is-active');
      this.comboBtnSubEl.textContent = `${Math.floor(snap.comboGauge)}%`;
    }

    if (snap.dashActive) {
      this.btnWagonDash.disabled = true;
      this.dashSubEl.textContent = '돌진 중';
    } else if (snap.dashCooldownSec > 0) {
      this.btnWagonDash.disabled = true;
      this.dashSubEl.textContent = `${snap.dashCooldownSec.toFixed(1)}s`;
    } else {
      this.btnWagonDash.disabled = false;
      this.dashSubEl.textContent = '준비';
    }

    if (snap.ultActive) {
      this.btnCaptainUlt.disabled = true;
      this.ultSubEl.textContent = '집중 포화';
    } else if (snap.ultGauge >= 100) {
      this.btnCaptainUlt.disabled = false;
      this.ultSubEl.textContent = '준비 100%';
    } else {
      this.btnCaptainUlt.disabled = true;
      this.ultSubEl.textContent = `충전 ${Math.floor(snap.ultGauge)}%`;
    }
  }

  public destroy(): void {
    this.victoryModal.destroy();
    this.miniGameModal.destroy();
    this.campModal.destroy();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
