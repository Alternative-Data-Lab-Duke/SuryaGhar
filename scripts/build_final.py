import os, re
from collections import defaultdict
import numpy as np
import pandas as pd

OUT = "outputs/final"
os.makedirs(OUT, exist_ok=True)

lgd = pd.read_csv("data/boundaries/lgd_districts_current.csv").rename(
    columns={"district_code": "dist_lgd", "state_code": "state_lgd"})
month = pd.read_csv("outputs/nightlights_district_month.csv")
solar = pd.read_csv("outputs/solar_district.csv")
name_of = dict(zip(solar["dist_lgd"], solar["district"]))
lgd_name = dict(zip(lgd["dist_lgd"], lgd["district_name"]))

def norm(s):
    return re.sub(r"[^a-z]", "", str(s).lower())

def find(state, *names):
    """Find exactly one district in our boundary data by state and name."""
    cand = solar[solar["state"].str.upper() == state.upper()]
    for name in names:
        exact = cand[cand["district"].map(norm) == norm(name)]
        if len(exact) == 1:
            return int(exact["dist_lgd"].iloc[0])
        part = cand[cand["district"].map(norm).str.contains(norm(name))]
        if len(part) == 1:
            return int(part["dist_lgd"].iloc[0])
    raise SystemExit(f"STOP: no unique match for {names} in {state}. Options: {cand['district'].tolist()}")

# Districts no longer in LGD, folded back into their parent
FOLD = {
    769: ("RAJASTHAN", "Jaipur"), 783: ("RAJASTHAN", "Jaipur"),
    778: ("RAJASTHAN", "Jodhpur"), 781: ("RAJASTHAN", "Ajmer"),
    780: ("RAJASTHAN", "Bhilwara"), 773: ("RAJASTHAN", "Sikar"),
    771: ("RAJASTHAN", "Sawai Madhopur"), 776: ("RAJASTHAN", "Ganganagar"),
    779: ("RAJASTHAN", "Jalor", "Jalore"),
    599: ("PUDUCHERRY", "Pondicherry", "Puducherry"),
    601: ("PUDUCHERRY", "Pondicherry", "Puducherry"),
}
DROP = {671}   # Shahdara: not in current LGD after the Delhi redraw

# New LGD districts with no boundary yet: new code -> parent
SPLITS = {
    784: ("MADHYA PRADESH", "Satna"), 785: ("MADHYA PRADESH", "Chhindwara"),
    786: ("ARUNACHAL PRADESH", "Lower Subansiri"), 787: ("ARUNACHAL PRADESH", "West Kameng"),
    788: ("NAGALAND", "Phek"), 789: ("GUJARAT", "Banaskantha", "Banas"),
    790: ("ANDHRA PRADESH", "Prakasam"), 791: ("ANDHRA PRADESH", "Alluri"),
    792: ("HARYANA", "Hisar", "Hissar"), 793: ("GOA", "South Goa"),
    797: ("LADAKH", "Leh"), 798: ("LADAKH", "Leh"), 799: ("LADAKH", "Leh"),
    800: ("LADAKH", "Kargil"), 801: ("LADAKH", "Kargil"), 802: ("LADAKH", "Kargil"),
    794: None, 795: None, 796: None,   # new Delhi districts
}

code_map = {c: c for c in solar["dist_lgd"]}
print("Parent matches (please eyeball these):")
for old, key in FOLD.items():
    code_map[old] = find(*key)
    print(f"  fold  {name_of[old]:<16} -> {name_of[code_map[old]]} ({code_map[old]})")
split_parent = {}
for new, key in SPLITS.items():
    if key:
        split_parent[new] = find(*key)
        print(f"  split {lgd_name[new]:<16} <- {name_of[split_parent[new]]} ({split_parent[new]})")

# 1. Night lights: re-add totals and pixel counts, then recalculate
m = month[~month["dist_lgd"].isin(DROP)].copy()
m["good_px"] = m["pixels_valid"] * m["pct_good_quality"].fillna(0) / 100
m["dist_lgd"] = m["dist_lgd"].map(code_map)
mm = m.groupby(["dist_lgd", "month"], as_index=False)[["ntl_sum", "pixels_total", "pixels_valid", "good_px"]].sum()
mm["ntl_mean"] = mm["ntl_sum"] / mm["pixels_valid"].replace(0, np.nan)
mm["pct_valid"] = 100 * mm["pixels_valid"] / mm["pixels_total"]
mm["pct_good_quality"] = 100 * mm["good_px"] / mm["pixels_valid"].replace(0, np.nan)
ntl = mm.groupby("dist_lgd", as_index=False).agg(
    ntl_mean_12m=("ntl_mean", "mean"), ntl_sum_monthly_avg=("ntl_sum", "mean"),
    ntl_months_with_data=("ntl_mean", "count"), ntl_avg_pct_valid=("pct_valid", "mean"),
    ntl_avg_pct_good_quality=("pct_good_quality", "mean"))

