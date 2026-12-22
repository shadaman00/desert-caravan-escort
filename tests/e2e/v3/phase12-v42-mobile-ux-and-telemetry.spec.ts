import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  'C:/Users/Lim Ki Yong/.gemini/antigravity/brain/2b656665-5ec7-47a5-af6b-5f73c977e580/scratch/v60-verify';

const VIEWPORTS = [
  { name: '844x390', width: 844, height: 390 },
  { name: '915x412', width: 915, height: 412 },
] as const;

async function checkMinVisibleFontSize(page: Page, rootSelector: string): Promise<number> {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) as HTMLElement | null;
    if (!root) return 0;
    let minFs = 999;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent?.trim() ?? '';
      if (!text) continue;
      const el = node.parentElement;
      if (!el) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const fs = parseFloat(style.fontSize);
      if (Number.isFinite(fs) && fs < minFs) {
        minFs = fs;
      }
    }
    return minFs === 999 ? 0 : minFs;
  }, rootSelector);
}

async function readSnapshot(page: Page) {
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __SANDWALKER_V3__?: {
          getSnapshot: () => {
            scene: string;
            mapId: string;
            gold: number;
            gears: number;
            loadedAssetsCount: number;
            controlMode: 'AUTO' | 'MANUAL';
            ultActive: boolean;
          };
        };
      }
    ).__SANDWALKER_V3__;
    if (!api) throw new Error('__SANDWALKER_V3__ missing');
    return api.getSnapshot();
  });
}

async function checkZeroScroll(page: Page, selector: string): Promise<{ v: number; h: number }> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return { v: 999, h: 999 };
    return {
      v: el.scrollHeight - el.clientHeight,
      h: el.scrollWidth - el.clientWidth,
    };
  }, selector);
}

