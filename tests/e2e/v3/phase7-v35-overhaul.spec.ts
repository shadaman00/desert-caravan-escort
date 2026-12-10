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

    // No persistent Auto/Manual toggle or duplicate HUD bloat exists while idle in AUTO mode
    await expect(page.getByTestId('btn-autopilot-toggle')).toHaveCount(0);
    await expect(page.getByTestId('btn-control-mode-toggle')).not.toHaveClass(/is-visible/);
    await expect(page.getByTestId('hud-combo-gauge')).toHaveCount(0);
    await expect(page.getByTestId('hud-turret-quick-bar')).toHaveCount(0);
    await expect(page.getByTestId('hud-synergy-panel')).toHaveCount(0);
    await expect(page.getByTestId('btn-wagon-dash')).toHaveCount(0);

    // 2s non-blocking tactical briefing appears immediately on start, then auto-dismisses
    const briefing = page.getByTestId('hud-tactical-briefing');
    await expect(briefing).toBeVisible();
    await expect(briefing).toContainText('전술 브리핑');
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

    // Consolidated single-button Turret Cycle (HARPOON -> LASER -> MORTAR -> HARPOON)
    const turretBtn = page.getByTestId('btn-turret-cycle');
    await expect(turretBtn).toContainText('고대 작살포');
    await turretBtn.click();
    await expect(turretBtn).toContainText('열선 레이저');
    expect((await readSnapshot(page)).equippedTurret).toBe('LASER');

    await turretBtn.click();
    await expect(turretBtn).toContainText('화염 박격포');
    expect((await readSnapshot(page)).equippedTurret).toBe('MORTAR');

    await turretBtn.click();
    await expect(turretBtn).toContainText('고대 작살포');

    // 48x48px+ touch target checks on single-row 6-button commander dock
    const targetIds = [
      'btn-stance-CHARGE',
      'btn-stance-ESCORT',
      'btn-stance-SPREAD',
      'btn-turret-cycle',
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

  test('TC-V35-02: Consolidated 2-button lobby, 3-tab camp, 3-tier progressive disclosure & Codex popover', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // Consolidated Lobby: single camp entry (no btn-open-formation / btn-lobby-edit-formation / btn-scout-to-formation duplicates) + 3-map guide trigger
    await expect(page.getByTestId('btn-open-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-lobby-edit-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-scout-to-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-start-match')).toBeVisible();
    await expect(page.getByTestId('btn-open-camp')).toBeVisible();
    await expect(page.getByTestId('camp-supply-badge')).toBeVisible();
    await expect(page.getByTestId('btn-open-map-guide')).toBeVisible();

    // Direct entry via hero strip or camp button opens Tab 1 (FORMATION) without Tab 4 (SYNERGY)
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-tab-synergy')).toHaveCount(0);
    await expect(page.getByTestId('camp-formation-panel')).toBeVisible();

    // Step 1: 1-line wheel resonance summary + Step 2: 1-line selected hero summary bar
    await expect(page.getByTestId('camp-wheel-summary')).toContainText('활성 상생');
    await expect(page.getByTestId('camp-synergy-summary-bar')).toBeVisible();
    await expect(page.getByTestId('camp-synergy-detail')).toHaveCount(0);

    // Clicking STEEL Pentagon node selects Sera & expands 3-tier detail drawer cleanly
    const campWheel = page.getByTestId('camp-wuxing-wheel');
    await campWheel.getByTestId('wuxing-node-STEEL').click();
    const detail = page.getByTestId('camp-synergy-detail');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('세라');
    await expect(detail).toContainText('강철 관통 공명');
    await expect(detail).toContainText('태양 오행진');
    await expect(detail).toContainText('[충족]');

    // Clicking SAND node updates drawer to Tarek
    await campWheel.getByTestId('wuxing-node-SAND').click();
    await expect(detail).toContainText('타리크');
    await expect(detail).toContainText('대지 요새 공명');

    // Toggle detail closed
    await page.getByTestId('btn-toggle-synergy-detail').click();
    await expect(page.getByTestId('camp-synergy-detail')).toHaveCount(0);

    // Step 3: Full Codex Popover opens over Formation tab without losing context
    await page.getByTestId('btn-open-codex-popover').click();
    await expect(page.getByTestId('camp-codex-popover')).toBeVisible();
    await expect(page.getByTestId('camp-synergy-codex')).toBeVisible();
    await expect(page.getByTestId('codex-tier-IRON_ESCORT')).toBeVisible();
    await page.getByTestId('btn-close-codex-popover').click();
    await expect(page.getByTestId('camp-codex-popover')).toBeHidden();

    expect(pageErrors).toEqual([]);
  });

  test('TC-V35-04: Stage 4 SSOT counter parity, discount relocation, and Zero-Scroll 3-tab camp at 1280x720', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const seeded = {
        schemaVersion: '3.0.0',
        currencies: {
          gold: 500,
          gears: 5,
          emblems: 0,
          steelPlates: 2,
          trainingTomes: 2,
          unopenedChests: { common: 2, rare: 0, legend: 0 },
        },
        wagon: {
          armorLv: 1,
          engineLv: 1,
          equippedTurret: 'MORTAR',
          unlockedTurrets: ['HARPOON', 'LASER', 'MORTAR'],
          turretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
        },
        activeSquadIds: ['tarek', 'sera', 'zara', 'aziz'],
        matchStats: {
          currentStage: 4,
          winsCount: 3,
          lossesCount: 0,
          totalMatches: 3,
          winStreak: 3,
          consecutiveWinsWithoutMiniGame: 1,
          lastMiniGameType: null,
          discountActive: false,
          dailyFreeChestsRemaining: 3,
        },
        selectedMapId: 'AUTO',
      };
      window.localStorage.setItem('sandwalker_arena_save_v3', JSON.stringify(seeded));
    });

    await page.goto('/');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.4 태양열 공성 화염차');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('태양');

    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();

    // No Ad discount button in Formation tab
    await expect(page.getByTestId('btn-ad-discount')).toHaveCount(0);

    // Zero-scroll check in Tab 1 (FORMATION) at 1280x720
    const formationScrollOverflow = await page.evaluate(() => {
      const body = document.querySelector('[data-testid="camp-body"]') as HTMLElement | null;
      return body ? body.scrollHeight - body.clientHeight : 999;
    });
    expect(formationScrollOverflow).toBeLessThanOrEqual(2);

    // Discovery UI (v4.0): spoiler counter badges are removed; players deduce counters via Wu Xing wheel
    const campWheel = page.getByTestId('camp-wuxing-wheel');
    await campWheel.getByTestId('wuxing-node-OASIS').click();
    await expect(page.getByTestId('camp-hero-counter-badge')).toHaveCount(0);
    await expect(page.getByTestId('camp-drawer-counter-badge')).toHaveCount(0);
    await expect(page.getByTestId('camp-synergy-detail')).toContainText('아지즈');

    await campWheel.getByTestId('wuxing-node-STEEL').click();
    await expect(page.getByTestId('camp-synergy-summary-bar')).toContainText('세라');
    await expect(page.getByTestId('camp-hero-counter-badge')).toHaveCount(0);
    await expect(page.getByTestId('camp-drawer-counter-badge')).toHaveCount(0);

    // Tab 2 (SQUAD): Master-Detail layout, deployed heroes sorted first with "출전 중", zero vertical/horizontal overflow
    await page.getByTestId('camp-tab-squad').click();
    await expect(page.getByTestId('btn-ad-discount')).toBeVisible();
    await expect(page.getByTestId('camp-hero-detail-panel')).toBeVisible();
    await expect(page.getByTestId('camp-hero-kasim')).toContainText('출전 중');
    await expect(page.getByTestId('camp-hero-aziz')).toContainText('출전 중');
    const firstCardTestId = await page.evaluate(() => {
      const first = document.querySelector('.camp-hero-grid .camp-hero-card') as HTMLElement | null;
      return first?.dataset.testid ?? null;
    });
    expect(firstCardTestId).toBe('camp-hero-kasim');
    const squadScrollOverflow = await page.evaluate(() => {
      const body = document.querySelector('[data-testid="camp-body"]') as HTMLElement | null;
      return body ? body.scrollHeight - body.clientHeight : 999;
    });
    expect(squadScrollOverflow).toBeLessThanOrEqual(2);

    // Tab 3 (WAGON): Discovery UI (no recommended-turret spoiler ribbon), grouped Chassis/Turrets, zero vertical scroll
    await page.getByTestId('camp-tab-wagon').click();
    await expect(page.getByTestId('btn-ad-discount')).toBeVisible();
    await expect(page.getByTestId('wagon-recommended-turret')).toHaveCount(0);
    await expect(page.getByTestId('wagon-group-chassis')).toBeVisible();
    await expect(page.getByTestId('wagon-group-turrets')).toBeVisible();
    const wagonScrollOverflow = await page.evaluate(() => {
      const body = document.querySelector('[data-testid="camp-body"]') as HTMLElement | null;
      return body ? body.scrollHeight - body.clientHeight : 999;
    });
    expect(wagonScrollOverflow).toBeLessThanOrEqual(2);

    expect(pageErrors).toEqual([]);
    await context.close();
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
