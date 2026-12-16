import {
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  MATCH_DURATION_SEC,
  SUDDEN_DEATH_START_SEC,
  WAGON_HITBOX_H,
  WAGON_HITBOX_W,
} from '@/data/arenaMapData';
import {
  BOSS_SHOCKWAVE_DAMAGE,
  BOSS_SHOCKWAVE_RADIUS_PX,
  ENDGAME_BASE_TURRET_SCALE,
  LILI_WAGON_HEAL_EFFICIENCY,
  MANUAL_LOCKON_DAMAGE_MULT,
  MAX_FIRE_RATE_MULT,
  PROJECTILE_SPEED_SCALE,
  SUDDEN_DEATH_DAMAGE_MULT,
  SUPPORT_UNIT_DAMAGE_TAKEN_MULT,
  TURRET_ELEMENT_MAP,
  TURRET_VS_UNIT_DAMAGE_MULT,
  WAGON_FLOAT_TEXT_BATCH_SEC,
  WAGON_TURRET_COMBAT_SPECS,
  WEAK_MARK_DURATION_SEC,
  WEAK_MARK_SERA_CRIT_MULT,
  WEAK_MARK_SERA_PEN,
  computeElementCounterMult,
  computeMultiCoreCounterMult,
  getEnemyTurretAtkScale,
  getStageEnemyScout,
  getStageScenarioSpec,
  type ElementType,
  type TeamSide,
} from '@/data/rosterSynergyData';
import type { WagonTurretType } from '@/data/saveStore';
import {
  TERRAIN_REACTION_SPECS,
  TURRET_CADENCE_COOLDOWN_SEC,
  TURRET_CADENCE_SPECS,
  TURRET_CADENCE_WINDOW_SEC,
  computeMatchMvpHeadline,
  evaluateTurretCadence,
  type MatchMvpEvent,
  type TerrainReactionKind,
  type TurretCadenceKind,
} from '@/data/tacticalDifferentiatorsData';
import { ObjectPool, type Poolable } from '@/core/ObjectPool';
import { ArenaMapSystem } from './ArenaMapSystem';
import {
  ENEMY_WAGON_TARGET_ID,
  PLAYER_WAGON_TARGET_ID,
  SquadAISystem,
  type SupportUnitState,
} from './SquadAISystem';
import type { SynergySystem } from './SynergySystem';
import type { WagonController, WagonState } from './WagonController';

export type ProjectileKind =
  | 'HARPOON'
  | 'LASER'
  | 'MORTAR'
  | 'SERA_ARROW'
  | 'ZARA_ORB'
  | 'HARUN_BOMB'
  | 'AZIZ_BOLT';

export interface ArenaProjectile extends Poolable {
  team: TeamSide;
  kind: ProjectileKind;
  element: ElementType;
  resonanceElement: ElementType | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  atk: number;
  turretMult: number;
  synergyMult: number;
  armorPen: number;
  critMult: number;
  lockOnMult: number;
  splashRadius: number;
  blocksOnObstacle: boolean;
  appliesWeakMark: boolean;
  cadenceKind: TurretCadenceKind | null;
  lifeSec: number;
  colorHex: string;
  trailX: [number, number, number, number];
  trailY: [number, number, number, number];
  trailCount: number;
}

export interface CombatMuzzleVfxEvent {
  x: number;
  y: number;
  angleRad: number;
  colorHex: string;
}

export interface CombatImpactVfxEvent {
  x: number;
  y: number;
  colorHex: string;
  intensity: number;
  isHeatWave: boolean;
}

export type AoeKind =
  | 'TAREK_SHOCKWAVE'
  | 'ZARA_SANDSTORM'
  | 'LILI_HEAL_WAVE'
  | 'MORTAR_BLAST'
  | 'BOSS_SHOCKWAVE'
  | 'AZIZ_BARRIER'
  | 'HARUN_MINE'
  | 'CHILL_FIELD'
  | 'SOLAR_BEAM_LINE'
  | 'VORTEX_ZONE'
  | 'SEISMIC_LINE'
  | 'STEAM_SMOKE'
  | 'GLASSIFIED_TRAP'
  | 'SAND_VORTEX';

export interface ArenaAoeEffect extends Poolable {
  kind: AoeKind;
  team: TeamSide;
  element: ElementType;
  x: number;
  y: number;
  endX: number;
  endY: number;
  radius: number;
  remainSec: number;
  maxDurationSec: number;
  tickAccumSec: number;
  tickIntervalSec: number;
  tickDamage: number;
  colorHex: string;
}

export interface HealOrbVfx extends Poolable {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  remainSec: number;
  maxDurationSec: number;
  colorHex: string;
}

export interface ShieldBlockWaveVfx extends Poolable {
  x: number;
  y: number;
  angleRad: number;
  radius: number;
  remainSec: number;
  maxDurationSec: number;
  colorHex: string;
}

export interface FloatingDamageText extends Poolable {
  x: number;
  y: number;
  vy: number;
  text: string;
  colorHex: string;
  remainSec: number;
  maxDurationSec: number;
  isCrit: boolean;
}

export interface CombatFrameEvents {
  harpoonFired: boolean;
  laserFired: boolean;
  mortarFired: boolean;
  critHit: boolean;
  healCast: boolean;
  dashKnockback: boolean;
  unitDied: boolean;
  wagonHit: boolean;
  armorBreakHit: boolean;
  enemyLinkBroken: boolean;
  pairSkillTriggered: boolean;
  comboActivated: boolean;
  terrainReactionTriggered: boolean;
  cadenceShotFired: boolean;
  bossPartDropped: boolean;
  bossPartHijacked: boolean;
}

export interface BossDropPartState {
  active: boolean;
  x: number;
  y: number;
  remainSec: number;
  patternKind: 'FLAME_WAVE' | 'SHOCK_RING';
}

export interface DamageFormulaInput {
  atk: number;
  turretMult?: number;
  synergyMult?: number;
  targetDef: number;
  armorPen?: number;
  critMult?: number;
  suddenDeathMult?: number;
  lockOnMult?: number;
  counterMult?: number;
}

/**
 * Pure PRD v3.1 Combat Damage Formula (with 5-Element Wu Xing Counter):
 * D_final = max(1, floor((ATK * M_turret * M_synergy - DEF * (1 - P_pen)) * C_crit * M_sudden * M_lock * M_counter))
 */
export function computeArenaDamage(input: DamageFormulaInput): number {
  const turretMult = input.turretMult ?? 1.0;
  const synergyMult = input.synergyMult ?? 1.0;
  const armorPen = Math.max(0, Math.min(1, input.armorPen ?? 0));
  const critMult = input.critMult ?? 1.0;
  const suddenMult = input.suddenDeathMult ?? 1.0;
  const lockOnMult = input.lockOnMult ?? 1.0;
  const counterMult = input.counterMult ?? 1.0;

  const raw = input.atk * turretMult * synergyMult - input.targetDef * (1 - armorPen);
  return Math.max(1, Math.floor(raw * critMult * suddenMult * lockOnMult * counterMult));
}

export type MatchOutcome = 'ONGOING' | 'MATCH_VICTORY' | 'MATCH_DEFEAT';

function createProjectile(): ArenaProjectile {
  return {
    active: false,
    team: 'PLAYER',
    kind: 'HARPOON',
    element: 'STEEL',
    resonanceElement: null,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 5,
    atk: 10,
    turretMult: 1,
    synergyMult: 1,
    armorPen: 0,
    critMult: 1,
    lockOnMult: 1,
    splashRadius: 0,
    blocksOnObstacle: true,
    appliesWeakMark: false,
    cadenceKind: null,
    lifeSec: 0,
    colorHex: '#facc15',
    trailX: [0, 0, 0, 0],
    trailY: [0, 0, 0, 0],
    trailCount: 0,
  };
}

function resetProjectile(p: ArenaProjectile): void {
  p.active = false;
  p.resonanceElement = null;
  p.lifeSec = 0;
  p.splashRadius = 0;
  p.appliesWeakMark = false;
  p.cadenceKind = null;
  p.trailCount = 0;
}

function createAoeEffect(): ArenaAoeEffect {
  return {
    active: false,
    kind: 'ZARA_SANDSTORM',
    team: 'PLAYER',
    element: 'WIND',
    x: 0,
    y: 0,
    endX: 0,
    endY: 0,
    radius: 60,
    remainSec: 0,
    maxDurationSec: 1,
    tickAccumSec: 0,
    tickIntervalSec: 0.75,
    tickDamage: 0,
    colorHex: '#a855f7',
  };
}

function resetAoeEffect(a: ArenaAoeEffect): void {
  a.active = false;
  a.remainSec = 0;
  a.tickAccumSec = 0;
  a.tickDamage = 0;
  a.endX = 0;
  a.endY = 0;
}

function createFloatingText(): FloatingDamageText {
  return {
    active: false,
    x: 0,
    y: 0,
    vy: -28,
    text: '',
    colorHex: '#ffffff',
    remainSec: 0,
    maxDurationSec: 0.65,
    isCrit: false,
  };
}

function resetFloatingText(ft: FloatingDamageText): void {
  ft.active = false;
  ft.remainSec = 0;
  ft.text = '';
  ft.isCrit = false;
}

function createHealOrbVfx(): HealOrbVfx {
  return {
    active: false,
    startX: 0,
    startY: 0,
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    remainSec: 0,
    maxDurationSec: 0.32,
    colorHex: '#4ade80',
  };
}

function resetHealOrbVfx(orb: HealOrbVfx): void {
  orb.active = false;
  orb.remainSec = 0;
}

function createBlockWaveVfx(): ShieldBlockWaveVfx {
  return {
    active: false,
    x: 0,
    y: 0,
    angleRad: 0,
    radius: 34,
    remainSec: 0,
    maxDurationSec: 0.35,
    colorHex: '#fbbf24',
  };
}

function resetBlockWaveVfx(w: ShieldBlockWaveVfx): void {
  w.active = false;
  w.remainSec = 0;
}

export interface CombatStepContext {
  playerWagon: WagonController;
  enemyWagon: WagonController;
  squadAI: SquadAISystem;
  mapSystem: ArenaMapSystem;
  playerTurretLevels: Record<WagonTurretType, number>;
  stage: number;
  matchElapsedSec: number;
  synergySystem?: SynergySystem;
  kasimAtkMult?: number;
  playerSynergyMult?: number;
  playerFireRateMult?: number;
}

/**
 * Pure 5v5 Arena Combat System using fixed ObjectPools (zero DOM/Canvas/Audio refs).
 */
export class ArenaCombatSystem {
  public readonly projectilePool = new ObjectPool<ArenaProjectile>(
    160,
    createProjectile,
    resetProjectile
  );
  public readonly aoePool = new ObjectPool<ArenaAoeEffect>(24, createAoeEffect, resetAoeEffect);
  public readonly floatingTextPool = new ObjectPool<FloatingDamageText>(
    40,
    createFloatingText,
    resetFloatingText
  );
  public readonly healOrbPool = new ObjectPool<HealOrbVfx>(
    16,
    createHealOrbVfx,
    resetHealOrbVfx
  );
  public readonly blockWavePool = new ObjectPool<ShieldBlockWaveVfx>(
    12,
    createBlockWaveVfx,
    resetBlockWaveVfx
  );

  private readonly events: CombatFrameEvents = {
    harpoonFired: false,
    laserFired: false,
    mortarFired: false,
    critHit: false,
    healCast: false,
    dashKnockback: false,
    unitDied: false,
    wagonHit: false,
    armorBreakHit: false,
    enemyLinkBroken: false,
    pairSkillTriggered: false,
    comboActivated: false,
    terrainReactionTriggered: false,
    cadenceShotFired: false,
    bossPartDropped: false,
    bossPartHijacked: false,
  };

  private playerTurretCdSec = 0.2;
  private enemyTurretCdSec = 0.35;
  private manualLockTargetId: string | null = null;
  private ultFocusTargetId: string | null = null;
  private ultPulseRemainSec = 0;
  private readonly dashHitImmunity = new Map<string, number>();
  private gimmickTimerSec = 0;
  private secondaryGimmickTimerSec = 0;
  private turretRotateTimerSec = 0;
  private lv1HalfHpShockwaveFired = false;
  private lv8PendingStrikeSec = 0;
  private lv8StrikeX = 0;
  private lv8StrikeY = 0;
  private phase2Announced = false;
  private phase2Toggle = false;
  private burnTickAccumSec = 0;
  private playerWagonBatchDmg = 0;
  private playerWagonBatchTimerSec = 0;
  private enemyWagonBatchDmg = 0;
  private enemyWagonBatchTimerSec = 0;

  // Phase 2 v4.0 Tactical Differentiator States (Zero-GC pre-allocated)
  private steamSmokeCdSec = 0;
  private glassTrapCdSec = 0;
  private sandVortexCdSec = 0;
  private enemyRootRemainSec = 0;
  private enemyMoltenDefShredRemainSec = 0;
  private lastPlayerTurretFired: WagonTurretType | null = null;
  private cadenceWindowRemainSec = 0;
  private cadenceCooldownSec = 0;
  private primedCadenceKind: TurretCadenceKind | null = null;
  private hijackBuffRemainSec = 0;
  private hijackPulseCdSec = 0;
  private readonly bossDropPart: BossDropPartState = {
    active: false,
    x: 0,
    y: 0,
    remainSec: 0,
    patternKind: 'FLAME_WAVE',
  };
  private mvpLinkBreakerName: string | null = null;
  private mvpLinkBreakSec: number | null = null;
  private mvpTerrainReactionCount = 0;
  private mvpLastTerrainLabel: string | null = null;
  private mvpCadenceShotCount = 0;
  private mvpBossPartHijackCount = 0;
  private readonly mvpHeroDamage = new Map<string, number>();

  private readonly vfxMuzzles: CombatMuzzleVfxEvent[] = Array.from({ length: 8 }, () => ({
    x: 0,
    y: 0,
    angleRad: 0,
    colorHex: '#facc15',
  }));
  private vfxMuzzleCount = 0;
  private readonly vfxImpacts: CombatImpactVfxEvent[] = Array.from({ length: 16 }, () => ({
    x: 0,
    y: 0,
    colorHex: '#facc15',
    intensity: 1,
    isHeatWave: false,
  }));
  private vfxImpactCount = 0;

