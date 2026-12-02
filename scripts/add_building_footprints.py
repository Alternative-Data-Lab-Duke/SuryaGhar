"""Add Google Open Buildings V3 district metrics to the main Surya Ghar table.

Run after build_final.py. Reads the 0.75-confidence building table in
building_footprints/ and adds its columns to
outputs/final/suryaghar_district_features.csv, matched on dist_lgd.
Existing columns are left exactly as they are.
"""
import pandas as pd

MAIN = "outputs/final/suryaghar_district_features.csv"
BLDG = "building_footprints/district_footprints_current_lgd_075.csv"

# New column name in the main table <- column in the building table
COLUMNS = {
    "district_area_km2": "district_area_km2",
    "bldg_count": "building_count",
    "bldg_footprint_area_km2": "building_footprint_area_km2",
    "bldg_per_km2": "buildings_per_km2",
    "bldg_mean_area_m2": "mean_building_area_m2",
    "bldg_confidence_threshold": "confidence_threshold",
    "bldg_coverage_status": "footprint_coverage_status",
}

# Read everything as text so existing values are written back unchanged
main = pd.read_csv(MAIN, dtype=str, keep_default_na=False)
bldg = pd.read_csv(BLDG, dtype=str, keep_default_na=False)

# Rerunning is safe: drop any building columns added before
main = main.drop(columns=[c for c in COLUMNS if c in main.columns])

# Checks before joining
assert len(main) == 790 and main["dist_lgd"].is_unique, "Main table should have 790 unique districts"
assert len(bldg) == 790 and bldg["dist_lgd"].is_unique, "Building table should have 790 unique districts"
assert set(main["dist_lgd"]) == set(bldg["dist_lgd"]), "District codes differ between the two tables"
assert set(bldg["confidence_threshold"]) == {"0.75"}, "Expected the 0.75 confidence table"
status = main.set_index("dist_lgd")["status"]
assert (bldg.set_index("dist_lgd")["team_boundary_status"] == status.reindex(bldg["dist_lgd"])).all(), \
    "District status differs between the two tables"

extra = bldg[["dist_lgd"] + list(COLUMNS.values())].rename(columns={v: k for k, v in COLUMNS.items()})
out = main.merge(extra, on="dist_lgd", how="left", validate="one_to_one")

# Checks after joining
assert len(out) == 790
no_data = out["status"] == "no data"
assert (out.loc[no_data, "bldg_count"] == "").all(), "No-data districts should have blank building values"
assert (out.loc[~no_data, "bldg_count"] != "").all(), "Every district with a boundary should have building values"

out.to_csv(MAIN, index=False)

counts = pd.to_numeric(out["bldg_count"], errors="coerce")
print(f"Added {len(COLUMNS)} columns to {MAIN}")
print(f"Rows: {len(out)} | Columns: {len(out.columns)}")
print(f"Districts with building data: {counts.notna().sum()} | Total buildings: {int(counts.sum()):,}")
print("Coverage status:", out["bldg_coverage_status"].value_counts().to_dict())
