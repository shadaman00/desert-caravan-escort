import fs from 'node:fs/promises';
import path from 'node:path';

const WIDTH = 32;
const HEIGHT = 18;
const TILE_SIZE = 40;

const ARENAS = [
  {
    key: 'oasis',
    backgroundColor: '#78502a',
    groundTiles: {
      base: [0, 1, 2],
      trail: 3,
      water: 4,
      quicksand: 5,
      center: 6,
      border: 7,
      decor: [24, 25, 26, 27],
    },
    centralObjective: {
      kind: 'MIRAGE_SPRING',
      label: '신기루 샘물',
      x: 640,
      y: 360,
      radius: 70,
    },
    obstacles: [
      { id: 'oasis_palm_nw', kind: 'PALM_CLUSTER', x: 320, y: 170, width: 64, height: 64 },
      { id: 'oasis_palm_ne', kind: 'PALM_CLUSTER', x: 896, y: 170, width: 64, height: 64 },
      { id: 'oasis_palm_sw', kind: 'PALM_CLUSTER', x: 320, y: 486, width: 64, height: 64 },
      { id: 'oasis_palm_se', kind: 'PALM_CLUSTER', x: 896, y: 486, width: 64, height: 64 },
      { id: 'oasis_rock_nw', kind: 'CANYON_ROCK', x: 500, y: 130, width: 48, height: 48 },
      { id: 'oasis_rock_ne', kind: 'CANYON_ROCK', x: 732, y: 130, width: 48, height: 48 },
      { id: 'oasis_rock_sw', kind: 'CANYON_ROCK', x: 500, y: 542, width: 48, height: 48 },
      { id: 'oasis_rock_se', kind: 'CANYON_ROCK', x: 732, y: 542, width: 48, height: 48 },
    ],
    terrainZones: [
      { id: 'oasis_stream_center', kind: 'WATER_STREAM', x: 560, y: 120, width: 160, height: 480, speedMult: 1.15 },
      { id: 'oasis_sand_nw', kind: 'QUICKSAND', x: 390, y: 250, width: 84, height: 76, speedMult: 0.65 },
      { id: 'oasis_sand_ne', kind: 'QUICKSAND', x: 806, y: 250, width: 84, height: 76, speedMult: 0.65 },
      { id: 'oasis_sand_sw', kind: 'QUICKSAND', x: 390, y: 394, width: 84, height: 76, speedMult: 0.65 },
      { id: 'oasis_sand_se', kind: 'QUICKSAND', x: 806, y: 394, width: 84, height: 76, speedMult: 0.65 },
    ],
  },
  {
    key: 'canyon',
    backgroundColor: '#5d2b18',
    groundTiles: {
      base: [8, 9, 10],
      trail: 11,
      water: 12,
      quicksand: 13,
      center: 14,
      border: 15,
      decor: [24, 25, 28, 29],
    },
    centralObjective: {
      kind: 'SOLAR_CORE',
      label: '태양 코어',
      x: 640,
      y: 360,
      radius: 65,
    },
    obstacles: [
      { id: 'canyon_wall_nw', kind: 'CANYON_ROCK', x: 420, y: 156, width: 60, height: 112 },
      { id: 'canyon_wall_ne', kind: 'CANYON_ROCK', x: 800, y: 156, width: 60, height: 112 },
      { id: 'canyon_wall_sw', kind: 'CANYON_ROCK', x: 420, y: 452, width: 60, height: 112 },
      { id: 'canyon_wall_se', kind: 'CANYON_ROCK', x: 800, y: 452, width: 60, height: 112 },
      { id: 'canyon_boulder_nw', kind: 'CANYON_ROCK', x: 268, y: 96, width: 56, height: 56 },
      { id: 'canyon_boulder_ne', kind: 'CANYON_ROCK', x: 956, y: 96, width: 56, height: 56 },
      { id: 'canyon_boulder_sw', kind: 'CANYON_ROCK', x: 268, y: 568, width: 56, height: 56 },
      { id: 'canyon_boulder_se', kind: 'CANYON_ROCK', x: 956, y: 568, width: 56, height: 56 },
    ],
    terrainZones: [
      { id: 'canyon_quick_n1', kind: 'QUICKSAND', x: 520, y: 196, width: 90, height: 68, speedMult: 0.65 },
      { id: 'canyon_quick_n2', kind: 'QUICKSAND', x: 670, y: 196, width: 90, height: 68, speedMult: 0.65 },
      { id: 'canyon_quick_s1', kind: 'QUICKSAND', x: 520, y: 456, width: 90, height: 68, speedMult: 0.65 },
      { id: 'canyon_quick_s2', kind: 'QUICKSAND', x: 670, y: 456, width: 90, height: 68, speedMult: 0.65 },
    ],
  },
  {
    key: 'temple',
    backgroundColor: '#3e352a',
    groundTiles: {
      base: [16, 17, 18],
      trail: 19,
      water: 20,
      quicksand: 21,
      center: 22,
      border: 23,
      decor: [25, 29, 30, 31],
    },
    centralObjective: {
      kind: 'ANCIENT_ALTAR',
      label: '고대 제단',
      x: 640,
      y: 360,
      radius: 72,
    },
    obstacles: [
      { id: 'temple_pillar_nw', kind: 'TEMPLE_PILLAR', x: 350, y: 170, width: 64, height: 64 },
      { id: 'temple_pillar_ne', kind: 'TEMPLE_PILLAR', x: 866, y: 170, width: 64, height: 64 },
      { id: 'temple_pillar_sw', kind: 'TEMPLE_PILLAR', x: 350, y: 486, width: 64, height: 64 },
      { id: 'temple_pillar_se', kind: 'TEMPLE_PILLAR', x: 866, y: 486, width: 64, height: 64 },
      { id: 'temple_inner_nw', kind: 'TEMPLE_PILLAR', x: 510, y: 230, width: 52, height: 52 },
      { id: 'temple_inner_ne', kind: 'TEMPLE_PILLAR', x: 718, y: 230, width: 52, height: 52 },
      { id: 'temple_inner_sw', kind: 'TEMPLE_PILLAR', x: 510, y: 438, width: 52, height: 52 },
      { id: 'temple_inner_se', kind: 'TEMPLE_PILLAR', x: 718, y: 438, width: 52, height: 52 },
    ],
    terrainZones: [
      { id: 'temple_quick_top', kind: 'QUICKSAND', x: 580, y: 86, width: 120, height: 70, speedMult: 0.65 },
      { id: 'temple_quick_bot', kind: 'QUICKSAND', x: 580, y: 564, width: 120, height: 70, speedMult: 0.65 },
      { id: 'temple_stream_w', kind: 'WATER_STREAM', x: 240, y: 310, width: 100, height: 100, speedMult: 1.15 },
      { id: 'temple_stream_e', kind: 'WATER_STREAM', x: 940, y: 310, width: 100, height: 100, speedMult: 1.15 },
    ],
  },
];

