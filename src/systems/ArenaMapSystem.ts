import {
  ARENA_CANVAS_H,
  ARENA_CANVAS_W,
  ARENA_MAP_SPECS,
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  type ArenaMapSpec,
  type TerrainZoneKind,
} from '@/data/arenaMapData';

export interface SlideResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  collided: boolean;
}

export type ObjectiveOwner = 'NONE' | 'PLAYER' | 'ENEMY' | 'CONTESTED';

export interface ObjectiveRuntimeState {
  cycleTimerSec: number;
  activeRemainSec: number;
  pulseReady: boolean;
  whirlwindActive: boolean;
  owner: ObjectiveOwner;
}

/**
 * Pure Fixed-Arena Map & Collision System (zero DOM/Canvas/Audio dependencies).
 */
export class ArenaMapSystem {
  private mapSpec: ArenaMapSpec;
  private readonly objectiveState: ObjectiveRuntimeState = {
    cycleTimerSec: 0,
    activeRemainSec: 0,
    pulseReady: false,
    whirlwindActive: false,
    owner: 'NONE',
  };

  constructor(initialMap: ArenaMapSpec = ARENA_MAP_SPECS.ARENA_OASIS) {
    this.mapSpec = initialMap;
    this.reset(initialMap);
  }

  public reset(mapSpec: ArenaMapSpec): void {
    this.mapSpec = mapSpec;
    this.objectiveState.cycleTimerSec = 0;
    this.objectiveState.activeRemainSec = 0;
    this.objectiveState.pulseReady = false;
    this.objectiveState.whirlwindActive = false;
    this.objectiveState.owner = 'NONE';
  }

  public getMapSpec(): ArenaMapSpec {
    return this.mapSpec;
  }

  public getObjectiveState(): Readonly<ObjectiveRuntimeState> {
    return this.objectiveState;
  }

