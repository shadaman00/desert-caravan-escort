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
import { turretTypeToId } from '@/data/saveStore';
import type { TiledMapData, TiledTileLayer } from '@/data/tiledMapTypes';
import type { AssetLoader, DirectionalUnitId, FacingDir4 } from '@/core/AssetLoader';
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
import type { ArenaCombatSystem, CombatFrameEvents } from '@/systems/ArenaCombatSystem';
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

export interface ArenaRenderFrame {
  mapSpec: ArenaMapSpec;
  objective: Readonly<ObjectiveRuntimeState>;
  playerWagon: Readonly<WagonState>;
  enemyWagon: Readonly<WagonState>;
  units: readonly SupportUnitState[];
  combat: ArenaCombatSystem;
  synergy?: SynergySystem;
  manualLockTargetId: string | null;
  camX: number;
  camY: number;
  elapsedSec: number;
  suddenDeathActive: boolean;
  isBossStage?: boolean;
  showMinimap?: boolean;
  tacticalStance?: WagonTacticalStance;
  stanceRingRemainSec?: number;
}

type SortableEntityKind = 'OBSTACLE' | 'UNIT' | 'PLAYER_WAGON' | 'ENEMY_WAGON';

interface RenderableSortItem {
  kind: SortableEntityKind;
  sortY: number;
  obstacle: ArenaObstacle | null;
  unit: SupportUnitState | null;
}

interface EntityAnimState {
  phase: number;
  recoilOffset: number;
  lungeOffset: number;
  lastAttackTimer: number;
  lastTurretShotSec: number;
}

function createEntityAnimState(): EntityAnimState {
  return {
    phase: 0,
    recoilOffset: 0,
    lungeOffset: 0,
    lastAttackTimer: 0,
    lastTurretShotSec: -1,
  };
}

function resetEntityAnimState(state: EntityAnimState): void {
  state.phase = 0;
  state.recoilOffset = 0;
  state.lungeOffset = 0;
  state.lastAttackTimer = 0;
  state.lastTurretShotSec = -1;
}

const SPREAD_DIRS = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5] as const;
const SLASH_STEP_OFFSETS = [-1.0, -0.5, 0, 0.5, 1.0] as const;

export function radToFacingDir4(rad: number): FacingDir4 {
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  if (dx >= 0 && dy >= 0) return 'se';
  if (dx < 0 && dy >= 0) return 'sw';
  if (dx >= 0 && dy < 0) return 'ne';
  return 'nw';
}

export function computeWagonAnimFps(speed: number, dashActive: boolean): number {
  if (dashActive) return 14.0;
  if (speed <= 8) return 2.0;
  return Math.max(6.0, Math.min(14.0, 8.0 * (speed / 115)));
}

export function computeUnitAnimFps(speed: number): number {
  if (speed <= 8) return 2.0;
  return Math.max(6.0, Math.min(12.0, 6.0 + ((speed - 8) / 140) * 6.0));
}

