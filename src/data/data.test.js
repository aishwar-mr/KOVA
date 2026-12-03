import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FILES, buildModel } from './model.js'
import { csvObjects, parseCsv, tableFromPdfText } from './parse.js'
import { fromMatrix, validate } from './schema.js'
import { fromMessage, simulate } from './iot.js'
import { breakdown, buildData, emptyFilters, parseState, ranges, summary } from '../demo/logic.js'
import { estimate } from '../demo/entries.js'

const read = (f) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8')
const model = buildModel(FILES.map((f) => read(`${f}.csv`))) // throws if any shipped row is invalid
const good = { date: '2026-03-29', shift: 'A', asset_id: 'CNC-01', activity_type: 'electricity', quantity: '100', unit: 'kWh' }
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
  assert.ok(Math.abs(s.s1 + s.s2 + s.s3 - s.total) < 1e-9)
  assert.ok(s.total > 150 && s.total < 220, String(s.total))
  const furnace = summary(model.readings, model, { ...emptyFilters, machine: 'FUR-02' })
  assert.equal(furnace.s1, 0)
  assert.ok(Math.abs(furnace.s2 - (furnace.energy * 0.71) / 1000) < 1e-9)
  const tiny = summary([check({ quantity: '1000' }).rows[0]], model, emptyFilters)
  assert.equal(tiny.total, 0.71)
  assert.equal(tiny.delta, null)
})

test('submitted entries count only once approved', () => {
  const saved = (extra) => ({ role: 'admin', resolved: {}, added: [], submitted: [{ id: 'u1', by: 'x', at: '', row: check({}).rows[0] }], ...extra })
  const base = model.readings.length
  const waiting = buildData(model, saved())
  assert.equal(waiting.rows.length, base)
  assert.equal(waiting.pending.length, 5)
  assert.equal(buildData(model, saved({ resolved: { u1: 'approved' } })).rows.length, base + 1)
  // a pending entry holds its slot; a rejected one frees it
  assert.equal(buildData(model, saved({ added: [check({}).rows[0]] })).imported.length, 0)
  assert.equal(buildData(model, saved({ added: [check({}).rows[0]], resolved: { u1: 'rejected' } })).imported.length, 1)
  assert.equal(buildData(model, saved({ submitted: [null, { id: '1', row: {} }, { id: 'u2', row: { date: 'x' } }] })).pending.length, 4)
})

test('live estimate', () => {
  const e = estimate({ asset_id: 'CNC-01', activity_type: 'electricity', quantity: 1000, output_qty: 150 }, model)
  assert.equal(e.tonnes, 0.71)
  assert.equal(e.efficiency, 90)
  assert.equal(estimate({ asset_id: 'CNC-01', activity_type: 'electricity', quantity: 0 }, model).efficiency, null)
})

test('breakdowns add up to the summary', () => {
  for (const filters of [emptyFilters, { ...emptyFilters, machine: 'BLR-05', period: 'Financial year' }, { ...emptyFilters, shift: 'C' }]) {
    const s = summary(model.readings, model, filters)
    const b = breakdown(model.readings, model, filters)
    const sum = (list) => list.reduce((a, x) => a + x, 0)
    b.sources.forEach((list, i) => assert.ok(Math.abs(sum(list.map((x) => x.t)) - [s.s1, s.s2, s.s3][i]) < 1e-6))
    const machineTotal = sum(b.machineScopes.map((m) => sum(m.t)))
    assert.ok(Math.abs(machineTotal - sum(s.machines.map((m) => m.t))) < 1e-6)
    assert.ok(b.production.length > 0 && b.production.length <= 12)
  }
  assert.equal(breakdown(model.readings, model, { ...emptyFilters, machine: 'BLR-05' }).energyUnit, 'L')
})

test('period ranges', () => {
  assert.deepEqual(ranges('This month', '2026-03-31'), { from: '2026-03-01', to: '2026-03-31', prevFrom: '2026-02-01', prevTo: '2026-02-28' })
  assert.equal(ranges('Financial year', '2026-03-31').from, '2025-04-01')
  assert.equal(ranges('Last 3 months', '2026-01-15').from, '2025-11-01')
})

test('bad storage is ignored', () => {
  for (const raw of [null, 'nope', 'null', '{"role":"root","resolved":{"1":"<b>"},"added":5}']) {
    assert.deepEqual(parseState(raw), { role: null, resolved: {}, added: [], submitted: [] })
  }
  assert.equal(validate([null, 'x'], model).rows.length, 0)
})
