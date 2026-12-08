import { ARENA_WORLD_HEIGHT, ARENA_WORLD_WIDTH, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  AI_EVAL_INTERVAL_SEC,
  MAX_MOVE_SPEED_MULT,
  RESPAWN_DURATION_SEC,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  computeSupportStats,
  getStageScenarioSpec,
  type ElementType,
  type RoleArchetype,
  type SupportCharacterId,
  type TeamSide,
} from '@/data/rosterSynergyData';
import type { MercenaryKey } from '@/data/saveStore';
import type { GearRarity } from '@/data/upgradeItemData';
import { getGearStatMultiplier } from '@/systems/UpgradeEconomy';
import { ArenaMapSystem, type SlideResult } from './ArenaMapSystem';
import type { WagonState, WagonTacticalStance } from './WagonController';

export const ENEMY_WAGON_TARGET_ID = 'ENEMY_WAGON';
export const PLAYER_WAGON_TARGET_ID = 'PLAYER_WAGON';

export type UnitAIState =
  | 'ADVANCE'
  | 'INTERCEPT'
  | 'FLANK_CORE'
  | 'KITE_RETREAT'
  | 'HEAL_RETREAT'
  | 'SUPPORT_ANCHOR';

export interface SquadTacticalOptions {
  readonly playerStance?: WagonTacticalStance;
  readonly enemyCoreUnitId?: string | null;
  readonly allyAtkSpeedMult?: number;
}

export interface SupportUnitState {
  id: string;
  charId: SupportCharacterId;
  team: TeamSide;
  name: string;
  role: string;
  archetype: RoleArchetype;
  element: ElementType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  moveSpeed: number;
  attackRangePx: number;
  attackCooldownSec: number;
  attackTimerSec: number;
  skillCooldownSec: number;
  skillTimerSec: number;
  alive: boolean;
  respawnTimerSec: number;
  deathX: number;
  deathY: number;
  targetId: string | null;
  desiredX: number;
  desiredY: number;
  tauntRemainSec: number;
  tauntSourceId: string | null;
  slowRemainSec: number;
  weakMarkRemainSec: number;
  shieldHp: number;
  shieldRemainSec: number;
  hitFlashSec: number;
  facingRad: number;
  aiState: UnitAIState;
  isKitingRetreat: boolean;
  stunRemainSec: number;
  burnRemainSec: number;
  burnDps: number;
  healBlockRemainSec: number;
  stanceBoostRemainSec: number;
  skillFlashRemainSec: number;
}

export interface SquadGearEntry {
  level: number;
  weaponRarity: GearRarity;
  trinketRarity: GearRarity;
}

export interface SquadResetConfig {
  playerWagonX?: number;
  playerWagonY?: number;
  enemyWagonX?: number;
  enemyWagonY?: number;
  playerLevels: Record<MercenaryKey, { level: number; unlocked: boolean }>;
  playerGear?: Record<string, SquadGearEntry>;
  activeSquadIds?: readonly SupportCharacterId[];
  stage: number;
}

function createEmptyUnit(team: TeamSide, charId: SupportCharacterId): SupportUnitState {
  const spec = SUPPORT_UNIT_SPECS[charId];
  const scenario0 = getStageScenarioSpec(1);
  const slotIdx = SUPPORT_ORDER.indexOf(charId);
  const enemyEscort = scenario0.escorts[slotIdx >= 0 ? slotIdx : 0];
  return {
    id: `${team.toLowerCase()}_${charId}`,
    charId,
    team,
    name: team === 'ENEMY' ? enemyEscort.name : spec.name,
    role: team === 'ENEMY' ? enemyEscort.role : spec.role,
    archetype: team === 'ENEMY' ? enemyEscort.archetype : spec.archetype,
    element: team === 'ENEMY' ? enemyEscort.element : spec.element,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: spec.radiusPx,
    hp: spec.baseHp,
    maxHp: spec.baseHp,
    atk: spec.baseAtk,
    def: spec.baseDef,
    moveSpeed: spec.moveSpeed,
    attackRangePx: spec.attackRangePx,
    attackCooldownSec: spec.attackCooldownSec,
    attackTimerSec: 0,
    skillCooldownSec: spec.skillCooldownSec,
    skillTimerSec: spec.skillCooldownSec * 0.5,
    alive: true,
    respawnTimerSec: 0,
    deathX: 0,
    deathY: 0,
    targetId: null,
    desiredX: 0,
    desiredY: 0,
    tauntRemainSec: 0,
    tauntSourceId: null,
    slowRemainSec: 0,
    weakMarkRemainSec: 0,
    shieldHp: 0,
    shieldRemainSec: 0,
    hitFlashSec: 0,
    facingRad: team === 'PLAYER' ? 0 : Math.PI,
    aiState: 'ADVANCE',
    isKitingRetreat: false,
    stunRemainSec: 0,
    burnRemainSec: 0,
    burnDps: 0,
    healBlockRemainSec: 0,
    stanceBoostRemainSec: 0,
    skillFlashRemainSec: 0,
  };
}

/**
 * Pure 5v5 Squad Tactical AI FSM & 8s Respawn Manager (zero DOM/Canvas/Audio dependencies).
 */
