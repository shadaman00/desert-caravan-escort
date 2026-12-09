import { describe, expect, it } from 'vitest';
import {
  ARENA_MAP_ORDER,
  ARENA_MAP_SPECS,
  STAGE_ARENA_MAP_ORDER,
  getAutoArenaMapIdForStage,
  resolveArenaMapSpec,
} from '@/data/arenaMapData';

describe('Lobby 3-Map Summary Metadata & Stage Map SSOT Resolution', () => {
  it('provides complete metadata (icon, stageRangeLabel, objectiveBadge, terrainTags, tacticalTip, turretHint) for all 3 arena maps', () => {
    expect(ARENA_MAP_ORDER).toEqual(['ARENA_OASIS', 'ARENA_CANYON', 'ARENA_TEMPLE']);

    for (const mapId of ARENA_MAP_ORDER) {
      const spec = ARENA_MAP_SPECS[mapId];
      expect(spec.icon.length).toBeGreaterThan(0);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.stageRangeLabel).toMatch(/Lv\./);
      expect(spec.objectiveBadge.length).toBeGreaterThan(4);
      expect(spec.terrainTags.length).toBeGreaterThanOrEqual(2);
      expect(spec.tacticalTip.length).toBeGreaterThan(6);
      expect(spec.recommendedTurretHint.length).toBeGreaterThan(4);
    }

    expect(ARENA_MAP_SPECS.ARENA_OASIS.stageRangeLabel).toBe('Lv.3 · 6 · 7');
    expect(ARENA_MAP_SPECS.ARENA_CANYON.stageRangeLabel).toBe('Lv.2 · 4 · 8');
    expect(ARENA_MAP_SPECS.ARENA_TEMPLE.stageRangeLabel).toBe('Lv.1 · 5 · 9 · 10');
  });

  it('resolves AUTO mode identically to STAGE_ARENA_MAP_ORDER for Stages 1-10 and honors explicit overrides', () => {
    for (let stage = 1; stage <= 10; stage++) {
      const expectedId = STAGE_ARENA_MAP_ORDER[stage - 1];
      expect(getAutoArenaMapIdForStage(stage)).toBe(expectedId);
      expect(resolveArenaMapSpec('AUTO', stage).id).toBe(expectedId);
    }

    expect(resolveArenaMapSpec('ARENA_OASIS', 1).id).toBe('ARENA_OASIS');
    expect(resolveArenaMapSpec('ARENA_CANYON', 10).id).toBe('ARENA_CANYON');
    expect(resolveArenaMapSpec('ARENA_TEMPLE', 3).id).toBe('ARENA_TEMPLE');
  });
});
