import {
  ARENA_MAP_SPECS,
  getAutoArenaMapIdForStage,
  type ArenaMapId,
} from '@/data/arenaMapData';
import type { AudioSettingsState } from '@/data/audioManifest';
import { TURRET_TABLE } from '@/data/masterData';
import {
  ACT_TITLE_MAP,
  CHARACTER_ELEMENT_MAP,
  ELEMENT_META,
  ELEMENT_SYNERGY_PAIRS,
  FINAL_CAMPAIGN_STAGE,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  TURRET_ELEMENT_MAP,
  getGateMilestonePreview,
  getStageEnemyScout,
  getStageScenarioSpec,
  type CharacterId,
  type ElementPairId,
  type ElementType,
  type SupportCharacterId,
  type SynergyLinkId,
} from '@/data/rosterSynergyData';
import {
  turretTypeToId,
  type ArenaSaveStateV3,
  type WagonTurretType,
} from '@/data/saveStore';
import type { MiniGameRuntimeState } from '@/systems/MiniGameManager';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';
import { computeSquadCombatPower } from '@/systems/UpgradeEconomy';
import type { WagonTacticalStance } from '@/systems/WagonController';
import { CampUpgradeModal, type CampTabId, type CampUpgradeCallbacks } from './CampUpgradeModal';
import { GameManualModal } from './GameManualModal';
import { MiniGameModal, type MiniGameModalCallbacks } from './MiniGameModal';
import { PauseAudioControls } from './PauseAudioControls';
import { VictoryRewardModal, type VictoryRewardState } from './VictoryRewardModal';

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
  skillFlashActive?: boolean;
}

export interface EnemyEscortHudState {
  id: string;
  name: string;
  element: ElementType;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnRemainSec: number;
  isCoreLinkUnit: boolean;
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
  ultActiveSec: number;
  ultDurationSec: number;
  objectiveLabel: string;
  hookBannerText: string | null;
  hookBannerVariant: 'OVERCHARGE' | 'BOSS' | null;
  tacticalBriefingText: string | null;
  tacticalStance: WagonTacticalStance;
  controlMode: 'AUTO' | 'MANUAL';
  controlToggleRemainSec: number;
  primedCadenceLabel?: string | null;
  hijackRemainSec?: number;
  comboGauge: number;
  comboActiveRemainSec: number;
  soloResonanceActive: Readonly<Record<CharacterId, boolean>>;
  enemyCoreElement: ElementType;
  enemyCoreElements: readonly ElementType[];
  enemyLinkName: string;
  enemyLinkActive: boolean;
  enemyLinkBroken: boolean;
  fullscreenActive: boolean;
  showMinimap: boolean;
  allies: readonly AllyHudCardState[];
  enemies: readonly EnemyEscortHudState[];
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
  onOpenUpgrade?: () => void;
  onLaunchMiniGame: () => void;
  onAmplifyViaAd: () => void;
  onSelectMap: (mapId: ArenaMapId | 'AUTO') => void;
  onSelectStage: (stage: number) => void;
  onMarkPrologueSeen?: () => void;
  onCycleTurret: () => void;
  onEquipTurret: (turret: WagonTurretType) => void;
  onSetStance: (stance: WagonTacticalStance) => void;
  onToggleControlMode: () => void;
  onActivateFormationCombo: () => void;
  onWagonDash: () => void;
  onCaptainUltimate: () => void;
  onPauseToggle: () => void;
  onToggleMinimap: () => void;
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

interface PrologueCutSpec {
  readonly image: string;
  readonly actBadge: string;
  readonly title: string;
  readonly desc: string;
}

const PROLOGUE_CUTS: readonly PrologueCutSpec[] = [
  {
    image: './assets/storyboard/cut1_legend.png',
    actBadge: '1막 · 황금 신전의 지도',
    title: '전설의 사막 원정대 출항',
    desc: '태양의 유산이 잠든 신전을 향해, 대장 카심과 호위대가 거대 마차 샌드워커를 깨웁니다.',
  },
  {
    image: './assets/storyboard/cut2_ambush.png',
    actBadge: '2막 · 아포피스의 기습',
    title: '흩어진 동료와 부서진 포탑',
    desc: '모래폭풍 속 기습으로 마차 포탑과 야영지가 반파되고, 고대 태엽과 동료들이 사막에 흩어졌습니다.',
  },
  {
    image: './assets/storyboard/cut3_departure.png',
    actBadge: '3막 · 10관문 돌파와 구출',
    title: '동료를 구하고 마차를 복구하라!',
    desc: '생존 대원 4명과 작살포로 출발하세요. 관문을 돌파할 때마다 동료가 합류하고 보급소·포탑이 복구됩니다.',
  },
];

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
  private readonly playerLeaderBadgeEl: HTMLElement;
  private readonly enemyHpFill: HTMLElement;
  private readonly enemyHpText: HTMLElement;
  private readonly enemyCoreBadgeEl: HTMLElement;
  private readonly mapBadgeEl: HTMLElement;
  private readonly matchTimerEl: HTMLElement;
  private readonly wuXingMiniBadgeEl: HTMLButtonElement;
  private readonly btnPause: HTMLButtonElement;

  private readonly titleOverlay: HTMLElement;
  private readonly titleProgressEl: HTMLElement;
  private readonly lobbyGoldEl: HTMLElement;
  private readonly lobbyGearsEl: HTMLElement;
  private readonly lobbyCpBadgeEl: HTMLElement;
  private readonly lobbyWuXingBadgeEl: HTMLElement;
  private readonly lobbyAvatarsRow: HTMLElement;
  private readonly lobbyScoutEl: HTMLElement;
  private readonly startMatchBtn: HTMLButtonElement;
  private readonly openCampBtn: HTMLButtonElement;
  private readonly campSupplyBadgeEl: HTMLElement;
  private readonly titleFullscreenBtn: HTMLButtonElement;
  private lastLobbyRenderKey = '';
  private readonly stageButtons = new Map<number, HTMLButtonElement>();
  private readonly stagePrevBtn: HTMLButtonElement;
  private readonly stageNextBtn: HTMLButtonElement;
  private currentLobbyStage = 1;
  private readonly prologueOverlay: HTMLElement;
  private readonly prologueImgEl: HTMLImageElement;
  private readonly prologueActEl: HTMLElement;
  private readonly prologueTitleEl: HTMLElement;
  private readonly prologueDescEl: HTMLElement;
  private readonly prologueDots: HTMLButtonElement[] = [];
  private readonly prologueNextBtn: HTMLButtonElement;
  private readonly prologueFinishBtn: HTMLButtonElement;
  private prologueOpen = false;
  private prologueStep = 0;
  private prologueAutoChecked = false;
  private readonly actionCoachEl: HTMLElement;
  private readonly hookBannerEl: HTMLElement;
  private readonly tacticalBriefingEl: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly pauseAudioControls: PauseAudioControls;
  private readonly btnToggleMinimap: HTMLButtonElement;

  private readonly allyStatusBar: HTMLElement;
  private readonly allySlotCards: Array<{
    card: HTMLElement;
    avatarImg: HTMLImageElement;
    elBadge: HTMLElement;
    hpFill: HTMLElement;
    lastCharId: SupportCharacterId;
  }> = [];

