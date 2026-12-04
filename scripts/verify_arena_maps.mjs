import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const REQUIRED_LAYERS = ['ground', 'terrainZones', 'props_decor', 'obstacles', 'spawns'];
const PRE_EXISTING_MIN_COUNT = 60;
const NEW_MAP_MANIFEST_ENTRIES = [
  'assets/maps/desert_tileset.png',
  'assets/maps/arena_oasis.json',
  'assets/maps/arena_canyon.json',
  'assets/maps/arena_temple.json',
];

async function loadArenaMapDataFromTs() {
  const tsPath = path.resolve('src/data/arenaMapData.ts');
  const source = await fs.readFile(tsPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const encoded = Buffer.from(transpiled.outputText, 'utf8').toString('base64');
  const mod = await import(`data:text/javascript;base64,${encoded}`);
  return mod;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`VERIFICATION FAILED: ${msg}`);
  }
}

function propsToMap(props = []) {
  const out = {};
  for (const p of props) {
    out[p.name] = p.value;
  }
  return out;
}

function parseXmlAttrs(attrString) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(attrString)) !== null) {
    attrs[m[1]] = m[2]
      .replace(/&quot;/g, '"')
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&');
  }
  return attrs;
}

function parseTmx(xmlText) {
  const mapMatch = xmlText.match(/<map\s+([^>]+)>/);
  assert(mapMatch, 'Missing <map> tag in TMX');
  const mapAttrs = parseXmlAttrs(mapMatch[1]);

  const layers = [];
  const layerOrGroupRe = /<(layer|objectgroup)\s+([^>]+)>([\s\S]*?)<\/\1>/g;
  let lgm;
  while ((lgm = layerOrGroupRe.exec(xmlText)) !== null) {
    const tag = lgm[1];
    const attrs = parseXmlAttrs(lgm[2]);
    const body = lgm[3];
    if (tag === 'layer') {
      const dataMatch = body.match(/<data\s+encoding="csv">\s*([\s\S]*?)\s*<\/data>/);
      assert(dataMatch, `Layer ${attrs.name} missing CSV data`);
      const nums = dataMatch[1]
        .split(/[\s,]+/)
        .filter((s) => s.length > 0)
        .map(Number);
      layers.push({ type: 'tilelayer', name: attrs.name, data: nums });
    } else {
      const objects = [];
      const objRe = /<object\s+([^>]+?)(?:\/>|>([\s\S]*?)<\/object>)/g;
      let om;
      while ((om = objRe.exec(body)) !== null) {
        const oAttrs = parseXmlAttrs(om[1]);
        const oBody = om[2] ?? '';
        const props = {};
        const propRe = /<property\s+([^>]+?)\/>/g;
        let pm;
        while ((pm = propRe.exec(oBody)) !== null) {
          const pAttrs = parseXmlAttrs(pm[1]);
          let val = pAttrs.value;
          if (pAttrs.type === 'int') val = parseInt(val, 10);
          else if (pAttrs.type === 'float') val = parseFloat(val);
          props[pAttrs.name] = val;
        }
        objects.push({
          name: oAttrs.name,
          type: oAttrs.type,
          x: Number(oAttrs.x),
          y: Number(oAttrs.y),
          width: oAttrs.width !== undefined ? Number(oAttrs.width) : 0,
          height: oAttrs.height !== undefined ? Number(oAttrs.height) : 0,
          point: oBody.includes('<point/>'),
          props,
        });
      }
      layers.push({ type: 'objectgroup', name: attrs.name, objects });
    }
  }

  return {
    width: Number(mapAttrs.width),
    height: Number(mapAttrs.height),
    tilewidth: Number(mapAttrs.tilewidth),
    tileheight: Number(mapAttrs.tileheight),
    layers,
  };
}

function verifyGroundSymmetry(data, width, height, label) {
  assert(data.length === width * height, `${label}: expected ${width * height} tiles, got ${data.length}`);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const left = data[r * width + c];
      const right = data[r * width + (width - 1 - c)];
      assert(left >= 1 && left <= 32, `${label}: out-of-range GID ${left} at (${c},${r})`);
      assert(left === right, `${label}: asymmetry at row=${r}, col=${c} (${left} != ${right})`);
    }
  }
}

