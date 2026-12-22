import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

interface V41Snapshot {
  scene: string;
  mapId: string;
  loadedAssetsCount: number;
  entityScale: number;
  logicalViewW: number;
  logicalViewH: number;
  activeTracks: number;
  activeMuzzles: number;
  activeSparks: number;
  playerWagonHp: number;
  enemyWagonHp: number;
}

const SCRATCH_DIR =
  'C:/Users/Lim Ki Yong/.gemini/antigravity/brain/2b656665-5ec7-47a5-af6b-5f73c977e580/scratch';

async function readV41Snapshot(page: Page): Promise<V41Snapshot> {
  return page.evaluate(() => {
    const api = (
      window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V41Snapshot } }
    ).__SANDWALKER_V3__;
    if (!api) throw new Error('__SANDWALKER_V3__ missing');
    return api.getSnapshot();
  });
}

async function sampleCenterCanvasPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas.arena-canvas') as HTMLCanvasElement | null;
    if (!canvas) return 0;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    const w = Math.min(120, canvas.width);
    const h = Math.min(120, canvas.height);
    const sx = Math.max(0, Math.floor((canvas.width - w) * 0.5));
    const sy = Math.max(0, Math.floor((canvas.height - h) * 0.5));
    const data = ctx.getImageData(sx, sy, w, h).data;
    let nonZero = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) nonZero += 1;
    }
    return nonZero;
  });
}

test.describe('v4.1 — 40x40 Unified Scale, 2.5D Props, Additive VFX & Mobile Responsive Scaling', () => {
  test('TC-V41-01: Oasis & Canyon battle visuals, 2.5D props, wheel tracks, and 1.00x scale at 1280x720', async ({
    page,
  }) => {
    mkdirSync(SCRATCH_DIR, { recursive: true });
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?skipPrologue=1');

    // Start Gate 1 (ARENA_OASIS bright desert!) -> verify core visual & scale metrics
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(2200);

    const oasisSnap = await readV41Snapshot(page);
    expect(oasisSnap.scene).toBe('MATCH');
    expect(oasisSnap.mapId).toBe('ARENA_OASIS');
    expect(oasisSnap.loadedAssetsCount).toBe(25);
    expect(oasisSnap.entityScale).toBe(1.0);
    expect(oasisSnap.activeTracks).toBeGreaterThan(0);
    expect(await sampleCenterCanvasPixels(page)).toBeGreaterThan(200);

    await page.screenshot({ path: `${SCRATCH_DIR}/v60_oasis_1280x720.png` });

    // Return to lobby -> select Gate 2 (ARENA_CANYON) -> start battle
    await page.getByTestId('btn-pause').click();
    await page.getByTestId('btn-quit-to-title').click();
    await page.getByTestId('btn-stage-2').click();
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(2400);

    const canyonSnap = await readV41Snapshot(page);
    expect(canyonSnap.scene).toBe('MATCH');
    expect(canyonSnap.mapId).toBe('ARENA_CANYON');
    expect(canyonSnap.entityScale).toBe(1.0);
    expect(canyonSnap.activeTracks).toBeGreaterThan(0);
    expect(await sampleCenterCanvasPixels(page)).toBeGreaterThan(200);

    await page.screenshot({ path: `${SCRATCH_DIR}/v60_canyon_1280x720.png` });

    // Return to lobby -> select Gate 5 (ARENA_TEMPLE warm golden sandstone) -> start battle
    await page.getByTestId('btn-pause').click();
    await page.getByTestId('btn-quit-to-title').click();
    await page.getByTestId('btn-stage-5').click();
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(2400);

    const templeSnap = await readV41Snapshot(page);
    expect(templeSnap.scene).toBe('MATCH');
    expect(templeSnap.mapId).toBe('ARENA_TEMPLE');
    expect(templeSnap.entityScale).toBe(1.0);
    expect(templeSnap.activeTracks).toBeGreaterThan(0);
    expect(await sampleCenterCanvasPixels(page)).toBeGreaterThan(200);

    await page.screenshot({ path: `${SCRATCH_DIR}/v60_temple_1280x720.png` });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V41-02: Portrait mobile 390x844 switches cleanly to 0.90x responsive entity scale', async ({
    page,
  }) => {
    mkdirSync(SCRATCH_DIR, { recursive: true });
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?skipPrologue=1');
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(2200);

    const mobileSnap = await readV41Snapshot(page);
    expect(mobileSnap.scene).toBe('MATCH');
    expect(mobileSnap.entityScale).toBe(0.9);
    expect(mobileSnap.logicalViewW).toBeLessThan(mobileSnap.logicalViewH);
    expect(await sampleCenterCanvasPixels(page)).toBeGreaterThan(200);

    await page.screenshot({ path: `${SCRATCH_DIR}/v41_mobile_390x844.png` });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
