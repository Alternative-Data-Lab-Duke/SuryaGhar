"""Estimate rooftop solar potential per district.

Run after add_building_footprints.py. Adds two estimated columns to
outputs/final/suryaghar_district_features.csv:

  est_rooftop_capacity_mw   = footprint area x usable share / area per kW
  est_rooftop_gwh_per_year  = capacity x yearly solar output per kW

These are estimates built on two assumptions (below), not measurements.
Existing columns are left exactly as they are.
"""
import pandas as pd

MAIN = "outputs/final/suryaghar_district_features.csv"

# Assumptions (change here and rerun to test other values)
USABLE_ROOF_SHARE = 0.30  # share of building footprint usable for panels.
                          # Indian city studies put this between 25% and 50%;
                          # 30% is at the cautious end.
ROOF_M2_PER_KW = 10.0     # shadow-free roof area needed per 1 kW of panels
                          # (MNRE rooftop solar FAQ: about 10 sq m per kW).

NEW = ["est_rooftop_capacity_mw", "est_rooftop_gwh_per_year"]

main = pd.read_csv(MAIN, dtype=str, keep_default_na=False)
assert len(main) == 790 and main["dist_lgd"].is_unique
assert "bldg_footprint_area_km2" in main.columns, "Run add_building_footprints.py first"
main = main.drop(columns=[c for c in NEW if c in main.columns])  # safe to rerun

footprint_m2 = pd.to_numeric(main["bldg_footprint_area_km2"], errors="coerce") * 1e6
yearly_kwh_per_kw = pd.to_numeric(main["pvout_yearly_kwh_per_kwp"], errors="coerce")

capacity_kw = footprint_m2 * USABLE_ROOF_SHARE / ROOF_M2_PER_KW
energy_kwh = capacity_kw * yearly_kwh_per_kw

main["est_rooftop_capacity_mw"] = (capacity_kw / 1e3).map(lambda v: "" if pd.isna(v) else f"{v:.3f}")
main["est_rooftop_gwh_per_year"] = (energy_kwh / 1e6).map(lambda v: "" if pd.isna(v) else f"{v:.3f}")

# Checks
no_data = main["status"] == "no data"
assert (main.loc[no_data, NEW] == "").all().all(), "No-data districts should stay blank"
assert (main.loc[~no_data, NEW] != "").all().all(), "Every district with data should get an estimate"

main.to_csv(MAIN, index=False)

cap = pd.to_numeric(main["est_rooftop_capacity_mw"], errors="coerce")
gwh = pd.to_numeric(main["est_rooftop_gwh_per_year"], errors="coerce")
print(f"Assumptions: {USABLE_ROOF_SHARE:.0%} of footprint usable, {ROOF_M2_PER_KW:g} sq m per kW")
print(f"Rows: {len(main)} | Columns: {len(main.columns)} | Districts with estimates: {cap.notna().sum()}")
print(f"India total: {cap.sum() / 1e3:,.0f} GW of capacity, {gwh.sum() / 1e3:,.0f} TWh a year")