function verifyMapAgainstSpec(parsedMap, spec, spawns, formatLabel) {
  assert(parsedMap.width === 32, `${formatLabel}: width=${parsedMap.width} !== 32`);
  assert(parsedMap.height === 18, `${formatLabel}: height=${parsedMap.height} !== 18`);
  assert(parsedMap.tilewidth === 40, `${formatLabel}: tilewidth=${parsedMap.tilewidth} !== 40`);
  assert(parsedMap.tileheight === 40, `${formatLabel}: tileheight=${parsedMap.tileheight} !== 40`);

  const layerNames = parsedMap.layers.map((l) => l.name);
  assert(
    JSON.stringify(layerNames) === JSON.stringify(REQUIRED_LAYERS),
    `${formatLabel}: layer order mismatch ${JSON.stringify(layerNames)}`
  );

  const groundLayer = parsedMap.layers[0];
  verifyGroundSymmetry(groundLayer.data, 32, 18, `${formatLabel}.ground`);

  const zonesLayer = parsedMap.layers[1];
  assert(
    zonesLayer.objects.length === spec.terrainZones.length,
    `${formatLabel}: terrainZones count=${zonesLayer.objects.length} !== ${spec.terrainZones.length}`
  );
  for (const ez of spec.terrainZones) {
    const az = zonesLayer.objects.find((o) => o.name === ez.id);
    assert(az, `${formatLabel}: missing terrainZone ${ez.id}`);
    assert(az.x === ez.x && az.y === ez.y && az.width === ez.width && az.height === ez.height,
      `${formatLabel}: terrainZone ${ez.id} rect mismatch`);
    assert(az.props.id === ez.id, `${formatLabel}: ${ez.id} prop.id mismatch`);
    assert(az.props.kind === ez.kind, `${formatLabel}: ${ez.id} prop.kind mismatch`);
    assert(Math.abs(Number(az.props.speedMult) - ez.speedMult) < 1e-6,
      `${formatLabel}: ${ez.id} speedMult=${az.props.speedMult} !== ${ez.speedMult}`);
  }

  const obstaclesLayer = parsedMap.layers[3];
  assert(
    obstaclesLayer.objects.length === spec.obstacles.length,
    `${formatLabel}: obstacles count=${obstaclesLayer.objects.length} !== ${spec.obstacles.length}`
  );
  for (const eo of spec.obstacles) {
    const ao = obstaclesLayer.objects.find((o) => o.name === eo.id);
    assert(ao, `${formatLabel}: missing obstacle ${eo.id}`);
    assert(ao.x === eo.x && ao.y === eo.y && ao.width === eo.width && ao.height === eo.height,
      `${formatLabel}: obstacle ${eo.id} rect mismatch`);
    assert(ao.props.id === eo.id, `${formatLabel}: ${eo.id} prop.id mismatch`);
    assert(ao.props.kind === eo.kind, `${formatLabel}: ${eo.id} prop.kind mismatch`);
  }

  const spawnsLayer = parsedMap.layers[4];
  assert(spawnsLayer.objects.length === 3, `${formatLabel}: spawns count=${spawnsLayer.objects.length} !== 3`);
  const ps = spawnsLayer.objects.find((o) => o.name === 'playerSpawn');
  const es = spawnsLayer.objects.find((o) => o.name === 'enemySpawn');
  const co = spawnsLayer.objects.find((o) => o.name === 'centralObjective');
  assert(ps && ps.point && ps.x === spawns.player.x && ps.y === spawns.player.y,
    `${formatLabel}: playerSpawn mismatch`);
  assert(es && es.point && es.x === spawns.enemy.x && es.y === spawns.enemy.y,
    `${formatLabel}: enemySpawn mismatch`);
  assert(co && co.point && co.x === spec.centralObjective.x && co.y === spec.centralObjective.y,
    `${formatLabel}: centralObjective point mismatch`);
  assert(co.props.kind === spec.centralObjective.kind, `${formatLabel}: centralObjective kind mismatch`);
  assert(Number(co.props.radius) === spec.centralObjective.radius, `${formatLabel}: centralObjective radius mismatch`);
}

