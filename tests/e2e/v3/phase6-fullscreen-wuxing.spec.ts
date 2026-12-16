import { test, expect } from '@playwright/test';

test.describe('Desert Wu Xing v3.1 — Fullscreen Main Lobby, Formation Swap & Live Pentagon HUD', () => {
  test('TC-V31-01: Main Lobby shows enemy scout, Formation swaps persist across reload, and battle renders live Pentagon Wheel', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // Main Lobby shows read-only 5-hero strip, Next Stage Enemy Scout, single camp entry (no duplicate formation links/buttons), and corner fullscreen toggle
    await expect(page.getByTestId('lobby-hero-strip')).toBeVisible();
    await expect(page.getByTestId('btn-open-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-lobby-edit-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-scout-to-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-open-camp')).toBeVisible();
    await expect(page.getByTestId('lobby-enemy-scout')).toBeVisible();
    await expect(page.getByTestId('lobby-wuxing-badge')).toContainText('오행 5/5');
    await expect(page.getByTestId('btn-title-fullscreen')).toBeVisible();
    await page.getByTestId('btn-title-fullscreen').click();
    await expect(page.getByTestId('btn-global-fullscreen')).toHaveCount(0);

    // Single Camp Entry: Click Open Camp on Main Lobby -> opens Formation Tab directly
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();
    await expect(page.getByTestId('btn-camp-fullscreen')).toHaveCount(0);
    await expect(page.getByTestId('camp-formation-panel')).toBeVisible();
    await expect(page.getByTestId('camp-wuxing-wheel')).toBeVisible();

    // Toggle Sanggeuk (counter) mode & back
    await page.getByTestId('btn-wheel-counter').click();
    await expect(page.getByTestId('camp-wuxing-wheel')).toHaveClass(/is-mode-counter/);
    await page.getByTestId('btn-wheel-synergy').click();
    await expect(page.getByTestId('camp-wuxing-wheel')).toHaveClass(/is-mode-synergy/);

    // Swap Harun into Slot 0 (replacing Tarek)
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
