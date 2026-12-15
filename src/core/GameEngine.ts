import {
  ARENA_MAP_SPECS,
  ENEMY_SPAWN,
  MATCH_DURATION_SEC,
  PLAYER_SPAWN,
  SUDDEN_DEATH_START_SEC,
  getArenaMapById,
  getArenaMapByStage,
  type ArenaMapId,
  type ArenaMapSpec,
} from '@/data/arenaMapData';
import type { AmbienceId, AudioSettingsState, BgmId } from '@/data/audioManifest';
import { CAMERA_LERP_LAMBDA, MAX_DT_SEC } from '@/data/masterData';
import type { MiniGameType } from '@/data/miniGameData';
import {
  BOSS_SHOCKWAVE_INTERVAL_SEC,
  CHARACTER_ELEMENT_MAP,
  COMBAT_TEMPO_SCALE,
  ELEMENT_META,
  FINAL_CAMPAIGN_STAGE,
  MAX_MOVE_SPEED_MULT,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  TURRET_ELEMENT_MAP,
  computeEnemyScenarioWagonDef,
  computeEnemyScenarioWagonHp,
  computeMultiCoreCounterMult,
  getEnemyStageSynergySpec,
  getStageScenarioSpec,
} from '@/data/rosterSynergyData';
import {
  WAGON_TURRET_ORDER,
  createArenaSaveStore,
  type WagonTurretType,
} from '@/data/saveStore';
import {
  CARGO_GAMBIT_SPECS,
  TURRET_CADENCE_SPECS,
  WAGON_TROPHY_SPECS,
  type CargoGambitId,
  type MatchMvpEvent,
} from '@/data/tacticalDifferentiatorsData';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { InputManager } from './InputManager';
import {
  enterFullscreen,
  isFullscreenActive,
  subscribeFullscreenChange,
  toggleFullscreen,
} from './fullscreen';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import {
  MiniGameManager,
  computeAmplifiedMultiplier,
  evaluateMiniGameTrigger,
} from '@/systems/MiniGameManager';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import {
  computeGrowthLevelCap,
  getGearStatMultiplier,
  type MatchRewardSettlement,
} from '@/systems/UpgradeEconomy';
import { WagonController, type WagonTacticalStance } from '@/systems/WagonController';
import { ArenaRenderer } from '@/render/ArenaRenderer';
import type { ArenaRenderFrame, IBattleRenderer } from '@/render/IBattleRenderer';
import {
  ArenaHudOverlay,
  getTerrainDisplayLabel,
  type AllyHudCardState,
  type EnemyEscortHudState,
  type EngineScene,
  type HudSnapshot,
} from '@/ui/ArenaHudOverlay';
import type { CampTabId } from '@/ui/CampUpgradeModal';

const MAP_BGM_ID: Record<ArenaMapId, BgmId> = {
  ARENA_OASIS: 'bgm_zone1_dunes',
  ARENA_CANYON: 'bgm_zone2_canyon',
  ARENA_TEMPLE: 'bgm_zone3_storm',
};

const MAP_AMBIENCE_ID: Record<ArenaMapId, AmbienceId> = {
  ARENA_OASIS: 'amb_desert_wind',
  ARENA_CANYON: 'amb_desert_wind',
  ARENA_TEMPLE: 'amb_sandstorm_howl',
};

export interface ArenaDebugApi {
  readonly getSnapshot: () => {
    scene: EngineScene;
    mapId: ArenaMapId;
    playerX: number;
    playerY: number;
    playerVx: number;
    playerVy: number;
    headingRad: number;
    camX: number;
    camY: number;
    terrainKind: string;
    terrainMult: number;
    dashCooldownSec: number;
    dashActive: boolean;
    ultCooldownSec: number;
    ultActive: boolean;
    ultGauge: number;
    equippedTurret: WagonTurretType;
    loadedAssetsCount: number;
    playerWagonHp: number;
    playerWagonMaxHp: number;
    enemyWagonHp: number;
    enemyWagonMaxHp: number;
    matchElapsedSec: number;
    allyAliveCount: number;
    enemyAliveCount: number;
    activeProjectiles: number;
    manualLockTargetId: string | null;
    suddenDeathActive: boolean;
    fullSynergyActive: boolean;
    activeSynergyCount: number;
    synergyTriggersTotal: number;
    activeSynergyBeams: number;
    gold: number;
    gears: number;
    armorLv: number;
    engineLv: number;
    stageTier: number;
    pendingMiniGameType: MiniGameType | null;
    miniGamePityCount: number;
    rewardedAdWatchedCount: number;
    isBossStage: boolean;
    campaignCleared: boolean;
    bestEndlessStage: number;
    autoPilotActive: boolean;
    controlMode: 'AUTO' | 'MANUAL';
    controlToggleVisible: boolean;
    tacticalStance: WagonTacticalStance;
    tacticalBriefingVisible: boolean;
    comboGauge: number;
    comboActive: boolean;
    comboCenterX: number;
    comboCenterY: number;
    combatTempoScale: number;
    enemyCoreElement: string;
    enemyLinkActive: boolean;
    enemyLinkBroken: boolean;
    enemyLinkBreakVulnRemainSec: number;
    highestUnlockedStage: number;
    growthLevelCap: number;
    selectedCargo: CargoGambitId;
    primedCadence: string | null;
    cadenceWindowOpen: boolean;
    cadenceShotCount: number;
    terrainReactionCount: number;
    bossPartActive: boolean;
    hijackRemainSec: number;
    enemyEscortsCount: number;
    mvpHeadline: string | null;
    entityScale: number;
    logicalViewW: number;
    logicalViewH: number;
    activeTracks: number;
    activeMuzzles: number;
    activeSparks: number;
    hitstopRemainSec: number;
    zoomPunch: number;
  };
}

declare global {
  interface Window {
    __SANDWALKER_V3__?: ArenaDebugApi;
  }
}

/**
 * Main v3.0 Fixed-Arena 5v5 Wagon Battle Game Engine (Phase 2: 5v5 Squad AI & Combat).
 */
export class GameEngine {
  private readonly saveStore = createArenaSaveStore();
  private readonly assetLoader = new AssetLoader();
  private readonly audioManager = new AudioManager();
  private readonly mapSystem = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
  private readonly playerWagon = new WagonController();
  private readonly enemyWagon = new WagonController({
    spawnX: ENEMY_SPAWN.x,
    spawnY: ENEMY_SPAWN.y,
    headingRad: Math.PI,
    engineLv: 1,
    armorLv: 1,
    equippedTurret: 'HARPOON',
    isEnemy: true,
  });
  private readonly squadAI = new SquadAISystem();
  private readonly combatSystem = new ArenaCombatSystem();
  private readonly synergySystem = new SynergySystem();
  private readonly miniGameManager = new MiniGameManager();

  private readonly hud: ArenaHudOverlay;
  private readonly renderer: IBattleRenderer;
  private readonly input: InputManager;

  private scene: EngineScene = 'BOOT';
  private rafId: number | null = null;
  private lastTimestampMs = 0;
  private matchElapsedSec = 0;
  private lastPlayedStage = 1;
  private lastMatchReward: MatchRewardSettlement | null = null;
  private totalGoldEarned = 0;
  private totalGearsEarned = 0;
  private pendingMiniGameType: MiniGameType | null = null;
  private miniGameCompleted = false;
  private miniGameSummary: string | null = null;
  private miniGameGoldMult = 1.0;
  private adAmplified = false;
  private adTimerAccumSec = 0;
  private suddenDeathBgmTriggered = false;
  private openingOverchargeSec = 0;
  private hookBannerRemainSec = 0;
  private hookBannerText: string | null = null;
  private hookBannerVariant: 'OVERCHARGE' | 'BOSS' | null = null;
  private tacticalBriefingRemainSec = 0;
  private tacticalBriefingText: string | null = null;
  private isBossStage = false;
  private bossShockwaveCdSec = BOSS_SHOCKWAVE_INTERVAL_SEC;
  private endingCelebration: {
    visible: boolean;
    firstClear: boolean;
    stageCleared: number;
    winsCount: number;
    synergyTriggersTotal: number;
    bonusText: string;
  } | null = null;
  private fullscreenActive = isFullscreenActive();
  private autoFullscreenAttempted = false;

  private camX = 0;
  private camY = 0;
  private readonly targetCamBuf = { x: 0, y: 0 };
  private readonly enemyInputBuf = { x: 0, y: 0 };
  private readonly playerAutoInputBuf = { x: 0, y: 0 };
  private manualOverrideHoldSec = 0;
  private manualControlLocked = false;
  private controlToggleRemainSec = 0;
  private tacticalStance: WagonTacticalStance = 'ESCORT';
  private stanceRingRemainSec = 0;
  private showMinimap = false;
  private lastMatchMvp: MatchMvpEvent | null = null;
  private lastUnlockedTrophyName: string | null = null;
  private cadenceFlashRemainSec = 0;
  private linkBreakFlashRemainSec = 0;
  private hitstopRemainSec = 0;

  private readonly allyCardsBuf: AllyHudCardState[] = SUPPORT_ORDER.map((id) => ({
    id,
    name: SUPPORT_UNIT_SPECS[id].name,
    hp: SUPPORT_UNIT_SPECS[id].baseHp,
    maxHp: SUPPORT_UNIT_SPECS[id].baseHp,
    alive: true,
    respawnRemainSec: 0,
    skillFlashActive: false,
  }));

