// Writes the SYNTHETIC sample dataset to public/data/. Deterministic: same output every run.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import writeXlsxFile from 'write-excel-file/node'
import { COLUMNS } from '../src/data/schema.js'

let seed = 42
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
const jitter = (spread) => 1 + (random() - 0.5) * spread
const round = (x, d = 1) => Number(x.toFixed(d))
const csv = (file, header, rows) =>
  writeFileSync(`public/data/${file}`, [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))].map((r) => r.join(',')).join('\n') + '\n')

// A fictitious foam and mattress plant sized like the average Sheela Foam plant (BRSR FY 2024-25: 66,158 t foam
// from 10 plants, 0.60 GJ per t foam, 15% renewable electricity, 6.5% fuel). About 550 t foam a month, most sold
// as blocks and sheets, and 7,500 queen mattresses. Machine levels are engineering estimates, see DATA.md.
// monthly = typical energy per month; volume = output per month; achieved = benchmark / actual energy per unit
// rated_kw: installed motor load, a sample estimate. Gas ovens have none.
const ratedKw = { 'FOM-01': 45, 'FOM-02': 40, 'CUT-03': 30, 'SPR-04': 22, 'QLT-05': 25, 'ADH-06': 10, 'TAP-07': 13, 'PCK-08': 13, 'CMP-09': 55 }
const machines = [
  ['FOM-01', 'Slabstock foam pouring line', 'Foaming', 'electricity', 'kg foam', 18000, 551000, 0.9, '#0e5e55'],
  ['FOM-02', 'Foam curing exhaust and scrubber', 'Foaming', 'electricity', 'kg foam', 9000, 551000, 0.84, '#c4122f'],
  ['CUT-03', 'CNC foam slicer and contour cutter', 'Cutting', 'electricity', 'm2', 9000, 70000, 0.92, '#d9a21b'],
  ['SPR-04', 'Pocket spring coiler', 'Spring unit', 'electricity', 'springs', 9000, 2000000, 0.87, '#7b4b94'],
  ['QLT-05', 'Multi-needle quilting machine', 'Quilting', 'electricity', 'm2', 10000, 50000, 0.86, '#2f6fb0'],
  ['ADH-06', 'Adhesive spray and lamination', 'Assembly', 'electricity', 'units', 4000, 7500, 0.93, '#8a4b08'],
  ['TAP-07', 'Tape edge machine', 'Closing', 'electricity', 'units', 3500, 7500, 0.95, '#3f8f84'],
  ['PCK-08', 'Compression and roll packing', 'Packing', 'electricity', 'pcs', 5000, 7500, 0.91, '#a3162b'],
  ['CMP-09', 'Screw air compressor', 'Utilities', 'electricity', 'm3', 10000, 85000, 0.8, '#5a6b78'],
  ['OVN-10', 'Gas-fired thermobond wadding oven', 'Wadding', 'png', 'kg wadding', 300, 9000, 0.82, '#b8860b'],
].map(([asset_id, name, type, activity_type, output_unit, monthly, volume, achieved, color]) =>
  ({ asset_id, name, type, activity_type, output_unit, benchmark_per_unit: Number(((monthly * achieved) / volume).toPrecision(3)), color, monthly, achieved, rated_kw: ratedKw[asset_id] }))

const products = [
  { product_id: 'P-SPRING', job_id: 'MAT-PS', name: 'Pocket spring mattress, queen 8 in', hsn_code: '9404 29', unit_price_inr: 18500, scrap_rate: 0.05 },
  { product_id: 'P-COIR', job_id: 'MAT-CF', name: 'Rubberised coir and foam mattress, queen 5 in', hsn_code: '9404 29', unit_price_inr: 9800, scrap_rate: 0.04 },
  { product_id: 'P-FOAM', job_id: 'MAT-FO', name: 'Orthopaedic memory foam mattress, queen 6 in', hsn_code: '9404 21', unit_price_inr: 15200, scrap_rate: 0.08 },
]
// Foam sold as blocks and sheets has a job but no product: it is not a mattress batch.
const FOAM_JOB = 'FOAM-BLK'
const jobs = [...products.map((p) => ({ job_id: p.job_id, description: p.name })), { job_id: FOAM_JOB, description: 'PU foam blocks and sheets for sale' }]

