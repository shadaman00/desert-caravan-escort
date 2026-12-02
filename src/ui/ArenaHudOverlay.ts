import {
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  type ArenaMapId,
} from '@/data/arenaMapData';
import type { AudioSettingsState } from '@/data/audioManifest';
import { TURRET_TABLE } from '@/data/masterData';
import {
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  SYNERGY_LINK_SPECS,
  type SupportCharacterId,
  type SynergyLinkId,
} from '@/data/rosterSynergyData';
import {
  turretTypeToId,
  type ArenaSaveStateV3,
  type WagonTurretType,
} from '@/data/saveStore';
import type { MiniGameRuntimeState } from '@/systems/MiniGameManager';
import { CampUpgradeModal, type CampUpgradeCallbacks } from './CampUpgradeModal';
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
  fullscreenActive: boolean;
  allies: readonly AllyHudCardState[];
  fullSynergyActive: boolean;
  activeSynergyLinks: Readonly<Record<SynergyLinkId, boolean>>;
  victoryReward: VictoryRewardState;
  miniGameState: Readonly<MiniGameRuntimeState>;
  saveState: ArenaSaveStateV3;
}

export interface ArenaHudCallbacks {
  onStartMatch: () => void;
  onRematch: () => void;
  onOpenCamp: () => void;
  onLaunchMiniGame: () => void;
  onAmplifyViaAd: () => void;
  onSelectMap: (mapId: ArenaMapId | 'AUTO') => void;
  onCycleTurret: () => void;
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
  private readonly shellEl: HTMLElement;

  private readonly playerHpFill: HTMLElement;
  private readonly playerHpText: HTMLElement;
  private readonly enemyHpFill: HTMLElement;
  private readonly enemyHpText: HTMLElement;
  private readonly mapBadgeEl: HTMLElement;
  private readonly matchTimerEl: HTMLElement;
  private readonly btnFullscreen: HTMLButtonElement;
  private readonly btnPause: HTMLButtonElement;

  private readonly titleOverlay: HTMLElement;
  private readonly titleProgressEl: HTMLElement;
  private readonly openCampBtn: HTMLButtonElement;
  private readonly mapButtons = new Map<ArenaMapId | 'AUTO', HTMLButtonElement>();
  private readonly hookBannerEl: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly pauseAudioControls: PauseAudioControls;

  private readonly allyStatusBar: HTMLElement;
  private readonly allyCards = new Map<
    SupportCharacterId,
    { card: HTMLElement; hpFill: HTMLElement; subEl: HTMLElement }
  >();

  private readonly victoryModal: VictoryRewardModal;
  private readonly miniGameModal: MiniGameModal;
  private readonly campModal: CampUpgradeModal;

  private readonly synergyStatusEl: HTMLElement;
  private readonly synergyFullBadgeEl: HTMLElement;
  private readonly synergyChipEls = new Map<SynergyLinkId, HTMLElement>();
  private readonly turretSubEl: HTMLElement;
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

    const letterbox = document.createElement('div');
    letterbox.className = 'viewport-letterbox';

    const shell = document.createElement('div');
    shell.className = 'viewport-shell';
    shell.dataset.testid = 'viewport-shell';
    this.shellEl = shell;

    // ------------------------------------------------------------------
    // Zone 1: Top HUD (54px = 10.0%)
    // ------------------------------------------------------------------
    const layer1 = document.createElement('header');
    layer1.className = 'layer-1-hud arena-hud-top';
    layer1.dataset.testid = 'layer-1-hud';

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

    const btnFs = document.createElement('button');
    btnFs.type = 'button';
    btnFs.className = 'hud-icon-btn';
    btnFs.dataset.testid = 'btn-fullscreen';
    btnFs.title = '전체화면 (V)';
    btnFs.textContent = '전체';

    const btnPause = document.createElement('button');
    btnPause.type = 'button';
    btnPause.className = 'hud-icon-btn';
    btnPause.dataset.testid = 'btn-pause';
    btnPause.title = '일시정지 (P)';
    btnPause.textContent = '일시정지';

    rightGroup.append(eHpGroup, btnFs, btnPause);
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