  private readonly enemyCardsBuf: EnemyEscortHudState[] = Array.from({ length: 4 }, (_, idx) => ({
    id: `enemy_${idx}`,
    name: `적 호위 ${idx + 1}`,
    element: 'SAND',
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnRemainSec: 0,
    isCoreLinkUnit: idx === 0,
  }));

  private readonly renderFrame: ArenaRenderFrame;
  private readonly hudSnapshot: HudSnapshot;
  private readonly cleanups: Array<() => void> = [];
  private currentAmbience: AmbienceId | null = null;

  constructor(rootEl: HTMLElement) {
    const initialSave = this.saveStore.getState();

    this.hud = new ArenaHudOverlay(
      rootEl,
      {
        onStartMatch: () => this.startNewMatch(),
        onRematch: () =>
          this.startNewMatch(
            this.scene === 'MATCH_VICTORY' && this.lastPlayedStage >= FINAL_CAMPAIGN_STAGE
              ? this.lastPlayedStage + 1
              : this.lastPlayedStage
          ),
        onOpenCamp: () => {
          this.openCamp('FORMATION');
          this.hud.triggerCampScoutHighlight();
        },
        onOpenFormation: () => this.openCamp('FORMATION'),
        onOpenUpgrade: () => this.openCamp('WAGON'),
        onLaunchMiniGame: () => this.launchMiniGame(),
        onAmplifyViaAd: () => this.amplifyRewardViaAd(),
        onSelectMap: (mapId) => {
          this.saveStore.getState().setSelectedMapId(mapId);
          this.syncActiveMapFromSelection();
          this.audioManager.playSfx('sfx_manual_lockon');
        },
        onSelectCargo: (cargo) => {
          this.saveStore.getState().setSelectedCargo(cargo);
          this.audioManager.playSfx('sfx_manual_lockon');
          this.syncHudSnapshot();
        },
        onSelectStage: (stage) => {
          this.saveStore.getState().setStageTier(stage);
          this.syncActiveMapFromSelection();
          this.audioManager.playSfx('sfx_manual_lockon');
        },
        onCycleTurret: () => this.input.bufferAction('TURRET_CYCLE'),
        onEquipTurret: (turret) => this.equipTurretType(turret),
        onSetStance: (stance) => this.setTacticalStance(stance),
        onToggleControlMode: () => {
          this.manualControlLocked = !this.manualControlLocked;
          this.controlToggleRemainSec = this.manualControlLocked ? 3.0 : 0;
          if (!this.manualControlLocked) {
            this.input.clearMovement();
            this.manualOverrideHoldSec = 0;
          }
          this.audioManager.playSfx('sfx_manual_lockon');
          this.syncHudSnapshot();
        },
        onActivateFormationCombo: () => {
          if (this.synergySystem.tryActivateFormationCombo(this.playerWagon.getState())) {
            this.audioManager.playSfx('sfx_solar_shield');
            this.audioManager.playSynthCue('synergyChime');
            this.syncHudSnapshot();
          }
        },
        onWagonDash: () => this.input.bufferAction('WAGON_DASH'),
        onCaptainUltimate: () => this.input.bufferAction('CAPTAIN_ULTIMATE'),
        onPauseToggle: () => this.togglePause(),
        onToggleMinimap: () => {
          this.showMinimap = !this.showMinimap;
          this.syncHudSnapshot();
        },
        onQuitToTitle: () => this.quitToTitle(),
        onFullscreenToggle: () => this.handleFullscreenToggle(),
        onAudioChange: (next) => this.handleAudioSettingsChange(next),
        camp: {
          onDepartMatch: () => this.startNewMatch(),
          onCloseCamp: () => this.quitToTitle(),
          onUpgradeArmor: () => this.handleUpgradeAction(() => this.saveStore.getState().upgradeWagonArmor()),
          onUpgradeEngine: () => this.handleUpgradeAction(() => this.saveStore.getState().upgradeWagonEngine()),
          onUpgradeTurret: (type) =>
            this.handleUpgradeAction(() => this.saveStore.getState().upgradeWagonTurret(type)),
          onEquipTurret: (type) =>
            this.handleUpgradeAction(() => {
              const ok = this.saveStore.getState().equipWagonTurret(type);
              if (ok) {
                this.playerWagon.setEquippedTurret(type);
                this.audioManager.playSfx('sfx_turret_switch');
              }
              return ok;
            }),
          onUpgradeHeroLevel: (id) =>
            this.handleUpgradeAction(() => this.saveStore.getState().upgradeCharacterLevel(id)),
          onPromoteHeroStar: (id) =>
            this.handleUpgradeAction(() => this.saveStore.getState().promoteCharacterStar(id)),
          onOpenChest: (tier) => {
            const res = this.saveStore.getState().openRelicChest(tier);
            if (res.opened) this.audioManager.playSfx('sfx_relic_collect');
            this.syncHudSnapshot();
            return res;
          },
          onClaimFreeChest: () =>
            this.handleUpgradeAction(() => this.saveStore.getState().claimFreeSupplyChest()),
          onActivateDiscount: () =>
            this.handleUpgradeAction(() => this.saveStore.getState().activateUpgradeDiscount()),
          onPromoteChestViaAd: (fromTier) => {
            const ok = this.saveStore.getState().promoteChestViaAd(fromTier);
            if (ok) this.audioManager.playSfx('sfx_jafar_mirage');
            this.syncHudSnapshot();
            return ok;
          },
          onMergeChests: (fromTier) =>
            this.handleUpgradeAction(() => this.saveStore.getState().mergeChests(fromTier)),
          onSwapSquadMember: (slotIndex, mercId) =>
            this.handleUpgradeAction(() =>
              this.saveStore.getState().swapActiveSquadMember(slotIndex, mercId)
            ),
          onApplyDeckPreset: (presetId) => {
            this.saveStore.getState().applyDeckPreset(presetId);
            this.audioManager.playSfx('sfx_manual_lockon');
            this.syncHudSnapshot();
          },
          onEquipTrophy: (trophy) =>
            this.handleUpgradeAction(() => this.saveStore.getState().equipWagonTrophy(trophy)),
        },
        miniGame: {
          onClockworkStop: () => {
            this.miniGameManager.stopClockworkNeedle();
            this.audioManager.playSynthCue('clockworkClick');
            this.syncHudSnapshot();
          },
          onClockworkRetryAd: () => {
            if (this.miniGameManager.retryClockworkMissed()) {
              this.saveStore.getState().applyRewardedAdBonus(0, 0);
              this.audioManager.playSfx('sfx_jafar_mirage');
              this.syncHudSnapshot();
            }
          },
          onSupplyMoveDelta: (delta01) => {
            this.miniGameManager.nudgeSupplyWagon(delta01);
            this.syncHudSnapshot();
          },
          onSupplySetX: (x01) => {
            this.miniGameManager.setSupplyWagonX(x01);
            this.syncHudSnapshot();
          },
          onMiragePick: (boxIdx) => {
            const ok = this.miniGameManager.pickMirageBox(boxIdx);
            this.audioManager.playSfx(ok ? 'sfx_relic_collect' : 'sfx_boss_telegraph');
            this.syncHudSnapshot();
          },
          onMirageStop: () => {
            this.miniGameManager.cashOutMirage();
            this.audioManager.playSfx('sfx_trade_coins');
            this.syncHudSnapshot();
          },
          onMirageRescueAd: () => {
            if (this.miniGameManager.rescueMirageWithAd()) {
              this.saveStore.getState().applyRewardedAdBonus(0, 0);
              this.audioManager.playSfx('sfx_jafar_mirage');
              this.syncHudSnapshot();
            }
          },
          onClaimAndExit: () => this.completeMiniGameAndReturn(),
        },
      },
      initialSave.audioSettings
    );

    this.audioManager.applySettings(initialSave.audioSettings);
    this.renderer = new ArenaRenderer(this.hud.canvas, this.assetLoader);
    const initViewSize = this.renderer.getLogicalSize();
    this.input = new InputManager(this.hud.canvas, {
      onPauseToggle: () => this.togglePause(),
      onFullscreenToggle: () => this.handleFullscreenToggle(),
      onCanvasTouch: () => {
        if (this.scene === 'MATCH') {
          this.controlToggleRemainSec = 3.0;
        }
      },
    });
    this.input.setLogicalSize(initViewSize.width, initViewSize.height);
    this.input.bindFloatingJoystick(this.hud.canvas, this.hud.joystickBase, this.hud.joystickKnob);

    const mapSpec = this.resolveSelectedMapSpec();
    this.mapSystem.reset(mapSpec);
    this.squadAI.reset({
      playerWagonX: mapSpec.playerSpawn.x,
      playerWagonY: mapSpec.playerSpawn.y,
      enemyWagonX: mapSpec.enemySpawn.x,
      enemyWagonY: mapSpec.enemySpawn.y,
      playerLevels: initialSave.mercenaries,
      playerGear: initialSave.squadGear,
      stage: initialSave.matchStats.currentStage,
      activeSquadIds: initialSave.activeSquadIds,
    });
    this.synergySystem.reset(initialSave.starTiers, initialSave.activeSquadIds);
    this.synergySystem.configureEnemyStageSynergy(
      mapSpec.id,
      initialSave.matchStats.currentStage,
      this.squadAI.getUnits()
    );
    this.synergySystem.update(
      0,
      this.playerWagon.getState(),
      this.squadAI.getUnits(),
      1.0,
      this.mapSystem
    );
    ArenaMapSystem.clampCamera(
      PLAYER_SPAWN.x,
      PLAYER_SPAWN.y,
      this.targetCamBuf,
      initViewSize.width,
      initViewSize.height
    );
    this.camX = this.targetCamBuf.x;
    this.camY = this.targetCamBuf.y;

    this.renderFrame = {
      mapSpec,
      objective: this.mapSystem.getObjectiveState(),
      playerWagon: this.playerWagon.getState(),
      enemyWagon: this.enemyWagon.getState(),
      units: this.squadAI.getUnits(),
      combat: this.combatSystem,
      synergy: this.synergySystem,
      manualLockTargetId: null,
      camX: this.camX,
      camY: this.camY,
      elapsedSec: 0,
      suddenDeathActive: false,
    };

    this.hudSnapshot = {
      scene: 'BOOT',
      mapId: mapSpec.id,
      mapName: mapSpec.name,
      selectedMapId: initialSave.selectedMapId,
      currentStage: initialSave.matchStats.currentStage,
      remainingMatchSec: MATCH_DURATION_SEC,
      elapsedMatchSec: 0,
      suddenDeathActive: false,
      playerHp: this.playerWagon.getState().hp,
      playerMaxHp: this.playerWagon.getState().maxHp,
      enemyHp: this.enemyWagon.getState().hp,
      enemyMaxHp: this.enemyWagon.getState().maxHp,
      equippedTurret: initialSave.wagon.equippedTurret,
      terrainLabel: getTerrainDisplayLabel('SAND_FLAT'),
      terrainMult: 1.0,
      currentSpeedPx: 0,
      dashCooldownSec: 0,
      dashActive: false,
      ultGauge: 100,
      ultCooldownSec: 0,
      ultActive: false,
      objectiveLabel: mapSpec.centralObjective.label,
      hookBannerText: null,
      hookBannerVariant: null,
      tacticalBriefingText: null,
      tacticalStance: this.tacticalStance,
      controlMode: 'AUTO',
      controlToggleRemainSec: 0,
      comboGauge: this.synergySystem.getModifiers().comboGauge,
      comboActiveRemainSec: this.synergySystem.getModifiers().comboActiveRemainSec,
      soloResonanceActive: this.synergySystem.getModifiers().soloResonanceActive,
      enemyCoreElement: this.synergySystem.getModifiers().enemyCoreElement,
      enemyCoreElements: this.synergySystem.getModifiers().enemyCoreElements,
      enemyLinkName: this.synergySystem.getModifiers().enemyLinkName,
      enemyLinkActive: this.synergySystem.getModifiers().enemyLinkActive,
      enemyLinkBroken: this.synergySystem.getModifiers().enemyLinkBroken,
      fullscreenActive: this.fullscreenActive,
      showMinimap: this.showMinimap,
      allies: this.allyCardsBuf,
      enemies: this.enemyCardsBuf,
      fullSynergyActive: this.synergySystem.getModifiers().fullSynergyActive,
      activeSynergyLinks: this.synergySystem.getLinkActiveMap(),
      wuXingResonanceTier: this.synergySystem.getModifiers().wuXingResonanceTier,
      activeElementPairs: this.synergySystem.getModifiers().activeElementPairs,
      aliveElements: this.synergySystem.getModifiers().aliveElements,
      brokenElements: this.synergySystem.getModifiers().brokenElements,
      activeSquadIds: initialSave.activeSquadIds,
      victoryReward: {
        visible: false,
        won: false,
        elapsedMatchSec: 0,
        playerHp: this.playerWagon.getState().hp,
        playerMaxHp: this.playerWagon.getState().maxHp,
        enemyHp: this.enemyWagon.getState().hp,
        enemyMaxHp: this.enemyWagon.getState().maxHp,
        baseReward: null,
        totalGoldEarned: 0,
        totalGearsEarned: 0,
        pendingMiniGameType: null,
        miniGameCompleted: false,
        miniGameSummary: null,
        adAmplified: false,
      },
      miniGameState: this.miniGameManager.getState(),
      saveState: initialSave,
    };

    this.bindGlobalEvents();
    this.installDebugHook();
  }

