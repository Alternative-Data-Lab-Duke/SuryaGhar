# Surya Ghar district tables

District level tables for the Duke Alternative Data Lab and EkStep Data DHARA Surya Ghar project. They turn satellite night lights and solar potential maps into one row per Indian district, keyed by LGD district code, because the DHARA Toolkit only takes tables.

## Outputs (in `outputs/final/`)

| File | What it is |
|---|---|
| `suryaghar_district_features.csv` | Main table. One row per current LGD district (790), with night lights and solar potential |
| `suryaghar_nightlights_district_month.csv` | Night lights by district and month (771 districts x 12 months) |
| `data_dictionary.csv` | What every column means |
| `lgd_districts_2026-11-28.csv` | The LGD district list the table was checked against |

## Data sources

* **NASA Black Marble night lights, VNP46A3 monthly (Collection 2):** Nov 2025 to Oct 2026, the 16 tiles covering India (h24 to h27, v05 to v08), 192 HDF5 files, about 12 GB. Layer used: `AllAngle_Composite_Snow_Free`, in nW/cm2/sr. Source: NASA LAADS DAAC. Raw files are in the Data DHARA Drive folder "Surya Ghar raw data".
* **Global Solar Atlas PVOUT, World file, v2.13:** long-term average daily output of 1 kWp of solar panels (kWh/kWp per day), about 1 km pixels. License: CC BY 4.0 plus the Global Solar Atlas terms of use.
* **District boundaries:** `LGD_Districts` from github.com/ramSeraph/indian_admin_boundaries (from LGD/Bharatmaps, CC0; attribute DataMeet and the government source).
* **Current LGD district list:** ramseraph.github.io/opendata/lgd (copy of lgdirectory.gov.in), snapshot of 28 Nov 2026.

## Method

1. Each month, join the 16 night lights tiles into one India map and blank out missing pixels (quality flag 255).
2. Assign every pixel to the district that contains its centre.
3. Average per district: 12 monthly means for night lights, and one long-term average for solar.
4. Match to the current LGD list: fold districts that no longer exist back into their parents, use official LGD names, and flag anything approximate.

## Why Nov 2025 and not Nov 2026

NASA's Nov 2026 file was released early, on 13 Nov 2026, and had only 0.5 passes per pixel. Normal months have 6 to 16. We replaced it with Nov 2025 to get 12 full months.

## Known limits (see the `status` and `notes` columns)

* 740 rows exact, 31 approximate, 19 no data.
* 9 Rajasthan districts scrapped in Dec 2024, plus Mahe and Yanam, are folded back into their parent districts.
* 19 newer districts (Ladakh, Delhi, MP, Arunachal, Andhra, Gujarat, Haryana, Goa, Nagaland) have no public boundary yet. Their parent district's values still cover the pre-split area.
* Delhi was redrawn, so Delhi values use older boundaries. Shahdara is not in the current LGD list and is left out.
* Mirpur and Muzaffarabad have no LGD code and are not included.
* Night lights in monsoon months (Jun to Aug) have more cloud gaps. See `pct_valid`.
* Rooftop data is not included yet. VEDAS covers only 3 cities.

## How to rerun

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Boundaries
mkdir -p data/boundaries data/solar outputs
curl -L -o data/boundaries/LGD_Districts.geojsonl.7z https://github.com/ramSeraph/indian_admin_boundaries/releases/download/districts/LGD_Districts.geojsonl.7z
python -c "import py7zr; py7zr.SevenZipFile('data/boundaries/LGD_Districts.geojsonl.7z').extractall('data/boundaries')"

# Put the raw NASA .h5 files in ~/Downloads/SuryaGhar_raw/ and unzip the solar file into data/solar/

python scripts/check_files.py
python scripts/check_months.py
python scripts/nightlights_to_districts.py
python scripts/check_nightlights.py
python scripts/solar_to_districts.py
python scripts/check_lgd.py          # also saves the current LGD list
python scripts/build_final.py
```

Note: `check_lgd.py` downloads the LGD list as of the day you run it, so results can change if districts change.
## Full method

See [METHODS.md](METHODS.md) for the detailed geospatial processing steps.
