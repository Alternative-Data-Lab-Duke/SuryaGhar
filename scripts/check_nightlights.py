import pandas as pd
import geopandas as gpd

# 1. The duplicate LGD code
d = gpd.read_file("data/boundaries/LGD_Districts.geojsonl")
dup = d[d["dist_lgd"].duplicated(keep=False)].copy()
dup["area_sqkm"] = (dup.to_crs("EPSG:7755").area / 1e6).round(1)
print("Rows sharing an LGD code:")
print(dup[["OBJECTID", "dtname", "stname", "dist_lgd", "year_stat", "remarks", "area_sqkm"]].to_string(index=False))

# 2. Districts with missing months
s = pd.read_csv("outputs/nightlights_district_summary.csv")
m = pd.read_csv("outputs/nightlights_district_month.csv")
short = s[s["months_with_data"] < 12]

print("\nDistricts with fewer than 12 months, by state:")
print(short.groupby("state").size().sort_values(ascending=False).to_string())

print("\nHow many months those districts have:")
print(short["months_with_data"].value_counts().sort_index().to_string())

print("\nMissing district-months, by month:")
print(m[m["ntl_mean"].isna()].groupby("month").size().to_string())

print("\nDistrict-months with under 50% valid pixels, by month:")
print(m[m["pct_valid"] < 50].groupby("month").size().to_string())