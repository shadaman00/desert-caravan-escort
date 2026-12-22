import { test, expect, type Page } from '@playwright/test';

interface MinimalHudSnapshot {
  scene: string;
  playerX: number;
  playerY: number;
  combatTempoScale: number;
  tacticalStance: string;
  stanceRingRemainSec: number;
  showMinimap: boolean;
  playerSquadVelocities: Array<{
    id: string;
    vx: number;
    vy: number;
    desiredX: number;
    desiredY: number;
    stanceBoost: boolean;
  }>;
}

async function readSnapshot(page: Page): Promise<MinimalHudSnapshot> {
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __SANDWALKER_V3__?: { getSnapshot: () => MinimalHudSnapshot };
      }
    ).__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('Phase 9 — Minimal Battle HUD (80%+ Visibility) & Diegetic AI Feedback', () => {
  test('TC-V37-01: Secures >=80% unobstructed battlefield area at 1280x720 and 390x844 with 0 duplicate controls', async ({
    browser,
  }) => {
    const viewports = [
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: vp });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto('/?skipPrologue=1');
      await page.getByTestId('btn-start-match').click();
      await page.waitForTimeout(250);

      // Duplicate/clutter elements must not exist
      await expect(page.getByTestId('hud-combo-gauge')).toHaveCount(0);
      await expect(page.getByTestId('hud-turret-quick-bar')).toHaveCount(0);
      await expect(page.getByTestId('hud-synergy-panel')).toHaveCount(0);
      await expect(page.getByTestId('btn-wagon-dash')).toHaveCount(0);

      // Top bar <= 38px & bottom dock <= 60px
      const metrics = await page.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const vpArea = vw * vh;

        const rectArea = (sel: string): { area: number; height: number } => {
          const el = document.querySelector(sel) as HTMLElement | null;
          if (!el) return { area: 0, height: 0 };
          const r = el.getBoundingClientRect();
          return { area: Math.max(0, r.width) * Math.max(0, r.height), height: r.height };
        };

        const top = rectArea('[data-testid="layer-1-hud"]');
        const ally = rectArea('[data-testid="ally-status-bar"]');
        const enemy = rectArea('[data-testid="enemy-status-bar"]');
        const dock = rectArea('[data-testid="layer-3-controls"]');
        const leftDock = rectArea('[data-testid="hud-stance-group"]');
        const rightDock = rectArea('.arena-action-deck');

        const hudArea = top.area + ally.area + enemy.area + leftDock.area + rightDock.area;
        return {
          topH: top.height,
          dockH: dock.height,
          visibleRatio: 1 - hudArea / Math.max(1, vpArea),
        };
      });

      expect(metrics.topH, `Top header height at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(38);
      expect(metrics.dockH, `Bottom dock height at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(60);
      expect(metrics.visibleRatio, `Visible battlefield ratio at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(
        0.8
      );
      expect(pageErrors).toEqual([]);
      await context.close();
    }
  });

  test('TC-V37-02: Floating joystick, Pause minimap/WuXing toggle & <0.2s AI stance reaction', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?skipPrologue=1');
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(300);

    // 1. Minimap is OFF by default, combat tempo is 0.75x, and Pause overlay hides Wu Xing summary
    const initSnap = await readSnapshot(page);
    expect(initSnap.showMinimap).toBe(false);
    expect(initSnap.combatTempoScale).toBe(0.75);

    await page.getByTestId('btn-pause').click();
    await expect(page.getByTestId('pause-synergy-summary')).toHaveCount(0);
    await expect(page.getByTestId('hud-wuxing-wheel')).toHaveCount(0);
    await page.getByTestId('btn-toggle-minimap').click();
    await expect(page.getByTestId('btn-toggle-minimap')).toContainText('미니맵: ON');
    await page.getByTestId('btn-resume-match').click();
    expect((await readSnapshot(page)).showMinimap).toBe(true);

    // 2. Joystick hidden initially -> visible immediately during 1-step canvas drag -> tap [수동 중] returns to AUTO & hides joystick
    const joy = page.getByTestId('virtual-joystick-base');
    await expect(joy).not.toHaveClass(/is-visible/);
    await page.mouse.move(150, 250);
    await page.mouse.down();
    await page.mouse.move(195, 250, { steps: 5 });
    await expect(joy).toHaveClass(/is-visible/);
    await page.waitForTimeout(250);
    await page.mouse.up();
    await expect(page.getByTestId('btn-control-mode-toggle')).toHaveClass(/is-manual/);
    await page.getByTestId('btn-control-mode-toggle').click();
    await expect(joy).not.toHaveClass(/is-visible/);

    // 3. Stance click updates tactical stance ring & AI desired coordinates within 200ms
    await page.getByTestId('btn-stance-SPREAD').click();
    await page.waitForTimeout(120);
    const spreadSnap = await readSnapshot(page);
    expect(spreadSnap.tacticalStance).toBe('SPREAD');
    expect(spreadSnap.stanceRingRemainSec).toBeGreaterThan(0.2);
    expect(spreadSnap.playerSquadVelocities.some((u) => u.stanceBoost)).toBe(true);

    await page.getByTestId('btn-stance-CHARGE').click();
    await page.waitForTimeout(120);
    const chargeSnap = await readSnapshot(page);
    expect(chargeSnap.tacticalStance).toBe('CHARGE');
    expect(chargeSnap.stanceRingRemainSec).toBeGreaterThan(0.2);
    const tarekCharge = chargeSnap.playerSquadVelocities.find((u) => u.id === 'tarek')!;
    expect(tarekCharge.desiredX).toBeGreaterThan(spreadSnap.playerX);

    expect(pageErrors).toEqual([]);
  });
});