export class SquadAISystem {
  private readonly units: SupportUnitState[] = [];
  private readonly slideBuf: SlideResult = { x: 0, y: 0, vx: 0, vy: 0, collided: false };
  private evalAccumSec = AI_EVAL_INTERVAL_SEC;
  private strafeClockSec = 0;

  constructor() {
    for (const charId of SUPPORT_ORDER) {
      this.units.push(createEmptyUnit('PLAYER', charId));
    }
    for (const charId of SUPPORT_ORDER) {
      this.units.push(createEmptyUnit('ENEMY', charId));
    }
  }

  public reset(config: SquadResetConfig): void {
    const px = config.playerWagonX ?? PLAYER_SPAWN.x;
    const py = config.playerWagonY ?? PLAYER_SPAWN.y;
    const ex = config.enemyWagonX ?? ENEMY_SPAWN.x;
    const ey = config.enemyWagonY ?? ENEMY_SPAWN.y;
    const enemyLv = Math.max(1, Math.floor(config.stage));
    const playerRoster =
      config.activeSquadIds && config.activeSquadIds.length === 4
        ? config.activeSquadIds
        : SUPPORT_ORDER;
    const scenario = getStageScenarioSpec(config.stage);

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      const isPlayer = i < 4;
      const slotIdx = isPlayer ? i : i - 4;
      const charId = isPlayer
        ? playerRoster[slotIdx] ?? SUPPORT_ORDER[slotIdx]
        : SUPPORT_ORDER[slotIdx];
      const spec = SUPPORT_UNIT_SPECS[charId];
      const enemyEscort = scenario.escorts[slotIdx] ?? scenario.escorts[0];

      u.team = isPlayer ? 'PLAYER' : 'ENEMY';
      u.charId = charId;
      u.id = `${isPlayer ? 'player' : 'enemy'}_${charId}`;
      u.name = isPlayer ? spec.name : enemyEscort.name;
      u.role = isPlayer ? spec.role : enemyEscort.role;
      u.archetype = isPlayer ? spec.archetype : enemyEscort.archetype;
      u.element = isPlayer ? spec.element : enemyEscort.element;
      u.radius = spec.radiusPx;
      u.moveSpeed = spec.moveSpeed;
      u.attackRangePx = spec.attackRangePx;
      u.attackCooldownSec = spec.attackCooldownSec;
      u.skillCooldownSec = spec.skillCooldownSec;

      const gear = isPlayer ? config.playerGear?.[charId] : undefined;
      const lv = isPlayer
        ? Math.max(1, gear?.level ?? config.playerLevels[charId]?.level ?? 1)
        : enemyLv;
      const stats = computeSupportStats(charId, lv, u.team, config.stage);
      const weaponMult = isPlayer && gear ? getGearStatMultiplier(gear.weaponRarity) : 1.0;
      const trinketMult = isPlayer && gear ? getGearStatMultiplier(gear.trinketRarity) : 1.0;
      const scenarioHpMult = isPlayer ? 1.0 : 1 + (scenario.difficultyMult - 1) * 0.55;
      const scenarioAtkMult = isPlayer ? 1.0 : 1 + (scenario.difficultyMult - 1) * 0.35;
      const finalHp = Math.round(stats.hp * trinketMult * scenarioHpMult);
      const finalAtk = Math.round(stats.atk * weaponMult * scenarioAtkMult);
      const finalDef = Math.round(stats.def * trinketMult);

      const baseX = isPlayer ? px : ex;
      const baseY = isPlayer ? py : ey;
      const signX = isPlayer ? 1 : -1;

      u.x = baseX + spec.spawnOffset.dx * signX;
      u.y = baseY + spec.spawnOffset.dy;
      u.vx = 0;
      u.vy = 0;
      u.hp = finalHp;
      u.maxHp = finalHp;
      u.atk = finalAtk;
      u.def = finalDef;
      u.attackTimerSec = 0.25 * (i % 4);
      u.skillTimerSec = spec.skillCooldownSec * 0.45;
      u.alive = true;
      u.respawnTimerSec = 0;
      u.deathX = u.x;
      u.deathY = u.y;
      u.targetId = null;
      u.desiredX = u.x;
      u.desiredY = u.y;
      u.tauntRemainSec = 0;
      u.tauntSourceId = null;
      u.slowRemainSec = 0;
      u.weakMarkRemainSec = 0;
      u.shieldHp = 0;
      u.shieldRemainSec = 0;
      u.hitFlashSec = 0;
      u.facingRad = isPlayer ? 0 : Math.PI;
      u.aiState = 'ADVANCE';
      u.isKitingRetreat = false;
      u.stunRemainSec = 0;
      u.burnRemainSec = 0;
      u.burnDps = 0;
      u.healBlockRemainSec = 0;
      u.stanceBoostRemainSec = 0;
      u.skillFlashRemainSec = 0;
    }

