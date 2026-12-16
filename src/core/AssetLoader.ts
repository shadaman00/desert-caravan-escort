import type { ArenaMapId, ObstacleKind } from '@/data/arenaMapData';
import { ASSET_MANIFEST, type AssetKey, type TurretId } from '@/data/masterData';
import { isTiledMapData, type TiledMapData } from '@/data/tiledMapTypes';

export type AssetLoadStatus = 'idle' | 'loading' | 'loaded' | 'missing';
export type FacingDir4 = 'se' | 'sw' | 'ne' | 'nw';
export type DirectionalUnitId =
  | 'sandwalker'
  | 'enemy_carriage'
  | 'kasim'
  | 'tarek'
  | 'sera'
  | 'zara'
  | 'lili'
  | 'bark'
  | 'sand_raider';

export const FACING_DIRS: readonly FacingDir4[] = ['se', 'sw', 'ne', 'nw'];
export const DIRECTIONAL_UNIT_IDS: readonly DirectionalUnitId[] = [
  'sandwalker',
  'enemy_carriage',
  'kasim',
  'tarek',
  'sera',
  'zara',
  'lili',
  'bark',
  'sand_raider',
];

export const TURRET_MODULE_PATHS: Record<TurretId, string> = {
  TUR_01: 'assets/units/turret_harpoon.png',
  TUR_02: 'assets/units/turret_laser.png',
  TUR_03: 'assets/units/turret_mortar.png',
};

const TURRET_FALLBACK_KEY_BY_ID: Record<TurretId, AssetKey> = {
  TUR_01: 'TURRET_HARPOON',
  TUR_02: 'TURRET_LASER',
  TUR_03: 'TURRET_MORTAR',
};

export const TILED_TILESET_PATH = 'assets/maps/desert_tileset.png';

export const TILED_MAP_PATHS: Record<ArenaMapId, string> = {
  ARENA_OASIS: 'assets/maps/arena_oasis.json',
  ARENA_CANYON: 'assets/maps/arena_canyon.json',
  ARENA_TEMPLE: 'assets/maps/arena_temple.json',
};

const TURRET_IDS: readonly TurretId[] = ['TUR_01', 'TUR_02', 'TUR_03'];
const TILED_MAP_IDS: readonly ArenaMapId[] = ['ARENA_OASIS', 'ARENA_CANYON', 'ARENA_TEMPLE'];
const OPTIONAL_VFX_NAMES = ['vfx_focus_lock', 'vfx_link_break', 'vfx_oheng_burst'] as const;

export const OBSTACLE_PROP_PATHS: Record<ObstacleKind, string> = {
  CANYON_ROCK: 'assets/props/prop_canyon_rock.png',
  TEMPLE_PILLAR: 'assets/props/prop_temple_pillar.png',
  PALM_CLUSTER: 'assets/props/prop_palm_cluster.png',
};
const OBSTACLE_PROP_KINDS: readonly ObstacleKind[] = ['CANYON_ROCK', 'TEMPLE_PILLAR', 'PALM_CLUSTER'];

export interface AssetLoadSummary {
  total: number;
  loaded: number;
  missing: number;
}

export interface ExtendedAssetLoadSummary {
  directionalUnitsLoaded: number;
  directionalUnitsTotal: number;
  turretsLoaded: number;
  turretsTotal: number;
  tiledTilesetLoaded: boolean;
  tiledMapsLoaded: number;
  tiledMapsTotal: number;
  totalLoaded: number;
  totalExpected: number;
}

function isValidLoadedImage(img: HTMLImageElement | undefined | null): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

function loadImageUrl(src: string): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = src;
  });
}

/**
 * Non-blocking image manifest loader for `public/assets/*` plus extended 4-direction sprites,
 * cel-shaded turret modules, and Tiled map/tileset assets.
 * Uses `public/assets/manifest.json` when probing in browsers so absent optional assets
 * fall back cleanly with zero 404 console noise.
 */
export class AssetLoader {
  private readonly images = new Map<AssetKey, HTMLImageElement>();
  private readonly statuses = new Map<AssetKey, AssetLoadStatus>();
  private readonly extraCharacterImages = new Map<string, HTMLImageElement>();
  private readonly directionalImages = new Map<string, HTMLImageElement>();
  private readonly turretModuleImages = new Map<TurretId, HTMLImageElement>();
  private readonly optionalVfxImages = new Map<string, HTMLImageElement>();
  private readonly propImages = new Map<ObstacleKind, HTMLImageElement>();
  private tiledTilesetImage: HTMLImageElement | null = null;
  private readonly tiledMaps = new Map<ArenaMapId, TiledMapData>();

