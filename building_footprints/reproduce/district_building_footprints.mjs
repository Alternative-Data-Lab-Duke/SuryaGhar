import { execFileSync } from 'node:child_process';
import { closeSync, createReadStream, openSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';

const archive = 'LGD_Districts.geojsonl.7z';
const source = 'https://storage.googleapis.com/open-buildings-data/v3/points_s2_level_6_gzip_no_header/';
const pilot = new Set([438, 446, 484]);
const thresholds = [0.75, 0.65];
const earthRadiusM = 6371007.18; // WGS84 authalic radius.
const radians = Math.PI / 180;
const level = 6;
const cellsPerFace = 2 ** level;
const latitudeBandSize = 100;
const positionToIJ = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
const positionToOrientation = [1, 0, 0, 3];

function s2Token(i, j) {
  // India's district boundaries lie on S2 cube face 1 (positive Y).
  let orientation = 1;
  let position = 0;
  for (let bit = level - 1; bit >= 0; bit--) {
    const ij = (((i >> bit) & 1) << 1) | ((j >> bit) & 1);
    const child = positionToIJ[orientation].indexOf(ij);
    position = 4 * position + child;
    orientation ^= positionToOrientation[child];
  }
  const offset = BigInt(60 - 2 * level);
  const cellId = (1n << 61n) | (BigInt(2 * position + 1) << offset);
  return cellId.toString(16).replace(/0+$/, '');
}

function s2Index(uv) {
  const st = uv >= 0 ? 0.5 * Math.sqrt(1 + 3 * uv) : 1 - 0.5 * Math.sqrt(1 - 3 * uv);
  return Math.min(cellsPerFace - 1, Math.max(0, Math.floor(st * cellsPerFace)));
}

function coveringTiles({ west, east, south, north }) {
  // Enclose the whole longitude/latitude bounding rectangle in face-1 UV.
  // The latitude transform reaches an extremum at longitude 90 when included.
  const longitudes = [west, east];
  if (west < 90 && east > 90) longitudes.push(90);
  const u = longitudes.map(lon => -1 / Math.tan(lon * radians));
  const v = longitudes.flatMap(lon => [south, north].map(lat => Math.tan(lat * radians) / Math.sin(lon * radians)));
  if ([...u, ...v].some(x => Math.abs(x) >= 1)) throw new Error('Extent exceeds S2 face 1');
  const tiles = [];
  for (let i = s2Index(Math.min(...u) - 1e-10); i <= s2Index(Math.max(...u) + 1e-10); i++) {
    for (let j = s2Index(Math.min(...v) - 1e-10); j <= s2Index(Math.max(...v) + 1e-10); j++) {
      tiles.push(s2Token(i, j));
    }
  }
  return tiles.sort();
}

function compileRing(ring, bounds) {
  const bands = new Map();
  let areaIntegral = 0;
  for (let i = 1; i < ring.length; i++) {
    const [x0, y0] = ring[i - 1];
    const [x1, y1] = ring[i];
    bounds.west = Math.min(bounds.west, x0);
    bounds.east = Math.max(bounds.east, x0);
    bounds.south = Math.min(bounds.south, y0);
    bounds.north = Math.max(bounds.north, y0);
    areaIntegral += (x1 - x0) * radians * (Math.sin(y0 * radians) + Math.sin(y1 * radians));
    if (y0 === y1) continue;
    const edge = { y0, y1, x0, slope: (x1 - x0) / (y1 - y0) };
    const lastBand = Math.floor(Math.max(y0, y1) * latitudeBandSize);
    for (let band = Math.floor(Math.min(y0, y1) * latitudeBandSize); band <= lastBand; band++) {
      if (!bands.has(band)) bands.set(band, []);
      bands.get(band).push(edge);
    }
  }
  return { bands, areaM2: Math.abs(areaIntegral) * earthRadiusM ** 2 / 2 };
}

function includes(ring, lon, lat, band) {
  let inside = false;
  for (const { y0, y1, x0, slope } of ring.bands.get(band) ?? []) {
    if ((y0 > lat) !== (y1 > lat) && lon < x0 + (lat - y0) * slope) inside = !inside;
  }
  return inside;
}

function prepareDistrict(feature, includeWkt) {
  const { dist_lgd: code, dtname: name } = feature.properties;
  const bounds = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
  const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  const compiled = polygons.map(polygon => polygon.map(ring => compileRing(ring, bounds)));
  const areaKm2 = compiled.reduce((total, [outer, ...holes]) => (
    total + outer.areaM2 - holes.reduce((sum, hole) => sum + hole.areaM2, 0)
  ), 0) / 1e6;
  if (!(areaKm2 > 0)) throw new Error(`Invalid district area for ${code}`);
  const stats = thresholds.map(() => ({ count: 0, areaM2: 0 }));
  const wkt = includeWkt ? `MULTIPOLYGON (${polygons.map(polygon => '(' + polygon.map(ring => (
    '(' + ring.map(([lon, lat]) => `${lon} ${lat}`).join(',') + ')'
  )).join(',') + ')').join(',')})` : undefined;
  return { code, name, bounds, compiled, areaKm2, stats, tiles: coveringTiles(bounds), wkt };
}

function districtContains(district, lon, lat) {
  const { west, east, south, north } = district.bounds;
  if (lon < west || lon > east || lat < south || lat > north) return false;
  const band = Math.floor(lat * latitudeBandSize);
  return district.compiled.some(([outer, ...holes]) => (
    includes(outer, lon, lat, band) && !holes.some(hole => includes(hole, lon, lat, band))
  ));
}

function loadDistricts(all, includeWkt) {
  const input = execFileSync('tar', ['-xOf', archive, 'LGD_Districts.geojsonl'], { encoding: 'utf8', maxBuffer: 150e6 });
  const districts = [];
  for (const line of input.split('\n')) {
    if (!line.trim()) continue;
    const feature = JSON.parse(line);
    const code = feature.properties.dist_lgd;
    if ((!all && !pilot.has(code)) || !Number.isInteger(code) || code <= 0) continue;
    districts.push(prepareDistrict(feature, includeWkt));
  }
  const expected = all ? 783 : pilot.size;
  if (districts.length !== expected || new Set(districts.map(district => district.code)).size !== expected) {
    throw new Error(`Expected ${expected} distinct LGD district codes`);
  }
  return districts.sort((a, b) => a.code - b.code);
}

function fileName(tile) {
  return `${tile}_buildings.csv.gz`;
}

async function summarizeTile(file, districts) {
  let rows = 0;
  let boundaryOverlaps = 0;
  await pipeline(createReadStream(file), createGunzip(), async stream => {
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line) continue;
      const [latText, lonText, areaText, confidenceText, plusCode] = line.split(',');
      const lat = Number(latText);
      const lon = Number(lonText);
      const areaM2 = Number(areaText);
      const confidence = Number(confidenceText);
      if (!latText || !lonText || !areaText || !confidenceText || !plusCode || !Number.isFinite(lat)
        || !Number.isFinite(lon) || !Number.isFinite(areaM2) || areaM2 <= 0
        || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
        throw new Error(`${file}: invalid building at row ${rows + 1}`);
      }
      rows++;
      if (confidence < thresholds[1]) continue;
      const matches = districts.filter(district => districtContains(district, lon, lat));
      // Keep one assignment even in overlapping source polygons. Districts are
      // sorted by LGD code, so a boundary overlap has a deterministic winner.
      if (matches.length > 1) boundaryOverlaps++;
      const district = matches[0];
      if (!district) continue;
      for (const [i, threshold] of thresholds.entries()) {
        if (confidence >= threshold) {
          district.stats[i].count++;
          district.stats[i].areaM2 += areaM2;
        }
      }
    }
  });
  if (!rows) throw new Error(`${file} is empty`);
  return { rows, boundaryOverlaps };
}

