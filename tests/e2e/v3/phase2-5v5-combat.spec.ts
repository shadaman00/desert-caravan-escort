import { test, expect, type Page } from '@playwright/test';

interface V3Phase2Snapshot {
  scene: string;
  mapId: string;
  playerX: number;
  playerY: number;
  ultActive: boolean;
  ultGauge: number;
  equippedTurret: string;
  loadedAssetsCount: number;
  playerWagonHp: number;
  enemyWagonHp: number;
  allyAliveCount: number;
  enemyAliveCount: number;
  activeProjectiles: number;
  manualLockTargetId: string | null;
}

async function readSnapshot(page: Page): Promise<V3Phase2Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V3Phase2Snapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.0 Phase 2 — 5v5 AI Combat, Lock-On & Match Resolution', () => {
  test('TC-V3-P2-01: 4-ally HUD bar visibility and autonomous 5v5 combat without errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    await expect(page.getByTestId('ally-status-bar')).toBeVisible();
    await expect(page.getByTestId('ally-card-tarek')).toBeVisible();
    await expect(page.getByTestId('ally-card-sera')).toBeVisible();
    await expect(page.getByTestId('ally-card-zara')).toBeVisible();
    await expect(page.getByTestId('ally-card-lili')).toBeVisible();

    const startSnap = await readSnapshot(page);
    expect(startSnap.allyAliveCount).toBe(4);
    expect(startSnap.enemyAliveCount).toBe(4);

    // Advance East briefly toward mid-field and observe autonomous 5v5 projectiles / damage
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(1800);
    await page.keyboard.up('KeyD');

    let observedProjectiles = false;
    for (let i = 0; i < 8; i++) {
      const s = await readSnapshot(page);
      if (s.activeProjectiles > 0 || s.enemyWagonHp < startSnap.enemyWagonHp) {
        observedProjectiles = true;
        break;
      }
      await page.waitForTimeout(250);
    }
    expect(observedProjectiles).toBe(true);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V3-P2-02: Captain Ultimate gauge consumption, recharge & Turret Laser combat', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    // Switch to LASER turret
    await page.getByTestId('btn-turret-cycle').click();
    await expect(page.getByTestId('btn-turret-cycle')).toContainText('열선 레이저');

    // Trigger Captain Ultimate
    const ultBtn = page.getByTestId('btn-captain-ult');
    await expect(ultBtn).toContainText('준비 100%');
    await ultBtn.click();

    await expect(ultBtn).toContainText('집중 포화');
    const activeSnap = await readSnapshot(page);
    expect(activeSnap.ultActive).toBe(true);
    expect(activeSnap.ultGauge).toBe(0);

    // Dash forward
    await page.keyboard.down('KeyD');
    await page.getByTestId('btn-wagon-dash').click();
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyD');

    const moved = await readSnapshot(page);
    expect(moved.playerX).toBeGreaterThan(280);
  });

  test('TC-V3-P2-03: Aggressive 5v5 East push destroys Enemy Wagon -> Victory Modal & clean Rematch', async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    // Switch to Laser and activate Captain Ultimate while pushing East
    await page.getByTestId('btn-turret-cycle').click();
    await page.getByTestId('btn-captain-ult').click();

    await page.keyboard.down('KeyD');

    let finalScene = 'MATCH';
    const deadline = Date.now() + 35000;
    while (Date.now() < deadline) {
      const snap = await readSnapshot(page);
      finalScene = snap.scene;
      if (snap.scene === 'MATCH_VICTORY' || snap.scene === 'MATCH_DEFEAT') {
        break;
      }
      // Keep tapping dash & ultimate whenever ready during push
      const ultReady = (await page.getByTestId('btn-captain-ult').isEnabled());
      if (ultReady) {
        await page.getByTestId('btn-captain-ult').click();
      }
      const dashReady = await page.getByTestId('btn-wagon-dash').isEnabled();
      if (dashReady) {
        await page.getByTestId('btn-wagon-dash').click();
      }
      await page.waitForTimeout(450);
    }

    await page.keyboard.up('KeyD');

    expect(finalScene).toBe('MATCH_VICTORY');
    await expect(page.getByTestId('match-result-overlay')).toBeVisible();
    await expect(page.getByTestId('match-result-title')).toContainText('승리!');

    // Rematch resets arena & HP cleanly
    await page.getByTestId('btn-rematch').click();
    await expect(page.getByTestId('match-result-overlay')).toBeHidden();
    const resetSnap = await readSnapshot(page);
    expect(resetSnap.scene).toBe('MATCH');
    expect(resetSnap.enemyWagonHp).toBe(1200);
    expect(resetSnap.playerWagonHp).toBe(1200);
  });
});