# 2. Solar: pixel-weighted average
s = solar[~solar["dist_lgd"].isin(DROP)].copy()
s["boundary_name"] = s["district"]
s["dist_lgd"] = s["dist_lgd"].map(code_map)
s["w"] = s["pvout_daily_kwh_per_kwp"] * s["solar_pixels_valid"]
sg = s.groupby("dist_lgd", as_index=False).agg(
    district_name_boundary_file=("boundary_name", lambda v: " + ".join(v)),
    w=("w", "sum"), solar_pixels_valid=("solar_pixels_valid", "sum"),
    solar_pixels_total=("solar_pixels_total", "sum"),
    pvout_daily_min=("pvout_daily_min", "min"), pvout_daily_max=("pvout_daily_max", "max"))
sg["pvout_daily_kwh_per_kwp"] = sg["w"] / sg["solar_pixels_valid"]
sg["pvout_yearly_kwh_per_kwp"] = sg["pvout_daily_kwh_per_kwp"] * 365
sg["solar_pct_valid"] = 100 * sg["solar_pixels_valid"] / sg["solar_pixels_total"]
sg = sg.drop(columns="w")

# 3. One row per current LGD district
final = (lgd[["dist_lgd", "district_name", "state_lgd", "state_name"]]
         .merge(sg, on="dist_lgd", how="left").merge(ntl, on="dist_lgd", how="left"))

notes = defaultdict(list)
for old in FOLD:
    notes[code_map[old]].append(f"includes {name_of[old]} (no longer an LGD district), folded back in")
for new, parent in split_parent.items():
    notes[parent].append(f"boundary predates split; still includes area now in {lgd_name[new]}")
    notes[new].append(f"new district carved from {lgd_name.get(parent, name_of[parent])}; no boundary yet")
for code in final.loc[final["state_name"].str.lower() == "delhi", "dist_lgd"]:
    notes[code].append("Delhi districts were redrawn; values use older boundaries"
                       if code not in SPLITS else "new Delhi district after redraw; no boundary yet")

final["notes"] = final["dist_lgd"].map(lambda c: "; ".join(notes.get(c, [])))
final["status"] = np.where(final["ntl_mean_12m"].isna(), "no data",
                  np.where(final["notes"] == "", "exact", "approximate"))
lead = ["dist_lgd", "district_name", "state_lgd", "state_name", "status", "notes", "district_name_boundary_file"]
final = final[lead + [c for c in final.columns if c not in lead]].sort_values(["state_name", "district_name"])
final.to_csv(f"{OUT}/suryaghar_district_features.csv", index=False)

monthly = lgd[["dist_lgd", "district_name", "state_lgd", "state_name"]].merge(
    mm.drop(columns="good_px"), on="dist_lgd", how="inner")
monthly.to_csv(f"{OUT}/suryaghar_nightlights_district_month.csv", index=False)

# 4. Data dictionary
dd = [
    ("dist_lgd", "LGD district code (current LGD list)"),
    ("district_name / state_name / state_lgd", "Official LGD names and state code"),
    ("status", "exact = boundary matches current district; approximate = see notes; no data = no boundary yet"),
    ("notes", "Why a row is approximate or has no data"),
    ("district_name_boundary_file", "District name(s) in the boundary file used for this row"),
    ("ntl_mean_12m", "NASA Black Marble VNP46A3, AllAngle_Composite_Snow_Free: average of 12 monthly district means, Nov 2025 to Oct 2026, nW/cm2/sr"),
    ("ntl_sum_monthly_avg", "Average monthly sum of radiance over all valid pixels in the district (larger districts score higher)"),
    ("ntl_months_with_data", "Months with at least one valid pixel (max 12)"),
    ("ntl_avg_pct_valid", "Average share of district pixels with usable night lights data"),
    ("ntl_avg_pct_good_quality", "Average share of usable pixels with quality flag 0 (good)"),
    ("pvout_daily_kwh_per_kwp", "Global Solar Atlas v2.13 PVOUT: long-term average daily output of 1 kWp of PV, district average"),
    ("pvout_yearly_kwh_per_kwp", "pvout_daily_kwh_per_kwp x 365"),
    ("pvout_daily_min / max", "Lowest and highest pixel values in the district"),
    ("solar_pixels_total / valid, solar_pct_valid", "Pixel counts for the solar layer (about 1 km pixels)"),
]
pd.DataFrame(dd, columns=["column", "description"]).to_csv(f"{OUT}/data_dictionary.csv", index=False)

# 5. Checks
print("\nFinal rows:", len(final), "| unique LGD codes:", final["dist_lgd"].nunique())
print(final["status"].value_counts().to_string())
print("Monthly rows:", len(monthly), "| districts:", monthly["dist_lgd"].nunique())
print("\nSaved to", OUT)