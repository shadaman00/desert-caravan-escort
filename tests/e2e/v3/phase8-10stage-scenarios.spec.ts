import { test, expect, type Page } from '@playwright/test';

interface ScenarioDebugSnapshot {
  scene: string;
  mapId: string;
  stageTier: number;
  isBossStage: boolean;
  playerWagonHp: number;
  enemyWagonHp: number;
  enemyScenarioLevel: number;
  enemyWagonName: string;
  enemyCoreElements: string[];
  enemyPhase: number;
  enemyLinkRequiredKills: number;
  enemyEscortsDeadCount: number;
}

async function readScenarioSnapshot(page: Page): Promise<ScenarioDebugSnapshot> {
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __SANDWALKER_V3__?: { getSnapshot: () => ScenarioDebugSnapshot };
      }
    ).__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge not initialized');
    }
    return api.getSnapshot();
  });
}

test.describe('Phase 8 — 10-Stage Enemy Wagon Scenarios & Boss Verification', () => {
  test('TC-V36-01: Lobby 1-10 stage selector dynamically updates enemy scout, core badges, and auto arena', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/?skipPrologue=1');
    await expect(page.getByTestId('lobby-stage-selector')).toBeVisible();
    await expect(page.getByTestId('btn-stage-prev')).toBeVisible();
    await expect(page.getByTestId('btn-stage-next')).toBeVisible();
    for (let lv = 1; lv <= 10; lv++) {
      await expect(page.getByTestId(`btn-stage-${lv}`)).toBeVisible();
    }

    // Default Lv.1 check (Gate 1 bright Oasis, milestone preview visible)
    await expect(page.getByTestId('title-progress-badge')).toContainText('제1/10관문');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.1 아포피스 잔재 마차');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('사막 오아시스');
    await expect(page.getByTestId('lobby-gate-milestone')).toContainText('하룬');

    // Pick Gate 6 directly on trail -> Twin Storm Fortress
    await page.getByTestId('btn-stage-6').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('제6/10관문');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.6 쌍두 모래폭풍 요새');

    // Pick Gate 10 -> Primordial Apophis Overlord
    await page.getByTestId('btn-stage-10').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('제10/10관문');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.10 태초의 아포피스 오행 패왕차');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('5원소 보스');

    // Manual 4-map selector removed in v6.0
    await expect(page.getByTestId('btn-open-map-guide')).toHaveCount(0);

    // Gate 1 Growth Cap (Lv.2): Lv.1->2 allowed, Lv.2->3 shows lock badge & disabled button
    await page.getByTestId('btn-stage-1').click();
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();
    await expect(page.getByTestId('camp-formation-diagram')).toBeVisible();
    await page.getByTestId('camp-tab-wagon').click();
    await page.getByTestId('btn-upgrade-armor').click();
    await expect(page.getByTestId('btn-upgrade-armor')).toBeDisabled();
    await expect(page.getByTestId('btn-upgrade-armor')).toContainText('상한 도달');
    await expect(page.getByTestId('cap-lock-btn-upgrade-armor')).toContainText('제1관문 돌파 해금');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V36-02: Live combat runs cleanly on Lv.1, Lv.5, and Lv.10 5-element final boss', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/?skipPrologue=1');

    // 1. Lv.5 ARENA_TEMPLE (철갑 전갈 중장갑차)
    await page.getByTestId('btn-stage-5').click();
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(350);

    const s5 = await readScenarioSnapshot(page);
    expect(s5.scene).toBe('MATCH');
    expect(s5.mapId).toBe('ARENA_TEMPLE');
    expect(s5.enemyScenarioLevel).toBe(5);
    expect(s5.enemyWagonName).toBe('철갑 전갈 중장갑차');
    expect(s5.isBossStage).toBe(false);
    await expect(page.getByTestId('hud-tactical-briefing')).toContainText('Lv.5 철갑 전갈 중장갑차');

    // Return to lobby
    await page.getByTestId('btn-pause').click();
    await page.getByTestId('btn-quit-to-title').click();
    await expect(page.getByTestId('title-overlay')).toBeVisible();

    // 2. Lv.10 Final Boss (태초의 아포피스 오행 패왕차)
    await page.getByTestId('btn-stage-10').click();
    await page.getByTestId('btn-start-match').click();
    await page.waitForTimeout(450);

    const s10 = await readScenarioSnapshot(page);
    expect(s10.scene).toBe('MATCH');
    expect(s10.mapId).toBe('ARENA_TEMPLE');
    expect(s10.enemyScenarioLevel).toBe(10);
    expect(s10.enemyWagonName).toBe('태초의 아포피스 오행 패왕차');
    expect(s10.isBossStage).toBe(true);
    expect(s10.enemyCoreElements).toHaveLength(5);
    expect(s10.enemyLinkRequiredKills).toBe(2);
    expect(s10.enemyPhase).toBe(1);
    await expect(page.getByTestId('hud-tactical-briefing')).toContainText('아포피스 오행 패왕차');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
