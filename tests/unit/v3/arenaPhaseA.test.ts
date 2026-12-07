import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS } from '@/data/arenaMapData';
import {
  BOSS_SHOCKWAVE_RADIUS_PX,
  ENEMY_UNIT_DISPLAY_SPECS,
  FINAL_CAMPAIGN_STAGE,
  SUPPORT_UNIT_SPECS,
  WAGON_TURRET_COMBAT_SPECS,
  computeSupportStats,
  getEnemyTurretAtkScale,
  getStageScenarioSpec,
} from '@/data/rosterSynergyData';
import { createArenaSaveStore, createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { computeSquadCombatPower } from '@/systems/UpgradeEconomy';
import { WagonController } from '@/systems/WagonController';

describe('PRD v3.0 Phase A — Enemy Identity, Rebalance, Final Boss & Ending', () => {
  it('assigns distinct enemy display names and asset keys while preserving unit ids', () => {
    const save = createInitialArenaSaveStateV3();
    const squad = new SquadAISystem();
    squad.reset({ playerLevels: save.mercenaries, stage: 1 });

    const enemyTarek = squad.getUnitById('enemy_tarek')!;
    const playerTarek = squad.getUnitById('player_tarek')!;
    const enemyLili = squad.getUnitById('enemy_lili')!;
    const lv1Spec = getStageScenarioSpec(1);

    expect(FINAL_CAMPAIGN_STAGE).toBe(10);
    expect(playerTarek.name).toBe(SUPPORT_UNIT_SPECS.tarek.name);
    expect(enemyTarek.name).toBe(lv1Spec.escorts[0].name);
    expect(enemyTarek.name).not.toBe(playerTarek.name);
    expect(enemyLili.name).toBe(lv1Spec.escorts[3].name);
    expect(ENEMY_UNIT_DISPLAY_SPECS.zara.assetKey).toBe('BOSS_MIRAGE');
  });

  it('keeps Stage 1 stats baseline while scaling Stage 3-6 difficulty and turret balance', () => {
    const s1 = computeSupportStats('tarek', 1, 'ENEMY', 1);
    const s6 = computeSupportStats('tarek', 6, 'ENEMY', 6);
    expect(s1.hp).toBe(Math.round(420 * 0.85));
    expect(s6.atk).toBeGreaterThan(s1.atk * 2);
    expect(getEnemyTurretAtkScale(1)).toBeCloseTo(0.72, 2);
    expect(getEnemyTurretAtkScale(6)).toBeCloseTo(1.27, 2);

    const harpoonDps = WAGON_TURRET_COMBAT_SPECS.HARPOON.atk / WAGON_TURRET_COMBAT_SPECS.HARPOON.cooldownSec;
    const laserDps = WAGON_TURRET_COMBAT_SPECS.LASER.atk / WAGON_TURRET_COMBAT_SPECS.LASER.cooldownSec;
    const mortarDps = WAGON_TURRET_COMBAT_SPECS.MORTAR.atk / WAGON_TURRET_COMBAT_SPECS.MORTAR.cooldownSec;

    // Turrets stay within a tight balance band instead of Laser 2.7x dominance
    expect(Math.max(harpoonDps, laserDps, mortarDps) / Math.min(harpoonDps, laserDps, mortarDps)).toBeLessThan(1.25);
  });

  it('executes Stage 6 Boss shockwave AoE damage & slow on nearby player wagon and squad', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_TEMPLE);
    const playerWagon = new WagonController({
      spawnX: 560,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: 660,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 6,
      armorLv: 11,
      equippedTurret: 'MORTAR',
    });
    const squad = new SquadAISystem();
    squad.reset({
      playerWagonX: 560,
      playerWagonY: 360,
      enemyWagonX: 660,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 6,
    });
    const combat = new ArenaCombatSystem();
    combat.reset();

    const hpBefore = playerWagon.getState().hp;
    const pTarek = squad.getUnitById('player_tarek')!;
    expect(Math.hypot(pTarek.x - 660, pTarek.y - 360)).toBeLessThan(BOSS_SHOCKWAVE_RADIUS_PX);

    combat.triggerBossShockwave(
      {
        playerWagon,
        enemyWagon,
        squadAI: squad,
        mapSystem: mapSys,
        playerTurretLevels: save.wagon.turretLevels,
        stage: 6,
        matchElapsedSec: 12,
      },
      false
    );

    expect(playerWagon.getState().hp).toBeLessThan(hpBefore);
    expect(pTarek.slowRemainSec).toBeGreaterThan(0);
    expect(combat.aoePool.getActiveCount()).toBeGreaterThanOrEqual(1);
  });

  it('grants first-clear Stage 6 ending rewards idempotently and computes squad CP', () => {
    const store = createArenaSaveStore(createInitialArenaSaveStateV3());
    const cpBefore = computeSquadCombatPower(store.getState());
    expect(cpBefore).toBeGreaterThan(500);

    const first = store.getState().recordCampaignClear(6);
    expect(first.firstClear).toBe(true);
    expect(first.bonusLegendChest).toBe(1);
    expect(store.getState().matchStats.campaignCleared).toBe(true);
    expect(store.getState().matchStats.bestEndlessStage).toBe(6);
    expect(store.getState().currencies.unopenedChests.legend).toBe(1);

    const repeat = store.getState().recordCampaignClear(7);
    expect(repeat.firstClear).toBe(false);
    expect(repeat.bonusGold).toBe(0);
    expect(store.getState().matchStats.bestEndlessStage).toBe(7);

    store.getState().upgradeWagonArmor();
    expect(computeSquadCombatPower(store.getState())).toBeGreaterThan(cpBefore);
  });
});
