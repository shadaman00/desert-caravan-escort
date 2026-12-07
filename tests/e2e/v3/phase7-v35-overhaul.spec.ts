import { test, expect, type Page } from '@playwright/test';

interface V35Snapshot {
  scene: string;
  mapId: string;
  playerX: number;
  playerY: number;
  equippedTurret: string;
  autoPilotActive: boolean;
  tacticalStance: string;
  tacticalBriefingVisible: boolean;
  comboGauge: number;
  comboActive: boolean;
}

async function readSnapshot(page: Page): Promise<V35Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V35Snapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.5 — Tactical Auto-Pilot HUD, 3-Tier Codex & Fullscreen Multi-Viewport', () => {
  test('TC-V35-01: Opening 2s briefing, zero Auto/Manual toggle, hands-off Auto-Pilot, 48px+ stance & turret buttons', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('btn-start-match').click();

    // No Auto/Manual toggle UI exists
    await expect(page.getByTestId('btn-autopilot-toggle')).toHaveCount(0);

    // 2s non-blocking tactical briefing appears immediately on start, then auto-dismisses
    const briefing = page.getByTestId('hud-tactical-briefing');
    await expect(briefing).toBeVisible();
    await expect(briefing).toContainText('전술 브리핑');
    await expect(page.getByTestId('hud-combo-gauge')).toBeVisible();
    await expect(page.getByTestId('btn-synergy-combo')).toBeVisible();

    await page.waitForTimeout(2500);
    await expect(briefing).toBeHidden();

    // Hands-off Auto-Pilot moves player wagon smoothly after match start
    const snapAuto = await readSnapshot(page);
    expect(snapAuto.autoPilotActive).toBe(true);
    expect(snapAuto.playerX).toBeGreaterThan(185);

    // Stance 3-buttons update stance cleanly
    await page.getByTestId('btn-stance-CHARGE').click();
    await expect(page.getByTestId('btn-stance-CHARGE')).toHaveClass(/is-active/);
    expect((await readSnapshot(page)).tacticalStance).toBe('CHARGE');

    await page.getByTestId('btn-stance-SPREAD').click();
    await expect(page.getByTestId('btn-stance-SPREAD')).toHaveClass(/is-active/);
    expect((await readSnapshot(page)).tacticalStance).toBe('SPREAD');

    await page.getByTestId('btn-stance-ESCORT').click();
    await expect(page.getByTestId('btn-stance-ESCORT')).toHaveClass(/is-active/);
    expect((await readSnapshot(page)).tacticalStance).toBe('ESCORT');

    // One-touch turret buttons synchronize with wagon equippedTurret & btn-turret-cycle
    await page.getByTestId('btn-turret-LASER').click();
    await expect(page.getByTestId('btn-turret-LASER')).toHaveClass(/is-active/);
    await expect(page.getByTestId('btn-turret-cycle')).toContainText('열선 레이저');
    expect((await readSnapshot(page)).equippedTurret).toBe('LASER');

    await page.getByTestId('btn-turret-MORTAR').click();
    await expect(page.getByTestId('btn-turret-MORTAR')).toHaveClass(/is-active/);
    await expect(page.getByTestId('btn-turret-cycle')).toContainText('화염 박격포');

    await page.getByTestId('btn-turret-HARPOON').click();
    await expect(page.getByTestId('btn-turret-HARPOON')).toHaveClass(/is-active/);
    await expect(page.getByTestId('btn-turret-cycle')).toContainText('고대 작살포');

    // 48x48px+ touch target checks on one-hand commander deck
    const targetIds = [
      'btn-stance-CHARGE',
      'btn-stance-ESCORT',
      'btn-stance-SPREAD',
      'btn-turret-HARPOON',
      'btn-turret-LASER',
      'btn-turret-MORTAR',
      'btn-wagon-dash',
      'btn-captain-ult',
      'btn-synergy-combo',
    ];
    for (const tid of targetIds) {
      const box = await page.getByTestId(tid).boundingBox();
      expect(box, `Missing bounding box for ${tid}`).not.toBeNull();
      expect(box!.width, `${tid} width >= 48`).toBeGreaterThanOrEqual(48);
      expect(box!.height, `${tid} height >= 48`).toBeGreaterThanOrEqual(48);
    }

    expect(pageErrors).toEqual([]);
  });

  test('TC-V35-02: Interactive 3-tier synergy codex drawer updates on Pentagon node clicks in Formation & Synergy tabs', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('btn-open-formation').click();

    const detail = page.getByTestId('camp-synergy-detail');
    await expect(detail).toBeVisible();

    // Click STEEL node -> selects Sera & displays Tier-1 / Tier-2 / Tier-3 [충족] status
    const campWheel = page.getByTestId('camp-wuxing-wheel');
    await campWheel.getByTestId('wuxing-node-STEEL').click();
    await expect(detail).toContainText('세라');
    await expect(detail).toContainText('강철 관통 공명');
    await expect(detail).toContainText('태양 오행진');
    await expect(detail).toContainText('[충족]');

    // Click SAND node -> selects Tarek/Harun & displays 대지 요새 공명
    await campWheel.getByTestId('wuxing-node-SAND').click();
    await expect(detail).toContainText('타리크');
    await expect(detail).toContainText('대지 요새 공명');

    // Switch to Synergy Tab -> verify both legacy Tier codex and interactive 3-tier codex detail
    await page.getByTestId('camp-tab-synergy').click();
    await expect(page.getByTestId('codex-tier-IRON_ESCORT')).toBeVisible();
    await expect(page.getByTestId('camp-codex-detail')).toBeVisible();
    await page.getByTestId('camp-codex-detail-hero-lili').click();
    await expect(page.getByTestId('camp-codex-detail')).toContainText('샘물 축복');

    expect(pageErrors).toEqual([]);
  });

  test('TC-V35-03: Fullscreen canvas fills 100% viewport with zero letterboxing across 390x844, 768x1024, and 1280x720', async ({
    browser,
  }) => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 720 },
    ];

    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: vp });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.goto('/');
      await page.getByTestId('btn-start-match').click();
      await page.waitForTimeout(250);

      const metrics = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="battlefield-canvas"]') as HTMLCanvasElement | null;
        if (!c) return null;
        const rect = c.getBoundingClientRect();
        return {
          cssW: rect.width,
          cssH: rect.height,
          bufW: c.width,
          bufH: c.height,
        };
      });

      expect(metrics).not.toBeNull();
      expect(metrics!.cssW).toBeGreaterThanOrEqual(vp.width * 0.98);
      expect(metrics!.cssH).toBeGreaterThanOrEqual(vp.height * 0.98);

      const viewAspect = vp.width / vp.height;
      const bufAspect = metrics!.bufW / metrics!.bufH;
      const aspectDrift = Math.abs(bufAspect - viewAspect) / viewAspect;
      expect(aspectDrift).toBeLessThanOrEqual(0.15);

      await expect(page.getByTestId('layer-1-hud')).toBeVisible();
      await expect(page.getByTestId('layer-3-controls')).toBeVisible();

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      await context.close();
    }
  });
});