  private resolveSelectedMapSpec(): ArenaMapSpec {
    const save = this.saveStore.getState();
    if (save.selectedMapId !== 'AUTO') {
      return getArenaMapById(save.selectedMapId);
    }
    return getArenaMapByStage(save.matchStats.currentStage);
  }

  private syncActiveMapFromSelection(): void {
    const mapSpec = this.resolveSelectedMapSpec();
    this.mapSystem.reset(mapSpec);
    this.renderFrame.mapSpec = mapSpec;
    this.syncHudSnapshot();
  }

  private handleFullscreenToggle(): void {
    this.autoFullscreenAttempted = true;
    void toggleFullscreen().then((active) => {
      this.fullscreenActive = active;
      this.syncViewportDimensions();
      this.syncHudSnapshot();
    });
  }

  private syncViewportDimensions(): void {
    this.renderer.resizeCanvas();
    const sz = this.renderer.getLogicalSize();
    this.input.setLogicalSize(sz.width, sz.height);
    this.hud.updateViewportScale();
  }

  private bindGlobalEvents(): void {
    const unsubFs = subscribeFullscreenChange((active) => {
      this.fullscreenActive = active;
      this.syncViewportDimensions();
      this.syncHudSnapshot();
    });
    this.cleanups.push(unsubFs);

    if (typeof window !== 'undefined') {
      const onResize = () => this.syncViewportDimensions();
      window.addEventListener('resize', onResize);
      this.cleanups.push(() => window.removeEventListener('resize', onResize));
    }

    if (typeof document !== 'undefined') {
      const unlockOnce = (e?: Event) => {
        void this.audioManager.unlockOnUserGesture();
        const target = e?.target as HTMLElement | null;
        if (target?.closest?.('[data-testid="btn-title-fullscreen"]')) {
          this.autoFullscreenAttempted = true;
          return;
        }
        if (!this.autoFullscreenAttempted) {
          this.autoFullscreenAttempted = true;
          void enterFullscreen().then((active) => {
            if (active) {
              this.fullscreenActive = true;
              this.syncViewportDimensions();
              this.syncHudSnapshot();
            }
          });
        }
      };
      document.addEventListener('pointerdown', unlockOnce, { passive: true });
      document.addEventListener('keydown', unlockOnce, { passive: true });

      const onVis = () => {
        const hidden = document.hidden;
        this.audioManager.handleVisibilityChange(hidden);
        if (hidden && this.scene === 'MATCH') {
          this.togglePause(true);
        }
      };
      document.addEventListener('visibilitychange', onVis);

      this.cleanups.push(() => {
        document.removeEventListener('pointerdown', unlockOnce);
        document.removeEventListener('keydown', unlockOnce);
        document.removeEventListener('visibilitychange', onVis);
      });
    }
  }