  private readonly enemyStatusBar: HTMLElement;
  private readonly enemySlotCards: Array<{
    card: HTMLElement;
    avatarImg: HTMLImageElement;
    elBadge: HTMLElement;
    hpFill: HTMLElement;
    lastElement: ElementType | null;
  }> = [];
  private lastEnemyLinkBroken = false;

  private readonly victoryModal: VictoryRewardModal;
  private readonly miniGameModal: MiniGameModal;
  private readonly campModal: CampUpgradeModal;
  private readonly manualModal: GameManualModal;
  private lastSaveState: ArenaSaveStateV3 | null = null;

  private readonly stanceButtons = new Map<WagonTacticalStance, HTMLButtonElement>();
  private readonly controlModeToggleBtn: HTMLButtonElement;
  private readonly turretBtnEl: HTMLButtonElement;
  private readonly turretSubEl: HTMLElement;
  private readonly btnSynergyCombo: HTMLButtonElement;
  private readonly comboBtnSubEl: HTMLElement;
  private readonly comboRingProgressEl: SVGCircleElement;
  private readonly btnCaptainUlt: HTMLButtonElement;
  private readonly ultSubEl: HTMLElement;
  private readonly ultRingProgressEl: SVGCircleElement;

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

    // Player Wagon HP (West / Cobalt Blue + Integrated Kasim Leader Badge)
    const pHpGroup = document.createElement('div');
    pHpGroup.className = 'arena-hp-group arena-hp-player';
    pHpGroup.dataset.testid = 'hud-player-hp-bar';
    const playerLeaderBadge = document.createElement('div');
    playerLeaderBadge.className = 'hud-leader-badge is-player';
    playerLeaderBadge.dataset.testid = 'hud-player-leader-badge';
    playerLeaderBadge.title = '대장 카심 (☀ 태양)';
    playerLeaderBadge.innerHTML = `<img src="./assets/characters/kasim.png" alt="카심" /><span>☀</span>`;
    const pTrack = document.createElement('div');
    pTrack.className = 'arena-hp-track';
    const pFill = document.createElement('div');
    pFill.className = 'arena-hp-fill arena-hp-fill-player';
    const pText = document.createElement('span');
    pText.className = 'arena-hp-text';
    pTrack.appendChild(pFill);
    pHpGroup.append(playerLeaderBadge, pTrack, pText);

    // Center Timer, Map Badge & 1-Pill Wu Xing Summary
    const centerGroup = document.createElement('div');
    centerGroup.className = 'arena-center-hud';
    const mapBadge = document.createElement('span');
    mapBadge.className = 'hud-biome-badge';
    mapBadge.dataset.testid = 'hud-map-badge';
    const timerEl = document.createElement('span');
    timerEl.className = 'arena-match-timer';
    timerEl.dataset.testid = 'hud-match-timer';
    const wuXingMiniBadge = document.createElement('button');
    wuXingMiniBadge.type = 'button';
    wuXingMiniBadge.className = 'hud-wuxing-mini-badge';
    wuXingMiniBadge.dataset.testid = 'hud-wuxing-mini-badge';
    wuXingMiniBadge.title = '원소 협동 요약 (클릭 시 일시정지에서 상세 확인)';
    wuXingMiniBadge.textContent = '☀5/5';
    const onMiniBadgeClick = () => this.callbacks.onPauseToggle();
    wuXingMiniBadge.addEventListener('click', onMiniBadgeClick);
    this.cleanups.push(() => wuXingMiniBadge.removeEventListener('click', onMiniBadgeClick));
    centerGroup.append(mapBadge, timerEl, wuXingMiniBadge);

    // Enemy Wagon HP (East / Crimson Red + Integrated Enemy Core Badge) + Utility buttons
    const rightGroup = document.createElement('div');
    rightGroup.className = 'arena-hud-right';
    const eHpGroup = document.createElement('div');
    eHpGroup.className = 'arena-hp-group arena-hp-enemy';
    eHpGroup.dataset.testid = 'hud-enemy-hp-bar';
    const enemyCoreBadge = document.createElement('div');
    enemyCoreBadge.className = 'hud-leader-badge is-enemy';
    enemyCoreBadge.dataset.testid = 'hud-enemy-core-badge';
    enemyCoreBadge.innerHTML = `<span>⛰</span>`;
    const eTrack = document.createElement('div');
    eTrack.className = 'arena-hp-track';
    const eFill = document.createElement('div');
    eFill.className = 'arena-hp-fill arena-hp-fill-enemy';
    const eText = document.createElement('span');
    eText.className = 'arena-hp-text';
    eTrack.appendChild(eFill);
    eHpGroup.append(eText, eTrack, enemyCoreBadge);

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

    // Top-Left 4-Ally Escort Portrait Bar (Symmetric 4:4 with Enemy Escort Bar; Kasim integrated on top HP bar)
    const allyBar = document.createElement('div');
    allyBar.className = 'arena-ally-bar hidden';
    allyBar.dataset.testid = 'ally-status-bar';

    const makePortraitSlot = (
      testId: string,
      imgSrc: string,
      name: string,
      el: ElementType
    ) => {
      const card = document.createElement('div');
      card.className = 'arena-ally-card';
      card.dataset.testid = testId;
      card.title = name;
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

      const track = document.createElement('div');
      track.className = 'arena-ally-hp-track';
      const fill = document.createElement('div');
      fill.className = 'arena-ally-hp-fill';
      track.appendChild(fill);
      card.append(ring, track);
      allyBar.appendChild(card);
      return { card, avatarImg, elBadge, hpFill: fill };
    };

    for (const id of SUPPORT_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[id];
      const slot = makePortraitSlot(
        `ally-card-${id}`,
        `./assets/characters/${id}.png`,
        spec.name,
        spec.element
      );
      this.allySlotCards.push({ ...slot, lastCharId: id });
    }
    layer2.appendChild(allyBar);

    // Top-Right Symmetric 4-Enemy Escort Circular Portrait Mini-Bar
    const enemyBar = document.createElement('div');
    enemyBar.className = 'arena-enemy-bar hidden';
    enemyBar.dataset.testid = 'enemy-status-bar';
    for (let i = 0; i < 4; i++) {
      const card = document.createElement('div');
      card.className = 'arena-ally-card is-enemy-card';
      card.dataset.testid = `enemy-card-${i}`;
      const ring = document.createElement('div');
      ring.className = 'arena-ally-portrait-ring';
      const avatarImg = document.createElement('img');
      avatarImg.className = 'arena-ally-portrait-img';
      avatarImg.src = './assets/units/sand_raider_sw.png';
      avatarImg.alt = `적 호위 ${i + 1}`;
      const elBadge = document.createElement('span');
      elBadge.className = 'arena-ally-el-badge';
      elBadge.textContent = '⚔';
      ring.append(avatarImg, elBadge);

      const track = document.createElement('div');
      track.className = 'arena-ally-hp-track';
      const fill = document.createElement('div');
      fill.className = 'arena-ally-hp-fill is-enemy-fill';
      track.appendChild(fill);
      card.append(ring, track);
      enemyBar.appendChild(card);
      this.enemySlotCards.push({ card, avatarImg, elBadge, hpFill: fill, lastElement: null });
    }
    this.enemyStatusBar = enemyBar;
    layer2.appendChild(enemyBar);

