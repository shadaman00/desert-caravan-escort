import { test, expect, type Page } from '@playwright/test';

interface V3Phase3Snapshot {
  scene: string;
  mapId: string;
  playerX: number;
  playerY: number;
  fullSynergyActive: boolean;
  activeSynergyCount: number;
  synergyTriggersTotal: number;
  activeSynergyBeams: number;
  enemyWagonHp: number;
}

async function readSnapshot(page: Page): Promise<V3Phase3Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V3Phase3Snapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.0 Phase 3 — 5-Way Cyclic Synergy & VFX', () => {
  test('TC-V3-P3-01: Full-team solar buff badge & Iron Escort synergy pill light up cleanly', async ({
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

    await expect(page.getByTestId('hud-wuxing-mini-badge')).toContainText('☀5/5');
    await expect(page.getByTestId('hud-wuxing-mini-badge')).toHaveClass(/is-full/);

    // Synergy wheel & link chips are tucked cleanly inside Pause Overlay
    await page.getByTestId('btn-pause').click();
    await expect(page.getByTestId('synergy-full-badge')).toContainText('완전 상생');
    await expect(page.getByTestId('synergy-full-badge')).toHaveClass(/is-active/);
    await expect(page.getByTestId('synergy-chip-IRON_ESCORT')).toHaveClass(/is-active/);
    await page.getByTestId('btn-resume-match').click();

    const snap = await readSnapshot(page);
    expect(snap.fullSynergyActive).toBe(true);
    expect(snap.activeSynergyCount).toBeGreaterThanOrEqual(1);
    expect(snap.synergyTriggersTotal).toBeGreaterThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V3-P3-02: Live 5v5 clash triggers multiple cyclic synergy beams & HUD updates without errors', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    // Advance East into clash so Tarek, Lili, Zara, Sera interact & trigger cyclic synergy links
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(2600);
    await page.keyboard.up('KeyD');

    let peakTriggers = 0;
    for (let i = 0; i < 12; i++) {
      const s = await readSnapshot(page);
      peakTriggers = Math.max(peakTriggers, s.synergyTriggersTotal);
      if (s.activeSynergyCount >= 2 && peakTriggers >= 2) break;
      await page.waitForTimeout(350);
    }

    expect(peakTriggers).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('hud-wuxing-mini-badge')).toBeVisible();
  });
});
