import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const UNITS_DIR = path.join(PROJECT_ROOT, 'public', 'assets', 'units');
const CHARACTERS_DIR = path.join(PROJECT_ROOT, 'public', 'assets', 'characters');
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'public', 'assets', 'manifest.json');

const OUTLINE_RGB = [28, 20, 18]; // #1c1412
const DIRECTIONS = ['se', 'sw', 'ne', 'nw'];

const WAGON_UNITS = ['sandwalker', 'enemy_carriage'];
const EXISTING_CHARACTER_UNITS = ['kasim', 'tarek', 'sera', 'zara', 'lili', 'sand_raider'];
const MISSING_HERO_UNITS = ['harun', 'nadia', 'aziz'];
const TURRET_UNITS = ['turret_harpoon', 'turret_laser', 'turret_mortar'];

/**
 * Finds tight bounding box of pixels with alpha >= threshold.
 */
function findOpaqueBounds(buf, width, height, alphaThreshold = 16) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Binarizes alpha channel in-place (alpha >= 128 => 255, else 0 & zero RGB).
 */
function binarizeAlpha(buf) {
  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i + 3] >= 128) {
      buf[i + 3] = 255;
    } else {
      buf[i] = 0;
      buf[i + 1] = 0;
      buf[i + 2] = 0;
      buf[i + 3] = 0;
    }
  }
}

/**
 * Perceptual weighted squared RGB distance.
 */
function colorDistSq(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
}

/**
 * Deterministic Median-Cut color quantization over opaque pixels (no dithering).
 */
function quantizeRgbaMedianCut(buf, targetColors) {
  const opaquePixels = [];
  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i + 3] === 255) {
      opaquePixels.push([buf[i], buf[i + 1], buf[i + 2]]);
    }
  }
  if (opaquePixels.length === 0) return;

  const computeStats = (bucket) => {
    let minR = 255, maxR = 0;
    let minG = 255, maxG = 0;
    let minB = 255, maxB = 0;
    for (let i = 0; i < bucket.length; i++) {
      const [r, g, b] = bucket[i];
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (b < minB) minB = b;
      if (b > maxB) maxB = b;
    }
    const rRange = (maxR - minR) * 2;
    const gRange = (maxG - minG) * 4;
    const bRange = (maxB - minB) * 3;
    const maxRange = Math.max(rRange, gRange, bRange);
    const channel = gRange >= rRange && gRange >= bRange ? 1 : rRange >= bRange ? 0 : 2;
    return { bucket, maxRange, channel };
  };

  let buckets = [computeStats(opaquePixels)];

  while (buckets.length < targetColors) {
    // Pick splittable bucket with largest perceptual color range
    let bestIdx = -1;
    let bestRange = 0;
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i].bucket.length >= 2 && buckets[i].maxRange > bestRange) {
        bestRange = buckets[i].maxRange;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const chosen = buckets[bestIdx];
    const ch = chosen.channel;
    chosen.bucket.sort((a, b) => a[ch] - b[ch] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const mid = Math.floor(chosen.bucket.length / 2);
    const left = chosen.bucket.slice(0, mid);
    const right = chosen.bucket.slice(mid);
    buckets.splice(bestIdx, 1, computeStats(left), computeStats(right));
  }

  const palette = buckets.map(({ bucket }) => {
    let sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < bucket.length; i++) {
      sr += bucket[i][0];
      sg += bucket[i][1];
      sb += bucket[i][2];
    }
    const n = bucket.length;
    return [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)];
  });

  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i + 3] !== 255) continue;
    const r = buf[i];
    const g = buf[i + 1];
    const b = buf[i + 2];
    let bestD = Infinity;
    let bestColor = palette[0];
    for (let p = 0; p < palette.length; p++) {
      const c = palette[p];
      const d = colorDistSq(r, g, b, c[0], c[1], c[2]);
      if (d < bestD) {
        bestD = d;
        bestColor = c;
      }
    }
    buf[i] = bestColor[0];
    buf[i + 1] = bestColor[1];
    buf[i + 2] = bestColor[2];
  }
}

/**
 * Adds a crisp 1px dark outline (#1c1412) around opaque pixels on transparent neighbors
 * (skips already-outline neighbors to remain idempotent across re-runs).
 */
