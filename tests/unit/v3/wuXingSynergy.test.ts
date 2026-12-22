import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  DECK_PRESETS,
  ELEMENT_COUNTER_MAP,
  FORMATION_COMBO_SPEC,
  PAIR_LINK_SKILL_SPECS,
  SOLO_RESONANCE_SPECS,
  TURRET_ELEMENT_MAP,
  computeElementCounterMult,
  getHeroSynergyCodexDetail,
  getStageEnemyScout,
  type EnemyStageSynergySpec,
} from '@/data/rosterSynergyData';
import { getEnemyStageSynergySpec } from '@/data/rosterSynergyData';
import {
  CURRENT_SCHEMA_VERSION_V3,
  createArenaSaveStore,
  createInitialArenaSaveStateV3,
  sanitizeArenaSaveStateV3,
} from '@/data/saveStore';
import { ArenaCombatSystem, computeArenaDamage } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem, computeWuXingDeckPreview } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

describe('Desert Wu Xing 5-Element Roster & Synergy System (v3.1 Sprint S1)', () => {
  it('enforces the 5-element star counter ring (SUN > STEEL > WIND > SAND > OASIS > SUN)', () => {
    expect(ELEMENT_COUNTER_MAP.SUN).toBe('STEEL');
    expect(ELEMENT_COUNTER_MAP.STEEL).toBe('WIND');
    expect(ELEMENT_COUNTER_MAP.WIND).toBe('SAND');
    expect(ELEMENT_COUNTER_MAP.SAND).toBe('OASIS');
    expect(ELEMENT_COUNTER_MAP.OASIS).toBe('SUN');

    // Advantage 1.38x
    expect(computeElementCounterMult('SUN', 'STEEL')).toBeCloseTo(1.38, 4);
    expect(computeElementCounterMult('STEEL', 'WIND')).toBeCloseTo(1.38, 4);
    expect(computeElementCounterMult('WIND', 'SAND')).toBeCloseTo(1.38, 4);
    expect(computeElementCounterMult('SAND', 'OASIS')).toBeCloseTo(1.38, 4);
    expect(computeElementCounterMult('OASIS', 'SUN')).toBeCloseTo(1.38, 4);

    // Disadvantage 0.78x
    expect(computeElementCounterMult('STEEL', 'SUN')).toBeCloseTo(0.78, 4);
    expect(computeElementCounterMult('SAND', 'WIND')).toBeCloseTo(0.78, 4);

    // Neutral 1.00x
    expect(computeElementCounterMult('SUN', 'SAND')).toBeCloseTo(1.0, 4);
    expect(computeElementCounterMult('OASIS', 'OASIS')).toBeCloseTo(1.0, 4);

    // Turret element bindings & damage formula integration
    expect(TURRET_ELEMENT_MAP).toEqual({
      HARPOON: 'STEEL',
      LASER: 'SUN',
      MORTAR: 'SAND',
    });
    const base = computeArenaDamage({ atk: 100, targetDef: 0, counterMult: 1.0 });
    const adv = computeArenaDamage({ atk: 100, targetDef: 0, counterMult: 1.38 });
    const dis = computeArenaDamage({ atk: 100, targetDef: 0, counterMult: 0.78 });
    expect(base).toBe(100);
    expect(adv).toBe(138);
    expect(dis).toBe(78);
  });

  it('computes Wu Xing deck preview, tiered live resonance, and broken elements on death', () => {
    const balancedPreset = DECK_PRESETS.find((p) => p.id === 'BALANCED')!;
    const balancedPreview = computeWuXingDeckPreview(balancedPreset.squad);
    expect(balancedPreview.uniqueElementCount).toBe(5);
    expect(balancedPreview.atkBonusMult).toBeCloseTo(1.18, 4);
    expect(balancedPreview.speedBonusMult).toBeCloseTo(1.12, 4);
    expect(balancedPreview.dmgReduction).toBeCloseTo(0.08, 4);
    expect(Object.values(balancedPreview.activePairs).every(Boolean)).toBe(true);

    // Duplicate element squad (KASIM=SUN, TAREK=SAND, HARUN=SAND, LILI=OASIS, AZIZ=OASIS) -> 3 elements (SUN, SAND, OASIS)
    const threeElPreview = computeWuXingDeckPreview(['tarek', 'harun', 'lili', 'aziz']);
    expect(threeElPreview.uniqueElementCount).toBe(3);
    expect(threeElPreview.atkBonusMult).toBeCloseTo(1.06, 4);
    expect(threeElPreview.activePairs.SUN_SAND).toBe(true);
    expect(threeElPreview.activePairs.SAND_STEEL).toBe(false);

    // Live SynergySystem update + broken element detection when Steel dies
    const initSave = createInitialArenaSaveStateV3();
    const playerWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const squadAI = new SquadAISystem();
    squadAI.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: ENEMY_SPAWN.x,
      enemyWagonY: ENEMY_SPAWN.y,
      playerLevels: initSave.mercenaries,
      stage: 1,
      activeSquadIds: ['tarek', 'sera', 'zara', 'lili'],
    });
    const synergy = new SynergySystem();
    synergy.reset(undefined, ['tarek', 'sera', 'zara', 'lili']);
    synergy.update(0.1, playerWagon.getState(), squadAI.getUnits(), 1.0);

    let mods = synergy.getModifiers();
    expect(mods.wuXingResonanceTier).toBe(5);
    expect(mods.brokenElements.STEEL).toBe(false);
    expect(mods.activeElementPairs.SAND_STEEL).toBe(true);

    // Kill Sera (only STEEL ally) -> drops to 4 elements and marks STEEL broken
    const sera = squadAI.getUnits().find((u) => u.team === 'PLAYER' && u.charId === 'sera')!;
    sera.alive = false;
    sera.hp = 0;
    synergy.update(0.1, playerWagon.getState(), squadAI.getUnits(), 1.0);
    mods = synergy.getModifiers();
    expect(mods.wuXingResonanceTier).toBe(4);
    expect(mods.wuXingAtkBonusMult).toBeCloseTo(1.1, 4);
    expect(mods.brokenElements.STEEL).toBe(true);
    expect(mods.activeElementPairs.SAND_STEEL).toBe(false);
    expect(mods.activeElementPairs.STEEL_OASIS).toBe(false);
    expect(mods.activeElementPairs.SUN_SAND).toBe(true);
  });

  it('supports backward-compatible v3.0 save migration, swapActiveSquadMember, and presets', () => {
    // Legacy save lacking harun/nadia/aziz & activeSquadIds
    const migrated = sanitizeArenaSaveStateV3({
      schemaVersion: CURRENT_SCHEMA_VERSION_V3,
      currencies: { gold: 777 },
      mercenaries: {
        tarek: { level: 4, unlocked: true },
        sera: { level: 3, unlocked: true },
        zara: { level: 2, unlocked: true },
        lili: { level: 5, unlocked: true },
      },
      squadGear: { kasim: { level: 2, weaponRarity: 'RARE', trinketRarity: 'COMMON' } },
      starTiers: { kasim: 3 },
    });
    expect(migrated).not.toBeNull();
    const safeMigrated = migrated!;
    expect(safeMigrated.currencies.gold).toBe(777);
    expect(safeMigrated.activeSquadIds).toEqual(['tarek', 'sera', 'zara', 'lili']);
    expect(safeMigrated.mercenaries.harun.level).toBe(1);
    expect(safeMigrated.mercenaries.nadia.level).toBe(1);
    expect(safeMigrated.mercenaries.aziz.level).toBe(1);
    expect(safeMigrated.squadGear.nadia.weaponRarity).toBe('COMMON');
    expect(safeMigrated.starTiers.aziz).toBe(1);

    const initStoreState = createInitialArenaSaveStateV3();
    initStoreState.matchStats.highestUnlockedStage = 5;
    for (const m of ALL_MERCENARY_ORDER) {
      initStoreState.mercenaries[m].unlocked = true;
    }
    const store = createArenaSaveStore(initStoreState);
    expect(ALL_MERCENARY_ORDER).toHaveLength(8);
    expect(CHARACTER_ELEMENT_MAP.harun).toBe('SAND');
    expect(CHARACTER_ELEMENT_MAP.nadia).toBe('WIND');
    expect(CHARACTER_ELEMENT_MAP.aziz).toBe('OASIS');
    expect(CHARACTER_ELEMENT_MAP.bark).toBe('STEEL');

    // Swap slot 0 (tarek) with harun
    expect(store.getState().swapActiveSquadMember(0, 'harun')).toBe(true);
    expect(store.getState().activeSquadIds[0]).toBe('harun');

    // Swapping slot 0 with sera (already at slot 1) swaps their positions cleanly without duplicates
    expect(store.getState().swapActiveSquadMember(0, 'sera')).toBe(true);
    expect(store.getState().activeSquadIds[0]).toBe('sera');
    expect(store.getState().activeSquadIds[1]).toBe('harun');

    store.getState().applyDeckPreset('CONTROL');
    expect(store.getState().activeSquadIds).toEqual(['tarek', 'sera', 'nadia', 'aziz']);
  });

  it('spawns new mercenaries (harun/nadia/aziz) and executes combat ticks cleanly', () => {
    const initSave = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_CANYON);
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
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'LASER',
    });
    const squadAI = new SquadAISystem();
    squadAI.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: ENEMY_SPAWN.x,
      enemyWagonY: ENEMY_SPAWN.y,
      playerLevels: initSave.mercenaries,
      activeSquadIds: ['harun', 'sera', 'nadia', 'aziz'],
      stage: 3,
    });

    const pUnits = squadAI.getUnits().filter((u) => u.team === 'PLAYER');
    expect(pUnits.map((u) => u.charId)).toEqual(['harun', 'sera', 'nadia', 'aziz']);
    expect(pUnits.map((u) => u.element)).toEqual(['SAND', 'STEEL', 'WIND', 'OASIS']);

    const scout = getStageEnemyScout(3);
    expect(scout.stage).toBe(3);
    expect(scout.squadElements).toHaveLength(4);

    const synergy = new SynergySystem();
    synergy.reset(undefined, ['harun', 'sera', 'nadia', 'aziz']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    for (let i = 0; i < 60; i++) {
      synergy.update(0.05, playerWagon.getState(), squadAI.getUnits(), 1.0);
      squadAI.update(0.05, playerWagon.getState(), enemyWagon.getState(), mapSys, 1.0, 0);
      combat.update(0.05, {
        playerWagon,
        enemyWagon,
        squadAI,
        mapSystem: mapSys,
        playerTurretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
        stage: 3,
        matchElapsedSec: i * 0.05,
        synergySystem: synergy,
      });
    }
    expect(squadAI.getUnits().length).toBe(8);
  });

  it('activates Tier-1 solo resonance, Tier-2 pair link beam, and Tier-3 formation combo [태양 오행진]', () => {
    const initSave = createInitialArenaSaveStateV3();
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
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const squadAI = new SquadAISystem();
    squadAI.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: ENEMY_SPAWN.x,
      enemyWagonY: ENEMY_SPAWN.y,
      playerLevels: initSave.mercenaries,
      activeSquadIds: ['sera', 'tarek', 'zara', 'lili'],
      stage: 1,
    });

    // Position player pair close together (<240px) so pair link fires cleanly
    const units = squadAI.getMutableUnits();
    for (const u of units) {
      if (u.team === 'PLAYER') {
        u.x = playerWagon.getState().x + 40;
        u.y = playerWagon.getState().y;
      }
    }

    const synergy = new SynergySystem();
    synergy.reset(undefined, ['sera', 'tarek', 'zara', 'lili']);
    const combat = new ArenaCombatSystem();
    combat.reset();

    // Tier-1 Solo Resonance checks for Harpoon (sera), Laser (kasim), Mortar (tarek)
    expect(SOLO_RESONANCE_SPECS.sera).toBeDefined();
    expect(SOLO_RESONANCE_SPECS.kasim).toBeDefined();
    expect(SOLO_RESONANCE_SPECS.tarek).toBeDefined();

    synergy.update(0.05, playerWagon.getState(), units, 1.0, mapSys);
    let mods = synergy.getModifiers();
    expect(mods.soloResonanceActive.sera).toBe(true);
    expect(mods.recentPairSkillTrigger).not.toBeNull();
    expect(synergy.beamPool.getActiveCount()).toBeGreaterThanOrEqual(1);

    combat.update(0.05, {
      playerWagon,
      enemyWagon,
      squadAI,
      mapSystem: mapSys,
      playerTurretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
      stage: 1,
      matchElapsedSec: 0.05,
      synergySystem: synergy,
    });
    expect(combat.getFrameEvents().pairSkillTriggered).toBe(true);

    // Switch turret to verify Laser (kasim) & Mortar (tarek) solo resonance
    playerWagon.setEquippedTurret('LASER');
    synergy.update(0.05, playerWagon.getState(), units, 1.0, mapSys);
    expect(synergy.getModifiers().soloResonanceActive.kasim).toBe(true);

    playerWagon.setEquippedTurret('MORTAR');
    synergy.update(0.05, playerWagon.getState(), units, 1.0, mapSys);
    expect(synergy.getModifiers().soloResonanceActive.tarek).toBe(true);

    // Tier-3 Formation Combo [태양 오행진]
    expect(FORMATION_COMBO_SPEC.minElements).toBe(3);
    expect(PAIR_LINK_SKILL_SPECS.length).toBeGreaterThanOrEqual(5);

    const baseMods = synergy.getModifiers();
    expect(baseMods.comboEnemyDefReduction).toBe(0);
    const dmgBefore = computeArenaDamage({ atk: 200, targetDef: 100 });

    // Charge combo gauge to 100 across ticks and activate
    for (let i = 0; i < 40; i++) {
      synergy.update(0.5, playerWagon.getState(), units, 1.0, mapSys);
      if (synergy.getModifiers().comboGauge >= 100) break;
    }
    const activated = synergy.tryActivateFormationCombo();
    expect(activated).toBe(true);

    mods = synergy.getModifiers();
    expect(mods.comboActiveRemainSec).toBeGreaterThan(0);
    expect(mods.comboAllyAtkSpeedMult).toBeCloseTo(1.3, 5);
    expect(mods.comboEnemyDefReduction).toBeCloseTo(0.25, 5);

    const reducedDef = 100 * (1 - mods.comboEnemyDefReduction);
    const dmgDuringCombo = computeArenaDamage({ atk: 200, targetDef: reducedDef });
    expect(dmgDuringCombo).toBeGreaterThan(dmgBefore);
  });

  it('applies +30% enemy core counter armor break and triggers BREAK when core support unit falls', () => {
    const initSave = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_CANYON);
    const canyonSpec: EnemyStageSynergySpec = getEnemyStageSynergySpec('ARENA_CANYON', 2);
    // SSOT: Stage 2 enemy leader is WIND -> counter is STEEL (HARPOON)
    expect(canyonSpec.coreElement).toBe('WIND');
    expect(canyonSpec.counterElement).toBe('STEEL');

    const playerWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    // Put enemy wagon well within HARPOON range
    const enemyWagon = new WagonController({
      spawnX: PLAYER_SPAWN.x + 220,
      spawnY: PLAYER_SPAWN.y,
      engineLv: 2,
      armorLv: 5,
      equippedTurret: 'MORTAR',
    });
    const squadAI = new SquadAISystem();
    squadAI.reset({
      playerWagonX: PLAYER_SPAWN.x,
      playerWagonY: PLAYER_SPAWN.y,
      enemyWagonX: PLAYER_SPAWN.x + 220,
      enemyWagonY: PLAYER_SPAWN.y,
      playerLevels: initSave.mercenaries,
      activeSquadIds: ['harun', 'sera', 'nadia', 'aziz'],
      stage: 2,
    });

    const synergy = new SynergySystem();
    synergy.reset(undefined, ['harun', 'sera', 'nadia', 'aziz']);
    synergy.configureEnemyStageSynergy('ARENA_CANYON', 2, squadAI.getUnits());
    synergy.update(0.05, playerWagon.getState(), squadAI.getUnits(), 1.0, mapSys);

    let mods = synergy.getModifiers();
    expect(mods.enemyCoreElement).toBe('WIND');
    const coreUnitId = mods.enemyCoreSupportUnitId;
    expect(coreUnitId).toBeTruthy();
    expect(mods.enemyLinkActive).toBe(true);
    expect(mods.enemyLinkBroken).toBe(false);
    expect(mods.enemyWagonDmgReduction).toBeGreaterThan(0);

    // Move enemy escorts slightly off the direct firing line so HARPOON hits enemyWagon directly
    for (const u of squadAI.getMutableUnits()) {
      if (u.team === 'ENEMY') {
        u.y = PLAYER_SPAWN.y - 110;
      }
    }

    // HARPOON is STEEL element, which counters WIND (+30% Armor Break)
    const combat = new ArenaCombatSystem();
    combat.reset();
    combat.selectManualTargetAtWorld(
      enemyWagon.getState().x,
      enemyWagon.getState().y,
      enemyWagon.getState(),
      squadAI.getUnits()
    );
    let sawArmorBreak = false;
    for (let i = 0; i < 60; i++) {
      synergy.update(0.05, playerWagon.getState(), squadAI.getUnits(), 1.0, mapSys);
      combat.update(0.05, {
        playerWagon,
        enemyWagon,
        squadAI,
        mapSystem: mapSys,
        playerTurretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
        stage: 2,
        matchElapsedSec: i * 0.05,
        synergySystem: synergy,
      });
      if (combat.getFrameEvents().armorBreakHit) {
        sawArmorBreak = true;
        break;
      }
    }
    expect(sawArmorBreak).toBe(true);

    // Kill core support unit and verify BREAK
    const coreUnit = squadAI.getUnitById(coreUnitId!);
    expect(coreUnit).not.toBeNull();
    squadAI.markUnitDead(coreUnit!);
    const broke = synergy.onEnemyUnitKilled(coreUnitId!);
    expect(broke).toBe(true);
    synergy.update(0.05, playerWagon.getState(), squadAI.getUnits(), 1.0, mapSys);
    mods = synergy.getModifiers();
    expect(mods.enemyLinkActive).toBe(false);
    expect(mods.enemyLinkBroken).toBe(true);
    expect(mods.enemyWagonDmgReduction).toBe(0);
  });

  it('builds complete hero synergy codex details for all 3 synergy tiers and counters', () => {
    const detail = getHeroSynergyCodexDetail('sera', ['harun', 'sera', 'nadia', 'aziz'], 'HARPOON');
    expect(detail.solo.id).toBe(SOLO_RESONANCE_SPECS.sera.id);
    expect(detail.soloFulfilled).toBe(true);
    expect(detail.pairs.length).toBeGreaterThan(0);
    expect(detail.formation.name).toBe(FORMATION_COMBO_SPEC.name);
    expect(detail.strongAgainst).toBe(ELEMENT_COUNTER_MAP[CHARACTER_ELEMENT_MAP.sera]);
    expect(detail.weakAgainst).toBeDefined();
  });

  it('keeps getStageEnemyScout and getEnemyStageSynergySpec synchronized via SSOT across stages 1-10', () => {
    for (let s = 1; s <= 10; s++) {
      const scout = getStageEnemyScout(s);
      const spec = getEnemyStageSynergySpec(scout.arenaMapId, s);
      expect(spec.coreElement).toBe(scout.leaderElement);
      expect(spec.counterElement).toBe(scout.recommendedCounter);
      expect(spec.counterTurret).toBe(scout.recommendedTurret);
      expect(ELEMENT_COUNTER_MAP[spec.counterElement]).toBe(spec.coreElement);
    }

    // Stage 4: Canyon SUN core -> only OASIS (aziz) counters it, not STEEL (sera)
    const stage4Scout = getStageEnemyScout(4);
    const stage4Spec = getEnemyStageSynergySpec('ARENA_CANYON', 4);
    expect(stage4Spec.coreElement).toBe('SUN');
    expect(stage4Spec.counterElement).toBe('OASIS');
    expect(CHARACTER_ELEMENT_MAP.aziz).toBe(stage4Scout.recommendedCounter);
    expect(CHARACTER_ELEMENT_MAP.sera).not.toBe(stage4Scout.recommendedCounter);
  });
});
