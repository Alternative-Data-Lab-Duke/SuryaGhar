import pandas as pd
import geopandas as gpd

lgd = pd.read_csv("data/boundaries/lgd_districts_current.csv")
b = gpd.read_file("data/boundaries/LGD_Districts.geojsonl", ignore_geometry=True)
b = b[b["dist_lgd"] != 0]
pd.set_option("display.width", 200)

print("1. LGD rows for Puducherry, Delhi and Ladakh:")
mask = lgd["state_name"].str.contains("Puducherry|Delhi|Ladakh", case=False, na=False)
print(lgd[mask].to_string(index=False))

print("\n2. Our boundary file rows for the same places:")
mask = b["stname"].str.contains("PUDUCHERRY|DELHI|LADAKH", case=False, na=False)
print(b[mask][["dist_lgd", "dtname", "stname", "dtcode11", "year_stat"]].to_string(index=False))

print("\n3. New LGD districts, with their Census 2011 codes:")
new = lgd[~lgd["district_code"].isin(b["dist_lgd"])]
print(new.to_string(index=False))

print("\n4. Do those Census 2011 codes point to one of our districts?")
b["dtcode11_num"] = pd.to_numeric(b["dtcode11"], errors="coerce")
new = new.assign(c11=pd.to_numeric(new["district_census_2011_code"], errors="coerce"))
m = new.merge(b[["dtcode11_num", "dist_lgd", "dtname"]], left_on="c11", right_on="dtcode11_num", how="left")
print(m[["district_code", "district_name", "state_name", "c11", "dist_lgd", "dtname"]].to_string(index=False))