// Queen 1.98 x 1.52 m (3.01 m2). Mass per finished unit = area x thickness x density, or area x GSM.
const bom = [
  ['P-SPRING', 'Pocket spring unit', 'Tempered high-carbon steel wire, 2.0 mm', 14, 'steel_wire', 25, 99.8, 'Steel scrap (MRC: steel)'],
  ['P-SPRING', 'Spring pockets', 'Polypropylene spunbond nonwoven, 70 GSM', 1.1, 'nonwoven', 0, 6.5, 'Fibre recovery (MRC: other fibre)'],
  ['P-SPRING', 'Insulator pads', 'Needle-punched polyester felt, 300 GSM x 2', 1.8, 'polyester_fibre', 0, 9.7, 'Shoddy (MRC: felt/shoddy)'],
  ['P-SPRING', 'Comfort layer', 'HR PU foam, 40 kg/m3, 40 mm', 4.8, 'pu_foam', 0, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-SPRING', 'Edge support', 'PU foam, 32 kg/m3', 1.5, 'pu_foam', 10, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-SPRING', 'Ticking', 'Knitted polyester jacquard, 300 GSM, FR finish', 2.5, 'ticking', 0, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-SPRING', 'Quilt fill', 'Thermobonded polyester wadding, 200 GSM x 2', 1.2, 'polyester_fibre', 30, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-SPRING', 'Adhesive', 'Water-based polychloroprene adhesive', 0.45, 'adhesive', 0, 0, 'Not separable (MRC: non-recoverable)'],
  ['P-SPRING', 'Packaging', 'LDPE film', 0.8, 'ldpe', 0, 0, 'Removed at delivery'],
  ['P-COIR', 'Core', 'Rubberised coir sheet, 80 kg/m3, 75 mm', 18, 'coir', 0, 6.5, 'No MRC class for coir: other fibre rate used'],
  ['P-COIR', 'Support layer', 'PU foam, 32 kg/m3, 25 mm', 2.4, 'pu_foam', 0, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-COIR', 'Comfort layer', 'Supersoft PU foam, 22 kg/m3, 25 mm', 1.65, 'pu_foam', 0, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-COIR', 'Ticking', 'Woven polyester damask, 220 GSM, FR finish', 1.85, 'ticking', 0, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-COIR', 'Quilt fill', 'Thermobonded polyester wadding, 150 GSM x 2', 0.9, 'polyester_fibre', 30, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-COIR', 'Adhesive', 'Water-based polychloroprene adhesive', 0.35, 'adhesive', 0, 0, 'Not separable (MRC: non-recoverable)'],
  ['P-COIR', 'Packaging', 'LDPE film', 0.7, 'ldpe', 0, 0, 'Removed at delivery'],
  ['P-FOAM', 'Base', 'HR PU foam, 40 kg/m3, 100 mm', 12, 'pu_foam', 0, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-FOAM', 'Comfort layer', 'Memory PU foam, 50 kg/m3, 50 mm', 7.5, 'pu_foam', 0, 79.2, 'Rebonded foam (MRC: foam)'],
  ['P-FOAM', 'Ticking', 'Knitted polyester, 300 GSM, FR finish', 2.5, 'ticking', 0, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-FOAM', 'Quilt fill', 'Thermobonded polyester wadding, 200 GSM x 2', 1.2, 'polyester_fibre', 30, 70.2, 'Quilt panel recovery (MRC: quilt and toppers)'],
  ['P-FOAM', 'Adhesive', 'Water-based polychloroprene adhesive', 0.3, 'adhesive', 0, 0, 'Not separable (MRC: non-recoverable)'],
  ['P-FOAM', 'Packaging', 'LDPE film', 0.8, 'ldpe', 0, 0, 'Removed at delivery'],
].map(([product_id, part, material, mass_kg_per_unit, factor_id, recycled_pct, recoverable_pct, recovery]) =>
  ({ product_id, part, material, mass_kg_per_unit, factor_id, dqr: 'secondary', recycled_pct, recoverable_pct, recovery }))
// recycled_type: ISO 14021 counts pre- and post-consumer recycled material separately (sample assumptions:
// scrap-based steel wire and bottle-PET wadding are post-consumer, rebonded factory trim foam is pre-consumer).
// biogenic_c_pct: biogenic carbon as % of the part's dry mass, reported apart from the footprint. Rubberised coir =
// 70% coir fibre at an assumed 47% carbon + 30% natural rubber at 88% carbon (C5H8, by formula).
const RECYCLED_TYPE = { steel_wire: 'post-consumer', pu_foam: 'pre-consumer', polyester_fibre: 'post-consumer' }
const BIOGENIC_C = { coir: 59.4 }
for (const b of bom) Object.assign(b, { recycled_type: b.recycled_pct ? RECYCLED_TYPE[b.factor_id] : '', biogenic_c_pct: BIOGENIC_C[b.factor_id] ?? 0 })
for (const p of products) p.unit_mass_kg = round(bom.filter((b) => b.product_id === p.product_id).reduce((a, b) => a + b.mass_kg_per_unit, 0), 2)

// recycled_pct: share of the input that is returned (recycled) material, an estimate. recoverable_pct: share of the part
// recovered at end of life, from MRC's recovery rates (Mattress Recycling Council California LCA 2023, Table 2.3),
// an international stand-in until Indian dismantling data exist.
// Chemistry for the passport and recycler record. Describes materials already counted in the BOM: never add it to footprints.
const chemicals = [
  ['PU foam', 'Foaming', 'Polyether polyol (triol, MW 3000)', '9082-00-2', 'Backbone polymer', 100, 'pphp'],
  ['PU foam', 'Foaming', 'Toluene diisocyanate (TDI 80/20)', '26471-62-5', 'Isocyanate, fully reacted in cured foam', 48, 'pphp'],
  ['PU foam', 'Foaming', 'Water', '7732-18-5', 'Blowing agent', 3.8, 'pphp'],
  ['PU foam', 'Foaming', 'Silicone surfactant', 'supplier-specific', 'Cell stabiliser', 1.1, 'pphp'],
  ['PU foam', 'Foaming', 'Triethylenediamine (TEDA)', '280-57-9', 'Amine catalyst', 0.15, 'pphp'],
  ['PU foam', 'Foaming', 'Stannous octoate', '301-10-0', 'Gelling catalyst', 0.2, 'pphp'],
  ['Adhesive', 'Assembly', 'Polychloroprene latex', '9010-98-4', 'Binder', 45, '% of wet mass'],
  ['Adhesive', 'Assembly', 'Water', '7732-18-5', 'Carrier', 50, '% of wet mass'],
  ['Rubberised coir', 'Bought in', 'Natural rubber latex', '9006-04-6', 'Fibre binder', 30, '% of sheet mass'],
  ['Rubberised coir', 'Bought in', 'Sulphur', '7704-34-9', 'Vulcanising agent', 0.8, '% of sheet mass'],
  ['Ticking', 'Bought in (dyed by supplier)', 'Disperse dyes (low-sublimation class)', 'supplier-specific', 'Colour', 1.5, '% on fabric weight'],
  ['Ticking', 'Bought in (finished by supplier)', 'Organophosphorus flame retardant', 'supplier-specific', 'Flame retardant finish', 8, '% on fabric weight'],
].map(([material, stage, chemical, cas, role, amount, basis]) => ({ material, stage, chemical, cas, role, amount, basis }))

const route = (id, steps) => steps.map(([stage, sub_process, asset_id], i) => ({ product_id: id, seq: i + 1, stage, sub_process, asset_id }))
const foaming = [['Foaming', 'Metering, mixing and pouring', 'FOM-01'], ['Foaming', 'Block curing and fume scrubbing', 'FOM-02'], ['Cutting', 'Slicing and contour cutting', 'CUT-03']]
const finishing = [['Wadding', 'Fibre carding and thermobonding', 'OVN-10'], ['Quilting', 'Ticking quilting', 'QLT-05'], ['Assembly', 'Adhesive spray and layer bonding', 'ADH-06'], ['Closing', 'Border stitching and tape edge', 'TAP-07'], ['Packing', 'Compression and roll packing', 'PCK-08']]
const process_ = [
  ...route('P-SPRING', [...foaming, ['Spring unit', 'Wire coiling, tempering and pocketing', 'SPR-04'], ...finishing]),
  ...route('P-COIR', [...foaming, ...finishing]),
  ...route('P-FOAM', [...foaming, ...finishing]),
]

const factors = [
  ['electricity', 'Purchased electricity', 'kWh', 2, 0.675, 'CEA-v22.0', 'sourced', 'India: CEA CO2 Baseline Database v22.0 (FY 2025-26 weighted average)'],
  ['png', 'Piped natural gas', 'SCM', 1, 2.02, 'IPCC-2006', 'secondary', 'International stand-in: IPCC 2006 default at 36 MJ per m3 (via third-party table)'],
  ['diesel', 'Diesel (backup generator)', 'L', 1, 2.651, 'BEE-sample', 'secondary', 'India: BEE 74.1 tCO2 per TJ (CO2 only) with IPCC 43 GJ per t and assumed 0.832 kg per L'],
  ['lpg', 'LPG (forklifts)', 'kg', 1, 2.93936, 'DESNZ-2026', 'secondary', 'International stand-in: UK DESNZ LPG (via third-party table; check workbook)'],
  ['water', 'Water supply', 'kL', 3, 0.1913, 'DESNZ-2025', 'secondary', 'International stand-in: UK DESNZ water supply (via Climatiq listing)'],
  ['pu_foam', 'PU foam', 'kg', 3, 3.75, 'EUROPUR-2025', 'secondary', 'International stand-in: Midpoint of 2.5-5.0 quoted by EUROPUR'],
  ['steel_wire', 'Spring steel wire', 'kg', 3, 2.3, 'EUROPUR-2025', 'secondary', 'International stand-in: Midpoint of 1.25-3.35 quoted by EUROPUR'],
  ['polyester_fibre', 'Polyester fibre and felt', 'kg', 3, 3.12, 'ecoinvent-3.11', 'secondary', 'International stand-in: Virgin polyester fibre (via third-party calculator)'],
  ['ticking', 'Ticking fabric (dyed, finished)', 'kg', 3, 6.0, 'placeholder-1', 'placeholder', 'Not sourced: replace with supplier figure'],
  ['coir', 'Rubberised coir sheet', 'kg', 3, 1.2, 'placeholder-1', 'placeholder', 'Not sourced: replace with supplier figure'],
  ['nonwoven', 'Polypropylene nonwoven', 'kg', 3, 3.0, 'placeholder-1', 'placeholder', 'Not sourced: replace'],
  ['adhesive', 'Water-based adhesive', 'kg', 3, 2.5, 'placeholder-1', 'placeholder', 'Not sourced: replace'],
  ['ldpe', 'LDPE packaging film', 'kg', 3, 2.5, 'placeholder-1', 'placeholder', 'Not sourced: replace'],
  ['freight_road', 'Inbound road freight', 'tkm', 3, 0.1, 'placeholder-1', 'placeholder', 'Not sourced: replace'],
  ['commute', 'Employee commute', 'pkm', 3, 0.1, 'placeholder-1', 'placeholder', 'Not sourced: replace'],
  ['eol_recycling', 'End-of-life recycling of sold mattresses', 'kg', 3, 0.236, 'MRC-LCA-2023', 'secondary', 'International stand-in: MRC California 2023 LCA, baseline incurred 0.236 t per t recycled (0.915 t displaced is not netted)'],
].map(([activity_type, label, unit, scope, kgco2e_per_unit, version, status, source]) => ({ activity_type, label, unit, scope, kgco2e_per_unit, version, status, source }))
// Energy content per unit, so fuels can be compared in kWh: electricity 1; gas 36 MJ per SCM; diesel 43 GJ/t at 0.832 kg/L; LPG 47.3 MJ/kg (IPCC 2006 net calorific values).
const kwh = { electricity: 1, png: 10, diesel: 9.94, lpg: 13.14 }
for (const f of factors) f.kwh_per_unit = kwh[f.activity_type] ?? ''
const unitOf = Object.fromEntries(factors.map((f) => [f.activity_type, f.unit]))
// Fuel sized to Sheela's 6.5% share of energy; water to its 0.85 kL per t foam.
const plantMonthly = { lpg: 80, diesel: 200, water: 470, freight_road: 200000, commute: 160000 }

const SHIFTS = { A: 1.08, B: 1.02, C: 0.9 }
const dates = []
for (let d = new Date('2025-04-01'); d <= new Date('2026-03-31'); d.setUTCDate(d.getUTCDate() + 1)) {
  if (d.getUTCDay() !== 0) dates.push(d.toISOString().slice(0, 10))
}

// Slots on the last day that wait in the approval queue.
const pendingSlots = [['SPR-04', 'B', 'R. Nandkumar'], ['FOM-01', 'A', 'S. Iyer'], ['TAP-07', 'A', 'M. Deshpande'], ['QLT-05', 'C', 'A. Khan']]
const last = dates.at(-1)

function reading(m, date, shift, progress, source) {
  const quantity = (m.monthly / 78) * SHIFTS[shift] * (1.08 - 0.1 * progress) * jitter(0.16)
  const night = m.asset_id === 'QLT-05' && shift === 'C' ? 0.85 : 1
  const output = (quantity * m.achieved * night * jitter(0.08)) / m.benchmark_per_unit
  // the line makes one product per shift; the coiler only ever makes spring units; the foam line pours for sale 6 shifts in 7
  const slot = Number(date.slice(8)) + 'ABC'.indexOf(shift)
  const foamLine = m.type === 'Foaming' || m.type === 'Cutting'
  const job = m.type === 'Utilities' ? '' : m.asset_id === 'SPR-04' ? 'MAT-PS' : foamLine && slot % 7 ? FOAM_JOB : products[slot % products.length].job_id
  return { date, shift, asset_id: m.asset_id, job_id: job, activity_type: m.activity_type, quantity: round(quantity),
    unit: unitOf[m.activity_type], output_qty: round(output), run_hours: round(5.5 + random() * 2.3), source,
    ref: `${source === 'iot' ? 'S' : 'M'}-${m.asset_id}-${date}-${shift}` }
}

const readings = []
const pending = []
const consumed = {} // electricity the machines really drew per month, missing readings included: the main meter sees it all
dates.forEach((date, i) => {
  const progress = i / (dates.length - 1)
  for (const m of machines) {
    for (const shift of Object.keys(SHIFTS)) {
      const row = reading(m, date, shift, progress, m.activity_type === 'electricity' ? 'iot' : 'manual')
      if (m.activity_type === 'electricity') consumed[date.slice(0, 7)] = (consumed[date.slice(0, 7)] ?? 0) + row.quantity
      const slot = date === last && pendingSlots.find(([a, s]) => a === m.asset_id && s === shift)
      if (slot) pending.push({ ...row, source: 'manual', ref: `P-${pending.length + 1}`, id: pending.length + 1, submitted_by: slot[2], submitted_at: `${date} 1${pending.length}:20` })
      else if (random() > 0.03) readings.push(row) // ~3% missing, like real sensors
    }
  }
  for (const [activity_type, monthly] of Object.entries(plantMonthly)) {
    readings.push({ date, asset_id: 'PLANT', activity_type, quantity: round((monthly / 26) * (1.05 - 0.07 * progress) * jitter(0.2)),
      unit: unitOf[activity_type], source: 'manual', ref: `M-${activity_type}-${date}` })
  }
})

// A work order = one product's packed output in one month, so it reconciles with the ledger.
const woMap = new Map()
for (const r of readings) {
  if (r.asset_id !== 'PCK-08') continue
  const product = products.find((p) => p.job_id === r.job_id)
  const month = r.date.slice(0, 7)
  const wo_id = `WO-${product.product_id.slice(2)}-${month}`
  const wo = woMap.get(wo_id) ?? { wo_id, product_id: product.product_id, job_id: product.job_id, month, good_units: 0 }
  wo.good_units += r.output_qty
  woMap.set(wo_id, wo)
}
const workorders = [...woMap.values()].sort((a, b) => a.wo_id.localeCompare(b.wo_id)).map((wo) => {
  const good = Math.round(wo.good_units)
  return { ...wo, good_units: good, scrap_units: Math.round(good * products.find((p) => p.product_id === wo.product_id).scrap_rate * jitter(0.3)) }
})

// Materials received: BOM x output (plus scrap), spread over the month's working days.
const months = [...new Set(dates.map((d) => d.slice(0, 7)))]
for (const month of months) {
  const days = dates.filter((d) => d.startsWith(month))
  const kg = {}
  for (const wo of workorders.filter((w) => w.month === month)) {
    const p = products.find((x) => x.product_id === wo.product_id)
    for (const b of bom.filter((x) => x.product_id === p.product_id)) kg[b.factor_id] = (kg[b.factor_id] ?? 0) + b.mass_kg_per_unit * (1 + p.scrap_rate) * wo.good_units
    kg.eol_recycling = (kg.eol_recycling ?? 0) + p.unit_mass_kg * wo.good_units // Scope 3 cat. 12, if every mattress sold were recycled
  }
  // Foam chemicals for blocks sold, booked as foam mass and tagged to the foam job so mattress batches never carry them.
  const blocks = readings.filter((r) => r.asset_id === 'FOM-01' && r.job_id === FOAM_JOB && r.date.startsWith(month)).reduce((a, r) => a + r.output_qty, 0)
  for (const date of days) {
    for (const [activity_type, total] of Object.entries(kg)) {
      readings.push({ date, asset_id: 'PLANT', activity_type, quantity: round(total / days.length), unit: 'kg', source: 'manual', ref: `M-${activity_type}-${date}` })
    }
    readings.push({ date, asset_id: 'PLANT', job_id: FOAM_JOB, activity_type: 'pu_foam', quantity: round(blocks / days.length), unit: 'kg', source: 'manual', ref: `M-foam-blocks-${date}` })
  }
}

// A few serial numbers per batch, for the passport.
const units = workorders.flatMap((w) => [1, 2, 3].map((n) => ({ serial: `KV-${w.product_id.slice(2)}-${w.month.replace('-', '')}-${String(n).padStart(4, '0')}`, product_id: w.product_id, wo_id: w.wo_id })))

const quoted = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, `"${r[k]}"`])) }))
csv('machines.csv', ['asset_id', 'name', 'type', 'activity_type', 'output_unit', 'benchmark_per_unit', 'color', 'rated_kw'], machines)
csv('jobs.csv', ['job_id', 'description'], quoted(jobs, 'description'))
csv('factors.csv', ['activity_type', 'label', 'unit', 'scope', 'kgco2e_per_unit', 'version', 'status', 'source', 'kwh_per_unit'], quoted(factors, 'label', 'source'))
// Monthly plant figures. Revenue near Sheela's 15.4 GJ per crore. main_meter_kwh = grid import at the utility meter;
// solar_kwh = rooftop solar used on site. Plant use = both; the machines' sub-meters explain most of it, lighting,
// offices and losses (about 8,500 kWh a month) and missed readings the rest.
const SUN = { '04': 1.12, '05': 1.1, '06': 0.92, '07': 0.78, '08': 0.8, '09': 0.92, '10': 1.02, '11': 1.03, '12': 1, '01': 1.04, '02': 1.1, '03': 1.15 }
csv('plant.csv', ['month', 'revenue_inr_lakh', 'main_meter_kwh', 'solar_kwh'], months.map((month) => {
  const solar = 14500 * SUN[month.slice(5)] * jitter(0.08)
  return { month, revenue_inr_lakh: round(2160 * jitter(0.1)), main_meter_kwh: Math.round(consumed[month] + 8500 * jitter(0.1) - solar), solar_kwh: Math.round(solar) }
}))
csv('readings.csv', COLUMNS, readings)
csv('pending.csv', ['id', 'submitted_by', 'submitted_at', ...COLUMNS], pending)
csv('products.csv', ['product_id', 'job_id', 'name', 'hsn_code', 'unit_mass_kg', 'unit_price_inr', 'scrap_rate'], quoted(products, 'name'))
csv('bom.csv', ['product_id', 'part', 'material', 'mass_kg_per_unit', 'factor_id', 'dqr', 'recycled_pct', 'recycled_type', 'recoverable_pct', 'recovery', 'biogenic_c_pct'], quoted(bom, 'material'))
csv('chemicals.csv', ['material', 'stage', 'chemical', 'cas', 'role', 'amount', 'basis'], quoted(chemicals, 'stage', 'chemical', 'role'))
// Per-product passport facts. Ticking GSM/weave and recoverable mass come from the BOM; certificates are fictitious.
const passport = products.map((p, i) => {
  const parts = bom.filter((b) => b.product_id === p.product_id), tick = parts.find((b) => b.part === 'Ticking').material
  const mass = parts.reduce((a, b) => a + b.mass_kg_per_unit, 0), rec = parts.reduce((a, b) => a + (b.mass_kg_per_unit * b.recoverable_pct) / 100, 0)
  const n = String(i + 1).padStart(4, '0')
  return { product_id: p.product_id, category: 'Mattress', fr_rating: 'Flammability test result on file',
    fr_treatment: 'Organophosphorus flame retardant finish on the ticking, about 8% on fabric weight, applied by the fabric supplier',
    bis_licence: `Licence reference BIS-${n}`, fibre_composition: 'Polyester 100% (ticking)',
    gsm: tick.match(/(\d+) GSM/)[1], weave: /jacquard/i.test(tick) ? 'Knit jacquard' : /damask/i.test(tick) ? 'Woven damask' : 'Knit',
    dye_certificate: `Dye safety certificate DSC-${n}`, chemical_certificate: `Chemical safety certificate CSC-${n}`,
    care: 'Spot clean with a damp cloth and mild soap, air the mattress regularly and rotate it every three months.',
    warranty_years: [10, 7, 8][i], expected_life_years: [10, 8, 9][i],
    epr_status: 'Voluntary take-back programme run by the maker',
    take_back: 'Contact the seller to book a collection when the mattress reaches end of life; the plant takes it back for dismantling',
    recyclability: `Up to ${Math.round((rec / mass) * 100)}% of mass recoverable where mattress recycling exists (estimate from California recovery rates; no collection network in India yet)`, buyback_note: 'Buyback value to be agreed at collection',
    spare_parts: 'Zip-off ticking cover and the top comfort layer can be ordered as spare parts through the seller, quoting the serial number.',
    repairability: `The cover unzips for cleaning or replacement.${parts.some((b) => /spring/i.test(b.part + b.material)) ? ' The pocket-spring unit is encased and is not user-serviceable.' : ' The comfort layers are bonded only at the perimeter and can be separated for repair or replacement.'}`,
    provenance_cluster: 'Maharashtra, India' }
})
csv('process.csv', ['product_id', 'seq', 'stage', 'sub_process', 'asset_id'], quoted(process_, 'sub_process'))
csv('passport.csv', ['product_id', 'category', 'fr_rating', 'fr_treatment', 'bis_licence', 'fibre_composition', 'gsm', 'weave', 'dye_certificate', 'chemical_certificate', 'care', 'warranty_years', 'expected_life_years', 'epr_status', 'take_back', 'recyclability', 'buyback_note', 'spare_parts', 'repairability', 'provenance_cluster'],
  quoted(passport, 'fr_rating', 'fr_treatment', 'bis_licence', 'dye_certificate', 'chemical_certificate', 'care', 'epr_status', 'take_back', 'recyclability', 'provenance_cluster', 'buyback_note', 'fibre_composition', 'spare_parts', 'repairability'))
