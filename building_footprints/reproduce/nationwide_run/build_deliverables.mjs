import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const local = name => fileURLToPath(new URL(name, import.meta.url));
const source = name => JSON.parse(readFileSync(local(name), 'utf8'));
const out = local('../Suryaghar_Nationwide_Deliverables/');
const cutoffs = [0.65, 0.70, 0.75, 0.85];
const folds = new Map([[769, 102], [783, 102], [778, 107], [781, 86], [780, 92], [773, 114], [771, 113], [776, 100], [779, 104], [599, 600], [601, 600]]);
const excluded = 671;
const absentBoundaries = new Set([790, 791, 787, 786, 796, 795, 794, 793, 789, 792, 798, 801, 799, 802, 797, 800, 784, 785, 788]);
const approximateBoundaries = new Set([745, 517, 236, 242, 77, 78, 79, 80, 81, 82, 83, 670, 84, 85, 552, 441, 63, 6, 9, 399, 426, 248, 600, 86, 92, 100, 102, 104, 107, 113, 114]);
const snapshot = '3a4376fddc8772ae95bbe857614cee50cd7f066e';
// Membership, omissions and statuses were checked against the pinned team's CSV.
const currentCodes = Array.from({ length: 802 }, (_, i) => i + 1).filter(code => !folds.has(code) && code !== excluded);

// Official LGD district and state names, from the team's pinned LGD list (28 Nov 2026).
function parseCsvLine(line) {
  const cells = []; let cell = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cell); cell = ''; }
    else cell += ch;
  }
  cells.push(cell);
  return cells;
}
const lgdLines = readFileSync(local('../../../outputs/final/lgd_districts_2026-11-28.csv'), 'utf8').trim().split(/\r?\n/);
const lgdHeader = parseCsvLine(lgdLines[0]);
const lgdNames = new Map(lgdLines.slice(1).map(line => {
  const cells = parseCsvLine(line);
  const field = name => cells[lgdHeader.indexOf(name)];
  return [Number(field('district_code')), { district: field('district_name'), state: field('state_name') }];
}));
assert.equal(lgdNames.size, 790, 'LGD name list should have 790 districts');

