import { MACHINES, SCOPE, ENERGY_KWH } from './data.js'

const PERIOD = { Today: 0.033, 'This week': 0.23, 'This quarter': 3.1, 'FY 2025–26': 11.6 }

// shortcut: filters scale the monthly totals by fixed factors (as the prototype does) and Job has no effect,
// replace with filtering of real entries once per-machine/shift/job data exists.
export function summary({ machine, shift, period }) {
  const one = machine !== 'All machines'
  const mul = (PERIOD[period] ?? 1) * (one ? 0.22 : 1) * (shift === 'All shifts' ? 1 : 0.34)
  const machines = one ? MACHINES.filter((m) => m.name === machine) : MACHINES
  const avg = (key) => Math.round(machines.reduce((a, m) => a + m[key], 0) / machines.length)
  const s1 = SCOPE.s1 * mul, s2 = SCOPE.s2 * mul, s3 = SCOPE.s3 * mul
  return {
    mul, s1, s2, s3, total: s1 + s2 + s3, energy: ENERGY_KWH * mul,
    efficiency: avg('eff'), benchmark: avg('bench'),
    below: machines.filter((m) => m.eff < m.bench - 8).length,
  }
}

// localStorage is user-editable: accept only the shape we write.
export function parseState(raw) {
  const clean = { role: null, resolved: {} }
  try {
    const s = JSON.parse(raw)
    if (s?.role === 'admin' || s?.role === 'operator') clean.role = s.role
    for (const [id, how] of Object.entries(s?.resolved ?? {})) {
      if (how === 'approved' || how === 'rejected') clean.resolved[id] = how
    }
  } catch { /* corrupt storage: start fresh */ }
  return clean
}
