import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const TILE_SIZE = 40;
const COLS = 8;
const ROWS = 4;
const WIDTH = TILE_SIZE * COLS;
const HEIGHT = TILE_SIZE * ROWS;

function tileOrigin(index) {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return { x: col * TILE_SIZE, y: row * TILE_SIZE };
}

function wrapTile(index, innerSvg) {
  const { x, y } = tileOrigin(index);
  return `<g transform="translate(${x}, ${y})" clip-path="url(#tileClip)">${innerSvg}</g>`;
}

const tiles = [];

// =========================================================================
// ROW 0 (0..7): ARENA_OASIS — low-saturation (-20% saturation) warm sand
// =========================================================================
// 0: Base sand
tiles.push(wrapTile(0, `
  <rect width="40" height="40" fill="#cfb17e"/>
  <path d="M4,12 Q12,9 20,12 Q28,15 36,11 L36,15 Q28,19 20,16 Q12,13 4,16 Z" fill="#c5a46e"/>
  <circle cx="10" cy="28" r="1.5" fill="#b4925e"/>
  <circle cx="30" cy="24" r="1.2" fill="#b4925e"/>
`));

// 1: Sand wind-ripple variant A
tiles.push(wrapTile(1, `
  <rect width="40" height="40" fill="#cfb17e"/>
  <path d="M2,10 Q10,6 20,10 T38,10" fill="none" stroke="#9e8152" stroke-width="2" stroke-linecap="round"/>
  <path d="M4,24 Q14,20 24,24 T36,24" fill="none" stroke="#b39360" stroke-width="2" stroke-linecap="round"/>
  <path d="M2,34 Q12,31 22,34 T38,34" fill="none" stroke="#9e8152" stroke-width="1.6" stroke-linecap="round"/>
`));

// 2: Sand small-pebble variant B
tiles.push(wrapTile(2, `
  <rect width="40" height="40" fill="#cfb17e"/>
  <rect x="6" y="7" width="12" height="8" rx="3" fill="#c5a46e"/>
  <ellipse cx="14" cy="27" rx="4.5" ry="3" fill="#a88b5e" stroke="#47331e" stroke-width="1.6"/>
  <ellipse cx="29" cy="14" rx="3.5" ry="2.2" fill="#b69868" stroke="#47331e" stroke-width="1.6"/>
  <circle cx="28" cy="31" r="2" fill="#9a7d50" stroke="#47331e" stroke-width="1.4"/>
`));

// 3: Packed caravan trail
tiles.push(wrapTile(3, `
  <rect width="40" height="40" fill="#bfa06c"/>
  <rect x="0" y="3" width="40" height="4" fill="#b2915b"/>
  <rect x="0" y="33" width="40" height="4" fill="#b2915b"/>
  <path d="M4,15 L16,15 M24,15 L36,15 M8,25 L22,25 M28,25 L36,25" stroke="#8f7245" stroke-width="2" stroke-linecap="round"/>
`));

// 4: Oasis shallow water
tiles.push(wrapTile(4, `
  <rect width="40" height="40" fill="#6c9ea0"/>
  <path d="M0,12 Q10,8 20,12 T40,12 L40,22 Q30,18 20,22 T0,22 Z" fill="#558487"/>
  <path d="M4,8 Q12,5 18,8" fill="none" stroke="#a6ced0" stroke-width="2" stroke-linecap="round"/>
  <path d="M20,30 Q28,27 36,30" fill="none" stroke="#a6ced0" stroke-width="2" stroke-linecap="round"/>
  <path d="M2,28 Q8,26 14,28" fill="none" stroke="#3c6264" stroke-width="1.5" stroke-linecap="round"/>
`));

// 5: Oasis quicksand swirl
tiles.push(wrapTile(5, `
  <rect width="40" height="40" fill="#ad8e5d"/>
  <ellipse cx="20" cy="20" rx="16" ry="13" fill="#9e7f50" stroke="#4a3620" stroke-width="1.8"/>
  <ellipse cx="20" cy="20" rx="10" ry="8" fill="#8d6f43" stroke="#4a3620" stroke-width="1.6"/>
  <ellipse cx="20" cy="20" rx="4.5" ry="3.5" fill="#785c34" stroke="#4a3620" stroke-width="1.5"/>
`));