  private installDebugHook(): void {
    if (typeof window === 'undefined') return;
    window.__SANDWALKER_V3__ = {
      getSnapshot: () => {
        const w = this.playerWagon.getState();
        const ew = this.enemyWagon.getState();
        const save = this.saveStore.getState();
        const visMetrics = this.renderer.getVisualMetrics();
        return {
          scene: this.scene,
          mapId: this.mapSystem.getMapSpec().id,
          playerX: Number(w.x.toFixed(2)),
          playerY: Number(w.y.toFixed(2)),
          playerVx: Number(w.vx.toFixed(2)),
          playerVy: Number(w.vy.toFixed(2)),
          headingRad: Number(w.headingRad.toFixed(3)),
          camX: Number(this.camX.toFixed(2)),
          camY: Number(this.camY.toFixed(2)),
          terrainKind: w.terrainKind,
          terrainMult: w.terrainMult,
          dashCooldownSec: Number(w.dashCooldownSec.toFixed(2)),
          dashActive: w.dashRemainSec > 0,
          ultCooldownSec: Number(w.ultCooldownSec.toFixed(2)),
          ultActive: w.ultActiveSec > 0,
          ultGauge: Number(w.ultGauge.toFixed(1)),
          equippedTurret: w.equippedTurret,
          loadedAssetsCount: this.assetLoader.getSummary().loaded,
          playerWagonHp: Math.ceil(w.hp),
          playerWagonMaxHp: Math.ceil(w.maxHp),
          enemyWagonHp: Math.ceil(ew.hp),
          enemyWagonMaxHp: Math.ceil(ew.maxHp),
          matchElapsedSec: Number(this.matchElapsedSec.toFixed(2)),
          allyAliveCount: this.squadAI.getAliveCount('PLAYER'),
          enemyAliveCount: this.squadAI.getAliveCount('ENEMY'),
          activeProjectiles: this.combatSystem.projectilePool.getActiveCount(),
          manualLockTargetId: this.combatSystem.getManualLockTargetId(),
          suddenDeathActive: this.matchElapsedSec >= SUDDEN_DEATH_START_SEC,
          fullSynergyActive: this.synergySystem.getModifiers().fullSynergyActive,
          activeSynergyCount: this.synergySystem.getModifiers().activeLinkCount,
          synergyTriggersTotal: this.synergySystem.getModifiers().totalTriggersCount,
          activeSynergyBeams: this.synergySystem.beamPool.getActiveCount(),
          gold: save.currencies.gold,
          gears: save.currencies.gears,
          armorLv: save.wagon.armorLv,
          engineLv: save.wagon.engineLv,
          stageTier: save.matchStats.currentStage,
          pendingMiniGameType: this.pendingMiniGameType,
          miniGamePityCount: save.matchStats.consecutiveWinsWithoutMiniGame,
          rewardedAdWatchedCount: save.monetization.totalRewardedWatched,
          isBossStage: this.isBossStage,
          campaignCleared: save.matchStats.campaignCleared,
          bestEndlessStage: save.matchStats.bestEndlessStage,
          autoPilotActive: !this.manualControlLocked && this.manualOverrideHoldSec <= 0,
          controlMode: this.manualControlLocked ? 'MANUAL' : 'AUTO',
          controlToggleVisible:
            this.scene === 'MATCH' && (this.manualControlLocked || this.controlToggleRemainSec > 0),
          tacticalStance: this.tacticalStance,
          tacticalBriefingVisible: this.scene === 'MATCH' && Boolean(this.tacticalBriefingText),
          comboGauge: Number(this.synergySystem.getModifiers().comboGauge.toFixed(1)),
          comboActive: this.synergySystem.getModifiers().comboActiveRemainSec > 0,
          comboCenterX: Number(this.synergySystem.getModifiers().comboCenterX.toFixed(2)),
          comboCenterY: Number(this.synergySystem.getModifiers().comboCenterY.toFixed(2)),
          enemyCoreElement: this.synergySystem.getModifiers().enemyCoreElement,
          enemyCoreElements: [...this.synergySystem.getModifiers().enemyCoreElements],
          enemyScenarioLevel: this.synergySystem.getModifiers().enemyScenarioLevel,
          enemyWagonName: this.synergySystem.getModifiers().enemyWagonName,
          enemyPhase: this.synergySystem.getModifiers().enemyPhase,
          enemyCoreExposedRemainSec: Number(
            this.synergySystem.getModifiers().enemyCoreExposedRemainSec.toFixed(2)
          ),
          enemyEscortsDeadCount: this.synergySystem.getModifiers().enemyEscortsDeadCount,
          enemyLinkRequiredKills: this.synergySystem.getModifiers().enemyLinkRequiredKills,
          enemyLinkActive: this.synergySystem.getModifiers().enemyLinkActive,
          enemyLinkBroken: this.synergySystem.getModifiers().enemyLinkBroken,
          enemyLinkBreakVulnRemainSec: Number(
            this.synergySystem.getModifiers().enemyLinkBreakVulnRemainSec.toFixed(2)
          ),
          highestUnlockedStage: save.matchStats.highestUnlockedStage,
          growthLevelCap: computeGrowthLevelCap(
            save.matchStats.highestUnlockedStage,
            save.matchStats.campaignCleared
          ),
          stanceRingRemainSec: Number(this.stanceRingRemainSec.toFixed(2)),
          showMinimap: this.showMinimap,
          combatTempoScale: COMBAT_TEMPO_SCALE,
          selectedCargo: save.selectedCargo ?? 'NONE',
          primedCadence: this.combatSystem.getPrimedCadenceKind(),
          cadenceWindowOpen: this.combatSystem.getCadenceWindowRemainSec() > 0,
          cadenceShotCount: this.combatSystem.getCadenceShotCount(),
          terrainReactionCount: this.combatSystem.getTerrainReactionCount(),
          bossPartActive: this.combatSystem.getBossDropPart().active,
          hijackRemainSec: Number(this.combatSystem.getHijackRemainSec().toFixed(2)),
          enemyEscortsCount: this.squadAI.getUnits().filter((u) => u.team === 'ENEMY').length,
          mvpHeadline: this.lastMatchMvp?.headline ?? null,
          entityScale: visMetrics.entityScale,
          logicalViewW: visMetrics.logicalW,
          logicalViewH: visMetrics.logicalH,
          activeTracks: visMetrics.activeTracks,
          activeMuzzles: visMetrics.activeMuzzles,
          activeSparks: visMetrics.activeSparks,
          hitstopRemainSec: Number(this.hitstopRemainSec.toFixed(3)),
          zoomPunch: Number(visMetrics.zoomPunch.toFixed(3)),
          activeFloatingTexts: this.combatSystem.floatingTextPool.getActiveCount(),
          activeHealOrbs: this.combatSystem.healOrbPool.getActiveCount(),
          activeBlockWaves: this.combatSystem.blockWavePool.getActiveCount(),
          kitingUnitCount: this.squadAI
            .getUnits()
            .filter((u) => u.alive && u.team === 'PLAYER' && u.isKitingRetreat).length,
          playerSquadVelocities: this.squadAI
            .getUnits()
            .filter((u) => u.alive && u.team === 'PLAYER')
            .map((u) => ({
              id: u.charId,
              vx: Number(u.vx.toFixed(1)),
              vy: Number(u.vy.toFixed(1)),
              desiredX: Number(u.desiredX.toFixed(1)),
              desiredY: Number(u.desiredY.toFixed(1)),
              stanceBoost: u.stanceBoostRemainSec > 0,
            })),
        };
      },
    };
  }

  public async boot(): Promise<void> {
    this.transitionScene('TITLE');
    this.startLoop();

    // Attempt immediate fullscreen on entry (browsers blocking pre-gesture calls enter on 1st gesture).
    void enterFullscreen().then((active) => {
      if (active) {
        this.autoFullscreenAttempted = true;
        this.fullscreenActive = true;
        this.syncViewportDimensions();
        this.syncHudSnapshot();
      }
    });

    // Non-blocking asset preload so title & gameplay remain immediately responsive.
    void this.assetLoader.preloadAll().catch(() => undefined);
    void this.audioManager.preloadCategory('SFX').catch(() => undefined);
  }

  private transitionScene(next: EngineScene): void {
    this.scene = next;
    if (next === 'TITLE') {
      this.audioManager.setDucking(false, 0.25);
      this.audioManager.playBgm('bgm_title_opening', 0.4);
      this.audioManager.setAmbience('amb_desert_wind', 0.35);
      this.currentAmbience = 'amb_desert_wind';
    } else if (next === 'MATCH') {
      const mapSpec = this.mapSystem.getMapSpec();
      this.audioManager.setDucking(false, 0.2);
      const bgm =
        this.isBossStage || this.suddenDeathBgmTriggered
          ? 'bgm_boss_sandworm'
          : MAP_BGM_ID[mapSpec.id];
      this.audioManager.playBgm(bgm, 0.4);
      const amb = MAP_AMBIENCE_ID[mapSpec.id];
      this.audioManager.setAmbience(amb, 0.65);
      this.currentAmbience = amb;
    } else if (next === 'PAUSED') {
      this.audioManager.setDucking(true, 0.2);
    } else if (next === 'CAMP') {
      this.input.clearMovement();
      this.audioManager.setDucking(false, 0.2);
      this.audioManager.playBgm('bgm_oasis_camp', 0.45);
    } else if (next === 'MATCH_VICTORY' || next === 'MATCH_DEFEAT') {
      this.input.clearMovement();
      this.audioManager.setDucking(false, 0.2);
      this.audioManager.playBgm('bgm_oasis_camp', 0.6);
    }
    this.syncHudSnapshot();
  }

  public openCamp(initialTab: CampTabId = 'FORMATION'): void {
    void this.audioManager.unlockOnUserGesture();
    this.hud.setCampTab(initialTab);
    this.transitionScene('CAMP');
  }

  private handleUpgradeAction(fn: () => boolean): boolean {
    const ok = fn();
    if (ok) {
      this.audioManager.playSfx('sfx_upgrade_mech');
    }
    this.syncHudSnapshot();
    return ok;
  }

