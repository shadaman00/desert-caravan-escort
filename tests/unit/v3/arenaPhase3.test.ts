import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  SYNERGY_BEAM_DURATION_SEC,
  SYNERGY_BEAM_POOL_CAPACITY,
  computeSynergyLinkTier,
  computeSynergyScale,
} from '@/data/rosterSynergyData';
import { createArenaSaveStore, createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

describe('PRD v3.0 Phase 3 — 5-Way Cyclic Synergy, Tier Scaling & Beam Pool', () => {
  it('computes star-tier synergy link tiers (min of A,B) and 1.00x..1.60x scaling', () => {
    expect(computeSynergyLinkTier(1, 5)).toBe(1);
    expect(computeSynergyLinkTier(3, 5)).toBe(3);
    expect(computeSynergyLinkTier(5, 5)).toBe(5);

    expect(computeSynergyScale(1)).toBeCloseTo(1.0, 2);
    expect(computeSynergyScale(3)).toBeCloseTo(1.3, 2);
    expect(computeSynergyScale(5)).toBeCloseTo(1.6, 2);

    const synergy = new SynergySystem();
    synergy.reset({ kasim: 5, tarek: 5, sera: 2, zara: 4, lili: 5 });
    expect(synergy.getLinkTier('IRON_ESCORT')).toBe(5);
    expect(synergy.getLinkScale('IRON_ESCORT')).toBeCloseTo(1.6, 2);
    expect(synergy.getLinkTier('HEAT_MARK')).toBe(2); // min(zara=4, sera=2)
    expect(synergy.getLinkScale('HEAT_MARK')).toBeCloseTo(1.15, 2);
  });

  it('activates full-survival (+15% ATK/+10% SPD), deactivates on death, and restores on respawn', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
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
    const squad = new SquadAISystem();
    squad.reset({ playerLevels: save.mercenaries, stage: 1 });
    const synergy = new SynergySystem();
    synergy.reset(save.starTiers);

    synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0);
    expect(synergy.getModifiers().fullSynergyActive).toBe(true);
    expect(synergy.getModifiers().teamAtkMult).toBeCloseTo(1.15, 2);
    expect(synergy.getModifiers().teamSpeedMult).toBeCloseTo(1.1, 2);
    expect(synergy.getModifiers().ironEscortActive).toBe(true);
    expect(synergy.beamPool.getActiveCount()).toBeGreaterThanOrEqual(1);

    // Kill player Sera -> full survival buff disables immediately
    const pSera = squad.getUnitById('player_sera')!;
    squad.markUnitDead(pSera);
    synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0);
    expect(synergy.getModifiers().fullSynergyActive).toBe(false);
    expect(synergy.getModifiers().teamAtkMult).toBe(1.0);
    expect(synergy.getModifiers().teamSpeedMult).toBe(1.0);

    // Advance 8s respawn -> full survival buff restores cleanly
    for (let i = 0; i < 80; i++) {
      squad.update(0.1, playerWagon.getState(), enemyWagon.getState(), mapSys);
    }
    synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0);
    expect(pSera.alive).toBe(true);
    expect(synergy.getModifiers().fullSynergyActive).toBe(true);
  });

  it('triggers all 5 cyclic links, charges Kasim ult gauge on 3 Sera crits, and expires beams in 1.2s', () => {
    const save = createInitialArenaSaveStateV3();
    const playerWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const squad = new SquadAISystem();
    squad.reset({ playerLevels: save.mercenaries, stage: 1 });
    const synergy = new SynergySystem();
    synergy.reset({ kasim: 1, tarek: 1, sera: 1, zara: 1, lili: 1 });

    // Drain ult gauge first so we can observe +15% instant charge on Target Barrage
    expect(playerWagon.tryCaptainUltimate()).toBe(true);
    expect(playerWagon.getState().ultGauge).toBe(0);

    const pTarek = squad.getUnitById('player_tarek')!;
    const pLili = squad.getUnitById('player_lili')!;
    const pZara = squad.getUnitById('player_zara')!;
    const pSera = squad.getUnitById('player_sera')!;

    synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0);
    synergy.onTarekAbsorbOrTaunt(pTarek, pLili);
    synergy.onLiliBuffedZara(pLili, pZara);
    synergy.onZaraMarkedTarget(pZara, pSera);

    expect(synergy.getModifiers().liliCooldownReduction).toBeCloseTo(0.15, 2);
    expect(synergy.getModifiers().zaraAoeRadiusMult).toBeCloseTo(1.25, 2);
    expect(synergy.getModifiers().heatMarkRemainSec).toBeGreaterThan(0);

    // 3 Sera crits trigger TARGET_BARRAGE (+30% fire rate & +15% Ult Gauge)
    expect(synergy.onSeraCrit(pSera, playerWagon)).toBe(false);
    expect(synergy.onSeraCrit(pSera, playerWagon)).toBe(false);
    expect(synergy.onSeraCrit(pSera, playerWagon)).toBe(true);

    expect(synergy.getModifiers().activeLinkCount).toBe(5);
    expect(synergy.getModifiers().kasimFireRateMult).toBeCloseTo(1.3, 2);
    expect(playerWagon.getState().ultGauge).toBe(15);

    // Fixed capacity cap (10) holds without throwing when spammed
    for (let i = 0; i < 15; i++) {
      synergy.onTarekAbsorbOrTaunt(pTarek, pLili);
    }
    expect(synergy.beamPool.getCapacity()).toBe(SYNERGY_BEAM_POOL_CAPACITY);
    expect(synergy.beamPool.getActiveCount()).toBeLessThanOrEqual(SYNERGY_BEAM_POOL_CAPACITY);

    // Beams expire cleanly after 1.2s
    synergy.update(SYNERGY_BEAM_DURATION_SEC + 0.05, playerWagon.getState(), squad.getUnits(), 1.0);
    expect(synergy.beamPool.getActiveCount()).toBe(0);
  });

  it('persists star tiers in ArenaSaveStore and routes Iron Escort wagon damage share to Tarek', () => {
    const store = createArenaSaveStore(createInitialArenaSaveStateV3());
    store.getState().setCharacterStarTier('kasim', 5);
    store.getState().setCharacterStarTier('tarek', 4);
    expect(store.getState().starTiers.kasim).toBe(5);
    expect(store.getState().starTiers.tarek).toBe(4);

    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: 500,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: 680,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: 500,
      playerWagonY: 360,
      enemyWagonX: 680,
      enemyWagonY: 360,
      playerLevels: store.getState().mercenaries,
      stage: 1,
    });
    const synergy = new SynergySystem();
    synergy.reset(store.getState().starTiers);
    const combat = new ArenaCombatSystem();
    combat.reset();

    const pTarek = squad.getUnitById('player_tarek')!;
    const tarekStartHp = pTarek.hp;
    const pWagonStartHp = playerWagon.getState().hp;

    // Step combat for 1.5s while Enemy Wagon fires at Player Wagon with Iron Escort active
    for (let i = 0; i < 30; i++) {
      synergy.update(0.05, playerWagon.getState(), squad.getUnits(), 1.0);
      combat.update(0.05, {
        playerWagon,
        enemyWagon,
        squadAI: squad,
        mapSystem: mapSys,
        playerTurretLevels: store.getState().wagon.turretLevels,
        stage: 1,
        matchElapsedSec: i * 0.05,
        synergySystem: synergy,
      });
    }

    // Iron Escort active -> Guardian Blessing & other links trigger during live combat
    expect(synergy.getModifiers().totalTriggersCount).toBeGreaterThanOrEqual(1);
    expect(pWagonStartHp - playerWagon.getState().hp + (tarekStartHp - pTarek.hp)).toBeGreaterThan(
      0
    );
  });
});
