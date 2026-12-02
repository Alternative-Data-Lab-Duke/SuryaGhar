const cutoffs = [0.65, 0.70, 0.75, 0.85];
const binScale = 40;
const binKey = (x, y) => 4096 * x + y;
const shapeCache = new Map();

function compileShape(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map(polygon => polygon.map(ring => {
    const bands = new Map();
    const edges = [];
    for (let i = 1; i < ring.length; i++) {
      const [x0, y0] = ring[i - 1];
      const [x1, y1] = ring[i];
      edges.push([x0, y0, x1, y1]);
      if (y0 === y1) continue;
      const edge = [y0, y1, x0, (x1 - x0) / (y1 - y0)];
      for (let y = Math.floor(Math.min(y0, y1) * binScale); y <= Math.floor(Math.max(y0, y1) * binScale); y++) {
        if (!bands.has(y)) bands.set(y, []);
        bands.get(y).push(edge);
      }
    }
    return { bands, edges };
  }));
}

function inRing(ring, lon, lat, y) {
  let inside = false;
  for (const edge of ring.bands.get(y) ?? []) {
    if ((edge[0] > lat) !== (edge[1] > lat) && lon < edge[2] + (lat - edge[0]) * edge[3]) inside = !inside;
  }
  return inside;
}

function inShape(shape, lon, lat, y) {
  return shape.some(([outer, ...holes]) => inRing(outer, lon, lat, y) && !holes.some(hole => inRing(hole, lon, lat, y)));
}

function districtIndex({ code, geometry, bounds }) {
  if (shapeCache.has(code)) return shapeCache.get(code);
  const shape = compileShape(geometry);
  const border = new Set();
  for (const polygon of shape) {
    for (const { edges } of polygon) {
      for (const [x0, y0, x1, y1] of edges) {
        const right = Math.floor(Math.max(x0, x1) * binScale + 1e-8);
        const top = Math.floor(Math.max(y0, y1) * binScale + 1e-8);
        for (let x = Math.floor(Math.min(x0, x1) * binScale - 1e-8); x <= right; x++) {
          for (let y = Math.floor(Math.min(y0, y1) * binScale - 1e-8); y <= top; y++) border.add(binKey(x, y));
        }
      }
    }
  }
  const cells = new Map();
  for (let x = Math.floor(bounds[0] * binScale); x <= Math.floor(bounds[2] * binScale); x++) {
    for (let y = Math.floor(bounds[1] * binScale); y <= Math.floor(bounds[3] * binScale); y++) {
      const key = binKey(x, y);
      if (border.has(key)) cells.set(key, false);
      else if (inShape(shape, (x + 0.5) / binScale, (y + 0.5) / binScale, y)) cells.set(key, true);
    }
  }
  const index = { code, shape, cells };
  if (shapeCache.size >= 30) shapeCache.delete(shapeCache.keys().next().value);
  shapeCache.set(code, index);
  return index;
}

async function scan({ token, url, districts }) {
  const grid = new Map();
  const totals = new Map();
  for (const feature of districts) {
    const district = districtIndex(feature);
    totals.set(district.code, [0, 0, 0, 0, 0, 0, 0, 0]);
    for (const [key, interior] of district.cells) {
      const candidate = [district, interior];
      if (grid.has(key)) grid.get(key).push(candidate);
      else grid.set(key, [candidate]);
    }
  }
  let scanned = 0;
  let assigned = 0;
  let ambiguous = 0;
  const overlapSets = {};
  let belowCutoffs = 0;

  function consumeLine(line) {
    if (!line.length) return;
    const first = line.indexOf(',');
    const second = line.indexOf(',', first + 1);
    const third = line.indexOf(',', second + 1);
    const fourth = line.indexOf(',', third + 1);
    if (first <= 0 || second <= first + 1 || third <= second + 1 || fourth <= third + 1) {
      throw new Error(`Unexpected CSV structure at row ${scanned + 1}`);
    }
    const lat = Number(line.slice(0, first));
    const lon = Number(line.slice(first + 1, second));
    const area = Number(line.slice(second + 1, third));
    const score = Number(line.slice(third + 1, fourth));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !(area > 0) || !Number.isFinite(area) || !(score >= 0 && score <= 1)) {
      throw new Error(`Invalid point fields at row ${scanned + 1}`);
    }
    scanned++;
    if (score < cutoffs[0]) { belowCutoffs++; return; }
    const y = Math.floor(lat * binScale);
    const candidates = grid.get(binKey(Math.floor(lon * binScale), y));
    if (!candidates) return;
    let matched;
    let overlap;
    for (const [district, interior] of candidates) {
      if (!interior && !inShape(district.shape, lon, lat, y)) continue;
      if (matched) {
        if (!overlap) overlap = [matched.code];
        overlap.push(district.code);
      } else matched = district;
    }
    if (!matched) return;
    if (overlap) {
      ambiguous++;
      const key = overlap.join('|');
      overlapSets[key] = (overlapSets[key] ?? 0) + 1;
    }
    assigned++;
    const sums = totals.get(matched.code);
    for (let i = 0; i < cutoffs.length && score >= cutoffs[i]; i++) {
      sums[2 * i]++;
      sums[2 * i + 1] += area;
    }
  }

  const response = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const reader = response.body.pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  let tail = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const block = tail + value;
    let start = 0;
    let newline;
    while ((newline = block.indexOf('\n', start)) !== -1) {
      consumeLine(block.slice(start, newline));
      start = newline + 1;
    }
    tail = block.slice(start);
  }
  consumeLine(tail);
  if (!scanned) throw new Error('Tile returned no point records');
  return { token, scanned, assigned, ambiguous, belowCutoffs, totals: Object.fromEntries(totals), overlapSets };
}

onmessage = async ({ data }) => {
  try { postMessage({ result: await scan(data) }); }
  catch (error) { postMessage({ token: data.token, error: String(error) }); }
};