  public startNewMatch(stageOverride?: number): void {
    void this.audioManager.unlockOnUserGesture();
    const save = this.saveStore.getState();
    const stage = Math.max(1, stageOverride ?? save.matchStats.currentStage);
    const mapSpec =
      save.selectedMapId !== 'AUTO' ? getArenaMapById(save.selectedMapId) : getArenaMapByStage(stage);
    this.lastPlayedStage = stage;
    this.lastMatchReward = null;
    this.lastMatchMvp = null;
    this.lastUnlockedTrophyName = null;
    this.cadenceFlashRemainSec = 0;
    this.linkBreakFlashRemainSec = 0;
    this.hitstopRemainSec = 0;
    this.totalGoldEarned = 0;
    this.totalGearsEarned = 0;
    this.pendingMiniGameType = null;
    this.miniGameCompleted = false;
    this.miniGameSummary = null;
    this.miniGameGoldMult = 1.0;
    this.adAmplified = false;
    this.endingCelebration = null;
    this.isBossStage = stage === FINAL_CAMPAIGN_STAGE;
    this.bossShockwaveCdSec = BOSS_SHOCKWAVE_INTERVAL_SEC;

    this.mapSystem.reset(mapSpec);
    this.renderer.clearParticles();
    this.combatSystem.reset();
    this.input.clearMovement();

    this.playerWagon.reset({
      spawnX: mapSpec.playerSpawn.x,
      spawnY: mapSpec.playerSpawn.y,
      headingRad: 0,
      engineLv: save.wagon.engineLv,
      armorLv: save.wagon.armorLv,
      equippedTurret: save.wagon.equippedTurret,
    });

    const scenarioSpec = getStageScenarioSpec(stage);
    this.enemyWagon.reset({
      spawnX: mapSpec.enemySpawn.x,
      spawnY: mapSpec.enemySpawn.y,
      headingRad: Math.PI,
      engineLv: Math.max(1, stage),
      armorLv: Math.max(1, stage),
      equippedTurret: scenarioSpec.primaryTurret,
      maxHpOverride: computeEnemyScenarioWagonHp(stage),
      defOverride: computeEnemyScenarioWagonDef(stage),
      isEnemy: true,
    });

    this.squadAI.reset({
      playerWagonX: mapSpec.playerSpawn.x,
      playerWagonY: mapSpec.playerSpawn.y,
      enemyWagonX: mapSpec.enemySpawn.x,
      enemyWagonY: mapSpec.enemySpawn.y,
      playerLevels: save.mercenaries,
      playerGear: save.squadGear,
      stage,
      activeSquadIds: save.activeSquadIds,
    });
    this.synergySystem.reset(save.starTiers, save.activeSquadIds);
    this.synergySystem.configureEnemyStageSynergy(mapSpec.id, stage, this.squadAI.getUnits());
    this.synergySystem.update(
      0,
      this.playerWagon.getState(),
      this.squadAI.getUnits(),
      1.0,
      this.mapSystem,
      this.enemyWagon.getState()
    );

    this.matchElapsedSec = 0;
    this.suddenDeathBgmTriggered = false;
    this.manualOverrideHoldSec = 0;
    this.manualControlLocked = false;
    this.controlToggleRemainSec = 0;
    this.tacticalStance = 'ESCORT';
    this.stanceRingRemainSec = 0;
    const enemySpec = getEnemyStageSynergySpec(mapSpec.id, stage);
    const coreMeta = ELEMENT_META[enemySpec.coreElement];
    this.tacticalBriefingRemainSec = 2.2;
    this.tacticalBriefingText = `전술 브리핑: ${coreMeta.icon} Lv.${scenarioSpec.level} ${scenarioSpec.wagonName} (${scenarioSpec.difficultyMult.toFixed(2)}×) · 코어 [${coreMeta.name}] · [${enemySpec.linkName}]`;
    if (stage === 1 && save.matchStats.winsCount === 0) {
      this.openingOverchargeSec = 10.0;
      this.hookBannerRemainSec = 6.0;
      this.hookBannerVariant = 'OVERCHARGE';
      this.hookBannerText =
        '☀ 태양 과충전 발동! (10초간 포탑 연사 +20%) · 적 클릭 시 집중 포화(+25%)';
    } else if (stage === FINAL_CAMPAIGN_STAGE) {
      this.openingOverchargeSec = 0;
      this.hookBannerRemainSec = 5.0;
      this.hookBannerVariant = 'BOSS';
      this.hookBannerText =
        '⚠ 최종 결전: 태초의 아포피스 오행 패왕차 출현! 제단 점령 + 태양 오행진으로 파훼하세요!';
    } else {
      this.openingOverchargeSec = 0;
      this.hookBannerRemainSec = 0;
      this.hookBannerVariant = null;
      this.hookBannerText = null;
    }
    const matchView = this.renderer.getLogicalSize();
    ArenaMapSystem.clampCamera(
      mapSpec.playerSpawn.x,
      mapSpec.playerSpawn.y,
      this.targetCamBuf,
      matchView.width,
      matchView.height
    );
    this.camX = this.targetCamBuf.x;
    this.camY = this.targetCamBuf.y;

    this.audioManager.playSfx('sfx_event_popup');
    this.transitionScene('MATCH');
    this.syncViewportDimensions();
  }

  public togglePause(forcePause?: boolean): void {
    if (this.scene === 'MATCH') {
      this.input.clearMovement();
      this.transitionScene('PAUSED');
    } else if (this.scene === 'PAUSED' && forcePause !== true) {
      this.transitionScene('MATCH');
    }
  }

  public quitToTitle(): void {
    this.input.clearMovement();
    this.transitionScene('TITLE');
  }