function applyPixelOutline(buf, width, height) {
  const preOpaqueNonOutline = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (buf[o + 3] === 255) {
      const isOutline =
        Math.abs(buf[o] - OUTLINE_RGB[0]) <= 2 &&
        Math.abs(buf[o + 1] - OUTLINE_RGB[1]) <= 2 &&
        Math.abs(buf[o + 2] - OUTLINE_RGB[2]) <= 2;
      if (!isOutline) {
        preOpaqueNonOutline[i] = 1;
      }
    }
  }

  const dirs = [-1, 1, -width, width];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (buf[idx * 4 + 3] === 255) continue;

      let touchesBody = false;
      for (const d of dirs) {
        if (d === -1 && x === 0) continue;
        if (d === 1 && x === width - 1) continue;
        if (d === -width && y === 0) continue;
        if (d === width && y === height - 1) continue;
        if (preOpaqueNonOutline[idx + d]) {
          touchesBody = true;
          break;
        }
      }

      if (touchesBody) {
        const o = idx * 4;
        buf[o] = OUTLINE_RGB[0];
        buf[o + 1] = OUTLINE_RGB[1];
        buf[o + 2] = OUTLINE_RGB[2];
        buf[o + 3] = 255;
      }
    }
  }
}

/**
 * Applies subtle rear-facing cool/dark tone shading for NE/NW hero variants
 * synthesized from front/portrait art so back-facing directions read clearly.
 */
function applyRearFacingTone(buf, width, height) {
  const bounds = findOpaqueBounds(buf, width, height, 64);
  if (!bounds) return;

  const topBandEnd = bounds.top + Math.round(bounds.height * 0.42);
  const centerX = bounds.left + bounds.width / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (buf[o + 3] < 64) continue;

      // Stronger shading across upper-center head/torso area to suggest cloak/back turn
      const inUpperCenter =
        y >= bounds.top &&
        y <= topBandEnd &&
        Math.abs(x - centerX) <= bounds.width * 0.34;
      const factorR = inUpperCenter ? 0.68 : 0.80;
      const factorG = inUpperCenter ? 0.70 : 0.82;
      const factorB = inUpperCenter ? 0.78 : 0.88;

      buf[o] = Math.max(0, Math.min(255, Math.round(buf[o] * factorR)));
      buf[o + 1] = Math.max(0, Math.min(255, Math.round(buf[o + 1] * factorG)));
      buf[o + 2] = Math.max(0, Math.min(255, Math.round(buf[o + 2] * factorB)));
    }
  }
}

/**
 * Renders an input PNG buffer into a quantized + 1px-outlined logical pixel-art RGBA buffer.
 */
