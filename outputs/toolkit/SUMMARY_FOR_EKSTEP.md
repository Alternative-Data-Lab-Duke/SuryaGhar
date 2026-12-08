# DHARA Toolkit Test with Surya Ghar Data

8 Dec 2026, John Rohit Ernest, Duke Alternative Data Lab

The DHARA Toolkit stored and served our data exactly, and AI tools could find and read it. A few changes to how it handles place codes, labels and forms would make it a strong fit for all-India alternative data too.

## What we did

The Duke Alternative Data Lab ran its Surya Ghar table (790 Indian districts, 28 columns of night lights, solar potential and building data from satellites) through every step of the Toolkit: upload, metadata, classification and publishing. We ran it locally (Toolkit commit 8973781, 7 and 8 Dec 2026) and logged each point where it struggled.

## What worked well

- **Upload:** the Excel file was read in full, all 790 rows and 28 columns.
- **Publishing:** one click gave a download, an API link and an AI assistant (MCP) link.
- **AI access:** an AI client found the dataset by searching "solar" and read every row.
- **Data accuracy:** we pulled all rows back out and compared them with our table. No value had changed.

## What broke

Ranked by impact on our dataset.

| # | Problem | Example from our test |
| --- | --- | --- |
| 1 | LGD code matching knows only Delhi's 13 districts and matches by name alone | 13 of 787 districts matched correctly, all in Delhi. 25 wrong codes were published, e.g. Salem (Tamil Nadu) as a Delhi village and Ajmer (Rajasthan) as Ajmeri Gate. |
| 2 | Codes already in the data are ignored | Our table had the correct LGD code for every district (`dist_lgd`), but the Toolkit did not use it. |
| 3 | AI writes unverified or wrong text | 85 districts got AI definitions such as "Rewa, known for white tigers". AI metadata also changed our stated source and frequency to "Department" and "Annual". |
| 4 | Forms and IDs assume a Delhi government department | The KYDS form asks for a ministry and lawful basis. The dataset ID reads as Delhi Vital Statistics (`DDI_DES_DEL_VS_00001`). The licence defaults to the Government Open Data Licence. |
| 5 | Only Excel, PDF or SQL can be uploaded | NASA and solar satellite files had to be turned into a district table outside the Toolkit first. |
| 6 | AI tools cannot sort or rank | To answer "which districts have the most rooftop solar potential", an AI must pull all 790 rows (about 2 MB) and sort them itself. |
| 7 | It publishes with no confirm step | Clicking "Continue to publish" made the dataset live right away, before licence or access could be checked. |

## Suggested fixes

1. Ship the full all-India LGD list (about 790 districts and their states), not only Delhi.
2. Match on state and name together, and only suggest district-level codes for a district column.
3. Let users point to a column that already holds LGD codes, and use it instead of matching names.
4. Never auto-fill a code without the user confirming it.
5. Keep AI text out of definitions for place names, and carry KYDS answers into the metadata step.
6. Add KYDS options for non-government sources (research labs, satellite data, private firms).
7. Allow a custom dataset ID, statistic type and licence (for example CC BY 4.0).
8. Add a review screen before publishing.
9. Add sorting (and simple totals) to the MCP `get_table` tool.

## Full details

The full 30-point test log ([toolkit_test_log.csv](toolkit_test_log.csv)), the LGD match scoring ([lgd_match_scored.csv](lgd_match_scored.csv)) and our NMDS answers ([nmds_concept_metadata.csv](nmds_concept_metadata.csv)) are in this folder. Contact: John Rohit Ernest, Duke Alternative Data Lab.