// 6: Oasis center symmetry inlaid divider stone
tiles.push(wrapTile(6, `
  <rect width="40" height="40" fill="#cfb17e"/>
  <rect x="13" y="0" width="14" height="40" fill="#b59560" stroke="#47331e" stroke-width="2"/>
  <line x1="13" y1="20" x2="27" y2="20" stroke="#47331e" stroke-width="2"/>
  <rect x="17" y="6" width="6" height="8" rx="1" fill="#d9c08f" stroke="#47331e" stroke-width="1.4"/>
  <rect x="17" y="26" width="6" height="8" rx="1" fill="#d9c08f" stroke="#47331e" stroke-width="1.4"/>
`));

// 7: Oasis outer border rock/berm
tiles.push(wrapTile(7, `
  <rect width="40" height="40" fill="#5e432a"/>
  <rect x="2" y="2" width="36" height="36" rx="4" fill="#76593d" stroke="#3b2817" stroke-width="2.6"/>
  <path d="M5,8 L35,8 L32,14 L8,14 Z" fill="#8d6d4d"/>
  <line x1="18" y1="14" x2="20" y2="34" stroke="#3b2817" stroke-width="2"/>
  <line x1="6" y1="24" x2="18" y2="22" stroke="#3b2817" stroke-width="1.8"/>
`));

// =========================================================================
// ROW 1 (8..15): ARENA_CANYON — low-saturation red canyon
// =========================================================================
// 8: Base red clay
tiles.push(wrapTile(8, `
  <rect width="40" height="40" fill="#a96d51"/>
  <path d="M5,14 L18,10 L26,18 L12,24 Z" fill="#9b6046"/>
  <circle cx="31" cy="29" r="1.8" fill="#884f37"/>
`));

// 9: Stratified canyon dust variant A
tiles.push(wrapTile(9, `
  <rect width="40" height="40" fill="#a96d51"/>
  <path d="M0,11 L14,9 L28,13 L40,10" fill="none" stroke="#854e37" stroke-width="2"/>
  <path d="M0,27 L18,24 L30,29 L40,26" fill="none" stroke="#92573e" stroke-width="2.2"/>
`));

// 10: Dry fissure crack variant B
tiles.push(wrapTile(10, `
  <rect width="40" height="40" fill="#a96d51"/>
  <path d="M8,6 L16,15 L13,25 L22,34" fill="none" stroke="#421d11" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16,15 L28,18 L33,13" fill="none" stroke="#421d11" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <polygon points="27,27 33,26 31,32" fill="#884f37" stroke="#421d11" stroke-width="1.5"/>
`));

// 11: Packed redstone caravan lane
tiles.push(wrapTile(11, `
  <rect width="40" height="40" fill="#965b41"/>
  <rect x="0" y="3" width="40" height="4" fill="#864e36"/>
  <rect x="0" y="33" width="40" height="4" fill="#864e36"/>
  <path d="M5,14 L15,14 M22,17 L35,17 M7,26 L20,26 M27,24 L36,24" stroke="#6f3d28" stroke-width="2" stroke-linecap="round"/>
`));

// 12: Sunken canyon dust hollow
tiles.push(wrapTile(12, `
  <rect width="40" height="40" fill="#885139"/>
  <ellipse cx="20" cy="20" rx="14" ry="11" fill="#7a452f" stroke="#421d11" stroke-width="1.8"/>
  <path d="M11,18 Q20,13 29,18" fill="none" stroke="#9c6147" stroke-width="1.8"/>
`));

// 13: Canyon quicksand swirl
tiles.push(wrapTile(13, `
  <rect width="40" height="40" fill="#8f5b3f"/>
  <ellipse cx="20" cy="20" rx="16" ry="13" fill="#825036" stroke="#3d1b0e" stroke-width="1.8"/>
  <ellipse cx="20" cy="20" rx="10" ry="8" fill="#73432b" stroke="#3d1b0e" stroke-width="1.6"/>
  <ellipse cx="20" cy="20" rx="4.5" ry="3.5" fill="#613620" stroke="#3d1b0e" stroke-width="1.5"/>
`));

// 14: Canyon center symmetry marker
tiles.push(wrapTile(14, `
  <rect width="40" height="40" fill="#a96d51"/>
  <rect x="13" y="0" width="14" height="40" fill="#8d533a" stroke="#38150b" stroke-width="2"/>
  <polygon points="20,4 24,10 20,16 16,10" fill="#b77b5f" stroke="#38150b" stroke-width="1.4"/>
  <polygon points="20,24 24,30 20,36 16,30" fill="#b77b5f" stroke="#38150b" stroke-width="1.4"/>
`));

// 15: Canyon outer cliff border
tiles.push(wrapTile(15, `
  <rect width="40" height="40" fill="#462215"/>
  <rect x="2" y="2" width="36" height="36" rx="3" fill="#5d3525" stroke="#38150b" stroke-width="2.6"/>
  <polygon points="5,5 35,5 31,13 9,13" fill="#754532"/>
  <line x1="12" y1="13" x2="10" y2="35" stroke="#38150b" stroke-width="2"/>
  <line x1="27" y1="13" x2="29" y2="35" stroke="#38150b" stroke-width="2"/>
`));

