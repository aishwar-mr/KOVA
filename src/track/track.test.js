import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { csvObjects } from '../data/parse.js'
import { parseState } from '../demo/logic.js'
import { alerts, record, registry } from './track.js'
import { fromReport } from './report.js'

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

test('consent comes from the letter or email, and is shown per mattress', () => {
  const tags = registry(units, [], now)
  assert.deepEqual([...new Set(tags.map((t) => t.consentStatus))].sort(), ['Awaiting reply', 'Opted in', 'Opted out'])
  assert.ok(tags.every((t) => t.channel && t.letter && t.device.startsWith('TAG-')))
  assert.ok(tags.filter((t) => t.consentStatus !== 'Opted in').every((t) => !t.consent && t.trail.length === 0), 'only an opt-in may be located')
})

test('no consent: nothing recorded; withdrawing deletes history but keeps the count', () => {
  const none = registry(units, [], now).findIndex((t) => !t.consent)
  assert.deepEqual(registry(units, run(['move', 'move'], none), now)[none].trail, [])
  const events = run(['move', 'move', 'revoke'])
  assert.equal(events.length, 1)
  const [tag] = registry(units, events, now)
  assert.deepEqual([tag.consent, tag.consentStatus, tag.trail.length, tag.movements], [false, 'Opted out', 0, 2])
  // an awaiting reply becomes an opt-in when the customer answers
  const waiting = registry(units, [], now).findIndex((t) => t.consentStatus === 'Awaiting reply')
  assert.equal(registry(units, run(['grant'], waiting), now)[waiting].consent, true)
})

test('a handed-over mattress stays handed over when consent is withdrawn', () => {
  const [tag] = registry(units, run(['collect', 'revoke']), now)
  assert.equal(tag.state, 'Collected / recycled')
})

test('a device report adds a position and raises an alert, only with consent', () => {
  const tags = registry(units, [], now)
  const { report } = fromReport({ serial: tags[0].serial, device_id: tags[0].device, source: 'google', lat: 18.6, lng: 73.9, seen_at: '2026-12-09T09:50:00Z' })
  const events = record([], tags[0], 'report', report.at, { lat: report.lat, lng: report.lng })
  const after = registry(units, events, now)
  assert.equal(after[0].trail.at(-1).lat, 18.6)
  assert.equal(alerts(after).length, 1)
  const out = tags.findIndex((t) => !t.consent)
  assert.equal(registry(units, record([], tags[out], 'report', report.at, { lat: 1, lng: 1 }), now)[out].trail.length, 0)
})

test('device report messages are validated', () => {
  const good = { serial: 'KV-A-1', device_id: 'TAG-1', source: 'Apple', lat: 12.9, lng: 77.5, seen_at: '2026-12-09T09:50:00+05:30', accuracy_m: 40, battery_pct: 80 }
  assert.equal(fromReport(JSON.stringify(good)).report.source, 'apple')
  for (const bad of [{ serial: '' }, { source: 'bing' }, { lat: 91 }, { lng: 'x' }, { seen_at: 'yesterday' }, { accuracy_m: -1 }, { battery_pct: 120 }]) {
    assert.ok(fromReport({ ...good, ...bad }).error, JSON.stringify(bad))
  }
  assert.ok(fromReport('{nope').error && fromReport('[1]').error && fromReport(null).error)
})

test('stored tracking events are checked', () => {
  assert.equal(parseState('{"role":"manufacturer"}').role, 'manufacturer')
  const raw = JSON.stringify({ track: [{ serial: 'a', type: 'move', at: 1 }, { serial: 'a', type: 'hack', at: 1 }, null, { serial: 2, type: 'move', at: 1 },
    { serial: 'a', type: 'report', at: 1 }, { serial: 'a', type: 'report', at: 1, lat: 1, lng: 2 }] })
  assert.equal(parseState(raw).track.length, 2)
})
