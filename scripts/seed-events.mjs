// Seeds the live unit_events table with SAMPLE lifecycle events, through the admin-only `event` mode.
// Synthetic only: no real owner, no location, no personal data. Deterministic (fixed seed).
// Usage:        KOVA_EMAIL=priya@sampleplant.example KOVA_PASSWORD=... node scripts/seed-events.mjs
// Dry run:      node scripts/seed-events.mjs --dry      (validates the generated events, no network)
import { readFileSync } from 'node:fs'
import { cleanEvent } from '../supabase/functions/ai/core.js'

const URL_ = process.env.SUPABASE_URL ?? 'https://dbslhseyrpmgepinksjq.supabase.co'
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_kWAgnyJk8PhISM_jNQBYAw_moEoNVgM'
const dry = process.argv.includes('--dry')
const TODAY = new Date().toISOString().slice(0, 10)

let seed = 7
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1))
const pick = (a) => a[Math.floor(rnd() * a.length)]
const addDays = (iso, d) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10)

const SCENARIOS = [
  ['sold'],
  ['sold', 'repaired'],
  ['sold', 'owner_changed'],
  ['sold', 'part_replaced', 'repaired'],
  ['sold', 'repaired', 'collected'],
  ['sold', 'owner_changed', 'collected', 'recycled'],
  ['sold', 'collected', 'recycled'],
]
const NOTES = {
  sold: ['Sold in store, Pune', 'Online order, Mumbai', 'Sold in store, Nashik', 'Online order, Delhi'],
  repaired: ['Cover zip replaced', 'Seam re-stitched', 'Comfort layer re-glued'],
  part_replaced: ['Top comfort layer replaced', 'Ticking cover replaced'],
  owner_changed: ['Resold second-hand', 'Passed to a family member'],
  collected: ['Picked up for take-back', 'Returned at end of life'],
  recycled: ['Dismantled; materials recovered', 'Sent to the recycling partner'],
}

// Build an ascending, past-dated chain for one serial; truncate if a step would fall after today.
function chainFor(serial) {
  const steps = pick(SCENARIOS)
  const out = []
  let at = `2025-${String(ri(1, 11)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`
  for (const type of steps) {
    if (at > TODAY) break
    out.push({ serial, type, at, note: pick(NOTES[type]) })
    at = addDays(at, ri(60, 220))
  }
  return out
}

const serials = readFileSync('public/data/units.csv', 'utf8').trim().split('\n').slice(1).map((l) => l.split(',')[0])
const chosen = serials.slice(0, 12) // a sample of units, not the whole batch
const events = chosen.flatMap(chainFor)

if (dry) {
  let bad = 0
  for (const e of events) if (!cleanEvent(e, TODAY)) { bad++; console.error('INVALID', JSON.stringify(e)) }
  console.log(`${events.length} events generated across ${chosen.length} units, ${bad} invalid`)
  process.exit(bad ? 1 : 0)
}

const { KOVA_EMAIL: email, KOVA_PASSWORD: password } = process.env
if (!email || !password) { console.error('Set KOVA_EMAIL and KOVA_PASSWORD (the admin account), or pass --dry.'); process.exit(1) }

const login = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
const session = await login.json()
if (!session.access_token) { console.error('Sign-in failed:', session.msg ?? session.error_description ?? login.status); process.exit(1) }
const auth = { authorization: `Bearer ${session.access_token}`, apikey: KEY, 'content-type': 'application/json' }

let added = 0, skipped = 0
for (const serial of chosen) {
  // Skip a serial that already has a history, so re-running does not pile up duplicates.
  const existing = await fetch(`${URL_}/rest/v1/unit_events?serial=eq.${encodeURIComponent(serial)}&select=id`, { headers: { apikey: KEY } }).then((r) => r.json()).catch(() => [])
  if (Array.isArray(existing) && existing.length) { skipped++; continue }
  for (const event of events.filter((e) => e.serial === serial)) {
    const res = await fetch(`${URL_}/functions/v1/ai`, { method: 'POST', headers: auth, body: JSON.stringify({ mode: 'event', event }) })
    if (res.ok) added++
    else console.error(serial, event.type, res.status, await res.text())
  }
}
console.log(`Done. ${added} events added, ${skipped} units skipped (already had a history).`)
