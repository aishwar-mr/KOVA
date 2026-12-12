import { validate } from '../data/schema.js'
import { TYPES } from '../track/track.js'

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
  // The footprint is Scope 1 + 2. Scope 3 is an estimate and is kept apart, never added to it.
  const operational = (list) => total(list.filter((r) => factor[r.activity_type].scope < 3))
  const matches = (r) => (!filters.machine || r.asset_id === filters.machine) && (!filters.shift || r.shift === filters.shift) && (!filters.job || r.job_id === filters.job)
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const range = ranges(filters.period, latest)
  const inRange = rows.filter((r) => r.date >= range.from && r.date <= range.to)
  const shown = inRange.filter(matches)
  const scope = (n) => total(shown.filter((r) => factor[r.activity_type].scope === n))
  const now = operational(shown)
  const first = rows.reduce((a, r) => (r.date < a ? r.date : a), latest)
  const before = operational(rows.filter((r) => r.date >= range.prevFrom && r.date <= range.prevTo && matches(r)))
  // Compare only when the data reaches back to the start of the previous period.
  const delta = before && first <= range.prevFrom ? ((now - before) / before) * 100 : null

  const machines = model.machines.filter((m) => !filters.machine || m.asset_id === filters.machine)
  // Energy by source, in kWh through each fuel's calorific value; stage = the machine's process stage.
  const mix = model.factors.filter((f) => f.kwh_per_unit > 0).map((f) => {
    const used = shown.filter((r) => r.activity_type === f.activity_type)
    const amount = used.reduce((a, r) => a + r.quantity, 0)
    return { ...f, amount, kwh: amount * f.kwh_per_unit, t: total(used) }
  }).filter((m) => m.amount > 0)
  const stageOf = (r) => model.machines.find((m) => m.asset_id === r.asset_id)?.type ?? 'Site fuel'
  const stageT = {}
  for (const r of shown.filter((x) => factor[x.activity_type].scope < 3)) stageT[stageOf(r)] = (stageT[stageOf(r)] ?? 0) + tonnes(r)
  const perMachine = machines.map((m) => {
    const own = shown.filter((r) => r.asset_id === m.asset_id)
    const timed = own.filter((r) => r.output_qty > 0 && r.activity_type === m.activity_type)
    const used = timed.reduce((a, r) => a + r.quantity, 0)
    const ideal = timed.reduce((a, r) => a + r.output_qty * m.benchmark_per_unit, 0)
    return { ...m, t: operational(own), efficiency: used ? Math.round((ideal / used) * 100) : null }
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
    mix, stages: Object.entries(stageT).map(([name, t]) => ({ name, t })).sort((a, b) => b.t - a.t),
    range, total: now, s1: scope(1), s2: scope(2), s3: scope(3), delta,
    energy: shown.filter((r) => r.activity_type === 'electricity').reduce((a, r) => a + r.quantity, 0),
    efficiency: rated.length ? Math.round(rated.reduce((a, m) => a + m.efficiency, 0) / rated.length) : null,
    below: rated.filter((m) => m.efficiency < BELOW).length,
    completeness: expected ? Math.min(100, Math.round((got.size / expected) * 100)) : 0,
    intensity: revenue ? operational(inRange) / revenue : null,
    machines: perMachine,
    top: [...perMachine].sort((a, b) => b.t - a.t).slice(0, 5),
    trend: Object.keys(byMonth).sort().slice(-12).map((month) => ({ month, scopes: byMonth[month] })),
  }
}