// =========================================================================
// ROW 2 (16..23): ARENA_TEMPLE — low-saturation ancient sandstone
// =========================================================================
// 16: Sandstone flagstone
tiles.push(wrapTile(16, `
  <rect width="40" height="40" fill="#8b7e6b"/>
  <rect x="1" y="1" width="18" height="18" fill="#8e816e" stroke="#4d4438" stroke-width="1.8"/>
  <rect x="21" y="1" width="18" height="18" fill="#857865" stroke="#4d4438" stroke-width="1.8"/>
  <rect x="1" y="21" width="18" height="18" fill="#857865" stroke="#4d4438" stroke-width="1.8"/>
  <rect x="21" y="21" width="18" height="18" fill="#8e816e" stroke="#4d4438" stroke-width="1.8"/>
`));

// 17: Weathered chipped flagstone variant A
tiles.push(wrapTile(17, `
  <rect width="40" height="40" fill="#8b7e6b"/>
  <rect x="1" y="1" width="38" height="18" fill="#887b68" stroke="#4d4438" stroke-width="1.8"/>
  <rect x="1" y="21" width="22" height="18" fill="#827562" stroke="#4d4438" stroke-width="1.8"/>
  <rect x="25" y="21" width="14" height="18" fill="#908370" stroke="#4d4438" stroke-width="1.8"/>
  <path d="M9,7 L15,12 L12,16" fill="none" stroke="#4d4438" stroke-width="1.5"/>
`));

// 18: Cracked flagstone variant B
tiles.push(wrapTile(18, `
  <rect width="40" height="40" fill="#8b7e6b"/>
  <rect x="1" y="1" width="38" height="38" fill="#867966" stroke="#4d4438" stroke-width="1.8"/>
  <path d="M6,6 L18,17 L14,29 L24,36" fill="none" stroke="#4d4438" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M18,17 L32,20" fill="none" stroke="#4d4438" stroke-width="1.6" stroke-linecap="round"/>
`));

// 19: Carved sun-glyph temple tile (caravan lane)
tiles.push(wrapTile(19, `
  <rect width="40" height="40" fill="#7d715f"/>
  <rect x="1" y="3" width="38" height="34" fill="#847764" stroke="#3f372c" stroke-width="1.8"/>
  <circle cx="20" cy="20" r="8" fill="#968567" stroke="#3f372c" stroke-width="1.6"/>
  <circle cx="20" cy="20" r="3.2" fill="#746753" stroke="#3f372c" stroke-width="1.4"/>
`));

// 20: Sunken ancient water channel
tiles.push(wrapTile(20, `
  <rect width="40" height="40" fill="#648688"/>
  <rect x="2" y="2" width="36" height="36" fill="#648688" stroke="#38494a" stroke-width="2"/>
  <path d="M4,14 Q12,10 20,14 T36,14" fill="none" stroke="#96b6b8" stroke-width="2" stroke-linecap="round"/>
  <path d="M4,27 Q14,23 22,27 T36,27" fill="none" stroke="#4d6e70" stroke-width="2" stroke-linecap="round"/>
`));

// 21: Temple shifting sand swirl over stone
tiles.push(wrapTile(21, `
  <rect width="40" height="40" fill="#867966"/>
  <rect x="1" y="1" width="38" height="38" fill="none" stroke="#4d4438" stroke-width="1.8"/>
  <ellipse cx="20" cy="20" rx="15" ry="12" fill="#928167" stroke="#3f372c" stroke-width="1.8"/>
  <ellipse cx="20" cy="20" rx="9" ry="7" fill="#837258" stroke="#3f372c" stroke-width="1.6"/>
  <ellipse cx="20" cy="20" rx="4" ry="3" fill="#6e5e47" stroke="#3f372c" stroke-width="1.4"/>
`));

// 22: Temple center symmetry runic line
tiles.push(wrapTile(22, `
  <rect width="40" height="40" fill="#8b7e6b"/>
  <rect x="13" y="0" width="14" height="40" fill="#736755" stroke="#2b251f" stroke-width="2"/>
  <rect x="16" y="4" width="8" height="12" fill="#9b8457" stroke="#2b251f" stroke-width="1.4"/>
  <rect x="16" y="24" width="8" height="12" fill="#9b8457" stroke="#2b251f" stroke-width="1.4"/>
`));