    // Floating Virtual Joystick (hidden until user touches & drags left empty canvas area, or pinned in MANUAL mode)
    const joyBase = document.createElement('div');
    joyBase.className = 'arena-floating-joystick';
    joyBase.dataset.testid = 'virtual-joystick-base';
    const joyKnob = document.createElement('div');
    joyKnob.className = 'arena-joystick-knob';
    joyKnob.dataset.testid = 'virtual-joystick-knob';
    joyBase.appendChild(joyKnob);
    layer2.appendChild(joyBase);

    // Non-Blocking Top-Center Opening Overcharge / Boss Entrance Banner
    const hookBanner = document.createElement('div');
    hookBanner.className = 'hud-hook-banner hidden';
    hookBanner.dataset.testid = 'hud-hook-banner';
    this.hookBannerEl = hookBanner;
    layer2.appendChild(hookBanner);

    // Non-Blocking 2-Second Opening Tactical Briefing Banner
    const briefingEl = document.createElement('div');
    briefingEl.className = 'hud-tactical-briefing hidden';
    briefingEl.dataset.testid = 'hud-tactical-briefing';
    this.tacticalBriefingEl = briefingEl;
    layer2.appendChild(briefingEl);

    // Gate 1 First-Battle 3-Point Non-Blocking Action Coach Banner
    const actionCoachEl = document.createElement('div');
    actionCoachEl.className = 'hud-action-coach hidden';
    actionCoachEl.dataset.testid = 'hud-action-coach';
    this.actionCoachEl = actionCoachEl;
    layer2.appendChild(actionCoachEl);

    // Full-Viewport v6.0 10-Gate Desert Expedition Trail Main Lobby
    const titleOverlay = document.createElement('div');
    titleOverlay.className = 'arena-overlay arena-title-overlay v6-lobby-overlay';
    titleOverlay.dataset.testid = 'title-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'arena-lobby-card v6-lobby-card';

    // Top Header Bar: Title + Gate/Chapter Badge + 2 Currencies + Story/Help/Fullscreen
    const lobbyHeader = document.createElement('div');
    lobbyHeader.className = 'v6-lobby-header';

    const lobbyTitleWrap = document.createElement('div');
    lobbyTitleWrap.className = 'v6-lobby-title-wrap';
    const lobbyHeading = document.createElement('h1');
    lobbyHeading.className = 'arena-title-heading v6-lobby-heading';
    lobbyHeading.textContent = '사막 캐러밴 호위대';
    const progressEl = document.createElement('span');
    progressEl.className = 'arena-title-progress v6-progress-badge';
    progressEl.dataset.testid = 'title-progress-badge';
    progressEl.textContent = '제1관문 / 10관문 · 1부 각성의 사막';
    this.titleProgressEl = progressEl;
    lobbyTitleWrap.append(lobbyHeading, progressEl);

    const lobbyHeaderRight = document.createElement('div');
    lobbyHeaderRight.className = 'v6-lobby-header-right';

    const curBar = document.createElement('div');
    curBar.className = 'v6-currency-strip';
    const goldPill = document.createElement('span');
    goldPill.className = 'v6-currency-pill is-gold';
    goldPill.dataset.testid = 'lobby-currency-gold';
    goldPill.textContent = '🪙 300';
    this.lobbyGoldEl = goldPill;
    const gearsPill = document.createElement('span');
    gearsPill.className = 'v6-currency-pill is-gears';
    gearsPill.dataset.testid = 'lobby-currency-gears';
    gearsPill.textContent = '⚙ 5';
    this.lobbyGearsEl = gearsPill;
    curBar.append(goldPill, gearsPill);

    const titleCornerActions = document.createElement('div');
    titleCornerActions.className = 'arena-lobby-corner-actions';

    const openPrologueBtn = document.createElement('button');
    openPrologueBtn.type = 'button';
    openPrologueBtn.className = 'arena-help-corner-btn v6-story-btn';
    openPrologueBtn.dataset.testid = 'btn-open-prologue';
    openPrologueBtn.textContent = '🎬 이야기';
    const onOpenPrologue = () => {
      this.prologueStep = 0;
      this.setPrologueVisible(true);
    };
    openPrologueBtn.addEventListener('click', onOpenPrologue);
    this.cleanups.push(() => openPrologueBtn.removeEventListener('click', onOpenPrologue));

    const openManualLobbyBtn = document.createElement('button');
    openManualLobbyBtn.type = 'button';
    openManualLobbyBtn.className = 'arena-help-corner-btn';
    openManualLobbyBtn.dataset.testid = 'btn-open-manual';
    openManualLobbyBtn.textContent = '? 도움말';
    const onOpenManualLobby = () => this.manualModal.setVisible(true, this.lastSaveState ?? undefined);
    openManualLobbyBtn.addEventListener('click', onOpenManualLobby);
    this.cleanups.push(() => openManualLobbyBtn.removeEventListener('click', onOpenManualLobby));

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
    titleCornerActions.append(openPrologueBtn, openManualLobbyBtn, titleFsBtn);
    lobbyHeaderRight.append(curBar, titleCornerActions);
    lobbyHeader.append(lobbyTitleWrap, lobbyHeaderRight);

    // Middle Row: Visual 10-Gate Desert Expedition Trail Map
    const trailWrap = document.createElement('section');
    trailWrap.className = 'v6-trail-wrap';
    trailWrap.dataset.testid = 'lobby-stage-selector';

    const stagePrevBtn = document.createElement('button');
    stagePrevBtn.type = 'button';
    stagePrevBtn.className = 'v6-trail-arrow';
    stagePrevBtn.dataset.testid = 'btn-stage-prev';
    stagePrevBtn.textContent = '◀';
    stagePrevBtn.title = '이전 관문';
    this.stagePrevBtn = stagePrevBtn;

    const trailTrack = document.createElement('div');
    trailTrack.className = 'v6-trail-track';
    trailTrack.dataset.testid = 'lobby-expedition-trail';

    for (let lv = 1; lv <= FINAL_CAMPAIGN_STAGE; lv++) {
      const ms = getGateMilestonePreview(lv);
      const spec = getStageScenarioSpec(lv);
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = lv === FINAL_CAMPAIGN_STAGE ? 'v6-gate-node is-boss-stage' : 'v6-gate-node';
      sBtn.dataset.testid = `btn-stage-${lv}`;
      sBtn.title = `제${lv}관문 · ${spec.wagonName}${ms ? ` (${ms.shortBadge})` : ''}`;
      const badgeHtml = ms
        ? `<span class="v6-gate-reward-tag">${ms.shortBadge}</span>`
        : lv === FINAL_CAMPAIGN_STAGE
          ? `<span class="v6-gate-reward-tag is-boss">최종 보스</span>`
          : '';
      sBtn.innerHTML = `<span class="v6-gate-num">${lv === FINAL_CAMPAIGN_STAGE ? '☠10' : lv}</span>${badgeHtml}`;
      const onStageClick = () => {
        this.callbacks.onSelectStage(lv);
      };
      sBtn.addEventListener('click', onStageClick);
      this.cleanups.push(() => sBtn.removeEventListener('click', onStageClick));
      this.stageButtons.set(lv, sBtn);
      trailTrack.appendChild(sBtn);
    }

