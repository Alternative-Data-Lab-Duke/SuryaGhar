import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const groups = [[86, 781], [92, 780], [100, 776], [102, 769, 783], [104, 779],
  [107, 778], [113, 771], [114, 773], [600, 599, 601]];
const wanted = new Set(groups.flat());
const source = execFileSync('tar', ['-xOf', path('../LGD_Districts.geojsonl.7z'), 'LGD_Districts.geojsonl'], {
  encoding: 'utf8', maxBuffer: 150e6
});
const geometries = new Map();
for (const line of source.split('\n')) {
  if (!line.trim()) continue;
  const { properties: { dist_lgd: code }, geometry } = JSON.parse(line);
  if (wanted.has(code)) geometries.set(code, geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
}
const areaByCode = new Map(JSON.parse(readFileSync(path('district_metadata.json'), 'utf8')).map(d => [d.code, d.areaKm2]));
const radians = Math.PI / 180;
const radiusKm = 6371.00718;
const areaScale = (radiusKm * radians) ** 2;
const longitudeAt = (edge, lat) => edge.x + (lat - edge.south) * edge.slope;

function unionLongitudeWidth(edges, lat) {
  const byPolygon = new Map();
  for (const edge of edges) {
    if (!byPolygon.has(edge.polygon)) byPolygon.set(edge.polygon, []);
    byPolygon.get(edge.polygon).push(longitudeAt(edge, lat));
  }
  const intervals = [];
  for (const xs of byPolygon.values()) {
    xs.sort((a, b) => a - b);
    if (xs.length % 2) throw new Error('Odd number of polygon crossings');
    for (let i = 0; i < xs.length; i += 2) intervals.push([xs[i], xs[i + 1]]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let sum = 0;
  let east = -Infinity;
  for (const [left, right] of intervals) {
    sum += Math.max(0, right - Math.max(left, east));
    east = Math.max(east, right);
  }
  return sum;
}

function unionArea(polygons) {
  const events = new Map();
  function event(lat) {
    if (!events.has(lat)) events.set(lat, { add: [], remove: [] });
    return events.get(lat);
  }
  for (const [polygon, rings] of polygons.entries()) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1];
        const b = ring[i];
        if (a[1] === b[1]) continue;
        const [low, high] = a[1] < b[1] ? [a, b] : [b, a];
        const edge = { polygon, south: low[1], x: low[0], slope: (high[0] - low[0]) / (high[1] - low[1]) };
        event(low[1]).add.push(edge);
        event(high[1]).remove.push(edge);
      }
    }
  }

  const vertices = [...events.keys()].sort((a, b) => a - b);
  const active = new Set();
  let integral = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    const south = vertices[i];
    const north = vertices[i + 1];
    for (const edge of events.get(south).remove) active.delete(edge);
    for (const edge of events.get(south).add) active.add(edge);
    if (!active.size) continue;
    const edges = [...active];
    const cuts = [south, north];
    // Between vertex latitudes, edges are linear. Split the band again at any
    // crossing so the longitude width of the union is linear on that segment.
    for (let a = 0; a < edges.length; a++) {
      const first = edges[a];
      for (let b = a + 1; b < edges.length; b++) {
        const second = edges[b];
        const low = longitudeAt(first, south) - longitudeAt(second, south);
        const high = longitudeAt(first, north) - longitudeAt(second, north);
        if ((low > 0 && high < 0) || (low < 0 && high > 0)) cuts.push(south + (north - south) * low / (low - high));
      }
    }
    cuts.sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      const half = (cuts[k] - cuts[k - 1]) / 2;
      if (half <= 1e-13) continue;
      const center = (cuts[k] + cuts[k - 1]) / 2;
      const offset = half / Math.sqrt(3);
      const low = center - offset;
      const high = center + offset;
      integral += half * (unionLongitudeWidth(edges, low) * Math.cos(low * radians)
        + unionLongitudeWidth(edges, high) * Math.cos(high * radians));
    }
  }
  return integral * areaScale;
}

const table = groups.map(([code, ...old]) => {
  const sourceCodes = [code, ...old];
  const summedAreaKm2 = sourceCodes.reduce((sum, key) => sum + areaByCode.get(key), 0);
  const unionAreaKm2 = unionArea(sourceCodes.flatMap(key => geometries.get(key)));
  const largest = Math.max(...sourceCodes.map(key => areaByCode.get(key)));
  if (!(unionAreaKm2 >= largest - 0.1 && unionAreaKm2 <= summedAreaKm2 + 0.1)) throw new Error(`Unreasonable union area for ${code}`);
  return { code, sourceCodes, summedAreaKm2, unionAreaKm2, differenceKm2: summedAreaKm2 - unionAreaKm2 };
});
writeFileSync(path('folded_areas.json'), JSON.stringify(table, null, 2) + '\n');
console.log(JSON.stringify(table));
