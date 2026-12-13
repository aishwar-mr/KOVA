import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { ALLOWED, AllFailed, breaker, cleanReadings, normalizeCitations, makeChain, reflect, unsupportedNumbers } from './core.js'

// The circuit breaker is module-level (persists across requests); reset it so each test starts clean.
beforeEach(() => { for (const k of Object.keys(breaker)) delete breaker[k] })

const ok = (text) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: text } }], candidates: [{ content: { parts: [{ text }] } }] }) })
const down = { ok: false, status: 503, json: async () => ({}) }
const keys = { groq: 'g', gemini: 'm', openrouter: 'o' }
const host = (u) => (u.includes('groq') ? 'groq' : u.includes('google') ? 'gemini' : 'openrouter')
const msgs = [{ role: 'user', content: 'hi' }]

test('falls back from a failing provider to the next', async () => {
  const chain = makeChain({ keys, fetcher: async (u) => (host(u) === 'groq' ? down : ok('from gemini')) })
  const r = await chain.call(msgs)
  assert.equal(r.provider, 'gemini'); assert.equal(chain.trail.filter((t) => t.provider === 'groq' && !t.ok).length, 2) // retried once
})
test('reaches the third provider when two fail', async () => {
  const chain = makeChain({ keys, fetcher: async (u) => (host(u) === 'openrouter' ? ok('third') : down) })
  assert.equal((await chain.call(msgs)).provider, 'openrouter')
})
test('throws AllFailed when every provider fails', async () => {
  await assert.rejects(makeChain({ keys, fetcher: async () => down }).call(msgs), AllFailed)
})
test('a failed provider is skipped for 60 s, then retried', async () => {
  let t = 0, groqCalls = 0
  const chain = makeChain({ keys, now: () => t, fetcher: async (u) => { if (host(u) === 'groq') { groqCalls++; return down } return ok('x') } })
  await chain.call(msgs); const first = groqCalls
  await chain.call(msgs); assert.equal(groqCalls, first) // skipped
  t = 61000; await chain.call(msgs); assert.ok(groqCalls > first) // back after the pause
})
test('a provider with no key is never called', async () => {
  const called = []
  const chain = makeChain({ keys: { gemini: 'm' }, fetcher: async (u) => { called.push(host(u)); return ok('x') } })
  await chain.call(msgs); assert.deepEqual(called, ['gemini'])
})
test('the critic avoids the writer when another provider exists', async () => {
  const chain = makeChain({ keys, fetcher: async (u) => ok(host(u)) })
  assert.equal((await chain.call(msgs, { exclude: 'groq' })).provider, 'gemini')
  const only = makeChain({ keys: { groq: 'g' }, fetcher: async (u) => ok(host(u)) })
  assert.equal((await only.call(msgs, { exclude: 'groq' })).provider, 'groq') // no alternative: reuse
})
test('number check: supported, rounded within 1%, invented', () => {
  const src = 'excess 9,054 kWh and 1.8 tCO2e at 18% below'
  assert.deepEqual(unsupportedNumbers('about 9054 kWh and 1.8 tCO2e', src), [])
  assert.deepEqual(unsupportedNumbers('about 9,100 kWh', src), []) // within 1%
  assert.deepEqual(unsupportedNumbers('saves 12,500 kWh', src), [12500])
  assert.deepEqual(unsupportedNumbers('Period 2026-03-01, item 1 and 3', src), []) // dates and small integers ignored
})
test('reflection: good draft passes in one round; bad figure is revised', async () => {
  const src = 'excess 9,054 kWh'
  const scripted = (replies) => { let i = 0; return makeChain({ keys: { groq: 'g', gemini: 'm' }, fetcher: async () => ok(replies[i++]) }) }
  const good = await reflect(scripted(['Save 9,054 kWh [S1].', '{"groundedness":5,"numbers":5,"usefulness":4,"issues":[]}']), { system: 's', user: 'u', sourceText: src, cap: 4 })
  assert.equal(good.rounds.length, 1); assert.equal(good.flagged, false)
  const fixed = await reflect(scripted(['Save 20,000 kWh.', '{"groundedness":5,"numbers":5,"usefulness":5,"issues":[]}', 'Save 9,054 kWh.', '{"groundedness":5,"numbers":5,"usefulness":5,"issues":[]}']), { system: 's', user: 'u', sourceText: src, cap: 4 })
  assert.equal(fixed.rounds.length, 2); assert.equal(fixed.answer, 'Save 9,054 kWh.'); assert.deepEqual(fixed.rounds[0].unsupported, [20000]); assert.equal(fixed.flagged, false)
})
test('reflection stops at the cap and flags an answer that never passes', async () => {
  const chain = makeChain({ keys, fetcher: async () => ok('Save 77,777 kWh. {"groundedness":2,"numbers":2,"usefulness":2,"issues":["bad"]}') })
  const r = await reflect(chain, { system: 's', user: 'u', sourceText: 'nothing', cap: 2 })
  assert.equal(r.rounds.length, 2); assert.equal(r.flagged, true)
})

