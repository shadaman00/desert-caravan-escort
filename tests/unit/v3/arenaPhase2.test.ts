import { describe, it, expect } from 'vitest';
import { ARENA_MAP_SPECS, ENEMY_SPAWN, PLAYER_SPAWN } from '@/data/arenaMapData';
import {
  MANUAL_LOCKON_DAMAGE_MULT,
  SUDDEN_DEATH_DAMAGE_MULT,
  SUPPORT_ORDER,
  WEAK_MARK_SERA_CRIT_MULT,
  WEAK_MARK_SERA_PEN,
  computeSupportStats,
} from '@/data/rosterSynergyData';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import {
  ArenaCombatSystem,
  computeArenaDamage,
} from '@/systems/ArenaCombatSystem';
import { ArenaMapSystem } from '@/systems/ArenaMapSystem';
import {
  ENEMY_WAGON_TARGET_ID,
  SquadAISystem,
} from '@/systems/SquadAISystem';
import { WagonController } from '@/systems/WagonController';

describe('PRD v3.0 Phase 2 — Roster, 5v5 AI FSM, Combat & Victory Resolution', () => {
  it('computes 5v5 support unit stats across player and enemy stage tiers', () => {
    const pTarek = computeSupportStats('tarek', 1, 'PLAYER', 1);
    const eTarekS1 = computeSupportStats('tarek', 1, 'ENEMY', 1);
    const eTarekS4 = computeSupportStats('tarek', 4, 'ENEMY', 4);

    expect(pTarek.hp).toBe(460);
    expect(pTarek.atk).toBe(25);
    expect(eTarekS1.hp).toBeLessThan(pTarek.hp);
    expect(eTarekS4.hp).toBeGreaterThan(eTarekS1.hp);
  });

  it('implements computeArenaDamage formula with weakMark, lock-on & sudden death multipliers', () => {
    const base = computeArenaDamage({
      atk: 40,
      targetDef: 10,
    });
    expect(base).toBe(30);

    const seraCritOnWeakMark = computeArenaDamage({
      atk: 40,
      targetDef: 10,
      armorPen: WEAK_MARK_SERA_PEN,
      critMult: WEAK_MARK_SERA_CRIT_MULT,
    });
    // (40 - 10 * 0.7) * 1.6 = 33 * 1.6 = 52.8 -> floor = 52
    expect(seraCritOnWeakMark).toBe(52);

    const lockedSuddenDeath = computeArenaDamage({
      atk: 40,
      targetDef: 10,
      lockOnMult: MANUAL_LOCKON_DAMAGE_MULT,
      suddenDeathMult: SUDDEN_DEATH_DAMAGE_MULT,
    });
    // 30 * 1.25 * 1.5 = 56.25 -> 56
    expect(lockedSuddenDeath).toBe(56);
  });

  it('runs SquadAISystem FSM priorities and 8-second respawn near own wagon', () => {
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
    squad.reset({
      playerLevels: save.mercenaries,
      stage: 1,
    });

    expect(squad.getAliveCount('PLAYER')).toBe(SUPPORT_ORDER.length);
    expect(squad.getAliveCount('ENEMY')).toBe(SUPPORT_ORDER.length);

    // Move an enemy unit inside 140px of player wagon -> Tarek must intercept it
    const enemyTarek = squad.getUnitById('enemy_tarek')!;
    enemyTarek.x = PLAYER_SPAWN.x + 80;
    enemyTarek.y = PLAYER_SPAWN.y;

    // Put weakMark on enemy_zara -> Sera must prioritize enemy_zara
    const enemyZara = squad.getUnitById('enemy_zara')!;
    enemyZara.weakMarkRemainSec = 5.0;

    squad.forceEvaluate(playerWagon.getState(), enemyWagon.getState());

    expect(squad.getUnitById('player_tarek')!.targetId).toBe('enemy_tarek');
    expect(squad.getUnitById('player_sera')!.targetId).toBe('enemy_zara');

    // Lili evades enemy within 120px
    const pLili = squad.getUnitById('player_lili')!;
    enemyZara.x = pLili.x + 40;
    enemyZara.y = pLili.y;
    squad.forceEvaluate(playerWagon.getState(), enemyWagon.getState());
    expect(pLili.desiredX).toBeLessThan(pLili.x);

    // 8s respawn check
    const pTarek = squad.getUnitById('player_tarek')!;
    squad.markUnitDead(pTarek);
    expect(pTarek.alive).toBe(false);
    expect(pTarek.respawnTimerSec).toBe(8.0);

    for (let i = 0; i < 80; i++) {
      squad.update(0.1, playerWagon.getState(), enemyWagon.getState(), mapSys);
    }
    expect(pTarek.alive).toBe(true);
    expect(pTarek.hp).toBe(pTarek.maxHp);
  });

  it('handles dash invulnerability, knockback, manual lock-on, and victory/defeat evaluation', () => {
    const save = createInitialArenaSaveStateV3();
    const mapSys = new ArenaMapSystem(ARENA_MAP_SPECS.ARENA_OASIS);
    const playerWagon = new WagonController({
      spawnX: 500,
      spawnY: 360,
      engineLv: 1,
      armorLv: 1,
      equippedTurret: 'LASER',
    });
    const enemyWagon = new WagonController({
      spawnX: 720,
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
      enemyWagonX: 720,
      enemyWagonY: 360,
      playerLevels: save.mercenaries,
      stage: 1,
    });
    const combat = new ArenaCombatSystem();
    combat.reset();

    // Dash makes player wagon invulnerable and knocks back adjacent enemy units
    expect(playerWagon.tryDash(1, 0)).toBe(true);
    expect(playerWagon.isInvulnerable()).toBe(true);
    const beforeHp = playerWagon.getState().hp;
    playerWagon.takeDamage(200);
    expect(playerWagon.getState().hp).toBe(beforeHp);

    const foeTarek = squad.getUnitById('enemy_tarek')!;
    foeTarek.x = playerWagon.getState().x + 30;
    foeTarek.y = playerWagon.getState().y;
    const foeBeforeX = foeTarek.x;

    combat.update(0.05, {
      playerWagon,
      enemyWagon,
      squadAI: squad,
      mapSystem: mapSys,
      playerTurretLevels: save.wagon.turretLevels,
      stage: 1,
      matchElapsedSec: 10,
    });
    expect(combat.getFrameEvents().dashKnockback).toBe(true);
    expect(foeTarek.x).toBeGreaterThan(foeBeforeX);

    // Manual lock-on selection on Enemy Wagon
    const locked = combat.selectManualTargetAtWorld(
      720,
      360,
      enemyWagon.getState(),
      squad.getUnits()
    );
    expect(locked).toBe(ENEMY_WAGON_TARGET_ID);

    // Victory / Defeat / 180s Tie-breaker
    expect(combat.evaluateOutcome(playerWagon.getState(), enemyWagon.getState(), 40)).toBe(
      'ONGOING'
    );
    enemyWagon.takeDamage(5000);
    expect(combat.evaluateOutcome(playerWagon.getState(), enemyWagon.getState(), 40)).toBe(
      'MATCH_VICTORY'
    );

    enemyWagon.heal(500);
    expect(combat.evaluateOutcome(playerWagon.getState(), enemyWagon.getState(), 180)).toBe(
      'MATCH_VICTORY'
    );
    // Advance past 0.4s dash invulnerability before fatal hit
    playerWagon.update(0.5, 0, 0, mapSys);
    expect(playerWagon.isInvulnerable()).toBe(false);
    playerWagon.takeDamage(5000);
    expect(combat.evaluateOutcome(playerWagon.getState(), enemyWagon.getState(), 60)).toBe(
      'MATCH_DEFEAT'
    );
  });
});
