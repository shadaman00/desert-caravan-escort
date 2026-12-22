import {
  ARENA_CANVAS_W,
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  MINIMAP_HEIGHT,
  MINIMAP_WIDTH,
  type ArenaMapId,
  type ArenaMapSpec,
  type ArenaObstacle,
} from '@/data/arenaMapData';
import type { AssetKey, TurretId } from '@/data/masterData';
import { turretTypeToId, type WagonTurretType } from '@/data/saveStore';
import type { TiledMapData, TiledTileLayer } from '@/data/tiledMapTypes';
import type { AssetLoader, FacingDir4 } from '@/core/AssetLoader';
import { ObjectPool } from '@/core/ObjectPool';
import {
  ELEMENT_META,
  ENEMY_UNIT_DISPLAY_SPECS,
  SUPPORT_UNIT_SPECS,
  TURRET_ELEMENT_MAP,
  computeElementCounterMult,
  computeMultiCoreCounterMult,
  type ElementType,
} from '@/data/rosterSynergyData';
import type { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import type { ObjectiveRuntimeState } from '@/systems/ArenaMapSystem';
import { ENEMY_WAGON_TARGET_ID, type SupportUnitState } from '@/systems/SquadAISystem';
import type { SynergyModifiers, SynergySystem } from '@/systems/SynergySystem';
import type { WagonState, WagonTacticalStance } from '@/systems/WagonController';
import {
  drawFootRing,
  drawTopDownUnitFallback,
  drawTopDownWagonFallback,
  type TeamAffiliation,
} from './FallbackShapes';

import {
  computeEntityScale,
  type ArenaRenderFrame,
  type IBattleRenderer,
  type RendererVisualMetrics,
} from './IBattleRenderer';

export type { ArenaRenderFrame };
export { computeEntityScale };

export interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeSec: number;
  maxLifeSec: number;
  radius: number;
  color: string;
}

export interface WheelTrack {
  active: boolean;
  x: number;
  y: number;
  headingRad: number;
  lifeSec: number;
  maxLifeSec: number;
  width: number;
}

export interface MuzzleFlash {
  active: boolean;
  x: number;
  y: number;
  angleRad: number;
  lifeSec: number;
  maxLifeSec: number;
  radius: number;
  colorHex: string;
}

export interface ImpactSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeSec: number;
  maxLifeSec: number;
  length: number;
  colorHex: string;
}

export interface HeatWaveRing {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  lifeSec: number;
  maxLifeSec: number;
  colorHex: string;
}

interface SandWindParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  alpha: number;
  phase: number;
}

type SortableEntityKind = 'OBSTACLE' | 'UNIT' | 'PLAYER_WAGON' | 'ENEMY_WAGON';

interface RenderableSortItem {
  kind: SortableEntityKind;
  sortY: number;
  obstacle: ArenaObstacle | null;
  unit: SupportUnitState | null;
}

export function radToFacingDir4(rad: number): FacingDir4 {
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  if (dx >= 0 && dy >= 0) return 'se';
  if (dx < 0 && dy >= 0) return 'sw';
  if (dx >= 0 && dy < 0) return 'ne';
  return 'nw';
}

function createDustParticle(): DustParticle {
  return {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeSec: 0,
    maxLifeSec: 0.4,
    radius: 5,
    color: 'rgba(217, 179, 120, 0.55)',
  };
}

function resetDustParticle(p: DustParticle): void {
  p.active = false;
  p.lifeSec = 0;
}

function createWheelTrack(): WheelTrack {
  return {
    active: false,
    x: 0,
    y: 0,
    headingRad: 0,
    lifeSec: 0,
    maxLifeSec: 3.0,
    width: 24,
  };
}

function resetWheelTrack(t: WheelTrack): void {
  t.active = false;
  t.lifeSec = 0;
}

function createMuzzleFlash(): MuzzleFlash {
  return {
    active: false,
    x: 0,
    y: 0,
    angleRad: 0,
    lifeSec: 0,
    maxLifeSec: 0.09,
    radius: 10,
    colorHex: '#fde047',
  };
}

function resetMuzzleFlash(m: MuzzleFlash): void {
  m.active = false;
  m.lifeSec = 0;
}

function createImpactSpark(): ImpactSpark {
  return {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeSec: 0,
    maxLifeSec: 0.24,
    length: 8,
    colorHex: '#fef08a',
  };
}

function resetImpactSpark(s: ImpactSpark): void {
  s.active = false;
  s.lifeSec = 0;
}

function createHeatWaveRing(): HeatWaveRing {
  return {
    active: false,
    x: 0,
    y: 0,
    maxRadius: 42,
    lifeSec: 0,
    maxLifeSec: 0.32,
    colorHex: '#fed7aa',
  };
}

function resetHeatWaveRing(h: HeatWaveRing): void {
  h.active = false;
  h.lifeSec = 0;
}

const TURRET_ASSET_BY_ID: Record<TurretId, AssetKey> = {
  TUR_01: 'TURRET_HARPOON',
  TUR_02: 'TURRET_LASER',
  TUR_03: 'TURRET_MORTAR',
};

const TILED_FLIP_MASK = 0x1fffffff;

/**
 * Top-Down 2D Fixed-Arena Renderer (responsive wide viewport over 1280 x 720 world + 128 x 72 minimap).
 * Supports 4-direction cel-shaded unit sprites, independent 360-degree turret rotation,
 * preallocated Y-sorting, and cached Tiled arena ground rendering with automatic fallbacks.
 */
