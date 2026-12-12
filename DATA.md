# Data guide

Everything in `public/data/` is **synthetic sample data**. It describes a fictitious foam and mattress plant sized like the average plant of Sheela Foam Ltd (see *How realistic is it*): about 550 t of PU foam a month, most of it sold as blocks and sheets (job `FOAM-BLK`), and about 7,500 queen mattresses.

## Files

| File | One row per | Columns |
|---|---|---|
| `machines.csv` | machine | asset_id, name, type, activity_type, output_unit, benchmark_per_unit, color, rated_kw (installed motor load, optional; a sample estimate) |
| `jobs.csv` | job | job_id, description |
| `factors.csv` | activity type | activity_type, label, unit, scope, kgco2e_per_unit, version, status, source, kwh_per_unit (energy carriers only) |
| `plant.csv` | month | month (YYYY-MM), revenue_inr_lakh, main_meter_kwh (grid import at the utility meter, optional), solar_kwh (own solar used on site, optional) |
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

    {"device_id":"EM-01","asset_id":"FOM-01","timestamp":"2026-03-29T06:00:00+05:30",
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

## Limits of this sample

Water is recorded for the whole plant, not per batch, and there is no steam line (gas heats the wadding oven directly). "My machines" for the Operator lists every machine.

## Tracking reports

A device report reaches the plant as one JSON object: `serial`, `device_id`, `source` (apple or google), `lat`, `lng`, `seen_at` (ISO date-time), and optionally `accuracy_m`, `received_at`, `activity_s`, `battery_pct`. Paste one in Tracking > Add a device report; it is validated in `src/track/report.js`. Reports for a mattress that has not opted in are discarded. Consent is collected offline (signed letter in store, or an email reply after an online purchase) and recorded by the admin; the public site has no consent control.

## Calculations

- Energy audit: gap = benchmark energy ÷ actual energy − 1; motor loading = average kW while running ÷ rated_kw. Findings are rule-based (more than 8% above benchmark; loading under 50% or over 90%) and need checking on site.
- Emissions (tCO2e) = quantity x kgco2e_per_unit / 1000
- **Factory footprint = Scope 1 + Scope 2.** Scope 3 (materials, freight, commute) is an estimate, shown apart and never added to it. A product footprint does include materials.
- Energy in kWh = quantity x kwh_per_unit. Gas is entered in SCM and converted at 10 kWh per SCM (36 MJ); diesel 9.94 kWh/L; LPG 13.14 kWh/kg. These are assumed IPCC-type calorific values: use the supplier's figure when available.
- Machine efficiency = (output_qty x benchmark_per_unit) / quantity
- Completeness = machine shifts with a reading / machine shifts expected on days with data
- Carbon intensity = plant tCO2e / revenue in INR lakh
- **Facility view (ESG page), always the financial year:** plant electricity = main_meter_kwh + solar_kwh. Sub-metered share = machine electricity readings ÷ plant electricity; the rest is lighting, offices, losses and missed readings. BRSR Core energy in GJ (kWh × 0.0036) split renewable (solar), grid (main meter) and fuel; Scope 2 = grid import × grid factor; intensities per ₹ crore of revenue and per tonne of foam (output of the first machine with output_unit `kg foam`). The dashboard footprint instead charges every sub-metered kWh at the grid factor, so the two Scope 2 figures differ.
- End of life (Product LCA): mattress mass × 0.236 kgCO2e/kg, MRC's incurred emissions for recycling. Shown beside the cradle-to-gate figure, not in it. In the ledger it is a monthly Scope 3 estimate (`eol_recycling`) for every mattress packed, as if all were recycled.

## How realistic is it

The structure (materials, process route, chemistry) follows normal Indian mattress making. **Plant-level totals are calibrated to published figures; machine-level splits, layer masses, scrap and prices are engineering estimates.** Foam water and silicone dose are within published slabstock ranges; the rest of the recipe is typical practice, not sourced.

| Calibrated to | Source | Sample (FY 2025-26) | Published |
|---|---|---|---|
| Foam output per plant | Sheela Foam BRSR FY 2024-25: 66,158 t from 10 plants | 6,604 t | 6,616 t |
| Energy mix, renewable / grid / fuel | same | 15.4 / 78.2 / 6.4% | 15.4 / 78.1 / 6.5% |
| Energy per t foam; per ₹ crore | same | 0.62 GJ; 15.7 GJ | 0.60 GJ; 15.4 GJ |
| Scope 1 + 2 per t foam; per ₹ crore | same | 0.093 t; 2.36 t | 0.10 t; 2.58 t |
| Water per t foam | same | 0.87 kL | 0.85 kL |
| End-of-life recovery by part | Mattress Recycling Council (California) LCA 2023, Table 2.3: steel 99.8, foam 79.2, quilt and toppers 70.2, felt/shoddy 9.7, other fibre 6.5% | used as recoverable_pct | |
| End-of-life emissions | MRC LCA 2023, baseline per tonne recycled: 0.236 t incurred (0.915 t displaced, not netted) | 0.236 kg/kg | |

Sheela's figures are standalone, self-reported and not assured; they are company averages, not one plant. Sheela's Scope 1 is higher than fuel alone would give, so the sample's Scope 1 (fuel only) is lower. MRC data are Californian: India has no equivalent recycling system, so these are international stand-ins. Coir has no MRC class; the other-fibre rate is used.

## Emission factors: check before real use

`factors.csv` carries a `status` and `source` for each one.

| Factor | kgCO2e per unit | Basis |
|---|---|---|
| Grid electricity | 0.675 / kWh | **India:** [CEA CO2 Baseline Database v22.0](https://cea.nic.in/api/cdm-report-version/view-pdf/en/82), FY 2025-26 |
| Diesel | 2.651 / L | **India:** [BEE compliance procedure](https://www.beeindia.gov.in/WriteReadData/L45218/7772386525993811.pdf) 74.1 tCO2/TJ (CO2 only); calorific value is the IPCC default, density assumed |
| Piped natural gas | 2.02 / SCM | International stand-in: IPCC 2006 default, via third-party table |
| LPG, water | 2.939 / kg, 0.191 / kL | International stand-in: UK DESNZ, via third-party tables |
| PU foam, spring steel | 3.75 / kg, 2.3 / kg | International stand-in: midpoints of ranges quoted by [EUROPUR](https://europur.org/carbon-impact-of-key-materials-used-in-mattresses-a-comparative-analysis/) |
| Polyester fibre | 3.12 / kg | International stand-in: third-party calculator quoting ecoinvent 3.11 |
| End-of-life recycling | 0.236 / kg | International stand-in: MRC California LCA 2023 (Scope 3 Consulting), baseline incurred |
| Ticking, coir, nonwoven, adhesive, LDPE, freight, commute | see file | **Placeholders, no source** |

No Indian cradle-to-gate factor was found for these materials. Supplier figures should replace them.

The foam factor is for finished foam, so the plant's own foaming electricity is counted a second time in a product footprint.

## What to collect from the plant

1. Machine list: name, energy type, output unit, expected energy per unit
2. Per shift and machine: energy or fuel used, good output, run hours, job
3. Monthly: electricity, gas and water bills, fuel purchases, raw material weight, freight tonne-km, commute estimate, revenue
4. Supplier data: material safety sheets, dye and flame-retardant certificates, foam recipe
5. Main meter (grid import) and solar generation per month, for the [BRSR Core](https://www.sebi.gov.in/sebi_data/commondocs/jul-2023/Annexure_I-Format-of-BRSR-Core_p.pdf) view; waste figures later (not in this format yet)

## LCA / PCF data (Product LCA page)

These files drive the product footprint and, later, the passport. All synthetic.

| File | One row per | Columns |
|---|---|---|
| `products.csv` | product | product_id, job_id (links to readings), name, hsn_code, unit_mass_kg, unit_price_inr, scrap_rate |
| `bom.csv` | part | product_id, part, material, mass_kg_per_unit, factor_id (from factors.csv), dqr, recycled_pct (returned material in the input), recycled_type (pre-consumer or post-consumer, as ISO 14021 separates them), recoverable_pct (recovered at end of life, MRC recovery rate for the part's class), recovery (route and MRC class), biogenic_c_pct (biogenic carbon as % of dry mass). recycled_pct, recycled_type and biogenic_c_pct are estimates |
| `workorders.csv` | batch (one product, one month) | wo_id, product_id, job_id, month, good_units, scrap_units |
| `process.csv` | process step | product_id, seq, stage, sub_process, asset_id |
| `chemicals.csv` | substance in a material | material, stage, chemical, cas, role, amount, basis (pphp = parts per hundred polyol) |
| `passport.csv` | product | product_id, category, fr_rating, fr_treatment, bis_licence, fibre_composition, gsm, weave, dye_certificate, chemical_certificate, care, warranty_years, expected_life_years, epr_status, take_back, recyclability (from bom.csv), buyback_note, provenance_cluster. Licence and certificate numbers are fictitious; the flammability result is illustrative |
| `units.csv` | serial number (three per batch) | serial, product_id, wo_id |

`chemicals.csv` describes materials already in the BOM; never add it to a footprint.

Work orders are derived from the tagged readings, so each batch reconciles with the ledger.

### How a batch footprint is built
- **Materials:** BOM mass × factor, scaled for scrap. Upstream (Scope 3).
- **Process energy:** readings tagged with the batch's job_id × factor. Scope 1 or 2.
- **Facility overhead:** that month's compressor, LPG and diesel. Batches first take their share of the month's tagged machine-hours (the rest serves foam sold as blocks), then split it by machine-hours.
- **Allocation cross-check:** the per-unit figure is also computed by output mass and economic value; a wide spread lowers confidence.
- **Data quality (DQR):** emission-weighted — primary measured (IoT) < metered < secondary proxy < allocated. Shown A–D.
- **Declared unit and cut-off:** one mattress as packed at the factory gate. Inbound freight, commuting and water are plant-level Scope 3, not in batches; capital goods are left out; no cut-off threshold has been tested.
- **Biogenic carbon:** part mass × biogenic_c_pct × 44/12, reported beside the footprint and never subtracted (rubberised coir: 70% coir at an assumed 47% C, 30% natural rubber at 88% C).
- **Conformance:** climate change only, declared unit, no critical review. It follows ISO 14044 on allocation and reproducibility but is not a conformant ISO 14044 or ISO 14067 study, so it must not support public comparative claims. Passport recoverability is worded "where mattress recycling exists" because India has no collection network (ISO 14021 limits recyclability claims).
- **Lineage:** each batch records the readings used, factor versions and a SHA-256 fingerprint of those inputs, so a report is reproducible.

### Still needs a backend or licence (deferred)
Live MQTT/OPC-UA/Modbus feeds, true immutable storage, licensed factor databases (Ecoinvent, IEA), other impact categories (water, energy, toxicity), downstream stages, rule packs (DPP/PACT exports), the what-if simulator, and AI factor matching.
