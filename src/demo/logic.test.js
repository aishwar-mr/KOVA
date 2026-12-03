import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summary, parseState } from './logic.js'

const all = { machine: 'All machines', shift: 'All shifts', period: 'This month' }

test('monthly totals', () => {
  const s = summary(all)
  assert.equal(s.total.toFixed(1), '189.3')
  assert.equal(s.efficiency, 74)
  assert.equal(s.below, 5)
})

test('filters scale and narrow', () => {
  const s = summary({ ...all, machine: 'Air Compressor', period: 'This quarter' })
  assert.equal(s.total.toFixed(1), (189.3 * 3.1 * 0.22).toFixed(1))
  assert.equal(s.efficiency, 64)
})

test('bad storage is ignored', () => {
  for (const raw of [null, 'nope', 'null', '{"role":"root","resolved":{"1":"<b>"}}']) {
    assert.deepEqual(parseState(raw), { role: null, resolved: {} })
  }
  assert.deepEqual(parseState('{"role":"admin","resolved":{"1":"approved"}}'), { role: 'admin', resolved: { 1: 'approved' } })
})