// 23: Temple outer ashlar wall border
tiles.push(wrapTile(23, `
  <rect width="40" height="40" fill="#352f27"/>
  <rect x="2" y="2" width="36" height="36" rx="2" fill="#453e34" stroke="#2b251f" stroke-width="2.6"/>
  <rect x="5" y="5" width="30" height="9" fill="#5c5347" stroke="#2b251f" stroke-width="1.5"/>
  <line x1="20" y1="14" x2="20" y2="36" stroke="#2b251f" stroke-width="1.8"/>
`));

// =========================================================================
// ROW 3 (24..31): props_decor — transparent background decals
// =========================================================================
// 24: Sand ripple shadow decal
tiles.push(wrapTile(24, `
  <path d="M5,16 Q14,11 22,16 T35,16" fill="none" stroke="#5d4528" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M8,26 Q18,22 28,26" fill="none" stroke="#7c5f3b" stroke-width="2" stroke-linecap="round"/>
`));

// 25: Broken sandstone pebbles cluster
tiles.push(wrapTile(25, `
  <polygon points="10,22 18,17 24,22 20,28 11,27" fill="#9f8969" stroke="#2b2218" stroke-width="2" stroke-linejoin="round"/>
  <polygon points="24,13 31,11 33,17 26,18" fill="#8b7658" stroke="#2b2218" stroke-width="1.8" stroke-linejoin="round"/>
  <circle cx="9" cy="14" r="2.5" fill="#8b7658" stroke="#2b2218" stroke-width="1.6"/>
`));

// 26: Oasis grass shadow tuft
tiles.push(wrapTile(26, `
  <ellipse cx="20" cy="29" rx="10" ry="4" fill="#5e4b2f" opacity="0.55"/>
  <path d="M16,28 Q12,16 9,12 Q16,18 19,27 Z" fill="#6f8752" stroke="#2d381e" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M20,28 Q20,13 22,8 Q24,17 22,28 Z" fill="#7d975c" stroke="#2d381e" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M23,28 Q28,18 32,14 Q28,22 25,28 Z" fill="#647c48" stroke="#2d381e" stroke-width="1.8" stroke-linejoin="round"/>
`));

// 27: Cracked desert pottery shard
tiles.push(wrapTile(27, `
  <path d="M12,26 Q10,16 17,12 L27,15 Q29,24 22,29 Z" fill="#b47551" stroke="#361c10" stroke-width="2" stroke-linejoin="round"/>
  <path d="M16,17 L24,21" fill="none" stroke="#854f32" stroke-width="2"/>
  <polygon points="26,27 33,24 31,31" fill="#a26644" stroke="#361c10" stroke-width="1.8"/>
`));

// 28: Canyon rock chips cluster
tiles.push(wrapTile(28, `
  <polygon points="9,25 16,15 25,18 23,28 11,29" fill="#7a3e29" stroke="#2e1209" stroke-width="2" stroke-linejoin="round"/>
  <polygon points="25,24 32,21 34,27 27,29" fill="#8c4a32" stroke="#2e1209" stroke-width="1.8" stroke-linejoin="round"/>
  <polygon points="15,10 21,9 20,14" fill="#7a3e29" stroke="#2e1209" stroke-width="1.6"/>
`));

// 29: Floor fissure crack decal
tiles.push(wrapTile(29, `
  <path d="M7,9 L17,18 L14,27 L25,34" fill="none" stroke="#2e1911" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M17,18 L31,14" fill="none" stroke="#2e1911" stroke-width="2" stroke-linecap="round"/>
  <path d="M14,27 L8,31" fill="none" stroke="#2e1911" stroke-width="1.8" stroke-linecap="round"/>
`));

// 30: Ancient sun-glyph carving decal
tiles.push(wrapTile(30, `
  <circle cx="20" cy="20" r="10" fill="none" stroke="#383024" stroke-width="2"/>
  <circle cx="20" cy="20" r="4" fill="#937e54" stroke="#383024" stroke-width="1.8"/>
  <path d="M20,6 L20,10 M20,30 L20,34 M6,20 L10,20 M30,20 L34,20" stroke="#383024" stroke-width="2" stroke-linecap="round"/>
`));

// 31: Weathered temple mosaic inlay
tiles.push(wrapTile(31, `
  <polygon points="20,7 31,20 20,33 9,20" fill="#7d705c" stroke="#2b251f" stroke-width="2" stroke-linejoin="round"/>
  <polygon points="20,13 25,20 20,27 15,20" fill="#9a8458" stroke="#2b251f" stroke-width="1.6" stroke-linejoin="round"/>
`));

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <clipPath id="tileClip">
      <rect x="0" y="0" width="${TILE_SIZE}" height="${TILE_SIZE}"/>
    </clipPath>
  </defs>
  ${tiles.join('\n  ')}
