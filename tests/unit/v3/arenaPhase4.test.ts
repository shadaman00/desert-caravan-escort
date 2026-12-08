import { describe, it, expect, beforeEach } from 'vitest';
import {
  SAVE_STORAGE_KEY_V3,
  createArenaSaveStore,
  createInitialArenaSaveStateV3,
  loadArenaSaveStateV3,
} from '@/data/saveStore';
import { DUPLICATE_GEAR_GOLD_REFUND } from '@/data/upgradeItemData';
import {
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeMatchReward,
  computeWagonUpgradeCost,
  getGearStatMultiplier,
  rollChestGearReward,
} from '@/systems/UpgradeEconomy';

describe('PRD v3.0 Phase 4 — Upgrade Economy, Camp Actions & Persistent Save', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('calculates win/defeat reward settlement with stage & streak multipliers', () => {
    const winS1 = computeMatchReward(1, 0, true, 1.0);
    expect(winS1.gold).toBe(180);
    expect(winS1.gears).toBe(3);
    expect(winS1.steelPlates).toBe(1);
    expect(winS1.trainingTomes).toBe(1);
    expect(winS1.chestTier).toBe('common');

    // Streak capped at 5 (+50% max)
    const winS3Streak6 = computeMatchReward(3, 6, true, 1.0);
    // base = 180 + 150 = 330; * 1.5 = 495
    expect(winS3Streak6.gold).toBe(495);
    expect(winS3Streak6.gears).toBe(4);
    expect(winS3Streak6.chestTier).toBe('rare');

    // Defeat pays 45% gold consolation and resets streak
    const lossS2 = computeMatchReward(2, 4, false);
    expect(lossS2.won).toBe(false);
    expect(lossS2.winStreakAfter).toBe(0);
    expect(lossS2.gold).toBe(Math.floor(255 * 0.45));
    expect(lossS2.chestTier).toBeNull();
  });

  it('calculates rebalanced wagon, hero level, promote costs & 30% discount', () => {
    expect(computeWagonUpgradeCost(1).gold).toBe(85);
    expect(computeWagonUpgradeCost(1).steelPlates).toBe(0);
    expect(computeWagonUpgradeCost(5).steelPlates).toBe(1);
    expect(computeWagonUpgradeCost(1, true).gold).toBe(59);

    expect(computeHeroLevelCost(1).gold).toBe(70);
    expect(computeHeroLevelCost(1, true).gold).toBe(49);

    const p1 = computeHeroPromoteCost(1);
    expect(p1.gears).toBe(3);
    expect(p1.tomes).toBe(1);
    expect(computeHeroPromoteCost(5).maxed).toBe(true);

    expect(getGearStatMultiplier('LEGEND')).toBeCloseTo(1.38, 2);
  });

  it('upgrades wagon & heroes, opens chests (or refunds duplicates), and persists to localStorage', () => {
    const store = createArenaSaveStore(createInitialArenaSaveStateV3());
    expect(store.getState().currencies.gold).toBe(300);

    // Upgrade Armor Lv.1 -> Lv.2 (-85G)
    expect(store.getState().upgradeWagonArmor()).toBe(true);
    expect(store.getState().wagon.armorLv).toBe(2);
    expect(store.getState().currencies.gold).toBe(215);

    // Upgrade Tarek Lv.1 -> Lv.2 (-70G)
    expect(store.getState().upgradeCharacterLevel('tarek')).toBe(true);
    expect(store.getState().squadGear.tarek.level).toBe(2);
    expect(store.getState().mercenaries.tarek.level).toBe(2);
    expect(store.getState().currencies.gold).toBe(145);

    // Promote Tarek 1★ -> 2★ (-3 gears, -1 tome)
    expect(store.getState().promoteCharacterStar('tarek')).toBe(true);
    expect(store.getState().starTiers.tarek).toBe(2);
    expect(store.getState().currencies.gears).toBe(2);

    // Deterministic chest roll: rare chest -> LEGEND weapon for Kasim
    const roll = rollChestGearReward('legend', 0.9, 0.05, 0.1);
    expect(roll.targetChar).toBe('kasim');
    expect(roll.slot).toBe('weapon');
    expect(roll.rarity).toBe('LEGEND');

    // Open starter common chest with deterministic high roll -> EPIC weapon upgrade on tarek
    const chestRes = store.getState().openRelicChest('common', {
      rarity: 0.98,
      char: 0.15,
      slot: 0.1,
    });
    expect(chestRes.opened).toBe(true);
    expect(chestRes.rarity).toBe('EPIC');
    expect(chestRes.targetChar).toBe('tarek');
    expect(chestRes.upgraded).toBe(true);
    expect(store.getState().squadGear.tarek.weaponRarity).toBe('EPIC');

    // Claim daily free supply chest & test duplicate refund
    expect(store.getState().claimFreeSupplyChest()).toBe(true);
    const goldBeforeDup = store.getState().currencies.gold;
    const dupRes = store.getState().openRelicChest('common', {
      rarity: 0.1, // COMMON (<= EPIC)
      char: 0.15, // tarek
      slot: 0.1, // weapon
    });
    expect(dupRes.opened).toBe(true);
    expect(dupRes.upgraded).toBe(false);
    expect(dupRes.refundGold).toBe(DUPLICATE_GEAR_GOLD_REFUND);
    expect(store.getState().currencies.gold).toBe(goldBeforeDup + DUPLICATE_GEAR_GOLD_REFUND);

    // Reload from localStorage & verify persistence
    if (typeof window !== 'undefined' && window.localStorage) {
      expect(window.localStorage.getItem(SAVE_STORAGE_KEY_V3)).not.toBeNull();
      const reloaded = loadArenaSaveStateV3().state;
      expect(reloaded.wagon.armorLv).toBe(2);
      expect(reloaded.squadGear.tarek.level).toBe(2);
      expect(reloaded.starTiers.tarek).toBe(2);
      expect(reloaded.squadGear.tarek.weaponRarity).toBe('EPIC');
    }
  });
});
