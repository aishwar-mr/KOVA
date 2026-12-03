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

// monthly = typical energy per month; achieved = benchmark energy per unit / actual energy per unit
const machines = [
  ['CNC-01', 'CNC Lathe #1', 'Machining', 'electricity', 'pcs', 18400, 6.0, 0.89, '#157a52'],
  ['FUR-02', 'Induction Furnace', 'Melting', 'electricity', 'pcs', 41200, 57, 0.83, '#b4472e'],
  ['INJ-03', 'Injection Moulder', 'Moulding', 'electricity', 'pcs', 22600, 0.9, 0.97, '#c0851a'],
  ['CMP-04', 'Air Compressor', 'Utility', 'electricity', 'm3', 15900, 0.12, 0.8, '#2f7f9e'],
  ['BLR-05', 'Steam Boiler', 'Utility', 'diesel', 't steam', 7290, 70, 0.89, '#7a5cb4'],
  ['WLD-06', 'Welding Station', 'Fabrication', 'electricity', 'joints', 9800, 1.4, 0.96, '#0f9e6e'],
  ['PCL-07', 'Powder Coating Line', 'Finishing', 'electricity', 'pcs', 12400, 3.5, 0.86, '#c94f7c'],
].map(([asset_id, name, type, activity_type, output_unit, monthly, benchmark, achieved, color]) =>
  ({ asset_id, name, type, activity_type, output_unit, benchmark_per_unit: round(benchmark, 3), color, monthly, achieved }))

const jobs = [['JOB-2291', 'Valve bodies'], ['JOB-2288', 'Brackets'], ['JOB-2274', 'Housings'], ['JOB-2265', 'Flanges']]
  .map(([job_id, description]) => ({ job_id, description }))

const factors = [
  { activity_type: 'electricity', label: 'Purchased electricity', unit: 'kWh', scope: 2, kgco2e_per_unit: 0.71, status: 'sourced', source: 'CEA CO2 Baseline Database v21.0 (FY 2024-25 grid average)' },
  { activity_type: 'diesel', label: 'Diesel', unit: 'L', scope: 1, kgco2e_per_unit: 2.66155, status: 'secondary', source: 'UK DESNZ 100% mineral diesel (via third-party table; check workbook)' },
  { activity_type: 'lpg', label: 'LPG', unit: 'kg', scope: 1, kgco2e_per_unit: 2.93936, status: 'secondary', source: 'UK DESNZ LPG (via third-party table; check workbook)' },
  { activity_type: 'steel', label: 'Raw material (steel)', unit: 'kg', scope: 3, kgco2e_per_unit: 2.0, status: 'placeholder', source: 'Not sourced: replace with supplier figure' },
  { activity_type: 'freight_road', label: 'Inbound road freight', unit: 'tkm', scope: 3, kgco2e_per_unit: 0.1, status: 'placeholder', source: 'Not sourced: replace' },
  { activity_type: 'commute', label: 'Employee commute', unit: 'pkm', scope: 3, kgco2e_per_unit: 0.1, status: 'placeholder', source: 'Not sourced: replace' },
]
const unitOf = Object.fromEntries(factors.map((f) => [f.activity_type, f.unit]))
const plantMonthly = { lpg: 4490, steel: 19000, freight_road: 148000, commute: 90000 }

const SHIFTS = { A: 1.08, B: 1.02, C: 0.9 }
const dates = []
for (let d = new Date('2025-04-01'); d <= new Date('2026-03-31'); d.setUTCDate(d.getUTCDate() + 1)) {
  if (d.getUTCDay() !== 0) dates.push(d.toISOString().slice(0, 10))
}

// Slots on the last day that wait in the approval queue.
const pendingSlots = [['FUR-02', 'B', 'R. Nandkumar'], ['CNC-01', 'A', 'S. Iyer'], ['PCL-07', 'A', 'M. Deshpande'], ['INJ-03', 'C', 'A. Khan']]
const last = dates.at(-1)

function reading(m, date, shift, progress, source) {
  const quantity = (m.monthly / 78) * SHIFTS[shift] * (1.08 - 0.1 * progress) * jitter(0.16)
  const night = m.asset_id === 'CNC-01' && shift === 'C' ? 0.85 : 1
  const output = (quantity * m.achieved * night * jitter(0.08)) / m.benchmark_per_unit
  const job = m.type === 'Utility' ? '' : jobs[Math.floor(random() * jobs.length)].job_id
  return { date, shift, asset_id: m.asset_id, job_id: job, activity_type: m.activity_type, quantity: round(quantity),
    unit: unitOf[m.activity_type], output_qty: round(output), run_hours: round(5.5 + random() * 2.3), source,
    ref: `${source === 'iot' ? 'S' : 'M'}-${m.asset_id}-${date}-${shift}` }
}

const readings = []
const pending = []
dates.forEach((date, i) => {
  const progress = i / (dates.length - 1)
  for (const m of machines) {
    for (const shift of Object.keys(SHIFTS)) {
      const row = reading(m, date, shift, progress, m.activity_type === 'electricity' ? 'iot' : 'manual')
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

const months = [...new Set(dates.map((d) => d.slice(0, 7)))]
csv('machines.csv', ['asset_id', 'name', 'type', 'activity_type', 'output_unit', 'benchmark_per_unit', 'color'], machines)
csv('jobs.csv', ['job_id', 'description'], jobs)
csv('factors.csv', ['activity_type', 'label', 'unit', 'scope', 'kgco2e_per_unit', 'status', 'source'], factors.map((f) => ({ ...f, source: `"${f.source}"` })))
csv('plant.csv', ['month', 'revenue_inr_lakh'], months.map((month) => ({ month, revenue_inr_lakh: round(430 * jitter(0.1)) })))
csv('readings.csv', COLUMNS, readings)
csv('pending.csv', ['id', 'submitted_by', 'submitted_at', ...COLUMNS], pending)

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
