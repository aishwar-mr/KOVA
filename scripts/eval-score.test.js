import test from 'node:test'
import assert from 'node:assert/strict'
import { score } from './eval-score.mjs'

const passages = [{ id: 'a', quote: 'leak costs 0.5 kW', summary: 'leak' }, { id: 'b', quote: 'x', summary: 'y' }]
const covered = { q: '?', expect: ['a'], uncovered: false }
const run = (answer, ids = ['a', 'b'], flagged = false) => ({ answer, sources: ids.map((id) => ({ id })), flagged })

test('covered question passes when the expected source is retrieved and cited', () => {
  assert.equal(score(covered, run('A leak wastes 0.5 kW [S1].'), passages, {}).pass, true)
})
test('fails when retrieved but not cited, not retrieved, flagged, or a number is invented', () => {
  assert.equal(score(covered, run('A leak wastes power [S2].'), passages, {}).checks.cited, false)
  assert.equal(score(covered, run('Leaks waste power [S1].', ['b']), passages, {}).checks.retrieved, false)
  assert.equal(score(covered, run('A leak wastes 0.5 kW [S1].', ['a'], true), passages, {}).checks.flagged, false)
  assert.equal(score(covered, run('A leak wastes 9,999 kWh [S1].'), passages, {}).checks.numbers, false)
})
test('uncovered question passes only when it says so and cites nothing', () => {
  const u = { q: '?', expect: [], uncovered: true }
  assert.equal(score(u, run('The inputs do not cover the price.'), passages, {}).pass, true)
  assert.equal(score(u, run('Around 40,000 rupees [S1].'), passages, {}).pass, false)
  assert.equal(score(u, run('It depends on the shop.'), passages, {}).checks.says_not_covered, false)
})
