import { validate } from '../data/schema.js'

const BELOW = 92 // % of benchmark under which a machine needs attention
const iso = (d) => d.toISOString().slice(0, 10)
const utc = (y, m, d) => new Date(Date.UTC(y, m, d))

// Date ranges are relative to the newest reading, so sample and real data behave the same.
export function ranges(period, latest) {
  const [y, m, d] = latest.split('-').map(Number)
  const month = m - 1
  const span = (from, to, prevFrom, prevTo) => ({ from: iso(from), to: iso(to), prevFrom: iso(prevFrom), prevTo: iso(prevTo) })
  const end = utc(y, month, d)
  if (period === 'Latest day') return span(end, end, utc(y, month, d - 1), utc(y, month, d - 1))
  if (period === 'Last 7 days') return span(utc(y, month, d - 6), end, utc(y, month, d - 13), utc(y, month, d - 7))
  if (period === 'Last 3 months') return span(utc(y, month - 2, 1), end, utc(y, month - 5, 1), utc(y, month - 2, 0))
  if (period === 'Financial year') {
    const start = month >= 3 ? y : y - 1
    return span(utc(start, 3, 1), end, utc(start - 1, 3, 1), utc(start, 2, 31))
  }
  return span(utc(y, month, 1), end, utc(y, month - 1, 1), utc(y, month, 0))
}

const ALL = ''
export const emptyFilters = { machine: ALL, shift: ALL, job: ALL, period: 'This month' }

export function summary(rows, model, filters) {
  const factor = Object.fromEntries(model.factors.map((f) => [f.activity_type, f]))
  const tonnes = (r) => (r.quantity * factor[r.activity_type].kgco2e_per_unit) / 1000
  const total = (list) => list.reduce((a, r) => a + tonnes(r), 0)
  const matches = (r) => (!filters.machine || r.asset_id === filters.machine) && (!filters.shift || r.shift === filters.shift) && (!filters.job || r.job_id === filters.job)
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const range = ranges(filters.period, latest)
  const inRange = rows.filter((r) => r.date >= range.from && r.date <= range.to)
  const shown = inRange.filter(matches)
  const scope = (n) => total(shown.filter((r) => factor[r.activity_type].scope === n))
  const now = total(shown)
  const first = rows.reduce((a, r) => (r.date < a ? r.date : a), latest)
  const before = total(rows.filter((r) => r.date >= range.prevFrom && r.date <= range.prevTo && matches(r)))
  // Compare only when the data reaches back to the start of the previous period.
  const delta = before && first <= range.prevFrom ? ((now - before) / before) * 100 : null

  const machines = model.machines.filter((m) => !filters.machine || m.asset_id === filters.machine)
  const perMachine = machines.map((m) => {
    const own = shown.filter((r) => r.asset_id === m.asset_id)
    const timed = own.filter((r) => r.output_qty > 0 && r.activity_type === m.activity_type)
    const used = timed.reduce((a, r) => a + r.quantity, 0)
    const ideal = timed.reduce((a, r) => a + r.output_qty * m.benchmark_per_unit, 0)
    return { ...m, t: total(own), efficiency: used ? Math.round((ideal / used) * 100) : null }
  })
  const rated = perMachine.filter((m) => m.efficiency !== null)

  // Completeness: machine shifts with a reading, out of those expected on the days that have any data.
  const days = new Set(inRange.map((r) => r.date))
  const expected = days.size * machines.length * (filters.shift ? 1 : 3)
  const got = new Set(inRange.filter((r) => r.asset_id !== 'PLANT' && (!filters.machine || r.asset_id === filters.machine) && (!filters.shift || r.shift === filters.shift)).map((r) => `${r.date}|${r.shift}|${r.asset_id}`))

  // Intensity is plant-wide: revenue cannot be split by machine, shift or job.
  const monthDays = {}
  for (const date of new Set(rows.map((r) => r.date))) monthDays[date.slice(0, 7)] = (monthDays[date.slice(0, 7)] ?? 0) + 1
  const known = [...days].every((d) => model.revenue[d.slice(0, 7)])
  const revenue = known ? [...days].reduce((a, d) => a + model.revenue[d.slice(0, 7)] / monthDays[d.slice(0, 7)], 0) : 0

  const byMonth = {}
  for (const r of rows.filter(matches)) {
    const bucket = (byMonth[r.date.slice(0, 7)] ??= [0, 0, 0])
    bucket[factor[r.activity_type].scope - 1] += tonnes(r)
  }

  return {
    range, total: now, s1: scope(1), s2: scope(2), s3: scope(3), delta,
    energy: shown.filter((r) => r.activity_type === 'electricity').reduce((a, r) => a + r.quantity, 0),
    efficiency: rated.length ? Math.round(rated.reduce((a, m) => a + m.efficiency, 0) / rated.length) : null,
    below: rated.filter((m) => m.efficiency < BELOW).length,
    completeness: expected ? Math.min(100, Math.round((got.size / expected) * 100)) : 0,
    intensity: revenue ? total(inRange) / revenue : null,
    top: [...perMachine].sort((a, b) => b.t - a.t).slice(0, 5),
    trend: Object.keys(byMonth).sort().slice(-12).map((month) => ({ month, scopes: byMonth[month] })),
  }
}

// The ledger is the shipped readings plus approved entries plus imports. Rejected entries free their slot.
export function buildData(model, saved) {
  const submitted = saved.submitted.filter((e) => typeof e?.id === 'string' && e.id.startsWith('u'))
  const held = [...model.readings]
  const entries = []
  for (const entry of [...model.pending, ...submitted]) {
    const status = saved.resolved[entry.id] ?? 'pending'
    if (status === 'rejected') { entries.push({ ...entry, status }); continue }
    const [row] = validate([entry.row], { ...model, existing: held }).rows
    if (!row) continue
    held.push(row)
    entries.push({ ...entry, row, status })
  }
  const imported = validate(saved.added, { ...model, existing: held }).rows
  const approved = entries.filter((e) => e.status === 'approved').map((e) => e.row)
  const rows = [...model.readings, ...approved, ...imported]
  const pending = entries.filter((e) => e.status === 'pending')
  return { rows, imported, entries, pending, taken: [...rows, ...pending.map((e) => e.row)] }
}

// localStorage is user-editable: keep only the shape we write. Rows are re-validated after data loads.
export function parseState(raw) {
  const clean = { role: null, resolved: {}, added: [], submitted: [] }
  try {
    const s = JSON.parse(raw)
    if (s?.role === 'admin' || s?.role === 'operator') clean.role = s.role
    for (const [id, how] of Object.entries(s?.resolved ?? {})) {
      if (how === 'approved' || how === 'rejected') clean.resolved[id] = how
    }
    if (Array.isArray(s?.added)) clean.added = s.added
    if (Array.isArray(s?.submitted)) clean.submitted = s.submitted
  } catch { /* corrupt storage: start fresh */ }
  return clean
}
