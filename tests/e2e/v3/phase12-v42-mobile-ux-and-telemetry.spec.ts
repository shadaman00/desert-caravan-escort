import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  'C:/Users/Lim Ki Yong/.gemini/antigravity/brain/2b656665-5ec7-47a5-af6b-5f73c977e580/scratch/v52-verify';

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
            gold: number;
            controlMode: 'AUTO' | 'MANUAL';
            controlToggleVisible: boolean;
            ultActive: boolean;
            ultFocusTargetId: string | null;
            loadedAssetsCount: number;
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

test.describe('v5.0 — 3-Zone Command Deck, ActionCostButton, Direct-Touch Wagon Cockpit & Mobile Zero-Scroll', () => {
  for (const vp of VIEWPORTS) {
    test(`TC-V50-${vp.name}: Full UX flow, unified 36px topbar, zero scroll/clipping, ActionCostButton, 3-pin cockpit & battle HUD`, async ({
      browser,
    }) => {
      mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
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

      // 1. Lobby zero-scroll, pairs & core-link removed, 25 core assets intact
      await expect(page.getByTestId('lobby-cargo-selector')).toHaveCount(0);
      await expect(page.locator('.arena-lobby-pairs')).toHaveCount(0);
      await expect(page.getByTestId('lobby-enemy-scout')).not.toContainText('코어 링크');
      const lobbyOverflow = await checkZeroScroll(page, '.arena-lobby-card');
      expect(lobbyOverflow.v).toBeLessThanOrEqual(2);
      expect(lobbyOverflow.h).toBeLessThanOrEqual(2);
      const bootSnap = await readSnapshot(page);
      expect(bootSnap.loadedAssetsCount).toBe(25);
      expect(await checkMinVisibleFontSize(page, '.arena-lobby-card')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_01_lobby.png` });

      // 2. Game Manual Modal: Unified fixed-height 3-tab structure, zero scroll & senior-friendly font floor
      await page.getByTestId('btn-open-manual').click();
      await expect(page.getByTestId('game-manual-modal')).toBeVisible();
      const manualHeights: number[] = [];
      const manualTabs = [
        { id: 'manual-tab-hud', shot: '02a_manual_hud.png' },
        { id: 'manual-tab-tactics', shot: '02b_manual_tactics.png' },
        { id: 'manual-tab-strategy', shot: '02c_manual_strategy.png' },
      ] as const;
      for (const tab of manualTabs) {
        await page.getByTestId(tab.id).click();
        await expect(page.getByTestId('manual-lead-banner')).toBeVisible();
        await expect(page.locator('[data-testid="manual-unified-grid"] > .manual-card')).toHaveCount(3);
        const manualMetrics = await page.evaluate(() => {
          const shell = document.querySelector('.manual-modal-shell') as HTMLElement | null;
          const body = document.querySelector('[data-testid="manual-body"]') as HTMLElement | null;
          return {
            height: shell ? shell.getBoundingClientRect().height : 0,
            shellV: shell ? shell.scrollHeight - shell.clientHeight : 999,
            shellH: shell ? shell.scrollWidth - shell.clientWidth : 999,
            bodyV: body ? body.scrollHeight - body.clientHeight : 999,
            bodyH: body ? body.scrollWidth - body.clientWidth : 999,
          };
        });
        manualHeights.push(manualMetrics.height);
        expect(manualMetrics.shellV, `${tab.id} shell vertical overflow`).toBeLessThanOrEqual(2);
        expect(manualMetrics.shellH, `${tab.id} shell horizontal overflow`).toBeLessThanOrEqual(2);
        expect(manualMetrics.bodyV, `${tab.id} body vertical overflow`).toBeLessThanOrEqual(2);
        expect(manualMetrics.bodyH, `${tab.id} body horizontal overflow`).toBeLessThanOrEqual(2);
        expect(await checkMinVisibleFontSize(page, '.manual-modal-shell')).toBeGreaterThanOrEqual(10.5);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_${tab.shot}` });
      }
      expect(Math.max(...manualHeights) - Math.min(...manualHeights)).toBeLessThanOrEqual(1);
      await page.getByTestId('btn-close-manual').click();

      // 3. Camp Topbar Unified 1-Row (no global camp-resources bar) + Tab 1 Formation (45:55 radar grey vs gold)
      await page.getByTestId('btn-open-camp').click();
      await expect(page.getByTestId('camp-topbar-v5')).toBeVisible();
      await expect(page.getByTestId('camp-resources')).toHaveCount(0);
      const topbarRect = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="camp-topbar-v5"]')?.getBoundingClientRect();
        const body = document.querySelector('[data-testid="camp-body"]')?.getBoundingClientRect();
        return {
          barHeight: bar ? bar.height : 999,
          bodyHeight: body ? body.height : 0,
        };
      });
      expect(topbarRect.barHeight).toBeLessThanOrEqual(40);
      expect(topbarRect.bodyHeight).toBeGreaterThanOrEqual(335);

      await expect(page.getByTestId('camp-squad-radar')).toBeVisible();
      await expect(page.getByTestId('formation-merc-bark')).toBeVisible();
      await page.getByTestId('formation-merc-bark').hover();
      const tab1Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab1Overflow.v).toBeLessThanOrEqual(2);
      expect(tab1Overflow.h).toBeLessThanOrEqual(2);
      expect(await checkMinVisibleFontSize(page, '.camp-modal-shell')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_03_camp_formation.png` });

      // 4. Camp Tab 2 (Squad): 3-Zone (25% rail | 40% stage | 35% actions), textless left rail, ActionCostButton inline balance, conditional Supply Drawer
      await page.getByTestId('camp-tab-squad').click();
      await expect(page.getByTestId('v5-squad-rail')).toBeVisible();
      await expect(page.locator('.v5-squad-rail .v5-rail-tile')).toHaveCount(9);
      const railTextLen = await page.evaluate(() => {
        const tile = document.querySelector('[data-testid="camp-hero-kasim"]');
        return (tile?.textContent ?? '').trim().length;
      });
      expect(railTextLen).toBe(0);

      const zoneGeometryTab2 = await page.evaluate(() => {
        const rail = document.querySelector('[data-testid="v5-squad-rail"]')?.getBoundingClientRect();
        const stage = document.querySelector('[data-testid="camp-hero-detail-panel"]')?.getBoundingClientRect();
        const actions = document.querySelector('[data-testid="v5-squad-actions"]')?.getBoundingClientRect();
        if (!rail || !stage || !actions) return false;
        return rail.right <= stage.left + 2 && stage.right <= actions.left + 2;
      });
      expect(zoneGeometryTab2).toBe(true);

      await expect(page.getByTestId('hero-gauges-kasim')).toBeVisible();
      await expect(page.getByTestId('hero-gear-badges-kasim')).toBeVisible();
      await expect(page.getByTestId('hero-weapon-badge-kasim')).toContainText('무기:');
      await expect(page.getByTestId('hero-trinket-badge-kasim')).toContainText('장신구:');
      await expect(page.getByTestId('acb-cost-btn-level-kasim')).toContainText('보유 300 → 230 (-70)');
      await expect(page.getByTestId('btn-toggle-supply-drawer')).toBeVisible();
      await expect(page.getByTestId('supply-drawer-alert-dot')).toBeVisible();
      await expect(page.getByTestId('v5-chest-shop-card')).toBeVisible();
      await expect(page.getByTestId('acb-cost-btn-purchase-chest')).toContainText('보유 300 → 150 (-150)');

      const tab2Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab2Overflow.v).toBeLessThanOrEqual(2);
      expect(tab2Overflow.h).toBeLessThanOrEqual(2);
      expect(await checkMinVisibleFontSize(page, '.camp-modal-shell')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_04_camp_squad.png` });

      // Test Chest Shop Purchase & Immediate Open Reveal (Common 150G) + Rare Shop Tab preview
      await page.getByTestId('btn-shop-tier-rare').click();
      await expect(page.getByTestId('acb-cost-btn-purchase-chest')).toContainText('부족 80');
      await page.getByTestId('btn-shop-tier-common').click();
      await page.getByTestId('btn-purchase-chest').click();
      await expect(page.getByTestId('camp-chest-reveal')).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_04c_chest_reveal.png` });
      await page.getByTestId('btn-close-chest-reveal').click();

      // Open Supply Drawer, verify scoped popover & zero overflow, open starter chest
      await page.getByTestId('btn-toggle-supply-drawer').click();
      await expect(page.getByTestId('camp-supply-drawer')).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_04b_supply_drawer.png` });

      await page.getByTestId('btn-open-supply-chest').click();
      await expect(page.getByTestId('camp-chest-reveal')).toBeVisible();
      await page.getByTestId('btn-close-chest-reveal').click();

      // 5. Camp Tab 3 (Wagon): 62:38 Direct-Touch 3-Pin Cockpit + Focused Panel + 3-Icon Turret Switcher
      await page.getByTestId('camp-tab-wagon').click();
      await expect(page.getByTestId('camp-wagon-preview')).toBeVisible();
      await expect(page.getByTestId('wagon-pin-turret')).toBeVisible();
      await expect(page.getByTestId('wagon-pin-armor')).toBeVisible();
      await expect(page.getByTestId('wagon-pin-engine')).toBeVisible();
      await expect(page.getByTestId('camp-wagon-stat-gauges')).toBeVisible();

      const tab3LayoutOk = await page.evaluate(() => {
        const cockpit = document.querySelector('[data-testid="camp-wagon-preview"]')?.getBoundingClientRect();
        const panel = document.querySelector('[data-testid="v5-wagon-panel"]')?.getBoundingClientRect();
        const body = document.querySelector('[data-testid="camp-body"]')?.getBoundingClientRect();
        if (!cockpit || !panel || !body) return false;
        return cockpit.right <= panel.left + 2 && panel.right <= body.right + 2 && panel.bottom <= body.bottom + 2;
      });
      expect(tab3LayoutOk).toBe(true);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_05_camp_wagon_armor.png` });

      // Tap Turret Pin -> verifies 3-icon switcher & instant cockpit turret swap + ActionCostButton
      await page.getByTestId('wagon-pin-turret').click();
      await expect(page.getByTestId('v5-turret-switcher')).toBeVisible();
      await page.getByTestId('btn-equip-turret-MORTAR').click();
      await expect(page.getByTestId('camp-wagon-preview')).toHaveAttribute('data-equipped-turret', 'MORTAR');
      const tab3Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab3Overflow.v).toBeLessThanOrEqual(2);
      expect(tab3Overflow.h).toBeLessThanOrEqual(2);
      expect(await checkMinVisibleFontSize(page, '.camp-modal-shell')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_05b_camp_wagon_turret.png` });

      // 6. Battle: 4:4 Symmetric HUD, Q/E/R hidden, inactive joystick hidden, touch manual toggle & Ult 3-layer VFX
      await page.getByTestId('btn-camp-depart').click();
      await page.waitForTimeout(250);
      await expect(page.getByTestId('hud-player-leader-badge')).toBeVisible();
      await expect(page.getByTestId('hud-enemy-core-badge')).toBeVisible();
      await expect(page.locator('[data-testid="ally-status-bar"] .arena-ally-card')).toHaveCount(4);
      await expect(page.locator('[data-testid="enemy-status-bar"] .arena-ally-card')).toHaveCount(4);

      const actionKeyVisible = await page.evaluate(() => {
        const k = document.querySelector('.arena-action-key') as HTMLElement | null;
        return k ? window.getComputedStyle(k).display !== 'none' : false;
      });
      expect(actionKeyVisible).toBe(false);

      // 1-Step Instant Manual Steering: HUD stance click stays AUTO; empty canvas tap immediately activates MANUAL + 수동 중 + joystick
      await page.getByTestId('btn-stance-ESCORT').click();
      expect((await readSnapshot(page)).controlMode).toBe('AUTO');

      await page.mouse.click(vp.width * 0.5, vp.height * 0.5);
      await page.waitForTimeout(80);
      const toggleBtn = page.getByTestId('btn-control-mode-toggle');
      await expect(toggleBtn).toContainText('수동 중');
      await expect(toggleBtn).toHaveClass(/is-manual/);
      expect((await readSnapshot(page)).controlMode).toBe('MANUAL');
      await expect(page.getByTestId('virtual-joystick-base')).toBeVisible();

      await page.getByTestId('btn-captain-ult').click();
      await page.waitForTimeout(160);
      const ultSnap = await readSnapshot(page);
      expect(ultSnap.ultActive).toBe(true);
      expect(ultSnap.ultFocusTargetId).toBeTruthy();
      expect(await checkMinVisibleFontSize(page, '[data-testid="layer-1-hud"]')).toBeGreaterThanOrEqual(10.5);
      expect(await checkMinVisibleFontSize(page, '[data-testid="layer-3-controls"]')).toBeGreaterThanOrEqual(10.5);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_06_battle_ult.png` });

      const brokenImgs = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('img'))
          .filter((img) => {
            const style = window.getComputedStyle(img);
            return style.display !== 'none' && style.visibility !== 'hidden' && !img.complete;
          })
          .map((img) => img.src);
      });
      expect(brokenImgs).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      await context.close();
    });
  }

  test('TC-V51-supply-alert-hidden-when-zero: 보급함 (0) stays clean without alert dot while Chest Shop remains accessible', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const seeded = {
        schemaVersion: '3.0.0',
        currencies: {
          gold: 9947,
          gears: 93,
          emblems: 0,
          steelPlates: 16,
          trainingTomes: 17,
          unopenedChests: { common: 0, rare: 0, legend: 0 },
        },
        matchStats: {
          currentStage: 4,
          highestUnlockedStage: 4,
          winsCount: 3,
          lossesCount: 0,
          totalMatches: 3,
          winStreak: 1,
          consecutiveWinsWithoutMiniGame: 1,
          lastMiniGameType: null,
          discountActive: false,
          dailyFreeChestsRemaining: 0,
          campaignCleared: false,
          bestEndlessStage: 0,
        },
      };
      window.localStorage.setItem('sandwalker_arena_save_v3', JSON.stringify(seeded));
    });

    await page.goto('/');
    await page.getByTestId('btn-open-camp').click();
    await page.getByTestId('camp-tab-squad').click();
    await expect(page.getByTestId('btn-toggle-supply-drawer')).toContainText('보급함 (0)');
    await expect(page.getByTestId('supply-drawer-alert-dot')).toHaveCount(0);
    await expect(page.getByTestId('v5-chest-shop-card')).toBeVisible();
    await expect(page.getByTestId('acb-cost-btn-level-kasim')).toContainText('보유 9,947 →');
    await expect(page.getByTestId('acb-cost-btn-purchase-chest')).toContainText('보유 9,947 → 9,797 (-150)');
    await context.close();
  });

  test('TC-V50-defeat-modal: Defeat modal fits 844x390 unclipped, no duplicate button, no internal text, no +0 rewards', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await context.newPage();

    await page.addInitScript(() => {
      const seeded = {
        schemaVersion: '3.0.0',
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
      };
      window.localStorage.setItem('sandwalker_arena_save_v3', JSON.stringify(seeded));
    });

    await page.goto('/');
    await page.getByTestId('btn-start-match').click();
    await page.getByTestId('btn-stance-CHARGE').click();

    await page.waitForSelector('[data-testid="match-result-overlay"]:not(.hidden)', {
      timeout: 35000,
    });

    await expect(page.getByTestId('btn-defeat-diagnosis-action')).toHaveCount(0);
    await expect(page.getByTestId('match-result-bonus-note')).toBeHidden();
    const rewardsText = (await page.getByTestId('match-result-rewards').textContent()) ?? '';
    expect(rewardsText).not.toContain('+0');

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
    await page.screenshot({ path: `${SCREENSHOT_DIR}/844x390_07_defeat_modal.png` });
    await context.close();
  });
});
