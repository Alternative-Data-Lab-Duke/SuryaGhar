# DHARA Toolkit test

We ran our main table (`outputs/final/suryaghar_district_features.csv`, 790 districts, 28 columns) through EkStep's DHARA Toolkit to see how it handles alternative data, and logged every point where it struggled. This is input for the joint paper and the EkStep meeting.

Toolkit version tested: github.com/Project-Dhara/Dhara, commit 8973781 (4 Dec 2026), run locally with Docker on 7 and 8 Dec 2026.

## Files

| File | What it is |
|---|---|
| `SUMMARY_FOR_EKSTEP.md` | One-page summary for EkStep: what worked, what broke and suggested fixes. |
| `toolkit_test_log.csv` | One row per finding: date, Toolkit step, DHARA stage, issue, evidence, workaround, severity. |
| `lgd_match_scored.csv` | Each district name, the LGD code the Toolkit suggested, our correct code, and whether the suggestion was right, wrong or not found. |
| `nmds_concept_metadata.csv` | Our answers to the 36 NMDS 2.0 metadata fields, in the format the Toolkit's "Auto-fill from file" accepts. |

## Summary of results

What worked:
- The Toolkit read the full table and published it.
- An AI client can search the catalogue (MCP endpoint), find the dataset and read every row.
- All 790 rows and 28 columns came back with no value changed.

Where it struggled:
- LGD matching knows only Delhi's districts and matches by name alone. It got 13 of 787 districts right (all Delhi), suggested wrong places for 105 (Delhi villages, wards, states). 25 wrong codes ended up in the published catalogue, e.g. Salem as a Delhi village and Ajmer as Ajmeri Gate.
- It ignored the correct LGD codes already in the table (`dist_lgd`, `state_lgd`).
- AI-written metadata contradicted our KYDS answers and added unverified text as district definitions.
- Forms, dataset ID and licence default to a Delhi government department, with no fit for research or satellite data.
- Only Excel, PDF and SQL can be uploaded, so satellite files must be turned into a table first.
- The MCP `get_table` tool cannot sort or rank, so "top districts" questions need all rows pulled.

Not kept in Git: the Excel copy of the main table and the raw rows pulled back from the Toolkit (copies of our own data).
