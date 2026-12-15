#!/usr/bin/env node
/**
 * Generates high-craft 2.5D quarter-view obstacle sprites (128x128 PNGs)
 * with bright top-left sunlit planes, dark front cliff faces, dark outlines (#1c1412),
 * and embedded desert sand skirts at the bottom edge.
 * Appends `assets/props/*.png` to `public/assets/manifest.json` without removing existing entries.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'props');
const MANIFEST_PATH = path.join(ROOT, 'public', 'assets', 'manifest.json');

const CANYON_ROCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <!-- Embedded sand accumulation skirt at base -->
  <ellipse cx="64" cy="110" rx="54" ry="13" fill="#c28e54" opacity="0.88"/>
  <ellipse cx="64" cy="107" rx="46" ry="9" fill="#d9aa6f" opacity="0.72"/>
  <!-- Shaded front cliff face -->
  <path d="M16 54 L24 104 L48 113 L88 111 L110 99 L112 52 Z" fill="#5e321f" stroke="#1c1412" stroke-width="4" stroke-linejoin="round"/>
  <!-- Cliff strata layers & crevices -->
  <path d="M22 76 L50 85 L84 82 L108 72 L109 86 L84 96 L48 98 L24 89 Z" fill="#462214" opacity="0.85"/>
  <path d="M46 58 L44 111" stroke="#2c130a" stroke-width="3" stroke-linecap="round"/>
  <path d="M84 56 L87 109" stroke="#2c130a" stroke-width="3" stroke-linecap="round"/>
  <path d="M64 68 L62 96" stroke="#7c432b" stroke-width="2.5" stroke-linecap="round"/>
  <!-- Bright top-left sunlit plateau -->
  <path d="M14 54 L30 22 L66 15 L100 24 L114 48 L88 64 L44 66 Z" fill="#b4693f" stroke="#1c1412" stroke-width="4" stroke-linejoin="round"/>
  <path d="M20 50 L34 26 L65 20 L92 27 L80 49 L45 55 Z" fill="#d88f5c"/>
  <path d="M35 28 L64 22 L82 28 L66 40 L40 42 Z" fill="#f0b682" opacity="0.82"/>
  <!-- Top rock crack & pebble -->
  <path d="M52 28 L60 44 L74 48" fill="none" stroke="#6a361f" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="32" cy="105" rx="9" ry="5" fill="#8b5132" stroke="#1c1412" stroke-width="2.5"/>
  <ellipse cx="96" cy="103" rx="11" ry="5.5" fill="#774126" stroke="#1c1412" stroke-width="2.5"/>
</svg>`;

const TEMPLE_PILLAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <!-- Sand drift around plinth -->
  <ellipse cx="64" cy="112" rx="48" ry="12" fill="#c99659" opacity="0.9"/>
  <!-- Base plinth (2.5D sandstone block) -->
  <path d="M26 90 L26 108 L64 116 L102 108 L102 90 Z" fill="#6d563c" stroke="#1c1412" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M24 88 L64 80 L104 88 L64 96 Z" fill="#b8986b" stroke="#1c1412" stroke-width="3.5" stroke-linejoin="round"/>
  <!-- Cylindrical fluted column shaft (left lit, right shaded) -->
  <rect x="38" y="34" width="52" height="58" rx="4" fill="#9a7c54" stroke="#1c1412" stroke-width="3.5"/>
  <rect x="41" y="36" width="18" height="54" fill="#c4a373"/>
  <rect x="66" y="36" width="21" height="54" fill="#6b5237"/>
  <!-- Column flutes & gold ring -->
  <line x1="49" y1="40" x2="49" y2="86" stroke="#584129" stroke-width="2.5"/>
  <line x1="63" y1="40" x2="63" y2="86" stroke="#47331f" stroke-width="2.5"/>
  <line x1="77" y1="40" x2="77" y2="86" stroke="#362516" stroke-width="2.5"/>
  <rect x="36" y="74" width="56" height="6" fill="#d9a530" stroke="#1c1412" stroke-width="2"/>
  <!-- Top capital & solar rune top face -->
  <path d="M26 30 L32 42 L96 42 L102 30 Z" fill="#8b6d46" stroke="#1c1412" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M24 24 L64 14 L104 24 L64 34 Z" fill="#dfbe88" stroke="#1c1412" stroke-width="3.5" stroke-linejoin="round"/>
  <ellipse cx="64" cy="24" rx="14" ry="5" fill="#facc15" stroke="#78350f" stroke-width="2"/>
  <circle cx="64" cy="24" r="3" fill="#fef08a"/>
</svg>`;

const PALM_CLUSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <!-- Oasis rock mound & lush moss skirt -->
  <ellipse cx="64" cy="110" rx="44" ry="12" fill="#b9864c" opacity="0.86"/>
  <path d="M32 104 Q64 88 96 104 Q64 116 32 104 Z" fill="#6b4e34" stroke="#1c1412" stroke-width="3"/>
  <!-- Dual curved palm trunks -->
  <path d="M56 102 Q48 76 44 48 L52 46 Q57 74 65 102 Z" fill="#8c5832" stroke="#1c1412" stroke-width="3" stroke-linejoin="round"/>
  <path d="M70 104 Q78 78 82 52 L74 50 Q70 76 62 104 Z" fill="#734525" stroke="#1c1412" stroke-width="3" stroke-linejoin="round"/>
  <!-- Trunk bark rings -->
  <path d="M49 84 L58 83 M47 70 L56 69 M46 57 L54 56" stroke="#4a2a15" stroke-width="2.2"/>
  <path d="M68 86 L76 85 M70 72 L79 71 M73 59 L81 58" stroke="#4a2a15" stroke-width="2.2"/>
  <!-- Back dark emerald palm fronds -->
  <path d="M48 48 Q20 34 12 52 Q28 48 48 54 Z" fill="#14532d" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M78 52 Q108 38 116 58 Q98 52 78 56 Z" fill="#14532d" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M62 46 Q58 14 40 12 Q52 26 56 48 Z" fill="#166534" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M66 48 Q84 18 98 20 Q82 32 72 50 Z" fill="#166534" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <!-- Foreground sunlit fronds (top-left light source) -->
  <path d="M50 48 Q16 56 14 78 Q30 62 52 54 Z" fill="#22c55e" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M74 52 Q104 62 110 82 Q92 66 72 58 Z" fill="#16a34a" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M48 44 Q32 22 18 28 Q36 34 48 48 Z" fill="#4ade80" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M76 48 Q94 28 110 34 Q90 42 74 52 Z" fill="#22c55e" stroke="#1c1412" stroke-width="2.8" stroke-linejoin="round"/>
  <!-- Coconuts cluster -->
  <circle cx="48" cy="52" r="4.5" fill="#5c3418" stroke="#1c1412" stroke-width="2"/>
  <circle cx="75" cy="54" r="4.5" fill="#5c3418" stroke="#1c1412" stroke-width="2"/>
</svg>`;

const PROPS = [
  { file: 'prop_canyon_rock.png', svg: CANYON_ROCK_SVG },
  { file: 'prop_temple_pillar.png', svg: TEMPLE_PILLAR_SVG },
  { file: 'prop_palm_cluster.png', svg: PALM_CLUSTER_SVG },
];

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  for (const prop of PROPS) {
    const outPath = path.join(OUT_DIR, prop.file);
    await sharp(Buffer.from(prop.svg), { density: 144 })
      .resize(128, 128)
      .png({ compressionLevel: 9 })
      .toFile(outPath);
  }

  const manifestRaw = await fs.readFile(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const avail = Array.isArray(manifest.available) ? [...manifest.available] : [];
  for (const prop of PROPS) {
    const rel = `assets/props/${prop.file}`;
    if (!avail.includes(rel)) {
      avail.push(rel);
    }
  }
  manifest.available = avail;
  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(
    JSON.stringify({
      generatedProps: PROPS.map((p) => `assets/props/${p.file}`),
      manifestCount: manifest.available.length,
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
