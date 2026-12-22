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
// ROW 0 (0..7): ARENA_OASIS — bright warm golden desert sand (v6.0 HD)
// =========================================================================
// 0: Base golden sand
tiles.push(wrapTile(0, `
  <rect width="40" height="40" fill="#edd095"/>
  <path d="M0,13 Q10,8 20,13 Q30,18 40,12 L40,19 Q30,24 20,19 Q10,14 0,19 Z" fill="#e5c17d" opacity="0.72"/>
  <path d="M0,29 Q12,25 24,29 Q32,32 40,28 L40,33 Q32,37 24,34 Q12,30 0,34 Z" fill="#f5dfb0" opacity="0.65"/>
  <circle cx="9" cy="24" r="1.2" fill="#d3a860" opacity="0.7"/>
  <circle cx="31" cy="8" r="1.1" fill="#fff2cf" opacity="0.85"/>
  <circle cx="28" cy="26" r="1.0" fill="#d3a860" opacity="0.65"/>
`));

// 1: Sand sunlit wind-ripple variant A
tiles.push(wrapTile(1, `
  <rect width="40" height="40" fill="#edd095"/>
  <path d="M0,11 Q10,6 20,11 T40,11" fill="none" stroke="#f8e6bd" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M0,13 Q10,8 20,13 T40,13" fill="none" stroke="#cfa45c" stroke-width="1.6" stroke-linecap="round" opacity="0.68"/>
  <path d="M0,27 Q10,22 20,27 T40,27" fill="none" stroke="#f8e6bd" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M0,29 Q10,24 20,29 T40,29" fill="none" stroke="#d4aa62" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/>
`));

// 2: Sand smooth pebbles variant B
tiles.push(wrapTile(2, `
  <rect width="40" height="40" fill="#edd095"/>
  <path d="M4,12 Q16,7 28,12 Q34,15 40,13 L40,20 Q34,22 28,19 Q16,14 4,19 Z" fill="#e4be78" opacity="0.6"/>
  <ellipse cx="14" cy="27" rx="4.4" ry="2.7" fill="#c99f61" stroke="#855f32" stroke-width="1.1" opacity="0.9"/>
  <ellipse cx="13" cy="26" rx="2.2" ry="1.1" fill="#e8c88c" opacity="0.8"/>
  <ellipse cx="29" cy="14" rx="3.4" ry="2.1" fill="#d4ae72" stroke="#8d683b" stroke-width="1.0"/>
  <circle cx="28" cy="31" r="1.9" fill="#bd9254" opacity="0.85"/>
`));

// 3: Warm packed caravan trail
tiles.push(wrapTile(3, `
  <rect width="40" height="40" fill="#e2bc78"/>
  <rect x="0" y="2" width="40" height="5" fill="#d5aa64" opacity="0.72"/>
  <rect x="0" y="33" width="40" height="5" fill="#d5aa64" opacity="0.72"/>
  <path d="M3,15 L15,15 M23,15 L37,15 M7,25 L21,25 M27,25 L37,25" stroke="#b98b49" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
  <path d="M5,19 L35,19" stroke="#f6dfa8" stroke-width="1.4" stroke-linecap="round" opacity="0.55"/>
`));

// 4: Bright turquoise oasis shallow water
tiles.push(wrapTile(4, `
  <rect width="40" height="40" fill="#2cb5ac"/>
  <path d="M0,12 Q10,7 20,12 T40,12 L40,22 Q30,17 20,22 T0,22 Z" fill="#1b9e96" opacity="0.82"/>
  <path d="M3,8 Q11,4 19,8" fill="none" stroke="#99f6e4" stroke-width="2" stroke-linecap="round" opacity="0.88"/>
  <path d="M20,29 Q28,25 37,29" fill="none" stroke="#ccfbf1" stroke-width="1.9" stroke-linecap="round" opacity="0.82"/>
  <circle cx="11" cy="18" r="1.3" fill="#e6fffa" opacity="0.8"/>
  <circle cx="30" cy="10" r="1.1" fill="#e6fffa" opacity="0.85"/>
`));

// 5: Oasis quicksand swirl (warm amber)
tiles.push(wrapTile(5, `
  <rect width="40" height="40" fill="#d4a45c"/>
  <ellipse cx="20" cy="20" rx="16" ry="13" fill="#bf8d45" stroke="#784f1f" stroke-width="1.4"/>
  <ellipse cx="20" cy="20" rx="10" ry="8" fill="#a87532" stroke="#784f1f" stroke-width="1.2"/>
  <ellipse cx="20" cy="20" rx="4.5" ry="3.5" fill="#8f5f24" stroke="#664015" stroke-width="1.1"/>
`));