// Extra cuts for Analytics and ESG, on top of the same filters.
export function breakdown(rows, model, filters) {
  const factor = Object.fromEntries(model.factors.map((f) => [f.activity_type, f]))
  const tonnes = (r) => (r.quantity * factor[r.activity_type].kgco2e_per_unit) / 1000
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const { from, to } = ranges(filters.period, latest)
  const matching = rows.filter((r) => (!filters.machine || r.asset_id === filters.machine) && (!filters.shift || r.shift === filters.shift) && (!filters.job || r.job_id === filters.job))
  const shown = matching.filter((r) => r.date >= from && r.date <= to)

  // Where each scope comes from: electricity by machine, everything else by activity (and machine, if any).
  const sources = [new Map(), new Map(), new Map()]
  const shifts = ['A', 'B', 'C'].map(() => [0, 0, 0])
  for (const r of shown) {
    const f = factor[r.activity_type]
    const machine = model.machines.find((m) => m.asset_id === r.asset_id)
    const name = !machine ? f.label : f.scope === 2 ? machine.name : `${machine.name} (${f.label.toLowerCase()})`
    const entry = sources[f.scope - 1].get(name) ?? { name, t: 0, placeholder: f.status === 'placeholder' }
    entry.t += tonnes(r)
    sources[f.scope - 1].set(name, entry)
    if (r.shift) shifts['ABC'.indexOf(r.shift)][f.scope - 1] += tonnes(r)
  }

  // Output can only be added up in one unit: the selected machine's, or all machines that count pieces.
  const counted = model.machines.filter((m) => (filters.machine ? m.asset_id === filters.machine : m.output_unit === 'pcs'))
  const own = Object.fromEntries(counted.map((m) => [m.asset_id, m]))
  // Plant view: a finished piece carries the electricity of every machine, but is counted only once, at packing.
  const powered = Object.fromEntries((filters.machine ? counted : model.machines.filter((m) => m.activity_type === 'electricity')).map((m) => [m.asset_id, m]))
  // Energy for jobs that never reach packing (foam sold as blocks) is not carried by a packed piece.
  const packed = new Set(matching.filter((r) => own[r.asset_id]).map((r) => r.job_id))
  const months = {}
  for (const r of matching) {
    if (powered[r.asset_id]?.activity_type !== r.activity_type || (r.job_id && !packed.has(r.job_id))) continue
    const m = (months[r.date.slice(0, 7)] ??= { month: r.date.slice(0, 7), energy: 0, output: 0, t: 0 })
    m.energy += r.quantity
    m.output += own[r.asset_id] ? r.output_qty ?? 0 : 0
    m.t += tonnes(r)
  }

  return {
    sources: sources.map((s) => [...s.values()].sort((a, b) => b.t - a.t)),
    shifts,
    production: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).slice(-12).map((m) => ({ ...m, intensity: (m.t * 1000) / m.output })),
    outputUnit: counted[0]?.output_unit ?? '',
    energyUnit: counted[0] ? factor[counted[0].activity_type].unit : '',
    machineScopes: model.machines.filter((m) => !filters.machine || m.asset_id === filters.machine).map((m) => {
      const t = [0, 0, 0]
      for (const r of shown) if (r.asset_id === m.asset_id) t[factor[r.activity_type].scope - 1] += tonnes(r)
      return { name: m.name, t }
    }),
  }
}

// Sheela Foam Ltd, BRSR FY 2024-25, standalone (10 plants), as published; not assured. Per tonne = per t of foam.
export const SHEELA = { renewable: 6133.41, grid: 31134.22, fuel: 2585, total: 39852.2, gjPerCrore: 15.4, gjPerTonne: 0.6,
  s1: 422.62, s2: 6265.91, tPerCrore: 2.58, tPerTonne: 0.1, waterPerTonne: 0.85 }