  private handleAudioSettingsChange(next: AudioSettingsState): void {
    this.saveStore.getState().setAudioSettings(next);
    this.audioManager.applySettings(next);
    this.hud.syncAudioSettings(next);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (nowMs: number) => {
      const rawDt = Math.max(0, (nowMs - this.lastTimestampMs) / 1000);
      this.lastTimestampMs = nowMs;
      const dt = Math.min(MAX_DT_SEC, rawDt);

      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private update(rawDt: number): void {
    if (this.scene === 'MINIGAME') {
      this.miniGameManager.update(rawDt);
      this.syncHudSnapshot();
      return;
    }

    if (this.scene !== 'MATCH') {
      this.syncHudSnapshot();
      return;
    }

    this.renderer.updateCameraFx(rawDt);

    if (this.hitstopRemainSec > 0) {
      this.hitstopRemainSec = Math.max(0, this.hitstopRemainSec - rawDt);
      this.syncHudSnapshot();
      return;
    }

    this.input.tick(rawDt);
    const dt = rawDt * COMBAT_TEMPO_SCALE;
    this.matchElapsedSec = Math.min(MATCH_DURATION_SEC, this.matchElapsedSec + dt);
    if (this.openingOverchargeSec > 0) {
      this.openingOverchargeSec = Math.max(0, this.openingOverchargeSec - dt);
    }
    if (this.hookBannerRemainSec > 0) {
      this.hookBannerRemainSec = Math.max(0, this.hookBannerRemainSec - dt);
      if (this.hookBannerRemainSec <= 0) {
        this.hookBannerText = null;
        this.hookBannerVariant = null;
      }
    }
    if (this.tacticalBriefingRemainSec > 0) {
      this.tacticalBriefingRemainSec = Math.max(0, this.tacticalBriefingRemainSec - dt);
      if (this.tacticalBriefingRemainSec <= 0) {
        this.tacticalBriefingText = null;
      }
    }
    if (this.stanceRingRemainSec > 0) {
      this.stanceRingRemainSec = Math.max(0, this.stanceRingRemainSec - dt);
    }
    if (this.controlToggleRemainSec > 0) {
      this.controlToggleRemainSec = Math.max(0, this.controlToggleRemainSec - rawDt);
    }
    if (this.cadenceFlashRemainSec > 0) {
      this.cadenceFlashRemainSec = Math.max(0, this.cadenceFlashRemainSec - rawDt);
    }
    if (this.linkBreakFlashRemainSec > 0) {
      this.linkBreakFlashRemainSec = Math.max(0, this.linkBreakFlashRemainSec - rawDt);
    }

    if (!this.suddenDeathBgmTriggered && this.matchElapsedSec >= SUDDEN_DEATH_START_SEC) {
      this.suddenDeathBgmTriggered = true;
      this.audioManager.playBgm('bgm_boss_sandworm', 1.5);
    }

    // Periodic monetization play-time tick (once per 5 seconds to minimize localStorage writes)
    this.adTimerAccumSec += dt;
    if (this.adTimerAccumSec >= 5) {
      this.saveStore.getState().addPlayTimeForAd(this.adTimerAccumSec);
      this.adTimerAccumSec = 0;
    }

    const mv = this.input.getMoveVector();

    // Handle manual target lock-on canvas tap
    const tap = this.input.consumeTap();
    if (tap) {
      const worldX = tap.x + this.camX;
      const worldY = tap.y + this.camY;
      const locked = this.combatSystem.selectManualTargetAtWorld(
        worldX,
        worldY,
        this.enemyWagon.getState(),
        this.squadAI.getUnits()
      );
      if (locked) {
        this.audioManager.playSfx('sfx_manual_lockon');
      }
    }

    // Process buffered actions
    if (this.input.consumeAction('TURRET_CYCLE')) {
      const nextTurret = this.saveStore.getState().cycleWagonTurret();
      this.playerWagon.setEquippedTurret(nextTurret);
      this.combatSystem.onPlayerManualTurretSwitch(nextTurret);
      this.audioManager.playSfx('sfx_turret_switch');
    }
    if (this.input.consumeAction('TURRET_0')) {
      this.equipTurretIndex(0);
    }
    if (this.input.consumeAction('TURRET_1')) {
      this.equipTurretIndex(1);
    }
    if (this.input.consumeAction('TURRET_2')) {
      this.equipTurretIndex(2);
    }
    if (this.input.consumeAction('WAGON_DASH')) {
      if (this.playerWagon.tryDash(mv.x, mv.y)) {
        this.audioManager.playSfx('sfx_overheat_vent');
      }
    }
    if (this.input.consumeAction('CAPTAIN_ULTIMATE')) {
      if (this.playerWagon.tryCaptainUltimate()) {
        this.audioManager.playSfx('sfx_solar_shield');
      }
    }

    // 0. Update 3-Tier Wu Xing Synergy & Auto-trigger [태양 오행진] when charged
    const mapSpecNow = this.mapSystem.getMapSpec();
    const objStateNow = this.mapSystem.getObjectiveState();
    const templeEff =
      mapSpecNow.centralObjective.kind === 'ANCIENT_ALTAR' && objStateNow.owner === 'PLAYER'
        ? 1.5
        : 1.0;
    this.synergySystem.update(
      dt,
      this.playerWagon.getState(),
      this.squadAI.getUnits(),
      templeEff,
      this.mapSystem,
      this.enemyWagon.getState()
    );
    if (this.synergySystem.tryActivateFormationCombo(this.playerWagon.getState())) {
      this.audioManager.playSfx('sfx_solar_shield');
      this.audioManager.playSynthCue('synergyChime');
    }
    const synMods = this.synergySystem.getModifiers();
    if (synMods.triggeredThisFrame) {
      this.audioManager.playSfx('sfx_relic_collect', { gain: 0.32 });
      this.audioManager.playSynthCue('synergyChime');
    }

    // 1. Update Player & Enemy Wagons (Auto-Pilot default + instant manual override, capped speed mult)
    const saveBeforeWagon = this.saveStore.getState();
    const cargoMoveMult =
      CARGO_GAMBIT_SPECS[saveBeforeWagon.selectedCargo ?? 'NONE']?.moveSpeedMult ?? 1.0;
    const effTeamSpeedMult =
      Math.min(
        MAX_MOVE_SPEED_MULT,
        Math.max(synMods.teamSpeedMult, synMods.wuXingSpeedBonusMult)
      ) * cargoMoveMult;
    const hasManualInput = Math.hypot(mv.x, mv.y) > 0.08;
    if (this.manualControlLocked) {
      this.playerWagon.update(dt, mv.x, mv.y, this.mapSystem, effTeamSpeedMult);
    } else if (hasManualInput) {
      this.manualOverrideHoldSec = 0.35;
      this.playerWagon.update(dt, mv.x, mv.y, this.mapSystem, effTeamSpeedMult);
    } else if (this.manualOverrideHoldSec > 0) {
      this.manualOverrideHoldSec = Math.max(0, this.manualOverrideHoldSec - dt);
      this.playerWagon.update(dt, 0, 0, this.mapSystem, effTeamSpeedMult);
    } else if (this.matchElapsedSec < 0.25) {
      this.playerWagon.update(dt, 0, 0, this.mapSystem, effTeamSpeedMult);
    } else {
      this.playerWagon.computeAutoPilotInput(
        {
          enemyWagon: this.enemyWagon.getState(),
          mapSystem: this.mapSystem,
          stance: this.tacticalStance,
          elapsedSec: this.matchElapsedSec,
        },
        this.playerAutoInputBuf
      );
      this.playerWagon.update(
        dt,
        this.playerAutoInputBuf.x,
        this.playerAutoInputBuf.y,
        this.mapSystem,
        effTeamSpeedMult
      );
      const ewNow = this.enemyWagon.getState();
      if (this.playerWagon.shouldAutoDash(ewNow, this.tacticalStance)) {
        const pwNow = this.playerWagon.getState();
        if (this.playerWagon.tryDash(ewNow.x - pwNow.x, ewNow.y - pwNow.y)) {
          this.audioManager.playSfx('sfx_overheat_vent');
        }
      }
    }

    this.squadAI.computeEnemyWagonInput(
      this.enemyWagon.getState(),
      this.playerWagon.getState(),
      this.enemyInputBuf
    );
    this.enemyWagon.update(
      dt,
      this.enemyInputBuf.x,
      this.enemyInputBuf.y,
      this.mapSystem,
      this.combatSystem.isEnemyRooted() ? 0 : Math.min(MAX_MOVE_SPEED_MULT, synMods.enemyMoveSpeedMult)
    );

    const wState = this.playerWagon.getState();
    const ewState = this.enemyWagon.getState();

    // 2. Update 5v5 Squad Tactical AI FSM & Respawns
    this.squadAI.update(
      dt,
      wState,
      ewState,
      this.mapSystem,
      effTeamSpeedMult,
      synMods.liliCooldownReduction,
      {
        playerStance: this.tacticalStance,
        enemyCoreUnitId: synMods.enemyCoreSupportUnitId,
        allyAtkSpeedMult: synMods.comboAllyAtkSpeedMult,
      }
    );

    // 3. Update 5v5 Combat, Projectiles & AoE Skills
    const save = this.saveStore.getState();
    const kasimGear = save.squadGear.kasim;
    const kasimAtkMult =
      (1 + 0.04 * (kasimGear.level - 1)) * getGearStatMultiplier(kasimGear.weaponRarity);
    const combatCtx = {
      playerWagon: this.playerWagon,
      enemyWagon: this.enemyWagon,
      squadAI: this.squadAI,
      mapSystem: this.mapSystem,
      playerTurretLevels: save.wagon.turretLevels,
      stage: this.lastPlayedStage,
      matchElapsedSec: this.matchElapsedSec,
      synergySystem: this.synergySystem,
      kasimAtkMult,
      playerFireRateMult: this.openingOverchargeSec > 0 ? 1.2 : 1.0,
      selectedCargo: save.selectedCargo ?? 'NONE',
    };
    this.combatSystem.update(dt, combatCtx);
    const frameEv = this.combatSystem.getFrameEvents();
    if (frameEv.cadenceShotFired) {
      this.cadenceFlashRemainSec = 0.75;
    }
    if (frameEv.enemyLinkBroken) {
      this.linkBreakFlashRemainSec = 0.85;
      this.renderer.triggerCameraShake(9.5, 0.28);
      this.renderer.triggerZoomPunch(1.03, 0.18);
      this.hitstopRemainSec = Math.max(this.hitstopRemainSec, 0.052);
    }
    if (frameEv.shieldShatteredByPowder) {
      this.renderer.triggerCameraShake(8.0, 0.24);
      this.renderer.triggerZoomPunch(1.025, 0.16);
      this.hitstopRemainSec = Math.max(this.hitstopRemainSec, 0.045);
    }
    if (frameEv.comboActivated) {
      this.renderer.triggerCameraShake(7.5, 0.25);
      this.renderer.triggerZoomPunch(1.03, 0.18);
      this.hitstopRemainSec = Math.max(this.hitstopRemainSec, 0.045);
    }
    if (frameEv.bossPartHijacked) {
      this.renderer.triggerCameraShake(6.5, 0.22);
      this.renderer.triggerZoomPunch(1.025, 0.16);
      this.hitstopRemainSec = Math.max(this.hitstopRemainSec, 0.04);
    }
    if (frameEv.mortarFired) {
      this.renderer.triggerCameraShake(4.0, 0.16);
    }
    if (frameEv.dashKnockback) {
      this.renderer.triggerCameraShake(5.5, 0.18);
    } else if (frameEv.critHit) {
      this.renderer.triggerCameraShake(3.2, 0.12);
    }
    if (this.isBossStage) {
      this.bossShockwaveCdSec -= dt;
      if (this.bossShockwaveCdSec <= 0) {
        this.bossShockwaveCdSec = BOSS_SHOCKWAVE_INTERVAL_SEC;
        this.combatSystem.triggerBossShockwave(
          combatCtx,
          this.matchElapsedSec >= SUDDEN_DEATH_START_SEC
        );
        this.audioManager.playSfx('sfx_boss_telegraph');
      }
    }
    this.dispatchCombatSfx();

    // 4. Update Central Objective
    const playerInObj = this.mapSystem.isPointInCentralObjective(wState.x, wState.y);
    const enemyInObj = this.mapSystem.isPointInCentralObjective(ewState.x, ewState.y);
    this.mapSystem.updateObjective(dt, playerInObj, enemyInObj);

    const objRuntime = this.mapSystem.getObjectiveState();
    const mapSpec = this.mapSystem.getMapSpec();
    if (objRuntime.pulseReady && mapSpec.centralObjective.kind === 'MIRAGE_SPRING') {
      if (playerInObj) {
        this.playerWagon.heal(
          mapSpec.centralObjective.healPerSec * mapSpec.centralObjective.durationSec
        );
      }
      if (enemyInObj) {
        this.enemyWagon.heal(
          mapSpec.centralObjective.healPerSec * mapSpec.centralObjective.durationSec
        );
      }
    }
    if (objRuntime.whirlwindActive && mapSpec.centralObjective.kind === 'ANCIENT_ALTAR') {
      if (playerInObj) {
        this.playerWagon.takeDamage(mapSpec.centralObjective.hazardDps * dt);
      }
      if (enemyInObj) {
        this.enemyWagon.takeDamage(mapSpec.centralObjective.hazardDps * dt);
      }
    }

    // Dynamic terrain ambience adjustment
    const desiredAmb: AmbienceId =
      wState.terrainKind === 'QUICKSAND' ? 'amb_quicksand_rumble' : MAP_AMBIENCE_ID[mapSpec.id];
    if (desiredAmb !== this.currentAmbience) {
      this.currentAmbience = desiredAmb;
      this.audioManager.setAmbience(desiredAmb, wState.terrainKind === 'QUICKSAND' ? 0.85 : 0.6);
    }

    // 5. Smooth clamped camera toward player wagon
    const viewSize = this.renderer.getLogicalSize();
    ArenaMapSystem.clampCamera(
      wState.x,
      wState.y,
      this.targetCamBuf,
      viewSize.width,
      viewSize.height
    );
    const camAlpha = 1 - Math.exp(-CAMERA_LERP_LAMBDA * dt);
    this.camX = Math.max(
      0,
      Math.min(
        ArenaMapSystem.getMaxCameraX(viewSize.width),
        this.camX + (this.targetCamBuf.x - this.camX) * camAlpha
      )
    );
    this.camY = Math.max(
      0,
      Math.min(
        ArenaMapSystem.getMaxCameraY(viewSize.height),
        this.camY + (this.targetCamBuf.y - this.camY) * camAlpha
      )
    );

    this.renderer.updateParticles(
      dt,
      wState,
      this.squadAI.getUnits(),
      ewState,
      this.combatSystem,
      mapSpec
    );

    // 6. Check Victory / Defeat Resolution
    const outcome = this.combatSystem.evaluateOutcome(
      this.playerWagon.getState(),
      this.enemyWagon.getState(),
      this.matchElapsedSec
    );
    if (outcome !== 'ONGOING') {
      const won = outcome === 'MATCH_VICTORY';
      const saveNow = this.saveStore.getState();
      const pwEnd = this.playerWagon.getState();
      const playerHpRatio = pwEnd.maxHp > 0 ? pwEnd.hp / pwEnd.maxHp : 0;
      const harunBonusMult = won && saveNow.activeSquadIds.includes('harun') ? 1.15 : 1.0;
      const reward = saveNow.settleMatchReward(won, harunBonusMult, this.lastPlayedStage, {
        cargo: saveNow.selectedCargo ?? 'NONE',
        playerHpRatio,
      });
      this.lastMatchReward = reward;
      this.lastMatchMvp = this.combatSystem.getMvpEvent();
      this.totalGoldEarned = reward.gold;
      this.totalGearsEarned = reward.gears;

      if (won) {
        const unlockedNow = saveNow.unlockTrophiesForStage(this.lastPlayedStage);
        this.lastUnlockedTrophyName =
          unlockedNow.length > 0 ? WAGON_TROPHY_SPECS[unlockedNow[0]].name : null;
        const postSave = this.saveStore.getState();
        if (this.lastPlayedStage >= FINAL_CAMPAIGN_STAGE) {
          const clearRes = postSave.recordCampaignClear(this.lastPlayedStage);
          if (this.lastPlayedStage === FINAL_CAMPAIGN_STAGE) {
            const latestStats = this.saveStore.getState().matchStats;
            this.endingCelebration = {
              visible: true,
              firstClear: clearRes.firstClear,
              stageCleared: this.lastPlayedStage,
              winsCount: latestStats.winsCount,
              synergyTriggersTotal: this.synergySystem.getModifiers().totalTriggersCount,
              bonusText: clearRes.firstClear
                ? '최초 정복 특전: 전설 유물 상자 +1 · 금화 +1,000 · 태엽 +10'
                : `신전 재정복 완료! 최고 무한 스테이지: S${latestStats.bestEndlessStage}`,
            };
          }
        }
        const trigger = evaluateMiniGameTrigger(
          postSave.matchStats.consecutiveWinsWithoutMiniGame,
          postSave.matchStats.lastMiniGameType,
          Math.random(),
          Math.random()
        );
        postSave.updateMiniGamePity(
          trigger.nextPityCount,
          trigger.type ?? postSave.matchStats.lastMiniGameType
        );
        this.pendingMiniGameType = trigger.type;
      }

      this.audioManager.playSfx(won ? 'sfx_relic_collect' : 'sfx_boss_telegraph');
      this.transitionScene(outcome);
      return;
    }

    this.syncHudSnapshot();
  }

  private dispatchCombatSfx(): void {
    const ev = this.combatSystem.getFrameEvents();
    if (ev.harpoonFired) this.audioManager.playSfx('sfx_turret_harpoon');
    if (ev.laserFired) this.audioManager.playSfx('sfx_turret_laser');
    if (ev.mortarFired) this.audioManager.playSfx('sfx_turret_mortar');
    if (ev.dashKnockback || ev.enemyLinkBroken) this.audioManager.playSfx('sfx_golden_counter');
    if (ev.critHit || ev.armorBreakHit) this.audioManager.playSfx('sfx_enemy_hit_crit');
    if (ev.healCast) this.audioManager.playSfx('sfx_solar_shield', { gain: 0.35 });
  }

  private equipTurretIndex(idx: number): void {
    const target = WAGON_TURRET_ORDER[idx];
    if (!target) return;
    this.equipTurretType(target);
  }

  private equipTurretType(target: WagonTurretType): void {
    if (this.saveStore.getState().equipWagonTurret(target)) {
      this.playerWagon.setEquippedTurret(target);
      if (this.scene === 'MATCH') {
        this.combatSystem.onPlayerManualTurretSwitch(target);
      }
      this.audioManager.playSfx('sfx_turret_switch');
      this.syncHudSnapshot();
    }
  }

  private setTacticalStance(stance: WagonTacticalStance): void {
    const changed = this.tacticalStance !== stance;
    this.tacticalStance = stance;
    this.stanceRingRemainSec = 0.8;
    const pw = this.playerWagon.getState();
    const ew = this.enemyWagon.getState();
    this.squadAI.onPlayerStanceChanged(stance, pw, ew);
    if (stance === 'CHARGE') {
      if (this.playerWagon.tryDash(ew.x - pw.x, ew.y - pw.y)) {
        this.audioManager.playSfx('sfx_overheat_vent');
      }
    }
    if (changed) {
      this.audioManager.playSfx('sfx_manual_lockon');
    }
    this.syncHudSnapshot();
  }

  private syncHudSnapshot(): void {
    const save = this.saveStore.getState();
    const mapSpec = this.mapSystem.getMapSpec();
    const w = this.playerWagon.getState();
    const ew = this.enemyWagon.getState();
    const suddenDeathActive = this.matchElapsedSec >= SUDDEN_DEATH_START_SEC;

    const units = this.squadAI.getUnits();
    const synModsNow = this.synergySystem.getModifiers();
    let cardIdx = 0;
    let enemyCardIdx = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.team === 'PLAYER' && cardIdx < this.allyCardsBuf.length) {
        const card = this.allyCardsBuf[cardIdx];
        card.id = u.charId;
        card.name = u.name;
        card.hp = u.hp;
        card.maxHp = u.maxHp;
        card.alive = u.alive;
        card.respawnRemainSec = u.respawnTimerSec;
        card.skillFlashActive = u.skillFlashRemainSec > 0;
        cardIdx += 1;
      } else if (u.team === 'ENEMY' && enemyCardIdx < this.enemyCardsBuf.length) {
        const eCard = this.enemyCardsBuf[enemyCardIdx];
        eCard.id = u.id;
        eCard.name = u.name;
        eCard.element = u.element;
        eCard.hp = u.hp;
        eCard.maxHp = u.maxHp;
        eCard.alive = u.alive;
        eCard.respawnRemainSec = u.respawnTimerSec;
        eCard.isCoreLinkUnit = u.id === synModsNow.enemyCoreSupportUnitId;
        enemyCardIdx += 1;
      }
    }

    const displayStage =
      this.scene === 'TITLE' || this.scene === 'CAMP' || this.scene === 'BOOT'
        ? save.matchStats.currentStage
        : this.lastPlayedStage;

    this.hudSnapshot.scene = this.scene;
    this.hudSnapshot.mapId = mapSpec.id;
    this.hudSnapshot.mapName = mapSpec.name;
    this.hudSnapshot.selectedMapId = save.selectedMapId;
    this.hudSnapshot.currentStage = displayStage;
    this.hudSnapshot.remainingMatchSec = Math.max(0, MATCH_DURATION_SEC - this.matchElapsedSec);
    this.hudSnapshot.elapsedMatchSec = this.matchElapsedSec;
    this.hudSnapshot.suddenDeathActive = suddenDeathActive;
    this.hudSnapshot.playerHp = w.hp;
    this.hudSnapshot.playerMaxHp = w.maxHp;
    this.hudSnapshot.enemyHp = ew.hp;
    this.hudSnapshot.enemyMaxHp = ew.maxHp;
    this.hudSnapshot.equippedTurret = w.equippedTurret;
    this.hudSnapshot.terrainLabel = getTerrainDisplayLabel(w.terrainKind);
    this.hudSnapshot.terrainMult = w.terrainMult;
    this.hudSnapshot.currentSpeedPx = Math.hypot(w.vx, w.vy);
    this.hudSnapshot.dashCooldownSec = w.dashCooldownSec;
    this.hudSnapshot.dashActive = w.dashRemainSec > 0;
    this.hudSnapshot.ultGauge = w.ultGauge;
    this.hudSnapshot.ultCooldownSec = w.ultCooldownSec;
    this.hudSnapshot.ultActive = w.ultActiveSec > 0;
    this.hudSnapshot.objectiveLabel = mapSpec.centralObjective.label;
    this.hudSnapshot.hookBannerText = this.hookBannerText;
    this.hudSnapshot.hookBannerVariant = this.hookBannerVariant;
    this.hudSnapshot.tacticalBriefingText = this.tacticalBriefingText;
    this.hudSnapshot.tacticalStance = this.tacticalStance;
    this.hudSnapshot.controlMode = this.manualControlLocked ? 'MANUAL' : 'AUTO';
    this.hudSnapshot.controlToggleRemainSec = this.controlToggleRemainSec;
    this.hudSnapshot.selectedCargo = save.selectedCargo ?? 'NONE';
    const primedKind = this.combatSystem.getPrimedCadenceKind();
    this.hudSnapshot.primedCadenceLabel = primedKind ? TURRET_CADENCE_SPECS[primedKind].name : null;
    this.hudSnapshot.hijackRemainSec = this.combatSystem.getHijackRemainSec();
    this.hudSnapshot.fullscreenActive = this.fullscreenActive;
    this.hudSnapshot.showMinimap = this.showMinimap;
    this.hudSnapshot.comboGauge = synModsNow.comboGauge;
    this.hudSnapshot.comboActiveRemainSec = synModsNow.comboActiveRemainSec;
    this.hudSnapshot.soloResonanceActive = synModsNow.soloResonanceActive;
    this.hudSnapshot.enemyCoreElement = synModsNow.enemyCoreElement;
    this.hudSnapshot.enemyCoreElements = synModsNow.enemyCoreElements;
    this.hudSnapshot.enemyLinkName = synModsNow.enemyLinkName;
    this.hudSnapshot.enemyLinkActive = synModsNow.enemyLinkActive;
    this.hudSnapshot.enemyLinkBroken = synModsNow.enemyLinkBroken;
    this.hudSnapshot.fullSynergyActive = synModsNow.fullSynergyActive;
    this.hudSnapshot.activeSynergyLinks = this.synergySystem.getLinkActiveMap();
    this.hudSnapshot.wuXingResonanceTier = synModsNow.wuXingResonanceTier;
    this.hudSnapshot.activeElementPairs = synModsNow.activeElementPairs;
    this.hudSnapshot.aliveElements = synModsNow.aliveElements;
    this.hudSnapshot.brokenElements = synModsNow.brokenElements;
    this.hudSnapshot.activeSquadIds = save.activeSquadIds;
    let defeatDiagnosis: HudSnapshot['victoryReward']['defeatDiagnosis'] = null;
    if (this.scene === 'MATCH_DEFEAT') {
      const hasFullWuXing = synModsNow.wuXingResonanceTier >= 5;
      const turretCounter =
        computeMultiCoreCounterMult(
          TURRET_ELEMENT_MAP[w.equippedTurret],
          synModsNow.enemyCoreElements
        ) > 1.0;
      const slot1Id = save.activeSquadIds[0];
      const slot1El = slot1Id ? CHARACTER_ELEMENT_MAP[slot1Id] : null;
      const resonanceCounter =
        (slot1El === 'WIND' || slot1El === 'OASIS') &&
        computeMultiCoreCounterMult(slot1El, synModsNow.enemyCoreElements) > 1.0;
      const hasCounterStrategy = turretCounter || resonanceCounter;

      if (!hasFullWuXing || !hasCounterStrategy) {
        const coreLabels = synModsNow.enemyCoreElements
          .map((el) => ELEMENT_META[el].name)
          .join('·');
        const detailText = !hasCounterStrategy
          ? `적 마차 [${coreLabels}] 코어 방어력이 높았습니다 · 오행도 '상극 보기'에서 유리한 상극 속성을 탐색해 보세요.`
          : '5원소 완전 상생(5/5)이 비어 있어 효율이 저하되었습니다 · 편성에서 5속성 균형을 맞춰 보세요.';
        defeatDiagnosis = {
          tier: 'STRATEGY_MISSING',
          headline: '1차 단서: 오행 상생·상극 조합 탐색',
          detail: detailText,
          actionLabel: '출전 편성 바로가기',
        };
      } else {
        const enemyRemainPct = Math.max(
          1,
          Math.round((ew.hp / Math.max(1, ew.maxHp)) * 100)
        );
        defeatDiagnosis = {
          tier: 'POWER_GAP',
          headline: '2차 진단: 전략 충족 · 기본 스펙 부족',
          detail: `상생 조합 완벽! 적 마차 잔여 HP ${enemyRemainPct}% — 장갑/포탑 강화 시 클리어 유력`,
          actionLabel: '정비소 강화 바로가기',
        };
      }
    }

    this.hudSnapshot.victoryReward = {
      visible: this.scene === 'MATCH_VICTORY' || this.scene === 'MATCH_DEFEAT',
      won: this.scene === 'MATCH_VICTORY',
      elapsedMatchSec: this.matchElapsedSec,
      playerHp: w.hp,
      playerMaxHp: w.maxHp,
      enemyHp: ew.hp,
      enemyMaxHp: ew.maxHp,
      baseReward: this.lastMatchReward,
      totalGoldEarned: this.totalGoldEarned,
      totalGearsEarned: this.totalGearsEarned,
      pendingMiniGameType: this.pendingMiniGameType,
      miniGameCompleted: this.miniGameCompleted,
      miniGameSummary: this.miniGameSummary,
      adAmplified: this.adAmplified,
      endingCelebration: this.endingCelebration,
      defeatDiagnosis,
      mvpBriefing: this.lastMatchMvp,
      unlockedTrophyName: this.lastUnlockedTrophyName,
    };
    this.hudSnapshot.miniGameState = this.miniGameManager.getState();
    this.hudSnapshot.saveState = save;

    this.hud.update(this.hudSnapshot);
  }