// 6: Oasis center sunlit carved stone
tiles.push(wrapTile(6, `
  <rect width="40" height="40" fill="#edd095"/>
  <rect x="13" y="0" width="14" height="40" fill="#cfa664" stroke="#7d592b" stroke-width="1.5"/>
  <line x1="13" y1="20" x2="27" y2="20" stroke="#7d592b" stroke-width="1.5"/>
  <rect x="16.5" y="6" width="7" height="8" rx="1.5" fill="#f5deb0" stroke="#8a622e" stroke-width="1.1"/>
  <rect x="16.5" y="26" width="7" height="8" rx="1.5" fill="#f5deb0" stroke="#8a622e" stroke-width="1.1"/>
`));

// 7: Oasis outer sunlit canyon berm
tiles.push(wrapTile(7, `
  <rect width="40" height="40" fill="#7c542e"/>
  <rect x="2" y="2" width="36" height="36" rx="5" fill="#9c6c3e" stroke="#59391c" stroke-width="2"/>
  <path d="M5,7 L35,7 L32,14 L8,14 Z" fill="#ba8853"/>
  <line x1="18" y1="14" x2="20" y2="34" stroke="#59391c" stroke-width="1.5" opacity="0.65"/>
`));

// =========================================================================
// ROW 1 (8..15): ARENA_CANYON — vibrant warm terracotta canyon (v6.0 HD)
// =========================================================================
// 8: Base warm terracotta clay
tiles.push(wrapTile(8, `
  <rect width="40" height="40" fill="#cf8a60"/>
  <path d="M0,14 Q14,9 26,15 Q34,19 40,14 L40,21 Q32,25 22,20 Q12,15 0,20 Z" fill="#c27a50" opacity="0.7"/>
  <path d="M4,29 Q18,25 34,30" fill="none" stroke="#e4a97d" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
`));

// 9: Stratified sunlit canyon dust variant A
tiles.push(wrapTile(9, `
  <rect width="40" height="40" fill="#cf8a60"/>
  <path d="M0,11 L14,8 L28,12 L40,9" fill="none" stroke="#e8b087" stroke-width="2.1"/>
  <path d="M0,26 L18,23 L30,28 L40,25" fill="none" stroke="#b36d46" stroke-width="1.8"/>
`));

// 10: Warm dry fissure variant B
tiles.push(wrapTile(10, `
  <rect width="40" height="40" fill="#cf8a60"/>
  <path d="M8,6 L16,15 L13,25 L22,34" fill="none" stroke="#7d4124" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.78"/>
  <path d="M16,15 L28,18 L33,13" fill="none" stroke="#7d4124" stroke-width="1.4" stroke-linecap="round" opacity="0.72"/>
  <polygon points="27,27 33,26 31,32" fill="#ba734c" stroke="#70391f" stroke-width="1.2"/>
`));

