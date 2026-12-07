import { describe, it, expect } from 'vitest';
import {
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  ENEMY_SPAWN,
  PLAYER_SPAWN,
} from '@/data/arenaMapData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController, computeFacingQuadrant } from '@/systems/WagonController';

describe('PRD v3.5 Phase 1 — Auto-Pilot Navigation, 2.5D Smoothing & Role-Based Tactical AI', () => {
  it('steers Auto-Pilot across all 3 arenas without obstacle stalling and avoids QUICKSAND', () => {
    const autoVec = { x: 0, y: 0 };

    for (const mapId of ARENA_MAP_ORDER) {
      const mapSpec = ARENA_MAP_SPECS[mapId];
      const mapSys = new ArenaMapSystem(mapSpec);
      const playerWagon = new WagonController({
        spawnX: PLAYER_SPAWN.x,
        spawnY: PLAYER_SPAWN.y,
        headingRad: 0,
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

      let quicksandFrames = 0;
      let turnBounces = 0;
      let nonZeroMoveFrames = 0;
      const totalSteps = 600; // 30 seconds at dt=0.05

      for (let step = 0; step < totalSteps; step++) {
        const elapsed = step * 0.05;
        playerWagon.computeAutoPilotInput(
          {
            enemyWagon: enemyWagon.getState(),
            mapSystem: mapSys,
            stance: 'ESCORT',
            elapsedSec: elapsed,
          },
          autoVec
        );
        playerWagon.update(0.05, autoVec.x, autoVec.y, mapSys);

        const st = playerWagon.getState();
        if (st.terrainKind === 'QUICKSAND') {
          quicksandFrames += 1;
        }
        if (st.dirChangedThisFrame) {
          turnBounces += 1;
        }
        if (Math.hypot(st.vx, st.vy) > 15) {
          nonZeroMoveFrames += 1;
        }
      }

      const finalState = playerWagon.getState();
      const displacementFromSpawn = Math.hypot(
        finalState.x - PLAYER_SPAWN.x,
        finalState.y - PLAYER_SPAWN.y
      );
      expect(displacementFromSpawn).toBeGreaterThan(180);
      expect(nonZeroMoveFrames / totalSteps).toBeGreaterThan(0.8);
      expect(quicksandFrames / totalSteps).toBeLessThanOrEqual(0.1);
      expect(turnBounces).toBeGreaterThanOrEqual(1);
      expect(computeFacingQuadrant(Math.PI * 0.25)).toBe(0);
      expect(computeFacingQuadrant(-Math.PI * 0.75)).toBe(3);
    }
  });

  it('keeps Sera & Zara out of close enemy contact (<120px) for >=95% of alive battle time (Hard Kiting)', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      headingRad: 0,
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
    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: ENEMY_SPAWN.x,
      enemyWagonY: ENEMY_SPAWN.y,
      playerLevels: save.mercenaries,
      stage: 1,
      activeSquadIds: ['tarek', 'sera', 'zara', 'lili'],
    });
    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, ['tarek', 'sera', 'zara', 'lili']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    const pInput = { x: 0, y: 0 };
    const eInput = { x: 0, y: 0 };

    let rangedAliveFrames = 0;
    let rangedCloseContactFrames = 0;

    for (let step = 0; step < 600; step++) {
      const dt = 0.05;
      const elapsed = step * dt;
      synergy.update(dt, playerWagon.getState(), squad.getUnits(), 1.0);
      playerWagon.computeAutoPilotInput(
        {
          enemyWagon: enemyWagon.getState(),
          mapSystem: mapSys,
          stance: 'ESCORT',
          elapsedSec: elapsed,
        },
        pInput
      );
      playerWagon.update(dt, pInput.x, pInput.y, mapSys, synergy.getModifiers().teamSpeedMult);

      squad.computeEnemyWagonInput(enemyWagon.getState(), playerWagon.getState(), eInput);
      enemyWagon.update(dt, eInput.x, eInput.y, mapSys);

      squad.update(
        dt,
        playerWagon.getState(),
        enemyWagon.getState(),
        mapSys,
        synergy.getModifiers().teamSpeedMult,
        synergy.getModifiers().liliCooldownReduction,
        { playerStance: 'ESCORT' }
      );
      combat.update(dt, {
        playerWagon,
        enemyWagon,
        squadAI: squad,
        mapSystem: mapSys,
        playerTurretLevels: save.wagon.turretLevels,
        stage: 1,
        matchElapsedSec: elapsed,
        synergySystem: synergy,
      });

      const units = squad.getUnits();
      const ew = enemyWagon.getState();
      for (const id of ['player_sera', 'player_zara']) {
        const u = squad.getUnitById(id)!;
        if (!u.alive) continue;
        rangedAliveFrames += 1;
        let minDist = Math.hypot(ew.x - u.x, ew.y - u.y);
        for (let j = 0; j < units.length; j++) {
          const foe = units[j];
          if (!foe.alive || foe.team !== 'ENEMY') continue;
          const d = Math.hypot(foe.x - u.x, foe.y - u.y);
          if (d < minDist) minDist = d;
        }
        if (minDist < 120) {
          rangedCloseContactFrames += 1;
        }
      }
    }

    const closeContactRatio = rangedAliveFrames > 0 ? rangedCloseContactFrames / rangedAliveFrames : 0;
    expect(rangedAliveFrames).toBeGreaterThan(200);
    expect(closeContactRatio).toBeLessThanOrEqual(0.05);
  });

  it('triggers HEAL_RETREAT for low-HP Tarek, FLANK_CORE for Nadia, and pauses Sera fire during KITE_RETREAT', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: 400,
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
      playerWagonX: 400,
      playerWagonY: 360,
      enemyWagonX: 900,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      activeSquadIds: ['tarek', 'sera', 'nadia', 'lili'],
      stage: 1,
    });

    // Low HP Tarek retreats toward Lili when no threat is inside 140px of wagon
    const pTarek = squad.getUnitById('player_tarek')!;
    const pLili = squad.getUnitById('player_lili')!;
    pTarek.hp = Math.floor(pTarek.maxHp * 0.2);
    pTarek.x = 560;
    pLili.x = 340;

    // Close enemy beside Sera (well outside playerWagon 140px intercept radius) triggers KITE_RETREAT
    const pSera = squad.getUnitById('player_sera')!;
    pSera.x = 620;
    pSera.y = 360;
    const eTarek = squad.getUnitById('enemy_tarek')!;
    eTarek.x = pSera.x + 85;
    eTarek.y = pSera.y;

    squad.forceEvaluate(playerWagon.getState(), enemyWagon.getState(), {
      playerStance: 'ESCORT',
      enemyCoreUnitId: 'enemy_lili',
    });

    expect(pTarek.aiState).toBe('HEAL_RETREAT');
    expect(pTarek.desiredX).toBe(pLili.x);

    const pNadia = squad.getUnitById('player_nadia')!;
    expect(pNadia.aiState).toBe('FLANK_CORE');
    expect(pNadia.targetId).toBe('enemy_lili');

    expect(pSera.aiState).toBe('KITE_RETREAT');
    expect(pSera.isKitingRetreat).toBe(true);
    expect(pSera.desiredX).toBeLessThan(pSera.x);

    const combat = new ArenaCombatSystem();
    combat.reset();
    pSera.attackTimerSec = 0;
    pSera.skillTimerSec = 0;
    combat.update(0.05, {
      playerWagon,
      enemyWagon,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 1,
    });
    // Because player_sera is in KITE_RETREAT, no SERA_ARROW is fired while disengaging
    let seraArrows = 0;
    combat.projectilePool.forEachActive((proj) => {
      if (proj.kind === 'SERA_ARROW') seraArrows += 1;
    });
    expect(seraArrows).toBe(0);
  });
});