csv('workorders.csv', ['wo_id', 'product_id', 'job_id', 'month', 'good_units', 'scrap_units'], workorders)
csv('units.csv', ['serial', 'product_id', 'wo_id'], units)

// Upload examples: Sunday overtime, one shift per format so all three can be imported.
const example = (shift) => machines.slice(0, 4).map((m) => ({ ...reading(m, '2026-03-29', shift, 1, 'manual'), source: '' }))
const matrix = (rows) => [COLUMNS, ...rows.map((r) => COLUMNS.map((c) => r[c] ?? ''))]
csv('upload-examples/template.csv', COLUMNS, [])
csv('upload-examples/example.csv', COLUMNS, example('A'))
await writeXlsxFile(matrix(example('B')).map((r) => r.map((v) => (v === '' ? null : { value: v, type: typeof v === 'number' ? Number : String })))).toFile('public/data/upload-examples/example.xlsx')
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent(`<style>body{font:9px sans-serif}td,th{text-align:left;padding:3px 7px;white-space:nowrap}</style><h3>Sample shift log (synthetic)</h3><table>${matrix(example('C')).map((r) => `<tr>${r.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</table>`)
await page.pdf({ path: 'public/data/upload-examples/example.pdf', landscape: true, format: 'A4' })
await browser.close()
console.log(readings.length, 'readings,', pending.length, 'pending')
