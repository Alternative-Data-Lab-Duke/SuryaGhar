import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const local = name => fileURLToPath(new URL(name, import.meta.url));
const plan = JSON.parse(readFileSync(local('tile_plan.json'), 'utf8'));
const checkpoint = local('tile_results.jsonl');
const archive = execFileSync('tar', ['-xOf', local('../LGD_Districts.geojsonl.7z'), 'LGD_Districts.geojsonl'], {
  encoding: 'utf8', maxBuffer: 150e6
});
const shapes = new Map();
const codesByTile = new Map(plan.tiles.map(tile => [tile, []]));
for (const { code, tiles } of plan.codes) for (const tile of tiles) codesByTile.get(tile).push(code);

function collectRing(ring, bounds) {
  let integral = 0;
  const radians = Math.PI / 180;
  for (let index = 1; index < ring.length; index++) {
    const [lon, lat] = ring[index - 1];
    const [lonNext, latNext] = ring[index];
    bounds[0] = Math.min(bounds[0], lon);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lon);
    bounds[3] = Math.max(bounds[3], lat);
    integral += (lonNext - lon) * radians * (Math.sin(lat * radians) + Math.sin(latNext * radians));
  }
  return Math.abs(integral) * 6371007.18 ** 2 / 2e6;
}

for (const line of archive.split('\n')) {
  if (!line.trim()) continue;
  const { geometry, properties } = JSON.parse(line);
  const code = properties.dist_lgd;
  if (!code) continue;
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let areaKm2 = 0;
  for (const [outer, ...holes] of polygons) {
    areaKm2 += collectRing(outer, bounds);
    for (const hole of holes) areaKm2 -= collectRing(hole, bounds);
  }
  if (!(areaKm2 > 0)) throw new Error(`Nonpositive district area for ${code}`);
  shapes.set(code, { code, name: properties.dtname, state: properties.stname, bounds, geometry, areaKm2 });
}
if (shapes.size !== 783 || plan.codes.some(({ code }) => !shapes.has(code))) throw new Error('Archive and tile plan disagree');
writeFileSync(local('district_metadata.json'), JSON.stringify(plan.codes.map(({ code, tiles }) => {
  const { name, state, bounds, areaKm2 } = shapes.get(code);
  return { code, name, state, bounds, areaKm2, tiles };
})));

const seen = new Map();
if (existsSync(checkpoint)) {
  for (const line of readFileSync(checkpoint, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line);
    seen.set(row.token, row);
  }
}
const overlapAuditFile = local('tile_overlap_details.json');
const overlapAudit = existsSync(overlapAuditFile) ? JSON.parse(readFileSync(overlapAuditFile, 'utf8')) : {};
const catalogFile = local('tile_catalog.json');
const savedCatalog = () => existsSync(catalogFile) ? JSON.parse(readFileSync(catalogFile, 'utf8')) : undefined;

const staticFiles = new Map([['/', ['index.html', 'text/html']], ['/app.mjs', ['app.mjs', 'text/javascript']], ['/worker.mjs', ['worker.mjs', 'text/javascript']]]);
const json = (response, body, status = 200) => {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
};

const port = Number(process.env.SURYAGHAR_RUN_PORT ?? 49372);
createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && staticFiles.has(url.pathname)) {
      const [file, mime] = staticFiles.get(url.pathname);
      response.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      return response.end(readFileSync(local(file)));
    }
    if (request.method === 'GET' && url.pathname === '/api/state') {
      return json(response, { tiles: plan.tiles, done: [...seen.keys()], catalog: savedCatalog() });
    }
    if (request.method === 'GET' && url.pathname === '/api/shapes') {
      const codes = codesByTile.get(url.searchParams.get('tile'));
      return codes ? json(response, codes.map(code => shapes.get(code))) : json(response, { error: 'Unknown tile' }, 404);
    }
    if (request.method === 'POST' && request.headers.origin === `http://127.0.0.1:${port}` && (url.pathname === '/api/result' || url.pathname === '/api/catalog')) {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 500000) return json(response, { error: 'Payload too large' }, 413);
      }
      const payload = JSON.parse(body);
      if (url.pathname === '/api/catalog') {
        if (!Array.isArray(payload) || payload.length !== plan.tiles.length || new Set(payload.map(row => row.token)).size !== plan.tiles.length
          || payload.some(row => !codesByTile.has(row.token))) throw new Error('Invalid catalog');
        const existing = savedCatalog();
        if (existing && JSON.stringify(existing) !== JSON.stringify(payload)) throw new Error('Catalog differs from the saved source generations');
        if (!existing) writeFileSync(catalogFile, JSON.stringify(payload));
      } else {
        const { token, scanned, assigned, ambiguous, belowCutoffs, totals } = payload;
        const expected = codesByTile.get(token);
        if (!expected || ![scanned, assigned, ambiguous, belowCutoffs].every(x => Number.isSafeInteger(x) && x >= 0)
          || !scanned || assigned + belowCutoffs > scanned || ambiguous > assigned || !totals
          || Object.keys(totals).length !== expected.length || expected.some(code => !Array.isArray(totals[code]) || totals[code].length !== 8
            || totals[code].some(x => !Number.isFinite(x) || x < 0))) throw new Error('Invalid tile checkpoint');
        if (!seen.has(token)) {
          appendFileSync(checkpoint, JSON.stringify(payload) + '\n');
          seen.set(token, payload);
        } else if (payload.overlapSets) {
          const prior = seen.get(token);
          if (scanned !== prior.scanned || assigned !== prior.assigned || ambiguous !== prior.ambiguous || JSON.stringify(totals) !== JSON.stringify(prior.totals)) {
            throw new Error('Audit totals do not match the original checkpoint');
          }
          if (Object.values(payload.overlapSets).reduce((sum, value) => sum + value, 0) !== ambiguous) throw new Error('Overlap accounting mismatch');
          overlapAudit[token] = payload.overlapSets;
          writeFileSync(overlapAuditFile, JSON.stringify(overlapAudit));
        }
      }
      return json(response, { ok: true, completed: seen.size });
    }
    json(response, { error: 'Not found' }, 404);
  } catch (error) { json(response, { error: String(error) }, 500); }
}).listen(port, '127.0.0.1', () => console.log(`District footprint analysis at http://127.0.0.1:${port}`));
