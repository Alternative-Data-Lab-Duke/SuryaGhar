import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const metadata = JSON.parse(readFileSync(path('district_metadata.json'), 'utf8'));
const catalog = JSON.parse(readFileSync(path('tile_catalog.json'), 'utf8'));
const absent = new Map(catalog.filter(tile => !tile.listed).map(tile => [tile.token, tileExtent(tile.token)]));
const districts = new Map(metadata.map(district => [district.code, district]));
const arc = Math.PI / 180;

function tileExtent(token) {
  const id = BigInt('0x' + token.padEnd(16, '0'));
  const position = Number((id & ((1n << 61n) - 1n)) >> 49n);
  const positions = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
  const orientations = [1, 0, 0, 3];
  let orientation = 1;
  let i = 0;
  let j = 0;
  for (let bit = 5; bit >= 0; bit--) {
    const child = (position >> (2 * bit)) & 3;
    const ij = positions[orientation][child];
    i = 2 * i + (ij >> 1);
    j = 2 * j + (ij & 1);
    orientation ^= orientations[child];
  }
  const uv = st => st >= 0.5 ? (4 * st ** 2 - 1) / 3 : (1 - 4 * (1 - st) ** 2) / 3;
  const lowU = uv(i / 64);
  const highU = uv((i + 1) / 64);
  const lowV = uv(j / 64);
  const highV = uv((j + 1) / 64);
  const middleU = (lowU + highU) / 2;
  const middleV = (lowV + highV) / 2;
  const center = [90 + Math.atan(middleU) * 180 / Math.PI, Math.atan(middleV / Math.hypot(1, middleU)) * 180 / Math.PI];
  return { lowU, highU, lowV, highV, center };
}

function edgeCouldIntersect(a, b, tile) {
  const west = Math.min(a[0], b[0]);
  const east = Math.max(a[0], b[0]);
  const south = Math.min(a[1], b[1]);
  const north = Math.max(a[1], b[1]);
  const minU = -1 / Math.tan(west * arc);
  const maxU = -1 / Math.tan(east * arc);
  if (minU > tile.highU + 1e-12 || maxU < tile.lowU - 1e-12) return false;
  const longitudes = west < 90 && east > 90 ? [west, east, 90] : [west, east];
  const v = longitudes.flatMap(lon => [south, north].map(lat => Math.tan(lat * arc) / Math.sin(lon * arc)));
  return Math.min(...v) <= tile.highV + 1e-12 && Math.max(...v) >= tile.lowV - 1e-12;
}

function inside(ring, [lon, lat]) {
  let hit = false;
  for (let i = 1; i < ring.length; i++) {
    const [x0, y0] = ring[i - 1];
    const [x1, y1] = ring[i];
    if ((y0 > lat) !== (y1 > lat) && lon < x0 + (lat - y0) * (x1 - x0) / (y1 - y0)) hit = !hit;
  }
  return hit;
}

function districtCouldIntersect(geometry, tile) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const [outer, ...holes] of polygons) {
    if (inside(outer, tile.center) && !holes.some(hole => inside(hole, tile.center))) return true;
    for (const ring of [outer, ...holes]) {
      for (let i = 1; i < ring.length; i++) if (edgeCouldIntersect(ring[i - 1], ring[i], tile)) return true;
    }
  }
  return false;
}

const archive = execFileSync('tar', ['-xOf', path('../LGD_Districts.geojsonl.7z'), 'LGD_Districts.geojsonl'], {
  encoding: 'utf8', maxBuffer: 150e6
});
const audit = {};
for (const line of archive.split('\n')) {
  if (!line.trim()) continue;
  const { properties: { dist_lgd: code }, geometry } = JSON.parse(line);
  const district = districts.get(code);
  if (!district) continue;
  const candidates = district.tiles.filter(token => absent.has(token));
  const possible = candidates.filter(token => districtCouldIntersect(geometry, absent.get(token)));
  audit[code] = { candidates, possible };
}
writeFileSync(path('absent_tile_audit.json'), JSON.stringify(audit));
console.log(JSON.stringify({
  absentCandidates: absent.size,
  possiblyIntersectingTiles: [...new Set(Object.values(audit).flatMap(row => row.possible))],
  affectedDistricts: Object.entries(audit).filter(([, row]) => row.possible.length).map(([code,row]) => [Number(code),row.possible])
}));
