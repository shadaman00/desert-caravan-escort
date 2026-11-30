import { describe, it, expect } from 'vitest';
import { AudioManager } from '@/core/AudioManager';
import { ObjectPool } from '@/core/ObjectPool';
import {
  advanceMonetizationTimers,
  evaluateRewardedAd,
  type AdMonetizationState,
} from '@/systems/AdTierManager';

describe('Retained Core Infrastructure (Audio, ObjectPool, AdTier)', () => {
  it('pre-allocates and recycles items via ObjectPool without overflow', () => {
    const pool = new ObjectPool(
      3,
      () => ({ active: false, value: 0 }),
      (item) => {
        item.active = false;
        item.value = 0;
      }
    );

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    const overflow = pool.acquire();

    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(c).not.toBeNull();
    expect(overflow).toBeNull();
    expect(pool.getActiveCount()).toBe(3);

    pool.releaseAll();
    expect(pool.getActiveCount()).toBe(0);
  });

  it('tracks AudioManager BGM, ambience, and settings snapshots cleanly', () => {
    const audio = new AudioManager();
    audio.playBgm('bgm_zone1_dunes');
    audio.setAmbience('amb_desert_wind', 0.5);
    audio.applySettings({ bgmMuted: true, sfxMuted: false, bgmVolume: 0.4, sfxVolume: 0.9 });

    const snap = audio.getDebugSnapshot();
    expect(snap.activeBgm).toBe('bgm_zone1_dunes');
    expect(snap.ambienceLevels.amb_desert_wind).toBe(0.5);
    expect(snap.settings.bgmMuted).toBe(true);
    expect(snap.settings.sfxVolume).toBe(0.9);
    audio.destroy();
  });

  it('advances AdTier timers cleanly', () => {
    const base: AdMonetizationState = {
      adTier: 0,
      playTimeSecWithoutAd: 0,
      oasisVisitsSinceLastInterstitial: 0,
      dailyAdSkipRemaining: 2,
      secSinceLastInterstitial: 0,
      zone1FirstOasisSettled: false,
      totalInterstitialsShown: 0,
      totalRewardedWatched: 0,
    };

    const advanced = advanceMonetizationTimers(base, 400);
    expect(advanced.playTimeSecWithoutAd).toBe(400);
    expect(advanced.secSinceLastInterstitial).toBe(400);
    expect(evaluateRewardedAd('JAFAR_DOUBLE_TRADE', advanced).granted).toBe(true);
  });
});
