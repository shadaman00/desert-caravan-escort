import { test, expect, type Page } from '@playwright/test';

interface V3DebugSnapshot {
  scene: string;
  mapId: string;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  headingRad: number;
  camX: number;
  camY: number;
  terrainKind: string;
  terrainMult: number;
  dashCooldownSec: number;
  dashActive: boolean;
  ultCooldownSec: number;
  ultActive: boolean;
  equippedTurret: string;
  loadedAssetsCount: number;
}

async function readDebugSnapshot(page: Page): Promise<V3DebugSnapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V3DebugSnapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge not initialized');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.0 Phase 1 — Fixed Arena Layout & 360 Steering', () => {
  test('TC-V3-P1-01: 960x540 3-zone proportions, zero runtime errors, and non-blank battle start', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failedAssetErrors: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        failedAssetErrors.push(msg.text());
      }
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
          matchStats: { currentStage: 1, highestUnlockedStage: 5, winsCount: 0, totalMatches: 0 },
        })
      );
    });
    await page.goto('/');

    // Main Lobby visible initially; battle-only floating HUD & pause hidden
    await expect(page.getByTestId('title-overlay')).toBeVisible();
    await expect(page.getByTestId('pause-overlay')).toBeHidden();
    await expect(page.getByTestId('layer-1-hud')).toBeHidden();
    await expect(page.getByTestId('layer-3-controls')).toBeHidden();

    // Start match without blocking
    await page.getByTestId('btn-start-match').click();
    await expect(page.getByTestId('title-overlay')).toBeHidden();
    await expect(page.getByTestId('layer-1-hud')).toBeVisible();
    await expect(page.getByTestId('layer-3-controls')).toBeVisible();

    // Responsive full-viewport canvas fills viewport cleanly without letterbox margins
    const viewport = page.viewportSize()!;
    const canvasBox = await page.getByTestId('battlefield-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox!.width).toBeGreaterThanOrEqual(viewport.width * 0.95);
    expect(canvasBox!.height).toBeGreaterThanOrEqual(viewport.height * 0.95);

    await page.waitForTimeout(300);
    const snap = await readDebugSnapshot(page);
    expect(snap.scene).toBe('MATCH');
    expect(snap.mapId).toBe('ARENA_OASIS');
    expect(snap.loadedAssetsCount).toBe(25);

    // Verify canvas renders non-blank pixels
    const hasPixels = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="battlefield-canvas"]') as HTMLCanvasElement | null;
      if (!c) return false;
      const ctx = c.getContext('2d');
      if (!ctx) return false;
      const sample = ctx.getImageData(120, 120, 80, 80).data;
      let nonZero = 0;
      for (let i = 0; i < sample.length; i += 4) {
        if (sample[i] + sample[i + 1] + sample[i + 2] > 0) nonZero += 1;
      }
      return nonZero > 20;
    });
    expect(hasPixels).toBe(true);

    expect(pageErrors).toEqual([]);
    expect(failedAssetErrors).toEqual([]);
  });

  test('TC-V3-P1-02: 360 WASD steering, wagon dash, turret cycle, captain ultimate & pause controls', async ({
    page,
  }) => {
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
          matchStats: { currentStage: 1, highestUnlockedStage: 5, winsCount: 0, totalMatches: 0 },
        })
      );
    });
    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    const startSnap = await readDebugSnapshot(page);
    expect(startSnap.playerX).toBeCloseTo(180, 1);
    expect(startSnap.playerY).toBeCloseTo(360, 1);

    // Drive diagonally East-North (D + W)
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(650);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');

    const movedSnap = await readDebugSnapshot(page);
    expect(movedSnap.playerX).toBeGreaterThan(startSnap.playerX + 25);
    expect(movedSnap.playerY).toBeLessThan(startSnap.playerY - 15);

    // Trigger Wagon Dash via Spacebar
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    const dashSnap = await readDebugSnapshot(page);
    expect(dashSnap.dashCooldownSec).toBeGreaterThan(3.5);

    // Cycle Turret (HARPOON -> LASER -> MORTAR)
    const turretBtn = page.getByTestId('btn-turret-cycle');
    await expect(turretBtn).toContainText('작살');
    await turretBtn.click();
    await expect(turretBtn).toContainText('레이저');
    await turretBtn.click();
    await expect(turretBtn).toContainText('박격');

    // Trigger Captain Ultimate
    await page.getByTestId('btn-captain-ult').click();
    await page.waitForTimeout(80);
    const ultSnap = await readDebugSnapshot(page);
    expect(ultSnap.ultActive).toBe(true);
    await expect(page.getByTestId('btn-captain-ult')).toHaveClass(/is-active/);
    await expect(page.getByTestId('btn-captain-ult')).toContainText('s');

    // Open Pause Modal and test Audio controls + Resume
    await page.getByTestId('btn-pause').click();
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await expect(page.getByTestId('btn-mute-bgm')).toBeVisible();
    await expect(page.getByTestId('btn-mute')).toBeVisible();
    await page.getByTestId('btn-mute-bgm').click();
    await expect(page.getByTestId('btn-mute-bgm')).toContainText('OFF');

    await page.getByTestId('btn-resume-match').click();
    await expect(page.getByTestId('pause-overlay')).toBeHidden();
  });

  test('TC-V3-P1-03: Virtual joystick drag steering & map theme switching across all 3 arenas', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sandwalker_arena_save_v3',
        JSON.stringify({
          schemaVersion: '3.0.0',
          prologueSeen: true,
          matchStats: { currentStage: 1, highestUnlockedStage: 10 },
        })
      );
    });
    await page.goto('/');

    // Select Gate 2 (붉은 협곡) on 10-gate expedition trail and start match
    await page.getByTestId('btn-stage-2').click();
    await page.getByTestId('btn-start-match').click();
    await expect(page.getByTestId('hud-map-badge')).toContainText('붉은 협곡');

    const initialSnap = await readDebugSnapshot(page);

    // Empty battlefield drag immediately activates 1-Step Manual Steering + pinned joystick, then tapping [수동 중] returns to AUTO
    await expect(page.getByTestId('virtual-joystick-base')).not.toHaveClass(/is-visible/);
    const startX = 160;
    const startY = 260;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 42, startY + 28, { steps: 6 });
    await expect(page.getByTestId('virtual-joystick-base')).toHaveClass(/is-visible/);
    await page.waitForTimeout(650);
    await page.mouse.up();
    await expect(page.getByTestId('btn-control-mode-toggle')).toHaveClass(/is-manual/);
    await page.getByTestId('btn-control-mode-toggle').click();
    await expect(page.getByTestId('virtual-joystick-base')).not.toHaveClass(/is-visible/);

    const joyMovedSnap = await readDebugSnapshot(page);
    expect(joyMovedSnap.playerX).toBeGreaterThan(initialSnap.playerX + 20);
    expect(joyMovedSnap.playerY).toBeGreaterThan(initialSnap.playerY + 10);

    // Return to Title and select Gate 5 (모래폭풍 신전)
    await page.getByTestId('btn-pause').click();
    await page.getByTestId('btn-quit-to-title').click();
    await expect(page.getByTestId('title-overlay')).toBeVisible();
    await page.getByTestId('btn-stage-5').click();
    await page.getByTestId('btn-start-match').click();
    await expect(page.getByTestId('hud-map-badge')).toContainText('모래폭풍 신전');
    expect((await readDebugSnapshot(page)).mapId).toBe('ARENA_TEMPLE');
  });
});