    // Top-Left 4-Ally Survival & Respawn Bar (visible during MATCH/PAUSED)
    const allyBar = document.createElement('div');
    allyBar.className = 'arena-ally-bar hidden';
    allyBar.dataset.testid = 'ally-status-bar';
    for (const id of SUPPORT_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[id];
      const card = document.createElement('div');
      card.className = 'arena-ally-card';
      card.dataset.testid = `ally-card-${id}`;
      const nameEl = document.createElement('span');
      nameEl.className = 'arena-ally-name';
      nameEl.textContent = spec.name;
      const track = document.createElement('div');
      track.className = 'arena-ally-hp-track';
      const fill = document.createElement('div');
      fill.className = 'arena-ally-hp-fill';
      track.appendChild(fill);
      const subEl = document.createElement('span');
      subEl.className = 'arena-ally-sub';
      subEl.textContent = spec.role.split('·')[0];
      card.append(nameEl, track, subEl);
      allyBar.appendChild(card);
      this.allyCards.set(id, { card, hpFill: fill, subEl });
    }
    layer2.appendChild(allyBar);

    // Non-Blocking Top-Center Opening Overcharge / Boss Entrance Banner
    const hookBanner = document.createElement('div');
    hookBanner.className = 'hud-hook-banner hidden';
    hookBanner.dataset.testid = 'hud-hook-banner';
    this.hookBannerEl = hookBanner;
    layer2.appendChild(hookBanner);

    // Title Screen Overlay
    const titleOverlay = document.createElement('div');
    titleOverlay.className = 'arena-overlay arena-title-overlay';
    titleOverlay.dataset.testid = 'title-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'arena-title-card';
    titleCard.innerHTML = `
      <div class="arena-title-eyebrow">5v5 FIXED ARENA WAGON ACTION RPG · v3.0</div>
      <h1 class="arena-title-heading">사막 캐러밴 호위대: 아레나 마차 대전</h1>
      <p class="arena-title-sub">WASD / 조이스틱으로 대장 마차를 조종하고 5인 상생 시너지로 적 대장 마차를 격파하라!</p>
    `;

    const heroStrip = document.createElement('div');
    heroStrip.className = 'arena-title-hero-strip';
    const avatarsRow = document.createElement('div');
    avatarsRow.className = 'arena-title-avatars';
    for (const id of ['kasim', 'tarek', 'sera', 'zara', 'lili'] as const) {
      const img = document.createElement('img');
      img.className = 'arena-title-avatar';
      img.src = `./assets/characters/${id}.png`;
      img.alt = id;
      avatarsRow.appendChild(img);
    }
    const progressEl = document.createElement('span');
    progressEl.className = 'arena-title-progress';
    progressEl.dataset.testid = 'title-progress-badge';
    progressEl.textContent = 'Stage 1 도전 · 0승';
    this.titleProgressEl = progressEl;
    heroStrip.append(avatarsRow, progressEl);
    titleCard.appendChild(heroStrip);

    const mapRow = document.createElement('div');
    mapRow.className = 'arena-map-selector';
    mapRow.dataset.testid = 'title-map-selector';

    const MAP_TIER_LABELS: Record<ArenaMapId, string> = {
      ARENA_OASIS: '사막 오아시스 (S1-2)',
      ARENA_CANYON: '붉은 협곡 (S3-5)',
      ARENA_TEMPLE: '모래폭풍 신전 (S6 보스)',
    };

    const addMapBtn = (id: ArenaMapId | 'AUTO', label: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arena-map-btn';
      b.dataset.testid = `btn-map-${id}`;
      b.textContent = label;
      const onClick = () => this.callbacks.onSelectMap(id);
      b.addEventListener('click', onClick);
      this.cleanups.push(() => b.removeEventListener('click', onClick));
      this.mapButtons.set(id, b);
      mapRow.appendChild(b);
    };

    addMapBtn('AUTO', '스테이지 자동');
    for (const mapId of ARENA_MAP_ORDER) {
      addMapBtn(mapId, MAP_TIER_LABELS[mapId] ?? ARENA_MAP_SPECS[mapId].name);
    }

    const titleActions = document.createElement('div');
    titleActions.className = 'arena-title-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'arena-primary-btn';
    startBtn.dataset.testid = 'btn-start-match';
    startBtn.textContent = '전장 출전 시작';
    const onStartClick = () => this.callbacks.onStartMatch();
    startBtn.addEventListener('click', onStartClick);
    this.cleanups.push(() => startBtn.removeEventListener('click', onStartClick));

