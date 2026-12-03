# Data guide

Everything in `public/data/` is **synthetic sample data**. It is not from any real plant.

## Files

| File | One row per | Columns |
|---|---|---|
| `machines.csv` | machine | asset_id, name, type, activity_type, output_unit, benchmark_per_unit, color |
| `jobs.csv` | job | job_id, description |
| `factors.csv` | activity type | activity_type, label, unit, scope, kgco2e_per_unit, status, source |
| `plant.csv` | month | month (YYYY-MM), revenue_inr_lakh |
| `readings.csv` | reading | the reading format below |
| `pending.csv` | entry awaiting approval | id, submitted_by, submitted_at, then the reading format |

## Reading format (all channels)

| Column | Required | Rule |
|---|---|---|
| date | yes | YYYY-MM-DD |
| shift | for machines | A (06-14), B (14-22), C (22-06, dated the day it starts) |
| asset_id | yes | an id from machines.csv, or PLANT |
| job_id | no | |
| activity_type | yes | from factors.csv |
| quantity | yes | number of 0 or more, no thousands separators; consumption for the interval, not a cumulative meter value |
| unit | yes | must equal the unit in factors.csv |
| output_qty | no | good output, in the machine's output_unit; needed for efficiency |
| run_hours | no | 0 to 24 |
| source | no | set automatically for imports |
| ref | no | meter reading or bill number; separates two genuine readings for the same slot |

CSV rules: UTF-8, comma separated, one header row, one fact per column, no merged cells, totals rows or units inside number cells.

## Channel 1: sensors / IoT

One JSON message per interval. `timestamp` is the interval **start**, in plant time with `+05:30`.

    {"device_id":"EM-07","asset_id":"CNC-01","timestamp":"2026-03-29T06:00:00+05:30",
     "activity_type":"electricity","value":231.4,"unit":"kWh","output_qty":33,"run_hours":7.2}

The site cannot receive messages from devices yet: GitHub Pages serves files only. Today you paste messages into Data input > Sensor feed (or simulate them). A live feed needs a backend or MQTT broker that passes the same message to `src/data/iot.js`.

## Channel 2: files uploaded by the admin

CSV, Excel (.xlsx, first sheet) or PDF, with the column names above. Examples are in `public/data/upload-examples/`. PDF support covers text tables with these headers (one line per row). Scanned or free-form utility bills are not read.

A file is imported only if every row is valid. Duplicates, and the same date, shift, asset and activity arriving from both channels, are rejected. Imports stay in that browser (localStorage); they are not shared and not written to the repository.

## Channel 3: manual shift entry

Operators (and the admin) can type one reading in Data input. It waits in the approval queue and counts only once the admin approves it.

## Swapping in real data

Replace the CSVs in `public/data/` with files in the same format, then run `npm test`. Then update the landing preview figures and the "synthetic" labels.

**This repository and website are public.** Commit real plant data only if the plant has agreed to its publication; otherwise upload it in the browser, or anonymise it first.

To regenerate the sample: `npm run data` (overwrites `public/data/`).

## Calculations

- Emissions (tCO2e) = quantity x kgco2e_per_unit / 1000
- Machine efficiency = (output_qty x benchmark_per_unit) / quantity
- Completeness = machine shifts with a reading / machine shifts expected on days with data
- Carbon intensity = plant tCO2e / revenue in INR lakh

## Emission factors: check before real use

| Factor | Value | Confidence |
|---|---|---|
| Grid electricity | 0.710 kgCO2e/kWh | [CEA CO2 Baseline Database v21.0 user guide](https://cea.nic.in/api/cdm-report-version/view-pdf/en/78), FY 2024-25. A newer version may exist. |
| Diesel (mineral) | 2.66155 kgCO2e/L | [Third-party table of UK DESNZ factors](https://secrreporting.co.uk/tools/defra-conversion-factors); verify in the [official files](https://www.gov.uk/government/collections/government-conversion-factors-for-company-reporting) |
| LPG | 2.93936 kgCO2e/kg | [Third-party page on UK DESNZ factors](https://greencalculus.com/methodology/lpg-combustion/); verify likewise |
| Steel, road freight, commute | 2.0 / 0.1 / 0.1 | **Placeholders, no source** |

Sample benchmarks, revenue and consumption levels are invented.

## What to collect from the plant

1. Machine list: name, energy type, output unit, expected energy per unit
2. Per shift and machine: energy or fuel used, good output, run hours, job
3. Monthly: electricity bills, fuel purchases, raw material weight, freight tonne-km, commute estimate, revenue
4. For [BRSR Core](https://www.sebi.gov.in/sebi_data/commondocs/jul-2023/Annexure_I-Format-of-BRSR-Core_p.pdf) later: water and waste figures (not in this format yet)

## LCA / PCF data (Product LCA page)

Three more files drive the cradle-to-gate product footprint. All synthetic.

| File | One row per | Columns |
|---|---|---|
| `products.csv` | product | product_id, job_id (links to readings), name, cn_code, cbam_covered (yes/no), unit_mass_kg, unit_price_inr, scrap_rate |
| `bom.csv` | material input | product_id, material, mass_kg_per_unit, factor_id (from factors.csv), dqr |
| `workorders.csv` | batch (one product, one month) | wo_id, product_id, job_id, month, good_units, scrap_units |

Work orders are derived from the tagged readings, so each batch reconciles with the ledger.

### How a batch footprint is built
- **Materials:** BOM mass × factor, scaled for scrap. Upstream (Scope 3).
- **Process energy:** readings tagged with the batch's job_id × factor. Scope 1 or 2.
- **Facility overhead:** that month's compressor, boiler and plant LPG, shared across the month's batches by machine-hours.
- **Allocation cross-check:** the per-unit figure is also computed by output mass and economic value; a wide spread lowers confidence.
- **Data quality (DQR):** emission-weighted — primary measured (IoT) < metered < secondary proxy < allocated. Shown A–D.
- **Lineage:** each batch records the readings used, factor versions and a SHA-256 fingerprint of those inputs, so a report is reproducible.

### CBAM figure
For products whose CN code is in CBAM scope (Regulation (EU) 2023/956 Annex I: 7307, 7326, 7616 here; 8481 valves are **not** in scope), the CBAM embedded-emissions figure counts **only direct emissions** (Annex II) plus precursor (steel) embedded emissions, and **excludes grid electricity**. This is a working estimate, not a verified CBAM declaration — the official methodology (Implementing Regulation) and default-value mark-ups must be applied before any filing.

### Still needs a backend or licence (deferred)
Live MQTT/OPC-UA/Modbus feeds, true immutable storage, licensed factor databases (Ecoinvent, IEA), other impact categories (water, energy, toxicity), downstream stages, rule packs (CBAM/DPP/PACT exports), the what-if simulator, and AI factor matching.