</svg>`;

function quantizeRowMedianCut(buf, width, startY, endY, targetColors) {
  const opaque = [];
  for (let y = startY; y < endY; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (buf[o + 3] === 255) {
        opaque.push([buf[o], buf[o + 1], buf[o + 2]]);
      }
    }
  }
  if (opaque.length === 0) return;

  const stats = (bucket) => {
    let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (let i = 0; i < bucket.length; i++) {
      const [r, g, b] = bucket[i];
      if (r < minR) minR = r; if (r > maxR) maxR = r;
      if (g < minG) minG = g; if (g > maxG) maxG = g;
      if (b < minB) minB = b; if (b > maxB) maxB = b;
    }
    const rR = (maxR - minR) * 2;
    const gR = (maxG - minG) * 4;
    const bR = (maxB - minB) * 3;
    return {
      bucket,
      maxRange: Math.max(rR, gR, bR),
      channel: gR >= rR && gR >= bR ? 1 : rR >= bR ? 0 : 2,
    };
  };

  const buckets = [stats(opaque)];
  while (buckets.length < targetColors) {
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
    buckets.splice(bestIdx, 1, stats(chosen.bucket.slice(0, mid)), stats(chosen.bucket.slice(mid)));
  }

  const palette = buckets.map(({ bucket }) => {
    let sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < bucket.length; i++) {
      sr += bucket[i][0];
      sg += bucket[i][1];
      sb += bucket[i][2];
    }
    return [
      Math.round(sr / bucket.length),
      Math.round(sg / bucket.length),
      Math.round(sb / bucket.length),
    ];
  });

  for (let y = startY; y < endY; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (buf[o + 3] !== 255) continue;
      const r = buf[o], g = buf[o + 1], b = buf[o + 2];
      let bestD = Infinity;
      let bestC = palette[0];
      for (let p = 0; p < palette.length; p++) {
        const c = palette[p];
        const dr = r - c[0], dg = g - c[1], db = b - c[2];
        const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      buf[o] = bestC[0];
      buf[o + 1] = bestC[1];
      buf[o + 2] = bestC[2];
    }
  }
}

const LOGICAL_TILE = 20;
const LOGICAL_W = LOGICAL_TILE * COLS;
const LOGICAL_H = LOGICAL_TILE * ROWS;

const outPath = path.resolve('public/assets/maps/desert_tileset.png');
await fs.mkdir(path.dirname(outPath), { recursive: true });

// 1. Render SVG to 320x160, then downsample to logical 160x80 (20x20 per tile)
const { data: logicalBuf } = await sharp(Buffer.from(svg))
  .ensureAlpha()
  .resize(LOGICAL_W, LOGICAL_H, { kernel: sharp.kernel.mitchell })
  .raw()
  .toBuffer({ resolveWithObject: true });

// 2. Rows 0..2 are opaque ground tiles; Row 3 (y >= 60) has transparent prop decals
for (let y = 0; y < LOGICAL_H; y++) {
  const isPropRow = y >= LOGICAL_TILE * 3;
  for (let x = 0; x < LOGICAL_W; x++) {
    const o = (y * LOGICAL_W + x) * 4;
    if (!isPropRow) {
      logicalBuf[o + 3] = 255;
    } else if (logicalBuf[o + 3] >= 112) {
      logicalBuf[o + 3] = 255;
    } else {
      logicalBuf[o] = 0;
      logicalBuf[o + 1] = 0;
      logicalBuf[o + 2] = 0;
      logicalBuf[o + 3] = 0;
    }
  }
}

// 3. Per-biome-row limited palette quantization (24 colors per row)
for (let row = 0; row < ROWS; row++) {
  quantizeRowMedianCut(
    logicalBuf,
    LOGICAL_W,
    row * LOGICAL_TILE,
    (row + 1) * LOGICAL_TILE,
    24
  );
}

// 4. 2x Nearest-Neighbor integer upscale back to 320x160 (40x40 per tile)
await sharp(logicalBuf, {
  raw: { width: LOGICAL_W, height: LOGICAL_H, channels: 4 },
})
  .resize(WIDTH, HEIGHT, { kernel: sharp.kernel.nearest })
  .png({ compressionLevel: 9 })
  .toFile(outPath);

console.log(`Generated pixel-art tileset ${outPath} (${WIDTH}x${HEIGHT}, logical ${LOGICAL_W}x${LOGICAL_H})`);
