import {
  PLAYER_SPAWN,
  WAGON_BASE_HP,
  WAGON_HITBOX_H,
  WAGON_HITBOX_W,
  WAGON_HP_PER_ARMOR_LV,
  type TerrainZoneKind,
} from '@/data/arenaMapData';
import type { WagonTurretType } from '@/data/saveStore';
import { ArenaMapSystem, type SlideResult } from './ArenaMapSystem';

export const WAGON_BASE_SPEED_PX = 115;
export const WAGON_ENGINE_SPEED_STEP_PX = 4;
export const WAGON_INERTIA_RATE = 9;
export const WAGON_DASH_DURATION_SEC = 0.4;
export const WAGON_DASH_COOLDOWN_SEC = 5.0;
export const WAGON_DASH_SPEED_MULT = 2.4;
export const CAPTAIN_ULT_DURATION_SEC = 6.0;
export const CAPTAIN_ULT_COOLDOWN_SEC = 14.0;
export const WAGON_BASE_DEF = 12;
export const WAGON_DEF_PER_ARMOR_LV = 2;

/**
 * Pure PRD v3.0 Wagon Velocity Formula:
 * V_wagon = (115 + 4 * (L_engine - 1)) * M_terrain * M_dash
 */
export function computeWagonSpeed(
  engineLv: number,
  terrainMult: number,
  dashMult: number
): number {
  const safeLv = Math.max(1, Math.floor(engineLv));
  return (WAGON_BASE_SPEED_PX + WAGON_ENGINE_SPEED_STEP_PX * (safeLv - 1)) * terrainMult * dashMult;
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
}

export interface WagonStepConfig {
  spawnX?: number;
  spawnY?: number;
  headingRad?: number;
  engineLv: number;
  armorLv: number;
  equippedTurret: WagonTurretType;
}

/**
 * Pure 360-degree Wagon Steering & Dash Controller (zero DOM/Canvas/Audio dependencies).
 */
export class WagonController {
  private readonly state: WagonState;
  private readonly slideBuf: SlideResult = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    collided: false,
  };
  private readonly whirlwindBuf = { dx: 0, dy: 0 };

  constructor(config?: WagonStepConfig) {
    const engineLv = Math.max(1, config?.engineLv ?? 1);
    const armorLv = Math.max(1, config?.armorLv ?? 1);
    const maxHp = computeWagonMaxHp(armorLv);
    this.state = {
      x: config?.spawnX ?? PLAYER_SPAWN.x,
      y: config?.spawnY ?? PLAYER_SPAWN.y,
      vx: 0,
      vy: 0,
      headingRad: config?.headingRad ?? 0,
      hp: maxHp,
      maxHp,
      def: computeWagonDef(armorLv),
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
    };
  }

  public reset(config: WagonStepConfig): void {
    const engineLv = Math.max(1, config.engineLv);
    const armorLv = Math.max(1, config.armorLv);
    const maxHp = computeWagonMaxHp(armorLv);

    this.state.x = config.spawnX ?? PLAYER_SPAWN.x;
    this.state.y = config.spawnY ?? PLAYER_SPAWN.y;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.headingRad = config.headingRad ?? 0;
    this.state.hp = maxHp;
    this.state.maxHp = maxHp;
    this.state.def = computeWagonDef(armorLv);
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

  public applyWeakMark(durationSec: number): void {
    if (durationSec <= 0) return;
    this.state.weakMarkRemainSec = Math.max(this.state.weakMarkRemainSec, durationSec);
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
    this.state.hp = Math.min(this.state.maxHp, this.state.hp + amount);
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

  public update(
    dtSec: number,
    inputX: number,
    inputY: number,
    mapSystem: ArenaMapSystem,
    speedBonusMult = 1.0
  ): void {
    if (dtSec <= 0) return;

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

    const terrainKind = mapSystem.getTerrainZoneAt(this.state.x, this.state.y);
    const terrainMult = mapSystem.getTerrainSpeedMultiplier(this.state.x, this.state.y);
    this.state.terrainKind = terrainKind;
    this.state.terrainMult = terrainMult;

    let ux = 0;
    let uy = 0;
    if (this.state.dashRemainSec > 0) {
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
    const maxSpeed =
      computeWagonSpeed(this.state.engineLv, terrainMult, dashMult) * Math.max(1.0, speedBonusMult);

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
    if (speed > 4) {
      this.state.headingRad = Math.atan2(this.state.vy, this.state.vx);
    }
  }
}
