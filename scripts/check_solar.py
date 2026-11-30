import glob
import rasterio

tifs = sorted(glob.glob("data/solar/**/*.tif", recursive=True))
print("TIF files found:", len(tifs))
for t in tifs:
    print(" ", t)

for t in tifs:
    with rasterio.open(t) as src:
        print("\nFile:", t)
        print("  Size (cols x rows):", src.width, "x", src.height)
        print("  CRS:", src.crs)
        print("  Pixel size (degrees):", src.res)
        print("  Bounds:", src.bounds)
        print("  Data type:", src.dtypes[0], "| No-data value:", src.nodata)
        print("  Tags:", src.tags())
        # Read a small window over central India to see typical values
        win = src.window(77, 20, 78, 21)
        sample = src.read(1, window=win)
        print("  Sample values near 20N 77E (min / max):", sample.min(), "/", sample.max())