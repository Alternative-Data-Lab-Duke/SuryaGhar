import glob, os
import h5py
import geopandas as gpd

raw = os.path.expanduser("~/Downloads/SuryaGhar_raw")

# 1. Night lights: show what's inside one file
files = sorted(glob.glob(os.path.join(raw, "**", "*.h5"), recursive=True))
print("NASA files found:", len(files))
print("First file:", os.path.basename(files[0]))
print("Last file:", os.path.basename(files[-1]))

keep = ("scale_factor", "add_offset", "_FillValue", "units", "long_name")
with h5py.File(files[0], "r") as f:
    def show(name, obj):
        if isinstance(obj, h5py.Dataset):
            attrs = {k: obj.attrs[k] for k in obj.attrs if k in keep}
            print(" ", name, obj.shape, obj.dtype, attrs)
    f.visititems(show)

# 2. District boundaries: show columns and count
bfile = glob.glob("data/boundaries/*.geojsonl")[0]
d = gpd.read_file(bfile)
print("\nBoundary file:", bfile)
print("Districts:", len(d))
print("CRS:", d.crs)
print("Columns:", list(d.columns))
print(d.drop(columns="geometry").head(3).to_string())