async function buildLogicalPixelSprite({
  inputPath,
  logicalSize,
  innerSize,
  targetColors,
  verticalAlign = 'bottom',
  flop = false,
  rearTone = false,
}) {
  let srcSharp = sharp(inputPath).ensureAlpha();
  if (flop) {
    srcSharp = srcSharp.flop();
  }
  const { data: srcData, info: srcInfo } = await srcSharp.raw().toBuffer({ resolveWithObject: true });

  if (rearTone) {
    applyRearFacingTone(srcData, srcInfo.width, srcInfo.height);
  }

  const bounds = findOpaqueBounds(srcData, srcInfo.width, srcInfo.height, 16);
  if (!bounds) {
    throw new Error(`No opaque pixels found in ${inputPath}`);
  }

  const { data: scaledData, info: scaledInfo } = await sharp(srcData, {
    raw: { width: srcInfo.width, height: srcInfo.height, channels: 4 },
  })
    .extract(bounds)
    .resize({
      width: innerSize,
      height: innerSize,
      fit: 'inside',
      kernel: sharp.kernel.mitchell,
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const canvas = Buffer.alloc(logicalSize * logicalSize * 4, 0);
  const offsetX = Math.floor((logicalSize - scaledInfo.width) / 2);
  const offsetY =
    verticalAlign === 'center'
      ? Math.floor((logicalSize - scaledInfo.height) / 2)
      : Math.max(1, logicalSize - 2 - scaledInfo.height);

  for (let y = 0; y < scaledInfo.height; y++) {
    const destY = offsetY + y;
    if (destY < 0 || destY >= logicalSize) continue;
    for (let x = 0; x < scaledInfo.width; x++) {
      const destX = offsetX + x;
      if (destX < 0 || destX >= logicalSize) continue;
      const so = (y * scaledInfo.width + x) * 4;
      const doff = (destY * logicalSize + destX) * 4;
      canvas[doff] = scaledData[so];
      canvas[doff + 1] = scaledData[so + 1];
      canvas[doff + 2] = scaledData[so + 2];
      canvas[doff + 3] = scaledData[so + 3];
    }
  }

  binarizeAlpha(canvas);
  quantizeRgbaMedianCut(canvas, targetColors);
  applyPixelOutline(canvas, logicalSize, logicalSize);

  return canvas;
}

function getPixel(buf, width, x, y) {
  const o = (y * width + x) * 4;
  return [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]];
}

function setPixel(buf, width, x, y, rgba) {
  const o = (y * width + x) * 4;
  buf[o] = rgba[0];
  buf[o + 1] = rgba[1];
  buf[o + 2] = rgba[2];
  buf[o + 3] = rgba[3];
}

function isOutlineColor(r, g, b) {
  return (
    Math.abs(r - OUTLINE_RGB[0]) <= 2 &&
    Math.abs(g - OUTLINE_RGB[1]) <= 2 &&
    Math.abs(b - OUTLINE_RGB[2]) <= 2
  );
}

/**
 * Generates 4 logical frames for wagons (64x64 each):
 * - Frame 0: base
 * - Frame 1: upper 72% shifts down +1px; bottom wheels phase-shift +1px
 * - Frame 2: base + rear core / headlamp highlight brightness pulse (+12%)
 * - Frame 3: upper 72% shifts up -1px (with seam fill); bottom wheels opposite phase-shift -1px
 */
function buildWagonFrames(baseBuf, size) {
  const bounds = findOpaqueBounds(baseBuf, size, size, 128);
  const minY = bounds ? bounds.top : 0;
  const maxY = bounds ? bounds.top + bounds.height - 1 : size - 1;
  const h = maxY - minY + 1;
  const splitY = minY + Math.floor(h * 0.72);

  // Frame 0: Base
  const frame0 = Buffer.from(baseBuf);

  // Helper: rotate interior (non-outline) pixels horizontally within contiguous opaque runs on wheel rows
  const applyWheelPhase = (frameBuf, dirShift) => {
    for (let y = splitY; y < size; y++) {
      let x = 0;
      while (x < size) {
        if (frameBuf[(y * size + x) * 4 + 3] !== 255) {
          x++;
          continue;
        }
        const runStart = x;
        while (x < size && frameBuf[(y * size + x) * 4 + 3] === 255) {
          x++;
        }
        const runEnd = x - 1;
        // Collect interior pixel indices (skip outermost 1px outline on both ends if non-trivial run)
        const interior = [];
        for (let rx = runStart; rx <= runEnd; rx++) {
          const [r, g, b] = getPixel(frameBuf, size, rx, y);
          if (!isOutlineColor(r, g, b)) {
            interior.push({ rx, rgba: [r, g, b, 255] });
          }
        }
        if (interior.length >= 3) {
          const len = interior.length;
          for (let i = 0; i < len; i++) {
            const srcIdx = ((i - dirShift) % len + len) % len;
            setPixel(frameBuf, size, interior[i].rx, y, interior[srcIdx].rgba);
          }
        }
      }
      // Subtle 1px horizontal tire tread notch shift on bottom 2 rows
      if (y >= maxY - 1 && runShiftSafe(baseBuf, size, y, dirShift)) {
        const rowCopy = Buffer.alloc(size * 4);
        baseBuf.copy(rowCopy, 0, y * size * 4, (y + 1) * size * 4);
        for (let tx = 0; tx < size; tx++) {
          const sx = tx - dirShift;
          if (sx >= 0 && sx < size) {
            const o = sx * 4;
            setPixel(frameBuf, size, tx, y, [rowCopy[o], rowCopy[o + 1], rowCopy[o + 2], rowCopy[o + 3]]);
          } else {
            setPixel(frameBuf, size, tx, y, [0, 0, 0, 0]);
          }
        }
      }
    }
  };

  function runShiftSafe(buf, w, rowY, shift) {
    for (let x = 0; x < w; x++) {
      if (buf[(rowY * w + x) * 4 + 3] === 255) {
        if (x + shift < 0 || x + shift >= w) return false;
      }
    }
    return true;
  }

  // Frame 1: Chassis down +1, wheel phase +1
  const frame1 = Buffer.alloc(baseBuf.length, 0);
  // Copy lower wheel zone first
  for (let y = splitY; y < size; y++) {
    for (let x = 0; x < size; x++) {
      setPixel(frame1, size, x, y, getPixel(baseBuf, size, x, y));
    }
  }
  applyWheelPhase(frame1, 1);
  // Shift upper chassis down +1px
  for (let y = 0; y < splitY; y++) {
    const destY = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const px = getPixel(baseBuf, size, x, y);
      if (px[3] === 255) {
        setPixel(frame1, size, x, destY, px);
      }
    }
  }

  // Frame 2: Base + highlight/core/headlamp pulse (+12%)
  const frame2 = Buffer.from(baseBuf);
  for (let i = 0; i < frame2.length; i += 4) {
    if (frame2[i + 3] !== 255) continue;
    const r = frame2[i];
    const g = frame2[i + 1];
    const b = frame2[i + 2];
    if (isOutlineColor(r, g, b)) continue;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (luma >= 145 || (chroma >= 50 && luma >= 90)) {
      frame2[i] = Math.min(255, Math.round(r * 1.12));
      frame2[i + 1] = Math.min(255, Math.round(g * 1.12));
      frame2[i + 2] = Math.min(255, Math.round(b * 1.12));
    }
  }

  // Frame 3: Chassis up -1 + seam bridge, opposite wheel phase -1
  const frame3 = Buffer.alloc(baseBuf.length, 0);
  for (let y = splitY; y < size; y++) {
    for (let x = 0; x < size; x++) {
      setPixel(frame3, size, x, y, getPixel(baseBuf, size, x, y));
    }
  }
  applyWheelPhase(frame3, -1);
  for (let y = 0; y < splitY; y++) {
    const destY = Math.max(0, y - 1);
    for (let x = 0; x < size; x++) {
      const px = getPixel(baseBuf, size, x, y);
      if (px[3] === 255) {
        setPixel(frame3, size, x, destY, px);
      }
    }
  }
  // Fill 1px seam gap at y = splitY - 1 from Frame 0 so chassis never detaches from wheels
  const seamY = splitY - 1;
  if (seamY >= 0 && seamY < size) {
    for (let x = 0; x < size; x++) {
      if (frame3[(seamY * size + x) * 4 + 3] === 0 && baseBuf[(seamY * size + x) * 4 + 3] === 255) {
        setPixel(frame3, size, x, seamY, getPixel(baseBuf, size, x, seamY));
      }
    }
  }

  return [frame0, frame1, frame2, frame3];
}

