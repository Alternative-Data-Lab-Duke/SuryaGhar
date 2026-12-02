# Reproducing the district footprint tables

The `reproduce` directory includes the pilot and nationwide scripts, Google catalog snapshot, per-tile totals, and geometry coverage audit. The handoff ZIP also includes a copy of the original boundary archive. The repository checkout can rebuild the output tables from the checkpoint without the archive.

## Rebuild output tables from the checkpoint

Use Node.js 18 or later. Run these commands from the package root.

```sh
cd reproduce
node nationwide_run/build_deliverables.mjs
```

The command writes the CSVs and `quality_checks.json` to `reproduce/Suryaghar_Nationwide_Deliverables/`. It requires every listed tile to be represented once and checks pilot agreement, threshold ordering, district-code coverage, and conservation of counts and area through the LGD folds.

## Rerun the public-source scan

### Download the LGD boundary archive

A fresh scan expects the archive at **`reproduce/LGD_Districts.geojsonl.7z`**, next to `reproduce/district_building_footprints.mjs`. The scripts read `LGD_Districts.geojsonl` from inside the archive using a `tar` implementation with 7z support, such as libarchive's `bsdtar`. macOS ships this implementation as `tar`. [LGD district boundary release](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/districts)

From the root of this deliverables folder, download the release asset if the archive is missing. If you started from the handoff ZIP, the archive is already in place.

```sh
cd reproduce
if [ ! -f LGD_Districts.geojsonl.7z ]; then
  curl --fail --location --retry 3 \
    --output LGD_Districts.geojsonl.7z.part \
    https://github.com/ramSeraph/indian_admin_boundaries/releases/download/districts/LGD_Districts.geojsonl.7z &&
    mv LGD_Districts.geojsonl.7z.part LGD_Districts.geojsonl.7z
fi
```

### Start the scan

Use a fresh copy of `reproduce` without `nationwide_run/tile_results.jsonl` for a fresh scan. Keep `nationwide_run/tile_catalog.json` to reuse the pinned source generations. Run these commands from `reproduce` and use a browser that can reach Google Cloud Storage.

```sh
node district_building_footprints.mjs plan footprint_inputs all > nationwide_run/tile_plan.json
node nationwide_run/server.mjs
```

Open `http://127.0.0.1:49372/` and select **Run or resume scan**. The browser reads the public Google Cloud Storage point archive and computes the district totals in blocks. It saves only tile aggregates inside `reproduce/nationwide_run/`. Keep the browser open during the scan. Reopen it and select **Run or resume scan** after an interruption. The run reuses the catalog's pinned source generations. Use a fresh copy without the checkpoint or catalog to scan a new source release.

After all listed tiles are processed, run the geometry gap audit and rebuild the CSVs from another terminal in `reproduce`.

```sh
node nationwide_run/coverage.mjs
node nationwide_run/folded_areas.mjs
node nationwide_run/build_deliverables.mjs
```

The project reference is pinned to commit `3a4376fddc8772ae95bbe857614cee50cd7f066e`. The 790-code membership and district statuses were checked against that published snapshot. Update the code set and folds if the team adopts a different snapshot. [Team district table](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/3a4376fddc8772ae95bbe857614cee50cd7f066e/outputs/final/suryaghar_district_features.csv) · [Team fold rules](https://github.com/Alternative-Data-Lab-Duke/SuryaGhar/blob/3a4376fddc8772ae95bbe857614cee50cd7f066e/scripts/build_final.py)