// 11: Packed redstone caravan lane
tiles.push(wrapTile(11, `
  <rect width="40" height="40" fill="#c0794e"/>
  <rect x="0" y="3" width="40" height="4" fill="#ab663d" opacity="0.7"/>
  <rect x="0" y="33" width="40" height="4" fill="#ab663d" opacity="0.7"/>
  <path d="M5,14 L15,14 M22,17 L35,17 M7,26 L20,26 M27,24 L36,24" stroke="#8f5130" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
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
// ROW 2 (16..23): ARENA_TEMPLE — warm sunlit golden sandstone (no dreary grey)
// =========================================================================
// 16: Golden sandstone flagstone
tiles.push(wrapTile(16, `
  <rect width="40" height="40" fill="#cfb07c"/>
  <rect x="1" y="1" width="18" height="18" rx="1.5" fill="#d9ba85" stroke="#997647" stroke-width="1.2"/>
  <rect x="21" y="1" width="18" height="18" rx="1.5" fill="#cfa96f" stroke="#997647" stroke-width="1.2"/>
  <rect x="1" y="21" width="18" height="18" rx="1.5" fill="#cfa96f" stroke="#997647" stroke-width="1.2"/>
  <rect x="21" y="21" width="18" height="18" rx="1.5" fill="#d9ba85" stroke="#997647" stroke-width="1.2"/>
  <path d="M3,4 L16,4 M23,24 L36,24" stroke="#f0d7a6" stroke-width="1.3" stroke-linecap="round" opacity="0.7"/>
`));

// 17: Sunlit weathered sandstone variant A
tiles.push(wrapTile(17, `
  <rect width="40" height="40" fill="#cfb07c"/>
  <rect x="1" y="1" width="38" height="18" rx="1.5" fill="#d6b681" stroke="#997647" stroke-width="1.2"/>
  <rect x="1" y="21" width="22" height="18" rx="1.5" fill="#caa46a" stroke="#997647" stroke-width="1.2"/>
  <rect x="25" y="21" width="14" height="18" rx="1.5" fill="#dcb986" stroke="#997647" stroke-width="1.2"/>
  <path d="M9,7 L15,12 L12,16" fill="none" stroke="#997647" stroke-width="1.1" opacity="0.65"/>
`));

// 18: Sandstone inlaid variant B
tiles.push(wrapTile(18, `
  <rect width="40" height="40" fill="#cfb07c"/>
  <rect x="1" y="1" width="38" height="38" rx="1.5" fill="#d2b079" stroke="#997647" stroke-width="1.2"/>
  <path d="M6,6 L18,17 L14,29 L24,36" fill="none" stroke="#997647" stroke-width="1.2" stroke-linecap="round" opacity="0.58"/>
  <path d="M18,17 L32,20" fill="none" stroke="#997647" stroke-width="1.0" stroke-linecap="round" opacity="0.52"/>
`));

// 19: Carved golden sun-glyph temple tile (caravan lane)
tiles.push(wrapTile(19, `
  <rect width="40" height="40" fill="#c79f65"/>
  <rect x="1" y="3" width="38" height="34" rx="2" fill="#d4ae72" stroke="#8d6634" stroke-width="1.2"/>
  <circle cx="20" cy="20" r="8" fill="#e6c481" stroke="#8d6634" stroke-width="1.2"/>
  <circle cx="20" cy="20" r="3.4" fill="#c79b52" stroke="#8d6634" stroke-width="1.0"/>
`));

// 20: Sunlit temple turquoise water channel
tiles.push(wrapTile(20, `
  <rect width="40" height="40" fill="#2ba8a2"/>
  <rect x="2" y="2" width="36" height="36" rx="2" fill="#2ba8a2" stroke="#1e7571" stroke-width="1.4"/>
  <path d="M4,14 Q12,9 20,14 T36,14" fill="none" stroke="#a7f3d0" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M4,27 Q14,22 22,27 T36,27" fill="none" stroke="#147a74" stroke-width="1.6" stroke-linecap="round"/>
`));

// 21: Temple warm sand swirl over stone
tiles.push(wrapTile(21, `
  <rect width="40" height="40" fill="#d2b079"/>
  <rect x="1" y="1" width="38" height="38" fill="none" stroke="#997647" stroke-width="1.2"/>
  <ellipse cx="20" cy="20" rx="15" ry="12" fill="#c19655" stroke="#805b2b" stroke-width="1.4"/>
  <ellipse cx="20" cy="20" rx="9" ry="7" fill="#ad8142" stroke="#805b2b" stroke-width="1.2"/>
  <ellipse cx="20" cy="20" rx="4" ry="3" fill="#946a30" stroke="#704d1f" stroke-width="1.1"/>
`));

// 22: Temple center sunlit runic line
tiles.push(wrapTile(22, `
  <rect width="40" height="40" fill="#cfb07c"/>
  <rect x="13" y="0" width="14" height="40" fill="#ba9052" stroke="#6e4f27" stroke-width="1.5"/>
  <rect x="16" y="4" width="8" height="12" rx="1" fill="#ebd091" stroke="#6e4f27" stroke-width="1.1"/>
  <rect x="16" y="24" width="8" height="12" rx="1" fill="#ebd091" stroke="#6e4f27" stroke-width="1.1"/>
`));

// 23: Temple outer warm carved wall border
tiles.push(wrapTile(23, `
  <rect width="40" height="40" fill="#684a2a"/>
  <rect x="2" y="2" width="36" height="36" rx="3" fill="#825f38" stroke="#4a331b" stroke-width="2"/>
  <rect x="5" y="5" width="30" height="9" rx="1" fill="#9e774a" stroke="#4a331b" stroke-width="1.2"/>
  <line x1="20" y1="14" x2="20" y2="36" stroke="#4a331b" stroke-width="1.5"/>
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

const outPath = path.resolve('public/assets/maps/desert_tileset.png');
await fs.mkdir(path.dirname(outPath), { recursive: true });
await sharp(Buffer.from(svg))
  .png({ compressionLevel: 9 })
  .toFile(outPath);

console.log(`Generated ${outPath} (${WIDTH}x${HEIGHT})`);
