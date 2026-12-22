import { test, expect, type Page } from '@playwright/test';

interface V40Snapshot {
  scene: string;
  playerX: number;
  controlMode: 'AUTO' | 'MANUAL';
  controlToggleVisible: boolean;
  equippedTurret: string;
  primedCadence: string | null;
  cadenceShotCount: number;
  enemyEscortsCount: number;
  activeProjectiles: number;
  enemyWagonHp: number;
  enemyWagonMaxHp: number;
}

async function readV40Snapshot(page: Page): Promise<V40Snapshot> {
  return page.evaluate(() => {
    const api = (
      window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V40Snapshot } }
    ).__SANDWALKER_V3__;
    if (!api) throw new Error('__SANDWALKER_V3__ missing');
    return api.getSnapshot();
  });
}

test.describe('v4.0 — Discovery UI, Symmetric HUD, Touch Manual Toggle & Tactical Differentiators', () => {
  test('TC-V40-01: Discovery UI removes spoilers & Master-Detail Squad tab has zero horizontal overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sandwalker_arena_save_v3',
        JSON.stringify({
          schemaVersion: '3.0.0',
          prologueSeen: true,
          matchStats: { currentStage: 1, highestUnlockedStage: 4, winsCount: 3, totalMatches: 3 },
        })
      );
    });
    await page.goto('/');

    // Lobby stepper increments/decrements across 10-gate trail
    await page.getByTestId('btn-stage-next').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('제2/10관문');
    await page.getByTestId('btn-stage-prev').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('제1/10관문');

    // Open Camp -> Formation diagram -> Squad training -> Wagon repair
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-formation-diagram')).toBeVisible();

    await page.getByTestId('camp-tab-squad').click();
    await expect(page.getByTestId('camp-squad-master-detail')).toBeVisible();
    await expect(page.getByTestId('camp-hero-detail-panel')).toBeVisible();

    await page.getByTestId('camp-hero-sera').click();
    await expect(page.getByTestId('btn-level-sera')).toBeVisible();
    await expect(page.getByTestId('btn-promote-sera')).toBeVisible();

    const overflow = await page.evaluate(() => {
      const body = document.querySelector('[data-testid="camp-body"]') as HTMLElement | null;
      return {
        horiz: body ? body.scrollWidth - body.clientWidth : 999,
        vert: body ? body.scrollHeight - body.clientHeight : 999,
      };
    });
    expect(overflow.horiz).toBeLessThanOrEqual(2);
    expect(overflow.vert).toBeLessThanOrEqual(2);

    await page.getByTestId('camp-tab-wagon').click();
    await expect(page.getByTestId('wagon-pin-armor')).toBeVisible();
    await expect(page.getByTestId('wagon-pin-engine')).toBeVisible();
    await expect(page.getByTestId('wagon-pin-turret')).toBeVisible();
    await expect(page.getByTestId('wagon-trophy-selector')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('TC-V40-02: Symmetric enemy 4-escort HUD & touch-triggered Auto/Manual control toggle', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?skipPrologue=1');
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(250);

    // Top-Right Symmetric 4-Enemy Escort bar is visible
    await expect(page.getByTestId('enemy-status-bar')).toBeVisible();
    for (let i = 0; i < 4; i++) {
      await expect(page.getByTestId(`enemy-card-${i}`)).toBeVisible();
    }

    // Control toggle hidden initially in AUTO mode; clicking HUD stance button must NOT misfire into MANUAL
    const toggleBtn = page.getByTestId('btn-control-mode-toggle');
    await expect(toggleBtn).not.toHaveClass(/is-visible/);
    expect((await readV40Snapshot(page)).controlMode).toBe('AUTO');
    await page.getByTestId('btn-stance-ESCORT').click();
    expect((await readV40Snapshot(page)).controlMode).toBe('AUTO');
    await expect(toggleBtn).not.toHaveClass(/is-visible/);

    // 1-Step Instant Manual Steering: touching empty battlefield canvas switches immediately to MANUAL & pins joystick
    await page.mouse.click(640, 300);
    await page.waitForTimeout(80);
    await expect(toggleBtn).toHaveClass(/is-visible/);
    await expect(toggleBtn).toHaveClass(/is-manual/);
    await expect(toggleBtn).toContainText('수동 중');
    await expect(page.getByTestId('virtual-joystick-base')).toHaveClass(/is-manual-pinned/);
    await expect(page.getByTestId('virtual-joystick-base')).toHaveClass(/is-visible/);
    expect((await readV40Snapshot(page)).controlMode).toBe('MANUAL');

    // Clicking [수동 중] returns cleanly to AUTO & hides toggle + joystick
    await toggleBtn.click();
    await expect(toggleBtn).not.toHaveClass(/is-visible/);
    await expect(toggleBtn).not.toHaveClass(/is-manual/);
    await expect(page.getByTestId('virtual-joystick-base')).not.toHaveClass(/is-manual-pinned/);
    await expect(page.getByTestId('virtual-joystick-base')).not.toHaveClass(/is-visible/);
    expect((await readV40Snapshot(page)).controlMode).toBe('AUTO');

    expect(pageErrors).toEqual([]);
  });

  test('TC-V40-03: Cargo Gambit removed & manual turret switch cadence in live battle', async ({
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
          wagon: {
            armorLv: 1,
            engineLv: 1,
            equippedTurret: 'HARPOON',
            unlockedTurrets: ['HARPOON', 'LASER', 'MORTAR'],
            turretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
          },
          matchStats: { currentStage: 1, highestUnlockedStage: 5 },
        })
      );
    });
    await page.goto('/');
    await expect(page.getByTestId('lobby-cargo-selector')).toHaveCount(0);

    await page.getByTestId('btn-start-match').click();
    await page.getByTestId('btn-stance-CHARGE').click();

    // Wait until HARPOON fires its opening turret shot and opens the 7s Sangsaeng cadence window
    await page.waitForFunction(() => {
      const api = (
        window as unknown as {
          __SANDWALKER_V3__?: {
            getSnapshot: () => {
              cadenceWindowOpen: boolean;
            };
          };
        }
      ).__SANDWALKER_V3__;
      return Boolean(api?.getSnapshot().cadenceWindowOpen);
    }, undefined, { timeout: 15000 });

    // HARPOON fired -> switch manually via button to LASER (HARPOON -> LASER primes OVERHEAT_BEAM)
    await page.getByTestId('btn-turret-cycle').click();
    await page.waitForTimeout(450);

    const snap = await readV40Snapshot(page);
    expect(snap.equippedTurret).toBe('LASER');
    expect(snap.cadenceShotCount + (snap.primedCadence ? 1 : 0)).toBeGreaterThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