  public reset(): void {
    this.projectilePool.releaseAll();
    this.aoePool.releaseAll();
    this.floatingTextPool.releaseAll();
    this.healOrbPool.releaseAll();
    this.blockWavePool.releaseAll();
    this.playerTurretCdSec = 0.15;
    this.enemyTurretCdSec = 0.4;
    this.manualLockTargetId = null;
    this.ultFocusTargetId = null;
    this.ultPulseRemainSec = 0;
    this.dashHitImmunity.clear();
    this.gimmickTimerSec = 0;
    this.secondaryGimmickTimerSec = 0;
    this.turretRotateTimerSec = 0;
    this.lv1HalfHpShockwaveFired = false;
    this.lv8PendingStrikeSec = 0;
    this.lv8StrikeX = 0;
    this.lv8StrikeY = 0;
    this.phase2Announced = false;
    this.phase2Toggle = false;
    this.burnTickAccumSec = 0;
    this.playerWagonBatchDmg = 0;
    this.playerWagonBatchTimerSec = 0;
    this.enemyWagonBatchDmg = 0;
    this.enemyWagonBatchTimerSec = 0;
    this.steamSmokeCdSec = 0;
    this.glassTrapCdSec = 0;
    this.sandVortexCdSec = 0;
    this.enemyRootRemainSec = 0;
    this.enemyMoltenDefShredRemainSec = 0;
    this.lastPlayerTurretFired = null;
    this.cadenceWindowRemainSec = 0;
    this.cadenceCooldownSec = 0;
    this.primedCadenceKind = null;
    this.hijackBuffRemainSec = 0;
    this.hijackPulseCdSec = 0;
    this.bossDropPart.active = false;
    this.bossDropPart.remainSec = 0;
    this.mvpLinkBreakerName = null;
    this.mvpLinkBreakSec = null;
    this.mvpTerrainReactionCount = 0;
    this.mvpLastTerrainLabel = null;
    this.mvpCadenceShotCount = 0;
    this.mvpBossPartHijackCount = 0;
    this.mvpHeroDamage.clear();
    this.vfxMuzzleCount = 0;
    this.vfxImpactCount = 0;
    this.clearEvents();
  }

  public getFrameMuzzles(): readonly CombatMuzzleVfxEvent[] {
    return this.vfxMuzzles;
  }

  public getFrameMuzzleCount(): number {
    return this.vfxMuzzleCount;
  }

  public getFrameImpacts(): readonly CombatImpactVfxEvent[] {
    return this.vfxImpacts;
  }

  public getFrameImpactCount(): number {
    return this.vfxImpactCount;
  }

  private pushMuzzleEvent(x: number, y: number, angleRad: number, colorHex: string): void {
    if (this.vfxMuzzleCount >= this.vfxMuzzles.length) return;
    const slot = this.vfxMuzzles[this.vfxMuzzleCount++];
    slot.x = x;
    slot.y = y;
    slot.angleRad = angleRad;
    slot.colorHex = colorHex;
  }

  private pushImpactEvent(
    x: number,
    y: number,
    colorHex: string,
    intensity = 1,
    isHeatWave = false
  ): void {
    if (this.vfxImpactCount >= this.vfxImpacts.length) return;
    const slot = this.vfxImpacts[this.vfxImpactCount++];
    slot.x = x;
    slot.y = y;
    slot.colorHex = colorHex;
    slot.intensity = intensity;
    slot.isHeatWave = isHeatWave;
  }

  public onPlayerManualTurretSwitch(nextTurret: WagonTurretType): TurretCadenceKind | null {
    if (this.cadenceCooldownSec > 0 || this.cadenceWindowRemainSec <= 0) {
      return null;
    }
    const spec = evaluateTurretCadence(this.lastPlayerTurretFired, nextTurret);
    if (!spec) {
      return null;
    }
    this.primedCadenceKind = spec.kind;
    this.playerTurretCdSec = Math.min(this.playerTurretCdSec, 0.08);
    return spec.kind;
  }

  public getPrimedCadenceKind(): TurretCadenceKind | null {
    return this.primedCadenceKind;
  }

  public getCadenceCooldownSec(): number {
    return this.cadenceCooldownSec;
  }

  public getCadenceWindowRemainSec(): number {
    return this.cadenceWindowRemainSec;
  }

  public isEnemyRooted(): boolean {
    return this.enemyRootRemainSec > 0;
  }

  public getBossDropPart(): Readonly<BossDropPartState> {
    return this.bossDropPart;
  }

  public getHijackRemainSec(): number {
    return this.hijackBuffRemainSec;
  }

  public getTerrainReactionCount(): number {
    return this.mvpTerrainReactionCount;
  }

  public getCadenceShotCount(): number {
    return this.mvpCadenceShotCount;
  }

  public getMvpEvent(): MatchMvpEvent {
    let topDamagerName: string | null = null;
    let topDamageAmount = 0;
    this.mvpHeroDamage.forEach((dmg, name) => {
      if (dmg > topDamageAmount) {
        topDamageAmount = dmg;
        topDamagerName = name;
      }
    });
    return computeMatchMvpHeadline({
      linkBreakerName: this.mvpLinkBreakerName,
      linkBreakSec: this.mvpLinkBreakSec,
      terrainReactionCount: this.mvpTerrainReactionCount,
      lastTerrainLabel: this.mvpLastTerrainLabel,
      cadenceShotCount: this.mvpCadenceShotCount,
      bossPartHijackCount: this.mvpBossPartHijackCount,
      topDamagerName,
      topDamageAmount,
    });
  }

  public getManualLockTargetId(): string | null {
    return this.manualLockTargetId;
  }

  public clearManualLockTarget(): void {
    this.manualLockTargetId = null;
  }

  public triggerCaptainUltFocus(
    enemyWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[],
    playerWagon?: Readonly<WagonState>
  ): string {
    let targetId = ENEMY_WAGON_TARGET_ID;
    if (this.manualLockTargetId) {
      if (this.manualLockTargetId === ENEMY_WAGON_TARGET_ID && enemyWagon.hp > 0) {
        targetId = ENEMY_WAGON_TARGET_ID;
      } else {
        const locked = units.find((u) => u.id === this.manualLockTargetId && u.alive && u.team === 'ENEMY');
        if (locked) targetId = locked.id;
      }
    }
    if (targetId === ENEMY_WAGON_TARGET_ID && playerWagon) {
      let bestDistSq = 280 * 280;
      for (let i = 0; i < units.length; i++) {
        const foe = units[i];
        if (!foe.alive || foe.team !== 'ENEMY') continue;
        const dSq = (foe.x - playerWagon.x) ** 2 + (foe.y - playerWagon.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          targetId = foe.id;
        }
      }
    }
    this.ultFocusTargetId = targetId;
    this.ultPulseRemainSec = 0.45;
    return targetId;
  }

  public getUltFocusTargetId(): string | null {
    return this.ultFocusTargetId;
  }

  public getUltPulseRemainSec(): number {
    return this.ultPulseRemainSec;
  }

  public getFrameEvents(): Readonly<CombatFrameEvents> {
    return this.events;
  }

  private clearEvents(): void {
    this.events.harpoonFired = false;
    this.events.laserFired = false;
    this.events.mortarFired = false;
    this.events.critHit = false;
    this.events.healCast = false;
    this.events.dashKnockback = false;
    this.events.unitDied = false;
    this.events.wagonHit = false;
    this.events.armorBreakHit = false;
    this.events.enemyLinkBroken = false;
    this.events.pairSkillTriggered = false;
    this.events.comboActivated = false;
    this.events.terrainReactionTriggered = false;
    this.events.cadenceShotFired = false;
    this.events.bossPartDropped = false;
    this.events.bossPartHijacked = false;
    this.vfxMuzzleCount = 0;
    this.vfxImpactCount = 0;
  }

