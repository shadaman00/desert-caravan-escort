import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  ALL_MERCENARY_ORDER,
  CHARACTER_ELEMENT_MAP,
  DECK_PRESETS,
  ELEMENT_COUNTER_MAP,
  TURRET_ELEMENT_MAP,
  computeElementCounterMult,
  getStageEnemyScout,
} from '@/data/rosterSynergyData';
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

    // Advantage 1.30x
    expect(computeElementCounterMult('SUN', 'STEEL')).toBeCloseTo(1.3, 4);
    expect(computeElementCounterMult('STEEL', 'WIND')).toBeCloseTo(1.3, 4);
    expect(computeElementCounterMult('WIND', 'SAND')).toBeCloseTo(1.3, 4);
    expect(computeElementCounterMult('SAND', 'OASIS')).toBeCloseTo(1.3, 4);
    expect(computeElementCounterMult('OASIS', 'SUN')).toBeCloseTo(1.3, 4);

    // Disadvantage 0.85x
    expect(computeElementCounterMult('STEEL', 'SUN')).toBeCloseTo(0.85, 4);
    expect(computeElementCounterMult('SAND', 'WIND')).toBeCloseTo(0.85, 4);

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
    const adv = computeArenaDamage({ atk: 100, targetDef: 0, counterMult: 1.3 });
    const dis = computeArenaDamage({ atk: 100, targetDef: 0, counterMult: 0.85 });
    expect(base).toBe(100);
    expect(adv).toBe(130);
    expect(dis).toBe(85);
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

    const store = createArenaSaveStore();
    expect(ALL_MERCENARY_ORDER).toHaveLength(7);
    expect(CHARACTER_ELEMENT_MAP.harun).toBe('SAND');
    expect(CHARACTER_ELEMENT_MAP.nadia).toBe('WIND');
    expect(CHARACTER_ELEMENT_MAP.aziz).toBe('OASIS');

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
});
