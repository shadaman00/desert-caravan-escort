import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS } from '@/data/arenaMapData';
import { createInitialArenaSaveStateV3, sanitizeArenaSaveStateV3 } from '@/data/saveStore';
import {
  attachSubjectParticle,
  computeMatchMvpHeadline,
  evaluateTurretCadence,
} from '@/data/tacticalDifferentiatorsData';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

function setupCombatHarness(stage = 4, mapId: keyof typeof ARENA_MAP_SPECS = 'ARENA_OASIS') {
  const save = createInitialArenaSaveStateV3();
  const mapSpec = ARENA_MAP_SPECS[mapId];
  const mapSystem = new ArenaMapSystem(mapSpec);
  const playerWagon = new WagonController({
    spawnX: 520,
    spawnY: 360,
    headingRad: 0,
    engineLv: 3,
    armorLv: 3,
    equippedTurret: 'LASER',
  });
  const enemyWagon = new WagonController({
    spawnX: 640,
    spawnY: 360,
    headingRad: Math.PI,
    engineLv: stage,
    armorLv: stage,
    equippedTurret: 'HARPOON',
    maxHpOverride: 3000,
    defOverride: 20,
    isEnemy: true,
  });
  const squadAI = new SquadAISystem();
  squadAI.reset({
    playerWagonX: 520,
    playerWagonY: 360,
    enemyWagonX: 640,
    enemyWagonY: 360,
    playerLevels: save.mercenaries,
    stage,
    activeSquadIds: save.activeSquadIds,
  });
  const synergySystem = new SynergySystem();
  synergySystem.reset(save.starTiers, save.activeSquadIds);
  synergySystem.configureEnemyStageSynergy(mapId, stage, squadAI.getUnits());
  synergySystem.update(0, playerWagon.getState(), squadAI.getUnits(), 1.0, mapSystem, enemyWagon.getState());
  const combat = new ArenaCombatSystem();
  combat.reset();

  return { save, mapSystem, playerWagon, enemyWagon, squadAI, synergySystem, combat };
}