// Facility view for the financial year, from the main meters (BRSR Core style), and how much of the main meter the
// machine sub-meters explain. Scope 2 here is grid import x grid factor; the ledger charges every sub-metered kWh.
export function facility(rows, model) {
  const factor = Object.fromEntries(model.factors.map((f) => [f.activity_type, f]))
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  if (!latest) return null
  const { from, to } = ranges('Financial year', latest)
  const fy = rows.filter((r) => r.date >= from && r.date <= to && model.meters[r.date.slice(0, 7)])
  const sum = (list, f) => list.reduce((a, x) => a + f(x), 0)
  const months = [...new Set(fy.map((r) => r.date.slice(0, 7)))].sort().map((month) => {
    const { grid, solar } = model.meters[month]
    const sub = sum(fy.filter((r) => r.asset_id !== 'PLANT' && r.activity_type === 'electricity' && r.date.startsWith(month)), (r) => r.quantity)
    return { month, grid, solar, use: grid + solar, sub, unmetered: grid + solar - sub }
  })
  if (!months.length) return null
  const gj = (kwh) => kwh * 0.0036
  const of = (type) => sum(fy.filter((r) => r.activity_type === type), (r) => r.quantity)
  const renewable = gj(sum(months, (m) => m.solar)), grid = gj(sum(months, (m) => m.grid))
  const fuel = gj(sum(fy.filter((r) => factor[r.activity_type].scope === 1), (r) => r.quantity * factor[r.activity_type].kwh_per_unit))
  const s1 = sum(fy.filter((r) => factor[r.activity_type].scope === 1), (r) => r.quantity * factor[r.activity_type].kgco2e_per_unit) / 1000
  const s2 = (sum(months, (m) => m.grid) * (factor.electricity?.kgco2e_per_unit ?? 0)) / 1000
  const pour = model.machines.find((m) => m.output_unit === 'kg foam') // the pouring line; later foam machines see the same foam again
  const foam = pour ? sum(fy.filter((r) => r.asset_id === pour.asset_id), (r) => r.output_qty ?? 0) / 1000 : 0
  const crore = sum(months, (m) => model.revenue[m.month] ?? 0) / 100
  const per = (v, d) => (d ? v / d : null)
  const total = renewable + grid + fuel
  const use = sum(months, (m) => m.use), sub = sum(months, (m) => m.sub)
  return { months, renewable, grid, fuel, total, s1, s2, foam, crore,
    gjPerCrore: per(total, crore), gjPerTonne: per(total, foam), tPerCrore: per(s1 + s2, crore), tPerTonne: per(s1 + s2, foam),
    waterPerTonne: per(of('water'), foam), explained: per(sub, use) }
}

// The ledger is the shipped readings plus approved entries plus imports. Rejected entries free their slot.
// remote = what the database holds: approved readings from any browser, and the approval queue (ids start with "d").
export function buildData(model, saved, remote = { approved: [], queue: [] }) {
  // The database is untrusted: anyone signed in can POST a row straight to the API, skipping the page's checks.
  // Validate every remote row here, or one unknown activity_type crashes summary() on every dashboard.
  const remoteApproved = validate(remote.approved, model).rows
  const remoteQueue = remote.queue
    .map((e) => ({ ...e, row: validate([e.row], model).rows[0] }))
    .filter((e) => e.row)
  const held = [...model.readings, ...remoteApproved, ...remoteQueue.filter((e) => e.status !== 'rejected').map((e) => e.row)]
  const entries = []
  for (const entry of model.pending) {
    const status = saved.resolved[entry.id] ?? 'pending'
    if (status === 'rejected') { entries.push({ ...entry, status }); continue }
    const [row] = validate([entry.row], { ...model, existing: held }).rows
    if (!row) continue
    held.push(row)
    entries.push({ ...entry, row, status })
  }
  entries.push(...remoteQueue)
  const imported = validate(saved.added, { ...model, existing: held }).rows
  const approved = entries.filter((e) => e.status === 'approved' && !e.id.startsWith?.('d')).map((e) => e.row)
  const seen = new Set([...model.readings, ...approved, ...imported].map((r) => r.ref).filter(Boolean))
  const rows = [...model.readings, ...approved, ...imported, ...remoteApproved.filter((r) => !seen.has(r.ref))]
  const pending = entries.filter((e) => e.status === 'pending')
  return { rows, imported, entries, pending, taken: [...rows, ...pending.map((e) => e.row)] }
}

// localStorage is user-editable: keep only the shape we write. Rows are re-validated after data loads.
export function parseState(raw) {
  const clean = { role: null, resolved: {}, added: [], track: [] }
  try {
    const s = JSON.parse(raw)
    if (['admin', 'operator', 'manufacturer'].includes(s?.role)) clean.role = s.role
    for (const [id, how] of Object.entries(s?.resolved ?? {})) {
      if (how === 'approved' || how === 'rejected') clean.resolved[id] = how
    }
    if (Array.isArray(s?.added)) clean.added = s.added
    if (Array.isArray(s?.track)) clean.track = s.track.filter((e) => typeof e?.serial === 'string' && TYPES.includes(e.type) && Number.isFinite(e.at) && (e.type !== 'report' || (Math.abs(e.lat) <= 90 && Math.abs(e.lng) <= 180)))
  } catch { /* corrupt storage: start fresh */ }
  return clean
}
