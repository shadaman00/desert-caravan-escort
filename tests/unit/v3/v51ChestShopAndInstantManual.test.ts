import { describe, expect, it } from 'vitest';
import { createArenaSaveStore, createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { CHEST_DROP_WEIGHTS, CHEST_DUPLICATE_GOLD_REFUNDS } from '@/data/upgradeItemData';
import {
  computeChestPurchaseCost,
  computeSquadCombatPower,
  getChestDuplicateGoldRefund,
} from '@/systems/UpgradeEconomy';

describe('v5.1 Patch — Supply Chest Shop, Rarity Probabilities, Duplicate Refunds & Economy', () => {
  it('matches v5.1 exact chest drop weights summing to 1.0 across Common, Rare & Legend tiers', () => {
    expect(CHEST_DROP_WEIGHTS.common).toEqual({ common: 0.65, rare: 0.28, epic: 0.06, legend: 0.01 });
    expect(CHEST_DROP_WEIGHTS.rare).toEqual({ common: 0, rare: 0.6, epic: 0.32, legend: 0.08 });
    expect(CHEST_DROP_WEIGHTS.legend).toEqual({ common: 0, rare: 0, epic: 0.65, legend: 0.35 });

    for (const tier of ['common', 'rare', 'legend'] as const) {
      const w = CHEST_DROP_WEIGHTS[tier];
      expect(w.common + w.rare + w.epic + w.legend).toBeCloseTo(1.0, 5);
    }
  });

  it('provides accurate purchase costs and tier-specific duplicate gold refunds', () => {
    expect(computeChestPurchaseCost('common')).toEqual({ gold: 150, gears: 0 });
    expect(computeChestPurchaseCost('rare')).toEqual({ gold: 380, gears: 2 });
    expect(CHEST_DUPLICATE_GOLD_REFUNDS).toEqual({ common: 45, rare: 110, legend: 220 });
    expect(getChestDuplicateGoldRefund('common')).toBe(45);
    expect(getChestDuplicateGoldRefund('rare')).toBe(110);
    expect(getChestDuplicateGoldRefund('legend')).toBe(220);
  });

  it('deducts cost, auto-equips higher rarity gear, and boosts CP on purchaseAndOpenChest', () => {
    const base = createInitialArenaSaveStateV3();
    base.currencies.gold = 500;
    base.currencies.gears = 5;
    const store = createArenaSaveStore(base);
    const cpBefore = computeSquadCombatPower(store.getState());

    // Deterministic Rare chest -> EPIC weapon for Kasim (rarity 0.7 -> EPIC, char 0.05 -> kasim, slot 0.1 -> weapon)
    const res = store.getState().purchaseAndOpenChest('rare', {
      rarity: 0.7,
      char: 0.05,
      slot: 0.1,
    });
    expect(res.opened).toBe(true);
    expect(res.tier).toBe('rare');
    expect(res.targetChar).toBe('kasim');
    expect(res.slot).toBe('weapon');
    expect(res.rarity).toBe('EPIC');
    expect(res.upgraded).toBe(true);
    expect(res.refundGold).toBe(0);
    expect(store.getState().currencies.gold).toBe(500 - 380);
    expect(store.getState().currencies.gears).toBe(5 - 2);
    expect(store.getState().squadGear.kasim.weaponRarity).toBe('EPIC');
    expect(computeSquadCombatPower(store.getState())).toBeGreaterThan(cpBefore);
  });

  it('refunds exact tier duplicate gold when rolled rarity <= equipped rarity and rejects insufficient currency', () => {
    const base = createInitialArenaSaveStateV3();
    base.currencies.gold = 400;
    base.currencies.gears = 2;
    base.squadGear.kasim.weaponRarity = 'LEGEND';
    const store = createArenaSaveStore(base);

    // Roll RARE weapon for Kasim from Rare chest -> duplicate refund +110G
    const dupRes = store.getState().purchaseAndOpenChest('rare', {
      rarity: 0.2,
      char: 0.05,
      slot: 0.1,
    });
    expect(dupRes.opened).toBe(true);
    expect(dupRes.upgraded).toBe(false);
    expect(dupRes.refundGold).toBe(110);
    expect(store.getState().currencies.gold).toBe(400 - 380 + 110);
    expect(store.getState().currencies.gears).toBe(0);
    expect(store.getState().squadGear.kasim.weaponRarity).toBe('LEGEND');

    // Now remaining gold is 130G (< 150G) -> purchasing common chest fails cleanly
    const blocked = store.getState().purchaseAndOpenChest('common');
    expect(blocked.opened).toBe(false);
    expect(store.getState().currencies.gold).toBe(130);
  });
});