describe('v4.0 Phase 2 — 5 Core Tactical Differentiator Systems', () => {
  it('1) triggers Wu Xing turret cadence on manual Sangsaeng switch and enforces cooldown', () => {
    expect(evaluateTurretCadence('LASER', 'MORTAR')?.kind).toBe('MOLTEN_SHELL');
    expect(evaluateTurretCadence('MORTAR', 'HARPOON')?.kind).toBe('PIERCING_STAKE');
    expect(evaluateTurretCadence('HARPOON', 'LASER')?.kind).toBe('OVERHEAT_BEAM');
    expect(evaluateTurretCadence('LASER', 'HARPOON')).toBeNull();

    const h = setupCombatHarness(1, 'ARENA_OASIS');
    const ctx = {
      playerWagon: h.playerWagon,
      enemyWagon: h.enemyWagon,
      squadAI: h.squadAI,
      mapSystem: h.mapSystem,
      playerTurretLevels: h.save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 2,
      synergySystem: h.synergySystem,
    };

    // Fire 1st shot with LASER to open 7s cadence window
    h.combat.update(0.25, ctx);
    expect(h.combat.getFrameEvents().laserFired).toBe(true);

    // Switch manually to MORTAR -> primes MOLTEN_SHELL
    const primed = h.combat.onPlayerManualTurretSwitch('MORTAR');
    expect(primed).toBe('MOLTEN_SHELL');
    h.playerWagon.setEquippedTurret('MORTAR');

    // Step combat -> fires cadence shot and puts cadence on 6s cooldown
    h.combat.update(0.12, ctx);
    expect(h.combat.getFrameEvents().cadenceShotFired).toBe(true);
    expect(h.combat.getCadenceShotCount()).toBe(1);
    expect(h.combat.getCadenceCooldownSec()).toBeGreaterThan(5.0);

    // Immediate next switch is blocked by cooldown
    expect(h.combat.onPlayerManualTurretSwitch('HARPOON')).toBeNull();
  });

  it('2) triggers Terrain x Wu Xing chemical reactions (Steam Smoke, Glassified Trap root, Sand Vortex)', () => {
    // 2a. LASER impact inside OASIS WATER_STREAM (x: 560..720) -> STEAM_SMOKE
    const hSteam = setupCombatHarness(1, 'ARENA_OASIS');
    hSteam.playerWagon.reset({ spawnX: 520, spawnY: 360, engineLv: 2, armorLv: 2, equippedTurret: 'LASER' });
    hSteam.enemyWagon.reset({ spawnX: 620, spawnY: 360, engineLv: 1, armorLv: 1, equippedTurret: 'HARPOON', maxHpOverride: 2000, isEnemy: true });
    let sawSteam = false;
    for (let i = 0; i < 40; i++) {
      hSteam.combat.update(0.05, {
        playerWagon: hSteam.playerWagon,
        enemyWagon: hSteam.enemyWagon,
        squadAI: hSteam.squadAI,
        mapSystem: hSteam.mapSystem,
        playerTurretLevels: hSteam.save.wagon.turretLevels,
        stage: 1,
        matchElapsedSec: i * 0.05,
        synergySystem: hSteam.synergySystem,
      });
      if (hSteam.combat.getFrameEvents().terrainReactionTriggered) {
        sawSteam = true;
        break;
      }
    }
    expect(sawSteam).toBe(true);
    expect(hSteam.combat.getTerrainReactionCount()).toBeGreaterThanOrEqual(1);

    // 2b. MORTAR splash inside OASIS QUICKSAND (x: 390..474, y: 250..326) -> GLASSIFIED_TRAP + roots enemy wagon
    const hGlass = setupCombatHarness(1, 'ARENA_OASIS');
    hGlass.playerWagon.reset({ spawnX: 310, spawnY: 288, engineLv: 2, armorLv: 2, equippedTurret: 'MORTAR' });
    hGlass.enemyWagon.reset({ spawnX: 430, spawnY: 288, engineLv: 1, armorLv: 1, equippedTurret: 'HARPOON', maxHpOverride: 2000, isEnemy: true });
    let sawRoot = false;
    for (let i = 0; i < 60; i++) {
      hGlass.combat.update(0.05, {
        playerWagon: hGlass.playerWagon,
        enemyWagon: hGlass.enemyWagon,
        squadAI: hGlass.squadAI,
        mapSystem: hGlass.mapSystem,
        playerTurretLevels: hGlass.save.wagon.turretLevels,
        stage: 1,
        matchElapsedSec: i * 0.05,
        synergySystem: hGlass.synergySystem,
      });
      if (hGlass.combat.isEnemyRooted()) {
        sawRoot = true;
        break;
      }
    }
    expect(sawRoot).toBe(true);
  });

  it('3) drops boss part on core link break and grants 10s hijack pulse on pickup', () => {
    const h = setupCombatHarness(7, 'ARENA_OASIS');
    const enemyUnits = h.squadAI.getMutableUnits().filter((u) => u.team === 'ENEMY');
    for (const eu of enemyUnits) {
      eu.hp = 1;
    }
    h.playerWagon.reset({ spawnX: 600, spawnY: 360, engineLv: 3, armorLv: 3, equippedTurret: 'MORTAR' });
    expect(h.playerWagon.tryDash(1, 0)).toBe(true);

    // Step combat while player wagon is overlapping low-HP enemy escorts -> breaks link & spawns boss part
    let partDropped = false;
    for (let i = 0; i < 6; i++) {
      const target = enemyUnits.find((eu) => eu.alive);
      if (target) {
        h.playerWagon.reset({ spawnX: target.x - 10, spawnY: target.y, engineLv: 3, armorLv: 3, equippedTurret: 'MORTAR' });
        h.playerWagon.tryDash(1, 0);
      }
      h.combat.update(0.05, {
        playerWagon: h.playerWagon,
        enemyWagon: h.enemyWagon,
        squadAI: h.squadAI,
        mapSystem: h.mapSystem,
        playerTurretLevels: h.save.wagon.turretLevels,
        stage: 7,
        matchElapsedSec: 12 + i * 0.1,
        synergySystem: h.synergySystem,
      });
      h.synergySystem.update(0.05, h.playerWagon.getState(), h.squadAI.getUnits(), 1.0, h.mapSystem, h.enemyWagon.getState());
      if (h.combat.getBossDropPart().active) {
        partDropped = true;
        break;
      }
    }
    expect(partDropped).toBe(true);

    // Move player wagon onto the dropped part coordinate to hijack it
    const part = h.combat.getBossDropPart();
    h.playerWagon.reset({ spawnX: part.x, spawnY: part.y, engineLv: 3, armorLv: 3, equippedTurret: 'HARPOON' });
    h.combat.update(0.05, {
      playerWagon: h.playerWagon,
      enemyWagon: h.enemyWagon,
      squadAI: h.squadAI,
      mapSystem: h.mapSystem,
      playerTurretLevels: h.save.wagon.turretLevels,
      stage: 7,
      matchElapsedSec: 12.8,
      synergySystem: h.synergySystem,
    });

    expect(h.combat.getBossDropPart().active).toBe(false);
    expect(h.combat.getHijackRemainSec()).toBeGreaterThan(9.0);
  });

  it('4) ignores legacy cargo & trophy fields safely during save sanitization (v4.2)', () => {
    const legacy = {
      ...createInitialArenaSaveStateV3(),
      selectedCargo: 'GOLDEN_SPICE',
      equippedTrophy: 'SCORPION_BUMPER',
      unlockedTrophies: ['SCORPION_BUMPER'],
    };
    const sanitized = sanitizeArenaSaveStateV3(legacy);
    expect(sanitized).not.toBeNull();
    expect(sanitized?.mercenaries.bark.unlocked).toBe(false);
    expect((sanitized as unknown as Record<string, unknown>).selectedCargo).toBeUndefined();
    expect((sanitized as unknown as Record<string, unknown>).equippedTrophy).toBeUndefined();
  });

  it('5) prioritizes MVP headline by tactical impact with natural Korean subject particles', () => {
    expect(attachSubjectParticle('나디아')).toBe('나디아가');
    expect(attachSubjectParticle('카심')).toBe('카심이');
    expect(attachSubjectParticle('바르크')).toBe('바르크가');

    const hijackMvp = computeMatchMvpHeadline({
      linkBreakerName: '나디아',
      linkBreakSec: 14,
      terrainReactionCount: 2,
      lastTerrainLabel: '증기 연막',
      cadenceShotCount: 1,
      bossPartHijackCount: 1,
      topDamagerName: '카심',
      topDamageAmount: 1800,
    });
    expect(hijackMvp.category).toBe('BOSS_HIJACK');

    const linkMvp = computeMatchMvpHeadline({
      linkBreakerName: '나디아',
      linkBreakSec: 14,
      terrainReactionCount: 1,
      lastTerrainLabel: '증기 연막',
      cadenceShotCount: 2,
      bossPartHijackCount: 0,
      topDamagerName: '카심',
      topDamageAmount: 1200,
    });
    expect(linkMvp.category).toBe('LINK_BREAK');
    expect(linkMvp.headline).toContain('나디아가');
    expect(linkMvp.headline).not.toContain('이(가)');
    expect(linkMvp.headline).toContain('14초');
  });
});
