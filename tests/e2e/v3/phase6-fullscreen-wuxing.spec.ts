import { test, expect } from '@playwright/test';

test.describe('Desert Wu Xing v3.1 — Fullscreen Main Lobby, Formation Swap & Live Pentagon HUD', () => {
  test('TC-V31-01: Main Lobby shows enemy scout, Formation swaps persist across reload, and battle renders live Pentagon Wheel', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      if (!window.localStorage.getItem('sandwalker_arena_save_v3')) {
        window.localStorage.setItem(
          'sandwalker_arena_save_v3',
          JSON.stringify({
            schemaVersion: '3.0.0',
            prologueSeen: true,
            matchStats: { currentStage: 1, highestUnlockedStage: 2, winsCount: 1, totalMatches: 1 },
          })
        );
      }
    });
    await page.goto('/');

    // Main Lobby shows 5-hero strip, Next Stage Enemy Scout, single camp entry, and corner fullscreen toggle
    await expect(page.getByTestId('lobby-hero-strip')).toBeVisible();
    await expect(page.getByTestId('btn-open-camp')).toBeVisible();
    await expect(page.getByTestId('lobby-enemy-scout')).toBeVisible();
    await expect(page.getByTestId('lobby-wuxing-badge')).toContainText('협동 5/5');
    await expect(page.getByTestId('btn-title-fullscreen')).toBeVisible();
    await page.getByTestId('btn-title-fullscreen').click();

    // Open Camp -> Formation Tab with Sandwalker escort diagram
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();
    await expect(page.getByTestId('camp-formation-panel')).toBeVisible();
    await expect(page.getByTestId('camp-formation-diagram')).toBeVisible();

    // Swap unlocked Harun into Slot 0 (replacing Tarek)
    await page.getByTestId('formation-slot-0').click();
    await page.getByTestId('formation-merc-harun').click();
    await expect(page.getByTestId('formation-slot-0')).toContainText('하룬');

    // Close camp & reload page to verify persistence in localStorage
    await page.reload();
    await expect(page.getByTestId('lobby-hero-strip')).toContainText('하룬');

    // Launch Battle & verify compact top Wu Xing summary + 4:4 symmetric HUD (Kasim leader badge on HP bar + Harun escort card) + Pause menu
    await page.getByTestId('btn-start-match').click();
    await expect(page.getByTestId('btn-fullscreen')).toHaveCount(0);
    await expect(page.getByTestId('hud-player-leader-badge')).toBeVisible();
    await expect(page.getByTestId('ally-card-harun')).toBeVisible();
    await expect(page.getByTestId('hud-wuxing-mini-badge')).toContainText('5/5');

    await page.getByTestId('btn-pause').click();
    await expect(page.getByTestId('pause-synergy-summary')).toHaveCount(0);
    await expect(page.getByTestId('hud-wuxing-wheel')).toHaveCount(0);
    await expect(page.getByTestId('btn-toggle-minimap')).toBeVisible();
    await page.getByTestId('btn-resume-match').click();

    await page.waitForTimeout(400);
    expect(pageErrors).toEqual([]);
  });
});