  constructor() {
    for (let i = 0; i < ASSET_MANIFEST.length; i++) {
      this.statuses.set(ASSET_MANIFEST[i].key, 'idle');
    }
  }

  public getStatus(key: AssetKey): AssetLoadStatus {
    return this.statuses.get(key) ?? 'missing';
  }

  public getImage(key: AssetKey): HTMLImageElement | null {
    if (this.statuses.get(key) !== 'loaded') return null;
    const img = this.images.get(key);
    return isValidLoadedImage(img) ? img : null;
  }

  public getExtraCharacterImage(charId: string): HTMLImageElement | null {
    const img = this.extraCharacterImages.get(charId);
    return isValidLoadedImage(img) ? img : null;
  }

  public getDirectionalImage(
    unitId: DirectionalUnitId | string,
    dir: FacingDir4
  ): HTMLImageElement | null {
    const img = this.directionalImages.get(`${unitId}_${dir}`);
    return isValidLoadedImage(img) ? img : null;
  }

  public getTurretModuleImage(turretId: TurretId): HTMLImageElement | null {
    const modImg = this.turretModuleImages.get(turretId);
    if (isValidLoadedImage(modImg)) {
      return modImg;
    }
    return this.getImage(TURRET_FALLBACK_KEY_BY_ID[turretId]);
  }

  public getTiledTilesetImage(): HTMLImageElement | null {
    return isValidLoadedImage(this.tiledTilesetImage) ? this.tiledTilesetImage : null;
  }

  public getTiledMap(mapId: ArenaMapId): TiledMapData | null {
    return this.tiledMaps.get(mapId) ?? null;
  }

  public getOptionalVfxImage(name: string): HTMLImageElement | null {
    const img = this.optionalVfxImages.get(name);
    return isValidLoadedImage(img) ? img : null;
  }

  public getPropImage(kind: ObstacleKind): HTMLImageElement | null {
    const img = this.propImages.get(kind);
    return isValidLoadedImage(img) ? img : null;
  }

  public getSummary(): AssetLoadSummary {
    let loaded = 0;
    let missing = 0;
    for (let i = 0; i < ASSET_MANIFEST.length; i++) {
      const st = this.statuses.get(ASSET_MANIFEST[i].key);
      if (st === 'loaded') loaded += 1;
      else if (st === 'missing') missing += 1;
    }
    return {
      total: ASSET_MANIFEST.length,
      loaded,
      missing,
    };
  }

  public getExtendedSummary(): ExtendedAssetLoadSummary {
    const directionalUnitsTotal = DIRECTIONAL_UNIT_IDS.length * FACING_DIRS.length;
    let directionalUnitsLoaded = 0;

    for (let i = 0; i < DIRECTIONAL_UNIT_IDS.length; i++) {
      const unitId = DIRECTIONAL_UNIT_IDS[i];
      for (let d = 0; d < FACING_DIRS.length; d++) {
        if (this.getDirectionalImage(unitId, FACING_DIRS[d]) !== null) {
          directionalUnitsLoaded += 1;
        }
      }
    }

    const turretsTotal = TURRET_IDS.length;
    let turretsLoaded = 0;
    for (let i = 0; i < TURRET_IDS.length; i++) {
      if (isValidLoadedImage(this.turretModuleImages.get(TURRET_IDS[i]))) {
        turretsLoaded += 1;
      }
    }

    const tiledTilesetLoaded = this.getTiledTilesetImage() !== null;
    const tiledMapsTotal = TILED_MAP_IDS.length;
    let tiledMapsLoaded = 0;
    for (let i = 0; i < TILED_MAP_IDS.length; i++) {
      if (this.tiledMaps.has(TILED_MAP_IDS[i])) {
        tiledMapsLoaded += 1;
      }
    }

    const totalExpected = directionalUnitsTotal + turretsTotal + 1 + tiledMapsTotal;
    const totalLoaded =
      directionalUnitsLoaded + turretsLoaded + (tiledTilesetLoaded ? 1 : 0) + tiledMapsLoaded;

    return {
      directionalUnitsLoaded,
      directionalUnitsTotal,
      turretsLoaded,
      turretsTotal,
      tiledTilesetLoaded,
      tiledMapsLoaded,
      tiledMapsTotal,
      totalLoaded,
      totalExpected,
    };
  }

