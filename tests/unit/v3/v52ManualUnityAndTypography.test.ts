import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInitialArenaSaveStateV3 } from '@/data/saveStore';
import {
  buildManualTabScreenSpec,
  renderManualScreenHtml,
  type ManualTabId,
} from '@/ui/GameManualModal';

const WORKSPACE_ROOT = resolve(__dirname, '../../..');

describe('v5.2 Unified 3-Screen Game Manual & Senior-Friendly Typography Tokens', () => {
  const tabs: readonly ManualTabId[] = ['HUD', 'TACTICS', 'STRATEGY'];

  it('renders identical 2-tier layout (1 lead banner + 3 equal cards) across all 3 manual tabs', () => {
    const save = createInitialArenaSaveStateV3();
    for (const tab of tabs) {
      const spec = buildManualTabScreenSpec(tab, save);
      expect(spec.leadBannerHtml.trim().length).toBeGreaterThan(0);
      expect(spec.cards.length).toBe(3);

      const html = renderManualScreenHtml(spec);
      expect(html).toContain('class="manual-lead-banner"');
      expect(html).toContain('class="manual-unified-grid"');
      const cardMatches = html.match(/class="manual-card"/g) ?? [];
      expect(cardMatches.length).toBe(3);
    }
  });

  it('reflects v5.1 instant manual steering copy on HUD tab without legacy 수동 전환 text', () => {
    const html = renderManualScreenHtml(buildManualTabScreenSpec('HUD', null));
    expect(html).toContain('수동 중');
    expect(html).not.toContain('수동 전환');
  });

  it('preserves camp-synergy-codex wrapper & live star-scaled codex-tier badges on STRATEGY tab', () => {
    const save = createInitialArenaSaveStateV3();
    save.starTiers.kasim = 3;
    save.starTiers.tarek = 3;
    const html = renderManualScreenHtml(buildManualTabScreenSpec('STRATEGY', save));
    expect(html).toContain('data-testid="camp-synergy-codex"');

    const linkIds = [
      'IRON_ESCORT',
      'GUARDIAN_BLESSING',
      'SOLAR_RESONANCE',
      'HEAT_MARK',
      'TARGET_BARRAGE',
    ];
    for (const id of linkIds) {
      expect(html).toContain(`data-testid="codex-tier-${id}"`);
    }
    expect(html).toContain('data-testid="codex-tier-IRON_ESCORT">Tier 3');
  });

  it('defines semantic --fs-* tokens in :root and eliminates all 7.5px~9.5px micro fonts in CSS', () => {
    const css = readFileSync(resolve(WORKSPACE_ROOT, 'src/index.css'), 'utf-8');
    const requiredTokens = [
      '--fs-badge:',
      '--fs-caption:',
      '--fs-body:',
      '--fs-btn:',
      '--fs-card-title:',
      '--fs-modal-title:',
      '--fs-hero-title:',
    ];
    for (const tok of requiredTokens) {
      expect(css, `Missing token ${tok}`).toContain(tok);
    }

    const forbiddenMicroFonts = [
      /font-size:\s*7(\.\d+)?px/g,
      /font-size:\s*8(\.\d+)?px/g,
      /font-size:\s*9(\.\d+)?px/g,
    ];
    for (const pattern of forbiddenMicroFonts) {
      const hits = css.match(pattern) ?? [];
      expect(hits, `Unexpected micro font matching ${pattern}`).toEqual([]);
    }
  });
});
