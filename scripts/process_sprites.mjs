import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const RAW_UNITS_DIR = path.join(PROJECT_ROOT, 'raw_assets', 'units');
const OUT_UNITS_DIR = path.join(PROJECT_ROOT, 'public', 'assets', 'units');
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'public', 'assets', 'manifest.json');

/**
 * Forced 4-quadrant mapping per sheet filename.
 * Quadrants: TL (0,0), TR (halfW,0), BL (0,halfH), BR (halfW,halfH).
 */
const SHEET_DIRECTION_RULES = {
  'sandwalker_sheet.png': {
    unitId: 'sandwalker',
    targetSize: 128,
    quadrants: { TL: 'sw', TR: 'se', BL: 'nw', BR: 'ne' },
    flopFrom: null,
  },
  'enemy_carriage_sheet.png': {
    unitId: 'enemy_carriage',
    targetSize: 128,
    quadrants: { TL: 'sw', TR: 'se', BL: 'ne', BR: null },
    flopFrom: { sourceQuad: 'BL', targetDir: 'nw' },
  },
  'kasim_sheet.png': {
    unitId: 'kasim',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'nw', BR: 'ne' },
    flopFrom: null,
  },
  'sera_sheet.png': {
    unitId: 'sera',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'nw', BR: 'ne' },
    flopFrom: null,
  },
  'tarek_sheet.png': {
    unitId: 'tarek',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'ne', BR: 'nw' },
    flopFrom: null,
  },
  'zara_sheet.png': {
    unitId: 'zara',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'ne', BR: 'nw' },
    flopFrom: null,
  },
  'lili_sheet.png': {
    unitId: 'lili',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'nw', BR: null },
    flopFrom: { sourceQuad: 'BL', targetDir: 'ne' },
  },
  'sand_raider_sheet.png': {
    unitId: 'sand_raider',
    targetSize: 96,
    quadrants: { TL: 'se', TR: 'sw', BL: 'ne', BR: null },
    flopFrom: { sourceQuad: 'BL', targetDir: 'nw' },
  },
};

function resolveDefaultSize(filename) {
  const lower = filename.toLowerCase();
  if (lower.includes('carriage') || lower.includes('sandwalker')) return 128;
  if (lower.startsWith('turret_')) return 64;
  return 96;
}

/**
 * Removes solid neutral gray/white background & corner watermark specks using
 * edge-connected flood-fill plus 1px halo defringing, preserving dark cel outlines
 * and colored highlights.
 */
