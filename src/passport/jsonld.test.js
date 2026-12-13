import test from 'node:test'
import assert from 'node:assert/strict'
import { passportJsonld } from './jsonld.js'

const product = { product_id: 'P-COIR', name: 'Coir Classic' }
const pp = { category: 'Mattress', fr_rating: 'BS 7177 low hazard', fr_treatment: 'no added FR chemicals', epr_status: 'Registered', take_back: 'Free', recyclability: 'High', buyback_note: 'Credit', care: 'Rotate', warranty_years: '7', expected_life_years: '10', fibre_composition: 'Coir, cotton' }

test('passportJsonld is valid schema.org Product with resolvable id and events', () => {
  const ld = passportJsonld({ serial: 'KV-COIR-202504-0001', pp, product, id: 'https://x/#/p/KV-COIR-202504-0001',
    events: [{ type: 'repaired', at: '2026-03-02', note: 'Zip replaced' }, { type: 'sold', at: '2025-05-01', note: '' }] })
  assert.equal(ld['@type'], 'Product')
  assert.equal(ld['@id'], 'https://x/#/p/KV-COIR-202504-0001')
  assert.equal(ld.serialNumber, 'KV-COIR-202504-0001')
  assert.equal(ld.name, 'Coir Classic')
  assert.ok(ld.additionalProperty.some((p) => p.name === 'Flammability (FR)' && p['@type'] === 'PropertyValue'))
  assert.equal(ld.subjectOf.length, 2)
  assert.deepEqual(ld.subjectOf[0], { '@type': 'Event', name: 'Repaired', startDate: '2026-03-02', description: 'Zip replaced' })
  assert.equal(ld.subjectOf[1].description, undefined) // empty note dropped
  assert.ok(JSON.parse(JSON.stringify(ld))) // serialises cleanly
})

test('passportJsonld works with no events', () => {
  const ld = passportJsonld({ serial: 'KV-1', pp, product, id: 'https://x#/p/KV-1' })
  assert.deepEqual(ld.subjectOf, [])
})

test('fingerprint is stable, key-order independent, and changes with content', async () => {
  const { fingerprint } = await import('./jsonld.js')
  const a = await fingerprint({ b: 1, a: [2, { y: 3, x: 4 }] })
  const b = await fingerprint({ a: [2, { x: 4, y: 3 }], b: 1 }) // same data, different key order
  assert.equal(a, b)
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.notEqual(a, await fingerprint({ b: 1, a: [2, { y: 3, x: 5 }] })) // one value changed
})
