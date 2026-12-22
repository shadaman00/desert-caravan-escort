import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetLoader, DIRECTIONAL_UNIT_IDS } from '@/core/AssetLoader';
import { ARENA_MAP_SPECS } from '@/data/arenaMapData';
import { ASSET_MANIFEST } from '@/data/masterData';
import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  SOLO_RESONANCE_SPECS,
  SUPPORT_UNIT_SPECS,
  computeSquadRadarMetrics,
} from '@/data/rosterSynergyData';
import {
  createInitialArenaSaveStateV3,
  sanitizeArenaSaveStateV3,
} from '@/data/saveStore';
import { attachSubjectParticle } from '@/data/tacticalDifferentiatorsData';
import { CHARACTER_ORDER } from '@/data/upgradeItemData';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { ENEMY_WAGON_TARGET_ID, SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

const WORKSPACE_ROOT = resolve(__dirname, '../../..');

describe('v4.2 UX/UI Overhaul, 9-Hero Roster (Bark), Radar Telemetry & Ult Focus', () => {
  it('completes 9-hero balance (Kasim + 2 heroes per SAND/STEEL/OASIS/WIND incl. Bark BREAKER)', () => {
    expect(CHARACTER_ORDER.length).toBe(9);
    expect(ALL_MERCENARY_ORDER.length).toBe(8);
    expect(ALL_MERCENARY_ORDER).toContain('bark');
    expect(SUPPORT_UNIT_SPECS.bark.archetype).toBe('BREAKER');
    expect(SUPPORT_UNIT_SPECS.bark.element).toBe('STEEL');
    expect(SOLO_RESONANCE_SPECS.bark.requiredTurret).toBe('HARPOON');

    const counts: Record<string, number> = { SUN: 0, SAND: 0, STEEL: 0, OASIS: 0, WIND: 0 };
    for (const cid of CHARACTER_ORDER) {
      counts[CHARACTER_ELEMENT_MAP[cid]] += 1;
    }
    expect(counts).toEqual({ SUN: 1, SAND: 2, STEEL: 2, OASIS: 2, WIND: 2 });
  });

  it('computes 5-axis radar telemetry deterministically & reflects swap deltas cleanly', () => {
    const baseMetrics = computeSquadRadarMetrics(['tarek', 'sera', 'zara', 'lili'], {
      armorLv: 1,
      engineLv: 1,
      turretLv: 1,
      equippedTurret: 'HARPOON',
    });
    const offenseMetrics = computeSquadRadarMetrics(['bark', 'sera', 'nadia', 'zara'], {
      armorLv: 1,
      engineLv: 1,
      turretLv: 1,
      equippedTurret: 'HARPOON',
    });

    for (const val of Object.values(baseMetrics)) {
      expect(val).toBeGreaterThanOrEqual(14);
      expect(val).toBeLessThanOrEqual(100);
    }
    expect(offenseMetrics.spd).toBeGreaterThan(baseMetrics.spd);
    expect(offenseMetrics.sup).toBeLessThan(baseMetrics.sup);
  });

  it('migrates legacy v3 save data without bark and drops removed cargo/trophy fields', () => {
    const initial = createInitialArenaSaveStateV3();
    expect(initial.mercenaries.bark.unlocked).toBe(false);
    expect(initial.starTiers.bark).toBe(1);
    expect(initial.squadGear.bark.weaponRarity).toBe('COMMON');

    const legacyRaw = {
      ...initial,
      matchStats: { ...initial.matchStats, highestUnlockedStage: 5 },
      mercenaries: {
        tarek: { level: 3, unlocked: true },
        sera: { level: 2, unlocked: true },
        zara: { level: 2, unlocked: true },
        lili: { level: 2, unlocked: true },
        harun: { level: 1, unlocked: true },
        nadia: { level: 1, unlocked: true },
        aziz: { level: 1, unlocked: true },
      },
      selectedCargo: 'UNSTABLE_POWDER',
      equippedTrophy: 'APOPHIS_CROWN',
    };
    const migrated = sanitizeArenaSaveStateV3(legacyRaw);
    expect(migrated).not.toBeNull();
    expect(migrated?.mercenaries.bark).toEqual({ level: 1, unlocked: true });
    expect((migrated as unknown as Record<string, unknown>).selectedCargo).toBeUndefined();
    expect((migrated as unknown as Record<string, unknown>).equippedTrophy).toBeUndefined();
  });

  it('runs Bark BREAKER AI/skill and triggers Captain Ult focus crosshair + 0.45s pulse decay', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const pw = new WagonController({
      spawnX: 500,
      spawnY: 360,
      engineLv: 2,
      armorLv: 2,
      equippedTurret: 'HARPOON',
    });
    const ew = new WagonController({
      spawnX: 580,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
      isEnemy: true,
    });
    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: 500,
      playerWagonY: 360,
      enemyWagonX: 580,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
      activeSquadIds: ['bark', 'sera', 'zara', 'lili'],
    });
    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, ['bark', 'sera', 'zara', 'lili']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    expect(pw.tryCaptainUltimate()).toBe(true);
    const focusId = combat.triggerCaptainUltFocus(ew.getState(), squad.getUnits(), pw.getState());
    expect(focusId).toBeTruthy();
    expect(combat.getUltFocusTargetId()).toBe(focusId);
    expect(combat.getUltPulseRemainSec()).toBeCloseTo(0.45, 3);

    squad.update(0.1, pw.getState(), ew.getState(), mapSys, 1.0, 0);
    combat.update(0.2, {
      playerWagon: pw,
      enemyWagon: ew,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 0.2,
      synergySystem: synergy,
    });
    expect(combat.getUltPulseRemainSec()).toBeCloseTo(0.25, 3);

    // Clear on manual target or fallback to ENEMY_WAGON_TARGET_ID when units are absent
    combat.clearManualLockTarget();
    const fallbackFocus = combat.triggerCaptainUltFocus(ew.getState(), [], pw.getState());
    expect(fallbackFocus).toBe(ENEMY_WAGON_TARGET_ID);
  });

  it('formats Korean subject particles naturally & preserves 25-asset core contract with Bark files', () => {
    expect(attachSubjectParticle('카심')).toBe('카심이');
    expect(attachSubjectParticle('바르크')).toBe('바르크가');
    expect(attachSubjectParticle('나디아')).toBe('나디아가');
    expect(attachSubjectParticle('하룬')).toBe('하룬이');

    const loader = new AssetLoader();
    expect(loader.getSummary().total).toBe(25);
    expect(ASSET_MANIFEST.length).toBe(25);
    expect(DIRECTIONAL_UNIT_IDS).toContain('bark');

    const manifest = JSON.parse(
      readFileSync(resolve(WORKSPACE_ROOT, 'public/assets/manifest.json'), 'utf-8')
    ) as { available: string[] };
    const barkPaths = [
      'assets/characters/bark.png',
      'assets/units/bark_se.png',
      'assets/units/bark_sw.png',
      'assets/units/bark_ne.png',
      'assets/units/bark_nw.png',
    ];
    for (const rel of barkPaths) {
      expect(manifest.available).toContain(rel);
      expect(existsSync(resolve(WORKSPACE_ROOT, 'public', rel))).toBe(true);
    }
  });
});