const catalog = source('tile_catalog.json');
const audit = source('absent_tile_audit.json');
const districts = source('district_metadata.json');
const tileRows = readFileSync(local('tile_results.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const results = new Map(tileRows.map(tile => [tile.token, tile]));
const listed = catalog.filter(tile => tile.listed);
const published = new Set(listed.map(tile => tile.token));
assert.equal(results.size, tileRows.length, 'Duplicate tile present');
assert.deepEqual([...results.keys()].sort(), [...published].sort(), 'A published tile has not been processed');
assert.equal(new Set(districts.map(d => d.code)).size, 783);
assert.equal(currentCodes.length, 790);

const raw = new Map(districts.map(district => {
  const sums = Array(8).fill(0);
  const used = district.tiles.filter(tile => published.has(tile));
  for (const tile of used) {
    const tileSums = results.get(tile).totals[district.code];
    assert.equal(tileSums.length, 8);
    for (let i = 0; i < sums.length; i++) sums[i] += tileSums[i];
  }
  for (let i = 0; i < sums.length; i += 2) {
    assert(Number.isSafeInteger(sums[i]) && sums[i] >= 0);
    assert(Number.isFinite(sums[i + 1]) && sums[i + 1] >= 0);
    if (i) assert(sums[i] <= sums[i - 2] && sums[i + 1] <= sums[i - 1] + 1e-6, 'Threshold counts or areas are not monotone');
  }
  assert(audit[district.code], `Missing coverage audit for ${district.code}`);
  return [district.code, { ...district, sums, used, gaps: audit[district.code].possible }];
}));

const total = (items, select) => items.reduce((sum, row) => sum + select(row), 0);
assert.equal(total([...raw.values()], r => r.sums[0]), total(tileRows, r => r.assigned), 'Point accounting mismatch');
const overlapAuditFilename = 'tile_overlap_details.json';
const recordedAudit = existsSync(local(overlapAuditFilename)) ? source(overlapAuditFilename) : {};
const foldedAreas = source('folded_areas.json');
const unionByCode = new Map(foldedAreas.map(row => [row.code, row]));
const overlapDetails = tileRows.filter(tile => tile.ambiguous).map(tile => {
  const codeSets = recordedAudit[tile.token] ?? tile.overlapSets;
  assert(codeSets && total(Object.values(codeSets), x => x) === tile.ambiguous, `Overlap accounting fails for ${tile.token}`);
  const codeGroups = Object.entries(codeSets).map(([key, centroids]) => {
    const boundaryCodes = key.split('|').map(Number);
    const resultingCodes = [...new Set(boundaryCodes.filter(code => code !== excluded).map(code => folds.get(code) ?? code))];
    return { boundaryCodes, resultingCodes, centroids };
  });
  return { tile: tile.token, codeGroups };
});
const grouped = new Map(currentCodes.map(code => [code, []]));
const crosswalk = [];
for (const { code, name, state } of districts) {
  if (code === excluded) { crosswalk.push([code, '', name, state, 'excluded_shahdara']); continue; }
  const current = folds.get(code) ?? code;
  assert(grouped.has(current), `Source code ${code} has no current district mapping`);
  grouped.get(current).push(raw.get(code));
  crosswalk.push([code, current, name, state, folds.has(code) ? 'fold_to_parent' : 'direct']);
}
for (const code of absentBoundaries) crosswalk.push(['', code, '', '', 'no_boundary']);
assert.deepEqual([...grouped].filter(([, inputs]) => !inputs.length).map(([code]) => code).sort(), [...absentBoundaries].sort());
assert.equal(total([...grouped.values()], inputs => inputs.length), 782);

function combine(inputs, code) {
  const union = inputs.length > 1 ? unionByCode.get(code) : undefined;
  if (inputs.length > 1) {
    assert(union && union.unionAreaKm2 > 0, `Missing area union for ${code}`);
    assert.deepEqual(union.sourceCodes.slice().sort((a, b) => a - b), inputs.map(row => row.code).sort((a, b) => a - b));
  }
  const areaKm2 = union?.unionAreaKm2 ?? total(inputs, r => r.areaKm2);
  const sums = cutoffs.flatMap((_, i) => [total(inputs, r => r.sums[i * 2]), total(inputs, r => r.sums[i * 2 + 1])]);
  const used = [...new Set(inputs.flatMap(r => r.used))].sort();
  const gaps = [...new Set(inputs.flatMap(r => r.gaps))].sort();
  const coverage = !inputs.length ? 'no_boundary' : !used.length || (!sums[0] && gaps.length) ? 'no_source_records' :
    gaps.length ? 'catalog_gap' : !sums[0] ? 'no_detections_at_065' : 'published_tiles_scanned';
  return { areaKm2, sums, used, gaps, coverage };
}

function measures(group, index) {
  const { areaKm2, sums, used, gaps, coverage } = group;
  const missing = coverage === 'no_boundary' || coverage === 'no_source_records';
  const [count, areaM2] = sums.slice(2 * index, 2 * index + 2);
  return [areaKm2 ? areaKm2.toFixed(6) : '', missing ? '' : count, missing ? '' : (areaM2 / 1e6).toFixed(6),
    missing ? '' : (count / areaKm2).toFixed(6), !missing && count ? (areaM2 / count).toFixed(6) : '', cutoffs[index].toFixed(2),
    coverage, used.length, gaps.join('|')];
}

const columns = ['district_area_km2', 'building_count', 'building_footprint_area_km2', 'buildings_per_km2', 'mean_building_area_m2',
  'confidence_threshold', 'footprint_coverage_status', 'published_tiles_processed', 'possibly_intersecting_unlisted_tiles'];
const rawColumns = ['dist_lgd', 'district_name_boundary_file', 'state_name_boundary_file', ...columns];
const joinColumns = ['dist_lgd', 'district_name', 'state_name', 'team_boundary_status', 'source_boundary_codes', ...columns];
const rawRows = [...raw].flatMap(([code, r]) => cutoffs.map((_, i) => [code, r.name, r.state, ...measures(combine([r]), i)]));
const aligned = [...grouped].map(([code, inputs]) => ({
  code, inputs, status: absentBoundaries.has(code) ? 'no data' : approximateBoundaries.has(code) ? 'approximate' : 'exact', group: combine(inputs, code)
}));
const nameFor = code => { const n = lgdNames.get(code); assert(n, `No LGD name for ${code}`); return n; };
const joinRows = aligned.flatMap(({ code, status, inputs, group }) => cutoffs.map((_, i) => [code, nameFor(code).district, nameFor(code).state, status, inputs.map(r => r.code).sort((a, b) => a - b).join('|'), ...measures(group, i)]));
const cutoffColumn = columns.indexOf('confidence_threshold');
const primaryRaw = rows => rows.filter(r => r[3 + cutoffColumn] === '0.75');
const primary = rows => rows.filter(r => r[5 + cutoffColumn] === '0.75');
assert.equal(primaryRaw(rawRows).length, 783);
assert.equal(primary(joinRows).length, 790);

function csv(filename, headers, rows) {
  const quote = value => /[",\n\r]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value);
  writeFileSync(out + filename, [headers, ...rows].map(row => row.map(quote).join(',')).join('\n') + '\n');
}

const pilot = readFileSync(local('../suryaghar_footprints_pilot_75.csv'), 'utf8').trim().split('\n').slice(1).map(line => line.split(','));
const comparison = pilot.map(([lgd, name, , count, footprintKm2]) => {
  const observed = raw.get(Number(lgd)).sums;
  return { code: Number(lgd), name, pilotCount: Number(count), nationalCount: observed[4], countDifference: observed[4] - Number(count),
    pilotKm2: Number(footprintKm2), nationalKm2: observed[5] / 1e6, areaDifferenceM2: observed[5] - Number(footprintKm2) * 1e6 };
});
for (const row of comparison) {
  assert(Math.abs(row.countDifference) <= 3 && Math.abs(row.areaDifferenceM2) < 2000, `Pilot mismatch for ${row.code}`);
}

const summary = cutoffs.map((confidence, index) => {
  const comparable = aligned.filter(r => !['no_boundary', 'no_source_records'].includes(r.group.coverage));
  const buildingCount = total(comparable, r => r.group.sums[2 * index]);
  const areaM2 = total(comparable, r => r.group.sums[2 * index + 1]);
  const allMapped = [...raw.values()].filter(r => r.code !== excluded);
  assert.equal(buildingCount, total(allMapped, r => r.sums[2 * index]), 'LGD alignment changed the sum of building counts');
  assert(Math.abs(areaM2 - total(allMapped, r => r.sums[2 * index + 1])) < 0.01, 'LGD alignment changed total footprint area');
  return { confidence, currentDistrictsWithObservedMetrics: comparable.length, buildingCount, footprintKm2: areaM2 / 1e6,
    weightedMeanBuildingSizeM2: areaM2 / buildingCount, districtCountWithPositiveDetections: comparable.filter(r => r.group.sums[2 * index] > 0).length };
});

mkdirSync(out, { recursive: true });
csv('district_footprints_current_lgd_075.csv', joinColumns, primary(joinRows));
csv('district_footprints_current_lgd_all_cutoffs.csv', joinColumns, joinRows);
csv('district_footprints_boundary_codes_all_cutoffs.csv', rawColumns, rawRows);
csv('lgd_boundary_crosswalk.csv', ['source_boundary_lgd', 'current_dist_lgd', 'source_boundary_name', 'source_state_name', 'mapping'], crosswalk);
csv('tile_coverage_audit.csv', ['s2_level6_tile', 'catalog_status', 'compressed_bytes', 'object_generation', 'google_md5_base64', 'source_rows_scanned', 'rows_assigned', 'ambiguous_centroids', 'rows_below_065'],
  catalog.map(tile => { const r = results.get(tile.token); return [tile.token, tile.listed ? 'scanned' : 'unlisted', tile.size, tile.generation ?? '', tile.md5 ?? '', r?.scanned ?? '', r?.assigned ?? '', r?.ambiguous ?? '', r?.belowCutoffs ?? '']; }));
csv('cutoff_summary.csv', ['confidence_threshold', 'current_districts_with_observed_metrics', 'detected_buildings', 'footprint_km2', 'weighted_mean_building_area_m2', 'districts_with_positive_detections'],
  summary.map(r => [r.confidence.toFixed(2), r.currentDistrictsWithObservedMetrics, r.buildingCount, r.footprintKm2.toFixed(6), r.weightedMeanBuildingSizeM2.toFixed(6), r.districtCountWithPositiveDetections]));

const coverage = list => Object.fromEntries([...new Set(list)].map(status => [status, list.filter(value => value === status).length]));
const qa = {
  teamSnapshot: snapshot, rawDistricts: raw.size, alignedDistricts: aligned.length, tilesPlanned: catalog.length,
  tilesScanned: results.size, compressedBytes: total(listed, r => r.size), sourceRowsScanned: total(tileRows, r => r.scanned),
  sourceRowsAssignedAt065: total(tileRows, r => r.assigned), ambiguousCentroids: total(tileRows, r => r.ambiguous),
  overlapDetails, foldedAreas,
  rawCoverage: coverage([...raw.values()].map(r => combine([r]).coverage)), currentCoverage: coverage(aligned.map(r => r.group.coverage)),
  catalogGaps: aligned.filter(r => r.group.gaps.length).map(({ code, inputs, group }) => ({ code, name: inputs.map(r => r.name).join(' + '), tiles: group.gaps })),
  noDetectionDistricts: aligned.filter(r => r.group.coverage === 'no_detections_at_065').map(({ code, inputs }) => [code, inputs.map(r => r.name).join(' + ')]),
  folds: [...folds].map(([source, target]) => ({ source, target })), excludedCode: excluded, lgdCodesWithoutBoundary: [...absentBoundaries].sort(),
  comparison, summary
};
writeFileSync(out + 'quality_checks.json', JSON.stringify(qa, null, 2) + '\n');
console.log(JSON.stringify(qa, null, 2));