function districtCsv(districts, i) {
  const fields = [
    'dist_lgd', 'district_name_boundary_file', 'district_area_km2', 'building_count',
    'building_footprint_area_km2', 'buildings_per_km2', 'mean_building_area_m2', 'confidence_threshold'
  ];
  const rows = districts.map(({ code, name, areaKm2, stats }) => {
    const { count, areaM2 } = stats[i];
    return [code, '"' + name.replaceAll('"', '""') + '"', areaKm2.toFixed(6), count,
      (areaM2 / 1e6).toFixed(6), (count / areaKm2).toFixed(6), count ? (areaM2 / count).toFixed(6) : '', thresholds[i]];
  });
  return [fields, ...rows].map(row => row.join(',')).join('\n') + '\n';
}

const [command, directory = 'footprint_inputs', scope = 'pilot'] = process.argv.slice(2);
if (!['plan', 'boundaries', 'summarize'].includes(command) || !['pilot', 'all'].includes(scope)) {
  throw new Error('Usage: node district_building_footprints.mjs plan|boundaries|summarize [tile-directory] [pilot|all]');
}
const districts = loadDistricts(scope === 'all', command === 'boundaries');
const byTile = new Map();
for (const district of districts) {
  for (const tile of district.tiles) {
    if (!byTile.has(tile)) byTile.set(tile, []);
    byTile.get(tile).push(district);
  }
}
const tiles = [...byTile.keys()].sort();
if (command === 'plan') {
  console.log(JSON.stringify({ source, codes: districts.map(({ code, tiles }) => ({ code, tiles })), tiles }));
} else if (command === 'boundaries') {
  const fields = 'dist_lgd,district_area_km2,west,east,south,north,wkt\n';
  const rows = districts.map(({ code, bounds: { west, east, south, north }, areaKm2, wkt }) => (
    [code, areaKm2, west, east, south, north, `"${wkt}"`].join(',')
  ));
  writeFileSync(join(directory, `lgd_${scope}_wkt.csv`), fields + rows.join('\n') + '\n');
} else {
  // Reject missing files before emitting any district results.
  for (const tile of tiles) {
    const file = join(directory, fileName(tile));
    const check = Buffer.alloc(2);
    const descriptor = openSync(file, 'r');
    try {
      readSync(descriptor, check, 0, check.length, 0);
    } finally {
      closeSync(descriptor);
    }
    if (check[0] !== 0x1f || check[1] !== 0x8b) throw new Error(`${file} is not a gzip file`);
  }
  for (const tile of tiles) {
    const result = await summarizeTile(join(directory, fileName(tile)), byTile.get(tile));
    console.error(`${tile} ${result.rows} source rows, ${result.boundaryOverlaps} overlapping assignments`);
  }
  for (const [i, threshold] of thresholds.entries()) {
    writeFileSync(`suryaghar_footprints_${scope}_${Math.round(threshold * 100)}.csv`, districtCsv(districts, i));
  }
}