  public getTerrainZoneAt(x: number, y: number): TerrainZoneKind {
    const zones = this.mapSpec.terrainZones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height) {
        return z.kind;
      }
    }
    return 'SAND_FLAT';
  }

  public getTerrainSpeedMultiplier(x: number, y: number): number {
    const zones = this.mapSpec.terrainZones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height) {
        return z.speedMult;
      }
    }
    return 1.0;
  }

  /**
   * Resolves AABB obstacle collisions via minimum-penetration-axis slide
   * and clamps cleanly inside the 1280 x 720 arena boundaries.
   */
  public resolveRectSlide(
    rawX: number,
    rawY: number,
    halfW: number,
    halfH: number,
    rawVx: number,
    rawVy: number,
    out: SlideResult
  ): SlideResult {
    let x = rawX;
    let y = rawY;
    let vx = rawVx;
    let vy = rawVy;
    let collided = false;

    const minX = halfW;
    const maxX = ARENA_WORLD_WIDTH - halfW;
    const minY = halfH;
    const maxY = ARENA_WORLD_HEIGHT - halfH;

    if (x < minX) {
      x = minX;
      if (vx < 0) vx = 0;
      collided = true;
    } else if (x > maxX) {
      x = maxX;
      if (vx > 0) vx = 0;
      collided = true;
    }

    if (y < minY) {
      y = minY;
      if (vy < 0) vy = 0;
      collided = true;
    } else if (y > maxY) {
      y = maxY;
      if (vy > 0) vy = 0;
      collided = true;
    }

    const obstacles = this.mapSpec.obstacles;
    // Two passes handle corner contacts against adjacent obstacles cleanly.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const obsCx = obs.x + obs.width * 0.5;
        const obsCy = obs.y + obs.height * 0.5;
        const obsHalfW = obs.width * 0.5;
        const obsHalfH = obs.height * 0.5;

        const dx = x - obsCx;
        const dy = y - obsCy;
        const overlapX = halfW + obsHalfW - Math.abs(dx);
        const overlapY = halfH + obsHalfH - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          collided = true;
          if (overlapX < overlapY) {
            const signX = dx >= 0 ? 1 : -1;
            x += signX * overlapX;
            if ((signX > 0 && vx < 0) || (signX < 0 && vx > 0)) {
              vx = 0;
            }
          } else {
            const signY = dy >= 0 ? 1 : -1;
            y += signY * overlapY;
            if ((signY > 0 && vy < 0) || (signY < 0 && vy > 0)) {
              vy = 0;
            }
          }
        }
      }
    }

    // Re-clamp boundary after obstacle push-out.
    if (x < minX) x = minX;
    else if (x > maxX) x = maxX;
    if (y < minY) y = minY;
    else if (y > maxY) y = maxY;

    out.x = x;
    out.y = y;
    out.vx = vx;
    out.vy = vy;
    out.collided = collided;
    return out;
  }

  /**
   * Resolves circle-vs-AABB obstacle collisions for autonomous support units
   * and clamps inside arena bounds [radius, W-radius] x [radius, H-radius].
   */
  public resolveCircleSlide(
    rawX: number,
    rawY: number,
    radius: number,
    rawVx: number,
    rawVy: number,
    out: SlideResult
  ): SlideResult {
    let x = rawX;
    let y = rawY;
    let vx = rawVx;
    let vy = rawVy;
    let collided = false;

    const minX = radius;
    const maxX = ARENA_WORLD_WIDTH - radius;
    const minY = radius;
    const maxY = ARENA_WORLD_HEIGHT - radius;

    if (x < minX) {
      x = minX;
      if (vx < 0) vx = 0;
      collided = true;
    } else if (x > maxX) {
      x = maxX;
      if (vx > 0) vx = 0;
      collided = true;
    }

    if (y < minY) {
      y = minY;
      if (vy < 0) vy = 0;
      collided = true;
    } else if (y > maxY) {
      y = maxY;
      if (vy > 0) vy = 0;
      collided = true;
    }

    const obstacles = this.mapSpec.obstacles;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const closestX = Math.max(obs.x, Math.min(x, obs.x + obs.width));
        const closestY = Math.max(obs.y, Math.min(y, obs.y + obs.height));
        const dx = x - closestX;
        const dy = y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < radius * radius) {
          collided = true;
          if (distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            const nx = dx / dist;
            const ny = dy / dist;
            x += nx * push;
            y += ny * push;
            const vn = vx * nx + vy * ny;
            if (vn < 0) {
              vx -= vn * nx;
              vy -= vn * ny;
            }
          } else {
            // Center fell inside obstacle rect; push out via nearest edge
            const leftPen = x - obs.x;
            const rightPen = obs.x + obs.width - x;
            const topPen = y - obs.y;
            const botPen = obs.y + obs.height - y;
            const minPen = Math.min(leftPen, rightPen, topPen, botPen);
            if (minPen === leftPen) x = obs.x - radius;
            else if (minPen === rightPen) x = obs.x + obs.width + radius;
            else if (minPen === topPen) y = obs.y - radius;
            else y = obs.y + obs.height + radius;
          }
        }
      }
    }

    if (x < minX) x = minX;
    else if (x > maxX) x = maxX;
    if (y < minY) y = minY;
    else if (y > maxY) y = maxY;

    out.x = x;
    out.y = y;
    out.vx = vx;
    out.vy = vy;
    out.collided = collided;
    return out;
  }

  public isPointInsideObstacle(x: number, y: number): boolean {
    const obstacles = this.mapSpec.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (x >= obs.x && x <= obs.x + obs.width && y >= obs.y && y <= obs.y + obs.height) {
        return true;
      }
    }
    return false;
  }

  public updateObjective(dtSec: number, playerInZone: boolean, enemyInZone: boolean): void {
    const obj = this.mapSpec.centralObjective;
    this.objectiveState.pulseReady = false;

    if (playerInZone && enemyInZone) {
      this.objectiveState.owner = 'CONTESTED';
    } else if (playerInZone) {
      this.objectiveState.owner = 'PLAYER';
    } else if (enemyInZone) {
      this.objectiveState.owner = 'ENEMY';
    } else {
      this.objectiveState.owner = 'NONE';
    }

    if (this.objectiveState.activeRemainSec > 0) {
      this.objectiveState.activeRemainSec = Math.max(0, this.objectiveState.activeRemainSec - dtSec);
      this.objectiveState.whirlwindActive =
        obj.kind === 'ANCIENT_ALTAR' && this.objectiveState.activeRemainSec > 0;
      if (this.objectiveState.activeRemainSec === 0) {
        this.objectiveState.whirlwindActive = false;
      }
      return;
    }

    this.objectiveState.cycleTimerSec += dtSec;
    if (this.objectiveState.cycleTimerSec >= obj.intervalSec) {
      this.objectiveState.cycleTimerSec -= obj.intervalSec;
      this.objectiveState.activeRemainSec = obj.durationSec;
      this.objectiveState.pulseReady = obj.kind === 'MIRAGE_SPRING';
      this.objectiveState.whirlwindActive = obj.kind === 'ANCIENT_ALTAR';
    }
  }

  public isPointInCentralObjective(x: number, y: number): boolean {
    const obj = this.mapSpec.centralObjective;
    const dx = x - obj.x;
    const dy = y - obj.y;
    return dx * dx + dy * dy <= obj.radius * obj.radius;
  }

  public computeWhirlwindPull(
    x: number,
    y: number,
    dtSec: number,
    outOffset: { dx: number; dy: number }
  ): boolean {
    outOffset.dx = 0;
    outOffset.dy = 0;
    if (!this.objectiveState.whirlwindActive) return false;
    const obj = this.mapSpec.centralObjective;
    if (obj.pullForce <= 0) return false;

    const toCenterX = obj.x - x;
    const toCenterY = obj.y - y;
    const dist = Math.hypot(toCenterX, toCenterY);
    if (dist < 1 || dist > obj.radius * 2.2) return false;

    const pullScale = (obj.pullForce * dtSec) / dist;
    outOffset.dx = toCenterX * pullScale;
    outOffset.dy = toCenterY * pullScale;
    return true;
  }

  public static getMaxCameraX(viewW = ARENA_CANVAS_W): number {
    return Math.max(0, ARENA_WORLD_WIDTH - viewW);
  }

  public static getMaxCameraY(viewH = ARENA_CANVAS_H): number {
    return Math.max(0, ARENA_WORLD_HEIGHT - viewH);
  }

  public static clampCamera(
    targetX: number,
    targetY: number,
    outCam: { x: number; y: number },
    viewW = ARENA_CANVAS_W,
    viewH = ARENA_CANVAS_H
  ): void {
    const maxCamX = Math.max(0, ARENA_WORLD_WIDTH - viewW);
    const maxCamY = Math.max(0, ARENA_WORLD_HEIGHT - viewH);
    const rawX = targetX - viewW * 0.5;
    const rawY = targetY - viewH * 0.5;
    outCam.x = Math.min(maxCamX, Math.max(0, rawX));
    outCam.y = Math.min(maxCamY, Math.max(0, rawY));
  }
}
