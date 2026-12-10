import {
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  PLAYER_SPAWN,
  WAGON_BASE_HP,
  WAGON_HITBOX_H,
  WAGON_HITBOX_W,
  WAGON_HP_PER_ARMOR_LV,
  type TerrainZoneKind,
} from '@/data/arenaMapData';
import type { WagonTurretType } from '@/data/saveStore';
import { ArenaMapSystem, type SlideResult } from './ArenaMapSystem';

export const WAGON_BASE_SPEED_PX = 108;
export const WAGON_ENGINE_SPEED_STEP_PX = 2.5;
export const ENEMY_WAGON_BASE_SPEED_PX = 100;
export const ENEMY_WAGON_SPEED_STEP_PX = 2.0;
export const WAGON_INERTIA_RATE = 9;
export const WAGON_DASH_DURATION_SEC = 0.4;
export const WAGON_DASH_COOLDOWN_SEC = 5.0;
export const WAGON_DASH_SPEED_MULT = 2.4;
export const CAPTAIN_ULT_DURATION_SEC = 6.0;
export const CAPTAIN_ULT_COOLDOWN_SEC = 14.0;
export const WAGON_BASE_DEF = 12;
export const WAGON_DEF_PER_ARMOR_LV = 2;
export const WAGON_MAX_TURN_RATE_RAD_SEC = 11.0;
export const WAGON_TURN_BOUNCE_DURATION_SEC = 0.12;

export type WagonTacticalStance = 'CHARGE' | 'ESCORT' | 'SPREAD';

export interface WagonAutoPilotContext {
  readonly enemyWagon: Readonly<WagonState>;
  readonly mapSystem: ArenaMapSystem;
  readonly stance: WagonTacticalStance;
  readonly elapsedSec: number;
}

export function computeFacingQuadrant(rad: number): number {
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  if (dx >= 0 && dy >= 0) return 0; // se
  if (dx < 0 && dy >= 0) return 1; // sw
  if (dx >= 0 && dy < 0) return 2; // ne
  return 3; // nw
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Pure Player Wagon Velocity Formula:
 * V_wagon = (108 + 2.5 * (L_engine - 1)) * M_terrain * M_dash
 */
export function computeWagonSpeed(
  engineLv: number,
  terrainMult: number,
  dashMult: number
): number {
  const safeLv = Math.max(1, Math.floor(engineLv));
  return (WAGON_BASE_SPEED_PX + WAGON_ENGINE_SPEED_STEP_PX * (safeLv - 1)) * terrainMult * dashMult;
}

/**
 * Enemy Wagon Velocity Formula:
 * V_enemy = (100 + 2.0 * (Stage - 1)) * M_terrain * M_dash
 */
export function computeEnemyWagonSpeed(
  stage: number,
  terrainMult: number,
  dashMult: number
): number {
  const safeStage = Math.max(1, Math.floor(stage));
  return (
    (ENEMY_WAGON_BASE_SPEED_PX + ENEMY_WAGON_SPEED_STEP_PX * (safeStage - 1)) *
    terrainMult *
    dashMult
  );
}

export function computeWagonMaxHp(armorLv: number): number {
  const safeLv = Math.max(1, Math.floor(armorLv));
  return WAGON_BASE_HP + (safeLv - 1) * WAGON_HP_PER_ARMOR_LV;
}

export function computeWagonDef(armorLv: number): number {
  const safeLv = Math.max(1, Math.floor(armorLv));
  return WAGON_BASE_DEF + (safeLv - 1) * WAGON_DEF_PER_ARMOR_LV;
}

export interface WagonState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  headingRad: number;
  hp: number;
  maxHp: number;
  def: number;
  shieldHp: number;
  shieldRemainSec: number;
  engineLv: number;
  armorLv: number;
  equippedTurret: WagonTurretType;
  terrainKind: TerrainZoneKind;
  terrainMult: number;
  dashRemainSec: number;
  dashCooldownSec: number;
  dashDirX: number;
  dashDirY: number;
  ultGauge: number;
  ultActiveSec: number;
  ultCooldownSec: number;
  weakMarkRemainSec: number;
  hitFlashSec: number;
  turningTiltRad: number;
  turnBounceSec: number;
  lastFacingQuadrant: number;
  dirChangedThisFrame: boolean;
  stunRemainSec: number;
  burnRemainSec: number;
  burnDps: number;
  healBlockRemainSec: number;
}