    const stageNextBtn = document.createElement('button');
    stageNextBtn.type = 'button';
    stageNextBtn.className = 'v6-trail-arrow';
    stageNextBtn.dataset.testid = 'btn-stage-next';
    stageNextBtn.textContent = '▶';
    stageNextBtn.title = '다음 관문';
    this.stageNextBtn = stageNextBtn;

    const onPrevStage = () => {
      const next = Math.max(1, this.currentLobbyStage - 1);
      this.callbacks.onSelectStage(next);
    };
    const onNextStage = () => {
      const next = Math.min(FINAL_CAMPAIGN_STAGE, this.currentLobbyStage + 1);
      this.callbacks.onSelectStage(next);
    };
    stagePrevBtn.addEventListener('click', onPrevStage);
    stageNextBtn.addEventListener('click', onNextStage);
    this.cleanups.push(() => {
      stagePrevBtn.removeEventListener('click', onPrevStage);
      stageNextBtn.removeEventListener('click', onNextStage);
    });
    trailWrap.append(stagePrevBtn, trailTrack, stageNextBtn);

    // Bottom 2-Column Adventure Cards
    const lobbyBody = document.createElement('div');
    lobbyBody.className = 'v6-lobby-body';

    // Left Card: My Sandwalker Caravan & Camp Entry
    const lobbyLeft = document.createElement('div');
    lobbyLeft.className = 'v6-lobby-card-left';

    const heroStrip = document.createElement('div');
    heroStrip.className = 'arena-title-hero-strip v6-hero-strip';
    heroStrip.dataset.testid = 'lobby-hero-strip';

    const stripHeader = document.createElement('div');
    stripHeader.className = 'arena-lobby-strip-header';
    stripHeader.innerHTML = `<span class="arena-lobby-strip-title">내 샌드워커 호위대</span>`;

    const cpBadgeEl = document.createElement('span');
    cpBadgeEl.className = 'arena-lobby-pill';
    cpBadgeEl.dataset.testid = 'lobby-cp-badge';
    this.lobbyCpBadgeEl = cpBadgeEl;

    const wxBadgeEl = document.createElement('span');
    wxBadgeEl.className = 'arena-lobby-pill is-wuxing';
    wxBadgeEl.dataset.testid = 'lobby-wuxing-badge';
    this.lobbyWuXingBadgeEl = wxBadgeEl;

    const stripMeta = document.createElement('div');
    stripMeta.className = 'v6-strip-meta';
    stripMeta.append(cpBadgeEl, wxBadgeEl);
    stripHeader.appendChild(stripMeta);

    const avatarsRow = document.createElement('div');
    avatarsRow.className = 'arena-title-avatars v6-avatars-row';
    this.lobbyAvatarsRow = avatarsRow;

    const openCampBtn = document.createElement('button');
    openCampBtn.type = 'button';
    openCampBtn.className = 'arena-secondary-btn arena-open-camp-btn v6-camp-btn';
    openCampBtn.dataset.testid = 'btn-open-camp';
    const openCampLabel = document.createElement('span');
    openCampLabel.className = 'arena-open-camp-label';
    openCampLabel.textContent = '⛺ 야영지 정비';
    const campSupplyBadge = document.createElement('span');
    campSupplyBadge.className = 'arena-supply-badge hidden';
    campSupplyBadge.dataset.testid = 'camp-supply-badge';
    this.campSupplyBadgeEl = campSupplyBadge;
    openCampBtn.append(openCampLabel, campSupplyBadge);
    this.openCampBtn = openCampBtn;
    const onOpenCampClick = () => this.callbacks.onOpenCamp();
    openCampBtn.addEventListener('click', onOpenCampClick);
    this.cleanups.push(() => openCampBtn.removeEventListener('click', onOpenCampClick));

    heroStrip.append(stripHeader, avatarsRow, openCampBtn);
    lobbyLeft.appendChild(heroStrip);

    // Right Card: Selected Gate Enemy Wagon, Auto Terrain & Milestone + Depart Button
    const lobbyRight = document.createElement('div');
    lobbyRight.className = 'v6-lobby-card-right';

    const scoutCard = document.createElement('div');
    scoutCard.className = 'arena-lobby-scout v6-scout-card';
    scoutCard.dataset.testid = 'lobby-enemy-scout';
    this.lobbyScoutEl = scoutCard;

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'arena-primary-btn arena-start-match-btn v6-depart-btn';
    startBtn.dataset.testid = 'btn-start-match';
    startBtn.textContent = '⚔ 제1관문 출격';
    this.startMatchBtn = startBtn;
    const onStartClick = () => this.callbacks.onStartMatch();
    startBtn.addEventListener('click', onStartClick);
    this.cleanups.push(() => startBtn.removeEventListener('click', onStartClick));

    lobbyRight.append(scoutCard, startBtn);
    lobbyBody.append(lobbyLeft, lobbyRight);
    titleCard.append(lobbyHeader, trailWrap, lobbyBody);
    titleOverlay.append(titleCard);
    layer2.appendChild(titleOverlay);

    // 3-Cut Expedition Story Prologue Modal (reuses existing core storyboard PNGs)
    const prologueOverlay = document.createElement('div');
    prologueOverlay.className = 'v6-prologue-overlay hidden';
    prologueOverlay.dataset.testid = 'prologue-overlay';
    prologueOverlay.setAttribute('role', 'dialog');
    prologueOverlay.setAttribute('aria-modal', 'true');
    prologueOverlay.setAttribute('aria-label', '원정 프롤로그');

    const prologueCard = document.createElement('div');
    prologueCard.className = 'v6-prologue-card';

    const prologueMedia = document.createElement('div');
    prologueMedia.className = 'v6-prologue-media';
    const prologueImg = document.createElement('img');
    prologueImg.className = 'v6-prologue-img';
    prologueImg.alt = '원정 이야기';
    const prologueAct = document.createElement('span');
    prologueAct.className = 'v6-prologue-act-badge';
    prologueMedia.append(prologueImg, prologueAct);

    const prologueContent = document.createElement('div');
    prologueContent.className = 'v6-prologue-content';
    const prologueTitle = document.createElement('h2');
    prologueTitle.className = 'v6-prologue-title';
    const prologueDesc = document.createElement('p');
    prologueDesc.className = 'v6-prologue-desc';

    const prologueFooter = document.createElement('div');
    prologueFooter.className = 'v6-prologue-footer';