/**
 * Generates 4 logical frames for characters / enemies (32x32 each):
 * - Frame 0: base idle
 * - Frame 1: upper body up -1px + bottom 25% feet left -1px (left step) + seam bridge
 * - Frame 2: feet planted, upper body down +1px (breath/landing)
 * - Frame 3: upper body up -1px + bottom 25% feet right +1px (right step) + seam bridge
 */
function buildCharacterFrames(baseBuf, size) {
  const bounds = findOpaqueBounds(baseBuf, size, size, 128);
  const minY = bounds ? bounds.top : 0;
  const maxY = bounds ? bounds.top + bounds.height - 1 : size - 1;
  const h = maxY - minY + 1;
  const feetHeight = Math.max(2, Math.round(h * 0.25));
  const feetY = maxY - feetHeight + 1;
  const seamY = feetY - 1;

  const frame0 = Buffer.from(baseBuf);

  const makeStepFrame = (footShiftX) => {
    const out = Buffer.alloc(baseBuf.length, 0);
    // Feet shifted horizontally
    for (let y = feetY; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = getPixel(baseBuf, size, x, y);
        if (px[3] === 255) {
          const destX = Math.max(0, Math.min(size - 1, x + footShiftX));
          setPixel(out, size, destX, y, px);
        }
      }
    }
    // Upper body shifted up -1px
    for (let y = 0; y < feetY; y++) {
      const destY = Math.max(0, y - 1);
      for (let x = 0; x < size; x++) {
        const px = getPixel(baseBuf, size, x, y);
        if (px[3] === 255) {
          setPixel(out, size, x, destY, px);
        }
      }
    }
    // Bridge seam at feetY - 1 from baseBuf where needed so legs connect cleanly
    if (seamY >= 0 && seamY < size) {
      for (let x = 0; x < size; x++) {
        if (out[(seamY * size + x) * 4 + 3] === 0 && baseBuf[(seamY * size + x) * 4 + 3] === 255) {
          setPixel(out, size, x, seamY, getPixel(baseBuf, size, x, seamY));
        }
      }
    }
    return out;
  };

  // Frame 1: Left step
  const frame1 = makeStepFrame(-1);

  // Frame 2: Feet planted, upper body down +1px
  const frame2 = Buffer.alloc(baseBuf.length, 0);
  for (let y = feetY; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = getPixel(baseBuf, size, x, y);
      if (px[3] === 255) {
        setPixel(frame2, size, x, y, px);
      }
    }
  }
  for (let y = 0; y < feetY; y++) {
    const destY = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const px = getPixel(baseBuf, size, x, y);
      if (px[3] === 255) {
        setPixel(frame2, size, x, destY, px);
      }
    }
  }

  // Frame 3: Right step
  const frame3 = makeStepFrame(1);

  return [frame0, frame1, frame2, frame3];
}