export interface WagonStepConfig {
  spawnX?: number;
  spawnY?: number;
  headingRad?: number;
  engineLv: number;
  armorLv: number;
  equippedTurret: WagonTurretType;
  maxHpOverride?: number;
  defOverride?: number;
  isEnemy?: boolean;
}

/**
 * Pure 360-degree Wagon Steering & Dash Controller (zero DOM/Canvas/Audio dependencies).
 */
export class WagonController {
  private readonly state: WagonState;
  private isEnemyWagon = false;
  private readonly slideBuf: SlideResult = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    collided: false,
  };
  private readonly whirlwindBuf = { dx: 0, dy: 0 };

  constructor(config?: WagonStepConfig) {
    this.isEnemyWagon = Boolean(config?.isEnemy);
    const engineLv = Math.max(1, config?.engineLv ?? 1);
    const armorLv = Math.max(1, config?.armorLv ?? 1);
    const maxHp =
      config?.maxHpOverride && config.maxHpOverride > 0
        ? Math.round(config.maxHpOverride)
        : computeWagonMaxHp(armorLv);
    const defVal =
      config?.defOverride && config.defOverride > 0
        ? Math.round(config.defOverride)
        : computeWagonDef(armorLv);
    this.state = {
      x: config?.spawnX ?? PLAYER_SPAWN.x,
      y: config?.spawnY ?? PLAYER_SPAWN.y,
      vx: 0,
      vy: 0,
      headingRad: config?.headingRad ?? 0,
      hp: maxHp,
      maxHp,
      def: defVal,
      shieldHp: 0,
      shieldRemainSec: 0,
      engineLv,
      armorLv,
      equippedTurret: config?.equippedTurret ?? 'HARPOON',
      terrainKind: 'SAND_FLAT',
      terrainMult: 1.0,
      dashRemainSec: 0,
      dashCooldownSec: 0,
      dashDirX: 1,
      dashDirY: 0,
      ultGauge: 100,
      ultActiveSec: 0,
      ultCooldownSec: 0,
      weakMarkRemainSec: 0,
      hitFlashSec: 0,
      turningTiltRad: 0,
      turnBounceSec: 0,
      lastFacingQuadrant: computeFacingQuadrant(config?.headingRad ?? 0),
      dirChangedThisFrame: false,
      stunRemainSec: 0,
      burnRemainSec: 0,
      burnDps: 0,
      healBlockRemainSec: 0,
    };
  }

  public reset(config: WagonStepConfig): void {
    this.isEnemyWagon = Boolean(config.isEnemy);
    const engineLv = Math.max(1, config.engineLv);
    const armorLv = Math.max(1, config.armorLv);
    const maxHp =
      config.maxHpOverride && config.maxHpOverride > 0
        ? Math.round(config.maxHpOverride)
        : computeWagonMaxHp(armorLv);
    const defVal =
      config.defOverride && config.defOverride > 0
        ? Math.round(config.defOverride)
        : computeWagonDef(armorLv);
    const initHeading = config.headingRad ?? 0;

    this.state.x = config.spawnX ?? PLAYER_SPAWN.x;
    this.state.y = config.spawnY ?? PLAYER_SPAWN.y;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.headingRad = initHeading;
    this.state.hp = maxHp;
    this.state.maxHp = maxHp;
    this.state.def = defVal;
    this.state.shieldHp = 0;
    this.state.shieldRemainSec = 0;
    this.state.engineLv = engineLv;
    this.state.armorLv = armorLv;
    this.state.equippedTurret = config.equippedTurret;
    this.state.terrainKind = 'SAND_FLAT';
    this.state.terrainMult = 1.0;
    this.state.dashRemainSec = 0;
    this.state.dashCooldownSec = 0;
    this.state.dashDirX = Math.cos(this.state.headingRad);
    this.state.dashDirY = Math.sin(this.state.headingRad);
    this.state.ultGauge = 100;
    this.state.ultActiveSec = 0;
    this.state.ultCooldownSec = 0;
    this.state.weakMarkRemainSec = 0;
    this.state.hitFlashSec = 0;
    this.state.turningTiltRad = 0;
    this.state.turnBounceSec = 0;
    this.state.lastFacingQuadrant = computeFacingQuadrant(initHeading);
    this.state.dirChangedThisFrame = false;
    this.state.stunRemainSec = 0;
    this.state.burnRemainSec = 0;
    this.state.burnDps = 0;
    this.state.healBlockRemainSec = 0;
  }

  public getState(): Readonly<WagonState> {
    return this.state;
  }

  public setEquippedTurret(turret: WagonTurretType): void {
    this.state.equippedTurret = turret;
  }

  public tryDash(inputX: number, inputY: number): boolean {
    if (this.state.dashCooldownSec > 0 || this.state.dashRemainSec > 0) {
      return false;
    }

    const mag = Math.hypot(inputX, inputY);
    if (mag > 0.05) {
      this.state.dashDirX = inputX / mag;
      this.state.dashDirY = inputY / mag;
      this.state.headingRad = Math.atan2(this.state.dashDirY, this.state.dashDirX);
    } else {
      this.state.dashDirX = Math.cos(this.state.headingRad);
      this.state.dashDirY = Math.sin(this.state.headingRad);
    }

    this.state.dashRemainSec = WAGON_DASH_DURATION_SEC;
    this.state.dashCooldownSec = WAGON_DASH_COOLDOWN_SEC;
    return true;
  }

  public isInvulnerable(): boolean {
    return this.state.dashRemainSec > 0;
  }

  public shouldAutoDash(
    enemyWagon: Readonly<WagonState>,
    stance: WagonTacticalStance
  ): boolean {
    if (stance !== 'CHARGE') return false;
    if (this.state.dashCooldownSec > 0 || this.state.dashRemainSec > 0) return false;
    if (this.state.stunRemainSec > 0 || enemyWagon.hp <= 0) return false;
    const dist = Math.hypot(enemyWagon.x - this.state.x, enemyWagon.y - this.state.y);
    return dist >= 145 && dist <= 480;
  }

  public tryCaptainUltimate(): boolean {
    if (this.state.ultGauge < 100 || this.state.ultActiveSec > 0) return false;
    this.state.ultGauge = 0;
    this.state.ultActiveSec = CAPTAIN_ULT_DURATION_SEC;
    this.state.ultCooldownSec = CAPTAIN_ULT_COOLDOWN_SEC;
    return true;
  }

  public applyShield(amount: number, durationSec: number): void {
    if (amount <= 0 || durationSec <= 0) return;
    this.state.shieldHp = Math.max(this.state.shieldHp, amount);
    this.state.shieldRemainSec = Math.max(this.state.shieldRemainSec, durationSec);
  }

  public shatterShield(): number {
    const broken = this.state.shieldHp;
    this.state.shieldHp = 0;
    this.state.shieldRemainSec = 0;
    return broken;
  }

  public applyWeakMark(durationSec: number): void {
    if (durationSec <= 0) return;
    this.state.weakMarkRemainSec = Math.max(this.state.weakMarkRemainSec, durationSec);
  }

  public applyStun(durationSec: number): void {
    if (durationSec <= 0) return;
    this.state.stunRemainSec = Math.max(this.state.stunRemainSec, durationSec);
  }

  public applyBurn(dps: number, durationSec: number): void {
    if (dps <= 0 || durationSec <= 0) return;
    this.state.burnDps = Math.max(this.state.burnDps, dps);
    this.state.burnRemainSec = Math.max(this.state.burnRemainSec, durationSec);
  }

  public applyHealBlock(durationSec: number): void {
    if (durationSec <= 0) return;
    this.state.healBlockRemainSec = Math.max(this.state.healBlockRemainSec, durationSec);
  }

  public addUltGauge(amount: number): void {
    if (amount <= 0) return;
    this.state.ultGauge = Math.min(100, this.state.ultGauge + amount);
    if (this.state.ultGauge >= 100) {
      this.state.ultCooldownSec = 0;
    }
  }

  public heal(amount: number): void {
    if (amount <= 0) return;
    const effective = this.state.healBlockRemainSec > 0 ? amount * 0.25 : amount;
    this.state.hp = Math.min(this.state.maxHp, this.state.hp + effective);
  }

  public takeDamage(amount: number): void {
    if (amount <= 0 || this.isInvulnerable()) return;
    let remaining = amount;
    if (this.state.shieldHp > 0 && this.state.shieldRemainSec > 0) {
      const absorbed = Math.min(this.state.shieldHp, remaining);
      this.state.shieldHp -= absorbed;
      remaining -= absorbed;
      if (this.state.shieldHp <= 0) {
        this.state.shieldRemainSec = 0;
      }
    }
    if (remaining > 0) {
      this.state.hp = Math.max(0, this.state.hp - remaining);
      this.state.hitFlashSec = 0.14;
    }
  }

  /**
   * Computes zero-GC tactical Auto-Pilot steering vector:
   * - Maintains optimal engagement distance + central objective control by stance
   * - Steers around obstacles & QUICKSAND terrain zones
   * - Snaps heading toward 8 preferred vectors to eliminate 4-dir sprite jitter
   */
  public computeAutoPilotInput(
    ctx: WagonAutoPilotContext,
    outVec: { x: number; y: number }
  ): void {
    const mapSpec = ctx.mapSystem.getMapSpec();
    const wx = this.state.x;
    const wy = this.state.y;
    const ex = ctx.enemyWagon.x;
    const ey = ctx.enemyWagon.y;

    const toEnemyX = ex - wx;
    const toEnemyY = ey - wy;
    const distEnemy = Math.max(1, Math.hypot(toEnemyX, toEnemyY));
    const nx = toEnemyX / distEnemy;
    const ny = toEnemyY / distEnemy;

    const hpRatio = this.state.maxHp > 0 ? this.state.hp / this.state.maxHp : 1;
    let preferredDist = hpRatio < 0.3 ? 295 : 235;
    let strafeAmp = 0.42;
    if (ctx.stance === 'CHARGE') {
      preferredDist = 165;
      strafeAmp = 0.25;
    } else if (ctx.stance === 'SPREAD') {
      preferredDist = 300;
      strafeAmp = 0.75;
    }

    let radial = 0;
    if (distEnemy > preferredDist + 22) radial = 0.9;
    else if (distEnemy < preferredDist - 22) radial = -0.7;

    const strafe = Math.sin(ctx.elapsedSec * 0.72) * strafeAmp;
    let steerX = nx * radial - ny * strafe;
    let steerY = ny * radial + nx * strafe;

    // Pull gently toward central objective when outside capture ring
    const obj = mapSpec.centralObjective;
    const toObjX = obj.x - wx;
    const toObjY = obj.y - wy;
    const distObj = Math.hypot(toObjX, toObjY);
    if (ctx.stance !== 'SPREAD' && distObj > obj.radius * 0.75) {
      steerX += (toObjX / distObj) * 0.32;
      steerY += (toObjY / distObj) * 0.32;
    }

    const baseMag = Math.max(0.001, Math.hypot(steerX, steerY));
    const probeDirX = steerX / baseMag;
    const probeDirY = steerY / baseMag;

    // Obstacle avoidance (current + 48px + 82px lookahead probes)
    const obsMarginX = WAGON_HITBOX_W * 0.5 + 32;
    const obsMarginY = WAGON_HITBOX_H * 0.5 + 32;
    const obstacles = mapSpec.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const ocx = obs.x + obs.width * 0.5;
      const ocy = obs.y + obs.height * 0.5;
      const halfW = obs.width * 0.5 + obsMarginX;
      const halfH = obs.height * 0.5 + obsMarginY;

      for (let p = 0; p < 3; p++) {
        const probeDist = p === 0 ? 0 : p === 1 ? 48 : 82;
        const px = wx + probeDirX * probeDist;
        const py = wy + probeDirY * probeDist;
        const dx = px - ocx;
        const dy = py - ocy;
        const penX = halfW - Math.abs(dx);
        const penY = halfH - Math.abs(dy);
        if (penX > 0 && penY > 0) {
          const weight = p === 0 ? 1.55 : p === 1 ? 1.15 : 0.75;
          const outLen = Math.max(1, Math.hypot(dx, dy));
          steerX += (dx / outLen) * weight;
          steerY += (dy / outLen) * weight;
          // Tangential skirt around center of obstacle
          const tangSign = dx * -probeDirY + dy * probeDirX >= 0 ? 1 : -1;
          steerX += -probeDirY * tangSign * 0.55 * weight;
          steerY += probeDirX * tangSign * 0.55 * weight;
        }
      }
    }

    // Quicksand avoidance & slight water-stream affinity
    const zones = mapSpec.terrainZones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const zcx = z.x + z.width * 0.5;
      const zcy = z.y + z.height * 0.5;
      if (z.kind === 'QUICKSAND') {
        const halfW = z.width * 0.5 + 26;
        const halfH = z.height * 0.5 + 26;
        for (let p = 0; p < 2; p++) {
          const probeDist = p === 0 ? 0 : 56;
          const px = wx + probeDirX * probeDist;
          const py = wy + probeDirY * probeDist;
          const dx = px - zcx;
          const dy = py - zcy;
          if (Math.abs(dx) < halfW && Math.abs(dy) < halfH) {
            const weight = p === 0 ? 1.5 : 1.15;
            const outLen = Math.max(1, Math.hypot(dx, dy));
            steerX += (dx / outLen) * weight;
            steerY += (dy / outLen) * weight;
            const tangSign = dx * -probeDirY + dy * probeDirX >= 0 ? 1 : -1;
            steerX += -probeDirY * tangSign * 0.45 * weight;
            steerY += probeDirX * tangSign * 0.45 * weight;
          }
        }
      } else if (z.kind === 'WATER_STREAM') {
        const dx = zcx - wx;
        const dy = zcy - wy;
        const d = Math.hypot(dx, dy);
        if (d > 24 && d < 220) {
          steerX += (dx / d) * 0.12;
          steerY += (dy / d) * 0.12;
        }
      }
    }

    // Arena wall clearance (keep away from 74px margin)
    const wallPad = 74;
    if (wx < wallPad) steerX += (wallPad - wx) / wallPad;
    else if (wx > ARENA_WORLD_WIDTH - wallPad) {
      steerX -= (wx - (ARENA_WORLD_WIDTH - wallPad)) / wallPad;
    }
    if (wy < wallPad) steerY += (wallPad - wy) / wallPad;
    else if (wy > ARENA_WORLD_HEIGHT - wallPad) {
      steerY -= (wy - (ARENA_WORLD_HEIGHT - wallPad)) / wallPad;
    }

    const finalMag = Math.hypot(steerX, steerY);
    if (finalMag < 0.04) {
      outVec.x = 0;
      outVec.y = 0;
      return;
    }

    const rawUx = steerX / finalMag;
    const rawUy = steerY / finalMag;

    // 8-direction preferred vector snap (45-deg sectors blended 65% / 35%)
    const rawAng = Math.atan2(rawUy, rawUx);
    const snapAng = Math.round(rawAng / (Math.PI / 4)) * (Math.PI / 4);
    const blendedX = Math.cos(snapAng) * 0.65 + rawUx * 0.35;
    const blendedY = Math.sin(snapAng) * 0.65 + rawUy * 0.35;
    const blendMag = Math.max(0.001, Math.hypot(blendedX, blendedY));
    const speedScale = Math.min(1, finalMag);

    outVec.x = (blendedX / blendMag) * speedScale;
    outVec.y = (blendedY / blendMag) * speedScale;
  }

  public update(
    dtSec: number,
    inputX: number,
    inputY: number,
    mapSystem: ArenaMapSystem,
    speedBonusMult = 1.0
  ): void {
    if (dtSec <= 0) return;

    this.state.dirChangedThisFrame = false;

    if (this.state.dashRemainSec > 0) {
      this.state.dashRemainSec = Math.max(0, this.state.dashRemainSec - dtSec);
    }
    if (this.state.dashCooldownSec > 0) {
      this.state.dashCooldownSec = Math.max(0, this.state.dashCooldownSec - dtSec);
    }
    if (this.state.ultActiveSec > 0) {
      this.state.ultActiveSec = Math.max(0, this.state.ultActiveSec - dtSec);
    } else if (this.state.ultGauge < 100) {
      this.state.ultGauge = Math.min(100, this.state.ultGauge + 7.5 * dtSec);
    }
    if (this.state.ultCooldownSec > 0) {
      this.state.ultCooldownSec = Math.max(0, this.state.ultCooldownSec - dtSec);
    }
    if (this.state.shieldRemainSec > 0) {
      this.state.shieldRemainSec = Math.max(0, this.state.shieldRemainSec - dtSec);
      if (this.state.shieldRemainSec <= 0) {
        this.state.shieldHp = 0;
      }
    }
    if (this.state.weakMarkRemainSec > 0) {
      this.state.weakMarkRemainSec = Math.max(0, this.state.weakMarkRemainSec - dtSec);
    }
    if (this.state.hitFlashSec > 0) {
      this.state.hitFlashSec = Math.max(0, this.state.hitFlashSec - dtSec);
    }
    if (this.state.turnBounceSec > 0) {
      this.state.turnBounceSec = Math.max(0, this.state.turnBounceSec - dtSec);
    }
    if (this.state.stunRemainSec > 0) {
      this.state.stunRemainSec = Math.max(0, this.state.stunRemainSec - dtSec);
    }
    if (this.state.burnRemainSec > 0) {
      this.state.burnRemainSec = Math.max(0, this.state.burnRemainSec - dtSec);
      if (this.state.burnRemainSec <= 0) {
        this.state.burnDps = 0;
      }
    }
    if (this.state.healBlockRemainSec > 0) {
      this.state.healBlockRemainSec = Math.max(0, this.state.healBlockRemainSec - dtSec);
    }

    const terrainKind = mapSystem.getTerrainZoneAt(this.state.x, this.state.y);
    const terrainMult = mapSystem.getTerrainSpeedMultiplier(this.state.x, this.state.y);
    this.state.terrainKind = terrainKind;
    this.state.terrainMult = terrainMult;

    let ux = 0;
    let uy = 0;
    if (this.state.stunRemainSec > 0) {
      ux = 0;
      uy = 0;
    } else if (this.state.dashRemainSec > 0) {
      ux = this.state.dashDirX;
      uy = this.state.dashDirY;
    } else {
      const mag = Math.hypot(inputX, inputY);
      if (mag > 1) {
        ux = inputX / mag;
        uy = inputY / mag;
      } else {
        ux = inputX;
        uy = inputY;
      }
    }

    const dashMult = this.state.dashRemainSec > 0 ? WAGON_DASH_SPEED_MULT : 1.0;
    const baseSpeed = this.isEnemyWagon
      ? computeEnemyWagonSpeed(this.state.engineLv, terrainMult, dashMult)
      : computeWagonSpeed(this.state.engineLv, terrainMult, dashMult);
    const maxSpeed = baseSpeed * Math.max(0, speedBonusMult);

    const targetVx = ux * maxSpeed;
    const targetVy = uy * maxSpeed;
    const lerpAlpha = Math.min(1, WAGON_INERTIA_RATE * dtSec);

    const nextVx = this.state.vx + (targetVx - this.state.vx) * lerpAlpha;
    const nextVy = this.state.vy + (targetVy - this.state.vy) * lerpAlpha;

    let nextX = this.state.x + nextVx * dtSec;
    let nextY = this.state.y + nextVy * dtSec;

    if (mapSystem.computeWhirlwindPull(nextX, nextY, dtSec, this.whirlwindBuf)) {
      nextX += this.whirlwindBuf.dx;
      nextY += this.whirlwindBuf.dy;
    }

    const resolved = mapSystem.resolveRectSlide(
      nextX,
      nextY,
      WAGON_HITBOX_W * 0.5,
      WAGON_HITBOX_H * 0.5,
      nextVx,
      nextVy,
      this.slideBuf
    );

    this.state.x = resolved.x;
    this.state.y = resolved.y;
    this.state.vx = Math.abs(resolved.vx) < 0.05 ? 0 : resolved.vx;
    this.state.vy = Math.abs(resolved.vy) < 0.05 ? 0 : resolved.vy;

    const speed = Math.hypot(this.state.vx, this.state.vy);
    const tiltLerp = Math.min(1, 14 * dtSec);
    if (speed > 4) {
      const targetHeading = Math.atan2(this.state.vy, this.state.vx);
      const delta = normalizeAngleDelta(targetHeading - this.state.headingRad);
      const maxTurn = WAGON_MAX_TURN_RATE_RAD_SEC * dtSec;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, delta));
      this.state.headingRad = normalizeAngleDelta(this.state.headingRad + appliedTurn);

      const turnRate = appliedTurn / Math.max(dtSec, 0.001);
      const desiredTilt = Math.max(-0.09, Math.min(0.09, turnRate * 0.014));
      this.state.turningTiltRad += (desiredTilt - this.state.turningTiltRad) * tiltLerp;

      const nextQuad = computeFacingQuadrant(this.state.headingRad);
      if (nextQuad !== this.state.lastFacingQuadrant) {
        this.state.lastFacingQuadrant = nextQuad;
        this.state.turnBounceSec = WAGON_TURN_BOUNCE_DURATION_SEC;
        this.state.dirChangedThisFrame = true;
      }
    } else {
      this.state.turningTiltRad += (0 - this.state.turningTiltRad) * tiltLerp;
    }
  }
}
