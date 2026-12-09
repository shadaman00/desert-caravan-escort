import { describe, it, expect, beforeEach } from 'vitest';
import { AudioManager } from '@/core/AudioManager';
import { createArenaSaveStore, createInitialArenaSaveStateV3 } from '@/data/saveStore';
import { shouldShowInterstitialOnDefeat } from '@/systems/AdTierManager';
import {
  MiniGameManager,
  computeAmplifiedMultiplier,
  evaluateClockworkCut,
  evaluateMiniGameTrigger,
  evaluateMirageChest,
  evaluateSupplyCatch,
} from '@/systems/MiniGameManager';
import { computeMatchReward, computeWagonUpgradeCost } from '@/systems/UpgradeEconomy';

describe('PRD v3.0 Phase 5 — Mini-Games, 3-Win Pity, Rewarded Ad & Synth Cues', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('triggers mini-game at 35% probability or 100% on 3rd win pity without repeating last type', () => {
    // Miss when pity < 2 and roll >= 0.35
    const miss1 = evaluateMiniGameTrigger(0, null, 0.8, 0.1);
    expect(miss1.triggered).toBe(false);
    expect(miss1.nextPityCount).toBe(1);

    const miss2 = evaluateMiniGameTrigger(1, null, 0.5, 0.1);
    expect(miss2.triggered).toBe(false);
    expect(miss2.nextPityCount).toBe(2);

    // Guaranteed at 3rd win (pity === 2) even if roll is 0.99!
    const pityHit = evaluateMiniGameTrigger(2, 'CLOCKWORK_CUT', 0.99, 0.0);
    expect(pityHit.triggered).toBe(true);
    expect(pityHit.guaranteedByPity).toBe(true);
    expect(pityHit.nextPityCount).toBe(0);
    expect(pityHit.type).not.toBe('CLOCKWORK_CUT');
  });

  it('evaluates all 3 mini-games and caps ad-amplified rewards at 4.0x', () => {
    expect(evaluateClockworkCut(3).goldMult).toBe(2.5);
    expect(evaluateClockworkCut(3).bonusChestTier).toBe('rare');
    expect(evaluateClockworkCut(2).bonusPlates).toBe(2);

    const cleanSupply = evaluateSupplyCatch(50, 2, 1, 0);
    expect(cleanSupply.bonusGold).toBe(100);
    expect(cleanSupply.bonusGears).toBe(4);
    expect(cleanSupply.goldMult).toBe(1.6);

    const mirage3 = evaluateMirageChest(3, false, false);
    expect(mirage3.goldMult).toBe(3.0);
    expect(mirage3.bonusChestTier).toBe('legend');

    const rescued = evaluateMirageChest(2, true, true);
    expect(rescued.goldMult).toBe(2.0);
    expect(rescued.bonusTomes).toBe(5);

    // Amplification caps
    expect(computeAmplifiedMultiplier(1.0, false, true)).toBe(2.0);
    expect(computeAmplifiedMultiplier(2.5, true, true)).toBe(3.75);
    expect(computeAmplifiedMultiplier(3.0, true, true)).toBe(4.0);
  });

  it('drives interactive MiniGameManager sessions to deterministic results', () => {
    const mgr = new MiniGameManager();

    // Clockwork Cut: sweep needle into golden zone [0.41..0.59] and stop 3 times
    mgr.startSession('CLOCKWORK_CUT');
    for (let attempt = 0; attempt < 3; attempt++) {
      mgr.startSession('CLOCKWORK_CUT');
      // Use deterministic advance from 0.12 -> ~0.50 over dt=0.28 at 1.35/s
      mgr.update(0.28);
      expect(mgr.stopClockworkNeedle()).toBe(true);
    }

    // Full 3-attempt run
    mgr.startSession('CLOCKWORK_CUT');
    mgr.update(0.28);
    expect(mgr.stopClockworkNeedle()).toBe(true);
    expect(mgr.stopClockworkNeedle()).toBe(true);
    expect(mgr.stopClockworkNeedle()).toBe(true);
    expect(mgr.getState().finished).toBe(true);
    expect(mgr.getState().result?.goldMult).toBe(2.5);

    // Mirage Chest: pick safe boxes twice then cash out cleanly
    mgr.startSession('MIRAGE_CHEST');
    expect(mgr.pickMirageBox(0, 2)).toBe(true);
    expect(mgr.pickMirageBox(1, 2)).toBe(true);
    mgr.cashOutMirage();
    expect(mgr.getState().finished).toBe(true);
    expect(mgr.getState().result?.bonusChestTier).toBe('rare');

    // Supply Catch: step 10s
    mgr.startSession('SUPPLY_CATCH');
    for (let i = 0; i < 20; i++) {
      mgr.update(0.5, 0.9, 0.5); // GOLD at wagon X=0.5
    }
    expect(mgr.getState().finished).toBe(true);
    expect(mgr.getState().caughtGold).toBeGreaterThan(0);
  });

  it('handles chest promotion, 30% discount, bonus credit, defeat guardrail & synth cues', () => {
    const store = createArenaSaveStore(createInitialArenaSaveStateV3());
    expect(store.getState().currencies.unopenedChests.common).toBe(1);

    // Investment chest promotion common -> rare (-120G, -2 gears)
    expect(store.getState().promoteChestViaAd('common')).toBe(true);
    expect(store.getState().currencies.unopenedChests.common).toBe(0);
    expect(store.getState().currencies.unopenedChests.rare).toBe(1);
    expect(store.getState().currencies.gold).toBe(180);
    expect(store.getState().currencies.gears).toBe(3);
    expect(store.getState().monetization.totalRewardedWatched).toBe(1);

    // Ad 30% discount reduces Lv.1 armor upgrade from 85G to 59G (180G - 59G = 121G)
    expect(store.getState().activateUpgradeDiscount()).toBe(true);
    expect(computeWagonUpgradeCost(1, store.getState().matchStats.discountActive).gold).toBe(59);
    expect(store.getState().upgradeWagonArmor()).toBe(true);
    expect(store.getState().currencies.gold).toBe(121);

    // Apply mini-game bonus onto settled win reward
    const baseReward = computeMatchReward(1, 0, true);
    const bonus = store.getState().applyMiniGameBonus(baseReward, evaluateClockworkCut(3));
    expect(bonus.addedGold).toBe(Math.floor(180 * 2.5) - 180);
    expect(bonus.addedChest).toBe('rare');

    // Defeat ad rule remains 0 forced interstitials
    expect(shouldShowInterstitialOnDefeat().allowed).toBe(false);

    // AudioManager plays new synth cues cleanly without throwing
    const audio = new AudioManager();
    audio.playSynthCue('synergyChime');
    audio.playSynthCue('clockworkClick');
    const snap = audio.getDebugSnapshot();
    expect(snap.legacyPlayCounts.synergyChime).toBe(1);
    expect(snap.legacyPlayCounts.clockworkClick).toBe(1);
    audio.destroy();
  });
});