    const openCampBtn = document.createElement('button');
    openCampBtn.type = 'button';
    openCampBtn.className = 'arena-secondary-btn';
    openCampBtn.dataset.testid = 'btn-open-camp';
    openCampBtn.textContent = '원정대 정비소';
    this.openCampBtn = openCampBtn;
    const onOpenCampClick = () => this.callbacks.onOpenCamp();
    openCampBtn.addEventListener('click', onOpenCampClick);
    this.cleanups.push(() => openCampBtn.removeEventListener('click', onOpenCampClick));

    titleActions.append(startBtn, openCampBtn);
    titleCard.append(mapRow, titleActions);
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
    // Zone 3: Bottom Steering & Action Deck (90px = 16.7%)
    // ------------------------------------------------------------------
    const layer3 = document.createElement('footer');
    layer3.className = 'layer-3-controls arena-controls';
    layer3.dataset.testid = 'layer-3-controls';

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
    joyHint.textContent = 'WASD / 조향';
    joyWrap.append(joyBase, joyHint);

    // Center: Full Survival + 5-Way Synergy Status + Terrain/Speed
    const synergyPanel = document.createElement('div');
    synergyPanel.className = 'arena-synergy-panel';
    synergyPanel.dataset.testid = 'hud-synergy-panel';

    const synTopRow = document.createElement('div');
    synTopRow.className = 'arena-synergy-top';
    const fullBadge = document.createElement('span');
    fullBadge.className = 'arena-synergy-full-badge';
    fullBadge.dataset.testid = 'synergy-full-badge';
    const synergyStatus = document.createElement('span');
    synergyStatus.className = 'arena-synergy-status';
    synTopRow.append(fullBadge, synergyStatus);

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

    synergyPanel.append(synTopRow, synChipRow);

    // Right: 3 Tactical Buttons (Turret Cycle, Wagon Dash, Captain Ultimate)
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

    const onTurretClick = () => this.callbacks.onCycleTurret();
    const onDashClick = () => this.callbacks.onWagonDash();
    const onUltClick = () => this.callbacks.onCaptainUltimate();
    const onFsClick = () => this.callbacks.onFullscreenToggle();
    const onPauseClick = () => this.callbacks.onPauseToggle();

    turretCtl.btn.addEventListener('click', onTurretClick);
    dashCtl.btn.addEventListener('click', onDashClick);
    ultCtl.btn.addEventListener('click', onUltClick);
    btnFs.addEventListener('click', onFsClick);
    btnPause.addEventListener('click', onPauseClick);

    this.cleanups.push(() => {
      turretCtl.btn.removeEventListener('click', onTurretClick);
      dashCtl.btn.removeEventListener('click', onDashClick);
      ultCtl.btn.removeEventListener('click', onUltClick);
      btnFs.removeEventListener('click', onFsClick);
      btnPause.removeEventListener('click', onPauseClick);
    });

    actionDeck.append(turretCtl.btn, dashCtl.btn, ultCtl.btn);
    layer3.append(joyWrap, synergyPanel, actionDeck);

    shell.append(layer1, layer2, layer3);
    letterbox.appendChild(shell);
    this.root.appendChild(letterbox);

    this.canvas = canvas;
    this.joystickBase = joyBase;
    this.joystickKnob = joyKnob;

    this.playerHpFill = pFill;
    this.playerHpText = pText;
    this.enemyHpFill = eFill;
    this.enemyHpText = eText;
    this.mapBadgeEl = mapBadge;
    this.matchTimerEl = timerEl;
    this.btnFullscreen = btnFs;
    this.btnPause = btnPause;

    this.titleOverlay = titleOverlay;
    this.pauseOverlay = pauseOverlay;
    this.allyStatusBar = allyBar;

    this.synergyStatusEl = synergyStatus;
    this.synergyFullBadgeEl = fullBadge;
    this.turretSubEl = turretCtl.sub;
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

  public updateViewportScale(): void {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth || 960;
    const vh = window.innerHeight || 540;
    const scale = Math.max(0.3, Math.min(vw / 960, vh / 540));
    this.shellEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
  }

  public syncAudioSettings(next: AudioSettingsState): void {
    this.pauseAudioControls.syncSettings(next);
  }

