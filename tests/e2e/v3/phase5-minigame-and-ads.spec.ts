import { test, expect, type Page } from '@playwright/test';

interface V3Phase5Snapshot {
  scene: string;
  gold: number;
  gears: number;
  armorLv: number;
  pendingMiniGameType: string | null;
  miniGamePityCount: number;
  rewardedAdWatchedCount: number;
}

async function readSnapshot(page: Page): Promise<V3Phase5Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V3Phase5Snapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.0 Phase 5 — Mini-Games, 3-Win Pity & Rewarded Ad Amplification', () => {
  test('TC-V3-P5-01: Camp IAA 30% upgrade discount & chest rarity promotion work cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sandwalker_arena_save_v3',
        JSON.stringify({
          schemaVersion: '3.0.0',
          prologueSeen: true,
          currencies: {
            gold: 300,
            gears: 5,
            emblems: 0,
            steelPlates: 0,
            trainingTomes: 0,
            unopenedChests: { common: 1, rare: 0, legend: 0 },
          },
          matchStats: { currentStage: 1, highestUnlockedStage: 2, winsCount: 1, totalMatches: 1 },
        })
      );
    });
    await page.goto('/');
    await page.getByTestId('btn-open-camp').click();
    await page.getByTestId('camp-tab-wagon').click();

    // Activate 30% discount ad & upgrade Armor (85G -> 59G, leaving 241G from 300G) via integrated ActionCostButton
    await page.getByTestId('btn-ad-discount').click();
    await expect(page.getByTestId('acb-cost-btn-upgrade-armor')).toContainText('(-59)');
    await page.getByTestId('btn-upgrade-armor').click();
    expect((await readSnapshot(page)).gold).toBe(241);

    // Switch to dedicated Tab 4 Supply Tent (자파르 보급소) -> verify no merge/ad-promote clutter & open starter chest
    await page.getByTestId('camp-tab-supply').click();
    await expect(page.getByTestId('btn-ad-promote-chest')).toHaveCount(0);
    await expect(page.getByTestId('btn-merge-chest')).toHaveCount(0);
    await expect(page.getByTestId('btn-open-supply-chest')).toContainText('(1)');
    await page.getByTestId('btn-open-supply-chest').click();
    await expect(page.getByTestId('camp-chest-reveal')).toBeVisible();
    await page.getByTestId('btn-close-chest-reveal').click();

    const snap = await readSnapshot(page);
    expect(snap.rewardedAdWatchedCount).toBe(1);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V3-P5-02: 3rd-win 100% pity triggers playable mini-game & Jafar rewarded ad amplification', async ({
    page,
  }) => {
    test.setTimeout(90000);

    // Seed localStorage with 2 consecutive wins without mini-game so next win guarantees 100% trigger
    await page.addInitScript(() => {
      const seeded = {
        schemaVersion: '3.0.0',
        prologueSeen: true,
        currencies: {
          gold: 300,
          gears: 5,
          emblems: 0,
          steelPlates: 2,
          trainingTomes: 2,
          unopenedChests: { common: 1, rare: 0, legend: 0 },
        },
        wagon: {
          armorLv: 1,
          engineLv: 1,
          equippedTurret: 'HARPOON',
          unlockedTurrets: ['HARPOON', 'LASER', 'MORTAR'],
          turretLevels: { HARPOON: 3, LASER: 3, MORTAR: 3 },
        },
        mercenaries: {
          tarek: { level: 1, unlocked: true },
          sera: { level: 1, unlocked: true },
          zara: { level: 1, unlocked: true },
          lili: { level: 1, unlocked: true },
        },
        starTiers: { kasim: 1, tarek: 1, sera: 1, zara: 1, lili: 1 },
        squadGear: {
          kasim: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
          tarek: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
          sera: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
          zara: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
          lili: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
        },
        matchStats: {
          currentStage: 1,
          highestUnlockedStage: 5,
          winsCount: 2,
          lossesCount: 0,
          totalMatches: 2,
          winStreak: 2,
          consecutiveWinsWithoutMiniGame: 2,
          lastMiniGameType: null,
          discountActive: false,
          dailyFreeChestsRemaining: 3,
        },
        selectedMapId: 'AUTO',
      };
      window.localStorage.setItem('sandwalker_arena_save_v3', JSON.stringify(seeded));
    });

    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    // Win real 5v5 Stage 1 match on ARENA_OASIS via CHARGE Auto-Pilot + Laser + Captain Ultimate + Combo
    await page.getByTestId('btn-turret-cycle').click();
    await page.getByTestId('btn-stance-CHARGE').click();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('KeyE');

    const deadline = Date.now() + 65000;
    while (Date.now() < deadline) {
      const snap = await readSnapshot(page);
      if (snap.scene === 'MATCH_VICTORY' || snap.scene === 'MATCH_DEFEAT') break;
      await page.keyboard.press('KeyE');
      await page.keyboard.press('KeyR');
      await page.waitForTimeout(450);
    }

    const postWinSnap = await readSnapshot(page);
    expect(postWinSnap.scene).toBe('MATCH_VICTORY');
    expect(postWinSnap.pendingMiniGameType).not.toBeNull();
    expect(postWinSnap.miniGamePityCount).toBe(0);

    // Launch guaranteed pity Mini-Game
    await expect(page.getByTestId('btn-launch-minigame')).toBeVisible();
    await page.getByTestId('btn-launch-minigame').click();
    await expect(page.getByTestId('minigame-modal')).toBeVisible();

    // Complete whichever of the 3 mini-games was randomly rolled
    const mgType = postWinSnap.pendingMiniGameType;
    if (mgType === 'CLOCKWORK_CUT') {
      await expect(page.getByTestId('minigame-clockwork')).toBeVisible();
      for (let i = 0; i < 3; i++) {
        await page.waitForTimeout(180);
        await page.getByTestId('btn-clockwork-stop').click();
      }
    } else if (mgType === 'MIRAGE_CHEST') {
      await expect(page.getByTestId('minigame-mirage')).toBeVisible();
      await page.getByTestId('btn-mirage-box-0').click();
      // If round 1 succeeded, cash out cleanly via btn-mirage-stop; if trap busted, rescue/claim
      const stopBtn = page.getByTestId('btn-mirage-stop');
      if (await stopBtn.isVisible()) {
        await stopBtn.click();
      }
    } else {
      await expect(page.getByTestId('minigame-supply')).toBeVisible();
      // Wait for 10s Supply Catch to complete
      await page.getByTestId('btn-supply-left').click();
      await page.getByTestId('btn-supply-right').click();
      await page.getByTestId('btn-minigame-claim').waitFor({ state: 'visible', timeout: 14000 });
    }

    await expect(page.getByTestId('btn-minigame-claim')).toBeVisible();
    await page.getByTestId('btn-minigame-claim').click();

    // Returned to Victory Modal -> amplify via Jafar Rewarded Ad (1.5x)
    const goldAfterMini = (await readSnapshot(page)).gold;
    await expect(page.getByTestId('btn-ad-amplify-reward')).toContainText('1.5배');
    await page.getByTestId('btn-ad-amplify-reward').click();
    await expect(page.getByTestId('btn-ad-amplify-reward')).toBeDisabled();

    const finalSnap = await readSnapshot(page);
    expect(finalSnap.gold).toBeGreaterThan(goldAfterMini);
    expect(finalSnap.rewardedAdWatchedCount).toBeGreaterThanOrEqual(1);
  });
});
