import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS } from '@/data/arenaMapData';
import {
  COUNTER_ADVANTAGE_MULT,
  COUNTER_DISADVANTAGE_MULT,
  ESCORT_ATK_MULTS,
  ESCORT_HP_MULTS,
  SUPPORT_UNIT_SPECS,
  WAGON_TURRET_COMBAT_SPECS,
  computeSupportStats,
  getStageScenarioSpec,
} from '@/data/rosterSynergyData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import {
  computeHeroLevelCost,
  computeMatchReward,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import {
  WagonController,
  computeEnemyWagonSpeed,
  computeWagonMaxHp,
  computeWagonSpeed,
} from '@/systems/WagonController';

describe('Stage 1-10 Balance Rebalance Verification', () => {
  it('applies single-table Stage 1-10 enemy escort multipliers without double/triple scaling', () => {
    const save = createInitialArenaSaveStateV3();
    const expectedDiffs = [1.0, 2.2, 2.65, 3.45, 4.15, 4.95, 6.45, 6.6, 8.1, 11.6];

    for (let stage = 1; stage <= 10; stage++) {
      expect(getStageScenarioSpec(stage).difficultyMult).toBeCloseTo(expectedDiffs[stage - 1], 4);

      const squad = new SquadAISystem();
      squad.reset({
        playerLevels: save.mercenaries,
        stage,
      });

      const enemyUnits = squad.getUnits().filter((u) => u.team === 'ENEMY');
      expect(enemyUnits).toHaveLength(4);
      for (const u of enemyUnits) {
        const baseSpec = SUPPORT_UNIT_SPECS[u.charId];
        expect(u.maxHp).toBe(Math.round(baseSpec.baseHp * ESCORT_HP_MULTS[stage - 1]));
        expect(u.atk).toBe(Math.round(baseSpec.baseAtk * ESCORT_ATK_MULTS[stage - 1]));
        expect(u.def).toBe(Math.round(baseSpec.baseDef * ESCORT_ATK_MULTS[stage - 1]));
        expect(u.maxHp).toBe(computeSupportStats(u.charId, 1, 'ENEMY', stage).hp);
      }
    }
  });

  it('rebalances 7 hero specs, counter leverage (+38% / -22%), and turret per-level scaling', () => {
    expect(COUNTER_ADVANTAGE_MULT).toBe(1.38);
    expect(COUNTER_DISADVANTAGE_MULT).toBe(0.78);

    expect(SUPPORT_UNIT_SPECS.tarek).toMatchObject({
      baseHp: 460,
      hpPerLv: 56,
      baseAtk: 25,
      atkPerLv: 4.0,
      moveSpeed: 124,
      attackRangePx: 48,
    });
    expect(SUPPORT_UNIT_SPECS.sera).toMatchObject({
      baseHp: 280,
      hpPerLv: 32,
      baseAtk: 28,
      atkPerLv: 4.8,
      moveSpeed: 136,
      attackRangePx: 245,
    });
    expect(SUPPORT_UNIT_SPECS.zara).toMatchObject({
      baseHp: 270,
      hpPerLv: 30,
      baseAtk: 27,
      atkPerLv: 4.5,
      moveSpeed: 126,
      attackRangePx: 205,
    });
    expect(SUPPORT_UNIT_SPECS.lili).toMatchObject({
      baseHp: 300,
      hpPerLv: 36,
      baseAtk: 17,
      atkPerLv: 2.8,
      moveSpeed: 132,
      attackRangePx: 210,
    });
    expect(SUPPORT_UNIT_SPECS.harun).toMatchObject({
      baseHp: 340,
      hpPerLv: 42,
      baseAtk: 24,
      atkPerLv: 3.8,
      moveSpeed: 130,
      attackRangePx: 170,
    });
    expect(SUPPORT_UNIT_SPECS.nadia).toMatchObject({
      baseHp: 275,
      hpPerLv: 32,
      baseAtk: 33,
      atkPerLv: 5.4,
      moveSpeed: 154,
      attackRangePx: 50,
    });
    expect(SUPPORT_UNIT_SPECS.aziz).toMatchObject({
      baseHp: 310,
      hpPerLv: 38,
      baseAtk: 22,
      atkPerLv: 3.6,
      moveSpeed: 128,
      attackRangePx: 205,
    });

    expect(WAGON_TURRET_COMBAT_SPECS.HARPOON.atkPerLv).toBe(7.2);
    expect(WAGON_TURRET_COMBAT_SPECS.LASER.atkPerLv).toBe(2.5);
    expect(WAGON_TURRET_COMBAT_SPECS.MORTAR.atkPerLv).toBe(12.0);
  });

  it('connects Slot-1 WIND/OASIS escort resonance (+38%) to player wagon turret projectiles', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);

    const runOneShot = (slot1Hero: 'tarek' | 'zara'): number => {
      const pw = new WagonController({
        spawnX: 400,
        spawnY: 360,
        headingRad: 0,
        engineLv: 1,
        armorLv: 1,
        equippedTurret: 'HARPOON',
      });
      const ew = new WagonController({
        spawnX: 540,
        spawnY: 360,
        headingRad: Math.PI,
        engineLv: 1,
        armorLv: 1,
        equippedTurret: 'HARPOON',
        maxHpOverride: 5000,
        defOverride: 0,
        isEnemy: true,
      });
      const sq = new SquadAISystem();
      sq.reset({
        playerWagonX: 200,
        playerWagonY: 200,
        enemyWagonX: 900,
        enemyWagonY: 200,
        playerLevels: save.mercenaries,
        stage: 1, // SAND core -> weak against WIND (+38%)
        activeSquadIds:
          slot1Hero === 'zara'
            ? ['zara', 'tarek', 'sera', 'lili']
            : ['tarek', 'sera', 'zara', 'lili'],
      });
      const combat = new ArenaCombatSystem();
      combat.reset();
      for (let i = 0; i < 30; i++) {
        combat.update(0.05, {
          playerWagon: pw,
          enemyWagon: ew,
          squadAI: sq,
          mapSystem: mapSys,
          playerTurretLevels: save.wagon.turretLevels,
          stage: 1,
          matchElapsedSec: i * 0.05,
        });
      }
      return 5000 - ew.getState().hp;
    };

    const neutralHarpoonDmg = runOneShot('tarek');
    const windResonanceHarpoonDmg = runOneShot('zara');
    expect(windResonanceHarpoonDmg).toBeGreaterThan(neutralHarpoonDmg * 1.25);
  });

  it('rebalances wagon HP (1350 + 250*(L-1)), speeds (player 108+2.5/lv, enemy 100+2.0/stage), and growth economy', () => {
    expect(computeWagonMaxHp(1)).toBe(1350);
    expect(computeWagonMaxHp(10)).toBe(3600);
    expect(computeWagonSpeed(1, 1.0, 1.0)).toBe(108);
    expect(computeWagonSpeed(10, 1.0, 1.0)).toBe(130.5);
    expect(computeEnemyWagonSpeed(1, 1.0, 1.0)).toBe(100);
    expect(computeEnemyWagonSpeed(10, 1.0, 1.0)).toBe(118);

    const ew = new WagonController({
      spawnX: 220,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 10,
      armorLv: 10,
      equippedTurret: 'HARPOON',
      isEnemy: true,
    });
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    ew.update(0.1, 1, 0, mapSys, 1.0);
    expect(ew.getState().terrainKind).toBe('SAND_FLAT');
    expect(Math.hypot(ew.getState().vx, ew.getState().vy)).toBeLessThanOrEqual(118);

    expect(computeWagonUpgradeCost(1).gold).toBe(85);
    expect(computeWagonUpgradeCost(10).gold).toBe(Math.floor(85 * Math.pow(1.16, 9)));
    expect(computeHeroLevelCost(1).gold).toBe(70);
    expect(computeHeroLevelCost(10).gold).toBe(Math.floor(70 * Math.pow(1.15, 9)));

    expect(computeMatchReward(1, 0, true).gold).toBe(180);
    expect(computeMatchReward(10, 0, true).gold).toBe(855);
    expect(computeMatchReward(10, 0, false).gold).toBe(Math.floor(855 * 0.35));
  });
});