export class ArenaRenderer implements IBattleRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly assets: AssetLoader;
  private readonly dustPool: ObjectPool<DustParticle>;
  private readonly wheelTrackPool: ObjectPool<WheelTrack>;
  private readonly muzzleFlashPool: ObjectPool<MuzzleFlash>;
  private readonly sparkPool: ObjectPool<ImpactSpark>;
  private readonly heatWavePool: ObjectPool<HeatWaveRing>;
  private readonly sandWindParticles: SandWindParticle[] = [];
  private readonly ySortQueue: RenderableSortItem[] = [];
  private readonly ySortPool: RenderableSortItem[] = [];
  private readonly tiledGroundCache = new Map<ArenaMapId, HTMLCanvasElement>();
  private readonly atmosphereCache = new Map<string, HTMLCanvasElement>();
  private readonly flashCanvas: HTMLCanvasElement | null = null;
  private readonly flashCtx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private logicalW = ARENA_CANVAS_W;
  private logicalH = 540;
  private entityScale = 1.0;
  private dustAccumSec = 0;
  private playerTrackAccumSec = 0;
  private enemyTrackAccumSec = 0;
  private playerTurretRecoil = 0;
  private enemyTurretRecoil = 0;
  private shakeIntensity = 0;
  private shakeDurationSec = 0.2;
  private shakeElapsedSec = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private zoomPunchScale = 1.0;
  private activeTracksCount = 0;
  private activeMuzzlesCount = 0;
  private activeSparksCount = 0;

  constructor(canvas: HTMLCanvasElement, assets: AssetLoader) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to acquire 2D canvas context for ArenaRenderer.');
    }
    this.ctx = context;
    this.assets = assets;
    this.dustPool = new ObjectPool<DustParticle>(120, createDustParticle, resetDustParticle);
    this.wheelTrackPool = new ObjectPool<WheelTrack>(180, createWheelTrack, resetWheelTrack);
    this.muzzleFlashPool = new ObjectPool<MuzzleFlash>(24, createMuzzleFlash, resetMuzzleFlash);
    this.sparkPool = new ObjectPool<ImpactSpark>(128, createImpactSpark, resetImpactSpark);
    this.heatWavePool = new ObjectPool<HeatWaveRing>(12, createHeatWaveRing, resetHeatWaveRing);

    for (let i = 0; i < 32; i++) {
      this.sandWindParticles.push({
        x: ((i * 197) % 1280),
        y: ((i * 113) % 720),
        vx: -115 - (i % 5) * 24,
        vy: 14 + (i % 4) * 5,
        length: 22 + (i % 4) * 11,
        alpha: 0.08 + (i % 4) * 0.035,
        phase: i * 0.7,
      });
    }

    if (typeof document !== 'undefined') {
      const fc = document.createElement('canvas');
      fc.width = 128;
      fc.height = 128;
      this.flashCanvas = fc;
      this.flashCtx = fc.getContext('2d');
    }

    this.resizeCanvas();
  }

  public getLogicalSize(): { width: number; height: number } {
    return { width: this.logicalW, height: this.logicalH };
  }

  public getEntityScale(): number {
    return this.entityScale;
  }

  public resizeCanvas(): void {
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.dpr = Math.min(2, Math.max(1, rawDpr));
    const rect = this.canvas.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
    if (aspect < 1.0) {
      this.logicalH = 720;
      this.logicalW = Math.max(320, Math.min(720, Math.round(this.logicalH * aspect)));
    } else {
      this.logicalH = 540;
      this.logicalW = Math.max(540, Math.min(1280, Math.round(this.logicalH * aspect)));
    }
    this.entityScale = computeEntityScale(this.logicalW, this.logicalH);
    this.canvas.width = Math.round(this.logicalW * this.dpr);
    this.canvas.height = Math.round(this.logicalH * this.dpr);
  }

  public clearParticles(): void {
    this.dustPool.releaseAll();
    this.wheelTrackPool.releaseAll();
    this.muzzleFlashPool.releaseAll();
    this.sparkPool.releaseAll();
    this.heatWavePool.releaseAll();
    this.dustAccumSec = 0;
    this.playerTrackAccumSec = 0;
    this.enemyTrackAccumSec = 0;
    this.playerTurretRecoil = 0;
    this.enemyTurretRecoil = 0;
    this.shakeIntensity = 0;
    this.shakeElapsedSec = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
    this.zoomPunchScale = 1.0;
    this.activeTracksCount = 0;
    this.activeMuzzlesCount = 0;
    this.activeSparksCount = 0;
  }

  public triggerCameraShake(intensityPx: number, durationSec = 0.22): void {
    if (intensityPx >= this.shakeIntensity * Math.exp(-8 * this.shakeElapsedSec)) {
      this.shakeIntensity = Math.min(18, Math.max(0, intensityPx));
      this.shakeDurationSec = Math.max(0.06, durationSec);
      this.shakeElapsedSec = 0;
    }
  }

  public triggerZoomPunch(targetScale = 1.03, durationSec = 0.16): void {
    void durationSec;
    this.zoomPunchScale = Math.max(this.zoomPunchScale, Math.min(1.06, targetScale));
  }

  public updateCameraFx(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec));
    if (this.shakeIntensity > 0.15) {
      this.shakeElapsedSec += dt;
      const amp = this.shakeIntensity * Math.exp(-9.5 * this.shakeElapsedSec);
      if (amp <= 0.15 || this.shakeElapsedSec >= this.shakeDurationSec) {
        this.shakeIntensity = 0;
        this.shakeOffsetX = 0;
        this.shakeOffsetY = 0;
      } else {
        const t = this.shakeElapsedSec * 58;
        this.shakeOffsetX = Math.cos(t) * amp;
        this.shakeOffsetY = Math.sin(t * 1.37) * amp * 0.85;
      }
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    if (Math.abs(this.zoomPunchScale - 1.0) > 0.0005) {
      this.zoomPunchScale += (1.0 - this.zoomPunchScale) * Math.min(1, dt * 15);
    } else {
      this.zoomPunchScale = 1.0;
    }
  }

  public getVisualMetrics(): RendererVisualMetrics {
    return {
      entityScale: this.entityScale,
      logicalW: this.logicalW,
      logicalH: this.logicalH,
      shakeX: this.shakeOffsetX,
      shakeY: this.shakeOffsetY,
      zoomPunch: this.zoomPunchScale,
      activeTracks: this.activeTracksCount,
      activeMuzzles: this.activeMuzzlesCount,
      activeSparks: this.activeSparksCount,
      activeSandWind: this.sandWindParticles.length,
    };
  }

  private isPointInWaterStream(x: number, y: number, mapSpec?: ArenaMapSpec): boolean {
    if (!mapSpec) return false;
    const zones = mapSpec.terrainZones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (
        z.kind === 'WATER_STREAM' &&
        x >= z.x &&
        x <= z.x + z.width &&
        y >= z.y &&
        y <= z.y + z.height
      ) {
        return true;
      }
    }
    return false;
  }

  public updateParticles(
    dtSec: number,
    wagon: Readonly<WagonState>,
    units?: readonly SupportUnitState[],
    enemyWagon?: Readonly<WagonState>,
    combat?: ArenaCombatSystem,
    mapSpec?: ArenaMapSpec
  ): void {
    const dt = Math.max(0, Math.min(0.1, dtSec));
    this.playerTurretRecoil *= Math.exp(-16 * dt);
    this.enemyTurretRecoil *= Math.exp(-16 * dt);

    const speed = Math.hypot(wagon.vx, wagon.vy);
    if (wagon.dirChangedThisFrame) {
      for (let i = 0; i < 3; i++) {
        const p = this.dustPool.acquire();
        if (!p) break;
        const spreadAngle = wagon.headingRad + Math.PI + (i - 1) * 0.55;
        p.active = true;
        p.x = wagon.x + Math.cos(spreadAngle) * 14;
        p.y = wagon.y + 12 + Math.sin(spreadAngle) * 8;
        p.vx = Math.cos(spreadAngle) * 34 - wagon.vx * 0.15;
        p.vy = Math.sin(spreadAngle) * 24 - wagon.vy * 0.15;
        p.maxLifeSec = 0.36;
        p.lifeSec = 0.36;
        p.radius = 6 + i;
        p.color =
          wagon.terrainKind === 'WATER_STREAM'
            ? 'rgba(103, 232, 249, 0.72)'
            : 'rgba(217, 179, 120, 0.62)';
      }
    }

    if (speed > 25) {
      const interval = wagon.dashRemainSec > 0 ? 0.025 : 0.07;
      this.dustAccumSec += dt;
      if (this.dustAccumSec >= interval) {
        this.dustAccumSec = 0;
        const p = this.dustPool.acquire();
        if (p) {
          const backX = -Math.cos(wagon.headingRad) * 18;
          const backY = -Math.sin(wagon.headingRad) * 18;
          p.active = true;
          p.x = wagon.x + backX;
          p.y = wagon.y + backY;
          p.vx = -wagon.vx * 0.2;
          p.vy = -wagon.vy * 0.2;
          p.maxLifeSec = wagon.dashRemainSec > 0 ? 0.42 : 0.32;
          p.lifeSec = p.maxLifeSec;
          p.radius = wagon.dashRemainSec > 0 ? 8 : 5;
          p.color =
            wagon.dashRemainSec > 0
              ? 'rgba(251, 191, 36, 0.55)'
              : wagon.terrainKind === 'WATER_STREAM'
                ? 'rgba(125, 211, 252, 0.68)'
                : 'rgba(217, 179, 120, 0.5)';
        }
      }

      this.playerTrackAccumSec += dt;
      if (this.playerTrackAccumSec >= 0.08) {
        this.playerTrackAccumSec = 0;
        const track = this.wheelTrackPool.acquire();
        if (track) {
          track.active = true;
          track.x = wagon.x;
          track.y = wagon.y + 8 * this.entityScale;
          track.headingRad = wagon.headingRad;
          track.maxLifeSec = 3.0;
          track.lifeSec = 3.0;
          track.width = 20 * this.entityScale;
        }
      }
    }

    if (enemyWagon && enemyWagon.hp > 0) {
      const eSpd = Math.hypot(enemyWagon.vx, enemyWagon.vy);
      if (eSpd > 20) {
        this.enemyTrackAccumSec += dt;
        if (this.enemyTrackAccumSec >= 0.09) {
          this.enemyTrackAccumSec = 0;
          const track = this.wheelTrackPool.acquire();
          if (track) {
            track.active = true;
            track.x = enemyWagon.x;
            track.y = enemyWagon.y + 8 * this.entityScale;
            track.headingRad = enemyWagon.headingRad;
            track.maxLifeSec = 3.0;
            track.lifeSec = 3.0;
            track.width = 20 * this.entityScale;
          }
        }
      }
    }

    if (units) {
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive) continue;
        const uSpd = Math.hypot(u.vx, u.vy);
        if (uSpd < 25) continue;
        const inWater = this.isPointInWaterStream(u.x, u.y, mapSpec);
        if (!inWater && !u.isKitingRetreat && u.stanceBoostRemainSec <= 0) continue;
        if (Math.random() > dt * (inWater ? 18 : 14)) continue;
        const p = this.dustPool.acquire();
        if (!p) break;
        const backAng = Math.atan2(-u.vy, -u.vx);
        p.active = true;
        p.x = u.x + Math.cos(backAng) * 6;
        p.y = u.y + 6 + Math.sin(backAng) * 5;
        p.vx = -u.vx * 0.18;
        p.vy = -u.vy * 0.18;
        p.maxLifeSec = 0.28;
        p.lifeSec = 0.28;
        p.radius = inWater ? 4.5 : u.isKitingRetreat ? 4 : 5;
        p.color = inWater
          ? 'rgba(125, 211, 252, 0.72)'
          : u.isKitingRetreat
            ? 'rgba(134, 239, 172, 0.55)'
            : 'rgba(253, 224, 71, 0.5)';
      }
    }

    if (combat) {
      const muzzles = combat.getFrameMuzzles();
      const mCount = combat.getFrameMuzzleCount();
      const isMortar = combat.getFrameEvents().mortarFired;
      for (let i = 0; i < mCount; i++) {
        const ev = muzzles[i];
        if (Math.hypot(ev.x - wagon.x, ev.y - wagon.y) < 42) {
          this.playerTurretRecoil = Math.max(this.playerTurretRecoil, 4.5);
        } else if (enemyWagon && Math.hypot(ev.x - enemyWagon.x, ev.y - enemyWagon.y) < 42) {
          this.enemyTurretRecoil = Math.max(this.enemyTurretRecoil, 4.5);
        }
        const m = this.muzzleFlashPool.acquire();
        if (!m) break;
        m.active = true;
        m.x = ev.x;
        m.y = ev.y;
        m.angleRad = ev.angleRad;
        m.maxLifeSec = 0.09;
        m.lifeSec = 0.09;
        m.radius = isMortar ? 13 : 9;
        m.colorHex = ev.colorHex;
      }

      const impacts = combat.getFrameImpacts();
      const iCount = combat.getFrameImpactCount();
      for (let i = 0; i < iCount; i++) {
        const imp = impacts[i];
        const isHeavy = imp.isHeatWave || imp.intensity >= 1.2;
        const sparkCount = isHeavy ? 8 : 6;
        for (let s = 0; s < sparkCount; s++) {
          const sp = this.sparkPool.acquire();
          if (!sp) break;
          const a = (s * Math.PI * 2) / sparkCount + (i * 0.45);
          const spd = (isHeavy ? 175 : 120) + (s % 3) * 32;
          sp.active = true;
          sp.x = imp.x;
          sp.y = imp.y;
          sp.vx = Math.cos(a) * spd;
          sp.vy = Math.sin(a) * spd;
          sp.maxLifeSec = isHeavy ? 0.28 : 0.2;
          sp.lifeSec = sp.maxLifeSec;
          sp.length = isHeavy ? 11 : 7;
          sp.colorHex = imp.colorHex;
        }
        if (imp.isHeatWave || isHeavy) {
          const hw = this.heatWavePool.acquire();
          if (hw) {
            hw.active = true;
            hw.x = imp.x;
            hw.y = imp.y;
            hw.maxRadius = 46;
            hw.maxLifeSec = 0.34;
            hw.lifeSec = 0.34;
            hw.colorHex = imp.colorHex;
          }
        }
      }
    }

    for (let i = 0; i < this.sandWindParticles.length; i++) {
      const w = this.sandWindParticles[i];
      w.x += w.vx * dt;
      w.y += (w.vy + Math.sin(w.phase) * 8) * dt;
      w.phase += dt * 3;
      if (w.x < -60) w.x += ARENA_WORLD_WIDTH + 120;
      if (w.y > ARENA_WORLD_HEIGHT + 20) w.y -= ARENA_WORLD_HEIGHT + 40;
    }

    this.dustPool.forEachActive((p) => {
      p.lifeSec -= dt;
      if (p.lifeSec <= 0) {
        this.dustPool.release(p);
        return;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.radius += 10 * dt;
    });

    let tracksCount = 0;
    this.wheelTrackPool.forEachActive((t) => {
      t.lifeSec -= dt;
      if (t.lifeSec <= 0) {
        this.wheelTrackPool.release(t);
        return;
      }
      tracksCount += 1;
    });
    this.activeTracksCount = tracksCount;

    let muzzlesCount = 0;
    this.muzzleFlashPool.forEachActive((m) => {
      m.lifeSec -= dt;
      if (m.lifeSec <= 0) {
        this.muzzleFlashPool.release(m);
        return;
      }
      muzzlesCount += 1;
    });
    this.activeMuzzlesCount = muzzlesCount;

    let sparksCount = 0;
    this.sparkPool.forEachActive((s) => {
      s.lifeSec -= dt;
      if (s.lifeSec <= 0) {
        this.sparkPool.release(s);
        return;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-5 * dt);
      s.vy *= Math.exp(-5 * dt);
      sparksCount += 1;
    });
    this.activeSparksCount = sparksCount;

    this.heatWavePool.forEachActive((hw) => {
      hw.lifeSec -= dt;
      if (hw.lifeSec <= 0) {
        this.heatWavePool.release(hw);
      }
    });
  }

  private pushSortItem(
    kind: SortableEntityKind,
    sortY: number,
    obstacle: ArenaObstacle | null,
    unit: SupportUnitState | null
  ): void {
    const idx = this.ySortQueue.length;
    let item = this.ySortPool[idx];
    if (!item) {
      item = { kind, sortY, obstacle, unit };
      this.ySortPool[idx] = item;
    } else {
      item.kind = kind;
      item.sortY = sortY;
      item.obstacle = obstacle;
      item.unit = unit;
    }
    this.ySortQueue.push(item);
  }

  private resolveWagonAimRad(frame: ArenaRenderFrame, team: TeamAffiliation): number {
    const wagon = team === 'PLAYER' ? frame.playerWagon : frame.enemyWagon;
    const foeWagon = team === 'PLAYER' ? frame.enemyWagon : frame.playerWagon;

    if (team === 'PLAYER' && frame.manualLockTargetId) {
      if (frame.manualLockTargetId === ENEMY_WAGON_TARGET_ID && foeWagon.hp > 0) {
        return Math.atan2(foeWagon.y - wagon.y, foeWagon.x - wagon.x);
      }
      for (let i = 0; i < frame.units.length; i++) {
        const u = frame.units[i];
        if (u.id === frame.manualLockTargetId && u.alive) {
          return Math.atan2(u.y - wagon.y, u.x - wagon.x);
        }
      }
    }

    let bestDistSq = Infinity;
    let bestRad = wagon.headingRad;

    if (foeWagon.hp > 0) {
      const dx = foeWagon.x - wagon.x;
      const dy = foeWagon.y - wagon.y;
      bestDistSq = dx * dx + dy * dy;
      bestRad = Math.atan2(dy, dx);
    }

    for (let i = 0; i < frame.units.length; i++) {
      const u = frame.units[i];
      if (!u.alive || u.team === team) continue;
      const dx = u.x - wagon.x;
      const dy = u.y - wagon.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestRad = Math.atan2(dy, dx);
      }
    }

    return bestRad;
  }

  public render(frame: ArenaRenderFrame): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (typeof navigator !== 'undefined' && navigator.webdriver) {
      ctx.imageSmoothingQuality = 'low';
    }

    const isBoss = Boolean(
      frame.isBossStage || (frame.stage !== undefined && (frame.stage === 6 || frame.stage === 10))
    );

    // 1. World Backdrop
    ctx.fillStyle = frame.mapSpec.palette.borderTint;
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    ctx.save();
    if (
      Math.abs(this.zoomPunchScale - 1.0) > 0.0005 ||
      Math.abs(this.shakeOffsetX) > 0.05 ||
      Math.abs(this.shakeOffsetY) > 0.05
    ) {
      ctx.translate(this.logicalW * 0.5 + this.shakeOffsetX, this.logicalH * 0.5 + this.shakeOffsetY);
      ctx.scale(this.zoomPunchScale, this.zoomPunchScale);
      ctx.translate(-this.logicalW * 0.5, -this.logicalH * 0.5);
    }
    ctx.translate(-Math.round(frame.camX), -Math.round(frame.camY));

    const playerTurretEl: ElementType = TURRET_ELEMENT_MAP[frame.playerWagon.equippedTurret];

    // 2. Ground Plane, Wheel Skid Tracks & Terrain Overlays
    this.drawArenaGround(ctx, frame.mapSpec);
    this.drawDriftingCloudShadows(ctx, frame.elapsedSec);
    this.drawWheelTracks(ctx);
    this.drawTerrainZones(ctx, frame.mapSpec, frame.elapsedSec);
    this.drawCentralObjective(ctx, frame.mapSpec, frame.objective, frame.elapsedSec);
    if (frame.stanceRingRemainSec && frame.stanceRingRemainSec > 0 && frame.tacticalStance) {
      this.drawTacticalStanceRing(
        ctx,
        frame.playerWagon,
        frame.enemyWagon,
        frame.tacticalStance,
        frame.stanceRingRemainSec
      );
    }
    this.drawAoeEffects(ctx, frame.combat, frame.elapsedSec);
    this.drawBossDropPart(ctx, frame.combat, frame.elapsedSec);
    this.drawDustParticles(ctx);

    // Draw dead respawn countdown rings on ground plane
    for (let i = 0; i < frame.units.length; i++) {
      if (!frame.units[i].alive) {
        this.drawRespawnGhost(ctx, frame.units[i]);
      }
    }

    // Full-Team 5-Member Solar Survival Aura under Player Wagon
    const synMods = frame.synergy?.getModifiers();
    if (synMods?.fullSynergyActive) {
      this.drawFullSynergySolarAura(
        ctx,
        frame.playerWagon.x,
        frame.playerWagon.y,
        frame.elapsedSec
      );
    }

    // Tier-3 Formation Combo ([태양 오행진]) Mobile Magic Circle centered on Player Wagon
    if (synMods && synMods.comboActiveRemainSec > 0) {
      const domainX = synMods.comboCenterX || frame.playerWagon.x;
      const domainY = synMods.comboCenterY || frame.playerWagon.y;
      const domainR = synMods.comboRadiusPx || 185;
      this.drawFormationComboDomain(
        ctx,
        domainX,
        domainY,
        domainR,
        frame.elapsedSec,
        synMods.comboActiveRemainSec
      );
    }

    // Enemy Wagon Core <-> Core Support Link Tether
    if (synMods?.enemyLinkActive && synMods.enemyCoreSupportUnitId) {
      this.drawEnemyCoreLinkTether(
        ctx,
        frame.enemyWagon,
        frame.units,
        synMods.enemyCoreSupportUnitId,
        frame.elapsedSec
      );
    }

    // 3. Y-Sorted Obstacles, Support Units, Player Wagon & Enemy Wagon (zero-GC preallocated queue)
    const playerAimRad = this.resolveWagonAimRad(frame, 'PLAYER');
    const enemyAimRad = this.resolveWagonAimRad(frame, 'ENEMY');

    this.ySortQueue.length = 0;
    const obstacles = frame.mapSpec.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      this.pushSortItem('OBSTACLE', obs.y + obs.height, obs, null);
    }
    for (let i = 0; i < frame.units.length; i++) {
      const u = frame.units[i];
      if (u.alive) {
        this.pushSortItem('UNIT', u.y, null, u);
      }
    }
    this.pushSortItem('ENEMY_WAGON', frame.enemyWagon.y, null, null);
    this.pushSortItem('PLAYER_WAGON', frame.playerWagon.y, null, null);

    this.ySortQueue.sort((a, b) => a.sortY - b.sortY);

    for (let i = 0; i < this.ySortQueue.length; i++) {
      const item = this.ySortQueue[i];
      if (item.kind === 'OBSTACLE' && item.obstacle) {
        this.drawSingleObstacle(ctx, item.obstacle, frame.mapSpec, frame.elapsedSec);
      } else if (item.kind === 'UNIT' && item.unit) {
        const soloActive =
          item.unit.team === 'PLAYER' && Boolean(synMods?.soloResonanceActive[item.unit.charId]);
        this.drawSupportUnit(ctx, item.unit, playerTurretEl, soloActive, frame.elapsedSec);
      } else if (item.kind === 'ENEMY_WAGON') {
        this.drawWagonEntity(
          ctx,
          frame.enemyWagon.x,
          frame.enemyWagon.y,
          frame.enemyWagon.headingRad,
          enemyAimRad,
          'ENEMY',
          frame.enemyWagon.equippedTurret,
          frame.enemyWagon.hp,
          frame.enemyWagon.maxHp,
          frame.enemyWagon.dashRemainSec > 0,
          frame.enemyWagon.ultActiveSec > 0,
          frame.enemyWagon.hitFlashSec > 0.04,
          isBoss,
          frame.elapsedSec,
          playerTurretEl,
          frame.enemyWagon.turningTiltRad,
          frame.enemyWagon.turnBounceSec,
          synMods?.enemyCoreElement,
          synMods?.enemyLinkActive ?? false,
          synMods?.enemyLinkBroken ?? false,
          synMods
        );
      } else if (item.kind === 'PLAYER_WAGON') {
        this.drawWagonEntity(
          ctx,
          frame.playerWagon.x,
          frame.playerWagon.y,
          frame.playerWagon.headingRad,
          playerAimRad,
          'PLAYER',
          frame.playerWagon.equippedTurret,
          frame.playerWagon.hp,
          frame.playerWagon.maxHp,
          frame.playerWagon.dashRemainSec > 0,
          frame.playerWagon.ultActiveSec > 0,
          frame.playerWagon.hitFlashSec > 0.04,
          false,
          frame.elapsedSec,
          playerTurretEl,
          frame.playerWagon.turningTiltRad,
          frame.playerWagon.turnBounceSec
        );
        this.drawPlayerWagonOverlays(ctx, frame);
      }
    }

    // 4. Foreground Combat Overlays & Additive VFX
    this.drawManualLockReticle(ctx, frame);
    this.drawCaptainUltVfx(ctx, frame);
    this.drawLinkBreakVfx(ctx, frame);
    if (frame.synergy) {
      this.drawSynergyBeams(ctx, frame.synergy);
    }
    this.drawProjectiles(ctx, frame.combat);
    this.drawAdditiveCombatVfx(ctx);
    this.drawCombatDiegeticVfx(ctx, frame.combat);
    this.drawSandWindParticles(ctx, frame.camX, frame.camY);
    this.drawFloatingTexts(ctx, frame.combat);

    ctx.restore();

    // 5. Atmospheric Screen Grading (Top-left Sunlight + Subtle Corner Vignette)
    this.drawAtmosphereOverlay(ctx, frame.mapSpec);

    // 6. Screen-Space HUD / Minimap Overlays
    this.drawOhengBurstVfx(ctx, frame, synMods);
    if (frame.suddenDeathActive) {
      const pulse = 0.12 + 0.08 * Math.sin(frame.elapsedSec * 5);
      ctx.strokeStyle = `rgba(220, 38, 38, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, this.logicalW - 10, this.logicalH - 10);
    }

    this.drawOffscreenEnemyIndicator(ctx, frame);
    if (frame.showMinimap) {
      this.drawMinimap(ctx, frame);
    }
  }

  private renderTiledTileLayer(
    targetCtx: CanvasRenderingContext2D,
    layer: TiledTileLayer,
    tiledMap: TiledMapData,
    tilesetImg: HTMLImageElement
  ): void {
    const tileset = tiledMap.tilesets[0];
    const firstgid = tileset?.firstgid ?? 1;
    const tw = tileset?.tilewidth ?? tiledMap.tilewidth;
    const th = tileset?.tileheight ?? tiledMap.tileheight;
    const cols = tileset?.columns && tileset.columns > 0
      ? tileset.columns
      : Math.max(1, Math.floor(tilesetImg.naturalWidth / tw));
    const margin = tileset?.margin ?? 0;
    const spacing = tileset?.spacing ?? 0;

    targetCtx.save();
    targetCtx.globalAlpha = layer.opacity;
    const mapW = layer.width;
    const data = layer.data;
    for (let i = 0; i < data.length; i++) {
      const rawGid = data[i] & TILED_FLIP_MASK;
      if (rawGid < firstgid) continue;
      const localId = rawGid - firstgid;
      const sx = margin + (localId % cols) * (tw + spacing);
      const sy = margin + Math.floor(localId / cols) * (th + spacing);
      const dx = (i % mapW) * tiledMap.tilewidth;
      const dy = Math.floor(i / mapW) * tiledMap.tileheight;
      targetCtx.drawImage(tilesetImg, sx, sy, tw, th, dx, dy, tiledMap.tilewidth, tiledMap.tileheight);
    }
    targetCtx.restore();
  }

  private drawTiledLayersToContext(
    targetCtx: CanvasRenderingContext2D,
    tiledMap: TiledMapData,
    tilesetImg: HTMLImageElement
  ): void {
    targetCtx.fillStyle = tiledMap.backgroundcolor ?? '#78502a';
    targetCtx.fillRect(0, 0, ARENA_WORLD_WIDTH, ARENA_WORLD_HEIGHT);

    for (let i = 0; i < tiledMap.layers.length; i++) {
      const layer = tiledMap.layers[i];
      if (!layer.visible || layer.type !== 'tilelayer') continue;
      if (layer.name === 'ground' || layer.name === 'props_decor') {
        this.renderTiledTileLayer(targetCtx, layer, tiledMap, tilesetImg);
      }
    }
  }

  private getOrBuildTiledGroundCanvas(
    mapSpec: ArenaMapSpec,
    tiledMap: TiledMapData,
    tilesetImg: HTMLImageElement
  ): HTMLCanvasElement | null {
    const cached = this.tiledGroundCache.get(mapSpec.id);
    if (cached) return cached;
    if (typeof document === 'undefined') return null;

    const offscreen = document.createElement('canvas');
    offscreen.width = ARENA_WORLD_WIDTH;
    offscreen.height = ARENA_WORLD_HEIGHT;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return null;

    this.drawTiledLayersToContext(offCtx, tiledMap, tilesetImg);
    this.tiledGroundCache.set(mapSpec.id, offscreen);
    return offscreen;
  }

  private drawArenaGround(ctx: CanvasRenderingContext2D, mapSpec: ArenaMapSpec): void {
    const tiledMap = this.assets.getTiledMap(mapSpec.id);
    const tilesetImg = this.assets.getTiledTilesetImage();

    if (tiledMap && tilesetImg) {
      const cachedCanvas = this.getOrBuildTiledGroundCanvas(mapSpec, tiledMap, tilesetImg);
      if (cachedCanvas) {
        ctx.drawImage(cachedCanvas, 0, 0);
      } else {
        this.drawTiledLayersToContext(ctx, tiledMap, tilesetImg);
      }

      // Warm golden-hour sunlight wash so high-res silhouettes pop cheerfully
      ctx.fillStyle =
        mapSpec.id === 'ARENA_TEMPLE'
          ? 'rgba(217, 165, 86, 0.12)'
          : mapSpec.id === 'ARENA_CANYON'
            ? 'rgba(214, 114, 48, 0.10)'
            : 'rgba(254, 232, 168, 0.11)';
      ctx.fillRect(0, 0, ARENA_WORLD_WIDTH, ARENA_WORLD_HEIGHT);

      // Center symmetry line X=640
      ctx.save();
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ARENA_WORLD_WIDTH * 0.5, 16);
      ctx.lineTo(ARENA_WORLD_WIDTH * 0.5, ARENA_WORLD_HEIGHT - 16);
      ctx.stroke();
      ctx.restore();

      // Arena Boundary Wall
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, ARENA_WORLD_WIDTH - 4, ARENA_WORLD_HEIGHT - 4);
      return;
    }

    const grad = ctx.createLinearGradient(0, 0, ARENA_WORLD_WIDTH, 0);
    grad.addColorStop(0, mapSpec.palette.groundAccent);
    grad.addColorStop(0.5, mapSpec.palette.groundBase);
    grad.addColorStop(1, mapSpec.palette.groundAccent);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_WORLD_WIDTH, ARENA_WORLD_HEIGHT);

    const biomeKey: AssetKey =
      mapSpec.id === 'ARENA_TEMPLE'
        ? 'BIOME_ZONE4'
        : mapSpec.id === 'ARENA_CANYON'
          ? 'BIOME_ZONE2'
          : 'BIOME_ZONE1';
    const biomeImg = this.assets.getImage(biomeKey);
    if (biomeImg) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.drawImage(biomeImg, 0, 0, ARENA_WORLD_WIDTH, ARENA_WORLD_HEIGHT);
      ctx.restore();
    }

    // Subtle tactical grid (80px spacing) for clear motion perception
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 80; gx < ARENA_WORLD_WIDTH; gx += 80) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, ARENA_WORLD_HEIGHT);
    }
    for (let gy = 80; gy < ARENA_WORLD_HEIGHT; gy += 80) {
      ctx.moveTo(0, gy);
      ctx.lineTo(ARENA_WORLD_WIDTH, gy);
    }
    ctx.stroke();

    // Center symmetry line X=640
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ARENA_WORLD_WIDTH * 0.5, 16);
    ctx.lineTo(ARENA_WORLD_WIDTH * 0.5, ARENA_WORLD_HEIGHT - 16);
    ctx.stroke();
    ctx.restore();

    // Arena Boundary Wall
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, ARENA_WORLD_WIDTH - 4, ARENA_WORLD_HEIGHT - 4);
  }

  private drawTerrainZones(
    ctx: CanvasRenderingContext2D,
    mapSpec: ArenaMapSpec,
    elapsedSec: number
  ): void {
    for (const z of mapSpec.terrainZones) {
      ctx.save();
      if (z.kind === 'WATER_STREAM') {
        const wGrad = ctx.createLinearGradient(z.x, z.y, z.x + z.width, z.y + z.height);
        wGrad.addColorStop(0, 'rgba(14, 165, 233, 0.22)');
        wGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.34)');
        wGrad.addColorStop(1, 'rgba(2, 132, 199, 0.22)');
        ctx.fillStyle = wGrad;
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.38)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(z.x, z.y, z.width, z.height, 14);
        } else {
          ctx.rect(z.x, z.y, z.width, z.height);
        }
        ctx.fill();
        ctx.stroke();

        // Flowing water highlight bands & specular shimmer flecks
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const phase = (elapsedSec * 44) % 36;
        for (let wy = z.y + 16 + phase; wy < z.y + z.height - 10; wy += 36) {
          ctx.moveTo(z.x + 12, wy);
          ctx.quadraticCurveTo(z.x + z.width * 0.5, wy - 4, z.x + z.width - 12, wy);
        }
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        for (let s = 0; s < 5; s++) {
          const sx = z.x + 14 + ((s * 37 + elapsedSec * 12) % Math.max(20, z.width - 28));
          const sy = z.y + 12 + ((s * 53 + elapsedSec * 42) % Math.max(20, z.height - 24));
          const twinkle = 0.5 + 0.5 * Math.sin(elapsedSec * 6 + s * 1.4);
          ctx.globalAlpha = twinkle * 0.65;
          ctx.fillRect(Math.round(sx), Math.round(sy), 4, 2);
        }
      } else if (z.kind === 'QUICKSAND') {
        const cx = z.x + z.width * 0.5;
        const cy = z.y + z.height * 0.5;
        const maxR = Math.min(z.width, z.height) * 0.48;

        // 4-step sunken radial depression pit (zero text label)
        const sinkGrad = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR);
        sinkGrad.addColorStop(0, 'rgba(42, 20, 6, 0.86)');
        sinkGrad.addColorStop(0.35, 'rgba(92, 49, 16, 0.72)');
        sinkGrad.addColorStop(0.75, 'rgba(146, 86, 30, 0.45)');
        sinkGrad.addColorStop(1, 'rgba(180, 118, 48, 0.14)');
        ctx.fillStyle = sinkGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, z.width * 0.49, z.height * 0.49, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Swirling sinking ripples + inward dust specks
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(elapsedSec * 1.65);
        for (let step = 0; step < 4; step++) {
          const r = maxR * (0.24 + step * 0.2);
          ctx.strokeStyle =
            step === 0 ? 'rgba(251, 191, 36, 0.52)' : 'rgba(217, 119, 6, 0.40)';
          ctx.lineWidth = step === 0 ? 2.2 : 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 1.28);
          ctx.stroke();
          ctx.rotate(Math.PI * 0.58);
        }
        ctx.restore();

        // Inward pulling sand particles
        ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
        for (let i = 0; i < 6; i++) {
          const pullPhase = (elapsedSec * 0.75 + i / 6) % 1;
          const r = maxR * (1 - pullPhase * 0.85);
          const ang = i * 1.05 + pullPhase * 3.8;
          ctx.globalAlpha = (1 - pullPhase) * 0.7;
          ctx.fillRect(Math.round(cx + Math.cos(ang) * r), Math.round(cy + Math.sin(ang) * r), 3, 3);
        }
      }
      ctx.restore();
    }
  }

  private drawCentralObjective(
    ctx: CanvasRenderingContext2D,
    mapSpec: ArenaMapSpec,
    objective: Readonly<ObjectiveRuntimeState>,
    elapsedSec: number
  ): void {
    const obj = mapSpec.centralObjective;
    ctx.save();
    ctx.translate(obj.x, obj.y);

    const pulse = 1 + 0.04 * Math.sin(elapsedSec * 3.5);
    const fillByKind =
      obj.kind === 'MIRAGE_SPRING'
        ? 'rgba(34, 211, 238, 0.22)'
        : obj.kind === 'SOLAR_CORE'
          ? 'rgba(249, 115, 22, 0.24)'
          : 'rgba(168, 85, 247, 0.24)';
    const strokeByKind =
      objective.owner === 'PLAYER'
        ? '#2563EB'
        : objective.owner === 'ENEMY'
          ? '#DC2626'
          : objective.whirlwindActive
            ? '#f43f5e'
            : '#facc15';

    ctx.fillStyle = fillByKind;
    ctx.beginPath();
    ctx.arc(0, 0, obj.radius * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeByKind;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, obj.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Progress ring
    const ratio = obj.intervalSec > 0 ? Math.min(1, objective.cycleTimerSec / obj.intervalSec) : 0;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, obj.radius - 7, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
    ctx.stroke();

    if (objective.whirlwindActive) {
      ctx.rotate(elapsedSec * 4.5);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.75)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(14, 0, obj.radius * 0.65, 0, Math.PI);
        ctx.stroke();
      }
      ctx.rotate(-elapsedSec * 4.5);
    }

    ctx.restore();
  }

  private drawSingleObstacle(
    ctx: CanvasRenderingContext2D,
    obs: ArenaObstacle,
    mapSpec: ArenaMapSpec,
    elapsedSec = 0
  ): void {
    const rx = Math.round(obs.x);
    const ry = Math.round(obs.y);
    const rw = Math.round(obs.width);
    const rh = Math.round(obs.height);
    const cx = rx + rw * 0.5;
    const baseY = ry + rh;

    ctx.save();
    // Directional top-left sun cast shadow + tight contact shadow beneath base
    const castRy = Math.min(rh * 0.24, rw * 0.34);
    const contactRy = Math.min(rh * 0.18, rw * 0.26);
    ctx.fillStyle = 'rgba(18, 10, 4, 0.32)';
    ctx.beginPath();
    ctx.ellipse(cx + 8, baseY - 2, rw * 0.54, castRy, 0.16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(10, 6, 3, 0.46)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY - 3, rw * 0.44, contactRy, 0, 0, Math.PI * 2);
    ctx.fill();

    const propImg = this.assets.getPropImage(obs.kind);
    if (propImg) {
      if (obs.kind === 'PALM_CLUSTER') {
        const drawW = Math.round(rw * 1.22);
        const drawH = Math.round(rh * 1.28);
        const sway = Math.sin(elapsedSec * 1.9 + obs.x * 0.04) * 0.035;
        ctx.save();
        ctx.translate(Math.round(cx), Math.round(baseY + 2));
        ctx.rotate(sway);
        ctx.drawImage(propImg, Math.round(-drawW * 0.5), -drawH, drawW, drawH);
        ctx.restore();
      } else if (rh > rw * 1.35) {
        const segW = Math.round(rw * 1.22);
        const segH = Math.round(rw * 1.24);
        const steps = Math.max(2, Math.ceil((rh - rw * 0.4) / (rw * 0.62)) + 1);
        const topY = ry - 6;
        const bottomY = baseY + 2 - segH;
        for (let s = 0; s < steps; s++) {
          const t = steps > 1 ? s / (steps - 1) : 0;
          const sy = Math.round(topY + (bottomY - topY) * t);
          const jx = s % 2 === 0 ? -2 : 2;
          ctx.drawImage(propImg, Math.round(cx - segW * 0.5 + jx), sy, segW, segH);
        }
      } else {
        const drawW = Math.round(rw * 1.22);
        const drawH = Math.round(rh * 1.28);
        ctx.drawImage(
          propImg,
          Math.round(cx - drawW * 0.5),
          Math.round(baseY + 2 - drawH),
          drawW,
          drawH
        );
      }
      ctx.restore();
      return;
    }

    // Crisp 2.5D procedural fallback when PNG props aren't loaded (e.g. unit tests)
    if (obs.kind === 'PALM_CLUSTER') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(Math.round(cx - 5), Math.round(ry + rh * 0.36), 10, Math.round(rh * 0.6));
      const rad = Math.min(rw, rh) * 0.44;
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(cx, ry + rh * 0.34, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6 + Math.sin(elapsedSec * 1.8) * 0.04;
        ctx.beginPath();
        ctx.moveTo(cx, ry + rh * 0.34);
        ctx.lineTo(cx + Math.cos(a) * rad * 0.95, ry + rh * 0.34 + Math.sin(a) * rad * 0.95);
        ctx.stroke();
      }
    } else if (obs.kind === 'TEMPLE_PILLAR') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(rx + 4, ry + 8, rw - 8, rh - 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(rx + 6, ry, rw - 12, Math.max(10, rh * 0.36));
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx + 6, ry + 2, rw - 12, rh - 6);
    } else {
      ctx.fillStyle = mapSpec.palette.obstacleStroke;
      ctx.beginPath();
      ctx.moveTo(rx + 4, baseY);
      ctx.lineTo(rx, ry + rh * 0.42);
      ctx.lineTo(rx + rw * 0.28, ry);
      ctx.lineTo(rx + rw * 0.78, ry + 4);
      ctx.lineTo(rx + rw, ry + rh * 0.5);
      ctx.lineTo(rx + rw - 4, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = mapSpec.palette.obstacleFill;
      ctx.beginPath();
      ctx.moveTo(rx + 6, ry + rh * 0.56);
      ctx.lineTo(rx + rw * 0.28, ry + 2);
      ctx.lineTo(rx + rw * 0.76, ry + 6);
      ctx.lineTo(rx + rw - 6, ry + rh * 0.52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDustParticles(ctx: CanvasRenderingContext2D): void {
    this.dustPool.forEachActive((p) => {
      const alpha = Math.max(0, p.lifeSec / p.maxLifeSec);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawWheelTracks(ctx: CanvasRenderingContext2D): void {
    this.wheelTrackPool.forEachActive((t) => {
      const ratio = t.maxLifeSec > 0 ? Math.max(0, t.lifeSec / t.maxLifeSec) : 0;
      ctx.save();
      ctx.translate(Math.round(t.x), Math.round(t.y));
      ctx.rotate(t.headingRad);
      ctx.globalAlpha = ratio * 0.32;
      ctx.fillStyle = '#452714';
      const halfSpan = t.width * 0.45;
      ctx.fillRect(-5, -halfSpan - 1.5, 10, 3);
      ctx.fillRect(-5, halfSpan - 1.5, 10, 3);
      ctx.restore();
    });
  }

  private drawSandWindParticles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < this.sandWindParticles.length; i++) {
      const w = this.sandWindParticles[i];
      if (
        w.x < camX - 60 ||
        w.x > camX + this.logicalW + 60 ||
        w.y < camY - 30 ||
        w.y > camY + this.logicalH + 30
      ) {
        continue;
      }
      ctx.globalAlpha = w.alpha;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x + w.length, w.y - w.length * 0.14);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShadowEllipse(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number
  ): void {
    ctx.save();
    // Soft sun cast shadow toward bottom-right
    ctx.fillStyle = 'rgba(18, 10, 4, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 3, rx * 1.1, ry * 0.92, 0.12, 0, Math.PI * 2);
    ctx.fill();
    // Tight contact shadow directly under base
    ctx.fillStyle = 'rgba(10, 6, 3, 0.44)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWhiteSilhouette(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    flipX = false
  ): void {
    if (!this.flashCanvas || !this.flashCtx || dw <= 0 || dh <= 0) return;
    const fc = this.flashCanvas;
    const fctx = this.flashCtx;
    const w = Math.min(128, Math.max(1, dw));
    const h = Math.min(128, Math.max(1, dh));
    fctx.clearRect(0, 0, fc.width, fc.height);
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    if (typeof navigator !== 'undefined' && navigator.webdriver) {
      fctx.imageSmoothingQuality = 'low';
    }
    fctx.save();
    fctx.globalCompositeOperation = 'source-over';
    if (flipX) {
      fctx.translate(w, 0);
      fctx.scale(-1, 1);
    }
    fctx.drawImage(img, 0, 0, w, h);
    fctx.globalCompositeOperation = 'source-in';
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, w, h);
    fctx.restore();

    ctx.drawImage(fc, 0, 0, w, h, dx, dy, dw, dh);
  }

  private drawAtmosphereOverlay(ctx: CanvasRenderingContext2D, mapSpec: ArenaMapSpec): void {
    if (typeof document === 'undefined') return;
    const key = `${mapSpec.id}_${this.logicalW}_${this.logicalH}`;
    let atmo = this.atmosphereCache.get(key);
    if (!atmo) {
      atmo = document.createElement('canvas');
      atmo.width = this.logicalW;
      atmo.height = this.logicalH;
      const actx = atmo.getContext('2d');
      if (actx) {
        // Warm top-left directional sunlight bloom
        const sun = actx.createRadialGradient(
          this.logicalW * 0.14,
          this.logicalH * 0.12,
          20,
          this.logicalW * 0.2,
          this.logicalH * 0.2,
          Math.max(this.logicalW, this.logicalH) * 0.85
        );
        if (mapSpec.id === 'ARENA_TEMPLE') {
          sun.addColorStop(0, 'rgba(254, 230, 138, 0.14)');
          sun.addColorStop(0.55, 'rgba(245, 158, 11, 0.04)');
          sun.addColorStop(1, 'rgba(69, 42, 18, 0.12)');
        } else if (mapSpec.id === 'ARENA_CANYON') {
          sun.addColorStop(0, 'rgba(254, 224, 178, 0.16)');
          sun.addColorStop(0.55, 'rgba(249, 115, 22, 0.05)');
          sun.addColorStop(1, 'rgba(68, 28, 12, 0.14)');
        } else {
          sun.addColorStop(0, 'rgba(255, 247, 212, 0.18)');
          sun.addColorStop(0.52, 'rgba(251, 191, 36, 0.04)');
          sun.addColorStop(1, 'rgba(54, 34, 16, 0.10)');
        }
        actx.fillStyle = sun;
        actx.fillRect(0, 0, this.logicalW, this.logicalH);

        // Subtle warm edge framing so battle center stays vibrant and clear
        const vig = actx.createRadialGradient(
          this.logicalW * 0.5,
          this.logicalH * 0.5,
          Math.min(this.logicalW, this.logicalH) * 0.4,
          this.logicalW * 0.5,
          this.logicalH * 0.5,
          Math.max(this.logicalW, this.logicalH) * 0.8
        );
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, 'rgba(56, 32, 12, 0.14)');
        actx.fillStyle = vig;
        actx.fillRect(0, 0, this.logicalW, this.logicalH);
      }
      this.atmosphereCache.set(key, atmo);
    }
    ctx.drawImage(atmo, 0, 0);
  }

  private drawDriftingCloudShadows(ctx: CanvasRenderingContext2D, elapsedSec: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(72, 42, 16, 0.065)';
    for (let i = 0; i < 3; i++) {
      const span = ARENA_WORLD_WIDTH + 520;
      const cx = ((elapsedSec * (11 + i * 3.5) + i * 480) % span) - 260;
      const cy = 170 + i * 185 + Math.sin(elapsedSec * 0.25 + i * 1.9) * 28;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 175 + i * 25, 62 + i * 10, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWagonEntity(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    headingRad: number,
    aimRad: number,
    team: TeamAffiliation,
    equippedTurret: WagonTurretType,
    hp: number,
    maxHp: number,
    dashActive: boolean,
    ultActive: boolean,
    hitFlash: boolean,
    isBoss = false,
    elapsedSec = 0,
    playerTurretEl: ElementType = 'STEEL',
    turningTiltRad = 0,
    turnBounceSec = 0,
    enemyCoreEl?: ElementType,
    enemyLinkActive = false,
    enemyLinkBroken = false,
    enemyMods?: Readonly<SynergyModifiers>
  ): void {
    const turretId = turretTypeToId(equippedTurret);
    const scale = this.entityScale;
    const bossScale = isBoss ? 1.2 : 1.0;
    const rx = Math.round(x);
    const ry = Math.round(y);
    const bodySize = Math.round(40 * bossScale * scale);
    const turretSize = Math.round(22 * bossScale * scale);
    const footRadius = Math.round((isBoss ? 21 : 17) * scale);
    const recoil = team === 'PLAYER' ? this.playerTurretRecoil : this.enemyTurretRecoil;

    // 0. Ground contact shadow + top-left cast shadow
    this.drawShadowEllipse(ctx, rx, ry + Math.round(12 * scale), Math.round(20 * bossScale * scale), Math.round(8 * bossScale * scale));

    // 1. Foot team ring + double Gold Captain ring (r=17) + direction arrow
    drawFootRing(ctx, rx, ry, footRadius, team, true, headingRad);

    // Lv.5 Frontal 120° Steel Ram visual shield arc
    if (team === 'ENEMY' && enemyMods?.enemyScenarioLevel === 5) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(headingRad);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(26 * scale), -Math.PI / 3, Math.PI / 3);
      ctx.stroke();
      ctx.restore();
    }

    // Lv.10 Phase 2 Awakening Aura
    if (team === 'ENEMY' && enemyMods?.enemyPhase === 2) {
      ctx.save();
      const p2Pulse = Math.round((31 + Math.sin(elapsedSec * 7) * 3) * scale);
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.arc(rx, ry, p2Pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Captain Ultimate or Boss aura ring
    if (isBoss) {
      ctx.save();
      const bossPulse = Math.round((27 + Math.sin(elapsedSec * 5) * 3) * scale);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.88)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.arc(rx, ry, bossPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (ultActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.round(25 * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Unified 40x40 (48x48 boss) Wagon Sprite + Independent Rotating 22x22 Turret
    const bossAsset = isBoss ? this.assets.getImage('BOSS_SANDWORM') : null;
    const facingDir = radToFacingDir4(headingRad);
    const dirBodyAsset = !bossAsset
      ? this.assets.getDirectionalImage(team === 'PLAYER' ? 'sandwalker' : 'enemy_carriage', facingDir)
      : null;

    const hpBarOffsetY = Math.round((isBoss ? 40 : 34) * scale);
    const bouncePhase = turnBounceSec > 0 ? Math.sin((turnBounceSec / 0.12) * Math.PI) : 0;

    if (bossAsset) {
      ctx.save();
      ctx.translate(rx, ry);
      if (dashActive) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 12;
      } else {
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 10;
      }
      ctx.scale(-1, 1);
      const drawW = bodySize;
      const drawH = Math.round(bodySize * 0.96);
      const dx = Math.round(-drawW * 0.5);
      const dy = Math.round(-drawH * 0.68);
      if (hitFlash) {
        this.drawWhiteSilhouette(ctx, bossAsset, dx, dy, drawW, drawH);
      } else {
        ctx.drawImage(bossAsset, dx, dy, drawW, drawH);
      }
      ctx.restore();
    } else if (dirBodyAsset) {
      ctx.save();
      ctx.translate(rx, ry);
      if (dashActive) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 12;
      }

      const scaleX = 1 + 0.05 * bouncePhase;
      const scaleY = 1 - 0.05 * bouncePhase;
      const pivotY = Math.round(14 * scale);

      ctx.save();
      ctx.translate(0, pivotY);
      ctx.rotate(turningTiltRad * 0.5);
      ctx.scale(scaleX, scaleY);
      const bx0 = Math.round(-bodySize * 0.5);
      const by0 = -bodySize;
      if (hitFlash) {
        this.drawWhiteSilhouette(ctx, dirBodyAsset, bx0, by0, bodySize, bodySize);
      } else {
        ctx.drawImage(dirBodyAsset, bx0, by0, bodySize, bodySize);
      }
      ctx.restore();

      const turretModule = this.assets.getTurretModuleImage(turretId);
      if (turretModule) {
        ctx.save();
        const recoilX = -Math.cos(aimRad) * recoil;
        const recoilY = -Math.sin(aimRad) * recoil;
        ctx.translate(
          Math.round(recoilX),
          Math.round(-8 * scale - bouncePhase * 2 + recoilY)
        );
        ctx.rotate(aimRad);
        if (hitFlash) {
          this.drawWhiteSilhouette(
            ctx,
            turretModule,
            Math.round(-turretSize * 0.3),
            Math.round(-turretSize * 0.5),
            turretSize,
            turretSize
          );
        } else {
          ctx.drawImage(
            turretModule,
            Math.round(-turretSize * 0.3),
            Math.round(-turretSize * 0.5),
            turretSize,
            turretSize
          );
        }
        ctx.restore();
      }
      ctx.restore();
    } else {
      const legacyBodyAsset = this.assets.getImage('SANDWALKER_BODY');
      const legacyTurretAsset = this.assets.getImage(TURRET_ASSET_BY_ID[turretId]);
      if (legacyBodyAsset) {
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(headingRad);
        if (dashActive) {
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 12;
        }
        if (team === 'ENEMY') {
          ctx.scale(1, -1);
        }
        const half = Math.round(bodySize * 0.5);
        if (hitFlash) {
          this.drawWhiteSilhouette(ctx, legacyBodyAsset, -half, -half, bodySize, bodySize);
        } else {
          ctx.drawImage(legacyBodyAsset, -half, -half, bodySize, bodySize);
        }
        if (legacyTurretAsset) {
          ctx.drawImage(
            legacyTurretAsset,
            Math.round(-turretSize * 0.3 - recoil),
            Math.round(-turretSize * 0.45),
            turretSize,
            Math.round(turretSize * 0.85)
          );
        }
        ctx.restore();
      } else {
        drawTopDownWagonFallback(ctx, rx, ry, headingRad, team, turretId, dashActive, hitFlash, scale * bossScale);
      }
    }

    // 4. Tiered High-Contrast World-Space HP Bar (42x5px @ y-34 for wagons)
    const barW = Math.round((isBoss ? 50 : 42) * scale);
    const barH = Math.round((isBoss ? 6 : 5) * scale);
    const bx = Math.round(rx - barW * 0.5);
    const by = ry - hpBarOffsetY;
    const hpRatio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(bx, by, barW, barH);
    const fillW = Math.round(barW * hpRatio);
    ctx.fillStyle = team === 'PLAYER' ? '#38bdf8' : isBoss ? '#f43f5e' : '#ef4444';
    ctx.fillRect(bx, by, fillW, barH);
    if (fillW > 2) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(bx, by, fillW, 1.5);
    }

    // 5. Concise Enemy Wagon Icon Badge (zero verbose text) or Player Element Pip
    if (team === 'ENEMY') {
      const coreList: readonly ElementType[] =
        enemyMods?.enemyCoreElements && enemyMods.enemyCoreElements.length > 0
          ? enemyMods.enemyCoreElements
          : [isBoss ? 'SUN' : enemyCoreEl ?? TURRET_ELEMENT_MAP[equippedTurret]];
      const mult = computeMultiCoreCounterMult(playerTurretEl, coreList);
      const arrow = mult > 1.05 ? '▲' : mult < 0.95 ? '▼' : '';
      const coreIcons = coreList.map((el) => ELEMENT_META[el].icon).join('');
      const lvStr = enemyMods?.enemyScenarioLevel ? `Lv.${enemyMods.enemyScenarioLevel}` : '';
      const statusIcon = enemyLinkActive ? '🛡' : enemyLinkBroken ? '💥' : '';
      const rotStr =
        enemyMods?.enemyCoreRotationRemainSec && enemyMods.enemyCoreRotationRemainSec > 0
          ? ` ${Math.ceil(enemyMods.enemyCoreRotationRemainSec)}s`
          : '';
      const badge = `${coreIcons} ${lvStr}${arrow}${statusIcon}${rotStr}`.trim();

      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.lineWidth = 3;
      ctx.strokeText(badge, rx, by - 4);
      ctx.fillStyle = mult > 1.05 ? '#86efac' : mult < 0.95 ? '#fca5a5' : isBoss ? '#fde047' : '#f8fafc';
      ctx.fillText(badge, rx, by - 4);

      if (enemyMods && enemyMods.enemyCoreExposedRemainSec > 0) {
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 12.5px sans-serif';
        ctx.strokeText(`💥${enemyMods.enemyCoreExposedRemainSec.toFixed(1)}s`, rx, by - 18);
        ctx.fillText(`💥${enemyMods.enemyCoreExposedRemainSec.toFixed(1)}s`, rx, by - 18);
      }
    } else {
      const pElMeta = ELEMENT_META[TURRET_ELEMENT_MAP[equippedTurret]];
      ctx.fillStyle = pElMeta.colorHex;
      ctx.beginPath();
      ctx.arc(bx - 5, by + barH * 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawOffscreenEnemyIndicator(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const ew = frame.enemyWagon;
    if (ew.hp <= 0) return;

    const sx = ew.x - frame.camX;
    const sy = ew.y - frame.camY;
    if (sx >= 0 && sx <= this.logicalW && sy >= 0 && sy <= this.logicalH) {
      return;
    }

    const cx = this.logicalW * 0.5;
    const cy = this.logicalH * 0.5;
    const angle = Math.atan2(sy - cy, sx - cx);

    const padX = 34;
    const minY = 74;
    const maxY = this.logicalH - 102;
    const minX = padX;
    const maxX = this.logicalW - padX;

    let ix = Math.max(minX, Math.min(maxX, sx));
    let iy = Math.max(minY, Math.min(maxY, sy));

    // Avoid overlapping the top-right minimap (width 128, height 72 at x = logicalW - 140, y = 62)
    const minimapLeft = this.logicalW - MINIMAP_WIDTH - 24;
    const minimapBottom = 62 + MINIMAP_HEIGHT + 16;
    if (ix >= minimapLeft && iy < minimapBottom) {
      iy = minimapBottom;
    }

    const pulse = 0.78 + 0.22 * Math.sin(frame.elapsedSec * 7);

    ctx.save();
    ctx.translate(ix, iy);

    ctx.save();
    ctx.rotate(angle);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    const tag = frame.isBossStage ? '보스' : '적 마차';
    const labelY = iy < 100 ? 22 : -15;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.lineWidth = 3.2;
    ctx.strokeText(tag, 0, labelY);
    ctx.fillStyle = '#fecaca';
    ctx.fillText(tag, 0, labelY);
    ctx.restore();
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const mmX = this.logicalW - MINIMAP_WIDTH - 12;
    const mmY = 62;
    const scaleX = MINIMAP_WIDTH / ARENA_WORLD_WIDTH;
    const scaleY = MINIMAP_HEIGHT / ARENA_WORLD_HEIGHT;

    ctx.save();
    ctx.translate(mmX, mmY);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

    // Obstacles on minimap
    ctx.fillStyle = 'rgba(180, 130, 90, 0.75)';
    for (const obs of frame.mapSpec.obstacles) {
      ctx.fillRect(
        obs.x * scaleX,
        obs.y * scaleY,
        Math.max(2, obs.width * scaleX),
        Math.max(2, obs.height * scaleY)
      );
    }

    // Central objective diamond
    const obj = frame.mapSpec.centralObjective;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(obj.x * scaleX, obj.y * scaleY, 3, 0, Math.PI * 2);
    ctx.fill();

    // Camera viewport rectangle
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      frame.camX * scaleX,
      frame.camY * scaleY,
      this.logicalW * scaleX,
      this.logicalH * scaleY
    );

    // Support units on minimap (small team dots)
    for (let i = 0; i < frame.units.length; i++) {
      const u = frame.units[i];
      if (!u.alive) continue;
      ctx.fillStyle = u.team === 'PLAYER' ? '#60a5fa' : '#f87171';
      ctx.beginPath();
      ctx.arc(u.x * scaleX, u.y * scaleY, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy Wagon dot (Red)
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(frame.enemyWagon.x * scaleX, frame.enemyWagon.y * scaleY, 4, 0, Math.PI * 2);
    ctx.fill();

    // Player Wagon dot (Blue with gold rim)
    ctx.fillStyle = '#3b82f6';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(frame.playerWagon.x * scaleX, frame.playerWagon.y * scaleY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawAoeEffects(
    ctx: CanvasRenderingContext2D,
    combat: ArenaCombatSystem,
    elapsedSec: number
  ): void {
    combat.aoePool.forEachActive((aoe) => {
      const ratio = aoe.maxDurationSec > 0 ? Math.max(0, aoe.remainSec / aoe.maxDurationSec) : 0;
      ctx.save();
      ctx.translate(aoe.x, aoe.y);

      if (aoe.kind === 'SOLAR_BEAM_LINE' || aoe.kind === 'SEISMIC_LINE') {
        const lx = aoe.endX - aoe.x;
        const ly = aoe.endY - aoe.y;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.72 * Math.min(1, ratio + 0.2);
        ctx.strokeStyle = aoe.colorHex;
        ctx.lineWidth = Math.max(8, aoe.radius * (0.65 + 0.35 * ratio));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(lx, ly);
        ctx.stroke();

        ctx.globalAlpha = 0.95 * ratio;
        ctx.strokeStyle = aoe.kind === 'SOLAR_BEAM_LINE' ? '#fef08a' : '#fed7aa';
        ctx.lineWidth = Math.max(4, aoe.radius * 0.36);
        if (aoe.kind === 'SEISMIC_LINE') {
          ctx.setLineDash([12, 7]);
        }
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        ctx.restore();
        return;
      }

      ctx.globalAlpha = aoe.kind === 'ZARA_SANDSTORM' ? 0.34 : 0.45 * ratio;
      ctx.fillStyle = aoe.colorHex;
      ctx.beginPath();
      ctx.arc(0, 0, aoe.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.85 * Math.min(1, ratio + 0.25);
      ctx.strokeStyle = aoe.colorHex;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, aoe.radius, 0, Math.PI * 2);
      ctx.stroke();

      if (aoe.kind === 'ZARA_SANDSTORM') {
        ctx.rotate(elapsedSec * 5.0);
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, aoe.radius * 0.65, 0, Math.PI * 1.2);
        ctx.stroke();
      } else if (aoe.kind === 'AZIZ_BARRIER' || aoe.kind === 'CHILL_FIELD') {
        ctx.rotate(-elapsedSec * 2.4);
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, aoe.radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      } else if (aoe.kind === 'VORTEX_ZONE') {
        ctx.rotate(elapsedSec * 6.0);
        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 2.5;
        for (let k = 0; k < 2; k++) {
          ctx.rotate(Math.PI);
          ctx.beginPath();
          ctx.arc(10, 0, aoe.radius * 0.55, 0, Math.PI * 1.15);
          ctx.stroke();
        }
      } else if (aoe.kind === 'HARUN_MINE') {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(5, aoe.radius * 0.25), 0, Math.PI * 2);
        ctx.fill();
      } else if (aoe.kind === 'BOSS_SHOCKWAVE') {
        const expandRatio = 1 - ratio;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(12, aoe.radius * expandRatio), 0, Math.PI * 2);
        ctx.stroke();
      } else if (aoe.kind === 'STEAM_SMOKE') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
        for (let k = 0; k < 4; k++) {
          const ang = elapsedSec * 1.4 + k * (Math.PI * 0.5);
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * 26, Math.sin(ang) * 18, aoe.radius * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (aoe.kind === 'GLASSIFIED_TRAP') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.rotate(Math.PI * 0.25);
        const s = aoe.radius * 0.65;
        ctx.strokeRect(-s * 0.5, -s * 0.5, s, s);
      } else if (aoe.kind === 'SAND_VORTEX') {
        ctx.rotate(elapsedSec * 7.5);
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2.6;
        for (let k = 0; k < 3; k++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.arc(14, 0, aoe.radius * 0.52, 0, Math.PI * 1.1);
          ctx.stroke();
        }
      }
      ctx.restore();
    });
  }

  private drawRespawnGhost(ctx: CanvasRenderingContext2D, u: SupportUnitState): void {
    ctx.save();
    ctx.translate(u.deathX, u.deathY);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();

    const progress = Math.max(0, Math.min(1, 1 - u.respawnTimerSec / 8.0));
    ctx.strokeStyle = u.team === 'PLAYER' ? '#60a5fa' : '#f87171';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(u.respawnTimerSec)}s`, 0, 4.5);
    ctx.restore();
  }

  private drawSupportUnit(
    ctx: CanvasRenderingContext2D,
    u: SupportUnitState,
    playerTurretEl: ElementType = 'STEEL',
    soloResonanceActive = false,
    elapsedSec = 0
  ): void {
    const spec = SUPPORT_UNIT_SPECS[u.charId];
    const scale = this.entityScale;
    const rx = Math.round(u.x);
    const ry = Math.round(u.y);
    const unitSize = Math.round(40 * scale);
    const footRadius = Math.round(15 * scale);

    // 0. Contact shadow + sun cast shadow beneath feet
    this.drawShadowEllipse(ctx, rx, ry + Math.round(9 * scale), Math.round(11 * scale), Math.round(5 * scale));

    // 1. Thin foot ring (r=15)
    drawFootRing(ctx, rx, ry, footRadius, u.team, false, u.facingRad);

    if (soloResonanceActive) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(elapsedSec * 2.2);
      ctx.strokeStyle = ELEMENT_META[u.element].colorHex;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(18 * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (u.shieldHp > 0 && u.shieldRemainSec > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.round(17 * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const spd = Math.hypot(u.vx, u.vy);
    const dirRad = spd > 5 ? Math.atan2(u.vy, u.vx) : u.facingRad;
    const facingDir = radToFacingDir4(dirRad);

    const enemyDisplaySpec = ENEMY_UNIT_DISPLAY_SPECS[u.charId];
    const dirImg =
      u.team === 'PLAYER'
        ? this.assets.getDirectionalImage(u.charId, facingDir) ??
          (u.charId === 'bark' ? this.assets.getExtraCharacterImage('bark') : null)
        : enemyDisplaySpec.assetKey === 'ENEMY_RAIDER'
          ? this.assets.getDirectionalImage('sand_raider', facingDir)
          : null;

    // 4-frame stride bounce + attack lunge offset
    const strideBob =
      spd > 15 ? -Math.round(Math.abs(Math.sin(elapsedSec * (6 + spd * 0.04))) * 2.5) : 0;
    const isAttacking =
      u.attackCooldownSec > 0 && u.attackTimerSec > u.attackCooldownSec * 0.72;
    const attackLunge = isAttacking ? 3.5 * scale : 0;
    const lungeX = Math.round(Math.cos(u.facingRad) * attackLunge);
    const lungeY = Math.round(Math.sin(u.facingRad) * attackLunge);
    const isWhiteHit = u.hitFlashSec > 0.04;

    if (dirImg) {
      ctx.save();
      ctx.translate(rx + lungeX, ry + strideBob + lungeY);
      if (u.team === 'ENEMY') {
        ctx.shadowColor = 'rgba(239, 68, 68, 0.72)';
        ctx.shadowBlur = 6;
      }
      const dx = Math.round(-unitSize * 0.5);
      const dy = Math.round(-unitSize * 0.8);
      if (isWhiteHit) {
        this.drawWhiteSilhouette(ctx, dirImg, dx, dy, unitSize, unitSize);
      } else {
        ctx.drawImage(dirImg, dx, dy, unitSize, unitSize);
      }
      ctx.restore();
    } else {
      const assetKey = u.team === 'ENEMY' ? enemyDisplaySpec.assetKey : spec.assetKey;
      const legacyImg = this.assets.getImage(assetKey);
      if (legacyImg) {
        ctx.save();
        ctx.translate(rx + lungeX, ry + strideBob + lungeY);
        if (u.team === 'ENEMY') {
          ctx.shadowColor = 'rgba(239, 68, 68, 0.72)';
          ctx.shadowBlur = 6;
        }
        const dx = Math.round(-unitSize * 0.5);
        const dy = Math.round(-unitSize * 0.8);
        if (isWhiteHit) {
          this.drawWhiteSilhouette(ctx, legacyImg, dx, dy, unitSize, unitSize, u.team === 'ENEMY');
        } else {
          if (u.team === 'ENEMY') ctx.scale(-1, 1);
          ctx.drawImage(legacyImg, dx, dy, unitSize, unitSize);
        }
        ctx.restore();
      } else {
        drawTopDownUnitFallback(
          ctx,
          rx + lungeX,
          ry + lungeY,
          isWhiteHit ? '#ffffff' : u.team === 'ENEMY' ? '#dc2626' : spec.colorHex,
          u.radius
        );
      }
    }

    if (u.weakMarkRemainSec > 0) {
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.round(12 * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Overhead compact tiered HP bar (30x3.5px @ y-32 for units)
    const barW = Math.round(30 * scale);
    const barH = 3.5;
    const bx = Math.round(rx - barW * 0.5);
    const by = ry - Math.round(32 * scale);
    const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = u.team === 'PLAYER' ? '#38bdf8' : '#ef4444';
    ctx.fillRect(bx, by, Math.round(barW * ratio), barH);

    const elMeta = ELEMENT_META[u.element];
    ctx.fillStyle = elMeta.colorHex;
    ctx.beginPath();
    ctx.arc(bx - 4, by + barH * 0.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    if (u.team === 'ENEMY') {
      const mult = computeElementCounterMult(playerTurretEl, u.element);
      if (mult > 1.05 || mult < 0.95) {
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = mult > 1.05 ? '#86efac' : '#fca5a5';
        ctx.fillText(mult > 1.05 ? '▲' : '▼', bx + barW + 2, by + barH + 1);
      }
    }
  }

  private drawManualLockReticle(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const targetId = frame.manualLockTargetId;
    if (!targetId) return;

    const scale = this.entityScale;
    let tx = frame.enemyWagon.x;
    let ty = frame.enemyWagon.y;
    let radius = Math.round(25 * scale);

    if (targetId !== ENEMY_WAGON_TARGET_ID) {
      let found: SupportUnitState | null = null;
      for (let i = 0; i < frame.units.length; i++) {
        if (frame.units[i].id === targetId && frame.units[i].alive) {
          found = frame.units[i];
          break;
        }
      }
      if (!found) return;
      tx = found.x;
      ty = found.y;
      radius = Math.round(19 * scale);
    }

    const vfxLockImg = this.assets.getOptionalVfxImage('vfx_focus_lock');
    ctx.save();
    ctx.translate(tx, ty);
    if (vfxLockImg) {
      ctx.rotate(frame.elapsedSec * 2.0);
      const sz = radius * 2.1;
      ctx.drawImage(vfxLockImg, -sz * 0.5, -sz * 0.5, sz, sz);
    } else {
      ctx.rotate(frame.elapsedSec * 2.5);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const b = radius + 6;
      const arm = 9;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      for (let q = 0; q < 4; q++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.beginPath();
        ctx.moveTo(b - arm, -b);
        ctx.lineTo(b, -b);
        ctx.lineTo(b, -b + arm);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawCaptainUltVfx(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const ultSec = frame.playerWagon.ultActiveSec;
    if (ultSec <= 0) return;

    const targetId = frame.ultFocusTargetId ?? frame.manualLockTargetId ?? ENEMY_WAGON_TARGET_ID;
    let tx = frame.enemyWagon.x;
    let ty = frame.enemyWagon.y;
    let targetRadius = Math.round(28 * this.entityScale);

    if (targetId !== ENEMY_WAGON_TARGET_ID) {
      let found: SupportUnitState | null = null;
      for (let i = 0; i < frame.units.length; i++) {
        const u = frame.units[i];
        if (u.id === targetId && u.alive && u.team === 'ENEMY') {
          found = u;
          break;
        }
      }
      if (found) {
        tx = found.x;
        ty = found.y;
        targetRadius = Math.round(20 * this.entityScale);
      }
    }

    const rtx = Math.round(tx);
    const rty = Math.round(ty);
    const pulseRem = frame.ultPulseRemainSec ?? 0;

    // 2) Converging beam pulses (0.45s burst from player wagon + alive allies to target)
    if (pulseRem > 0) {
      const pAlpha = Math.max(0, Math.min(1, pulseRem / 0.45));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.85 * pAlpha).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -frame.elapsedSec * 80;
      ctx.beginPath();
      ctx.moveTo(Math.round(frame.playerWagon.x), Math.round(frame.playerWagon.y - 8));
      ctx.lineTo(rtx, rty);
      for (let i = 0; i < frame.units.length; i++) {
        const u = frame.units[i];
        if (!u.alive || u.team !== 'PLAYER') continue;
        ctx.moveTo(Math.round(u.x), Math.round(u.y - 6));
        ctx.lineTo(rtx, rty);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 1) Rotating red high-contrast pixel crosshair + 3) Compact 일점사! micro-badge
    const contract = 1 + 0.12 * Math.sin(frame.elapsedSec * 9);
    const r = Math.round(targetRadius * contract);
    const arm = 7;

    ctx.save();
    ctx.translate(rtx, rty);
    ctx.save();
    ctx.rotate(frame.elapsedSec * 2.8);
    ctx.strokeStyle = '#1c1412';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 2.2;
    for (let q = 0; q < 4; q++) {
      ctx.rotate(Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(r + 2, 0);
      ctx.lineTo(r + arm, 0);
      ctx.stroke();
    }
    ctx.restore();

    const badgeY = -r - 12;
    ctx.fillStyle = 'rgba(185, 28, 28, 0.92)';
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-24, badgeY - 10, 48, 16);
    ctx.strokeRect(-24, badgeY - 10, 48, 16);
    ctx.fillStyle = '#fef2f2';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('일점사!', 0, badgeY + 2);
    ctx.restore();
  }

  private drawBossDropPart(
    ctx: CanvasRenderingContext2D,
    combat: ArenaCombatSystem,
    elapsedSec: number
  ): void {
    const part = combat.getBossDropPart();
    if (!part.active) return;

    const bobY = Math.sin(elapsedSec * 6) * 4;
    ctx.save();
    ctx.translate(part.x, part.y + bobY);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(elapsedSec * 2.8);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#1c1412';
    ctx.lineWidth = 2;
    ctx.fillRect(-11, -11, 22, 22);
    ctx.strokeRect(-11, -11, 22, 22);

    ctx.rotate(-elapsedSec * 2.8);
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = 2.8;
    ctx.strokeText('⚙ 부품!', 0, -18);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('⚙ 부품!', 0, -18);
    ctx.restore();
  }

  private drawPlayerWagonOverlays(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const pw = frame.playerWagon;
    if (pw.hp <= 0) return;

    ctx.save();
    ctx.translate(pw.x, pw.y);

    // Hijack buff golden aura (10s after picking up boss part)
    if (frame.combat.getHijackRemainSec() > 0) {
      ctx.save();
      ctx.rotate(frame.elapsedSec * 3.2);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(28 * this.entityScale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawLinkBreakVfx(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const rem = frame.linkBreakFlashRemainSec ?? 0;
    if (rem <= 0) return;

    const ew = frame.enemyWagon;
    const progress = 1 - Math.max(0, Math.min(1, rem / 0.85));
    const vfxImg = this.assets.getOptionalVfxImage('vfx_link_break');
    ctx.save();
    ctx.translate(ew.x, ew.y);
    ctx.globalAlpha = Math.max(0, 1 - progress);
    if (vfxImg) {
      const sz = 96 * (0.9 + 0.4 * progress);
      ctx.drawImage(vfxImg, -sz * 0.5, -sz * 0.5, sz, sz);
    } else {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 32 + progress * 68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-26, -24);
      ctx.lineTo(-4, 0);
      ctx.lineTo(18, -14);
      ctx.lineTo(28, 22);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawOhengBurstVfx(
    ctx: CanvasRenderingContext2D,
    frame: ArenaRenderFrame,
    synMods?: SynergyModifiers
  ): void {
    const cRem = frame.cadenceFlashRemainSec ?? 0;
    const comboRem = synMods?.comboActiveRemainSec ?? 0;
    if (cRem <= 0 && comboRem <= 0) return;

    const vfxBurstImg = this.assets.getOptionalVfxImage('vfx_oheng_burst');
    ctx.save();
    if (vfxBurstImg && cRem > 0) {
      const sx = frame.playerWagon.x - frame.camX;
      const sy = frame.playerWagon.y - frame.camY;
      ctx.globalAlpha = Math.min(1, cRem / 0.75);
      ctx.drawImage(vfxBurstImg, sx - 48, sy - 48, 96, 96);
    } else if (cRem > 0) {
      const alpha = 0.28 * Math.min(1, cRem / 0.75);
      ctx.strokeStyle = `rgba(250, 204, 21, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, this.logicalW - 8, this.logicalH - 8);
    }
    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, combat: ArenaCombatSystem): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    combat.projectilePool.forEachActive((p) => {
      // 4-frame tapered motion trail
      if (p.trailCount > 1) {
        for (let i = 0; i < p.trailCount - 1; i++) {
          const tRatio = (i + 1) / p.trailCount;
          ctx.globalAlpha = tRatio * 0.42;
          ctx.strokeStyle = p.colorHex;
          ctx.lineWidth = Math.max(1.2, p.radius * tRatio * 1.15);
          ctx.beginPath();
          ctx.moveTo(p.trailX[i], p.trailY[i]);
          ctx.lineTo(p.trailX[i + 1], p.trailY[i + 1]);
          ctx.stroke();
        }
      }

      const ang = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      if (p.kind === 'LASER') {
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = p.colorHex;
        ctx.fillRect(-12, -3, 24, 6);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-10, -1.3, 20, 2.6);
      } else if (p.kind === 'HARPOON' || p.kind === 'SERA_ARROW') {
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = p.colorHex;
        ctx.fillRect(-9, -2.5, 18, 5);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-7, -1, 14, 2);
      } else {
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = p.colorHex;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.8, p.radius * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    ctx.restore();
  }

  private drawAdditiveCombatVfx(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    this.muzzleFlashPool.forEachActive((m) => {
      const ratio = m.maxLifeSec > 0 ? Math.max(0, m.lifeSec / m.maxLifeSec) : 0;
      const r = m.radius * (0.65 + (1 - ratio) * 0.6);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angleRad);
      ctx.globalAlpha = ratio * 0.85;
      ctx.fillStyle = m.colorHex;
      ctx.beginPath();
      ctx.ellipse(r * 0.45, 0, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = ratio;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.25, 0, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    this.sparkPool.forEachActive((s) => {
      const ratio = s.maxLifeSec > 0 ? Math.max(0, s.lifeSec / s.maxLifeSec) : 0;
      const spd = Math.hypot(s.vx, s.vy);
      const nx = spd > 1 ? s.vx / spd : 1;
      const ny = spd > 1 ? s.vy / spd : 0;
      const len = s.length * ratio;
      ctx.globalAlpha = ratio * 0.9;
      ctx.strokeStyle = s.colorHex;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - nx * len, s.y - ny * len);
      ctx.stroke();

      ctx.globalAlpha = ratio;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - nx * len * 0.6, s.y - ny * len * 0.6);
      ctx.stroke();
    });

    this.heatWavePool.forEachActive((hw) => {
      const ratio = hw.maxLifeSec > 0 ? Math.max(0, hw.lifeSec / hw.maxLifeSec) : 0;
      const rad = 10 + (1 - ratio) * hw.maxRadius;
      ctx.globalAlpha = ratio * 0.55;
      ctx.strokeStyle = hw.colorHex;
      ctx.lineWidth = 2.5 * ratio;
      ctx.beginPath();
      ctx.arc(hw.x, hw.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, combat: ArenaCombatSystem): void {
    combat.floatingTextPool.forEachActive((ft) => {
      const alpha = ft.maxDurationSec > 0 ? Math.max(0, ft.remainSec / ft.maxDurationSec) : 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.colorHex;
      ctx.font = ft.isCrit ? 'bold 16.5px sans-serif' : 'bold 13.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.84)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }

  private drawFormationComboDomain(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    elapsedSec: number,
    remainSec: number
  ): void {
    const pulse = Math.min(1, remainSec / 0.5) * (0.18 + 0.04 * Math.sin(elapsedSec * 5));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.46;
    ctx.rotate(elapsedSec * 0.45);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a1 = (i * 4 * Math.PI) / 5 - Math.PI / 2;
      const x1 = Math.cos(a1) * radius * 0.84;
      const y1 = Math.sin(a1) * radius * 0.84;
      if (i === 0) ctx.moveTo(x1, y1);
      else ctx.lineTo(x1, y1);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemyCoreLinkTether(
    ctx: CanvasRenderingContext2D,
    enemyWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[],
    coreUnitId: string,
    elapsedSec: number
  ): void {
    let coreUnit: SupportUnitState | null = null;
    for (let i = 0; i < units.length; i++) {
      if (units[i].id === coreUnitId && units[i].alive) {
        coreUnit = units[i];
        break;
      }
    }
    if (!coreUnit) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -elapsedSec * 42;
    ctx.beginPath();
    ctx.moveTo(enemyWagon.x, enemyWagon.y);
    ctx.lineTo(coreUnit.x, coreUnit.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawFullSynergySolarAura(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    elapsedSec: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(elapsedSec * 1.1);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();

    // 5 cardinal solar diamond nodes
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(253, 224, 71, 0.42)';
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 56, Math.sin(a) * 56, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTacticalStanceRing(
    ctx: CanvasRenderingContext2D,
    playerWagon: Readonly<WagonState>,
    enemyWagon: Readonly<WagonState>,
    stance: WagonTacticalStance,
    remainSec: number
  ): void {
    const alpha = Math.max(0, Math.min(1, remainSec / 0.8));
    const px = playerWagon.x;
    const py = playerWagon.y;
    const angToEnemy = Math.atan2(enemyWagon.y - py, enemyWagon.x - px);

    ctx.save();
    ctx.translate(px, py);
    ctx.globalAlpha = alpha * 0.88;

    if (stance === 'CHARGE') {
      ctx.rotate(angToEnemy);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 74, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();

      // Forward red chevron arrows
      ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
      for (let i = 0; i < 2; i++) {
        const ox = 84 + i * 20 + (1 - alpha) * 28;
        ctx.beginPath();
        ctx.moveTo(ox + 14, 0);
        ctx.lineTo(ox, -11);
        ctx.lineTo(ox + 4, 0);
        ctx.lineTo(ox, 11);
        ctx.closePath();
        ctx.fill();
      }
    } else if (stance === 'ESCORT') {
      const ringR = 110;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // SPREAD: cyan 4-way outward expansion arrows
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 68 + (1 - alpha) * 44, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      const dirs = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
      for (const a of dirs) {
        ctx.save();
        ctx.rotate(a);
        const r = 76 + (1 - alpha) * 32;
        ctx.beginPath();
        ctx.moveTo(r + 12, 0);
        ctx.lineTo(r, -8);
        ctx.lineTo(r + 3, 0);
        ctx.lineTo(r, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawCombatDiegeticVfx(
    ctx: CanvasRenderingContext2D,
    combat: ArenaCombatSystem
  ): void {
    // 1. Lili emerald healing projectile orbs + impact pulse
    combat.healOrbPool.forEachActive((orb) => {
      const ratio = orb.maxDurationSec > 0 ? Math.max(0, orb.remainSec / orb.maxDurationSec) : 0;
      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio + 0.35);
      ctx.shadowColor = '#22c55e';
      ctx.shadowBlur = 10;
      ctx.fillStyle = orb.colorHex;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ecfdf5';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      if (ratio < 0.28) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(orb.targetX, orb.targetY, 10 + (0.28 - ratio) * 60, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    // 2. Tarek directional shield block shockwave arcs
    combat.blockWavePool.forEachActive((w) => {
      const ratio = w.maxDurationSec > 0 ? Math.max(0, w.remainSec / w.maxDurationSec) : 0;
      const expandR = w.radius + (1 - ratio) * 18;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angleRad);
      ctx.globalAlpha = ratio * 0.85;
      ctx.strokeStyle = w.colorHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, expandR, -Math.PI / 2.6, Math.PI / 2.6);
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawSynergyBeams(ctx: CanvasRenderingContext2D, synergy: SynergySystem): void {
    synergy.beamPool.forEachActive((b) => {
      const alpha = b.maxDurationSec > 0 ? Math.max(0, b.remainSec / b.maxDurationSec) : 0;
      const progress = 1 - alpha;
      const px = b.fromX + (b.toX - b.fromX) * progress;
      const py = b.fromY + (b.toY - b.fromY) * progress;

      ctx.save();
      // Outer energy tether glow
      ctx.globalAlpha = Math.min(0.42, alpha * 0.55);
      ctx.strokeStyle = b.colorHex;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.lineTo(b.toX, b.toY);
      ctx.stroke();

      // Inner bright core stream
      ctx.globalAlpha = Math.min(0.95, alpha * 1.2);
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.lineTo(b.toX, b.toY);
      ctx.stroke();

      // Traveling energy orb along the tether
      ctx.fillStyle = b.colorHex;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Beneficiary foot shield / heal pulse ring (replaces text banner boxes)
      ctx.strokeStyle = b.pulseKind === 'HEAL' ? '#4ade80' : b.colorHex;
      ctx.lineWidth = b.pulseKind === 'SHIELD' ? 3 : 2;
      ctx.beginPath();
      ctx.arc(b.toX, b.toY, 14 + progress * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
  }
}
