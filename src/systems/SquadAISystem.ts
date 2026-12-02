import { ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  AI_EVAL_INTERVAL_SEC,
  ENEMY_UNIT_DISPLAY_SPECS,
  RESPAWN_DURATION_SEC,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
  computeSupportStats,
  getStageEnemyScout,
  type ElementType,
  type RoleArchetype,
  type SupportCharacterId,
  type TeamSide,
} from '@/data/rosterSynergyData';
import type { MercenaryKey } from '@/data/saveStore';
import type { GearRarity } from '@/data/upgradeItemData';
import { getGearStatMultiplier } from '@/systems/UpgradeEconomy';
import { ArenaMapSystem, type SlideResult } from './ArenaMapSystem';
import type { WagonState } from './WagonController';

export const ENEMY_WAGON_TARGET_ID = 'ENEMY_WAGON';
export const PLAYER_WAGON_TARGET_ID = 'PLAYER_WAGON';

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
  const display = team === 'ENEMY' ? ENEMY_UNIT_DISPLAY_SPECS[charId] : spec;
  return {
    id: `${team.toLowerCase()}_${charId}`,
    charId,
    team,
    name: display.name,
    role: display.role,
    archetype: spec.archetype,
    element: spec.element,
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
    const enemyScout = getStageEnemyScout(config.stage);

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      const isPlayer = i < 4;
      const slotIdx = isPlayer ? i : i - 4;
      const charId = isPlayer
        ? playerRoster[slotIdx] ?? SUPPORT_ORDER[slotIdx]
        : SUPPORT_ORDER[slotIdx];
      const spec = SUPPORT_UNIT_SPECS[charId];
      const display = isPlayer ? spec : ENEMY_UNIT_DISPLAY_SPECS[charId];

      u.team = isPlayer ? 'PLAYER' : 'ENEMY';
      u.charId = charId;
      u.id = `${isPlayer ? 'player' : 'enemy'}_${charId}`;
      u.name = display.name;
      u.role = display.role;
      u.archetype = spec.archetype;
      u.element = isPlayer ? spec.element : enemyScout.squadElements[slotIdx] ?? spec.element;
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
      const finalHp = Math.round(stats.hp * trinketMult);
      const finalAtk = Math.round(stats.atk * weaponMult);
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
    enemyWagon: Readonly<WagonState>
  ): void {
    this.evalAccumSec = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) continue;
      this.evaluateUnitFsm(u, playerWagon, enemyWagon);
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
  }

  public update(
    dtSec: number,
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>,
    mapSystem: ArenaMapSystem,
    playerSpeedBonusMult = 1.0,
    playerLiliCooldownReduction = 0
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
    }

    // 2. Evaluate tactical AI targets every 0.15s
    this.evalAccumSec += dtSec;
    if (this.evalAccumSec >= AI_EVAL_INTERVAL_SEC) {
      this.evalAccumSec -= AI_EVAL_INTERVAL_SEC;
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (u.alive) {
          this.evaluateUnitFsm(u, playerWagon, enemyWagon);
        }
      }
    }

    // 3. Move alive units with separation & circle-vs-AABB slide collision
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) continue;

      const toDestX = u.desiredX - u.x;
      const toDestY = u.desiredY - u.y;
      const destDist = Math.hypot(toDestX, toDestY);

      const terrainMult = mapSystem.getTerrainSpeedMultiplier(u.x, u.y);
      const slowMult = u.slowRemainSec > 0 ? 0.7 : 1.0;
      const teamBonus = u.team === 'PLAYER' ? Math.max(1.0, playerSpeedBonusMult) : 1.0;
      const speed = u.moveSpeed * terrainMult * slowMult * teamBonus;

      let dirX = 0;
      let dirY = 0;
      if (destDist > 6) {
        dirX = toDestX / destDist;
        dirY = toDestY / destDist;
      }

      // Gentle separation force so 8 units don't overlap on the same point
      let sepX = 0;
      let sepY = 0;
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const other = this.units[j];
        if (!other.alive) continue;
        const dx = u.x - other.x;
        const dy = u.y - other.y;
        const dSq = dx * dx + dy * dy;
        const minGap = u.radius + other.radius + 4;
        if (dSq > 0.01 && dSq < minGap * minGap) {
          const d = Math.sqrt(dSq);
          const push = (minGap - d) / minGap;
          sepX += (dx / d) * push;
          sepY += (dy / d) * push;
        }
      }

      const rawVx = dirX * speed + sepX * 65;
      const rawVy = dirY * speed + sepY * 65;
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
  }

  private evaluateUnitFsm(
    u: SupportUnitState,
    playerWagon: Readonly<WagonState>,
    enemyWagonState: Readonly<WagonState>
  ): void {
    const isPlayer = u.team === 'PLAYER';
    const ownWagon = isPlayer ? playerWagon : enemyWagonState;
    const foeWagon = isPlayer ? enemyWagonState : playerWagon;
    const foeWagonId = isPlayer ? ENEMY_WAGON_TARGET_ID : PLAYER_WAGON_TARGET_ID;
    const signX = isPlayer ? 1 : -1;

    // 0. Taunt override forces engagement with taunter
    if (u.tauntRemainSec > 0 && u.tauntSourceId) {
      const taunter = this.getUnitById(u.tauntSourceId);
      if (taunter && taunter.alive) {
        u.targetId = taunter.id;
        u.desiredX = taunter.x;
        u.desiredY = taunter.y;
        return;
      }
    }

    // 0b. Captain Ultimate: Tarek/Sera/Zara focus-fire the enemy wagon
    if (ownWagon.ultActiveSec > 0 && u.archetype !== 'HEALER') {
      u.targetId = foeWagonId;
      const optDist =
        u.archetype === 'TANK' ? 46 : u.archetype === 'SNIPER' ? 180 : 155;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, optDist);
      return;
    }

    if (u.archetype === 'TANK') {
      // Tarek: 1) Intercept enemy within 140px of own wagon 2) Nearest alive enemy unit 3) Advance/Wagon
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
        u.targetId = threat.id;
        u.desiredX = threat.x;
        u.desiredY = threat.y;
        return;
      }

      const dFoeWagon = Math.hypot(foeWagon.x - u.x, foeWagon.y - u.y);
      if (nearestEnemy && (Math.sqrt(nearestDistSq) <= 260 || dFoeWagon > 220)) {
        u.targetId = nearestEnemy.id;
        u.desiredX = nearestEnemy.x;
        u.desiredY = nearestEnemy.y;
        return;
      }

      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 44);
      return;
    }

    if (u.archetype === 'SNIPER') {
      // Sera: 1) Target with weakMark 2) Enemy wagon (180px kite) 3) Nearest enemy unit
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

      if (markedUnit) {
        u.targetId = markedUnit.id;
        this.setApproachPoint(u, markedUnit.x, markedUnit.y, 180);
        return;
      }

      if (foeWagon.weakMarkRemainSec > 0) {
        u.targetId = foeWagonId;
        this.setApproachPoint(u, foeWagon.x, foeWagon.y, 180);
        return;
      }

      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 180);
      return;
    }

    if (u.archetype === 'MAGE' || u.archetype === 'CONTROLLER') {
      // Zara / Aziz: 1) Cluster >=2 enemies within 75px or enemy wagon 2) Escort 100px behind own wagon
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

      if (bestClusterCenter) {
        u.targetId = bestClusterCenter.id;
        this.setApproachPoint(u, bestClusterCenter.x, bestClusterCenter.y, 155);
        return;
      }

      const dFoeWagon = Math.hypot(foeWagon.x - ownWagon.x, foeWagon.y - ownWagon.y);
      if (dFoeWagon <= 520) {
        u.targetId = foeWagonId;
        this.setApproachPoint(u, foeWagon.x, foeWagon.y, 155);
        return;
      }

      u.targetId = foeWagonId;
      u.desiredX = ownWagon.x - 100 * signX;
      u.desiredY = ownWagon.y + 40;
      return;
    }

    if (u.archetype === 'ASSASSIN') {
      // Nadia: dives opposing backline (HEALER/MAGE/SNIPER/CONTROLLER), fallback nearest enemy or wagon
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
        u.targetId = priorityTarget.id;
        u.desiredX = priorityTarget.x;
        u.desiredY = priorityTarget.y;
        return;
      }
      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 44);
      return;
    }

    if (u.archetype === 'UTILITY') {
      // Harun: mid-range caravan escort throwing supply bombs at nearest enemy unit or opposing wagon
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
        u.targetId = nearestEnemy.id;
        this.setApproachPoint(u, nearestEnemy.x, nearestEnemy.y, 130);
        return;
      }
      u.targetId = foeWagonId;
      this.setApproachPoint(u, foeWagon.x, foeWagon.y, 135);
      return;
    }

    // HEALER (Lili): 1) Evade enemies within 120px toward own wagon 2) Follow lowest HP% ally or own wagon
    let dangerEnemy: SupportUnitState | null = null;
    let dangerDistSq = 120 * 120;
    for (let i = 0; i < this.units.length; i++) {
      const cand = this.units[i];
      if (!cand.alive || cand.team === u.team) continue;
      const dSq = (cand.x - u.x) ** 2 + (cand.y - u.y) ** 2;
      if (dSq < dangerDistSq) {
        dangerDistSq = dSq;
        dangerEnemy = cand;
      }
    }

    if (dangerEnemy) {
      const awayX = u.x - dangerEnemy.x;
      const awayY = u.y - dangerEnemy.y;
      const len = Math.max(1, Math.hypot(awayX, awayY));
      u.desiredX = ownWagon.x * 0.6 + (u.x + (awayX / len) * 110) * 0.4;
      u.desiredY = ownWagon.y * 0.6 + (u.y + (awayY / len) * 110) * 0.4;
      u.targetId = null;
      return;
    }

    let lowestRatio = ownWagon.maxHp > 0 ? ownWagon.hp / ownWagon.maxHp : 1;
    let healX = ownWagon.x - 55 * signX;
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

    this.setApproachPoint(u, healX, healY, 120);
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
    if (dist > desiredDist + 16) {
      u.desiredX = targetX - (dx / dist) * desiredDist;
      u.desiredY = targetY - (dy / dist) * desiredDist;
    } else if (dist < desiredDist - 22) {
      u.desiredX = u.x - (dx / dist) * 60;
      u.desiredY = u.y - (dy / dist) * 60;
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
