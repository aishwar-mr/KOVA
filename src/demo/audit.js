import { ranges } from './logic.js'

const LOW = 50, HIGH = 90 // average motor loading, % of rated kW
const BELOW = 92 // % of benchmark under which a process is flagged

// Energy audit of the ledger for the period: per process, per batch, with findings. Pure; no I/O.
export function audit(rows, model, filters, lm) {
  const factor = Object.fromEntries(model.factors.map((f) => [f.activity_type, f]))
  const kwhOf = (r) => r.quantity * factor[r.activity_type].kwh_per_unit
  const tonnes = (r) => (factor[r.activity_type].scope < 3 ? (r.quantity * factor[r.activity_type].kgco2e_per_unit) / 1000 : 0)
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const range = ranges(filters.period, latest)
  const inRange = rows.filter((r) => r.date >= range.from && r.date <= range.to)
  const shown = inRange.filter((r) => (!filters.machine || r.asset_id === filters.machine) && (!filters.shift || r.shift === filters.shift) && (!filters.job || r.job_id === filters.job))

  const processes = model.machines.filter((m) => !filters.machine || m.asset_id === filters.machine).map((m) => {
    const own = shown.filter((r) => r.asset_id === m.asset_id && r.activity_type === m.activity_type)
    const timed = own.filter((r) => r.output_qty > 0)
    const used = timed.reduce((a, r) => a + r.quantity, 0)
    const ideal = timed.reduce((a, r) => a + r.output_qty * m.benchmark_per_unit, 0)
    const output = timed.reduce((a, r) => a + r.output_qty, 0)
    const running = own.filter((r) => r.run_hours > 0)
    const hours = running.reduce((a, r) => a + r.run_hours, 0)
    const avgKw = m.activity_type === 'electricity' && hours ? running.reduce((a, r) => a + r.quantity, 0) / hours : null
    const efficiency = used ? (ideal / used) * 100 : null
    return {
      ...m, unit: factor[m.activity_type].unit, energy: own.reduce((a, r) => a + r.quantity, 0), kwh: own.reduce((a, r) => a + kwhOf(r), 0), t: own.reduce((a, r) => a + tonnes(r), 0),
      output, perUnit: output ? used / output : null, efficiency, gap: efficiency === null ? null : efficiency - 100,
      excess: Math.max(0, used - ideal), excessKwh: Math.max(0, used - ideal) * factor[m.activity_type].kwh_per_unit,
      excessT: (Math.max(0, used - ideal) * factor[m.activity_type].kgco2e_per_unit) / 1000,
      loading: avgKw !== null && m.rated_kw ? (avgKw / m.rated_kw) * 100 : null,
    }
  })
  // plant-level fuel has no machine: shown so the table adds up to the dashboard
  const site = shown.filter((r) => r.asset_id === 'PLANT' && factor[r.activity_type].scope < 3 && factor[r.activity_type].kwh_per_unit > 0)
  const siteRow = site.length && !filters.machine ? { name: 'Site fuel (forklifts, generator)', kwh: site.reduce((a, r) => a + kwhOf(r), 0), t: site.reduce((a, r) => a + tonnes(r), 0) } : null

  const findings = processes.flatMap((p) => {
    const out = []
    if (p.efficiency !== null && p.efficiency < BELOW) {
      out.push({ name: p.name, saving: p.excessKwh, text: `${p.name} is ${(100 - p.efficiency).toFixed(0)}% below its sample benchmark efficiency, using about ${(10000 / p.efficiency - 100).toFixed(0)}% more energy per ${p.output_unit}. The excess is about ${Math.round(p.excessKwh).toLocaleString('en-IN')} kWh (${p.excessT.toFixed(1)} tCO₂e) in this period. Check set points, idle running and maintenance.` })
    }
    if (p.loading !== null && p.loading < LOW) out.push({ name: p.name, saving: 0, text: `${p.name} averages ${p.loading.toFixed(0)}% of its rated load while running. The motor may be oversized or run part-loaded; consider right-sizing or a variable-speed drive.` })
    if (p.loading !== null && p.loading > HIGH) out.push({ name: p.name, saving: 0, text: `${p.name} averages ${p.loading.toFixed(0)}% of its rated load while running. Check it is not overloaded.` })
    return out
  }).sort((a, b) => b.saving - a.saving)

  const batches = lm ? lm.orders.filter((w) => w.month >= range.from.slice(0, 7) && w.month <= range.to.slice(0, 7)).map((wo) => {
    const tagged = inRange.filter((r) => r.job_id === wo.job_id && r.date.startsWith(wo.month))
    const timed = tagged.filter((r) => r.output_qty > 0 && model.machines.find((m) => m.asset_id === r.asset_id)?.activity_type === r.activity_type)
    const ideal = timed.reduce((a, r) => a + r.output_qty * model.machines.find((m) => m.asset_id === r.asset_id).benchmark_per_unit, 0)
    const used = timed.reduce((a, r) => a + r.quantity, 0)
    const kwh = tagged.reduce((a, r) => a + kwhOf(r), 0)
    return { wo, kwhPerUnit: kwh / wo.good_units, kgPerUnit: (tagged.reduce((a, r) => a + tonnes(r), 0) * 1000) / wo.good_units, efficiency: used ? (ideal / used) * 100 : null }
  }).sort((a, b) => b.wo.month.localeCompare(a.wo.month) || a.wo.product.name.localeCompare(b.wo.product.name)) : []

  const sum = (key) => processes.reduce((a, p) => a + p[key], 0) + (siteRow?.[key] ?? 0)
  return { range, processes, siteRow, findings, batches, kwh: sum('kwh'), t: sum('t'), excessKwh: processes.reduce((a, p) => a + p.excessKwh, 0) }
}
