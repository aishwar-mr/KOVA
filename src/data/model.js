import { csvObjects } from './parse.js'
import { validate } from './schema.js'

export const FILES = ['machines', 'jobs', 'factors', 'plant', 'readings', 'pending']

export function buildModel(texts) {
  const t = Object.fromEntries(FILES.map((name, i) => [name, csvObjects(texts[i])]))
  const machines = t.machines.map((m) => ({ ...m, benchmark_per_unit: Number(m.benchmark_per_unit), rated_kw: Number(m.rated_kw) || null }))
  const factors = t.factors.map((f) => ({ ...f, scope: Number(f.scope), kgco2e_per_unit: Number(f.kgco2e_per_unit), kwh_per_unit: Number(f.kwh_per_unit) || 0 }))
  const strict = (input, existing) => {
    const { rows, errors } = validate(input, { machines, factors, existing })
    if (errors.length) throw new Error(`${errors.length} bad rows, first: row ${errors[0].row}: ${errors[0].message}`)
    return rows
  }
  const readings = strict(t.readings, [])
  const queued = strict(t.pending, readings)
  const pending = t.pending.map((p, i) => ({ id: p.id, by: p.submitted_by, at: p.submitted_at, row: queued[i] }))
  const revenue = Object.fromEntries(t.plant.map((p) => [p.month, Number(p.revenue_inr_lakh)]))
  // Main meters are optional columns: months without both readings are left out of the facility view.
  const meters = Object.fromEntries(t.plant.filter((p) => p.main_meter_kwh && p.solar_kwh).map((p) => [p.month, { grid: Number(p.main_meter_kwh), solar: Number(p.solar_kwh) }]))
  return { machines, factors, jobs: t.jobs, revenue, meters, readings, pending }
}

export async function loadModel(base) {
  return buildModel(await Promise.all(FILES.map(async (name) => {
    const res = await fetch(new URL(`${name}.csv`, base))
    if (!res.ok) throw new Error(`${name}.csv: ${res.status}`)
    return res.text()
  })))
}