function pointInRect(px, py, rect) {
  return px > rect.x && px < rect.x + rect.width && py > rect.y && py < rect.y + rect.height;
}

function tileIntersectsRect(col, row, rect) {
  const tx = col * TILE_SIZE;
  const ty = row * TILE_SIZE;
  return (
    tx < rect.x + rect.width &&
    tx + TILE_SIZE > rect.x &&
    ty < rect.y + rect.height &&
    ty + TILE_SIZE > rect.y
  );
}

function buildLayerArrays(arena) {
  const groundData = new Array(WIDTH * HEIGHT);
  const decorData = new Array(WIDTH * HEIGHT);

  for (let row = 0; row < HEIGHT; row++) {
    for (let col = 0; col < WIDTH; col++) {
      const idx = row * WIDTH + col;
      const mc = Math.min(col, WIDTH - 1 - col);
      const cx = col * TILE_SIZE + TILE_SIZE / 2;
      const cy = row * TILE_SIZE + TILE_SIZE / 2;

      let localGroundId;
      if (row === 0 || row === HEIGHT - 1 || col === 0 || col === WIDTH - 1) {
        localGroundId = arena.groundTiles.border;
      } else if (col === 15 || col === 16) {
        localGroundId = arena.groundTiles.center;
      } else {
        const zone = arena.terrainZones.find((z) => pointInRect(cx, cy, z));
        if (zone) {
          localGroundId =
            zone.kind === 'WATER_STREAM' ? arena.groundTiles.water : arena.groundTiles.quicksand;
        } else if (row === 8 || row === 9) {
          localGroundId = arena.groundTiles.trail;
        } else {
          const hash = (mc * 7 + row * 13) % 11;
          if (hash === 0) localGroundId = arena.groundTiles.base[1];
          else if (hash === 1) localGroundId = arena.groundTiles.base[2];
          else localGroundId = arena.groundTiles.base[0];
        }
      }
      groundData[idx] = localGroundId + 1; // GID = localId + firstgid (1)

      let decorGid = 0;
      if (
        row >= 2 &&
        row <= HEIGHT - 3 &&
        col >= 2 &&
        col <= WIDTH - 3 &&
        col !== 15 &&
        col !== 16 &&
        row !== 8 &&
        row !== 9
      ) {
        const onObstacle = arena.obstacles.some((o) => tileIntersectsRect(col, row, o));
        const onZone = arena.terrainZones.some((z) => tileIntersectsRect(col, row, z));
        const nearSpawn =
          (Math.abs(cx - 180) <= 60 && Math.abs(cy - 360) <= 60) ||
          (Math.abs(cx - 1100) <= 60 && Math.abs(cy - 360) <= 60) ||
          (Math.abs(cx - 640) <= 80 && Math.abs(cy - 360) <= 80);

        if (!onObstacle && !onZone && !nearSpawn) {
          const dh = (mc * 17 + row * 23) % 19;
          if (dh === 3 || dh === 11) {
            const palette = arena.groundTiles.decor;
            decorGid = palette[(mc + row) % palette.length] + 1;
          }
        }
      }
      decorData[idx] = decorGid;
    }
  }

  return { groundData, decorData };
}

