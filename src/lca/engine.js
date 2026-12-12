// Cradle-to-gate product carbon footprint per batch (work order). Pure functions; no I/O.
// Boundary: materials (BOM) + process energy tagged to the batch + a share of facility overhead.
// Shared overhead is allocated by machine-hours, and re-run under mass and economic value so the
// three can be cross-checked (ISO 14044 asks for a sensitivity check on allocation choices).

const KEYS = ['machine_hours', 'mass', 'economic']
export const DECLARED_UNIT = 'One mattress as packed at the factory gate'
// Not in a batch: inbound freight, commute and water (plant Scope 3 only), capital goods, use and end of life (shown apart).
export const CUT_OFF = 'Inbound freight, commuting and water are counted for the plant, not the batch; capital goods are left out; use and end of life are outside the boundary (end of life is shown separately). No mass or emission cut-off threshold has been tested.'
const OVERHEAD_PLANT = new Set(['lpg', 'diesel']) // forklift and backup-generator fuel; materials come from the BOM

const sha256 = async (text) => {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function lcaModel({ model, products, bom, workorders, steps = [], chemicals = [] }) {
  const factor = Object.fromEntries(model.factors.map((f) => [f.activity_type, f]))
  const prod = Object.fromEntries(products.map((p) => [p.product_id, {
    ...p, unit_mass_kg: Number(p.unit_mass_kg), unit_price_inr: Number(p.unit_price_inr), scrap_rate: Number(p.scrap_rate),
  }]))
  const bomByProduct = {}
  for (const b of bom) (bomByProduct[b.product_id] ??= []).push({ ...b, mass_kg_per_unit: Number(b.mass_kg_per_unit), recycled_pct: Number(b.recycled_pct) || 0, recoverable_pct: Number(b.recoverable_pct) || 0, biogenic_c_pct: Number(b.biogenic_c_pct) || 0, factor: factor[b.factor_id] })
  const orders = workorders.map((w) => ({ ...w, good_units: Number(w.good_units), scrap_units: Number(w.scrap_units), product: prod[w.product_id] }))
    .filter((w) => w.product && w.good_units > 0)
  // utilities (compressed air) serve every batch, so they are shared, not tagged
  const utilities = new Set(model.machines.filter((m) => m.type === 'Utilities').map((m) => m.asset_id))
  return { utilities, steps, chemicals, factor, prod, bomByProduct, orders, byMonth: group(orders, (w) => w.month) }
}

const group = (list, key) => list.reduce((map, x) => (map.get(key(x)) ?? map.set(key(x), []).get(key(x))).push(x) && map, new Map())
const emit = (factor, qty) => qty * factor.kgco2e_per_unit
// Data quality: lower is better (1 primary measured … 4 proxy/allocated). Emission-weighted.
const SCORE = { measured: 1, metered: 2, secondary: 3, allocated: 4 }
const RATING = (s) => (s <= 1.5 ? 'A' : s <= 2.3 ? 'B' : s <= 3.2 ? 'C' : 'D')

// `rows` are the approved ledger readings; `lm` is lcaModel output.
export function computeBatch(wo, lm, rows) {
  const inMonth = (r) => r.date.startsWith(wo.month)
  const tagged = rows.filter((r) => inMonth(r) && r.job_id === wo.job_id)
  const parts = [] // every emission contribution, with its lineage

  // Materials from the BOM, scaled up for scrap (extra input the batch consumed).
  const materialMass = 1 + wo.product.scrap_rate
  for (const b of lm.bomByProduct[wo.product_id] ?? []) {
    const kg = b.mass_kg_per_unit * materialMass * wo.good_units
    parts.push({ stage: 'Materials', label: `${b.material}`, scope: b.factor.scope, quality: 'secondary',
      kgco2e: emit(b.factor, kg), basis: `${kg.toFixed(0)} kg × ${b.factor.kgco2e_per_unit} (${b.factor.activity_type} ${b.factor.version})`,
      factor_id: b.factor.activity_type, factor_version: b.factor.version })
  }
  // Process energy tagged to this batch (primary telemetry).
  for (const r of tagged) {
    const f = lm.factor[r.activity_type]
    parts.push({ stage: 'Process energy', label: lm.factor[r.activity_type].label, scope: f.scope,
      quality: r.source === 'iot' ? 'measured' : 'metered', kgco2e: emit(f, r.quantity),
      basis: `${r.quantity} ${r.unit} on ${r.date} shift ${r.shift}`, factor_id: f.activity_type, factor_version: f.version,
      ref: r.ref, machine_hours: r.run_hours ?? 0, asset_id: r.asset_id, quantity: r.quantity, unit: r.unit })
  }

  // Facility overhead for the month, shared across that month's batches.
  const siblings = lm.byMonth.get(wo.month) ?? [wo]
  const weight = (w, key) => {
    if (key === 'mass') return w.good_units * w.product.unit_mass_kg
    if (key === 'economic') return w.good_units * w.product.unit_price_inr
    return rows.filter((r) => r.date.startsWith(w.month) && r.job_id === w.job_id).reduce((a, r) => a + (r.run_hours ?? 0), 0) || w.good_units
  }
  const overheadPool = rows.filter(inMonth).filter((r) => lm.utilities.has(r.asset_id) || OVERHEAD_PLANT.has(r.activity_type))
  // Part of the pool serves jobs that are not batches (foam sold as blocks): batches carry only their share of machine-hours.
  const batchJobs = new Set(siblings.map((w) => w.job_id))
  const hours = (pred) => rows.filter((r) => inMonth(r) && r.job_id && pred(r)).reduce((a, r) => a + (r.run_hours ?? 0), 0)
  const allHours = hours(() => true)
  const batchShare = allHours ? hours((r) => batchJobs.has(r.job_id)) / allHours : 1
  const poolScope = { 1: 0, 2: 0 }
  for (const r of overheadPool) poolScope[lm.factor[r.activity_type].scope] += emit(lm.factor[r.activity_type], r.quantity) * batchShare
  const poolTotal = poolScope[1] + poolScope[2]

  const shareUnder = (key) => {
    const total = siblings.reduce((a, w) => a + weight(w, key), 0)
    return total ? weight(wo, key) / total : 1 / siblings.length
  }
  const share = shareUnder('machine_hours')
  const overheadScopes = { 1: poolScope[1] * share, 2: poolScope[2] * share }
  parts.push({ stage: 'Facility overhead', label: 'Compressed air and plant fuel (allocated by machine-hours)', scope: 2,
    quality: 'allocated', kgco2e: poolTotal * share, scope1: overheadScopes[1], scope2: overheadScopes[2],
    basis: `${poolTotal.toFixed(0)} kgCO₂e batch pool (${(batchShare * 100).toFixed(0)}% of plant overhead) × ${(share * 100).toFixed(1)}% share`, allocated: true })

  const total = parts.reduce((a, p) => a + p.kgco2e, 0)
  const scope1 = parts.reduce((a, p) => a + (p.scope1 ?? (p.scope === 1 ? p.kgco2e : 0)), 0)
  const scope2 = parts.reduce((a, p) => a + (p.scope2 ?? (p.scope === 2 ? p.kgco2e : 0)), 0)
  const perUnit = total / wo.good_units
  // Biogenic carbon held in the product (kg CO2), reported apart and never netted from the footprint (ISO 14067).
  const biogenic = (lm.bomByProduct[wo.product_id] ?? []).reduce((a, b) => a + (b.mass_kg_per_unit * wo.good_units * b.biogenic_c_pct) / 100 * (44 / 12), 0)

  // Allocation sensitivity: overhead share per unit under each key; spread drives confidence.
  const perUnitUnder = Object.fromEntries(KEYS.map((k) => [k, (total - poolTotal * share + poolTotal * shareUnder(k)) / wo.good_units]))
  const spread = Math.max(...Object.values(perUnitUnder)) - Math.min(...Object.values(perUnitUnder))
  const spreadPct = perUnit ? (spread / perUnit) * 100 : 0

  const dqrScore = total ? parts.reduce((a, p) => a + SCORE[p.quality] * p.kgco2e, 0) / total : 4
  const lineage = {
    wo_id: wo.wo_id, product: wo.product.name, hsn_code: wo.product.hsn_code, month: wo.month, good_units: wo.good_units,
    scrap_units: wo.scrap_units, allocation: 'machine_hours', boundary: 'cradle-to-gate', declared_unit: DECLARED_UNIT,
    factors: [...new Set(parts.filter((p) => p.factor_version).map((p) => `${p.factor_id}@${p.factor_version}`))].sort(),
    reading_refs: tagged.map((r) => r.ref).filter(Boolean).sort(),
  }
  return {
    wo, parts, total, perUnit, scope1, scope2, perUnitUnder, spreadPct, biogenic,
    dqrScore, rating: RATING(dqrScore), lineage,
  }
}

// Mass balance and circularity of one batch: what came in, what left as product, what was lost as factory scrap.
// Recycled content is a per-part estimate; recoverability uses MRC recovery rates, both from bom.csv.
export function circularity(wo, lm) {
  const lines = (lm.bomByProduct[wo.product_id] ?? []).map((b) => {
    const input = b.mass_kg_per_unit * (1 + wo.product.scrap_rate) * wo.good_units
    const product = b.mass_kg_per_unit * wo.good_units
    return { part: b.part, material: b.material, recovery: b.recovery, recycled_pct: b.recycled_pct, recycled_type: b.recycled_type, recoverable_pct: b.recoverable_pct,
      input, product, recycled: (input * b.recycled_pct) / 100, recoverable: (product * b.recoverable_pct) / 100 }
  })
  const sum = (key) => lines.reduce((a, l) => a + l[key], 0)
  const input = sum('input'), product = sum('product')
  const recycledAs = (type) => lines.filter((l) => l.recycled_type === type).reduce((a, l) => a + l.recycled, 0)
  const eol = lm.factor.eol_recycling // MRC incurred emissions per kg recycled; 0 when the factor is absent
  return { lines, input, product, waste: input - product, recycled: sum('recycled'), preConsumer: recycledAs('pre-consumer'), postConsumer: recycledAs('post-consumer'), virgin: input - sum('recycled'), eol: eol ? emit(eol, product) : 0,
    recycledPct: input ? (sum('recycled') / input) * 100 : 0, recoverable: sum('recoverable'), recoverablePct: product ? (sum('recoverable') / product) * 100 : 0 }
}

export const fingerprint = (lineage) => sha256(JSON.stringify(lineage))

// Audit CSV: one row per emission contribution, plus a batch summary line. Reproducible from the ledger.
export function auditCsv(result) {
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))
  const header = ['wo_id', 'product', 'hsn_code', 'stage', 'input', 'scope', 'data_quality', 'kgco2e', 'basis', 'factor']
  const rows = result.parts.map((p) => [result.wo.wo_id, result.wo.product.name, result.wo.product.hsn_code, p.stage, p.label,
    p.scope, p.quality, p.kgco2e.toFixed(2), p.basis, p.factor_version ? `${p.factor_id}@${p.factor_version}` : 'n/a'])
  const summary = ['SUMMARY', `per unit ${result.perUnit.toFixed(3)} kgCO2e`, `total ${result.total.toFixed(1)} kgCO2e`,
    `good ${result.wo.good_units}`, `DQR ${result.rating}`, `alloc spread ${result.spreadPct.toFixed(0)}%`,
    `biogenic carbon stored ${result.biogenic.toFixed(1)} kgCO2 (not netted)`, `declared unit: ${DECLARED_UNIT}`, '', '']
  return [header, ...rows, summary].map((r) => r.map(esc).join(',')).join('\n') + '\n'
}
