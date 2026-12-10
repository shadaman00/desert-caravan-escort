import { test, expect, type Page } from '@playwright/test';

interface V40Snapshot {
  scene: string;
  playerX: number;
  controlMode: 'AUTO' | 'MANUAL';
  controlToggleVisible: boolean;
  selectedCargo: string;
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
    await page.goto('/');

    // Lobby stepper increments/decrements & quick-jump popover works cleanly
    await page.getByTestId('btn-stage-next').click();
    await expect(page.getByTestId('btn-stage-picker')).toContainText('Lv.2');
    await page.getByTestId('btn-stage-prev').click();
    await expect(page.getByTestId('btn-stage-picker')).toContainText('Lv.1');

    // Open Camp -> zero spoilers on Tab 1/3; Tab 2 Master-Detail has 0 horizontal overflow & 0 vertical scroll
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('formation-scout-guide')).toHaveCount(0);
    await expect(page.getByTestId('camp-active-synergy-strip')).toHaveCount(0);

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
    await expect(page.getByTestId('wagon-group-chassis')).toBeVisible();
    await expect(page.getByTestId('wagon-group-turrets')).toBeVisible();
    await expect(page.getByTestId('wagon-trophy-selector')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('TC-V40-02: Symmetric enemy 4-escort HUD & touch-triggered Auto/Manual control toggle', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(250);

    // Top-Right Symmetric 4-Enemy Escort bar is visible
    await expect(page.getByTestId('enemy-status-bar')).toBeVisible();
    for (let i = 0; i < 4; i++) {
      await expect(page.getByTestId(`enemy-card-${i}`)).toBeVisible();
    }

    // Control toggle hidden initially in AUTO mode
    const toggleBtn = page.getByTestId('btn-control-mode-toggle');
    await expect(toggleBtn).not.toHaveClass(/is-visible/);
    expect((await readV40Snapshot(page)).controlMode).toBe('AUTO');

    // Touching battlefield canvas fades in the Auto/Manual toggle for 3s
    await page.mouse.click(640, 300);
    await page.waitForTimeout(100);
    await expect(toggleBtn).toHaveClass(/is-visible/);

    // Clicking toggle switches to MANUAL & pins the virtual joystick on bottom-left
    await toggleBtn.click();
    await expect(toggleBtn).toHaveClass(/is-manual/);
    await expect(page.getByTestId('virtual-joystick-base')).toHaveClass(/is-manual-pinned/);
    await expect(page.getByTestId('virtual-joystick-base')).toHaveClass(/is-visible/);
    expect((await readV40Snapshot(page)).controlMode).toBe('MANUAL');

    // Clicking toggle again returns to AUTO & unpins joystick
    await toggleBtn.click();
    await expect(toggleBtn).not.toHaveClass(/is-manual/);
    await expect(page.getByTestId('virtual-joystick-base')).not.toHaveClass(/is-manual-pinned/);
    expect((await readV40Snapshot(page)).controlMode).toBe('AUTO');

    expect(pageErrors).toEqual([]);
  });

  test('TC-V40-03: Cargo Gambit selection & manual turret switch cadence in live battle', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.getByTestId('btn-cargo-GOLDEN_SPICE').click();
    await expect(page.getByTestId('btn-cargo-GOLDEN_SPICE')).toHaveClass(/is-active/);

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
    expect(snap.selectedCargo).toBe('GOLDEN_SPICE');
    expect(snap.equippedTurret).toBe('LASER');
    expect(snap.cadenceShotCount + (snap.primedCadence ? 1 : 0)).toBeGreaterThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
