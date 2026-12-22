import { describe, it, expect, beforeEach } from 'vitest';
import {
  ARENA_CANVAS_H,
  ARENA_CANVAS_W,
  ARENA_LAYER1_HEIGHT,
  ARENA_LAYER2_HEIGHT,
  ARENA_LAYER3_HEIGHT,
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  ARENA_VIEWPORT_HEIGHT,
  ARENA_VIEWPORT_WIDTH,
  ARENA_WORLD_HEIGHT,
  ARENA_WORLD_WIDTH,
  WAGON_HITBOX_H,
  WAGON_HITBOX_W,
  getArenaMapByStage,
} from '@/data/arenaMapData';
import {
  CURRENT_SCHEMA_VERSION_V3,
  createArenaSaveStore,
  createInitialArenaSaveStateV3,
  sanitizeArenaSaveStateV3,
} from '@/data/saveStore';
import { ArenaMapSystem, type SlideResult } from '@/systems/ArenaMapSystem';
import {
  WAGON_DASH_COOLDOWN_SEC,
  WAGON_DASH_DURATION_SEC,
  WagonController,
  computeWagonSpeed,
} from '@/systems/WagonController';

describe('PRD v3.0 Phase 1 — Arena Data, Physics & SaveStore', () => {
  it('maintains 960x540 3-zone proportions and symmetric West-vs-East arena specs', () => {
    expect(ARENA_VIEWPORT_WIDTH).toBe(960);
    expect(ARENA_VIEWPORT_HEIGHT).toBe(540);
    expect(ARENA_LAYER1_HEIGHT + ARENA_LAYER2_HEIGHT + ARENA_LAYER3_HEIGHT).toBe(540);
    expect(ARENA_CANVAS_W).toBe(960);
    expect(ARENA_CANVAS_H).toBe(396);

    for (const id of ARENA_MAP_ORDER) {
      const spec = ARENA_MAP_SPECS[id];
      expect(spec.playerSpawn.x + spec.enemySpawn.x).toBe(ARENA_WORLD_WIDTH);
      expect(spec.playerSpawn.y).toBe(ARENA_WORLD_HEIGHT / 2);
      expect(spec.enemySpawn.y).toBe(ARENA_WORLD_HEIGHT / 2);
      expect(spec.centralObjective.x).toBe(ARENA_WORLD_WIDTH / 2);
      expect(spec.centralObjective.y).toBe(ARENA_WORLD_HEIGHT / 2);
      // Obstacles exist in mirrored pairs
      expect(spec.obstacles.length % 2).toBe(0);
    }

    expect(getArenaMapByStage(1).id).toBe('ARENA_OASIS');
    expect(getArenaMapByStage(2).id).toBe('ARENA_CANYON');
    expect(getArenaMapByStage(3).id).toBe('ARENA_OASIS');
    expect(getArenaMapByStage(5).id).toBe('ARENA_TEMPLE');
    expect(getArenaMapByStage(6).id).toBe('ARENA_OASIS');
    expect(getArenaMapByStage(10).id).toBe('ARENA_TEMPLE');
  });

  it('computes PRD v3.0 wagon speed and terrain modifiers accurately', () => {
    expect(computeWagonSpeed(1, 1.0, 1.0)).toBe(108);
    expect(computeWagonSpeed(6, 1.0, 1.0)).toBe(120.5);
    expect(computeWagonSpeed(1, 0.65, 1.0)).toBeCloseTo(70.2, 2);
    expect(computeWagonSpeed(1, 1.15, 2.0)).toBeCloseTo(248.4, 2);

    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    expect(mapSys.getTerrainZoneAt(180, 360)).toBe('SAND_FLAT');
    expect(mapSys.getTerrainSpeedMultiplier(180, 360)).toBe(1.0);
    expect(mapSys.getTerrainZoneAt(640, 360)).toBe('WATER_STREAM');
    expect(mapSys.getTerrainSpeedMultiplier(640, 360)).toBe(1.15);
    expect(mapSys.getTerrainZoneAt(420, 280)).toBe('QUICKSAND');
    expect(mapSys.getTerrainSpeedMultiplier(420, 280)).toBe(0.65);
  });

  it('resolves AABB obstacle slide collisions and boundary clamping', () => {
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const out: SlideResult = { x: 0, y: 0, vx: 0, vy: 0, collided: false };
    const halfW = WAGON_HITBOX_W / 2;
    const halfH = WAGON_HITBOX_H / 2;

    // Boundary clamp
    mapSys.resolveRectSlide(-50, 900, halfW, halfH, -100, 100, out);
    expect(out.x).toBe(halfW);
    expect(out.y).toBe(ARENA_WORLD_HEIGHT - halfH);
    expect(out.vx).toBe(0);
    expect(out.vy).toBe(0);
    expect(out.collided).toBe(true);

    // Obstacle oasis_palm_nw sits at (320, 170, 64x64) -> center (352, 202), right edge = 384.
    // Push wagon into left side while keeping vertical velocity intact -> should slide along Y!
    mapSys.resolveRectSlide(315, 202, halfW, halfH, 80, 90, out);
    expect(out.collided).toBe(true);
    expect(out.x).toBeLessThanOrEqual(320 - halfW);
    expect(out.vx).toBe(0);
    expect(out.vy).toBe(90);

    // Camera clamp inside 1280x720 for 960x396 viewport
    const cam = { x: 0, y: 0 };
    ArenaMapSystem.clampCamera(180, 360, cam);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(360 - 198);
    ArenaMapSystem.clampCamera(1250, 700, cam);
    expect(cam.x).toBe(320);
    expect(cam.y).toBe(324);
  });

  it('steers wagon 360 degrees with inertia, dash cooldown, and ultimate', () => {
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const wagon = new WagonController({
      spawnX: 180,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });

    // Step diagonal NE (1, -1) over 0.5s
    for (let i = 0; i < 10; i++) {
      wagon.update(0.05, 1, -1, mapSys);
    }
    const afterMove = wagon.getState();
    expect(afterMove.x).toBeGreaterThan(180);
    expect(afterMove.y).toBeLessThan(360);
    expect(afterMove.headingRad).toBeCloseTo(-Math.PI / 4, 1);

    // Dash triggers 2.0x boost & 5.0s cooldown lock
    expect(wagon.tryDash(1, 0)).toBe(true);
    expect(wagon.tryDash(1, 0)).toBe(false);
    wagon.update(0.05, 1, 0, mapSys);
    expect(wagon.getState().dashRemainSec).toBeCloseTo(WAGON_DASH_DURATION_SEC - 0.05, 2);
    expect(wagon.getState().dashCooldownSec).toBeCloseTo(WAGON_DASH_COOLDOWN_SEC - 0.05, 2);

    // Ultimate activates and enters cooldown
    expect(wagon.tryCaptainUltimate()).toBe(true);
    expect(wagon.tryCaptainUltimate()).toBe(false);
    expect(wagon.getState().ultActiveSec).toBeGreaterThan(0);
  });

  describe('ArenaSaveStore v3.0.0', () => {
    beforeEach(() => {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.clear();
      }
    });

    it('rejects non-3.0.0 schemas and initializes clean ArenaSaveStateV3 defaults', () => {
      expect(sanitizeArenaSaveStateV3({ schemaVersion: '2.0.0' })).toBeNull();
      const fresh = createInitialArenaSaveStateV3();
      expect(fresh.schemaVersion).toBe(CURRENT_SCHEMA_VERSION_V3);
      expect(fresh.wagon.equippedTurret).toBe('HARPOON');
      expect(fresh.mercenaries.tarek.unlocked).toBe(true);
    });

    it('cycles wagon turrets and switches map selection cleanly', () => {
      const init = createInitialArenaSaveStateV3();
      init.wagon.unlockedTurrets = ['HARPOON', 'LASER', 'MORTAR'];
      const store = createArenaSaveStore(init);
      expect(store.getState().wagon.equippedTurret).toBe('HARPOON');
      expect(store.getState().cycleWagonTurret()).toBe('LASER');
      expect(store.getState().cycleWagonTurret()).toBe('MORTAR');
      expect(store.getState().cycleWagonTurret()).toBe('HARPOON');

      store.getState().setSelectedMapId('ARENA_TEMPLE');
      expect(store.getState().selectedMapId).toBe('ARENA_TEMPLE');
    });
  });
});
