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

    await page.goto('/');
    await expect(page.getByTestId('lobby-stage-selector')).toBeVisible();
    await expect(page.getByTestId('btn-stage-prev')).toBeVisible();
    await expect(page.getByTestId('btn-stage-picker')).toBeVisible();
    await expect(page.getByTestId('btn-stage-next')).toBeVisible();

    // Open stage quick-jump popover and confirm Lv.1..Lv.10
    await page.getByTestId('btn-stage-picker').click();
    await expect(page.getByTestId('lobby-stage-popover')).toBeVisible();
    for (let lv = 1; lv <= 10; lv++) {
      await expect(page.getByTestId(`btn-stage-${lv}`)).toBeVisible();
    }
    await page.getByTestId('btn-stage-picker').click();

    // Default Lv.1 check (icon-centric discovery scout without spoiler hint or redundant core-link pill)
    await expect(page.getByTestId('title-progress-badge')).toContainText('Stage 1/10 도전');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.1 아포피스 잔재 마차 (1.00×)');
    await expect(page.getByTestId('lobby-enemy-scout')).not.toContainText('코어 링크');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('호위');

    // Pick Stage 6 via quick-jump popover -> Dual core Twin Storm Fortress
    await page.getByTestId('btn-stage-picker').click();
    await page.getByTestId('btn-stage-6').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('Stage 6/10 도전');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.6 쌍두 모래폭풍 요새 (4.95×)');

    // Pick Stage 10 -> Primordial Apophis Overlord
    await page.getByTestId('btn-stage-picker').click();
    await page.getByTestId('btn-stage-10').click();
    await expect(page.getByTestId('title-progress-badge')).toContainText('Stage 10/10 도전');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('Lv.10 태초의 아포피스 오행 패왕차 (11.60×)');
    await expect(page.getByTestId('lobby-enemy-scout')).toContainText('5원소 보스');

    // Duplicate formation buttons must stay absent; 3-map guide button opens summary card popover
    await expect(page.getByTestId('btn-lobby-edit-formation')).toHaveCount(0);
    await expect(page.getByTestId('btn-scout-to-formation')).toHaveCount(0);
    await page.getByTestId('btn-open-map-guide').click();
    await expect(page.getByTestId('lobby-map-guide-popover')).toBeVisible();
    await expect(page.getByTestId('lobby-map-card-ARENA_OASIS')).toContainText('신기루 샘물');
    await expect(page.getByTestId('lobby-map-card-ARENA_CANYON')).toContainText('태양 코어');
    await expect(page.getByTestId('lobby-map-card-ARENA_TEMPLE')).toContainText('고대 제단');
    await page.getByTestId('btn-pick-map-ARENA_CANYON').click();
    await expect(page.getByTestId('lobby-map-guide-popover')).toBeHidden();
    await expect(page.getByTestId('btn-map-ARENA_CANYON')).toHaveClass(/is-active/);
    await page.getByTestId('btn-map-AUTO').click();

    // Sole Camp Entry -> Formation Tab opens in Discovery mode (spoiler guide & counter tags removed)
    await page.getByTestId('btn-stage-picker').click();
    await page.getByTestId('btn-stage-1').click();
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();
    await expect(page.getByTestId('formation-scout-guide')).toHaveCount(0);
    await expect(page.getByTestId('formation-rec-hero-zara')).toHaveCount(0);

    // Stage 1 Growth Cap (Lv.2): Lv.1->2 upgrade allowed, Lv.2->3 shows lock badge & disabled button
    await page.getByTestId('camp-tab-wagon').click();
    await page.getByTestId('btn-upgrade-armor').click();
    await expect(page.getByTestId('btn-upgrade-armor')).toBeDisabled();
    await expect(page.getByTestId('btn-upgrade-armor')).toContainText('상한 도달');
    await expect(page.getByTestId('cap-lock-btn-upgrade-armor')).toContainText('적 Lv.1 격파 해금');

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

    await page.goto('/');

    // 1. Lv.5 ARENA_TEMPLE (철갑 전갈 중장갑차)
    await page.getByTestId('btn-stage-picker').click();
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
    await page.getByTestId('btn-stage-picker').click();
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
