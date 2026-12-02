# Surya Ghar: District Solar Readiness Tables

**Which Indian districts are most ready for rooftop solar?**

This project turns satellite maps into a simple table with **one row for every district in India (790)**. For each district, it answers three questions:

* **Solar score:** how much electricity would solar panels make there?
* **Night lights score:** how bright is the district at night? A sign of how many people, homes and businesses use electricity.
* **Buildings:** how many buildings are there, and how much roof space do they roughly offer?

It then combines them into a rough **rooftop solar potential**: how much electricity panels on the district's roofs could make in a year.

Built by the **Duke Alternative Data Lab** with **EkStep's Data DHARA** team, for India's **PM Surya Ghar** rooftop solar scheme. The table is designed to go into the **DHARA Toolkit**, which only accepts tables, not satellite images.

---

## Start here: the main table

**File:** [`outputs/final/suryaghar_district_features.csv`](outputs/final/suryaghar_district_features.csv)

* 790 rows, one per district, keyed by the official **LGD district code** (`dist_lgd`)
* Opens in Excel or Google Sheets
* What every column means: [`outputs/final/data_dictionary.csv`](outputs/final/data_dictionary.csv)

### Example row (rounded)

| dist_lgd | district_name | state_name | status | Solar score | Night lights score | Buildings | Building footprint (sq km) |
|---|---|---|---|---|---|---|---|
| 744 | Anakapalli | Andhra Pradesh | exact | 4.14 | 1.84 | 410,018 | 35.5 |

**How to read it:** in Anakapalli, a 1 kW solar setup makes about **4.1 units of electricity a day** (about 1,510 a year). Its night lights score of **1.84** means it's a moderately lit district: towns and villages rather than a big city. For comparison, New Delhi is about 65. It has about **410,000 buildings** covering about **35 sq km** of ground, or about 100 buildings per sq km. If panels went on 30% of that roof space, they could make roughly **1,600 GWh (1.6 billion units) of electricity a year**.

### The columns that matter most

| Column | What it means | Range across India |
|---|---|---|
| `pvout_daily_kwh_per_kwp` | **Solar score.** Average daily electricity from 1 kW of solar panels (kWh) | 2.99 (Kurung Kumey, Arunachal Pradesh) to 4.83 (Lahaul and Spiti, Himachal Pradesh) |
| `ntl_mean_12m` | **Night lights score.** Average night-time brightness over 12 months | 0.03 (Saitual, Mizoram) to 65.2 (New Delhi) |
| `bldg_footprint_area_km2` | **Roof space (rough).** Total ground covered by buildings, in sq km | 0.08 (Niuland, Nagaland) to 257 (Pune) |
| `bldg_per_km2` | **How built-up.** Buildings per sq km | 0.4 (Dibang Valley, Arunachal Pradesh) to 2,124 (Hyderabad) |

| `est_rooftop_gwh_per_year` | **Rooftop solar potential (estimate).** Electricity rooftop panels could make in a year, in GWh (million units) | 3.5 (Niuland, Nagaland) to 12,269 (Pune) |

The building columns all start with `bldg_` and come from Google Open Buildings V3, counting buildings Google was at least 75% confident about.

### How the rooftop estimate works

The two `est_` columns are **estimates, not measurements**. They combine our columns with two published rules of thumb:

| Assumption | Value used | Source |
|---|---|---|
| Share of building footprint usable for panels | **30%** | Studies of Indian cities put this between 25% and 50%. We use the cautious end. |
| Roof space needed per 1 kW of panels | **10 sq m** | MNRE rooftop solar FAQ |

```
est_rooftop_capacity_mw  = roof space x 30% / 10 sq m per kW
est_rooftop_gwh_per_year = capacity x yearly solar output per kW
```

**India total:** about **748 GW** of capacity, making about **1,156 TWh** a year. For comparison, CEEW (2023) estimated 637 GW of rooftop potential for homes only, using a different, survey-based method. Ours counts all buildings, so it's in the same range. The assumptions can be changed in `scripts/add_rooftop_potential.py`, and the script rerun.

Most other columns are quality checks that show how much data went into each score.

### How much to trust each row (`status` column)

| Status | Count | Meaning |
|---|---|---|
| **exact** | 740 | The district's border on our map matches the district today |
| **approximate** | 31 | Close but not perfect, for example a district that was recently split or merged. The `notes` column explains why. |
| **no data** | 19 | A new district with no public border map yet |

---

## What's in this repo

```
SuryaGhar/
├── README.md                  ← you are here
├── DATA_PROCESSING.md         ← full step-by-step method
├── requirements.txt           ← Python packages needed
├── scripts/                   ← all the code
├── building_footprints/       ← building counts and footprint area per district (Google Open Buildings)
└── outputs/
    ├── final/                 ← the finished tables
    │   ├── suryaghar_district_features.csv           (main table: solar, night lights, buildings, rooftop potential)
    │   ├── suryaghar_nightlights_district_month.csv  (night lights by month)
    │   ├── data_dictionary.csv                       (what each column means)
    │   └── lgd_districts_2026-11-28.csv              (official district list we matched to)
    └── (in-between files used to build the final tables)
```

---

## Data sources

