# Surya Ghar district building footprints

This note records the earlier pilot and its VEDAS checks. See `README.md` for the completed nationwide run and the final CSVs.

## Completed three-district pilot

The pilot uses the same LGD/Bharatmaps boundaries as the team's district table. Ahmedabad (438), Gandhinagar (446), and Nagpur (484) each have one valid polygon and an exact match in the current LGD table. Google's published centroid files include the measured area of the corresponding detected building outline, so a centroid join is sufficient for these district measures. [Team methods](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/main/DATA_PROCESSING.md) · [Google Open Buildings](https://sites.research.google/gr/open-buildings/)

The reproducible workflow uses **confidence ≥ 0.75** for the primary table. A second run at **≥ 0.65** shows the sensitivity of district totals to including lower-confidence detections. These are detection-score thresholds. The lower cutoff is the minimum score published by Google, and the same cutoff can have different precision in different areas. Use the footprint area as a first estimate of roof space at district scale. The input lacks building-use classifications and usable roof area. [Google data format and quality notes](https://sites.research.google/gr/open-buildings/#open-buildings-data-format)

| District | LGD code | Detected buildings | Footprint area (km²) | Buildings per km² | Mean footprint (m²) |
|---|---:|---:|---:|---:|---:|
| Ahmedabad | 438 | 1,102,752 | 141.798 | 151.89 | 128.59 |
| Gandhinagar | 446 | 408,761 | 45.464 | 193.93 | 111.22 |
| Nagpur | 484 | 1,000,746 | 101.630 | 100.84 | 101.55 |

The primary CSV is `suryaghar_footprints_pilot_75.csv`. At the more inclusive 0.65 cutoff:

| District | Detected buildings at 0.65 | Footprint area at 0.65 (km²) | Count reduction at 0.75 |
|---|---:|---:|---:|
| Ahmedabad | 1,692,847 | 166.295 | 34.86% |
| Gandhinagar | 638,596 | 53.858 | 35.99% |
| Nagpur | 1,582,480 | 124.962 | 36.76% |

| Output field | Definition |
|---|---|
| `dist_lgd` | Numeric LGD district code from the boundary archive. |
| `district_name_boundary_file` | District name as written in the boundary archive. The current district table supplies the display name. |
| `district_area_km2` | Area of the district geometry in square kilometers, subtracting holes. Computed using the WGS84 authalic radius. |
| `building_count` | Number of Google Open Buildings V3 detections above or at the confidence cutoff with a centroid inside the district. |
| `building_footprint_area_km2` | Sum of the published footprint polygon areas for those detections, converted from m² to km². |
| `buildings_per_km2` | Building count divided by district polygon area. |
| `mean_building_area_m2` | Total footprint area in m² divided by building count. A zero count leaves the mean blank. |
| `confidence_threshold` | Inclusive Google detection-score cutoff applied to the row. |

## VEDAS map checks

| Area inspected | What the two public viewers showed |
|---|---|
| Ahmedabad, Vastrapur area | At neighborhood scale, both viewers showed concentrations of buildings along built-up blocks, with open parcels between them. The VEDAS height shading displayed in the viewed window covered a smaller area than the visible Google detections. The two views have different extents and support a qualitative comparison. [Google map](https://researchsites.withgoogle.com/open-buildings?lat=23.036&lng=72.521&zoom=16#explore) · [VEDAS Ahmedabad](https://vedas.sac.gov.in/vapps/3d/eo_ahm_3d/index.html) |
| Gandhinagar, around Town Hall and Udyog Bhawan | The large rectangular blocks northeast of the junction and the institutional complex south of it are visible in both. Google breaks parts of the southern complex into smaller outlines, while VEDAS shows larger connected shapes. That difference can affect building count and mean building size even where the overall footprint looks similar. [Google map](https://researchsites.withgoogle.com/open-buildings?lat=23.224&lng=72.647&zoom=17#explore) · [VEDAS Gandhinagar](https://vedas.sac.gov.in/vapps/3d/eo_gn_3d/index.html) |

These are two urban visual checks. The VEDAS site describes its city models as representing 2018–2020. Google ran V3 inference in May 2023 using imagery of varying dates. Differences may reflect changes on the ground or how the two systems delineated buildings. Nationwide completeness and rural detection quality remain unmeasured. [VEDAS methodology](https://vedas.sac.gov.in/vapps/3d/3d_city/index.html) · [Google dataset history](https://sites.research.google/gr/open-buildings/#open-buildings-download)

## District alignment

The archive has 785 polygon records and 783 positive LGD codes. The footprint workflow preserves those positive boundary codes. For the final 790-row district table, use the same 11 folds and Shahdara exclusion as the team. For each fold, combine the building counts, footprint area, and geographic area first, then recompute density and mean building size. Keep the 19 districts without boundaries blank. The three pilot districts need no folds. [Team aggregation rules](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/main/scripts/build_final.py)

## Running and verification

The pilot uses eight Google S2 Level 6 point tiles. The conservative bounding-box selection for all 783 boundaries identifies 228 candidate tiles. The tool checks that the requested compressed inputs exist and reads each tile in full before writing the table. Supply the original tile files by their Google filenames. The tool reports missing files instead of writing partial district totals. In areas with no detected buildings, check Google imagery coverage before interpreting a zero.

```sh
node district_building_footprints.mjs plan footprint_inputs pilot
node district_building_footprints.mjs summarize footprint_inputs pilot
```

The same commands accept `all` in place of `pilot` for the raw boundary-code national run. To generate the exact pilot geometries for the browser analysis, run `node district_building_footprints.mjs boundaries footprint_inputs pilot`.

The live pilot scanned all eight source tiles (`3959`, `395b`, `395d`, `395f`, `3a2b`, `3a2d`, `3bd3`, `3bd5`) in DuckDB using a grid index for the point-in-polygon join. The three exact district polygons passed validity checks and their interiors did not overlap. The district totals cover four source tiles for Ahmedabad, two for Gandhinagar, and four for Nagpur, with two tiles shared between the Gujarat districts. The exported CSV's area, density, and mean-size values were cross-checked against the live query. The local script was also tested on the actual district polygons with controlled records at both thresholds. The nationwide run has since processed all districts. See `README.md` for those results.