    const prologueDotsWrap = document.createElement('div');
    prologueDotsWrap.className = 'v6-prologue-dots';
    for (let i = 0; i < PROLOGUE_CUTS.length; i++) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'v6-prologue-dot';
      dot.dataset.testid = `prologue-dot-${i}`;
      dot.setAttribute('aria-label', `${i + 1}막 보기`);
      const onDot = () => {
        this.prologueStep = i;
        this.renderPrologueCut();
      };
      dot.addEventListener('click', onDot);
      this.cleanups.push(() => dot.removeEventListener('click', onDot));
      this.prologueDots.push(dot);
      prologueDotsWrap.appendChild(dot);
    }

    const prologueBtns = document.createElement('div');
    prologueBtns.className = 'v6-prologue-btns';
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'v6-btn-ghost';
    skipBtn.dataset.testid = 'btn-prologue-skip';
    skipBtn.textContent = '건너뛰기 ✕';
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'v6-btn-primary';
    nextBtn.dataset.testid = 'btn-prologue-next';
    nextBtn.textContent = '다음 →';
    const finishBtn = document.createElement('button');
    finishBtn.type = 'button';
    finishBtn.className = 'v6-btn-primary is-start hidden';
    finishBtn.dataset.testid = 'btn-prologue-finish';
    finishBtn.textContent = '원정 출발! ⚔';

    const closePrologue = () => {
      this.setPrologueVisible(false);
      this.callbacks.onMarkPrologueSeen?.();
    };
    const onPrologueNext = () => {
      if (this.prologueStep < PROLOGUE_CUTS.length - 1) {
        this.prologueStep += 1;
        this.renderPrologueCut();
      } else {
        closePrologue();
      }
    };
    skipBtn.addEventListener('click', closePrologue);
    nextBtn.addEventListener('click', onPrologueNext);
    finishBtn.addEventListener('click', closePrologue);
    this.cleanups.push(() => {
      skipBtn.removeEventListener('click', closePrologue);
      nextBtn.removeEventListener('click', onPrologueNext);
      finishBtn.removeEventListener('click', closePrologue);
    });

    prologueBtns.append(skipBtn, nextBtn, finishBtn);
    prologueFooter.append(prologueDotsWrap, prologueBtns);
    prologueContent.append(prologueTitle, prologueDesc, prologueFooter);
    prologueCard.append(prologueMedia, prologueContent);
    prologueOverlay.appendChild(prologueCard);
    layer2.appendChild(prologueOverlay);

    this.prologueOverlay = prologueOverlay;
    this.prologueImgEl = prologueImg;
    this.prologueActEl = prologueAct;
    this.prologueTitleEl = prologueTitle;
    this.prologueDescEl = prologueDesc;
    this.prologueNextBtn = nextBtn;
    this.prologueFinishBtn = finishBtn;
    this.renderPrologueCut();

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

    const minimapToggleBtn = document.createElement('button');
    minimapToggleBtn.type = 'button';
    minimapToggleBtn.className = 'arena-secondary-btn pause-minimap-btn';
    minimapToggleBtn.dataset.testid = 'btn-toggle-minimap';
    minimapToggleBtn.textContent = '미니맵: OFF';
    const onMinimapToggle = () => this.callbacks.onToggleMinimap();
    minimapToggleBtn.addEventListener('click', onMinimapToggle);
    this.cleanups.push(() => minimapToggleBtn.removeEventListener('click', onMinimapToggle));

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

    const pauseManualBtn = document.createElement('button');
    pauseManualBtn.type = 'button';
    pauseManualBtn.className = 'arena-secondary-btn';
    pauseManualBtn.dataset.testid = 'btn-pause-manual';
    pauseManualBtn.textContent = '? 게임 설명서';
    const onPauseManualClick = () => this.manualModal.setVisible(true, this.lastSaveState ?? undefined);
    pauseManualBtn.addEventListener('click', onPauseManualClick);
    this.cleanups.push(() => pauseManualBtn.removeEventListener('click', onPauseManualClick));

    pauseActions.append(minimapToggleBtn, pauseManualBtn, resumeBtn, quitBtn);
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
    this.manualModal = new GameManualModal(layer2);

    // ------------------------------------------------------------------
    // Minimal Single-Row Bottom Commander Dock (Left: Stances | Right: 3 Action Buttons)
    // ------------------------------------------------------------------
    const layer3 = document.createElement('footer');
    layer3.className = 'layer-3-controls arena-controls hidden';
    layer3.dataset.testid = 'layer-3-controls';
    this.layer3El = layer3;

    const stanceBar = document.createElement('div');
    stanceBar.className = 'arena-stance-group';
    stanceBar.dataset.testid = 'hud-stance-group';
    const STANCE_OPTIONS: ReadonlyArray<{
      stance: WagonTacticalStance;
      label: string;
      desc: string;
    }> = [
      { stance: 'CHARGE', label: '⚔ 돌격', desc: '동진 공세 · 돌진 대시 & 전열 압박' },
      { stance: 'ESCORT', label: '🛡 호위', desc: '중앙 교전 · 마차 반경 110px 집결' },
      { stance: 'SPREAD', label: '🌀 산개', desc: '측면 분산 · 포격 회피 카이팅' },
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

    const controlModeBtn = document.createElement('button');
    controlModeBtn.type = 'button';
    controlModeBtn.className = 'arena-control-mode-toggle';
    controlModeBtn.dataset.testid = 'btn-control-mode-toggle';
    controlModeBtn.textContent = '🕹 수동 중';
    controlModeBtn.title = '터치 시 자동 항행으로 복귀';
    const onControlModeClick = () => this.callbacks.onToggleControlMode();
    const stopHudPointer = (e: PointerEvent) => e.stopPropagation();
    controlModeBtn.addEventListener('click', onControlModeClick);
    layer1.addEventListener('pointerdown', stopHudPointer);
    layer3.addEventListener('pointerdown', stopHudPointer);
    this.cleanups.push(() => {
      controlModeBtn.removeEventListener('click', onControlModeClick);
      layer1.removeEventListener('pointerdown', stopHudPointer);
      layer3.removeEventListener('pointerdown', stopHudPointer);
    });
    stanceBar.appendChild(controlModeBtn);
    this.controlModeToggleBtn = controlModeBtn;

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

    const turretCtl = makeActionBtn('btn-turret-cycle', '포탑', 'Q', 'arena-btn-turret');
    const ultCtl = makeActionBtn('btn-captain-ult', '일점사', 'E', 'arena-btn-ult');
    const comboCtl = makeActionBtn('btn-synergy-combo', '총공격', 'R', 'arena-btn-combo');

    const buildSvgRing = (progressClass: string): { svg: SVGSVGElement; progress: SVGCircleElement } => {
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', '0 0 56 56');
      svg.setAttribute('class', 'combo-ring-svg');
      const track = document.createElementNS(svgNs, 'circle');
      track.setAttribute('cx', '28');
      track.setAttribute('cy', '28');
      track.setAttribute('r', '25');
      track.setAttribute('class', 'combo-ring-track');
      const progress = document.createElementNS(svgNs, 'circle');
      progress.setAttribute('cx', '28');
      progress.setAttribute('cy', '28');
      progress.setAttribute('r', '25');
      progress.setAttribute('class', progressClass);
      svg.append(track, progress);
      return { svg, progress };
    };

    const ultRing = buildSvgRing('combo-ring-progress is-ult');
    ultCtl.btn.prepend(ultRing.svg);
    const comboRing = buildSvgRing('combo-ring-progress');
    comboCtl.btn.prepend(comboRing.svg);
    const ringProgress = comboRing.progress;
    const ultRingProgress = ultRing.progress;

    const onTurretClick = () => this.callbacks.onCycleTurret();
    const onUltClick = () => this.callbacks.onCaptainUltimate();
    const onComboClick = () => this.callbacks.onActivateFormationCombo();
    const onPauseClick = () => this.callbacks.onPauseToggle();

    turretCtl.btn.addEventListener('click', onTurretClick);
    ultCtl.btn.addEventListener('click', onUltClick);
    comboCtl.btn.addEventListener('click', onComboClick);
    btnPause.addEventListener('click', onPauseClick);

    this.cleanups.push(() => {
      turretCtl.btn.removeEventListener('click', onTurretClick);
      ultCtl.btn.removeEventListener('click', onUltClick);
      comboCtl.btn.removeEventListener('click', onComboClick);
      btnPause.removeEventListener('click', onPauseClick);
    });

    actionDeck.append(turretCtl.btn, ultCtl.btn, comboCtl.btn);
    layer3.append(stanceBar, actionDeck);

    shell.append(layer2, layer1, layer3);
    this.root.appendChild(shell);

    this.canvas = canvas;
    this.joystickBase = joyBase;
    this.joystickKnob = joyKnob;

    this.playerHpFill = pFill;
    this.playerHpText = pText;
    this.playerLeaderBadgeEl = playerLeaderBadge;
    this.enemyHpFill = eFill;
    this.enemyHpText = eText;
    this.enemyCoreBadgeEl = enemyCoreBadge;
    this.mapBadgeEl = mapBadge;
    this.matchTimerEl = timerEl;
    this.wuXingMiniBadgeEl = wuXingMiniBadge;
    this.btnPause = btnPause;

    this.titleOverlay = titleOverlay;
    this.pauseOverlay = pauseOverlay;
    this.btnToggleMinimap = minimapToggleBtn;
    this.allyStatusBar = allyBar;

    this.turretBtnEl = turretCtl.btn;
    this.turretSubEl = turretCtl.sub;
    this.btnSynergyCombo = comboCtl.btn;
    this.comboBtnSubEl = comboCtl.sub;
    this.comboRingProgressEl = ringProgress;
    this.btnCaptainUlt = ultCtl.btn;
    this.ultSubEl = ultCtl.sub;
    this.ultRingProgressEl = ultRingProgress;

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

  public triggerCampScoutHighlight(): void {
    this.campModal.triggerScoutHighlight();
  }

  public updateViewportScale(): void {
    // Full-bleed responsive viewport uses CSS 100vw x 100dvh; no transform scaling required.
  }

  public syncAudioSettings(next: AudioSettingsState): void {
    this.pauseAudioControls.syncSettings(next);
  }

  public update(snap: HudSnapshot): void {
    this.lastSaveState = snap.saveState;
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
      this.enemyStatusBar.classList.toggle('hidden', !isBattleScene);
      this.btnPause.disabled = !isBattleScene;
      if (snap.scene !== 'TITLE' && this.prologueOpen) {
        this.setPrologueVisible(false);
      }
    } else if (snap.scene === 'CAMP') {
      this.campModal.sync(snap.saveState);
    }

    // Auto-show 3-Cut Story Prologue on very first launch unless skipped via query param
    if (snap.scene === 'TITLE' && !this.prologueAutoChecked) {
      this.prologueAutoChecked = true;
      const skipViaUrl =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('skipPrologue') === '1';
      if (
        !skipViaUrl &&
        !snap.saveState.prologueSeen &&
        snap.saveState.matchStats.totalMatches === 0
      ) {
        this.prologueStep = 0;
        this.setPrologueVisible(true);
      }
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

    // Leader & Core Integrated Badges on Top HP Bars (Case A 4:4 Symmetry)
    this.playerLeaderBadgeEl.classList.toggle('is-synergy', isElSynergyActive('SUN'));
    this.playerLeaderBadgeEl.classList.toggle('is-solo-resonance', Boolean(snap.soloResonanceActive.kasim));
    this.playerLeaderBadgeEl.classList.toggle('is-skill-flash', snap.ultActive || snap.dashActive);
    this.playerLeaderBadgeEl.classList.toggle('is-dead', snap.playerHp <= 0);

    const eCoreMeta = ELEMENT_META[snap.enemyCoreElement];
    this.enemyCoreBadgeEl.innerHTML = `<span style="color:${eCoreMeta.colorHex}">${eCoreMeta.icon}</span>`;
    this.enemyCoreBadgeEl.title = `적 코어: ${eCoreMeta.name}${snap.enemyLinkBroken ? ' (링크 파괴)' : ''}`;
    this.enemyCoreBadgeEl.classList.toggle('is-broken', snap.enemyLinkBroken);

    for (let i = 0; i < this.allySlotCards.length; i++) {
      const slot = this.allySlotCards[i];
      const a = snap.allies[i];
      if (!a) continue;
      const el = CHARACTER_ELEMENT_MAP[a.id];
      const elMeta = ELEMENT_META[el];
      if (slot.lastCharId !== a.id) {
        slot.lastCharId = a.id;
        slot.card.dataset.testid = `ally-card-${a.id}`;
        slot.card.title = a.name;
        slot.avatarImg.src = `./assets/characters/${a.id}.png`;
        slot.avatarImg.alt = a.name;
        slot.card.style.setProperty('--el-color', elMeta.colorHex);
      }
      slot.card.classList.toggle('is-dead', !a.alive);
      slot.card.classList.toggle('is-synergy', a.alive && isElSynergyActive(el));
      slot.card.classList.toggle('is-solo-resonance', a.alive && Boolean(snap.soloResonanceActive[a.id]));
      slot.card.classList.toggle('is-skill-flash', a.alive && Boolean(a.skillFlashActive));
      if (a.alive) {
        const pct = a.maxHp > 0 ? Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)) : 0;
        slot.hpFill.style.width = `${pct.toFixed(1)}%`;
        slot.elBadge.textContent = elMeta.icon;
      } else {
        slot.hpFill.style.width = '0%';
        slot.elBadge.textContent = `${Math.ceil(a.respawnRemainSec)}`;
      }
    }

    // Top-Right Symmetric 4-Enemy Escort Portrait Strip
    const linkJustBroke = snap.enemyLinkBroken && !this.lastEnemyLinkBroken;
    this.lastEnemyLinkBroken = snap.enemyLinkBroken;
    for (let i = 0; i < this.enemySlotCards.length; i++) {
      const slot = this.enemySlotCards[i];
      const e = snap.enemies[i];
      if (!e) {
        slot.card.classList.add('hidden');
        continue;
      }
      slot.card.classList.remove('hidden');
      const elMeta = ELEMENT_META[e.element];
      if (slot.lastElement !== e.element) {
        slot.lastElement = e.element;
        slot.card.title = `${e.name} (${elMeta.name})`;
        slot.card.style.setProperty('--el-color', elMeta.colorHex);
      }
      slot.card.classList.toggle('is-dead', !e.alive);
      slot.card.classList.toggle('is-link-unit', e.alive && e.isCoreLinkUnit);
      if (linkJustBroke && e.isCoreLinkUnit) {
        slot.card.classList.add('is-link-break');
      } else if (!snap.enemyLinkBroken) {
        slot.card.classList.remove('is-link-break');
      }
      if (e.alive) {
        const pct = e.maxHp > 0 ? Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100)) : 0;
        slot.hpFill.style.width = `${pct.toFixed(1)}%`;
        slot.elBadge.textContent = elMeta.icon;
      } else {
        slot.hpFill.style.width = '0%';
        slot.elBadge.textContent = `${Math.ceil(e.respawnRemainSec)}`;
      }
    }

    // 1-Step Instant Manual Steering & Return-to-Auto Control Pill
    const isManualMode = snap.controlMode === 'MANUAL';
    const showControlToggle = isBattleScene && isManualMode;
    this.controlModeToggleBtn.classList.toggle('is-visible', showControlToggle);
    this.controlModeToggleBtn.classList.toggle('is-manual', isManualMode);
    this.controlModeToggleBtn.classList.remove('is-touch-cta');
    this.controlModeToggleBtn.textContent = '🕹 수동 중';
    if (isBattleScene && isManualMode) {
      this.joystickBase.classList.add('is-manual-pinned', 'is-visible');
      this.joystickBase.style.left = '';
      this.joystickBase.style.top = '';
    } else {
      const wasPinned = this.joystickBase.classList.contains('is-manual-pinned');
      this.joystickBase.classList.remove('is-manual-pinned');
      if (wasPinned) {
        this.joystickBase.classList.remove('is-visible');
      }
    }

    // Live Main Lobby Progress, 10-Gate Trail, 2 Currencies, Active 5-Hero Strip & Scout
    const st = snap.saveState.matchStats;
    const squadKey = snap.saveState.activeSquadIds.join(',');
    this.currentLobbyStage = st.currentStage;
    this.stagePrevBtn.disabled = st.currentStage <= 1;
    this.stageNextBtn.disabled = st.currentStage >= FINAL_CAMPAIGN_STAGE;
    this.lobbyGoldEl.textContent = `🪙 ${snap.saveState.currencies.gold.toLocaleString()}`;
    this.lobbyGearsEl.textContent = `⚙ ${snap.saveState.currencies.gears.toLocaleString()}`;
    this.startMatchBtn.textContent = `⚔ 제${st.currentStage}관문 출격`;

    this.stageButtons.forEach((btn, lv) => {
      const isCurrent = lv === st.currentStage;
      const isCleared = lv < st.highestUnlockedStage;
      const isLocked = lv > st.highestUnlockedStage;
      btn.classList.toggle('is-active', isCurrent);
      btn.classList.toggle('is-cleared', isCleared);
      btn.classList.toggle('is-locked-gate', isLocked);
      const numEl = btn.querySelector('.v6-gate-num');
      if (numEl) {
        numEl.textContent =
          lv === FINAL_CAMPAIGN_STAGE
            ? isCleared
              ? '✓10'
              : '☠10'
            : isCleared
              ? `✓${lv}`
              : isCurrent
                ? `⚔${lv}`
                : `${lv}`;
      }
    });

    const curSpec = getStageScenarioSpec(st.currentStage);
    const actLabel = ACT_TITLE_MAP[curSpec.act];
    this.titleProgressEl.textContent =
      st.currentStage > FINAL_CAMPAIGN_STAGE
        ? `무한 관문 ${st.currentStage} · ${st.winsCount}승`
        : `제${st.currentStage}/${FINAL_CAMPAIGN_STAGE}관문 · ${actLabel}`;

    const lobbyKey = `${st.currentStage}|${st.highestUnlockedStage}|${st.winsCount}|${squadKey}|${snap.saveState.wagon.equippedTurret}|${computeSquadCombatPower(snap.saveState)}`;
    if (snap.scene === 'TITLE' && lobbyKey !== this.lastLobbyRenderKey) {
      this.lastLobbyRenderKey = lobbyKey;
      const preview = computeWuXingDeckPreview(snap.saveState.activeSquadIds);
      const scout = getStageEnemyScout(st.currentStage);
      const autoMap = ARENA_MAP_SPECS[getAutoArenaMapIdForStage(st.currentStage)];
      const milestone = getGateMilestonePreview(st.currentStage);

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

      this.lobbyCpBadgeEl.textContent = `전투력 ${computeSquadCombatPower(snap.saveState).toLocaleString()}`;
      const atkPct = Math.round((preview.atkBonusMult - 1) * 100);
      this.lobbyWuXingBadgeEl.textContent = `협동 ${preview.uniqueElementCount}/5 (+${atkPct}%)`;

      const coreBadgesHtml = scout.coreElements
        .map((el) => {
          const m = ELEMENT_META[el];
          return `<span class="arena-scout-core-chip" style="color:${m.colorHex}">${m.icon}${m.name}</span>`;
        })
        .join('');
      const weakEl = scout.weakElements[0] ?? 'WIND';
      const weakMeta = ELEMENT_META[weakEl];
      const escortChipsHtml = scout.squadElements
        .map((el, i) => {
          const m = ELEMENT_META[el];
          const label = scout.escortNames[i] ?? m.name;
          return `<span class="arena-scout-mini-chip" title="${label}" style="border-color:${m.colorHex};color:${m.colorHex}">${m.icon}</span>`;
        })
        .join('');
      const bossTraitHtml =
        scout.stage >= 10
          ? `<span class="arena-scout-trait-pill is-boss">☠ 5원소 보스</span>`
          : '';
      const milestoneHtml = milestone && st.highestUnlockedStage <= milestone.clearStage
        ? `<div class="v6-gate-milestone" data-testid="lobby-gate-milestone">🎁 첫 돌파 보상: ${milestone.rewardLabels.join(' · ')}</div>`
        : `<div class="v6-gate-milestone is-cleared" data-testid="lobby-gate-milestone">${autoMap.objectiveBadge}</div>`;

      this.lobbyScoutEl.innerHTML = `
        <div class="arena-scout-header">
          <span class="arena-scout-title">Lv.${scout.stage} ${scout.leaderName}</span>
          <span class="v6-auto-map-chip">${autoMap.icon} ${autoMap.name}</span>
        </div>
        <div class="arena-scout-clue-strip v6-scout-clues">
          ${bossTraitHtml}
          <span class="v6-core-wrap">코어 ${coreBadgesHtml}</span>
          <span class="v6-weak-chip">약점 ${weakMeta.icon}${weakMeta.name} +38%</span>
          <span class="arena-scout-escort-icons">호위 ${escortChipsHtml}</span>
        </div>
        ${milestoneHtml}
      `;
    }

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

    // Gate 1 First-Battle 3-Point Non-Blocking Action Coach
    const showCoach =
      snap.scene === 'MATCH' &&
      snap.currentStage === 1 &&
      st.winsCount === 0 &&
      snap.elapsedMatchSec < 15.5;
    this.actionCoachEl.classList.toggle('hidden', !showCoach);
    if (showCoach) {
      if (snap.elapsedMatchSec < 5.0) {
        this.actionCoachEl.textContent =
          '🎯 [일점사] 버튼을 눌러 적 호위 링크를 집중 타격하세요!';
      } else if (snap.elapsedMatchSec < 10.0) {
        this.actionCoachEl.textContent =
          '🛞 위험할 땐 빈 사막을 드래그해 마차를 직접 회피 조향하세요!';
      } else {
        this.actionCoachEl.textContent =
          '⚙ 적 마차를 격파해 [고대 태엽]을 노획하고 동료 하룬을 구출하세요!';
      }
      this.btnCaptainUlt.classList.toggle('is-coach-highlight', snap.elapsedMatchSec < 5.0);
    } else {
      this.btnCaptainUlt.classList.remove('is-coach-highlight');
    }

    const comboActive = snap.comboActiveRemainSec > 0;
    const comboPct = comboActive ? 100 : Math.max(0, Math.min(100, snap.comboGauge));
    const ringCircumference = 157.08;
    this.comboRingProgressEl.style.strokeDasharray = `${ringCircumference}`;
    this.comboRingProgressEl.style.strokeDashoffset = (
      ringCircumference *
      (1 - comboPct / 100)
    ).toFixed(1);

    const ultRingPct = snap.ultActive && snap.ultDurationSec > 0
      ? Math.max(0, Math.min(100, (snap.ultActiveSec / snap.ultDurationSec) * 100))
      : Math.max(0, Math.min(100, snap.ultGauge));
    this.ultRingProgressEl.style.strokeDasharray = `${ringCircumference}`;
    this.ultRingProgressEl.style.strokeDashoffset = (
      ringCircumference *
      (1 - ultRingPct / 100)
    ).toFixed(1);

    // Zone 1 HP & Timer & Mini Wu Xing Summary
    const pRatio = snap.playerMaxHp > 0 ? Math.max(0, Math.min(1, snap.playerHp / snap.playerMaxHp)) : 0;
    const eRatio = snap.enemyMaxHp > 0 ? Math.max(0, Math.min(1, snap.enemyHp / snap.enemyMaxHp)) : 0;
    this.playerHpFill.style.width = `${(pRatio * 100).toFixed(1)}%`;
    this.playerHpText.textContent = `${Math.ceil(snap.playerHp)}`;
    this.enemyHpFill.style.width = `${(eRatio * 100).toFixed(1)}%`;
    this.enemyHpText.textContent = `${Math.ceil(snap.enemyHp)}`;

    this.mapBadgeEl.textContent = `S${snap.currentStage} · ${snap.mapName}`;
    this.matchTimerEl.textContent = snap.suddenDeathActive
      ? `SD ${formatTimer(snap.remainingMatchSec)}`
      : formatTimer(snap.remainingMatchSec);
    this.matchTimerEl.classList.toggle('is-sudden-death', snap.suddenDeathActive);
    this.wuXingMiniBadgeEl.textContent = `☀${snap.wuXingResonanceTier}/5`;
    this.wuXingMiniBadgeEl.classList.toggle('is-full', snap.fullSynergyActive);
    this.btnToggleMinimap.textContent = snap.showMinimap ? '미니맵: ON' : '미니맵: OFF';
    this.btnToggleMinimap.classList.toggle('is-active', snap.showMinimap);

    this.titleFullscreenBtn.textContent = snap.fullscreenActive ? '⤢' : '⛶';
    this.titleFullscreenBtn.title = snap.fullscreenActive ? '창모드 전환 (V)' : '전체화면 전환 (V)';
    this.titleFullscreenBtn.classList.toggle('is-active', snap.fullscreenActive);

    this.stanceButtons.forEach((btn, stance) => {
      btn.classList.toggle('is-active', stance === snap.tacticalStance);
    });

    const SHORT_TURRET_LABELS: Record<WagonTurretType, string> = {
      HARPOON: '작살',
      LASER: '레이저',
      MORTAR: '박격',
    };
    const turretEl = TURRET_ELEMENT_MAP[snap.equippedTurret];
    this.turretBtnEl.classList.toggle('is-cadence-primed', Boolean(snap.primedCadenceLabel));
    this.turretSubEl.textContent = snap.primedCadenceLabel
      ? `⚡${snap.primedCadenceLabel}`
      : `${ELEMENT_META[turretEl].icon} ${SHORT_TURRET_LABELS[snap.equippedTurret]}`;
    this.turretBtnEl.title = `${TURRET_TABLE[turretTypeToId(snap.equippedTurret)].name} 순환 교체 (Q)`;

    if (snap.comboActiveRemainSec > 0) {
      this.btnSynergyCombo.disabled = true;
      this.btnSynergyCombo.classList.add('is-active');
      this.comboBtnSubEl.textContent = `${snap.comboActiveRemainSec.toFixed(1)}s`;
    } else if (snap.comboGauge >= 100 && snap.wuXingResonanceTier >= 3) {
      this.btnSynergyCombo.disabled = false;
      this.btnSynergyCombo.classList.remove('is-active');
      this.comboBtnSubEl.textContent = '발동';
    } else {
      this.btnSynergyCombo.disabled = true;
      this.btnSynergyCombo.classList.remove('is-active');
      this.comboBtnSubEl.textContent = `${Math.floor(snap.comboGauge)}%`;
    }

    if (snap.ultActive) {
      this.btnCaptainUlt.disabled = true;
      this.btnCaptainUlt.classList.add('is-active');
      this.ultSubEl.textContent = `${snap.ultActiveSec.toFixed(1)}s`;
    } else if (snap.ultGauge >= 100) {
      this.btnCaptainUlt.disabled = false;
      this.btnCaptainUlt.classList.remove('is-active');
      this.ultSubEl.textContent = '준비';
    } else {
      this.btnCaptainUlt.disabled = true;
      this.btnCaptainUlt.classList.remove('is-active');
      this.ultSubEl.textContent = `${Math.floor(snap.ultGauge)}%`;
    }
  }

  private setPrologueVisible(open: boolean): void {
    this.prologueOpen = open;
    this.prologueOverlay.classList.toggle('hidden', !open);
    if (open) {
      this.renderPrologueCut();
    }
  }

  private renderPrologueCut(): void {
    const cut = PROLOGUE_CUTS[this.prologueStep] ?? PROLOGUE_CUTS[0];
    this.prologueImgEl.src = cut.image;
    this.prologueActEl.textContent = cut.actBadge;
    this.prologueTitleEl.textContent = cut.title;
    this.prologueDescEl.textContent = cut.desc;
    const isLast = this.prologueStep >= PROLOGUE_CUTS.length - 1;
    this.prologueNextBtn.classList.toggle('hidden', isLast);
    this.prologueFinishBtn.classList.toggle('hidden', !isLast);
    this.prologueDots.forEach((dot, idx) => {
      dot.classList.toggle('is-active', idx === this.prologueStep);
    });
  }

  public destroy(): void {
    this.victoryModal.destroy();
    this.miniGameModal.destroy();
    this.campModal.destroy();
    this.manualModal.destroy();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