| Data | What it is | Period | License |
|---|---|---|---|
| **NASA Black Marble (VNP46A3)** | Monthly satellite photos of India at night, about 450 m detail | Nov 2025 to Oct 2026 | NASA open data |
| **Global Solar Atlas v2.13 (PVOUT)** | Solar electricity potential for every ~0.9 km square, from the World Bank and Solargis | Long-term average up to 2025 | CC BY 4.0 + Global Solar Atlas terms |
| **District boundaries (LGD_Districts)** | Official district borders with LGD codes, from Bharatmaps (NIC), archived at [ramSeraph/indian_admin_boundaries](https://github.com/ramSeraph/indian_admin_boundaries) | Around 2023 to 2024 | CC0 (credit DataMeet and the government source) |
| **Google Open Buildings V3** | Outlines of buildings detected from satellite images, summarised per district in `building_footprints/` | Model run May 2023, imagery of varying dates | CC BY 4.0 |
| **LGD district list** | The government's current official list of districts and codes, from [ramseraph.github.io/opendata/lgd](https://ramseraph.github.io/opendata/lgd) | 28 Nov 2026 | Government open data |

The raw satellite files (about 12 GB) are too large for GitHub. They're stored in the Data DHARA Google Drive folder **"Surya Ghar raw data"**.

---

## How it was made (short version)

1. **Night lights:** joined NASA's 16 map pieces covering India into one map per month, removed cloudy and poor-quality spots, and averaged the brightness of every square inside each district. Then averaged the 12 months.
2. **Solar:** took the Global Solar Atlas values for every ~0.9 km square inside each district and averaged them. We did not recalculate solar output ourselves.
3. **Buildings:** counted Google Open Buildings detections inside each district and added up their footprint area (details in [`building_footprints/README.md`](building_footprints/README.md)).
4. **Matched to today's official district list:** folded districts that no longer exist back into their parents, added new districts, and used official names and codes.

**Full details, choices and checks:** [`DATA_PROCESSING.md`](DATA_PROCESSING.md)

---

## Quick sense check

* **Brightest at night:** New Delhi, Mumbai, Kolkata, East Delhi, Hyderabad
* **Darkest at night:** remote hill districts such as Saitual, Leh, Anjaw, Lahaul and Spiti
* **Sunniest:** Lahaul and Spiti, and western Rajasthan (Jodhpur, Phalodi, Balotra, Pali)
* **Least sunny:** Arunachal Pradesh (Kurung Kumey, Kra Daadi, Shi Yomi)
* **Most built-up:** Hyderabad, Kolkata, Chennai and Delhi
* **Most roof space in total, and so the highest rooftop solar potential:** Pune, Bengaluru Urban, Jaipur, Nashik, Ahmedabad
* **Cross-check:** districts with more buildings per sq km are also brighter at night (correlation 0.89). The two datasets come from different sources, so this agreement supports both.

---

## Known limits

* **19 new districts have no data yet** (6 in Ladakh, 3 in Delhi, and others). There's no public border map for them, so their area is still counted inside the district they were split from.
* **Delhi was reorganised**, so Delhi rows use the older layout.
* **Night lights aren't adjusted for population.** A small, crowded city district will score high.
* **The solar score is a long-term average**, not specific to these 12 months.
* **Building footprint is not usable roof area.** It's a first estimate of roof space. It doesn't account for shade, roof shape or water tanks, and it counts homes, shops and factories alike.
* **The rooftop potential columns are rough estimates.** They assume the same 30% usable share everywhere, while real roofs vary by district and building type. Use them to compare and rank districts, not as exact figures.
* **The building data is older.** Google's model ran in May 2023 on images of varying dates, while night lights are Nov 2025 to Oct 2026. That's fine for comparing districts, but not for exact current counts.
* **The 75% confidence cut-off matters.** At 65%, Google finds about 515 million buildings instead of 292 million. All four cut-offs are in `building_footprints/`.
* **Leh Ladakh and South Andamans** may be missing some buildings (`bldg_coverage_status` = catalog_gap).
* **Night lights work as a signal in India**, where most places light up at night. They may be less useful in places that limit outdoor lighting.

---

## Next steps

* Agree on the **building confidence cut-off** (currently 75%) and the **rooftop assumptions** (30% usable, 10 sq m per kW)
* Put the main table through the **DHARA Toolkit** and check how well it matches district codes
* **Check the numbers** against independent district data, such as population or income

---

## How to rerun it

You'll need Python 3 and the raw files from the Drive folder.

```bash
# 1. Set up
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 2. Get the district boundaries
mkdir -p data/boundaries data/solar outputs
curl -L -o data/boundaries/LGD_Districts.geojsonl.7z https://github.com/ramSeraph/indian_admin_boundaries/releases/download/districts/LGD_Districts.geojsonl.7z
python -c "import py7zr; py7zr.SevenZipFile('data/boundaries/LGD_Districts.geojsonl.7z').extractall('data/boundaries')"

# 3. Put the raw files in place
# NASA .h5 files  -> ~/Downloads/SuryaGhar_raw/
# Solar zip       -> unzip into data/solar/

# 4. Run the steps in order
python scripts/nightlights_to_districts.py
python scripts/solar_to_districts.py
python scripts/check_lgd.py
python scripts/build_final.py
python scripts/add_building_footprints.py   # adds the building columns
python scripts/add_rooftop_potential.py     # adds the rooftop solar estimates
```

The `check_*.py` scripts are optional checks. `check_lgd.py` downloads the official district list as of the day you run it, so results can change if districts change.

---

## Contributing

`main` is protected. To add or change anything:

1. Create a new branch: `git checkout -b your-branch-name`
2. Make your changes and push the branch
3. Open a **pull request** on GitHub
4. One team member reviews and approves it before it's merged

---

## Credits

* NASA Black Marble (VNP46A3), distributed by NASA LAADS DAAC
* Global Solar Atlas 2.0, developed and operated by Solargis s.r.o. on behalf of the World Bank Group, using Solargis data, with funding from the Energy Sector Management Assistance Program (ESMAP)
* District boundaries: Bharatmaps / NIC, via DataMeet and ramSeraph
* Building footprints: Google Research, Open Buildings V3 (CC BY 4.0)
* LGD district list: Local Government Directory, Government of India
