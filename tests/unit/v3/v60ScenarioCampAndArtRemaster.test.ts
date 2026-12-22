import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARENA_MAP_SPECS, getArenaMapByStage } from '@/data/arenaMapData';
import {
  FORMATION_COMBO_SPEC,
  PAIR_LINK_SKILL_SPECS,
  getGateMilestonePreview,
  getKasimCampBriefing,
  getMercenaryUnlockGate,
  getStageScenarioSpec,
  getTurretUnlockGate,
  isHeroPromotionUnlocked,
  isSupplyTentUnlocked,
} from '@/data/rosterSynergyData';
import {
  createArenaSaveStore,
  createInitialArenaSaveStateV3,
  sanitizeArenaSaveStateV3,
} from '@/data/saveStore';
import {
  computeHeroPromoteCost,
  computeMatchReward,
  computeWagonUpgradeCost,
} from '@/systems/UpgradeEconomy';

const WORKSPACE_ROOT = resolve(__dirname, '../../..');

describe('v6.0 Scenario-Integrated UX & Casual Art Remaster Contracts', () => {
  it('assigns bright ARENA_OASIS to Gate 1 and uses plain-Korean adventure terminology', () => {
    expect(getStageScenarioSpec(1).arenaMapId).toBe('ARENA_OASIS');
    expect(getArenaMapByStage(1).id).toBe('ARENA_OASIS');
    expect(ARENA_MAP_SPECS.ARENA_OASIS.stageRangeLabel).toBe('Lv.1 · 3 · 6 · 7');
    expect(ARENA_MAP_SPECS.ARENA_TEMPLE.stageRangeLabel).toBe('Lv.5 · 9 · 10');

    expect(FORMATION_COMBO_SPEC.name).toBe('원소 총공격');
    const pairNames = PAIR_LINK_SKILL_SPECS.map((p) => p.name);
    expect(pairNames).toEqual([
      '화염 돌풍',
      '태양 대지',
      '모래 강철',
      '강철 오아시스',
      '물결 폭풍',
    ]);
    expect(getKasimCampBriefing(1, ['tarek', 'sera', 'zara', 'lili'], 'HARPOON')).toContain(
      '폭풍'
    );
  });

  it('consolidates economy into 2 currencies (gold + gears) and migrates legacy plates/tomes losslessly', () => {
    const r1 = computeMatchReward(1, 0, true, 1.0);
    expect(r1.gold).toBe(180);
    expect(r1.gears).toBe(3);
    expect(r1.steelPlates).toBe(0);
    expect(r1.trainingTomes).toBe(0);

    // Wagon breakthrough uses gears at Lv.4 -> Lv.5 (nextLv = 5)
    expect(computeWagonUpgradeCost(4).gears).toBe(1);
    expect(computeWagonUpgradeCost(4).steelPlates).toBe(0);
    expect(computeWagonUpgradeCost(1).gears).toBe(0);

    // Star promotion uses ancient gears only
    expect(computeHeroPromoteCost(1)).toEqual({ gears: 3, tomes: 0, maxed: false });
    expect(computeHeroPromoteCost(2)).toEqual({ gears: 5, tomes: 0, maxed: false });
    expect(computeHeroPromoteCost(3)).toEqual({ gears: 9, tomes: 0, maxed: false });
    expect(computeHeroPromoteCost(4)).toEqual({ gears: 16, tomes: 0, maxed: false });

    // Legacy save with steelPlates=4, trainingTomes=3 converts to gears += 7
    const migrated = sanitizeArenaSaveStateV3({
      schemaVersion: '3.0.0',
      currencies: { gold: 500, gears: 5, steelPlates: 4, trainingTomes: 3 },
      matchStats: { currentStage: 1, highestUnlockedStage: 1, totalMatches: 0, winsCount: 0 },
    });
    expect(migrated).not.toBeNull();
    expect(migrated!.currencies.gears).toBe(12);
    expect(migrated!.currencies.steelPlates).toBe(0);
    expect(migrated!.currencies.trainingTomes).toBe(0);
    expect(migrated!.prologueSeen).toBe(false);
  });

  it('unlocks turrets, comrades, supply tent, and promotion progressively across Gates 1-4', () => {
    const fresh = createInitialArenaSaveStateV3();
    expect(fresh.wagon.unlockedTurrets).toEqual(['HARPOON']);
    expect(fresh.mercenaries.harun.unlocked).toBe(false);
    expect(fresh.mercenaries.bark.unlocked).toBe(false);
    expect(fresh.mercenaries.aziz.unlocked).toBe(false);
    expect(fresh.mercenaries.nadia.unlocked).toBe(false);
    expect(isSupplyTentUnlocked(1)).toBe(false);
    expect(isHeroPromotionUnlocked(1)).toBe(false);
    expect(getMercenaryUnlockGate('harun')).toBe(1);
    expect(getTurretUnlockGate('MORTAR')).toBe(2);
    expect(getTurretUnlockGate('LASER')).toBe(4);
    expect(getGateMilestonePreview(1)?.shortBadge).toBe('+하룬·보급소');

    const store = createArenaSaveStore(fresh);
    // Locked comrade cannot be swapped in, promotion locked before Gate 4
    expect(store.getState().swapActiveSquadMember(0, 'harun')).toBe(false);
    expect(store.getState().promoteCharacterStar('tarek')).toBe(false);

    // Clear Gate 1 -> unlocks Harun + Supply Tent
    const s1 = store.getState().settleMatchReward(true, 1.0, 1);
    expect(s1.milestoneUnlocks).toContain('⛰ 하룬 구출 합류');
    expect(store.getState().mercenaries.harun.unlocked).toBe(true);
    expect(isSupplyTentUnlocked(store.getState().matchStats.highestUnlockedStage)).toBe(true);

    // Clear Gate 2 -> unlocks MORTAR + Bark
    const s2 = store.getState().settleMatchReward(true, 1.0, 2);
    expect(s2.milestoneUnlocks).toContain('⛰ 화염 박격포 복구');
    expect(store.getState().wagon.unlockedTurrets).toContain('MORTAR');
    expect(store.getState().mercenaries.bark.unlocked).toBe(true);

    // Clear Gate 3 -> unlocks Aziz + Hero Star Promotion
    const s3 = store.getState().settleMatchReward(true, 1.0, 3);
    expect(s3.milestoneUnlocks).toContain('★ 대원 승급 개방');
    expect(store.getState().mercenaries.aziz.unlocked).toBe(true);
    expect(isHeroPromotionUnlocked(store.getState().matchStats.highestUnlockedStage)).toBe(true);
    expect(store.getState().promoteCharacterStar('tarek')).toBe(true);

    // Clear Gate 4 -> unlocks LASER + Nadia (full 9-hero, 3-turret roster in canonical cycle order!)
    const s4 = store.getState().settleMatchReward(true, 1.0, 4);
    expect(s4.milestoneUnlocks).toContain('☀ 열선 레이저 복구');
    expect(store.getState().wagon.unlockedTurrets).toEqual(['HARPOON', 'LASER', 'MORTAR']);
    expect(store.getState().mercenaries.nadia.unlocked).toBe(true);
    expect(store.getState().cycleWagonTurret()).toBe('LASER');
    expect(store.getState().cycleWagonTurret()).toBe('MORTAR');
    expect(store.getState().cycleWagonTurret()).toBe('HARPOON');
  });

  it('removes leftover pixel-art flags in CSS and ArenaRenderer for smooth HD rendering', () => {
    const css = readFileSync(resolve(WORKSPACE_ROOT, 'src/index.css'), 'utf-8');
    const renderer = readFileSync(resolve(WORKSPACE_ROOT, 'src/render/ArenaRenderer.ts'), 'utf-8');

    expect(css).not.toContain('image-rendering: pixelated');
    expect(css).not.toContain('image-rendering: crisp-edges');
    expect(renderer).not.toContain('imageSmoothingEnabled = false');
    expect(renderer).toContain("imageSmoothingQuality = 'high'");
  });
});
