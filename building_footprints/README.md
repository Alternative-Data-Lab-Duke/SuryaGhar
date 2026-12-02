# Surya Ghar district building footprints

## Results

This delivery provides Google Open Buildings V3 statistics for the same 790 LGD codes as the Surya Ghar district table. The primary CSV uses a **0.75 inclusive confidence cutoff**. A separate table includes **0.65, 0.70, 0.75, and 0.85** for sensitivity analysis.

| Confidence cutoff | Detected buildings | Detected footprint area (km²) | Weighted mean footprint (m²) |
|---:|---:|---:|---:|
| 0.65 | 515,085,311 | 33,359.890 | 64.77 |
| 0.70 | 410,594,649 | 30,043.963 | 73.17 |
| **0.75** | **292,230,417** | **24,931.726** | **85.32** |
| 0.85 | 65,418,353 | 9,452.490 | 144.49 |

All four cutoffs have positive detections in the same 771 current districts. Counts and areas sum the observed detections in the 790-code table, including the two districts with potential catalog gaps. Mean footprint is weighted by detected building count. Relative to 0.65, the primary cutoff retains 56.73% of detections and 74.74% of detected footprint area. The difference is consistent with the lower-confidence additions being smaller on average. These are source detection scores, and their relationship to precision can vary by place. [Google Open Buildings V3](https://sites.research.google/gr/open-buildings/)

## Files

| File | Use |
|---|---|
| `district_footprints_current_lgd_075.csv` | Join 790 rows on `dist_lgd` to the team's district table. Contains the official LGD district and state names, count, footprint area, density, mean footprint, and the threshold. |
| `district_footprints_current_lgd_all_cutoffs.csv` | Explore all four cutoffs with 3,160 rows. The key is `dist_lgd` plus `confidence_threshold`. |
| `district_footprints_boundary_codes_all_cutoffs.csv` | Inspect 783 original boundary codes at all four cutoffs. Includes the raw codes superseded by the team crosswalk. |
| `lgd_boundary_crosswalk.csv` | Trace each source code to its current code, exclusion, or missing geometry. |
| `cutoff_summary.csv` | Compare national totals across the four cutoffs. |
| `tile_coverage_audit.csv` and `quality_checks.json` | Verify the source objects, processing coverage, pilot comparison, and LGD folds. |
| `data_dictionary.csv` | Column definitions and units. |
| `Pilot_and_VEDAS_Checks.md` | Prior three-district results and the two urban visual checks. |
| `Reproduction.md` and `reproduce/` | Rebuild the tables from the packaged per-tile checkpoint or rerun the public-source processing. |

## Coverage and validation

- Processed all **211 published source tiles** among 228 conservative bounding-box candidates. The published files total 15.3 GB compressed and contain 610,337,913 point records, including records outside the district polygons. Only the aggregated checkpoint is in the package.
- A conservative district geometry audit ruled out 14 of the 17 unlisted candidate tiles. The three remaining tiles may touch **Leh Ladakh (LGD 9)** or **South Andamans (LGD 602)**. Both rows have positive observations and carry a `catalog_gap` flag. Published tile coverage does not establish imagery completeness or detection recall. [Google coverage and accuracy notes](https://sites.research.google/gr/open-buildings/#open-buildings-faq)
- Matched the team's pinned 790-code set. The crosswalk applies 11 retired-source folds to nine parents, excludes Shahdara (671), and keeps metrics blank for 19 current codes without boundary geometry. Folded counts and detected areas are summed. Density is recomputed using the union of contributing district polygons. Mean building size is recomputed from the summed count and footprint area. [Team fold rules](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/3a4376fddc8772ae95bbe857614cee50cd7f066e/scripts/build_final.py)
- The boundary overlap audit found 729,033 centroids in both the Jalore (104) and Sanchor (779) polygons. All were counted once, under lower code 104. Both codes map to current LGD 104. The polygon union also removes 4,843.309 km² of double-counted area from that district's density denominator. The raw Sanchor zero reflects the assignment rule, and the raw rows should be read with the crosswalk.
- Reproduced all three independent pilot building counts exactly at 0.75. Footprint area differences were below 0.35 m² per pilot district and reflect the pilot CSV's rounding. Automated checks also verified that counts and areas decrease as the cutoff rises and that the LGD folds conserve counts and footprint area after the exclusion.
- The VEDAS checks showed similar broad urban development patterns in the two neighborhoods examined, with differences in whether parts of a complex were drawn as one footprint or several. Nationwide rural recall and solar suitability were outside the visual pilot. [ISRO VEDAS methodology](https://vedas.sac.gov.in/vapps/3d/3d_city/index.html)

## Method and attribution

Google's point files contain each detected polygon's centroid, area, and score. Each centroid was assigned to a district polygon before aggregating counts and footprint areas. The geographic denominator is the full district polygon area, with holes excluded. Footprint area is a district-scale proxy for roof space. Building usage, shade, roof structure, and installation suitability were outside this phase. [Google data format](https://sites.research.google/gr/open-buildings/#open-buildings-data-format)

Building detections are credited to Google Research's **Open Buildings V3** under **CC BY 4.0**. The S2 point objects are pinned by generation in the tile audit. District shapes are from **LGD/Bharatmaps**, as distributed by the public boundary archive. The project table and fold rules are pinned to commit `3a4376fddc8772ae95bbe857614cee50cd7f066e`. [Google license and attribution](https://sites.research.google/gr/open-buildings/#open-buildings-faq) · [Boundary archive](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/districts) · [Team methods](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/main/DATA_PROCESSING.md)