  public launchMiniGame(): void {
    if (!this.pendingMiniGameType || this.miniGameCompleted) return;
    this.miniGameManager.startSession(this.pendingMiniGameType);
    this.audioManager.playSfx('sfx_event_popup');
    this.transitionScene('MINIGAME');
  }

  public completeMiniGameAndReturn(): void {
    const res = this.miniGameManager.getState().result;
    if (res && this.lastMatchReward && !this.miniGameCompleted) {
      const bonus = this.saveStore.getState().applyMiniGameBonus(this.lastMatchReward, res);
      this.totalGoldEarned += bonus.addedGold;
      this.totalGearsEarned += bonus.addedGears;
      this.miniGameGoldMult = res.goldMult;
      this.miniGameCompleted = true;
      this.miniGameSummary = res.summary;
    }
    this.audioManager.playSfx('sfx_relic_collect');
    this.transitionScene('MATCH_VICTORY');
  }

  public amplifyRewardViaAd(): void {
    if (this.adAmplified || !this.lastMatchReward) return;
    const targetMult = computeAmplifiedMultiplier(
      this.miniGameGoldMult,
      this.miniGameCompleted,
      true
    );
    const catchBonusGold = this.miniGameCompleted
      ? (this.miniGameManager.getState().result?.bonusGold ?? 0)
      : 0;
    const targetTotalGold =
      Math.floor(this.lastMatchReward.gold * targetMult) + catchBonusGold;
    const extraGold = Math.max(0, targetTotalGold - this.totalGoldEarned);
    const extraGears = Math.max(
      1,
      Math.floor(this.lastMatchReward.gears * (this.miniGameCompleted ? 0.5 : 1.0))
    );

    this.saveStore.getState().applyRewardedAdBonus(extraGold, extraGears);
    this.totalGoldEarned += extraGold;
    this.totalGearsEarned += extraGears;
    this.adAmplified = true;
    this.audioManager.playSfx('sfx_jafar_mirage');
    this.syncHudSnapshot();
  }

