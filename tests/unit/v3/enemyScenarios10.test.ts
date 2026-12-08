import { describe, it, expect } from 'vitest';
import {
  ARENA_MAP_SPECS,
  ENEMY_SPAWN,
  PLAYER_SPAWN,
  getArenaMapByStage,
} from '@/data/arenaMapData';
import {
  FINAL_CAMPAIGN_STAGE,
  STAGE_SPECS,
  computeEnemyScenarioWagonDef,
  computeEnemyScenarioWagonHp,
  computeMultiCoreCounterMult,
  getStageEnemyScout,
  getStageScenarioSpec,
} from '@/data/rosterSynergyData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

describe('10-Stage Enemy Wagon Scenario System (PRD Lv.1 - Lv.10)', () => {
  it('defines 10 unique scenarios with monotonic difficulty multipliers and 40 named escorts', () => {
    expect(FINAL_CAMPAIGN_STAGE).toBe(10);
    expect(STAGE_SPECS).toHaveLength(10);

    let prevMult = 0;
    let totalEscorts = 0;
    for (let lv = 1; lv <= 10; lv++) {
      const spec = getStageScenarioSpec(lv);
      const scout = getStageEnemyScout(lv);
      expect(spec.level).toBe(lv);
      expect(spec.difficultyMult).toBeGreaterThan(prevMult);
      prevMult = spec.difficultyMult;
      expect(spec.escorts).toHaveLength(4);
      totalEscorts += spec.escorts.length;
      expect(getArenaMapByStage(lv).id).toBe(spec.arenaMapId);
      expect(scout.leaderName).toBe(spec.wagonName);
      expect(scout.coreElements).toEqual(spec.coreElements);
    }

    expect(totalEscorts).toBe(40);
    expect(getStageScenarioSpec(1).difficultyMult).toBeCloseTo(1.0, 2);
    expect(getStageScenarioSpec(1).arenaMapId).toBe('ARENA_TEMPLE');
    expect(getStageScenarioSpec(2).arenaMapId).toBe('ARENA_CANYON');
    expect(getStageScenarioSpec(3).arenaMapId).toBe('ARENA_OASIS');
    expect(getStageScenarioSpec(10).difficultyMult).toBeCloseTo(11.6, 2);
    expect(getStageScenarioSpec(10).coreElements).toHaveLength(5);
    expect(computeEnemyScenarioWagonHp(10)).toBeGreaterThan(computeEnemyScenarioWagonHp(1) * 8);
    expect(computeEnemyScenarioWagonDef(10)).toBeGreaterThan(computeEnemyScenarioWagonDef(1));
  });

  it('computes multi-core counter multipliers across single, dual, quad, and penta cores', () => {
    // Single core (SAND): WIND counters (+38%), OASIS resisted (-22%), STEEL neutral (1.0)
    expect(computeMultiCoreCounterMult('WIND', ['SAND'])).toBeCloseTo(1.38, 4);
    expect(computeMultiCoreCounterMult('OASIS', ['SAND'])).toBeCloseTo(0.78, 4);
    expect(computeMultiCoreCounterMult('STEEL', ['SAND'])).toBeCloseTo(1.0, 4);

    // Dual core (WIND + SUN): STEEL counters WIND (+38%), OASIS counters SUN (+38%)
    expect(computeMultiCoreCounterMult('STEEL', ['WIND', 'SUN'])).toBeCloseTo(1.38, 4);
    expect(computeMultiCoreCounterMult('OASIS', ['WIND', 'SUN'])).toBeCloseTo(1.38, 4);
    expect(computeMultiCoreCounterMult('SAND', ['WIND', 'SUN'])).toBeCloseTo(1.0, 4);

    // Penta core (Lv.10 all 5 elements): every element hits a weakness (+38%)
    const penta = getStageScenarioSpec(10).coreElements;
    for (const el of ['SUN', 'SAND', 'STEEL', 'OASIS', 'WIND'] as const) {
      expect(computeMultiCoreCounterMult(el, penta)).toBeCloseTo(1.38, 4);
    }
  });

  it('applies Lv.5 frontal 120-deg Steel Ram (-40% frontal damage) and Lv.7 2x SUN shield shatter', () => {
    const save = createInitialArenaSaveStateV3();
    const mapTemple = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);

    // Lv.5 enemy wagon faces PI (West) -> front is x < enemy.x, rear is x > enemy.x
    const pwFront = new WagonController({
      spawnX: 500,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const ew5 = new WagonController({
      spawnX: 680,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 5,
      armorLv: 5,
      equippedTurret: 'HARPOON',
      maxHpOverride: 10000,
      defOverride: 0,
    });
    const squad5 = new SquadAISystem();
    squad5.reset({ playerLevels: save.mercenaries, stage: 5 });
    const syn5 = new SynergySystem();
    syn5.reset(undefined, save.activeSquadIds);
    syn5.configureEnemyStageSynergy('ARENA_TEMPLE', 5, squad5.getUnits());
    syn5.update(0.05, pwFront.getState(), squad5.getUnits(), 1.0, mapTemple, ew5.getState());

    const combat5 = new ArenaCombatSystem();
    combat5.reset();
    // Direct frontal attack from x=500 vs rear attack from x=860
    const ctx5 = {
      playerWagon: pwFront,
      enemyWagon: ew5,
      squadAI: squad5,
      mapSystem: mapTemple,
      playerTurretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
      stage: 5,
      matchElapsedSec: 1.0,
      synergySystem: syn5,
    };
    const hpStart = ew5.getState().hp;
    (combat5 as unknown as {
      damageWagon: (
        w: WagonController,
        amt: number,
        crit: boolean,
        team: 'PLAYER' | 'ENEMY',
        ctx: typeof ctx5,
        wk?: boolean,
        ax?: number,
        ay?: number
      ) => void;
    }).damageWagon(ew5, 200, false, 'ENEMY', ctx5, false, 500, 360);
    const frontalDmg = hpStart - ew5.getState().hp;

    const hpMid = ew5.getState().hp;
    (combat5 as unknown as {
      damageWagon: (
        w: WagonController,
        amt: number,
        crit: boolean,
        team: 'PLAYER' | 'ENEMY',
        ctx: typeof ctx5,
        wk?: boolean,
        ax?: number,
        ay?: number
      ) => void;
    }).damageWagon(ew5, 200, false, 'ENEMY', ctx5, false, 860, 360);
    const rearDmg = hpMid - ew5.getState().hp;
    expect(frontalDmg).toBeLessThan(rearDmg * 0.7);

    // Lv.7 2x Shield Shatter with SUN element
    const ew7 = new WagonController({
      spawnX: 680,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 7,
      armorLv: 7,
      equippedTurret: 'LASER',
      maxHpOverride: 10000,
      defOverride: 0,
    });
    ew7.applyShield(500, 8.0);
    const squad7 = new SquadAISystem();
    squad7.reset({ playerLevels: save.mercenaries, stage: 7 });
    const syn7 = new SynergySystem();
    syn7.reset(undefined, save.activeSquadIds);
    syn7.configureEnemyStageSynergy('ARENA_OASIS', 7, squad7.getUnits());
    syn7.update(0.05, pwFront.getState(), squad7.getUnits(), 1.0, mapTemple, ew7.getState());
    const ctx7 = { ...ctx5, enemyWagon: ew7, squadAI: squad7, stage: 7, synergySystem: syn7 };
    (combat5 as unknown as {
      damageWagon: (
        w: WagonController,
        amt: number,
        crit: boolean,
        team: 'PLAYER' | 'ENEMY',
        ctx: typeof ctx7,
        wk?: boolean,
        ax?: number,
        ay?: number,
        attackEl?: string
      ) => void;
    }).damageWagon(ew7, 100, false, 'ENEMY', ctx7, false, 500, 360, 'SUN');
    expect(ew7.getState().shieldHp).toBeLessThan(400);
  });

  it('rotates Lv.9 core below 50% HP and handles Lv.10 2-kill break & Phase 2 exposed core', () => {
    const save = createInitialArenaSaveStateV3();
    const mapTemple = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);
    const pw = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'LASER',
    });

    // Lv.9 core rotation
    const ew9 = new WagonController({
      spawnX: ENEMY_SPAWN.x,
      spawnY: ENEMY_SPAWN.y,
      headingRad: Math.PI,
      engineLv: 9,
      armorLv: 9,
      equippedTurret: 'HARPOON',
      maxHpOverride: 1000,
      defOverride: 0,
    });
    const squad9 = new SquadAISystem();
    squad9.reset({ playerLevels: save.mercenaries, stage: 9 });
    const syn9 = new SynergySystem();
    syn9.reset(undefined, save.activeSquadIds);
    syn9.configureEnemyStageSynergy('ARENA_TEMPLE', 9, squad9.getUnits());
    syn9.update(0.1, pw.getState(), squad9.getUnits(), 1.0, mapTemple, ew9.getState());
    const initialCore = syn9.getModifiers().enemyCoreElement;

    ew9.takeDamage(600); // drop below 50% HP
    for (let i = 0; i < 31; i++) {
      syn9.update(0.5, pw.getState(), squad9.getUnits(), 1.0, mapTemple, ew9.getState());
    }
    expect(syn9.getModifiers().enemyCoreElement).not.toBe(initialCore);

    // Lv.10: requires 2 kills to break [완전 오행진] + Phase 2 Exposed Core on Altar + [태양 오행진]
    const ew10 = new WagonController({
      spawnX: ENEMY_SPAWN.x,
      spawnY: ENEMY_SPAWN.y,
      headingRad: Math.PI,
      engineLv: 10,
      armorLv: 10,
      equippedTurret: 'LASER',
      maxHpOverride: 2000,
      defOverride: 0,
    });
    const squad10 = new SquadAISystem();
    squad10.reset({
      playerLevels: save.mercenaries,
      activeSquadIds: ['tarek', 'sera', 'zara', 'lili'],
      stage: 10,
    });
    const syn10 = new SynergySystem();
    syn10.reset(undefined, ['tarek', 'sera', 'zara', 'lili']);
    syn10.configureEnemyStageSynergy('ARENA_TEMPLE', 10, squad10.getUnits());
    syn10.update(0.1, pw.getState(), squad10.getUnits(), 1.0, mapTemple, ew10.getState());

    expect(syn10.getModifiers().enemyLinkRequiredKills).toBe(2);
    const firstBroke = syn10.onEnemyUnitKilled('enemy_tarek');
    expect(firstBroke).toBe(false);
    expect(syn10.getModifiers().enemyLinkActive).toBe(true);

    const secondBroke = syn10.onEnemyUnitKilled('enemy_sera');
    expect(secondBroke).toBe(true);
    expect(syn10.getModifiers().enemyLinkActive).toBe(false);
    expect(syn10.getModifiers().enemyLinkBroken).toBe(true);

    // Trigger Phase 2 (<50% HP) + charge & activate [태양 오행진] + claim central altar
    ew10.takeDamage(1200);
    pw.reset({
      spawnX: ARENA_MAP_SPECS.ARENA_TEMPLE.centralObjective.x,
      spawnY: ARENA_MAP_SPECS.ARENA_TEMPLE.centralObjective.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'LASER',
    });
    mapTemple.updateObjective(1.0, true, false);
    mapTemple.updateObjective(1.0, true, false);
    mapTemple.updateObjective(1.0, true, false);

    for (let i = 0; i < 40; i++) {
      syn10.update(0.5, pw.getState(), squad10.getUnits(), 1.0, mapTemple, ew10.getState());
      if (syn10.getModifiers().comboGauge >= 100) break;
    }
    expect(syn10.tryActivateFormationCombo()).toBe(true);
    syn10.update(0.1, pw.getState(), squad10.getUnits(), 1.0, mapTemple, ew10.getState());
    expect(syn10.getModifiers().enemyPhase).toBe(2);
    expect(syn10.getModifiers().enemyCoreExposedRemainSec).toBeGreaterThan(0);
  });
});