/**
 * Horizontally stitches logical frames and upscales via integer Nearest-Neighbor.
 */
async function saveFrame0AndStrip({
  logicalFrames,
  logicalSize,
  finalSize,
  frame0OutPath,
  stripOutPath,
}) {
  // Save Frame 0
  await sharp(logicalFrames[0], {
    raw: { width: logicalSize, height: logicalSize, channels: 4 },
  })
    .resize(finalSize, finalSize, { kernel: sharp.kernel.nearest })
    .png({ compressionLevel: 9 })
    .toFile(frame0OutPath);

  if (stripOutPath && logicalFrames.length === 4) {
    const stripLogicalW = logicalSize * 4;
    const stripBuf = Buffer.alloc(stripLogicalW * logicalSize * 4, 0);
    for (let f = 0; f < 4; f++) {
      const frame = logicalFrames[f];
      for (let y = 0; y < logicalSize; y++) {
        for (let x = 0; x < logicalSize; x++) {
          const so = (y * logicalSize + x) * 4;
          const destX = f * logicalSize + x;
          const doff = (y * stripLogicalW + destX) * 4;
          stripBuf[doff] = frame[so];
          stripBuf[doff + 1] = frame[so + 1];
          stripBuf[doff + 2] = frame[so + 2];
          stripBuf[doff + 3] = frame[so + 3];
        }
      }
    }

    await sharp(stripBuf, {
      raw: { width: stripLogicalW, height: logicalSize, channels: 4 },
    })
      .resize(finalSize * 4, finalSize, { kernel: sharp.kernel.nearest })
      .png({ compressionLevel: 9 })
      .toFile(stripOutPath);
  }
}