  public selectManualTargetAtWorld(
    worldX: number,
    worldY: number,
    enemyWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[]
  ): string | null {
    const hitRadius = 64;
    let bestId: string | null = null;
    let bestDistSq = hitRadius * hitRadius;

    const ewDx = enemyWagon.x - worldX;
    const ewDy = enemyWagon.y - worldY;
    const ewDistSq = ewDx * ewDx + ewDy * ewDy;
    if (ewDistSq <= bestDistSq) {
      bestDistSq = ewDistSq;
      bestId = ENEMY_WAGON_TARGET_ID;
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== 'ENEMY') continue;
      const dx = u.x - worldX;
      const dy = u.y - worldY;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = u.id;
      }
    }

    this.manualLockTargetId = bestId;
    return bestId;
  }

  public update(dtSec: number, ctx: CombatStepContext): void {
    this.clearEvents();
    if (dtSec <= 0) return;

    const suddenDeathActive = ctx.matchElapsedSec >= SUDDEN_DEATH_START_SEC;
    const playerWState = ctx.playerWagon.getState();
    const enemyWState = ctx.enemyWagon.getState();
    const units = ctx.squadAI.getMutableUnits();

    // Track Captain Ult focus target & converge pulse timer
    if (this.ultPulseRemainSec > 0) {
      this.ultPulseRemainSec = Math.max(0, this.ultPulseRemainSec - dtSec);
    }
    if (playerWState.ultActiveSec <= 0) {
      this.ultFocusTargetId = null;
      this.ultPulseRemainSec = 0;
    } else if (this.ultFocusTargetId && this.ultFocusTargetId !== ENEMY_WAGON_TARGET_ID) {
      const focusedUnit = ctx.squadAI.getUnitById(this.ultFocusTargetId);
      if (!focusedUnit || !focusedUnit.alive) {
        this.ultFocusTargetId = ENEMY_WAGON_TARGET_ID;
        this.ultPulseRemainSec = 0.45;
      }
    } else if (!this.ultFocusTargetId) {
      this.ultFocusTargetId = this.manualLockTargetId ?? ENEMY_WAGON_TARGET_ID;
    }

    // Clear manual lock-on if target died
    if (this.manualLockTargetId && this.manualLockTargetId !== ENEMY_WAGON_TARGET_ID) {
      const lockedUnit = ctx.squadAI.getUnitById(this.manualLockTargetId);
      if (!lockedUnit || !lockedUnit.alive) {
        this.manualLockTargetId = null;
      }
    }

    // Decay dash collision immunity & v4.0 tactical cooldowns
    this.dashHitImmunity.forEach((rem, key) => {
      const next = rem - dtSec;
      if (next <= 0) this.dashHitImmunity.delete(key);
      else this.dashHitImmunity.set(key, next);
    });
    if (this.steamSmokeCdSec > 0) this.steamSmokeCdSec = Math.max(0, this.steamSmokeCdSec - dtSec);
    if (this.glassTrapCdSec > 0) this.glassTrapCdSec = Math.max(0, this.glassTrapCdSec - dtSec);
    if (this.sandVortexCdSec > 0) this.sandVortexCdSec = Math.max(0, this.sandVortexCdSec - dtSec);
    if (this.enemyRootRemainSec > 0) {
      this.enemyRootRemainSec = Math.max(0, this.enemyRootRemainSec - dtSec);
    }
    if (this.enemyMoltenDefShredRemainSec > 0) {
      this.enemyMoltenDefShredRemainSec = Math.max(0, this.enemyMoltenDefShredRemainSec - dtSec);
    }
    if (this.cadenceWindowRemainSec > 0) {
      this.cadenceWindowRemainSec = Math.max(0, this.cadenceWindowRemainSec - dtSec);
    }
    if (this.cadenceCooldownSec > 0) {
      this.cadenceCooldownSec = Math.max(0, this.cadenceCooldownSec - dtSec);
    }
    this.updateBossDropAndHijack(dtSec, ctx, suddenDeathActive);

    // 1. Player & Enemy Wagon Turret Auto-Fire
    const synMods = ctx.synergySystem?.getModifiers();
    const windSunBonus = synMods?.activeElementPairs.WIND_SUN ? 1.18 : 1.0;
    const comboAtkSpd = synMods?.comboAllyAtkSpeedMult ?? 1.0;
    const pFireRate = Math.min(
      MAX_FIRE_RATE_MULT,
      (playerWState.ultActiveSec > 0 ? 1.35 : 1.0) *
        (synMods?.kasimFireRateMult ?? 1.0) *
        windSunBonus *
        comboAtkSpd *
        (ctx.playerFireRateMult ?? 1.0)
    );
    this.playerTurretCdSec = Math.max(0, this.playerTurretCdSec - dtSec * pFireRate);
    if (this.playerTurretCdSec <= 0) {
      this.tryFireWagonTurret('PLAYER', ctx);
    }

    // 1b. Tier-2 Pair Link Automatic Skill Execution
    if (synMods?.recentPairSkillTrigger) {
      this.processPairSkillTrigger(synMods.recentPairSkillTrigger, ctx);
    }

    const eFireRate = Math.min(
      MAX_FIRE_RATE_MULT,
      (enemyWState.ultActiveSec > 0 ? 1.35 : 1.0) * (synMods?.enemyFireRateMult ?? 1.0)
    );
    this.enemyTurretCdSec = Math.max(0, this.enemyTurretCdSec - dtSec * eFireRate);
    if (this.enemyTurretCdSec <= 0 && enemyWState.stunRemainSec <= 0) {
      this.tryFireWagonTurret('ENEMY', ctx);
    }

    // 1c. 10-Stage Enemy Scenario Gimmicks & Burn DoT Processing
    this.processEnemyScenarioGimmicks(dtSec, ctx, suddenDeathActive);
    this.processBurnEffects(dtSec, ctx, units);

    // 2. Player Wagon Dash Knockback
    if (playerWState.dashRemainSec > 0) {
      this.processDashKnockback(ctx, units, suddenDeathActive);
    }

    // 3. Support Units Basic Attacks & Auto Skills
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.stunRemainSec > 0) continue;
      this.processUnitActions(u, ctx, suddenDeathActive);
    }

    // 4. Advance & Collide Pooled Projectiles
    this.updateProjectiles(dtSec, ctx, suddenDeathActive);

    // 5. Advance & Tick Pooled AoE Zones
    this.updateAoeEffects(dtSec, ctx, suddenDeathActive);

    // 6. Advance Floating Damage Texts & Diegetic Healing Orbs / Shield Waves
    this.floatingTextPool.forEachActive((ft) => {
      ft.remainSec -= dtSec;
      if (ft.remainSec <= 0) {
        this.floatingTextPool.release(ft);
        return;
      }
      ft.y += ft.vy * dtSec;
    });

    this.healOrbPool.forEachActive((orb) => {
      orb.remainSec -= dtSec;
      if (orb.remainSec <= 0) {
        this.healOrbPool.release(orb);
        return;
      }
      const p = orb.maxDurationSec > 0 ? Math.max(0, Math.min(1, 1 - orb.remainSec / orb.maxDurationSec)) : 1;
      orb.x = orb.startX + (orb.targetX - orb.startX) * p;
      orb.y = orb.startY + (orb.targetY - orb.startY) * p - Math.sin(p * Math.PI) * 18;
    });

    this.blockWavePool.forEachActive((w) => {
      w.remainSec -= dtSec;
      if (w.remainSec <= 0) {
        this.blockWavePool.release(w);
      }
    });

    this.tickAndFlushWagonDamageBatch(dtSec, playerWState, enemyWState);
  }

  private tryFireWagonTurret(team: TeamSide, ctx: CombatStepContext): void {
    const isPlayer = team === 'PLAYER';
    const shooterWagon = isPlayer ? ctx.playerWagon.getState() : ctx.enemyWagon.getState();
    const foeWagon = isPlayer ? ctx.enemyWagon.getState() : ctx.playerWagon.getState();
    const spec = WAGON_TURRET_COMBAT_SPECS[shooterWagon.equippedTurret];
    const units = ctx.squadAI.getUnits();

    let targetX = foeWagon.x;
    let targetY = foeWagon.y;
    let found = false;
    let isLocked = false;

    if (isPlayer && this.manualLockTargetId) {
      if (this.manualLockTargetId === ENEMY_WAGON_TARGET_ID) {
        const d = Math.hypot(foeWagon.x - shooterWagon.x, foeWagon.y - shooterWagon.y);
        if (d <= spec.rangePx + 45) {
          targetX = foeWagon.x;
          targetY = foeWagon.y;
          found = true;
          isLocked = true;
        }
      } else {
        const locked = ctx.squadAI.getUnitById(this.manualLockTargetId);
        if (locked && locked.alive) {
          const d = Math.hypot(locked.x - shooterWagon.x, locked.y - shooterWagon.y);
          if (d <= spec.rangePx + 45) {
            targetX = locked.x;
            targetY = locked.y;
            found = true;
            isLocked = true;
          }
        }
      }
    }

    if (!found) {
      const ewDistSq =
        (foeWagon.x - shooterWagon.x) ** 2 + (foeWagon.y - shooterWagon.y) ** 2;

      // Captain Ultimate prioritizes opposing wagon up to +80px extended range
      if (
        shooterWagon.ultActiveSec > 0 &&
        ewDistSq <= (spec.rangePx + 80) * (spec.rangePx + 80)
      ) {
        targetX = foeWagon.x;
        targetY = foeWagon.y;
        found = true;
      } else {
        let bestDistSq = spec.rangePx * spec.rangePx;
        if (ewDistSq <= bestDistSq) {
          targetX = foeWagon.x;
          targetY = foeWagon.y;
          bestDistSq = ewDistSq;
          found = true;
        }

        // Enemy turret prioritizes Player Wagon once inside range so Iron Escort & caravan sustain matter
        if (isPlayer || !found) {
          for (let i = 0; i < units.length; i++) {
            const u = units[i];
            if (!u.alive || u.team === team) continue;
            const dSq = (u.x - shooterWagon.x) ** 2 + (u.y - shooterWagon.y) ** 2;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              targetX = u.x;
              targetY = u.y;
              found = true;
            }
          }
        }
      }
    }

    if (!found) return;

    const dx = targetX - shooterWagon.x;
    const dy = targetY - shooterWagon.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const synMods = ctx.synergySystem?.getModifiers();
    const turretLv = isPlayer ? ctx.playerTurretLevels[shooterWagon.equippedTurret] ?? 1 : ctx.stage;
    const atkRaw = spec.atk + (Math.max(1, turretLv) - 1) * spec.atkPerLv;
    const kasimMult = isPlayer ? Math.max(1.0, ctx.kasimAtkMult ?? 1.0) : 1.0;
    const soloKasimMult = isPlayer && synMods?.soloResonanceActive.kasim ? 1.15 : 1.0;
    const scenarioSpec = getStageScenarioSpec(ctx.stage);
    const enemyShieldAtkMult = !isPlayer && shooterWagon.shieldHp > 0 ? 1.2 : 1.0;
    const enemyLinkAtkMult = !isPlayer
      ? (synMods?.enemyWagonAtkMult ?? 1.0) *
        enemyShieldAtkMult *
        (1 + (scenarioSpec.difficultyMult - 1) * 0.16)
      : 1.0;
    const enemyScale = !isPlayer
      ? Math.max(ENDGAME_BASE_TURRET_SCALE, getEnemyTurretAtkScale(Math.min(10, ctx.stage)))
      : 1.0;
    let atkScaled = isPlayer
      ? atkRaw * kasimMult * soloKasimMult
      : atkRaw * enemyScale * enemyLinkAtkMult;

    let activeCadence: TurretCadenceKind | null = null;
    if (isPlayer) {
      this.lastPlayerTurretFired = shooterWagon.equippedTurret;
      this.cadenceWindowRemainSec = TURRET_CADENCE_WINDOW_SEC;
      if (this.primedCadenceKind) {
        activeCadence = this.primedCadenceKind;
        const cSpec = TURRET_CADENCE_SPECS[activeCadence];
        atkScaled *= cSpec.damageMult;
        this.primedCadenceKind = null;
        this.cadenceCooldownSec = TURRET_CADENCE_COOLDOWN_SEC;
        this.mvpCadenceShotCount += 1;
        this.events.cadenceShotFired = true;
        this.spawnFloatingText(
          shooterWagon.x,
          shooterWagon.y - 54,
          `⚡ ${cSpec.name}!`,
          cSpec.colorHex,
          true
        );
      }
    }

    const proj = this.projectilePool.acquire();
    if (!proj) return;

    proj.team = team;
    proj.kind = shooterWagon.equippedTurret;
    proj.element = isPlayer
      ? TURRET_ELEMENT_MAP[shooterWagon.equippedTurret]
      : synMods?.enemyCoreElement ?? getStageEnemyScout(ctx.stage).leaderElement;
    if (isPlayer) {
      const slot1 = units.find((u) => u.team === 'PLAYER');
      proj.resonanceElement =
        slot1 && (slot1.element === 'WIND' || slot1.element === 'OASIS') ? slot1.element : null;
    } else {
      proj.resonanceElement = null;
    }
    proj.x = shooterWagon.x + (dx / dist) * 18;
    proj.y = shooterWagon.y + (dy / dist) * 18;
    proj.vx = (dx / dist) * spec.projSpeed;
    proj.vy = (dy / dist) * spec.projSpeed;
    proj.trailCount = 0;
    this.pushMuzzleEvent(proj.x, proj.y, Math.atan2(dy, dx), activeCadence ? TURRET_CADENCE_SPECS[activeCadence].colorHex : spec.colorHex);
    proj.radius = spec.type === 'MORTAR' ? 8 : spec.type === 'LASER' ? 4 : 6;
    proj.atk = atkScaled;
    proj.turretMult = 1.0;
    const teamAtkMult = synMods ? Math.max(synMods.teamAtkMult, synMods.wuXingAtkBonusMult) : 1.0;
    const sunSandBonus = isPlayer && synMods?.activeElementPairs.SUN_SAND ? 1.1 : 1.0;
    proj.synergyMult = isPlayer ? teamAtkMult * sunSandBonus * (ctx.playerSynergyMult ?? 1.0) : 1.0;
    proj.armorPen = Math.min(0.85, spec.armorPen + (!isPlayer ? synMods?.enemyArmorPenBonus ?? 0 : 0));
    proj.critMult =
      !isPlayer &&
      synMods &&
      synMods.enemyCritChanceBonus > 0 &&
      Math.random() < synMods.enemyCritChanceBonus
        ? synMods.enemyCritDmgMult
        : 1.0;
    proj.lockOnMult = isLocked ? MANUAL_LOCKON_DAMAGE_MULT : 1.0;
    proj.splashRadius = spec.splashRadius;
    proj.blocksOnObstacle = spec.blocksOnObstacle;
    proj.appliesWeakMark = false;
    proj.cadenceKind = activeCadence;
    proj.lifeSec = (spec.rangePx + 60) / spec.projSpeed;
    proj.colorHex = activeCadence ? TURRET_CADENCE_SPECS[activeCadence].colorHex : spec.colorHex;

    if (isPlayer) {
      this.playerTurretCdSec = spec.cooldownSec;
      ctx.playerWagon.addUltGauge(synMods?.activeElementPairs.SUN_SAND ? 4 : 3);
    } else {
      this.enemyTurretCdSec = spec.cooldownSec;
    }

    if (spec.type === 'HARPOON') this.events.harpoonFired = true;
    else if (spec.type === 'LASER') this.events.laserFired = true;
    else this.events.mortarFired = true;
  }

  private processDashKnockback(
    ctx: CombatStepContext,
    units: SupportUnitState[],
    suddenDeathActive: boolean
  ): void {
    const playerWagon = ctx.playerWagon;
    const enemyWagon = ctx.enemyWagon;
    const pw = playerWagon.getState();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== 'ENEMY') continue;
      if ((this.dashHitImmunity.get(u.id) ?? 0) > 0) continue;

      const dx = u.x - pw.x;
      const dy = u.y - pw.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 44) {
        this.dashHitImmunity.set(u.id, 0.45);
        const pushDist = 64;
        const nx = dist > 1 ? dx / dist : Math.cos(pw.headingRad);
        const ny = dist > 1 ? dy / dist : Math.sin(pw.headingRad);
        u.x += nx * pushDist;
        u.y += ny * pushDist;
        this.damageUnit(u, 38, false, ctx);
        this.events.dashKnockback = true;
      }
    }

    const ew = enemyWagon.getState();
    if ((this.dashHitImmunity.get(ENEMY_WAGON_TARGET_ID) ?? 0) <= 0) {
      const dx = ew.x - pw.x;
      const dy = ew.y - pw.y;
      if (Math.hypot(dx, dy) <= 56) {
        this.dashHitImmunity.set(ENEMY_WAGON_TARGET_ID, 0.45);
        const dmg = 45 * (suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0);
        this.damageWagon(enemyWagon, dmg, false, 'ENEMY', ctx);
        this.events.dashKnockback = true;
      }
    }
  }

  private processUnitActions(
    u: SupportUnitState,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const isPlayer = u.team === 'PLAYER';
    const ownWagonCtrl = isPlayer ? ctx.playerWagon : ctx.enemyWagon;
    const foeWagonCtrl = isPlayer ? ctx.enemyWagon : ctx.playerWagon;
    const ownWagon = ownWagonCtrl.getState();
    const foeWagon = foeWagonCtrl.getState();
    const units = ctx.squadAI.getMutableUnits();
    const synMods = ctx.synergySystem?.getModifiers();
    const teamAtkMult = isPlayer ? synMods?.teamAtkMult ?? 1.0 : 1.0;
    const synergyMult = teamAtkMult * (isPlayer ? ctx.playerSynergyMult ?? 1.0 : 1.0);

    // Healer AI (Lili) handles heal basic & skill wave
    if (u.archetype === 'HEALER') {
      const pairCdr = isPlayer && synMods?.activeElementPairs.STEEL_OASIS ? 0.85 : 1.0;
      const soloHealMult = isPlayer && synMods?.soloResonanceActive.lili ? 1.2 : 1.0;
      const shieldAmp =
        (isPlayer ? synMods?.liliShieldAmpMult ?? 1.0 : 1.0) *
        (isPlayer && synMods?.activeElementPairs.SAND_STEEL ? 1.2 : 1.0);
      if (u.skillTimerSec <= 0) {
        u.skillTimerSec = u.skillCooldownSec * pairCdr;
        this.castLiliHealWave(
          u,
          ownWagonCtrl,
          units,
          Math.round(65 * soloHealMult),
          Math.round(55 * shieldAmp),
          ctx
        );
        return;
      }
      if (u.attackTimerSec <= 0) {
        u.attackTimerSec = u.attackCooldownSec;
        this.castLiliHealWave(u, ownWagonCtrl, units, Math.round(u.atk * 1.4 * soloHealMult), 0, ctx);
      }
      return;
    }

    const enemyDefMult = !isPlayer
      ? 1.0
      : 1 -
        Math.min(
          0.65,
          (synMods?.comboEnemyDefReduction ?? 0) + (synMods?.enemyLinkBreakDefReduction ?? 0)
        );
    const enemyCoreEl = synMods?.enemyCoreElement ?? getStageEnemyScout(ctx.stage).leaderElement;

    // Resolve target coordinates (enemy unit or opposing wagon)
    let targetUnit: SupportUnitState | null = null;
    if (
      u.targetId &&
      u.targetId !== ENEMY_WAGON_TARGET_ID &&
      u.targetId !== PLAYER_WAGON_TARGET_ID
    ) {
      const cand = ctx.squadAI.getUnitById(u.targetId);
      if (cand && cand.alive && cand.team !== u.team) {
        targetUnit = cand;
      }
    }

    const tx = targetUnit ? targetUnit.x : foeWagon.x;
    const ty = targetUnit ? targetUnit.y : foeWagon.y;
    const dx = tx - u.x;
    const dy = ty - u.y;
    const dist = Math.hypot(dx, dy);
    const effectiveRange = u.attackRangePx + (targetUnit ? targetUnit.radius : 32);

    if (u.archetype === 'TANK') {
      // Tarek Shield Shockwave Skill
      if (u.skillTimerSec <= 0 && (dist <= 95 || this.hasNearbyEnemy(u, units, 95))) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        this.spawnAoeEffect('TAREK_SHOCKWAVE', u.team, u.element, u.x, u.y, 85, 0.35, 0, '#d97706');
        this.spawnBlockWave(u.x, u.y, Math.atan2(dy, dx), 38, '#fbbf24');
        let tauntedAny = false;
        for (let j = 0; j < units.length; j++) {
          const foe = units[j];
          if (!foe.alive || foe.team === u.team) continue;
          if ((foe.x - u.x) ** 2 + (foe.y - u.y) ** 2 <= 90 * 90) {
            foe.tauntRemainSec = 1.5;
            foe.tauntSourceId = u.id;
            foe.slowRemainSec = 2.5;
            tauntedAny = true;
            const dmg = computeArenaDamage({
              atk: u.atk * 1.35,
              synergyMult,
              targetDef: foe.def,
            });
            this.damageUnit(foe, dmg, false, ctx);
          }
        }
        if ((foeWagon.x - u.x) ** 2 + (foeWagon.y - u.y) ** 2 <= 105 * 105) {
          const wDmg = computeArenaDamage({
            atk: u.atk * 1.35,
            synergyMult,
            targetDef: foeWagon.def,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
          });
          this.damageWagon(foeWagonCtrl, wDmg, false, isPlayer ? 'ENEMY' : 'PLAYER', ctx);
        }
        if (isPlayer && tauntedAny && ctx.synergySystem) {
          ctx.synergySystem.onTarekAbsorbOrTaunt(u, ctx.squadAI.getUnitById('player_lili'));
        }
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = Math.atan2(dy, dx);
        if (targetUnit) {
          const dmg = computeArenaDamage({
            atk: u.atk,
            synergyMult,
            targetDef: targetUnit.def * enemyDefMult,
          });
          this.damageUnit(targetUnit, dmg, false, ctx);
        } else {
          const counterMult = isPlayer
            ? computeMultiCoreCounterMult(u.element, synMods?.enemyCoreElements ?? [enemyCoreEl])
            : 1.0;
          const dmg = computeArenaDamage({
            atk: u.atk,
            synergyMult,
            targetDef: foeWagon.def * enemyDefMult,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            counterMult,
          });
          this.damageWagon(
            foeWagonCtrl,
            dmg,
            false,
            isPlayer ? 'ENEMY' : 'PLAYER',
            ctx,
            counterMult > 1.0,
            u.x,
            u.y,
            u.element,
            u
          );
        }
      }
      return;
    }

    if (u.archetype === 'SNIPER') {
      if (u.isKitingRetreat) {
        return;
      }
      const targetMarked = targetUnit
        ? targetUnit.weakMarkRemainSec > 0
        : foeWagon.weakMarkRemainSec > 0;
      const soloSeraCrit = isPlayer && synMods?.soloResonanceActive.sera ? 1.25 : 1.0;
      const baseAngle = Math.atan2(dy, dx);

      if (u.skillTimerSec <= 0 && dist <= effectiveRange + 30) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        u.facingRad = baseAngle;
        const offsets = [-0.08, 0, 0.08];
        for (const off of offsets) {
          this.spawnSeraArrow(u, baseAngle + off, synergyMult, targetMarked, 1.2 * soloSeraCrit);
        }
        return;
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange + 20) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = baseAngle;
        this.spawnSeraArrow(
          u,
          baseAngle,
          synergyMult,
          targetMarked,
          (targetUnit ? 1.0 : 1.2) * soloSeraCrit
        );
      }
      return;
    }

    if (u.archetype === 'MAGE') {
      if (u.isKitingRetreat) {
        return;
      }
      const windOasisMult = isPlayer && synMods?.activeElementPairs.OASIS_WIND ? 1.2 : 1.0;
      const soloZaraMult = isPlayer && synMods?.soloResonanceActive.zara ? 1.15 : 1.0;
      const radiusMult = (isPlayer ? synMods?.zaraAoeRadiusMult ?? 1.0 : 1.0) * windOasisMult;
      const skillDmgMult =
        (isPlayer ? synMods?.zaraSkillDmgMult ?? 1.0 : 1.0) * windOasisMult * soloZaraMult;
      if (u.skillTimerSec <= 0 && dist <= effectiveRange + 35) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        u.facingRad = Math.atan2(dy, dx);
        this.spawnAoeEffect(
          'ZARA_SANDSTORM',
          u.team,
          u.element,
          tx,
          ty,
          Math.round(75 * radiusMult),
          3.0,
          Math.max(8, Math.round(u.atk * 0.65 * synergyMult * skillDmgMult)),
          '#9333ea'
        );
        if (u.team === 'PLAYER') {
          const obj = ctx.mapSystem.getMapSpec().centralObjective;
          if (Math.hypot(tx - obj.x, ty - obj.y) <= obj.radius + 75) {
            this.tryTriggerTerrainReaction('SAND_VORTEX', obj.x, obj.y, ctx);
          }
        }
        return;
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange + 20) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = Math.atan2(dy, dx);
        const proj = this.projectilePool.acquire();
        if (proj) {
          const d = Math.max(1, dist);
          const orbSpd = Math.round(390 * PROJECTILE_SPEED_SCALE);
          proj.team = u.team;
          proj.kind = 'ZARA_ORB';
          proj.element = u.element;
          proj.x = u.x;
          proj.y = u.y;
          proj.vx = (dx / d) * orbSpd;
          proj.vy = (dy / d) * orbSpd;
          proj.radius = 6;
          proj.atk = u.atk;
          proj.turretMult = 1.0;
          proj.synergyMult = synergyMult;
          proj.armorPen = 0.1;
          proj.critMult = 1.0;
          proj.lockOnMult = 1.0;
          proj.splashRadius = 48;
          proj.blocksOnObstacle = false;
          proj.appliesWeakMark = true;
          proj.lifeSec = (effectiveRange + 50) / orbSpd;
          proj.colorHex = '#a855f7';
        }
      }
      return;
    }

    if (u.archetype === 'ASSASSIN') {
      const targetEl = targetUnit
        ? targetUnit.element
        : isPlayer
          ? enemyCoreEl
          : TURRET_ELEMENT_MAP[ctx.playerWagon.getState().equippedTurret];
      const counterMult = computeElementCounterMult(u.element, targetEl);
      const soloNadiaMult = isPlayer && synMods?.soloResonanceActive.nadia ? 1.2 : 1.0;
      const windSunCrit = (isPlayer && synMods?.activeElementPairs.WIND_SUN ? 1.25 : 1.0) * soloNadiaMult;

      if (u.skillTimerSec <= 0 && dist <= effectiveRange + 65) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        u.facingRad = Math.atan2(dy, dx);
        const burstAtk = u.atk * 1.75 * windSunCrit;
        if (targetUnit) {
          const dmg = computeArenaDamage({
            atk: burstAtk,
            synergyMult,
            targetDef: targetUnit.def * enemyDefMult,
            armorPen: 0.35,
            critMult: 1.4,
            counterMult,
          });
          this.damageUnit(targetUnit, dmg, true, ctx, counterMult > 1.0);
        } else {
          const dmg = computeArenaDamage({
            atk: burstAtk,
            synergyMult,
            targetDef: foeWagon.def * enemyDefMult,
            armorPen: 0.35,
            critMult: 1.4,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            counterMult,
          });
          this.damageWagon(foeWagonCtrl, dmg, true, isPlayer ? 'ENEMY' : 'PLAYER', ctx, counterMult > 1.0);
        }
        return;
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange + 12) {
        u.attackTimerSec = u.attackCooldownSec * (isPlayer && synMods?.activeElementPairs.WIND_SUN ? 0.88 : 1.0);
        u.facingRad = Math.atan2(dy, dx);
        if (targetUnit) {
          const dmg = computeArenaDamage({
            atk: u.atk * windSunCrit,
            synergyMult,
            targetDef: targetUnit.def * enemyDefMult,
            armorPen: 0.2,
            counterMult,
          });
          this.damageUnit(targetUnit, dmg, false, ctx, counterMult > 1.0);
        } else {
          const dmg = computeArenaDamage({
            atk: u.atk,
            synergyMult,
            targetDef: foeWagon.def * enemyDefMult,
            armorPen: 0.2,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            counterMult,
          });
          this.damageWagon(foeWagonCtrl, dmg, false, isPlayer ? 'ENEMY' : 'PLAYER', ctx, counterMult > 1.0);
        }
      }
      return;
    }

    if (u.archetype === 'CONTROLLER') {
      const barrierMult = isPlayer && synMods?.activeElementPairs.OASIS_WIND ? 1.25 : 1.0;
      const cdrMult = isPlayer && synMods?.activeElementPairs.STEEL_OASIS ? 0.85 : 1.0;
      const soloAzizDurMult = isPlayer && synMods?.soloResonanceActive.aziz ? 1.25 : 1.0;
      if (u.skillTimerSec <= 0 && dist <= effectiveRange + 40) {
        u.skillTimerSec = u.skillCooldownSec * cdrMult;
        u.skillFlashRemainSec = 0.5;
        u.facingRad = Math.atan2(dy, dx);
        this.spawnAoeEffect(
          'AZIZ_BARRIER',
          u.team,
          u.element,
          tx,
          ty,
          Math.round(84 * barrierMult),
          3.4 * soloAzizDurMult,
          Math.max(8, Math.round(u.atk * 0.55 * synergyMult)),
          '#0ea5e9'
        );
        return;
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange + 20) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = Math.atan2(dy, dx);
        const proj = this.projectilePool.acquire();
        if (proj) {
          const d = Math.max(1, dist);
          const boltSpd = Math.round(430 * PROJECTILE_SPEED_SCALE);
          proj.team = u.team;
          proj.kind = 'AZIZ_BOLT';
          proj.element = u.element;
          proj.x = u.x;
          proj.y = u.y;
          proj.vx = (dx / d) * boltSpd;
          proj.vy = (dy / d) * boltSpd;
          proj.radius = 5;
          proj.atk = u.atk;
          proj.turretMult = 1.0;
          proj.synergyMult = synergyMult;
          proj.armorPen = 0.2;
          proj.critMult = 1.0;
          proj.lockOnMult = 1.0;
          proj.splashRadius = 0;
          proj.blocksOnObstacle = false;
          proj.appliesWeakMark = false;
          proj.lifeSec = (effectiveRange + 60) / boltSpd;
          proj.colorHex = '#38bdf8';
        }
      }
      return;
    }

    if (u.archetype === 'UTILITY') {
      const soloHarunRadiusMult = isPlayer && synMods?.soloResonanceActive.harun ? 1.15 : 1.0;
      if (u.skillTimerSec <= 0 && dist <= effectiveRange + 40) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        u.facingRad = Math.atan2(dy, dx);
        this.spawnAoeEffect(
          'HARUN_MINE',
          u.team,
          u.element,
          tx,
          ty,
          Math.round(72 * soloHarunRadiusMult),
          2.6,
          Math.max(10, Math.round(u.atk * 0.72 * synergyMult)),
          '#eab308'
        );
        return;
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange + 20) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = Math.atan2(dy, dx);
        const proj = this.projectilePool.acquire();
        if (proj) {
          const d = Math.max(1, dist);
          const bombSpd = Math.round(380 * PROJECTILE_SPEED_SCALE);
          proj.team = u.team;
          proj.kind = 'HARUN_BOMB';
          proj.element = u.element;
          proj.x = u.x;
          proj.y = u.y;
          proj.vx = (dx / d) * bombSpd;
          proj.vy = (dy / d) * bombSpd;
          proj.radius = 6;
          proj.atk = u.atk;
          proj.turretMult = 1.0;
          proj.synergyMult = synergyMult;
          proj.armorPen = 0.15;
          proj.critMult = 1.0;
          proj.lockOnMult = 1.0;
          proj.splashRadius = Math.round(46 * soloHarunRadiusMult);
          proj.blocksOnObstacle = false;
          proj.appliesWeakMark = false;
          proj.lifeSec = (effectiveRange + 50) / bombSpd;
          proj.colorHex = '#facc15';
        }
      }
      return;
    }

    if (u.archetype === 'BREAKER') {
      const soloBark = isPlayer && Boolean(synMods?.soloResonanceActive.bark);
      const atkMult = soloBark ? 1.12 : 1.0;
      const armorPen = 0.2 + (soloBark ? 0.25 : 0);

      if (u.skillTimerSec <= 0 && (dist <= 98 || this.hasNearbyEnemy(u, units, 98))) {
        u.skillTimerSec = u.skillCooldownSec;
        u.skillFlashRemainSec = 0.5;
        this.spawnAoeEffect('TAREK_SHOCKWAVE', u.team, u.element, u.x, u.y, 72, 0.35, 0, '#94a3b8');
        this.spawnBlockWave(u.x, u.y, Math.atan2(dy, dx), 36, '#cbd5e1');
        for (let j = 0; j < units.length; j++) {
          const foe = units[j];
          if (!foe.alive || foe.team === u.team) continue;
          if ((foe.x - u.x) ** 2 + (foe.y - u.y) ** 2 <= 76 * 76) {
            foe.weakMarkRemainSec = Math.max(foe.weakMarkRemainSec, 4.0);
            foe.slowRemainSec = Math.max(foe.slowRemainSec, 2.2);
            const dmg = computeArenaDamage({
              atk: u.atk * 1.45 * atkMult,
              synergyMult,
              targetDef: foe.def * enemyDefMult,
              armorPen: 0.25 + (soloBark ? 0.25 : 0),
            });
            this.damageUnit(foe, dmg, false, ctx);
          }
        }
        if ((foeWagon.x - u.x) ** 2 + (foeWagon.y - u.y) ** 2 <= 96 * 96) {
          const wDmg = computeArenaDamage({
            atk: u.atk * 1.45 * atkMult,
            synergyMult,
            targetDef: foeWagon.def * enemyDefMult,
            armorPen: 0.25 + (soloBark ? 0.25 : 0),
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
          });
          this.damageWagon(foeWagonCtrl, wDmg, false, isPlayer ? 'ENEMY' : 'PLAYER', ctx);
        }
      }

      if (u.attackTimerSec <= 0 && dist <= effectiveRange) {
        u.attackTimerSec = u.attackCooldownSec;
        u.facingRad = Math.atan2(dy, dx);
        if (targetUnit) {
          const dmg = computeArenaDamage({
            atk: u.atk * atkMult,
            synergyMult,
            targetDef: targetUnit.def * enemyDefMult,
            armorPen,
          });
          this.damageUnit(targetUnit, dmg, false, ctx);
        } else {
          const counterMult = isPlayer
            ? computeMultiCoreCounterMult(u.element, synMods?.enemyCoreElements ?? [enemyCoreEl])
            : 1.0;
          const dmg = computeArenaDamage({
            atk: u.atk * atkMult,
            synergyMult,
            targetDef: foeWagon.def * enemyDefMult,
            armorPen,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            counterMult,
          });
          this.damageWagon(
            foeWagonCtrl,
            dmg,
            false,
            isPlayer ? 'ENEMY' : 'PLAYER',
            ctx,
            counterMult > 1.0,
            u.x,
            u.y,
            u.element,
            u
          );
        }
      }
      return;
    }

    void ownWagon;
  }

  private spawnSeraArrow(
    u: SupportUnitState,
    angleRad: number,
    synergyMult: number,
    isWeakMarked: boolean,
    wagonBonusMult: number
  ): void {
    const proj = this.projectilePool.acquire();
    if (!proj) return;
    const arrowSpd = Math.round(560 * PROJECTILE_SPEED_SCALE);
    proj.team = u.team;
    proj.kind = 'SERA_ARROW';
    proj.element = u.element;
    proj.x = u.x;
    proj.y = u.y;
    proj.vx = Math.cos(angleRad) * arrowSpd;
    proj.vy = Math.sin(angleRad) * arrowSpd;
    proj.radius = 4;
    proj.atk = u.atk;
    proj.turretMult = wagonBonusMult;
    proj.synergyMult = synergyMult;
    proj.armorPen = isWeakMarked ? WEAK_MARK_SERA_PEN : 0.05;
    proj.critMult = isWeakMarked ? WEAK_MARK_SERA_CRIT_MULT : 1.0;
    proj.lockOnMult = 1.0;
    proj.splashRadius = 0;
    proj.blocksOnObstacle = true;
    proj.appliesWeakMark = false;
    proj.lifeSec = (u.attackRangePx + 65) / arrowSpd;
    proj.colorHex = isWeakMarked ? '#22c55e' : '#86efac';
  }

  private castLiliHealWave(
    u: SupportUnitState,
    ownWagonCtrl: WagonController,
    units: SupportUnitState[],
    healAmt: number,
    shieldAmt: number,
    ctx: CombatStepContext
  ): void {
    this.events.healCast = true;
    u.skillFlashRemainSec = 0.5;
    const ownWagon = ownWagonCtrl.getState();
    const wDist = Math.hypot(ownWagon.x - u.x, ownWagon.y - u.y);
    if (wDist <= 220) {
      const wagonHealAmt = Math.max(1, Math.round(healAmt * LILI_WAGON_HEAL_EFFICIENCY));
      const wagonShieldAmt = shieldAmt > 0 ? Math.max(1, Math.round(shieldAmt * LILI_WAGON_HEAL_EFFICIENCY)) : 0;
      ownWagonCtrl.heal(wagonHealAmt);
      if (wagonShieldAmt > 0) ownWagonCtrl.applyShield(wagonShieldAmt, 4.0);
      this.spawnHealOrb(u.x, u.y, ownWagon.x, ownWagon.y);
      this.spawnFloatingText(ownWagon.x, ownWagon.y - 36, `+${wagonHealAmt}`, '#4ade80', false);
    }

    // Heal up to 2 lowest HP% alive allies within 210px without sorting allocations
    let firstAlly: SupportUnitState | null = null;
    let firstRatio = 1.01;
    let secondAlly: SupportUnitState | null = null;
    let secondRatio = 1.01;

    for (let i = 0; i < units.length; i++) {
      const ally = units[i];
      if (!ally.alive || ally.team !== u.team) continue;
      if ((ally.x - u.x) ** 2 + (ally.y - u.y) ** 2 > 210 * 210) continue;
      const ratio = ally.maxHp > 0 ? ally.hp / ally.maxHp : 1;
      if (ratio < firstRatio) {
        secondAlly = firstAlly;
        secondRatio = firstRatio;
        firstAlly = ally;
        firstRatio = ratio;
      } else if (ratio < secondRatio) {
        secondAlly = ally;
        secondRatio = ratio;
      }
    }

    if (firstAlly) {
      firstAlly.hp = Math.min(firstAlly.maxHp, firstAlly.hp + healAmt);
      if (shieldAmt > 0) {
        firstAlly.shieldHp = Math.max(firstAlly.shieldHp, shieldAmt);
        firstAlly.shieldRemainSec = 4.0;
      }
      this.spawnHealOrb(u.x, u.y, firstAlly.x, firstAlly.y);
      this.spawnFloatingText(firstAlly.x, firstAlly.y - 24, `+${healAmt}`, '#4ade80', false);
    }
    if (secondAlly) {
      secondAlly.hp = Math.min(secondAlly.maxHp, secondAlly.hp + healAmt);
      if (shieldAmt > 0) {
        secondAlly.shieldHp = Math.max(secondAlly.shieldHp, shieldAmt);
        secondAlly.shieldRemainSec = 4.0;
      }
      this.spawnHealOrb(u.x, u.y, secondAlly.x, secondAlly.y);
    }

    // Check Solar Resonance (Lili -> Zara) whenever Lili heals or shields Zara
    if (u.team === 'PLAYER' && ctx.synergySystem) {
      const zara = ctx.squadAI.getUnitById('player_zara');
      if (firstAlly === zara || secondAlly === zara) {
        ctx.synergySystem.onLiliBuffedZara(u, zara);
      }
    }

    if (shieldAmt > 0) {
      this.spawnAoeEffect('LILI_HEAL_WAVE', u.team, u.element, u.x, u.y, 90, 0.55, 0, '#4ade80');
    }
  }

  private hasNearbyEnemy(u: SupportUnitState, units: readonly SupportUnitState[], radius: number): boolean {
    const rSq = radius * radius;
    for (let i = 0; i < units.length; i++) {
      const foe = units[i];
      if (!foe.alive || foe.team === u.team) continue;
      if ((foe.x - u.x) ** 2 + (foe.y - u.y) ** 2 <= rSq) return true;
    }
    return false;
  }

  private updateProjectiles(
    dtSec: number,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const units = ctx.squadAI.getMutableUnits();

    this.projectilePool.forEachActive((p) => {
      p.lifeSec -= dtSec;
      if (p.lifeSec <= 0) {
        if (p.splashRadius > 0) {
          this.triggerSplash(p, ctx, suddenDeathActive);
        }
        this.projectilePool.release(p);
        return;
      }

      const prevX = p.x;
      const prevY = p.y;
      for (let t = Math.min(3, p.trailCount); t >= 1; t--) {
        p.trailX[t] = p.trailX[t - 1];
        p.trailY[t] = p.trailY[t - 1];
      }
      p.trailX[0] = prevX;
      p.trailY[0] = prevY;
      p.trailCount = Math.min(4, p.trailCount + 1);

      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      const midX = (prevX + p.x) * 0.5;
      const midY = (prevY + p.y) * 0.5;

      if (p.blocksOnObstacle && ctx.mapSystem.isPointInsideObstacle(p.x, p.y)) {
        this.pushImpactEvent(p.x, p.y, p.colorHex, 0.7, false);
        this.projectilePool.release(p);
        return;
      }

      const targetTeam: TeamSide = p.team === 'PLAYER' ? 'ENEMY' : 'PLAYER';
      const targetWagonCtrl = targetTeam === 'PLAYER' ? ctx.playerWagon : ctx.enemyWagon;
      const targetWagon = targetWagonCtrl.getState();
      const synMods = ctx.synergySystem?.getModifiers();
      const seraCritVal =
        p.team === 'PLAYER' && synMods ? synMods.seraMarkedCritMult : WEAK_MARK_SERA_CRIT_MULT;
      const seraPenVal =
        p.team === 'PLAYER' && synMods ? synMods.seraMarkedArmorPen : WEAK_MARK_SERA_PEN;

      // Check opposing wagon AABB hit (including swept midpoint + symmetric combat hit envelope for 40x40 chassis)
      const halfW = WAGON_HITBOX_W * 0.5 + p.radius + 16;
      const halfH = WAGON_HITBOX_H * 0.5 + p.radius + 10;
      const hitWagonEnd =
        Math.abs(p.x - targetWagon.x) <= halfW && Math.abs(p.y - targetWagon.y) <= halfH;
      const hitWagonMid =
        !hitWagonEnd &&
        Math.abs(midX - targetWagon.x) <= halfW &&
        Math.abs(midY - targetWagon.y) <= halfH;
      if (hitWagonEnd || hitWagonMid) {
        if (targetTeam === 'PLAYER' && this.isPointCoveredBySteamSmoke(targetWagon.x, targetWagon.y) && Math.random() < 0.55) {
          this.spawnFloatingText(targetWagon.x, targetWagon.y - 38, '연막 회피!', '#e2e8f0', false);
          this.projectilePool.release(p);
          return;
        }
        if (p.splashRadius > 0) {
          this.triggerSplash(p, ctx, suddenDeathActive);
        } else {
          this.pushImpactEvent(p.x, p.y, p.colorHex, 1.0, p.kind === 'LASER' || p.cadenceKind !== null);
          if (p.team === 'PLAYER' && p.cadenceKind === 'MOLTEN_SHELL') {
            this.enemyMoltenDefShredRemainSec = Math.max(this.enemyMoltenDefShredRemainSec, 5.0);
          }
          if (p.team === 'PLAYER' && p.kind === 'LASER' && ctx.mapSystem.getTerrainZoneAt(p.x, p.y) === 'WATER_STREAM') {
            this.tryTriggerTerrainReaction('STEAM_SMOKE', p.x, p.y, ctx);
          }
          const isSeraWeakCrit = p.kind === 'SERA_ARROW' && targetWagon.weakMarkRemainSec > 0;
          const seraBonusCrit = isSeraWeakCrit ? seraCritVal : p.critMult;
          const seraPen = isSeraWeakCrit ? seraPenVal : p.armorPen;
          const enemyCoreList: readonly ElementType[] =
            targetTeam === 'ENEMY'
              ? synMods?.enemyCoreElements ?? getStageEnemyScout(ctx.stage).coreElements
              : [TURRET_ELEMENT_MAP[ctx.playerWagon.getState().equippedTurret]];
          const moltenShred = targetTeam === 'ENEMY' && this.enemyMoltenDefShredRemainSec > 0 ? 0.2 : 0;
          const enemyDefMult =
            targetTeam === 'ENEMY'
              ? 1 -
                Math.min(
                  0.7,
                  (synMods ? synMods.comboEnemyDefReduction + synMods.enemyLinkBreakDefReduction : 0) +
                    moltenShred
                )
              : 1.0;
          const baseCounterMult =
            targetTeam === 'ENEMY'
              ? computeMultiCoreCounterMult(p.element, enemyCoreList)
              : computeElementCounterMult(p.element, enemyCoreList[0]);
          const resCounterMult =
            p.team === 'PLAYER' && p.resonanceElement
              ? computeMultiCoreCounterMult(p.resonanceElement, enemyCoreList)
              : 1.0;
          const counterMult = Math.max(baseCounterMult, resCounterMult);
          const effectiveElement =
            p.resonanceElement && resCounterMult > baseCounterMult && resCounterMult > 1.0
              ? p.resonanceElement
              : p.element;
          const dmg = computeArenaDamage({
            atk: p.atk,
            turretMult: p.turretMult,
            synergyMult: p.synergyMult,
            targetDef: targetWagon.def * enemyDefMult,
            armorPen: seraPen,
            critMult: seraBonusCrit,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            lockOnMult: p.lockOnMult,
            counterMult,
          });
          const originX = targetWagon.x - p.vx * 0.1;
          const originY = targetWagon.y - p.vy * 0.1;
          this.damageWagon(
            targetWagonCtrl,
            dmg,
            seraBonusCrit > 1.0 || p.lockOnMult > 1.0,
            targetTeam,
            ctx,
            counterMult > 1.0,
            originX,
            originY,
            effectiveElement
          );
          if (p.appliesWeakMark) {
            targetWagonCtrl.applyWeakMark(WEAK_MARK_DURATION_SEC);
            if (p.team === 'PLAYER' && ctx.synergySystem) {
              ctx.synergySystem.onZaraMarkedTarget(
                ctx.squadAI.getUnitById('player_zara'),
                ctx.squadAI.getUnitById('player_sera')
              );
            }
          }
          if (p.kind === 'SERA_ARROW' && p.team === 'PLAYER' && seraBonusCrit > 1.0 && ctx.synergySystem) {
            ctx.synergySystem.onSeraCrit(ctx.squadAI.getUnitById('player_sera'), ctx.playerWagon);
          }
        }
        this.projectilePool.release(p);
        return;
      }

      // Check opposing alive support units (symmetric +4px combat hit padding)
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive || u.team !== targetTeam) continue;
        const hitR = u.radius + p.radius + 4;
        if ((p.x - u.x) ** 2 + (p.y - u.y) ** 2 <= hitR * hitR) {
          if (targetTeam === 'PLAYER' && this.isPointCoveredBySteamSmoke(u.x, u.y) && Math.random() < 0.55) {
            this.spawnFloatingText(u.x, u.y - 22, '회피!', '#e2e8f0', false);
            this.projectilePool.release(p);
            return;
          }
          if (p.splashRadius > 0) {
            this.triggerSplash(p, ctx, suddenDeathActive);
          } else {
            this.pushImpactEvent(p.x, p.y, p.colorHex, 0.85, p.kind === 'LASER' || p.cadenceKind !== null);
            if (p.team === 'PLAYER' && p.kind === 'LASER' && ctx.mapSystem.getTerrainZoneAt(u.x, u.y) === 'WATER_STREAM') {
              this.tryTriggerTerrainReaction('STEAM_SMOKE', u.x, u.y, ctx);
            }
            if (p.team === 'PLAYER' && p.cadenceKind === 'MOLTEN_SHELL') {
              this.enemyMoltenDefShredRemainSec = Math.max(this.enemyMoltenDefShredRemainSec, 5.0);
            }
            const isSeraWeakCrit = p.kind === 'SERA_ARROW' && u.weakMarkRemainSec > 0;
            const seraCrit = isSeraWeakCrit ? seraCritVal : p.critMult;
            const seraPen = isSeraWeakCrit ? seraPenVal : p.armorPen;
            const moltenShred = targetTeam === 'ENEMY' && this.enemyMoltenDefShredRemainSec > 0 ? 0.2 : 0;
            const targetDefEff =
              (u.id === 'player_tarek' && synMods ? u.def * synMods.tarekDefBonusMult : u.def) *
              (targetTeam === 'ENEMY'
                ? 1 -
                  Math.min(
                    0.7,
                    (synMods ? synMods.comboEnemyDefReduction + synMods.enemyLinkBreakDefReduction : 0) +
                      moltenShred
                  )
                : 1.0);
            const baseCounterMult = computeElementCounterMult(p.element, u.element);
            const resCounterMult =
              p.team === 'PLAYER' && p.resonanceElement
                ? computeElementCounterMult(p.resonanceElement, u.element)
                : 1.0;
            const counterMult = Math.max(baseCounterMult, resCounterMult);
            const dmg = computeArenaDamage({
              atk: p.atk,
              synergyMult: p.synergyMult,
              targetDef: targetDefEff,
              armorPen: seraPen,
              critMult: seraCrit,
              lockOnMult: p.lockOnMult,
              counterMult,
            });
            const isTurretProj = p.kind === 'HARPOON' || p.kind === 'LASER' || p.kind === 'MORTAR';
            this.damageUnit(
              u,
              dmg,
              seraCrit > 1.0 || p.lockOnMult > 1.0,
              ctx,
              counterMult > 1.0,
              isTurretProj
            );
            if (p.kind === 'HARPOON' || p.kind === 'AZIZ_BOLT') {
              u.slowRemainSec = Math.max(u.slowRemainSec, 1.2);
            }
            if (p.appliesWeakMark) {
              u.weakMarkRemainSec = WEAK_MARK_DURATION_SEC;
              if (p.team === 'PLAYER' && ctx.synergySystem) {
                ctx.synergySystem.onZaraMarkedTarget(
                  ctx.squadAI.getUnitById('player_zara'),
                  ctx.squadAI.getUnitById('player_sera')
                );
              }
            }
            if (p.kind === 'SERA_ARROW' && p.team === 'PLAYER' && seraCrit > 1.0 && ctx.synergySystem) {
              ctx.synergySystem.onSeraCrit(ctx.squadAI.getUnitById('player_sera'), ctx.playerWagon);
            }
          }
          this.projectilePool.release(p);
          return;
        }
      }
    });
  }

  private triggerSplash(
    p: ArenaProjectile,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const targetTeam: TeamSide = p.team === 'PLAYER' ? 'ENEMY' : 'PLAYER';
    const targetWagonCtrl = targetTeam === 'PLAYER' ? ctx.playerWagon : ctx.enemyWagon;
    const targetWagon = targetWagonCtrl.getState();
    const units = ctx.squadAI.getMutableUnits();

    this.spawnAoeEffect(
      'MORTAR_BLAST',
      p.team,
      p.element,
      p.x,
      p.y,
      p.splashRadius,
      0.32,
      0,
      p.kind === 'ZARA_ORB' ? '#9333ea' : '#f97316'
    );
    this.pushImpactEvent(
      p.x,
      p.y,
      p.kind === 'ZARA_ORB' ? '#c084fc' : '#f97316',
      1.35,
      p.kind === 'MORTAR'
    );
    if (p.team === 'PLAYER' && p.cadenceKind === 'MOLTEN_SHELL') {
      this.enemyMoltenDefShredRemainSec = Math.max(this.enemyMoltenDefShredRemainSec, 5.0);
    }
    const inQuicksand =
      ctx.mapSystem.getTerrainZoneAt(p.x, p.y) === 'QUICKSAND' ||
      ((p.x - targetWagon.x) ** 2 + (p.y - targetWagon.y) ** 2 <= (p.splashRadius + 30) ** 2 &&
        ctx.mapSystem.getTerrainZoneAt(targetWagon.x, targetWagon.y) === 'QUICKSAND');
    if (p.team === 'PLAYER' && p.kind === 'MORTAR' && inQuicksand) {
      this.tryTriggerTerrainReaction('GLASSIFIED_TRAP', targetWagon.x, targetWagon.y, ctx);
    }

    const rSq = p.splashRadius * p.splashRadius;
    const synMods = ctx.synergySystem?.getModifiers();
    const enemyDefMult =
      targetTeam === 'ENEMY' && synMods
        ? 1 - Math.min(0.65, synMods.comboEnemyDefReduction + synMods.enemyLinkBreakDefReduction)
        : 1.0;
    const wagonCoreList: readonly ElementType[] =
      targetTeam === 'ENEMY'
        ? synMods?.enemyCoreElements ?? getStageEnemyScout(ctx.stage).coreElements
        : [TURRET_ELEMENT_MAP[ctx.playerWagon.getState().equippedTurret]];
    const baseWagonCounterMult =
      targetTeam === 'ENEMY'
        ? computeMultiCoreCounterMult(p.element, wagonCoreList)
        : computeElementCounterMult(p.element, wagonCoreList[0]);
    const resWagonCounterMult =
      p.team === 'PLAYER' && p.resonanceElement
        ? computeMultiCoreCounterMult(p.resonanceElement, wagonCoreList)
        : 1.0;
    const wagonCounterMult = Math.max(baseWagonCounterMult, resWagonCounterMult);
    const effectiveSplashElement =
      p.resonanceElement && resWagonCounterMult > baseWagonCounterMult && resWagonCounterMult > 1.0
        ? p.resonanceElement
        : p.element;
    let markedAny = false;
    if ((p.x - targetWagon.x) ** 2 + (p.y - targetWagon.y) ** 2 <= (p.splashRadius + 30) ** 2) {
      const dmg = computeArenaDamage({
        atk: p.atk,
        synergyMult: p.synergyMult,
        targetDef: targetWagon.def * enemyDefMult,
        armorPen: p.armorPen,
        suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
        lockOnMult: p.lockOnMult,
        counterMult: wagonCounterMult,
      });
      this.damageWagon(
        targetWagonCtrl,
        dmg,
        false,
        targetTeam,
        ctx,
        wagonCounterMult > 1.0,
        p.x,
        p.y,
        effectiveSplashElement
      );
      if (p.appliesWeakMark) {
        targetWagonCtrl.applyWeakMark(WEAK_MARK_DURATION_SEC);
        markedAny = true;
      }
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== targetTeam) continue;
      if ((p.x - u.x) ** 2 + (p.y - u.y) ** 2 <= rSq) {
        const targetDefEff =
          (u.id === 'player_tarek' && synMods ? u.def * synMods.tarekDefBonusMult : u.def) *
          enemyDefMult;
        const dmg = computeArenaDamage({
          atk: p.atk,
          synergyMult: p.synergyMult,
          targetDef: targetDefEff,
          armorPen: p.armorPen,
          lockOnMult: p.lockOnMult,
        });
        const isTurretSplash = p.kind === 'HARPOON' || p.kind === 'LASER' || p.kind === 'MORTAR';
        this.damageUnit(u, dmg, false, ctx, false, isTurretSplash);
        if (p.appliesWeakMark) {
          u.weakMarkRemainSec = WEAK_MARK_DURATION_SEC;
          markedAny = true;
        }
      }
    }

    if (markedAny && p.team === 'PLAYER' && ctx.synergySystem) {
      ctx.synergySystem.onZaraMarkedTarget(
        ctx.squadAI.getUnitById('player_zara'),
        ctx.squadAI.getUnitById('player_sera')
      );
    }
  }

  private updateAoeEffects(
    dtSec: number,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const units = ctx.squadAI.getMutableUnits();

    this.aoePool.forEachActive((a) => {
      a.remainSec -= dtSec;
      if (a.remainSec <= 0) {
        this.aoePool.release(a);
        return;
      }

      if (a.kind === 'SAND_VORTEX') {
        const pullR = a.radius + 30;
        const pullRSq = pullR * pullR;
        const speed = TERRAIN_REACTION_SPECS.SAND_VORTEX.pullSpeedPx;
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          if (!u.alive || u.team !== 'ENEMY') continue;
          const dx = a.x - u.x;
          const dy = a.y - u.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > 16 && dSq <= pullRSq) {
            const d = Math.sqrt(dSq);
            u.x += (dx / d) * speed * dtSec;
            u.y += (dy / d) * speed * dtSec;
          }
        }
        return;
      }

      if (
        (a.kind !== 'ZARA_SANDSTORM' &&
          a.kind !== 'AZIZ_BARRIER' &&
          a.kind !== 'HARUN_MINE' &&
          a.kind !== 'CHILL_FIELD' &&
          a.kind !== 'VORTEX_ZONE') ||
        (a.tickDamage <= 0 && a.kind !== 'CHILL_FIELD')
      ) {
        return;
      }

      a.tickAccumSec += dtSec;
      if (a.tickAccumSec >= a.tickIntervalSec) {
        a.tickAccumSec -= a.tickIntervalSec;
        const targetTeam: TeamSide = a.team === 'PLAYER' ? 'ENEMY' : 'PLAYER';
        const targetWagonCtrl = targetTeam === 'PLAYER' ? ctx.playerWagon : ctx.enemyWagon;
        const targetWagon = targetWagonCtrl.getState();
        const rSq = a.radius * a.radius;
        const synMods = ctx.synergySystem?.getModifiers();
        const enemyDefMult =
          targetTeam === 'ENEMY' && synMods
            ? 1 -
              Math.min(0.65, synMods.comboEnemyDefReduction + synMods.enemyLinkBreakDefReduction)
            : 1.0;
        const wagonCoreList: readonly ElementType[] =
          targetTeam === 'ENEMY'
            ? synMods?.enemyCoreElements ?? getStageEnemyScout(ctx.stage).coreElements
            : [TURRET_ELEMENT_MAP[ctx.playerWagon.getState().equippedTurret]];
        const wCounter =
          targetTeam === 'ENEMY'
            ? computeMultiCoreCounterMult(a.element, wagonCoreList)
            : computeElementCounterMult(a.element, wagonCoreList[0]);

        let markedAny = false;
        if (a.tickDamage > 0 && (targetWagon.x - a.x) ** 2 + (targetWagon.y - a.y) ** 2 <= (a.radius + 30) ** 2) {
          const dmg = computeArenaDamage({
            atk: a.tickDamage,
            targetDef: targetWagon.def * 0.5 * enemyDefMult,
            suddenDeathMult: suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0,
            counterMult: wCounter,
          });
          this.damageWagon(targetWagonCtrl, dmg, false, targetTeam, ctx, wCounter > 1.0, a.x, a.y, a.element);
          if (a.kind === 'ZARA_SANDSTORM') {
            targetWagonCtrl.applyWeakMark(WEAK_MARK_DURATION_SEC);
            markedAny = true;
          }
        }

        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          if (!u.alive || u.team !== targetTeam) continue;
          if ((u.x - a.x) ** 2 + (u.y - a.y) ** 2 <= rSq) {
            if (a.tickDamage > 0) {
              const uCounter = computeElementCounterMult(a.element, u.element);
              const dmg = computeArenaDamage({
                atk: a.tickDamage,
                targetDef: u.def * (a.kind === 'AZIZ_BARRIER' ? 0.3 : 0.5) * enemyDefMult,
                counterMult: uCounter,
              });
              this.damageUnit(u, dmg, false, ctx, uCounter > 1.0);
            }
            if (a.kind === 'AZIZ_BARRIER' || a.kind === 'CHILL_FIELD') {
              u.slowRemainSec = Math.max(u.slowRemainSec, 1.8);
            } else if (a.kind === 'ZARA_SANDSTORM') {
              u.weakMarkRemainSec = WEAK_MARK_DURATION_SEC;
              markedAny = true;
            }
          }
        }

        if (markedAny && a.team === 'PLAYER' && ctx.synergySystem) {
          ctx.synergySystem.onZaraMarkedTarget(
            ctx.squadAI.getUnitById('player_zara'),
            ctx.squadAI.getUnitById('player_sera')
          );
        }
      }
    });
  }

  private damageUnit(
    u: SupportUnitState,
    amount: number,
    isCrit: boolean,
    ctx: CombatStepContext,
    isCounterWeakness = false,
    fromTurret = false
  ): void {
    if (!u.alive || amount <= 0) return;
    const ttkMult = SUPPORT_UNIT_DAMAGE_TAKEN_MULT * (fromTurret ? TURRET_VS_UNIT_DAMAGE_MULT : 1.0);
    let remaining = Math.max(1, Math.round(amount * ttkMult));
    if (u.team === 'PLAYER' && ctx.synergySystem) {
      const mods = ctx.synergySystem.getModifiers();
      const sandMitigation = mods.activeElementPairs.SUN_SAND ? 0.15 : 0;
      const soloTarekDr = u.id === 'player_tarek' && mods.soloResonanceActive.tarek ? 0.2 : 0;
      const totalDr = Math.min(0.45, mods.wuXingDmgReduction + sandMitigation + soloTarekDr);
      if (totalDr > 0) {
        remaining = Math.max(1, Math.floor(remaining * (1 - totalDr)));
      }
    }
    if (u.shieldHp > 0 && u.shieldRemainSec > 0) {
      const absorbed = Math.min(u.shieldHp, remaining);
      u.shieldHp -= absorbed;
      remaining -= absorbed;
      if (u.shieldHp <= 0) u.shieldRemainSec = 0;
    }

    if (remaining > 0) {
      u.hp = Math.max(0, u.hp - remaining);
      u.hitFlashSec = 0.12;
      if (isCrit || isCounterWeakness) {
        const label = isCounterWeakness ? `약점 ${remaining}!` : `${remaining}!`;
        const color = isCounterWeakness ? '#4ade80' : '#facc15';
        this.spawnFloatingText(u.x, u.y - 22, label, color, true);
      }
      if (isCrit) this.events.critHit = true;

      if (u.id === 'player_tarek' && u.hp > 0) {
        const ew = ctx.enemyWagon.getState();
        this.spawnBlockWave(u.x, u.y, Math.atan2(ew.y - u.y, ew.x - u.x), 34, '#fbbf24');
        if (ctx.synergySystem) {
          ctx.synergySystem.onTarekAbsorbOrTaunt(u, ctx.squadAI.getUnitById('player_lili'));
        }
      }

      if (u.hp <= 0) {
        u.alive = false;
        u.vx = 0;
        u.vy = 0;
        u.deathX = u.x;
        u.deathY = u.y;
        u.respawnTimerSec = 8.0;
        u.targetId = null;
        this.events.unitDied = true;

        if (u.team === 'ENEMY' && ctx.synergySystem?.onEnemyUnitKilled(u.id)) {
          this.events.enemyLinkBroken = true;
          this.mvpLinkBreakerName = fromTurret ? '주포 일격' : '아군 호위대';
          this.mvpLinkBreakSec = ctx.matchElapsedSec;
          this.spawnBossDropPart(ctx);
          const ew = ctx.enemyWagon.getState();
          this.spawnFloatingText(ew.x, ew.y - 68, '상생 차단! 부품 낙하!', '#38bdf8', true);
        }
      }
    }
  }

  private damageWagon(
    wagon: WagonController,
    amount: number,
    isCrit: boolean,
    targetTeam: TeamSide,
    ctx: CombatStepContext,
    isCounterWeakness = false,
    attackerX?: number,
    attackerY?: number,
    attackerEl?: ElementType,
    meleeAttackerUnit?: SupportUnitState
  ): void {
    if (amount <= 0 || wagon.isInvulnerable()) return;

    let effectiveDamage = amount;
    const wsBefore = wagon.getState();

    // Lv.3 OASIS heal block on SAND hit
    if (targetTeam === 'ENEMY' && attackerEl === 'SAND') {
      wagon.applyHealBlock(4.5);
    }

    // Lv.7 shield shatter (2.0x damage to enemy shield when hit by SAND/SUN counter)
    if (
      targetTeam === 'ENEMY' &&
      wsBefore.shieldHp > 0 &&
      (attackerEl === 'SAND' || attackerEl === 'SUN')
    ) {
      effectiveDamage = Math.round(effectiveDamage * 2.0);
    }

    if (ctx.synergySystem) {
      const mods = ctx.synergySystem.getModifiers();
      if (targetTeam === 'PLAYER') {
        const totalDr = Math.min(0.25, mods.wuXingDmgReduction);
        if (totalDr > 0) {
          effectiveDamage = Math.max(1, Math.floor(effectiveDamage * (1 - totalDr)));
        }
        const tarek = ctx.squadAI.getUnitById('player_tarek');
        if (mods.ironEscortActive && tarek && tarek.alive && mods.wagonDamageShareToTarek > 0) {
          const diverted = Math.max(1, Math.floor(effectiveDamage * mods.wagonDamageShareToTarek));
          effectiveDamage = Math.max(1, effectiveDamage - diverted);
          const tarekDmg = Math.max(
            1,
            Math.floor(diverted / Math.max(1, mods.tarekDefBonusMult * 0.9))
          );
          this.damageUnit(tarek, tarekDmg, false, ctx);
          ctx.synergySystem.onTarekAbsorbOrTaunt(tarek, ctx.squadAI.getUnitById('player_lili'));
        }
      } else if (targetTeam === 'ENEMY') {
        if (mods.enemyLinkActive && mods.enemyWagonDmgReduction > 0) {
          effectiveDamage = Math.max(
            1,
            Math.floor(effectiveDamage * (1 - mods.enemyWagonDmgReduction))
          );
        }
        // Lv.1 Quicksand DEF +20% (20% damage mitigation while standing on QUICKSAND)
        if (mods.enemyScenarioLevel === 1 && wsBefore.terrainKind === 'QUICKSAND') {
          effectiveDamage = Math.max(1, Math.floor(effectiveDamage * 0.8));
        }
        // Lv.5 Frontal 120° Steel Ram (-40% frontal damage + 20% melee reflection)
        if (
          mods.enemyScenarioLevel === 5 &&
          attackerX !== undefined &&
          attackerY !== undefined
        ) {
          const angleToAttacker = Math.atan2(attackerY - wsBefore.y, attackerX - wsBefore.x);
          let angleDiff = angleToAttacker - wsBefore.headingRad;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          if (Math.abs(angleDiff) <= Math.PI / 3) {
            effectiveDamage = Math.max(1, Math.floor(effectiveDamage * 0.6));
          }
          if (
            meleeAttackerUnit &&
            Math.hypot(attackerX - wsBefore.x, attackerY - wsBefore.y) <= 95
          ) {
            const reflectDmg = Math.max(4, Math.floor(effectiveDamage * 0.2));
            this.damageUnit(meleeAttackerUnit, reflectDmg, false, ctx);
          }
        }
        // Lv.10 Phase 2 Core Exposed (+50% damage)
        if (mods.enemyCoreExposedRemainSec > 0) {
          effectiveDamage = Math.max(1, Math.floor(effectiveDamage * 1.5));
        }
      }
    }

    const beforeHp = wagon.getState().hp;
    wagon.takeDamage(effectiveDamage);
    const afterHp = wagon.getState().hp;
    const dealt = Math.max(1, Math.round(beforeHp - afterHp));
    if (targetTeam === 'ENEMY') {
      const trackerKey = meleeAttackerUnit ? meleeAttackerUnit.name : '카심';
      this.mvpHeroDamage.set(trackerKey, (this.mvpHeroDamage.get(trackerKey) ?? 0) + dealt);
    }
    this.events.wagonHit = true;
    if (isCrit || isCounterWeakness) this.events.critHit = true;
    if (targetTeam === 'ENEMY' && isCounterWeakness) {
      this.events.armorBreakHit = true;
    }
    const ws = wagon.getState();
    if (isCrit || isCounterWeakness || afterHp <= 0) {
      const text =
        targetTeam === 'ENEMY' && isCounterWeakness
          ? `장갑 파괴 ${dealt}!`
          : isCounterWeakness
            ? `약점 ${dealt}!`
            : `${dealt}!`;
      const color =
        targetTeam === 'ENEMY' && isCounterWeakness
          ? '#fbbf24'
          : isCounterWeakness
            ? '#4ade80'
            : '#fde047';
      this.spawnFloatingText(ws.x, ws.y - 42, text, color, true);
    } else if (targetTeam === 'PLAYER') {
      this.playerWagonBatchDmg += dealt;
      if (this.playerWagonBatchTimerSec <= 0) {
        this.playerWagonBatchTimerSec = WAGON_FLOAT_TEXT_BATCH_SEC;
      }
    } else {
      this.enemyWagonBatchDmg += dealt;
      if (this.enemyWagonBatchTimerSec <= 0) {
        this.enemyWagonBatchTimerSec = WAGON_FLOAT_TEXT_BATCH_SEC;
      }
    }
  }

  private tickAndFlushWagonDamageBatch(
    dtSec: number,
    pw: Readonly<WagonState>,
    ew: Readonly<WagonState>
  ): void {
    if (this.playerWagonBatchTimerSec > 0) {
      this.playerWagonBatchTimerSec -= dtSec;
      if (this.playerWagonBatchTimerSec <= 0 && this.playerWagonBatchDmg > 0) {
        this.spawnFloatingText(
          pw.x,
          pw.y - 42,
          `${Math.round(this.playerWagonBatchDmg)}`,
          '#fca5a5',
          false
        );
        this.playerWagonBatchDmg = 0;
        this.playerWagonBatchTimerSec = 0;
      }
    }
    if (this.enemyWagonBatchTimerSec > 0) {
      this.enemyWagonBatchTimerSec -= dtSec;
      if (this.enemyWagonBatchTimerSec <= 0 && this.enemyWagonBatchDmg > 0) {
        this.spawnFloatingText(
          ew.x,
          ew.y - 42,
          `${Math.round(this.enemyWagonBatchDmg)}`,
          '#fca5a5',
          false
        );
        this.enemyWagonBatchDmg = 0;
        this.enemyWagonBatchTimerSec = 0;
      }
    }
  }

  private processPairSkillTrigger(
    trigger: NonNullable<ReturnType<SynergySystem['getModifiers']>['recentPairSkillTrigger']>,
    ctx: CombatStepContext
  ): void {
    this.events.pairSkillTriggered = true;
    const midX = (trigger.fromX + trigger.toX) * 0.5;
    const midY = (trigger.fromY + trigger.toY) * 0.5 - 20;
    this.spawnFloatingText(midX, midY, trigger.label, trigger.colorHex, true);

    const ew = ctx.enemyWagon.getState();
    const dx = ew.x - trigger.fromX;
    const dy = ew.y - trigger.fromY;
    const dist = Math.max(1, Math.hypot(dx, dy));

    if (trigger.pairId === 'WIND_SUN' || trigger.pairId === 'OASIS_WIND') {
      const proj = this.projectilePool.acquire();
      if (proj) {
        proj.team = 'PLAYER';
        proj.kind = trigger.pairId === 'WIND_SUN' ? 'ZARA_ORB' : 'AZIZ_BOLT';
        proj.element = trigger.pairId === 'WIND_SUN' ? 'SUN' : 'WIND';
        proj.x = trigger.fromX;
        proj.y = trigger.fromY;
        const pairOrbSpd = Math.round(520 * PROJECTILE_SPEED_SCALE);
        proj.vx = (dx / dist) * pairOrbSpd;
        proj.vy = (dy / dist) * pairOrbSpd;
        proj.radius = 6;
        proj.atk = 44;
        proj.turretMult = 1.0;
        proj.synergyMult = 1.0;
        proj.armorPen = 0.35;
        proj.critMult = 1.25;
        proj.lockOnMult = 1.0;
        proj.splashRadius = 0;
        proj.blocksOnObstacle = false;
        proj.appliesWeakMark = trigger.pairId === 'WIND_SUN';
        proj.lifeSec = 1.5 / PROJECTILE_SPEED_SCALE;
        proj.colorHex = trigger.colorHex;
      }
    } else if (trigger.pairId === 'SUN_SAND') {
      ctx.playerWagon.applyShield(75, 3.5);
    } else if (trigger.pairId === 'SAND_STEEL') {
      const proj = this.projectilePool.acquire();
      if (proj) {
        proj.team = 'PLAYER';
        proj.kind = 'SERA_ARROW';
        proj.element = 'STEEL';
        proj.x = trigger.fromX;
        proj.y = trigger.fromY;
        const pairArrowSpd = Math.round(580 * PROJECTILE_SPEED_SCALE);
        proj.vx = (dx / dist) * pairArrowSpd;
        proj.vy = (dy / dist) * pairArrowSpd;
        proj.radius = 5;
        proj.atk = 42;
        proj.turretMult = 1.0;
        proj.synergyMult = 1.0;
        proj.armorPen = 0.45;
        proj.critMult = 1.35;
        proj.lockOnMult = 1.0;
        proj.splashRadius = 0;
        proj.blocksOnObstacle = false;
        proj.appliesWeakMark = false;
        proj.lifeSec = 1.4 / PROJECTILE_SPEED_SCALE;
        proj.colorHex = '#fbbf24';
      }
    } else if (trigger.pairId === 'STEEL_OASIS') {
      const units = ctx.squadAI.getMutableUnits();
      let lowest: SupportUnitState | null = null;
      let lowestRatio = 2;
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive || u.team !== 'PLAYER') continue;
        const r = u.maxHp > 0 ? u.hp / u.maxHp : 1;
        if (r < lowestRatio) {
          lowestRatio = r;
          lowest = u;
        }
      }
      if (lowest) {
        lowest.hp = Math.min(lowest.maxHp, lowest.hp + 55);
        lowest.shieldHp = Math.max(lowest.shieldHp, 60);
        lowest.shieldRemainSec = 3.5;
      }
    }
  }

  private processBurnEffects(
    dtSec: number,
    ctx: CombatStepContext,
    units: SupportUnitState[]
  ): void {
    this.burnTickAccumSec += dtSec;
    if (this.burnTickAccumSec < 0.5) return;
    const tickSec = this.burnTickAccumSec;
    this.burnTickAccumSec = 0;

    const pw = ctx.playerWagon.getState();
    if (pw.burnRemainSec > 0 && pw.burnDps > 0) {
      const dmg = Math.max(1, Math.round(pw.burnDps * tickSec));
      this.damageWagon(ctx.playerWagon, dmg, false, 'PLAYER', ctx, false, undefined, undefined, 'SUN');
    }
    const ew = ctx.enemyWagon.getState();
    if (ew.burnRemainSec > 0 && ew.burnDps > 0) {
      const dmg = Math.max(1, Math.round(ew.burnDps * tickSec));
      this.damageWagon(ctx.enemyWagon, dmg, false, 'ENEMY', ctx, false, undefined, undefined, 'SUN');
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.burnRemainSec <= 0 || u.burnDps <= 0) continue;
      u.burnRemainSec = Math.max(0, u.burnRemainSec - tickSec);
      const dmg = Math.max(1, Math.round(u.burnDps * tickSec));
      this.damageUnit(u, dmg, false, ctx);
    }
  }

  private processEnemyScenarioGimmicks(
    dtSec: number,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const synMods = ctx.synergySystem?.getModifiers();
    const level = synMods?.enemyScenarioLevel ?? Math.max(1, Math.min(10, ctx.stage));
    const ew = ctx.enemyWagon.getState();
    const pw = ctx.playerWagon.getState();
    if (ew.hp <= 0 || pw.hp <= 0) return;

    this.gimmickTimerSec += dtSec;
    this.secondaryGimmickTimerSec += dtSec;
    this.turretRotateTimerSec += dtSec;
    const eHpRatio = ew.maxHp > 0 ? ew.hp / ew.maxHp : 1;
    const units = ctx.squadAI.getMutableUnits();

    // Lv.1: Half-HP Sandstorm Shockwave & 12s repeat while <=50%
    if (level === 1 && eHpRatio <= 0.5) {
      if (!this.lv1HalfHpShockwaveFired) {
        this.lv1HalfHpShockwaveFired = true;
        this.gimmickTimerSec = 0;
        this.triggerBossShockwave(ctx, suddenDeathActive);
      } else if (this.gimmickTimerSec >= 12.0) {
        this.gimmickTimerSec = 0;
        this.triggerBossShockwave(ctx, suddenDeathActive);
      }
    }

    // Lv.2: Canyon Dash + 0.7s Shockwave Stun every 10s
    if (level === 2 && this.gimmickTimerSec >= 10.0) {
      this.gimmickTimerSec = 0;
      const dx = pw.x - ew.x;
      const dy = pw.y - ew.y;
      ctx.enemyWagon.tryDash(dx, dy);
      this.spawnFloatingText(ew.x, ew.y - 54, '모래 돌진 스턴!', '#f59e0b', true);
      if (Math.hypot(pw.x - ew.x, pw.y - ew.y) <= 130) {
        ctx.playerWagon.applyStun(0.7);
      }
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (u.alive && u.team === 'PLAYER' && Math.hypot(u.x - ew.x, u.y - ew.y) <= 130) {
          u.stunRemainSec = Math.max(u.stunRemainSec, 0.7);
        }
      }
    }

    // Lv.3: Oasis Chill Zone every 5s + Water Regen +5% every 6s if Link Active
    if (level === 3) {
      if (this.gimmickTimerSec >= 5.0) {
        this.gimmickTimerSec = 0;
        this.spawnAoeEffect('CHILL_FIELD', 'ENEMY', 'OASIS', pw.x, pw.y, 85, 3.5, 8, '#38bdf8');
      }
      if (this.secondaryGimmickTimerSec >= 6.0) {
        this.secondaryGimmickTimerSec = 0;
        if (synMods?.enemyLinkActive) {
          const healAmt = Math.max(20, Math.round(ew.maxHp * 0.05));
          ctx.enemyWagon.heal(healAmt);
          this.spawnFloatingText(ew.x, ew.y - 48, `수류 재생 +${healAmt}`, '#38bdf8', true);
        }
      }
    }

    // Lv.4: Solar Superheat Line Beam every 8s (+25% if Link Active)
    if (level === 4 && this.gimmickTimerSec >= 8.0) {
      this.gimmickTimerSec = 0;
      const linkBonus = synMods?.enemyLinkActive ? 1.25 : 1.0;
      const ang = Math.atan2(pw.y - ew.y, pw.x - ew.x);
      const endX = Math.max(40, Math.min(ARENA_WORLD_WIDTH - 40, ew.x + Math.cos(ang) * 440));
      const endY = Math.max(40, Math.min(ARENA_WORLD_HEIGHT - 40, ew.y + Math.sin(ang) * 440));
      this.spawnAoeEffect(
        'SOLAR_BEAM_LINE',
        'ENEMY',
        'SUN',
        ew.x,
        ew.y,
        synMods?.enemyLinkActive ? 34 : 26,
        0.9,
        0,
        '#f97316',
        endX,
        endY
      );
      this.applyLineEffect(
        ew.x,
        ew.y,
        endX,
        endY,
        36,
        Math.round(54 * linkBonus),
        22 * linkBonus,
        3.0,
        0,
        ctx,
        suddenDeathActive
      );
      this.spawnFloatingText(ew.x, ew.y - 54, '태양열 광선!', '#fb923c', true);
    }

    // Lv.6: Twin Storm Fortress - Wind Volley every 4.5s + Altar Vortex every 10s
    if (level === 6) {
      if (this.gimmickTimerSec >= 4.5) {
        this.gimmickTimerSec = 0;
        const proj = this.projectilePool.acquire();
        if (proj) {
          const dx = pw.x - ew.x;
          const dy = pw.y - ew.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          proj.team = 'ENEMY';
          proj.kind = 'HARPOON';
          proj.element = 'WIND';
          proj.x = ew.x;
          proj.y = ew.y;
          const volleySpd = Math.round(520 * PROJECTILE_SPEED_SCALE);
          proj.vx = (dx / dist) * volleySpd;
          proj.vy = (dy / dist) * volleySpd;
          proj.radius = 7;
          proj.atk = 62;
          proj.turretMult = 1.0;
          proj.synergyMult = 1.0;
          proj.armorPen = 0.25;
          proj.critMult = 1.0;
          proj.lockOnMult = 1.0;
          proj.splashRadius = 0;
          proj.blocksOnObstacle = false;
          proj.appliesWeakMark = false;
          proj.lifeSec = 2.4;
          proj.colorHex = '#22c55e';
        }
      }
      if (
        this.secondaryGimmickTimerSec >= 10.0 &&
        ctx.mapSystem.getObjectiveState().owner === 'ENEMY'
      ) {
        this.secondaryGimmickTimerSec = 0;
        this.spawnAoeEffect('VORTEX_ZONE', 'ENEMY', 'WIND', pw.x, 150, 80, 4.5, 16, '#4ade80');
        this.spawnAoeEffect('VORTEX_ZONE', 'ENEMY', 'WIND', pw.x, ARENA_WORLD_HEIGHT - 150, 80, 4.5, 16, '#4ade80');
        this.spawnFloatingText(ew.x, ew.y - 54, '쌍둥이 소용돌이!', '#4ade80', true);
      }
    }

    // Lv.7: Mirage Royal Shield 12% MaxHP every 15s
    if (level === 7 && this.gimmickTimerSec >= 15.0) {
      this.gimmickTimerSec = 0;
      const shieldAmt = Math.max(150, Math.round(ew.maxHp * 0.12));
      ctx.enemyWagon.applyShield(shieldAmt, 8.0);
      this.spawnFloatingText(ew.x, ew.y - 56, `신기루 보호막 +${shieldAmt}!`, '#38bdf8', true);
    }

    // Lv.8: Abyss Earthquake Combo (Seismic Stun Line + 0.8s Delayed Mortar) every 12s
    if (level === 8) {
      if (this.lv8PendingStrikeSec > 0) {
        this.lv8PendingStrikeSec = Math.max(0, this.lv8PendingStrikeSec - dtSec);
        if (this.lv8PendingStrikeSec === 0) {
          this.spawnAoeEffect(
            'MORTAR_BLAST',
            'ENEMY',
            'SAND',
            this.lv8StrikeX,
            this.lv8StrikeY,
            95,
            0.55,
            0,
            '#f59e0b'
          );
          if (Math.hypot(pw.x - this.lv8StrikeX, pw.y - this.lv8StrikeY) <= 105) {
            this.damageWagon(ctx.playerWagon, 115, true, 'PLAYER', ctx, false, ew.x, ew.y, 'SAND');
          }
          for (let i = 0; i < units.length; i++) {
            const u = units[i];
            if (u.alive && u.team === 'PLAYER' && Math.hypot(u.x - this.lv8StrikeX, u.y - this.lv8StrikeY) <= 95) {
              this.damageUnit(u, 90, true, ctx);
            }
          }
        }
      }
      if (this.gimmickTimerSec >= 12.0) {
        this.gimmickTimerSec = 0;
        const ang = Math.atan2(pw.y - ew.y, pw.x - ew.x);
        const endX = Math.max(40, Math.min(ARENA_WORLD_WIDTH - 40, pw.x * 0 + ew.x + Math.cos(ang) * 480));
        const endY = Math.max(40, Math.min(ARENA_WORLD_HEIGHT - 40, ew.y + Math.sin(ang) * 480));
        this.spawnAoeEffect('SEISMIC_LINE', 'ENEMY', 'SAND', ew.x, ew.y, 34, 0.85, 0, '#d97706', endX, endY);
        this.applyLineEffect(ew.x, ew.y, endX, endY, 38, 48, 0, 0, 1.2, ctx, suddenDeathActive);
        this.lv8PendingStrikeSec = 0.8;
        this.lv8StrikeX = pw.x;
        this.lv8StrikeY = pw.y;
        this.spawnFloatingText(ew.x, ew.y - 54, '대지진 균열 스턴!', '#f59e0b', true);
      }
    }

    // Lv.9: Temple Rotation Guard swaps turret every 10s
    if (level === 9 && this.turretRotateTimerSec >= 10.0) {
      this.turretRotateTimerSec = 0;
      const order: readonly WagonTurretType[] = ['HARPOON', 'LASER', 'MORTAR'];
      const idx = order.indexOf(ew.equippedTurret);
      const nextTurret = order[(idx + 1) % order.length];
      ctx.enemyWagon.setEquippedTurret(nextTurret);
      this.spawnFloatingText(ew.x, ew.y - 56, `수호 포탑 전환: ${nextTurret}!`, '#a855f7', true);
    }

    // Lv.10: Primordial Apophis Overlord Phase 2 alternating Solar Line / 3-Point Barrage
    if (level === 10 && synMods?.enemyPhase === 2) {
      if (!this.phase2Announced) {
        this.phase2Announced = true;
        this.spawnFloatingText(ew.x, ew.y - 68, '패왕 각성! 제단+오행진 파훼!', '#ef4444', true);
      }
      if (this.gimmickTimerSec >= 7.0) {
        this.gimmickTimerSec = 0;
        this.phase2Toggle = !this.phase2Toggle;
        if (this.phase2Toggle) {
          const ang = Math.atan2(pw.y - ew.y, pw.x - ew.x);
          const endX = Math.max(40, Math.min(ARENA_WORLD_WIDTH - 40, ew.x + Math.cos(ang) * 560));
          const endY = Math.max(40, Math.min(ARENA_WORLD_HEIGHT - 40, ew.y + Math.sin(ang) * 560));
          this.spawnAoeEffect('SOLAR_BEAM_LINE', 'ENEMY', 'SUN', ew.x, ew.y, 40, 1.0, 0, '#ef4444', endX, endY);
          this.applyLineEffect(ew.x, ew.y, endX, endY, 44, 88, 28, 3.0, 0, ctx, suddenDeathActive);
          this.spawnFloatingText(ew.x, ew.y - 58, '태초의 태양 광선!', '#f97316', true);
        } else {
          const targets = [
            { x: pw.x, y: pw.y },
            { x: Math.max(120, Math.min(ARENA_WORLD_WIDTH - 120, pw.x - 110)), y: 200 },
            { x: Math.max(120, Math.min(ARENA_WORLD_WIDTH - 120, pw.x - 110)), y: ARENA_WORLD_HEIGHT - 200 },
          ];
          for (const t of targets) {
            this.spawnAoeEffect('MORTAR_BLAST', 'ENEMY', 'SAND', t.x, t.y, 92, 0.6, 0, '#dc2626');
            if (Math.hypot(pw.x - t.x, pw.y - t.y) <= 100) {
              this.damageWagon(ctx.playerWagon, 95, true, 'PLAYER', ctx, false, ew.x, ew.y, 'SAND');
            }
            for (let i = 0; i < units.length; i++) {
              const u = units[i];
              if (u.alive && u.team === 'PLAYER' && Math.hypot(u.x - t.x, u.y - t.y) <= 92) {
                this.damageUnit(u, 78, true, ctx);
              }
            }
          }
          this.spawnFloatingText(ew.x, ew.y - 58, '3지점 오행 포격!', '#ef4444', true);
        }
      }
    }
  }

  private applyLineEffect(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    halfWidth: number,
    instantDamage: number,
    burnDps: number,
    burnSec: number,
    stunSec: number,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = Math.max(1, dx * dx + dy * dy);
    const pointToSegDist = (px: number, py: number): number => {
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };

    const pw = ctx.playerWagon.getState();
    const mult = suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0;
    if (pointToSegDist(pw.x, pw.y) <= halfWidth + 24) {
      if (instantDamage > 0) {
        this.damageWagon(ctx.playerWagon, Math.round(instantDamage * mult), true, 'PLAYER', ctx);
      }
      if (burnSec > 0 && burnDps > 0) ctx.playerWagon.applyBurn(burnDps, burnSec);
      if (stunSec > 0) ctx.playerWagon.applyStun(stunSec);
    }

    const units = ctx.squadAI.getMutableUnits();
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== 'PLAYER') continue;
      if (pointToSegDist(u.x, u.y) <= halfWidth) {
        if (instantDamage > 0) {
          this.damageUnit(u, Math.round(instantDamage * 0.85 * mult), false, ctx);
        }
        if (burnSec > 0 && burnDps > 0) {
          u.burnDps = Math.max(u.burnDps, burnDps);
          u.burnRemainSec = Math.max(u.burnRemainSec, burnSec);
        }
        if (stunSec > 0) {
          u.stunRemainSec = Math.max(u.stunRemainSec, stunSec);
        }
      }
    }
  }

  private spawnHealOrb(startX: number, startY: number, targetX: number, targetY: number): void {
    const orb = this.healOrbPool.acquire();
    if (!orb) return;
    orb.startX = startX;
    orb.startY = startY;
    orb.targetX = targetX;
    orb.targetY = targetY;
    orb.x = startX;
    orb.y = startY;
    orb.maxDurationSec = 0.32;
    orb.remainSec = 0.32;
    orb.colorHex = '#4ade80';
  }

  private spawnBlockWave(
    x: number,
    y: number,
    angleRad: number,
    radius: number,
    colorHex: string
  ): void {
    const w = this.blockWavePool.acquire();
    if (!w) return;
    w.x = x;
    w.y = y;
    w.angleRad = angleRad;
    w.radius = radius;
    w.maxDurationSec = 0.35;
    w.remainSec = 0.35;
    w.colorHex = colorHex;
  }

  private spawnAoeEffect(
    kind: AoeKind,
    team: TeamSide,
    element: ElementType,
    x: number,
    y: number,
    radius: number,
    durationSec: number,
    tickDamage: number,
    colorHex: string,
    endX = x,
    endY = y
  ): void {
    const aoe = this.aoePool.acquire();
    if (!aoe) return;
    aoe.kind = kind;
    aoe.team = team;
    aoe.element = element;
    aoe.x = x;
    aoe.y = y;
    aoe.endX = endX;
    aoe.endY = endY;
    aoe.radius = radius;
    aoe.remainSec = durationSec;
    aoe.maxDurationSec = durationSec;
    aoe.tickAccumSec = 0.55;
    aoe.tickIntervalSec = 0.75;
    aoe.tickDamage = tickDamage;
    aoe.colorHex = colorHex;
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    colorHex: string,
    isCrit: boolean
  ): void {
    const ft = this.floatingTextPool.acquire();
    if (!ft) return;
    ft.x = x;
    ft.y = y;
    ft.vy = isCrit ? -38 : -26;
    ft.text = text;
    ft.colorHex = colorHex;
    ft.remainSec = isCrit ? 0.85 : 0.65;
    ft.maxDurationSec = ft.remainSec;
    ft.isCrit = isCrit;
  }

  /**
   * Triggers Stage 6 Apophis Boss sandstorm shockwave around the enemy boss wagon.
   */
  public triggerBossShockwave(ctx: CombatStepContext, suddenDeathActive: boolean): void {
    const ew = ctx.enemyWagon.getState();
    const pw = ctx.playerWagon.getState();
    const units = ctx.squadAI.getMutableUnits();
    const mult = suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0;

    this.spawnAoeEffect(
      'BOSS_SHOCKWAVE',
      'ENEMY',
      'SAND',
      ew.x,
      ew.y,
      BOSS_SHOCKWAVE_RADIUS_PX,
      0.7,
      0,
      '#ef4444'
    );
    this.pushImpactEvent(ew.x, ew.y, '#ef4444', 1.6, true);
    this.spawnFloatingText(ew.x, ew.y - 60, '모래폭풍 충격파!', '#f87171', true);

    if (Math.hypot(pw.x - ew.x, pw.y - ew.y) <= BOSS_SHOCKWAVE_RADIUS_PX + 28) {
      const wagonDmg = computeArenaDamage({
        atk: BOSS_SHOCKWAVE_DAMAGE * mult,
        targetDef: pw.def * 0.4,
        armorPen: 0.35,
      });
      this.damageWagon(ctx.playerWagon, wagonDmg, true, 'PLAYER', ctx);
    }

    const rSq = BOSS_SHOCKWAVE_RADIUS_PX * BOSS_SHOCKWAVE_RADIUS_PX;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== 'PLAYER') continue;
      if ((u.x - ew.x) ** 2 + (u.y - ew.y) ** 2 <= rSq) {
        const dmg = computeArenaDamage({
          atk: BOSS_SHOCKWAVE_DAMAGE * 0.85 * mult,
          targetDef: u.def * 0.5,
          armorPen: 0.35,
        });
        this.damageUnit(u, dmg, false, ctx);
        u.slowRemainSec = Math.max(u.slowRemainSec, 1.5);
      }
    }
  }

  private tryTriggerTerrainReaction(
    kind: TerrainReactionKind,
    x: number,
    y: number,
    ctx: CombatStepContext
  ): void {
    const spec = TERRAIN_REACTION_SPECS[kind];
    if (kind === 'STEAM_SMOKE') {
      if (this.steamSmokeCdSec > 0) return;
      this.steamSmokeCdSec = 5.0;
    } else if (kind === 'GLASSIFIED_TRAP') {
      if (this.glassTrapCdSec > 0) return;
      this.glassTrapCdSec = 6.0;
      const ew = ctx.enemyWagon.getState();
      if (Math.hypot(ew.x - x, ew.y - y) <= spec.radiusPx + 70) {
        this.enemyRootRemainSec = Math.max(this.enemyRootRemainSec, spec.rootDurationSec);
      }
      const units = ctx.squadAI.getMutableUnits();
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (u.alive && u.team === 'ENEMY' && Math.hypot(u.x - x, u.y - y) <= spec.radiusPx) {
          u.stunRemainSec = Math.max(u.stunRemainSec, spec.rootDurationSec);
        }
      }
    } else if (kind === 'SAND_VORTEX') {
      if (this.sandVortexCdSec > 0) return;
      this.sandVortexCdSec = 6.0;
    }

    this.spawnAoeEffect(kind, 'PLAYER', 'WIND', x, y, spec.radiusPx, spec.durationSec, 0, spec.colorHex);
    this.events.terrainReactionTriggered = true;
    this.mvpTerrainReactionCount += 1;
    this.mvpLastTerrainLabel = spec.label.split('!')[0];
    this.spawnFloatingText(x, y - 34, `⚗ ${spec.label}`, spec.colorHex, true);
  }

  private spawnBossDropPart(ctx: CombatStepContext): void {
    const ew = ctx.enemyWagon.getState();
    const pw = ctx.playerWagon.getState();
    const dirX = Math.sign(pw.x - ew.x) || -1;
    this.bossDropPart.active = true;
    this.bossDropPart.x = Math.max(90, Math.min(ARENA_WORLD_WIDTH - 90, ew.x + dirX * 72));
    this.bossDropPart.y = Math.max(90, Math.min(ARENA_WORLD_HEIGHT - 90, ew.y));
    this.bossDropPart.remainSec = 14.0;
    this.bossDropPart.patternKind = ctx.stage >= 6 ? 'SHOCK_RING' : 'FLAME_WAVE';
    this.events.bossPartDropped = true;
  }

  private updateBossDropAndHijack(
    dtSec: number,
    ctx: CombatStepContext,
    suddenDeathActive: boolean
  ): void {
    const pw = ctx.playerWagon.getState();
    if (this.bossDropPart.active) {
      this.bossDropPart.remainSec -= dtSec;
      if (this.bossDropPart.remainSec <= 0) {
        this.bossDropPart.active = false;
      } else if (Math.hypot(pw.x - this.bossDropPart.x, pw.y - this.bossDropPart.y) <= 78) {
        this.bossDropPart.active = false;
        this.hijackBuffRemainSec = 10.0;
        this.hijackPulseCdSec = 0.25;
        this.events.bossPartHijacked = true;
        this.mvpBossPartHijackCount += 1;
        this.spawnFloatingText(pw.x, pw.y - 56, '⚙ 보스 부품 역이용! (10초)', '#facc15', true);
      }
    }

    if (this.hijackBuffRemainSec > 0) {
      this.hijackBuffRemainSec = Math.max(0, this.hijackBuffRemainSec - dtSec);
      this.hijackPulseCdSec -= dtSec;
      if (this.hijackPulseCdSec <= 0) {
        this.hijackPulseCdSec = 2.5;
        const ew = ctx.enemyWagon.getState();
        const ang = Math.atan2(ew.y - pw.y, ew.x - pw.x);
        const proj = this.projectilePool.acquire();
        if (proj) {
          proj.team = 'PLAYER';
          proj.kind = 'MORTAR';
          proj.element = 'SUN';
          proj.x = pw.x;
          proj.y = pw.y;
          proj.vx = Math.cos(ang) * 480;
          proj.vy = Math.sin(ang) * 480;
          proj.radius = 9;
          proj.atk = 55 * (suddenDeathActive ? SUDDEN_DEATH_DAMAGE_MULT : 1.0);
          proj.turretMult = 1.0;
          proj.synergyMult = 1.0;
          proj.armorPen = 0.25;
          proj.critMult = 1.15;
          proj.lockOnMult = 1.0;
          proj.splashRadius = 64;
          proj.blocksOnObstacle = false;
          proj.appliesWeakMark = false;
          proj.cadenceKind = null;
          proj.lifeSec = 1.8;
          proj.colorHex = '#facc15';
        }
      }
    }
  }

  private isPointCoveredBySteamSmoke(x: number, y: number): boolean {
    let covered = false;
    this.aoePool.forEachActive((a) => {
      if (covered || a.kind !== 'STEAM_SMOKE' || a.remainSec <= 0) return;
      if ((a.x - x) ** 2 + (a.y - y) ** 2 <= a.radius * a.radius) {
        covered = true;
      }
    });
    return covered;
  }

  public evaluateOutcome(
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>,
    elapsedSec: number
  ): MatchOutcome {
    if (enemyWagon.hp <= 0) return 'MATCH_VICTORY';
    if (playerWagon.hp <= 0) return 'MATCH_DEFEAT';
    if (elapsedSec >= MATCH_DURATION_SEC) {
      const pPct = playerWagon.maxHp > 0 ? playerWagon.hp / playerWagon.maxHp : 0;
      const ePct = enemyWagon.maxHp > 0 ? enemyWagon.hp / enemyWagon.maxHp : 0;
      return pPct >= ePct ? 'MATCH_VICTORY' : 'MATCH_DEFEAT';
    }
    return 'ONGOING';
  }
}