function stripBackgroundRgba(buf, width, height) {
  const total = width * height;
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);

  // Sample top-left 4x4 corner to obtain reference background gray/white
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sampleCount = 0;
  for (let y = 0; y < Math.min(4, height); y++) {
    for (let x = 0; x < Math.min(4, width); x++) {
      const idx = (y * width + x) * 4;
      sumR += buf[idx];
      sumG += buf[idx + 1];
      sumB += buf[idx + 2];
      sampleCount += 1;
    }
  }
  const refR = sumR / sampleCount;
  const refG = sumG / sampleCount;
  const refB = sumB / sampleCount;

  const isBgPixel = (pixelIndex) => {
    const o = pixelIndex * 4;
    const a = buf[o + 3];
    if (a <= 10) return true;
    const r = buf[o];
    const g = buf[o + 1];
    const b = buf[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;
    const dist = Math.hypot(r - refR, g - refG, b - refB);

    // Flat gray backdrop match OR bright neutral backdrop/watermark match
    if (dist <= 34 && chroma <= 26) return true;
    if (chroma <= 20 && minC >= 176) return true;
    return false;
  };

  // Flood-fill BFS from all 4 edges
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueue = (pIdx) => {
    if (visited[pIdx]) return;
    visited[pIdx] = 1;
    if (isBgPixel(pIdx)) {
      isBg[pIdx] = 1;
      queue[tail++] = pIdx;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(y * width);
    enqueue(y * width + (width - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % width;
    const cy = (cur - cx) / width;

    if (cx > 0) enqueue(cur - 1);
    if (cx < width - 1) enqueue(cur + 1);
    if (cy > 0) enqueue(cur - width);
    if (cy < height - 1) enqueue(cur + width);
  }

  // Sweep isolated bright-neutral watermark pixels in bottom-right corner zone
  const cornerStartX = Math.floor(width * 0.72);
  const cornerStartY = Math.floor(height * 0.72);
  for (let y = cornerStartY; y < height; y++) {
    for (let x = cornerStartX; x < width; x++) {
      const pIdx = y * width + x;
      if (isBg[pIdx]) continue;
      const o = pIdx * 4;
      const r = buf[o];
      const g = buf[o + 1];
      const b = buf[o + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const minC = Math.min(r, g, b);
      const dist = Math.hypot(r - refR, g - refG, b - refB);
      if (chroma <= 18 && minC >= 195 && dist <= 68) {
        isBg[pIdx] = 1;
      }
    }
  }

  // Clear enclosed flat backdrop pockets (e.g., behind bowstrings, staffs, rope loops)
  // whose connected component tightly matches the exact corner backdrop color (dist <= 9, chroma <= 7).
  const holeVisited = new Uint8Array(total);
  const compPixels = [];
  for (let start = 0; start < total; start++) {
    if (isBg[start] || holeVisited[start]) continue;
    const so = start * 4;
    const sr = buf[so];
    const sg = buf[so + 1];
    const sb = buf[so + 2];
    const sChroma = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
    const sDist = Math.hypot(sr - refR, sg - refG, sb - refB);
    if (sDist > 9 || sChroma > 7) continue;

    compPixels.length = 0;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = start;
    holeVisited[start] = 1;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      compPixels.push(cur);
      const cx = cur % width;
      const cy = (cur - cx) / width;
      const neighbors = [];
      if (cx > 0) neighbors.push(cur - 1);
      if (cx < width - 1) neighbors.push(cur + 1);
      if (cy > 0) neighbors.push(cur - width);
      if (cy < height - 1) neighbors.push(cur + width);
      for (const n of neighbors) {
        if (isBg[n] || holeVisited[n]) continue;
        const no = n * 4;
        const nr = buf[no];
        const ng = buf[no + 1];
        const nb = buf[no + 2];
        const nChroma = Math.max(nr, ng, nb) - Math.min(nr, ng, nb);
        const nDist = Math.hypot(nr - refR, ng - refG, nb - refB);
        if (nDist <= 11 && nChroma <= 9) {
          holeVisited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    if (compPixels.length >= 18) {
      for (let k = 0; k < compPixels.length; k++) {
        isBg[compPixels[k]] = 1;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (isBg[i]) {
      buf[i * 4 + 3] = 0;
    }
  }

  // Gentle 1px border defringe: remove pale neutral anti-alias halo next to transparent edge
  const defringeAlpha = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    defringeAlpha[i] = buf[i * 4 + 3];
  }

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (isBg[i]) continue;
      const touchesTransparent =
        isBg[i - 1] || isBg[i + 1] || isBg[i - width] || isBg[i + width];
      if (!touchesTransparent) continue;

      const o = i * 4;
      const r = buf[o];
      const g = buf[o + 1];
      const b = buf[o + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      if (chroma <= 24 && luma >= 172) {
        defringeAlpha[i] = 0;
      } else if (chroma <= 24 && luma >= 142) {
        const keep = Math.max(0, Math.min(1, (172 - luma) / 30));
        defringeAlpha[i] = Math.round(buf[o + 3] * keep);
      }
    }
  }

  for (let i = 0; i < total; i++) {
    buf[i * 4 + 3] = defringeAlpha[i];
  }
}

function findOpaqueBounds(buf, width, height, alphaThreshold = 14) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Strips background from raw region buffer, optionally flips horizontally, trims to content,
 * resizes proportionally inside (targetSize - 4)x(targetSize - 4), and pads onto targetSize^2
 * anchored either to bottom-center pivot (0.5, 1.0) or centered (0.5, 0.5) for rotating turrets.
 */
async function renderRegionToUnitPng({
  rawBuf,
  width,
  height,
  targetSize,
  outPath,
  flop = false,
  verticalAlign = 'bottom',
}) {
  const workBuf = Buffer.from(rawBuf);
  stripBackgroundRgba(workBuf, width, height);

  let workingSharp = sharp(workBuf, {
    raw: { width, height, channels: 4 },
  });

  if (flop) {
    workingSharp = workingSharp.flop();
  }

  const { data: flippedData, info: flippedInfo } = await workingSharp
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bounds = findOpaqueBounds(flippedData, flippedInfo.width, flippedInfo.height, 14);
  if (!bounds) {
    throw new Error(`No opaque pixels left after background removal for ${path.basename(outPath)}`);
  }

  const maxInner = Math.max(16, targetSize - 4);
  const { data: resizedBuf, info: resizedInfo } = await sharp(flippedData, {
    raw: { width: flippedInfo.width, height: flippedInfo.height, channels: 4 },
  })
    .extract(bounds)
    .resize({
      width: maxInner,
      height: maxInner,
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer({ resolveWithObject: true });

  const left = Math.round((targetSize - resizedInfo.width) / 2);
  const top =
    verticalAlign === 'center'
      ? Math.round((targetSize - resizedInfo.height) / 2)
      : Math.max(0, targetSize - 2 - resizedInfo.height);

  await sharp({
    create: {
      width: targetSize,
      height: targetSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resizedBuf, left, top }])
    .png({ compressionLevel: 9, palette: false })
    .toFile(outPath);

  const stat = fs.statSync(outPath);
  return {
    file: path.relative(path.join(PROJECT_ROOT, 'public'), outPath).replace(/\\/g, '/'),
    width: targetSize,
    height: targetSize,
    bytes: stat.size,
    kb: Number((stat.size / 1024).toFixed(2)),
  };
}

async function processSheet(filename) {
  const srcPath = path.join(RAW_UNITS_DIR, filename);
  const meta = await sharp(srcPath).metadata();
  if (!meta.width || !meta.height) {
    throw new Error(`Invalid image metadata for ${filename}`);
  }

  const rule = SHEET_DIRECTION_RULES[filename] ?? {
    unitId: filename.replace(/_sheet\.png$/i, ''),
    targetSize: resolveDefaultSize(filename),
    quadrants: { TL: 'sw', TR: 'se', BL: 'nw', BR: 'ne' },
    flopFrom: null,
  };

  const halfW = Math.floor(meta.width / 2);
  const halfH = Math.floor(meta.height / 2);
  const coords = {
    TL: { left: 0, top: 0, width: halfW, height: halfH },
    TR: { left: halfW, top: 0, width: meta.width - halfW, height: halfH },
    BL: { left: 0, top: halfH, width: halfW, height: meta.height - halfH },
    BR: { left: halfW, top: halfH, width: meta.width - halfW, height: meta.height - halfH },
  };

  const results = [];
  const extractedBuffers = {};

  for (const [quadName, dir] of Object.entries(rule.quadrants)) {
    const region = coords[quadName];
    const { data, info } = await sharp(srcPath)
      .extract(region)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    extractedBuffers[quadName] = { data, width: info.width, height: info.height };

    if (!dir) continue;

    const outPath = path.join(OUT_UNITS_DIR, `${rule.unitId}_${dir}.png`);
    results.push(
      await renderRegionToUnitPng({
        rawBuf: data,
        width: info.width,
        height: info.height,
        targetSize: rule.targetSize,
        outPath,
        flop: false,
      })
    );
  }

  if (rule.flopFrom) {
    const srcQuad = extractedBuffers[rule.flopFrom.sourceQuad];
    const outPath = path.join(OUT_UNITS_DIR, `${rule.unitId}_${rule.flopFrom.targetDir}.png`);
    results.push(
      await renderRegionToUnitPng({
        rawBuf: srcQuad.data,
        width: srcQuad.width,
        height: srcQuad.height,
        targetSize: rule.targetSize,
        outPath,
        flop: true,
      })
    );
  }

  return results;
}

async function processStandaloneTurret(filename) {
  const srcPath = path.join(RAW_UNITS_DIR, filename);
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const baseName = filename.replace(/\.png$/i, '');
  const outPath = path.join(OUT_UNITS_DIR, `${baseName}.png`);
  return [
    await renderRegionToUnitPng({
      rawBuf: data,
      width: info.width,
      height: info.height,
      targetSize: 64,
      outPath,
      flop: false,
      verticalAlign: 'center',
    }),
  ];
}

function updateManifest(generatedAssetPaths) {
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(raw);
  const existing = Array.isArray(manifest.available) ? manifest.available : [];
  const merged = [...existing];
  const seen = new Set(existing);

  for (const relPath of generatedAssetPaths) {
    if (!seen.has(relPath)) {
      seen.add(relPath);
      merged.push(relPath);
    }
  }

  manifest.available = merged;
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest.available.length;
}

async function main() {
  fs.mkdirSync(OUT_UNITS_DIR, { recursive: true });
  const files = fs.readdirSync(RAW_UNITS_DIR).sort();
  const sheetFiles = files.filter((f) => /_sheet\.png$/i.test(f));
  const turretFiles = files.filter((f) => /^turret_.*\.png$/i.test(f) && !/_sheet\.png$/i.test(f));

  const allOutputs = [];
  for (const sheet of sheetFiles) {
    const res = await processSheet(sheet);
    allOutputs.push(...res);
  }
  for (const turret of turretFiles) {
    const res = await processStandaloneTurret(turret);
    allOutputs.push(...res);
  }

  allOutputs.sort((a, b) => a.file.localeCompare(b.file));
  const totalManifestCount = updateManifest(allOutputs.map((o) => o.file));

  console.log(
    JSON.stringify(
      {
        processedSheets: sheetFiles.length,
        processedTurrets: turretFiles.length,
        generatedCount: allOutputs.length,
        manifestAvailableCount: totalManifestCount,
        outputs: allOutputs,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
