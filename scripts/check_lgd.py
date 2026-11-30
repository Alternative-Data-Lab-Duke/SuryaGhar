import io, re, urllib.request
import pandas as pd

# 1. Get the latest official LGD district list (the file name changes daily, so find it first)
meta = urllib.request.urlopen("https://ramseraph.github.io/opendata/lgd/data/metadata.json", timeout=60).read().decode()
url = re.search(r"https://[^\"]*/districts\.[0-9a-f]+\.parquet", meta).group(0)
print("LGD file:", url)
lgd = pd.read_parquet(io.BytesIO(urllib.request.urlopen(url, timeout=60).read()))
print("Current LGD districts:", len(lgd))
print("Columns:", list(lgd.columns))
lgd.to_csv("data/boundaries/lgd_districts_current.csv", index=False)

code_col = next(c for c in lgd.columns if "district" in c.lower() and "code" in c.lower())
name_col = next(c for c in lgd.columns if "district" in c.lower() and "name" in c.lower()
                and "local" not in c.lower())
print("Using columns:", code_col, "and", name_col)
lgd[code_col] = pd.to_numeric(lgd[code_col], errors="coerce")

# 2. Compare with our table
ours = pd.read_csv("outputs/solar_district.csv")
ours_codes, lgd_codes = set(ours["dist_lgd"]), set(lgd[code_col].dropna().astype(int))

old = ours[~ours["dist_lgd"].isin(lgd_codes)]
print(f"\nIn our file but NOT in current LGD ({len(old)}):")
print(old[["dist_lgd", "district", "state"]].to_string(index=False))

new = lgd[~lgd[code_col].isin(ours_codes)]
print(f"\nIn current LGD but NOT in our file ({len(new)}):")
print(new[[code_col, name_col] + [c for c in lgd.columns if "state" in c.lower() and "name" in c.lower()][:1]].to_string(index=False))

# 3. Same code, different name (could be a rename or a mismatch)
m = ours.merge(lgd[[code_col, name_col]], left_on="dist_lgd", right_on=code_col)
diff = m[m["district"].str.lower().str.replace(" ", "") != m[name_col].str.lower().str.replace(" ", "")]
print(f"\nSame code, different spelling or name ({len(diff)}), first 25:")
print(diff[["dist_lgd", "district", name_col, "state"]].head(25).to_string(index=False))