import { describe, it, expect } from 'vitest';
import {
  COMBAT_TEMPO_SCALE,
  MAX_FIRE_RATE_MULT,
  MAX_MOVE_SPEED_MULT,
  PROJECTILE_SPEED_SCALE,
  SUPPORT_UNIT_DAMAGE_TAKEN_MULT,
  TURRET_VS_UNIT_DAMAGE_MULT,
  WAGON_FLOAT_TEXT_BATCH_SEC,
  WAGON_TURRET_COMBAT_SPECS,
} from '@/data/rosterSynergyData';
import { ARENA_MAP_SPECS } from '@/data/arenaMapData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import { SquadAISystem } from '@/systems/SquadAISystem';
import { SynergySystem } from '@/systems/SynergySystem';
import { WagonController } from '@/systems/WagonController';

describe('Combat Pacing & Readability Overhaul', () => {
  it('locks fixed 0.75x tempo, -30% projectiles, balanced turret DPS, and buff caps', () => {
    expect(COMBAT_TEMPO_SCALE).toBe(0.75);
    expect(PROJECTILE_SPEED_SCALE).toBe(0.7);
    expect(MAX_FIRE_RATE_MULT).toBe(1.45);
    expect(MAX_MOVE_SPEED_MULT).toBe(1.3);
    expect(SUPPORT_UNIT_DAMAGE_TAKEN_MULT).toBe(0.7);
    expect(TURRET_VS_UNIT_DAMAGE_MULT).toBe(0.65);
    expect(WAGON_FLOAT_TEXT_BATCH_SEC).toBe(0.35);

    expect(WAGON_TURRET_COMBAT_SPECS.HARPOON.projSpeed).toBe(392);
    expect(WAGON_TURRET_COMBAT_SPECS.LASER.projSpeed).toBe(588);
    expect(WAGON_TURRET_COMBAT_SPECS.LASER.cooldownSec).toBe(0.45);
    expect(WAGON_TURRET_COMBAT_SPECS.MORTAR.projSpeed).toBe(301);

    const harpoonDps =
      WAGON_TURRET_COMBAT_SPECS.HARPOON.atk / WAGON_TURRET_COMBAT_SPECS.HARPOON.cooldownSec;
    const laserDps =
      WAGON_TURRET_COMBAT_SPECS.LASER.atk / WAGON_TURRET_COMBAT_SPECS.LASER.cooldownSec;
    const mortarDps =
      WAGON_TURRET_COMBAT_SPECS.MORTAR.atk / WAGON_TURRET_COMBAT_SPECS.MORTAR.cooldownSec;

    const maxDps = Math.max(harpoonDps, laserDps, mortarDps);
    const minDps = Math.min(harpoonDps, laserDps, mortarDps);
    expect(maxDps / minDps).toBeLessThan(1.25);
  });

  it('scales non-turret projectile speeds by 0.70x and caps stacked fire rate at 1.45x', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: 400,
      spawnY: 360,
      headingRad: 0,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: 620,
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
      enemyWagonX: 620,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
      activeSquadIds: ['sera'],
    });

    const seenKinds = new Map<string, number>();
    const combatCapped = new ArenaCombatSystem();
    combatCapped.reset();
    for (let i = 0; i < 40; i++) {
      combatCapped.update(0.05, {
        playerWagon,
        enemyWagon,
        squadAI: squad,
        mapSystem: mapSys,
        playerTurretLevels: save.wagon.turretLevels,
        stage: 1,
        matchElapsedSec: i * 0.05,
        playerFireRateMult: 3.0,
      });
      combatCapped.projectilePool.forEachActive((p) => {
        if (!seenKinds.has(p.kind)) {
          seenKinds.set(p.kind, Math.hypot(p.vx, p.vy));
        }
      });
    }

    // Harpoon turret uses explicit 392 speed; Sera arrow is scaled from 460 -> 322 (460 * 0.7)
    expect(seenKinds.get('HARPOON')).toBeCloseTo(WAGON_TURRET_COMBAT_SPECS.HARPOON.projSpeed, 1);
    if (seenKinds.has('SERA_ARROW')) {
      expect(seenKinds.get('SERA_ARROW')!).toBeCloseTo(460 * PROJECTILE_SPEED_SCALE, 1);
    }

    // Compare fire count at capped 1.45x vs uncapped-attempt 3.0x: must be identical
    const runMatch = (fireRateMult: number): number => {
      const s = new SquadAISystem();
      s.reset({
        playerWagonX: 400,
        playerWagonY: 360,
        enemyWagonX: 620,
        enemyWagonY: 360,
        playerLevels: save.mercenaries,
        stage: 1,
        activeSquadIds: ['sera'],
      });
      const c = new ArenaCombatSystem();
      c.reset();
      let firedCount = 0;
      for (let i = 0; i < 80; i++) {
        c.update(0.05, {
          playerWagon,
          enemyWagon,
          squadAI: s,
          mapSystem: mapSys,
          playerTurretLevels: save.wagon.turretLevels,
          stage: 1,
          matchElapsedSec: i * 0.05,
          playerFireRateMult: fireRateMult,
        });
        if (c.getFrameEvents().harpoonFired) firedCount += 1;
      }
      return firedCount;
    };

    expect(runMatch(3.0)).toBe(runMatch(MAX_FIRE_RATE_MULT));
  });

  it('caps SquadAISystem unit speed buff multiplier at MAX_MOVE_SPEED_MULT (1.30x)', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const pw = new WagonController({
      spawnX: 300,
      spawnY: 360,
      headingRad: 0,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const ew = new WagonController({
      spawnX: 1600,
      spawnY: 360,
      headingRad: Math.PI,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });

    const stepAtBonus = (bonus: number): number => {
      const sq = new SquadAISystem();
      sq.reset({
        playerWagonX: 300,
        playerWagonY: 360,
        enemyWagonX: 1600,
        enemyWagonY: 360,
        playerLevels: save.mercenaries,
        stage: 1,
        activeSquadIds: ['tarek'],
      });
      const tarek = sq.getUnitById('player_tarek')!;
      tarek.x = 200;
      tarek.y = 200;
      const startX = tarek.x;
      const startY = tarek.y;
      sq.update(0.05, pw.getState(), ew.getState(), mapSys, bonus, 0, {
        playerStance: 'CHARGE',
      });
      return Math.hypot(tarek.x - startX, tarek.y - startY);
    };

    const dispAtCap = stepAtBonus(MAX_MOVE_SPEED_MULT);
    const dispAtExcessive = stepAtBonus(2.5);
    expect(dispAtExcessive).toBeCloseTo(dispAtCap, 4);
  });

  it('reduces support unit damage (-30% general, additional -35% vs turrets), suppresses normal unit float text, and batches normal wagon damage over 0.35s', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: 400,
      spawnY: 360,
      headingRad: 0,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'HARPOON',
    });
    const enemyWagon = new WagonController({
      spawnX: 520,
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
      enemyWagonX: 520,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
      activeSquadIds: ['sera'],
    });
    const synergy = new SynergySystem();
    synergy.reset(save.starTiers, ['sera']);

    const combat = new ArenaCombatSystem();
    combat.reset();

    // Direct access to private methods for deterministic contract verification
    type TestCtx = {
      playerWagon: WagonController;
      enemyWagon: WagonController;
      squadAI: SquadAISystem;
      mapSystem: ArenaMapSystem;
      playerTurretLevels: typeof save.wagon.turretLevels;
      stage: number;
      matchElapsedSec: number;
      synergySystem: SynergySystem;
    };
    const internal = combat as unknown as {
      damageUnit: (
        target: ReturnType<SquadAISystem['getUnits']>[number],
        rawDmg: number,
        isCrit: boolean,
        ctx: TestCtx,
        isCounterWeakness?: boolean,
        fromTurret?: boolean
      ) => void;
      damageWagon: (
        wagon: WagonController,
        dmg: number,
        isCrit: boolean,
        targetTeam: 'PLAYER' | 'ENEMY',
        ctx: TestCtx,
        isCounterWeakness?: boolean
      ) => void;
      tickAndFlushWagonDamageBatch: (
        dtSec: number,
        pw: ReturnType<WagonController['getState']>,
        ew: ReturnType<WagonController['getState']>
      ) => void;
    };

    const ctx: TestCtx = {
      playerWagon,
      enemyWagon,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 1,
      synergySystem: synergy,
    };

    const targetUnit = squad.getUnits().find((u) => u.team === 'ENEMY')!;
    const hpBeforeNormal = targetUnit.hp;
    internal.damageUnit(targetUnit, 100, false, ctx, false, false);
    const unitNormalDmg = hpBeforeNormal - targetUnit.hp;
    expect(unitNormalDmg).toBe(Math.round(100 * SUPPORT_UNIT_DAMAGE_TAKEN_MULT));
    // Normal basic hit on support unit creates 0 floating texts
    expect(combat.floatingTextPool.getActiveCount()).toBe(0);

    const hpBeforeTurret = targetUnit.hp;
    internal.damageUnit(targetUnit, 100, false, ctx, false, true);
    const unitTurretDmg = hpBeforeTurret - targetUnit.hp;
    expect(unitTurretDmg).toBeLessThan(unitNormalDmg);
    expect(unitTurretDmg / unitNormalDmg).toBeCloseTo(TURRET_VS_UNIT_DAMAGE_MULT, 1);

    // Critical hit on support unit creates 1 floating text
    internal.damageUnit(targetUnit, 20, true, ctx, false, false);
    expect(combat.floatingTextPool.getActiveCount()).toBe(1);
    combat.floatingTextPool.releaseAll();

    // Multiple normal wagon hits within 0.35s batch into a single floating text upon flush
    const eHpBefore = enemyWagon.getState().hp;
    internal.damageWagon(enemyWagon, 50, false, 'ENEMY', ctx, false);
    internal.damageWagon(enemyWagon, 50, false, 'ENEMY', ctx, false);
    const totalDealt = eHpBefore - enemyWagon.getState().hp;
    expect(combat.floatingTextPool.getActiveCount()).toBe(0);

    internal.tickAndFlushWagonDamageBatch(0.2, playerWagon.getState(), enemyWagon.getState());
    expect(combat.floatingTextPool.getActiveCount()).toBe(0);

    internal.tickAndFlushWagonDamageBatch(0.2, playerWagon.getState(), enemyWagon.getState());
    expect(combat.floatingTextPool.getActiveCount()).toBe(1);

    let flushedText = '';
    combat.floatingTextPool.forEachActive((ft) => {
      flushedText = ft.text;
    });
    expect(flushedText).toBe(`${totalDealt}`);
  });
});