function buildMapDocument(arena, tilesetEntry) {
  const { groundData, decorData } = buildLayerArrays(arena);
  let nextObjectId = 1;

  const terrainZoneObjects = arena.terrainZones.map((z) => ({
    height: z.height,
    id: nextObjectId++,
    name: z.id,
    properties: [
      { name: 'id', type: 'string', value: z.id },
      { name: 'kind', type: 'string', value: z.kind },
      { name: 'speedMult', type: 'float', value: z.speedMult },
    ],
    rotation: 0,
    type: z.kind,
    visible: true,
    width: z.width,
    x: z.x,
    y: z.y,
  }));

  const obstacleObjects = arena.obstacles.map((o) => ({
    height: o.height,
    id: nextObjectId++,
    name: o.id,
    properties: [
      { name: 'id', type: 'string', value: o.id },
      { name: 'kind', type: 'string', value: o.kind },
    ],
    rotation: 0,
    type: o.kind,
    visible: true,
    width: o.width,
    x: o.x,
    y: o.y,
  }));

  const spawnObjects = [
    {
      height: 0,
      id: nextObjectId++,
      name: 'playerSpawn',
      point: true,
      properties: [{ name: 'team', type: 'string', value: 'player' }],
      rotation: 0,
      type: 'SPAWN',
      visible: true,
      width: 0,
      x: 180,
      y: 360,
    },
    {
      height: 0,
      id: nextObjectId++,
      name: 'enemySpawn',
      point: true,
      properties: [{ name: 'team', type: 'string', value: 'enemy' }],
      rotation: 0,
      type: 'SPAWN',
      visible: true,
      width: 0,
      x: 1100,
      y: 360,
    },
    {
      height: 0,
      id: nextObjectId++,
      name: 'centralObjective',
      point: true,
      properties: [
        { name: 'kind', type: 'string', value: arena.centralObjective.kind },
        { name: 'radius', type: 'int', value: arena.centralObjective.radius },
        { name: 'label', type: 'string', value: arena.centralObjective.label },
      ],
      rotation: 0,
      type: arena.centralObjective.kind,
      visible: true,
      width: 0,
      x: arena.centralObjective.x,
      y: arena.centralObjective.y,
    },
  ];

  return {
    backgroundcolor: arena.backgroundColor,
    compressionlevel: -1,
    height: HEIGHT,
    infinite: false,
    layers: [
      {
        data: groundData,
        height: HEIGHT,
        id: 1,
        name: 'ground',
        opacity: 1,
        type: 'tilelayer',
        visible: true,
        width: WIDTH,
        x: 0,
        y: 0,
      },
      {
        draworder: 'topdown',
        id: 2,
        name: 'terrainZones',
        objects: terrainZoneObjects,
        opacity: 1,
        type: 'objectgroup',
        visible: true,
        x: 0,
        y: 0,
      },
      {
        data: decorData,
        height: HEIGHT,
        id: 3,
        name: 'props_decor',
        opacity: 1,
        type: 'tilelayer',
        visible: true,
        width: WIDTH,
        x: 0,
        y: 0,
      },
      {
        draworder: 'topdown',
        id: 4,
        name: 'obstacles',
        objects: obstacleObjects,
        opacity: 1,
        type: 'objectgroup',
        visible: true,
        x: 0,
        y: 0,
      },
      {
        draworder: 'topdown',
        id: 5,
        name: 'spawns',
        objects: spawnObjects,
        opacity: 1,
        type: 'objectgroup',
        visible: true,
        x: 0,
        y: 0,
      },
    ],
    nextlayerid: 6,
    nextobjectid: nextObjectId,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.12.2',
    tileheight: TILE_SIZE,
    tilesets: [tilesetEntry],
    tilewidth: TILE_SIZE,
    type: 'map',
    version: '1.10',
    width: WIDTH,
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCsv(data, width, height) {
  const rows = [];
  for (let r = 0; r < height; r++) {
    rows.push(data.slice(r * width, (r + 1) * width).join(','));
  }
  return rows.join(',\n');
}

function renderPropertiesXml(properties, indent) {
  if (!properties || properties.length === 0) return '';
  const inner = properties
    .map((p) => {
      const typeAttr = p.type && p.type !== 'string' ? ` type="${escapeXml(p.type)}"` : '';
      return `${indent}  <property name="${escapeXml(p.name)}"${typeAttr} value="${escapeXml(p.value)}"/>`;
    })
    .join('\n');
  return `${indent}<properties>\n${inner}\n${indent}</properties>`;
}

function renderTmx(mapDoc) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<map version="1.10" tiledversion="1.12.2" orientation="orthogonal" renderorder="right-down" width="${mapDoc.width}" height="${mapDoc.height}" tilewidth="${mapDoc.tilewidth}" tileheight="${mapDoc.tileheight}" infinite="0" backgroundcolor="${escapeXml(mapDoc.backgroundcolor)}" nextlayerid="${mapDoc.nextlayerid}" nextobjectid="${mapDoc.nextobjectid}">`,
    ' <tileset firstgid="1" source="desert_tileset.tsx"/>',
  ];

  for (const layer of mapDoc.layers) {
    if (layer.type === 'tilelayer') {
      lines.push(
        ` <layer id="${layer.id}" name="${escapeXml(layer.name)}" width="${layer.width}" height="${layer.height}">`
      );
      lines.push('  <data encoding="csv">');
      lines.push(formatCsv(layer.data, layer.width, layer.height));
      lines.push('</data>');
      lines.push(' </layer>');
    } else if (layer.type === 'objectgroup') {
      lines.push(` <objectgroup id="${layer.id}" name="${escapeXml(layer.name)}">`);
      for (const obj of layer.objects) {
        const attrs = [
          `id="${obj.id}"`,
          `name="${escapeXml(obj.name)}"`,
          `type="${escapeXml(obj.type)}"`,
          `x="${obj.x}"`,
          `y="${obj.y}"`,
        ];
        if (!obj.point) {
          attrs.push(`width="${obj.width}"`, `height="${obj.height}"`);
        }
        const propsXml = renderPropertiesXml(obj.properties, '   ');
        if (obj.point || propsXml) {
          lines.push(`  <object ${attrs.join(' ')}>`);
          if (propsXml) lines.push(propsXml);
          if (obj.point) lines.push('   <point/>');
          lines.push('  </object>');
        } else {
          lines.push(`  <object ${attrs.join(' ')}/>`);
        }
      }
      lines.push(' </objectgroup>');
    }
  }

  lines.push('</map>');
  return lines.join('\n') + '\n';
}

async function main() {
  await fs.mkdir(path.resolve('maps'), { recursive: true });
  await fs.mkdir(path.resolve('public/assets/maps'), { recursive: true });

  // 1. Write maps/desert_tileset.tsj & maps/desert_tileset.tsx
  const tsj = {
    columns: 8,
    image: '../public/assets/maps/desert_tileset.png',
    imageheight: 160,
    imagewidth: 320,
    margin: 0,
    name: 'desert_tileset',
    spacing: 0,
    tilecount: 32,
    tiledversion: '1.12.2',
    tileheight: 40,
    tilewidth: 40,
    type: 'tileset',
    version: '1.10',
  };
  await fs.writeFile(
    path.resolve('maps/desert_tileset.tsj'),
    JSON.stringify(tsj, null, 2) + '\n',
    'utf8'
  );

  const tsx = `<?xml version="1.0" encoding="UTF-8"?>
<tileset version="1.10" tiledversion="1.12.2" name="desert_tileset" tilewidth="40" tileheight="40" tilecount="32" columns="8">
 <image source="../public/assets/maps/desert_tileset.png" width="320" height="160"/>
</tileset>
`;
  await fs.writeFile(path.resolve('maps/desert_tileset.tsx'), tsx, 'utf8');

  // 2. Write maps/arena_*.tmj, maps/arena_*.tmx, and public/assets/maps/arena_*.json
  const embeddedTileset = {
    columns: 8,
    firstgid: 1,
    image: 'desert_tileset.png',
    imageheight: 160,
    imagewidth: 320,
    margin: 0,
    name: 'desert_tileset',
    spacing: 0,
    tilecount: 32,
    tileheight: 40,
    tilewidth: 40,
  };

  for (const arena of ARENAS) {
    const tmjDoc = buildMapDocument(arena, { firstgid: 1, source: 'desert_tileset.tsj' });
    const runtimeJsonDoc = buildMapDocument(arena, embeddedTileset);
    const tmxXml = renderTmx(tmjDoc);

    await fs.writeFile(
      path.resolve(`maps/arena_${arena.key}.tmj`),
      JSON.stringify(tmjDoc, null, 2) + '\n',
      'utf8'
    );
    await fs.writeFile(
      path.resolve(`maps/arena_${arena.key}.tmx`),
      tmxXml,
      'utf8'
    );
    await fs.writeFile(
      path.resolve(`public/assets/maps/arena_${arena.key}.json`),
      JSON.stringify(runtimeJsonDoc, null, 2) + '\n',
      'utf8'
    );

    console.log(
      `Built arena_${arena.key}: .tmj, .tmx, .json (obstacles=${arena.obstacles.length}, terrainZones=${arena.terrainZones.length})`
    );
  }

  // 3. Update public/assets/manifest.json (deduplicate-append, preserving all existing entries)
  const manifestPath = path.resolve('public/assets/manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const toAdd = [
    'assets/maps/desert_tileset.png',
    'assets/maps/arena_oasis.json',
    'assets/maps/arena_canyon.json',
    'assets/maps/arena_temple.json',
  ];
  const seen = new Set(manifest.available);
  for (const item of toAdd) {
    if (!seen.has(item)) {
      manifest.available.push(item);
      seen.add(item);
    }
  }
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Updated manifest.json: ${manifest.available.length} total entries`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