function normalizeJsonMap(raw) {
  return {
    width: raw.width,
    height: raw.height,
    tilewidth: raw.tilewidth,
    tileheight: raw.tileheight,
    layers: raw.layers.map((l) =>
      l.type === 'tilelayer'
        ? { type: l.type, name: l.name, data: l.data }
        : {
            type: l.type,
            name: l.name,
            objects: l.objects.map((o) => ({
              name: o.name,
              type: o.type,
              x: o.x,
              y: o.y,
              width: o.width,
              height: o.height,
              point: Boolean(o.point),
              props: propsToMap(o.properties),
            })),
          }
    ),
  };
}

async function main() {
  const { ARENA_MAP_SPECS, PLAYER_SPAWN, ENEMY_SPAWN } = await loadArenaMapDataFromTs();
  const spawns = { player: PLAYER_SPAWN, enemy: ENEMY_SPAWN };
  const pairs = [
    { key: 'oasis', spec: ARENA_MAP_SPECS.ARENA_OASIS },
    { key: 'canyon', spec: ARENA_MAP_SPECS.ARENA_CANYON },
    { key: 'temple', spec: ARENA_MAP_SPECS.ARENA_TEMPLE },
  ];

  const reportRows = [];
  for (const { key, spec } of pairs) {
    const jsonPath = path.resolve(`public/assets/maps/arena_${key}.json`);
    const tmjPath = path.resolve(`maps/arena_${key}.tmj`);
    const tmxPath = path.resolve(`maps/arena_${key}.tmx`);

    const jsonDoc = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
    const tmjDoc = JSON.parse(await fs.readFile(tmjPath, 'utf8'));
    const tmxDoc = parseTmx(await fs.readFile(tmxPath, 'utf8'));

    verifyMapAgainstSpec(normalizeJsonMap(jsonDoc), spec, spawns, `arena_${key}.json`);
    verifyMapAgainstSpec(normalizeJsonMap(tmjDoc), spec, spawns, `arena_${key}.tmj`);
    verifyMapAgainstSpec(tmxDoc, spec, spawns, `arena_${key}.tmx`);

    reportRows.push({
      id: spec.id,
      file: `arena_${key}.json`,
      width: jsonDoc.width,
      height: jsonDoc.height,
      tilewidth: jsonDoc.tilewidth,
      tileheight: jsonDoc.tileheight,
      obstacles: jsonDoc.layers[3].objects.length,
      terrainZones: jsonDoc.layers[1].objects.length,
      objective: `${spec.centralObjective.kind} (r=${spec.centralObjective.radius})`,
    });
  }

  // Verify manifest.json
  const manifest = JSON.parse(await fs.readFile(path.resolve('public/assets/manifest.json'), 'utf8'));
  const unique = new Set(manifest.available);
  assert(unique.size === manifest.available.length, 'manifest.available contains duplicates');
  assert(
    manifest.available.length >= PRE_EXISTING_MIN_COUNT + NEW_MAP_MANIFEST_ENTRIES.length,
    `manifest.available length ${manifest.available.length} < expected ${PRE_EXISTING_MIN_COUNT + NEW_MAP_MANIFEST_ENTRIES.length}`
  );
  for (const entry of NEW_MAP_MANIFEST_ENTRIES) {
    assert(unique.has(entry), `manifest missing ${entry}`);
  }
  for (const rel of manifest.available) {
    const full = path.resolve('public', rel);
    await fs.access(full);
  }

  console.log('ALL ARENA MAPS & MANIFEST VERIFIED 100% AGAINST src/data/arenaMapData.ts:');
  console.table(reportRows);
  console.log(`Manifest verified: ${manifest.available.length} unique entries, all files present on disk.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
