# Data Processing: From Satellite Maps to District Tables

This document explains, step by step, how we turned satellite maps into one table with a row for each district. It covers **what we did**, **why**, and **how we checked it**.

For a quick overview, see the [README](README.md).

---

## The big picture

Our raw data came as **maps** (pictures made of tiny squares), but the DHARA Toolkit needs **tables**. So for each district, we took every square of the map that falls inside its border and summarised them into one number.

```
 Satellite maps            District borders           One row per district
 (tiny squares)     +      (official map)       →     (numbers in a table)
```

This is called **zonal statistics**: summarising a map inside set areas ("zones"), here districts.

```
Step 1  District borders     Load official borders with LGD codes
Step 2  Night lights         Join tiles → clean → average per district → 12-month average
Step 3  Solar                Cut out India → average per district
Step 4  Match to today       Fold old districts, add new ones, use official names
Step 5  Check & save         Sense checks, final tables, data dictionary
Step 6  Buildings            Add Google Open Buildings counts and footprint area per district
Step 7  Rooftop potential    Estimate rooftop solar capacity and yearly electricity per district
```

---

## Step 1: District borders

**File used:** `LGD_Districts` from Bharatmaps (NIC), archived at [ramSeraph/indian_admin_boundaries](https://github.com/ramSeraph/indian_admin_boundaries).

**Why this file:** it's the only free district border map we found that already includes the official **LGD district code** for every district. Other free maps use older census codes, which would have needed a lot of extra matching.

**What we did:**
* Loaded 785 district borders.
* Removed 2 (Mirpur and Muzaffarabad), because they have no LGD code. **783 districts** were processed.

**Map coordinates:** all files in this project use the same standard latitude/longitude system (WGS84, EPSG:4326), so nothing had to be converted between systems.

---

## Step 2: Night lights

### 2a. The raw data

* **Source:** NASA Black Marble, product **VNP46A3** (monthly), Collection 2, from NASA's LAADS DAAC website.
* **What it shows:** how bright each spot on Earth is at night, measured by the VIIRS sensor on the Suomi NPP satellite.
* **Detail:** each square (pixel) is 15 arc-seconds, about **450 m across** (roughly 0.2 sq km).
* **Units:** nanowatts per square centimetre per steradian (nW/cm²/sr). In practice, a bigger number means brighter.
* **Period:** 12 months, **Nov 2025 to Oct 2026**.
* **Files:** 192 (16 per month × 12 months), about 12 GB.

### 2b. Joining the map pieces (mosaicking)

NASA cuts the world into **10° × 10° pieces** called tiles. India is covered by a **4 × 4 block of 16 tiles** (tile numbers h24 to h27 and v05 to v08). Each tile is 2,400 × 2,400 squares.

For each month, we joined the 16 tiles into **one India map of 9,600 × 9,600 squares**, covering longitude 60°E to 100°E and latitude 0°N to 40°N.

**Placement check:** each tile's position comes from its tile number. We checked this against the latitude and longitude stored inside each file. The map's top-left corner lands exactly at 40°N, 60°E, so the night lights map lines up with the district borders.

### 2c. Choosing the layer

Each NASA file contains several versions of the brightness. We used **`AllAngle_Composite_Snow_Free`**:
* **All angles:** uses every satellite pass, giving the most data
* **Snow free:** NASA's standard layer for places without snow, which covers almost all of India

### 2d. Removing bad data

NASA gives every square a **quality flag**:

| Flag | Meaning | What we did |
|---|---|---|
| 0 | Good quality | Kept, and counted as "good quality" |
| 1, 2 | Usable but lower quality | Kept |
| 255 | No data (for example, clouds all month) | Removed |

Squares with the "missing" value (-999.9) were also removed.

**About clouds:** the satellite can't see through clouds. NASA's monthly product already combines only the clear nights of each month. Where a spot was cloudy all month, it has no data, and we leave it out. The `pct_valid` column shows how much of each district had data.

### 2e. Matching squares to districts

Instead of cutting the map up 783 times, we **coloured in** the district borders on a copy of the same 9,600 × 9,600 grid, so every square knows which district it belongs to. This only has to be done once and is reused for all 12 months. No borders were drawn by hand: the official border file was applied by code.

**Rule:** a square belongs to the district its **centre** falls in. At this size, squares on a border make very little difference to the result. Every district got at least one square.

### 2f. District numbers for each month

For each district and each month:

| Column | How it's worked out |
|---|---|
| `ntl_mean` | Average brightness of **all** usable squares in the district |
| `ntl_sum` | Brightness of all usable squares **added together** |
| `pct_valid` | Usable squares ÷ all squares in the district × 100 |
| `pct_good_quality` | Good-quality squares ÷ usable squares × 100 |

**Why both mean and sum?**
* **Mean** shows how **intense** the lights are. It's fair for comparing small and large districts.
* **Sum** shows the **total** amount of light. Bigger districts score higher. Studies often use it as a rough stand-in for a district's economic size.

### 2g. Checking each month (and why we used Nov 2025)

We counted how many satellite passes went into each month (average passes per square):

| Month | Passes | | Month | Passes |
|---|---|---|---|---|
| Nov 2025 | 14.9 | | May 2026 | 11.5 |
| Dec 2025 | 15.0 | | Jun 2026 | 8.0 |
| Jan 2026 | 16.1 | | Jul 2026 | 6.0 |
| Feb 2026 | 14.7 | | Aug 2026 | 7.1 |
| Mar 2026 | 13.9 | | Sep 2026 | 10.6 |
| Apr 2026 | 13.8 | | Oct 2026 | 14.3 |

The monsoon months are lowest, as expected, because of cloud.

We had first downloaded **Nov 2026**, but it had only **0.5 passes** per square. NASA released it on 13 November 2026, before the month was over, so it was mostly empty. We **replaced it with Nov 2025**, which gives 12 complete months with every calendar month counted once. This matters because night lights change with the seasons, so leaving out a month would skew the yearly average.

### 2h. Yearly score

`ntl_mean_12m` = the average of the 12 monthly `ntl_mean` values.

**Result:** every district has all 12 months. Only 28 district-months, all in the monsoon (Jun to Aug), had less than half their area visible.

---

## Step 3: Solar potential

### 3a. The raw data

* **Source:** Global Solar Atlas v2.13, **PVOUT** layer, World file (GeoTIFF).
* **What it shows:** how much electricity a **1 kW solar setup** would produce each day, as a long-term average. "kWp" (kilowatt-peak) is the standard way panel size is rated.
* **Detail:** each square is 30 arc-seconds, about **0.9 km across** (roughly **0.8 sq km**, a little less in the north of India and a little more in the south).
* **Units:** kWh per kWp per day.
* **Why the World file:** the India-only file hasn't been updated recently. The World file includes data up to 2025.

### 3b. We did not recalculate solar output

The Global Solar Atlas has already done the solar science. Its model accounts for sunshine, clouds, rain, temperature, seasons and normal panel losses. **We used its values as they are.** Our only job was to work out the average for each district.

**About clouds:** because the values are long-term averages over every kind of day (sunny, cloudy, monsoon, winter), clouds are **already included**. That's why cloudy regions like Arunachal Pradesh score lowest. It also means **daily × 365** is a fair estimate of the yearly output.

### 3c. Cutting out India

The world file is 43,200 × 15,000 squares. We read only the India part: **4,800 × 4,800 squares**, covering the same 60°E to 100°E and 0°N to 40°N area as the night lights.

### 3d. District numbers

Same method as night lights: colour in the districts on the same grid, then for each district:

| Column | How it's worked out |
|---|---|
| `pvout_daily_kwh_per_kwp` | Average of **all** squares in the district. **Not** one sample point, and **not** the midpoint of min and max. |
| `pvout_yearly_kwh_per_kwp` | Daily × 365 |
| `pvout_daily_min` / `max` | The least and most sunny squares in the district |
| `solar_pixels_total` | How many solar squares fall in the district. Each square is about 0.8 sq km, so this is **not** the district's area in sq km. For the exact area, use `district_area_km2` in the building footprints table. |
| `solar_pixels_valid` | How many of those squares have solar data |
| `solar_pct_valid` | Valid ÷ total × 100 (100% for every district) |

We had a backup rule for districts smaller than one square (use the value at the district's centre), but **no district needed it**. Every district had at least one full square.

---

## Step 4: Matching to today's official district list

The border map is from around 2023 to 2024, but districts keep changing. We compared it with the **official LGD list of 28 November 2026 (790 districts)** and fixed every difference.

### 4a. Districts that no longer exist (11): folded into their parents

| Old district | Folded into |
|---|---|
| Dudu, Jaipur Gramin | Jaipur |
| Jodhpur Gramin | Jodhpur |
| Kekri | Ajmer |
| Shahpura | Bhilwara |
| Neem Ka Thana | Sikar |
| Gangapur City | Sawai Madhopur |
| Anupgarh | Ganganagar |
| Sanchore | Jalore |
| Mahe, Yanam | Puducherry |

The 9 Rajasthan districts were created in 2023 and scrapped in December 2024. Mahe and Yanam are no longer listed as separate districts.

**How we combined them:** we added up the raw totals and square counts first, then recalculated the averages. Averaging two averages would give small districts too much weight.

### 4b. New districts with no border map yet (19): kept as "no data"

| New district | Carved from |
|---|---|
| Sham, Nubra, Changthang | Leh Ladakh (Ladakh) |
| Zanskar, Drass, Sankoo | Kargil (Ladakh) |
| Outer North, Old Delhi, Central North | Delhi (redrawn) |
| Maihar | Satna (Madhya Pradesh) |
| Pandhurna | Chhindwara (Madhya Pradesh) |
| Keyi Panyor | Lower Subansiri (Arunachal Pradesh) |
| Bichom | West Kameng (Arunachal Pradesh) |
| Meluri | Phek (Nagaland) |
| Vav-Tharad | Banas Kantha (Gujarat) |
| Markapuram | Prakasam (Andhra Pradesh) |
| Polavaram | Alluri Sitharama Raju (Andhra Pradesh) |
| Hansi | Hisar (Haryana) |
| Kushavati | South Goa (Goa) |

These rows have blank values. The **parent district's** values still cover the old, larger area, and its `notes` column says so.

The parent districts for Ladakh, Polavaram and Markapuram were checked against official and news sources. The others are still to be confirmed.

### 4c. Other fixes

* **Delhi** was reorganised, so all Delhi rows use the older layout and are marked approximate. **Shahdara** is no longer on the official list and was left out.
* **60 spelling or name differences** (for example "Ahmadabad" vs "Ahmedabad", or Ramanagara, now Bengaluru South): we used the **official LGD names**. The old map's name is kept in `district_name_boundary_file`.

### 4d. Result

| Status | Count |
|---|---|
| exact | 740 |
| approximate | 31 |
| no data | 19 |
| **Total** | **790** |

---

## Step 5: Checks we ran

| Check | Result |
|---|---|
| Night lights map lines up with district borders | Top-left corner exactly at 40°N, 60°E |
| Every district gets at least one square | Night lights and solar |
| All 12 months complete | After replacing Nov 2026 with Nov 2025 |
| Each district code appears once | 790 unique codes |
| Brightest districts make sense | New Delhi, Mumbai, Kolkata, East Delhi, Hyderabad |
| Darkest districts make sense | Remote hill districts such as Saitual, Leh, Anjaw, Lahaul and Spiti |
| Sunniest districts make sense | Lahaul and Spiti and western Rajasthan (about 4.8) |
| Least sunny districts make sense | Arunachal Pradesh (about 3.0) |

| Building density agrees with night lights | Correlation 0.89 (on log scales) between buildings per sq km and night lights |

**Still to do:** compare our numbers with independent district data, such as population, income or electricity connections, and spot-check solar values against points on the Global Solar Atlas website.

---

## Step 6: Building footprints

Building data was added by Debshree Chowdhury (pull request #1). Her full method, checks and all four confidence cut-offs are in [`building_footprints/README.md`](building_footprints/README.md). In short:

* **Source:** Google Open Buildings V3. Google used AI on satellite images to find buildings and published, for each one, its centre point, footprint area and a confidence score. The model ran in May 2023 on images of varying dates. License: CC BY 4.0.
* **Method:** each building was assigned to the district its centre falls in, using the same LGD boundary file as our table. Counts and footprint areas were added up per district, and the same 11 folds, Shahdara exclusion and 19 no-data districts were applied.
* **Cut-off:** the main table uses buildings Google was at least **75%** confident about (292 million buildings, about 24,900 sq km of footprint).
* **Checks:** all 211 published Google tiles for India were read. Pilot results for Ahmedabad, Gandhinagar and Nagpur were reproduced exactly, and Ahmedabad and Gandhinagar were compared by eye with ISRO's VEDAS maps.

**Joining into the main table:** `scripts/add_building_footprints.py` copies the 0.75 cut-off columns into `suryaghar_district_features.csv`, matched on `dist_lgd`. It checks that both tables have the same 790 districts and the same status for each, and that the 19 no-data districts stay blank. Building columns start with `bldg_`. `district_area_km2` (the exact district area) also comes from this work.

---

## Step 7: Rooftop solar potential (estimate)

This step combines roof space (Step 6) with sunshine (Step 3) to estimate how much electricity rooftop panels could produce in each district.

**Formula:**

```
est_rooftop_capacity_mw  = bldg_footprint_area_km2 x 30% usable / 10 sq m per kW
est_rooftop_gwh_per_year = est_rooftop_capacity_mw x pvout_yearly_kwh_per_kwp
```

**Assumptions:**

| Assumption | Value | Why |
|---|---|---|
| Usable share of building footprint | 30% | Studies of Indian cities put the share of roof usable for solar between 25% and 50%, after allowing for shade, water tanks, stairwells, access space and roof shape. We use the cautious end. |
| Roof space per kW of panels | 10 sq m | MNRE's rooftop solar FAQ: a 1 kW system needs about 10 sq m of shadow-free area. |

**Example (Anakapalli):** 35.5 sq km of footprint x 30% = 10.6 sq km usable, which fits about 1,065 MW of panels. At 1,510 kWh per kW a year, that's about 1,608 GWh a year.

**Sense check:** the India total is about 748 GW. CEEW's 2023 study estimated 637 GW for homes only, using household survey data. Ours includes all buildings, so being somewhat higher is expected.

**Limits:**
* The same 30% is used everywhere, but real usable share varies by district and building type.
* Footprint area includes homes, shops and factories. PM Surya Ghar targets homes only.
* Districts flagged `catalog_gap` (Leh Ladakh, South Andamans) may be underestimated.
* These are technical estimates. They don't account for cost, roof ownership, grid capacity or whether households want solar.

To test other assumptions, change the two values at the top of `scripts/add_rooftop_potential.py` and rerun it.

---

## Which script does what

| Script | What it does |
|---|---|
| `check_files.py` | Looks inside the raw files to confirm the layer names and settings |
| `check_months.py` | Counts satellite passes per month (found the incomplete Nov 2026 file) |
| `nightlights_to_districts.py` | Steps 2b to 2h: night lights per district per month |
| `check_nightlights.py` | Looks for missing months, low coverage and duplicate codes |
| `check_solar.py` | Looks inside the solar file (units, square size, missing values) |
| `solar_to_districts.py` | Step 3: solar per district |
| `check_lgd.py` | Downloads the current official district list and compares it with ours |
| `check_lgd_details.py` | Looks at the tricky cases (Puducherry, Delhi, Ladakh, new districts) |
| `build_final.py` | Step 4: folds, flags and builds the final tables |
| `add_building_footprints.py` | Step 6: adds the building columns to the main table |
| `add_rooftop_potential.py` | Step 7: adds the rooftop solar estimates to the main table |

---

## Plain-English glossary

| Term | Meaning |
|---|---|
| **Raster** | A map made of tiny squares, like a photo. Each square holds a number. |
| **Pixel** | One tiny square in a raster |
| **Tile** | One piece of a big map that's been cut up |
| **Mosaicking** | Joining tiles back into one map |
| **Zonal statistics** | Summarising a map's squares inside set areas, here districts |
| **Rasterizing** | Colouring district borders onto the same grid of squares, so each square knows its district |
| **LGD code** | The official government ID number for each district |
| **kWp (kilowatt-peak)** | The standard way solar panel size is rated |
| **PVOUT** | How much electricity solar panels would produce |
| **Radiance** | How bright a spot is, as measured by the satellite |
| **Quality flag** | NASA's label for how reliable each square's value is |
