import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AssetLoader,
  DIRECTIONAL_UNIT_IDS,
  FACING_DIRS,
  type DirectionalUnitId,
} from '@/core/AssetLoader';
import { ASSET_MANIFEST } from '@/data/masterData';
import {
  computeUnitAnimFps,
  computeWagonAnimFps,
  snapAngle16Dir,
} from '@/render/ArenaRenderer';

const ROOT_DIR = process.cwd();
const UNITS_DIR = path.resolve(ROOT_DIR, 'public', 'assets', 'units');
const MANIFEST_PATH = path.resolve(ROOT_DIR, 'public', 'assets', 'manifest.json');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  expect(buf.length).toBeGreaterThanOrEqual(24);
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf[0]).toBe(0x89);
  expect(buf[1]).toBe(0x50);
  expect(buf[2]).toBe(0x4e);
  expect(buf[3]).toBe(0x47);
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Pixel Art Asset Pipeline & 4-Frame Strip Animation Verification', () => {
  it('supports all 11 directional units (including harun, nadia, aziz) while preserving 25-base-asset summary contract', async () => {
    expect(DIRECTIONAL_UNIT_IDS).toHaveLength(11);
    expect(FACING_DIRS).toEqual(['se', 'sw', 'ne', 'nw']);

    const expectedUnits: readonly DirectionalUnitId[] = [
      'sandwalker',
      'enemy_carriage',
      'kasim',
      'tarek',
      'sera',
      'zara',
      'lili',
      'harun',
      'nadia',
      'aziz',
      'sand_raider',
    ];
    for (const unitId of expectedUnits) {
      expect(DIRECTIONAL_UNIT_IDS).toContain(unitId);
    }

    expect(ASSET_MANIFEST).toHaveLength(25);

    const loader = new AssetLoader();
    const initialSummary = loader.getSummary();
    expect(initialSummary.total).toBe(25);
    expect(initialSummary.loaded).toBe(0);

    const initialExt = loader.getExtendedSummary();
    expect(initialExt.directionalUnitsTotal).toBe(44);
    expect(initialExt.directionalStripsTotal).toBe(44);

    const headlessSummary = await loader.preloadAll({ probeAssets: false });
    expect(headlessSummary).toEqual({ total: 25, loaded: 0, missing: 25 });
    expect(loader.getDirectionalStrip('harun', 'se')).toBeNull();
    expect(loader.hasDirectionalStrip('harun', 'se')).toBe(false);
  });

  it('computes speed-proportional animation FPS (idle 2 FPS, walk 6-12 FPS, wagon 6-14 FPS, dash 14 FPS) and 16-dir turret snap boundaries', () => {
    // Wagon FPS
    expect(computeWagonAnimFps(0, false)).toBe(2.0);
    expect(computeWagonAnimFps(8, false)).toBe(2.0);
    expect(computeWagonAnimFps(8.1, false)).toBe(6.0);
    expect(computeWagonAnimFps(115, false)).toBeCloseTo(8.0, 5);
    expect(computeWagonAnimFps(260, false)).toBe(14.0);
    expect(computeWagonAnimFps(0, true)).toBe(14.0);
    expect(computeWagonAnimFps(100, true)).toBe(14.0);

    // Support unit walk FPS
    expect(computeUnitAnimFps(0)).toBe(2.0);
    expect(computeUnitAnimFps(8)).toBe(2.0);
    expect(computeUnitAnimFps(8.01)).toBeGreaterThanOrEqual(6.0);
    expect(computeUnitAnimFps(78)).toBeCloseTo(9.0, 5);
    expect(computeUnitAnimFps(148)).toBe(12.0);
    expect(computeUnitAnimFps(300)).toBe(12.0);

    // 16-direction turret angle snap (step = PI / 8)
    const step = Math.PI / 8;
    expect(snapAngle16Dir(0)).toBe(0);
    expect(snapAngle16Dir(step * 0.49)).toBe(0);
    expect(snapAngle16Dir(step * 0.51)).toBeCloseTo(step, 6);
    expect(snapAngle16Dir(-step * 0.51)).toBeCloseTo(-step, 6);
    expect(snapAngle16Dir(Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
    expect(snapAngle16Dir(Math.PI)).toBeCloseTo(Math.PI, 6);

    const sampleAngles = [-3.05, -2.1, -0.8, 0.19, 0.95, 1.85, 2.75];
    for (const ang of sampleAngles) {
      const snapped = snapAngle16Dir(ang);
      const ratio = snapped / step;
      expect(Math.abs(ratio - Math.round(ratio))).toBeLessThan(1e-9);
    }
  });

  it('verifies all 44 _strip4.png files exist on disk with valid dimensions and are registered in manifest.json', () => {
    const manifestRaw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const manifest = JSON.parse(manifestRaw) as { available: string[] };
    const availableSet = new Set(manifest.available);

    for (const entry of ASSET_MANIFEST) {
      expect(availableSet.has(entry.path)).toBe(true);
    }

    let stripCount = 0;
    for (const unitId of DIRECTIONAL_UNIT_IDS) {
      const isWagon = unitId === 'sandwalker' || unitId === 'enemy_carriage';
      const expectedW = isWagon ? 512 : 384;
      const expectedH = isWagon ? 128 : 96;

      for (const dir of FACING_DIRS) {
        const fileName = `${unitId}_${dir}_strip4.png`;
        const filePath = path.join(UNITS_DIR, fileName);
        expect(fs.existsSync(filePath)).toBe(true);

        const dims = readPngDimensions(filePath);
        expect(dims).toEqual({ width: expectedW, height: expectedH });

        const manifestRelPath = `assets/units/${fileName}`;
        expect(availableSet.has(manifestRelPath)).toBe(true);
        stripCount += 1;
      }
    }

    expect(stripCount).toBe(44);
  });
});
