import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

describe('HUD Minimalism & Diegetic AI/VFX 연동 검증', () => {
  it('immediately recalculates player AI targets within 0.05s on stance switch (CHARGE / ESCORT / SPREAD)', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);
    const playerWagon = new WagonController({
      spawnX: 300,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: 900,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });

    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: 300,
      playerWagonY: 360,
      enemyWagonX: 900,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
    });

    // 1. Switch to CHARGE -> immediate stanceBoostRemainSec = 0.8 + frontline aggressive desiredX
    squad.onPlayerStanceChanged('CHARGE', playerWagon.getState(), enemyWagon.getState());
    const pTarek = squad.getUnitById('player_tarek')!;
    const pSera = squad.getUnitById('player_sera')!;
    const pLili = squad.getUnitById('player_lili')!;
    expect(pTarek.stanceBoostRemainSec).toBeCloseTo(0.8, 2);
    expect(pTarek.desiredX).toBeGreaterThan(380);

    // Step 0.05s -> immediate positive Eastward velocity
    squad.update(0.05, playerWagon.getState(), enemyWagon.getState(), mapSys, 1.0, 0, {
      playerStance: 'CHARGE',
    });
    expect(pTarek.vx).toBeGreaterThan(20);

    // 2. Switch to SPREAD -> Sera & Lili move to opposite vertical flanks away from center line
    squad.onPlayerStanceChanged('SPREAD', playerWagon.getState(), enemyWagon.getState());
    expect(Math.abs(pSera.desiredY - pLili.desiredY)).toBeGreaterThan(90);

    // 3. Switch to ESCORT -> player units anchor within 110px around player wagon
    squad.onPlayerStanceChanged('ESCORT', playerWagon.getState(), enemyWagon.getState());
    for (const u of squad.getUnits()) {
      if (u.team !== 'PLAYER') continue;
      const distToWagon = Math.hypot(u.desiredX - 300, u.desiredY - 360);
      expect(distToWagon).toBeLessThanOrEqual(112);
    }
  });

  it('spawns emerald HealOrbVfx, Tarek ShieldBlockWaveVfx, and 0.6s Synergy beams without text clutter', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);
    const playerWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: ENEMY_SPAWN.x,
      spawnY: ENEMY_SPAWN.y,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    playerWagon.takeDamage(250);

    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: ENEMY_SPAWN.x,
      enemyWagonY: ENEMY_SPAWN.y,
      playerLevels: save.mercenaries,
      stage: 1,
    });
    const pTarek = squad.getUnitById('player_tarek')!;
    const pLili = squad.getUnitById('player_lili')!;
    const eTarek = squad.getUnitById('enemy_tarek')!;

    // Trigger Tarek Shockwave + Lili Heal Wave in range
    pTarek.skillTimerSec = 0;
    pLili.skillTimerSec = 0;
    eTarek.x = pTarek.x + 40;
    eTarek.y = pTarek.y;

    const synergy = new SynergySystem();
    synergy.reset(undefined, ['tarek', 'sera', 'zara', 'lili']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0, mapSys, enemyWagon.getState());
    combat.update(0.05, {
      playerWagon,
      enemyWagon,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 0.05,
      synergySystem: synergy,
    });

    expect(combat.healOrbPool.getActiveCount()).toBeGreaterThanOrEqual(1);
    expect(combat.blockWavePool.getActiveCount()).toBeGreaterThanOrEqual(1);
    expect(pLili.skillFlashRemainSec).toBeGreaterThan(0);
    expect(pTarek.skillFlashRemainSec).toBeGreaterThan(0);

    // All active synergy beams follow 0.6s maxDurationSec specification
    let seenBeam = false;
    synergy.beamPool.forEachActive((b) => {
      seenBeam = true;
      expect(b.maxDurationSec).toBeCloseTo(0.6, 2);
      expect(b.pulseKind).toBeDefined();
    });
    expect(seenBeam).toBe(true);
  });
});
