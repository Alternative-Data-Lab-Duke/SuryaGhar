# Methods: from satellite maps to district tables

This explains the geospatial processing behind the Surya Ghar district tables. The core technique is **zonal statistics**: summarising raster pixels (satellite maps) inside vector polygons (district boundaries).

## 1. Inputs

| Dataset | What it is | Format | Pixel size | Coverage used |
|---|---|---|---|---|
| NASA Black Marble VNP46A3 (Collection 2) | Monthly night-time radiance from VIIRS | HDF5, 16 tiles per month | 15 arc-seconds (~500 m) | Nov 2025 to Oct 2026, 192 files, ~12 GB |
| Global Solar Atlas PVOUT v2.13 | Long-term average PV electricity output | GeoTIFF, world file | 30 arc-seconds (~1 km) | India window cut from world file |
| District boundaries (LGD_Districts, ramSeraph/indian_admin_boundaries) | District polygons with LGD codes, from LGD/Bharatmaps | GeoJSONL | Vector | 785 polygons |
| Current LGD district list (ramseraph.github.io/opendata/lgd) | Official district codes and names | Parquet, saved as CSV | Table | 790 districts, 28 Nov 2026 |

All layers use WGS84 latitude/longitude (EPSG:4326), so no reprojection was needed.

## 2. District boundaries
* Loaded 785 polygons.
* Removed Mirpur and Muzaffarabad, which have no LGD code (code 0). 783 districts were processed.

## 3. Night lights

**Mosaicking.** NASA uses 10° x 10° tiles of 2,400 x 2,400 pixels. India is covered by tiles h24 to h27 and v05 to v08 (16 tiles). Each month's tiles were stitched into one 9,600 x 9,600 grid covering 60°E to 100°E and 0°N to 40°N.

**Georeferencing.** Tile positions come from the tile numbers and were checked against the latitude/longitude arrays in each file. The grid's top-left corner is exactly 40°N, 60°E.

**Layer and cleaning.** Layer `AllAngle_Composite_Snow_Free` (nW/cm²/sr, scale factor 1). Pixels with fill value -999.9 or quality flag 255 were set to missing. Pixels with quality flag 0 were counted as good quality.

**Rasterizing districts.** District polygons were burned onto the same grid once, giving each pixel a district ID. A pixel belongs to the district containing its centre. Every district received at least one pixel.

**Zonal statistics (per district, per month).**
* `ntl_mean`: mean radiance of valid pixels
* `ntl_sum`: sum of radiance of valid pixels
* `pct_valid`: valid pixels as a share of all district pixels
* `pct_good_quality`: quality-flag-0 pixels as a share of valid pixels

The yearly figure `ntl_mean_12m` is the average of the 12 monthly means.

**Month quality check.** Average observations per pixel were 6 to 16 for normal months, lowest in the monsoon. The Nov 2026 file was released on 13 Nov 2026 and had 0.5 observations per pixel, so it was replaced with Nov 2025. After this, all districts had 12 months of data, and only 28 district-months (all Jun to Aug) had under 50% valid pixels.

## 4. Solar potential
* Read only the India window (60°E to 100°E, 0°N to 40°N) from the world file: 4,800 x 4,800 pixels.
* Rasterized districts onto that grid with the same pixel-centre rule.
* Calculated the mean, minimum and maximum PVOUT per district, plus pixel counts.
* Units: kWh per kWp per day (long-term average). The yearly value is daily x 365.
* All districts contained at least one valid pixel, so no point-value fallback was used.

## 5. Matching to the current LGD list
The boundary file is older than the 28 Nov 2026 LGD list, so results were matched to the current list.

| Issue | Count | Treatment |
|---|---|---|
| Districts no longer in LGD (Dudu, Jaipur Gramin, Jodhpur Gramin, Kekri, Shahpura, Neem Ka Thana, Gangapur City, Anupgarh, Sanchore, Mahe, Yanam) | 11 | Folded into parent districts by adding raw sums and pixel counts, then recalculating means. Solar means were pixel-weighted. |
| New LGD districts with no public boundary (Maihar, Pandhurna, Keyi Panyor, Bichom, Meluri, Vav-Tharad, Markapuram, Polavaram, Hansi, Kushavati, Outer North, Old Delhi, Central North, Sham, Changthang, Nubra, Zanskar, Drass, Sankoo) | 19 | Kept as rows with no values. Parent districts flagged, since their values still cover the pre-split area. |
| Delhi redrawn | All Delhi rows | Flagged as using older boundaries. Shahdara is not in the current list and was left out. |
| Spelling or name differences | 60 | Official LGD names used. Boundary file names kept in `district_name_boundary_file`. |

Parent districts for Ladakh, Polavaram and Markapuram were checked against official and news sources. Other parent matches are still to be confirmed.

## 6. Results
* Main table: 790 rows, one per current LGD district. 740 exact, 31 approximate, 19 no data.
* Monthly table: 771 districts x 12 months = 9,252 rows.
* Brightest districts: New Delhi, Mumbai, Kolkata, East Delhi, Hyderabad. Darkest: remote hill districts such as Saitual, Leh, Anjaw, Lahul and Spiti.
* Solar range: 2.99 to 4.83 kWh/kWp per day (about 1,090 to 1,760 per year). Highest in Lahul and Spiti and western Rajasthan. Lowest in Arunachal Pradesh.

## 7. Limits
* Pixel-centre rule: border pixels count fully for one district.
* Night lights are not adjusted for population or area.
* Solar is a long-term average, not specific to Nov 2025 to Oct 2026.
* 19 new districts have no boundary, and Delhi uses its older layout.
* Some parent-district matches still need confirming.
* Rooftop data is not included yet.