  private render(): void {
    this.renderFrame.mapSpec = this.mapSystem.getMapSpec();
    this.renderFrame.objective = this.mapSystem.getObjectiveState();
    this.renderFrame.playerWagon = this.playerWagon.getState();
    this.renderFrame.enemyWagon = this.enemyWagon.getState();
    this.renderFrame.units = this.squadAI.getUnits();
    this.renderFrame.manualLockTargetId = this.combatSystem.getManualLockTargetId();
    this.renderFrame.camX = this.camX;
    this.renderFrame.camY = this.camY;
    this.renderFrame.elapsedSec = this.matchElapsedSec;
    this.renderFrame.suddenDeathActive = this.matchElapsedSec >= SUDDEN_DEATH_START_SEC;
    this.renderFrame.stage = this.lastPlayedStage;
    this.renderFrame.isBossStage = this.isBossStage;
    this.renderFrame.showMinimap = this.showMinimap;
    const save = this.saveStore.getState();
    this.renderFrame.tacticalStance = this.tacticalStance;
    this.renderFrame.stanceRingRemainSec = this.stanceRingRemainSec;
    this.renderFrame.selectedCargo = save.selectedCargo ?? 'NONE';
    this.renderFrame.equippedTrophy = save.equippedTrophy ?? 'NONE';
    this.renderFrame.cadenceFlashRemainSec = this.cadenceFlashRemainSec;
    this.renderFrame.linkBreakFlashRemainSec = this.linkBreakFlashRemainSec;

    this.renderer.render(this.renderFrame);
  }

  public destroy(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
    this.input.destroy();
    this.hud.destroy();
    this.audioManager.destroy();
  }
}