test.describe('v6.0 — 3-Cut Prologue, 10-Gate Trail Lobby, 4-Tab Oasis Camp & Warm HD Art Remaster', () => {
  test('TC-V60-prologue: Fresh boot plays 3-cut prologue, persists dismissal across reload, and replays via Story button', async ({
    browser,
  }) => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('prologue-overlay')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/844x390_00_prologue_cut1.png` });

    await page.getByTestId('btn-prologue-next').click();
    await expect(page.getByTestId('prologue-dot-1')).toHaveClass(/is-active/);
    await page.getByTestId('btn-prologue-next').click();
    await expect(page.getByTestId('prologue-dot-2')).toHaveClass(/is-active/);
    await expect(page.getByTestId('btn-prologue-finish')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/844x390_00_prologue_cut3.png` });

    await page.getByTestId('btn-prologue-finish').click();
    await expect(page.getByTestId('prologue-overlay')).toBeHidden();

    // Persists across reload
    await page.reload();
    await expect(page.getByTestId('title-overlay')).toBeVisible();
    await expect(page.getByTestId('prologue-overlay')).toBeHidden();

    // Replays cleanly from Lobby Story button
    await page.getByTestId('btn-open-prologue').click();
    await expect(page.getByTestId('prologue-overlay')).toBeVisible();
    await page.getByTestId('btn-prologue-skip').click();
    await expect(page.getByTestId('prologue-overlay')).toBeHidden();

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  for (const vp of VIEWPORTS) {
    test(`TC-V60-${vp.name}: Full UX flow, zero scroll, senior font floor, 4-tab Oasis Camp, Jafar Supply Tent & Bright Oasis Battle`, async ({
      browser,
    }) => {
      mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      // Seed Gate 1 cleared save (Harun + Supply Tent unlocked) to inspect active Jafar tent
      await page.addInitScript(() => {
        window.localStorage.setItem(
          'sandwalker_arena_save_v3',
          JSON.stringify({
            schemaVersion: '3.0.0',
            prologueSeen: true,
            currencies: {
              gold: 600,
              gears: 8,
              emblems: 0,
              steelPlates: 0,
              trainingTomes: 0,
              unopenedChests: { common: 1, rare: 0, legend: 0 },
            },
            wagon: {
              armorLv: 1,
              engineLv: 1,
              equippedTurret: 'HARPOON',
              unlockedTurrets: ['HARPOON', 'MORTAR'],
              turretLevels: { HARPOON: 1, LASER: 1, MORTAR: 1 },
            },
            matchStats: {
              currentStage: 1,
              highestUnlockedStage: 4,
              winsCount: 0,
              lossesCount: 0,
              totalMatches: 0,
              winStreak: 0,
              consecutiveWinsWithoutMiniGame: 0,
              lastMiniGameType: null,
              discountActive: false,
              dailyFreeChestsRemaining: 3,
              campaignCleared: false,
              bestEndlessStage: 0,
            },
          })
        );
      });

      await page.goto('/');
      await page.waitForFunction(() => {
        const api = (
          window as unknown as {
            __SANDWALKER_V3__?: { getSnapshot: () => { loadedAssetsCount: number } };
          }
        ).__SANDWALKER_V3__;
        return api?.getSnapshot().loadedAssetsCount === 25;
      }, undefined, { timeout: 10000 });

      // 1. 10-Gate Desert Expedition Trail Lobby
      const lobbyOverflow = await checkZeroScroll(page, '.v6-lobby-card');
      expect(lobbyOverflow.v).toBeLessThanOrEqual(2);
      expect(lobbyOverflow.h).toBeLessThanOrEqual(2);
      expect(await checkMinVisibleFontSize(page, '.v6-lobby-card')).toBeGreaterThanOrEqual(10.5);
      await expect(page.getByTestId('lobby-expedition-trail')).toBeVisible();
      await expect(page.getByTestId('btn-open-map-guide')).toHaveCount(0);
      await expect(page.getByTestId('lobby-currency-gold')).toContainText('600');
      await expect(page.getByTestId('lobby-currency-gears')).toContainText('8');
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_01_lobby.png` });

      // 2. Unified 3-Tab Game Manual (fixed height delta <= 1px)
      await page.getByTestId('btn-open-manual').click();
      await expect(page.getByTestId('game-manual-modal')).toBeVisible();
      const manualHeights: number[] = [];
      for (const tabId of ['manual-tab-hud', 'manual-tab-tactics', 'manual-tab-strategy'] as const) {
        await page.getByTestId(tabId).click();
        const m = await page.evaluate(() => {
          const shell = document.querySelector('.manual-modal-shell') as HTMLElement | null;
          const body = document.querySelector('[data-testid="manual-body"]') as HTMLElement | null;
          return {
            h: shell ? shell.getBoundingClientRect().height : 0,
            bv: body ? body.scrollHeight - body.clientHeight : 999,
            bh: body ? body.scrollWidth - body.clientWidth : 999,
          };
        });
        manualHeights.push(m.h);
        expect(m.bv).toBeLessThanOrEqual(2);
        expect(m.bh).toBeLessThanOrEqual(2);
        expect(await checkMinVisibleFontSize(page, '.manual-modal-shell')).toBeGreaterThanOrEqual(10.5);
      }
      expect(Math.max(...manualHeights) - Math.min(...manualHeights)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_02_manual.png` });
      await page.getByTestId('btn-close-manual').click();

      // 3. Camp Tab 1 (1. 호위 진형): Sandwalker Formation Diagram + Non-duplicated Waiting Roster
      await page.getByTestId('btn-open-camp').click();
      await expect(page.getByTestId('camp-kasim-briefing')).toBeVisible();
      await expect(page.getByTestId('camp-formation-diagram')).toBeVisible();
      await expect(page.getByTestId('camp-waiting-roster')).toBeVisible();
      const tab1Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab1Overflow.v).toBeLessThanOrEqual(2);
      expect(tab1Overflow.h).toBeLessThanOrEqual(2);
      expect(await checkMinVisibleFontSize(page, '.v6-camp-shell')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_03_camp_formation.png` });

      // 4. Camp Tab 2 (2. 마차 수리)
      await page.getByTestId('camp-tab-wagon').click();
      await expect(page.getByTestId('camp-wagon-preview')).toBeVisible();
      await page.getByTestId('wagon-pin-turret').click();
      const tab2Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab2Overflow.v).toBeLessThanOrEqual(2);
      expect(tab2Overflow.h).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_04_camp_wagon.png` });

      // 5. Camp Tab 3 (3. 대원 훈련): Pure training, zero chest buttons
      await page.getByTestId('camp-tab-squad').click();
      await expect(page.getByTestId('camp-hero-detail-panel')).toBeVisible();
      await expect(page.getByTestId('btn-toggle-supply-drawer')).toHaveCount(0);
      await expect(page.getByTestId('v5-chest-shop-card')).toHaveCount(0);
      const tab3Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab3Overflow.v).toBeLessThanOrEqual(2);
      expect(tab3Overflow.h).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_05_camp_squad.png` });

      // 6. Camp Tab 4 (4. 자파르 보급소): Dedicated Oasis Supply Tent
      await page.getByTestId('camp-tab-supply').click();
      await expect(page.getByTestId('camp-supply-tent')).toBeVisible();
      await expect(page.getByTestId('btn-merge-chest')).toHaveCount(0);
      await expect(page.getByTestId('btn-ad-promote-chest')).toHaveCount(0);
      const tab4Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab4Overflow.v).toBeLessThanOrEqual(2);
      expect(tab4Overflow.h).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_06_camp_supply.png` });

      // 7. Bright Golden Oasis Battle + Gate 1 3-Point Non-Blocking Action Coach
      await page.getByTestId('btn-camp-depart').click();
      await page.waitForTimeout(600);
      const battleSnap = await readSnapshot(page);
      expect(battleSnap.scene).toBe('MATCH');
      expect(battleSnap.mapId).toBe('ARENA_OASIS');
      await expect(page.getByTestId('hud-action-coach')).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_07_battle_oasis.png` });

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      await context.close();
    });
  }

  test('TC-V60-defeat-modal: Defeat modal fits 844x390 unclipped with 2-currency rewards', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await context.newPage();

    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sandwalker_arena_save_v3',
        JSON.stringify({
          schemaVersion: '3.0.0',
          prologueSeen: true,
          matchStats: {
            currentStage: 10,
            highestUnlockedStage: 10,
            winsCount: 9,
            lossesCount: 0,
            totalMatches: 9,
            winStreak: 0,
            consecutiveWinsWithoutMiniGame: 0,
            lastMiniGameType: null,
            discountActive: false,
            dailyFreeChestsRemaining: 3,
            campaignCleared: false,
            bestEndlessStage: 0,
          },
          selectedMapId: 'AUTO',
        })
      );
    });

    await page.goto('/');
    await page.getByTestId('btn-start-match').click();
    await page.getByTestId('btn-stance-CHARGE').click();

    await page.waitForSelector('[data-testid="match-result-overlay"]:not(.hidden)', {
      timeout: 35000,
    });

    const rewardsText = (await page.getByTestId('match-result-rewards').textContent()) ?? '';
    expect(rewardsText).not.toContain('+0');
    expect(rewardsText).not.toContain('강철판');
    expect(rewardsText).not.toContain('교본');

    const cardRect = await page.evaluate(() => {
      const c = document.querySelector('.arena-result-card') as HTMLElement | null;
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, scrollDiff: c.scrollHeight - c.clientHeight };
    });
    expect(cardRect).not.toBeNull();
    expect(cardRect!.top).toBeGreaterThanOrEqual(0);
    expect(cardRect!.bottom).toBeLessThanOrEqual(390);
    expect(cardRect!.scrollDiff).toBeLessThanOrEqual(2);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/844x390_08_defeat_modal.png` });
    await context.close();
  });
});