export function snapAngle16Dir(rad: number): number {
  const step = Math.PI / 8;
  const snapped = Math.round(rad / step) * step;
  return snapped === 0 ? 0 : snapped;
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
export class ArenaRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly assets: AssetLoader;
  private readonly dustPool: ObjectPool<DustParticle>;
  private readonly ySortQueue: RenderableSortItem[] = [];
  private readonly ySortPool: RenderableSortItem[] = [];
  private readonly tiledGroundCache = new Map<ArenaMapId, HTMLCanvasElement>();
  private readonly entityAnimMap = new Map<string, EntityAnimState>();
  private readonly animStatePool: EntityAnimState[] = [];
  private readonly singleCoreBuf: [ElementType] = ['SUN'];
  private animPoolCursor = 0;
  private lastRenderElapsedSec = 0;
  private dpr = 1;
  private logicalW = ARENA_CANVAS_W;
  private logicalH = 540;
  private dustAccumSec = 0;

  constructor(canvas: HTMLCanvasElement, assets: AssetLoader) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to acquire 2D canvas context for ArenaRenderer.');
    }
    this.ctx = context;
    this.assets = assets;
    this.dustPool = new ObjectPool<DustParticle>(120, createDustParticle, resetDustParticle);
    for (let i = 0; i < 32; i++) {
      this.animStatePool.push(createEntityAnimState());
    }
    this.resizeCanvas();
  }

  private getOrAcquireAnimState(entityId: string): EntityAnimState {
    const existing = this.entityAnimMap.get(entityId);
    if (existing) {
      return existing;
    }
    let state: EntityAnimState;
    if (this.animPoolCursor < this.animStatePool.length) {
      state = this.animStatePool[this.animPoolCursor++];
      resetEntityAnimState(state);
    } else {
      state = createEntityAnimState();
      this.animStatePool.push(state);
      this.animPoolCursor = this.animStatePool.length;
    }
    this.entityAnimMap.set(entityId, state);
    return state;
  }

  public getLogicalSize(): { width: number; height: number } {
    return { width: this.logicalW, height: this.logicalH };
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
    this.canvas.width = Math.round(this.logicalW * this.dpr);
    this.canvas.height = Math.round(this.logicalH * this.dpr);
  }

  public clearParticles(): void {
    this.dustPool.releaseAll();
    this.dustAccumSec = 0;
    this.entityAnimMap.clear();
    this.animPoolCursor = 0;
    this.lastRenderElapsedSec = 0;
    for (let i = 0; i < this.animStatePool.length; i++) {
      resetEntityAnimState(this.animStatePool[i]);
    }
  }

  public updateParticles(
    dtSec: number,
    wagon: Readonly<WagonState>,
    units?: readonly SupportUnitState[]
  ): void {
    const speed = Math.hypot(wagon.vx, wagon.vy);
    if (wagon.dirChangedThisFrame) {
      for (let i = 0; i < 3; i++) {
        const p = this.dustPool.acquire();
        if (!p) break;
        const spreadAngle = wagon.headingRad + Math.PI + (i - 1) * 0.55;
        p.active = true;
        p.x = wagon.x + Math.cos(spreadAngle) * 18;
        p.y = wagon.y + 16 + Math.sin(spreadAngle) * 10;
        p.vx = Math.cos(spreadAngle) * 34 - wagon.vx * 0.15;
        p.vy = Math.sin(spreadAngle) * 24 - wagon.vy * 0.15;
        p.maxLifeSec = 0.36;
        p.lifeSec = 0.36;
        p.radius = 8 + i;
        p.color =
          wagon.terrainKind === 'WATER_STREAM'
            ? 'rgba(103, 232, 249, 0.62)'
            : 'rgba(217, 179, 120, 0.62)';
      }
    }

    if (speed > 25) {
      const interval = wagon.dashRemainSec > 0 ? 0.025 : 0.07;
      this.dustAccumSec += dtSec;
      if (this.dustAccumSec >= interval) {
        this.dustAccumSec = 0;
        const p = this.dustPool.acquire();
        if (p) {
          const backX = -Math.cos(wagon.headingRad) * 28;
          const backY = -Math.sin(wagon.headingRad) * 28;
          p.active = true;
          p.x = wagon.x + backX;
          p.y = wagon.y + backY;
          p.vx = -wagon.vx * 0.2;
          p.vy = -wagon.vy * 0.2;
          p.maxLifeSec = wagon.dashRemainSec > 0 ? 0.42 : 0.32;
          p.lifeSec = p.maxLifeSec;
          p.radius = wagon.dashRemainSec > 0 ? 10 : 6;
          p.color =
            wagon.dashRemainSec > 0
              ? 'rgba(251, 191, 36, 0.55)'
              : wagon.terrainKind === 'WATER_STREAM'
                ? 'rgba(103, 232, 249, 0.55)'
                : 'rgba(217, 179, 120, 0.5)';
        }
      }
    }

    if (units) {
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive || (!u.isKitingRetreat && u.stanceBoostRemainSec <= 0)) continue;
        const uSpd = Math.hypot(u.vx, u.vy);
        if (uSpd < 25) continue;
        if (Math.random() > dtSec * 14) continue;
        const p = this.dustPool.acquire();
        if (!p) break;
        const backAng = Math.atan2(-u.vy, -u.vx);
        p.active = true;
        p.x = u.x + Math.cos(backAng) * 8;
        p.y = u.y + 8 + Math.sin(backAng) * 6;
        p.vx = -u.vx * 0.18;
        p.vy = -u.vy * 0.18;
        p.maxLifeSec = 0.3;
        p.lifeSec = 0.3;
        p.radius = u.isKitingRetreat ? 4.5 : 5.5;
        p.color = u.isKitingRetreat
          ? 'rgba(134, 239, 172, 0.55)'
          : 'rgba(253, 224, 71, 0.5)';
      }
    }

    this.dustPool.forEachActive((p) => {
      p.lifeSec -= dtSec;
      if (p.lifeSec <= 0) {
        this.dustPool.release(p);
        return;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.radius += 12 * dtSec;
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
    ctx.imageSmoothingEnabled = false;

    const rawDt = frame.elapsedSec - this.lastRenderElapsedSec;
    const dtSec = rawDt > 0 && rawDt < 0.25 ? rawDt : 0;
    this.lastRenderElapsedSec = frame.elapsedSec;
    const combatEvents = frame.combat.getFrameEvents();

    // 1. World Backdrop
    ctx.fillStyle = frame.mapSpec.palette.borderTint;
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    ctx.save();
    ctx.translate(-Math.round(frame.camX), -Math.round(frame.camY));

    const playerTurretEl: ElementType = TURRET_ELEMENT_MAP[frame.playerWagon.equippedTurret];

    // 2. Ground Plane & Terrain Overlays
    this.drawArenaGround(ctx, frame.mapSpec);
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
      const domainR = synMods.comboRadiusPx || 250;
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
      this.drawEnemyCoreLinkTether(ctx, frame.enemyWagon, frame.units, synMods.enemyCoreSupportUnitId, frame.elapsedSec);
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
        this.drawSingleObstacle(ctx, item.obstacle, frame.mapSpec);
      } else if (item.kind === 'UNIT' && item.unit) {
        const soloActive =
          item.unit.team === 'PLAYER' && Boolean(synMods?.soloResonanceActive[item.unit.charId]);
        this.drawSupportUnit(ctx, item.unit, playerTurretEl, soloActive, frame.elapsedSec, dtSec);
      } else if (item.kind === 'ENEMY_WAGON') {
        this.drawWagonEntity(
          ctx,
          frame.enemyWagon,
          enemyAimRad,
          'ENEMY',
          combatEvents,
          dtSec,
          Boolean(frame.isBossStage),
          frame.elapsedSec,
          playerTurretEl,
          synMods?.enemyCoreElement,
          synMods?.enemyLinkActive ?? false,
          synMods?.enemyLinkBroken ?? false,
          synMods
        );
      } else if (item.kind === 'PLAYER_WAGON') {
        this.drawWagonEntity(
          ctx,
          frame.playerWagon,
          playerAimRad,
          'PLAYER',
          combatEvents,
          dtSec,
          false,
          frame.elapsedSec,
          playerTurretEl
        );
      }
    }

    // 4. Foreground Combat Overlays
    this.drawManualLockReticle(ctx, frame);
    if (frame.synergy) {
      this.drawSynergyBeams(ctx, frame.synergy);
    }
    this.drawProjectiles(ctx, frame.combat);
    this.drawCombatDiegeticVfx(ctx, frame.combat);
    this.drawFloatingTexts(ctx, frame.combat);

    ctx.restore();

    // 5. Screen-Space Overlays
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
      const dx = Math.round((i % mapW) * tiledMap.tilewidth);
      const dy = Math.round(Math.floor(i / mapW) * tiledMap.tileheight);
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
    offCtx.imageSmoothingEnabled = false;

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
        ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 2;
        ctx.fillRect(z.x, z.y, z.width, z.height);
        ctx.strokeRect(z.x, z.y, z.width, z.height);

        // Animated water ripple lines
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.beginPath();
        const phase = (elapsedSec * 36) % 40;
        for (let wy = z.y + 20 + phase; wy < z.y + z.height - 12; wy += 40) {
          ctx.moveTo(z.x + 12, wy);
          ctx.lineTo(z.x + z.width - 12, wy);
        }
        ctx.stroke();
      } else if (z.kind === 'QUICKSAND') {
        ctx.fillStyle = 'rgba(120, 72, 24, 0.48)';
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.7)';
        ctx.lineWidth = 2;
        ctx.fillRect(z.x, z.y, z.width, z.height);
        ctx.strokeRect(z.x, z.y, z.width, z.height);

        const cx = z.x + z.width * 0.5;
        const cy = z.y + z.height * 0.5;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(elapsedSec * 1.4);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = 2;
        for (let r = 18; r <= Math.min(z.width, z.height) * 0.38; r += 14) {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 1.25);
          ctx.stroke();
          ctx.rotate(Math.PI * 0.55);
        }
        ctx.restore();

        ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('유사 -35%', cx, cy + 4);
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

    ctx.fillStyle = '#fefce8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(obj.label, 0, 4);
    ctx.restore();
  }

  private drawSingleObstacle(
    ctx: CanvasRenderingContext2D,
    obs: ArenaObstacle,
    mapSpec: ArenaMapSpec
  ): void {
    const ox = Math.round(obs.x);
    const oy = Math.round(obs.y);
    const ow = Math.round(obs.width);
    const oh = Math.round(obs.height);
    const cx = Math.round(ox + ow * 0.5);
    const cy = Math.round(oy + oh * 0.5);

    ctx.save();
    // Stepped pixel drop shadow
    ctx.fillStyle = 'rgba(20, 14, 10, 0.36)';
    ctx.fillRect(ox + 4, oy + 4, ow, oh);
    ctx.fillRect(ox + 2, oy + 6, Math.max(4, ow - 4), oh);

    // Base silhouette block + #1c1412 2px pixel outline
    ctx.fillStyle = mapSpec.palette.obstacleFill;
    ctx.fillRect(ox, oy, ow, oh);
    ctx.strokeStyle = '#1c1412';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, ow, oh);

    // Stepped top pixel bevel
    ctx.fillStyle = 'rgba(255, 245, 225, 0.16)';
    ctx.fillRect(ox + 2, oy + 2, Math.max(4, ow - 4), 4);
    ctx.fillRect(ox + 4, oy + 6, Math.max(4, Math.floor((ow - 8) * 0.6)), 2);

    if (obs.kind === 'PALM_CLUSTER') {
      const halfSpan = Math.max(8, Math.round(Math.min(ow, oh) * 0.42));
      const trunkW = Math.max(6, Math.round(ow * 0.18));

      // Pixel trunk base
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(cx - Math.round(trunkW * 0.5), cy - 2, trunkW, Math.max(8, Math.round(oh * 0.36)));
      ctx.strokeStyle = '#1c1412';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - Math.round(trunkW * 0.5), cy - 2, trunkW, Math.max(8, Math.round(oh * 0.36)));

      // Stepped pixel palm frond silhouette (outer #1c1412 border, mid green, highlight blocks)
      const wOuter = halfSpan * 2;
      const wWide = Math.max(12, Math.round(halfSpan * 1.45));
      const hStep = Math.max(6, Math.round(halfSpan * 0.72));
      ctx.fillStyle = '#1c1412';
      ctx.fillRect(cx - halfSpan - 2, cy - hStep, wOuter + 4, hStep * 2);
      ctx.fillRect(cx - Math.round(wWide * 0.5) - 2, cy - halfSpan - 2, wWide + 4, wOuter + 4);

      ctx.fillStyle = '#14532d';
      ctx.fillRect(cx - halfSpan, cy - hStep + 2, wOuter, hStep * 2 - 4);
      ctx.fillRect(cx - Math.round(wWide * 0.5), cy - halfSpan, wWide, wOuter);

      ctx.fillStyle = '#15803d';
      ctx.fillRect(cx - halfSpan + 2, cy - hStep + 4, wOuter - 4, hStep * 2 - 8);
      ctx.fillRect(cx - Math.round(wWide * 0.5) + 2, cy - halfSpan + 2, wWide - 4, wOuter - 4);

      // Stepped pixel leaf highlights
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(cx - Math.round(halfSpan * 0.65), cy - Math.round(halfSpan * 0.65), Math.round(halfSpan * 0.7), 6);
      ctx.fillRect(cx + 2, cy - Math.round(halfSpan * 0.45), Math.round(halfSpan * 0.55), 4);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(cx - Math.round(halfSpan * 0.5), cy - Math.round(halfSpan * 0.65), 6, 4);
    } else if (obs.kind === 'TEMPLE_PILLAR') {
      // Stepped stone cornice & gold pixel inlay
      ctx.fillStyle = 'rgba(28, 20, 18, 0.35)';
      ctx.fillRect(ox + 2, oy + oh - 8, Math.max(4, ow - 4), 6);

      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 6, oy + 6, Math.max(6, ow - 12), Math.max(6, oh - 12));

      // Corner stepped stone brackets
      ctx.fillStyle = '#facc15';
      ctx.fillRect(ox + 4, oy + 4, 4, 4);
      ctx.fillRect(ox + ow - 8, oy + 4, 4, 4);
      ctx.fillRect(ox + 4, oy + oh - 8, 4, 4);
      ctx.fillRect(ox + ow - 8, oy + oh - 8, 4, 4);

      // Center pixel rune jewel
      ctx.fillStyle = '#1c1412';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(cx - 3, cy - 3, 6, 6);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(cx - 2, cy - 2, 2, 2);
    } else {
      // CANYON_ROCK: stepped desert stone terraces + pixel crack lines
      ctx.fillStyle = 'rgba(28, 20, 18, 0.34)';
      ctx.fillRect(ox + 2, oy + oh - 8, Math.max(4, ow - 4), 6);

      ctx.fillStyle = 'rgba(255, 237, 213, 0.24)';
      ctx.fillRect(ox + 4, oy + 6, Math.max(6, Math.round(ow * 0.55)), 4);
      ctx.fillRect(ox + 8, oy + 10, Math.max(4, Math.round(ow * 0.35)), 4);

      ctx.fillStyle = '#1c1412';
      const crackX = ox + Math.round(ow * 0.35);
      const crackY = oy + Math.round(oh * 0.45);
      ctx.fillRect(crackX, crackY, 6, 2);
      ctx.fillRect(crackX + 4, crackY + 2, 4, 2);
      ctx.fillRect(crackX + 6, crackY + 4, 2, 4);
    }
    ctx.restore();
  }

  private drawDustParticles(ctx: CanvasRenderingContext2D): void {
    this.dustPool.forEachActive((p) => {
      const ratio = p.maxLifeSec > 0 ? Math.max(0, p.lifeSec / p.maxLifeSec) : 0;
      const steppedAlpha = ratio > 0.66 ? 0.72 : ratio > 0.33 ? 0.45 : 0.22;
      const pxSize = Math.max(3, Math.min(6, Math.round(p.radius * 0.6)));
      const px = Math.round(p.x - pxSize * 0.5);
      const py = Math.round(p.y - pxSize * 0.5);

      ctx.save();
      ctx.globalAlpha = steppedAlpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(px, py, pxSize, pxSize);
      ctx.restore();
    });
  }

  private drawWagonEntity(
    ctx: CanvasRenderingContext2D,
    wagon: Readonly<WagonState>,
    aimRad: number,
    team: TeamAffiliation,
    combatEvents: Readonly<CombatFrameEvents>,
    dtSec: number,
    isBoss = false,
    elapsedSec = 0,
    playerTurretEl: ElementType = 'STEEL',
    enemyCoreEl?: ElementType,
    enemyLinkActive = false,
    enemyLinkBroken = false,
    enemyMods?: Readonly<SynergyModifiers>
  ): void {
    const rx = Math.round(wagon.x);
    const ry = Math.round(wagon.y);
    const equippedTurret = wagon.equippedTurret;
    const turretId = turretTypeToId(equippedTurret);
    const dashActive = wagon.dashRemainSec > 0;
    const ultActive = wagon.ultActiveSec > 0;
    const hitFlash = wagon.hitFlashSec > 0;
    const speed = Math.hypot(wagon.vx, wagon.vy);

    const anim = this.getOrAcquireAnimState(team === 'PLAYER' ? 'WAGON_PLAYER' : 'WAGON_ENEMY');
    const wagonFps = computeWagonAnimFps(speed, dashActive);
    anim.phase = (anim.phase + dtSec * wagonFps) % 4;
    const frameIdx = Math.floor(anim.phase) & 3;

    const turretFiredThisFrame =
      (equippedTurret === 'HARPOON' && combatEvents.harpoonFired) ||
      (equippedTurret === 'LASER' && combatEvents.laserFired) ||
      (equippedTurret === 'MORTAR' && combatEvents.mortarFired);
    if (turretFiredThisFrame && anim.lastTurretShotSec !== elapsedSec) {
      anim.recoilOffset = 5;
      anim.lastTurretShotSec = elapsedSec;
    } else if (dtSec > 0 && anim.recoilOffset > 0) {
      anim.recoilOffset =
        anim.recoilOffset > 0.05 ? anim.recoilOffset * Math.exp(-16 * dtSec) : 0;
    }

    // 1. Foot team ring + double Gold Captain ring + direction arrow
    drawFootRing(ctx, rx, ry, isBoss ? 54 : 42, team, true, wagon.headingRad);

    // Lv.5 Frontal 120° Steel Ram visual shield arc
    if (team === 'ENEMY' && enemyMods?.enemyScenarioLevel === 5) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(wagon.headingRad);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, 56, -Math.PI / 3, Math.PI / 3);
      ctx.stroke();
      ctx.restore();
    }

    // Lv.10 Phase 2 Awakening Aura
    if (team === 'ENEMY' && enemyMods?.enemyPhase === 2) {
      ctx.save();
      const p2Pulse = 64 + Math.sin(elapsedSec * 7) * 5;
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.9)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([12, 5]);
      ctx.beginPath();
      ctx.arc(rx, ry, p2Pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Captain Ultimate or Boss aura ring
    if (isBoss) {
      ctx.save();
      const bossPulse = 58 + Math.sin(elapsedSec * 5) * 4;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(rx, ry, bossPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (ultActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rx, ry, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Wagon Sprite (Stage 6 Boss keeps BOSS_SANDWORM; normal wagons use 4-frame pixel strip + 16-dir snapped turret)
    const bossAsset = isBoss ? this.assets.getImage('BOSS_SANDWORM') : null;
    const facingDir = radToFacingDir4(wagon.headingRad);
    const wagonUnitId: DirectionalUnitId = team === 'PLAYER' ? 'sandwalker' : 'enemy_carriage';
    const stripImg = !isBoss ? this.assets.getDirectionalStrip(wagonUnitId, facingDir) : null;
    const dirBodyAsset =
      !isBoss && !stripImg ? this.assets.getDirectionalImage(wagonUnitId, facingDir) : null;

    const hitJitterX = hitFlash ? (Math.floor(elapsedSec * 45) % 2 === 0 ? -2 : 2) : 0;
    const bounceNorm = wagon.turnBounceSec > 0 ? Math.min(1, wagon.turnBounceSec / 0.1) : 0;
    const bouncePhase = bounceNorm > 0 ? Math.sin(bounceNorm * Math.PI) : 0;
    const bounceDy = -Math.round(bouncePhase * 3);

    let hpBarOffsetY = isBoss ? 62 : 48;

    if (bossAsset) {
      ctx.save();
      ctx.translate(rx + hitJitterX, ry);
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 14;
      ctx.scale(-1, 1);
      ctx.drawImage(bossAsset, -58, -58, 116, 112);
      ctx.restore();

      if (hitFlash) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + hitJitterX - 52, ry - 54, 104, 104);
      }
    } else if (stripImg || dirBodyAsset) {
      hpBarOffsetY = 68;
      const frameW = stripImg ? Math.floor(stripImg.naturalWidth / 4) : 0;
      const frameH = stripImg ? stripImg.naturalHeight : 0;
      const sx = frameIdx * frameW;

      // Dash Afterimage Echoes (2 translucent pixel ghosts behind movement)
      if (dashActive) {
        const moveDirX = speed > 1 ? wagon.vx / speed : Math.cos(wagon.headingRad);
        const moveDirY = speed > 1 ? wagon.vy / speed : Math.sin(wagon.headingRad);
        for (let k = 2; k >= 1; k--) {
          const ex = Math.round(rx - moveDirX * k * 14);
          const ey = Math.round(ry + 26 + bounceDy - moveDirY * k * 14);
          ctx.save();
          ctx.globalAlpha = k === 2 ? 0.18 : 0.34;
          if (stripImg) {
            ctx.drawImage(stripImg, sx, 0, frameW, frameH, ex - 52, ey - 104, 104, 104);
          } else if (dirBodyAsset) {
            ctx.drawImage(dirBodyAsset, ex - 52, ey - 104, 104, 104);
          }
          ctx.restore();
        }
      }

      const bodyBaseX = rx + hitJitterX;
      const bodyBaseY = ry + 26 + bounceDy;
      ctx.save();
      if (dashActive) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 12;
      }
      if (stripImg) {
        ctx.drawImage(stripImg, sx, 0, frameW, frameH, bodyBaseX - 52, bodyBaseY - 104, 104, 104);
      } else if (dirBodyAsset) {
        ctx.drawImage(dirBodyAsset, bodyBaseX - 52, bodyBaseY - 104, 104, 104);
      }
      ctx.restore();

      if (hitFlash) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bodyBaseX - 46, bodyBaseY - 98, 8, 3);
        ctx.fillRect(bodyBaseX + 38, bodyBaseY - 98, 8, 3);
        ctx.fillRect(bodyBaseX - 46, bodyBaseY - 8, 8, 3);
        ctx.fillRect(bodyBaseX + 38, bodyBaseY - 8, 8, 3);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(bodyBaseX - 44, bodyBaseY - 96, 88, 88);
      }

      const turretModule = this.assets.getTurretModuleImage(turretId);
      if (turretModule) {
        const snappedAimRad = snapAngle16Dir(aimRad);
        const recoilPx = Math.round(anim.recoilOffset);
        const turretSize = 52;
        const turretDrawX = -Math.round(turretSize * 0.3) - recoilPx;
        const turretDrawY = -Math.round(turretSize * 0.5);

        ctx.save();
        ctx.translate(rx + hitJitterX, ry - 16 + bounceDy);
        ctx.rotate(snappedAimRad);
        ctx.drawImage(turretModule, turretDrawX, turretDrawY, turretSize, turretSize);

        // 2-frame crisp pixel muzzle flash after shot trigger
        if (anim.lastTurretShotSec >= 0 && elapsedSec - anim.lastTurretShotSec <= 0.04) {
          const muzzleX = Math.round(turretSize * 0.7) - recoilPx - 2;
          ctx.fillStyle =
            equippedTurret === 'LASER'
              ? '#38bdf8'
              : equippedTurret === 'MORTAR'
                ? '#f97316'
                : '#fde047';
          ctx.fillRect(muzzleX, -4, 8, 8);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(muzzleX + 2, -2, 4, 4);
        }
        ctx.restore();
      }
    } else {
      const legacyBodyAsset = this.assets.getImage('SANDWALKER_BODY');
      const legacyTurretAsset = this.assets.getImage(TURRET_ASSET_BY_ID[turretId]);
      if (legacyBodyAsset) {
        ctx.save();
        ctx.translate(rx + hitJitterX, ry);
        ctx.rotate(wagon.headingRad);
        if (dashActive) {
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 16;
        }
        if (team === 'ENEMY') {
          ctx.scale(1, -1);
        }
        ctx.drawImage(legacyBodyAsset, -46, -34, 92, 68);
        if (legacyTurretAsset) {
          ctx.drawImage(legacyTurretAsset, -12, -16, 44, 32);
        }
        ctx.restore();
      } else {
        drawTopDownWagonFallback(
          ctx,
          rx,
          ry,
          wagon.headingRad,
          team,
          turretId,
          dashActive,
          hitFlash
        );
      }
    }

    // 4. World-space crisp HP Bar above Wagon / Boss
    const barW = isBoss ? 92 : 72;
    const barH = isBoss ? 8 : 7;
    const bx = Math.round(rx - barW * 0.5);
    const by = Math.round(ry - hpBarOffsetY);
    const hpRatio = wagon.maxHp > 0 ? Math.max(0, Math.min(1, wagon.hp / wagon.maxHp)) : 0;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = team === 'PLAYER' ? '#3b82f6' : isBoss ? '#f43f5e' : '#ef4444';
    ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);

    // Captain / Boss tag + Wu Xing multi-core element indicator on enemy wagon
    ctx.font = isBoss ? 'bold 11px sans-serif' : 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    if (team === 'ENEMY') {
      let coreList: readonly ElementType[];
      if (enemyMods?.enemyCoreElements && enemyMods.enemyCoreElements.length > 0) {
        coreList = enemyMods.enemyCoreElements;
      } else {
        this.singleCoreBuf[0] = isBoss
          ? 'SUN'
          : enemyCoreEl ?? TURRET_ELEMENT_MAP[equippedTurret];
        coreList = this.singleCoreBuf;
      }
      const mult = computeMultiCoreCounterMult(playerTurretEl, coreList);
      const arrow = mult > 1.05 ? ' ▲' : mult < 0.95 ? ' ▼' : '';
      let coreIcons = '';
      for (let i = 0; i < coreList.length; i++) {
        coreIcons += ELEMENT_META[coreList[i]].icon;
      }
      const wagonName =
        enemyMods?.enemyWagonName ?? (isBoss ? '태초의 아포피스 오행 패왕차' : '적군 지휘 마차');
      const lvPrefix = enemyMods?.enemyScenarioLevel ? `Lv.${enemyMods.enemyScenarioLevel} ` : '';
      const linkSuffix = enemyLinkActive
        ? enemyMods && enemyMods.enemyLinkRequiredKills > 1
          ? ` [링크 ${enemyMods.enemyEscortsDeadCount}/${enemyMods.enemyLinkRequiredKills}]`
          : ' [링크]'
        : enemyLinkBroken
          ? ' [BREAK]'
          : '';
      const rotSuffix =
        enemyMods?.enemyCoreRotationRemainSec && enemyMods.enemyCoreRotationRemainSec > 0
          ? ` [${Math.ceil(enemyMods.enemyCoreRotationRemainSec)}s]`
          : '';
      ctx.fillStyle = mult > 1.05 ? '#86efac' : mult < 0.95 ? '#fca5a5' : isBoss ? '#fde047' : '#fee2e2';
      ctx.fillText(
        `${coreIcons} ${lvPrefix}${wagonName}${arrow}${linkSuffix}${rotSuffix}`,
        rx,
        by - 4
      );
      if (enemyMods && enemyMods.enemyCoreExposedRemainSec > 0) {
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(
          `💥 코어 노출 +50%! (${enemyMods.enemyCoreExposedRemainSec.toFixed(1)}s)`,
          rx,
          by - 18
        );
      }
    } else {
      // Minimal Player Wagon indicator: crisp pixel element marker
      const pElMeta = ELEMENT_META[TURRET_ELEMENT_MAP[equippedTurret]];
      ctx.fillStyle = pElMeta.colorHex;
      ctx.fillRect(bx - 10, by, 7, 7);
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

    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    const tag = frame.isBossStage ? '보스' : '적 마차';
    const labelY = iy < 100 ? 22 : -15;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 3;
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
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(u.respawnTimerSec)}s`, 0, 4);
    ctx.restore();
  }

  private drawSupportUnit(
    ctx: CanvasRenderingContext2D,
    u: SupportUnitState,
    playerTurretEl: ElementType = 'STEEL',
    soloResonanceActive = false,
    elapsedSec = 0,
    dtSec = 0
  ): void {
    const spec = SUPPORT_UNIT_SPECS[u.charId];
    const rx = Math.round(u.x);
    const ry = Math.round(u.y);
    drawFootRing(ctx, rx, ry, 20, u.team, false, u.facingRad);

    if (soloResonanceActive) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(elapsedSec * 2.2);
      ctx.strokeStyle = ELEMENT_META[u.element].colorHex;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (u.shieldHp > 0 && u.shieldRemainSec > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 23, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const speed = Math.hypot(u.vx, u.vy);
    const isMoving = speed > 8;
    const dirRad = speed > 5 ? Math.atan2(u.vy, u.vx) : u.facingRad;
    const facingDir = radToFacingDir4(dirRad);

    const anim = this.getOrAcquireAnimState(u.id);
    const unitFps = computeUnitAnimFps(speed);
    anim.phase = (anim.phase + dtSec * unitFps) % 4;
    const frameIdx = Math.floor(anim.phase) & 3;
    const walkBounceY = isMoving ? Math.round(Math.sin(anim.phase * Math.PI) * 2) : 0;

    const isMelee = u.archetype === 'TANK' || u.archetype === 'ASSASSIN';
    const attackTriggered =
      (u.attackCooldownSec > 0 && u.attackTimerSec > anim.lastAttackTimer + 0.05) ||
      (u.attackCooldownSec > 0 &&
        u.attackTimerSec > u.attackCooldownSec * 0.72 &&
        anim.lungeOffset < 0.1 &&
        anim.recoilOffset < 0.1) ||
      (u.skillFlashRemainSec > 0 && anim.lungeOffset < 0.1 && anim.recoilOffset < 0.1);
    anim.lastAttackTimer = u.attackTimerSec;

    if (attackTriggered) {
      if (isMelee) {
        anim.lungeOffset = 4;
      } else {
        anim.recoilOffset = 2;
      }
    } else if (dtSec > 0) {
      anim.lungeOffset =
        anim.lungeOffset > 0.05 ? anim.lungeOffset * Math.exp(-16 * dtSec) : 0;
      anim.recoilOffset =
        anim.recoilOffset > 0.05 ? anim.recoilOffset * Math.exp(-16 * dtSec) : 0;
    }

    const actionShift = isMelee ? Math.round(anim.lungeOffset) : -Math.round(anim.recoilOffset);
    const actionDx = Math.round(Math.cos(u.facingRad) * actionShift);
    const actionDy = Math.round(Math.sin(u.facingRad) * actionShift);
    const hitFlash = u.hitFlashSec > 0;
    const hitJitterX = hitFlash ? (Math.floor(elapsedSec * 45) % 2 === 0 ? -1 : 1) : 0;

    const enemyDisplaySpec = ENEMY_UNIT_DISPLAY_SPECS[u.charId];
    const stripUnitId: DirectionalUnitId | null =
      u.team === 'PLAYER'
        ? u.charId
        : enemyDisplaySpec.assetKey === 'ENEMY_RAIDER'
          ? 'sand_raider'
          : null;

    const stripImg = stripUnitId
      ? this.assets.getDirectionalStrip(stripUnitId, facingDir)
      : null;
    const dirImg =
      !stripImg && stripUnitId
        ? this.assets.getDirectionalImage(stripUnitId, facingDir)
        : null;

    let hpOffsetY = 29;
    const drawBaseX = Math.round(rx + actionDx + hitJitterX);
    const drawBaseY = Math.round(ry + actionDy - walkBounceY);

    if (stripImg || dirImg) {
      hpOffsetY = 46;
      const frameW = stripImg ? Math.floor(stripImg.naturalWidth / 4) : 0;
      const frameH = stripImg ? stripImg.naturalHeight : 0;
      const sx = frameIdx * frameW;

      // Cyan pixel step afterimage while kiting backward
      if (u.isKitingRetreat && isMoving) {
        const echoX = Math.round(drawBaseX - (u.vx / speed) * 10);
        const echoY = Math.round(drawBaseY - (u.vy / speed) * 10);
        ctx.save();
        ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
        ctx.fillRect(echoX - 3, echoY + 6, 6, 3);
        ctx.globalAlpha = 0.28;
        if (stripImg) {
          ctx.drawImage(stripImg, sx, 0, frameW, frameH, echoX - 26, echoY - 42, 52, 52);
        } else if (dirImg) {
          ctx.drawImage(dirImg, echoX - 26, echoY - 42, 52, 52);
        }
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(echoX - 14, echoY - 28, 28, 34);
        ctx.restore();
      }

      ctx.save();
      if (u.team === 'ENEMY') {
        ctx.shadowColor = 'rgba(239, 68, 68, 0.72)';
        ctx.shadowBlur = 6;
      }
      if (stripImg) {
        ctx.drawImage(stripImg, sx, 0, frameW, frameH, drawBaseX - 26, drawBaseY - 42, 52, 52);
      } else if (dirImg) {
        ctx.drawImage(dirImg, drawBaseX - 26, drawBaseY - 42, 52, 52);
      }
      ctx.restore();

      if (hitFlash) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(drawBaseX - 18, drawBaseY - 36, 5, 2);
        ctx.fillRect(drawBaseX + 13, drawBaseY - 36, 5, 2);
        ctx.fillRect(drawBaseX - 18, drawBaseY + 6, 5, 2);
        ctx.fillRect(drawBaseX + 13, drawBaseY + 6, 5, 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2;
        ctx.strokeRect(drawBaseX - 17, drawBaseY - 35, 34, 42);
      }
    } else {
      const assetKey = u.team === 'ENEMY' ? enemyDisplaySpec.assetKey : spec.assetKey;
      const legacyImg = this.assets.getImage(assetKey);
      if (legacyImg) {
        ctx.save();
        ctx.translate(drawBaseX, drawBaseY);
        if (u.team === 'ENEMY') {
          ctx.shadowColor = 'rgba(239, 68, 68, 0.75)';
          ctx.shadowBlur = 8;
          ctx.scale(-1, 1);
        }
        ctx.drawImage(legacyImg, -20, -24, 40, 44);
        ctx.restore();
        if (hitFlash) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.strokeRect(drawBaseX - 18, drawBaseY - 22, 36, 40);
        }
      } else {
        drawTopDownUnitFallback(
          ctx,
          drawBaseX,
          drawBaseY,
          hitFlash ? '#ffffff' : u.team === 'ENEMY' ? '#dc2626' : spec.colorHex,
          u.radius
        );
      }
    }

    // Action-linked pixel slash arc (melee) or cast/shot flash (ranged/support)
    const snappedFacingRad = snapAngle16Dir(u.facingRad);
    if (isMelee && (anim.lungeOffset > 1.2 || u.skillFlashRemainSec > 0)) {
      const elColor = ELEMENT_META[u.element].colorHex;
      for (let i = 0; i < SLASH_STEP_OFFSETS.length; i++) {
        const ang = snappedFacingRad + SLASH_STEP_OFFSETS[i] * 0.52;
        const arcX = Math.round(drawBaseX + Math.cos(ang) * 20);
        const arcY = Math.round(drawBaseY - 12 + Math.sin(ang) * 20);
        ctx.fillStyle = i === 2 ? '#ffffff' : elColor;
        ctx.fillRect(arcX - 2, arcY - 2, 4, 4);
      }
    } else if (!isMelee && (anim.recoilOffset > 0.6 || u.skillFlashRemainSec > 0)) {
      const flashX = Math.round(drawBaseX + Math.cos(snappedFacingRad) * 18);
      const flashY = Math.round(drawBaseY - 14 + Math.sin(snappedFacingRad) * 18);
      ctx.fillStyle = ELEMENT_META[u.element].colorHex;
      ctx.fillRect(flashX - 3, flashY - 3, 6, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(flashX - 1, flashY - 1, 2, 2);
    }

    if (u.weakMarkRemainSec > 0) {
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Overhead ultra-clean mini HP bar + element dot
    const barW = 34;
    const barH = 4;
    const bx = Math.round(rx - barW * 0.5);
    const by = Math.round(ry - hpOffsetY);
    const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = u.team === 'PLAYER' ? '#3b82f6' : '#ef4444';
    ctx.fillRect(bx, by, Math.round(barW * ratio), barH);

    const elMeta = ELEMENT_META[u.element];
    ctx.fillStyle = elMeta.colorHex;
    ctx.fillRect(bx - 7, by - 1, 5, 5);

    if (u.team === 'ENEMY') {
      const mult = computeElementCounterMult(playerTurretEl, u.element);
      if (mult > 1.05 || mult < 0.95) {
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = mult > 1.05 ? '#86efac' : '#fca5a5';
        ctx.fillText(mult > 1.05 ? '▲' : '▼', bx + barW + 3, by + barH);
      }
    }
  }

  private drawManualLockReticle(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    const targetId = frame.manualLockTargetId;
    if (!targetId) return;

    let tx = frame.enemyWagon.x;
    let ty = frame.enemyWagon.y;
    let radius = 48;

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
      radius = 27;
    }

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(frame.elapsedSec * 2.5);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, combat: ArenaCombatSystem): void {
    combat.projectilePool.forEachActive((p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = p.colorHex;
      if (p.kind === 'LASER') {
        ctx.fillRect(-10, -2, 20, 4);
      } else if (p.kind === 'HARPOON' || p.kind === 'SERA_ARROW') {
        ctx.fillRect(-8, -2, 16, 4);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, combat: ArenaCombatSystem): void {
    combat.floatingTextPool.forEachActive((ft) => {
      const alpha = ft.maxDurationSec > 0 ? Math.max(0, ft.remainSec / ft.maxDurationSec) : 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.colorHex;
      ctx.font = ft.isCrit ? 'bold 14px sans-serif' : 'bold 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.lineWidth = 2.5;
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
    const pulse = Math.min(1, remainSec / 0.5) * (0.28 + 0.06 * Math.sin(elapsedSec * 5));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.72;
    ctx.rotate(elapsedSec * 0.45);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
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
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 1.8;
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
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();

    // 5 cardinal solar diamond nodes
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(253, 224, 71, 0.65)';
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
      for (let i = 0; i < SPREAD_DIRS.length; i++) {
        ctx.save();
        ctx.rotate(SPREAD_DIRS[i]);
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
