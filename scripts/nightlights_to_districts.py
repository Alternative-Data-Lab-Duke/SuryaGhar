import glob, os, re
from collections import defaultdict
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
import geopandas as gpd
import h5py
from rasterio.features import rasterize
from rasterio.transform import from_origin

RAW = os.path.expanduser("~/Downloads/SuryaGhar_raw")
BOUNDARIES = "data/boundaries/LGD_Districts.geojsonl"
OUT = "outputs"
GRP = "HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields/"
LAYER = "AllAngle_Composite_Snow_Free"

# India is covered by a 4 x 4 block of NASA tiles, h24 to h27 and v05 to v08
H0, V0, NT, TILE = 24, 5, 4, 2400
RES = 10.0 / TILE                    # 15 arc seconds, about 500 m
WEST, NORTH = -180 + H0 * 10, 90 - V0 * 10   # 60 E, 40 N
SHAPE = (NT * TILE, NT * TILE)
transform = from_origin(WEST, NORTH, RES, RES)

def month_of(path):
    m = re.search(r"\.A(\d{4})(\d{3})\.", os.path.basename(path))
    dt = datetime(int(m.group(1)), 1, 1) + timedelta(days=int(m.group(2)) - 1)
    return dt.strftime("%Y-%m")

def tile_of(path):
    m = re.search(r"\.h(\d{2})v(\d{2})\.", os.path.basename(path))
    return int(m.group(1)), int(m.group(2))

# 1. Districts: give every pixel a district number (done once)
d = gpd.read_file(BOUNDARIES).to_crs("EPSG:4326")
d = d[d["dist_lgd"] != 0].reset_index(drop=True)   # drop the 2 districts with no LGD code
print("Districts:", len(d))
print("Missing LGD codes:", int(d["dist_lgd"].isna().sum()),
      "| Duplicate LGD codes:", int(d["dist_lgd"].duplicated().sum()))
d["label"] = np.arange(1, len(d) + 1)
labels = rasterize(zip(d.geometry, d["label"]), out_shape=SHAPE,
                   transform=transform, fill=0, dtype="int16")
n = len(d) + 1
total_px = np.bincount(labels.ravel(), minlength=n)
print("Districts with zero pixels:", int((total_px[1:] == 0).sum()))

# 2. Group files by month
files = sorted(glob.glob(os.path.join(RAW, "**", "VNP46A3*.h5"), recursive=True))
by_month = defaultdict(list)
for f in files:
    by_month[month_of(f)].append(f)
print("Months found:", ", ".join(f"{m} ({len(v)} tiles)" for m, v in sorted(by_month.items())))

# 3. For each month: build one India map, then sum per district
rows = []
first = True
for month, tiles in sorted(by_month.items()):
    rad = np.full(SHAPE, np.nan, dtype="float32")
    good = np.zeros(SHAPE, dtype=bool)
    for f in tiles:
        h, v = tile_of(f)
        r0, c0 = (v - V0) * TILE, (h - H0) * TILE
        with h5py.File(f, "r") as hf:
            lat0, lon0 = hf[GRP + "lat"][0], hf[GRP + "lon"][0]
            val = hf[GRP + LAYER][:]
            q = hf[GRP + LAYER + "_Quality"][:]
        if first:
            print(f"Check: first tile top-left lat {lat0:.6f}, lon {lon0:.6f}")
            first = False
        # Safety check: the tile sits where we think it does
        assert abs(lon0 - (WEST + c0 * RES + RES / 2)) < RES, f
        assert abs(lat0 - (NORTH - r0 * RES - RES / 2)) < RES, f
        val = np.where((q == 255) | (val < -900), np.nan, val)
        rad[r0:r0 + TILE, c0:c0 + TILE] = val
        good[r0:r0 + TILE, c0:c0 + TILE] = (q == 0)

    valid = ~np.isnan(rad) & (labels > 0)
    lab = labels[valid]
    s = np.bincount(lab, weights=rad[valid], minlength=n)
    c = np.bincount(lab, minlength=n)
    g = np.bincount(labels[valid & good], minlength=n)

    for i, r in d.iterrows():
        k = r["label"]
        rows.append({
            "dist_lgd": r["dist_lgd"], "district": r["dtname"],
            "state_lgd": r["state_lgd"], "state": r["stname"],
            "month": month,
            "ntl_mean": s[k] / c[k] if c[k] else np.nan,
            "ntl_sum": s[k],
            "pixels_total": int(total_px[k]),
            "pixels_valid": int(c[k]),
            "pct_valid": 100 * c[k] / total_px[k] if total_px[k] else np.nan,
            "pct_good_quality": 100 * g[k] / c[k] if c[k] else np.nan,
        })
    print(f"{month}: done ({len(tiles)} tiles)")

# 4. Save: one row per district per month, plus a one-row-per-district summary
os.makedirs(OUT, exist_ok=True)
long = pd.DataFrame(rows)
long.to_csv(f"{OUT}/nightlights_district_month.csv", index=False)

summary = (long.groupby(["dist_lgd", "district", "state_lgd", "state"], as_index=False)
           .agg(ntl_mean_12m=("ntl_mean", "mean"),
                ntl_sum_monthly_avg=("ntl_sum", "mean"),
                months_with_data=("ntl_mean", "count"),
                avg_pct_valid=("pct_valid", "mean"),
                avg_pct_good_quality=("pct_good_quality", "mean")))
summary.to_csv(f"{OUT}/nightlights_district_summary.csv", index=False)

print("\nSaved", len(long), "monthly rows and", len(summary), "district rows")
print("\nBrightest 5 districts:")
print(summary.nlargest(5, "ntl_mean_12m")[["district", "state", "ntl_mean_12m"]].to_string(index=False))
print("\nDarkest 5 districts:")
print(summary.nsmallest(5, "ntl_mean_12m")[["district", "state", "ntl_mean_12m"]].to_string(index=False))
print("\nDistricts with fewer than 12 months:", int((summary["months_with_data"] < 12).sum()))