    this.evalAccumSec = AI_EVAL_INTERVAL_SEC;
    this.strafeClockSec = 0;
  }

  public getUnits(): readonly SupportUnitState[] {
    return this.units;
  }

  public getMutableUnits(): SupportUnitState[] {
    return this.units;
  }

  public getUnitById(id: string): SupportUnitState | null {
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].id === id) return this.units[i];
    }
    return null;
  }

  public getAliveCount(team: TeamSide): number {
    let count = 0;
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].team === team && this.units[i].alive) {
        count += 1;
      }
    }
    return count;
  }

  public forceEvaluate(
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>,
    tacticalOpts?: SquadTacticalOptions
  ): void {
    this.evalAccumSec = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) continue;
      this.evaluateUnitFsm(u, playerWagon, enemyWagon, tacticalOpts);
    }
  }

  /**
   * Immediately recalculates all alive player unit vectors upon tactical stance change (CHARGE / ESCORT / SPREAD)
   * and grants a 0.8s burst acceleration + Diegetic trail state.
   */
  public onPlayerStanceChanged(
    stance: WagonTacticalStance,
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>
  ): void {
    this.evalAccumSec = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.team !== 'PLAYER' || u.stunRemainSec > 0) continue;
      u.stanceBoostRemainSec = 0.8;
      this.evaluateUnitFsm(u, playerWagon, enemyWagon, { playerStance: stance });
    }
  }

  public markUnitDead(unit: SupportUnitState): void {
    if (!unit.alive) return;
    unit.alive = false;
    unit.hp = 0;
    unit.vx = 0;
    unit.vy = 0;
    unit.deathX = unit.x;
    unit.deathY = unit.y;
    unit.respawnTimerSec = RESPAWN_DURATION_SEC;
    unit.targetId = null;
    unit.tauntRemainSec = 0;
    unit.tauntSourceId = null;
    unit.slowRemainSec = 0;
    unit.weakMarkRemainSec = 0;
    unit.shieldHp = 0;
    unit.shieldRemainSec = 0;
    unit.aiState = 'ADVANCE';
    unit.isKitingRetreat = false;
    unit.stunRemainSec = 0;
    unit.burnRemainSec = 0;
    unit.burnDps = 0;
    unit.healBlockRemainSec = 0;
  }

  public update(
    dtSec: number,
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>,
    mapSystem: ArenaMapSystem,
    playerSpeedBonusMult = 1.0,
    playerLiliCooldownReduction = 0,
    tacticalOpts?: SquadTacticalOptions
  ): void {
    if (dtSec <= 0) return;
    this.strafeClockSec += dtSec;

    // 1. Update timers & respawn countdowns
    const safeLiliCdr = Math.max(0, Math.min(0.6, playerLiliCooldownReduction));
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) {
        u.respawnTimerSec = Math.max(0, u.respawnTimerSec - dtSec);
        if (u.respawnTimerSec <= 0.0001) {
          this.respawnUnit(u, u.team === 'PLAYER' ? playerWagon : enemyWagon, mapSystem);
        }
        continue;
      }

      const ownWagon = u.team === 'PLAYER' ? playerWagon : enemyWagon;
      let timerSpeed = ownWagon.ultActiveSec > 0 ? 1.35 : 1.0;
      if (u.team === 'PLAYER' && tacticalOpts?.allyAtkSpeedMult && tacticalOpts.allyAtkSpeedMult > 1) {
        timerSpeed *= tacticalOpts.allyAtkSpeedMult;
      }
      if (u.team === 'PLAYER' && u.charId === 'lili' && safeLiliCdr > 0) {
        timerSpeed /= 1 - safeLiliCdr;
      }

      if (u.attackTimerSec > 0) {
        u.attackTimerSec = Math.max(0, u.attackTimerSec - dtSec * timerSpeed);
      }
      if (u.skillTimerSec > 0) {
        u.skillTimerSec = Math.max(0, u.skillTimerSec - dtSec * timerSpeed);
      }
      if (u.tauntRemainSec > 0) {
        u.tauntRemainSec = Math.max(0, u.tauntRemainSec - dtSec);
        if (u.tauntRemainSec <= 0) u.tauntSourceId = null;
      }
      if (u.slowRemainSec > 0) {
        u.slowRemainSec = Math.max(0, u.slowRemainSec - dtSec);
      }
      if (u.weakMarkRemainSec > 0) {
        u.weakMarkRemainSec = Math.max(0, u.weakMarkRemainSec - dtSec);
      }
      if (u.shieldRemainSec > 0) {
        u.shieldRemainSec = Math.max(0, u.shieldRemainSec - dtSec);
        if (u.shieldRemainSec <= 0) u.shieldHp = 0;
      }
      if (u.hitFlashSec > 0) {
        u.hitFlashSec = Math.max(0, u.hitFlashSec - dtSec);
      }
      if (u.stunRemainSec > 0) {
        u.stunRemainSec = Math.max(0, u.stunRemainSec - dtSec);
      }
      if (u.burnRemainSec > 0) {
        u.burnRemainSec = Math.max(0, u.burnRemainSec - dtSec);
        if (u.burnRemainSec <= 0) u.burnDps = 0;
      }
      if (u.healBlockRemainSec > 0) {
        u.healBlockRemainSec = Math.max(0, u.healBlockRemainSec - dtSec);
      }
      if (u.stanceBoostRemainSec > 0) {
        u.stanceBoostRemainSec = Math.max(0, u.stanceBoostRemainSec - dtSec);
      }
      if (u.skillFlashRemainSec > 0) {
        u.skillFlashRemainSec = Math.max(0, u.skillFlashRemainSec - dtSec);
      }
    }

    // 2. Evaluate tactical AI targets every 0.15s (plus immediate emergency kiting checks for ranged units)
    this.evalAccumSec += dtSec;
    const periodicEvalDue = this.evalAccumSec >= AI_EVAL_INTERVAL_SEC;
    if (periodicEvalDue) {
      this.evalAccumSec -= AI_EVAL_INTERVAL_SEC;
    }
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.stunRemainSec > 0) continue;
      if (periodicEvalDue || u.archetype === 'SNIPER' || u.archetype === 'MAGE') {
        this.evaluateUnitFsm(u, playerWagon, enemyWagon, tacticalOpts);
      }
    }

    // 3. Move alive units with quicksand skirt, separation & circle-vs-AABB slide collision
    const playerSpread = tacticalOpts?.playerStance === 'SPREAD';
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.stunRemainSec > 0) continue;

      const toDestX = u.desiredX - u.x;
      const toDestY = u.desiredY - u.y;
      const destDist = Math.hypot(toDestX, toDestY);

      const terrainMult = mapSystem.getTerrainSpeedMultiplier(u.x, u.y);
      const slowMult = u.slowRemainSec > 0 ? 0.7 : 1.0;
      const teamBonus = u.team === 'PLAYER' ? Math.max(1.0, playerSpeedBonusMult) : 1.0;
      const kiteAgility = u.isKitingRetreat ? 1.15 : 1.0;
      const stanceBoost = u.stanceBoostRemainSec > 0 ? 1.28 : 1.0;
      const cappedBuffMult = Math.min(MAX_MOVE_SPEED_MULT, teamBonus * kiteAgility * stanceBoost);
      const speed = u.moveSpeed * terrainMult * slowMult * cappedBuffMult;

      let dirX = 0;
      let dirY = 0;
      if (destDist > 5) {
        dirX = toDestX / destDist;
        dirY = toDestY / destDist;

        // Avoid walking straight through QUICKSAND when detouring
        if (u.archetype === 'ASSASSIN' || u.archetype === 'UTILITY' || u.archetype === 'SNIPER' || u.archetype === 'MAGE') {
          const probeX = u.x + dirX * 36;
          const probeY = u.y + dirY * 36;
          if (mapSystem.getTerrainZoneAt(probeX, probeY) === 'QUICKSAND') {
            const perpSign = u.y < ARENA_WORLD_HEIGHT * 0.5 ? -1 : 1;
            const avoidX = dirX * 0.55 - dirY * 0.8 * perpSign;
            const avoidY = dirY * 0.55 + dirX * 0.8 * perpSign;
            const len = Math.max(0.001, Math.hypot(avoidX, avoidY));
            dirX = avoidX / len;
            dirY = avoidY / len;
          }
        }
      }

      // Gentle separation force so 8 units don't overlap on the same point
      const sepScale = u.team === 'PLAYER' && playerSpread ? 95 : 65;
      let sepX = 0;
      let sepY = 0;
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const other = this.units[j];
        if (!other.alive) continue;
        const dx = u.x - other.x;
        const dy = u.y - other.y;
        const dSq = dx * dx + dy * dy;
        const minGap = u.radius + other.radius + (u.team === 'PLAYER' && playerSpread ? 14 : 4);
        if (dSq > 0.01 && dSq < minGap * minGap) {
          const d = Math.sqrt(dSq);
          const push = (minGap - d) / minGap;
          sepX += (dx / d) * push;
          sepY += (dy / d) * push;
        }
      }

      const rawVx = dirX * speed + sepX * sepScale;
      const rawVy = dirY * speed + sepY * sepScale;
      const nextX = u.x + rawVx * dtSec;
      const nextY = u.y + rawVy * dtSec;

      const resolved = mapSystem.resolveCircleSlide(
        nextX,
        nextY,
        u.radius,
        rawVx,
        rawVy,
        this.slideBuf
      );
      u.x = resolved.x;
      u.y = resolved.y;
      u.vx = resolved.vx;
      u.vy = resolved.vy;

      const speedNow = Math.hypot(u.vx, u.vy);
      if (speedNow > 10) {
        u.facingRad = Math.atan2(u.vy, u.vx);
      }
    }
  }

  private respawnUnit(
    u: SupportUnitState,
    ownWagon: Readonly<WagonState>,
    mapSystem: ArenaMapSystem
  ): void {
    const spec = SUPPORT_UNIT_SPECS[u.charId];
    const signX = u.team === 'PLAYER' ? 1 : -1;
    const rawX = ownWagon.x + spec.spawnOffset.dx * signX;
    const rawY = ownWagon.y + spec.spawnOffset.dy;
    const resolved = mapSystem.resolveCircleSlide(rawX, rawY, u.radius, 0, 0, this.slideBuf);

    u.x = resolved.x;
    u.y = resolved.y;
    u.vx = 0;
    u.vy = 0;
    u.hp = u.maxHp;
    u.alive = true;
    u.respawnTimerSec = 0;
    u.tauntRemainSec = 0;
    u.tauntSourceId = null;
    u.slowRemainSec = 0;
    u.weakMarkRemainSec = 0;
    u.shieldHp = 0;
    u.shieldRemainSec = 0;
    u.hitFlashSec = 0;
    u.attackTimerSec = 0.2;
    u.stunRemainSec = 0;
    u.burnRemainSec = 0;
    u.burnDps = 0;
    u.healBlockRemainSec = 0;
    u.stanceBoostRemainSec = 0;
    u.skillFlashRemainSec = 0;
  }

  private findAliveHealer(team: TeamSide): SupportUnitState | null {
    for (let i = 0; i < this.units.length; i++) {
      const cand = this.units[i];
      if (cand.alive && cand.team === team && cand.archetype === 'HEALER') {
        return cand;
      }
    }
    return null;
  }

  private findNearestThreat(
    u: SupportUnitState,
    foeWagon: Readonly<WagonState>
  ): { x: number; y: number; dist: number } {
    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestX = foeWagon.x;
    let bestY = foeWagon.y;

    if (foeWagon.hp > 0) {
      const dx = foeWagon.x - u.x;
      const dy = foeWagon.y - u.y;
      bestDistSq = dx * dx + dy * dy;
    }

    for (let i = 0; i < this.units.length; i++) {
      const cand = this.units[i];
      if (!cand.alive || cand.team === u.team) continue;
      const dx = cand.x - u.x;
      const dy = cand.y - u.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = cand.x;
        bestY = cand.y;
      }
    }

    return {
      x: bestX,
      y: bestY,
      dist: Math.sqrt(bestDistSq),
    };
  }

  private assignRangedKiteRetreat(
    u: SupportUnitState,
    ownWagon: Readonly<WagonState>,
    threatX: number,
    threatY: number,
    signX: number
  ): void {
    const awayX = u.x - threatX;
    const awayY = u.y - threatY;
    const len = Math.max(1, Math.hypot(awayX, awayY));
    const nx = awayX / len;
    const ny = awayY / len;

    // Anchor rear behind own wagon with Y offset away from danger
    const rearX = Math.max(48, Math.min(ARENA_WORLD_WIDTH - 48, ownWagon.x - 105 * signX));
    const safeYOffset = u.y < threatY ? -55 : 55;
    const rearY = Math.max(48, Math.min(ARENA_WORLD_HEIGHT - 48, ownWagon.y + safeYOffset));

    let destX = (u.x + nx * 135) * 0.72 + rearX * 0.28;
    let destY = (u.y + ny * 135) * 0.72 + rearY * 0.28;

    // Corner-escape vertical slide when pressed against East/West boundary
    if (destX < 84 || destX > ARENA_WORLD_WIDTH - 84) {
      const yEsc = u.y <= threatY ? -140 : 140;
      destY = Math.max(52, Math.min(ARENA_WORLD_HEIGHT - 52, u.y + yEsc));
      destX = Math.max(52, Math.min(ARENA_WORLD_WIDTH - 52, rearX));
    }

    u.desiredX = Math.max(40, Math.min(ARENA_WORLD_WIDTH - 40, destX));
    u.desiredY = Math.max(40, Math.min(ARENA_WORLD_HEIGHT - 40, destY));
  }

  private evaluateUnitFsm(
    u: SupportUnitState,
    playerWagon: Readonly<WagonState>,
    enemyWagonState: Readonly<WagonState>,
    tacticalOpts?: SquadTacticalOptions
  ): void {
    this.evaluateUnitFsmRaw(u, playerWagon, enemyWagonState, tacticalOpts);
    this.applyStanceFormationBias(u, playerWagon, enemyWagonState, tacticalOpts);
  }

  private applyStanceFormationBias(
    u: SupportUnitState,
    playerWagon: Readonly<WagonState>,
    enemyWagonState: Readonly<WagonState>,
    tacticalOpts?: SquadTacticalOptions
  ): void {
    if (u.team !== 'PLAYER') return;
    const stance = tacticalOpts?.playerStance ?? 'ESCORT';

    if (stance === 'CHARGE' && (u.archetype === 'TANK' || u.archetype === 'ASSASSIN')) {
      u.desiredX = Math.max(48, Math.min(ARENA_WORLD_WIDTH - 48, u.desiredX * 0.4 + enemyWagonState.x * 0.6));
      return;
    }

    if (stance === 'ESCORT' && u.stanceBoostRemainSec > 0 && u.aiState !== 'KITE_RETREAT') {
      const dx = u.desiredX - playerWagon.x;
      const dy = u.desiredY - playerWagon.y;
      const d = Math.hypot(dx, dy);
      if (d > 102) {
        const ang = Math.atan2(dy, dx);
        u.desiredX = Math.max(48, Math.min(ARENA_WORLD_WIDTH - 48, playerWagon.x + Math.cos(ang) * 95));
        u.desiredY = Math.max(48, Math.min(ARENA_WORLD_HEIGHT - 48, playerWagon.y + Math.sin(ang) * 95));
      }
      return;
    }

    if (
      stance === 'SPREAD' &&
      (u.archetype === 'SNIPER' || u.archetype === 'MAGE' || u.archetype === 'HEALER')
    ) {
      const flankSign =
        u.charId === 'sera' || u.charId === 'nadia' || u.charId === 'aziz' ? -1 : 1;
      const flankY = Math.max(56, Math.min(ARENA_WORLD_HEIGHT - 56, playerWagon.y + flankSign * 145));
      u.desiredY = u.desiredY * 0.35 + flankY * 0.65;
    }
  }

  private evaluateUnitFsmRaw(
    u: SupportUnitState,
    playerWagon: Readonly<WagonState>,
    enemyWagonState: Readonly<WagonState>,
    tacticalOpts?: SquadTacticalOptions
  ): void {
    const isPlayer = u.team === 'PLAYER';
    const ownWagon = isPlayer ? playerWagon : enemyWagonState;
    const foeWagon = isPlayer ? enemyWagonState : playerWagon;
    const foeWagonId = isPlayer ? ENEMY_WAGON_TARGET_ID : PLAYER_WAGON_TARGET_ID;
    const signX = isPlayer ? 1 : -1;
    const stance = isPlayer ? tacticalOpts?.playerStance ?? 'ESCORT' : 'ESCORT';
    const stanceAdvanceBias = stance === 'CHARGE' ? 65 : stance === 'SPREAD' ? -20 : 0;

    u.isKitingRetreat = false;

    // 0. Taunt override forces engagement with taunter (unless ranged unit must kite)
    if (u.tauntRemainSec > 0 && u.tauntSourceId) {
      const taunter = this.getUnitById(u.tauntSourceId);
      if (taunter && taunter.alive) {
        u.aiState = 'INTERCEPT';
        u.targetId = taunter.id;
        u.desiredX = taunter.x;
        u.desiredY = taunter.y;
        return;
      }
    }

    // 1. Frontline TANK (Tarek): screen 70..110px ahead of own wagon, intercept <140px, heal retreat <25% HP
    if (u.archetype === 'TANK') {
      let threat: SupportUnitState | null = null;
      let threatDistSq = 140 * 140;
      let nearestEnemy: SupportUnitState | null = null;
      let nearestDistSq = Number.POSITIVE_INFINITY;

      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team) continue;
        const dwx = cand.x - ownWagon.x;
        const dwy = cand.y - ownWagon.y;
        const wDistSq = dwx * dwx + dwy * dwy;
        if (wDistSq < threatDistSq) {
          threatDistSq = wDistSq;
          threat = cand;
        }
        const dux = cand.x - u.x;
        const duy = cand.y - u.y;
        const uDistSq = dux * dux + duy * duy;
        if (uDistSq < nearestDistSq) {
          nearestDistSq = uDistSq;
          nearestEnemy = cand;
        }
      }

      if (threat) {
        u.aiState = 'INTERCEPT';
        u.targetId = threat.id;
        u.desiredX = threat.x;
        u.desiredY = threat.y;
        return;
      }

      if (u.maxHp > 0 && u.hp / u.maxHp < 0.25) {
        const healer = this.findAliveHealer(u.team);
        if (healer && Math.hypot(healer.x - u.x, healer.y - u.y) > 85) {
          u.aiState = 'HEAL_RETREAT';
          u.targetId = nearestEnemy ? nearestEnemy.id : foeWagonId;
          u.desiredX = healer.x;
          u.desiredY = healer.y;
          return;
        }
      }

      if (ownWagon.ultActiveSec > 0) {
        u.aiState = 'ADVANCE';
        u.targetId = foeWagonId;
        this.setApproachPoint(u, foeWagon.x, foeWagon.y, 46);
        return;
      }

      const dFoeWagon = Math.hypot(foeWagon.x - u.x, foeWagon.y - u.y);
      if (nearestEnemy && (Math.sqrt(nearestDistSq) <= 230 || dFoeWagon > 220)) {
        u.aiState = 'INTERCEPT';
        u.targetId = nearestEnemy.id;
        u.desiredX = nearestEnemy.x;
        u.desiredY = nearestEnemy.y;
        return;
      }

      // Hold 70..110px frontline screen between own wagon and foe wagon
      const fwDx = foeWagon.x - ownWagon.x;
      const fwDy = foeWagon.y - ownWagon.y;
      const fwDist = Math.max(1, Math.hypot(fwDx, fwDy));
      if (fwDist > 210) {
        const screenDist = Math.min(110, 75 + stanceAdvanceBias * 0.7);
        u.aiState = 'INTERCEPT';
        u.targetId = foeWagonId;
        u.desiredX = ownWagon.x + (fwDx / fwDist) * screenDist;
        u.desiredY = ownWagon.y + (fwDy / fwDist) * screenDist;
        return;
      }

      u.aiState = 'ADVANCE';
      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 44);
      return;
    }

    // 2. Ranged DPS (SNIPER Sera / MAGE Zara): Strict Kiting (<152px trigger, 180px hysteresis) + 75..95% max range
    if (u.archetype === 'SNIPER') {
      let markedUnit: SupportUnitState | null = null;
      let markedDistSq = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team || cand.weakMarkRemainSec <= 0) continue;
        const dSq = (cand.x - u.x) ** 2 + (cand.y - u.y) ** 2;
        if (dSq < markedDistSq) {
          markedDistSq = dSq;
          markedUnit = cand;
        }
      }

      let targetX = foeWagon.x;
      let targetY = foeWagon.y;
      if (markedUnit) {
        u.targetId = markedUnit.id;
        targetX = markedUnit.x;
        targetY = markedUnit.y;
      } else {
        u.targetId = foeWagonId;
      }

      const threat = this.findNearestThreat(u, foeWagon);
      const dangerThreshold = u.isKitingRetreat ? 176 : 148;
      if (threat.dist < dangerThreshold) {
        u.aiState = 'KITE_RETREAT';
        u.isKitingRetreat = true;
        this.assignRangedKiteRetreat(u, ownWagon, threat.x, threat.y, signX);
        return;
      }

      u.aiState = 'ADVANCE';
      const preferredDist = ownWagon.ultActiveSec > 0 ? 185 : Math.round(u.attackRangePx * 0.85);
      this.setApproachPoint(u, targetX, targetY, preferredDist);
      return;
    }

    if (u.archetype === 'MAGE') {
      let bestClusterCenter: SupportUnitState | null = null;
      let bestCount = 0;
      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team) continue;
        let clusterCount = 1;
        for (let j = 0; j < this.units.length; j++) {
          if (i === j) continue;
          const other = this.units[j];
          if (!other.alive || other.team === u.team) continue;
          if ((cand.x - other.x) ** 2 + (cand.y - other.y) ** 2 <= 75 * 75) {
            clusterCount += 1;
          }
        }
        if (clusterCount >= 2 && clusterCount > bestCount) {
          bestCount = clusterCount;
          bestClusterCenter = cand;
        }
      }

      const dFoeWagon = Math.hypot(foeWagon.x - ownWagon.x, foeWagon.y - ownWagon.y);
      let hasActiveTarget = false;
      let targetX = foeWagon.x;
      let targetY = foeWagon.y;

      if (bestClusterCenter) {
        u.targetId = bestClusterCenter.id;
        targetX = bestClusterCenter.x;
        targetY = bestClusterCenter.y;
        hasActiveTarget = true;
      } else if (ownWagon.ultActiveSec > 0 || dFoeWagon <= 540) {
        u.targetId = foeWagonId;
        hasActiveTarget = true;
      } else {
        u.targetId = foeWagonId;
      }

      const threat = this.findNearestThreat(u, foeWagon);
      const dangerThreshold = u.isKitingRetreat ? 170 : 142;
      if (threat.dist < dangerThreshold) {
        u.aiState = 'KITE_RETREAT';
        u.isKitingRetreat = true;
        this.assignRangedKiteRetreat(u, ownWagon, threat.x, threat.y, signX);
        return;
      }

      if (hasActiveTarget) {
        u.aiState = 'ADVANCE';
        this.setApproachPoint(u, targetX, targetY, Math.round(u.attackRangePx * 0.85));
        return;
      }

      u.aiState = 'SUPPORT_ANCHOR';
      u.desiredX = ownWagon.x - 95 * signX;
      u.desiredY = ownWagon.y + 42;
      return;
    }

    // 3. Bruiser / Flanker (ASSASSIN Nadia, UTILITY Harun): Flank enemy synergy core first, then backline
    if (u.archetype === 'ASSASSIN') {
      if (isPlayer && tacticalOpts?.enemyCoreUnitId) {
        const coreUnit = this.getUnitById(tacticalOpts.enemyCoreUnitId);
        if (coreUnit && coreUnit.alive && coreUnit.team !== u.team) {
          u.aiState = 'FLANK_CORE';
          u.targetId = coreUnit.id;
          u.desiredX = coreUnit.x;
          u.desiredY = coreUnit.y;
          return;
        }
      }

      let priorityTarget: SupportUnitState | null = null;
      let bestScore = -1;
      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team) continue;
        const backlineWeight =
          cand.archetype === 'HEALER'
            ? 400
            : cand.archetype === 'MAGE' || cand.archetype === 'SNIPER'
              ? 300
              : 100;
        const dist = Math.hypot(cand.x - u.x, cand.y - u.y);
        const score = backlineWeight - dist * 0.25;
        if (score > bestScore) {
          bestScore = score;
          priorityTarget = cand;
        }
      }
      if (priorityTarget) {
        u.aiState = 'FLANK_CORE';
        u.targetId = priorityTarget.id;
        u.desiredX = priorityTarget.x;
        u.desiredY = priorityTarget.y;
        return;
      }
      u.aiState = 'ADVANCE';
      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 44);
      return;
    }

    if (u.archetype === 'UTILITY') {
      if (isPlayer && tacticalOpts?.enemyCoreUnitId) {
        const coreUnit = this.getUnitById(tacticalOpts.enemyCoreUnitId);
        if (coreUnit && coreUnit.alive && coreUnit.team !== u.team) {
          u.aiState = 'FLANK_CORE';
          u.targetId = coreUnit.id;
          this.setApproachPoint(u, coreUnit.x, coreUnit.y, 118);
          return;
        }
      }

      let nearestEnemy: SupportUnitState | null = null;
      let nearestDistSq = 280 * 280;
      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team) continue;
        const dSq = (cand.x - u.x) ** 2 + (cand.y - u.y) ** 2;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestEnemy = cand;
        }
      }
      if (nearestEnemy) {
        u.aiState = 'ADVANCE';
        u.targetId = nearestEnemy.id;
        this.setApproachPoint(u, nearestEnemy.x, nearestEnemy.y, 128);
        return;
      }
      u.aiState = 'ADVANCE';
      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, Math.max(95, 132 - stanceAdvanceBias));
      return;
    }

    // 4. Support / Controller (CONTROLLER Aziz, HEALER Lili): Never advance head-on, anchor 60..100px safe zone
    if (u.archetype === 'CONTROLLER') {
      const threat = this.findNearestThreat(u, foeWagon);
      if (threat.dist < 130) {
        u.aiState = 'KITE_RETREAT';
        u.isKitingRetreat = true;
        this.assignRangedKiteRetreat(u, ownWagon, threat.x, threat.y, signX);
        return;
      }

      let nearestEnemy: SupportUnitState | null = null;
      let nearestDistSq = 320 * 320;
      for (let i = 0; i < this.units.length; i++) {
        const cand = this.units[i];
        if (!cand.alive || cand.team === u.team) continue;
        const dSq = (cand.x - ownWagon.x) ** 2 + (cand.y - ownWagon.y) ** 2;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestEnemy = cand;
        }
      }
      if (nearestEnemy) {
        u.aiState = 'SUPPORT_ANCHOR';
        u.targetId = nearestEnemy.id;
        this.setApproachPoint(u, nearestEnemy.x, nearestEnemy.y, Math.round(u.attackRangePx * 0.85));
        return;
      }
      u.aiState = 'SUPPORT_ANCHOR';
      u.targetId = foeWagonId;
      u.desiredX = Math.max(48, Math.min(ARENA_WORLD_WIDTH - 48, ownWagon.x - 80 * signX));
      u.desiredY = Math.max(48, Math.min(ARENA_WORLD_HEIGHT - 48, ownWagon.y - 45));
      return;
    }

    // HEALER (Lili): Evade enemies within 130px toward own wagon rear; otherwise anchor midpoint of lowest-HP ally & wagon
    const healerThreat = this.findNearestThreat(u, foeWagon);
    if (healerThreat.dist < 130) {
      const awayX = u.x - healerThreat.x;
      const awayY = u.y - healerThreat.y;
      const len = Math.max(1, Math.hypot(awayX, awayY));
      u.aiState = 'KITE_RETREAT';
      u.desiredX = ownWagon.x * 0.6 + (u.x + (awayX / len) * 115) * 0.4;
      u.desiredY = ownWagon.y * 0.6 + (u.y + (awayY / len) * 115) * 0.4;
      u.targetId = null;
      return;
    }

    let lowestRatio = ownWagon.maxHp > 0 ? ownWagon.hp / ownWagon.maxHp : 1;
    let healX = ownWagon.x - 75 * signX;
    let healY = ownWagon.y;

    for (let i = 0; i < this.units.length; i++) {
      const ally = this.units[i];
      if (!ally.alive || ally.team !== u.team) continue;
      const ratio = ally.maxHp > 0 ? ally.hp / ally.maxHp : 1;
      if (ratio < lowestRatio) {
        lowestRatio = ratio;
        healX = ally.x;
        healY = ally.y;
      }
    }

    const safeRearX = ownWagon.x - 75 * signX;
    const midX = healX * 0.45 + safeRearX * 0.55;
    const midY = healY * 0.5 + ownWagon.y * 0.5;
    u.aiState = 'SUPPORT_ANCHOR';
    u.targetId = null;
    u.desiredX = Math.max(48, Math.min(ARENA_WORLD_WIDTH - 48, midX));
    u.desiredY = Math.max(48, Math.min(ARENA_WORLD_HEIGHT - 48, midY));
  }

  private setApproachPoint(
    u: SupportUnitState,
    targetX: number,
    targetY: number,
    desiredDist: number
  ): void {
    const dx = targetX - u.x;
    const dy = targetY - u.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      u.desiredX = targetX;
      u.desiredY = targetY;
      return;
    }
    if (dist > desiredDist + 10) {
      u.desiredX = targetX - (dx / dist) * desiredDist;
      u.desiredY = targetY - (dy / dist) * desiredDist;
    } else if (dist < desiredDist - 12) {
      u.desiredX = u.x - (dx / dist) * 70;
      u.desiredY = u.y - (dy / dist) * 70;
    } else {
      u.desiredX = u.x;
      u.desiredY = u.y;
    }
  }

  /**
   * Computes steering vector for the Enemy Captain Wagon AI without allocation.
   */
  public computeEnemyWagonInput(
    enemyWagon: Readonly<WagonState>,
    playerWagon: Readonly<WagonState>,
    outVec: { x: number; y: number }
  ): void {
    const dx = playerWagon.x - enemyWagon.x;
    const dy = playerWagon.y - enemyWagon.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      outVec.x = 0;
      outVec.y = 0;
      return;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const hpRatio = enemyWagon.maxHp > 0 ? enemyWagon.hp / enemyWagon.maxHp : 1;
    const preferredDist = hpRatio < 0.3 ? 310 : 250;

    let radial = 0;
    if (dist > preferredDist + 24) radial = 0.85;
    else if (dist < preferredDist - 24) radial = -0.65;

    const strafe = Math.sin(this.strafeClockSec * 0.85) * 0.55;
    let vx = nx * radial - ny * strafe;
    let vy = ny * radial + nx * strafe;

    const mag = Math.hypot(vx, vy);
    if (mag > 1) {
      vx /= mag;
      vy /= mag;
    }
    outVec.x = vx;
    outVec.y = vy;
  }
}