  public update(snap: HudSnapshot): void {
    // Scene overlays
    if (snap.scene !== this.lastScene) {
      this.lastScene = snap.scene;
      this.titleOverlay.classList.toggle('hidden', snap.scene !== 'TITLE');
      this.pauseOverlay.classList.toggle('hidden', snap.scene !== 'PAUSED');
      this.campModal.setVisible(snap.scene === 'CAMP', snap.saveState);
      this.allyStatusBar.classList.toggle(
        'hidden',
        snap.scene === 'TITLE' ||
          snap.scene === 'BOOT' ||
          snap.scene === 'CAMP' ||
          snap.scene === 'MINIGAME'
      );
      this.btnPause.disabled = snap.scene !== 'MATCH' && snap.scene !== 'PAUSED';
    } else if (snap.scene === 'CAMP') {
      this.campModal.sync(snap.saveState);
    }

    this.victoryModal.sync(snap.victoryReward);
    this.miniGameModal.sync(snap.scene === 'MINIGAME', snap.miniGameState);

    // Top-Left 4-Ally Cards
    for (let i = 0; i < snap.allies.length; i++) {
      const a = snap.allies[i];
      const refs = this.allyCards.get(a.id);
      if (!refs) continue;
      refs.card.classList.toggle('is-dead', !a.alive);
      if (a.alive) {
        const pct = a.maxHp > 0 ? Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)) : 0;
        refs.hpFill.style.width = `${pct.toFixed(1)}%`;
        refs.subEl.textContent = `${Math.ceil(a.hp)}`;
      } else {
        refs.hpFill.style.width = '0%';
        refs.subEl.textContent = `부활 ${Math.ceil(a.respawnRemainSec)}s`;
      }
    }

    if (snap.selectedMapId !== this.lastSelectedMap) {
      this.lastSelectedMap = snap.selectedMapId;
      this.mapButtons.forEach((btn, id) => {
        btn.classList.toggle('is-active', id === snap.selectedMapId);
      });
    }

    // Live Title Progress & Map Preview Badges & Camp Chest Alert
    const st = snap.saveState.matchStats;
    this.titleProgressEl.textContent =
      st.currentStage >= 7
        ? `무한 아레나 Stage ${st.currentStage} · ${st.winsCount}승`
        : `Stage ${st.currentStage}/6 도전 · ${st.winsCount}승`;
    this.mapButtons.get('ARENA_CANYON')?.classList.toggle('is-preview-tier', st.currentStage < 3);
    this.mapButtons.get('ARENA_TEMPLE')?.classList.toggle('is-preview-tier', st.currentStage < 6);

    const chests = snap.saveState.currencies.unopenedChests;
    const totalChests = chests.common + chests.rare + chests.legend + st.dailyFreeChestsRemaining;
    this.openCampBtn.classList.toggle('has-chest-alert', totalChests > 0);
    this.openCampBtn.textContent =
      totalChests > 0 ? `원정대 정비소 · 보급 ${totalChests}` : '원정대 정비소';

    // Non-blocking First-30s Overcharge / Boss Entrance Banner
    const showHook = snap.scene === 'MATCH' && Boolean(snap.hookBannerText);
    this.hookBannerEl.classList.toggle('hidden', !showHook);
    if (showHook && snap.hookBannerText) {
      this.hookBannerEl.textContent = snap.hookBannerText;
      this.hookBannerEl.classList.toggle('is-overcharge', snap.hookBannerVariant === 'OVERCHARGE');
      this.hookBannerEl.classList.toggle('is-boss', snap.hookBannerVariant === 'BOSS');
    }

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
    this.btnFullscreen.textContent = snap.fullscreenActive ? '창모드' : '전체';

    // Zone 3 Status & Synergy Chips
    this.synergyFullBadgeEl.textContent = snap.fullSynergyActive
      ? '☀ 완전 상생 +15%ATK/+10%SPD'
      : '완전 상생 대기';
    this.synergyFullBadgeEl.classList.toggle('is-active', snap.fullSynergyActive);
    this.synergyStatusEl.textContent = `${snap.terrainLabel} · ${Math.round(snap.currentSpeedPx)} px/s`;
    this.synergyChipEls.forEach((chip, id) => {
      chip.classList.toggle('is-active', Boolean(snap.activeSynergyLinks[id]));
    });

    const turretId = turretTypeToId(snap.equippedTurret);
    const turretName = TURRET_TABLE[turretId].name;
    this.turretSubEl.textContent = turretName;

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
