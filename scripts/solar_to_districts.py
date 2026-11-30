import os
import numpy as np
import pandas as pd
import geopandas as gpd
import rasterio
from rasterio.windows import Window
from rasterio.features import rasterize
from rasterio.transform import rowcol

TIF = "data/solar/World_PVOUT_GISdata_LTAy_AvgDailyTotals_GlobalSolarAtlas-v2_GEOTIFF/PVOUT.tif"
BOUNDARIES = "data/boundaries/LGD_Districts.geojsonl"
OUT = "outputs"

# 1. Districts (same filter as night lights)
d = gpd.read_file(BOUNDARIES).to_crs("EPSG:4326")
d = d[d["dist_lgd"] != 0].reset_index(drop=True)
d["label"] = np.arange(1, len(d) + 1)
print("Districts:", len(d))

# 2. Cut out India only: 60E to 100E, 0N to 40N
# World file starts at 180W, 65N with 120 pixels per degree
with rasterio.open(TIF) as src:
    ppd = round(1 / src.res[0])                      # pixels per degree (120)
    win = Window(col_off=(60 + 180) * ppd, row_off=(65 - 40) * ppd,
                 width=40 * ppd, height=40 * ppd)
    pv = src.read(1, window=win)
    transform = src.window_transform(win)
    print("India window bounds:", rasterio.windows.bounds(win, src.transform))
print("India window size:", pv.shape)

# 3. Give every pixel a district number, then average per district
labels = rasterize(zip(d.geometry, d["label"]), out_shape=pv.shape,
                   transform=transform, fill=0, dtype="int16")
n = len(d) + 1
total = np.bincount(labels.ravel(), minlength=n)
valid = ~np.isnan(pv) & (labels > 0)
lab, vals = labels[valid], pv[valid]
s = np.bincount(lab, weights=vals, minlength=n)
c = np.bincount(lab, minlength=n)
mm = pd.DataFrame({"label": lab, "v": vals}).groupby("label")["v"].agg(["min", "max"])

rows = []
for _, r in d.iterrows():
    k = r["label"]
    if c[k] > 0:
        mean, vmin, vmax = s[k] / c[k], mm.loc[k, "min"], mm.loc[k, "max"]
        method = "district average"
    else:
        # District smaller than one pixel: use the value at its centre
        pt = r.geometry.representative_point()
        row, col = rowcol(transform, pt.x, pt.y)
        mean = vmin = vmax = float(pv[row, col])
        method = "single point (district smaller than a pixel)"
    rows.append({
        "dist_lgd": r["dist_lgd"], "district": r["dtname"],
        "state_lgd": r["state_lgd"], "state": r["stname"],
        "pvout_daily_kwh_per_kwp": mean,
        "pvout_yearly_kwh_per_kwp": mean * 365 if pd.notna(mean) else np.nan,
        "pvout_daily_min": vmin,
        "pvout_daily_max": vmax,
        "solar_pixels_total": int(total[k]),
        "solar_pixels_valid": int(c[k]),
        "solar_pct_valid": 100 * c[k] / total[k] if total[k] else np.nan,
        "solar_value_method": method,
    })

# 4. Save and sense check
os.makedirs(OUT, exist_ok=True)
out = pd.DataFrame(rows)
out.to_csv(f"{OUT}/solar_district.csv", index=False)

print("\nSaved", len(out), "district rows")
print("Districts with no value at all:", int(out["pvout_daily_kwh_per_kwp"].isna().sum()))
print("Districts using single point value:", int((out["solar_value_method"] != "district average").sum()))
cols = ["district", "state", "pvout_daily_kwh_per_kwp", "pvout_yearly_kwh_per_kwp"]
print("\nHighest 5:")
print(out.nlargest(5, "pvout_daily_kwh_per_kwp")[cols].round(2).to_string(index=False))
print("\nLowest 5:")
print(out.nsmallest(5, "pvout_daily_kwh_per_kwp")[cols].round(2).to_string(index=False))
print("\nAll India range (daily):",
      round(out["pvout_daily_kwh_per_kwp"].min(), 2), "to",
      round(out["pvout_daily_kwh_per_kwp"].max(), 2))