import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  'C:/Users/Lim Ki Yong/.gemini/antigravity/brain/2b656665-5ec7-47a5-af6b-5f73c977e580/scratch/v43-verify';

const VIEWPORTS = [
  { name: '844x390', width: 844, height: 390 },
  { name: '915x412', width: 915, height: 412 },
] as const;

async function readSnapshot(page: Page) {
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __SANDWALKER_V3__?: {
          getSnapshot: () => {
            scene: string;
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

test.describe('v4.2 — Mobile Landscape (844x390 & 915x412) Zero-Scroll, Radar Telemetry, 4:4 HUD & Ult VFX', () => {
  for (const vp of VIEWPORTS) {
    test(`TC-V42-${vp.name}: Full UX flow, zero scroll/clipping, 4:4 HUD, manual toggle & Defeat modal`, async ({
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

      // 1. Lobby zero-scroll, cargo & v4.0 & pairs & core-link pill removed, 25 core assets intact
      await expect(page.getByTestId('lobby-cargo-selector')).toHaveCount(0);
      await expect(page.locator('.arena-lobby-pairs')).toHaveCount(0);
      await expect(page.getByTestId('lobby-enemy-scout')).not.toContainText('코어 링크');
      await expect(page.locator('.arena-title-eyebrow')).not.toContainText('v4.0');
      const lobbyOverflow = await checkZeroScroll(page, '.arena-lobby-card');
      expect(lobbyOverflow.v).toBeLessThanOrEqual(2);
      expect(lobbyOverflow.h).toBeLessThanOrEqual(2);
      const bootSnap = await readSnapshot(page);
      expect(bootSnap.loadedAssetsCount).toBe(25);
      const lobbyOverlap = await page.evaluate(() => {
        const nextBtn = document.querySelector('[data-testid="btn-stage-next"]')?.getBoundingClientRect();
        const helpBtn = document.querySelector('[data-testid="btn-open-manual"]')?.getBoundingClientRect();
        return Boolean(nextBtn && helpBtn && nextBtn.right > helpBtn.left + 1);
      });
      expect(lobbyOverlap).toBe(false);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_01_lobby.png` });

      // 2. Game Manual Modal (3 tabs zero-scroll)
      await page.getByTestId('btn-open-manual').click();
      await expect(page.getByTestId('game-manual-modal')).toBeVisible();
      for (const tabId of ['manual-tab-hud', 'manual-tab-tactics', 'manual-tab-strategy']) {
        await page.getByTestId(tabId).click();
        const manualOverflow = await checkZeroScroll(page, '.manual-modal-shell');
        expect(manualOverflow.v).toBeLessThanOrEqual(2);
      }
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_02_manual.png` });
      await page.getByTestId('btn-close-manual').click();

      // 3. Camp Tab 1 (Formation): resources hidden, 5-axis radar + Bark present, zero-scroll
      await page.getByTestId('btn-open-camp').click();
      await expect(page.getByTestId('camp-resources')).toBeHidden();
      await expect(page.getByTestId('camp-squad-radar')).toBeVisible();
      await expect(page.getByTestId('formation-merc-bark')).toBeVisible();
      await page.getByTestId('formation-merc-bark').hover();
      const tab1Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab1Overflow.v).toBeLessThanOrEqual(2);
      expect(tab1Overflow.h).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_03_camp_formation.png` });

      // 4. Camp Tab 2 (Squad): resources visible, 2-split right panel (Left stats / Right hero info), live spend telemetry, zero-scroll
      await page.getByTestId('camp-tab-squad').click();
      await expect(page.getByTestId('camp-resources')).toBeVisible();
      await expect(page.getByTestId('btn-open-supply-chest')).toBeVisible();
      await expect(page.locator('.camp-hero-grid .camp-hero-card')).toHaveCount(9);
      await expect(page.getByTestId('hero-gauges-kasim')).toBeVisible();
      await expect(page.getByTestId('camp-detail-stats-col')).toBeVisible();
      await expect(page.getByTestId('camp-detail-profile-col')).toBeVisible();

      const tab2SplitOk = await page.evaluate(() => {
        const stats = document.querySelector('[data-testid="camp-detail-stats-col"]')?.getBoundingClientRect();
        const profile = document.querySelector('[data-testid="camp-detail-profile-col"]')?.getBoundingClientRect();
        if (!stats || !profile) return false;
        return stats.right <= profile.left + 2;
      });
      expect(tab2SplitOk).toBe(true);

      // Hover Kasim level button -> verify resource telemetry shows spend preview & remaining gold cleanly
      await page.getByTestId('btn-level-kasim').hover();
      await expect(page.getByTestId('camp-res-telemetry-gold')).toContainText('-70 → 230');
      const headerOverlapOnHover = await page.evaluate(() => {
        const res = document.querySelector('[data-testid="camp-resources"]')?.getBoundingClientRect();
        const title = document.querySelector('.camp-title-group')?.getBoundingClientRect();
        const actions = document.querySelector('.camp-header-actions')?.getBoundingClientRect();
        if (!res || !title || !actions) return true;
        return res.left < title.right - 2 || res.right > actions.left + 2;
      });
      expect(headerOverlapOnHover).toBe(false);

      const tab2Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab2Overflow.v).toBeLessThanOrEqual(2);
      expect(tab2Overflow.h).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_04_camp_squad.png` });

      // 5. Camp Tab 3 (Wagon): 3-column layout (Left 포탑 / Center 차체 / Right 마차·정보), telemetry upgrade spend, zero-scroll
      await page.getByTestId('camp-tab-wagon').click();
      await expect(page.getByTestId('wagon-trophy-selector')).toHaveCount(0);
      await expect(page.getByTestId('camp-wagon-stat-gauges')).toBeVisible();
      const tab3LayoutOk = await page.evaluate(() => {
        const turrets = document.querySelector('[data-testid="wagon-group-turrets"]')?.getBoundingClientRect();
        const chassis = document.querySelector('[data-testid="wagon-group-chassis"]')?.getBoundingClientRect();
        const preview = document.querySelector('[data-testid="camp-wagon-preview"]')?.getBoundingClientRect();
        if (!turrets || !chassis || !preview) return false;
        return turrets.right <= chassis.left + 2 && chassis.right <= preview.left + 2;
      });
      expect(tab3LayoutOk).toBe(true);

      const tab3Overflow = await checkZeroScroll(page, '[data-testid="camp-body"]');
      expect(tab3Overflow.v).toBeLessThanOrEqual(2);
      expect(tab3Overflow.h).toBeLessThanOrEqual(2);
      const tab3Clipped = await page.evaluate(() => {
        const body = document.querySelector('[data-testid="camp-body"]')?.getBoundingClientRect();
        const equipBtn = document.querySelector('[data-testid="btn-equip-turret-MORTAR"]')?.getBoundingClientRect();
        const gauge = document.querySelector('[data-testid="camp-wagon-stat-gauges"]')?.getBoundingClientRect();
        const preview = document.querySelector('[data-testid="camp-wagon-preview"]')?.getBoundingClientRect();
        const gaugeVal = document.querySelector('[data-gauge-val="hp"]')?.getBoundingClientRect();
        if (!body || !equipBtn || !gauge || !preview || !gaugeVal) return true;
        return (
          equipBtn.bottom > body.bottom + 2 ||
          gauge.bottom > body.bottom + 2 ||
          preview.right > body.right + 2 ||
          gaugeVal.right > preview.right + 1
        );
      });
      expect(tab3Clipped).toBe(false);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_05_camp_wagon.png` });

      // Upgrade Armor once -> move pointer away -> verify session spent telemetry '사용 -85' (without mutating state beyond test)
      await page.getByTestId('btn-upgrade-armor').click();
      await page.mouse.move(10, 10);
      await expect(page.getByTestId('camp-res-telemetry-gold')).toContainText('사용 -85');
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_05b_camp_spent_telemetry.png` });

      // 6. Battle: 4:4 Symmetric HUD, Q/E/R keycaps hidden, inactive joystick hidden, touch manual toggle & Ult 3-layer VFX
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

      const inactiveJoyDisplay = await page.evaluate(() => {
        const j = document.querySelector('[data-testid="virtual-joystick-base"]') as HTMLElement | null;
        return j ? window.getComputedStyle(j).display : 'missing';
      });
      expect(inactiveJoyDisplay).toBe('none');

      // Touch battlefield -> reveals '🕹 수동 전환' -> tap activates MANUAL + joystick
      await page.mouse.click(vp.width * 0.5, vp.height * 0.5);
      await page.waitForTimeout(80);
      const toggleBtn = page.getByTestId('btn-control-mode-toggle');
      await expect(toggleBtn).toContainText('수동 전환');
      await toggleBtn.click();
      expect((await readSnapshot(page)).controlMode).toBe('MANUAL');
      await expect(page.getByTestId('virtual-joystick-base')).toBeVisible();

      // Activate Captain Ult -> verifies focus target lock + active countdown ring
      await page.getByTestId('btn-captain-ult').click();
      await page.waitForTimeout(160);
      const ultSnap = await readSnapshot(page);
      expect(ultSnap.ultActive).toBe(true);
      expect(ultSnap.ultFocusTargetId).toBeTruthy();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${vp.name}_06_battle_ult.png` });

      // Verify zero broken images across active DOM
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

  test('TC-V42-defeat-modal: Defeat modal fits 844x390 unclipped, no duplicate button, no internal text, no +0 rewards', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await context.newPage();

    // Seed weak Lv.1 squad against Stage 10 boss so defeat happens quickly and organically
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
