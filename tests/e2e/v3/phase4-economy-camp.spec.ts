import { test, expect, type Page } from '@playwright/test';

interface V3Phase4Snapshot {
  scene: string;
  gold: number;
  gears: number;
  armorLv: number;
  engineLv: number;
  stageTier: number;
  playerWagonHp: number;
}

async function readSnapshot(page: Page): Promise<V3Phase4Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SANDWALKER_V3__?: { getSnapshot: () => V3Phase4Snapshot } })
      .__SANDWALKER_V3__;
    if (!api) {
      throw new Error('__SANDWALKER_V3__ debug bridge missing');
    }
    return api.getSnapshot();
  });
}

test.describe('PRD v3.0 Phase 4 — Camp Upgrade Economy, Synergy Codex & Persistence', () => {
  test('TC-V3-P4-01: Wagon/Hero/Star/Chest upgrades & Synergy Codex persist across page reload', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();

    // 1. Switch to Wagon Tab -> Direct-touch 3-pin cockpit: switch turret via turret pin, upgrade Armor via armor pin
    await page.getByTestId('camp-tab-wagon').click();
    await expect(page.getByTestId('camp-wagon-preview')).toBeVisible();
    await expect(page.getByTestId('camp-wagon-preview')).toHaveAttribute('data-equipped-turret', 'HARPOON');
    await page.getByTestId('wagon-pin-turret').click();
    await page.getByTestId('btn-equip-turret-LASER').click();
    await expect(page.getByTestId('camp-wagon-preview')).toHaveAttribute('data-equipped-turret', 'LASER');
    await page.getByTestId('btn-equip-turret-HARPOON').click();
    await page.getByTestId('wagon-pin-armor').click();
    await page.getByTestId('btn-upgrade-armor').click();
    expect((await readSnapshot(page)).gold).toBe(215);

    // 2. Switch to Squad Tab -> Select Tarek in left textless portrait rail -> Level up & Promote via ActionCostButton + open chest in conditional Supply Drawer
    await page.getByTestId('camp-tab-squad').click();
    await expect(page.getByTestId('camp-hero-detail-panel')).toBeVisible();
    await page.getByTestId('camp-hero-tarek').click();
    await expect(page.getByTestId('acb-cost-btn-level-tarek')).toContainText('215');
    await page.getByTestId('btn-level-tarek').click();
    await expect(page.getByTestId('hero-lv-tarek')).toContainText('Lv.2');

    await page.getByTestId('btn-promote-tarek').click();
    await expect(page.getByTestId('hero-star-tarek')).toContainText('★★');

    await page.getByTestId('btn-toggle-supply-drawer').click();
    await expect(page.getByTestId('camp-supply-drawer')).toBeVisible();
    await page.getByTestId('btn-open-supply-chest').click();
    await expect(page.getByTestId('camp-chest-reveal')).toBeVisible();
    await expect(page.getByTestId('btn-open-supply-chest')).toHaveCount(0);

    // 3. Switch immediately to Formation Tab (scoped reveal must NOT block header tabs) -> verify radar chart & clean layout
    await page.getByTestId('camp-tab-formation').click();
    await expect(page.locator('[data-testid^="btn-preset-"]')).toHaveCount(0);
    await expect(page.getByTestId('camp-active-synergy-strip')).toHaveCount(0);
    await expect(page.getByTestId('camp-squad-radar')).toBeVisible();

    // Verify migrated Wu Xing Codex in Lobby Game Manual (Tab 3)
    await page.getByTestId('btn-camp-close').click();
    await page.getByTestId('btn-open-manual').click();
    await page.getByTestId('manual-tab-strategy').click();
    await expect(page.getByTestId('camp-synergy-codex')).toBeVisible();
    await expect(page.getByTestId('codex-tier-IRON_ESCORT')).toContainText('Tier 1');
    await page.getByTestId('btn-close-manual').click();

    // 4. Reload browser page and verify persistence
    await page.reload();
    await page.getByTestId('btn-open-camp').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeVisible();

    const snapAfterReload = await readSnapshot(page);
    expect(snapAfterReload.armorLv).toBe(2);
    await page.getByTestId('camp-tab-squad').click();
    await page.getByTestId('camp-hero-tarek').click();
    await expect(page.getByTestId('hero-lv-tarek')).toContainText('Lv.2');
    await expect(page.getByTestId('hero-star-tarek')).toContainText('★★');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('TC-V3-P4-02: Departing from Camp applies upgraded Wagon Armor HP (1600) directly in battle', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('btn-open-camp').click();
    await page.getByTestId('camp-tab-wagon').click();
    await page.getByTestId('btn-upgrade-armor').click();

    await page.getByTestId('btn-camp-depart').click();
    await expect(page.getByTestId('camp-upgrade-modal')).toBeHidden();
    await expect(page.getByTestId('hud-player-hp-bar')).toContainText('1600');

    const snap = await readSnapshot(page);
    expect(snap.scene).toBe('MATCH');
    expect(snap.playerWagonHp).toBeGreaterThanOrEqual(1500);
  });
});
