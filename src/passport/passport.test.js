import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { csvObjects } from '../data/parse.js'
import { chemicalsFor, consumerFields, fullFields, fullOnlyFields, urls } from './passport.js'

const rows = (f) => csvObjects(readFileSync(new URL(`../../public/data/${f}.csv`, import.meta.url), 'utf8'))
const [products, passport, units, bom, chemicals, process] = ['products', 'passport', 'units', 'bom', 'chemicals', 'process'].map(rows)

test('every product has a passport and every unit a product', () => {
  for (const p of products) assert.ok(passport.find((x) => x.product_id === p.product_id), p.product_id)
  for (const u of units) assert.ok(products.find((p) => p.product_id === u.product_id), u.serial)
})

test('consumer view shows none of the full-only fields', () => {
  for (const p of products) {
    const pp = passport.find((x) => x.product_id === p.product_id)
    const consumer = consumerFields(pp, p), only = fullOnlyFields(pp)
    const labels = consumer.map(([k]) => k), text = JSON.stringify(consumer)
    for (const [k, v] of only) { assert.ok(!labels.includes(k), k); assert.ok(!text.includes(v), `${k} leaks`) }
    assert.equal(fullFields(pp, p).length, consumer.length + only.length)
    assert.ok(consumer.every(([, v]) => v && !v.includes('undefined')))
  }
})

test('chemicals follow the product route and bought-in parts', () => {
  const list = (id) => chemicalsFor(chemicals, bom.filter((b) => b.product_id === id), process.filter((s) => s.product_id === id))
  assert.ok(list('P-SPRING').length > 0)
})

test('urls are absolute and keep the sub-path', () => {
  const u = urls('KV-1', 'https://x.github.io/FYP/app/#/passport')
  assert.equal(u.consumer, 'https://x.github.io/FYP/app/#/p/KV-1')
  assert.equal(u.full, 'https://x.github.io/FYP/app/#/passport/KV-1')
})
