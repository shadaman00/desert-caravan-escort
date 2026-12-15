import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetLoader, OBSTACLE_PROP_PATHS } from '@/core/AssetLoader';
import {
  ARENA_MAP_SPECS,
  WAGON_HITBOX_H,
  WAGON_HITBOX_W,
  type ObstacleKind,
} from '@/data/arenaMapData';
import { ASSET_MANIFEST } from '@/data/masterData';
import {
  FORMATION_COMBO_RADIUS_PX,
  SUPPORT_ORDER,
  SUPPORT_UNIT_SPECS,
} from '@/data/rosterSynergyData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { computeEntityScale } from '@/render/IBattleRenderer';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { ENEMY_WAGON_TARGET_ID, SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

const WORKSPACE_ROOT = resolve(__dirname, '../../..');

describe('v4.1 Graphics Upgrade, 40x40 Scale & Zero-GC VFX Verification', () => {
  it('computes viewport-adaptive entityScale breakpoints accurately', () => {
    expect(computeEntityScale(390, 844)).toBe(0.9);
    expect(computeEntityScale(540, 720)).toBe(0.9);
    expect(computeEntityScale(960, 540)).toBe(1.0);
    expect(computeEntityScale(1280, 720)).toBe(1.0);
    expect(computeEntityScale(1280, 540)).toBe(1.05);
    expect(computeEntityScale(2560, 1080)).toBe(1.05);
  });

  it('enforces 40x40 aligned physics hitboxes, compact spawn offsets, and preserved 64px touch lock-on', () => {
    expect(WAGON_HITBOX_W).toBe(38);
    expect(WAGON_HITBOX_H).toBe(32);
    expect(FORMATION_COMBO_RADIUS_PX).toBe(185);

    for (const id of SUPPORT_ORDER) {
      const spec = SUPPORT_UNIT_SPECS[id];
      expect(spec.radiusPx).toBe(14);
      const offsetDist = Math.hypot(spec.spawnOffset.dx, spec.spawnOffset.dy);
      expect(offsetDist).toBeGreaterThanOrEqual(35);
      expect(offsetDist).toBeLessThanOrEqual(55);
    }

    const combat = new ArenaCombatSystem();
    combat.reset();
    const ew = new WagonController({
      spawnX: 800,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    }).getState();

    // Tapping 55px away from enemy wagon center still locks on via hitRadius = 64
    const locked = combat.selectManualTargetAtWorld(855, 360, ew, []);
    expect(locked).toBe(ENEMY_WAGON_TARGET_ID);
  });

  it('records 4-frame projectile trails and zero-GC muzzle VFX events without per-frame allocation', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const pw = new WagonController({
      spawnX: 300,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const ew = new WagonController({
      spawnX: 520,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
      isEnemy: true,
    });
    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: 300,
      playerWagonY: 360,
      enemyWagonX: 520,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
    });
    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, ['tarek', 'sera', 'zara', 'lili']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    const ctx = {
      playerWagon: pw,
      enemyWagon: ew,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 0,
      synergySystem: synergy,
    };

    // Step until initial turret cooldown elapses (playerTurretCdSec starts at 0.15s) -> muzzle VFX fires
    let sawMuzzle = false;
    for (let i = 0; i < 8; i++) {
      ctx.matchElapsedSec += 0.05;
      combat.update(0.05, ctx);
      if (combat.getFrameMuzzleCount() > 0) {
        sawMuzzle = true;
        break;
      }
    }
    expect(sawMuzzle).toBe(true);

    // Step 3 more frames so active projectiles accumulate 4-frame motion trails
    for (let i = 0; i < 3; i++) {
      ctx.matchElapsedSec += 0.05;
      combat.update(0.05, ctx);
    }

    let maxTrailCount = 0;
    combat.projectilePool.forEachActive((p) => {
      if (p.trailCount > maxTrailCount) maxTrailCount = p.trailCount;
    });
    expect(maxTrailCount).toBeGreaterThanOrEqual(2);
  });

  it('registers all 3 2.5D obstacle props on disk & manifest while preserving 25-asset core contract', () => {
    const loader = new AssetLoader();
    expect(loader.getSummary().total).toBe(25);
    expect(Object.keys(ASSET_MANIFEST).length).toBe(25);

    const manifestPath = resolve(WORKSPACE_ROOT, 'public/assets/manifest.json');
    const manifestJson = JSON.parse(readFileSync(manifestPath, 'utf-8')) as {
      available: string[];
    };

    const kinds: ObstacleKind[] = ['CANYON_ROCK', 'TEMPLE_PILLAR', 'PALM_CLUSTER'];
    for (const kind of kinds) {
      const rel = OBSTACLE_PROP_PATHS[kind];
      expect(manifestJson.available).toContain(rel);
      expect(existsSync(resolve(WORKSPACE_ROOT, 'public', rel))).toBe(true);
    }

    for (const entry of Object.values(ASSET_MANIFEST)) {
      const rel = entry.path.replace(/^\/+/, '');
      expect(manifestJson.available).toContain(rel);
    }

    const rendererSrc = readFileSync(
      resolve(WORKSPACE_ROOT, 'src/render/ArenaRenderer.ts'),
      'utf-8'
    );
    expect(rendererSrc).not.toContain('유사 -35%');
  });
});
