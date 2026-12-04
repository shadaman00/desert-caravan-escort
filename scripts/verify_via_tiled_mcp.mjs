import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const PROJECT_DIR = 'D:/0MY/SOURCE/2D-Mobile';
const TILED_MCP_ENTRY = 'C:/Users/Lim Ki Yong/mcp-servers/TiledMCP/dist/index.js';
const SCRATCH_DIR = 'C:/Users/Lim Ki Yong/.gemini/antigravity/brain/2b656665-5ec7-47a5-af6b-5f73c977e580/scratch';

const EXPECTED = [
  { key: 'oasis', expectedObjectCount: 5 + 8 + 3 },
  { key: 'canyon', expectedObjectCount: 4 + 8 + 3 },
  { key: 'temple', expectedObjectCount: 4 + 8 + 3 },
];

class McpClient {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
  }

  start() {
    this.proc = spawn(
      process.execPath,
      [TILED_MCP_ENTRY, '--project-dir', PROJECT_DIR],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          TILED_CLI_PATH: 'C:/Program Files/Tiled/tiled.exe',
          TILED_RASTERIZER_PATH: 'C:/Program Files/Tiled/tmxrasterizer.exe',
          QT_QPA_PLATFORM: 'windows',
        },
      }
    );

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      }
    });

    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (chunk) => {
      process.stderr.write(`[TiledMCP stderr] ${chunk}`);
    });
  }

  request(method, params) {
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(payload);
    });
  }

  notify(method, params) {
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  async init() {
    this.start();
    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'arena-map-verifier', version: '1.0.0' },
    });
    this.notify('notifications/initialized', {});
  }

  async callTool(name, args) {
    const res = await this.request('tools/call', { name, arguments: args });
    const structured = res?.structuredContent?.result ?? res?.structuredContent ?? null;
    if (res?.isError || structured?.ok === false || structured?.error) {
      throw new Error(`Tool ${name} failed: ${JSON.stringify(structured ?? res, null, 2)}`);
    }
    return { structured, content: res?.content ?? [] };
  }

  close() {
    if (this.proc) {
      this.proc.stdin.end();
      this.proc.kill();
    }
  }
}

async function main() {
  await fs.mkdir(SCRATCH_DIR, { recursive: true });
  const client = new McpClient();
  try {
    await client.init();

    for (const item of EXPECTED) {
      const mapPath = `maps/arena_${item.key}.tmj`;

      const summary = (await client.callTool('tiled_get_map_summary', { mapPath })).structured;
      const layerNames = summary.layers.map((l) => l.name);
      const expectedLayers = ['ground', 'terrainZones', 'props_decor', 'obstacles', 'spawns'];
      if (JSON.stringify(layerNames) !== JSON.stringify(expectedLayers)) {
        throw new Error(`${mapPath}: unexpected layers ${JSON.stringify(layerNames)}`);
      }
      if (summary.width !== 32 || summary.height !== 18 || summary.tileWidth !== 40 || summary.tileHeight !== 40) {
        throw new Error(`${mapPath}: unexpected dimensions ${JSON.stringify(summary)}`);
      }

      const validation = (await client.callTool('tiled_validate', { mapPath })).structured;
      if (validation.valid === false || (validation.errors && validation.errors.length > 0)) {
        throw new Error(`${mapPath} validation errors: ${JSON.stringify(validation, null, 2)}`);
      }

      const objRes = (await client.callTool('tiled_list_objects', { mapPath, limit: 1000 })).structured;
      const count = objRes.objects.length;
      if (count !== item.expectedObjectCount) {
        throw new Error(`${mapPath}: expected ${item.expectedObjectCount} objects, got ${count}`);
      }

      const renderRes = await client.callTool('tiled_render_map', { mapPath });
      const imgBlock = renderRes.content.find((c) => c.type === 'image');
      if (!imgBlock?.data) {
        throw new Error(`${mapPath}: tiled_render_map returned no image block`);
      }
      const outPng = path.join(SCRATCH_DIR, `preview_${item.key}.png`);
      await fs.writeFile(outPng, Buffer.from(imgBlock.data, 'base64'));
      console.log(`PASS TiledMCP [${mapPath}]: layers=${layerNames.join(',')}, objects=${count}, valid=${validation.valid ?? true}, preview=${outPng}`);
    }
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
