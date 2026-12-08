import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, MATCH_DURATION_SEC, getArenaMapByStage } from '@/data/arenaMapData';
import {
  BOSS_SHOCKWAVE_INTERVAL_SEC,
  COMBAT_TEMPO_SCALE,
  ENEMY_LINK_BREAK_DEF_REDUCTION,
  ENEMY_LINK_BREAK_VULN_DURATION_SEC,
  FORMATION_COMBO_RADIUS_PX,
  getStageScenarioSpec,
  type SupportCharacterId,
} from '@/data/rosterSynergyData';
import {
  createArenaSaveStore,
  createInitialArenaSaveStateV3,
  sanitizeArenaSaveStateV3,
  type WagonTurretType,
} from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import {
  DEFEAT_CONSOLATION_RATE,
  STAGE_RECOMMENDED_LEVELS,
  computeGrowthLevelCap,
  computeHeroLevelCost,
  computeMatchReward,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';
import { WagonController } from '@/systems/WagonController';

const OPTIMAL_STAGE_STRATEGY: Record<
  number,
  { turret: WagonTurretType; squad: readonly [SupportCharacterId, SupportCharacterId, SupportCharacterId, SupportCharacterId] }
> = {
  1: { turret: 'HARPOON', squad: ['zara', 'tarek', 'sera', 'lili'] },
  2: { turret: 'HARPOON', squad: ['tarek', 'sera', 'zara', 'lili'] },
  3: { turret: 'MORTAR', squad: ['tarek', 'sera', 'zara', 'lili'] },
  4: { turret: 'MORTAR', squad: ['lili', 'tarek', 'sera', 'zara'] },
  5: { turret: 'LASER', squad: ['tarek', 'sera', 'zara', 'lili'] },
  6: { turret: 'HARPOON', squad: ['lili', 'tarek', 'sera', 'zara'] },
  7: { turret: 'MORTAR', squad: ['tarek', 'sera', 'zara', 'lili'] },
  8: { turret: 'MORTAR', squad: ['zara', 'tarek', 'sera', 'lili'] },
  9: { turret: 'LASER', squad: ['lili', 'tarek', 'sera', 'zara'] },
  10: { turret: 'LASER', squad: ['lili', 'tarek', 'sera', 'zara'] },
};

function simulateHeadlessMatch(opts: {
  stage: number;
  growthLv: number;
  turret: WagonTurretType;
  squadIds: readonly [SupportCharacterId, SupportCharacterId, SupportCharacterId, SupportCharacterId];
}) {
  const { stage, growthLv, turret, squadIds } = opts;
  const save = createInitialArenaSaveStateV3();
  const mapSpec = getArenaMapByStage(stage);
  const mapSys = new ArenaMapSystem(mapSpec);
  const scenario = getStageScenarioSpec(stage);

  const star = growthLv <= 2 ? 1 : growthLv <= 5 ? 2 : growthLv <= 9 ? 3 : growthLv <= 13 ? 4 : 5;
  const rarity =
    growthLv <= 2 ? 'COMMON' : growthLv <= 9 ? 'RARE' : growthLv >= 18 ? 'LEGEND' : 'EPIC';

  for (const id of ['kasim', 'tarek', 'sera', 'zara', 'lili', 'harun', 'nadia', 'aziz'] as const) {
    save.starTiers[id] = star;
    save.squadGear[id] = { level: growthLv, weaponRarity: rarity, trinketRarity: rarity };
    if (id !== 'kasim') {
      save.mercenaries[id] = { level: growthLv, unlocked: true };
    }
  }
  save.wagon.armorLv = growthLv;
  save.wagon.engineLv = growthLv;
  save.wagon.equippedTurret = turret;
  save.wagon.turretLevels = { HARPOON: growthLv, LASER: growthLv, MORTAR: growthLv };

  const pw = new WagonController({
    spawnX: mapSpec.playerSpawn.x,
    spawnY: mapSpec.playerSpawn.y,
    headingRad: 0,
    engineLv: growthLv,
    armorLv: growthLv,
    equippedTurret: turret,
  });
  const ew = new WagonController({
    spawnX: mapSpec.enemySpawn.x,
    spawnY: mapSpec.enemySpawn.y,
    headingRad: Math.PI,
    engineLv: stage,
    armorLv: stage,
    equippedTurret: scenario.primaryTurret,
    maxHpOverride: Math.round(2460 * scenario.difficultyMult),
    defOverride: Math.round(16 + (scenario.difficultyMult - 1) * 3.5),
    isEnemy: true,
  });
  const squad = new SquadAISystem();
  squad.reset({
    playerWagonX: mapSpec.playerSpawn.x,
    playerWagonY: mapSpec.playerSpawn.y,
    enemyWagonX: mapSpec.enemySpawn.x,
    enemyWagonY: mapSpec.enemySpawn.y,
    playerLevels: save.mercenaries,
    playerGear: save.squadGear,
    activeSquadIds: squadIds,
    stage,
  });
  const synergy = new SynergySystem();
  synergy.reset(save.starTiers, squadIds);
  synergy.configureEnemyStageSynergy(mapSpec.id, stage, squad.getUnits());
  const combat = new ArenaCombatSystem();
  combat.reset();

  const pIn = { x: 0, y: 0 };
  const eIn = { x: 0, y: 0 };
  const dt = 0.05 * COMBAT_TEMPO_SCALE;
  let elapsed = 0;
  let bossShockCd = BOSS_SHOCKWAVE_INTERVAL_SEC;

  while (elapsed < MATCH_DURATION_SEC) {
    elapsed += dt;
    const objState = mapSys.getObjectiveState();
    const templeEff =
      mapSpec.centralObjective.kind === 'ANCIENT_ALTAR' && objState.owner === 'PLAYER' ? 1.5 : 1.0;

    synergy.update(dt, pw.getState(), squad.getUnits(), templeEff, mapSys, ew.getState());
    synergy.tryActivateFormationCombo(pw.getState());
    const mods = synergy.getModifiers();
    const pSpd = Math.min(1.3, Math.max(mods.teamSpeedMult, mods.wuXingSpeedBonusMult));

    pw.computeAutoPilotInput(
      { enemyWagon: ew.getState(), mapSystem: mapSys, stance: 'ESCORT', elapsedSec: elapsed },
      pIn
    );
    pw.update(dt, pIn.x, pIn.y, mapSys, pSpd);

    squad.computeEnemyWagonInput(ew.getState(), pw.getState(), eIn);
    ew.update(dt, eIn.x, eIn.y, mapSys, Math.min(1.3, mods.enemyMoveSpeedMult));

    squad.update(dt, pw.getState(), ew.getState(), mapSys, pSpd, mods.liliCooldownReduction, {
      playerStance: 'ESCORT',
      enemyCoreUnitId: mods.enemyCoreSupportUnitId,
      allyAtkSpeedMult: mods.comboAllyAtkSpeedMult,
    });

    const ctx = {
      playerWagon: pw,
      enemyWagon: ew,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage,
      matchElapsedSec: elapsed,
      synergySystem: synergy,
      kasimAtkMult: (1 + 0.04 * (growthLv - 1)) * (rarity === 'COMMON' ? 1 : rarity === 'RARE' ? 1.12 : rarity === 'EPIC' ? 1.25 : 1.38),
      playerFireRateMult: 1.0,
    };
    combat.update(dt, ctx);
    if (stage === 10) {
      bossShockCd -= dt;
      if (bossShockCd <= 0) {
        bossShockCd = BOSS_SHOCKWAVE_INTERVAL_SEC;
        combat.triggerBossShockwave(ctx, elapsed >= 150);
      }
    }

    const pObj = mapSys.isPointInCentralObjective(pw.getState().x, pw.getState().y);
    const eObj = mapSys.isPointInCentralObjective(ew.getState().x, ew.getState().y);
    mapSys.updateObjective(dt, pObj, eObj);
    const outcome = combat.evaluateOutcome(pw.getState(), ew.getState(), elapsed);
    if (outcome !== 'ONGOING') {
      return {
        won: outcome === 'MATCH_VICTORY',
        elapsedSec: Number(elapsed.toFixed(1)),
        playerHpPct: Number(((pw.getState().hp / pw.getState().maxHp) * 100).toFixed(1)),
        enemyHpPct: Number(((ew.getState().hp / ew.getState().maxHp) * 100).toFixed(1)),
      };
    }
  }
  return {
    won: pw.getState().hp / pw.getState().maxHp >= ew.getState().hp / ew.getState().maxHp,
    elapsedSec: MATCH_DURATION_SEC,
    playerHpPct: Number(((pw.getState().hp / pw.getState().maxHp) * 100).toFixed(1)),
    enemyHpPct: Number(((ew.getState().hp / ew.getState().maxHp) * 100).toFixed(1)),
  };
}

describe('v3.8 2-Stage Progression Mechanics & KPI Verification', () => {
  it('applies 6s -25% DEF vulnerability when enemy core link breaks', () => {
    const save = createInitialArenaSaveStateV3();
    const pw = new WagonController({
      spawnX: 200,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const ew = new WagonController({
      spawnX: 800,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'MORTAR',
      isEnemy: true,
    });
    const squad = new SquadAISystem();
    squad.reset({ playerLevels: save.mercenaries, stage: 1 });

    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, save.activeSquadIds);
    synergy.configureEnemyStageSynergy('ARENA_TEMPLE', 1, squad.getUnits());
    expect(synergy.getModifiers().enemyLinkActive).toBe(true);
    expect(synergy.getModifiers().enemyLinkBreakDefReduction).toBe(0);

    const coreId = synergy.getModifiers().enemyCoreSupportUnitId!;
    const broken = synergy.onEnemyUnitKilled(coreId);
    expect(broken).toBe(true);
    expect(synergy.getModifiers().enemyLinkBroken).toBe(true);
    expect(synergy.getModifiers().enemyLinkBreakDefReduction).toBe(ENEMY_LINK_BREAK_DEF_REDUCTION);
    expect(synergy.getModifiers().enemyLinkBreakVulnRemainSec).toBeCloseTo(
      ENEMY_LINK_BREAK_VULN_DURATION_SEC,
      2
    );

    const coreUnit = squad.getUnitById(coreId)!;
    coreUnit.alive = false;
    synergy.update(3.0, pw.getState(), squad.getUnits(), 1.0, undefined, ew.getState());
    expect(synergy.getModifiers().enemyLinkBreakDefReduction).toBe(ENEMY_LINK_BREAK_DEF_REDUCTION);
    synergy.update(3.5, pw.getState(), squad.getUnits(), 1.0, undefined, ew.getState());
    expect(synergy.getModifiers().enemyLinkBreakDefReduction).toBe(0);
    expect(synergy.getModifiers().enemyLinkBreakVulnRemainSec).toBe(0);
  });

  it('tracks moving player wagon center in Mobile Wu Xing Formation ([태양 오행진])', () => {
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
      spawnX: 900,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
      isEnemy: true,
    });
    const squad = new SquadAISystem();
    squad.reset({ playerLevels: save.mercenaries, stage: 1 });

    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, save.activeSquadIds);

    // Charge combo gauge over time
    for (let i = 0; i < 200; i++) {
      synergy.update(0.1, pw.getState(), squad.getUnits(), 1.0, mapSys, ew.getState());
      if (synergy.getModifiers().comboGauge >= 100) break;
    }
    expect(synergy.tryActivateFormationCombo(pw.getState())).toBe(true);
    expect(synergy.getModifiers().comboCenterX).toBe(300);
    expect(synergy.getModifiers().comboCenterY).toBe(360);
    expect(synergy.getModifiers().comboRadiusPx).toBe(FORMATION_COMBO_RADIUS_PX);

    // Move player wagon East & North -> domain center must track real-time wagon coordinates
    pw.update(0.5, 1, -0.5, mapSys, 1.0);
    synergy.update(0.1, pw.getState(), squad.getUnits(), 1.0, mapSys, ew.getState());
    expect(synergy.getModifiers().comboCenterX).toBeCloseTo(pw.getState().x, 5);
    expect(synergy.getModifiers().comboCenterY).toBeCloseTo(pw.getState().y, 5);
  });

  it('enforces enemy-tier capped growth (highestUnlockedStage) and 35% defeat consolation', () => {
    expect(DEFEAT_CONSOLATION_RATE).toBe(0.35);
    expect(computeGrowthLevelCap(1, false)).toBe(STAGE_RECOMMENDED_LEVELS[0] + 1); // Lv.2
    expect(computeGrowthLevelCap(4, false)).toBe(STAGE_RECOMMENDED_LEVELS[3] + 1); // Lv.6
    expect(computeGrowthLevelCap(10, true)).toBe(50);

    const store = createArenaSaveStore({
      ...createInitialArenaSaveStateV3(),
      currencies: {
        ...createInitialArenaSaveStateV3().currencies,
        gold: 99999,
        steelPlates: 50,
      },
    });

    // At Stage 1 (cap Lv.2), Lv.1 -> Lv.2 succeeds, Lv.2 -> Lv.3 is blocked
    expect(store.getState().upgradeWagonArmor()).toBe(true);
    expect(store.getState().wagon.armorLv).toBe(2);
    expect(computeWagonUpgradeCost(2, false, computeGrowthLevelCap(1, false)).cappedByStage).toBe(true);
    expect(store.getState().upgradeWagonArmor()).toBe(false);
    expect(store.getState().upgradeCharacterLevel('tarek')).toBe(true);
    expect(computeHeroLevelCost(2, false, computeGrowthLevelCap(1, false)).cappedByStage).toBe(true);
    expect(store.getState().upgradeCharacterLevel('tarek')).toBe(false);

    // Winning Stage 1 unlocks Stage 2 -> cap expands to Lv.3
    const winReward = store.getState().settleMatchReward(true, 1.0, 1);
    expect(winReward.gold).toBe(180);
    expect(store.getState().matchStats.highestUnlockedStage).toBe(2);
    expect(store.getState().upgradeWagonArmor()).toBe(true);
    expect(store.getState().wagon.armorLv).toBe(3);

    // Losing Stage 2 pays 35% gold and does NOT regress highestUnlockedStage
    const lossReward = computeMatchReward(2, 0, false);
    expect(lossReward.gold).toBe(Math.floor(255 * 0.35));

    // Legacy save migration sets highestUnlockedStage safely
    const legacy = JSON.parse(JSON.stringify(createInitialArenaSaveStateV3()));
    delete legacy.matchStats.highestUnlockedStage;
    legacy.matchStats.currentStage = 4;
    const migrated = sanitizeArenaSaveStateV3(legacy)!;
    expect(migrated.matchStats.highestUnlockedStage).toBe(4);
  });

  it('meets Stage 1-10 KPI targets (35-85s avg tempo, 25-55% player HP, >=1.8x strategy leverage)', () => {
    const optResults: Array<{ stage: number; won: boolean; elapsedSec: number; playerHpPct: number; enemyHpPct: number }> = [];
    for (let s = 1; s <= 10; s++) {
      const res = simulateHeadlessMatch({
        stage: s,
        growthLv: STAGE_RECOMMENDED_LEVELS[s - 1],
        turret: OPTIMAL_STAGE_STRATEGY[s].turret,
        squadIds: OPTIMAL_STAGE_STRATEGY[s].squad,
      });
      optResults.push({ stage: s, ...res });
    }

    const avgSec = optResults.reduce((acc, r) => acc + r.elapsedSec, 0) / optResults.length;
    const avgHp = optResults.reduce((acc, r) => acc + r.playerHpPct, 0) / optResults.length;

    // Strategy leverage check on Stage 2 (WIND core: STEEL counter HARPOON vs resisted SAND MORTAR + broken synergy)
    const s2Optimal = optResults[1];
    const s2Broken = simulateHeadlessMatch({
      stage: 2,
      growthLv: STAGE_RECOMMENDED_LEVELS[1],
      turret: 'MORTAR',
      squadIds: ['tarek', 'harun', 'lili', 'aziz'],
    });

    console.log('[KPI HEADLESS S1-S10 OPTIMAL]', JSON.stringify(optResults));
    console.log(
      '[KPI SUMMARY]',
      JSON.stringify({ avgSec: Number(avgSec.toFixed(1)), avgHp: Number(avgHp.toFixed(1)), s2Optimal, s2Broken })
    );

    expect(optResults.every((r) => r.won)).toBe(true);
    expect(avgSec).toBeGreaterThanOrEqual(35);
    expect(avgSec).toBeLessThanOrEqual(85);
    expect(avgHp).toBeGreaterThanOrEqual(25);
    expect(avgHp).toBeLessThanOrEqual(55);
    expect(s2Broken.won).toBe(false);
    expect(s2Optimal.playerHpPct - s2Broken.playerHpPct).toBeGreaterThanOrEqual(25);
  });
});