  public async preloadAll(opts?: { probeAssets?: boolean }): Promise<AssetLoadSummary> {
    if (typeof Image === 'undefined' || opts?.probeAssets === false) {
      for (let i = 0; i < ASSET_MANIFEST.length; i++) {
        this.statuses.set(ASSET_MANIFEST[i].key, 'missing');
      }
      return this.getSummary();
    }

    const baseUrl =
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL
        ? (import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL
        : './';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

    let availableSet: Set<string> | null = null;
    if (typeof fetch === 'function') {
      try {
        const res = await fetch(`${cleanBase}assets/manifest.json`);
        if (res.ok) {
          const json = (await res.json()) as { available?: unknown };
          if (Array.isArray(json.available)) {
            availableSet = new Set(
              json.available.filter((p): p is string => typeof p === 'string')
            );
          }
        }
      } catch {
        availableSet = new Set<string>();
      }
    }

    const isAvailable = (relPath: string): boolean =>
      availableSet === null || availableSet.has(relPath);

    const tasks: Promise<void>[] = [];

    if (isAvailable('assets/characters/bark.png')) {
      tasks.push(
        loadImageUrl(`${cleanBase}assets/characters/bark.png`).then((img) => {
          if (img) {
            this.extraCharacterImages.set('bark', img);
          }
        })
      );
    }

    for (let i = 0; i < ASSET_MANIFEST.length; i++) {
      const entry = ASSET_MANIFEST[i];
      if (!isAvailable(entry.path)) {
        this.statuses.set(entry.key, 'missing');
        continue;
      }
      this.statuses.set(entry.key, 'loading');
      tasks.push(
        loadImageUrl(`${cleanBase}${entry.path}`).then((img) => {
          if (img) {
            this.images.set(entry.key, img);
            this.statuses.set(entry.key, 'loaded');
          } else {
            this.statuses.set(entry.key, 'missing');
          }
        })
      );
    }

    if (isAvailable('assets/characters/bark.png')) {
      tasks.push(
        loadImageUrl(`${cleanBase}assets/characters/bark.png`).then((img) => {
          if (img) {
            this.extraCharacterImages.set('bark', img);
          }
        })
      );
    }

    for (let i = 0; i < DIRECTIONAL_UNIT_IDS.length; i++) {
      const unitId = DIRECTIONAL_UNIT_IDS[i];
      for (let d = 0; d < FACING_DIRS.length; d++) {
        const dir = FACING_DIRS[d];
        const mapKey = `${unitId}_${dir}`;
        const relPath = `assets/units/${mapKey}.png`;
        if (!isAvailable(relPath)) continue;
        tasks.push(
          loadImageUrl(`${cleanBase}${relPath}`).then((img) => {
            if (img) {
              this.directionalImages.set(mapKey, img);
            }
          })
        );
      }
    }

    for (let i = 0; i < TURRET_IDS.length; i++) {
      const turretId = TURRET_IDS[i];
      const relPath = TURRET_MODULE_PATHS[turretId];
      if (!isAvailable(relPath)) continue;
      tasks.push(
        loadImageUrl(`${cleanBase}${relPath}`).then((img) => {
          if (img) {
            this.turretModuleImages.set(turretId, img);
          }
        })
      );
    }

    if (isAvailable(TILED_TILESET_PATH)) {
      tasks.push(
        loadImageUrl(`${cleanBase}${TILED_TILESET_PATH}`).then((img) => {
          if (img) {
            this.tiledTilesetImage = img;
          }
        })
      );
    }

    for (let i = 0; i < OPTIONAL_VFX_NAMES.length; i++) {
      const vfxName = OPTIONAL_VFX_NAMES[i];
      const relPath = `assets/vfx/${vfxName}.png`;
      if (!isAvailable(relPath)) continue;
      tasks.push(
        loadImageUrl(`${cleanBase}${relPath}`).then((img) => {
          if (img) {
            this.optionalVfxImages.set(vfxName, img);
          }
        })
      );
    }

    for (let i = 0; i < OBSTACLE_PROP_KINDS.length; i++) {
      const kind = OBSTACLE_PROP_KINDS[i];
      const relPath = OBSTACLE_PROP_PATHS[kind];
      if (!isAvailable(relPath)) continue;
      tasks.push(
        loadImageUrl(`${cleanBase}${relPath}`).then((img) => {
          if (img) {
            this.propImages.set(kind, img);
          }
        })
      );
    }

    if (typeof fetch === 'function') {
      for (let i = 0; i < TILED_MAP_IDS.length; i++) {
        const mapId = TILED_MAP_IDS[i];
        const relPath = TILED_MAP_PATHS[mapId];
        if (!isAvailable(relPath)) continue;
        tasks.push(
          fetch(`${cleanBase}${relPath}`)
            .then(async (res) => {
              if (!res.ok) return;
              const json: unknown = await res.json();
              if (isTiledMapData(json)) {
                this.tiledMaps.set(mapId, json);
              }
            })
            .catch(() => undefined)
        );
      }
    }

    await Promise.all(tasks);

    return this.getSummary();
  }
}