function updateManifest(newAssetPaths) {
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(raw);
  const existing = Array.isArray(manifest.available) ? manifest.available : [];
  const merged = [...existing];
  const seen = new Set(existing);

  for (const relPath of newAssetPaths) {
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
  fs.mkdirSync(UNITS_DIR, { recursive: true });

  const singleOutputs = [];
  const stripOutputs = [];
  const newManifestCandidates = [];

  // 1. Wagons (64x64 logical -> 128x128 Frame 0, 512x128 Strip4, 32 colors)
  for (const id of WAGON_UNITS) {
    for (const dir of DIRECTIONS) {
      const frame0Path = path.join(UNITS_DIR, `${id}_${dir}.png`);
      const stripPath = path.join(UNITS_DIR, `${id}_${dir}_strip4.png`);
      const baseBuf = await buildLogicalPixelSprite({
        inputPath: frame0Path,
        logicalSize: 64,
        innerSize: 60,
        targetColors: 32,
        verticalAlign: 'bottom',
      });
      const frames = buildWagonFrames(baseBuf, 64);
      await saveFrame0AndStrip({
        logicalFrames: frames,
        logicalSize: 64,
        finalSize: 128,
        frame0OutPath: frame0Path,
        stripOutPath: stripPath,
      });

      singleOutputs.push(`assets/units/${id}_${dir}.png`);
      stripOutputs.push(`assets/units/${id}_${dir}_strip4.png`);
      newManifestCandidates.push(`assets/units/${id}_${dir}.png`, `assets/units/${id}_${dir}_strip4.png`);
    }
  }

  // 2. Existing Heroes & Raider (32x32 logical -> 96x96 Frame 0, 384x96 Strip4, 26 colors)
  for (const id of EXISTING_CHARACTER_UNITS) {
    for (const dir of DIRECTIONS) {
      const frame0Path = path.join(UNITS_DIR, `${id}_${dir}.png`);
      const stripPath = path.join(UNITS_DIR, `${id}_${dir}_strip4.png`);
      const baseBuf = await buildLogicalPixelSprite({
        inputPath: frame0Path,
        logicalSize: 32,
        innerSize: 28,
        targetColors: 26,
        verticalAlign: 'bottom',
      });
      const frames = buildCharacterFrames(baseBuf, 32);
      await saveFrame0AndStrip({
        logicalFrames: frames,
        logicalSize: 32,
        finalSize: 96,
        frame0OutPath: frame0Path,
        stripOutPath: stripPath,
      });

      singleOutputs.push(`assets/units/${id}_${dir}.png`);
      stripOutputs.push(`assets/units/${id}_${dir}_strip4.png`);
      newManifestCandidates.push(`assets/units/${id}_${dir}.png`, `assets/units/${id}_${dir}_strip4.png`);
    }
  }

  // 3. Missing Heroes (harun, nadia, aziz) from public/assets/characters/{id}.png
  for (const id of MISSING_HERO_UNITS) {
    const srcPortrait = path.join(CHARACTERS_DIR, `${id}.png`);
    for (const dir of DIRECTIONS) {
      const flop = dir === 'sw' || dir === 'nw';
      const rearTone = dir === 'ne' || dir === 'nw';
      const frame0Path = path.join(UNITS_DIR, `${id}_${dir}.png`);
      const stripPath = path.join(UNITS_DIR, `${id}_${dir}_strip4.png`);

      const baseBuf = await buildLogicalPixelSprite({
        inputPath: srcPortrait,
        logicalSize: 32,
        innerSize: 28,
        targetColors: 26,
        verticalAlign: 'bottom',
        flop,
        rearTone,
      });
      const frames = buildCharacterFrames(baseBuf, 32);
      await saveFrame0AndStrip({
        logicalFrames: frames,
        logicalSize: 32,
        finalSize: 96,
        frame0OutPath: frame0Path,
        stripOutPath: stripPath,
      });

      singleOutputs.push(`assets/units/${id}_${dir}.png`);
      stripOutputs.push(`assets/units/${id}_${dir}_strip4.png`);
      newManifestCandidates.push(`assets/units/${id}_${dir}.png`, `assets/units/${id}_${dir}_strip4.png`);
    }
  }

  // 4. Turrets (32x32 logical -> 64x64 Frame 0, 24 colors, centered)
  for (const id of TURRET_UNITS) {
    const frame0Path = path.join(UNITS_DIR, `${id}.png`);
    const baseBuf = await buildLogicalPixelSprite({
      inputPath: frame0Path,
      logicalSize: 32,
      innerSize: 28,
      targetColors: 24,
      verticalAlign: 'center',
    });
    await saveFrame0AndStrip({
      logicalFrames: [baseBuf],
      logicalSize: 32,
      finalSize: 64,
      frame0OutPath: frame0Path,
      stripOutPath: null,
    });

    singleOutputs.push(`assets/units/${id}.png`);
    newManifestCandidates.push(`assets/units/${id}.png`);
  }

  newManifestCandidates.sort();
  const totalManifestEntries = updateManifest(newManifestCandidates);

  console.log(
    JSON.stringify(
      {
        pixelArtUnitsCount: singleOutputs.length,
        strip4Count: stripOutputs.length,
        totalUnitFilesGenerated: singleOutputs.length + stripOutputs.length,
        manifestAvailableCount: totalManifestEntries,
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
