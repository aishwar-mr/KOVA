import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { csvObjects } from '../data/parse.js'
import { parseState } from '../demo/logic.js'
import { alerts, record, registry } from './track.js'

const units = csvObjects(readFileSync(new URL('../../public/data/units.csv', import.meta.url), 'utf8'))
const now = Date.parse('2026-12-09T10:00:00Z')
const run = (types, i = 0) => types.reduce((events, type) => record(events, registry(units, events, now)[i], type, now), [])

test('movement wakes the tag, then a changed position raises an alert', () => {
  assert.equal(registry(units, run(['move']), now)[0].state, 'Motion detected')
  const tags = registry(units, run(['move', 'move']), now)
  assert.equal(tags[0].state, 'Tracking active')
  assert.equal(tags[0].trail.length, 2)
  assert.equal(alerts(tags).length, 1)
})

test('no consent: nothing recorded; withdrawing deletes history but keeps the count', () => {
  const none = registry(units, [], now).findIndex((t) => !t.consent)
  assert.deepEqual(registry(units, run(['move', 'move'], none), now)[none].trail, [])
  const events = run(['move', 'move', 'revoke'])
  assert.equal(events.length, 1)
  const [tag] = registry(units, events, now)
  assert.deepEqual([tag.consent, tag.trail.length, tag.movements], [false, 0, 2])
})

test('stored tracking events are checked', () => {
  const raw = JSON.stringify({ track: [{ serial: 'a', type: 'move', at: 1 }, { serial: 'a', type: 'hack', at: 1 }, null, { serial: 2, type: 'move', at: 1 }] })
  assert.equal(parseState(raw).track.length, 1)
})
