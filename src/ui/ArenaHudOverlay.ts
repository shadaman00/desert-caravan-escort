import {
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  getAutoArenaMapIdForStage,
  resolveArenaMapSpec,
  type ArenaMapId,
  type ArenaMapSpec,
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
  TURRET_ELEMENT_MAP,
  getStageEnemyScout,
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

function buildMiniMapSvg(spec: ArenaMapSpec): string {
  const w = 160;
  const h = 90;
  const sx = w / ARENA_WORLD_WIDTH;
  const sy = h / ARENA_WORLD_HEIGHT;

  const zonesSvg = spec.terrainZones
    .map((z) => {
      const fill = z.kind === 'WATER_STREAM' ? 'rgba(56, 189, 248, 0.62)' : 'rgba(217, 119, 6, 0.62)';
      const stroke = z.kind === 'WATER_STREAM' ? '#38bdf8' : '#f59e0b';
      return `<rect x="${(z.x * sx).toFixed(1)}" y="${(z.y * sy).toFixed(1)}" width="${Math.max(2, z.width * sx).toFixed(1)}" height="${Math.max(2, z.height * sy).toFixed(1)}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="0.6"/>`;
    })
    .join('');

  const obstaclesSvg = spec.obstacles
    .map((obs) => {
      const ox = (obs.x * sx).toFixed(1);
      const oy = (obs.y * sy).toFixed(1);
      const ow = Math.max(2.5, obs.width * sx).toFixed(1);
      const oh = Math.max(2.5, obs.height * sy).toFixed(1);
      const cx = ((obs.x + obs.width * 0.5) * sx).toFixed(1);
      const cy = ((obs.y + obs.height * 0.5) * sy).toFixed(1);
      const accent =
        obs.kind === 'PALM_CLUSTER'
          ? `<circle cx="${cx}" cy="${cy}" r="2.6" fill="#22c55e"/>`
          : obs.kind === 'TEMPLE_PILLAR'
            ? `<rect x="${(Number(cx) - 1.4).toFixed(1)}" y="${(Number(cy) - 1.4).toFixed(1)}" width="2.8" height="2.8" fill="#facc15"/>`
            : '';
      return `<rect x="${ox}" y="${oy}" width="${ow}" height="${oh}" rx="1.2" fill="${spec.palette.obstacleFill}" stroke="#1c1412" stroke-width="0.8"/>${accent}`;
    })
    .join('');

  const obj = spec.centralObjective;
  const objCx = (obj.x * sx).toFixed(1);
  const objCy = (obj.y * sy).toFixed(1);
  const objR = Math.max(5, obj.radius * sx).toFixed(1);
  const objFill =
    obj.kind === 'MIRAGE_SPRING'
      ? 'rgba(34, 211, 238, 0.35)'
      : obj.kind === 'SOLAR_CORE'
        ? 'rgba(249, 115, 22, 0.38)'
        : 'rgba(168, 85, 247, 0.38)';
  const objStroke =
    obj.kind === 'MIRAGE_SPRING' ? '#38bdf8' : obj.kind === 'SOLAR_CORE' ? '#fb923c' : '#c084fc';

  const px = (spec.playerSpawn.x * sx).toFixed(1);
  const py = (spec.playerSpawn.y * sy).toFixed(1);
  const ex = (spec.enemySpawn.x * sx).toFixed(1);
  const ey = (spec.enemySpawn.y * sy).toFixed(1);

  return `
    <svg class="lobby-map-minimap-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="${spec.palette.groundBase}" stroke="${spec.palette.borderTint}" stroke-width="2"/>
      <line x1="${w * 0.5}" y1="3" x2="${w * 0.5}" y2="${h - 3}" stroke="rgba(255,255,255,0.2)" stroke-dasharray="3 2" stroke-width="0.8"/>
      ${zonesSvg}
      ${obstaclesSvg}
      <circle cx="${objCx}" cy="${objCy}" r="${objR}" fill="${objFill}" stroke="${objStroke}" stroke-width="1.2"/>
      <circle cx="${px}" cy="${py}" r="3.4" fill="#3b82f6" stroke="#fde047" stroke-width="1"/>
      <circle cx="${ex}" cy="${ey}" r="3.4" fill="#ef4444" stroke="#fecaca" stroke-width="1"/>
    </svg>
  `;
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
  private readonly lobbyCpBadgeEl: HTMLElement;
  private readonly lobbyWuXingBadgeEl: HTMLElement;
  private readonly lobbyAvatarsRow: HTMLElement;
  private readonly lobbyScoutEl: HTMLElement;
  private readonly openCampBtn: HTMLButtonElement;
  private readonly campSupplyBadgeEl: HTMLElement;
  private readonly titleFullscreenBtn: HTMLButtonElement;
  private lastLobbyRenderKey = '';
  private readonly stageButtons = new Map<number, HTMLButtonElement>();
  private readonly stagePrevBtn: HTMLButtonElement;
  private readonly stagePickerBtn: HTMLButtonElement;
  private readonly stageNextBtn: HTMLButtonElement;
  private readonly stagePopoverEl: HTMLElement;
  private stagePopoverOpen = false;
  private currentLobbyStage = 1;
  private readonly mapButtons = new Map<ArenaMapId | 'AUTO', HTMLButtonElement>();
  private readonly mapGuideBtn: HTMLButtonElement;
  private readonly mapGuidePopoverEl: HTMLElement;
  private mapGuideOpen = false;
  private lastMapGuideStage = 1;
  private lastMapGuideSelected: ArenaMapId | 'AUTO' = 'AUTO';
  private lastMapGuideKey = '';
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
    wuXingMiniBadge.title = '오행 상생 요약 (클릭 시 일시정지에서 상세 확인)';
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

    // Full-Viewport Main Lobby Overlay
    const titleOverlay = document.createElement('div');
    titleOverlay.className = 'arena-overlay arena-title-overlay';
    titleOverlay.dataset.testid = 'title-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'arena-lobby-card';

    const lobbyLeft = document.createElement('div');
    lobbyLeft.className = 'arena-lobby-left';
    lobbyLeft.innerHTML = `
      <div class="arena-title-eyebrow">DESERT WU XING WAGON RPG</div>
      <h1 class="arena-title-heading">사막 캐러밴 호위대: 오행 마차 대전</h1>
      <p class="arena-title-sub">오행 상생·상극 조합과 포탑 연쇄로 적 마차를 격파하라!</p>
    `;

    const heroStrip = document.createElement('div');
    heroStrip.className = 'arena-title-hero-strip';
    heroStrip.dataset.testid = 'lobby-hero-strip';

    const stripHeader = document.createElement('div');
    stripHeader.className = 'arena-lobby-strip-header';
    stripHeader.innerHTML = `<span class="arena-lobby-strip-title">현재 출전 5인 편성</span>`;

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

    heroStrip.append(stripHeader, avatarsRow, lobbyStatsRow);
    lobbyLeft.appendChild(heroStrip);

    const lobbyRight = document.createElement('div');
    lobbyRight.className = 'arena-lobby-right';

    const scoutCard = document.createElement('div');
    scoutCard.className = 'arena-lobby-scout';
    scoutCard.dataset.testid = 'lobby-enemy-scout';
    this.lobbyScoutEl = scoutCard;

    // Compact Stage Stepper (< Lv.N >) + Quick-Jump 1~10 Popover
    const stageRow = document.createElement('div');
    stageRow.className = 'arena-stage-stepper';
    stageRow.dataset.testid = 'lobby-stage-selector';

    const stagePrevBtn = document.createElement('button');
    stagePrevBtn.type = 'button';
    stagePrevBtn.className = 'arena-stepper-btn';
    stagePrevBtn.dataset.testid = 'btn-stage-prev';
    stagePrevBtn.textContent = '◀';
    stagePrevBtn.title = '이전 스테이지';

    const stagePickerBtn = document.createElement('button');
    stagePickerBtn.type = 'button';
    stagePickerBtn.className = 'arena-stepper-picker';
    stagePickerBtn.dataset.testid = 'btn-stage-picker';
    stagePickerBtn.textContent = 'Stage Lv.1 / 10 ▾';

    const stageNextBtn = document.createElement('button');
    stageNextBtn.type = 'button';
    stageNextBtn.className = 'arena-stepper-btn';
    stageNextBtn.dataset.testid = 'btn-stage-next';
    stageNextBtn.textContent = '▶';
    stageNextBtn.title = '다음 스테이지';

    const stagePopoverEl = document.createElement('div');
    stagePopoverEl.className = 'arena-stage-popover hidden';
    stagePopoverEl.dataset.testid = 'lobby-stage-popover';
    for (let lv = 1; lv <= FINAL_CAMPAIGN_STAGE; lv++) {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = lv === FINAL_CAMPAIGN_STAGE ? 'arena-stage-btn is-boss-stage' : 'arena-stage-btn';
      sBtn.dataset.testid = `btn-stage-${lv}`;
      sBtn.textContent = lv === FINAL_CAMPAIGN_STAGE ? `Lv.${lv} ☠` : `Lv.${lv}`;
      const onStageClick = () => {
        this.stagePopoverOpen = false;
        stagePopoverEl.classList.add('hidden');
        this.callbacks.onSelectStage(lv);
      };
      sBtn.addEventListener('click', onStageClick);
      this.cleanups.push(() => sBtn.removeEventListener('click', onStageClick));
      this.stageButtons.set(lv, sBtn);
      stagePopoverEl.appendChild(sBtn);
    }

    const onPrevStage = () => {
      const next = Math.max(1, this.currentLobbyStage - 1);
      this.callbacks.onSelectStage(next);
    };
    const onNextStage = () => {
      const next = Math.min(FINAL_CAMPAIGN_STAGE, this.currentLobbyStage + 1);
      this.callbacks.onSelectStage(next);
    };
    const onTogglePicker = (e: MouseEvent) => {
      e.stopPropagation();
      this.stagePopoverOpen = !this.stagePopoverOpen;
      stagePopoverEl.classList.toggle('hidden', !this.stagePopoverOpen);
    };
    stagePrevBtn.addEventListener('click', onPrevStage);
    stageNextBtn.addEventListener('click', onNextStage);
    stagePickerBtn.addEventListener('click', onTogglePicker);
    this.cleanups.push(() => {
      stagePrevBtn.removeEventListener('click', onPrevStage);
      stageNextBtn.removeEventListener('click', onNextStage);
      stagePickerBtn.removeEventListener('click', onTogglePicker);
    });

    stageRow.append(stagePrevBtn, stagePickerBtn, stageNextBtn, stagePopoverEl);
    this.stagePrevBtn = stagePrevBtn;
    this.stagePickerBtn = stagePickerBtn;
    this.stageNextBtn = stageNextBtn;
    this.stagePopoverEl = stagePopoverEl;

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

    const mapBarRow = document.createElement('div');
    mapBarRow.className = 'arena-map-bar-row';

    const mapGuideBtn = document.createElement('button');
    mapGuideBtn.type = 'button';
    mapGuideBtn.className = 'arena-map-compare-btn';
    mapGuideBtn.dataset.testid = 'btn-open-map-guide';
    mapGuideBtn.textContent = '🗺 3맵';
    mapGuideBtn.title = '3개 아레나 전장 지형 · 중앙 거점 비교';
    this.mapGuideBtn = mapGuideBtn;
    const onOpenMapGuideClick = () => {
      this.mapGuideOpen = !this.mapGuideOpen;
      this.renderMapGuidePopover();
    };
    mapGuideBtn.addEventListener('click', onOpenMapGuideClick);
    this.cleanups.push(() => mapGuideBtn.removeEventListener('click', onOpenMapGuideClick));

    mapBarRow.append(mapRow, mapGuideBtn);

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

    const titleCornerActions = document.createElement('div');
    titleCornerActions.className = 'arena-lobby-corner-actions';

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
    titleCornerActions.append(openManualLobbyBtn, titleFsBtn);

    const mapGuidePopoverEl = document.createElement('div');
    mapGuidePopoverEl.className = 'lobby-map-guide-backdrop hidden';
    mapGuidePopoverEl.dataset.testid = 'lobby-map-guide-popover';
    this.mapGuidePopoverEl = mapGuidePopoverEl;

    const onMapGuideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target === mapGuidePopoverEl || target?.closest('[data-testid="btn-close-map-guide"]')) {
        this.mapGuideOpen = false;
        this.renderMapGuidePopover();
        return;
      }
      const pickBtn = target?.closest('[data-map-pick]') as HTMLElement | null;
      if (pickBtn) {
        const picked = pickBtn.dataset.mapPick as ArenaMapId | 'AUTO' | undefined;
        if (picked) {
          this.callbacks.onSelectMap(picked);
          this.lastMapGuideSelected = picked;
          this.mapGuideOpen = false;
          this.renderMapGuidePopover();
        }
      }
    };
    mapGuidePopoverEl.addEventListener('click', onMapGuideClick);
    const onMapGuideKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.mapGuideOpen) {
        this.mapGuideOpen = false;
        this.renderMapGuidePopover();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onMapGuideKeyDown);
    }
    this.cleanups.push(() => {
      mapGuidePopoverEl.removeEventListener('click', onMapGuideClick);
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onMapGuideKeyDown);
      }
    });

    const onCloseStageOutside = (e: MouseEvent) => {
      if (this.stagePopoverOpen && !(e.target as HTMLElement | null)?.closest('.arena-stage-stepper')) {
        this.stagePopoverOpen = false;
        stagePopoverEl.classList.add('hidden');
      }
    };
    titleOverlay.addEventListener('click', onCloseStageOutside);
    this.cleanups.push(() => titleOverlay.removeEventListener('click', onCloseStageOutside));

    const lobbyTopBar = document.createElement('div');
    lobbyTopBar.className = 'lobby-top-bar';
    lobbyTopBar.append(stageRow, titleCornerActions);

    titleActions.append(startBtn, openCampBtn);
    lobbyRight.append(lobbyTopBar, scoutCard, mapBarRow, titleActions);
    titleCard.append(lobbyLeft, lobbyRight);
    titleOverlay.append(titleCard, mapGuidePopoverEl);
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
    const comboCtl = makeActionBtn('btn-synergy-combo', '오행진', 'R', 'arena-btn-combo');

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
      if (snap.scene !== 'TITLE' && this.stagePopoverOpen) {
        this.stagePopoverOpen = false;
        this.stagePopoverEl.classList.add('hidden');
      }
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

    if (snap.selectedMapId !== this.lastSelectedMap) {
      this.lastSelectedMap = snap.selectedMapId;
      this.mapButtons.forEach((btn, id) => {
        btn.classList.toggle('is-active', id === snap.selectedMapId);
      });
    }

    // Live Main Lobby Progress, Active 5-Hero Strip, Enemy Scout & Camp Chest Alert
    const st = snap.saveState.matchStats;
    const squadKey = snap.saveState.activeSquadIds.join(',');
    this.currentLobbyStage = st.currentStage;
    this.stagePrevBtn.disabled = st.currentStage <= 1;
    this.stageNextBtn.disabled = st.currentStage >= FINAL_CAMPAIGN_STAGE;
    this.stagePickerBtn.textContent =
      st.currentStage >= FINAL_CAMPAIGN_STAGE
        ? `Stage Lv.${st.currentStage} ☠ ▾`
        : `Stage Lv.${st.currentStage} / ${FINAL_CAMPAIGN_STAGE} ▾`;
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

      const leaderMeta = ELEMENT_META[scout.leaderElement];
      const coreBadgesHtml = scout.coreElements
        .map((el) => {
          const m = ELEMENT_META[el];
          return `<span class="arena-scout-core-chip" style="color:${m.colorHex}">${m.icon}${m.name}</span>`;
        })
        .join('');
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
      this.lobbyScoutEl.innerHTML = `
        <div class="arena-scout-header">
          <span class="arena-scout-title">🔭 Lv.${scout.stage} ${scout.leaderName} (${scout.difficultyMult.toFixed(2)}×)</span>
          <span class="arena-scout-leader" style="border-color:${leaderMeta.colorHex};color:${leaderMeta.colorHex}">${coreBadgesHtml}</span>
        </div>
        <div class="arena-scout-clue-strip">
          ${bossTraitHtml}
          <span class="arena-scout-escort-icons">호위 ${escortChipsHtml}</span>
        </div>
      `;
    }

    this.lastMapGuideStage = st.currentStage;
    this.lastMapGuideSelected = snap.selectedMapId;
    if (snap.scene !== 'TITLE' && this.mapGuideOpen) {
      this.mapGuideOpen = false;
    }
    this.renderMapGuidePopover();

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

  private renderMapGuidePopover(): void {
    this.mapGuideBtn.classList.toggle('is-open', this.mapGuideOpen);
    this.mapGuidePopoverEl.classList.toggle('hidden', !this.mapGuideOpen);
    if (!this.mapGuideOpen) {
      return;
    }

    const key = `${this.lastMapGuideStage}|${this.lastMapGuideSelected}`;
    if (key === this.lastMapGuideKey) {
      return;
    }
    this.lastMapGuideKey = key;

    const autoMapId = getAutoArenaMapIdForStage(this.lastMapGuideStage);
    const activeSpec = resolveArenaMapSpec(this.lastMapGuideSelected, this.lastMapGuideStage);
    const modeLabel =
      this.lastMapGuideSelected === 'AUTO'
        ? `자동 배정 · Stage ${this.lastMapGuideStage} → ${activeSpec.icon} ${activeSpec.name}`
        : `수동 고정 · ${activeSpec.icon} ${activeSpec.name}`;

    const cardsHtml = ARENA_MAP_ORDER.map((mapId) => {
      const spec = ARENA_MAP_SPECS[mapId];
      const isCurrentActive = activeSpec.id === mapId;
      const isManuallySelected = this.lastMapGuideSelected === mapId;
      const isAutoRecommended = autoMapId === mapId;
      const statusTag = isManuallySelected
        ? '선택됨'
        : isAutoRecommended
          ? `Lv.${this.lastMapGuideStage} 추천`
          : '';
      const chipsHtml = spec.terrainTags
        .map((tag) => `<span class="lobby-map-chip">${tag}</span>`)
        .join('');

      return `
        <article class="lobby-map-summary-card ${isCurrentActive ? 'is-active-map' : ''}" data-testid="lobby-map-card-${mapId}">
          <div class="lobby-map-summary-top">
            <span class="lobby-map-summary-name">${spec.icon} ${spec.name}</span>
            <span class="lobby-map-stage-pill">${spec.stageRangeLabel}${statusTag ? ` · ${statusTag}` : ''}</span>
          </div>
          ${buildMiniMapSvg(spec)}
          <div class="lobby-map-legend">🟦 물길 +15% · 🟧 유사 -35% · ⬛ 엄폐물 · 🔵/🔴 스폰</div>
          <div class="lobby-map-objective-box">${spec.objectiveBadge}</div>
          <div class="lobby-map-chips">${chipsHtml}</div>
          <div class="lobby-map-tip">🎯 ${spec.tacticalTip}</div>
          <button
            type="button"
            class="lobby-map-pick-btn ${isManuallySelected ? 'is-selected' : ''}"
            data-testid="btn-pick-map-${mapId}"
            data-map-pick="${mapId}"
          >${isManuallySelected ? '현재 선택된 전장' : '이 전장 선택'}</button>
        </article>
      `;
    }).join('');

    this.mapGuidePopoverEl.innerHTML = `
      <div class="lobby-map-guide-card" role="dialog" aria-modal="true" aria-label="사막 아레나 3개 전장 비교">
        <div class="lobby-map-guide-head">
          <div class="lobby-map-guide-title-wrap">
            <h3 class="lobby-map-guide-title">🗺 사막 아레나 3개 전장 비교</h3>
            <span class="lobby-map-guide-mode" data-testid="lobby-map-guide-mode">${modeLabel}</span>
          </div>
          <div class="lobby-map-guide-head-actions">
            <button
              type="button"
              class="lobby-map-auto-btn ${this.lastMapGuideSelected === 'AUTO' ? 'is-active' : ''}"
              data-testid="btn-pick-map-AUTO"
              data-map-pick="AUTO"
            >자동 배정 사용</button>
            <button type="button" class="camp-mini-btn" data-testid="btn-close-map-guide">닫기</button>
          </div>
        </div>
        <div class="lobby-map-compare-grid">${cardsHtml}</div>
      </div>
    `;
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
