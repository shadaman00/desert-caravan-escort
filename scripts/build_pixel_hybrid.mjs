#!/usr/bin/env node
/**
 * Desert Caravan Escort v4.0 — LibreSprite Hybrid Pixel-Art Pipeline
 *
 * Modes:
 *   --mode=draft (default):
 *     Reads read-only raw sprites (`raw_assets/units/` & `public/assets/characters/{harun,nadia,aziz}.png`),
 *     quantizes against `assets/palettes/desert_steampunk_32.gpl` at logical pixel grids
 *     (64x64 wagons, 32x32 heroes/turrets), and writes LibreSprite-ready drafts into `assets/libresprite_src/`.
 *     NEVER modifies `raw_assets/` or `public/assets/` during draft generation.
 *
 *   --mode=build:
 *     Reads hand-polished PNGs placed in `assets/libresprite_final/`, upscales them via integer
 *     Nearest-Neighbor into `public/assets/units/` and `public/assets/vfx/`, and updates
 *     `public/assets/manifest.json` while strictly preserving all 25 core asset entries.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const PALETTE_PATH = path.join(ROOT, 'assets', 'palettes', 'desert_steampunk_32.gpl');
const RAW_UNITS_DIR = path.join(ROOT, 'raw_assets', 'units');
const PUBLIC_CHARS_DIR = path.join(ROOT, 'public', 'assets', 'characters');
const SRC_DRAFT_DIR = path.join(ROOT, 'assets', 'libresprite_src');
const FINAL_HAND_DIR = path.join(ROOT, 'assets', 'libresprite_final');
const PUBLIC_UNITS_DIR = path.join(ROOT, 'public', 'assets', 'units');
const PUBLIC_VFX_DIR = path.join(ROOT, 'public', 'assets', 'vfx');
const MANIFEST_PATH = path.join(ROOT, 'public', 'assets', 'manifest.json');

function parseGplPalette(gplText) {
  const palette = [];
  for (const rawLine of gplText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('GIMP') || line.startsWith('Name:') || line.startsWith('Columns:')) {
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      palette.push([r, g, b]);
    }
  }
  return palette;
}

function nearestPaletteColor(r, g, b, palette) {
  let best = palette[0];
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i];
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

async function quantizeToLogicalGrid(inputPath, outPath, gridSize, palette) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .resize(gridSize, gridSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }
    const [pr, pg, pb] = nearestPaletteColor(data[i], data[i + 1], data[i + 2], palette);
    out[i] = pr;
    out[i + 1] = pg;
    out[i + 2] = pb;
    out[i + 3] = 255;
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function runDraftMode() {
  const paletteText = await fs.readFile(PALETTE_PATH, 'utf8');
  const palette = parseGplPalette(paletteText);
  if (palette.length === 0) {
    throw new Error(`Empty master palette at ${PALETTE_PATH}`);
  }

  let draftedCount = 0;
  try {
    const rawFiles = await fs.readdir(RAW_UNITS_DIR);
    for (const file of rawFiles) {
      if (!file.toLowerCase().endsWith('.png')) continue;
      const isWagon = file.startsWith('sandwalker') || file.startsWith('enemy_carriage');
      const gridSize = isWagon ? 64 : 32;
      await quantizeToLogicalGrid(
        path.join(RAW_UNITS_DIR, file),
        path.join(SRC_DRAFT_DIR, 'units', file),
        gridSize,
        palette
      );
      draftedCount += 1;
    }
  } catch (err) {
    console.warn(`[hybrid:draft] Skipping raw_assets/units scan: ${String(err)}`);
  }

  for (const missingHero of ['harun.png', 'nadia.png', 'aziz.png']) {
    const srcHero = path.join(PUBLIC_CHARS_DIR, missingHero);
    try {
      await fs.access(srcHero);
      await quantizeToLogicalGrid(
        srcHero,
        path.join(SRC_DRAFT_DIR, 'characters', missingHero),
        32,
        palette
      );
      draftedCount += 1;
    } catch {
      // Optional hero portrait absent
    }
  }

  console.log(
    JSON.stringify({
      mode: 'draft',
      paletteColors: palette.length,
      draftedCount,
      outputDir: path.relative(ROOT, SRC_DRAFT_DIR),
    })
  );
}

async function runBuildMode() {
  let exists = false;
  try {
    await fs.access(FINAL_HAND_DIR);
    exists = true;
  } catch {
    exists = false;
  }

  if (!exists) {
    console.log(
      JSON.stringify({
        mode: 'build',
        builtCount: 0,
        note: 'assets/libresprite_final directory not found; keeping existing sprites intact.',
      })
    );
    return;
  }

  const manifestRaw = await fs.readFile(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const avail = new Set(Array.isArray(manifest.available) ? manifest.available : []);
  let builtCount = 0;

  async function processSubdir(subDir, targetDir, publicPrefix) {
    const srcFolder = path.join(FINAL_HAND_DIR, subDir);
    let entries = [];
    try {
      entries = await fs.readdir(srcFolder);
    } catch {
      return;
    }
    await fs.mkdir(targetDir, { recursive: true });
    for (const file of entries) {
      if (!file.toLowerCase().endsWith('.png')) continue;
      const inFile = path.join(srcFolder, file);
      const meta = await sharp(inFile).metadata();
      const w = meta.width ?? 32;
      const h = meta.height ?? 32;
      const isWagon = file.startsWith('sandwalker') || file.startsWith('enemy_carriage');
      const scale = subDir === 'vfx' ? 2 : isWagon ? 2 : file.startsWith('turret_') ? 2 : 3;
      const outFile = path.join(targetDir, file);
      await sharp(inFile)
        .resize(w * scale, h * scale, { kernel: sharp.kernel.nearest })
        .png({ compressionLevel: 9 })
        .toFile(outFile);
      avail.add(`${publicPrefix}/${file}`);
      builtCount += 1;
    }
  }

  await processSubdir('units', PUBLIC_UNITS_DIR, 'assets/units');
  await processSubdir('vfx', PUBLIC_VFX_DIR, 'assets/vfx');

  manifest.available = Array.from(avail);
  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(
    JSON.stringify({
      mode: 'build',
      builtCount,
      manifestEntries: manifest.available.length,
    })
  );
}

const modeArg = process.argv.find((a) => a.startsWith('--mode='));
const mode = modeArg ? modeArg.split('=')[1] : 'draft';

if (mode === 'build') {
  runBuildMode().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  runDraftMode().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
