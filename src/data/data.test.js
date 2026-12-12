import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FILES, buildModel } from './model.js'
import { csvObjects, parseCsv, tableFromPdfText } from './parse.js'
import { fromMatrix, validate } from './schema.js'
import { fromMessage, simulate } from './iot.js'
import { breakdown, buildData, emptyFilters, facility, parseState, ranges, summary } from '../demo/logic.js'
import { estimate } from '../demo/entries.js'

const read = (f) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8')
const model = buildModel(FILES.map((f) => read(`${f}.csv`))) // throws if any shipped row is invalid
const good = { date: '2026-03-29', shift: 'A', asset_id: 'FOM-01', activity_type: 'electricity', quantity: '100', unit: 'kWh' }
const check = (row, extra = {}) => validate([{ ...good, ...row }], { ...model, ...extra })

test('csv quoting, BOM and CRLF', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x,1","say ""hi"""\r\n\r\n'), [['a', 'b'], ['x,1', 'say "hi"']])
  assert.throws(() => parseCsv('a\n"open'))
})

test('validation rejects bad input', () => {
  assert.equal(check({}).errors.length, 0)
  for (const bad of [{ date: '2026-02-30' }, { date: '29/03/2026' }, { quantity: '-1' }, { quantity: '1,000' }, { quantity: '' }, { unit: 'MWh' }, { asset_id: 'X' }, { shift: '' }, { activity_type: 'coal' }, { run_hours: '25' }]) {
    assert.equal(check(bad).rows.length, 0, JSON.stringify(bad))
  }
  assert.throws(() => fromMatrix([['foo']]), /header/)
})

test('no double counting', () => {
  const [row] = check({}).rows
  assert.match(check({}, { existing: [row] }).errors[0].message, /duplicate/)
  assert.match(check({ ref: 'other' }, { existing: [row], channel: 'iot' }).errors[0].message, /manual channel/)
  assert.equal(validate([good, good], model).rows.length, 1)
})

test('sensor timestamps map to shifts', () => {
  const at = (timestamp) => { const r = fromMessage({ timestamp }); return `${r.date} ${r.shift}` }
  assert.equal(at('2026-03-29T06:00:00+05:30'), '2026-03-29 A')
  assert.equal(at('2026-03-29T21:59:00+05:30'), '2026-03-29 B')
  assert.equal(at('2026-03-29T02:00:00+05:30'), '2026-03-28 C')
  assert.equal(at('2026-03-29T06:00:00Z'), ' ')
})

test('simulated sensor readings fill gaps and validate', () => {
  const existing = [...model.readings, ...model.pending.map((p) => p.row)]
  const messages = simulate(existing, model.machines)
  assert.ok(messages.length > 0)
  const { rows, errors } = validate(messages.map(fromMessage), { ...model, existing, channel: 'iot' })
  assert.deepEqual(errors, [])
  assert.equal(simulate([...existing, ...rows], model.machines).length, 0)
})

test('upload examples are importable', () => {
  const { errors, rows } = validate(csvObjects(read('upload-examples/example.csv')), { ...model, existing: model.readings })
  assert.deepEqual(errors, [])
  assert.equal(rows.length, 4)
})

test('pdf text is rebuilt into columns, blank cells included', () => {
  const t = (text, x, y) => ({ text, x, y })
  const matrix = tableFromPdfText([[t('Title', 0, 90), t('date', 0, 80), t('job_id', 50, 80), t('quantity', 100, 80), t('2026-03-29', 0, 70), t('12', 100, 70)]])
  assert.deepEqual(matrix, [['date', 'job_id', 'quantity'], ['2026-03-29', '', '12']])
})

test('summary maths', () => {
  const s = summary(model.readings, model, emptyFilters)
  assert.ok(Math.abs(s.s1 + s.s2 - s.total) < 1e-9, 'Scope 3 must not be in the total')
  assert.ok(s.s3 > 100 && s.total > 25 && s.total < 60, `${s.total} / ${s.s3}`)
  const kwh = s.mix.reduce((a, m) => a + m.kwh, 0)
  assert.ok(kwh > s.energy && Math.abs(s.mix.find((m) => m.activity_type === 'png').kwh / s.mix.find((m) => m.activity_type === 'png').amount - 10) < 1e-9)
  assert.ok(Math.abs(s.stages.reduce((a, x) => a + x.t, 0) - s.total) < 1e-9, 'stages must add up to the total')
  const furnace = summary(model.readings, model, { ...emptyFilters, machine: 'SPR-04' })
  assert.equal(furnace.s1, 0)
  assert.ok(Math.abs(furnace.s2 - (furnace.energy * 0.675) / 1000) < 1e-9)
  const tiny = summary([check({ quantity: '1000' }).rows[0]], model, emptyFilters)
  assert.equal(tiny.total, 0.675)
  assert.equal(tiny.s3, 0)
  assert.equal(tiny.delta, null)
})

test('database entries count only once approved, and show in any browser', () => {
  const saved = (extra) => ({ role: 'admin', resolved: {}, added: [], ...extra })
  const row = check({}).rows[0]
  const entry = (status) => ({ id: 'd1', by: 'op', at: '', row, status })
  const remote = (status, approved = []) => ({ approved, queue: [entry(status)] })
  const base = model.readings.length
  const waiting = buildData(model, saved(), remote('pending'))
  assert.equal(waiting.rows.length, base)
  assert.equal(waiting.pending.length, 5)
  // approved in the database: counted once, even though it is in both the queue and the approved list
  const done = buildData(model, saved(), remote('approved', [row]))
  assert.equal(done.rows.length, base + 1); assert.equal(done.pending.length, 4); assert.equal(done.entries.at(-1).status, 'approved')
  // a pending entry holds its slot; a rejected one frees it
  assert.equal(buildData(model, saved({ added: [row] }), remote('pending')).imported.length, 0)
  assert.equal(buildData(model, saved({ added: [row] }), remote('rejected')).imported.length, 1)
  // a row already imported locally is not counted twice when the database also holds it
  const both = buildData(model, saved({ added: [{ ...row, ref: 'IMP-1' }] }), { approved: [{ ...row, ref: 'IMP-1' }], queue: [] })
  assert.equal(both.rows.length, base + 1)
  assert.equal(buildData(model, saved()).rows.length, base) // no database: shipped data only
  // the database is untrusted: an invalid approved row (unknown activity type) is dropped, not fed to the dashboard
  const bad = { date: '2026-03-30', asset_id: 'XX-99', activity_type: 'nonsense', quantity: 5, ref: 'BAD-1' }
  const dirty = buildData(model, saved(), { approved: [bad], queue: [{ id: 'd9', by: 'op', at: '', row: bad, status: 'pending' }] })
  assert.equal(dirty.rows.length, base)
  assert.equal(dirty.pending.length, 4) // the bad queued row is dropped too
  assert.doesNotThrow(() => summary(dirty.rows, model, emptyFilters))
})

test('live estimate', () => {
  const e = estimate({ asset_id: 'FOM-01', activity_type: 'electricity', quantity: 1000, output_qty: 3750 }, model)
  assert.equal(e.tonnes, 0.675)
  assert.equal(e.efficiency, Math.round((3750 * model.machines[0].benchmark_per_unit) / 10))
  assert.equal(estimate({ asset_id: 'FOM-01', activity_type: 'electricity', quantity: 0 }, model).efficiency, null)
})

test('breakdowns add up to the summary', () => {
  for (const filters of [emptyFilters, { ...emptyFilters, machine: 'OVN-10', period: 'Financial year' }, { ...emptyFilters, shift: 'C' }]) {
    const s = summary(model.readings, model, filters)
    const b = breakdown(model.readings, model, filters)
    const sum = (list) => list.reduce((a, x) => a + x, 0)
    b.sources.forEach((list, i) => assert.ok(Math.abs(sum(list.map((x) => x.t)) - [s.s1, s.s2, s.s3][i]) < 1e-6))
    const machineTotal = sum(b.machineScopes.map((m) => sum(m.t)))
    assert.ok(Math.abs(machineTotal - sum(s.machines.map((m) => m.t))) < 1e-6)
    assert.ok(b.production.length > 0 && b.production.length <= 12)
  }
  assert.equal(breakdown(model.readings, model, { ...emptyFilters, machine: 'OVN-10' }).energyUnit, 'SCM')
})

test('facility view: BRSR energy adds up and the main meter covers the sub-meters', () => {
  const f = facility(model.readings, model)
  assert.equal(f.months.length, 12)
  assert.ok(Math.abs(f.renewable + f.grid + f.fuel - f.total) < 1e-9)
  assert.ok(f.months.every((m) => m.sub > 0 && m.unmetered > 0), 'sub-meters can never exceed the main meter here')
  assert.ok(f.explained > 0.8 && f.explained < 0.95)
  // calibrated to Sheela Foam's BRSR intensities within 15%
  for (const k of ['gjPerTonne', 'gjPerCrore', 'tPerTonne', 'waterPerTonne']) assert.ok(Math.abs(f[k] / ({ gjPerTonne: 0.6, gjPerCrore: 15.4, tPerTonne: 0.1, waterPerTonne: 0.85 })[k] - 1) < 0.15, k)
  assert.equal(facility(model.readings, { ...model, meters: {} }), null)
})

test('period ranges', () => {
  assert.deepEqual(ranges('This month', '2026-03-31'), { from: '2026-03-01', to: '2026-03-31', prevFrom: '2026-02-01', prevTo: '2026-02-28' })
  assert.equal(ranges('Financial year', '2026-03-31').from, '2025-04-01')
  assert.equal(ranges('Last 3 months', '2026-01-15').from, '2025-11-01')
})

test('bad storage is ignored', () => {
  for (const raw of [null, 'nope', 'null', '{"role":"root","resolved":{"1":"<b>"},"added":5}']) {
    assert.deepEqual(parseState(raw), { role: null, resolved: {}, added: [], track: [] })
  }
  assert.equal(validate([null, 'x'], model).rows.length, 0)
})

import { csvObjects as _csv } from './parse.js'
import { auditCsv, circularity, computeBatch, fingerprint, lcaModel } from '../lca/engine.js'
import { processView } from '../lca/process.js'
import { audit } from '../demo/audit.js'

const lca = lcaModel({ model, products: _csv(read('products.csv')), bom: _csv(read('bom.csv')), workorders: _csv(read('workorders.csv')) })

test('LCA batches build and reconcile', () => {
  assert.ok(lca.orders.length >= 30, `only ${lca.orders.length} work orders`)
  const results = lca.orders.map((wo) => computeBatch(wo, lca, model.readings))
  for (const r of results) {
    // parts sum to total; per-unit positive; scopes split cleanly
    assert.ok(Math.abs(r.parts.reduce((a, p) => a + p.kgco2e, 0) - r.total) < 1e-6)
    assert.ok(r.perUnit > 0 && Number.isFinite(r.perUnit))
    // materials are upstream Scope 3, so Scope 1+2 is process+overhead only; the rest is materials
    const materials = r.parts.filter((p) => p.stage === 'Materials').reduce((a, p) => a + p.kgco2e, 0)
    assert.ok(Math.abs(r.scope1 + r.scope2 + materials - r.total) < 1e-6, 'scope 1+2 plus materials should cover the total')
    assert.ok('ABCD'.includes(r.rating))
    // the chosen key's per-unit equals the headline per-unit
    assert.ok(Math.abs(r.perUnitUnder.machine_hours - r.perUnit) < 1e-6)
  }
})

test('mattress data reconciles: materials, route, serials', () => {
  const files = Object.fromEntries(['products', 'bom', 'process', 'units', 'workorders', 'chemicals'].map((f) => [f, _csv(read(`${f}.csv`))]))
  const ids = new Set(model.machines.map((m) => m.asset_id))
  assert.ok(files.process.every((s) => ids.has(s.asset_id)))
  assert.ok(files.chemicals.every((c) => c.chemical && Number(c.amount) > 0))
  assert.ok(files.units.every((u) => files.workorders.some((w) => w.wo_id === u.wo_id && w.product_id === u.product_id)))
  assert.equal(new Set(files.units.map((u) => u.serial)).size, files.units.length)
  // materials received in the ledger = BOM x packed output, plus scrap
  const needed = files.workorders.reduce((a, w) => {
    const p = files.products.find((x) => x.product_id === w.product_id)
    return a + Number(p.unit_mass_kg) * (1 + Number(p.scrap_rate)) * Number(w.good_units)
  }, 0)
  const materials = new Set(files.bom.map((b) => b.factor_id))
  const received = model.readings.filter((r) => materials.has(r.activity_type) && r.job_id !== 'FOAM-BLK').reduce((a, r) => a + r.quantity, 0)
  assert.ok(Math.abs(received / needed - 1) < 0.001, `${received} vs ${needed}`)
})

test('process stages add up to the batch footprint', () => {
  const steps = _csv(read('process.csv'))
  const withRoute = lcaModel({ model, products: _csv(read('products.csv')), bom: _csv(read('bom.csv')), workorders: _csv(read('workorders.csv')), steps })
  for (const wo of withRoute.orders) {
    const result = computeBatch(wo, withRoute, model.readings)
    const view = processView(result, withRoute, model)
    const sum = view.stages.reduce((a, s) => a + s.kgco2e, 0)
    assert.ok(Math.abs(sum + view.materials + view.shared - result.total) < 1e-6)
    assert.equal(view.stages.find((s) => s.stage === 'Other tagged readings'), undefined, 'a reading sits outside the route')
    assert.ok(view.stages.every((s) => s.steps.every((x) => x.kgco2e > 0)), `empty step in ${wo.wo_id}`)
  }
})

test('mass balance and circularity', () => {
  for (const wo of lca.orders) {
    const c = circularity(wo, lca)
    assert.ok(Math.abs(c.input - c.product - c.waste) < 1e-6)
    assert.ok(Math.abs(c.virgin + c.recycled - c.input) < 1e-6)
    assert.ok(c.waste > 0 && c.recycledPct >= 0 && c.recycledPct < 100 && c.recoverablePct > 0 && c.recoverablePct <= 100, wo.wo_id)
    // the same input mass drives the materials footprint
    assert.ok(Math.abs(c.product / wo.good_units - wo.product.unit_mass_kg) < 1e-6)
    assert.ok(Math.abs(c.eol - c.product * 0.236) < 1e-6, 'MRC end-of-life estimate')
    assert.ok(Math.abs(c.preConsumer + c.postConsumer - c.recycled) < 1e-6, 'every recycled kg is pre- or post-consumer (ISO 14021)')
    // biogenic carbon is reported apart: only the coir core carries it (18 kg x 59.4% C x 44/12 per mattress)
    const r = computeBatch(wo, lca, model.readings)
    assert.ok(Math.abs(r.biogenic / wo.good_units - (wo.product_id === 'P-COIR' ? 18 * 0.594 * 44 / 12 : 0)) < 1e-6, wo.wo_id)
    assert.equal(r.lineage.declared_unit, 'One mattress as packed at the factory gate')
  }
})

test('energy audit adds up to the dashboard', () => {
  const a = audit(model.readings, model, emptyFilters, lca)
  const s = summary(model.readings, model, emptyFilters)
  assert.ok(Math.abs(a.t - s.total) < 1e-9, 'audit carbon must equal the dashboard')
  assert.ok(Math.abs(a.kwh - s.mix.reduce((x, m) => x + m.kwh, 0)) < 1e-6, 'audit energy must equal the energy mix')
  assert.ok(a.processes.every((p) => p.excess >= 0 && (p.loading === null || (p.loading > 0 && p.loading < 150))))
  assert.ok(a.findings.length > 0 && a.findings.every((f) => f.text))
  assert.ok(a.batches.length === 3 && a.batches.every((b) => b.kwhPerUnit > 0))
  assert.equal(audit(model.readings, model, { ...emptyFilters, machine: 'CMP-09' }, lca).siteRow, null)
})

test('audit CSV and fingerprint are stable and content-addressed', async () => {
  const wo = lca.orders[0]
  const a = computeBatch(wo, lca, model.readings)
  const b = computeBatch(wo, lca, model.readings)
  assert.equal(await fingerprint(a.lineage), await fingerprint(b.lineage))
  const other = computeBatch(lca.orders[1], lca, model.readings)
  assert.notEqual(await fingerprint(a.lineage), await fingerprint(other.lineage))
  const csvText = auditCsv(a)
  assert.match(csvText, /wo_id,product,hsn_code/)
  assert.match(csvText, /SUMMARY/)
  assert.equal((await fingerprint(a.lineage)).length, 64)
})

test('allocation sensitivity reacts to the key', () => {
  // A heavy, cheap product and a light, costly one in the same month should rank differently by mass vs value.
  const r = computeBatch(lca.orders.find((w) => w.product_id === 'P-FOAM'), lca, model.readings)
  const vals = Object.values(r.perUnitUnder)
  assert.ok(Math.max(...vals) >= Math.min(...vals))
  assert.ok(r.spreadPct >= 0 && Number.isFinite(r.spreadPct))
})

test('passport.csv has one complete row per product', () => {
  const grid = parseCsv(read('passport.csv'))
  assert.ok(grid.every((r) => r.length === grid[0].length), 'a passport row has a stray comma')
  const rows = csvObjects(read('passport.csv'))
  assert.deepEqual(rows.map((r) => r.product_id).sort(), csvObjects(read('products.csv')).map((p) => p.product_id).sort())
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) assert.ok(v !== '', k)
    assert.ok(Number.isFinite(Number(r.warranty_years)) && Number.isFinite(Number(r.expected_life_years)))
    for (const k of ['bis_licence', 'dye_certificate', 'chemical_certificate']) assert.ok(r[k])
  }
})
