import glob, os, re
from collections import defaultdict
from datetime import datetime, timedelta
import numpy as np
import h5py

RAW = os.path.expanduser("~/Downloads/SuryaGhar_raw")
GRP = "HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields/"

def to_date(year, doy):
    return datetime(int(year), 1, 1) + timedelta(days=int(doy) - 1)

obs = defaultdict(list)
made = {}
for f in sorted(glob.glob(os.path.join(RAW, "**", "VNP46A3*.h5"), recursive=True)):
    name = os.path.basename(f)
    m = re.search(r"\.A(\d{4})(\d{3})\.h\d{2}v\d{2}\.\d{3}\.(\d{4})(\d{3})", name)
    month = to_date(m.group(1), m.group(2)).strftime("%Y-%m")
    made[month] = to_date(m.group(3), m.group(4)).strftime("%Y-%m-%d")
    with h5py.File(f, "r") as hf:
        num = hf[GRP + "AllAngle_Composite_Snow_Free_Num"][:]
    num = num[num != 65535]
    obs[month].append(num.mean())

print("Month    | File made on | Avg passes per pixel")
for month in sorted(obs):
    print(f"{month}  | {made[month]}   | {np.mean(obs[month]):.1f}")