test('ALLOWED lists the expected roles for every mode', () => {
  assert.deepEqual(ALLOWED, {
    event: ['admin'], record: ['admin'], submit: ['operator', 'admin'], ledger: ['admin', 'manufacturer', 'operator'],
    decide: ['admin'], reset: ['admin'], ingest: ['admin'], summary: ['admin', 'manufacturer'], ask: ['admin', 'manufacturer'],
  })
})

test('cleanReadings keeps known fields, drops bad rows, gives a stable ref', () => {
  const good = { date: '2026-03-01', shift: 'A', asset_id: 'FOM-01', job_id: 'MAT-FO', activity_type: 'electricity', quantity: '82.6', unit: 'kWh', output_qty: 346, evil: 'x' }
  const [row] = cleanReadings([good, { ...good, date: 'yesterday' }, { ...good, quantity: -1 }, { ...good, asset_id: '' }, null])
  assert.equal(cleanReadings([good, { ...good, date: 'yesterday' }, { ...good, quantity: -1 }, { ...good, asset_id: '' }, null]).length, 1)
  assert.equal(row.quantity, 82.6); assert.equal(row.evil, undefined); assert.equal(row.output_qty, 346)
  assert.equal(row.ref, cleanReadings([good])[0].ref); assert.equal(cleanReadings([{ ...good, ref: 'S-1' }])[0].ref, 'S-1')
  assert.deepEqual(cleanReadings('nope'), []); assert.equal(cleanReadings(Array(500).fill(good)).length, 200)
})

test('citation styles from different models are normalised to [S1]', () => {
  assert.equal(normalizeCitations('a【S1】 b (S2) c [ S3 ] d [S4]'), 'a[S1] b [S2] c [S3] d [S4]')
  assert.equal(normalizeCitations('x [S2, S3] y (S4; S5) z [S1,2]'), 'x [S2][S3] y [S4][S5] z [S1][S2]')
  assert.equal(normalizeCitations('2 (S&P) and (Section 5)'), '2 (S&P) and (Section 5)') // ordinary brackets untouched
})

test('cleanEvent keeps a valid lifecycle event and rejects bad ones', async () => {
  const { cleanEvent } = await import('./core.js')
  const ok = { serial: 'KV-COIR-202504-0001', type: 'repaired', at: '2026-03-02', note: '  Zip replaced  ' }
  assert.deepEqual(cleanEvent(ok, '2026-12-13'), { serial: 'KV-COIR-202504-0001', type: 'repaired', at: '2026-03-02', note: 'Zip replaced' })
  assert.equal(cleanEvent({ ...ok, note: '' }, '2026-12-13').note, null)
  assert.equal(cleanEvent({ ...ok, note: 'x'.repeat(500) }, '2026-12-13').note.length, 200)
  for (const bad of [{ type: 'moved' }, { at: '2027-01-01' }, { at: '2025-02-30' }, { at: '2019-12-31' }, { at: '02/03/2026' }, { serial: 'kv; drop' }, { serial: '' }])
    assert.equal(cleanEvent({ ...ok, ...bad }, '2026-12-13'), null, JSON.stringify(bad))
  assert.equal(cleanEvent(null), null)
})
